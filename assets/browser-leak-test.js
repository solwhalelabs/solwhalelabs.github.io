(function () {
  "use strict";
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev";
  var byId = function (id) { return document.getElementById(id); };
  var list = byId("leak-results");
  if (!list) return;

  var order = ["canvas", "webgl", "device", "tracking", "cookies", "webrtc", "ip"];
  var labels = {
    canvas: "Canvas fingerprint",
    webgl: "WebGL GPU",
    device: "Device signals",
    tracking: "Tracking signals",
    cookies: "Cookie tracking",
    webrtc: "WebRTC network",
    ip: "Connection IP"
  };
  var weights = { canvas: 15, webgl: 15, device: 15, tracking: 15, cookies: 10, webrtc: 20, ip: 10 };
  var results = {};
  var running = false;
  var score = null;
  var share = byId("share-score");
  var rerun = byId("dev-rtc-btn");
  var fixBar = byId("fix-bar");
  var fixExpandBtn = byId("fix-expand-btn");
  var fixesExpanded = false;
  var fixes = {
    canvas: {
      steps: "Turn on fingerprint protection in your browser settings, or switch to a hardened browser that randomises canvas output per session.",
      cta: "Block canvas fingerprinting in SolWhale Browser →",
      href: "/browser/"
    },
    webgl: {
      steps: "Disable WebGL for untrusted sites in browser settings so websites cannot read your exact GPU model and driver string.",
      cta: "Mask GPU signals in SolWhale Browser →",
      href: "/browser/"
    },
    device: {
      steps: "Limit hardware, timezone, and screen-size entropy by using a browser with built-in anti-fingerprinting defaults.",
      cta: "Reduce device signals with SolWhale Browser →",
      href: "/browser/"
    },
    tracking: {
      steps: "Enable Global Privacy Control and Do Not Track in browser settings, and use strict tracker blocking.",
      cta: "Enable built-in tracker blocking in SolWhale Browser →",
      href: "/browser/"
    },
    cookies: {
      steps: "Block third-party cookies in browser settings and clear site storage when you close tabs (or use 1-Tap Burn).",
      cta: "Use 1-Tap Burn in SolWhale Browser →",
      href: "/browser/"
    },
    webrtc: {
      steps: "Restrict WebRTC IP handling in your browser settings or route connections through Tor / a VPN so local addresses stay hidden.",
      cta: "Route via built-in Tor in SolWhale Browser →",
      href: "/browser/"
    },
    ip: {
      steps: "Route your browsing through Tor or a trusted VPN so websites cannot tie visits to your home or mobile network address.",
      cta: "Hide your IP with SolWhale Browser →",
      href: "/browser/"
    }
  };

  order.forEach(function (key) {
    var li = document.createElement("li");
    li.className = "sw-result";
    li.id = "result-" + key;
    var main = document.createElement("div");
    main.className = "sw-result-main";
    var label = document.createElement("span");
    label.className = "sw-result-label";
    label.textContent = labels[key];
    var status = document.createElement("span");
    status.className = "sw-result-status";
    main.appendChild(label);
    main.appendChild(status);
    var detail = document.createElement("div");
    detail.className = "sw-result-detail";
    var fix = document.createElement("details");
    fix.className = "sw-fix";
    fix.hidden = true;
    var sum = document.createElement("summary");
    sum.className = "sw-fix-toggle";
    sum.textContent = "How to fix";
    var body = document.createElement("div");
    body.className = "sw-fix-body";
    var p = document.createElement("p");
    p.textContent = fixes[key].steps;
    var link = document.createElement("a");
    link.className = "sw-fix-link";
    link.href = fixes[key].href;
    link.textContent = fixes[key].cta;
    body.appendChild(p);
    body.appendChild(link);
    fix.appendChild(sum);
    fix.appendChild(body);
    li.appendChild(main);
    li.appendChild(detail);
    li.appendChild(fix);
    list.appendChild(li);
  });

  function set(key, status, detail, fraction) {
    results[key] = { status: status, detail: detail || "", fraction: fraction };
    var li = byId("result-" + key);
    var st = li.querySelector(".sw-result-status");
    st.textContent = status;
    li.querySelector(".sw-result-detail").textContent = detail || "";
    var state = fraction === null ? "unknown" : fraction >= 0.6 ? "exposed" : fraction > 0 ? "partial" : "hidden";
    li.dataset.state = state;
    var fixEl = li.querySelector(".sw-fix");
    if (fixEl) {
      fixEl.hidden = !(state === "exposed" || state === "partial");
      if (fixEl.hidden) fixEl.open = false;
    }
  }

  async function hash(text) {
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      try {
        var buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
      } catch (e) {}
    }
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function drawCanvas() {
    var c = document.createElement("canvas");
    c.width = 280;
    c.height = 70;
    var x = c.getContext("2d");
    if (!x) throw new Error("unavailable");
    x.textBaseline = "top";
    x.font = "18px Arial";
    x.fillStyle = "#f60";
    x.fillRect(100, 1, 62, 20);
    x.fillStyle = "#069";
    x.fillText("SolWhale fingerprint, <canvas> 1.0", 2, 15);
    x.fillStyle = "rgba(102, 204, 0, 0.7)";
    x.fillText("SolWhale fingerprint, <canvas> 1.0", 4, 17);
    x.globalCompositeOperation = "multiply";
    x.beginPath();
    x.arc(50, 40, 20, 0, Math.PI * 2);
    x.fillStyle = "#c0c";
    x.fill();
    return c.toDataURL();
  }

  async function canvasCheck() {
    try {
      var first = await hash(drawCanvas());
      var second = await hash(drawCanvas());
      if (first === second) set("canvas", "Stable fingerprint signal", "Hash " + first.slice(0, 16), 1);
      else set("canvas", "Randomized canvas output", "Hash " + first.slice(0, 16), 0.3);
    } catch (e) {
      set("canvas", "Canvas access blocked", "", 0);
    }
  }

  function webglCheck() {
    var gl = null;
    try {
      var c = document.createElement("canvas");
      gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (!gl) throw new Error("unavailable");
      var ext = gl.getExtension("WEBGL_debug_renderer_info");
      var detailed = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
      var renderer = String(detailed || gl.getParameter(gl.RENDERER) || "");
      var generic = /^(webkit webgl|mozilla|brave|unknown|redacted)$/i.test(renderer.trim());
      if (!renderer) set("webgl", "GPU details hidden", "", 0);
      else if (detailed && !generic) set("webgl", "Graphics hardware exposed", renderer, 1);
      else set("webgl", "Limited graphics details", renderer, 0.4);
    } catch (e) {
      set("webgl", "WebGL access blocked", "", 0);
    } finally {
      try {
        var lose = gl && gl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
      } catch (e) {}
    }
  }

  function deviceCheck() {
    var parts = [];
    var count = 0;
    function add(value) { if (value) { parts.push(value); count++; } }
    add(navigator.hardwareConcurrency ? navigator.hardwareConcurrency + " CPU threads" : "");
    add(navigator.deviceMemory ? navigator.deviceMemory + " GB memory" : "");
    if (window.screen && screen.width && screen.height) {
      add(screen.width + " × " + screen.height + " · " + screen.colorDepth + "-bit · " + (window.devicePixelRatio || 1) + "× DPR");
    }
    try { add(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) {}
    add((navigator.languages && navigator.languages.length ? navigator.languages.join(", ") : navigator.language) || "");
    var fraction = Math.min(1, count / 5);
    set("device", count >= 4 ? "Device details exposed" : count > 0 ? "Some device details" : "Device details hidden", parts.join(" · "), fraction);
  }

  function trackingCheck() {
    var gpc = navigator.globalPrivacyControl === true;
    var dnt = navigator.doNotTrack === "1" || navigator.doNotTrack === "yes" || window.doNotTrack === "1";
    var detail = "Do Not Track: " + (dnt ? "on" : "off") + " · Global Privacy Control: " + (gpc ? "on" : "off");
    if (gpc && dnt) set("tracking", "Both opt-outs enabled", detail, 0);
    else if (gpc) set("tracking", "Global opt-out enabled", detail, 0.2);
    else if (dnt) set("tracking", "Do Not Track enabled", detail, 0.4);
    else set("tracking", "No opt-out signal", detail, 1);
  }

  async function cookieCheck() {
    if (!navigator.cookieEnabled) {
      set("cookies", "Cookies fully disabled", "Third-party cookies: blocked", 0);
      return;
    }
    // A top-level document cannot read another site's cookie settings.
    // In an embedded cross-origin context, Storage Access reports that access.
    if (window.top !== window.self && typeof document.hasStorageAccess === "function") {
      try {
        var access = await document.hasStorageAccess();
        if (access) set("cookies", "Embedded cookies accessible", "This embedded page has cookie access", 1);
        else set("cookies", "Embedded cookies restricted", "This embedded page lacks cookie access", 0.2);
        return;
      } catch (e) {}
    }
    set("cookies", "Browser cookies enabled", "Third-party cookies: cannot determine from this page", null);
  }

  async function ipCheck() {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 1800);
    try {
      var req = fetch(API + "/ip", { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: ctrl ? ctrl.signal : undefined });
      var timeout = new Promise(function (_, reject) { setTimeout(function () { reject(new Error("timeout")); }, 1900); });
      var r = await Promise.race([req, timeout]);
      if (!r.ok) throw new Error("unavailable");
      var info = await r.json();
      if (!info || !info.ip) throw new Error("unavailable");
      set("ip", "Connection address visible", [info.ip, info.country, info.tlsVersion].filter(Boolean).join(" · "), 1);
      return info;
    } catch (e) {
      set("ip", "Connection check unavailable", "", null);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function isIP(value) {
    return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || (value.indexOf(":") !== -1 && /^[0-9a-f:.]+$/i.test(value));
  }

  function webrtcCheck() {
    return new Promise(function (resolve) {
      var candidates = [];
      if (typeof RTCPeerConnection !== "function") { resolve(candidates); return; }
      var pc = null;
      var done = false;
      var timer = null;
      var early = null;
      function finish() {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(early);
        try { if (pc) pc.close(); } catch (e) {}
        resolve(candidates);
      }
      try {
        pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });
        pc.createDataChannel("chk");
        pc.onicecandidate = function (ev) {
          if (!ev || !ev.candidate) { finish(); return; }
          var c = ev.candidate;
          var m = (c.candidate || "").match(/candidate:\S+ \d+ \S+ \d+ (\S+) /);
          var address = c.address || (m && m[1]);
          if (address && candidates.indexOf(address) === -1) candidates.push(address);
          if ((c.type === "srflx" || / typ srflx /.test(c.candidate || "")) && !early) early = setTimeout(finish, 250);
        };
        timer = setTimeout(finish, 1800);
        pc.createOffer().then(function (o) {
          if (!done) return pc.setLocalDescription(o);
        }).catch(finish);
      } catch (e) {
        finish();
      }
    });
  }

  function renderWebRTC(candidates, info) {
    var ips = candidates.filter(isIP);
    if (ips.length) {
      var different = info && info.ip && ips.some(function (ip) {
        return ip !== info.ip && !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|169\.254\.|fc|fd|fe80)/i.test(ip) && ((ip.indexOf(":") !== -1) === (info.ip.indexOf(":") !== -1));
      });
      set("webrtc", different ? "Different network address" : "Network address exposed", candidates.join(", "), 1);
    } else if (candidates.length) {
      set("webrtc", "Local addresses masked", "Only masked network candidates observed", 0.25);
    } else {
      set("webrtc", "No addresses exposed", "", 0);
    }
  }

  function finishScore() {
    var earned = 0;
    var total = 0;
    order.forEach(function (key) {
      var r = results[key];
      if (r && r.fraction !== null) {
        earned += weights[key] * r.fraction;
        total += weights[key];
      }
    });
    score = total ? Math.max(0, Math.min(100, Math.round(100 * earned / total))) : 0;
    byId("exposure-score").textContent = String(score);
    byId("exposure-bar").setAttribute("value", String(score));
    byId("exposure-bar").value = score;
    byId("exposure-level").textContent = score >= 75 ? "High exposure" : score >= 45 ? "Moderate exposure" : score >= 20 ? "Low exposure" : "Minimal exposure";
    var text = "My browser exposure score is " + score + "/100. Test yours: https://solwhalelabs.com/device-check/ @solwhalelabs";
    share.href = "https://x.com/intent/tweet?text=" + encodeURIComponent(text);
    share.removeAttribute("aria-disabled");
    var exposedCount = 0;
    order.forEach(function (key) {
      var r = results[key];
      if (r && r.fraction !== null && r.fraction > 0) exposedCount++;
    });
    if (fixBar && fixExpandBtn) {
      fixesExpanded = false;
      fixBar.hidden = exposedCount === 0;
      fixExpandBtn.textContent = "Show fixes (" + exposedCount + ")";
    }
  }

  async function run() {
    if (running) return;
    running = true;
    rerun.disabled = true;
    results = {};
    byId("exposure-score").textContent = "—";
    byId("exposure-level").textContent = "Checking your browser";
    byId("exposure-bar").value = 0;
    share.setAttribute("aria-disabled", "true");
    share.removeAttribute("href");
    if (fixBar) fixBar.hidden = true;
    fixesExpanded = false;
    order.forEach(function (key) { set(key, "Checking this signal", "", null); });

    var ipPromise = ipCheck();
    var rtcPromise = webrtcCheck();
    var local = Promise.all([canvasCheck(), cookieCheck()]);
    webglCheck();
    deviceCheck();
    trackingCheck();
    var values = await Promise.all([ipPromise, rtcPromise, local]);
    renderWebRTC(values[1], values[0]);
    finishScore();
    running = false;
    rerun.disabled = false;
  }

  share.addEventListener("click", function (e) {
    if (share.getAttribute("aria-disabled") === "true") e.preventDefault();
  });
  rerun.addEventListener("click", run);
  if (fixExpandBtn) {
    fixExpandBtn.addEventListener("click", function () {
      var items = Array.from(list.querySelectorAll(".sw-fix:not([hidden])"));
      if (!items.length) return;
      fixesExpanded = !fixesExpanded;
      items.forEach(function (d) { d.open = fixesExpanded; });
      fixExpandBtn.textContent = fixesExpanded ? "Hide fixes" : "Show fixes (" + items.length + ")";
      if (fixesExpanded) list.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  var breach = byId("breach-email-out");
  if (breach) {
    new MutationObserver(function () {
      breach.querySelectorAll("a").forEach(function (a) {
        var href = a.getAttribute("href") || "";
        if (/buy\.stripe\.com/i.test(href) || href.indexOf("/security/#packages") === 0) a.remove();
      });
    }).observe(breach, { childList: true, subtree: true });
  }

  run();
})();
