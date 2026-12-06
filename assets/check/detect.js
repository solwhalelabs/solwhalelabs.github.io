/*! SolWhale Labs Check: input type detection (MIT). No network calls.
 * One box takes a Solana address or transaction signature, or an EVM address or transaction hash (Base, Ethereum or Robinhood Chain).
 * Explorer links (Solscan, Solana Explorer, SolanaFM, Basescan) are unwrapped to the value they carry.
 * Base58 decoding comes from the Token Check engine's util (window.STCUtil / require("stc-util.js")).
 * Works in a browser (window.SWLCheckDetect) and in node (module.exports).
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory(root.STCUtil || null);
  else root.SWLCheckDetect = factory(root.STCUtil);
})(typeof globalThis !== "undefined" ? globalThis : this, function (STCUtil) {
  "use strict";

  var MAX_LEN = 300;
  var B58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

  function util(U) { return U || STCUtil; }

  function b58bytes(s, U) {
    if (!B58.test(s)) return -1;
    try { return util(U).b58decode(s).length; } catch (e) { return -1; }
  }

  // Pull the value out of a pasted explorer URL. Returns { value, hint } where hint is a chain or kind guess.
  function unwrap(raw) {
    var v = String(raw == null ? "" : raw).trim();
    if (!/^https?:\/\//i.test(v)) return { value: v, hint: null };
    var u;
    try { u = new URL(v); } catch (e) { return { value: v, hint: null }; }
    var host = u.hostname.toLowerCase().replace(/^www\./, "");
    var parts = u.pathname.split("/").filter(Boolean);
    var sol = ["solscan.io", "explorer.solana.com", "solana.fm", "orbmarkets.io"];
    var evm = { "basescan.org": "base", "base.blockscout.com": "base", "etherscan.io": "ethereum", "robinhoodchain.blockscout.com": "robinhood" };
    if (sol.indexOf(host) >= 0 && parts.length >= 2) {
      if (u.searchParams.get("cluster") && u.searchParams.get("cluster") !== "mainnet") return { value: parts[1], hint: "solana-cluster:" + u.searchParams.get("cluster") };
      return { value: parts[1], hint: "solana" };
    }
    if (Object.prototype.hasOwnProperty.call(evm, host) && parts.length >= 2) return { value: parts[1], hint: "evm:" + evm[host] };
    return { value: v, hint: "unknown-url" };
  }

  /** detect(input) -> { ok, chain, type, value, message }
   *  chain: "solana" | "evm"; type: "address" | "signature" (Solana) | "address" | "tx" (EVM).
   *  For "evm", evmChain is the chain a pasted explorer link named ("base", "ethereum", "robinhood"), else null:
   *  the page reads the address or hash on every EVM chain it supports and lets the visitor pick. */
  function detect(input, U) {
    var s = String(input == null ? "" : input);
    if (s.length > MAX_LEN) return { ok: false, message: "That is too long. Paste one address, signature or transaction hash." };
    var w = unwrap(s);
    var v = w.value.trim();
    if (!v) return { ok: false, message: "Paste a wallet, token, program or transaction." };
    if (w.hint && w.hint.indexOf("solana-cluster:") === 0)
      return { ok: false, message: "That link points at a Solana test cluster. This page reads Solana mainnet only." };
    if (w.hint === "unknown-url") return { ok: false, message: "That link is not one this page can read. Paste the address or signature itself." };
    var evmChain = w.hint && w.hint.indexOf("evm:") === 0 ? w.hint.slice(4) : null;
    if (/^0x[0-9a-fA-F]{40}$/.test(v)) return { ok: true, chain: "evm", evmChain: evmChain, type: "address", value: v.toLowerCase() };
    if (/^0x[0-9a-fA-F]{64}$/.test(v)) return { ok: true, chain: "evm", evmChain: evmChain, type: "tx", value: v.toLowerCase() };
    if (/^(0x)?[0-9a-fA-F]+$/.test(v) && /^0x/i.test(v))
      return { ok: false, message: "An EVM address is 0x plus 40 hex characters; a transaction hash is 0x plus 64." };
    var n = b58bytes(v, U);
    if (n === 32 && v.length >= 32 && v.length <= 44) return { ok: true, chain: "solana", type: "address", value: v };
    if (n === 64 && v.length >= 64 && v.length <= 88) return { ok: true, chain: "solana", type: "signature", value: v };
    return { ok: false, message: "This doesn't look like a Solana address or signature, or an EVM (Base, Ethereum or Robinhood Chain) address or transaction hash." };
  }

  return { MAX_LEN: MAX_LEN, unwrap: unwrap, detect: detect };
});
