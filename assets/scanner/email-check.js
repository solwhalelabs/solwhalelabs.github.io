(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/email-check";
  var form = document.getElementById("email-check-form");
  var input = document.getElementById("email-domain-input");
  var btn = document.getElementById("email-check-btn");
  var errEl = document.getElementById("email-check-error");
  var resEl = document.getElementById("email-check-results");
  var riskEl = document.getElementById("email-spoof-risk");
  var listEl = document.getElementById("email-check-list");
  var lastDomain = "";

  if (!form || !input) return;

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  async function run(domain) {
    var d = (domain || "").trim();
    if (!d) { input.focus(); return; }
    if (errEl) errEl.hidden = true;
    if (btn) btn.disabled = true;
    try {
      var r = await fetch(API + "?domain=" + encodeURIComponent(d));
      var data = await r.json();
      if (!r.ok || data.error) {
        if (resEl) resEl.hidden = true;
        if (errEl) { errEl.textContent = data.error || "Check failed."; errEl.hidden = false; }
      } else {
        lastDomain = data.domain;
        if (resEl) resEl.hidden = false;
        if (riskEl) riskEl.textContent = data.domain + " — Spoofing risk: " + data.spoofRisk;
        if (listEl) {
          listEl.innerHTML = data.checks.map(function (c) {
            return '<li class="sc-check sc-st-' + esc(c.status) + '">'
              + '<div class="sc-check-head"><span class="sc-badge">' + esc(c.status.toUpperCase()) + '</span><h4>' + esc(c.title) + '</h4></div>'
              + '<p class="sc-check-detail">' + esc(c.detail) + '</p>'
              + (c.status !== "pass" ? '<p class="sc-check-fix"><strong>Fix:</strong> ' + esc(c.fixHint) + '</p>' : '')
              + '</li>';
          }).join("");
        }
      }
    } catch {
      if (errEl) { errEl.textContent = "Could not reach the DNS check endpoint."; errEl.hidden = false; }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); run(input.value); });
  document.querySelectorAll("[data-demo-domain]").forEach(function (c) {
    c.addEventListener("click", function () { input.value = c.getAttribute("data-demo-domain"); run(input.value); });
  });
  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () { return lastDomain ? ("Email DNS for " + lastDomain) : ""; });
  }
})();
