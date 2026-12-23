(function () {
  var SALES = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";
  var USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  var GUMROAD = "https://solwhalelabs.gumroad.com/";

  function makeRef(tag) {
    var rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
    return "SWP-" + tag + "-" + rnd;
  }

  function solanaPayUri(amountUsd, ref, label) {
    return "solana:" + SALES
      + "?amount=" + encodeURIComponent(String(amountUsd))
      + "&spl-token=" + USDC
      + "&label=" + encodeURIComponent("SolWhale Labs")
      + "&message=" + encodeURIComponent(label + " (" + ref + ")")
      + "&memo=" + encodeURIComponent(ref);
  }

  function wirePayButtons(root, contextFn) {
    var panel = root.querySelector("[data-swp-panel]");
    if (!panel) return;
    var refEl = panel.querySelector("[data-swp-ref]");
    var amtEl = panel.querySelector("[data-swp-amt]");
    var packEl = panel.querySelector("[data-swp-pack]");
    var uriEl = panel.querySelector("[data-swp-uri]");
    var walletEl = panel.querySelector("[data-swp-wallet]");
    var copyBtn = panel.querySelector("[data-swp-copy]");
    var closeBtn = panel.querySelector("[data-swp-close]");
    var confirmEl = panel.querySelector("[data-swp-confirm]");
    if (walletEl) walletEl.textContent = SALES;

    root.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-pay-sol]");
      if (!btn) return;
      e.preventDefault();
      var amt = btn.getAttribute("data-amount") || "99";
      var pack = btn.getAttribute("data-pack") || "Fix Pack";
      var tag = btn.getAttribute("data-tag") || "FIX";
      var ref = makeRef(tag);
      var ctx = contextFn ? contextFn() : "";
      var uri = solanaPayUri(amt, ref, pack);
      if (refEl) refEl.textContent = ref;
      if (amtEl) amtEl.textContent = amt + " USDC (Solana, 0% platform fee)";
      if (packEl) packEl.textContent = pack + (ctx ? " — " + ctx : "");
      if (uriEl) uriEl.setAttribute("href", uri);
      if (confirmEl) {
        var subj = encodeURIComponent("Order " + ref + ": " + pack + (ctx ? " (" + ctx + ")" : ""));
        var body = encodeURIComponent("Order reference: " + ref + "\nPack: " + pack + " ($" + amt + " USDC)\nTarget: " + (ctx || "(enter your domain)") + "\nTransaction signature: (paste after paying)\n\nI confirm written authorisation to work on this domain.");
        confirmEl.setAttribute("href", "mailto:hello@solwhalelabs.com?subject=" + subj + "&body=" + body);
      }
      panel.hidden = false;
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var text = "Wallet: " + SALES + "\nToken: USDC (" + USDC + ")\nAmount: " + (amtEl ? amtEl.textContent : "") + "\nMemo: " + (refEl ? refEl.textContent : "");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            copyBtn.textContent = "Copied payment details";
            setTimeout(function () { copyBtn.textContent = "Copy USDC payment details"; }, 2200);
          });
        }
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", function () { panel.hidden = true; });
    }
  }

  window.SWLPay = { SALES: SALES, USDC: USDC, GUMROAD: GUMROAD, wirePayButtons: wirePayButtons };
})();
