/**
 * Optional Module (A1): Register Service Worker for installable offline PWA mode.
 * Lazy-loaded ONLY when `manifest.features.pwa === true` on http/https origins.
 */
export function registerBookPwa({ bookUrl }) {
  if (!("serviceWorker" in navigator)) return;
  if (window.location.protocol !== "https:" && window.location.protocol !== "http:") return;

  const swUrl = `${bookUrl.replace(/\/+$/, "")}/sw.js`;
  navigator.serviceWorker.register(swUrl).catch(() => {
    // Never disrupt reading if SW scope is restricted
  });
}
