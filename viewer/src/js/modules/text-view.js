/**
 * Optional Module (B2): Accessible, resizable, high-contrast, dyslexia-friendly Text View.
 * Lazy-loaded ONLY when `manifest.features.text_view === true`.
 */
const PREFS_KEY = "flipbook-textview-v1";

const DEFAULT_PREFS = {
  fontSize: 18,
  lineHeight: "relaxed", // "normal" | "relaxed" | "wide"
  theme: "dark-hc", // "dark-hc" | "sepia" | "light-hc"
  dyslexia: false,
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return { ...DEFAULT_PREFS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage limits
  }
}

export class TextViewController {
  constructor({ overlayEl, getEntriesForPages, onNavigate, onClose }) {
    this.overlayEl = overlayEl;
    this.getEntriesForPages = getEntriesForPages;
    this.onNavigate = onNavigate;
    this.onClose = onClose || (() => {});
    this.prefs = loadPrefs();
    this.currentPages = [1];
    this.pageCount = 1;

    this._renderShell();
  }

  _renderShell() {
    this.overlayEl.innerHTML = `
      <div class="tv-panel" role="dialog" aria-modal="true" aria-label="Accessible text reading view">
        <div class="tv-toolbar">
          <div class="tv-nav">
            <button type="button" class="icon-btn" data-tv="prev" aria-label="Previous page">←</button>
            <span class="tv-page-label" data-tv="label">Page 1</span>
            <button type="button" class="icon-btn" data-tv="next" aria-label="Next page">→</button>
          </div>
          <div class="tv-controls">
            <button type="button" class="tv-chip" data-tv="smaller" aria-label="Decrease text size">A−</button>
            <span class="tv-size" data-tv="size">18px</span>
            <button type="button" class="tv-chip" data-tv="larger" aria-label="Increase text size">A+</button>
            <select class="ra-select" data-tv="theme" aria-label="Contrast theme">
              <option value="dark-hc">High Contrast Dark</option>
              <option value="sepia">Warm Sepia</option>
              <option value="light-hc">High Contrast Light</option>
            </select>
            <select class="ra-select" data-tv="leading" aria-label="Line spacing">
              <option value="normal">Normal spacing</option>
              <option value="relaxed">Relaxed spacing</option>
              <option value="wide">Wide spacing</option>
            </select>
            <button type="button" class="tv-chip" data-tv="dyslexia" aria-pressed="false">Dyslexia-friendly</button>
            <button type="button" class="icon-btn" data-tv="close" aria-label="Close text view">×</button>
          </div>
        </div>
        <div class="tv-scroll">
          <article class="tv-article" data-tv="article" tabindex="0"></article>
        </div>
      </div>
    `;

    this.panel = this.overlayEl.querySelector(".tv-panel");
    this.labelEl = this.overlayEl.querySelector("[data-tv='label']");
    this.sizeEl = this.overlayEl.querySelector("[data-tv='size']");
    this.themeSel = this.overlayEl.querySelector("[data-tv='theme']");
    this.leadingSel = this.overlayEl.querySelector("[data-tv='leading']");
    this.dyslexiaBtn = this.overlayEl.querySelector("[data-tv='dyslexia']");
    this.articleEl = this.overlayEl.querySelector("[data-tv='article']");

    this.overlayEl.querySelector("[data-tv='prev']").addEventListener("click", () => this.onNavigate(-1));
    this.overlayEl.querySelector("[data-tv='next']").addEventListener("click", () => this.onNavigate(1));
    this.overlayEl.querySelector("[data-tv='close']").addEventListener("click", () => this.close());
    this.overlayEl.querySelector("[data-tv='smaller']").addEventListener("click", () => {
      this.prefs.fontSize = Math.max(14, this.prefs.fontSize - 2);
      savePrefs(this.prefs);
      this._applyPrefs();
    });
    this.overlayEl.querySelector("[data-tv='larger']").addEventListener("click", () => {
      this.prefs.fontSize = Math.min(32, this.prefs.fontSize + 2);
      savePrefs(this.prefs);
      this._applyPrefs();
    });
    this.themeSel.addEventListener("change", () => {
      this.prefs.theme = this.themeSel.value;
      savePrefs(this.prefs);
      this._applyPrefs();
    });
    this.leadingSel.addEventListener("change", () => {
      this.prefs.lineHeight = this.leadingSel.value;
      savePrefs(this.prefs);
      this._applyPrefs();
    });
    this.dyslexiaBtn.addEventListener("click", () => {
      this.prefs.dyslexia = !this.prefs.dyslexia;
      savePrefs(this.prefs);
      this._applyPrefs();
    });

    this._applyPrefs();
  }

  _applyPrefs() {
    this.panel.dataset.tvTheme = this.prefs.theme;
    this.panel.dataset.tvDyslexia = String(this.prefs.dyslexia);
    this.articleEl.style.fontSize = `${this.prefs.fontSize}px`;
    const leadingMap = { normal: "1.5", relaxed: "1.85", wide: "2.25" };
    this.articleEl.style.lineHeight = leadingMap[this.prefs.lineHeight] || "1.85";
    this.sizeEl.textContent = `${this.prefs.fontSize}px`;
    this.themeSel.value = this.prefs.theme;
    this.leadingSel.value = this.prefs.lineHeight;
    this.dyslexiaBtn.setAttribute("aria-pressed", String(this.prefs.dyslexia));
    this.dyslexiaBtn.classList.toggle("is-active", this.prefs.dyslexia);
  }

  async open(pages, pageCount) {
    this.pageCount = pageCount;
    this.overlayEl.hidden = false;
    await this.update(pages);
    this.articleEl.focus();
  }

  async update(pages) {
    this.currentPages = pages;
    this.labelEl.textContent =
      pages.length === 2
        ? `Pages ${pages[0]}–${pages[1]} of ${this.pageCount}`
        : `Page ${pages[0]} of ${this.pageCount}`;

    const entries = await this.getEntriesForPages(pages);
    this.articleEl.innerHTML = "";
    for (const entry of entries) {
      const section = document.createElement("section");
      section.className = "tv-page-section";

      const heading = document.createElement("header");
      heading.className = "tv-page-head";
      const h2 = document.createElement("h2");
      h2.textContent = `Page ${entry.page}`;
      heading.appendChild(h2);

      if (entry.source === "ocr") {
        const badge = document.createElement("span");
        badge.className = "tv-ocr-badge";
        badge.textContent = "OCR extracted";
        heading.appendChild(badge);
      }

      section.appendChild(heading);

      const text = (entry.text || "").trim();
      if (!text) {
        const empty = document.createElement("p");
        empty.className = "tv-empty";
        empty.textContent = "No selectable text found on this page.";
        section.appendChild(empty);
      } else {
        for (const para of text.split(/\n+/)) {
          const p = document.createElement("p");
          p.textContent = para.trim();
          if (p.textContent) section.appendChild(p);
        }
      }
      this.articleEl.appendChild(section);
    }
  }

  close() {
    this.overlayEl.hidden = true;
    this.onClose();
  }
}
