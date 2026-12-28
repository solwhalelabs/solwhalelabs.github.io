(function (root) {
  "use strict";
  function e(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function time(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Nicosia", day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZoneName: "short"
      }).format(d);
    } catch (_) { return d.toISOString(); }
  }
  function icon(status) {
    var path = status === "pass" ? '<path d="m5 12 4 4L19 6"/>' :
      status === "fail" || status === "warn" ? '<path d="M12 7v6m0 4h.01"/><circle cx="12" cy="12" r="9"/>' :
      '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>';
    return '<svg class="shr-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }
  function flag(on, name) {
    return '<span class="shr-flag ' + (on ? "shr-on" : "shr-off") + '">' + (on ? "✓ " : "− ") + e(name) + '</span>';
  }
  function render(s, dossier) {
    if (!s || !Array.isArray(s.checks)) {
      return '<h2 class="shr-title">2FA &amp; Session Hijack Resistance</h2><p>Session details were not returned for this scan. Run the check again to refresh.</p>';
    }
    var cookies = Array.isArray(s.cookies) ? s.cookies : [];
    var html = '<div class="shr-head"><div><p class="shr-eyebrow">Account protection</p><h2 class="shr-title" id="session-resistance-title">2FA &amp; Session Hijack Resistance</h2></div>' +
      '<span class="shr-badge shr-' + e(s.status) + '">' + e(s.label) + '</span></div>';
    html += '<p class="shr-intro">After you sign in, even with 2FA, a website gives your browser a session cookie to remember you. If malware, a harmful extension, or a phishing page copies that cookie, an attacker can replay it on another device and enter the account without your password or 2FA code.</p>';
    html += '<p class="shr-meta"><time datetime="' + e(s.observedAt) + '">' + e(time(s.observedAt)) + '</time> · ' + e(s.method || "GET") + ' ' + e(s.url) + ' · HTTP ' + e(s.httpStatus) + '</p>';
    html += '<ul class="shr-list">' + s.checks.map(function (c) {
      return '<li class="shr-row shr-' + e(c.status) + '">' + icon(c.status) +
        '<div class="shr-content"><div class="shr-row-head"><h3>' + e(c.title) + '</h3><span class="shr-state">' + e(c.label) + '</span></div>' +
        '<p>' + e(c.detail) + '</p>' +
        (c.fix && c.status !== "pass" ? '<p class="shr-fix"><strong>' + (c.status === "info" ? "Optional: " : "Fix: ") + '</strong>' + e(c.fix) + '</p>' : '') +
        '</div></li>';
    }).join("") + '</ul>';
    html += '<p class="shr-scope">' + e(s.scope) + '</p>';
    html += '<details class="shr-details"' + (dossier ? " open" : "") + '><summary>Observed cookies (' + cookies.length + ')' + (dossier ? " and response details" : "") + '</summary>';
    if (cookies.length) {
      html += '<ul class="shr-cookies">' + cookies.map(function (c) {
        var scope = [];
        if (c.domain !== null && c.domain !== undefined) scope.push("Domain=" + c.domain);
        if (c.path !== null && c.path !== undefined) scope.push("Path=" + c.path);
        if (c.partitioned) scope.push("Partitioned");
        var life = c.lifetime;
        if (c.lifetimeSource === "Max-Age") life += " · Max-Age=" + c.maxAge;
        if (c.lifetimeSource === "Expires") life += " · Expires=" + c.expires;
        return '<li><code class="shr-cookie-name">' + e(c.name) + '</code><div class="shr-flags">' +
          flag(c.httpOnly, "HttpOnly") + flag(c.secure, "Secure") +
          flag(c.sameSite === "Strict" || c.sameSite === "Lax", c.sameSite ? "SameSite=" + c.sameSite : "SameSite not set") +
          flag(Boolean(c.prefix && c.prefixValid), c.prefix ? c.prefix : "No protective prefix") +
          '</div><p class="shr-cookie-meta">' + e(life) + (scope.length ? " · " + e(scope.join("; ")) : "") + '</p></li>';
      }).join("") + '</ul>';
    } else {
      html += '<p>No cookies were set by the observed response.</p>';
    }
    var h = s.headers || {};
    var csp = h.contentSecurityPolicy;
    var cspText = "Not present";
    if (csp) {
      var parts = csp.split(";").map(function (x) { return x.trim(); }).filter(Boolean);
      var selected = parts.filter(function (x) { return /^(default-src|script-src|script-src-elem|script-src-attr)(\s|$)/i.test(x); });
      if (!selected.length) selected = parts.filter(function (x) { return /^frame-ancestors(\s|$)/i.test(x); });
      cspText = (selected.length ? selected : parts).join("; ");
      // Describe script permissions without changing the meaning of the observed policy.
      cspText = cspText.replace(/'unsafe-inline'/gi, "[inline scripts allowed]")
        .replace(/'unsafe-eval'/gi, "[dynamic code execution allowed]");
    } else if (s.cspSource === "meta") {
      cspText = "Not present as a response header; declared in the page markup";
    }
    if (dossier) {
      html += '<dl class="shr-headers">' +
        '<div><dt>Content-Security-Policy' + (csp ? ' (script-related directives)' : '') + '</dt><dd><code>' + e(cspText) + '</code></dd></div>' +
        '<div><dt>Strict-Transport-Security</dt><dd><code>' + e(h.strictTransportSecurity || "Not present") + '</code></dd></div>' +
        '<div><dt>Sec-Session-Registration</dt><dd><code>' + e(h.secSessionRegistration || "Not present") + '</code></dd></div>' +
        '<div><dt>Secure-Session-Registration</dt><dd><code>' + e(h.secureSessionRegistration || "Not present") + '</code></dd></div>' +
        '</dl>';
    }
    html += '<p class="shr-note">Cookie values are never displayed or stored. Minus signs mark attributes that were absent or do not restrict cross-site use.</p></details>';
    html += '<p class="shr-note">If you suspect a stolen session, sign out of all devices and revoke active sessions from the affected service. This passive snapshot does not test the sign-in or 2FA process itself.</p>';
    return html;
  }
  root.SWLSessionResistance = {
    render: render,
    mount: function (id, s) {
      var el = document.getElementById(id);
      if (el) el.innerHTML = render(s, false);
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
