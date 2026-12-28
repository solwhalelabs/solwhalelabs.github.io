(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/leak-check";
  var form = document.getElementById("leak-form");
  var input = document.getElementById("leak-url");
  var btn = document.getElementById("leak-btn");
  var statusEl = document.getElementById("leak-status");
  var errEl = document.getElementById("leak-error");
  var resultsEl = document.getElementById("leak-results");
  var targetEl = document.getElementById("lk-target");
  var metaEl = document.getElementById("lk-meta");
  var cntFail = document.getElementById("lk-fail");
  var cntWarn = document.getElementById("lk-warn");
  var cntPass = document.getElementById("lk-pass");
  var checksEl = document.getElementById("lk-checks");
  var pathsBody = document.getElementById("lk-paths-body");
  var lastTarget = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function render(data) {
    lastTarget = data.target || "";
    targetEl.textContent = data.target || data.finalUrl;
    metaEl.textContent = "Final URL: " + data.finalUrl + " | Checked " + (data.checkedAt || "").slice(0, 19).replace("T", " ") + " UTC";
    cntFail.textContent = String(data.counts.fail || 0);
    cntWarn.textContent = String(data.counts.warn || 0);
    cntPass.textContent = String(data.counts.pass || 0);

    (function () {
      var list = (data.checks || []);
      var rank = { fail: 0, warn: 1, pass: 2 };
      var issues = list.filter(function (c) { return c.status !== "pass"; }).sort(function (a, b) { return (rank[a.status] || 0) - (rank[b.status] || 0); });
      var passed = list.filter(function (c) { return c.status === "pass"; });
      function card(c) {
        return '<article class="sc-check sc-st-' + esc(c.status) + '">'
          + '<div class="sc-check-head"><span class="sc-badge">' + esc(c.status.toUpperCase()) + '</span><h4>' + esc(c.title) + '</h4></div>'
          + '<p class="sc-check-detail">' + esc(c.detail) + '</p>'
          + (c.status !== "pass" && c.fixHint ? '<p class="sc-check-fix"><strong>Fix:</strong> ' + esc(c.fixHint) + '</p>' : '')
          + '</article>';
      }
      var html = issues.map(card).join("");
      if (passed.length) {
        html += '<details class="sc-pass-acc"><summary>Passed checks (' + passed.length + ')</summary><div class="sc-pass-list">' + passed.map(card).join("") + '</div></details>';
      }
      checksEl.innerHTML = html;
    })();

    pathsBody.innerHTML = (data.paths || []).map(function (p) {
      return '<tr>'
        + '<td><code>' + esc(p.path) + '</code></td>'
        + '<td>' + esc(p.label) + '</td>'
        + '<td><code>' + esc(p.status ? "HTTP " + p.status : "No response") + '</code></td>'
        + '<td>' + esc(p.contentType || "-") + '</td>'
        + '</tr>';
    }).join("");

    resultsEl.hidden = false;
    resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function runCheck(raw) {
    var val = (raw || "").trim();
    if (!val) {
      errEl.textContent = "Enter a domain or URL you own or are authorised to check.";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    statusEl.textContent = "Running passive header, generator and metadata path checks...";
    statusEl.hidden = false;
    btn.disabled = true;

    window.SWLScanFetch(API + "?url=" + encodeURIComponent(val))
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        statusEl.hidden = true;
        btn.disabled = false;
        if (res.status !== 200 || !res.body || !res.body.ok) {
          errEl.textContent = (res.body && res.body.error) || "Could not check that website right now.";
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
