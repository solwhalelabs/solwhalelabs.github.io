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
t("empty account: closable, pre-selected, no burn, in the 5% fee base", () => {
  const it = C.classify(acct({}), OWNER, MINT(), null);
  assert.strictEqual(it.group, "empty"); assert.ok(it.closable && it.preselect && !it.needsBurn && it.feeBase);
});
t("S3: dust with known value <= $1: closable, NOT pre-selected, needs burn, in the fee base", () => {
  const it = C.classify(acct({ amount: "500000" }), OWNER, MINT(), 1); // 0.5 tokens at $1
  assert.strictEqual(it.group, "dust"); assert.ok(it.closable && !it.preselect && it.needsBurn && it.feeBase);
  assert.strictEqual(it.usd, 0.5);
});
t("S2: priced value over $1: never closable, with the reason", () => {
  const it = C.classify(acct({ amount: "1500000" }), OWNER, MINT(), 1);
  assert.strictEqual(it.group, "balance"); assert.ok(!it.closable && !it.preselect);
  assert.match(it.disabledReason, /This tool never burns tokens worth more than \$1/);
});
t("S2: the 991,212 USDC sample account is never closable or selectable", () => {
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const it = C.classify(acct({ i: 9, mint: usdc, amount: "991212000000" }), OWNER, MINT({ decimals: 6, symbol: "USDC" }), 1);
  assert.ok(!it.closable); assert.strictEqual(it.usd, 991212);
  assert.match(it.disabledReason, /^Worth about \$991212\.00\. This tool never burns tokens worth more than \$1/);
  assert.deepStrictEqual(C.defaultSelection([it]), {});
  assert.throws(() => C.buildTx([it], OWNER, BH, 5000000n));
});
t("S2: unknown value with a balance: closable only by its own tick (not pre-selected), needs a burn", () => {
  const it = C.classify(acct({ amount: "1500000" }), OWNER, MINT(), null);
  assert.strictEqual(it.group, "balance"); assert.ok(it.closable && !it.preselect && it.needsBurn); assert.strictEqual(it.usd, null);
});
// ---------- F2: widely held mints never burn above $1; no price, no burn ----------
const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const MSOL = "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So";
t("F2: PYUSD is a $1 stablecoin; 5,000 PYUSD is refused with 'Worth about $5000.00'", () => {
  assert.strictEqual(C.USD_STABLES[PYUSD], "PYUSD");
  assert.strictEqual(R.priceFor(PYUSD, "mainnet", 150), 1);
  for (const passed of [1, null, 0, 0.0001]) {          // the caller's price is ignored for a stablecoin
    const it = C.classify(acct({ i: 700, program: T22, mint: PYUSD, amount: "5000000000" }), OWNER, MINT({ symbol: "PYUSD" }), passed);
    assert.ok(!it.closable, "passed " + passed); assert.strictEqual(it.usd, 5000);
    assert.match(it.disabledReason, /^Worth about \$5000\.00\. This tool never burns tokens worth more than \$1/);
  }
  const dust = C.classify(acct({ i: 701, program: T22, mint: PYUSD, amount: "400000" }), OWNER, MINT({ symbol: "PYUSD" }), null);
  assert.ok(dust.closable && dust.group === "dust" && dust.usd === 0.4, "0.4 PYUSD is dust");
});
t("F2: an unpriced widely held token (JUP) is never burnable, even 0.000001 of it", () => {
  assert.strictEqual(R.priceFor(JUP, "mainnet", 150), null);
  for (const amount of ["1", "1000000", "5000000000"]) {
    const it = C.classify(acct({ i: 702, mint: JUP, amount }), OWNER, MINT({ symbol: "JUP" }), null);
    assert.ok(!it.closable && it.group === "balance", amount);
    assert.match(it.disabledReason, /^JUP is a widely traded token and this page has no price for it, so this tool won't burn it\./);
  }
});
t("F2: mSOL is priced from SOL (x1.5 upper bound): 0.001 mSOL at $150 = up to $0.23 (dust), 1 mSOL refused, no SOL price refused", () => {
  assert.strictEqual(R.priceFor(MSOL, "mainnet", 150), 225);
  assert.strictEqual(R.priceFor(MSOL, "mainnet", null), null);
  assert.strictEqual(R.priceFor(MSOL, "devnet", 150), null);
  const small = C.classify(acct({ i: 703, mint: MSOL, amount: "1000000", decimals: 9 }), OWNER, MINT({ decimals: 9, symbol: "mSOL" }), R.priceFor(MSOL, "mainnet", 150));
  assert.ok(small.closable && small.group === "dust" && small.usdIsCap); assert.ok(Math.abs(small.usd - 0.225) < 1e-9);
  const big = C.classify(acct({ i: 704, mint: MSOL, amount: "1000000000", decimals: 9 }), OWNER, MINT({ decimals: 9, symbol: "mSOL" }), R.priceFor(MSOL, "mainnet", 150));
  assert.ok(!big.closable); assert.match(big.disabledReason, /^Worth up to about \$225\.00\. This tool never burns/);
  const nop = C.classify(acct({ i: 705, mint: MSOL, amount: "1000", decimals: 9 }), OWNER, MINT({ decimals: 9, symbol: "mSOL" }), null);
  assert.ok(!nop.closable); assert.match(nop.disabledReason, /^mSOL is a widely traded token and this page has no price for it/);
});
t("F2: every entry of the common list is covered: never burnable above $1, never burnable without a price", () => {
  assert.strictEqual(C.COMMON_MINTS.length, 19); assert.strictEqual(R.COMMON_MINTS, C.COMMON_MINTS);
  for (const [mint, sym] of C.COMMON_MINTS) {
    if (mint === C.NATIVE_MINT) continue;
    const price = R.priceFor(mint, "mainnet", 150);
    const big = C.classify(acct({ i: 710, mint, amount: "2000000000" }), OWNER, MINT({ symbol: sym }), price);   // 2,000 tokens
    assert.ok(!big.closable, sym + " 2,000 must be refused");
    const none = C.classify(acct({ i: 711, mint, amount: "1" }), OWNER, MINT({ symbol: sym }), null);
    assert.strictEqual(none.closable, !!C.USD_STABLES[mint], sym + " with no price: only a stablecoin dust amount can burn");
  }
});

// ---------- F4: buildTx works the $1 rule out again and ignores the row's flags ----------
t("F4: 991,212 USDC with the row flags flipped (closable, dust, usd 0.5, price null) still throws in buildTx", () => {
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const it = C.classify(acct({ i: 720, mint: usdc, amount: "991212000000" }), OWNER, MINT({ symbol: "USDC" }), 1);
  Object.assign(it, { closable: true, group: "dust", usd: 0.5, unitUsd: null, needsBurn: true, disabledReason: null });
  assert.throws(() => C.buildTx([it], OWNER, BH, 5000000n, 650240n, 150), /refused: worth about \$991212\.00; this tool never burns tokens worth more than \$1/);
  Object.assign(it, { needsBurn: false, feeBase: false });   // even when the row claims no burn is needed
  assert.throws(() => C.buildTx([it], OWNER, BH, 5000000n, 650240n, 150), /refused: worth about \$991212/);
});
t("F4: buildTx refuses unpriced common tokens and over-$1 LSTs whatever the row says; allows real dust", () => {
  const jup = C.classify(acct({ i: 721, mint: JUP, amount: "1" }), OWNER, MINT({ symbol: "JUP" }), null);
  Object.assign(jup, { closable: true, group: "dust", unitUsd: 0.000001, usd: 0 });
  assert.throws(() => C.buildTx([jup], OWNER, BH, 5000000n, 650240n, 150), /refused: JUP is a widely traded token with no price read/);
  const ms = C.classify(acct({ i: 722, mint: MSOL, amount: "1000000000", decimals: 9 }), OWNER, MINT({ decimals: 9, symbol: "mSOL" }), 225);
  Object.assign(ms, { closable: true, unitUsd: 0 });
  assert.throws(() => C.buildTx([ms], OWNER, BH, 5000000n, 650240n, 150), /refused: worth about \$225\.00/);
  assert.throws(() => C.buildTx([ms], OWNER, BH, 5000000n, 650240n, null), /no price read/);
  const ok = C.classify(acct({ i: 723, mint: MSOL, amount: "1000000", decimals: 9 }), OWNER, MINT({ decimals: 9, symbol: "mSOL" }), 225);
  assert.ok(ok.closable); assert.ok(C.buildTx([ok], OWNER, BH, 5000000n, 650240n, 150).message);
  const usdc = C.classify(acct({ i: 724, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "500000" }), OWNER, MINT({ symbol: "USDC" }), 1);
  assert.ok(C.buildTx([usdc], OWNER, BH, 5000000n, 650240n, null).message, "0.5 USDC builds even with no SOL price");
  const unk = C.classify(acct({ i: 725, amount: "1500000" }), OWNER, MINT(), null);   // unknown, non-common: allowed by its own tick
  assert.ok(C.buildTx([unk], OWNER, BH, 5000000n, 650240n, 150).message);
  Object.assign(unk, { unitUsd: 10 });                                              // a known price over $1 on a non-common row
  assert.throws(() => C.buildTx([unk], OWNER, BH, 5000000n, 650240n, 150), /refused: worth about \$15\.00/);
});
t("F4: the app passes the scan's SOL price to every buildTx call", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const calls = app.match(/C\.buildTx\([^;]*\)/g) || [];
  assert.strictEqual(calls.length, 2); calls.forEach((c) => assert.ok(/state\.scan\.solUsd\)$/.test(c), c));
});

