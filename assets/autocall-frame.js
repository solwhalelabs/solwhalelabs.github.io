/* Pass ?market= from /autocall/ into the framed app. */
(function () {
  var frame = document.getElementById("autocall-app");
  if (!frame) return;
  var q = window.location.search;
  if (q) frame.src = "/autocall/app/" + q;
})();
