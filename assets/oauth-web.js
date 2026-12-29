/* SolWhale Labs website sign-in: Google, GitHub (OAuth 2.0 + PKCE) and Passkey via auth.solwhalelabs.com.
 * DOM builders only: no innerHTML, no inline styles. */
(function () {
  "use strict";

  var API = "https://auth.solwhalelabs.com";
  var TOKEN_KEY = "swl_auth_token";
  var PKCE_KEY = "swl_oauth_pkce";
  var NEXT_KEY = "swl_oauth_next";

  function b64url(buf) {
    var bytes = new Uint8Array(buf);
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlToBytes(str) {
    var s = String(str).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function randomUrlSafe(n) {
    var a = new Uint8Array(n);
    window.crypto.getRandomValues(a);
    return b64url(a);
  }
  function sha256(text) {
    return window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  }
  function safeNext(v) {
    // Same strict same-origin relative-path guard as assets/auth.js.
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
  function saveToken(tok) {
    try { window.localStorage.setItem(TOKEN_KEY, tok); } catch (_) {}
  }
  function statusEl() {
    return document.getElementById("oauth-status") || document.getElementById("login-status") || document.getElementById("cm-auth-status");
  }
  function setStatus(msg, kind) {
    var el = statusEl();
    if (!el) return;
    el.textContent = msg || "";
    el.classList.remove("is-ok", "is-err");
    if (kind === "ok") el.classList.add("is-ok");
    if (kind === "err") el.classList.add("is-err");
  }
  function readNext() {
    var n = null;
    try { n = safeNext(window.sessionStorage.getItem(NEXT_KEY)); window.sessionStorage.removeItem(NEXT_KEY); } catch (_) {}
    return n;
  }
  function finish(next) {
    var dest = next || "/account/";
    window.location.replace(dest);
  }

  function startOauth(provider, btn) {
    if (!window.crypto || !window.crypto.subtle) {
      setStatus("This browser cannot start sign-in.", "err");
      return;
    }
    if (btn) btn.disabled = true;
    setStatus("Opening " + (provider === "google" ? "Google" : "GitHub") + "\u2026", "");
    var verifier = randomUrlSafe(48);
    var state = randomUrlSafe(24);
    var next = safeNext(new URLSearchParams(window.location.search).get("next"));
    sha256(verifier).then(function (digest) {
      try {
        window.sessionStorage.setItem(PKCE_KEY, JSON.stringify({ v: verifier, s: state, p: provider }));
        if (next) window.sessionStorage.setItem(NEXT_KEY, next);
        else window.sessionStorage.removeItem(NEXT_KEY);
      } catch (_) {}
      var back = "https://solwhalelabs.com/login/";
      var u = API + "/v1/auth/oauth/" + provider + "/start" +
        "?redirect_uri=" + encodeURIComponent(back) +
        "&state=" + encodeURIComponent(state) +
        "&code_challenge=" + encodeURIComponent(b64url(digest)) +
        "&code_challenge_method=S256";
      window.location.assign(u);
    }).catch(function () {
      if (btn) btn.disabled = false;
      setStatus("Could not start sign-in. Please try again.", "err");
    });
  }

  function handleReturn() {
    var params = new URLSearchParams(window.location.search);
    var code = params.get("code");
    var err = params.get("error");
    if (!code && !err) return false;
    var saved = null;
    try { saved = JSON.parse(window.sessionStorage.getItem(PKCE_KEY) || "null"); } catch (_) {}
    try { window.sessionStorage.removeItem(PKCE_KEY); } catch (_) {}
    try { window.history.replaceState({}, document.title, window.location.pathname); } catch (_) {}
    if (err) {
      readNext();
      setStatus(err === "cancelled" ? "Sign-in was cancelled." : "Sign-in did not finish. Please try again.", "err");
      return true;
    }
    var returnedState = params.get("state") || "";
    if (!saved || !saved.v || !saved.s || saved.s !== returnedState) {
      readNext();
      setStatus("Sign-in did not finish. Please try again.", "err");
      return true;
    }
    setStatus("Signing you in\u2026", "");
    fetch(API + "/v1/auth/oauth/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ code: code, code_verifier: saved.v, state: saved.s }),
    })
      .then(function (res) { return res.json().then(function (d) { return { ok: res.ok, data: d }; }); })
      .then(function (out) {
        if (out.ok && out.data && out.data.ok && typeof out.data.token === "string") {
          saveToken(out.data.token);
          var u = out.data.user;
          if (u && (u.needs_email || !u.email) && typeof window.prompt === "function") {
            var em = window.prompt("Optional: enter your email to link your account (leave blank to skip):");
            if (em && em.trim()) {
              var cleanEmail = em.trim();
              setStatus("Sending 6-digit verification code…", "");
              fetch(API + "/auth/complete-email", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Accept: "application/json",
                  Authorization: "Bearer " + out.data.token,
                },
                body: JSON.stringify({ email: cleanEmail }),
              })
                .then(function (r) { return r.json(); })
                .then(function (step1) {
                  if (step1 && step1.verification_required) {
                    var otp = window.prompt("Enter the 6-digit code sent to " + cleanEmail + ":");
                    if (otp && otp.trim()) {
                      return fetch(API + "/auth/complete-email", {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          Accept: "application/json",
                          Authorization: "Bearer " + out.data.token,
                        },
                        body: JSON.stringify({ email: cleanEmail, code: otp.trim() }),
                      });
                    }
                  }
                })
                .catch(function () {})
                .finally(function () { finish(readNext()); });
              return;
            }
          }
          finish(readNext());
          return;
        }
        readNext();
        setStatus((out.data && out.data.error) || "Sign-in did not finish. Please try again.", "err");
      })
      .catch(function () {
        readNext();
        setStatus("Could not reach the sign-in service. Please try again.", "err");
      });
    return true;
  }

  function signInWithPasskey(btn) {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      setStatus("Passkeys are not supported in this browser.", "err");
      return;
    }
    btn.disabled = true;
    setStatus("Waiting for your passkey\u2026", "");
    fetch(API + "/auth/passkey/login/options", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: "{}",
    })
      .then(function (res) { return res.json(); })
      .then(function (opts) {
        if (!opts || !opts.challenge) throw new Error("options");
        return navigator.credentials.get({
          publicKey: {
            challenge: b64urlToBytes(opts.challenge),
            rpId: opts.rpId || "solwhalelabs.com",
            timeout: opts.timeout || 60000,
            userVerification: opts.userVerification || "required",
          },
        });
      })
      .then(function (cred) {
        if (!cred) throw new Error("cancelled");
        var body = {
          id: cred.id,
          rawId: b64url(cred.rawId),
          type: cred.type,
          response: {
            clientDataJSON: b64url(cred.response.clientDataJSON),
            authenticatorData: b64url(cred.response.authenticatorData),
            signature: b64url(cred.response.signature),
            userHandle: cred.response.userHandle ? b64url(cred.response.userHandle) : null,
          },
        };
        return fetch(API + "/auth/passkey/login/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body),
        }).then(function (res) { return res.json().then(function (d) { return { ok: res.ok, data: d }; }); });
      })
      .then(function (out) {
        btn.disabled = false;
        if (out.ok && out.data && out.data.ok && typeof out.data.token === "string") {
          saveToken(out.data.token);
          setStatus("Signed in.", "ok");
          finish(safeNext(new URLSearchParams(window.location.search).get("next")));
          return;
        }
        setStatus((out.data && out.data.error) || "Passkey could not be verified.", "err");
      })
      .catch(function (e) {
        btn.disabled = false;
        if (e && (e.name === "NotAllowedError" || e.message === "cancelled")) {
          setStatus("Passkey sign-in was cancelled.", "err");
        } else {
          setStatus("Passkey sign-in did not finish. Please try again.", "err");
        }
      });
  }

  function init() {
    var buttons = document.querySelectorAll("[data-oauth]");
    for (var i = 0; i < buttons.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () {
          var p = btn.getAttribute("data-oauth");
          if (p === "passkey") signInWithPasskey(btn);
          else if (p === "google" || p === "github") startOauth(p, btn);
        });
      })(buttons[i]);
    }
    if (buttons.length) handleReturn();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
