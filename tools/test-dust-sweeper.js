#!/usr/bin/env node
// Checks for the Dust Sweeper core (assets/dust-sweeper/dust-core.js): selection and disable rules, fee math,
// packing, and the recipient / instruction allow-list. Run: node tools/test-dust-sweeper.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const C = require(path.join(ROOT, "assets", "dust-sweeper", "dust-core.js"));
const R = require(path.join(ROOT, "assets", "dust-sweeper", "dust-rpc.js"));
const T = C.PROGRAMS.TOKEN, T22 = C.PROGRAMS.TOKEN_2022;
const OWNER = "4FKmvkex9teGFX8Vz1Ki7K2CBtWnZHBySDSqxcxMcDfL";
const SALES = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";
const OTHER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const BH = "7aYh72ABUzY1Kv7SYcnZheqWxv9PBhk6RJv2y5fMZJEX";
const RENT = 2039280;
let n = 0;
const t = (name, fn) => { fn(); n++; };

// Distinct valid addresses for fixtures.
function addr(i) { const b = new Uint8Array(32); b[0] = 7; b[1] = i & 255; b[2] = (i >> 8) & 255; return C.b58encode(b); }
function acct(o) {
  o = Object.assign({ i: 1, program: T, owner: OWNER, mint: null, amount: "0", decimals: 6, state: "initialized", lamports: RENT }, o);
  const info = { mint: o.mint || addr(1000 + o.i), owner: o.owner, state: o.state, tokenAmount: { amount: o.amount, decimals: o.decimals } };
  if (o.isNative) info.isNative = true;
  if (o.closeAuthority) info.closeAuthority = o.closeAuthority;
  if (o.extensions) info.extensions = o.extensions;
  return { pubkey: o.pubkey || addr(o.i), account: { lamports: o.lamports, owner: o.program, data: { parsed: { type: "account", info } } } };
}
const MINT = (o) => Object.assign({ decimals: 6, supply: "1000000000", nonTransferable: false, paused: false, edition: false, name: "", symbol: "" }, o || {});

