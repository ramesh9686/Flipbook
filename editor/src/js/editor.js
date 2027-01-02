/**
 * Visual Drag-and-Drop Overlay Editor (`/editor/`).
 * Draws, moves, resizes normalized [x, y, w, h] containers on any PDF/book page
 * with live previews for Custom HTML blocks, Image Galleries, Running Animations,
 * Videos, Hotspots, and Live Data overlays. Zero uploads, zero external CDNs.
 */

import { runVenomThemeTransition } from "../../../viewer/src/js/theme-transition.js";

const BOOKS_BASE_URL = "../books";

const TYPE_COLORS = {
  "hotspot-zone": "#06b6d4",
  html: "#a855f7",
  slideshow: "#8b5cf6",
  animation: "#f97316",
  video: "#ef4444",
  gif: "#f59e0b",
  audio: "#14b8a6",
  hotspot: "#ec4899",
  "link-card": "#10b981",
  chart: "#3b82f6",
  table: "#06b6d4",
  globe: "#6366f1",
};

const DEFAULT_SRC = {
  "hotspot-zone": "https://example.com",
  html: "inline:html",
  slideshow: "inline:gallery",
  animation: "inline:animation",
  video: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
  gif: "media/demo-anim.gif",
  audio: "media/demo-chime.wav",
  hotspot: "https://flipbook.ramesh13.online/library/",
  "link-card": "https://example.com",
  chart: "data/sales.json",
  table: "data/table.json",
  globe: "data/regions.json",
};

const HTML_TEMPLATES = {
  pricing: `<div style="background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;padding:14px;border-radius:12px;text-align:center;border:1px solid #334155;">
  <div style="font-size:11px;letter-spacing:1px;color:#38bdf8;font-weight:700;">PRO PLAN</div>
  <div style="font-size:28px;font-weight:800;margin:4px 0;">$29<span style="font-size:13px;opacity:.7;">/mo</span></div>
  <div style="font-size:11px;opacity:.85;">Unlimited books · Custom branding</div>
</div>`,
  banner: `<div style="background:#2563eb;color:#fff;padding:12px 16px;border-radius:10px;display:flex;align-items:center;justify-content:space-between;font-weight:700;">
  <span>✨ Limited Time Launch Offer</span>
  <span style="background:#fff;color:#1e3a8a;padding:4px 10px;border-radius:99px;font-size:11px;">SAVE 20%</span>
</div>`,
  contact: `<div style="background:#f8fafc;color:#0f172a;padding:12px;border-radius:10px;border:1px solid #cbd5e1;font-size:12px;">
  <strong style="display:block;font-size:13px;margin-bottom:4px;">Need help?</strong>
  <div>Email: hello@example.com</div>
  <div>Web: flipbook.ramesh13.online</div>
</div>`,
  badge: `<div style="display:flex;align-items:center;justify-content:center;height:100%;">
  <span style="background:#10b981;color:#fff;padding:8px 16px;border-radius:999px;font-weight:800;font-size:13px;box-shadow:0 8px 20px rgba(16,185,129,.4);">★ NEW EDITION</span>
</div>`,
};

const el = {
  bookSelect: document.getElementById("book-select"),
  manifestFileInput: document.getElementById("manifest-file-input"),
  pageImgInput: document.getElementById("page-img-input"),
  linkViewer: document.getElementById("link-viewer"),
  subtitle: document.getElementById("ed-subtitle"),
  btnTheme: document.getElementById("btn-theme"),
  btnPrevPage: document.getElementById("btn-prev-page"),
  btnNextPage: document.getElementById("btn-next-page"),
  pageSelect: document.getElementById("page-select"),
  pageTotal: document.getElementById("page-total"),
  btnAddZone: document.getElementById("btn-add-zone"),
  btnAddHtml: document.getElementById("btn-add-html"),
  btnAddGallery: document.getElementById("btn-add-gallery"),
  btnAddAnim: document.getElementById("btn-add-anim"),
  btnAddVideo: document.getElementById("btn-add-video"),
  pageStage: document.getElementById("page-stage"),
  pageImage: document.getElementById("page-image"),
  pagePlaceholder: document.getElementById("page-placeholder"),
  overlayLayer: document.getElementById("overlay-layer"),
  drawPreview: document.getElementById("draw-preview"),
  statusBar: document.getElementById("status-bar"),
  inspPageNum: document.getElementById("insp-page-num"),
  inspCount: document.getElementById("insp-count"),
  overlayList: document.getElementById("overlay-list"),
  allCount: document.getElementById("all-count"),
  allOverlayList: document.getElementById("all-overlay-list"),
  formPanel: document.getElementById("inspector-form-panel"),
  btnDelete: document.getElementById("btn-delete-overlay"),
  fType: document.getElementById("f-type"),
  fPage: document.getElementById("f-page"),
  fSrc: document.getElementById("f-src"),
  fX: document.getElementById("f-x"),
  fY: document.getElementById("f-y"),
  fW: document.getElementById("f-w"),
  fH: document.getElementById("f-h"),
  panelZone: document.getElementById("panel-zone"),
  fZoneAction: document.getElementById("f-zone-action"),
  fZoneEffect: document.getElementById("f-zone-effect"),
  fZoneLabel: document.getElementById("f-zone-label"),
  fZoneColor: document.getElementById("f-zone-color"),
  fZoneTarget: document.getElementById("f-zone-target"),
  fZoneBody: document.getElementById("f-zone-body"),
  panelHtml: document.getElementById("panel-html"),
  fHtmlCode: document.getElementById("f-html-code"),
  fHtmlBg: document.getElementById("f-html-bg"),
  panelSlideshow: document.getElementById("panel-slideshow"),
  fGalleryUpload: document.getElementById("f-gallery-upload"),
  fGalleryAutoplay: document.getElementById("f-gallery-autoplay"),
  fGalleryLines: document.getElementById("f-gallery-lines"),
  panelAnimation: document.getElementById("panel-animation"),
  fAnimPreset: document.getElementById("f-anim-preset"),
  fAnimSpeed: document.getElementById("f-anim-speed"),
  fAnimText: document.getElementById("f-anim-text"),
  fAnimBg: document.getElementById("f-anim-bg"),
  fAnimAccent: document.getElementById("f-anim-accent"),
  fCfgTitle: document.getElementById("f-cfg-title"),
  fCfgSub: document.getElementById("f-cfg-sub"),
  fCfgCta: document.getElementById("f-cfg-cta"),
  fCfgAccent: document.getElementById("f-cfg-accent"),
  fCfgRaw: document.getElementById("f-cfg-raw"),
  btnLivePreview: document.getElementById("btn-live-preview"),
  btnDownload: document.getElementById("btn-download"),
  btnCopyJson: document.getElementById("btn-copy-json"),
  btnCopyCli: document.getElementById("btn-copy-cli"),
  btnShowSteps: document.getElementById("btn-show-steps"),
  nsModal: document.getElementById("next-steps-modal"),
  nsSlug: document.getElementById("ns-slug"),
  nsPath: document.getElementById("ns-path"),
  nsGitCmd: document.getElementById("ns-git-cmd"),
  nsLiveUrl: document.getElementById("ns-live-url"),
  nsOpenLink: document.getElementById("ns-open-link"),
  nsOfflineCmd: document.getElementById("ns-offline-cmd"),
  nsClearDraft: document.getElementById("ns-clear-draft"),
  btnCloseSteps: document.getElementById("btn-close-steps"),
  btnDoneSteps: document.getElementById("btn-done-steps"),
};

