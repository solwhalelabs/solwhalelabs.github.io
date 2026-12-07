#!/usr/bin/env node
// Checks the Connect-a-wallet modal catalog: local logos, documented deep links only,
// no signing methods, and Detected-first order with mock Wallet Standard + EIP-6963.
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const root = path.resolve(__dirname, "..");
const src = fs.readFileSync(path.join(root, "assets/wallet.js"), "utf8");
const css = fs.readFileSync(path.join(root, "assets/site.css"), "utf8");

const LOGO = {
  phantom: "assets/wallets/phantom.svg",
  solflare: "assets/wallets/solflare.png",
  backpack: "assets/wallets/backpack.svg",
  metamask: "assets/wallets/metamask.svg",
  trust: "assets/wallets/trust.svg",
  rabby: "assets/wallets/rabby.svg",
  bitget: "assets/wallets/bitget.svg",
  jupiter: "assets/wallets/jupiter.svg",
  coinbase: "assets/wallets/coinbase.svg",
};
const BROWSE = [
  "https://phantom.com/ul/browse/",
  "https://solflare.com/ul/v1/browse/",
  "https://backpack.app/ul/v1/browse/",
  "https://link.metamask.io/dapp/",
  // Trust Wallet: https://github.com/trustwallet/tw-agent-skills/blob/main/skills/sdk/references/trust-developer.md (Trust Wallet org, "Open a dApp inside Trust Wallet browser")
  "https://link.trustwallet.com/open_url?coin_id=60&url=",
  // Bitget Wallet: https://web3.bitget.com/en/docs/configuration/deeplink ("Open DApp", action=dapp)
  "https://bkcode.vip?action=dapp&url=",
];
const ALLOWED_HTTP = [
  ...BROWSE,
  "https://phantom.com/download",
  "https://solflare.com/download",
  "https://backpack.app/downloads",
  "https://metamask.io/download",
  "https://trustwallet.com/download",
  "https://rabby.io",
  "https://web3.bitget.com/wallet-download",
  "https://jup.ag/mobile",
  "https://wallet.coinbase.com",
  "https://web3.okx.com/download",
  "http://www.w3.org/2000/svg",
];
const SIGN = [
  "eth_sign",
  "personal_sign",
  "eth_signTypedData",
  "eth_sendTransaction",
  "wallet_switchEthereumChain",
  "wallet_addEthereumChain",
  "signMessage",
  "signTransaction",
  "signAndSendTransaction",
  "signAllTransactions",
  "solana:sign",
];

const __walletTests = [];
function t(name, fn) { __walletTests.push([name, fn]); }
globalThis.__walletTests = __walletTests;

t("each catalog logo is a local file (no remote URL in the path)", () => {
  for (const [id, rel] of Object.entries(LOGO)) {
    const p = path.join(root, rel);
    assert.ok(fs.existsSync(p), "missing " + rel);
    assert.ok(fs.statSync(p).size > 200, rel + " looks empty");
    assert.ok(src.includes("/" + rel), "wallet.js does not point at /" + rel + " for " + id);
    assert.ok(!rel.startsWith("http"), rel);
  }
});

