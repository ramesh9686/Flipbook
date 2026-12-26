"""CLI integration tests for `flipbook`."""

from __future__ import annotations

from pathlib import Path

from flipbook.cli import main


def test_cli_backends(capsys) -> None:
    code = main(["backends"])
    captured = capsys.readouterr()
    assert code == 0
    assert "pymupdf" in captured.out
    assert "pypdfium2" in captured.out


def test_cli_build_and_validate(uniform_pdf: Path, tmp_path: Path, capsys) -> None:
    out_root = tmp_path / "books"
    code = main(
        [
            "build",
            str(uniform_pdf),
            "--slug",
            "cli-book",
            "--title",
            "CLI Book",
            "--output",
            str(out_root),
            "--quiet",
        ]
    )
    assert code == 0
    out = capsys.readouterr().out
    assert "Built 'cli-book'" in out

    val_code = main(["validate", str(out_root / "cli-book")])
    assert val_code == 0
    assert "Valid flipbook" in capsys.readouterr().out


def test_cli_validate_missing_dir(tmp_path: Path, capsys) -> None:
    code = main(["validate", str(tmp_path / "does-not-exist")])
    assert code == 1
    assert "missing manifest.json" in capsys.readouterr().err
