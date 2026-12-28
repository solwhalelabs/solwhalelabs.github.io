(function () {
  var IND_URL = "/assets/scanner/mvt-indicators.json?v=nso1";
  var form = document.getElementById("spy-form");
  var textarea = document.getElementById("spy-text");
  var fileInput = document.getElementById("spy-file");
  var fileLabel = document.getElementById("spy-file-name");
  var btn = document.getElementById("spy-btn");
  var errEl = document.getElementById("spy-error");
  var resultsEl = document.getElementById("spy-results");
  var metaEl = document.getElementById("spy-meta");
  var cntMatched = document.getElementById("spy-matched");
  var cntHosts = document.getElementById("spy-hosts");
  var cntList = document.getElementById("spy-list-size");
  var outEl = document.getElementById("spy-output");
  var indicatorSet = null;
  var indicatorUpdated = "";
  var fileText = "";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function loadIndicators() {
    if (indicatorSet) return Promise.resolve(indicatorSet);
    return window.SWLScanFetch(IND_URL)
      .then(function (r) {
        if (!r.ok) throw new Error("Indicator list unavailable");
        return r.json();
      })
      .then(function (j) {
        if (!j || !Array.isArray(j.domains)) throw new Error("Indicator list unavailable");
        return j;
      })
      .then(function (j) {
        indicatorSet = new Set((j.domains || []).map(function (d) { return String(d).toLowerCase().trim(); }));
        indicatorUpdated = j.updated || "";
        return indicatorSet;
      });
  }

  function extractHosts(text) {
    var hosts = new Set();
    var re = /([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)/gi;
    var m;
    while ((m = re.exec(text)) !== null) {
      var h = m[1].toLowerCase().replace(/^www\./, "");
      if (h.length <= 253 && !/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
        hosts.add(h);
      }
      if (hosts.size >= 5000) break;
    }
    return Array.from(hosts);
  }

  function matchHost(host, set) {
    if (set.has(host)) return host;
    var parts = host.split(".");
    for (var i = 1; i < parts.length - 1; i++) {
      var parent = parts.slice(i).join(".");
      if (set.has(parent)) return parent;
    }
    return null;
  }

  function runLocalCheck(rawText) {
    errEl.hidden = true;
    var combined = (rawText || "").trim();
    if (!combined) {
      errEl.textContent = "Paste links or logs, or pick an .ndjson file first.";
      errEl.hidden = false;
      return;
    }
    btn.disabled = true;
    loadIndicators().then(function (set) {
      btn.disabled = false;
      var hosts = extractHosts(combined);
      var matches = [];
      hosts.forEach(function (h) {
        var hit = matchHost(h, set);
        if (hit) matches.push({ host: h, indicator: hit });
      });

      cntMatched.textContent = String(matches.length);
      cntHosts.textContent = String(hosts.length);
      cntList.textContent = String(set.size);
      metaEl.textContent = matches.length + " matched / " + set.size + " Amnesty Tech NSO indicators checked, 100% locally" + (indicatorUpdated ? " (list " + indicatorUpdated + ")" : "") + ".";

      if (matches.length > 0) {
        outEl.innerHTML = '<article class="sc-check sc-st-fail">'
          + '<div class="sc-check-head"><span class="sc-badge">MATCH</span><h3>' + esc(matches.length) + ' indicator domain match' + (matches.length === 1 ? '' : 'es') + ' spotted</h3></div>'
          + '<p>Matched hostnames: ' + matches.map(function (m) { return '<code>' + esc(m.host) + '</code>'; }).join(", ") + '</p>'
          + '<p class="muted">Worth a deeper offline device review — see Deep Lockdown below.</p>'
          + '</article>';
      } else {
        outEl.innerHTML = '<article class="sc-check sc-st-pass">'
          + '<div class="sc-check-head"><span class="sc-badge">NO MATCH</span><h3>No matches found in the Amnesty indicator list</h3></div>'
          + '<p>Checked ' + esc(hosts.length) + ' extracted hostname' + (hosts.length === 1 ? '' : 's') + ' locally in your browser. Zero bytes were uploaded.</p>'
          + '<p class="muted">No match does not prove a device is clean.</p>'
          + '</article>';
      }
      resultsEl.hidden = false;
      resultsEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function () {
      btn.disabled = false;
      errEl.textContent = "Could not load local indicator list. Reload the page and try again.";
      errEl.hidden = false;
    });
  }

  if (fileInput) {
    fileInput.addEventListener("change", function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) { fileText = ""; if (fileLabel) fileLabel.textContent = "iPhone App Privacy Report"; return; }
      if (f.size > 5 * 1024 * 1024) {
        errEl.textContent = "File is larger than 5 MB. Trim or paste the relevant log lines instead.";
        errEl.hidden = false;
        return;
      }
      if (fileLabel) fileLabel.textContent = f.name + " (" + Math.round(f.size / 1024) + " KB, read locally)";
      var reader = new FileReader();
      reader.onload = function () { fileText = String(reader.result || ""); runLocalCheck((textarea.value || "") + "\n" + fileText); };
      reader.readAsText(f);
    });
  }

  var dropEl = document.getElementById("spy-drop");
  if (dropEl && fileInput) {
    ["dragenter", "dragover"].forEach(function (ev) {
      dropEl.addEventListener(ev, function (e) { e.preventDefault(); dropEl.classList.add("is-over"); });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      dropEl.addEventListener(ev, function (e) { e.preventDefault(); dropEl.classList.remove("is-over"); });
    });
    dropEl.addEventListener("drop", function (e) {
      var dt = e.dataTransfer;
      if (dt && dt.files && dt.files.length) {
        try { fileInput.files = dt.files; } catch (x) { /* older browsers */ }
        fileInput.dispatchEvent(new Event("change"));
      }
    });
  }

  if (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      runLocalCheck((textarea.value || "") + "\n" + fileText);
    });
  }

  document.querySelectorAll("[data-demo-sample]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var mode = chip.getAttribute("data-demo-sample");
      if (mode === "clean") {
        textarea.value = "https://solwhalelabs.com/\nhttps://example.com/news\nhttps://cloudflare.com/";
      } else {
        textarea.value = "https://solwhalelabs.com/\nhttps://urlpush.net/check-demo\nhttps://example.com/";
      }
      runLocalCheck(textarea.value);
    });
  });

  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () { return "Deep Spyware & Device Lockdown Review"; });
  }
})();
