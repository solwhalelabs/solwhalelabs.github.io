/*! SolWhale Dust Sweeper core v1.0.0 (MIT, SolWhale Labs). Uses no third-party libraries.
 *
 * Pure functions, no network, no wallet:
 *   - classify token accounts (what can be closed: empty accounts only; what is disabled and why),
 *   - pick the default selection,
 *   - fee math: one rule for every close: 5% of the rent (lamports) the closed accounts return, integer lamports
 *     rounded down, taken in the SAME transaction as the closes (so a failed close fails the fee too); the user
 *     keeps 95%. Each transaction carries the fee for its own closes. A fee that rounds to 0 adds no instruction.
 *     previewSplit() turns those numbers plus the packed transaction count into the plain pre-sign line,
 *   - pack the chosen accounts into legacy transactions under the size limit,
 *   - build closeAccount / System transfer instructions,
 *   - decode a built message again and check it against an instruction allow-list before any
 *     wallet prompt: rent always goes back to the owner, and the ONLY other destination allowed is the
 *     Sales address below, for exactly the computed fee (never more than 5% of the rent being returned).
 * The base58 / message / PDA helpers follow assets/checkout/wallet-pay-core.js (an earlier SolWhale Labs file, MIT).
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLDustCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---- The one approved fee recipient. Any other non-owner destination is refused. ----
  var SALES_SOL = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";
  var FEE_BPS = 500n;           // 5% of the rent returned by every closed empty account
  var BPS = 10000n;
  // Lamports a 0-byte system account needs to exist, used only by the fee-waiver safety net. The page reads the live
  // value (getMinimumBalanceForRentExemption(0): 650,240 on mainnet on 29 Nov 2026) and passes it in; this older,
  // higher figure is only the fallback when that read fails, so an unreadable value can only waive more, never fail a tx.
  var RENT_EXEMPT_EMPTY_ACCOUNT = 890880n;
  var DUST_USD_MAX = 1;          // a balance worth at most $1 counts as dust
  // ---- Widely held mints: checked directly by the quick scan ----
  // Prices (for display on listed balances only): $1 for the USD stablecoins; the staked-SOL tokens from the
  // SOL price times LST_SOL_RATE_MAX (an upper bound: each is worth a little more than 1 SOL, about 1.1-1.35 today);
  // the rest have no price source on this page. Accounts that still hold tokens are never closed here.
  var COMMON_MINTS = [
    ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "USD Coin"], ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "Tether USD"],
    ["So11111111111111111111111111111111111111112", "wSOL", "Wrapped SOL"], ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "Bonk", "Bonk"],
    ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "JUP", "Jupiter"], ["EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "WIF", "dogwifhat"],
    ["jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", "JTO", "Jito"], ["HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", "PYTH", "Pyth Network"],
    ["4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", "RAY", "Raydium"], ["mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", "mSOL", "Marinade staked SOL"],
    ["J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", "JitoSOL", "Jito staked SOL"], ["bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", "bSOL", "BlazeStake staked SOL"],
    ["7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", "POPCAT", "Popcat"], ["rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", "RENDER", "Render"],
    ["2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", "PENGU", "Pudgy Penguins"], ["6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", "TRUMP", "Official Trump"],
    ["orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", "ORCA", "Orca"], ["MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", "MEW", "cat in a dogs world"],
    ["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "PYUSD", "PayPal USD", "2022"]
  ];
  var USD_STABLES = { "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v": "USDC", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB": "USDT",
    "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "PYUSD" };
  var SOL_LSTS = { "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So": "mSOL", "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn": "JitoSOL",
    "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1": "bSOL" };
  var LST_SOL_RATE_MAX = 1.5;
  var COMMON = {}; COMMON_MINTS.forEach(function (m) { COMMON[m[0]] = m[1]; });
  // Well-known symbols by their real mint (case-insensitive), so a lookalike token can be labelled as one.
  var REAL_BY_SYMBOL = { SOL: [NATIVE_MINT, "SOL"] };
  COMMON_MINTS.forEach(function (m) { REAL_BY_SYMBOL[m[1].toUpperCase()] = [m[0], m[1]]; });
  // The symbol to show for a row: a metadata symbol that matches a well-known one on a different mint gets
  // "(not the real X)". Empty when the token has no symbol.
  function displaySymbol(it) {
    var s = String((it && it.symbol) || "").trim(); if (!s) return "";
    var real = REAL_BY_SYMBOL[s.toUpperCase()];
    return real && it.mint !== real[0] ? s + " (not the real " + real[1] + ")" : s;
  }
  function okPrice(p) { return typeof p === "number" && isFinite(p) && p >= 0 ? p : null; }
  // USD per whole token for a widely held mint, or null when this page has no price for it.
  function commonUnitPrice(mint, solUsd) {
    if (USD_STABLES[mint]) return 1;
    if (SOL_LSTS[mint]) return okPrice(solUsd) !== null && solUsd > 0 ? solUsd * LST_SOL_RATE_MAX : null;
    return null;
  }
  var TX_SIZE_LIMIT = 1232;
  var TX_SIZE_BUDGET = 1100;     // room for a wallet that adds compute-budget instructions
  var MAX_ACCOUNTS_PER_TX = 16;

  var SYSTEM_PROGRAM = "11111111111111111111111111111111";
  var TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  var TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
  var ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
  var METADATA_PROGRAM = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
  var COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
  var NATIVE_MINT = "So11111111111111111111111111111111111111112";
  var IX_CLOSE = 9, IX_BURN_CHECKED = 15, IX_SYS_TRANSFER = 2;
  // Token-2022 transfer-fee extension: instruction 26, sub-instruction 4 = HarvestWithheldTokensToMint. Anyone may send
  // it; it moves the token issuer's withheld fees from the listed token accounts to the token's own mint account.
  // It never moves anything to the owner or to Sales, and it is the only non-close token instruction allowed here.
  var IX_TOKEN_FEE_EXT = 26, IX_HARVEST_TO_MINT = 4;

  // Token-2022 account extensions that hold no value and do not block closing an empty account.
  var OK_ACCOUNT_EXT = { immutableOwner: 1, memoTransfer: 1, cpiGuard: 1, transferHookAccount: 1,
    transferFeeAmount: 1, nonTransferableAccount: 1, pausableAccount: 1 };

  function DustError(msg, code) { var e = new Error(msg); e.name = "DustError"; e.code = code || "dust"; return e; }

  // ---- base58 ----
  var ALPHA = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  var AMAP = {}; for (var ai = 0; ai < ALPHA.length; ai++) AMAP[ALPHA[ai]] = ai;
  function b58encode(bytes) {
    var digits = [];
    for (var i = 0; i < bytes.length; i++) {
      var carry = bytes[i];
      for (var j = 0; j < digits.length; j++) { carry += digits[j] << 8; digits[j] = carry % 58; carry = (carry / 58) | 0; }
      while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
    }
    var out = "";
    for (var k = 0; k < bytes.length && bytes[k] === 0; k++) out += "1";
    for (var q = digits.length - 1; q >= 0; q--) out += ALPHA[digits[q]];
    return out;
  }
  function b58decode(str) {
    if (typeof str !== "string" || !str.length) throw DustError("empty base58 string");
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var carry = AMAP[str[i]];
      if (carry === undefined) throw DustError("invalid base58 character");
      for (var j = 0; j < bytes.length; j++) { carry += bytes[j] * 58; bytes[j] = carry & 0xff; carry >>= 8; }
      while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
    }
    for (var k = 0; k < str.length && str[k] === "1"; k++) bytes.push(0);
    return Uint8Array.from(bytes.reverse());
  }
  function pubkeyBytes(addr) {
    var b = b58decode(addr);
    if (b.length !== 32) throw DustError("not a 32-byte Solana address");
    return b;
  }
  function isPubkey(addr) { try { pubkeyBytes(addr); return true; } catch (e) { return false; } }
  // Address box: trim, then explain EVM-style input instead of a raw pattern error.
  function readAddressInput(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return { ok: false, value: s, error: "empty" };
    if (/^0x/i.test(s) || /^[0-9a-fA-F]{40}$/.test(s)) return { ok: false, value: s, error: "evm" };
    if (!isPubkey(s)) return { ok: false, value: s, error: "invalid" };
    return { ok: true, value: s, error: null };
  }

  // ---- bytes ----
  function concat(arrs) {
    var n = 0; arrs.forEach(function (a) { n += a.length; });
    var out = new Uint8Array(n), o = 0;
    arrs.forEach(function (a) { out.set(a, o); o += a.length; });
    return out;
  }
  function compactU16(n) { var out = []; for (;;) { var b = n & 0x7f; n >>= 7; if (n) out.push(b | 0x80); else { out.push(b); return out; } } }
  function readCompactU16(buf, o) { var v = 0, s = 0, b; do { b = buf[o.i++]; v |= (b & 0x7f) << s; s += 7; } while (b & 0x80); return v; }
  function u64le(v) { v = BigInt(v); if (v < 0n || v > 0xffffffffffffffffn) throw DustError("u64 out of range"); var out = new Uint8Array(8); for (var i = 0; i < 8; i++) { out[i] = Number(v & 0xffn); v >>= 8n; } return out; }
  function readU64le(b, off) { var v = 0n; for (var i = 7; i >= 0; i--) v = (v << 8n) | BigInt(b[off + i]); return v; }
  function toBase64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return typeof btoa === "function" ? btoa(s) : Buffer.from(bytes).toString("base64"); }
  function fromBase64(b64) {
    if (typeof atob === "function") { var s = atob(b64), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
    return Uint8Array.from(Buffer.from(b64, "base64"));
  }

  // ---- ed25519 on-curve check and program-derived addresses ----
  var P = (1n << 255n) - 19n;
  function mod(a) { var r = a % P; return r >= 0n ? r : r + P; }
  function pow(b, e) { var r = 1n; b = mod(b); while (e > 0n) { if (e & 1n) r = mod(r * b); b = mod(b * b); e >>= 1n; } return r; }
  var D = mod(-121665n * pow(121666n, P - 2n));
  var SQRT_M1 = pow(2n, (P - 1n) / 4n);
  function isOnCurve(bytes) {
    var y = 0n;
    for (var i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? bytes[i] & 0x7f : bytes[i]);
    var sign = (bytes[31] & 0x80) !== 0;
    if (y >= P) return false;
    var y2 = mod(y * y), u = mod(y2 - 1n), v = mod(D * y2 + 1n);
    var v3 = mod(v * v * v), v7 = mod(v3 * v3 * v);
    var x = mod(u * v3 * pow(mod(u * v7), (P - 5n) / 8n));
    var vx2 = mod(v * x * x);
    if (vx2 === u) { /* ok */ } else if (vx2 === mod(-u)) { x = mod(x * SQRT_M1); } else return false;
    if (x === 0n && sign) return false;
    return true;
  }
  var enc = new TextEncoder();
  function sha256(bytes) {
    var c = (typeof crypto !== "undefined" && crypto.subtle) ? crypto : null;
    if (!c) return Promise.reject(DustError("WebCrypto is not available"));
    return c.subtle.digest("SHA-256", bytes).then(function (h) { return new Uint8Array(h); });
  }
  function findProgramAddress(seeds, programId) {
    var prog = pubkeyBytes(programId), tag = enc.encode("ProgramDerivedAddress");
    function tryNonce(n) {
      if (n < 0) return Promise.reject(DustError("no viable program address"));
      return sha256(concat(seeds.concat([Uint8Array.of(n), prog, tag]))).then(function (h) {
        return isOnCurve(h) ? tryNonce(n - 1) : b58encode(h);
      });
    }
    return tryNonce(255);
  }
  function associatedTokenAddress(owner, mint, tokenProgram) {
    return findProgramAddress([pubkeyBytes(owner), pubkeyBytes(tokenProgram || TOKEN_PROGRAM), pubkeyBytes(mint)], ATA_PROGRAM);
  }
  function metadataAddress(mint) {
    return findProgramAddress([enc.encode("metadata"), pubkeyBytes(METADATA_PROGRAM), pubkeyBytes(mint)], METADATA_PROGRAM);
  }
  function editionAddress(mint) {
    return findProgramAddress([enc.encode("metadata"), pubkeyBytes(METADATA_PROGRAM), pubkeyBytes(mint), enc.encode("edition")], METADATA_PROGRAM);
  }
  // Metaplex token metadata: key(1) update_authority(32) mint(32) name(4+n) symbol(4+n) ...
  function parseMetadataNameSymbol(bytes) {
    try {
      if (!bytes || bytes.length < 69 || bytes[0] !== 4) return null;
      var o = 65, dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      function str() { var n = dv.getUint32(o, true); o += 4; if (n > 200 || o + n > bytes.length) throw 0; var s = new TextDecoder().decode(bytes.slice(o, o + n)); o += n; return s.replace(/\0+$/, "").trim(); }
      var name = str(), symbol = str();
      return { name: name, symbol: symbol };
    } catch (e) { return null; }
  }
  // Edition account key byte: 1 = Edition (print), 6 = MasterEditionV2, 2 = MasterEditionV1.
  function isEditionAccount(bytes) { return !!(bytes && bytes.length && (bytes[0] === 1 || bytes[0] === 2 || bytes[0] === 6)); }

  // ---- amounts ----
  function uiAmount(raw, decimals) {
    var s = BigInt(raw).toString(), d = Number(decimals) || 0;
    if (!d) return s;
    s = s.padStart(d + 1, "0");
    var w = s.slice(0, s.length - d), f = s.slice(s.length - d).replace(/0+$/, "");
    return f ? w + "." + f : w;
  }
  function lamportsToSol(l) { return uiAmount(BigInt(l), 9); }
  function fmtSol(l, places) {
    places = places == null ? 6 : places;
    var v = BigInt(l), neg = v < 0n; if (neg) v = -v;
    var s = v.toString().padStart(10, "0"), w = s.slice(0, s.length - 9), f = s.slice(s.length - 9, s.length - 9 + places);
    var out = (w + (places ? "." + f : "")).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
    if (out === "0" && v > 0n) out = "<0." + "0".repeat(Math.max(0, places - 1)) + "1";
    return (neg ? "-" : "") + out;
  }

  // ---- classification ----
  // acc: getTokenAccountsByOwner / getMultipleAccounts jsonParsed shape { pubkey, account: { lamports, owner, data: { parsed } } }
  // mint: { decimals, supply (string), nonTransferable, paused, edition (bool), name, symbol } or null
  // priceUsd: number (USD per whole token) or null when unknown. Unknown is never treated as dust.
  function classify(acc, owner, mint, priceUsd) {
    var a = acc && acc.account, p = a && a.data && a.data.parsed, info = (p && p.info) || {};
    var ta = info.tokenAmount || {};
    var item = {
      pubkey: acc && acc.pubkey, program: a && a.owner, mint: info.mint || null,
      lamports: a ? BigInt(a.lamports) : 0n, amountRaw: 0n, decimals: Number(ta.decimals || 0),
      ui: "0", usd: null, name: (mint && mint.name) || "", symbol: (mint && mint.symbol) || "",
      group: "empty", closable: true, needsBurn: false, preselect: false, disabledReason: null,
      isNative: false, isNft: false, feeBase: false, unitUsd: null, usdIsCap: false,
      needsHarvest: false, withheld: 0n, note: ""
    };
    function disable(group, why) { item.group = group || "blocked"; item.closable = false; item.preselect = false; item.disabledReason = why; return item; }
    if (!a) return disable("blocked", "Account not found.");
    if (a.owner !== TOKEN_PROGRAM && a.owner !== TOKEN_2022_PROGRAM) return disable("blocked", "Not a token account.");
    if (!p || p.type !== "account") return disable("blocked", "Account data could not be read.");
    try { item.amountRaw = BigInt(ta.amount || "0"); } catch (e) { return disable("blocked", "Token amount could not be read."); }
    item.ui = uiAmount(item.amountRaw, item.decimals);
    if (info.owner !== owner) return disable("blocked", "This account belongs to another wallet.");
    if (info.state === "frozen") return disable("blocked", "Frozen by the token issuer, so it can't be closed.");
    if (info.state !== "initialized") return disable("blocked", "Account is not initialized.");
    if (info.closeAuthority && info.closeAuthority !== owner) return disable("blocked", "Another address holds the close authority.");
    var exts = info.extensions || [];
    var withheld = 0n;   // Token-2022 transfer fees withheld on this account; an EMPTY account can still be closed (see below)
    var WITHHELD_WHY = "Holds withheld transfer fees, which the token issuer must collect first.";
    for (var i = 0; i < exts.length; i++) {
      var x = exts[i] || {}, name = x.extension;
      if (name === "transferFeeAmount") {
        var w = 0n; try { w = BigInt((x.state && x.state.withheldAmount) || 0); } catch (e) { w = 1n; }
        if (w > 0n) withheld = w;
      } else if (name === "confidentialTransferAccount" || name === "confidentialTransferFeeAmount") {
        return disable("blocked", "Uses confidential balances, which this tool does not close.");
      } else if (!OK_ACCOUNT_EXT[name]) {
        return disable("blocked", "Uses the Token-2022 extension '" + name + "', which this tool does not close.");
      }
    }
    var nonTransferable = !!(mint && mint.nonTransferable) || exts.some(function (x) { return x && x.extension === "nonTransferableAccount"; });
    item.isNative = info.isNative === true || item.mint === NATIVE_MINT;
    // Withheld fees block closing. The one case handled here: an EMPTY, non-wrapped Token-2022 account, where the fees can be
    // sent to the token's mint first (a harvest instruction, no burn). Anything else with withheld fees stays refused.
    if (withheld > 0n && (item.isNative || item.amountRaw !== 0n || a.owner !== TOKEN_2022_PROGRAM || !isPubkey(item.mint || ""))) return disable("blocked", WITHHELD_WHY);
    if (item.isNative) {
      // Empty wrapped SOL is an empty token account and can be closed. A wrapped balance is only listed.
      if (item.amountRaw === 0n) {
        item.group = "empty"; item.needsBurn = false; item.feeBase = true;
        item.preselect = true;
        return item;
      }
      return disable("wsol", "This account still holds wrapped SOL, so it isn't closed here.");
    }
    var nftLike = item.decimals === 0 && (item.amountRaw === 1n || (mint && String(mint.supply) === "1")) || !!(mint && mint.edition);
    item.isNft = !!nftLike;
    if (item.amountRaw === 0n) {
      item.group = "empty"; item.needsBurn = false; item.feeBase = true;
      item.preselect = !item.isNft;    // empty NFT accounts can be closed but are never pre-selected
      if (withheld > 0n) {
        // Needs the harvest first. Never pre-ticked: the owner chooses it, and the row says what the extra instruction does.
        item.needsHarvest = true; item.withheld = withheld; item.preselect = false;
        item.note = "This account holds " + uiAmount(withheld, item.decimals) + " of the token issuer's withheld transfer fees. Closing it first sends those fees to the token's own account (not to you, and not to us), then closes it.";
      }
      return item;
    }
    // Non-zero balance: listed, never closed here.
    if (item.isNft) return disable("nft", "This is an NFT, so it isn't closed here.");
    if (nonTransferable) return disable("blocked", "Non-transferable token; this tool does not close it while it still holds tokens.");
    if (mint && mint.paused) return disable("blocked", "The token issuer has paused this token.");
    if (COMMON[item.mint]) {
      priceUsd = USD_STABLES[item.mint] ? 1 : okPrice(priceUsd);
      item.usdIsCap = !!SOL_LSTS[item.mint];
    } else priceUsd = okPrice(priceUsd);
    item.unitUsd = priceUsd;
    if (priceUsd !== null) item.usd = Number(item.ui) * priceUsd;
    var why = "This account still holds tokens, so it can't be closed here.";
    if (item.usd !== null) why = (item.usdIsCap ? "Worth up to about $" : "Worth about $") + item.usd.toFixed(2) + ". This account still holds tokens, so it can't be closed here.";
    return disable("balance", why);
  }
  function defaultSelection(items) {
    var s = {}; items.forEach(function (it) { if (it.closable && it.preselect) s[it.pubkey] = true; }); return s;
  }

  // ---- fee math (BigInt lamports) ----
  // One rule for every close: fee = floor(5% of the rent lamports the closed accounts return). The rent of an account is its
  // lamports; for wrapped SOL the unwrapped balance is the user's own money, so only the account's rent (lamports minus
  // the wrapped amount) counts. This page only closes empty accounts, which use the same 5%.
  // salesLamports: the Sales account's current balance. Safety net: if it is 0 and the fee alone is below the
  // rent-exempt minimum of a 0-byte account, the transfer would fail the whole transaction, so the fee is waived for it.
  // The page only says "Our 5% is waived on this transaction."
  function feeOnRent(rentLamports) { return (BigInt(rentLamports) * FEE_BPS) / BPS; }
  function rentOf(it) {
    var l = BigInt(it.lamports);
    if (it.isNative) { var w = BigInt(it.amountRaw || 0n); return l > w ? l - w : 0n; }
    return l;
  }
  function feeFor(items, salesLamports, rentFloor) {
    var base = 0n, empties = 0n, wsol = 0n, gross = 0n;
    items.forEach(function (it) {
      var l = BigInt(it.lamports);
      gross += l; base += rentOf(it);
      if (it.isNative) wsol += l;
      else if (!it.needsBurn) empties += l;
    });
    var fee = feeOnRent(base);
    var skipped = null;
    var floor = rentFloor != null ? BigInt(rentFloor) : RENT_EXEMPT_EMPTY_ACCOUNT;
    if (fee > 0n && salesLamports != null && BigInt(salesLamports) === 0n && fee < floor) { fee = 0n; skipped = "fee-waived"; }
    return { feeBase: base, fee: fee, gross: gross, net: gross - fee, emptyRent: empties, wsolLamports: wsol, skipped: skipped };
  }
  // Sum feeFor() across the packed groups that will actually be signed. Percentages in the preview use this total,
  // not feeFor(all items) at once, so a per-transaction waiver or rounding cannot be hidden.
  function feeAcross(groups, salesLamports, rentFloor) {
    var acc = { feeBase: 0n, fee: 0n, gross: 0n, net: 0n, emptyRent: 0n, wsolLamports: 0n, skipped: null };
    (groups || []).forEach(function (g) {
      var x = feeFor(g, salesLamports, rentFloor);
      acc.feeBase += x.feeBase; acc.fee += x.fee; acc.gross += x.gross; acc.net += x.net;
      acc.emptyRent += x.emptyRent; acc.wsolLamports += x.wsolLamports;
      if (x.skipped) acc.skipped = x.skipped;
    });
    return acc;
  }
  // Plain pre-sign line from a feeFor / feeAcross result and the number of transactions that will be signed.
  // "95%" / "5%" are of the rent the closed accounts return, and only when that 5% is charged in full.
  // Wrapped SOL's unwrapped balance is included in what you receive but is not part of the 5%, so the line then
  // says "of reclaimed rent". A waived fee or a fee that rounds to 0 is named as such, never shown as 5%.
  function previewSplit(f, txCount) {
    var n = Number(txCount);
    if (!isFinite(n) || n < 1 || n !== Math.floor(n)) throw DustError("preview needs a transaction count");
    var txPhrase = n === 1 ? "one transaction" : n + " transactions";
    var mid = " \u00b7 ";
    var you = fmtSol(f.net, 9) + " SOL";
    if (f.fee > 0n && f.fee === feeOnRent(f.feeBase)) {
      var ofWhat = f.gross !== f.feeBase;
      return "You receive " + you + (ofWhat ? " (your wrapped SOL in full plus at least 95% of reclaimed rent)" : " (at least 95%)") + mid + "SolWhale fee " + fmtSol(f.fee, 9) + " SOL (5%" + (ofWhat ? " of reclaimed rent" : "") + ")" + mid + txPhrase;
    }
    if (f.fee === 0n && f.skipped) return "You receive " + you + mid + "SolWhale fee waived" + mid + txPhrase;
    if (f.fee === 0n) return "You receive " + you + mid + "SolWhale fee none" + mid + txPhrase;
    return "You receive " + you + mid + "SolWhale fee " + fmtSol(f.fee, 9) + " SOL" + mid + txPhrase;
  }

  // ---- scan summary and read-only share link ----
  // Plain numbers for one scan: what was found, and what closing every closable empty account would return. The SOL
  // figures use the same packing and fee code as the pre-sign summary, so the two always agree. Nothing here signs.
  function scanSummary(items, owner, salesLamports, rentFloor) {
    var s = { found: items.length, empty: 0, withTokens: 0, wrappedSol: 0, nfts: 0, other: 0, needHarvest: 0, txCount: 0,
      gross: 0n, fee: 0n, net: 0n, skipped: null };
    var closable = [];
    items.forEach(function (it) {
      if (it.closable) { closable.push(it); s.empty++; if (it.needsHarvest) s.needHarvest++; }
      else if (it.group === "balance") s.withTokens++;
      else if (it.group === "wsol") s.wrappedSol++;
      else if (it.group === "nft") s.nfts++;
      else s.other++;
    });
    if (closable.length) {
      var groups = pack(closable, owner), f = feeAcross(groups, salesLamports, rentFloor);
      s.txCount = groups.length; s.gross = f.gross; s.fee = f.fee; s.net = f.net; s.skipped = f.skipped;
    }
    return s;
  }
  // A line of plain text for "copy summary". Says what it is: a scan, not a result of closing anything.
  function scanSummaryText(s, who) {
    var t = ["Dust Sweeper scan" + (who ? " of " + who : "") + " (nothing was closed)",
      s.found + " token account" + (s.found === 1 ? "" : "s") + " found; " + s.empty + " empty and closable."];
    if (s.empty) t.push("If all " + s.empty + " were closed: " + fmtSol(s.gross, 9) + " SOL recovered, SolWhale Labs fee " + (s.fee > 0n ? fmtSol(s.fee, 9) + " SOL (5%)" : s.skipped ? "waived" : "none") + ", you receive " + fmtSol(s.net, 9) + " SOL in " + s.txCount + " transaction" + (s.txCount === 1 ? "" : "s") + ".");
    return t.join("\n");
  }
  // The read-only link carries the address after the #, so a browser never sends it to our site. Opening one only reads.
  var VIEW_HASH = /^#view=([1-9A-HJ-NP-Za-km-z]{32,44})$/;
  function parseViewHash(hash) { var m = VIEW_HASH.exec(String(hash == null ? "" : hash)); return m && isPubkey(m[1]) ? m[1] : null; }
  function viewLink(base, addr) {
    if (!isPubkey(addr)) throw DustError("not a Solana address");
    return String(base).split("#")[0] + "#view=" + addr;
  }

  // ---- instructions ----
  function closeIx(it, owner) {
    return { programId: it.program, keys: [
      { pubkey: it.pubkey, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false }], data: Uint8Array.of(IX_CLOSE) };
  }
  function feeIx(owner, to, lamports) {
    assertFeeRecipient(to);
    return { programId: SYSTEM_PROGRAM, keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: to, isSigner: false, isWritable: true }],
      data: concat([Uint8Array.of(IX_SYS_TRANSFER, 0, 0, 0), u64le(lamports)]) };
  }
  function assertFeeRecipient(addr) {
    if (addr !== SALES_SOL) throw DustError("refusing to build: the fee recipient is not the approved Sales address", "bad-recipient");
    return addr;
  }

  // ---- legacy message ----
  function compileMessage(feePayer, instructions, recentBlockhash) {
    var metas = {}; var order = [];
    function add(k, s, w) {
      if (!metas[k]) { metas[k] = { pubkey: k, isSigner: false, isWritable: false }; order.push(k); }
      metas[k].isSigner = metas[k].isSigner || s; metas[k].isWritable = metas[k].isWritable || w;
    }
    add(feePayer, true, true);
    instructions.forEach(function (ix) {
      ix.keys.forEach(function (k) { add(k.pubkey, k.isSigner, k.isWritable); });
      add(ix.programId, false, false);
    });
    var list = order.map(function (k) { return metas[k]; });
    var groups = [[], [], [], []];
    list.forEach(function (m) { groups[(m.isSigner ? 0 : 2) + (m.isWritable ? 0 : 1)].push(m); });
    var keys = groups[0].concat(groups[1], groups[2], groups[3]);
    var idx = {}; keys.forEach(function (m, i) { idx[m.pubkey] = i; });
    var bytes = [groups[0].length + groups[1].length, groups[1].length, groups[3].length].concat(compactU16(keys.length));
    var parts = [Uint8Array.from(bytes)];
    keys.forEach(function (m) { parts.push(pubkeyBytes(m.pubkey)); });
    parts.push(pubkeyBytes(recentBlockhash));
    parts.push(Uint8Array.from(compactU16(instructions.length)));
    instructions.forEach(function (ix) {
      var head = [idx[ix.programId]].concat(compactU16(ix.keys.length));
      ix.keys.forEach(function (k) { head.push(idx[k.pubkey]); });
      head = head.concat(compactU16(ix.data.length));
      parts.push(Uint8Array.from(head)); parts.push(ix.data);
    });
    return concat(parts);
  }
  function decodeMessage(msg) {
    var o = { i: 0 };
    if (msg[0] & 0x80) throw DustError("versioned messages are not used here");
    var header = { numRequiredSignatures: msg[o.i++], numReadonlySigned: msg[o.i++], numReadonlyUnsigned: msg[o.i++] };
    var nk = readCompactU16(msg, o), keys = [];
    for (var i = 0; i < nk; i++) { keys.push(b58encode(msg.slice(o.i, o.i + 32))); o.i += 32; }
    var blockhash = b58encode(msg.slice(o.i, o.i + 32)); o.i += 32;
    var ni = readCompactU16(msg, o), ixs = [];
    for (var j = 0; j < ni; j++) {
      var pid = msg[o.i++], na = readCompactU16(msg, o), accts = [];
      for (var a = 0; a < na; a++) accts.push(msg[o.i++]);
      var dl = readCompactU16(msg, o), data = msg.slice(o.i, o.i + dl); o.i += dl;
      ixs.push({ programIndex: pid, accounts: accts, data: data });
    }
    if (o.i !== msg.length) throw DustError("trailing bytes in message");
    function writable(i) {
      var ns = header.numRequiredSignatures;
      if (i < ns) return i < ns - header.numReadonlySigned;
      return i < nk - header.numReadonlyUnsigned;
    }
    return { header: header, keys: keys, recentBlockhash: blockhash,
      instructions: ixs.map(function (ix) {
        return { programId: keys[ix.programIndex], accounts: ix.accounts.map(function (k) {
          return { pubkey: keys[k], isSigner: k < header.numRequiredSignatures, isWritable: writable(k) }; }), data: ix.data };
      }) };
  }
  // True only if two messages are identical in everything but recentBlockhash: header, account keys (order and
  // flags), and every instruction's program, account metas and data bytes. Used before signing to prove the
  // fresh-blockhash rebuild is the transaction that was simulated and shown.
  function sameExceptBlockhash(m1, m2) {
    var a, b;
    try { a = decodeMessage(m1); b = decodeMessage(m2); } catch (e) { return false; }
    var h1 = a.header, h2 = b.header;
    if (h1.numRequiredSignatures !== h2.numRequiredSignatures || h1.numReadonlySigned !== h2.numReadonlySigned ||
      h1.numReadonlyUnsigned !== h2.numReadonlyUnsigned) return false;
    if (a.keys.length !== b.keys.length || a.instructions.length !== b.instructions.length) return false;
    for (var i = 0; i < a.keys.length; i++) if (a.keys[i] !== b.keys[i]) return false;
    for (var j = 0; j < a.instructions.length; j++) {
      var x = a.instructions[j], y = b.instructions[j];
      if (x.programId !== y.programId || x.accounts.length !== y.accounts.length || x.data.length !== y.data.length) return false;
      for (var k = 0; k < x.accounts.length; k++) {
        var p = x.accounts[k], q = y.accounts[k];
        if (p.pubkey !== q.pubkey || p.isSigner !== q.isSigner || p.isWritable !== q.isWritable) return false;
      }
      for (var d = 0; d < x.data.length; d++) if (x.data[d] !== y.data[d]) return false;
    }
    return true;
  }
  function serializeUnsigned(msg) { return concat([Uint8Array.of(1), new Uint8Array(64), msg]); }
  function messageFromTx(tx) { var o = { i: 0 }, n = readCompactU16(tx, o); return { message: tx.slice(o.i + 64 * n), signatures: n }; }

  // ---- packing ----
  function harvestIx(mint, sources) {
    if (!isPubkey(mint) || !sources.length) throw DustError("harvest needs a mint and at least one account");
    var keys = [{ pubkey: mint, isSigner: false, isWritable: true }];
    sources.forEach(function (s) { keys.push({ pubkey: s, isSigner: false, isWritable: true }); });
    return { programId: TOKEN_2022_PROGRAM, keys: keys, data: Uint8Array.of(IX_TOKEN_FEE_EXT, IX_HARVEST_TO_MINT) };
  }
  function instructionsFor(group, owner, feeLamports) {
    var ixs = [], byMint = {}, mints = [];
    group.forEach(function (it) {
      if (!it.needsHarvest) return;
      if (it.program !== TOKEN_2022_PROGRAM) throw DustError("only Token-2022 accounts can hold withheld transfer fees");
      if (!byMint[it.mint]) { byMint[it.mint] = []; mints.push(it.mint); }
      byMint[it.mint].push(it.pubkey);
    });
    mints.forEach(function (m) { ixs.push(harvestIx(m, byMint[m])); });
    group.forEach(function (it) { ixs.push(closeIx(it, owner)); });
    if (feeLamports > 0n) ixs.push(feeIx(owner, SALES_SOL, feeLamports));
    return ixs;
  }
  var DUMMY_BLOCKHASH = "11111111111111111111111111111111";
  function sizeOf(group, owner) {
    // Size with a worst-case fee transfer so adding the fee later never pushes the tx over budget.
    var m = compileMessage(owner, instructionsFor(group, owner, 1n), DUMMY_BLOCKHASH);
    return 1 + 64 + m.length;
  }
  // Pack the selected items; each group carries the fee for its own closes.
  function pack(items, owner, opts) {
    opts = opts || {};
    var budget = opts.sizeBudget || TX_SIZE_BUDGET, maxN = opts.maxPerTx || MAX_ACCOUNTS_PER_TX;
    items.forEach(function (it) {
      if (!it.closable) throw DustError("refusing to build: " + it.pubkey + " can't be closed (" + it.disabledReason + ")");
    });
    var ordered = items.slice();
    var groups = [], cur = [];
    ordered.forEach(function (it) {
      var trial = cur.concat([it]);
      if (cur.length && (trial.length > maxN || sizeOf(trial, owner) > budget)) { groups.push(cur); cur = [it]; }
      else cur = trial;
    });
    if (cur.length) groups.push(cur);
    return groups;
  }
  // Build one unsigned message for a packed group, then check it against the allow-list.
  // Defence in depth: only empty token accounts are closed. The raw amount is checked here, without
  // trusting the row's flags (closable, needsBurn).
  function assertEmptyClose(it) {
    var raw; try { raw = BigInt(it.amountRaw); } catch (e) { throw DustError("refused: token amount could not be read"); }
    if (raw !== 0n) throw DustError("refused: this tool only closes empty token accounts");
  }
  function buildTx(group, owner, recentBlockhash, salesLamports, rentFloor, solUsd) {
    if (!isPubkey(owner)) throw DustError("owner is not a Solana address");
    group.forEach(function (it) {
      if (!it.closable) throw DustError("refused: " + (it.disabledReason || "account can't be closed here"));
      assertEmptyClose(it);
    });
    var f = feeFor(group, salesLamports, rentFloor);
    var ixs = instructionsFor(group, owner, f.fee);
    var msg = compileMessage(owner, ixs, recentBlockhash);
    if (1 + 64 + msg.length > TX_SIZE_LIMIT) throw DustError("transaction too large");
    verifyMessage(msg, { owner: owner, items: group, fee: f.fee });
    return { message: msg, items: group, fee: f, size: 1 + 64 + msg.length };
  }

  // ---- allow-list check: run on every message before simulation and before signing ----
  // ctx: { owner, items (the accounts this tx is meant to close), fee (BigInt, computed), allowComputeBudget }
  function verifyMessage(msg, ctx) {
    var d = decodeMessage(msg), owner = ctx.owner;
    if (d.header.numRequiredSignatures !== 1) throw DustError("only the owner may sign", "allow-list");
    if (d.keys[0] !== owner) throw DustError("fee payer is not the owner", "allow-list");
    var want = {}; ctx.items.forEach(function (it) { want[it.pubkey] = it; });
    var closed = {}, burned = {}, harvested = {}, harvestMints = {}, transfers = 0, transferred = 0n, burns = 0, harvests = 0;
    d.instructions.forEach(function (ix) {
      var k = function (i) { return ix.accounts[i] && ix.accounts[i].pubkey; };
      if (ix.programId === TOKEN_2022_PROGRAM && ix.data.length === 2 && ix.data[0] === IX_TOKEN_FEE_EXT && ix.data[1] === IX_HARVEST_TO_MINT) {
        // Harvest withheld fees to the mint: only for chosen, empty accounts that need it, before they are closed.
        if (ix.accounts.length < 2) throw DustError("harvest has no accounts", "allow-list");
        var hm = k(0);
        if (ix.accounts[0].isSigner || !ix.accounts[0].isWritable) throw DustError("harvest mint account has unexpected flags", "allow-list");
        for (var hi = 1; hi < ix.accounts.length; hi++) {
          var src = want[k(hi)];
          if (!src || !src.needsHarvest || src.program !== TOKEN_2022_PROGRAM || src.mint !== hm) throw DustError("harvest on an account that was not chosen or has no withheld fees", "allow-list");
          if (ix.accounts[hi].isSigner || !ix.accounts[hi].isWritable) throw DustError("harvest source has unexpected flags", "allow-list");
          if (harvested[k(hi)] || closed[k(hi)]) throw DustError("harvest repeated or after the close", "allow-list");
          harvested[k(hi)] = true;
        }
        harvestMints[hm] = 1; harvests++;
        return;
      }
      if (ix.programId === TOKEN_PROGRAM || ix.programId === TOKEN_2022_PROGRAM) {
        var it = want[k(0)];
        if (!it || it.program !== ix.programId) throw DustError("token instruction on an account that was not chosen", "allow-list");
        if (ix.data[0] === IX_CLOSE && ix.data.length === 1) {
          if (ix.accounts.length !== 3) throw DustError("closeAccount has unexpected accounts", "allow-list");
          if (k(1) !== owner) throw DustError("closeAccount destination is not the owner", "allow-list");
          if (k(2) !== owner || !ix.accounts[2].isSigner) throw DustError("closeAccount authority is not the owner", "allow-list");
          if (closed[k(0)]) throw DustError("account closed twice", "allow-list");
          if (it.needsHarvest && !harvested[k(0)]) throw DustError("an account with withheld fees must be harvested before it is closed", "allow-list");
          if (it.needsBurn || (function () { try { return BigInt(it.amountRaw) !== 0n; } catch (e) { return true; } })()) throw DustError("account with a balance cannot be closed here", "allow-list");
          closed[k(0)] = true;
        } else if (ix.data[0] === IX_BURN_CHECKED) {
          throw DustError("burn instructions are not allowed", "allow-list");
        } else throw DustError("token instruction is not closeAccount", "allow-list");
      } else if (ix.programId === SYSTEM_PROGRAM) {
        if (ix.data.length !== 12 || ix.data[0] !== IX_SYS_TRANSFER || ix.data[1] || ix.data[2] || ix.data[3]) throw DustError("System instruction is not a transfer", "allow-list");
        if (ix.accounts.length !== 2 || k(0) !== owner) throw DustError("transfer is not from the owner", "allow-list");
        if (k(1) !== SALES_SOL) throw DustError("refusing: transfer to an address that is not the approved Sales address", "bad-recipient");
        transfers++; transferred += readU64le(ix.data, 4);
      } else if (ix.programId === COMPUTE_BUDGET_PROGRAM && ctx.allowComputeBudget) {
        if (ix.accounts.length) throw DustError("compute budget instruction with accounts", "allow-list");
        if (ix.data[0] !== 2 && ix.data[0] !== 3) throw DustError("unexpected compute budget instruction", "allow-list");
      } else throw DustError("instruction for a program that is not allowed: " + ix.programId, "allow-list");
    });
    ctx.items.forEach(function (it) { if (!closed[it.pubkey]) throw DustError("a chosen account is not closed", "allow-list"); });
    var fee = BigInt(ctx.fee || 0n);
    if (fee === 0n && transfers !== 0) throw DustError("unexpected transfer", "allow-list");
    if (fee > 0n && (transfers !== 1 || transferred !== fee)) throw DustError("fee transfer does not match the computed fee", "allow-list");
    // Whatever the caller computed, the transfer can never exceed 5% of the rent these accounts return.
    var maxFee = feeOnRent(ctx.items.reduce(function (n, it) { return n + rentOf(it); }, 0n));
    if (transferred > maxFee) throw DustError("fee transfer is more than 5% of the rent returned", "allow-list");
    // The fee transfer comes after every close (a wallet may add compute-budget instructions around them).
    var lastTok = -1, xferAt = -1;
    d.instructions.forEach(function (ix, n) { if (ix.programId === SYSTEM_PROGRAM) xferAt = n; else if (ix.programId === TOKEN_PROGRAM || ix.programId === TOKEN_2022_PROGRAM) lastTok = n; });
    if (transfers === 1 && xferAt < lastTok) throw DustError("the fee transfer must come after the closes", "allow-list");
    // Every writable non-signer key must be a chosen account, the owner or Sales.
    var okW = {}; okW[owner] = 1; if (fee > 0n) okW[SALES_SOL] = 1;
    Object.keys(harvestMints).forEach(function (m) { okW[m] = 1; });
    ctx.items.forEach(function (it) { okW[it.pubkey] = 1; });
    d.instructions.forEach(function (ix) { ix.accounts.forEach(function (m) {
      if (m.isWritable && !okW[m.pubkey]) throw DustError("unexpected writable account " + m.pubkey, "allow-list");
    }); });
    return { burns: burns, harvests: harvests, closes: Object.keys(closed).length, fee: transferred, recentBlockhash: d.recentBlockhash };
  }

  return {
    SALES_SOL: SALES_SOL, FEE_BPS: FEE_BPS, BPS: BPS,
    RENT_EXEMPT_EMPTY_ACCOUNT: RENT_EXEMPT_EMPTY_ACCOUNT, DUST_USD_MAX: DUST_USD_MAX,
    TX_SIZE_LIMIT: TX_SIZE_LIMIT, TX_SIZE_BUDGET: TX_SIZE_BUDGET, MAX_ACCOUNTS_PER_TX: MAX_ACCOUNTS_PER_TX,
    PROGRAMS: { SYSTEM: SYSTEM_PROGRAM, TOKEN: TOKEN_PROGRAM, TOKEN_2022: TOKEN_2022_PROGRAM, ATA: ATA_PROGRAM,
      METADATA: METADATA_PROGRAM, COMPUTE_BUDGET: COMPUTE_BUDGET_PROGRAM },
    NATIVE_MINT: NATIVE_MINT, COMMON_MINTS: COMMON_MINTS, USD_STABLES: USD_STABLES, SOL_LSTS: SOL_LSTS, LST_SOL_RATE_MAX: LST_SOL_RATE_MAX,
    commonUnitPrice: commonUnitPrice, assertEmptyClose: assertEmptyClose, displaySymbol: displaySymbol,
    b58encode: b58encode, b58decode: b58decode, isPubkey: isPubkey, readAddressInput: readAddressInput,
    toBase64: toBase64, fromBase64: fromBase64, u64le: u64le, readU64le: readU64le,
    findProgramAddress: findProgramAddress, associatedTokenAddress: associatedTokenAddress,
    metadataAddress: metadataAddress, editionAddress: editionAddress,
    parseMetadataNameSymbol: parseMetadataNameSymbol, isEditionAccount: isEditionAccount,
    uiAmount: uiAmount, lamportsToSol: lamportsToSol, fmtSol: fmtSol,
    classify: classify, defaultSelection: defaultSelection, feeFor: feeFor, feeAcross: feeAcross, feeOnRent: feeOnRent, rentOf: rentOf, previewSplit: previewSplit, assertFeeRecipient: assertFeeRecipient,
    closeIx: closeIx, feeIx: feeIx, harvestIx: harvestIx,
    scanSummary: scanSummary, scanSummaryText: scanSummaryText, parseViewHash: parseViewHash, viewLink: viewLink,
    compileMessage: compileMessage, decodeMessage: decodeMessage, serializeUnsigned: serializeUnsigned, messageFromTx: messageFromTx,
    pack: pack, buildTx: buildTx, verifyMessage: verifyMessage, sameExceptBlockhash: sameExceptBlockhash, DustError: DustError
  };
});
