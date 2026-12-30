# Flipbook — Architecture & Phase Plan

## Overview

A free, $0-hosted, self-hosted FlipHTML5-style flipbook platform designed to hold **1,000+ flipbooks** over its lifetime without hitting Cloudflare Pages free-tier limits.

```
[Local Machine]
  Input (PDF / DOCX / PPTX / XLSX / Images)
        │
        ▼
  converter/ (Python CLI: `flipbook build ...`)
        │   ├── PdfBackend (PyMuPDF default | pypdfium2 alternative)
        │   ├── Atomic staging + resume checkpoints
        │   └── Output: books/<slug>/
        ▼
  publisher/ (Phase 4: R2 uploader + books/index.json)
        │
        ▼
[Cloudflare R2 — custom domain e.g. static.ramesh13.online]
  books/index.json
  books/<slug>/manifest.json
  books/<slug>/search.json
  books/<slug>/pages/001.webp ...
  books/<slug>/thumbs/001.webp ...
  books/<slug>/original.pdf (optional)
        ▲
        │  fetch()
[Cloudflare Pages — single small static site e.g. flipbook.ramesh13.online]
  viewer/ (Vanilla JS + StPageFlip + Tailwind CSS)
```

## Why This Split?

| Constraint | Cloudflare Pages Free | Cloudflare R2 Free |
| --- | --- | --- |
| File count | 20,000 files / site | Unlimited objects |
| Storage | Limited per deploy | 10 GB free |
| Egress | Free | Free (with custom domain) |
| Max file size | 25 MiB | 5 TiB |
| Projects | 100 | Unlimited buckets |

Putting **one small viewer** on Pages and **all book assets** in R2 ensures 1,000+ books never approach Pages' 20,000-file limit.

## Book Output Format

```
books/<slug>/
  manifest.json        # title, page_count, page_w, page_h, created, cover, toc[], links[], branding{}
  search.json          # [{page: 1, text: "..."}]
  pages/001.webp ...   # ~1.5x scale, WebP quality ~80 (target ~100-200 KB)
  thumbs/001.webp ...  # ~200 px wide WebP
  original.pdf         # optional, for the download button
```

- Zero-padded numbering: 3 digits (`001.webp`) up to 999 pages; widens automatically for 1,000+ pages.
- `links[].rect` uses normalized `[x0, y0, x1, y1]` coordinates (`0.0–1.0`) relative to the page box, keeping clickable overlays accurate across viewport sizes, DPRs, and mixed-size PDFs.
- When pages have differing dimensions, `manifest.json` sets `has_mixed_sizes: true` and populates `page_sizes`. Uniform PDFs omit `page_sizes` to stay compact.

## Converter Architecture (Phase 1)

```
flipbook/
  __init__.py          # package version
  __main__.py          # `python -m flipbook`
  cli.py               # argparse CLI (`flipbook build ...`)
  models.py            # dataclasses (BuildConfig, TocEntry, LinkAnnotation, BookManifest, ...)
  exceptions.py        # clear domain errors (EncryptedPdfError, CollisionError, ...)
  slug.py              # Unicode-safe, collision-avoiding slug generator
  validation.py        # extension, size, path-traversal, and slug sanitization
  pipeline.py          # staging, resume checkpoints, WebP encoding, atomic promotion
  backends/
    base.py            # PdfBackend & PdfDocument protocols
    factory.py         # backend lookup ("pymupdf" | "pypdfium2")
    pymupdf_backend.py # PyMuPDF (AGPL-3.0) default backend
    pypdfium2_backend.py # pypdfium2 (Apache-2.0 / BSD-3-Clause) alternative backend
```

### Atomic Build & Resume Protocol

1. Resolve a collision-free slug (or validate `--resume` against an existing `.staging/<slug>/`).
2. Create/open `<output_root>/.staging/<slug>/` with `pages/` and `thumbs/`.
3. Record build fingerprint (`source_sha256`, `source_size`, `page_count`, `scale`, `quality`, `thumb_width`, `backend`) in `.build_state.json`.
4. Resume rejects mismatched source files or incompatible build options to avoid corrupting partial output.
5. For each unfinished page:
   - Render RGB image via `PdfBackend`
   - Encode full WebP (optional adaptive quality step-down if `--target-kb` is exceeded)
   - Encode thumbnail WebP (`~200 px` wide)
   - Write each file via `*.tmp` + `os.replace()`
   - Extract text & links and checkpoint `.build_state.json`
6. Write `search.json`, `manifest.json`, and optional `original.pdf` inside staging.
7. Validate `manifest.json` structure internally, then atomically promote staging to `<output_root>/<slug>/`.
8. If `<output_root>/<slug>/` unexpectedly appeared before promotion, abort without overwriting.

