(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/package-scan";
  var form = document.getElementById("package-check-form");
  var jsonInput = document.getElementById("package-check-json");
  var repoInput = document.getElementById("package-check-repo");
  var btn = document.getElementById("package-check-btn");
  var statusEl = document.getElementById("package-check-status");
  var errBox = document.getElementById("package-check-error");
  var errMsg = document.getElementById("package-check-error-msg");
  var retryBtn = document.getElementById("package-check-retry");
  var outEl = document.getElementById("package-check-out");
  var tabPaste = document.getElementById("pkg-tab-paste");
  var tabRepo = document.getElementById("pkg-tab-repo");
  var panelPaste = document.getElementById("pkg-panel-paste");
  var panelRepo = document.getElementById("pkg-panel-repo");
  var mode = "paste";
  var lastName = "";
  var MAX_CHARS = 64 * 1024;
  var REPO_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/;

  if (!form || !jsonInput || !repoInput) return;

  function clearNode(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function setMode(m) {
    mode = m === "repo" ? "repo" : "paste";
    var repo = mode === "repo";
    if (panelPaste) panelPaste.hidden = repo;
    if (panelRepo) panelRepo.hidden = !repo;
    if (tabPaste) {
      tabPaste.setAttribute("aria-selected", repo ? "false" : "true");
      tabPaste.tabIndex = repo ? -1 : 0;
    }
    if (tabRepo) {
      tabRepo.setAttribute("aria-selected", repo ? "true" : "false");
      tabRepo.tabIndex = repo ? 0 : -1;
    }
  }

  if (tabPaste) tabPaste.addEventListener("click", function () { setMode("paste"); jsonInput.focus(); });
  if (tabRepo) tabRepo.addEventListener("click", function () { setMode("repo"); repoInput.focus(); });
  [tabPaste, tabRepo].forEach(function (t) {
    if (!t) return;
    t.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        var next = mode === "repo" ? "paste" : "repo";
        setMode(next);
        (next === "repo" ? tabRepo : tabPaste).focus();
      }
    });
  });

  function severityOf(s) {
    if (s === "critical" || s === "high" || s === "medium" || s === "low" || s === "ok") return s;
    return "medium";
  }

  function severityLabel(s) {
    if (s === "critical") return "Critical";
    if (s === "high") return "High";
    if (s === "medium") return "Medium";
    if (s === "low") return "Low";
    return "OK";
  }

  function showError(msg) {
    if (outEl) outEl.hidden = true;
    if (errMsg) errMsg.textContent = String(msg || "Could not complete check. Try again.");
    if (errBox) errBox.hidden = false;
  }

  function addList(parent, title, items, ordered) {
    if (!items || !items.length) return;
    var box = document.createElement("section");
    box.className = "ah-scripts-box";
    var h3 = document.createElement("h3");
    h3.textContent = title;
    box.appendChild(h3);
    var list = document.createElement(ordered ? "ol" : "ul");
    list.className = "ah-steps";
    items.forEach(function (t) {
      var li = document.createElement("li");
      li.textContent = String(t);
      list.appendChild(li);
    });
    box.appendChild(list);
    parent.appendChild(box);
  }

  function renderResults(d) {
    if (errBox) errBox.hidden = true;
    if (!outEl) return;
    clearNode(outEl);
    lastName = String(d.packageName || "");

    var summaryBox = document.createElement("section");
    summaryBox.className = "ah-summary";
    var top = document.createElement("div");
    top.className = "ah-summary-top";
    var titleWrap = document.createElement("div");
    var h2 = document.createElement("h2");
    h2.className = "ah-break";
    h2.textContent = d.packageName ? String(d.packageName) : "package.json";
    titleWrap.appendChild(h2);
    var meta = document.createElement("p");
    meta.className = "ah-meta";
    meta.textContent = "Source: " + String(d.source || "pasted package.json") + " · Dependencies found: " + String(d.dependenciesFound || 0) + " · npm registry lookups: " + String(d.packagesChecked || 0);
    titleWrap.appendChild(meta);
    top.appendChild(titleWrap);
    var fixLink = document.createElement("a");
    fixLink.className = "hv4-btn hv4-btn-white";
    fixLink.href = "#lockdown";
    fixLink.textContent = "Lock Down My Repo";
    top.appendChild(fixLink);
    summaryBox.appendChild(top);

    if (d.offline) {
      var off = document.createElement("p");
      off.className = "ah-note";
      off.textContent = "The online check could not be reached, so this is the instant check in your browser: install scripts, dependency sources, and typosquats only. npm registry details were not checked.";
      summaryBox.appendChild(off);
    }

    var counts = document.createElement("div");
    counts.className = "ah-counts";
    var s = d.summary || {};
    var checksForCount = Array.isArray(d.checks) ? d.checks : [];
    var okCount = Number(s.ok || 0);
    if (!okCount) {
      var depCount = Number(d.dependenciesFound || 0);
      var flagged = 0;
      checksForCount.forEach(function (c) {
        if (c && c.severity && c.severity !== "ok") flagged += 1;
      });
      okCount = Math.max(0, depCount - flagged);
    }
    [
      ["critical", "Critical: " + String(s.critical || 0)],
      ["high", "High: " + String(s.high || 0)],
      ["medium", "Medium: " + String(s.medium || 0)],
      ["ok", "OK: " + String(okCount)],
    ].forEach(function (pair) {
      var pill = document.createElement("span");
      pill.className = "ah-pill ah-pill-" + pair[0];
      pill.textContent = pair[1];
      counts.appendChild(pill);
    });
    summaryBox.appendChild(counts);
    var scope = document.createElement("p");
    scope.className = "ah-note";
    scope.textContent = "This check looks for supply-chain, typosquatting, install-script, and dependency-source risk signals. It does not check published vulnerability advisories.";
    summaryBox.appendChild(scope);
    outEl.appendChild(summaryBox);

    var checks = Array.isArray(d.checks) ? d.checks : [];
    if (!checks.length) {
      var none = document.createElement("p");
      none.className = "ah-note";
      none.textContent = "No problems were found in the checks listed below.";
      outEl.appendChild(none);
    }
    var ul = document.createElement("ul");
    ul.className = "ah-check-list";
    checks.slice(0, 80).forEach(function (c) {
      var sev = severityOf(c && c.severity);
      var li = document.createElement("li");
      li.className = "ah-check ah-check-" + sev;
      var head = document.createElement("div");
      head.className = "ah-check-head";
      var badge = document.createElement("span");
      badge.className = "ah-badge ah-badge-" + sev;
      badge.textContent = severityLabel(sev);
      head.appendChild(badge);
      var h3 = document.createElement("h3");
      h3.className = "ah-break";
      h3.textContent = String((c && c.title) || "");
      head.appendChild(h3);
      li.appendChild(head);
      var detail = document.createElement("p");
      detail.className = "ah-break";
      detail.textContent = String((c && c.detail) || "");
      li.appendChild(detail);
      if (c && c.action) {
        var act = document.createElement("p");
        act.className = "ah-action";
        var strong = document.createElement("strong");
        strong.textContent = "Next step: ";
        act.appendChild(strong);
        act.appendChild(document.createTextNode(String(c.action)));
        li.appendChild(act);
      }
      ul.appendChild(li);
    });
    outEl.appendChild(ul);

    addList(outEl, "What was checked", Array.isArray(d.checked) ? d.checked : [], false);
    addList(outEl, "Lockfile hardening steps", Array.isArray(d.fixSteps) ? d.fixSteps : [], true);
    outEl.hidden = false;
    if (typeof outEl.scrollIntoView === "function") outEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* Instant in-browser check, used only when the online check cannot be reached. */
  var TOP = ["lodash", "chalk", "react", "react-dom", "express", "axios", "commander", "request", "moment", "debug", "async", "bluebird", "prop-types", "tslib", "underscore", "vue", "mkdirp", "glob", "yargs", "colors", "webpack", "uuid", "minimist", "body-parser", "dotenv", "rxjs", "typescript", "jquery", "classnames", "eslint", "redux", "fs-extra", "next", "core-js", "semver", "inquirer", "cross-env", "rimraf", "ws", "mongoose", "cors", "jest", "vite", "tailwindcss", "ethers", "web3", "socket.io", "dayjs", "date-fns", "prettier", "nodemon", "morgan", "jsonwebtoken", "bcrypt", "bootstrap", "electron", "styled-components", "zod", "aws-sdk"];
  var KNOWN_BAD = { crossenv: "cross-env", "web3-js": "web3", "ethers-js": "ethers", "solana-web3": "@solana/web3.js", mongose: "mongoose", babelcli: "babel-cli", "discordi.js": "discord.js" };
  var LEGIT = { preact: 1, "lodash-es": 1, "lodash.merge": 1, "axios-retry": 1 };

  function lev(a, b) {
    var m = a.length, n = b.length, i, j;
    if (!m) return n;
    if (!n) return m;
    var prev = [];
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      var cur = [i];
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }

  function transposed(a, b) {
    if (a.length !== b.length) return false;
    var diff = [];
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i);
    return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  }

  function typosquatOf(name) {
    var n = String(name || "").toLowerCase();
    if (KNOWN_BAD[n]) return KNOWN_BAD[n];
    if (LEGIT[n] || TOP.indexOf(n) !== -1) return null;
    var bare = n.charAt(0) === "@" ? n.split("/")[1] || n : n;
    for (var k = 0; k < TOP.length; k++) {
      var t = TOP[k];
      if (bare === t) continue;
      if (t.length < 5) continue;
      var d = lev(bare, t);
      if (d === 1) return t;
      if (d === 2 && transposed(bare, t)) return t;
      if (/^(node-|js-)/.test(bare) && bare.replace(/^(node-|js-)/, "") === t) return t;
    }
    return null;
  }

  var DANGER = [/\bcurl\b/i, /\bwget\b/i, /\bpowershell\b/i, /\b(ba)?sh\s+-c\b/i, /\bnode\s+(?:-e|--eval)\b/i, /\beval\b/i, /base64/i, /\.ssh/i, /\.aws/i, /\.env\b/i, /https?:\/\//i, /\|\s*(?:ba)?sh\b/i];

  function localScan(pkg) {
    var checks = [];
    var deps = {};
    ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].forEach(function (f) {
      var o = pkg[f];
      if (o && typeof o === "object") Object.keys(o).forEach(function (k) { if (typeof o[k] === "string" && !(k in deps)) deps[k] = o[k]; });
    });
    var scripts = pkg.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};
    ["preinstall", "install", "postinstall", "prepare"].forEach(function (hook) {
      var cmd = scripts[hook];
      if (typeof cmd !== "string" || !cmd.trim()) return;
      var bad = DANGER.some(function (rx) { return rx.test(cmd); });
      if (bad) checks.push({ id: "install-script", severity: "high", title: "Dangerous '" + hook + "' install script", detail: "Command: " + cmd.slice(0, 200), action: "Remove this script unless you wrote it. Install with npm ci --ignore-scripts." });
      else if (hook === "preinstall" || hook === "postinstall") checks.push({ id: "install-script", severity: "medium", title: "'" + hook + "' script runs on install", detail: "Command: " + cmd.slice(0, 200), action: "Review what it does." });
    });
    Object.keys(deps).forEach(function (name) {
      var spec = deps[name].trim();
      if (/^(https?:)?\/\//i.test(spec) || /^git(\+http)?:\/\//i.test(spec) || /^git\+http:/i.test(spec)) {
        checks.push({ id: "unpinned-source", severity: "high", title: "Dependency '" + name + "' is not pinned to the registry", detail: "'" + name + "' installs from " + spec.slice(0, 120) + ".", action: "Use a registry version pinned in package-lock.json." });
      } else {
        var gh = spec.match(/^(?:github:)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:#(.+))?$/) || spec.match(/^(?:git\+)?(?:https?|ssh):\/\/(?:git@)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:#(.+))?$/);
        if (gh && !/^[\^~]?\d/.test(spec) && !/^(file|link|workspace|npm|portal):/.test(spec) && !/^[a-f0-9]{40}$/i.test(gh[3] || "")) {
          checks.push({ id: "unpinned-source", severity: "high", title: "Dependency '" + name + "' is not pinned to a commit", detail: "'" + name + "' installs from GitHub " + gh[1] + "/" + gh[2] + " without a pinned commit hash.", action: "Pin the GitHub dependency to a full 40-character commit hash." });
        }
      }
      var tq = typosquatOf(name);
      if (tq) checks.push({ id: "typosquat", severity: "high", title: "'" + name + "' looks like a typosquat of '" + tq + "'", detail: "Lookalike package names are used to steal API keys and .env secrets.", action: "Confirm the exact spelling. If you meant '" + tq + "', replace it and rotate any secrets on machines that installed it." });
    });
    var summary = { critical: 0, high: 0, medium: 0, low: 0, ok: 0 };
    checks.forEach(function (c) { summary[c.severity]++; });
    return {
      status: "ok",
      offline: true,
      source: "pasted package.json (checked in your browser)",
      packageName: typeof pkg.name === "string" ? pkg.name : null,
      summary: summary,
      dependenciesFound: Object.keys(deps).length,
      packagesChecked: 0,
      checks: checks,
      checked: ["Install scripts (preinstall, install, postinstall, prepare)", "Dependency sources (URL tarballs, git://, unpinned GitHub branches)", "Typosquat comparison against popular npm packages"],
      fixSteps: FIX_STEPS,
    };
  }

  var FIX_STEPS = [
    "Commit package-lock.json and install with npm ci so every install uses the exact locked versions.",
    "Use npm ci --ignore-scripts in CI and on machines that hold API keys or .env secrets, then allow scripts only for packages you reviewed.",
    "Check every dependency name letter by letter against the official package page before adding it.",
    "Pin GitHub dependencies to a full commit hash, and never install from plain http or git:// URLs.",
    "Rotate any API keys or .env secrets that were on a machine where a flagged package was installed.",
  ];

  function normaliseRepo(s) {
    var v = String(s || "").trim();
    if (/^github\.com\//i.test(v)) v = "https://" + v;
    if (/^https:\/\/www\.github\.com\//i.test(v)) v = v.replace(/^https:\/\/www\./i, "https://");
    return v.replace(/\.git\/?$/i, "");
  }

  async function runCheck() {
    if (errBox) errBox.hidden = true;
    var payload = {};
    var localPkg = null;
    if (mode === "repo") {
      var repo = normaliseRepo(repoInput.value);
      if (!repo) { showError("Enter a GitHub repository link such as https://github.com/owner/repo."); repoInput.focus(); return; }
      if (!REPO_RE.test(repo)) { showError("Only GitHub repository links like https://github.com/owner/repo are accepted."); return; }
      payload.repoUrl = repo;
    } else {
      var text = String(jsonInput.value || "").trim();
      if (!text) { showError("Paste the contents of your package.json, or switch to the GitHub repo link tab."); jsonInput.focus(); return; }
      if (text.length > MAX_CHARS) { showError("That package.json is too large (max 64 KB)."); return; }
      try { localPkg = JSON.parse(text); } catch (e) { showError("That is not valid JSON. Paste the full contents of package.json."); return; }
      if (!localPkg || typeof localPkg !== "object" || Array.isArray(localPkg)) { showError("package.json must be a JSON object."); return; }
      payload.packageJson = text;
    }
    if (statusEl) {
      statusEl.textContent = "Checking packages...";
      statusEl.hidden = false;
    }
    if (btn) btn.disabled = true;
    try {
      var res = await window.SWLScanFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), referrerPolicy: "no-referrer", cache: "no-store" });
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (res.ok && data && data.status === "ok") {
        renderResults(data);
      } else if (res.status >= 500 || res.status === 429) {
        if (localPkg) renderResults(localScan(localPkg));
        else showError((data && data.error) || ("Check failed (HTTP " + res.status + "). Try again shortly."));
      } else {
        showError((data && data.error) || ("Check failed (HTTP " + res.status + ")."));
      }
    } catch (e) {
      if (localPkg) renderResults(localScan(localPkg));
      else showError("Could not reach the check endpoint. Check your connection and try again.");
    } finally {
      if (statusEl) statusEl.hidden = true;
      if (btn) btn.disabled = false;
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    runCheck();
  });

  if (retryBtn) retryBtn.addEventListener("click", function () { runCheck(); });

  var params = new URLSearchParams(window.location.search);
  var initialRepo = params.get("repo");
  if (initialRepo) {
    setMode("repo");
    repoInput.value = initialRepo;
    runCheck();
  }
})();
