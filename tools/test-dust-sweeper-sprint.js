#!/usr/bin/env node
// Sprint checks for the Dust Sweeper core: week 2 (empty Token-2022 accounts that hold withheld transfer fees can be closed
// after a harvest, no burn) and week 3 (scan summary, read-only share link). Run: node tools/test-dust-sweeper-sprint.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const C = require(path.join(ROOT, "assets", "dust-sweeper", "dust-core.js"));
const T = C.PROGRAMS.TOKEN, T22 = C.PROGRAMS.TOKEN_2022;
const OWNER = "4FKmvkex9teGFX8Vz1Ki7K2CBtWnZHBySDSqxcxMcDfL";
const SALES = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";
const OTHER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const BH = "7aYh72ABUzY1Kv7SYcnZheqWxv9PBhk6RJv2y5fMZJEX";
const RENT = 2039280;
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error("FAIL: " + name); throw e; } };

function addr(i) { const b = new Uint8Array(32); b[0] = 7; b[1] = i & 255; b[2] = (i >> 8) & 255; return C.b58encode(b); }
function acct(o) {
  o = Object.assign({ i: 1, program: T, owner: OWNER, mint: null, amount: "0", decimals: 6, state: "initialized", lamports: RENT }, o);
  const info = { mint: o.mint || addr(1000 + o.i), owner: o.owner, state: o.state, tokenAmount: { amount: o.amount, decimals: o.decimals } };
  if (o.closeAuthority) info.closeAuthority = o.closeAuthority;
  if (o.delegate) { info.delegate = o.delegate; info.delegatedAmount = { amount: "0", decimals: o.decimals }; }
  if (o.extensions) info.extensions = o.extensions;
  return { pubkey: o.pubkey || addr(o.i), account: { lamports: o.lamports, owner: o.program, data: { parsed: { type: "account", info } } } };
}
const MINT = (o) => Object.assign({ decimals: 6, supply: "1000000000", nonTransferable: false, paused: false, edition: false, name: "", symbol: "" }, o || {});
const FEE_EXT = (w) => ({ extension: "transferFeeAmount", state: { withheldAmount: w } });
const cls = (o) => C.classify(acct(o), OWNER, MINT(), null);
const H = (i, o) => cls(Object.assign({ i, program: T22, lamports: 2100000, extensions: [FEE_EXT(25)] }, o || {}));   // needs a harvest
const E = (i, l) => cls({ i, lamports: l || RENT });
function tamper(tx, items, fee, mutate) {
  const d = C.decodeMessage(tx.message);
  const ixs = d.instructions.map((ix) => ({ programId: ix.programId, keys: ix.accounts.map((a) => Object.assign({}, a)), data: Uint8Array.from(ix.data) }));
  mutate(ixs);
  return () => C.verifyMessage(C.compileMessage(OWNER, ixs, BH), { owner: OWNER, items, fee });
}
const ixsOf = (tx) => C.decodeMessage(tx.message).instructions;
const isHarvest = (ix) => ix.programId === T22 && ix.data.length === 2 && ix.data[0] === 26 && ix.data[1] === 4;