let manifest = null;
let currentSlug = "";
let currentPage = 1;
let selectedIndex = -1;
let localPageImageUrl = null;
let dragState = null;

function setStatus(msg) {
  el.statusBar.textContent = msg;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

function sanitizeHtml(raw) {
  return String(raw || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
}

function ensureOverlaysArray() {
  if (!manifest) return [];
  manifest.schema_version = "1.1";
  if (!manifest.features || typeof manifest.features !== "object") {
    manifest.features = {};
  }
  if (!Array.isArray(manifest.features.overlays)) {
    manifest.features.overlays = [];
  }
  return manifest.features.overlays;
}

function getPageSize(pageNum) {
  if (!manifest) return { w: 893, h: 1263 };
  if (Array.isArray(manifest.page_sizes)) {
    const found = manifest.page_sizes.find((p) => Number(p.page) === Number(pageNum));
    if (found && found.w > 0 && found.h > 0) return { w: found.w, h: found.h };
  }
  return { w: Number(manifest.page_w) || 893, h: Number(manifest.page_h) || 1263 };
}

function getPageImageSrc(slug, pageNum) {
  if (localPageImageUrl) return localPageImageUrl;
  if (!slug || !manifest) return "";
  const digits = Number(manifest.page_file_digits) || Math.max(3, String(manifest.page_count || 1).length);
  const stem = String(pageNum).padStart(digits, "0");
  return `${BOOKS_BASE_URL}/${encodeURIComponent(slug)}/pages/${stem}.webp`;
}

function resolveMediaPreviewSrc(src) {
  if (!src) return "";
  if (/^data:image\/(?:webp|png|jpeg|jpg|gif);base64,/i.test(src)) return src;
  if (/^https?:\/\//i.test(src)) return src;
  if (!currentSlug) return src;
  return `${BOOKS_BASE_URL}/${encodeURIComponent(currentSlug)}/${src.replace(/^\/+/, "")}`;
}

function buildBoxPreview(ov) {
  const wrap = document.createElement("div");
  wrap.className = "ed-box-preview";
  const cfg = ov.config || {};

  if (ov.type === "html") {
    const iframe = document.createElement("iframe");
    iframe.className = "ed-prev-iframe";
    iframe.setAttribute("sandbox", "");
    iframe.setAttribute("title", "HTML preview");
    const bg = cfg.bg || "transparent";
    iframe.srcdoc =
      `<!doctype html><html><head><style>html,body{margin:0;padding:8px;box-sizing:border-box;` +
      `font-family:system-ui,sans-serif;background:${bg};overflow:hidden;}</style></head><body>` +
      `${sanitizeHtml(cfg.html || "<div>HTML Block</div>")}</body></html>`;
    wrap.appendChild(iframe);
    return wrap;
  }

  if (ov.type === "animation") {
    const anim = document.createElement("div");
    anim.className = "ed-prev-anim";
    anim.style.background = cfg.bg || "#0f172a";
    const span = document.createElement("span");
    const preset = cfg.preset || "marquee";
    if (preset === "marquee") span.className = "ed-prev-marquee";
    else if (preset === "pulse-badge") span.className = "ed-prev-pulse";
    else if (preset === "float-card" || preset === "bounce-cta") span.className = "ed-prev-float";
    span.textContent = cfg.text || cfg.title || "Animated Banner";
    anim.appendChild(span);
    wrap.appendChild(anim);
    return wrap;
  }

  if (ov.type === "slideshow") {
    const first = Array.isArray(cfg.images) && cfg.images.length ? cfg.images[0] : null;
    const firstSrc = typeof first === "string" ? first : first?.src;
    if (firstSrc) {
      const img = document.createElement("img");
      img.className = "ed-prev-img";
      img.src = resolveMediaPreviewSrc(firstSrc);
      img.alt = "";
      wrap.appendChild(img);
      return wrap;
    }
  }

  if (ov.type === "video") {
    const div = document.createElement("div");
    div.className = "ed-prev-video";
    div.textContent = `▶ ${cfg.title || "Video"}`;
    wrap.appendChild(div);
    return wrap;
  }

  return null;
}

function populatePageSelect() {
  const count = Math.max(1, Number(manifest?.page_count) || 1);
  el.pageSelect.innerHTML = "";
  for (let p = 1; p <= count; p++) {
    const opt = document.createElement("option");
    opt.value = String(p);
    opt.textContent = String(p);
    el.pageSelect.appendChild(opt);
  }
  el.pageSelect.value = String(currentPage);
  el.pageTotal.textContent = `/ ${count}`;
  el.fPage.max = String(count);
  el.btnPrevPage.disabled = currentPage <= 1;
  el.btnNextPage.disabled = currentPage >= count;
}

function renderPageImage() {
  const sz = getPageSize(currentPage);
  el.pageStage.style.aspectRatio = `${sz.w} / ${sz.h}`;
  const src = getPageImageSrc(currentSlug, currentPage);
  if (!src) {
    el.pageImage.hidden = true;
    el.pagePlaceholder.hidden = false;
    return;
  }
  el.pageImage.hidden = false;
  el.pagePlaceholder.hidden = true;
  el.pageImage.src = src;
}

function renderOverlayBoxes() {
  const overlays = ensureOverlaysArray();
  el.overlayLayer.innerHTML = "";

  overlays.forEach((ov, idx) => {
    if (Number(ov.page) !== currentPage) return;
    const [x, y, w, h] = Array.isArray(ov.bbox) ? ov.bbox : [0.1, 0.1, 0.25, 0.12];
    const color = TYPE_COLORS[ov.type] || "#3b82f6";

    const box = document.createElement("div");
    box.className = "ed-box";
    if (ov.type === "hotspot-zone") box.classList.add("is-zone");
    if (idx === selectedIndex) box.classList.add("is-selected");
    box.style.left = `${x * 100}%`;
    box.style.top = `${y * 100}%`;
    box.style.width = `${w * 100}%`;
    box.style.height = `${h * 100}%`;
    box.style.setProperty("--box-color", color);
    box.dataset.idx = String(idx);
    box.setAttribute("role", "button");
    box.setAttribute("tabindex", "0");
    box.setAttribute("aria-label", `${ov.type} overlay on page ${ov.page}`);

    const preview = buildBoxPreview(ov);
    if (preview) box.appendChild(preview);

    const label = document.createElement("span");
    label.className = "ed-box-label";
    if (ov.type === "hotspot-zone") {
      const fx = ov.config?.effect || "glow";
      const act = ov.config?.action || "url";
      label.textContent = `invisible · ${act} (${fx})`;
    } else {
      label.textContent = ov.config?.title ? `${ov.type}: ${ov.config.title}` : ov.type;
    }
    box.appendChild(label);

    const handle = document.createElement("div");
    handle.className = "ed-resize-handle";
    handle.dataset.handle = "se";
    handle.dataset.idx = String(idx);
    handle.title = "Drag to resize";
    box.appendChild(handle);

    el.overlayLayer.appendChild(box);
  });
}

function renderSidebarLists() {
  const overlays = ensureOverlaysArray();
  el.inspPageNum.textContent = String(currentPage);
  const onPage = overlays
    .map((ov, idx) => ({ ov, idx }))
    .filter((item) => Number(item.ov.page) === currentPage);

  el.inspCount.textContent = String(onPage.length);
  el.overlayList.innerHTML = "";
  if (!onPage.length) {
    const p = document.createElement("p");
    p.className = "ed-empty-msg";
    p.textContent = "No containers on this page. Drag on the canvas or click + HTML / + Gallery / + Animation / + Video.";
    el.overlayList.appendChild(p);
  } else {
    onPage.forEach(({ ov, idx }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ed-list-item";
      if (idx === selectedIndex) btn.classList.add("is-selected");
      const name = document.createElement("span");
      name.textContent = `${ov.type}${ov.config?.title ? ` · ${ov.config.title}` : ""}`;
      const meta = document.createElement("small");
      meta.textContent = ov.bbox.map((n) => Number(n).toFixed(2)).join(",");
      btn.append(name, meta);
      btn.addEventListener("click", () => {
        selectedIndex = idx;
        renderAll();
      });
      el.overlayList.appendChild(btn);
    });
  }

  el.allCount.textContent = String(overlays.length);
  el.allOverlayList.innerHTML = "";
  overlays.forEach((ov, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ed-list-item";
    if (idx === selectedIndex) btn.classList.add("is-selected");
    const name = document.createElement("span");
    name.textContent = `p.${ov.page} — ${ov.type}`;
    const meta = document.createElement("small");
    meta.textContent = (ov.src || "").slice(0, 18);
    btn.append(name, meta);
    btn.addEventListener("click", () => {
      currentPage = Number(ov.page) || 1;
      selectedIndex = idx;
      localPageImageUrl = null;
      renderAll();
    });
    el.allOverlayList.appendChild(btn);
  });
}

function renderInspectorForm() {
  const overlays = ensureOverlaysArray();
  const ov = overlays[selectedIndex];
  if (!ov) {
    el.formPanel.hidden = true;
    return;
  }
  el.formPanel.hidden = false;
  el.fType.value = ov.type || "html";
  el.fPage.value = String(ov.page || currentPage);
  el.fSrc.value = ov.src || "";
  const [x, y, w, h] = ov.bbox || [0.1, 0.1, 0.4, 0.2];
  el.fX.value = round4(x);
  el.fY.value = round4(y);
  el.fW.value = round4(w);
  el.fH.value = round4(h);

  const cfg = ov.config && typeof ov.config === "object" ? ov.config : {};

  // Show only the matching rich editor subpanel
  el.panelZone.hidden = ov.type !== "hotspot-zone";
  el.panelHtml.hidden = ov.type !== "html";
  el.panelSlideshow.hidden = ov.type !== "slideshow";
  el.panelAnimation.hidden = ov.type !== "animation";

  if (ov.type === "hotspot-zone") {
    el.fZoneAction.value = cfg.action || "url";
    el.fZoneEffect.value = cfg.effect || "glow";
    el.fZoneLabel.value = cfg.label || cfg.title || "";
    el.fZoneColor.value = /^#[0-9a-f]{6}$/i.test(cfg.accent || "") ? cfg.accent : "#3b82f6";
    el.fZoneTarget.value = cfg.targetPage || cfg.copyText || "";
    el.fZoneBody.value = cfg.html || cfg.body || "";
  } else if (ov.type === "html") {
    el.fHtmlCode.value = cfg.html || "";
    el.fHtmlBg.value = cfg.bg || "transparent";
  } else if (ov.type === "slideshow") {
    const lines = (Array.isArray(cfg.images) ? cfg.images : []).map((it) => {
      if (typeof it === "string") return it;
      return it.caption ? `${it.src} | ${it.caption}` : it.src;
    });
    el.fGalleryLines.value = lines.join("\n");
    el.fGalleryAutoplay.checked = Boolean(cfg.autoplay);
  } else if (ov.type === "animation") {
    el.fAnimPreset.value = cfg.preset || "marquee";
    el.fAnimSpeed.value = cfg.speed || "normal";
    el.fAnimText.value = cfg.text || cfg.title || "";
    el.fAnimBg.value = /^#[0-9a-f]{6}$/i.test(cfg.bg || "") ? cfg.bg : "#0f172a";
    el.fAnimAccent.value = /^#[0-9a-f]{6}$/i.test(cfg.accent || "") ? cfg.accent : "#3b82f6";
  }

  el.fCfgTitle.value = cfg.title || "";
  el.fCfgSub.value = cfg.subtitle || cfg.body || cfg.caption || "";
  el.fCfgCta.value = cfg.ctaLabel || "";
  el.fCfgAccent.value = cfg.chartType || cfg.accent || cfg.color || "";
  el.fCfgRaw.value = Object.keys(cfg).length ? JSON.stringify(cfg, null, 2) : "{}";
}

function renderAll() {
  populatePageSelect();
  renderPageImage();
  renderOverlayBoxes();
  renderSidebarLists();
  renderInspectorForm();
}

function normalizeBbox(x, y, w, h) {
  const nw = clamp(w, 0.03, 1);
  const nh = clamp(h, 0.03, 1);
  const nx = clamp(x, 0, 1 - nw);
  const ny = clamp(y, 0, 1 - nh);
  return [round4(nx), round4(ny), round4(nw), round4(nh)];
}

function addNewOverlay(bbox, type = "html") {
  if (!manifest) {
    setStatus("Load a book or manifest.json first.");
    return;
  }
  const overlays = ensureOverlaysArray();
  const cfg = { title: `New ${type}` };
  if (type === "hotspot-zone") {
    cfg.title = "Invisible Zone";
    cfg.label = "Click for details";
    cfg.action = "popup-info";
    cfg.effect = "glow";
    cfg.accent = "#3b82f6";
    cfg.body = "Edit this popup text or switch action to Open URL, Jump to Page, Video Popup, HTML Popup, or Copy Text.";
  } else if (type === "html") {
    cfg.title = "Custom HTML";
    cfg.html = HTML_TEMPLATES.banner;
    cfg.bg = "transparent";
  } else if (type === "animation") {
    cfg.title = "Marquee";
    cfg.preset = "marquee";
    cfg.speed = "normal";
    cfg.text = "✨ Special Announcement — Live Animation";
    cfg.bg = "#0f172a";
    cfg.accent = "#3b82f6";
  } else if (type === "slideshow") {
    cfg.title = "Image Gallery";
    cfg.autoplay = true;
    cfg.images = [{ src: "pages/001.webp", caption: "Slide 1" }];
  } else if (type === "video") {
    cfg.title = "Featured Video";
    cfg.subtitle = "Click to play";
  }

  const next = {
    page: currentPage,
    type,
    src: DEFAULT_SRC[type] || "inline:block",
    bbox: normalizeBbox(...bbox),
    config: cfg,
  };
  overlays.push(next);
  selectedIndex = overlays.length - 1;
  renderAll();
  setStatus(`Added ${type} container on page ${currentPage}.`);
}

function getStageNormalizedPoint(clientX, clientY) {
  const rect = el.pageStage.getBoundingClientRect();
  return {
    x: clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1),
    y: clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1),
  };
}

function handlePointerDown(e) {
  if (!manifest || e.button !== 0) return;
  const pt = getStageNormalizedPoint(e.clientX, e.clientY);
  const handle = e.target.closest(".ed-resize-handle");
  const box = e.target.closest(".ed-box");

  if (handle) {
    const idx = Number(handle.dataset.idx);
    const ov = ensureOverlaysArray()[idx];
    if (!ov) return;
    selectedIndex = idx;
    dragState = { mode: "resize", idx, startPt: pt, startBbox: [...ov.bbox] };
    el.pageStage.setPointerCapture(e.pointerId);
    renderAll();
    e.preventDefault();
    return;
  }

  if (box) {
    const idx = Number(box.dataset.idx);
    const ov = ensureOverlaysArray()[idx];
    if (!ov) return;
    selectedIndex = idx;
    dragState = { mode: "move", idx, startPt: pt, startBbox: [...ov.bbox] };
    el.pageStage.setPointerCapture(e.pointerId);
    renderAll();
    e.preventDefault();
    return;
  }

  dragState = { mode: "draw", startPt: pt, curPt: pt };
  el.pageStage.setPointerCapture(e.pointerId);
  el.drawPreview.hidden = false;
  updateDrawPreview(pt, pt);
  e.preventDefault();
}

function updateDrawPreview(a, b) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const w = Math.abs(b.x - a.x);
  const h = Math.abs(b.y - a.y);
  el.drawPreview.style.left = `${x * 100}%`;
  el.drawPreview.style.top = `${y * 100}%`;
  el.drawPreview.style.width = `${w * 100}%`;
  el.drawPreview.style.height = `${h * 100}%`;
}

