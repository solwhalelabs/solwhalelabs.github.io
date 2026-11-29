/* Contract Check request form and Custom quote acceptance.
 * Uses window.SWLOrder (from /solwhale-watch-pay/assets/order-form.js) for the API call and the
 * checkout panel. Every field is validated again by the order service; this file only helps the
 * buyer fix mistakes before sending.
 */
(function () {
  "use strict";
  var O = window.SWLOrder;
  var T = window.SWLTurnstile;   // from turnstile.js; absent or without a site key: no widget
  function $(id) { return document.getElementById(id); }
  var REPO_MAX = 2048, NOTES_MAX = 4000, CONF_MAX = 2000;
  var COMMIT_RE = /\b[0-9a-f]{40}\b/i, ADDR_RE = /\b0x[0-9a-fA-F]{40}\b|\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;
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

  // ---- registry opt-in: the confirmation box shows, and is required, only when ticked ----
  var optin = $("cc-optin"), wrap = $("cc-confirm-wrap"), conf = $("cc-confirm");
  function syncOptin() {
    wrap.hidden = !optin.checked;
    conf.required = optin.checked;
    if (!optin.checked) setErr("cc-confirm", "");
  }
  optin.addEventListener("change", syncOptin); syncOptin();

  // ---- Custom has no payment at submit time ----
  function syncTier() {
    var custom = radio("tier") === "custom";
    $("cc-cur").hidden = custom; $("cc-cur-help").hidden = custom;
    $("cc-submit").textContent = custom ? "Request a quote" : "Continue to checkout";
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name="tier"]'), function (r) { r.addEventListener("change", syncTier); });
  syncTier();

  function validate() {
    var repo = $("cc-repo").value.trim(), email = $("cc-email").value.trim(), tg = $("cc-telegram").value.trim();
    var notes = $("cc-notes").value, c = conf.value.trim(), ok = true;
    ok = setErr("cc-repo", validRepo(repo) ? "" : "Enter a https repository URL, an EVM address (0x plus 40 hex characters) or a Solana address.") && ok;
    var tier = radio("tier");
    var te = $("cc-tier-err"); te.textContent = tier ? "" : "Choose Quick, Standard or Custom."; ok = !!tier && ok;
    ok = setErr("cc-email", email.length <= 254 && O.EMAIL_RE.test(email) ? "" : "Enter a valid email address. The report is sent there.") && ok;
    ok = setErr("cc-telegram", !tg || (tg.length <= 64 && /^@?[A-Za-z0-9_]{1,63}$/.test(tg)) ? "" : "Use letters, numbers and underscores, with or without @ (max 64).") && ok;
    ok = setErr("cc-notes", notes.length <= NOTES_MAX ? "" : "Notes can be up to 4000 characters.") && ok;
    if (optin.checked) {
      var e = "";
      if (!c) e = "You ticked the registry box: type your written confirmation, or untick the box.";
      else if (c.length > CONF_MAX) e = "The confirmation can be up to 2000 characters.";
      else if (!(c.indexOf(repo) >= 0 || COMMIT_RE.test(c) || ADDR_RE.test(c)) || !/registry/i.test(c) || c.length < 30)
        e = "The confirmation must name the project, the exact commit or address, and agree to a registry entry on our site.";
      ok = setErr("cc-confirm", e) && ok;
    }
    ok = setErr("cc-disclaimer", $("cc-disclaimer").checked ? "" : "Please tick the box to accept the Contract Check terms.") && ok;
    return ok ? { repo_or_address: repo, tier: tier, contact_email: email, telegram_handle: tg || null, notes: notes.trim() || null,
      registry_opt_in: optin.checked, registry_opt_in_confirmation: optin.checked ? c : undefined, accept_disclaimer: true } : null;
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
    body.currency = body.tier === "custom" ? undefined : "USDC";
    body.website = $("cc-website").value;
    if (T && T.pending(form)) { msg(m, "Please complete the check above the button, then continue.", "err"); return; }
    body.turnstile_token = O.turnstileToken(form);
    if (O.clientNonce) body.client_nonce = O.clientNonce;   // one ID per page load, so a repeat is recognised
    var btn = $("cc-submit"); if (locked || btn.disabled) return; btn.disabled = true; msg(m, "Sending\u2026");
    O.post("/contract-check", body).then(function (r) {
      if (!r.ok) {
        if (r.body && r.body.field) {
          var map = { repo_or_address: "cc-repo", contact_email: "cc-email", telegram_handle: "cc-telegram", notes: "cc-notes",
            registry_opt_in_confirmation: "cc-confirm", accept_disclaimer: "cc-disclaimer" };
          if (map[r.body.field]) setErr(map[r.body.field], r.body.message);
        }
        throw r;
      }
      msg(m, "");
      if (r.body.state === "submitted") {
        if (!/^SWP-[A-Z0-9]{8}$/.test(r.body.order_id || "")) { var e = new Error("bad"); e.badAnswer = true; throw e; }
        $("cs-id").textContent = r.body.order_id; $("cs-email").textContent = body.contact_email;
        form.hidden = true; $("cc-submitted").hidden = false; $("cc-submitted").focus();
        return;
      }
      O.checkout(r.body, { terms: r.body.refund_terms || tierTerms(body.tier), next: nextText(body.contact_email) });
      form.classList.add("oc-form-done");
      locked = true;   // payment details are showing: one order per page load, the button stays disabled
    }).catch(function (r) { msg(m, O.fail(r), "err"); }).then(function () { if (!locked) btn.disabled = false; });
  });

  // ---- Custom quote acceptance: /contract-check/#quote=q1.<payload>.<signature> ----
  function b64urlJson(s) {
    var b = s.replace(/-/g, "+").replace(/_/g, "/"); while (b.length % 4) b += "=";
    var bin = atob(b), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function readQuote() {
    var h = location.hash.match(/^#quote=(q1\.[A-Za-z0-9_-]{1,3000}\.[0-9a-f]{128})$/);
    if (!h) return null;
    try {
      var q = b64urlJson(h[1].split(".")[1]);   // shown for reading only; the order service checks the signature
      if (!/^SWP-[A-Z0-9]{8}$/.test(q.o) || !/^\d{3,4}\.\d{2}$/.test(q.u) || !Number.isInteger(q.x)) return null;
      return { code: h[1], q: q };
    } catch (e) { return null; }
  }
  function showQuote() {
    var r = readQuote(); if (!r) return;
    var q = r.q, sec = $("quote");
    $("cq-id").textContent = q.o;
    $("cq-price").textContent = q.u + " USDC";
    $("cq-scope").textContent = typeof q.s === "string" ? q.s : "As in your quote email";
    $("cq-delivery").textContent = typeof q.d === "string" ? q.d : (Number.isInteger(q.d) ? "Within " + q.d + " days of the clock start" : "As agreed in the quote");
    $("cq-until").textContent = new Date(q.x * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    sec.hidden = false;
    if (T) T.mount($("cq-turnstile"));   // the check is mounted once the quote form is visible
    var expired = Date.now() / 1000 > q.x;
    if (expired) { $("cq-submit").disabled = true; msg($("cq-msg"), "This quote has expired. Contact support@solwhalelabs.com for a new one.", "err"); }
    $("cc-quote-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var m = $("cq-msg");
      if (!$("cq-disclaimer").checked) { setErr("cq-disclaimer", "Please tick the box to accept the Contract Check terms."); return; }
      setErr("cq-disclaimer", "");
      var qform = $("cc-quote-form");
      if (T && T.pending(qform)) { msg(m, "Please complete the check above the button, then continue.", "err"); return; }
      var btn = $("cq-submit"); btn.disabled = true; msg(m, "Sending\u2026");
      O.post("/contract-check/accept", { quote: r.code, currency: "USDC", accept_disclaimer: true, turnstile_token: O.turnstileToken(qform) }).then(function (res) {
        if (!res.ok) throw res;
        if (res.body.order_id !== q.o || !res.body.product || res.body.product.usdc !== q.u) { var e = new Error("bad"); e.badAnswer = true; throw e; }
        msg(m, "");
        O.checkout(res.body, { where: $("cq-checkout"), quoted: true, terms: res.body.refund_terms || tierTerms("custom"),
          next: "We confirm the payment once it is final on-chain, then email \u201cstarted\u201d to the contact address on your request. The delivery clock starts then. This page does not need to stay open." });
        $("cc-quote-form").classList.add("oc-form-done");
      }).catch(function (res) { msg(m, O.fail(res), "err"); btn.disabled = false; });
    });
    sec.scrollIntoView({ block: "start" });
  }

  if (T) T.mount($("cc-turnstile"));
  fetch("config.json", { credentials: "omit" }).then(function (r) { return r.json(); }).then(function (c) { cfg = c; }).catch(function () {});
  showQuote();
})();
