/*! SolWhale Labs Check: EVM engine for Base, Ethereum and Robinhood Chain (MIT). Read-only.
 * Contracts are read by the EVM Token Check engine (window.SWLEvmCheck, /assets/evm-token-check/etc-core.js), with the
 * Base chain entry from /assets/wallet-detect.js. This file adds the reads that engine does not make: whether an
 * address holds code (and EIP-7702 delegation), an account's ETH balance and nonce, and one transaction with its receipt.
 * Network: only the read methods in READ_METHODS. Base is read from the visitor's browser (the Base RPC). Ethereum and
 * Robinhood Chain are read through the SolWhale Labs Worker (POST /v1/evm/rpc?chain=...), which holds the provider key as a
 * Worker secret and relays the same fixed list of reads; no key is in this file. No wallet, no signing.
 * probe() finds out which chains an address or hash exists on; inspect() then reads one chain.
 * Works in a browser (window.SWLCheckEvm) and in node (module.exports is the factory; pass deps).
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory;
  else root.SWLCheckEvm = factory({ Evm: root.SWLEvmCheck, Chains: root.SWLWalletDetect && root.SWLWalletDetect.CHAINS, Labels: root.SWLCheckLabels,
    workerBase: function () { return root.SWLCheckHolders && root.SWLCheckHolders.workerBase ? root.SWLCheckHolders.workerBase() : ""; } });
})(typeof globalThis !== "undefined" ? globalThis : this, function (deps) {
  "use strict";
  var E = deps.Evm, Labels = deps.Labels;
  var WC = deps.Chains || {};
  var BASE = WC.base || { key: "base", id: 8453, name: "Base", rpc: "https://mainnet.base.org", explorer: "https://basescan.org" };
  // The chains this page reads. prefix is the rule-id prefix (BASE-C01, ETH-C01, RH-C01). via: "browser" reads the chain's
  // own RPC from the visitor's browser; "worker" goes through the Worker. Ids and explorers: Base, Ethereum (id 1) and
  // Robinhood Chain (id 4663, https://docs.robinhood.com/chain/connecting/).
  var CHAINS = {
    ethereum: { key: "ethereum", id: 1, name: "Ethereum", prefix: "ETH", via: "worker", explorer: "https://etherscan.io", logWindow: 10 },
    base: { key: "base", id: BASE.id, name: BASE.name, prefix: "BASE", via: "browser", rpc: BASE.rpc, explorer: BASE.explorer, logWindow: 500 },
    robinhood: { key: "robinhood", id: (WC.robinhood && WC.robinhood.id) || 4663, name: "Robinhood Chain", prefix: "RH", via: "worker",
      explorer: (WC.robinhood && WC.robinhood.explorer) || "https://robinhoodchain.blockscout.com", logWindow: 10 }
  };
  var ORDER = ["ethereum", "base", "robinhood"];    // default order when an address exists on more than one chain
  var READ_METHODS = ["eth_chainId", "eth_getCode", "eth_call", "eth_getStorageAt", "eth_blockNumber", "eth_getLogs",
    "eth_getBalance", "eth_getTransactionCount", "eth_getTransactionByHash", "eth_getTransactionReceipt"];
  // Blocks of Transfer logs read for the sample, per chain. Ethereum and Robinhood Chain go through Alchemy; a window over
  // 10 blocks is not returned, so those windows are 10. Base is read from its own node in the browser and keeps 500. If the
  // answer is still too large to pass on, or the data source returns an error for the window, it is cut to a quarter, up to
  // three times, and the result says how many blocks were really read. If it still cannot be read, there is no sample.
  var LOG_WINDOW = 500;
  var SEL = {
    approve: "0x095ea7b3", setApprovalForAll: "0xa22cb465", permit: "0xd505accf", increaseAllowance: "0x39509351",
    transfer: "0xa9059cbb", transferFrom: "0x23b872dd"
  };
  var TOPIC = {
    Approval: "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925",
    ApprovalForAll: "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31"
  };
  var UNLIMITED = 1n << 255n;
  var ZOS_IMPL = "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3";   // keccak256("org.zeppelinos.proxy.implementation")
  var NC_NAMES = { transfer_log_sample: "transfer log sample (eth_getLogs)", chain_id: "chain id", bytecode: "bytecode",
    "eip1967.implementation": "EIP-1967 implementation slot", "eip1967.admin": "EIP-1967 admin slot", "eip1967.implementation_code": "implementation bytecode" };

  // Same selector groups as the EVM Token Check engine, matched on byte boundaries of a hex code string.
  function scanHex(hex) {
    var rows = [];
    ((E && E.SELECTOR_GROUPS) || []).forEach(function (g) {
      g[1].forEach(function (sig) {
        var needle = sig[1].slice(2).toLowerCase(), i = hex.indexOf(needle, 2), hit = false;
        while (i >= 0) { if (i % 2 === 0) { hit = true; break; } i = hex.indexOf(needle, i + 1); }
        rows.push({ group: g[0], signature: sig[0], selector: sig[1], present_in_bytecode: hit, found_in: hit ? ["implementation"] : [] });
      });
    });
    return rows;
  }   // allowances at or above 2^255 are treated as unlimited (max uint256 is the common one)

  /** Read-only caller with a fixed allow-list; records each method. */
  function Caller(url, fetchFn) {
    var id = 0, log = [];
    var f = fetchFn || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    function call(method, params) {
      if (READ_METHODS.indexOf(method) < 0) return Promise.reject(new Error("Method not allowed: " + String(method).slice(0, 40)));
      var body = JSON.stringify({ jsonrpc: "2.0", id: ++id, method: method, params: params || [] });
      function attempt(n) {
        var ctl = typeof AbortController === "function" ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : null;
        return f(url, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit", referrerPolicy: "no-referrer", body: body, signal: ctl ? ctl.signal : undefined })
          .then(function (r) {
            if (timer) clearTimeout(timer);
            if (r.status === 429 && n < 2) return new Promise(function (ok) { setTimeout(ok, 800 * (n + 1)); }).then(function () { return attempt(n + 1); });
            if (!r.ok) {
              // The Worker answers { status: "not_checked", reason } with a plain sentence; show that instead of a bare status.
              return r.json().then(function (j) { throw new Error(j && typeof j.reason === "string" ? j.reason.slice(0, 140) : "HTTP " + r.status); }, function () { throw new Error("HTTP " + r.status); });
            }
            return r.json().then(function (j) { if (j && j.error) throw new Error(String(j.error.message || "RPC error").slice(0, 120)); return j ? j.result : null; });
          }, function (e) { if (timer) clearTimeout(timer); throw e; });
      }
      return attempt(0).then(function (v) { log.push({ method: method, ok: true }); return v; }, function (e) { log.push({ method: method, ok: false }); throw e; });
    }
    call.log = log;
    return call;
  }

  function errText(e) { return String((e && e.message) || e || "error").slice(0, 160); }
  function big(hex) { try { return BigInt(hex); } catch (e) { return null; } }
  function addrFromWord(w) { var h = String(w || "").replace(/^0x/, ""); return h.length >= 40 ? "0x" + h.slice(-40).toLowerCase() : null; }
  function label(a, chainKey) { return Labels ? Labels.get(chainKey || "base", a) : null; }
  function relayUrl(c, o) {
    if (o.rpcUrl) return o.rpcUrl;
    if (c.via === "browser") return c.rpc;
    var b = String(o.workerBase != null ? o.workerBase : (deps.workerBase ? deps.workerBase() : "")).replace(/\/+$/, "");
    if (!b) throw new Error("The lookup service for " + c.name + " is not set up.");
    return b + "/v1/evm/rpc?chain=" + c.key;
  }
  function chainFor(o) { var k = o.chain || "base"; if (!CHAINS[k]) throw new Error("Unknown chain: " + String(k).slice(0, 20)); return CHAINS[k]; }

  function decodeTx(tx, rc, chainKey) {
    var input = String(tx.input || "0x");
    var sel = input.slice(0, 10).toLowerCase();
    var f = { found: true, from: (tx.from || "").toLowerCase(), to: tx.to ? tx.to.toLowerCase() : null, value_wei: (big(tx.value) || 0n).toString(),
      nonce: tx.nonce ? Number(big(tx.nonce)) : null, block: tx.blockNumber ? Number(big(tx.blockNumber)) : null,
      selector: input.length >= 10 ? sel : null, input_bytes: Math.max(0, (input.length - 2) / 2), type: tx.type || null,
      status: rc ? (rc.status === "0x1" ? "success" : (rc.status === "0x0" ? "failed" : null)) : null,
      gas_used: rc && rc.gasUsed ? Number(big(rc.gasUsed)) : null,
      contract_created: rc && rc.contractAddress ? rc.contractAddress.toLowerCase() : null,
      log_count: rc && Array.isArray(rc.logs) ? rc.logs.length : null,
      to_label: null, approvals: [], approval_for_all: [], permit_call: sel === SEL.permit, authorization_list: Array.isArray(tx.authorizationList) ? tx.authorizationList.length : 0 };
    var tl = label(f.to, chainKey); f.to_label = tl ? tl.name : null;
    // direct calls
    if (sel === SEL.approve && input.length >= 138) {
      var amt = big("0x" + input.slice(74, 138));
      f.approvals.push({ token: f.to, spender: addrFromWord(input.slice(10, 74)), amount: amt == null ? null : amt.toString(), unlimited: amt != null && amt >= UNLIMITED, via: "call" });
    }
    if (sel === SEL.setApprovalForAll && input.length >= 138) {
      var on = big("0x" + input.slice(74, 138));
      if (on && on !== 0n) f.approval_for_all.push({ collection: f.to, operator: addrFromWord(input.slice(10, 74)), via: "call" });
    }
    // events in the receipt (catches approvals made inside a router call)
    ((rc && rc.logs) || []).forEach(function (l) {
      var t = (l.topics || []).map(function (x) { return String(x).toLowerCase(); });
      if (t[0] === TOPIC.Approval && t.length === 3 && l.data && l.data.length >= 66) {
        var a = big(l.data.slice(0, 66));
        if (a != null && a > 0n && !f.approvals.some(function (x) { return x.via === "call" && x.token === String(l.address).toLowerCase(); }))
          f.approvals.push({ token: String(l.address).toLowerCase(), owner: addrFromWord(t[1]), spender: addrFromWord(t[2]), amount: a.toString(), unlimited: a >= UNLIMITED, via: "event" });
      }
      if (t[0] === TOPIC.ApprovalForAll && t.length === 3 && l.data) {
        var b = big(l.data.slice(0, 66));
        if (b && b !== 0n && !f.approval_for_all.some(function (x) { return x.via === "call"; }))
          f.approval_for_all.push({ collection: String(l.address).toLowerCase(), owner: addrFromWord(t[1]), operator: addrFromWord(t[2]), via: "event" });
      }
    });
    return f;
  }

  /** inspect(detected, opts) -> facts. opts: { chain: "base" | "ethereum" | "robinhood" (default "base"), fetch, now, onProgress, rpcUrl, workerBase } */
  async function inspect(detected, opts) {
    opts = opts || {};
    var C = chainFor(opts), url = relayUrl(C, opts);
    var call = Caller(url, opts.fetch);
    var now = opts.now || new Date();
    var progress = opts.onProgress || function () {};
    var notChecked = [];
    function nc(check, reason) { notChecked.push({ check: check, reason: reason }); }
    var host; try { host = new URL(url).hostname; } catch (e) { host = null; }
    var out = { chain: C.key, chain_name: C.name, chain_id: C.id, input: detected.value, input_type: detected.type, kind: null,
      label: label(detected.value, C.key), facts: {}, rpc_host: host, generated_at: now.toISOString().slice(0, 19) + "Z", not_checked: notChecked };
    function finish() { out.reads = call.log.slice(); out.rpc_calls = call.log.length; return out; }

    if (detected.type === "tx") {
      out.kind = "tx";
      progress("transaction");
      var tx = await call("eth_getTransactionByHash", [detected.value]);
      if (!tx) { out.facts.found = false; nc("other EVM chains", "Only " + C.name + " was read for this result. A hash from another chain is not found here; use the chain buttons to read another."); return finish(); }
      var rc = null;
      try { rc = await call("eth_getTransactionReceipt", [detected.value]); } catch (e) { nc("receipt", "The receipt could not be read (" + errText(e) + ")."); }
      if (!rc && tx.blockNumber == null) nc("receipt", "The transaction is still pending, so there is no receipt yet.");
      Object.assign(out.facts, decodeTx(tx, rc, C.key));
      nc("calls into other contracts", "Calls this transaction made into other contracts are not traced; approval events in the receipt are read.");
      nc("simulation", "The transaction is read as it landed; it is not re-run.");
      return finish();
    }

    progress("account");
    var addr = detected.value;
    var code = await call("eth_getCode", [addr, "latest"]);
    var hex = String(code || "0x").toLowerCase();
    var bytes = Math.max(0, (hex.length - 2) / 2);
    try { out.facts.balance_wei = (big(await call("eth_getBalance", [addr, "latest"])) || 0n).toString(); }
    catch (e) { nc("ETH balance", "The ETH balance could not be read (" + errText(e) + ")."); }
    if (bytes === 0 || (hex.indexOf("0xef0100") === 0 && bytes === 23)) {
      out.kind = "wallet";
      out.facts.delegated_to = bytes === 23 ? "0x" + hex.slice(8, 48) : null;
      var dl = label(out.facts.delegated_to, C.key); out.facts.delegated_label = dl ? dl.name : null;
      try { out.facts.nonce = Number(big(await call("eth_getTransactionCount", [addr, "latest"]))); }
      catch (e) { nc("sent transactions", "The count of sent transactions could not be read (" + errText(e) + ")."); }
      nc("token holdings", "Token balances on " + C.name + " are not listed yet.");
      nc("wallet history", C.name + " does not list a wallet's past transactions here; only the count of sent transactions is read.");
      nc("known scam lists", "Not matched yet. Lists are added only after their licence terms are read.");
      return finish();
    }
    out.kind = "contract";
    progress("contract");
    if (!E || !E.inspect) throw new Error("The EVM Token Check engine did not load.");
    out.token_engine = { name: "evm-token-check (web)" };
    var logRange = null;
    function logCall(method, params) {
      if (method !== "eth_getLogs") return call(method, params);
      var f0 = parseInt(params[0].fromBlock, 16), t0 = parseInt(params[0].toBlock, 16);
      function go(from, tries) {
        var p = [Object.assign({}, params[0], { fromBlock: "0x" + from.toString(16) })];
        return call(method, p).then(function (v) { logRange = { from: from, to: t0 }; return v; }, function (e) {
          var span = t0 - from + 1;
          if (tries < 3 && span > 2 && /too large|too many|exceed|limit|data source returned an error/i.test(errText(e))) return go(t0 - Math.max(2, Math.floor(span / 4)) + 1, tries + 1);
          throw e;
        });
      }
      return go(f0, 0);
    }
    var rep = await E.inspect(logCall, addr, { chain: C, logWindow: C.logWindow || LOG_WINDOW });
    var ts = rep.transfer_log_sample;
    if (ts && logRange && logRange.from !== ts.from_block) {
      ts.from_block = logRange.from; ts.window_blocks_used = logRange.to - logRange.from + 1; ts.shortened = true;
      nc("transfer log sample (window)", "The " + ts.window_blocks_requested + "-block window on " + C.name + " was too large to pass on, so only the latest " + ts.window_blocks_used + " blocks were read. It is a small sample, not a complete holder set.");
    }
    out.facts.contract = rep;
    out.facts.is_token = !!(rep.erc20 && (rep.erc20.symbol || rep.erc20.total_supply));
    // Older OpenZeppelin (zos) proxies, such as USDC's FiatTokenProxy, keep the implementation in another slot.
    if (rep.eip1967 && !rep.eip1967.implementation) {
      try {
        var w = await call("eth_getStorageAt", [addr, ZOS_IMPL, "latest"]);
        var impl = addrFromWord(w);
        if (impl && !/^0x0{40}$/.test(impl)) {
          out.facts.legacy_proxy = { slot: "org.zeppelinos.proxy.implementation", implementation: impl };
          var ic = String(await call("eth_getCode", [impl, "latest"]) || "0x").toLowerCase();
          out.facts.legacy_proxy.selectors = scanHex(ic);
        }
      } catch (e) { nc("older proxy slot", "The zos implementation slot could not be read (" + errText(e) + ")."); }
    }
    var groups = {};
    (rep.not_checked || []).forEach(function (x) {
      var it = String(x.item);
      if (it === "owner" || it === "paused") return;                         // the owner and pause rules show these as info
      if (it === "multiplier_wad" || it === "paused_features") return;        // B20 stock-token reads; not this kind of contract
      if (it.indexOf("erc20.") === 0) { (groups.erc20 = groups.erc20 || []).push(it.slice(6)); return; }
      nc(NC_NAMES[it] || it, x.reason);
    });
    if (groups.erc20) nc("ERC-20 fields (" + groups.erc20.join(", ") + ")", "The contract did not answer these calls, so it may not be an ERC-20 token.");
    nc("source code", "Contract source is not read; only bytecode, storage slots and simple calls.");
    nc("sell test and liquidity", "Selling is not simulated and pools are not read on " + C.name + " yet.");
    nc("holder concentration", "No holder data source for " + C.name + " is switched on.");
    nc("known scam lists", "Not matched yet. Lists are added only after their licence terms are read.");
    return finish();
  }

  /** probe(detected, opts) -> { chains: [{ chain, status, reason? }], order }. Asks every supported chain, in parallel, whether the
   *  address holds code (status "contract"), has sent transactions ("active") or neither ("empty"), or whether the hash is a
   *  transaction there ("found" / "not_found"). A chain that could not be read is "unread" with a short reason; it never counts as empty. */
  async function probe(detected, opts) {
    opts = opts || {};
    var keys = opts.chains || ORDER;
    var rows = await Promise.all(keys.map(async function (k) {
      var row = { chain: k, name: CHAINS[k].name, status: "unread", reason: null };
      try {
        var call = Caller(relayUrl(CHAINS[k], Object.assign({}, opts, { rpcUrl: null })), opts.fetch);
        if (detected.type === "tx") {
          row.status = (await call("eth_getTransactionByHash", [detected.value])) ? "found" : "not_found";
        } else {
          var hex = String(await call("eth_getCode", [detected.value, "latest"]) || "0x").toLowerCase();
          var bytes = Math.max(0, (hex.length - 2) / 2);
          if (bytes > 0 && !(hex.indexOf("0xef0100") === 0 && bytes === 23)) { row.status = "contract"; row.code_bytes = bytes; }
          else {
            var n = big(await call("eth_getTransactionCount", [detected.value, "latest"]));
            if (n == null) throw new Error("no answer");
            row.status = n > 0n ? "active" : "empty";
            if (n > 0n) row.nonce = Number(n);
          }
        }
      } catch (e) { row.status = "unread"; row.reason = errText(e); }
      return row;
    }));
    return { chains: rows, order: keys.slice() };
  }

  /** pick(probeResult, wanted) -> chain key. A valid wanted chain wins; otherwise the first chain (in ORDER) that holds a contract,
   *  then the transaction, then an active wallet, then any chain that could be read; Base is the last resort (it needs no Worker). */
  function pick(pr, wanted) {
    if (wanted && CHAINS[wanted]) return wanted;
    var rows = (pr && pr.chains) || [];
    var by = {}; rows.forEach(function (r) { by[r.chain] = r; });
    var order = (pr && pr.order) || ORDER;
    var wantStatus = ["contract", "found", "active", "empty", "not_found"];
    for (var i = 0; i < wantStatus.length; i++) {
      for (var j = 0; j < order.length; j++) if (by[order[j]] && by[order[j]].status === wantStatus[i]) return order[j];
    }
    return "base";
  }

  return { BASE: BASE, CHAINS: CHAINS, ORDER: ORDER, probe: probe, pick: pick, ZOS_IMPL: ZOS_IMPL, scanHex: scanHex, READ_METHODS: READ_METHODS, SEL: SEL, TOPIC: TOPIC, UNLIMITED: UNLIMITED, Caller: Caller, decodeTx: decodeTx, inspect: inspect };
});
