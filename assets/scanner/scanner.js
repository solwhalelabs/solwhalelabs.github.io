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

  function renderResults(d) {
    lastData = d;
    if (errorEl) errorEl.hidden = true;
    if (resultsEl) resultsEl.hidden = false;

    if (gradeEl) {
      gradeEl.textContent = d.grade || "-";
      gradeEl.className = "sc-grade sc-grade-" + String(d.grade || "c").toLowerCase();
    }
    if (targetEl) targetEl.textContent = d.finalUrl || d.url;
    if (metaEl) metaEl.textContent = "HTTP " + d.httpStatus + " · " + d.ttfbMs + " ms TTFB · " + (d.checks ? d.checks.length : 0) + " passive checks";
    if (failEl) failEl.textContent = String(d.counts.fail);
    if (warnEl) warnEl.textContent = String(d.counts.warn);
    if (passEl) passEl.textContent = String(d.counts.pass);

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
      buyCtxEl.textContent = "Scanned " + (d.finalUrl || d.url) + " — Grade " + d.grade + " (" + d.counts.fail + " fail, " + d.counts.warn + " warn, " + d.counts.pass + " pass). Pick the fix pack that matches your site:";
    }

    // Highlight recommended pack
    document.querySelectorAll(".sc-tier").forEach(function (el) {
      el.classList.toggle("is-rec", el.getAttribute("data-tier") === d.recommendedPack);
    });

    // Group checks by category
    if (groupsEl && Array.isArray(d.checks)) {
      var order = ["Security Headers & HTTPS", "Email Deliverability", "SEO & Meta Basics", "Speed & Hygiene"];
      var map = {};
      d.checks.forEach(function (c) {
        if (!map[c.category]) map[c.category] = [];
        map[c.category].push(c);
      });
      groupsEl.innerHTML = order.filter(function (cat) { return map[cat] && map[cat].length; }).map(function (cat) {
        var rows = map[cat].map(function (c) {
          return '<li class="sc-check sc-st-' + esc(c.status) + '">'
            + '<div class="sc-check-head"><span class="sc-badge">' + statusLabel(c.status) + '</span><h4>' + esc(c.title) + '</h4></div>'
            + '<p class="sc-check-detail">' + esc(c.detail) + '</p>'
            + (c.status !== "pass" && c.fixHint ? '<p class="sc-check-fix"><strong>Fix:</strong> ' + esc(c.fixHint) + '</p>' : '')
            + '</li>';
        }).join("");
        return '<div class="sc-group"><h3>' + esc(cat) + '</h3><ul class="sc-check-list">' + rows + '</ul></div>';
      }).join("");
    }
  }

  async function runScan(rawUrl) {
    var clean = (rawUrl || "").trim();
    if (!clean) { input.focus(); return; }
    if (errorEl) errorEl.hidden = true;
    if (statusEl) { statusEl.textContent = "Running passive checks on " + clean + "..."; statusEl.hidden = false; }
    if (btn) btn.disabled = true;

    try {
      var res = await fetch(API + "?url=" + encodeURIComponent(clean));
      var data = await res.json();
      if (!res.ok || data.error) {
        if (resultsEl) resultsEl.hidden = true;
        if (errorEl) { errorEl.textContent = data.error || ("Check failed (HTTP " + res.status + ")."); errorEl.hidden = false; }
      } else {
        renderResults(data);
      }
    } catch (e) {
      if (resultsEl) resultsEl.hidden = true;
      if (errorEl) { errorEl.textContent = "Could not reach the scanner endpoint. Check your connection and try again."; errorEl.hidden = false; }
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

  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () {
      return lastData ? (lastData.finalUrl + " (Grade " + lastData.grade + ")") : "";
    });
  }

  var params = new URLSearchParams(window.location.search);
  var q = params.get("url");
  if (q) {
    input.value = q;
    runScan(q);
  }
})();