function handlePointerMove(e) {
  if (!dragState) return;
  const pt = getStageNormalizedPoint(e.clientX, e.clientY);

  if (dragState.mode === "draw") {
    dragState.curPt = pt;
    updateDrawPreview(dragState.startPt, pt);
    return;
  }

  const ov = ensureOverlaysArray()[dragState.idx];
  if (!ov) return;
  const [sx, sy, sw, sh] = dragState.startBbox;
  const dx = pt.x - dragState.startPt.x;
  const dy = pt.y - dragState.startPt.y;

  if (dragState.mode === "move") {
    ov.bbox = normalizeBbox(sx + dx, sy + dy, sw, sh);
  } else if (dragState.mode === "resize") {
    const nw = clamp(sw + dx, 0.03, 1 - sx);
    const nh = clamp(sh + dy, 0.03, 1 - sy);
    ov.bbox = [round4(sx), round4(sy), round4(nw), round4(nh)];
  }
  renderOverlayBoxes();
  renderInspectorForm();
}

function handlePointerUp(e) {
  if (!dragState) return;
  try {
    el.pageStage.releasePointerCapture(e.pointerId);
  } catch {
    // Ignore
  }
  const st = dragState;
  dragState = null;

  if (st.mode === "draw") {
    el.drawPreview.hidden = true;
    const x = Math.min(st.startPt.x, st.curPt.x);
    const y = Math.min(st.startPt.y, st.curPt.y);
    const w = Math.abs(st.curPt.x - st.startPt.x);
    const h = Math.abs(st.curPt.y - st.startPt.y);
    if (w >= 0.04 && h >= 0.03) {
      addNewOverlay([x, y, w, h], el.fType.value || "html");
    } else {
      selectedIndex = -1;
      renderAll();
    }
    return;
  }
  renderSidebarLists();
  setStatus(`Updated bbox: [${ensureOverlaysArray()[st.idx]?.bbox.join(", ")}]`);
}

