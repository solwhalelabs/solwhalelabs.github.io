/*! SolWhale Dust Sweeper chain reads v1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 *
 * Read calls to one Solana RPC endpoint from the browser (PublicNode on mainnet by default), plus
 * simulateTransaction, sendTransaction (only on the signTransaction wallet path) and status polling.
 * scan(owner) finds the wallet's token accounts (Token and Token-2022), reads their mints, names
 * and the few prices the site already reads, and classifies each account with SWLDustCore.
 * Shared by /dust-sweeper/ and the home page scan module; no state is kept between calls.
 */
(function (root, factory) {
  "use strict";
  var core = (typeof module === "object" && module.exports) ? require("./dust-core.js") : root.SWLDustCore;
  var api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLDustRpc = api;
})(typeof self !== "undefined" ? self : this, function (C) {
  "use strict";

  // Full-scan service: the SolWhale order worker's read-only proxy (POST /rpc/scan), which forwards only
  // getTokenAccountsByOwner (Token, Token-2022) and getMultipleAccounts to Helius with its server-side key.
  // The one place this URL is set. It accepts only the solwhalelabs.com and swl-preview.pages.dev origins.
  var SCAN_PROXY = "https://api.solwhalelabs.com/rpc/scan";
  var SCAN_PROXY_CHUNK = 100;     // the proxy accepts up to 100 accounts per getMultipleAccounts
  var ENDPOINTS = {
    // Mainnet: full scan through SCAN_PROXY. Everything else (and the quick scan if the proxy fails) uses
    // PublicNode, which answers getTokenAccountsByOwner only with a personal token, so it is never asked for it.
    mainnet: { url: "https://solana-rpc.publicnode.com", chain: "solana:mainnet", label: "PublicNode", indexed: false, scanProxy: SCAN_PROXY },
    devnet: { url: "https://api.devnet.solana.com", chain: "solana:devnet", label: "Solana devnet" },
    // Local test validator, reached only through the test server on the same origin (never on the live site).
    localnet: { url: "/__localnet-rpc", chain: "solana:localnet", label: "local test validator" }
  };
  var READ = { getTokenAccountsByOwner: 1, getMultipleAccounts: 1, getBalance: 1, getLatestBlockhash: 1,
    getSignaturesForAddress: 1, getTransaction: 1, getSignatureStatuses: 1, simulateTransaction: 1,
    getMinimumBalanceForRentExemption: 1, sendTransaction: 1 };
  var CHUNK = 10;                 // PublicNode accepts at most 10 accounts per getMultipleAccounts
  var HISTORY_LIMIT = 100;        // recent signatures read when the RPC does not list token accounts
  var USD_STABLES = { "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v": "USDC", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB": "USDT" };
  // SOL/USD from the same Raydium SOL/USDC pool vaults the checkout reads (assets/checkout/wallet-pay-core.js).
  var RAYDIUM_SOL_VAULT = "DQyrAcCrDXQ7NeoqGgDCZwBvWDcYmFCjSb9JtteuvPpz";
  var RAYDIUM_USDC_VAULT = "HLmqeL62xR1QoZ1HKKbXRrdN1p3phKpxRMb2VVopvBBz";
  // Widely held mints whose associated accounts are checked directly when the RPC does not list token accounts.
  var COMMON_MINTS = [
    ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "USD Coin"], ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "Tether USD"],
    ["So11111111111111111111111111111111111111112", "wSOL", "Wrapped SOL"], ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "Bonk", "Bonk"],
    ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "JUP", "Jupiter"], ["EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "WIF", "dogwifhat"],
    ["jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", "JTO", "Jito"], ["HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", "PYTH", "Pyth Network"],
    ["4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", "RAY", "Raydium"], ["mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", "mSOL", "Marinade staked SOL"],
    ["J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", "JitoSOL", "Jito staked SOL"], ["bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", "bSOL", "BlazeStake staked SOL"],
    ["7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", "POPCAT", "Popcat"], ["rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", "RENDER", "Render"],
    ["2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", "PENGU", "Pudgy Penguins"], ["6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", "TRUMP", "Official Trump"],
    ["orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", "ORCA", "Orca"], ["MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", "MEW", "cat in a dogs world"],
    ["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "PYUSD", "PayPal USD", "2022"]
  ];
  var KNOWN = {}; COMMON_MINTS.forEach(function (m) { KNOWN[m[0]] = { symbol: m[1], name: m[2] }; });

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // cluster: "mainnet" | "devnet" | "localnet"; customUrl: an https RPC URL the visitor typed (kept in memory only).
  function endpointFor(cluster, customUrl, hostname) {
    if (customUrl) {
      var u; try { u = new URL(customUrl); } catch (e) { throw C.DustError("That RPC URL is not a valid address."); }
      if (u.protocol !== "https:") throw C.DustError("The RPC URL must start with https://");
      return { url: u.href, chain: cluster === "devnet" ? "solana:devnet" : "solana:mainnet", label: u.hostname, custom: true, cluster: cluster || "mainnet", indexed: true };
    }
    if (cluster === "localnet" && !/^(localhost|127\.0\.0\.1)$/.test(hostname || "")) cluster = "mainnet";
    var e = ENDPOINTS[cluster] || ENDPOINTS.mainnet;
    return { url: e.url, chain: e.chain, label: e.label, custom: false, cluster: ENDPOINTS[cluster] ? cluster : "mainnet", indexed: e.indexed !== false,
      scanProxy: e.scanProxy || null };
  }
  function clusterFromSearch(search) {
    var m = /[?&]cluster=([a-z]+)/.exec(search || "");
    return m && (m[1] === "devnet" || m[1] === "localnet") ? m[1] : "mainnet";
  }

  function makeRpc(endpoint, fetchImpl) {
    var f = fetchImpl || (typeof fetch === "function" ? fetch.bind(typeof self !== "undefined" ? self : this) : null);
    function call(method, params, attempt) {
      if (!READ[method]) return Promise.reject(C.DustError("method not allowed: " + method));
      attempt = attempt || 0;
      var ctl = typeof AbortController === "function" ? new AbortController() : null;
      var t = ctl ? setTimeout(function () { ctl.abort(); }, endpoint.timeoutMs || 25000) : null;
      return f(endpoint.url, { method: "POST", headers: { "content-type": "application/json" }, credentials: "omit",
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params || [] }), signal: ctl ? ctl.signal : undefined })
        .then(function (r) {
          return r.text().then(function (txt) {
            var j = null; try { j = JSON.parse(txt); } catch (e) { /* not JSON */ }
            if (r.status === 429 && !endpoint.noRetry && attempt < 4) return sleep(600 * (attempt + 1)).then(function () { return call(method, params, attempt + 1); });
            if (j && j.error) { var er = C.DustError(j.error.message || "rpc error", "rpc"); er.rpcCode = j.error.code; er.httpStatus = r.status; er.data = j.error.data; throw er; }
            if (!r.ok) { var e2 = C.DustError("RPC answered HTTP " + r.status, "rpc-http"); e2.httpStatus = r.status; throw e2; }
            return j ? j.result : null;
          });
        })
        .finally(function () { if (t) clearTimeout(t); });
    }
    return { call: call, endpoint: endpoint, fetchImpl: f };
  }
  // The full-scan proxy as an rpc: no 429 retries (any failure means "use the quick scan now"), shorter timeout.
  function proxyRpc(rpc) {
    var u = rpc.endpoint.scanProxy;
    return u ? makeRpc({ url: u, chain: rpc.endpoint.chain, label: "SolWhale full scan", cluster: rpc.endpoint.cluster, noRetry: true, timeoutMs: 15000 }, rpc.fetchImpl) : null;
  }

  function chunks(a, n) { var out = []; for (var i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; }
  function pool(items, limit, fn) {
    var i = 0, out = new Array(items.length);
    function next() { if (i >= items.length) return Promise.resolve(); var k = i++; return fn(items[k], k).then(function (v) { out[k] = v; return next(); }); }
    var runners = []; for (var r = 0; r < Math.min(limit, items.length); r++) runners.push(next());
    return Promise.all(runners).then(function () { return out; });
  }
  function getAccounts(rpc, addrs, encoding) {
    return pool(chunks(addrs, CHUNK), 3, function (c) {
      return rpc.call("getMultipleAccounts", [c, { encoding: encoding || "jsonParsed", commitment: "confirmed" }]).then(function (r) { return r.value; });
    }).then(function (parts) { var out = []; parts.forEach(function (p) { out = out.concat(p); }); return out; });
  }
  // Through the proxy (100 per call) when the full scan used it; any chunk it fails falls back to the plain RPC.
  function getAccountsVia(proxy, rpc, addrs, encoding) {
    if (!proxy) return getAccounts(rpc, addrs, encoding);
    return pool(chunks(addrs, SCAN_PROXY_CHUNK), 2, function (c) {
      return proxy.call("getMultipleAccounts", [c, { encoding: encoding || "jsonParsed", commitment: "confirmed" }]).then(function (r) {
        if (!r || !Array.isArray(r.value) || r.value.length !== c.length) throw C.DustError("bad proxy answer");
        return r.value;
      }).catch(function () { return getAccounts(rpc, c, encoding); });
    }).then(function (parts) { var out = []; parts.forEach(function (p) { out = out.concat(p); }); return out; });
  }
  function byOwner(rpc, owner) {
    return Promise.all([C.PROGRAMS.TOKEN, C.PROGRAMS.TOKEN_2022].map(function (pid) {
      return rpc.call("getTokenAccountsByOwner", [owner, { programId: pid }, { encoding: "jsonParsed", commitment: "confirmed" }]);
    })).then(function (rs) {
      var out = []; rs.forEach(function (r) {
        if (!r || !Array.isArray(r.value)) throw C.DustError("bad token account list");
        out = out.concat(r.value);
      });
      return out;
    });
  }
  function failReason(e) {
    if (e && e.httpStatus === 429) return "busy";
    if (e && e.httpStatus === 403) return "refused";
    if (e && e.httpStatus >= 500) return "unavailable";
    if (e && e.httpStatus) return "refused";
    return "unreachable";
  }
  function isRefused(e) {
    var m = String((e && e.message) || "");
    return (e && (e.httpStatus === 403 || e.httpStatus === 401)) || /indexed|personal token|blocked|forbidden|not allowed|not supported|disabled|excluded/i.test(m);
  }

  // Token accounts owned by `owner`.
  //  - mainnet: full list through the scan proxy (method "full-proxy"); if the proxy fails for any reason
  //    (network, 403, 429, 5xx, a bad answer), the quick scan through PublicNode, marked fallback: true.
  //  - an RPC that answers getTokenAccountsByOwner (devnet, a custom URL): full list from it directly.
  //  - otherwise: common-mint associated accounts plus accounts seen in the wallet's recent transactions.
  function listTokenAccounts(rpc, owner, onStep) {
    var proxy = proxyRpc(rpc);
    if (proxy) {
      return byOwner(proxy, owner).then(function (out) {
        return { accounts: out, full: true, method: "full-proxy", proxy: proxy };
      }, function (e) {
        if (onStep) onStep("partial");
        return partialList(rpc, owner).then(function (l) { l.fallback = true; l.fallbackReason = failReason(e); return l; });
      });
    }
    if (rpc.endpoint.indexed === false) { if (onStep) onStep("partial"); return partialList(rpc, owner); }
    return byOwner(rpc, owner).then(function (out) {
      return { accounts: out, full: true, method: "getTokenAccountsByOwner" };
    }, function (e) {
      if (!isRefused(e)) throw e;
      if (onStep) onStep("partial");
      return partialList(rpc, owner);
    });
  }
  function partialList(rpc, owner) {
    var cand = {};
    var atas = Promise.all(COMMON_MINTS.map(function (m) {
      return C.associatedTokenAddress(owner, m[0], m[3] === "2022" ? C.PROGRAMS.TOKEN_2022 : C.PROGRAMS.TOKEN).then(function (a) { cand[a] = 1; });
    }));
    var hist = rpc.call("getSignaturesForAddress", [owner, { limit: HISTORY_LIMIT, commitment: "confirmed" }]).then(function (sigs) {
      sigs = (sigs || []).filter(function (s) { return !s.err; }).map(function (s) { return s.signature; });
      return pool(sigs, 4, function (sig) {
        return rpc.call("getTransaction", [sig, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]).then(function (tx) {
          if (!tx || !tx.meta) return;
          var keys = (tx.transaction.message.accountKeys || []).slice();
          var la = tx.meta.loadedAddresses; if (la) keys = keys.concat(la.writable || [], la.readonly || []);
          (tx.meta.preTokenBalances || []).concat(tx.meta.postTokenBalances || []).forEach(function (b) {
            if (b.owner === owner && keys[b.accountIndex]) cand[keys[b.accountIndex]] = 1;
          });
        }, function () { /* one unreadable transaction does not stop the scan */ });
      }).then(function () { return sigs.length; });
    }, function () { return 0; });
    return Promise.all([atas, hist]).then(function (r) {
      var addrs = Object.keys(cand);
      return getAccounts(rpc, addrs, "jsonParsed").then(function (vals) {
        var out = [];
        vals.forEach(function (v, i) {
          var p = v && v.data && v.data.parsed;
          if (v && (v.owner === C.PROGRAMS.TOKEN || v.owner === C.PROGRAMS.TOKEN_2022) && p && p.type === "account" && p.info.owner === owner)
            out.push({ pubkey: addrs[i], account: v });
        });
        return { accounts: out, full: false, method: "common-mints+recent-history", historyRead: r[1], candidates: addrs.length };
      });
    });
  }

  function extOf(list, name) { var x = (list || []).filter(function (e) { return e && e.extension === name; })[0]; return x ? (x.state || {}) : null; }

  function readMints(rpc, mints, proxy) {
    var info = {};
    return getAccountsVia(proxy, rpc, mints, "jsonParsed").then(function (vals) {
      vals.forEach(function (v, i) {
        var m = mints[i], p = v && v.data && v.data.parsed, inf = p && p.type === "mint" ? p.info : null;
        if (!inf) { info[m] = null; return; }
        var meta = extOf(inf.extensions, "tokenMetadata"), pause = extOf(inf.extensions, "pausableConfig");
        info[m] = { decimals: inf.decimals, supply: inf.supply, nonTransferable: !!extOf(inf.extensions, "nonTransferable"),
          paused: !!(pause && pause.paused), edition: false,
          name: (meta && meta.name) || (KNOWN[m] && KNOWN[m].name) || "", symbol: (meta && meta.symbol) || (KNOWN[m] && KNOWN[m].symbol) || "" };
      });
      // Metaplex names for mints without one, and the edition account for 0-decimal mints (NFT check).
      var need = mints.filter(function (m) { return info[m] && !info[m].name; });
      var nftish = mints.filter(function (m) { return info[m] && Number(info[m].decimals) === 0; });
      return Promise.all([Promise.all(need.map(C.metadataAddress)), Promise.all(nftish.map(C.editionAddress))]).then(function (pdas) {
        return Promise.all([getAccountsVia(proxy, rpc, pdas[0], "base64"), getAccountsVia(proxy, rpc, pdas[1], "base64")]).then(function (r) {
          r[0].forEach(function (v, i) {
            var ns = v && v.owner === C.PROGRAMS.METADATA ? C.parseMetadataNameSymbol(C.fromBase64(v.data[0])) : null;
            if (ns) { info[need[i]].name = ns.name; info[need[i]].symbol = ns.symbol; }
          });
          r[1].forEach(function (v, i) {
            if (v && v.owner === C.PROGRAMS.METADATA && C.isEditionAccount(C.fromBase64(v.data[0]))) info[nftish[i]].edition = true;
          });
          return info;
        });
      });
    });
  }

  function solUsd(rpc) {
    return getAccounts(rpc, [RAYDIUM_SOL_VAULT, RAYDIUM_USDC_VAULT], "jsonParsed").then(function (v) {
      var s = Number(v[0].data.parsed.info.tokenAmount.uiAmountString), u = Number(v[1].data.parsed.info.tokenAmount.uiAmountString);
      return s > 0 && u > 0 ? u / s : null;
    }).catch(function () { return null; });
  }
  function priceFor(mint, cluster, sol) {
    if (cluster !== "mainnet") return null;
    if (USD_STABLES[mint]) return 1;
    if (mint === C.NATIVE_MINT && sol) return sol;
    return null;
  }

  // Full scan. Returns { owner, items, full, method, salesLamports, solUsd, totals }.
  function scan(rpc, owner, opts) {
    opts = opts || {};
    if (!C.isPubkey(owner)) return Promise.reject(C.DustError("not a Solana address"));
    var step = opts.onStep || function () {};
    var cluster = rpc.endpoint.cluster || "mainnet";
    step("accounts");
    return listTokenAccounts(rpc, owner, step).then(function (list) {
      var mints = []; list.accounts.forEach(function (a) { var m = a.account.data.parsed.info.mint; if (mints.indexOf(m) < 0) mints.push(m); });
      step("mints");
      return Promise.all([
        mints.length ? readMints(rpc, mints, list.proxy || null) : Promise.resolve({}),
        cluster === "mainnet" ? solUsd(rpc) : Promise.resolve(null),
        rpc.call("getBalance", [C.SALES_SOL, { commitment: "confirmed" }]).then(function (r) { return BigInt(r.value); }, function () { return null; }),
        rpc.call("getMinimumBalanceForRentExemption", [0]).then(function (v) { return typeof v === "number" && v > 0 ? BigInt(v) : null; }, function () { return null; })
      ]).then(function (r) {
        var mi = r[0], sol = r[1];
        var items = list.accounts.map(function (a) {
          var m = a.account.data.parsed.info.mint;
          return C.classify(a, owner, mi[m] || null, priceFor(m, cluster, sol));
        });
        var order = { empty: 0, wsol: 1, dust: 2, balance: 3, nft: 4, blocked: 5 };
        items.sort(function (x, y) { return (order[x.group] - order[y.group]) || (x.lamports < y.lamports ? 1 : x.lamports > y.lamports ? -1 : 0); });
        return { owner: owner, items: items, full: list.full, method: list.method, historyRead: list.historyRead || 0,
          fallback: !!list.fallback, fallbackReason: list.fallbackReason || null,
          salesLamports: r[2], rentFloor: r[3], solUsd: sol, totals: totals(items) };
      });
    });
  }
  // "You can reclaim X SOL": rent from every account that can be closed without a burn (empty accounts and empty wrapped SOL).
  function totals(items) {
    var emptyRent = 0n, emptyCount = 0, dustRent = 0n, dustCount = 0;
    items.forEach(function (it) {
      if (!it.closable) return;
      if (!it.needsBurn && !(it.isNative && it.amountRaw > 0n)) { emptyRent += it.lamports; emptyCount++; }
      else if (it.group === "dust") { dustRent += it.lamports; dustCount++; }
    });
    return { emptyRent: emptyRent, emptyCount: emptyCount, dustRent: dustRent, dustCount: dustCount };
  }

  // simulateTransaction with signature checks off and a fresh blockhash; also reads the owner's and Sales' balances after.
  function simulate(rpc, message, owner) {
    var tx = C.serializeUnsigned(message);
    return rpc.call("getMultipleAccounts", [[owner, C.SALES_SOL], { encoding: "base64", commitment: "confirmed" }]).then(function (pre) {
      return rpc.call("simulateTransaction", [C.toBase64(tx), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true,
        commitment: "confirmed", accounts: { encoding: "base64", addresses: [owner, C.SALES_SOL] } }]).then(function (r) {
        var v = r.value || {}, before = pre.value.map(function (a) { return a ? BigInt(a.lamports) : 0n; });
        var after = (v.accounts || []).map(function (a) { return a ? BigInt(a.lamports) : 0n; });
        return { err: v.err || null, logs: v.logs || [], unitsConsumed: v.unitsConsumed || null,
          ownerDelta: after.length ? after[0] - before[0] : null, salesDelta: after.length ? after[1] - before[1] : null };
      });
    });
  }
  // Last check before a wallet prompt: the fresh-blockhash rebuild must equal the simulated message apart from the
  // blockhash, and a new simulation against current chain state must pass. Throws a DustError (nothing is sent) otherwise.
  function recheck(rpc, simulatedMessage, freshMessage, owner) {
    if (!C.sameExceptBlockhash(simulatedMessage, freshMessage))
      return Promise.reject(C.DustError("The transaction changed after the check. Nothing was sent. Check transactions again.", "changed"));
    return simulate(rpc, freshMessage, owner).then(function (s) {
      if (s.err) throw C.DustError("The last check before signing failed (" + JSON.stringify(s.err) + "). Nothing was sent. Scan again.", "resim-failed");
      return s;
    }, function (e) {
      throw C.DustError("The last check before signing could not run (" + (e && e.message ? e.message : "no answer") + "). Nothing was sent. Try again.", "resim-failed");
    });
  }
  function confirm(rpc, sig, timeoutMs) {
    var until = Date.now() + (timeoutMs || 90000);
    function poll() {
      return rpc.call("getSignatureStatuses", [[sig], { searchTransactionHistory: false }]).then(function (r) {
        var s = r && r.value && r.value[0];
        if (s && s.err) { var e = C.DustError("Transaction failed on chain: " + JSON.stringify(s.err), "tx-failed"); e.txErr = s.err; throw e; }
        if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return s;
        if (Date.now() > until) throw C.DustError("Not confirmed yet. Check the transaction link before trying again.", "timeout");
        return sleep(1500).then(poll);
      });
    }
    return poll();
  }

  return { ENDPOINTS: ENDPOINTS, SCAN_PROXY: SCAN_PROXY, COMMON_MINTS: COMMON_MINTS, endpointFor: endpointFor, clusterFromSearch: clusterFromSearch,
    makeRpc: makeRpc, scan: scan, totals: totals, simulate: simulate, recheck: recheck, confirm: confirm, isRefused: isRefused,
    listTokenAccounts: listTokenAccounts, readMints: readMints, priceFor: priceFor };
});
