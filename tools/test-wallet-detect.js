#!/usr/bin/env node
// Checks for assets/wallet-detect.js: Solana and EVM provider detection with mocked window objects, late injection,
// the chain-switch helper (4902 then wallet_addEthereumChain) and the read-only wrapper.
// Run: node tools/test-wallet-detect.js
"use strict";
const assert = require("assert");
const path = require("path");
const D = require(path.join(__dirname, "..", "assets", "wallet-detect.js"));
let n = 0;
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

// A tiny window mock with addEventListener / dispatchEvent, enough for EIP-6963 and the init events.
function mockWin(props) {
  const handlers = {};
  const w = Object.assign({
    Event: function (type) { this.type = type; },
    addEventListener(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    removeEventListener(type, fn) { handlers[type] = (handlers[type] || []).filter((f) => f !== fn); },
    dispatchEvent(ev) { (handlers[ev.type] || []).slice().forEach((f) => f(ev)); return true; },
    _handlers: handlers,
  }, props || {});
  return w;
}
const eip1193 = (flags) => Object.assign({ request: async () => null }, flags || {});

// ---------- Solana ----------
t("solana: Phantom via window.phantom.solana, and the same object on window.solana is listed once", () => {
  const p = { isPhantom: true };
  const list = D.solanaProviders(mockWin({ phantom: { solana: p }, solana: p }));
  assert.deepStrictEqual(list.map((e) => e.id), ["phantom"]);
});
t("solana: Solflare, Backpack, Coinbase, Bitget and Trust injected objects", () => {
  const list = D.solanaProviders(mockWin({ solflare: { isSolflare: true }, backpack: { isBackpack: true }, coinbaseSolana: {},
    bitkeep: { solana: {} }, trustwallet: { solana: {} } }));
  assert.deepStrictEqual(list.map((e) => e.id), ["solflare", "backpack", "coinbase", "bitget", "trust"]);
});
t("solana: a generic window.solana is named by its flags, else 'Solana wallet'", () => {
  assert.strictEqual(D.solanaProviders(mockWin({ solana: { isTrust: true } }))[0].name, "Trust Wallet");
  assert.strictEqual(D.solanaProviders(mockWin({ solana: {} }))[0].id, "solana");
  assert.deepStrictEqual(D.solanaProviders(mockWin({})), []);
});
t("solana: a Phantom object without isPhantom is not taken as Phantom", () => {
  assert.deepStrictEqual(D.solanaProviders(mockWin({ phantom: { solana: {} } })), []);
});
t("solana: a throwing getter does not break detection", () => {
  const w = mockWin({}); Object.defineProperty(w, "solflare", { get() { throw new Error("boom"); } });
  assert.deepStrictEqual(D.solanaProviders(w), []);
});

// ---------- EVM ----------
t("evm flags: Rabby, Brave, OKX, Bitget, Coinbase and Trust are named before MetaMask", () => {
  assert.strictEqual(D.evmFlagName({ isMetaMask: true, isRabby: true })[0], "rabby");
  assert.strictEqual(D.evmFlagName({ isMetaMask: true, isBraveWallet: true })[0], "brave");
  assert.strictEqual(D.evmFlagName({ isMetaMask: true, isOkxWallet: true })[0], "okx");
  assert.strictEqual(D.evmFlagName({ isMetaMask: true, isBitKeep: true })[0], "bitget");
  assert.strictEqual(D.evmFlagName({ isCoinbaseWallet: true })[0], "coinbase");
  assert.strictEqual(D.evmFlagName({ isTrust: true, isMetaMask: true })[0], "trust");
  assert.strictEqual(D.evmFlagName({ isMetaMask: true })[0], "metamask");
  assert.strictEqual(D.evmFlagName({})[0], "injected");
});
t("evm: EIP-6963 announcements are collected, de-duplicated, and window.ethereum is not listed twice", async () => {
  const mm = eip1193({ isMetaMask: true }), cb = eip1193({ isCoinbaseWallet: true });
  const w = mockWin({ ethereum: mm });
  w.addEventListener("eip6963:requestProvider", () => {
    const ann = (info, provider) => w.dispatchEvent({ type: "eip6963:announceProvider", detail: { info, provider } });
    ann({ uuid: "u1", name: "MetaMask", icon: "data:image/svg+xml;base64,AAAA", rdns: "io.metamask" }, mm);
    ann({ uuid: "u1b", name: "MetaMask", icon: "data:image/svg+xml;base64,AAAA", rdns: "io.metamask" }, mm); // repeat
    ann({ uuid: "u2", name: "Coinbase Wallet", icon: "javascript:alert(1)", rdns: "com.coinbase.wallet" }, cb);
  });
  const list = await D.discoverEvm(w, 5);
  assert.deepStrictEqual(list.map((e) => [e.name, e.via]), [["MetaMask", "eip6963"], ["Coinbase Wallet", "eip6963"]]);
  assert.strictEqual(list[1].icon, null, "a non-data: icon is dropped");
  assert.deepStrictEqual(w._handlers["eip6963:announceProvider"], [], "listener removed");
});
t("evm: window.ethereum fallback, including a providers[] list (Coinbase multi-injection)", async () => {
  const mm = eip1193({ isMetaMask: true }), cb = eip1193({ isCoinbaseWallet: true });
  const eth = eip1193({ isMetaMask: true, providers: [mm, cb] });
  const list = await D.discoverEvm(mockWin({ ethereum: eth }), 1);
  assert.deepStrictEqual(list.map((e) => e.id), ["metamask", "coinbase", "metamask"]);
  assert.ok(list.every((e) => e.via === "window.ethereum"));
});
t("evm: objects without request() are ignored; no wallet gives an empty list", async () => {
  assert.deepStrictEqual(await D.discoverEvm(mockWin({ ethereum: { isMetaMask: true } }), 1), []);
  assert.deepStrictEqual(await D.discoverEvm(mockWin({}), 1), []);
});
t("evm: wallet names from announcements are cleaned (bidi and control characters, length)", async () => {
  const w = mockWin({});
  w.addEventListener("eip6963:requestProvider", () => w.dispatchEvent({ type: "eip6963:announceProvider",
    detail: { info: { uuid: "x", name: "Evil\u202eWallet\u0000" + "x".repeat(80), rdns: "a.b" }, provider: eip1193() } }));
  const [e] = await D.discoverEvm(w, 1);
  assert.ok(!/[\u202e\u0000]/.test(e.name)); assert.ok(e.name.length <= 40);
});

// ---------- late injection ----------
t("waitFor: resolves when the provider appears after ethereum#initialized", async () => {
  const w = mockWin({});
  setTimeout(() => { w.ethereum = eip1193({ isMetaMask: true }); w.dispatchEvent({ type: "ethereum#initialized" }); }, 20);
  const got = await D.waitFor(w, () => w.ethereum, { timeoutMs: 1000, intervalMs: 10000 });
  assert.ok(got && got.isMetaMask);
  assert.deepStrictEqual(w._handlers["ethereum#initialized"], [], "listener removed");
});
t("waitFor: the short poll finds a provider that arrives without an event", async () => {
  const w = mockWin({});
  setTimeout(() => { w.solana = { isPhantom: true }; }, 30);
  const got = await D.waitFor(w, () => D.solanaProviders(w).length, { timeoutMs: 1000, intervalMs: 10 });
  assert.strictEqual(got, 1);
});
t("waitFor: resolves null after the timeout", async () => {
  assert.strictEqual(await D.waitFor(mockWin({}), () => null, { timeoutMs: 30, intervalMs: 10 }), null);
});

// ---------- chains ----------
t("chains: Base and Robinhood Chain parameters match the official docs", () => {
  assert.deepStrictEqual(D.addParams(D.CHAINS.base), { chainId: "0x2105", chainName: "Base",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://mainnet.base.org"], blockExplorerUrls: ["https://basescan.org"] });
  assert.deepStrictEqual(D.addParams(D.CHAINS.robinhood), { chainId: "0x1237", chainName: "Robinhood Chain",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://rpc.mainnet.chain.robinhood.com"], blockExplorerUrls: ["https://robinhoodchain.blockscout.com"] });
  assert.strictEqual(D.CHAINS["robinhood-testnet"].hex, "0xb626");
  assert.strictEqual(D.CHAINS["base-sepolia"].hex, "0x14a34");
  assert.deepStrictEqual(Object.keys(D.CHAINS).sort(), ["arbitrum", "arbitrum-sepolia", "base", "base-sepolia", "optimism", "optimism-sepolia", "robinhood", "robinhood-testnet"]);
  assert.ok(Object.isFrozen(D.CHAINS) && Object.isFrozen(D.CHAINS.base));
  assert.strictEqual(D.chainByHex("0x1237").key, "robinhood");
  assert.strictEqual(D.chainByHex("0x1"), null);
});
function mockProvider(script) {
  const calls = [];
  return { calls, request: async ({ method, params }) => { calls.push(method); const f = script[method]; return f ? f(params, calls) : null; } };
}
t("switchChain: a known chain switches with one wallet_switchEthereumChain", async () => {
  const p = mockProvider({ eth_chainId: () => "0x2105" });
  assert.strictEqual(await D.switchChain(p, "base"), "0x2105");
  assert.deepStrictEqual(p.calls, ["wallet_switchEthereumChain", "eth_chainId"]);
});
t("switchChain: 4902 adds the chain with the documented params, then switches", async () => {
  let added = null, switches = 0;
  const p = mockProvider({
    wallet_switchEthereumChain: () => { switches++; if (!added) { const e = new Error("Unrecognized chain ID"); e.code = 4902; throw e; } },
    wallet_addEthereumChain: (params) => { added = params[0]; },
    eth_chainId: () => "0x1237",
  });
  assert.strictEqual(await D.switchChain(p, "robinhood"), "0x1237");
  assert.deepStrictEqual(p.calls, ["wallet_switchEthereumChain", "wallet_addEthereumChain", "wallet_switchEthereumChain", "eth_chainId"]);
  assert.strictEqual(added.chainId, "0x1237"); assert.deepStrictEqual(added.rpcUrls, ["https://rpc.mainnet.chain.robinhood.com"]);
  assert.strictEqual(switches, 2);
});
t("switchChain: MetaMask Mobile's -32603 with originalError 4902 also adds the chain", async () => {
  let added = false;
  const p = mockProvider({
    wallet_switchEthereumChain: () => { if (!added) { const e = new Error("Request failed"); e.code = -32603; e.data = { originalError: { code: 4902 } }; throw e; } },
    wallet_addEthereumChain: () => { added = true; }, eth_chainId: () => "0x2105" });
  assert.strictEqual(await D.switchChain(p, "base"), "0x2105");
  assert.ok(added);
});
t("switchChain: a declined switch (4001) is passed on and nothing is added", async () => {
  const p = mockProvider({ wallet_switchEthereumChain: () => { const e = new Error("User rejected"); e.code = 4001; throw e; } });
  await assert.rejects(D.switchChain(p, "base"), (e) => e.code === 4001);
  assert.deepStrictEqual(p.calls, ["wallet_switchEthereumChain"]);
});
t("switchChain: unknown chain and missing provider reject", async () => {
  await assert.rejects(D.switchChain(mockProvider({}), "ethereum"));
  await assert.rejects(D.switchChain(null, "base"));
});

// ---------- read-only wrapper ----------
t("readOnlyProvider: signing and sending methods are refused before reaching the wallet", async () => {
  const p = mockProvider({});
  const ro = D.readOnlyProvider(p);
  for (const m of ["eth_sendTransaction", "eth_sign", "personal_sign", "eth_signTypedData", "eth_signTypedData_v4", "eth_sendRawTransaction",
    "wallet_sendCalls", "wallet_requestPermissions", "eth_signTransaction"]) {
    await assert.rejects(ro.request({ method: m, params: [] }), /not allowed/, m);
  }
  assert.deepStrictEqual(p.calls, []);
  await ro.request({ method: "eth_chainId" });
  assert.deepStrictEqual(p.calls, ["eth_chainId"]);
  assert.ok(!D.READ_METHODS.some((m) => /sign|send/i.test(m)));
});

// ---------- Dust Sweeper wallet bridge (assets/dust-sweeper/dust-wallet.js) with the detector loaded ----------
const vm = require("vm");
const fs = require("fs");
function loadDust(win) {
  const ctx = vm.createContext(Object.assign(win, { CustomEvent: function (type, o) { this.type = type; this.detail = o && o.detail; },
    setTimeout, clearTimeout, setInterval, clearInterval, Promise }));
  ctx.self = ctx;
  ctx.SWLDustCore = { DustError: (m) => { const e = new Error(m); e.name = "DustError"; return e; } };
  ctx.SWLWalletDetect = D;
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "assets", "dust-sweeper", "dust-wallet.js"), "utf8"), ctx);
  return ctx.SWLDustWallet;
}
t("dust bridge: Coinbase/Trust-only injection counts as installed and is named as unsupported", () => {
  const W = loadDust(mockWin({ coinbaseSolana: {} }));
  assert.ok(W.anyInstalled()); assert.deepStrictEqual(W.unsupported(), ["Coinbase Wallet"]);
});
t("dust bridge: Phantom is installed and not unsupported; nothing injected is not installed", () => {
  const W = loadDust(mockWin({ phantom: { solana: { isPhantom: true } } }));
  assert.ok(W.anyInstalled()); assert.deepStrictEqual(W.unsupported(), []);
  assert.ok(!loadDust(mockWin({})).anyInstalled());
});
t("dust bridge: whenInstalled sees a wallet injected late", async () => {
  const win = mockWin({}); const W = loadDust(win);
  setTimeout(() => { win.solana = { isPhantom: true }; }, 30);
  assert.strictEqual(await W.whenInstalled(1000), true);
});
t("dust bridge: connect waits for a late header wallet button", async () => {
  const win = mockWin({}); const W = loadDust(win);
  setTimeout(() => { win.SWLWallet = { connect: async () => "ADDR", getAddress: () => null }; }, 30);
  assert.strictEqual(await W.connect(), "ADDR");
});
t("dust bridge: signAndSend is unchanged (Wallet Standard and Phantom legacy paths only)", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "assets", "dust-sweeper", "dust-wallet.js"), "utf8");
  const body = src.slice(src.indexOf("function signAndSend"), src.indexOf("root.SWLDustWallet"));
  assert.ok(/solana:signAndSendTransaction/.test(body) && /phantom-legacy/.test(body));
  assert.ok(!/coinbase|trust|bitget/i.test(body));
});
t("dust page: the Fees sentence and the detector script order", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "dust-sweeper", "index.html"), "utf8");
  assert.ok(html.includes("<li>We keep 5% of the SOL each account returns, rounded down to a whole lamport, so you keep at least 95%. It all happens in the same transaction.</li>"));
  assert.ok(html.indexOf("/assets/wallet-detect.js") > 0 && html.indexOf("/assets/wallet-detect.js") < html.indexOf("/assets/dust-sweeper/dust-wallet.js"));
  assert.ok(html.includes("viewport-fit=cover") && html.includes('<body class="swl-touch">') && html.includes('<link rel="manifest" href="/manifest.webmanifest">'));
  assert.ok(!/window\.open|_blank/.test(html));
});

t("Check's EVM chains agree with the chain table here: Base 8453, Robinhood Chain 4663 (0x1237), Ethereum is chain id 1 and is read-only, so it has no add-chain entry", () => {
  const EvmF = require(path.join(__dirname, "..", "assets", "check", "evm-engine.js"));
  const chains = EvmF({ Evm: EvmF, Chains: D.CHAINS, Labels: { get() { return null; } } }).CHAINS;
  assert.ok(chains, "evm-engine exposes CHAINS");
  assert.strictEqual(chains.base.id, parseInt(D.CHAINS.base.hex, 16)); assert.strictEqual(chains.base.id, 8453);
  assert.strictEqual(chains.robinhood.id, parseInt(D.CHAINS.robinhood.hex, 16)); assert.strictEqual(chains.robinhood.id, 4663);
  assert.strictEqual(chains.ethereum.id, 1);
  assert.ok(!Object.keys(D.CHAINS).includes("ethereum"), "no switch or add-chain helper exists for Ethereum");
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); n++; } catch (e) { console.error("FAIL " + name + "\n", e); process.exit(1); }
  }
  console.log("wallet-detect: " + n + " checks passed");
})();
