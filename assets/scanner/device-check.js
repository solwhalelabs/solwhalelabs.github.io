(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev";

  // 1. Browser & OS capability cues (honest browser-visible facts only)
  var envList = document.getElementById("dev-env-list");
  if (envList) {
    var ua = navigator.userAgent || "Unknown";
    var plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "Unknown";
    var isHttps = window.location.protocol === "https:";
    var gpc = navigator.globalPrivacyControl === true ? "Enabled (GPC on)" : "Not signalled";
    var dnt = navigator.doNotTrack === "1" ? "Enabled" : "Not set";
    var cookies = navigator.cookieEnabled ? "Enabled" : "Blocked";
    var touch = (navigator.maxTouchPoints || 0) > 0 ? "Touchscreen (" + navigator.maxTouchPoints + " pts)" : "Desktop pointer";
    var items = [
      ["Connection", isHttps ? "HTTPS active" : "Plain HTTP", isHttps ? "pass" : "fail"],
      ["Platform cue", plat + " · " + touch, "pass"],
      ["Global Privacy Control", gpc, navigator.globalPrivacyControl === true ? "pass" : "warn"],
      ["Do-Not-Track header", dnt, "pass"],
      ["Browser cookies", cookies, "pass"],
      ["Browser user-agent cue", ua.slice(0, 120), "pass"],
    ];
    envList.innerHTML = items.map(function (it) {
      return '<li class="sc-check sc-st-' + it[2] + '"><div class="sc-check-head"><span class="sc-badge">' + it[2].toUpperCase() + '</span><h4>' + it[0] + '</h4></div><p class="sc-check-detail">' + it[1].replace(/</g, "&lt;") + '</p></li>';
    }).join("");
  }

  // 2. Connection IP & WebRTC ICE candidate check
  var rtcBtn = document.getElementById("dev-rtc-btn");
  var rtcOut = document.getElementById("dev-rtc-out");
  if (rtcBtn && rtcOut) {
    rtcBtn.addEventListener("click", async function () {
      rtcOut.hidden = false;
      rtcOut.className = "sc-callout";
      rtcOut.textContent = "Checking connection IP and WebRTC ICE candidates...";
      rtcBtn.disabled = true;
      var ipInfo = null;
      try {
        var r = await fetch(API + "/ip");
        if (r.ok) ipInfo = await r.json();
      } catch {}

      var candidates = [];
      if (typeof RTCPeerConnection === "function") {
        try {
          await new Promise(function (resolve) {
            var pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
            pc.createDataChannel("chk");
            var done = false;
            var finish = function () { if (!done) { done = true; try { pc.close(); } catch {} resolve(); } };
            pc.onicecandidate = function (ev) {
              if (!ev || !ev.candidate) { finish(); return; }
              var c = ev.candidate.candidate || "";
              var m = c.match(/candidate:\S+ \d+ \S+ \d+ (\S+) /);
              if (m && candidates.indexOf(m[1]) === -1) candidates.push(m[1]);
            };
            pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).catch(finish);
            setTimeout(finish, 3000);
          });
        } catch {}
      }

      var hasRawLocal = candidates.some(function (c) { return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(c); });
      var lines = [];
      if (ipInfo && ipInfo.ip) {
        lines.push("<strong>Visible connection IP:</strong> " + ipInfo.ip + (ipInfo.country ? " (" + ipInfo.country + ")" : "") + (ipInfo.tlsVersion ? " · " + ipInfo.tlsVersion : ""));
      }
      if (candidates.length === 0) {
        lines.push("<strong>WebRTC ICE candidates:</strong> None exposed (blocked or masked by browser).");
      } else {
        lines.push("<strong>WebRTC candidates observed:</strong> " + candidates.join(", "));
      }
      rtcOut.className = "sc-callout " + (hasRawLocal ? "sc-st-warn" : "sc-st-pass");
      rtcOut.innerHTML = lines.join("<br>");
      rtcBtn.disabled = false;
    });
  }

  // 3. Interactive iPhone / Android lockdown checklist (saved in localStorage)
  var STORAGE_KEY = "swl_device_lockdown_v1";
  var boxes = document.querySelectorAll("[data-lock-item]");
  var progEl = document.getElementById("dev-checklist-progress");
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch {}

  function updateProgress() {
    var done = 0;
    boxes.forEach(function (b) { if (b.checked) done++; });
    if (progEl) progEl.textContent = done + " of " + boxes.length + " steps checked";
  }

  boxes.forEach(function (b) {
    var id = b.getAttribute("data-lock-item");
    if (saved[id]) b.checked = true;
    b.addEventListener("change", function () {
      saved[id] = b.checked;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch {}
      updateProgress();
    });
  });
  updateProgress();

  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () { return "Personal Privacy & Device Lockdown Pack"; });
  }

  var deferredInstall = null;
  var instBtn = document.getElementById("dev-install-btn");
  var instHint = document.getElementById("dev-install-hint");
  if (instBtn) {
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      deferredInstall = e;
      instBtn.hidden = false;
    });
    instBtn.addEventListener("click", function () {
      if (!deferredInstall) return;
      deferredInstall.prompt();
      deferredInstall.userChoice.then(function () { deferredInstall = null; instBtn.hidden = true; });
    });
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent || "") && !window.navigator.standalone && instHint) {
      instHint.hidden = false;
    }
  }

})();
