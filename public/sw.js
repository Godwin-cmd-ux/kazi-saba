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

/*
 * Next.js appends a cache-busting `?_rsc=` id to every client-navigation
 * payload and the finance/HR forms redirect with `?saved=<flash message>`.
 * Both describe the same page, so the cached copy is stored under the plain
 * URL. Without this an offline re-render after a save missed the cache and the
 * App Router threw, which surfaced as "a client-side exception has occurred".
 */
const REDUNDANT_PARAMS = ["_rsc", "saved"];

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

/** The URL the page is really about, without the router's bookkeeping. */
function cacheKeyFor(request) {
  const url = new URL(request.url);
  let changed = false;
  for (const param of REDUNDANT_PARAMS) {
    if (url.searchParams.has(param)) {
      url.searchParams.delete(param);
      changed = true;
    }
  }
  if (!changed) return null;
  try {
    // Keep the request headers: responses are cached with `Vary: RSC`, so the
    // lookup must carry the same headers to match.
    return new Request(url.toString(), { method: "GET", headers: request.headers });
  } catch {
    return null;
  }
}

async function remember(key, response) {
  if (!response.ok) return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(key, response.clone());
  } catch {
    // Quota or an unsupported response: caching is best-effort.
  }
}

async function recall(request, key) {
  return (await caches.match(key)) || (key === request ? null : await caches.match(request));
}

function offlineResponse() {
  return new Response(
    "<!doctype html><meta charset=\"utf-8\"><title>KAZISABA offline</title>" +
      "<body style=\"font-family:Inter,system-ui,sans-serif;padding:48px;color:#0f2742\">" +
      "<h1 style=\"font-size:20px\">This page has not been opened on this computer yet</h1>" +
      "<p style=\"color:#5b6b7c;max-width:560px\">Connect to the KAZISABA network once so the desktop client can cache it, then it will open offline like the rest of the module.</p>" +
      "<p style=\"color:#5b6b7c;max-width:560px\">Ukurasa huu haujafunguliwa kwenye kompyuta hii bado. Unganisha mtandao wa KAZISABA mara moja ili ufunguke nje ya mtandao.</p>" +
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
            void remember(request, response);
            return response;
          }),
      ),
    );
    return;
  }

  const key = cacheKeyFor(request) ?? request;

  event.respondWith(
    (async () => {
      try {
        const response = await fetch(request);
        void remember(key, response);
        return response;
      } catch {
        // Offline: reuse the page or payload already held on this computer.
        const cached = await recall(request, key);
        if (cached) return cached;
        // A document navigation still deserves a readable answer; an RSC
        // payload has no HTML equivalent, so it fails and the app's error
        // boundary explains that the page has not been opened yet.
        if (request.mode === "navigate") return offlineResponse();
        return Response.error();
      }
    })(),
  );
});
