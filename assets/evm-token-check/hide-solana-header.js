/*! SolWhale Labs. Removes the shared Solana header-wallet mount on /evm-token-check/app/.
 * That page has its own EVM connect control; the header chip connects a Solana wallet only.
 * This file is loaded as a blocking script right after the header, so it runs before
 * /assets/wallet.js (defer) and the chip is never inserted.
 */
(function () {
  "use strict";
  var el = document.getElementById("swl-wallet");
  if (el) el.remove();
})();
