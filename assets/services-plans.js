/* /services/ Personal | Business toggle. Pure DOM only. */
(function () {
  "use strict";
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.sp-toggle [role="tab"]'));
  if (!tabs.length) return;
  var panels = {
    personal: document.getElementById("sp-panel-personal"),
    business: document.getElementById("sp-panel-business")
  };
  function select(plan, focus) {
    tabs.forEach(function (t) {
      var on = t.getAttribute("data-plan") === plan;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.setAttribute("aria-pressed", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    Object.keys(panels).forEach(function (k) { if (panels[k]) panels[k].hidden = k !== plan; });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { select(t.getAttribute("data-plan"), false); });
    t.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        var next = tabs[(i + 1) % tabs.length];
        select(next.getAttribute("data-plan"), true);
      }
    });
  });
  var h = (window.location.hash || "").slice(1);
  if (h) {
    var target = document.getElementById(h);
    if (target && panels.business && panels.business.contains(target)) select("business", false);
  }
})();
