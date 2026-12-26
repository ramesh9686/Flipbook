"""Tests for manifest JSON schema validation."""

from __future__ import annotations

import json
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from flipbook.models import BuildConfig
from flipbook.pipeline import build_book

SCHEMA_PATH = Path(__file__).resolve().parent.parent / "schemas" / "manifest.schema.json"


def _load_validator() -> Draft202012Validator:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=FormatChecker())


def test_generated_manifest_matches_schema(sample_pdf: Path, tmp_path: Path) -> None:
    result = build_book(
        BuildConfig(
            input_path=sample_pdf,
            output_root=tmp_path / "books",
            slug="schema-check",
            title="Schema Check",
            show_progress=False,
        )
    )
    manifest = json.loads(result.manifest_path.read_text(encoding="utf-8"))
    validator = _load_validator()
    errors = list(validator.iter_errors(manifest))
    assert errors == []


def test_invalid_manifest_fails_schema() -> None:
    validator = _load_validator()
    bad_manifest = {
        "schema_version": "1.0",
        "slug": "BAD SLUG!",
        "title": "",
        "page_count": 0,
        "page_w": 100,
        "page_h": 100,
        "created": "2026-12-26T12:00:00Z",
        "cover": "pages/001.png",
        "toc": [],
        "links": [],
        "branding": {},
    }
    errors = list(validator.iter_errors(bad_manifest))
    assert len(errors) >= 3
