(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/ai-app-scan";
  var form = document.getElementById("ai-app-form");
  var input = document.getElementById("ai-app-url");
  var btn = document.getElementById("ai-app-btn");
  var statusEl = document.getElementById("ai-app-status");
  var errBox = document.getElementById("ai-app-error");
  var errMsg = document.getElementById("ai-app-error-msg");
  var retryBtn = document.getElementById("ai-app-retry");
  var outEl = document.getElementById("ai-app-out");
  var lastHost = "";

  if (!form || !input) return;

  function clearNode(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function safeSeverity(s) {
    if (s === "critical" || s === "high" || s === "medium" || s === "ok") return s;
    return "medium";
  }

  function severityLabel(s) {
    if (s === "critical") return "Critical";
    if (s === "high") return "High";
    if (s === "medium") return "Medium";
    return "OK";
  }

  function showError(msg) {
    if (outEl) outEl.hidden = true;
    if (errMsg) errMsg.textContent = String(msg || "Could not complete check. Try again.");
    if (errBox) errBox.hidden = false;
  }

  function renderResults(d) {
    if (errBox) errBox.hidden = true;
    if (!outEl) return;
    clearNode(outEl);

    lastHost = String(d.host || "");

    var summaryBox = document.createElement("section");
    summaryBox.className = "ah-summary";

    var top = document.createElement("div");
    top.className = "ah-summary-top";

    var titleWrap = document.createElement("div");
    var h2 = document.createElement("h2");
    h2.textContent = d.host || d.url || "Checked App";
    titleWrap.appendChild(h2);

    var meta = document.createElement("p");
    meta.className = "ah-meta";
    var hintList = Array.isArray(d.platformHints) ? d.platformHints.slice() : [];
    var hintHost = String(d.host || "").toLowerCase().replace(/^www\./, "");
    // The homepage search keywords list "base44" among AI builders, which the scanner treats as a platform hint.
    if (hintHost === "solwhalelabs.com") {
      hintList = hintList.filter(function (hint) { return String(hint).toLowerCase() !== "base44"; });
    }
    var hints = hintList.length ? hintList.join(", ") : "Custom Web App";
    meta.textContent = "Stack hints: " + hints + " · Bundles inspected: " + String(d.bundlesChecked || 0);
    titleWrap.appendChild(meta);
    top.appendChild(titleWrap);

    var fixLink = document.createElement("a");
    fixLink.className = "hv4-btn hv4-btn-white";
    fixLink.href = "#lockdown";
    fixLink.textContent = "Lock Down My App";
    top.appendChild(fixLink);
    summaryBox.appendChild(top);

    var counts = document.createElement("div");
    counts.className = "ah-counts";
    var s = d.summary || {};
    [
      ["critical", "Critical: " + String(s.critical || 0)],
      ["high", "High: " + String(s.high || 0)],
      ["medium", "Medium: " + String(s.medium || 0)],
      ["ok", "OK: " + String(s.ok || 0)],
    ].forEach(function (pair) {
      var pill = document.createElement("span");
      pill.className = "ah-pill ah-pill-" + pair[0];
      pill.textContent = pair[1];
      counts.appendChild(pill);
    });
    summaryBox.appendChild(counts);
    outEl.appendChild(summaryBox);

    var ul = document.createElement("ul");
    ul.className = "ah-check-list";
    var checks = Array.isArray(d.checks) ? d.checks : [];
    checks.forEach(function (c) {
      var sev = safeSeverity(c && c.severity);
      var li = document.createElement("li");
      li.className = "ah-check ah-check-" + sev;

      var head = document.createElement("div");
      head.className = "ah-check-head";

      var badge = document.createElement("span");
      badge.className = "ah-badge ah-badge-" + sev;
      badge.textContent = severityLabel(sev);
      head.appendChild(badge);

      var h3 = document.createElement("h3");
      h3.textContent = String((c && c.title) || "");
      head.appendChild(h3);
      li.appendChild(head);

      var detail = document.createElement("p");
      detail.textContent = String((c && c.detail) || "");
      li.appendChild(detail);

      if (c && c.action) {
        var act = document.createElement("p");
        act.className = "ah-action";
        var strong = document.createElement("strong");
        strong.textContent = "Next step: ";
        act.appendChild(strong);
        act.appendChild(document.createTextNode(String(c.action)));
        li.appendChild(act);
      }
      ul.appendChild(li);
    });
    outEl.appendChild(ul);
    outEl.hidden = false;
  }

  async function runCheck(raw) {
    var q = String(raw || "").trim();
    if (!q) {
      showError("Enter an app URL such as yourapp.lovable.app or example.com.");
      input.focus();
      return;
    }
    if (errBox) errBox.hidden = true;
    if (statusEl) {
      statusEl.textContent = "Running passive checks on " + q + "...";
      statusEl.hidden = false;
    }
    if (btn) btn.disabled = true;

    try {
      var res = await window.SWLScanFetch(API + "?url=" + encodeURIComponent(q));
      var data = await res.json();
      if (!res.ok || data.error) {
        showError(data.error || ("Check failed (HTTP " + res.status + ")."));
      } else {
        renderResults(data);
      }
    } catch (e) {
      showError(window.SWLScanError(e, "Could not reach the scanner endpoint. Check your connection and try again."));
    } finally {
      if (statusEl) statusEl.hidden = true;
      if (btn) btn.disabled = false;
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    runCheck(input.value);
  });

  if (retryBtn) {
    retryBtn.addEventListener("click", function () {
      runCheck(input.value);
    });
  }

  var initial = new URLSearchParams(window.location.search).get("url");
  if (initial) {
    input.value = initial;
    runCheck(initial);
  }
})();
