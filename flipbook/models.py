"""Typed data models for the flipbook converter and manifest."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Literal

SCHEMA_VERSION = "1.1"
LinkType = Literal["uri", "goto"]


@dataclass(frozen=True, slots=True)
class TocEntry:
    """A single normalized table-of-contents entry."""

    title: str
    page: int
    level: int

    def to_dict(self) -> dict[str, Any]:
        return {"title": self.title, "page": self.page, "level": self.level}


@dataclass(frozen=True, slots=True)
class LinkAnnotation:
    """A clickable link annotation with normalized [0..1] page coordinates."""

    page: int
    type: LinkType
    rect: tuple[float, float, float, float]
    uri: str | None = None
    target_page: int | None = None

    def to_dict(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "page": self.page,
            "type": self.type,
            "rect": [round(coord, 6) for coord in self.rect],
        }
        if self.type == "uri" and self.uri is not None:
            data["uri"] = self.uri
        if self.type == "goto" and self.target_page is not None:
            data["target_page"] = self.target_page
        return data


@dataclass(frozen=True, slots=True)
class PageSize:
    """Rendered pixel dimensions of an individual page."""

    page: int
    w: int
    h: int

    def to_dict(self) -> dict[str, Any]:
        return {"page": self.page, "w": self.w, "h": self.h}


@dataclass(frozen=True, slots=True)
class Branding:
    """Optional per-book branding overrides read by the viewer."""

    logo: str | None = None
    bg_color: str | None = None
    accent_color: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "logo": self.logo,
            "bg_color": self.bg_color,
            "accent_color": self.accent_color,
        }


@dataclass(frozen=True, slots=True)
class SearchEntry:
    """Extracted plain text for a single 1-indexed page."""

    page: int
    text: str
    source: str | None = None

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"page": self.page, "text": self.text}
        if self.source:
            payload["source"] = self.source
        return payload


@dataclass(frozen=True, slots=True)
class BookManifest:
    """Top-level manifest.json contract for a finished flipbook."""

    slug: str
    title: str
    page_count: int
    page_w: int
    page_h: int
    created: str
    cover: str
    cover_thumb: str
    page_file_digits: int
    has_mixed_sizes: bool
    original_pdf: str | None
    backend: str
    source_filename: str
    toc: list[TocEntry] = field(default_factory=list)
    links: list[LinkAnnotation] = field(default_factory=list)
    branding: Branding = field(default_factory=Branding)
    page_sizes: list[PageSize] | None = None
    features: dict[str, Any] | None = None
    category: str | None = None
    schema_version: str = SCHEMA_VERSION

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "schema_version": self.schema_version,
            "slug": self.slug,
            "title": self.title,
            "page_count": self.page_count,
            "page_w": self.page_w,
            "page_h": self.page_h,
            "created": self.created,
            "cover": self.cover,
            "cover_thumb": self.cover_thumb,
            "page_file_digits": self.page_file_digits,
            "has_mixed_sizes": self.has_mixed_sizes,
            "original_pdf": self.original_pdf,
            "backend": self.backend,
            "source_filename": self.source_filename,
            "toc": [entry.to_dict() for entry in self.toc],
            "links": [link.to_dict() for link in self.links],
            "branding": self.branding.to_dict(),
        }
        if self.has_mixed_sizes and self.page_sizes is not None:
            payload["page_sizes"] = [size.to_dict() for size in self.page_sizes]
        if self.features:
            payload["features"] = self.features
        if self.category:
            payload["category"] = self.category
        return payload


@dataclass(slots=True)
class BuildConfig:
    """Configuration options for building a static flipbook folder."""

    input_path: Path
    output_root: Path = Path("books")
    slug: str | None = None
    title: str | None = None
    backend: str = "pymupdf"
    scale: float = 1.5
    quality: int = 80
    thumb_width: int = 200
    thumb_quality: int = 75
    target_kb: int | None = 200
    min_quality: int = 45
    copy_original: bool = True
    resume: bool = False
    fail_on_collision: bool = False
    show_progress: bool = True
    branding: Branding = field(default_factory=Branding)
    features: dict[str, Any] | None = None
    category: str | None = None
    ocr: bool = False
    ocr_lang: str = "eng"
    ocr_min_chars: int = 10
    max_file_size_bytes: int = 500 * 1024 * 1024

    def fingerprint(self, source_sha256: str, source_size: int, page_count: int) -> dict[str, Any]:
        """Return the build-identity dict checked during `--resume`."""
        return {
            "source_sha256": source_sha256,
            "source_size": source_size,
            "page_count": page_count,
            "backend": self.backend,
            "scale": self.scale,
            "quality": self.quality,
            "thumb_width": self.thumb_width,
            "thumb_quality": self.thumb_quality,
            "target_kb": self.target_kb,
            "min_quality": self.min_quality,
            "ocr": self.ocr,
            "ocr_lang": self.ocr_lang if self.ocr else None,
        }


@dataclass(frozen=True, slots=True)
class BuildResult:
    """Summary returned after a successful flipbook build."""

    slug: str
    output_dir: Path
    manifest_path: Path
    page_count: int
    resumed_pages: int
    rendered_pages: int
    elapsed_seconds: float
    slug_collided: bool = False
    original_slug: str | None = None

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["output_dir"] = str(self.output_dir)
        data["manifest_path"] = str(self.manifest_path)
        return data