// ---------- selection and disable rules ----------
t("empty account: closable, pre-selected, no burn, no fee base", () => {
  const it = C.classify(acct({}), OWNER, MINT(), null);
  assert.strictEqual(it.group, "empty"); assert.ok(it.closable && it.preselect && !it.needsBurn && !it.feeBase);
});
t("dust with known value <= $1: pre-selected, needs burn, in the fee base", () => {
  const it = C.classify(acct({ amount: "500000" }), OWNER, MINT(), 1); // 0.5 tokens at $1
  assert.strictEqual(it.group, "dust"); assert.ok(it.closable && it.preselect && it.needsBurn && it.feeBase);
  assert.strictEqual(it.usd, 0.5);
});
t("value over $1: never pre-selected", () => {
  const it = C.classify(acct({ amount: "1500000" }), OWNER, MINT(), 1);
  assert.strictEqual(it.group, "balance"); assert.ok(it.closable && !it.preselect && it.needsBurn);
});
t("unknown value with a balance: never pre-selected, never counted as dust", () => {
  const it = C.classify(acct({ amount: "1" }), OWNER, MINT(), null);
  assert.strictEqual(it.group, "balance"); assert.strictEqual(it.usd, null); assert.ok(!it.preselect);
});
t("NFT (decimals 0, amount 1): disabled", () => {
  const it = C.classify(acct({ amount: "1", decimals: 0 }), OWNER, MINT({ decimals: 0, supply: "1" }), null);
  assert.strictEqual(it.group, "nft"); assert.ok(!it.closable && !it.preselect);
});
t("NFT by master edition: disabled even with decimals 0 and amount 3", () => {
  const it = C.classify(acct({ amount: "3", decimals: 0 }), OWNER, MINT({ decimals: 0, supply: "10", edition: true }), null);
  assert.ok(!it.closable && it.isNft);
});
t("empty account of an NFT mint: closable but never pre-selected", () => {
  const it = C.classify(acct({ amount: "0", decimals: 0 }), OWNER, MINT({ decimals: 0, supply: "1" }), null);
  assert.ok(it.closable && !it.preselect && it.isNft);
});
t("frozen: disabled with a reason", () => {
  const it = C.classify(acct({ state: "frozen" }), OWNER, MINT(), null);
  assert.ok(!it.closable && /Frozen/.test(it.disabledReason));
});
t("close authority held by someone else: disabled", () => {
  const it = C.classify(acct({ closeAuthority: OTHER }), OWNER, MINT(), null);
  assert.ok(!it.closable && /close authority/.test(it.disabledReason));
});
t("close authority = owner: fine", () => {
  assert.ok(C.classify(acct({ closeAuthority: OWNER }), OWNER, MINT(), null).closable);
});
t("not the owner's account: disabled", () => {
  assert.ok(!C.classify(acct({ owner: OTHER }), OWNER, MINT(), null).closable);
});
t("Token-2022 withheld transfer fees: disabled; zero withheld: fine", () => {
  const bad = C.classify(acct({ program: T22, extensions: [{ extension: "transferFeeAmount", state: { withheldAmount: 5 } }] }), OWNER, MINT(), null);
  assert.ok(!bad.closable && /withheld/.test(bad.disabledReason));
  const good = C.classify(acct({ program: T22, extensions: [{ extension: "transferFeeAmount", state: { withheldAmount: 0 } }, { extension: "immutableOwner" }] }), OWNER, MINT(), null);
  assert.ok(good.closable && good.preselect);
});
t("Token-2022 confidential transfer account: disabled", () => {
  assert.ok(!C.classify(acct({ program: T22, extensions: [{ extension: "confidentialTransferAccount", state: {} }] }), OWNER, MINT(), null).closable);
});
t("Token-2022 unknown extension: disabled with its name", () => {
  const it = C.classify(acct({ program: T22, extensions: [{ extension: "somethingNew" }] }), OWNER, MINT(), null);
  assert.ok(!it.closable && /somethingNew/.test(it.disabledReason));
});
t("non-transferable with a balance: disabled; empty non-transferable: closable", () => {
  const bal = C.classify(acct({ program: T22, amount: "5", extensions: [{ extension: "nonTransferableAccount" }] }), OWNER, MINT({ nonTransferable: true }), null);
  assert.ok(!bal.closable);
  const emp = C.classify(acct({ program: T22, extensions: [{ extension: "nonTransferableAccount" }] }), OWNER, MINT({ nonTransferable: true }), null);
  assert.ok(emp.closable && !emp.needsBurn);
});
t("paused mint with a balance: disabled", () => {
  assert.ok(!C.classify(acct({ program: T22, amount: "5" }), OWNER, MINT({ paused: true }), null).closable);
});
t("balance with an unreadable mint: disabled (burn needs the decimals)", () => {
  assert.ok(!C.classify(acct({ amount: "5" }), OWNER, null, null).closable);
});
t("wrapped SOL: no burn, never in the fee base; pre-selected only when empty", () => {
  const w = C.classify(acct({ mint: C.NATIVE_MINT, isNative: true, amount: "47960720", decimals: 9, lamports: 50000000 }), OWNER, MINT({ decimals: 9 }), 150);
  assert.strictEqual(w.group, "wsol"); assert.ok(w.closable && !w.needsBurn && !w.feeBase && !w.preselect);
  const e = C.classify(acct({ mint: C.NATIVE_MINT, isNative: true, amount: "0", decimals: 9 }), OWNER, MINT({ decimals: 9 }), 150);
  assert.ok(e.preselect);
});
t("defaultSelection picks only closable pre-selected rows", () => {
  const items = [C.classify(acct({ i: 1 }), OWNER, MINT(), null), C.classify(acct({ i: 2, amount: "9" }), OWNER, MINT(), null), C.classify(acct({ i: 3, state: "frozen" }), OWNER, MINT(), null)];
  assert.deepStrictEqual(Object.keys(C.defaultSelection(items)), [addr(1)]);
});

