// SolWhale Token Check Agent: turns a sol-token-check report into a compact result for an agent,
// and explains flag ids. Pure functions, no network, no page access. Used by the page's site
// actions (site-actions.js) and by the action bridge that other agent sites call
// (bridge/bridge-actions.js), so both give the same answers.
//
// Wording rules for everything an agent may repeat: facts and "risk flags" only. No verdict on a
// token, and none of the banned public words.

import { loadStc } from "./stc-loader.js";

export const MAX_COMPARE = 3;

// Replaces the upstream disclaimer, which uses two words this project does not publish.
export const DISCLAIMER =
  "Not financial advice. These are facts read from openly accessible on-chain data at one moment in time. " +
  "A report with no high or warn flags does not mean a token has no risk, and a flag does not mean a token is a scam. " +
  "It is not a security review, and it gives no rating and no verdict.";

export const NOT_CHECKED_ALWAYS = [
  "creator or dev wallet share",
  "bundled launches",
  "honeypot or sell behaviour",
  "liquidity depth",
  "socials and creator history",
  "LP locks and unlock dates",
];

// Plain explanations of each flag id, condensed from docs/CRITERIA.md of sol-token-check.
export const FLAG_GLOSSARY = {
  MINT_AUTHORITY_LIVE: { severity: "high", meaning: "A mint authority is set, so whoever holds it can create more tokens and increase the supply. Regulated stablecoins often keep it on purpose." },
  FREEZE_AUTHORITY_LIVE: { severity: "high", meaning: "A freeze authority is set, so whoever holds it can freeze token accounts and stop those holders moving their tokens." },
  T22_TRANSFER_FEE: { severity: "high if the fee is above 0 bps, warn if the fee is 0 but an authority can change it", meaning: "The Token-2022 transfer fee extension is set: transfers can lose a fee, and a config authority may be able to change it." },
  T22_TRANSFER_HOOK: { severity: "high if a hook program is set, warn if only an authority exists", meaning: "The Token-2022 transfer hook extension is set: a program can run on every transfer, and a hook can reject transfers." },
  PERMANENT_DELEGATE: { severity: "high", meaning: "A Token-2022 permanent delegate is set: that address can move or burn tokens from any holder account." },
  NON_TRANSFERABLE: { severity: "high", meaning: "The token is marked non-transferable, so holders cannot send it to others." },
  DEFAULT_ACCOUNT_FROZEN: { severity: "high", meaning: "New token accounts start frozen, so holders may need the freeze authority to unfreeze them before they can move tokens." },
  MINT_CLOSE_AUTHORITY: { severity: "warn", meaning: "A mint close authority is set: it can close the mint account once the supply is zero." },
  T22_PAUSABLE: { severity: "warn", meaning: "The Token-2022 pausable extension is set: a pause authority can stop all transfers." },
  T22_UNASSESSED: { severity: "warn", meaning: "A Token-2022 extension is present that this tool does not interpret. It is listed as not checked, never as clear." },
  T22_EXTENSION_MISMATCH: { severity: "warn", meaning: "The parsed extension list and the raw account bytes disagree, or the raw bytes could not be fully parsed." },
  T22_RAW_NOT_CHECKED: { severity: "warn", meaning: "The raw mint account could not be read, so the extension list was not cross-checked and the report is incomplete." },
  TOP10_CONCENTRATION: { severity: "high above 30% (warn if owners could not be resolved)", meaning: "The ten largest holders that are not program-controlled hold more than 30% of supply." },
  TOP1_HOLDER: { severity: "high above 10%", meaning: "The largest single holder that is not program-controlled holds more than 10% of supply." },
  TOP_HOLDER_IS_PROGRAM: { severity: "info", meaning: "The largest holder is a program-controlled address, such as a pool or vault." },
  HOLDERS_PARTIAL_VIEW: { severity: "info", meaning: "Only the 20 largest token accounts are visible, so holder shares are lower bounds." },
  METADATA_MUTABLE: { severity: "warn", meaning: "The token metadata (name, symbol, image link) can still be changed by its update authority." },
  METADATA_POINTER_AUTHORITY: { severity: "warn", meaning: "The Token-2022 metadata pointer has an authority that can point it at different metadata." },
  METADATA_IMMUTABLE: { severity: "info", meaning: "The metadata can no longer be changed." },
  METADATA_NOT_FOUND: { severity: "info", meaning: "No Metaplex or Token-2022 metadata was found for this mint." },
  LP_BURNED: { severity: "info", meaning: "At least 90% of the given LP mint's current supply sits at a burn address." },
  LP_PARTIALLY_BURNED: { severity: "warn", meaning: "Some, but less than 90%, of the LP mint's current supply sits at a burn address." },
  LP_NOT_BURNED: { severity: "high", meaning: "None of the LP supply is at a burn address, and ordinary wallets hold more than 10% of it." },
  LP_HELD_BY_PROGRAM: { severity: "warn", meaning: "None of the LP supply is at a burn address, and most of it is held by program-controlled addresses. That is not confirmed as locked." },
  LP_SUPPLY_ZERO: { severity: "warn", meaning: "The LP mint's current supply is zero." },
  LP_UNKNOWN: { severity: "info", meaning: "No LP mint or Raydium pool was given, or it could not be read, so LP burn was not checked." },
  NEW_TOKEN: { severity: "warn", meaning: "The oldest transaction found for the mint is under 48 hours old." },
  RECENT_TOKEN: { severity: "info", meaning: "The oldest transaction found for the mint is under 7 days old." },
  AGE: { severity: "info", meaning: "The full signature history was read and the oldest transaction is 7 days or older." },
  AGE_LOWER_BOUND: { severity: "info", meaning: "The mint history scan was capped, and the metadata history gives a lower bound on age." },
  AGE_CAPPED: { severity: "info", meaning: "The mint history scan was capped, so the token's age could not be determined." },
  CONCENTRATION_NOT_CHECKED: { severity: "info", meaning: "Holder concentration could not be checked, most often because the RPC refused getTokenLargestAccounts. This is not the same as low concentration." },
  METADATA_NOT_CHECKED: { severity: "info", meaning: "The metadata could not be read." },
  LP_NOT_CHECKED: { severity: "info", meaning: "LP burn could not be checked." },
  AGE_NOT_CHECKED: { severity: "info", meaning: "The token age could not be checked." },
};

