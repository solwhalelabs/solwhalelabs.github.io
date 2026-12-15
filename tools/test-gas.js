/* Gas Fee Calculator engine (assets/gas/gas-engine.js) and the page script's wiring (gas/app.js).
 * No network: every read goes through a stand-in fetch. Run: node tools/test-gas.js */
"use strict";
var assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
var ROOT = path.resolve(__dirname, "..");
var G = require(path.join(ROOT, "assets/gas/gas-engine.js"));
var pass = 0;
function t(name, fn) { return Promise.resolve().then(fn).then(function () { pass++; }, function (e) { console.error("FAIL " + name); throw e; }); }

// A stand-in network: answers by method; records every request.
function net(answers, log) {
  return function (url, init) {
    var body = JSON.parse(init.body); log.push({ url: url, init: init, body: body });
    var a = answers[body.method];
    if (a === undefined) return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve({}); } });
    if (typeof a === "function") a = a(body);
    if (a && a.__status) return Promise.resolve({ ok: false, status: a.__status, json: function () { return Promise.resolve({}); } });
    if (a && a.__error) return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ jsonrpc: "2.0", id: body.id, error: { code: -32602, message: a.__error } }); } });
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ jsonrpc: "2.0", id: body.id, result: a }); } });
  };
}
function slots(list) { return list.map(function (f, i) { return { slot: 1000 + i, prioritizationFee: f }; }); }
var FH = { oldestBlock: "0x10", baseFeePerGas: ["0x64", "0x6e", "0x78", "0x82"], gasUsedRatio: [0.1, 0.2, 0.3],
  reward: [["0x1", "0x2", "0x3"], ["0x5", "0x6", "0x7"], ["0x3", "0x4", "0x9"]] };

