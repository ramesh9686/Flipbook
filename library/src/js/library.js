/**
 * `/library/` controller: loads `books/index.json`, groups & filters by Category,
 * supports search, 1,000-book instanced demo mode with realistic named categories,
 * automatic WebGL/reduced-motion 2D fallback, shelf-wing pagination, and reader overlay.
 */
import { runVenomThemeTransition } from "../../../viewer/src/js/theme-transition.js";
import { renderGrid2D } from "./grid2d.js";

const BOOKS_BASE_URL = "../books";
const WING_SIZE = 40;
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function parseShelfParams() {
  const params = new URLSearchParams(window.location.search);
  const client = (params.get("client") || "").trim();
  const title = (params.get("title") || "").trim();
  const category = (params.get("category") || "").trim();
  const accentRaw = (params.get("accent") || "").trim();
  const accent = HEX_COLOR_RE.test(accentRaw) ? accentRaw : "";
  const booksRaw = (params.get("books") || "").trim();
  const allowSlugs = booksRaw
    ? new Set(booksRaw.split(",").map((s) => s.trim()).filter(Boolean))
    : null;
  return {
    client,
    title,
    category,
    accent,
    allowSlugs,
    isBranded: Boolean(client || title || allowSlugs),
  };
}

function hexToRgba(hex, alpha = 0.18) {
  let clean = hex.replace("#", "");
  if (clean.length === 3) clean = clean.split("").map((c) => c + c).join("");
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const shelfParams = parseShelfParams();

const el = {
  stage3d: document.getElementById("stage-3d"),
  stage2d: document.getElementById("stage-2d"),
  grid2d: document.getElementById("grid-2d"),
  count: document.getElementById("lib-count"),
  search: document.getElementById("lib-search"),
  btnDeepSearch: document.getElementById("btn-deep-search"),
  tagBar: document.getElementById("tag-bar"),
  btnSim1000: document.getElementById("btn-sim-1000"),
  btnMode3d: document.getElementById("btn-mode-3d"),
  btnMode2d: document.getElementById("btn-mode-2d"),
  btnTheme: document.getElementById("btn-theme"),
  tooltip: document.getElementById("book-tooltip"),
  btnPrevWing: document.getElementById("btn-prev-wing"),
  btnNextWing: document.getElementById("btn-next-wing"),
  wingLabel: document.getElementById("wing-label"),
  fpsBadge: document.getElementById("fps-badge"),
  emptyNotice: document.getElementById("empty-notice"),
  emptyText: document.getElementById("empty-text"),
  readerModal: document.getElementById("reader-modal"),
  readerTitle: document.getElementById("reader-title"),
  readerFrame: document.getElementById("reader-frame"),
  readerFullLink: document.getElementById("reader-full-link"),
  btnCloseReader: document.getElementById("btn-close-reader"),
};

let realBooks = [];
let simMode = false;
let deepSearch = false;
const searchCache = new Map();
let activeCategory = "all";
let currentWing = 0;
let mode = "3d";
let room3d = null;
let filteredBooks = [];

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const DEMO_CATEGORIES = [
  { name: "Catalogues", prefixes: ["Product Catalogue", "Seasonal Lookbook", "Equipment Guide", "Furniture Collection"], accent: "#3b82f6", bg: "#0f172a" },
  { name: "Reports", prefixes: ["Annual Report", "Financial Summary", "Impact Study", "Market Analysis"], accent: "#10b981", bg: "#064e3b" },
  { name: "Guides", prefixes: ["Onboarding Handbook", "Brand Guidelines", "Field Manual", "Developer Guide"], accent: "#f59e0b", bg: "#1c1917" },
  { name: "Brochures", prefixes: ["Company Brochure", "Event Flyer", "Hospitality Overview", "Travel Guide"], accent: "#06b6d4", bg: "#083344" },
  { name: "Portfolios", prefixes: ["Design Portfolio", "Architecture Showcase", "Client Case Study", "Studio Reel Book"], accent: "#8b5cf6", bg: "#1e1b4b" },
  { name: "Magazines", prefixes: ["Design Digest", "Creator Monthly", "Architecture Review", "Tech Journal"], accent: "#f43f5e", bg: "#31102a" },
  { name: "Presentations", prefixes: ["Pitch Deck", "Keynote Slides", "Product Roadmap", "Quarterly Review"], accent: "#6366f1", bg: "#172554" },
];

function generateSyntheticBooks(baseBooks, count = 1000) {
  const out = [...baseBooks];
  for (let i = baseBooks.length + 1; i <= count; i++) {
    const cat = DEMO_CATEGORIES[i % DEMO_CATEGORIES.length];
    const prefix = cat.prefixes[Math.floor(i / DEMO_CATEGORIES.length) % cat.prefixes.length];
    const vol = Math.floor(i / (DEMO_CATEGORIES.length * cat.prefixes.length)) + 1;
    out.push({
      slug: "demo-book",
      title: `${prefix} · Vol. ${vol}`,
      category: cat.name,
      page_count: 12 + (i % 180),
      page_w: 595,
      page_h: 842,
      cover_thumb: baseBooks[0]?.cover_thumb || "",
      accent_color: cat.accent,
      bg_color: cat.bg,
      tags: [cat.name.toLowerCase()],
      isSynthetic: true,
    });
  }
  return out;
}

function getAllBooks() {
  return simMode ? generateSyntheticBooks(realBooks, 1000) : realBooks;
}

async function ensureSearchCache() {
  for (const book of realBooks) {
    if (book.isSynthetic || book.isLocal || searchCache.has(book.slug)) continue;
    try {
      const res = await fetch(`${BOOKS_BASE_URL}/${book.slug}/search.json`);
      if (!res.ok) continue;
      const entries = await res.json();
      const joined = entries
        .map((e) => `p${e.page}: ${String(e.text || "")}`)
        .join(" ")
        .toLowerCase();
      searchCache.set(book.slug, joined);
    } catch {
      searchCache.set(book.slug, "");
    }
  }
}

async function applyFilters() {
  const query = el.search.value.trim().toLowerCase();
  if (deepSearch && query.length >= 2) {
    await ensureSearchCache();
  }
  const source = getAllBooks();
  filteredBooks = source.filter((book) => {
    const cat = book.category || "General";
    const catMatch = activeCategory === "all" || cat === activeCategory;
    if (!catMatch) return false;
    if (!query) return true;
    const hay = `${book.title} ${cat} ${book.slug} ${(book.tags || []).join(" ")}`.toLowerCase();
    if (hay.includes(query)) return true;
    if (deepSearch && searchCache.has(book.slug)) {
      return searchCache.get(book.slug).includes(query);
    }
    return false;
  });
  currentWing = 0;
  renderCurrentView();
}

function renderCategories() {
  const counts = new Map();
  const source = getAllBooks();
  for (const book of source) {
    const cat = book.category || "General";
    counts.set(cat, (counts.get(cat) || 0) + 1);
  }
  const names = [...counts.keys()].sort((a, b) => a.localeCompare(b));

  el.tagBar.innerHTML = "";
  const items = [["all", source.length], ...names.map((n) => [n, counts.get(n)])];
  for (const [name, num] of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tag-pill";
    btn.classList.toggle("is-active", name === activeCategory);
    btn.textContent = name === "all" ? `All (${num})` : `${name} (${num})`;
    btn.addEventListener("click", () => {
      activeCategory = name;
      renderCategories();
      applyFilters();
    });
    el.tagBar.appendChild(btn);
  }
}

function openBookReader(book) {
  const url = book.isLocal
    ? `../viewer/?preview=local&slug=${encodeURIComponent(book.slug)}&embed=1`
    : `../viewer/?book=${encodeURIComponent(book.slug)}&embed=1`;
  const fullUrl = book.isLocal
    ? `../viewer/?preview=local&slug=${encodeURIComponent(book.slug)}`
    : `../viewer/?book=${encodeURIComponent(book.slug)}`;
  el.readerTitle.textContent = `${book.title} — ${book.category || "General"}`;
  el.readerFrame.src = url;
  el.readerFullLink.href = fullUrl;
  el.readerModal.hidden = false;
  room3d?.setPaused(true);
}

function closeBookReader() {
  el.readerModal.hidden = true;
  el.readerFrame.src = "about:blank";
  room3d?.setPaused(false);
}

async function ensureRoom3D() {
  if (room3d) return room3d;
  const mod = await import("./room3d.js");
  if (!mod.detectWebGLSupport()) {
    mode = "2d";
    el.fpsBadge.textContent = "No WebGL → 2D";
    return null;
  }
  room3d = new mod.LibraryRoom3D({
    container: el.stage3d,
    booksBaseUrl: BOOKS_BASE_URL,
    onSelectBook: (book) => openBookReader(book),
    onHoverBook: (book, x, y) => {
      if (!book) {
        el.tooltip.hidden = true;
        return;
      }
      el.tooltip.innerHTML = "";
      const st = document.createElement("strong");
      st.textContent = book.title;
      const sp = document.createElement("span");
      sp.textContent = `${book.category || "General"} · ${book.page_count} pages · Click to open`;
      el.tooltip.append(st, sp);
      el.tooltip.style.left = `${x + 14}px`;
      el.tooltip.style.top = `${y + 14}px`;
      el.tooltip.hidden = false;
    },
    onFps: (fps) => {
      el.fpsBadge.textContent = `${fps} fps`;
    },
  });
  room3d.setTheme(document.documentElement.dataset.theme);
  return room3d;
}

async function renderCurrentView() {
  const totalBooks = filteredBooks.length;
  const totalWings = Math.max(1, Math.ceil(totalBooks / WING_SIZE));
  currentWing = Math.max(0, Math.min(totalWings - 1, currentWing));
  const start = currentWing * WING_SIZE;
  const wingBooks = filteredBooks.slice(start, start + WING_SIZE);

  const labelSuffix = activeCategory === "all" ? "" : ` in ${activeCategory}`;
  el.count.textContent = `${totalBooks.toLocaleString()} book${totalBooks === 1 ? "" : "s"}${labelSuffix}`;
  el.wingLabel.textContent = `Shelf ${currentWing + 1} / ${totalWings}`;
  el.btnPrevWing.disabled = currentWing <= 0;
  el.btnNextWing.disabled = currentWing >= totalWings - 1;
  el.emptyNotice.hidden = totalBooks > 0;

  el.btnMode3d.classList.toggle("is-active", mode === "3d");
  el.btnMode3d.setAttribute("aria-pressed", String(mode === "3d"));
  el.btnMode2d.classList.toggle("is-active", mode === "2d");
  el.btnMode2d.setAttribute("aria-pressed", String(mode === "2d"));

  if (mode === "3d") {
    const engine = await ensureRoom3D();
    if (engine) {
      el.stage3d.hidden = false;
      el.stage2d.hidden = true;
      engine.setPaused(false);
      engine.renderWing(wingBooks, totalBooks);
      return;
    }
  }

  el.stage3d.hidden = true;
  el.stage2d.hidden = false;
  el.tooltip.hidden = true;
  room3d?.setPaused(true);
  if (el.fpsBadge.textContent !== "No WebGL → 2D") el.fpsBadge.textContent = "2D Grid";
  renderGrid2D(el.grid2d, wingBooks, {
    booksBaseUrl: BOOKS_BASE_URL,
    onSelect: (book) => openBookReader(book),
  });
}

async function init() {
  const savedTheme = localStorage.getItem("flipbook-theme");
  document.documentElement.dataset.theme = savedTheme === "light" ? "light" : "dark";
  if (reducedMotion) mode = "2d";

  // Branded Mini-Shelf URL customization (?client=, ?title=, ?category=, ?accent=, ?books=)
  const headingEl = document.querySelector(".lib-brand h1");
  if (shelfParams.accent) {
    document.documentElement.style.setProperty("--accent", shelfParams.accent);
    document.documentElement.style.setProperty("--accent-soft", hexToRgba(shelfParams.accent, 0.18));
  }
  if (shelfParams.title && headingEl) {
    headingEl.textContent = shelfParams.title;
    document.title = shelfParams.title;
  } else if (shelfParams.client && headingEl) {
    const label = `${shelfParams.client} Publications`;
    headingEl.textContent = label;
    document.title = label;
  } else if (shelfParams.category && headingEl) {
    headingEl.textContent = `${shelfParams.category} Shelf`;
    document.title = `${shelfParams.category} — Flipbook Library`;
  }
  if (shelfParams.isBranded && el.btnSim1000) {
    el.btnSim1000.hidden = true;
  }

  try {
    const res = await fetch(`${BOOKS_BASE_URL}/index.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    realBooks = Array.isArray(data.books) ? data.books : [];
  } catch (err) {
    realBooks = [];
    el.emptyText.textContent = `Could not load books/index.json (${err instanceof Error ? err.message : err}). Run \`flipbook index\`.`;
  }

  if (shelfParams.allowSlugs) {
    realBooks = realBooks.filter((b) => shelfParams.allowSlugs.has(b.slug));
  }

  // Merge zero-upload books saved in this browser via `/make/` (IndexedDB)
  // Skip local device books when showing a curated/branded client shelf URL.
  if (!shelfParams.isBranded) {
    try {
      const { listLocalBooks } = await import("../../../viewer/src/js/modules/local-preview.js");
      const localRows = await listLocalBooks();
      const serverSlugs = new Set(realBooks.map((b) => b.slug));
      const localEntries = localRows
        .filter((row) => row.manifest && !serverSlugs.has(row.slug))
        .map((row) => {
          const m = row.manifest;
          const thumbBlob = row.thumbsBlobs?.["1"] || row.pagesBlobs?.["1"] || null;
          return {
            slug: row.slug,
            title: m.title || row.slug,
            category: "My Local Books",
            page_count: m.page_count || 0,
            page_w: m.page_w || 595,
            page_h: m.page_h || 842,
            cover_thumb_url: thumbBlob ? URL.createObjectURL(thumbBlob) : null,
            accent_color: m.branding?.accent_color || "#10b981",
            bg_color: m.branding?.bg_color || "#064e3b",
            tags: ["local", "on-device"],
            isLocal: true,
          };
        });
      realBooks = [...localEntries, ...realBooks];
    } catch {
      // IndexedDB unavailable (e.g. strict private browsing); ignore gracefully
    }
  }

  // Pre-select ?category= (case-insensitive match against loaded books)
  if (shelfParams.category) {
    const wanted = shelfParams.category.toLowerCase();
    const match = realBooks.find((b) => String(b.category || "General").toLowerCase() === wanted);
    activeCategory = match ? match.category : shelfParams.category;
  }

  renderCategories();
  applyFilters();
}

// Events
el.search.addEventListener("input", () => applyFilters());
el.btnDeepSearch?.addEventListener("click", () => {
  deepSearch = !deepSearch;
  el.btnDeepSearch.setAttribute("aria-pressed", String(deepSearch));
  applyFilters();
});
el.btnPrevWing.addEventListener("click", () => {
  if (currentWing > 0) {
    currentWing--;
    renderCurrentView();
  }
});
el.btnNextWing.addEventListener("click", () => {
  currentWing++;
  renderCurrentView();
});
el.btnMode3d.addEventListener("click", () => {
  mode = "3d";
  renderCurrentView();
});
el.btnMode2d.addEventListener("click", () => {
  mode = "2d";
  renderCurrentView();
});
el.btnSim1000.addEventListener("click", () => {
  simMode = !simMode;
  el.btnSim1000.setAttribute("aria-pressed", String(simMode));
  activeCategory = "all";
  renderCategories();
  applyFilters();
});
el.btnTheme.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  runVenomThemeTransition(next, el.btnTheme, (theme) => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("flipbook-theme", theme);
    room3d?.setTheme(theme);
  });
});
el.btnCloseReader.addEventListener("click", () => closeBookReader());

window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (e.key === "Escape" && !el.readerModal.hidden) {
    closeBookReader();
    return;
  }
  if (e.key === "ArrowLeft" && !el.btnPrevWing.disabled) {
    currentWing--;
    renderCurrentView();
  }
  if (e.key === "ArrowRight" && !el.btnNextWing.disabled) {
    currentWing++;
    renderCurrentView();
  }
});

init();
