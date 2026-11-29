#!/usr/bin/env node
"use strict";
// audit-10 r3: Terminal and Post checker show amounts for people and addresses as first4…last4 with a title and
// Copy (same behaviour as Token Check, including the failed-copy message), and the Roadmap line is plain.
const assert = require("assert");
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");
const A = require(path.join(ROOT, "assets", "addr-ui.js"));
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const AUTH = "BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG";
const SIG = "rZnVxD6KiYEv3uk1zkRJVJVCHsyTJtPpUPiEFvXD2oHdHzqvvptrxbtdju3yzbTkgbYXwgDTjr1GYaByUyaCW7P";
const tick = () => new Promise((r) => setTimeout(r, 0));

// --- amounts ---
const cases = [
  ["8402554700.741664", "8,402,554,700.74"], ["8402554720.857273", "8,402,554,720.86"], ["1000000", "1,000,000"],
  ["42", "42"], ["1.5", "1.5"], ["999.999", "1,000"], ["0.002039", "0.002039"], ["0.000123456", "0.0001235"],
  ["0.999999", "1"], ["0", "0"], ["0.000001", "0.000001"], ["12345.6", "12,345.6"],
];
for (const [i, o] of cases) assert.strictEqual(A.formatAmount(i), o, i);
// CONTENT-AUDIT P1-13: large supplies in words
for (const [i, o] of [["8402554700.741664", "8.40 billion"], ["8402554720.857273", "8.40 billion"], ["1000000", "1.00 million"], ["999999", "999,999"],
  ["999999999.9", "1.00 billion"], ["12345678", "12.35 million"], ["555000000000000", "555.00 trillion"], ["42", "42"], ["0.5", "0.5"], ["x", "x"]])
  assert.strictEqual(A.formatLarge(i), o, i);
assert.strictEqual(A.fromBaseUnits("8402554700741664", 6), "8402554700.741664");
assert.strictEqual(A.fromBaseUnits("2039280", 9), "0.00203928");
assert.strictEqual(A.formatAmount(A.fromBaseUnits("2039280", 9)), "0.002039");
assert.strictEqual(A.shortAddr(USDC), "EPjF\u2026Dt1v");
assert.deepStrictEqual(A.splitAddrs("Mint " + USDC + "."), [{ t: "Mint " }, { a: USDC }, { t: "." }]);
assert.deepStrictEqual(A.splitAddrs("Token-2022 with 6 decimals."), [{ t: "Token-2022 with 6 decimals." }]);