// ---------- F1: the burn warning lists each burn, and the confirmation is for one exact set ----------
t("F1: burnList gives symbol (or 'Unknown token'), short mint and the exact amount for every burn, nothing else", () => {
  const e = C.classify(acct({ i: 730 }), OWNER, MINT(), null);                                              // empty: no burn
  const d = C.classify(acct({ i: 731, amount: "123456" }), OWNER, MINT({ symbol: "DUSTY" }), 1);            // 0.123456 DUSTY
  const u = C.classify(acct({ i: 732, amount: "1500000000", decimals: 9 }), OWNER, MINT({ decimals: 9 }), null); // no symbol
  const l = C.burnList([e, d, u]);
  assert.strictEqual(l.length, 2);
  assert.deepStrictEqual(l[0], { pubkey: d.pubkey, symbol: "DUSTY", mint: d.mint.slice(0, 4) + "\u2026" + d.mint.slice(-4), amount: "0.123456" });
  assert.strictEqual(l[1].symbol, "Unknown token"); assert.strictEqual(l[1].amount, "1.5");
});
t("F1: burnSetKey changes when a burn is added or removed, not with empty rows or order", () => {
  const e = C.classify(acct({ i: 733 }), OWNER, MINT(), null);
  const a = C.classify(acct({ i: 734, amount: "100" }), OWNER, MINT(), 1), b = C.classify(acct({ i: 735, amount: "100" }), OWNER, MINT(), 1);
  assert.strictEqual(C.burnSetKey([e]), "");
  assert.strictEqual(C.burnSetKey([a, e]), C.burnSetKey([e, a]));
  assert.notStrictEqual(C.burnSetKey([a]), C.burnSetKey([a, b]));
  assert.strictEqual(C.burnSetKey([b, a]), C.burnSetKey([a, b]));
});
t("Hardening 1: the confirm key covers account + mint + raw amount (a rescan with a new amount clears the box)", () => {
  const a = C.classify(acct({ i: 750, amount: "100" }), OWNER, MINT(), 1);
  const sameAcctNewAmount = C.classify(acct({ i: 750, amount: "101" }), OWNER, MINT(), 1);
  const sameAcctNewMint = C.classify(acct({ i: 750, amount: "100", mint: addr(1999) }), OWNER, MINT(), 1);
  assert.strictEqual(a.pubkey, sameAcctNewAmount.pubkey);
  assert.strictEqual(C.burnSetKey([a]), a.pubkey + ":" + a.mint + ":100");
  assert.notStrictEqual(C.burnSetKey([a]), C.burnSetKey([sameAcctNewAmount]));
  assert.notStrictEqual(C.burnSetKey([a]), C.burnSetKey([sameAcctNewMint]));
  assert.strictEqual(C.burnSetKey([a]), C.burnSetKey([C.classify(acct({ i: 750, amount: "100" }), OWNER, MINT(), 1)]), "identical rescan: same key");
  // the app's gate: an acknowledgement given for the old amount does not cover the new one
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const gate = app.match(/function burnConfirmed\(\) \{([^\n]*)\}/)[1];
  const ok = (sel, ack, ticked) => new Function("C", "selected", "$", "state", gate)(C, () => sel, () => ({ checked: ticked }), { burnAckKey: ack });
  assert.strictEqual(ok([a], C.burnSetKey([a]), true), true);
  assert.strictEqual(ok([sameAcctNewAmount], C.burnSetKey([a]), true), false);
  assert.strictEqual(ok([a], C.burnSetKey([a]), false), false);
});
t("Hardening 2: a well-known symbol on another mint reads '(not the real X)' in the row and in the burn warning", () => {
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const fake = C.classify(acct({ i: 760, amount: "42000000" }), OWNER, MINT({ symbol: "USDC", name: "USD Coin" }), null);
  const fakeLower = C.classify(acct({ i: 761, amount: "1" }), OWNER, MINT({ symbol: "bonk" }), null);
  const fakeSol = C.classify(acct({ i: 762, amount: "1" }), OWNER, MINT({ symbol: "SOL" }), null);
  const fakePy = C.classify(acct({ i: 763, program: T22, amount: "1" }), OWNER, MINT({ symbol: "PYUSD" }), null);
  const real = C.classify(acct({ i: 764, mint: USDC, amount: "500000" }), OWNER, MINT({ symbol: "USDC" }), 1);
  const plain = C.classify(acct({ i: 765, amount: "1" }), OWNER, MINT({ symbol: "LEFT" }), null);
  assert.strictEqual(C.displaySymbol(fake), "USDC (not the real USDC)");
  assert.strictEqual(C.displaySymbol(fakeLower), "bonk (not the real Bonk)");
  assert.strictEqual(C.displaySymbol(fakeSol), "SOL (not the real SOL)");
  assert.strictEqual(C.displaySymbol(fakePy), "PYUSD (not the real PYUSD)");
  assert.strictEqual(C.displaySymbol(real), "USDC");
  assert.strictEqual(C.displaySymbol(plain), "LEFT");
  assert.ok(fake.closable && fake.usd === null, "a lookalike is still an unknown token, never priced as the real one");
  assert.deepStrictEqual(C.burnList([fake, real, plain]).map((b) => b.symbol), ["USDC (not the real USDC)", "USDC", "LEFT"]);
  // every common-list symbol is covered
  for (const [mint, sym] of C.COMMON_MINTS) {
    const it = C.classify(acct({ i: 766, amount: "1" }), OWNER, MINT({ symbol: sym }), null);
    assert.strictEqual(C.displaySymbol(it), sym + " (not the real " + sym + ")", sym);
    assert.strictEqual(C.displaySymbol({ symbol: sym, mint }), sym);
  }
  // the row renders the tagged name
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const body = app.slice(app.indexOf("function row(it)"), app.indexOf("function selected()"));
  const made = [];
  const el = (tag, cls, text) => { const o = { tag, className: cls, textContent: text || "", children: [], appendChild(c) { this.children.push(c); return c; }, addEventListener() {} }; made.push(o); return o; };
  const row = new Function("el", "state", "C", "short", "sol", body + "; return row;")(el, { sel: {} }, C, (a) => a.slice(0, 4), (l) => String(l));
  row(fake); assert.strictEqual(made.find((o) => o.className === "ds-row-name").textContent, "USDC (not the real USDC)");
});
t("F1: the app clears the confirmation on any change of the burn set and gates Check and Sign on it", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  // renderSummary (run after every tick, untick, Tick all and scan) re-keys the warning first
  const rs = app.slice(app.indexOf("function renderSummary"), app.indexOf("// ---- build + simulate"));
  assert.ok(rs.indexOf("renderBurnWarn(items)") > 0 && rs.indexOf("renderBurnWarn(items)") < rs.indexOf("$(\"ds-check\")"));
  const rw = app.slice(app.indexOf("function renderBurnWarn"), app.indexOf("function renderSummary"));
  assert.ok(/if \(key !== state\.burnKey\) \{ state\.burnKey = key; state\.burnOk = false; state\.burnAckKey = null; \$\("ds-burn-ok"\)\.checked = false; \}/.test(rw));
  assert.ok(app.includes('state.burnAckKey = on ? C.burnSetKey(selected()) : null'));
  assert.ok(app.includes('return !k || ($("ds-burn-ok").checked && state.burnAckKey === k);'));
  assert.ok(app.includes("btn.disabled = !burnConfirmed();"));
  const ca = app.slice(app.indexOf("function checkAll"), app.indexOf("function renderSim"));
  assert.ok(ca.includes("if (!burnConfirmed()) return;"));
  const sa = app.slice(app.indexOf("function signAll"));
  assert.ok(sa.indexOf("if (!burnConfirmed())") > 0 && sa.indexOf("if (!burnConfirmed())") < sa.indexOf("W.signAndSend"));
  // every selection change goes through render() -> renderSummary(); a rescan resets the key
  assert.ok(app.includes('state.burnKey = ""; state.burnAckKey = null; $("ds-burn-ok").checked = false;'));
  const tickAll = app.slice(app.indexOf('"Tick all"'), app.indexOf("var ul = el(\"ul\", \"ds-rows\")"));
  assert.ok(tickAll.includes("render();"));
});

