/* SolWhale Labs: registers /sw.js so the pages open again offline.
 * The footer Install app button is shown only when the browser fires beforeinstallprompt.
 * It stays hidden when the site is already running as an app (display-mode standalone
 * or navigator.standalone), after install, and where the browser does not offer installation.
 * On iOS Safari, which has no install event, a short Add to Home Screen hint is shown instead,
 * and only when the page is not already running as an app.
 * Fails quietly where service workers are missing. No storage of its own, no network calls of its own. */
(function () {
  var deferred = null;

  function installed() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
    } catch (e) {}
    return !!navigator.standalone;
  }

  function iosSafari() {
    var ua = navigator.userAgent || "";
    if (/CriOS|FxiOS|EdgiOS|OPiOS|OptiOS/i.test(ua)) return false;
    var ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return ios && /Safari/i.test(ua);
  }

  function set(sel, on) {
    var n = document.querySelectorAll(sel);
    for (var i = 0; i < n.length; i++) n[i].hidden = !on;
  }

  function hideAll() {
    set("[data-install]", false);
    set("[data-install-hint]", false);
  }

  function showInstall() {
    if (installed() || !deferred) { hideAll(); return; }
    set("[data-install]", true);
    set("[data-install-hint]", false);
  }

  function showHint() {
    if (installed() || deferred) { hideAll(); if (deferred) showInstall(); return; }
    if (iosSafari()) { set("[data-install]", false); set("[data-install-hint]", true); }
    else hideAll();
  }

  try {
    if (installed()) {
      hideAll();
    } else {
      window.addEventListener("beforeinstallprompt", function (e) {
        if (iosSafari()) return; // iOS Safari has no install event; keep the Home Screen hint
        e.preventDefault();
        deferred = e;
        showInstall();
      });
      window.addEventListener("appinstalled", function () { deferred = null; hideAll(); });
      document.addEventListener("click", function (e) {
        var t = e.target && e.target.closest ? e.target.closest("[data-install]") : null;
        if (!t || !deferred) return;
        var d = deferred;
        deferred = null;
        hideAll();
        try { d.prompt(); } catch (err) {}
      });
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", showHint);
      else showHint();
    }
    if (window.matchMedia) {
      try {
        var mq = window.matchMedia("(display-mode: standalone)");
        var onMq = function () { if (installed()) hideAll(); };
        if (mq.addEventListener) mq.addEventListener("change", onMq);
        else if (mq.addListener) mq.addListener(onMq);
      } catch (err) {}
    }
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        try { navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function () {}); } catch (err) {}
      });
    }
  } catch (err) {}
})();
