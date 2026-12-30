"""Phase 2: Client-side AES-256-GCM book encryptor (Web Crypto API compatible)."""

from __future__ import annotations

import base64
import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from flipbook.exceptions import ValidationError
from flipbook.pipeline import atomic_write_json, page_filename_digits

PBKDF2_ITERATIONS = 150_000


@dataclass(frozen=True, slots=True)
class EncryptBookResult:
    """Summary returned after encrypting a flipbook folder."""

    slug: str
    output_dir: Path
    encrypted_path: Path
    size_bytes: int


def encrypt_book_bundle(
    book_dir: Path,
    *,
    password: str,
    out_dir: Path | None = None,
    hint: str | None = None,
) -> EncryptBookResult:
    """Encrypt a finished book into an AES-256-GCM bundle readable statically via Web Crypto."""
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

    if len(password) < 4:
        raise ValidationError("Password must be at least 4 characters.")

    resolved_book = book_dir.expanduser().resolve()
    manifest_path = resolved_book / "manifest.json"
    search_path = resolved_book / "search.json"
    if not manifest_path.is_file() or not search_path.is_file():
        raise ValidationError(f"Invalid flipbook folder: {resolved_book}")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    search_data = json.loads(search_path.read_text(encoding="utf-8"))
    slug = str(manifest["slug"])
    page_count = int(manifest["page_count"])
    digits = int(manifest.get("page_file_digits", page_filename_digits(page_count)))

    pages_b64: dict[str, str] = {}
    thumbs_b64: dict[str, str] = {}
    for p in range(1, page_count + 1):
        stem = f"{p:0{digits}d}"
        p_path = resolved_book / "pages" / f"{stem}.webp"
        t_path = resolved_book / "thumbs" / f"{stem}.webp"
        if not p_path.is_file() or not t_path.is_file():
            raise ValidationError(f"Missing page or thumb asset for page {p} ({stem}).")
        pages_b64[str(p)] = f"data:image/webp;base64,{base64.b64encode(p_path.read_bytes()).decode('ascii')}"
        thumbs_b64[str(p)] = f"data:image/webp;base64,{base64.b64encode(t_path.read_bytes()).decode('ascii')}"

    inner_manifest = json.loads(json.dumps(manifest))
    inner_manifest["original_pdf"] = None
    inner_features = inner_manifest.get("features") or {}
    inner_features.pop("password_protected", None)
    inner_manifest["features"] = inner_features

    payload: dict[str, Any] = {
        "slug": slug,
        "manifest": inner_manifest,
        "search": search_data,
        "pages": pages_b64,
        "thumbs": thumbs_b64,
    }
    plaintext = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    salt = os.urandom(16)
    iv = os.urandom(12)
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=PBKDF2_ITERATIONS,
    )
    key = kdf.derive(password.encode("utf-8"))
    ciphertext = AESGCM(key).encrypt(iv, plaintext, None)

    target_dir = (out_dir or (resolved_book.parent / f"{slug}-locked")).expanduser().resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    enc_path = target_dir / "encrypted.json"
    atomic_write_json(
        enc_path,
        {
            "alg": "AES-256-GCM",
            "kdf": "PBKDF2-SHA256",
            "iterations": PBKDF2_ITERATIONS,
            "salt": base64.b64encode(salt).decode("ascii"),
            "iv": base64.b64encode(iv).decode("ascii"),
            "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
            "hint": hint or "",
        },
    )

    # Public stub manifest so static viewer knows to show the unlock gate
    stub_manifest: dict[str, Any] = {
        "schema_version": "1.1",
        "slug": target_dir.name,
        "title": f"{manifest['title']} (Protected)",
        "page_count": page_count,
        "page_w": manifest["page_w"],
        "page_h": manifest["page_h"],
        "created": manifest["created"],
        "cover": manifest["cover"],
        "toc": [],
        "links": [],
        "branding": manifest.get("branding") or {"logo": None, "bg_color": None, "accent_color": None},
        "features": {"password_protected": True},
    }
    atomic_write_json(target_dir / "manifest.json", stub_manifest)

    return EncryptBookResult(
        slug=target_dir.name,
        output_dir=target_dir,
        encrypted_path=enc_path,
        size_bytes=enc_path.stat().st_size,
    )
