/**
 * Optional Module (E1/E2): Live Data Page Overlays (`chart` | `table` | `globe`).
 * Lazy-loaded ONLY when `manifest.features.overlays` is a non-empty array.
 *
 * Zero external CDNs; pure SVG/HTML rendering so overlays stay crisp at any zoom
 * and work both live (cache-busted fetch, replace data/*.json with zero rebuild!)
 * and offline inside single-file exports (`window.__FLIPBOOK_EMBEDDED__.overlays`).
 */
const SVG_NS = "http://www.w3.org/2000/svg";
const PALETTE = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#f43f5e", "#06b6d4"];

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function escapeText(value) {
  return String(value ?? "");
}

async function fetchOverlayData({ src, bookUrl, embedded, version }) {
  if (embedded?.overlays && Object.prototype.hasOwnProperty.call(embedded.overlays, src)) {
    return embedded.overlays[src];
  }
  const cacheBust = version ?? Date.now();
  const sep = src.includes("?") ? "&" : "?";
  const url = `${bookUrl.replace(/\/+$/, "")}/${src.replace(/^\/+/, "")}${sep}v=${encodeURIComponent(cacheBust)}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/* -------------------------------------------------------------------------- */
/* Chart Renderer (bar | line | donut)                                        */
/* -------------------------------------------------------------------------- */
function renderChart(host, data, config = {}) {
  const chartType = config.chartType || data.chartType || "bar";
  const labels = Array.isArray(data.labels) ? data.labels : [];
  const values = Array.isArray(data.values) ? data.values.map(Number) : [];
  const title = config.title || data.title || "";
  const unit = config.unit || data.unit || "";

  host.innerHTML = "";
  const card = document.createElement("div");
  card.className = "lo-card";
  if (title) {
    const h = document.createElement("div");
    h.className = "lo-title";
    h.textContent = title;
    card.appendChild(h);
  }

  const W = 420;
  const H = 220;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "lo-svg", role: "img", "aria-label": title || "Data chart" });

  if (!labels.length || !values.length) {
    const t = svgEl("text", { x: W / 2, y: H / 2, "text-anchor": "middle", fill: "#64748b", "font-size": 14 });
    t.textContent = "No data points";
    svg.appendChild(t);
    card.appendChild(svg);
    host.appendChild(card);
    return;
  }

  const maxVal = Math.max(1, ...values.map((v) => Math.max(0, v)));
  if (chartType === "donut") {
    const cx = W * 0.34;
    const cy = H * 0.5;
    const r = 72;
    const sum = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    let angle = -Math.PI / 2;

    values.forEach((v, idx) => {
      const slice = (Math.max(0, v) / sum) * Math.PI * 2;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(angle + slice);
      const y2 = cy + r * Math.sin(angle + slice);
      const large = slice > Math.PI ? 1 : 0;
      const path = svgEl("path", {
        d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`,
        fill: PALETTE[idx % PALETTE.length],
        opacity: 0.92,
      });
      const tip = svgEl("title");
      tip.textContent = `${labels[idx]}: ${v}${unit}`;
      path.appendChild(tip);
      svg.appendChild(path);

      const ly = 36 + idx * 24;
      svg.appendChild(svgEl("rect", { x: W * 0.62, y: ly - 9, width: 11, height: 11, rx: 3, fill: PALETTE[idx % PALETTE.length] }));
      const lt = svgEl("text", { x: W * 0.62 + 18, y: ly, fill: "#1e293b", "font-size": 12, "font-weight": 600 });
      lt.textContent = `${labels[idx]} (${v}${unit})`;
      svg.appendChild(lt);
      angle += slice;
    });
    svg.appendChild(svgEl("circle", { cx, cy, r: 38, fill: "#ffffff" }));
    const center = svgEl("text", { x: cx, y: cy + 5, "text-anchor": "middle", fill: "#0f172a", "font-size": 14, "font-weight": 700 });
    center.textContent = `${Math.round(sum)}${unit}`;
    svg.appendChild(center);
  } else {
    const padL = 44;
    const padR = 18;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    for (let g = 0; g <= 4; g++) {
      const y = padT + (plotH / 4) * g;
      const val = Math.round(maxVal * (1 - g / 4));
      svg.appendChild(svgEl("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: "#e2e8f0", "stroke-width": 1 }));
      const lbl = svgEl("text", { x: padL - 6, y: y + 4, "text-anchor": "end", fill: "#64748b", "font-size": 10 });
      lbl.textContent = `${val}${unit}`;
      svg.appendChild(lbl);
    }

    if (chartType === "line") {
      const stepX = labels.length > 1 ? plotW / (labels.length - 1) : 0;
      const pts = values.map((v, i) => [padL + i * stepX, padT + plotH - (Math.max(0, v) / maxVal) * plotH]);
      const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
      svg.appendChild(svgEl("path", { d, fill: "none", stroke: config.color || PALETTE[0], "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      pts.forEach((p, i) => {
        const dot = svgEl("circle", { cx: p[0], cy: p[1], r: 5, fill: "#ffffff", stroke: config.color || PALETTE[0], "stroke-width": 2.5 });
        const tip = svgEl("title");
        tip.textContent = `${labels[i]}: ${values[i]}${unit}`;
        dot.appendChild(tip);
        svg.appendChild(dot);

        const xl = svgEl("text", { x: p[0], y: H - 12, "text-anchor": "middle", fill: "#475569", "font-size": 10, "font-weight": 600 });
        xl.textContent = escapeText(labels[i]);
        svg.appendChild(xl);
      });
    } else {
      const slot = plotW / values.length;
      const barW = Math.min(46, slot * 0.62);
      values.forEach((v, i) => {
        const bh = (Math.max(0, v) / maxVal) * plotH;
        const x = padL + i * slot + (slot - barW) / 2;
        const y = padT + plotH - bh;
        const rect = svgEl("rect", {
          x,
          y,
          width: barW,
          height: Math.max(2, bh),
          rx: 5,
          fill: PALETTE[i % PALETTE.length],
        });
        const tip = svgEl("title");
        tip.textContent = `${labels[i]}: ${v}${unit}`;
        rect.appendChild(tip);
        svg.appendChild(rect);

        const valLbl = svgEl("text", { x: x + barW / 2, y: y - 5, "text-anchor": "middle", fill: "#0f172a", "font-size": 10, "font-weight": 700 });
        valLbl.textContent = `${v}${unit}`;
        svg.appendChild(valLbl);

        const xl = svgEl("text", { x: x + barW / 2, y: H - 12, "text-anchor": "middle", fill: "#475569", "font-size": 10, "font-weight": 600 });
        xl.textContent = escapeText(labels[i]);
        svg.appendChild(xl);
      });
    }
  }

  card.appendChild(svg);
  if (data.updated) {
    const foot = document.createElement("div");
    foot.className = "lo-foot";
    foot.textContent = `Live data · Updated ${data.updated}`;
    card.appendChild(foot);
  }
  host.appendChild(card);
}

/* -------------------------------------------------------------------------- */
/* Table Renderer                                                             */
/* -------------------------------------------------------------------------- */
function renderTable(host, data, config = {}) {
  const columns = Array.isArray(data.columns) ? data.columns : [];
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const title = config.title || data.title || "";

  host.innerHTML = "";
  const card = document.createElement("div");
  card.className = "lo-card";
  if (title) {
    const h = document.createElement("div");
    h.className = "lo-title";
    h.textContent = title;
    card.appendChild(h);
  }

  const wrap = document.createElement("div");
  wrap.className = "lo-table-wrap";
  const table = document.createElement("table");
  table.className = "lo-table";

  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  for (const col of columns) {
    const th = document.createElement("th");
    th.textContent = escapeText(col);
    trHead.appendChild(th);
  }
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  for (const row of rows) {
    const tr = document.createElement("tr");
    for (const cell of row) {
      const td = document.createElement("td");
      td.textContent = escapeText(cell);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  card.appendChild(wrap);

  if (data.updated) {
    const foot = document.createElement("div");
    foot.className = "lo-foot";
    foot.textContent = `Live data · Updated ${data.updated}`;
    card.appendChild(foot);
  }
  host.appendChild(card);
}

/* -------------------------------------------------------------------------- */
/* Interactive Orthographic SVG Globe Renderer (zero-CDN alternative)         */
/* -------------------------------------------------------------------------- */
function renderGlobe(host, data, config = {}) {
  const points = Array.isArray(data.points) ? data.points : [];
  const title = config.title || data.title || "Global Presence";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  host.innerHTML = "";
  const card = document.createElement("div");
  card.className = "lo-card lo-globe-card";
  if (title) {
    const h = document.createElement("div");
    h.className = "lo-title";
    h.textContent = title;
    card.appendChild(h);
  }

  const size = 240;
  const cx = size / 2;
  const cy = size / 2;
  const r = 94;
  const svg = svgEl("svg", { viewBox: `0 0 ${size} ${size}`, class: "lo-svg lo-globe-svg", role: "img", "aria-label": title });

  const defs = svgEl("defs");
  const grad = svgEl("radialGradient", { id: "lo-globe-grad", cx: "35%", cy: "30%", r: "70%" });
  grad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#38bdf8" }));
  grad.appendChild(svgEl("stop", { offset: "55%", "stop-color": "#1d4ed8" }));
  grad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#0f172a" }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  svg.appendChild(svgEl("circle", { cx, cy, r, fill: "url(#lo-globe-grad)", stroke: "rgba(148,163,184,0.45)", "stroke-width": 1.2 }));
  const dynamicLayer = svgEl("g");
  svg.appendChild(dynamicLayer);

  let rotLon = Number(config.startLon ?? 25);
  let dragging = false;
  let lastX = 0;

  function project(latDeg, lonDeg) {
    const lat = (latDeg * Math.PI) / 180;
    const lon = ((lonDeg - rotLon) * Math.PI) / 180;
    const z = Math.cos(lat) * Math.cos(lon);
    return {
      x: cx + r * Math.cos(lat) * Math.sin(lon),
      y: cy - r * Math.sin(lat),
      visible: z > 0,
      depth: z,
    };
  }

  function draw() {
    dynamicLayer.innerHTML = "";
    // Latitude parallels
    for (const lat of [-60, -30, 0, 30, 60]) {
      const y = cy - r * Math.sin((lat * Math.PI) / 180);
      const halfW = r * Math.cos((lat * Math.PI) / 180);
      dynamicLayer.appendChild(
        svgEl("line", { x1: cx - halfW, y1: y, x2: cx + halfW, y2: y, stroke: "rgba(255,255,255,0.16)", "stroke-width": 0.8 })
      );
    }
    // Longitude meridians
    for (let lon = -180; lon < 180; lon += 30) {
      let d = "";
      let pen = false;
      for (let lat = -85; lat <= 85; lat += 10) {
        const p = project(lat, lon);
        if (p.visible) {
          d += `${pen ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)} `;
          pen = true;
        } else {
          pen = false;
        }
      }
      if (d) {
        dynamicLayer.appendChild(svgEl("path", { d, fill: "none", stroke: "rgba(255,255,255,0.16)", "stroke-width": 0.8 }));
      }
    }
    // Data pins
    for (const pt of points) {
      const p = project(Number(pt.lat || 0), Number(pt.lng ?? pt.lon ?? 0));
      if (!p.visible) continue;
      const pinR = Math.max(4, Math.min(10, Number(pt.size || 6)));
      const pin = svgEl("circle", {
        cx: p.x,
        cy: p.y,
        r: pinR,
        fill: pt.color || "#fbbf24",
        stroke: "#ffffff",
        "stroke-width": 1.6,
      });
      const tip = svgEl("title");
      tip.textContent = `${pt.label || "Point"}: ${pt.value ?? ""}`;
      pin.appendChild(tip);
      dynamicLayer.appendChild(pin);

      const lbl = svgEl("text", { x: p.x + pinR + 4, y: p.y + 3, fill: "#f8fafc", "font-size": 9.5, "font-weight": 700 });
      lbl.textContent = escapeText(pt.label || "");
      dynamicLayer.appendChild(lbl);
    }
  }

  svg.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    dragging = true;
    lastX = e.clientX;
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    rotLon -= (e.clientX - lastX) * 0.65;
    lastX = e.clientX;
    draw();
  });
  svg.addEventListener("pointerup", () => (dragging = false));
  svg.addEventListener("pointercancel", () => (dragging = false));

  draw();
  if (!reducedMotion) {
    const tick = () => {
      if (!document.body.contains(svg)) return;
      if (!dragging) {
        rotLon = (rotLon + 0.25) % 360;
        draw();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  card.appendChild(svg);
  const foot = document.createElement("div");
  foot.className = "lo-foot";
  foot.textContent = `Drag to rotate · ${points.length} location(s)${data.updated ? ` · ${data.updated}` : ""}`;
  card.appendChild(foot);
  host.appendChild(card);
}

function parseVideoEmbedUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const id = u.searchParams.get("v") || u.pathname.match(/\/(?:embed|shorts)\/([a-zA-Z0-9_-]{6,})/)?.[1];
      if (id) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
    }
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      if (id) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = u.pathname.match(/(\d{6,})/)?.[1];
      if (id) return `https://player.vimeo.com/video/${encodeURIComponent(id)}?autoplay=1`;
    }
    return null;
  } catch {
    return null;
  }
}

function safeMediaSrc({ src, bookUrl, embedded }) {
  if (embedded?.overlays && typeof embedded.overlays[src] === "string") {
    return embedded.overlays[src];
  }
  if (/^data:image\/(?:webp|png|jpeg|jpg|gif);base64,/i.test(src)) return src;
  if (/^https?:\/\//i.test(src) || /^mailto:/i.test(src) || /^tel:/i.test(src)) return src;
  return `${bookUrl.replace(/\/+$/, "")}/${src.replace(/^\/+/, "")}`;
}

function renderVideo(host, { src, bookUrl, embedded, config = {} }) {
  const title = config.title || "Watch Video";
  const subtitle = config.subtitle || "Click to play";
  const embedUrl = parseVideoEmbedUrl(src);

  host.innerHTML = "";
  const card = document.createElement("div");
  card.className = "lo-card lo-video-card";

  if (embedUrl) {
    // Privacy-first click-to-load facade (zero external request until user clicks Play)
    const facade = document.createElement("button");
    facade.type = "button";
    facade.className = "lo-video-facade";
    facade.setAttribute("aria-label", `Play video: ${title}`);

    const play = document.createElement("span");
    play.className = "lo-play-btn";
    play.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="8 5 20 12 8 19 8 5"/></svg>';

    const meta = document.createElement("div");
    meta.className = "lo-video-meta";
    const strong = document.createElement("strong");
    strong.textContent = title;
    const sub = document.createElement("span");
    sub.textContent = `${subtitle} · Loads privately on click`;
    meta.append(strong, sub);

    facade.append(play, meta);
    facade.addEventListener("click", (e) => {
      e.stopPropagation();
      const iframe = document.createElement("iframe");
      iframe.src = embedUrl;
      iframe.title = title;
      iframe.className = "lo-video-frame";
      iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
      iframe.allowFullscreen = true;
      card.innerHTML = "";
      card.appendChild(iframe);
    });
    card.appendChild(facade);
  } else {
    if (title) {
      const h = document.createElement("div");
      h.className = "lo-title";
      h.textContent = title;
      card.appendChild(h);
    }
    const video = document.createElement("video");
    video.className = "lo-video-el";
    video.src = safeMediaSrc({ src, bookUrl, embedded });
    video.controls = true;
    video.playsInline = true;
    video.preload = "metadata";
    if (config.poster) {
      video.poster = safeMediaSrc({ src: config.poster, bookUrl, embedded });
    }
    video.addEventListener("click", (e) => e.stopPropagation());
    card.appendChild(video);
  }
  host.appendChild(card);
}

function renderGif(host, { src, bookUrl, embedded, config = {} }) {
  host.innerHTML = "";
  const card = document.createElement("div");
  card.className = "lo-card lo-gif-card";
  const img = document.createElement("img");
  img.className = "lo-gif-img";
  img.src = safeMediaSrc({ src, bookUrl, embedded });
  img.alt = config.title || "Animated illustration";
  card.appendChild(img);

  const badge = document.createElement("span");
  badge.className = "lo-gif-badge";
  badge.textContent = config.title || "GIF";
  card.appendChild(badge);
  host.appendChild(card);
}

function renderAudio(host, { src, bookUrl, embedded, config = {} }) {
  host.innerHTML = "";
  const card = document.createElement("div");
  card.className = "lo-card lo-audio-card";

  const title = document.createElement("div");
  title.className = "lo-title";
  title.textContent = config.title || "Audio Clip";

  const audio = document.createElement("audio");
  audio.className = "lo-audio-el";
  audio.controls = true;
  audio.preload = "metadata";
  audio.src = safeMediaSrc({ src, bookUrl, embedded });
  audio.addEventListener("click", (e) => e.stopPropagation());

  card.append(title, audio);
  if (config.caption) {
    const foot = document.createElement("div");
    foot.className = "lo-foot";
    foot.textContent = config.caption;
    card.appendChild(foot);
  }
  host.appendChild(card);
}

function renderLinkCard(host, { src, config = {} }) {
  host.innerHTML = "";
  const a = document.createElement("a");
  a.className = "lo-cta-card";
  a.href = src;
  if (/^https?:\/\//i.test(src)) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  if (config.accent) {
    a.style.setProperty("--cta-accent", config.accent);
  }
  a.addEventListener("click", (e) => e.stopPropagation());

  const title = document.createElement("strong");
  title.textContent = config.title || "Open Link →";
  const sub = document.createElement("span");
  sub.textContent = config.subtitle || src;
  a.append(title, sub);
  host.appendChild(a);
}

function renderHotspot(host, { src, config = {} }) {
  host.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "lo-hotspot-wrap";

  const pin = document.createElement("button");
  pin.type = "button";
  pin.className = "lo-hotspot-pin";
  pin.textContent = config.symbol || "+";
  pin.setAttribute("aria-label", config.title || "Interactive hotspot");
  pin.setAttribute("aria-expanded", "false");

  const pop = document.createElement("div");
  pop.className = "lo-hotspot-pop";
  pop.hidden = true;

  const h = document.createElement("strong");
  h.textContent = config.title || "Details";
  const body = document.createElement("p");
  body.textContent = config.body || "";
  pop.append(h, body);

  if (src && (/^https?:\/\//i.test(src) || /^mailto:/i.test(src) || /^tel:/i.test(src))) {
    const link = document.createElement("a");
    link.href = src;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "lo-hotspot-link";
    link.textContent = config.ctaLabel || "Learn more →";
    link.addEventListener("click", (e) => e.stopPropagation());
    pop.appendChild(link);
  }

  pin.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = pop.hidden;
    pop.hidden = !willOpen;
    pin.setAttribute("aria-expanded", String(willOpen));
  });

  wrap.append(pin, pop);
  host.appendChild(wrap);
}

function renderSlideshow(host, { src, bookUrl, embedded, config = {} }) {
  const images = Array.isArray(config.images) ? config.images : [];
  host.innerHTML = "";
  const card = document.createElement("div");
  card.className = "lo-card lo-slideshow-card";
  if (!images.length) {
    card.textContent = src || "No slideshow images";
    host.appendChild(card);
    return;
  }

  let idx = 0;
  const img = document.createElement("img");
  img.className = "lo-slide-img";
  const caption = document.createElement("div");
  caption.className = "lo-slide-caption";
  const nav = document.createElement("div");
  nav.className = "lo-slide-nav";
  const prev = document.createElement("button");
  prev.type = "button";
  prev.textContent = "‹";
  prev.setAttribute("aria-label", "Previous slide");
  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "›";
  next.setAttribute("aria-label", "Next slide");
  const dots = document.createElement("span");
  dots.className = "lo-slide-dots";

  function update() {
    const item = images[idx];
    const srcVal = typeof item === "string" ? item : item.src;
    img.src = safeMediaSrc({ src: srcVal, bookUrl, embedded });
    img.alt = typeof item === "object" && item.caption ? item.caption : `Slide ${idx + 1}`;
    caption.textContent = typeof item === "object" && item.caption ? item.caption : `${idx + 1} / ${images.length}`;
    dots.textContent = images.map((_, i) => (i === idx ? "●" : "○")).join(" ");
  }

  prev.addEventListener("click", (e) => {
    e.stopPropagation();
    idx = (idx - 1 + images.length) % images.length;
    update();
  });
  next.addEventListener("click", (e) => {
    e.stopPropagation();
    idx = (idx + 1) % images.length;
    update();
  });

  nav.append(prev, dots, next);
  card.append(img, caption, nav);
  host.appendChild(card);
  update();

  // Optional auto-advancing gallery (paused under prefers-reduced-motion)
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (config.autoplay && images.length > 1 && !reduced) {
    const ms = Math.max(1500, Number(config.intervalMs) || 3500);
    const timer = window.setInterval(() => {
      if (!card.isConnected) {
        window.clearInterval(timer);
        return;
      }
      idx = (idx + 1) % images.length;
      update();
    }, ms);
  }
}

/* -------------------------------------------------------------------------- */
/* Custom Sandboxed HTML Block (`type: "html"`)                               */
/* -------------------------------------------------------------------------- */
function sanitizeHtmlSnippet(raw) {
  return String(raw || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
}

function renderHtmlBlock(host, { config = {} }) {
  host.innerHTML = "";
  const iframe = document.createElement("iframe");
  iframe.className = "lo-html-frame";
  // Empty sandbox blocks all scripts, forms, popups, and parent DOM/cookie access
  iframe.setAttribute("sandbox", "");
  iframe.setAttribute("title", config.title || "Custom HTML container");
  iframe.setAttribute("loading", "lazy");

  const bg = config.bg || "transparent";
  const pad = config.padding || "10px";
  const safeBody = sanitizeHtmlSnippet(config.html || "<div>Custom HTML Container</div>");
  iframe.srcdoc =
    `<!doctype html><html><head><meta charset="utf-8"><style>` +
    `html,body{margin:0;padding:${pad};width:100%;height:100%;box-sizing:border-box;` +
    `font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;background:${bg};overflow:auto;}` +
    `img{max-width:100%;height:auto;border-radius:6px;}` +
    `</style></head><body>${safeBody}</body></html>`;
  host.appendChild(iframe);
}

/* -------------------------------------------------------------------------- */
/* Running CSS Animation Block (`type: "animation"`)                          */
/* -------------------------------------------------------------------------- */
function renderAnimationBlock(host, { src, bookUrl, embedded, config = {} }) {
  host.innerHTML = "";
  const preset = String(config.preset || "marquee").toLowerCase();
  const speed = String(config.speed || "normal").toLowerCase();
  const durMap = { slow: "12s", normal: "7s", fast: "3.5s" };
  const dur = durMap[speed] || "7s";
  const bg = config.bg || "#0f172a";
  const fg = config.color || "#ffffff";
  const accent = config.accent || "#3b82f6";
  const text = config.text || config.title || "Animated Banner";

  const card = document.createElement("div");
  card.className = `lo-anim-card lo-anim-${preset}`;
  card.style.setProperty("--anim-dur", dur);
  card.style.setProperty("--anim-bg", bg);
  card.style.setProperty("--anim-fg", fg);
  card.style.setProperty("--anim-accent", accent);

  if (preset === "ken-burns" && src && !src.startsWith("inline:")) {
    const img = document.createElement("img");
    img.className = "lo-anim-kb-img";
    img.src = safeMediaSrc({ src, bookUrl, embedded });
    img.alt = text;
    card.appendChild(img);
    if (config.text || config.title) {
      const cap = document.createElement("span");
      cap.className = "lo-anim-kb-cap";
      cap.textContent = text;
      card.appendChild(cap);
    }
  } else if (preset === "marquee") {
    const track = document.createElement("div");
    track.className = "lo-marquee-track";
    const spanA = document.createElement("span");
    spanA.textContent = `${text}   •   `;
    const spanB = document.createElement("span");
    spanB.textContent = `${text}   •   `;
    spanB.setAttribute("aria-hidden", "true");
    track.append(spanA, spanB);
    card.appendChild(track);
  } else if (preset === "bounce-cta" && src && /^https?:\/\//i.test(src)) {
    const a = document.createElement("a");
    a.className = "lo-anim-cta";
    a.href = src;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = text;
    a.addEventListener("click", (e) => e.stopPropagation());
    card.appendChild(a);
  } else {
    const span = document.createElement("span");
    span.className = "lo-anim-label";
    span.textContent = text;
    card.appendChild(span);
  }
  host.appendChild(card);
}

/* -------------------------------------------------------------------------- */
/* Invisible Clickable Zone (`type: "hotspot-zone"`) over printed PDF art     */
/* -------------------------------------------------------------------------- */
function showZoneModal({ title, bodyEl }) {
  const existing = document.getElementById("lo-zone-modal");
  if (existing) existing.remove();

  const backdrop = document.createElement("div");
  backdrop.id = "lo-zone-modal";
  backdrop.className = "lo-zone-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", title || "Details");

  const card = document.createElement("div");
  card.className = "lo-zone-modal-card";
  const head = document.createElement("div");
  head.className = "lo-zone-modal-head";
  const h = document.createElement("strong");
  h.textContent = title || "Details";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "lo-zone-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close popup");
  head.append(h, close);
  card.append(head, bodyEl);
  backdrop.appendChild(card);

  const dismiss = () => backdrop.remove();
  close.addEventListener("click", dismiss);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) dismiss();
  });
  window.addEventListener(
    "keydown",
    function onKey(e) {
      if (e.key === "Escape") {
        dismiss();
        window.removeEventListener("keydown", onKey);
      }
    }
  );
  document.body.appendChild(backdrop);
}

