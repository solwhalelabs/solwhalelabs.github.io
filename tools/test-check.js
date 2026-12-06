#!/usr/bin/env node
/* Tests for /check/: detection, the Solana and Base engines on canned RPC answers, the rule table, the method page,
 * the summary text, the holder provider interface and the downloadable report.
 * Run: node tools/test-check.js
 * The Token Check engine (stc.js, stc-util.js) lives in the sol-token-check repo and is served at /sol-token-check/.
 * Set SOL_TOKEN_CHECK_DIR to a checkout's docs/ folder to also run a token check through the real engine on canned
 * answers; without it those cases use a stand-in that returns a fixed Token Check report. */
"use strict";
var assert = require("assert"), fs = require("fs"), path = require("path");
var ROOT = path.resolve(__dirname, "..");
var A = function (p) { return require(path.join(ROOT, "assets", p)); };
var tests = [], only = process.argv[2];
function test(name, fn) { tests.push([name, fn]); }

// ---- base58 for the stand-in util (same alphabet as stc-util.js)
var STCDIR = process.env.SOL_TOKEN_CHECK_DIR || null;
var U = STCDIR ? require(path.join(STCDIR, "stc-util.js")) : (function () {
  var AL = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", P = (1n << 255n) - 19n;
  function dec(s) { var n = 0n; for (var i = 0; i < s.length; i++) { var k = AL.indexOf(s[i]); if (k < 0) throw new Error("bad"); n = n * 58n + BigInt(k); }
    var h = n === 0n ? "" : n.toString(16); if (h.length % 2) h = "0" + h; var raw = []; for (i = 0; i < h.length; i += 2) raw.push(parseInt(h.substr(i, 2), 16));
    var z = 0; while (z < s.length && s[z] === "1") z++; var o = new Uint8Array(z + raw.length); o.set(raw, z); return o; }
  function enc(b) { var n = 0n; for (var i = 0; i < b.length; i++) n = (n << 8n) | BigInt(b[i]); var o = ""; while (n > 0n) { o = AL[Number(n % 58n)] + o; n /= 58n; } var z = 0; while (z < b.length && b[z] === 0) z++; return "1".repeat(z) + o; }
  function mp(b, e, m) { var r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }
  function inv(a) { return mp(((a % P) + P) % P, P - 2n, P); }
  var D = (((-121665n * inv(121666n)) % P) + P) % P;
  function onCurve(k) { var y = 0n; for (var i = 31; i >= 0; i--) y = (y << 8n) | BigInt(k[i]); y &= (1n << 255n) - 1n; if (y >= P) return false;
    var num = (((y * y - 1n) % P) + P) % P, den = (D * y * y + 1n) % P, x2 = num * inv(den) % P; if (x2 === 0n) return (k[31] >> 7) === 0; return mp(x2, (P - 1n) / 2n, P) === 1n; }
  return { b58decode: dec, b58encode: enc, onCurve: onCurve, isPubkey: function (s) { try { return dec(s).length === 32; } catch (e) { return false; } } };
})();
globalThis.STCUtil = U;
var STC_REAL = STCDIR ? require(path.join(STCDIR, "stc.js")) : null;

var D = A("check/detect.js"), L = A("check/labels.js"), Holders = A("check/holders.js"), Rules = A("check/rules.js"),
    Ex = A("check/explain.js"), Rep = A("check/report.js");

// Tests set the Worker base and fetch themselves. They must not depend on the shipped CHECK_WORKER_BASE and must not
// call the live host (which may not resolve). resetHolders() restores a known empty base after each Worker test.
function resetHolders() {
  Holders.configure({ baseUrl: "", fallbackBaseUrl: "", fetch: null, timeoutMs: 12000 });
  Holders.setOrder(["token-check-rpc", "alchemy-worker", "ankr-fallback"]);
}
resetHolders();

var SolF = A("check/sol-engine.js"), EvmF = A("check/evm-engine.js");
var E = A("evm-token-check/etc-core.js"), W = A("wallet-detect.js");

class FakeRpcError extends Error { constructor(m, c) { super(m); this.name = "RpcError"; this.code = c; } }
var STUB_REPORT = {
  schema: "sol-token-check/1", token: { program: "SPL Token", decimals: 6, supply_raw: "1000", supply_ui: "0.001" },
  authorities: { mint_authority: "Aut1111111111111111111111111111111111111111", freeze_authority: null },
  metadata: { status: "found", name: "Test\u202e<script>", symbol: "TST" },
  concentration: { status: "ok", owners_resolved: true, nonprogram_top1_pct: 42.5, nonprogram_top10_pct: 80.1, top_holders: [] },
  age: { status: "approximate", age_seconds: 3600, age_text: "1h 0m" },
  flags: [{ id: "MINT_AUTHORITY_LIVE", severity: "high", title: "Mint authority is present" },
          { id: "METADATA_MUTABLE", severity: "warn", title: "Metadata is mutable" },
          { id: "NEW_TOKEN", severity: "warn", title: "Token is under 48 hours old" }],
  not_checked: [{ check: "honeypot / sell simulation", reason: "Needs trade history or a simulation; not done." }]
};
var STC_STUB = { VERSION: "stub", SCHEMA: "sol-token-check/1", RpcError: FakeRpcError, checkToken: async function () { return JSON.parse(JSON.stringify(STUB_REPORT)); } };

function solEngine(stc) { return SolF({ STC: stc || STC_STUB, STCUtil: U, Labels: L, Holders: Holders }); }
var Evm = EvmF({ Evm: E, Chains: W.CHAINS, Labels: L });

// fetch that answers from a table keyed by method (and optionally the first param)
function fakeFetch(table, seen) {
  return async function (url, init) {
    var b = JSON.parse(init.body); if (seen) seen.push(b.method);
    var key = b.method + ":" + (typeof b.params[0] === "string" ? b.params[0] : "");
    var v = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : table[b.method];
    if (v === undefined) return { ok: false, status: 500, text: async function () { return "{}"; }, json: async function () { return {}; } };
    var body = (v && v.__error) ? { jsonrpc: "2.0", id: b.id, error: v.__error } : { jsonrpc: "2.0", id: b.id, result: v };
    return { ok: true, status: 200, text: async function () { return JSON.stringify(body); }, json: async function () { return body; } };
  };
}
var NOW = new Date("2026-12-06T00:00:00Z"), NOWS = Math.floor(NOW.getTime() / 1000);
var opts = function (table, seen) { return { fetch: fakeFetch(table, seen), now: NOW, sleep: async function () {}, minIntervalMs: 0 }; };
function byId(ev, id) { return ev.checks.filter(function (c) { return c.id === id; })[0]; }

// ---------------------------------------------------------------- detection
test("detect: Solana address, signature, Base address and hash, explorer links, bad input", function () {
  var d = D.detect("  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v ", U);
  assert.deepStrictEqual([d.ok, d.chain, d.type, d.value], [true, "solana", "address", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"]);
  var sig = "5sg6yMGpovHrXdRdfeTduzHXX4a1iexje9UqJKs9NbWkYU5X92CS6XfQnNKYWRBMFWFgfzio66tted2zDhrK2wj4";
  assert.strictEqual(D.detect(sig, U).type, "signature");
  assert.strictEqual(D.detect("https://solscan.io/tx/" + sig, U).value, sig);
  assert.strictEqual(D.detect("https://explorer.solana.com/address/TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", U).type, "address");
  assert.strictEqual(D.detect("https://explorer.solana.com/address/TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA?cluster=devnet", U).ok, false);
  var b = D.detect("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", U);
  assert.deepStrictEqual([b.chain, b.evmChain, b.type, b.value], ["evm", null, "address", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"]);
  assert.strictEqual(D.detect("https://basescan.org/tx/0x" + "ab".repeat(32), U).type, "tx");
  // An explorer link names its chain; a bare 0x value does not, so the page reads every EVM chain.
  var H = "0x" + "ab".repeat(32), AD = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
  assert.strictEqual(D.detect("https://basescan.org/tx/" + H, U).evmChain, "base");
  assert.strictEqual(D.detect("https://etherscan.io/address/" + AD, U).evmChain, "ethereum");
  assert.strictEqual(D.detect("https://etherscan.io/token/" + AD, U).value, AD);
  assert.strictEqual(D.detect("https://robinhoodchain.blockscout.com/address/" + AD, U).evmChain, "robinhood");
  assert.strictEqual(D.detect("https://robinhoodchain.blockscout.com/tx/" + H, U).type, "tx");
  assert.strictEqual(D.detect("https://etherscan.io.evil.example/address/" + AD, U).ok, false);
  assert.strictEqual(D.detect(H, U).evmChain, null);
  assert.ok(/Base, Ethereum or Robinhood Chain/.test(D.detect("hello world", U).message));
  assert.strictEqual(D.detect("0x1234", U).ok, false);
  assert.strictEqual(D.detect("hello world", U).ok, false);
  assert.strictEqual(D.detect("", U).ok, false);
  assert.strictEqual(D.detect("https://evil.example/tx/abc", U).ok, false);
  assert.strictEqual(D.detect("x".repeat(400), U).ok, false);
  assert.strictEqual(D.detect("0OIl" + "1".repeat(40), U).ok, false);   // not base58
});

// ---------------------------------------------------------------- read-only allow-lists
test("readers refuse anything but read methods", async function () {
  var Sol = solEngine();
  var r = new Sol.Reader("https://example.invalid", { fetch: fakeFetch({}), sleep: async function () {} });
  await assert.rejects(r.call("sendTransaction", []), /not allowed/);
  await assert.rejects(r.call("requestAirdrop", []), /not allowed/);
  await assert.rejects(r.call("getTokenAccountsByOwner", []), /not allowed/);
  var c = Evm.Caller("https://example.invalid", fakeFetch({}));
  await assert.rejects(c("eth_sendRawTransaction", []), /not allowed/);
  await assert.rejects(c("eth_sendTransaction", []), /not allowed/);
  await assert.rejects(c("eth_sign", []), /not allowed/);
  ["sendTransaction", "simulateTransaction", "requestAirdrop"].forEach(function (m) { assert.ok(Sol.READ_METHODS.indexOf(m) < 0); });
  Evm.READ_METHODS.forEach(function (m) { assert.ok(/^eth_(get|call|chainId|blockNumber)/.test(m), m); });
});

// ---------------------------------------------------------------- Solana: program
var JUP = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", PD = "4Ec7ZxZS6Sbdg5UGSLHbAnM7GQHp2eFd4KYWRexAipQT";
test("Solana program: upgrade authority read from program data, authority is a PDA, deploy age from slots", async function () {
  var t = {};
  t["getAccountInfo:" + JUP] = { value: { executable: true, owner: "BPFLoaderUpgradeab1e11111111111111111111111", lamports: 1, space: 36, data: { parsed: { type: "program", info: { programData: PD } } } } };
  t["getAccountInfo:" + PD] = { value: { space: 2892269, data: ["AwAAAPYsXBwAAAAAAbEe+teWj6Z0MSjxc2hlsqQaHI6/h5QpWLZN6DqDii95", "base64"] } };
  t.getSlot = 476000000 + 216000 * 3;
  var f = await solEngine().inspect(D.detect(JUP, U), opts(t));
  assert.strictEqual(f.kind, "program");
  assert.strictEqual(f.facts.program.upgrade_authority, "CvQZZ23qYDWF2RUpxYJ8y9K4skmuvYEEjH7fK58jtipQ");
  assert.strictEqual(f.facts.program.authority_on_curve, false);
  assert.strictEqual(f.label.name, "Jupiter Aggregator (swap router)");
  var ev = Rules.evaluate(f);
  assert.strictEqual(byId(ev, "SOL-P01").result, "flag");
  assert.strictEqual(byId(ev, "SOL-P02").result, "pass");
  assert.strictEqual(byId(ev, "SOL-P03").result, ev.checks.length && f.facts.program.deploy_age_days < 7 ? "flag" : "pass");
  assert.ok(ev.total >= 20);
});
test("Solana program: no upgrade authority passes; unreadable program data is not checked, never a pass", async function () {
  var t = {}; var raw = Buffer.alloc(13); raw[0] = 3; raw[12] = 0;
  t["getAccountInfo:" + JUP] = { value: { executable: true, owner: "BPFLoaderUpgradeab1e11111111111111111111111", data: { parsed: { type: "program", info: { programData: PD } } } } };
  t["getAccountInfo:" + PD] = { value: { data: [raw.toString("base64"), "base64"] } };
  t.getSlot = 100;
  var ev = Rules.evaluate(await solEngine().inspect(D.detect(JUP, U), opts(t)));
  assert.strictEqual(byId(ev, "SOL-P01").result, "pass");
  assert.strictEqual(byId(ev, "SOL-P01").detail, "No upgrade authority: the code is fixed.");
  t["getAccountInfo:" + PD] = { __error: { code: -32602, message: "Request blocked" } };
  var f2 = await solEngine().inspect(D.detect(JUP, U), opts(t));
  var ev2 = Rules.evaluate(f2);
  assert.strictEqual(byId(ev2, "SOL-P01").result, "not_checked");
  assert.strictEqual(byId(ev2, "SOL-P02").result, "not_checked");
  assert.ok(ev2.not_run >= 2 && ev2.not_run_points >= 30);
  assert.ok(f2.not_checked.some(function (x) { return x.check === "upgrade authority"; }));
});

// ---------------------------------------------------------------- Solana: wallet
var WAL = "DYatyzkXBf5arcPK7RUHDGTrfichp3sFZgY1pzmdoqDi";
test("Solana wallet: new and mostly failing wallet is flagged; holdings listed as not checked", async function () {
  resetHolders();
  var t = {};
  t["getAccountInfo:" + WAL] = { value: { executable: false, owner: "11111111111111111111111111111111", lamports: 2500000000, data: ["", "base64"] } };
  t.getSignaturesForAddress = Array.from({ length: 12 }, function (_, i) { return { signature: "s" + i, blockTime: NOWS - 3600 * (i + 1), err: i < 8 ? { InstructionError: [0, "x"] } : null }; });
  var f = await solEngine().inspect(D.detect(WAL, U), opts(t));
  assert.strictEqual(f.kind, "wallet");
  var ev = Rules.evaluate(f);
  assert.strictEqual(byId(ev, "SOL-W01").result, "flag");
  assert.strictEqual(byId(ev, "SOL-W02").result, "flag");
  assert.strictEqual(byId(ev, "SOL-W03").result, "info");
  assert.strictEqual(ev.total, 15);
  assert.ok(f.not_checked.some(function (x) { return x.check === "token holdings"; }));
  assert.ok(f.not_checked.some(function (x) { return x.check === "known scam lists"; }));
});
test("Solana: missing account at an on-curve address reads as an unused wallet", async function () {
  var t = {}; t["getAccountInfo:" + WAL] = { value: null }; t.getSignaturesForAddress = [];
  var f = await solEngine().inspect(D.detect(WAL, U), opts(t));
  assert.strictEqual(f.kind, "wallet"); assert.strictEqual(f.facts.exists, false);
  var ev = Rules.evaluate(f);
  assert.strictEqual(ev.total, 0);
  assert.ok(/No account exists/.test(Ex.summarize(f, ev)[0]));
});

// ---------------------------------------------------------------- Solana: token account
var TA = "7GqVd5f5LCoaEH3t4V3BqD6P2CmD7NUTbP9D9qbnt2mR";
test("Solana token account: frozen, delegate and close authority", async function () {
  var t = {};
  t["getAccountInfo:" + TA] = { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", lamports: 2039280, data: { parsed: { type: "account", info: {
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", owner: WAL, state: "frozen", delegate: JUP, delegatedAmount: { uiAmountString: "5" },
    closeAuthority: "CvQZZ23qYDWF2RUpxYJ8y9K4skmuvYEEjH7fK58jtipQ", tokenAmount: { uiAmountString: "10", decimals: 6 } } } } } };
  t.getSignaturesForAddress = [];
  var f = await solEngine().inspect(D.detect(TA, U), opts(t));
  assert.strictEqual(f.kind, "token-account");
  var ev = Rules.evaluate(f);
  assert.deepStrictEqual(["SOL-A01", "SOL-A02", "SOL-A03"].map(function (i) { return byId(ev, i).result; }), ["flag", "flag", "flag"]);
  assert.strictEqual(ev.total, 30);
});

