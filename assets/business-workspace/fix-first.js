/* SolWhale Business Workspace — Tool #18: Unified Fix-First Prioritization (B2), Extended Email-Auth (B3) & Dangling DNS Warnings (B4) */
(function () {
  "use strict";
  var API = "https://api.solwhalelabs.com";

  function el(id) { return document.getElementById(id); }
  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function readToken() {
    try {
      var raw = sessionStorage.getItem("swl_auth_session");
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s.token === "string" && s.token && (!s.expiresAt || Date.parse(s.expiresAt) > Date.now())) return s.token;
      }
    } catch (_) {}
    try {
      var t = localStorage.getItem("swl_auth_token") || sessionStorage.getItem("swl_auth_token") || localStorage.getItem("solwhale_session_token");
      if (t) return t;
    } catch (_) {}
    return "";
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
        if (!r.ok) {
          var err = new Error((j && (j.error || j.message)) || ("HTTP " + r.status));
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }

  function parsePackages(raw) {
    var lines = String(raw || "").split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var eco = "npm";
      var rest = line;
      var colonIdx = line.indexOf(":");
      if (colonIdx > 0 && line.indexOf("@") > colonIdx) {
        eco = line.slice(0, colonIdx).trim().toLowerCase();
        rest = line.slice(colonIdx + 1).trim();
      }
      var atIdx = rest.lastIndexOf("@");
      if (atIdx <= 0) continue;
      var name = rest.slice(0, atIdx).trim();
      var version = rest.slice(atIdx + 1).trim();
      if (name && version) out.push({ ecosystem: eco, name: name, version: version });
    }
    return out;
  }

  function parsePostureLines(raw) {
    var lines = String(raw || "").split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var parts = line.split("|");
      var sev = parts.length > 1 ? parts[0].trim().toLowerCase() : "high";
      var title = (parts.length > 1 ? parts.slice(1).join("|") : parts[0]).trim();
      if (title) out.push({ id: "posture-" + (i + 1), severity: sev, title: title });
    }
    return out;
  }

  function bandClass(band) {
    if (band === "Fix Today") return "ff-band ff-band-today";
    if (band === "Fix This Week") return "ff-band ff-band-week";
    return "ff-band ff-band-monitor";
  }

  function renderPlan(data) {
    var summary = (data && data.summary) || { fix_today: 0, fix_this_week: 0, monitor: 0 };
    if (el("ff-stat-today")) el("ff-stat-today").textContent = String(summary.fix_today || 0);
    if (el("ff-stat-week")) el("ff-stat-week").textContent = String(summary.fix_this_week || 0);
    if (el("ff-stat-monitor")) el("ff-stat-monitor").textContent = String(summary.monitor || 0);
    if (el("ff-stat-total")) el("ff-stat-total").textContent = String(data.total_items || 0);

    var tbody = el("ff-results-tbody");
    if (!tbody) return;
    tbody.textContent = "";
    var items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) {
      var tr0 = mk("tr");
      var td0 = mk("td", "", "No prioritized items returned for this input.");
      td0.colSpan = 6;
      tr0.appendChild(td0);
      tbody.appendChild(tr0);
      return;
    }

    items.forEach(function (item) {
      var tr = mk("tr");
      tr.appendChild(mk("td", "", "#" + item.rank));
      var tdBand = mk("td");
      tdBand.appendChild(mk("span", bandClass(item.priority_band), item.priority_band));
      tr.appendChild(tdBand);

      var tdTitle = mk("td");
      tdTitle.appendChild(mk("strong", "", item.title || item.id));
      tdTitle.appendChild(mk("div", "bw-sub", item.reason || ""));
      tr.appendChild(tdTitle);

      var sigs = [];
      if (item.kev) sigs.push("CISA KEV");
      if (typeof item.cvss === "number") sigs.push("CVSS " + item.cvss.toFixed(1));
      if (typeof item.epss === "number") sigs.push("EPSS " + (item.epss * 100).toFixed(1) + "%");
      tr.appendChild(mk("td", "", sigs.length ? sigs.join(" · ") : (item.source || "posture")));
      tr.appendChild(mk("td", "", item.next_action || ""));

      var tdAct = mk("td");
      var btn = mk("button", "bw-btn bw-btn-ghost bw-btn-sm", "Recheck");
      btn.type = "button";
      btn.addEventListener("click", function () { runPrioritize(); });
      tdAct.appendChild(btn);
      tr.appendChild(tdAct);
      tbody.appendChild(tr);
    });
  }

  function renderDomainIntel(domains) {
    var wrap = el("ff-dns-email-list");
    if (!wrap) return;
    wrap.textContent = "";
    if (!Array.isArray(domains) || !domains.length) {
      wrap.appendChild(mk("p", "bw-sub", "Add or rescan a domain in Domain Monitor to view BIMI, MTA-STS, TLS-RPT, Null-MX parked-domain hardening, and dangling DNS takeover checks."));
      return;
    }

    domains.forEach(function (d) {
      var latest = d && d.latest;
      var card = mk("div", "ff-intel-card");
      card.appendChild(mk("h4", "", d.domain));

      var ea = latest && latest.email_auth_extended;
      var dd = latest && latest.dangling_dns;

      if (!ea && !dd) {
        card.appendChild(mk("p", "bw-sub", "Rescan this domain in Domain Monitor to populate extended email auth (BIMI, MTA-STS, TLS-RPT, Null-MX) and dangling DNS warnings."));
        wrap.appendChild(card);
        return;
      }

      if (ea) {
        var badges = mk("div", "ff-badge-row");
        badges.appendChild(mk("span", ea.bimi && ea.bimi.present ? "ff-pill ff-pill-ok" : "ff-pill ff-pill-warn", "BIMI: " + (ea.bimi && ea.bimi.present ? "Present" : "Missing")));
        badges.appendChild(mk("span", ea.mta_sts && ea.mta_sts.present ? "ff-pill ff-pill-ok" : "ff-pill ff-pill-warn", "MTA-STS: " + (ea.mta_sts && ea.mta_sts.present ? "Present" : "Missing")));
        badges.appendChild(mk("span", ea.tls_rpt && ea.tls_rpt.present ? "ff-pill ff-pill-ok" : "ff-pill ff-pill-warn", "TLS-RPT: " + (ea.tls_rpt && ea.tls_rpt.present ? "Present" : "Missing")));
        badges.appendChild(mk("span", ea.parked_domain_hardened ? "ff-pill ff-pill-ok" : "ff-pill ff-pill-muted", ea.null_mx && ea.null_mx.present ? (ea.parked_domain_hardened ? "Parked Domain Hardened (Null-MX + SPF -all + DMARC reject)" : "Null-MX Present") : "Active Mail Domain"));
        card.appendChild(badges);
      }

      if (dd) {
        var warnCount = Array.isArray(dd.warnings) ? dd.warnings.length : 0;
        var ddLine = mk("p", warnCount > 0 ? "ff-warn-text" : "bw-sub",
          warnCount > 0
            ? ("Dangling DNS warnings (" + warnCount + "): " + dd.warnings.map(function (w) { return w.host + " " + w.record_type + " -> " + w.target + " (" + w.status + ")"; }).join("; "))
            : ("Dangling DNS check: 0 takeover warnings across " + (Array.isArray(dd.checked_hosts) ? dd.checked_hosts.length : 0) + " hostnames.")
        );
        card.appendChild(ddLine);
      }

      wrap.appendChild(card);
    });
  }

  function runPrioritize() {
    var msg = el("ff-msg");
    if (msg) msg.textContent = "Ranking posture, CVE, and package items against CISA KEV, OSV, and FIRST EPSS...";
    var domain = (el("ff-domain") && el("ff-domain").value || "").trim();
    var criticality = (el("ff-criticality") && el("ff-criticality").value) || "high";
    var postureIssues = parsePostureLines(el("ff-posture") && el("ff-posture").value);
    var cves = String((el("ff-cves") && el("ff-cves").value) || "").split(/[,\s]+/).map(function (s) { return s.trim().toUpperCase(); }).filter(Boolean);
    var packages = parsePackages(el("ff-packages") && el("ff-packages").value);

    apiReq("POST", "/business/prioritize", {
      domain: domain || undefined,
      asset_criticality: criticality,
      posture_issues: postureIssues,
      cves: cves,
      packages: packages,
    }).then(function (data) {
      if (msg) msg.textContent = "Ranked " + (data.total_items || 0) + " items deterministically at " + (data.checked_at || "");
      window.__swWave2aData = window.__swWave2aData || { alerts: [], fixFirst: null };
        window.__swWave2aData.fixFirst = data;
        renderPlan(data);
    }).catch(function (err) {
      if (msg) msg.textContent = "Prioritization check could not complete: " + err.message;
    });
  }

  function loadOverviewIntel() {
    if (!readToken()) return;
    apiReq("GET", "/business/overview").then(function (data) {
      if (data && Array.isArray(data.domains)) {
        renderDomainIntel(data.domains);
        if (el("ff-domain") && !el("ff-domain").value && data.domains[0]) {
          el("ff-domain").value = data.domains[0].domain;
        }
      }
    }).catch(function () {});
  }

  document.addEventListener("DOMContentLoaded", function () {
    var form = el("ff-form");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        runPrioritize();
      });
    }
    var refreshBtn = el("ff-refresh-intel");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", loadOverviewIntel);
    }
    document.querySelectorAll('.bw-tab[data-tab="fix-first"]').forEach(function (btn) {
      btn.addEventListener("click", loadOverviewIntel);
    });
  });
})();
