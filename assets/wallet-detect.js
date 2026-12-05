/*! SolWhale Labs wallet detection helpers 1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 *
 * Solana connections themselves go through the Wallet Standard in the header wallet (/assets/wallet.js),
 * which Phantom, Solflare, Backpack, Jupiter Mobile and Bitget document for their in-app browsers (not yet checked on a device); this file only detects.
 * Pure helpers shared by /dust-sweeper/ (Solana) and /evm-token-check/ (EVM). Nothing here signs, sends or
 * holds a key. Every function takes the window object as an argument, so the tests run in node with mocks.
 *   - solanaProviders(win): injected Solana providers (Phantom, Solflare, Backpack, Coinbase, Bitget, Trust, and a
 *     generic window.solana), one entry per provider object.
 *   - discoverEvm(win, ms): EIP-6963 discovery (eip6963:requestProvider / eip6963:announceProvider) with the
 *     window.ethereum fallback (and its providers[] list), one entry per provider object.
 *   - waitFor(win, test, opts): resolves when test() returns something, re-checking on the wallet
 *     "initialized" events and on a short poll; in-app browsers often inject a little after page load.
 *   - CHAINS and switchChain(provider, key): wallet_switchEthereumChain, then wallet_addEthereumChain when the
 *     wallet answers 4902 (chain not added). Chain parameters and their sources are listed next to each chain.
 *   - readOnlyProvider(provider): a wrapper whose request() refuses every method outside READ_METHODS.
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLWalletDetect = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------- small helpers ----------
  function cleanName(s, fallback) {
    // Wallet names come from the wallet; keep printable text only and cap the length. Rendered with textContent.
    var t = String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
    return (t || fallback || "Wallet").slice(0, 40);
  }
  function okIcon(s) { return typeof s === "string" && s.length < 200000 && /^data:image\/(svg\+xml|png|webp|gif|jpeg)[;,]/.test(s); }
  function get(o, k) { try { return o ? o[k] : undefined; } catch (_) { return undefined; } }

  // ---------- Solana ----------
  // Order matters: a wallet that sets several flags is named by the first match.
  var SOLANA_SOURCES = [
    { id: "phantom", name: "Phantom", find: function (w) { var p = get(get(w, "phantom"), "solana"); return p && p.isPhantom ? p : null; } },
    { id: "solflare", name: "Solflare", find: function (w) { var p = get(w, "solflare"); return p && p.isSolflare ? p : null; } },
    { id: "backpack", name: "Backpack", find: function (w) { var p = get(w, "backpack"); return p && p.isBackpack ? p : null; } },
    { id: "coinbase", name: "Coinbase Wallet", find: function (w) { return get(w, "coinbaseSolana") || null; } },
    { id: "bitget", name: "Bitget Wallet", find: function (w) { return get(get(w, "bitkeep"), "solana") || null; } },
    { id: "trust", name: "Trust Wallet", find: function (w) {
      return get(get(w, "trustwallet"), "solana") || get(get(w, "trustWallet"), "solana") || null; } }
  ];
  function solanaFlagName(p) {
    if (get(p, "isPhantom")) return ["phantom", "Phantom"];
    if (get(p, "isSolflare")) return ["solflare", "Solflare"];
    if (get(p, "isBackpack")) return ["backpack", "Backpack"];
    if (get(p, "isCoinbaseWallet")) return ["coinbase", "Coinbase Wallet"];
    if (get(p, "isBitKeep") || get(p, "isBitgetWallet")) return ["bitget", "Bitget Wallet"];
    if (get(p, "isTrust") || get(p, "isTrustWallet")) return ["trust", "Trust Wallet"];
    return ["solana", "Solana wallet"];
  }
  function solanaProviders(win) {
    var out = [];
    function add(id, name, p, via) {
      if (!p || typeof p !== "object" && typeof p !== "function") return;
      if (out.some(function (e) { return e.provider === p; })) return;
      out.push({ id: id, name: name, provider: p, via: via });
    }
    SOLANA_SOURCES.forEach(function (s) { add(s.id, s.name, s.find(win), "window." + s.id); });
    var g = get(win, "solana");
    if (g) { var f = solanaFlagName(g); add(f[0], f[1], g, "window.solana"); }
    return out;
  }

  // ---------- EVM ----------
  function evmFlagName(p) {
    // Rabby, Brave, OKX and others also set isMetaMask for compatibility, so they are checked first.
    if (get(p, "isRabby")) return ["rabby", "Rabby"];
    if (get(p, "isBraveWallet")) return ["brave", "Brave Wallet"];
    if (get(p, "isOkxWallet") || get(p, "isOKExWallet")) return ["okx", "OKX Wallet"];
    if (get(p, "isPhantom")) return ["phantom", "Phantom"];
    if (get(p, "isBitKeep") || get(p, "isBitgetWallet")) return ["bitget", "Bitget Wallet"];
    if (get(p, "isTrust") || get(p, "isTrustWallet")) return ["trust", "Trust Wallet"];
    if (get(p, "isCoinbaseWallet") || get(p, "isCoinbaseBrowser")) return ["coinbase", "Coinbase Wallet"];
    if (get(p, "isRainbow")) return ["rainbow", "Rainbow"];
    if (get(p, "isFrame")) return ["frame", "Frame"];
    if (get(p, "isMetaMask")) return ["metamask", "MetaMask"];
    return ["injected", "Browser wallet"];
  }
  function isEip1193(p) { return !!p && typeof get(p, "request") === "function"; }

  // Collect EIP-6963 announcements for `ms` milliseconds, then add window.ethereum (and its providers[] list)
  // for wallets that do not announce. Resolves with [{ id, name, icon, rdns, uuid, provider, via }].
  function discoverEvm(win, ms) {
    var out = [];
    function add(e) { if (isEip1193(e.provider) && !out.some(function (x) { return x.provider === e.provider; })) out.push(e); }
    function onAnnounce(ev) {
      var d = ev && ev.detail; if (!d || !d.info) return;
      var info = d.info;
      add({ id: String(info.rdns || info.uuid || "eip6963").slice(0, 80), name: cleanName(info.name, "Wallet"),
        icon: okIcon(info.icon) ? info.icon : null, rdns: typeof info.rdns === "string" ? info.rdns.slice(0, 80) : null,
        uuid: typeof info.uuid === "string" ? info.uuid.slice(0, 80) : null, provider: d.provider, via: "eip6963" });
    }
    function fallback() {
      var eth = get(win, "ethereum");
      var list = (eth && Array.isArray(get(eth, "providers"))) ? eth.providers.slice() : [];
      if (eth) list.push(eth);
      list.forEach(function (p) { if (!isEip1193(p)) return; var f = evmFlagName(p);
        add({ id: f[0], name: f[1], icon: null, rdns: null, uuid: null, provider: p, via: "window.ethereum" }); });
    }
    return new Promise(function (resolve) {
      var can = win && typeof win.addEventListener === "function";
      if (can) {
        win.addEventListener("eip6963:announceProvider", onAnnounce);
        try { win.dispatchEvent(new win.Event("eip6963:requestProvider")); } catch (_) { /* old browser */ }
      }
      setTimeout(function () {
        if (can) win.removeEventListener("eip6963:announceProvider", onAnnounce);
        fallback();
        resolve(out);
      }, ms == null ? 400 : ms);
    });
  }

  // Resolve with test()'s first truthy result, or null after opts.timeoutMs (default 3000). Re-checks on each
  // event in opts.events (default the wallet init events) and every opts.intervalMs (default 250).
  function waitFor(win, test, opts) {
    opts = opts || {};
    var events = opts.events || ["ethereum#initialized", "wallet-standard:register-wallet", "eip6963:announceProvider"];
    return new Promise(function (resolve) {
      var done = false, iv = null, to = null;
      function finish(v) {
        if (done) return; done = true;
        if (iv) clearInterval(iv); if (to) clearTimeout(to);
        events.forEach(function (e) { try { win.removeEventListener(e, check); } catch (_) {} });
        resolve(v == null ? null : v);
      }
      function check() { var v = null; try { v = test(); } catch (_) { v = null; } if (v) finish(v); }
      check(); if (done) return;
      events.forEach(function (e) { try { win.addEventListener(e, check); } catch (_) {} });
      iv = setInterval(check, opts.intervalMs || 250);
      to = setTimeout(function () { finish(null); }, opts.timeoutMs == null ? 3000 : opts.timeoutMs);
    });
  }

  // ---------- chains ----------
  // Sources (read 5 Dec 2026):
  //   Base:      https://docs.base.org/base-chain/quickstart/connecting-to-base
  //   Robinhood: https://docs.robinhood.com/chain/connecting/ and https://docs.robinhood.com/chain/add-network-to-wallet
  //   Arbitrum:  https://docs.arbitrum.io/build-decentralized-apps/reference/node-providers
  //   OP:        https://docs.optimism.io/superchain/networks
  var ETH = { name: "Ether", symbol: "ETH", decimals: 18 };
  function chain(key, id, name, rpc, explorer, testnet) {
    return { key: key, id: id, hex: "0x" + id.toString(16), name: name, rpc: rpc, explorer: explorer, testnet: !!testnet };
  }
  var CHAINS = {
    "base": chain("base", 8453, "Base", "https://mainnet.base.org", "https://basescan.org"),
    "base-sepolia": chain("base-sepolia", 84532, "Base Sepolia", "https://sepolia.base.org", "https://sepolia.basescan.org", true),
    "robinhood": chain("robinhood", 4663, "Robinhood Chain", "https://rpc.mainnet.chain.robinhood.com", "https://robinhoodchain.blockscout.com"),
    "robinhood-testnet": chain("robinhood-testnet", 46630, "Robinhood Chain Testnet", "https://rpc.testnet.chain.robinhood.com", "https://explorer.testnet.chain.robinhood.com", true),
    "arbitrum": chain("arbitrum", 42161, "Arbitrum One", "https://arb1.arbitrum.io/rpc", "https://arbiscan.io"),
    "arbitrum-sepolia": chain("arbitrum-sepolia", 421614, "Arbitrum Sepolia", "https://sepolia-rollup.arbitrum.io/rpc", "https://sepolia.arbiscan.io", true),
    "optimism": chain("optimism", 10, "OP Mainnet", "https://mainnet.optimism.io", "https://explorer.optimism.io"),
    "optimism-sepolia": chain("optimism-sepolia", 11155420, "OP Sepolia", "https://sepolia.optimism.io", "https://testnet-explorer.optimism.io", true)
  };
  Object.keys(CHAINS).forEach(function (k) { Object.freeze(CHAINS[k]); });
  Object.freeze(CHAINS);
  function chainByHex(hex) {
    var n = parseInt(String(hex), String(hex).indexOf("0x") === 0 ? 16 : 10);
    for (var k in CHAINS) if (CHAINS[k].id === n) return CHAINS[k];
    return null;
  }
  function addParams(c) {
    return { chainId: c.hex, chainName: c.name, nativeCurrency: { name: ETH.name, symbol: ETH.symbol, decimals: ETH.decimals },
      rpcUrls: [c.rpc], blockExplorerUrls: [c.explorer] };
  }
  // MetaMask Mobile reports "chain not added" as -32603 with data.originalError.code 4902.
  function errCode(e) {
    if (!e) return null;
    var c = get(e, "code");
    var oe = get(get(e, "data"), "originalError");
    if (c === 4902 || get(oe, "code") === 4902) return 4902;
    if (c === -32603 && /unrecognized chain|not been added|unknown chain/i.test(String(get(e, "message") || ""))) return 4902;
    return c == null ? null : c;
  }
  // Ask the wallet to switch to CHAINS[key]; add it first if the wallet does not know it. Resolves with the
  // chain id hex the wallet reports afterwards. Rejects with { code: 4001 } when the visitor declines.
  function switchChain(provider, key) {
    var c = CHAINS[key];
    if (!c) return Promise.reject(new Error("Unknown chain."));
    if (!isEip1193(provider)) return Promise.reject(new Error("No wallet connected."));
    return provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: c.hex }] }).then(null, function (e) {
      if (errCode(e) !== 4902) throw e;
      return provider.request({ method: "wallet_addEthereumChain", params: [addParams(c)] }).then(function () {
        // Some wallets add without switching; ask once more and ignore a second refusal of the same kind.
        return provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: c.hex }] }).then(null, function (e2) {
          if (errCode(e2) === 4001) throw e2;
        });
      });
    }).then(function () {
      return provider.request({ method: "eth_chainId", params: [] });
    });
  }

  // ---------- read-only wrapper ----------
  // The only methods the EVM page may send to a wallet or an RPC: reads, the account read, and chain switching.
  var READ_METHODS = Object.freeze(["eth_chainId", "eth_accounts", "eth_requestAccounts", "eth_call", "eth_getCode",
    "eth_getStorageAt", "eth_blockNumber", "eth_getLogs", "wallet_switchEthereumChain", "wallet_addEthereumChain"]);
  function readOnlyProvider(provider) {
    return Object.freeze({
      request: function (args) {
        var m = args && args.method;
        if (READ_METHODS.indexOf(m) < 0) return Promise.reject(new Error("Method not allowed on this page: " + String(m).slice(0, 40)));
        return Promise.resolve(provider.request({ method: m, params: args.params || [] }));
      }
    });
  }

  return Object.freeze({ cleanName: cleanName, okIcon: okIcon, solanaProviders: solanaProviders, evmFlagName: evmFlagName,
    discoverEvm: discoverEvm, waitFor: waitFor, CHAINS: CHAINS, chainByHex: chainByHex, addParams: addParams, errCode: errCode,
    switchChain: switchChain, READ_METHODS: READ_METHODS, readOnlyProvider: readOnlyProvider });
});
