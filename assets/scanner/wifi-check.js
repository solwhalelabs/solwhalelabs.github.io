(function () {
  "use strict";

  var STORE_KEY = "swl_router_camera_check_v1";

  /* Curated local dataset of common end-of-life (EOL) or unpatched router & IP camera families. */
  var EOL_DEVICES = [
    { pattern: /\bwrt54g|\be1200\b|\be2500\b|\bea6500\b|\be4200\b/i, name: "Linksys legacy router family", note: "No longer receives vendor security updates; known remote takeover flaws remain unpatched." },
    { pattern: /\bdir-?600\b|\bdir-?615\b|\bdir-?815\b|\bdir-?850l\b|\bdir-?868l\b|\bdir-?816\b/i, name: "D-Link DIR legacy router", note: "End-of-life series frequently targeted by botnets for command injection and DNS hijacking." },
    { pattern: /\bdcs-?930|\bdcs-?932|\bdcs-?942|\bdcs-?5020/i, name: "D-Link DCS legacy IP camera", note: "End-of-life camera line with unpatched remote access and stream-disclosure issues." },
    { pattern: /\br7000\b|\br6400\b|\br6250\b|\bwnr2000\b|\bwndr3700\b|\bdgn2200\b/i, name: "Netgear legacy router family", note: "End-of-support hardware; stock firmware no longer receives security fixes." },
    { pattern: /\btl-?wr841|\btl-?wr940|\btl-?wr740|\barcher\s*c5\b|\barcher\s*c7\b/i, name: "TP-Link legacy router series", note: "Older hardware revisions are end-of-life and no longer receive vendor patches." },
    { pattern: /\brt-?n12\b|\brt-?n66u\b|\brt-?ac66u\b|\brt-?ac68u\b|\brt-?ac87u\b/i, name: "ASUS legacy RT series", note: "Moved to end-of-life status by the manufacturer; replace or move to actively supported firmware." },
    { pattern: /\bnas326\b|\bnas540\b|\bnas542\b|\bzyxel\s*(emg|vmg|usg\s*40)/i, name: "Zyxel end-of-life gateway/NAS", note: "Actively scanned by automated exploit kits when left reachable or unpatched." },
    { pattern: /\bvigor\s*(2960|3900|300b)/i, name: "DrayTek legacy Vigor model", note: "End-of-life business router family; replace with a currently supported model." },
    { pattern: /\bhikvision\b.*\bds-?2cd2032|\bhikvision\b.*\bds-?2cd2/i, name: "Hikvision older DS-2CD series", note: "Older firmware revisions carry critical remote-code vulnerabilities; isolate from the internet and update or replace." },
    { pattern: /\bfoscam\b.*\bfi89|\bfoscam\b.*\bfi9821/i, name: "Foscam legacy IP camera", note: "End-of-life camera line with known credential and stream exposure flaws." },
    { pattern: /\bwyze\s*cam\s*v1\b|\barlo\s*(pro\s*1|original)\b/i, name: "End-of-life smart camera (Wyze v1 / Arlo Gen 1)", note: "Vendor security support ended; replace the camera or keep it strictly off sensitive networks." },
    { pattern: /\bbelkin\b.*(\bn600\b|\bf9k)/i, name: "Belkin legacy router", note: "End-of-life hardware no longer receiving security updates." }
  ];

  var PORT_INFO = {
    "22": {
      sev: "high",
      title: "Port 22 (SSH) exposed",
      detail: "Exposed SSH invites constant brute-force login attempts against your router or local servers.",
      step: "Close port 22 forwarding on your router. If you need remote shell access, use a WireGuard or Tailscale VPN instead."
    },
    "23": {
      sev: "critical",
      title: "Port 23 (Telnet) exposed",
      detail: "Telnet sends logins in plain text and is the #1 entry point for router and camera botnets.",
      step: "Disable Telnet completely in your router and camera settings and remove any port 23 forwarding rules immediately."
    },
    "80": {
      sev: "high",
      title: "Port 80 (HTTP) exposed",
      detail: "Unencrypted HTTP admin panels let attackers sniff logins and exploit unpatched web interfaces.",
      step: "Remove port 80 forwarding and disable HTTP remote management on your router and cameras."
    },
    "443": {
      sev: "medium",
      title: "Port 443 (HTTPS Admin) exposed",
      detail: "Even encrypted admin pages are targeted by zero-day and credential-stuffing bots when exposed online.",
      step: "Disable external HTTPS admin access on your router unless strictly required, and restrict access to your local network or VPN."
    },
    "554": {
      sev: "critical",
      title: "Port 554 (RTSP Camera Stream) exposed",
      detail: "Open RTSP ports expose live video feeds from IP cameras and NVRs directly to anyone scanning the internet.",
      step: "Delete port 554 forwarding immediately and disable direct RTSP exposure on your router. Use an app with 2FA or a VPN for remote viewing."
    },
    "8080": {
      sev: "high",
      title: "Port 8080 (Alt Web / Camera Admin) exposed",
      detail: "Port 8080 is heavily scanned for router admin panels, DVRs, and smart camera web logins.",
      step: "Remove port 8080 forwarding and disable alternate-port web management."
    },
    "3389": {
      sev: "critical",
      title: "Port 3389 (Remote Desktop / RDP) exposed",
      detail: "Direct RDP exposure is a primary vector for ransomware and full Windows machine takeover.",
      step: "Remove port 3389 forwarding immediately. Access office or home PCs only over a VPN with 2FA."
    }
  };

  var form = document.getElementById("router-check-form");
  var modelEl = document.getElementById("rc-model");
  var fwEl = document.getElementById("rc-fw-age");
  var wifiSecEl = document.getElementById("rc-wifi-sec");
  var upnpEl = document.getElementById("rc-upnp");
  var wanEl = document.getElementById("rc-wan-admin");
  var credsEl = document.getElementById("rc-default-creds");
  var guestEl = document.getElementById("rc-no-guest");
  var dnsEl = document.getElementById("rc-dns");
  var camAuthEl = document.getElementById("rc-cam-auth");
  var portsWrap = document.getElementById("rc-ports");
  var resetBtn = document.getElementById("rc-reset");
  var outEl = document.getElementById("rc-out");

  if (!form || !outEl) return;

  function getSelectedPorts() {
    var ports = [];
    if (!portsWrap) return ports;
    var btns = portsWrap.querySelectorAll(".ah-port-chip");
    for (var i = 0; i < btns.length; i++) {
      if (btns[i].getAttribute("aria-pressed") === "true") {
        ports.push(btns[i].getAttribute("data-port"));
      }
    }
    return ports;
  }

  function readState() {
    return {
      model: (modelEl.value || "").trim(),
      fwAge: fwEl.value,
      wifiSec: wifiSecEl.value,
      upnp: Boolean(upnpEl.checked),
      wanAdmin: Boolean(wanEl.checked),
      defaultCreds: Boolean(credsEl.checked),
      noGuest: Boolean(guestEl.checked),
      dnsCheck: Boolean(dnsEl.checked),
      camAuth: Boolean(camAuthEl.checked),
      ports: getSelectedPorts()
    };
  }

  function saveState(st) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(st));
    } catch (e) {}
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function applyState(st) {
    if (!st) return;
    if (typeof st.model === "string") modelEl.value = st.model;
    if (typeof st.fwAge === "string") fwEl.value = st.fwAge;
    if (typeof st.wifiSec === "string") wifiSecEl.value = st.wifiSec;
    upnpEl.checked = Boolean(st.upnp);
    wanEl.checked = Boolean(st.wanAdmin);
    credsEl.checked = Boolean(st.defaultCreds);
    guestEl.checked = Boolean(st.noGuest);
    dnsEl.checked = Boolean(st.dnsCheck);
    camAuthEl.checked = Boolean(st.camAuth);
    var savedPorts = Array.isArray(st.ports) ? st.ports : [];
    var btns = portsWrap.querySelectorAll(".ah-port-chip");
    for (var i = 0; i < btns.length; i++) {
      var p = btns[i].getAttribute("data-port");
      btns[i].setAttribute("aria-pressed", savedPorts.indexOf(p) !== -1 ? "true" : "false");
    }
  }

  function matchEol(modelStr) {
    if (!modelStr) return null;
    for (var i = 0; i < EOL_DEVICES.length; i++) {
      if (EOL_DEVICES[i].pattern.test(modelStr)) {
        return EOL_DEVICES[i];
      }
    }
    return null;
  }

  function evaluate(st) {
    var items = [];
    var steps = [];

    var eol = matchEol(st.model);
    if (eol) {
      items.push({
        sev: "critical",
        title: "End-of-life hardware detected: " + eol.name,
        detail: eol.note,
        action: "Plan an immediate hardware replacement with an actively supported router or camera model."
      });
      steps.push({
        label: "Replace end-of-life hardware (" + eol.name + ")",
        text: "Unpatched routers and cameras cannot be fully defended by settings alone. Replace with a current model that receives automatic security updates."
      });
    } else if (st.model) {
      items.push({
        sev: "ok",
        title: "Model checked against EOL list: " + st.model,
        detail: "Not matched to our legacy end-of-life router/camera list. Confirm on the manufacturer support page that firmware updates are still active."
      });
    }

    if (st.fwAge === "over_two") {
      items.push({
        sev: "critical",
        title: "Firmware is over 2 years old",
        detail: "Routers and cameras running firmware older than two years almost always contain known remote takeover flaws.",
        action: "Log into your router and camera apps today, install the latest firmware, and enable automatic updates."
      });
      steps.push({
        label: "Update firmware immediately",
        text: "Open your router admin page (often 192.168.1.1 or 192.168.0.1) and camera companion app, install the latest official firmware, and turn on auto-updates."
      });
    } else if (st.fwAge === "unknown") {
      items.push({
        sev: "high",
        title: "Firmware age is unknown or never updated",
        detail: "Unchecked routers often stay on factory firmware for years after critical vulnerabilities are disclosed.",
        action: "Check the firmware version in your router and camera settings and apply any pending updates."
      });
      steps.push({
        label: "Check and update router & camera firmware",
        text: "Sign in to your router admin page and every smart-camera app to install pending firmware updates and enable automatic updates."
      });
    } else if (st.fwAge === "two_years") {
      items.push({
        sev: "medium",
        title: "Firmware last updated 1 to 2 years ago",
        detail: "Several router and camera security patches are released each year.",
        action: "Check for a newer firmware release and enable automatic updates if your model supports it."
      });
      steps.push({
        label: "Install latest firmware patch",
        text: "Check the System or Administration tab in your router settings for a newer firmware build."
      });
    } else {
      items.push({
        sev: "ok",
        title: "Firmware updated within the last year",
        detail: "Keep automatic updates switched on and check smart-camera apps quarterly."
      });
    }

    if (st.wifiSec === "open") {
      items.push({
        sev: "critical",
        title: "Wi-Fi encryption is open or unconfirmed",
        detail: "Anyone within radio range can join your network, inspect traffic, and reach local devices.",
        action: "Switch Wi-Fi security to WPA3 or WPA2-AES with a unique 16+ character passphrase."
      });
      steps.push({
        label: "Enable WPA3 or WPA2-AES encryption",
        text: "In Wireless Settings, set Security Mode to WPA3-Personal (or WPA2/WPA3 Mixed) and create a unique 16+ character Wi-Fi password."
      });
    } else if (st.wifiSec === "wep_tkip") {
      items.push({
        sev: "critical",
        title: "Outdated WEP or WPA-TKIP encryption in use",
        detail: "WEP and TKIP can be cracked in minutes using standard tools.",
        action: "Upgrade Wi-Fi encryption to WPA2-AES or WPA3 immediately."
      });
      steps.push({
        label: "Replace WEP/TKIP with WPA2-AES or WPA3",
        text: "Open Wireless Settings, disable WEP and TKIP, and switch to WPA2-AES or WPA3."
      });
    } else {
      items.push({
        sev: "ok",
        title: "Modern Wi-Fi encryption (" + (st.wifiSec === "wpa3" ? "WPA3" : "WPA2-AES") + ")",
        detail: "Strong wireless encryption is configured. Disable WPS (Wi-Fi Protected Setup) as well."
      });
    }

    if (st.wanAdmin) {
      items.push({
        sev: "critical",
        title: "Remote WAN management is enabled",
        detail: "Your router login page is reachable from anywhere on the internet, making it an easy target for automated takeover.",
        action: "Turn off Remote Management / WAN Admin Access in router administration settings."
      });
      steps.push({
        label: "Disable Remote WAN Management",
        text: "In your router under Administration or Remote Access, turn off Remote Management (HTTP and HTTPS) so the admin page only loads from inside your local network."
      });
    }

    if (st.defaultCreds) {
      items.push({
        sev: "critical",
        title: "Default admin or Wi-Fi credentials still in use",
        detail: "Factory passwords from stickers and manuals are built into automated router and camera hijackers.",
        action: "Change both the router admin login and Wi-Fi passphrase to unique, randomly generated passwords."
      });
      steps.push({
        label: "Change factory admin and Wi-Fi passwords",
        text: "Set a unique 16+ character router admin password (separate from your Wi-Fi password) and save it in a password manager."
      });
    }

    if (st.upnp) {
      items.push({
        sev: "high",
        title: "UPnP (Universal Plug and Play) is enabled",
        detail: "UPnP lets any smart gadget or infected device silently open inbound firewall ports without your approval.",
        action: "Disable UPnP in your router WAN, NAT, or Advanced settings."
      });
      steps.push({
        label: "Turn off UPnP on your router",
        text: "Open Advanced, NAT, or WAN settings in your router and switch UPnP to Off, then reboot the router to clear stale port mappings."
      });
    }

    if (st.noGuest) {
      items.push({
        sev: "high",
        title: "Smart cameras and IoT devices share your main Wi-Fi",
        detail: "If a cheap camera or smart plug is compromised, attackers can pivot straight to your laptops, phones, and local files.",
        action: "Enable Guest Wi-Fi with client isolation and move all smart cameras, TVs, and IoT devices onto it."
      });
      steps.push({
        label: "Isolate smart cameras on Guest Wi-Fi",
        text: "Turn on your router Guest Network, enable 'Isolate clients / Block local network access', and reconnect all smart cameras and IoT gadgets to that SSID."
      });
    }

    if (st.camAuth) {
      items.push({
        sev: "high",
        title: "Smart cameras lack 2FA or unique passwords",
        detail: "Reused passwords from past breaches are used daily to log into smart-camera cloud accounts and view live feeds.",
        action: "Enable app-based 2FA on every camera account and set a unique password for each camera and companion app."
      });
      steps.push({
        label: "Lock down smart camera accounts with 2FA",
        text: "Open each camera app, set a unique password, turn on 2FA (authenticator app where available), and revoke any unknown shared users."
      });
    }

    if (st.dnsCheck) {
      items.push({
        sev: "medium",
        title: "Router DNS servers have not been checked",
        detail: "Attackers who compromise a router often swap its DNS servers to hijack banking, email, and crypto logins.",
        action: "Inspect WAN DNS settings and pin them to a known resolver such as Cloudflare (1.1.1.1 / 1.0.0.1) or Quad9 (9.9.9.9)."
      });
      steps.push({
        label: "Check and lock your router DNS",
        text: "Open WAN / Internet settings in your router. If you see unfamiliar IP addresses in DNS, replace them with 1.1.1.1 and 1.0.0.1 (or 9.9.9.9 for malware blocking)."
      });
    }

    for (var i = 0; i < st.ports.length; i++) {
      var info = PORT_INFO[st.ports[i]];
      if (!info) continue;
      items.push({
        sev: info.sev,
        title: info.title,
        detail: info.detail,
        action: info.step
      });
      steps.push({
        label: "Close port " + st.ports[i],
        text: info.step
      });
    }

    if (steps.length === 0) {
      steps.push({
        label: "Maintain quarterly router hygiene",
        text: "Confirm WPS is off, check connected devices monthly for unknown hardware, and keep automatic firmware updates enabled."
      });
    }

    return { items: items, steps: steps };
  }

  function render(result) {
    outEl.textContent = "";
    outEl.hidden = false;

    var counts = { critical: 0, high: 0, medium: 0, ok: 0 };
    for (var i = 0; i < result.items.length; i++) {
      var s = result.items[i].sev;
      if (counts[s] !== undefined) counts[s]++;
    }

    var summary = document.createElement("div");
    summary.className = "ah-summary";

    var top = document.createElement("div");
    top.className = "ah-summary-top";

    var titleWrap = document.createElement("div");
    var h2 = document.createElement("h2");
    if (counts.critical > 0) {
      h2.textContent = "Immediate router or camera takeover risks found";
    } else if (counts.high > 0) {
      h2.textContent = "High-priority network exposures need lockdown";
    } else if (counts.medium > 0) {
      h2.textContent = "Minor hardening items to tidy up";
    } else {
      h2.textContent = "No major takeover risks selected";
    }

    var meta = document.createElement("p");
    meta.className = "ah-meta";
    meta.textContent = "Local browser evaluation — zero network packets sent.";

    titleWrap.appendChild(h2);
    titleWrap.appendChild(meta);
    top.appendChild(titleWrap);
    summary.appendChild(top);

    var pills = document.createElement("div");
    pills.className = "ah-counts";
    var defs = [
      { key: "critical", label: "Critical" },
      { key: "high", label: "High" },
      { key: "medium", label: "Medium" },
      { key: "ok", label: "Good" }
    ];
    for (var d = 0; d < defs.length; d++) {
      var pill = document.createElement("span");
      pill.className = "ah-pill ah-pill-" + defs[d].key;
      pill.textContent = counts[defs[d].key] + " " + defs[d].label;
      pills.appendChild(pill);
    }
    summary.appendChild(pills);
    outEl.appendChild(summary);

    var ul = document.createElement("ul");
    ul.className = "ah-check-list";
    for (var j = 0; j < result.items.length; j++) {
      var item = result.items[j];
      var li = document.createElement("li");
      li.className = "ah-check ah-check-" + item.sev;

      var head = document.createElement("div");
      head.className = "ah-check-head";

      var badge = document.createElement("span");
      badge.className = "ah-badge ah-badge-" + item.sev;
      badge.textContent = item.sev === "ok" ? "OK" : item.sev.toUpperCase();

      var h3 = document.createElement("h3");
      h3.textContent = item.title;

      head.appendChild(badge);
      head.appendChild(h3);
      li.appendChild(head);

      var p = document.createElement("p");
      p.textContent = item.detail;
      li.appendChild(p);

      if (item.action) {
        var act = document.createElement("p");
        act.className = "ah-action";
        act.textContent = "Fix: " + item.action;
        li.appendChild(act);
      }

      ul.appendChild(li);
    }
    outEl.appendChild(ul);

    var stepsBox = document.createElement("div");
    stepsBox.className = "ah-steps-box";
    var sh3 = document.createElement("h3");
    sh3.textContent = "Your tailored step-by-step lockdown plan";
    stepsBox.appendChild(sh3);

    var ol = document.createElement("ol");
    ol.className = "ah-step-list";
    for (var k = 0; k < result.steps.length; k++) {
      var sli = document.createElement("li");
      var strong = document.createElement("strong");
      strong.textContent = result.steps[k].label + ": ";
      sli.appendChild(strong);
      sli.appendChild(document.createTextNode(result.steps[k].text));
      ol.appendChild(sli);
    }
    stepsBox.appendChild(ol);
    outEl.appendChild(stepsBox);
  }

  function runCheck() {
    var st = readState();
    saveState(st);
    var res = evaluate(st);
    render(res);
  }

  if (portsWrap) {
    portsWrap.addEventListener("click", function (ev) {
      var btn = ev.target.closest(".ah-port-chip");
      if (!btn) return;
      var pressed = btn.getAttribute("aria-pressed") === "true";
      btn.setAttribute("aria-pressed", pressed ? "false" : "true");
    });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    runCheck();
    outEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      modelEl.value = "";
      fwEl.value = "unknown";
      wifiSecEl.value = "wpa2";
      upnpEl.checked = false;
      wanEl.checked = false;
      credsEl.checked = false;
      guestEl.checked = false;
      dnsEl.checked = false;
      camAuthEl.checked = false;
      var btns = portsWrap.querySelectorAll(".ah-port-chip");
      for (var i = 0; i < btns.length; i++) {
        btns[i].setAttribute("aria-pressed", "false");
      }
      try { localStorage.removeItem(STORE_KEY); } catch (e) {}
      outEl.hidden = true;
      outEl.textContent = "";
    });
  }

  var existing = loadState();
  if (existing) {
    applyState(existing);
    runCheck();
  }
})();