t("L1: the burn list is never height-capped or scrolled; the heading carries the count", () => {
  const css = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-sweeper.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = css.split("}").map((r) => r.split("{")).filter((r) => r.length === 2);
  const warnRules = rules.filter(([sel]) => /ds-burn|ds-warn|#ds-results|ds-section/.test(sel));
  assert.ok(warnRules.some(([sel]) => /\.ds-burn-list/.test(sel)));
  for (const [sel, body] of warnRules) assert.ok(!/max-height|overflow(-y)?\s*:\s*(auto|scroll|hidden|clip)|height\s*:/.test(body), "capped/clipping rule: " + sel.trim());
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const rw = app.slice(app.indexOf("function renderBurnWarn"), app.indexOf("function renderSummary"));
  const head = (n) => new Function("list", 'return ' + rw.match(/\$\("ds-burn-h"\)\.textContent = ([^;]+);/)[1])({ length: n });
  assert.strictEqual(head(1), "This token will be burned:");
  assert.strictEqual(head(4), "These 4 tokens will be burned:");
  assert.strictEqual(head(12), "These 12 tokens will be burned:");
});
t("refused rows show no 'returns ... SOL' figure; closable rows do", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const body = app.slice(app.indexOf("function row(it)"), app.indexOf("function selected()"));
  const made = [];
  const el = (tag, cls, text) => { const o = { tag, className: cls, textContent: text || "", children: [], appendChild(c) { this.children.push(c); return c; }, addEventListener() {} }; made.push(o); return o; };
  const row = new Function("el", "state", "C", "short", "sol", body + "; return row;")(el, { sel: {} }, C, (a) => a.slice(0, 4), (l) => String(l) + " lamports");
  const usdc = C.classify(acct({ i: 740, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", amount: "991212000000" }), OWNER, MINT({ symbol: "USDC" }), 1);
  const pyusd = C.classify(acct({ i: 741, program: T22, mint: PYUSD, amount: "5000000000" }), OWNER, MINT({ symbol: "PYUSD" }), 1);
  const dust = C.classify(acct({ i: 742, amount: "500000" }), OWNER, MINT({ symbol: "D" }), 1);
  const meta = (it) => { made.length = 0; row(it); return made.find((o) => o.className === "ds-row-meta").textContent; };
  assert.strictEqual(meta(usdc), "991212 USDC \u00b7 $991212.00");
  assert.strictEqual(meta(pyusd), "5000 PYUSD \u00b7 $5000.00");
  assert.match(meta(dust), /returns 2039280 lamports after burn$/);
});
t("S2: no 'Tick all' on burn groups (dust, balance)", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  assert.ok(app.includes('if (g[0] !== "dust" && g[0] !== "balance" && rows.some(function (r) { return r.closable; }))'));
});
t("Safety F1: a previewed address arrives only in #addr= and is cleared from the URL at once; no ?addr= reader", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const hero = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "hero-scan.js"), "utf8");
  assert.ok(app.includes("var qa = /^#addr=([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(location.hash);"));
  const i = app.indexOf("if (qa) {"), j = app.indexOf("history.replaceState(null, \"\", location.pathname + location.search)");
  assert.ok(i > 0 && j > i && j < app.indexOf("preview();", i), "cleared before the preview runs");
  for (const src of [app, hero]) assert.ok(!/[?&]addr=/.test(src.replace(/\/\/.*$/gm, "")), "no addr= in a query string");
  assert.ok(!/console\.(log|info|debug|warn)\([^)]*addr/i.test(app + hero), "the address is never logged");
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
t("wrapped SOL: no burn, rent in the fee base; pre-selected only when empty", () => {
  const w = C.classify(acct({ mint: C.NATIVE_MINT, isNative: true, amount: "47960720", decimals: 9, lamports: 50000000 }), OWNER, MINT({ decimals: 9 }), 150);
  assert.strictEqual(w.group, "wsol"); assert.ok(w.closable && !w.needsBurn && w.feeBase && !w.preselect);
  const e = C.classify(acct({ mint: C.NATIVE_MINT, isNative: true, amount: "0", decimals: 9 }), OWNER, MINT({ decimals: 9 }), 150);
  assert.ok(e.preselect);
});
t("defaultSelection picks only closable pre-selected rows", () => {
  const items = [C.classify(acct({ i: 1 }), OWNER, MINT(), null), C.classify(acct({ i: 2, amount: "9" }), OWNER, MINT(), null), C.classify(acct({ i: 3, state: "frozen" }), OWNER, MINT(), null)];
  assert.deepStrictEqual(Object.keys(C.defaultSelection(items)), [addr(1)]);
});
t("S3: defaultSelection never includes a burn (dust, unknown value, priced over $1)", () => {
  const items = [C.classify(acct({ i: 1 }), OWNER, MINT(), null), C.classify(acct({ i: 2, amount: "500000" }), OWNER, MINT(), 1),
    C.classify(acct({ i: 3, amount: "500000" }), OWNER, MINT(), null), C.classify(acct({ i: 4, amount: "5000000" }), OWNER, MINT(), 1)];
  const sel = C.defaultSelection(items);
  assert.deepStrictEqual(Object.keys(sel), [addr(1)]);
  assert.ok(items.every((it) => !(it.needsBurn && it.preselect)));
});

// ---------- fee math ----------
const E = (i, l) => C.classify(acct({ i, lamports: l || RENT }), OWNER, MINT(), null);
const Dt = (i, l) => C.classify(acct({ i, amount: "100000", lamports: l || RENT }), OWNER, MINT(), 1);
const WS = (i, l) => C.classify(acct({ i, mint: C.NATIVE_MINT, isNative: true, amount: "1000", decimals: 9, lamports: l }), OWNER, MINT({ decimals: 9 }), null);
// 5% fee rule (CEO-locked, owner-approved): fee = floor(5% of the rent lamports the closed accounts return), same tx as the closes.
t("fee constants: one rule, 5% (500 bps) of 10,000", () => {
  assert.strictEqual(C.FEE_BPS, 500n); assert.strictEqual(C.BPS, 10000n);
  assert.strictEqual(C.FEE_BPS_DUST, undefined); assert.strictEqual(C.FEE_BPS_EMPTY, undefined);
});
t("3 empty accounts x 2,039,280 lamports -> fee 305,892, user receives 5,811,948", () => {
  const f = C.feeFor([E(1), E(2), E(3)], 5000000n);
  assert.strictEqual(f.gross, 6117840n); assert.strictEqual(f.feeBase, 6117840n);
  assert.strictEqual(f.fee, 305892n); assert.strictEqual(f.net, 5811948n); assert.strictEqual(f.skipped, null);
  assert.strictEqual(f.fee + f.net, f.gross, "fee + user share = everything returned");
});
t("3 empty accounts at today's 1,488,440 lamports -> fee 223,266, user receives 4,242,054", () => {
  const f = C.feeFor([E(1, 1488440), E(2, 1488440), E(3, 1488440)], 100000000n, 650240n);
  assert.strictEqual(f.gross, 4465320n); assert.strictEqual(f.fee, 223266n); assert.strictEqual(f.net, 4242054n);
});
t("Token-2022 rent amounts: each account's own lamports are read (2,074,080 and 2,157,600), fee on the sum", () => {
  const T22a = C.classify(acct({ i: 1, program: T22, lamports: 2074080 }), OWNER, MINT(), null);
  const T22b = C.classify(acct({ i: 2, program: T22, lamports: 2157600 }), OWNER, MINT(), null);
  assert.ok(T22a.closable && T22b.closable);
  const f = C.feeFor([T22a, E(3), T22b], 5000000n);
  assert.strictEqual(f.gross, 2074080n + 2039280n + 2157600n); assert.strictEqual(f.gross, 6270960n);
  assert.strictEqual(f.fee, 313548n); assert.strictEqual(f.net, 5957412n);      // 6270960 * 5% = 313548.0
  assert.strictEqual(C.feeOnRent(2074080n), 103704n);
});
t("rounding is floor to integer lamports, never up", () => {
  assert.strictEqual(C.feeOnRent(2039280n), 101964n);    // exact
  assert.strictEqual(C.feeOnRent(2039281n), 101964n);    // 101964.05 -> 101964
  assert.strictEqual(C.feeOnRent(2039299n), 101964n);    // 101964.95 -> 101964
  assert.strictEqual(C.feeOnRent(2039300n), 101965n);
  assert.strictEqual(C.feeOnRent(19n), 0n); assert.strictEqual(C.feeOnRent(20n), 1n);
  const f = C.feeFor([E(1, 2039281), E(2, 2039298)], 5000000n);   // sum 4078579 * 5% = 203928.95 -> 203928
  assert.strictEqual(f.fee, 203928n); assert.strictEqual(f.net, 4078579n - 203928n);
});
t("fee rounds to 0 -> no fee instruction at all", () => {
  const f = C.feeFor([E(1, 19)], 5000000n); assert.strictEqual(f.fee, 0n); assert.strictEqual(f.net, 19n); assert.strictEqual(f.skipped, null);
  const tx = C.buildTx([E(1, 19)], OWNER, BH, 5000000n);
  const d = C.decodeMessage(tx.message);
  assert.ok(d.instructions.every((ix) => ix.programId !== C.PROGRAMS.SYSTEM), "no System transfer");
  assert.ok(!d.keys.includes(SALES), "Sales is not even in the account list");
});
t("dust accounts (burn and close) use the same 5% of their rent", () => {
  const f = C.feeFor([Dt(1), Dt(2)], 5000000n);
  assert.strictEqual(f.feeBase, BigInt(2 * RENT)); assert.strictEqual(f.fee, 203928n); // 4078560 * 5% = 203928
  assert.strictEqual(f.net, BigInt(2 * RENT) - 203928n);
});
t("mixed: empty + dust + wrapped SOL: 5% of rent only, the wrapped balance is never charged", () => {
  const f = C.feeFor([E(1), Dt(2, 2074080), WS(3, 50000000)], 5000000n);
  // WS: lamports 50,000,000 with 1000 wrapped (raw amount) -> rent part 49,999,000
  assert.strictEqual(f.feeBase, BigInt(RENT) + 2074080n + 49999000n);
  assert.strictEqual(f.fee, (BigInt(RENT) + 2074080n + 49999000n) * 5n / 100n);
  assert.strictEqual(f.gross, BigInt(RENT) + 2074080n + 50000000n);
  const e = C.classify(acct({ i: 4, mint: C.NATIVE_MINT, isNative: true, amount: "0", decimals: 9, lamports: RENT }), OWNER, MINT({ decimals: 9 }), null);
  assert.strictEqual(C.rentOf(e), BigInt(RENT));
  const big = C.classify(acct({ i: 5, mint: C.NATIVE_MINT, isNative: true, amount: "1000000000", decimals: 9, lamports: 1000000000 + RENT }), OWNER, MINT({ decimals: 9 }), null);
  assert.strictEqual(C.rentOf(big), BigInt(RENT), "1 wrapped SOL is not in the fee base");
  assert.strictEqual(C.feeFor([big], 5000000n).fee, 101964n);
});
t("split across transactions: each tx carries the fee for its own closes", () => {
  const items = []; for (let i = 1; i <= 40; i++) items.push(E(i));
  const groups = C.pack(items, OWNER);
  assert.ok(groups.length > 1, "40 accounts do not fit in one transaction");
  let total = 0n;
  groups.forEach((g) => {
    const tx = C.buildTx(g, OWNER, BH, 5000000n);
    const d = C.decodeMessage(tx.message);
    const transfers = d.instructions.filter((ix) => ix.programId === C.PROGRAMS.SYSTEM);
    assert.strictEqual(transfers.length, 1);
    assert.strictEqual(transfers[0].accounts[1].pubkey, SALES);
    assert.strictEqual(C.readU64le(transfers[0].data, 4), BigInt(g.length * RENT) * 5n / 100n);
    assert.strictEqual(d.instructions[d.instructions.length - 1].programId, C.PROGRAMS.SYSTEM, "fee comes after the closes");
    total += tx.fee.fee;
  });
  assert.strictEqual(total, BigInt(40 * RENT) * 5n / 100n);
});
t("Sales account at 0 SOL and the fee below 890,880 lamports: fee waived (safety net), never a failed transaction", () => {
  const f = C.feeFor([E(1), E(2)], 0n); assert.strictEqual(f.fee, 0n); assert.strictEqual(f.skipped, "fee-waived");
  assert.strictEqual(C.feeFor([E(1), E(2)], null).fee, 203928n, "unknown Sales balance keeps the fee");
  assert.strictEqual(C.feeFor([E(1), E(2)], 1n).fee, 203928n, "funded Sales keeps the fee");
});

// ---------- pre-sign preview split (plain line from the same fee math) ----------
t("preview split, empty-only: 5% of rent, one transaction", () => {
  const f = C.feeFor([E(1), E(2), E(3)], 5000000n);
  assert.strictEqual(f.fee, 305892n); assert.strictEqual(f.net, 5811948n);
  assert.strictEqual(C.previewSplit(f, 1),
    "You receive 0.005811948 SOL (95%) \u00b7 SolWhale fee 0.000305892 SOL (5%) \u00b7 one transaction");
});
t("preview split, dust-only: same 5% of rent, one transaction", () => {
  const f = C.feeFor([Dt(1), Dt(2)], 5000000n);
  assert.strictEqual(f.fee, 203928n); assert.strictEqual(f.net, 3874632n);
  assert.strictEqual(C.previewSplit(f, 1),
    "You receive 0.003874632 SOL (95%) \u00b7 SolWhale fee 0.000203928 SOL (5%) \u00b7 one transaction");
});
t("preview split, mixed empty + dust: 5% of combined rent, one transaction", () => {
  const f = C.feeFor([E(1), Dt(2)], 5000000n);
  assert.strictEqual(f.fee, 203928n); assert.strictEqual(f.net, 3874632n);
  assert.strictEqual(C.previewSplit(f, 1),
    "You receive 0.003874632 SOL (95%) \u00b7 SolWhale fee 0.000203928 SOL (5%) \u00b7 one transaction");
});
t("preview split, mixed with wrapped SOL: 5% is of reclaimed rent only", () => {
  const f = C.feeFor([E(1), Dt(2, 2074080), WS(3, 50000000)], 5000000n);
  assert.strictEqual(f.fee, 2705618n); assert.strictEqual(f.net, 51407742n);
  assert.strictEqual(C.previewSplit(f, 1),
    "You receive 0.051407742 SOL (your wrapped SOL in full plus 95% of reclaimed rent) \u00b7 SolWhale fee 0.002705618 SOL (5% of reclaimed rent) \u00b7 one transaction");
});
t("preview split, fee waived when Sales is at 0 and the fee is below the floor", () => {
  const f = C.feeFor([E(1), E(2)], 0n);
  assert.strictEqual(f.skipped, "fee-waived"); assert.strictEqual(f.fee, 0n); assert.strictEqual(f.net, 4078560n);
  assert.strictEqual(C.previewSplit(f, 1),
    "You receive 0.00407856 SOL \u00b7 SolWhale fee waived \u00b7 one transaction");
});
t("preview split, fee that rounds to 0 is none, not waived", () => {
  const f = C.feeFor([E(1, 19)], 5000000n);
  assert.strictEqual(f.fee, 0n); assert.strictEqual(f.skipped, null);
  assert.strictEqual(C.previewSplit(f, 1),
    "You receive 0.000000019 SOL \u00b7 SolWhale fee none \u00b7 one transaction");
});
t("preview split, packed batches say N transactions, never one", () => {
  const items = []; for (let i = 1; i <= 40; i++) items.push(E(i));
  const groups = C.pack(items, OWNER);
  assert.ok(groups.length > 1, "40 accounts do not fit in one transaction");
  const f = C.feeAcross(groups, 5000000n);
  assert.strictEqual(f.fee, 4078560n); assert.strictEqual(f.net, 77492640n);
  const line = C.previewSplit(f, groups.length);
  assert.ok(!/one transaction/.test(line));
  assert.strictEqual(line,
    "You receive 0.07749264 SOL (95%) \u00b7 SolWhale fee 0.00407856 SOL (5%) \u00b7 " + groups.length + " transactions");
});
t("preview split, partial waiver across batches: amounts only, no 5% claim", () => {
  const items = []; for (let i = 1; i <= 40; i++) items.push(E(i));
  const groups = C.pack(items, OWNER);
  const f = C.feeAcross(groups, 0n);
  assert.ok(f.skipped === "fee-waived" && f.fee > 0n, "some batches charged, remainder waived");
  const line = C.previewSplit(f, groups.length);
  assert.ok(!/\(5%\)|\(95%\)/.test(line));
  assert.strictEqual(line,
    "You receive " + C.fmtSol(f.net, 9) + " SOL \u00b7 SolWhale fee " + C.fmtSol(f.fee, 9) + " SOL \u00b7 " + groups.length + " transactions");
});
t("the review line and the pre-sign line both use previewSplit and the packed transaction count", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const rs = app.slice(app.indexOf("function renderSummary"), app.indexOf("// ---- build + simulate"));
  assert.ok(rs.includes("C.pack(items, state.owner)"));
  assert.ok(rs.includes("C.feeAcross(groups, state.scan.salesLamports, state.scan.rentFloor)"));
  assert.ok(rs.includes("C.previewSplit(f, groups.length)"));
  const sim = app.slice(app.indexOf("function renderSim"), app.indexOf("// ---- sign one at a time"));
  assert.ok(sim.includes('C.previewSplit(splitFee, state.built.length)'));
  assert.ok(sim.includes("ds-sign-split"));
});

