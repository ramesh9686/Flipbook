"""Tests for Phase D: books/index.json generator and self-contained /library/ bundle."""

from __future__ import annotations

import json
from pathlib import Path

from flipbook.cli import main
from flipbook.index_gen import build_books_index
from flipbook.models import BuildConfig
from flipbook.pipeline import build_book

ROOT = Path(__file__).resolve().parent.parent
LIBRARY_DIR = ROOT / "library"


def test_build_books_index_and_cli(uniform_pdf: Path, tmp_path: Path, capsys) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="alpha-book",
            title="Alpha Book",
            show_progress=False,
            features={"read_aloud": True, "qr": True},
        )
    )
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="beta-book",
            title="Beta Book",
            show_progress=False,
        )
    )

    result = build_books_index(books_root)
    assert result.book_count == 2
    data = json.loads(result.index_path.read_text(encoding="utf-8"))
    assert data["book_count"] == 2
    alpha = next(b for b in data["books"] if b["slug"] == "alpha-book")
    assert alpha["cover_thumb"] == "alpha-book/thumbs/001.webp"
    assert "accessible" in alpha["tags"]

    assert main(
        [
            "index",
            "--output-root",
            str(books_root),
            "--categories",
            "alpha-book=Guides,beta-book=Reports",
        ]
    ) == 0
    assert "Indexed 2 book(s)" in capsys.readouterr().out
    updated = json.loads((books_root / "index.json").read_text(encoding="utf-8"))
    assert set(updated["categories"]) == {"Guides", "Reports"}
    assert next(b for b in updated["books"] if b["slug"] == "beta-book")["category"] == "Reports"


def test_library_bundle_has_zero_cdns() -> None:
    html = (LIBRARY_DIR / "index.html").read_text(encoding="utf-8")
    assert "https://" not in html
    assert "http://" not in html

    for rel in (
        "dist/styles.css",
        "vendor/three.module.js",
        "vendor/three.core.js",
        "vendor/OrbitControls.js",
        "src/js/library.js",
        "src/js/room3d.js",
        "src/js/grid2d.js",
    ):
        assert (LIBRARY_DIR / rel).is_file(), f"Missing /library/{rel}"
