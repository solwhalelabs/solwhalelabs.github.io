/* /tip/: Copy buttons for the two Sales receive addresses. The addresses are written in the page itself;
 * this file only copies them. If the clipboard is missing or refused, the button says so and the address
 * is selected so it can be copied by hand. Never connects a wallet, never sends anything, no network. */
(function () {
  "use strict";
  function selectText(node) {
    try { var r = document.createRange(); r.selectNodeContents(node); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) { /* nothing to do */ }
  }
  Array.prototype.forEach.call(document.querySelectorAll("button[data-copy]"), function (btn) {
    var target = document.getElementById(btn.getAttribute("data-copy"));
    if (!target) return;
    var label = btn.textContent;
    function failed() { btn.textContent = "Couldn't copy. Select the address instead."; selectText(target); }
    btn.addEventListener("click", function () {
      var value = target.textContent.trim(), n = window.navigator;
      if (n && n.clipboard && n.clipboard.writeText) {
        n.clipboard.writeText(value).then(function () {
          btn.textContent = "Copied";
          window.setTimeout(function () { btn.textContent = label; }, 2200);
        }, failed);
      } else {
        failed();
      }
    });
  });
})();
