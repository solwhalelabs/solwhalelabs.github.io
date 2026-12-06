/* SolWhale Labs: registers /sw.js so the pages open again offline, and shows the Install app button
 * when the browser offers installation. No storage of its own, no network calls of its own.
 * Fails quietly where service workers or install prompts are not available (many in-app wallet browsers). */
(function () {
  var deferred = null;
  function buttons() { return document.querySelectorAll("[data-install]"); }
  function show(on) { var b = buttons(); for (var i = 0; i < b.length; i++) b[i].hidden = !on; }
  try {
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      deferred = e;
      show(true);
    });
    window.addEventListener("appinstalled", function () { deferred = null; show(false); });
    document.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("[data-install]") : null;
      if (!t || !deferred) return;
      var d = deferred;
      deferred = null;
      show(false);
      try { d.prompt(); } catch (err) {}
    });
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        try { navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {}); } catch (err) {}
      });
    }
  } catch (err) {}
})();
