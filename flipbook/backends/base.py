"""Protocol definitions for swappable PDF backends."""

from __future__ import annotations

from pathlib import Path
from types import TracebackType
from typing import Protocol

from PIL import Image

from flipbook.models import LinkAnnotation, TocEntry


class PdfDocument(Protocol):
    """Opened PDF document handle exposing rendering and metadata extraction."""

    @property
    def page_count(self) -> int:
        """Total number of pages in the document."""

    def get_toc(self) -> list[TocEntry]:
        """Return normalized document outline / table of contents entries."""

    def get_page_size(self, index: int) -> tuple[float, float]:
        """Return `(width, height)` in PDF points for 0-based page `index`."""

    def render_page(self, index: int, scale: float) -> Image.Image:
        """Render 0-based page `index` at `scale` (1.0 == 72 DPI) as an RGB PIL Image."""

    def extract_text(self, index: int) -> str:
        """Extract normalized plain text for 0-based page `index`."""

    def extract_links(self, index: int) -> list[LinkAnnotation]:
        """Extract clickable link annotations with normalized [0..1] rects."""

    def close(self) -> None:
        """Release underlying native resources."""

    def __enter__(self) -> PdfDocument: ...

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc_val: BaseException | None,
        exc_tb: TracebackType | None,
    ) -> None: ...


class PdfBackend(Protocol):
    """Factory protocol for opening PDF files with a specific engine."""

    name: str
    licence: str

    def open(self, path: Path) -> PdfDocument:
        """Open a PDF file and return a `PdfDocument` context manager."""