// ---------------------------------------------------------------- Solana: transaction
var SIG = "5sg6yMGpovHrXdRdfeTduzHXX4a1iexje9UqJKs9NbWkYU5X92CS6XfQnNKYWRBMFWFgfzio66tted2zDhrK2wj4";
function txFixture() {
  return { slot: 1, blockTime: NOWS - 60, version: 1, transaction: { message: {
    accountKeys: [{ pubkey: WAL, signer: true, writable: true }, { pubkey: TA, signer: false, writable: true }],
    instructions: [
      { program: "system", programId: "11111111111111111111111111111111", parsed: { type: "advanceNonce", info: {} } },
      { program: "spl-token", programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", parsed: { type: "approve", info: { source: TA, delegate: JUP, owner: WAL, amount: "1000" } } },
      { program: "spl-token", programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", parsed: { type: "setAuthority", info: { account: TA, authorityType: "accountOwner", newAuthority: JUP } } },
      { program: "spl-token", programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", parsed: { type: "setAuthority", info: { account: TA, authorityType: "closeAccount", newAuthority: JUP } } },
      { programId: "Unknown1111111111111111111111111111111111111", data: "x" }] } },
    meta: { err: null, fee: 5000, preBalances: [10, 0], postBalances: [5, 0], preTokenBalances: [], postTokenBalances: [],
      innerInstructions: [{ index: 4, instructions: [{ program: "system", programId: "11111111111111111111111111111111", parsed: { type: "assign", info: { account: WAL, owner: JUP } } }] }] } };
}
test("Solana transaction: approve, owner change, signer assigned, durable nonce; close-authority change ignored", async function () {
  var t = {}; t.getTransaction = txFixture();
  var f = await solEngine().inspect(D.detect(SIG, U), opts(t));
  assert.strictEqual(f.kind, "tx");
  var ev = Rules.evaluate(f);
  var r = {}; ev.checks.forEach(function (c) { r[c.id] = c.result; });
  assert.deepStrictEqual([r["SOL-X02"], r["SOL-X03"], r["SOL-X04"], r["SOL-X05"], r["SOL-X06"], r["SOL-X07"]], ["flag", "flag", "pass", "flag", "flag", "info"]);
  assert.strictEqual(ev.total, 90);
  assert.strictEqual(f.facts.unlabelled_programs.length, 1);
});
test("Solana transaction: not found reads as not checked", async function () {
  var t = {}; t.getTransaction = null;
  var f = await solEngine().inspect(D.detect(SIG, U), opts(t));
  var ev = Rules.evaluate(f);
  assert.ok(ev.checks.every(function (c) { return c.result === "not_checked"; }));
  assert.strictEqual(ev.total, 0);
  assert.ok(/No transaction/.test(Ex.summarize(f, ev)[0]));
});

// ---------------------------------------------------------------- Solana: token through the Token Check engine
var USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
test("Solana token: Token Check flags map to rules, holders come from the provider, T22-only rules drop out", async function () {
  var t = {}; t["getAccountInfo:" + USDC] = { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: {} } } } };
  var f = await solEngine().inspect(D.detect(USDC, U), opts(t));
  assert.strictEqual(f.kind, "token");
  assert.strictEqual(f.facts.holders.status, "ok");
  var ev = Rules.evaluate(f);
  assert.ok(!byId(ev, "SOL-T03"), "Token-2022 rules do not apply to an SPL Token mint");
  assert.strictEqual(byId(ev, "SOL-T01").result, "flag");
  assert.strictEqual(byId(ev, "SOL-T02").result, "pass");
  assert.strictEqual(byId(ev, "SOL-T13").result, "flag");
  assert.strictEqual(byId(ev, "SOL-T14").result, "flag");
  assert.strictEqual(byId(ev, "SOL-T15").result, "flag");
  assert.strictEqual(byId(ev, "SOL-T16").result, "flag");
  assert.strictEqual(ev.total, 25 + 5 + 15 + 15 + 10);
  assert.ok(f.not_checked.some(function (x) { return /LP/.test(x.check); }));
  var s = Ex.summarize(f, ev).join(" ");
  assert.ok(s.indexOf("\u202e") < 0, "direction characters from token names are dropped");
});
test("Solana token: refused holder read is not checked, and the gap is reported", async function () {
  resetHolders();
  var stc = Object.assign({}, STC_STUB, { checkToken: async function () { var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.concentration = { status: "error" }; r.not_checked.push({ check: "concentration", reason: "HTTP 403 from RPC" }); return r; } });
  var t = {}; t["getAccountInfo:" + USDC] = { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: {} } } } };
  var f = await solEngine(stc).inspect(D.detect(USDC, U), opts(t));
  var ev = Rules.evaluate(f);
  assert.strictEqual(byId(ev, "SOL-T14").result, "not_checked");
  assert.strictEqual(byId(ev, "SOL-T15").result, "not_checked");
  assert.strictEqual(ev.not_run_points >= 30, true);
  assert.ok(Ex.summarize(f, ev).some(function (x) { return /could not run, worth up to/.test(x); }));
});
if (STC_REAL) test("Solana token through the real Token Check engine (canned answers)", async function () {
  resetHolders();
  var info = { decimals: 6, supply: "1000000", isInitialized: true, mintAuthority: null, freezeAuthority: "Aut1111111111111111111111111111111111111111" };
  var t = {}; t["getAccountInfo:" + USDC] = { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", lamports: 1, data: { parsed: { type: "mint", info: info }, program: "spl-token" } } };
  t.getAccountInfo = { value: null };
  t.getTokenLargestAccounts = { __error: { code: -32602, message: "Request blocked" } };
  t.getMultipleAccounts = { value: [] };
  t.getSignaturesForAddress = [{ signature: "a", blockTime: NOWS - 86400 * 30, err: null }];
  // The history-wall probe must not reuse the mint's 30-day signature, or a complete history looks truncated.
  t["getSignaturesForAddress:" + solEngine(STC_REAL).SIG_HISTORY_PROBE] = [{ signature: "probe", blockTime: NOWS - 86400 * 365 * 5, err: null }];
  var f = await solEngine(STC_REAL).inspect(D.detect(USDC, U), opts(t));
  var ev = Rules.evaluate(f);
  assert.strictEqual(byId(ev, "SOL-T01").result, "pass");
  assert.strictEqual(byId(ev, "SOL-T02").result, "flag");
  assert.strictEqual(byId(ev, "SOL-T14").result, "not_checked");
  assert.strictEqual(byId(ev, "SOL-T16").result, "pass");
});
function tokenFact(age, flags, nc) {
  return { chain: "solana", kind: "token", input: USDC, facts: { token: { age: age, flags: flags || [], not_checked: nc || [] } } };
}
test("SOL-T16: busy or pruned mint is Info, not Not checked; a year-plus bound is a Pass", function () {
  var ev, c;
  ev = Rules.evaluate(tokenFact({ status: "lower_bound", capped: true, age_seconds: 140400, age_text: "1d 15h", source: "metadata account" }));
  c = byId(ev, "SOL-T16");
  assert.strictEqual(c.result, "info");
  assert.ok(/^We couldn't find when this token was created\./.test(c.detail));
  assert.ok(/too many recent transactions/.test(c.detail));
  assert.ok(/The token could be under 48 hours old or much older\./.test(c.detail));
  assert.ok(c.detail.indexOf("1d 15h") < 0, "must not quote a short window as the age");
  ev = Rules.evaluate(tokenFact({ status: "capped", capped: true, age_seconds: 42, age_text: "0m" }));
  assert.strictEqual(byId(ev, "SOL-T16").result, "info");
  assert.ok(/The token could be under 48 hours old or much older\./.test(byId(ev, "SOL-T16").detail));
  ev = Rules.evaluate(tokenFact({ status: "capped", capped: true, age_seconds: 5 * 86400, age_text: "5d 0h" }));
  c = byId(ev, "SOL-T16");
  assert.strictEqual(c.result, "info");
  assert.ok(/at least 48 hours old/.test(c.detail));
  assert.ok(c.detail.indexOf("5d") < 0);
  ev = Rules.evaluate(tokenFact({ status: "lower_bound", capped: true, age_seconds: 4 * 31557600 + 86400, age_text: "4y 1d" }));
  c = byId(ev, "SOL-T16");
  assert.strictEqual(c.result, "pass");
  assert.ok(/Over 4 years/.test(c.detail));
  ev = Rules.evaluate(tokenFact({ status: "approximate", age_seconds: 3600, age_text: "1h 0m" }, [{ id: "NEW_TOKEN", title: "Token is under 48 hours old" }]));
  assert.strictEqual(byId(ev, "SOL-T16").result, "flag");
  ev = Rules.evaluate(tokenFact({ status: "approximate", age_seconds: 30 * 86400, age_text: "30d 0h" }));
  assert.strictEqual(byId(ev, "SOL-T16").result, "pass");
  ev = Rules.evaluate(tokenFact({ status: "error", reason: "HTTP 429 from RPC" }, [], [{ check: "age", reason: "HTTP 429 from RPC" }]));
  assert.strictEqual(byId(ev, "SOL-T16").result, "not_checked");
  ev = Rules.evaluate(tokenFact({ status: "approximate", age_seconds: 36 * 3600, age_text: "1d 12h", history_truncated: true }, [{ id: "NEW_TOKEN", title: "Token is under 48 hours old" }]));
  c = byId(ev, "SOL-T16");
  assert.strictEqual(c.result, "info");
  assert.ok(/only keeps recent history/.test(c.detail));
  assert.ok(/The token could be under 48 hours old or much older\./.test(c.detail));
  assert.ok(c.detail.indexOf("too many recent transactions") < 0);
});
test("Solana token: history truncated at the RPC wall is not treated as a new-token flag", async function () {
  var wall = NOWS - 36 * 3600;
  var stc = Object.assign({}, STC_STUB, { checkToken: async function () {
    var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.age = { status: "approximate", age_seconds: 36 * 3600 - 600, age_text: "1d 11h",
      oldest_block_time: new Date((wall + 600) * 1000).toISOString().slice(0, 19) + "Z" };
    return r;
  } });
  var t = mintTable();
  t.getFirstAvailableBlock = 100;
  t.getBlockTime = wall;
  var f = await solEngine(stc).inspect(D.detect(USDC, U), opts(t));
  assert.strictEqual(f.facts.token.age.history_truncated, true);
  assert.strictEqual(f.facts.token.age.rpc_first_available_slot, 100);
  assert.ok(!(f.facts.token.flags || []).some(function (x) { return x.id === "NEW_TOKEN"; }));
  var ev = Rules.evaluate(f);
  var c = byId(ev, "SOL-T16");
  assert.strictEqual(c.result, "info");
  assert.ok(/only keeps recent history/.test(c.detail));
  assert.ok(/The token could be under 48 hours old or much older\./.test(c.detail));
});
test("Solana token: a failed history-wall read leaves the Token Check age unchanged", async function () {
  var t = mintTable();
  var f = await solEngine().inspect(D.detect(USDC, U), opts(t));
  assert.ok(!f.facts.token.age.history_truncated);
  assert.ok((f.facts.token.flags || []).some(function (x) { return x.id === "NEW_TOKEN"; }));
  assert.strictEqual(byId(Rules.evaluate(f), "SOL-T16").result, "flag");
});
test("Solana token: a cleaned first block still uses the signature-history probe as the wall", async function () {
  var wall = NOWS - 36 * 3600;
  var stc = Object.assign({}, STC_STUB, { checkToken: async function () {
    var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.age = { status: "approximate", age_seconds: 36 * 3600 - 600, age_text: "1d 11h",
      oldest_block_time: new Date((wall + 600) * 1000).toISOString().slice(0, 19) + "Z" };
    return r;
  } });
  var Eng = solEngine(stc);
  var t = mintTable();
  t.getFirstAvailableBlock = 100;
  t.getBlockTime = { __error: { code: -32001, message: "Block 100 cleaned up, does not exist on node. First available block: 120" } };
  t["getSignaturesForAddress:" + Eng.SIG_HISTORY_PROBE] = [
    { signature: "new", blockTime: wall + 2000 },
    { signature: "old", blockTime: wall }
  ];
  var f = await Eng.inspect(D.detect(USDC, U), opts(t));
  assert.strictEqual(f.facts.token.age.history_truncated, true);
  assert.strictEqual(f.facts.token.age.rpc_signature_probe_complete, true);
  assert.ok(!(f.facts.token.flags || []).some(function (x) { return x.id === "NEW_TOKEN"; }));
  assert.strictEqual(byId(Rules.evaluate(f), "SOL-T16").result, "info");
});
test("Solana token: a complete history a few minutes older than the signature wall is still truncated", async function () {
  var wall = NOWS - 36 * 3600;
  var stc = Object.assign({}, STC_STUB, { checkToken: async function () {
    var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.age = { status: "approximate", age_seconds: 36 * 3600 + 600, age_text: "1d 12h",
      oldest_block_time: new Date((wall - 600) * 1000).toISOString().slice(0, 19) + "Z" };
    return r;
  } });
  var Eng = solEngine(stc);
  var t = mintTable();
  t["getSignaturesForAddress:" + Eng.SIG_HISTORY_PROBE] = [{ signature: "old", blockTime: wall }];
  var f = await Eng.inspect(D.detect(USDC, U), opts(t));
  assert.strictEqual(f.facts.token.age.history_truncated, true);
  assert.strictEqual(byId(Rules.evaluate(f), "SOL-T16").result, "info");
  assert.ok(/only keeps recent history/.test(byId(Rules.evaluate(f), "SOL-T16").detail));
  assert.ok(/The token could be under 48 hours old or much older\./.test(byId(Rules.evaluate(f), "SOL-T16").detail));
});
test("Solana token: a mint younger than the signature wall is still flagged as new", async function () {
  var wall = NOWS - 36 * 3600;
  var stc = Object.assign({}, STC_STUB, { checkToken: async function () {
    var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.age = { status: "approximate", age_seconds: 12 * 3600, age_text: "12h 0m",
      oldest_block_time: new Date((NOWS - 12 * 3600) * 1000).toISOString().slice(0, 19) + "Z" };
    return r;
  } });
  var Eng = solEngine(stc);
  var t = mintTable();
  t.getFirstAvailableBlock = 100;
  t.getBlockTime = wall;
  t["getSignaturesForAddress:" + Eng.SIG_HISTORY_PROBE] = [{ signature: "old", blockTime: wall }];
  var f = await Eng.inspect(D.detect(USDC, U), opts(t));
  assert.ok(!f.facts.token.age.history_truncated);
  assert.ok((f.facts.token.flags || []).some(function (x) { return x.id === "NEW_TOKEN"; }));
  assert.strictEqual(byId(Rules.evaluate(f), "SOL-T16").result, "flag");
});
test("Solana token: a 33-hour-old mint against a 36-hour wall keeps the new-token flag", async function () {
  var wall = NOWS - 36 * 3600;
  var stc = Object.assign({}, STC_STUB, { checkToken: async function () {
    var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.age = { status: "approximate", age_seconds: 33 * 3600, age_text: "1d 9h",
      oldest_block_time: new Date((NOWS - 33 * 3600) * 1000).toISOString().slice(0, 19) + "Z" };
    return r;
  } });
  var Eng = solEngine(stc);
  var t = mintTable();
  t["getSignaturesForAddress:" + Eng.SIG_HISTORY_PROBE] = [{ signature: "old", blockTime: wall }];
  var f = await Eng.inspect(D.detect(USDC, U), opts(t));
  assert.ok(!f.facts.token.age.history_truncated);
  assert.ok((f.facts.token.flags || []).some(function (x) { return x.id === "NEW_TOKEN"; }));
  assert.strictEqual(byId(Rules.evaluate(f), "SOL-T16").result, "flag");
});
test("Solana token: oldest at the wall plus 25 minutes is truncated; at plus 2 hours it is not", async function () {
  var wall = NOWS - 36 * 3600;
  function run(oldest) {
    var stc = Object.assign({}, STC_STUB, { checkToken: async function () {
      var r = JSON.parse(JSON.stringify(STUB_REPORT));
      r.age = { status: "approximate", age_seconds: Math.max(0, NOWS - oldest), age_text: "x",
        oldest_block_time: new Date(oldest * 1000).toISOString().slice(0, 19) + "Z" };
      return r;
    } });
    var Eng = solEngine(stc);
    var t = mintTable();
    t["getSignaturesForAddress:" + Eng.SIG_HISTORY_PROBE] = [{ signature: "old", blockTime: wall }];
    return Eng.inspect(D.detect(USDC, U), opts(t));
  }
  var a = await run(wall + 25 * 60);
  assert.strictEqual(a.facts.token.age.history_truncated, true);
  assert.ok(!(a.facts.token.flags || []).some(function (x) { return x.id === "NEW_TOKEN"; }));
  var b = await run(wall + 2 * 3600);
  assert.ok(!b.facts.token.age.history_truncated);
  assert.ok((b.facts.token.flags || []).some(function (x) { return x.id === "NEW_TOKEN"; }));
});

// ---------------------------------------------------------------- plain copy
var RAW_ERRORS = [
  "Token Check holder read (visitor's Solana RPC): HTTP 403 from RPC: Request blocked. Keyless Solana RPC nodes often restrict getTokenLargestAccounts; try another endpoint with --rpc-url. SolWhale Labs holder service (Alchemy): The service did not answer.",
  "HTTP 429 from RPC: Too many requests", "RPC request failed (HTTP 500)", "unexpected getSignaturesForAddress response", "eth_getBalance timed out",
  "Program data could not be read (HTTP 503 from RPC: upstream unavailable)."
];
test("plain copy: reasons that talk about servers, methods or status codes become one plain sentence, the original goes to details", function () {
  RAW_ERRORS.forEach(function (raw) {
    var r = Ex.plainReason("concentration", raw);
    assert.ok(!Ex.JARGON.test(r.text), r.text);
    assert.ok(/^We couldn't read who holds this token( because the data source [a-z' ]+)?\.$/.test(r.text), r.text);
    assert.strictEqual(r.detail, raw);
  });
  assert.strictEqual(Ex.plainReason("concentration", RAW_ERRORS[0]).text, "We couldn't read who holds this token because the data source refused the request.");
  assert.strictEqual(Ex.plainReason("age", "HTTP 429 from RPC").text, "We couldn't find when this token was created because the data source was limiting requests.");
  assert.strictEqual(Ex.plainReason("age", "").text, "We couldn't find when this token was created.");
  assert.strictEqual(Ex.plainReason("something else", "HTTP 500").text, "We couldn't read this part because the data source did not answer.");
  var plain = Ex.plainReason("wallet age", "Only the last 100 transactions are read; older history is not.");
  assert.deepStrictEqual(plain, { text: "Only the last 100 transactions are read; older history is not.", detail: "" });
  assert.strictEqual(Ex.plainCheck("concentration"), "Holder concentration");
  assert.strictEqual(Ex.plainCheck("what each instruction does in full"), "What each instruction does in full");
  assert.strictEqual(Ex.plainHost("solana-rpc.publicnode.com"), "PublicNode (Solana)");
  assert.strictEqual(Ex.plainHost("some-rpc.example.org"), "the data source");
  assert.ok(!Ex.JARGON.test(Ex.plainSource("Token Check holder read (visitor's Solana RPC)")));
  assert.ok(!Ex.JARGON.test(Ex.plainSource("SolWhale Labs holder service (Alchemy)")));
});
test("plain copy: no rule sentence, Info text or built-in Not checked reason names a server, method or status code", function () {
  var bad = [];
  Object.keys(Ex.SAY).forEach(function (id) {
    var s = Ex.SAY[id];
    Object.keys(s).forEach(function (k) { if (typeof s[k] === "string" && Ex.JARGON.test(s[k])) bad.push(id + "." + k + ": " + s[k]); });
  });
  // every literal handed to FLAG( PASS( INFO( NC( in the rules, and every built-in Not checked reason in the engines
  ["rules.js", "sol-engine.js", "evm-engine.js"].forEach(function (file) {
    var src = fs.readFileSync(path.join(ROOT, "assets/check", file), "utf8"), re = /\b(?:FLAG|PASS|INFO|NC|nc)\((?:"[^"]*",\s*)?"((?:[^"\\\n]|\\.)*)"/g, m;
    while ((m = re.exec(src))) if (Ex.JARGON.test(m[1])) bad.push(file + ": " + m[1]);
  });
  assert.deepStrictEqual(bad, []);
});
test("plain copy: the visible age wording keeps the 48-hour disclosure and says nothing about the data source's inner workings", function () {
  var walls = [{ status: "approximate", history_truncated: true, age_seconds: 42, age_text: "0m" }, { status: "capped", capped: true, age_seconds: 42, age_text: "0m" },
    { status: "lower_bound", capped: true, age_seconds: 140400, age_text: "1d 15h" }];
  walls.forEach(function (a) {
    var row = Ex.card(byId(Rules.evaluate(tokenFact(a)), "SOL-T16"));
    assert.strictEqual(row.result, "info");
    assert.ok(/^We couldn't find when this token was created\./.test(row.sentence), row.sentence);
    assert.ok(/The token could be under 48 hours old or much older\.$/.test(row.sentence), row.sentence);
    assert.ok(!Ex.JARGON.test(row.sentence) && !/Not available/.test(row.sentence));
  });
  var old = Ex.card(byId(Rules.evaluate(tokenFact({ status: "approximate", capped: true, age_seconds: 3 * 86400, age_text: "3d" })), "SOL-T16"));
  assert.ok(old.sentence.length > 0);
  var ge48 = Rules.evaluate(tokenFact({ status: "capped", capped: true, age_seconds: 60 * 3600, age_text: "2d 12h" }));
  assert.strictEqual(byId(ge48, "SOL-T16").detail, "We couldn't find when this token was created, but it is at least 48 hours old.");
  // an engine reason that is raw goes to Details and the card says the plain thing
  var raw = byId(Rules.evaluate(tokenFact({ status: "error", reason: "HTTP 403 from RPC: Request blocked" })), "SOL-T16");
  assert.strictEqual(raw.result, "not_checked");
  var card = Ex.card(raw);
  assert.ok(!Ex.JARGON.test(card.sentence), card.sentence);
});
test("plain copy: a sentence that still names a server or method is replaced, never shown", function () {
  var c = { id: "SOL-T14", result: "flag", detail: "HTTP 403 from RPC: getTokenLargestAccounts is blocked" };
  var s = Ex.sentence(c);
  assert.ok(!Ex.JARGON.test(s), s);
  assert.ok(!Ex.JARGON.test(Ex.sentence({ id: "SOL-T14", result: "not_checked", detail: "getTokenLargestAccounts" })));
});

// ---------------------------------------------------------------- Worker token age
var AGE_WORKER = "https://check-api.example.test";
function ageAnswer(over) {
  return Object.assign({ status: "ok", endpoint: "token-age", mint: USDC, complete: true, reason: "first_transaction", pages: 1, first_block_time: 1611000000,
    first_block_time_iso: "2021-01-18T20:00:00.000Z", first_signature: "Sig1111111111111111111111111111111111111111111111111111111111111111", first_slot: 100, cu: 100, cached: false }, over || {});
}
// answers /v1/sol/token-age from `age` (an answer, or an Error to throw) and anything else with a plain not_checked
function ageFetch(age, seen) {
  return async function (url, init) {
    seen.push(String(url));
    if (/\/v1\/sol\/token-age\?/.test(String(url))) { if (age instanceof Error) throw age; return { ok: true, status: 200, json: async function () { return age; } }; }
    return { ok: true, status: 200, json: async function () { return { status: "not_checked", reason: "off" }; } };
  };
}
// a Token Check report whose age is the pruned edge of the node's history (the busy-mint and quiet-old-mint case)
function prunedStc(extra) {
  var wall = NOWS - 36 * 3600;
  return { wall: wall, stc: Object.assign({}, STC_STUB, { checkToken: async function () {
    var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.age = Object.assign({ status: "approximate", age_seconds: 36 * 3600 + 600, age_text: "1d 12h", oldest_block_time: new Date((wall - 600) * 1000).toISOString().slice(0, 19) + "Z" }, extra || {});
    return r;
  } }) };
}
async function inspectWithAge(age, stcInfo) {
  var seen = [], Eng = solEngine(stcInfo.stc);
  Holders.configure({ baseUrl: AGE_WORKER, fetch: ageFetch(age, seen) });
  try {
    var tb = mintTable(); tb["getSignaturesForAddress:" + Eng.SIG_HISTORY_PROBE] = [{ signature: "old", blockTime: stcInfo.wall }];
    var f = await Eng.inspect(D.detect(USDC, U), opts(tb));
    return { f: f, seen: seen.filter(function (u) { return /token-age/.test(u); }), ev: Rules.evaluate(f) };
  } finally { resetHolders(); }
}
test("plain copy: EVM not-checked reasons, chain sentences and host names stay plain, and raw method errors are rewritten", function () {
  ["Ethereum", "Base", "Robinhood Chain"].forEach(function (n) {
    [
      "Token balances on " + n + " are not listed yet.",
      n + " does not list a wallet's past transactions here; only the count of sent transactions is read.",
      "No holder data source for " + n + " is switched on.",
      "Selling is not simulated and pools are not read on " + n + " yet.",
      "Only " + n + " was read for this result. A hash from another chain is not found here; use the chain buttons to read another.",
      "The 24-block window on " + n + " was too large to pass on, so only the latest 6 blocks were read. It is a small sample, not a complete holder set.",
      "The ETH balance could not be read (the data source took too long).",
      "The count of sent transactions could not be read (the data source took too long).",
      "This is a contract on " + n + ".",
      "This is an account on " + n + " with no contract code.",
      "No transaction with this hash was found on " + n + ".",
      "The lookup service for " + n + " is not set up.",
      "The answer was too large to pass on."
    ].forEach(function (t) { assert.ok(!Ex.JARGON.test(t), t); });
  });
  assert.strictEqual(Ex.plainHost("mainnet.base.org"), "Base's own node");
  assert.strictEqual(Ex.plainHost("check-api.solwhalelabs.com"), "SolWhale Labs' lookup service");
  var r = Ex.plainReason("ETH balance", "eth_getBalance timed out");
  assert.ok(!Ex.JARGON.test(r.text), r.text);
  assert.strictEqual(r.detail, "eth_getBalance timed out");
  r = Ex.plainReason("transfer log sample (eth_getLogs)", "eth_getLogs for Transfer in blocks 1-500 could not be read (HTTP 503)");
  assert.ok(!Ex.JARGON.test(r.text) && r.detail, r.text);
  assert.strictEqual(Ex.sentence({ id: "ETH-C01", result: "pass", name: "Owner address" }), Ex.sentence({ id: "BASE-C01", result: "pass", name: "Owner address" }));
  assert.strictEqual(Ex.sentence({ id: "RH-X01", result: "not_checked", name: "Found on chain" }), Ex.sentence({ id: "BASE-X01", result: "not_checked", name: "Found on chain" }));
});

test("Worker token age: a busy or pruned mint gets its real age from the first transaction", async function () {
  var r = await inspectWithAge(ageAnswer(), prunedStc());
  assert.strictEqual(r.seen.length, 1);
  assert.strictEqual(r.seen[0], AGE_WORKER + "/v1/sol/token-age?mint=" + USDC);
  var a = r.f.facts.token.age;
  assert.strictEqual(a.worker_age, true); assert.strictEqual(a.status, "approximate"); assert.strictEqual(a.capped, false); assert.ok(!a.history_truncated);
  assert.strictEqual(a.oldest_block_time, "2021-01-18T20:00:00Z");
  assert.strictEqual(r.f.age_source, "worker");
  var ids = r.f.facts.token.flags.map(function (x) { return x.id; });
  assert.ok(ids.indexOf("NEW_TOKEN") < 0 && ids.indexOf("AGE") >= 0);
  var c = byId(r.ev, "SOL-T16");
  assert.strictEqual(c.result, "pass");
  assert.strictEqual(c.detail, "About 5 years and 10 months old. Its first transaction was on 18 Jan 2021.");
  assert.ok(!/signature|window|RPC/.test(c.detail));
});
test("Worker token age: a mint the Worker finds under 48 hours old is flagged, even though the browser's window hid it", async function () {
  var born = NOWS - 20 * 3600;
  var r = await inspectWithAge(ageAnswer({ first_block_time: born }), prunedStc());
  var c = byId(r.ev, "SOL-T16");
  assert.strictEqual(c.result, "flag"); assert.strictEqual(c.points, 10);
  assert.strictEqual(c.detail, "Token is under 48 hours old (first transaction 20h 0m ago).");
  assert.ok(r.f.facts.token.flags.some(function (x) { return x.id === "NEW_TOKEN"; }));
  var d = await inspectWithAge(ageAnswer({ first_block_time: NOWS - 3 * 86400 }), prunedStc());
  assert.strictEqual(byId(d.ev, "SOL-T16").result, "info");
  assert.strictEqual(byId(d.ev, "SOL-T16").detail, "Under 7 days old (first transaction 3d 0h ago).");
  var e = await inspectWithAge(ageAnswer({ first_block_time: NOWS - 20 * 86400 }), prunedStc());
  assert.strictEqual(byId(e.ev, "SOL-T16").detail, "About 20 days old. Its first transaction was on 16 Nov 2026.");
});
test("Worker token age: an age error in the browser read is replaced when the Worker has the first transaction", async function () {
  var stc = Object.assign({}, STC_STUB, { checkToken: async function () {
    var r = JSON.parse(JSON.stringify(STUB_REPORT));
    r.age = { status: "error", reason: "HTTP 500 from RPC" };
    r.flags = r.flags.concat([{ id: "AGE_NOT_CHECKED", severity: "info", title: "Age could not be checked" }]);
    r.not_checked.push({ check: "age", reason: "HTTP 500 from RPC" });
    return r;
  } });
  var r = await inspectWithAge(ageAnswer(), { wall: NOWS - 36 * 3600, stc: stc });
  assert.ok(!r.f.not_checked.some(function (x) { return x.check === "age"; }));
  assert.ok(!r.f.facts.token.flags.some(function (x) { return x.id === "AGE_NOT_CHECKED" || x.id === "NEW_TOKEN"; }));
  assert.strictEqual(byId(r.ev, "SOL-T16").result, "pass");
});
test("Worker token age: no answer, an incomplete answer or an unreadable one leaves the browser's wording", async function () {
  var bad = [new Error("offline"), ageAnswer({ complete: false, reason: "page_cap", first_block_time: null }), { status: "not_checked", reason: "The data source is limiting requests right now." },
    ageAnswer({ endpoint: "holders" }), ageAnswer({ complete: "yes" }), ageAnswer({ first_block_time: 5 }), ageAnswer({ first_block_time: NOWS + 3600 }),
    ageAnswer({ first_block_time: 1611000000.5 }), ageAnswer({ first_block_time: "1611000000" }), null, "text"];
  for (var i = 0; i < bad.length; i++) {
    var r = await inspectWithAge(bad[i], prunedStc());
    var a = r.f.facts.token.age;
    assert.ok(!a.worker_age, "case " + i);
    assert.strictEqual(a.history_truncated, true, "case " + i);
    var c = byId(r.ev, "SOL-T16");
    assert.strictEqual(c.result, "info", "case " + i);
    assert.ok(/The token could be under 48 hours old or much older\./.test(c.detail));
    assert.ok(!r.f.facts.token.flags.some(function (x) { return x.id === "NEW_TOKEN"; }));
  }
});
test("Worker token age: not asked when the browser already reached a real age, or when no Worker is set", async function () {
  var seen = [];
  Holders.configure({ baseUrl: AGE_WORKER, fetch: ageFetch(ageAnswer(), seen) });
  try {
    var f = await solEngine().inspect(D.detect(USDC, U), opts(mintTable()));          // stub age: approximate, 1 hour old, no wall
    assert.ok(!f.facts.token.age.worker_age);
    assert.strictEqual(seen.filter(function (u) { return /token-age/.test(u); }).length, 0);
    assert.strictEqual(byId(Rules.evaluate(f), "SOL-T16").result, "flag");
  } finally { resetHolders(); }
  var none = await inspectWithAge(ageAnswer(), prunedStc());                          // sanity: the same fetch does answer when asked
  assert.strictEqual(none.seen.length, 1);
  var seen2 = [], info = prunedStc();
  Holders.configure({ baseUrl: "", fetch: ageFetch(ageAnswer(), seen2) });
  try {
    var tb = mintTable(), Eng = solEngine(info.stc); tb["getSignaturesForAddress:" + Eng.SIG_HISTORY_PROBE] = [{ signature: "old", blockTime: info.wall }];
    var g = await Eng.inspect(D.detect(USDC, U), opts(tb));
    assert.strictEqual(seen2.length, 0); assert.strictEqual(g.facts.token.age.history_truncated, true);
  } finally { resetHolders(); }
});
test("Worker token age: tokenAge() asks one fixed route with only the address, and reads a plain answer", async function () {
  var seen = [], init;
  Holders.configure({ baseUrl: AGE_WORKER + "/", fetch: async function (u, i) { seen.push(String(u)); init = i; return { ok: true, status: 200, json: async function () { return ageAnswer(); } }; } });
  try {
    var r = await Holders.tokenAge({ mint: USDC, now: NOWS * 1000 });
    assert.strictEqual(r.status, "ok"); assert.strictEqual(r.complete, true); assert.strictEqual(r.first_block_time, 1611000000); assert.strictEqual(r.first_slot, 100);
    assert.deepStrictEqual(seen, [AGE_WORKER + "/v1/sol/token-age?mint=" + USDC]);
    assert.strictEqual(init.method, "GET"); assert.strictEqual(init.credentials, "omit"); assert.strictEqual(init.referrerPolicy, "no-referrer");
    for (var bad of ["", "abc", "0x" + "a".repeat(40), USDC + "&x=1", "O" + USDC.slice(1), null, undefined, 5]) {
      var n = seen.length, x = await Holders.tokenAge({ mint: bad });
      assert.strictEqual(x.status, "not_available"); assert.strictEqual(seen.length, n);
    }
    var inc = await Holders.tokenAge({ mint: USDC });
    assert.strictEqual(inc.status, "ok");
  } finally { resetHolders(); }
  var off = await Holders.tokenAge({ mint: USDC });
  assert.strictEqual(off.status, "not_available");
  Holders.configure({ baseUrl: AGE_WORKER, fetch: async function () { return { ok: true, status: 200, json: async function () { return ageAnswer({ complete: false, reason: "page_cap", first_block_time: null, pages: 3 }); } }; } });
  try {
    var cap = await Holders.tokenAge({ mint: USDC });
    assert.strictEqual(cap.status, "not_available"); assert.strictEqual(cap.incomplete, true); assert.strictEqual(cap.pages, 3);
    assert.ok(!/RPC|HTTP|get[A-Z]/.test(cap.reason));
  } finally { resetHolders(); }
});

// ---------------------------------------------------------------- holder providers
test("holder providers: pluggable, keyless only, 'none' is never a pass", async function () {
  assert.throws(function () { Holders.register({ id: "paid", needsKey: true, topHolders: function () {} }); }, /key/);
  assert.deepStrictEqual(Holders.list().map(function (x) { return x.id; }), ["token-check-rpc", "alchemy-worker", "ankr-fallback", "none"]);
  Holders.use("none");
  try {
    var t = {}; t["getAccountInfo:" + USDC] = { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: {} } } } };
    var f = await solEngine().inspect(D.detect(USDC, U), opts(t));
    assert.strictEqual(byId(Rules.evaluate(f), "SOL-T14").result, "not_checked");
  } finally { Holders.setOrder(["token-check-rpc", "alchemy-worker", "ankr-fallback"]); }
});

// ---------------------------------------------------------------- Worker-backed holder provider
var WORKER = "https://check-api.example.test";
function refusedStc() { return Object.assign({}, STC_STUB, { checkToken: async function () { var r = JSON.parse(JSON.stringify(STUB_REPORT));
  r.concentration = { status: "error" }; r.not_checked.push({ check: "concentration", reason: "HTTP 403 from RPC" }); return r; } }); }
function mintTable() { var t = {}; t["getAccountInfo:" + USDC] = { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: {} } } } }; return t; }
function workerFetch(answer, seen) {
  return async function (url, init) {
    seen.push({ url: String(url), init: init });
    if (answer instanceof Error) throw answer;
    return { ok: true, status: 200, json: async function () { return answer; } };
  };
}
var WORKER_HOLDERS = { status: "ok", endpoint: "holders", mint: USDC, source: "Alchemy Solana RPC via SolWhale Labs Worker (getTokenLargestAccounts: the 20 largest token accounts)", accounts_seen: 20,
  owners_resolved: true, top1_pct: 4.2, top10_pct: 12.5, all_top1_pct: 20, all_top10_pct: 50, program_controlled_pct: 31, burned_pct: 1.5,
  holders: [{ owner: "Own1111111111111111111111111111111111111111", kind: "wallet", label: null, pct: 4.2 }], note: "Covers the 20 largest token accounts only.", cached: false };

