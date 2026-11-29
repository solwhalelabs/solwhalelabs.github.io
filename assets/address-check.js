/*! SolWhale Labs: Solana address box check (MIT). No network calls.
 * Forms marked data-swl-address check their address input in the page instead of the browser's
 * pattern popup: the value is trimmed, Ethereum-style input (0x..., or 40 hex characters) and
 * anything that is not a 32-byte base58 Solana address shows one inline message and does not submit.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLAddress = api;
  if (typeof document !== "undefined") api.wire(document);
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var MESSAGE = "Enter a Solana address, for example a token mint or wallet. Ethereum addresses aren't supported yet.";
  var ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

  function b58len(s) {            // number of bytes s decodes to, or -1 if s is not base58
    var bytes = [0];
    for (var i = 0; i < s.length; i++) {
      var v = ALPHABET.indexOf(s[i]);
      if (v < 0) return -1;
      var carry = v;
      for (var j = 0; j < bytes.length; j++) { carry += bytes[j] * 58; bytes[j] = carry & 0xff; carry >>= 8; }
      while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
    }
    var zeros = 0;
    while (zeros < s.length && s[zeros] === "1") zeros++;
    var n = bytes.length;
    while (n > 1 && bytes[n - 1] === 0) n--;       // drop leading zero bytes of the number itself
    if (n === 1 && bytes[0] === 0) n = 0;
    return zeros + n;
  }

  // Returns the trimmed address when it is a Solana address, otherwise null.
  function check(value) {
    var v = String(value == null ? "" : value).trim();
    if (!v) return null;
    if (/^0x/i.test(v) || /^(0x)?[0-9a-fA-F]{40}$/.test(v)) return null;
    if (v.length < 32 || v.length > 44) return null;
    return b58len(v) === 32 ? v : null;
  }

  // A "Check a token" link marked data-swl-check="<input id>": focus the box when it is empty,
  // or submit its form (through the same check) when something is typed in it.
  function wireCta(doc) {
    var ctas = doc.querySelectorAll ? doc.querySelectorAll("[data-swl-check]") : [];
    Array.prototype.forEach.call(ctas, function (a) {
      a.addEventListener("click", function (ev) {
        var input = doc.getElementById(a.getAttribute("data-swl-check"));
        if (!input || !input.form) return;
        ev.preventDefault();
        if (String(input.value).trim() && input.form.requestSubmit) { input.form.requestSubmit(); return; }
        input.focus();
        if (input.scrollIntoView) input.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    });
  }

  function wire(doc) {
    wireCta(doc);
    var forms = doc.querySelectorAll ? doc.querySelectorAll("form[data-swl-address]") : [];
    Array.prototype.forEach.call(forms, function (form) {
      var input = form.querySelector("input[name]");
      var msg = doc.getElementById(form.getAttribute("data-swl-address"));
      if (!input || !msg) return;
      form.setAttribute("novalidate", "");
      input.addEventListener("input", function () { msg.textContent = ""; input.removeAttribute("aria-invalid"); });
      form.addEventListener("submit", function (ev) {
        var ok = check(input.value);
        if (!ok) {
          ev.preventDefault();
          msg.textContent = MESSAGE;
          input.setAttribute("aria-invalid", "true");
          return;
        }
        input.value = ok;
        msg.textContent = "";
        input.removeAttribute("aria-invalid");
      });
    });
  }

  return { MESSAGE: MESSAGE, check: check, wire: wire };
});