function renderHotspotZone(host, { src, bookUrl, embedded, config = {} }) {
  host.innerHTML = "";
  const action = String(config.action || "url").toLowerCase();
  const effect = String(config.effect || "glow").toLowerCase();
  const color = config.accent || "#3b82f6";
  const label = config.label || config.title || "Interactive area";

  const isUrl = action === "url" && /^https?:\/\/|^mailto:|^tel:/i.test(src || "");
  const trigger = document.createElement(isUrl ? "a" : "button");
  trigger.className = `lo-zone lo-zone-fx-${effect}`;
  trigger.style.setProperty("--zone-accent", color);
  trigger.setAttribute("aria-label", label);
  if (config.label || config.title) trigger.title = label;

  if (isUrl) {
    trigger.href = src;
    if (/^https?:\/\//i.test(src)) {
      trigger.target = "_blank";
      trigger.rel = "noopener noreferrer";
    }
    trigger.addEventListener("click", (e) => e.stopPropagation());
  } else {
    trigger.type = "button";
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      if (action === "goto") {
        const pageNum = Math.max(1, parseInt(config.targetPage || src.replace(/\D+/g, ""), 10) || 1);
        window.dispatchEvent(new CustomEvent("flipbook:goto-page", { detail: { page: pageNum } }));
      } else if (action === "copy") {
        const text = config.copyText || src || "";
        navigator.clipboard?.writeText(text).catch(() => {});
        const note = document.createElement("span");
        note.className = "lo-zone-toast";
        note.textContent = `Copied: ${text.slice(0, 32)}`;
        trigger.appendChild(note);
        window.setTimeout(() => note.remove(), 1400);
      } else if (action === "audio") {
        const a = new Audio(safeMediaSrc({ src, bookUrl, embedded }));
        a.play().catch(() => {});
      } else if (action === "popup-video") {
        const body = document.createElement("div");
        body.className = "lo-zone-video-wrap";
        renderVideo(body, { src, bookUrl, embedded, config });
        showZoneModal({ title: config.title || label, bodyEl: body });
      } else if (action === "popup-html") {
        const body = document.createElement("div");
        body.className = "lo-zone-html-wrap";
        renderHtmlBlock(body, { config });
        showZoneModal({ title: config.title || label, bodyEl: body });
      } else {
        // Default popup-info
        const body = document.createElement("div");
        body.className = "lo-zone-info-body";
        const p = document.createElement("p");
        p.textContent = config.body || "";
        body.appendChild(p);
        if (config.ctaUrl && /^https?:\/\//i.test(config.ctaUrl)) {
          const a = document.createElement("a");
          a.href = config.ctaUrl;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.className = "lo-zone-cta";
          a.textContent = config.ctaLabel || "Open Link →";
          body.appendChild(a);
        }
        showZoneModal({ title: config.title || label, bodyEl: body });
      }
    });
  }

  host.appendChild(trigger);
}