test("alchemy-worker provider: used when the visitor's RPC refuses; reads only the fixed endpoint; stale 'not read' line dropped", async function () {
  var seen = []; Holders.configure({ baseUrl: WORKER + "/", fetch: workerFetch(WORKER_HOLDERS, seen) });
  try {
    var f = await solEngine(refusedStc()).inspect(D.detect(USDC, U), opts(mintTable()));
    assert.strictEqual(f.facts.holders.status, "ok");
    assert.strictEqual(f.facts.holders.provider, "alchemy-worker");
    assert.strictEqual(seen.length, 1);
    assert.strictEqual(seen[0].url, WORKER + "/v1/sol/holders?mint=" + USDC);
    assert.strictEqual(seen[0].init.method, "GET");
    assert.strictEqual(seen[0].init.credentials, "omit");
    assert.strictEqual(seen[0].init.referrerPolicy, "no-referrer");
    assert.ok(!f.not_checked.some(function (x) { return x.check === "concentration"; }));
    var ev = Rules.evaluate(f);
    assert.strictEqual(byId(ev, "SOL-T14").result, "pass");
    assert.strictEqual(byId(ev, "SOL-T15").result, "pass");
    assert.ok(/12\.5/.test(byId(ev, "SOL-T14").detail));
  } finally { resetHolders(); }
});
test("alchemy-worker provider: not used when the visitor's RPC already answered (no Worker allowance spent)", async function () {
  var seen = []; Holders.configure({ baseUrl: WORKER, fetch: workerFetch(WORKER_HOLDERS, seen) });
  try {
    var f = await solEngine().inspect(D.detect(USDC, U), opts(mintTable()));
    assert.strictEqual(f.facts.holders.provider, "token-check-rpc");
    assert.strictEqual(seen.length, 0);
  } finally { resetHolders(); }
});
test("alchemy-worker provider: unset, failing, not_checked or unreadable answers all end as Not checked, never a pass", async function () {
  async function run(base, answer) {
    var seen = []; Holders.configure({ baseUrl: base, fetch: workerFetch(answer, seen) });
    var f = await solEngine(refusedStc()).inspect(D.detect(USDC, U), opts(mintTable()));
    return { f: f, seen: seen, ev: Rules.evaluate(f) };
  }
  try {
    var r = await run("", WORKER_HOLDERS);                                   // placeholder not set
    assert.strictEqual(r.seen.length, 0);
    assert.strictEqual(byId(r.ev, "SOL-T14").result, "not_checked");
    assert.ok(r.f.not_checked.some(function (x) { return x.check === "concentration"; }));
    r = await run(WORKER, new Error("network down"));
    assert.strictEqual(byId(r.ev, "SOL-T14").result, "not_checked");
    assert.ok(/did not answer/.test(r.f.facts.holders.reason));
    r = await run(WORKER, { status: "not_checked", reason: "The data source is limiting requests right now. Try again in a minute." });
    assert.strictEqual(byId(r.ev, "SOL-T15").result, "not_checked");
    assert.ok(/limiting requests/.test(r.f.facts.holders.reason));
    assert.ok(/limiting requests/.test(r.f.not_checked.filter(function (x) { return x.check === "concentration"; })[0].reason));
    r = await run(WORKER, Object.assign({}, WORKER_HOLDERS, { top10_pct: 140 }));
    assert.strictEqual(byId(r.ev, "SOL-T14").result, "not_checked");
    r = await run(WORKER, Object.assign({}, WORKER_HOLDERS, { owners_resolved: false }));
    assert.strictEqual(byId(r.ev, "SOL-T14").result, "not_checked");
    r = await run(WORKER, null);
    assert.strictEqual(byId(r.ev, "SOL-T14").result, "not_checked");
  } finally { resetHolders(); }
});
test("holder providers: the Ankr fallback is documented but off until its own base is set", async function () {
  var seen = []; Holders.configure({ baseUrl: "", fetch: workerFetch(WORKER_HOLDERS, seen) });
  try {
    assert.deepStrictEqual(Holders.list().filter(function (x) { return x.on; }).map(function (x) { return x.id; }), ["token-check-rpc", "none"]);
    var f = await solEngine(refusedStc()).inspect(D.detect(USDC, U), opts(mintTable()));
    assert.strictEqual(f.facts.holders.status, "not_available");
    assert.strictEqual(seen.length, 0);
    Holders.configure({ fallbackBaseUrl: "https://fallback.example.test" });
    f = await solEngine(refusedStc()).inspect(D.detect(USDC, U), opts(mintTable()));
    assert.strictEqual(f.facts.holders.provider, "ankr-fallback");
    assert.strictEqual(seen[0].url.indexOf("https://fallback.example.test/v1/sol/holders?mint="), 0);
  } finally { resetHolders(); }
  assert.ok(!/ALCHEMY_KEY|apikey|api_key|\/v2\/[A-Za-z0-9]/i.test(fs.readFileSync(path.join(ROOT, "assets/check/holders.js"), "utf8")), "no key or key-style URL in the provider file");
});

