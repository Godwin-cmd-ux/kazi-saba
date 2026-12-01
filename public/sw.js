/*
 * KAZISABA desktop offline shell.
 *
 * Registered only by the Electron desktop client. It keeps previously visited
 * pages and the Next.js static bundle available when the backend is offline.
 * Data mutations are never cached here: the desktop bridge and the global
 * outbox own those.
 */
const CACHE = "kazisaba-desktop-shell-v1";
const STATIC_PREFIXES = ["/_next/static/", "/brand/", "/icon.png", "/favicon"];

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isCacheableAsset(url) {
  return STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function offlineResponse() {
  return new Response(
    "<!doctype html><meta charset=\"utf-8\"><title>KAZISABA offline</title>" +
      "<body style=\"font-family:Inter,system-ui,sans-serif;padding:48px;color:#0f2742\">" +
      "<h1 style=\"font-size:20px\">This page has not been opened on this computer yet</h1>" +
      "<p style=\"color:#5b6b7c;max-width:560px\">Connect to the KAZISABA network once so the desktop client can cache it, then it will open offline like the rest of the module.</p>" +
      "</body>",
    { headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (isCacheableAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || offlineResponse()),
    );
    return;
  }

  // Next.js client-navigation payloads (RSC) and other same-origin GETs are
  // cached so a previously opened Management page can still be navigated to
  // while the backend is offline. Data freshness comes from the bridge.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request)) || Response.error()),
  );
});
