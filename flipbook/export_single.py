"""A1: Self-contained single-file HTML flipbook exporter (`file://` offline capable)."""

from __future__ import annotations

import base64
import io
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image

from flipbook.exceptions import ValidationError
from flipbook.pipeline import atomic_write_bytes, page_filename_digits
from flipbook.validation import ensure_within_directory

SIZE_WARNING_BYTES = 50 * 1024 * 1024  # 50 MiB

_IMPORT_LINE_RE = re.compile(r"^\s*import\s+[\s\S]*?\s+from\s+['\"][^'\"]+['\"]\s*;?\s*$", re.MULTILINE)
_EXPORT_DEFAULT_RE = re.compile(r"\bexport\s+default\s+")
_EXPORT_CONST_STRING_RE = re.compile(r"^\s*export\s+const\s+\w+\s*=.*;\s*$", re.MULTILINE)
_EXPORT_DECL_RE = re.compile(r"\bexport\s+(?=(?:class|function|const|let|async\s+function)\b)")
_SCRIPT_CLOSE_RE = re.compile(r"</script", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class SingleFileExportResult:
    """Summary returned after building a standalone HTML flipbook."""

    slug: str
    output_path: Path
    page_count: int
    size_bytes: int
    low_res: bool
    warned_large: bool


def _encode_image_data_uri(
    path: Path,
    *,
    low_res: bool = False,
    max_width: int = 800,
    quality: int = 62,
) -> str:
    """Read a WebP image (optionally downscaled) and return a base64 data URI."""
    if not low_res:
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        return f"data:image/webp;base64,{encoded}"

    with Image.open(path) as img:
        rgb = img if img.mode == "RGB" else img.convert("RGB")
        if rgb.width > max_width:
            new_h = max(1, round(rgb.height * (max_width / rgb.width)))
            rgb = rgb.resize((max_width, new_h), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        rgb.save(buf, format="WEBP", quality=quality, method=4)
        encoded = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/webp;base64,{encoded}"


def _encode_generic_file_data_uri(path: Path) -> str:
    ext = path.suffix.lower()
    mime = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".gif": "image/gif",
    }.get(ext, "application/octet-stream")
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def _strip_esm_syntax(source: str) -> str:
    """Strip relative ES module imports/exports so modules concatenate cleanly in an IIFE."""
    stripped = _IMPORT_LINE_RE.sub("", source)
    stripped = _EXPORT_DECL_RE.sub("", stripped)
    return stripped


def _safe_inline_json(payload: Any) -> str:
    """JSON-serialize safely for embedding inside an HTML `<script>` block."""
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return _SCRIPT_CLOSE_RE.sub("<\\/script", raw).replace("</", "<\\/")


def _inline_qr_bundle(viewer_dir: Path) -> str:
    """Bundle MIT `qrcode-generator` + viewer QR helper as a classic-script global."""
    qr_vendor = viewer_dir / "vendor" / "qrcode.mjs"
    qr_module = viewer_dir / "src" / "js" / "modules" / "qr.js"
    if not qr_vendor.is_file() or not qr_module.is_file():
        return ""

    vendor_src = qr_vendor.read_text(encoding="utf-8")
    vendor_src = _EXPORT_DEFAULT_RE.sub("window.__QR_LIB__ = ", vendor_src)
    vendor_src = _EXPORT_CONST_STRING_RE.sub("", vendor_src)
    vendor_src = re.sub(r"\bexport\s+(?=(?:const|let|var|function)\b)", "", vendor_src)

    mod_src = _strip_esm_syntax(qr_module.read_text(encoding="utf-8"))
    mod_src = mod_src.replace(
        'const mod = await import("../../vendor/qrcode.mjs");\n    qrcode = mod.default || mod;',
        "qrcode = window.__QR_LIB__;",
    )
    return (
        f"(function(){{\n{vendor_src}\n}})();\n"
        f"(function(){{\n{mod_src}\n"
        "window.__FLIPBOOK_QR_MODULE__ = { renderQrIntoModal };\n})();\n"
    )


def _inline_optional_class_module(viewer_dir: Path, filename: str, global_name: str, export_symbol: str) -> str:
    """Wrap an optional ES module file into a classic-script global for single-file export."""
    path = viewer_dir / "src" / "js" / "modules" / filename
    if not path.is_file():
        return ""
    src = _strip_esm_syntax(path.read_text(encoding="utf-8"))
    return f"(function(){{\n{src}\nwindow.{global_name} = {{ {export_symbol} }};\n}})();\n"


def _bundle_viewer_js(
    viewer_dir: Path,
    *,
    include_qr: bool,
    include_read_aloud: bool = False,
    include_text_view: bool = False,
    include_overlays: bool = False,
) -> str:
    """Concatenate viewer ES modules in dependency order inside one `file://`-safe IIFE."""
    order = [
        "audio.js",
        "bookmarks.js",
        "i18n.js",
        "lazy-loader.js",
        "search.js",
        "settings.js",
        "theme-transition.js",
        "ui.js",
        "zoom-pan.js",
        "app.js",
    ]
    chunks: list[str] = []
    if include_qr:
        qr_bundle = _inline_qr_bundle(viewer_dir)
        if qr_bundle:
            chunks.append(qr_bundle)
    if include_read_aloud:
        ra_bundle = _inline_optional_class_module(
            viewer_dir,
            "read-aloud.js",
            "__FLIPBOOK_READ_ALOUD_MODULE__",
            "ReadAloudController",
        )
        if ra_bundle:
            chunks.append(ra_bundle)
    if include_text_view:
        tv_bundle = _inline_optional_class_module(
            viewer_dir,
            "text-view.js",
            "__FLIPBOOK_TEXT_VIEW_MODULE__",
            "TextViewController",
        )
        if tv_bundle:
            chunks.append(tv_bundle)
    if include_overlays:
        ov_bundle = _inline_optional_class_module(
            viewer_dir,
            "overlays.js",
            "__FLIPBOOK_OVERLAYS_MODULE__",
            "mountPageOverlays",
        )
        if ov_bundle:
            chunks.append(ov_bundle)

    js_dir = viewer_dir / "src" / "js"
    app_parts: list[str] = ["(function(){\n'use strict';\n"]
    for filename in order:
        file_path = js_dir / filename
        if not file_path.is_file():
            raise ValidationError(f"Viewer script missing at {file_path}.")
        code = _strip_esm_syntax(file_path.read_text(encoding="utf-8"))
        app_parts.append(f"\n/* --- {filename} --- */\n{code}\n")
    app_parts.append("\n})();\n")
    chunks.append("".join(app_parts))
    return "\n".join(chunks)


def export_single_file(
    book_dir: Path,
    *,
    viewer_dir: Path | None = None,
    output_path: Path | None = None,
    low_res: bool = False,
    low_res_max_width: int = 800,
    low_res_quality: int = 62,
) -> SingleFileExportResult:
    """Export a finished book directory into a single offline HTML file."""
    resolved_book = book_dir.expanduser().resolve()
    manifest_path = resolved_book / "manifest.json"
    search_path = resolved_book / "search.json"
    if not manifest_path.is_file():
        raise ValidationError(f"Book manifest not found at {manifest_path}.")
    if not search_path.is_file():
        raise ValidationError(f"Book search index not found at {search_path}.")

    repo_root = Path(__file__).resolve().parent.parent
    resolved_viewer = (viewer_dir or (repo_root / "viewer")).expanduser().resolve()
    html_template_path = resolved_viewer / "index.html"
    css_path = resolved_viewer / "dist" / "styles.css"
    pageflip_path = resolved_viewer / "vendor" / "page-flip.browser.js"

    for required in (html_template_path, css_path, pageflip_path):
        if not required.is_file():
            raise ValidationError(
                f"Required viewer asset missing: {required}. Run `npm run build` in viewer/."
            )

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    search_data = json.loads(search_path.read_text(encoding="utf-8"))
    slug = str(manifest["slug"])
    page_count = int(manifest["page_count"])
    digits = int(manifest.get("page_file_digits", page_filename_digits(page_count)))

    pages_b64: dict[str, str] = {}
    thumbs_b64: dict[str, str] = {}
    for page_num in range(1, page_count + 1):
        stem = f"{page_num:0{digits}d}"
        page_file = resolved_book / "pages" / f"{stem}.webp"
        thumb_file = resolved_book / "thumbs" / f"{stem}.webp"
        if not page_file.is_file() or not thumb_file.is_file():
            raise ValidationError(f"Missing page or thumbnail asset for page {page_num} ({stem}).")
        pages_b64[str(page_num)] = _encode_image_data_uri(
            page_file,
            low_res=low_res,
            max_width=low_res_max_width,
            quality=low_res_quality,
        )
        thumbs_b64[str(page_num)] = _encode_image_data_uri(thumb_file, low_res=False)

    # Inline relative logo asset if present
    logo_data_uri: str | None = None
    logo_val = (manifest.get("branding") or {}).get("logo")
    if isinstance(logo_val, str) and logo_val and not logo_val.startswith(("http://", "https://", "data:")):
        logo_candidate = ensure_within_directory(resolved_book, resolved_book / logo_val)
        if logo_candidate.is_file():
            logo_data_uri = _encode_generic_file_data_uri(logo_candidate)

    # Forward-compatible Phase E / rich media: inline local JSON or media overlay files
    overlays_data: dict[str, Any] = {}
    features = manifest.get("features") or {}
    for overlay in features.get("overlays") or []:
        src = overlay.get("src")
        ov_type = overlay.get("type")
        if not isinstance(src, str) or not src:
            continue
        if src.startswith(("http://", "https://", "mailto:", "tel:", "data:")):
            continue
        src_path = ensure_within_directory(resolved_book, resolved_book / src)
        if not src_path.is_file():
            continue
        if ov_type in {"chart", "table", "globe"} and src_path.suffix.lower() == ".json":
            overlays_data[src] = json.loads(src_path.read_text(encoding="utf-8"))
        elif ov_type in {"gif", "audio"} and src_path.stat().st_size <= 10 * 1024 * 1024:
            overlays_data[src] = _encode_generic_file_data_uri(src_path)

    # Disable original PDF download link in single-file mode (keeps file lean & offline)
    embedded_manifest = json.loads(json.dumps(manifest))
    embedded_manifest["original_pdf"] = None
    if logo_data_uri:
        embedded_manifest.setdefault("branding", {})["logo"] = logo_data_uri

    embedded_payload = {
        "slug": slug,
        "manifest": embedded_manifest,
        "search": search_data,
        "pages": pages_b64,
        "thumbs": thumbs_b64,
        "overlays": overlays_data,
    }

    include_qr = bool(features.get("qr"))
    include_read_aloud = bool(features.get("read_aloud"))
    include_text_view = bool(features.get("text_view"))
    include_overlays = bool(features.get("overlays"))
    css_inline = css_path.read_text(encoding="utf-8")
    pageflip_inline = _SCRIPT_CLOSE_RE.sub("<\\/script", pageflip_path.read_text(encoding="utf-8"))
    js_bundle = _SCRIPT_CLOSE_RE.sub(
        "<\\/script",
        _bundle_viewer_js(
            resolved_viewer,
            include_qr=include_qr,
            include_read_aloud=include_read_aloud,
            include_text_view=include_text_view,
            include_overlays=include_overlays,
        ),
    )

    html = html_template_path.read_text(encoding="utf-8")
    html = html.replace(
        '<link rel="stylesheet" href="./dist/styles.css" />',
        f"<style>\n{css_inline}\n</style>",
    )
    html = html.replace(
        '<script src="./config.js"></script>',
        f"<script>window.__FLIPBOOK_EMBEDDED__ = {_safe_inline_json(embedded_payload)};</script>",
    )
    html = html.replace(
        '<script src="./vendor/page-flip.browser.js"></script>',
        f"<script>\n{pageflip_inline}\n</script>",
    )
    html = html.replace(
        '<script type="module" src="./src/js/app.js"></script>',
        f"<script>\n{js_bundle}\n</script>",
    )
    html = html.replace(
        "<title>Flipbook Viewer</title>",
        f"<title>{manifest['title']} — Offline Flipbook</title>",
    )

    dest = (output_path or (repo_root / "exports" / f"{slug}.html")).expanduser().resolve()
    data = html.encode("utf-8")
    atomic_write_bytes(dest, data)
    size_bytes = len(data)

    return SingleFileExportResult(
        slug=slug,
        output_path=dest,
        page_count=page_count,
        size_bytes=size_bytes,
        low_res=low_res,
        warned_large=size_bytes > SIZE_WARNING_BYTES,
    )
