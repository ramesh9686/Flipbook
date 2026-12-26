"""PyMuPDF (default) backend — AGPL-3.0 licence."""

from __future__ import annotations

import re
from pathlib import Path
from types import TracebackType
from typing import Any

from PIL import Image

from flipbook.exceptions import EncryptedPdfError, PdfConversionError
from flipbook.models import LinkAnnotation, TocEntry
from flipbook.validation import sanitize_uri

try:
    import pymupdf
except ImportError as _exc:  # pragma: no cover - exercised when optional dep missing
    raise ImportError("PyMuPDF is required for the 'pymupdf' backend.") from _exc

_WHITESPACE_RE = re.compile(r"[ \t\r\f\v]+")
_NEWLINES_RE = re.compile(r"\n{3,}")


def _normalize_text(raw: str) -> str:
    """Normalize excessive whitespace while preserving UTF-8 and paragraph breaks."""
    lines = [_WHITESPACE_RE.sub(" ", line).strip() for line in raw.splitlines()]
    joined = "\n".join(line for line in lines if line)
    return _NEWLINES_RE.sub("\n\n", joined).strip()


def _clamp01(value: float) -> float:
    return max(0.0, min(1.0, value))


class PyMuPdfDocument:
    """Opened PyMuPDF document implementing `PdfDocument`."""

    def __init__(self, doc: Any, path: Path) -> None:
        self._doc = doc
        self._path = path
        self._closed = False

    @property
    def page_count(self) -> int:
        return int(self._doc.page_count)

    def get_toc(self) -> list[TocEntry]:
        entries: list[TocEntry] = []
        raw_toc = self._doc.get_toc(simple=True) or []
        total = self.page_count
        for item in raw_toc:
            if len(item) < 3:
                continue
            level, title, page = int(item[0]), str(item[1]).strip(), int(item[2])
            if not title or page < 1:
                continue
            clamped_page = min(page, total) if total > 0 else page
            entries.append(TocEntry(title=title, page=clamped_page, level=max(1, level)))
        return entries

    def get_page_size(self, index: int) -> tuple[float, float]:
        page = self._doc.load_page(index)
        rect = page.rect
        return float(rect.width), float(rect.height)

    def render_page(self, index: int, scale: float) -> Image.Image:
        page = self._doc.load_page(index)
        matrix = pymupdf.Matrix(scale, scale)
        pixmap = page.get_pixmap(matrix=matrix, alpha=False)
        image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
        return image

    def extract_text(self, index: int) -> str:
        page = self._doc.load_page(index)
        return _normalize_text(page.get_text("text") or "")

    def extract_links(self, index: int) -> list[LinkAnnotation]:
        page = self._doc.load_page(index)
        page_rect = page.rect
        width = float(page_rect.width)
        height = float(page_rect.height)
        if width <= 0 or height <= 0:
            return []

        results: list[LinkAnnotation] = []
        total = self.page_count
        for raw in page.get_links() or []:
            from_rect = raw.get("from")
            if from_rect is None:
                continue
            x0 = _clamp01((float(from_rect.x0) - float(page_rect.x0)) / width)
            y0 = _clamp01((float(from_rect.y0) - float(page_rect.y0)) / height)
            x1 = _clamp01((float(from_rect.x1) - float(page_rect.x0)) / width)
            y1 = _clamp01((float(from_rect.y1) - float(page_rect.y0)) / height)
            if x1 <= x0 or y1 <= y0:
                continue

            kind = raw.get("kind")
            if kind == pymupdf.LINK_URI and raw.get("uri"):
                safe_uri = sanitize_uri(str(raw["uri"]))
                if safe_uri:
                    results.append(
                        LinkAnnotation(
                            page=index + 1,
                            type="uri",
                            rect=(x0, y0, x1, y1),
                            uri=safe_uri,
                        )
                    )
            elif kind == pymupdf.LINK_GOTO and raw.get("page") is not None:
                target = int(raw["page"]) + 1
                if 1 <= target <= total:
                    results.append(
                        LinkAnnotation(
                            page=index + 1,
                            type="goto",
                            rect=(x0, y0, x1, y1),
                            target_page=target,
                        )
                    )
        return results

    def close(self) -> None:
        if not self._closed:
            self._doc.close()
            self._closed = True

    def __enter__(self) -> PyMuPdfDocument:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: TracebackType | None,
    ) -> None:
        self.close()


class PyMuPdfBackend:
    """Backend powered by PyMuPDF (`pymupdf`)."""

    name = "pymupdf"
    licence = "AGPL-3.0"

    def open(self, path: Path) -> PyMuPdfDocument:
        try:
            doc = pymupdf.open(str(path))
        except Exception as exc:
            msg = str(exc).lower()
            if "password" in msg or "encrypt" in msg:
                raise EncryptedPdfError(
                    f"PDF '{path.name}' is encrypted or password-protected. "
                    "Decrypt it before converting."
                ) from exc
            raise PdfConversionError(f"Failed to open PDF '{path.name}': {exc}") from exc

        if doc.is_encrypted or doc.needs_pass:
            doc.close()
            raise EncryptedPdfError(
                f"PDF '{path.name}' is encrypted or password-protected. "
                "Decrypt it before converting."
            )

        if doc.page_count < 1:
            doc.close()
            raise PdfConversionError(f"PDF '{path.name}' contains zero pages.")

        return PyMuPdfDocument(doc, path)
