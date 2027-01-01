(function () {
  "use strict";
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/scan";
  var form = document.getElementById("wl-form");
  if (!form) return;

  var agencyEl = document.getElementById("wl-agency");
  var contactEl = document.getElementById("wl-contact");
  var logoEl = document.getElementById("wl-logo");
  var clientEl = document.getElementById("wl-client");
  var buildBtn = document.getElementById("wl-build");
  var statusEl = document.getElementById("wl-status");
  var errorEl = document.getElementById("wl-error");
  var outputEl = document.getElementById("wl-output");
  var sheet = document.getElementById("wl-print-sheet");
  var sheetLogo = document.getElementById("wl-sheet-logo");
  var sheetAgency = document.getElementById("wl-sheet-agency");
  var sheetContact = document.getElementById("wl-sheet-contact");
  var gradeBox = document.getElementById("wl-sheet-grade-box");
  var gradeEl = document.getElementById("wl-sheet-grade");
  var clientOut = document.getElementById("wl-sheet-client");
  var dateOut = document.getElementById("wl-sheet-date");
  var countsOut = document.getElementById("wl-sheet-counts");
  var issuesList = document.getElementById("wl-sheet-issues");
  var noIssues = document.getElementById("wl-sheet-noissues");
  var passedSum = document.getElementById("wl-sheet-passed-sum");
  var passedList = document.getElementById("wl-sheet-passed");
  var footLine = document.getElementById("wl-sheet-foot-line");
  var printBtn = document.getElementById("wl-print");
  var copyBtn = document.getElementById("wl-copy");
  var copyStatus = document.getElementById("wl-copy-status");

  var summaryText = "";
  var logoToken = 0;

  function cleanHost(raw) {
    var s = String(raw == null ? "" : raw).trim().toLowerCase();
    s = s.replace(/^https?:\/\//i, "").replace(/^\/\//, "");
    s = s.split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.+$/, "");
    if (!s || s.length > 253) return "";
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s)) return "";
    return s;
  }

  function cleanText(v, max) {
    return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  }

  // Only absolute https:// logo URLs are accepted; anything else is ignored.
  function httpsLogo(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return "";
    if (!/^https:\/\//i.test(s)) return null;
    try {
      var u = new URL(s);
      if (u.protocol !== "https:" || !u.hostname) return null;
      return u.href;
    } catch (e) {
      return null;
    }
  }

  function safeStatus(st) {
    return st === "fail" || st === "warn" || st === "pass" ? st : "warn";
  }

  function statusLabel(st) {
    return st === "fail" ? "FAIL" : st === "warn" ? "WARN" : "PASS";
  }

  function clearNode(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function showError(msg, focusEl) {
    if (statusEl) statusEl.hidden = true;
    if (errorEl) {
      errorEl.textContent = msg;
      errorEl.hidden = false;
    }
    if (focusEl) focusEl.focus();
  }

  function formatDate(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    try {
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function setLogo(src, agency) {
    var token = ++logoToken;
    if (!sheetLogo) return;
    sheetLogo.hidden = true;
    sheetLogo.removeAttribute("src");
    sheetLogo.alt = "";
    var allowed = typeof src === "string" && (/^https:\/\//i.test(src) || /^data:image\//i.test(src));
    if (!allowed) return;
    sheetLogo.onload = function () {
      if (token === logoToken) sheetLogo.hidden = false;
    };
    sheetLogo.onerror = function () {
      if (token !== logoToken) return;
      sheetLogo.hidden = true;
      sheetLogo.removeAttribute("src");
    };
    sheetLogo.alt = agency + " logo";
    sheetLogo.src = src;
  }

  function makeIssue(c) {
    var st = safeStatus(c && c.status);
    var li = document.createElement("li");
    li.className = "wl-issue wl-st-" + st;

    var head = document.createElement("div");
    head.className = "wl-issue-head";
    var badge = document.createElement("span");
    badge.className = "wl-badge";
    badge.textContent = statusLabel(st);
    head.appendChild(badge);
    var h3 = document.createElement("h3");
    h3.textContent = cleanText(c && c.title, 200);
    head.appendChild(h3);
    var cat = cleanText(c && c.category, 80);
    if (cat) {
      var catEl = document.createElement("span");
      catEl.className = "wl-issue-cat";
      catEl.textContent = cat;
      head.appendChild(catEl);
    }
    li.appendChild(head);

    var detail = document.createElement("p");
    detail.className = "wl-issue-detail";
    detail.textContent = cleanText(c && c.detail, 600);
    li.appendChild(detail);

    if (c && c.fixHint) {
      var fix = document.createElement("p");
      fix.className = "wl-issue-fix";
      var strong = document.createElement("strong");
      strong.textContent = "Recommended fix: ";
      fix.appendChild(strong);
      fix.appendChild(document.createTextNode(cleanText(c.fixHint, 600)));
      li.appendChild(fix);
    }
    return li;
  }

  function render(d, ctx) {
    var host = cleanHost(d.finalUrl || d.url || ctx.host) || ctx.host;
    var grade = /^[A-F]$/i.test(String(d.grade || "")) ? String(d.grade).toUpperCase() : "-";
    var checks = Array.isArray(d.checks) ? d.checks : [];
    var rank = { fail: 0, warn: 1 };
    var issues = checks.filter(function (c) { return c && c.status !== "pass"; })
      .sort(function (a, b) { return (rank[a.status] == null ? 1 : rank[a.status]) - (rank[b.status] == null ? 1 : rank[b.status]); });
    var passed = checks.filter(function (c) { return c && c.status === "pass"; });
    var nFail = issues.filter(function (c) { return c.status === "fail"; }).length;
    var nWarn = issues.length - nFail;
    var dateStr = formatDate(d.scannedAt);

    sheetAgency.textContent = ctx.agency;
    sheetContact.textContent = ctx.contact;
    sheetContact.hidden = !ctx.contact;
    setLogo(ctx.logo, ctx.agency);

    gradeEl.textContent = grade;
    gradeBox.className = "wl-sheet-grade wl-grade-" + (grade === "-" ? "x" : grade.toLowerCase());
    clientOut.textContent = host;
    dateOut.textContent = dateStr;
    countsOut.textContent = checks.length + " passive checks \u00b7 " + nFail + " fail \u00b7 " + nWarn + " warn \u00b7 " + passed.length + " pass";

    clearNode(issuesList);
    issues.forEach(function (c) { issuesList.appendChild(makeIssue(c)); });
    issuesList.hidden = issues.length === 0;
    noIssues.hidden = issues.length !== 0;

    passedSum.textContent = passed.length
      ? passed.length + " of " + checks.length + " checks passed."
      : "No checks passed in this scan.";
    clearNode(passedList);
    passed.forEach(function (c) {
      var li = document.createElement("li");
      var mark = document.createElement("span");
      mark.className = "wl-badge wl-badge-pass";
      mark.textContent = "PASS";
      var t = document.createElement("span");
      t.textContent = cleanText(c.title, 200);
      li.appendChild(mark);
      li.appendChild(t);
      passedList.appendChild(li);
    });
    passedList.hidden = passed.length === 0;

    footLine.textContent = "Prepared by " + ctx.agency + (ctx.contact ? " \u00b7 " + ctx.contact : "") + " \u00b7 " + dateStr;

    var lines = [];
    lines.push(ctx.agency + " \u2014 Website Security Report");
    if (ctx.contact) lines.push(ctx.contact);
    lines.push("");
    lines.push("Client website: " + host);
    lines.push("Report date: " + dateStr);
    lines.push("Overall grade: " + grade);
    lines.push("Checks: " + checks.length + " passive checks (" + nFail + " fail, " + nWarn + " warn, " + passed.length + " pass)");
    lines.push("");
    if (issues.length) {
      lines.push("Issues to address:");
      issues.forEach(function (c, i) {
        lines.push((i + 1) + ". [" + statusLabel(safeStatus(c.status)) + "] " + cleanText(c.title, 200) + " \u2014 " + cleanText(c.detail, 600));
        if (c.fixHint) lines.push("   Recommended fix: " + cleanText(c.fixHint, 600));
      });
    } else {
      lines.push("No failed or warning checks were recorded in this passive scan.");
    }
    lines.push("");
    lines.push("Passed checks: " + passed.length + " of " + checks.length);
    passed.forEach(function (c) { lines.push("- " + cleanText(c.title, 200)); });
    lines.push("");
    lines.push("Prepared by " + ctx.agency + (ctx.contact ? " \u00b7 " + ctx.contact : ""));
    summaryText = lines.join("\n");

    outputEl.hidden = false;
    if (copyStatus) copyStatus.textContent = "";
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (errorEl) errorEl.hidden = true;

    var agency = cleanText(agencyEl.value, 80);
    if (!agency) { showError("Enter your agency name.", agencyEl); return; }
    var contact = cleanText(contactEl.value, 120);
    var logo = httpsLogo(logoEl.value);
    if (logo === null) { showError("Logo URL must start with https://", logoEl); return; }
    var host = cleanHost(clientEl.value);
    if (!host) { showError("Enter a valid client website, such as https://example.com.", clientEl); return; }
    clientEl.value = host;

    if (statusEl) {
      statusEl.textContent = "Running passive checks on " + host + "...";
      statusEl.hidden = false;
    }
    buildBtn.disabled = true;
    try {
      var res = await window.SWLScanFetch(API + "?url=" + encodeURIComponent(host), { credentials: "omit", referrerPolicy: "no-referrer" });
      var data = null;
      try { data = await res.json(); } catch (e2) { data = null; }
      if (!res.ok || !data || data.error) {
        outputEl.hidden = true;
        showError(data && data.error ? cleanText(data.error, 300) : "The scan could not be completed (HTTP " + res.status + "). Try again.");
      } else {
        if (statusEl) statusEl.hidden = true;
        render(data, { agency: agency, contact: contact, logo: logo, host: host });
        outputEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (err) {
      outputEl.hidden = true;
      showError(window.SWLScanError(err, "Could not reach the scanner. Check your connection and try again."));
    } finally {
      buildBtn.disabled = false;
    }
  });

  if (printBtn) {
    printBtn.addEventListener("click", function () {
      if (outputEl.hidden) return;
      window.print();
    });
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.className = "wl-clip";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      if (!summaryText) return;
      var done = function (ok) {
        if (copyStatus) copyStatus.textContent = ok ? "Client summary copied." : "Copy failed. Select the report text and copy it manually.";
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(summaryText).then(function () { done(true); }, function () { done(fallbackCopy(summaryText)); });
      } else {
        done(fallbackCopy(summaryText));
      }
    });
  }

})();
