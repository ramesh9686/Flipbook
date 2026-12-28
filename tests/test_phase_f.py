"""Tests for Phase F: edition diff CLI/engine and schema support for presenter_mode & reader_notes."""

from __future__ import annotations

import json
from pathlib import Path

import pymupdf
from jsonschema import Draft202012Validator, FormatChecker

from flipbook.cli import main
from flipbook.diff import diff_books
from flipbook.models import BuildConfig
from flipbook.pipeline import build_book

SCHEMA_PATH = Path(__file__).resolve().parent.parent / "schemas" / "manifest.schema.json"


def _make_edition(path: Path, pages_text: list[str]) -> Path:
    doc = pymupdf.open()
    for text in pages_text:
        page = doc.new_page(width=400, height=560)
        page.insert_text((40, 80), text, fontsize=16)
    doc.save(str(path))
    doc.close()
    return path


def test_diff_books_detects_changed_and_added_pages(tmp_path: Path, capsys) -> None:
    pdf_v1 = _make_edition(tmp_path / "v1.pdf", ["Page one same", "Page two OLD"])
    pdf_v2 = _make_edition(
        tmp_path / "v2.pdf",
        ["Page one same", "Page two NEW updated", "Page three BRAND NEW"],
    )

    books_root = tmp_path / "books"
    build_book(BuildConfig(input_path=pdf_v1, output_root=books_root, slug="ed-v1", show_progress=False))
    build_book(
        BuildConfig(
            input_path=pdf_v2,
            output_root=books_root,
            slug="ed-v2",
            show_progress=False,
            features={"presenter_mode": True, "reader_notes": True},
        )
    )

    result = diff_books(books_root / "ed-v1", books_root / "ed-v2")
    assert result.changed_pages == [2]
    assert result.added_pages == [3]
    assert result.removed_pages == []

    data = json.loads(result.output_path.read_text(encoding="utf-8"))
    assert data["changed_count"] == 1
    assert data["added_count"] == 1

    # Validate updated manifest with presenter_mode + reader_notes + edition_diff
    manifest = json.loads((books_root / "ed-v2" / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["features"]["edition_diff"] is True
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    assert list(validator.iter_errors(manifest)) == []

    # Verify CLI wrapper
    assert main(["diff", "ed-v1", "ed-v2", "--output-root", str(books_root)]) == 0
    assert "1 changed, 1 added, 0 removed" in capsys.readouterr().out
