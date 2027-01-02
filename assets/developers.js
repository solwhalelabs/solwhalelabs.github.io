
/* SolWhale Business API v1 — Docs Tabs & Copy */
(function () {
  "use strict";
  document.querySelectorAll(".dev-tab").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var target = btn.getAttribute("data-lang");
      document.querySelectorAll(".dev-tab").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-selected", b === btn ? "true" : "false");
      });
      document.querySelectorAll(".dev-panel").forEach(function (p) {
        p.classList.toggle("is-active", p.getAttribute("data-panel") === target);
      });
    });
  });

  
  document.querySelectorAll(".dev-ci-tab").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var target = btn.getAttribute("data-ci-lang");
      document.querySelectorAll(".dev-ci-tab").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-selected", b === btn ? "true" : "false");
      });
      document.querySelectorAll(".dev-ci-panel").forEach(function (p) {
        p.classList.toggle("is-active", p.getAttribute("data-ci-panel") === target);
      });
    });
  });

  document.querySelectorAll(".dev-copy-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-copy-target");
      var el = id ? document.getElementById(id) : null;
      if (!el) return;
      var text = el.textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          var prev = btn.textContent;
          btn.textContent = "Copied";
          setTimeout(function () { btn.textContent = prev; }, 1600);
        }).catch(function () {});
      }
    });
  });
})();

/* Developer Sandbox — self-serve key panel (#sandbox-key) */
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
      return r.json().catch(function () { return { ok: false, message: "HTTP " + r.status }; }).then(function (j) {
        if (!r.ok) {
          var err = new Error((j && (j.message || j.error)) || ("HTTP " + r.status));
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }

  function setMsg(text, isErr) {
    var m = el("sbx-msg");
    if (!m) return;
    m.textContent = text || "";
    m.className = "dev-sandbox-msg" + (isErr ? " is-err" : "");
  }

  function showSignedOut() {
    var out = el("sbx-signedout");
    var inn = el("sbx-signedin");
    if (out) out.hidden = false;
    if (inn) inn.hidden = true;
  }

  function render(data) {
    var meta = el("sbx-meta");
    var form = el("sbx-create-form");
    var biz = el("sbx-business");
    var wrap = el("sbx-keys");
    var isSandbox = data.plan === "sandbox";
    if (biz) biz.hidden = isSandbox;
    if (form) form.hidden = !isSandbox;
    if (meta) {
      if (isSandbox) {
        var used = typeof data.monthly_used === "number" ? data.monthly_used : 0;
        var quota = data.monthly_quota || 100;
        meta.textContent = "Developer Sandbox · Monthly usage: " + used + " / " + quota + " · " + (data.rate_limit_per_min || 10) + " req/min burst · Active keys: " + (data.active_count || 0) + "/" + (data.max_active_keys || 1);
      } else {
        meta.textContent = (data.tier_name || "Business") + " · " + (data.rate_limit_per_min || data.rate_limit_rpm || 60) + " req/min · Active keys: " + (data.active_count || 0) + "/" + (data.max_active_keys || 10);
      }
    }
    if (!wrap) return;
    wrap.textContent = "";
    var keys = Array.isArray(data.keys) ? data.keys : [];
    if (isSandbox) keys = keys.filter(function (k) { return k.plan === "sandbox"; });
    if (!keys.length) {
      wrap.appendChild(mk("p", "", isSandbox ? "No Sandbox key yet. Create one above." : "No API keys yet."));
      return;
    }
    keys.forEach(function (k) {
      var row = mk("div", "dev-sandbox-key");
      var info = mk("div");
      info.appendChild(mk("strong", "", k.label || "API key"));
      info.appendChild(document.createTextNode(" "));
      info.appendChild(mk("code", "", (k.key_prefix || "") + "..."));
      info.appendChild(mk("span", "", " · " + (k.revoked_at ? "Revoked" : "Active") + " · Last used: " + (k.last_used_at ? k.last_used_at.slice(0, 16).replace("T", " ") + " UTC" : "Never")));
      row.appendChild(info);
      if (!k.revoked_at) {
        var btn = mk("button", "dev-copy-btn", "Revoke");
        btn.type = "button";
        btn.addEventListener("click", function () {
          btn.disabled = true;
          apiReq("DELETE", "/business/api-keys/" + encodeURIComponent(k.id))
            .then(function () { setMsg("Key revoked.", false); load(); })
            .catch(function (e) { setMsg(e.message, true); btn.disabled = false; });
        });
        row.appendChild(btn);
      }
      wrap.appendChild(row);
    });
  }

  function load() {
    if (!readToken()) { showSignedOut(); return; }
    apiReq("GET", "/business/api-keys").then(function (data) {
      var out = el("sbx-signedout");
      var inn = el("sbx-signedin");
      if (out) out.hidden = true;
      if (inn) inn.hidden = false;
      render(data);
    }).catch(function (e) {
      if (e.status === 401 || e.status === 403) {
        showSignedOut();
        setMsg(e.status === 401 ? "" : e.message, e.status !== 401);
      } else {
        setMsg(e.message, true);
      }
    });
  }

  function wire() {
    if (!el("sandbox-key")) return;
    var form = el("sbx-create-form");
    if (form) {
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var input = el("sbx-label");
        var label = input ? input.value.trim() : "";
        setMsg("Creating Sandbox key...", false);
        apiReq("POST", "/business/api-keys", { label: label || "Developer Sandbox Key" }).then(function (res) {
          if (input) input.value = "";
          var box = el("sbx-once");
          var val = el("sbx-once-value");
          if (box && val && res.api_key) {
            val.textContent = res.api_key;
            box.hidden = false;
          }
          setMsg("Sandbox key created. Copy it now — it will not be shown again.", false);
          load();
        }).catch(function (e) { setMsg(e.message, true); });
      });
    }
    var copyBtn = el("sbx-once-copy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var val = el("sbx-once-value");
        var text = val ? val.textContent : "";
        if (text && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            copyBtn.textContent = "Copied";
            setTimeout(function () { copyBtn.textContent = "Copy Key"; }, 1800);
          }).catch(function () {});
        }
      });
    }
    var dismiss = el("sbx-once-dismiss");
    if (dismiss) {
      dismiss.addEventListener("click", function () {
        var box = el("sbx-once");
        var val = el("sbx-once-value");
        if (val) val.textContent = "";
        if (box) box.hidden = true;
      });
    }
    load();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