// ================= week 2: empty accounts that need no burn =================
// Each case below is one kind of empty account. "Closable" cases need no extra instruction; the harvest case needs one.
const CLOSABLE = {
  "plain empty SPL account": {},
  "empty Token-2022 account": { program: T22 },
  "empty account, delegate set (delegated amount 0)": { delegate: OTHER },
  "empty account, close authority is the owner": { closeAuthority: OWNER },
  "Token-2022 immutableOwner": { program: T22, extensions: [{ extension: "immutableOwner" }] },
  "Token-2022 memoTransfer": { program: T22, extensions: [{ extension: "memoTransfer", state: { requireIncomingTransferMemos: true } }] },
  "Token-2022 cpiGuard": { program: T22, extensions: [{ extension: "cpiGuard", state: { lockCpi: true } }] },
  "Token-2022 transferHookAccount": { program: T22, extensions: [{ extension: "transferHookAccount", state: { transferring: false } }] },
  "Token-2022 pausableAccount": { program: T22, extensions: [{ extension: "pausableAccount" }] },
  "Token-2022 nonTransferableAccount (empty)": { program: T22, extensions: [{ extension: "nonTransferableAccount" }] },
  "Token-2022 transferFeeAmount with 0 withheld": { program: T22, extensions: [FEE_EXT(0)] }
};
Object.keys(CLOSABLE).forEach((name) => t("closable, no extra step: " + name, () => {
  const it = cls(CLOSABLE[name]);
  assert.ok(it.closable && it.preselect && !it.needsHarvest && !it.needsBurn, name);
  const tx = C.buildTx([it], OWNER, BH, 5000000n);
  assert.ok(ixsOf(tx).every((ix) => !isHarvest(ix)), "no harvest instruction");
  assert.strictEqual(C.verifyMessage(tx.message, { owner: OWNER, items: [it], fee: tx.fee.fee }).closes, 1);
}));
const REFUSED = {
  "frozen": [{ state: "frozen" }, /Frozen/],
  "another address holds the close authority": [{ closeAuthority: OTHER }, /close authority/],
  "confidential transfer account": [{ program: T22, extensions: [{ extension: "confidentialTransferAccount", state: {} }] }, /confidential/],
  "unknown Token-2022 extension": [{ program: T22, extensions: [{ extension: "somethingNew" }] }, /somethingNew/],
  "withheld fees AND a balance": [{ program: T22, amount: "9", extensions: [FEE_EXT(25)] }, /withheld/],
  "withheld fees on a plain SPL account (cannot exist)": [{ program: T, extensions: [FEE_EXT(25)] }, /withheld/],
  "someone else's account": [{ owner: OTHER }, /another wallet/]
};
Object.keys(REFUSED).forEach((name) => t("still refused: " + name, () => {
  const it = cls(REFUSED[name][0]);
  assert.ok(!it.closable && !it.needsHarvest && REFUSED[name][1].test(it.disabledReason), name + ": " + it.disabledReason);
  assert.throws(() => C.buildTx([it], OWNER, BH, 5000000n), /refused|can't be closed/);
}));

t("NEW: empty Token-2022 account with withheld fees is closable after a harvest, never pre-ticked", () => {
  const it = H(1);
  assert.strictEqual(it.group, "empty");
  assert.ok(it.closable && it.needsHarvest && !it.preselect && !it.needsBurn && it.feeBase);
  assert.strictEqual(it.withheld, 25n);
  assert.ok(/withheld transfer fees/.test(it.note) && /not to you, and not to us/.test(it.note), it.note);
  assert.deepStrictEqual(C.defaultSelection([it, E(2)]), { [addr(2)]: true });   // only the plain empty account is pre-ticked
});
t("NEW: harvest accounts show in the empty group of the totals and need no burn", () => {
  const it = H(1), tx = C.buildTx([it], OWNER, BH, 5000000n);
  assert.strictEqual(tx.fee.feeBase, 2100000n); assert.strictEqual(tx.fee.fee, 105000n);     // the same 5% rule
});
t("NEW: the built message is harvest, then close, then the fee transfer", () => {
  const it = H(1), tx = C.buildTx([it], OWNER, BH, 5000000n), ixs = ixsOf(tx);
  assert.strictEqual(ixs.length, 3);
  assert.ok(isHarvest(ixs[0]));
  assert.deepStrictEqual(ixs[0].accounts.map((a) => [a.pubkey, a.isSigner, a.isWritable]), [[it.mint, false, true], [it.pubkey, false, true]]);
  assert.strictEqual(ixs[1].programId, T22); assert.deepStrictEqual(Array.from(ixs[1].data), [9]);
  assert.strictEqual(ixs[2].programId, C.PROGRAMS.SYSTEM);
  assert.strictEqual(C.verifyMessage(tx.message, { owner: OWNER, items: [it], fee: tx.fee.fee }).harvests, 1);
  assert.ok(C.sameExceptBlockhash(tx.message, C.buildTx([it], OWNER, "8cj9LrS6W2jN4d2n3q3fWZ1FVbm8M1uXyZk8dPpKLq3D", 5000000n).message));
});
t("NEW: two accounts of one token share one harvest instruction; two tokens get one each", () => {
  const mint = addr(4000), a = H(1, { mint }), b = H(2, { mint }), c = H(3);
  const one = ixsOf(C.buildTx([a, b], OWNER, BH, 5000000n)).filter(isHarvest);
  assert.strictEqual(one.length, 1); assert.deepStrictEqual(one[0].accounts.map((x) => x.pubkey), [mint, a.pubkey, b.pubkey]);
  const two = ixsOf(C.buildTx([a, c], OWNER, BH, 5000000n)).filter(isHarvest);
  assert.strictEqual(two.length, 2);
});
t("NEW: a mix of plain and harvest accounts builds and verifies; plain accounts are not harvested", () => {
  const items = [E(1), H(2), E(3), H(4)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  const hv = ixsOf(tx).filter(isHarvest);
  assert.strictEqual(hv.length, 2);
  hv.forEach((ix) => ix.accounts.slice(1).forEach((a) => assert.ok([addr(2), addr(4)].includes(a.pubkey))));
  assert.strictEqual(C.verifyMessage(tx.message, { owner: OWNER, items, fee: tx.fee.fee }).closes, 4);
});
t("NEW: packing counts the harvest instruction (every packed group fits the budget and verifies)", () => {
  const items = []; for (let i = 1; i <= 40; i++) items.push(i % 2 ? H(i) : E(i));
  const groups = C.pack(items, OWNER);
  assert.ok(groups.length >= 3);
  groups.forEach((g) => { const tx = C.buildTx(g, OWNER, BH, 5000000n); assert.ok(tx.size <= C.TX_SIZE_BUDGET + 64, "size " + tx.size); });
  assert.strictEqual(groups.reduce((s, g) => s + g.length, 0), 40);
});
t("NEW allow-list: a harvest on an account that was not chosen is refused", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].keys[1].pubkey = addr(77); }), /not chosen or has no withheld/);
});
t("NEW allow-list: a harvest on a plain empty account is refused (only accounts with withheld fees)", () => {
  const items = [E(1), H(2)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].keys.push({ pubkey: addr(1), isSigner: false, isWritable: true }); }), /not chosen or has no withheld/);
});
t("NEW allow-list: a close without its harvest is refused", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs.splice(0, 1); }), /harvested before it is closed/);
});
t("NEW allow-list: the harvest must come before the close", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { const h = ixs.shift(); ixs.splice(1, 0, h); }), /harvested before it is closed|harvest repeated or after/);
});
t("NEW allow-list: the same account harvested twice is refused", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].keys.push(Object.assign({}, ixs[0].keys[1])); }), /harvest repeated/);
});
t("NEW allow-list: the harvest mint must be the account's own mint", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].keys[0].pubkey = OTHER; }), /not chosen or has no withheld/);
});
t("NEW allow-list: a signer or read-only flag on the harvest accounts is refused", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].keys[0].isSigner = true; }), /unexpected flags|only the owner may sign/);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].keys[0].isWritable = false; }), /unexpected flags/);
  // (a source flag cannot differ from its close instruction: a message merges flags per account, so only the mint can be checked alone)
});
t("NEW allow-list: only HarvestWithheldTokensToMint is allowed from the transfer-fee extension (not withdraw or set-fee)", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  [3, 2, 1, 0, 5].forEach((sub) => assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].data = Uint8Array.of(26, sub); }), /not closeAccount|not chosen/, "sub " + sub));
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].data = Uint8Array.of(26, 4, 0); }), /not closeAccount|not chosen/);
});
t("NEW allow-list: the harvest instruction is Token-2022 only; the same bytes on the SPL Token program are refused", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].programId = T; }), /not chosen|not closeAccount/);
});
t("NEW allow-list: burn is still refused when a harvest is present", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs.splice(2, 0, { programId: T22, keys: [{ pubkey: addr(1), isSigner: false, isWritable: true }, { pubkey: H(1).mint, isSigner: false, isWritable: true }, { pubkey: OWNER, isSigner: true, isWritable: false }], data: Uint8Array.of(15, 1, 0, 0, 0, 0, 0, 0, 0, 6) }); }), /burn instructions are not allowed/);
});
t("NEW allow-list: an extra writable account next to the harvest is refused", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[0].keys.push({ pubkey: OTHER, isSigner: false, isWritable: true }); }), /not chosen or has no withheld/);
});
t("NEW allow-list: a transfer to anyone else is still refused with a harvest present", () => {
  const items = [H(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[2].keys[1].pubkey = OTHER; }), /approved Sales/);
});
t("NEW: harvest accounts cannot be closed unless the row said so (flags flipped on a balance account still throw)", () => {
  const bal = cls({ program: T22, amount: "5", extensions: [FEE_EXT(25)] });
  bal.closable = true; bal.needsHarvest = true;
  assert.throws(() => C.buildTx([bal], OWNER, BH, 5000000n), /only closes empty token accounts/);
});

