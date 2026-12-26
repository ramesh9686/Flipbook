"""Tests for Unicode-safe, collision-avoiding slug generation."""

from __future__ import annotations

from pathlib import Path

import pytest

from flipbook.exceptions import ValidationError
from flipbook.slug import resolve_unique_slug, slugify


def test_slugify_basic_and_accents() -> None:
    assert slugify("My Great Book!") == "my-great-book"
    assert slugify("Caf\u00e9 R\u00e9sum\u00e9 2026") == "cafe-resume-2026"
    assert slugify("  multiple---spaces___here  ") == "multiple-spaces-here"


def test_slugify_non_ascii_fallback_hash() -> None:
    slug_jp = slugify("\u65e5\u672c\u8a9e\u306e\u672c")
    slug_hi = slugify("\u0928\u092e\u0938\u094d\u0924\u0947")
    assert slug_jp.startswith("book-")
    assert slug_hi.startswith("book-")
    assert slug_jp != slug_hi
    assert slug_jp == slugify("\u65e5\u672c\u8a9e\u306e\u672c")


def test_slugify_truncates_cleanly() -> None:
    long_title = "word-" * 30
    result = slugify(long_title, max_length=24)
    assert len(result) <= 24
    assert not result.endswith("-")


def test_slugify_empty_raises() -> None:
    with pytest.raises(ValidationError):
        slugify("   ")


def test_resolve_unique_slug_avoids_existing_and_staging(tmp_path: Path) -> None:
    (tmp_path / "my-book").mkdir()
    (tmp_path / ".staging" / "my-book-2").mkdir(parents=True)

    slug, collided = resolve_unique_slug("My Book", tmp_path)
    assert slug == "my-book-3"
    assert collided is True


def test_resolve_unique_slug_fresh(tmp_path: Path) -> None:
    slug, collided = resolve_unique_slug("Fresh Book", tmp_path)
    assert slug == "fresh-book"
    assert collided is False
