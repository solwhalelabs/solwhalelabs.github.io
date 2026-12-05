/*! SolWhale Labs Check: holder data providers (MIT).
 * Holder data sits behind one small interface so a different source can be plugged in later without
 * touching the rules or the page:
 *
 *   provider = { id, name, needsKey: false, chains: ["solana"],
 *                topHolders(ctx) -> Promise<{ status: "ok" | "not_available", provider, source, reason?,
 *                                             top1_pct, top10_pct, holders: [{ owner, kind, label, pct }], note? }> }
 *
 * top1_pct and top10_pct are shares of total supply held by ordinary wallets (program-controlled and burn
 * addresses left out). Shipped providers need no key and call no paid service:
 *   - "token-check-rpc": reuses the Token Check engine's holder read (getTokenLargestAccounts on the visitor's
 *     RPC). Some keyless RPC nodes refuse that method; the result is then "not_available", never a pass.
 *   - "none": always "not_available".
 * No keys, no proxy, no secrets live in this file or anywhere in the page.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLCheckHolders = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var registry = {};
  var currentId = null;

  function register(p) {
    if (!p || typeof p.id !== "string" || typeof p.topHolders !== "function") throw new Error("A holder provider needs an id and topHolders().");
    if (p.needsKey) throw new Error("Providers that need a key are not accepted in the page.");
    registry[p.id] = p;
    if (!currentId) currentId = p.id;
    return p;
  }
  function use(id) { if (!registry[id]) throw new Error("Unknown holder provider: " + id); currentId = id; return registry[id]; }
  function current() { return currentId ? registry[currentId] : null; }
  function list() { return Object.keys(registry).map(function (k) { return { id: k, name: registry[k].name }; }); }

  register({
    id: "token-check-rpc", name: "Token Check holder read (Solana RPC getTokenLargestAccounts)", needsKey: false, chains: ["solana"],
    topHolders: function (ctx) {
      var rep = ctx && ctx.token;
      var c = rep && rep.concentration;
      var nc = rep && (rep.not_checked || []).filter(function (x) { return x.check === "concentration"; })[0];
      if (!c || c.status === "error" || nc) {
        return Promise.resolve({ status: "not_available", provider: "token-check-rpc", source: "getTokenLargestAccounts",
          reason: nc ? nc.reason : "The holder read did not run." });
      }
      if (c.status === "skipped") return Promise.resolve({ status: "not_available", provider: "token-check-rpc", source: "getTokenLargestAccounts", reason: c.note || "Skipped." });
      if (!c.owners_resolved) {
        return Promise.resolve({ status: "not_available", provider: "token-check-rpc", source: "getTokenLargestAccounts",
          reason: "Owners of the largest token accounts could not be resolved, so pools and wallets cannot be told apart." });
      }
      return Promise.resolve({ status: "ok", provider: "token-check-rpc", source: "getTokenLargestAccounts (20 largest token accounts)",
        top1_pct: c.nonprogram_top1_pct, top10_pct: c.nonprogram_top10_pct,
        program_controlled_pct: c.program_controlled_pct, burned_pct: c.burned_pct,
        holders: (c.top_holders || []).slice(0, 10).map(function (h) { return { owner: h.owner, kind: h.kind, label: h.label, pct: h.pct }; }),
        note: "Covers the 20 largest token accounts only; holders beyond them are not visible." });
    }
  });
  register({
    id: "none", name: "No holder source", needsKey: false, chains: ["solana", "base"],
    topHolders: function () { return Promise.resolve({ status: "not_available", provider: "none", source: null, reason: "No holder data source is switched on." }); }
  });
  use("token-check-rpc");

  return { register: register, use: use, current: current, list: list };
});
