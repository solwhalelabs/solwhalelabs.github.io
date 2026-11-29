/* Redirect stubs: replace the old address with its new page (the meta refresh does the same without JavaScript). */
(function () {
  var s = document.currentScript, to = s && s.getAttribute("data-to");
  if (to && to.charAt(0) === "/" && to.charAt(1) !== "/") location.replace(to.indexOf("#") < 0 ? to + location.hash : to);
})();
