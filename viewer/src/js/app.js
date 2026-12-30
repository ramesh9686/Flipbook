/**
 * Flipbook Static Viewer — main controller with full FlipHTML5-style customization.
 * Uses StPageFlip (`window.St.PageFlip`), vanilla JS ES modules, and compiled Tailwind CSS.
 */
import { FlipAudio } from "./audio.js";
import { BookmarkStore, renderBookmarks } from "./bookmarks.js";
import { applyLanguage, t } from "./i18n.js";
import { PageLazyLoader } from "./lazy-loader.js";
import { BookSearchIndex } from "./search.js";
import {
  ACCENT_SWATCHES,
  BG_PRESETS,
  applyVisualSettings,
  getFlipDurationMs,
  loadSettings,
  resetSettings,
  saveCustomBgDataUrl,
  saveSettings,
} from "./settings.js";
import {
  copyToClipboard,
  initTheme,
  renderGridOverview,
  renderThumbnails,
  renderToc,
  showToast,
  updateActiveThumbnail,
  updateActiveToc,
} from "./ui.js";
import { ZoomPanController } from "./zoom-pan.js";

const SANITIZED_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_LINK_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);

function resolveConfig() {
  const defaults = window.FLIPBOOK_CONFIG || {
    booksBaseUrl: "../books",
    defaultBook: "sample-book",
    lazyWindow: 3,
    autoplayIntervalMs: 4200,
  };
  const params = new URLSearchParams(window.location.search);
  const rawSlug = (params.get("book") || defaults.defaultBook || "").trim();
  const baseParam = (params.get("base") || "").trim();
  const booksBaseUrl = (baseParam || defaults.booksBaseUrl || "../books").replace(/\/+$/, "");

  if (!rawSlug || !SANITIZED_SLUG_RE.test(rawSlug)) {
    throw new Error(
      `Invalid book slug "${rawSlug}". Expected lowercase letters, digits, and hyphens.`
    );
  }

  return {
    slug: rawSlug,
    booksBaseUrl,
    bookUrl: `${booksBaseUrl}/${rawSlug}`,
    lazyWindow: Number(defaults.lazyWindow) || 3,
    isEmbed: params.get("embed") === "1" || params.get("mode") === "embed",
  };
}

function parseHashPage(totalPages) {
  const match = window.location.hash.match(/^#?page=(\d+)$/i);
  if (!match) return 1;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.min(totalPages, Math.round(parsed)));
}

