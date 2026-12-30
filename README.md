# Flipbook

A free, self-hosted FlipHTML5-style flipbook system designed to store **1,000+ static flipbooks** on $0 free-tier hosting (one tiny viewer on Cloudflare Pages + all books in Cloudflare R2).

## Status

- **Phase 1: Converter MVP** — Complete (`flipbook build`, `flipbook validate`, `flipbook backends`)
- **Phase 2: Static Viewer** — Complete (`viewer/`, vanilla JS + StPageFlip + Tailwind CSS)
- **Phase 3: Office/Image inputs + Django Dashboard** — Planned
- **Phase 4: Publishing** — Planned (R2 upload script + `books/index.json` + Cloudflare Pages/domain notes)
- **Phase 5: PPTX Media** — Planned
- **Phase 6: Search/Links Polish, Analytics, Password-Protected Books** — Planned

## Setup

Requires Python 3.11+.

```powershell
# Using uv (recommended)
uv venv --python 3.12 .venv
.venv\Scripts\activate
uv pip install -r requirements.txt
uv pip install --no-deps -e .
```

Or with standard `pip`:

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
pip install --no-deps -e .
```

## Usage (Phase 1 Converter)

Build a flipbook from a PDF:

```powershell
flipbook build samples\sample.pdf --slug my-book --title "My Book"
```

Common options:

```powershell
# Use permissive pypdfium2 backend instead of default PyMuPDF
flipbook build input.pdf --slug my-book --backend pypdfium2

# Tune rendering scale / WebP quality / thumbnail width / soft KB ceiling
flipbook build input.pdf --scale 1.5 --quality 80 --thumb-width 200 --target-kb 200

# Omit original.pdf copy
flipbook build input.pdf --no-original

# Resume an interrupted staging build (stored under books/.staging/<slug>/)
flipbook build input.pdf --slug my-book --resume

# Fail instead of auto-suffixing (-2, -3) on slug collision
flipbook build input.pdf --slug my-book --fail-on-collision

# Set optional per-book branding in manifest.json
flipbook build input.pdf --bg-color "#0f172a" --accent-color "#3b82f6"

# List backends and validate an output folder against schemas/manifest.schema.json
flipbook backends
flipbook validate books\sample-book
```

You can also invoke it as a module: `python -m flipbook build ...`.

## Output Format

```
books/<slug>/
  manifest.json        # title, page_count, page_w, page_h, created, cover, toc[], links[], branding{}
  search.json          # [{page: 1, text: "..."}]
  pages/001.webp ...   # ~1.5x scale, WebP quality ~80
  thumbs/001.webp ...  # ~200 px wide WebP
  original.pdf         # optional (disable with --no-original)
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [schemas/manifest.schema.json](schemas/manifest.schema.json) for full contract details.

## Viewer (Phase 2)

The static viewer lives in `viewer/` and loads any book from `books/<slug>/manifest.json` using StPageFlip (`page-flip` MIT), vanilla JS ES modules, and pre-compiled Tailwind CSS (zero runtime CDN dependencies, works offline).

### Run locally

```powershell
python -m http.server 8765 --directory .
```

Then open:

```text
http://localhost:8765/viewer/?book=sample-book
```

You can override the books root (for R2 testing) via `?base=https://static.example.com/books&book=my-book` or edit `viewer/config.js`.

### Rebuild viewer CSS / vendor bundle (after editing `viewer/src/styles.css`)

```powershell
cd viewer
npm install
npm run build
```

### Features included

