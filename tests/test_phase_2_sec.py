"""Tests for Phase 2: AES-256-GCM book encryption, watermark, and lead_gate schema."""

from __future__ import annotations

import base64
import json
from pathlib import Path

import pytest
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from jsonschema import Draft202012Validator, FormatChecker

from flipbook.cli import main
from flipbook.encrypt import encrypt_book_bundle
from flipbook.models import BuildConfig
from flipbook.pipeline import build_book

SCHEMA_PATH = Path(__file__).resolve().parent.parent / "schemas" / "manifest.schema.json"


def test_encrypt_round_trip_and_wrong_password(uniform_pdf: Path, tmp_path: Path, capsys) -> None:
    books_root = tmp_path / "books"
    build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="priv-book",
            title="Private Deck",
            show_progress=False,
        )
    )

    res = encrypt_book_bundle(
        books_root / "priv-book",
        password="secret-password",
        hint="check readme",
    )
    assert res.encrypted_path.is_file()
    stub = json.loads((res.output_dir / "manifest.json").read_text(encoding="utf-8"))
    assert stub["features"]["password_protected"] is True

    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    assert list(validator.iter_errors(stub)) == []

    enc = json.loads(res.encrypted_path.read_text(encoding="utf-8"))
    salt = base64.b64decode(enc["salt"])
    iv = base64.b64decode(enc["iv"])
    ct = base64.b64decode(enc["ciphertext"])

    def _decrypt(pw: str) -> dict:
        kdf = PBKDF2HMAC(
            algorithm=hashes.SHA256(),
            length=32,
            salt=salt,
            iterations=int(enc["iterations"]),
        )
        key = kdf.derive(pw.encode("utf-8"))
        return json.loads(AESGCM(key).decrypt(iv, ct, None).decode("utf-8"))

    decrypted = _decrypt("secret-password")
    assert decrypted["manifest"]["title"] == "Private Deck"
    assert "1" in decrypted["pages"]

    with pytest.raises(InvalidTag):
        _decrypt("wrong-password")

    # CLI smoke test
    assert main(["encrypt", "priv-book", "--password", "abcd", "--output-root", str(books_root), "--out", str(tmp_path / "enc2")]) == 0
    assert "AES-256-GCM" in capsys.readouterr().out


def test_watermark_and_lead_gate_schema(uniform_pdf: Path, tmp_path: Path) -> None:
    books_root = tmp_path / "books"
    res = build_book(
        BuildConfig(
            input_path=uniform_pdf,
            output_root=books_root,
            slug="gated-book",
            show_progress=False,
            features={
                "watermark": {"text": "CONFIDENTIAL", "opacity": 0.14, "angle": -24},
                "lead_gate": {"after_page": 2, "title": "Unlock PDF", "endpoint": None},
            },
        )
    )
    manifest = json.loads(res.manifest_path.read_text(encoding="utf-8"))
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    assert list(validator.iter_errors(manifest)) == []
