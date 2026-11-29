/*! SolWhale Dust Sweeper wallet bridge v1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 *
 * Connects through the site header wallet (window.SWLWallet from /assets/wallet.js: Phantom, Solflare,
 * Backpack and any Wallet Standard wallet), and asks that wallet to sign ONE transaction at a time:
 * solana:signAndSendTransaction, or solana:signTransaction followed by our own sendTransaction after the
 * signed message is checked again; Phantom's legacy provider uses request("signAndSendTransaction").
 * Never asks for a seed phrase or a secret key; keys stay in the wallet.
 */
(function (root) {
  "use strict";
  var C = root.SWLDustCore;
  var standard = [];
  function isSolanaWallet(w) {
    if (!w || !w.features || !w.features["standard:connect"]) return false;
    var f = w.features["solana:signAndSendTransaction"] || w.features["solana:signTransaction"];
    return !!f && (w.chains || []).some(function (c) { return String(c).indexOf("solana:") === 0; });
  }
  var api = Object.freeze({ register: function () {
    for (var i = 0; i < arguments.length; i++) if (isSolanaWallet(arguments[i]) && standard.indexOf(arguments[i]) < 0) standard.push(arguments[i]);
    try { root.dispatchEvent(new CustomEvent("swl:dust-wallets")); } catch (e) { /* old browser */ }
    return function () {};
  } });
  root.addEventListener("wallet-standard:register-wallet", function (e) { try { e.detail(api); } catch (_) {} });
  try { root.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api })); } catch (_) {}

  function anyInstalled() {
    return standard.length > 0 || !!(root.phantom && root.phantom.solana) || !!root.solflare || !!root.backpack;
  }
  function header() { return root.SWLWallet || null; }
  function address() { var H = header(); return H ? H.getAddress() : null; }
  // Opens the header wallet picker (or reuses the connected wallet). Resolves with the address.
  function connect() {
    var H = header();
    if (!H) return Promise.reject(C.DustError("The wallet button is still loading. Try again in a moment."));
    return H.connect();
  }
  function onChange(fn) {
    root.addEventListener("swl:wallet", function (e) { fn((e && e.detail && e.detail.address) || address()); });
  }
  function current() { var H = header(); return H ? H.getWallet() : null; }

  // Sign and send one checked message. check(messageBytes) re-runs the allow-list on what the wallet signed
  // (signTransaction path). Resolves with the base58 signature.
  function signAndSend(message, chain, rpc, check) {
    var g = current();
    if (!g || !address()) return Promise.reject(C.DustError("Connect a wallet first."));
    var tx = C.serializeUnsigned(message);
    if (g.kind === "standard") {
      var f = g.w.features || {};
      if (f["solana:signAndSendTransaction"]) {
        return f["solana:signAndSendTransaction"].signAndSendTransaction({ account: g.account, chain: chain, transaction: tx })
          .then(function (out) { var o = Array.isArray(out) ? out[0] : out; return C.b58encode(o.signature); });
      }
      if (f["solana:signTransaction"]) {
        return f["solana:signTransaction"].signTransaction({ account: g.account, chain: chain, transaction: tx }).then(function (out) {
          var signed = (Array.isArray(out) ? out[0] : out).signedTransaction;
          check(C.messageFromTx(signed).message);
          return rpc.call("sendTransaction", [C.toBase64(signed), { encoding: "base64", preflightCommitment: "confirmed" }]);
        });
      }
    }
    if (g.kind === "phantom-legacy" && g.w && g.w.request) {
      return g.w.request({ method: "signAndSendTransaction", params: { message: C.b58encode(message) } })
        .then(function (r) { return String(r.signature); });
    }
    return Promise.reject(C.DustError("This wallet can't sign here. Update it, or open this page in the wallet's own browser."));
  }

  root.SWLDustWallet = Object.freeze({ anyInstalled: anyInstalled, connect: connect, address: address, onChange: onChange,
    current: current, signAndSend: signAndSend });
})(typeof self !== "undefined" ? self : this);
