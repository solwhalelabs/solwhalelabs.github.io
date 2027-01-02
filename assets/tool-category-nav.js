(function () {
  "use strict";
  var tabs = Array.from(document.querySelectorAll(".swt-tabs [data-filter]"));
  var sections = {
    personal: document.getElementById("personal"),
    business: document.getElementById("business")
  };
  var status = document.getElementById("tool-filter-status");
  function apply(filter, animate) {
    tabs.forEach(function (tab) {
      var on = tab.getAttribute("data-filter") === filter;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var count = 0;
    Object.keys(sections).forEach(function (key) {
      var section = sections[key];
      if (!section) return;
      var show = filter === "all" || filter === key;
      section.hidden = !show;
      section.classList.remove("swm-filter-in");
      if (show) {
        count += section.querySelectorAll(".sw-tool-tile").length;
        if (animate) {
          void section.offsetWidth;
          section.classList.add("swm-filter-in");
        }
      }
    });
    if (animate && status) status.textContent = "Showing " + count + " tools.";
  }
  function sync() {
    apply(location.hash === "#personal" ? "personal" : location.hash === "#business" ? "business" : "all", false);
  }
  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      var filter = tab.getAttribute("data-filter");
      var url = location.pathname + location.search + (filter === "all" ? "" : "#" + filter);
      history.replaceState(history.state, "", url);
      apply(filter, true);
    });
  });
  window.addEventListener("hashchange", sync);
  window.addEventListener("popstate", sync);
  sync();
})();
