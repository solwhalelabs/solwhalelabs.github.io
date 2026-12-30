/* SolWhale Labs web services pricing: EUR base with local-currency display. No logging. */
(function () {
  "use strict";
  var PRICES = {"4.99":{"EUR":4.99,"AUD":8.2,"BRL":30.25,"CAD":7.65,"CHF":4.61,"CNY":35.61,"CZK":122.34,"DKK":37.3,"GBP":4.17,"HKD":41.77,"HUF":1826,"IDR":98288,"ILS":17.71,"INR":498.13,"ISK":677,"JPY":866,"KRW":7136,"MXN":106.33,"MYR":22.2,"NOK":53.04,"NZD":9.91,"PHP":343.39,"PLN":22.17,"RON":26.69,"SEK":56.06,"SGD":6.93,"THB":181.36,"TRY":275.17,"USD":5.33,"ZAR":95.18},"3":{"EUR":3,"AUD":5,"BRL":18,"CAD":5,"CHF":3,"CNY":21,"CZK":74,"DKK":22,"GBP":3,"HKD":25,"HUF":1098,"IDR":59000,"ILS":11,"INR":299,"ISK":407,"JPY":521,"KRW":4290,"MXN":64,"MYR":13,"NOK":32,"NZD":6,"PHP":206,"PLN":13,"RON":16,"SEK":34,"SGD":4,"THB":109,"TRY":165,"USD":3,"ZAR":57},"5":{"EUR":5,"AUD":8,"BRL":30,"CAD":8,"CHF":5,"CNY":36,"CZK":123,"DKK":37,"GBP":4,"HKD":42,"HUF":1829,"IDR":98000,"ILS":18,"INR":499,"ISK":678,"JPY":868,"KRW":7150,"MXN":107,"MYR":22,"NOK":53,"NZD":10,"PHP":344,"PLN":22,"RON":27,"SEK":56,"SGD":7,"THB":182,"TRY":276,"USD":5,"ZAR":95},"19":{"EUR":19,"AUD":31,"BRL":115,"CAD":29,"CHF":18,"CNY":136,"CZK":466,"DKK":142,"GBP":16,"HKD":159,"HUF":6951,"IDR":374000,"ILS":67,"INR":1897,"ISK":2576,"JPY":3298,"KRW":27172,"MXN":405,"MYR":85,"NOK":202,"NZD":38,"PHP":1307,"PLN":84,"RON":102,"SEK":213,"SGD":26,"THB":691,"TRY":1048,"USD":20,"ZAR":362},"49":{"EUR":49,"AUD":80,"BRL":297,"CAD":75,"CHF":45,"CNY":350,"CZK":1201,"DKK":366,"GBP":41,"HKD":410,"HUF":17927,"IDR":965000,"ILS":174,"INR":4891,"ISK":6644,"JPY":8505,"KRW":70074,"MXN":1044,"MYR":218,"NOK":521,"NZD":97,"PHP":3372,"PLN":218,"RON":262,"SEK":550,"SGD":68,"THB":1781,"TRY":2702,"USD":52,"ZAR":935},"79":{"EUR":79,"AUD":129.74,"BRL":478.9,"CAD":121.05,"CHF":72.95,"CNY":563.71,"CZK":1936.9,"DKK":590.5,"GBP":66,"HKD":661.21,"HUF":28901,"IDR":1556059,"ILS":280.43,"INR":7886.21,"ISK":10714,"JPY":13713,"KRW":112975,"MXN":1683.38,"MYR":351.53,"NOK":839.68,"NZD":156.85,"PHP":5436.38,"PLN":351.01,"RON":422.55,"SEK":887.46,"SGD":109.75,"THB":2871.27,"TRY":4356.42,"USD":84.34,"ZAR":1506.89},"99":{"EUR":99,"AUD":163,"BRL":600,"CAD":152,"CHF":91,"CNY":706,"CZK":2427,"DKK":740,"GBP":83,"HKD":829,"HUF":36219,"IDR":1950000,"ILS":351,"INR":9883,"ISK":13424,"JPY":17184,"KRW":141578,"MXN":2110,"MYR":441,"NOK":1052,"NZD":197,"PHP":6813,"PLN":440,"RON":530,"SEK":1112,"SGD":138,"THB":3598,"TRY":5459,"USD":106,"ZAR":1888},"149":{"EUR":149,"AUD":245,"BRL":903,"CAD":228,"CHF":138,"CNY":1063,"CZK":3653,"DKK":1114,"GBP":124,"HKD":1247,"HUF":54512,"IDR":2935000,"ILS":529,"INR":14874,"ISK":20204,"JPY":25863,"KRW":213082,"MXN":3175,"MYR":663,"NOK":1584,"NZD":296,"PHP":10253,"PLN":662,"RON":797,"SEK":1674,"SGD":207,"THB":5415,"TRY":8217,"USD":159,"ZAR":2842},"199":{"EUR":199,"AUD":327,"BRL":1206,"CAD":305,"CHF":184,"CNY":1420,"CZK":4879,"DKK":1487,"GBP":166,"HKD":1666,"HUF":72804,"IDR":3920000,"ILS":706,"INR":19865,"ISK":26984,"JPY":34542,"KRW":284586,"MXN":4240,"MYR":885,"NOK":2115,"NZD":395,"PHP":13694,"PLN":884,"RON":1064,"SEK":2235,"SGD":276,"THB":7233,"TRY":10974,"USD":212,"ZAR":3796},"249":{"EUR":249,"AUD":409,"BRL":1509,"CAD":381,"CHF":230,"CNY":1777,"CZK":6105,"DKK":1861,"GBP":208,"HKD":2084,"HUF":91097,"IDR":4905000,"ILS":884,"INR":24857,"ISK":33764,"JPY":43221,"KRW":356090,"MXN":5306,"MYR":1108,"NOK":2647,"NZD":494,"PHP":17135,"PLN":1106,"RON":1332,"SEK":2797,"SGD":346,"THB":9050,"TRY":13731,"USD":266,"ZAR":4750},"299":{"EUR":299,"AUD":491,"BRL":1813,"CAD":458,"CHF":276,"CNY":2134,"CZK":7331,"DKK":2235,"GBP":250,"HKD":2503,"HUF":109389,"IDR":5889000,"ILS":1061,"INR":29848,"ISK":40544,"JPY":51900,"KRW":427594,"MXN":6371,"MYR":1330,"NOK":3178,"NZD":594,"PHP":20576,"PLN":1328,"RON":1599,"SEK":3359,"SGD":415,"THB":10867,"TRY":16488,"USD":319,"ZAR":5703},"499":{"EUR":499,"AUD":820,"BRL":3025,"CAD":765,"CHF":461,"CNY":3561,"CZK":12234,"DKK":3730,"GBP":417,"HKD":4177,"HUF":182559,"IDR":9829000,"ILS":1771,"INR":49813,"ISK":67664,"JPY":86616,"KRW":713610,"MXN":10633,"MYR":2220,"NOK":5304,"NZD":991,"PHP":34339,"PLN":2217,"RON":2669,"SEK":5606,"SGD":693,"THB":18136,"TRY":27517,"USD":533,"ZAR":9518}};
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
      // Whole-euro prices keep the compact no-decimal display; prices with cents (e.g. 4.99) keep two decimals.
      var whole = Math.round(amount) === amount;
      var zeroDecimal = ["JPY","KRW","ISK","HUF","IDR"].indexOf(currency) !== -1;
      var dec = (whole || zeroDecimal) ? 0 : 2;
      if (currency === "CAD" || currency === "AUD" || currency === "NZD" || currency === "SGD" || currency === "HKD" || currency === "MXN") {
        var prefixes = {CAD:"CA$", AUD:"A$", NZD:"NZ$", SGD:"S$", HKD:"HK$", MXN:"MX$"};
        return prefixes[currency] + new Intl.NumberFormat("en", {minimumFractionDigits:dec, maximumFractionDigits:dec}).format(amount);
      }
      return new Intl.NumberFormat("en", {
        style: "currency", currency: currency, currencyDisplay: "narrowSymbol",
        minimumFractionDigits: dec, maximumFractionDigits: dec
      }).format(amount);
    } catch (_) {
      return currency + " " + amount;
    }
  }

  var currentCurrency = "EUR";
  var currentCountry = "";

  function apply(country) {
    currentCountry = country;
    currentCurrency = COUNTRIES[country] || "EUR";
    var nodes = document.querySelectorAll("[data-eur]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var row = PRICES[el.getAttribute("data-eur")];
      if (!row) continue;
      var value = (el.getAttribute("data-eur-prefix") || "") + format(row[currentCurrency], currentCurrency) + (el.getAttribute("data-eur-suffix") || "");
      if (el.textContent !== value) el.textContent = value;
      el.setAttribute("data-currency", currentCurrency);
    }
    var labels = document.querySelectorAll("[data-eur-label]");
    for (var j = 0; j < labels.length; j++) {
      var link = labels[j];
      var price = PRICES[link.getAttribute("data-eur-label")];
      if (!price) continue;
      var label = link.getAttribute("aria-label") || "";
      var cut = label.lastIndexOf(", ");
      if (cut >= 0) link.setAttribute("aria-label", label.slice(0, cut + 2) + format(price[currentCurrency], currentCurrency));
    }
    document.querySelectorAll("[data-currency-note]").forEach(function (note) {
      note.hidden = !country || !!COUNTRIES[country];
    });
  }

  window.SWLCurrency = {
    refresh: function () { apply(currentCountry); },
    format: function (amount) {
      var row = PRICES[String(amount)];
      return row ? format(row[currentCurrency], currentCurrency) : format(amount, "EUR");
    }
  };

  function init() {
    if (!document.querySelector("[data-eur], [data-eur-label]") && !document.querySelector("[data-currency-dynamic]")) return;
    apply(fromBrowser());
    if (typeof MutationObserver === "function") {
      var observer = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          if (records[i].addedNodes.length) {
            for (var j = 0; j < records[i].addedNodes.length; j++) {
              var n = records[i].addedNodes[j];
              if (n.nodeType === 1 && (n.matches("[data-eur], [data-eur-label]") || n.querySelector("[data-eur], [data-eur-label]"))) {
                apply(currentCountry);
                return;
              }
            }
          }
        }
      });
      observer.observe(document.body, {childList:true, subtree:true});
    }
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
})();
