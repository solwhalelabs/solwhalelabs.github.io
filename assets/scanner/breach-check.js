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

})();
