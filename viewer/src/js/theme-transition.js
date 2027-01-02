/**
 * PageFlux "Venom Symbiote" liquid dark <-> light theme transition.
 *
 * Pure Canvas 2D, zero dependencies, zero CDN calls, GPU-composited fixed overlay.
 * Radiates organic liquid ink tendrils from the exact clicked toggle button,
 * swaps the theme cleanly while the screen is engulfed, then melts open to reveal
 * the new theme. Respects `prefers-reduced-motion: reduce`.
 */

let isTransitioning = false;

function buildTendrils(count = 26) {
  const tendrils = [];
  for (let i = 0; i < count; i++) {
    const baseAngle = (i / count) * Math.PI * 2;
    tendrils.push({
      angle: baseAngle + (Math.random() - 0.5) * 0.14,
      reach: 0.92 + Math.random() * 0.58,
      width: 0.08 + Math.random() * 0.11,
      freq: 2.2 + Math.random() * 3.0,
      phase: Math.random() * Math.PI * 2,
      curl: (Math.random() - 0.5) * 0.34,
      droplet: Math.random() > 0.35,
      dropOffset: 1.06 + Math.random() * 0.24,
      dropRadius: 3 + Math.random() * 7,
    });
  }
  return tendrils;
}

function drawSymbioteShape(ctx, cx, cy, baseRadius, t, tendrils, mode) {
  const steps = 160;
  const wobbleAmp = mode === "engulf" ? 0.16 * (1 - t * 0.35) : 0.12;
  ctx.beginPath();
  for (let s = 0; s <= steps; s++) {
    const theta = (s / steps) * Math.PI * 2;
    let r = baseRadius;

    // Multi-harmonic liquid surface turbulence
    r += baseRadius * wobbleAmp * Math.sin(theta * 5 + t * 8.5);
    r += baseRadius * (wobbleAmp * 0.55) * Math.cos(theta * 9 - t * 11.2);
    r += baseRadius * (wobbleAmp * 0.32) * Math.sin(theta * 14 + t * 6.4);

    // Organic symbiote tendril spikes reaching outward unevenly
    for (let j = 0; j < tendrils.length; j++) {
      const td = tendrils[j];
      const angleShift = td.angle + td.curl * Math.sin(t * Math.PI);
      let d = theta - angleShift;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < td.width * 2.4) {
        const gauss = Math.exp(-(d * d) / (2 * td.width * td.width));
        const pulse = 0.72 + 0.28 * Math.sin(t * td.freq * Math.PI + td.phase);
        const reachBoost = mode === "engulf" ? td.reach * 0.52 * pulse : td.reach * 0.26;
        r += baseRadius * reachBoost * gauss;
      }
    }

    const x = cx + Math.cos(theta) * r;
    const y = cy + Math.sin(theta) * r;
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function easeOutCubic(x) {
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuart(x) {
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

/**
 * Animate the theme switch with a Venom-style liquid ink wave from `originEl`.
 * @param {string} nextTheme - "dark" | "light"
 * @param {HTMLElement | null} originEl - clicked toggle button
 * @param {(theme: string) => void} applyTheme - applies dataset.theme & persistence
 */
export function runVenomThemeTransition(nextTheme, originEl, applyTheme) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduced || isTransitioning) {
    applyTheme(nextTheme);
    return;
  }

  isTransitioning = true;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let cx = vw - 36;
  let cy = 36;
  if (originEl?.getBoundingClientRect) {
    const rect = originEl.getBoundingClientRect();
    cx = rect.left + rect.width / 2;
    cy = rect.top + rect.height / 2;
  }
  const maxR = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) * 1.18;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText =
    "position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;pointer-events:none;display:block;";
  canvas.width = Math.ceil(vw * dpr);
  canvas.height = Math.ceil(vh * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    isTransitioning = false;
    applyTheme(nextTheme);
    return;
  }
  ctx.scale(dpr, dpr);
  document.body.appendChild(canvas);

  const tendrils = buildTendrils(26);
  const toDark = nextTheme === "dark";

  // Palette: pitch-black glossy symbiote w/ cyan-violet rim (dark)
  // vs luminous pearl-white liquid light w/ cyan rim (light)
  const coreColor = toDark ? "#03050a" : "#eef2f7";
  const rimOuter = toDark ? "rgba(34, 211, 238, 0.85)" : "rgba(6, 182, 212, 0.72)";
  const rimInner = toDark ? "rgba(168, 85, 247, 0.52)" : "rgba(99, 102, 241, 0.4)";

  const TOTAL_MS = 860;
  const SWAP_AT = 0.48;
  let swapped = false;
  const t0 = performance.now();

  function frame(now) {
    const p = Math.min(1, (now - t0) / TOTAL_MS);
    ctx.clearRect(0, 0, vw, vh);

    if (p < SWAP_AT) {
      // Phase 1: Symbiote tendrils surge out and swallow the old theme
      const ep = easeOutCubic(p / SWAP_AT);
      const radius = Math.max(12, ep * maxR * 1.12);

      // Outer violet/indigo energy aura
      ctx.save();
      drawSymbioteShape(ctx, cx, cy, radius * 1.03, ep, tendrils, "engulf");
      ctx.fillStyle = rimInner;
      ctx.fill();
      ctx.restore();

      // Glossy cyan leading edge
      ctx.save();
      drawSymbioteShape(ctx, cx, cy, radius * 1.012, ep, tendrils, "engulf");
      ctx.fillStyle = rimOuter;
      ctx.fill();
      ctx.restore();

      // Main liquid symbiote body
      ctx.save();
      drawSymbioteShape(ctx, cx, cy, radius, ep, tendrils, "engulf");
      ctx.fillStyle = coreColor;
      ctx.fill();
      ctx.restore();

      // Satellite flying ink droplets racing ahead of tendrils
      ctx.fillStyle = coreColor;
      ctx.strokeStyle = rimOuter;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < tendrils.length; i++) {
        const td = tendrils[i];
        if (!td.droplet) continue;
        const angle = td.angle + td.curl * Math.sin(ep * Math.PI);
        const dist = radius * (1.02 + td.dropOffset * 0.28 * ep);
        const dx = cx + Math.cos(angle) * dist;
        const dy = cy + Math.sin(angle) * dist;
        const dr = td.dropRadius * (1 - ep * 0.45);
        if (dr > 0.8) {
          ctx.beginPath();
          ctx.arc(dx, dy, dr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else {
      // Swap theme once screen is completely engulfed
      if (!swapped) {
        swapped = true;
        applyTheme(nextTheme);
      }

      // Phase 2: Liquid sheet evaporates/peels open with inverse evenodd mask
      const rp = easeInOutQuart((p - SWAP_AT) / (1 - SWAP_AT));
      const holeR = rp * maxR * 1.25;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, vw, vh);
      // Cut out growing organic symbiote hole from center of toggle
      const steps = 140;
      for (let s = 0; s <= steps; s++) {
        const theta = (s / steps) * Math.PI * 2;
        let r = holeR;
        r += holeR * 0.09 * Math.sin(theta * 6 - rp * 8);
        r += holeR * 0.05 * Math.cos(theta * 11 + rp * 10);
        const x = cx + Math.cos(theta) * r;
        const y = cy + Math.sin(theta) * r;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = coreColor;
      ctx.globalAlpha = Math.max(0, 1 - rp * 0.35);
      ctx.fill("evenodd");

      // Specular trailing glow ring around the opening portal
      ctx.globalAlpha = Math.max(0, 1 - rp);
      ctx.strokeStyle = rimOuter;
      ctx.lineWidth = 4 * (1 - rp * 0.6);
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const theta = (s / steps) * Math.PI * 2;
        let r = holeR;
        r += holeR * 0.09 * Math.sin(theta * 6 - rp * 8);
        r += holeR * 0.05 * Math.cos(theta * 11 + rp * 10);
        const x = cx + Math.cos(theta) * r;
        const y = cy + Math.sin(theta) * r;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    if (p < 1) {
      requestAnimationFrame(frame);
    } else {
      canvas.remove();
      isTransitioning = false;
    }
  }

  requestAnimationFrame(frame);
}
