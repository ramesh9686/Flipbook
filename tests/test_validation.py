"""Tests for input, path, slug, URI, and branding validation helpers."""

from __future__ import annotations

from pathlib import Path

import pytest

from flipbook.exceptions import ValidationError
from flipbook.validation import (
    ensure_within_directory,
    sanitize_filename,
    sanitize_uri,
    validate_branding_color,
    validate_branding_logo,
    validate_build_options,
    validate_input_pdf,
    validate_slug,
)


def test_validate_input_pdf_rejects_missing_and_wrong_ext(tmp_path: Path) -> None:
    with pytest.raises(ValidationError, match="not found"):
        validate_input_pdf(tmp_path / "missing.pdf")

    txt = tmp_path / "notes.txt"
    txt.write_text("hello", encoding="utf-8")
    with pytest.raises(ValidationError, match="Unsupported file extension"):
        validate_input_pdf(txt)

    empty = tmp_path / "empty.pdf"
    empty.write_bytes(b"")
    with pytest.raises(ValidationError, match="empty"):
        validate_input_pdf(empty)


def test_validate_input_pdf_rejects_oversized(tmp_path: Path) -> None:
    pdf = tmp_path / "big.pdf"
    pdf.write_bytes(b"%PDF-1.4" + b"0" * 100)
    with pytest.raises(ValidationError, match="exceeds maximum"):
        validate_input_pdf(pdf, max_size_bytes=50)


def test_validate_slug() -> None:
    assert validate_slug("my-book-2") == "my-book-2"
    for bad in ("", "../escape", "UPPER", "has space", "a/b", "-leading", "trailing-"):
        with pytest.raises(ValidationError):
            validate_slug(bad)


def test_ensure_within_directory_blocks_traversal(tmp_path: Path) -> None:
    root = tmp_path / "books"
    root.mkdir()
    assert ensure_within_directory(root, root / "ok") == (root / "ok").resolve()
    with pytest.raises(ValidationError, match="outside allowed root"):
        ensure_within_directory(root, root / ".." / "outside")


def test_sanitize_filename_and_uri() -> None:
    assert sanitize_filename("../../caf\u00e9\x00.pdf") == "caf\u00e9.pdf"
    assert sanitize_uri("https://example.com/page") == "https://example.com/page"
    assert sanitize_uri("mailto:hi@example.com") == "mailto:hi@example.com"
    assert sanitize_uri("javascript:alert(1)") is None
    assert sanitize_uri("data:text/html,hi") is None


def test_validate_branding() -> None:
    assert validate_branding_color("#0f172a", "bg_color") == "#0f172a"
    assert validate_branding_color(None, "bg_color") is None
    with pytest.raises(ValidationError):
        validate_branding_color("red", "bg_color")

    assert validate_branding_logo("https://cdn.example.com/logo.png") == "https://cdn.example.com/logo.png"
    assert validate_branding_logo("assets/logo.svg") == "assets/logo.svg"
    with pytest.raises(ValidationError):
        validate_branding_logo("../logo.png")
    with pytest.raises(ValidationError):
        validate_branding_logo("javascript:x")


def test_validate_build_options() -> None:
    validate_build_options(
        scale=1.5,
        quality=80,
        thumb_width=200,
        thumb_quality=75,
        target_kb=200,
        min_quality=45,
    )
    with pytest.raises(ValidationError):
        validate_build_options(
            scale=0.1, quality=80, thumb_width=200, thumb_quality=75, target_kb=200, min_quality=45
        )
    with pytest.raises(ValidationError):
        validate_build_options(
            scale=1.5, quality=50, thumb_width=200, thumb_quality=75, target_kb=200, min_quality=80
        )
