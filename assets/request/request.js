/* Request a tool (/request/). Until our request service is live, sending opens the visitor's own email app
   with a message to hello@solwhalelabs.com, filled in from the form. Nothing is sent from this page, and it never
   talks to the order service or the checkout. */
(function () {
  "use strict";
  var TO = "hello@solwhalelabs.com";
  var BANDS = { under_10: "Under $10", "10_50": "$10 to $50", "50_plus": "$50 or more", custom: "Custom quote" };
  var form = document.getElementById("rq-form");
  if (!form) return;
  var $ = function (id) { return document.getElementById(id); };
  var bandSet = $("rq-band-set");

  function picked(name) {
    var r = form.querySelector('input[name="' + name + '"]:checked');
    return r ? r.value : "";
  }
  function setErr(id, text) {
    var e = $(id + "-err");
    if (e) e.textContent = text;
    return !text;
  }
  function syncBand() {
    var paid = picked("cost") === "paid";
    bandSet.hidden = !paid;
    if (!paid) Array.prototype.forEach.call(bandSet.querySelectorAll("input"), function (i) { i.checked = false; });
  }
  Array.prototype.forEach.call(form.querySelectorAll('input[name="cost"]'), function (r) { r.addEventListener("change", syncBand); });
  syncBand();

  function body(v) {
    return [
      "Tool name: " + v.name,
      "Who it is for: " + v.who,
      "Cost model: " + (v.cost === "paid" ? "Paid (" + BANDS[v.band] + ")" : "No charge"),
      "",
      "What it should do:",
      v.what,
      "",
      "(Sent from solwhalelabs.com/request/)"
    ].join("\n");
  }

  // "No email app?" fallback: copy the address. Clipboard only, no network; if the clipboard is refused,
  // the address is selected so it can be copied by hand.
  var copyBtn = $("rq-copy"), toEl = $("rq-to");
  if (copyBtn && toEl) {
    var copyLabel = copyBtn.textContent;
    var copyFailed = function () {
      copyBtn.textContent = "Couldn't copy. Select the address instead.";
      try { var r = document.createRange(); r.selectNodeContents(toEl); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) { /* nothing to do */ }
    };
    copyBtn.addEventListener("click", function () {
      var n = window.navigator;
      if (n && n.clipboard && n.clipboard.writeText) {
        n.clipboard.writeText(TO).then(function () {
          copyBtn.textContent = "Copied";
          window.setTimeout(function () { copyBtn.textContent = copyLabel; }, 2200);
        }, copyFailed);
      } else { copyFailed(); }
    });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var v = { name: $("rq-name").value.trim(), what: $("rq-what").value.trim(), who: $("rq-who").value.trim(),
              cost: picked("cost"), band: picked("price_band") };
    var ok = setErr("rq-name", v.name ? "" : "Please name the tool.");
    ok = setErr("rq-what", v.what ? "" : "Please say what the tool should do.") && ok;
    ok = setErr("rq-who", v.who ? "" : "Please say who the tool is for.") && ok;
    ok = setErr("rq-cost", v.cost ? "" : "Please choose No charge or Paid.") && ok;
    ok = setErr("rq-band", v.cost !== "paid" || BANDS[v.band] ? "" : "Please choose a price range.") && ok;
    if (!ok) { $("rq-msg").textContent = "Please check the highlighted fields."; return; }
    var href = "mailto:" + TO + "?subject=" + encodeURIComponent("Tool request: " + v.name.slice(0, 60)) +
               "&body=" + encodeURIComponent(body(v));
    $("rq-msg").textContent = "Opening your email app\u2026 If nothing opens, write to " + TO + ".";
    window.location.href = href;
  });
})();
