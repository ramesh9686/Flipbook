"""Atomic flipbook conversion pipeline with per-page WebP output and resume support."""

from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import tempfile
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from PIL import Image
from tqdm import tqdm

from flipbook.backends import get_backend
from flipbook.exceptions import (
    CollisionError,
    PdfConversionError,
    ResumeMismatchError,
    ValidationError,
)
from flipbook.models import (
    BookManifest,
    Branding,
    BuildConfig,
    BuildResult,
    LinkAnnotation,
    PageSize,
    SearchEntry,
)
from flipbook.ocr import ensure_tesseract_available, run_ocr, should_ocr_page
from flipbook.slug import resolve_unique_slug, slugify
from flipbook.validation import (
    ensure_within_directory,
    sanitize_filename,
    validate_branding_color,
    validate_branding_logo,
    validate_build_options,
    validate_input_pdf,
    validate_output_root,
    validate_slug,
)

STAGING_DIRNAME = ".staging"
BUILD_STATE_FILENAME = ".build_state.json"
HASH_CHUNK_SIZE = 1024 * 1024  # 1 MiB
MIXED_SIZE_TOLERANCE_PX = 2


def compute_file_sha256(path: Path) -> str:
    """Stream-compute SHA-256 hex digest for a file."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(HASH_CHUNK_SIZE), b""):
            digest.update(chunk)
    return digest.hexdigest()


def page_filename_digits(total_pages: int) -> int:
    """Zero-pad to 3 digits up to 999 pages; widen automatically beyond 999."""
    return max(3, len(str(max(1, total_pages))))


def format_page_stem(page_num: int, total_pages: int) -> str:
    """Return zero-padded 1-indexed page stem such as `'001'`."""
    width = page_filename_digits(total_pages)
    return f"{page_num:0{width}d}"


def atomic_write_bytes(dest: Path, data: bytes) -> None:
    """Atomically write bytes to `dest` via a sibling temp file and `os.replace`."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(dest.parent), prefix=f".{dest.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, dest)
    except BaseException:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def atomic_write_json(dest: Path, payload: Any) -> None:
    """Atomically serialize JSON as UTF-8."""
    encoded = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8") + b"\n"
    atomic_write_bytes(dest, encoded)


def encode_webp(
    image: Image.Image,
    *,
    quality: int = 80,
    target_max_kb: int | None = None,
    min_quality: int = 45,
) -> bytes:
    """Encode a PIL RGB image to WebP, optionally stepping down quality toward `target_max_kb`."""
    rgb = image if image.mode == "RGB" else image.convert("RGB")
    target_bytes = target_max_kb * 1024 if target_max_kb is not None else None
    current_quality = quality

    while True:
        buffer = io.BytesIO()
        rgb.save(buffer, format="WEBP", quality=current_quality, method=4)
        data = buffer.getvalue()
        if target_bytes is None or len(data) <= target_bytes or current_quality <= min_quality:
            return data
        current_quality = max(min_quality, current_quality - 8)


def make_thumbnail(image: Image.Image, width: int = 200) -> Image.Image:
    """Create a proportional thumbnail of width `width` pixels."""
    src_w, src_h = image.size
    if src_w <= 0 or src_h <= 0:
        raise PdfConversionError(f"Rendered page has invalid dimensions: {src_w}x{src_h}")
    if src_w <= width:
        return image.copy()
    height = max(1, round(src_h * (width / src_w)))
    return image.resize((width, height), Image.Resampling.LANCZOS)


