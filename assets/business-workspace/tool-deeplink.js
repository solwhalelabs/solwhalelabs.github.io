(function () {
  "use strict";
  var workspace = document.getElementById("bw-workspace");
  if (!workspace) return;
  var applied = "";
  function openTool() {
    if (workspace.hidden) { applied = ""; return; }
    var hash = location.hash;
    if (!hash.startsWith("#tool-")) { applied = ""; return; }
    if (applied === hash) return;
    var target = hash.slice(6);
    var tab = Array.from(document.querySelectorAll(".bw-tab[data-tab]")).find(function (b) {
      return b.getAttribute("data-tab") === target;
    });
    if (!tab) return;
    applied = hash;
    tab.click();
  }
  new MutationObserver(openTool).observe(workspace, { attributes: true, attributeFilter: ["hidden"] });
  window.addEventListener("hashchange", openTool);
  openTool();
})();
