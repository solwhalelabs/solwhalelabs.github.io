(function () {
  document.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("[data-mcp-copy]") : null;
    if (!btn) return;
    var targetId = btn.getAttribute("data-mcp-copy");
    var el = targetId ? document.getElementById(targetId) : null;
    if (!el) return;
    var text = el.textContent || "";
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        var orig = btn.textContent;
        btn.textContent = "Copied Config";
        setTimeout(function () { btn.textContent = orig; }, 1800);
      }).catch(function () {});
    }
  });
})();
