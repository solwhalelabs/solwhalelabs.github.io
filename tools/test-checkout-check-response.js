#!/usr/bin/env node
// Calls the real checkResponse() in assets/checkout/order-form.js (no copy of it) with a correct Solana Pay answer,
// then with a wrong recipient and a wrong mint. Wrong values are dummy base58 strings, never one of our addresses.
// Run: node tools/test-checkout-check-response.js
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
const SALES = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";          // the constant the checkout pins (read from the file below)
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DUMMY_RECIPIENT = "DummyRecipient1111111111111111111111111111";
const DUMMY_MINT = "DummyMint11111111111111111111111111111111";

// Minimal page: only what the script touches while it loads. The mount has data-mode "contract-check", as on /contract-check/.
const mount = { getAttribute: (k) => (k === "data-mode" ? "contract-check" : k === "data-api" ? "https://api.solwhalelabs.com" : null) };
const document = {
  currentScript: null,
  getElementById: (id) => (id === "swl-checkout" ? mount : null),
  addEventListener() {},
  createElement: () => ({ set src(v) {}, addEventListener() {} }),
  head: { appendChild() {} },
};
const window = { crypto: globalThis.crypto };
const ctx = { window, document, navigator: { userAgent: "" }, location: { hash: "" }, console, Promise, URL, setTimeout, clearTimeout, setInterval, clearInterval };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/checkout/order-form.js"), "utf8"), ctx, { filename: "order-form.js" });
const checkResponse = window.SWLOrder && window.SWLOrder.checkResponse;
assert.strictEqual(typeof checkResponse, "function", "window.SWLOrder.checkResponse is exported");

function answer(over) {
  const id = "SWP-TEST0001", ref = "DummyReference111111111111111111111111111";
  const o = {
    order_id: id, memo: id, currency: "USDC", amount: "49", recipient: SALES, spl_token: USDC_MINT, reference: ref,
  };
  Object.assign(o, over || {});
  const to = o.linkRecipient || o.recipient, mint = o.linkMint || o.spl_token;
  o.solana_pay_url = "solana:" + to + "?amount=" + o.amount + "&spl-token=" + mint + "&reference=" + ref + "&label=SolWhale%20Labs&memo=" + id;
  return o;
}

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok - " + name); }

ok("the correct Sales recipient and USDC mint are accepted", () => {
  const o = answer();
  assert.strictEqual(checkResponse(o), o);
});
ok("a wrong recipient is rejected (dummy base58)", () => {
  assert.throws(() => checkResponse(answer({ recipient: DUMMY_RECIPIENT })), /bad recipient/);
});
ok("a wrong recipient also in the Solana Pay link is rejected", () => {
  assert.throws(() => checkResponse(answer({ recipient: DUMMY_RECIPIENT, linkRecipient: DUMMY_RECIPIENT })), /bad recipient/);
});
ok("a wrong mint is rejected (dummy base58)", () => {
  assert.throws(() => checkResponse(answer({ spl_token: DUMMY_MINT })), /bad token/);
});
ok("a wrong mint also in the Solana Pay link is rejected", () => {
  assert.throws(() => checkResponse(answer({ spl_token: DUMMY_MINT, linkMint: DUMMY_MINT })), /bad token/);
});
ok("the right recipient field but a foreign address in the link is rejected", () => {
  assert.throws(() => checkResponse(answer({ linkRecipient: DUMMY_RECIPIENT })), /bad link/);
});
console.log("checkout checkResponse: " + n + " checks passed");