export async function mountPageOverlays({ pageElements, overlays, bookUrl, embedded }) {
  for (const ov of overlays || []) {
    const pageEl = pageElements.get(Number(ov.page));
    if (!pageEl) continue;
    const box = pageEl.querySelector(".fb-page-box");
    if (!box) continue;

    const [x, y, w, h] = ov.bbox || [0.1, 0.1, 0.8, 0.4];
    const host = document.createElement("div");
    host.className = `live-overlay live-overlay-${ov.type}`;
    host.style.left = `${x * 100}%`;
    host.style.top = `${y * 100}%`;
    host.style.width = `${w * 100}%`;
    host.style.height = `${h * 100}%`;
    host.addEventListener("pointerdown", (e) => e.stopPropagation());
    host.addEventListener("click", (e) => e.stopPropagation());

    try {
      if (ov.type === "video") {
        renderVideo(host, { src: ov.src, bookUrl, embedded, config: ov.config });
      } else if (ov.type === "gif") {
        renderGif(host, { src: ov.src, bookUrl, embedded, config: ov.config });
      } else if (ov.type === "audio") {
        renderAudio(host, { src: ov.src, bookUrl, embedded, config: ov.config });
      } else if (ov.type === "link-card") {
        renderLinkCard(host, { src: ov.src, config: ov.config });
      } else if (ov.type === "hotspot") {
        renderHotspot(host, { src: ov.src, config: ov.config });
      } else if (ov.type === "hotspot-zone") {
        renderHotspotZone(host, { src: ov.src, bookUrl, embedded, config: ov.config });
      } else if (ov.type === "slideshow") {
        renderSlideshow(host, { src: ov.src, bookUrl, embedded, config: ov.config });
      } else if (ov.type === "html") {
        renderHtmlBlock(host, { config: ov.config });
      } else if (ov.type === "animation") {
        renderAnimationBlock(host, { src: ov.src, bookUrl, embedded, config: ov.config });
      } else {
        const data = await fetchOverlayData({
          src: ov.src,
          bookUrl,
          embedded,
          version: ov.config?.version,
        });
        if (ov.type === "chart") renderChart(host, data, ov.config);
        else if (ov.type === "table") renderTable(host, data, ov.config);
        else if (ov.type === "globe") renderGlobe(host, data, ov.config);
        else continue;
      }
      box.appendChild(host);
    } catch {
      // Failure leaves the static page image beneath clean and unobstructed.
    }
  }
}
