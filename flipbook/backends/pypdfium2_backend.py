"""pypdfium2 (permissive Apache-2.0 / BSD-3-Clause) alternative backend."""

from __future__ import annotations

import re
from pathlib import Path
from types import TracebackType
from typing import Any

from PIL import Image

from flipbook.exceptions import EncryptedPdfError, PdfConversionError
from flipbook.models import LinkAnnotation, TocEntry

try:
    import pypdfium2 as pdfium
except ImportError as _exc:  # pragma: no cover - exercised when optional dep missing
    raise ImportError("pypdfium2 is required for the 'pypdfium2' backend.") from _exc

_WHITESPACE_RE = re.compile(r"[ \t\r\f\v]+")
_NEWLINES_RE = re.compile(r"\n{3,}")


def _normalize_text(raw: str) -> str:
    lines = [_WHITESPACE_RE.sub(" ", line).strip() for line in raw.splitlines()]
    joined = "\n".join(line for line in lines if line)
    return _NEWLINES_RE.sub("\n\n", joined).strip()


class PyPdfium2Document:
    """Opened pypdfium2 document implementing `PdfDocument`."""

    def __init__(self, doc: Any, path: Path) -> None:
        self._doc = doc
        self._path = path
        self._closed = False

    @property
    def page_count(self) -> int:
        return len(self._doc)

    def get_toc(self) -> list[TocEntry]:
        entries: list[TocEntry] = []
        total = self.page_count
        try:
            toc_iter = self._doc.get_toc()
        except Exception:
            return entries

        for item in toc_iter:
            try:
                title = str(item.get_title() or "").strip()
                dest = item.get_dest()
                if not title or dest is None:
                    continue
                page_index = dest.get_index()
                if page_index is None or page_index < 0:
                    continue
                level = int(getattr(item, "get_level", lambda: 1)() or 1)
                page_num = min(int(page_index) + 1, total) if total > 0 else int(page_index) + 1
                entries.append(TocEntry(title=title, page=page_num, level=max(1, level)))
            except Exception:
                continue
        return entries

    def get_page_size(self, index: int) -> tuple[float, float]:
        page = self._doc[index]
        try:
            width, height = page.get_size()
            return float(width), float(height)
        finally:
            page.close()

    def render_page(self, index: int, scale: float) -> Image.Image:
        page = self._doc[index]
        try:
            bitmap = page.render(scale=scale)
            try:
                image = bitmap.to_pil().convert("RGB")
                return image
            finally:
                bitmap.close()
        finally:
            page.close()

    def extract_text(self, index: int) -> str:
        page = self._doc[index]
        try:
            textpage = page.get_textpage()
            try:
                raw = textpage.get_text_range() or ""
                return _normalize_text(raw)
            finally:
                textpage.close()
        finally:
            page.close()

    def extract_links(self, index: int) -> list[LinkAnnotation]:
        # pypdfium2 does not yet expose a high-level link rectangle API matching PyMuPDF.
        # Kept intentionally minimal in Phase 1; documented in ARCHITECTURE.md and README.md.
        _ = index
        return []

    def close(self) -> None:
        if not self._closed:
            self._doc.close()
            self._closed = True

    def __enter__(self) -> PyPdfium2Document:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: TracebackType | None,
    ) -> None:
        self.close()


class PyPdfium2Backend:
    """Permissive PDF backend powered by `pypdfium2` (PDFium)."""

    name = "pypdfium2"
    licence = "Apache-2.0 / BSD-3-Clause"

    def open(self, path: Path) -> PyPdfium2Document:
        try:
            doc = pdfium.PdfDocument(str(path))
        except Exception as exc:
            msg = str(exc).lower()
            if "password" in msg or "encrypt" in msg:
                raise EncryptedPdfError(
                    f"PDF '{path.name}' is encrypted or password-protected. "
                    "Decrypt it before converting."
                ) from exc
            raise PdfConversionError(f"Failed to open PDF '{path.name}': {exc}") from exc

        if len(doc) < 1:
            doc.close()
            raise PdfConversionError(f"PDF '{path.name}' contains zero pages.")

        return PyPdfium2Document(doc, path)
