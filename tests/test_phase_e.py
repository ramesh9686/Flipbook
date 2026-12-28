"""Tests for Phase E: live data page overlays (`chart`, `table`, `globe`) and CLI."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

from flipbook.cli import main
from flipbook.exceptions import ValidationError
from flipbook.export_single import export_single_file
from flipbook.models import BuildConfig
from flipbook.overlays import add_overlay, parse_bbox, validate_overlay_src
from flipbook.pipeline import build_book

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / "schemas" / "manifest.schema.json"
VIEWER_DIR = ROOT / "viewer"


def test_parse_bbox_valid_and_invalid() -> None:
    assert parse_bbox("0.1, 0.5, 0.8, 0.35") == [0.1, 0.5, 0.8, 0.35]
    for bad in ("0.1,0.2,0.3", "0.5,0.5,0.7,0.2", "-0.1,0.2,0.3,0.3", "0.1,0.2,0,0.3", "a,b,c,d"):
        with pytest.raises(ValidationError):
            parse_bbox(bad)


def test_validate_overlay_src_blocks_traversal(tmp_path: Path) -> None:
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "sales.json").write_text("{}", encoding="utf-8")
    rel, exists = validate_overlay_src(tmp_path, "data/sales.json")
    assert rel == "data/sales.json"
    assert exists is True

    for bad in ("../secret.json", "/etc/passwd", "https://evil.example/data.json"):
        with pytest.raises(ValidationError):
            validate_overlay_src(tmp_path, bad)

    # video & link-card allow safe external HTTPS links while blocking javascript:
    url, exists_url = validate_overlay_src(
        tmp_path, "https://www.youtube.com/watch?v=aqz-KE-bpKQ", overlay_type="video"
    )
    assert url.startswith("https://")
    assert exists_url is True
    with pytest.raises(ValidationError):
        validate_overlay_src(tmp_path, "javascript:alert(1)", overlay_type="link-card")


def test_add_overlay_cli_schema_and_single_file_embed(
    uniform_pdf: Path, tmp_path: Path, capsys
) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="live-book",
            show_progress=False,
        )
    )
    book_dir = books_root / "live-book"
    (book_dir / "data").mkdir()
    (book_dir / "data" / "metrics.json").write_text(
        json.dumps({"labels": ["Q1", "Q2"], "values": [40, 75]}), encoding="utf-8"
    )

    code = main(
        [
            "add-overlay",
            "live-book",
            "--output-root",
            str(books_root),
            "--page",
            "2",
            "--type",
            "chart",
            "--src",
            "data/metrics.json",
            "--bbox",
            "0.1,0.5,0.8,0.35",
            "--config",
            '{"chartType":"bar","title":"Sales"}',
        ]
    )
    assert code == 0
    assert "Added chart overlay on page 2" in capsys.readouterr().out

    manifest = json.loads((book_dir / "manifest.json").read_text(encoding="utf-8"))
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    assert list(validator.iter_errors(manifest)) == []

    # Replacing same (page, src) should not duplicate
    add_overlay(
        book_dir,
        page=2,
        overlay_type="table",
        src="data/metrics.json",
        bbox=[0.1, 0.5, 0.8, 0.35],
    )
    manifest = json.loads((book_dir / "manifest.json").read_text(encoding="utf-8"))
    assert len(manifest["features"]["overlays"]) == 1
    assert manifest["features"]["overlays"][0]["type"] == "table"

    # Single-file export embeds overlay data + overlays.js module
    html = export_single_file(
        book_dir,
        viewer_dir=VIEWER_DIR,
        output_path=tmp_path / "live.html",
    ).output_path.read_text(encoding="utf-8")
    assert "window.__FLIPBOOK_OVERLAYS_MODULE__ = { mountPageOverlays }" in html
    assert '"data/metrics.json"' in html
