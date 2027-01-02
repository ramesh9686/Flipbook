import { runVenomThemeTransition } from "./theme-transition.js";

/**
 * UI helpers: theme manager, toast notifications, TOC tree, and thumbnail strip.
 */

export function initTheme(toggleBtn) {
  const root = document.documentElement;
  let theme = "dark";
  try {
    const saved = localStorage.getItem("flipbook-theme");
    if (saved === "dark" || saved === "light") {
      theme = saved;
    } else if (window.matchMedia("(prefers-color-scheme: light)").matches) {
      theme = "light";
    }
  } catch {
    theme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  const apply = (next) => {
    root.dataset.theme = next;
    try {
      localStorage.setItem("flipbook-theme", next);
    } catch {
      // Ignore storage errors
    }
    if (toggleBtn) {
      toggleBtn.setAttribute(
        "aria-label",
        next === "dark" ? "Switch to light mode" : "Switch to dark mode"
      );
      toggleBtn.setAttribute("title", next === "dark" ? "Light mode" : "Dark mode");
    }
  };

  apply(theme);

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      theme = root.dataset.theme === "dark" ? "light" : "dark";
      runVenomThemeTransition(theme, toggleBtn, apply);
    });
  }
}

let toastTimer = null;
export function showToast(message, durationMs = 2200) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("is-visible");
  }, durationMs);
}

export function renderToc(container, entries, onSelectPage) {
  container.innerHTML = "";
  if (!entries || !entries.length) {
    const empty = document.createElement("p");
    empty.className = "drawer-empty";
    empty.textContent = "This publication does not include a table of contents.";
    container.appendChild(empty);
    return;
  }

  const list = document.createElement("ul");
  list.className = "toc-list";
  for (const item of entries) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toc-item";
    btn.dataset.page = String(item.page);
    btn.dataset.level = String(Math.min(4, Math.max(1, item.level || 1)));

    const title = document.createElement("span");
    title.className = "toc-title";
    title.textContent = item.title;

    const pageLabel = document.createElement("span");
    pageLabel.className = "toc-page";
    pageLabel.textContent = String(item.page);

    btn.append(title, pageLabel);
    btn.addEventListener("click", () => onSelectPage(item.page));
    li.appendChild(btn);
    list.appendChild(li);
  }
  container.appendChild(list);
}

export function updateActiveToc(container, currentPage) {
  const buttons = container.querySelectorAll(".toc-item");
  let activeBtn = null;
  for (const btn of buttons) {
    btn.classList.remove("is-active");
    const p = Number(btn.dataset.page);
    if (p <= currentPage) activeBtn = btn;
  }
  if (activeBtn) activeBtn.classList.add("is-active");
}

export function renderThumbnails(container, { pageCount, lazyLoader, onSelectPage }) {
  container.innerHTML = "";
  const fragment = document.createDocumentFragment();
  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "thumb-card";
    btn.dataset.page = String(pageNum);
    btn.setAttribute("aria-label", `Go to page ${pageNum}`);

    const imgWrap = document.createElement("div");
    imgWrap.className = "thumb-frame";

    const img = document.createElement("img");
    img.src = lazyLoader.thumbUrl(pageNum);
    img.alt = `Thumbnail page ${pageNum}`;
    img.loading = "lazy";
    img.decoding = "async";
    imgWrap.appendChild(img);

    const num = document.createElement("span");
    num.className = "thumb-num";
    num.textContent = String(pageNum);

    btn.append(imgWrap, num);
    btn.addEventListener("click", () => onSelectPage(pageNum));
    fragment.appendChild(btn);
  }
  container.appendChild(fragment);
}

export function updateActiveThumbnail(container, visiblePages) {
  const visibleSet = new Set(visiblePages);
  let firstActive = null;
  for (const btn of container.querySelectorAll(".thumb-card")) {
    const p = Number(btn.dataset.page);
    const active = visibleSet.has(p);
    btn.classList.toggle("is-active", active);
    if (active && !firstActive) firstActive = btn;
  }
  if (firstActive && !container.closest(".thumb-rail")?.hasAttribute("hidden")) {
    firstActive.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }
}

export function renderGridOverview(container, { pageCount, lazyLoader, activePages, onSelectPage }) {
  container.innerHTML = "";
  const activeSet = new Set(activePages || []);
  const fragment = document.createDocumentFragment();
  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "grid-card";
    if (activeSet.has(pageNum)) btn.classList.add("is-active");
    btn.dataset.page = String(pageNum);
    btn.setAttribute("aria-label", `Jump to page ${pageNum}`);

    const frame = document.createElement("div");
    frame.className = "grid-frame";
    const img = document.createElement("img");
    img.src = lazyLoader.thumbUrl(pageNum);
    img.alt = `Page ${pageNum}`;
    img.loading = "lazy";
    img.decoding = "async";
    frame.appendChild(img);

    const label = document.createElement("span");
    label.className = "grid-label";
    label.textContent = `Page ${pageNum}`;

    btn.append(frame, label);
    btn.addEventListener("click", () => onSelectPage(pageNum));
    fragment.appendChild(btn);
  }
  container.appendChild(fragment);
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  textarea.remove();
  return ok;
}