// --- tiny DOM ---
function mk(tag) {
  return { tagName: tag.toUpperCase(), children: [], className: "", hidden: false, value: "", disabled: false, listeners: {}, _t: "", title: "", attrs: {},
    get textContent() { return this._t + this.children.map((c) => c.textContent).join(""); },
    set textContent(v) { this._t = String(v); this.children = []; },
    appendChild(c) { this.children.push(c); return c; }, replaceChildren() { this.children = []; this._t = ""; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, addEventListener(e, f) { (this.listeners[e] = this.listeners[e] || []).push(f); } };
}
const doc = { createElement: mk, createTextNode: (t) => ({ textContent: String(t), children: [] }) };
const all = (n, tag, acc = []) => { if (n.tagName === tag) acc.push(n); (n.children || []).forEach((c) => all(c, tag, acc)); return acc; };

(async () => {
  // addrNodes: success, refused, missing clipboard.
  for (const mode of ["ok", "refused", "missing"]) {
    const written = [];
    const win = { navigator: mode === "missing" ? {} : { clipboard: { writeText: (v) => { written.push(v); return mode === "ok" ? Promise.resolve() : Promise.reject(new Error("no")); } } } };
    const p = mk("p"); A.addrNodes(doc, USDC, win).forEach((n) => p.appendChild(n));
    const code = all(p, "CODE")[0], btn = all(p, "BUTTON")[0];
    assert.strictEqual(code.textContent, "EPjF\u2026Dt1v"); assert.strictEqual(code.title, USDC);
    assert.strictEqual(code.className, "swl-addr");
    assert.strictEqual(btn.textContent, "Copy"); assert.strictEqual(btn.type, "button");
    btn.listeners.click[0](); await tick(); await tick();
    if (mode === "ok") { assert.deepStrictEqual(written, [USDC]); assert.strictEqual(btn.textContent, "Copied"); }
    else {
      assert.strictEqual(btn.textContent, "Couldn't copy. Select the address instead.", mode);
      assert.strictEqual(code.textContent, USDC); assert.strictEqual(code.className, "stc-addr-full");
    }
  }
  assert.ok(/\.swl-addr \{ white-space: nowrap; \}/.test(fs.readFileSync(path.join(ROOT, "assets", "site.css"), "utf8")));
  assert.ok(/\.stc-addr-full \{ overflow-wrap: anywhere; word-break: break-all; \}/.test(fs.readFileSync(path.join(ROOT, "assets", "site.css"), "utf8")));

  // --- Terminal: a mint result with real numbers (USDC-like), then a wallet result ---
  function runTerminal(responses) {
    const ids = { "term-addr": mk("input"), "term-go": mk("button"), "term-status": mk("p"), "term-out": mk("div") };
    const document = Object.assign({}, doc, { getElementById: (i) => ids[i] || null });
    const window = { navigator: {} };
    const ctx = { window, document, fetch: (u, o) => { const m = JSON.parse(o.body).method; return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ result: responses[m] }) }); }, Promise, JSON, String, Number, Array, Object, Error };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "assets", "addr-ui.js"), "utf8"), ctx);
    assert.ok(window.SWLAddr, "addr-ui sets window.SWLAddr in the page");
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "terminal", "app.js"), "utf8"), ctx);
    return ids;
  }
  let ids = runTerminal({ getAccountInfo: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: { parsed: { type: "mint", info: { supply: "8402554700741664", decimals: 6, mintAuthority: AUTH, freezeAuthority: null } } } } } });
  ids["term-addr"].value = USDC; ids["term-go"].listeners.click[0](); for (let i = 0; i < 6; i++) await tick();
  let text = ids["term-out"].textContent;
  assert.ok(text.includes("Supply: 8.40 billion tokens, with 6 decimals."), text);
  assert.ok(!text.includes("8402554700.741664"));
  assert.ok(!text.includes(USDC) && !text.includes(AUTH), "no full 44-character address in visible text");
  assert.ok(text.includes("BJE5\u20265ruG") && text.includes("EPjF\u2026Dt1v"));
  const titles = all(ids["term-out"], "CODE").map((c) => c.title);
  assert.ok(titles.includes(USDC) && titles.includes(AUTH));
  assert.strictEqual(all(ids["term-out"], "BUTTON").length, 2);
  assert.ok(!/not a rating|\.\./.test(text.replace(/\u2026/g, "")));
  // Each address ends its line, so the Copy button never pushes punctuation onto a new line.
  assert.ok(text.includes("A mint authority is set, so new tokens can still be minted. Mint authority: BJE5\u20265ruG Copy"), text);

  ids = runTerminal({ getAccountInfo: { value: { owner: "11111111111111111111111111111111", data: ["", "base64"] } }, getBalance: { value: 2039280 }, getSignaturesForAddress: [] });
  ids["term-addr"].value = AUTH; ids["term-go"].listeners.click[0](); for (let i = 0; i < 8; i++) await tick();
  text = ids["term-out"].textContent;
  assert.ok(text.includes("Reported SOL balance is 0.002039 SOL."), text);

  // --- Post checker: mint supply formatted, values short with Copy, reasons with addresses short ---
  const pc = require(path.join(ROOT, "post-checker", "post-checker.js"));
  const supply = 8402554720857273n, bytes = new Uint8Array(82);
  for (let i = 0; i < 8; i++) bytes[36 + i] = Number((supply >> BigInt(8 * i)) & 255n);
  bytes[44] = 6;
  const b64 = Buffer.from(bytes).toString("base64");
  const report = await pc.lookupAll([{ kind: "pubkey", value: USDC }, { kind: "signature", value: SIG }], {
    rpcCall: () => Promise.resolve([{ id: 1, result: 1 }, { id: 2, result: { value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", data: [b64, "base64"] } } },
      { id: 3, result: { value: [{ confirmationStatus: "finalized", err: null }] } }]) });
  const mintRow = report.results.find((r) => r.item.value === USDC);
  assert.strictEqual(mintRow.reason, "This address is a token mint. Supply: 8.40 billion tokens. Decimals: 6.");
  global.document = doc;
  const mount = mk("div"); pc.render(report, mount);
  const vis = mount.textContent;
  assert.ok(!vis.includes(USDC) && !vis.includes(SIG), "no full address or signature in visible text");
  assert.ok(vis.includes("EPjF\u2026Dt1v") && vis.includes("rZnV\u2026CW7P"));
  assert.ok(vis.includes("Transaction status: finalized"));
  const pcTitles = all(mount, "CODE").map((c) => c.title);
  assert.ok(pcTitles.includes(USDC) && pcTitles.includes(SIG));
  assert.ok(all(mount, "BUTTON").every((b) => b.textContent === "Copy"));
  // An account owned by some other program: the owner ends the line, short with Copy.
  const OWN = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
  const rep2 = await pc.lookupAll([{ kind: "pubkey", value: AUTH }], { rpcCall: () => Promise.resolve([{ id: 1, result: 1 }, { id: 2, result: { value: { owner: OWN, executable: false, data: ["", "base64"] } } }]) });
  assert.strictEqual(rep2.results[0].reason, "This address exists on Solana. Account type: other. Owner: " + OWN);
  const m2 = mk("div"); pc.render(rep2, m2);
  assert.ok(m2.textContent.includes("Owner: 9xQe\u2026VFin Copy") && !m2.textContent.includes(OWN), m2.textContent);
  delete global.document;

  // --- pages: helper loaded before each tool script; Roadmap line plain with the link ---
  const term = fs.readFileSync(path.join(ROOT, "terminal", "index.html"), "utf8");
  assert.ok(term.indexOf('<script src="/assets/addr-ui.js" defer></script>') > 0 && term.indexOf('<script src="/assets/addr-ui.js" defer></script>') < term.indexOf('<script src="/terminal/app.js" defer></script>'));
  const pch = fs.readFileSync(path.join(ROOT, "post-checker", "index.html"), "utf8");
  assert.ok(pch.indexOf('<script src="/assets/addr-ui.js"></script>') > 0 && pch.indexOf('<script src="/assets/addr-ui.js"></script>') < pch.indexOf('<script src="/post-checker/post-checker.js"></script>'));
  const road = fs.readFileSync(path.join(ROOT, "roadmap", "index.html"), "utf8");
  assert.ok(road.includes('<p><strong>SolWhale Terminal.</strong> Paste a token or wallet address and read the findings in plain words. It never asks your wallet to sign. Read-only. Nothing is stored. <a class="tap" href="/privacy/#lookups">Where lookups go</a>. <a href="/terminal/">Open the Terminal</a>.</p>'));
  const roadMain = road.split('<main id="main">')[1].split("</main>")[0];
  assert.ok(!/PublicNode|reads the account through/.test(roadMain), "no provider wording in the Roadmap body");
  for (const js of ["terminal/app.js", "post-checker/post-checker.js"]) {
    const src = fs.readFileSync(path.join(ROOT, js), "utf8");
    assert.ok(!/sol-token-check\/[^"]*\.js|STCPresent|solwhalelabs\.github\.io/.test(src), js + " loads nothing from the token-check repo");
    assert.ok(!/toLocaleString/.test(src), js);
  }
  console.log("addr-ui: OK");
})().catch((e) => { console.error(e); process.exit(1); });
