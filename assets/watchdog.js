/* SolWhale Labs /watchdog/ preview form: cleans the domain and opens /report/?d=<domain>. Pure DOM, no inline styles. */
(function () {
  "use strict";
  var form = document.getElementById("wd-form");
  var input = document.getElementById("wd-domain");
  var errorEl = document.getElementById("wd-error");
  if (!form || !input) return;

  function cleanHost(raw) {
    var s = String(raw == null ? "" : raw).trim().toLowerCase();
    s = s.replace(/^https?:\/\//i, "").replace(/^\/\//, "");
    s = s.split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.+$/, "");
    if (!s || s.length > 253) return "";
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s)) return "";
    return s;
  }

  form.addEventListener("submit", function (e) {
    var host = cleanHost(input.value);
    if (!host) {
      e.preventDefault();
      if (errorEl) {
        errorEl.textContent = "Enter a valid domain name, such as example.com.";
        errorEl.hidden = false;
      }
      input.focus();
      return;
    }
    e.preventDefault();
    if (errorEl) errorEl.hidden = true;
    window.location.assign("/report/?d=" + encodeURIComponent(host));
  });

  if (window.SWLPay && typeof window.SWLPay.wirePayButtons === "function") {
    window.SWLPay.wirePayButtons(document);
  }
})();
