"""Extract PPTX speaker notes and embedded GIF/video/audio media (no ffmpeg required)."""

from __future__ import annotations

import json
import mimetypes
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from flipbook.exceptions import ValidationError
from flipbook.overlays import add_overlay
from flipbook.pipeline import atomic_write_json

LARGE_MEDIA_WARN_BYTES = 20 * 1024 * 1024  # 20 MiB (Cloudflare Pages cap is 25 MiB)

_VIDEO_EXTS = {".mp4", ".webm", ".m4v", ".mov"}
_AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".m4a"}
_GIF_EXTS = {".gif"}


@dataclass(frozen=True, slots=True)
class PptxExtractResult:
    """Summary returned by `extract_pptx_assets()`."""

    pptx_path: Path
    slide_count: int
    notes_count: int
    notes_path: Path | None
    media_files: list[Path] = field(default_factory=list)
    overlays_added: int = 0
    warnings: list[str] = field(default_factory=list)


def _ext_for_content_type(content_type: str, fallback: str = ".bin") -> str:
    ct = (content_type or "").lower()
    if "gif" in ct:
        return ".gif"
    if "mp4" in ct:
        return ".mp4"
    if "webm" in ct:
        return ".webm"
    if "mpeg" in ct or "mp3" in ct:
        return ".mp3"
    if "wav" in ct:
        return ".wav"
    if "ogg" in ct:
        return ".ogg"
    guessed = mimetypes.guess_extension(ct)
    return guessed or fallback


def _normalized_bbox(shape: Any, slide_w: int, slide_h: int) -> list[float]:
    left = float(getattr(shape, "left", 0) or 0)
    top = float(getattr(shape, "top", 0) or 0)
    width = float(getattr(shape, "width", 0) or 0)
    height = float(getattr(shape, "height", 0) or 0)
    x = max(0.0, min(1.0, left / max(1, slide_w)))
    y = max(0.0, min(1.0, top / max(1, slide_h)))
    w = max(0.03, min(1.0 - x, width / max(1, slide_w)))
    h = max(0.03, min(1.0 - y, height / max(1, slide_h)))
    return [round(x, 4), round(y, 4), round(w, 4), round(h, 4)]


def extract_pptx_assets(
    pptx_path: Path,
    book_dir: Path,
    *,
    attach_overlays: bool = True,
) -> PptxExtractResult:
    """Parse a `.pptx` deck, write speaker notes & copy embedded GIF/video/audio media.

    Videos are copied as-is without `ffmpeg` compression; a warning is emitted for files
    larger than 20 MiB (Cloudflare Pages has a 25 MiB per-file ceiling).
    """
    from pptx import Presentation

    resolved_pptx = pptx_path.expanduser().resolve()
    if not resolved_pptx.is_file():
        raise ValidationError(f"PPTX file not found: {pptx_path}")
    if resolved_pptx.suffix.lower() != ".pptx":
        raise ValidationError(f"Expected a .pptx file, got '{resolved_pptx.name}'.")

    resolved_book = book_dir.expanduser().resolve()
    manifest_path = resolved_book / "manifest.json"
    if not manifest_path.is_file():
        raise ValidationError(f"Book manifest not found at {manifest_path}.")

    prs = Presentation(str(resolved_pptx))
    slide_w = int(prs.slide_width or 1)
    slide_h = int(prs.slide_height or 1)
    slide_count = len(prs.slides)

    notes_by_page: dict[str, str] = {}
    media_dir = resolved_book / "media"
    media_files: list[Path] = []
    warnings: list[str] = []
    overlays_added = 0

    for page_num, slide in enumerate(prs.slides, start=1):
        # 1. Speaker notes
        if slide.has_notes_slide:
            text_frame = slide.notes_slide.notes_text_frame
            note_text = (text_frame.text if text_frame else "").strip()
            if note_text:
                notes_by_page[str(page_num)] = note_text

        # 2. Embedded GIF / video / audio blobs via shape image or OOXML media relationships
        media_idx = 0
        for shape in slide.shapes:
            blob: bytes | None = None
            ext = ""
            overlay_type: str | None = None

            # Animated GIF inserted as a picture shape
            if getattr(shape, "shape_type", None) == 13 and hasattr(shape, "image"):
                try:
                    ct = str(shape.image.content_type or "")
                    if "gif" in ct.lower():
                        blob = bytes(shape.image.blob)
                        ext = ".gif"
                        overlay_type = "gif"
                except Exception:
                    blob = None

            # Video/Audio media shape (if python-pptx exposes a media part via rId)
            if blob is None and hasattr(shape, "_element"):
                xml_str = shape._element.xml
                for rel in slide.part.rels.values():
                    r_id = rel.rId
                    if f'"{r_id}"' not in xml_str:
                        continue
                    ct = str(getattr(rel.target_part, "content_type", "") or "").lower()
                    guessed = _ext_for_content_type(ct, fallback="")
                    if guessed in _VIDEO_EXTS:
                        overlay_type = "video"
                    elif guessed in _AUDIO_EXTS:
                        overlay_type = "audio"
                    elif guessed in _GIF_EXTS:
                        overlay_type = "gif"
                    else:
                        continue
                    blob = bytes(rel.target_part.blob)
                    ext = guessed
                    break

            if blob is None or overlay_type is None:
                continue

            media_idx += 1
            media_dir.mkdir(parents=True, exist_ok=True)
            filename = f"slide-{page_num:03d}-{media_idx}{ext}"
            out_file = media_dir / filename
            out_file.write_bytes(blob)
            media_files.append(out_file)

            if len(blob) > LARGE_MEDIA_WARN_BYTES:
                size_mb = len(blob) / (1024 * 1024)
                warnings.append(
                    f"Media '{filename}' is {size_mb:.1f} MiB (> 20 MiB). "
                    "ffmpeg is omitted, so compress it manually before Cloudflare Pages deploy."
                )

            if attach_overlays:
                bbox = _normalized_bbox(shape, slide_w, slide_h)
                rel_src = f"media/{filename}"
                add_overlay(
                    resolved_book,
                    page=page_num,
                    overlay_type=overlay_type,
                    src=rel_src,
                    bbox=bbox,
                    config={"title": f"Slide {page_num} {overlay_type.upper()}"},
                )
                overlays_added += 1

    notes_path: Path | None = None
    if notes_by_page:
        notes_path = resolved_book / "data" / "speaker-notes.json"
        atomic_write_json(notes_path, notes_by_page)

        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["schema_version"] = "1.1"
        features = manifest.setdefault("features", {})
        features["presenter_mode"] = True
        features["speaker_notes"] = "data/speaker-notes.json"
        atomic_write_json(manifest_path, manifest)

    return PptxExtractResult(
        pptx_path=resolved_pptx,
        slide_count=slide_count,
        notes_count=len(notes_by_page),
        notes_path=notes_path,
        media_files=media_files,
        overlays_added=overlays_added,
        warnings=warnings,
    )
