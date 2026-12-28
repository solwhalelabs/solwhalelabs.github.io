(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/scan";
  var form = document.getElementById("chk-form");
  var input = document.getElementById("chk-domain");
  var btn = document.getElementById("chk-btn");
  var statusEl = document.getElementById("chk-status");
  var errEl = document.getElementById("chk-error");
  var targetEl = document.getElementById("chk-target");
  var dateEl = document.getElementById("chk-date");
  var gradeEl = document.getElementById("chk-grade");
  var cntFail = document.getElementById("chk-fail");
  var cntWarn = document.getElementById("chk-warn");
  var cntPass = document.getElementById("chk-pass");
  var checksEl = document.getElementById("chk-checks");
  var snippetEl = document.getElementById("chk-snippet");
  var copyBtn = document.getElementById("chk-copy");
  var badgeLink = document.getElementById("chk-badge-link");
  var badgeDomEl = document.getElementById("chk-badge-dom");
  var lastDomain = "solwhalelabs.com";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function updateSnippet(dom) {
    var clean = (dom || "yourdomain.com").toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    lastDomain = clean;
    var url = "https://solwhalelabs.com/checked/?domain=" + encodeURIComponent(clean);
    var html = '<a href="' + url + '" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:8px;background:#0d1117;color:#f3f5f8;border:1px solid #2b3545;font:600 13px/1.2 system-ui,sans-serif;text-decoration:none"><span style="color:#58a6ff">&#9679;</span> Checked by SolWhale Labs</a>';
    if (snippetEl) snippetEl.value = html;
    if (badgeLink) badgeLink.setAttribute("href", url);
    if (badgeDomEl) badgeDomEl.textContent = clean;
  }

  function renderScan(data, dom) {
    var host = (data.finalUrl ? new URL(data.finalUrl).hostname : dom) || dom;
    updateSnippet(host);
    targetEl.textContent = host;
    dateEl.textContent = "Checked " + (data.scannedAt || new Date().toISOString()).slice(0, 19).replace("T", " ") + " UTC";
    gradeEl.textContent = data.grade || "-";
    cntFail.textContent = String((data.counts && data.counts.fail) || 0);
    cntWarn.textContent = String((data.counts && data.counts.warn) || 0);
    cntPass.textContent = String((data.counts && data.counts.pass) || 0);

    var top = (data.checks || []).slice(0, 8);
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
  }

  function runPreview(raw) {
    var dom = (raw || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!dom) {
      errEl.textContent = "Enter a domain you own or are authorised to check.";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    statusEl.textContent = "Refreshing live date-stamped passive check for " + dom + "...";
    statusEl.hidden = false;
    btn.disabled = true;

    window.SWLScanFetch(API + "?url=" + encodeURIComponent(dom))
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        statusEl.hidden = true;
        btn.disabled = false;
        if (res.status !== 200 || !res.body || res.body.error) {
          errEl.textContent = (res.body && res.body.error) || "Could not refresh check page right now.";
          errEl.hidden = false;
          return;
        }
        renderScan(res.body, dom);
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
      runPreview(input.value);
    });
  }

  if (copyBtn && snippetEl) {
    copyBtn.addEventListener("click", function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(snippetEl.value).then(function () {
          copyBtn.textContent = "Copied badge HTML";
          setTimeout(function () { copyBtn.textContent = "Copy embeddable badge HTML"; }, 2200);
        });
      }
    });
  }

  document.querySelectorAll("[data-demo-url]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var u = chip.getAttribute("data-demo-url") || "";
      input.value = u;
      runPreview(u);
    });
  });

  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () { return lastDomain; });
  }

  var qDom = new URLSearchParams(window.location.search).get("domain");
  if (qDom) {
    input.value = qDom;
    updateSnippet(qDom);
    runPreview(qDom);
  } else {
    updateSnippet("solwhalelabs.com");
  }
})();
