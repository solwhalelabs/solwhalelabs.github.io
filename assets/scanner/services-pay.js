(function () {
  if (window.SWLPay && typeof window.SWLPay.wirePayButtons === "function") {
    window.SWLPay.wirePayButtons(document, function () { return ""; });
  }
})();
