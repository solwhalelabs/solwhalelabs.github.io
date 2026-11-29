/* SolWhale Labs service worker.
 * No page registers this file today. It stays at /sw.js because browsers that kept a worker from an
 * older version of the site check this address for updates, and this version must replace that worker.
 * Rules, so a new deploy shows on the next load and no page is ever stale:
 *  - pages (navigations and HTML): network first; the cached copy is used only when the network fails;
 *  - hub static files under /assets/ (not /assets/checkout/): served from cache when the URL is
 *    versioned (?v=...), otherwise stale-while-revalidate;
 *  - everything else (checkout scripts, /sol-token-check/, /solwhale-watch-pay/, other hosts): untouched.
 * Installing skips waiting, activating claims open pages and deletes every older cache.
 */
const CACHE = "swl-2026-11-29-r11";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPage(req) {
  return req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: "no-store" });
    if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(event, req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const update = fetch(req).then((res) => {
    if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
    return res;
  });
  if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
  return update;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/sol-token-check/") || url.pathname.startsWith("/solwhale-watch-pay/")) return;
  if (isPage(req)) { event.respondWith(networkFirst(req)); return; }
  if (url.pathname.startsWith("/assets/") && !url.pathname.startsWith("/assets/checkout/")) {
    event.respondWith(url.searchParams.has("v") ? cacheFirst(req) : staleWhileRevalidate(event, req));
  }
});
