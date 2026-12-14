/*! SolWhale Dust Sweeper page v1.0.0 (MIT, SolWhale Labs). Uses no third-party libraries.
 * Flow: scan -> choose -> review the fee line -> simulate every transaction -> sign one at a time in the
 * visitor's own wallet -> confirm. All rules live in dust-core.js; chain reads in dust-rpc.js.
 */
(function () {
  "use strict";
  var C = window.SWLDustCore, R = window.SWLDustRpc, W = window.SWLDustWallet;
  if (!C || !R || !W) return;
  var $ = function (id) { return document.getElementById(id); };
  var cluster = R.clusterFromSearch(location.search);
  var state = { scan: null, owner: null, mode: null, shared: false, sel: {}, built: null, busy: false, salesSnap: null };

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
  // shared: opened from a read-only share link. A shared view never builds, test-runs or signs anything.
  function runScan(owner, mode, shared) {
    if (state.busy) return;
    state.busy = true; state.owner = owner; state.mode = mode; state.shared = !!shared; state.built = null;
    ["ds-results", "ds-summary", "ds-sim", "ds-done"].forEach(function (id) { show(id, false); });
    var ep; try { ep = endpoint(); } catch (e) { state.busy = false; status(e.message, "err"); return; }
    state.ep = ep;
    $("ds-proxy").hidden = !ep.scanProxy;
    status("Reading token accounts for " + short(owner) + "\u2026");
    R.scan(R.makeRpc(ep), owner, { onStep: function (s) {
      if (s === "partial") status("Checking common tokens and recent activity for " + short(owner) + "\u2026");
      if (s === "mints") status("Reading token names\u2026");
    } }).then(function (res) {
      state.scan = res; state.sel = C.defaultSelection(res.items);
      status(res.items.length ? "" : "No token accounts found for " + short(owner) + ".");
      render();
      $("ds-results-h").scrollIntoView({ block: "start" }); $("ds-results-h").focus({ preventScroll: true });
    }, function (e) {
      status((e && e.name === "DustError" && /RPC URL/.test(e.message)) ? e.message
        : "The scan didn't finish, so nothing is shown. Try again in a minute." + (state.ep && state.ep.custom ? " If you entered your own address under Advanced, check it." : ""), "err");
    }).then(function () { state.busy = false; });
  }

  // What this scan covered, in plain words (no provider or "RPC" in the main UI): never "full" unless the full
  // token-account list was read. The technical detail lives in the page's closed "Technical details".
  var QUICK_NOTE = "Quick scan: we checked the most common tokens. Accounts for other tokens may not be listed.";
  function coverageText(res) {
    if (res.full) return res.method === "full-proxy" || !(state.ep && state.ep.custom)
      ? "Full scan of every token account in this wallet."
      : "Full scan of every token account in this wallet, through the address you entered under Advanced.";
    if (res.fallback) return QUICK_NOTE;
    return "Quick scan. The address you entered under Advanced doesn't list token accounts, so we checked the most common tokens and recent activity. Some accounts may not show.";
  }

  var GROUPS = [
    ["empty", "Empty accounts", "No tokens left. The SOL locked in each one goes back to the wallet that owns it, less our 5%."],
    ["wsol", "Wrapped SOL", "Accounts that still hold wrapped SOL are listed here. They aren't closed on this page."],
    ["balance", "Accounts that still hold tokens", "These accounts still have a balance, so they can't be closed here. Send or swap the tokens first, or leave them."],
    ["nft", "NFTs", "Shown for completeness. NFTs aren't closed here."],
    ["blocked", "Can't be closed here", "Each row says why."]
  ];
  function render() {
    var res = state.scan; if (!res) return;
    show("ds-results", true);
    var t = res.totals, fig = $("ds-figure"); fig.textContent = "";
    var fee0 = C.feeOnRent(t.emptyRent), net0 = t.emptyRent - fee0;
    var sh = $("ds-shared");
    sh.hidden = !state.shared;
    if (state.shared) sh.textContent = "You're viewing a shared, read-only scan of " + short(state.owner) + ". Nothing can be signed from this link. To close accounts in your own wallet, use Scan my wallet at the top of the page.";
    fig.appendChild(el("span", "ds-figure-k", state.mode === "wallet" ? "You receive" : "The owner would receive"));
    fig.appendChild(el("strong", "ds-figure-v", sol(net0)));
    var sub = "from " + t.emptyCount + " empty account" + (t.emptyCount === 1 ? "" : "s");
    if (res.solUsd && net0 > 0n) sub += " \u00b7 about $" + (Number(C.lamportsToSol(net0)) * res.solUsd).toFixed(2);
    fig.appendChild(el("span", "ds-figure-s", sub));
    if (t.emptyCount > 0) fig.appendChild(el("span", "fine ds-fee-note", "A 5% service fee is taken from recovered SOL, shown before you sign."));
    var cov = $("ds-coverage");
    cov.hidden = false; cov.className = "fine ds-coverage" + (res.full ? " ds-cov-full" : " ds-cov-quick");
    cov.textContent = coverageText(res);
    renderScanSummary(res);
    renderShare();
    var host = $("ds-groups"); host.textContent = "";
    GROUPS.forEach(function (g) {
      var rows = res.items.filter(function (it) { return it.group === g[0]; });
      if (!rows.length) return;
      var fs = el("fieldset", "ds-group ds-group-" + g[0]);
      var lg = el("legend", null, g[1] + " (" + rows.length + ")"); fs.appendChild(lg);
      fs.appendChild(el("p", "ds-group-note", g[2]));
      if (!state.shared && rows.some(function (r) { return r.closable; })) {
        var allOn = rows.filter(function (r) { return r.closable; }).every(function (r) { return state.sel[r.pubkey]; });
        var all = el("button", "linkish ds-all", allOn ? "Untick all" : "Tick all"); all.type = "button";
        all.setAttribute("aria-label", (allOn ? "Untick all " : "Tick all ") + g[1].toLowerCase());
        all.addEventListener("click", function () {
          var on = !allOn;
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
  // ---- scan summary and read-only share link ----
  function renderScanSummary(res) {
    var box = $("ds-scan-summary"), dl = $("ds-scan-summary-dl"); dl.textContent = "";
    var s = C.scanSummary(res.items, state.owner, res.salesLamports, res.rentFloor);
    state.summary = s;
    function pair(k, v) { dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", null, v)); }
    var you = state.mode === "wallet" ? "You would receive" : "The owner would receive";
    pair("Token accounts found", String(s.found));
    pair("Empty and closable", String(s.empty));
    if (s.withTokens) pair("Still hold tokens", String(s.withTokens) + " (not closed here)");
    if (s.wrappedSol) pair("Hold wrapped SOL", String(s.wrappedSol) + " (not closed here)");
    if (s.nfts) pair("NFTs", String(s.nfts) + " (not closed here)");
    if (s.other) pair("Can't be closed here", String(s.other));
    if (s.empty) {
      pair("SOL recovered if all " + s.empty + " are closed", sol(s.gross));
      pair("Our 5%", s.fee > 0n ? sol(s.fee) : s.skipped ? "waived" : "none");
      pair(you, sol(s.net));
      pair("Transactions", String(s.txCount));
    }
    if (s.needHarvest) pair("Extra step", s.needHarvest + " account" + (s.needHarvest === 1 ? "" : "s") + " first send the token issuer's withheld fees to the token's own account");
    $("ds-scan-summary-note").textContent = s.empty ? "This is a scan. Nothing has been closed yet." : "Nothing to close in this scan.";
    box.hidden = false;
  }
  function shareBase() { return location.origin + location.pathname + (cluster !== "mainnet" ? "?cluster=" + cluster : ""); }
  function renderShare() {
    var panel = $("ds-share");
    if (!state.owner) { panel.hidden = true; return; }
    $("ds-share-url").value = C.viewLink(shareBase(), state.owner);
    $("ds-share-msg").textContent = "";
    panel.hidden = false;
  }
  function copyText(text, input, okMsg) {
    var msg = $("ds-share-msg");
    function manual() { if (input) { input.focus(); input.select(); } msg.textContent = "Select and copy it from the box."; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { msg.textContent = okMsg; }, manual);
    else manual();
  }
  $("ds-share-copy").addEventListener("click", function () { copyText($("ds-share-url").value, $("ds-share-url"), "Link copied."); });
  $("ds-summary-copy").addEventListener("click", function () {
    if (!state.summary) return;
    var tmp = $("ds-share-url");   // selectable fallback target
    copyText(C.scanSummaryText(state.summary, short(state.owner)), tmp, "Summary copied.");
  });

  function row(it) {
    var li = el("li", "ds-row" + (it.closable ? "" : " ds-row-off"));
    var id = "ds-r-" + it.pubkey;
    var cb = el("input"); cb.type = "checkbox"; cb.id = id; cb.disabled = !it.closable || state.shared; cb.checked = !state.shared && !!state.sel[it.pubkey];
    cb.addEventListener("change", function () { if (cb.checked) state.sel[it.pubkey] = true; else delete state.sel[it.pubkey]; render(); });
    var lab = el("label", "ds-row-main"); lab.htmlFor = id;
    var name = C.displaySymbol(it) || it.name || short(it.mint);   // a lookalike symbol says "(not the real X)"
    var top = el("span", "ds-row-top");
    top.appendChild(el("span", "ds-row-name", name));
    if (it.name && it.symbol && it.name !== it.symbol) top.appendChild(el("span", "ds-row-sub", it.name));
    if (it.program === C.PROGRAMS.TOKEN_2022) top.appendChild(el("span", "ds-tag", "Token-2022"));
    if (it.needsHarvest) top.appendChild(el("span", "ds-tag", "Withheld fees"));
    lab.appendChild(top);
    var meta = el("span", "ds-row-meta");
    var amt = it.amountRaw === 0n ? "Empty" : it.ui + (it.symbol ? " " + it.symbol : "");
    var val = it.amountRaw === 0n ? "" : it.usd === null ? " \u00b7 value unknown" : " \u00b7 " + (it.usdIsCap ? "up to $" : "$") + (it.usd < 0.01 ? "<0.01" : it.usd.toFixed(2));
    // A refused row closes nothing, so it shows no "returns" figure.
    meta.textContent = amt + val + (it.closable ? " \u00b7 returns " + sol(it.lamports) : "");
    lab.appendChild(meta);
    if (it.disabledReason) lab.appendChild(el("span", "ds-row-why", it.disabledReason));
    if (it.note) lab.appendChild(el("span", "ds-row-note", it.note));
    var link = el("span", "ds-row-addr", "Account " + short(it.pubkey) + " \u00b7 mint " + short(it.mint));
    lab.appendChild(link);
    li.appendChild(cb); li.appendChild(lab);
    return li;
  }
  function selected() { return state.scan ? state.scan.items.filter(function (it) { return it.closable && state.sel[it.pubkey]; }) : []; }

  function renderSummary() {
    if (state.shared) { show("ds-summary", false); show("ds-sim", false); state.built = null; return; }
    var items = selected();
    show("ds-summary", true); show("ds-sim", false); state.built = null;
    var box = $("ds-sum"); box.textContent = "";
    if (!items.length) {
      box.appendChild(el("p", null, "Tick at least one account above to see what you get back."));
      $("ds-check").disabled = true; return;
    }
    var groups = C.pack(items, state.owner);
    var f = C.feeAcross(groups, state.scan.salesLamports, state.scan.rentFloor);
    var net = f.net, fee = f.fee, gross = f.gross, skipped = !!f.skipped;
    box.appendChild(el("p", "ds-sum-line", C.previewSplit(f, groups.length)));
    var dl = el("dl", "ds-dl");
    function pair(k, v) { dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", null, v)); }
    pair("Accounts to close", String(items.length));
    var hv = items.filter(function (it) { return it.needsHarvest; }).length;
    if (hv) pair("Extra step", hv + " account" + (hv === 1 ? "" : "s") + " first send the token issuer's withheld fees to the token's own account (not to you, not to us)");
    pair("SOL recovered", sol(gross));
    pair("Our 5%", fee > 0n ? sol(fee) + ", sent to SolWhale Labs in the same transaction" : skipped ? "waived" : "none");
    pair("You receive", sol(net) + (fee > 0n ? " (at least 95%)" : ""));
    pair("Transactions", String(groups.length) + " \u00b7 network fee about " + sol(BigInt(groups.length) * 5000n) + (groups.length > 1 ? ". Each one carries the 5% for its own accounts." : ""));
    pair("SOL goes to", state.mode === "wallet" ? "your connected wallet " + short(state.owner) : "the wallet that owns them, " + short(state.owner));
    box.appendChild(dl);
    if (fee > 0n) box.appendChild(el("p", "fine ds-fee-note", "Our 5% is part of the same transaction as the closes. If a close doesn't go through, the whole transaction fails and our 5% is not taken; the Solana network fee still applies."));
    if (skipped) box.appendChild(el("p", "fine ds-waived", groups.length === 1 ? "Our 5% is waived on this transaction." : "Our 5% is waived on these transactions."));
    var btn = $("ds-check");
    if (state.mode !== "wallet") {
      btn.textContent = "Connect this wallet to close"; btn.disabled = false;
    } else {
      btn.textContent = "Check transactions";
      btn.disabled = false;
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
    if (state.shared) return;
    if (state.mode !== "wallet") { connectAndScan(); return; }
    if (state.busy) return;
    var addr = W.address();
    if (!addr || addr !== state.owner) { status("The connected wallet changed. Scan again.", "err"); return; }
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
    var splitFee = { feeBase: 0n, fee: 0n, gross: 0n, net: 0n, skipped: null };
    state.built.forEach(function (tx) {
      splitFee.feeBase += tx.fee.feeBase; splitFee.fee += tx.fee.fee; splitFee.gross += tx.fee.gross; splitFee.net += tx.fee.net;
      if (tx.fee.skipped) splitFee.skipped = tx.fee.skipped;
    });
    var split = $("ds-sign-split");
    split.hidden = false;
    split.textContent = C.previewSplit(splitFee, state.built.length);
    state.built.forEach(function (tx, i) {
      var li = el("li", "ds-tx " + (tx.sim.err ? "bad" : "good"));
      li.appendChild(el("strong", null, "Transaction " + (i + 1) + " of " + state.built.length + ": closes " + tx.items.length + " account" + (tx.items.length === 1 ? "" : "s")));
      var hvn = tx.items.filter(function (it) { return it.needsHarvest; }).length;
      if (hvn) li.appendChild(el("span", "fine", "Includes a step that sends the token issuer's withheld fees for " + hvn + " account" + (hvn === 1 ? "" : "s") + " to the token's own account before closing."));
      li.appendChild(el("span", null, "You receive " + sol(tx.fee.net) + " (SOL recovered " + sol(tx.fee.gross) + (tx.fee.fee > 0n ? ", our 5% " + sol(tx.fee.fee) : ", our 5%: " + (tx.fee.skipped ? "waived" : "none")) + ")."));
      if (tx.sim.err) {
        ok = false;
        li.appendChild(el("span", "ds-inline-err", "The test-run failed, so this transaction can't be signed. Nothing was sent. The technical details are below."));
        var logs = el("pre", "ds-logs", ["Error: " + JSON.stringify(tx.sim.err)].concat(tx.sim.logs.slice(-6)).join("\n")); li.appendChild(logs);
      } else {
        li.appendChild(el("span", "ds-ok", "Test-run OK" + (tx.sim.ownerDelta !== null ? ": your wallet " + (tx.sim.ownerDelta >= 0n ? "+" : "") + sol(tx.sim.ownerDelta) + " after the network fee" : "") +
          (tx.sim.unitsConsumed ? " \u00b7 " + tx.sim.unitsConsumed + " compute units" : "") + "."));
      }
      list.appendChild(li);
    });
    show("ds-sim", true);
    $("ds-sign").disabled = !ok;
    $("ds-sign").textContent = ok ? (state.built.length > 1 ? "Sign and close (" + state.built.length + " transactions)" : "Sign and close") : "Fix the failed transaction first";
    $("ds-sim-h").scrollIntoView({ block: "start" }); $("ds-sim-h").focus({ preventScroll: true });
  }

  // ---- sign one at a time ----
  function signAll() {
    if (state.shared) return;
    if (state.busy || !state.built) return;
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
    $("ds-done-h").textContent = results.length ? "Accounts closed" : "Nothing was closed";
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
    $("ds-done-h").scrollIntoView({ block: "start" }); $("ds-done-h").focus({ preventScroll: true });
  }

  // ---- inputs ----
  function connectAndScan() {
    W.connect().then(function (addr) { if (addr) runScan(addr, "wallet"); }, function (e) {
      if (W.address()) return;                             // already connected; nothing to report
      // In a wallet's in-app browser the provider can arrive a moment late; look again before saying none was found.
      (W.whenInstalled ? W.whenInstalled(1500) : Promise.resolve(W.anyInstalled())).then(function (found) {
        if (W.address()) return;
        var odd = W.unsupported ? W.unsupported() : [];
        if (!found) status("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or check any address below.", "err");
        else if (odd.length) status(odd[0] + " was found, but it did not offer a Solana connection this page can use. Open this page in Phantom, Solflare or Backpack, or check any address below.", "err");
        else if (e && e.name === "DustError") status(e.message, "err");
        else status("Your wallet didn't connect, so nothing was scanned. Try again, or check any address below.", "err");
      });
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
  $("ds-check").addEventListener("click", checkAll);
  $("ds-sign").addEventListener("click", signAll);
  $("ds-again").addEventListener("click", function () { if (state.owner) runScan(state.owner, state.mode, state.shared); });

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
  // #view=... is the read-only share link: it scans that address in preview mode and keeps the link as it is. The address
  // is after the #, which browsers never send to a server. Nothing opened from it can build, test-run or sign.
  function openShared() {
    var shared = C.parseViewHash(location.hash);
    if (!shared) return false;
    $("ds-addr").value = shared; runScan(shared, "preview", true);
    return true;
  }
  window.addEventListener("hashchange", function () { openShared(); });
  openShared();
  var qa = /^#addr=([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(location.hash);
  if (qa) {
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
    $("ds-addr").value = qa[1]; preview();
  }
})();