- Realistic StPageFlip page turns with **Softcover / Hardcover** toggle, **Smooth / Fast / Instant** flip speed, and synthesized Web Audio flip sound (off by default on mobile)
- Click, swipe, corner peel, optional **mouse-wheel page flip** mode, **LTR / RTL** reading direction, and **Auto / Spread / Single** layout override
- **Customize drawer** with **20 real-world photorealistic scene backgrounds** (`viewer/backgrounds/*.webp`, 0.55 MiB total — Walnut Desk, Classic Library, Scandi Studio, Concrete Gallery, Glass Boardroom, Carrara Marble, Dark Slate, Garden Patio, Architect Desk, Venetian Plaster, Japanese Shoji, Design Loft, plus 8 mood/lighting editions) + **`+ Upload` custom background photo**, 6 accent color swatches, publication info card, and persistent `localStorage` preferences
- **Bookmarks & notes** (per-book in `localStorage`) inside the tabbed **Contents | Bookmarks** drawer + ribbon toggle (`B`)
- **All Pages Grid overview** (`G`), collapsible thumbnail strip (`T`), instant offline search with highlighted snippets (`/` or `Ctrl+K`), and **Select / Copy Page Text** modal (`S`)
- Clickable PDF links overlay (`uri` & `goto`) with optional **Highlight clickable links** toggle, plus mixed page-size support
- **Distraction-free Zen mode** (`H`), **Minimal iframe Embed mode** (`?embed=1`), autoplay with speed selector (`2s/4s/6s/10s`) and loop toggle
- Share modal with direct `#page=N` deep link, WhatsApp/X/LinkedIn/Email chips, customizable `<iframe>` embed generator, native share, download original PDF, print stylesheet
- Windowed lazy loading (`current ± 3` pages) with blur-up thumbnail placeholders
- Smooth zoom & pan (wheel, pinch, double-tap/double-click, drag), fullscreen (`F`), keyboard shortcuts cheat sheet (`?`), ARIA live announcements, `prefers-reduced-motion`

## Hosting Guide & Free-Tier Limits

Planned deployment split (Phase 4):

- **Viewer (`viewer/`)**: Cloudflare Pages (`flipbook.<your-domain>`) — single small static site.
- **Books (`books/<slug>/`)**: Cloudflare R2 bucket behind a custom domain (`static.<your-domain>`).

| Service | Free-Tier Limit | Why It Matters Here |
| --- | --- | --- |
| Cloudflare Pages | 20,000 files / site, 25 MiB / file, 100 projects | Storing 1,000+ books directly in Pages breaks the file cap; keeping only `viewer/` stays far below it. |
| Cloudflare R2 | 10 GB storage, 1M Class A / 10M Class B ops/month, free egress | Ideal for static WebP flipbooks, manifests, and PDFs served via custom domain. |

## Optional Feature Matrix & Flags (`manifest.json` `schema_version: "1.1"`)

Every advanced feature is opt-in under `manifest.features` and lazy-loaded only when enabled. Books without a flag (such as `books/sample-book/`) keep exact legacy `1.0` behavior.

| Feature | Flag in `manifest.features` | CLI / Viewer Entry | Status |
| --- | --- | --- | --- |
| Single-file offline HTML | `single_file: true` | `flipbook export-single <slug> [--low-res]` | **Phase A ✅** |
| Installable offline PWA | `pwa: true` | `flipbook pwa <slug>` (or `--pwa`) + `viewer/src/js/modules/pwa.js` | **Phase A ✅** |
| Per-page QR codes | `qr: true`, `qr_base_url: "..."` | `flipbook qr <slug> --pages 1-10` + `viewer/src/js/modules/qr.js` | **Phase A ✅** |
| Read-aloud + highlighting | `read_aloud: true` | Web Speech API (`viewer/src/js/modules/read-aloud.js`, key `A`) | **Phase B ✅** |
| Dyslexia-friendly text view | `text_view: true` | Plain resizable reader view (`viewer/src/js/modules/text-view.js`, key `R`) | **Phase B ✅** |
| OCR for scanned PDFs | `ocr: true` | `flipbook build --ocr [--ocr-lang eng]` (Tesseract) | **Phase B ✅** |
| Zero-upload browser maker | — | `/make/` (PDF.js Web Worker + `fflate` ZIP + IndexedDB preview) | **Phase C ✅** |
| 3D library | — | `/library/` (three.js + 2D fallback + `flipbook index`) | **Phase D ✅** |
| Live data page overlays | `overlays: [...]` | `flipbook add-overlay` + `viewer/src/js/modules/overlays.js` (SVG Chart / Table / Globe) | **Phase E ✅** |
| Edition diff | `edition_diff: true` | `flipbook diff <old> <new>` + `edition-diff.js` (key `D`) | **Phase F ✅** |
| Presenter mode | `presenter_mode: true` | `presenter.js` (laser, draw, timer, notes; key `P`) | **Phase F ✅** |
| Reader notes & highlights | `reader_notes: true` | `reader-notes.js` (localStorage + JSON export/import; key `N`) | **Phase F ✅** |

