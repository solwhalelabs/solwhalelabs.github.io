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

    checksEl.innerHTML = (data.checks || []).map(function (c) {
      return '<article class="sc-check sc-st-' + esc(c.status) + '">'
        + '<div class="sc-check-head"><span class="sc-badge">' + esc(c.status.toUpperCase()) + '</span><h3>' + esc(c.title) + '</h3></div>'
        + '<p>' + esc(c.detail) + '</p>'
        + '</article>';
    }).join("");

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
    var val = (raw || "").trim();
    if (!val) {
      errEl.textContent = "Enter a brand domain (e.g. yourcompany.com).";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    statusEl.textContent = "Generating lookalike permutations and querying live DNS (A, NS, MX)...";
    statusEl.hidden = false;
    btn.disabled = true;

    fetch(API + "?domain=" + encodeURIComponent(val))
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        statusEl.hidden = true;
        btn.disabled = false;
        if (res.status !== 200 || !res.body || !res.body.ok) {
          errEl.textContent = (res.body && res.body.error) || "Could not run the lookalike check right now.";
          errEl.hidden = false;
          return;
        }
        render(res.body);
      })
      .catch(function () {
        statusEl.hidden = true;
        btn.disabled = false;
        errEl.textContent = "Network error contacting the check service. Try again shortly.";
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
