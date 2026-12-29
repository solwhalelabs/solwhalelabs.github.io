/* SolWhale Labs passwordless magic-link client (no innerHTML, no inline styles). */
(function () {
  "use strict";

  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev";
  var SESSION_KEY = "swl_auth_session";
  var SCANS_KEY = "sw_recent_scans";

  function readSession() {
    try {
      var raw = window.sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || typeof s.token !== "string" || typeof s.email !== "string") return null;
      if (s.expiresAt && Date.parse(s.expiresAt) <= Date.now()) {
        window.sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      return s;
    } catch (_) {
      return null;
    }
  }

  function writeSession(email, token, expiresAt) {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        email: email,
        token: token,
        expiresAt: expiresAt || null,
      }));
    } catch (_) {}
  }

  function clearSession() {
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  function setStatus(el, msg, kind) {
    if (!el) return;
    el.textContent = msg || "";
    el.classList.remove("is-ok", "is-err");
    if (kind === "ok") el.classList.add("is-ok");
    if (kind === "err") el.classList.add("is-err");
  }

  var APP_TOKEN_KEY = "swl_auth_token";
  var APP_API = "https://auth.solwhalelabs.com";

  function readAppToken() {
    try {
      return window.localStorage.getItem(APP_TOKEN_KEY) || window.sessionStorage.getItem(APP_TOKEN_KEY) || null;
    } catch (_) {
      return null;
    }
  }

  function clearAppToken() {
    try { window.localStorage.removeItem(APP_TOKEN_KEY); } catch (_) {}
    try { window.sessionStorage.removeItem(APP_TOKEN_KEY); } catch (_) {}
  }

  function appUserLabel(user) {
    if (!user) return "Signed in";
    if (user.email) return user.email;
    if (user.x_username) return "@" + user.x_username;
    return "Signed in";
  }

  function updateHeaderPill() {
    var pill = document.querySelector(".hv4-signin");
    if (!pill) return;
    var s = readSession();
    if (!s && readAppToken()) {
      pill.textContent = "Account";
      pill.setAttribute("href", "/account/");
      return;
    }
    if (s) {
      pill.textContent = "Account";
      pill.setAttribute("href", "/account/");
    }
  }

  var NEXT_KEY = "swl_auth_next";

  // Strict same-origin relative path: starts with exactly one "/", no backslashes,
  // no control chars/whitespace, and resolves to this origin.
  function safeNext(v) {
    if (typeof v !== "string" || !v || v.length > 512) return null;
    if (!/^\/(?!\/)[^\r\n]*$/.test(v)) return null;
    if (/[\\\s\u0000-\u001f\u007f]/.test(v)) return null;
    var decoded = v;
    try { decoded = decodeURIComponent(v); } catch (_) { return null; }
    if (/^\/[\/\\]/.test(decoded) || /[\\\u0000-\u001f\u007f]/.test(decoded)) return null;
    try {
      var u = new URL(v, window.location.origin);
      if (u.origin !== window.location.origin) return null;
      if (!/^\/(?!\/)/.test(u.pathname)) return null;
      return u.pathname + u.search + u.hash;
    } catch (_) {
      return null;
    }
  }

  function storeNext(n) {
    try {
      if (n) window.sessionStorage.setItem(NEXT_KEY, n);
      else window.sessionStorage.removeItem(NEXT_KEY);
    } catch (_) {}
  }

  function storedNext() {
    try { return safeNext(window.sessionStorage.getItem(NEXT_KEY)); } catch (_) { return null; }
  }

  function destinationAfterSignIn(urlNext) {
    var n = safeNext(urlNext) || storedNext();
    storeNext(null);
    return n || "/account/";
  }

  function initLoginPage() {
    var form = document.getElementById("login-form");
    if (!form) return;
    var input = document.getElementById("login-email");
    var submitBtn = document.getElementById("login-submit");
    var statusEl = document.getElementById("login-status");

    var params = new URLSearchParams(window.location.search);
    var urlToken = params.get("token");
    var urlNext = params.get("next");
    if (urlToken) {
      var tokenNext = safeNext(urlNext);
      try {
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch (_) {}
      setStatus(statusEl, "Signing you in...", "");
      if (submitBtn) submitBtn.disabled = true;
      fetch(API + "/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: urlToken }),
      })
        .then(function (res) {
          return res.json().then(function (data) { return { ok: res.ok, data: data }; });
        })
        .then(function (out) {
          if (out.ok && out.data && out.data.ok && out.data.sessionToken) {
            writeSession(out.data.email, out.data.sessionToken, out.data.expiresAt);
            window.location.replace(destinationAfterSignIn(tokenNext || (out.data && out.data.next)));
            return;
          }
          setStatus(
            statusEl,
            (out.data && out.data.error) || "This sign-in link is invalid or has expired. Request a new one.",
            "err"
          );
          if (submitBtn) submitBtn.disabled = false;
        })
        .catch(function () {
          setStatus(statusEl, "Could not reach the sign-in service. Please try again.", "err");
          if (submitBtn) submitBtn.disabled = false;
        });
      return;
    }

    var pageNext = safeNext(urlNext);
    if (pageNext) storeNext(pageNext);
    else if (urlNext) storeNext(null);

    var existing = readSession();
    if (!existing && readAppToken() && !new URLSearchParams(window.location.search).get("code")) {
      window.location.replace(pageNext || "/account/");
      return;
    }
    if (existing) {
      if (pageNext) {
        storeNext(null);
        window.location.replace(pageNext);
        return;
      }
      setStatus(statusEl, "Signed in as " + existing.email + ". Open /account/ to view your portal.", "ok");
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = (input && input.value ? input.value : "").trim().toLowerCase();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        setStatus(statusEl, "Enter a valid email address.", "err");
        if (input) input.focus();
        return;
      }
      if (submitBtn) submitBtn.disabled = true;
      setStatus(statusEl, "Sending sign-in link...", "");

      fetch(API + "/auth/request-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pageNext ? { email: email, next: pageNext } : { email: email }),
      })
        .then(function (res) {
          return res.json().then(function (data) { return { ok: res.ok, data: data }; });
        })
        .then(function (out) {
          if (out.ok && out.data && out.data.ok) {
            setStatus(statusEl, out.data.message || "Check your email for your sign-in link.", "ok");
          } else {
            setStatus(statusEl, (out.data && out.data.error) || "Could not send sign-in link. Please try again.", "err");
          }
        })
        .catch(function () {
          setStatus(statusEl, "Could not reach the sign-in service. Please try again.", "err");
        })
        .finally(function () {
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  }

  function formatScanDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toISOString().slice(0, 10);
  }

  function renderRecentScans(container) {
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);

    var scans = [];
    try {
      var raw = window.localStorage.getItem(SCANS_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) scans = parsed.slice(0, 8);
    } catch (_) {
      scans = [];
    }

    if (scans.length === 0) {
      var empty = document.createElement("div");
      empty.className = "hv4-empty";
      var p = document.createElement("span");
      p.textContent = "Nothing here yet.";
      var link = document.createElement("a");
      link.className = "hv4-inline-link";
      link.href = "/website-scanner/";
      link.textContent = "Scan a website \u2192";
      empty.appendChild(p);
      empty.appendChild(link);
      container.appendChild(empty);
      return;
    }

    var ul = document.createElement("ul");
    ul.className = "hv4-account-list";
    scans.forEach(function (item) {
      if (!item || typeof item.url !== "string") return;
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.className = "hv4-account-row";
      a.href = "/website-scanner/?url=" + encodeURIComponent(item.url);

      var left = document.createElement("span");
      var title = document.createElement("strong");
      title.textContent = item.url;
      var sub = document.createElement("small");
      var dt = formatScanDate(item.scannedAt);
      sub.textContent = dt ? ("Scanned " + dt) : "Saved in this browser";
      left.appendChild(title);
      left.appendChild(sub);

      var meta = document.createElement("span");
      meta.className = "hv4-account-meta";
      var dot = document.createElement("span");
      dot.className = "hv4-dot" + (item.grade === "A" || item.grade === "B" ? " hv4-dot-live" : "");
      dot.setAttribute("aria-hidden", "true");
      var grade = document.createElement("span");
      grade.textContent = item.grade ? ("Grade " + item.grade) : "View";
      var arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "\u2192";
      meta.appendChild(dot);
      meta.appendChild(grade);
      meta.appendChild(arrow);

      a.appendChild(left);
      a.appendChild(meta);
      li.appendChild(a);
      ul.appendChild(li);
    });
    container.appendChild(ul);
  }

  function initAccountPage() {
    var portalEl = document.getElementById("account-portal");
    var signedOutEl = document.getElementById("account-signedout");
    if (!portalEl || !signedOutEl) return;

    var emailEl = document.getElementById("account-email");
    var signOutBtn = document.getElementById("account-signout");
    var scansWrap = document.getElementById("account-scans");

    function showSignedOut() {
      portalEl.hidden = true;
      signedOutEl.hidden = false;
    }

    function showSignedIn(email) {
      if (emailEl) emailEl.textContent = email;
      signedOutEl.hidden = true;
      portalEl.hidden = false;
      renderRecentScans(scansWrap);
    }

    var session = readSession();
    if (!session) {
      var appToken = readAppToken();
      if (!appToken) {
        showSignedOut();
        return;
      }
      showSignedIn("Signed in");
      if (signOutBtn) {
        signOutBtn.addEventListener("click", function () {
          signOutBtn.disabled = true;
          fetch(APP_API + "/auth/logout", {
            method: "POST",
            headers: { Authorization: "Bearer " + appToken, Accept: "application/json" },
          }).catch(function () {}).finally(function () {
            clearAppToken();
            window.location.replace("/login/");
          });
        });
      }
      fetch(APP_API + "/auth/me", {
        method: "GET",
        headers: { Authorization: "Bearer " + appToken, Accept: "application/json" },
      })
        .then(function (res) {
          if (res.status === 401) {
            clearAppToken();
            showSignedOut();
            return null;
          }
          return res.json();
        })
        .then(function (data) {
          if (data && data.ok && data.user && emailEl) emailEl.textContent = appUserLabel(data.user);
        })
        .catch(function () {});
      return;
    }

    showSignedIn(session.email);

    if (signOutBtn) {
      signOutBtn.addEventListener("click", function () {
        signOutBtn.disabled = true;
        fetch(API + "/auth/logout", {
          method: "POST",
          headers: { Authorization: "Bearer " + session.token },
        }).catch(function () {}).finally(function () {
          clearSession();
          window.location.replace("/login/");
        });
      });
    }

    fetch(API + "/auth/me", {
      method: "GET",
      headers: { Authorization: "Bearer " + session.token },
    })
      .then(function (res) {
        if (res.status === 401) {
          clearSession();
          showSignedOut();
          return null;
        }
        return res.json();
      })
      .then(function (data) {
        if (data && data.ok && data.email && emailEl) {
          emailEl.textContent = data.email;
        }
      })
      .catch(function () {});
  }

  updateHeaderPill();
  initLoginPage();
  initAccountPage();
})();
