"""F1: Edition diff comparing two flipbook folders by image pixels and text."""

from __future__ import annotations

import difflib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from flipbook.exceptions import ValidationError
from flipbook.pipeline import atomic_write_json, page_filename_digits


@dataclass(frozen=True, slots=True)
class DiffBuildResult:
    """Summary returned after comparing two flipbook editions."""

    old_slug: str
    new_slug: str
    output_path: Path
    changed_pages: list[int]
    added_pages: list[int]
    removed_pages: list[int]


def _image_diff_percent(path_a: Path, path_b: Path) -> float:
    """Compute mean absolute RGB difference % between two page images (0.0-100.0)."""
    with Image.open(path_a) as img_a, Image.open(path_b) as img_b:
        a = img_a.convert("RGB")
        b = img_b.convert("RGB")
        if a.size != b.size:
            target = (min(a.width, b.width), min(a.height, b.height))
            a = a.resize(target, Image.Resampling.BILINEAR)
            b = b.resize(target, Image.Resampling.BILINEAR)
        # Downsample slightly for fast comparison on large 300+ page books
        thumb_size = (min(a.width, 320), min(a.height, 450))
        a = a.resize(thumb_size, Image.Resampling.BILINEAR)
        b = b.resize(thumb_size, Image.Resampling.BILINEAR)
        arr_a = np.asarray(a, dtype=np.float32)
        arr_b = np.asarray(b, dtype=np.float32)
        diff = float(np.mean(np.abs(arr_a - arr_b)) / 255.0 * 100.0)
        return round(diff, 3)


def _text_diff_summary(old_text: str, new_text: str) -> tuple[float, list[str]]:
    """Return `(similarity_ratio, sample_diff_lines)` for two page text strings."""
    old_lines = [line.strip() for line in old_text.splitlines() if line.strip()]
    new_lines = [line.strip() for line in new_text.splitlines() if line.strip()]
    ratio = difflib.SequenceMatcher(None, old_text.strip(), new_text.strip()).ratio()
    unified = list(
        difflib.unified_diff(old_lines, new_lines, lineterm="", n=0)
    )
    snippets = [
        line for line in unified if line.startswith(("+", "-")) and not line.startswith(("+++", "---"))
    ][:8]
    return round(ratio, 4), snippets


def diff_books(
    old_dir: Path,
    new_dir: Path,
    *,
    output_path: Path | None = None,
    image_threshold_pct: float = 0.25,
    enable_manifest_flag: bool = True,
) -> DiffBuildResult:
    """Compare `old_dir` and `new_dir`, writing `diff.json` into `new_dir` by default."""
    resolved_old = old_dir.expanduser().resolve()
    resolved_new = new_dir.expanduser().resolve()

    for label, d in (("old", resolved_old), ("new", resolved_new)):
        if not (d / "manifest.json").is_file() or not (d / "search.json").is_file():
            raise ValidationError(f"Invalid {label} flipbook directory: {d}")

    old_manifest = json.loads((resolved_old / "manifest.json").read_text(encoding="utf-8"))
    new_manifest = json.loads((resolved_new / "manifest.json").read_text(encoding="utf-8"))
    old_search = {
        int(item["page"]): str(item.get("text") or "")
        for item in json.loads((resolved_old / "search.json").read_text(encoding="utf-8"))
    }
    new_search = {
        int(item["page"]): str(item.get("text") or "")
        for item in json.loads((resolved_new / "search.json").read_text(encoding="utf-8"))
    }

    old_count = int(old_manifest["page_count"])
    new_count = int(new_manifest["page_count"])
    old_digits = int(old_manifest.get("page_file_digits", page_filename_digits(old_count)))
    new_digits = int(new_manifest.get("page_file_digits", page_filename_digits(new_count)))

    pages_report: list[dict[str, Any]] = []
    changed_pages: list[int] = []
    added_pages: list[int] = []
    removed_pages: list[int] = []

    max_pages = max(old_count, new_count)
    for page_num in range(1, max_pages + 1):
        if page_num > old_count:
            added_pages.append(page_num)
            pages_report.append(
                {
                    "page": page_num,
                    "status": "added",
                    "image_diff_pct": 100.0,
                    "text_similarity": 0.0,
                    "text_changes": [],
                }
            )
            continue
        if page_num > new_count:
            removed_pages.append(page_num)
            pages_report.append(
                {
                    "page": page_num,
                    "status": "removed",
                    "image_diff_pct": 100.0,
                    "text_similarity": 0.0,
                    "text_changes": [],
                }
            )
            continue

        old_img = resolved_old / "pages" / f"{page_num:0{old_digits}d}.webp"
        new_img = resolved_new / "pages" / f"{page_num:0{new_digits}d}.webp"
        img_pct = _image_diff_percent(old_img, new_img)
        similarity, snippets = _text_diff_summary(
            old_search.get(page_num, ""),
            new_search.get(page_num, ""),
        )
        is_changed = img_pct >= image_threshold_pct or similarity < 0.999
        status = "changed" if is_changed else "unchanged"
        if is_changed:
            changed_pages.append(page_num)

        pages_report.append(
            {
                "page": page_num,
                "status": status,
                "image_diff_pct": img_pct,
                "text_similarity": similarity,
                "text_changes": snippets,
            }
        )

    old_slug = str(old_manifest["slug"])
    new_slug = str(new_manifest["slug"])
    payload = {
        "schema_version": "1.0",
        "generated": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "old_slug": old_slug,
        "new_slug": new_slug,
        "old_page_count": old_count,
        "new_page_count": new_count,
        "changed_count": len(changed_pages),
        "added_count": len(added_pages),
        "removed_count": len(removed_pages),
        "pages": pages_report,
    }

    dest = (output_path or (resolved_new / "diff.json")).expanduser().resolve()
    atomic_write_json(dest, payload)

    if enable_manifest_flag:
        new_manifest["schema_version"] = "1.1"
        features = new_manifest.setdefault("features", {})
        features["edition_diff"] = True
        atomic_write_json(resolved_new / "manifest.json", new_manifest)

    return DiffBuildResult(
        old_slug=old_slug,
        new_slug=new_slug,
        output_path=dest,
        changed_pages=changed_pages,
        added_pages=added_pages,
        removed_pages=removed_pages,
    )