// ================= week 3: scan summary =================
t("scanSummary: counts every kind of row and agrees with the fee code", () => {
  const items = [E(1), E(2, 3000000), H(3), cls({ i: 4, amount: "9" }), cls({ i: 5, state: "frozen" }),
    cls({ i: 6, mint: C.NATIVE_MINT, amount: "50000", lamports: 2089280 }), cls({ i: 7, decimals: 0, amount: "1" })];
  const s = C.scanSummary(items, OWNER, 5000000n, 650240n);
  assert.strictEqual(s.found, 7); assert.strictEqual(s.empty, 3); assert.strictEqual(s.needHarvest, 1);
  assert.strictEqual(s.withTokens, 1); assert.strictEqual(s.other, 1); assert.strictEqual(s.wrappedSol, 1); assert.strictEqual(s.nfts, 1);
  const closable = items.filter((x) => x.closable), f = C.feeAcross(C.pack(closable, OWNER), 5000000n, 650240n);
  assert.strictEqual(s.gross, f.gross); assert.strictEqual(s.fee, f.fee); assert.strictEqual(s.net, f.net); assert.strictEqual(s.txCount, 1);
  assert.strictEqual(s.gross, BigInt(RENT) + 3000000n + 2100000n);
  assert.strictEqual(s.net + s.fee, s.gross);
  assert.strictEqual(s.fee, C.feeOnRent(s.gross));
});
t("scanSummary: nothing closable, and no fee claimed", () => {
  const s = C.scanSummary([cls({ i: 4, amount: "9" })], OWNER, 5000000n, 650240n);
  assert.strictEqual(s.empty, 0); assert.strictEqual(s.gross, 0n); assert.strictEqual(s.txCount, 0);
  assert.strictEqual(C.scanSummary([], OWNER, null, null).found, 0);
});
t("scanSummary: a waived fee is named as waived; many accounts need several transactions", () => {
  const w = C.scanSummary([E(1, 100)], OWNER, 0n, 650240n);       // fee rounds below the floor with an unfunded Sales account
  assert.strictEqual(w.fee, 0n);
  const big = []; for (let i = 1; i <= 40; i++) big.push(E(i));
  const s = C.scanSummary(big, OWNER, 5000000n, 650240n);
  assert.ok(s.txCount >= 3); assert.strictEqual(s.gross, BigInt(RENT) * 40n);
});
t("scanSummaryText: plain, says nothing was closed, no banned wording", () => {
  const s = C.scanSummary([E(1), E(2)], OWNER, 5000000n, 650240n), txt = C.scanSummaryText(s, "4FKm…cDfL");
  assert.ok(/nothing was closed/.test(txt) && /2 token accounts found; 2 empty and closable/.test(txt) && /you receive 0.003874632 SOL in 1 transaction\./.test(txt), txt);
  assert.ok(!/\b(safe|guaranteed|profit)\b/i.test(txt));
  assert.ok(/0.00407856 SOL recovered, SolWhale Labs fee 0.000203928 SOL \(5%\)/.test(txt), txt);
});

