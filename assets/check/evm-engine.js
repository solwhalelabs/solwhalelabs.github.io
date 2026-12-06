/*! SolWhale Labs Check: Base (EVM) engine (MIT). Read-only.
 * Contracts are read by the EVM Token Check engine (window.SWLEvmCheck, /assets/evm-token-check/etc-core.js), with the
 * Base chain entry from /assets/wallet-detect.js. This file adds the reads that engine does not make: whether an
 * address holds code (and EIP-7702 delegation), an account's ETH balance and nonce, and one transaction with its receipt.
 * Network: only the read methods in READ_METHODS, sent to the Base RPC from the visitor's browser. No wallet, no signing.
 * Works in a browser (window.SWLCheckEvm) and in node (module.exports is the factory; pass deps).
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory;
  else root.SWLCheckEvm = factory({ Evm: root.SWLEvmCheck, Chains: root.SWLWalletDetect && root.SWLWalletDetect.CHAINS, Labels: root.SWLCheckLabels });
})(typeof globalThis !== "undefined" ? globalThis : this, function (deps) {
  "use strict";
  var E = deps.Evm, Labels = deps.Labels;
  var BASE = (deps.Chains && deps.Chains.base) || { key: "base", id: 8453, name: "Base", rpc: "https://mainnet.base.org", explorer: "https://basescan.org" };
  var READ_METHODS = ["eth_chainId", "eth_getCode", "eth_call", "eth_getStorageAt", "eth_blockNumber", "eth_getLogs",
    "eth_getBalance", "eth_getTransactionCount", "eth_getTransactionByHash", "eth_getTransactionReceipt"];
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
            if (!r.ok) throw new Error("HTTP " + r.status);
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
  function label(a) { return Labels ? Labels.get("base", a) : null; }

  function decodeTx(tx, rc) {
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
    var tl = label(f.to); f.to_label = tl ? tl.name : null;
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

  /** inspect(detected, opts) -> facts. opts: { fetch, now, onProgress, rpcUrl } */
  async function inspect(detected, opts) {
    opts = opts || {};
    var call = Caller(opts.rpcUrl || BASE.rpc, opts.fetch);
    var now = opts.now || new Date();
    var progress = opts.onProgress || function () {};
    var notChecked = [];
    function nc(check, reason) { notChecked.push({ check: check, reason: reason }); }
    var host; try { host = new URL(opts.rpcUrl || BASE.rpc).hostname; } catch (e) { host = null; }
    var out = { chain: "base", chain_name: BASE.name, chain_id: BASE.id, input: detected.value, input_type: detected.type, kind: null,
      label: label(detected.value), facts: {}, rpc_host: host, generated_at: now.toISOString().slice(0, 19) + "Z", not_checked: notChecked };
    function finish() { out.reads = call.log.slice(); out.rpc_calls = call.log.length; return out; }

    if (detected.type === "tx") {
      out.kind = "tx";
      progress("transaction");
      var tx = await call("eth_getTransactionByHash", [detected.value]);
      if (!tx) { out.facts.found = false; nc("other EVM chains", "Only Base was searched. A hash from another chain is not found here."); return finish(); }
      var rc = null;
      try { rc = await call("eth_getTransactionReceipt", [detected.value]); } catch (e) { nc("receipt", "The receipt could not be read (" + errText(e) + ")."); }
      if (!rc && tx.blockNumber == null) nc("receipt", "The transaction is still pending, so there is no receipt yet.");
      Object.assign(out.facts, decodeTx(tx, rc));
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
      var dl = label(out.facts.delegated_to); out.facts.delegated_label = dl ? dl.name : null;
      try { out.facts.nonce = Number(big(await call("eth_getTransactionCount", [addr, "latest"]))); }
      catch (e) { nc("sent transactions", "The count of sent transactions could not be read (" + errText(e) + ")."); }
      nc("token holdings", "Token balances on Base are not listed yet.");
      nc("wallet history", "Base does not list a wallet's past transactions here; only the count of sent transactions is read.");
      nc("known scam lists", "Not matched yet. Lists are added only after their licence terms are read.");
      return finish();
    }
    out.kind = "contract";
    progress("contract");
    if (!E || !E.inspect) throw new Error("The EVM Token Check engine did not load.");
    out.token_engine = { name: "evm-token-check (web)" };
    var rep = await E.inspect(call, addr, { chain: BASE, logWindow: LOG_WINDOW });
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
    nc("sell test and liquidity", "Selling is not simulated and pools are not read on Base yet.");
    nc("holder concentration", "No holder data source for Base is switched on.");
    nc("known scam lists", "Not matched yet. Lists are added only after their licence terms are read.");
    return finish();
  }

  return { BASE: BASE, ZOS_IMPL: ZOS_IMPL, scanHex: scanHex, READ_METHODS: READ_METHODS, SEL: SEL, TOPIC: TOPIC, UNLIMITED: UNLIMITED, Caller: Caller, decodeTx: decodeTx, inspect: inspect };
});
