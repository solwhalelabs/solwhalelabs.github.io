/*! SolWhale Labs Gas Fee Calculator engine (MIT). Read-only, no wallet, no signing, no price data.
 * What it reads: the network fee on Solana (getRecentPrioritizationFees, plus the rent for one token account) from
 * PublicNode's Solana RPC, and on Base (eth_gasPrice and eth_feeHistory) from Base's own RPC. Both reads go straight from the
 * visitor's browser. Nothing here asks a price source for anything: every amount is in the chain's own units (lamports and
 * SOL, wei, gwei and ETH). A fiat figure exists only if the visitor types their own price (see fiatText).
 * Ethereum and Robinhood Chain are read through the SolWhale Labs Worker (POST /v1/evm/rpc?chain=ethereum|robinhood),
 * which holds the provider key as a Worker secret and relays only these two fee reads; no key is in this file.
 * Works in a browser (window.SWLGas) and in node (module.exports). Pass { fetch } to use a stand-in network.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLGas = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SOLANA_RPC = "https://solana-rpc.publicnode.com";
  var LAMPORTS_PER_SIGNATURE = 5000;           // set by the Solana protocol; this page does not read it from the network
  var TOKEN_ACCOUNT_BYTES = 165;                // a classic SPL token account
  var FEE_BLOCKS = 10;                          // EVM: blocks of fee history read
  var PERCENTILES = [50, 75, 90];
  var LEVELS = [
    { key: "p50", pct: 50, name: "Median", short: "Median" },
    { key: "p75", pct: 75, name: "75th percentile", short: "75th" },
    { key: "p90", pct: 90, name: "90th percentile", short: "90th" }
  ];

  // Common actions and the size each is assumed to have. The visitor can change every number on the page.
  var SOLANA = {
    key: "solana", name: "Solana", unit: "SOL", decimals: 9, rpc: SOLANA_RPC, unitsName: "compute units", maxUnits: 1400000,
    actions: [
      { id: "transfer", name: "Send SOL", units: 300, hint: "A plain SOL transfer runs on about 150 compute units; 300 leaves some room." },
      { id: "token", name: "Send a token", units: 10000, hint: "A token transfer runs on a few thousand compute units; 10,000 leaves room." },
      { id: "swap", name: "Swap on a DEX", units: 300000, hint: "Swaps through an aggregator often ask for a limit between 150,000 and 400,000 compute units." }
    ]
  };
  var EVM_CHAINS = {
    base: {
      key: "base", name: "Base", id: 8453, unit: "ETH", decimals: 18, via: "browser", rpc: "https://mainnet.base.org", unitsName: "gas", maxUnits: 30000000,
      actions: [
        { id: "transfer", name: "Send ETH", units: 21000, hint: "A plain ETH transfer uses exactly 21,000 gas." },
        { id: "token", name: "Send a token", units: 65000, hint: "A token transfer often uses 45,000 to 65,000 gas." },
        { id: "swap", name: "Swap on a DEX", units: 180000, hint: "A swap through a DEX router often uses 120,000 to 250,000 gas." }
      ]
    },
    ethereum: {
      key: "ethereum", name: "Ethereum", id: 1, unit: "ETH", decimals: 18, via: "worker", unitsName: "gas", maxUnits: 30000000,
      actions: [
        { id: "transfer", name: "Send ETH", units: 21000, hint: "A plain ETH transfer uses exactly 21,000 gas." },
        { id: "token", name: "Send a token", units: 65000, hint: "A token transfer often uses 45,000 to 65,000 gas." },
        { id: "swap", name: "Swap on a DEX", units: 180000, hint: "A swap through a DEX router often uses 120,000 to 250,000 gas." }
      ]
    },
    robinhood: {
      key: "robinhood", name: "Robinhood Chain", id: 4663, unit: "ETH", decimals: 18, via: "worker", unitsName: "gas", maxUnits: 30000000,
      actions: [
        { id: "transfer", name: "Send ETH", units: 21000, hint: "A plain ETH transfer uses 21,000 gas for L2 execution. The L1 data fee is not included." },
        { id: "token", name: "Send a token", units: 65000, hint: "A token transfer often uses 45,000 to 65,000 gas for L2 execution. The L1 data fee is not included." },
        { id: "swap", name: "Swap on a DEX", units: 180000, hint: "A swap through a DEX router often uses 120,000 to 250,000 gas for L2 execution. The L1 data fee is not included." }
      ]
    }
  };
  var CHAINS = { solana: SOLANA, base: EVM_CHAINS.base, ethereum: EVM_CHAINS.ethereum, robinhood: EVM_CHAINS.robinhood };
  var ORDER = ["solana", "base", "ethereum", "robinhood"];
  // Must match CHECK_WORKER_BASE in assets/check/holders.js and this page's connect-src. No key is stored here.
  var WORKER_BASE = "https://check-api.solwhalelabs.com";

  // ---- small helpers -------------------------------------------------------------------------------
  function hostOf(url) { try { return new URL(url).hostname; } catch (e) { return ""; } }
  function toBig(v) { try { return BigInt(v); } catch (e) { return null; } }
  function hexBig(h) { return typeof h === "string" && /^0x[0-9a-fA-F]+$/.test(h) ? BigInt(h) : null; }
  function median(list) { var s = list.slice().sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }); return s[Math.floor((s.length - 1) / 2)]; }
  /** Nearest-rank percentile of an ascending list of numbers (p in 1..100). */
  function percentile(sorted, p) {
    if (!sorted.length) return null;
    var i = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length))) - 1;
    return sorted[i];
  }
  function errText(e) { return String((e && e.message) || e || "error").slice(0, 140); }

  /** One JSON-RPC caller with a fixed method list, a timeout and one retry after a 429. */
  function Caller(url, methods, fetchFn) {
    var id = 0, log = [];
    var f = fetchFn || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    function call(method, params) {
      if (methods.indexOf(method) < 0) return Promise.reject(new Error("Method not allowed: " + String(method).slice(0, 40)));
      if (!f) return Promise.reject(new Error("This browser cannot make the request."));
      var body = JSON.stringify({ jsonrpc: "2.0", id: ++id, method: method, params: params || [] });
      function attempt(n) {
        var ctl = typeof AbortController === "function" ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
        return f(url, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", body: body, signal: ctl ? ctl.signal : undefined })
          .then(function (r) {
            if (timer) clearTimeout(timer);
            if (r.status === 429 && n < 1) return new Promise(function (ok) { setTimeout(ok, 1200); }).then(function () { return attempt(n + 1); });
            if (!r.ok) throw new Error(r.status === 429 ? "The data source is busy (HTTP 429)" : "HTTP " + r.status);
            return r.json().then(function (j) {
              if (j && j.error) { var re = new Error(String(j.error.message || "RPC error").slice(0, 120)); re.rpc = true; throw re; }
              if (!j || !("result" in j)) throw new Error("The data source sent an answer this page could not read");
              return j.result;
            });
          }, function (e) { if (timer) clearTimeout(timer); throw new Error(e && e.name === "AbortError" ? "The data source took too long" : "The request failed or was blocked by the browser"); });
      }
      return attempt(0).then(function (v) { log.push({ method: method, ok: true }); return v; }, function (e) { log.push({ method: method, ok: false }); throw e; });
    }
    call.log = log;
    return call;
  }

  // ---- Solana --------------------------------------------------------------------------------------
  /** rows: the getRecentPrioritizationFees result, [{ slot, prioritizationFee }] in micro-lamports per compute unit. */
  function summarizePrioritization(rows) {
    var fees = [], slots = [];
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      if (r && Number.isInteger(r.prioritizationFee) && r.prioritizationFee >= 0) { fees.push(r.prioritizationFee); if (Number.isInteger(r.slot)) slots.push(r.slot); }
    });
    if (!fees.length) return null;
    fees.sort(function (a, b) { return a - b; });
    return {
      slots: fees.length,
      first_slot: slots.length ? Math.min.apply(null, slots) : null, last_slot: slots.length ? Math.max.apply(null, slots) : null,
      nonzero: fees.filter(function (x) { return x > 0; }).length,
      p50: percentile(fees, 50), p75: percentile(fees, 75), p90: percentile(fees, 90), max: fees[fees.length - 1]
    };
  }

  /** readSolana({ fetch, rpcUrl, account }) -> facts. account (optional) must already be a valid Solana address. */
  function readSolana(o) {
    o = o || {};
    var url = o.rpcUrl || SOLANA.rpc;
    var call = Caller(url, ["getRecentPrioritizationFees", "getMinimumBalanceForRentExemption"], o.fetch);
    var account = o.account ? String(o.account) : null;
    var fees = call("getRecentPrioritizationFees", account ? [[account]] : []);
    // The token-account rent is a side read: when it fails the page still shows the fee.
    var rent = call("getMinimumBalanceForRentExemption", [TOKEN_ACCOUNT_BYTES]).then(function (v) { return Number.isInteger(v) && v > 0 ? v : null; }, function () { return null; });
    return Promise.all([fees, rent]).then(function (r) {
      var s = summarizePrioritization(r[0]);
      if (!s) throw new Error("The data source sent no recent fee data");
      return Object.assign({ chain: "solana", name: SOLANA.name, account: account, base_lamports_per_signature: LAMPORTS_PER_SIGNATURE,
        token_account_rent_lamports: r[1], rpc_host: hostOf(url), rpc_calls: call.log.length, read_at: (o.now ? o.now() : Date.now()) }, s);
    });
  }

  /** estimateSolana(facts, levelKey, units) -> rows. units: { transfer: n, token: n, swap: n } (compute units; missing = the default). */
  function estimateSolana(facts, levelKey, units) {
    var price = BigInt(facts[levelKey] == null ? 0 : facts[levelKey]);           // micro-lamports per compute unit
    return SOLANA.actions.map(function (a) {
      var cu = clampUnits(units && units[a.id] != null ? units[a.id] : a.units, SOLANA.maxUnits);
      var priority = (price * BigInt(cu) + 999999n) / 1000000n;                  // rounded up to a whole lamport
      var base = BigInt(facts.base_lamports_per_signature);                      // one signature
      return { id: a.id, name: a.name, units: cu, base: base.toString(), tip: priority.toString(), total: (base + priority).toString() };
    });
  }

  // ---- EVM -----------------------------------------------------------------------------------------
  /** fh: the eth_feeHistory result. Returns the next block's base fee and, per percentile, the median tip over the blocks read. */
  function summarizeFeeHistory(fh) {
    if (!fh || !Array.isArray(fh.baseFeePerGas) || fh.baseFeePerGas.length < 2) return null;
    var bases = fh.baseFeePerGas.map(hexBig);
    if (bases.some(function (b) { return b === null; })) return null;
    var out = { blocks: bases.length - 1, base_fee_latest_wei: bases[bases.length - 2].toString(), base_fee_next_wei: bases[bases.length - 1].toString(), tips: null };
    var rw = Array.isArray(fh.reward) ? fh.reward : null;
    if (rw && rw.length) {
      var tips = {};
      var ok = PERCENTILES.every(function (p, i) {
        var col = rw.map(function (row) { return Array.isArray(row) ? hexBig(row[i]) : null; });
        if (col.some(function (x) { return x === null; })) return false;
        tips["p" + p] = median(col).toString();
        return true;
      });
      if (ok) out.tips = tips;
    }
    return out;
  }

  function evmUrl(c, o) {
    if (o.rpcUrl) return o.rpcUrl;
    if (c.via === "worker") {
      var b = String(o.workerBase != null ? o.workerBase : WORKER_BASE).replace(/\/+$/, "");
      if (!b) throw new Error("The lookup service for " + c.name + " is not set up.");
      return b + "/v1/evm/rpc?chain=" + c.key;
    }
    return c.rpc;
  }

  /** readEvm(chainKey, { fetch, rpcUrl, workerBase }) -> facts. */
  function readEvm(chainKey, o) {
    o = o || {};
    var c = EVM_CHAINS[chainKey];
    if (!c) return Promise.reject(new Error("Unknown chain: " + String(chainKey).slice(0, 20)));
    var url = evmUrl(c, o);
    var call = Caller(url, ["eth_gasPrice", "eth_feeHistory"], o.fetch);
    return Promise.all([call("eth_gasPrice", []), call("eth_feeHistory", ["0x" + FEE_BLOCKS.toString(16), "latest", PERCENTILES])]).then(function (r) {
      var gp = hexBig(r[0]);
      var s = summarizeFeeHistory(r[1]);
      if (gp === null || !s || !s.tips) throw new Error("The data source sent fee data this page could not read");
      return { chain: c.key, name: c.name, chain_id: c.id, blocks: s.blocks, base_fee_latest_wei: s.base_fee_latest_wei, base_fee_next_wei: s.base_fee_next_wei,
        gas_price_wei: gp.toString(), tip_p50_wei: s.tips.p50, tip_p75_wei: s.tips.p75, tip_p90_wei: s.tips.p90,
        rpc_host: hostOf(url), rpc_calls: call.log.length, read_at: (o.now ? o.now() : Date.now()) };
    });
  }

  /** estimateEvm(facts, levelKey, gas) -> rows. fee = gas x (next base fee + tip at the level), in wei. */
  function estimateEvm(facts, levelKey, gas) {
    var c = CHAINS[facts.chain];
    var tip = BigInt(facts["tip_" + levelKey + "_wei"] == null ? 0 : facts["tip_" + levelKey + "_wei"]);
    var base = BigInt(facts.base_fee_next_wei);
    return c.actions.map(function (a) {
      var g = clampUnits(gas && gas[a.id] != null ? gas[a.id] : a.units, c.maxUnits);
      return { id: a.id, name: a.name, units: g, base: (BigInt(g) * base).toString(), tip: (BigInt(g) * tip).toString(), total: (BigInt(g) * (base + tip)).toString() };
    });
  }

  function estimate(facts, levelKey, units) { return facts.chain === "solana" ? estimateSolana(facts, levelKey, units) : estimateEvm(facts, levelKey, units); }
  function read(chainKey, o) { return chainKey === "solana" ? readSolana(o) : readEvm(chainKey, o); }

  function clampUnits(v, max) {
    var n = typeof v === "number" ? v : Number(String(v).replace(/[,\s]/g, ""));
    if (!Number.isFinite(n)) return 0;
    return Math.min(max, Math.max(0, Math.floor(n)));
  }

  // ---- formatting ----------------------------------------------------------------------------------
  function group(intStr) { return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  /** fmtUnits("1260", 9) -> "0.00000126": exact for up to maxFrac places, rounded half up beyond that, trailing zeros dropped. */
  function fmtUnits(v, decimals, maxFrac) {
    var n = toBig(v); if (n === null) return "";
    var neg = n < 0n; if (neg) n = -n;
    var d = BigInt(decimals), unit = 10n ** d;
    var keep = maxFrac == null ? decimals : Math.min(maxFrac, decimals);
    if (keep < decimals) { var step = 10n ** BigInt(decimals - keep); n = ((n + step / 2n) / step) * step; }
    var whole = n / unit, frac = (n % unit).toString().padStart(decimals, "0").slice(0, keep).replace(/0+$/, "");
    return (neg ? "-" : "") + group(whole.toString()) + (frac ? "." + frac : "");
  }
  function fmtInt(v) { var n = toBig(v); return n === null ? "" : group(n.toString()); }
  /** wei -> gwei text, exact (a gwei has nine decimals). */
  function gwei(wei) { return fmtUnits(wei, 9); }
  function lamportsToSol(l) { return fmtUnits(l, 9); }
  /** An amount of the native coin in text, e.g. "0.000000126" ETH; tiny non-zero values read "less than ...". */
  function fmtNative(raw, decimals, maxFrac) {
    var n = toBig(raw); if (n === null) return "";
    var t = fmtUnits(raw, decimals, maxFrac);
    if (n > 0n && (t === "0" || t === "")) return "less than " + (maxFrac ? "0." + "0".repeat(maxFrac - 1) + "1" : "1");
    return t;
  }

  /** The visitor's own price for one coin, typed as a plain decimal. Returns a number or null. Nothing is fetched. */
  function parsePrice(s) {
    var t = String(s == null ? "" : s).trim();
    if (!/^(\d{1,12})(\.\d{1,12})?$/.test(t)) return null;
    var n = Number(t);
    return n > 0 && Number.isFinite(n) ? n : null;
  }
  /** fiatText(rawAmount, decimals, price) -> text such as "0.0012", or "" when there is no price. Two significant digits when small. */
  function fiatText(raw, decimals, price) {
    var p = typeof price === "number" ? price : parsePrice(price);
    var n = toBig(raw);
    if (p === null || n === null) return "";
    var v = Number(n) / Math.pow(10, decimals) * p;
    if (!Number.isFinite(v)) return "";
    if (v === 0) return "0";
    if (v >= 0.01) return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return v.toLocaleString("en-US", { maximumSignificantDigits: 2, maximumFractionDigits: 12 });
  }

  return {
    SOLANA: SOLANA, CHAINS: CHAINS, ORDER: ORDER, LEVELS: LEVELS, FEE_BLOCKS: FEE_BLOCKS, LAMPORTS_PER_SIGNATURE: LAMPORTS_PER_SIGNATURE,
    percentile: percentile, summarizePrioritization: summarizePrioritization, summarizeFeeHistory: summarizeFeeHistory,
    readSolana: readSolana, readEvm: readEvm, read: read, estimate: estimate, estimateSolana: estimateSolana, estimateEvm: estimateEvm,
    clampUnits: clampUnits, fmtUnits: fmtUnits, fmtInt: fmtInt, fmtNative: fmtNative, gwei: gwei, lamportsToSol: lamportsToSol,
    parsePrice: parsePrice, fiatText: fiatText, errText: errText
  };
});