/* Live nearby Bluetooth device check (Web Bluetooth). Runs fully in the browser. */
(function () {
  "use strict";

  var scanBtn = document.getElementById("wc-bt-scan");
  if (!scanBtn) return;
  var unsupportedEl = document.getElementById("wc-bt-unsupported");
  var statusEl = document.getElementById("wc-bt-status");
  var resultEl = document.getElementById("wc-bt-result");
  var listWrap = document.getElementById("wc-bt-listwrap");
  var listEl = document.getElementById("wc-bt-list");
  var clearBtn = document.getElementById("wc-bt-clear");

  var detected = [];

  var RULES = [
    { kind: "camera", label: "Smart camera", re: /\bwyze|hikvision|hik[-_ ]??connect|reolink|ring\b|blink\b|arlo\b|tapo|\bezviz|foscam|imou|eufy[-_ ]?(cam|indoor|solo)|yi[-_ ]?cam|nest[-_ ]?cam|vstarcam|wansview|\bdvr\b|\bnvr\b|\bipcam|\bipc[-_]|camera|\bcam[-_ ]?\d/i,
      steps: ["Make sure you recognise and own this camera.", "Change its app password and turn on two-factor sign-in.", "Update its firmware and move it onto a guest Wi-Fi network."] },
    { kind: "tracker", label: "Bluetooth tracker", re: /airtag|tile\b|\btile[-_ ]|smarttag|smart[-_ ]tag|chipolo|pebblebee|findmy|find[-_ ]my/i,
      steps: ["Check whether this tracker belongs to you or someone you are with.", "On Android, open Google's unknown tracker alerts; on iPhone, watch for an unknown AirTag alert.", "If it is unknown and keeps appearing near you, move somewhere busy and contact local police."] },
    { kind: "iot", label: "Smart home device", re: /tuya|smartlife|smart[-_ ]life|espressif|esp32|esp[-_]?32|esp[-_]?[0-9a-f]{4,}|sonoff|shelly|govee|tasmota/i,
      steps: ["Match it to a smart plug, bulb, or gadget you set up.", "Update its firmware and change any default password.", "Keep smart gadgets on a guest Wi-Fi network away from laptops and phones."] },
    { kind: "audio", label: "Audio or wearable", re: /airpods|buds|headphone|headset|speaker|\bjbl\b|\bbose\b|soundcore|watch|band\b|\bmi band/i,
      steps: ["Usually headphones, speakers, or watches nearby.", "No action needed if you recognise it."] },
    { kind: "computer", label: "Phone, computer, or accessory", re: /iphone|ipad|macbook|galaxy|pixel|keyboard|mouse|logitech|printer|tv\b|chromecast|fire[-_ ]?tv|roku/i,
      steps: ["Usually a nearby phone, laptop, TV, or accessory.", "No action needed if you recognise it."] }
  ];

  function classify(name) {
    var n = (name || "").trim();
    if (!n) {
      return { kind: "unnamed", label: "Unnamed Bluetooth beacon", steps: ["Many phones, watches, and earbuds hide their name to protect you, so unnamed is common.", "If an unnamed device stays close while you move between places, check your phone's unknown tracker alerts.", "In a hotel or rental, look for a camera or gadget you did not expect nearby."] };
    }
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i].re.test(n)) return RULES[i];
    }
    return { kind: "other", label: "Other Bluetooth device", steps: ["Check if this matches a device you own.", "If you do not recognise it and it stays close over time, check your phone's unknown tracker alerts."] };
  }

  function setStatus(msg) { if (statusEl) statusEl.textContent = msg || ""; }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function shortId(id) {
    if (!id) return "";
    return id.length > 14 ? id.slice(0, 6) + "…" + id.slice(-4) : id;
  }

  function decodeText(dv) {
    try { return new TextDecoder("utf-8").decode(dv).replace(/\0+$/, "").trim(); } catch (e) { return ""; }
  }

  function readChar(server, service, characteristic, asText) {
    return server.getPrimaryService(service).then(function (svc) {
      return svc.getCharacteristic(characteristic);
    }).then(function (ch) {
      return ch.readValue();
    }).then(function (dv) {
      return asText ? decodeText(dv) : String(dv.getUint8(0));
    }).catch(function () { return ""; });
  }

  function readGatt(device) {
    var info = { connected: false, manufacturer: "", model: "", battery: "" };
    if (!device.gatt || typeof device.gatt.connect !== "function") return Promise.resolve(info);
    var server = null;
    return device.gatt.connect().then(function (s) {
      server = s;
      info.connected = true;
      return readChar(server, "device_information", "manufacturer_name_string", true);
    }).then(function (m) {
      info.manufacturer = m;
      return readChar(server, "device_information", "model_number_string", true);
    }).then(function (m) {
      info.model = m;
      return readChar(server, "battery_service", "battery_level", false);
    }).then(function (b) {
      info.battery = b;
      try { if (device.gatt.connected) device.gatt.disconnect(); } catch (e) {}
      return info;
    }).catch(function () {
      try { if (device.gatt && device.gatt.connected) device.gatt.disconnect(); } catch (e) {}
      return info;
    });
  }

  function renderResult(entry) {
    if (!resultEl) return;
    resultEl.textContent = "";
    resultEl.hidden = false;
    var head = el("div", "wc-result-head");
    head.appendChild(el("span", "wc-result-name", entry.name || "Unnamed device"));
    head.appendChild(el("span", "wc-pill-tag wc-kind-" + entry.cls.kind, entry.cls.label));
    resultEl.appendChild(head);

    var dl = el("dl", "wc-meta");
    function row(k, v) {
      if (!v) return;
      dl.appendChild(el("dt", "", k));
      dl.appendChild(el("dd", "", v));
    }
    row("Device ID", shortId(entry.id));
    row("Manufacturer", entry.info.manufacturer);
    row("Model", entry.info.model);
    row("Battery", entry.info.battery ? entry.info.battery + "%" : "");
    row("Connection", entry.info.connected ? "Connected over Bluetooth" : "Picked, no readable details shared");
    resultEl.appendChild(dl);

    var ol = el("ol", "wc-steps");
    for (var i = 0; i < entry.cls.steps.length; i++) ol.appendChild(el("li", "", entry.cls.steps[i]));
    resultEl.appendChild(ol);
  }

  function renderList() {
    if (!listEl || !listWrap) return;
    listEl.textContent = "";
    listWrap.hidden = detected.length === 0;
    detected.forEach(function (entry) {
      var li = el("li", "wc-item");
      var btn = el("button", "wc-item-btn");
      btn.type = "button";
      var txt = el("span", "wc-item-text");
      txt.appendChild(el("span", "wc-item-name", entry.name || "Unnamed device"));
      txt.appendChild(el("span", "wc-item-sub", entry.cls.label));
      btn.appendChild(txt);
      btn.appendChild(el("span", "wc-chev", "›"));
      btn.addEventListener("click", function () { renderResult(entry); });
      li.appendChild(btn);
      listEl.appendChild(li);
    });
  }

  function addEntry(entry) {
    for (var i = 0; i < detected.length; i++) {
      if (detected[i].id && detected[i].id === entry.id) { detected[i] = entry; renderList(); return; }
    }
    detected.push(entry);
    renderList();
  }

  var btUnavailable = "Web Bluetooth is not available in this browser. Bluetooth scanning works in Chrome on Android or desktop. On iPhone, use Room Sweep in the SolWhale Android app.";
  if (!navigator.bluetooth || typeof navigator.bluetooth.requestDevice !== "function" || !window.isSecureContext) {
    scanBtn.hidden = true;
    if (unsupportedEl) {
      unsupportedEl.hidden = false;
      unsupportedEl.textContent = btUnavailable;
    }
    setStatus(btUnavailable);
    return;
  }

  if (typeof navigator.bluetooth.getAvailability === "function") {
    navigator.bluetooth.getAvailability().then(function (available) {
      if (!available) setStatus("Web Bluetooth is not available on this device right now. Turn on Bluetooth, or use Chrome on Android or desktop.");
    }).catch(function () {});
  }

  scanBtn.addEventListener("click", function () {
    setStatus("Pick a device from the list…");
    scanBtn.disabled = true;
    navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ["device_information", "battery_service", "generic_access"]
    }).then(function (device) {
      setStatus("Reading device details…");
      var name = device.name || "";
      return readGatt(device).then(function (info) {
        var entry = { id: device.id || "", name: name, info: info, cls: classify(name + " " + info.manufacturer + " " + info.model) };
        addEntry(entry);
        renderResult(entry);
        setStatus("");
      });
    }).catch(function (err) {
      if (err && err.name === "NotFoundError") {
        setStatus("No device picked.");
      } else if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) {
        setStatus("Bluetooth access was not allowed. Turn on Bluetooth and try again.");
      } else {
        setStatus("Bluetooth scan could not start. Check that Bluetooth is on and try again.");
      }
    }).then(function () {
      scanBtn.disabled = false;
    });
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      detected = [];
      renderList();
      if (resultEl) { resultEl.hidden = true; resultEl.textContent = ""; }
      setStatus("");
    });
  }
})();
