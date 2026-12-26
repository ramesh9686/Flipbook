/* Auto-generated offline Service Worker for flipbook 'demo-book' */
const CACHE_NAME = "flipbook-demo-book-74ea2ce159";
const PRECACHE_URLS = [
  "./manifest.json",
  "./search.json",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./pages/001.webp",
  "./thumbs/001.webp",
  "./pages/002.webp",
  "./thumbs/002.webp",
  "./pages/003.webp",
  "./thumbs/003.webp",
  "./pages/004.webp",
  "./thumbs/004.webp",
  "./pages/005.webp",
  "./thumbs/005.webp",
  "./pages/006.webp",
  "./thumbs/006.webp"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("flipbook-demo-book-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (!response || response.status !== 200 || response.type !== "basic") return response;
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      });
    })
  );
});
