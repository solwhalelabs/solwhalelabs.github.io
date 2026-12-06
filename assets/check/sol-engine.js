/*! SolWhale Labs Check: Solana engine (MIT). Read-only.
 * Classifies one Solana address (wallet, token mint, program, token account, other account) or one transaction
 * signature, and collects the facts the rule table (rules.js) reads. Token mints are checked by the Token Check
 * engine itself (window.STC, served from /sol-token-check/stc.js), not by a copy of it.
 * Network: only the read methods in READ_METHODS, sent to one Solana RPC (PublicNode by default) from the
 * visitor's browser. No keys, no signing, no wallet, nothing stored.
 * Unknown stays unknown: a read that fails becomes a "not checked" item, never a pass.
 * Works in a browser (window.SWLCheckSol) and in node (module.exports, with STC/STCUtil passed to create()).
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory;
  else root.SWLCheckSol = factory({ STC: root.STC, STCUtil: root.STCUtil, Labels: root.SWLCheckLabels, Holders: root.SWLCheckHolders });
})(typeof globalThis !== "undefined" ? globalThis : this, function (deps) {
  "use strict";
  var STC = deps.STC, U = deps.STCUtil, Labels = deps.Labels, Holders = deps.Holders;

  var DEFAULT_RPC_URL = "https://solana-rpc.publicnode.com";
  var READ_METHODS = ["getAccountInfo", "getMultipleAccounts", "getTokenLargestAccounts", "getSignaturesForAddress",
    "getBalance", "getTransaction", "getSlot", "getFirstAvailableBlock", "getBlockTime"];
  var WALL_BEFORE_SECS = 6 * 3600; // truncated if the oldest signature is after wall minus this (same prune edge, slightly older than the probe)
  var WALL_AFTER_SECS = 30 * 60;   // truncated if the oldest signature is at most this much newer than the probe; a larger gap is a real first transaction
  // Long-lived Metaplex metadata account (USDC). One page of its signatures often reaches this node's signature wall.
  var SIG_HISTORY_PROBE = "5x38Kp4hvdomTCnCrAny4UtMUt5rQBdB6px2K1Ui45Wq";
  var P = {
    SYSTEM: "11111111111111111111111111111111",
    TOKEN: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    TOKEN_2022: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
    UPGRADEABLE: "BPFLoaderUpgradeab1e11111111111111111111111",
    LOADER2: "BPFLoader2111111111111111111111111111111111",
    LOADER1: "BPFLoader1111111111111111111111111111111111",
    NATIVE: "NativeLoader1111111111111111111111111111111",
    LOADER4: "LoaderV411111111111111111111111111111111111"
  };
  var SIG_WINDOW = 100;          // recent signatures read for a wallet or account
  var SLOTS_PER_DAY = 216000;    // 400 ms slots; used only to turn a slot gap into an approximate age

  var RpcError = (STC && STC.RpcError) || (class RpcError extends Error { constructor(m, c) { super(m); this.name = "RpcError"; this.code = c == null ? null : c; } });

  /** Read-only JSON-RPC client. Same request shape and error class as the Token Check engine's Rpc,
   *  with a wider read allow-list (balances, transactions, slot). Records every method it sends. */
  function Reader(url, opts) {
    opts = opts || {};
    this.url = url || DEFAULT_RPC_URL;
    if (STC && STC.validateRpcUrl) STC.validateRpcUrl(this.url);
    this._fetch = opts.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    this.timeoutMs = opts.timeoutMs == null ? 20000 : opts.timeoutMs;
    this.retries = opts.retries == null ? 2 : opts.retries;
    this._sleep = opts.sleep || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    this._minInterval = opts.minIntervalMs == null ? 250 : opts.minIntervalMs;
    this._last = 0; this._id = 0; this.calls = 0; this.log = [];
  }
  Reader.prototype.host = function () { try { return new URL(this.url).hostname; } catch (e) { return "RPC"; } };
  Reader.prototype.call = async function (method, params) {
    if (READ_METHODS.indexOf(method) < 0) throw new RpcError("method not allowed (read-only page): " + method);
    if (!this._fetch) throw new RpcError("this environment has no fetch");
    this._id += 1;
    var body = JSON.stringify({ jsonrpc: "2.0", id: this._id, method: method, params: params || [] });
    var wait = this._minInterval - (Date.now() - this._last);
    if (wait > 0) await this._sleep(wait);
    var last = null;
    for (var attempt = 0; attempt <= this.retries; attempt++) {
      var ctl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctl && this.timeoutMs ? setTimeout(function () { ctl.abort(); }, this.timeoutMs) : null;
      var resp, text;
      try {
        this.calls += 1;
        resp = await this._fetch(this.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body,
          signal: ctl ? ctl.signal : undefined, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
        text = await resp.text();
      } catch (e) {
        this._last = Date.now();
        last = new RpcError("RPC request failed (" + (e && e.name === "AbortError" ? "timeout" : "network error or blocked by the browser") + ")");
        if (attempt < this.retries) { await this._sleep(1200 * (attempt + 1)); continue; }
        this.log.push({ method: method, ok: false });
        throw last;
      } finally { if (timer) clearTimeout(timer); }
      this._last = Date.now();
      var data = null;
      try { data = JSON.parse(text); } catch (e) { data = null; }
      if (!resp.ok) {
        var m = data && data.error && data.error.message ? String(data.error.message).slice(0, 160) : null;
        last = new RpcError("HTTP " + resp.status + " from RPC" + (m ? ": " + m : ""), resp.status);
        if ([429, 502, 503, 504].indexOf(resp.status) >= 0 && attempt < this.retries) { await this._sleep(1500 * (attempt + 1)); continue; }
        this.log.push({ method: method, ok: false });
        throw last;
      }
      if (!data || typeof data !== "object") { this.log.push({ method: method, ok: false }); throw new RpcError("unexpected RPC response"); }
      if (data.error) {
        this.log.push({ method: method, ok: false });
        throw new RpcError(String(data.error.message || "RPC error").slice(0, 200), data.error.code == null ? null : data.error.code);
      }
      this.log.push({ method: method, ok: true });
      return data.result === undefined ? null : data.result;
    }
    throw last || new RpcError("RPC failed");
  };

  function errText(e) { return String((e && e.message) || e || "error").slice(0, 200); }
  function isoFromUnix(sec) { return new Date(sec * 1000).toISOString().slice(0, 19) + "Z"; }

  function nearWall(oldest, wall) {
    // Truncated only when wall - 6 h < oldest <= wall + 30 min.
    // Newer than wall + 30 min is the mint's real first transaction (the node kept earlier history and found nothing earlier).
    return oldest != null && typeof wall === "number" && isFinite(wall)
      && oldest > wall - WALL_BEFORE_SECS
      && oldest <= wall + WALL_AFTER_SECS;
  }
  function oldestFromAge(age, nowSec) {
    if (typeof age.oldest_block_time === "string") {
      var ms = Date.parse(age.oldest_block_time);
      if (!isNaN(ms)) return ms / 1000;
    }
    if (typeof age.age_seconds === "number") return nowSec - age.age_seconds;
    return null;
  }

  /** The node's first stored block can be cleaned between reads; retry and try a slightly later slot. */
  async function blockHistoryWall(r, age) {
    var lastSlot = null;
    for (var i = 0; i < 3; i++) {
      try {
        var slot = await r.call("getFirstAvailableBlock", []);
        if (typeof slot === "string" && /^\d+$/.test(slot)) slot = Number(slot);
        if (typeof slot !== "number" || !isFinite(slot)) continue;
        lastSlot = slot;
        age.rpc_first_available_slot = slot;
        var bt = null;
        try { bt = await r.call("getBlockTime", [slot]); } catch (e) { bt = null; }
        if (typeof bt !== "number" || !isFinite(bt)) {
          try { bt = await r.call("getBlockTime", [slot + 64]); } catch (e) { bt = null; }
        }
        if (typeof bt === "number" && isFinite(bt)) {
          age.rpc_history_from = isoFromUnix(bt);
          return bt;
        }
      } catch (e) { /* try again; the wall slot moves as the node prunes */ }
    }
    return null;
  }

  /** How far back this RPC still keeps signatures, measured on a long-lived, short-history account. */
  async function signatureHistoryWall(r, age) {
    try {
      var sigs = await r.call("getSignaturesForAddress", [SIG_HISTORY_PROBE, { limit: 1000, commitment: "finalized" }]);
      if (!Array.isArray(sigs) || !sigs.length) return null;
      var last = sigs[sigs.length - 1];
      var t = last && last.blockTime;
      if (typeof t !== "number" || !isFinite(t)) return null;
      age.rpc_signature_history_from = isoFromUnix(t);
      age.rpc_signature_probe_complete = sigs.length < 1000;
      // A complete page on this long-lived account is the node's signature wall
      // (or the account's true start, which is years earlier). A full page only
      // says history goes at least this far, so it is not used as a wall.
      if (sigs.length < 1000) return t;
      return null;
    } catch (e) { return null; }
  }

  var AGE_FLAG_IDS = ["NEW_TOKEN", "RECENT_TOKEN", "AGE", "AGE_LOWER_BOUND", "AGE_CAPPED", "AGE_NOT_CHECKED"];
  function plainDuration(secs) {
    secs = Math.max(0, Math.trunc(secs));
    var d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60);
    return d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m";
  }

  /** The Worker read the mint's first successful transaction directly, so it is the age. It replaces the Token Check
   *  age, its age flags and any "age not checked" line, and needs no history-wall guess. */
  function applyWorkerAge(rep, wa, nowSec) {
    var secs = Math.max(0, nowSec - wa.first_block_time);
    var text = STC && typeof STC.ageText === "function" ? STC.ageText(secs) : plainDuration(secs);
    rep.age = { status: "approximate", capped: false, age_seconds: Math.trunc(secs), age_text: text, oldest_block_time: isoFromUnix(wa.first_block_time),
      oldest_signature: wa.first_signature || null, first_slot: wa.first_slot == null ? null : wa.first_slot, source: "first transaction, read oldest first", worker_age: true,
      note: "Age is measured from the mint's first successful transaction, read oldest first by the SolWhale Labs lookup service." };
    var flags = (Array.isArray(rep.flags) ? rep.flags : []).filter(function (x) { return AGE_FLAG_IDS.indexOf(x.id) < 0; });
    var hrs = secs / 3600;
    if (hrs < 48) flags.push({ id: "NEW_TOKEN", severity: "warn", title: "Token is under 48 hours old", explanation: "The first transaction is " + text + " old. New tokens have little history to judge." });
    else if (secs / 86400 < 7) flags.push({ id: "RECENT_TOKEN", severity: "info", title: "Token is under 7 days old", explanation: "The first transaction is " + text + " old." });
    else flags.push({ id: "AGE", severity: "info", title: "First transaction is " + text + " old", explanation: "Measured from the mint's first successful transaction." });
    rep.flags = flags;
    rep.not_checked = (Array.isArray(rep.not_checked) ? rep.not_checked : []).filter(function (x) { return x.check !== "age"; });
  }

  /** Mark age.history_truncated when the oldest signature sits against the RPC's stored-history wall.
   *  Optional: a failed read leaves the Token Check age as it is, and never turns a missing age into a pass. */
  async function annotateAge(r, rep, nowSec) {
    if (!rep || !rep.age) return;
    var age = rep.age;
    var oldest = oldestFromAge(age, nowSec);
    // Signature history is the reliable wall (one page). The first-block slot is often
    // already cleaned, and repeated getBlockTime calls on it can trip a rate limit, so
    // it is only used when the signature probe does not complete.
    var sigWall = await signatureHistoryWall(r, age);
    var blockWall = sigWall == null ? await blockHistoryWall(r, age) : null;
    if (nearWall(oldest, blockWall) || nearWall(oldest, sigWall)) age.history_truncated = true;
    if (age.history_truncated && Array.isArray(rep.flags)) {
      rep.flags = rep.flags.filter(function (x) { return x.id !== "NEW_TOKEN" && x.id !== "RECENT_TOKEN"; });
    }
  }
  function label(addr) { return Labels ? Labels.get("solana", addr) : null; }
  function onCurve(addr) { try { return U.onCurve(U.b58decode(addr)); } catch (e) { return null; } }
  function b64(s) {
    if (typeof atob === "function") { var bin = atob(s), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
    return new Uint8Array(Buffer.from(s, "base64"));
  }
  function u64le(b, off) { var n = 0n; for (var i = 7; i >= 0; i--) n = (n << 8n) | BigInt(b[off + i]); return n; }

  // ---------------------------------------------------------------- recent activity (wallets, accounts, programs)
  async function recentActivity(r, addr, nowSec) {
    var sigs = await r.call("getSignaturesForAddress", [addr, { limit: SIG_WINDOW, commitment: "finalized" }]);
    if (!Array.isArray(sigs)) throw new RpcError("unexpected getSignaturesForAddress response");
    var times = sigs.map(function (s) { return s && s.blockTime; }).filter(function (t) { return typeof t === "number"; });
    var failed = sigs.filter(function (s) { return s && s.err; }).length;
    return {
      window: SIG_WINDOW, count: sigs.length, window_full: sigs.length >= SIG_WINDOW, failed: failed,
      newest_time: times.length ? Math.max.apply(null, times) : null,
      oldest_time: times.length ? Math.min.apply(null, times) : null,
      oldest_age_days: times.length ? (nowSec - Math.min.apply(null, times)) / 86400 : null,
      newest_age_days: times.length ? (nowSec - Math.max.apply(null, times)) / 86400 : null
    };
  }

  // ---------------------------------------------------------------- program
  async function programFacts(r, addr, acct, nc) {
    var f = { loader: acct.owner, upgradeable: null, upgrade_authority: null, authority_on_curve: null, authority_label: null,
              program_data: null, last_deploy_slot: null, current_slot: null, deploy_age_days: null, size_bytes: null };
    if (acct.owner === P.NATIVE) { f.upgradeable = false; f.loader_name = "native program (part of the validator)"; return f; }
    if (acct.owner === P.LOADER2 || acct.owner === P.LOADER1) { f.upgradeable = false; f.loader_name = "BPF Loader (programs on this loader cannot be upgraded)"; return f; }
    if (acct.owner === P.LOADER4) {
      f.loader_name = "Loader version 4";
      nc("upgrade authority", "Programs on Loader version 4 are not decoded by this page yet.");
      return f;
    }
    if (acct.owner !== P.UPGRADEABLE) { nc("upgrade authority", "Unrecognised program loader " + acct.owner + "."); return f; }
    f.loader_name = "BPF Upgradeable Loader";
    var pd = acct.data && acct.data.parsed && acct.data.parsed.info && acct.data.parsed.info.programData;
    if (!pd) { nc("upgrade authority", "The program account did not name its program data account."); return f; }
    f.program_data = pd;
    try {
      var res = await r.call("getAccountInfo", [pd, { encoding: "base64", commitment: "finalized", dataSlice: { offset: 0, length: 45 } }]);
      var v = res && res.value;
      if (!v) throw new RpcError("program data account not found");
      var raw = b64(v.data[0]);
      if (raw.length < 13 || raw[0] !== 3) throw new RpcError("program data account has an unexpected layout");
      f.last_deploy_slot = Number(u64le(raw, 4));
      f.size_bytes = typeof v.space === "number" ? v.space : null;
      if (raw[12] === 1 && raw.length >= 45) {
        f.upgrade_authority = U.b58encode(raw.slice(13, 45));
        f.upgradeable = true;
        f.authority_on_curve = onCurve(f.upgrade_authority);
        var al = label(f.upgrade_authority); f.authority_label = al ? al.name : null;
      } else { f.upgradeable = false; }
    } catch (e) { nc("upgrade authority", "Program data could not be read (" + errText(e) + ")."); return f; }
    try {
      f.current_slot = await r.call("getSlot", [{ commitment: "finalized" }]);
      if (typeof f.current_slot === "number" && f.last_deploy_slot != null)
        f.deploy_age_days = Math.max(0, (f.current_slot - f.last_deploy_slot) / SLOTS_PER_DAY);
    } catch (e) { nc("last deploy age", "The current slot could not be read (" + errText(e) + ")."); }
    return f;
  }

  // ---------------------------------------------------------------- token account
  function tokenAccountFacts(acct) {
    var i = (acct.data && acct.data.parsed && acct.data.parsed.info) || {};
    var amt = i.tokenAmount || {};
    return { mint: i.mint || null, owner: i.owner || null, state: i.state || null, delegate: i.delegate || null,
      delegated_amount: i.delegatedAmount ? i.delegatedAmount.uiAmountString : null, close_authority: i.closeAuthority || null,
      amount: amt.uiAmountString == null ? null : amt.uiAmountString, decimals: amt.decimals == null ? null : amt.decimals,
      program: acct.owner === P.TOKEN_2022 ? "Token-2022" : "SPL Token", is_native: !!i.isNative };
  }

  // ---------------------------------------------------------------- transaction
  function flatInstructions(tx) {
    var out = [];
    var msg = (tx.transaction && tx.transaction.message) || {};
    (msg.instructions || []).forEach(function (ix, i) { out.push(norm(ix, i, false)); });
    ((tx.meta && tx.meta.innerInstructions) || []).forEach(function (g) {
      (g.instructions || []).forEach(function (ix) { out.push(norm(ix, g.index, true)); });
    });
    return out;
    function norm(ix, outer, inner) {
      var p = ix.parsed && typeof ix.parsed === "object" ? ix.parsed : null;
      return { outer: outer, inner: inner, program_id: ix.programId || null, program: ix.program || null,
        type: p ? p.type || null : null, info: p ? p.info || {} : null };
    }
  }

  function txFacts(tx) {
    var msg = (tx.transaction && tx.transaction.message) || {};
    var keys = (msg.accountKeys || []).map(function (k) { return typeof k === "string" ? { pubkey: k } : k; });
    var meta = tx.meta || {};
    var ixs = flatInstructions(tx);
    var programs = [];
    ixs.forEach(function (x) { if (x.program_id && programs.indexOf(x.program_id) < 0) programs.push(x.program_id); });
    var signers = keys.filter(function (k) { return k.signer; }).map(function (k) { return k.pubkey; });
    var fp = keys.length ? keys[0].pubkey : null;
    var solDelta = null;
    if (Array.isArray(meta.preBalances) && Array.isArray(meta.postBalances) && meta.preBalances.length)
      solDelta = meta.postBalances[0] - meta.preBalances[0];
    // token balance changes for accounts owned by a signer
    var tok = {};
    function addBal(list, sign) {
      (list || []).forEach(function (b) {
        if (!b || signers.indexOf(b.owner) < 0) return;
        var k = b.owner + "|" + b.mint;
        var amt = BigInt((b.uiTokenAmount && b.uiTokenAmount.amount) || "0");
        if (!tok[k]) tok[k] = { owner: b.owner, mint: b.mint, decimals: b.uiTokenAmount ? b.uiTokenAmount.decimals : 0, raw: 0n };
        tok[k].raw += sign * amt;
      });
    }
    addBal(meta.preTokenBalances, -1n); addBal(meta.postTokenBalances, 1n);
    var tokenChanges = Object.keys(tok).map(function (k) { return tok[k]; }).filter(function (t) { return t.raw !== 0n; })
      .map(function (t) { return { owner: t.owner, mint: t.mint, decimals: t.decimals, delta_raw: t.raw.toString() }; });
    function pick(pred) { return ixs.filter(pred); }
    var outerFirst = ixs.filter(function (x) { return !x.inner; })[0] || null;
    return {
      version: tx.version == null ? "legacy" : tx.version, slot: tx.slot, block_time: tx.blockTime || null,
      succeeded: !meta.err, error: meta.err ? JSON.stringify(meta.err).slice(0, 200) : null,
      fee_lamports: typeof meta.fee === "number" ? meta.fee : null,
      fee_payer: fp, signers: signers, account_count: keys.length,
      uses_lookup_tables: !!(msg.addressTableLookups && msg.addressTableLookups.length) || keys.some(function (k) { return k.source === "lookupTable"; }),
      programs: programs.map(function (p) { var l = label(p); return { id: p, label: l ? l.name : null }; }),
      unlabelled_programs: programs.filter(function (p) { return !label(p); }),
      instruction_count: ixs.length,
      fee_payer_sol_delta_lamports: solDelta,
      token_changes: tokenChanges,
      approvals: pick(function (x) { return x.program === "spl-token" && (x.type === "approve" || x.type === "approveChecked"); })
        .map(function (x) { return { delegate: x.info.delegate, source: x.info.source, owner: x.info.owner || x.info.multisigOwner || null,
          amount: x.info.amount || (x.info.tokenAmount && x.info.tokenAmount.amount) || null, mint: x.info.mint || null }; }),
      owner_changes: pick(function (x) { return x.program === "spl-token" && x.type === "setAuthority" && x.info.authorityType === "accountOwner"; })
        .map(function (x) { return { account: x.info.account, new_authority: x.info.newAuthority || null }; }),
      // Mint-level authorities only; close-authority changes on token accounts are routine inside swaps.
      authority_changes: pick(function (x) { return x.program === "spl-token" && x.type === "setAuthority" && ["mintTokens", "freezeAccount"].indexOf(x.info.authorityType) >= 0; })
        .map(function (x) { return { account: x.info.mint || x.info.account, type: x.info.authorityType, new_authority: x.info.newAuthority || null }; }),
      assigns: pick(function (x) { return x.program === "system" && (x.type === "assign" || x.type === "assignWithSeed"); })
        .map(function (x) { return { account: x.info.account, new_owner: x.info.owner || null }; }),
      durable_nonce: !!(outerFirst && outerFirst.program === "system" && outerFirst.type === "advanceNonce")
    };
  }

  // ---------------------------------------------------------------- entry points
  /** inspect(detected, opts) -> facts. detected comes from SWLCheckDetect.detect(). opts: { rpcUrl, fetch, now, onProgress, reader } */
  async function inspect(detected, opts) {
    opts = opts || {};
    var r = opts.reader || new Reader(opts.rpcUrl, { fetch: opts.fetch, sleep: opts.sleep, minIntervalMs: opts.minIntervalMs });
    var now = opts.now || new Date();
    var nowSec = Math.floor(now.getTime() / 1000);
    var progress = opts.onProgress || function () {};
    var notChecked = [];
    function nc(check, reason) { notChecked.push({ check: check, reason: reason }); }
    var out = { chain: "solana", input: detected.value, input_type: detected.type, kind: null, label: null, facts: {},
                rpc_host: r.host ? r.host() : null, generated_at: now.toISOString().slice(0, 19) + "Z", not_checked: notChecked };

    if (detected.type === "signature") {
      progress("transaction");
      out.kind = "tx";
      var tx = null;
      var cfg = { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" };
      tx = await r.call("getTransaction", [detected.value, cfg]);
      if (!tx) { cfg.commitment = "confirmed"; tx = await r.call("getTransaction", [detected.value, cfg]); out.facts.commitment = tx ? "confirmed" : null; }
      else out.facts.commitment = "finalized";
      if (!tx) { out.facts.found = false; return finish(); }
      out.facts.found = true;
      Object.assign(out.facts, txFacts(tx));
      nc("what each instruction does in full", "Only instructions this page can decode (System, SPL Token and a few others) are read; other programs' instructions are listed by program only.");
      nc("simulation", "The transaction is read as it landed; it is not re-run.");
      return finish();
    }

    var addr = detected.value;
    out.label = label(addr);
    progress("account");
    var res = await r.call("getAccountInfo", [addr, { encoding: "jsonParsed", commitment: "finalized" }]);
    var acct = res && res.value;
    var curve = onCurve(addr);
    out.facts.on_curve = curve;
    if (!acct) {
      out.kind = curve === false ? "account" : "wallet";
      out.facts.exists = false;
      out.facts.lamports = 0;
    } else {
      out.facts.exists = true;
      out.facts.lamports = acct.lamports;
      out.facts.owner = acct.owner;
      var ol = label(acct.owner); out.facts.owner_label = ol ? ol.name : null;
      out.facts.executable = !!acct.executable;
      out.facts.space = acct.space == null ? null : acct.space;
      var parsedType = acct.data && acct.data.parsed && acct.data.parsed.type;
      if (acct.executable) out.kind = "program";
      else if ((acct.owner === P.TOKEN || acct.owner === P.TOKEN_2022) && parsedType === "mint") out.kind = "token";
      else if ((acct.owner === P.TOKEN || acct.owner === P.TOKEN_2022) && parsedType === "account") out.kind = "token-account";
      else if (acct.owner === P.SYSTEM) out.kind = "wallet";
      else out.kind = "account";
    }

    if (out.kind === "token") {
      progress("token");
      if (!STC || !STC.checkToken) throw new Error("The Token Check engine did not load.");
      out.token_engine = { name: "sol-token-check", version: STC.VERSION, schema: STC.SCHEMA };
      var rep = await STC.checkToken(r, addr, { now: now, onProgress: function (s) { progress("token:" + s); } });
      await annotateAge(r, rep, nowSec);
      // The browser's own read gives a real age only when it paged to the mint's first transaction and that is not the
      // edge of the node's stored history. Otherwise (a busy mint, or a pruned window) the Worker is asked for the first
      // transaction directly. Its allowance is spent only then, and any failure leaves the browser's read as it is.
      var ag = rep.age || {};
      var realAge = ag.status === "approximate" && !ag.capped && !ag.history_truncated && typeof ag.age_seconds === "number";
      if (!realAge && Holders && Holders.tokenAge) {
        progress("token:age-lookup");
        var wa = null;
        try { wa = await Holders.tokenAge({ chain: "solana", mint: addr, now: now.getTime() }); } catch (e) { wa = null; }
        if (wa && wa.status === "ok" && wa.complete === true) { applyWorkerAge(rep, wa, nowSec); out.age_source = "worker"; }
      }
      out.facts.token = rep;
      (rep.not_checked || []).forEach(function (x) { nc(x.check, x.reason); });
      nc("liquidity pool (LP) burn", "Needs the pool's address. Token Check reads LP burn when you give it the LP mint or a Raydium pool.");
      progress("holders");
      var hp = Holders ? Holders.current() : null;
      out.facts.holders = hp ? await hp.topHolders({ chain: "solana", mint: addr, token: rep, reader: r })
                             : { status: "not_available", provider: "none", reason: "No holder data provider is set." };
      if (out.facts.holders.status === "ok") {
        // A provider answered, so the Token Check engine's own "could not read the holders" line no longer applies.
        for (var ni = notChecked.length - 1; ni >= 0; ni--) if (notChecked[ni].check === "concentration") notChecked.splice(ni, 1);
      } else if (!notChecked.some(function (x) { return x.check === "concentration"; })) {
        nc("holder concentration", out.facts.holders.reason || "No holder data.");
      } else {
        notChecked.forEach(function (x) { if (x.check === "concentration") x.reason = out.facts.holders.reason || x.reason; });
      }
      return finish();
    }
    if (out.kind === "program") {
      progress("program");
      out.facts.program = await programFacts(r, addr, acct, nc);
    }
    if (out.kind === "token-account") out.facts.token_account = tokenAccountFacts(acct);

    if (out.kind === "wallet" || out.kind === "account" || out.kind === "token-account") {
      progress("activity");
      try { out.facts.activity = await recentActivity(r, addr, nowSec); }
      catch (e) { nc("recent activity", "Recent signatures could not be read (" + errText(e) + ")."); }
    }
    if (out.kind === "wallet") {
      progress("wallet-tokens");
      var wp = Holders ? Holders.current() : null;
      out.facts.wallet_tokens = wp && wp.walletTokens ? await wp.walletTokens({ chain: "solana", owner: addr })
                                                       : { status: "not_available", provider: "none", reason: "No wallet token source is set." };
      if (out.facts.wallet_tokens.status !== "ok")
        nc("token holdings", (out.facts.wallet_tokens.reason || "No wallet token data.") + " The Dust Sweeper lists empty token accounts.");
      nc("wallet age", "Only the last " + SIG_WINDOW + " transactions are read; older history is not.");
    }
    nc("known scam lists", "Not matched yet. Lists are added only after their licence terms are read.");
    return finish();

    function finish() {
      out.reads = r.log ? r.log.slice() : [];
      out.rpc_calls = r.calls || 0;
      return out;
    }
  }

  return { DEFAULT_RPC_URL: DEFAULT_RPC_URL, READ_METHODS: READ_METHODS, PROGRAMS: P, SIG_WINDOW: SIG_WINDOW,
           SIG_HISTORY_PROBE: SIG_HISTORY_PROBE, WALL_BEFORE_SECS: WALL_BEFORE_SECS, WALL_AFTER_SECS: WALL_AFTER_SECS,
           Reader: Reader, RpcError: RpcError, inspect: inspect, txFacts: txFacts, onCurve: onCurve };
});
