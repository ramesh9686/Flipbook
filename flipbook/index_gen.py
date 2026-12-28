"""D1 helper: generate `books/index.json` catalogue for `/library/` and R2 publishing."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from flipbook.exceptions import ValidationError
from flipbook.pipeline import atomic_write_json


@dataclass(frozen=True, slots=True)
class IndexBuildResult:
    """Summary returned after building `books/index.json`."""

    index_path: Path
    book_count: int
    slugs: list[str]


def build_books_index(
    books_root: Path,
    *,
    output_path: Path | None = None,
    tags_by_slug: dict[str, list[str]] | None = None,
    include_only: set[str] | None = None,
) -> IndexBuildResult:
    """Scan `books_root/*/manifest.json` and write a clean `books/index.json` catalogue."""
    resolved_root = books_root.expanduser().resolve()
    if not resolved_root.is_dir():
        raise ValidationError(f"Books directory not found: {books_root}")

    tags_map = tags_by_slug or {}
    entries: list[dict[str, Any]] = []

    for child in sorted(resolved_root.iterdir()):
        if not child.is_dir() or child.name.startswith("."):
            continue
        if include_only is not None and child.name not in include_only:
            continue
        manifest_path = child / "manifest.json"
        if not manifest_path.is_file():
            continue

        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        slug = str(manifest.get("slug") or child.name)
        branding = manifest.get("branding") or {}
        features = manifest.get("features") or {}
        feature_names = [k for k, v in features.items() if v is True]

        cover_thumb = str(manifest.get("cover_thumb") or manifest.get("cover") or "thumbs/001.webp")
        auto_tags: list[str] = []
        if slug in tags_map:
            auto_tags.extend(tags_map[slug])
        else:
            if manifest.get("has_mixed_sizes"):
                auto_tags.append("mixed-size")
            if "read_aloud" in feature_names:
                auto_tags.append("accessible")
            if "qr" in feature_names:
                auto_tags.append("interactive")
            if not auto_tags:
                auto_tags.append("publication")

        entries.append(
            {
                "slug": slug,
                "title": str(manifest.get("title") or slug),
                "page_count": int(manifest.get("page_count") or 0),
                "page_w": int(manifest.get("page_w") or 595),
                "page_h": int(manifest.get("page_h") or 842),
                "created": str(manifest.get("created") or ""),
                "cover_thumb": f"{slug}/{cover_thumb}",
                "accent_color": branding.get("accent_color") or "#3b82f6",
                "bg_color": branding.get("bg_color") or "#1e293b",
                "tags": sorted(set(auto_tags)),
                "features": feature_names,
            }
        )

    entries.sort(key=lambda item: (item["created"], item["title"]), reverse=True)
    payload = {
        "schema_version": "1.0",
        "generated": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "book_count": len(entries),
        "books": entries,
    }

    dest = (output_path or (resolved_root / "index.json")).expanduser().resolve()
    atomic_write_json(dest, payload)
    return IndexBuildResult(
        index_path=dest,
        book_count=len(entries),
        slugs=[e["slug"] for e in entries],
    )
