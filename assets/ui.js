/* SolWhale Labs shared motion and example chips, on every page. No storage, no network.
 *
 * Scroll reveal:  <div data-reveal>  fades and slides in once when it scrolls into view.
 *                 <ul data-reveal-group>  does the same for each child, a little apart.
 *                 Items already on screen when the page loads are shown at once, never hidden first.
 * Example chips:  <button type="button" class="swl-chip" data-try="VALUE" data-try-target="#input-id"
 *                 [data-try-submit]>Label</button>  puts VALUE in the input, fires an input event and,
 *                 with data-try-submit, submits the input's form. Put chips inside <div class="swl-chips">.
 * Everything here is off when the visitor prefers reduced motion; the chips still work.
 * Page transition, press and hover states and card lift are plain CSS in site.css. */
(function () {
  "use strict";
  var root = document.documentElement;
  var calm = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // ---- example chips ----
  function chipClick(e) {
    var c = e.target && e.target.closest && e.target.closest("[data-try]");
    if (!c || c.disabled) return;
    var target = document.querySelector(c.getAttribute("data-try-target") || "");
    if (!target) return;
    target.value = c.getAttribute("data-try");
    target.dispatchEvent(new Event("input", { bubbles: true }));
    var set = c.parentNode ? c.parentNode.querySelectorAll("[data-try]") : [];
    for (var i = 0; i < set.length; i++) set[i].setAttribute("aria-pressed", set[i] === c ? "true" : "false");
    if (c.hasAttribute("data-try-submit") && target.form) {
      if (target.form.requestSubmit) target.form.requestSubmit(); else target.form.submit();
    } else if (target.focus) target.focus({ preventScroll: true });
  }
  document.addEventListener("click", chipClick);

  // ---- scroll reveal ----
  function reveal(scope) {
    if (calm || !("IntersectionObserver" in window)) return 0;
    var base = scope || document, list = [];
    Array.prototype.forEach.call(base.querySelectorAll("[data-reveal]"), function (n) { list.push(n); });
    Array.prototype.forEach.call(base.querySelectorAll("[data-reveal-group]"), function (g) {
      Array.prototype.forEach.call(g.children, function (n, i) { n.setAttribute("data-reveal", ""); n.setAttribute("data-reveal-i", String(Math.min(i, 6))); list.push(n); });
    });
    list = list.filter(function (n) { return !n.hasAttribute("data-reveal-done"); });
    if (!list.length) return 0;
    var vh = window.innerHeight || root.clientHeight;
    list.forEach(function (n) {
      var r = n.getBoundingClientRect();
      if (r.top < vh && r.bottom > 0) { n.setAttribute("data-reveal-done", ""); n.classList.add("is-in"); }
    });
    var wait = list.filter(function (n) { return !n.hasAttribute("data-reveal-done"); });
    if (!wait.length) return list.length;
    root.classList.add("js-reveal");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("is-in"); en.target.setAttribute("data-reveal-done", ""); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    wait.forEach(function (n) { io.observe(n); });
    return list.length;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { reveal(); }); else reveal();

  window.SWLUI = Object.freeze({ reveal: reveal, reducedMotion: calm });
})();

(function () {
  if (!window.matchMedia || !window.matchMedia("(hover: hover) and (pointer: fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll(".door-card").forEach(function (c) {
    var raf = 0;
    c.addEventListener("pointermove", function (e) {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        var r = c.getBoundingClientRect();
        c.style.setProperty("--mx", (e.clientX - r.left) + "px");
        c.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });
    c.addEventListener("pointerleave", function () {
      c.style.removeProperty("--mx");
      c.style.removeProperty("--my");
    });
  });
})();