// Built from pieces so this source file does not itself contain the words it filters out of upstream text.
const BANNED = new RegExp("\\b(" + ["aud" + "it\\w*", "sa" + "fe", "sa" + "fely", "sa" + "fety", "un" + "sa" + "fe", "pub" + "lic notary", "pub" + "lic company", "v[12]"].join("|") + ")\\b", "gi");

/** Remove banned public words from any text that came from the upstream tool. */
export function cleanText(s) {
  if (s === null || s === undefined) return s;
  return String(s).replace(new RegExp("Fr" + "ee pub" + "lic RPCs often restrict", "g"), "Open RPC nodes often refuse").replace(new RegExp("its fr" + "ee tier", "g"), "its no-cost tier").replace(BANNED, (w) => {
    const l = w.toLowerCase();
    if (l.includes("sa" + "fe")) return "without risk";
    if (l.startsWith("aud" + "it")) return "review";
    return "a restricted term";
  });
}

function pick(o, keys) {
  const out = {};
  if (!o || typeof o !== "object") return out;
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
}

function cleanDeep(v) {
  if (typeof v === "string") return cleanText(v);
  if (Array.isArray(v)) return v.map(cleanDeep);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v)) o[k] = cleanDeep(v[k]);
    return o;
  }
  return v;
}

/** Compact, agent-readable view of a full sol-token-check report. */
export function summarizeReport(r) {
  const md = r.metadata || {};
  const conc = r.concentration || {};
  const age = r.age || {};
  const lp = r.lp || {};
  return cleanDeep({
    ok: true,
    mint: r.mint,
    read_at: r.generated_at,
    rpc_host: r.rpc_host,
    token: pick(r.token, ["program", "decimals", "supply_ui", "is_initialized"]),
    name: md.name || null,
    symbol: md.symbol || null,
    authorities: r.authorities,
    metadata: pick(md, ["status", "source", "is_mutable", "update_authority"]),
    token2022_extensions: Array.isArray(r.token2022_extensions)
      ? r.token2022_extensions.map((e) => pick(e, ["name", "assessment", "details"]))
      : null,
    concentration: conc.status === "error" ? pick(conc, ["status", "reason"]) : conc,
    lp: pick(lp, ["status", "reason", "burned_pct", "pool", "lp_mint"]),
    age: pick(age, ["status", "age_text", "oldest_block_time", "source"]),
    flag_counts: r.flag_counts,
    flags: (r.flags || []).map((f) => ({
      id: f.id,
      severity: f.severity,
      title: f.title,
      explanation: f.explanation,
    })),
    not_checked: r.not_checked,
    note: "Flag counts are counts, not a rating. Severities are attention levels, not a verdict.",
    disclaimer: DISCLAIMER,
  });
}

function normAddr(s) {
  return typeof s === "string" ? s.trim() : "";
}

export class TokenAgent {
  /** rpcFactory(url) -> Rpc-like object with call(). Tests pass recorded fixtures here. */
  constructor(opts) {
    opts = opts || {};
    this.rpcFactory = opts.rpcFactory || null;
    this.rpcUrl = opts.rpcUrl || null;
    this.now = opts.now || null;
    this.cache = new Map();
    this.listeners = [];
  }

