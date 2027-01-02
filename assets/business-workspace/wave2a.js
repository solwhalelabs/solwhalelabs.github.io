/* SolWhale Business Workspace — Wave 2A Tools
 * Tool #19 (B6): DMARC Aggregate XML Report Analyzer
 * Tool #20 (B7): Brand Lookalike / Typosquat DNS Watchlist
 * Tool #21 (W3 + B11): Posture Badge Generator & Ransomware Recovery Pack
 * B13: One-click JSON / CEF / CSV SIEM Exports on Tool #17 (soc_alerts) & Tool #18 (Fix First)
 */
(function () {
  "use strict";
  var API = "https://api.solwhalelabs.com";
  var RANSOMWARE_KEY = "swl_ransomware_pack_v1";

  var RANSOMWARE_ITEMS = [
    { id: "immutable_backups", group: "Immutable Backups", title: "3-2-1-1-0 Offline / Immutable Backups", note: "Maintain at least one immutable or air-gapped copy of critical databases and identity stores, tested quarterly." },
    { id: "restore_drill", group: "Immutable Backups", title: "Documented RTO / RPO Restoration Drill", note: "Verify clean-room recovery steps and measure end-to-end restore timing before an incident." },
    { id: "mfa_all", group: "MFA & Access", title: "Phishing-Resistant MFA on All Admin & Remote Access", note: "Require hardware keys or WebAuthn passkeys on SSO, cloud IAM, VPN, and email admin consoles." },
    { id: "break_glass", group: "MFA & Access", title: "Isolated Break-Glass Admin Accounts", note: "Store emergency administrator credentials offline outside the primary identity provider." },
    { id: "segmentation", group: "Segmentation", title: "Network & Tiered Identity Segmentation", note: "Separate production servers, backup infrastructure, and corporate endpoints to block lateral movement." },
    { id: "edr_logging", group: "Segmentation", title: "Centralized Immutable Auth & Endpoint Logs", note: "Forward SSO, firewall, DNS, and EDR telemetry to an append-only SIEM or log archive." },
    { id: "incident_roster", group: "Incident Contacts", title: "Out-of-Band Incident Contact Roster", note: "Maintain an offline roster for leadership, legal counsel, cyber-insurance carrier, hosting provider, and CSIRT." },
    { id: "comms_plan", group: "Incident Contacts", title: "Pre-Drafted Customer & Staff Notification Templates", note: "Prepare out-of-band communication channels in case corporate email or chat is unavailable." },
    { id: "nis2_24h", group: "NIS2 24h Prep", title: "NIS2 24-Hour Early-Warning Intake Runbook", note: "Identify your national CSIRT portal, reporting thresholds, and designated executive signatory in advance." },
    { id: "nis2_72h", group: "NIS2 24h Prep", title: "72-Hour Incident Update & Evidence Preservation Checklist", note: "Capture initial IOCs, affected services, and containment milestones for statutory updates." }
  ];

  function el(id) { return document.getElementById(id); }
  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function readToken() {
    try {
      if (window.SolWhaleAuth && typeof window.SolWhaleAuth.getSession === "function") {
        var s = window.SolWhaleAuth.getSession();
        if (s && typeof s.token === "string" && s.token && (!s.expiresAt || Date.parse(s.expiresAt) > Date.now())) return s.token;
      }
    } catch (_) {}
    try {
      var raw = sessionStorage.getItem("swl_auth_session");
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p.token === "string" && p.token) return p.token;
      }
    } catch (_) {}
    try {
      return localStorage.getItem("swl_auth_token") || sessionStorage.getItem("swl_auth_token") || "";
    } catch (_) { return ""; }
  }

  function apiReq(method, path, body) {
    var tok = readToken();
    var opts = { method: method, headers: { Accept: "application/json" } };
    if (tok) opts.headers.Authorization = "Bearer " + tok;
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(API + path, opts).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "HTTP " + r.status }; }).then(function (j) {
        if (!r.ok) throw new Error((j && (j.error || j.message)) || ("HTTP " + r.status));
        return j;
      });
    });
  }

  function downloadBlob(filename, mime, content) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 400);
  }

  function csvCell(v) {
    var s = String(v == null ? "" : v).replace(/[\r\n]+/g, " ");
    return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function cefHead(v) {
    return String(v || "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").trim();
  }
  function cefExt(v) {
    return String(v || "").replace(/\\/g, "\\\\").replace(/=/g, "\\=").replace(/[\r\n]+/g, " ").trim();
  }
  function cefSev(sev) {
    var s = String(sev || "").toLowerCase();
    if (s === "critical" || s === "fix today") return 10;
    if (s === "high" || s === "fix this week") return 8;
    if (s === "medium") return 5;
    if (s === "low" || s === "monitor") return 3;
    return 1;
  }

  /* ==================== B13: SIEM EXPORTS (JSON / CEF / CSV) ==================== */
  function wireSiemExports() {
    window.__swWave2aData = window.__swWave2aData || { alerts: [], fixFirst: null };

    function getAlerts() {
      var list = (window.__swWave2aData && Array.isArray(window.__swWave2aData.alerts)) ? window.__swWave2aData.alerts : [];
      return list;
    }

    var socJson = el("soc-export-json");
    var socCef = el("soc-export-cef");
    var socCsv = el("soc-export-csv");
    if (socJson) socJson.addEventListener("click", function () {
      downloadBlob("solwhale-soc-alerts.json", "application/json;charset=utf-8", JSON.stringify({ exported_at: new Date().toISOString(), alerts: getAlerts() }, null, 2));
    });
    if (socCef) socCef.addEventListener("click", function () {
      var list = getAlerts();
      var lines = list.length ? list.map(function (a) {
        return "CEF:0|SolWhale Labs|Autonomous AI SOC|1.0|" + cefHead(a.alert_type || "posture_delta") + "|" + cefHead(a.title || "SOC Alert") + "|" + cefSev(a.severity) + "|dhost=" + cefExt(a.domain || "unknown") + " cs1Label=Status cs1=" + cefExt(a.status || "open") + " msg=" + cefExt(a.summary || "");
      }) : ["CEF:0|SolWhale Labs|Autonomous AI SOC|1.0|heartbeat|No open alerts|1|cs1Label=Status cs1=clear msg=Zero alerts currently loaded."];
      downloadBlob("solwhale-soc-alerts.cef", "text/plain;charset=utf-8", lines.join("\n"));
    });
    if (socCsv) socCsv.addEventListener("click", function () {
      var list = getAlerts();
      var rows = [["id", "domain", "alert_type", "severity", "status", "title", "summary", "created_at", "resolved_at"]];
      list.forEach(function (a) {
        rows.push([a.id, a.domain, a.alert_type, a.severity, a.status, a.title, a.summary, a.created_at, a.resolved_at || ""]);
      });
      downloadBlob("solwhale-soc-alerts.csv", "text/csv;charset=utf-8", rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n"));
    });

    function getFixItems() {
      var d = window.__swWave2aData && window.__swWave2aData.fixFirst;
      return (d && Array.isArray(d.items)) ? d.items : [];
    }
    var ffJson = el("ff-export-json");
    var ffCef = el("ff-export-cef");
    var ffCsv = el("ff-export-csv");
    if (ffJson) ffJson.addEventListener("click", function () {
      downloadBlob("solwhale-fix-first.json", "application/json;charset=utf-8", JSON.stringify({ exported_at: new Date().toISOString(), items: getFixItems() }, null, 2));
    });
    if (ffCef) ffCef.addEventListener("click", function () {
      var list = getFixItems();
      var lines = list.length ? list.map(function (it) {
        return "CEF:0|SolWhale Labs|Fix First Queue|1.0|" + cefHead(it.category || "remediation") + "|" + cefHead(it.title || "Priority Item") + "|" + cefSev(it.bucket || it.severity) + "|dhost=" + cefExt(it.asset || "workspace") + " cs1Label=Bucket cs1=" + cefExt(it.bucket || "") + " msg=" + cefExt(it.action || it.summary || "");
      }) : ["CEF:0|SolWhale Labs|Fix First Queue|1.0|heartbeat|No prioritized items|1|msg=Run Unified Fix-First Prioritization first."];
      downloadBlob("solwhale-fix-first.cef", "text/plain;charset=utf-8", lines.join("\n"));
    });
    if (ffCsv) ffCsv.addEventListener("click", function () {
      var list = getFixItems();
      var rows = [["bucket", "category", "asset", "title", "cve", "kev", "epss", "cvss", "action"]];
      list.forEach(function (it) {
        rows.push([it.bucket, it.category, it.asset || "", it.title, it.cve || "", it.in_kev ? "Yes" : "No", it.epss != null ? String(it.epss) : "", it.cvss != null ? String(it.cvss) : "", it.action || it.summary || ""]);
      });
      downloadBlob("solwhale-fix-first-tickets.csv", "text/csv;charset=utf-8", rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n"));
    });
  }

  /* ==================== TOOL #19 (B6): DMARC XML ANALYZER ==================== */
  function wireDmarcTool() {
    var form = el("dmarc-form");
    var fileIn = el("dmarc-file");
    var txtIn = el("dmarc-xml");
    var sampleBtn = el("dmarc-load-sample");
    var msgEl = el("dmarc-msg");
    var outWrap = el("dmarc-results");
    var btn = el("dmarc-run-btn");
    if (!form) return;

    if (fileIn) {
      fileIn.addEventListener("change", function () {
        var f = fileIn.files && fileIn.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          if (txtIn) txtIn.value = String(reader.result || "");
          if (msgEl) msgEl.textContent = "Loaded " + f.name + " (" + f.size + " bytes). Click Analyze DMARC XML.";
        };
        reader.readAsText(f);
      });
    }

    if (sampleBtn) {
      sampleBtn.addEventListener("click", function () {
        if (txtIn) {
          txtIn.value = '<?xml version="1.0" encoding="UTF-8"?>\n<feedback>\n  <report_metadata><org_name>Example Mail Receiver</org_name><report_id>sample-2027-01</report_id><date_range><begin>1735689600</begin><end>1735776000</end></date_range></report_metadata>\n  <policy_published><domain>example-corp.com</domain><adkim>r</adkim><aspf>r</aspf><p>quarantine</p><pct>100</pct></policy_published>\n  <record><row><source_ip>198.51.100.14</source_ip><count>412</count><policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row><identifiers><header_from>example-corp.com</header_from></identifiers><auth_results><dkim><domain>example-corp.com</domain><result>pass</result><selector>s1</selector></dkim><spf><domain>example-corp.com</domain><result>pass</result></spf></auth_results></record>\n  <record><row><source_ip>203.0.113.88</source_ip><count>37</count><policy_evaluated><disposition>quarantine</disposition><dkim>fail</dkim><spf>fail</spf></policy_evaluated></row><identifiers><header_from>example-corp.com</header_from></identifiers><auth_results><spf><domain>unaligned-sender.invalid</domain><result>fail</result></spf></auth_results></record>\n</feedback>';
        }
        if (msgEl) msgEl.textContent = "Loaded sample DMARC RUA XML report (illustrative data). Click Analyze DMARC XML.";
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var xml = txtIn ? txtIn.value.trim() : "";
      if (!xml) { if (msgEl) msgEl.textContent = "Paste or upload a DMARC RUA XML file first."; return; }
      if (btn) { btn.disabled = true; btn.textContent = "Analyzing..."; }
      if (msgEl) msgEl.textContent = "Parsing DMARC aggregate XML (stateless, zero retention)...";
      apiReq("POST", "/business/dmarc/analyze", { xml: xml }).then(function (data) {
        if (msgEl) msgEl.textContent = "Parsed " + data.total_messages + " messages for " + data.domain + " (" + data.alignment_rate_pct + "% aligned).";
        if (!outWrap) return;
        outWrap.hidden = false;
        outWrap.textContent = "";

        var stats = mk("div", "bw-grid-4 bw-mb-18");
        [
          ["Domain", data.domain],
          ["Policy", "p=" + (data.policy && data.policy.p ? data.policy.p : "none")],
          ["Aligned Pass", data.pass_count + " (" + data.alignment_rate_pct + "%)"],
          ["Failing / Spoofed", String(data.fail_count)]
        ].forEach(function (pair) {
          var s = mk("div", "bw-stat");
          s.appendChild(mk("div", "bw-stat-label", pair[0]));
          s.appendChild(mk("div", "bw-stat-val", pair[1]));
          stats.appendChild(s);
        });
        outWrap.appendChild(stats);

        if (data.spoofing_sources && data.spoofing_sources.length) {
          outWrap.appendChild(mk("h3", "", "Unaligned / Potential Spoofing Sources"));
          var tw = mk("div", "bw-table-wrap bw-mb-18");
          var tbl = mk("table", "bw-table bw-stack");
          var thead = mk("thead");
          var hr = mk("tr");
          ["Source IP", "Failed Messages", "Disposition", "SPF", "DKIM"].forEach(function (h) { hr.appendChild(mk("th", "", h)); });
          thead.appendChild(hr);
          tbl.appendChild(thead);
          var tb = mk("tbody");
          data.spoofing_sources.forEach(function (sp) {
            var tr = mk("tr");
            tr.appendChild(mk("td", "", sp.source_ip));
            tr.appendChild(mk("td", "bw-val-bad", String(sp.failed_messages)));
            tr.appendChild(mk("td", "", sp.disposition));
            tr.appendChild(mk("td", "", sp.spf));
            tr.appendChild(mk("td", "", sp.dkim));
            tb.appendChild(tr);
          });
          tbl.appendChild(tb);
          tw.appendChild(tbl);
          outWrap.appendChild(tw);
        }

        outWrap.appendChild(mk("h3", "", "All Sender Records (" + (data.records ? data.records.length : 0) + ")"));
        var tw2 = mk("div", "bw-table-wrap");
        var tbl2 = mk("table", "bw-table bw-stack");
        var th2 = mk("thead");
        var hr2 = mk("tr");
        ["Source IP", "Count", "SPF", "DKIM", "Disposition", "Alignment"].forEach(function (h) { hr2.appendChild(mk("th", "", h)); });
        th2.appendChild(hr2);
        tbl2.appendChild(th2);
        var tb2 = mk("tbody");
        (data.records || []).forEach(function (r) {
          var tr = mk("tr");
          tr.appendChild(mk("td", "", r.source_ip));
          tr.appendChild(mk("td", "", String(r.count)));
          tr.appendChild(mk("td", "", r.spf));
          tr.appendChild(mk("td", "", r.dkim));
          tr.appendChild(mk("td", "", r.disposition));
          tr.appendChild(mk("td", r.aligned ? "bw-val-ok" : "bw-val-bad", r.aligned ? "Aligned Pass" : "Fail"));
          tb2.appendChild(tr);
        });
        tbl2.appendChild(tb2);
        tw2.appendChild(tbl2);
        outWrap.appendChild(tw2);
      }).catch(function (err) {
        if (msgEl) msgEl.textContent = err.message || "DMARC XML analysis failed.";
      }).finally(function () {
        if (btn) { btn.disabled = false; btn.textContent = "Analyze DMARC XML"; }
      });
    });
  }

  /* ==================== TOOL #20 (B7): BRAND LOOKALIKE WATCHLIST ==================== */
  function wireBrandTool() {
    var form = el("brand-form");
    var domIn = el("brand-domain");
    var msgEl = el("brand-msg");
    var outWrap = el("brand-results");
    var btn = el("brand-run-btn");
    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var domain = domIn ? domIn.value.trim() : "";
      if (!domain) { if (msgEl) msgEl.textContent = "Enter a brand domain (for example, example.com)."; return; }
      if (btn) { btn.disabled = true; btn.textContent = "Checking DNS..."; }
      if (msgEl) msgEl.textContent = "Generating permutations and checking passive DNS (A / NS / MX) via DoH...";
      apiReq("POST", "/business/brand/check", { domain: domain }).then(function (data) {
        if (msgEl) msgEl.textContent = "Checked " + data.checked_count + " lookalike domains: " + data.registered_count + " registered, " + data.mail_ready_count + " mail-ready (MX).";
        if (!outWrap) return;
        outWrap.hidden = false;
        outWrap.textContent = "";

        var stats = mk("div", "bw-grid-4 bw-mb-18");
        [
          ["Target Brand", data.domain],
          ["Permutations Checked", String(data.checked_count)],
          ["Registered (DNS)", String(data.registered_count)],
          ["Mail-Ready (MX)", String(data.mail_ready_count)]
        ].forEach(function (pair) {
          var s = mk("div", "bw-stat");
          s.appendChild(mk("div", "bw-stat-label", pair[0]));
          s.appendChild(mk("div", "bw-stat-val", pair[1]));
          stats.appendChild(s);
        });
        outWrap.appendChild(stats);

        var tw = mk("div", "bw-table-wrap");
        var tbl = mk("table", "bw-table bw-stack");
        var th = mk("thead");
        var hr = mk("tr");
        ["Lookalike Domain", "Technique", "Registered", "MX Ready", "Risk", "Observed Records"].forEach(function (h) { hr.appendChild(mk("th", "", h)); });
        th.appendChild(hr);
        tbl.appendChild(th);
        var tb = mk("tbody");
        (data.candidates || []).forEach(function (c) {
          var tr = mk("tr");
          tr.appendChild(mk("td", "", c.domain));
          tr.appendChild(mk("td", "", c.technique));
          tr.appendChild(mk("td", c.registered ? "bw-val-bad" : "bw-val-ok", c.registered ? "Yes" : "No"));
          tr.appendChild(mk("td", c.has_mx ? "bw-val-bad" : "", c.has_mx ? "Yes (MX)" : "No"));
          tr.appendChild(mk("td", c.risk_level === "high" ? "bw-val-bad" : (c.risk_level === "medium" ? "bw-val-warn" : "bw-val-ok"), String(c.risk_level || "low").toUpperCase()));
          var recs = (c.mx_records && c.mx_records.length ? "MX: " + c.mx_records.slice(0, 2).join(", ") : "") +
            (c.a_records && c.a_records.length ? (c.mx_records && c.mx_records.length ? " | " : "") + "A: " + c.a_records.slice(0, 2).join(", ") : "");
          tr.appendChild(mk("td", "", recs || "—"));
          tb.appendChild(tr);
        });
        tbl.appendChild(tb);
        tw.appendChild(tbl);
        outWrap.appendChild(tw);
      }).catch(function (err) {
        if (msgEl) msgEl.textContent = err.message || "Brand lookalike check failed.";
      }).finally(function () {
        if (btn) { btn.disabled = false; btn.textContent = "Run Lookalike Check"; }
      });
    });
  }

  /* ==================== TOOL #21 (W3 + B11): POSTURE BADGE & RANSOMWARE PACK ==================== */
  function wireBadgeAndRansomware() {
    var domIn = el("badge-domain-input");
    var prevBtn = el("badge-preview-btn");
    var imgEl = el("badge-preview-img");
    var htmlCode = el("badge-snippet-html");
    var mdCode = el("badge-snippet-md");
    var copyHtml = el("badge-copy-html");
    var copyMd = el("badge-copy-md");

    function updateBadge() {
      var raw = (domIn && domIn.value.trim()) ? domIn.value.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0] : "solwhalelabs.com";
      if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(raw)) return;
      var url = API + "/v1/badge/" + encodeURIComponent(raw);
      if (imgEl) {
        imgEl.src = url;
        imgEl.alt = "SolWhale External Posture Snapshot for " + raw;
      }
      if (htmlCode) htmlCode.textContent = '<a href="https://solwhalelabs.com/tools/"><img src="' + url + '" alt="SolWhale Posture for ' + raw + '" height="28"></a>';
      if (mdCode) mdCode.textContent = '[![SolWhale Posture for ' + raw + '](' + url + ')](https://solwhalelabs.com/tools/)';
    }

    if (prevBtn) prevBtn.addEventListener("click", updateBadge);
    if (copyHtml && htmlCode) copyHtml.addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(htmlCode.textContent || "");
      copyHtml.textContent = "Copied!";
      setTimeout(function () { copyHtml.textContent = "Copy HTML"; }, 1200);
    });
    if (copyMd && mdCode) copyMd.addEventListener("click", function () {
      if (navigator.clipboard) navigator.clipboard.writeText(mdCode.textContent || "");
      copyMd.textContent = "Copied!";
      setTimeout(function () { copyMd.textContent = "Copy Markdown"; }, 1200);
    });
    if (domIn) updateBadge();

    // Ransomware Readiness & Recovery Pack (B11)
    var listEl = el("rw-checklist");
    var pctEl = el("rw-progress-label");
    var fillEl = el("rw-progress-fill");
    var expJson = el("rw-export-json");
    var printBtn = el("rw-print-btn");
    if (!listEl) return;

    var state = {};
    try { state = JSON.parse(localStorage.getItem(RANSOMWARE_KEY) || "{}") || {}; } catch (_) { state = {}; }

    function updateProgress() {
      var done = RANSOMWARE_ITEMS.filter(function (i) { return Boolean(state[i.id]); }).length;
      var pct = Math.round((done / RANSOMWARE_ITEMS.length) * 100);
      if (pctEl) pctEl.textContent = done + " of " + RANSOMWARE_ITEMS.length + " readiness controls completed (" + pct + "%)";
      if (fillEl) fillEl.style.width = pct + "%";
    }

    listEl.textContent = "";
    RANSOMWARE_ITEMS.forEach(function (item) {
      var label = mk("label", "w2a-check-item");
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = Boolean(state[item.id]);
      cb.addEventListener("change", function () {
        state[item.id] = cb.checked;
        try { localStorage.setItem(RANSOMWARE_KEY, JSON.stringify(state)); } catch (_) {}
        updateProgress();
      });
      var body = mk("div");
      body.appendChild(mk("span", "w2a-check-title", "[" + item.group + "] " + item.title));
      body.appendChild(mk("span", "w2a-check-note", item.note));
      label.appendChild(cb);
      label.appendChild(body);
      listEl.appendChild(label);
    });
    updateProgress();

    if (expJson) expJson.addEventListener("click", function () {
      var payload = {
        pack: "SolWhale Ransomware Readiness & Recovery Planning Pack",
        exported_at_utc: new Date().toISOString(),
        completed: RANSOMWARE_ITEMS.filter(function (i) { return Boolean(state[i.id]); }).length,
        total: RANSOMWARE_ITEMS.length,
        controls: RANSOMWARE_ITEMS.map(function (i) {
          return { id: i.id, group: i.group, title: i.title, completed: Boolean(state[i.id]), note: i.note };
        })
      };
      downloadBlob("solwhale-ransomware-readiness-pack.json", "application/json;charset=utf-8", JSON.stringify(payload, null, 2));
    });
    if (printBtn) printBtn.addEventListener("click", function () { window.print(); });
  }

  document.addEventListener("DOMContentLoaded", function () {
    wireSiemExports();
    wireDmarcTool();
    wireBrandTool();
    wireBadgeAndRansomware();
  });
})();
