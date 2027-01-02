/* SolWhale Business Workspace — Self-Serve API Keys (Tool 16) */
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
      var t = localStorage.getItem("swl_auth_token") || sessionStorage.getItem("swl_auth_token");
      if (t) return t;
    } catch (_) {}
    return "";
  }

  function apiReq(method, path, body) {
    var tok = readToken();
    var opts = {
      method: method,
      headers: { Accept: "application/json" },
    };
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

  function setMsg(text, isErr) {
    var m = el("ak-msg");
    if (!m) return;
    m.textContent = text || "";
    m.className = "bw-msg" + (isErr ? " bw-val-bad" : "");
  }

  function renderKeys(data) {
    var meta = el("ak-meta");
    if (meta && data) {
      meta.textContent = "Plan: " + String(data.plan || "business").toUpperCase() +
        " · Rate limit: " + (data.rate_limit_rpm || 60) + " req/min · Active keys: " +
        (data.active_count || 0) + "/" + (data.max_active_keys || 10);
    }
    var wrap = el("ak-table-wrap");
    if (!wrap) return;
    wrap.textContent = "";
    var keys = (data && Array.isArray(data.keys)) ? data.keys : [];
    if (!keys.length) {
      wrap.appendChild(mk("p", "bw-sub", "No API keys created yet. Generate your first key above to call https://api.solwhalelabs.com/v1/*."));
      return;
    }
    var tbl = mk("table", "bw-table");
    var thead = mk("thead");
    var hr = mk("tr");
    ["Label", "Key Prefix", "Plan", "Created", "Last Used", "Status", "Action"].forEach(function (h) {
      hr.appendChild(mk("th", "", h));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);

    var tbody = mk("tbody");
    keys.forEach(function (k) {
      var tr = mk("tr");
      tr.appendChild(mk("td", "", k.label));
      var prefTd = mk("td");
      prefTd.appendChild(mk("code", "", k.key_prefix + "..."));
      tr.appendChild(prefTd);
      tr.appendChild(mk("td", "", String(k.plan || "").toUpperCase()));
      tr.appendChild(mk("td", "", k.created_at ? k.created_at.slice(0, 16).replace("T", " ") + " UTC" : "—"));
      tr.appendChild(mk("td", "", k.last_used_at ? k.last_used_at.slice(0, 16).replace("T", " ") + " UTC" : "Never"));
      tr.appendChild(mk("td", k.revoked_at ? "bw-val-bad" : "bw-val-ok", k.revoked_at ? "Revoked" : "Active"));
      var actTd = mk("td");
      if (!k.revoked_at) {
        var btn = mk("button", "bw-btn bw-btn-ghost bw-btn-sm", "Revoke");
        btn.type = "button";
        btn.addEventListener("click", function () {
          btn.disabled = true;
          apiReq("DELETE", "/business/api-keys/" + encodeURIComponent(k.id))
            .then(function () { setMsg("Key revoked immediately.", false); loadKeys(); })
            .catch(function (e) { setMsg(e.message, true); btn.disabled = false; });
        });
        actTd.appendChild(btn);
      } else {
        actTd.textContent = "—";
      }
      tr.appendChild(actTd);
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    wrap.appendChild(tbl);
  }

  function loadKeys() {
    if (!readToken()) return;
    apiReq("GET", "/business/api-keys")
      .then(renderKeys)
      .catch(function (e) { setMsg(e.message, true); });
  }

  function wire() {
    var form = el("ak-create-form");
    if (form) {
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        var input = el("ak-label");
        var label = input ? input.value.trim() : "";
        setMsg("Creating API key...", false);
        apiReq("POST", "/business/api-keys", { label: label || "API Key" })
          .then(function (res) {
            if (input) input.value = "";
            var box = el("ak-once-box");
            var val = el("ak-once-value");
            if (box && val && res.api_key) {
              val.textContent = res.api_key;
              box.hidden = false;
            }
            setMsg("API key created. Copy it now — it will not be shown again.", false);
            loadKeys();
          })
          .catch(function (e) { setMsg(e.message, true); });
      });
    }

    var copyBtn = el("ak-once-copy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var val = el("ak-once-value");
        var text = val ? val.textContent : "";
        if (text && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            copyBtn.textContent = "Copied";
            setTimeout(function () { copyBtn.textContent = "Copy Key"; }, 1800);
          }).catch(function () {});
        }
      });
    }

    var dismissBtn = el("ak-once-dismiss");
    if (dismissBtn) {
      dismissBtn.addEventListener("click", function () {
        var box = el("ak-once-box");
        var val = el("ak-once-value");
        if (val) val.textContent = "";
        if (box) box.hidden = true;
      });
    }

    var tabBtn = document.querySelector('.bw-tab[data-tab="api-keys"]');
    if (tabBtn) {
      tabBtn.addEventListener("click", loadKeys);
    }

    if (window.location.hash === "#api-keys" && tabBtn) {
      setTimeout(function () { tabBtn.click(); }, 120);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wire);
  } else {
    wire();
  }
})();
