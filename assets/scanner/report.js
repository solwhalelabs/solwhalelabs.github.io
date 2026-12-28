(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/scan";
  var form = document.getElementById("report-form");
  var input = document.getElementById("report-domain");
  var btn = document.getElementById("report-btn");
  var statusEl = document.getElementById("report-status");
  var errorEl = document.getElementById("report-error");
  var resultsEl = document.getElementById("report-results");
  var gradeEl = document.getElementById("rep-grade");
  var targetEl = document.getElementById("rep-target");
  var metaEl = document.getElementById("rep-meta");
  var failEl = document.getElementById("rep-fail");
  var warnEl = document.getElementById("rep-warn");
  var passEl = document.getElementById("rep-pass");
  var topBox = document.getElementById("rep-top-box");
  var topList = document.getElementById("rep-top-issues");
  var groupsEl = document.getElementById("rep-groups");
  var copyLinkBtn = document.getElementById("copy-report-link-btn");
  var fixCtxEl = document.getElementById("rep-fix-context");
  var activeDomain = "";
  var lastData = null;

  if (!form || !input) return;

  function cleanHost(raw) {
    var s = String(raw == null ? "" : raw).trim().toLowerCase();
    s = s.replace(/^https?:\/\//i, "").replace(/^\/\//, "");
    s = s.split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.+$/, "");
    if (!s || s.length > 253) return "";
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s)) {
      return "";
    }
    return s;
  }

  function statusLabel(st) {
    if (st === "fail") return "FAIL";
    if (st === "warn") return "WARN";
    return "PASS";
  }

  function safeStatus(st) {
    if (st === "fail" || st === "warn" || st === "pass") return st;
    return "warn";
  }

  function clearNode(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function makeCheckCard(c) {
    var st = safeStatus(c && c.status);
    var li = document.createElement("li");
    li.className = "sc-check sc-st-" + st;

    var head = document.createElement("div");
    head.className = "sc-check-head";

    var badge = document.createElement("span");
    badge.className = "sc-badge";
    badge.textContent = statusLabel(st);
    head.appendChild(badge);

    var h4 = document.createElement("h4");
    h4.textContent = String((c && c.title) || "");
    head.appendChild(h4);
    li.appendChild(head);

    var detail = document.createElement("p");
    detail.className = "sc-check-detail";
    detail.textContent = String((c && c.detail) || "");
    li.appendChild(detail);

    if (st !== "pass" && c && c.fixHint) {
      var fixP = document.createElement("p");
      fixP.className = "sc-check-fix";
      var strong = document.createElement("strong");
      strong.textContent = "Fix: ";
      fixP.appendChild(strong);
      fixP.appendChild(document.createTextNode(String(c.fixHint)));
      li.appendChild(fixP);
    }

    return li;
  }

  function renderResults(d, host) {
    if (window.SWLSessionResistance) window.SWLSessionResistance.mount("rep-session-resistance", d.sessionResistance);
    lastData = d;
    activeDomain = host;
    if (errorEl) errorEl.hidden = true;
    if (resultsEl) resultsEl.hidden = false;

    var displayHost = cleanHost(d.finalUrl || d.url || host) || host;
    activeDomain = displayHost;
    document.title = displayHost + " — Security Report Card | SolWhale Labs";

    if (gradeEl) {
      var g = String(d.grade || "-");
      gradeEl.textContent = g;
      gradeEl.className = "sc-grade sc-grade-" + (/^[a-f]$/i.test(g) ? g.toLowerCase() : "c");
    }
    if (targetEl) targetEl.textContent = displayHost;
    if (metaEl) {
      var nChecks = Array.isArray(d.checks) ? d.checks.length : 0;
      metaEl.textContent = "HTTP " + String(d.httpStatus || 0) + " \u00b7 " + String(d.ttfbMs || 0) + " ms TTFB \u00b7 " + nChecks + " passive checks";
    }
    var counts = d.counts || { fail: 0, warn: 0, pass: 0 };
    if (failEl) failEl.textContent = String(counts.fail || 0);
    if (warnEl) warnEl.textContent = String(counts.warn || 0);
    if (passEl) passEl.textContent = String(counts.pass || 0);

    var checks = Array.isArray(d.checks) ? d.checks : [];
    var rank = { fail: 0, warn: 1, pass: 2 };
    var issues = checks.filter(function (c) { return c && c.status !== "pass"; })
      .sort(function (a, b) { return (rank[a.status] || 0) - (rank[b.status] || 0); });
    var passed = checks.filter(function (c) { return c && c.status === "pass"; });

    if (topBox) topBox.hidden = issues.length <= 2;
    if (topList) {
      clearNode(topList);
      var topItems = Array.isArray(d.topIssues) ? d.topIssues : [];
      if (topItems.length) {
        topItems.forEach(function (it) {
          var st = safeStatus(it && it.status);
          var li = document.createElement("li");
          li.className = "sc-top-item sc-st-" + st;
          var badge = document.createElement("span");
          badge.className = "sc-badge";
          badge.textContent = statusLabel(st);
          var body = document.createElement("span");
          var strong = document.createElement("strong");
          strong.textContent = String((it && it.title) || "");
          body.appendChild(strong);
          body.appendChild(document.createTextNode(" \u2014 " + String((it && it.detail) || "")));
          li.appendChild(badge);
          li.appendChild(body);
          topList.appendChild(li);
        });
      }
    }

    if (fixCtxEl) {
      fixCtxEl.textContent = "Report for " + displayHost + " \u2014 Grade " + String(d.grade || "-")
        + " (" + String(counts.fail || 0) + " fail, " + String(counts.warn || 0) + " warn, " + String(counts.pass || 0) + " pass).";
    }

    if (groupsEl) {
      clearNode(groupsEl);
      if (issues.length) {
        var grp = document.createElement("div");
        grp.className = "sc-group";
        var h3 = document.createElement("h3");
        h3.textContent = "Issues to fix (" + issues.length + ")";
        grp.appendChild(h3);
        var ul = document.createElement("ul");
        ul.className = "sc-check-list";
        issues.forEach(function (c) { ul.appendChild(makeCheckCard(c)); });
        grp.appendChild(ul);
        groupsEl.appendChild(grp);
      }
      if (passed.length) {
        var details = document.createElement("details");
        details.className = "sc-pass-acc";
        var summary = document.createElement("summary");
        summary.textContent = "Passed checks (" + passed.length + ")";
        details.appendChild(summary);
        var passUl = document.createElement("ul");
        passUl.className = "sc-check-list";
        passed.forEach(function (c) { passUl.appendChild(makeCheckCard(c)); });
        details.appendChild(passUl);
        groupsEl.appendChild(details);
      }
    }
  }

  async function runReport(rawInput, updateHistory) {
    var host = cleanHost(rawInput);
    if (!host) {
      if (resultsEl) resultsEl.hidden = true;
      if (errorEl) {
        errorEl.textContent = "Enter a valid domain name, such as solwhalelabs.com.";
        errorEl.hidden = false;
      }
      input.focus();
      return;
    }

    input.value = host;
    if (updateHistory && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", "/report/?d=" + encodeURIComponent(host));
    }

    if (errorEl) errorEl.hidden = true;
    if (statusEl) {
      statusEl.textContent = "Running passive checks on " + host + "...";
      statusEl.hidden = false;
    }
    if (btn) btn.disabled = true;

    try {
      var res = await window.SWLScanFetch(API + "?url=" + encodeURIComponent(host));
      var data = await res.json();
      if (!res.ok || data.error) {
        if (resultsEl) resultsEl.hidden = true;
        if (errorEl) {
          errorEl.textContent = String(data.error || ("Check failed (HTTP " + res.status + ")."));
          errorEl.hidden = false;
        }
      } else {
        renderResults(data, host);
      }
    } catch (e) {
      if (resultsEl) resultsEl.hidden = true;
      if (errorEl) {
        errorEl.textContent = window.SWLScanError(e, "Could not reach the scanner endpoint. Check your connection and try again.");
        errorEl.hidden = false;
      }
    } finally {
      if (statusEl) statusEl.hidden = true;
      if (btn) btn.disabled = false;
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    runReport(input.value, true);
  });

  document.querySelectorAll("[data-demo-domain]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var d = chip.getAttribute("data-demo-domain");
      input.value = d;
      runReport(d, true);
    });
  });

  if (copyLinkBtn) {
    copyLinkBtn.addEventListener("click", function () {
      if (!activeDomain) return;
      var shareUrl = "https://solwhalelabs.com/report/?d=" + encodeURIComponent(activeDomain);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(function () {
          copyLinkBtn.textContent = "Copied";
          setTimeout(function () { copyLinkBtn.textContent = "Copy Report Link"; }, 2200);
        });
      }
    });
  }

  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () {
      return lastData ? (activeDomain + " (Grade " + String(lastData.grade || "-") + ")") : "";
    });
  }

  var params = new URLSearchParams(window.location.search);
  var initial = params.get("d") || params.get("url");
  if (initial) {
    var host = cleanHost(initial);
    if (host) {
      if (params.get("url") && !params.get("d") && window.history && window.history.replaceState) {
        window.history.replaceState(null, "", "/report/?d=" + encodeURIComponent(host));
      }
      runReport(host, false);
    } else {
      input.value = initial;
      if (errorEl) {
        errorEl.textContent = "Enter a valid domain name, such as solwhalelabs.com.";
        errorEl.hidden = false;
      }
    }
  }
})();
