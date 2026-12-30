"""Tests for Phase 4: img2pdf image sets, optional Office error, python-pptx extractor, Django dashboard."""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from PIL import Image

from flipbook.exceptions import FlipbookError
from flipbook.inputs import build_from_images, convert_office_to_pdf
from flipbook.models import BuildConfig
from flipbook.pipeline import build_book
from flipbook.pptx_extract import extract_pptx_assets

REPO_ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = REPO_ROOT / "schemas" / "manifest.schema.json"


def test_build_from_images_handles_png_rgba_and_webp(tmp_path: Path) -> None:
    img1 = tmp_path / "01.png"
    img2 = tmp_path / "02.webp"
    Image.new("RGBA", (400, 560), (59, 130, 246, 200)).save(img1, format="PNG")
    Image.new("RGB", (400, 560), (16, 185, 129)).save(img2, format="WEBP")

    books_root = tmp_path / "books"
    res = build_from_images(
        [img1, img2],
        BuildConfig(
            input_path=img1,
            output_root=books_root,
            slug="img-book",
            title="Image Book",
            show_progress=False,
        ),
    )
    assert res.page_count == 2
    manifest = json.loads(res.manifest_path.read_text(encoding="utf-8"))
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    assert list(Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(manifest)) == []
    assert (res.output_dir / "pages" / "001.webp").is_file()
    assert (res.output_dir / "pages" / "002.webp").is_file()


def test_office_conversion_raises_clear_error_without_libreoffice(tmp_path: Path) -> None:
    fake_docx = tmp_path / "report.docx"
    fake_docx.write_bytes(b"fake")
    with (
        patch("flipbook.inputs.find_libreoffice", return_value=None),
        pytest.raises(FlipbookError, match="LibreOffice"),
    ):
        convert_office_to_pdf(fake_docx, tmp_path / "out")


def test_pptx_extract_notes_and_embedded_gif(uniform_pdf: Path, tmp_path: Path) -> None:
    from pptx import Presentation
    from pptx.util import Inches

    # Create a tiny animated GIF
    gif_buf = io.BytesIO()
    f1 = Image.new("RGB", (64, 64), (255, 0, 0))
    f2 = Image.new("RGB", (64, 64), (0, 0, 255))
    f1.save(gif_buf, format="GIF", save_all=True, append_images=[f2], duration=120, loop=0)
    gif_path = tmp_path / "anim.gif"
    gif_path.write_bytes(gif_buf.getvalue())

    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    slide.notes_slide.notes_text_frame.text = "Welcome to slide 1!"
    slide.shapes.add_picture(str(gif_path), Inches(1), Inches(1), width=Inches(2))
    pptx_path = tmp_path / "deck.pptx"
    prs.save(str(pptx_path))

    books_root = tmp_path / "books"
    build_res = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="deck-book",
            show_progress=False,
        )
    )
    res = extract_pptx_assets(pptx_path, build_res.output_dir)
    assert res.notes_count == 1
    assert res.notes_path is not None and res.notes_path.is_file()
    notes = json.loads(res.notes_path.read_text(encoding="utf-8"))
    assert notes["1"] == "Welcome to slide 1!"
    assert len(res.media_files) == 1
    assert res.overlays_added == 1

    manifest = json.loads((build_res.output_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["features"]["presenter_mode"] is True
    assert manifest["features"]["overlays"][0]["type"] == "gif"


def test_django_dashboard_upload_status_and_delete(uniform_pdf: Path, tmp_path: Path) -> None:
    dash_dir = str(REPO_ROOT / "dashboard")
    if dash_dir not in sys.path:
        sys.path.insert(0, dash_dir)

    import os

    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "dashboard_project.settings")
    import django

    django.setup()
    from django.core.files.uploadedfile import SimpleUploadedFile
    from django.core.management import call_command
    from django.test import Client, override_settings

    books_root = tmp_path / "books"
    books_root.mkdir()
    upload_root = tmp_path / "uploads"
    db_path = tmp_path / "test.sqlite3"

    with override_settings(
        FLIPBOOK_BOOKS_ROOT=books_root,
        FLIPBOOK_UPLOAD_ROOT=upload_root,
        FLIPBOOK_SYNC_CONVERSION=True,
        DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": db_path}},
    ):
        call_command("migrate", verbosity=0)
        client = Client()

        # Upload PDF
        pdf_file = SimpleUploadedFile(
            "sample.pdf", uniform_pdf.read_bytes(), content_type="application/pdf"
        )
        resp = client.post(
            "/upload/",
            {"files": [pdf_file], "title": "Dash Demo", "slug": "dash-demo", "category": "Reports"},
        )
        assert resp.status_code == 302
        assert (books_root / "dash-demo" / "manifest.json").is_file()

        # Status API
        api_resp = client.get("/api/status/")
        assert api_resp.status_code == 200
        payload = api_resp.json()
        assert any(b["slug"] == "dash-demo" and b["status"] == "ready" for b in payload["books"])

        # Home page renders book title
        home_resp = client.get("/")
        assert home_resp.status_code == 200
        assert b"Dash Demo" in home_resp.content

        # Delete book
        del_resp = client.post("/delete/dash-demo/")
        assert del_resp.status_code == 302
        assert not (books_root / "dash-demo").exists()
