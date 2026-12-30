(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/lookalike-radar";
  var form = document.getElementById("lr-form");
  var input = document.getElementById("lr-domain");
  var btn = document.getElementById("lr-btn");
  var statusEl = document.getElementById("lr-status");
  var errEl = document.getElementById("lr-error");
  var resultsEl = document.getElementById("lr-results");
  var targetEl = document.getElementById("lr-target");
  var metaEl = document.getElementById("lr-meta");
  var cntReg = document.getElementById("lr-reg");
  var cntMx = document.getElementById("lr-mx");
  var cntTotal = document.getElementById("lr-total");
  var checksEl = document.getElementById("lr-checks");
  var tableBody = document.getElementById("lr-table-body");
  var lastTarget = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function render(data) {
    lastTarget = data.apex || data.domain || "";
    targetEl.textContent = data.apex || data.domain;
    metaEl.textContent = "Checked " + data.checkedCount + " lookalike variants via live DNS | " + data.registeredCount + " resolving | " + data.mxCount + " with MX mail records";
    cntReg.textContent = String(data.registeredCount || 0);
    cntMx.textContent = String(data.mxCount || 0);
    cntTotal.textContent = String(data.checkedCount || 0);

    (function () {
      var list = (data.checks || []);
      var rank = { fail: 0, warn: 1, pass: 2 };
      var issues = list.filter(function (c) { return c.status !== "pass"; }).sort(function (a, b) { return (rank[a.status] || 0) - (rank[b.status] || 0); });
      var passed = list.filter(function (c) { return c.status === "pass"; });
      function card(c) {
        return '<article class="sc-check sc-st-' + esc(c.status) + '">'
          + '<div class="sc-check-head"><span class="sc-badge">' + esc(c.status.toUpperCase()) + '</span><h4>' + esc(c.title) + '</h4></div>'
          + '<p class="sc-check-detail">' + esc(c.detail) + '</p>'
          
          + '</article>';
      }
      var html = issues.map(card).join("");
      if (passed.length) {
        html += '<details class="sc-pass-acc"><summary>Passed checks (' + passed.length + ')</summary><div class="sc-pass-list">' + passed.map(card).join("") + '</div></details>';
      }
      checksEl.innerHTML = html;
    })();

    var sorted = (data.variants || []).slice().sort(function (a, b) {
      return (b.registered ? 1 : 0) - (a.registered ? 1 : 0) || (b.hasMx ? 1 : 0) - (a.hasMx ? 1 : 0);
    });
    tableBody.innerHTML = sorted.map(function (v) {
      var st = v.registered ? '<span class="sc-badge sc-st-warn">RESOLVING</span>' : '<span class="muted">No DNS</span>';
      var mx = v.hasMx ? '<span class="sc-badge sc-st-fail">MX ACTIVE</span>' : '<span class="muted">No MX</span>';
      return '<tr>'
        + '<td><code>' + esc(v.domain) + '</code></td>'
        + '<td>' + esc(v.kind) + '</td>'
        + '<td>' + st + '</td>'
        + '<td>' + mx + '</td>'
        + '<td><code>' + esc((v.ips || []).join(", ") || "-") + '</code></td>'
        + '</tr>';
    }).join("");

    resultsEl.hidden = false;
    resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function runCheck(raw) {
    var val = (raw || "").trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
    if (!val) {
      errEl.textContent = "Enter a brand domain (e.g. yourcompany.com).";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    statusEl.textContent = "Generating lookalike permutations and querying live DNS (A, NS, MX)...";
    statusEl.hidden = false;
    btn.disabled = true;

    window.SWLScanFetch(API + "?domain=" + encodeURIComponent(val))
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        statusEl.hidden = true;
        btn.disabled = false;
        if (res.status !== 200 || !res.body || !res.body.ok) {
          errEl.textContent = (res.body && res.body.error) || "Could not run the lookalike check right now.";
          errEl.hidden = false;
          return;
        }
        var apex = res.body.apex || res.body.domain || val;
        return window.SWLScanFetch("https://solwhale-site-scanner.solwhalelabs.workers.dev/scan?url=" + encodeURIComponent(apex))
          .then(function (probe) { return probe.json().then(function (pj) { return { ok: probe.ok, body: pj }; }); })
          .then(function (probe) {
            if (!probe.ok && probe.body && /did not resolve/i.test(String(probe.body.error || ""))) {
              if (resultsEl) resultsEl.hidden = true;
              errEl.textContent = "That domain did not resolve. Check the spelling and try again.";
              errEl.hidden = false;
              return;
            }
            render(res.body);
          })
          .catch(function () { render(res.body); });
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
})();
