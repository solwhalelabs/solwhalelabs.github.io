/* SolWhale Labs shared header: mobile menu toggle and current-page highlight.
 * Loaded right after the header on every page. No storage, no network, no tracking. */
(function () {
  var header = document.querySelector(".site-header");
  if (!header) return;
  var btn = header.querySelector(".nav-toggle");
  var nav = header.querySelector(".site-nav");
  header.classList.add("has-js");
  function setOpen(open, restoreFocus) {
    header.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "Close menu" : "Menu");
    if (open) { var first = nav.querySelector(".nav-group-btn, .nav-link"); if (first && window.innerWidth < 920) first.focus({ preventScroll: true }); }
    else if (restoreFocus) btn.focus();
  }
  if (btn && nav) {
    btn.addEventListener("click", function () { var open = btn.getAttribute("aria-expanded") !== "true"; setOpen(open, !open); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && header.classList.contains("is-open")) setOpen(false, true);
    });
    // A tap on the dimmed overlay (the header's ::after, so the event target is the header itself)
    // or anywhere outside the sheet closes the menu.
    document.addEventListener("click", function (e) {
      if (!header.classList.contains("is-open")) return;
      if (nav.contains(e.target) || btn.contains(e.target)) return;
      setOpen(false, true);
    });
    window.addEventListener("resize", function () { if (window.innerWidth >= 920) setOpen(false); });
  }
  // Grouped menu: each group button opens its panel. On phones every group starts open inside the
  // menu sheet; on wider screens one panel opens at a time and closes on Escape or an outside click.
  var groups = header.querySelectorAll(".nav-group-btn");
  var wide = window.matchMedia ? window.matchMedia("(min-width: 920px)") : { matches: true };
  function setGroup(b, open) { b.setAttribute("aria-expanded", open ? "true" : "false"); }
  function resetGroups() { for (var g = 0; g < groups.length; g++) setGroup(groups[g], !wide.matches); }
  for (var g = 0; g < groups.length; g++) {
    groups[g].addEventListener("click", function (e) {
      var b = e.currentTarget, open = b.getAttribute("aria-expanded") !== "true";
      if (wide.matches) for (var k = 0; k < groups.length; k++) if (groups[k] !== b) setGroup(groups[k], false);
      setGroup(b, open);
    });
  }
  resetGroups();
  if (wide.addEventListener) wide.addEventListener("change", resetGroups);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !wide.matches) return;
    for (var k = 0; k < groups.length; k++) if (groups[k].getAttribute("aria-expanded") === "true") { setGroup(groups[k], false); groups[k].focus(); }
  });
  document.addEventListener("click", function (e) {
    if (!wide.matches || (nav && nav.contains(e.target))) return;
    for (var k = 0; k < groups.length; k++) setGroup(groups[k], false);
  });
  var path = location.pathname;
  var links = header.querySelectorAll(".nav-link");
  for (var i = 0; i < links.length; i++) {
    var href = links[i].getAttribute("href");
    if (href !== "/" && path.indexOf(href) === 0) links[i].setAttribute("aria-current", "page");
  }
})();

/* Header gets a stronger background once the page scrolls. */
(function () {
  var h = document.querySelector(".site-header");
  if (!h) return;
  function on() { h.classList.toggle("is-scrolled", window.scrollY > 8); }
  window.addEventListener("scroll", on, { passive: true }); on();
})();

/* Scroll reveal for elements marked .reveal. Skipped when the visitor prefers reduced motion. */
(function () {
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  function start() {
    var els = document.querySelectorAll(".reveal");
    if (!els.length) return;
    document.documentElement.classList.add("js-motion");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    for (var i = 0; i < els.length; i++) io.observe(els[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

/* Footer link columns (7 Dec). On screens 760px and wider the five columns are always open and their
 * headings are not controls; on phones each column is a closed <details> section that opens on tap,
 * Enter or Space. Without this script the CSS still shows every column on wide screens. */
(function () {
  function start() {
    var cols = document.querySelectorAll(".site-footer .footer-grid > details.footer-col");
    if (!cols.length) return;
    var wide = window.matchMedia ? window.matchMedia("(min-width: 760px)") : { matches: true };
    function sync() {
      for (var i = 0; i < cols.length; i++) {
        var s = cols[i].querySelector("summary");
        cols[i].open = wide.matches;
        if (s) { if (wide.matches) s.setAttribute("tabindex", "-1"); else s.removeAttribute("tabindex"); }
      }
    }
    function block(e) { if (wide.matches) e.preventDefault(); }
    for (var i = 0; i < cols.length; i++) {
      var s = cols[i].querySelector("summary");
      if (!s) continue;
      s.addEventListener("click", block);
      s.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") block(e); });
    }
    sync();
    if (wide.addEventListener) wide.addEventListener("change", sync); else if (wide.addListener) wide.addListener(sync);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
