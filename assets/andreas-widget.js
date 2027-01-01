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
  var CSS_HREF = "/assets/andreas-widget.css?v=20270101a3";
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
          a.textContent = String(item.label || "Open").slice(0, 48);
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
            source: "web",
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
          addMessage("assistant", reply, data.links || []);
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
