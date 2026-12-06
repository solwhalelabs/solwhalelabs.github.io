/* SolWhale Labs Gas Fee Calculator page. Read-only: one read from this browser to a Solana RPC or the Base RPC, no wallet, no signing,
 * no price data, nothing stored. All text is placed with textContent. */
(function () {
  "use strict";
  var G = window.SWLGas, D = window.SWLCheckDetect;
  var out = document.getElementById("gc-out"), status = document.getElementById("gc-status"), refresh = document.getElementById("gc-refresh"),
      acctForm = document.getElementById("gc-acct-form"), acctInput = document.getElementById("gc-acct"), acctGo = document.getElementById("gc-acct-go");
  if (!out || !status) return;
  if (!G) { status.textContent = "Part of this page did not load. Reload the page to try again."; status.className = "gc-status fine err"; return; }

  var HOSTS = { "solana-rpc.publicnode.com": "PublicNode (Solana)", "mainnet.base.org": "Base's own node", "check-api.solwhalelabs.com": "SolWhale Labs' lookup service" };
  var state = { chain: "solana", level: "p75", price: "", account: null, facts: null, units: { solana: {}, base: {}, ethereum: {}, robinhood: {} }, run: 0 };
  function unitsFor(chain) { if (!state.units[chain]) state.units[chain] = {}; return state.units[chain]; }
  var view = null;   // the nodes the estimate part updates in place

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function setStatus(t, err) { status.textContent = t || ""; status.className = "gc-status fine" + (err ? " err" : ""); }
  function short(a) { return a && a.length > 12 ? a.slice(0, 4) + "\u2026" + a.slice(-4) : a; }

  function stat(label, value, sub) {
    var d = el("div", "gc-stat");
    d.appendChild(el("dt", null, label));
    d.appendChild(el("dd", "gc-val", value));
    if (sub) d.appendChild(el("dd", "gc-sub", sub));
    return d;
  }

  function renderFees(f) {
    var card = el("section", "gc-card"); card.setAttribute("aria-labelledby", "gc-h");
    var top = el("div", "gc-head");
    top.appendChild(el("span", "badge" + (f.chain === "solana" ? " mint" : ""), f.name));
    var h = el("h2", null, "Network fee now"); h.id = "gc-h"; h.tabIndex = -1;
    top.appendChild(h);
    card.appendChild(top);
    var dl = el("dl", "gc-stats");
    if (f.chain === "solana") {
      var bf = stat("Base fee", G.fmtInt(f.base_lamports_per_signature), "lamports for each signature (" + G.lamportsToSol(f.base_lamports_per_signature) + " SOL)");
      bf.className += " gc-wide"; dl.appendChild(bf);
      dl.appendChild(stat("Priority fee, median", G.fmtInt(f.p50), "micro-lamports per compute unit"));
      dl.appendChild(stat("Priority fee, 75th", G.fmtInt(f.p75), "micro-lamports per compute unit"));
      dl.appendChild(stat("Priority fee, 90th", G.fmtInt(f.p90), "micro-lamports per compute unit"));
      dl.appendChild(stat("Priority fee, highest", G.fmtInt(f.max), "micro-lamports per compute unit"));
    } else {
      dl.appendChild(stat("Base fee,\nnext block", G.gwei(f.base_fee_next_wei), "gwei per gas, set by the network"));
      dl.appendChild(stat("Node gas price", G.gwei(f.gas_price_wei), "gwei per gas, what the node suggests"));
      dl.appendChild(stat("Tip, median", G.gwei(f.tip_p50_wei), "gwei per gas, last " + f.blocks + " blocks"));
      dl.appendChild(stat("Tip, 75th", G.gwei(f.tip_p75_wei), "gwei per gas, last " + f.blocks + " blocks"));
      var t90 = stat("Tip, 90th", G.gwei(f.tip_p90_wei), "gwei per gas, last " + f.blocks + " blocks");
      t90.className += " gc-wide"; dl.appendChild(t90);
    }
    card.appendChild(dl);
    var when = new Date(f.read_at);
    var src = "Read at " + when.toLocaleTimeString() + " (your device's time) from " + (HOSTS[f.rpc_host] || "the data source") + ", " + f.rpc_calls + " requests. ";
    if (f.chain === "solana") {
      src += "Window: " + f.slots + " recent slots" + (f.account ? " where " + short(f.account) + " was used" : "") + "; " + f.nonzero + " of them had a priority fee above zero.";
    } else if (f.chain === "base") {
      src += "Base also charges a separate fee for posting the transaction to Ethereum. It is not included.";
    } else if (f.chain === "robinhood") {
      src += "Robinhood Chain also charges an L1 data fee for posting the transaction to Ethereum, bundled into the gas used. It is not included in the assumed sizes below.";
    } else {
      src += "On Ethereum this is the network fee (base fee plus tip) at the sizes below.";
    }
    card.appendChild(el("p", "gc-meta fine", src));
    if (f.chain === "solana" && f.p50 === 0 && !f.account)
      card.appendChild(el("p", "gc-gap", "A median of 0 means that in at least half of these slots the lowest-paying transaction paid no priority fee, so this window says little about busy times. Busy pools and popular mints can need a priority fee. Type an address above to read the fees paid near it."));
    return card;
  }

  function levelName(key) { return G.LEVELS.filter(function (l) { return l.key === key; })[0].name; }

  function renderEstimates(f) {
    var c = G.CHAINS[f.chain];
    var card = el("section", "gc-card"); card.setAttribute("aria-labelledby", "gc-e");
    var h = el("h2", null, "Estimated cost of common actions"); h.id = "gc-e"; card.appendChild(h);

    var fs = el("fieldset", "gc-levels");
    fs.appendChild(el("legend", null, (f.chain === "solana" ? "Priority fee" : "Tip") + " level, as a percentile of recent fees"));
    G.LEVELS.forEach(function (l) {
      var lab = el("label", "gc-level");
      var r = document.createElement("input"); r.type = "radio"; r.name = "gc-level"; r.value = l.key; r.checked = state.level === l.key;
      r.addEventListener("change", function () { if (r.checked) { state.level = l.key; update(); } });
      lab.appendChild(r); lab.appendChild(el("span", null, l.short));
      fs.appendChild(lab);
    });
    card.appendChild(fs);

    var pl = el("label", "gc-price-l", "Your price for 1 " + c.unit + " (optional, any currency)");
    var price = document.createElement("input"); price.type = "text"; price.inputMode = "decimal"; price.autocomplete = "off"; price.maxLength = 24;
    price.placeholder = "For example 150"; price.value = state.price; price.id = "gc-price";
    pl.setAttribute("for", "gc-price");
    price.addEventListener("input", function () { state.price = price.value; update(); });
    card.appendChild(pl); card.appendChild(price);
    card.appendChild(el("p", "gc-hintp fine", "This page never looks up a price. The figure uses the number you type."));

    var ul = el("ul", "gc-actions");
    var rows = {};
    c.actions.forEach(function (a) {
      var li = el("li", "gc-action");
      li.appendChild(el("h3", null, a.name));
      var uid = "gc-u-" + a.id;
      var ul2 = el("label", "gc-unit-l", "Assumed " + c.unitsName); ul2.setAttribute("for", uid);
      var inp = document.createElement("input"); inp.type = "text"; inp.inputMode = "numeric"; inp.autocomplete = "off"; inp.maxLength = 10; inp.id = uid;
      inp.value = String(unitsFor(f.chain)[a.id] != null ? unitsFor(f.chain)[a.id] : a.units); inp.className = "gc-unit";
      inp.addEventListener("input", function () { unitsFor(f.chain)[a.id] = inp.value.trim() === "" ? a.units : inp.value; update(); });
      var total = el("p", "gc-total"), sub = el("p", "gc-sub2 fine"), fiat = el("p", "gc-fiat fine");
      li.appendChild(ul2); li.appendChild(inp);
      li.appendChild(total); li.appendChild(sub); li.appendChild(fiat);
      li.appendChild(el("p", "gc-hintp fine", a.hint));
      ul.appendChild(li);
      rows[a.id] = { total: total, sub: sub, fiat: fiat };
    });
    card.appendChild(ul);
    if (f.chain === "solana" && f.token_account_rent_lamports) {
      card.appendChild(el("p", "gc-gap gc-rent", "If the person you send a token to has no account for it, the transfer also locks " + G.fmtInt(f.token_account_rent_lamports) + " lamports (" + G.lamportsToSol(f.token_account_rent_lamports) + " SOL) as rent in the new account. It comes back when the account is closed. It is not part of the totals above."));
    }
    if (f.chain === "base") {
      card.appendChild(el("p", "gc-gap", "Base's separate Ethereum posting fee is not included."));
    }
    if (f.chain === "robinhood") {
      card.appendChild(el("p", "gc-gap", "The L1 data fee for posting the transaction to Ethereum is not included. It is bundled into the gas a transaction actually uses; the sizes above are L2 execution sizes only."));
    }
    view = { rows: rows, card: card };
    return card;
  }

  function update() {
    var f = state.facts; if (!f || !view) return;
    var c = G.CHAINS[f.chain], p = G.parsePrice(state.price);
    var est = G.estimate(f, state.level, unitsFor(f.chain));
    est.forEach(function (r) {
      var v = view.rows[r.id]; if (!v) return;
      if (f.chain === "solana") {
        v.total.textContent = G.fmtInt(r.total) + " lamports";
        v.sub.textContent = G.lamportsToSol(r.total) + " SOL: " + G.fmtInt(r.base) + " base + " + G.fmtInt(r.tip) + " priority (" + G.fmtInt(r.units) + " compute units at the " + levelName(state.level).toLowerCase() + ")";
      } else {
        v.total.textContent = G.fmtNative(r.total, c.decimals, 12) + " " + c.unit;
        v.sub.textContent = G.gwei(r.total) + " gwei: " + G.gwei(r.base) + " base + " + G.gwei(r.tip) + " tip (" + G.fmtInt(r.units) + " gas at the " + levelName(state.level).toLowerCase() + ")";
      }
      var ft = p ? G.fiatText(r.total, c.decimals, p) : "";
      v.fiat.textContent = ft ? "About " + ft + " at the price you typed." : "";
    });
  }

  function render(f) {
    out.replaceChildren(); out.hidden = false;
    state.facts = f;
    out.appendChild(renderFees(f));
    out.appendChild(renderEstimates(f));
    update();
  }

  function syncButtons() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-gc-chain]"), function (b) {
      var on = b.getAttribute("data-gc-chain") === state.chain;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.classList.toggle("on", on);
    });
    acctForm.hidden = state.chain !== "solana";
  }

  function load(focus) {
    var run = ++state.run, chain = state.chain;
    setStatus("Reading " + G.CHAINS[chain].name + "\u2026");
    refresh.disabled = true; acctGo.disabled = true;
    return G.read(chain, chain === "solana" ? { account: state.account } : {}).then(function (f) {
      if (run !== state.run) return;
      setStatus("");
      render(f);
      if (focus) { var h = document.getElementById("gc-h"); if (h) h.focus({ preventScroll: true }); reveal(); }
    }, function (e) {
      if (run !== state.run) return;
      out.replaceChildren(); out.hidden = true; state.facts = null; view = null;
      var why = e && !e.rpc ? G.errText(e) : "";
      setStatus("The fee could not be read" + (why ? " (" + why + ")" : "") + ". Nothing was stored. You can try again in a moment.", true);
    }).then(function () { if (run === state.run) { refresh.disabled = false; acctGo.disabled = false; } });
  }

  // After a result is drawn from a visitor action, bring it into view (smoothly unless they asked for less motion).
  function reveal() {
    try {
      var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (out.scrollIntoView) out.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    } catch (e) { /* older browsers: the result stays where it is */ }
  }
  function choose(chain) {
    if (!G.CHAINS[chain]) return;
    state.chain = chain; state.account = chain === "solana" ? state.account : null;
    syncButtons();
    try { history.replaceState(null, "", chain === "solana" ? "/gas/" : "/gas/?chain=" + chain); } catch (e) { /* file:// or sandbox */ }
    load(false);
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-gc-chain]"), function (b) {
    b.addEventListener("click", function () { choose(b.getAttribute("data-gc-chain")); });
  });
  refresh.addEventListener("click", function () { load(true); });
  acctForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var v = acctInput.value.trim();
    if (!v) { state.account = null; load(true); return; }
    if (!D) { setStatus("Part of this page did not load. Reload the page to try again.", true); return; }
    var d = D.detect(v);
    if (!d.ok || d.chain !== "solana" || d.type !== "address") {
      acctInput.setAttribute("aria-invalid", "true");
      setStatus("That is not a Solana address. Paste a token mint, pool or program address, or leave the box empty.", true);
      return;
    }
    acctInput.removeAttribute("aria-invalid");
    state.account = d.value;
    load(true);
  });
  acctInput.addEventListener("input", function () { acctInput.removeAttribute("aria-invalid"); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-gc-try]"), function (b) {
    b.addEventListener("click", function () {
      var v = (b.getAttribute("data-gc-try") || "").trim();
      state.chain = "solana";
      acctInput.value = v;
      acctInput.removeAttribute("aria-invalid");
      syncButtons();
      try { history.replaceState(null, "", "/gas/"); } catch (e) { /* file:// or sandbox */ }
      if (!v) { state.account = null; load(true); return; }
      if (!D) { setStatus("Part of this page did not load. Reload the page to try again.", true); return; }
      var d = D.detect(v);
      if (!d.ok || d.chain !== "solana" || d.type !== "address") {
        acctInput.setAttribute("aria-invalid", "true");
        setStatus("That is not a Solana address. Paste a token mint, pool or program address, or leave the box empty.", true);
        return;
      }
      state.account = d.value;
      load(true);
    });
  });


  var q = null;
  try { q = new URLSearchParams(location.search).get("chain"); } catch (e) { q = null; }
  if (q && G.CHAINS[q]) state.chain = q;
  syncButtons();
  load(false);
})();
