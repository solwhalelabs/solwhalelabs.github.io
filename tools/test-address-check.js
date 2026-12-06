#!/usr/bin/env node
// Checks for assets/address-check.js (the home page address box). Run: node tools/test-address-check.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const A = require(path.join(__dirname, "..", "assets", "address-check.js"));
const MSG = "Paste a Solana token address to check it.";   // audit-10 r2 P2-6
const HEX40 = "0A5D26f7765E8c3b9a1d2E4f6a7b8C9d0e1F2a3B";
const cases = [
  ["0x + 40 hex", "0x" + HEX40, null],
  ["0X + 40 hex", "0X" + HEX40, null],
  ["bare 40 hex", HEX40, null],
  ["40 hex with spaces", "  " + HEX40 + " \t", null],
  ["USDC mint", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
  ["USDC mint with spaces", "  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v\n", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],
  ["system program (leading 1s)", "11111111111111111111111111111111", "11111111111111111111111111111111"],
  ["empty", "", null],
  ["spaces only", "   ", null],
  ["too short", "EPjFWdd5Aufq", null],
  ["not base58 (0OIl)", "0PjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", null],
];
let n = 0;
for (const [name, input, want] of cases) { assert.strictEqual(A.check(input), want, name); n++; }
assert.strictEqual(A.MESSAGE, MSG);
const home = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
// The home page has one form: the Check box (GET /check/). It validates nothing in the browser and no longer loads this script.
const form = home.match(/<form class="paste-box[^"]*"[^>]*>[\s\S]*?<\/form>/)[0];
assert.ok(/\snovalidate[\s>]/.test(form), "home form has novalidate");
assert.ok(!/\spattern=/.test(form) && !/\srequired[\s>]/.test(form), "no browser pattern popup");
assert.ok(form.includes('action="/check/"') && form.includes('method="get"') && form.includes('name="q"'), "home form sends the paste to /check/");
assert.ok(!home.includes("data-swl-address") && !home.includes("address-check.js"), "home no longer uses the Solana-only box check");
assert.strictEqual((home.match(/<form\b/g) || []).length, 1, "one form on the home page");
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
  if (f.name.startsWith(".") || f.name === "_partials" || f.name === "node_modules") continue;
  const p = path.join(d, f.name);
  if (f.isDirectory()) walk(p); else if (f.name.endsWith(".html") && / pattern="/.test(fs.readFileSync(p, "utf8"))) pages.push(p);
} })(path.join(__dirname, ".."));
assert.deepStrictEqual(pages, [], "no hub page uses a browser pattern check on an input");
console.log("address-check: OK (" + n + " cases)");
