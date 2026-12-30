/* SolWhale Business Workspace — Authenticated 10-Tool Client */
(function () {
  "use strict";
  var API = "https://api.solwhalelabs.com";
  var TEAM_LINK = "https://buy.stripe.com/aFaeV5ezag7y4ds7OB1wY0J";
  var ENT_LINK = "https://buy.stripe.com/cNi14f4YAaNe25k2uh1wY0I";
  var PORTAL_URL = "https://billing.stripe.com/p/login/6oUdR162E9JabFUb0N1wY00";

  var state = {
    token: "",
    overview: null,
    readiness: null,
    backupMeta: null,
  };

  function readToken() {
    // Same sources as /account/ (assets/auth.js + assets/personal-billing.js):
    // magic-link session in sessionStorage "swl_auth_session" ({ token, email, expiresAt }),
    // Google/GitHub/Passkey token in localStorage or sessionStorage "swl_auth_token".
    try {
      var raw = sessionStorage.getItem("swl_auth_session");
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s.token === "string" && s.token && (!s.expiresAt || Date.parse(s.expiresAt) > Date.now())) return s.token;
      }
    } catch (_) {}
    try {
      var app = localStorage.getItem("swl_auth_token") || sessionStorage.getItem("swl_auth_token");
      if (app) return String(app);
    } catch (_) {}
    // Legacy keys kept as a fallback only.
    try {
      var legacy = localStorage.getItem("swl_session");
      if (legacy) {
        var parsed = JSON.parse(legacy);
        if (parsed && parsed.sessionToken) return String(parsed.sessionToken);
      }
    } catch (_) {}
    try {
      var legacyApp = localStorage.getItem("swl_app_token");
      if (legacyApp) return String(legacyApp);
    } catch (_) {}
    return "";
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function pill(cls, text) {
    return '<span class="bw-badge bw-pill ' + cls + '">' + esc(text) + "</span>";
  }

  function primaryCount() {
    var ov = state.overview;
    if (!ov) return null;
    return (ov.domains || []).filter(function (d) { return d.kind === "primary"; }).length;
  }

  function updateEmptyBanners() {
    var n = primaryCount();
    ["bw-readiness-empty", "bw-expiry-empty"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = !(n === 0);
    });
  }

  function activateTab(target) {
    var btn = document.querySelector('.bw-tab[data-tab="' + target + '"]');
    if (!btn) return;
    document.querySelectorAll(".bw-tab").forEach(function (b) { b.classList.toggle("is-active", b === btn); });
    document.querySelectorAll(".bw-panel").forEach(function (p) { p.classList.toggle("is-active", p.id === "panel-" + target); });
    var sel = document.getElementById("bw-tool-select");
    if (sel && sel.value !== target) sel.value = target;
    if (target === "expiries") loadExpiries();
    if (target === "readiness") loadReadiness();
    if (target === "device-backup") loadBackupMeta();
    if (target === "leak-monitor") loadLeakMonitor();
    try {
      if (btn.scrollIntoView && window.innerWidth >= 768) btn.scrollIntoView({ block: "nearest", inline: "center" });
    } catch (_) {}
  }

  function removeFloatingTopButtons() {
    // Defensive: drop any floating scroll-to-top control so it can never overlap workspace inputs.
    try {
      document.querySelectorAll("body button, body a, body div").forEach(function (el) {
        if (el.closest && el.closest(".bw-wrap, header, footer")) return;
        var cs = window.getComputedStyle(el);
        if (cs.position !== "fixed") return;
        var label = ((el.getAttribute("aria-label") || "") + " " + (el.getAttribute("title") || "") + " " + (el.textContent || "")).trim();
        if (/^(\^|\u2191|\u2303|\u25B2|top|back to top|scroll to top)$/i.test(label) || /scroll.?top|back.?to.?top|to-top/i.test(el.id + " " + el.className)) {
          el.remove();
        }
      });
    } catch (_) {}
  }

  function fmtDate(sec) {
    if (!sec) return "—";
    try {
      return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(Number(sec) * 1000));
    } catch (_) {
      return String(sec);
    }
  }

  function fmtShortDate(sec) {
    if (!sec) return "—";
    try {
      return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(Number(sec) * 1000));
    } catch (_) {
      return String(sec);
    }
  }

  function api(path, method, body) {
    var headers = {};
    if (state.token) headers["Authorization"] = "Bearer " + state.token;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 45000) : null;
    return fetch(API + path, {
      method: method || "GET",
      headers: headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl ? ctrl.signal : undefined,
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) {
          var err = new Error((d && d.error) || ("Request failed (" + r.status + ")"));
          err.status = r.status;
          throw err;
        }
        return d;
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === "AbortError") throw new Error("The check took too long and was stopped. Try again.");
      throw err;
    });
  }

  function setMsg(id, text, isErr) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || "";
    el.className = "bw-msg" + (isErr ? " is-err" : "");
  }

  function showView(name) {
    ["bw-loading", "bw-signedout", "bw-upgrade", "bw-workspace"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = (id !== name);
    });
  }

  function renderTimelineSvg(checks) {
    if (!checks || !checks.length) return '<p class="bw-sub">Run at least one scan to populate the score timeline.</p>';
    var w = 640, h = 150, pad = 26;
    var pts = checks.map(function (c, i) {
      var x = checks.length === 1 ? w / 2 : pad + (i * (w - pad * 2)) / (checks.length - 1);
      var y = h - pad - ((Math.max(0, Math.min(100, Number(c.score) || 0)) / 100) * (h - pad * 2));
      return { x: x.toFixed(1), y: y.toFixed(1), score: c.score, grade: c.grade, at: fmtShortDate(c.checked_at) };
    });
    var poly = pts.map(function (p) { return p.x + "," + p.y; }).join(" ");
    var dots = pts.map(function (p) {
      return '<circle cx="' + p.x + '" cy="' + p.y + '" r="4" fill="#22D3EE"><title>' + esc(p.at + ": " + p.score + " (" + p.grade + ")") + "</title></circle>";
    }).join("");
    return '<svg viewBox="0 0 ' + w + " " + h + '" width="100%" height="150" role="img" aria-label="Historical SolWhale Score timeline">' +
      '<line x1="' + pad + '" y1="' + (h - pad) + '" x2="' + (w - pad) + '" y2="' + (h - pad) + '" stroke="rgba(148,163,184,0.25)"/>' +
      '<line x1="' + pad + '" y1="' + pad + '" x2="' + (w - pad) + '" y2="' + pad + '" stroke="rgba(148,163,184,0.12)" stroke-dasharray="4 4"/>' +
      '<polyline fill="none" stroke="#22D3EE" stroke-width="2.5" points="' + poly + '"/>' +
      dots +
      '<text x="' + pad + '" y="16" fill="#94A3B8" font-size="11">100</text>' +
      '<text x="' + pad + '" y="' + (h - 8) + '" fill="#94A3B8" font-size="11">0 — ' + esc(pts[0].at) + " to " + esc(pts[pts.length - 1].at) + "</text>" +
      "</svg>";
  }

  function renderDomains(ov) {
    var primary = (ov.domains || []).filter(function (d) { return d.kind === "primary"; });
    var vendors = (ov.domains || []).filter(function (d) { return d.kind === "vendor"; });

    var tierLabel = ov.business_tier === "enterprise" ? "Business Enterprise" : "Business Team";
    var badge = document.getElementById("bw-plan-badge");
    if (badge) badge.textContent = tierLabel + " · " + ov.primary_count + "/" + ov.domain_limit + " Domains · " + (ov.cadence === "hourly" ? "Hourly" : "Daily");

    var emailEl = document.getElementById("bw-user-email");
    if (emailEl) emailEl.textContent = ov.user_email || "";

    var sCount = document.getElementById("bw-stat-domains");
    var sAvg = document.getElementById("bw-stat-avg");
    var sVendors = document.getElementById("bw-stat-vendors");
    var sAlerts = document.getElementById("bw-stat-alerts");
    if (sCount) sCount.textContent = primary.length + " / " + ov.domain_limit;
    if (sVendors) sVendors.textContent = String(vendors.length);
    if (sAlerts) sAlerts.textContent = String((ov.alerts || []).length);
    if (sAvg) {
      var scored = primary.filter(function (d) { return d.latest_score != null; });
      sAvg.textContent = scored.length ? String(Math.round(scored.reduce(function (a, b) { return a + Number(b.latest_score); }, 0) / scored.length)) + "/100" : "—";
    }

    // Settings inputs
    var ae = document.getElementById("bw-alert-email");
    var wh = document.getElementById("bw-webhook-url");
    if (ae && ov.settings) ae.value = ov.settings.alert_email || ov.user_email || "";
    if (wh && ov.settings) wh.value = ov.settings.webhook_url || "";

    // Primary table
    var tbody = document.getElementById("bw-domains-tbody");
    if (tbody) {
      if (!primary.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="bw-muted-cell bw-cell-empty">No monitored domains yet. Add your first primary domain above to run an immediate passive check.</td></tr>';
      } else {
        tbody.innerHTML = primary.map(function (d) {
          var g = d.latest_grade || "—";
          var dns = d.latest && d.latest.dns ? d.latest.dns : {};
          var hdr = d.latest && d.latest.headers ? d.latest.headers : {};
          var ctInfo = d.latest && d.latest.ct ? d.latest.ct : null;
          var ctText = !ctInfo ? "—" : (ctInfo.status === "unavailable" || ctInfo.subdomainCount == null ? "Unavailable" : ctInfo.subdomainCount);
          var posture = "DMARC: " + (dns.dmarcPolicy || "—") + " · HSTS: " + (hdr.hsts ? "Yes" : "No") + " · CT: " + ctText;
          return "<tr>" +
            '<td class="bw-cell-title"><strong>' + esc(d.domain) + "</strong></td>" +
            '<td data-label="SolWhale Score"><span><span class="bw-grade bw-grade-' + esc(g) + '">' + esc(g) + "</span> <strong>" + esc(d.latest_score != null ? d.latest_score : "—") + "</strong></span></td>" +
            '<td class="bw-muted-cell" data-label="Passive Posture"><span>' + esc(posture) + "</span></td>" +
            '<td data-label="Last Checked"><span>' + esc(fmtDate(d.last_checked_at)) + "</span></td>" +
            '<td class="bw-cell-actions"><div class="bw-row-actions"><button class="bw-btn bw-btn-ghost bw-btn-sm" data-history="' + esc(d.id) + '" data-dname="' + esc(d.domain) + '">History</button>' +
            '<button class="bw-btn bw-btn-ghost bw-btn-sm" data-rescan="' + esc(d.id) + '">Re-scan</button>' +
            '<button class="bw-btn bw-btn-danger bw-btn-sm" data-del="' + esc(d.id) + '">Remove</button></div></td>' +
            "</tr>";
        }).join("");
      }
    }

    // Vendor table
    var vbody = document.getElementById("bw-vendors-tbody");
    if (vbody) {
      if (!vendors.length) {
        vbody.innerHTML = '<tr><td colspan="5" class="bw-muted-cell bw-cell-empty">No vendor domains added yet. Add a supplier domain above for side-by-side passive scoring.</td></tr>';
      } else {
        vbody.innerHTML = vendors.map(function (d) {
          var g = d.latest_grade || "—";
          var dns = d.latest && d.latest.dns ? d.latest.dns : {};
          return "<tr>" +
            '<td class="bw-cell-title"><strong>' + esc(d.domain) + "</strong></td>" +
            '<td data-label="SolWhale Score"><span><span class="bw-grade bw-grade-' + esc(g) + '">' + esc(g) + "</span> <strong>" + esc(d.latest_score != null ? d.latest_score : "—") + "</strong></span></td>" +
            '<td data-label="DMARC Policy"><span>' + esc(dns.dmarcPolicy || "—") + "</span></td>" +
            '<td data-label="Last Checked"><span>' + esc(fmtDate(d.last_checked_at)) + "</span></td>" +
            '<td class="bw-cell-actions"><div class="bw-row-actions"><button class="bw-btn bw-btn-ghost bw-btn-sm" data-rescan="' + esc(d.id) + '">Re-scan</button>' +
            '<button class="bw-btn bw-btn-danger bw-btn-sm" data-del="' + esc(d.id) + '">Remove</button></div></td>' +
            "</tr>";
        }).join("");
      }
    }

    // Alerts table
    var abody = document.getElementById("bw-alerts-tbody");
    if (abody) {
      var alerts = ov.alerts || [];
      if (!alerts.length) {
        abody.innerHTML = '<tr><td colspan="4" class="bw-muted-cell bw-cell-empty">No drift or expiry alerts recorded yet.</td></tr>';
      } else {
        abody.innerHTML = alerts.map(function (a) {
          var cls = a.severity === "high" ? "bw-badge-bad" : "bw-badge-warn";
          return '<tr><td class="bw-cell-title"><span>' + esc(fmtDate(a.created_at)) + '</span><span class="bw-title-pill">' + pill(cls, a.severity) + '</span>' + '</td><td class="bw-desktop-only-cell">' + pill(cls, a.severity) + '</td><td data-label="Message"><span>' + esc(a.message) + '</span></td><td data-label="Delivery"><span>' +
            (a.delivered_email ? "Email " : "") + (a.delivered_webhook ? "Webhook" : (!a.delivered_email ? "Logged" : "")) + "</span></td></tr>";
        }).join("");
      }
    }
  }

  function loadOverview() {
    return api("/business/overview", "GET").then(function (ov) {
      state.overview = ov;
      fillLeakDomains();
      renderDomains(ov);
      updateEmptyBanners();
      if (state.readiness) renderReadiness(state.readiness);
      return ov;
    });
  }

  function loadExpiries() {
    api("/business/expiries", "GET").then(function (d) {
      var tb = document.getElementById("bw-expiries-tbody");
      if (!tb) return;
      var items = d.expiries || [];
      if (!items.length) {
        tb.innerHTML = '<tr><td colspan="5" class="bw-muted-cell bw-cell-empty">No TLS or RDAP expiry dates observed yet. Add and scan domains in Domain Monitor first.</td></tr>';
        updateEmptyBanners();
        return;
      }
      tb.innerHTML = items.map(function (it) {
        var cls = it.band === "critical" ? "bw-badge-bad" : (it.band === "warning" || it.band === "notice" ? "bw-badge-warn" : "bw-badge-ok");
        return '<tr><td class="bw-cell-title"><strong>' + esc(it.domain) + "</strong><span class=\"bw-title-pill\">" + pill(cls, it.band) + "</span>" + '</td><td data-label="Asset Type"><span>' + esc(it.type) + '</span></td><td data-label="Observed Expiry"><span>' + esc(fmtShortDate(it.expires_at)) +
          '</span></td><td data-label="Days Remaining"><span>' + esc(it.days_remaining) + " days</span></td><td data-label=\"Alert Band\" class=\"bw-desktop-only-cell\"><span>" + pill(cls, it.band) + "</span></td></tr>";
      }).join("");
    }).catch(function () {});
  }

  function normalizeControl(c) {
    var status = String(c.status || "");
    var evidence = String(c.evidence || "");
    var n = primaryCount();
    var zeroOfZero = /^\s*0\s*\/\s*0\b/.test(evidence);
    var domainDependent = /primary domains/i.test(evidence);
    if ((zeroOfZero || (n === 0 && domainDependent)) && status !== "Not Configured") {
      status = "Not Configured";
    }
    return { control: c.control, status: status, evidence: evidence };
  }

  function statusClass(status) {
    if (status === "Strong" || status === "Active" || status === "Tracked") return "bw-badge-ok";
    if (status === "Not Configured") return "bw-badge-muted bw-pill-neutral";
    return "bw-badge-warn";
  }

  function renderReadiness(pack) {
    if (!pack) return;
    var tb = document.getElementById("bw-nis2-tbody");
    if (tb && pack.nis2_control_mapping) {
      tb.innerHTML = pack.nis2_control_mapping.map(function (raw) {
        var c = normalizeControl(raw);
        return '<tr><td class="bw-cell-title"><strong>' + esc(c.control) + "</strong><span class=\"bw-title-pill\">" + pill(statusClass(c.status), c.status) + "</span>" +
          '</td><td data-label="Status" class="bw-desktop-only-cell">' + pill(statusClass(c.status), c.status) +
          '</td><td data-label="Observed Evidence"><span>' + esc(c.evidence) + "</span></td></tr>";
      }).join("");
    }
    var pre = document.getElementById("bw-readiness-json");
    if (pre) pre.textContent = JSON.stringify(pack, null, 2);
    updateEmptyBanners();
  }

  function loadReadiness() {
    api("/business/readiness-pack", "GET").then(function (d) {
      var pack = d.pack;
      if (pack && Array.isArray(pack.nis2_control_mapping)) {
        pack = Object.assign({}, pack, { nis2_control_mapping: pack.nis2_control_mapping.map(normalizeControl) });
      }
      state.readiness = pack;
      renderReadiness(pack);
    }).catch(function () {});
  }

  function loadBackupMeta() {
    api("/business/device-backup/meta", "GET").then(function (m) {
      state.backupMeta = m;
      var el = document.getElementById("bw-backup-meta");
      if (el) {
        el.innerHTML =
          '<div class="bw-meta-grid">' +
          '<div class="bw-meta-item"><span class="bw-meta-k">Package</span><span class="bw-meta-v bw-mono">' + esc(m.filename) + "</span></div>" +
          '<div class="bw-meta-item"><span class="bw-meta-k">Version</span><span class="bw-meta-v">' + esc(m.version) + "</span></div>" +
          '<div class="bw-meta-item"><span class="bw-meta-k">Size</span><span class="bw-meta-v">' + esc(Math.round(m.bytes / 1024)) + " KB</span></div>" +
          "</div>" +
          '<span class="bw-meta-k">SHA-256</span>' +
          '<div class="bw-hash-row"><code class="bw-hash" id="bw-backup-sha">' + esc(m.sha256) + "</code>" +
          '<button type="button" class="bw-btn bw-btn-ghost bw-btn-sm bw-copy-btn" id="bw-copy-sha">Copy SHA-256</button></div>';
        var copyBtn = document.getElementById("bw-copy-sha");
        if (copyBtn) copyBtn.addEventListener("click", function () {
          var done = function () {
            copyBtn.textContent = "Copied!";
            setTimeout(function () { copyBtn.textContent = "Copy SHA-256"; }, 1800);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(String(m.sha256 || "")).then(done).catch(function () {});
          }
        });
      }
    }).catch(function () {});
  }

  function wireTabs() {
    document.querySelectorAll(".bw-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activateTab(btn.getAttribute("data-tab"));
      });
    });
    var sel = document.getElementById("bw-tool-select");
    if (sel) sel.addEventListener("change", function () { activateTab(sel.value); });
    document.querySelectorAll("[data-goto-monitor]").forEach(function (b) {
      b.addEventListener("click", function () {
        activateTab("monitor");
        var input = document.getElementById("bw-domain-input");
        if (input) {
          try { input.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) {}
          try { input.focus({ preventScroll: true }); } catch (_) { input.focus(); }
        }
      });
    });
  }


  /* ---------- Tool 10: Early Leak & Breach Mention Monitoring ---------- */
  var leak = { data: null, filter: "open", loading: false };

  function leakDomains() {
    var ov = state.overview;
    var seen = {};
    var out = [];
    ((ov && ov.domains) || []).forEach(function (d) {
      if (!seen[d.domain]) { seen[d.domain] = true; out.push(d); }
    });
    return out;
  }

  function fillLeakDomains() {
    var sel = document.getElementById("bw-leak-domain");
    if (!sel) return;
    var list = leakDomains();
    var prev = sel.value;
    sel.innerHTML = list.length
      ? list.map(function (d) { return '<option value="' + esc(d.domain) + '">' + esc(d.domain) + (d.kind === "vendor" ? " (vendor)" : "") + "</option>"; }).join("")
      : '<option value="">No domains configured</option>';
    if (prev && list.some(function (d) { return d.domain === prev; })) sel.value = prev;
    var empty = document.getElementById("bw-leak-empty");
    if (empty) empty.hidden = !(state.overview && list.length === 0);
    var form = document.getElementById("bw-leak-form");
    if (form) form.hidden = !!(state.overview && list.length === 0);
  }

  function fmtUtc(iso) {
    if (!iso) return "—";
    return String(iso).replace("T", " ").replace(/(\.\d+)?Z$/, " UTC");
  }

  function renderLeakFeeds(feeds, domain) {
    var box = document.getElementById("bw-leak-feeds");
    if (!box) return;
    if (!feeds || !feeds.length) { box.innerHTML = ""; return; }
    box.innerHTML = '<h4 class="bw-mt-16">Feed Status' + (domain ? " — " + esc(domain) : "") + "</h4>" +
      '<div class="bw-leak-feed-grid">' + feeds.map(function (f) {
        var ok = f.status === "ok";
        var detail = ok ? ((f.matches == null ? 0 : f.matches) + " mention" + (Number(f.matches) === 1 ? "" : "s") + (f.detail ? " · " + f.detail : "")) : (f.detail || "Unavailable (upstream timeout)");
        return '<div class="bw-leak-feed"><div class="bw-leak-feed-top"><strong>' + esc(f.label || f.source) + "</strong>" +
          '<span class="bw-pill bw-nowrap ' + (ok ? "bw-pill-ok" : "bw-pill-warn") + '">' + (ok ? "Checked" : "Unavailable") + "</span></div>" +
          '<span class="bw-leak-feed-detail">' + esc(detail) + "</span></div>";
      }).join("") + "</div>";
  }

  function renderLeakList() {
    var list = document.getElementById("bw-leak-list");
    if (!list) return;
    var d = leak.data;
    var mentions = (d && d.mentions) || [];
    var open = mentions.filter(function (m) { return m.status === "open"; });
    var dismissed = mentions.filter(function (m) { return m.status === "dismissed"; });
    var oc = document.getElementById("bw-leak-open-count");
    var dc = document.getElementById("bw-leak-dismissed-count");
    if (oc) oc.textContent = String(open.length);
    if (dc) dc.textContent = String(dismissed.length);
    if (!d) { list.innerHTML = '<p class="bw-sub">Loading mention items…</p>'; return; }
    var rows = leak.filter === "dismissed" ? dismissed : open;
    if (!rows.length) {
      var checked = (d.checks || []).length > 0;
      list.innerHTML = '<div class="bw-leak-none">' + (leak.filter === "dismissed"
        ? "No dismissed mention items."
        : (checked ? "No open unconfirmed third-party mentions for your monitored domains." : "No checks yet. Choose a monitored domain and run a leak mention check.")) + "</div>";
      return;
    }
    list.innerHTML = rows.map(function (m) {
      var ref = m.reference_url ? '<a class="bw-leak-ref" href="' + esc(m.reference_url) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(m.reference_url) + "</a>" : "";
      var action = m.status === "dismissed"
        ? '<button type="button" class="bw-btn bw-btn-ghost bw-leak-action" data-leak-reopen="' + esc(m.id) + '">Reopen</button>'
        : '<button type="button" class="bw-btn bw-btn-ghost bw-leak-action" data-leak-dismiss="' + esc(m.id) + '">Mark False Positive / Dismiss</button>';
      return '<article class="bw-leak-item' + (m.status === "dismissed" ? " is-dismissed" : "") + '">' +
        '<div class="bw-leak-attr">' + esc(m.attribution) + "</div>" +
        '<div class="bw-leak-item-top"><h4>' + esc(m.title) + "</h4>" +
        '<div class="bw-leak-pills"><span class="bw-pill bw-nowrap bw-pill-neutral">' + esc(m.evidence_class || "Claimed") + "</span>" +
        (m.admiralty_grade ? '<span class="bw-pill bw-nowrap bw-pill-neutral">Grade ' + esc(m.admiralty_grade) + "</span>" : "") +
        '<span class="bw-pill bw-nowrap ' + (m.status === "dismissed" ? "bw-pill-muted" : "bw-pill-warn") + '">' + (m.status === "dismissed" ? "Dismissed" : "Open") + "</span></div></div>" +
        '<p class="bw-leak-domain">Domain: <code>' + esc(m.domain) + "</code></p>" +
        '<p class="bw-leak-summary">' + esc(m.summary) + "</p>" +
        (ref ? '<p class="bw-leak-refrow">Reference: ' + ref + "</p>" : "") +
        '<div class="bw-leak-actions">' + action + "</div>" +
        "</article>";
    }).join("");
  }

  function applyLeakState(d) {
    leak.data = d;
    var cad = document.getElementById("bw-leak-cadence");
    if (cad) cad.textContent = d.business_tier === "enterprise" ? "Hourly checks · up to 25 domains" : "Daily checks · up to 5 domains";
    var exp = document.getElementById("bw-leak-export");
    if (exp) exp.hidden = !d.export_available;
    if (d.check && d.check.feeds) renderLeakFeeds(d.check.feeds, d.check.domain);
    else if (d.feeds && d.feeds.length) {
      var latest = {};
      d.feeds.forEach(function (f) { if (!latest[f.domain]) latest[f.domain] = []; latest[f.domain].push(f); });
      var dom = Object.keys(latest)[0];
      renderLeakFeeds(latest[dom], dom);
    }
    renderLeakList();
  }

  function loadLeakMonitor() {
    fillLeakDomains();
    if (leak.loading) return;
    leak.loading = true;
    api("/business/leak-monitor", "GET").then(function (d) {
      leak.loading = false;
      applyLeakState(d);
    }).catch(function (err) {
      leak.loading = false;
      setMsg("bw-leak-msg", err.message, true);
    });
  }

  function wireLeakMonitor() {
    document.querySelectorAll("[data-goto-tab]").forEach(function (b) {
      b.addEventListener("click", function () { activateTab(b.getAttribute("data-goto-tab")); });
    });
    var form = document.getElementById("bw-leak-form");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var sel = document.getElementById("bw-leak-domain");
      var dom = sel ? sel.value : "";
      if (!dom) { setMsg("bw-leak-msg", "Add a domain in Domain Monitor first.", true); return; }
      var btn = document.getElementById("bw-leak-run");
      if (btn) btn.disabled = true;
      setMsg("bw-leak-msg", "Running passive metadata checks across leak and breach mention feeds…", false);
      api("/business/leak-monitor/check", "POST", { domain: dom }).then(function (d) {
        if (btn) btn.disabled = false;
        var c = d.check || {};
        setMsg("bw-leak-msg", "Check complete for " + dom + ": " + (c.found || 0) + " mention item" + (c.found === 1 ? "" : "s") + " observed, " + (c.new_mentions || 0) + " new.", false);
        applyLeakState(d);
      }).catch(function (err) {
        if (btn) btn.disabled = false;
        setMsg("bw-leak-msg", err && err.name === "AbortError" ? "The check took too long. Please try again." : err.message, true);
      });
    });
    document.querySelectorAll("[data-leak-filter]").forEach(function (b) {
      b.addEventListener("click", function () {
        leak.filter = b.getAttribute("data-leak-filter");
        document.querySelectorAll("[data-leak-filter]").forEach(function (x) { x.classList.toggle("is-active", x === b); });
        renderLeakList();
      });
    });
    var list = document.getElementById("bw-leak-list");
    if (list) list.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-leak-dismiss],[data-leak-reopen]") : null;
      if (!b) return;
      var dismiss = b.hasAttribute("data-leak-dismiss");
      var id = b.getAttribute(dismiss ? "data-leak-dismiss" : "data-leak-reopen");
      b.disabled = true;
      api("/business/leak-monitor/" + encodeURIComponent(id) + "/" + (dismiss ? "dismiss" : "reopen"), "POST", {}).then(function (d) {
        if (leak.data && d.mention) {
          leak.data.mentions = (leak.data.mentions || []).map(function (m) { return m.id === d.mention.id ? d.mention : m; });
        }
        setMsg("bw-leak-msg", dismiss ? "Marked as false positive and dismissed." : "Mention item reopened.", false);
        renderLeakList();
      }).catch(function (err) {
        b.disabled = false;
        setMsg("bw-leak-msg", err.message, true);
      });
    });
    var exp = document.getElementById("bw-leak-export");
    if (exp) exp.addEventListener("click", function () {
      var headers = {};
      if (state.token) headers["Authorization"] = "Bearer " + state.token;
      fetch(API + "/business/leak-monitor/export", { headers: headers }).then(function (r) {
        if (!r.ok) throw new Error("Export failed (" + r.status + ")");
        return r.blob();
      }).then(function (blob) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "solwhale-leak-monitor-evidence.json";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }).catch(function (err) { setMsg("bw-leak-msg", err.message, true); });
    });
  }

  function wireActions() {
    // Add primary domain
    var addForm = document.getElementById("bw-add-domain-form");
    if (addForm) addForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var input = document.getElementById("bw-domain-input");
      var domain = input ? input.value.trim() : "";
      if (!domain) { setMsg("bw-domain-msg", "Enter a domain name, for example example.com.", true); return; }
      setMsg("bw-domain-msg", "Running passive DNS, TLS, header, CT, and RDAP scan for " + domain + "…");
      api("/business/domains", "POST", { domain: domain, kind: "primary" }).then(function (d) {
        if (input) input.value = "";
        setMsg("bw-domain-msg", "Added " + d.domain + " — SolWhale Score " + d.scan.score + "/100 (" + d.scan.grade + ").");
        return loadOverview();
      }).catch(function (err) { setMsg("bw-domain-msg", err.message, true); });
    });

    // Save alert settings
    var setForm = document.getElementById("bw-settings-form");
    if (setForm) setForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var ae = document.getElementById("bw-alert-email").value.trim();
      var wh = document.getElementById("bw-webhook-url").value.trim();
      setMsg("bw-settings-msg", "Saving alert settings…");
      api("/business/settings", "PUT", { alert_email: ae, webhook_url: wh }).then(function () {
        setMsg("bw-settings-msg", "Alert settings saved.");
      }).catch(function (err) { setMsg("bw-settings-msg", err.message, true); });
    });

    // Delegated clicks for Rescan / Delete / History
    document.addEventListener("click", function (e) {
      var btn = e.target.closest("button");
      if (!btn) return;
      var rescanId = btn.getAttribute("data-rescan");
      if (rescanId) {
        btn.disabled = true;
        setMsg("bw-domain-msg", "Re-scanning domain…");
        api("/business/domains/" + encodeURIComponent(rescanId) + "/scan", "POST", {}).then(function (d) {
          setMsg("bw-domain-msg", d.domain + " updated — Score " + d.scan.score + "/100 (" + d.scan.grade + "). " + (d.drift_summary || ""));
          return loadOverview();
        }).catch(function (err) { setMsg("bw-domain-msg", err.message, true); }).finally(function () { btn.disabled = false; });
        return;
      }
      var delId = btn.getAttribute("data-del");
      if (delId) {
        btn.disabled = true;
        api("/business/domains/" + encodeURIComponent(delId), "DELETE").then(function () {
          setMsg("bw-domain-msg", "Domain removed.");
          return loadOverview();
        }).catch(function (err) { setMsg("bw-domain-msg", err.message, true); }).finally(function () { btn.disabled = false; });
        return;
      }
      var histId = btn.getAttribute("data-history");
      if (histId) {
        var dname = btn.getAttribute("data-dname") || "";
        api("/business/domains/" + encodeURIComponent(histId) + "/history", "GET").then(function (d) {
          var box = document.getElementById("bw-history-box");
          if (box) {
            box.hidden = false;
            box.innerHTML = "<h3>Historical Score Timeline — " + esc(dname) + "</h3>" + renderTimelineSvg(d.checks || []);
          }
        }).catch(function (err) { setMsg("bw-domain-msg", (err && err.message) || "Could not load scan history. Try again.", true); });
      }
    });

    // Tool #2: Corporate Device Backup attestation gate & authenticated zip download
    var attIds = ["att-name", "att-role", "att-org", "att-serial", "att-purpose", "att-cb1", "att-cb2", "att-cb3"];
    var dlBtn = document.getElementById("bw-backup-download-btn");
    function checkAttestation() {
      if (!dlBtn) return;
      var ok = ["att-name", "att-role", "att-org", "att-serial", "att-purpose"].every(function (id) {
        var el = document.getElementById(id);
        return el && el.value.trim().length > 0;
      }) && ["att-cb1", "att-cb2", "att-cb3"].every(function (id) {
        var el = document.getElementById(id);
        return el && el.checked;
      });
      dlBtn.disabled = !ok;
    }
    attIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener("input", checkAttestation);
        el.addEventListener("change", checkAttestation);
      }
    });
    if (dlBtn) dlBtn.addEventListener("click", function () {
      setMsg("bw-backup-msg", "Preparing authenticated desktop utility download…");
      var dlCtrl = typeof AbortController === "function" ? new AbortController() : null;
      var dlTimer = dlCtrl ? setTimeout(function () { dlCtrl.abort(); }, 45000) : null;
      fetch(API + "/business/device-backup/download", {
        headers: { Authorization: "Bearer " + state.token },
        signal: dlCtrl ? dlCtrl.signal : undefined,
      }).then(function (r) {
        if (dlTimer) clearTimeout(dlTimer);
        if (!r.ok) throw new Error("Download failed (" + r.status + ")");
        return r.blob();
      }).then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "solwhale-corporate-device-backup-v1.0.zip";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
        setMsg("bw-backup-msg", "Downloaded solwhale-corporate-device-backup-v1.0.zip. Run locally on your corporate workstation — zero data leaves your machine.");
      }).catch(function (err) {
        if (dlTimer) clearTimeout(dlTimer);
        setMsg("bw-backup-msg", err && err.name === "AbortError" ? "The download took too long and was stopped. Try again." : err.message, true);
      });
    });

    // Tool #3: Lookalike Radar
    var lookForm = document.getElementById("bw-lookalike-form");
    if (lookForm) lookForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var dom = document.getElementById("bw-lookalike-input").value.trim();
      if (!dom) { setMsg("bw-lookalike-msg", "Enter a brand domain, for example example.com.", true); return; }
      setMsg("bw-lookalike-msg", "Checking typosquat, combosquat, TLD-swap, and homoglyph candidates via live DNS + RDAP…");
      api("/business/lookalike", "POST", { domain: dom }).then(function (d) {
        setMsg("bw-lookalike-msg", "Checked " + d.checked_count + " candidates — " + d.active_count + " active lookalike registrations observed.");
        var tb = document.getElementById("bw-lookalike-tbody");
        if (tb) {
          tb.innerHTML = (d.all || []).map(function (r) {
            return '<tr><td class="bw-cell-title"><strong>' + esc(r.domain) + "</strong><span class=\"bw-title-pill\">" + pill(r.registered ? "bw-badge-bad" : "bw-badge-ok", r.registered ? "Active DNS" : "Unregistered") + "</span>" +
              '</td><td data-label="DNS Status" class="bw-desktop-only-cell">' + pill(r.registered ? "bw-badge-bad" : "bw-badge-ok", r.registered ? "Active DNS" : "Unregistered") +
              '</td><td data-label="A Records"><span class="bw-mono">' + esc((r.a || []).join(", ") || "—") + '</span></td><td data-label="Registrar"><span>' + esc(r.registrar || "—") + "</span></td></tr>";
          }).join("");
        }
        var pre = document.getElementById("bw-takedown-pre");
        if (pre) pre.textContent = d.takedown_email || "";
      }).catch(function (err) { setMsg("bw-lookalike-msg", err.message, true); });
    });

    var copyTd = document.getElementById("bw-copy-takedown");
    if (copyTd) copyTd.addEventListener("click", function () {
      var pre = document.getElementById("bw-takedown-pre");
      if (pre && navigator.clipboard) {
        navigator.clipboard.writeText(pre.textContent || "").then(function () { setMsg("bw-lookalike-msg", "Abuse takedown email copied to clipboard."); });
      }
    });

    // Tool #4: Vendor Risk Scorecard
    var venForm = document.getElementById("bw-vendor-form");
    if (venForm) venForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var dom = document.getElementById("bw-vendor-input").value.trim();
      if (!dom) { setMsg("bw-vendor-msg", "Enter a vendor domain, for example example.com.", true); return; }
      setMsg("bw-vendor-msg", "Scoring third-party vendor domain " + dom + "…");
      api("/business/vendors/scan", "POST", { domain: dom }).then(function (d) {
        document.getElementById("bw-vendor-input").value = "";
        setMsg("bw-vendor-msg", "Vendor " + d.domain + " scored " + d.scan.score + "/100 (" + d.scan.grade + ").");
        return loadOverview();
      }).catch(function (err) { setMsg("bw-vendor-msg", err.message, true); });
    });

    // Tool #6: Phishing & .eml Analyzer
    var phForm = document.getElementById("bw-phish-form");
    if (phForm) phForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var raw = document.getElementById("bw-phish-headers").value;
      var url = document.getElementById("bw-phish-url").value.trim();
      setMsg("bw-phish-msg", "Analyzing headers, authentication results, and live SPF/DMARC…");
      api("/business/phishing/analyze", "POST", { rawHeaders: raw, url: url }).then(function (d) {
        setMsg("bw-phish-msg", "Analysis complete.");
        var out = document.getElementById("bw-phish-result");
        if (out) {
          var cls = d.risk_score >= 55 ? "bw-badge-bad" : (d.risk_score >= 25 ? "bw-badge-warn" : "bw-badge-ok");
          var sigs = (d.signals || []).map(function (s) { return "<li><strong>" + esc(s.label) + ":</strong> " + esc(s.detail) + "</li>"; }).join("") || "<li>No spoofing or header mismatch indicators detected.</li>";
          out.innerHTML = '<div class="bw-card"><h3>IT Help-Desk Verdict: <span class="bw-badge ' + cls + '">' + esc(d.verdict) + " (" + esc(d.risk_score) + "/100)</span></h3>" +
            '<p class="bw-sub">From: ' + esc(d.from || "—") + " · Return-Path: " + esc(d.return_path || "—") + " · Live DMARC: " + esc(d.auth && d.auth.live_dmarc || "None") + "</p>" +
            '<ul class="bw-list">' + sigs + "</ul></div>";
        }
      }).catch(function (err) { setMsg("bw-phish-msg", err.message, true); });
    });

    // Tool #7: Company Exposure Check
    var expForm = document.getElementById("bw-exposure-form");
    if (expForm) expForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var dom = document.getElementById("bw-exposure-input").value.trim();
      if (!dom) { setMsg("bw-exposure-msg", "Enter a domain name, for example example.com.", true); return; }
      setMsg("bw-exposure-msg", "Running passive domain exposure check for " + dom + "…");
      api("/business/exposure/check", "POST", { domain: dom }).then(function (d) {
        setMsg("bw-exposure-msg", "Exposure check complete — SolWhale Score " + d.score + "/100 (" + d.grade + ").");
        var out = document.getElementById("bw-exposure-result");
        if (out) {
          var obs = (d.observations || []).map(function (o) { return "<li><strong>[" + esc(o.severity) + "] " + esc(o.area) + ":</strong> " + esc(o.detail) + "</li>"; }).join("") || "<li>No high-priority passive exposure indicators observed.</li>";
          var stepsArr = d.recommended_next_steps || d.credential_rotation_checklist || [];
          var steps = stepsArr.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") || "<li>No additional hardening steps identified from passive checks.</li>";
          var controlsArr = d.controls_in_place || [];
          if (!d.controls_in_place && d.has_security_txt) controlsArr = ["/.well-known/security.txt is present"];
          var controls = controlsArr.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") || "<li>No passive controls observed on this domain yet.</li>";

          var ctStatus = d.ct_status || (d.ct_subdomain_count == null ? "unavailable" : "ok");
          var ctCount = d.ct_subdomains_count != null ? d.ct_subdomains_count : d.ct_subdomain_count;
          var ctHtml;
          if (ctStatus !== "ok" || ctCount == null) {
            ctHtml = '<p class="bw-sub bw-exp-meta"><span class="bw-exp-k">CT Subdomains Observed:</span> <span class="bw-pill bw-pill-neutral">Unavailable (upstream timeout)</span> <span class="bw-muted-inline bw-exp-sec">security.txt: ' + (d.has_security_txt ? "Present" : "Missing") + "</span></p>";
          } else {
            var subs = d.ct_subdomains || [];
            var src = d.ct_source ? ' <span class="bw-muted-inline">via ' + esc(d.ct_source === "hackertarget" ? "passive DNS host search" : d.ct_source + " CT logs") + "</span>" : "";
            ctHtml = '<p class="bw-sub bw-exp-meta"><span class="bw-exp-k">CT Subdomains Observed:</span> <strong>' + esc(ctCount) + "</strong>" + src + ' <span class="bw-muted-inline bw-exp-sec">security.txt: ' + (d.has_security_txt ? "Present" : "Missing") + "</span></p>";
            if (subs.length) {
              var pills = subs.map(function (h) { return '<li class="bw-host-pill">' + esc(h) + "</li>"; }).join("");
              if (subs.length > 6) {
                ctHtml += '<details class="bw-details bw-host-details"><summary>Show ' + esc(subs.length) + ' observed hostnames</summary><ul class="bw-host-list">' + pills + "</ul></details>";
              } else {
                ctHtml += '<ul class="bw-host-list">' + pills + "</ul>";
              }
              if (ctCount > subs.length) ctHtml += '<p class="bw-sub bw-muted-inline">Showing ' + esc(subs.length) + " of " + esc(ctCount) + " observed subdomains.</p>";
            }
          }

          var sb = d.score_breakdown || null;
          var bdHtml = "";
          if (sb) {
            var ded = sb.deductions || [];
            if (!ded.length) {
              bdHtml = '<div class="bw-score-breakdown"><h4>Score Breakdown</h4><p class="bw-sub">' + esc(d.score) + "/100 — no passive score deductions observed.</p></div>";
            } else {
              var rows = ded.map(function (x) {
                return '<li class="bw-deduction"><span class="bw-deduction-pts">-' + esc(x.points) + ' pts</span><span class="bw-deduction-reason">' + esc(x.reason) + '<span class="bw-deduction-area">' + esc(x.area) + "</span></span></li>";
              }).join("");
              var sum = ded.reduce(function (n, x) { return n + Number(x.points || 0); }, 0);
              bdHtml = '<div class="bw-score-breakdown"><h4>Score Breakdown</h4><ul class="bw-deduction-list">' + rows + "</ul>" +
                '<p class="bw-score-math">' + esc(sb.max_score || 100) + " − " + esc(sum) + " = <strong>" + esc(d.score) + "/100 · " + esc(d.grade) + "</strong></p></div>";
            }
          }

          out.innerHTML = '<div class="bw-card bw-exp-card"><h3>Passive Exposure Summary — ' + esc(d.domain) + " (" + esc(d.score) + "/100 · " + esc(d.grade) + ")</h3>" +
            bdHtml + ctHtml +
            '<h4 class="bw-mt-16">Observations</h4><ul class="bw-list">' + obs + "</ul>" +
            '<div class="bw-exp-cols">' +
            '<div class="bw-exp-col"><h4 class="bw-mt-16">Controls Observed in Place</h4><ul class="bw-list bw-list-ok">' + controls + "</ul></div>" +
            '<div class="bw-exp-col"><h4 class="bw-mt-16">Recommended Next Steps</h4><ul class="bw-list">' + steps + "</ul></div>" +
            "</div></div>";
        }
      }).catch(function (err) { setMsg("bw-exposure-msg", err.message, true); });
    });

    // Tool #9: DDoS Resilience & Origin Exposure
    var ddosForm = document.getElementById("bw-ddos-form");
    if (ddosForm) ddosForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var dom = document.getElementById("bw-ddos-input").value.trim();
      if (!dom) { setMsg("bw-ddos-msg", "Enter a domain name, for example example.com.", true); return; }
      setMsg("bw-ddos-msg", "Running passive DNS, edge, and RPKI resilience check...", false);
      api("/business/ddos/check", "POST", { domain: dom }).then(function (d) {
        setMsg("bw-ddos-msg", "", false);
        var out = document.getElementById("bw-ddos-result");
        if (!out) return;

        var edge = d.edge || {};
        var dns = d.dns || {};
        var rpki = d.rpki || {};
        var oe = d.origin_exposure || {};
        var sb = d.score_breakdown || null;

        // Score Breakdown
        var bdHtml = "";
        if (sb) {
          var ded = sb.deductions || [];
          if (!ded.length) {
            bdHtml = '<div class="bw-score-breakdown"><h4>Score Breakdown</h4><p class="bw-sub">' + esc(d.score) + "/100 — no passive resilience score deductions observed.</p></div>";
          } else {
            var dedRows = ded.map(function (x) {
              return '<li class="bw-deduction"><span class="bw-deduction-pts">-' + esc(x.points) + ' pts</span><span class="bw-deduction-reason">' + esc(x.reason) + '<span class="bw-deduction-area">' + esc(x.area) + "</span></span></li>";
            }).join("");
            var sum = ded.reduce(function (n, x) { return n + Number(x.points || 0); }, 0);
            bdHtml = '<div class="bw-score-breakdown"><h4>Score Breakdown</h4><ul class="bw-deduction-list">' + dedRows + "</ul>" +
              '<p class="bw-score-math">' + esc(sb.max_score || 100) + " − " + esc(sum) + " = <strong>" + esc(d.score) + "/100 · " + esc(d.grade) + "</strong></p></div>";
          }
        }

        // Stat cards
        var cdnVal = edge.cdn_provider ? esc(edge.cdn_provider) : "Direct (No CDN)";
        var availCls = edge.availability_alert ? " bw-val-bad" : " bw-val-ok";
        var candCount = Number(oe.candidate_count || 0);
        var candLabel = candCount === 0 ? "0 candidates" : (candCount + " candidate" + (candCount === 1 ? "" : "s"));
        var candCls = candCount > 0 ? " bw-val-warn" : " bw-val-ok";
        var rpkiShort = rpki.status === "valid" ? "Valid ROA" : (rpki.status === "invalid" ? "Invalid ROA" : (rpki.status === "unknown" ? "No ROA" : "RPKI Unavailable"));
        var dnsLabel = (dns.dnssec ? "DNSSEC Active" : "No DNSSEC") + " · " + rpkiShort;

        var statsHtml = '<div class="bw-grid-4 bw-ddos-stats">' +
          '<div class="bw-stat"><div class="bw-stat-label">Edge / CDN</div><div class="bw-stat-val bw-stat-sm">' + cdnVal + "</div></div>" +
          '<div class="bw-stat"><div class="bw-stat-label">Edge Availability</div><div class="bw-stat-val bw-stat-sm' + availCls + '">' + esc(edge.availability_label || "—") + "</div></div>" +
          '<div class="bw-stat"><div class="bw-stat-label">Origin Exposure</div><div class="bw-stat-val bw-stat-sm' + candCls + '">' + esc(candLabel) + "</div></div>" +
          '<div class="bw-stat"><div class="bw-stat-label">DNSSEC &amp; RPKI</div><div class="bw-stat-val bw-stat-sm">' + esc(dnsLabel) + "</div></div>" +
          "</div>";

        // DNS & Origin Exposure Table (stacked cards on mobile)
        var recs = oe.records || [];
        var recRows = recs.length ? recs.map(function (r) {
          var pillCls = r.status === "CDN Edge" ? "bw-pill-ok" : (r.status === "Origin Exposure Candidate" ? "bw-pill-bad" : (r.status === "Hosted Mail Relay" ? "bw-pill-muted" : "bw-pill-warn"));
          var pill = '<span class="bw-pill bw-nowrap ' + pillCls + '">' + esc(r.status) + "</span>";
          var ipsHtml = (r.ips || []).map(function (ip) { return '<span class="bw-ip-box">' + esc(ip) + "</span>"; }).join(" ");
          return "<tr>" +
            '<td class="bw-cell-title"><strong>' + esc(r.host).split(".").join(".<wbr>") + '</strong><span class="bw-title-pill">' + pill + "</span></td>" +
            '<td data-label="Role"><span>' + esc(r.role) + (r.edge_provider ? ' <span class="bw-muted-inline">(' + esc(r.edge_provider) + ")</span>" : "") + "</span></td>" +
            '<td data-label="Observed IPs"><div class="bw-ip-list">' + ipsHtml + "</div></td>" +
            '<td class="bw-desktop-only-cell" data-label="Status">' + pill + "</td>" +
            "</tr>";
        }).join("") : '<tr><td colspan="4" class="bw-cell-empty">No DNS records resolved for this domain.</td></tr>';

        var dnsTableHtml = '<h4 class="bw-mt-16">Observed DNS &amp; Origin Exposure Surface</h4>' +
          '<div class="bw-table-wrap"><table class="bw-table bw-stack bw-ddos-table">' +
          '<thead><tr><th>Host</th><th>Role</th><th>Observed IPs / Ranges</th><th>Status</th></tr></thead>' +
          "<tbody>" + recRows + "</tbody></table></div>" +
          '<p class="bw-sub bw-mt-8">' + esc(oe.note || "") + "</p>";

        // Dynamic Controls Observed in Place vs Recommended Next Steps
        var controls = (d.controls_in_place || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") || "<li>No passive edge resilience controls observed yet.</li>";
        var steps = (d.recommended_next_steps || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("");

        var colsHtml = '<div class="bw-exp-cols">' +
          '<div class="bw-exp-col"><h4 class="bw-mt-16">Controls Observed in Place</h4><ul class="bw-list bw-list-ok">' + controls + "</ul></div>" +
          '<div class="bw-exp-col"><h4 class="bw-mt-16">Recommended Next Steps</h4><ul class="bw-list">' + steps + "</ul></div>" +
          "</div>";

        // Copy-paste WAF & Origin Hardening Rules
        var rules = d.waf_rules || [];
        var rulesHtml = '<h4 class="bw-mt-18">Copy-Paste WAF &amp; Origin Hardening Rules</h4>' + rules.map(function (rule, idx) {
          var openAttr = idx === 0 ? " open" : "";
          return '<details class="bw-details bw-ddos-rule"' + openAttr + ">" +
            "<summary>" + esc(rule.title) + "</summary>" +
            '<div class="bw-ddos-rule-body">' +
            '<div class="bw-rule-head"><p class="bw-sub bw-m-0">' + esc(rule.description) + "</p>" +
            '<button type="button" class="bw-btn bw-btn-ghost bw-btn-sm bw-copy-rule" data-rule-idx="' + idx + '">Copy Rule</button></div>' +
            '<pre class="bw-pre bw-code-pre">' + esc(rule.snippet) + "</pre>" +
            "</div></details>";
        }).join("");

        // Under Attack Playbook
        var playbook = (d.under_attack_playbook || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
        var playHtml = '<h4 class="bw-mt-18">&ldquo;Under Attack&rdquo; Incident Checklist</h4><ol class="bw-list bw-ddos-playbook">' + playbook + "</ol>";

        // RPKI & NS metadata line
        var nsMeta = '<p class="bw-sub bw-mt-12"><strong>Nameservers (' + esc(dns.nameserver_count || 0) + '):</strong> ' + esc((dns.nameservers || []).join(", ") || "None observed") +
          ' &middot; <strong>RPKI:</strong> ' + esc(rpki.label || "Unavailable") +
          ' &middot; <strong>HTTP/3:</strong> ' + (edge.http3 ? "Advertised" : "Not observed") +
          ' &middot; <strong>HSTS:</strong> ' + (edge.hsts ? "Active" : "Missing") + "</p>";

        out.innerHTML = '<div class="bw-card bw-exp-card">' +
          '<h3>DDoS Resilience Summary — ' + esc(d.domain) + " (" + esc(d.score) + "/100 · " + esc(d.grade) + ")</h3>" +
          statsHtml + bdHtml + nsMeta + dnsTableHtml + colsHtml + rulesHtml + playHtml +
          '<p class="bw-sub bw-mt-16 bw-muted-inline">' + esc(d.positioning_note || "") + "</p>" +
          "</div>";

        // Wire Copy Rule buttons
        out.querySelectorAll(".bw-copy-rule").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var i = Number(btn.getAttribute("data-rule-idx"));
            var snippet = rules[i] ? rules[i].snippet : "";
            if (!snippet) return;
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(snippet).then(function () {
                btn.textContent = "Copied";
                setTimeout(function () { btn.textContent = "Copy Rule"; }, 1800);
              }).catch(function () {});
            }
          });
        });
      }).catch(function (err) { setMsg("bw-ddos-msg", err.message, true); });
    });

    // Tool #8: Export JSON & Print PDF
    var dlJson = document.getElementById("bw-download-json");
    if (dlJson) dlJson.addEventListener("click", function () {
      if (!state.readiness) return;
      var blob = new Blob([JSON.stringify(state.readiness, null, 2)], { type: "application/json" });
      var u = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = u;
      a.download = "solwhale-nis2-readiness-pack.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    });

    document.querySelectorAll("[data-print-pdf]").forEach(function (b) {
      b.addEventListener("click", function () { window.print(); });
    });

    var portalBtn = document.getElementById("bw-portal-btn");
    if (portalBtn) portalBtn.addEventListener("click", function (e) {
      e.preventDefault();
      api("/billing/portal", "POST", {}).then(function (d) {
        window.location.href = (d && d.url) || PORTAL_URL;
      }).catch(function () { window.location.href = PORTAL_URL; });
    });

    var refreshBtn = document.getElementById("bw-refresh-status");
    if (refreshBtn) refreshBtn.addEventListener("click", function () { bootstrap(); });

    // Upgrade gate checkout buttons
    document.querySelectorAll("[data-biz-checkout]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        var tier = btn.getAttribute("data-biz-checkout");
        api("/billing/checkout", "POST", { tier: tier }).then(function (d) {
          window.location.href = d.url;
        }).catch(function () {
          window.location.href = tier === "enterprise" ? ENT_LINK : TEAM_LINK;
        });
      });
    });
  }

  function bootstrap() {
    state.token = readToken();
    if (!state.token) {
      showView("bw-signedout");
      return;
    }
    showView("bw-loading");
    api("/billing/status", "GET").then(function (st) {
      if (!st || !st.business_tier) {
        showView("bw-upgrade");
        return;
      }
      showView("bw-workspace");
      loadOverview();
    }).catch(function (err) {
      if (err && err.status === 401) showView("bw-signedout");
      else showView("bw-upgrade");
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    wireTabs();
    wireActions();
    wireLeakMonitor();
    removeFloatingTopButtons();
    try {
      new MutationObserver(removeFloatingTopButtons).observe(document.body, { childList: true });
    } catch (_) {}
    bootstrap();
  });
})();
