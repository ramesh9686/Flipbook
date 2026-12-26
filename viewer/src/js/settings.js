/**
 * FlipHTML5-style customization settings persisted in localStorage.
 */
export const BG_PRESETS = [
  { id: "obsidian", label: "Obsidian", theme: "dark", bg: "#0b0f19", glowA: "rgba(59,130,246,0.16)", glowB: "rgba(16,185,129,0.10)" },
  { id: "linen", label: "Warm Linen", theme: "light", bg: "#eeece6", glowA: "rgba(59,130,246,0.12)", glowB: "rgba(245,158,11,0.11)" },
  { id: "charcoal", label: "Charcoal", theme: "dark", bg: "#17181c", glowA: "rgba(148,163,184,0.13)", glowB: "rgba(71,85,105,0.14)" },
  { id: "indigo", label: "Midnight", theme: "dark", bg: "#0e1026", glowA: "rgba(99,102,241,0.22)", glowB: "rgba(168,85,247,0.14)" },
  { id: "forest", label: "Sage", theme: "dark", bg: "#0c1714", glowA: "rgba(16,185,129,0.18)", glowB: "rgba(45,212,191,0.10)" },
  { id: "paper", label: "Pure Paper", theme: "light", bg: "#f6f7f9", glowA: "rgba(148,163,184,0.14)", glowB: "rgba(59,130,246,0.08)" },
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

export const DEFAULT_SETTINGS = {
  preset: null, // null = auto from prefers-color-scheme & manifest branding
  accent: null, // null = manifest.branding.accent_color or #3b82f6
  layout: "auto", // "auto" | "double" | "single"
  coverDensity: "soft", // "soft" | "hard"
  direction: "ltr", // "ltr" | "rtl"
  flipSpeed: "smooth", // "smooth" | "fast" | "instant"
  wheelAction: "zoom", // "zoom" | "flip"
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
    return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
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

export function resetSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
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

  // Resolve preset or system theme
  let preset = BG_PRESETS.find((p) => p.id === settings.preset) || null;
  if (!preset) {
    let savedTheme = null;
    try {
      savedTheme = localStorage.getItem("flipbook-theme");
    } catch {
      savedTheme = null;
    }
    const prefersLight =
      savedTheme === "light" ||
      (!savedTheme && window.matchMedia("(prefers-color-scheme: light)").matches);
    preset = BG_PRESETS.find((p) => p.id === (prefersLight ? "linen" : "obsidian"));
  }

  root.dataset.theme = preset.theme;
  root.dataset.preset = preset.id;
  root.style.setProperty("--stage-bg", preset.bg);
  root.style.setProperty("--stage-glow-a", preset.glowA);
  root.style.setProperty("--stage-glow-b", preset.glowB);

  // Per-book branding background tint applies only in default dark mode (no manual preset override)
  if (ambient) {
    if (!settings.preset && preset.theme === "dark" && manifestBranding.bg_color) {
      const bg = manifestBranding.bg_color;
      ambient.style.background = `radial-gradient(circle at 50% 42%, color-mix(in srgb, ${bg} 78%, #1e293b) 0%, ${bg} 100%)`;
    } else {
      ambient.style.background = preset.bg;
    }
  }

  // Accent color
  const accent = settings.accent || manifestBranding.accent_color || "#3b82f6";
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-soft", `color-mix(in srgb, ${accent} 18%, transparent)`);
  root.style.setProperty("--accent-ring", `color-mix(in srgb, ${accent} 45%, transparent)`);

  // Direction & link hints classes
  document.body.classList.toggle("show-link-hints", Boolean(settings.showLinkHints));
  document.body.dataset.direction = settings.direction || "ltr";
}