// ---------- building and the allow-list ----------
t("empty-only tx: closeAccount x3 then ONE transfer of exactly 5% to Sales (3 x 2,039,280 -> 305,892)", () => {
  const tx = C.buildTx([E(1), E(2), E(3)], OWNER, BH, 5000000n);
  const d = C.decodeMessage(tx.message);
  const kinds = d.instructions.map((ix) => ix.programId === C.PROGRAMS.SYSTEM ? "fee" : ix.data[0] === 9 ? "close" : "other");
  assert.deepStrictEqual(kinds, ["close", "close", "close", "fee"]);
  const fee = d.instructions[3];
  assert.strictEqual(fee.accounts[0].pubkey, OWNER); assert.ok(fee.accounts[0].isSigner);
  assert.strictEqual(fee.accounts[1].pubkey, SALES); assert.strictEqual(C.readU64le(fee.data, 4), 305892n);
  assert.strictEqual(tx.fee.net, 5811948n);
  d.instructions.slice(0, 3).forEach((ix) => assert.strictEqual(ix.accounts[1].pubkey, OWNER, "rent goes to the owner, never to Sales"));
  assert.strictEqual(C.verifyMessage(tx.message, { owner: OWNER, items: [E(1), E(2), E(3)], fee: tx.fee.fee }).fee, 305892n);
});
t("dust tx: burnChecked then closeAccount, one transfer of exactly the fee to Sales", () => {
  const tx = C.buildTx([Dt(1), Dt(2)], OWNER, BH, 5000000n);
  const d = C.decodeMessage(tx.message);
  const kinds = d.instructions.map((ix) => ix.programId === C.PROGRAMS.SYSTEM ? "fee" : ix.data[0] === 15 ? "burn" : "close");
  assert.deepStrictEqual(kinds, ["burn", "close", "burn", "close", "fee"]);
  const fee = d.instructions[4];
  assert.strictEqual(fee.accounts[1].pubkey, SALES); assert.strictEqual(C.readU64le(fee.data, 4), 203928n);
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
t("allow-list refuses a transfer when no fee is due, a fee above 5% of the rent, and a fee placed before the closes", () => {
  const items = [E(1, 19)], tx = C.buildTx(items, OWNER, BH, 5000000n);          // fee rounds to 0: no transfer allowed
  assert.throws(tamper(tx, items, 0n, (ixs) => { ixs.push(C.feeIx(OWNER, SALES, 1n)); }), /unexpected transfer/);
  const it2 = [E(1)], tx2 = C.buildTx(it2, OWNER, BH, 5000000n);                  // 5% of 2,039,280 = 101,964
  assert.throws(tamper(tx2, it2, 101965n, (ixs) => { ixs[1] = C.feeIx(OWNER, SALES, 101965n); }), /more than 5%/);
  assert.throws(tamper(tx2, it2, 101964n, (ixs) => { const f = ixs.pop(); ixs.unshift(f); }), /after the closes/);
  assert.throws(tamper(tx2, it2, 101964n, (ixs) => { ixs[1] = C.feeIx(OWNER, SALES, 101964n); ixs[1].data[4] = 0; }), /computed fee/);
});
t("allow-list refuses a fee that differs from the computed amount, or a second transfer", () => {
  const items = [Dt(1)], tx = C.buildTx(items, OWNER, BH, 5000000n);
  assert.throws(tamper(tx, items, tx.fee.fee, (ixs) => { ixs[2] = C.feeIx(OWNER, SALES, tx.fee.fee - 1n); }), /computed fee/);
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
  assert.throws(() => C.verifyMessage(m, { owner: OWNER, items, fee: tx.fee.fee }), /not allowed/);
  C.verifyMessage(m, { owner: OWNER, items, fee: tx.fee.fee, allowComputeBudget: true });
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
  // The widely held mint list (price rules only, never an instruction account) is the one allowed exception.
  const COMMON_SET = new Set(C.COMMON_MINTS.map((m) => m[0]));
  assert.strictEqual((core.match(/[1-9A-HJ-NP-Za-km-z]{43,44}/g) || []).filter((s) => s !== SALES && !COMMON_SET.has(s) && !/^(Tokenkeg|TokenzQd|ATokenGP|metaqbxx|ComputeBudget|So1111|123456789ABC)/.test(s)).length, 0, "no other hard-coded addresses in the core");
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

t("full-scan proxy: one config spot, mainnet only; devnet, localnet and a custom RPC never use it", () => {
  assert.strictEqual(R.SCAN_PROXY, "https://api.solwhalelabs.com/rpc/scan");
  assert.strictEqual(R.endpointFor("mainnet").scanProxy, R.SCAN_PROXY);
  assert.strictEqual(R.endpointFor("devnet").scanProxy, null);
  assert.strictEqual(R.endpointFor("localnet", null, "127.0.0.1").scanProxy, null);
  assert.ok(!R.endpointFor("mainnet", "https://rpc.example").scanProxy);
  const src = ["dust-rpc.js", "dust-app.js", "hero-scan.js", "dust-wallet.js", "dust-core.js"].map((f) => fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", f), "utf8"));
  assert.strictEqual(src.join("\n").split("api.solwhalelabs.com").length - 1, 1, "the proxy URL is written once");
});

// ---- scan paths with a fake network: full scan through the proxy, and the quick-scan fallback ----
const PN = "https://solana-rpc.publicnode.com";
function fakeNet(proxyMode) {
  const log = [];
  const tokenAccts = [acct({ i: 1 }), acct({ i: 2 }), acct({ i: 3, program: T22, lamports: 2074080 })];
  const f = async (url, init) => {
    const b = JSON.parse(init.body); log.push({ url, method: b.method, n: Array.isArray(b.params[0]) ? b.params[0].length : 0, params: b.params });
    const ok = (result) => ({ ok: true, status: 200, text: async () => JSON.stringify({ jsonrpc: "2.0", id: 1, result }) });
    if (url === R.SCAN_PROXY) {
      if (proxyMode === "network") throw new TypeError("Failed to fetch");
      if (typeof proxyMode === "number") return { ok: false, status: proxyMode, text: async () => JSON.stringify({ ok: false, error: "x" }) };
      if (proxyMode === "garbage") return ok({ value: "nope" });
      if (b.method === "getTokenAccountsByOwner") return ok({ context: { slot: 1 }, value: tokenAccts.filter((a) => a.account.owner === b.params[1].programId) });
      if (b.method === "getMultipleAccounts") {
        if (proxyMode === "mints-fail") return { ok: false, status: 502, text: async () => "{}" };
        return ok({ context: { slot: 1 }, value: b.params[0].map(() => null) });
      }
      throw new Error("proxy got " + b.method);
    }
    assert.strictEqual(url, PN);
    if (b.method === "getTokenAccountsByOwner") throw new Error("PublicNode must never be asked to list token accounts");
    if (b.method === "getSignaturesForAddress") return ok([]);
    if (b.method === "getBalance") return ok({ value: 5000000 });
    if (b.method === "getMultipleAccounts") return ok({ value: b.params[0].map(() => null) });
    throw new Error("unexpected " + b.method);
  };
  f.log = log; return f;
}
const asyncChecks = [];
const ta = (name, fn) => asyncChecks.push([name, fn]);
ta("proxy answers: full scan of both token programs, mint reads through the proxy in chunks of up to 100", async () => {
  const net = fakeNet("ok");
  const res = await R.scan(R.makeRpc(R.endpointFor("mainnet"), net), OWNER);
  assert.strictEqual(res.full, true); assert.strictEqual(res.method, "full-proxy"); assert.strictEqual(res.fallback, false);
  assert.strictEqual(res.items.length, 3); assert.strictEqual(res.totals.emptyCount, 3);
  const listed = net.log.filter((l) => l.method === "getTokenAccountsByOwner");
  assert.deepStrictEqual(listed.map((l) => [l.url, l.params[1].programId]).sort(), [[R.SCAN_PROXY, T], [R.SCAN_PROXY, T22]].sort());
  listed.forEach((l) => assert.deepStrictEqual(Object.keys(l.params[1]), ["programId"]));
  assert.ok(net.log.some((l) => l.url === R.SCAN_PROXY && l.method === "getMultipleAccounts"));
  net.log.filter((l) => l.url === R.SCAN_PROXY && l.method === "getMultipleAccounts").forEach((l) => assert.ok(l.n >= 1 && l.n <= 100));
});
for (const [mode, reason] of [["network", "unreachable"], [403, "refused"], [429, "busy"], [500, "unavailable"], [502, "unavailable"], [503, "unavailable"], ["garbage", "unreachable"]]) {
  ta("proxy fails (" + mode + "): quick scan through PublicNode, labelled fallback (" + reason + "), no retries against the proxy", async () => {
    const net = fakeNet(mode);
    const steps = [];
    const res = await R.scan(R.makeRpc(R.endpointFor("mainnet"), net), OWNER, { onStep: (s) => steps.push(s) });
    assert.strictEqual(res.full, false); assert.strictEqual(res.fallback, true); assert.strictEqual(res.fallbackReason, reason);
    assert.strictEqual(res.method, "common-mints+recent-history");
    assert.ok(steps.includes("partial"));
    assert.ok(net.log.filter((l) => l.url === R.SCAN_PROXY).length <= 2, "at most the two listing calls hit the proxy");
    assert.ok(!net.log.some((l) => l.url === R.SCAN_PROXY && l.method === "getMultipleAccounts"), "no mint reads through a failed proxy");
    assert.ok(net.log.some((l) => l.url === PN && l.method === "getSignaturesForAddress"));
  });
}
ta("proxy lists accounts but a mint read fails: that chunk is read from PublicNode in chunks of 10, the scan stays full", async () => {
  const net = fakeNet("mints-fail");
  const res = await R.scan(R.makeRpc(R.endpointFor("mainnet"), net), OWNER);
  assert.strictEqual(res.full, true); assert.strictEqual(res.method, "full-proxy");
  const pn = net.log.filter((l) => l.url === PN && l.method === "getMultipleAccounts");
  assert.ok(pn.length > 0); pn.forEach((l) => assert.ok(l.n <= 10));
});
t("audit-10 P0-2: coverage notice in plain words; quick scan never claims full, never names PublicNode or RPC", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const body = app.slice(app.indexOf("var QUICK_NOTE"), app.indexOf("var GROUPS"));
  const mk = (ep) => new Function("R", "state", body + "; return coverageText;")({ COMMON_MINTS: new Array(19) }, { ep });
  const fn = mk({ custom: false });
  for (const h of [0, 1, 100]) assert.strictEqual(fn({ full: false, fallback: true, fallbackReason: "unreachable", historyRead: h }),
    "Quick scan: we checked the most common tokens. Accounts for other tokens may not be listed.");
  assert.strictEqual(fn({ full: true, method: "full-proxy" }), "Full scan of every token account in this wallet.");
  assert.match(mk({ custom: true })({ full: true, method: "full" }), /^Full scan of every token account in this wallet, through the address you entered under Advanced\.$/);
  assert.match(mk({ custom: true })({ full: false, fallback: false }), /^Quick scan\. /);
  const all = [fn({ full: false, fallback: true }), fn({ full: true, method: "full-proxy" }), mk({ custom: true })({ full: false })].join(" ");
  assert.ok(!/PublicNode|\bRPC\b|provider/.test(all), all);
  assert.ok(!/Full scan/.test(fn({ full: false, fallback: true })));
  const cov = app.slice(app.indexOf("function coverageText"), app.indexOf("var GROUPS"));
  assert.ok(/if \(res\.full\) return/.test(cov), "the 'Full scan' wording is only on the res.full branch");
  assert.ok(cov.includes("if (res.fallback) return QUICK_NOTE"));
});
t("audit-10: scan errors and the invalid-address message are plain", () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  assert.ok(app.includes(`"That doesn't look like a Solana wallet address. Check it and try again."`));
  assert.ok(app.includes(`"The scan didn't finish, so nothing is shown. Try again in a minute."`));
  assert.ok(!app.includes("Ethereum addresses aren't supported yet"));
  assert.ok(!app.includes("or add your own RPC URL"));
});

t("S7c: waiver floor uses the live rent minimum when known (650,240), the 890,880 fallback otherwise", () => {
  const big = (n) => C.classify(acct({ i: 600 + n, amount: "100000", lamports: 15000000 }), OWNER, MINT(), 1);   // 5% = 750,000: above the live floor (650,240), below the fallback (890,880)
  const items = [big(1)];
  assert.strictEqual(C.feeFor(items, 0n, 650240n).fee, 750000n, "above the live floor: charged even if Sales is at 0");
  assert.strictEqual(C.feeFor(items, 0n, null).skipped, "fee-waived", "unknown floor: conservative fallback waives");
  assert.strictEqual(C.feeFor(items, 0n).fee, 0n);
  assert.strictEqual(C.feeFor(items, 5000000n, null).fee, 750000n, "funded Sales: always charged");
  assert.strictEqual(C.buildTx(items, OWNER, BH, 0n, 650240n).fee.fee, 750000n);
  assert.strictEqual(C.RENT_EXEMPT_EMPTY_ACCOUNT, 890880n);
});

// ---- S1: the fresh-blockhash rebuild must be the simulated message, and must pass a fresh simulation ----
const BH2 = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
t("sameExceptBlockhash: same group with a new blockhash -> true", () => {
  const a = C.buildTx([E(1), Dt(2)], OWNER, BH, 5000000n), b = C.buildTx([E(1), Dt(2)], OWNER, BH2, 5000000n);
  assert.notDeepStrictEqual(Buffer.from(a.message), Buffer.from(b.message));
  assert.strictEqual(C.sameExceptBlockhash(a.message, b.message), true);
});
t("sameExceptBlockhash: changed burn amount, extra instruction, other fee or other order -> false", () => {
  const a = C.buildTx([Dt(1), Dt(2)], OWNER, BH, 5000000n);
  const amt = C.classify(acct({ i: 2, amount: "100001" }), OWNER, MINT(), 1);
  assert.strictEqual(C.sameExceptBlockhash(a.message, C.buildTx([Dt(1), amt], OWNER, BH2, 5000000n).message), false, "changed amount");
  assert.strictEqual(C.sameExceptBlockhash(a.message, C.buildTx([Dt(1), Dt(2), E(3)], OWNER, BH2, 5000000n).message), false, "extra close");
  assert.strictEqual(C.sameExceptBlockhash(a.message, C.buildTx([Dt(1), Dt(2)], OWNER, BH2, 0n).message), false, "fee waived vs charged");
  assert.strictEqual(C.sameExceptBlockhash(a.message, C.buildTx([Dt(2), Dt(1)], OWNER, BH2, 5000000n).message), false, "order");
  const raw = Uint8Array.from(a.message); raw[raw.length - 1] ^= 1;
  assert.strictEqual(C.sameExceptBlockhash(a.message, raw), false, "one data byte");
  assert.strictEqual(C.sameExceptBlockhash(a.message, Uint8Array.of(1, 2, 3)), false, "garbage");
});
function simRpc(err) {
  const calls = [];
  const f = async (url, init) => {
    const b = JSON.parse(init.body); calls.push(b.method);
    const ok = (result) => ({ ok: true, status: 200, text: async () => JSON.stringify({ jsonrpc: "2.0", id: 1, result }) });
    if (b.method === "getMultipleAccounts") return ok({ value: [{ lamports: 1000 }, { lamports: 0 }] });
    if (b.method === "simulateTransaction") return ok({ value: { err: err || null, logs: [], accounts: [{ lamports: 2000 }, { lamports: 0 }] } });
    throw new Error("unexpected " + b.method);
  };
  const r = R.makeRpc({ url: "https://rpc.test", chain: "solana:mainnet", label: "t", cluster: "mainnet" }, f); r.calls = calls; return r;
}
ta("recheck: match + fresh simulation OK -> resolves (simulates the fresh message)", async () => {
  const a = C.buildTx([E(1)], OWNER, BH, 5000000n), b = C.buildTx([E(1)], OWNER, BH2, 5000000n), r = simRpc();
  const s = await R.recheck(r, a.message, b.message, OWNER);
  assert.strictEqual(s.err, null); assert.ok(r.calls.includes("simulateTransaction"));
});
ta("recheck: mismatch -> rejects before any simulation, nothing sent", async () => {
  const a = C.buildTx([E(1)], OWNER, BH, 5000000n), b = C.buildTx([E(1), E(2)], OWNER, BH2, 5000000n), r = simRpc();
  await assert.rejects(R.recheck(r, a.message, b.message, OWNER), /changed after the check\. Nothing was sent/);
  assert.deepStrictEqual(r.calls, []);
});
ta("recheck: fresh simulation error -> rejects with the error, nothing sent", async () => {
  const a = C.buildTx([Dt(1)], OWNER, BH, 5000000n), b = C.buildTx([Dt(1)], OWNER, BH2, 5000000n), r = simRpc({ InstructionError: [0, "InsufficientFunds"] });
  await assert.rejects(R.recheck(r, a.message, b.message, OWNER), /last check before signing failed .*InsufficientFunds.*Nothing was sent/);
});
function simRpcRaw(simResult) {
  const f = async (url, init) => {
    const b = JSON.parse(init.body);
    const ok = (result) => ({ ok: true, status: 200, text: async () => JSON.stringify({ jsonrpc: "2.0", id: 1, result }) });
    if (b.method === "getMultipleAccounts") return ok({ value: [{ lamports: 1000 }, { lamports: 0 }] });
    if (b.method === "simulateTransaction") return ok(simResult);
    throw new Error("unexpected " + b.method);
  };
  return R.makeRpc({ url: "https://rpc.test", chain: "solana:mainnet", label: "t", cluster: "mainnet" }, f);
}
ta("F3: a simulation answer with no value, no err field, an unreadable err or missing accounts fails: 'Nothing was sent.'", async () => {
  const a = C.buildTx([Dt(1)], OWNER, BH, 5000000n), b = C.buildTx([Dt(1)], OWNER, BH2, 5000000n);
  const two = [{ lamports: 2000 }, { lamports: 0 }];
  const bad = [{}, { value: null }, { value: {} }, { value: { logs: [] } }, { value: { err: null } }, { value: { err: null, accounts: [two[0]] } },
    { value: { accounts: two } }, { value: { err: 0, accounts: two } }, { value: { err: false, accounts: two } }, { value: { err: "", accounts: two } },
    { value: "ok" }, { value: { err: null, accounts: "x" } }];
  for (const res of bad) {
    await assert.rejects(R.recheck(simRpcRaw(res), a.message, b.message, OWNER), /^DustError: The last check before signing could not run \(.*\)\. Nothing was sent\. Try again\.$/, JSON.stringify(res));
    await assert.rejects(R.simulate(simRpcRaw(res), a.message, OWNER), /simulation result/, "first check too: " + JSON.stringify(res));
  }
  const good = await R.recheck(simRpcRaw({ value: { err: null, logs: [], accounts: two } }), a.message, b.message, OWNER);
  assert.strictEqual(good.err, null); assert.strictEqual(good.ownerDelta, 1000n);
  await assert.rejects(R.recheck(simRpcRaw({ value: { err: "AccountNotFound", accounts: [null, null] } }), a.message, b.message, OWNER), /failed \("AccountNotFound"\)\. Nothing was sent/);
});
ta("app: signAll calls R.recheck before W.signAndSend", async () => {
  const app = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "dust-app.js"), "utf8");
  const s = app.slice(app.indexOf("function signAll"));
  assert.ok(s.indexOf("R.recheck(r, state.built[i].message, tx.message, owner)") > 0);
  assert.ok(s.indexOf("R.recheck(") < s.indexOf("W.signAndSend("));
});

// Home hero: "Scan my wallet" connects, then scans, in one click; no wallet or a closed/rejected connection gets a plain message.
function heroHarness(wallet, result, inline) {
  const vm = require("vm");
  const mk = (tag) => { const n = { tagName: tag, children: [], attrs: {}, listeners: {}, className: "", href: "", id: "",
    get textContent() { return (this._t || "") + this.children.map((c) => c.textContent).join(" "); },
    set textContent(v) { this._t = v; this.children = []; },
    appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] == null ? null : this.attrs[k]; },
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    click() { let prevented = false; (this.listeners.click || []).forEach((fn) => fn({ preventDefault() { prevented = true; } })); return prevented; } }; return n; };
  const box = mk("div"); box.attrs["data-href"] = "/dust-sweeper/"; if (inline) box.attrs["data-inline"] = "1";
  const scans = [], changeFns = [];
  const W = { anyInstalled: () => wallet.installed, address: () => wallet.addr || null, onChange: (fn) => changeFns.push(fn),
    connect: () => { wallet.connectCalls = (wallet.connectCalls || 0) + 1; return wallet.connect(); } };
  const Rm = { clusterFromSearch: () => "mainnet", endpointFor: () => ({}), makeRpc: () => ({}),
    scan: (rpc, owner) => { scans.push(owner); return Promise.resolve(result || { full: true, totals: { emptyCount: 2, emptyRent: 4078560n, dustCount: 0 } }); } };
  const win = { SWLDustCore: C, SWLDustRpc: Rm, SWLDustWallet: W, addEventListener() {} };
  const ctx = { window: win, document: { getElementById: (id) => (id === "swl-hero-scan" ? box : null), createElement: mk }, location: { search: "", hostname: "solwhalelabs.com" }, setTimeout };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "hero-scan.js"), "utf8"), ctx);
  const cta = inline ? box.children[1].children[0] : box.children[0].children[0], alt = inline ? null : box.children[0].children[1], addrRow = inline ? box.children[0] : box.children[1], out = box.children[2];
  return { box, cta, alt, addrRow, out, scans, changeFns, tick: () => new Promise((r) => setTimeout(r, 0)) };
}
ta("hero: 'Scan my wallet' connects then scans in one click", async () => {
  const w = { installed: true, connect: () => { w.addr = OWNER; return Promise.resolve(OWNER); } };
  const h = heroHarness(w);
  assert.strictEqual(h.cta.textContent, "Scan my wallet"); assert.strictEqual(h.cta.href, "/dust-sweeper/");
  assert.strictEqual(h.alt.textContent, "Or check any address"); assert.strictEqual(h.alt.href, "/dust-sweeper/#preview");
  assert.strictEqual(h.cta.click(), true, "the click is handled in place");
  await h.tick(); await h.tick();
  assert.strictEqual(w.connectCalls, 1); assert.deepStrictEqual(h.scans, [OWNER]);
  assert.match(h.out.textContent, /You receive 0\.003874 SOL from 2 empty accounts/);
  h.changeFns.forEach((fn) => fn(OWNER)); await h.tick();
  assert.deepStrictEqual(h.scans, [OWNER], "the wallet event for the same address doesn't scan twice");
  h.cta.click(); await h.tick();
  assert.strictEqual(w.connectCalls, 1, "already connected: scans without asking again"); assert.deepStrictEqual(h.scans, [OWNER, OWNER]);
});
ta("hero: rejected or closed connection shows a plain message and scans nothing", async () => {
  const w = { installed: true, connect: () => Promise.reject(new Error("closed")) };
  const h = heroHarness(w); h.cta.click(); await h.tick(); await h.tick();
  assert.deepStrictEqual(h.scans, []);
  assert.match(h.out.textContent, /^Your wallet didn't connect, so nothing was scanned\. Try again, or check any address instead\. Check any address$/);
  assert.strictEqual(h.out.children[1].href, "/dust-sweeper/#preview");
});
ta("hero: no wallet in the browser shows a plain message (the picker still offers install / open-in-app)", async () => {
  const w = { installed: false, connect: () => Promise.reject(new Error("closed")) };
  const h = heroHarness(w); assert.strictEqual(h.cta.click(), true); await h.tick();
  assert.strictEqual(w.connectCalls, 1); assert.deepStrictEqual(h.scans, []);
  assert.match(h.out.textContent, /^No Solana wallet found in this browser\. Install a wallet app or open this page inside one, or check any address instead\./);
  const w2 = { installed: true, connect: () => Promise.reject(C.DustError("The wallet button is still loading. Try again in a moment.")) };
  const h2 = heroHarness(w2); h2.cta.click(); await h2.tick(); await h2.tick();
  assert.match(h2.out.textContent, /^The wallet button is still loading\. Try again in a moment\./);
});

ta("hero (audit-10 P1-10): 'Or check any address' opens an inline box and scans the pasted address in place", async () => {
  const w = { installed: true, connect: () => Promise.reject(new Error("unused")) };
  const h = heroHarness(w);
  assert.strictEqual(h.addrRow.hidden, true, "the box starts closed");
  assert.strictEqual(h.alt.click(), true, "the link is handled in place (href stays as the no-JS fallback)");
  assert.strictEqual(h.addrRow.hidden, false); assert.strictEqual(h.alt.attrs["aria-expanded"], "true");
  const inp = h.addrRow.children[1].children[0], go = h.addrRow.children[1].children[1];
  assert.strictEqual(h.addrRow.children[0].attrs.for, inp.id);
  inp.value = ""; go.click();
  assert.strictEqual(h.out.textContent, "Paste a Solana wallet address first."); assert.deepStrictEqual(h.scans, []);
  inp.value = "0x52908400098527886E0F7030069857D2E4169EE7"; go.click();
  assert.strictEqual(h.out.textContent, "That doesn't look like a Solana wallet address. Check it and try again.");
  inp.value = "not-an-address"; go.click();
  assert.strictEqual(h.out.textContent, "That doesn't look like a Solana wallet address. Check it and try again.");
  assert.deepStrictEqual(h.scans, []);
  inp.value = "  " + OWNER + " "; go.click(); await h.tick(); await h.tick();
  assert.deepStrictEqual(h.scans, [OWNER]); assert.strictEqual(w.connectCalls, undefined, "a pasted address never asks the wallet");
  assert.match(h.out.textContent, /^You receive 0\.003874 SOL from 2 empty accounts\. Connect that wallet on the sweeper to recover it\. A 5% service fee \(0\.000203 SOL\) is taken from recovered SOL; shown before you sign\./);
  const link = h.out.children[h.out.children.length - 1];
  assert.strictEqual(link.textContent, "See every account"); assert.strictEqual(link.href, "/dust-sweeper/#addr=" + OWNER);   // Safety F1: fragment only, never a query string
  assert.ok(!/[?&]addr=/.test(link.href));
  h.changeFns.forEach((fn) => fn(OWNER)); await h.tick();
  assert.deepStrictEqual(h.scans, [OWNER, OWNER], "connecting that wallet later still scans it as 'You receive'");
  assert.match(h.out.textContent, /^You receive /);
});
ta("hero (audit-10 P0-2): quick-scan note is plain, never names PublicNode or RPC", async () => {
  const w = { installed: true, connect: () => { w.addr = OWNER; return Promise.resolve(OWNER); } };
  const h = heroHarness(w, { full: false, fallback: true, totals: { emptyCount: 1, emptyRent: 2039280n, dustCount: 0 } });
  h.cta.click(); await h.tick(); await h.tick();
  assert.ok(h.out.textContent.includes("Quick scan: we checked the most common tokens. Accounts for other tokens may not be listed."));
  assert.ok(!/PublicNode|\bRPC\b|Full scan/.test(h.out.textContent));
  const src = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "hero-scan.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/PublicNode|RPC provider|widely held/.test(src));
});
ta("hero (data-inline): address box is open from the start; Scan runs the same scan and the result button is 'Sweep now'", async () => {
  const w = { installed: true, connect: () => { w.addr = OWNER; return Promise.resolve(OWNER); } };
  const h = heroHarness(w, null, true);
  assert.strictEqual(h.addrRow.hidden, false, "the box starts open");
  assert.strictEqual(h.box.children.length, 3); assert.strictEqual(h.box.children[0], h.addrRow, "address box first, then the wallet button, then the result");
  assert.strictEqual(h.cta.textContent, "Connect wallet"); assert.strictEqual(h.cta.href, "/dust-sweeper/");
  assert.strictEqual(h.box.children[1].children.length, 1, "no 'Or check any address' link when the box is already open");
  const inp = h.addrRow.children[1].children[0], go = h.addrRow.children[1].children[1];
  assert.strictEqual(go.textContent, "Scan"); assert.strictEqual(h.addrRow.children[0].className, "sr-only"); assert.strictEqual(h.addrRow.children[0].attrs.for, inp.id);
  go.click(); assert.strictEqual(h.out.textContent, "Paste a Solana wallet address first."); assert.deepStrictEqual(h.scans, []);
  inp.value = "not-an-address"; go.click(); assert.strictEqual(h.out.textContent, "That doesn't look like a Solana wallet address. Check it and try again.");
  inp.value = OWNER; go.click(); await h.tick(); await h.tick();
  assert.deepStrictEqual(h.scans, [OWNER], "same SWLDustRpc.scan as the sweeper page"); assert.strictEqual(w.connectCalls, undefined);
  assert.match(h.out.textContent, /^You receive 0\.003874 SOL from 2 empty accounts\. Connect that wallet on the sweeper to recover it\. A 5% service fee \(0\.000203 SOL\) is taken from recovered SOL; shown before you sign\./);
  const link = h.out.children[h.out.children.length - 1];
  assert.strictEqual(link.textContent, "Sweep now"); assert.strictEqual(link.href, "/dust-sweeper/#addr=" + OWNER);
  const q = heroHarness({ installed: true, connect: () => Promise.reject(new Error("x")) }, { full: false, fallback: true, totals: { emptyCount: 1, emptyRent: 2039280n, dustCount: 0 } }, true);
  q.addrRow.children[1].children[0].value = OWNER; q.addrRow.children[1].children[1].click(); await q.tick(); await q.tick();
  assert.ok(q.out.textContent.includes("Quick scan: we checked the most common tokens. Accounts for other tokens may not be listed.")); assert.ok(!/PublicNode|\bRPC\b|Full scan/.test(q.out.textContent));
  const none = heroHarness({ installed: true, connect: () => Promise.reject(new Error("x")) }, { full: true, totals: { emptyCount: 0, emptyRent: 0n, dustCount: 0 } }, true);
  none.addrRow.children[1].children[0].value = OWNER; none.addrRow.children[1].children[1].click(); await none.tick(); await none.tick();
  assert.match(none.out.textContent, /No empty token accounts found/); assert.strictEqual(none.out.children[none.out.children.length - 1].textContent, "See every account", "no 'Sweep now' when there is nothing to sweep");
  const src = fs.readFileSync(path.join(ROOT, "assets", "dust-sweeper", "hero-scan.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/rpc\/scan|HELIUS/i.test(src), "the hero adds no scan proxy or provider key");
});
ta("hero: rejected connection's 'Check any address' button opens the inline box", async () => {
  const w = { installed: true, connect: () => Promise.reject(new Error("closed")) };
  const h = heroHarness(w); h.cta.click(); await h.tick(); await h.tick();
  assert.strictEqual(h.out.children[1].click(), true); assert.strictEqual(h.addrRow.hidden, false);
});

(async () => {
  for (const [name, fn] of asyncChecks) {
    try { await fn(); n++; } catch (e) { console.error("FAIL: " + name); throw e; }
  }
  console.log("dust sweeper: " + n + " checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
