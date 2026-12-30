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


def test_html_and_animation_overlays_schema_and_sandbox(uniform_pdf: Path, tmp_path: Path) -> None:
    from jsonschema import Draft202012Validator, FormatChecker

    from flipbook.models import BuildConfig
    from flipbook.overlays import add_overlay
    from flipbook.pipeline import build_book

    books_root = tmp_path / "books"
    res = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="rich-box",
            show_progress=False,
        )
    )
    add_overlay(
        res.output_dir,
        page=1,
        overlay_type="html",
        src="inline:html",
        bbox=[0.1, 0.1, 0.8, 0.2],
        config={"title": "Offer", "html": "<div><b>Hi</b><script>alert(1)</script></div>"},
    )
    add_overlay(
        res.output_dir,
        page=1,
        overlay_type="animation",
        src="inline:animation",
        bbox=[0.1, 0.35, 0.8, 0.1],
        config={"preset": "marquee", "text": "Live Ticker"},
    )
    manifest = json.loads(res.manifest_path.read_text(encoding="utf-8"))
    schema = json.loads((REPO_ROOT / "schemas" / "manifest.schema.json").read_text(encoding="utf-8"))
    assert list(Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(manifest)) == []

    # Verify viewer renders html inside an empty sandbox attribute & supports ?draft=1
    ov_js = (REPO_ROOT / "viewer" / "src" / "js" / "modules" / "overlays.js").read_text(encoding="utf-8")
    assert 'setAttribute("sandbox", "")' in ov_js
    assert "sanitizeHtmlSnippet" in ov_js
    assert "renderAnimationBlock" in ov_js
    app_js = (REPO_ROOT / "viewer" / "src" / "js" / "app.js").read_text(encoding="utf-8")
    assert 'params.get("draft") === "1"' in app_js
    assert "flipbook:goto-page" in app_js

    # Verify invisible hotspot-zone validates & renders transparently with effects
    add_overlay(
        res.output_dir,
        page=1,
        overlay_type="hotspot-zone",
        src="inline:zone",
        bbox=[0.2, 0.5, 0.3, 0.12],
        config={"action": "goto", "effect": "shimmer", "targetPage": 2, "label": "Jump p.2"},
    )
    manifest2 = json.loads(res.manifest_path.read_text(encoding="utf-8"))
    assert list(Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(manifest2)) == []
    assert "renderHotspotZone" in ov_js
    assert "lo-zone-fx-" in ov_js
