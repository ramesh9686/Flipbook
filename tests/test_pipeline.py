"""End-to-end tests for the atomic flipbook conversion pipeline."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest
from PIL import Image

from flipbook.exceptions import CollisionError, EncryptedPdfError, ResumeMismatchError
from flipbook.models import Branding, BuildConfig
from flipbook.pipeline import build_book, format_page_stem


def test_format_page_stem_padding() -> None:
    assert format_page_stem(1, 5) == "001"
    assert format_page_stem(42, 300) == "042"
    assert format_page_stem(1, 1200) == "0001"
    assert format_page_stem(1200, 1200) == "1200"


def test_build_book_full_output_format(sample_pdf: Path, tmp_path: Path) -> None:
    output_root = tmp_path / "books"
    result = build_book(
        BuildConfig(
            input_path=sample_pdf,
            output_root=output_root,
            slug="my-book",
            title="My Book",
            branding=Branding(bg_color="#0f172a", accent_color="#3b82f6"),
            show_progress=False,
        )
    )

    assert result.slug == "my-book"
    assert result.page_count == 6
    assert result.rendered_pages == 6
    assert result.resumed_pages == 0
    assert result.output_dir == (output_root / "my-book").resolve()
    assert not (output_root / ".staging").exists()

    # Exact required files
    assert (result.output_dir / "manifest.json").is_file()
    assert (result.output_dir / "search.json").is_file()
    assert (result.output_dir / "original.pdf").is_file()

    for i in range(1, 7):
        page_file = result.output_dir / "pages" / f"{i:03d}.webp"
        thumb_file = result.output_dir / "thumbs" / f"{i:03d}.webp"
        assert page_file.is_file()
        assert thumb_file.is_file()
        with Image.open(thumb_file) as thumb:
            assert thumb.width == 200

    manifest = json.loads((result.output_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["title"] == "My Book"
    assert manifest["cover"] == "pages/001.webp"
    assert manifest["has_mixed_sizes"] is True
    assert len(manifest["page_sizes"]) == 6
    assert manifest["page_sizes"][4]["w"] > manifest["page_sizes"][4]["h"]
    assert manifest["branding"]["bg_color"] == "#0f172a"
    assert len(manifest["links"]) == 2
    assert len(manifest["toc"]) == 6

    search = json.loads((result.output_dir / "search.json").read_text(encoding="utf-8"))
    assert len(search) == 6
    assert search[0]["page"] == 1
    assert "Cafe" in search[3]["text"]


def test_build_book_uniform_omits_page_sizes_and_no_original(
    uniform_pdf: Path, tmp_path: Path
) -> None:
    result = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=tmp_path / "books",
            slug="uniform-book",
            copy_original=False,
            show_progress=False,
        )
    )
    manifest = json.loads(result.manifest_path.read_text(encoding="utf-8"))
    assert manifest["has_mixed_sizes"] is False
    assert "page_sizes" not in manifest
    assert manifest["original_pdf"] is None
    assert not (result.output_dir / "original.pdf").exists()


def test_build_book_collision_avoids_overwrite(uniform_pdf: Path, tmp_path: Path) -> None:
    output_root = tmp_path / "books"
    first = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=output_root,
            slug="dup-book",
            show_progress=False,
        )
    )
    second = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=output_root,
            slug="dup-book",
            show_progress=False,
        )
    )
    assert first.slug == "dup-book"
    assert second.slug == "dup-book-2"
    assert second.slug_collided is True

    with pytest.raises(CollisionError):
        build_book(
            BuildConfig(
                input_path=uniform_pdf,
                output_root=output_root,
                slug="dup-book",
                fail_on_collision=True,
                show_progress=False,
            )
        )


def test_build_book_resume_after_interruption(uniform_pdf: Path, tmp_path: Path) -> None:
    output_root = tmp_path / "books"

    class _AbortAfterFirst(RuntimeError):
        pass

    def _interrupt(page_num: int, total: int, status: str) -> None:
        if page_num == 1 and status == "rendered":
            raise _AbortAfterFirst("simulated crash")

    with pytest.raises(_AbortAfterFirst):
        build_book(
            BuildConfig(
                input_path=uniform_pdf,
                output_root=output_root,
                slug="resume-me",
                show_progress=False,
            ),
            progress_callback=_interrupt,
        )

    assert not (output_root / "resume-me").exists()
    assert (output_root / ".staging" / "resume-me" / ".build_state.json").is_file()

    # Mismatched settings must refuse resume
    with pytest.raises(ResumeMismatchError):
        build_book(
            BuildConfig(
                input_path=uniform_pdf,
                output_root=output_root,
                slug="resume-me",
                scale=2.0,
                resume=True,
                show_progress=False,
            )
        )

    # Matching resume completes only remaining pages
    resumed = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=output_root,
            slug="resume-me",
            resume=True,
            show_progress=False,
        )
    )
    assert resumed.resumed_pages == 1
    assert resumed.rendered_pages == 2
    assert resumed.page_count == 3
    assert (resumed.output_dir / "manifest.json").is_file()
    assert not (output_root / ".staging" / "resume-me").exists()


def test_build_book_non_ascii_filename_and_pypdfium2(sample_pdf: Path, tmp_path: Path) -> None:
    unicode_pdf = tmp_path / "\u65e5\u672c\u8a9e\u30ab\u30bf\u30ed\u30b0.pdf"
    shutil.copy2(sample_pdf, unicode_pdf)
    result = build_book(
        BuildConfig(
            input_path=unicode_pdf,
            output_root=tmp_path / "books",
            backend="pypdfium2",
            show_progress=False,
        )
    )
    assert result.slug.startswith("book-")
    manifest = json.loads(result.manifest_path.read_text(encoding="utf-8"))
    assert manifest["backend"] == "pypdfium2"
    assert manifest["source_filename"] == unicode_pdf.name
    assert manifest["title"] == unicode_pdf.stem


def test_build_book_encrypted_pdf_clear_error(encrypted_pdf: Path, tmp_path: Path) -> None:
    with pytest.raises(EncryptedPdfError, match=r"encrypted|password"):
        build_book(
            BuildConfig(
                input_path=encrypted_pdf,
                output_root=tmp_path / "books",
                show_progress=False,
            )
        )
