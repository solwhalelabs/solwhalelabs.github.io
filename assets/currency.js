/* SolWhale Labs automatic country currency display (no switcher UI, no logging). */
(function () {
  "use strict";
  var GEO_API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/geo";
  var RATES = {
    USD: { symbol: "$", rate: 1 },
    GBP: { symbol: "\u00a3", rate: 0.79 },
    EUR: { symbol: "\u20ac", rate: 0.92 },
    CAD: { symbol: "C$", rate: 1.38 },
    AUD: { symbol: "A$", rate: 1.54 }
  };

  function guessFromBrowser() {
    try {
      var tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || "").toLowerCase();
      if (tz === "europe/london" || tz === "europe/belfast") return "GBP";
      if (tz.indexOf("australia/") === 0) return "AUD";
      if (tz.indexOf("america/toronto") === 0 || tz.indexOf("america/vancouver") === 0 || tz.indexOf("america/montreal") === 0 || tz.indexOf("america/edmonton") === 0 || tz.indexOf("america/winnipeg") === 0 || tz.indexOf("america/halifax") === 0) return "CAD";
      if (tz.indexOf("europe/") === 0) return "EUR";
      var lang = (navigator.language || "").toUpperCase();
      if (lang.indexOf("-GB") !== -1) return "GBP";
      if (lang.indexOf("-AU") !== -1) return "AUD";
      if (lang.indexOf("-CA") !== -1) return "CAD";
      if (/-(DE|FR|ES|PT|IT|NL|BE|AT|IE|FI|GR|CY|SK|SI|EE|LV|LT|LU|MT|HR)$/.test(lang)) return "EUR";
    } catch (_) {}
    return "USD";
  }

  function applyCurrency(code) {
    var cfg = RATES[code] || RATES.USD;
    var nodes = document.querySelectorAll("[data-usd]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var usd = parseFloat(el.getAttribute("data-usd") || "0");
      if (!isFinite(usd) || usd <= 0) continue;
      var amount = Math.round(usd * cfg.rate);
      var prefix = el.getAttribute("data-usd-prefix") || "";
      var suffix = el.getAttribute("data-usd-suffix") || "";
      el.textContent = prefix + cfg.symbol + amount + suffix;
    }
  }

  function init() {
    var nodes = document.querySelectorAll("[data-usd]");
    if (!nodes.length) return;
    var fallback = guessFromBrowser();
    applyCurrency(fallback);
    if (typeof fetch === "function") {
      fetch(GEO_API, { method: "GET", mode: "cors", cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && d.currency && RATES[d.currency]) applyCurrency(d.currency);
        })
        .catch(function () {});
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
