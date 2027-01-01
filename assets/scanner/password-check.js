/* SolWhale Labs Password Breach Check. The password and full hash stay in this browser.
 * Only the first five hex characters of the SHA-1 hash are sent to Pwned Passwords. */
(function (root) {
  "use strict";

  var API = "https://api.pwnedpasswords.com/range/";

  async function splitHash(password) {
    var bytes = new TextEncoder().encode(password);
    try {
      var digest = await root.crypto.subtle.digest("SHA-1", bytes);
      var hex = Array.from(new Uint8Array(digest), function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("").toUpperCase();
      return { prefix: hex.slice(0, 5), suffix: hex.slice(5) };
    } finally {
      bytes.fill(0);
    }
  }

  function findCount(body, suffix) {
    if (typeof body !== "string") throw new Error("Invalid response");
    var wanted = suffix.toUpperCase();
    var lines = body.split(/\r?\n/);
    var count = 0;
    var entries = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var m = /^([0-9A-Fa-f]{35}):(\d+)$/.exec(line);
      if (!m) throw new Error("Invalid response");
      entries++;
      var n = Number(m[2]);
      if (!Number.isSafeInteger(n)) throw new Error("Invalid response");
      // Padding entries have a count of zero and are not real matches.
      if (m[1].toUpperCase() === wanted && n > 0) count = n;
    }
    if (!entries) throw new Error("Invalid response");
    return count;
  }

  async function lookup(password, signal) {
    var parts = await splitHash(password);
    parts.prefix = /^[0-9A-F]{5}$/.test(parts.prefix) ? parts.prefix : "";
    if (!parts.prefix) throw new Error("Hashing failed");
    if (signal && signal.aborted) throw new DOMException("Aborted", "AbortError");
    var res = await root.fetch(API + parts.prefix, {
      method: "GET",
      headers: { "Add-Padding": "true" },
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: signal
    });
    if (!res.ok) throw new Error("Service unavailable");
    var body = await res.text();
    return findCount(body, parts.suffix);
  }

  function strengthHint(password) {
    if (!password) return "";
    var len = Array.from(password).length;
    var classes = [];
    if (/\p{Ll}/u.test(password)) classes.push("lowercase");
    if (/\p{Lu}/u.test(password)) classes.push("uppercase");
    if (/\p{N}/u.test(password)) classes.push("numbers");
    if (/[^\p{L}\p{N}]/u.test(password)) classes.push("symbols or spaces");
    var unique = new Set(Array.from(password)).size;
    var label;
    if (len < 8 || unique < 5) label = "Weak";
    else if (len < 12) label = classes.length >= 3 ? "Fair" : "Weak";
    else if (len < 16) label = classes.length >= 3 ? "Good" : "Fair";
    else label = classes.length >= 3 || (classes.length >= 2 && unique >= 10) ? "Strong" : "Good";
    return "Strength hint: " + label + " \u00b7 " + len + (len === 1 ? " character" : " characters") +
      (classes.length ? " \u00b7 " + classes.join(", ") : "") +
      (len < 15 ? ". Aim for 15 or more characters, or a long passphrase." : ".");
  }

  var api = { splitHash: splitHash, findCount: findCount, lookup: lookup, strengthHint: strengthHint };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  function init() {
    var form = document.getElementById("pw-form");
    if (!form) return;
    var input = document.getElementById("pw-input");
    var toggle = document.getElementById("pw-toggle");
    var clear = document.getElementById("pw-clear");
    var submit = document.getElementById("pw-btn");
    var hint = document.getElementById("pw-hint");
    var status = document.getElementById("pw-status");
    var error = document.getElementById("pw-error");
    var result = document.getElementById("pw-results");
    var badge = document.getElementById("pw-badge");
    var title = document.getElementById("pw-title");
    var detail = document.getElementById("pw-detail");
    var controller = null;
    var generation = 0;

    function showMessage(el, text) {
      el.textContent = text;
      el.hidden = !text;
    }

    function resetOutput() {
      generation++;
      if (controller) { controller.abort(); controller = null; }
      submit.disabled = false;
      showMessage(status, "");
      showMessage(error, "");
      result.hidden = true;
      result.removeAttribute("data-state");
      badge.textContent = "";
      title.textContent = "";
      detail.textContent = "";
    }

    function setVisible(visible) {
      input.type = visible ? "text" : "password";
      toggle.textContent = visible ? "Hide" : "Show";
      toggle.setAttribute("aria-label", visible ? "Hide password" : "Show password");
    }

    function clearAll() {
      resetOutput();
      input.value = "";
      showMessage(hint, "");
      setVisible(false);
    }

    toggle.addEventListener("click", function () {
      setVisible(input.type === "password");
    });

    clear.addEventListener("click", function () {
      clearAll();
      input.focus();
    });

    input.addEventListener("input", function () {
      resetOutput();
      showMessage(hint, strengthHint(input.value));
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      resetOutput();
      var password = input.value;
      if (!password) {
        showMessage(error, "Enter a password to check.");
        input.focus();
        return;
      }
      if (!root.crypto || !root.crypto.subtle) {
        showMessage(error, "This browser cannot hash passwords on this page. Open the HTTPS version of the site in an up-to-date browser.");
        return;
      }
      if (root.navigator && root.navigator.onLine === false) {
        showMessage(error, "You appear to be offline. Reconnect to the internet and try again.");
        return;
      }

      var current = generation;
      var ctrl = new AbortController();
      controller = ctrl;
      var timedOut = false;
      var timer = setTimeout(function () { timedOut = true; ctrl.abort(); }, 12000);
      submit.disabled = true;
      showMessage(status, "Checking\u2026");
      try {
        var pending = lookup(password, ctrl.signal);
        password = "";
        var count = await pending;
        if (current !== generation) return;
        showMessage(status, "");
        if (count > 0) {
          result.setAttribute("data-state", "fail");
          badge.textContent = "Fail";
          title.textContent = "Found " + count.toLocaleString("en-US") + (count === 1 ? " time" : " times") + " in known breach corpora";
          detail.textContent = "This password is exposed. Replace it on every account where you use it with a unique password generated by a password manager.";
        } else {
          result.setAttribute("data-state", "pass");
          badge.textContent = "Pass";
          title.textContent = "Not found";
          detail.textContent = "This password does not appear in the known breach data checked. Use a different password for every account, because breach data changes over time.";
        }
        result.hidden = false;
      } catch (err) {
        if (current !== generation) return;
        showMessage(status, "");
        if (timedOut) {
          showMessage(error, "The check timed out. Your password was not checked; please try again.");
        } else if (root.navigator && root.navigator.onLine === false) {
          showMessage(error, "You appear to be offline. Reconnect to the internet and try again.");
        } else {
          showMessage(error, "Could not reach the password breach service, or it returned an unexpected response. Your password was not checked; please try again in a moment.");
        }
      } finally {
        clearTimeout(timer);
        if (current === generation) {
          controller = null;
          submit.disabled = false;
        }
      }
    });

    // Do not leave the password in the page when navigating away or returning through history.
    window.addEventListener("pagehide", clearAll);
    window.addEventListener("pageshow", function () {
      showMessage(hint, strengthHint(input.value));
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof window !== "undefined" ? window : globalThis);