function syncFriendlyConfigIntoOverlay() {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  const cfg = ov.config && typeof ov.config === "object" ? { ...ov.config } : {};

  const title = el.fCfgTitle.value.trim();
  const sub = el.fCfgSub.value.trim();
  const cta = el.fCfgCta.value.trim();
  const acc = el.fCfgAccent.value.trim();

  if (title) cfg.title = title;
  else delete cfg.title;

  if (sub) {
    if (ov.type === "hotspot") {
      cfg.body = sub;
      delete cfg.subtitle;
    } else if (ov.type === "audio") {
      cfg.caption = sub;
      delete cfg.subtitle;
    } else {
      cfg.subtitle = sub;
      delete cfg.body;
    }
  } else {
    delete cfg.body;
    delete cfg.subtitle;
    delete cfg.caption;
  }

  if (cta) cfg.ctaLabel = cta;
  else delete cfg.ctaLabel;

  if (acc) {
    if (["bar", "line", "donut"].includes(acc.toLowerCase())) cfg.chartType = acc.toLowerCase();
    else cfg.accent = acc;
  } else {
    delete cfg.accent;
    delete cfg.chartType;
  }

  if (Object.keys(cfg).length) ov.config = cfg;
  else delete ov.config;
  el.fCfgRaw.value = Object.keys(cfg).length ? JSON.stringify(cfg, null, 2) : "{}";
  renderOverlayBoxes();
  renderSidebarLists();
}

