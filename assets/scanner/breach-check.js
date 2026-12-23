(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev";

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // Email breach form
  var eForm = document.getElementById("breach-email-form");
  var eInput = document.getElementById("breach-email-input");
  var eOut = document.getElementById("breach-email-out");
  var eBtn = document.getElementById("breach-email-btn");

  if (eForm && eInput && eOut) {
    eForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var email = (eInput.value || "").trim();
      if (!email) { eInput.focus(); return; }
      eOut.hidden = false;
      eOut.className = "sc-callout";
      eOut.textContent = "Checking breach index...";
      if (eBtn) eBtn.disabled = true;
      try {
        var r = await fetch(API + "/breach?email=" + encodeURIComponent(email));
        var d = await r.json();
        if (!r.ok || d.error) {
          eOut.className = "sc-callout sc-st-warn";
          eOut.textContent = d.error || "Could not complete lookup.";
        } else if (!d.breached) {
          eOut.className = "sc-callout sc-st-pass";
          eOut.innerHTML = "<strong>No known breaches found</strong> in the checked breach index. Continue using unique passwords and two-factor authentication.";
        } else {
          eOut.className = "sc-callout sc-st-fail";
          var tags = (d.breaches || []).slice(0, 20).map(function (b) { return '<span class="sc-chip">' + esc(b) + '</span>'; }).join(" ");
          eOut.innerHTML = "<strong>Found in " + d.breachCount + " known breach(es):</strong><div class=\"sc-chips\">" + tags + "</div><p class=\"muted\">Change any reused passwords linked to this address and enable app-based 2FA.</p>";
        }
      } catch {
        eOut.className = "sc-callout sc-st-warn";
        eOut.textContent = "Lookup could not be reached. Try again shortly.";
      } finally {
        if (eBtn) eBtn.disabled = false;
      }
    });
  }

  // Client-side SHA-1 HIBP k-anonymity password check
  var pForm = document.getElementById("breach-pass-form");
  var pInput = document.getElementById("breach-pass-input");
  var pOut = document.getElementById("breach-pass-out");
  var pBtn = document.getElementById("breach-pass-btn");

  async function sha1Hex(str) {
    var buf = new TextEncoder().encode(str);
    var hash = await crypto.subtle.digest("SHA-1", buf);
    return Array.from(new Uint8Array(hash)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("").toUpperCase();
  }

  if (pForm && pInput && pOut) {
    pForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var pw = pInput.value || "";
      if (!pw) { pInput.focus(); return; }
      pOut.hidden = false;
      pOut.className = "sc-callout";
      pOut.textContent = "Hashing locally in your browser...";
      if (pBtn) pBtn.disabled = true;
      try {
        var hex = await sha1Hex(pw);
        var prefix = hex.slice(0, 5);
        var suffix = hex.slice(5);
        var r = await fetch(API + "/pwned-range?prefix=" + prefix);
        if (!r.ok) throw new Error("Lookup unavailable");
        var text = await r.text();
        var count = 0;
        text.split(/\r?\n/).forEach(function (line) {
          var parts = line.split(":");
          if (parts[0] && parts[0].trim().toUpperCase() === suffix) {
            count = parseInt(parts[1], 10) || 0;
          }
        });
        if (count > 0) {
          pOut.className = "sc-callout sc-st-fail";
          pOut.innerHTML = "<strong>Password seen " + count.toLocaleString() + " time(s) in leaked password lists.</strong> Do not use this password anywhere; replace it with a unique password from a password manager.";
        } else {
          pOut.className = "sc-callout sc-st-pass";
          pOut.innerHTML = "<strong>Not seen in the checked leaked password range.</strong> Only the 5-character SHA-1 prefix <code>" + prefix + "</code> left your browser.";
        }
      } catch {
        pOut.className = "sc-callout sc-st-warn";
        pOut.textContent = "Password range lookup unavailable. Try again shortly.";
      } finally {
        if (pBtn) pBtn.disabled = false;
      }
    });
  }
})();