var WORKER_WALLET = { status: "ok", endpoint: "wallet-tokens", owner: WAL, source: "Alchemy Solana RPC via SolWhale Labs Worker (getTokenAccountsByOwner, both token programs)",
  token_accounts: 8, token_2022_accounts: 2, with_balance: 6, empty_accounts: 2, nft_like: 1, frozen_accounts: 1, delegated_accounts: 1,
  delegates: [{ mint: USDC, delegate: "Dele111111111111111111111111111111111111111" }], empty_rent_sol: 0.0041, note: "Counts only.", cached: false };
function walletTable() {
  var t = {};
  t["getAccountInfo:" + WAL] = { value: { executable: false, owner: "11111111111111111111111111111111", lamports: 2500000000, data: ["", "base64"] } };
  t.getSignaturesForAddress = Array.from({ length: 30 }, function (_, i) { return { signature: "s" + i, blockTime: NOWS - 86400 * (i + 10), err: null }; });
  return t;
}
test("Solana wallet: token accounts from the Worker feed the token-account rules; no answer means Not checked", async function () {
  var seen = []; Holders.configure({ baseUrl: WORKER, fetch: workerFetch(WORKER_WALLET, seen) });
  try {
    var f = await solEngine().inspect(D.detect(WAL, U), opts(walletTable()));
    assert.strictEqual(f.facts.wallet_tokens.status, "ok");
    assert.strictEqual(seen[0].url, WORKER + "/v1/sol/wallet-tokens?owner=" + WAL);
    assert.ok(!f.not_checked.some(function (x) { return x.check === "token holdings"; }));
    var ev = Rules.evaluate(f);
    assert.strictEqual(byId(ev, "SOL-W04").result, "info");
    assert.ok(/8 token accounts: 6 with a balance, 2 empty \(about 0\.0041 SOL/.test(byId(ev, "SOL-W04").detail));
    assert.strictEqual(byId(ev, "SOL-W05").result, "flag");
    assert.strictEqual(byId(ev, "SOL-W06").result, "flag");
    assert.strictEqual(ev.total, 15);
    var clean = Object.assign({}, WORKER_WALLET, { delegated_accounts: 0, delegates: [], frozen_accounts: 0 });
    Holders.configure({ fetch: workerFetch(clean, []) });
    ev = Rules.evaluate(await solEngine().inspect(D.detect(WAL, U), opts(walletTable())));
    assert.strictEqual(byId(ev, "SOL-W05").result, "pass");
    assert.strictEqual(byId(ev, "SOL-W06").result, "pass");
    Holders.configure({ fetch: workerFetch(Object.assign({}, WORKER_WALLET, { token_accounts: "8" }), []) });
    f = await solEngine().inspect(D.detect(WAL, U), opts(walletTable()));
    ev = Rules.evaluate(f);
    assert.strictEqual(byId(ev, "SOL-W05").result, "not_checked");
    assert.ok(f.not_checked.some(function (x) { return x.check === "token holdings"; }));
    Holders.configure({ baseUrl: "" });
    f = await solEngine().inspect(D.detect(WAL, U), opts(walletTable()));
    assert.strictEqual(byId(Rules.evaluate(f), "SOL-W04").result, "not_checked");
  } finally { resetHolders(); }
});

test("with the Worker base set and the Worker unreachable, holder and wallet-token rules stay not checked", async function () {
  var seen = [];
  Holders.configure({
    baseUrl: "https://check-api.solwhalelabs.com",
    fetch: async function (url) { seen.push(String(url)); throw new Error("getaddrinfo ENOTFOUND check-api.solwhalelabs.com"); }
  });
  try {
    var f = await solEngine(refusedStc()).inspect(D.detect(USDC, U), opts(mintTable()));
    var ev = Rules.evaluate(f);
    assert.strictEqual(byId(ev, "SOL-T14").result, "not_checked");
    assert.strictEqual(byId(ev, "SOL-T15").result, "not_checked");
    assert.ok(/did not answer/.test(f.facts.holders.reason));
    assert.ok(f.not_checked.some(function (x) { return x.check === "concentration"; }));
    assert.strictEqual(seen[0], "https://check-api.solwhalelabs.com/v1/sol/holders?mint=" + USDC);
    f = await solEngine().inspect(D.detect(WAL, U), opts(walletTable()));
    ev = Rules.evaluate(f);
    assert.strictEqual(byId(ev, "SOL-W04").result, "not_checked");
    assert.strictEqual(byId(ev, "SOL-W05").result, "not_checked");
    assert.ok(f.not_checked.some(function (x) { return x.check === "token holdings"; }));
    assert.ok(/did not answer/.test(f.facts.wallet_tokens.reason));
    assert.ok(seen.some(function (u) { return u === "https://check-api.solwhalelabs.com/v1/sol/wallet-tokens?owner=" + WAL; }));
  } finally { resetHolders(); }
});

// ---------------------------------------------------------------- Base
var BUSDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
test("Base wallet: EIP-7702 delegation is flagged; plain account is not", async function () {
  var t = { eth_getCode: "0xef0100" + "11".repeat(20), eth_getBalance: "0xde0b6b3a7640000", eth_getTransactionCount: "0x3" };
  var f = await Evm.inspect(D.detect("0x" + "22".repeat(20), U), opts(t));
  assert.strictEqual(f.kind, "wallet"); assert.strictEqual(f.facts.delegated_to, "0x" + "11".repeat(20));
  assert.strictEqual(byId(Rules.evaluate(f), "BASE-W01").result, "flag");
  t.eth_getCode = "0x";
  var f2 = await Evm.inspect(D.detect("0x" + "22".repeat(20), U), opts(t));
  assert.strictEqual(Rules.evaluate(f2).total, 0);
});
test("Base contract: owner, zos proxy slot, selectors in the implementation", async function () {
  var impl = "0x" + "ab".repeat(20);
  var code = "0x6080" + "40c10f19" + "f9f92be4" + "00";
  var t = { eth_chainId: "0x2105", eth_blockNumber: "0x10", eth_getLogs: { __error: { code: -32000, message: "refused" } } };
  t["eth_getCode:" + BUSDC] = "0x60806040" + "5c975abb";
  t["eth_getCode:" + impl] = code;
  t.eth_getBalance = "0x0";
  t.eth_call = "0x" + "0".repeat(24) + "3abd6f64a422225e61e435bae41db12096106df7";
  t.eth_getStorageAt = "0x" + "0".repeat(64);
  var realFetch = fakeFetch(t);
  var o = opts(t);
  o.fetch = async function (url, init) {
    var b = JSON.parse(init.body);
    if (b.method === "eth_getStorageAt" && b.params[1] === Evm.ZOS_IMPL) return realFetch(url, { body: JSON.stringify({ id: b.id, method: "x", params: [] }) }).then(function () {
      var body = { jsonrpc: "2.0", id: b.id, result: "0x" + "0".repeat(24) + impl.slice(2) };
      return { ok: true, status: 200, json: async function () { return body; }, text: async function () { return JSON.stringify(body); } }; });
    if (b.method === "eth_call" && b.params[0].data === "0x5c975abb") { var body = { jsonrpc: "2.0", id: b.id, result: "0x" + "0".repeat(64) };
      return { ok: true, status: 200, json: async function () { return body; }, text: async function () { return JSON.stringify(body); } }; }
    return realFetch(url, init);
  };
  var f = await Evm.inspect(D.detect(BUSDC, U), o);
  assert.strictEqual(f.kind, "contract");
  var ev = Rules.evaluate(f);
  assert.strictEqual(byId(ev, "BASE-C01").result, "flag");
  assert.strictEqual(byId(ev, "BASE-C02").result, "flag");
  assert.strictEqual(byId(ev, "BASE-C03").result, "pass");
  assert.strictEqual(byId(ev, "BASE-C04").result, "flag");
  assert.strictEqual(byId(ev, "BASE-C05").result, "flag");
  assert.ok(f.not_checked.some(function (x) { return /eth_getLogs/.test(x.check); }));
  assert.ok(!f.not_checked.some(function (x) { return x.check === "multiplier_wad"; }));
});
test("Base transaction: unlimited approve call, collection approval event, permit, 7702 list", async function () {
  var tok = "0x" + "cd".repeat(20), sp = "0x000000000022d473030f116ddee9f6b43ac78ba3";
  var tx = { from: "0x" + "11".repeat(20), to: tok, value: "0x0", nonce: "0x1", blockNumber: "0x5", type: "0x4", authorizationList: [{}],
    input: "0x095ea7b3" + "0".repeat(24) + sp.slice(2) + "f".repeat(64) };
  var rc = { status: "0x1", gasUsed: "0x5208", logs: [
    { address: tok, topics: [Evm.TOPIC.Approval, "0x" + "0".repeat(24) + "11".repeat(20), "0x" + "0".repeat(24) + sp.slice(2)], data: "0x" + "f".repeat(64) },
    { address: "0x" + "ee".repeat(20), topics: [Evm.TOPIC.ApprovalForAll, "0x" + "0".repeat(24) + "11".repeat(20), "0x" + "0".repeat(24) + "99".repeat(20)], data: "0x" + "0".repeat(63) + "1" }] };
  var t = { eth_getTransactionByHash: tx, eth_getTransactionReceipt: rc };
  var f = await Evm.inspect(D.detect("0x" + "ab".repeat(32), U), opts(t));
  var ev = Rules.evaluate(f);
  var r = {}; ev.checks.forEach(function (c) { r[c.id] = c.result; });
  assert.deepStrictEqual([r["BASE-X01"], r["BASE-X02"], r["BASE-X03"], r["BASE-X04"], r["BASE-X05"], r["BASE-X06"]], ["info", "flag", "pass", "flag", "pass", "flag"]);
  assert.strictEqual(f.facts.approvals.length, 1, "the event for the same approve call is not counted twice");
  assert.strictEqual(ev.total, 65);
  var t2 = { eth_getTransactionByHash: null };
  var f2 = await Evm.inspect(D.detect("0x" + "ab".repeat(32), U), opts(t2));
  assert.strictEqual(f2.facts.found, false);
  assert.strictEqual(Rules.evaluate(f2).total, 0);
});


// ---------------------------------------------------------------- Ethereum and Robinhood Chain (same EVM engine, own rule ids)
var WB = "https://check-api.example.test";
var ETH_USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", RH_USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
/** One fetch for all three chains: tables[chain] answers like fakeFetch; the URL says which chain was asked. */
function chainFetch(tables, seen) {
  var per = {}; Object.keys(tables).forEach(function (k) { per[k] = fakeFetch(tables[k]); });
  return async function (url, init) {
    var u = String(url), k = u.indexOf("chain=ethereum") >= 0 ? "ethereum" : u.indexOf("chain=robinhood") >= 0 ? "robinhood" : u.indexOf("mainnet.base.org") >= 0 ? "base" : null;
    if (seen) seen.push({ url: u, chain: k, method: JSON.parse(init.body).method, body: init.body });
    if (!k || !per[k]) return { ok: false, status: 503, text: async function () { return "{}"; }, json: async function () { return { status: "not_checked", reason: "This lookup is not switched on yet." }; } };
    return per[k](url, init);
  };
}
var NONE = "0x", CODE = "0x60806040" + "40c10f19";
test("chains: ids and explorers match wallet-detect for Base and Robinhood Chain, Ethereum is chain id 1, ids are 1 / 8453 / 4663", function () {
  assert.deepStrictEqual(Object.keys(Evm.CHAINS).sort(), ["base", "ethereum", "robinhood"]);
  assert.deepStrictEqual([Evm.CHAINS.ethereum.id, Evm.CHAINS.base.id, Evm.CHAINS.robinhood.id], [1, 8453, 4663]);
  assert.strictEqual(Evm.CHAINS.base.id, W.CHAINS.base.id); assert.strictEqual(Evm.CHAINS.robinhood.id, W.CHAINS.robinhood.id);
  assert.strictEqual(Evm.CHAINS.robinhood.explorer, W.CHAINS.robinhood.explorer);
  assert.deepStrictEqual([Evm.CHAINS.ethereum.prefix, Evm.CHAINS.base.prefix, Evm.CHAINS.robinhood.prefix], ["ETH", "BASE", "RH"]);
  assert.deepStrictEqual([Evm.CHAINS.ethereum.via, Evm.CHAINS.base.via, Evm.CHAINS.robinhood.via], ["worker", "browser", "worker"]);
  assert.deepStrictEqual(Evm.ORDER, ["ethereum", "base", "robinhood"]);
});
test("Ethereum and Robinhood contracts: read through the Worker URL with the chain name, same flags as Base, rule ids per chain", async function () {
  for (var c of [["ethereum", "ETH", "Ethereum", 1, "0x1"], ["robinhood", "RH", "Robinhood Chain", 4663, "0x1237"]]) {
    var impl = "0x" + "ab".repeat(20), seen = [];
    var t = { eth_chainId: c[4], eth_blockNumber: "0x10", eth_getLogs: { __error: { code: -32000, message: "refused" } }, eth_getBalance: "0x0",
      eth_call: "0x" + "0".repeat(24) + "3abd6f64a422225e61e435bae41db12096106df7", eth_getStorageAt: "0x" + "0".repeat(64) };
    t["eth_getCode:" + ETH_USDC] = CODE; t["eth_getCode:" + impl] = CODE;
    var f = await Evm.inspect(D.detect(ETH_USDC, U), { chain: c[0], workerBase: WB, fetch: chainFetch((function () { var o = {}; o[c[0]] = t; return o; })(), seen), now: NOW });
    assert.strictEqual(f.kind, "contract"); assert.strictEqual(f.chain, c[0]); assert.strictEqual(f.chain_name, c[2]); assert.strictEqual(f.chain_id, c[3]);
    assert.strictEqual(f.rpc_host, "check-api.example.test");
    assert.ok(seen.length > 3 && seen.every(function (x) { return x.url === WB + "/v1/evm/rpc?chain=" + c[0]; }), "every read goes to the Worker URL for " + c[0]);
    var ev = Rules.evaluate(f);
    assert.ok(ev.checks.length === 6 && ev.checks.every(function (x) { return x.id.indexOf(c[1] + "-C") === 0; }), "rule ids carry the " + c[1] + " prefix");
    assert.strictEqual(byId(ev, c[1] + "-C01").result, "flag");        // owner() answered non-zero
    assert.strictEqual(byId(ev, c[1] + "-C04").result, "flag");        // mint selector in the code
    var s = Ex.summarize(f, ev);
    assert.ok(s[0].indexOf("This is a contract on " + c[2]) === 0, s[0]);
    assert.ok(!seen.some(function (x) { return /alchemy|key/i.test(x.url + x.body); }), "no provider host or key in anything the page sends");
    assert.ok(f.not_checked.some(function (x) { return x.reason.indexOf(c[2]) >= 0; }), "not-checked reasons name " + c[2]);
  }
});
test("Ethereum and Robinhood transactions and wallets use their own ids and say which chain", async function () {
  var tok = "0x" + "cd".repeat(20), sp = "0x000000000022d473030f116ddee9f6b43ac78ba3";
  var tx = { from: "0x" + "11".repeat(20), to: tok, value: "0x0", nonce: "0x1", blockNumber: "0x5", type: "0x2", input: "0x095ea7b3" + "0".repeat(24) + sp.slice(2) + "f".repeat(64) };
  for (var c of [["ethereum", "ETH", "Ethereum"], ["robinhood", "RH", "Robinhood Chain"]]) {
    var tabs = {}; tabs[c[0]] = { eth_getTransactionByHash: tx, eth_getTransactionReceipt: { status: "0x1", gasUsed: "0x5208", logs: [] } };
    var f = await Evm.inspect(D.detect("0x" + "ab".repeat(32), U), { chain: c[0], workerBase: WB, fetch: chainFetch(tabs), now: NOW });
    var ev = Rules.evaluate(f);
    assert.strictEqual(byId(ev, c[1] + "-X02").result, "flag"); assert.strictEqual(byId(ev, c[1] + "-X01").result, "info");
    assert.ok(ev.checks.every(function (x) { return x.id.indexOf(c[1] + "-X") === 0; }));
    assert.ok(Ex.what(f).indexOf("This is a " + c[2] + " transaction from ") === 0);
    var none = {}; none[c[0]] = { eth_getTransactionByHash: null };
    var f2 = await Evm.inspect(D.detect("0x" + "ab".repeat(32), U), { chain: c[0], workerBase: WB, fetch: chainFetch(none), now: NOW });
    var ev2 = Rules.evaluate(f2);
    assert.strictEqual(byId(ev2, c[1] + "-X01").detail, "Transaction not found on " + c[2] + ".");
    assert.strictEqual(Ex.what(f2), "No transaction with this hash was found on " + c[2] + ".");
    assert.ok(f2.not_checked.some(function (x) { return x.check === "other EVM chains" && x.reason.indexOf("Only " + c[2]) === 0; }));
    var w = {}; w[c[0]] = { eth_getCode: "0xef0100" + "11".repeat(20), eth_getBalance: "0x0", eth_getTransactionCount: "0x3" };
    var f3 = await Evm.inspect(D.detect("0x" + "22".repeat(20), U), { chain: c[0], workerBase: WB, fetch: chainFetch(w), now: NOW });
    assert.strictEqual(byId(Rules.evaluate(f3), c[1] + "-W01").result, "flag");
    assert.ok(Ex.what(f3).indexOf("This is an account on " + c[2] + " with no contract code") === 0);
  }
});
test("a Worker chain with no Worker base fails with a plain sentence and sends nothing", async function () {
  var seen = [];
  await assert.rejects(Evm.inspect(D.detect(ETH_USDC, U), { chain: "ethereum", workerBase: "", fetch: chainFetch({}, seen) }), /lookup service for Ethereum is not set up/);
  await assert.rejects(Evm.inspect(D.detect(ETH_USDC, U), { chain: "solana", workerBase: WB, fetch: chainFetch({}, seen) }), /Unknown chain/);
  assert.strictEqual(seen.length, 0);
});
test("chain detection: probe asks every chain, reports contract / active / empty / unread, and pick follows the order", async function () {
  var A = "0x" + "77".repeat(20), seen = [];
  var tabs = function (e, b, r) { return { ethereum: e, base: b, robinhood: r }; };
  var run = async function (tb) { seen.length = 0; return Evm.probe(D.detect(A, U), { workerBase: WB, fetch: chainFetch(tb, seen) }); };
  var st = function (pr) { return pr.chains.map(function (r) { return r.chain + ":" + r.status; }).join(","); };
  // contract on Base only -> Base, even though Ethereum is first in the order
  var pr = await run(tabs({ eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: CODE }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }));
  assert.strictEqual(st(pr), "ethereum:empty,base:contract,robinhood:empty"); assert.strictEqual(Evm.pick(pr), "base");
  // contract on two chains -> the first in the order (Ethereum); a chosen chain wins
  pr = await run(tabs({ eth_getCode: CODE }, { eth_getCode: CODE }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }));
  assert.strictEqual(st(pr), "ethereum:contract,base:contract,robinhood:empty"); assert.strictEqual(Evm.pick(pr), "ethereum");
  assert.strictEqual(Evm.pick(pr, "base"), "base"); assert.strictEqual(Evm.pick(pr, "robinhood"), "robinhood"); assert.strictEqual(Evm.pick(pr, "solana"), "ethereum");
  // a plain wallet with sent transactions on Robinhood Chain only
  pr = await run(tabs({ eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: NONE, eth_getTransactionCount: "0x4" }));
  assert.strictEqual(st(pr), "ethereum:empty,base:empty,robinhood:active"); assert.strictEqual(Evm.pick(pr), "robinhood"); assert.strictEqual(pr.chains[2].nonce, 4);
  // nothing anywhere -> Ethereum (first in the order)
  pr = await run(tabs({ eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }));
  assert.strictEqual(Evm.pick(pr), "ethereum");
  // an EIP-7702 delegation is not a contract
  pr = await run(tabs({ eth_getCode: "0xef0100" + "11".repeat(20), eth_getTransactionCount: "0x2" }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }));
  assert.strictEqual(pr.chains[0].status, "active");
  // the Worker is off: Ethereum and Robinhood Chain are "unread" with the Worker's sentence, never "empty"; Base still answers
  pr = await run({ base: { eth_getCode: CODE } });
  assert.strictEqual(st(pr), "ethereum:unread,base:contract,robinhood:unread");
  assert.strictEqual(pr.chains[0].reason, "This lookup is not switched on yet."); assert.strictEqual(Evm.pick(pr), "base");
  pr = await run({});
  assert.ok(pr.chains.every(function (r) { return r.status === "unread"; })); assert.strictEqual(Evm.pick(pr), "base");
  // no Worker base: the two Worker chains are unread, Base is read from the browser
  seen.length = 0;
  pr = await Evm.probe(D.detect(A, U), { workerBase: "", fetch: chainFetch({ base: { eth_getCode: NONE, eth_getTransactionCount: "0x0" } }, seen) });
  assert.strictEqual(st(pr), "ethereum:unread,base:empty,robinhood:unread"); assert.ok(/not set up/.test(pr.chains[0].reason));
  assert.ok(seen.every(function (x) { return x.chain === "base"; }));
  // probes send only read methods, to the right URL per chain, and never anything else
  await run(tabs({ eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }, { eth_getCode: NONE, eth_getTransactionCount: "0x0" }));
  assert.deepStrictEqual(seen.map(function (x) { return x.chain + ":" + x.method; }).sort(), ["base:eth_getCode", "base:eth_getTransactionCount", "ethereum:eth_getCode", "ethereum:eth_getTransactionCount", "robinhood:eth_getCode", "robinhood:eth_getTransactionCount"]);
});
test("chain detection for a transaction hash: found on the chain that has it", async function () {
  var H = "0x" + "ab".repeat(32), d = D.detect(H, U);
  var pr = await Evm.probe(d, { workerBase: WB, fetch: chainFetch({ ethereum: { eth_getTransactionByHash: null }, base: { eth_getTransactionByHash: null }, robinhood: { eth_getTransactionByHash: { hash: H } } }) });
  assert.strictEqual(pr.chains.map(function (r) { return r.chain + ":" + r.status; }).join(","), "ethereum:not_found,base:not_found,robinhood:found");
  assert.strictEqual(Evm.pick(pr), "robinhood");
  pr = await Evm.probe(d, { workerBase: WB, fetch: chainFetch({ ethereum: { eth_getTransactionByHash: null }, base: { eth_getTransactionByHash: null }, robinhood: { eth_getTransactionByHash: null } }) });
  assert.strictEqual(Evm.pick(pr), "ethereum");
});
test("log window per chain: Ethereum and Robinhood Chain cap at 10 blocks; Base keeps 500; a too-large or data-source error cuts the window and the result says so; a persistent failure leaves no sample", async function () {
  var span = function (p) { return parseInt(p.toBlock, 16) - parseInt(p.fromBlock, 16) + 1; };
  var mk = function (chain, tooLargeFirst, reason) {
    var spans = [], calls = 0;
    var why = reason || "The answer was too large to pass on.";
    var f = async function (url, init) {
      var b = JSON.parse(init.body), m = b.method, p = b.params || [], r = null;
      var ok = function (x) { return { ok: true, status: 200, json: async function () { return { jsonrpc: "2.0", id: b.id, result: x }; } }; };
      if (m === "eth_getLogs") {
        spans.push(span(p[0])); calls++;
        if (calls <= tooLargeFirst) return { ok: false, status: 503, json: async function () { return { status: "not_checked", reason: why }; } };
        return ok([]);
      }
      if (m === "eth_blockNumber") return ok("0x186a0");                       // 100000
      if (m === "eth_getCode") return ok(CODE);
      if (m === "eth_chainId") return ok("0x1");
      if (m === "eth_getBalance") return ok("0x0");
      if (m === "eth_getStorageAt") return ok("0x" + "0".repeat(64));
      return ok("0x" + "0".repeat(64));
    };
    return { f: f, spans: spans };
  };
  var run = async function (chain, n, reason) { var x = mk(chain, n, reason); var f = await Evm.inspect(D.detect(ETH_USDC, U), { chain: chain, workerBase: WB, fetch: x.f, now: NOW }); return { f: f, spans: x.spans }; };
  assert.deepStrictEqual([Evm.CHAINS.ethereum.logWindow, Evm.CHAINS.base.logWindow, Evm.CHAINS.robinhood.logWindow], [10, 500, 10]);
  assert.ok(Evm.CHAINS.ethereum.logWindow <= 10 && Evm.CHAINS.robinhood.logWindow <= 10, "Alchemy windows stay at or under 10 blocks");
  assert.strictEqual(Evm.CHAINS.base.logWindow, 500);
  var a = await run("ethereum", 0);
  assert.deepStrictEqual(a.spans, [10]); assert.strictEqual(a.f.facts.contract.transfer_log_sample.window_blocks_used, 10);
  assert.ok(!a.f.not_checked.some(function (x) { return /window/.test(x.check); }));
  assert.deepStrictEqual((await run("base", 0)).spans, [500]); assert.deepStrictEqual((await run("robinhood", 0)).spans, [10]);
  // Too large once: the second try reads a quarter and the sample reports the blocks really read.
  var b = await run("ethereum", 1);
  assert.deepStrictEqual(b.spans, [10, 2]);
  var ts = b.f.facts.contract.transfer_log_sample;
  assert.strictEqual(ts.window_blocks_used, 2); assert.strictEqual(ts.window_blocks_requested, 10); assert.strictEqual(ts.shortened, true);
  assert.strictEqual(ts.to_block, 100000); assert.strictEqual(ts.from_block, 100000 - 2 + 1);
  assert.ok(b.f.not_checked.some(function (x) { return x.check === "transfer log sample (window)" && /only the latest 2 blocks/.test(x.reason) && /not a complete holder set/.test(x.reason); }));
  // The same shrink for the data-source error Alchemy returns on a window over 10 blocks.
  var d = await run("ethereum", 1, "The data source returned an error.");
  assert.deepStrictEqual(d.spans, [10, 2]);
  assert.strictEqual(d.f.facts.contract.transfer_log_sample.window_blocks_used, 2);
  assert.strictEqual(d.f.facts.contract.transfer_log_sample.shortened, true);
  // Too large every time: three cuts at most, then the plain "could not be read" line, never a pretend sample.
  var c = await run("ethereum", 99);
  assert.deepStrictEqual(c.spans, [10, 2]);
  assert.strictEqual(c.f.facts.contract.transfer_log_sample == null, true);
  assert.ok(c.f.not_checked.some(function (x) { return /eth_getLogs/.test(x.check) && /too large/.test(x.reason); }));
  var e = await run("ethereum", 99, "The data source returned an error.");
  assert.deepStrictEqual(e.spans, [10, 2]);
  assert.strictEqual(e.f.facts.contract.transfer_log_sample == null, true);
  assert.ok(e.f.not_checked.some(function (x) { return /eth_getLogs/.test(x.check) && /data source returned an error/.test(x.reason); }));
  assert.ok(!e.f.not_checked.some(function (x) { return /window/.test(x.check); }), "no shortened-window line when no sample was taken");
  // Any other error is not retried.
  var calls = 0, f2 = async function (url, init) { var bb = JSON.parse(init.body); if (bb.method === "eth_getLogs") { calls++; return { ok: false, status: 503, json: async function () { return { status: "not_checked", reason: "The data source refused the request." }; } }; }
    return { ok: true, status: 200, json: async function () { return { jsonrpc: "2.0", id: bb.id, result: bb.method === "eth_blockNumber" ? "0x186a0" : bb.method === "eth_getCode" ? CODE : "0x" + "0".repeat(64) }; } }; };
  await Evm.inspect(D.detect(ETH_USDC, U), { chain: "ethereum", workerBase: WB, fetch: f2, now: NOW });
  assert.strictEqual(calls, 1);
});

