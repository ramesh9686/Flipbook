"""Tests for swappable PDF backends (PyMuPDF and pypdfium2)."""

from __future__ import annotations

from pathlib import Path

import pytest

from flipbook.backends import get_backend, list_backends
from flipbook.exceptions import (
    BackendNotAvailableError,
    EncryptedPdfError,
    PdfConversionError,
)


def test_list_backends_and_unknown() -> None:
    backends = list_backends()
    assert "pymupdf" in backends
    assert "pypdfium2" in backends
    with pytest.raises(BackendNotAvailableError):
        get_backend("nonexistent")


@pytest.mark.parametrize("backend_name", ["pymupdf", "pypdfium2"])
def test_backend_renders_and_extracts(backend_name: str, sample_pdf: Path) -> None:
    backend = get_backend(backend_name)
    with backend.open(sample_pdf) as doc:
        assert doc.page_count == 6
        w1, h1 = doc.get_page_size(0)
        w5, h5 = doc.get_page_size(4)
        assert h1 > w1  # Portrait page 1
        assert w5 > h5  # Landscape page 5

        img = doc.render_page(0, 0.5)
        assert img.mode == "RGB"
        assert img.width > 100 and img.height > 100
        img.close()

        text = doc.extract_text(1)
        assert "Architecture Overview" in text

        toc = doc.get_toc()
        assert len(toc) >= 1


def test_pymupdf_extracts_links_and_toc(sample_pdf: Path) -> None:
    backend = get_backend("pymupdf")
    with backend.open(sample_pdf) as doc:
        toc = doc.get_toc()
        assert any(entry.title.startswith("Chapter 1") and entry.page == 2 for entry in toc)
        assert any(entry.level == 2 for entry in toc)

        links = doc.extract_links(1)
        assert len(links) == 2
        types = {link.type for link in links}
        assert types == {"uri", "goto"}
        uri_link = next(link for link in links if link.type == "uri")
        goto_link = next(link for link in links if link.type == "goto")
        assert uri_link.uri == "https://example.com"
        assert goto_link.target_page == 4
        for coord in uri_link.rect:
            assert 0.0 <= coord <= 1.0


@pytest.mark.parametrize("backend_name", ["pymupdf", "pypdfium2"])
def test_backend_rejects_encrypted_pdf(backend_name: str, encrypted_pdf: Path) -> None:
    backend = get_backend(backend_name)
    with pytest.raises(EncryptedPdfError):
        backend.open(encrypted_pdf)


@pytest.mark.parametrize("backend_name", ["pymupdf", "pypdfium2"])
def test_backend_rejects_corrupt_pdf(backend_name: str, corrupt_pdf: Path) -> None:
    backend = get_backend(backend_name)
    with pytest.raises(PdfConversionError):
        backend.open(corrupt_pdf)
