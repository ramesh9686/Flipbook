"""Generate tiny offline demo media assets (animated GIF + WAV audio) for demo-book."""

from __future__ import annotations

import math
import struct
import wave
from pathlib import Path

from PIL import Image, ImageDraw


def make_demo_gif(out_path: Path) -> Path:
    """Create a smooth looping 16-frame animated gradient/wave GIF via Pillow."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    w, h = 360, 180
    frames: list[Image.Image] = []
    bar_count = 14
    bar_w = 14
    gap = 8
    start_x = (w - (bar_count * bar_w + (bar_count - 1) * gap)) // 2

    for f in range(16):
        phase = (f / 16.0) * math.tau
        img = Image.new("RGB", (w, h), (15, 23, 42))
        draw = ImageDraw.Draw(img)
        draw.rectangle([0, 0, w, 6], fill=(59, 130, 246))
        for i in range(bar_count):
            amp = 0.5 + 0.45 * math.sin(phase + i * 0.55)
            bar_h = int(18 + amp * 88)
            x0 = start_x + i * (bar_w + gap)
            y1 = h - 38
            y0 = y1 - bar_h
            color = (
                int(59 + amp * 60),
                int(130 + amp * 90),
                int(246 - amp * 35),
            )
            draw.rounded_rectangle([x0, y0, x0 + bar_w, y1], radius=5, fill=color)
        draw.text((start_x, h - 24), "Offline Animated GIF Overlay", fill=(203, 213, 225))
        frames.append(img)

    frames[0].save(
        out_path,
        save_all=True,
        append_images=frames[1:],
        duration=80,
        loop=0,
        optimize=True,
    )
    return out_path


def make_demo_wav(out_path: Path) -> Path:
    """Create a gentle 1.8s harmonic chord WAV audio clip using Python stdlib."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sample_rate = 22050
    duration = 1.8
    total = int(sample_rate * duration)
    freqs = (261.63, 329.63, 392.00, 523.25)  # C major chord

    with wave.open(str(out_path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        samples = bytearray()
        for i in range(total):
            t = i / sample_rate
            env = min(1.0, t / 0.08) * math.exp(-t * 1.8)
            val = sum(math.sin(math.tau * f * t) for f in freqs) / len(freqs)
            pcm = int(max(-1.0, min(1.0, val * env * 0.5)) * 32767)
            samples.extend(struct.pack("<h", pcm))
        wav.writeframes(bytes(samples))
    return out_path


def main() -> int:
    media_dir = Path("books/demo-book/media")
    gif = make_demo_gif(media_dir / "demo-anim.gif")
    wav = make_demo_wav(media_dir / "demo-chime.wav")
    print(f"Created {gif} ({gif.stat().st_size} bytes)")
    print(f"Created {wav} ({wav.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
