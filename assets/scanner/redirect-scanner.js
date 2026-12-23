(function () {
  var dest = "/website-scanner/" + (window.location.search || "") + (window.location.hash || "");
  window.location.replace(dest);
})();
