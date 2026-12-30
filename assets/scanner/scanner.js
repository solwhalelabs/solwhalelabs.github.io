(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/scan";
  var form = document.getElementById("scan-form");
  var input = document.getElementById("scan-url");
  var btn = document.getElementById("scan-btn");
  var statusEl = document.getElementById("scan-status");
  var errorEl = document.getElementById("scan-error");
  var resultsEl = document.getElementById("scan-results");
  var gradeEl = document.getElementById("res-grade");
  var targetEl = document.getElementById("res-target");
  var metaEl = document.getElementById("res-meta");
  var failEl = document.getElementById("cnt-fail");
  var warnEl = document.getElementById("cnt-warn");
  var passEl = document.getElementById("cnt-pass");
  var topList = document.getElementById("res-top-issues");
  var groupsEl = document.getElementById("res-groups");
  var copyBtn = document.getElementById("copy-report-btn");
  var copyLinkBtn = document.getElementById("copy-link-btn");
  var buyCtxEl = document.getElementById("buy-fixes-context");
  var lastData = null;

  if (!form || !input) return;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function statusLabel(st) {
    if (st === "fail") return "FAIL";
    if (st === "warn") return "WARN";
    return "PASS";
  }

  function saveRecentScan(d) {
    try {
      var target = d.finalUrl || d.url || "";
      if (!target) return;
      var raw = window.localStorage.getItem("sw_recent_scans");
      var list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) list = [];
      list = list.filter(function (x) { return x && x.url !== target; });
      list.unshift({ url: target, grade: d.grade || "", scannedAt: d.scannedAt || new Date().toISOString() });
      window.localStorage.setItem("sw_recent_scans", JSON.stringify(list.slice(0, 10)));
    } catch (_) {}
  }

  function renderResults(d) {
    if (window.SWLSessionResistance) window.SWLSessionResistance.mount("res-session-resistance", d.sessionResistance);
    if (window.SWLAiMcp) window.SWLAiMcp.mount("res-session-resistance", d.ai_mcp_exposure, "after");
    lastData = d;
    saveRecentScan(d);
    if (errorEl) errorEl.hidden = true;
    if (resultsEl) resultsEl.hidden = false;

    if (gradeEl) {
      gradeEl.textContent = d.grade || "-";
      gradeEl.className = "sc-grade sc-grade-" + String(d.grade || "c").toLowerCase();
    }
    if (targetEl) targetEl.textContent = String(d.finalUrl || d.url || "").replace(/^https?:\/\//i, "").replace(/\/+$/, "");
    if (metaEl) metaEl.textContent = "HTTP " + d.httpStatus + " · " + d.ttfbMs + " ms TTFB · " + (d.checks ? d.checks.length : 0) + " passive checks";
    if (failEl) failEl.textContent = String(d.counts.fail);
    if (warnEl) warnEl.textContent = String(d.counts.warn);
    if (passEl) passEl.textContent = String(d.counts.pass);

    var topBox = topList ? topList.closest(".sc-top-box") : null;
    var issueCount = Array.isArray(d.checks) ? d.checks.filter(function (c) { return c.status !== "pass"; }).length : 0;
    if (topBox) topBox.hidden = issueCount <= 2;
    if (topList) {
      if (d.topIssues && d.topIssues.length) {
        topList.innerHTML = d.topIssues.map(function (it) {
          return '<li class="sc-top-item sc-st-' + esc(it.status) + '"><span class="sc-badge">' + statusLabel(it.status) + '</span><span><strong>' + esc(it.title) + '</strong> — ' + esc(it.detail) + '</span></li>';
        }).join("");
      } else {
        topList.innerHTML = '<li class="sc-top-item sc-st-pass"><span class="sc-badge">PASS</span><span>No critical or warning issues detected in this passive snapshot.</span></li>';
      }
    }

    if (buyCtxEl) {
      buyCtxEl.textContent = "Scanned " + (d.finalUrl || d.url) + " — Grade " + d.grade + " (" + d.counts.fail + " fail, " + d.counts.warn + " warn, " + d.counts.pass + " pass). Choose a monitoring plan below.";
    }

    // Highlight recommended pack
    document.querySelectorAll(".sc-tier").forEach(function (el) {
      el.classList.toggle("is-rec", el.getAttribute("data-tier") === d.recommendedPack);
    });

    // Render FAIL/WARN cards first; collapse PASS checks into a clean <details> accordion
    if (groupsEl && Array.isArray(d.checks)) {
      var rank = { fail: 0, warn: 1, pass: 2 };
      var issues = d.checks.filter(function (c) { return c.status !== "pass"; })
        .sort(function (a, b) { return (rank[a.status] || 0) - (rank[b.status] || 0); });
      var passed = d.checks.filter(function (c) { return c.status === "pass"; });

      function cardHtml(c) {
        return '<li class="sc-check sc-st-' + esc(c.status) + '">'
          + '<div class="sc-check-head"><span class="sc-badge">' + statusLabel(c.status) + '</span><h4>' + esc(c.title) + '</h4></div>'
          + '<p class="sc-check-detail">' + esc(c.detail) + '</p>'
          + (c.status !== "pass" && c.fixHint ? '<p class="sc-check-fix"><strong>Fix:</strong> ' + esc(c.fixHint) + '</p>' : '')
          + '</li>';
      }

      var out = "";
      if (issues.length) {
        out += '<div class="sc-group"><h3>Issues to fix (' + issues.length + ')</h3><ul class="sc-check-list">'
          + issues.map(cardHtml).join("") + '</ul></div>';
      }
      if (passed.length) {
        out += '<details class="sc-pass-acc"><summary>Passed checks (' + passed.length + ')</summary><ul class="sc-check-list">'
          + passed.map(cardHtml).join("") + '</ul></details>';
      }
      groupsEl.innerHTML = out;
    }
  }

  async function runScan(rawUrl) {
    var clean = (rawUrl || "").trim();
    if (!clean) {
      if (errorEl) { errorEl.textContent = "Enter a website or domain to check."; errorEl.hidden = false; }
      input.focus();
      return;
    }
    if (errorEl) errorEl.hidden = true;
    if (statusEl) { statusEl.textContent = "Running passive checks on " + clean + "..."; statusEl.hidden = false; }
    if (btn) btn.disabled = true;

    try {
      var res = await window.SWLScanFetch(API + "?url=" + encodeURIComponent(clean));
      var data = await res.json();
      if (!res.ok || data.error) {
        if (resultsEl) resultsEl.hidden = true;
        if (errorEl) { errorEl.textContent = data.error || ("Check failed (HTTP " + res.status + ")."); errorEl.hidden = false; }
      } else {
        renderResults(data);
      }
    } catch (e) {
      if (resultsEl) resultsEl.hidden = true;
      if (errorEl) { errorEl.textContent = window.SWLScanError(e, "Could not reach the scanner endpoint. Check your connection and try again."); errorEl.hidden = false; }
    } finally {
      if (statusEl) statusEl.hidden = true;
      if (btn) btn.disabled = false;
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    runScan(input.value);
  });

  document.querySelectorAll("[data-demo-url]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var u = chip.getAttribute("data-demo-url");
      input.value = u;
      runScan(u);
    });
  });

  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      if (!lastData) return;
      var lines = [
        "SolWhale Labs — Passive Website Security Check",
        "Target: " + lastData.finalUrl,
        "Grade: " + lastData.grade + " (Fail: " + lastData.counts.fail + ", Warn: " + lastData.counts.warn + ", Pass: " + lastData.counts.pass + ")",
        "Top issues:",
      ].concat((lastData.topIssues || []).map(function (i) { return "- [" + i.status.toUpperCase() + "] " + i.title; }));
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lines.join("\n")).then(function () {
          copyBtn.textContent = "Copied summary";
          setTimeout(function () { copyBtn.textContent = "Copy report summary"; }, 2200);
        });
      }
    });
  }

  if (copyLinkBtn) {
    copyLinkBtn.addEventListener("click", function () {
      if (!lastData) return;
      var host = String(lastData.finalUrl || lastData.url || "")
        .replace(/^https?:\/\//i, "")
        .split(/[/?#]/)[0]
        .replace(/:\d+$/, "")
        .replace(/\.+$/, "")
        .toLowerCase();
      if (!host) return;
      var shareUrl = "https://solwhalelabs.com/report/?d=" + encodeURIComponent(host);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(function () {
          copyLinkBtn.textContent = "Copied";
          setTimeout(function () { copyLinkBtn.textContent = "Copy Report Link"; }, 2200);
        });
      }
    });
  }

  var params = new URLSearchParams(window.location.search);
  var q = params.get("url");
  if (q) {
    input.value = q;
    runScan(q);
  }
})();
