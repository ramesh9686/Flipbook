"""B3: Optional Tesseract OCR module for scanned/image-only PDF pages."""

from __future__ import annotations

import os
import re
import shutil
from pathlib import Path

from PIL import Image

from flipbook.exceptions import FlipbookError

_WHITESPACE_RE = re.compile(r"[ \t\r\f\v]+")
_NEWLINES_RE = re.compile(r"\n{3,}")
_NON_WS_RE = re.compile(r"\S")

_WINDOWS_DEFAULT_PATHS = (
    Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
    Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
)


class OcrNotAvailableError(FlipbookError):
    """Raised when `--ocr` is requested but pytesseract or Tesseract binary is missing."""


def _normalize_ocr_text(raw: str) -> str:
    lines = [_WHITESPACE_RE.sub(" ", line).strip() for line in raw.splitlines()]
    joined = "\n".join(line for line in lines if line)
    return _NEWLINES_RE.sub("\n\n", joined).strip()


def find_tesseract_binary() -> str | None:
    """Locate the Tesseract executable via env var, PATH, or default Windows install dirs."""
    env_cmd = os.environ.get("TESSERACT_CMD", "").strip()
    if env_cmd and Path(env_cmd).is_file():
        return env_cmd
    from_path = shutil.which("tesseract")
    if from_path:
        return from_path
    for candidate in _WINDOWS_DEFAULT_PATHS:
        if candidate.is_file():
            return str(candidate)
    return None


def is_tesseract_available() -> bool:
    """Return True if both `pytesseract` and a Tesseract executable are available."""
    try:
        import pytesseract  # noqa: F401
    except ImportError:
        return False
    return find_tesseract_binary() is not None


def ensure_tesseract_available() -> str:
    """Verify OCR runtime dependencies and raise an actionable error if missing."""
    try:
        import pytesseract
    except ImportError as exc:
        raise OcrNotAvailableError(
            "pytesseract is not installed. Install it with `pip install pytesseract`."
        ) from exc

    binary = find_tesseract_binary()
    if not binary:
        raise OcrNotAvailableError(
            "Tesseract OCR binary was not found. Install Tesseract to use `--ocr`:\n"
            "  - Windows: winget install UB-Mannheim.TesseractOCR\n"
            "  - macOS:   brew install tesseract\n"
            "  - Ubuntu:  sudo apt install tesseract-ocr\n"
            "Or set TESSERACT_CMD to the full path of tesseract.exe."
        )
    pytesseract.pytesseract.tesseract_cmd = binary
    return binary


def should_ocr_page(extracted_text: str, *, min_chars: int = 10) -> bool:
    """Return True when a page lacks a usable text layer (looks scanned/image-only)."""
    non_ws_count = len(_NON_WS_RE.findall(extracted_text or ""))
    return non_ws_count < min_chars


def run_ocr(image: Image.Image, *, lang: str = "eng") -> str:
    """Run Tesseract OCR on a PIL image and return normalized UTF-8 text."""
    binary = ensure_tesseract_available()
    import pytesseract

    pytesseract.pytesseract.tesseract_cmd = binary
    gray = image.convert("L") if image.mode != "L" else image
    try:
        raw = str(pytesseract.image_to_string(gray, lang=lang) or "")
    except Exception as exc:
        raise OcrNotAvailableError(f"Tesseract OCR failed (lang='{lang}'): {exc}") from exc
    return _normalize_ocr_text(raw)
