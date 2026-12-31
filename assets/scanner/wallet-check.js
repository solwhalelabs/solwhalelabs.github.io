(function () {
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/wallet-scan";
  var form = document.getElementById("wallet-check-form");
  var input = document.getElementById("wallet-check-address");
  var btn = document.getElementById("wallet-check-btn");
  var statusEl = document.getElementById("wallet-check-status");
  var errBox = document.getElementById("wallet-check-error");
  var errMsg = document.getElementById("wallet-check-error-msg");
  var retryBtn = document.getElementById("wallet-check-retry");
  var outEl = document.getElementById("wallet-check-out");
  var lastAddress = "";
  var SECRET_WARNING = "Never paste a seed phrase or private key. Paste only your wallet address.";

  if (!form || !input) return;

  function clearNode(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function selectedChain() {
    var el = form.querySelector('input[name="chain"]:checked');
    return el ? el.value : "solana";
  }

  function setChain(chain) {
    var el = form.querySelector('input[name="chain"][value="' + chain + '"]');
    if (el) el.checked = true;
  }

  function looksLikeSecret(s) {
    var words = s.split(/[\s,]+/).filter(Boolean);
    if (words.length >= 12) {
      var allWords = words.every(function (w) { return /^[a-zA-Z]+$/.test(w); });
      if (allWords) return true;
    }
    if (/^\[?\s*\d{1,3}(\s*,\s*\d{1,3}){31,}\s*\]?$/.test(s)) return true;
    var hex = s.replace(/^0x/i, "");
    if (/^[a-fA-F0-9]{64}$/.test(hex) || /^[a-fA-F0-9]{128}$/.test(hex)) return true;
    if (/^[1-9A-HJ-NP-Za-km-z]{64,}$/.test(s)) return true;
    if (/^(xprv|yprv|zprv)/i.test(s)) return true;
    return false;
  }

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

  function chainLabel(c) {
    if (c === "ethereum") return "Ethereum";
    if (c === "base") return "Base";
    return "Solana";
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

  function adjustWalletResults(original) {
    // Correct known overstatements without hiding other findings or unknown owners.
    if (!original || !Array.isArray(original.checks)) return original;
    var d = Object.assign({}, original);
    var summary = Object.assign({}, original.summary || {});
    var flagged = Array.isArray(original.flagged) ? original.flagged.slice() : [];
    var flaggedCount = Number(original.flaggedCount || 0);
    var changed = false;
    function findFlag(type) {
      return flagged.find(function (f) { return f && f.type === type; });
    }
    d.checks = original.checks.map(function (c) {
      if (!c || c.severity !== "critical") return c;
      if (d.chain === "solana" && c.id === "account-owner") {
        var owner = findFlag("account_owner_reassigned");
        var program = owner && owner.ownerProgram;
        if (program !== "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" &&
            program !== "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb") return c;
        flagged = flagged.filter(function (f) { return f !== owner; });
        flaggedCount = Math.max(0, flaggedCount - 1);
        summary.critical = Math.max(0, Number(summary.critical || 0) - 1);
        summary.ok = Number(summary.ok || 0) + 1;
        changed = true;
        return {
          id: c.id,
          severity: "ok",
          title: "Address belongs to a standard Solana token program",
          detail: "This address is owned by the standard " + (program === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" ? "Token-2022" : "SPL Token") +
            " program (" + program + "). Token mints and token accounts normally use this program. This address is not a plain SOL wallet.",
          action: "If you expected a personal wallet, check the address you entered and review any separate token delegate or close authority findings below."
        };
      }
      if ((d.chain === "ethereum" || d.chain === "base") && c.id === "eip7702") {
        var del = findFlag("eip7702_delegation");
        var delegate = del && del.delegate;
        if (typeof delegate !== "string" || !/^0x[a-fA-F0-9]{40}$/.test(delegate)) return c;
        flagged = flagged.map(function (f) {
          return f === del ? Object.assign({}, f, { riskLevel: "medium" }) : f;
        });
        summary.critical = Math.max(0, Number(summary.critical || 0) - 1);
        summary.medium = Number(summary.medium || 0) + 1;
        changed = true;
        return {
          id: c.id,
          severity: "medium",
          title: "Review wallet delegation (EIP-7702)",
          detail: "This wallet delegates to contract " + delegate + ". Legitimate smart-wallet features use EIP-7702, but a delegation you did not approve can give another party control of your funds. This check does not determine whether the delegated contract is trustworthy.",
          action: "Confirm that you recognise this delegation and approved it yourself. If you did not set it up, stop signing and clear the delegation with a wallet that supports EIP-7702."
        };
      }
      return c;
    });
    if (!changed) return original;
    d.summary = summary;
    d.flagged = flagged;
    d.flaggedCount = flaggedCount;
    var order = ["critical", "high", "medium", "low"];
    d.riskLevel = order.find(function (k) { return Number(summary[k] || 0) > 0; }) || "ok";
    return d;
  }

  function renderResults(d) {
    d = adjustWalletResults(d);
    if (errBox) errBox.hidden = true;
    if (!outEl) return;
    clearNode(outEl);
    lastAddress = String(d.address || "");

    var summaryBox = document.createElement("section");
    summaryBox.className = "ah-summary";
    var top = document.createElement("div");
    top.className = "ah-summary-top";
    var titleWrap = document.createElement("div");
    var h2 = document.createElement("h2");
    h2.className = "ah-break";
    h2.textContent = String(d.address || "Wallet");
    titleWrap.appendChild(h2);
    var meta = document.createElement("p");
    meta.className = "ah-meta";
    var flagged = Number(d.flaggedCount || 0);
    meta.textContent = chainLabel(d.chain) + " · Flagged items: " + String(flagged) + (d.chain === "solana" ? " · Token accounts checked: " + String(d.tokenAccountsChecked || 0) : "");
    titleWrap.appendChild(meta);
    top.appendChild(titleWrap);
    var fixLink = document.createElement("a");
    fixLink.className = "hv4-btn hv4-btn-white";
    fixLink.href = "#lockdown";
    fixLink.textContent = "Lock Down My Wallet";
    top.appendChild(fixLink);
    summaryBox.appendChild(top);

    var counts = document.createElement("div");
    counts.className = "ah-counts";
    var s = d.summary || {};
    [
      ["critical", "Critical: " + String(s.critical || 0)],
      ["high", "High: " + String(s.high || 0)],
      ["medium", "Medium: " + String(s.medium || 0)],
      ["ok", "OK: " + String(s.ok || 0)],
    ].forEach(function (pair) {
      var pill = document.createElement("span");
      pill.className = "ah-pill ah-pill-" + pair[0];
      pill.textContent = pair[1];
      counts.appendChild(pill);
    });
    summaryBox.appendChild(counts);
    outEl.appendChild(summaryBox);

    var ul = document.createElement("ul");
    ul.className = "ah-check-list";
    var checks = Array.isArray(d.checks) ? d.checks.slice(0, 60) : [];
    checks.forEach(function (c) {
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
    addList(outEl, "Emergency revoke steps", Array.isArray(d.revokeSteps) ? d.revokeSteps : [], true);
    outEl.hidden = false;
    if (typeof outEl.scrollIntoView === "function") outEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function runCheck(raw) {
    var q = String(raw || "").trim();
    if (errBox) errBox.hidden = true;
    if (!q) {
      showError("Enter a wallet address.");
      input.focus();
      return;
    }
    if (looksLikeSecret(q)) {
      input.value = "";
      showError(SECRET_WARNING + " The text you pasted was cleared from this page.");
      input.focus();
      return;
    }
    var chain = selectedChain();
    if (/^0x[a-fA-F0-9]{40}$/.test(q) && chain === "solana") {
      chain = "ethereum";
      setChain(chain);
    } else if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q) && !/^0x/i.test(q) && chain !== "solana") {
      chain = "solana";
      setChain(chain);
    }
    if (chain === "solana" && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)) {
      showError("That is not a valid Solana wallet address. Paste only your wallet address.");
      return;
    }
    if (chain !== "solana" && !/^0x[a-fA-F0-9]{40}$/.test(q)) {
      showError("That is not a valid Ethereum or Base wallet address (0x followed by 40 hex characters).");
      return;
    }
    if (statusEl) {
      statusEl.textContent = "Running read-only wallet checks on " + chainLabel(chain) + "...";
      statusEl.hidden = false;
    }
    if (btn) btn.disabled = true;
    try {
      var res = await window.SWLScanFetch(API + "?address=" + encodeURIComponent(q) + "&chain=" + encodeURIComponent(chain), { referrerPolicy: "no-referrer", cache: "no-store" });
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok || !data || data.error || data.status !== "ok") {
        showError((data && data.error) || ("Check failed (HTTP " + res.status + "). No result is given."));
      } else {
        renderResults(data);
      }
    } catch (e) {
      showError(window.SWLScanError(e, "Could not reach the check endpoint. Check your connection and try again."));
    } finally {
      if (statusEl) statusEl.hidden = true;
      if (btn) btn.disabled = false;
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    runCheck(input.value);
  });

  if (retryBtn) {
    retryBtn.addEventListener("click", function () {
      runCheck(input.value);
    });
  }

  var params = new URLSearchParams(window.location.search);
  var initialChain = params.get("chain");
  if (initialChain && /^(solana|ethereum|base)$/.test(initialChain)) setChain(initialChain);
  var initial = params.get("address");
  if (initial) {
    input.value = initial;
    runCheck(initial);
  }
})();