// ---------- fee math ----------
const E = (i, l) => C.classify(acct({ i, lamports: l || RENT }), OWNER, MINT(), null);
const Dt = (i, l) => C.classify(acct({ i, amount: "100000", lamports: l || RENT }), OWNER, MINT(), 1);
const WS = (i, l) => C.classify(acct({ i, mint: C.NATIVE_MINT, isNative: true, amount: "1000", decimals: 9, lamports: l }), OWNER, MINT({ decimals: 9 }), null);
t("empty-only: no service fee at all", () => {
  const f = C.feeFor([E(1), E(2), E(3)], 5000000n);
  assert.strictEqual(f.fee, 0n); assert.strictEqual(f.feeBase, 0n); assert.strictEqual(f.net, BigInt(3 * RENT));
});
t("dust-only: 1% of the dust rent, integer lamports, rounded down", () => {
  const f = C.feeFor([Dt(1), Dt(2)], 5000000n);
  assert.strictEqual(f.feeBase, BigInt(2 * RENT)); assert.strictEqual(f.fee, 40785n); // 4078560 / 100 = 40785.6 -> 40785
  assert.strictEqual(f.net, BigInt(2 * RENT) - 40785n);
});
t("mixed: fee base is only the dust rent; wrapped SOL never counts", () => {
  const f = C.feeFor([E(1), Dt(2, 2074080), WS(3, 50000000)], 5000000n);
  assert.strictEqual(f.feeBase, 2074080n); assert.strictEqual(f.fee, 20740n);
  assert.strictEqual(f.gross, BigInt(RENT) + 2074080n + 50000000n);
});
t("rounding down to 0 lamports means no fee", () => {
  const f = C.feeFor([Dt(1, 99)], 5000000n); assert.strictEqual(f.fee, 0n);
});
t("Sales account at 0 SOL and the fee below 890,880 lamports: fee skipped, not failed", () => {
  const f = C.feeFor([Dt(1), Dt(2)], 0n); assert.strictEqual(f.fee, 0n); assert.strictEqual(f.skipped, "sales-unfunded");
  assert.strictEqual(C.feeFor([Dt(1), Dt(2)], null).fee, 40785n, "unknown Sales balance keeps the fee");
});
t("fee constants are 1% for dust and 0% for empty accounts", () => {
  assert.strictEqual(C.FEE_BPS_DUST, 100n); assert.strictEqual(C.FEE_BPS_EMPTY, 0n); assert.strictEqual(C.BPS, 10000n);
});