(async function () {
  await t("percentile is nearest rank", function () {
    var a = [0, 0, 1, 2, 3, 4, 5, 6, 7, 100];
    assert.strictEqual(G.percentile(a, 50), 3); assert.strictEqual(G.percentile(a, 75), 6); assert.strictEqual(G.percentile(a, 90), 7);
    assert.strictEqual(G.percentile(a, 100), 100); assert.strictEqual(G.percentile([], 50), null); assert.strictEqual(G.percentile([9], 90), 9);
  });
  await t("summarizePrioritization", function () {
    var s = G.summarizePrioritization(slots([0, 0, 0, 5, 10, 20, 0, 0, 0, 1000]));
    assert.deepStrictEqual([s.slots, s.nonzero, s.p50, s.p75, s.p90, s.max, s.first_slot, s.last_slot], [10, 4, 0, 10, 20, 1000, 1000, 1009]);
    assert.strictEqual(G.summarizePrioritization([]), null); assert.strictEqual(G.summarizePrioritization(null), null);
    var bad = G.summarizePrioritization([{ slot: 1, prioritizationFee: -1 }, { slot: 2, prioritizationFee: "9" }, { slot: 3, prioritizationFee: 7 }, null]);
    assert.strictEqual(bad.slots, 1); assert.strictEqual(bad.max, 7);
  });
  await t("readSolana: facts, fixed method list, no other host", async function () {
    var log = [];
    var f = await G.readSolana({ fetch: net({ getRecentPrioritizationFees: slots([0, 0, 4, 8]), getMinimumBalanceForRentExemption: 2039280 }, log) });
    assert.strictEqual(f.chain, "solana"); assert.strictEqual(f.slots, 4); assert.strictEqual(f.p90, 8); assert.strictEqual(f.token_account_rent_lamports, 2039280);
    assert.strictEqual(f.base_lamports_per_signature, 5000); assert.strictEqual(f.account, null); assert.strictEqual(f.rpc_host, "solana-rpc.publicnode.com"); assert.strictEqual(f.rpc_calls, 2);
    assert.deepStrictEqual(log.map(function (x) { return x.body.method; }).sort(), ["getMinimumBalanceForRentExemption", "getRecentPrioritizationFees"]);
    log.forEach(function (x) {
      assert.strictEqual(x.url, "https://solana-rpc.publicnode.com"); assert.strictEqual(x.init.method, "POST");
      assert.strictEqual(x.init.credentials, "omit"); assert.strictEqual(x.init.referrerPolicy, "no-referrer"); assert.strictEqual(x.body.jsonrpc, "2.0");
    });
    var fees = log.filter(function (x) { return x.body.method === "getRecentPrioritizationFees"; })[0];
    assert.deepStrictEqual(fees.body.params, []);
    assert.deepStrictEqual(log.filter(function (x) { return x.body.method === "getMinimumBalanceForRentExemption"; })[0].body.params, [165]);
  });
  await t("readSolana: an account is passed through as the one account filter", async function () {
    var log = [], acct = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2";
    var f = await G.readSolana({ account: acct, fetch: net({ getRecentPrioritizationFees: slots([1, 2, 3]), getMinimumBalanceForRentExemption: 1 }, log) });
    assert.strictEqual(f.account, acct);
    assert.deepStrictEqual(log.filter(function (x) { return x.body.method === "getRecentPrioritizationFees"; })[0].body.params, [[acct]]);
  });
  await t("readSolana: the rent read may fail, the fee read may not", async function () {
    var f = await G.readSolana({ fetch: net({ getRecentPrioritizationFees: slots([0, 1]), getMinimumBalanceForRentExemption: { __status: 500 } }, []) });
    assert.strictEqual(f.token_account_rent_lamports, null);
    await assert.rejects(G.readSolana({ fetch: net({ getRecentPrioritizationFees: [], getMinimumBalanceForRentExemption: 1 }, []) }), /no recent fee data/);
    await assert.rejects(G.readSolana({ fetch: net({ getRecentPrioritizationFees: { __status: 503 } }, []) }), /HTTP 503/);
    var err = await G.readSolana({ account: "x", fetch: net({ getRecentPrioritizationFees: { __error: "Invalid param: WrongSize" } }, []) }).then(function () { return null; }, function (e) { return e; });
    assert.ok(err && err.rpc === true, "an answer from the node's error field is marked");
    await assert.rejects(G.readSolana({ fetch: function () { return Promise.reject(Object.assign(new Error("x"), { name: "TypeError" })); } }), /failed or was blocked/);
  });
  await t("readSolana: one retry after HTTP 429", async function () {
    var n = 0, log = [];
    var f = await G.readSolana({ fetch: net({ getRecentPrioritizationFees: function () { n++; return n === 1 ? { __status: 429 } : slots([3]); }, getMinimumBalanceForRentExemption: 7 }, log) });
    assert.strictEqual(f.slots, 1);
  });
  await t("estimateSolana: priority = ceil(price x units / 1,000,000), base per signature", function () {
    var f = { chain: "solana", base_lamports_per_signature: 5000, p50: 0, p75: 10000, p90: 2500000 };
    var r = G.estimateSolana(f, "p75", {});
    assert.deepStrictEqual(r.map(function (x) { return [x.id, x.units, x.base, x.tip, x.total]; }),
      [["transfer", 300, "5000", "3", "5003"], ["token", 10000, "5000", "100", "5100"], ["swap", 300000, "5000", "3000", "8000"]]);
    assert.strictEqual(G.estimateSolana(f, "p50", {})[2].total, "5000");
    assert.strictEqual(G.estimateSolana(f, "p90", { swap: 400000 })[2].tip, "1000000");              // 2,500,000 x 400,000 / 1e6
    assert.strictEqual(G.estimateSolana({ base_lamports_per_signature: 5000, p50: 1 }, "p50", { transfer: 1 })[0].tip, "1"); // rounds up
    assert.strictEqual(G.estimateSolana(f, "p90", { transfer: 99999999 })[0].units, 1400000);       // capped at the network's limit
    assert.strictEqual(G.estimateSolana(f, "p90", { transfer: "abc" })[0].units, 0);
    assert.strictEqual(G.estimateSolana(f, "p90", { transfer: "1,000" })[0].units, 1000);
  });
  await t("summarizeFeeHistory: next base fee and the median tip per percentile", function () {
    var s = G.summarizeFeeHistory(FH);
    assert.strictEqual(s.blocks, 3); assert.strictEqual(s.base_fee_next_wei, "130"); assert.strictEqual(s.base_fee_latest_wei, "120");
    assert.deepStrictEqual(s.tips, { p50: "3", p75: "4", p90: "7" });
    assert.strictEqual(G.summarizeFeeHistory({ baseFeePerGas: ["0x1"] }), null);
    assert.strictEqual(G.summarizeFeeHistory({ baseFeePerGas: ["0x1", "zz"] }), null);
    assert.strictEqual(G.summarizeFeeHistory({ baseFeePerGas: ["0x1", "0x2"] }).tips, null);
    assert.strictEqual(G.summarizeFeeHistory({ baseFeePerGas: ["0x1", "0x2"], reward: [["0x1", "nope", "0x3"]] }).tips, null);
    assert.strictEqual(G.summarizeFeeHistory(null), null);
  });
  await t("readEvm(base): eth_gasPrice and eth_feeHistory on Base's own node", async function () {
    var log = [];
    var f = await G.readEvm("base", { fetch: net({ eth_gasPrice: "0x5b9d7a", eth_feeHistory: FH }, log) });
    assert.strictEqual(f.chain, "base"); assert.strictEqual(f.chain_id, 8453); assert.strictEqual(f.gas_price_wei, String(0x5b9d7a));
    assert.strictEqual(f.base_fee_next_wei, "130"); assert.strictEqual(f.tip_p75_wei, "4"); assert.strictEqual(f.rpc_host, "mainnet.base.org"); assert.strictEqual(f.rpc_calls, 2);
    assert.deepStrictEqual(log.map(function (x) { return x.body.method; }).sort(), ["eth_feeHistory", "eth_gasPrice"]);
    log.forEach(function (x) { assert.strictEqual(x.url, "https://mainnet.base.org"); assert.strictEqual(x.init.credentials, "omit"); });
    assert.deepStrictEqual(log.filter(function (x) { return x.body.method === "eth_feeHistory"; })[0].body.params, ["0xa", "latest", [50, 75, 90]]);
  });
  await t("readEvm: Ethereum and Robinhood Chain go to the lookup service, never to Alchemy directly", async function () {
    var log = [];
    var f = await G.readEvm("ethereum", { fetch: net({ eth_gasPrice: "0x5b9d7a", eth_feeHistory: FH }, log) });
    assert.strictEqual(f.chain, "ethereum"); assert.strictEqual(f.chain_id, 1); assert.strictEqual(f.rpc_host, "check-api.solwhalelabs.com");
    log.forEach(function (x) { assert.strictEqual(x.url, "https://check-api.solwhalelabs.com/v1/evm/rpc?chain=ethereum"); });
    var log2 = [];
    var f2 = await G.readEvm("robinhood", { fetch: net({ eth_gasPrice: "0x1", eth_feeHistory: FH }, log2), workerBase: "https://lookup.example.test/" });
    assert.strictEqual(f2.chain, "robinhood"); assert.strictEqual(f2.chain_id, 4663);
    log2.forEach(function (x) { assert.strictEqual(x.url, "https://lookup.example.test/v1/evm/rpc?chain=robinhood"); });
    await assert.rejects(G.readEvm("polygon", { fetch: net({}, []) }), /Unknown chain/);
    await assert.rejects(G.readEvm("base", { fetch: net({ eth_gasPrice: "nope", eth_feeHistory: FH }, []) }), /could not read/);
    await assert.rejects(G.readEvm("base", { fetch: net({ eth_gasPrice: "0x1", eth_feeHistory: { baseFeePerGas: ["0x1", "0x2"] } }, []) }), /could not read/);
    await assert.rejects(G.readEvm("base", { fetch: net({ eth_gasPrice: { __status: 500 }, eth_feeHistory: FH }, []) }), /HTTP 500/);
    assert.deepStrictEqual(G.ORDER, ["solana", "base", "ethereum", "robinhood"]); assert.deepStrictEqual(Object.keys(G.CHAINS), ["solana", "base", "ethereum", "robinhood"]);
  });
  await t("estimateEvm: gas x (next base fee + tip), exact", function () {
    var f = { chain: "base", base_fee_next_wei: "5000000", tip_p50_wei: "1000000", tip_p75_wei: "2000000", tip_p90_wei: "6000000" };
    var r = G.estimateEvm(f, "p75", {});
    assert.deepStrictEqual(r.map(function (x) { return [x.id, x.units, x.base, x.tip, x.total]; }),
      [["transfer", 21000, "105000000000", "42000000000", "147000000000"], ["token", 65000, "325000000000", "130000000000", "455000000000"], ["swap", 180000, "900000000000", "360000000000", "1260000000000"]]);
    assert.strictEqual(G.estimateEvm(f, "p90", { swap: 100 })[2].total, String(100 * 11000000));
    assert.strictEqual(G.estimateEvm(f, "p50", { transfer: 10 ** 12 })[0].units, 30000000);
    assert.strictEqual(G.estimate(f, "p50", {}).length, 3);
  });
  await t("formatting is exact and plain", function () {
    assert.strictEqual(G.fmtUnits("126000000000", 18, 12), "0.000000126");
    assert.strictEqual(G.fmtUnits("2039280", 9), "0.00203928"); assert.strictEqual(G.fmtUnits("5000", 9), "0.000005");
    assert.strictEqual(G.fmtUnits("1000000000", 9), "1"); assert.strictEqual(G.fmtUnits("1234567890123", 9), "1,234.567890123");
    assert.strictEqual(G.fmtUnits("1500000", 18, 12), "0.000000000002"); assert.strictEqual(G.fmtUnits("0", 9), "0"); assert.strictEqual(G.fmtUnits("x", 9), "");
    assert.strictEqual(G.gwei("5057162"), "0.005057162"); assert.strictEqual(G.gwei("1200000"), "0.0012"); assert.strictEqual(G.gwei("0"), "0");
    assert.strictEqual(G.fmtNative("1", 18, 12), "less than 0.000000000001"); assert.strictEqual(G.fmtNative("0", 18, 12), "0");
    assert.strictEqual(G.fmtInt("10000000"), "10,000,000"); assert.strictEqual(G.lamportsToSol("5000"), "0.000005");
  });
  await t("a figure in the visitor's currency uses only the price they type", function () {
    assert.strictEqual(G.parsePrice("150"), 150); assert.strictEqual(G.parsePrice(" 2.5 "), 2.5); assert.strictEqual(G.parsePrice("0.0001"), 0.0001);
    ["", "abc", "-5", "0", "0.0", "1e3", "1,5", "12.", ".5x", "9".repeat(13), null].forEach(function (s) { assert.strictEqual(G.parsePrice(s), null, String(s)); });
    assert.strictEqual(G.fiatText("5000", 9, "150"), "0.00075");           // 0.000005 SOL x 150
    assert.strictEqual(G.fiatText("1000000000", 9, "150"), "150.00");
    assert.strictEqual(G.fiatText("5000", 9, ""), ""); assert.strictEqual(G.fiatText("5000", 9, "x"), ""); assert.strictEqual(G.fiatText("0", 9, "150"), "0");
  });
  await t("no price source anywhere in the page code", function () {
    ["assets/gas/gas-engine.js", "gas/app.js", "gas/index.html"].forEach(function (rel) {
      var src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(!/coingecko|coinmarketcap|binance|pyth|jup\.ag|price\.jup|api\.coin|usd|\$\{?price|eur\b/i.test(src.replace(/<script type="application\/ld\+json">.*<\/script>/, "")), rel);
      var hosts = (src.match(/https?:\/\/[a-z0-9.-]+/gi) || []).filter(function (h) { return !/solwhalelabs\.com|schema\.org|static\.cloudflareinsights|cloudflareinsights\.com|github\.com|x\.com|t\.me|instagram|youtube|hashnode|medium\.com|gumroad|dev\.to|superteam\.fun|devpost\.com|dao\.rocketpool\.net|upwork\.com|w3\.org|docs\.robinhood\.com/.test(h); });
      hosts.forEach(function (h) { assert.ok(/solana-rpc\.publicnode\.com|mainnet\.base\.org|check-api\.solwhalelabs\.com/.test(h), rel + " " + h); });
    });
    assert.ok(!/\bfetch\(/.test(fs.readFileSync(path.join(ROOT, "gas/app.js"), "utf8")), "the page script reads only through the engine");
    assert.ok(!/localStorage|sessionStorage|document\.cookie|indexedDB/.test(fs.readFileSync(path.join(ROOT, "gas/app.js"), "utf8")), "nothing is stored");
    assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(fs.readFileSync(path.join(ROOT, "gas/app.js"), "utf8")), "text is placed with textContent");
  });
  await t("page script wiring: every id it looks up is on the page", function () {
    var app = fs.readFileSync(path.join(ROOT, "gas/app.js"), "utf8"), html = fs.readFileSync(path.join(ROOT, "gas/index.html"), "utf8");
    (app.match(/getElementById\("[^"]+"\)/g) || []).forEach(function (m) {
      var id = m.slice(m.indexOf('"') + 1, -2);
      if (/^gc-(h|e|price|u-)/.test(id)) return;           // built by the script itself
      assert.ok(html.indexOf('id="' + id + '"') >= 0, id);
    });
    ["solana", "base"].forEach(function (c) { assert.ok(html.indexOf('data-gc-chain="' + c + '"') >= 0, c); });
    assert.deepStrictEqual(Array.from(html.matchAll(/data-gc-chain="([a-z]+)"/g)).map(function (m) { return m[1]; }), G.ORDER);
    // F1: a units bucket is set up for every chain the engine lists, and a missing one is created on first use.
    G.ORDER.forEach(function (c) {
      assert.ok(new RegExp("\\b" + c + "\\s*:\\s*\\{\\s*\\}").test(app), "units bucket for " + c);
    });
    assert.ok(/function unitsFor\(chain\)\s*\{\s*if\s*\(!state\.units\[chain\]\)\s*state\.units\[chain\]\s*=\s*\{\}/.test(app));
    // reduced-motion: reveal() uses instant scroll when the visitor asked for less motion
    assert.ok(/function reveal\s*\(/.test(app), "reveal() is defined");
    assert.ok(app.indexOf('matchMedia("(prefers-reduced-motion: reduce)")') > 0, "reveal reads prefers-reduced-motion");
    assert.ok(/behavior:\s*calm\s*\?\s*"auto"\s*:\s*"smooth"/.test(app), "reveal uses auto scroll when reduce is set");
    // try-an-example buttons: well-known tokens or programs already on the site, never a team address
    assert.ok(html.indexOf('data-gc-try="So11111111111111111111111111111111111111112">Wrapped SOL<') > 0);
    assert.ok(html.indexOf('data-gc-try="JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4">Jupiter<') > 0);
    assert.ok(html.indexOf('data-gc-try="675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8">Raydium<') > 0);
    assert.ok(html.indexOf("EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H") < 0);
    var css = fs.readFileSync(path.join(ROOT, "assets/gas/gas.css"), "utf8");
    var motion = css.split("@media (prefers-reduced-motion: no-preference)");
    assert.ok(motion.length === 2, "motion is wrapped in prefers-reduced-motion: no-preference");
    assert.ok(motion[1].indexOf("@keyframes gc-rise") > 0 && motion[0].indexOf("@keyframes") < 0);
    assert.ok(css.indexOf(".gc-try .btn:last-of-type:nth-of-type(odd)") > 0);

  });
  await t("F1: the estimates card renders for Ethereum and Robinhood Chain, and Read-again is enabled afterwards", async function () {
    function node(tag) {
      var n = { tagName: String(tag).toUpperCase(), children: [], className: "", hidden: false, disabled: false, value: "",
        id: "", type: "", name: "", checked: false, tabIndex: 0, attrs: {}, listeners: {}, _t: "", style: {},
        classList: { toggle: function (c, on) { var p = n.className.split(/\s+/).filter(Boolean), i = p.indexOf(c);
          if (on === false || (on == null && i >= 0)) { if (i >= 0) p.splice(i, 1); } else if (i < 0) p.push(c);
          n.className = p.join(" "); } },
        get textContent() { return n._t + n.children.map(function (c) { return c.textContent; }).join(""); },
        set textContent(v) { n._t = String(v); n.children = []; },
        appendChild: function (c) { n.children.push(c); return c; },
        replaceChildren: function () { n.children = []; n._t = ""; },
        setAttribute: function (k, v) { n.attrs[k] = String(v); },
        getAttribute: function (k) { return Object.prototype.hasOwnProperty.call(n.attrs, k) ? n.attrs[k] : null; },
        addEventListener: function (e, f) { (n.listeners[e] = n.listeners[e] || []).push(f); },
        focus: function () {}
      };
      return n;
    }
    function walk(n, acc) { acc.push(n); (n.children || []).forEach(function (c) { walk(c, acc); }); return acc; }
    function findId(root, id) { return walk(root, []).filter(function (x) { return x.id === id; })[0] || null; }
    function evmFacts(chain) {
      return { chain: chain, name: G.CHAINS[chain].name, chain_id: G.CHAINS[chain].id, blocks: 10,
        base_fee_latest_wei: "100", base_fee_next_wei: "110", gas_price_wei: "200",
        tip_p50_wei: "1", tip_p75_wei: "2", tip_p90_wei: "3",
        rpc_host: "check-api.solwhalelabs.com", rpc_calls: 2, read_at: Date.now() };
    }
    async function runFor(chain) {
      var body = node("body");
      var out = node("div"); out.id = "gc-out"; out.hidden = true;
      var status = node("p"); status.id = "gc-status";
      var refresh = node("button"); refresh.id = "gc-refresh"; refresh.disabled = false;
      var acctForm = node("form"); acctForm.id = "gc-acct-form";
      var acctInput = node("input"); acctInput.id = "gc-acct";
      var acctGo = node("button"); acctGo.id = "gc-acct-go";
      G.ORDER.forEach(function (c) {
        var b = node("button"); b.setAttribute("data-gc-chain", c); b.setAttribute("aria-pressed", "false");
        body.appendChild(b);
      });
      [out, status, refresh, acctForm, acctInput, acctGo].forEach(function (n) { body.appendChild(n); });
      var doc = {
        body: body,
        getElementById: function (id) { return findId(body, id); },
        createElement: node,
        querySelectorAll: function (sel) {
          var m = /^\[([a-z0-9-]+)\]$/i.exec(sel);
          return walk(body, []).filter(function (x) { return m && x.getAttribute(m[1]) != null; });
        }
      };
      var ctx = {
        window: null, document: doc, location: { search: "?chain=" + chain },
        history: { replaceState: function () {} }, URLSearchParams: URLSearchParams, Date: Date, console: console
      };
      ctx.window = ctx;
      var api = Object.assign({}, G, { read: function (c) { return Promise.resolve(evmFacts(c)); } });
      ctx.window.SWLGas = api; ctx.SWLGas = api;
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, "gas/app.js"), "utf8"), ctx);
      assert.equal(refresh.disabled, true, chain + " disables Read-again while reading");
      await new Promise(function (r) { setImmediate(r); });
      await new Promise(function (r) { setImmediate(r); });
      assert.equal(refresh.disabled, false, chain + " re-enables Read-again after the estimates card is drawn");
      var heading = findId(body, "gc-e");
      assert.ok(heading, chain + " estimates heading");
      assert.equal(heading.textContent, "Estimated cost of common actions");
      var totals = walk(body, []).filter(function (x) { return x.className === "gc-total"; });
      assert.equal(totals.length, G.CHAINS[chain].actions.length, chain + " action rows");
      totals.forEach(function (row) { assert.ok(/ETH|gwei/.test(row.textContent + (row.parent || {}).textContent || row.textContent), row.textContent); });
      var gap = walk(body, []).filter(function (x) { return /\bgc-gap\b/.test(x.className); }).map(function (x) { return x.textContent; });
      if (chain === "robinhood") assert.ok(gap.some(function (s) { return /L1 data fee/.test(s); }), "Robinhood L1 caveat");
      return { body: body, refresh: refresh, ctx: ctx };
    }
    await runFor("ethereum");
    await runFor("robinhood");
  });
  console.log("OK: test-gas.js (" + pass + " checks)");
})().catch(function (e) { console.error(e); process.exit(1); });
