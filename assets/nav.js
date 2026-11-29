/* SolWhale Labs shared header: mobile menu toggle and current-page highlight.
 * Loaded right after the header on every page. No storage, no network, no tracking. */
(function () {
  var header = document.querySelector(".site-header");
  if (!header) return;
  var btn = header.querySelector(".nav-toggle");
  var nav = header.querySelector(".site-nav");
  header.classList.add("has-js");
  function setOpen(open) {
    header.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  if (btn && nav) {
    btn.addEventListener("click", function () { setOpen(btn.getAttribute("aria-expanded") !== "true"); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && header.classList.contains("is-open")) { setOpen(false); btn.focus(); }
    });
    window.addEventListener("resize", function () { if (window.innerWidth >= 920) setOpen(false); });
  }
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