test("chain switching: the same address read on each chain gives that chain's facts and ids, and the explorers and labels match", async function () {
  var seen = [];
  var tabs = { ethereum: { eth_chainId: "0x1", eth_getCode: CODE, eth_blockNumber: "0x10", eth_getLogs: [], eth_getBalance: "0x0", eth_call: "0x", eth_getStorageAt: "0x" + "0".repeat(64) },
               robinhood: { eth_chainId: "0x1237", eth_getCode: CODE, eth_blockNumber: "0x10", eth_getLogs: [], eth_getBalance: "0x0", eth_call: "0x", eth_getStorageAt: "0x" + "0".repeat(64) } };
  var a = await Evm.inspect(D.detect(ETH_USDC, U), { chain: "ethereum", workerBase: WB, fetch: chainFetch(tabs, seen), now: NOW });
  var b = await Evm.inspect(D.detect(ETH_USDC, U), { chain: "robinhood", workerBase: WB, fetch: chainFetch(tabs, seen), now: NOW });
  assert.deepStrictEqual([a.chain, b.chain], ["ethereum", "robinhood"]);
  assert.strictEqual(a.label.name, "USDC on Ethereum (Circle)"); assert.strictEqual(b.label, null);
  assert.ok(!a.not_checked.some(function (x) { return x.check === "chain id"; }));
  assert.ok(Rules.evaluate(a).checks.every(function (x) { return x.id.indexOf("ETH-") === 0; })); assert.ok(Rules.evaluate(b).checks.every(function (x) { return x.id.indexOf("RH-") === 0; }));
  assert.strictEqual(L.get("robinhood", RH_USDG).name, "USDG on Robinhood Chain"); assert.strictEqual(L.get("ethereum", RH_USDG), null);
  assert.strictEqual(L.get("base", ETH_USDC), null); assert.strictEqual(L.get("ethereum", ETH_USDC.toUpperCase().replace("0X", "0x")).name, "USDC on Ethereum (Circle)");
  assert.strictEqual(Evm.CHAINS.ethereum.explorer, "https://etherscan.io"); assert.strictEqual(Evm.CHAINS.base.explorer, "https://basescan.org"); assert.strictEqual(Evm.CHAINS.robinhood.explorer, "https://robinhoodchain.blockscout.com");
});
test("every EVM rule exists once per chain with the same weights and the same sentences", function () {
  var base = Rules.RULES.filter(function (r) { return r.chain === "base"; });
  assert.strictEqual(base.length, 14);
  ["ethereum:ETH", "robinhood:RH"].forEach(function (cp) {
    var chain = cp.split(":")[0], px = cp.split(":")[1];
    var mine = Rules.RULES.filter(function (r) { return r.chain === chain; });
    assert.strictEqual(mine.length, base.length);
    base.forEach(function (b, i) {
      var r = mine[i];
      assert.strictEqual(r.id, px + "-" + b.id.slice(5)); assert.strictEqual(r.points, b.points); assert.strictEqual(r.name, b.name); assert.deepStrictEqual(r.kinds, b.kinds);
      ["flag", "pass", "not_checked"].forEach(function (res) {
        var mk = function (id) { return Ex.sentence({ id: id, name: b.name, result: res, detail: "d", points: res === "flag" ? b.points : 0, weight: b.points, when: b.when, source: b.source }); };
        assert.strictEqual(mk(r.id), mk(b.id), r.id + " " + res);
      });
    });
  });
});
test("method page and page wiring: rows for every chain, try-chips use the official contracts, the page and engine hold no key", function () {
  var html = fs.readFileSync(path.join(ROOT, "check/method/index.html"), "utf8");
  ["ETH-C01", "ETH-X06", "RH-C01", "RH-W02", "BASE-C01"].forEach(function (id) { assert.ok(html.indexOf('<tr id="' + id + '">') > 0, id); });
  assert.ok(/<tr id="RH-C01"><td data-label="Rule">RH-C01<\/td><td data-label="Applies to">Robinhood Chain contract<\/td>/.test(html));
  assert.ok(/<tr id="ETH-X02"><td data-label="Rule">ETH-X02<\/td><td data-label="Applies to">Ethereum transaction<\/td>/.test(html));
  var page = fs.readFileSync(path.join(ROOT, "check/index.html"), "utf8");
  // Circle: https://developers.circle.com/stablecoins/usdc-contract-addresses (Ethereum). Robinhood: https://docs.robinhood.com/chain/contracts/ (USDG).
  assert.ok(page.indexOf('data-ck-try="0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48" data-ck-chain="ethereum">USDC on Ethereum<') > 0);
  assert.ok(page.indexOf('data-ck-try="0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" data-ck-chain="base">USDC on Base<') > 0);
  assert.ok(page.indexOf('data-ck-try="0x5fc5360d0400a0fd4f2af552add042d716f1d168" data-ck-chain="robinhood">USDG on Robinhood Chain<') > 0);
  assert.ok(/<p class="rf-lead">A wallet, token, program or transaction\. Solana, Base, Ethereum and Robinhood Chain\.<\/p>/.test(page));
  var terms = fs.readFileSync(path.join(ROOT, "terms/index.html"), "utf8"), priv = fs.readFileSync(path.join(ROOT, "privacy/index.html"), "utf8");
  assert.ok(terms.indexOf("reads one Solana, Base, Ethereum or Robinhood Chain address, signature or transaction hash from third-party RPC nodes") > 0);
  assert.ok(/Reads on Ethereum and Robinhood Chain go through the same service[^<]*own share of the monthly allowance[^<]*limit on calls per connection/.test(terms));
  assert.ok(priv.indexOf("; an 0x address or transaction hash") > 0 && priv.indexOf("; An 0x") < 0);
  assert.ok(/Solana, Base, Ethereum or Robinhood Chain/.test(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8")) && fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8").indexOf("Solana or Base") < 0);
  var home = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.ok(/<p class="rf-lead">A wallet, token, program or transaction\. Solana, Base, Ethereum and Robinhood Chain\.<\/p>/.test(home));
  assert.ok(home.indexOf("/check/?q=0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48&amp;chain=ethereum") > 0);
  var mpage = fs.readFileSync(path.join(ROOT, "check/method/index.html"), "utf8");
  assert.ok(mpage.indexOf("/assets/check/check.css?v=c11") > 0, "the method page loads the same check.css version as the check page");
  var app = fs.readFileSync(path.join(ROOT, "check/app.js"), "utf8");
  assert.ok(app.indexOf("Evm.probe(d, {})") > 0 && app.indexOf("renderPicker") > 0 && app.indexOf('get("chain")') > 0 && app.indexOf("data-ck-chain") > 0);
  assert.ok(app.indexOf('setAttribute("aria-pressed"') > 0);
  // Every changed /check/ script is loaded with a newer ?v= than main had (the service worker serves them cache-first under ?v=).
  var v = function (name) { return +new RegExp("/assets/check/" + name + "\\.js\\?v=c(\\d+)").exec(page)[1]; };
  assert.ok(v("rules") >= 13 && v("sol-engine") >= 12 && v("evm-engine") >= 4 && v("labels") >= 2 && v("detect") >= 2 && v("holders") >= 3 && v("explain") >= 6);
  assert.ok(/check\/app\.js\?v=c([5-9]|\d\d)/.test(page) && /check\.css\?v=c([6-9]|\d\d)/.test(page));
  ["assets/check/evm-engine.js", "assets/check/holders.js", "assets/check/detect.js", "assets/check/labels.js", "check/app.js", "check/index.html", "index.html"].forEach(function (f) {
    var t = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/alchemy\.com|\/v2\/[A-Za-z0-9_-]{16,}|ALCHEMY_KEY|api[_-]?key\s*[:=]/i.test(t), f + " names a provider URL or key");
  });
  assert.ok(!/wallet_switchEthereumChain|wallet_addEthereumChain|eth_requestAccounts|personal_sign/.test(fs.readFileSync(path.join(ROOT, "assets/check/evm-engine.js"), "utf8")));
});

