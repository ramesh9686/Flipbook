/**
 * PageFlux "Venom Symbiote" multi-directional liquid dark <-> light transition.
 *
 * Pure Canvas 2D, zero dependencies, zero CDN calls, GPU-composited fixed overlay.
 * - Slow, viscous cinematic pacing (~1.75s) so every tendril reads clearly.
 * - Multi-directional: spawns staggered symbiote colonies from the toggle button
 *   PLUS multiple randomized screen edges/corners that creep inward and collide
 *   with stretching liquid filaments before melting open through organic portals.
 * - Safe: try/finally cleanup, re-entrant click guard, resize-aware, Path2D single-trace
 *   rendering, and `prefers-reduced-motion: reduce` support.
 */

let isTransitioning = false;
let latestTheme = null;
let latestApply = null;
let clickSeed = 0;

// Precomputed unit-circle tables to avoid repeated trig in inner loop
const BLOB_STEPS = 96;
const BLOB_THETAS = new Float32Array(BLOB_STEPS + 1);
const BLOB_COS = new Float32Array(BLOB_STEPS + 1);
const BLOB_SIN = new Float32Array(BLOB_STEPS + 1);
for (let s = 0; s <= BLOB_STEPS; s++) {
  const th = (s / BLOB_STEPS) * Math.PI * 2;
  BLOB_THETAS[s] = th;
  BLOB_COS[s] = Math.cos(th);
  BLOB_SIN[s] = Math.sin(th);
}

