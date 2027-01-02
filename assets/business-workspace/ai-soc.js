(function () {
  "use strict";
  var API = "https://api.solwhalelabs.com";
  var loaded = false;

  function el(id) { return document.getElementById(id); }
  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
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
      var t = localStorage.getItem("swl_auth_token") || sessionStorage.getItem("swl_auth_token");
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
      return r.json().catch(function () { return { ok: false, message: "HTTP " + r.status }; }).then(function (j) {
        if (!r.ok) throw new Error((j && (j.message || j.error)) || ("HTTP " + r.status));
        return j;
      });
    });
  }

  function setMsg(id, text, isErr) {
    var m = el(id);
    if (!m) return;
    m.textContent = text || "";
    m.className = "bw-msg" + (isErr ? " bw-val-bad" : "");
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    try {
      var d = new Date(iso);
      return isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
    } catch (_) { return String(iso); }
  }

  function renderTriageBox(container, triage) {
    container.textContent = "";
    if (!triage) return;
    var box = mk("div", "soc-triage-box");
    var head = mk("div", "soc-triage-head");
    head.appendChild(mk("span", "bw-badge", "Andreas AI Triage"));
    if (triage.priority) {
      head.appendChild(mk("span", "soc-pill soc-pill-" + (triage.priority === "fix_today" ? "high" : "medium"), String(triage.priority).replace(/_/g, " ").toUpperCase()));
    }
    box.appendChild(head);

    if (triage.andreas_note) {
      box.appendChild(mk("p", "soc-triage-note", triage.andreas_note));
    }
    if (triage.root_cause) {
      var rc = mk("p", "bw-sub");
      var strong = mk("strong", "", "Root Cause: ");
      rc.appendChild(strong);
      rc.appendChild(document.createTextNode(triage.root_cause));
      box.appendChild(rc);
    }

    var diffGrid = mk("div", "soc-diff-grid");
    var beforeCol = mk("div", "soc-diff-col soc-diff-before");
    beforeCol.appendChild(mk("div", "soc-diff-label", "Before (Current State)"));
    beforeCol.appendChild(mk("pre", "soc-pre", triage.before_snippet || ""));
    diffGrid.appendChild(beforeCol);

    var afterCol = mk("div", "soc-diff-col soc-diff-after");
    afterCol.appendChild(mk("div", "soc-diff-label", "After (Recommended Fix)"));
    afterCol.appendChild(mk("pre", "soc-pre", triage.after_snippet || ""));
    diffGrid.appendChild(afterCol);
    box.appendChild(diffGrid);

    if (Array.isArray(triage.verification_steps) && triage.verification_steps.length) {
      var ol = mk("ol", "soc-steps");
      triage.verification_steps.forEach(function (step) {
        ol.appendChild(mk("li", "", step));
      });
      box.appendChild(ol);
    }
    container.appendChild(box);
  }

  function renderWebhooks(webhooks) {
    var wrap = el("soc-webhooks-list");
    if (!wrap) return;
    wrap.textContent = "";
    if (!webhooks || !webhooks.length) {
      wrap.appendChild(mk("p", "bw-sub", "No HTTPS or Slack webhooks configured yet. Add an https:// endpoint above to receive instant posture delta alerts."));
      return;
    }
    webhooks.forEach(function (w) {
      var row = mk("div", "soc-hook-row");
      var left = mk("div", "soc-hook-meta");
      left.appendChild(mk("span", "bw-badge", w.channel_type === "slack" ? "Slack" : "HTTPS Webhook"));
      left.appendChild(mk("code", "soc-hook-url", w.url));
      var info = "Last delivery: " + (w.last_sent_at ? fmtDate(w.last_sent_at) + " (HTTP " + (w.last_status || 0) + ")" : "Not sent yet");
      left.appendChild(mk("span", "bw-sub", info));
      row.appendChild(left);

      var actions = mk("div", "bw-form-row");
      var testBtn = mk("button", "bw-btn bw-btn-ghost bw-btn-sm", "Test Ping");
      testBtn.type = "button";
      testBtn.addEventListener("click", function () {
        testBtn.disabled = true;
        setMsg("soc-hook-msg", "Sending test ping...", false);
        apiReq("POST", "/business/soc/webhooks/test", { id: w.id })
          .then(function (res) {
            setMsg("soc-hook-msg", res.delivered ? ("Test ping delivered (HTTP " + res.http_status + ").") : (res.message || "Target returned HTTP " + res.http_status), !res.delivered);
            loadSoc();
          })
          .catch(function (e) { setMsg("soc-hook-msg", e.message, true); })
          .finally(function () { testBtn.disabled = false; });
      });
      var delBtn = mk("button", "bw-btn bw-btn-ghost bw-btn-sm", "Remove");
      delBtn.type = "button";
      delBtn.addEventListener("click", function () {
        delBtn.disabled = true;
        apiReq("DELETE", "/business/soc/webhooks/" + encodeURIComponent(w.id))
          .then(function () {
            setMsg("soc-hook-msg", "Webhook removed.", false);
            loadSoc();
          })
          .catch(function (e) { setMsg("soc-hook-msg", e.message, true); delBtn.disabled = false; });
      });
      actions.appendChild(testBtn);
      actions.appendChild(delBtn);
      row.appendChild(actions);
      wrap.appendChild(row);
    });
  }

  function renderAlerts(alerts) {
    var wrap = el("soc-alerts-list");
    if (!wrap) return;
    wrap.textContent = "";
    if (!alerts || !alerts.length) {
      wrap.appendChild(mk("p", "bw-sub", "No open alerts. Run a live posture check above or wait for the next autonomous scheduled sweep."));
      return;
    }
    alerts.forEach(function (a) {
      var card = mk("article", "soc-alert-card" + (a.status === "resolved" ? " is-resolved" : ""));
      var top = mk("div", "soc-alert-top");
      var badges = mk("div", "soc-alert-badges");
      badges.appendChild(mk("span", "soc-pill soc-pill-" + (a.severity || "medium"), String(a.severity || "medium").toUpperCase()));
      badges.appendChild(mk("span", "soc-pill soc-pill-status-" + (a.status || "open"), a.status === "resolved" ? "Resolved" : "Open"));
      badges.appendChild(mk("code", "soc-domain-tag", a.domain));
      badges.appendChild(mk("span", "bw-sub", String(a.alert_type || "").replace(/_/g, " ")));
      top.appendChild(badges);
      top.appendChild(mk("span", "bw-sub", "Checked: " + fmtDate(a.last_checked_at || a.created_at)));
      card.appendChild(top);

      card.appendChild(mk("h3", "soc-alert-title", a.title));
      card.appendChild(mk("p", "bw-sub", a.summary));

      var btnRow = mk("div", "bw-form-row bw-mt-12");
      var triageSlot = mk("div", "soc-triage-slot");

      var triageBtn = mk("button", "bw-btn bw-btn-sm", a.triage ? "Refresh Andreas Triage" : "Triage with Andreas");
      triageBtn.type = "button";
      triageBtn.addEventListener("click", function () {
        triageBtn.disabled = true;
        triageBtn.textContent = "Triaging...";
        apiReq("POST", "/business/soc/alerts/" + encodeURIComponent(a.id) + "/triage", {})
          .then(function (res) {
            renderTriageBox(triageSlot, res.triage);
            triageBtn.textContent = "Refresh Andreas Triage";
          })
          .catch(function (e) {
            setMsg("soc-scan-msg", "Triage failed: " + e.message, true);
            triageBtn.textContent = "Triage with Andreas";
          })
          .finally(function () { triageBtn.disabled = false; });
      });

      var reverifyBtn = mk("button", "bw-btn bw-btn-ghost bw-btn-sm", "Re-verify Fix");
      reverifyBtn.type = "button";
      reverifyBtn.addEventListener("click", function () {
        reverifyBtn.disabled = true;
        reverifyBtn.textContent = "Checking live...";
        apiReq("POST", "/business/soc/alerts/" + encodeURIComponent(a.id) + "/reverify", {})
          .then(function (res) {
            setMsg("soc-scan-msg", res.resolved
              ? ("Resolved: " + a.domain + " passed live re-check (Grade " + (res.live_check && res.live_check.grade || "OK") + ").")
              : ("Still open on " + a.domain + " (Grade " + (res.live_check && res.live_check.grade || "N/A") + "). Apply the fix snippet and re-check."), !res.resolved);
            loadSoc();
          })
          .catch(function (e) {
            setMsg("soc-scan-msg", "Re-check failed: " + e.message, true);
            reverifyBtn.disabled = false;
            reverifyBtn.textContent = "Re-verify Fix";
          });
      });

      btnRow.appendChild(triageBtn);
      btnRow.appendChild(reverifyBtn);
      card.appendChild(btnRow);

      if (a.triage) renderTriageBox(triageSlot, a.triage);
      card.appendChild(triageSlot);
      wrap.appendChild(card);
    });
  }

  function loadSoc() {
    apiReq("GET", "/business/soc/alerts")
      .then(function (data) {
        loaded = true;
        var openEl = el("soc-stat-open");
        var resEl = el("soc-stat-resolved");
        var cadEl = el("soc-stat-cadence");
        var hookEl = el("soc-stat-hooks");
        if (openEl) openEl.textContent = String(data.open_count || 0);
        if (resEl) resEl.textContent = String(data.resolved_count || 0);
        if (cadEl) cadEl.textContent = data.cadence === "hourly" ? "Hourly (24/7)" : "Daily (24/7)";
        if (hookEl) hookEl.textContent = String((data.webhooks || []).length);
        renderWebhooks(data.webhooks || []);
        renderAlerts(data.alerts || []);
      })
      .catch(function (e) {
        setMsg("soc-scan-msg", e.message || "Could not load Autonomous AI SOC feed.", true);
      });
  }

  function init() {
    var scanForm = el("soc-scan-form");
    if (scanForm) {
      scanForm.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var domInput = el("soc-domain-input");
        var domain = domInput ? domInput.value.trim() : "";
        if (!domain) return;
        var btn = el("soc-scan-btn");
        if (btn) btn.disabled = true;
        setMsg("soc-scan-msg", "Running live passive posture check on " + domain + "...", false);
        apiReq("POST", "/business/soc/scan-now", { domain: domain })
          .then(function (res) {
            setMsg("soc-scan-msg", domain + " checked (Grade " + res.grade + "). " + (res.alerts_created || 0) + " new alert(s) opened.", false);
            loadSoc();
          })
          .catch(function (e) { setMsg("soc-scan-msg", e.message, true); })
          .finally(function () { if (btn) btn.disabled = false; });
      });
    }

    var hookForm = el("soc-hook-form");
    if (hookForm) {
      hookForm.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var urlInput = el("soc-hook-url");
        var url = urlInput ? urlInput.value.trim() : "";
        if (!url) return;
        var btn = el("soc-hook-save");
        if (btn) btn.disabled = true;
        setMsg("soc-hook-msg", "Validating HTTPS webhook URL...", false);
        apiReq("POST", "/business/soc/webhooks", { url: url })
          .then(function () {
            if (urlInput) urlInput.value = "";
            setMsg("soc-hook-msg", "HTTPS alert webhook saved.", false);
            loadSoc();
          })
          .catch(function (e) { setMsg("soc-hook-msg", e.message, true); })
          .finally(function () { if (btn) btn.disabled = false; });
      });
    }

    var testBtn = el("soc-hook-test-url");
    if (testBtn) {
      testBtn.addEventListener("click", function () {
        var urlInput = el("soc-hook-url");
        var url = urlInput ? urlInput.value.trim() : "";
        testBtn.disabled = true;
        setMsg("soc-hook-msg", "Sending SSRF-checked test ping...", false);
        apiReq("POST", "/business/soc/webhooks/test", url ? { url: url } : {})
          .then(function (res) {
            setMsg("soc-hook-msg", res.delivered ? ("Test webhook delivered (HTTP " + res.http_status + ").") : (res.message || "Target returned HTTP " + res.http_status), !res.delivered);
            loadSoc();
          })
          .catch(function (e) { setMsg("soc-hook-msg", e.message, true); })
          .finally(function () { testBtn.disabled = false; });
      });
    }

    document.addEventListener("click", function (ev) {
      var tab = ev.target && ev.target.closest ? ev.target.closest('[data-tab="ai-soc"]') : null;
      if (tab && !loaded) loadSoc();
    });
    var sel = el("bw-mobile-tab");
    if (sel) {
      sel.addEventListener("change", function () {
        if (sel.value === "ai-soc" && !loaded) loadSoc();
      });
    }
    if (window.location.hash === "#ai-soc") {
      setTimeout(function () {
        var t = document.querySelector('[data-tab="ai-soc"]');
        if (t) t.click();
        loadSoc();
      }, 400);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
