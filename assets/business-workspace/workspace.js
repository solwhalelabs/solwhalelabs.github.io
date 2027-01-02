/* SolWhale Business Workspace — Authenticated 14-Tool Client */
(function () {
  "use strict";
  function bwEl(id) { return document.getElementById(id); }
  function bwVal(id) { var e = bwEl(id); return e && e.value != null ? String(e.value) : ""; }
  var API = "https://api.solwhalelabs.com";
  var TEAM_LINK = "https://buy.stripe.com/aFaeV5ezag7y4ds7OB1wY0J";
  var ENT_LINK = "https://buy.stripe.com/cNi14f4YAaNe25k2uh1wY0I";
  var PORTAL_URL = "https://billing.stripe.com/p/login/6oUdR162E9JabFUb0N1wY00";

  var state = {
    subprocessorsByDomain: {},
    lastSubprocessor: null,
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
    if (target === "hardening") hgFillDomains();
    if (target === "incident-clock") icRenderClocks();
    if (target === "subprocessors") spFillDomains();
    if (target === "trust-pack") tpFillDomains();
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
      hgFillDomains();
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
    function safeHttpUrl(raw) {
      if (!raw) return "";
      try {
        var u = new URL(String(raw).trim());
        return (u.protocol === "https:" || u.protocol === "http:") ? u.href : "";
      } catch (e) {
        return "";
      }
    }
    list.innerHTML = rows.map(function (m) {
      var safeRef = safeHttpUrl(m.reference_url);
      var ref = safeRef ? '<a class="bw-leak-ref" href="' + esc(safeRef) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(safeRef) + "</a>" : "";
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
      var ae = bwVal("bw-alert-email").trim();
      var wh = bwVal("bw-webhook-url").trim();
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
      var dom = bwVal("bw-lookalike-input").trim();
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
      var dom = bwVal("bw-vendor-input").trim();
      if (!dom) { setMsg("bw-vendor-msg", "Enter a vendor domain, for example example.com.", true); return; }
      setMsg("bw-vendor-msg", "Scoring third-party vendor domain " + dom + "…");
      api("/business/vendors/scan", "POST", { domain: dom }).then(function (d) {
        var vendorInput = bwEl("bw-vendor-input"); if (vendorInput) vendorInput.value = "";
        setMsg("bw-vendor-msg", "Vendor " + d.domain + " scored " + d.scan.score + "/100 (" + d.scan.grade + ").");
        return loadOverview();
      }).catch(function (err) { setMsg("bw-vendor-msg", err.message, true); });
    });

    // Tool #6: Phishing & .eml Analyzer
    var phForm = document.getElementById("bw-phish-form");
    if (phForm) phForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var raw = bwVal("bw-phish-headers");
      var url = bwVal("bw-phish-url").trim();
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
      var dom = bwVal("bw-exposure-input").trim();
      if (!dom) { setMsg("bw-exposure-msg", "Enter a domain name, for example example.com.", true); return; }
      setMsg("bw-exposure-msg", "Running passive domain exposure check for " + dom + "…");
      api("/business/exposure/check", "POST", { domain: dom }).then(function (d) {
        setMsg("bw-exposure-msg", "Exposure check complete — SolWhale Score " + d.score + "/100 (" + d.grade + ").");
        if (d.ai_mcp_exposure && d.domain) { state.aimcp = state.aimcp || {}; state.aimcp[String(d.domain).toLowerCase()] = d.ai_mcp_exposure; }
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
            "</div>" + aimcpSectionHtml(d.ai_mcp_exposure) + "</div>";
        }
      }).catch(function (err) { setMsg("bw-exposure-msg", err.message, true); });
    });

    // Tool #9: DDoS Resilience & Origin Exposure
    var ddosForm = document.getElementById("bw-ddos-form");
    if (ddosForm) ddosForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var dom = bwVal("bw-ddos-input").trim();
      if (!dom) { setMsg("bw-ddos-msg", "Enter a domain name, for example example.com.", true); return; }
      setMsg("bw-ddos-msg", "Running passive DNS, edge, and RPKI resilience check...", false);
      api("/business/ddos/check", "POST", { domain: dom }).then(function (d) {
        setMsg("bw-ddos-msg", "", false);
        state.ddos = d;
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


  /* ---------- Executive Board Brief (Print / PDF) ---------- */
  var BB_DISCLAIMER = "Metadata & mention counts only \u2014 SolWhale Labs never downloads, views, or stores leaked files, credentials, or personal data. Tracker entries are unconfirmed third-party claims (false positives and recycled listings occur) and are not confirmation of a compromise. Informational early-warning signal only, provided as is without warranty; does not replace your incident response or 24h/72h regulatory notification assessment.";
  var brief = { scope: "all", leakRequested: false, lastFocus: null, text: "" };

  function bbGrade(score) {
    if (score == null || isNaN(score)) return "\u2014";
    if (score >= 90) return "A";
    if (score >= 80) return "B";
    if (score >= 70) return "C";
    if (score >= 55) return "D";
    return "F";
  }
  function bbGradeClass(g) { return "bb-grade bb-grade-" + (/^[A-F]$/.test(g) ? g : "na"); }
  function bbUtcNow() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate()) + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + " UTC";
  }
  function bbUtcSec(sec) {
    if (!sec) return "\u2014";
    var d = new Date(Number(sec) * 1000);
    if (isNaN(d.getTime())) return "\u2014";
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate()) + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + " UTC";
  }
  function bbDays(sec) {
    if (!sec) return null;
    return Math.floor((Number(sec) * 1000 - Date.now()) / 86400000);
  }
  function bbPrimary() {
    var ov = state.overview;
    return ((ov && ov.domains) || []).filter(function (d) { return d.kind === "primary"; });
  }
  function bbPill(cls, text) { return '<span class="bb-pill bb-pill-' + cls + '">' + esc(text) + "</span>"; }

  function bbPostureRows(d) {
    var L = d.latest || {};
    var dns = L.dns || {};
    var h = L.headers || {};
    var tls = L.tls || {};
    var ct = L.ct || {};
    var rows = [];
    function add(area, ok, observed, action) { rows.push({ area: area, ok: ok, observed: observed, action: ok ? "" : action }); }
    if (!d.latest) return rows;
    var pol = dns.dmarcPolicy || "missing";
    add("Email authentication (DMARC)", pol === "reject" || pol === "quarantine", "DMARC p=" + pol + (dns.spf ? " \u00b7 SPF observed" : " \u00b7 SPF not observed"), "Move DMARC toward an enforced policy (p=quarantine, then p=reject) and confirm SPF covers every sender.");
    add("Transport security (HTTPS / HSTS)", !!(tls.https && h.hsts), (tls.https ? "HTTPS active" : "HTTPS not observed") + " \u00b7 " + (h.hsts ? "HSTS present" : "HSTS missing"), "Serve HTTPS on every hostname and add a Strict-Transport-Security header.");
    var hdrs = [["csp", "CSP"], ["xfo", "X-Frame-Options"], ["xcto", "X-Content-Type-Options"], ["referrerPolicy", "Referrer-Policy"]];
    var present = hdrs.filter(function (x) { return !!h[x[0]]; }).map(function (x) { return x[1]; });
    add("HTTP security headers", present.length >= 3, present.length + " of 4 core headers observed" + (present.length ? " (" + present.join(", ") + ")" : ""), "Add the missing browser security headers (CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy).");
    var caa = Array.isArray(dns.caa) ? dns.caa.length > 0 : !!dns.caa;
    add("DNS hygiene (CAA / DNSSEC)", !!(caa && dns.dnssec), (caa ? "CAA set" : "No CAA") + " \u00b7 " + (dns.dnssec ? "DNSSEC active" : "No DNSSEC"), "Publish CAA records limiting certificate issuance and enable DNSSEC.");
    var td = bbDays(tls.tlsExpiryTs || d.latest_tls_expiry);
    if (td != null) add("TLS certificate validity", td > 30, td + " days remaining" + (tls.issuer ? " \u00b7 " + tls.issuer : ""), "Renew the TLS certificate before expiry.");
    var dd = bbDays((L.rdap && L.rdap.domainExpiryTs) || d.latest_domain_expiry);
    if (dd != null) add("Domain registration validity", dd > 30, dd + " days remaining" + (L.rdap && L.rdap.registrar ? " \u00b7 " + L.rdap.registrar : ""), "Renew the domain registration and enable registrar auto-renew.");
    if (ct && ct.subdomainCount != null) rows.push({ area: "Certificate Transparency hostnames", ok: true, observed: ct.subdomainCount + " hostname" + (Number(ct.subdomainCount) === 1 ? "" : "s") + " observed in CT logs", action: "" });
    return rows;
  }

  function bbLeakFor(scopeDomains) {
    var d = leak.data;
    if (!d) return null;
    var names = {};
    scopeDomains.forEach(function (x) { names[x.domain] = true; });
    var mentions = (d.mentions || []).filter(function (m) { return names[m.domain]; });
    var open = mentions.filter(function (m) { return m.status === "open"; });
    var dismissed = mentions.filter(function (m) { return m.status === "dismissed"; });
    var feeds = [];
    if (d.check && d.check.feeds && names[d.check.domain]) feeds = d.check.feeds;
    else if (d.feeds && d.feeds.length) {
      var seen = {};
      d.feeds.forEach(function (f) {
        if (f.domain && !names[f.domain]) return;
        var k = f.source || f.label;
        if (!seen[k]) { seen[k] = true; feeds.push(f); }
      });
    }
    var checked = (d.checks || []).filter(function (c) { return names[c.domain]; });
    return { open: open, dismissed: dismissed, feeds: feeds, checked: checked.length, cadence: d.cadence };
  }

  function bbTalkingPoints(ctx) {
    var pts = [];
    if (ctx.empty) {
      return ["No monitored domains are configured yet, so this brief shows the board-ready structure only.", "Add a primary domain in Domain Monitor to populate the SolWhale Score, posture observations, and leak mention status automatically."];
    }
    var s = ctx.score;
    var g = ctx.grade;
    var scopeTxt = ctx.scopeAll ? (ctx.domains.length + " monitored primary domain" + (ctx.domains.length === 1 ? "" : "s")) : ctx.domains[0].domain;
    if (s == null) pts.push(scopeTxt + (ctx.scopeAll && ctx.domains.length > 1 ? " have" : " has") + " no completed passive check yet; run a re-scan in Domain Monitor before the board meeting.");
    else if (s >= 90) pts.push(scopeTxt + (ctx.scopeAll && ctx.domains.length > 1 ? " hold" : " holds") + " a strong external posture: SolWhale Score " + s + "/100 (Grade " + g + "). Maintain current controls and keep monitoring cadence.");
    else if (s >= 80) pts.push(scopeTxt + (ctx.scopeAll && ctx.domains.length > 1 ? " are" : " is") + " in good shape with limited gaps: SolWhale Score " + s + "/100 (Grade " + g + "). Closing the recommended actions above would lift the score further.");
    else if (s >= 70) pts.push(scopeTxt + (ctx.scopeAll && ctx.domains.length > 1 ? " need" : " needs") + " attention: SolWhale Score " + s + "/100 (Grade " + g + "). Prioritize the recommended actions above within the next 30 days.");
    else pts.push(scopeTxt + (ctx.scopeAll && ctx.domains.length > 1 ? " show" : " shows") + " material external gaps: SolWhale Score " + s + "/100 (Grade " + g + "). Assign owners and dates for the recommended actions above this week.");
    if (ctx.gaps.length) pts.push("Top priority: " + ctx.gaps[0].area + " \u2014 " + ctx.gaps[0].action);
    else if (s != null) pts.push("No open external posture gaps were observed in the latest passive checks; one observed strength is " + (ctx.strengths[0] ? ctx.strengths[0].area.toLowerCase() : "consistent monitoring") + ".");
    if (ctx.gaps.length > 1) pts.push((ctx.gaps.length - 1) + " further recommended action" + (ctx.gaps.length - 1 === 1 ? "" : "s") + " listed above, ordered by observation area.");
    var lk = ctx.leak;
    if (!lk) pts.push("Early Leak & Breach Mention status is loading or unavailable; open Tool 10 to refresh.");
    else if (lk.open.length) {
      pts.push(lk.open.length + " open unconfirmed third-party mention" + (lk.open.length === 1 ? "" : "s") + " awaiting triage in the Business Workspace. These are not confirmation of a compromise.");
      pts.push("Readiness note: if triage confirms a personal-data breach, GDPR Article 33 sets a 72-hour supervisory-authority notification window from awareness; NIS2 essential or important entities should check the 24-hour early warning and 72-hour incident notification duties.");
    } else pts.push(lk.checked ? "No open unconfirmed third-party leak or breach mentions for this scope." : "No leak mention checks have run yet for this scope; run a check in Tool 10.");
    if (ctx.alerts) pts.push(ctx.alerts + " recent drift or expiry alert" + (ctx.alerts === 1 ? "" : "s") + " recorded in the workspace.");
    return pts;
  }


  // AI & MCP Endpoint Exposure (passive discovery paths + passive DNS), shared by Tool 7 and the Board Brief
  var AIMCP_STATUS = {
    open_mcp: { label: "Open MCP Surface", tone: "open" },
    auth_protected: { label: "Auth-Gated", tone: "auth" },
    documented_only: { label: "Documented Only", tone: "doc" },
    none_detected: { label: "None Detected", tone: "none" }
  };
  function aimcpPill(cls, code, path) {
    var label, tone;
    if (cls === "open") { label = "Open (" + (code || 200) + ")"; tone = "open"; }
    else if (cls === "auth_gated") { label = "Auth-Gated (" + (code || "401/403") + ")"; tone = "auth"; }
    else if (cls === "documented") { label = path === "/llms.txt" ? "Documented (/llms.txt)" : "Documented"; tone = "doc"; }
    else if (cls === "unreachable") { label = "Unreachable"; tone = "na"; }
    else { label = "Not Exposed"; tone = "none"; }
    return '<span class="aimcp-pill aimcp-' + tone + '">' + esc(label) + "</span>";
  }
  function aimcpSectionHtml(x) {
    if (!x || !x.status) return "";
    var st = AIMCP_STATUS[x.status] || AIMCP_STATUS.none_detected;
    var rows = (x.endpoints || []).map(function (e) {
      return '<li class="aimcp-row"><code class="aimcp-path">' + esc(e.path) + "</code>" + aimcpPill(e.classification, e.http_status, e.path) +
        '<span class="aimcp-note">' + esc(e.note || "") + "</span></li>";
    }).join("");
    var m = x.mcp_subdomain;
    if (m) {
      var dns = m.dns_status === "resolved" ? "DNS resolved" : m.dns_status === "NXDOMAIN" ? "NXDOMAIN" : m.dns_status === "unavailable" ? "DNS unavailable" : "No DNS records";
      rows += '<li class="aimcp-row"><code class="aimcp-path">' + esc(m.host) + "</code>" + aimcpPill(m.classification, m.http_status, "") +
        '<span class="aimcp-note">' + esc(dns + (m.http_status != null ? " \u00b7 HTTPS " + m.http_status : "") + ". " + (m.note || "")) + "</span></li>";
    }
    var rem = (x.remediation || []).map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("");
    return '<section class="aimcp-card" aria-label="AI and MCP Endpoint Exposure">' +
      '<div class="aimcp-head"><h3>AI &amp; MCP Endpoint Exposure</h3><span class="aimcp-pill aimcp-status aimcp-' + st.tone + '">' + esc(st.label) + "</span></div>" +
      '<p class="aimcp-summary">' + esc(x.summary || "") + "</p>" +
      '<ul class="aimcp-list">' + rows + "</ul>" +
      (rem ? '<details class="aimcp-rem"><summary>Remediation guidance</summary><ul>' + rem + "</ul></details>" : "") +
      '<p class="aimcp-method">Passive check: standard HTTPS discovery paths and passive DNS for mcp.&lt;domain&gt;. No sign-in attempts.</p>' +
      "</section>";
  }
  function aimcpBriefHtml(domains, scopeAll) {
    var store = state.aimcp || {};
    var items = domains.map(function (d) { return { domain: d.domain, x: store[d.domain] || null }; });
    var any = items.some(function (i) { return i.x; });
    if (!any) return '<p class="bb-muted">AI &amp; MCP Endpoint Exposure appears here after Tool 7 (Passive Exposure Check) runs for this scope in this session.</p>';
    return items.map(function (i) {
      var prefix = (scopeAll && domains.length > 1) ? "<strong>" + esc(i.domain) + ":</strong> " : "";
      if (!i.x) return '<p class="bb-aimcp-line">' + prefix + '<span class="bb-muted">Not checked in this session (run Tool 7).</span></p>';
      var st = AIMCP_STATUS[i.x.status] || AIMCP_STATUS.none_detected;
      var eps = (i.x.endpoints || []);
      var sub = i.x.mcp_subdomain;
      var openN = eps.filter(function (e) { return e.classification === "open"; }).length + (sub && sub.classification === "open" ? 1 : 0);
      var authN = eps.filter(function (e) { return e.classification === "auth_gated"; }).length + (sub && sub.classification === "auth_gated" ? 1 : 0);
      var docN = eps.filter(function (e) { return e.classification === "documented"; }).length + (sub && sub.classification === "documented" ? 1 : 0);
      return '<p class="bb-aimcp-line">' + prefix + '<span class="aimcp-pill aimcp-' + st.tone + '">' + esc(st.label) + "</span> " + esc(i.x.summary || "") +
        ' <span class="bb-muted">Open ' + openN + " \u00b7 Auth-gated " + authN + " \u00b7 Documented " + docN + " of " + (eps.length + (sub ? 1 : 0)) + " checked.</span></p>";
    }).join("");
  }

  function bbBuild() {
    var ov = state.overview || {};
    var primary = bbPrimary();
    var empty = primary.length === 0;
    var scopeAll = brief.scope === "all" || empty;
    var domains = scopeAll ? primary : primary.filter(function (d) { return d.domain === brief.scope; });
    if (!domains.length && !empty) { brief.scope = "all"; scopeAll = true; domains = primary; }
    var scored = domains.filter(function (d) { return d.latest_score != null; });
    var score = scored.length ? Math.round(scored.reduce(function (a, b) { return a + Number(b.latest_score); }, 0) / scored.length) : null;
    var grade = score == null ? "\u2014" : bbGrade(score);
    var tier = ov.business_tier === "enterprise" ? "Business Enterprise" : "Business Team";
    var stamp = bbUtcNow();

    var gaps = [], strengths = [], postureHtml = "", breakdownHtml = "", textLines = [];
    domains.forEach(function (d) {
      var rows = bbPostureRows(d);
      rows.forEach(function (r) { if (r.action) gaps.push({ domain: d.domain, area: r.area, action: r.action }); else if (r.ok) strengths.push(r); });
      postureHtml += '<div class="bb-domain-block">' + (scopeAll && domains.length > 1 ? '<h4 class="bb-domain-name">' + esc(d.domain) + ' <span class="bb-domain-score">' + esc(d.latest_grade || "\u2014") + " \u00b7 " + esc(d.latest_score != null ? d.latest_score : "\u2014") + "</span></h4>" : "");
      if (!rows.length) postureHtml += '<p class="bb-muted">No completed passive check yet for this domain.</p>';
      else postureHtml += '<table class="bb-table"><thead><tr><th>Area</th><th>Observed</th><th>Status</th></tr></thead><tbody>' + rows.map(function (r) {
        return '<tr><td data-label="Area"><strong>' + esc(r.area) + '</strong></td><td data-label="Observed">' + esc(r.observed) + '</td><td data-label="Status">' + bbPill(r.ok ? "ok" : "warn", r.ok ? "In place" : "Action") + "</td></tr>";
      }).join("") + "</tbody></table>";
      postureHtml += "</div>";
      var bd = d.latest && d.latest.breakdown;
      if (bd && bd.length && (!scopeAll || domains.length === 1)) {
        breakdownHtml = '<div class="bb-bars">' + bd.map(function (b) {
          var pct = b.max ? Math.max(0, Math.min(100, Math.round(Number(b.points) / Number(b.max) * 100))) : 0;
          return '<div class="bb-bar-row"><span class="bb-bar-label">' + esc(b.area) + '</span><span class="bb-bar-track"><span class="bb-bar-fill bb-w-' + (Math.round(pct / 5) * 5) + '"></span></span><span class="bb-bar-val">' + esc(b.points) + "/" + esc(b.max) + "</span></div>";
        }).join("") + "</div>";
      }
    });
    if (scopeAll && domains.length > 1) {
      breakdownHtml = '<table class="bb-table"><thead><tr><th>Domain</th><th>SolWhale Score</th><th>Last Checked</th></tr></thead><tbody>' + domains.map(function (d) {
        return '<tr><td data-label="Domain"><strong>' + esc(d.domain) + '</strong></td><td data-label="SolWhale Score"><span class="' + bbGradeClass(d.latest_grade) + '">' + esc(d.latest_grade || "\u2014") + "</span> " + esc(d.latest_score != null ? d.latest_score : "\u2014") + '</td><td data-label="Last Checked">' + esc(bbUtcSec(d.last_checked_at)) + "</td></tr>";
      }).join("") + "</tbody></table>";
    }

    // Recommended actions (dedupe by area+action)
    var seenA = {}, actions = [];
    gaps.forEach(function (g) { var k = g.area + "|" + g.action; if (!seenA[k]) { seenA[k] = true; actions.push(g); } });

    // DDoS
    var ddosHtml;
    var dd = state.ddos;
    var ddMatch = dd && (scopeAll || dd.domain === brief.scope);
    if (ddMatch) {
      var edge = dd.edge || {}, oe = dd.origin_exposure || {}, rpki = dd.rpki || {};
      ddosHtml = '<div class="bb-kv-grid">' +
        '<div class="bb-kv"><span>Resilience Score</span><strong>' + esc(dd.score) + "/100 \u00b7 " + esc(dd.grade) + "</strong></div>" +
        '<div class="bb-kv"><span>Edge / CDN</span><strong>' + esc(edge.cdn_provider || "Direct (No CDN)") + "</strong></div>" +
        '<div class="bb-kv"><span>Origin Exposure</span><strong>' + esc(Number(oe.candidate_count || 0)) + " candidate" + (Number(oe.candidate_count || 0) === 1 ? "" : "s") + "</strong></div>" +
        '<div class="bb-kv"><span>RPKI</span><strong>' + esc(rpki.label || rpki.status || "Unavailable") + "</strong></div></div>" +
        '<p class="bb-muted">Domain checked: ' + esc(dd.domain) + " (this session)</p>";
    } else {
      ddosHtml = '<p class="bb-muted">DDoS Resilience &amp; Origin Exposure (Tool 9) has not been run for this scope in this session. Run it to include edge, CDN, and origin exposure posture here.</p>';
    }

    // Leak
    var lk = empty ? null : bbLeakFor(domains);
    var leakHtml = "";
    if (empty) leakHtml = '<p class="bb-muted">Leak mention status appears here once a primary domain is monitored.</p>';
    else if (!lk) leakHtml = '<p class="bb-muted">Loading Early Leak &amp; Breach Mention status\u2026</p>';
    else {
      var okF = lk.feeds.filter(function (f) { return f.status === "ok"; }).length;
      var feedTxt = lk.feeds.length ? (okF + " of " + lk.feeds.length + " feeds checked" + (okF < lk.feeds.length ? " \u00b7 " + (lk.feeds.length - okF) + " unavailable" : "")) : (lk.checked ? "Feed status recorded per domain in Tool 10" : "No checks yet");
      leakHtml = '<div class="bb-kv-grid">' +
        '<div class="bb-kv"><span>Open Mentions</span><strong>' + lk.open.length + "</strong></div>" +
        '<div class="bb-kv"><span>Dismissed</span><strong>' + lk.dismissed.length + "</strong></div>" +
        '<div class="bb-kv"><span>Feed Health</span><strong>' + esc(feedTxt) + "</strong></div>" +
        '<div class="bb-kv"><span>Cadence</span><strong>' + esc(lk.cadence === "hourly" ? "Hourly" : "Daily") + "</strong></div></div>";
      if (lk.open.length) {
        leakHtml += '<ul class="bb-mentions">' + lk.open.slice(0, 4).map(function (m) {
          return '<li><span class="bb-attr">' + esc(m.attribution || ("Unconfirmed third-party mention \u2014 Source: " + (m.source_label || m.source))) + "</span><span>" + esc(m.title) + "</span></li>";
        }).join("") + "</ul>" + (lk.open.length > 4 ? '<p class="bb-muted">+' + (lk.open.length - 4) + " more open mentions in Tool 10.</p>" : "");
      } else leakHtml += '<p class="bb-muted">' + (lk.checked ? "No open unconfirmed third-party mentions for this scope." : "No checks yet for this scope.") + "</p>";
      leakHtml += '<p class="bb-disclaimer">' + esc(BB_DISCLAIMER) + "</p>";
    }

    var alerts = (ov.alerts || []).length;
    var points = bbTalkingPoints({ empty: empty, score: score, grade: grade, scopeAll: scopeAll, domains: domains, gaps: actions, strengths: strengths, leak: lk, alerts: alerts });
    var scopeLabel = empty ? "No domains configured" : (scopeAll ? "All Monitored Domains (" + domains.length + ")" : domains[0].domain);

    var html = '<article class="bb-doc' + (empty ? " is-empty" : "") + '">' +
      '<header class="bb-doc-head">' +
        '<div class="bb-brand"><img class="bb-logo bb-logo-dark" src="/assets/brand/lockup-horizontal-dark-transparent.svg?v=20261228osa" width="934" height="204" alt="SolWhale Labs"><img class="bb-logo bb-logo-light" src="/assets/brand/lockup-horizontal-light-transparent.svg?v=20261228osa" width="934" height="204" alt="SolWhale Labs"></div>' +
        '<div class="bb-doc-meta"><span class="bb-doc-kind">Executive Board Brief</span><span>' + esc(stamp) + "</span><span>" + esc(tier) + "</span></div>" +
      "</header>" +
      '<div class="bb-doc-title"><div><h2>External Security Posture \u2014 ' + esc(scopeLabel) + '</h2><p class="bb-muted">Passive, externally observable checks \u00b7 Prepared for board and leadership review</p></div>' +
        '<div class="bb-score-box"><span class="' + bbGradeClass(grade) + ' bb-grade-lg">' + esc(grade) + '</span><span class="bb-score-num">' + (score == null ? "\u2014" : esc(score) + "<small>/100</small>") + '</span><span class="bb-score-cap">' + (scopeAll && domains.length > 1 ? "Average SolWhale Score" : "SolWhale Score") + "</span></div></div>";

    if (empty) {
      html += '<div class="bb-onboard"><strong>Add your first primary domain to generate a live Board Brief.</strong> Go to <em>1. Domain Monitor</em>, enter your domain, and select <em>Add &amp; Scan Domain</em>. The outline below shows the structure your brief will follow.</div>';
      html += '<div class="bb-grid-2"><section class="bb-sec"><h3>SolWhale Score Breakdown</h3><div class="bb-bars">' +
        [["Email Authentication", 30], ["Transport & TLS", 25], ["HTTP Security Headers", 25], ["DNS & CAA Hygiene", 20]].map(function (b) {
          return '<div class="bb-bar-row"><span class="bb-bar-label">' + b[0] + '</span><span class="bb-bar-track"><span class="bb-bar-fill bb-w-0"></span></span><span class="bb-bar-val">\u2014/' + b[1] + "</span></div>";
        }).join("") + '</div></section><section class="bb-sec"><h3>Early Leak &amp; Breach Mention Status</h3>' + leakHtml + "</section></div>";
    } else {
      html += '<div class="bb-grid-2"><section class="bb-sec"><h3>' + (scopeAll && domains.length > 1 ? "Domain Scores" : "SolWhale Score Breakdown") + "</h3>" + (breakdownHtml || '<p class="bb-muted">Breakdown appears after the first completed passive check.</p>') + "</section>" +
        '<section class="bb-sec"><h3>DDoS Resilience &amp; Origin Exposure</h3>' + ddosHtml + "</section></div>";
      html += '<section class="bb-sec"><h3>External Posture \u2014 Controls in Place &amp; Observations</h3>' + postureHtml + "</section>";
      html += '<section class="bb-sec bb-aimcp"><h3>AI &amp; MCP Endpoint Exposure</h3>' + aimcpBriefHtml(domains, scopeAll) + "</section>";
      html += '<div class="bb-grid-2"><section class="bb-sec"><h3>Recommended Actions</h3>' + (actions.length ? '<ol class="bb-list">' + actions.slice(0, 5).map(function (a) { return "<li>" + (scopeAll && domains.length > 1 ? "<strong>" + esc(a.domain) + ":</strong> " : "") + esc(a.action) + "</li>"; }).join("") + "</ol>" : '<p class="bb-muted">No recommended actions from the latest passive checks.</p>') + "</section>" +
        '<section class="bb-sec"><h3>Early Leak &amp; Breach Mention Status</h3>' + leakHtml + "</section></div>";
    }
    html += '<section class="bb-sec bb-talk"><h3>Executive Talking Points</h3><ul class="bb-list">' + points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul></section>";
    html += '<footer class="bb-doc-foot"><span>Informational summary of passive external observations; not legal advice.</span><span>&copy; 2026 SolWhale Labs.</span></footer></article>';

    // Plain-text summary
    var t = [];
    t.push("SolWhale Labs \u2014 Executive Board Brief");
    t.push("Scope: " + scopeLabel + " \u00b7 " + tier + " \u00b7 " + stamp);
    t.push((scopeAll && domains.length > 1 ? "Average SolWhale Score: " : "SolWhale Score: ") + (score == null ? "\u2014" : score + "/100 (Grade " + grade + ")"));
    if (domains.length > 1) domains.forEach(function (d) { t.push("  - " + d.domain + ": " + (d.latest_score != null ? d.latest_score : "\u2014") + " (" + (d.latest_grade || "\u2014") + ")"); });
    if (actions.length) { t.push("Recommended actions:"); actions.slice(0, 5).forEach(function (a, i) { t.push("  " + (i + 1) + ". " + (scopeAll && domains.length > 1 ? a.domain + ": " : "") + a.action); }); }
    if (ddMatch) t.push("DDoS resilience: " + dd.score + "/100 (" + dd.grade + ") for " + dd.domain);
    domains.forEach(function (d) { var ax = (state.aimcp || {})[d.domain]; if (ax) t.push("AI & MCP Endpoint Exposure (" + d.domain + "): " + ax.summary); });
    if (lk) {
      t.push("Early Leak & Breach Mentions: " + lk.open.length + " open, " + lk.dismissed.length + " dismissed");
      lk.open.slice(0, 4).forEach(function (m) { t.push("  - " + (m.attribution || "Unconfirmed third-party mention") + " \u2014 " + m.title); });
      t.push(BB_DISCLAIMER);
    }
    t.push("Executive talking points:");
    points.forEach(function (p) { t.push("  \u2022 " + p); });
    t.push("\u00a9 2026 SolWhale Labs.");
    brief.text = t.join("\n");
    return html;
  }

  function bbRender() {
    var body = document.getElementById("bb-body");
    if (body) body.innerHTML = bbBuild();
    var sel = document.getElementById("bb-scope");
    if (sel) {
      var primary = bbPrimary();
      sel.innerHTML = '<option value="all">All Monitored Domains</option>' + primary.map(function (d) { return '<option value="' + esc(d.domain) + '">' + esc(d.domain) + "</option>"; }).join("");
      sel.value = brief.scope;
      if (sel.value !== brief.scope) { brief.scope = "all"; sel.value = "all"; }
      sel.disabled = primary.length === 0;
    }
  }

  function bbOpen() {
    var modal = document.getElementById("bb-modal");
    if (!modal) return;
    brief.lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add("bb-modal-open");
    bbRender();
    if (!leak.data && !brief.leakRequested && bbPrimary().length) {
      brief.leakRequested = true;
      api("/business/leak-monitor", "GET").then(function (d) { applyLeakState(d); bbRender(); }).catch(function () { brief.leakRequested = false; });
    }
    var c = document.getElementById("bb-close");
    if (c) c.focus();
  }
  function bbClose() {
    var modal = document.getElementById("bb-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("bb-modal-open", "bb-print-brief");
    if (brief.lastFocus && brief.lastFocus.focus) brief.lastFocus.focus();
  }
  function bbCopy(btn) {
    var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy Executive Summary"; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(brief.text).then(done).catch(function () {});
  }
  function wireBoardBrief() {
    var openBtn = document.getElementById("bb-open");
    if (!openBtn) return;
    openBtn.addEventListener("click", bbOpen);
    var closeBtn = document.getElementById("bb-close");
    if (closeBtn) closeBtn.addEventListener("click", bbClose);
    var modal = document.getElementById("bb-modal");
    if (modal) modal.addEventListener("click", function (e) { if (e.target === modal) bbClose(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") bbClose(); });
    var sel = document.getElementById("bb-scope");
    if (sel) sel.addEventListener("change", function () { brief.scope = sel.value || "all"; bbRender(); });
    var pr = document.getElementById("bb-print");
    if (pr) pr.addEventListener("click", function () { document.body.classList.add("bb-print-brief"); window.print(); });
    var cp = document.getElementById("bb-copy");
    if (cp) cp.addEventListener("click", function () { bbCopy(cp); });
    window.addEventListener("beforeprint", function () {
      var m = document.getElementById("bb-modal");
      if (m && !m.hidden) { bbRender(); document.body.classList.add("bb-print-brief"); }
    });
    window.addEventListener("afterprint", function () { document.body.classList.remove("bb-print-brief"); });
  }


  /* ---------- Tool 11: NIS2 / GDPR / SEC Incident Clock & Breach Response Kit ---------- */
  var ic = { timer: null };

  function icPad(n) { return (n < 10 ? "0" : "") + n; }
  function icFmtUtc(ms) {
    if (ms == null || isNaN(ms)) return "\u2014";
    var d = new Date(ms);
    return d.getUTCFullYear() + "-" + icPad(d.getUTCMonth() + 1) + "-" + icPad(d.getUTCDate()) + " " + icPad(d.getUTCHours()) + ":" + icPad(d.getUTCMinutes()) + " UTC";
  }
  function icInputValue(ms, utc) {
    var d = new Date(ms);
    if (utc) return d.getUTCFullYear() + "-" + icPad(d.getUTCMonth() + 1) + "-" + icPad(d.getUTCDate()) + "T" + icPad(d.getUTCHours()) + ":" + icPad(d.getUTCMinutes());
    return d.getFullYear() + "-" + icPad(d.getMonth() + 1) + "-" + icPad(d.getDate()) + "T" + icPad(d.getHours()) + ":" + icPad(d.getMinutes());
  }
  function icParse(val, utc) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(val || "");
    if (!m) return null;
    var p = m.slice(1).map(Number);
    return utc ? Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4]) : new Date(p[0], p[1] - 1, p[2], p[3], p[4]).getTime();
  }
  function icAddMonths(ms, n) {
    var d = new Date(ms);
    var day = d.getUTCDate();
    var t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, d.getUTCHours(), d.getUTCMinutes()));
    var last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    t.setUTCDate(Math.min(day, last));
    return t.getTime();
  }
  // SEC: 4 business days after the determination date; Saturdays and Sundays are skipped.
  // The filing is due by the end of the 4th business day (23:59 UTC).
  function icSecDeadline(ms) {
    var d = new Date(ms);
    var cur = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    var added = 0;
    while (added < 4) {
      cur += 86400000;
      var wd = new Date(cur).getUTCDay();
      if (wd !== 0 && wd !== 6) added++;
    }
    return cur + 23 * 3600000 + 59 * 60000;
  }
  function icCountdown(deadline, now) {
    var diff = deadline - now;
    var past = diff < 0;
    diff = Math.abs(diff);
    var days = Math.floor(diff / 86400000);
    var hrs = Math.floor((diff % 86400000) / 3600000);
    var mins = Math.floor((diff % 3600000) / 60000);
    var txt = (days ? days + "d " : "") + hrs + "h " + mins + "m";
    return { past: past, text: past ? "Passed " + txt + " ago" : txt + " remaining", soon: !past && deadline - now < 12 * 3600000 };
  }
  function icChecked(id) { var e = document.getElementById(id); return !!(e && e.checked); }

  function icCompute() {
    var tzUtc = (document.getElementById("ic-tz") || {}).value !== "local";
    var aware = icParse((document.getElementById("ic-aware") || {}).value, tzUtc);
    var matRaw = (document.getElementById("ic-material") || {}).value;
    var material = matRaw ? icParse(matRaw, tzUtc) : aware;
    var items = [];
    if (aware != null) {
      if (icChecked("ic-nis2")) {
        items.push({ regime: "NIS2", label: "Early Warning", deadline: aware + 24 * 3600000, rule: "24 hours after awareness" });
        items.push({ regime: "NIS2", label: "Incident Notification", deadline: aware + 72 * 3600000, rule: "72 hours after awareness" });
        items.push({ regime: "NIS2", label: "Final Report", deadline: icAddMonths(aware, 1), rule: "1 month after the incident notification" });
      }
      if (icChecked("ic-gdpr")) items.push({ regime: "EU/UK GDPR", label: "Supervisory Authority Notification", deadline: aware + 72 * 3600000, rule: "72 hours after becoming aware" });
      if (icChecked("ic-sec") && material != null) items.push({ regime: "SEC Form 8-K", label: "Item 1.05 Disclosure", deadline: icSecDeadline(material), rule: "4 business days from materiality determination (weekends skipped; end of day UTC)" + (matRaw ? "" : "; using awareness time") });
    }
    return { aware: aware, material: material, items: items };
  }

  function icRenderClocks() {
    var box = document.getElementById("ic-clocks");
    if (!box) return;
    var c = icCompute();
    var now = Date.now();
    if (c.aware == null) { box.innerHTML = '<p class="bw-sub">Enter the incident awareness timestamp to calculate deadlines.</p>'; icRenderTemplates(c); return; }
    if (!c.items.length) { box.innerHTML = '<p class="bw-sub">Select at least one regime to calculate deadlines.</p>'; icRenderTemplates(c); return; }
    box.innerHTML = '<p class="bw-sub ic-aware-line">Awareness: <strong>' + esc(icFmtUtc(c.aware)) + "</strong> &middot; Now: " + esc(icFmtUtc(now)) + "</p>" +
      c.items.map(function (it) {
        var cd = icCountdown(it.deadline, now);
        var cls = cd.past ? "ic-clock-past" : (cd.soon ? "ic-clock-soon" : "");
        return '<div class="ic-clock ' + cls + '"><div class="ic-clock-top"><span class="bw-pill bw-nowrap bw-pill-neutral">' + esc(it.regime) + '</span><span class="ic-clock-state">' + esc(cd.past ? "Deadline passed" : (cd.soon ? "Due soon" : "Upcoming")) + "</span></div>" +
          '<h4>' + esc(it.label) + '</h4><div class="ic-clock-deadline">' + esc(icFmtUtc(it.deadline)) + '</div><div class="ic-clock-count">' + esc(cd.text) + '</div><p class="ic-clock-rule">' + esc(it.rule) + "</p></div>";
      }).join("");
    icRenderTemplates(c);
  }

  var IC_STEPS = [
    "Record the awareness timestamp and open an incident log with named owners.",
    "Contain affected systems: isolate hosts, revoke exposed sessions and rotate credentials.",
    "Preserve logs and evidence before remediation changes them.",
    "Assess whether personal data is affected and which individuals or customers may be impacted.",
    "Confirm which regimes apply (NIS2 entity status, GDPR controller/processor role, SEC reporting obligations) with qualified counsel.",
    "Prepare the NIS2 early warning and GDPR supervisory-authority notification drafts if applicable.",
    "Prepare customer or data-subject communications where required.",
    "Submit the NIS2 incident notification and track the 1-month final report.",
    "Hold a post-incident review and record lessons learned and remediation owners."
  ];
  function icRenderChecklist() {
    var box = document.getElementById("ic-checklist");
    if (!box) return;
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem("swl_incident_checklist") || "{}") || {}; } catch (_) {}
    box.innerHTML = IC_STEPS.map(function (s, i) {
      return '<label class="bw-check-label ic-step"><input type="checkbox" data-ic-step="' + i + '"' + (saved[i] ? " checked" : "") + "><span>" + esc(s) + "</span></label>";
    }).join("");
    box.querySelectorAll("[data-ic-step]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var st = {};
        box.querySelectorAll("[data-ic-step]").forEach(function (x) { if (x.checked) st[x.getAttribute("data-ic-step")] = true; });
        try { localStorage.setItem("swl_incident_checklist", JSON.stringify(st)); } catch (_) {}
        icProgress();
      });
    });
    icProgress();
  }
  function icProgress() {
    var box = document.getElementById("ic-checklist");
    var p = document.getElementById("ic-check-progress");
    if (!box || !p) return;
    var all = box.querySelectorAll("[data-ic-step]").length;
    var done = box.querySelectorAll("[data-ic-step]:checked").length;
    p.textContent = done + " of " + all + " containment steps completed.";
  }

  function icRenderTemplates(c) {
    var b = document.getElementById("ic-tpl-board");
    if (!b) return;
    var lines = c.items.map(function (it) { return "- " + it.regime + " " + it.label + ": " + icFmtUtc(it.deadline); });
    if (!lines.length) lines = ["- [Add applicable regulatory deadlines]"];
    var aware = c.aware == null ? "[awareness time UTC]" : icFmtUtc(c.aware);
    b.textContent = [
      "BOARD BRIEFING \u2014 SECURITY INCIDENT",
      "",
      "Incident awareness: " + aware,
      "Incident reference: [INC-YYYY-NNN]",
      "Status: [Contained / Investigating / Monitoring]",
      "",
      "1. What happened: [plain-English summary of the incident and affected services]",
      "2. Impact: [systems, data categories, customers or partners affected; state if still being assessed]",
      "3. Containment actions taken: [actions and times in UTC]",
      "4. Regulatory deadlines:",
    ].concat(lines).concat([
      "5. External communications: [regulator, customer, insurer, or law-enforcement notifications planned]",
      "6. Decisions requested from the board: [resources, approvals, communications sign-off]",
      "7. Next update: [date/time UTC]",
      "",
      "Informational draft only; not legal advice. Consult qualified counsel before regulatory filings."
    ]).join("\n");
    var icTplReg = bwEl("ic-tpl-reg"); if (icTplReg) icTplReg.textContent = [
      "REGULATOR NOTIFICATION \u2014 DRAFT",
      "",
      "To: [Supervisory authority / national CSIRT / competent authority]",
      "From: [Organisation name], [Data Protection Officer / security contact]",
      "Notification type: [NIS2 early warning / NIS2 incident notification / GDPR Art. 33 notification / final report]",
      "",
      "Organisation: [Legal name, registration number, sector, contact details]",
      "Incident awareness: " + aware,
      "Applicable deadlines:",
    ].concat(lines).concat([
      "",
      "Nature of the incident: [description, suspected cause, date/time detected]",
      "Categories and approximate number of affected individuals and records: [details or 'under assessment']",
      "Likely consequences: [assessment]",
      "Measures taken or proposed: [containment, mitigation, customer notification]",
      "Cross-border impact: [affected Member States / countries, if any]",
      "Contact point for follow-up: [name, role, email, phone]",
      "",
      "Informational draft only; not legal advice. Consult qualified counsel before submission."
    ]).join("\n");
    var icTplCust = bwEl("ic-tpl-cust"); if (icTplCust) icTplCust.textContent = [
      "CUSTOMER ADVISORY \u2014 DRAFT",
      "",
      "Subject: Notice of a security incident affecting [service / account]",
      "",
      "Dear [Customer],",
      "",
      "We are writing to inform you of a security incident that [we detected / we became aware of] on " + aware + ".",
      "",
      "What happened: [plain-English description]",
      "What information may be involved: [data categories, or 'we are still assessing']",
      "What we are doing: [containment and remediation steps]",
      "What you can do: [recommended protective steps, e.g. reset passwords, enable multi-factor authentication, watch for suspicious messages]",
      "",
      "We will share updates at [status page / email]. For questions contact [security contact email].",
      "",
      "[Organisation name] Security Team",
      "",
      "Informational draft only; not legal advice. Consult qualified counsel before sending."
    ].join("\n");
  }

  function icCopyText(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(function () {});
  }

  function wireIncidentClock() {
    var aware = document.getElementById("ic-aware");
    if (!aware) return;
    aware.value = icInputValue(Date.now(), true);
    ["ic-aware", "ic-material"].forEach(function (id) { var e = document.getElementById(id); if (e) e.addEventListener("input", icRenderClocks); });
    var tz = document.getElementById("ic-tz");
    if (tz) tz.addEventListener("change", function () {
      // Keep the same instant when switching the input zone.
      ["ic-aware", "ic-material"].forEach(function (id) {
        var e = document.getElementById(id);
        if (!e || !e.value) return;
        var ms = icParse(e.value, tz.value !== "local" ? false : true);
        if (ms != null) e.value = icInputValue(ms, tz.value === "utc");
      });
      icRenderClocks();
    });
    ["ic-nis2", "ic-gdpr", "ic-sec"].forEach(function (id) { var e = bwEl(id); if (e) e.addEventListener("change", icRenderClocks); });
    var icNow = bwEl("ic-now"); if (icNow) icNow.addEventListener("click", function () {
      aware.value = icInputValue(Date.now(), tz.value === "utc");
      icRenderClocks();
    });
    document.querySelectorAll("[data-ic-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var el = document.getElementById(btn.getAttribute("data-ic-copy"));
        if (el) icCopyText(el.textContent, btn);
      });
    });
    var icForm = bwEl("ic-form");
    if (icForm) icForm.addEventListener("submit", function (e) { e.preventDefault(); icRenderClocks(); });
    icRenderChecklist();
    icRenderClocks();
    ic.timer = setInterval(function () {
      var p = document.getElementById("panel-incident-clock");
      if (p && p.classList.contains("is-active")) icRenderClocks();
    }, 30000);
  }

  /* ---------- Tool 12: Instant DNS & Email Hardening Generator ---------- */
  var HG_PROVIDERS = {
    google: { label: "Google Workspace", spf: "include:_spf.google.com", mx: ["smtp.google.com"] },
    m365: { label: "Microsoft 365", spf: "include:spf.protection.outlook.com", mx: ["<tenant>.mail.protection.outlook.com"] },
    cfroute: { label: "Cloudflare Email Routing", spf: "include:_spf.mx.cloudflare.net", mx: ["route1.mx.cloudflare.net", "route2.mx.cloudflare.net", "route3.mx.cloudflare.net"] },
    custom: { label: "Custom SMTP", spf: "mx", mx: ["<your-mail-host>"] }
  };

  function hgCleanDomain(v) {
    v = String(v || "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[\/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(v) ? v : "";
  }
  function hgFillDomains() {
    var sel = document.getElementById("hg-domain-select");
    if (!sel) return;
    var list = leakDomains();
    var prev = sel.value;
    sel.innerHTML = '<option value="">Type a domain below</option>' + list.map(function (d) { return '<option value="' + esc(d.domain) + '">' + esc(d.domain) + (d.kind === "vendor" ? " (vendor)" : "") + "</option>"; }).join("");
    if (prev) sel.value = prev;
  }
  function hgObserved(domain) {
    var ov = state.overview;
    var d = ((ov && ov.domains) || []).filter(function (x) { return x.domain === domain; })[0];
    return d && d.latest ? d.latest : null;
  }
  function hgBlock(id, title, host, value, note) {
    return '<div class="hg-block"><div class="bw-form-row bw-between"><h4 class="bw-m-0">' + esc(title) + '</h4><button type="button" class="bw-btn bw-btn-ghost bw-btn-sm" data-hg-copy="' + id + '">Copy</button></div>' +
      (host ? '<p class="hg-host">Host: <code>' + esc(host) + "</code></p>" : "") +
      '<pre class="bw-pre bw-code-pre hg-pre" id="' + id + '">' + esc(value) + "</pre>" +
      (note ? '<p class="bw-sub hg-note">' + esc(note) + "</p>" : "") + "</div>";
  }
  function hgGenerate() {
    var out = document.getElementById("hg-output");
    var domain = hgCleanDomain(bwVal("hg-domain"));
    if (!domain) { setMsg("hg-msg", "Enter a valid domain name, for example example.com.", true); out.innerHTML = ""; return; }
    var email = bwVal("hg-report").trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setMsg("hg-msg", "Enter a valid report email, for example dmarc@" + domain + ".", true); return; }
    if (!email) email = "dmarc@" + domain;
    setMsg("hg-msg", "", false);
    var provKey = bwVal("hg-provider");
    var prov = HG_PROVIDERS[provKey] || HG_PROVIDERS.google;
    var spfMech = prov.spf;
    if (provKey === "custom") {
      var cs = bwVal("hg-custom-spf").trim().toLowerCase();
      if (cs) spfMech = /^(include:|a$|mx$|ip4:|ip6:)/.test(cs) ? cs : "include:" + cs;
    }
    var stage = bwVal("hg-stage");
    var ca = bwVal("hg-ca");

    // Observed gaps from latest passive check
    var L = hgObserved(domain);
    var obs = document.getElementById("hg-observed");
    if (L) {
      var dns = L.dns || {}, h = L.headers || {};
      var gaps = [];
      if (!dns.spf) gaps.push("SPF not observed");
      var pol = dns.dmarcPolicy || "missing";
      if (pol !== "reject") gaps.push("DMARC p=" + pol);
      if (!h.hsts) gaps.push("HSTS missing");
      if (!h.csp) gaps.push("CSP missing");
      if (!(Array.isArray(dns.caa) ? dns.caa.length : dns.caa)) gaps.push("No CAA observed");
      if (!dns.dnssec) gaps.push("No DNSSEC observed");
      obs.hidden = false;
      obs.innerHTML = '<strong>Latest passive check for ' + esc(domain) + ":</strong> SolWhale Score " + esc(L.score != null ? L.score : "\u2014") + "/100 (" + esc(L.grade || "\u2014") + ") &middot; " + esc(gaps.length ? "Gaps to close: " + gaps.join(", ") : "No SPF, DMARC, HSTS, CSP, or CAA gaps observed") +
        (pol === "none" ? " &middot; Suggested DMARC start: Stage 2 (p=quarantine) after reviewing reports." : (pol === "missing" ? " &middot; Suggested DMARC start: Stage 1 (p=none) to collect reports." : ""));
    } else {
      obs.hidden = true;
      obs.innerHTML = "";
    }

    var now = new Date();
    var id = now.getUTCFullYear() + icPad(now.getUTCMonth() + 1) + icPad(now.getUTCDate()) + icPad(now.getUTCHours()) + icPad(now.getUTCMinutes()) + icPad(now.getUTCSeconds());
    var exp = new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate(), now.getUTCHours(), now.getUTCMinutes(), 0));
    var expIso = exp.toISOString().replace(/\.\d{3}Z$/, "Z");
    var dmarc = function (p) { return "v=DMARC1; p=" + p + "; rua=mailto:" + email + "; adkim=r; aspf=r; fo=1" + (p === "none" ? "" : "; pct=100"); };
    var stages = ["none", "quarantine", "reject"];
    var startIdx = Math.max(0, stages.indexOf(stage));

    var html = "";
    html += hgBlock("hg-spf", "SPF TXT (" + prov.label + ")", domain + "  (TXT)", "v=spf1 " + spfMech + " ~all", "Publish one SPF record only. Add includes for any other authorized senders before switching to -all.");
    html += '<div class="hg-block"><div class="bw-form-row bw-between"><h4 class="bw-m-0">DMARC TXT &mdash; Staged Rollout</h4></div><p class="hg-host">Host: <code>_dmarc.' + esc(domain) + "</code> (TXT)</p>" +
      stages.map(function (p, i) {
        var names = ["Stage 1 \u2014 p=none (monitoring)", "Stage 2 \u2014 p=quarantine", "Stage 3 \u2014 p=reject (enforced)"];
        return '<div class="hg-stage' + (i === startIdx ? " is-start" : "") + '"><div class="bw-form-row bw-between"><span class="hg-stage-name">' + esc(names[i]) + (i === startIdx ? ' <span class="bw-pill bw-nowrap bw-pill-ok">Start here</span>' : "") + '</span><button type="button" class="bw-btn bw-btn-ghost bw-btn-sm" data-hg-copy="hg-dmarc-' + p + '">Copy</button></div><pre class="bw-pre bw-code-pre hg-pre" id="hg-dmarc-' + p + '">' + esc(dmarc(p)) + "</pre></div>";
      }).join("") + '<p class="bw-sub hg-note">Move to the next stage after aggregate reports show all legitimate mail passing alignment, typically after 2\u20134 weeks per stage.</p></div>';
    html += hgBlock("hg-mtasts-txt", "MTA-STS TXT", "_mta-sts." + domain + "  (TXT)", "v=STSv1; id=" + id, "Update the id whenever the policy file changes.");
    html += hgBlock("hg-mtasts-policy", "MTA-STS Policy File", "https://mta-sts." + domain + "/.well-known/mta-sts.txt", ["version: STSv1", "mode: testing"].concat(prov.mx.map(function (m) { return "mx: " + m; })).concat(["max_age: 604800"]).join("\n"), "Serve over HTTPS with a valid certificate for mta-sts." + domain + ". Start in mode: testing, then move to mode: enforce. Add a TLS-RPT record to receive delivery reports.");
    html += hgBlock("hg-tlsrpt", "TLS-RPT TXT", "_smtp._tls." + domain + "  (TXT)", "v=TLSRPTv1; rua=mailto:" + email, "Optional companion to MTA-STS.");
    html += hgBlock("hg-caa", "CAA Records", domain + "  (CAA)", ['0 issue "' + ca + '"', '0 issuewild "' + ca + '"', '0 iodef "mailto:' + email + '"'].join("\n"), "Add one issue line per certificate authority you use, including any CDN-managed certificates.");
    html += hgBlock("hg-headers", "HSTS + Starter CSP Response Headers", "HTTPS responses", ["Strict-Transport-Security: max-age=31536000; includeSubDomains", "Content-Security-Policy: default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; upgrade-insecure-requests", "X-Content-Type-Options: nosniff", "Referrer-Policy: strict-origin-when-cross-origin"].join("\n"), "Test the CSP in Content-Security-Policy-Report-Only first and add the third-party origins your site needs.");
    html += hgBlock("hg-sectxt", "security.txt (RFC 9116)", "https://" + domain + "/.well-known/security.txt", ["Contact: mailto:" + email, "Expires: " + expIso, "Preferred-Languages: en", "Canonical: https://" + domain + "/.well-known/security.txt"].join("\n"), "Expires is set one year from generation; renew it before that date.");
    out.innerHTML = html;
    out.querySelectorAll("[data-hg-copy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var el = document.getElementById(btn.getAttribute("data-hg-copy"));
        if (el) icCopyText(el.textContent, btn);
      });
    });
  }
  function wireHardening() {
    var form = document.getElementById("hg-form");
    if (!form) return;
    form.addEventListener("submit", function (e) { e.preventDefault(); hgGenerate(); });
    var sel = document.getElementById("hg-domain-select");
    if (sel) sel.addEventListener("change", function () {
      if (!sel.value) return;
      var hgDomain = bwEl("hg-domain"); if (hgDomain) hgDomain.value = sel.value;
      var rep = document.getElementById("hg-report");
      if (rep && (!rep.value || /^dmarc@/.test(rep.value))) rep.value = "dmarc@" + sel.value;
      hgGenerate();
    });
    var hgProvider = bwEl("hg-provider"); if (hgProvider) hgProvider.addEventListener("change", function () {
      var wrap = document.getElementById("hg-custom-wrap");
      if (wrap) wrap.hidden = this.value !== "custom";
    });
  }


  /* ===== Tool 13: SaaS Subprocessor & Shadow AI Discovery ===== */
  function spCsvCell(v) {
    var s = String(v == null ? "" : v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function spDownloadBlob(filename, mime, text) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (_) {}
    }, 250);
  }

  function spFillDomains() {
    var sel = document.getElementById("sp-domain-pick");
    var inp = document.getElementById("sp-domain");
    if (!sel) return;
    var doms = (state.overview && state.overview.domains) ? state.overview.domains : [];
    var prev = sel.value;
    sel.innerHTML = '<option value="">Choose a monitored domain...</option>' +
      doms.map(function (d) {
        return '<option value="' + esc(d.domain) + '">' + esc(d.domain) + (d.kind === "vendor" ? " (vendor)" : "") + "</option>";
      }).join("");
    if (prev && doms.some(function (d) { return d.domain === prev; })) {
      sel.value = prev;
    } else if (doms.length && inp && !inp.value) {
      sel.value = doms[0].domain;
      inp.value = doms[0].domain;
    }
  }

  function spRender(data) {
    state.lastSubprocessor = data;
    if (data && data.domain) state.subprocessorsByDomain[data.domain] = data;
    var wrap = document.getElementById("sp-results");
    if (!wrap) return;
    wrap.hidden = false;

    var robots = data.robots || { blocked_count: 0, total_crawlers: 8, crawlers: [] };
    var spf = data.spf || { lookup_count: 0, over_limit: false };
    var stats = document.getElementById("sp-stats");
    if (stats) {
      stats.innerHTML =
        '<div class="sp-stat"><span class="sp-stat-k">Discovered Vendors</span><span class="sp-stat-v is-accent">' + esc(data.vendor_count || 0) + '</span></div>' +
        '<div class="sp-stat"><span class="sp-stat-k">AI Vendor Signals</span><span class="sp-stat-v' + (data.ai_vendor_count > 0 ? ' is-warn' : '') + '">' + esc(data.ai_vendor_count || 0) + '</span></div>' +
        '<div class="sp-stat"><span class="sp-stat-k">AI Crawlers Blocked</span><span class="sp-stat-v">' + esc(robots.blocked_count) + '/' + esc(robots.total_crawlers) + '</span></div>' +
        '<div class="sp-stat"><span class="sp-stat-k">SPF DNS Lookups</span><span class="sp-stat-v' + (spf.over_limit ? ' is-warn' : '') + '">' + esc(spf.lookup_count) + '/10</span></div>';
    }

    var flagsEl = document.getElementById("sp-flags");
    if (flagsEl) {
      var flags = data.risk_flags || [];
      flagsEl.innerHTML = flags.length
        ? flags.map(function (f) {
            var cls = f.severity === "high" ? "is-high" : (f.severity === "medium" ? "is-medium" : "is-notice");
            return '<div class="sp-flag ' + cls + '"><strong>' + esc(f.title) + '</strong><span>' + esc(f.detail) + '</span></div>';
          }).join("")
        : '<div class="sp-flag is-notice"><strong>No elevated Shadow AI or SPF lookup flags observed</strong><span>Continue reviewing subprocessor records quarterly for GDPR Art. 28 and NIS2 supply-chain alignment.</span></div>';
    }

    var tbody = document.getElementById("sp-vendors-body");
    if (tbody) {
      var vendors = data.vendors || [];
      tbody.innerHTML = vendors.length
        ? vendors.map(function (v) {
            var isAi = v.category === "AI & Agentic";
            return '<tr>' +
              '<td><strong>' + esc(v.name) + '</strong></td>' +
              '<td><span class="sp-cat' + (isAi ? ' sp-cat-ai' : '') + '">' + esc(v.category) + '</span></td>' +
              '<td>' + esc(v.gdpr_role) + '</td>' +
              '<td><span class="bw-badge">' + esc(v.evidence_type) + '</span> <code>' + esc(v.evidence_value) + '</code></td>' +
              '<td>' + esc(v.review_note) + '</td>' +
            '</tr>';
          }).join("")
        : '<tr><td colspan="5">No third-party SaaS or subprocessor DNS signals were observed on the apex domain.</td></tr>';
    }

    var rMeta = document.getElementById("sp-robots-meta");
    if (rMeta) {
      rMeta.textContent = robots.fetched
        ? "Fetched " + robots.url + " (HTTP " + robots.status + "). " + robots.blocked_count + " of " + robots.total_crawlers + " major AI crawlers explicitly disallowed."
        : "No robots.txt policy observed at " + (robots.url || ("https://" + data.domain + "/robots.txt")) + " (HTTP " + (robots.status || 404) + "). AI crawlers are not restricted.";
    }
    var cGrid = document.getElementById("sp-crawlers");
    if (cGrid) {
      cGrid.innerHTML = (robots.crawlers || []).map(function (c) {
        var cls = c.status === "blocked" ? "sp-c-blocked" : (c.status === "partial" ? "sp-c-partial" : "sp-c-unspecified");
        var lbl = c.status === "blocked" ? "Blocked" : (c.status === "allowed" ? "Allowed" : (c.status === "partial" ? "Partial" : "Unrestricted"));
        return '<div class="sp-crawler" title="' + esc(c.rule) + '"><span class="sp-crawler-name">' + esc(c.agent) + '</span><span class="sp-c-pill ' + cls + '">' + esc(lbl) + '</span></div>';
      }).join("");
    }

    var aimcpEl = document.getElementById("sp-aimcp");
    if (aimcpEl) {
      var am = data.ai_mcp;
      if (am && Array.isArray(am.probes)) {
        aimcpEl.innerHTML = '<p class="bw-sub">' + esc(am.summary || "Passive AI & MCP discovery check completed.") + '</p>' +
          '<ul class="aimcp-list">' +
          am.probes.map(function (p) {
            var pillCls = p.classification === "open" ? "aimcp-open" : (p.classification === "auth_gated" ? "aimcp-auth" : (p.classification === "documented" ? "aimcp-doc" : "aimcp-none"));
            return '<li class="aimcp-row"><code class="aimcp-path">' + esc(p.path || p.label) + '</code><span class="aimcp-pill ' + pillCls + '">' + esc(p.label_status || p.classification) + '</span><span class="aimcp-note">' + esc(p.note || "") + '</span></li>';
          }).join("") + '</ul>';
      } else {
        aimcpEl.innerHTML = '<p class="bw-sub">No AI or MCP discovery endpoints observed.</p>';
      }
    }

    var disc = document.getElementById("sp-disclaimer");
    if (disc) disc.textContent = data.disclaimer || "";
  }

  function wireSubprocessors() {
    var form = document.getElementById("sp-form");
    var pick = document.getElementById("sp-domain-pick");
    var inp = document.getElementById("sp-domain");
    var msg = document.getElementById("sp-msg");
    if (!form) return;

    if (pick) {
      pick.addEventListener("change", function () {
        if (pick.value && inp) inp.value = pick.value;
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var dom = (inp && inp.value || "").trim();
      if (!dom) { if (msg) msg.textContent = "Enter a domain name to inspect."; return; }
      var btn = document.getElementById("sp-submit");
      if (btn) btn.disabled = true;
      if (msg) msg.textContent = "Running passive DNS, robots.txt, and AI/MCP stack discovery for " + dom + "...";
      api("/business/subprocessors/discover", "POST", { domain: dom }).then(function (res) {
        if (msg) msg.textContent = "Discovery completed for " + res.domain + " (" + (res.vendor_count || 0) + " vendors observed).";
        spRender(res);
        tpRender();
      }).catch(function (err) {
        if (msg) msg.textContent = (err && err.message) ? err.message : "Could not complete discovery.";
      }).finally(function () {
        if (btn) btn.disabled = false;
      });
    });

    var dlCsv = document.getElementById("sp-dl-csv");
    if (dlCsv) {
      dlCsv.addEventListener("click", function () {
        var d = state.lastSubprocessor;
        if (!d) return;
        var rows = [["Domain", "Observed UTC", "Vendor", "Category", "GDPR / Supply-Chain Role", "Signal Type", "Observed Record", "Review Note"]];
        var ts = new Date((d.checked_at || Math.floor(Date.now() / 1000)) * 1000).toISOString();
        (d.vendors || []).forEach(function (v) {
          rows.push([d.domain, ts, v.name, v.category, v.gdpr_role, v.evidence_type, v.evidence_value, v.review_note]);
        });
        var csv = rows.map(function (r) { return r.map(spCsvCell).join(","); }).join("\r\n");
        spDownloadBlob("solwhale-subprocessors-" + d.domain + ".csv", "text/csv;charset=utf-8", csv);
        if (msg) msg.textContent = "Downloaded GDPR Art. 28 subprocessor CSV for " + d.domain + ".";
      });
    }

    var dlJson = document.getElementById("sp-dl-json");
    if (dlJson) {
      dlJson.addEventListener("click", function () {
        var d = state.lastSubprocessor;
        if (!d) return;
        spDownloadBlob("solwhale-subprocessors-" + d.domain + ".json", "application/json;charset=utf-8", JSON.stringify(d, null, 2));
        if (msg) msg.textContent = "Downloaded JSON subprocessor report for " + d.domain + ".";
      });
    }

    var copyRobots = document.getElementById("sp-copy-robots");
    if (copyRobots) {
      copyRobots.addEventListener("click", function () {
        var snippet = [
          "# SolWhale AI Training Crawler Policy (add to /robots.txt)",
          "User-agent: GPTBot",
          "Disallow: /",
          "",
          "User-agent: ClaudeBot",
          "Disallow: /",
          "",
          "User-agent: Google-Extended",
          "Disallow: /",
          "",
          "User-agent: PerplexityBot",
          "Disallow: /",
          "",
          "User-agent: CCBot",
          "Disallow: /",
          "",
          "User-agent: Bytespider",
          "Disallow: /"
        ].join("\n");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(snippet).then(function () {
            if (msg) msg.textContent = "Copied AI crawler robots.txt block snippet to clipboard.";
          }).catch(function () {
            if (msg) msg.textContent = "Could not access clipboard; copy manually from robots.txt guidance.";
          });
        }
      });
    }
  }

  /* ===== Tool 14: Customer Security Questionnaire & Trust Pack Generator ===== */
  function tpGetSelectedDomainRow() {
    var sel = document.getElementById("tp-domain");
    var dom = sel ? sel.value : "";
    var doms = (state.overview && state.overview.domains) ? state.overview.domains : [];
    return doms.find(function (d) { return d.domain === dom; }) || doms[0] || null;
  }

  function tpBuildPack() {
    var row = tpGetSelectedDomainRow();
    var dom = row ? row.domain : "your-domain.com";
    var scan = row && row.latest ? row.latest : null;
    var dns = scan && scan.dns ? scan.dns : {};
    var hdr = scan && scan.headers ? scan.headers : {};
    var aimcp = scan && scan.ai_mcp ? scan.ai_mcp : null;
    var sp = state.subprocessorsByDomain[dom] || null;
    var vendors = (state.overview && state.overview.domains) ? state.overview.domains.filter(function (d) { return d.kind === "vendor"; }) : [];
    var cadence = (state.overview && state.overview.business_tier === "enterprise") ? "hourly" : "daily";

    var org = (document.getElementById("tp-org") && document.getElementById("tp-org").value.trim()) || dom;
    var contact = (document.getElementById("tp-email") && document.getElementById("tp-email").value.trim()) || ("security@" + dom);
    var region = (document.getElementById("tp-region") && document.getElementById("tp-region").value) || "EU / EEA";
    var cEnc = !!(document.getElementById("tp-c-enc") && document.getElementById("tp-c-enc").checked);
    var cMfa = !!(document.getElementById("tp-c-mfa") && document.getElementById("tp-c-mfa").checked);
    var cIrp = !!(document.getElementById("tp-c-irp") && document.getElementById("tp-c-irp").checked);
    var cPatch = !!(document.getElementById("tp-c-patch") && document.getElementById("tp-c-patch").checked);
    var cTrain = !!(document.getElementById("tp-c-train") && document.getElementById("tp-c-train").checked);

    var checkedIso = row && row.last_checked_at
      ? new Date(Number(row.last_checked_at) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z")
      : new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    var scoreTxt = (row && row.latest_score != null) ? (row.latest_score + "/100 (Grade " + (row.latest_grade || "N/A") + ")") : "Pending initial scan";
    var obsTag = "Externally Observed (SolWhale · " + checkedIso + ")";
    var selfTag = "Self-Attested (" + org + ")";

    var dmarcPol = dns.dmarcPolicy || "not observed";
    var dmarcStrong = dmarcPol === "reject" || dmarcPol === "quarantine";
    var spfOk = !!(dns.spf || dns.spfRecord);
    var hstsOk = !!hdr.hsts;
    var cspOk = !!hdr.csp;
    var xfoOk = !!(hdr.xfo || hdr.xFrameOptions);
    var dnssecOk = !!dns.dnssec;
    var caaOk = !!(dns.caa && dns.caa.length);
    var tlsDays = row && row.latest_tls_expiry ? Math.floor((Number(row.latest_tls_expiry) - Math.floor(Date.now() / 1000)) / 86400) : null;
    var domDays = row && row.latest_domain_expiry ? Math.floor((Number(row.latest_domain_expiry) - Math.floor(Date.now() / 1000)) / 86400) : null;

    var groups = [
      {
        section: "1. Transport & Web Security",
        items: [
          { id: "Q1", question: "Is data in transit encrypted over HTTPS / TLS on the primary web domain?", answer: scan ? ("Yes. HTTPS endpoint for " + dom + " responded over TLS with overall SolWhale posture score " + scoreTxt + ".") : "Run a Domain Monitor scan to populate live TLS observation.", provenance: "observed", source: obsTag },
          { id: "Q2", question: "Is HTTP Strict Transport Security (HSTS) enabled to prevent protocol downgrade?", answer: hstsOk ? "Yes. Strict-Transport-Security header is present on HTTPS responses." : "Not currently observed on the apex HTTPS response; HSTS configuration is available in Tool #12.", provenance: "observed", source: obsTag },
          { id: "Q3", question: "Is a Content Security Policy (CSP) header deployed to mitigate XSS and script injection?", answer: cspOk ? "Yes. Content-Security-Policy header is actively served on HTTPS responses." : "No Content-Security-Policy header was observed; starter CSP headers can be generated in Tool #12.", provenance: "observed", source: obsTag },
          { id: "Q4", question: "Are clickjacking and MIME-sniffing protections configured?", answer: xfoOk ? "Yes. Frame-ancestors / X-Frame-Options protection is observed on HTTP responses." : "Standard frame protection header was not observed on the primary response.", provenance: "observed", source: obsTag },
          { id: "Q5", question: "Are TLS certificates actively monitored for expiration?", answer: tlsDays != null ? ("Yes. Current TLS certificate has " + tlsDays + " days remaining and is tracked continuously on a " + cadence + " schedule via Expiry Watchdog.") : ("Yes. Automated " + cadence + " TLS certificate expiry monitoring is enabled in the SolWhale Business Workspace."), provenance: "observed", source: obsTag }
        ]
      },
      {
        section: "2. Email & Brand Protection",
        items: [
          { id: "Q6", question: "Does the domain publish an SPF record restricting authorized mail senders?", answer: spfOk ? "Yes. A valid v=spf1 DNS record is published for " + dom + "." : "No SPF TXT record was observed on " + dom + ".", provenance: "observed", source: obsTag },
          { id: "Q7", question: "Is DMARC enforced (p=quarantine or p=reject) to block domain spoofing and BEC?", answer: dmarcStrong ? ("Yes. DMARC is enforced with policy p=" + dmarcPol + " on _dmarc." + dom + ".") : ("DMARC policy is currently '" + dmarcPol + "'. Staged rollout to p=reject is generated in Tool #12."), provenance: "observed", source: obsTag },
          { id: "Q8", question: "Is MTA-STS or TLS transport policy configured for inbound email?", answer: dns.mtaSts ? "Yes. _mta-sts DNS policy record is published." : "No _mta-sts record was observed; ready-to-publish MTA-STS templates are available in Tool #12.", provenance: "observed", source: obsTag },
          { id: "Q9", question: "Does the organization monitor for lookalike / typosquat phishing domains?", answer: "Yes. " + org + " has active access to SolWhale Lookalike Radar (Tool #3) to detect registered lookalike domains and MX-enabled impersonation risks.", provenance: "observed", source: obsTag },
          { id: "Q10", question: "Is there a process for inspecting suspicious inbound emails and headers?", answer: "Yes. Security contacts (" + contact + ") use SolWhale Phishing & .eml Header Analyzer (Tool #6) for authentication, reply-to mismatch, and link inspection.", provenance: "observed", source: obsTag }
        ]
      },
      {
        section: "3. DNS, Infrastructure & Resilience",
        items: [
          { id: "Q11", question: "Is DNSSEC enabled to protect DNS resolution against cache poisoning?", answer: dnssecOk ? "Yes. DNSSEC Authenticated Data (AD) validation succeeded for " + dom + "." : "DNSSEC AD flag was not observed on " + dom + ".", provenance: "observed", source: obsTag },
          { id: "Q12", question: "Are DNS CAA records configured to restrict which Certificate Authorities may issue certificates?", answer: caaOk ? ("Yes. CAA records are published restricting issuance (" + dns.caa.slice(0, 3).join(", ") + ").") : "No CAA record was observed on " + dom + ".", provenance: "observed", source: obsTag },
          { id: "Q13", question: "Are edge DDoS resilience and origin exposure posture reviewed?", answer: "Yes. External edge/WAF protection and origin exposure checks are performed passively via SolWhale DDoS Resilience (Tool #9).", provenance: "observed", source: obsTag },
          { id: "Q14", question: "Is external attack surface posture monitored continuously for configuration drift?", answer: "Yes. " + dom + " is enrolled in automated " + cadence + " passive posture monitoring with drift alerting in the SolWhale Business Workspace.", provenance: "observed", source: obsTag },
          { id: "Q15", question: "Is domain registration renewal tracked to prevent accidental expiration or hijacking?", answer: domDays != null ? ("Yes. Domain registration has " + domDays + " days remaining and is monitored via Expiry Watchdog.") : "Yes. Domain registration expiry is monitored passively via RDAP in Expiry Watchdog.", provenance: "observed", source: obsTag }
        ]
      },
      {
        section: "4. AI, MCP & Subprocessor Governance",
        items: [
          { id: "Q16", question: "Are internet-facing AI and Model Context Protocol (MCP) endpoints inventoried and access-controlled?", answer: aimcp ? (aimcp.open_count > 0 ? (aimcp.open_count + " open AI/MCP discovery endpoint(s) observed on " + dom + "; under review for authentication gating.") : ("Yes. Passive AI & MCP discovery check on " + dom + " observed 0 unauthenticated open MCP endpoints.")) : "Passive AI & MCP endpoint exposure checks are integrated into Domain Monitor and Tool #13.", provenance: "observed", source: obsTag },
          { id: "Q17", question: "Does the organization maintain a GDPR Art. 28 / NIS2 third-party subprocessor inventory?", answer: sp ? ("Yes. Passive stack discovery for " + dom + " identified " + sp.vendor_count + " DNS/mail/cloud subprocessor signal(s), exportable as a GDPR Art. 28 CSV register.") : ("Yes. Tool #13 (Subprocessor & Shadow AI Radar) passively maps DNS, SPF, MX, NS, and CAA subprocessor signals for " + dom + ". Run Tool #13 to populate exact count here."), provenance: "observed", source: obsTag },
          { id: "Q18", question: "Are Shadow AI vendor domain claims monitored?", answer: sp ? (sp.ai_vendor_count > 0 ? (sp.ai_vendor_count + " AI vendor domain-claim TXT signal(s) observed on " + dom + " and flagged for DPA governance review.") : ("0 third-party AI vendor domain-claim TXT records observed on " + dom + ".")) : "Passive DNS TXT monitoring for AI vendor domain-claim records is active via Tool #13.", provenance: "observed", source: obsTag },
          { id: "Q19", question: "Is an AI crawler governance policy published in robots.txt?", answer: sp && sp.robots ? (sp.robots.blocked_count + " of " + sp.robots.total_crawlers + " major AI crawlers (GPTBot, ClaudeBot, Google-Extended, PerplexityBot, CCBot) are explicitly disallowed in robots.txt.") : "AI crawler governance can be inspected and generated in Tool #13.", provenance: "observed", source: obsTag },
          { id: "Q20", question: "Is third-party vendor external security posture tracked for supply-chain risk?", answer: vendors.length ? ("Yes. " + vendors.length + " third-party vendor domain(s) are currently scored passively in SolWhale Vendor Scorecard (Tool #4).") : "Vendor Scorecard (Tool #4) is available in the workspace to passively score key suppliers.", provenance: "observed", source: obsTag }
        ]
      },
      {
        section: "5. Incident, Leak & Regulatory Readiness",
        items: [
          { id: "Q21", question: "Does the organization monitor external threat feeds for early leak or ransomware mentions?", answer: "Yes. Early Leak & Breach Mention Monitoring (Tool #10) tracks metadata-only feeds (Ransomware.live, Cavalier summary counts, CT logs, CISA KEV, SEC 8-K) on a " + cadence + " cadence.", provenance: "observed", source: obsTag },
          { id: "Q22", question: "Are NIS2 (24h/72h), EU/UK GDPR (72h), and SEC 8-K notification timelines supported?", answer: cIrp ? ("Yes. " + org + " maintains a written incident response plan supported by SolWhale Incident Clock & Response Kit (Tool #11). Security contact: " + contact + ".") : ("SolWhale Incident Clock & Response Kit (Tool #11) is available; formal written plan self-attestation is not currently checked. Security contact: " + contact + "."), provenance: "self", source: selfTag },
          { id: "Q23", question: "Where is customer data primarily hosted, and is data encrypted at rest?", answer: "Primary hosting region: " + region + ". Encryption at rest (AES-256 or equivalent): " + (cEnc ? "Yes (self-attested)." : "Not currently self-attested."), provenance: "self", source: selfTag },
          { id: "Q24", question: "Is SSO / Multi-Factor Authentication (MFA) enforced for workforce accounts?", answer: cMfa ? ("Yes. " + org + " self-attests that SSO/MFA is enforced for workforce access.") : "Not currently self-attested.", provenance: "self", source: selfTag },
          { id: "Q25", question: "Are vulnerability patching SLAs and workforce security awareness training in place?", answer: "Vulnerability patching SLA: " + (cPatch ? "Yes (self-attested)." : "Not self-attested.") + " Annual workforce security training: " + (cTrain ? "Yes (self-attested)." : "Not self-attested."), provenance: "self", source: selfTag }
        ]
      }
    ];

    return {
      generated_at_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      organization: org,
      domain: dom,
      security_contact: contact,
      data_region: region,
      solwhale_score: scoreTxt,
      observed_utc: checkedIso,
      groups: groups
    };
  }

  function tpFillDomains() {
    var sel = document.getElementById("tp-domain");
    if (!sel) return;
    var doms = (state.overview && state.overview.domains) ? state.overview.domains.filter(function (d) { return d.kind === "primary"; }) : [];
    var all = doms.length ? doms : ((state.overview && state.overview.domains) || []);
    var prev = sel.value;
    sel.innerHTML = all.length
      ? all.map(function (d) { return '<option value="' + esc(d.domain) + '">' + esc(d.domain) + "</option>"; }).join("")
      : '<option value="example.com">Add a domain in Tool #1 first</option>';
    if (prev && all.some(function (d) { return d.domain === prev; })) sel.value = prev;
    var row = tpGetSelectedDomainRow();
    var orgInp = document.getElementById("tp-org");
    var emailInp = document.getElementById("tp-email");
    if (row) {
      if (orgInp && !orgInp.value) orgInp.value = row.domain;
      if (emailInp && !emailInp.value) emailInp.value = "security@" + row.domain;
    }
    tpRender();
  }

  function tpRender() {
    var container = document.getElementById("tp-questions");
    if (!container) return;
    var pack = tpBuildPack();
    var meta = document.getElementById("tp-meta-line");
    if (meta) {
      meta.textContent = "Domain: " + pack.domain + " · SolWhale Score: " + pack.solwhale_score + " · Observed: " + pack.observed_utc;
    }
    container.innerHTML = pack.groups.map(function (g) {
      return '<div class="tp-group"><h3>' + esc(g.section) + '</h3><div class="tp-q-list">' +
        g.items.map(function (q) {
          var tagCls = q.provenance === "observed" ? "tp-tag-obs" : "tp-tag-self";
          var tagTxt = q.provenance === "observed" ? "Externally Observed" : "Self-Attested";
          return '<div class="tp-q-item">' +
            '<div class="tp-q-head"><span class="tp-q-title">' + esc(q.id + ". " + q.question) + '</span><span class="tp-tag ' + tagCls + '">' + esc(tagTxt) + '</span></div>' +
            '<p class="tp-q-ans">' + esc(q.answer) + '</p>' +
            '<p class="tp-q-ev">Source: ' + esc(q.source) + '</p>' +
          '</div>';
        }).join("") + '</div></div>';
    }).join("");
  }

  function tpRenderBriefModal() {
    var pack = tpBuildPack();
    var body = document.getElementById("tp-modal-body");
    if (!body) return;
    var rowsHtml = pack.groups.map(function (g) {
      return '<section class="bb-sec"><h3>' + esc(g.section) + '</h3><table class="bb-table"><thead><tr><th>ID</th><th>Control Question</th><th>Response</th><th>Provenance</th></tr></thead><tbody>' +
        g.items.map(function (q) {
          return '<tr><td><strong>' + esc(q.id) + '</strong></td><td>' + esc(q.question) + '</td><td>' + esc(q.answer) + '</td><td>' + esc(q.provenance === "observed" ? "Externally Observed" : "Self-Attested") + '</td></tr>';
        }).join("") + '</tbody></table></section>';
    }).join("");

    body.innerHTML =
      '<article class="bb-doc">' +
        '<div class="bb-doc-top">' +
          '<div><span class="bw-badge">SolWhale Business &middot; Customer Security Trust Brief</span>' +
          '<h2 class="tp-modal-h2">' + esc(pack.organization) + ' &mdash; Security Posture &amp; Questionnaire Pack</h2>' +
          '<p class="bw-sub tp-modal-sub">Domain: <strong>' + esc(pack.domain) + '</strong> &middot; Security Contact: <strong>' + esc(pack.security_contact) + '</strong> &middot; Region: <strong>' + esc(pack.data_region) + '</strong></p></div>' +
          '<div class="bb-score-box"><span class="sp-stat-k">SolWhale Score</span><strong class="tp-modal-score">' + esc(pack.solwhale_score) + '</strong><span class="bw-sub tp-modal-ts">Generated ' + esc(pack.generated_at_utc) + '</span></div>' +
        '</div>' +
        rowsHtml +
        '<p class="bb-disclaimer tp-modal-disc">Externally observed items reflect passive DNS, TLS, HTTP header, and discovery metadata collected by SolWhale Labs at ' + esc(pack.observed_utc) + '. Self-attested items reflect statements provided by ' + esc(pack.organization) + ' and are not independently inspected by SolWhale Labs. Informational summary only.</p>' +
      '</article>';
  }

  function wireTrustPack() {
    var msg = document.getElementById("tp-msg");
    ["tp-domain", "tp-org", "tp-email", "tp-region", "tp-c-enc", "tp-c-mfa", "tp-c-irp", "tp-c-patch", "tp-c-train"].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", tpRender);
      if (el.tagName === "INPUT" && (el.type === "text" || el.type === "email")) {
        el.addEventListener("input", tpRender);
      }
    });

    var copyBtn = document.getElementById("tp-copy-all");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var pack = tpBuildPack();
        var lines = [
          "CUSTOMER SECURITY QUESTIONNAIRE & TRUST PACK — " + pack.organization + " (" + pack.domain + ")",
          "SolWhale Score: " + pack.solwhale_score + " | Observed UTC: " + pack.observed_utc + " | Contact: " + pack.security_contact,
          ""
        ];
        pack.groups.forEach(function (g) {
          lines.push("=== " + g.section + " ===");
          g.items.forEach(function (q) {
            lines.push(q.id + ". " + q.question);
            lines.push("Answer: " + q.answer + " [" + q.source + "]");
            lines.push("");
          });
        });
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lines.join("\n")).then(function () {
            if (msg) msg.textContent = "Copied all 25 security questionnaire answers to clipboard.";
          }).catch(function () {
            if (msg) msg.textContent = "Could not access clipboard; use CSV or JSON download.";
          });
        }
      });
    }

    var csvBtn = document.getElementById("tp-dl-csv");
    if (csvBtn) {
      csvBtn.addEventListener("click", function () {
        var pack = tpBuildPack();
        var rows = [["ID", "Section", "Question", "Answer", "Provenance", "Source / Timestamp"]];
        pack.groups.forEach(function (g) {
          g.items.forEach(function (q) {
            rows.push([q.id, g.section, q.question, q.answer, q.provenance === "observed" ? "Externally Observed" : "Self-Attested", q.source]);
          });
        });
        var csv = rows.map(function (r) { return r.map(spCsvCell).join(","); }).join("\r\n");
        spDownloadBlob("solwhale-security-questionnaire-" + pack.domain + ".csv", "text/csv;charset=utf-8", csv);
        if (msg) msg.textContent = "Downloaded 25-question Excel/Sheets CSV for " + pack.domain + ".";
      });
    }

    var jsonBtn = document.getElementById("tp-dl-json");
    if (jsonBtn) {
      jsonBtn.addEventListener("click", function () {
        var pack = tpBuildPack();
        spDownloadBlob("solwhale-trust-pack-" + pack.domain + ".json", "application/json;charset=utf-8", JSON.stringify(pack, null, 2));
        if (msg) msg.textContent = "Downloaded JSON Trust Pack for " + pack.domain + ".";
      });
    }

    var modal = document.getElementById("tp-modal");
    var openBtn = document.getElementById("tp-open-brief");
    var closeBtn = document.getElementById("tp-modal-close");
    var printBtn = document.getElementById("tp-modal-print");
    var copyModalBtn = document.getElementById("tp-modal-copy");

    function closeTpModal() {
      if (modal) modal.hidden = true;
      document.body.classList.remove("tp-print-brief");
    }

    if (openBtn && modal) {
      openBtn.addEventListener("click", function () {
        tpRenderBriefModal();
        modal.hidden = false;
      });
    }
    if (closeBtn) closeBtn.addEventListener("click", closeTpModal);
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target === modal) closeTpModal();
      });
    }
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        document.body.classList.add("tp-print-brief");
        window.print();
        setTimeout(function () { document.body.classList.remove("tp-print-brief"); }, 600);
      });
    }
    if (copyModalBtn && copyBtn) {
      copyModalBtn.addEventListener("click", function () { copyBtn.click(); });
    }
  }


  /* ==================== Tool 15: SBOM & Lockfile Vulnerability Check ==================== */
  var sbomState = { result: null, filter: "all" };

  function validHttpUrl(u) {
    if (typeof u !== "string") return "";
    try {
      var parsed = new URL(u);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
    } catch (_) {}
    return "";
  }

  function renderSbomTable() {
    var wrap = document.getElementById("sbom-table-wrap");
    if (!wrap || !sbomState.result) return;
    var list = (sbomState.result.advisories || []).filter(function (a) {
      return sbomState.filter === "all" || a.priority === sbomState.filter;
    });
    if (!list.length) {
      wrap.innerHTML = '<p class="bw-sub">No advisories matched this filter across ' + esc(sbomState.result.packages_parsed) + ' parsed packages.</p>';
      return;
    }
    var rows = list.map(function (a) {
      var badgeCls = a.priority === "Fix Today" ? "sbom-badge-today" : (a.priority === "Fix This Week" ? "sbom-badge-week" : "sbom-badge-monitor");
      var epssPct = a.epss !== null && a.epss !== undefined ? (Math.round(Number(a.epss) * 1000) / 10) + "%" : "—";
      var cvssTxt = a.cvss !== null && a.cvss !== undefined ? Number(a.cvss).toFixed(1) : "—";
      var refHref = validHttpUrl(a.reference);
      var idHtml = refHref
        ? '<a href="' + esc(refHref) + '" target="_blank" rel="noopener noreferrer">' + esc(a.cve || a.id) + '</a>'
        : esc(a.cve || a.id);
      var kevHtml = a.in_kev ? '<span class="sbom-kev-chip">CISA KEV</span>' : '';
      return '<tr>' +
        '<td data-label="Priority"><span class="sbom-badge ' + badgeCls + '">' + esc(a.priority) + '</span>' + kevHtml + '</td>' +
        '<td data-label="Package"><strong>' + esc(a.package) + '</strong><br><span class="bw-muted-inline">' + esc(a.ecosystem) + ' @ ' + esc(a.version) + '</span></td>' +
        '<td data-label="Advisory">' + idHtml + '<br><span class="bw-muted-inline">' + esc(a.id) + '</span></td>' +
        '<td data-label="EPSS / CVSS">EPSS ' + esc(epssPct) + '<br><span class="bw-muted-inline">CVSS ' + esc(cvssTxt) + '</span></td>' +
        '<td data-label="Fixed In">' + (a.fixed_in ? '<code>' + esc(a.fixed_in) + '</code>' : '—') + '</td>' +
        '<td data-label="Summary">' + esc(a.summary || "") + '</td>' +
      '</tr>';
    }).join("");
    wrap.innerHTML = '<div class="bw-table-wrap"><table class="bw-table bw-stack"><thead><tr><th>Priority</th><th>Package</th><th>Advisory</th><th>EPSS / CVSS</th><th>Fixed In</th><th>Summary</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function wireSbomCheck() {
    var form = document.getElementById("sbom-form");
    var fileInput = document.getElementById("sbom-file");
    var dropzone = document.getElementById("sbom-dropzone");
    var fnInput = document.getElementById("sbom-filename");
    var txtInput = document.getElementById("sbom-content");
    var sampleBtn = document.getElementById("sbom-load-sample");
    var runBtn = document.getElementById("sbom-run-btn");
    var statusEl = document.getElementById("sbom-status");
    var resWrap = document.getElementById("sbom-results");
    var csvBtn = document.getElementById("sbom-export-csv");
    var jsonBtn = document.getElementById("sbom-export-json");

    function loadFile(f) {
      if (!f) return;
      if (f.size > 524288) {
        if (statusEl) statusEl.textContent = "File exceeds the 512 KB limit. Upload a smaller lockfile or SBOM.";
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        if (fnInput) fnInput.value = f.name || "package.json";
        if (txtInput) txtInput.value = String(reader.result || "");
        if (statusEl) statusEl.textContent = "Loaded " + (f.name || "file") + " (" + f.size + " bytes). Click Check Dependencies to run live OSV.dev + CISA KEV + FIRST EPSS triage.";
      };
      reader.readAsText(f);
    }

    if (dropzone && fileInput) {
      dropzone.addEventListener("click", function () { fileInput.click(); });
      dropzone.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); }
      });
      dropzone.addEventListener("dragover", function (e) { e.preventDefault(); dropzone.classList.add("is-drag"); });
      dropzone.addEventListener("dragleave", function () { dropzone.classList.remove("is-drag"); });
      dropzone.addEventListener("drop", function (e) {
        e.preventDefault();
        dropzone.classList.remove("is-drag");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
      });
      fileInput.addEventListener("change", function () {
        if (fileInput.files && fileInput.files[0]) loadFile(fileInput.files[0]);
      });
    }

    if (sampleBtn) {
      sampleBtn.addEventListener("click", function () {
        if (fnInput) fnInput.value = "package.json";
        if (txtInput) {
          txtInput.value = JSON.stringify({
            name: "example-web-service",
            version: "1.0.0",
            dependencies: {
              lodash: "4.17.20",
              axios: "0.21.1",
              express: "4.21.2"
            }
          }, null, 2);
        }
        if (statusEl) statusEl.textContent = "Loaded example package.json (example data: lodash@4.17.20, axios@0.21.1, express@4.21.2). Click Check Dependencies to query live OSV.dev + CISA KEV + FIRST EPSS.";
      });
    }

    document.querySelectorAll("[data-sbom-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        sbomState.filter = btn.getAttribute("data-sbom-filter") || "all";
        document.querySelectorAll("[data-sbom-filter]").forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
        });
        renderSbomTable();
        var exWrap = document.getElementById("sbom-eol-lic-wrap");
        if (!exWrap && resWrap) {
          exWrap = document.createElement("div");
          exWrap.id = "sbom-eol-lic-wrap";
          exWrap.className = "w2a-sbom-extras";
          resWrap.appendChild(exWrap);
        }
        if (exWrap) {
          exWrap.textContent = "";
          var eols = Array.isArray(data.eol_warnings) ? data.eol_warnings : [];
          var lics = Array.isArray(data.license_warnings) ? data.license_warnings : [];
          if (eols.length) {
            var eb = document.createElement("div");
            eb.className = "w2a-warn-box";
            var eh = document.createElement("h4");
            eh.textContent = "End-of-Life & Deprecated Runtimes (" + eols.length + ")";
            eb.appendChild(eh);
            var eu = document.createElement("ul");
            eu.className = "w2a-warn-list";
            eols.forEach(function (w) {
              var li = document.createElement("li");
              li.textContent = w.package + "@" + w.version + " — " + w.rule + ". " + w.guidance;
              eu.appendChild(li);
            });
            eb.appendChild(eu);
            exWrap.appendChild(eb);
          }
          if (lics.length) {
            var lb = document.createElement("div");
            lb.className = "w2a-warn-box";
            var lh = document.createElement("h4");
            lh.textContent = "License Review Flags (" + lics.length + ")";
            lb.appendChild(lh);
            var lu = document.createElement("ul");
            lu.className = "w2a-warn-list";
            lics.forEach(function (w) {
              var li = document.createElement("li");
              li.textContent = w.package + "@" + w.version + " (" + w.license + ", " + w.risk + ") — " + w.note;
              lu.appendChild(li);
            });
            lb.appendChild(lu);
            exWrap.appendChild(lb);
          }
        }
      });
    });

    if (csvBtn) {
      csvBtn.addEventListener("click", function () {
        if (!sbomState.result) return;
        var rows = [["Priority", "Package", "Version", "Ecosystem", "Advisory ID", "CVE", "CISA KEV", "EPSS", "CVSS", "Fixed In", "Summary", "Reference"]];
        (sbomState.result.advisories || []).forEach(function (a) {
          rows.push([
            a.priority, a.package, a.version, a.ecosystem, a.id, a.cve || "",
            a.in_kev ? "Yes" : "No", a.epss !== null ? String(a.epss) : "",
            a.cvss !== null ? String(a.cvss) : "", a.fixed_in || "", a.summary || "", a.reference || ""
          ]);
        });
        var csv = rows.map(function (r) { return r.map(spCsvCell).join(","); }).join("\r\n");
        spDownloadBlob("solwhale-sbom-triage.csv", "text/csv;charset=utf-8", csv);
      });
    }

    if (jsonBtn) {
      jsonBtn.addEventListener("click", function () {
        if (!sbomState.result) return;
        spDownloadBlob("solwhale-sbom-triage.json", "application/json;charset=utf-8", JSON.stringify(sbomState.result, null, 2));
      });
    }

    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var content = txtInput ? txtInput.value.trim() : "";
        var filename = fnInput ? fnInput.value.trim() : "package.json";
        if (!content) {
          if (statusEl) statusEl.textContent = "Paste or drop a package.json, requirements.txt, go.mod, CycloneDX, or SPDX file first.";
          return;
        }
        if (runBtn) { runBtn.disabled = true; runBtn.textContent = "Checking OSV + KEV + EPSS..."; }
        if (statusEl) statusEl.textContent = "Querying live OSV.dev, CISA KEV, and FIRST EPSS feeds...";
        api("/business/sbom/check", "POST", { filename: filename, content: content }).then(function (data) {
          sbomState.result = data;
          sbomState.filter = "all";
          state.lastSbom = data;
          document.querySelectorAll("[data-sbom-filter]").forEach(function (b) {
            b.classList.toggle("is-active", b.getAttribute("data-sbom-filter") === "all");
          });
          var c = data.counts || {};
          var e1 = document.getElementById("sbom-cnt-today"); if (e1) e1.textContent = String(c.fix_today || 0);
          var e2 = document.getElementById("sbom-cnt-week"); if (e2) e2.textContent = String(c.fix_this_week || 0);
          var e3 = document.getElementById("sbom-cnt-monitor"); if (e3) e3.textContent = String(c.monitor || 0);
          var e4 = document.getElementById("sbom-cnt-clean"); if (e4) e4.textContent = String(c.clean_packages || 0);
          if (resWrap) resWrap.hidden = false;
          if (csvBtn) csvBtn.hidden = false;
          if (jsonBtn) jsonBtn.hidden = false;
          if (statusEl) statusEl.textContent = "Checked " + data.packages_parsed + " packages (" + data.format + ") at " + data.checked_at + ".";
          renderSbomTable();
        }).catch(function (err) {
          if (statusEl) statusEl.textContent = (err && err.message) ? err.message : "SBOM check failed. Please try again.";
        }).finally(function () {
          if (runBtn) { runBtn.disabled = false; runBtn.textContent = "Check Dependencies"; }
        });
      });
    }
  }

  /* ==================== Upgrade #3: One-Click NIS2 External Readiness Brief ==================== */
  var NIS2_SHORT_CAPTION = "Passive external technical snapshot only — not legal advice, a formal assessment, or NIS2 certification. Organizational and on-network NIS2 obligations require separate review with qualified counsel.";
  var NIS2_VERBATIM_DISCLAIMER = "Informational Notice — Not Legal Advice or a Formal Assessment: This NIS2 External Readiness Brief is an automated snapshot generated solely from passive observation of externally accessible technical signals (including DNS, TLS, email authentication, and HTTP headers) at the UTC timestamp shown. It is provided for informational and technical preparation purposes only, as is, without warranty of any kind. It does not constitute legal advice, a formal compliance assessment, or certification under Directive (EU) 2022/2555 (NIS2) or any national implementing law, and it cannot observe governance, supply-chain, organizational, or on-network controls. Organisations should consult qualified legal counsel and accredited assessors to determine their NIS2 scope and statutory obligations.";

  function nis2BuildData(scopeVal) {
    var allDomains = (state.overview && Array.isArray(state.overview.domains)) ? state.overview.domains : (state.domains || []);
    var allPrimary = allDomains.filter(function (d) { return d.kind === "primary"; });
    var vendors = allDomains.filter(function (d) { return d.kind === "vendor"; });
    var scoped = scopeVal && scopeVal !== "__all__"
      ? allPrimary.filter(function (d) { return d.domain === scopeVal; })
      : allPrimary;
    var utcNow = new Date().toISOString();

    var scores = scoped.map(function (d) { return Number(d.latest_score); }).filter(function (n) { return Number.isFinite(n); });
    var avgScore = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : null;
    var hstsCount = scoped.filter(function (d) { return d.latest && d.latest.headers && d.latest.headers.hsts; }).length;
    var cspCount = scoped.filter(function (d) { return d.latest && d.latest.headers && d.latest.headers.csp; }).length;
    var dmarcCount = scoped.filter(function (d) {
      var p = d.latest && d.latest.dns && d.latest.dns.dmarcPolicy;
      return p === "reject" || p === "quarantine";
    }).length;
    var spfCount = scoped.filter(function (d) { return d.latest && d.latest.dns && d.latest.dns.spf; }).length;
    var mtaCount = scoped.filter(function (d) { return d.latest && d.latest.dns && d.latest.dns.mtaSts; }).length;
    var sbom = state.lastSbom || null;

    var themes = [
      {
        theme: "1. Risk Analysis & External Posture Monitoring",
        article: "NIS2 Art. 21(2)(a)",
        status: scoped.length > 0 && (avgScore === null || avgScore >= 70) ? "Observed" : "Needs Attention",
        evidence: scoped.length > 0
          ? scoped.length + " primary domain(s) under automated passive monitoring" + (avgScore !== null ? " (average SolWhale Score: " + avgScore + "/100)." : ".")
          : "No primary domains added to Business Workspace yet. Add domains in Tool 1 to capture continuous external posture."
      },
      {
        theme: "2. Incident Handling & 24h / 72h / 1-Month Notification Readiness",
        article: "NIS2 Art. 21(2)(b) & Art. 23",
        status: "Outside External Scope",
        evidence: "Tool 11 (Incident Clock) provides 24h early-warning, 72h incident notification, and 1-month final report countdowns, and Tool 10 monitors third-party leak mentions. Organizational response procedures and CSIRT filing workflows cannot be observed externally."
      },
      {
        theme: "3. Supply-Chain & Subprocessor Hygiene",
        article: "NIS2 Art. 21(2)(d)",
        status: vendors.length > 0 ? "Observed" : "Outside External Scope",
        evidence: vendors.length > 0
          ? vendors.length + " third-party vendor domain(s) passively scored in Tool 4 (Vendor Scorecard). Contractual supply-chain governance remains outside external observation scope."
          : "No vendor domains tracked yet. Contractual supplier governance and on-network dependencies remain outside external observation scope."
      },
      {
        theme: "4. Network, TLS & Service Hardening",
        article: "NIS2 Art. 21(2)(e)",
        status: scoped.length > 0 && hstsCount === scoped.length ? "Observed" : "Needs Attention",
        evidence: scoped.length > 0
          ? "HSTS observed on " + hstsCount + "/" + scoped.length + " domain(s); CSP observed on " + cspCount + "/" + scoped.length + " domain(s). On-network segmentation and endpoint controls are outside external scope."
          : "Add primary domains to observe TLS, HSTS, CSP, and exposed service headers."
      },
      {
        theme: "5. Email Authentication & Cryptography Hygiene",
        article: "NIS2 Art. 21(2)(h)",
        status: scoped.length > 0 && dmarcCount === scoped.length && spfCount === scoped.length ? "Observed" : "Needs Attention",
        evidence: scoped.length > 0
          ? "DMARC quarantine/reject observed on " + dmarcCount + "/" + scoped.length + " domain(s); SPF on " + spfCount + "/" + scoped.length + "; MTA-STS on " + mtaCount + "/" + scoped.length + "."
          : "Add primary domains to inspect DMARC, SPF, DKIM, and MTA-STS records."
      },
      {
        theme: "6. Vulnerability Handling & KEV/EPSS Prioritisation",
        article: "NIS2 Art. 21(2)(e)",
        status: sbom ? ((sbom.counts && sbom.counts.fix_today > 0) ? "Needs Attention" : "Observed") : "Outside External Scope",
        evidence: sbom
          ? "Latest Tool 15 SBOM check (" + sbom.packages_parsed + " packages): " + (sbom.counts.fix_today || 0) + " Fix Today, " + (sbom.counts.fix_this_week || 0) + " Fix This Week, " + (sbom.counts.monitor || 0) + " Monitor (OSV.dev + CISA KEV + FIRST EPSS)."
          : "Run Tool 15 (SBOM & Lockfile Risk Check) to attach live OSV.dev + CISA KEV + FIRST EPSS dependency triage; on-host patching workflows remain outside external scope."
      }
    ];

    return {
      utc: utcNow,
      scopeLabel: scopeVal && scopeVal !== "__all__" ? scopeVal : ("All Monitored Primary Domains (" + allPrimary.length + ")"),
      avgScore: avgScore,
      domains: scoped,
      themes: themes
    };
  }

  function nis2RenderModal() {
    var body = document.getElementById("nis2-modal-body");
    var scopeSel = document.getElementById("nis2-scope");
    if (!body) return;
    var data = nis2BuildData(scopeSel ? scopeSel.value : "__all__");
    var rowsHtml = data.themes.map(function (t) {
      var cls = t.status === "Observed" ? "nis2-tag-obs" : (t.status === "Needs Attention" ? "nis2-tag-attn" : "nis2-tag-out");
      return '<div class="bb-sec">' +
        '<div class="bw-form-row bw-between">' +
          '<div><strong>' + esc(t.theme) + '</strong> <span class="bw-muted-inline">(' + esc(t.article) + ')</span></div>' +
          '<span class="nis2-tag ' + cls + '">' + esc(t.status) + '</span>' +
        '</div>' +
        '<p class="bw-sub bw-mt-8 bw-m-0">' + esc(t.evidence) + '</p>' +
      '</div>';
    }).join("");

    body.innerHTML =
      '<div class="bb-doc">' +
        '<div class="bb-head">' +
          '<div>' +
            '<div class="bb-kicker">SolWhale Labs &middot; Business Workspace</div>' +
            '<h2>NIS2 External Readiness Brief</h2>' +
            '<div class="bw-muted-inline">Scope: ' + esc(data.scopeLabel) + ' &middot; UTC Snapshot: ' + esc(data.utc) + '</div>' +
          '</div>' +
          '<div class="bb-score-pill">External Score: ' + (data.avgScore !== null ? esc(data.avgScore) + '/100' : 'N/A') + '</div>' +
        '</div>' +
        '<p class="nis2-caption">' + esc(NIS2_SHORT_CAPTION) + '</p>' +
        rowsHtml +
        '<div class="nis2-disclaimer"><strong>' + esc(NIS2_VERBATIM_DISCLAIMER.split(":")[0]) + ':</strong>' + esc(NIS2_VERBATIM_DISCLAIMER.slice(NIS2_VERBATIM_DISCLAIMER.indexOf(":") + 1)) + '<br><br>UTC Snapshot Timestamp: ' + esc(data.utc) + '</div>' +
      '</div>';
  }

  function nis2PlainText(scopeVal) {
    var data = nis2BuildData(scopeVal);
    var lines = [
      "SOLWHALE LABS — NIS2 EXTERNAL READINESS BRIEF",
      "Scope: " + data.scopeLabel,
      "UTC Snapshot: " + data.utc,
      "Average External Score: " + (data.avgScore !== null ? data.avgScore + "/100" : "N/A"),
      "",
      NIS2_SHORT_CAPTION,
      ""
    ];
    data.themes.forEach(function (t) {
      lines.push(t.theme + " (" + t.article + ") — [" + t.status + "]");
      lines.push("  " + t.evidence);
      lines.push("");
    });
    lines.push(NIS2_VERBATIM_DISCLAIMER);
    return lines.join("\n");
  }

  function wireNis2Brief() {
    var openBtn = document.getElementById("nis2-open");
    var modal = document.getElementById("nis2-modal");
    var closeBtn = document.getElementById("nis2-close");
    var scopeSel = document.getElementById("nis2-scope");
    var printBtn = document.getElementById("nis2-print");
    var copyBtn = document.getElementById("nis2-copy");

    function populateScope() {
      if (!scopeSel) return;
      var allDom = (state.overview && Array.isArray(state.overview.domains)) ? state.overview.domains : (state.domains || []);
      var primary = allDom.filter(function (d) { return d.kind === "primary"; });
      var opts = '<option value="__all__">All Primary Domains (' + primary.length + ')</option>';
      primary.forEach(function (d) {
        opts += '<option value="' + esc(d.domain) + '">' + esc(d.domain) + '</option>';
      });
      scopeSel.innerHTML = opts;
    }

    function closeNis2() {
      if (modal) modal.hidden = true;
      document.body.classList.remove("nis2-print-brief");
    }

    if (openBtn && modal) {
      openBtn.addEventListener("click", function () {
        populateScope();
        nis2RenderModal();
        modal.hidden = false;
      });
    }
    if (scopeSel) {
      scopeSel.addEventListener("change", nis2RenderModal);
    }
    if (closeBtn) closeBtn.addEventListener("click", closeNis2);
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target === modal) closeNis2();
      });
    }
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        document.body.classList.add("nis2-print-brief");
        window.print();
        setTimeout(function () { document.body.classList.remove("nis2-print-brief"); }, 600);
      });
    }
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var txt = nis2PlainText(scopeSel ? scopeSel.value : "__all__");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            copyBtn.textContent = "Copied Brief";
            setTimeout(function () { copyBtn.textContent = "Copy Plain-Text Brief"; }, 1800);
          }).catch(function () {});
        }
      });
    }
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
    wireBoardBrief();
    wireIncidentClock();
    wireHardening();
    wireSubprocessors();
    wireTrustPack();
    wireSbomCheck();
    wireNis2Brief();
    removeFloatingTopButtons();
    try {
      new MutationObserver(removeFloatingTopButtons).observe(document.body, { childList: true });
    } catch (_) {}
    bootstrap();
  });
})();
