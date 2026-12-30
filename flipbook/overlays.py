"""E3: Safe CLI/library helper for attaching live data overlays to `manifest.json`."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from flipbook.exceptions import ValidationError
from flipbook.pipeline import atomic_write_json
from flipbook.validation import ensure_within_directory

OverlayType = Literal[
    "chart",
    "table",
    "globe",
    "video",
    "gif",
    "audio",
    "link-card",
    "hotspot",
    "hotspot-zone",
    "slideshow",
    "html",
    "animation",
]
VALID_OVERLAY_TYPES = frozenset(
    {
        "chart",
        "table",
        "globe",
        "video",
        "gif",
        "audio",
        "link-card",
        "hotspot",
        "hotspot-zone",
        "slideshow",
        "html",
        "animation",
    }
)


@dataclass(frozen=True, slots=True)
class AddOverlayResult:
    """Summary returned after updating a book's manifest with an overlay."""

    slug: str
    manifest_path: Path
    overlay: dict[str, Any]
    total_overlays: int
    data_file_exists: bool


def parse_bbox(raw: str) -> list[float]:
    """Parse `'x,y,w,h'` normalized coordinates into four floats inside `[0, 1]`."""
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    if len(parts) != 4:
        raise ValidationError(
            f"Invalid --bbox '{raw}'. Expected four comma-separated numbers: x,y,w,h (0..1)."
        )
    try:
        x, y, w, h = (float(p) for p in parts)
    except ValueError as exc:
        raise ValidationError(f"Non-numeric value in --bbox '{raw}'.") from exc

    if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0 and 0.0 < w <= 1.0 and 0.0 < h <= 1.0):
        raise ValidationError(
            f"--bbox values out of bounds ({raw}). x,y in [0,1]; w,h in (0,1]."
        )
    if x + w > 1.001 or y + h > 1.001:
        raise ValidationError(
            f"--bbox extends past page bounds ({raw}). Ensure x+w <= 1 and y+h <= 1."
        )
    return [round(x, 6), round(y, 6), round(w, 6), round(h, 6)]


def validate_overlay_src(book_dir: Path, src: str, overlay_type: str = "") -> tuple[str, bool]:
    """Ensure `src` is a safe relative path (or safe URL for video/link-card)."""
    cleaned = src.strip().replace("\\", "/")
    if not cleaned:
        raise ValidationError("Overlay --src cannot be empty.")

    lower = cleaned.lower()
    if lower.startswith(("javascript:", "data:", "vbscript:")):
        raise ValidationError(f"Disallowed URI scheme in overlay --src '{src}'.")

    # Inline sentinel sources for self-contained html / animation / slideshow / hotspot-zone blocks
    if overlay_type in {"html", "animation", "slideshow", "hotspot-zone"} and lower.startswith("inline:"):
        return cleaned, True

    # Allow safe external HTTPS/HTTP/mailto/tel URLs for media, links, hotspot, zone, animation & slideshow
    if overlay_type in {"video", "link-card", "hotspot", "hotspot-zone", "animation", "slideshow"} and lower.startswith(
        ("http://", "https://", "mailto:", "tel:")
    ):
        return cleaned, True

    if cleaned.startswith("/") or ".." in Path(cleaned).parts:
        raise ValidationError(
            f"Invalid overlay --src '{src}'. Must be a safe relative path (e.g. data/sales.json)."
        )
    if lower.startswith(("http://", "https://")):
        raise ValidationError(
            f"Overlay --src '{src}' must be a local relative path inside the book folder."
        )
    target = ensure_within_directory(book_dir, book_dir / cleaned)
    return cleaned, target.is_file()


def add_overlay(
    book_dir: Path,
    *,
    page: int,
    overlay_type: str,
    src: str,
    bbox: list[float],
    config: dict[str, Any] | None = None,
) -> AddOverlayResult:
    """Safely add a live data overlay entry to `books/<slug>/manifest.json`."""
    resolved_book = book_dir.expanduser().resolve()
    manifest_path = resolved_book / "manifest.json"
    if not manifest_path.is_file():
        raise ValidationError(f"Book manifest not found at {manifest_path}.")

    kind = overlay_type.strip().lower()
    if kind not in VALID_OVERLAY_TYPES:
        allowed = ", ".join(sorted(VALID_OVERLAY_TYPES))
        raise ValidationError(f"Invalid overlay type '{overlay_type}'. Expected one of: {allowed}.")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    page_count = int(manifest["page_count"])
    if not (1 <= page <= page_count):
        raise ValidationError(f"Overlay page {page} is out of range (1..{page_count}).")

    if len(bbox) != 4:
        raise ValidationError("bbox must contain exactly 4 floats: [x, y, w, h].")

    safe_src, exists = validate_overlay_src(resolved_book, src, overlay_type=kind)
    overlay: dict[str, Any] = {
        "page": int(page),
        "type": kind,
        "src": safe_src,
        "bbox": [round(float(v), 6) for v in bbox],
    }
    if config is not None:
        if not isinstance(config, dict):
            raise ValidationError("Overlay config must be a JSON object.")
        overlay["config"] = config

    # Bump v1.0 -> v1.1 safely when adding optional features
    manifest["schema_version"] = "1.1"
    features = manifest.setdefault("features", {})
    overlays_list = features.setdefault("overlays", [])
    if not isinstance(overlays_list, list):
        raise ValidationError("Existing manifest.features.overlays is not a list.")

    # Replace identical (page, src) entry instead of duplicating on repeated CLI calls
    overlays_list[:] = [
        item for item in overlays_list if not (item.get("page") == page and item.get("src") == safe_src)
    ]
    overlays_list.append(overlay)
    overlays_list.sort(key=lambda item: (int(item.get("page", 0)), str(item.get("src", ""))))

    atomic_write_json(manifest_path, manifest)
    return AddOverlayResult(
        slug=str(manifest["slug"]),
        manifest_path=manifest_path,
        overlay=overlay,
        total_overlays=len(overlays_list),
        data_file_exists=exists,
    )
