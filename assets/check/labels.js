/*! SolWhale Labs Check: address labels (MIT). Static list, no network.
 * Every label names where it comes from. A label says what an address is; it is never a judgement of it.
 * Solana program ids were each read on mainnet on 6 Dec 2026 (executable account present).
 * Works in a browser (window.SWLCheckLabels) and in node (module.exports).
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SWLCheckLabels = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var SOLANA_DOCS = "https://solana.com/docs/core/programs";
  var SPL = "https://spl.solana.com";
  function L(name, kind, source) { return Object.freeze({ name: name, kind: kind, source: source }); }
  var SOLANA = Object.freeze({
    "11111111111111111111111111111111": L("System Program", "native program", SOLANA_DOCS),
    "ComputeBudget111111111111111111111111111111": L("Compute Budget Program", "native program", SOLANA_DOCS),
    "BPFLoaderUpgradeab1e11111111111111111111111": L("BPF Upgradeable Loader", "native program", SOLANA_DOCS),
    "Vote111111111111111111111111111111111111111": L("Vote Program", "native program", SOLANA_DOCS),
    "Stake11111111111111111111111111111111111111": L("Stake Program", "core program", SOLANA_DOCS),
    "AddressLookupTab1e1111111111111111111111111": L("Address Lookup Table Program", "core program", SOLANA_DOCS),
    "Sysvar1nstructions1111111111111111111111111": L("Instructions sysvar", "sysvar", SOLANA_DOCS),
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": L("SPL Token Program", "token program", SPL),
    "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": L("Token-2022 Program", "token program", SPL),
    "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL": L("Associated Token Account Program", "token program", SPL),
    "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr": L("Memo Program", "utility program", SPL),
    "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s": L("Metaplex Token Metadata", "metadata program", "https://developers.metaplex.com/token-metadata"),
    "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4": L("Jupiter Aggregator (swap router)", "swap router", "https://dev.jup.ag/docs"),
    "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": L("Raydium AMM, version 4 program", "AMM", "https://docs.raydium.io/raydium/protocol/developers/addresses"),
    "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C": L("Raydium CPMM", "AMM", "https://docs.raydium.io/raydium/protocol/developers/addresses"),
    "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK": L("Raydium CLMM", "AMM", "https://docs.raydium.io/raydium/protocol/developers/addresses"),
    "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc": L("Orca Whirlpools", "AMM", "https://dev.orca.so"),
    "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo": L("Meteora DLMM", "AMM", "https://docs.meteora.ag"),
    "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": L("Pump.fun bonding curve program", "launchpad", "https://github.com/pump-fun"),
    "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA": L("PumpSwap AMM", "AMM", "https://github.com/pump-fun"),
    "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf": L("Squads multisig, version 4 program", "multisig program", "https://docs.squads.so"),
    "1nc1nerator11111111111111111111111111111111": L("Solana incinerator (burn address)", "burn address", SOLANA_DOCS),
    "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1": L("Raydium AMM pool authority (version 4 program)", "pool authority", "https://docs.raydium.io/raydium/protocol/developers/addresses"),
    "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL": L("Raydium CPMM pool authority", "pool authority", "https://docs.raydium.io/raydium/protocol/developers/addresses"),
    "So11111111111111111111111111111111111111112": L("Wrapped SOL mint", "token mint", SPL),
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v": L("USDC mint (Circle)", "token mint", "https://developers.circle.com/stablecoins/usdc-contract-addresses")
  });
  var BASE = Object.freeze({
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": L("USDC on Base (Circle)", "token contract", "https://developers.circle.com/stablecoins/usdc-contract-addresses"),
    "0x4200000000000000000000000000000000000006": L("WETH on Base (OP Stack predeploy)", "token contract", "https://docs.base.org/base-chain/network-information/base-contracts"),
    "0x000000000022d473030f116ddee9f6b43ac78ba3": L("Permit2 (Uniswap)", "approval router", "https://docs.uniswap.org/contracts/v4/deployments")
  });
  // Ethereum and Robinhood Chain: only addresses an official page lists.
  var ETHEREUM = Object.freeze({
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": L("USDC on Ethereum (Circle)", "token contract", "https://developers.circle.com/stablecoins/usdc-contract-addresses"),
    "0x000000000022d473030f116ddee9f6b43ac78ba3": L("Permit2 (Uniswap)", "approval router", "https://docs.uniswap.org/contracts/v4/deployments")
  });
  var ROBINHOOD = Object.freeze({
    "0x5fc5360d0400a0fd4f2af552add042d716f1d168": L("USDG on Robinhood Chain", "token contract", "https://docs.robinhood.com/chain/contracts/"),
    "0x0bd7d308f8e1639fab988df18a8011f41eacad73": L("WETH on Robinhood Chain", "token contract", "https://docs.robinhood.com/chain/contracts/")
  });
  var BY_CHAIN = { base: BASE, ethereum: ETHEREUM, robinhood: ROBINHOOD };
  function get(chain, address) {
    if (!address) return null;
    if (chain === "solana") return Object.prototype.hasOwnProperty.call(SOLANA, address) ? SOLANA[address] : null;
    var a = String(address).toLowerCase();
    var t = Object.prototype.hasOwnProperty.call(BY_CHAIN, chain) ? BY_CHAIN[chain] : null;
    return t && Object.prototype.hasOwnProperty.call(t, a) ? t[a] : null;
  }
  return { SOLANA: SOLANA, BASE: BASE, ETHEREUM: ETHEREUM, ROBINHOOD: ROBINHOOD, get: get };
});
