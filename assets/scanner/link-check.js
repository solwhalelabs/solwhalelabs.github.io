(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/link-check";
  var form = document.getElementById("link-form");
  var input = document.getElementById("link-url");
  var btn = document.getElementById("link-btn");
  var statusEl = document.getElementById("link-status");
  var errEl = document.getElementById("link-error");
  var resultsEl = document.getElementById("link-results");
  var targetEl = document.getElementById("lc-target");
  var metaEl = document.getElementById("lc-meta");
  var cntFail = document.getElementById("lc-fail");
  var cntWarn = document.getElementById("lc-warn");
  var cntPass = document.getElementById("lc-pass");
  var checksEl = document.getElementById("lc-checks");
  var hopsBody = document.getElementById("lc-hops-body");
  var lastTarget = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function render(data) {
    lastTarget = data.finalUrl || data.inputUrl || "";
    targetEl.textContent = data.finalUrl || data.inputUrl;
    var ageTxt = data.rdap && data.rdap.available && data.rdap.ageDays != null
      ? "Domain age: " + data.rdap.ageDays + " days"
      : "RDAP age: unavailable";
    metaEl.textContent = "Final HTTP " + (data.finalStatus || "n/a") + " | " + data.redirectCount + " redirect(s) | " + ageTxt;
    // An unavailable data source is not evidence of a problem with the target.
    var unavailable = function (c) { return c.id === "domain-age" && data.rdap && data.rdap.available === false; };
    var checks = (data.checks || []).map(function (c) {
      if (c.status === "warn" && unavailable(c)) {
        var copy = Object.assign({}, c, { status: "unknown" });
        delete copy.fixHint;
        return copy;
      }
      return c;
    });
    var unknownCount = checks.filter(function (c) { return c.status === "unknown"; }).length;
    cntFail.textContent = String(data.counts.fail || 0);
    cntWarn.textContent = String(Math.max(0, (data.counts.warn || 0) - unknownCount));
    cntPass.textContent = String(data.counts.pass || 0);

    (function () {
      var list = checks;
      var rank = { fail: 0, warn: 1, unknown: 2, pass: 3 };
      var issues = list.filter(function (c) { return c.status !== "pass"; }).sort(function (a, b) { return (rank[a.status] || 0) - (rank[b.status] || 0); });
      var passed = list.filter(function (c) { return c.status === "pass"; });
      function card(c) {
        return '<article class="sc-check sc-st-' + esc(c.status) + '">'
          + '<div class="sc-check-head"><span class="sc-badge">' + esc(c.status === "unknown" ? "NOT CHECKED" : c.status.toUpperCase()) + '</span><h4>' + esc(c.title) + '</h4></div>'
          + '<p class="sc-check-detail">' + esc(c.detail) + '</p>'
          
          + '</article>';
      }
      var html = issues.map(card).join("");
      if (passed.length) {
        html += '<details class="sc-pass-acc"><summary>Passed checks (' + passed.length + ')</summary><div class="sc-pass-list">' + passed.map(card).join("") + '</div></details>';
      }
      checksEl.innerHTML = html;
    })();

    hopsBody.innerHTML = (data.hops || []).map(function (h) {
      return '<tr>'
        + '<td>' + esc(h.step) + '</td>'
        + '<td><code>' + esc(h.status || "ERR") + '</code></td>'
        + '<td><code>' + esc(h.host) + '</code></td>'
        + '<td>' + esc(h.url) + (h.note ? ' <span class="muted">(' + esc(h.note) + ')</span>' : '') + '</td>'
        + '</tr>';
    }).join("");

    resultsEl.hidden = false;
    resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function runCheck(raw) {
    var val = (raw || "").trim();
    if (!val) {
      errEl.textContent = "Paste a full URL or domain to inspect.";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    statusEl.textContent = "Tracing redirects, HTTPS transport and RDAP domain age...";
    statusEl.hidden = false;
    btn.disabled = true;

    window.SWLScanFetch(API + "?url=" + encodeURIComponent(val))
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        statusEl.hidden = true;
        btn.disabled = false;
        if (res.status !== 200 || !res.body || !res.body.ok) {
          errEl.textContent = (res.body && res.body.error) || "Could not inspect that link right now.";
          errEl.hidden = false;
          return;
        }
        render(res.body);
      })
      .catch(function (scanErr) {
        statusEl.hidden = true;
        btn.disabled = false;
        errEl.textContent = window.SWLScanError(scanErr, "Network error contacting the check service. Try again shortly.");
        errEl.hidden = false;
      });
  }

  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      runCheck(input.value);
    });
  }
  document.querySelectorAll("[data-demo-url]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var u = chip.getAttribute("data-demo-url") || "";
      input.value = u;
      runCheck(u);
    });
  });
  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () { return lastTarget; });
  }
})();
