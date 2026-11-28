/* Register the static offline-shell service worker. Same-origin only. */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {
      /* Registration can fail in some embedded browsers; the site works without it. */
    });
  });
}