// ---------- building and the allow-list ----------
t("empty-only tx has no System transfer at all", () => {
  const tx = C.buildTx([E(1), E(2)], OWNER, BH, 5000000n);
  const d = C.decodeMessage(tx.message);
  assert.ok(d.instructions.every((ix) => ix.programId !== C.PROGRAMS.SYSTEM));
  assert.ok(!d.keys.includes(SALES), "Sales is not even in the account list");
});
t("dust tx: burnChecked then closeAccount, one transfer of exactly the fee to Sales", () => {
  const tx = C.buildTx([Dt(1), Dt(2)], OWNER, BH, 5000000n);
  const d = C.decodeMessage(tx.message);
  const kinds = d.instructions.map((ix) => ix.programId === C.PROGRAMS.SYSTEM ? "fee" : ix.data[0] === 15 ? "burn" : "close");
  assert.deepStrictEqual(kinds, ["burn", "close", "burn", "close", "fee"]);
  const fee = d.instructions[4];
  assert.strictEqual(fee.accounts[1].pubkey, SALES); assert.strictEqual(C.readU64le(fee.data, 4), 40785n);
  d.instructions.filter((ix) => ix.data[0] === 9 && ix.programId !== C.PROGRAMS.SYSTEM).forEach((ix) => {
    assert.strictEqual(ix.accounts[1].pubkey, OWNER, "rent goes to the owner"); assert.strictEqual(ix.accounts[2].pubkey, OWNER);
  });
});
function tamper(tx, items, fee, mutate) {
  const d = C.decodeMessage(tx.message);
  const ixs = d.instructions.map((ix) => ({ programId: ix.programId, keys: ix.accounts.map((a) => Object.assign({}, a)), data: Uint8Array.from(ix.data) }));
  mutate(ixs);
  return () => C.verifyMessage(C.compileMessage(OWNER, ixs, BH), { owner: OWNER, items, fee });
}
t("allow-list refuses a fee transfer to any other address", () => {
  const items = [Dt(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[2].keys[1].pubkey = OTHER; }), /approved Sales/);
  assert.throws(() => C.feeIx(OWNER, OTHER, 1n), /approved Sales/);
  assert.throws(() => C.assertFeeRecipient(OTHER), /approved Sales/);
});
t("allow-list refuses a transfer in an empty-only tx", () => {
  const items = [E(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, 0n, (ixs) => { ixs.push(C.feeIx(OWNER, SALES, 1000n)); }), /without any dust burn|unexpected transfer/);
  assert.throws(tamper(tx, items, 1000n, (ixs) => { ixs.push(C.feeIx(OWNER, SALES, 1000n)); }), /without any dust burn/);
});
t("allow-list refuses a fee that differs from the computed amount, or a second transfer", () => {
  const items = [Dt(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[2] = C.feeIx(OWNER, SALES, tx.fee.fee + 1n); }), /computed fee/);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs.push(C.feeIx(OWNER, SALES, 1n)); }), /computed fee/);
});
t("allow-list refuses rent sent anywhere but the owner", () => {
  const items = [E(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, 0n, (ixs) => { ixs[0].keys[1] = { pubkey: OTHER, isSigner: false, isWritable: true }; }), /destination is not the owner/);
});
t("allow-list refuses unknown programs, a different fee payer, unchosen accounts and wrong burn amounts", () => {
  const items = [Dt(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs.push({ programId: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", keys: [], data: Uint8Array.of(1) }); }), /not allowed/);
  assert.throws(() => C.verifyMessage(C.compileMessage(OTHER, [C.closeIx(E(1), OWNER)], BH), { owner: OWNER, items: [E(1)], fee: 0n }), /fee payer|only the owner/);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs.unshift(C.closeIx(E(9), OWNER)); }), /not chosen/);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].data[1] ^= 1; }), /burn amount/);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { const b = ixs[0]; ixs[0] = ixs[1]; ixs[1] = b; }), /before its burn/);
});
t("compute-budget instructions pass only on the wallet-signed path", () => {
  const items = [E(1)], tx = C.buildTx(items, OWNER, BH, null);
  const d = C.decodeMessage(tx.message);
  const ixs = [{ programId: C.PROGRAMS.COMPUTE_BUDGET, keys: [], data: Uint8Array.of(3, 1, 0, 0, 0, 0, 0, 0, 0) }].concat(d.instructions.map((ix) => ({ programId: ix.programId, keys: ix.accounts, data: ix.data })));
  const m = C.compileMessage(OWNER, ixs, BH);
  assert.throws(() => C.verifyMessage(m, { owner: OWNER, items, fee: 0n }), /not allowed/);
  C.verifyMessage(m, { owner: OWNER, items, fee: 0n, allowComputeBudget: true });
});
t("disabled rows are refused by the builder", () => {
  assert.throws(() => C.pack([C.classify(acct({ state: "frozen" }), OWNER, MINT(), null)], OWNER), /can't be closed/);
});
t("packing keeps every tx under the size limit and empties before dust", () => {
  const items = []; for (let i = 1; i <= 30; i++) items.push(i % 3 ? E(i) : Dt(i));
  const groups = C.pack(items, OWNER);
  assert.ok(groups.length >= 2);
  groups.forEach((g) => { const tx = C.buildTx(g, OWNER, BH, 5000000n); assert.ok(tx.size <= C.TX_SIZE_BUDGET, "size " + tx.size); assert.ok(g.length <= C.MAX_ACCOUNTS_PER_TX); });
  assert.strictEqual(groups.reduce((s, g) => s + g.length, 0), 30);
  const firstDust = groups.flat().findIndex((x) => x.needsBurn);
  assert.ok(groups.flat().slice(firstDust).every((x) => x.needsBurn));
});

// ---------- addresses, copy and the old address ----------
t("address input: trims, explains EVM input", () => {
  assert.deepStrictEqual(C.readAddressInput("  " + OWNER + "\n"), { ok: true, value: OWNER, error: null });
  assert.strictEqual(C.readAddressInput("0x0A5D26f7765E8c3b9a1d2E4f6a7b8C9d0e1F2a3B").error, "evm");
  assert.strictEqual(C.readAddressInput("0A5D26f7765E8c3b9a1d2E4f6a7b8C9d0e1F2a3B").error, "evm");
  assert.strictEqual(C.readAddressInput("").error, "empty");
});
t("Sales address is the only fee recipient constant; the old address is nowhere in the shipped files", () => {
  assert.strictEqual(C.SALES_SOL, SALES);
  const old = ["Aq", "on", "Em"].join(""); // assembled at run time so the repo has no literal match
  const files = ["dust-core.js", "dust-rpc.js", "dust-wallet.js", "dust-app.js", "hero-scan.js", "dust-sweeper.css"].map((f) => path.join(ROOT, "assets", "dust-sweeper", f)).concat([path.join(ROOT, "dust-sweeper", "index.html")]);
  files.forEach((f) => assert.ok(!fs.readFileSync(f, "utf8").includes(old), f));
  const core = fs.readFileSync(files[0], "utf8");
  assert.strictEqual((core.match(/[1-9A-HJ-NP-Za-km-z]{43,44}/g) || []).filter((s) => s !== SALES && !/^(Tokenkeg|TokenzQd|ATokenGP|metaqbxx|ComputeBudget|So1111|123456789ABC)/.test(s)).length, 0, "no other hard-coded addresses in the core");
});
t("endpoints: PublicNode on mainnet; localnet only on localhost; custom RPC must be https", () => {
  assert.strictEqual(R.endpointFor("mainnet").url, "https://solana-rpc.publicnode.com");
  assert.strictEqual(R.endpointFor("devnet").url, "https://api.devnet.solana.com");
  assert.strictEqual(R.endpointFor("localnet", null, "solwhalelabs.com").url, "https://solana-rpc.publicnode.com");
  assert.strictEqual(R.endpointFor("localnet", null, "127.0.0.1").url, "/__localnet-rpc");
  assert.throws(() => R.endpointFor("mainnet", "http://example.com"), /https/);
  assert.strictEqual(R.clusterFromSearch("?cluster=devnet"), "devnet");
  assert.strictEqual(R.clusterFromSearch("?cluster=evil"), "mainnet");
});
t("refused indexed calls fall back to the quick scan", () => {
  assert.ok(R.isRefused({ message: "Indexed requests require a personal token." }));
  assert.ok(R.isRefused({ httpStatus: 403, message: "x" }));
  assert.ok(!R.isRefused({ message: "timeout" }));
});
t("totals: 'You can reclaim' counts only accounts that close without a burn", () => {
  const tt = R.totals([E(1), E(2), Dt(3), WS(4, 50000000), C.classify(acct({ i: 5, state: "frozen" }), OWNER, MINT(), null)]);
  assert.strictEqual(tt.emptyRent, BigInt(2 * RENT)); assert.strictEqual(tt.emptyCount, 2); assert.strictEqual(tt.dustCount, 1);
});

console.log("dust sweeper: " + n + " checks passed");