### Phase A Usage Examples

```powershell
# Build demo book with Phase A feature flags
flipbook build samples\sample.pdf --slug demo-book --title "Flipbook Demo (Phase A)" `
  --enable-qr --enable-pwa --enable-single-file `
  --qr-base-url "https://flipbook.ramesh13.online/viewer/?book=demo-book"

# A1: Export one self-contained offline HTML file (works via double-click file://)
flipbook export-single demo-book --pwa
flipbook export-single demo-book --low-res --out exports\demo-book-compact.html

# A2: Export printable per-page QR codes (PNG + SVG)
flipbook qr demo-book --pages 1-6 --format both
```

## Dependency Licences

| Package | Version | Licence | Used For |
| --- | --- | --- | --- |
| `pymupdf` | `2.3` | **AGPL-3.0** (commercial available) | Default PDF rendering, text, TOC, links |
| `pypdfium2` | `5.16.0` | Apache-2.0 / BSD-3-Clause | Optional permissive PDF backend |
| `pillow` | `13.0.0` | HPND | WebP encoding, thumbnails, PWA icons |
| `tqdm` | `4.70.2` | MPL-2.0 / MIT | CLI progress bar |
| `jsonschema` | `4.26.0` | MIT | Manifest schema validation |
| `qrcode` | `8.3.1` | BSD-3-Clause | Phase A2 CLI PNG/SVG QR generation |
| `pytesseract` | `0.3.13` | Apache-2.0 | Phase B3 opt-in OCR wrapper (requires local Tesseract binary) |
| `cryptography` | `51.0.1` | Apache-2.0 / BSD-3-Clause | Phase 2 AES-256-GCM book encryption |
| `img2pdf` | `0.6.3` | **LGPL-3.0** | Phase 4 lossless image-set → PDF conversion |
| `python-pptx` | `1.0.2` | MIT | Phase 4 PPTX speaker notes & embedded GIF/media extractor |
| `django` | `6.1.4` | BSD-3-Clause | Phase 4 local SQLite dashboard (no Redis) |
| `page-flip` (npm) | `2.0.7` | MIT | Realistic page flip engine |
| `tailwindcss` (npm) | `4.1.11` | MIT | Compiled static CSS |
| `qrcode-generator` (npm) | `2.0.4` | MIT | Phase A2 lazy client-side SVG/PNG QR codes |
| `pdfjs-dist` (npm) | `4.10.38` | Apache-2.0 | Phase C `/make/` in-browser PDF rendering & extraction |
| `fflate` (npm) | `0.8.4` | MIT | Phase C `/make/` in-browser ZIP export |
| `three` (npm) | `0.188.0` | MIT | Phase D `/library/` 3D bookshelf room |
| `pdfjs-dist` (npm) | `6.5.438` | Apache-2.0 | Phase C client-side PDF rendering, text/TOC/links |
| `fflate` (npm) | `0.8.4` | MIT | Phase C zero-upload ZIP packaging |

## Zero-Upload Browser Maker (`/make/`)

