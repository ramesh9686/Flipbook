/**
 * Optional Module (Phase 2): Generate a crisp 1080x1080 shareable Quote Card PNG
 * directly on <canvas> with zero external dependencies.
 */
function wrapText(ctx, text, maxWidth) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= 10) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < 11) lines.push(line);
  return lines;
}

export function downloadQuoteCardPng({ quote, title, pageNum, accent = "#3b82f6", slug = "book" }) {
  const clean = String(quote || "").trim().slice(0, 320);
  if (!clean) return false;

  const size = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Editorial dark studio gradient background
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, "#0b0f19");
  grad.addColorStop(0.55, "#151d30");
  grad.addColorStop(1, "#090c14");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Soft accent radial glow
  const glow = ctx.createRadialGradient(size * 0.8, size * 0.18, 40, size * 0.8, size * 0.18, 520);
  glow.addColorStop(0, `${accent}44`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Subtle card frame
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 72, size - 144, size - 144);

  // Top accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(112, 130, 88, 8);

  // Quote mark
  ctx.fillStyle = accent;
  ctx.font = "700 120px Georgia, serif";
  ctx.fillText("“", 104, 290);

  // Quote body
  ctx.fillStyle = "#f8fafc";
  ctx.font = "500 44px system-ui, -apple-system, 'Segoe UI', sans-serif";
  const lines = wrapText(ctx, clean, size - 224);
  let y = 340;
  for (const line of lines) {
    ctx.fillText(line, 112, y);
    y += 62;
  }

  // Footer meta
  ctx.fillStyle = "rgba(226,232,240,0.72)";
  ctx.font = "600 28px system-ui, -apple-system, sans-serif";
  ctx.fillText(String(title || "Flipbook").slice(0, 42), 112, size - 150);

  ctx.fillStyle = accent;
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(`PAGE ${pageNum}`, 112, size - 110);

  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `${slug}-page-${pageNum}-quote.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}
