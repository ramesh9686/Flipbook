/**
 * `/library/` controller: loads `books/index.json`, supports search/tag filters,
 * 1,000-book instanced demo mode, automatic WebGL/reduced-motion 2D fallback,
 * shelf-wing pagination, and an in-page viewer overlay.
 */
import { renderGrid2D } from "./grid2d.js";

const BOOKS_BASE_URL = "../books";
const WING_SIZE = 40;

const el = {
  stage3d: document.getElementById("stage-3d"),
  stage2d: document.getElementById("stage-2d"),
  grid2d: document.getElementById("grid-2d"),
  count: document.getElementById("lib-count"),
  search: document.getElementById("lib-search"),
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
let activeTag = "all";
let currentWing = 0;
let mode = "3d"; // "3d" | "2d"
let room3d = null;
let filteredBooks = [];

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function generateSyntheticBooks(baseBooks, count = 1000) {
  const tagsPool = ["design", "report", "catalogue", "manual", "magazine", "portfolio"];
  const colors = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#f43f5e", "#06b6d4"];
  const bgs = ["#0f172a", "#172554", "#064e3b", "#31102a", "#1e1b4b", "#1c1917"];
  const out = [...baseBooks];
  for (let i = baseBooks.length + 1; i <= count; i++) {
    out.push({
      slug: `demo-book`, // Clicking any demo volume opens the real demo-book
      title: `Archive Volume ${String(i).padStart(4, "0")}`,
      page_count: 12 + (i % 180),
      page_w: 595,
      page_h: 842,
      cover_thumb: baseBooks[0]?.cover_thumb || "",
      accent_color: colors[i % colors.length],
      bg_color: bgs[i % bgs.length],
      tags: [tagsPool[i % tagsPool.length]],
      isSynthetic: true,
    });
  }
  return out;
}

function getAllBooks() {
  return simMode ? generateSyntheticBooks(realBooks, 1000) : realBooks;
}

function applyFilters() {
  const query = el.search.value.trim().toLowerCase();
  const source = getAllBooks();
  filteredBooks = source.filter((book) => {
    const tagMatch = activeTag === "all" || (book.tags || []).includes(activeTag);
    if (!tagMatch) return false;
    if (!query) return true;
    const hay = `${book.title} ${book.slug} ${(book.tags || []).join(" ")}`.toLowerCase();
    return hay.includes(query);
  });
  currentWing = 0;
  renderCurrentView();
}

function renderTags() {
  const tags = new Set(["all"]);
  for (const book of getAllBooks()) {
    for (const t of book.tags || []) tags.add(t);
  }
  el.tagBar.innerHTML = "";
  for (const tag of [...tags].sort((a, b) => (a === "all" ? -1 : b === "all" ? 1 : a.localeCompare(b)))) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tag-pill";
    btn.classList.toggle("is-active", tag === activeTag);
    btn.textContent = tag === "all" ? "All" : `#${tag}`;
    btn.addEventListener("click", () => {
      activeTag = tag;
      renderTags();
      applyFilters();
    });
    el.tagBar.appendChild(btn);
  }
}

function openBookReader(book) {
  const url = `../viewer/?book=${encodeURIComponent(book.slug)}&embed=1`;
  const fullUrl = `../viewer/?book=${encodeURIComponent(book.slug)}`;
  el.readerTitle.textContent = book.title;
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
      sp.textContent = `${book.page_count} pages · Click to open`;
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

  el.count.textContent = `${totalBooks.toLocaleString()} book${totalBooks === 1 ? "" : "s"}`;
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

  // 2D fallback / explicit 2D view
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

  try {
    const res = await fetch(`${BOOKS_BASE_URL}/index.json`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    realBooks = Array.isArray(data.books) ? data.books : [];
  } catch (err) {
    realBooks = [];
    el.emptyText.textContent = `Could not load books/index.json (${err instanceof Error ? err.message : err}). Run \`flipbook index\`.`;
  }

  renderTags();
  applyFilters();
}

// Events
el.search.addEventListener("input", () => applyFilters());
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
  activeTag = "all";
  renderTags();
  applyFilters();
});
el.btnTheme.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("flipbook-theme", next);
  room3d?.setTheme(next);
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
