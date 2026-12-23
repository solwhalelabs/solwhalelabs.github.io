(function () {
  var form = document.getElementById("home-scan-form");
  var input = document.getElementById("home-scan-url");
  if (!form || !input) return;
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var val = (input.value || "").trim();
    if (!val) { input.focus(); return; }
    window.location.href = "/website-scanner/?url=" + encodeURIComponent(val);
  });
})();
