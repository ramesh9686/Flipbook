"""Tests for Phase A: single-file offline export, optional PWA, and per-page QR codes."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from PIL import Image

from flipbook.cli import main
from flipbook.exceptions import ValidationError
from flipbook.export_single import export_single_file
from flipbook.models import BuildConfig
from flipbook.pipeline import build_book
from flipbook.pwa import generate_pwa_assets
from flipbook.qr import build_page_url, export_page_qrs, parse_page_spec

SCHEMA_PATH = Path(__file__).resolve().parent.parent / "schemas" / "manifest.schema.json"
VIEWER_DIR = Path(__file__).resolve().parent.parent / "viewer"


def _validator() -> Draft202012Validator:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=FormatChecker())


def test_parse_page_spec_valid_and_invalid() -> None:
    assert parse_page_spec("all", 6) == [1, 2, 3, 4, 5, 6]
    assert parse_page_spec("1-3, 5", 6) == [1, 2, 3, 5]
    assert parse_page_spec("3,1-3", 6) == [1, 2, 3]

    for bad in ("", "0", "7", "4-2", "abc", "1-9"):
        with pytest.raises(ValidationError):
            parse_page_spec(bad, 6)


def test_build_page_url() -> None:
    assert build_page_url(4) == "#page=4"
    assert (
        build_page_url(4, "https://flipbook.ramesh13.online/viewer/?book=demo#old")
        == "https://flipbook.ramesh13.online/viewer/?book=demo#page=4"
    )
    with pytest.raises(ValidationError):
        build_page_url(1, "javascript:alert(1)")


def test_manifest_schema_accepts_v1_0_and_v1_1_features(uniform_pdf: Path, tmp_path: Path) -> None:
    v = _validator()
    result = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=tmp_path / "books",
            slug="feat-book",
            show_progress=False,
            features={
                "single_file": True,
                "pwa": True,
                "qr": True,
                "qr_base_url": "https://example.com/viewer/?book=feat-book",
            },
        )
    )
    manifest = json.loads(result.manifest_path.read_text(encoding="utf-8"))
    assert manifest["schema_version"] == "1.1"
    assert list(v.iter_errors(manifest)) == []

    # Legacy v1.0 without features must stay valid
    legacy = {k: val for k, val in manifest.items() if k != "features"}
    legacy["schema_version"] = "1.0"
    assert list(v.iter_errors(legacy)) == []


def test_export_single_file_and_low_res(sample_pdf: Path, tmp_path: Path) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=sample_pdf,
            output_root=books_root,
            slug="offline-demo",
            title="Offline Demo",
            show_progress=False,
            features={"qr": True, "single_file": True},
        )
    )
    book_dir = books_root / "offline-demo"

    full = export_single_file(
        book_dir,
        viewer_dir=VIEWER_DIR,
        output_path=tmp_path / "exports" / "full.html",
    )
    low = export_single_file(
        book_dir,
        viewer_dir=VIEWER_DIR,
        output_path=tmp_path / "exports" / "low.html",
        low_res=True,
        low_res_max_width=400,
        low_res_quality=55,
    )

    assert full.output_path.is_file()
    assert low.output_path.is_file()
    assert low.size_bytes < full.size_bytes
    assert full.warned_large is False

    html = full.output_path.read_text(encoding="utf-8")
    assert "window.__FLIPBOOK_EMBEDDED__" in html
    assert "window.__FLIPBOOK_QR_MODULE__" in html
    assert "data:image/webp;base64," in html
    assert '<script src="./vendor/page-flip.browser.js"></script>' not in html
    assert '<link rel="stylesheet" href="./dist/styles.css" />' not in html
    assert '<script type="module" src="./src/js/app.js"></script>' not in html
    assert "Offline Demo" in html


def test_export_single_omits_qr_bundle_when_flag_absent(uniform_pdf: Path, tmp_path: Path) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="plain-book",
            show_progress=False,
        )
    )
    res = export_single_file(
        books_root / "plain-book",
        viewer_dir=VIEWER_DIR,
        output_path=tmp_path / "plain.html",
    )
    html = res.output_path.read_text(encoding="utf-8")
    assert "window.__QR_LIB__" not in html
    assert "window.__FLIPBOOK_QR_MODULE__ = {" not in html


def test_generate_pwa_assets(uniform_pdf: Path, tmp_path: Path) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="pwa-book",
            title="PWA Book",
            show_progress=False,
            features={"pwa": True},
        )
    )
    book_dir = books_root / "pwa-book"
    res = generate_pwa_assets(book_dir)

    assert (book_dir / "manifest.webmanifest").is_file()
    assert (book_dir / "sw.js").is_file()
    assert (book_dir / "icons" / "icon-192.png").is_file()
    assert (book_dir / "icons" / "icon-512.png").is_file()
    with Image.open(book_dir / "icons" / "icon-192.png") as icon:
        assert icon.size == (192, 192)
    sw = (book_dir / "sw.js").read_text(encoding="utf-8")
    assert "./pages/001.webp" in sw
    assert res.cache_name.startswith("flipbook-pwa-book-")


def test_export_page_qrs_png_and_svg(uniform_pdf: Path, tmp_path: Path) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="qr-book",
            show_progress=False,
            features={"qr": True, "qr_base_url": "https://example.com/viewer/?book=qr-book"},
        )
    )
    res = export_page_qrs(books_root / "qr-book", page_spec="1-2", fmt="both")
    assert len(res.files) == 4
    assert (res.out_dir / "page-001.png").is_file()
    assert (res.out_dir / "page-001.svg").is_file()
    svg = (res.out_dir / "page-002.svg").read_text(encoding="utf-8")
    assert "<svg" in svg
    assert res.used_base_url == "https://example.com/viewer/?book=qr-book"


def test_cli_phase_a_commands(uniform_pdf: Path, tmp_path: Path, capsys) -> None:
    books_root = tmp_path / "books"
    assert (
        main(
            [
                "build",
                str(uniform_pdf),
                "--slug",
                "cli-a",
                "--output",
                str(books_root),
                "--enable-qr",
                "--enable-pwa",
                "--enable-single-file",
                "--qr-base-url",
                "https://example.com/viewer/?book=cli-a",
                "--quiet",
            ]
        )
        == 0
    )
    assert (
        main(
            [
                "qr",
                "cli-a",
                "--output-root",
                str(books_root),
                "--pages",
                "1-2",
                "--format",
                "svg",
            ]
        )
        == 0
    )
    assert "Exported 2 QR file(s)" in capsys.readouterr().out

    out_html = tmp_path / "cli-a.html"
    assert (
        main(
            [
                "export-single",
                "cli-a",
                "--output-root",
                str(books_root),
                "--out",
                str(out_html),
                "--viewer-dir",
                str(VIEWER_DIR),
                "--pwa",
            ]
        )
        == 0
    )
    out_text = capsys.readouterr().out
    assert "Exported single-file offline HTML" in out_text
    assert "Generated PWA assets" in out_text
    assert out_html.is_file()
