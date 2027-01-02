/**
 * PageFlux "Venom Symbiote" — SINGLE continuous multi-directional dark <-> light transition.
 *
 * Uses the View Transitions API (`document.startViewTransition`) so the REAL new theme
 * oozes directly over the REAL old theme in ONE seamless wave — zero blank screen,
 * zero blackout pause, zero second animation.
 *
 * Falls back cleanly to a simple instant switch when View Transitions or motion are disabled.
 */

const CLIP_ID = "pf-venom-clip";
const STYLE_ID = "pf-venom-vt-style";
const SVG_NS = "http://www.w3.org/2000/svg";

let activeTransition = null;
let clickSeed = 0;

// Precomputed unit-circle lookup table for smooth 60fps SVG blob paths
const BLOB_STEPS = 72;
const BLOB_THETAS = new Float32Array(BLOB_STEPS + 1);
const BLOB_COS = new Float32Array(BLOB_STEPS + 1);
const BLOB_SIN = new Float32Array(BLOB_STEPS + 1);
for (let s = 0; s <= BLOB_STEPS; s++) {
  const th = (s / BLOB_STEPS) * Math.PI * 2;
  BLOB_THETAS[s] = th;
  BLOB_COS[s] = Math.cos(th);
  BLOB_SIN[s] = Math.sin(th);
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function ensureViewTransitionStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    ::view-transition-old(root),
    ::view-transition-new(root) {
      animation: none !important;
      mix-blend-mode: normal !important;
    }
    ::view-transition-old(root) {
      z-index: 1;
    }
    ::view-transition-new(root) {
      z-index: 2;
      clip-path: url(#${CLIP_ID});
    }
  `;
  document.head.appendChild(style);
}

function makeTendrils(count) {
  const list = [];
  for (let i = 0; i < count; i++) {
    list.push({
      angle: (i / count) * Math.PI * 2 + rand(-0.18, 0.18),
      reach: rand(0.4, 0.96),
      width: rand(0.09, 0.17),
      freq: rand(1.4, 2.6),
      phase: rand(0, Math.PI * 2),
      curl: rand(-0.36, 0.36),
    });
  }
  return list;
}

function makeMultiOrigins(btnX, btnY, vw, vh) {
  clickSeed = (clickSeed + 1) % 3;
  const presets = [
    [
      [0, vh * rand(0.55, 0.9)],
      [vw * rand(0.18, 0.48), vh],
      [vw, vh * rand(0.35, 0.72)],
      [vw * rand(0.12, 0.42), 0],
      [vw * rand(0.66, 0.96), vh],
    ],
    [
      [vw * rand(0.04, 0.28), vh * rand(0.14, 0.42)],
      [vw * rand(0.45, 0.76), vh],
      [0, vh * rand(0.76, 1.0)],
      [vw, vh * rand(0.6, 0.94)],
      [vw * rand(0.35, 0.65), 0],
    ],
    [
      [vw * rand(0.08, 0.28), 0],
      [vw, vh * rand(0.72, 0.98)],
      [0, vh * rand(0.32, 0.66)],
      [vw * rand(0.28, 0.58), vh],
      [vw * rand(0.55, 0.85), vh * rand(0.15, 0.35)],
    ],
  ];

  const diag = Math.hypot(vw, vh);
  const origins = [
    { x: btnX, y: btnY, delay: 0.0, maxR: diag * 0.68, tendrils: makeTendrils(14) },
  ];
  presets[clickSeed].forEach(([x, y], idx) => {
    origins.push({
      x,
      y,
      delay: 0.04 + idx * 0.055 + rand(0, 0.03),
      maxR: diag * rand(0.54, 0.76),
      tendrils: makeTendrils(12),
    });
  });
  return origins;
}

function buildBlobSvgD(ox, oy, radius, time, tendrils) {
  const invTwoPi = 1 / (Math.PI * 2);
  let d = "";
  for (let s = 0; s <= BLOB_STEPS; s++) {
    const theta = BLOB_THETAS[s];
    let r = radius;
    r += radius * 0.13 * Math.sin(theta * 4 + time * 2.2);
    r += radius * 0.08 * Math.cos(theta * 7 - time * 2.8);
    r += radius * 0.045 * Math.sin(theta * 11 + time * 1.9);

    for (let j = 0; j < tendrils.length; j++) {
      const td = tendrils[j];
      const ang = td.angle + td.curl * Math.sin(time * 1.1 + td.phase);
      let diff = theta - ang;
      diff -= Math.round(diff * invTwoPi) * Math.PI * 2;
      if (Math.abs(diff) < td.width * 2.3) {
        const gauss = Math.exp(-(diff * diff) / (2 * td.width * td.width));
        const pulse = 0.74 + 0.26 * Math.sin(time * td.freq * 1.15 + td.phase);
        r += radius * td.reach * 0.52 * pulse * gauss;
      }
    }

    const x = (ox + BLOB_COS[s] * r).toFixed(1);
    const y = (oy + BLOB_SIN[s] * r).toFixed(1);
    d += s === 0 ? `M${x} ${y}` : `L${x} ${y}`;
  }
  return d + "Z";
}

function createMaskSvg(originCount) {
  const existing = document.getElementById("pf-venom-svg");
  if (existing) existing.remove();

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.id = "pf-venom-svg";
  svg.setAttribute("aria-hidden", "true");
  // Must NOT be display:none so Chromium applies clipPath to ::view-transition-new(root)
  svg.style.cssText =
    "position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;";

  const defs = document.createElementNS(SVG_NS, "defs");
  const clip = document.createElementNS(SVG_NS, "clipPath");
  clip.id = CLIP_ID;
  clip.setAttribute("clipPathUnits", "userSpaceOnUse");

  const paths = [];
  for (let i = 0; i < originCount; i++) {
    const p = document.createElementNS(SVG_NS, "path");
    clip.appendChild(p);
    paths.push(p);
  }
  defs.appendChild(clip);
  svg.appendChild(defs);
  document.body.appendChild(svg);
  return { svg, paths };
}

function createRimCanvas(vw, vh, dpr) {
  const existing = document.getElementById("pf-venom-rim");
  if (existing) existing.remove();

  const canvas = document.createElement("canvas");
  canvas.id = "pf-venom-rim";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText =
    "position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;pointer-events:none;display:block;";
  canvas.width = Math.ceil(vw * dpr);
  canvas.height = Math.ceil(vh * dpr);
  document.body.appendChild(canvas);
  return canvas;
}

/**
 * Trigger ONE continuous multi-directional Venom symbiote reveal from old theme -> new theme.
 * @param {string} nextTheme - "dark" | "light"
 * @param {HTMLElement | null} originEl - clicked toggle button
 * @param {(theme: string) => void} applyTheme - sets dataset.theme & persists choice
 */
export function runVenomThemeTransition(nextTheme, originEl, applyTheme) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const supportsVT = typeof document.startViewTransition === "function";

  if (reduced || !supportsVT) {
    applyTheme(nextTheme);
    return;
  }

  // Cancel any in-flight transition cleanly so rapid toggles never glitch
  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
      // Ignore already-finished transition
    }
    activeTransition = null;
  }

  ensureViewTransitionStyle();

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let bx = vw - 36;
  let by = 36;
  if (originEl?.getBoundingClientRect) {
    const rect = originEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      bx = rect.left + rect.width / 2;
      by = rect.top + rect.height / 2;
    }
  }

  const origins = makeMultiOrigins(bx, by, vw, vh);
  const { svg, paths } = createMaskSvg(origins.length);
  const rimCanvas = createRimCanvas(vw, vh, dpr);
  const ctx = rimCanvas.getContext("2d");

  const toDark = nextTheme === "dark";
  const rimOuter = toDark ? "rgba(34, 211, 238, 0.85)" : "rgba(6, 182, 212, 0.72)";
  const rimAura = toDark ? "rgba(168, 85, 247, 0.42)" : "rgba(99, 102, 241, 0.32)";

  // Single slow, hypnotic reveal (no hold, no blank screen, no second wave!)
  const DURATION_MS = 2300;
  let rafId = 0;

  const cleanup = () => {
    if (rafId) cancelAnimationFrame(rafId);
    svg.remove();
    rimCanvas.remove();
  };

  const transition = document.startViewTransition(() => {
    applyTheme(nextTheme);
  });
  activeTransition = transition;

  transition.ready
    .then(() => {
      const t0 = performance.now();

      function tick(now) {
        const p = Math.min(1, (now - t0) / DURATION_MS);
        const elapsedSec = (now - t0) / 1000;

        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, vw, vh);
        }

        // Update SVG clipPath directly on ::view-transition-new(root) AND trace glowing rim
        origins.forEach((o, i) => {
          const local = Math.max(0, Math.min(1, (p - o.delay) / Math.max(0.28, 1 - o.delay)));
          const r = easeInOutCubic(local) * o.maxR;
          if (r <= 1) {
            paths[i].setAttribute("d", "M0 0Z");
            return;
          }
          const dStr = buildBlobSvgD(o.x, o.y, r, elapsedSec, o.tendrils);
          paths[i].setAttribute("d", dStr);

          if (ctx && p < 0.96) {
            const p2d = new Path2D(dStr);
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - Math.pow(p, 2.2));
            ctx.strokeStyle = rimAura;
            ctx.lineWidth = 14;
            ctx.stroke(p2d);
            ctx.strokeStyle = rimOuter;
            ctx.lineWidth = 4;
            ctx.stroke(p2d);
            ctx.restore();
          }
        });

        if (p < 1 && activeTransition === transition) {
          rafId = requestAnimationFrame(tick);
        } else {
          // Ensure full viewport is revealed before ending the View Transition snapshot
          if (paths[0]) paths[0].setAttribute("d", `M0 0H${vw}V${vh}H0Z`);
          if (ctx) ctx.clearRect(0, 0, vw, vh);
          if (activeTransition === transition) {
            try {
              transition.skipTransition();
            } catch {
              // Ignore if already ended
            }
          }
          cleanup();
        }
      }

      rafId = requestAnimationFrame(tick);
    })
    .catch(() => {
      cleanup();
    });

  transition.finished
    .finally(() => {
      if (activeTransition === transition) activeTransition = null;
      cleanup();
    });
}
