(function () {
  "use strict";
  var tabs = Array.from(document.querySelectorAll(".swt-tabs .swt-tab"));
  function select(hash) {
    var active = hash === "#business" ? "#business" : hash === "#personal" ? "#personal" : null;
    if (!active) return;
    tabs.forEach(function (tab) {
      var on = tab.getAttribute("href") === active;
      tab.classList.toggle("is-active", on);
      if (on) tab.setAttribute("aria-current", "location");
      else tab.removeAttribute("aria-current");
    });
  }
  tabs.forEach(function (tab) {
    tab.addEventListener("click", function (event) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var hash = tab.getAttribute("href");
      var target = document.getElementById(hash.slice(1));
      if (!target) return;
      event.preventDefault();
      if (location.hash !== hash) history.pushState(null, "", hash);
      select(hash);
      var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });
  });
  function sync() { select(location.hash || "#personal"); }
  window.addEventListener("hashchange", sync);
  window.addEventListener("popstate", sync);
  sync();
})();
