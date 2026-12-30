/**
 * Visual Drag-and-Drop Overlay Editor (`/editor/`).
 * Draws, moves, resizes normalized [x, y, w, h] overlays on any book page
 * and exports a valid `manifest.json` (schema v1.1) — zero uploads, zero CDN.
 */

const BOOKS_BASE_URL = "../books";

const TYPE_COLORS = {
  hotspot: "#ec4899",
  video: "#ef4444",
  gif: "#f59e0b",
  audio: "#14b8a6",
  "link-card": "#10b981",
  slideshow: "#8b5cf6",
  chart: "#3b82f6",
  table: "#06b6d4",
  globe: "#6366f1",
};

const DEFAULT_SRC = {
  hotspot: "https://flipbook.ramesh13.online/library/",
  video: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
  gif: "media/demo-anim.gif",
  audio: "media/demo-chime.wav",
  "link-card": "https://example.com",
  slideshow: "data/slideshow.json",
  chart: "data/sales.json",
  table: "data/table.json",
  globe: "data/regions.json",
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
  btnAddQuick: document.getElementById("btn-add-quick"),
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
  fCfgTitle: document.getElementById("f-cfg-title"),
  fCfgSub: document.getElementById("f-cfg-sub"),
  fCfgCta: document.getElementById("f-cfg-cta"),
  fCfgAccent: document.getElementById("f-cfg-accent"),
  fCfgRaw: document.getElementById("f-cfg-raw"),
  btnDownload: document.getElementById("btn-download"),
  btnCopyJson: document.getElementById("btn-copy-json"),
  btnCopyCli: document.getElementById("btn-copy-cli"),
};

let manifest = null;
let currentSlug = "";
let currentPage = 1;
let selectedIndex = -1; // index into manifest.features.overlays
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

    const label = document.createElement("span");
    label.className = "ed-box-label";
    label.textContent = ov.config?.title ? `${ov.type}: ${ov.config.title}` : ov.type;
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
    p.textContent = "No overlays on this page. Drag on the canvas or click “+ Add Box”.";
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
  el.fType.value = ov.type || "hotspot";
  el.fPage.value = String(ov.page || currentPage);
  el.fSrc.value = ov.src || "";
  const [x, y, w, h] = ov.bbox || [0.1, 0.1, 0.25, 0.12];
  el.fX.value = round4(x);
  el.fY.value = round4(y);
  el.fW.value = round4(w);
  el.fH.value = round4(h);

  const cfg = ov.config && typeof ov.config === "object" ? ov.config : {};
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

function addNewOverlay(bbox, type = "hotspot") {
  if (!manifest) {
    setStatus("Load a book or manifest.json first.");
    return;
  }
  const overlays = ensureOverlaysArray();
  const next = {
    page: currentPage,
    type,
    src: DEFAULT_SRC[type] || "data/item.json",
    bbox: normalizeBbox(...bbox),
    config: { title: `New ${type}` },
  };
  overlays.push(next);
  selectedIndex = overlays.length - 1;
  renderAll();
  setStatus(`Added ${type} overlay on page ${currentPage}.`);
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

  // Empty area → draw new overlay box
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
    // Ignore if capture was already released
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
      addNewOverlay([x, y, w, h], el.fType.value || "hotspot");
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
    if (["bar", "line", "donut"].includes(acc.toLowerCase())) {
      cfg.chartType = acc.toLowerCase();
    } else {
      cfg.accent = acc;
    }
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

function buildCliCommand(ov) {
  const slug = currentSlug || manifest?.slug || "my-book";
  const bbox = (ov.bbox || [0.1, 0.1, 0.25, 0.12]).join(",");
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
    setStatus(`Loaded '${slug}'. ${ensureOverlaysArray().length} existing overlay(s).`);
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
el.btnAddQuick.addEventListener("click", () => {
  addNewOverlay([0.12, 0.2, 0.4, 0.16], el.fType.value || "hotspot");
});

el.pageStage.addEventListener("pointerdown", handlePointerDown);
el.pageStage.addEventListener("pointermove", handlePointerMove);
el.pageStage.addEventListener("pointerup", handlePointerUp);
el.pageStage.addEventListener("pointercancel", handlePointerUp);

el.fType.addEventListener("change", () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) return;
  ov.type = el.fType.value;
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
  setStatus("Deleted overlay.");
});

el.btnDownload.addEventListener("click", () => {
  if (!manifest) {
    setStatus("Nothing to download yet.");
    return;
  }
  const blob = new Blob([JSON.stringify(manifest, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "manifest.json";
  a.click();
  URL.revokeObjectURL(url);
  setStatus(`Downloaded manifest.json for '${currentSlug || manifest.slug}'.`);
});

el.btnCopyJson.addEventListener("click", async () => {
  if (!manifest) return;
  await navigator.clipboard.writeText(JSON.stringify(manifest, null, 2) + "\n");
  setStatus("Copied full manifest.json to clipboard.");
});

el.btnCopyCli.addEventListener("click", async () => {
  const ov = ensureOverlaysArray()[selectedIndex];
  if (!ov) {
    setStatus("Select an overlay box first to copy its CLI command.");
    return;
  }
  await navigator.clipboard.writeText(buildCliCommand(ov));
  setStatus("Copied `flipbook add-overlay` command.");
});

el.btnTheme.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("flipbook-theme", next);
});

window.addEventListener("keydown", (e) => {
  if (["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
  const overlays = ensureOverlaysArray();
  const ov = overlays[selectedIndex];
  if (!ov) return;

  if (e.key === "Delete" || e.key === "Backspace") {
    overlays.splice(selectedIndex, 1);
    selectedIndex = -1;
    renderAll();
    setStatus("Deleted selected overlay.");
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
