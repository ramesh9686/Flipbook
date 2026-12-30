"""Command-line interface for the flipbook converter."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from flipbook.backends import list_backends
from flipbook.diff import diff_books
from flipbook.encrypt import encrypt_book_bundle
from flipbook.exceptions import FlipbookError
from flipbook.export_single import export_single_file
from flipbook.index_gen import build_books_index
from flipbook.inputs import (
    OFFICE_EXTENSIONS,
    build_from_images,
    collect_images_from_dir,
    convert_office_to_pdf,
)
from flipbook.models import Branding, BuildConfig
from flipbook.overlays import add_overlay, parse_bbox
from flipbook.pipeline import build_book
from flipbook.pptx_extract import extract_pptx_assets
from flipbook.publish import DEFAULT_BASE_URL, publish_book
from flipbook.pwa import generate_pwa_assets
from flipbook.qr import export_page_qrs


def _default_schema_path() -> Path:
    return Path(__file__).resolve().parent.parent / "schemas" / "manifest.schema.json"


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="flipbook",
        description="Build static, self-hosted FlipHTML5-style flipbooks from PDFs.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    # `flipbook build`
    build_cmd = subparsers.add_parser("build", help="Convert a PDF into a static flipbook folder.")
    build_cmd.add_argument("input", type=Path, help="Path to the input PDF file.")
    build_cmd.add_argument("--slug", type=str, default=None, help="Output folder slug.")
    build_cmd.add_argument(
        "--title", type=str, default=None, help="Display title for the book."
    )
    build_cmd.add_argument(
        "--category",
        type=str,
        default=None,
        help="Optional shelf category (e.g. Catalogues, Reports, Guides, Brochures).",
    )
    build_cmd.add_argument(
        "--output",
        type=Path,
        default=Path("books"),
        help="Output root directory (default: books).",
    )
    build_cmd.add_argument(
        "--backend",
        type=str,
        default="pymupdf",
        choices=sorted(list_backends()),
        help="PDF rendering backend (default: pymupdf).",
    )
    build_cmd.add_argument(
        "--scale",
        type=float,
        default=1.5,
        help="Render scale relative to 72 DPI (default: 1.5).",
    )
    build_cmd.add_argument(
        "--quality",
        type=int,
        default=80,
        help="Target WebP quality 1-100 (default: 80).",
    )
    build_cmd.add_argument(
        "--thumb-width",
        type=int,
        default=200,
        help="Thumbnail width in pixels (default: 200).",
    )
    build_cmd.add_argument(
        "--target-kb",
        type=int,
        default=200,
        help="Soft max WebP size in KB per page; 0 disables step-down (default: 200).",
    )
    build_cmd.add_argument(
        "--min-quality",
        type=int,
        default=45,
        help="Minimum WebP quality floor during target-kb tuning (default: 45).",
    )
    build_cmd.add_argument(
        "--no-original",
        action="store_true",
        help="Do not copy original.pdf into the output folder.",
    )
    build_cmd.add_argument(
        "--resume",
        action="store_true",
        help="Resume an interrupted staging build (requires --slug).",
    )
    build_cmd.add_argument(
        "--fail-on-collision",
        action="store_true",
        help="Fail instead of appending -2, -3 when slug already exists.",
    )
    build_cmd.add_argument("--logo", type=str, default=None, help="Optional branding logo URL/path.")
    build_cmd.add_argument(
        "--bg-color",
        type=str,
        default=None,
        help="Optional branding background hex color (e.g. #0f172a).",
    )
    build_cmd.add_argument(
        "--accent-color",
        type=str,
        default=None,
        help="Optional branding accent hex color (e.g. #3b82f6).",
    )
    build_cmd.add_argument("--quiet", action="store_true", help="Disable progress bar output.")
    build_cmd.add_argument(
        "--enable-qr",
        action="store_true",
        help="Enable optional per-page QR module in manifest.features.",
    )
    build_cmd.add_argument(
        "--qr-base-url",
        type=str,
        default=None,
        help="Absolute viewer URL used for QR deep links (e.g. https://site/viewer/?book=slug).",
    )
    build_cmd.add_argument(
        "--enable-pwa",
        action="store_true",
        help="Enable optional offline PWA registration in manifest.features.",
    )
    build_cmd.add_argument(
        "--enable-single-file",
        action="store_true",
        help="Mark single_file feature flag in manifest.features.",
    )
    build_cmd.add_argument(
        "--enable-read-aloud",
        action="store_true",
        help="Enable optional Web Speech API Read-Aloud module in manifest.features.",
    )
    build_cmd.add_argument(
        "--enable-text-view",
        action="store_true",
        help="Enable optional dyslexia-friendly Text View module in manifest.features.",
    )
    build_cmd.add_argument(
        "--ocr",
        action="store_true",
        help="Run Tesseract OCR on pages with no text layer (stores source='ocr' in search.json).",
    )
    build_cmd.add_argument(
        "--ocr-lang",
        type=str,
        default="eng",
        help="Tesseract language code for --ocr (default: eng).",
    )
    build_cmd.add_argument(
        "--enable-presenter",
        action="store_true",
        help="Enable optional Presenter Mode (laser, draw, timer, notes).",
    )
    build_cmd.add_argument(
        "--enable-notes",
        action="store_true",
        help="Enable optional Reader Notes & highlights (localStorage + JSON import/export).",
    )

    # `flipbook export-single`
    export_cmd = subparsers.add_parser(
        "export-single",
        help="Export a finished book into one self-contained offline HTML file.",
    )
    export_cmd.add_argument("slug", type=str, help="Book slug inside --output-root.")
    export_cmd.add_argument(
        "--output-root",
        type=Path,
        default=Path("books"),
        help="Books root directory (default: books).",
    )
    export_cmd.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Destination HTML path (default: exports/<slug>.html).",
    )
    export_cmd.add_argument(
        "--viewer-dir",
        type=Path,
        default=None,
        help="Path to the static viewer/ directory.",
    )
    export_cmd.add_argument(
        "--low-res",
        action="store_true",
        help="Downscale and recompress page images to shrink the HTML file.",
    )
    export_cmd.add_argument(
        "--low-res-max-width",
        type=int,
        default=800,
        help="Max image width when using --low-res (default: 800).",
    )
    export_cmd.add_argument(
        "--low-res-quality",
        type=int,
        default=62,
        help="WebP quality when using --low-res (default: 62).",
    )
    export_cmd.add_argument(
        "--pwa",
        action="store_true",
        help="Also generate PWA manifest.webmanifest, icons, and sw.js inside the book folder.",
    )

    # `flipbook pwa`
    pwa_cmd = subparsers.add_parser(
        "pwa",
        help="Generate installable PWA manifest.webmanifest, icons, and sw.js for a book.",
    )
    pwa_cmd.add_argument("slug", type=str, help="Book slug inside --output-root.")
    pwa_cmd.add_argument("--output-root", type=Path, default=Path("books"))
    pwa_cmd.add_argument("--out", type=Path, default=None, help="Output dir (default: book folder).")
    pwa_cmd.add_argument("--start-url", type=str, default=None, help="Optional PWA start_url.")

    # `flipbook qr`
    qr_cmd = subparsers.add_parser(
        "qr",
        help="Export per-page PNG/SVG QR codes linking to #page=N.",
    )
    qr_cmd.add_argument("slug", type=str, help="Book slug inside --output-root.")
    qr_cmd.add_argument("--output-root", type=Path, default=Path("books"))
    qr_cmd.add_argument(
        "--pages",
        type=str,
        default="all",
        help="Page range such as '1-10', '1,3,5-7', or 'all' (default: all).",
    )
    qr_cmd.add_argument(
        "--format",
        choices=["png", "svg", "both"],
        default="both",
        help="Output image format (default: both).",
    )
    qr_cmd.add_argument(
        "--base-url",
        type=str,
        default=None,
        help="Base viewer URL (overrides manifest.features.qr_base_url).",
    )
    qr_cmd.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output directory (default: books/<slug>/qr).",
    )
    qr_cmd.add_argument("--box-size", type=int, default=8, help="QR module pixel size (default: 8).")

    # `flipbook index`
    idx_cmd = subparsers.add_parser(
        "index",
        help="Generate books/index.json catalogue for the 3D library and R2 publishing.",
    )
    idx_cmd.add_argument("--output-root", type=Path, default=Path("books"))
    idx_cmd.add_argument("--out", type=Path, default=None, help="Output path (default: <root>/index.json).")
    idx_cmd.add_argument(
        "--only",
        type=str,
        default=None,
        help="Optional comma-separated slugs to include.",
    )
    idx_cmd.add_argument(
        "--categories",
        type=str,
        default=None,
        help="Optional comma-separated overrides like 'sample-book=Guides,demo-book=Interactive Demos'.",
    )

    # `flipbook add-overlay`
    ov_cmd = subparsers.add_parser(
        "add-overlay",
        help="Attach a live chart/table/globe data overlay to a book manifest.",
    )
    ov_cmd.add_argument("slug", type=str, help="Book slug inside --output-root.")
    ov_cmd.add_argument("--output-root", type=Path, default=Path("books"))
    ov_cmd.add_argument("--page", type=int, required=True, help="1-indexed target page.")
    ov_cmd.add_argument(
        "--type",
        dest="overlay_type",
        choices=[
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
        ],
        required=True,
        help="Overlay renderer type.",
    )
    ov_cmd.add_argument(
        "--src",
        type=str,
        required=True,
        help="Relative data JSON path inside the book folder (e.g. data/sales.json).",
    )
    ov_cmd.add_argument(
        "--bbox",
        type=str,
        required=True,
        help="Normalized coordinates 'x,y,w,h' in [0,1] (e.g. 0.08,0.52,0.84,0.34).",
    )
    ov_cmd.add_argument(
        "--config",
        type=str,
        default=None,
        help="Optional JSON object string for renderer options (e.g. '{\"chartType\":\"bar\"}').",
    )

    # `flipbook diff`
    diff_cmd = subparsers.add_parser(
        "diff",
        help="Compare two book editions (images + text) and emit diff.json.",
    )
    diff_cmd.add_argument("old_slug", type=str, help="Previous edition slug inside --output-root.")
    diff_cmd.add_argument("new_slug", type=str, help="New edition slug inside --output-root.")
    diff_cmd.add_argument("--output-root", type=Path, default=Path("books"))
    diff_cmd.add_argument("--out", type=Path, default=None, help="Output diff.json path.")
    diff_cmd.add_argument(
        "--threshold",
        type=float,
        default=0.25,
        help="Image pixel diff %% threshold to mark a page changed (default: 0.25).",
    )

    # `flipbook encrypt`
    enc_cmd = subparsers.add_parser(
        "encrypt",
        help="Create a password-protected AES-256-GCM flipbook copy (client-side Web Crypto).",
    )
    enc_cmd.add_argument("slug", type=str, help="Source book slug inside --output-root.")
    enc_cmd.add_argument("--password", type=str, required=True, help="Unlock password (min 4 chars).")
    enc_cmd.add_argument("--output-root", type=Path, default=Path("books"))
    enc_cmd.add_argument("--out", type=Path, default=None, help="Output folder (default: <slug>-locked).")
    enc_cmd.add_argument("--hint", type=str, default=None, help="Optional password hint.")

    # `flipbook publish`
    pub_cmd = subparsers.add_parser(
        "publish",
        help="One-click pipeline: build -> optional QR/single-file/encrypt -> index -> optional git push.",
    )
    pub_cmd.add_argument("input", type=Path, help="Path to the input PDF file.")
    pub_cmd.add_argument("--slug", type=str, default=None, help="Output folder slug.")
    pub_cmd.add_argument("--title", type=str, default=None, help="Display title for the book.")
    pub_cmd.add_argument("--category", type=str, default=None, help="Shelf category name.")
    pub_cmd.add_argument("--output", type=Path, default=Path("books"), help="Books root (default: books).")
    pub_cmd.add_argument(
        "--backend",
        type=str,
        default="pymupdf",
        choices=sorted(list_backends()),
        help="PDF rendering backend (default: pymupdf).",
    )
    pub_cmd.add_argument("--scale", type=float, default=1.5, help="Render scale (default: 1.5).")
    pub_cmd.add_argument("--quality", type=int, default=80, help="WebP quality 1-100 (default: 80).")
    pub_cmd.add_argument("--base-url", type=str, default=DEFAULT_BASE_URL, help="Hosted viewer base URL.")
    pub_cmd.add_argument("--enable-all", action="store_true", help="Enable all viewer feature modules.")
    pub_cmd.add_argument("--qr", action="store_true", help="Export printable per-page QR codes.")
    pub_cmd.add_argument("--qr-pages", type=str, default="all", help="Pages for QR export (default: all).")
    pub_cmd.add_argument("--single-file", action="store_true", help="Export offline single-file HTML.")
    pub_cmd.add_argument("--low-res", action="store_true", help="Use compact images for single-file export.")
    pub_cmd.add_argument("--encrypt-password", type=str, default=None, help="Protect with AES-256 password.")
    pub_cmd.add_argument("--encrypt-hint", type=str, default=None, help="Optional password hint.")
    pub_cmd.add_argument("--unlisted", action="store_true", help="Skip updating books/index.json.")
    pub_cmd.add_argument("--git-push", action="store_true", help="Stage, commit & push to origin for auto-deploy.")
    pub_cmd.add_argument("--logo", type=str, default=None, help="Optional branding logo path/URL.")
    pub_cmd.add_argument("--bg-color", type=str, default=None, help="Optional branding background hex.")
    pub_cmd.add_argument("--accent-color", type=str, default=None, help="Optional branding accent hex.")
    pub_cmd.add_argument("--quiet", action="store_true", help="Disable progress bar output.")

    # `flipbook pptx-extract`
    pptx_cmd = subparsers.add_parser(
        "pptx-extract",
        help="Extract PPTX speaker notes and embedded GIF/video/audio media (no ffmpeg needed).",
    )
    pptx_cmd.add_argument("pptx", type=Path, help="Path to the source .pptx presentation.")
    pptx_cmd.add_argument("slug", type=str, help="Target book slug inside --output-root.")
    pptx_cmd.add_argument("--output-root", type=Path, default=Path("books"))
    pptx_cmd.add_argument(
        "--no-overlays",
        action="store_true",
        help="Extract media files without attaching them to manifest.features.overlays.",
    )

    # `flipbook backends`
    subparsers.add_parser("backends", help="List available PDF rendering backends and licences.")

    # `flipbook validate`
    validate_cmd = subparsers.add_parser(
        "validate",
        help="Validate a finished flipbook directory against the manifest schema.",
    )
    validate_cmd.add_argument("book_dir", type=Path, help="Path to books/<slug>/ directory.")
    validate_cmd.add_argument(
        "--schema",
        type=Path,
        default=_default_schema_path(),
        help="Path to manifest JSON schema.",
    )

    return parser


def _cmd_build(args: argparse.Namespace) -> int:
    target_kb = None if args.target_kb == 0 else args.target_kb
    features: dict[str, object] = {}
    if args.enable_qr:
        features["qr"] = True
    if args.qr_base_url:
        features["qr_base_url"] = args.qr_base_url
    if args.enable_pwa:
        features["pwa"] = True
    if args.enable_single_file:
        features["single_file"] = True
    if args.enable_read_aloud:
        features["read_aloud"] = True
    if args.enable_text_view:
        features["text_view"] = True
    if args.ocr:
        features["ocr"] = True
    if args.enable_presenter:
        features["presenter_mode"] = True
    if args.enable_notes:
        features["reader_notes"] = True

    config = BuildConfig(
        input_path=args.input,
        output_root=args.output,
        slug=args.slug,
        title=args.title,
        backend=args.backend,
        scale=args.scale,
        quality=args.quality,
        thumb_width=args.thumb_width,
        target_kb=target_kb,
        min_quality=args.min_quality,
        copy_original=not args.no_original,
        resume=args.resume,
        fail_on_collision=args.fail_on_collision,
        show_progress=not args.quiet,
        branding=Branding(
            logo=args.logo,
            bg_color=args.bg_color,
            accent_color=args.accent_color,
        ),
        features=features or None,
        category=args.category,
        ocr=args.ocr,
        ocr_lang=args.ocr_lang,
    )

    if args.input.is_dir():
        img_paths = collect_images_from_dir(args.input)
        result = build_from_images(img_paths, config)
    elif args.input.suffix.lower() in OFFICE_EXTENSIONS:
        import tempfile

        with tempfile.TemporaryDirectory(prefix="flipbook_office_") as tmp:
            converted_pdf = convert_office_to_pdf(args.input, Path(tmp))
            pdf_cfg = BuildConfig(
                input_path=converted_pdf,
                output_root=config.output_root,
                slug=config.slug or args.input.stem,
                title=config.title or args.input.stem,
                backend=config.backend,
                scale=config.scale,
                quality=config.quality,
                thumb_width=config.thumb_width,
                target_kb=config.target_kb,
                min_quality=config.min_quality,
                copy_original=config.copy_original,
                resume=False,
                fail_on_collision=config.fail_on_collision,
                show_progress=config.show_progress,
                branding=config.branding,
                features=config.features,
                category=config.category,
                ocr=config.ocr,
                ocr_lang=config.ocr_lang,
            )
            result = build_book(pdf_cfg)
    else:
        result = build_book(config)
    if result.slug_collided and result.original_slug:
        print(
            f"Note: slug '{result.original_slug}' already exists; wrote to '{result.slug}'.",
            file=sys.stderr,
        )
    print(
        f"Built '{result.slug}' ({result.page_count} pages: "
        f"{result.rendered_pages} rendered, {result.resumed_pages} resumed) "
        f"in {result.elapsed_seconds:.2f}s -> {result.output_dir}"
    )
    return 0


def _cmd_export_single(args: argparse.Namespace) -> int:
    book_dir = args.output_root / args.slug
    result = export_single_file(
        book_dir,
        viewer_dir=args.viewer_dir,
        output_path=args.out,
        low_res=args.low_res,
        low_res_max_width=args.low_res_max_width,
        low_res_quality=args.low_res_quality,
    )
    size_mb = result.size_bytes / (1024 * 1024)
    if result.warned_large:
        print(
            f"Warning: exported file is {size_mb:.1f} MiB (> 50 MiB). "
            "Consider re-running with --low-res to reduce size.",
            file=sys.stderr,
        )
    print(
        f"Exported single-file offline HTML ({result.page_count} pages, {size_mb:.2f} MiB) "
        f"-> {result.output_path}"
    )
    if args.pwa:
        pwa_res = generate_pwa_assets(book_dir)
        print(
            f"Generated PWA assets ({len(pwa_res.files)} files, cache {pwa_res.cache_name}) "
            f"-> {pwa_res.out_dir}"
        )
    return 0


def _cmd_pwa(args: argparse.Namespace) -> int:
    result = generate_pwa_assets(
        args.output_root / args.slug,
        out_dir=args.out,
        start_url=args.start_url,
    )
    print(
        f"Generated PWA assets ({len(result.files)} files, cache {result.cache_name}) "
        f"-> {result.out_dir}"
    )
    return 0


def _cmd_qr(args: argparse.Namespace) -> int:
    result = export_page_qrs(
        args.output_root / args.slug,
        page_spec=args.pages,
        fmt=args.format,
        base_url=args.base_url,
        out_dir=args.out,
        box_size=args.box_size,
    )
    if not result.used_base_url:
        print(
            "Note: no --base-url or manifest.features.qr_base_url set; "
            "QR codes encode relative '#page=N' fragments.",
            file=sys.stderr,
        )
    print(
        f"Exported {len(result.files)} QR file(s) for {len(result.pages)} page(s) "
        f"-> {result.out_dir}"
    )
    return 0


def _cmd_index(args: argparse.Namespace) -> int:
    include_only = (
        {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None
    )
    cat_overrides: dict[str, str] = {}
    if args.categories:
        for pair in args.categories.split(","):
            if "=" not in pair:
                continue
            k, v = pair.split("=", 1)
            if k.strip() and v.strip():
                cat_overrides[k.strip()] = v.strip()
    result = build_books_index(
        args.output_root,
        output_path=args.out,
        categories_by_slug=cat_overrides or None,
        include_only=include_only,
    )
    cats = ", ".join(result.categories) or "none"
    print(f"Indexed {result.book_count} book(s) across [{cats}] -> {result.index_path}")
    return 0


def _cmd_add_overlay(args: argparse.Namespace) -> int:
    bbox = parse_bbox(args.bbox)
    config_obj = None
    if args.config:
        try:
            config_obj = json.loads(args.config)
        except json.JSONDecodeError as exc:
            print(f"Error: invalid JSON in --config: {exc}", file=sys.stderr)
            return 1
    result = add_overlay(
        args.output_root / args.slug,
        page=args.page,
        overlay_type=args.overlay_type,
        src=args.src,
        bbox=bbox,
        config=config_obj,
    )
    if not result.data_file_exists:
        print(
            f"Note: data file '{args.src}' does not exist yet. "
            "Place it under the book folder; no rebuild is needed.",
            file=sys.stderr,
        )
    print(
        f"Added {args.overlay_type} overlay on page {args.page} -> {result.manifest_path} "
        f"({result.total_overlays} total overlay(s))"
    )
    return 0


def _cmd_diff(args: argparse.Namespace) -> int:
    result = diff_books(
        args.output_root / args.old_slug,
        args.output_root / args.new_slug,
        output_path=args.out,
        image_threshold_pct=args.threshold,
    )
    print(
        f"Diffed '{result.old_slug}' -> '{result.new_slug}': "
        f"{len(result.changed_pages)} changed, {len(result.added_pages)} added, "
        f"{len(result.removed_pages)} removed -> {result.output_path}"
    )
    return 0


def _cmd_encrypt(args: argparse.Namespace) -> int:
    result = encrypt_book_bundle(
        args.output_root / args.slug,
        password=args.password,
        out_dir=args.out,
        hint=args.hint,
    )
    size_kb = result.size_bytes / 1024
    print(
        f"Encrypted '{args.slug}' -> {result.output_dir} "
        f"(encrypted.json: {size_kb:.1f} KB, AES-256-GCM)"
    )
    return 0


def _cmd_publish(args: argparse.Namespace) -> int:
    result = publish_book(
        args.input,
        output_root=args.output,
        slug=args.slug,
        title=args.title,
        category=args.category,
        backend=args.backend,
        scale=args.scale,
        quality=args.quality,
        base_url=args.base_url,
        enable_all=args.enable_all,
        generate_qr=args.qr,
        qr_pages=args.qr_pages,
        export_single=args.single_file,
        low_res=args.low_res,
        encrypt_password=args.encrypt_password,
        encrypt_hint=args.encrypt_hint,
        unlisted=args.unlisted,
        git_push=args.git_push,
        branding=Branding(logo=args.logo, bg_color=args.bg_color, accent_color=args.accent_color),
        show_progress=not args.quiet,
    )
    for warn in result.warnings:
        print(f"Warning: {warn}", file=sys.stderr)
    print(f"Published '{result.published_slug}' ({result.page_count} pages) -> {result.output_dir}")
    if result.qr_dir:
        print(f"  QR codes: {result.qr_dir}")
    if result.single_file_path:
        print(f"  Offline HTML: {result.single_file_path}")
    if result.index_path:
        print(f"  Catalogue: {result.index_path}")
    print(f"  Share URL: {result.share_url}")
    print(f"  Embed: {result.embed_html}")
    if result.git_pushed:
        print("  Git: committed and pushed to origin/HEAD")
    return 0


def _cmd_pptx_extract(args: argparse.Namespace) -> int:
    result = extract_pptx_assets(
        args.pptx,
        args.output_root / args.slug,
        attach_overlays=not args.no_overlays,
    )
    for warn in result.warnings:
        print(f"Warning: {warn}", file=sys.stderr)
    print(
        f"Extracted PPTX '{result.pptx_path.name}' ({result.slide_count} slides): "
        f"{result.notes_count} speaker note(s), {len(result.media_files)} media file(s), "
        f"{result.overlays_added} overlay(s) attached."
    )
    return 0


def _cmd_backends() -> int:
    for name, licence in list_backends().items():
        print(f"{name:12s} {licence}")
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    book_dir = args.book_dir.expanduser().resolve()
    manifest_path = book_dir / "manifest.json"
    search_path = book_dir / "search.json"
    schema_path = args.schema.expanduser().resolve()

    if not manifest_path.is_file():
        print(f"Error: missing manifest.json at {manifest_path}", file=sys.stderr)
        return 1
    if not search_path.is_file():
        print(f"Error: missing search.json at {search_path}", file=sys.stderr)
        return 1
    if not schema_path.is_file():
        print(f"Error: schema file not found at {schema_path}", file=sys.stderr)
        return 1

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    schema = json.loads(schema_path.read_text(encoding="utf-8"))

    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    errors = sorted(validator.iter_errors(manifest), key=lambda err: list(err.path))
    if errors:
        print(f"Manifest validation failed ({len(errors)} error(s)):", file=sys.stderr)
        for err in errors:
            location = ".".join(str(part) for part in err.path) or "<root>"
            print(f"  - {location}: {err.message}", file=sys.stderr)
        return 1

    page_count = int(manifest["page_count"])
    digits = int(manifest.get("page_file_digits", max(3, len(str(page_count)))))
    missing_assets: list[str] = []
    for page_num in range(1, page_count + 1):
        stem = f"{page_num:0{digits}d}"
        for rel in (f"pages/{stem}.webp", f"thumbs/{stem}.webp"):
            if not (book_dir / rel).is_file():
                missing_assets.append(rel)

    if manifest.get("original_pdf") and not (book_dir / manifest["original_pdf"]).is_file():
        missing_assets.append(str(manifest["original_pdf"]))

    if missing_assets:
        print(
            f"Asset validation failed ({len(missing_assets)} missing file(s)): "
            + ", ".join(missing_assets[:5]),
            file=sys.stderr,
        )
        return 1

    search_data = json.loads(search_path.read_text(encoding="utf-8"))
    if not isinstance(search_data, list) or len(search_data) != page_count:
        print(
            f"Error: search.json must contain {page_count} page entries.",
            file=sys.stderr,
        )
        return 1

    print(f"Valid flipbook: {book_dir} ({page_count} pages)")
    return 0


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint returning process exit code."""
    parser = _build_parser()
    args = parser.parse_args(argv)
    try:
        if args.command == "build":
            return _cmd_build(args)
        if args.command == "export-single":
            return _cmd_export_single(args)
        if args.command == "pwa":
            return _cmd_pwa(args)
        if args.command == "qr":
            return _cmd_qr(args)
        if args.command == "index":
            return _cmd_index(args)
        if args.command == "add-overlay":
            return _cmd_add_overlay(args)
        if args.command == "diff":
            return _cmd_diff(args)
        if args.command == "encrypt":
            return _cmd_encrypt(args)
        if args.command == "publish":
            return _cmd_publish(args)
        if args.command == "pptx-extract":
            return _cmd_pptx_extract(args)
        if args.command == "backends":
            return _cmd_backends()
        if args.command == "validate":
            return _cmd_validate(args)
        parser.error(f"Unknown command: {args.command}")
    except FlipbookError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nInterrupted. Progress is saved in .staging/ and can be resumed.", file=sys.stderr)
        return 130
    return 0
