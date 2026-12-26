"""Tests for Phase C: zero-upload `/make/` static bundle & schema compatibility."""

from __future__ import annotations

import json
import re
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_PATH = ROOT / "schemas" / "manifest.schema.json"
MAKE_DIR = ROOT / "make"


def test_schema_accepts_pdfjs_backend() -> None:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    manifest = {
        "schema_version": "1.1",
        "slug": "browser-book",
        "title": "Browser Converted Book",
        "page_count": 2,
        "page_w": 893,
        "page_h": 1263,
        "created": "2026-12-26T08:00:00Z",
        "cover": "pages/001.webp",
        "cover_thumb": "thumbs/001.webp",
        "page_file_digits": 3,
        "has_mixed_sizes": False,
        "original_pdf": None,
        "backend": "pdfjs",
        "source_filename": "demo.pdf",
        "toc": [],
        "links": [],
        "branding": {"logo": None, "bg_color": "#0f172a", "accent_color": "#3b82f6"},
        "features": {"read_aloud": True, "text_view": True, "qr": True},
    }
    assert list(validator.iter_errors(manifest)) == []


def test_make_bundle_is_self_contained_with_zero_cdns() -> None:
    html = (MAKE_DIR / "index.html").read_text(encoding="utf-8")
    assert "https://" not in html
    assert "http://" not in html

    for rel in (
        "dist/styles.css",
        "vendor/pdf.min.mjs",
        "vendor/pdf.worker.min.mjs",
        "vendor/fflate.mjs",
        "src/js/converter.js",
        "src/js/make.js",
    ):
        assert (MAKE_DIR / rel).is_file(), f"Missing /make/{rel}"

    converter_src = (MAKE_DIR / "src" / "js" / "converter.js").read_text(encoding="utf-8")
    imports = re.findall(r"""from\s+["']([^"']+)["']""", converter_src)
    assert imports
    for spec in imports:
        assert spec.startswith("./") or spec.startswith("../"), f"External import found: {spec}"
