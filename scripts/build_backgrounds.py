"""Build 20 optimized 1280x720 WebP real-world flipbook backgrounds + swatch thumbnails."""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps


def _load_src(src_dir: Path, prefix: str) -> Image.Image:
    matches = sorted(src_dir.glob(f"{prefix}_*.jpg"))
    if not matches:
        raise FileNotFoundError(f"Missing generated image matching {prefix}_*.jpg in {src_dir}")
    with Image.open(matches[0]) as raw:
        return ImageOps.fit(raw.convert("RGB"), (1280, 720), method=Image.Resampling.LANCZOS)


def _tint(
    img: Image.Image,
    rgb: tuple[int, int, int],
    *,
    strength: float = 0.35,
    brightness: float = 1.0,
    contrast: float = 1.0,
    saturation: float = 1.0,
) -> Image.Image:
    base = ImageEnhance.Color(img).enhance(saturation)
    base = ImageEnhance.Contrast(base).enhance(contrast)
    base = ImageEnhance.Brightness(base).enhance(brightness)
    overlay = Image.new("RGB", base.size, rgb)
    return Image.blend(base, overlay, strength)


def _save_scene(out_dir: Path, thumb_dir: Path, slug: str, img: Image.Image) -> None:
    out_path = out_dir / f"{slug}.webp"
    thumb_path = thumb_dir / f"{slug}.webp"
    img.save(out_path, format="WEBP", quality=76, method=4)
    thumb = ImageOps.fit(img, (220, 124), method=Image.Resampling.LANCZOS)
    thumb.save(thumb_path, format="WEBP", quality=72, method=4)
    full_kb = out_path.stat().st_size // 1024
    thumb_kb = thumb_path.stat().st_size // 1024
    print(f"{slug:22s} full={full_kb:3d} KB  thumb={thumb_kb:2d} KB")


def main() -> int:
    src_dir = (
        Path(sys.argv[1])
        if len(sys.argv) > 1
        else Path(r"C:\Users\Lenovo\.gemini\antigravity\brain\2ffb163b-c836-452a-ad14-62a249219976")
    )
    out_dir = Path(r"E:\Flipbook\viewer\backgrounds")
    thumb_dir = out_dir / "thumbs"
    out_dir.mkdir(parents=True, exist_ok=True)
    thumb_dir.mkdir(parents=True, exist_ok=True)

    originals = [
        ("walnut-desk", "src_01_walnut_desk"),
        ("scandi-studio", "src_02_scandi_studio"),
        ("library-bokeh", "src_03_library_bokeh"),
        ("marble-gallery", "src_05_marble_gallery"),
        ("dark-slate", "src_06_dark_slate"),
        ("concrete-gallery", "src_07_concrete_gallery"),
        ("boardroom", "src_08_boardroom"),
        ("garden-patio", "src_10_garden_patio"),
        ("architect-desk", "src_11_architect_desk"),
        ("beige-plaster", "src_12_beige_plaster"),
        ("shoji-room", "src_18_shoji_room"),
        ("design-loft", "src_19_design_loft"),
    ]
    loaded: dict[str, Image.Image] = {}
    for slug, prefix in originals:
        im = _load_src(src_dir, prefix)
        loaded[slug] = im
        _save_scene(out_dir, thumb_dir, slug, im)

    # 8 distinct photographic lighting / mood editions derived from the originals
    variants = [
        (
            "midnight-boardroom",
            _tint(loaded["boardroom"], (10, 24, 58), strength=0.45, brightness=0.52, contrast=1.18, saturation=1.15),
        ),
        (
            "evening-library",
            _tint(loaded["library-bokeh"], (42, 20, 8), strength=0.35, brightness=0.62, contrast=1.16, saturation=1.2),
        ),
        (
            "espresso-walnut",
            _tint(loaded["walnut-desk"], (24, 12, 6), strength=0.38, brightness=0.68, contrast=1.22, saturation=0.9),
        ),
        (
            "emerald-stone",
            _tint(loaded["dark-slate"], (6, 48, 38), strength=0.42, brightness=0.92, contrast=1.15, saturation=1.1),
        ),
        (
            "golden-concrete",
            _tint(loaded["concrete-gallery"], (235, 165, 92), strength=0.22, brightness=0.96, contrast=1.08, saturation=1.25),
        ),
        (
            "warm-oak",
            _tint(loaded["scandi-studio"], (232, 198, 152), strength=0.18, brightness=0.95, contrast=1.05, saturation=1.12),
        ),
        (
            "monochrome-loft",
            ImageEnhance.Contrast(ImageOps.grayscale(loaded["design-loft"]).convert("RGB")).enhance(1.18),
        ),
        (
            "terracotta-wall",
            _tint(loaded["beige-plaster"], (188, 102, 76), strength=0.34, brightness=0.84, contrast=1.08, saturation=1.15),
        ),
    ]
    for slug, im in variants:
        _save_scene(out_dir, thumb_dir, slug, im)

    total_bytes = sum(p.stat().st_size for p in out_dir.rglob("*.webp"))
    print(f"TOTAL 20 real-world scenes + thumbs: {total_bytes / 1024 / 1024:.2f} MiB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