// ---------------------------------------------------------------- rule table and method page
test("rule table: unique ids, fixed fields, bands, cap", function () {
  var ids = {};
  Rules.RULES.forEach(function (r) {
    assert.ok(/^(SOL|BASE|ETH|RH)-[A-Z]\d\d$/.test(r.id), r.id); assert.ok(!ids[r.id], r.id); ids[r.id] = 1;
    assert.ok(Number.isInteger(r.points) && r.points >= 0 && r.points <= 30, r.id);
    assert.ok(r.name && r.when && r.source && typeof r.test === "function", r.id);
  });
  assert.strictEqual(Rules.band(0).key, "none"); assert.strictEqual(Rules.band(24).key, "low");
  assert.strictEqual(Rules.band(25).key, "medium"); assert.strictEqual(Rules.band(50).key, "high"); assert.strictEqual(Rules.band(100).key, "high");
});
test("rule that throws becomes not checked, never a pass", function () {
  var f = { chain: "solana", kind: "program", facts: { program: null } };
  var ev = Rules.evaluate(f);
  assert.ok(ev.checks.every(function (c) { return c.result !== "pass" || c.id === "SOL-P03"; }));
});
test("method page lists every rule with the same weight, and is up to date", function () {
  var html = fs.readFileSync(path.join(ROOT, "check/method/index.html"), "utf8");
  Rules.RULES.forEach(function (r) {
    var m = new RegExp('<tr id="' + r.id + '">.*?<td class="pts" data-label="Points">([^<]+)</td>').exec(html);
    assert.ok(m, r.id); assert.strictEqual(m[1], r.points ? String(r.points) : "0 (info)", r.id);
  });
  assert.ok(html.indexOf('<time datetime="' + Rules.METHOD_VERSION + '">') > 0);
  var out = require("child_process").spawnSync(process.execPath, [path.join(ROOT, "tools/build-check-method.js"), "--check"], { encoding: "utf8" });
  assert.strictEqual(out.status, 0, out.stderr);
});

