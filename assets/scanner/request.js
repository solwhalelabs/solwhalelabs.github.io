(function () {
  "use strict";
  var LIMIT_MS = 50000;
  var MESSAGE = "The check took too long and was stopped. No result is given. Try again.";

  window.SWLScanFetch = function (url, options) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var opts = Object.assign({}, options || {});
    if (ctrl) opts.signal = ctrl.signal;
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) ctrl.abort();
        var err = new Error(MESSAGE);
        err.name = "ScanTimeoutError";
        reject(err);
      }, LIMIT_MS);
      Promise.resolve().then(function () {
        return fetch(url, opts);
      }).then(function (res) {
        return res.text().then(function (body) {
          return {
            ok: res.ok,
            status: res.status,
            json: function () {
              return new Promise(function (ok) { ok(JSON.parse(body)); });
            }
          };
        });
      }).then(function (result) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(result);
      }, function (err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  };

  window.SWLScanError = function (err, fallback) {
    return err && err.name === "ScanTimeoutError" ? MESSAGE : fallback;
  };
})();
