#!/usr/bin/env node
// Runs sw.js against a mock browser: which requests it answers, what it stores, what it deletes.
// Run: node tools/test-pwa-sw.js   (no packages)
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const ORIGIN = "https://solwhalelabs.com";
class SwRequest extends Request { constructor(u, i) { super(typeof u === "string" && u.startsWith("/") ? ORIGIN + u : u, i); } } // relative addresses resolve against the worker address
const src = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
const CACHE_NAME = "swl-pwa-" + src.match(/const VERSION = "([^"]+)"/)[1];

function makeEnv(opts = {}) {
  const stores = new Map(); // cache name -> Map(url -> Response)
  const log = { fetched: [], put: [], deleted: [] };
  const keyOf = (k) => (typeof k === "string" ? k : k.url);
  const mkCache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (k) => { const r = m.get(keyOf(k)); return r ? r.clone() : undefined; },
      put: async (k, r) => { log.put.push(keyOf(k)); if (opts.putFails) throw new Error("quota"); m.set(keyOf(k), r); },
      add: async (k) => { const r = await env.fetch(k); if (!r.ok) throw new Error("bad"); m.set(keyOf(k), r); },
    };
  };
  const handlers = {};
  const env = {
    URL, Request: SwRequest, Response, Headers, Promise, console,
    fetch: async (req) => {
      const url = typeof req === "string" ? ORIGIN + req : req.url;
      log.fetched.push(url);
      if (opts.offline) throw new TypeError("offline");
      const r = opts.respond ? opts.respond(url) : new Response("body", { status: 200, headers: { "content-type": "text/html" } });
      Object.defineProperty(r, "type", { value: "basic" }); // a same-origin response
      return r;
    },
    caches: {
      open: async (n) => mkCache(n),
      keys: async () => [...stores.keys()],
      delete: async (n) => { log.deleted.push(n); return stores.delete(n); },
    },
    self: null,
  };
  env.self = { location: { origin: ORIGIN }, addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting: () => { log.skip = true; return Promise.resolve(); }, clients: { claim: async () => { log.claimed = true; } } };
  vm.createContext(env);
  vm.runInContext(src, env);
  return { env, handlers, stores, log };
}

async function fire(h, type, extra = {}) {
  let p; const ev = { waitUntil: (x) => { p = x; }, respondWith: (x) => { ev.responded = true; p = x; }, ...extra };
  h[type](ev); if (p) ev.result = await p; return ev;
}
const get = (url, init = {}) => {
  const r = new Request(url, { headers: init.headers || {} });
  return { request: init.navigate ? { url, method: "GET", mode: "navigate", headers: new Headers(init.headers || {}) } : r };
};