## Licence Comparison (PDF Backends)

| Backend | Library | Licence | Notes |
| --- | --- | --- | --- |
| `pymupdf` (default) | PyMuPDF (`fitz`) | AGPL-3.0 (commercial licence available) | Fastest rendering, full link & TOC extraction, great text accuracy. Fine for personal use. |
| `pypdfium2` | pypdfium2 + PDFium | Apache-2.0 / BSD-3-Clause | Permissive alternative for closed-source/commercial SaaS redistribution. Renders pages, extracts text & TOC; link-rectangle extraction is best-effort/minimal in Phase 1. |

## Manifest Schema Evolution

| Version | Changes | Backward Compatibility |
| --- | --- | --- |
| `1.0` | Initial converter contract (`title`, `page_count`, `page_w`, `page_h`, `created`, `cover`, `toc`, `links`, `branding`, optional `page_sizes`). | Still accepted by `schemas/manifest.schema.json` and viewer. |
| `1.1` | Added optional `features` object (`single_file`, `pwa`, `qr`, `qr_base_url`, `read_aloud`, `text_view`, `ocr`, `overlays`, `edition_diff`, `reader_notes`). | Fully optional — books without a flag keep exact `1.0` behavior. |

## Optional Feature Modules (Phase A Implemented)

- **A1 Single-File Offline Export** (`flipbook/export_single.py`, CLI `flipbook export-single <slug>`): bundles CSS, StPageFlip, viewer JS (classic IIFE for `file://` compatibility), `manifest.json`, `search.json`, optional overlay JSON, and base64 WebP pages into ONE HTML file with zero network requests. Warns above 50 MiB; `--low-res` downscales & recompresses.
- **A1 Optional PWA Mode** (`flipbook/pwa.py`, CLI `flipbook pwa <slug>` or `--pwa`, viewer lazy module `viewer/src/js/modules/pwa.js`): writes `manifest.webmanifest`, PNG icons, and versioned cache-first `sw.js`. Activated only when `manifest.features.pwa === true`.
- **A2 Per-Page QR Codes** (`flipbook/qr.py`, CLI `flipbook qr <slug> --pages 1-10`, viewer lazy module `viewer/src/js/modules/qr.js` using MIT `qrcode-generator`): exports printable PNG/SVG QR codes and renders an interactive per-page QR card inside the Share modal only when `manifest.features.qr === true`.

## Optional Feature Modules (Phase B Implemented)

- **B1 Read-Aloud** (`viewer/src/js/modules/read-aloud.js`, flag `read_aloud: true`): uses Web Speech API over `search.json` with play/pause, speed, voice picker, and auto-turn. Highlights spoken words via `boundary` events and degrades gracefully to sentence-level or page-level highlighting.
- **B2 Accessible Text View** (`viewer/src/js/modules/text-view.js`, flag `text_view: true`): screen-reader semantic plain reading view with resizable font, line spacing, high-contrast/sepia themes, dyslexia-friendly spacing toggle, and `OCR extracted` badge.
- **B3 Optional OCR** (`flipbook/ocr.py`, CLI `--ocr [--ocr-lang eng]`, flag `ocr: true`): runs Tesseract (`pytesseract`, Apache-2.0) on pages with fewer than 10 non-whitespace characters and records `"source": "ocr"` in `search.json`.

## Optional Feature Modules (Phase C Implemented)

- **Zero-Upload Browser Maker (`make/`)**: static page using locally bundled **PDF.js** (`pdfjs-dist`, Apache-2.0, Web Worker) and **fflate** (MIT). Renders one page at a time (releasing canvas & `page.cleanup()` between pages), encodes WebP pages + 200 px thumbs, extracts text/outline/links, outputs a standard `schema_version: "1.1"` ZIP (`backend: "pdfjs"`), and hands off to `/viewer/?preview=local` via `IndexedDB` with zero network requests. Office formats display an explicit pointer to the local Python CLI.

- **Zero-upload maker (`make/`)**: PDF.js (`pdfjs-dist`, Apache-2.0) + `fflate` (MIT) produce standard `1.1` ZIPs or IndexedDB previews (`?preview=local`).

## Optional Feature Modules (Phase D Implemented)

- **3D Library (`library/`)**: bundled Three.js (`0.188.0`, MIT) + `OrbitControls` reading `books/index.json` (generated by `flipbook index` / `flipbook/index_gen.py`).
- Active wing shows up to 40 textured books (4 shelves × 10) with `thumbs/001.webp` cover textures and canvas-rendered spine titles. Remaining books (1,000+) render via a single `THREE.InstancedMesh` draw call in background stacks.
- Automatic **2D grid fallback** (`library/src/js/grid2d.js`) when WebGL is unavailable, `prefers-reduced-motion: reduce` is set, or toggled manually.

