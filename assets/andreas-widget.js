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
  var CSS_HREF = "/assets/andreas-widget.css?v=20270102actions1";
  var POSES = {
    "thumbs-up": true,
    "scanning": true,
    "thumbs-down": true,
    "facepalm": true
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

  var droidSequence = 0;
  var DROID_SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" class=\"swl-andreas-droid\" viewBox=\"__VIEW__\" fill=\"none\" focusable=\"false\"><defs><linearGradient id=\"__ID__metal\" x1=\"35\" y1=\"16\" x2=\"126\" y2=\"108\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#66717f\"/><stop offset=\".18\" stop-color=\"#39414e\"/><stop offset=\".48\" stop-color=\"#1c222c\"/><stop offset=\".8\" stop-color=\"#10151d\"/><stop offset=\"1\" stop-color=\"#394552\"/></linearGradient><linearGradient id=\"__ID__side\" x1=\"18\" y1=\"45\" x2=\"142\" y2=\"90\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#536170\"/><stop offset=\".3\" stop-color=\"#202833\"/><stop offset=\".7\" stop-color=\"#151b24\"/><stop offset=\"1\" stop-color=\"#596573\"/></linearGradient><linearGradient id=\"__ID__visor\" x1=\"52\" y1=\"32\" x2=\"99\" y2=\"96\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#111d2b\"/><stop offset=\".5\" stop-color=\"#050a11\"/><stop offset=\"1\" stop-color=\"#020407\"/></linearGradient><linearGradient id=\"__ID__body\" x1=\"80\" y1=\"111\" x2=\"80\" y2=\"155\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#46515f\"/><stop offset=\".25\" stop-color=\"#252e3a\"/><stop offset=\".7\" stop-color=\"#151d27\"/><stop offset=\"1\" stop-color=\"#101720\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"__ID__bodyedge\" x1=\"80\" y1=\"111\" x2=\"80\" y2=\"154\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#71808e\" stop-opacity=\".75\"/><stop offset=\".55\" stop-color=\"#425363\" stop-opacity=\".45\"/><stop offset=\"1\" stop-color=\"#425363\" stop-opacity=\"0\"/></linearGradient><linearGradient id=\"__ID__eye\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#d5fdff\"/><stop offset=\".35\" stop-color=\"#67e8f9\"/><stop offset=\"1\" stop-color=\"#22d3ee\"/></linearGradient><linearGradient id=\"__ID__scan\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"0\"><stop stop-color=\"#22d3ee\" stop-opacity=\"0\"/><stop offset=\".5\" stop-color=\"#a5f3fc\" stop-opacity=\".85\"/><stop offset=\"1\" stop-color=\"#22d3ee\" stop-opacity=\"0\"/></linearGradient><radialGradient id=\"__ID__core\"><stop stop-color=\"#ecfeff\"/><stop offset=\".22\" stop-color=\"#67e8f9\"/><stop offset=\".55\" stop-color=\"#06b6d4\" stop-opacity=\".65\"/><stop offset=\"1\" stop-color=\"#0891b2\" stop-opacity=\"0\"/></radialGradient><clipPath id=\"__ID__clip\"><path d=\"M55 34H105C120 34 128 42 128 56V69C128 86 116 95 100 96H60C44 95 32 86 32 69V56C32 42 40 34 55 34Z\"/></clipPath></defs><g class=\"swl-droid-float\"><g class=\"swl-droid-body\"><path d=\"M65 97H95V119H65Z\" fill=\"#18212c\"/><path d=\"M66 109Q80 116 94 109M66 115Q80 121 94 115\" stroke=\"#475565\" stroke-width=\"2\"/><path d=\"M60 113C46 115 30 121 24 133L18 153H142L136 133C130 121 114 115 100 113L94 120H66Z\" fill=\"url(#__ID__body)\" stroke=\"url(#__ID__bodyedge)\" stroke-width=\"1.2\"/><path d=\"M43 121C36 128 34 139 34 151M117 121C124 128 126 139 126 151\" stroke=\"url(#__ID__bodyedge)\" stroke-width=\"1.5\" opacity=\".7\"/><path d=\"M55 120Q80 133 105 120\" stroke=\"#0b1119\" stroke-width=\"3\"/><g class=\"swl-droid-core\"><circle cx=\"80\" cy=\"137\" r=\"17\" fill=\"url(#__ID__core)\" opacity=\".28\"/><circle cx=\"80\" cy=\"137\" r=\"11.5\" fill=\"#07121b\" stroke=\"#164e5c\" stroke-width=\"1.5\"/><circle cx=\"80\" cy=\"137\" r=\"8\" stroke=\"#22d3ee\" stroke-width=\"1.3\" opacity=\".7\"/><circle cx=\"80\" cy=\"137\" r=\"4.5\" fill=\"url(#__ID__core)\"/><circle cx=\"80\" cy=\"137\" r=\"2\" fill=\"#cffafe\"/></g><path d=\"M47 137H60M100 137H113\" stroke=\"#22d3ee\" stroke-width=\"1.5\" stroke-linecap=\"round\" opacity=\".45\"/></g><g class=\"swl-droid-head\"><path d=\"M80 18V10\" stroke=\"#697584\" stroke-width=\"3\" stroke-linecap=\"round\"/><circle class=\"swl-droid-antenna\" cx=\"80\" cy=\"8\" r=\"3.5\" fill=\"#67e8f9\"/><path d=\"M25 45H19C14 45 12 49 12 54V76C12 82 15 85 20 85H28Z\" fill=\"url(#__ID__side)\"/><path d=\"M135 45H141C146 45 148 49 148 54V76C148 82 145 85 140 85H132Z\" fill=\"url(#__ID__side)\"/><path d=\"M16 55V75M144 55V75\" stroke=\"#22d3ee\" stroke-width=\"2\" stroke-linecap=\"round\" opacity=\".85\"/><path d=\"M54 17H106C127 17 139 30 140 51V76C139 96 126 108 106 110H54C34 108 21 96 20 76V51C21 30 33 17 54 17Z\" fill=\"url(#__ID__metal)\" stroke=\"#657180\" stroke-width=\"1\"/><path d=\"M32 40C36 28 44 23 57 23H100C113 23 123 27 128 36\" stroke=\"#a8b5c3\" stroke-width=\"1.5\" stroke-linecap=\"round\" opacity=\".48\"/><path d=\"M70 25H90\" stroke=\"#22d3ee\" stroke-width=\"2\" stroke-linecap=\"round\" opacity=\".8\"/><path d=\"M54 30H106C124 30 133 39 133 56V70C133 90 120 101 101 101H59C40 101 27 90 27 70V56C27 39 36 30 54 30Z\" fill=\"#0a0e14\" stroke=\"#080b10\" stroke-width=\"2\"/><path d=\"M55 34H105C120 34 128 42 128 56V69C128 86 116 95 100 96H60C44 95 32 86 32 69V56C32 42 40 34 55 34Z\" fill=\"url(#__ID__visor)\" stroke=\"#354553\" stroke-width=\".8\"/><g clip-path=\"url(#__ID__clip)\"><path d=\"M34 53C39 39 46 36 60 36H103C110 36 116 38 121 41L48 49Z\" fill=\"#bfefff\" opacity=\".055\"/><g class=\"swl-droid-gaze\"><g class=\"swl-droid-eye\"><rect x=\"49\" y=\"46\" width=\"20\" height=\"25\" rx=\"9.5\" fill=\"url(#__ID__eye)\"/></g><g class=\"swl-droid-eye\"><rect x=\"91\" y=\"46\" width=\"20\" height=\"25\" rx=\"9.5\" fill=\"url(#__ID__eye)\"/></g></g><path class=\"swl-droid-smile\" d=\"M70 80Q80 87 90 80\" stroke=\"#22d3ee\" stroke-width=\"2.6\" stroke-linecap=\"round\" opacity=\".8\"/><g class=\"swl-droid-think\"><circle class=\"swl-droid-dot\" cx=\"70\" cy=\"81\" r=\"2.5\" fill=\"#67e8f9\"/><circle class=\"swl-droid-dot\" cx=\"80\" cy=\"81\" r=\"2.5\" fill=\"#67e8f9\"/><circle class=\"swl-droid-dot\" cx=\"90\" cy=\"81\" r=\"2.5\" fill=\"#8b9cff\"/></g><rect class=\"swl-droid-scanner\" x=\"33\" y=\"34\" width=\"94\" height=\"4\" fill=\"url(#__ID__scan)\"/><g class=\"swl-droid-voice\" fill=\"#67e8f9\"><rect x=\"61\" y=\"79\" width=\"4\" height=\"6\" rx=\"2\"/><rect x=\"69\" y=\"77\" width=\"4\" height=\"10\" rx=\"2\"/><rect x=\"78\" y=\"75\" width=\"4\" height=\"14\" rx=\"2\"/><rect x=\"87\" y=\"77\" width=\"4\" height=\"10\" rx=\"2\"/><rect x=\"95\" y=\"79\" width=\"4\" height=\"6\" rx=\"2\"/></g></g><path d=\"M66 105H94\" stroke=\"#526170\" stroke-width=\"1.5\" stroke-linecap=\"round\" opacity=\".65\"/></g></g></svg>";

  function createAvatarStage(altText, compact) {
    var stage = document.createElement("div");
    stage.className = "swl-andreas-avatar-stage";
    stage.setAttribute("data-andreas-state", "idle");
    var id = "swl-droid-" + (++droidSequence) + "-";
    var markup = DROID_SVG.split("__ID__").join(id)
      .replace("__VIEW__", compact ? "8 2 144 112" : "8 0 144 158");
    var parsed = new DOMParser().parseFromString(markup, "image/svg+xml");
    var droid = document.importNode(parsed.documentElement, true);
    if (altText) {
      droid.setAttribute("role", "img");
      droid.setAttribute("aria-label", altText);
    } else {
      droid.setAttribute("aria-hidden", "true");
    }
    stage.appendChild(droid);
    return { stage: stage, droid: droid };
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
      var touch = !!((window.matchMedia && window.matchMedia("(pointer: coarse)").matches) || window.innerWidth <= 820);
      if (touch && el.matches("input, textarea, select, [contenteditable='true']")) return;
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
    root.setAttribute("data-andreas-state", "idle");
    root.setAttribute("data-mood", "thumbs-up");

    // Floating launcher button
    var fab = document.createElement("button");
    fab.type = "button";
    fab.className = "swl-andreas-fab";
    fab.setAttribute("aria-label", "Ask Andreas");
    fab.setAttribute("aria-expanded", "false");
    fab.setAttribute("aria-controls", "swl-andreas-drawer");
    var fabAvatar = createAvatarStage("Andreas, SolWhale Labs Assistant", true);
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
    var hdrAvatar = createAvatarStage("Andreas", true);
    hdrAvatarWrap.hidden = true;
    hdrAvatarWrap.appendChild(hdrAvatar.stage);

    var titleWrap = document.createElement("div");
    titleWrap.className = "swl-andreas-title-wrap";
    var titleEl = document.createElement("p");
    titleEl.className = "swl-andreas-title";
    titleEl.textContent = "Andreas";
    var subEl = document.createElement("p");
    subEl.className = "swl-andreas-subtitle";
    var dot = document.createElement("span");
    dot.className = "swl-andreas-dot";
    dot.setAttribute("aria-hidden", "true");
    var tierText = document.createElement("span");
    tierText.textContent = "AI Intelligence Officer · Online";
    subEl.appendChild(dot);
    subEl.appendChild(tierText);
    titleWrap.appendChild(titleEl);
    titleWrap.appendChild(subEl);

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "swl-andreas-close";
    closeBtn.setAttribute("aria-label", "Close Andreas");
    closeBtn.textContent = "×";

    var newChatBtn = document.createElement("button");
    newChatBtn.type = "button";
    newChatBtn.className = "swl-andreas-new-chat";
    newChatBtn.textContent = "New chat";
    newChatBtn.setAttribute("aria-label", "New chat");

    header.appendChild(hdrAvatarWrap);
    header.appendChild(titleWrap);
    header.appendChild(newChatBtn);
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
    input.placeholder = "Ask Andreas about security...";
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
    var talkTimer = null;
    var CHAT_KEY = "swl_andreas_chat_v1";
    var transcript = [];
    var records = new Map();
    var ready = false;
    var generation = 0;
    var controller = null;
    var pending = false;
    var currentPose = "thumbs-up";

    var hero = document.createElement("div");
    hero.className = "swl-andreas-hero";
    var heroAvatarWrap = document.createElement("div");
    heroAvatarWrap.className = "swl-andreas-hero-avatar";
    var heroAvatar = createAvatarStage("");
    heroAvatarWrap.appendChild(heroAvatar.stage);
    var heroHeading = document.createElement("h2");
    heroHeading.className = "swl-andreas-hero-heading";
    heroHeading.textContent = "Hey, I'm Andreas";
    var heroSubtitle = document.createElement("p");
    heroSubtitle.className = "swl-andreas-hero-subtitle";
    heroSubtitle.textContent = "Your AI Intelligence Officer — tell me what's going on and we'll investigate it together.";
    hero.appendChild(heroAvatarWrap);
    hero.appendChild(heroHeading);
    hero.appendChild(heroSubtitle);
    messagesEl.appendChild(hero);

    function isMobileInput() {
      return !!((window.matchMedia && (window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(hover: none)").matches)) || window.innerWidth <= 820);
    }

    function syncView() {
      var active = transcript.length > 0;
      hero.hidden = active;
      hdrAvatarWrap.hidden = !active;
      startersEl.style.display = active ? "none" : "";
      newChatBtn.disabled = !active && !isSending;
    }

    function saveSession() {
      if (!ready) return;
      try {
        window.sessionStorage.setItem(CHAT_KEY, JSON.stringify({
          version: 1,
          open: isOpen,
          messages: transcript,
          history: history.slice(-6),
          mood: currentPose,
          pending: pending,
          draft: input.value
        }));
      } catch (_) {}
    }

    function setPose(mood) {
      var key = typeof mood === "string" && Object.prototype.hasOwnProperty.call(POSES, mood) ? mood : "thumbs-up";
      currentPose = key;
      root.setAttribute("data-mood", key);
    }

    function setState(st) {
      if (talkTimer) {
        clearTimeout(talkTimer);
        talkTimer = null;
      }
      root.setAttribute("data-state", st);
      var visual = st === "scanning" || st === "thinking" ? "thinking" : (st === "talking" ? "talking" : "idle");
      root.setAttribute("data-andreas-state", visual);
      [fab, fabAvatar.stage, hdrAvatarWrap, hdrAvatar.stage, heroAvatarWrap, heroAvatar.stage].forEach(function (el) {
        el.setAttribute("data-andreas-state", visual);
      });
      if (visual === "talking") {
        talkTimer = setTimeout(function () {
          talkTimer = null;
          setState("idle");
        }, 2800);
      }
    }

    var KNOWN_NAVIGATION = {
      "personal plans": "/personal/",
      "view personal plans": "/personal/",
      "business plans": "/business/",
      "view business plans": "/business/",
      "open breach check": "/breach-check/",
      "breach check": "/breach-check/"
    };

    function cloneMetadata(value) {
      try { return JSON.parse(JSON.stringify(value)); } catch (_) { return {}; }
    }

    function internalDestination(value) {
      if (typeof value !== "string" || !value.trim()) return null;
      try {
        var u = new URL(value, window.location.origin);
        if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) return null;
        var ownHost = (u.hostname === "solwhalelabs.com" || u.hostname === "www.solwhalelabs.com") && u.protocol === "https:";
        if (u.origin !== window.location.origin && !ownHost) return null;
        return new URL(u.pathname + u.search + u.hash, window.location.origin).href;
      } catch (_) { return null; }
    }

    function chipMetadata(item) {
      if (typeof item === "string") item = { label: item, type: "prompt", prompt: item };
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      var m = cloneMetadata(item);
      var params = m.params && typeof m.params === "object" ? m.params : {};
      var label = String(m.label || params.label || "");
      var known = KNOWN_NAVIGATION[label.trim().toLowerCase()];
      var target = m.url || m.href || params.url || params.href || known || "";
      var prompt = m.prompt || m.message || params.prompt || "";
      var type = String(m.type || "");
      if (!type) type = target ? "navigate" : (prompt ? "prompt" : "");
      if (target) {
        var safe = safeHttpUrl(target);
        if (!safe) return null;
        m.url = safe;
        m.href = safe;
      }
      if (prompt && typeof prompt === "string") m.prompt = prompt.slice(0, 600);
      m.type = type;
      m.label = label || (m.prompt ? String(m.prompt) : "Open");
      return m;
    }

    function attachChip(el, metadata) {
      el.setAttribute("data-andreas-chip", JSON.stringify(metadata));
    }

    function addMessage(role, text, links, transient) {
      var bubble = document.createElement("div");
      bubble.className = "swl-andreas-msg " + (role === "user" ? "is-user" : "is-bot");
      var body = document.createElement("div");
      body.textContent = text;
      bubble.appendChild(body);
      var normalizedLinks = Array.isArray(links) ? links.map(chipMetadata).filter(function (m) {
        return m && (m.url || m.prompt);
      }) : [];
      if (role === "assistant" && normalizedLinks.length) {
        var row = document.createElement("div");
        row.className = "swl-andreas-links";
        normalizedLinks.forEach(function (item) {
          var a;
          if (item.url) {
            a = document.createElement("a");
            a.href = item.url;
          } else {
            a = document.createElement("button");
            a.type = "button";
          }
          a.className = "swl-andreas-link";
          a.textContent = privacyCopy(item.label || "Open").slice(0, 48);
          attachChip(a, item);
          row.appendChild(a);
        });
        bubble.appendChild(row);
      }
      messagesEl.appendChild(bubble);
      if (!transient) {
        var record = {
          role: role === "user" ? "user" : "assistant",
          text: String(text == null ? "" : text),
          links: normalizedLinks,
          actions: []
        };
        transcript.push(record);
        records.set(bubble, record);
        syncView();
        saveSession();
      }
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return bubble;
    }

    STARTERS.forEach(function (label) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swl-andreas-starter";
      btn.textContent = label;
      attachChip(btn, { label: label, type: "prompt", prompt: label });
      startersEl.appendChild(btn);
    });

    function setOpen(open, restore) {
      isOpen = !!open;
      root.classList.toggle("is-open", isOpen);
      fab.setAttribute("aria-expanded", isOpen ? "true" : "false");
      drawer.setAttribute("aria-hidden", isOpen ? "false" : "true");
      drawer.inert = !isOpen;
      fab.hidden = isOpen;
      if (isOpen) {
        messagesEl.scrollTop = messagesEl.scrollHeight;
        if (!restore && !isMobileInput()) {
          setTimeout(function () {
            if (isOpen && !isMobileInput()) input.focus({ preventScroll: true });
          }, 60);
        }
      } else if (!restore) {
        if (input === document.activeElement) input.blur();
        fab.focus({ preventScroll: true });
      }
      saveSession();
    }

    fab.addEventListener("click", function () { setOpen(!isOpen); });
    closeBtn.addEventListener("click", function () { setOpen(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isOpen) setOpen(false);
    });

    function clearConversation() {
      Array.from(messagesEl.children).forEach(function (child) {
        if (child !== hero) messagesEl.removeChild(child);
      });
      transcript = [];
      history = [];
      records.clear();
      pending = false;
    }

    newChatBtn.addEventListener("click", function () {
      generation++;
      if (controller) {
        try { controller.abort(); } catch (_) {}
        controller = null;
      }
      if (typingTimer) clearTimeout(typingTimer);
      isSending = false;
      sendBtn.disabled = false;
      clearConversation();
      input.value = "";
      if (isMobileInput() && document.activeElement === input) input.blur();
      setPose("thumbs-up");
      setState("idle");
      syncView();
      saveSession();
      messagesEl.scrollTop = 0;
    });

    // Motion & cursor/touch reactivity (respects prefers-reduced-motion)
    var targetRx = 0, targetRy = 0, curRx = 0, curRy = 0;
    var targetVx = 50, targetVy = 38, curVx = 50, curVy = 38;
    var rafId = null;

    function applyTilt(rx, ry) {
      var t = "perspective(260px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg)";
      fabAvatar.stage.style.transform = t;
      hdrAvatar.stage.style.transform = t;
      heroAvatar.stage.style.transform = t;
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
        var anchor = isOpen ? (hero.hidden ? hdrAvatarWrap : heroAvatarWrap) : fab;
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

    input.addEventListener("input", saveSession);

    async function sendMessage(text) {
      var clean = String(text || "").trim();
      if (!clean || isSending) return;
      isSending = true;
      var currentGeneration = ++generation;
      controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      sendBtn.disabled = true;
      input.value = "";
      if (isMobileInput() && document.activeElement === input) input.blur();
      pending = true;

      addMessage("user", clean, []);
      var scanningBubble = addMessage("assistant", "Andreas is typing…", [], true);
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
          }),
          signal: controller ? controller.signal : undefined
        });
        var data = await res.json();
        if (currentGeneration !== generation) return;
        if (scanningBubble && scanningBubble.parentNode) scanningBubble.parentNode.removeChild(scanningBubble);

        if (res.ok && data && data.ok) {
          var reply = String(data.reply || "");
          var mood = data.mood || "thumbs-up";
          setPose(mood);
          var replyBubble = addMessage("assistant", privacyCopy(reply), data.links || []);
          var responseActions = Array.isArray(data.actions) ? data.actions.slice() : [];
          ["quick_replies", "quickReplies", "suggestions", "follow_ups"].forEach(function (field) {
            if (Array.isArray(data[field])) {
              data[field].forEach(function (q) {
                if (typeof q === "string") responseActions.push({ label: q, type: "prompt", prompt: q });
                else if (q && typeof q === "object") responseActions.push(q);
              });
            }
          });
          renderActions(replyBubble, responseActions);
          messagesEl.scrollTop = messagesEl.scrollHeight;
          if (isWorkspacePath() && Array.isArray(data.proactive_alerts) && data.proactive_alerts.length) renderProactive(data.proactive_alerts);
          history.push({ role: "user", content: clean.slice(0, 400) });
          history.push({ role: "assistant", content: reply.slice(0, 400) });
        } else {
          setPose("thumbs-down");
          addMessage("assistant", (data && data.message) || "Could not reach Andreas right now. Please try again shortly.", []);
        }
      } catch (_) {
        if (currentGeneration !== generation) return;
        if (scanningBubble && scanningBubble.parentNode) scanningBubble.parentNode.removeChild(scanningBubble);
        setPose("thumbs-down");
        addMessage("assistant", "Network error reaching Andreas. Please check your connection and try again.", []);
      } finally {
        if (currentGeneration === generation) {
          isSending = false;
          controller = null;
          pending = false;
          sendBtn.disabled = false;
          if (isMobileInput() && document.activeElement === input) input.blur();
          setState("talking");
          syncView();
          saveSession();
        }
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

    function genericChip(raw) {
      if (typeof raw === "string") return chipMetadata(raw);
      if (!raw || typeof raw !== "object") return null;
      var type = String(raw.type || "");
      var allowed = ["", "navigate", "navigation", "link", "url", "open", "open_url", "open_page", "prompt", "send", "send_message", "quick_reply", "reply", "message", "personal_plans", "business_plans", "open_breach_check"];
      if (allowed.indexOf(type) === -1) return null;
      var copy = cloneMetadata(raw);
      if (type === "personal_plans") copy.url = "/personal/";
      if (type === "business_plans") copy.url = "/business/";
      if (type === "open_breach_check") copy.url = "/breach-check/";
      var m = chipMetadata(copy);
      if (!m) return null;
      if (m.url && !internalDestination(m.url)) return null;
      return m.url || m.prompt ? m : null;
    }

    function renderActions(bubble, actions) {
      if (!bubble || !Array.isArray(actions) || !actions.length) return;
      var stored = records.get(bubble);
      if (stored) {
        stored.actions = actions.slice(0, 24).map(function (raw) {
          if (normalizeAction(raw)) return cloneMetadata(raw);
          return genericChip(raw);
        }).filter(Boolean);
        saveSession();
      }
      var row = document.createElement("div");
      row.className = "swl-andreas-actions";
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", "Suggested actions");
      var seen = {};
      var rendered = 0;
      actions.slice(0, 24).forEach(function (raw) {
        var a = normalizeAction(raw);
        var generic = a ? null : genericChip(raw);
        if (!a && !generic) return;
        if (rendered >= (generic ? 6 : 3)) return;
        var key = a ? a.type + "|" + (a.domain || a.url || a.email || a.topic || "") : "generic|" + (generic.url || "") + "|" + (generic.prompt || "") + "|" + generic.label;
        if (seen[key]) return;
        seen[key] = true;
        rendered++;
        if (a && a.type === "open_guided_remediation") {
          bubble.appendChild(buildRemediation(a));
          return;
        }
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "swl-andreas-action";
        btn.setAttribute("data-action-type", a ? a.type : generic.type);
        var label;
        if (generic) {
          label = privacyCopy(generic.label);
        } else {
          label = typeof raw.label === "string" && raw.label.trim() ? privacyCopy(raw.label) : ACTION_LABELS[a.type];
          if (!raw.label && a.domain) label += ": " + a.domain;
          if (!raw.label && a.email) label += ": " + a.email;
          if (!raw.label && a.url) {
            try { label += ": " + new URL(a.url).hostname; } catch (_) {}
          }
        }
        btn.textContent = label;
        attachChip(btn, a ? cloneMetadata(raw) : generic);
        row.appendChild(btn);
      });
      if (row.childNodes.length) bubble.appendChild(row);
    }

    /* ---- Andreas v2 proactive signals ---- */
    // Website widget: proactive signals drawer and launcher badge removed.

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
      if (norm) {
        attachChip(act, cloneMetadata(alert.recommended_action));
      } else {
        var alertPrompt = ("Explain and help me fix: " + String(alert.title)).slice(0, 600);
        attachChip(act, { label: "Ask Andreas", type: "prompt", prompt: alertPrompt });
      }
      item.appendChild(act);
      return item;
    }

    function renderProactive(alerts) {
      alerts = cleanAlerts(alerts);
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
      if (!isWorkspacePath()) return;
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

    function navigateChip(value, allowExternal) {
      var siteUrl = internalDestination(value);
      if (!siteUrl) {
        var external = allowExternal ? safeHttpUrl(value) : null;
        if (external) {
          saveSession();
          window.location.assign(external);
        }
        return;
      }
      var targetUrl = new URL(siteUrl);
      function pathKey(path) {
        return path.replace(/\/index\.html$/, "/").replace(/\/+$/, "") || "/";
      }
      if (pathKey(targetUrl.pathname) === pathKey(window.location.pathname) &&
          (!targetUrl.search || targetUrl.search === window.location.search)) {
        var section = null;
        if (targetUrl.hash) {
          try { section = document.getElementById(decodeURIComponent(targetUrl.hash.slice(1))); } catch (_) {}
        }
        if (!section) section = document.querySelector("#plans, #pricing, #business-plans, #personal-plans, main form, main");
        if (section) section.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
        return;
      }
      saveSession();
      window.location.assign(siteUrl);
    }

    function restoreChipMetadata(el) {
      try {
        var raw = el.getAttribute("data-andreas-chip");
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      var label = (el.textContent || "").trim();
      var bubble = el.closest(".swl-andreas-msg");
      var record = bubble && records.get(bubble);
      if (record) {
        var candidates = (record.links || []).concat(record.actions || []);
        for (var i = 0; i < candidates.length; i++) {
          var c = candidates[i];
          if (c && typeof c === "object" && c.label && privacyCopy(c.label).slice(0, 48) === label) return c;
        }
      }
      if (el.classList.contains("swl-andreas-starter")) return { label: label, type: "prompt", prompt: label };
      var href = el.getAttribute("href");
      if (href || KNOWN_NAVIGATION[label.toLowerCase()]) return chipMetadata({ label: label, url: href || KNOWN_NAVIGATION[label.toLowerCase()] });
      return null;
    }

    function handleChipClick(e) {
      var target = e.target;
      if (target && target.nodeType !== 1) target = target.parentElement;
      if (!target || !target.closest) return;
      var el = target.closest(".swl-andreas-link, .swl-andreas-action, .swl-andreas-starter, .swl-andreas-step-link");
      if (!el || (!root.contains(el) && !el.classList.contains("swl-andreas-alert-action"))) return;

      if (el.tagName === "A" && (e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
        el.blur();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      el.blur();

      if (el.classList.contains("swl-andreas-step-link")) {
        navigateChip(el.getAttribute("href"), true);
        return;
      }
      var m = restoreChipMetadata(el);
      if (!m) return;
      var isAlert = el.classList.contains("swl-andreas-alert-action");
      if (isAlert && !isOpen) setOpen(true);
      var bubble = el.closest(".swl-andreas-msg");
      var action = normalizeAction(m);
      if (action) {
        saveSession();
        executeAction(m, isAlert ? null : bubble);
        return;
      }
      var chip = chipMetadata(m);
      if (!chip) return;
      var promptType = ["prompt", "send", "send_message", "quick_reply", "reply", "message"].indexOf(chip.type) !== -1;
      if (promptType && chip.prompt) {
        if (!isSending) sendMessage(chip.prompt);
      } else if (chip.url || chip.href) {
        navigateChip(chip.url || chip.href, el.classList.contains("swl-andreas-link"));
      } else if (chip.prompt && !isSending) {
        sendMessage(chip.prompt);
      }
      if (document.activeElement === input && isMobileInput()) input.blur();
      el.blur();
    }

    root.addEventListener("click", handleChipClick);
    document.addEventListener("click", function (e) {
      var el = e.target && e.target.nodeType === 1 ? e.target.closest(".swl-andreas-alert-action") : null;
      if (el && !root.contains(el)) handleChipClick(e);
    });

    function restoreSession() {
      var saved = null;
      try { saved = JSON.parse(window.sessionStorage.getItem(CHAT_KEY) || "null"); } catch (_) {}
      ready = false;
      clearConversation();
      input.value = "";
      if (saved && saved.version === 1) {
        if (Array.isArray(saved.messages)) {
          saved.messages.forEach(function (m) {
            if (!m || typeof m.text !== "string" || (m.role !== "user" && m.role !== "assistant")) return;
            var b = addMessage(m.role, m.text, Array.isArray(m.links) ? m.links : []);
            if (m.role === "assistant") renderActions(b, m.actions);
          });
        }
        if (Array.isArray(saved.history)) {
          history = saved.history.filter(function (h) {
            return h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string";
          }).slice(-6).map(function (h) {
            return { role: h.role, content: h.content.slice(0, 400) };
          });
        }
        if (typeof saved.draft === "string") input.value = saved.draft.slice(0, 600);
        setPose(typeof saved.mood === "string" ? saved.mood : "thumbs-up");
        if (saved.pending) addMessage("assistant", "The previous reply was interrupted. Please send your message again.", []);
      }
      ready = true;
      syncView();
      setOpen(!!(saved && saved.version === 1 && saved.open === true), true);
    }

    setState("idle");
    restoreSession();
    window.addEventListener("pagehide", saveSession);
    window.addEventListener("pageshow", function (e) {
      if (e.persisted) {
        generation++;
        if (controller) {
          try { controller.abort(); } catch (_) {}
          controller = null;
        }
        isSending = false;
        sendBtn.disabled = false;
        setState("idle");
        restoreSession();
      }
    });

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
