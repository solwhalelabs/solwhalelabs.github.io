#!/usr/bin/env node
// Checks for the web EVM Token Check (assets/evm-token-check/etc-core.js and etc-app.js): input validation,
// escaping, ABI decoding, the read-only checks against a mocked RPC, and that the page never sends a signing method.
// Run: node tools/test-evm-token-check-app.js  (the /evm-token-check/ landing page has its own tools/test-evm-token-check.py)
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const E = require(path.join(ROOT, "assets", "evm-token-check", "etc-core.js"));
const D = require(path.join(ROOT, "assets", "wallet-detect.js"));
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

const TOKEN = "0x" + "ab".repeat(20);
const IMPL = "0x" + "cd".repeat(20);
const OWNER = "0x" + "12".repeat(20);
const w = (hex) => hex.replace(/^0x/, "").padStart(64, "0");
const abiString = (s) => { const b = Buffer.from(s, "utf8"); return "0x" + w("20") + w(b.length.toString(16)) + b.toString("hex").padEnd(Math.ceil(b.length / 32) * 64 || 64, "0"); };

// ---------- validation and escaping ----------
t("normalizeAddress: accepts 0x + 40 hex in any case, trims, lowercases", () => {
  assert.strictEqual(E.normalizeAddress("  0xABcd" + "0".repeat(36) + " "), "0xabcd" + "0".repeat(36));
});
t("normalizeAddress: rejects missing 0x, wrong length, non-hex, Solana addresses and markup", () => {
  for (const bad of ["", null, "ab".repeat(20), "0x123", "0x" + "g".repeat(40), "0x" + "a".repeat(41),
    "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H", "0x<script>alert(1)</script>" + "a".repeat(14)]) {
    assert.throws(() => E.normalizeAddress(bad), Error, String(bad));
  }
});
t("parseLogWindow: default, range and whole numbers only", () => {
  assert.strictEqual(E.parseLogWindow(""), 2000);
  assert.strictEqual(E.parseLogWindow("500"), 500);
  for (const bad of ["0", "10001", "1.5", "-3", "1e3", "abc"]) assert.throws(() => E.parseLogWindow(bad), Error, bad);
});
t("escapeHtml escapes every markup character", () => {
  assert.strictEqual(E.escapeHtml(`<img src=x onerror="a('b')">&\``), "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;&#96;");
  assert.strictEqual(E.escapeHtml(null), "");
});
t("displayText shows control and bidi characters as escapes and caps the length", () => {
  assert.strictEqual(E.displayText("USD\u202eC\u0000"), "USD\\u202eC\\x00");
  assert.strictEqual(E.displayText("x".repeat(200)).length, 121);
});

// ---------- ABI decoding (same cases as the CLI's abi.py) ----------
t("decodeString: dynamic string, bytes32 name, truncated data", () => {
  assert.strictEqual(E.decodeString(E.hexToBytes(abiString("Wrapped Ether"))), "Wrapped Ether");
  assert.strictEqual(E.decodeString(E.hexToBytes("0x" + Buffer.from("MKR").toString("hex").padEnd(64, "0"))), "MKR");
  assert.throws(() => E.decodeString(E.hexToBytes("0x" + w("20") + w("ff") + "00".repeat(4))), /truncated/);
  assert.throws(() => E.decodeString(new Uint8Array(4)), /too short/);
});
t("decodeUint / decodeAddress / decodeUintArray / formatUnits", () => {
  assert.strictEqual(E.decodeUint(E.hexToBytes("0x" + w("12"))), 18n);
  assert.strictEqual(E.decodeAddress(E.hexToBytes("0x" + w(OWNER))), OWNER);
  assert.deepStrictEqual(E.decodeUintArray(E.hexToBytes("0x" + w("20") + w("2") + w("0") + w("3"))), [0n, 3n]);
  assert.throws(() => E.decodeUintArray(E.hexToBytes("0x" + w("20") + w("ffff"))), /malformed/);
  assert.strictEqual(E.formatUnits("1234567890000000000000", 18), "1,234.56789");
  assert.strictEqual(E.formatUnits("5", 6), "0.000005");
  assert.throws(() => E.hexToBytes("0xzz"), /invalid hex/);
});