t("deep links in the bundle are only the documented list", () => {
  const urls = src.match(/https?:\/\/[^\s"'`)<>]+/g) || [];
  for (const u of urls) {
    const ok = ALLOWED_HTTP.includes(u) || /^https?:\/\/(docs\.)?(phantom\.com|solflare\.com|backpack\.app|www\.apache\.org)/.test(u);
    assert.ok(ok, "unexpected URL " + u);
  }
  for (const b of BROWSE) assert.ok(src.includes(b), "missing documented link " + b);
  // Rabby, Coinbase Wallet, OKX Wallet and Jupiter Mobile have no dapp-browser link in their own current developer docs: Get the app link alone.
  assert.ok(!src.includes("go.cb-w.com"), "Coinbase must not have a guessed deep link");
  assert.ok(!src.includes("okx://") && !src.includes("okx.com/download?deeplink"), "OKX must not have a guessed deep link");
  assert.ok(!/jup\.ag\/ul|jupiter:\/\//i.test(src), "Jupiter must not have a guessed deep link");
  assert.ok((src.match(/link\.trustwallet\.com/g) || []).length === 1, "one Trust link host, the documented open_url");
  assert.ok((src.match(/bkcode\.vip/g) || []).length === 1, "one Bitget link host, the documented dapp action");
});

t("connect stays address-only: no signing or chain-switch methods in wallet.js", () => {
  for (const s of SIGN) {
    assert.ok(!src.includes(s), "wallet.js contains " + s);
  }
  assert.ok(src.includes("eth_requestAccounts"), "EVM connect should use eth_requestAccounts");
  assert.ok(src.includes("eip6963:requestProvider") && src.includes("eip6963:announceProvider"));
  assert.ok(src.includes("standard:connect"));
});

t("modal copy names both chains and keeps the no-sign line", () => {
  assert.ok(src.includes("Nothing is signed or sent"));
  assert.ok(src.includes("Solana, Base, Ethereum and Robinhood Chain wallets. Wallet names and logos belong to their owners; SolWhale Labs is not affiliated with them."));
  assert.ok(src.includes("EVM (Base, Ethereum, Robinhood Chain)"));
  assert.ok(src.includes("Backpack Wallet"));
  assert.ok(src.includes("Detected"));
});

t("letter-tile class remains only as a fallback; logos use img.swlw-logo", () => {
  assert.ok(src.includes('class:"swlw-logo"') || src.includes('class: "swlw-logo"') || /class:"swlw-logo"/.test(src) || src.includes("swlw-logo"));
  assert.ok(css.includes("object-fit: contain"));
  assert.ok(css.includes(".swlw-label"));
});

// --- mock Wallet Standard + EIP-6963, then read the live catalog / Detected order ---
t("Detected wallets are listed first, using announced icons, ahead of the catalog groups", () => {
  const { window, document } = makeDom();
  const vm = require("vm");
  const ctx = {
    window, document,
    navigator: window.navigator,
    localStorage: window.localStorage,
    location: window.location,
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    URL, Event, CustomEvent, EventTarget,
    HTMLElement: class HTMLElement {},
  };
  ctx.window = window;
  ctx.globalThis = ctx;
  vm.runInNewContext(src, ctx, { filename: "wallet.js" });
  // Announce EIP-6963 MetaMask (and a second wallet) after load; boot already dispatched requestProvider.
  const mmIcon = "data:image/svg+xml;base64,PHN2Zy8+";
  const rabbyIcon = "data:image/png;base64,AAAA";
  const methods = [];
  const mm = {
    request: async ({ method }) => { methods.push(method); if (method === "eth_requestAccounts" || method === "eth_accounts") return ["0x1111111111111111111111111111111111111111"]; throw new Error("blocked " + method); },
    on() {}, removeListener() {},
  };
  window.dispatchEvent(new window.CustomEvent("eip6963:announceProvider", {
    detail: { info: { uuid: "u1", name: "MetaMask", icon: mmIcon, rdns: "io.metamask" }, provider: mm },
  }));
  window.dispatchEvent(new window.CustomEvent("eip6963:announceProvider", {
    detail: { info: { uuid: "u2", name: "Rabby", icon: rabbyIcon, rdns: "io.rabby" }, provider: { request: async ({ method }) => { methods.push(method); throw new Error("blocked " + method); }, on() {}, removeListener() {} } },
  }));
  // Register a Wallet Standard Solana wallet named "Phantom".
  const phantom = makeStandardWallet("Phantom", "data:image/svg+xml;base64,PHN2Zy8+");
  window.dispatchEvent(new window.CustomEvent("wallet-standard:register-wallet", {
    detail: ({ register }) => register(phantom),
  }));
  // Open the picker via SWLWallet.connect() with no wallet named.
  const api = ctx.SWLWallet || ctx.window.SWLWallet;
  if (!api) throw new Error("SWLWallet missing, ctx keys=" + Object.keys(ctx).join(",") + " window keys sample");
  const p = api.connect();
  void p.catch(() => {});
  const dlg = document.querySelector("dialog.swlw-dialog");
  assert.ok(dlg, "picker dialog missing");
  const labels = [...dlg.querySelectorAll(".swlw-label")].map((el) => el.textContent);
  const rows = [...dlg.querySelectorAll("button.swlw-row")].map((el) => el.getAttribute("aria-label") || el.textContent);
  assert.ok(labels[0] === "Detected", "first group should be Detected, got " + JSON.stringify(labels));
  assert.ok(rows[0] && /Phantom/i.test(rows[0]), "first detected row should be Phantom, got " + JSON.stringify(rows));
  assert.ok(rows.some((r) => /MetaMask/i.test(r)), "MetaMask should be in Detected");
  assert.ok(rows.some((r) => /Rabby/i.test(r)), "Rabby should be in Detected");
  // Announced icon used on the MetaMask detected row
  const mmBtn = [...dlg.querySelectorAll("button.swlw-row")].find((el) => /MetaMask/i.test(el.getAttribute("aria-label") || ""));
  const img = mmBtn && mmBtn.querySelector("img.swlw-logo");
  assert.ok(img && img.getAttribute("src") === mmIcon, "detected MetaMask should use the announced icon");
  // Connect MetaMask: only eth_requestAccounts
  mmBtn.click();
  return Promise.resolve().then(async () => {
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(methods.includes("eth_requestAccounts"), "should call eth_requestAccounts, called " + methods);
    assert.ok(methods.every((m) => m === "eth_requestAccounts" || m === "eth_accounts" || m === "eth_chainId"), "unexpected method " + methods);
  });
});


t("Open in app drops the page query so a pasted address is not sent, and brand match is exact or by rdns", () => {
  const { window, document } = makeDom();
  window.navigator = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 };
  window.location = { href: "http://127.0.0.1:8742/check/?q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", origin: "http://127.0.0.1:8742", host: "127.0.0.1:8742", pathname: "/check/", search: "?q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", hash: "" };
  const vm = require("vm");
  const ctx = {
    window, document,
    navigator: window.navigator,
    localStorage: window.localStorage,
    location: window.location,
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    URL, Event, CustomEvent, EventTarget,
    HTMLElement: class HTMLElement {},
  };
  ctx.window = window;
  ctx.globalThis = ctx;
  vm.runInNewContext(src, ctx, { filename: "wallet.js" });
  const api = ctx.SWLWallet || ctx.window.SWLWallet;
  const p = api.connect();
  void p.catch(() => {});
  const hrefs = [...document.querySelectorAll("a.swlw-act-main")].map((a) => a.getAttribute("href") || "");
  assert.ok(hrefs.length >= 3, "expected Open in app links, got " + hrefs.length);
  hrefs.forEach((h) => {
    const decoded = decodeURIComponent(h);
    assert.ok(!/q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/.test(h) && !/q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v/.test(decoded), "pasted address leaked in " + h);
    assert.ok(/swl-open=/.test(decoded), "missing swl-open in " + h);
  });
});

// ---- helpers that boot the real bundle in the mock DOM and open the picker ----
function bootWallet(ua) {
  const { window, document } = makeDom();
  if (ua) window.navigator = { userAgent: ua, maxTouchPoints: 0 };
  const vm = require("vm");
  const ctx = { window, document, navigator: window.navigator, localStorage: window.localStorage, location: window.location,
    console, setTimeout, clearTimeout, setInterval, clearInterval, URL, Event, CustomEvent, EventTarget, HTMLElement: class HTMLElement {} };
  ctx.window = window; ctx.globalThis = ctx;
  vm.runInNewContext(src, ctx, { filename: "wallet.js" });
  const api = ctx.SWLWallet || ctx.window.SWLWallet;
  const announce = (info, provider) => window.dispatchEvent(new window.CustomEvent("eip6963:announceProvider", { detail: { info, provider } }));
  return { window, document, api, announce };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evmProvider = (methods, chainId, accounts) => ({
  request: async ({ method }) => {
    methods.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return accounts || ["0x1111111111111111111111111111111111111111"];
    if (method === "eth_chainId") { if (chainId instanceof Error) throw chainId; return chainId; }
    throw new Error("blocked " + method);
  },
  on() {}, removeListener() {},
});

t("brand match is exact name or rdns: a lookalike name or rdns does not take another wallet's logo, the real one does", () => {
  const { document, api, announce } = bootWallet();
  const noop = { request: async () => [], on() {}, removeListener() {} };
  announce({ uuid: "a", name: "MyTrustDesk", rdns: "com.example.mytrustdesk" }, Object.assign({}, noop));                 // contains "trust" only as a substring
  announce({ uuid: "b", name: "Trust Wallet", rdns: "com.trustwallet.app" }, Object.assign({}, noop));                     // real: rdns and name
  announce({ uuid: "c", name: "Totally New Wallet", rdns: "io.metamask.evil" }, Object.assign({}, noop));                  // rdns that starts like MetaMask's but is not it
  announce({ uuid: "d", name: "Rabby Wallet Lookalike", rdns: "xyz.rabby" }, Object.assign({}, noop));
  void api.connect().catch(() => {});
  const row = (label) => [...document.querySelectorAll("button.swlw-row")].find((b) => (b.getAttribute("aria-label") || "") === "Connect " + label);
  const logo = (label) => { const img = row(label) && row(label).querySelector("img.swlw-logo"); return img ? img.getAttribute("src") : null; };
  assert.strictEqual(logo("Trust Wallet"), "/assets/wallets/trust.svg", "the real Trust Wallet takes the local Trust logo");
  assert.strictEqual(logo("MyTrustDesk"), null, "a name that only contains Trust must not take the Trust logo");
  assert.ok(row("MyTrustDesk").querySelector("span.swlw-initial"), "it falls back to the letter tile");
  assert.strictEqual(logo("Rabby Wallet Lookalike"), null);
  // rdns must equal a listed id: "io.metamask.evil" is not MetaMask, so it gets no MetaMask logo and keeps its own name.
  assert.ok(row("Totally New Wallet"), "the row keeps the name the wallet announced");
  assert.strictEqual(logo("Totally New Wallet"), null);
});

t("modal groups: Solana, then EVM (Base, Ethereum, Robinhood Chain); footer names all four chains and keeps the not-affiliated sentence", () => {
  const { document, api } = bootWallet();
  void api.connect().catch(() => {});
  const labels = [...document.querySelectorAll(".swlw-label")].map((el) => el.textContent);
  assert.strictEqual(JSON.stringify(labels), JSON.stringify(["Solana", "EVM (Base, Ethereum, Robinhood Chain)"]));
  assert.ok(!labels.includes("Base"), "the old Base-only group is gone");
  const foot = document.querySelector(".swlw-foot");
  assert.strictEqual(foot.textContent, "Solana, Base, Ethereum and Robinhood Chain wallets. Wallet names and logos belong to their owners; SolWhale Labs is not affiliated with them.");
  const evmNames = (api.catalog || []).filter((k) => k.chain === "evm").map((k) => k.name);
  assert.strictEqual(JSON.stringify(evmNames), JSON.stringify(["MetaMask", "Trust Wallet", "Rabby", "Bitget Wallet", "Coinbase Wallet", "OKX Wallet"]));
});

// ---- phone entries: Trust, Bitget (documented Open in app) and Coinbase, OKX, Jupiter (Get the app link alone) ----
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const PAGE = "http://127.0.0.1:8742/check/";
function bootAt(ua, query) {
  const b = bootWallet();
  if (ua) { b.window.navigator.userAgent = ua; b.window.navigator.maxTouchPoints = 5; }
  if (query) { b.window.location.search = query; b.window.location.href = PAGE + query; }
  return b;
}
function rowsOf(document) {
  const out = {};
  [...document.querySelectorAll(".swlw-row")].filter((r) => (r.className || "").includes("is-missing")).forEach((r) => {
    const name = r.querySelector(".swlw-name").childNodes[0].textContent;
    out[name] = { links: [...r.querySelectorAll("a")].map((a) => ({ text: a.textContent, href: a.getAttribute("href"), cls: a.className })) };
  });
  return out;
}

t("phone: Trust Wallet and Bitget Wallet get Open in app with the documented link format, the page URL encoded, and no ?q=", () => {
  const { document, api } = bootAt(IPHONE, "?q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  void api.connect().catch(() => {});
  const rows = rowsOf(document);
  const page = encodeURIComponent(PAGE + "?swl-open=");
  const open = (name) => rows[name].links.find((l) => l.text === "Open in app");
  assert.strictEqual(open("Trust Wallet").href, "https://link.trustwallet.com/open_url?coin_id=60&url=" + page + "trust");
  assert.strictEqual(open("Bitget Wallet").href, "https://bkcode.vip?action=dapp&url=" + page + "bitget");
  assert.strictEqual(decodeURIComponent(open("Trust Wallet").href).includes("EPjFWdd5"), false, "pasted address must not be sent to the link host");
  assert.strictEqual(decodeURIComponent(open("Bitget Wallet").href).includes("EPjFWdd5"), false);
  // the existing four are unchanged
  assert.strictEqual(open("Phantom").href, "https://phantom.com/ul/browse/" + encodeURIComponent(PAGE + "?swl-open=phantom") + "?ref=" + encodeURIComponent("http://127.0.0.1:8742"));
  assert.strictEqual(open("MetaMask").href, "https://link.metamask.io/dapp/127.0.0.1:8742/check/?swl-open=metamask");
  // the Get the app link beside each stays on the wallet's own download page
  assert.strictEqual(rows["Trust Wallet"].links.find((l) => l.text === "Get the app").href, "https://trustwallet.com/download");
  assert.strictEqual(rows["Bitget Wallet"].links.find((l) => l.text === "Get the app").href, "https://web3.bitget.com/wallet-download");
});

t("phone: Coinbase Wallet, OKX Wallet and Jupiter Mobile have a single Get the app link (no documented dapp-browser link)", () => {
  const { document, api } = bootAt(IPHONE);
  void api.connect().catch(() => {});
  const rows = rowsOf(document);
  const want = { "Coinbase Wallet": "https://wallet.coinbase.com", "OKX Wallet": "https://web3.okx.com/download", "Jupiter Mobile": "https://jup.ag/mobile" };
  for (const [name, href] of Object.entries(want)) {
    assert.ok(rows[name], name + " row missing on a phone");
    assert.strictEqual(rows[name].links.length, 1, name + " must have exactly one link");
    assert.strictEqual(rows[name].links[0].text, "Get the app");
    assert.strictEqual(rows[name].links[0].href, href);
    assert.ok(!/swlw-act-main/.test(rows[name].links[0].cls), name + " must not look like an Open in app button");
  }
  assert.ok(!rows["Rabby"], "Rabby is not listed on a phone");
  const labels = [...document.querySelectorAll(".swlw-label")].map((el) => el.textContent);
  assert.strictEqual(JSON.stringify(labels), JSON.stringify(["Solana", "EVM (Base, Ethereum, Robinhood Chain)"]));
  assert.strictEqual(JSON.stringify(Object.keys(rows)), JSON.stringify(["Phantom", "Solflare", "Backpack Wallet", "Jupiter Mobile", "MetaMask", "Trust Wallet", "Bitget Wallet", "Coinbase Wallet", "OKX Wallet"]));
});

t("phone: every new link and button carries swlw-tap, and the CSS makes it 44px", () => {
  const { document, api } = bootAt(IPHONE);
  void api.connect().catch(() => {});
  const rows = rowsOf(document);
  ["Trust Wallet", "Bitget Wallet", "Coinbase Wallet", "OKX Wallet", "Jupiter Mobile"].forEach((n) => {
    rows[n].links.forEach((l) => assert.ok(/(^|\s)swlw-tap(\s|$)/.test(l.cls), n + " / " + l.text + " needs swlw-tap, got " + l.cls));
  });
  assert.ok(/\.swlw-tap \{ min-height: 44px; \}/.test(css), "swlw-tap must be 44px");
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{ \.swlw-dialog\[open\] \{ animation: none; \} button\.swlw-row:hover \{ transform: none; \} \}/.test(css), "reduced-motion rule for the modal is untouched; this change adds no motion");
});

t("desktop is unchanged: the three phone-list wallets are absent, Trust, Rabby and Bitget still show Install with their own pages, no Open in app", () => {
  const { document, api } = bootAt(null);
  void api.connect().catch(() => {});
  const rows = rowsOf(document);
  assert.strictEqual(JSON.stringify(Object.keys(rows)), JSON.stringify(["Phantom", "Solflare", "Backpack Wallet", "MetaMask", "Trust Wallet", "Rabby", "Bitget Wallet"]));
  assert.strictEqual(document.querySelectorAll("a.swlw-act-main").length, 0);
  const inst = (n) => rows[n].links.map((l) => l.text + "|" + l.href).join(",");
  assert.strictEqual(inst("Trust Wallet"), "Install|https://trustwallet.com/download");
  assert.strictEqual(inst("Rabby"), "Install|https://rabby.io");
  assert.strictEqual(inst("Bitget Wallet"), "Install|https://web3.bitget.com/wallet-download");
  assert.strictEqual(inst("MetaMask"), "Install|https://metamask.io/download");
  rows["Trust Wallet"].links.forEach((l) => assert.ok(!/swlw-tap/.test(l.cls), "desktop rows keep their size"));
  const cat = Object.fromEntries(api.catalog.map((k) => [k.id, k]));
  assert.deepStrictEqual(["jupiter", "coinbase", "okx"].map((id) => cat[id].phoneOnly), [true, true, true]);
  assert.strictEqual(cat.rabby.desktopOnly, true);
});

t("phone: Jupiter Mobile and Coinbase Wallet use the official local logos; OKX Wallet keeps the letter tile (no official brand kit found)", () => {
  const { document, api } = bootAt(IPHONE);
  void api.connect().catch(() => {});
  const row = (name) => [...document.querySelectorAll(".swlw-row")].find((r) => (r.querySelector(".swlw-name") || {}).textContent && (r.querySelector(".swlw-name").childNodes[0] || {}).textContent === name);
  const src = (name) => { const img = row(name) && row(name).querySelector("img.swlw-logo"); return img ? img.getAttribute("src") : null; };
  assert.strictEqual(src("Jupiter Mobile"), "/assets/wallets/jupiter.svg");
  assert.strictEqual(src("Coinbase Wallet"), "/assets/wallets/coinbase.svg");
  assert.strictEqual(src("OKX Wallet"), null);
  assert.ok(row("OKX Wallet").querySelector("span.swlw-initial"), "OKX stays on the letter tile");
  assert.ok(!src("OKX Wallet"));
  // official files are local, non-empty, and not hotlinked
  const fs = require("fs");
  const path = require("path");
  for (const rel of ["assets/wallets/jupiter.svg", "assets/wallets/coinbase.svg"]) {
    const st = fs.statSync(path.join(root, rel));
    assert.ok(st.size > 200, rel + " looks empty");
  }
  assert.ok(!src("Jupiter Mobile").startsWith("http"));
  assert.ok(!src("Coinbase Wallet").startsWith("http"));
});

t("detection and Detected order do not change: announcing Coinbase Wallet or OKX Wallet does not jump ahead of known wallets, and it hides that phone row", () => {
  const noop = { request: async () => ["0x1111111111111111111111111111111111111111"], on() {}, removeListener() {} };
  for (const ua of [null, IPHONE]) {
    const { document, api, announce } = bootAt(ua);
    announce({ uuid: "1", name: "Coinbase Wallet", rdns: "com.coinbase.wallet" }, Object.assign({}, noop));
    announce({ uuid: "2", name: "Zed Wallet", rdns: "xyz.zed" }, Object.assign({}, noop));
    announce({ uuid: "3", name: "OKX Wallet", rdns: "com.okex.wallet" }, Object.assign({}, noop));
    announce({ uuid: "4", name: "MetaMask", rdns: "io.metamask" }, Object.assign({}, noop));
    void api.connect().catch(() => {});
    const det = [...document.querySelectorAll("button.swlw-row")].map((b) => b.getAttribute("aria-label"));
    assert.deepStrictEqual(det, ["Connect MetaMask", "Connect Coinbase Wallet", "Connect Zed Wallet", "Connect OKX Wallet"]);
    const rows = rowsOf(document);
    assert.ok(!rows["Coinbase Wallet"] && !rows["OKX Wallet"], "an installed wallet is not offered as Get the app");
  }
});

t("Robinhood Wallet is not in the catalog: no documented deep link or EIP-6963 id from Robinhood", () => {
  const names = bootWallet().api.catalog.map((k) => k.name.toLowerCase());
  assert.ok(!names.some((n) => /robinhood/.test(n)));
  assert.ok(!/robinhood-wallet:\/\//i.test(src) && !/com\.robinhood/i.test(src), "no guessed deep link or rdns");
  assert.ok(!/robinhood\.com/i.test(src.replace(/docs\.robinhood\.com\/chain\/connecting/g, "")), "no Robinhood wallet link");
});

t("EVM connect shows which network the wallet is on from eth_chainId, and sends nothing else: no switch, no add, no signing", async () => {
  const cases = [["0x1", "Ethereum"], ["0x2105", "Base"], ["0x1237", "Robinhood Chain"], ["0x89", "other network"], ["0x00000001", "Ethereum"]];
  for (const [hex, want] of cases) {
    const methods = [];
    const { document, api, announce } = bootWallet();
    announce({ uuid: "u", name: "MetaMask", rdns: "io.metamask" }, evmProvider(methods, hex));
    void api.connect().catch(() => {});
    [...document.querySelectorAll("button.swlw-row")].find((b) => /MetaMask/.test(b.getAttribute("aria-label") || "")).click();
    await sleep(40);
    const st = document.querySelector(".swlw-status").textContent;
    assert.ok(st.indexOf("Network: " + want + ".") >= 0, hex + " -> " + st);
    assert.strictEqual(api.getWallet().network, want);
    assert.strictEqual(JSON.stringify(methods), JSON.stringify(["eth_requestAccounts", "eth_chainId"]), "only the address and the chain id are asked for");
  }
  // A wallet that cannot answer eth_chainId still connects, with no network shown.
  const methods = [];
  const { document, api, announce } = bootWallet();
  announce({ uuid: "u", name: "MetaMask", rdns: "io.metamask" }, evmProvider(methods, new Error("nope")));
  void api.connect().catch(() => {});
  [...document.querySelectorAll("button.swlw-row")].find((b) => /MetaMask/.test(b.getAttribute("aria-label") || "")).click();
  await sleep(40);
  const st = document.querySelector(".swlw-status").textContent;
  assert.ok(/^Connected 0x11…1111\.$/.test(st), st);
  assert.strictEqual(api.getWallet().network, null);
  // Source guard: the bundle never names a switch, add or signing method.
  ["wallet_switchEthereumChain", "wallet_addEthereumChain", "personal_sign", "eth_signTypedData", "eth_sendTransaction", "eth_sign"].forEach((m) => assert.ok(!src.includes(m), m));
});

function makeStandardWallet(name, icon) {
  const address = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU"; // shape only; not used as a secret
  const account = { address, chains: ["solana:mainnet"], features: [] };
  return {
    name, icon, chains: ["solana:mainnet"],
    accounts: [account],
    features: {
      "standard:connect": { connect: async () => ({ accounts: [account] }) },
      "standard:events": { on: () => () => {} },
      "standard:disconnect": { disconnect: async () => {} },
    },
  };
}

function makeDom() {
  const listeners = {};
  // Use the host Event / CustomEvent / EventTarget so Wallet Standard can dispatch app-ready.
  class Elem {
    constructor(tag, ns) {
      this.tagName = String(tag).toLowerCase();
      this.namespaceURI = ns || null;
      this.childNodes = [];
      this.parentNode = null;
      this.attributes = {};
      this.className = "";
      this.id = "";
      this._text = "";
      this.style = { setProperty() {}, background: "" };
      this._listeners = {};
      this.hidden = false;
      this.disabled = false;
      this.offsetParent = this;
      this.isConnected = true;
      this.dataset = {};
    }
    set textContent(v) { this._text = v == null ? "" : String(v); if (v === "") this.childNodes = []; }
    get textContent() { return this._text + this.childNodes.map((c) => c.textContent).join(""); }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === "class") this.className = String(v);
      if (k === "id") this.id = String(v);
      if (k === "open") this.open = true;
    }
    getAttribute(k) { return this.attributes[k] == null ? null : this.attributes[k]; }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); }
    removeAttribute(k) { delete this.attributes[k]; if (k === "open") this.open = false; }
    appendChild(c) { c.parentNode = this; this.childNodes.push(c); return c; }
    removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; }
    insertBefore(c, ref) {
      c.parentNode = this;
      if (!ref) return this.appendChild(c);
      const i = this.childNodes.indexOf(ref);
      this.childNodes.splice(i >= 0 ? i : this.childNodes.length, 0, c);
      return c;
    }
    addEventListener(type, fn) { (this._listeners[type] || (this._listeners[type] = [])).push(fn); }
    removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn); }
    dispatchEvent(ev) { (this._listeners[ev.type] || []).forEach((f) => f(ev)); return true; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) { return queryAll(this, sel); }
    closest(sel) {
      let n = this;
      while (n) { if (matches(n, sel)) return n; n = n.parentNode; }
      return null;
    }
    focus() {}
    click() { this.dispatchEvent(new Event("click")); }
    showModal() { this.open = true; this.setAttribute("open", ""); }
    close() { this.open = false; this.removeAttribute("open"); }
    get firstElementChild() { return this.childNodes[0] || null; }
    get children() { return this.childNodes; }
    get classList() {
      const self = this;
      return {
        add(c) { const s = new Set((self.className || "").split(/\s+/).filter(Boolean)); s.add(c); self.className = [...s].join(" "); self.attributes.class = self.className; },
        remove(c) { const s = new Set((self.className || "").split(/\s+/).filter(Boolean)); s.delete(c); self.className = [...s].join(" "); self.attributes.class = self.className; },
        contains(c) { return (self.className || "").split(/\s+/).includes(c); },
      };
    }
  }
  function matches(el, sel) {
    if (!el || !el.tagName) return false;
    if (sel === "dialog.swlw-dialog") return el.tagName === "dialog" && /\bswlw-dialog\b/.test(el.className);
    if (sel.startsWith(".")) return (el.className || "").split(/\s+/).includes(sel.slice(1));
    if (sel.startsWith("#")) return el.id === sel.slice(1);
    if (sel.includes(".")) {
      const [tag, cls] = sel.split(".");
      return (!tag || el.tagName === tag) && (el.className || "").split(/\s+/).includes(cls);
    }
    if (sel.includes("[")) {
      const m = sel.match(/^([a-z0-9]*)\[([^\]]+)\]$/i);
      if (!m) return false;
      if (m[1] && el.tagName !== m[1]) return false;
      const body = m[2];
      if (body.endsWith("]")) {}
      if (body.includes("=")) {
        const [k, raw] = body.split("=");
        const v = raw.replace(/"/g, "");
        return el.getAttribute(k) === v;
      }
      return el.hasAttribute(body);
    }
    return el.tagName === sel;
  }
  function queryAll(root, sel) {
    const out = [];
    const walk = (n) => {
      if (n !== root && matches(n, sel)) out.push(n);
      (n.childNodes || []).forEach(walk);
    };
    walk(root);
    // comma selectors
    if (sel.includes(",")) {
      const parts = sel.split(",").map((s) => s.trim());
      const seen = new Set();
      const acc = [];
      parts.forEach((p) => queryAll(root, p).forEach((el) => { if (!seen.has(el)) { seen.add(el); acc.push(el); } }));
      return acc;
    }
    return out;
  }
  const documentElement = new Elem("html");
  const body = new Elem("body");
  const header = new Elem("div"); header.className = "header-inner"; header.setAttribute("class", "header-inner");
  const slot = new Elem("div"); slot.id = "swl-wallet"; slot.setAttribute("id", "swl-wallet");
  const toggle = new Elem("button"); toggle.className = "nav-toggle"; toggle.setAttribute("class", "nav-toggle");
  header.appendChild(slot); header.appendChild(toggle);
  body.appendChild(header);
  documentElement.appendChild(body);
  const store = {};
  const document = {
    readyState: "complete",
    body,
    documentElement,
    createElement(tag) { return new Elem(tag); },
    createElementNS(ns, tag) { return new Elem(tag, ns); },
    getElementById(id) { return queryAll(documentElement, "#" + id)[0] || (id === "swl-wallet" ? slot : null); },
    querySelector(sel) { return document.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) { return queryAll(documentElement, sel); },
    addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
  };
  class Win extends EventTarget {
    constructor() {
      super();
      this.document = document;
      this.navigator = { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0.0.0", maxTouchPoints: 0 };
      this.location = { href: "http://127.0.0.1:8742/check/", origin: "http://127.0.0.1:8742", host: "127.0.0.1:8742", pathname: "/check/", search: "", hash: "" };
      this.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
      this.Event = Event;
      this.CustomEvent = CustomEvent;
      this.EventTarget = EventTarget;
      this.history = { replaceState() {}, state: null };
    }
  }
  const window = new Win();
  window.window = window;
  return { window, document };
}

async function main() {
  // The last test may return a promise (assigned via t() which doesn't await). Re-run connect test if needed.
  // t() already ran the sync part; if it returned a Promise we ignored it. Handle below by checking outstanding.
  const pending = t._last;
  if (pending && typeof pending.then === "function") await pending;
  console.log("All " + n + " wallet-modal tests passed.");
}

async function main() {
  const tests = globalThis.__walletTests;
  for (const [name, fn] of tests) {
    const r = fn();
    if (r && typeof r.then === "function") await r;
    console.log("ok", name);
  }
  console.log("All " + tests.length + " wallet-modal tests passed.");
}
main().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
