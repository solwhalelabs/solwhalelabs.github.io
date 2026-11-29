#!/usr/bin/env node
// Checks for assets/address-check.js (the home page address box). Run: node tools/test-address-check.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const A = require(path.join(__dirname, "..", "assets", "address-check.js"));
const MSG = "Enter a Solana address, for example a token mint or wallet. Ethereum addresses aren't supported yet.";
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
const form = home.match(/<form class="paste-box[^"]*"[^>]*>[\s\S]*?<\/form>/)[0];
assert.ok(/\snovalidate[\s>]/.test(form), "home form has novalidate");
assert.ok(!/\spattern=/.test(form) && !/\srequired[\s>]/.test(form), "no browser pattern popup");
assert.ok(home.includes('data-swl-address="home-mint-msg"'));
assert.ok(home.includes('<p id="home-mint-msg" class="msg err" aria-live="polite"></p>'));
assert.ok(home.includes('<script src="/assets/address-check.js"></script>'));
// One Token Check on the home page: the address box is in the hero; the "what we check" list stays below.
assert.strictEqual((home.match(/<form\b/g) || []).length, 1, "one form on the home page");
assert.strictEqual((home.match(/name="mint"/g) || []).length, 1, "one address input");
const hero = home.match(/<section class="x-hero x-tc"[\s\S]*?<\/section>/)[0]; // the Token Check block, second after the Dust Sweeper hero
assert.ok(hero.includes('id="home-mint"') && hero.includes(">Check token</button>"), "address box and Check token button in the hero");
assert.ok(hero.includes("Check any Solana token"), "hero headline kept");
assert.ok(!home.includes("Read the facts in seconds"), "second check header removed");
assert.strictEqual((home.match(/id="tc-title"/g) || []).length, 1, "What Token Check reads heading once, inside the Token Check block");
assert.ok(hero.includes('id="tc-title"'), "What Token Check reads card is part of the Token Check block");
assert.ok(home.includes("Can anyone still mint new tokens?") && home.includes("How old is the token, at least?"), "what-we-check list kept");
const pages = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
  if (f.name.startsWith(".") || f.name === "_partials" || f.name === "node_modules") continue;
  const p = path.join(d, f.name);
  if (f.isDirectory()) walk(p); else if (f.name.endsWith(".html") && / pattern="/.test(fs.readFileSync(p, "utf8"))) pages.push(p);
} })(path.join(__dirname, ".."));
assert.deepStrictEqual(pages, [], "no hub page uses a browser pattern check on an input");
console.log("address-check: OK (" + n + " cases)");
