"""A1 (optional): Generate installable PWA manifest and offline Service Worker."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from flipbook.exceptions import ValidationError
from flipbook.pipeline import atomic_write_bytes, atomic_write_json


@dataclass(frozen=True, slots=True)
class PwaExportResult:
    """Summary returned after generating PWA offline assets."""

    slug: str
    out_dir: Path
    files: list[Path]
    cache_name: str


def _make_square_icon(src_image: Path, size: int, bg_hex: str) -> bytes:
    """Center a book cover thumbnail inside a crisp square PWA icon."""
    import io

    with Image.open(src_image) as raw:
        rgb = raw.convert("RGB")
        canvas = Image.new("RGB", (size, size), bg_hex)
        rgb.thumbnail((int(size * 0.84), int(size * 0.84)), Image.Resampling.LANCZOS)
        offset_x = (size - rgb.width) // 2
        offset_y = (size - rgb.height) // 2
        canvas.paste(rgb, (offset_x, offset_y))
        buf = io.BytesIO()
        canvas.save(buf, format="PNG", optimize=True)
        return buf.getvalue()


def generate_pwa_assets(
    book_dir: Path,
    *,
    out_dir: Path | None = None,
    start_url: str | None = None,
    extra_urls: list[str] | None = None,
) -> PwaExportResult:
    """Generate `manifest.webmanifest`, PNG icons, and cache-first `sw.js` for a book."""
    resolved_book = book_dir.expanduser().resolve()
    manifest_path = resolved_book / "manifest.json"
    if not manifest_path.is_file():
        raise ValidationError(f"Book manifest not found at {manifest_path}.")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    slug = str(manifest["slug"])
    title = str(manifest["title"])
    branding = manifest.get("branding") or {}
    theme_color = str(branding.get("accent_color") or "#3b82f6")
    bg_color = str(branding.get("bg_color") or "#0b0f19")

    cover_rel = str(manifest.get("cover_thumb") or manifest.get("cover"))
    cover_path = resolved_book / cover_rel
    if not cover_path.is_file():
        raise ValidationError(f"Cover image not found at {cover_path}.")

    target_dir = (out_dir or resolved_book).expanduser().resolve()
    target_dir.mkdir(parents=True, exist_ok=True)
    icons_dir = target_dir / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)

    icon_192 = icons_dir / "icon-192.png"
    icon_512 = icons_dir / "icon-512.png"
    atomic_write_bytes(icon_192, _make_square_icon(cover_path, 192, bg_color))
    atomic_write_bytes(icon_512, _make_square_icon(cover_path, 512, bg_color))

    app_manifest = {
        "name": title,
        "short_name": title[:24],
        "description": f"Offline-capable flipbook: {title}",
        "start_url": start_url or f"./?book={slug}",
        "display": "standalone",
        "background_color": bg_color,
        "theme_color": theme_color,
        "icons": [
            {"src": "./icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "./icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
        ],
    }
    webmanifest_path = target_dir / "manifest.webmanifest"
    atomic_write_json(webmanifest_path, app_manifest)

    # Build deterministic asset list & cache version hash
    page_count = int(manifest["page_count"])
    digits = int(manifest.get("page_file_digits", max(3, len(str(page_count)))))
    assets = [
        "./manifest.json",
        "./search.json",
        "./manifest.webmanifest",
        "./icons/icon-192.png",
        "./icons/icon-512.png",
    ]
    for p in range(1, page_count + 1):
        stem = f"{p:0{digits}d}"
        assets.append(f"./pages/{stem}.webp")
        assets.append(f"./thumbs/{stem}.webp")
    if extra_urls:
        assets.extend(extra_urls)

    version_hash = hashlib.sha256(
        json.dumps({"slug": slug, "created": manifest.get("created"), "assets": assets}).encode()
    ).hexdigest()[:10]
    cache_name = f"flipbook-{slug}-{version_hash}"

    assets_json = json.dumps(assets, indent=2)
    sw_source = f"""/* Auto-generated offline Service Worker for flipbook '{slug}' */
const CACHE_NAME = {json.dumps(cache_name)};
const PRECACHE_URLS = {assets_json};

self.addEventListener("install", (event) => {{
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
}});

self.addEventListener("activate", (event) => {{
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith({json.dumps(f"flipbook-{slug}-")}) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
}});

self.addEventListener("fetch", (event) => {{
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {{
      if (cached) return cached;
      return fetch(event.request).then((response) => {{
        if (!response || response.status !== 200 || response.type !== "basic") return response;
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      }});
    }})
  );
}});
"""
    sw_path = target_dir / "sw.js"
    atomic_write_bytes(sw_path, sw_source.encode("utf-8"))

    return PwaExportResult(
        slug=slug,
        out_dir=target_dir,
        files=[webmanifest_path, icon_192, icon_512, sw_path],
        cache_name=cache_name,
    )
