"""Input normalization helpers: image sets (`img2pdf`) and optional Office conversion."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from collections.abc import Sequence
from pathlib import Path

from PIL import Image

from flipbook.exceptions import FlipbookError, ValidationError
from flipbook.models import BuildConfig, BuildResult
from flipbook.pipeline import build_book

OFFICE_EXTENSIONS = frozenset({".docx", ".pptx", ".xlsx", ".odt", ".odp", ".ods", ".rtf"})
IMAGE_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"})


def find_libreoffice() -> str | None:
    """Locate LibreOffice `soffice` executable if installed on PATH or standard Windows paths."""
    found = shutil.which("soffice") or shutil.which("libreoffice")
    if found:
        return found
    for candidate in (
        Path(r"C:\Program Files\LibreOffice\program\soffice.exe"),
        Path(r"C:\Program Files (x86)\LibreOffice\program\soffice.exe"),
    ):
        if candidate.is_file():
            return str(candidate)
    return None


def convert_office_to_pdf(input_path: Path, out_dir: Path, *, timeout_seconds: int = 120) -> Path:
    """Convert DOCX/PPTX/XLSX to PDF via headless LibreOffice when installed.

    Raises a clear, actionable `FlipbookError` when LibreOffice is absent.
    """
    resolved = input_path.expanduser().resolve()
    if not resolved.is_file():
        raise ValidationError(f"Office file not found: {input_path}")
    if resolved.suffix.lower() not in OFFICE_EXTENSIONS:
        raise ValidationError(f"Unsupported Office extension: {resolved.suffix}")

    soffice = find_libreoffice()
    if not soffice:
        raise FlipbookError(
            f"LibreOffice ('soffice') is not installed, so '{resolved.name}' cannot be "
            "converted automatically. Export it to PDF from Word/PowerPoint/Excel (or Google "
            "Docs/Slides) and pass the PDF, or install LibreOffice later."
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        [
            soffice,
            "--headless",
            "--convert-to",
            "pdf",
            "--outdir",
            str(out_dir),
            str(resolved),
        ],
        capture_output=True,
        text=True,
        timeout=timeout_seconds,
        check=False,
    )
    pdf_path = out_dir / f"{resolved.stem}.pdf"
    if proc.returncode != 0 or not pdf_path.is_file():
        detail = (proc.stderr or proc.stdout).strip() or f"exit {proc.returncode}"
        raise FlipbookError(f"LibreOffice failed to convert '{resolved.name}': {detail}")
    return pdf_path


def images_to_pdf(image_paths: Sequence[Path], output_pdf: Path) -> Path:
    """Combine image files into a single PDF using `img2pdf` (converting WebP/RGBA via Pillow)."""
    import img2pdf

    if not image_paths:
        raise ValidationError("No image files provided to combine into PDF.")

    prepared: list[Path | bytes] = []
    temp_dir = Path(tempfile.mkdtemp(prefix="flipbook_img_"))
    try:
        for idx, raw_path in enumerate(image_paths, start=1):
            path = raw_path.expanduser().resolve()
            if not path.is_file():
                raise ValidationError(f"Image file not found: {raw_path}")
            if path.suffix.lower() not in IMAGE_EXTENSIONS:
                raise ValidationError(f"Unsupported image extension: {path.suffix} ({path.name})")

            # img2pdf handles JPEG/PNG directly (without alpha) and needs RGB PNG/JPEG for WebP/RGBA
            needs_convert = path.suffix.lower() in {".webp", ".bmp"}
            if not needs_convert:
                with Image.open(path) as img:
                    if img.mode in {"RGBA", "LA", "P"}:
                        needs_convert = True
            if needs_convert:
                rgb_path = temp_dir / f"{idx:04d}.png"
                with Image.open(path) as img:
                    bg = Image.new("RGB", img.size, (255, 255, 255))
                    if img.mode in {"RGBA", "LA"}:
                        bg.paste(img, mask=img.split()[-1])
                    elif img.mode == "P":
                        rgba = img.convert("RGBA")
                        bg.paste(rgba, mask=rgba.split()[-1])
                    else:
                        bg = img.convert("RGB")
                    bg.save(rgb_path, format="PNG")
                prepared.append(rgb_path)
            else:
                prepared.append(path)

        output_pdf.parent.mkdir(parents=True, exist_ok=True)
        pdf_bytes = img2pdf.convert([str(p) for p in prepared])
        output_pdf.write_bytes(pdf_bytes)
        return output_pdf
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)


def collect_images_from_dir(images_dir: Path) -> list[Path]:
    """Return naturally sorted image files from a directory."""
    resolved = images_dir.expanduser().resolve()
    if not resolved.is_dir():
        raise ValidationError(f"Image directory not found: {images_dir}")
    files = [
        p
        for p in resolved.iterdir()
        if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    ]
    files.sort(key=lambda p: p.name.lower())
    if not files:
        raise ValidationError(f"No supported image files found in {images_dir}")
    return files


def build_from_images(image_paths: Sequence[Path], config: BuildConfig) -> BuildResult:
    """Convert an ordered sequence of images to PDF with `img2pdf`, then run `build_book`."""
    with tempfile.TemporaryDirectory(prefix="flipbook_imgpdf_") as tmp:
        combined_pdf = Path(tmp) / f"{config.slug or 'images-book'}.pdf"
        images_to_pdf(image_paths, combined_pdf)
        pdf_cfg = BuildConfig(
            input_path=combined_pdf,
            output_root=config.output_root,
            slug=config.slug,
            title=config.title or "Image Flipbook",
            backend=config.backend,
            scale=config.scale,
            quality=config.quality,
            thumb_width=config.thumb_width,
            target_kb=config.target_kb,
            min_quality=config.min_quality,
            copy_original=config.copy_original,
            resume=False,
            fail_on_collision=config.fail_on_collision,
            show_progress=config.show_progress,
            branding=config.branding,
            features=config.features,
            category=config.category,
            ocr=config.ocr,
            ocr_lang=config.ocr_lang,
        )
        return build_book(pdf_cfg)
