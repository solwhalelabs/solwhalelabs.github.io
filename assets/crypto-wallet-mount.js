/*! SolWhale Labs 2.0. Adds the header wallet mount on crypto tool pages only (the global header has none).
 * Loaded as a blocking script right after the header, before /assets/wallet.js (defer).
 */
(function () {
  "use strict";
  if (document.getElementById("swl-wallet")) return;
  var inner = document.querySelector(".site-header .header-inner");
  if (!inner) return;
  var el = document.createElement("div");
  el.id = "swl-wallet";
  el.className = "hdr-wallet";
  var cta = inner.querySelector(".nav-cta");
  inner.insertBefore(el, cta || null);
})();