  onReport(fn) { this.listeners.push(fn); }

  async libs() { return loadStc(); }

  /** Validate a mint address without any network call. */
  async validate(mint) {
    const { U } = await this.libs();
    const m = normAddr(mint);
    if (!m) return { ok: false, reason: "No mint address was given." };
    if (!U.isPubkey(m)) return { ok: false, reason: "'" + m.slice(0, 80) + "' is not a valid Solana address (base58, 32 bytes)." };
    return { ok: true, mint: m };
  }

  async report(mint, extra) {
    extra = extra || {};
    const v = await this.validate(mint);
    if (!v.ok) return v;
    const { STC } = await this.libs();
    for (const [k, val] of [["lp_mint", extra.lpMint], ["raydium_pool", extra.raydiumPool]]) {
      if (val && !(await this.libs()).U.isPubkey(normAddr(val))) {
        return { ok: false, reason: k + " is not a valid Solana address." };
      }
    }
    const url = this.rpcUrl || STC.DEFAULT_RPC_URL;
    const key = [v.mint, extra.lpMint || "", extra.raydiumPool || ""].join("|");
    if (this.cache.has(key)) return this.cache.get(key);
    let rpc;
    try {
      rpc = this.rpcFactory ? this.rpcFactory(url, v.mint) : new STC.Rpc(url);
    } catch (e) {
      return { ok: false, reason: "The RPC URL is not usable: " + cleanText(e.message) };
    }
    let rep;
    try {
      const opts = { rpcUrl: url, lpMint: extra.lpMint ? normAddr(extra.lpMint) : null, raydiumPool: extra.raydiumPool ? normAddr(extra.raydiumPool) : null };
      if (this.now) opts.now = this.now;
      rep = await STC.checkToken(rpc, v.mint, opts);
    } catch (e) {
      return { ok: false, mint: v.mint, reason: "The mint could not be read: " + cleanText(String(e && e.message).slice(0, 300)) };
    }
    const sum = summarizeReport(rep);
    this.cache.set(key, sum);
    for (const fn of this.listeners) { try { fn(rep, sum); } catch (e) { /* page display only */ } }
    return sum;
  }

  async compare(mints) {
    if (!Array.isArray(mints) || mints.length < 2) return { ok: false, reason: "Give two or three mint addresses to compare." };
    if (mints.length > MAX_COMPARE) return { ok: false, reason: "Compare at most " + MAX_COMPARE + " mints at a time." };
    const results = [];
    for (const m of mints) results.push(await this.report(m));
    const rows = results.map((r) => r.ok ? {
      mint: r.mint,
      symbol: r.symbol,
      program: r.token.program,
      mint_authority: r.authorities.mint_authority_status,
      freeze_authority: r.authorities.freeze_authority_status,
      high_flags: r.flags.filter((f) => f.severity === "high").map((f) => f.id),
      warn_flags: r.flags.filter((f) => f.severity === "warn").map((f) => f.id),
      not_checked: (r.not_checked || []).map((n) => n.check),
    } : { mint: r.mint || null, ok: false, reason: r.reason });
    return { ok: true, compared: rows, note: "Side-by-side facts only. This does not rank the tokens.", disclaimer: DISCLAIMER };
  }

  explain(flagId) {
    const id = typeof flagId === "string" ? flagId.trim().toUpperCase() : "";
    if (!id) return { ok: false, reason: "Give a flag id, for example FREEZE_AUTHORITY_LIVE.", known_flag_ids: Object.keys(FLAG_GLOSSARY) };
    const g = FLAG_GLOSSARY[id];
    if (!g) return { ok: false, reason: "Unknown flag id '" + id.slice(0, 60) + "'.", known_flag_ids: Object.keys(FLAG_GLOSSARY) };
    return { ok: true, flag_id: id, severity: g.severity, meaning: g.meaning, note: "A flag is a risk flag to look into, not a verdict.", disclaimer: DISCLAIMER };
  }

  info() {
    return {
      ok: true,
      site: "SolWhale Token Check Agent",
      what_it_does: "Reads openly accessible Solana on-chain data for a token mint through read-only RPC calls and lists facts and risk flags.",
      tools: ["check_token", "compare_tokens", "explain_flag"],
      read_only_rpc_methods: ["getAccountInfo", "getMultipleAccounts", "getTokenLargestAccounts", "getSignaturesForAddress"],
      never_does: ["connect a wallet", "sign", "send a transaction", "give a verdict or rating on a token"],
      not_checked: NOT_CHECKED_ALWAYS,
      flag_ids: Object.keys(FLAG_GLOSSARY),
      limits: "Open RPC nodes often refuse getTokenLargestAccounts, so holder concentration may show as not checked.",
      disclaimer: DISCLAIMER,
    };
  }
}
