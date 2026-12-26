"""Swappable PDF rendering backend interface."""

from flipbook.backends.base import PdfBackend, PdfDocument
from flipbook.backends.factory import get_backend, list_backends

__all__ = ["PdfBackend", "PdfDocument", "get_backend", "list_backends"]
