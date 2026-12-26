"""Unicode-safe, collision-avoiding slug generator."""

from __future__ import annotations

import hashlib
import re
import unicodedata
from pathlib import Path

from flipbook.exceptions import ValidationError

_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")
_MULTIDASH_RE = re.compile(r"-{2,}")


def slugify(text: str, max_length: int = 80) -> str:
    """Convert arbitrary Unicode text into a safe ASCII kebab-case slug.

    Falls back to a deterministic short hash when input contains no ASCII
    alphanumeric characters (e.g. purely CJK, Devanagari, or emoji names).
    """
    raw = text.strip()
    if not raw:
        raise ValidationError("Cannot generate a slug from empty text.")

    normalized = unicodedata.normalize("NFKD", raw)
    ascii_text = normalized.encode("ascii", "ignore").decode("ascii").lower()
    cleaned = _NON_ALNUM_RE.sub("-", ascii_text)
    cleaned = _MULTIDASH_RE.sub("-", cleaned).strip("-")

    if not cleaned:
        digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:8]
        cleaned = f"book-{digest}"

    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length].rstrip("-")

    if not cleaned:
        digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:8]
        return f"book-{digest}"

    return cleaned


def resolve_unique_slug(
    base_slug: str,
    output_root: Path,
    *,
    reserved: set[str] | None = None,
    staging_dirname: str = ".staging",
    max_length: int = 80,
) -> tuple[str, bool]:
    """Return `(unique_slug, collided)` that avoids existing and staged books.

    Appends `-2`, `-3`, ... until neither `<output_root>/<slug>` nor
    `<output_root>/.staging/<slug>` exists.
    """
    slug = slugify(base_slug, max_length=max_length)
    taken = reserved or set()
    staging_root = output_root / staging_dirname

    def _is_taken(candidate: str) -> bool:
        return (
            candidate in taken
            or (output_root / candidate).exists()
            or (staging_root / candidate).exists()
        )

    if not _is_taken(slug):
        return slug, False

    counter = 2
    while True:
        suffix = f"-{counter}"
        trimmed = slug[: max(1, max_length - len(suffix))].rstrip("-")
        candidate = f"{trimmed}{suffix}"
        if not _is_taken(candidate):
            return candidate, True
        counter += 1
