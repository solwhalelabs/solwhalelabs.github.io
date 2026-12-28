(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/store-scan";
  var form = document.getElementById("store-check-form");
  var input = document.getElementById("store-check-url");
  var btn = document.getElementById("store-check-btn");
  var statusEl = document.getElementById("store-check-status");
  var errBox = document.getElementById("store-check-error");
  var errMsg = document.getElementById("store-check-error-msg");
  var retryBtn = document.getElementById("store-check-retry");
  var outEl = document.getElementById("store-check-out");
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
    h2.textContent = d.host || d.url || "Checked Store";
    titleWrap.appendChild(h2);

    var meta = document.createElement("p");
    meta.className = "ah-meta";
    var scriptCount = Array.isArray(d.thirdPartyScripts) ? d.thirdPartyScripts.length : 0;
    meta.textContent = "Detected platform: " + String(d.platform || "Custom") + " · External script hosts: " + String(scriptCount);
    titleWrap.appendChild(meta);
    top.appendChild(titleWrap);

    var fixLink = document.createElement("a");
    fixLink.className = "hv4-btn hv4-btn-white";
    fixLink.href = "#lockdown";
    fixLink.textContent = "Lock Down My Store";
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

    var scripts = Array.isArray(d.thirdPartyScripts) ? d.thirdPartyScripts : [];
    if (scripts.length > 0) {
      var sBox = document.createElement("section");
      sBox.className = "ah-scripts-box";
      var sh3 = document.createElement("h3");
      sh3.textContent = "External third-party script hosts (" + scripts.length + ")";
      sBox.appendChild(sh3);

      var tags = document.createElement("div");
      tags.className = "ah-script-tags";
      scripts.forEach(function (item) {
        var span = document.createElement("span");
        var isReview = item && item.category === "review";
        span.className = "ah-script-tag" + (isReview ? " ah-script-tag-review" : "");
        span.textContent = String((item && item.host) || "") + (isReview ? " (review)" : "");
        tags.appendChild(span);
      });
      sBox.appendChild(tags);
      outEl.appendChild(sBox);
    }

    outEl.hidden = false;
  }

  async function runCheck(raw) {
    var q = String(raw || "").trim();
    if (!q) {
      showError("Enter a store URL such as yourstore.com.");
      input.focus();
      return;
    }
    if (errBox) errBox.hidden = true;
    if (statusEl) {
      statusEl.textContent = "Running passive store checks on " + q + "...";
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

  if (window.SWLPay && typeof window.SWLPay.wirePayButtons === "function") {
    window.SWLPay.wirePayButtons(document, function () { return lastHost; });
  }

  var initial = new URLSearchParams(window.location.search).get("url");
  if (initial) {
    input.value = initial;
    runCheck(initial);
  }
})();