const PORTAL_STEPS = 84;
const PORTAL_THETAS = new Float32Array(PORTAL_STEPS + 1);
const PORTAL_COS = new Float32Array(PORTAL_STEPS + 1);
const PORTAL_SIN = new Float32Array(PORTAL_STEPS + 1);
for (let s = 0; s <= PORTAL_STEPS; s++) {
  const th = (s / PORTAL_STEPS) * Math.PI * 2;
  PORTAL_THETAS[s] = th;
  PORTAL_COS[s] = Math.cos(th);
  PORTAL_SIN[s] = Math.sin(th);
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function easeOutQuint(x) {
  return 1 - Math.pow(1 - x, 5);
}

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function makeTendrils(count) {
  const list = [];
  for (let i = 0; i < count; i++) {
    list.push({
      angle: (i / count) * Math.PI * 2 + rand(-0.18, 0.18),
      reach: rand(0.42, 1.0),
      width: rand(0.08, 0.16),
      freq: rand(1.6, 3.0),
      phase: rand(0, Math.PI * 2),
      curl: rand(-0.38, 0.38),
      hasDrop: Math.random() > 0.35,
      dropMul: rand(1.08, 1.34),
      dropSize: rand(3.5, 9),
    });
  }
  return list;
}

function makeMultiOrigins(btnX, btnY, vw, vh) {
  clickSeed = (clickSeed + 1) % 3;
  const presets = [
    [
      [0, vh * rand(0.55, 0.92)],
      [vw * rand(0.18, 0.48), vh],
      [vw, vh * rand(0.35, 0.72)],
      [vw * rand(0.12, 0.42), 0],
      [vw * rand(0.65, 0.95), vh],
    ],
    [
      [vw * rand(0.05, 0.3), vh * rand(0.15, 0.45)],
      [vw * rand(0.45, 0.78), vh],
      [0, vh * rand(0.75, 1.0)],
      [vw, vh * rand(0.6, 0.95)],
      [vw * rand(0.35, 0.65), 0],
    ],
    [
      [vw * rand(0.08, 0.28), 0],
      [vw, vh * rand(0.72, 0.98)],
      [0, vh * rand(0.32, 0.68)],
      [vw * rand(0.28, 0.58), vh],
      [vw * rand(0.55, 0.85), vh * rand(0.15, 0.35)],
    ],
  ];

  const diag = Math.hypot(vw, vh);
  const origins = [
    { x: btnX, y: btnY, delay: 0.0, maxR: diag * 0.62, tendrils: makeTendrils(16) },
  ];
  presets[clickSeed].forEach(([x, y], idx) => {
    origins.push({
      x,
      y,
      delay: 0.05 + idx * 0.055 + rand(0, 0.035),
      maxR: diag * rand(0.48, 0.72),
      tendrils: makeTendrils(13),
    });
  });
  return origins;
}

function makeExitPortals(vw, vh) {
  const diag = Math.hypot(vw, vh);
  return [
    { x: vw * rand(0.18, 0.35), y: vh * rand(0.22, 0.48), delay: 0.0, maxR: diag * 0.78 },
    { x: vw * rand(0.62, 0.85), y: vh * rand(0.52, 0.82), delay: 0.08, maxR: diag * 0.74 },
    { x: vw * rand(0.38, 0.62), y: vh * rand(0.18, 0.38), delay: 0.14, maxR: diag * 0.68 },
    { x: vw * rand(0.12, 0.32), y: vh * rand(0.72, 0.92), delay: 0.19, maxR: diag * 0.64 },
  ];
}

function buildBlobPath(ox, oy, radius, time, tendrils) {
  const path = new Path2D();
  const invTwoPi = 1 / (Math.PI * 2);

  for (let s = 0; s <= BLOB_STEPS; s++) {
    const theta = BLOB_THETAS[s];
    let r = radius;
    r += radius * 0.13 * Math.sin(theta * 4 + time * 4.1);
    r += radius * 0.08 * Math.cos(theta * 7 - time * 5.2);
    r += radius * 0.045 * Math.sin(theta * 11 + time * 3.5);

    for (let j = 0; j < tendrils.length; j++) {
      const td = tendrils[j];
      const ang = td.angle + td.curl * Math.sin(time * 2.0 + td.phase);
      // Fast branchless angle wrapping into [-PI, PI]
      let d = theta - ang;
      d -= Math.round(d * invTwoPi) * Math.PI * 2;
      if (Math.abs(d) < td.width * 2.3) {
        const gauss = Math.exp(-(d * d) / (2 * td.width * td.width));
        const pulse = 0.74 + 0.26 * Math.sin(time * td.freq * 2.2 + td.phase);
        r += radius * td.reach * 0.52 * pulse * gauss;
      }
    }

    const x = ox + BLOB_COS[s] * r;
    const y = oy + BLOB_SIN[s] * r;
    if (s === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

function buildPortalPath(pt, radius, elapsedSec, idx) {
  const path = new Path2D();
  for (let s = 0; s <= PORTAL_STEPS; s++) {
    const theta = PORTAL_THETAS[s];
    let r = radius;
    r += r * 0.095 * Math.sin(theta * 5 - elapsedSec * 4.6 + idx);
    r += r * 0.055 * Math.cos(theta * 9 + elapsedSec * 6.0 - idx);
    const x = pt.x + PORTAL_COS[s] * r;
    const y = pt.y + PORTAL_SIN[s] * r;
    if (s === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

function drawFilamentBridges(ctx, origins, radii, coreColor, rimColor) {
  ctx.save();
  ctx.lineCap = "round";
  for (let i = 0; i < origins.length; i++) {
    for (let j = i + 1; j < origins.length; j++) {
      const a = origins[i];
      const b = origins[j];
      const ra = radii[i];
      const rb = radii[j];
      if (ra < 40 || rb < 40) continue;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const reach = (ra + rb) * 1.42;
      if (dist < reach && dist > 20) {
        const closeness = 1 - Math.min(1, dist / reach);
        const midX = (a.x + b.x) / 2 + Math.sin(i * 3 + j) * 26;
        const midY = (a.y + b.y) / 2 + Math.cos(i + j * 2) * 26;
        const thick = 6 + closeness * 24;

        ctx.strokeStyle = rimColor;
        ctx.lineWidth = thick + 4;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(midX, midY, b.x, b.y);
        ctx.stroke();

        ctx.strokeStyle = coreColor;
        ctx.lineWidth = thick;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(midX, midY, b.x, b.y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/**
 * Animate dark <-> light switch with slow, multi-directional Venom symbiote waves.
 * @param {string} nextTheme - "dark" | "light"
 * @param {HTMLElement | null} originEl - clicked toggle button
 * @param {(theme: string) => void} applyTheme - sets dataset.theme & persists choice
 */
export function runVenomThemeTransition(nextTheme, originEl, applyTheme) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduced) {
    applyTheme(nextTheme);
    return;
  }

  // Record latest user intent so re-entrant clicks never revert to a stale theme
  latestTheme = nextTheme;
  latestApply = applyTheme;
  if (isTransitioning) return;

  isTransitioning = true;
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let bx = vw - 36;
  let by = 36;
  if (originEl?.getBoundingClientRect) {
    const rect = originEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      bx = rect.left + rect.width / 2;
      by = rect.top + rect.height / 2;
    }
  }

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText =
    "position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;pointer-events:none;display:block;";
  const resizeCanvas = () => {
    vw = window.innerWidth;
    vh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(vw * dpr);
    canvas.height = Math.ceil(vh * dpr);
  };
  resizeCanvas();

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    isTransitioning = false;
    applyTheme(nextTheme);
    return;
  }
  document.body.appendChild(canvas);

  const origins = makeMultiOrigins(bx, by, vw, vh);
  const exitPortals = makeExitPortals(vw, vh);
  const toDark = nextTheme === "dark";

  const coreColor = toDark ? "#02040a" : "#eef3f9";
  const auraColor = toDark ? "rgba(168, 85, 247, 0.45)" : "rgba(99, 102, 241, 0.34)";
  const rimColor = toDark ? "rgba(34, 211, 238, 0.85)" : "rgba(6, 182, 212, 0.72)";
  const sheenColor = toDark ? "rgba(255, 255, 255, 0.22)" : "rgba(255, 255, 255, 0.65)";

  // Slow, cinematic pacing (~1.75s total)
  const TOTAL_MS = 1750;
  const ENGULF_END = 0.50;
  const HOLD_END = 0.55;
  let swapped = false;
  const t0 = performance.now();

  function cleanup() {
    window.removeEventListener("resize", resizeCanvas);
    canvas.remove();
    isTransitioning = false;
  }

  function applyLatestOnce() {
    if (swapped) return;
    swapped = true;
    if (latestApply && latestTheme) {
      latestApply(latestTheme);
    }
  }

  window.addEventListener("resize", resizeCanvas);

  function frame(now) {
    try {
      const p = Math.min(1, (now - t0) / TOTAL_MS);
      const elapsedSec = (now - t0) / 1000;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      if (p < ENGULF_END) {
        const norm = p / ENGULF_END;
        const radii = origins.map((o) => {
          const local = Math.max(0, Math.min(1, (norm - o.delay) / Math.max(0.25, 1 - o.delay)));
          return easeOutQuint(local) * o.maxR;
        });

        drawFilamentBridges(ctx, origins, radii, coreColor, rimColor);

        // Single Path2D trace per origin reused for aura stroke, cyan rim stroke & core fill
        origins.forEach((o, i) => {
          if (radii[i] <= 2) return;
          const blob = buildBlobPath(o.x, o.y, radii[i], elapsedSec, o.tendrils);

          ctx.strokeStyle = auraColor;
          ctx.lineWidth = Math.max(10, radii[i] * 0.08);
          ctx.stroke(blob);

          ctx.strokeStyle = rimColor;
          ctx.lineWidth = Math.max(3, radii[i] * 0.028);
          ctx.stroke(blob);

          ctx.fillStyle = coreColor;
          ctx.fill(blob);

          if (radii[i] >= 28) {
            ctx.strokeStyle = sheenColor;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(o.x, o.y, radii[i] * 0.6, -0.9, 0.35);
            ctx.stroke();

            ctx.fillStyle = coreColor;
            ctx.strokeStyle = rimColor;
            ctx.lineWidth = 1.3;
            for (let k = 0; k < o.tendrils.length; k++) {
              const td = o.tendrils[k];
              if (!td.hasDrop) continue;
              const dist = radii[i] * td.dropMul;
              const ang = td.angle + td.curl * Math.sin(elapsedSec * 2.0 + td.phase);
              const dx = o.x + Math.cos(ang) * dist;
              const dy = o.y + Math.sin(ang) * dist;
              const dr = td.dropSize * Math.max(0.35, 1 - norm * 0.5);
              ctx.beginPath();
              ctx.arc(dx, dy, dr, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          }
        });

        if (norm > 0.8) {
          const seal = (norm - 0.8) / 0.2;
          ctx.fillStyle = coreColor;
          ctx.globalAlpha = Math.min(1, seal);
          ctx.fillRect(0, 0, vw, vh);
          ctx.globalAlpha = 1;
        }
      } else if (p < HOLD_END) {
        applyLatestOnce();
        ctx.fillStyle = coreColor;
        ctx.fillRect(0, 0, vw, vh);
      } else {
        applyLatestOnce();
        const norm = (p - HOLD_END) / (1 - HOLD_END);

        ctx.save();
        ctx.fillStyle = coreColor;
        ctx.fillRect(0, 0, vw, vh);

        const portalPaths = [];
        ctx.globalCompositeOperation = "destination-out";
        exitPortals.forEach((pt, i) => {
          const local = Math.max(0, Math.min(1, (norm - pt.delay) / Math.max(0.25, 1 - pt.delay)));
          const r = easeInOutCubic(local) * pt.maxR;
          if (r <= 2) return;
          const path = buildPortalPath(pt, r, elapsedSec, i);
          portalPaths.push(path);
          ctx.fill(path);
        });

        // `source-atop` keeps the glowing rim strictly on the surviving symbiote edge
        // so overlapping portals never draw cyan lines across open interiors.
        ctx.globalCompositeOperation = "source-atop";
        ctx.globalAlpha = Math.max(0, 1 - norm * 1.12);
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 7;
        for (let k = 0; k < portalPaths.length; k++) {
          ctx.stroke(portalPaths[k]);
        }
        ctx.restore();
      }

      if (p < 1) {
        requestAnimationFrame(frame);
      } else {
        cleanup();
      }
    } catch {
      try {
        applyLatestOnce();
      } finally {
        cleanup();
      }
    }
  }

  requestAnimationFrame(frame);
}
