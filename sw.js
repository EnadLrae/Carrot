/* Carrot service worker: keeps the app working offline.
   RELEASE STEP: change VERSION on every upload, or phones keep the old copy.
   VERSION = "carrot-" + APP_VERSION in index.html (the tests check they match). */
const VERSION = "carrot-2.0.0";
const FILES = [
  "./", "index.html", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
  "fonts/bricolage-grotesque.woff2", "fonts/figtree-400.woff2", "fonts/figtree-600.woff2", "fonts/figtree-700.woff2"
];
const SCOPE = new URL("./", self.location).pathname; // e.g. /Carrot/
self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("carrot-") && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data === "skip") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    /* only this app's own page; other pages under the scope (like beta/) go to the network as normal */
    if (url.pathname !== SCOPE && url.pathname !== SCOPE + "index.html") return;
    e.respondWith(caches.open(VERSION).then(c => c.match("index.html")).then(r => r || fetch(req)));
    return;
  }
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(r => r || fetch(req)));
});
