/* Carrot BETA service worker (scope /Carrot/beta/).
   RELEASE STEP: change VERSION on every upload, or phones keep the old copy.
   Caches are named "carrotbeta-…" so they never collide with the main app's "carrot-…" caches
   (the main worker deletes every other "carrot-" cache when it updates). */
const VERSION = "carrotbeta-2.0.0-beta.8"; /* = "carrotbeta-" + APP_VERSION in index.html */
const FILES = [
  "./", "index.html", "manifest.webmanifest",
  "../icons/icon-192.png", "../icons/icon-512.png", "../icons/icon-maskable-512.png", "../icons/apple-touch-icon.png",
  "../fonts/bricolage-grotesque.woff2", "../fonts/figtree-400.woff2", "../fonts/figtree-600.woff2", "../fonts/figtree-700.woff2"
];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("carrotbeta-") && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "skip") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    /* only this worker's own cache, so a page load never gets the main app's index.html */
    e.respondWith(caches.open(VERSION).then(c => c.match("index.html")).then(r => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(r => r || fetch(req)));
});
