(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/attack-surface";
  var form = document.getElementById("as-form");
  var input = document.getElementById("as-domain");
  var btn = document.getElementById("as-btn");
  var statusEl = document.getElementById("as-status");
  var errEl = document.getElementById("as-error");
  var resultsEl = document.getElementById("as-results");
  var targetEl = document.getElementById("as-target");
  var metaEl = document.getElementById("as-meta");
  var cntFail = document.getElementById("as-fail");
  var cntWarn = document.getElementById("as-warn");
  var cntPass = document.getElementById("as-pass");
  var checksEl = document.getElementById("as-checks");
  var subsBody = document.getElementById("as-subs-body");
  var subsEmpty = document.getElementById("as-subs-empty");
  var lastTarget = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function render(data) {
    lastTarget = data.apex || data.domain || "";
    targetEl.textContent = data.apex || data.domain;
    metaEl.textContent = (data.ctStatus === "unavailable" ? "Certificate Transparency hostnames: not checked" : data.subdomainCount + " Certificate Transparency hostname(s) | " + (data.flaggedSubdomains || []).length + " flagged") + " | Checked " + (data.checkedAt || "").slice(0, 19).replace("T", " ") + " UTC";
    // An unavailable data source is not evidence of a problem with the target.
    var unavailable = function (c) { return c.id === "ct-subdomains" && data.ctStatus === "unavailable"; };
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
          + (c.status !== "pass" && c.fixHint ? '<p class="sc-check-fix"><strong>Fix:</strong> ' + esc(c.fixHint) + '</p>' : '')
          + '</article>';
      }
      var html = issues.map(card).join("");
      if (passed.length) {
        html += '<details class="sc-pass-acc"><summary>Passed checks (' + passed.length + ')</summary><div class="sc-pass-list">' + passed.map(card).join("") + '</div></details>';
      }
      checksEl.innerHTML = html;
    })();

    var flaggedSet = new Set(data.flaggedSubdomains || []);
    var subs = data.subdomains || [];
    if (subs.length === 0) {
      subsBody.innerHTML = "";
      subsEmpty.textContent = data.ctNote || "No subdomains returned from Certificate Transparency logs for this query.";
      subsEmpty.hidden = false;
    } else {
      subsEmpty.hidden = true;
      subsBody.innerHTML = subs.map(function (host) {
        var isFlag = flaggedSet.has(host);
        return '<tr>'
          + '<td><code>' + esc(host) + '</code></td>'
          + '<td>' + (isFlag ? '<span class="sc-badge sc-st-warn">Attention</span> Non-production, mail or admin label' : '<span class="muted">Standard</span>') + '</td>'
          + '</tr>';
      }).join("");
    }

    resultsEl.hidden = false;
    resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function runCheck(raw) {
    var val = (raw || "").trim();
    if (!val) {
      errEl.textContent = "Enter a company domain you own or are authorised to check.";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    statusEl.textContent = "Querying Certificate Transparency logs, root HTTPS headers and mail records...";
    statusEl.hidden = false;
    btn.disabled = true;

    window.SWLScanFetch(API + "?domain=" + encodeURIComponent(val))
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        statusEl.hidden = true;
        btn.disabled = false;
        if (res.status !== 200 || !res.body || !res.body.ok) {
          errEl.textContent = (res.body && res.body.error) || "Could not run the exposure check right now.";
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
