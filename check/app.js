/* SolWhale Labs Check page. Read-only: reads go from this browser to one Solana RPC or the Base RPC, or through the SolWhale Labs Worker for Ethereum and Robinhood Chain.
 * Never connects a wallet, never signs, stores nothing. All text is placed with textContent. */
(function () {
  "use strict";
  var D = window.SWLCheckDetect, Sol = window.SWLCheckSol, Evm = window.SWLCheckEvm, Rules = window.SWLCheckRules,
      Ex = window.SWLCheckExplain, Rep = window.SWLCheckReport, A = window.SWLAddr;
  var form = document.getElementById("ck-form"), input = document.getElementById("ck-q"), go = document.getElementById("ck-go"),
      status = document.getElementById("ck-status"), out = document.getElementById("ck-out");
  if (!form || !input || !out) return;
  if (!D || !Sol || !Rules || !Ex || !Rep || !window.STC) {
    status.textContent = "Part of this page did not load. Reload the page to try again.";
    status.className = "ck-status fine err";
    return;
  }
  var RESULT = { flag: "Flag", pass: "Pass", info: "Info", not_checked: "Not checked" };
  var STEP = { transaction: "Reading the transaction\u2026", account: "Reading the account\u2026", token: "Running Token Check on the mint\u2026",
    "token:metadata": "Reading token metadata\u2026", "token:concentration": "Reading the largest holders\u2026", "token:age": "Looking up when the token was created\u2026",
    holders: "Reading holder data\u2026", "wallet-tokens": "Reading the wallet's token accounts\u2026", program: "Reading the program's upgrade authority\u2026", activity: "Reading recent transactions\u2026" };
  var running = false;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function withAddrs(tag, cls, text) { var n = el(tag, cls); if (A && A.fill) A.fill(document, n, String(text == null ? "" : text)); else n.textContent = text; return n; }
  function setStatus(t, err) { status.textContent = t || ""; status.className = "ck-status fine" + (err ? " err" : ""); }
  function link(href, text) { var a = el("a", null, text); a.href = href; if (/^https:/.test(href)) a.rel = "noopener noreferrer"; return a; }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function factRows(f) {
    var x = f.facts || {}, rows = [];
    function add(k, v) { if (v !== null && v !== undefined && v !== "") rows.push([k, String(v)]); }
    function sol(l) { return l == null ? null : (A ? A.formatAmount(A.fromBaseUnits(String(l), 9)) : String(l)) + " SOL"; }
    add("Chain", f.chain === "solana" ? "Solana mainnet" : (f.chain_name || f.chain) + " (chain id " + f.chain_id + ")");
    add("Type", Rules.KIND_NAMES[f.kind] || f.kind);
    if (f.label) add("Label", f.label.name + " (source: " + f.label.source + ")");
    if (f.chain === "solana") {
      if (f.kind === "token" && x.token) {
        var t = x.token, md = t.metadata || {};
        add("Program", t.token && t.token.program);
        if (md.name || md.symbol) add("Name / symbol", [Ex.clean(md.name), Ex.clean(md.symbol)].filter(Boolean).join(" / "));
        add("Supply", t.token && (A ? A.formatLarge(t.token.supply_ui) : t.token.supply_ui));
        add("Decimals", t.token && t.token.decimals);
        add("Mint authority", t.authorities && (t.authorities.mint_authority || "none"));
        add("Freeze authority", t.authorities && (t.authorities.freeze_authority || "none"));
        if (x.holders) add("Holder data", x.holders.status === "ok" ? Ex.plainSource(x.holders.source) : "not available. " + Ex.plainReason("concentration", x.holders.reason).text);
      } else if (f.kind === "program" && x.program) {
        var p = x.program;
        add("Loader", p.loader_name);
        add("Upgrade authority", p.upgradeable ? p.upgrade_authority : (p.upgradeable === false ? "none" : null));
        add("Program data", p.program_data);
        add("Last deploy slot", p.last_deploy_slot);
      } else if (f.kind === "token-account" && x.token_account) {
        var ta = x.token_account;
        add("Mint", ta.mint); add("Owner", ta.owner); add("Amount", ta.amount); add("State", ta.state);
      } else if (f.kind === "tx") {
        if (x.found) {
          add("Result", x.succeeded ? "succeeded" : "failed");
          add("Block time", x.block_time ? new Date(x.block_time * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC" : null);
          add("Slot", x.slot); add("Version", x.version); add("Fee payer", x.fee_payer);
          add("Fee", x.fee_lamports == null ? null : sol(x.fee_lamports));
          add("Signers", (x.signers || []).length);
          add("Programs", (x.programs || []).map(function (q) { return q.label || q.id; }).join(", "));
        }
      } else {
        add("Account exists", x.exists === false ? "no" : "yes");
        if (x.exists !== false) add("SOL balance", sol(x.lamports));
        if (x.owner && f.kind !== "wallet") add("Owner program", x.owner_label ? x.owner_label + " (" + x.owner + ")" : x.owner);
        if (x.activity) add("Recent transactions read", x.activity.count + (x.activity.window_full ? "+" : "") + " (" + x.activity.failed + " failed)");
        if (x.wallet_tokens) add("Token account data", x.wallet_tokens.status === "ok" ? Ex.plainSource(x.wallet_tokens.source) : "not available. " + Ex.plainReason("token holdings", x.wallet_tokens.reason).text);
      }
    } else {
      if (f.kind === "contract" && x.contract) {
        var c = x.contract, e = c.erc20 || {};
        if (e.name || e.symbol) add("Name / symbol", [Ex.clean(e.name), Ex.clean(e.symbol)].filter(Boolean).join(" / "));
        add("Decimals", e.decimals);
        add("Bytecode", c.bytecode && c.bytecode.present ? c.bytecode.size_bytes + " bytes" : null);
        add("Owner", c.owner && c.owner.answered ? c.owner.address : "no answer");
        add("Implementation (EIP-1967)", c.eip1967 && c.eip1967.implementation);
      } else if (f.kind === "wallet") {
        add("ETH balance", x.balance_wei != null ? (A ? A.formatAmount(A.fromBaseUnits(x.balance_wei, 18)) : x.balance_wei) + " ETH" : null);
        add("Sent transactions", x.nonce);
        add("Code delegated to", x.delegated_to);
      } else if (f.kind === "tx" && x.found) {
        add("Result", x.status); add("From", x.from); add("To", x.to_label ? x.to_label + " (" + x.to + ")" : x.to);
        add("Value", A ? A.formatAmount(A.fromBaseUnits(x.value_wei, 18)) + " ETH" : x.value_wei);
        add("Block", x.block); add("Function selector", x.selector); add("Contract created", x.contract_created);
      }
    }
    if (f.age_source === "worker") add("Token age from", "SolWhale Labs' lookup service: the token's first transaction");
    add("Read from", Ex.plainHost(f.rpc_host) + ", " + (f.rpc_calls || 0) + " requests");
    return rows;
  }

  function explorer(f) {
    if (f.chain === "solana") return "https://solscan.io/" + (f.kind === "tx" ? "tx/" : (f.kind === "token" ? "token/" : "account/")) + encodeURIComponent(f.input);
    var ch = Evm && Evm.CHAINS && Evm.CHAINS[f.chain];
    return ((ch && ch.explorer) || "https://basescan.org") + "/" + (f.kind === "tx" ? "tx/" : "address/") + encodeURIComponent(f.input);
  }
  var EXPLORER_NAME = { base: "Basescan", ethereum: "Etherscan", robinhood: "Blockscout" };

  function render(f, ev, summary, report) {
    out.replaceChildren();
    out.hidden = false;
    // headline
    var head = el("section", "ck-card"); head.setAttribute("aria-labelledby", "ck-h");
    var top = el("div", "ck-head");
    var id = el("div", "ck-id");
    var kind = el("span", "badge" + (f.chain === "solana" ? " mint" : ""), (f.chain === "solana" ? "Solana " : (f.chain_name || "EVM") + " ") + (Rules.KIND_NAMES[f.kind] || f.kind));
    id.appendChild(kind);
    var h = el("h2", null, f.label ? f.label.name : (f.kind === "tx" ? "Transaction" : "Address")); h.id = "ck-h"; id.appendChild(h);
    var ip = el("p", "mono"); if (A) A.addrNodes(document, f.input).forEach(function (n) { ip.appendChild(n); }); else ip.textContent = f.input;
    id.appendChild(ip);
    top.appendChild(id);
    var tot = el("div", "ck-total");
    tot.appendChild(el("span", "n", String(ev.total)));
    tot.appendChild(el("span", "u", "risk points (of 100)"));
    tot.appendChild(el("span", "b " + ev.band.key, ev.band.label));
    top.appendChild(tot);
    head.appendChild(top);
    head.appendChild(el("p", "ck-counts", ev.flagged + " flagged \u00b7 " + ev.passed + " passed \u00b7 " + ev.info + " info \u00b7 " + ev.not_run + " could not run"));
    if (ev.not_run) head.appendChild(el("p", "ck-gap", ev.not_run + " rule" + (ev.not_run === 1 ? "" : "s") + " could not run, worth up to " + ev.not_run_points + " points. The total only counts rules that ran."));
    out.appendChild(head);
    // plain English
    var pe = el("section", "ck-card ck-plain");
    pe.appendChild(el("h2", null, "In plain English"));
    summary.forEach(function (s) { pe.appendChild(withAddrs("p", null, s)); });
    out.appendChild(pe);
    // checks
    var ck = el("section", "ck-card ck-checks");
    ck.appendChild(el("h2", null, "Checks"));
    var ul = el("ul", "ck-list");
    var order = { flag: 0, not_checked: 1, info: 2, pass: 3 };
    ev.checks.slice().sort(function (a, b) { return order[a.result] - order[b.result] || b.weight - a.weight; }).forEach(function (c) {
      var row = Ex.card(c);
      var li = el("li", "ck-row");
      var top = el("div", "ck-row-top");
      top.appendChild(el("h3", null, row.title));
      var tag = el("span", "ck-tag " + row.result + (row.result === "flag" ? " " + row.tone : ""));
      if (row.result === "pass") {
        tag.setAttribute("aria-label", "Passed");
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "ck-tick"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
        var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M5 12.5l5 5 9-11"); svg.appendChild(path); tag.appendChild(svg);
      } else {
        if (row.result === "flag") tag.appendChild(el("span", "ck-dot"));
        tag.appendChild(document.createTextNode(row.tag));
      }
      top.appendChild(tag);
      li.appendChild(top);
      li.appendChild(withAddrs("p", "ck-say", row.sentence));
      var det = el("details", "ck-more");
      det.appendChild(el("summary", null, "Details"));
      var code = el("p", "ck-code"); code.appendChild(link("/check/method/#" + row.id, row.id));
      det.appendChild(code);
      if (c.detail && String(c.detail) !== row.sentence) {
        det.appendChild(withAddrs("p", "src", "Found: " + c.detail));
      }
      det.appendChild(el("p", "src", row.lookedAt));
      li.appendChild(det);
      ul.appendChild(li);
    });
    ck.appendChild(ul);
    out.appendChild(ck);
    // not checked
    var nc = el("section", "ck-card ck-nc");
    nc.appendChild(el("h2", null, "Not checked"));
    var nl = el("ul");
    (f.not_checked || []).forEach(function (x) {
      var li = el("li"), pr = Ex.plainReason(x.check, x.reason);
      li.appendChild(el("strong", null, Ex.plainCheck(x.check) + ": ")); li.appendChild(document.createTextNode(pr.text));
      if (pr.detail) { var d = el("details", "ck-more"); d.appendChild(el("summary", null, "Details")); d.appendChild(el("p", "src", pr.detail)); li.appendChild(d); }
      nl.appendChild(li);
    });
    if (!nl.children.length) nl.appendChild(el("li", null, "Nothing else listed for this type."));
    nc.appendChild(nl);
    out.appendChild(nc);
    // facts
    var fc = el("section", "ck-card");
    fc.appendChild(el("h2", null, "What was read"));
    var dl = el("dl", "ck-facts");
    factRows(f).forEach(function (r) { dl.appendChild(el("dt", null, r[0])); dl.appendChild(withAddrs("dd", null, r[1])); });
    fc.appendChild(dl);
    out.appendChild(fc);
    // actions
    var ac = el("section", "ck-card");
    ac.appendChild(el("h2", null, "Save or go further"));
    var row = el("div", "ck-actions");
    var b1 = el("button", "btn btn-primary", "Download report (HTML)"); b1.type = "button";
    b1.addEventListener("click", function () { download(Rep.fileName(report, "html"), Rep.toHtml(report), "text/html;charset=utf-8"); });
    var b2 = el("button", "btn btn-outline", "Download data (JSON)"); b2.type = "button";
    b2.addEventListener("click", function () { download(Rep.fileName(report, "json"), Rep.toJson(report), "application/json"); });
    row.appendChild(b1); row.appendChild(b2);
    if (f.chain === "solana" && f.kind === "token") { var t = link("/sol-token-check/?mint=" + encodeURIComponent(f.input), "Open in Token Check"); t.className = "btn btn-outline"; row.appendChild(t); }
    if (f.chain === "solana" && f.kind === "token-account" && f.facts.token_account && f.facts.token_account.mint) {
      var m = link("/check/?q=" + encodeURIComponent(f.facts.token_account.mint), "Check its mint"); m.className = "btn btn-outline"; row.appendChild(m);
    }
    // The EVM Token Check page has Base and Robinhood Chain in its chain list, not Ethereum.
    if ((f.chain === "base" || f.chain === "robinhood") && f.kind === "contract") { var e = link("/evm-token-check/app/?chain=" + f.chain, "Open EVM Token Check"); e.className = "btn btn-outline"; row.appendChild(e); }
    var x = link(explorer(f), "View on " + (f.chain === "solana" ? "Solscan" : (EXPLORER_NAME[f.chain] || "the explorer"))); x.className = "btn btn-outline"; row.appendChild(x);
    var tp = el("button", "btn btn-outline ck-tip", "Tip SolWhale Labs"); tp.type = "button"; tp.setAttribute("data-tip-open", ""); tp.setAttribute("aria-haspopup", "dialog");
    row.appendChild(tp);
    ac.appendChild(row);
    ac.appendChild(el("p", "fine", "The report is built in your browser from this result. Method: solwhalelabs.com/check/method/ (" + ev.method_version + ")."));
    out.appendChild(ac);
  }

  // ---- EVM chain picker: which chains an 0x address or hash is on, and a button for each ----
  var PROBE_TEXT = { contract: "Contract found", active: "Has sent transactions", empty: "No contract or activity seen", found: "Transaction found", not_found: "Not found", unread: "Not read" };
  function chainNote(pr, d) {
    var names = function (st) { return pr.chains.filter(function (r) { return r.status === st; }).map(function (r) { return r.name; }); };
    function list(a) { return a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]; }
    var c = names("contract"), t = names("found"), w = names("active"), u = pr.chains.filter(function (r) { return r.status === "unread"; });
    var note = c.length ? "Contract code found on " + list(c) + "." : t.length ? "This transaction was found on " + list(t) + "." :
      w.length ? "Sent transactions seen on " + list(w) + "; no contract code on the chains that could be read." :
      u.length === pr.chains.length ? "No chain could be read right now." :
      d.type === "tx" ? "This hash was not found on the chains that could be read." : "No contract code or sent transactions seen on the chains that could be read.";
    if (u.length && u.length < pr.chains.length) note += " Not read: " + list(u.map(function (r) { return r.name; })) + ".";
    return note;
  }
  function renderPicker(pr, d, selected) {
    var box = el("section", "ck-card ck-chains"); box.setAttribute("aria-label", "Chain");
    box.appendChild(el("h2", null, "Chain"));
    var grp = el("div", "ck-chain-row"); grp.setAttribute("role", "group"); grp.setAttribute("aria-label", "Read on which chain");
    pr.chains.forEach(function (r) {
      var b = el("button", "ck-chain" + (r.chain === selected ? " is-on" : ""));
      b.type = "button"; b.setAttribute("aria-pressed", r.chain === selected ? "true" : "false"); b.setAttribute("data-chain", r.chain);
      b.appendChild(el("span", "ck-chain-n", r.name));
      b.appendChild(el("span", "ck-chain-s" + (r.status === "contract" || r.status === "found" ? " yes" : ""), PROBE_TEXT[r.status] || ""));
      if (r.reason) b.title = r.reason;
      b.addEventListener("click", function () { if (!running && r.chain !== selected) readChain(d, pr, r.chain); });
      grp.appendChild(b);
    });
    box.appendChild(grp);
    box.appendChild(el("p", "ck-chain-note fine", chainNote(pr, d)));
    return box;
  }
  // After a result is drawn, bring it into view (smoothly unless the visitor asked for less motion).
  function reveal() {
    try {
      var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (out.scrollIntoView) out.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    } catch (e) { /* older browsers: the result stays where it is */ }
  }
  function setUrl(d, chainKey) {
    try { history.replaceState(null, "", "/check/?q=" + encodeURIComponent(d.value) + (chainKey ? "&chain=" + encodeURIComponent(chainKey) : "")); } catch (e) { /* file:// or sandbox */ }
  }

  async function readChain(d, pr, chainKey) {
    if (running) return;
    running = true; go.disabled = true;
    var C = Evm.CHAINS[chainKey];
    out.hidden = true; out.replaceChildren();
    setUrl(d, chainKey);
    setStatus((d.type === "tx" ? "Reading the transaction on " : "Reading ") + C.name + "\u2026");
    try {
      var opts = { chain: chainKey, onProgress: function (s) { if (s === "contract") setStatus("Reading the contract on " + C.name + "\u2026"); else if (STEP[s]) setStatus(STEP[s]); } };
      var f = await Evm.inspect(d, opts);
      var ev = Rules.evaluate(f), summary = Ex.summarize(f, ev), report = Rep.build(f, ev, summary);
      setStatus("");
      render(f, ev, summary, report);
      out.insertBefore(renderPicker(pr, d, chainKey), out.firstChild);
      var h = document.getElementById("ck-h"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } reveal();
    } catch (e) {
      out.hidden = false; out.replaceChildren(renderPicker(pr, d, chainKey));
      setStatus("The check on " + C.name + " could not finish (" + String((e && e.message) || "no answer").slice(0, 140) + "). Nothing was stored. You can try again or pick another chain.", true);
    } finally { running = false; go.disabled = false; }
  }

  async function run(value, wantChain) {
    if (running) return;
    var d = D.detect(value);
    out.hidden = true; out.replaceChildren();
    if (!d.ok) { setStatus(d.message, true); input.setAttribute("aria-invalid", "true"); return; }
    input.removeAttribute("aria-invalid");
    input.value = d.value;
    if (d.chain === "evm") {
      if (!Evm || !Evm.probe) { setStatus("Part of this page did not load. Reload the page to try again.", true); return; }
      setUrl(d, null);
      running = true; go.disabled = true;
      setStatus("Looking for it on Base, Ethereum and Robinhood Chain\u2026");
      var pr;
      try { pr = await Evm.probe(d, {}); }
      catch (e) { running = false; go.disabled = false; setStatus("The check could not finish (" + String((e && e.message) || "no answer").slice(0, 140) + "). Nothing was stored. You can try again in a moment.", true); return; }
      running = false; go.disabled = false;
      if (pr.chains.every(function (r) { return r.status === "unread"; })) {
        out.hidden = false; out.appendChild(renderPicker(pr, d, null));
        setStatus("No chain could be read right now. Nothing was stored. You can try again in a moment.", true);
        return;
      }
      var wanted = wantChain || d.evmChain || null;
      return readChain(d, pr, Evm.pick(pr, wanted && Evm.CHAINS[wanted] ? wanted : null));
    }
    try { history.replaceState(null, "", "/check/?q=" + encodeURIComponent(d.value)); } catch (e) { /* file:// or sandbox */ }
    running = true; go.disabled = true;
    setStatus("Reading Solana\u2026");
    try {
      var opts = { onProgress: function (s) { if (STEP[s]) setStatus(STEP[s]); } };
      var f = await Sol.inspect(d, opts);
      var ev = Rules.evaluate(f);
      var summary = Ex.summarize(f, ev);
      var report = Rep.build(f, ev, summary);
      setStatus("");
      render(f, ev, summary, report);
      var h = document.getElementById("ck-h"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } reveal();
    } catch (e) {
      var why = String((e && e.message) || "").slice(0, 140);
      setStatus("The check could not finish" + (why && !Ex.JARGON.test(why) ? " (" + why + ")" : "") + ". Nothing was stored. You can try again in a moment.", true);
    } finally { running = false; go.disabled = false; }
  }

  form.addEventListener("submit", function (ev) { ev.preventDefault(); run(input.value); });
  input.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") { ev.preventDefault(); form.requestSubmit(); }
  });
  input.addEventListener("input", function () {
    input.removeAttribute("aria-invalid");
    if (/[\r\n]/.test(input.value)) input.value = input.value.replace(/[\r\n]+/g, "");
  });
  Array.prototype.forEach.call(document.querySelectorAll("[data-ck-try]"), function (b) {
    b.addEventListener("click", function () { input.value = b.getAttribute("data-ck-try"); run(input.value, b.getAttribute("data-ck-chain")); });
  });
  var q = null;
  try { q = new URLSearchParams(location.search).get("q"); } catch (e) { q = null; }
  var qc = null;
  try { qc = new URLSearchParams(location.search).get("chain"); } catch (e) { qc = null; }
  if (q) { input.value = q; run(q, qc); }
})();