Drop a PDF or image set at `http://localhost:8765/make/` to convert it 100% locally in your browser (PDF.js Web Worker + WebP canvas + `fflate` ZIP). Nothing is uploaded, and you can open the finished book straight from memory (`../viewer/?preview=local`) or download `<slug>.zip` matching the exact `books/<slug>/` folder layout.

*(Note: Office formats like DOCX/PPTX/XLSX require LibreOffice headless locally and show a clear notice pointing to the Python CLI.)*

## PDF Backend Licence Notes

| Backend | Package | Licence | Capabilities |
| --- | --- | --- | --- |
| `pymupdf` (default) | PyMuPDF | AGPL-3.0 (commercial licence available) | Full rendering, text extraction, outline/TOC, URI & internal goto link rectangles. Great for personal use. |
| `pypdfium2` | pypdfium2 + PDFium | Apache-2.0 / BSD-3-Clause | Permissive alternative suitable for closed-source/commercial SaaS distribution. Rendering, text extraction, and TOC supported; link-rectangle extraction is intentionally minimal in Phase 1. |

## Phase 3 Expansion (Overlay Editor, One-Click Publish, Branded Mini-Shelves)

- **Visual Drag-and-Drop Overlay Editor (`/editor/`)**: open `https://flipbook.ramesh13.online/editor/?book=demo-book` (or local `http://localhost:8765/editor/`). Draw, drag, and resize normalized `[x, y, w, h]` overlays (`hotspot`, `video`, `gif`, `audio`, `link-card`, `slideshow`, `chart`, `table`, `globe`), tweak config fields live, and download an updated `manifest.json` (or copy the `flipbook add-overlay` CLI command). Supports loading any local `manifest.json` + page image.
- **One-Click Publish CLI (`flipbook publish`)**:
  ```powershell
  flipbook publish input.pdf --slug q4-report --title "Q4 Report" --category Reports `
    --enable-all --qr --single-file --low-res --git-push
  ```
  Supports `--encrypt-password`, `--encrypt-hint`, `--unlisted`, `--base-url`, and `--git-push` (stages with `git add -f`, commits, and pushes to `origin/HEAD` for Cloudflare auto-deploy). Always prints the ready-to-share URL and `<iframe>` embed snippet.
- **Branded Mini-Shelf URLs (`/library/`)**: share curated client shelves with zero extra deploys:
  - `?category=Guides` — pre-selects a category and updates the heading
  - `?client=Acme&accent=%2310b981&books=demo-book,sample-book` — custom heading, accent color, filtered book list, hides local browser books and `1,000 Demo`

## Phase 4 (Image Sets, Optional Office, PPTX Notes/Media, Django Dashboard)

> Note: `ffmpeg` is intentionally omitted (large binary); embedded PPTX videos are copied as-is with a 20 MiB warning. LibreOffice (`soffice`) is optional — if absent, Office files raise a clear message pointing to PDF export.

- **Image-set input (`img2pdf`)**: pass a folder of PNG/JPG/WebP images directly to `flipbook build`:
  ```powershell
  flipbook build path\to\images\ --slug photo-book --title "Photo Book"
  ```
- **PPTX notes & media extractor (`python-pptx`)**: extracts slide speaker notes into `books/<slug>/data/speaker-notes.json` (enabling Presenter Mode) and copies embedded GIF/video/audio media to `books/<slug>/media/` with normalized overlay boxes:
  ```powershell
  flipbook pptx-extract deck.pptx my-deck
  ```
- **Local Django Dashboard (`dashboard/`)** — SQLite + background threads (no Redis):
  ```powershell
  python dashboard\manage.py migrate
  python dashboard\manage.py runserver
  ```
  Open `http://127.0.0.1:8000/` to upload PDFs/images, track `processing` / `ready` / `failed` status, copy share/`<iframe>` links, and delete books safely.

## Testing & Linting

```powershell
pytest
ruff check .
```

## Sample Book

A generated sample PDF lives at `samples/sample.pdf` (created via `scripts/create_sample_pdf.py`), and its built flipbook output lives at `books/sample-book/`.