// ---------- inspect against a mocked RPC ----------
function rpc(over) {
  const calls = [];
  const code = "0x6080" + "40c10f19" + "5c975abb" + "00";
  const base = {
    eth_chainId: () => "0x2105",
    eth_getCode: (p) => (p[0] === TOKEN ? code : p[0] === IMPL ? "0x60" + "f9f92be4" : "0x"),
    eth_call: (p) => ({ "0x06fdde03": abiString("Test <b>Token</b>"), "0x95d89b41": abiString("TST"), "0x313ce567": "0x" + w("6"),
      "0x18160ddd": "0x" + w("f4240"), "0x8da5cb5b": "0x" + w(OWNER), "0x5c975abb": "0x" + w("1") })[p[0].data] ||
      (() => { throw new Error("execution reverted"); })(),
    eth_getStorageAt: (p) => (p[1].startsWith("0x3608") ? "0x" + w(IMPL) : "0x" + w("0")),
    eth_blockNumber: () => "0x64",
    eth_getLogs: () => [{ topics: ["0xddf2", "0x" + w(OWNER), "0x" + w(TOKEN)] }, { topics: ["0xddf2", "0x" + w(OWNER), "0x" + w(IMPL)] }],
  };
  const f = Object.assign(base, over || {});
  const call = (m, p) => { calls.push(m); return Promise.resolve().then(() => f[m](p)); };
  call.calls = calls;
  return call;
}
t("inspect: reads the same facts as the CLI and only read methods", async () => {
  const call = rpc();
  const r = await E.inspect(call, TOKEN.toUpperCase().replace("0X", "0x"), { chain: D.CHAINS.base, logWindow: 50 });
  assert.strictEqual(r.address, TOKEN);
  assert.deepStrictEqual(r.chain, { key: "base", name: "Base", expected_chain_id: 8453, reported_chain_id: 8453, mismatch: false });
  assert.deepStrictEqual(r.bytecode, { present: true, size_bytes: 11 });
  assert.deepStrictEqual(r.erc20, { name: "Test <b>Token</b>", symbol: "TST", decimals: 6, total_supply: "1000000" });
  assert.deepStrictEqual(r.owner, { answered: true, address: OWNER, is_zero_address: false });
  assert.deepStrictEqual(r.paused, { answered: true, value: true });
  assert.deepStrictEqual(r.eip1967, { implementation: IMPL, admin: null });
  const hits = r.selectors.filter((s) => s.present_in_bytecode).map((s) => s.signature + ":" + s.found_in.join("+"));
  assert.deepStrictEqual(hits, ["mint(address,uint256):address", "paused():address", "blacklist(address):implementation"]);
  assert.strictEqual(r.selectors.length, 15);
  assert.deepStrictEqual(r.transfer_log_sample && [r.transfer_log_sample.from_block, r.transfer_log_sample.to_block, r.transfer_log_sample.log_count, r.transfer_log_sample.unique_from, r.transfer_log_sample.unique_to], [51, 100, 2, 1, 2]);
  assert.deepStrictEqual(r.not_checked.map((x) => x.item), ["multiplier_wad", "paused_features"]);
  assert.ok(call.calls.every((m) => E.HTTP_METHODS.includes(m)), call.calls.join());
});
t("inspect: a chain id mismatch is a warning", async () => {
  const r = await E.inspect(rpc({ eth_chainId: () => "0x1" }), TOKEN, { chain: D.CHAINS.robinhood });
  assert.ok(r.chain.mismatch); assert.match(r.warnings[0], /expected 4663/);
});
t("inspect: no bytecode skips the contract reads and says why", async () => {
  const call = rpc({ eth_getCode: () => "0x" });
  const r = await E.inspect(call, TOKEN, { chain: D.CHAINS.base });
  assert.strictEqual(r.bytecode.present, false);
  assert.ok(!call.calls.includes("eth_call"));
  assert.deepStrictEqual(r.not_checked.map((x) => x.item), ["erc20", "owner", "eip1967", "selectors"]);
});
t("inspect: a refused eth_getLogs (429) is listed as not checked, not an error", async () => {
  const r = await E.inspect(rpc({ eth_getLogs: () => { throw new Error("HTTP 429"); } }), TOKEN, { chain: D.CHAINS.base });
  assert.strictEqual(r.transfer_log_sample, null);
  assert.match(r.not_checked.find((x) => x.item === "transfer_log_sample").reason, /HTTP 429/);
});
t("inspect: rejects a bad address before any call", async () => {
  const call = rpc();
  assert.throws(() => E.inspect(call, "0x123"), /0x plus 40/);
  assert.deepStrictEqual(call.calls, []);
});

