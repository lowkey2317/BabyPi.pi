/* BabyPi service worker — offline app shell.
   Versioned cache; API responses are never cached. Registration is guarded
   in index.html so Pi Browser environments without SW support skip it. */
const CACHE = "babypi-shell-v2";
const SHELL = ["/", "/index.html", "/terms.html", "/privacy.html",
  "/manifest.webmanifest", "/assets/favicon.png", "/assets/babypi-logo.webp"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api/") || url.pathname === "/validation-key.txt" || url.pathname === "/testnet-a2u.html") return;
  if (url.origin !== self.location.origin) return; // Pi SDK etc. go to network
  event.respondWith(
    fetch(event.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(event.request, copy));
      return res;
    }).catch(() => caches.match(event.request).then((hit) => hit || caches.match("/index.html")))
  );
});
