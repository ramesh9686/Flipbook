"""Security and input validation helpers."""

from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import urlparse

from flipbook.exceptions import ValidationError

ALLOWED_PDF_EXTENSIONS = frozenset({".pdf"})
ALLOWED_LINK_SCHEMES = frozenset({"http", "https", "mailto", "tel"})
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")

DEFAULT_MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024  # 500 MiB


def validate_input_pdf(
    path: Path,
    *,
    max_size_bytes: int = DEFAULT_MAX_FILE_SIZE_BYTES,
) -> Path:
    """Validate that `path` exists, is a regular `.pdf` file, and fits size limits."""
    resolved = path.expanduser().resolve()
    if not resolved.exists():
        raise ValidationError(f"Input file not found: {path}")
    if not resolved.is_file():
        raise ValidationError(f"Input path is not a file: {path}")
    if resolved.suffix.lower() not in ALLOWED_PDF_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_PDF_EXTENSIONS))
        raise ValidationError(
            f"Unsupported file extension '{resolved.suffix or '(none)'}'. "
            f"Phase 1 accepts: {allowed}."
        )
    size = resolved.stat().st_size
    if size == 0:
        raise ValidationError(f"Input PDF is empty (0 bytes): {path}")
    if size > max_size_bytes:
        limit_mb = max_size_bytes / (1024 * 1024)
        actual_mb = size / (1024 * 1024)
        raise ValidationError(
            f"Input file ({actual_mb:.1f} MiB) exceeds maximum allowed size ({limit_mb:.1f} MiB)."
        )
    return resolved


def validate_slug(slug: str) -> str:
    """Validate that a slug is strictly lowercase ASCII kebab-case with no path parts."""
    cleaned = slug.strip()
    if not cleaned or len(cleaned) > 80 or not SLUG_RE.match(cleaned):
        raise ValidationError(
            f"Invalid slug '{slug}'. Slugs must match ^[a-z0-9]+(?:-[a-z0-9]+)*$ (max 80 chars)."
        )
    return cleaned


def validate_output_root(output_root: Path) -> Path:
    """Resolve and validate the output root directory."""
    resolved = output_root.expanduser().resolve()
    if resolved.exists() and not resolved.is_dir():
        raise ValidationError(f"Output path exists and is not a directory: {output_root}")
    return resolved


def ensure_within_directory(base: Path, target: Path) -> Path:
    """Ensure `target` resolves strictly inside `base` (prevents path traversal)."""
    base_resolved = base.resolve()
    target_resolved = target.resolve()
    try:
        target_resolved.relative_to(base_resolved)
    except ValueError as exc:
        raise ValidationError(
            f"Refusing path outside allowed root directory: {target}"
        ) from exc
    return target_resolved


def sanitize_filename(name: str) -> str:
    """Preserve readable Unicode filename while removing path separators and control chars."""
    base = Path(name).name
    cleaned = CONTROL_CHARS_RE.sub("", base).strip()
    cleaned = cleaned.replace("/", "_").replace("\\", "_")
    return cleaned or "document.pdf"


def sanitize_uri(uri: str) -> str | None:
    """Return a safe URI string or None if scheme is disallowed (e.g. javascript:)."""
    cleaned = uri.strip()
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ALLOWED_LINK_SCHEMES:
        return None
    return cleaned


def validate_branding_color(value: str | None, field_name: str) -> str | None:
    """Validate an optional hex color string for manifest branding."""
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not HEX_COLOR_RE.match(cleaned):
        raise ValidationError(
            f"Invalid {field_name} '{value}'. Expected hex color like #ffffff or #0f172a."
        )
    return cleaned


def validate_branding_logo(value: str | None) -> str | None:
    """Validate an optional logo URL or relative asset path."""
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme:
        if parsed.scheme.lower() not in {"http", "https"}:
            raise ValidationError(f"Unsupported logo URL scheme: {parsed.scheme}")
        return cleaned
    if cleaned.startswith("/") or ".." in Path(cleaned).parts:
        raise ValidationError(f"Logo path must be a safe relative path or https URL: {cleaned}")
    return cleaned


def validate_build_options(
    *,
    scale: float,
    quality: int,
    thumb_width: int,
    thumb_quality: int,
    target_kb: int | None,
    min_quality: int,
) -> None:
    """Validate numeric conversion options."""
    if not (0.25 <= scale <= 6.0):
        raise ValidationError(f"scale must be between 0.25 and 6.0 (got {scale}).")
    if not (1 <= quality <= 100):
        raise ValidationError(f"quality must be between 1 and 100 (got {quality}).")
    if not (1 <= thumb_quality <= 100):
        raise ValidationError(f"thumb_quality must be between 1 and 100 (got {thumb_quality}).")
    if not (1 <= min_quality <= quality):
        raise ValidationError(
            f"min_quality ({min_quality}) must be between 1 and quality ({quality})."
        )
    if not (32 <= thumb_width <= 1024):
        raise ValidationError(f"thumb_width must be between 32 and 1024 (got {thumb_width}).")
    if target_kb is not None and target_kb < 10:
        raise ValidationError(f"target_kb must be >= 10 when specified (got {target_kb}).")
