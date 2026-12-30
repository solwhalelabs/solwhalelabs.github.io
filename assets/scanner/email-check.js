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
    if (!d) {
      if (errEl) { errEl.textContent = "Enter a domain such as example.com."; errEl.hidden = false; }
      input.focus();
      return;
    }
    d = d.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
    if (errEl) errEl.hidden = true;
    if (btn) btn.disabled = true;
    try {
      var r = await window.SWLScanFetch(API + "?domain=" + encodeURIComponent(d));
      var data = await r.json();
      if (!r.ok || data.error) {
        if (resEl) resEl.hidden = true;
        if (errEl) { errEl.textContent = data.error || "Check failed."; errEl.hidden = false; }
      } else {
        var rec = data.records || {};
        var noMail = !(rec.mx && rec.mx.length) && !rec.spf && !rec.dmarc;
        if (noMail) {
          try {
            var probe = await window.SWLScanFetch("https://solwhale-site-scanner.solwhalelabs.workers.dev/scan?url=" + encodeURIComponent(data.domain || d));
            var probeData = await probe.json();
            if (!probe.ok && probeData && /did not resolve/i.test(String(probeData.error || ""))) {
              if (resEl) resEl.hidden = true;
              if (errEl) { errEl.textContent = "That domain did not resolve. Check the spelling and try again."; errEl.hidden = false; }
              return;
            }
          } catch (probeErr) {}
        }
        lastDomain = data.domain;
        if (resEl) resEl.hidden = false;
        if (riskEl) riskEl.textContent = data.domain + " — Spoofing risk: " + data.spoofRisk;
        if (listEl) {
          (function () {
      var list = Array.isArray(data.checks) ? data.checks : [];
      var rank = { fail: 0, warn: 1, pass: 2 };
      var issues = list.filter(function (c) { return c.status !== "pass"; }).sort(function (a, b) { return (rank[a.status] || 0) - (rank[b.status] || 0); });
      var passed = list.filter(function (c) { return c.status === "pass"; });
      function item(c) {
        return '<li class="sc-check sc-st-' + esc(c.status) + '">'
          + '<div class="sc-check-head"><span class="sc-badge">' + esc((c.status || "pass").toUpperCase()) + '</span><h4>' + esc(c.title) + '</h4></div>'
          + '<p class="sc-check-detail">' + esc(c.detail) + '</p>'
          + (c.status !== "pass" && c.fixHint ? '<p class="sc-check-fix"><strong>Fix:</strong> ' + esc(c.fixHint) + '</p>' : '')
          + '</li>';
      }
      var html = issues.map(item).join("");
      if (passed.length) {
        html += '<li class="sc-pass-wrap"><details class="sc-pass-acc"><summary>Passed checks (' + passed.length + ')</summary><ul class="sc-check-list">' + passed.map(item).join("") + '</ul></details></li>';
      }
      listEl.innerHTML = html;
    })();
        }
      }
    } catch (scanErr) {
      if (errEl) { errEl.textContent = window.SWLScanError(scanErr, "Could not reach the DNS check endpoint."); errEl.hidden = false; }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); run(input.value); });
  document.querySelectorAll("[data-demo-domain]").forEach(function (c) {
    c.addEventListener("click", function () { input.value = c.getAttribute("data-demo-domain"); run(input.value); });
  });
})();