// ---------------------------------------------------------------- report
test("report: JSON and HTML built locally, metadata SolWhale Labs, everything escaped, no scripts or external loads", async function () {
  var t = {}; t["getAccountInfo:" + USDC] = { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: {} } } } };
  var f = await solEngine().inspect(D.detect(USDC, U), opts(t));
  var ev = Rules.evaluate(f), s = Ex.summarize(f, ev), rep = Rep.build(f, ev, s);
  var j = JSON.parse(Rep.toJson(rep));
  assert.strictEqual(j.schema, "solwhale-check/1"); assert.strictEqual(j.publisher, "SolWhale Labs");
  assert.strictEqual(j.risk_points, ev.total); assert.ok(j.checks.length && j.not_checked.length);
  var h = Rep.toHtml(rep);
  assert.ok(h.indexOf('<meta name="author" content="SolWhale Labs">') > 0);
  assert.ok(!/<script/i.test(h)); assert.ok(!/(src|href)=["']https?:/i.test(h));
  assert.ok(h.indexOf("Not checked") > 0 && h.indexOf("risk points") > 0);
  var evil = Rep.toHtml(Object.assign({}, rep, { input: "<img src=x onerror=alert(1)>" }));
  assert.ok(evil.indexOf("<img src=x") < 0);
  assert.ok(/^solwhale-check-solana-token-EPjFWdd5Au-2026-12-06\.html$/.test(Rep.fileName(rep, "html")));
});


