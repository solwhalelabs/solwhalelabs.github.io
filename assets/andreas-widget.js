/* SolWhale Labs — Andreas Cyber-Sentinel Floating Assistant Widget
 * Pure vanilla JS, zero external libraries, strict prefers-reduced-motion & print guards.
 */
(function () {
  "use strict";
  if (window.__swlAndreasInit) return;
  window.__swlAndreasInit = true;

  var API_URL = "https://api.solwhalelabs.com/api/andreas";

  function warmApiConnection() {
    if (!document.head) {
      document.addEventListener("DOMContentLoaded", warmApiConnection, { once: true });
      return;
    }
    var origin = "https://api.solwhalelabs.com";
    ["preconnect", "dns-prefetch"].forEach(function (rel) {
      var links = document.querySelectorAll('link[rel="' + rel + '"]');
      for (var i = 0; i < links.length; i++) {
        if (links[i].href === origin || links[i].href === origin + "/") return;
      }
      var link = document.createElement("link");
      link.rel = rel;
      link.href = origin;
      if (rel === "preconnect") link.setAttribute("crossorigin", "");
      document.head.appendChild(link);
    });
  }
  warmApiConnection();
  var CSS_HREF = "/assets/andreas-widget.css?v=20270101v2b";
  var POSES = {
    "thumbs-up": { webp: "/assets/mascot/andreas-thumbs-up.webp?v=20270101a2", jpg: "/assets/mascot/andreas-thumbs-up.jpg?v=20270101a2" },
    "scanning": { webp: "/assets/mascot/andreas-scanning.webp", jpg: "/assets/mascot/andreas-scanning.jpg" },
    "thumbs-down": { webp: "/assets/mascot/andreas-thumbs-down.webp", jpg: "/assets/mascot/andreas-thumbs-down.jpg" },
    "facepalm": { webp: "/assets/mascot/andreas-facepalm.webp", jpg: "/assets/mascot/andreas-facepalm.jpg" }
  };
  var STARTERS = [
    "Which plan fits me?",
    "How does Business Workspace work?",
    "Phone & Browser protection"
  ];

  function safeHttpUrl(url) {
    try {
      var parsed = new URL(String(url || ""), window.location.origin);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
    } catch (_) {}
    return null;
  }

  function getAuthToken() {
    try {
      return window.localStorage.getItem("swl_auth_token") || window.sessionStorage.getItem("swl_auth_token") || "";
    } catch (_) {
      return "";
    }
  }

  function ensureStylesheet() {
    if (document.querySelector('link[data-swl-andreas-css]')) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = CSS_HREF;
    link.setAttribute("data-swl-andreas-css", "1");
    document.head.appendChild(link);
  }

  function createAvatarStage(altText) {
    var stage = document.createElement("div");
    stage.className = "swl-andreas-avatar-stage";
    var pic = document.createElement("picture");
    var srcWebp = document.createElement("source");
    srcWebp.type = "image/webp";
    srcWebp.srcset = POSES["thumbs-up"].webp;
    var img = document.createElement("img");
    img.className = "swl-andreas-avatar-img";
    img.src = POSES["thumbs-up"].jpg;
    img.alt = altText;
    img.width = 50;
    img.height = 50;
    img.decoding = "async";
    img.loading = "eager";
    pic.appendChild(srcWebp);
    pic.appendChild(img);
    var glint = document.createElement("span");
    glint.className = "swl-andreas-visor-glint";
    glint.setAttribute("aria-hidden", "true");
    stage.appendChild(pic);
    stage.appendChild(glint);
    return { stage: stage, srcWebp: srcWebp, img: img, glint: glint };
  }


  /* ===== Andreas v2: surface tagging, allowlisted actions, proactive signals ===== */
  var PROACTIVE_URL = "https://api.solwhalelabs.com/api/andreas/proactive";
  var PROACTIVE_TTL_MS = 5 * 60 * 1000;
  var HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  var ACTION_LABELS = {
    run_domain_check: "Run domain check",
    inspect_url: "Inspect this link",
    run_email_check: "Run email check",
    open_sbom_check: "Open SBOM check",
    generate_nis2_brief: "Generate NIS2 brief",
    open_guided_remediation: "Show fix steps"
  };

  function isBusinessPath() {
    return String(window.location.pathname || "").indexOf("/business") === 0;
  }
  function isWorkspacePath() {
    return /^\/business\/app\/?/.test(String(window.location.pathname || ""));
  }
  function surfaceName() {
    return isBusinessPath() ? "business" : "web";
  }

  function safeHost(value) {
    var h = String(value == null ? "" : value).trim().toLowerCase().replace(/\.$/, "");
    if (!HOST_RE.test(h)) return null;
    if (!/[a-z]/.test(h.split(".").pop())) return null;
    return h;
  }

  function safeEmailOrDomain(value) {
    var v = String(value == null ? "" : value).trim().toLowerCase();
    if (!v || v.length > 254) return null;
    if (v.indexOf("@") !== -1) {
      var parts = v.split("@");
      if (parts.length !== 2) return null;
      if (!/^[a-z0-9._%+-]{1,64}$/.test(parts[0])) return null;
      var d = safeHost(parts[1]);
      return d ? parts[0] + "@" + d : null;
    }
    return safeHost(v);
  }

  function safeInspectUrl(value) {
    var raw = String(value == null ? "" : value).trim();
    if (!raw || raw.length > 2048 || /[\u0000-\u001f\s]/.test(raw)) return null;
    if (!/^https?:\/\//i.test(raw)) return null;
    try {
      var u = new URL(raw);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      if (u.username || u.password) return null;
      if (!safeHost(u.hostname) && !/^\[[0-9a-f:.]+\]$/i.test(u.hostname)) return null;
      return u.href;
    } catch (_) {
      return null;
    }
  }

  function safeStepLink(value) {
    var raw = String(value || "");
    if (raw.charAt(0) === "/" && raw.charAt(1) !== "/" && raw.charAt(1) !== "\\") {
      try {
        var rel = new URL(raw, window.location.origin);
        if (rel.origin === window.location.origin) return rel.pathname + rel.search + rel.hash;
      } catch (_) {}
      return null;
    }
    return safeInspectUrl(raw);
  }

  function workspaceVisible() {
    var ws = document.getElementById("bw-workspace");
    return !!(isWorkspacePath() && ws && !ws.hidden);
  }

  function goSameOrigin(path) {
    if (typeof path !== "string" || path.charAt(0) !== "/" || path.charAt(1) === "/") return;
    window.location.assign(path);
  }

  function clickTab(name) {
    var btn = document.querySelector('.bw-tab[data-tab="' + name + '"]');
    if (btn) btn.click();
    return btn;
  }

  function submitForm(form) {
    if (!form) return;
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  }

  function focusSoon(el) {
    if (!el) return;
    setTimeout(function () {
      try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (_) { try { el.scrollIntoView(); } catch (__) {} }
      try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (__) {} }
    }, 80);
  }

  /* Returns a normalised action {type, ...validated} or null (silently ignored). */
  function normalizeAction(action) {
    if (!action || typeof action !== "object") return null;
    var type = typeof action.type === "string" ? action.type : "";
    if (!Object.prototype.hasOwnProperty.call(ACTION_LABELS, type)) return null;
    var p = action.params && typeof action.params === "object" ? action.params : {};
    if (type === "run_domain_check") {
      var d = safeHost(p.domain);
      return d ? { type: type, domain: d } : null;
    }
    if (type === "inspect_url") {
      var u = safeInspectUrl(p.url);
      return u ? { type: type, url: u } : null;
    }
    if (type === "run_email_check") {
      var e = safeEmailOrDomain(p.domain || p.email);
      return e ? { type: type, email: e } : null;
    }
    if (type === "open_guided_remediation") {
      var steps = Array.isArray(p.steps) ? p.steps.filter(function (s) { return typeof s === "string" && s.trim(); }).slice(0, 8) : [];
      if (!steps.length) return null;
      var topic = typeof p.topic === "string" ? p.topic.slice(0, 120) : "";
      return { type: type, topic: topic, steps: steps };
    }
    return { type: type };
  }

  function openSbom() {
    if (workspaceVisible()) {
      var tab = clickTab("sbom");
      var panel = document.getElementById("panel-sbom");
      focusSoon(document.getElementById("sbom-content") || panel || tab);
      return true;
    }
    return false;
  }

  function openNis2() {
    if (workspaceVisible()) {
      var btn = document.getElementById("nis2-open");
      if (btn) {
        btn.click();
        return true;
      }
    }
    return false;
  }

  function appendStepText(li, text) {
    var re = /(https?:\/\/[^\s<>"']+|\/[a-z0-9][a-z0-9\-._~\/]*(?:#[a-z0-9\-_]+)?)/gi;
    var last = 0;
    var m;
    while ((m = re.exec(text))) {
      var before = text.slice(last, m.index);
      var lead = before.slice(-1);
      var candidate = m[0].replace(/[.,;:)]+$/, "");
      var href = (m.index === 0 || /\s|\(/.test(lead)) ? safeStepLink(candidate) : null;
      if (before) li.appendChild(document.createTextNode(before));
      if (href) {
        var a = document.createElement("a");
        a.href = href;
        a.textContent = candidate;
        a.className = "swl-andreas-step-link";
        if (href.charAt(0) !== "/") { a.rel = "noopener noreferrer"; a.target = "_blank"; }
        li.appendChild(a);
        if (candidate.length < m[0].length) li.appendChild(document.createTextNode(m[0].slice(candidate.length)));
      } else {
        li.appendChild(document.createTextNode(m[0]));
      }
      last = m.index + m[0].length;
    }
    if (last < text.length) li.appendChild(document.createTextNode(text.slice(last)));
  }

  function buildRemediation(action) {
    var det = document.createElement("details");
    det.className = "swl-andreas-remediation";
    det.open = true;
    var sum = document.createElement("summary");
    sum.textContent = action.topic ? "Fix steps: " + action.topic : "Guided fix steps";
    det.appendChild(sum);
    var ol = document.createElement("ol");
    action.steps.forEach(function (s) {
      var li = document.createElement("li");
      var label = document.createElement("label");
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "swl-andreas-step-check";
      var span = document.createElement("span");
      appendStepText(span, String(s).slice(0, 400));
      label.appendChild(cb);
      label.appendChild(span);
      li.appendChild(label);
      ol.appendChild(li);
    });
    det.appendChild(ol);
    return det;
  }

  function privacyCopy(text) {
    return String(text == null ? "" : text)
      .replace(/\bsecurity scores\b/gi, "Privacy ratings")
      .replace(/\bsecurity score\b/gi, "Privacy rating")
      .replace(/\bSolWhale scores\b/gi, "Privacy ratings")
      .replace(/\bSolWhale score\b/gi, "Privacy rating")
      .replace(/\bscores\b/gi, "Privacy ratings")
      .replace(/\bscore\b/gi, "Privacy rating");
  }

  function mount() {
    if (!document.body || document.querySelector(".swl-andreas-root")) return;
    ensureStylesheet();

    var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;

    var root = document.createElement("div");
    root.className = "swl-andreas-root";
    root.setAttribute("data-state", "idle");
    root.setAttribute("data-mood", "thumbs-up");

    // Floating launcher button
    var fab = document.createElement("button");
    fab.type = "button";
    fab.className = "swl-andreas-fab";
    fab.setAttribute("aria-label", "Ask Andreas");
    fab.setAttribute("aria-expanded", "false");
    fab.setAttribute("aria-controls", "swl-andreas-drawer");
    var fabSonar = document.createElement("span");
    fabSonar.className = "swl-andreas-sonar";
    fabSonar.setAttribute("aria-hidden", "true");
    var fabAvatar = createAvatarStage("Andreas, SolWhale Labs Assistant");
    fab.appendChild(fabSonar);
    fab.appendChild(fabAvatar.stage);

    // Drawer
    var drawer = document.createElement("section");
    drawer.id = "swl-andreas-drawer";
    drawer.className = "swl-andreas-drawer";
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "Andreas SolWhale Assistant");
    drawer.setAttribute("aria-hidden", "true");

    // Header
    var header = document.createElement("div");
    header.className = "swl-andreas-header";
    var hdrAvatarWrap = document.createElement("div");
    hdrAvatarWrap.className = "swl-andreas-header-avatar";
    var hdrSonar = document.createElement("span");
    hdrSonar.className = "swl-andreas-sonar";
    hdrSonar.setAttribute("aria-hidden", "true");
    var hdrAvatar = createAvatarStage("Andreas");
    hdrAvatarWrap.appendChild(hdrSonar);
    hdrAvatarWrap.appendChild(hdrAvatar.stage);

    var titleWrap = document.createElement("div");
    titleWrap.className = "swl-andreas-title-wrap";
    var titleEl = document.createElement("p");
    titleEl.className = "swl-andreas-title";
    titleEl.textContent = "Andreas · SolWhale Assistant";
    var subEl = document.createElement("p");
    subEl.className = "swl-andreas-subtitle";
    var dot = document.createElement("span");
    dot.className = "swl-andreas-dot";
    dot.setAttribute("aria-hidden", "true");
    var tierText = document.createElement("span");
    tierText.textContent = "Andreas v1 Essentials";
    subEl.appendChild(dot);
    subEl.appendChild(tierText);
    titleWrap.appendChild(titleEl);
    titleWrap.appendChild(subEl);

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "swl-andreas-close";
    closeBtn.setAttribute("aria-label", "Close Andreas");
    closeBtn.textContent = "×";

    header.appendChild(hdrAvatarWrap);
    header.appendChild(titleWrap);
    header.appendChild(closeBtn);

    // Messages
    var messagesEl = document.createElement("div");
    messagesEl.className = "swl-andreas-messages";
    messagesEl.setAttribute("role", "log");
    messagesEl.setAttribute("aria-live", "polite");

    // Starters
    var startersEl = document.createElement("div");
    startersEl.className = "swl-andreas-starters";

    // Input form
    var form = document.createElement("form");
    form.className = "swl-andreas-form";
    form.setAttribute("autocomplete", "off");
    var input = document.createElement("input");
    input.type = "text";
    input.className = "swl-andreas-input";
    input.placeholder = "Ask about plans, apps, or tools…";
    input.maxLength = 600;
    input.setAttribute("aria-label", "Message Andreas");
    var sendBtn = document.createElement("button");
    sendBtn.type = "submit";
    sendBtn.className = "swl-andreas-send";
    sendBtn.textContent = "Send";
    form.appendChild(input);
    form.appendChild(sendBtn);

    drawer.appendChild(header);
    drawer.appendChild(messagesEl);
    drawer.appendChild(startersEl);
    drawer.appendChild(form);
    root.appendChild(drawer);
    root.appendChild(fab);
    document.body.appendChild(root);

    var history = [];
    var isOpen = false;
    var isSending = false;
    var typingTimer = null;

    function setPose(mood) {
      var key = POSES[mood] ? mood : "thumbs-up";
      root.setAttribute("data-mood", key);
      var p = POSES[key];
      fabAvatar.srcWebp.srcset = p.webp;
      fabAvatar.img.src = p.jpg;
      hdrAvatar.srcWebp.srcset = p.webp;
      hdrAvatar.img.src = p.jpg;
    }

    function setState(st) {
      root.setAttribute("data-state", st);
    }

    function addMessage(role, text, links) {
      var bubble = document.createElement("div");
      bubble.className = "swl-andreas-msg " + (role === "user" ? "is-user" : "is-bot");
      var body = document.createElement("div");
      body.textContent = text;
      bubble.appendChild(body);
      if (role === "assistant" && Array.isArray(links) && links.length) {
        var row = document.createElement("div");
        row.className = "swl-andreas-links";
        for (var i = 0; i < links.length; i++) {
          var item = links[i];
          var href = item && safeHttpUrl(item.url);
          if (!href) continue;
          var a = document.createElement("a");
          a.className = "swl-andreas-link";
          a.href = href;
          a.textContent = privacyCopy(item.label || "Open").slice(0, 48);
          row.appendChild(a);
        }
        if (row.childNodes.length) bubble.appendChild(row);
      }
      messagesEl.appendChild(bubble);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return bubble;
    }

    addMessage(
      "assistant",
      "Hey, I'm Andreas 👋 Good to see you. What's going on today? Ask me anything about your phone, browser, accounts, or a link that looks dodgy.",
      []
    );

    STARTERS.forEach(function (label) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swl-andreas-starter";
      btn.textContent = label;
      btn.addEventListener("click", function () {
        if (!isSending) sendMessage(label);
      });
      startersEl.appendChild(btn);
    });

    function setOpen(open) {
      isOpen = open;
      root.classList.toggle("is-open", open);
      fab.setAttribute("aria-expanded", open ? "true" : "false");
      drawer.setAttribute("aria-hidden", open ? "false" : "true");
      if (open) {
        setTimeout(function () { input.focus(); }, 60);
      } else {
        fab.focus();
      }
    }

    fab.addEventListener("click", function () { setOpen(!isOpen); });
    closeBtn.addEventListener("click", function () { setOpen(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isOpen) setOpen(false);
    });

    // Motion & cursor/touch reactivity (respects prefers-reduced-motion)
    var targetRx = 0, targetRy = 0, curRx = 0, curRy = 0;
    var targetVx = 50, targetVy = 38, curVx = 50, curVy = 38;
    var rafId = null;

    function applyTilt(rx, ry, vx, vy) {
      var t = "perspective(260px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg)";
      fabAvatar.stage.style.transform = t;
      hdrAvatar.stage.style.transform = t;
      fabAvatar.glint.style.setProperty("--visor-x", vx.toFixed(1) + "%");
      fabAvatar.glint.style.setProperty("--visor-y", vy.toFixed(1) + "%");
      hdrAvatar.glint.style.setProperty("--visor-x", vx.toFixed(1) + "%");
      hdrAvatar.glint.style.setProperty("--visor-y", vy.toFixed(1) + "%");
    }

    function tickMotion() {
      curRx += (targetRx - curRx) * 0.14;
      curRy += (targetRy - curRy) * 0.14;
      curVx += (targetVx - curVx) * 0.14;
      curVy += (targetVy - curVy) * 0.14;
      applyTilt(curRx, curRy, curVx, curVy);
      if (
        Math.abs(targetRx - curRx) > 0.04 ||
        Math.abs(targetRy - curRy) > 0.04 ||
        Math.abs(targetVx - curVx) > 0.1 ||
        Math.abs(targetVy - curVy) > 0.1
      ) {
        rafId = window.requestAnimationFrame(tickMotion);
      } else {
        rafId = null;
      }
    }

    function scheduleMotion() {
      if (reducedMotion) return;
      if (!rafId) rafId = window.requestAnimationFrame(tickMotion);
    }

    if (!reducedMotion && finePointer) {
      window.addEventListener("pointermove", function (e) {
        if (root.getAttribute("data-state") === "typing") return;
        var anchor = isOpen ? hdrAvatarWrap : fab;
        var rect = anchor.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var dx = Math.max(-1, Math.min(1, (e.clientX - cx) / 360));
        var dy = Math.max(-1, Math.min(1, (e.clientY - cy) / 360));
        targetRy = dx * 9;
        targetRx = -dy * 8;
        targetVx = 50 + dx * 22;
        targetVy = 38 + dy * 18;
        scheduleMotion();
      }, { passive: true });
    } else if (!reducedMotion) {
      // Mobile / coarse pointer: gentle reactive tilt on scroll
      var lastY = window.scrollY || 0;
      window.addEventListener("scroll", function () {
        var nowY = window.scrollY || 0;
        var delta = Math.max(-1, Math.min(1, (nowY - lastY) / 40));
        lastY = nowY;
        targetRx = -delta * 6;
        targetRy = delta * 3;
        scheduleMotion();
        setTimeout(function () { targetRx = 0; targetRy = 0; scheduleMotion(); }, 260);
      }, { passive: true });
    }

    // Typing reaction: perk up and angle slightly downward toward input box
    function triggerTypingPose() {
      if (isSending) return;
      setState("typing");
      if (!reducedMotion) {
        targetRx = -7;
        targetRy = 2;
        targetVx = 52;
        targetVy = 54;
        scheduleMotion();
      }
      if (typingTimer) clearTimeout(typingTimer);
      typingTimer = setTimeout(function () {
        if (!isSending) {
          setState("idle");
          targetRx = 0;
          targetRy = 0;
          targetVx = 50;
          targetVy = 38;
          scheduleMotion();
        }
      }, 1200);
    }

    input.addEventListener("focus", triggerTypingPose);
    input.addEventListener("input", triggerTypingPose);

    async function sendMessage(text) {
      var clean = String(text || "").trim();
      if (!clean || isSending) return;
      isSending = true;
      sendBtn.disabled = true;
      input.value = "";
      startersEl.style.display = "none";

      addMessage("user", clean, []);
      var scanningBubble = addMessage("assistant", "Andreas is typing…", []);
      scanningBubble.setAttribute("role", "status");
      var typingBody = scanningBubble.firstChild;
      typingBody.textContent = "Andreas is typing";
      var typingDots = document.createElement("span");
      typingDots.className = "swl-andreas-typing-dots";
      var typingEllipsis = document.createElement("span");
      typingEllipsis.className = "swl-andreas-typing-label";
      typingEllipsis.textContent = "…";
      typingDots.appendChild(typingEllipsis);
      for (var dotIndex = 0; dotIndex < 3; dotIndex++) {
        var dot = document.createElement("span");
        dot.className = "swl-andreas-typing-dot";
        dot.setAttribute("aria-hidden", "true");
        typingDots.appendChild(dot);
      }
      typingBody.appendChild(typingDots);
      setState("scanning");
      setPose("scanning");

      var headers = { "Content-Type": "application/json" };
      var token = getAuthToken();
      if (token) headers["Authorization"] = "Bearer " + token;

      try {
        var res = await fetch(API_URL, {
          method: "POST",
          headers: headers,
          body: JSON.stringify({
            message: clean,
            history: history.slice(-6),
            source: surfaceName(),
            surface: surfaceName(),
            page: window.location.pathname
          })
        });
        var data = await res.json();
        if (scanningBubble && scanningBubble.parentNode) scanningBubble.parentNode.removeChild(scanningBubble);

        if (res.ok && data && data.ok) {
          var reply = String(data.reply || "");
          var mood = data.mood || "thumbs-up";
          if (data.tier_label) tierText.textContent = String(data.tier_label);
          setPose(mood);
          var replyBubble = addMessage("assistant", privacyCopy(reply), data.links || []);
          renderActions(replyBubble, data.actions);
          messagesEl.scrollTop = messagesEl.scrollHeight;
          if (Array.isArray(data.proactive_alerts) && data.proactive_alerts.length) renderProactive(data.proactive_alerts);
          history.push({ role: "user", content: clean.slice(0, 400) });
          history.push({ role: "assistant", content: reply.slice(0, 400) });
        } else {
          setPose("thumbs-down");
          addMessage("assistant", (data && data.message) || "Could not reach Andreas right now. Please try again shortly.", []);
        }
      } catch (_) {
        if (scanningBubble && scanningBubble.parentNode) scanningBubble.parentNode.removeChild(scanningBubble);
        setPose("thumbs-down");
        addMessage("assistant", "Network error reaching Andreas. Please check your connection and try again.", []);
      } finally {
        isSending = false;
        sendBtn.disabled = false;
        setState("idle");
        input.focus();
      }
    }


    /* ---- Andreas v2 action execution ---- */
    function executeAction(action, hostBubble) {
      var a = normalizeAction(action);
      if (!a) return false;
      if (a.type === "run_domain_check") {
        if (workspaceVisible()) {
          clickTab("exposure");
          var din = document.getElementById("bw-exposure-input");
          if (din) {
            din.value = a.domain;
            submitForm(document.getElementById("bw-exposure-form"));
            focusSoon(document.getElementById("bw-exposure-result") || din);
            return true;
          }
        }
        goSameOrigin("/website-scanner/?domain=" + encodeURIComponent(a.domain));
        return true;
      }
      if (a.type === "inspect_url") {
        goSameOrigin("/link-check/?url=" + encodeURIComponent(a.url));
        return true;
      }
      if (a.type === "run_email_check") {
        var dom = a.email.indexOf("@") !== -1 ? a.email.split("@")[1] : a.email;
        if (workspaceVisible()) {
          clickTab("hardening");
          var hin = document.getElementById("hg-domain");
          if (hin) {
            hin.value = dom;
            submitForm(document.getElementById("hg-form"));
            focusSoon(hin);
            return true;
          }
        }
        goSameOrigin("/email-check/?email=" + encodeURIComponent(a.email));
        return true;
      }
      if (a.type === "open_sbom_check") {
        if (openSbom()) return true;
        goSameOrigin(isWorkspacePath() ? "/business/app/#tool-sbom" : "/business/app/#tool-sbom");
        return true;
      }
      if (a.type === "generate_nis2_brief") {
        if (openNis2()) return true;
        goSameOrigin("/business/app/#nis2-brief");
        return true;
      }
      if (a.type === "open_guided_remediation") {
        var target = hostBubble;
        if (!target) target = addMessage("assistant", "Here is a guided checklist.", []);
        if (!target.querySelector(".swl-andreas-remediation")) target.appendChild(buildRemediation(a));
        messagesEl.scrollTop = messagesEl.scrollHeight;
        return true;
      }
      return false;
    }

    function renderActions(bubble, actions) {
      if (!bubble || !Array.isArray(actions) || !actions.length) return;
      var row = document.createElement("div");
      row.className = "swl-andreas-actions";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", "Suggested actions");
      var seen = {};
      var rendered = 0;
      actions.slice(0, 12).forEach(function (raw) {
        if (rendered >= 3) return;
        var a = normalizeAction(raw);
        if (!a) return;
        var key = a.type + "|" + (a.domain || a.url || a.email || a.topic || "");
        if (seen[key]) return;
        seen[key] = true;
        rendered++;
        if (a.type === "open_guided_remediation") {
          bubble.appendChild(buildRemediation(a));
          return;
        }
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "swl-andreas-action";
        btn.setAttribute("data-action-type", a.type);
        var label = ACTION_LABELS[a.type];
        if (a.domain) label += ": " + a.domain;
        if (a.email) label += ": " + a.email;
        if (a.url) {
          try { label += ": " + new URL(a.url).hostname; } catch (_) {}
        }
        btn.textContent = label;
        btn.addEventListener("click", function () { executeAction(raw, bubble); });
        row.appendChild(btn);
      });
      if (row.childNodes.length) bubble.appendChild(row);
    }

    /* ---- Andreas v2 proactive signals ---- */
    var proactiveStrip = document.createElement("section");
    proactiveStrip.className = "swl-andreas-proactive";
    proactiveStrip.hidden = true;
    proactiveStrip.setAttribute("aria-label", "Proactive security signals");
    drawer.insertBefore(proactiveStrip, messagesEl);

    var fabBadge = document.createElement("span");
    fabBadge.className = "swl-andreas-badge";
    fabBadge.hidden = true;
    fabBadge.setAttribute("aria-hidden", "true");
    fab.appendChild(fabBadge);

    var wsBar = null;
    var wsPanel = null;

    var SEV = {
      fix_today: { label: "Fix Today", cls: "is-today", rank: 0 },
      fix_this_week: { label: "Fix This Week", cls: "is-week", rank: 1 },
      monitor: { label: "Monitor", cls: "is-monitor", rank: 2 }
    };

    function cleanAlerts(list) {
      if (!Array.isArray(list)) return [];
      return list.filter(function (x) {
        return x && typeof x === "object" && SEV[x.severity] && typeof x.title === "string";
      }).slice(0, 12).sort(function (a, b) { return SEV[a.severity].rank - SEV[b.severity].rank; });
    }

    function workspaceDomains() {
      var out = [];
      if (!isWorkspacePath()) return out;
      var rows = document.querySelectorAll("#bw-domains-tbody tr");
      for (var i = 0; i < rows.length && out.length < 3; i++) {
        var cell = rows[i].querySelector("td");
        var d = cell ? safeHost(cell.textContent) : null;
        if (d && out.indexOf(d) === -1) out.push(d);
      }
      return out;
    }

    function buildAlertItem(alert, compact) {
      var item = document.createElement("div");
      item.className = "swl-andreas-alert " + SEV[alert.severity].cls;
      var pill = document.createElement("span");
      pill.className = "swl-andreas-pill " + SEV[alert.severity].cls;
      pill.textContent = SEV[alert.severity].label;
      var title = document.createElement("p");
      title.className = "swl-andreas-alert-title";
      title.textContent = privacyCopy(alert.title).slice(0, 180);
      item.appendChild(pill);
      item.appendChild(title);
      if (!compact && typeof alert.summary === "string" && alert.summary) {
        var sum = document.createElement("p");
        sum.className = "swl-andreas-alert-summary";
        sum.textContent = privacyCopy(alert.summary).slice(0, 320);
        item.appendChild(sum);
      }
      var act = document.createElement("button");
      act.type = "button";
      act.className = "swl-andreas-action swl-andreas-alert-action";
      var norm = normalizeAction(alert.recommended_action);
      act.textContent = norm ? ACTION_LABELS[norm.type] : "Ask Andreas";
      act.addEventListener("click", function () {
        if (!isOpen) setOpen(true);
        if (norm) {
          if (norm.type === "open_guided_remediation") {
            var b = addMessage("assistant", privacyCopy(alert.title), []);
            executeAction(alert.recommended_action, b);
          } else {
            executeAction(alert.recommended_action, null);
          }
        } else if (!isSending) {
          sendMessage(("Explain and help me fix: " + String(alert.title)).slice(0, 600));
        }
      });
      item.appendChild(act);
      return item;
    }

    function renderProactive(alerts) {
      alerts = cleanAlerts(alerts);
      var urgent = alerts.filter(function (a) { return a.severity !== "monitor"; }).length;
      fabBadge.hidden = urgent === 0;
      fabBadge.textContent = urgent > 9 ? "9+" : String(urgent);
      fab.setAttribute("aria-label", urgent ? "Ask Andreas, " + urgent + " proactive security signal" + (urgent === 1 ? "" : "s") : "Ask Andreas");

      proactiveStrip.textContent = "";
      if (alerts.length) {
        var det = document.createElement("details");
        det.className = "swl-andreas-proactive-details";
        var sum = document.createElement("summary");
        sum.textContent = "Proactive signals (" + alerts.length + ")";
        det.appendChild(sum);
        var list = document.createElement("div");
        list.className = "swl-andreas-alert-list";
        alerts.slice(0, 5).forEach(function (a) { list.appendChild(buildAlertItem(a, true)); });
        det.appendChild(list);
        proactiveStrip.appendChild(det);
        proactiveStrip.hidden = false;
      } else {
        proactiveStrip.hidden = true;
      }

      if (isWorkspacePath()) renderWorkspaceBar(alerts);
    }

    function renderWorkspaceBar(alerts) {
      var anchor = document.querySelector("#bw-workspace .bw-topbar");
      if (!anchor || !workspaceVisible()) {
        // Signed-out gate: surface the same compact signals bar above the sign-in card.
        var gate = document.getElementById("bw-signedout") || document.querySelector("main section");
        if (!gate) return;
        if (!wsBar) {
          wsBar = document.createElement("div");
          wsBar.className = "swl-bw-signals swl-bw-signals-gate no-print";
          wsPanel = document.createElement("div");
          wsPanel.className = "swl-bw-signals-panel";
          wsPanel.id = "swl-bw-signals-panel";
          wsPanel.hidden = true;
          gate.parentNode.insertBefore(wsBar, gate);
          wsBar.parentNode.insertBefore(wsPanel, wsBar.nextSibling);
        }
        anchor = null;
      }
      if (!wsBar) return;
      if (!wsBar && anchor) {
        wsBar = document.createElement("div");
        wsBar.className = "swl-bw-signals no-print";
        wsPanel = document.createElement("div");
        wsPanel.className = "swl-bw-signals-panel";
        wsPanel.id = "swl-bw-signals-panel";
        wsPanel.hidden = true;
        anchor.parentNode.insertBefore(wsBar, anchor.nextSibling);
        wsBar.parentNode.insertBefore(wsPanel, wsBar.nextSibling);
      }
      wsBar.textContent = "";
      wsPanel.textContent = "";
      var toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "swl-bw-signals-toggle";
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-controls", "swl-bw-signals-panel");
      var dotEl = document.createElement("span");
      dotEl.className = "swl-bw-signals-dot";
      dotEl.setAttribute("aria-hidden", "true");
      var txt = document.createElement("span");
      var counts = { fix_today: 0, fix_this_week: 0, monitor: 0 };
      alerts.forEach(function (a) { counts[a.severity]++; });
      txt.textContent = alerts.length
        ? "Proactive Security Signals · " + counts.fix_today + " Fix Today · " + counts.fix_this_week + " Fix This Week · " + counts.monitor + " Monitor"
        : "Proactive Security Signals · none right now";
      toggle.appendChild(dotEl);
      toggle.appendChild(txt);
      toggle.addEventListener("click", function () {
        var open = wsPanel.hidden;
        wsPanel.hidden = !open;
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
      wsBar.appendChild(toggle);
      alerts.forEach(function (a) { wsPanel.appendChild(buildAlertItem(a, false)); });
    }

    function loadProactive() {
      var domains = workspaceDomains();
      var surface = isWorkspacePath() ? "business" : "web";
      var key = "swl_andreas_proactive_v2:" + surface + ":" + domains.join(",");
      try {
        var cached = JSON.parse(window.sessionStorage.getItem(key) || "null");
        if (cached && cached.t && Date.now() - cached.t < PROACTIVE_TTL_MS && Array.isArray(cached.alerts)) {
          renderProactive(cached.alerts);
          return;
        }
      } catch (_) {}
      var headers = { "Content-Type": "application/json", "Accept": "application/json" };
      var token = getAuthToken();
      if (token) headers["Authorization"] = "Bearer " + token;
      fetch(PROACTIVE_URL, {
        method: "POST",
        headers: headers,
        body: JSON.stringify({ domains: domains, surface: surface })
      }).then(function (res) {
        if (!res.ok) return null;
        return res.json();
      }).then(function (data) {
        if (!data || data.ok !== true) return;
        var alerts = cleanAlerts(data.alerts);
        try { window.sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), alerts: alerts })); } catch (_) {}
        renderProactive(alerts);
      }).catch(function () {});
    }

    function prefillToolFromQuery() {
      var path = window.location.pathname;
      var params;
      try { params = new URLSearchParams(window.location.search); } catch (_) { return; }
      var inputEl = null, formEl = null, value = null;
      if (/^\/website-scanner\/?$/.test(path) && params.get("domain")) {
        value = safeHost(params.get("domain"));
        inputEl = document.getElementById("scan-url");
        formEl = document.getElementById("scan-form");
      } else if (/^\/link-check\/?$/.test(path) && params.get("url")) {
        value = safeInspectUrl(params.get("url"));
        inputEl = document.getElementById("link-url");
        formEl = document.getElementById("link-form");
      } else if (/^\/email-check\/?$/.test(path) && (params.get("email") || params.get("domain"))) {
        value = safeEmailOrDomain(params.get("email") || params.get("domain"));
        inputEl = document.getElementById("email-domain-input");
        formEl = document.getElementById("email-check-form");
      }
      if (!value || !inputEl || !formEl) return;
      if (inputEl.value && inputEl.value === value) return;
      inputEl.value = value;
      submitForm(formEl);
    }

    function handleWorkspaceHash(attempt) {
      if (!isWorkspacePath()) return;
      var h = window.location.hash;
      if (h !== "#tool-sbom" && h !== "#nis2-brief") return;
      var done = h === "#tool-sbom" ? openSbom() : openNis2();
      if (!done && attempt < 20) setTimeout(function () { handleWorkspaceHash(attempt + 1); }, 500);
    }

    loadProactive();
    if (isWorkspacePath()) {
      var tries = 0;
      var domTimer = setInterval(function () {
        tries++;
        if (workspaceDomains().length) { clearInterval(domTimer); loadProactive(); }
        else if (tries > 20) clearInterval(domTimer);
      }, 750);
      window.addEventListener("hashchange", function () { handleWorkspaceHash(0); });
    }
    handleWorkspaceHash(0);
    prefillToolFromQuery();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      sendMessage(input.value);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
