/* Shared display helpers for the read-only tools (Terminal, Post checker).
 * - Addresses show as first4…last4, with the full value in a title and a Copy button; if the clipboard is
 *   missing or refused, the button says so and the full address is shown, wrapped, to select by hand.
 *   (Same behaviour as Token Check; ported, not loaded from that repo.)
 * - Token and SOL amounts are formatted for people: grouped thousands, 2 decimals for 1 and up,
 *   up to 4 significant decimals below 1. Exact digits are kept in a title where the page shows them.
 * No network, no storage. All text goes in with textContent. */
(function (global) {
  "use strict";
  var B58RUN = /[1-9A-HJ-NP-Za-km-z]{32,88}/g;

  function shortAddr(a) { a = String(a == null ? "" : a); return a.length > 12 ? a.slice(0, 4) + "\u2026" + a.slice(-4) : a; }

  function splitAddrs(s) {
    var out = [], last = 0, m; s = String(s == null ? "" : s); B58RUN.lastIndex = 0;
    while ((m = B58RUN.exec(s))) {
      if (m.index > last) out.push({ t: s.slice(last, m.index) });
      out.push({ a: m[0] }); last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ t: s.slice(last) });
    return out;
  }

  function group(whole) { return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  // Round a non-negative decimal string to `places` fraction digits (half up), exact, no floats.
  function roundStr(whole, frac, places) {
    if (frac.length <= places) return [whole, frac];
    var keep = (whole + frac.slice(0, places)).split("").map(Number);
    if (Number(frac.charAt(places)) >= 5) {
      var i = keep.length - 1;
      while (i >= 0) { if (keep[i] === 9) { keep[i] = 0; i--; } else { keep[i]++; break; } }
      if (i < 0) keep.unshift(1);
    }
    var digits = keep.join("");
    return [digits.slice(0, digits.length - places) || "0", digits.slice(digits.length - places)];
  }

  // "8402554700.741664" -> "8,402,554,700.74"; "0.000123456" -> "0.0001235"; "42" -> "42".
  function formatAmount(ui) {
    var s = String(ui == null ? "" : ui).trim();
    var m = /^(\d+)(?:\.(\d+))?$/.exec(s);
    if (!m) return s;
    var whole = m[1].replace(/^0+(?=\d)/, ""), frac = m[2] || "", r;
    if (whole !== "0") {
      r = roundStr(whole, frac, 2);
    } else {
      var lead = (/^0*/.exec(frac) || [""])[0].length;
      if (lead === frac.length) return "0";
      r = roundStr(whole, frac, Math.min(frac.length, lead + 4));
    }
    var f = r[1].replace(/0+$/, "");
    return group(r[0]) + (f ? "." + f : "");
  }

  // Supplies for people (CONTENT-AUDIT P1-13): "8402554700.741664" -> "8.40 billion"; under a million -> formatAmount.
  function formatLarge(ui) {
    var s = String(ui == null ? "" : ui).trim();
    var m = /^(\d+)(?:\.(\d+))?$/.exec(s);
    if (!m) return s;
    var whole = m[1].replace(/^0+(?=\d)/, "");
    var units = [[12, "trillion"], [9, "billion"], [6, "million"]];
    for (var i = 0; i < units.length; i++) {
      var k = units[i][0];
      if (whole.length > k) {
        var r = roundStr(whole.slice(0, whole.length - k), whole.slice(whole.length - k), 2);
        if (r[0].length > 3 && i > 0) return "1.00 " + units[i - 1][1];   // 999.995 million rounds up to 1.00 billion
        return group(r[0]) + "." + r[1] + " " + units[i][1];
      }
    }
    return formatAmount(s);
  }

  // Integer base units + decimals -> exact decimal string ("8402554700741664", 6 -> "8402554700.741664").
  function fromBaseUnits(raw, decimals) {
    var s = String(raw), d = Number(decimals);
    if (!/^\d+$/.test(s) || !(d >= 0)) return null;
    if (!d) return s.replace(/^0+(?=\d)/, "");
    s = s.padStart(d + 1, "0");
    var whole = s.slice(0, s.length - d).replace(/^0+(?=\d)/, ""), frac = s.slice(s.length - d).replace(/0+$/, "");
    return frac ? whole + "." + frac : whole;
  }

  function addrNodes(doc, full, win) {
    var c = doc.createElement("code"); c.className = "swl-addr"; c.textContent = shortAddr(full); c.title = full;
    var b = doc.createElement("button"); b.className = "linkish swl-copy"; b.type = "button"; b.textContent = "Copy";
    b.setAttribute("aria-label", "Copy full value " + full);
    function failed() { c.textContent = full; c.className = "stc-addr-full"; b.textContent = "Couldn't copy. Select the address instead."; }
    b.addEventListener("click", function () {
      var n = (win || global).navigator;
      if (n && n.clipboard && n.clipboard.writeText) n.clipboard.writeText(full).then(function () { b.textContent = "Copied"; }, failed);
      else failed();
    });
    return [c, doc.createTextNode(" "), b];
  }

  // Fill an element with text, turning each address or signature in it into short form + Copy.
  function fill(doc, elm, text, win) {
    splitAddrs(text).forEach(function (p) {
      if (p.a) addrNodes(doc, p.a, win).forEach(function (n) { elm.appendChild(n); });
      else elm.appendChild(doc.createTextNode(p.t));
    });
    return elm;
  }

  var api = { shortAddr: shortAddr, splitAddrs: splitAddrs, formatAmount: formatAmount, formatLarge: formatLarge, fromBaseUnits: fromBaseUnits, addrNodes: addrNodes, fill: fill };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.SWLAddr = api;
})(typeof window !== "undefined" ? window : this);
