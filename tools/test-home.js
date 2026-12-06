#!/usr/bin/env node
// Home page paste-box hint (assets/home.js): runs the real script and the real Check detector against a tiny fake DOM.
// Run: node tools/test-home.js
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const ROOT = path.resolve(__dirname, "..");
let checks = 0;
const eq = (a, b, m) => { checks++; assert.strictEqual(a, b, m); };
const ok = (c, m) => { checks++; assert.ok(c, m); };

// Base58 decoder (same alphabet as the site's STCUtil): returns a byte array.
const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58decode(s) {
  let n = 0n; for (const c of s) { const i = A.indexOf(c); if (i < 0) throw new Error("bad"); n = n * 58n + BigInt(i); }
  const out = []; while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c === "1") out.unshift(0); else break; }
  return out;
}

function boot() {
  const listeners = {};
  const input = { value: "", addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); } };
  const hint = { textContent: "", className: "" };
  const doc = { getElementById: (id) => (id === "home-q" ? input : id === "home-hint" ? hint : null) };
  const sandbox = { document: doc, STCUtil: { b58decode }, console, URL };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/check/detect.js"), "utf8"), sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/home.js"), "utf8"), sandbox);
  const type = (v) => { input.value = v; (listeners.input || []).forEach((f) => f()); return hint; };
  return { type, hint, listeners };
}

const SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const EVM = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const { type, hint, listeners } = boot();
ok(listeners.input && listeners.input.length === 1, "listens for input");
eq(hint.textContent, "", "empty box, empty hint");
eq(type(SOL).textContent, "Solana address. Hit Check.", "solana address");
eq(hint.className, "rf-hint is-ok");
eq(type(EVM).textContent, "EVM address. Hit Check.", "evm address");
eq(type("0x" + "ab".repeat(32)).textContent, "EVM transaction. Hit Check.", "evm tx");
eq(type("hello").textContent, "Doesn't look like an address yet.", "not an address");
eq(hint.className, "rf-hint", "not ok is not green");
ok(/too long/i.test(type("1".repeat(301)).textContent), "too long says so");
ok(/Solana test cluster/.test(type("https://explorer.solana.com/address/" + SOL + "?cluster=devnet").textContent), "devnet link");
eq(type("  ").textContent, "", "blank clears");
eq(type(SOL).className, "rf-hint is-ok");
eq(type("").textContent, "", "cleared");

// Without the detector the script does nothing and does not throw.
{
  const input = { value: "x", addEventListener() { throw new Error("must not listen"); } };
  const sandbox = { document: { getElementById: () => input }, console }; sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/home.js"), "utf8"), sandbox);
  checks++;
}
console.log("test-home: " + checks + " checks passed");
