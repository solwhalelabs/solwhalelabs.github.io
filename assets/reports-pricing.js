/* SolWhale Labs intelligence pricing: EUR base with local-currency display. No logging. */
(function () {
  "use strict";
  var PRICES = {"professional":{"EUR":199,"AUD":327,"BRL":1206,"CAD":305,"CHF":184,"CNY":1420,"CZK":4879,"DKK":1487,"GBP":166,"HKD":1666,"HUF":72804,"IDR":3920000,"ILS":706,"INR":19865,"ISK":26984,"JPY":34542,"KRW":284586,"MXN":4240,"MYR":885,"NOK":2115,"NZD":395,"PHP":13694,"PLN":884,"RON":1064,"SEK":2235,"SGD":276,"THB":7233,"TRY":10974,"USD":212,"ZAR":3796},"enterprise":{"EUR":499,"AUD":820,"BRL":3025,"CAD":765,"CHF":461,"CNY":3561,"CZK":12234,"DKK":3730,"GBP":417,"HKD":4177,"HUF":182559,"IDR":9829000,"ILS":1771,"INR":49813,"ISK":67664,"JPY":86616,"KRW":713610,"MXN":10633,"MYR":2220,"NOK":5304,"NZD":991,"PHP":34339,"PLN":2217,"RON":2669,"SEK":5606,"SGD":693,"THB":18136,"TRY":27517,"USD":533,"ZAR":9518}};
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
    try {
      if (currency === "CAD" || currency === "AUD" || currency === "NZD" || currency === "SGD" || currency === "HKD" || currency === "MXN") {
        var prefixes = {CAD:"CA$", AUD:"A$", NZD:"NZ$", SGD:"S$", HKD:"HK$", MXN:"MX$"};
        return prefixes[currency] + new Intl.NumberFormat("en", {maximumFractionDigits:0}).format(amount);
      }
      return new Intl.NumberFormat("en", {
        style: "currency", currency: currency, currencyDisplay: "narrowSymbol",
        minimumFractionDigits: 0, maximumFractionDigits: 0
      }).format(amount);
    } catch (_) {
      return currency + " " + amount;
    }
  }

  function apply(country) {
    var currency = COUNTRIES[country] || "EUR";
    var cards = document.querySelectorAll("#intelligence-platform .sw-plan");
    cards.forEach(function (card) {
      var tier = card.getAttribute("data-pricing-tier");
      var price = card.querySelector(".sw-plan-amount");
      var billing = card.querySelector(".sw-plan-billing");
      if (!price || !billing) return;
      var amount = tier === "briefing" ? 0 : PRICES[tier][currency];
      price.textContent = format(amount, currency);
      var parent = price.parentElement;
      parent.classList.toggle("sw-plan-price--long", price.textContent.length > 8);
      var suffix = billing.getAttribute("data-billing");
      billing.textContent = currency + " · " + suffix;
      card.setAttribute("data-currency", currency);
    });
    var note = document.querySelector("#intelligence-platform .sw-pricing-currency-note");
    if (note) {
      note.hidden = !country || !!COUNTRIES[country];
    }
  }

  function init() {
    if (!document.querySelector("#intelligence-platform [data-pricing-tier]")) return;
    apply(fromBrowser());
    if (typeof fetch !== "function") return;
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 4000) : null;
    fetch("/cdn-cgi/trace", {method:"GET", credentials:"omit", cache:"no-store", signal:controller ? controller.signal : undefined})
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (text) {
        var match = /(?:^|\n)loc=([A-Z]{2})(?:\r?\n|$)/.exec(text);
        if (match && match[1] !== "XX" && match[1] !== "T1") apply(match[1]);
      })
      .catch(function () {})
      .then(function () { if (timer) clearTimeout(timer); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  try {
    var eurNodes = document.querySelectorAll('[data-eur]');
    for (var i = 0; i < eurNodes.length; i++) {
      var el = eurNodes[i];
      var base = el.getAttribute('data-eur');
      var tierKey = base === '199' ? 'professional' : (base === '499' ? 'enterprise' : null);
      if (tierKey && PRICES[tierKey] && PRICES[tierKey][currency]) {
        var suffix = el.getAttribute('data-eur-suffix') || '';
        el.textContent = formatAmount(PRICES[tierKey][currency], currency) + suffix;
      }
    }
  } catch (e) {}
})();