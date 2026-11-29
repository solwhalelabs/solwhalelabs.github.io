/* SolWhale Labs: retired service worker.
 * Earlier versions cached an offline copy of the old site. This version only removes those
 * caches and unregisters itself, so returning visitors always get the current site from the network.
 * Keep this file at /sw.js for a while: browsers check this address for updates.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((clients) => clients.forEach((c) => c.navigate(c.url)))
  );
});
