/* Node test: node tools/test-password-check.js */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { webcrypto } = require("crypto");

const source = fs.readFileSync(path.join(__dirname, "../assets/scanner/password-check.js"), "utf8");
// Subset of the recorded https://api.pwnedpasswords.com/range/5BAA6 response (2027-01-01).
const recorded = ["003CD215739D7C1B2218670D26F81408237:2", "1E4C9B93F3F0682250B6CF8331B7EE68FD8:52373976", "2B04226785C18EB090E4B278723B296F6F6:0", "003D68EB55068C33ACE09247EE4C639306B:29"].join("\r\n") + "\r\n";
let calls = [];
let respond = () => new Response(recorded, { status: 200 });
const ctx = {
  crypto: webcrypto, TextEncoder, DOMException, URL, Uint8Array, Set, module: { exports: {} },
  fetch: async (url, options) => { calls.push({ url, options }); return respond(url, options); }
};
vm.createContext(ctx);
vm.runInContext(source, ctx);
const api = ctx.module.exports;

(async () => {
  const suffix = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";
  const parts = await api.splitHash("password");
  assert.equal(parts.prefix, "5BAA6");
  assert.equal(parts.suffix, suffix);
  const expected = Number(recorded.split(/\r?\n/).find(l => l.startsWith(suffix + ":")).split(":")[1]);
  assert(expected > 0);
  assert.equal(await api.lookup("password"), expected);

  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, "https://api.pwnedpasswords.com/range/5BAA6");
  assert.deepEqual(JSON.parse(JSON.stringify(options.headers)), { "Add-Padding": "true" });
  assert.equal(options.method, "GET");
  assert.equal(options.body, undefined);
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  const sent = JSON.stringify(calls);
  assert(!sent.includes(suffix));
  assert(!/"password"/.test(sent));

  const nonMatch = recorded.split(/\r?\n/).filter(l => !l.startsWith(suffix)).join("\r\n");
  assert.equal(api.findCount(nonMatch, suffix), 0);
  assert.equal(api.findCount(suffix + ":0\r\n", suffix), 0, "padding is ignored");
  assert.equal(api.findCount(suffix.toLowerCase() + ":1\n", suffix), 1);
  const padding = recorded.split(/\r?\n/).find(l => l.endsWith(":0")).split(":")[0];
  assert.equal(api.findCount(recorded, padding), 0);

  // Preserve whitespace and hash UTF-8 exactly as entered.
  const spaced = await api.splitHash(" password ");
  const expectedSpaced = require("crypto").createHash("sha1").update(" password ", "utf8").digest("hex").toUpperCase();
  assert.equal(spaced.prefix + spaced.suffix, expectedSpaced);

  assert.throws(() => api.findCount("", suffix));
  assert.throws(() => api.findCount("<html>error</html>", suffix));
  respond = () => new Response("unavailable", { status: 503 });
  await assert.rejects(api.lookup("password"));
  respond = () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(api.lookup("password"));

  assert.equal(api.strengthHint(""), "");
  assert(/Weak/.test(api.strengthHint("password")));
  assert(/Strong/.test(api.strengthHint("X9!vT2#mQ8$pL4&zR7")));
  assert(!/innerHTML|outerHTML|insertAdjacentHTML|localStorage|sessionStorage|indexedDB|console\.|document\.cookie|sendBeacon|history\.(push|replace)State/.test(source));
  assert.equal((source.match(/\.fetch\(/g) || []).length, 1);
  console.log("password-check tests: all passed");
})().catch(e => { console.error(e); process.exit(1); });