// ================= week 3: read-only share link =================
t("viewLink / parseViewHash round trip; the address stays after the #", () => {
  const link = C.viewLink("https://solwhalelabs.com/dust-sweeper/", OWNER);
  assert.strictEqual(link, "https://solwhalelabs.com/dust-sweeper/#view=" + OWNER);
  assert.ok(link.indexOf("?") === -1 && link.indexOf("#") > link.indexOf("/dust-sweeper/"));
  assert.strictEqual(C.parseViewHash("#view=" + OWNER), OWNER);
  assert.strictEqual(C.viewLink("https://solwhalelabs.com/dust-sweeper/?cluster=devnet#old", OWNER), "https://solwhalelabs.com/dust-sweeper/?cluster=devnet#view=" + OWNER);
});
t("parseViewHash accepts only #view=<valid address>", () => {
  ["", "#", "#view=", "#view=abc", "#view=0x" + "a".repeat(40), "#view=" + OWNER + "x", "#view=" + OWNER + "&scan=1", "view=" + OWNER, "#addr=" + OWNER, "#scan=" + OWNER, "#view=" + OWNER.toLowerCase(), "#view=" + "1".repeat(31) + "0", null, undefined].forEach((h) => assert.strictEqual(C.parseViewHash(h), null, String(h)));
  assert.throws(() => C.viewLink("https://x/", "not an address"), /not a Solana address/);
});

// ================= static wiring in the page code (browser behaviour is run in a real page in tools/ds-sprint-b e2e notes) =================
const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
const html = fs.readFileSync(path.join(ROOT, "dust-sweeper", "index.html"), "utf8");
t("a shared view is read-only in the page code: no build, test-run or sign path runs while state.shared is set", () => {
  assert.ok(/parseViewHash\(location\.hash\)/.test(app));
  assert.ok(/function checkAll\(\) \{\s*if \(state\.shared\) return;/.test(app), "checkAll must return first when shared");
  assert.ok(/function signAll\(\) \{\s*if \(state\.shared\) return;/.test(app), "signAll must return first when shared");
  assert.ok(/runScan\(shared, "preview", true\)/.test(app), "the link always scans in preview mode");
  assert.ok(/function renderSummary\(\) \{\s*if \(state\.shared\) \{ show\("ds-summary", false\)/.test(app), "the sign section is hidden in a shared view");
  assert.ok(/cb\.disabled = !it\.closable \|\| state\.shared/.test(app), "rows cannot be ticked in a shared view");
});
t("the share panel and summary exist in the page, hidden until a scan", () => {
  ["ds-share", "ds-share-url", "ds-share-copy", "ds-scan-summary", "ds-shared"].forEach((id) => assert.ok(new RegExp('id="' + id + '"[^>]*hidden|id="' + id + '"').test(html), id));
  assert.ok(/id="ds-share"[^>]*hidden/.test(html) && /id="ds-shared"[^>]*hidden/.test(html));
});
console.log("dust sweeper sprint: " + n + " checks passed");
