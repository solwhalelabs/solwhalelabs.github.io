/*! SolWhale Dust Sweeper page v1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 * Flow: scan -> choose -> review the fee line -> simulate every transaction -> sign one at a time in the
 * visitor's own wallet -> confirm. All rules live in dust-core.js; chain reads in dust-rpc.js.
 */
(function () {
  "use strict";
  var C = window.SWLDustCore, R = window.SWLDustRpc, W = window.SWLDustWallet;
  if (!C || !R || !W) return;
  var $ = function (id) { return document.getElementById(id); };
  var cluster = R.clusterFromSearch(location.search);
  var state = { scan: null, owner: null, mode: null, sel: {}, burnOk: false, burnKey: "", burnAckKey: null, built: null, busy: false, salesSnap: null };

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function short(a) { return a ? a.slice(0, 4) + "\u2026" + a.slice(-4) : ""; }
  function sol(l) { return C.fmtSol(l, 9) + " SOL"; }
  function status(t, kind) { var s = $("ds-status"); s.textContent = t || ""; s.className = "ds-status" + (kind ? " " + kind : ""); }
  function show(id, on) { $(id).hidden = !on; }
  function endpoint() { return R.endpointFor(cluster, ($("ds-rpc").value || "").trim() || null, location.hostname); }
  function rpc() { return R.makeRpc(endpoint()); }
  function explorer(sig) {
    var q = cluster === "devnet" ? "?cluster=devnet" : "";
    return cluster === "localnet" ? null : "https://solscan.io/tx/" + sig + q;
  }

  if (cluster !== "mainnet") {
    var b = $("ds-cluster"); b.hidden = false;
    b.textContent = cluster === "devnet" ? "Devnet mode: reads and transactions use Solana devnet (api.devnet.solana.com). Devnet SOL has no value."
      : "Local test mode: reads and transactions use a local test validator.";
    $("ds-proxy").hidden = true; $("ds-scan-how").hidden = true;
    // r5: the trailing "where lookups go" line was removed from the page (the list above and /privacy/#lookups cover it).
  }

  // ---- scan ----
  function runScan(owner, mode) {
    if (state.busy) return;
    state.busy = true; state.owner = owner; state.mode = mode; state.built = null;
    ["ds-results", "ds-summary", "ds-sim", "ds-done"].forEach(function (id) { show(id, false); });
    var ep; try { ep = endpoint(); } catch (e) { state.busy = false; status(e.message, "err"); return; }
    state.ep = ep;
    $("ds-proxy").hidden = !ep.scanProxy;
    status("Reading token accounts for " + short(owner) + "\u2026");
    R.scan(R.makeRpc(ep), owner, { onStep: function (s) {
      if (s === "partial") status("Checking common tokens and recent activity for " + short(owner) + "\u2026");
      if (s === "mints") status("Reading token names\u2026");
    } }).then(function (res) {
      state.scan = res; state.sel = C.defaultSelection(res.items); state.burnOk = false; state.burnKey = ""; state.burnAckKey = null; $("ds-burn-ok").checked = false;
      status(res.items.length ? "" : "No token accounts found for " + short(owner) + ".");
      render();
      $("ds-results-h").scrollIntoView({ block: "start" });
    }, function (e) {
      status((e && e.name === "DustError" && /RPC URL/.test(e.message)) ? e.message
        : "The scan didn't finish, so nothing is shown. Try again in a minute." + (state.ep && state.ep.custom ? " If you entered your own address under Advanced, check it." : ""), "err");
    }).then(function () { state.busy = false; });
  }

  // What this scan covered, in plain words (no provider or "RPC" in the main UI): never "full" unless the full
  // token-account list was read. The technical detail lives in the page's closed "Technical details".
  var QUICK_NOTE = "We checked the most common tokens. Some older accounts may not show yet. Scan again in a minute for the full list.";
  function coverageText(res) {
    if (res.full) return res.method === "full-proxy" || !(state.ep && state.ep.custom)
      ? "Full scan of every token account in this wallet."
      : "Full scan of every token account in this wallet, through the address you entered under Advanced.";
    if (res.fallback) return "Quick scan. " + QUICK_NOTE;
    return "Quick scan. The address you entered under Advanced doesn't list token accounts, so we checked the most common tokens and recent activity. Some accounts may not show.";
  }

  var GROUPS = [
    ["empty", "Empty accounts", "No tokens left. The SOL locked in each one goes back to your wallet, less our 5%."],
    ["wsol", "Wrapped SOL", "Unwraps the whole balance back to plain SOL in your wallet. Our 5% applies only to the account's own rent, never to your wrapped balance."],
    ["dust", "Small leftover balances", "Worth $1 or less. Tick each one you want to burn and close. Our 5% applies to the rent returned."],
    ["balance", "Other balances", "Tokens worth more than $1, and well-known tokens we have no price for, are protected and can't be burned here. For the other tokens below we can't find a price, so they might be worth something. Only tick the ones you're sure you don't want."],
    ["nft", "NFTs", "Shown for completeness. This tool never burns NFTs."],
    ["blocked", "Can't be closed here", "Each row says why."]
  ];
  function render() {
    var res = state.scan; if (!res) return;
    show("ds-results", true);
    var t = res.totals, fig = $("ds-figure"); fig.textContent = "";
    var fee0 = C.feeOnRent(t.emptyRent), net0 = t.emptyRent - fee0;
    fig.appendChild(el("span", "ds-figure-k", "You receive"));
    fig.appendChild(el("strong", "ds-figure-v", sol(net0)));
    var sub = "from " + t.emptyCount + " empty account" + (t.emptyCount === 1 ? "" : "s");
    if (t.dustCount) sub += " \u00b7 plus " + sol(t.dustRent - C.feeOnRent(t.dustRent)) + " from " + t.dustCount + " small balance" + (t.dustCount === 1 ? "" : "s");
    if (res.solUsd && net0 > 0n) sub += " \u00b7 about $" + (Number(C.lamportsToSol(net0)) * res.solUsd).toFixed(2);
    fig.appendChild(el("span", "ds-figure-s", sub));
    if (t.emptyCount > 0) fig.appendChild(el("span", "fine ds-fee-note", "A 5% service fee is taken from recovered SOL; shown before you sign."));
    var cov = $("ds-coverage");
    cov.hidden = false; cov.className = "fine ds-coverage" + (res.full ? " ds-cov-full" : " ds-cov-quick");
    cov.textContent = coverageText(res);
    var host = $("ds-groups"); host.textContent = "";
    GROUPS.forEach(function (g) {
      var rows = res.items.filter(function (it) { return it.group === g[0]; });
      if (!rows.length) return;
      var fs = el("fieldset", "ds-group ds-group-" + g[0]);
      var lg = el("legend", null, g[1] + " (" + rows.length + ")"); fs.appendChild(lg);
      fs.appendChild(el("p", "ds-group-note", g[2]));
      // "Tick all" only where nothing is burned: every burn is a tick on its own row.
      if (g[0] !== "dust" && g[0] !== "balance" && rows.some(function (r) { return r.closable; })) {
        var all = el("button", "linkish ds-all", "Tick all"); all.type = "button";
        all.addEventListener("click", function () {
          var on = !rows.filter(function (r) { return r.closable; }).every(function (r) { return state.sel[r.pubkey]; });
          rows.forEach(function (r) { if (r.closable) { if (on) state.sel[r.pubkey] = true; else delete state.sel[r.pubkey]; } });
          render();
        });
        fs.appendChild(all);
      }
      var ul = el("ul", "ds-rows");
      rows.forEach(function (it) { ul.appendChild(row(it)); });
      fs.appendChild(ul); host.appendChild(fs);
    });
    renderSummary();
  }
  function row(it) {
    var li = el("li", "ds-row" + (it.closable ? "" : " ds-row-off"));
    var id = "ds-r-" + it.pubkey;
    var cb = el("input"); cb.type = "checkbox"; cb.id = id; cb.disabled = !it.closable; cb.checked = !!state.sel[it.pubkey];
    cb.addEventListener("change", function () { if (cb.checked) state.sel[it.pubkey] = true; else delete state.sel[it.pubkey]; render(); });
    var lab = el("label", "ds-row-main"); lab.htmlFor = id;
    var name = C.displaySymbol(it) || it.name || short(it.mint);   // a lookalike symbol says "(not the real X)"
    var top = el("span", "ds-row-top");
    top.appendChild(el("span", "ds-row-name", name));
    if (it.name && it.symbol && it.name !== it.symbol) top.appendChild(el("span", "ds-row-sub", it.name));
    if (it.program === C.PROGRAMS.TOKEN_2022) top.appendChild(el("span", "ds-tag", "Token-2022"));
    lab.appendChild(top);
    var meta = el("span", "ds-row-meta");
    var amt = it.amountRaw === 0n ? "Empty" : it.ui + (it.symbol ? " " + it.symbol : "");
    var val = it.amountRaw === 0n ? "" : it.usd === null ? " \u00b7 value unknown" : " \u00b7 " + (it.usdIsCap ? "up to $" : "$") + (it.usd < 0.01 ? "<0.01" : it.usd.toFixed(2));
    // A refused row closes nothing, so it shows no "returns" figure.
    meta.textContent = amt + val + (it.closable ? " \u00b7 returns " + sol(it.lamports) + (it.needsBurn ? " after burn" : "") : "");
    lab.appendChild(meta);
    if (it.disabledReason) lab.appendChild(el("span", "ds-row-why", it.disabledReason));
    var link = el("span", "ds-row-addr", "Account " + short(it.pubkey) + " \u00b7 mint " + short(it.mint));
    lab.appendChild(link);
    li.appendChild(cb); li.appendChild(lab);
    return li;
  }
  function selected() { return state.scan ? state.scan.items.filter(function (it) { return it.closable && state.sel[it.pubkey]; }) : []; }

  // The burn confirmation holds only for the exact set of burns it was ticked for. Any change (a row ticked or
  // unticked, Tick all, a rescan) clears it, and the warning lists every burn by symbol, short mint and amount.
  function burnConfirmed() { var k = C.burnSetKey(selected()); return !k || ($("ds-burn-ok").checked && state.burnAckKey === k); }
  function renderBurnWarn(items) {
    var key = C.burnSetKey(items), list = C.burnList(items);
    if (key !== state.burnKey) { state.burnKey = key; state.burnOk = false; state.burnAckKey = null; $("ds-burn-ok").checked = false; }
    $("ds-burn-warn").hidden = !list.length;
    $("ds-burn-h").textContent = list.length === 1 ? "This token will be burned:" : "These " + list.length + " tokens will be burned:";
    var ul = $("ds-burn-list"); ul.textContent = "";
    list.forEach(function (b) {
      var li = el("li", "ds-burn-item");
      li.appendChild(el("strong", "ds-burn-sym", b.symbol));
      li.appendChild(el("span", "ds-burn-amt", b.amount));
      li.appendChild(el("span", "ds-burn-mint", "mint " + b.mint));
      ul.appendChild(li);
    });
  }
  function renderSummary() {
    var items = selected(), burns = items.filter(function (x) { return x.needsBurn; });
    renderBurnWarn(items);
    show("ds-summary", true); show("ds-sim", false); state.built = null;
    var box = $("ds-sum"); box.textContent = "";
    if (!items.length) {
      box.appendChild(el("p", null, "Tick at least one account above to see what you get back."));
      $("ds-check").disabled = true; return;
    }
    var groups = C.pack(items, state.owner);
    var f = C.feeFor([], null), net = 0n, fee = 0n, gross = 0n, skipped = false;
    groups.forEach(function (g) { var x = C.feeFor(g, state.scan.salesLamports, state.scan.rentFloor); net += x.net; fee += x.fee; gross += x.gross; if (x.skipped) skipped = true; });
    var line = el("p", "ds-sum-line");
    line.appendChild(document.createTextNode("You receive "));
    line.appendChild(el("strong", null, sol(net)));
    line.appendChild(document.createTextNode("."));
    box.appendChild(line);
    if (fee > 0n) box.appendChild(el("p", "fine ds-fee-note", "A 5% service fee (" + sol(fee) + ") is taken from recovered SOL; shown before you sign."));
    var dl = el("dl", "ds-dl");
    function pair(k, v) { dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", null, v)); }
    pair("Accounts to close", String(items.length) + (burns.length ? " (" + burns.length + " with a burn first)" : ""));
    pair("SOL recovered", sol(gross));
    pair("Our 5%", fee > 0n ? sol(fee) + ", sent to SolWhale Labs in the same transaction" : skipped ? "waived" : "none");
    pair("You receive", sol(net) + (fee > 0n ? " (95%)" : ""));
    pair("Transactions", String(groups.length) + " \u00b7 network fee about " + sol(BigInt(groups.length) * 5000n) + (groups.length > 1 ? ". Each one carries the 5% for its own accounts." : ""));
    pair("SOL goes to", state.mode === "wallet" ? "your connected wallet " + short(state.owner) : "the wallet that owns them, " + short(state.owner));
    box.appendChild(dl);
    if (fee > 0n) box.appendChild(el("p", "fine ds-fee-note", "Our 5% is part of the same transaction as the closes. If a close doesn't go through, the whole transaction fails and nothing is paid."));
    if (skipped) box.appendChild(el("p", "fine ds-waived", groups.length === 1 ? "Our 5% is waived on this transaction." : "Our 5% is waived on these transactions."));
    var btn = $("ds-check");
    if (state.mode !== "wallet") {
      btn.textContent = "Connect this wallet to close"; btn.disabled = false;
    } else {
      btn.textContent = "Check transactions";
      btn.disabled = !burnConfirmed();
      if (btn.disabled) box.appendChild(el("p", "ds-inline-err", "Confirm the burn warning above to continue."));
    }
  }

  // ---- build + simulate ----
  function buildAll(r) {
    var items = selected(), owner = state.owner, sales = state.salesSnap;
    return r.call("getLatestBlockhash", [{ commitment: "confirmed" }]).then(function (bh) {
      return C.pack(items, owner).map(function (g) { return C.buildTx(g, owner, bh.value.blockhash, sales, state.scan.rentFloor, state.scan.solUsd); });
    });
  }
  function checkAll() {
    if (state.mode !== "wallet") { connectAndScan(); return; }
    if (state.busy) return;
    var addr = W.address();
    if (!addr || addr !== state.owner) { status("The connected wallet changed. Scan again.", "err"); return; }
    if (!burnConfirmed()) return;
    state.busy = true; $("ds-check").disabled = true;
    var r = rpc();
    status("Test-running transactions\u2026");
    r.call("getBalance", [C.SALES_SOL, { commitment: "confirmed" }]).then(function (b) { state.salesSnap = BigInt(b.value); }, function () { state.salesSnap = state.scan.salesLamports; })
      .then(function () { return buildAll(r); })
      .then(function (txs) {
        state.built = txs;
        return txs.reduce(function (p, tx) { return p.then(function () { return R.simulate(r, tx.message, state.owner).then(function (s) { tx.sim = s; }); }); }, Promise.resolve());
      })
      .then(function () { renderSim(); status(""); }, function (e) { status("Could not build or test-run: " + (e && e.message ? e.message : e), "err"); })
      .then(function () { state.busy = false; $("ds-check").disabled = false; });
  }
  function renderSim() {
    var list = $("ds-simlist"); list.textContent = "";
    var ok = true;
    state.built.forEach(function (tx, i) {
      var li = el("li", "ds-tx " + (tx.sim.err ? "bad" : "good"));
      var burns = tx.items.filter(function (x) { return x.needsBurn; }).length;
      li.appendChild(el("strong", null, "Transaction " + (i + 1) + " of " + state.built.length + ": closes " + tx.items.length + " account" + (tx.items.length === 1 ? "" : "s") + (burns ? " (" + burns + " burned first)" : "")));
      li.appendChild(el("span", null, "You receive " + sol(tx.fee.net) + " (SOL recovered " + sol(tx.fee.gross) + (tx.fee.fee > 0n ? ", our 5% " + sol(tx.fee.fee) : ", our 5%: " + (tx.fee.skipped ? "waived" : "none")) + ")."));
      if (tx.sim.err) {
        ok = false;
        li.appendChild(el("span", "ds-inline-err", "Test-run failed: " + JSON.stringify(tx.sim.err)));
        var logs = el("pre", "ds-logs", tx.sim.logs.slice(-6).join("\n")); li.appendChild(logs);
      } else {
        li.appendChild(el("span", "ds-ok", "Test-run OK" + (tx.sim.ownerDelta !== null ? ": your wallet " + (tx.sim.ownerDelta >= 0n ? "+" : "") + sol(tx.sim.ownerDelta) + " after the network fee" : "") +
          (tx.sim.unitsConsumed ? " \u00b7 " + tx.sim.unitsConsumed + " compute units" : "") + "."));
      }
      list.appendChild(li);
    });
    show("ds-sim", true);
    $("ds-sign").disabled = !ok;
    $("ds-sign").textContent = ok ? (state.built.length > 1 ? "Sign and close (" + state.built.length + " transactions)" : "Sign and close") : "Fix the failed transaction first";
    $("ds-sim-h").scrollIntoView({ block: "start" });
  }

  // ---- sign one at a time ----
  function signAll() {
    if (state.busy || !state.built) return;
    if (!burnConfirmed()) { status("Confirm the burn warning above to continue.", "err"); return; }
    var r = rpc(), ep = r.endpoint, owner = state.owner, results = [];
    if (W.address() !== owner) { status("The connected wallet changed. Scan again.", "err"); return; }
    state.busy = true; $("ds-sign").disabled = true;
    var groups = state.built.map(function (t) { return t.items; });
    var chain = groups.reduce(function (p, g, i) {
      return p.then(function () {
        status("Transaction " + (i + 1) + " of " + groups.length + ": approve it in your wallet\u2026");
        return r.call("getLatestBlockhash", [{ commitment: "confirmed" }]).then(function (bh) {
          var tx = C.buildTx(g, owner, bh.value.blockhash, state.salesSnap, state.scan.rentFloor, state.scan.solUsd);
          // Must be the simulated transaction (only the blockhash differs), and must pass a fresh simulation now.
          return R.recheck(r, state.built[i].message, tx.message, owner).then(function () {
            var check = function (m) { C.verifyMessage(m, { owner: owner, items: g, fee: tx.fee.fee, allowComputeBudget: true }); };
            return W.signAndSend(tx.message, ep.chain, r, check).then(function (sig) {
              status("Transaction " + (i + 1) + " sent. Waiting for confirmation\u2026");
              return R.confirm(r, sig).then(function () { results.push({ sig: sig, tx: tx, ok: true }); });
            });
          });
        });
      });
    }, Promise.resolve());
    chain.then(function () { status(""); renderDone(results, null); }, function (e) { renderDone(results, e); })
      .then(function () { state.busy = false; });
  }
  function renderDone(results, err) {
    show("ds-done", true);
    var got = 0n, fee = 0n, skipped = false; results.forEach(function (x) { got += x.tx.fee.net; fee += x.tx.fee.fee; if (x.tx.fee.skipped) skipped = true; });
    var fig = $("ds-done-figure"); fig.textContent = "";
    fig.appendChild(el("span", "ds-figure-k", results.length ? "Back in your wallet" : "Nothing was closed"));
    fig.appendChild(el("strong", "ds-figure-v", sol(got)));
    fig.appendChild(el("span", "ds-figure-s", results.length + " transaction" + (results.length === 1 ? "" : "s") + " confirmed \u00b7 " + (fee > 0n ? "our 5% " + sol(fee) : skipped ? "our 5%: waived" : "our 5%: none")));
    var list = $("ds-donelist"); list.textContent = "";
    results.forEach(function (x, i) {
      var li = el("li", "ds-tx good");
      li.appendChild(el("strong", null, "Transaction " + (i + 1) + ": " + x.tx.items.length + " account" + (x.tx.items.length === 1 ? "" : "s") + " closed"));
      var u = explorer(x.sig);
      if (u) { var a = el("a", null, "View " + short(x.sig)); a.href = u; a.rel = "noopener noreferrer"; li.appendChild(a); }
      else li.appendChild(el("span", "ds-row-addr", x.sig));
      list.appendChild(li);
    });
    if (err) {
      var li2 = el("li", "ds-tx bad");
      li2.appendChild(el("strong", null, results.length ? "Stopped after " + results.length + " transaction" + (results.length === 1 ? "" : "s") : "Not sent"));
      li2.appendChild(el("span", null, (err && err.message ? err.message : "The wallet declined.") + " Accounts in unsent transactions stay open; scan again to pick them up."));
      list.appendChild(li2);
    }
    show("ds-sim", false); show("ds-summary", false);
    $("ds-done-h").scrollIntoView({ block: "start" });
  }

  // ---- inputs ----
  function connectAndScan() {
    W.connect().then(function (addr) { if (addr) runScan(addr, "wallet"); }, function (e) {
      if (W.address()) return;                             // already connected; nothing to report
      if (!W.anyInstalled()) status("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or check any address below.", "err");
      else if (e && e.name === "DustError") status(e.message, "err");
      else status("Your wallet didn't connect, so nothing was scanned. Try again, or check any address below.", "err");
    });
  }
  function preview() {
    var r = C.readAddressInput($("ds-addr").value), m = $("ds-addr-msg");
    $("ds-addr").value = r.value;
    if (!r.ok) {
      m.hidden = false;
      m.textContent = r.error === "empty" ? "Paste a Solana wallet address first." : "That doesn't look like a Solana wallet address. Check it and try again.";
      return;
    }
    m.hidden = true;
    var connected = W.address();
    runScan(r.value, connected && connected === r.value ? "wallet" : "preview");
  }
  // r5: one "Scan my wallet" button (hero); it connects, scans and brings the scan box into view.
  $("ds-hero-go").addEventListener("click", function () {
    connectAndScan();
    var box = $("ds-start");
    if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("ds-preview").addEventListener("click", preview);
  $("ds-addr").addEventListener("keydown", function (e) { if (e.key === "Enter") preview(); });
  $("ds-addr").addEventListener("input", function () { $("ds-addr-msg").hidden = true; });
  $("ds-burn-ok").addEventListener("change", function () {
    var on = $("ds-burn-ok").checked; state.burnOk = on; state.burnAckKey = on ? C.burnSetKey(selected()) : null; renderSummary();
  });
  $("ds-check").addEventListener("click", checkAll);
  $("ds-sign").addEventListener("click", signAll);
  $("ds-again").addEventListener("click", function () { if (state.owner) runScan(state.owner, state.mode); });

  function syncWallet(addr) {
    var c = $("ds-connected");
    if (addr) { c.hidden = false; c.textContent = "Connected: " + short(addr); }
    else { c.hidden = true; }
    if (state.mode === "wallet" && addr !== state.owner) {
      state.mode = "preview"; if (state.scan) renderSummary();
    }
  }
  W.onChange(function (addr) { syncWallet(addr); });
  // Arriving from the home page with a connected wallet: scan straight away.
  setTimeout(function () {
    var a = W.address(); syncWallet(a);
    if (a && /(^|[?&#])scan(=|&|$)/.test(location.search + "&" + location.hash.slice(1))) runScan(a, "wallet");
  }, 400);
  if (/^#preview$/.test(location.hash)) setTimeout(function () { $("ds-addr").focus(); }, 0);
  // #addr=... previews that address on load (the home hero's "See every account" link uses it). The address
  // travels only in the fragment (never sent to a server) and is cleared from the URL and history right after reading.
  var qa = /^#addr=([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(location.hash);
  if (qa) {
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
    $("ds-addr").value = qa[1]; preview();
  }
})();
