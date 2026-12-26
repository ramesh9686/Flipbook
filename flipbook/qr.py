"""A2: Per-page QR code exporter (PNG / SVG) for print and deep links."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import qrcode
import qrcode.image.svg

from flipbook.exceptions import ValidationError
from flipbook.pipeline import page_filename_digits
from flipbook.validation import sanitize_uri

QrFormat = Literal["png", "svg", "both"]
_RANGE_RE = re.compile(r"^(\d+)(?:\s*-\s*(\d+))?$")


@dataclass(frozen=True, slots=True)
class QrExportResult:
    """Summary returned after exporting per-page QR codes."""

    slug: str
    out_dir: Path
    pages: list[int]
    files: list[Path]
    used_base_url: str | None


def parse_page_spec(spec: str, page_count: int) -> list[int]:
    """Parse a page range string like `'1-10'`, `'1,3,5-7'`, or `'all'`."""
    cleaned = spec.strip().lower()
    if not cleaned:
        raise ValidationError("Page selection cannot be empty.")
    if cleaned == "all":
        return list(range(1, page_count + 1))

    selected: set[int] = set()
    for part in cleaned.split(","):
        token = part.strip()
        if not token:
            continue
        match = _RANGE_RE.match(token)
        if not match:
            raise ValidationError(
                f"Invalid page specifier '{token}'. Use formats like '1-10', '1,3,5', or 'all'."
            )
        start = int(match.group(1))
        end = int(match.group(2)) if match.group(2) is not None else start
        if start < 1 or end < 1:
            raise ValidationError(f"Page numbers must be >= 1 (got '{token}').")
        if start > end:
            raise ValidationError(f"Page range start exceeds end in '{token}'.")
        if end > page_count:
            raise ValidationError(
                f"Page {end} exceeds book page count ({page_count})."
            )
        selected.update(range(start, end + 1))

    if not selected:
        raise ValidationError("No valid pages selected.")
    return sorted(selected)


def build_page_url(page_num: int, base_url: str | None = None) -> str:
    """Return the stable deep-link URL for a 1-indexed page."""
    if not base_url:
        return f"#page={page_num}"
    stripped = base_url.strip().split("#", 1)[0]
    safe = sanitize_uri(stripped)
    if not safe:
        raise ValidationError(f"Unsupported or invalid base URL: '{base_url}'.")
    return f"{safe}#page={page_num}"


def export_page_qrs(
    book_dir: Path,
    *,
    page_spec: str = "all",
    fmt: QrFormat = "both",
    base_url: str | None = None,
    out_dir: Path | None = None,
    box_size: int = 8,
    border: int = 2,
) -> QrExportResult:
    """Generate per-page PNG and/or SVG QR codes for a finished flipbook."""
    resolved_book = book_dir.expanduser().resolve()
    manifest_path = resolved_book / "manifest.json"
    if not manifest_path.is_file():
        raise ValidationError(f"Book manifest not found at {manifest_path}.")
    if fmt not in {"png", "svg", "both"}:
        raise ValidationError(f"Invalid QR format '{fmt}'. Expected png, svg, or both.")
    if not (2 <= box_size <= 40):
        raise ValidationError(f"box_size must be between 2 and 40 (got {box_size}).")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    page_count = int(manifest["page_count"])
    slug = str(manifest["slug"])
    digits = int(manifest.get("page_file_digits", page_filename_digits(page_count)))

    features = manifest.get("features") or {}
    effective_base_url = base_url or features.get("qr_base_url") or None

    pages = parse_page_spec(page_spec, page_count)
    target_dir = (out_dir or (resolved_book / "qr")).expanduser().resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    created_files: list[Path] = []
    for page_num in pages:
        url = build_page_url(page_num, effective_base_url)
        stem = f"page-{page_num:0{digits}d}"

        if fmt in {"png", "both"}:
            qr = qrcode.QRCode(
                version=None,
                error_correction=qrcode.constants.ERROR_CORRECT_M,
                box_size=box_size,
                border=border,
            )
            qr.add_data(url)
            qr.make(fit=True)
            img = qr.make_image(fill_color="#0f172a", back_color="#ffffff")
            png_path = target_dir / f"{stem}.png"
            img.save(png_path)
            created_files.append(png_path)

        if fmt in {"svg", "both"}:
            qr_svg = qrcode.QRCode(
                version=None,
                error_correction=qrcode.constants.ERROR_CORRECT_M,
                box_size=box_size,
                border=border,
                image_factory=qrcode.image.svg.SvgPathImage,
            )
            qr_svg.add_data(url)
            qr_svg.make(fit=True)
            svg_img = qr_svg.make_image()
            svg_path = target_dir / f"{stem}.svg"
            svg_img.save(str(svg_path))
            created_files.append(svg_path)

    return QrExportResult(
        slug=slug,
        out_dir=target_dir,
        pages=pages,
        files=created_files,
        used_base_url=effective_base_url,
    )
