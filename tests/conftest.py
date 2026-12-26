"""Shared pytest fixtures for flipbook converter tests."""

from __future__ import annotations

from pathlib import Path

import pymupdf
import pytest

from scripts.create_sample_pdf import create_sample_pdf


@pytest.fixture(scope="session")
def sample_pdf(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Create a 6-page sample PDF with TOC, links, Unicode text, and mixed page sizes."""
    out = tmp_path_factory.mktemp("pdfs") / "sample.pdf"
    return create_sample_pdf(out)


@pytest.fixture(scope="session")
def uniform_pdf(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Create a 3-page uniform A4 PDF."""
    out = tmp_path_factory.mktemp("pdfs") / "uniform.pdf"
    doc = pymupdf.open()
    for i in range(1, 4):
        page = doc.new_page(width=400, height=560)
        page.insert_text((40, 80), f"Uniform Page {i}", fontsize=20)
        page.insert_text((40, 120), f"Searchable keyword page{i}", fontsize=12)
    doc.save(str(out))
    doc.close()
    return out


@pytest.fixture(scope="session")
def encrypted_pdf(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Create a password-protected PDF."""
    out = tmp_path_factory.mktemp("pdfs") / "secret.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=300, height=400)
    page.insert_text((40, 80), "Top Secret", fontsize=18)
    doc.save(
        str(out),
        encryption=pymupdf.PDF_ENCRYPT_AES_256,
        owner_pw="owner123",
        user_pw="user123",
    )
    doc.close()
    return out


@pytest.fixture(scope="session")
def corrupt_pdf(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Create a corrupt non-PDF file with `.pdf` extension."""
    out = tmp_path_factory.mktemp("pdfs") / "corrupt.pdf"
    out.write_bytes(b"not a valid pdf header at all")
    return out