test("every rule has a short plain sentence for flag, pass and not_checked", function () {
  Rules.RULES.forEach(function (r) {
    ["flag", "pass", "not_checked"].forEach(function (res) {
      var c = { id: r.id, name: r.name, result: res, detail: "Top 10 wallets hold 34.5% of supply.", points: res === "flag" ? r.points : 0, weight: r.points, when: r.when, source: r.source };
      var s = Ex.sentence(c);
      assert.ok(s && s.length > 8, r.id + " " + res);
    });
  });
});

test("card model: compact tag on the title row, details fields, no full-width flag label", function () {
  var flag = Ex.card({ id: "SOL-T01", name: "Mint authority", result: "flag", detail: "", points: 25, weight: 25, when: "A mint authority is set, so more tokens can be created.", source: "getAccountInfo on the mint: mintAuthority" });
  assert.strictEqual(flag.sentence, "A mint authority is set, so more tokens can be created.");
  assert.strictEqual(flag.tag, "+25 risk points");
  assert.strictEqual(flag.tone, "high");
  assert.strictEqual(flag.id, "SOL-T01");
  assert.ok(flag.lookedAt.indexOf("Looked at: getAccountInfo") === 0);
  assert.ok(flag.tag.indexOf("Flag") < 0);
  var pass = Ex.card({ id: "SOL-T01", name: "Mint authority", result: "pass", detail: "", points: 0, weight: 25, when: "", source: "getAccountInfo on the mint: mintAuthority" });
  assert.strictEqual(pass.tag, "");
  assert.strictEqual(pass.sentence, "No one can mint more of this token.");
  var hold = Ex.card({ id: "SOL-T14", name: "Top 10 wallets' share", result: "flag", detail: "Top 10 wallets hold 34.5% of supply.", points: 15, weight: 15, when: "", source: "Holder provider" });
  assert.strictEqual(hold.sentence, "Top 10 wallets hold 34.5% of supply.");
  assert.strictEqual(hold.tone, "medium");
  var low = Ex.card({ id: "SOL-T13", name: "Metadata can be changed", result: "flag", detail: "", points: 5, weight: 5, when: "", source: "Metaplex metadata account or Token-2022 metadata" });
  assert.strictEqual(low.tone, "low");
  assert.strictEqual(low.tag, "+5 risk points");
  var nc = Ex.card({ id: "SOL-T14", name: "Top 10 wallets' share", result: "not_checked", detail: "No holder data.", points: 0, weight: 15, when: "", source: "Holder provider" });
  assert.strictEqual(nc.tag, "Not checked");
  var app = fs.readFileSync(path.join(ROOT, "check", "app.js"), "utf8");
  assert.ok(app.indexOf("ck-pill") < 0);
  assert.ok(app.indexOf("Flag +") < 0);
  assert.ok(app.indexOf('el("details", "ck-more")') >= 0);
  assert.ok(app.indexOf('el("summary", null, "Details")') >= 0);
  assert.ok(app.indexOf("det.open") < 0);
  assert.ok(app.indexOf("Ex.card(c)") >= 0);
  assert.ok(app.indexOf("ck-row-top") >= 0);
  assert.ok(app.indexOf('"Found: " + c.detail') >= 0);
  assert.ok(app.indexOf("String(c.detail) !== row.sentence") >= 0);
  assert.strictEqual(Ex.sentence({ id: "SOL-T04", result: "flag", detail: "", points: 20, weight: 20 }), "A transfer hook program runs on every transfer and can block it.");
  assert.strictEqual(Ex.sentence({ id: "SOL-T05", result: "pass", detail: "", points: 0, weight: 10 }), "No authority-only hook was found. A hook program already set is counted under Transfer hook program.");
  assert.strictEqual(Ex.sentence({ id: "SOL-T07", result: "pass", detail: "", points: 0, weight: 10 }), "No zero fee with a fee authority was found. A fee already set is counted under Transfer fee.");
  assert.strictEqual(Ex.sentence({ id: "SOL-T02", result: "flag", detail: "", points: 20, weight: 20 }), "A freeze authority is set, so holders' token accounts can be frozen.");
  assert.strictEqual(Ex.sentence({ id: "SOL-T12", result: "flag", detail: "", points: 5, weight: 5 }), "This mint has an extension this page does not interpret, so its effect is not counted.");
  assert.strictEqual(Ex.sentence({ id: "BASE-C01", result: "flag", detail: "", points: 25, weight: 25 }), "owner() returns a non-zero address, which may control admin functions.");
  assert.strictEqual(Ex.sentence({ id: "BASE-C03", result: "pass", detail: "", points: 0, weight: 15 }), "paused() returned false.");
  assert.strictEqual(Ex.sentence({ id: "BASE-X01", result: "not_checked", detail: "No receipt yet.", points: 0, weight: 10 }), "This page could not read the transaction's result.");
});

// Copy rules (banned words, personal names) are checked in tools/test-check-page.py, which the word check does not scan.

(async function () {
  var fail = 0, n = 0;
  for (var i = 0; i < tests.length; i++) {
    if (only && tests[i][0].indexOf(only) < 0) continue;
    n++;
    try { await tests[i][1](); console.log("ok - " + tests[i][0]); }
    catch (e) { fail++; console.log("FAIL - " + tests[i][0] + "\n  " + (e && e.stack || e)); }
  }
  console.log((fail ? "FAILED " : "PASSED ") + (n - fail) + "/" + n + (STC_REAL ? " (with the real Token Check engine)" : " (Token Check stand-in; set SOL_TOKEN_CHECK_DIR for the real engine)"));
  process.exit(fail ? 1 : 0);
})();
