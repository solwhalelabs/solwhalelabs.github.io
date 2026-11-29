/* Pass ?market= from /autocall/ into the framed app. */
(function () {
  var frame = document.getElementById("autocall-app");
  if (!frame) return;
  var q = window.location.search;
  if (q) frame.src = "/autocall/app/" + q;
})();

/* Size the frame to the app's content so there is no empty block under it.
 * Same-origin frame: the app's body min-height (100vh) is set to 0 inside the frame first,
 * otherwise the frame height and the app's viewport height would feed each other. */
(function () {
  var frame = document.getElementById("autocall-app");
  if (!frame) return;
  function attach() {
    var d;
    try { d = frame.contentDocument; } catch (e) { return; }
    if (!d || !d.body) return;
    d.body.style.minHeight = "0";
    function fit() {
      var h = Math.ceil(d.body.scrollHeight);
      if (h > 200) { frame.style.minHeight = "0"; frame.style.height = h + "px"; }
    }
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(d.body);
    else setInterval(fit, 1000);
  }
  frame.addEventListener("load", attach);
  if (frame.contentDocument && frame.contentDocument.readyState === "complete") attach();
})();
