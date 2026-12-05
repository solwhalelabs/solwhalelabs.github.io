/*! SolWhale Labs EVM Token Check (web) core 1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 *
 * A browser port of the read-only checks in the evm-token-check CLI (github.com/solwhalelabs/evm-token-check,
 * evm_token_check/checks.py, constants.py, abi.py and the B20 reads in stocks.py). Pure functions: the page
 * passes in a call(method, params) function that reads through the connected wallet or a chain RPC.
 * Only read methods are sent: eth_chainId, eth_getCode, eth_call, eth_getStorageAt, eth_blockNumber, eth_getLogs.
 * The report lists facts read at one moment. It does not rate a token or give a verdict.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLEvmCheck = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var ZERO = "0x" + "00".repeat(20);
  var SEL = {
    name: "0x06fdde03", symbol: "0x95d89b41", decimals: "0x313ce567", totalSupply: "0x18160ddd", owner: "0x8da5cb5b",
    paused: "0x5c975abb",                 // paused()          (OpenZeppelin Pausable)
    multiplier: "0x1b3ed722",             // multiplier()      (B20 asset, WAD-scaled)
    pausedFeatures: "0xde9997e3"          // pausedFeatures()  (B20)
  };
  var TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  var EIP1967_IMPL = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
  var EIP1967_ADMIN = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
  var PAUSABLE_FEATURES = { 0: "TRANSFER", 1: "MINT", 2: "BURN", 3: "SEIZE" };
  // Same groups and selectors as the CLI's SELECTOR_GROUPS.
  var SELECTOR_GROUPS = [
    ["mint", [["mint(address,uint256)", "0x40c10f19"], ["mint(uint256)", "0xa0712d68"], ["mintTo(address,uint256)", "0x449a52f8"]]],
    ["pause", [["pause()", "0x8456cb59"], ["unpause()", "0x3f4ba83a"], ["paused()", "0x5c975abb"]]],
    ["blacklist", [["blacklist(address)", "0xf9f92be4"], ["unBlacklist(address)", "0x1a895266"], ["isBlacklisted(address)", "0xfe575a87"],
      ["addBlackList(address)", "0x0ecb93c0"], ["removeBlackList(address)", "0xe4997dc5"], ["getBlackListStatus(address)", "0x59bf1abe"],
      ["addToBlacklist(address)", "0x44337ea1"], ["removeFromBlacklist(address)", "0x537df3b6"], ["blacklisted(address)", "0xdbac26e9"]]]
  ];
  var SELECTOR_NOTE = "Selector present in bytecode, not proof the function is callable today.";
  var SAMPLE_LABEL = "Sample of Transfer logs in a bounded block window. Not a complete holder set.";
  var DEFAULT_LOG_WINDOW = 2000, MAX_LOG_WINDOW = 10000;
  var DISCLAIMER = "This page reports facts read from on-chain data at one moment in time. It does not rate a contract or issue a verdict. It is not a professional review.";

  // ---------- validation and text ----------
  function normalizeAddress(v) {
    var t = String(v == null ? "" : v).trim();
    if (!/^0[xX]/.test(t)) throw new Error("Enter a contract address that starts with 0x.");
    var raw = t.slice(2);
    if (raw.length !== 40) throw new Error("A contract address is 0x plus 40 hex characters.");
    if (!/^[0-9a-fA-F]{40}$/.test(raw)) throw new Error("The address has characters that are not hex (0-9, a-f).");
    return "0x" + raw.toLowerCase();
  }
  function parseLogWindow(v) {
    var t = String(v == null ? "" : v).trim();
    if (t === "") return DEFAULT_LOG_WINDOW;
    if (!/^\d{1,6}$/.test(t)) throw new Error("The block window must be a whole number.");
    var n = Number(t);
    if (n < 1 || n > MAX_LOG_WINDOW) throw new Error("The block window must be between 1 and " + MAX_LOG_WINDOW + ".");
    return n;
  }
  // HTML escaping for any string placed in markup (the page itself renders with textContent).
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"'`]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" }[c];
    });
  }
  // Token names and symbols are set by whoever deployed the contract. Show control and bidi characters as
  // visible escapes (as the CLI's _esc does) so a name cannot reorder or hide the text around it.
  function displayText(s, max) {
    var t = String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g, function (c) {
      var n = c.charCodeAt(0); return n < 256 ? "\\x" + ("0" + n.toString(16)).slice(-2) : "\\u" + ("000" + n.toString(16)).slice(-4);
    });
    max = max || 120;
    return t.length > max ? t.slice(0, max) + "\u2026" : t;
  }

  // ---------- ABI decoding (mirrors abi.py) ----------
  function hexToBytes(h) {
    if (h == null) return new Uint8Array(0);
    if (typeof h !== "string") throw new Error("expected hex data");
    var t = /^0[xX]/.test(h) ? h.slice(2) : h;
    if (t.length % 2) t = "0" + t;
    if (!/^[0-9a-fA-F]*$/.test(t)) throw new Error("invalid hex data");
    var out = new Uint8Array(t.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(t.substr(i * 2, 2), 16);
    return out;
  }
  function bytesToHex(b) { var s = "0x"; for (var i = 0; i < b.length; i++) s += ("0" + b[i].toString(16)).slice(-2); return s; }
  function word(b, i) { var w = new Uint8Array(32); var s = b.subarray(i, i + 32); w.set(s, 32 - s.length); return w; }
  function padWord(b) { if (b.length >= 32) return b.subarray(0, 32); var w = new Uint8Array(32); w.set(b, 32 - b.length); return w; }
  function toBig(b) { var n = 0n; for (var i = 0; i < b.length; i++) n = (n << 8n) | BigInt(b[i]); return n; }
  function decodeUint(b) { if (!b.length) throw new Error("empty uint"); return toBig(padWord(b)); }
  function decodeAddress(b) { if (!b.length) throw new Error("empty address"); return bytesToHex(padWord(b).subarray(12, 32)); }
  function utf8(b) { try { return new TextDecoder("utf-8", { fatal: false }).decode(b); } catch (_) { return String.fromCharCode.apply(null, b); } }
  function b32text(w) { var e = w.length; while (e > 0 && w[e - 1] === 0) e--; return utf8(w.subarray(0, e)); }
  function decodeString(b) {
    if (!b.length) throw new Error("empty string");
    if (b.length < 32) throw new Error("string return is too short");
    if (b.length === 32) return b32text(b);
    var off = toBig(b.subarray(0, 32));
    if (off === 0n || off + 32n > BigInt(b.length)) return b32text(b.subarray(0, 32));
    var o = Number(off), len = toBig(b.subarray(o, o + 32));
    if (BigInt(o) + 32n + len > BigInt(b.length)) throw new Error("truncated ABI string");
    return utf8(b.subarray(o + 32, o + 32 + Number(len)));
  }
  function decodeUintArray(b) {
    if (b.length < 64) throw new Error("array return is too short");
    var off = toBig(b.subarray(0, 32));
    if (off + 32n > BigInt(b.length)) throw new Error("array return is malformed");
    var o = Number(off), len = toBig(b.subarray(o, o + 32));
    if (len > 256n || BigInt(o) + 32n + 32n * len > BigInt(b.length)) throw new Error("array return is malformed");
    var out = []; for (var i = 0; i < Number(len); i++) out.push(toBig(word(b, o + 32 + 32 * i)));
    return out;
  }
  function parseQuantity(v) {
    if (typeof v === "number" && Number.isFinite(v)) return BigInt(Math.trunc(v));
    if (typeof v === "string" && /^0x[0-9a-fA-F]+$/.test(v.trim())) return BigInt(v.trim());
    if (typeof v === "string" && /^\d+$/.test(v.trim())) return BigInt(v.trim());
    throw new Error("expected an integer or hex string");
  }
  function isZero(a) { return String(a).toLowerCase() === ZERO; }
  function storageAddress(res) {
    var b = hexToBytes(res); if (!b.length) return null;
    var a = bytesToHex(padWord(b).subarray(12, 32)); return isZero(a) ? null : a;
  }
  function topicAddress(t) {
    if (typeof t !== "string") return null;
    var b; try { b = hexToBytes(t); } catch (_) { return null; }
    if (b.length < 20) return null;
    return bytesToHex(padWord(b).subarray(12, 32));
  }
  function contains(hay, needle) {
    outer: for (var i = 0; i + needle.length <= hay.length; i++) {
      for (var j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
      return true;
    }
    return false;
  }
  // Format a raw integer amount with `decimals` places, grouped, for display only.
  function formatUnits(raw, decimals) {
    var s = BigInt(raw).toString(), d = Number(decimals);
    if (!Number.isInteger(d) || d < 0 || d > 77) return s;
    var whole = s.length > d ? s.slice(0, s.length - d) : "0";
    var frac = d ? (s.length > d ? s.slice(s.length - d) : "0".repeat(d - s.length) + s).replace(/0+$/, "") : "";
    whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return frac ? whole + "." + frac : whole;
  }
  function msg(e) { return String((e && e.message) || e || "error").slice(0, 160); }

  // ---------- the checks (mirrors checks.inspect) ----------
  // call(method, params) -> Promise of the JSON-RPC result. opts: { chain: CHAINS entry, logWindow }
  function inspect(call, address, opts) {
    opts = opts || {};
    var addr = normalizeAddress(address);
    var chainInfo = opts.chain || null;
    var warnings = [], notChecked = [];
    var nc = function (item, reason) { notChecked.push({ item: item, reason: reason }); };
    var ethCall = function (sel) { return Promise.resolve(call("eth_call", [{ to: addr, data: sel }, "latest"])).then(hexToBytes); };
    var report = { address: addr, chain: { key: chainInfo ? chainInfo.key : null, name: chainInfo ? chainInfo.name : null,
      expected_chain_id: chainInfo ? chainInfo.id : null, reported_chain_id: null, mismatch: false },
      bytecode: { present: null, size_bytes: null }, erc20: { name: null, symbol: null, decimals: null, total_supply: null },
      owner: { answered: false, address: null, is_zero_address: null }, paused: { answered: false, value: null },
      b20: { multiplier_wad: null, paused_features: null }, eip1967: { implementation: null, admin: null },
      selectors: [], transfer_log_sample: null, warnings: warnings, not_checked: notChecked, notes: [DISCLAIMER] };
    var code = null, implCode = null;

    function field(key, sel, dec, label, target) {
      return ethCall(sel).then(function (b) { if (!b.length) throw new Error("empty result"); (target || report.erc20)[key] = dec(b); },
        function (e) { throw e; }).then(null, function (e) { nc((target ? "" : "erc20.") + key, label + " could not be read (" + msg(e) + ")"); });
    }

    return Promise.resolve(call("eth_chainId", [])).then(function (raw) {
      var rep = Number(parseQuantity(raw));
      report.chain.reported_chain_id = rep;
      if (chainInfo && rep !== chainInfo.id) {
        report.chain.mismatch = true;
        warnings.push("eth_chainId reported " + rep + ", which does not match the chosen chain (" + chainInfo.name + ", expected " + chainInfo.id + ").");
      }
    }, function (e) { nc("chain_id", "eth_chainId could not be read (" + msg(e) + ")"); })
    .then(function () { return call("eth_getCode", [addr, "latest"]); })
    .then(function (r) { code = hexToBytes(r); var present = code.length > 0 && !(code.length === 1 && code[0] === 0);
      report.bytecode = { present: present, size_bytes: present ? code.length : 0 }; if (!present) code = null; },
      function (e) { nc("bytecode", "eth_getCode could not be read (" + msg(e) + ")"); })
    .then(function () {
      if (report.bytecode.present !== true) {
        var why = report.bytecode.present === false ? "no bytecode at this address" : "bytecode could not be read";
        ["erc20", "owner", "eip1967", "selectors"].forEach(function (k) { nc(k, why); });
        return;
      }
      return field("name", SEL.name, decodeString, "name()")
        .then(function () { return field("symbol", SEL.symbol, decodeString, "symbol()"); })
        .then(function () { return field("decimals", SEL.decimals, function (b) { var v = decodeUint(b); if (v > 255n) throw new Error("decimals value " + v + " does not fit in uint8"); return Number(v); }, "decimals()"); })
        .then(function () { return field("total_supply", SEL.totalSupply, function (b) { return decodeUint(b).toString(); }, "totalSupply()"); })
        .then(function () { return ethCall(SEL.owner).then(function (b) { if (!b.length) throw new Error("empty result");
          var o = decodeAddress(b); report.owner = { answered: true, address: o, is_zero_address: isZero(o) }; },
          function (e) { throw e; }).then(null, function (e) { nc("owner", "owner() could not be read (" + msg(e) + ")"); }); })
        .then(function () { return ethCall(SEL.paused).then(function (b) { if (!b.length) throw new Error("empty result");
          var v = decodeUint(b); if (v > 1n) throw new Error("not a bool"); report.paused = { answered: true, value: v === 1n }; })
          .then(null, function (e) { nc("paused", "paused() could not be read (" + msg(e) + ")"); }); })
        .then(function () { return field("multiplier_wad", SEL.multiplier, function (b) { return decodeUint(b).toString(); }, "multiplier() (B20)", report.b20); })
        .then(function () { return ethCall(SEL.pausedFeatures).then(function (b) { var v = decodeUintArray(b);
          report.b20.paused_features = v.map(function (n) { return PAUSABLE_FEATURES[Number(n)] || ("unknown(" + n + ")"); }); })
          .then(null, function (e) { nc("paused_features", "pausedFeatures() (B20) could not be read (" + msg(e) + ")"); }); })
        .then(function () { return Promise.resolve(call("eth_getStorageAt", [addr, EIP1967_IMPL, "latest"])).then(function (r) { report.eip1967.implementation = storageAddress(r); },
          function (e) { nc("eip1967.implementation", "EIP-1967 implementation slot could not be read (" + msg(e) + ")"); }); })
        .then(function () { return Promise.resolve(call("eth_getStorageAt", [addr, EIP1967_ADMIN, "latest"])).then(function (r) { report.eip1967.admin = storageAddress(r); },
          function (e) { nc("eip1967.admin", "EIP-1967 admin slot could not be read (" + msg(e) + ")"); }); })
        .then(function () { if (!report.eip1967.implementation) return;
          return Promise.resolve(call("eth_getCode", [report.eip1967.implementation, "latest"])).then(function (r) { implCode = hexToBytes(r); },
            function (e) { nc("eip1967.implementation_code", "eth_getCode could not be read (" + msg(e) + ")"); }); })
        .then(function () { report.selectors = scanSelectors(code, implCode); });
    })
    .then(function () { return transferSample(call, addr, opts.logWindow == null ? DEFAULT_LOG_WINDOW : opts.logWindow, nc); })
    .then(function (s) { report.transfer_log_sample = s; return report; });
  }

  function scanSelectors(code, impl) {
    var rows = [];
    SELECTOR_GROUPS.forEach(function (g) {
      g[1].forEach(function (sig) {
        var needle = hexToBytes(sig[1]), found = [];
        if (code && contains(code, needle)) found.push("address");
        if (impl && contains(impl, needle)) found.push("implementation");
        rows.push({ group: g[0], signature: sig[0], selector: sig[1], present_in_bytecode: found.length > 0, found_in: found, note: SELECTOR_NOTE });
      });
    });
    return rows;
  }

  function transferSample(call, addr, win, nc) {
    if (!(win >= 1)) { nc("transfer_log_sample", "log window must be at least 1 block"); return Promise.resolve(null); }
    var latest;
    return Promise.resolve(call("eth_blockNumber", [])).then(function (r) { latest = Number(parseQuantity(r)); }, function (e) {
      nc("transfer_log_sample", "eth_blockNumber could not be read, so the log window was not fetched (" + msg(e) + ")"); latest = null; })
    .then(function () {
      if (latest == null) return null;
      var from = Math.max(0, latest - win + 1);
      return Promise.resolve(call("eth_getLogs", [{ fromBlock: "0x" + from.toString(16), toBlock: "0x" + latest.toString(16), address: addr, topics: [TRANSFER_TOPIC] }]))
        .then(function (logs) {
          if (logs == null) logs = [];
          if (!Array.isArray(logs)) { nc("transfer_log_sample", "eth_getLogs returned an unexpected result"); return null; }
          var f = {}, t = {};
          logs.forEach(function (e) { var tp = (e && e.topics) || []; if (tp.length >= 3) { var a = topicAddress(tp[1]), b = topicAddress(tp[2]); if (a) f[a] = 1; if (b) t[b] = 1; } });
          return { label: SAMPLE_LABEL, from_block: from, to_block: latest, window_blocks_requested: win, window_blocks_used: latest - from + 1,
            log_count: logs.length, unique_from: Object.keys(f).length, unique_to: Object.keys(t).length };
        }, function (e) { nc("transfer_log_sample", "eth_getLogs for Transfer in blocks " + from + "\u2013" + latest + " could not be read (" + msg(e) + ")"); return null; });
    });
  }

  // ---------- JSON-RPC over HTTPS (when no wallet is connected) ----------
  var HTTP_METHODS = ["eth_chainId", "eth_getCode", "eth_call", "eth_getStorageAt", "eth_blockNumber", "eth_getLogs"];
  function httpCaller(url, fetchFn, timeoutMs) {
    if (!/^https:\/\/[a-z0-9.-]+(\/[A-Za-z0-9._~\/-]*)?$/.test(url)) throw new Error("RPC URL must be https.");
    var id = 0;
    return function (method, params) {
      if (HTTP_METHODS.indexOf(method) < 0) return Promise.reject(new Error("Method not allowed: " + String(method).slice(0, 40)));
      var body = JSON.stringify({ jsonrpc: "2.0", id: ++id, method: method, params: params || [] });
      // Rate-limited RPCs answer 429; wait and retry twice (0.8 s, then 1.6 s) before reporting it.
      function attempt(n) {
        var ctl = typeof AbortController === "function" ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { ctl.abort(); }, timeoutMs || 20000) : null;
        return fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit", referrerPolicy: "no-referrer",
          body: body, signal: ctl ? ctl.signal : undefined })
          .then(function (r) {
            if (timer) clearTimeout(timer);
            if (r.status === 429 && n < 2) return new Promise(function (ok) { setTimeout(ok, 800 * (n + 1)); }).then(function () { return attempt(n + 1); });
            if (!r.ok) throw new Error("HTTP " + r.status);
            return r.json().then(function (j) { if (j && j.error) throw new Error(String(j.error.message || "RPC error").slice(0, 120)); return j ? j.result : null; });
          }, function (e) { if (timer) clearTimeout(timer); throw e; });
      }
      return attempt(0);
    };
  }
  // Reads through a connected wallet (EIP-1193 provider); only the same read methods.
  function walletCaller(provider) {
    return function (method, params) {
      if (HTTP_METHODS.indexOf(method) < 0) return Promise.reject(new Error("Method not allowed: " + String(method).slice(0, 40)));
      return Promise.resolve(provider.request({ method: method, params: params || [] }));
    };
  }

  return Object.freeze({ SEL: SEL, SELECTOR_GROUPS: SELECTOR_GROUPS, DEFAULT_LOG_WINDOW: DEFAULT_LOG_WINDOW, MAX_LOG_WINDOW: MAX_LOG_WINDOW,
    DISCLAIMER: DISCLAIMER, HTTP_METHODS: HTTP_METHODS, normalizeAddress: normalizeAddress, parseLogWindow: parseLogWindow,
    escapeHtml: escapeHtml, displayText: displayText, hexToBytes: hexToBytes, decodeUint: decodeUint, decodeAddress: decodeAddress,
    decodeString: decodeString, decodeUintArray: decodeUintArray, formatUnits: formatUnits, inspect: inspect,
    httpCaller: httpCaller, walletCaller: walletCaller });
});
