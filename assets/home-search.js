/* SolWhale Labs search-first homepage. Pure DOM only (no innerHTML, no inline styles). */
(function () {
  "use strict";
  var TOOLS = [
    { t: "Website Hack Check", s: "See how attackers could break into your website", h: "/website-scanner/", k: "website hack scan site domain url weakness hijack" },
    { t: "AI-Built App Check", s: "Catch leaked API keys in Lovable, Bolt and v0 apps", h: "/ai-app-check/", k: "ai app lovable bolt v0 replit base44 cursor vibe api key database supabase firebase" },
    { t: "Store Hack Check", s: "Spot card skimmers on WordPress and Shopify stores", h: "/store-check/", k: "store shop shopify wordpress woocommerce skimmer card checkout ecommerce" },
    { t: "Website Leak Check", s: "Find exposed files that leak your site's secrets", h: "/leak-check/", k: "leak leaking exposed env git backup files" },
    { t: "Attack Surface X-Ray", s: "Map the openings attackers look for on your domain", h: "/attack-surface/", k: "attack surface shadow map subdomain portal company" },
    { t: "Attack-Surface Shadow Map", s: "See subdomains, staging hosts and mail spoofing on a company domain", h: "/shadow-map/", k: "shadow map subdomain attack surface exposed staging admin dns dmarc spf b2b company domain recon hack" },
    { t: "Website Report Card", s: "Share a clean report of your website's defences", h: "/report/", k: "report card share" },
    { t: "Wi-Fi & Router Check", s: "Check your home router and smart cameras", h: "/wifi-check/", k: "wifi wi-fi router camera cameras home network office" },
    { t: "Breach Check", s: "See if your email appeared in a data leak", h: "/breach-check/", k: "breach leaked email password leak account" },
    { t: "Link & Scam Check", s: "Inspect suspicious links before you tap", h: "/link-check/", k: "link scam phishing url redirect sms text qr" },
    { t: "Phone & Device Check", s: "Review what your phone's browser exposes", h: "/device-check/", k: "phone device browser" },
    { t: "Spyware Check", s: "Look for spyware indicators on your phone", h: "/spyware-check/", k: "spyware stalkerware phone spy" },
    { t: "SPF & DMARC Check", s: "Stop scammers spoofing fake invoices from your domain", h: "/email-check/", k: "email spoof spoofing invoice invoices fake dmarc spf dkim domain" },
    { t: "Lookalike Domain Radar", s: "Catch clone domains impersonating your brand", h: "/lookalike-radar/", k: "lookalike clone impersonation brand fake domain" },
    { t: "24/7 Website & Email Watchdog", s: "Get alerted when your site or email defences change", h: "/watchdog/", k: "watchdog monitor monitoring 24/7 alert plan monthly" },
    { t: "Agency Scanner", s: "White-label website checks for client sites", h: "/agency/", k: "agency agencies clients white-label" },
    { t: "Anti-Hacking Fix Packs", s: "Fixed-price lockdown for apps, stores and domains", h: "/services/", k: "fix packs lockdown pricing plans ddos bot uptime services buy" },
    { t: "Business Security", s: "Protection plans for small businesses", h: "/security/", k: "business security pricing plans company" },
    { t: "Wallet Drainer Check", s: "Spot wallet drainers before you connect", h: "/wallet-check/", k: "wallet drainer crypto solana approval" },
    { t: "Poisoned Package Check", s: "Catch npm typosquats that steal crypto keys", h: "/package-check/", k: "npm package packages typosquat supply chain dependency" },
    { t: "NullSpy Phone Scanner", s: "Offline spyware scan that stays on your phone", h: "/nullspy/", k: "nullspy app apps android google play phone spyware offline" },
    { t: "SolWhale Browser", s: "Built-in Tor. Zero tracking.", h: "/browser/", k: "browser android tor download apps" },
    { t: "Android Testers", s: "Get both apps in two steps", h: "/testers/", k: "android testers download google play apps" },
    { t: "All Tools", s: "Browse every SolWhale tool in one place", h: "/tools/", k: "tools all" }
  ];

  var form = document.getElementById("hs-form");
  var input = document.getElementById("hs-q");
  var go = document.getElementById("hs-go");
  var results = document.getElementById("hs-results");
  var label = document.getElementById("hs-results-label");
  var list = document.getElementById("hs-results-list");
  var plus = document.getElementById("hs-plus");
  var drawer = document.getElementById("hs-drawer");
  var closeBtn = document.getElementById("hs-drawer-close");
  if (!form || !input) return;

  function looksLikeSite(v) {
    v = v.trim();
    if (!v || /\s/.test(v)) return false;
    if (/^https?:\/\//i.test(v)) return true;
    return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[\/?#].*)?$/i.test(v);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function item(href, title, sub) {
    var a = el("a", "hs-item");
    a.href = href;
    var wrap = el("span", "hs-item-text");
    wrap.appendChild(el("strong", "", title));
    wrap.appendChild(el("small", "", sub));
    a.appendChild(wrap);
    var arrow = el("span", "hs-arrow", "\u2192");
    arrow.setAttribute("aria-hidden", "true");
    a.appendChild(arrow);
    return a;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function matches(q) {
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var out = [];
    TOOLS.forEach(function (tool) {
      var hay = (tool.t + " " + tool.k).toLowerCase();
      var ok = words.every(function (w) { return hay.indexOf(w) !== -1; });
      if (ok) out.push(tool);
    });
    return out;
  }

  function render() {
    var q = input.value.trim();
    go.classList.toggle("hs-go-active", q.length > 0);
    document.body.classList.toggle("hs-typing", q.length > 0);
    clear(list);
    if (!q) { results.hidden = true; return; }
    if (looksLikeSite(q)) {
      label.textContent = "Scan website";
      list.appendChild(item("/website-scanner/?url=" + encodeURIComponent(q), "Scan " + q, "Run the live SolWhale website hack check"));
      results.hidden = false;
      return;
    }
    var found = matches(q).slice(0, 6);
    label.textContent = "Matching tools";
    if (!found.length) {
      list.appendChild(el("p", "hs-empty", "No matching tools. Try a website, or tap + to browse everything."));
    } else {
      found.forEach(function (tool) { list.appendChild(item(tool.h, tool.t, tool.s)); });
    }
    results.hidden = false;
  }

  input.addEventListener("input", render);
  form.addEventListener("submit", function (e) {
    var q = input.value.trim();
    if (!q) { e.preventDefault(); input.focus(); return; }
    if (looksLikeSite(q)) {
      e.preventDefault();
      window.location.href = "/website-scanner/?url=" + encodeURIComponent(q);
      return;
    }
    var found = matches(q);
    e.preventDefault();
    if (found.length) window.location.href = found[0].h;
  });

  /* Rotating placeholder hints */
  var HINTS = ["Search a tool or website\u2026", "Try: check my online store\u2026", "Try: scan my Wi-Fi router\u2026", "Try: check if my email leaked\u2026"];
  var hi = 0;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce) {
    setInterval(function () {
      if (input.value || document.activeElement === input) return;
      input.classList.add("hs-ph-fade");
      setTimeout(function () {
        hi = (hi + 1) % HINTS.length;
        input.setAttribute("placeholder", HINTS[hi]);
        input.classList.remove("hs-ph-fade");
      }, 250);
    }, 3600);
  }

  /* + drawer */
  function openDrawer() {
    if (!drawer) return;
    if (typeof drawer.showModal === "function") drawer.showModal(); else drawer.setAttribute("open", "");
    plus.setAttribute("aria-expanded", "true");
  }
  function closeDrawer() {
    if (!drawer) return;
    if (typeof drawer.close === "function") drawer.close(); else drawer.removeAttribute("open");
  }
  if (plus && drawer) {
    plus.addEventListener("click", openDrawer);
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    drawer.addEventListener("close", function () { plus.setAttribute("aria-expanded", "false"); plus.focus(); });
    drawer.addEventListener("click", function (e) { if (e.target === drawer) closeDrawer(); });
    var tabs = drawer.querySelectorAll(".hs-tab");
    var groups = drawer.querySelectorAll(".hs-group");
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        var f = tab.getAttribute("data-filter");
        tabs.forEach(function (t) { t.setAttribute("aria-selected", t === tab ? "true" : "false"); });
        groups.forEach(function (g) { g.hidden = !(f === "All" || g.getAttribute("data-group") === f); });
      });
    });
  }
})();
