/* Tip button and tip modal, on every page. A click on any [data-tip-open] element opens the modal;
 * without this file the same element is a plain link to /tip/.
 *
 * Addresses: when the modal opens it reads the two receive addresses from the /tip/ page itself
 * (#tip-sol-addr and #tip-evm-addr). After a shape check, both must match the Sales addresses
 * listed below, which are the same strings /tip/ shows. If /tip/ cannot be read or the values
 * differ, the modal says so and links to it.
 *
 * Sending: this file never signs and never sends. "Open in your wallet" is a Solana Pay link
 * (address, amount, label) that the visitor's own wallet app handles. "Connect a wallet" uses the
 * read-only connect from wallet.js (window.SWLWallet) and only shows which wallet is connected.
 * No storage, no tracking. The one request is a same-origin read of /tip/. */
(function () {
  "use strict";
  var SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, EVM_RE = /^0x[0-9a-fA-F]{40}$/;
  /* The Sales wallet, as written on /tip/ (tip/index.html #tip-sol-addr and #tip-evm-addr). */
  var SALES_SOL = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";
  var SALES_EVM = "0x672791c02ff009e8ba37A4C59ed9E2e0F67D201d";
  var PRESETS = ["0.05", "0.1", "0.5"];
  var dlg = null, built = false, addrs = null, loading = null, opener = null, amount = "0.1", net = "sol", copyTimer = 0;
  var ref = {};

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function svgClose() {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    s.setAttribute("class", "ico"); var p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", "M6 6l12 12M18 6L6 18"); s.appendChild(p); return s;
  }
  function short(a) { return a.length > 12 ? a.slice(0, 4) + "\u2026" + a.slice(-4) : a; }

  // ---- addresses: read from /tip/, then required to match the Sales strings above ----
  function readFrom(doc) {
    var s = doc.getElementById("tip-sol-addr"), e = doc.getElementById("tip-evm-addr");
    var sol = s && s.textContent.trim(), evm = e && e.textContent.trim();
    if (!sol || !evm || !SOL_RE.test(sol) || !EVM_RE.test(evm)) return null;
    if (sol !== SALES_SOL || evm !== SALES_EVM) return null;
    return { sol: sol, evm: evm };
  }
  function loadAddrs() {
    if (addrs) return Promise.resolve(addrs);
    if (loading) return loading;
    var here = readFrom(document);
    if (here) { addrs = here; return Promise.resolve(addrs); }
    loading = fetch("/tip/", { credentials: "omit" }).then(function (r) {
      if (!r.ok) throw new Error("status " + r.status);
      return r.text();
    }).then(function (t) {
      var got = readFrom(new DOMParser().parseFromString(t, "text/html"));
      if (!got) throw new Error("no addresses");
      addrs = got; return got;
    }).then(function (a) { loading = null; return a; }, function (err) { loading = null; throw err; });
    return loading;
  }

  // ---- build ----
  function build() {
    if (built) return;
    built = true;
    dlg = el("dialog", "tipm");
    dlg.setAttribute("aria-labelledby", "tipm-h"); dlg.setAttribute("aria-describedby", "tipm-d");
    var box = el("div", "tipm-box");
    var head = el("div", "tipm-head");
    var h = el("h2", null, "Tip SolWhale Labs"); h.id = "tipm-h";
    var x = el("button", "swlw-x tipm-x"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.appendChild(svgClose());
    head.appendChild(h); head.appendChild(x); box.appendChild(head);
    var d = el("p", "tipm-desc", "A thank-you for the tools. It unlocks nothing and isn\u2019t an order."); d.id = "tipm-d"; box.appendChild(d);

    var tabs = el("div", "tipm-tabs"); tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", "Network");
    ref.tabs = {};
    [["sol", "Solana"], ["evm", "Ethereum and EVM"]].forEach(function (t) {
      var b = el("button", "tipm-tab", t[1]); b.type = "button"; b.setAttribute("data-net", t[0]); b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", function () { setNet(t[0]); });
      ref.tabs[t[0]] = b; tabs.appendChild(b);
    });
    box.appendChild(tabs);

    // amount (Solana) or a note (EVM)
    ref.amountBox = el("div", "tipm-amount");
    var lab = el("p", "tipm-label", "Amount"); lab.id = "tipm-amt-l";
    var grp = el("div", "tipm-presets swl-chips"); grp.setAttribute("role", "group"); grp.setAttribute("aria-labelledby", "tipm-amt-l");
    ref.presets = PRESETS.map(function (v) {
      var b = el("button", "swl-chip", v + " SOL"); b.type = "button"; b.setAttribute("data-amount", v); b.setAttribute("aria-pressed", v === amount ? "true" : "false");
      b.addEventListener("click", function () { amount = v; paintAmount(); });
      grp.appendChild(b); return b;
    });
    ref.amountBox.appendChild(lab); ref.amountBox.appendChild(grp);
    ref.evmNote = el("p", "tipm-note", "Set the amount in your wallet.");
    box.appendChild(ref.amountBox); box.appendChild(ref.evmNote);

    var acts = el("div", "tipm-actions");
    ref.open = el("a", "btn btn-primary tipm-open", "Open in your wallet"); ref.open.setAttribute("rel", "noopener");
    ref.connect = el("button", "btn btn-outline tipm-connect", "Connect a wallet"); ref.connect.type = "button";
    ref.connect.addEventListener("click", connect);
    acts.appendChild(ref.open); acts.appendChild(ref.connect); box.appendChild(acts);
    ref.status = el("p", "tipm-status"); ref.status.setAttribute("role", "status"); ref.status.setAttribute("aria-live", "polite"); box.appendChild(ref.status);

    // address, QR, copy
    var addr = el("div", "tipm-addr");
    ref.qr = el("img", "tipm-qr"); ref.qr.width = 132; ref.qr.height = 132; ref.qr.alt = "";
    var side = el("div", "tipm-addr-side");
    ref.label = el("p", "tipm-label"); ref.code = el("code", "tipm-code");
    ref.copy = el("button", "btn btn-secondary btn-small tipm-copy", "Copy address"); ref.copy.type = "button";
    ref.copy.addEventListener("click", copyAddr);
    side.appendChild(ref.label); side.appendChild(ref.code); side.appendChild(ref.copy);
    addr.appendChild(ref.qr); addr.appendChild(side); box.appendChild(addr);

    ref.fine = el("p", "tipm-fine"); box.appendChild(ref.fine);
    var more = el("p", "tipm-fine"); more.appendChild(document.createTextNode("Check the address in your wallet before you send. "));
    var a = el("a", null, "More on the tip page"); a.href = "/tip/"; more.appendChild(a); more.appendChild(document.createTextNode("."));
    box.appendChild(more);
    dlg.appendChild(box);
    document.body.appendChild(dlg);

    x.addEventListener("click", function () { close(); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) close(); });   // the backdrop is the dialog itself
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); close(); });    // Esc
    dlg.addEventListener("keydown", trap);
    if (window.SWLWallet && window.SWLWallet.onChange) window.SWLWallet.onChange(function () { if (dlg.open) paintWallet(false); });
  }

  // ---- state ----
  function paintAmount() {
    ref.presets.forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-amount") === amount ? "true" : "false"); });
    paintLink();
  }
  function paintLink() {
    if (!addrs) { ref.open.removeAttribute("href"); ref.open.setAttribute("aria-disabled", "true"); return; }
    ref.open.removeAttribute("aria-disabled");
    if (net === "sol") ref.open.href = "solana:" + addrs.sol + "?amount=" + amount + "&label=SolWhale%20Labs";
  }
  function setNet(n) {
    net = n;
    ref.tabs.sol.setAttribute("aria-pressed", n === "sol" ? "true" : "false");
    ref.tabs.evm.setAttribute("aria-pressed", n === "evm" ? "true" : "false");
    ref.amountBox.hidden = n !== "sol"; ref.evmNote.hidden = n !== "evm";
    ref.open.hidden = n !== "sol";
    ref.qr.src = n === "sol" ? "/assets/tip/qr-sol.svg" : "/assets/tip/qr-evm.svg";
    ref.qr.alt = n === "sol" ? "QR code for the SolWhale Labs Solana address" : "QR code for the SolWhale Labs EVM address";
    ref.label.textContent = n === "sol" ? "Solana address" : "EVM address";
    ref.fine.textContent = n === "sol" ? "For SOL and Solana tokens only." : "For Ethereum and other EVM networks only. Never send SOL or Solana tokens to this address.";
    ref.code.setAttribute("data-tip-address", n);
    ref.code.textContent = addrs ? addrs[n] : "";
    ref.copy.disabled = !addrs;
    resetCopy();
    paintLink();
  }
  function paintWallet(switchTab) {
    var w = window.SWLWallet && window.SWLWallet.getWallet && window.SWLWallet.getWallet();
    if (!w || !w.account) { ref.status.textContent = ""; ref.connect.textContent = "Connect a wallet"; return; }
    var adr = w.account.address || (window.SWLWallet.getAddress && window.SWLWallet.getAddress()) || "";
    ref.connect.textContent = "Wallet connected";
    ref.status.textContent = w.name + (adr ? " (" + short(String(adr)) + ")" : "") + " is connected. This page only reads the address. It can\u2019t send anything.";
    if (switchTab) setNet(w.chain === "evm" ? "evm" : "sol");
  }
  function connect() {
    if (!window.SWLWallet || !window.SWLWallet.connect) { ref.status.textContent = "Wallet connect isn\u2019t available on this page. Use the address below."; return; }
    ref.status.textContent = "";
    window.SWLWallet.connect().then(function () { paintWallet(true); }, function () { ref.status.textContent = "No wallet connected. You can still copy the address below."; });
  }
  function resetCopy() { window.clearTimeout(copyTimer); ref.copy.textContent = "Copy address"; }
  function copyAddr() {
    var value = ref.code.textContent.trim(), n = window.navigator;
    function failed() {
      ref.copy.textContent = "Couldn\u2019t copy. Select the address instead.";
      try { var r = document.createRange(); r.selectNodeContents(ref.code); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e) { /* nothing to do */ }
    }
    if (!value) return;
    if (n && n.clipboard && n.clipboard.writeText) {
      n.clipboard.writeText(value).then(function () {
        ref.copy.textContent = "Copied"; window.clearTimeout(copyTimer); copyTimer = window.setTimeout(resetCopy, 2200);
      }, failed);
    } else failed();
  }

  // ---- open, close, focus ----
  function focusables() {
    return Array.prototype.filter.call(dlg.querySelectorAll("a[href], button, [tabindex]"), function (n) {
      return !n.disabled && !n.hidden && n.getAttribute("tabindex") !== "-1" && n.getClientRects().length > 0;
    });
  }
  function trap(e) {
    if (e.key !== "Tab") return;
    var f = focusables(); if (!f.length) return;
    var first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || !dlg.contains(cur))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (cur === last || !dlg.contains(cur))) { e.preventDefault(); first.focus(); }
  }
  function close() {
    if (!dlg || !dlg.open) return;
    dlg.close();
    document.documentElement.classList.remove("tipm-lock");
    if (opener && opener.focus) { try { opener.focus(); } catch (e) { /* gone from the page */ } }
    opener = null;
  }
  function closeMenu() {
    var header = document.querySelector(".site-header");
    var btn = header && header.querySelector(".nav-toggle");
    if (!header || !header.classList.contains("is-open") || !btn) return;
    header.classList.remove("is-open");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "Menu");
  }
  function open(from) {
    build();
    closeMenu();
    opener = from || document.activeElement;
    var w = window.SWLWallet && window.SWLWallet.getWallet && window.SWLWallet.getWallet();
    setNet(w && w.chain === "evm" ? "evm" : "sol");
    paintAmount();
    if (!dlg.open) dlg.showModal();
    document.documentElement.classList.add("tipm-lock");
    paintWallet(false);
    ref.tabs[net].focus();
    loadAddrs().then(function () { setNet(net); }, function () {
      ref.code.textContent = "";
      ref.status.textContent = "Couldn\u2019t load the address. Open the tip page instead.";
      var l = el("a", null, " Open /tip/"); l.href = "/tip/"; ref.status.appendChild(l);
    });
  }

  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest && e.target.closest("[data-tip-open]");
    if (!t || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;   // plain link to /tip/
    e.preventDefault();
    open(t);
  });
  // Warm the address read on the first hover or focus of a tip button so the modal opens filled in.
  var warmed = false;
  function warm(e) {
    if (warmed || !e.target || !e.target.closest || !e.target.closest("[data-tip-open]")) return;
    warmed = true; loadAddrs().then(null, function () { /* the modal reports it when opened */ });
  }
  document.addEventListener("pointerover", warm); document.addEventListener("focusin", warm);

  window.SWLTip = Object.freeze({ open: open, close: close });
})();
