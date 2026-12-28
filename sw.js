/* SolWhale Labs service worker. Caches the same-origin static shell only, so the pages open again offline.
 * Lookup results are never cached and never touched. The rules:
 *  - other hosts (check-api.solwhalelabs.com, RPC nodes, price sources): not intercepted at all;
 *  - any request that is not a GET, or that carries a Range header: not intercepted;
 *  - pages (HTML): network first. The page is stored under its address without any query string; a page
 *    opened with a query string (for example ?q=) is fetched from the network and never stored, and
 *    the stored shell is used only when the network fails;
 *  - static files (js, css, images, icons): a versioned address (?v=...) is served cache first; an
 *    unversioned one is network first with the stored copy as fallback; an address with any other query
 *    string is not intercepted;
 *  - checkout scripts, the watch-pay path, Dust Sweeper (with or without a trailing slash),
 *    Contract Check, Token Check, the wallet scripts, and the wallet logos under /assets/wallets/: not intercepted;
 *  - only complete, same-origin, non-redirected 200 responses are stored.
 * Activating deletes every other cache. Change VERSION whenever these rules change.
 */
const VERSION = "2026-12-28-r64";
const CACHE = "swl-pwa-" + VERSION;
const SHELL = ["/", "/services/", "/assets/site.css?v=20261228apps", "/assets/nav.js", "/assets/mark.svg", "/assets/brand/lockup-horizontal-dark-transparent.svg?v=20261228osa", "/assets/footer-unified.css?v=20261228osa", "/icons/icon-192.png", "/assets/home-v4.css?v=v4c", "/assets/home-v5.css?v=v5c", "/assets/home-search.js?v=hs4", "/assets/services-plans.css?v=fresh1227", "/assets/services-plans.js?v=sp2", "/assets/gumroad-overlay.css?v=go2", "/shadow-map/", "/assets/shadow-map.css?v=sm1", "/assets/shadow-map.js?v=sm1", "/community/", "/assets/community.css?v=cm3", "/assets/community.js?v=cm2"];
const STATIC_FILE = /\.(?:js|css|png|svg|ico|webp|jpe?g|woff2?)$/i;
const VERSIONED = /^\?v=[A-Za-z0-9._-]+$/;
const PASS_THROUGH = ["/assets/checkout/", "/solwhale-watch-pay/", "/sw.js", "/assets/dust-sweeper/", "/assets/wallet.js", "/assets/wallet-detect.js", "/assets/wallets/", "/assets/evm-token-check/", "/dust-sweeper", "/contract-check/", "/sol-token-check/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(SHELL.map((p) => cache.add(new Request(p, { cache: "reload" })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPage(req, url) {
  if (req.mode === "navigate") return true;
  const last = url.pathname.split("/").pop();
  return (req.headers.get("accept") || "").includes("text/html") && (last === "" || !last.includes(".") || last.endsWith(".html"));
}

function storable(res) {
  if (!res || res.status !== 200 || res.type !== "basic" || res.redirected) return false;
  return !/no-store/i.test(res.headers.get("cache-control") || "");
}

async function putSafe(cache, key, res) {
  try { await cache.put(key, res); } catch (e) {}
}

function shellKey(url) {
  return url.origin + url.pathname;
}

async function pageNetworkFirst(req, url) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: "no-store" });
    if (url.search === "" && storable(res)) await putSafe(cache, shellKey(url), res.clone());
    return res;
  } catch (e) {
    const hit = (await cache.match(shellKey(url))) || (await cache.match(self.location.origin + "/")) || (await cache.match(self.location.origin + "/check/"));
    if (hit) return hit;
    return new Response("You are offline. Open SolWhale Labs again when you are back online.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
}

async function staticNetworkFirst(req, url) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (storable(res)) await putSafe(cache, shellKey(url), res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(shellKey(url));
    if (hit) return hit;
    throw e;
  }
}

async function staticCacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (storable(res)) await putSafe(cache, req.url, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (PASS_THROUGH.some((p) => url.pathname.startsWith(p))) return;
  if (isPage(req, url)) { event.respondWith(pageNetworkFirst(req, url)); return; }
  if (!STATIC_FILE.test(url.pathname)) return;
  if (VERSIONED.test(url.search)) { event.respondWith(staticCacheFirst(req)); return; }
  if (url.search === "") { event.respondWith(staticNetworkFirst(req, url)); return; }
});
