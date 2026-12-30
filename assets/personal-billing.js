/* SolWhale Personal web subscriptions. */
(function () {
  "use strict";
  var API = "https://api.solwhalelabs.com";
  var PRICES = {"shield":{"EUR":4.99,"AUD":8.2,"BRL":30.25,"CAD":7.65,"CHF":4.61,"CNY":35.61,"CZK":122.34,"DKK":37.3,"GBP":4.17,"HKD":41.77,"HUF":1826,"IDR":98288,"ILS":17.71,"INR":498.13,"ISK":677,"JPY":866,"KRW":7136,"MXN":106.33,"MYR":22.2,"NOK":53.04,"NZD":9.91,"PHP":343.39,"PLN":22.17,"RON":26.69,"SEK":56.06,"SGD":6.93,"THB":181.36,"TRY":275.17,"USD":5.33,"ZAR":95.18},"command":{"EUR":9.99,"AUD":16.41,"BRL":60.56,"CAD":15.31,"CHF":9.23,"CNY":71.28,"CZK":244.93,"DKK":74.67,"GBP":8.35,"HKD":83.62,"HUF":3655,"IDR":196772,"ILS":35.46,"INR":997.26,"ISK":1355,"JPY":1734,"KRW":14286,"MXN":212.88,"MYR":44.45,"NOK":106.18,"NZD":19.83,"PHP":687.46,"PLN":44.39,"RON":53.43,"SEK":112.22,"SGD":13.88,"THB":363.09,"TRY":550.89,"USD":10.67,"ZAR":190.55},"apex":{"EUR":19.99,"AUD":32.83,"BRL":121.18,"CAD":30.63,"CHF":18.46,"CNY":142.64,"CZK":490.11,"DKK":149.42,"GBP":16.7,"HKD":167.31,"HUF":7313,"IDR":393742,"ILS":70.96,"INR":1995.51,"ISK":2711,"JPY":3470,"KRW":28587,"MXN":425.96,"MYR":88.95,"NOK":212.47,"NZD":39.69,"PHP":1375.61,"PLN":88.82,"RON":106.92,"SEK":224.56,"SGD":27.77,"THB":726.54,"TRY":1102.34,"USD":21.34,"ZAR":381.3}};
  var LINKS = {"shield":"https://buy.stripe.com/5kQdR10Ikf3u4ds2uh1wY0F","command":"https://buy.stripe.com/14AaEP4YAdZq8tI0m91wY0G","apex":"https://buy.stripe.com/7sY9ALgHi08A4dsecZ1wY0H"};
  var COUNTRIES = {};
  function add(currency, countries) {
    countries.split(" ").forEach(function (c) { COUNTRIES[c] = currency; });
  }
  add("EUR", "AT BE CY DE EE FI FR GR HR IE IT LT LU LV MT NL PT SI SK ES AD MC ME SM VA XK BG AX GF GP MQ RE YT PM BL MF");
  add("USD", "US PR GU VI AS MP EC SV TL");
  add("GBP", "GB IM JE GG");
  add("CHF", "CH LI");
  add("CAD", "CA"); add("AUD", "AU"); add("BRL", "BR"); add("CNY", "CN");
  add("CZK", "CZ"); add("DKK", "DK"); add("HKD", "HK"); add("HUF", "HU");
  add("IDR", "ID"); add("ILS", "IL"); add("INR", "IN"); add("ISK", "IS");
  add("JPY", "JP"); add("KRW", "KR"); add("MXN", "MX"); add("MYR", "MY");
  add("NOK", "NO"); add("NZD", "NZ"); add("PHP", "PH"); add("PLN", "PL");
  add("RON", "RO"); add("SEK", "SE"); add("SGD", "SG"); add("THB", "TH");
  add("TRY", "TR"); add("ZAR", "ZA");

  var ZONES = {
    "Europe/London":"GB","Europe/Belfast":"GB","Europe/Zurich":"CH","Europe/Vaduz":"LI",
    "Europe/Prague":"CZ","Europe/Copenhagen":"DK","Europe/Budapest":"HU","Atlantic/Reykjavik":"IS",
    "Europe/Oslo":"NO","Europe/Warsaw":"PL","Europe/Bucharest":"RO","Europe/Stockholm":"SE",
    "Europe/Istanbul":"TR","Asia/Tokyo":"JP","Asia/Seoul":"KR","Asia/Shanghai":"CN",
    "Asia/Hong_Kong":"HK","Asia/Singapore":"SG","Asia/Kolkata":"IN","Asia/Calcutta":"IN",
    "Asia/Jakarta":"ID","Asia/Makassar":"ID","Asia/Jayapura":"ID","Asia/Jerusalem":"IL",
    "Asia/Kuala_Lumpur":"MY","Asia/Manila":"PH","Asia/Bangkok":"TH",
    "Pacific/Auckland":"NZ","Pacific/Chatham":"NZ","Africa/Johannesburg":"ZA",
    "America/Toronto":"CA","America/Montreal":"CA","America/Vancouver":"CA","America/Edmonton":"CA",
    "America/Winnipeg":"CA","America/Halifax":"CA","America/St_Johns":"CA","America/Regina":"CA",
    "America/Moncton":"CA","America/Whitehorse":"CA","America/Yellowknife":"CA","America/Iqaluit":"CA",
    "America/New_York":"US","America/Chicago":"US","America/Denver":"US","America/Los_Angeles":"US",
    "America/Phoenix":"US","America/Anchorage":"US","America/Detroit":"US","America/Boise":"US",
    "America/Indiana/Indianapolis":"US","America/Kentucky/Louisville":"US","Pacific/Honolulu":"US",
    "America/Sao_Paulo":"BR","America/Bahia":"BR","America/Fortaleza":"BR","America/Manaus":"BR",
    "America/Mexico_City":"MX","America/Monterrey":"MX","America/Tijuana":"MX","America/Cancun":"MX"
  };

  function fromLocale() {
    try {
      var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
      for (var i = 0; i < langs.length; i++) {
        var parts = String(langs[i] || "").split("-");
        for (var j = 1; j < parts.length; j++) {
          var region = parts[j].toUpperCase();
          if (/^[A-Z]{2}$/.test(region)) return region;
        }
      }
    } catch (_) {}
    return "";
  }

  function fromBrowser() {
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      if (ZONES[tz]) return ZONES[tz];
      if (tz.indexOf("Australia/") === 0) return "AU";
      if (tz.indexOf("US/") === 0) return "US";
      if (tz.indexOf("Canada/") === 0) return "CA";
      if (tz.indexOf("Europe/") === 0 || tz === "Asia/Nicosia" || tz === "Asia/Famagusta") return "CY";
    } catch (_) {}
    return fromLocale();
  }


  function format(amount, currency) {
    var digits = ["JPY","KRW","ISK","HUF","IDR"].indexOf(currency) !== -1 ? 0 : 2;
    try {
      var prefixes = {USD:"$",CAD:"CA$",AUD:"A$",NZD:"NZ$",SGD:"S$",HKD:"HK$",MXN:"MX$"};
      if (prefixes[currency]) return prefixes[currency] + new Intl.NumberFormat("en", {minimumFractionDigits:digits,maximumFractionDigits:digits}).format(amount);
      return new Intl.NumberFormat("en", {style:"currency",currency:currency,currencyDisplay:"narrowSymbol",minimumFractionDigits:digits,maximumFractionDigits:digits}).format(amount);
    } catch (_) { return currency + " " + amount; }
  }
  function token() {
    try {
      var raw = window.sessionStorage.getItem("swl_auth_session");
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s.token === "string" && (!s.expiresAt || Date.parse(s.expiresAt) > Date.now())) return s.token;
      }
    } catch (_) {}
    try { return window.localStorage.getItem("swl_auth_token") || window.sessionStorage.getItem("swl_auth_token") || ""; }
    catch (_) { return ""; }
  }
  function api(path, method, body) {
    var headers = {Accept:"application/json"};
    var t = token();
    if (t) headers.Authorization = "Bearer " + t;
    if (method === "POST") headers["Content-Type"] = "application/json";
    return fetch(API + path, {
      method:method, headers:headers, credentials:"omit", cache:"no-store",
      body:method === "POST" ? JSON.stringify(body || {}) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || !d.ok) {
          var e = new Error(d.error || "Something went wrong. Please try again.");
          e.status = r.status;
          throw e;
        }
        return d;
      });
    });
  }
  function redirect(url) {
    var u;
    try { u = new URL(url); } catch (_) { throw new Error("Stripe could not be opened. Please try again."); }
    if (u.protocol !== "https:" || ["checkout.stripe.com","buy.stripe.com","billing.stripe.com"].indexOf(u.hostname) === -1) throw new Error("Stripe could not be opened. Please try again.");
    window.location.assign(u.href);
  }
  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }
  function applyCurrency(country) {
    var currency = COUNTRIES[country] || "EUR";
    document.querySelectorAll("[data-personal-tier]").forEach(function (card) {
      var tier = card.getAttribute("data-personal-tier");
      var local = card.querySelector(".pbs-local");
      if (!local || !PRICES[tier]) return;
      if (currency === "EUR") local.textContent = country && !COUNTRIES[country] ? "Local currency shown at Stripe Checkout where available" : "EUR · billed monthly";
      else local.textContent = format(PRICES[tier][currency], currency) + " " + currency + " / mo";
      var trialPrice = card.querySelector(".trial-note [data-eur]");
      if (trialPrice) {
        trialPrice.textContent = (currency === "EUR" ? "€" + PRICES[tier].EUR.toFixed(2) : format(PRICES[tier][currency], currency)) + "/mo";
        trialPrice.setAttribute("data-currency", currency);
      }
    });
  }
  function initPersonal() {
    if (!document.getElementById("plans")) return;
    applyCurrency(fromBrowser());
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 4000) : null;
    fetch("/cdn-cgi/trace", {credentials:"omit",cache:"no-store",signal:controller ? controller.signal : undefined})
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (text) {
        var m = /(?:^|\n)loc=([A-Z]{2})(?:\r?\n|$)/.exec(text);
        if (m && m[1] !== "XX" && m[1] !== "T1") applyCurrency(m[1]);
      })
      .catch(function () {})
      .then(function () { if (timer) clearTimeout(timer); });

    var busy = false;
    function reset() {
      busy = false;
      document.querySelectorAll("[data-subscribe]").forEach(function (a) {
        a.removeAttribute("aria-disabled");
        a.textContent = a.getAttribute("data-label");
      });
    }
    window.addEventListener("pageshow", reset);
    document.querySelectorAll("[data-subscribe]").forEach(function (a) {
      a.setAttribute("data-label", a.textContent);
      a.addEventListener("click", function (event) {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (busy) return;
        busy = true;
        var tier = a.getAttribute("data-subscribe");
        a.setAttribute("aria-disabled","true");
        a.textContent = "Opening Stripe…";
        setText("personal-checkout-status","");
        api("/billing/checkout","POST",{tier:tier}).then(function (d) {
          redirect(d.url);
        }).catch(function (e) {
          if (e.status === 401) {
            reset();
            var status = document.getElementById("personal-checkout-status");
            status.textContent = "Your session has ended. Sign in again, or continue to Stripe Checkout and use your SolWhale email address. ";
            var sign = document.createElement("a");
            sign.href = "/login/"; sign.textContent = "Sign in";
            var cont = document.createElement("a");
            cont.href = LINKS[tier]; cont.textContent = "Continue to Stripe Checkout";
            status.appendChild(sign);
            status.appendChild(document.createTextNode(" · "));
            status.appendChild(cont);
            return;
          }
          if (e.status && e.status < 500) {
            reset();
            setText("personal-checkout-status",e.message);
            return;
          }
          redirect(LINKS[tier]);
        });
      });
    });
  }

  var NAMES = {core:"Core",shield:"Shield",command:"Command",apex:"Apex"};
  var STATUS = {active:"Active",trialing:"Trial",past_due:"Payment past due",canceled:"Canceled",unpaid:"Unpaid",incomplete:"Awaiting payment",incomplete_expired:"Expired",paused:"Paused"};
  function date(sec) {
    return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric"}).format(new Date(sec*1000));
  }
  function initAccount() {
    if (!document.getElementById("account-subscription")) return;
    var success = new URLSearchParams(window.location.search).get("checkout") === "success";
    var signedOutNotice = document.getElementById("account-checkout-signedout");
    if (signedOutNotice) signedOutNotice.hidden = !success;
    var manage = document.getElementById("account-manage-subscription");
    var refresh = document.getElementById("account-refresh-subscription");
    var attempts = 0, timer = null, loading = false;

    function render(d) {
      var tier = Object.prototype.hasOwnProperty.call(NAMES,d.entitlement_tier) ? d.entitlement_tier : "core";
      setText("account-subscription-tier",NAMES[tier]);
      var bizEl = document.getElementById("account-business-tier");
      var bizBtn = document.getElementById("account-open-business");
      if (bizEl) {
        if (d.business_tier) {
          var bName = d.business_tier === "enterprise" ? "Business Enterprise (up to 25 domains · Hourly)" : "Business Team (up to 5 domains · Daily)";
          bizEl.textContent = "SolWhale Business: " + bName;
          bizEl.hidden = false;
        } else {
          bizEl.hidden = true;
        }
      }
      if (bizBtn) bizBtn.hidden = !d.business_tier;
      var s = d.subscription;
      var detail = "Your Core membership includes essential Android checks and personal web tools.";
      if (s) {
        detail = "Stripe · " + (NAMES[s.tier] || "Personal") + " · " + (STATUS[s.status] || s.status);
        if (s.current_period_end && s.active) detail += " · " + (s.cancel_at_period_end ? "Ends " : "Renews ") + date(s.current_period_end);
        if (s.status === "past_due") detail += ". Update your payment method to restore access.";
      } else if (d.google_play) {
        detail = "Google Play · " + NAMES[d.google_play.tier] + " · Active";
      } else if (tier !== "core") {
        detail = "Your Personal membership is active on this account.";
      }
      if (s && d.google_play) detail += ". Google Play: " + NAMES[d.google_play.tier] + ". Your highest active tier applies.";
      if (d.email_verified === false) detail = "Add and confirm your email address to link a web subscription to this account.";
      setText("account-subscription-detail",detail);
      var time = new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit"}).format(new Date((d.synced_at || Date.now()/1000)*1000));
      setText("account-subscription-sync","Synced at " + time + " · SolWhale Android, SolWhale Browser, and web");
      manage.hidden = !d.can_manage_subscription;
      if (success) {
        setText("account-checkout-notice",s && s.active ? "Checkout complete. Your Personal membership is active." : "Checkout complete. We are waiting for Stripe to confirm your subscription. If you used a different email at checkout, sign in with that email.");
      }
    }
    function load() {
      if (loading) return;
      if (timer) { clearTimeout(timer); timer = null; }
      if (!token()) return;
      loading = true;
      refresh.disabled = true;
      api("/billing/status","GET").then(function (d) {
        render(d);
        if (success && !(d.subscription && d.subscription.active) && attempts < 10) {
          attempts++;
          timer = setTimeout(load,3000);
        }
      }).catch(function (e) {
        setText("account-subscription-sync",e.status === 401 ? "Sign in again to view your Personal membership." : "Could not sync your membership. Select Refresh to try again.");
        if (e.status === 401) {
          manage.hidden = true;
          setText("account-subscription-tier","—");
          setText("account-subscription-detail","");
        }
      }).then(function () {
        loading = false; refresh.disabled = false;
      });
    }
    refresh.addEventListener("click",load);
    manage.addEventListener("click",function () {
      manage.disabled = true;
      manage.textContent = "Opening Stripe…";
      setText("account-subscription-error","");
      api("/billing/portal","POST",{}).then(function (d) { redirect(d.url); }).catch(function (e) {
        setText("account-subscription-error",e.message);
        manage.disabled = false;
        manage.textContent = "Manage subscription";
      });
    });
    window.addEventListener("pageshow",function (e) {
      manage.disabled = false; manage.textContent = "Manage subscription";
      if (e.persisted) load();
    });
    document.addEventListener("visibilitychange",function () {
      if (document.visibilityState === "visible") load();
    });
    var signout = document.getElementById("account-signout");
    if (signout) signout.addEventListener("click",function () { if (timer) clearTimeout(timer); });
    load();
  }
  function init() { initPersonal(); initAccount(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",init);
  else init();
})();
