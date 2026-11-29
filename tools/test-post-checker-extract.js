#!/usr/bin/env node
"use strict";
const path = require("path");
const api = require(path.join(__dirname, "..", "post-checker", "post-checker.js"));
const assert = require("assert");

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SIG = "rZnVxD6KiYEv3uk1zkRJVJVCHsyTJtPpUPiEFvXD2oHdHzqvvptrxbtdju3yzbTkgbYXwgDTjr1GYaByUyaCW7P";
const EVM = "0x0000000000000000000000000000000000000001";
const URL = "https://solscan.io/token/" + USDC;

function kinds(items) {
  return items.map((x) => x.kind + ":" + x.value);
}

const post = [
  "Look at this token " + USDC,
  "program " + TOKEN,
  "tx " + SIG,
  "and also " + EVM,
  "chart " + URL,
  "ask @SomeHandle for a gift",
  "1,000,000 SOL already in the pool",
  "over 50,000 holders",
].join("\n");

const items = api.extract(post);
const set = new Set(kinds(items));

assert.strictEqual(api.classifyBase58(USDC), "pubkey");
assert.strictEqual(api.classifyBase58(SIG), "signature");
assert.strictEqual(api.decodeBase58(USDC).length, 32);
assert.strictEqual(api.decodeBase58(SIG).length, 64);
assert.strictEqual(api.classifyBase58("not-valid$$$"), null);
assert.ok(api.classifyBase58("11111111111111111111111111111111") === "pubkey");

assert.ok(set.has("pubkey:" + USDC), "extract USDC mint");
assert.ok(set.has("pubkey:" + TOKEN), "extract token program");
assert.ok(set.has("signature:" + SIG), "extract signature");
assert.ok(set.has("evm:" + EVM), "extract evm");
assert.ok(set.has("url:" + URL), "extract url as plain value");
assert.ok(set.has("handle:@SomeHandle"), "extract handle");
assert.ok(items.some((x) => x.kind === "claim" && x.claim === "amount"), "amount claim");
assert.ok(items.some((x) => x.kind === "claim" && x.claim === "holders"), "holders claim");
assert.ok(items.some((x) => x.kind === "claim" && x.claim === "pool"), "pool claim");

// Punctuation should not stick to a pubkey.
const punct = api.extract("mint: " + USDC + ".");
assert.ok(punct.some((x) => x.value === USDC && x.kind === "pubkey"));

// Invalid length base58 is ignored (35 '2' chars is not 32 or 64 bytes).
const junk = "2".repeat(35);
const nojunk = api.extract("see " + junk + " please");
assert.ok(!nojunk.some((x) => x.value === junk), "ignore non 32/64-byte base58");

assert.strictEqual(api.METHOD_LINE, "Solana on-chain data, read via Solana RPC");
assert.strictEqual(api.PRIVACY_LINE, "Lookups go from your browser to PublicNode's Solana RPC.");
assert.strictEqual(api.RPC_URL, "https://solana-rpc.publicnode.com");
assert.deepStrictEqual(
  [api.LABELS.MATCH, api.LABELS.CANT, api.LABELS.LOOK],
  ["Matches on-chain data", "Can't verify", "Worth a closer look"]
);

const empty = api.extract("hello from the group chat, no addresses here");
assert.ok(!empty.some((x) => x.kind === "pubkey" || x.kind === "signature"));


assert.strictEqual(api.formatUiAmount(1000000n, 6), "1");
assert.strictEqual(api.formatUiAmount(1500000n, 6), "1.5");
assert.strictEqual(api.formatUiAmount(1n, 6), "0.000001");
assert.strictEqual(api.formatUiAmount(42n, 0), "42");

console.log("extract tests: OK (" + items.length + " items from fixture post)");
