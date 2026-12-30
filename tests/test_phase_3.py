"""Tests for Expansion Phase 3: Overlay Editor, One-Click Publish, and Branded Mini-Shelves."""

from __future__ import annotations

import json
import re
from pathlib import Path
from unittest.mock import MagicMock, patch

from flipbook.cli import main
from flipbook.publish import publish_book

REPO_ROOT = Path(__file__).resolve().parent.parent


def test_editor_static_bundle_has_no_external_cdns() -> None:
    editor_dir = REPO_ROOT / "editor"
    html = (editor_dir / "index.html").read_text(encoding="utf-8")
    js = (editor_dir / "src" / "js" / "editor.js").read_text(encoding="utf-8")

    assert "./dist/styles.css" in html
    assert "./src/js/editor.js" in html
    assert (editor_dir / "src" / "styles.css").is_file()
    # Zero external script/stylesheet CDN links
    assert not re.search(r'<script[^>]+src=["\']https?://', html, re.IGNORECASE)
    assert not re.search(r'<link[^>]+href=["\']https?://', html, re.IGNORECASE)
    assert not re.search(r'import\s+.*["\']https?://', js)


def test_library_supports_branded_mini_shelf_params() -> None:
    js = (REPO_ROOT / "library" / "src" / "js" / "library.js").read_text(encoding="utf-8")
    for param in ('"client"', '"title"', '"category"', '"accent"', '"books"'):
        assert param in js
    html = (REPO_ROOT / "library" / "index.html").read_text(encoding="utf-8")
    assert "../editor/" in html


def test_publish_book_end_to_end_and_unlisted(uniform_pdf: Path, tmp_path: Path, capsys) -> None:
    books_root = tmp_path / "books"
    res = publish_book(
        uniform_pdf,
        output_root=books_root,
        slug="pub-test",
        title="Published Test Book",
        category="Reports",
        base_url="https://flipbook.ramesh13.online",
        enable_all=True,
        generate_qr=True,
        qr_pages="1-2",
        export_single=True,
        low_res=True,
        show_progress=False,
    )
    assert res.published_slug == "pub-test"
    assert res.share_url == "https://flipbook.ramesh13.online/viewer/?book=pub-test"
    assert "iframe" in res.embed_html
    assert res.index_path is not None and res.index_path.is_file()
    assert res.qr_dir is not None and (res.qr_dir / "page-001.png").is_file()
    assert res.single_file_path is not None and res.single_file_path.is_file()

    idx = json.loads(res.index_path.read_text(encoding="utf-8"))
    assert any(b["slug"] == "pub-test" and b["category"] == "Reports" for b in idx["books"])

    # Clean up generated single-file export written to repo exports/
    if res.single_file_path.is_file():
        res.single_file_path.unlink()

    # Unlisted + encrypted publish via CLI
    assert (
        main(
            [
                "publish",
                str(uniform_pdf),
                "--output",
                str(books_root),
                "--slug",
                "secret-pub",
                "--encrypt-password",
                "pass1234",
                "--unlisted",
                "--quiet",
            ]
        )
        == 0
    )
    out = capsys.readouterr().out
    assert "secret-pub-locked" in out
    assert (books_root / "secret-pub-locked" / "encrypted.json").is_file()
    idx_after = json.loads((books_root / "index.json").read_text(encoding="utf-8"))
    assert not any(b["slug"] == "secret-pub-locked" for b in idx_after["books"])


def test_publish_book_git_push_invokes_expected_commands(uniform_pdf: Path, tmp_path: Path) -> None:
    books_root = tmp_path / "books"
    mock_proc = MagicMock(returncode=0, stdout="", stderr="")
    with patch("flipbook.publish.subprocess.run", return_value=mock_proc) as run_mock:
        res = publish_book(
            uniform_pdf,
            output_root=books_root,
            slug="git-demo",
            git_push=True,
            show_progress=False,
        )
    assert res.git_pushed is True
    calls = [c.args[0] for c in run_mock.call_args_list]
    assert calls[0][:3] == ["git", "add", "-f"]
    assert calls[1][:2] == ["git", "commit"]
    assert calls[2] == ["git", "push", "origin", "HEAD"]
