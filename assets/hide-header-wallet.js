/*! SolWhale Labs. Removes the shared Solana header-wallet mount on pages with no wallet tool.
 * Loaded as a blocking script right after the header so it runs before /assets/wallet.js (defer).
 */
(function () {
  "use strict";
  var el = document.getElementById("swl-wallet");
  if (el) el.remove();
})();
