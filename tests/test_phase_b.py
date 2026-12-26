"""Tests for Phase B: optional Tesseract OCR, Read-Aloud & Text View flags/bundling."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf
import pytest
from PIL import Image, ImageDraw

from flipbook.export_single import export_single_file
from flipbook.models import BuildConfig
from flipbook.ocr import OcrNotAvailableError, ensure_tesseract_available, should_ocr_page
from flipbook.pipeline import build_book

VIEWER_DIR = Path(__file__).resolve().parent.parent / "viewer"


def _make_scanned_pdf(path: Path) -> Path:
    """Create a 2-page PDF: page 1 image-only (no text layer), page 2 normal text."""
    img = Image.new("RGB", (500, 700), "white")
    draw = ImageDraw.Draw(img)
    draw.text((40, 80), "SCANNED TEXT SAMPLE", fill="black")
    img_path = path.parent / "scan_tmp.png"
    img.save(img_path)

    doc = pymupdf.open()
    p1 = doc.new_page(width=400, height=560)
    p1.insert_image(p1.rect, filename=str(img_path))
    p2 = doc.new_page(width=400, height=560)
    p2.insert_text((40, 80), "This page already has a real PDF text layer.", fontsize=14)
    doc.save(str(path))
    doc.close()
    img_path.unlink(missing_ok=True)
    return path


def test_should_ocr_page() -> None:
    assert should_ocr_page("") is True
    assert should_ocr_page("   \n  \t ") is True
    assert should_ocr_page("123") is True
    assert should_ocr_page("This page has selectable text.") is False


def test_missing_tesseract_gives_clear_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("flipbook.ocr.find_tesseract_binary", lambda: None)
    with pytest.raises(OcrNotAvailableError, match=r"winget install|brew install|apt install"):
        ensure_tesseract_available()


def test_pipeline_ocr_marks_search_entries_with_source_ocr(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pdf = _make_scanned_pdf(tmp_path / "scanned.pdf")
    monkeypatch.setattr("flipbook.pipeline.ensure_tesseract_available", lambda: "tesseract")
    monkeypatch.setattr(
        "flipbook.pipeline.run_ocr",
        lambda image, lang="eng": "OCR extracted scanned words",
    )

    result = build_book(
        BuildConfig(
            input_path=pdf,
            output_root=tmp_path / "books",
            slug="ocr-demo",
            ocr=True,
            show_progress=False,
            features={"ocr": True, "read_aloud": True, "text_view": True},
        )
    )
    search = json.loads((result.output_dir / "search.json").read_text(encoding="utf-8"))
    assert len(search) == 2
    assert search[0]["text"] == "OCR extracted scanned words"
    assert search[0]["source"] == "ocr"
    assert "real PDF text layer" in search[1]["text"]
    assert "source" not in search[1]


def test_export_single_bundles_phase_b_only_when_flagged(
    uniform_pdf: Path, tmp_path: Path
) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="plain-b",
            show_progress=False,
        )
    )
    plain_html = export_single_file(
        books_root / "plain-b",
        viewer_dir=VIEWER_DIR,
        output_path=tmp_path / "plain.html",
    ).output_path.read_text(encoding="utf-8")
    assert "window.__FLIPBOOK_READ_ALOUD_MODULE__ = {" not in plain_html
    assert "window.__FLIPBOOK_TEXT_VIEW_MODULE__ = {" not in plain_html

    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="a11y-b",
            show_progress=False,
            features={"read_aloud": True, "text_view": True},
        )
    )
    a11y_html = export_single_file(
        books_root / "a11y-b",
        viewer_dir=VIEWER_DIR,
        output_path=tmp_path / "a11y.html",
    ).output_path.read_text(encoding="utf-8")
    assert "window.__FLIPBOOK_READ_ALOUD_MODULE__ = { ReadAloudController }" in a11y_html
    assert "window.__FLIPBOOK_TEXT_VIEW_MODULE__ = { TextViewController }" in a11y_html