// ---------- transports ----------
t("httpCaller: https only, read methods only, retries 429 then reports", async () => {
  assert.throws(() => E.httpCaller("http://mainnet.base.org", fetch));
  assert.throws(() => E.httpCaller("javascript:alert(1)", fetch));
  let n = 0;
  const fake = async () => { n++; return n < 3 ? { ok: false, status: 429 } : { ok: true, status: 200, json: async () => ({ result: "0x2105" }) }; };
  const c = E.httpCaller("https://mainnet.base.org", fake);
  assert.strictEqual(await c("eth_chainId", []), "0x2105"); assert.strictEqual(n, 3);
  await assert.rejects(c("eth_sendRawTransaction", ["0x00"]), /not allowed/);
  await assert.rejects(c("eth_sendTransaction", [{}]), /not allowed/);
});
t("walletCaller: refuses signing methods", async () => {
  let sent = 0;
  const c = E.walletCaller({ request: async () => { sent++; return "0x1"; } });
  for (const m of ["eth_sendTransaction", "personal_sign", "eth_signTypedData_v4", "eth_sign"]) await assert.rejects(c(m, []), /not allowed/);
  assert.strictEqual(sent, 0);
  assert.strictEqual(await c("eth_chainId", []), "0x1");
});

// ---------- page source ----------
t("page script: no signing method names, no innerHTML, no pop-ups or new tabs", () => {
  for (const f of ["assets/evm-token-check/etc-app.js", "assets/evm-token-check/etc-core.js", "assets/evm-token-check/hide-solana-header.js", "assets/wallet-detect.js"]) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.ok(!/eth_sendTransaction|personal_sign|eth_sign\b|eth_signTypedData|signTransaction|sendRawTransaction/.test(src), f);
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(src), f);
    assert.ok(!/window\.open|_blank/.test(src), f);
  }
});
t("page: loads the scripts, links the manifest and icons, viewport-fit, nav and sitemap entries", () => {
  const html = fs.readFileSync(path.join(ROOT, "evm-token-check", "app", "index.html"), "utf8");
  for (const s of ['<link rel="manifest" href="/manifest.webmanifest">', '<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=20261228osa" sizes="180x180">',
    'viewport-fit=cover', '<body class="swl-touch et-app">', '<meta name="theme-color" content="#05070B">',
    '/assets/wallet-detect.js', '/assets/evm-token-check/etc-core.js', '/assets/evm-token-check/etc-app.js',
    '<link rel="canonical" href="https://solwhalelabs.com/evm-token-check/app/">']) assert.ok(html.includes(s), s);
  const opts = [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(opts, Object.keys(D.CHAINS).sort(), "every preset in the UI has chain params");
  assert.ok(!/_blank|window\.open/.test(html));
  const header = fs.readFileSync(path.join(ROOT, "_partials", "header.html"), "utf8");
  assert.ok(header.includes('<a class="nav-link" href="/tools/">Tools</a>'));
  const footer = fs.readFileSync(path.join(ROOT, "_partials", "footer.html"), "utf8");
  /* 2.0 rebrand (23 Dec): link removed from the 14-link global footer */
  assert.ok(fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8").includes("<loc>https://solwhalelabs.com/evm-token-check/app/</loc>"));
  const landing = fs.readFileSync(path.join(ROOT, "evm-token-check", "index.html"), "utf8");
  assert.ok(landing.includes('<a class="btn btn-outline" href="/evm-token-check/app/">Open the web version</a>'), "the SEO landing page links the web version");
});
t("manifest and icons exist at the sizes the pages declare", () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));
  assert.strictEqual(m.name, "SolWhale Labs");
  const sizes = m.icons.map((i) => i.sizes + ":" + i.purpose).sort();
  assert.deepStrictEqual(sizes, ["1024x1024:any", "192x192:any", "192x192:maskable", "512x512:any", "512x512:maskable"]);
  const png = (f) => { const b = fs.readFileSync(path.join(ROOT, f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  m.icons.forEach((i) => assert.deepStrictEqual(png(i.src.slice(1)), i.sizes.split("x").map(Number), i.src));
  assert.deepStrictEqual(png("apple-touch-icon.png"), [180, 180]);
});

t("app page: Solana header wallet chip is hidden; the page keeps its own EVM connect", () => {
  const html = fs.readFileSync(path.join(ROOT, "evm-token-check", "app", "index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "assets", "evm-token-check", "etc.css"), "utf8");
  const hide = fs.readFileSync(path.join(ROOT, "assets", "evm-token-check", "hide-solana-header.js"), "utf8");
  const header = fs.readFileSync(path.join(ROOT, "_partials", "header.html"), "utf8");
  const landing = fs.readFileSync(path.join(ROOT, "evm-token-check", "index.html"), "utf8");
  const dust = fs.readFileSync(path.join(ROOT, "dust-sweeper", "index.html"), "utf8");
  // Shared header is unchanged, so other pages still get the Solana chip.
  assert.ok(html.includes('/assets/crypto-wallet-mount.js') && html.includes('/assets/wallet.js')); /* 2.0: wallet mount only on crypto pages */
  /* 2.0 rebrand: wallet.js loads on crypto pages, not the global header (checked above) */
  // Page-scoped: a blocking script, immediately after the injected header, removes the mount
  // before wallet.js (defer, in the header) runs, so the chip is never inserted.
  const headerEnd = html.indexOf("<!-- swl:header:end -->");
  const hideTag = '<script src="/assets/evm-token-check/hide-solana-header.js"></script>';
  const hideAt = html.indexOf(hideTag);
  const walletTagAt = html.indexOf('<script src="/assets/wallet.js" defer></script>');
  assert.ok(headerEnd > 0 && hideAt > headerEnd, "hide script sits after the header");
  assert.ok(walletTagAt > headerEnd, "wallet.js loads after the header on crypto pages (2.0 rebrand)");
  assert.ok(!/hide-solana-header\.js[^>]*defer/.test(html), "hide script must not be deferred");
  assert.ok(hide.includes('getElementById("swl-wallet")') && hide.includes(".remove()"));
  // CSS backup hides both the mount and the mobile bar wallet.js would insert; no size rules.
  assert.ok(/\.hdr-wallet,\s*\.swlw-bar \{ display: none; \}/.test(css.replace(/\s+/g, " ")));
  assert.ok(!/swlw-chip[^\n]*min-height|min-height[^\n]*swlw-chip/.test(css));
  // The page's own EVM connect is still there.
  assert.ok(html.includes('id="et-connect"') && html.includes("Connect an EVM wallet"));
  // Not applied on the SEO landing page or Dust Sweeper.
  assert.ok(!landing.includes("hide-solana-header.js") && !dust.includes("hide-solana-header.js"));
  assert.ok(!landing.includes('class="swl-touch et-app"'));
});


(async () => {
  let n = 0;
  for (const [name, fn] of tests) {
    try { await fn(); n++; } catch (e) { console.error("FAIL " + name + "\n", e); process.exit(1); }
  }
  console.log("evm-token-check (web): " + n + " checks passed");
})();