function safeExternalUrl(url) {
  try {
    const parsed = new URL(url);
    return SAFE_LINK_SCHEMES.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

class FlipbookApp {
  constructor() {
    this.el = {
      title: document.getElementById("book-title"),
      subtitle: document.getElementById("book-subtitle"),
      brandLogo: document.getElementById("brand-logo"),
      brandMark: document.getElementById("brand-mark"),
      progress: document.getElementById("reading-progress"),
      announcer: document.getElementById("sr-announcer"),

      zoomViewport: document.getElementById("zoom-viewport"),
      zoomTarget: document.getElementById("zoom-target"),
      bookShell: document.getElementById("book-shell"),
      paperEdgeLeft: document.getElementById("paper-edge-left"),
      paperEdgeRight: document.getElementById("paper-edge-right"),
      flipbookMount: document.getElementById("flipbook"),
      loading: document.getElementById("loading-overlay"),
      error: document.getElementById("error-overlay"),
      errorMsg: document.getElementById("error-message"),
      retryBtn: document.getElementById("btn-retry"),
      hint: document.getElementById("gesture-hint"),

      btnPrevSide: document.getElementById("btn-prev-side"),
      btnNextSide: document.getElementById("btn-next-side"),
      btnFirst: document.getElementById("btn-first"),
      btnPrev: document.getElementById("btn-prev"),
      btnNext: document.getElementById("btn-next"),
      btnLast: document.getElementById("btn-last"),
      jumpForm: document.getElementById("jump-form"),
      pageInput: document.getElementById("page-input"),
      pageTotal: document.getElementById("page-total"),

      btnThumbs: document.getElementById("btn-thumbs"),
      thumbRail: document.getElementById("thumb-rail"),
      thumbStrip: document.getElementById("thumb-strip"),

      btnZoomOut: document.getElementById("btn-zoom-out"),
      btnZoomReset: document.getElementById("btn-zoom-reset"),
      btnZoomIn: document.getElementById("btn-zoom-in"),
      btnAutoplay: document.getElementById("btn-autoplay"),
      btnSound: document.getElementById("btn-sound"),
      btnFullscreen: document.getElementById("btn-fullscreen"),
      btnShortcuts: document.getElementById("btn-shortcuts"),

      btnToc: document.getElementById("btn-toc"),
      btnBookmark: document.getElementById("btn-bookmark"),
      btnSearch: document.getElementById("btn-search"),
      btnGrid: document.getElementById("btn-grid"),
      btnReadAloud: document.getElementById("btn-read-aloud"),
      btnTextView: document.getElementById("btn-text-view"),
      btnDiff: document.getElementById("btn-diff"),
      btnPresenter: document.getElementById("btn-presenter"),
      btnNotes: document.getElementById("btn-notes"),
      readAloudBar: document.getElementById("read-aloud-bar"),
      textViewOverlay: document.getElementById("text-view-overlay"),
      drawerDiff: document.getElementById("drawer-diff"),
      diffContainer: document.getElementById("diff-container"),
      presenterBar: document.getElementById("presenter-bar"),
      drawerNotes: document.getElementById("drawer-notes"),
      notesContainer: document.getElementById("notes-container"),
      stageMain: document.getElementById("stage-main"),
      btnCopyText: document.getElementById("btn-copy-text"),
      btnDownload: document.getElementById("btn-download"),
      btnPrint: document.getElementById("btn-print"),
      btnShare: document.getElementById("btn-share"),
      btnSettings: document.getElementById("btn-settings"),
      btnZen: document.getElementById("btn-zen"),
      btnZenExit: document.getElementById("btn-zen-exit"),
      btnTheme: document.getElementById("btn-theme"),

      backdrop: document.getElementById("overlay-backdrop"),
      drawerToc: document.getElementById("drawer-toc"),
      tabToc: document.getElementById("tab-toc"),
      tabBookmarks: document.getElementById("tab-bookmarks"),
      bookmarkCount: document.getElementById("bookmark-count"),
      tocContainer: document.getElementById("toc-container"),
      bookmarksContainer: document.getElementById("bookmarks-container"),

      drawerSearch: document.getElementById("drawer-search"),
      searchInput: document.getElementById("search-input"),
      searchMeta: document.getElementById("search-meta"),
      searchResults: document.getElementById("search-results"),

      drawerSettings: document.getElementById("drawer-settings"),
      presetGrid: document.getElementById("preset-grid"),
      btnUploadBg: document.getElementById("btn-upload-bg"),
      inputUploadBg: document.getElementById("input-upload-bg"),
      btnReplayDrop: document.getElementById("btn-replay-drop"),
      selectLanguage: document.getElementById("select-language"),
      resumePill: document.getElementById("resume-pill"),
      resumeText: document.getElementById("resume-text"),
      btnResumeGo: document.getElementById("btn-resume-go"),
      btnResumeDismiss: document.getElementById("btn-resume-dismiss"),
      brandingCta: document.getElementById("branding-cta"),
      accentRow: document.getElementById("accent-row"),
      toggleLoop: document.getElementById("toggle-loop"),
      toggleLinkHints: document.getElementById("toggle-link-hints"),
      toggleSoundSetting: document.getElementById("toggle-sound-setting"),
      bookInfoList: document.getElementById("book-info-list"),
      btnResetSettings: document.getElementById("btn-reset-settings"),

      modalGrid: document.getElementById("modal-grid"),
      gridContainer: document.getElementById("grid-container"),

      modalText: document.getElementById("modal-text"),
      pageTextArea: document.getElementById("page-text-area"),
      btnQuoteCard: document.getElementById("btn-quote-card"),
      btnCopyPageText: document.getElementById("btn-copy-page-text"),

      modalShortcuts: document.getElementById("modal-shortcuts"),

      modalShare: document.getElementById("modal-share"),
      shareUrlInput: document.getElementById("share-url-input"),
      embedCodeInput: document.getElementById("embed-code-input"),
      embedWidth: document.getElementById("embed-width"),
      embedHeight: document.getElementById("embed-height"),
      embedMinimal: document.getElementById("embed-minimal"),
      shareWhatsapp: document.getElementById("share-whatsapp"),
      shareX: document.getElementById("share-x"),
      shareLinkedin: document.getElementById("share-linkedin"),
      shareEmail: document.getElementById("share-email"),
      btnCopyShare: document.getElementById("btn-copy-share"),
      btnCopyEmbed: document.getElementById("btn-copy-embed"),
      btnNativeShare: document.getElementById("btn-native-share"),
      qrSection: document.getElementById("qr-section"),
      qrPreview: document.getElementById("qr-preview"),
      qrCaption: document.getElementById("qr-caption"),
      btnQrSvg: document.getElementById("btn-qr-svg"),
      btnQrPng: document.getElementById("btn-qr-png"),
      printRoot: document.getElementById("print-root"),
    };

    this.config = null;
    this.manifest = null;
    this.embedded = window.__FLIPBOOK_EMBEDDED__ || null;
    this.pageFlip = null;
    this.lazyLoader = null;
    this.searchIndex = null;
    this.searchLoaded = false;
    this.readAloud = null;
    this.textView = null;
    this.presenter = null;
    this.readerNotes = null;
    this.bookmarks = null;
    this.pageElements = new Map();
    this.currentPage = 1;
    this.autoplayTimer = null;
    this.hintDismissed = false;
    this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.audio = new FlipAudio();
    this.settings = loadSettings();

    initTheme(this.el.btnTheme);
    this.zoomPan = new ZoomPanController({
      viewport: this.el.zoomViewport,
      target: this.el.zoomTarget,
      onChange: ({ scale }) => {
        this.el.btnZoomReset.textContent = `${Math.round(scale * 100)}%`;
      },
      getWheelMode: () => this.settings.wheelAction,
      onWheelFlip: (dir) => {
        if (dir > 0) this.nextPage();
        else this.prevPage();
      },
    });

    this._renderCustomizeControls();
    this._syncSoundButton();
    this._bindGlobalControls();

    // Invisible zone / overlay page-jump bridge
    window.addEventListener("flipbook:goto-page", (e) => {
      const target = Number(e.detail?.page);
      if (Number.isFinite(target) && target >= 1) this.goToPage(target);
    });
  }

  async start() {
    this.el.loading.hidden = false;
    this.el.error.hidden = true;
    try {
      const params = new URLSearchParams(window.location.search);
      if (this.embedded?.manifest) {
        this.config = {
          slug: this.embedded.slug || this.embedded.manifest.slug,
          booksBaseUrl: "",
          bookUrl: "",
          lazyWindow: 3,
          isEmbed: false,
        };
        this.manifest = this.embedded.manifest;
        if (Array.isArray(this.embedded.search)) {
          this.searchIndex = new BookSearchIndex(this.embedded.search);
          this.searchLoaded = true;
        }
      } else if (params.get("preview") === "local") {
        // Optional Phase C hook: load a zero-upload book straight from IndexedDB
        const { loadLocalPreview } = await import("./modules/local-preview.js");
        const localSlug = params.get("slug") || null;
        const local = await loadLocalPreview(localSlug);
        if (!local?.manifest) {
          throw new Error("No local preview found. Convert a PDF or images in /make/ first.");
        }
        const pages = {};
        const thumbs = {};
        for (const [k, blob] of Object.entries(local.pagesBlobs || {})) {
          pages[k] = URL.createObjectURL(blob);
        }
        for (const [k, blob] of Object.entries(local.thumbsBlobs || {})) {
          thumbs[k] = URL.createObjectURL(blob);
        }
        this.embedded = { slug: local.slug, manifest: local.manifest, search: local.search, pages, thumbs };
        this.config = { slug: local.slug, booksBaseUrl: "", bookUrl: "", lazyWindow: 3, isEmbed: false };
        this.manifest = local.manifest;
        if (Array.isArray(local.search)) {
          this.searchIndex = new BookSearchIndex(local.search);
          this.searchLoaded = true;
        }
      } else {
        this.config = resolveConfig();
        if (this.config.isEmbed) {
          document.body.classList.add("is-embed");
        }
        const res = await fetch(`${this.config.bookUrl}/manifest.json`, { cache: "no-cache" });
        if (!res.ok) {
          throw new Error(`Manifest request failed (${res.status} ${res.statusText}).`);
        }
        this.manifest = await res.json();

        // Instant Overlay Editor draft preview (?draft=1) — overlays stored in localStorage
        if (params.get("draft") === "1") {
          try {
            const rawDraft = localStorage.getItem(`flipbook-editor-draft-${this.config.slug}`);
            if (rawDraft) {
              const draft = JSON.parse(rawDraft);
              if (draft && Array.isArray(draft.overlays)) {
                this.manifest.schema_version = "1.1";
                this.manifest.features = {
                  ...(this.manifest.features || {}),
                  overlays: draft.overlays,
                };
              }
            }
          } catch {
            // Ignore malformed draft
          }
        }

        // Phase 2: AES-256 client-side password unlock (ONLY when flagged)
        if (this.manifest.features?.password_protected === true) {
          const sec = await import("./modules/security.js");
          this.el.loading.hidden = true;
          const decrypted = await sec.showPasswordUnlockModal({
            bookUrl: this.config.bookUrl,
            title: this.manifest.title,
          });
          this.embedded = decrypted;
          this.manifest = decrypted.manifest;
          if (Array.isArray(decrypted.search)) {
            this.searchIndex = new BookSearchIndex(decrypted.search);
            this.searchLoaded = true;
          }
          this.el.loading.hidden = false;
        }
      }
      this.bookmarks = new BookmarkStore(this.config.slug);

      applyVisualSettings(this.settings, this.manifest.branding || {});
      this._applyLogo();
      this._setupBookMetadata();
      this._buildLazyLoader();
      this._renderTocAndThumbnails();
      this._refreshBookmarksUI();
      this._renderBookInfo();
      this._initPageFlip(parseHashPage(this.manifest.page_count));
      this.el.loading.hidden = true;
      this._playDropAnimation();
      this._applyBrandingCta();
      this._maybeShowResumePill();
      applyLanguage(this.settings.language || "en");

      // Optional A1 PWA module: lazy-load ONLY when explicitly enabled in manifest.features.pwa
      if (!this.embedded && this.manifest.features?.pwa === true) {
        import("./modules/pwa.js")
          .then((mod) => mod.registerBookPwa({ bookUrl: this.config.bookUrl }))
          .catch(() => {});
      }

      // Optional B1/B2 accessibility controls: show ONLY when enabled in manifest.features
      this.el.btnReadAloud.hidden = this.manifest.features?.read_aloud !== true;
      this.el.btnTextView.hidden = this.manifest.features?.text_view !== true;

      // Optional F1/F2/F3 controls: show ONLY when enabled in manifest.features
      this.el.btnDiff.hidden = this.manifest.features?.edition_diff !== true;
      this.el.btnPresenter.hidden = this.manifest.features?.presenter_mode !== true;
      this.el.btnNotes.hidden = this.manifest.features?.reader_notes !== true;

      // Optional Phase 2 watermark overlay (ONLY when manifest.features.watermark is set)
      if (this.manifest.features?.watermark) {
        import("./modules/security.js")
          .then((sec) => sec.applyWatermark(this.el.bookShell, this.manifest.features.watermark))
          .catch(() => {});
      }

      // Optional E1/E2 live data overlays: lazy-load ONLY when declared in manifest.features.overlays
      const overlays = this.manifest.features?.overlays;
      if (Array.isArray(overlays) && overlays.length > 0) {
        const mod = window.__FLIPBOOK_OVERLAYS_MODULE__
          ? window.__FLIPBOOK_OVERLAYS_MODULE__
          : await import("./modules/overlays.js");
        mod.mountPageOverlays({
          pageElements: this.pageElements,
          overlays,
          bookUrl: this.config.bookUrl,
          embedded: this.embedded,
        });
      }
    } catch (err) {
      this.el.loading.hidden = true;
      this.el.error.hidden = false;
      this.el.errorMsg.textContent = err instanceof Error ? err.message : String(err);
    }
  }

  _applyLogo() {
    const logo = this.manifest?.branding?.logo;
    if (!logo) {
      this.el.brandLogo.hidden = true;
      this.el.brandMark.hidden = false;
      return;
    }
    const logoSrc =
      /^https?:\/\//i.test(logo) || logo.startsWith("data:")
        ? logo
        : `${this.config.bookUrl}/${logo}`;
    this.el.brandLogo.src = logoSrc;
    this.el.brandLogo.alt = this.manifest.title;
    this.el.brandLogo.hidden = false;
    this.el.brandMark.hidden = true;
  }

  _setupBookMetadata() {
    document.title = `${this.manifest.title} — Flipbook`;
    this.el.title.textContent = this.manifest.title;
    this.el.subtitle.textContent = `${this.manifest.page_count} pages`;
    this.el.pageTotal.textContent = String(this.manifest.page_count);
    this.el.pageInput.max = String(this.manifest.page_count);
    this.el.btnDownload.hidden = !this.manifest.original_pdf;
  }

  _renderBookInfo() {
    const m = this.manifest;
    if (!m) return;
    const rows = [
      ["Title", m.title],
      ["Pages", String(m.page_count)],
      ["Page size", `${m.page_w} × ${m.page_h} px`],
      ["Mixed sizes", m.has_mixed_sizes ? "Yes" : "Uniform"],
      ["Engine", m.backend || "pymupdf"],
      ["Created", (m.created || "").slice(0, 10) || "—"],
    ];
    this.el.bookInfoList.innerHTML = "";
    for (const [label, value] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      dd.title = value;
      this.el.bookInfoList.append(dt, dd);
    }
  }

  _buildLazyLoader() {
    this.lazyLoader = new PageLazyLoader({
      baseUrl: this.config.bookUrl,
      pageCount: this.manifest.page_count,
      digits: this.manifest.page_file_digits,
      windowRadius: this.config.lazyWindow,
      embedded: this.embedded,
    });
  }

  _renderTocAndThumbnails() {
    renderToc(this.el.tocContainer, this.manifest.toc || [], (page) => {
      this.goToPage(page);
      this.closeOverlays();
    });
    renderThumbnails(this.el.thumbStrip, {
      pageCount: this.manifest.page_count,
      lazyLoader: this.lazyLoader,
      onSelectPage: (page) => this.goToPage(page),
    });
  }

  _refreshBookmarksUI() {
    if (!this.bookmarks || !this.lazyLoader) return;
    const list = this.bookmarks.list();
    this.el.bookmarkCount.textContent = String(list.length);
    const isBookmarked = this.bookmarks.has(this.currentPage);
    this.el.btnBookmark.setAttribute("aria-pressed", String(isBookmarked));
    this.el.btnBookmark.title = isBookmarked ? "Remove bookmark (B)" : "Bookmark page (B)";
    renderBookmarks(this.el.bookmarksContainer, this.bookmarks, this.lazyLoader, {
      onJump: (page) => {
        this.goToPage(page);
        this.closeOverlays();
      },
      onChange: () => this._refreshBookmarksUI(),
    });
  }

  _renderCustomizeControls() {
    // 20 Real-World Scene photo presets
    this.el.presetGrid.innerHTML = "";
    for (const preset of BG_PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-btn";
      btn.dataset.preset = preset.id;
      const swatch = document.createElement("span");
      swatch.className = "preset-swatch";
      if (!this.embedded) {
        const img = document.createElement("img");
        img.src = `./backgrounds/thumbs/${preset.id}.webp`;
        img.alt = preset.label;
        img.loading = "lazy";
        img.decoding = "async";
        swatch.appendChild(img);
      } else {
        swatch.style.background = preset.bg;
      }
      const name = document.createElement("span");
      name.textContent = preset.label;
      btn.append(swatch, name);
      btn.addEventListener("click", () => {
        this.settings.preset = preset.id;
        this.settings.useCustomBg = false;
        saveSettings(this.settings);
        applyVisualSettings(this.settings, this.manifest?.branding || {});
        this._syncCustomizeUI();
      });
      this.el.presetGrid.appendChild(btn);
    }

    // Custom background photo upload (compressed & stored locally in localStorage)
    this.el.btnUploadBg?.addEventListener("click", () => this.el.inputUploadBg?.click());
    this.el.inputUploadBg?.addEventListener("change", () => {
      const file = this.el.inputUploadBg.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const maxW = 1280;
          const scale = img.width > maxW ? maxW / img.width : 1;
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/webp", 0.72);
          if (saveCustomBgDataUrl(dataUrl)) {
            this.settings.useCustomBg = true;
            saveSettings(this.settings);
            applyVisualSettings(this.settings, this.manifest?.branding || {});
            this._syncCustomizeUI();
            showToast("Custom background applied!");
          } else {
            showToast("Image too large for browser storage. Try a smaller photo.");
          }
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

    // Accent swatches
    this.el.accentRow.innerHTML = "";
    for (const swatch of ACCENT_SWATCHES) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "accent-dot";
      dot.dataset.accent = swatch.hex;
      dot.style.background = swatch.hex;
      dot.title = swatch.label;
      dot.setAttribute("aria-label", `Accent ${swatch.label}`);
      dot.addEventListener("click", () => {
        this.settings.accent = swatch.hex;
        saveSettings(this.settings);
        applyVisualSettings(this.settings, this.manifest?.branding || {});
        this._syncCustomizeUI();
      });
      this.el.accentRow.appendChild(dot);
    }

    // Segmented button groups
    this.el.drawerSettings.querySelectorAll(".segmented").forEach((group) => {
      const key = group.dataset.setting;
      group.querySelectorAll("button").forEach((btn) => {
        btn.addEventListener("click", () => {
          const raw = btn.dataset.value;
          const value = key === "autoplaySpeedMs" ? Number(raw) : raw;
          this.settings[key] = value;
          saveSettings(this.settings);
          this._syncCustomizeUI();

          if (key === "autoplaySpeedMs") {
            if (this.autoplayTimer) {
              this._stopAutoplay();
              this._toggleAutoplay();
            }
            return;
          }
          if (key === "wheelAction") {
            showToast(value === "flip" ? "Mouse wheel now flips pages" : "Mouse wheel zooms");
            return;
          }
          if (key === "tableView") {
            applyVisualSettings(this.settings, this.manifest?.branding || {});
            if (value === "table") this._playDropAnimation();
            return;
          }
          if (key === "soundPack") {
            this.audio.setPack(value);
            return;
          }
          if (key === "ambientMode") {
            this.audio.setAmbient(value);
            showToast(value === "off" ? "Ambient audio off" : `Ambient: ${value}`);
            return;
          }
          if (this.manifest) {
            applyVisualSettings(this.settings, this.manifest.branding || {});
            this._initPageFlip(this.currentPage);
          }
        });
      });
    });

    this.el.toggleLoop.addEventListener("change", () => {
      this.settings.autoplayLoop = this.el.toggleLoop.checked;
      saveSettings(this.settings);
    });
    this.el.toggleLinkHints.addEventListener("change", () => {
      this.settings.showLinkHints = this.el.toggleLinkHints.checked;
      saveSettings(this.settings);
      applyVisualSettings(this.settings, this.manifest?.branding || {});
    });
    this.el.toggleSoundSetting.addEventListener("change", () => {
      if (this.audio.enabled !== this.el.toggleSoundSetting.checked) {
        this.audio.toggle();
        this._syncSoundButton();
      }
    });
    this.el.btnReplayDrop?.addEventListener("click", () => {
      this._playDropAnimation();
    });

    if (this.el.selectLanguage) {
      this.el.selectLanguage.value = this.settings.language || "en";
      this.el.selectLanguage.addEventListener("change", () => {
        const lang = this.el.selectLanguage.value;
        this.settings.language = lang;
        const meta = applyLanguage(lang);
        if (meta.dir === "rtl" && this.settings.direction !== "rtl") {
          this.settings.direction = "rtl";
          saveSettings(this.settings);
          this._syncCustomizeUI();
          if (this.manifest) this._initPageFlip(this.currentPage);
        } else {
          saveSettings(this.settings);
        }
        showToast(`Language: ${meta.label}`);
      });
    }

    this.el.btnResetSettings.addEventListener("click", () => {
      this.settings = resetSettings();
      applyVisualSettings(this.settings, this.manifest?.branding || {});
      this._syncCustomizeUI();
      if (this.manifest) this._initPageFlip(this.currentPage);
      showToast("Reader settings reset");
    });

    this._syncCustomizeUI();
  }

  _syncCustomizeUI() {
    const activePreset = this.settings.preset || document.documentElement.dataset.preset;
    this.el.presetGrid.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.preset === activePreset);
    });

    const activeAccent = (
      this.settings.accent ||
      this.manifest?.branding?.accent_color ||
      "#3b82f6"
    ).toLowerCase();
    this.el.accentRow.querySelectorAll(".accent-dot").forEach((dot) => {
      dot.classList.toggle("is-active", dot.dataset.accent.toLowerCase() === activeAccent);
    });

    this.el.drawerSettings.querySelectorAll(".segmented").forEach((group) => {
      const key = group.dataset.setting;
      const currentVal = String(this.settings[key]);
      group.querySelectorAll("button").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.value === currentVal);
      });
    });

    this.el.toggleLoop.checked = Boolean(this.settings.autoplayLoop);
    this.el.toggleLinkHints.checked = Boolean(this.settings.showLinkHints);
    this.el.toggleSoundSetting.checked = Boolean(this.audio.enabled);
    if (this.el.selectLanguage) {
      this.el.selectLanguage.value = this.settings.language || "en";
    }
  }

  _pageToFlipIndex(pageNum) {
    const total = this.manifest.page_count;
    if (this.settings.direction === "rtl") return total - pageNum;
    return pageNum - 1;
  }

  _flipIndexToPage(flipIndex) {
    const total = this.manifest.page_count;
    if (this.settings.direction === "rtl") return total - flipIndex;
    return flipIndex + 1;
  }

  _computePageDimensions() {
    const vpRect = this.el.zoomViewport.getBoundingClientRect();
    const availW = Math.max(260, vpRect.width - (window.innerWidth >= 768 ? 130 : 16));
    const availH = Math.max(260, vpRect.height - 24);
    const ratio = this.manifest.page_w / Math.max(1, this.manifest.page_h);

    let isPortraitViewport;
    if (this.settings.layout === "single") {
      isPortraitViewport = true;
    } else if (this.settings.layout === "double") {
      isPortraitViewport = false;
    } else {
      isPortraitViewport = window.innerWidth < 768 || vpRect.height > vpRect.width * 1.15;
    }

    let pageW;
    let pageH;
    if (isPortraitViewport) {
      pageW = availW;
      pageH = pageW / ratio;
      if (pageH > availH) {
        pageH = availH;
        pageW = pageH * ratio;
      }
    } else {
      pageW = availW / 2;
      pageH = pageW / ratio;
      if (pageH > availH) {
        pageH = availH;
        pageW = pageH * ratio;
      }
    }

    return {
      width: Math.max(200, Math.floor(pageW)),
      height: Math.max(240, Math.floor(pageH)),
      isPortrait: isPortraitViewport,
    };
  }

  _createPageNodes() {
    this.pageElements.clear();
    const linksByPage = new Map();
    for (const link of this.manifest.links || []) {
      const list = linksByPage.get(link.page) || [];
      list.push(link);
      linksByPage.set(link.page, list);
    }

    const sizeLookup = new Map();
    if (this.manifest.has_mixed_sizes && Array.isArray(this.manifest.page_sizes)) {
      for (const s of this.manifest.page_sizes) sizeLookup.set(s.page, s);
    }

    const total = this.manifest.page_count;
    const orderedPages = [];
    for (let i = 1; i <= total; i++) orderedPages.push(i);
    if (this.settings.direction === "rtl") orderedPages.reverse();

    const fragment = document.createDocumentFragment();
    for (const pageNum of orderedPages) {
      const pageEl = document.createElement("div");
      pageEl.className = "fb-page is-loading";
      pageEl.dataset.page = String(pageNum);
      if (pageNum === 1 || pageNum === total) {
        pageEl.dataset.density = this.settings.coverDensity === "hard" ? "hard" : "soft";
      }

      const inner = document.createElement("div");
      inner.className = "fb-page-inner";

      const media = document.createElement("div");
      media.className = "fb-page-media";

      const box = document.createElement("div");
      box.className = "fb-page-box";
      const pageDim = sizeLookup.get(pageNum) || { w: this.manifest.page_w, h: this.manifest.page_h };
      const pageAspect = pageDim.w / Math.max(1, pageDim.h);
      const bookAspect = this.manifest.page_w / Math.max(1, this.manifest.page_h);
      box.style.aspectRatio = `${pageDim.w} / ${pageDim.h}`;
      if (pageAspect >= bookAspect) {
        box.style.width = "100%";
        box.style.height = "auto";
        box.style.maxHeight = "100%";
      } else {
        box.style.height = "100%";
        box.style.width = "auto";
        box.style.maxWidth = "100%";
      }

      const thumbImg = document.createElement("img");
      thumbImg.className = "fb-page-img fb-thumb-layer";
      thumbImg.dataset.role = "thumb";
      thumbImg.alt = "";
      thumbImg.decoding = "async";
      thumbImg.draggable = false;

      const fullImg = document.createElement("img");
      fullImg.className = "fb-page-img fb-full-layer";
      fullImg.dataset.role = "full";
      fullImg.alt = `Page ${pageNum} of ${total}`;
      fullImg.decoding = "async";
      fullImg.draggable = false;

      box.append(thumbImg, fullImg);

      const pageLinks = linksByPage.get(pageNum);
      if (pageLinks && pageLinks.length) {
        const linksLayer = document.createElement("div");
        linksLayer.className = "pdf-links-layer";
        for (const link of pageLinks) {
          const [x0, y0, x1, y1] = link.rect;
          const hotspot =
            link.type === "uri" ? document.createElement("a") : document.createElement("button");
          hotspot.className = "pdf-link-hotspot";
          hotspot.style.left = `${x0 * 100}%`;
          hotspot.style.top = `${y0 * 100}%`;
          hotspot.style.width = `${(x1 - x0) * 100}%`;
          hotspot.style.height = `${(y1 - y0) * 100}%`;

          if (link.type === "uri" && link.uri) {
            const safe = safeExternalUrl(link.uri);
            if (!safe) continue;
            hotspot.href = safe;
            hotspot.target = "_blank";
            hotspot.rel = "noopener noreferrer";
            hotspot.setAttribute("aria-label", `Open external link ${safe}`);
            hotspot.addEventListener("click", (e) => e.stopPropagation());
          } else if (link.type === "goto" && link.target_page) {
            hotspot.type = "button";
            hotspot.setAttribute("aria-label", `Jump to page ${link.target_page}`);
            hotspot.addEventListener("click", (e) => {
              e.stopPropagation();
              this.goToPage(link.target_page);
            });
          } else {
            continue;
          }
          hotspot.addEventListener("pointerdown", (e) => e.stopPropagation());
          linksLayer.appendChild(hotspot);
        }
        box.appendChild(linksLayer);
      }

      media.appendChild(box);
      inner.appendChild(media);
      pageEl.appendChild(inner);
      this.pageElements.set(pageNum, pageEl);
      fragment.appendChild(pageEl);
    }

    return fragment;
  }

  _initPageFlip(initialPage = 1) {
    if (!window.St || !window.St.PageFlip) {
      throw new Error("StPageFlip library failed to load.");
    }

    if (this.pageFlip) {
      this.pageFlip.destroy();
      this.pageFlip = null;
    }

    this.el.flipbookMount.innerHTML = "";
    const dims = this._computePageDimensions();

    this.pageFlip = new window.St.PageFlip(this.el.flipbookMount, {
      width: dims.width,
      height: dims.height,
      size: "fixed",
      minWidth: 180,
      maxWidth: 1600,
      minHeight: 220,
      maxHeight: 2000,
      showCover: true,
      usePortrait: dims.isPortrait,
      autoSize: false,
      maxShadowOpacity: 0.45,
      drawShadow: true,
      showPageCorners: this.settings.flipSpeed !== "instant",
      mobileScrollSupport: false,
      flippingTime: getFlipDurationMs(this.settings.flipSpeed, this.reducedMotion),
      startPage: this._pageToFlipIndex(initialPage),
      swipeDistance: 30,
      clickEventForward: true,
    });

    const host = document.createElement("div");
    host.appendChild(this._createPageNodes());
    this.pageFlip.loadFromHTML(host.querySelectorAll(".fb-page"));

    this.pageFlip.on("flip", (event) => {
      const nextPage = this._flipIndexToPage(Number(event.data));
      this.audio.play();
      this._dismissHint();
      this._updatePageState(nextPage, true);
    });

    this.pageFlip.on("changeOrientation", () => {
      this._updateSpreadShadow();
    });

    this._updatePageState(initialPage, false);
  }

  _getVisiblePages(centerPage) {
    if (!this.pageFlip) return [centerPage];
    const orientation = this.pageFlip.getOrientation ? this.pageFlip.getOrientation() : "portrait";
    const total = this.manifest.page_count;
    if (orientation === "portrait" || centerPage === 1 || centerPage === total) {
      return [centerPage];
    }
    const left = centerPage % 2 === 0 ? centerPage : centerPage - 1;
    const right = Math.min(total, left + 1);
    return left === right ? [left] : [left, right];
  }

  _updateSpreadShadow() {
    if (!this.pageFlip || !this.manifest) return;
    const orientation = this.pageFlip.getOrientation ? this.pageFlip.getOrientation() : "portrait";
    const isCover = this.currentPage === 1 || this.currentPage === this.manifest.page_count;
    const showSpread = orientation === "landscape" && !isCover;
    this.el.bookShell.classList.toggle("has-spread", showSpread);
  }

  _updatePageState(pageNum, updateHash) {
    const total = this.manifest.page_count;
    const clamped = Math.max(1, Math.min(total, pageNum));
    this.currentPage = clamped;

    const visible = this._getVisiblePages(clamped);
    this.el.pageInput.value = String(clamped);
    this.el.subtitle.textContent =
      visible.length === 2
        ? `Pages ${visible[0]}–${visible[1]} of ${total}`
        : `Page ${clamped} of ${total}`;

    const pct = total <= 1 ? 100 : ((visible[visible.length - 1] - 1) / (total - 1)) * 100;
    this.el.progress.style.width = `${Math.max(4, pct).toFixed(1)}%`;

    const atStart = clamped <= 1;
    const atEnd = visible[visible.length - 1] >= total;
    const isRtl = this.settings.direction === "rtl";
    this.el.btnFirst.disabled = atStart;
    this.el.btnLast.disabled = atEnd;
    this.el.btnPrev.disabled = isRtl ? atEnd : atStart;
    this.el.btnPrevSide.disabled = isRtl ? atEnd : atStart;
    this.el.btnNext.disabled = isRtl ? atStart : atEnd;
    this.el.btnNextSide.disabled = isRtl ? atStart : atEnd;

    this._updateSpreadShadow();
    this._updatePaperEdges(visible, total);
    this.lazyLoader.loadWindow(clamped, this.pageElements);
    updateActiveToc(this.el.tocContainer, clamped);
    updateActiveThumbnail(this.el.thumbStrip, visible);
    this._refreshBookmarksUI();
    try {
      if (this.config?.slug) {
        localStorage.setItem(`flipbook-progress-${this.config.slug}`, String(clamped));
      }
    } catch {
      // Ignore storage limits
    }
    if (this.textView && !this.el.textViewOverlay.hidden) {
      this.textView.update(visible);
    }
    if (this.presenter && !this.el.presenterBar.hidden) {
      this.presenter.syncPage(clamped);
    }

    // Optional Phase 2 lead-capture gate (ONLY when manifest.features.lead_gate is set)
    if (this.manifest?.features?.lead_gate && clamped > Number(this.manifest.features.lead_gate.after_page || 9999)) {
      import("./modules/security.js")
        .then((sec) =>
          sec.checkLeadGate({
            slug: this.config.slug,
            gateConfig: this.manifest.features.lead_gate,
            currentPage: clamped,
            onToast: (msg) => showToast(msg),
          })
        )
        .catch(() => {});
    }

    if (updateHash) {
      const targetHash = `#page=${clamped}`;
      if (window.location.hash !== targetHash) {
        history.replaceState(null, "", targetHash);
      }
    }

    this.el.announcer.textContent =
      visible.length === 2
        ? `Showing pages ${visible[0]} to ${visible[1]} of ${total}`
        : `Showing page ${clamped} of ${total}`;
  }

  goToPage(pageNum) {
    if (!this.pageFlip || !this.manifest) return;
    const target = Math.max(1, Math.min(this.manifest.page_count, Number(pageNum) || 1));
    const flipIdx = this._pageToFlipIndex(target);
    this.zoomPan.reset();
    if (this.reducedMotion || this.settings.flipSpeed === "instant") {
      this.pageFlip.turnToPage(flipIdx);
      this._updatePageState(target, true);
    } else {
      this.pageFlip.flip(flipIdx);
    }
  }

  nextPage() {
    if (!this.pageFlip) return;
    this._stopAutoplay();
    this.zoomPan.reset();
    if (this.settings.direction === "rtl") this.pageFlip.flipPrev();
    else this.pageFlip.flipNext();
  }

  prevPage() {
    if (!this.pageFlip) return;
    this._stopAutoplay();
    this.zoomPan.reset();
    if (this.settings.direction === "rtl") this.pageFlip.flipNext();
    else this.pageFlip.flipPrev();
  }

  _updatePaperEdges(visible, total) {
    if (!this.el.paperEdgeLeft || !this.el.paperEdgeRight) return;
    if (total <= 1) {
      this.el.paperEdgeLeft.style.width = "0px";
      this.el.paperEdgeRight.style.width = "0px";
      return;
    }
    const maxEdge = Math.min(18, Math.max(6, Math.round(total * 0.18)));
    const leftRatio = Math.max(0, (visible[0] - 1) / Math.max(1, total - 1));
    const rightRatio = Math.max(0, (total - visible[visible.length - 1]) / Math.max(1, total - 1));
    this.el.paperEdgeLeft.style.width = `${Math.round(leftRatio * maxEdge)}px`;
    this.el.paperEdgeRight.style.width = `${Math.round(rightRatio * maxEdge)}px`;
  }

  _applyBrandingCta() {
    const cta = this.manifest?.branding?.cta;
    if (cta?.label && cta?.url && this.el.brandingCta) {
      const safe = safeExternalUrl(cta.url);
      if (safe) {
        this.el.brandingCta.href = safe;
        this.el.brandingCta.textContent = cta.label;
        if (cta.color) this.el.brandingCta.style.background = cta.color;
        this.el.brandingCta.hidden = false;
      }
    }
    const favicon = this.manifest?.branding?.favicon;
    if (favicon) {
      let link = document.querySelector("link[rel='icon']");
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.href = /^https?:\/\//i.test(favicon) ? favicon : `${this.config.bookUrl}/${favicon}`;
    }
  }

  _maybeShowResumePill() {
    if (window.location.hash || !this.el.resumePill || !this.config?.slug) return;
    try {
      const saved = Number(localStorage.getItem(`flipbook-progress-${this.config.slug}`) || 0);
      if (saved > 1 && saved <= this.manifest.page_count && saved !== this.currentPage) {
        const lang = this.settings.language || "en";
        this.el.resumeText.textContent = t(lang, "continueOn", { p: saved });
        this.el.btnResumeGo.textContent = t(lang, "resumeBtn");
        this.el.btnResumeDismiss.setAttribute("aria-label", t(lang, "dismissBtn"));
        this.el.resumePill.hidden = false;
        this.el.btnResumeGo.onclick = () => {
          this.el.resumePill.hidden = true;
          this.goToPage(saved);
        };
        this.el.btnResumeDismiss.onclick = () => {
          this.el.resumePill.hidden = true;
        };
      }
    } catch {
      // Ignore storage limits
    }
  }

  _playDropAnimation() {
    if (this.reducedMotion || !this.el.bookShell) return;
    this.el.bookShell.classList.remove("is-dropping");
    // Force reflow so animation replays cleanly every time
    void this.el.bookShell.offsetWidth;
    this.el.bookShell.classList.add("is-dropping");
    clearTimeout(this._dropTimer);
    this._dropTimer = setTimeout(() => {
      this.el.bookShell.classList.remove("is-dropping");
    }, 1020);
  }

  _dismissHint() {
    if (this.hintDismissed) return;
    this.hintDismissed = true;
    this.el.hint.classList.add("is-hidden");
  }

  _syncSoundButton() {
    this.el.btnSound.setAttribute("aria-pressed", String(this.audio.enabled));
    this.el.btnSound.title = this.audio.enabled ? "Mute flip sound" : "Enable flip sound";
    this.el.toggleSoundSetting.checked = Boolean(this.audio.enabled);
  }

  _toggleZen() {
    const active = document.body.classList.toggle("is-zen");
    this.el.btnZenExit.hidden = !active;
    if (active) this.closeOverlays();
  }

  _toggleAutoplay() {
    if (this.autoplayTimer) {
      this._stopAutoplay();
      return;
    }
    if (this.reducedMotion) {
      showToast("Autoplay paused (reduced-motion preference active)");
      return;
    }
    this.el.btnAutoplay.setAttribute("aria-pressed", "true");
    this.el.btnAutoplay.setAttribute("aria-label", "Pause autoplay");
    showToast(`Autoplay started (${(this.settings.autoplaySpeedMs / 1000).toFixed(0)}s)`);
    this.autoplayTimer = setInterval(() => {
      if (!this.pageFlip || !this.manifest) return;
      const visible = this._getVisiblePages(this.currentPage);
      if (visible[visible.length - 1] >= this.manifest.page_count) {
        if (this.settings.autoplayLoop) {
          this.goToPage(1);
          return;
        }
        this._stopAutoplay();
        showToast("Reached the end of the book");
        return;
      }
      this.zoomPan.reset();
      if (this.settings.direction === "rtl") this.pageFlip.flipPrev();
      else this.pageFlip.flipNext();
    }, Number(this.settings.autoplaySpeedMs) || 4200);
  }

  _stopAutoplay() {
    if (!this.autoplayTimer) return;
    clearInterval(this.autoplayTimer);
    this.autoplayTimer = null;
    this.el.btnAutoplay.setAttribute("aria-pressed", "false");
    this.el.btnAutoplay.setAttribute("aria-label", "Start autoplay");
  }

  async _ensureSearchLoaded() {
    if (this.searchLoaded) return;
    this.el.searchMeta.textContent = "Loading search index…";
    try {
      const res = await fetch(`${this.config.bookUrl}/search.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const entries = await res.json();
      this.searchIndex = new BookSearchIndex(entries);
      this.searchLoaded = true;
      this.el.searchMeta.textContent = `Indexed ${entries.length} pages.`;
    } catch {
      this.el.searchMeta.textContent = "Search index unavailable for this book.";
    }
  }

  _runSearch(query) {
    if (!this.searchIndex) return;
    const results = this.searchIndex.search(query);
    this.el.searchResults.innerHTML = "";

    if (!query.trim()) {
      this.el.searchMeta.textContent = `Type to search ${this.manifest.page_count} pages.`;
      return;
    }

    this.el.searchMeta.textContent =
      results.length === 1 ? "1 matching page" : `${results.length} matching pages`;

    if (!results.length) {
      const empty = document.createElement("p");
      empty.className = "drawer-empty";
      empty.textContent = `No matches for "${query}".`;
      this.el.searchResults.appendChild(empty);
      return;
    }

    for (const hit of results) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-hit";
      const head = document.createElement("div");
      head.className = "search-hit-head";
      head.textContent = `Page ${hit.page}`;

      const snippet = document.createElement("p");
      snippet.className = "search-hit-snippet";
      snippet.innerHTML = hit.snippetHtml;

      btn.append(head, snippet);
      btn.addEventListener("click", () => {
        this.goToPage(hit.page);
        this.closeOverlays();
      });
      this.el.searchResults.appendChild(btn);
    }
  }

  _switchTocTab(tab) {
    const isToc = tab === "toc";
    this.el.tabToc.classList.toggle("is-active", isToc);
    this.el.tabToc.setAttribute("aria-selected", String(isToc));
    this.el.tabBookmarks.classList.toggle("is-active", !isToc);
    this.el.tabBookmarks.setAttribute("aria-selected", String(!isToc));
    this.el.tocContainer.hidden = !isToc;
    this.el.bookmarksContainer.hidden = isToc;
  }

  openOverlay(id) {
    this.closeOverlays();
    const target = document.getElementById(id);
    if (!target) return;
    target.hidden = false;
    this.el.backdrop.hidden = false;

    if (id === "drawer-toc") {
      this.el.btnToc.setAttribute("aria-expanded", "true");
      this._refreshBookmarksUI();
    }
    if (id === "drawer-search") {
      this.el.btnSearch.setAttribute("aria-expanded", "true");
      this._ensureSearchLoaded().then(() => {
        if (this.el.searchInput.value.trim()) this._runSearch(this.el.searchInput.value);
      });
      setTimeout(() => this.el.searchInput.focus(), 60);
    }
    if (id === "drawer-settings") {
      this.el.btnSettings.setAttribute("aria-expanded", "true");
      this._syncCustomizeUI();
    }
    if (id === "modal-grid") {
      renderGridOverview(this.el.gridContainer, {
        pageCount: this.manifest.page_count,
        lazyLoader: this.lazyLoader,
        activePages: this._getVisiblePages(this.currentPage),
        onSelectPage: (page) => {
          this.goToPage(page);
          this.closeOverlays();
        },
      });
    }
    if (id === "modal-text") {
      this.el.pageTextArea.value = "Loading page text…";
      this._ensureSearchLoaded().then(() => {
        if (!this.searchIndex) {
          this.el.pageTextArea.value = "Text index is unavailable for this book.";
          return;
        }
        const visible = this._getVisiblePages(this.currentPage);
        this.el.pageTextArea.value = this.searchIndex.getTextForPages(visible);
      });
    }
    if (id === "modal-share") {
      this._updateShareFields();
    }
  }

  closeOverlays() {
    for (const node of [
      this.el.drawerToc,
      this.el.drawerSearch,
      this.el.drawerSettings,
      this.el.drawerDiff,
      this.el.drawerNotes,
      this.el.modalGrid,
      this.el.modalText,
      this.el.modalShortcuts,
      this.el.modalShare,
      this.el.backdrop,
    ]) {
      node.hidden = true;
    }
    this.el.btnToc.setAttribute("aria-expanded", "false");
    this.el.btnSearch.setAttribute("aria-expanded", "false");
    this.el.btnSettings.setAttribute("aria-expanded", "false");
    this.el.btnDiff.setAttribute("aria-expanded", "false");
    this.el.btnNotes.setAttribute("aria-expanded", "false");
  }

  _updateShareFields() {
    const base = new URL(window.location.href);
    base.hash = `page=${this.currentPage}`;
    const shareUrl = base.toString();
    this.el.shareUrlInput.value = shareUrl;

    const embedUrl = new URL(shareUrl);
    if (this.el.embedMinimal.checked) embedUrl.searchParams.set("embed", "1");
    else embedUrl.searchParams.delete("embed");

    const width = this.el.embedWidth.value.trim() || "100%";
    const height = this.el.embedHeight.value.trim() || "620";
    const safeTitle = (this.manifest?.title || "Flipbook").replaceAll('"', "&quot;");
    this.el.embedCodeInput.value = `<iframe src="${embedUrl.toString()}" title="${safeTitle}" width="${width}" height="${height}" style="border:0;border-radius:12px;" allowfullscreen loading="lazy"></iframe>`;
    this.el.btnNativeShare.hidden = typeof navigator.share !== "function";

    const encUrl = encodeURIComponent(shareUrl);
    const encText = encodeURIComponent(`${this.manifest?.title || "Flipbook"} — Page ${this.currentPage}`);
    this.el.shareWhatsapp.href = `https://wa.me/?text=${encText}%20${encUrl}`;
    this.el.shareX.href = `https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`;
    this.el.shareLinkedin.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`;
    this.el.shareEmail.href = `mailto:?subject=${encText}&body=${encUrl}`;

    // Optional A2 QR module: lazy-load ONLY when features.qr === true
    if (this.manifest?.features?.qr === true) {
      const qrBase = this.manifest.features.qr_base_url;
      const qrTargetUrl = qrBase
        ? `${String(qrBase).split("#")[0]}#page=${this.currentPage}`
        : shareUrl;
      this.el.qrSection.hidden = false;
      this.el.qrCaption.textContent = qrTargetUrl;
      const loadQr = window.__FLIPBOOK_QR_MODULE__
        ? Promise.resolve(window.__FLIPBOOK_QR_MODULE__)
        : import("./modules/qr.js");
      loadQr
        .then((mod) =>
          mod.renderQrIntoModal({
            container: this.el.qrPreview,
            url: qrTargetUrl,
            pageNum: this.currentPage,
            slug: this.manifest.slug,
            downloadBtnSvg: this.el.btnQrSvg,
            downloadBtnPng: this.el.btnQrPng,
          })
        )
        .catch(() => {
          this.el.qrSection.hidden = true;
        });
    } else {
      this.el.qrSection.hidden = true;
    }
  }

  _prepareAndPrint() {
    if (!this.manifest || !this.lazyLoader) return;
    showToast("Preparing pages for print…", 1800);
    this.el.printRoot.innerHTML = "";
    const imgs = [];
    for (let p = 1; p <= this.manifest.page_count; p++) {
      const wrap = document.createElement("div");
      wrap.className = "print-page";
      const img = document.createElement("img");
      img.src = this.lazyLoader.pageUrl(p);
      img.alt = `Page ${p}`;
      wrap.appendChild(img);
      this.el.printRoot.appendChild(wrap);
      imgs.push(
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.addEventListener("load", resolve, { once: true });
              img.addEventListener("error", resolve, { once: true });
            })
      );
    }
    Promise.all(imgs).then(() => window.print());
  }

  _toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        showToast("Fullscreen is not available in this browser");
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  _toggleThumbnails() {
    const isHidden = this.el.thumbRail.hasAttribute("hidden");
    if (isHidden) {
      this.el.thumbRail.removeAttribute("hidden");
      this.el.btnThumbs.setAttribute("aria-expanded", "true");
      updateActiveThumbnail(this.el.thumbStrip, this._getVisiblePages(this.currentPage));
    } else {
      this.el.thumbRail.setAttribute("hidden", "");
      this.el.btnThumbs.setAttribute("aria-expanded", "false");
    }
    this._scheduleResize();
  }

  _scheduleResize() {
    clearTimeout(this._resizeTimer);
    this._resizeTimer = setTimeout(() => {
      if (!this.manifest || !this.pageFlip) return;
      this.zoomPan.reset();
      this._initPageFlip(this.currentPage);
    }, 180);
  }

  _toggleBookmark() {
    if (!this.bookmarks) return;
    const added = this.bookmarks.toggle(this.currentPage);
    this._refreshBookmarksUI();
    showToast(added ? `Bookmarked page ${this.currentPage}` : `Removed bookmark`);
  }

  async _openReadAloud() {
    if (this.manifest?.features?.read_aloud !== true) return;
    await this._ensureSearchLoaded();
    if (!this.readAloud) {
      const mod = window.__FLIPBOOK_READ_ALOUD_MODULE__
        ? window.__FLIPBOOK_READ_ALOUD_MODULE__
        : await import("./modules/read-aloud.js");
      this.readAloud = new mod.ReadAloudController({
        barEl: this.el.readAloudBar,
        getPageText: async (pageNum) => {
          await this._ensureSearchLoaded();
          if (!this.searchIndex) return "";
          return this.searchIndex.getEntriesForPages([pageNum])[0]?.text || "";
        },
        onTurnNext: () => {
          const visible = this._getVisiblePages(this.currentPage);
          const next = visible[visible.length - 1] + 1;
          if (next > this.manifest.page_count) return null;
          this.goToPage(next);
          return next;
        },
        onStatus: (msg) => showToast(msg),
      });
    }
    this.el.btnReadAloud.setAttribute("aria-expanded", "true");
    this.readAloud.open(this.currentPage);
  }

  async _openTextView() {
    if (this.manifest?.features?.text_view !== true) return;
    await this._ensureSearchLoaded();
    if (!this.textView) {
      const mod = window.__FLIPBOOK_TEXT_VIEW_MODULE__
        ? window.__FLIPBOOK_TEXT_VIEW_MODULE__
        : await import("./modules/text-view.js");
      this.textView = new mod.TextViewController({
        overlayEl: this.el.textViewOverlay,
        getEntriesForPages: async (pages) => {
          await this._ensureSearchLoaded();
          return this.searchIndex
            ? this.searchIndex.getEntriesForPages(pages)
            : pages.map((p) => ({ page: p, text: "", source: null }));
        },
        onNavigate: (dir) => {
          if (dir > 0) this.nextPage();
          else this.prevPage();
        },
        onClose: () => {
          this.el.btnTextView.setAttribute("aria-expanded", "false");
        },
      });
    }
    this.el.btnTextView.setAttribute("aria-expanded", "true");
    this.textView.open(this._getVisiblePages(this.currentPage), this.manifest.page_count);
  }

  async _openDiff() {
    if (this.manifest?.features?.edition_diff !== true) return;
    this.openOverlay("drawer-diff");
    this.el.btnDiff.setAttribute("aria-expanded", "true");
    this.el.diffContainer.innerHTML = '<p class="drawer-empty">Loading edition diff…</p>';
    try {
      const mod = await import("./modules/edition-diff.js");
      const diffData = await mod.loadEditionDiff({ bookUrl: this.config.bookUrl, embedded: this.embedded });
      mod.renderDiffDrawer(this.el.diffContainer, diffData, (page) => {
        this.goToPage(page);
        this.closeOverlays();
      });
    } catch (err) {
      this.el.diffContainer.innerHTML = `<p class="drawer-empty">Could not load diff.json (${err instanceof Error ? err.message : err}).</p>`;
    }
  }

  async _togglePresenter() {
    if (this.manifest?.features?.presenter_mode !== true) return;
    if (!this.presenter) {
      const mod = await import("./modules/presenter.js");
      this.presenter = new mod.PresenterController({
        barEl: this.el.presenterBar,
        stageEl: this.el.stageMain,
        slug: this.config.slug,
        getPage: () => this.currentPage,
      });
    }
    if (this.el.presenterBar.hidden) {
      this.presenter.open();
      this.el.btnPresenter.setAttribute("aria-expanded", "true");
    } else {
      this.presenter.close();
      this.el.btnPresenter.setAttribute("aria-expanded", "false");
    }
  }

  async _openNotes() {
    if (this.manifest?.features?.reader_notes !== true) return;
    this.openOverlay("drawer-notes");
    this.el.btnNotes.setAttribute("aria-expanded", "true");
    const mod = await import("./modules/reader-notes.js");
    if (!this.readerNotes) this.readerNotes = new mod.ReaderNotesStore(this.config.slug);
    mod.renderReaderNotesPanel(this.el.notesContainer, this.readerNotes, {
      getCurrentPage: () => this.currentPage,
      onJumpPage: (page) => {
        this.goToPage(page);
        this.closeOverlays();
      },
      onToast: (msg) => showToast(msg),
    });
  }

  _bindGlobalControls() {
    // Theme toggle switches between Walnut Desk (dark) and Scandi Studio (light)
    this.el.btnTheme.addEventListener("click", () => {
      setTimeout(() => {
        const nextTheme = document.documentElement.dataset.theme;
        this.settings.preset = nextTheme === "light" ? "scandi-studio" : "walnut-desk";
        this.settings.useCustomBg = false;
        saveSettings(this.settings);
        applyVisualSettings(this.settings, this.manifest?.branding || {});
        this._syncCustomizeUI();
      }, 0);
    });

    this.el.retryBtn.addEventListener("click", () => this.start());
    this.el.btnFirst.addEventListener("click", () => this.goToPage(1));
    this.el.btnLast.addEventListener("click", () => this.goToPage(this.manifest?.page_count || 1));
    this.el.btnPrev.addEventListener("click", () => this.prevPage());
    this.el.btnPrevSide.addEventListener("click", () => this.prevPage());
    this.el.btnNext.addEventListener("click", () => this.nextPage());
    this.el.btnNextSide.addEventListener("click", () => this.nextPage());

    this.el.jumpForm.addEventListener("submit", (e) => {
      e.preventDefault();
      this.goToPage(Number(this.el.pageInput.value));
      this.el.pageInput.blur();
    });

    this.el.btnThumbs.addEventListener("click", () => this._toggleThumbnails());
    this.el.btnZoomIn.addEventListener("click", () => this.zoomPan.zoomIn());
    this.el.btnZoomOut.addEventListener("click", () => this.zoomPan.zoomOut());
    this.el.btnZoomReset.addEventListener("click", () => this.zoomPan.reset());
    this.el.btnAutoplay.addEventListener("click", () => this._toggleAutoplay());
    this.el.btnSound.addEventListener("click", () => {
      this.audio.toggle();
      this._syncSoundButton();
      showToast(this.audio.enabled ? "Flip sound on" : "Flip sound off");
    });
    this.el.btnFullscreen.addEventListener("click", () => this._toggleFullscreen());
    this.el.btnShortcuts.addEventListener("click", () => this.openOverlay("modal-shortcuts"));
    this.el.btnZen.addEventListener("click", () => this._toggleZen());
    this.el.btnZenExit.addEventListener("click", () => this._toggleZen());

    document.addEventListener("fullscreenchange", () => {
      document.body.classList.toggle("is-fullscreen", Boolean(document.fullscreenElement));
      this._scheduleResize();
    });

    this.el.btnToc.addEventListener("click", () => {
      if (this.el.drawerToc.hidden) {
        this._switchTocTab("toc");
        this.openOverlay("drawer-toc");
      } else this.closeOverlays();
    });
    this.el.tabToc.addEventListener("click", () => this._switchTocTab("toc"));
    this.el.tabBookmarks.addEventListener("click", () => this._switchTocTab("bookmarks"));
    this.el.btnBookmark.addEventListener("click", () => this._toggleBookmark());

    this.el.btnSearch.addEventListener("click", () => {
      if (this.el.drawerSearch.hidden) this.openOverlay("drawer-search");
      else this.closeOverlays();
    });
    this.el.btnSettings.addEventListener("click", () => {
      if (this.el.drawerSettings.hidden) this.openOverlay("drawer-settings");
      else this.closeOverlays();
    });
    this.el.btnGrid.addEventListener("click", () => this.openOverlay("modal-grid"));
    this.el.btnReadAloud.addEventListener("click", () => {
      if (this.el.readAloudBar.hidden) this._openReadAloud();
      else {
        this.readAloud?.stop();
        this.el.readAloudBar.hidden = true;
        this.el.btnReadAloud.setAttribute("aria-expanded", "false");
      }
    });
    this.el.btnTextView.addEventListener("click", () => {
      if (this.el.textViewOverlay.hidden) this._openTextView();
      else this.textView?.close();
    });
    this.el.btnDiff.addEventListener("click", () => {
      if (this.el.drawerDiff.hidden) this._openDiff();
      else this.closeOverlays();
    });
    this.el.btnPresenter.addEventListener("click", () => this._togglePresenter());
    this.el.btnNotes.addEventListener("click", () => {
      if (this.el.drawerNotes.hidden) this._openNotes();
      else this.closeOverlays();
    });
    this.el.btnCopyText.addEventListener("click", () => this.openOverlay("modal-text"));
    this.el.btnCopyPageText.addEventListener("click", async () => {
      if (await copyToClipboard(this.el.pageTextArea.value)) showToast("Page text copied!");
    });
    this.el.btnQuoteCard?.addEventListener("click", async () => {
      const sel = window.getSelection()?.toString().trim();
      const quote = sel || this.el.pageTextArea.value.replace(/^— Page \d+ —\s*/gm, "").trim();
      if (!quote) {
        showToast("No text available for quote card.");
        return;
      }
      const mod = await import("./modules/quote-card.js");
      mod.downloadQuoteCardPng({
        quote,
        title: this.manifest?.title || "Flipbook",
        pageNum: this.currentPage,
        accent: this.settings.accent || this.manifest?.branding?.accent_color || "#3b82f6",
        slug: this.config?.slug || "book",
      });
      showToast("Quote Card PNG downloaded!");
    });
    this.el.btnShare.addEventListener("click", () => this.openOverlay("modal-share"));
    this.el.btnPrint.addEventListener("click", () => this._prepareAndPrint());
    this.el.btnDownload.addEventListener("click", () => {
      if (!this.manifest?.original_pdf) return;
      const a = document.createElement("a");
      a.href = `${this.config.bookUrl}/${this.manifest.original_pdf}`;
      a.download = this.manifest.source_filename || `${this.manifest.slug}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    });

    this.el.backdrop.addEventListener("click", () => this.closeOverlays());
    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => this.closeOverlays());
    });

    let searchTimer = null;
    this.el.searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => this._runSearch(this.el.searchInput.value), 120);
    });

    this.el.embedWidth.addEventListener("input", () => this._updateShareFields());
    this.el.embedHeight.addEventListener("input", () => this._updateShareFields());
    this.el.embedMinimal.addEventListener("change", () => this._updateShareFields());
    this.el.btnCopyShare.addEventListener("click", async () => {
      if (await copyToClipboard(this.el.shareUrlInput.value)) showToast("Link copied!");
    });
    this.el.btnCopyEmbed.addEventListener("click", async () => {
      if (await copyToClipboard(this.el.embedCodeInput.value)) showToast("Embed code copied!");
    });
    this.el.btnNativeShare.addEventListener("click", () => {
      navigator.share?.({
        title: this.manifest?.title || "Flipbook",
        url: this.el.shareUrlInput.value,
      }).catch(() => {});
    });

    window.addEventListener("hashchange", () => {
      if (!this.manifest) return;
      const page = parseHashPage(this.manifest.page_count);
      if (page !== this.currentPage) this.goToPage(page);
    });

    window.addEventListener("resize", () => this._scheduleResize());

    window.addEventListener("keydown", (e) => {
      const targetTag = (e.target?.tagName || "").toLowerCase();
      const inInput = targetTag === "input" || targetTag === "textarea";

      if (e.key === "Escape") {
        if (this.textView && !this.el.textViewOverlay.hidden) {
          this.textView.close();
          return;
        }
        if (document.body.classList.contains("is-zen")) {
          this._toggleZen();
          return;
        }
        if (
          !this.el.drawerToc.hidden ||
          !this.el.drawerSearch.hidden ||
          !this.el.drawerSettings.hidden ||
          !this.el.modalGrid.hidden ||
          !this.el.modalText.hidden ||
          !this.el.modalShortcuts.hidden ||
          !this.el.modalShare.hidden
        ) {
          this.closeOverlays();
          return;
        }
        if (this.zoomPan.isZoomed) {
          this.zoomPan.reset();
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        this.openOverlay("drawer-search");
        return;
      }

      if (inInput) return;

      switch (e.key) {
        case "ArrowRight":
        case "PageDown":
          e.preventDefault();
          this.nextPage();
          break;
        case "ArrowLeft":
        case "PageUp":
          e.preventDefault();
          this.prevPage();
          break;
        case "Home":
          e.preventDefault();
          this.goToPage(1);
          break;
        case "End":
          e.preventDefault();
          this.goToPage(this.manifest?.page_count || 1);
          break;
        case "f":
        case "F":
          this._toggleFullscreen();
          break;
        case "t":
        case "T":
          this._toggleThumbnails();
          break;
        case "c":
        case "C":
          this._switchTocTab("toc");
          this.openOverlay("drawer-toc");
          break;
        case "b":
        case "B":
          this._toggleBookmark();
          break;
        case "g":
        case "G":
          this.openOverlay("modal-grid");
          break;
        case "s":
        case "S":
          this.openOverlay("modal-text");
          break;
        case "a":
        case "A":
          if (this.manifest?.features?.read_aloud === true) this._openReadAloud();
          break;
        case "r":
        case "R":
          if (this.manifest?.features?.text_view === true) this._openTextView();
          break;
        case "d":
        case "D":
          if (this.manifest?.features?.edition_diff === true) this._openDiff();
          break;
        case "p":
        case "P":
          if (this.manifest?.features?.presenter_mode === true) this._togglePresenter();
          break;
        case "n":
        case "N":
          if (this.manifest?.features?.reader_notes === true) this._openNotes();
          break;
        case "h":
        case "H":
          this._toggleZen();
          break;
        case "?":
          this.openOverlay("modal-shortcuts");
          break;
        case "/":
          e.preventDefault();
          this.openOverlay("drawer-search");
          break;
        case " ":
          e.preventDefault();
          this._toggleAutoplay();
          break;
        case "+":
        case "=":
          this.zoomPan.zoomIn();
          break;
        case "-":
          this.zoomPan.zoomOut();
          break;
        case "0":
          this.zoomPan.reset();
          break;
      }
    });
  }
}

const app = new FlipbookApp();
app.start();
