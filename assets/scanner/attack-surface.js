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
    metaEl.textContent = data.subdomainCount + " Certificate Transparency hostname(s) | " + (data.flaggedSubdomains || []).length + " flagged | Checked " + (data.checkedAt || "").slice(0, 19).replace("T", " ") + " UTC";
    cntFail.textContent = String(data.counts.fail || 0);
    cntWarn.textContent = String(data.counts.warn || 0);
    cntPass.textContent = String(data.counts.pass || 0);

    checksEl.innerHTML = (data.checks || []).map(function (c) {
      return '<article class="sc-check sc-st-' + esc(c.status) + '">'
        + '<div class="sc-check-head"><span class="sc-badge">' + esc(c.status.toUpperCase()) + '</span><h3>' + esc(c.title) + '</h3></div>'
        + '<p>' + esc(c.detail) + '</p>'
        + (c.fixHint ? '<p class="muted"><strong>Fix:</strong> ' + esc(c.fixHint) + '</p>' : '')
        + '</article>';
    }).join("");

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

    fetch(API + "?domain=" + encodeURIComponent(val))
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
