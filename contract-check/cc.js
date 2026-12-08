/* Contract Check request form (Quick and Standard; Custom is quoted by email).
 * Uses window.SWLOrder (from /assets/checkout/order-form.js) for the API call and the
 * checkout panel. Every field is validated again by the order service; this file only helps the
 * buyer fix mistakes before sending.
 */
(function () {
  "use strict";
  var O = window.SWLOrder;
  var T = window.SWLTurnstile;   // from turnstile.js; absent or without a site key: no widget
  function $(id) { return document.getElementById(id); }
  var REPO_MAX = 2048, NOTES_MAX = 4000;
  var cfg = null;

  function setErr(id, t) {
    var e = $(id + "-err"), i = $(id);
    if (e) e.textContent = t || "";
    if (i && i.setAttribute) { if (t) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid"); }
    return !t;
  }
  function msg(node, t, kind) { node.textContent = t || ""; node.className = "msg" + (kind === "err" ? " err" : kind === "ok" ? " ok" : ""); }
  function validRepo(v) {
    if (!v || v.length > REPO_MAX || /[\s\x00-\x1f\x7f]/.test(v)) return false;
    if (/^0x[0-9a-fA-F]{40}$/.test(v)) return true;
    if (O && O.isPubkey(v)) return true;
    if (!/^https:\/\//.test(v)) return false;
    try { var u = new URL(v); return u.protocol === "https:" && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) && !u.username && !u.password; }
    catch (e) { return false; }
  }
  function tierTerms(tier) {
    var t = cfg && (cfg.tiers || []).filter(function (x) { return x.tier === tier; })[0];
    return t ? t.refund_terms : null;
  }
  function radio(name) { var r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ""; }

  function validate() {
    var repo = $("cc-repo").value.trim(), email = $("cc-email").value.trim();
    var notes = $("cc-notes").value, ok = true;
    ok = setErr("cc-repo", validRepo(repo) ? "" : "Enter a https repository URL, an EVM address (0x plus 40 hex characters) or a Solana address.") && ok;
    var tier = radio("tier");
    var te = $("cc-tier-err"); te.textContent = tier ? "" : "Choose Quick or Standard."; ok = !!tier && ok;
    ok = setErr("cc-email", email.length <= 254 && O.EMAIL_RE.test(email) ? "" : "Enter a valid email address. The report is sent there.") && ok;
    ok = setErr("cc-notes", notes.length <= NOTES_MAX ? "" : "Notes can be up to 4000 characters.") && ok;
    ok = setErr("cc-disclaimer", $("cc-disclaimer").checked ? "" : "Please tick the box to accept the Contract Check terms.") && ok;
    return ok ? { repo_or_address: repo, tier: tier, contact_email: email, notes: notes.trim() || null,
      registry_opt_in: false, accept_disclaimer: true } : null;
  }
  function firstInvalid(form) { var i = form.querySelector('[aria-invalid="true"]'); if (i) i.focus(); }
  function nextText(email) {
    return "We confirm the payment once it is final on-chain and matched to your request, then email \u201cstarted\u201d to " + email +
      ". The delivery clock starts then. Your report is emailed to that address. This page does not need to stay open.";
  }

  var form = $("cc-form");
  var locked = false;
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var m = $("cc-msg");
    if (!O) { msg(m, "The checkout could not load. Refresh the page and try again.", "err"); return; }
    var body = validate();
    if (!body) { msg(m, "Please fix the marked fields.", "err"); firstInvalid(form); return; }
    body.currency = "USDC";
    body.website = $("cc-website").value;
    if (T && T.pending(form)) { msg(m, "Please complete the check above the button, then continue.", "err"); return; }
    body.turnstile_token = O.turnstileToken(form);
    if (O.clientNonce) body.client_nonce = O.clientNonce;   // one ID per page load, so a repeat is recognised
    var btn = $("cc-submit"); if (locked || btn.disabled) return; btn.disabled = true; msg(m, "Sending\u2026");
    O.post("/contract-check", body).then(function (r) {
      if (!r.ok) {
        if (r.body && r.body.field) {
          var map = { repo_or_address: "cc-repo", contact_email: "cc-email", notes: "cc-notes", accept_disclaimer: "cc-disclaimer" };
          if (map[r.body.field]) setErr(map[r.body.field], r.body.message);
        }
        throw r;
      }
      msg(m, "");
      O.checkout(r.body, { terms: r.body.refund_terms || tierTerms(body.tier), next: nextText(body.contact_email) });
      form.classList.add("oc-form-done");
      locked = true;   // payment details are showing: one order per page load, the button stays disabled
    }).catch(function (r) { msg(m, O.fail(r), "err"); }).then(function () { if (!locked) btn.disabled = false; });
  });

  if (T) T.mount($("cc-turnstile"));
  fetch("config.json", { credentials: "omit" }).then(function (r) { return r.json(); }).then(function (c) { cfg = c; }).catch(function () {});
})();
