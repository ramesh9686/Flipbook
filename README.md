# Flipbook

A free, self-hosted FlipHTML5-style flipbook system designed to store **1,000+ static flipbooks** on $0 free-tier hosting (one tiny viewer on Cloudflare Pages + all books in Cloudflare R2).

## Status

- **Phase 1: Converter MVP** — Complete (`flipbook build`, `flipbook validate`, `flipbook backends`)
- **Phase 2: Static Viewer** — Planned (`viewer/`, vanilla JS + StPageFlip + Tailwind)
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

## Hosting Guide & Free-Tier Limits

Planned deployment split (Phase 4):

- **Viewer (`viewer/`)**: Cloudflare Pages (`flipbook.<your-domain>`) — single small static site.
- **Books (`books/<slug>/`)**: Cloudflare R2 bucket behind a custom domain (`static.<your-domain>`).

| Service | Free-Tier Limit | Why It Matters Here |
| --- | --- | --- |
| Cloudflare Pages | 20,000 files / site, 25 MiB / file, 100 projects | Storing 1,000+ books directly in Pages breaks the file cap; keeping only `viewer/` stays far below it. |
| Cloudflare R2 | 10 GB storage, 1M Class A / 10M Class B ops/month, free egress | Ideal for static WebP flipbooks, manifests, and PDFs served via custom domain. |

## PDF Backend Licence Notes

| Backend | Package | Licence | Capabilities |
| --- | --- | --- | --- |
| `pymupdf` (default) | PyMuPDF | AGPL-3.0 (commercial licence available) | Full rendering, text extraction, outline/TOC, URI & internal goto link rectangles. Great for personal use. |
| `pypdfium2` | pypdfium2 + PDFium | Apache-2.0 / BSD-3-Clause | Permissive alternative suitable for closed-source/commercial SaaS distribution. Rendering, text extraction, and TOC supported; link-rectangle extraction is intentionally minimal in Phase 1. |

## Testing & Linting

```powershell
pytest
ruff check .
```

## Sample Book

A generated sample PDF lives at `samples/sample.pdf` (created via `scripts/create_sample_pdf.py`), and its built flipbook output lives at `books/sample-book/`.
