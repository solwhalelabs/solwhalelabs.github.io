(function () {
  "use strict";
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev";
  var STORE_KEY = "swl_wifi_lockdown_v1";

  var runBtn = document.getElementById("wifi-run-btn");
  var netOut = document.getElementById("wifi-net-out");
  var rtcOut = document.getElementById("wifi-rtc-out");

  function setRows(el, rows) {
    if (!el) return;
    el.hidden = false;
    el.textContent = "";
    var ul = document.createElement("ul");
    ul.className = "sc-check-list";
    rows.forEach(function (r) {
      var li = document.createElement("li");
      li.className = "sc-check-item";
      var head = document.createElement("div");
      head.className = "sc-check-head";
      var badge = document.createElement("span");
      badge.className = "sc-badge sc-st-" + (r.status || "pass");
      badge.textContent = (r.status || "info").toUpperCase();
      var title = document.createElement("strong");
      title.textContent = r.label;
      head.appendChild(badge);
      head.appendChild(title);
      var p = document.createElement("p");
      p.className = "sc-check-detail";
      p.textContent = r.value;
      li.appendChild(head);
      li.appendChild(p);
      ul.appendChild(li);
    });
    el.appendChild(ul);
  }

  function runWebRtcCheck() {
    return new Promise(function (resolve) {
      var RTCPeer = window.RTCPeerConnection || window.webkitRTCPeerConnection;
      if (!RTCPeer) {
        resolve({ supported: false, localIps: [], srflxIps: [] });
        return;
      }
      var localIps = {};
      var srflxIps = {};
      var done = false;
      var pc;
      try {
        pc = new RTCPeer({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      } catch (e) {
        resolve({ supported: false, localIps: [], srflxIps: [] });
        return;
      }
      function finish() {
        if (done) return;
        done = true;
        try { pc.close(); } catch (e) {}
        resolve({
          supported: true,
          localIps: Object.keys(localIps),
          srflxIps: Object.keys(srflxIps),
        });
      }
      var timer = setTimeout(finish, 3200);
      pc.onicecandidate = function (ev) {
        if (!ev || !ev.candidate || !ev.candidate.candidate) {
          clearTimeout(timer);
          finish();
          return;
        }
        var c = ev.candidate.candidate;
        var m = c.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
        if (m) {
          var ip = m[1];
          if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(ip)) {
            localIps[ip] = true;
          } else {
            srflxIps[ip] = true;
          }
        }
      };
      try {
        pc.createDataChannel("swl");
        pc.createOffer().then(function (offer) {
          return pc.setLocalDescription(offer);
        }).catch(function () {
          clearTimeout(timer);
          finish();
        });
      } catch (e) {
        clearTimeout(timer);
        finish();
      }
    });
  }

  function runChecks() {
    if (runBtn) { runBtn.disabled = true; runBtn.textContent = "Checking connection..."; }
    fetch(API + "/network-check")
      .then(function (res) { return res.json(); })
      .then(function (d) {
        var loc = [d.city, d.region, d.country].filter(Boolean).join(", ") || "Not reported";
        var isp = [d.asOrganization, d.asn ? "AS" + d.asn : ""].filter(Boolean).join(" ") || "Not reported";
        var tlsOk = d.tlsVersion && /1\.[23]/.test(d.tlsVersion);
        setRows(netOut, [
          { label: "External IP visible to websites", value: d.ip || "Unknown", status: "pass" },
          { label: "ISP / Network (ASN)", value: isp, status: "pass" },
          { label: "Rough location exposed by IP", value: loc, status: "warn" },
          { label: "Connection encryption & protocol", value: (d.tlsVersion || "Unknown TLS") + " · " + (d.httpProtocol || "HTTP"), status: tlsOk ? "pass" : "warn" },
        ]);
      })
      .catch(function () {
        setRows(netOut, [
          { label: "Connection check", value: "Could not reach the network-check endpoint right now.", status: "warn" },
        ]);
      });

    runWebRtcCheck().then(function (r) {
      if (!r.supported) {
        setRows(rtcOut, [
          { label: "WebRTC ICE check", value: "WebRTC peer connections are disabled or unavailable in this browser.", status: "pass" },
        ]);
      } else if (r.localIps.length > 0) {
        setRows(rtcOut, [
          { label: "Local LAN IP exposed via WebRTC", value: "Exposed local address(es): " + r.localIps.join(", ") + ". Disable WebRTC local IP sharing in your browser privacy settings.", status: "warn" },
        ]);
      } else {
        setRows(rtcOut, [
          { label: "WebRTC local IP check", value: "No raw local LAN IPv4 addresses were exposed in browser ICE candidates (mDNS or masked).", status: "pass" },
        ]);
      }
      if (runBtn) { runBtn.disabled = false; runBtn.textContent = "Re-run Wi-Fi & connection check"; }
    });
  }

  if (runBtn) {
    runBtn.addEventListener("click", runChecks);
    runChecks();
  }

  // Interactive Home-Router Hardening Checklist (saved in localStorage)
  var boxes = Array.prototype.slice.call(document.querySelectorAll("input[data-wifi-item]"));
  var progEl = document.getElementById("wifi-checklist-progress");
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {}; } catch (e) {}

  function updateProgress() {
    var done = 0;
    boxes.forEach(function (b) { if (b.checked) done += 1; });
    if (progEl) progEl.textContent = done + " of " + boxes.length + " steps checked";
  }

  boxes.forEach(function (b) {
    var k = b.getAttribute("data-wifi-item");
    if (saved[k]) b.checked = true;
    b.addEventListener("change", function () {
      saved[k] = !!b.checked;
      try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch (e) {}
      updateProgress();
    });
  });
  updateProgress();

  if (window.SWLPay) {
    window.SWLPay.wirePayButtons(document, function () { return "Home Wi-Fi & Device Lockdown Kit"; });
  }
})();