function parseGalleryLines(raw) {
  return String(raw || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [srcPart, ...capParts] = line.split("|");
      const src = srcPart.trim();
      const caption = capParts.join("|").trim();
      return caption ? { src, caption } : { src };
    });
}

function fileToCompactWebpDataUri(file, maxW = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/webp", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not load ${file.name}`));
    };
    img.src = url;
  });
}

function buildCliCommand(ov) {
  const slug = currentSlug || manifest?.slug || "my-book";
  const bbox = (ov.bbox || [0.1, 0.1, 0.4, 0.2]).join(",");
  let cmd = `flipbook add-overlay ${slug} --page ${ov.page} --type ${ov.type} --src "${ov.src}" --bbox ${bbox}`;
  if (ov.config && Object.keys(ov.config).length) {
    cmd += ` --config '${JSON.stringify(ov.config)}'`;
  }
  return cmd;
}

async function loadBook(slug) {
  if (!slug) return;
  localPageImageUrl = null;
  try {
    const res = await fetch(`${BOOKS_BASE_URL}/${encodeURIComponent(slug)}/manifest.json`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    manifest = await res.json();
    currentSlug = slug;
    currentPage = 1;
    selectedIndex = -1;
    el.subtitle.textContent = `${manifest.title || slug} (${manifest.page_count} pages)`;
    el.linkViewer.href = `../viewer/?book=${encodeURIComponent(slug)}`;
    const url = new URL(window.location.href);
    url.searchParams.set("book", slug);
    window.history.replaceState({}, "", url.toString());
    renderAll();
    setStatus(`Loaded '${slug}'. ${ensureOverlaysArray().length} container(s).`);
  } catch (err) {
    setStatus(`Could not load '${slug}': ${err instanceof Error ? err.message : err}`);
  }
}

async function init() {
  const savedTheme = localStorage.getItem("flipbook-theme");
  document.documentElement.dataset.theme = savedTheme === "light" ? "light" : "dark";

  el.pageImage.addEventListener("error", () => {
    el.pageImage.hidden = true;
    el.pagePlaceholder.hidden = false;
  });

  const requestedSlug = new URLSearchParams(window.location.search).get("book");
  try {
    const res = await fetch(`${BOOKS_BASE_URL}/index.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const books = Array.isArray(data.books) ? data.books : [];
    el.bookSelect.innerHTML = "";
    if (!books.length) {
      el.bookSelect.innerHTML = '<option value="">No books found</option>';
      return;
    }
    books.forEach((b) => {
      const opt = document.createElement("option");
      opt.value = b.slug;
      opt.textContent = `${b.title} (${b.slug})`;
      el.bookSelect.appendChild(opt);
    });
    const initial = requestedSlug || (books.some((b) => b.slug === "demo-book") ? "demo-book" : books[0].slug);
    el.bookSelect.value = initial;
    await loadBook(initial);
  } catch {
    el.bookSelect.innerHTML = '<option value="">Load local manifest.json →</option>';
    setStatus("No index.json found. Click “Load JSON” to open any local manifest.json.");
  }
}

// Event bindings
el.bookSelect.addEventListener("change", () => loadBook(el.bookSelect.value));

el.manifestFileInput.addEventListener("change", async () => {
  const file = el.manifestFileInput.files?.[0];
  if (!file) return;
  try {
    manifest = JSON.parse(await file.text());
    currentSlug = manifest.slug || "local-book";
    currentPage = 1;
    selectedIndex = -1;
    localPageImageUrl = null;
    el.subtitle.textContent = `${manifest.title || currentSlug} (local JSON)`;
    renderAll();
    setStatus(`Loaded local manifest '${file.name}'.`);
  } catch (err) {
    setStatus(`Invalid JSON: ${err instanceof Error ? err.message : err}`);
  }
});

el.pageImgInput.addEventListener("change", () => {
  const file = el.pageImgInput.files?.[0];
  if (!file) return;
  if (localPageImageUrl) URL.revokeObjectURL(localPageImageUrl);
  localPageImageUrl = URL.createObjectURL(file);
  renderPageImage();
  setStatus(`Previewing local image '${file.name}'.`);
});

el.btnPrevPage.addEventListener("click", () => {
  if (currentPage > 1) {
    currentPage--;
    selectedIndex = -1;
    localPageImageUrl = null;
    renderAll();
  }
});
el.btnNextPage.addEventListener("click", () => {
  const maxP = Number(manifest?.page_count) || 1;
  if (currentPage < maxP) {
    currentPage++;
    selectedIndex = -1;
    localPageImageUrl = null;
    renderAll();
  }
});
el.pageSelect.addEventListener("change", () => {
  currentPage = Number(el.pageSelect.value) || 1;
  selectedIndex = -1;
  localPageImageUrl = null;
  renderAll();
});

el.btnAddZone.addEventListener("click", () => addNewOverlay([0.15, 0.3, 0.35, 0.14], "hotspot-zone"));
el.btnAddHtml.addEventListener("click", () => addNewOverlay([0.1, 0.16, 0.8, 0.18], "html"));
el.btnAddGallery.addEventListener("click", () => addNewOverlay([0.12, 0.25, 0.76, 0.36], "slideshow"));
el.btnAddAnim.addEventListener("click", () => addNewOverlay([0.08, 0.08, 0.84, 0.09], "animation"));
el.btnAddVideo.addEventListener("click", () => addNewOverlay([0.1, 0.45, 0.8, 0.32], "video"));

el.pageStage.addEventListener("pointerdown", handlePointerDown);
el.pageStage.addEventListener("pointermove", handlePointerMove);
el.pageStage.addEventListener("pointerup", handlePointerUp);
el.pageStage.addEventListener("pointercancel", handlePointerUp);

el.fType.addEventListener("change", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  ov.type = el.fType.value;
  if (!ov.src) ov.src = DEFAULT_SRC[ov.type] || "inline:block";
  ov.config = ov.config || {};
  if (ov.type === "html" && !ov.config.html) ov.config.html = HTML_TEMPLATES.banner;
  if (ov.type === "animation" && !ov.config.preset) {
    ov.config.preset = "marquee";
    ov.config.text = "✨ Running Animation";
  }
  renderAll();
});
el.fPage.addEventListener("change", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  const maxP = Number(manifest?.page_count) || 1;
  ov.page = clamp(Math.round(Number(el.fPage.value) || 1), 1, maxP);
  currentPage = ov.page;
  renderAll();
});
el.fSrc.addEventListener("input", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  ov.src = el.fSrc.value.trim();
});
[el.fX, el.fY, el.fW, el.fH].forEach((input) => {
  input.addEventListener("input", () => {
    const ov = ensureOverlaysArray()[selectedIndex];
    if (!ov) return;
    ov.bbox = normalizeBbox(
      Number(el.fX.value) || 0,
      Number(el.fY.value) || 0,
      Number(el.fW.value) || 0.1,
      Number(el.fH.value) || 0.1
    );
    renderOverlayBoxes();
    renderSidebarLists();
  });
});

// Invisible Zone controls
[el.fZoneAction, el.fZoneEffect, el.fZoneLabel, el.fZoneColor, el.fZoneTarget, el.fZoneBody].forEach((inp) => {
  inp.addEventListener("input", () => {
    const ov = ensureOverlaysArray()[selectedIndex];
    if (!ov) return;
    const action = el.fZoneAction.value;
    const cfg = {
      ...(ov.config || {}),
      action,
      effect: el.fZoneEffect.value,
      label: el.fZoneLabel.value.trim(),
      title: el.fZoneLabel.value.trim() || "Interactive area",
      accent: el.fZoneColor.value,
    };
    const tgt = el.fZoneTarget.value.trim();
    if (action === "goto") {
      cfg.targetPage = Math.max(1, parseInt(tgt, 10) || 1);
      delete cfg.copyText;
    } else if (action === "copy") {
      cfg.copyText = tgt;
      delete cfg.targetPage;
    } else {
      delete cfg.targetPage;
      delete cfg.copyText;
    }
    const bodyVal = el.fZoneBody.value;
    if (action === "popup-html") {
      cfg.html = bodyVal;
      delete cfg.body;
    } else {
      cfg.body = bodyVal;
      delete cfg.html;
    }
    ov.config = cfg;
    if (action === "popup-info" || action === "popup-html" || action === "goto" || action === "copy") {
      if (!ov.src) ov.src = "inline:zone";
    }
    el.fCfgRaw.value = JSON.stringify(ov.config, null, 2);
    renderOverlayBoxes();
    renderSidebarLists();
  });
});

// HTML editor + starter templates
el.fHtmlCode.addEventListener("input", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  ov.config = { ...(ov.config || {}), html: el.fHtmlCode.value };
  el.fCfgRaw.value = JSON.stringify(ov.config, null, 2);
  renderOverlayBoxes();
});
el.fHtmlBg.addEventListener("input", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  ov.config = { ...(ov.config || {}), bg: el.fHtmlBg.value.trim() || "transparent" };
  el.fCfgRaw.value = JSON.stringify(ov.config, null, 2);
  renderOverlayBoxes();
});
document.querySelectorAll("[data-tpl]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const ov = ensureOverlaysArray()[selectedIndex];
    if (!ov) return;
    const key = btn.getAttribute("data-tpl");
    const html = HTML_TEMPLATES[key];
    if (!html) return;
    el.fHtmlCode.value = html;
    ov.config = { ...(ov.config || {}), html };
    el.fCfgRaw.value = JSON.stringify(ov.config, null, 2);
    renderOverlayBoxes();
    setStatus(`Applied '${key}' HTML template.`);
  });
});

// Gallery editor
el.fGalleryLines.addEventListener("input", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  ov.config = { ...(ov.config || {}), images: parseGalleryLines(el.fGalleryLines.value) };
  el.fCfgRaw.value = JSON.stringify(ov.config, null, 2);
  renderOverlayBoxes();
});
el.fGalleryAutoplay.addEventListener("change", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  ov.config = { ...(ov.config || {}), autoplay: el.fGalleryAutoplay.checked };
  el.fCfgRaw.value = JSON.stringify(ov.config, null, 2);
});
el.fGalleryUpload.addEventListener("change", async () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  const files = [...(el.fGalleryUpload.files || [])];
  if (!ov || !files.length) return;
  const current = Array.isArray(ov.config?.images) ? [...ov.config.images] : [];
  for (const file of files) {
    try {
      const uri = await fileToCompactWebpDataUri(file);
      current.push({ src: uri, caption: file.name.replace(/\.[^.]+$/, "") });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  }
  ov.config = { ...(ov.config || {}), images: current };
  el.fGalleryUpload.value = "";
  renderAll();
  setStatus(`Added ${files.length} photo(s) to gallery (resized WebP).`);
});

// Animation controls
[el.fAnimPreset, el.fAnimSpeed, el.fAnimText, el.fAnimBg, el.fAnimAccent].forEach((inp) => {
  inp.addEventListener("input", () => {
    const ov = ensureOverlaysArray()[selectedIndex];
    if (!ov) return;
    ov.config = {
      ...(ov.config || {}),
      preset: el.fAnimPreset.value,
      speed: el.fAnimSpeed.value,
      text: el.fAnimText.value,
      bg: el.fAnimBg.value,
      accent: el.fAnimAccent.value,
    };
    el.fCfgRaw.value = JSON.stringify(ov.config, null, 2);
    renderOverlayBoxes();
  });
});

[el.fCfgTitle, el.fCfgSub, el.fCfgCta, el.fCfgAccent].forEach((input) => {
  input.addEventListener("input", syncFriendlyConfigIntoOverlay);
});
el.fCfgRaw.addEventListener("change", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  try {
    const parsed = JSON.parse(el.fCfgRaw.value || "{}");
    if (typeof parsed !== "object" || Array.isArray(parsed) || !parsed) {
      throw new Error("Config must be a JSON object.");
    }
    if (Object.keys(parsed).length) ov.config = parsed;
    else delete ov.config;
    renderAll();
    setStatus("Applied raw JSON config.");
  } catch (err) {
    setStatus(`Config JSON error: ${err instanceof Error ? err.message : err}`);
  }
});

el.btnDelete.addEventListener("click", () => {
  const overlays = ensureOverlaysArray();
  if (selectedIndex < 0 || selectedIndex >= overlays.length) return;
  overlays.splice(selectedIndex, 1);
  selectedIndex = -1;
  renderAll();
  setStatus("Deleted container.");
});

// Live preview directly in the Flipbook Viewer without replacing files first!
el.btnLivePreview.addEventListener("click", () => {
  if (!manifest || !currentSlug) {
    setStatus("Select a book first to preview.");
    return;
  }
  const overlays = ensureOverlaysArray();
  try {
    localStorage.setItem(`flipbook-editor-draft-${currentSlug}`, JSON.stringify({ overlays }));
    const target = `../viewer/?book=${encodeURIComponent(currentSlug)}&draft=1#page=${currentPage}`;
    window.open(target, "_blank", "noopener");
    setStatus(`Opened live preview of '${currentSlug}' on page ${currentPage}.`);
  } catch (err) {
    setStatus(`Could not save preview draft (try fewer inline photos): ${err instanceof Error ? err.message : err}`);
  }
});

function openNextStepsModal() {
  const slug = currentSlug || manifest?.slug || "my-book";
  const pathStr = `e:\\Flipbook\\books\\${slug}\\manifest.json`;
  const gitCmd =
    `git add -f books/${slug}/manifest.json\n` +
    `git commit -m "chore(book): update overlays for ${slug}"\n` +
    `git push origin main`;
  const liveUrl = `https://flipbook.ramesh13.online/viewer/?book=${encodeURIComponent(slug)}`;
  const offlineCmd = `e:\\Flipbook\\.venv\\Scripts\\flipbook.exe export-single ${slug}`;

  el.nsSlug.textContent = slug;
  el.nsPath.textContent = pathStr;
  el.nsGitCmd.textContent = gitCmd;
  el.nsLiveUrl.textContent = liveUrl;
  el.nsOpenLink.href = liveUrl;
  el.nsOfflineCmd.textContent = offlineCmd;
  el.nsClearDraft.checked = false;
  el.nsModal.hidden = false;
}

function closeNextStepsModal() {
  if (el.nsClearDraft.checked && currentSlug) {
    try {
      localStorage.removeItem(`flipbook-editor-draft-${currentSlug}`);
    } catch {
      // Ignore storage errors
    }
  }
  el.nsModal.hidden = true;
}

el.btnDownload.addEventListener("click", () => {
  if (!manifest) {
    setStatus("Load a book or manifest.json first.");
    return;
  }
  const blob = new Blob([JSON.stringify(manifest, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "manifest.json";
  a.click();
  URL.revokeObjectURL(url);
  setStatus(`Downloaded manifest.json for '${currentSlug || manifest.slug}'. Follow the steps on screen to publish.`);
  openNextStepsModal();
});

el.btnShowSteps.addEventListener("click", () => openNextStepsModal());
el.btnCloseSteps.addEventListener("click", () => closeNextStepsModal());
el.btnDoneSteps.addEventListener("click", () => closeNextStepsModal());
el.nsModal.addEventListener("click", (e) => {
  if (e.target === el.nsModal) closeNextStepsModal();
});
document.querySelectorAll(".ns-copy").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const targetId = btn.getAttribute("data-copy-target");
    const targetEl = targetId ? document.getElementById(targetId) : null;
    if (!targetEl) return;
    const text = targetEl.textContent || "";
    try {
      await navigator.clipboard.writeText(text);
      const orig = btn.textContent;
      btn.textContent = "Copied!";
      window.setTimeout(() => { btn.textContent = orig; }, 1200);
    } catch {
      setStatus("Could not access clipboard — please select and copy manually.");
    }
  });
});

