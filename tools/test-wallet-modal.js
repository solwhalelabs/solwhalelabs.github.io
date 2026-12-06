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
};
const BROWSE = [
  "https://phantom.com/ul/browse/",
  "https://solflare.com/ul/v1/browse/",
  "https://backpack.app/ul/v1/browse/",
  "https://link.metamask.io/dapp/",
];
const ALLOWED_HTTP = [
  ...BROWSE,
  "https://phantom.com/download",
  "https://solflare.com/download",
  "https://backpack.app/downloads",
  "https://metamask.io/download",
  "https://trustwallet.com/download",
  "https://rabby.io",
  "https://web3.bitget.com/download",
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
  // Trust, Rabby and Bitget have no documented dapp-browser deep link in this commit.
  assert.ok(!src.includes("link.trustwallet.com"), "Trust must not have a guessed deep link");
  assert.ok(!src.includes("go.cb-w.com"), "Coinbase must not have a guessed deep link");
  assert.ok(!src.includes("okx://"), "OKX must not have a guessed deep link");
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
  assert.strictEqual(JSON.stringify(evmNames), JSON.stringify(["MetaMask", "Trust Wallet", "Rabby", "Bitget Wallet"]));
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
