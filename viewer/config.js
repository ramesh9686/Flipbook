/**
 * Viewer runtime configuration.
 *
 * For local testing (serving repo root `e:\Flipbook`), `../books` points at local books/.
 * For production (Phase 4 on Cloudflare Pages + R2), set `booksBaseUrl` to:
 *   "https://static.ramesh13.online/books"
 *
 * You can also override per-link via URL query parameters:
 *   ?book=<slug>&base=<url-encoded-base-url>
 */
window.FLIPBOOK_CONFIG = {
  booksBaseUrl: "../books",
  defaultBook: "sample-book",
  lazyWindow: 3,
  autoplayIntervalMs: 4200,
};
