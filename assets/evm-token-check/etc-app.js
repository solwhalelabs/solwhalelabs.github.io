/*! SolWhale Labs EVM Token Check (web) page 1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 * Flow: pick a chain, paste a token contract address, run the read-only checks (etc-core.js), show the facts.
 * An EVM wallet is optional: found through EIP-6963 or window.ethereum (wallet-detect.js), asked only for its
 * account (eth_requestAccounts) and chain, and offered a chain switch. No signing method is ever sent:
 * every wallet request goes through SWLWalletDetect.readOnlyProvider, which refuses anything outside its list.
 * All text from the chain or the wallet is rendered with textContent.
 */
(function () {
  "use strict";
  var D = window.SWLWalletDetect, E = window.SWLEvmCheck;
  if (!D || !E) return;
  var $ = function (id) { return document.getElementById(id); };
  var state = { busy: false, wallets: [], entry: null, wallet: null, raw: null, account: null, chainHex: null, listeners: null };

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function short(a) { return a ? a.slice(0, 6) + "\u2026" + a.slice(-4) : ""; }
  function status(t, kind) { var s = $("et-status"); s.textContent = t || ""; s.className = "et-status" + (kind ? " " + kind : ""); }
  function wmsg(t, kind) { var s = $("et-wallet-msg"); s.textContent = t || ""; s.className = "et-wallet-msg" + (kind ? " " + kind : ""); }
  function chosen() { return D.CHAINS[$("et-chain").value] || D.CHAINS.base; }
  function isAddr(a) { return typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a); }
  function hostOf(u) { try { return new URL(u).host; } catch (_) { return "RPC"; } }
  function explorerLink(chain, addr) {
    var a = el("a", "tap mono", addr);
    if (isAddr(addr)) { a.href = chain.explorer + "/address/" + addr.toLowerCase(); a.rel = "noopener noreferrer"; }   // same tab: wallet WebViews often block new tabs and pop-ups
    return a;
  }

  // ---------- wallet ----------
  function onAccounts(list) {
    var a = Array.isArray(list) && isAddr(list[0]) ? list[0] : null;
    if (!a) { forget("Your wallet disconnected this page. Reads go to the chain's RPC."); return; }
    state.account = a; syncWallet();
  }
  function onChain(hex) { state.chainHex = typeof hex === "string" ? hex.toLowerCase() : String(hex); syncWallet(); }
  function attach(raw) {
    if (!raw || typeof raw.on !== "function") return;
    state.listeners = { accountsChanged: onAccounts, chainChanged: onChain };
    try { raw.on("accountsChanged", onAccounts); raw.on("chainChanged", onChain); } catch (_) { state.listeners = null; }
  }
  function detach() {
    var raw = state.raw, l = state.listeners; state.listeners = null;
    if (!raw || !l || typeof raw.removeListener !== "function") return;
    try { raw.removeListener("accountsChanged", l.accountsChanged); raw.removeListener("chainChanged", l.chainChanged); } catch (_) {}
  }
  function forget(note) {
    detach();
    state.entry = state.wallet = state.raw = state.account = state.chainHex = null;
    syncWallet(); wmsg(note || "");
  }
  function syncWallet() {
    var c = $("et-connected"), row = $("et-switch-row"), sw = $("et-switch"), ch = chosen();
    $("et-connect").hidden = !!state.account;
    if (!state.account) { c.hidden = true; row.hidden = true; return; }
    var on = D.chainByHex(state.chainHex);
    c.hidden = false;
    c.textContent = "Connected: " + (state.entry ? state.entry.name + ", " : "") + short(state.account) + " on " + (on ? on.name : "chain " + parseInt(state.chainHex, 16));
    row.hidden = false;
    var same = on && on.key === ch.key;
    sw.hidden = !!same;
    sw.textContent = "Switch wallet to " + ch.name;
  }
  function connectTo(entry) {
    state.entry = entry; state.raw = entry.provider; state.wallet = D.readOnlyProvider(entry.provider);
    $("et-pick").hidden = true;
    wmsg("Check " + entry.name + " for a connection request\u2026");
    return state.wallet.request({ method: "eth_requestAccounts", params: [] }).then(function (accts) {
      if (!Array.isArray(accts) || !isAddr(accts[0])) throw new Error("The wallet did not share an address.");
      state.account = accts[0];
      return state.wallet.request({ method: "eth_chainId", params: [] });
    }).then(function (hex) {
      state.chainHex = String(hex).toLowerCase(); attach(state.raw); syncWallet();
      var on = D.chainByHex(state.chainHex);
      wmsg(on && on.key === chosen().key ? "Reads now go through your wallet." : "Your wallet is on another chain, so reads go to the chain's RPC until you switch.", "ok");
    }, function (e) {
      var declined = e && (e.code === 4001 || /reject|denied|cancel/i.test(String(e.message || "")));
      forget(declined ? "The request was declined in " + entry.name + ". The check still works without a wallet." : "Not connected: " + String((e && e.message) || "the wallet did not answer").slice(0, 120));
    });
  }
  function showPicker(list) {
    var ul = $("et-pick"); ul.textContent = ""; ul.hidden = false;
    list.forEach(function (w) {
      var li = el("li"), b = el("button", "et-pick-btn"); b.type = "button";
      if (w.icon) { var img = el("img"); img.src = w.icon; img.alt = ""; img.width = 28; img.height = 28; b.appendChild(img); }
      else b.appendChild(el("span", "et-pick-ph", w.name.slice(0, 1)));
      b.appendChild(el("span", null, w.name));
      b.addEventListener("click", function () { connectTo(w); });
      li.appendChild(b); ul.appendChild(li);
    });
    wmsg("Several wallets are installed. Pick one.");
  }
  function findWallets() {
    return D.discoverEvm(window, 400).then(function (list) {
      if (list.length) return list;
      // In-app browsers can inject after load: wait for ethereum#initialized or a short poll, then look again.
      return D.waitFor(window, function () { return window.ethereum; }, { timeoutMs: 2500 }).then(function () { return D.discoverEvm(window, 300); });
    });
  }
  $("et-connect").addEventListener("click", function () {
    wmsg("Looking for a wallet\u2026");
    findWallets().then(function (list) {
      state.wallets = list;
      if (!list.length) { wmsg("No EVM wallet found in this browser. The check still works: reads go to the chain's RPC.", "err"); return; }
      if (list.length === 1) connectTo(list[0]); else showPicker(list);
    });
  });
  $("et-forget").addEventListener("click", function () { forget("This page no longer uses your wallet. To disconnect fully, remove the site in your wallet's settings."); });
  $("et-switch").addEventListener("click", function () {
    if (!state.wallet) return;
    var ch = chosen();
    wmsg("Check your wallet to switch to " + ch.name + "\u2026");
    D.switchChain(state.wallet, ch.key).then(function (hex) {
      onChain(hex);
      var on = D.chainByHex(state.chainHex);
      wmsg(on && on.key === ch.key ? "Your wallet is on " + ch.name + ". Reads now go through your wallet." : "Your wallet did not switch. Reads go to the chain's RPC.", on && on.key === ch.key ? "ok" : "err");
    }, function (e) {
      wmsg(D.errCode(e) === 4001 ? "You declined the switch in your wallet. Reads go to the chain's RPC." : "The switch didn't go through (" + String((e && e.message) || "no answer").slice(0, 100) + "). Reads go to the chain's RPC.", "err");
    });
  });
  $("et-chain").addEventListener("change", function () { syncWallet(); });

  // ---------- run ----------
  function source(ch) {
    var on = state.wallet && D.chainByHex(state.chainHex);
    if (on && on.key === ch.key) return { call: E.walletCaller(state.wallet), label: "your wallet (" + (state.entry ? state.entry.name : "wallet") + ")" };
    var custom = ($("et-rpc").value || "").trim();
    var url = custom || ch.rpc;
    return { call: E.httpCaller(url, window.fetch.bind(window)), label: custom ? hostOf(url) + " (your RPC)" : hostOf(url) };
  }
  function run() {
    if (state.busy) return;
    var m = $("et-addr-msg"), addr, win, ch = chosen(), src;
    try { addr = E.normalizeAddress($("et-addr").value); $("et-addr").removeAttribute("aria-invalid"); m.hidden = true; }
    catch (e) { m.hidden = false; m.textContent = e.message; $("et-addr").setAttribute("aria-invalid", "true"); return; }
    try { win = E.parseLogWindow($("et-window").value); } catch (e) { status(e.message, "err"); return; }
    try { src = source(ch); } catch (e) { status(e.message, "err"); return; }
    state.busy = true; $("et-go").disabled = true;
    $("et-results").hidden = true;
    status("Reading " + short(addr) + " on " + ch.name + " through " + src.label + "\u2026");
    E.inspect(src.call, addr, { chain: ch, logWindow: win }).then(function (r) {
      status(""); render(r, ch, src.label);
      $("et-results").hidden = false;
      $("et-results-h").scrollIntoView({ block: "start" });
    }, function (e) {
      status("The check didn't finish: " + String((e && e.message) || "no answer").slice(0, 140), "err");
    }).then(function () { state.busy = false; $("et-go").disabled = false; });
  }
  $("et-form").addEventListener("submit", function (e) { e.preventDefault(); run(); });
  $("et-addr").addEventListener("input", function () { $("et-addr-msg").hidden = true; $("et-addr").removeAttribute("aria-invalid"); });

  // ---------- render ----------
  function dl(rows) {
    var d = el("dl", "et-dl");
    rows.forEach(function (r) { d.appendChild(el("dt", null, r[0])); var dd = el("dd"); if (r[1] && r[1].nodeType) dd.appendChild(r[1]); else dd.textContent = r[1] == null ? "\u2014" : String(r[1]); d.appendChild(dd); });
    return d;
  }
  function block(title, kids) { var s = el("section", "et-block"); s.appendChild(el("h3", null, title)); kids.forEach(function (k) { if (k) s.appendChild(k); }); return s; }
  function render(r, ch, srcLabel) {
    var root = $("et-report"); root.textContent = "";
    var t = E.displayText;
    root.appendChild(dl([["Address", explorerLink(ch, r.address)], ["Chain", ch.name + " (" + ch.id + ")"],
      ["Reported chain id", r.chain.reported_chain_id], ["Read through", srcLabel], ["Read at", new Date().toISOString().replace(/\.\d+Z$/, "Z")]]));
    r.warnings.forEach(function (w) { root.appendChild(el("p", "et-warn", w)); });
    root.appendChild(block("Bytecode", [dl([["Present", r.bytecode.present == null ? "could not be read" : (r.bytecode.present ? "yes" : "no")],
      ["Size", r.bytecode.size_bytes == null ? null : r.bytecode.size_bytes + " bytes"]])]));
    var e = r.erc20, supply = e.total_supply == null ? null : (e.decimals == null ? e.total_supply + " (raw)" : E.formatUnits(e.total_supply, e.decimals) + " (raw " + e.total_supply + ")");
    root.appendChild(block("ERC-20 fields", [dl([["name()", e.name == null ? null : t(e.name)], ["symbol()", e.symbol == null ? null : t(e.symbol, 40)],
      ["decimals()", e.decimals], ["totalSupply()", supply]])]));
    var o = r.owner;
    root.appendChild(block("Owner and pause", [dl([["owner()", o.answered ? (o.is_zero_address ? "the zero address (" + o.address + ")" : explorerLink(ch, o.address)) : "did not answer"],
      ["paused()", r.paused.answered ? (r.paused.value ? "true" : "false") : "did not answer"],
      ["pausedFeatures() (B20)", r.b20.paused_features == null ? "did not answer" : (r.b20.paused_features.length ? r.b20.paused_features.join(", ") : "none")],
      ["multiplier() (B20, WAD)", r.b20.multiplier_wad == null ? "did not answer" : r.b20.multiplier_wad]])]));
    root.appendChild(block("EIP-1967 proxy slots", [dl([["Implementation", r.eip1967.implementation ? explorerLink(ch, r.eip1967.implementation) : "empty"],
      ["Admin", r.eip1967.admin ? explorerLink(ch, r.eip1967.admin) : "empty"]])]));
    if (r.selectors.length) {
      var tbl = el("table", "et-table"), th = el("thead"), hr = el("tr");
      ["Group", "Signature", "Selector", "In bytecode", "Found in"].forEach(function (h) { hr.appendChild(el("th", null, h)); });
      th.appendChild(hr); tbl.appendChild(th);
      var tb = el("tbody");
      r.selectors.forEach(function (s) {
        var tr = el("tr", s.present_in_bytecode ? "is-hit" : null);
        [["Group", s.group], ["Signature", s.signature], ["Selector", s.selector], ["In bytecode", s.present_in_bytecode ? "yes" : "no"], ["Found in", s.found_in.length ? s.found_in.join(", ") : "\u2014"]]
          .forEach(function (c) { var td = el("td", null, c[1]); td.setAttribute("data-label", c[0]); tr.appendChild(td); });
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      var wrap = el("div", "et-table-wrap"); wrap.appendChild(tbl);
      root.appendChild(block("Function selectors", [el("p", "fine", "Selector present in bytecode, not proof the function is callable today."), wrap]));
    }
    var s = r.transfer_log_sample;
    root.appendChild(block("Transfer log sample", s ? [el("p", "fine", s.label), dl([["Blocks", s.from_block + " to " + s.to_block + " (" + s.window_blocks_used + ")"],
      ["Transfer logs", s.log_count], ["Distinct senders", s.unique_from], ["Distinct receivers", s.unique_to]])] : [el("p", null, "Not read. See Not checked.")]));
    if (r.not_checked.length) {
      var ul = el("ul", "et-nc");
      r.not_checked.forEach(function (n) { var li = el("li"); li.appendChild(el("strong", null, n.item + ": ")); li.appendChild(document.createTextNode(n.reason)); ul.appendChild(li); });
      root.appendChild(block("Not checked", [ul]));
    }
    root.appendChild(el("p", "fine", E.DISCLAIMER));
  }

  // ---------- arrival ----------
  // ?chain=<preset>&address=0x... fills the form (a wallet app's deep link can carry them) and runs the check.
  var q = new URLSearchParams(location.search);
  var qc = q.get("chain"), qa = q.get("address");
  if (qc && Object.prototype.hasOwnProperty.call(D.CHAINS, qc)) $("et-chain").value = qc;
  if (qa && /^0x[0-9a-fA-F]{40}$/.test(qa)) { $("et-addr").value = qa; setTimeout(run, 0); }
  // Name the connect button after the wallet when exactly one is present (no prompt is shown for this).
  D.discoverEvm(window, 500).then(function (list) {
    if (list.length === 1 && !state.account) $("et-connect").textContent = "Connect " + list[0].name;
  });
  syncWallet();
})();
