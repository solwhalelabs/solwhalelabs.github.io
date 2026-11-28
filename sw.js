/* SolWhale Labs hub: caches the static offline shell only (HTML, CSS, icons, local JS, QR images).
 * It never caches wallet data, RPC responses or any cross-origin request.
 * The cache name is versioned: bump it when the shell changes.
 */
const CACHE = "solwhale-hub-shell-v8";
const SHELL = [
  "/", "/offline.html", "/404.html", "/style.css", "/manifest.webmanifest",
  "/favicon.png", "/apple-touch-icon.png",
  "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-192-maskable.png", "/icons/icon-512-maskable.png",
  "/assets/mark-64.png", "/assets/mark-192.png", "/assets/mark.svg", "/assets/hero-whale.svg",
  "/assets/donate.js", "/assets/donate-ui.js", "/assets/sw-register.js",
  "/assets/qr-sol.svg", "/assets/qr-evm.svg",
  "/assets/site.js", "/assets/site-ui.js",
  "/assets/theme-init.js", "/assets/theme-toggle.js",
  "/assets/swl.css"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; /* never touch RPC or any third-party request */
  if (!SHELL.includes(url.pathname) && req.mode !== "navigate") return; /* not shell: plain network, no caching */

  event.respondWith((async () => {
    if (req.mode === "navigate") {
      try {
        return await fetch(req);
      } catch (e) {
        return (await caches.match(req)) || (await caches.match("/offline.html")) || Response.error();
      }
    }
    return (await caches.match(req)) || fetch(req);
  })());
});
