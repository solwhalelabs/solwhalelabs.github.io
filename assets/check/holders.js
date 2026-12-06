/*! SolWhale Labs Check: holder and wallet-token data providers (MIT).
 * Holder data sits behind one small interface so a source can be swapped without touching the rules or the page:
 *
 *   provider = { id, name, needsKey: false, chains: ["solana"], enabled(): boolean,
 *                topHolders(ctx)    -> Promise<{ status: "ok" | "not_available", provider, source, reason?,
 *                                                top1_pct, top10_pct, holders: [{ owner, kind, label, pct }], note? }>,
 *                walletTokens(ctx)  -> Promise<{ status: "ok" | "not_available", provider, source, reason?, token_accounts, ... }> }
 *
 * top1_pct and top10_pct are shares of total supply held by ordinary wallets (program-controlled and burn
 * addresses left out). Providers tried in order, first "ok" wins (see ORDER):
 *   1. "token-check-rpc"  reuses the Token Check engine's holder read on the visitor's own RPC. It costs the
 *                         Worker nothing, so it goes first. Some keyless RPC nodes refuse it; the result is then
 *                         "not_available", never a pass.
 *   2. "alchemy-worker"   asks the SolWhale Labs Worker (solwhale-check-worker), which reads Alchemy's Solana RPC with
 *                         a key kept as a Worker secret and answers with derived numbers only. Switched on by setting
 *                         CHECK_WORKER_BASE below; while it is empty this provider is skipped.
 *   3. "ankr-fallback"    documented fallback, not switched on and not wired with any key. The Worker code can read
 *                         Ankr's Freemium Solana endpoint instead of Alchemy's (UPSTREAM_PROVIDER=ankr plus an Ankr
 *                         key as that Worker's secret); a second deployment would then be set in CHECK_FALLBACK_BASE.
 *   "none"                always "not_available".
 * No key, no secret and no raw RPC proxy live in this file or anywhere in the page.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLCheckHolders = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // ---- the one config constant -------------------------------------------------------------------------
  // Base URL of the solwhale-check-worker (the host named in that repo's wrangler.toml; it must also be in this
  // page's connect-src). When the Worker is unreachable or fails, the holder and wallet-token rules show Not checked.
  var CHECK_WORKER_BASE = "https://check-api.solwhalelabs.com";
  // Base URL of a second deployment that reads Ankr instead (documented fallback). Empty: not switched on.
  var CHECK_FALLBACK_BASE = "";
  var ORDER = ["token-check-rpc", "alchemy-worker", "ankr-fallback"];
  var TIMEOUT_MS = 12000;

  var cfg = { base: CHECK_WORKER_BASE, fallbackBase: CHECK_FALLBACK_BASE, fetch: null, timeoutMs: TIMEOUT_MS };
  var registry = {};
  var order = ORDER.slice();

  function register(p) {
    if (!p || typeof p.id !== "string" || typeof p.topHolders !== "function") throw new Error("A holder provider needs an id and topHolders().");
    if (p.needsKey) throw new Error("Providers that need a key are not accepted in the page.");
    registry[p.id] = p;
    return p;
  }
  function isOn(p) { return !!p && (typeof p.enabled !== "function" || p.enabled()); }
  function use(id) { if (!registry[id]) throw new Error("Unknown holder provider: " + id); order = [id]; return registry[id]; }
  function setOrder(ids) { ids.forEach(function (id) { if (!registry[id]) throw new Error("Unknown holder provider: " + id); }); order = ids.slice(); }
  function configure(o) {
    o = o || {};
    if (typeof o.baseUrl === "string") cfg.base = o.baseUrl;
    if (typeof o.fallbackBaseUrl === "string") cfg.fallbackBase = o.fallbackBaseUrl;
    if (o.fetch !== undefined) cfg.fetch = o.fetch;
    if (typeof o.timeoutMs === "number") cfg.timeoutMs = o.timeoutMs;
  }
  function list() { return Object.keys(registry).map(function (k) { return { id: k, name: registry[k].name, on: isOn(registry[k]) }; }); }

  // Runs the enabled providers in order for one method; first "ok" wins; otherwise one combined reason.
  async function chain(method, ctx) {
    var reasons = [];
    for (var i = 0; i < order.length; i++) {
      var p = registry[order[i]];
      if (!isOn(p) || typeof p[method] !== "function") continue;
      var r;
      try { r = await p[method](ctx); } catch (e) { r = { status: "not_available", provider: p.id, reason: "The read did not finish." }; }
      if (r && r.status === "ok") return r;
      reasons.push(p.name + ": " + ((r && r.reason) || "not available") );
    }
    return { status: "not_available", provider: "none", source: null,
             reason: reasons.length ? reasons.join(" ") : "No data source is switched on." };
  }
  function current() {
    return { id: "chain", name: "Holder providers in order", needsKey: false,
             topHolders: function (ctx) { return chain("topHolders", ctx); },
             walletTokens: function (ctx) { return chain("walletTokens", ctx); } };
  }

  // ---- shipped providers ------------------------------------------------------------------------------
  register({
    id: "token-check-rpc", name: "Token Check holder read (visitor's Solana RPC)", needsKey: false, chains: ["solana"],
    topHolders: function (ctx) {
      var rep = ctx && ctx.token;
      var c = rep && rep.concentration;
      var nc = rep && (rep.not_checked || []).filter(function (x) { return x.check === "concentration"; })[0];
      var src = "getTokenLargestAccounts";
      if (!c || c.status === "error" || nc) {
        return Promise.resolve({ status: "not_available", provider: "token-check-rpc", source: src,
          reason: nc ? nc.reason : "The holder read did not run." });
      }
      if (c.status === "skipped") return Promise.resolve({ status: "not_available", provider: "token-check-rpc", source: src, reason: c.note || "Skipped." });
      if (!c.owners_resolved) {
        return Promise.resolve({ status: "not_available", provider: "token-check-rpc", source: src,
          reason: "Owners of the largest token accounts could not be resolved, so pools and wallets cannot be told apart." });
      }
      return Promise.resolve({ status: "ok", provider: "token-check-rpc", source: "getTokenLargestAccounts on your RPC (20 largest token accounts)",
        top1_pct: c.nonprogram_top1_pct, top10_pct: c.nonprogram_top10_pct,
        program_controlled_pct: c.program_controlled_pct, burned_pct: c.burned_pct, accounts_seen: c.accounts_seen,
        holders: (c.top_holders || []).slice(0, 10).map(function (h) { return { owner: h.owner, kind: h.kind, label: h.label, pct: h.pct }; }),
        note: "Covers the 20 largest token accounts only; holders beyond them are not visible." });
    }
  });

  function pctOk(x) { return typeof x === "number" && isFinite(x) && x >= 0 && x <= 100; }
  function cnt(x) { return typeof x === "number" && isFinite(x) && x >= 0 && Math.floor(x) === x && x < 1e7; }
  function str(x, n) { return typeof x === "string" ? x.slice(0, n) : null; }

  // One call to a Worker deployment; any failure becomes not_available with a plain reason.
  async function askWorker(id, base, path, param, value, timeoutMs) {
    if (!base) return { status: "not_available", provider: id, reason: "Not set up." };
    var f = cfg.fetch || (typeof fetch === "function" ? fetch : null);
    if (!f) return { status: "not_available", provider: id, reason: "This browser cannot make the request." };
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, timeoutMs || cfg.timeoutMs) : null;
    var j;
    try {
      var res = await f(base.replace(/\/+$/, "") + path + "?" + param + "=" + encodeURIComponent(value),
        { method: "GET", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: ctl ? ctl.signal : undefined });
      j = await res.json();
    } catch (e) {
      return { status: "not_available", provider: id, reason: "The service did not answer." };
    } finally { if (timer) clearTimeout(timer); }
    if (!j || typeof j !== "object") return { status: "not_available", provider: id, reason: "The service sent an answer this page cannot read." };
    if (j.status !== "ok") return { status: "not_available", provider: id, reason: str(j.reason, 200) || "The service did not return data." };
    return { status: "ok", json: j };
  }

  function workerProvider(id, name, getBase) {
    return {
      id: id, name: name, needsKey: false, chains: ["solana"],
      enabled: function () { return !!getBase(); },
      topHolders: async function (ctx) {
        var a = await askWorker(id, getBase(), "/v1/sol/holders", "mint", ctx && ctx.mint);
        if (a.status !== "ok") return a;
        var j = a.json;
        if (!pctOk(j.top1_pct) || !pctOk(j.top10_pct) || !Array.isArray(j.holders) || j.owners_resolved !== true)
          return { status: "not_available", provider: id, reason: "The service sent an answer this page cannot read." };
        return { status: "ok", provider: id, source: str(j.source, 160) || name,
          top1_pct: j.top1_pct, top10_pct: j.top10_pct,
          program_controlled_pct: pctOk(j.program_controlled_pct) ? j.program_controlled_pct : null,
          burned_pct: pctOk(j.burned_pct) ? j.burned_pct : null,
          accounts_seen: cnt(j.accounts_seen) ? j.accounts_seen : null,
          holders: j.holders.slice(0, 10).filter(function (h) { return h && pctOk(h.pct); })
            .map(function (h) { return { owner: str(h.owner, 64), kind: str(h.kind, 16), label: str(h.label, 120), pct: h.pct }; }),
          note: str(j.note, 300), as_of: str(j.as_of, 40), cached: j.cached === true };
      },
      walletTokens: async function (ctx) {
        var a = await askWorker(id, getBase(), "/v1/sol/wallet-tokens", "owner", ctx && ctx.owner);
        if (a.status !== "ok") return a;
        var j = a.json;
        var keys = ["token_accounts", "token_2022_accounts", "with_balance", "empty_accounts", "nft_like", "frozen_accounts", "delegated_accounts"];
        if (!keys.every(function (k) { return cnt(j[k]); }) || typeof j.empty_rent_sol !== "number" || !isFinite(j.empty_rent_sol) || !Array.isArray(j.delegates))
          return { status: "not_available", provider: id, reason: "The service sent an answer this page cannot read." };
        var out = { status: "ok", provider: id, source: str(j.source, 160) || name, empty_rent_sol: j.empty_rent_sol,
          delegates: j.delegates.slice(0, 10).map(function (d) { return { mint: str(d && d.mint, 64), delegate: str(d && d.delegate, 64) }; }),
          note: str(j.note, 300), as_of: str(j.as_of, 40), cached: j.cached === true };
        keys.forEach(function (k) { out[k] = j[k]; });
        return out;
      }
    };
  }
  // ---- token age ----------------------------------------------------------------------------------------
  // When a mint's first successful transaction happened, from the Worker (/v1/sol/token-age). The Worker reads the
  // oldest transaction directly, so a busy mint such as USDC has a real age. Not a holder provider: it is asked
  // alongside the Token Check read, and any failure just leaves the browser's own age read in charge.
  var AGE_TIMEOUT_MS = 8000;
  var MIN_UNIX = 1584000000; // 12 March 2020, before Solana's mainnet launched
  var AGE_REASONS = { page_cap: "The history was too long to reach its start.", no_history: "No transactions were found.", no_block_time: "The first transaction has no recorded time.", unreadable: "The answer could not be read." };
  async function tokenAge(ctx) {
    var id = "alchemy-worker";
    if (!cfg.base) return { status: "not_available", provider: id, reason: "Not set up." };
    var mint = ctx && ctx.mint;
    if (typeof mint !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return { status: "not_available", provider: id, reason: "Not a token address." };
    var a = await askWorker(id, cfg.base, "/v1/sol/token-age", "mint", mint, AGE_TIMEOUT_MS);
    if (a.status !== "ok") return a;
    var j = a.json;
    if (j.endpoint !== "token-age" || typeof j.complete !== "boolean") return { status: "not_available", provider: id, reason: "The service sent an answer this page cannot read." };
    if (j.complete !== true) return { status: "not_available", provider: id, reason: AGE_REASONS[j.reason] || "The first transaction was not reached.", incomplete: true, pages: cnt(j.pages) ? j.pages : null };
    var t = j.first_block_time, nowSec = Math.floor((ctx && typeof ctx.now === "number" ? ctx.now : Date.now()) / 1000);
    if (typeof t !== "number" || Math.floor(t) !== t || t < MIN_UNIX || t > nowSec + 300)
      return { status: "not_available", provider: id, reason: "The answer could not be read." };
    return { status: "ok", provider: id, complete: true, first_block_time: t, first_signature: str(j.first_signature, 100), first_slot: cnt(j.first_slot) ? j.first_slot : null,
      pages: cnt(j.pages) ? j.pages : null, as_of: str(j.as_of, 40), cached: j.cached === true };
  }

  register(workerProvider("alchemy-worker", "SolWhale Labs holder service (Alchemy)", function () { return cfg.base; }));
  register(workerProvider("ankr-fallback", "Fallback holder service (Ankr)", function () { return cfg.fallbackBase; }));
  register({
    id: "none", name: "No holder source", needsKey: false, chains: ["solana", "base"],
    topHolders: function () { return Promise.resolve({ status: "not_available", provider: "none", source: null, reason: "No holder data source is switched on." }); },
    walletTokens: function () { return Promise.resolve({ status: "not_available", provider: "none", source: null, reason: "No wallet token source is switched on." }); }
  });

  // The Worker base the EVM engine reads Ethereum and Robinhood Chain through (the same host and the same page setting).
  function workerBase() { return cfg.base; }
  return { register: register, use: use, setOrder: setOrder, configure: configure, current: current, list: list, tokenAge: tokenAge, workerBase: workerBase, CONFIG_NAMES: ["CHECK_WORKER_BASE", "CHECK_FALLBACK_BASE"] };
});