## Optional Feature Modules (Phase E Implemented)

- **Live Data Pages** (`viewer/src/js/modules/overlays.js`, `flipbook/overlays.py`, CLI `flipbook add-overlay`): attaches optional `features.overlays[]` (`chart` | `table` | `globe`) with normalized `[x, y, w, h]` bboxes.
- Zero external CDNs: custom SVG charts (`bar`, `line`, `donut`), semantic HTML tables, and an interactive drag-to-rotate orthographic SVG globe (respecting `prefers-reduced-motion`).
- Data lives under `books/<slug>/data/*.json` and is fetched with cache-busting `?v=<timestamp>` (`cache: "no-store"`) so updating JSON refreshes live with zero rebuild. Errors gracefully leave the static page beneath intact.
- Single-file HTML exports inline referenced `data/*.json` + `overlays.js` for full offline use.

## Optional Feature Modules (Phase F Implemented)

- **F1 Edition Diff** (`flipbook/diff.py`, CLI `flipbook diff <old> <new>`, viewer lazy module `viewer/src/js/modules/edition-diff.js`, flag `edition_diff: true`): compares page images (Pillow + NumPy mean RGB delta) and text (`difflib`), emits `diff.json`, and displays a "What Changed" drawer (`D`).
- **F2 Presenter Mode** (`viewer/src/js/modules/presenter.js`, flag `presenter_mode: true`, key `P`): laser pointer, freehand drawing canvas, elapsed timer, and local speaker notes (PPTX note import planned with PPTX phase).
- **F3 Reader Notes & Highlights** (`viewer/src/js/modules/reader-notes.js`, flag `reader_notes: true`, key `N`): color-tagged per-page notes stored in `localStorage` with JSON export/import.

## Expansion Phase 3 Implemented

- **Visual Overlay Editor (`editor/`)**: static drag-and-drop canvas editor (`editor/index.html`, `editor/src/styles.css`, `editor/src/js/editor.js`, compiled Tailwind CSS in `editor/dist/styles.css`). Zero runtime CDNs or dependencies. Outputs schema `1.1` `manifest.json` or `flipbook add-overlay` CLI commands.
- **One-Click Publish (`flipbook/publish.py`, CLI `flipbook publish`)**: orchestrates `build_book` → optional `export_page_qrs` → optional `export_single_file` → optional `encrypt_book_bundle` → `build_books_index` (unless `--unlisted`) → optional `git add -f / commit / push` (only when `--git-push` is explicitly supplied).
- **Branded Mini-Shelf URLs (`library/src/js/library.js`)**: supports `?client=`, `?title=`, `?category=`, `?accent=` (validated hex), and `?books=slug1,slug2` so a single `/library/` deployment serves unlimited branded client shelves.

## Expansion Phase 4 Implemented

- **Image & Optional Office Inputs (`flipbook/inputs.py`)**: `img2pdf` (`0.6.3`, LGPL-3.0) converts PNG/JPG/WebP/RGBA image folders into PDFs before running `build_book`. `convert_office_to_pdf()` runs headless LibreOffice (`soffice`) only when installed; otherwise raises an actionable error.
- **PPTX Extractor (`flipbook/pptx_extract.py`, CLI `flipbook pptx-extract`)**: uses `python-pptx` (`1.0.2`, MIT) to emit `data/speaker-notes.json` (auto-enabling `presenter_mode`) and copy embedded GIF/video/audio shapes to `media/` with normalized overlay bboxes (`ffmpeg` omitted by design).
- **Local Django Dashboard (`dashboard/`)**: Django `6.1.4` + SQLite + daemon `threading.Thread` background conversion (no Redis), single-user by default with `BookJob` ready for future auth/accounts. Safe deletions enforced via `ensure_within_directory()`.

## Future Phases (Boundaries)

- **Phase 2 (`viewer/`)**: Static StPageFlip + Tailwind viewer reading `manifest.json`.
- **Phase 3 (`dashboard/` + Office/image converters)**: Django + SQLite dashboard, LibreOffice headless & `img2pdf` inputs.
- **Phase 4 (`publisher/`)**: R2 upload (`boto3`/`rclone`), `books/index.json`, Cloudflare Pages & custom-domain docs.
- **Phase 5**: `python-pptx` embedded video/GIF extraction + `ffmpeg` compression.
- **Phase 6**: Enhanced search/links, lightweight analytics model, password-protected books.
