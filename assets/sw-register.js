/* SolWhale Labs: registers /sw.js so the pages open again offline.
 * Fails quietly where service workers are missing. No storage of its own, no network calls of its own. */
(function () {
  "use strict";
  try {
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        try { navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {}); } catch (err) {}
      });
    }
  } catch (err) {}
})();