el.btnCopyJson.addEventListener("click", async () => {
  if (!manifest) return;
  await navigator.clipboard.writeText(JSON.stringify(manifest, null, 2) + "\n");
  setStatus("Copied full manifest.json to clipboard.");
});

el.btnCopyCli.addEventListener("click", async () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) {
    setStatus("Select a container first to copy its CLI command.");
    return;
  }
  await navigator.clipboard.writeText(buildCliCommand(ov));
  setStatus("Copied `flipbook add-overlay` command.");
});

el.btnTheme.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  runVenomThemeTransition(next, el.btnTheme, (theme) => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("flipbook-theme", theme);
  });
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && el.nsModal && !el.nsModal.hidden) {
    closeNextStepsModal();
    return;
  }
  if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
  const overlays = ensureOverlaysArray();
  const ov = overlays[selectedIndex];
  if (!ov) return;

  if (e.key === "Delete" || e.key === "Backspace") {
    overlays.splice(selectedIndex, 1);
    selectedIndex = -1;
    renderAll();
    setStatus("Deleted selected container.");
    return;
  }
  const step = e.shiftKey ? 0.05 : 0.01;
  const [x, y, w, h] = ov.bbox;
  if (e.key === "ArrowLeft") ov.bbox = normalizeBbox(x - step, y, w, h);
  else if (e.key === "ArrowRight") ov.bbox = normalizeBbox(x + step, y, w, h);
  else if (e.key === "ArrowUp") ov.bbox = normalizeBbox(x, y - step, w, h);
  else if (e.key === "ArrowDown") ov.bbox = normalizeBbox(x, y + step, w, h);
  else return;
  e.preventDefault();
  renderAll();
});

init();
