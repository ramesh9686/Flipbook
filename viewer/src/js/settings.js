/**
 * FlipHTML5-style customization settings persisted in localStorage.
 * Features 20 real-world photorealistic studio & environment backgrounds
 * stored locally in `viewer/backgrounds/` (0.55 MiB total, zero external CDNs).
 */
export const BG_PRESETS = [
  { id: "walnut-desk", label: "Walnut Desk", theme: "dark", bg: "#1a120c" },
  { id: "library-bokeh", label: "Classic Library", theme: "dark", bg: "#16100b" },
  { id: "scandi-studio", label: "Scandi Studio", theme: "light", bg: "#eae4da" },
  { id: "concrete-gallery", label: "Concrete Gallery", theme: "light", bg: "#c9c4bc" },
  { id: "boardroom", label: "Glass Boardroom", theme: "light", bg: "#cfd8e2" },
  { id: "marble-gallery", label: "Carrara Marble", theme: "light", bg: "#eceef0" },
  { id: "dark-slate", label: "Dark Slate", theme: "dark", bg: "#14171c" },
  { id: "garden-patio", label: "Garden Patio", theme: "light", bg: "#dfd5c4" },
  { id: "architect-desk", label: "Architect Desk", theme: "light", bg: "#dfe1e3" },
  { id: "beige-plaster", label: "Venetian Plaster", theme: "light", bg: "#e3d4c0" },
  { id: "shoji-room", label: "Japanese Shoji", theme: "light", bg: "#ddd2be" },
  { id: "design-loft", label: "Design Loft", theme: "dark", bg: "#22252b" },
  { id: "midnight-boardroom", label: "Night Skyline", theme: "dark", bg: "#0d1629" },
  { id: "evening-library", label: "Evening Library", theme: "dark", bg: "#140d09" },
  { id: "espresso-walnut", label: "Espresso Desk", theme: "dark", bg: "#120c08" },
  { id: "emerald-stone", label: "Emerald Marble", theme: "dark", bg: "#0b211c" },
  { id: "golden-concrete", label: "Sunset Gallery", theme: "light", bg: "#d9c2a6" },
  { id: "warm-oak", label: "Warm Oak", theme: "light", bg: "#e5d5bc" },
  { id: "monochrome-loft", label: "Mono Loft", theme: "dark", bg: "#1c1d20" },
  { id: "terracotta-wall", label: "Terracotta Wall", theme: "light", bg: "#c88d77" },
];

export const ACCENT_SWATCHES = [
  { id: "blue", label: "Blue", hex: "#3b82f6" },
  { id: "emerald", label: "Emerald", hex: "#10b981" },
  { id: "amber", label: "Amber", hex: "#f59e0b" },
  { id: "rose", label: "Rose", hex: "#f43f5e" },
  { id: "violet", label: "Violet", hex: "#8b5cf6" },
  { id: "cyan", label: "Cyan", hex: "#06b6d4" },
];

const STORAGE_KEY = "flipbook-settings-v1";
const CUSTOM_BG_KEY = "flipbook-custom-bg-v1";

export const DEFAULT_SETTINGS = {
  preset: "walnut-desk", // default showcase scene!
  useCustomBg: false,
  accent: null,
  layout: "auto",
  tableView: "table", // "flat" | "table" (puts book resting on desk with gentle 3D tilt)
  coverDensity: "soft",
  direction: "ltr",
  flipSpeed: "smooth",
  wheelAction: "zoom",
  soundPack: "paper", // "paper" | "magazine" | "hardcover"
  ambientMode: "off", // "off" | "rain" | "wind" | "fireplace"
  language: "en", // "en" | "hi" | "ta" | "es" | "ar"
  showLinkHints: false,
  autoplaySpeedMs: 4200,
  autoplayLoop: false,
  autoHideHint: true,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
    if (merged.preset && !BG_PRESETS.some((p) => p.id === merged.preset)) {
      merged.preset = DEFAULT_SETTINGS.preset;
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export function saveCustomBgDataUrl(dataUrl) {
  try {
    localStorage.setItem(CUSTOM_BG_KEY, dataUrl);
    return true;
  } catch {
    return false;
  }
}

export function loadCustomBgDataUrl() {
  try {
    return localStorage.getItem(CUSTOM_BG_KEY) || null;
  } catch {
    return null;
  }
}

export function resetSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(CUSTOM_BG_KEY);
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SETTINGS };
}

export function getFlipDurationMs(flipSpeed, reducedMotion) {
  if (reducedMotion || flipSpeed === "instant") return 60;
  if (flipSpeed === "fast") return 340;
  return 680;
}

export function applyVisualSettings(settings, manifestBranding = {}) {
  const root = document.documentElement;
  const ambient = document.querySelector(".ambient-bg");
  const isEmbedded = Boolean(window.__FLIPBOOK_EMBEDDED__);

  const preset = BG_PRESETS.find((p) => p.id === settings.preset) || BG_PRESETS[0];
  root.dataset.theme = preset.theme;
  root.dataset.preset = preset.id;
  root.style.setProperty("--stage-bg", preset.bg);

  if (ambient) {
    const customUrl = settings.useCustomBg ? loadCustomBgDataUrl() : null;
    if (customUrl) {
      ambient.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.16), rgba(0,0,0,0.28)), url("${customUrl}")`;
      ambient.style.backgroundSize = "cover";
      ambient.style.backgroundPosition = "center";
      ambient.style.backgroundColor = preset.bg;
    } else if (!isEmbedded) {
      const vignette =
        preset.theme === "dark"
          ? "linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0.12) 45%, rgba(0,0,0,0.34) 100%)"
          : "linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 45%, rgba(0,0,0,0.08) 100%)";
      ambient.style.backgroundImage = `${vignette}, url("./backgrounds/${preset.id}.webp")`;
      ambient.style.backgroundSize = "cover";
      ambient.style.backgroundPosition = "center";
      ambient.style.backgroundColor = preset.bg;
    } else {
      ambient.style.backgroundImage = "";
      ambient.style.backgroundColor = manifestBranding.bg_color || preset.bg;
    }
  }

  const accent = settings.accent || manifestBranding.accent_color || "#3b82f6";
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-soft", `color-mix(in srgb, ${accent} 18%, transparent)`);
  root.style.setProperty("--accent-ring", `color-mix(in srgb, ${accent} 45%, transparent)`);

  document.body.classList.toggle("show-link-hints", Boolean(settings.showLinkHints));
  document.body.classList.toggle("is-table-view", settings.tableView === "table");
  document.body.dataset.direction = settings.direction || "ltr";
}
