/* SolWhale Labs post-scan next-step panel.
 * Personalizes the Stripe checkout panel for the scanned domain and records
 * anonymous funnel events (event name, page, tier, score bucket only).
 * The scanned domain is shown on the page only and is never sent anywhere. */
(function () {
  "use strict";
  var ENDPOINT = "https://api.solwhalelabs.com/telemetry/funnel";
  var PAGES = {
    "/attack-surface/": { results: "as-results", target: "as-target" },
    "/website-scanner/": { results: "scan-results", target: "res-target", grade: "res-grade" },
    "/email-check/": { results: "email-check-results", target: "email-spoof-risk" }
  };
  var path = location.pathname.replace(/index\.html$/, "");
  if (path.charAt(path.length - 1) !== "/") path += "/";
  var cfg = PAGES[path];
  if (!cfg) return;

  var panel = document.getElementById("buy-fixes");
  var results = document.getElementById(cfg.results);
  if (!panel || !results) return;

  var TIERS = [
    { tier: "team", url: "https://buy.stripe.com/aFaeV5ezag7y4ds7OB1wY0J", eur: "79", lead: "Start 3-day trial for ", tail: " \u2014 Team" },
    { tier: "enterprise", url: "https://buy.stripe.com/cNi14f4YAaNe25k2uh1wY0I", eur: "299", lead: "Start 3-day trial \u2014 Enterprise", tail: "" },
    { tier: "shield", url: "https://buy.stripe.com/5kQdR10Ikf3u4ds2uh1wY0F", eur: "4.99", lead: "Start 3-day trial \u2014 Personal Shield", tail: "" }
  ];

  function send(payload) {
    var body = JSON.stringify(payload);
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
        if (navigator.sendBeacon(ENDPOINT, blob)) return;
      }
    } catch (_) {}
    try {
      fetch(ENDPOINT, {
        method: "POST",
        body: body,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        keepalive: true,
        credentials: "omit",
        mode: "cors"
      }).catch(function () {});
    } catch (_) {}
  }

  function cleanHost(raw) {
    var s = String(raw || "").trim().toLowerCase();
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    s = s.split(/[\/?#]/)[0];
    s = s.replace(/^[^@]*@/, "");
    s = s.replace(/:\d+$/, "").replace(/\.+$/, "");
    if (!s || s.length > 253) return "";
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) return "";
    return s;
  }

  function readDomain() {
    var el = document.getElementById(cfg.target);
    var text = el ? el.textContent : "";
    if (cfg.target === "email-spoof-risk") text = String(text).split("\u2014")[0];
    return cleanHost(text);
  }

  function readScore() {
    if (!cfg.grade) return "unknown";
    var el = document.getElementById(cfg.grade);
    var g = el ? String(el.textContent || "").trim().toUpperCase().charAt(0) : "";
    return /^[ABCDF]$/.test(g) ? g : "unknown";
  }

  function priceSpan(eur) {
    var wrap = document.createElement("span");
    wrap.className = "swu-checkout-price";
    var p = document.createElement("span");
    p.setAttribute("data-eur", eur);
    p.setAttribute("data-eur-suffix", "/mo");
    p.textContent = "\u20ac" + eur + "/mo";
    wrap.appendChild(p);
    return wrap;
  }

  function personalize(domain) {
    var h2 = panel.querySelector(".swu-sub-banner-copy h2");
    if (h2) {
      h2.textContent = "";
      h2.appendChild(document.createTextNode("Continuous monitoring for "));
      var d = document.createElement("span");
      d.className = "swu-funnel-domain";
      d.textContent = domain;
      h2.appendChild(d);
    }
    TIERS.forEach(function (t) {
      var a = panel.querySelector('a.swu-checkout-btn[href="' + t.url + '"]');
      if (!a) return;
      a.textContent = "";
      var label = document.createElement("span");
      label.className = "swu-funnel-label";
      label.appendChild(document.createTextNode(t.lead));
      if (t.tier === "team") {
        var dd = document.createElement("span");
        dd.className = "swu-funnel-domain";
        dd.textContent = domain;
        label.appendChild(dd);
      }
      if (t.tail) label.appendChild(document.createTextNode(t.tail));
      a.appendChild(label);
      a.appendChild(priceSpan(t.eur));
      a.setAttribute("data-funnel-tier", t.tier);
    });
    panel.classList.add("is-personalized");
    panel.setAttribute("data-funnel-domain", domain);
    if (window.SWLCurrency && typeof window.SWLCurrency.refresh === "function") window.SWLCurrency.refresh();
  }

  var wasVisible = false;
  var lastDomain = "";
  function check() {
    var visible = !results.hidden;
    if (!visible) { wasVisible = false; return; }
    var domain = readDomain();
    if (!domain) return;
    if (wasVisible && domain === lastDomain) return;
    wasVisible = true;
    lastDomain = domain;
    personalize(domain);
    send({ event_name: "scan_complete", page: path, score_bucket: readScore() });
  }

  if (typeof MutationObserver === "function") {
    var mo = new MutationObserver(function () { check(); });
    mo.observe(results, { attributes: true, attributeFilter: ["hidden"], childList: true, subtree: true, characterData: true });
  }
  check();

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var plan = t.closest('a[href="#buy-fixes"]');
    if (plan) {
      send({ event_name: "cta_click", page: path, tier: "choose_plan" });
      return;
    }
    var btn = t.closest("a.swu-checkout-btn");
    if (btn && panel.contains(btn)) {
      var tier = btn.getAttribute("data-funnel-tier");
      if (!tier) {
        var href = btn.getAttribute("href") || "";
        TIERS.forEach(function (x) { if (x.url === href) tier = x.tier; });
      }
      var payload = { event_name: "checkout_click", page: path };
      if (tier) payload.tier = tier;
      send(payload);
    }
  }, true);
})();