(async () => {
  // install and activate
  let t = makeEnv();
  t.stores.set("swl-2026-11-30-r19", new Map()); t.stores.set("other", new Map());
  await fire(t.handlers, "install");
  assert.ok(t.log.skip, "skipWaiting");
  assert.ok([...t.stores.keys()].includes(CACHE_NAME), "versioned cache created");
  await fire(t.handlers, "activate");
  assert.deepStrictEqual([...t.stores.keys()], [CACHE_NAME], "old caches deleted");
  assert.ok(t.log.claimed);

  const call = async (tt, url, init) => { const ev = get(url, init); return fire(tt.handlers, "fetch", ev).then((e) => { e.request = ev.request; return e; }); };

  // not intercepted
  t = makeEnv();
  for (const u of ["https://check-api.solwhalelabs.com/api/check?q=abc", "https://solana-rpc.publicnode.com/", "https://api.coingecko.com/api/price", "https://static.cloudflareinsights.com/beacon.min.js", "https://eth-mainnet.g.alchemy.com/rpc/x"]) {
    const e = await call(t, u); assert.ok(!e.responded, "cross-origin intercepted: " + u);
  }
  for (const m of ["POST", "PUT", "DELETE"]) {
    const ev = { request: { url: ORIGIN + "/check/", method: m, mode: "navigate", headers: new Headers() } };
    await fire(t.handlers, "fetch", ev); assert.ok(!ev.responded, m + " intercepted");
  }
  const rng = { request: { url: ORIGIN + "/assets/x.js", method: "GET", mode: "no-cors", headers: new Headers({ range: "bytes=0-9" }) } };
  await fire(t.handlers, "fetch", rng); assert.ok(!rng.responded, "range intercepted");
  for (const u of ["/assets/checkout/pay.js", "/solwhale-watch-pay/", "/sw.js", "/data/labels.json", "/assets/x.js?cb=1&q=abc",
                    "/assets/dust-sweeper/", "/assets/dust-sweeper/dust-wallet.js?v=ds6", "/assets/wallet.js", "/assets/wallet-detect.js",
                    "/assets/wallets/", "/assets/wallets/phantom.svg", "/assets/evm-token-check/",
                    "/dust-sweeper", "/dust-sweeper/", "/autocall/", "/contract-check/", "/sol-token-check/"]) {
    const e = await call(t, ORIGIN + u); assert.ok(!e.responded, "should pass through: " + u);
  }
  assert.strictEqual(t.log.put.length, 0, "nothing stored by pass-through requests");

  // page with query: network, never stored
  t = makeEnv();
  let e = await call(t, ORIGIN + "/check/?q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", { navigate: true });
  assert.ok(e.responded); assert.strictEqual(e.result.status, 200);
  assert.strictEqual(t.log.put.length, 0, "query page stored: " + t.log.put);

  // page without query: stored under its query-less address
  e = await call(t, ORIGIN + "/check/", { navigate: true });
  assert.deepStrictEqual(t.log.put, [ORIGIN + "/check/"]);

  // offline: a query page falls back to the stored query-less shell; an unknown page falls back to /check/
  const off = makeEnv({ offline: true });
  await off.env.caches.open(CACHE_NAME).then((c) => c.put(ORIGIN + "/check/", new Response("shell", { status: 200 })));
  off.log.put.length = 0;
  e = await call(off, ORIGIN + "/check/?q=abc", { navigate: true });
  assert.strictEqual(await e.result.text(), "shell"); assert.strictEqual(off.log.put.length, 0);
  e = await call(off, ORIGIN + "/learn/", { navigate: true });
  assert.strictEqual(await e.result.text(), "shell");
  const empty = makeEnv({ offline: true });
  e = await call(empty, ORIGIN + "/learn/", { navigate: true });
  assert.strictEqual(e.result.status, 503);

  // static files
  t = makeEnv({ respond: () => new Response("js", { status: 200, headers: { "content-type": "text/javascript" } }) });
  e = await call(t, ORIGIN + "/assets/check/rules.js?v=c1");
  assert.ok(e.responded); assert.deepStrictEqual(t.log.put, [ORIGIN + "/assets/check/rules.js?v=c1"]);
  t.log.fetched.length = 0;
  e = await call(t, ORIGIN + "/assets/check/rules.js?v=c1");
  assert.strictEqual(t.log.fetched.length, 0, "versioned file is served from cache");
  e = await call(t, ORIGIN + "/assets/site.css");
  assert.ok(e.responded); assert.ok(t.log.put.includes(ORIGIN + "/assets/site.css"));

  // responses that must not be stored
  const bad = [new Response("x", { status: 404 }), new Response("x", { status: 200, headers: { "cache-control": "no-store" } }), new Response(null, { status: 500 })];
  for (const r of bad) {
    t = makeEnv({ respond: () => r.clone() });
    await call(t, ORIGIN + "/learn/", { navigate: true });
    assert.strictEqual(t.log.put.length, 0, "stored a response it should not have");
  }
  // a failed cache write must still return the network response, not the stored copy
  t = makeEnv({ putFails: true, respond: () => new Response("fresh", { status: 200, headers: { "content-type": "text/html" } }) });
  t.stores.set(CACHE_NAME, new Map([[ORIGIN + "/check/", new Response("stale", { status: 200 })]]));
  e = await call(t, ORIGIN + "/check/", { navigate: true });
  assert.ok(e.responded);
  assert.strictEqual(await e.result.text(), "fresh");
  assert.ok(t.log.put.includes(ORIGIN + "/check/"), "put was attempted");
  const still = await (await t.env.caches.open(CACHE_NAME)).match(ORIGIN + "/check/");
  assert.strictEqual(await still.text(), "stale", "failed put must not overwrite the stored copy");

  console.log("ok: test-pwa-sw (install, activate, pass-through, query pages, offline, static files, unstorable responses, failed put)");
})().catch((e) => { console.error(e); process.exit(1); });