def _load_build_state(state_path: Path) -> dict[str, Any]:
    try:
        raw = json.loads(state_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise ResumeMismatchError(f"Corrupt resume checkpoint at {state_path}: {exc}") from exc
    if not isinstance(raw, dict) or "fingerprint" not in raw or "pages" not in raw:
        raise ResumeMismatchError(f"Invalid resume checkpoint schema at {state_path}.")
    return raw


def _save_build_state(state_path: Path, state: dict[str, Any]) -> None:
    atomic_write_json(state_path, state)


def _cleanup_empty_dir(path: Path) -> None:
    try:
        if path.exists() and path.is_dir() and not any(path.iterdir()):
            path.rmdir()
    except OSError:
        pass


def build_book(
    config: BuildConfig,
    *,
    progress_callback: Callable[[int, int, str], None] | None = None,
) -> BuildResult:
    """Convert an input PDF into a complete static flipbook folder atomically."""
    start = time.perf_counter()

    input_path = validate_input_pdf(config.input_path, max_size_bytes=config.max_file_size_bytes)
    output_root = validate_output_root(config.output_root)
    validate_build_options(
        scale=config.scale,
        quality=config.quality,
        thumb_width=config.thumb_width,
        thumb_quality=config.thumb_quality,
        target_kb=config.target_kb,
        min_quality=config.min_quality,
    )
    branding = Branding(
        logo=validate_branding_logo(config.branding.logo),
        bg_color=validate_branding_color(config.branding.bg_color, "bg_color"),
        accent_color=validate_branding_color(config.branding.accent_color, "accent_color"),
    )

    backend = get_backend(config.backend)
    if config.ocr:
        ensure_tesseract_available()
    source_size = input_path.stat().st_size
    source_sha256 = compute_file_sha256(input_path)
    title = (config.title or "").strip() or input_path.stem.strip() or "Untitled Book"

    output_root.mkdir(parents=True, exist_ok=True)
    staging_root = ensure_within_directory(output_root, output_root / STAGING_DIRNAME)

    slug_collided = False
    original_slug: str | None = None

    with backend.open(input_path) as doc:
        page_count = doc.page_count
        fingerprint = config.fingerprint(source_sha256, source_size, page_count)

        if config.resume:
            if not config.slug:
                raise ValidationError("`--resume` requires `--slug <slug>` of the staged build.")
            slug = validate_slug(config.slug)
            final_dir = ensure_within_directory(output_root, output_root / slug)
            if final_dir.exists():
                raise CollisionError(
                    f"Book '{slug}' is already finished at {final_dir}. "
                    "Will not overwrite an existing book."
                )
            staging_dir = ensure_within_directory(staging_root, staging_root / slug)
            state_path = staging_dir / BUILD_STATE_FILENAME
            if not staging_dir.exists() or not state_path.exists():
                raise ResumeMismatchError(
                    f"No resumable staging build found for slug '{slug}' at {staging_dir}."
                )
            state = _load_build_state(state_path)
            if state.get("fingerprint") != fingerprint:
                raise ResumeMismatchError(
                    f"Cannot resume '{slug}': source file or build settings differ from checkpoint."
                )
        else:
            requested_slug = slugify(config.slug if config.slug else input_path.stem)
            original_slug = requested_slug
            slug, slug_collided = resolve_unique_slug(
                requested_slug,
                output_root,
                staging_dirname=STAGING_DIRNAME,
            )
            if slug_collided and config.fail_on_collision:
                raise CollisionError(
                    f"Book slug '{requested_slug}' already exists under {output_root}."
                )
            final_dir = ensure_within_directory(output_root, output_root / slug)
            staging_dir = ensure_within_directory(staging_root, staging_root / slug)
            staging_dir.mkdir(parents=True, exist_ok=False)
            state_path = staging_dir / BUILD_STATE_FILENAME
            state = {
                "slug": slug,
                "title": title,
                "fingerprint": fingerprint,
                "pages": {},
            }
            _save_build_state(state_path, state)

        pages_dir = staging_dir / "pages"
        thumbs_dir = staging_dir / "thumbs"
        pages_dir.mkdir(parents=True, exist_ok=True)
        thumbs_dir.mkdir(parents=True, exist_ok=True)

        digits = page_filename_digits(page_count)
        resumed_pages = 0
        rendered_pages = 0
        page_records: dict[str, dict[str, Any]] = state["pages"]

        progress = tqdm(
            range(page_count),
            desc=f"Building {slug}",
            unit="page",
            disable=not config.show_progress,
        )
        try:
            for index in progress:
                page_num = index + 1
                stem = format_page_stem(page_num, page_count)
                page_path = pages_dir / f"{stem}.webp"
                thumb_path = thumbs_dir / f"{stem}.webp"
                key = str(page_num)

                if key in page_records and page_path.exists() and thumb_path.exists():
                    resumed_pages += 1
                    if progress_callback is not None:
                        progress_callback(page_num, page_count, "resumed")
                    continue

                image = doc.render_page(index, config.scale)
                text_source: str | None = None
                try:
                    w, h = image.size
                    page_bytes = encode_webp(
                        image,
                        quality=config.quality,
                        target_max_kb=config.target_kb,
                        min_quality=config.min_quality,
                    )
                    thumb = make_thumbnail(image, width=config.thumb_width)
                    try:
                        thumb_bytes = encode_webp(thumb, quality=config.thumb_quality)
                    finally:
                        thumb.close()

                    text = doc.extract_text(index)
                    if config.ocr and should_ocr_page(text, min_chars=config.ocr_min_chars):
                        text = run_ocr(image, lang=config.ocr_lang)
                        text_source = "ocr"
                finally:
                    image.close()

                atomic_write_bytes(page_path, page_bytes)
                atomic_write_bytes(thumb_path, thumb_bytes)

                links = [link.to_dict() for link in doc.extract_links(index)]
                page_records[key] = {
                    "page": page_num,
                    "w": w,
                    "h": h,
                    "text": text,
                    "source": text_source,
                    "links": links,
                }
                _save_build_state(state_path, state)
                rendered_pages += 1
                if progress_callback is not None:
                    progress_callback(page_num, page_count, "rendered")
        finally:
            progress.close()

        toc = doc.get_toc()

    # Assemble deterministic outputs sorted by page number
    page_sizes: list[PageSize] = []
    search_entries: list[SearchEntry] = []
    all_links: list[LinkAnnotation] = []

    for page_num in range(1, page_count + 1):
        rec = page_records[str(page_num)]
        page_sizes.append(PageSize(page=page_num, w=int(rec["w"]), h=int(rec["h"])))
        search_entries.append(
            SearchEntry(
                page=page_num,
                text=str(rec["text"]),
                source=rec.get("source"),
            )
        )
        for raw_link in rec["links"]:
            rect_list = raw_link["rect"]
            all_links.append(
                LinkAnnotation(
                    page=int(raw_link["page"]),
                    type=raw_link["type"],
                    rect=(
                        float(rect_list[0]),
                        float(rect_list[1]),
                        float(rect_list[2]),
                        float(rect_list[3]),
                    ),
                    uri=raw_link.get("uri"),
                    target_page=raw_link.get("target_page"),
                )
            )

    base_w, base_h = page_sizes[0].w, page_sizes[0].h
    has_mixed_sizes = any(
        abs(size.w - base_w) > MIXED_SIZE_TOLERANCE_PX
        or abs(size.h - base_h) > MIXED_SIZE_TOLERANCE_PX
        for size in page_sizes[1:]
    )

    original_pdf_field: str | None = None
    if config.copy_original:
        dest_pdf = staging_dir / "original.pdf"
        tmp_pdf = staging_dir / ".original.pdf.tmp"
        try:
            shutil.copy2(input_path, tmp_pdf)
            os.replace(tmp_pdf, dest_pdf)
        except BaseException:
            if tmp_pdf.exists():
                tmp_pdf.unlink()
            raise
        original_pdf_field = "original.pdf"

    first_stem = format_page_stem(1, page_count)
    manifest = BookManifest(
        slug=slug,
        title=title,
        page_count=page_count,
        page_w=base_w,
        page_h=base_h,
        created=datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        cover=f"pages/{first_stem}.webp",
        cover_thumb=f"thumbs/{first_stem}.webp",
        page_file_digits=digits,
        has_mixed_sizes=has_mixed_sizes,
        original_pdf=original_pdf_field,
        backend=backend.name,
        source_filename=sanitize_filename(input_path.name),
        toc=toc,
        links=all_links,
        branding=branding,
        page_sizes=page_sizes if has_mixed_sizes else None,
        features=config.features,
        category=(config.category.strip() if config.category else None),
    )

    atomic_write_json(staging_dir / "search.json", [entry.to_dict() for entry in search_entries])
    atomic_write_json(staging_dir / "manifest.json", manifest.to_dict())

    if state_path.exists():
        state_path.unlink()

    if final_dir.exists():
        raise CollisionError(
            f"Destination '{final_dir}' appeared before promotion; refusing to overwrite."
        )

    os.replace(staging_dir, final_dir)
    _cleanup_empty_dir(staging_root)

    elapsed = time.perf_counter() - start
    return BuildResult(
        slug=slug,
        output_dir=final_dir,
        manifest_path=final_dir / "manifest.json",
        page_count=page_count,
        resumed_pages=resumed_pages,
        rendered_pages=rendered_pages,
        elapsed_seconds=elapsed,
        slug_collided=slug_collided,
        original_slug=original_slug,
    )
