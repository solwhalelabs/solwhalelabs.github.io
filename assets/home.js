/* SolWhale Labs home page: tells the visitor what the paste box has, as they type or paste.
 * "Solana address", "EVM transaction" and so on, or a nudge when it does not look like one yet.
 * It just reads the box with the Check page's detector (no network, no storage) and changes one line of text.
 * The form still submits to /check/ either way; the Check page does the real reading. */
(function () {
  "use strict";
  var input = document.getElementById("home-q");
  var hint = document.getElementById("home-hint");
  var D = window.SWLCheckDetect;
  if (!input || !hint || !D || typeof D.detect !== "function") return;

  var KIND = {
    "solana:address": "Solana address.",
    "solana:signature": "Solana transaction.",
    "evm:address": "EVM address.",
    "evm:tx": "EVM transaction."
  };

  function say(text, good) {
    if (hint.textContent !== text) hint.textContent = text;
    hint.className = good ? "rf-hint is-ok" : "rf-hint";
  }

  function update() {
    var v = String(input.value || "");
    if (!v.trim()) { say("", false); return; }
    var r;
    try { r = D.detect(v); } catch (e) { say("", false); return; }
    if (r && r.ok) { say((KIND[r.chain + ":" + r.type] || "Looks good.") + " Hit Check.", true); return; }
    if (v.length > D.MAX_LEN || /^https?:\/\//i.test(v.trim())) { say(r && r.message ? r.message : "", false); return; }
    say("Doesn't look like an address yet.", false);
  }

  input.addEventListener("input", update);
  input.addEventListener("change", update);
  update();
})();
