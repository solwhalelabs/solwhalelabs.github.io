/*! SolWhale Labs Check: the rule table (MIT). Pure functions, no network.
 * Every rule has an id, a weight in risk points, the condition that raises it, and the data it reads.
 * The page and /check/method/ list the same table; tools/test-check.js fails if they drift.
 * A rule's result is one of: "flag" (condition met, adds its points), "pass" (condition read and not met),
 * "info" (a fact worth showing, never adds points) or "not_checked" (the data could not be read; adds no points
 * and is counted separately, so a missing read never looks like a pass).
 * The total is the sum of points from flagged rules, capped at 100. It is a count of what the rules found,
 * not a prediction and not a verdict on a project.
 * Works in a browser (window.SWLCheckRules) and in node (module.exports).
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLCheckRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var METHOD_VERSION = "2026-12-06";
  var CAP = 100;
  var BANDS = [
    { min: 0, max: 0, key: "none", label: "No rule raised a flag" },
    { min: 1, max: 24, key: "low", label: "Low" },
    { min: 25, max: 49, key: "medium", label: "Medium" },
    { min: 50, max: CAP, key: "high", label: "High" }
  ];
  var KIND_NAMES = { token: "token mint", wallet: "wallet", program: "program", "token-account": "token account", account: "program-owned account", tx: "transaction", contract: "contract" };

  function R(r, s) { return { r: r, s: s || "" }; }
  var FLAG = function (s) { return R("flag", s); }, PASS = function (s) { return R("pass", s); },
      INFO = function (s) { return R("info", s); }, NC = function (s) { return R("not_checked", s); };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function plainAge(secs) {
    var days = Math.floor(secs / 86400), years = Math.floor(secs / 31557600);
    if (years >= 1) { var months = Math.floor((secs - years * 31557600) / 2629800); return years + " year" + (years === 1 ? "" : "s") + (months ? " and " + months + " month" + (months === 1 ? "" : "s") : ""); }
    if (days >= 60) return Math.floor(days / 30) + " months";
    if (days >= 2) return days + " days";
    var h = Math.floor(secs / 3600); return h >= 2 ? h + " hours" : "about an hour";
  }
  function dateText(iso) { var d = new Date(iso); return isNaN(d.getTime()) ? null : d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function pct(x) { return x == null ? "?" : (Math.round(x * 10) / 10).toFixed(1) + "%"; }
  function short(a) { a = String(a || ""); return a.length > 14 ? a.slice(0, 6) + "\u2026" + a.slice(-4) : a; }

  // ---- Token Check (sol-token-check) report helpers
  function tok(f) { return f.facts && f.facts.token; }
  function stcFlags(f, ids, sev) {
    var t = tok(f); if (!t) return [];
    return (t.flags || []).filter(function (x) { return ids.indexOf(x.id) >= 0 && (!sev || x.severity === sev); });
  }
  function stcSkipped(f, section) { var t = tok(f); return !t || (t.not_checked || []).some(function (x) { return x.check === section; }); }
  function isT22(f) { var t = tok(f); return t && t.token && t.token.program === "Token-2022"; }
  function stcRule(ids, sev, passText, opts) {
    opts = opts || {};
    return function (f) {
      var t = tok(f); if (!t) return NC("The token report did not load.");
      if (opts.section && stcSkipped(f, opts.section)) return NC("This part of the token read did not run.");
      if (opts.t22 && !isT22(f)) return PASS("Not a Token-2022 mint, so this extension cannot be set.");
      var hit = stcFlags(f, ids, sev);
      return hit.length ? FLAG(hit.map(function (x) { return x.title; }).join("; ")) : PASS(passText);
    };
  }
  function holders(f) { return f.facts && f.facts.holders; }
  function wtok(f) { return f.facts && f.facts.wallet_tokens; }

  var RULES = [
    // ------------------------------------------------------------ Solana token mint
    { id: "SOL-T01", chain: "solana", kinds: ["token"], name: "Mint authority", points: 25,
      when: "A mint authority is set, so more tokens can be created.", source: "getAccountInfo on the mint: mintAuthority",
      test: stcRule(["MINT_AUTHORITY_LIVE"], null, "No mint authority: the supply cannot be raised.") },
    { id: "SOL-T02", chain: "solana", kinds: ["token"], name: "Freeze authority", points: 20,
      when: "A freeze authority is set, so holders' token accounts can be frozen.", source: "getAccountInfo on the mint: freezeAuthority",
      test: stcRule(["FREEZE_AUTHORITY_LIVE"], null, "No freeze authority.") },
    { id: "SOL-T03", chain: "solana", kinds: ["token"], t22only: true, name: "Permanent delegate", points: 30,
      when: "A Token-2022 permanent delegate can move or burn tokens from any holder.", source: "Token-2022 extensions on the mint",
      test: stcRule(["PERMANENT_DELEGATE"], null, "No permanent delegate.", { t22: true }) },
    { id: "SOL-T04", chain: "solana", kinds: ["token"], t22only: true, name: "Transfer hook program", points: 20,
      when: "A transfer hook program runs on every transfer and can block it.", source: "Token-2022 extensions on the mint",
      test: stcRule(["T22_TRANSFER_HOOK"], "high", "No transfer hook program set.", { t22: true }) },
    { id: "SOL-T05", chain: "solana", kinds: ["token"], t22only: true, name: "Transfer hook can be set later", points: 8,
      when: "No hook program now, but an authority can set one.", source: "Token-2022 extensions on the mint",
      test: stcRule(["T22_TRANSFER_HOOK"], "warn", "No hook authority.", { t22: true }) },
    { id: "SOL-T06", chain: "solana", kinds: ["token"], t22only: true, name: "Transfer fee", points: 15,
      when: "A Token-2022 transfer fee above 0 is set.", source: "Token-2022 extensions on the mint",
      test: stcRule(["T22_TRANSFER_FEE"], "high", "No transfer fee.", { t22: true }) },
    { id: "SOL-T07", chain: "solana", kinds: ["token"], t22only: true, name: "Transfer fee can be turned on", points: 5,
      when: "The fee is 0 now, but an authority can raise it.", source: "Token-2022 extensions on the mint",
      test: stcRule(["T22_TRANSFER_FEE"], "warn", "No fee authority.", { t22: true }) },
    { id: "SOL-T08", chain: "solana", kinds: ["token"], t22only: true, name: "New accounts start frozen", points: 20,
      when: "New token accounts are created frozen and need the freeze authority to thaw them.", source: "Token-2022 extensions on the mint",
      test: stcRule(["DEFAULT_ACCOUNT_FROZEN"], null, "New accounts are not frozen by default.", { t22: true }) },
    { id: "SOL-T09", chain: "solana", kinds: ["token"], t22only: true, name: "Non-transferable", points: 20,
      when: "The token cannot be transferred at all.", source: "Token-2022 extensions on the mint",
      test: stcRule(["NON_TRANSFERABLE"], null, "Transfers are allowed.", { t22: true }) },
    { id: "SOL-T10", chain: "solana", kinds: ["token"], t22only: true, name: "Pausable", points: 10,
      when: "An authority can pause all transfers.", source: "Token-2022 extensions on the mint",
      test: stcRule(["T22_PAUSABLE"], null, "No pause extension.", { t22: true }) },
    { id: "SOL-T11", chain: "solana", kinds: ["token"], t22only: true, name: "Mint close authority", points: 5,
      when: "An authority can close the mint account.", source: "Token-2022 extensions on the mint",
      test: stcRule(["MINT_CLOSE_AUTHORITY"], null, "No close authority.", { t22: true }) },
    { id: "SOL-T12", chain: "solana", kinds: ["token"], t22only: true, name: "Extensions not read", points: 5,
      when: "A Token-2022 extension is present that the Token Check engine does not interpret.", source: "Token-2022 extensions on the mint",
      test: stcRule(["T22_UNASSESSED", "T22_RAW_NOT_CHECKED", "T22_EXTENSION_MISMATCH"], null, "Every extension present was read.", { t22: true }) },
    { id: "SOL-T13", chain: "solana", kinds: ["token"], name: "Metadata can be changed", points: 5,
      when: "The name, symbol or image can still be changed by an update authority.", source: "Metaplex metadata account or Token-2022 metadata",
      test: function (f) {
        if (!tok(f)) return NC("The token report did not load.");
        if (stcSkipped(f, "metadata")) return NC("The metadata read did not run.");
        var hit = stcFlags(f, ["METADATA_MUTABLE", "METADATA_POINTER_AUTHORITY"]);
        if (hit.length) return FLAG(hit.map(function (x) { return x.title; }).join("; "));
        if (stcFlags(f, ["METADATA_NOT_FOUND"]).length) return INFO("No metadata account was found, so there is no name to change.");
        return PASS("Metadata is fixed.");
      } },
    { id: "SOL-T14", chain: "solana", kinds: ["token"], name: "Top 10 wallets' share", points: 15,
      when: "The 10 largest ordinary wallets hold more than 30% of supply (pools, programs and burn addresses left out).", source: "Holder provider (PublicNode from your browser first, then the SolWhale Labs Worker): getTokenLargestAccounts, 20 largest accounts",
      test: function (f) {
        var h = holders(f); if (!h || h.status !== "ok" || h.top10_pct == null) return NC((h && h.reason) || "No holder data.");
        return h.top10_pct > 30 ? FLAG("Top 10 wallets hold " + pct(h.top10_pct) + " of supply.") : PASS("Top 10 wallets hold " + pct(h.top10_pct) + " of supply.");
      } },
    { id: "SOL-T15", chain: "solana", kinds: ["token"], name: "Largest wallet's share", points: 15,
      when: "One ordinary wallet holds more than 10% of supply.", source: "Holder provider (PublicNode from your browser first, then the SolWhale Labs Worker): getTokenLargestAccounts, 20 largest accounts",
      test: function (f) {
        var h = holders(f); if (!h || h.status !== "ok" || h.top1_pct == null) return NC((h && h.reason) || "No holder data.");
        return h.top1_pct > 10 ? FLAG("The largest wallet holds " + pct(h.top1_pct) + " of supply.") : PASS("The largest wallet holds " + pct(h.top1_pct) + " of supply.");
      } },
    { id: "SOL-T16", chain: "solana", kinds: ["token"], name: "Token age", points: 10,
      when: "The mint's first transaction is under 48 hours old.",
      source: "getSignaturesForAddress on the mint (up to 5,000 signatures), then on the metadata account if the mint history is too long. It also reads how far back the RPC keeps signatures. If that read does not reach the first transaction (it sits at the history limit, the mint has too many recent transactions to page to the start, or the read errors), the SolWhale Labs Worker is asked: it reads the mint's first successful transaction from Alchemy, oldest first (getTransactionsForAddress, one call, cached once found). If that gives no answer either, the age is shown as Info (We couldn't find when this token was created) and this rule does not flag.",
      test: function (f) {
        if (!tok(f)) return NC("The token report did not load.");
        if (stcSkipped(f, "age")) return NC("The age read did not run.");
        var a = tok(f).age || {};
        if (a.status === "unknown" || a.status === "error") return NC(a.reason || "The age could not be read.");
        var years = typeof a.age_seconds === "number" ? Math.floor(a.age_seconds / 31557600) : 0;
        var bound = a.status === "lower_bound" || a.status === "capped" || a.status === "truncated" || a.capped || a.history_truncated;
        if (!bound && a.status === "approximate" && typeof a.age_seconds === "number") {
          var from = a.worker_age ? "first transaction " : "oldest signature ";
          var hit = stcFlags(f, ["NEW_TOKEN"]);
          if (hit.length) return FLAG(hit[0].title + " (" + from + a.age_text + " ago).");
          if (stcFlags(f, ["RECENT_TOKEN"]).length) return INFO("Under 7 days old (" + from + a.age_text + " ago).");
          if (a.worker_age) { var when = dateText(a.oldest_block_time); return PASS("About " + plainAge(a.age_seconds) + " old." + (when ? " Its first transaction was on " + when + "." : "")); }
          return PASS("About " + a.age_text + " old, from the oldest signature.");
        }
        if (years >= 1) {
          return PASS("Over " + years + " year" + (years === 1 ? "" : "s") + " old. The first transaction is further back than this check could reach.");
        }
        if (typeof a.age_seconds === "number" && a.age_seconds >= 48 * 3600) {
          return INFO("We couldn't find when this token was created, but it is at least 48 hours old.");
        }
        if (a.history_truncated) {
          return INFO("We couldn't find when this token was created. The data source we read only keeps recent history. The token could be under 48 hours old or much older.");
        }
        if (typeof a.age_seconds === "number" || a.status === "capped" || a.status === "lower_bound" || a.status === "truncated" || a.capped) {
          return INFO("We couldn't find when this token was created. It has too many recent transactions for us to reach its first one. The token could be under 48 hours old or much older.");
        }
        return NC(a.reason || "The age could not be read.");
      } },

    // ------------------------------------------------------------ Solana program
    { id: "SOL-P01", chain: "solana", kinds: ["program"], name: "Upgradeable code", points: 20,
      when: "An upgrade authority is set, so the program's code can be replaced.", source: "Program data account (BPF Upgradeable Loader): upgrade authority",
      test: function (f) { var p = f.facts.program || {};
        if (p.upgradeable == null) return NC("The upgrade authority could not be read.");
        return p.upgradeable ? FLAG("Upgrade authority: " + p.upgrade_authority + (p.authority_label ? " (" + p.authority_label + ")" : "") + ".")
                             : PASS(p.loader === "BPFLoaderUpgradeab1e11111111111111111111111" || !p.loader_name ? "No upgrade authority: the code is fixed." : "Cannot be upgraded (" + p.loader_name + ")."); } },
    { id: "SOL-P02", chain: "solana", kinds: ["program"], name: "Upgrade authority is one key", points: 10,
      when: "The upgrade authority is an ordinary key address, so one key can sign an upgrade.", source: "Upgrade authority address: on the ed25519 curve or not",
      test: function (f) { var p = f.facts.program || {};
        if (p.upgradeable == null) return NC("The upgrade authority could not be read.");
        if (!p.upgradeable) return PASS("No upgrade authority.");
        if (p.authority_on_curve == null) return NC("The authority address could not be decoded.");
        return p.authority_on_curve ? FLAG("The authority is an ordinary key address.")
                                    : PASS("The authority is a program-derived address, often a multisig or governance program."); } },
    { id: "SOL-P03", chain: "solana", kinds: ["program"], name: "Recent code change", points: 5,
      when: "The program was deployed or upgraded in the last 7 days.", source: "Program data account: last deploy slot, against the current slot",
      test: function (f) { var p = f.facts.program || {};
        if (p.upgradeable === false && p.last_deploy_slot == null) return PASS("No deploy slot to read on this loader.");
        if (p.deploy_age_days == null) return NC("The last deploy slot could not be read.");
        var d = Math.floor(p.deploy_age_days);
        return p.deploy_age_days < 7 ? FLAG("Last deployed about " + d + " day" + (d === 1 ? "" : "s") + " ago.") : PASS("Last deployed about " + d + " days ago."); } },

    // ------------------------------------------------------------ Solana wallet and other accounts
    { id: "SOL-W01", chain: "solana", kinds: ["wallet"], name: "New wallet", points: 10,
      when: "Fewer than 100 transactions, and the oldest one is under 7 days old.", source: "getSignaturesForAddress (last 100)",
      test: function (f) { var a = f.facts.activity;
        if (f.facts.exists === false && a && a.count === 0) return INFO("No account and no transactions at this address.");
        if (!a) return NC("Recent transactions could not be read.");
        if (a.count === 0) return INFO("No transactions found.");
        if (a.window_full) return INFO("100 or more recent transactions; first activity is older than that window.");
        var d = Math.floor(a.oldest_age_days);
        return a.oldest_age_days < 7 ? FLAG("Oldest transaction is about " + d + " day" + (d === 1 ? "" : "s") + " old.") : PASS("Oldest transaction is about " + d + " days old."); } },
    { id: "SOL-W02", chain: "solana", kinds: ["wallet", "account"], name: "Mostly failed transactions", points: 5,
      when: "At least 10 recent transactions and half or more of them failed.", source: "getSignaturesForAddress (last 100): err field",
      test: function (f) { var a = f.facts.activity;
        if (!a) return NC("Recent transactions could not be read.");
        if (a.count < 10) return INFO("Too few transactions to judge (" + a.count + ").");
        return a.failed / a.count >= 0.5 ? FLAG(a.failed + " of " + a.count + " recent transactions failed.") : PASS(a.failed + " of " + a.count + " recent transactions failed."); } },
    { id: "SOL-W03", chain: "solana", kinds: ["wallet", "account"], name: "Key or program address", points: 0,
      when: "Shows whether the address is an ordinary key address (on the curve) or program-derived.", source: "ed25519 curve test on the address",
      test: function (f) { var c = f.facts.on_curve;
        return c == null ? NC("The address could not be decoded.") : INFO(c ? "Ordinary key address: someone can hold its key." : "Program-derived address: no one holds a key; a program signs for it."); } },
    { id: "SOL-W04", chain: "solana", kinds: ["wallet"], name: "Token accounts", points: 0,
      when: "Shows how many token accounts the wallet has, how many hold a balance, and the rent sitting in empty ones.", source: "Holder provider: getTokenAccountsByOwner on both token programs (counts only)",
      test: function (f) { var w = wtok(f); if (!w || w.status !== "ok") return NC((w && w.reason) || "Token accounts were not read.");
        var s = w.token_accounts + " token account" + (w.token_accounts === 1 ? "" : "s") + ": " + w.with_balance + " with a balance, " + w.empty_accounts + " empty";
        if (w.empty_accounts) s += " (about " + w.empty_rent_sol + " SOL of rent could be reclaimed)";
        if (w.nft_like) s += "; " + w.nft_like + " with a single whole token (often an NFT)";
        if (w.token_2022_accounts) s += "; " + w.token_2022_accounts + " on Token-2022";
        return INFO(s + "."); } },
    { id: "SOL-W05", chain: "solana", kinds: ["wallet"], name: "Delegates on token accounts", points: 10,
      when: "At least one token account lets another address move tokens (a delegate with an amount above zero).", source: "Holder provider: getTokenAccountsByOwner (delegate and delegated amount)",
      test: function (f) { var w = wtok(f); if (!w || w.status !== "ok") return NC((w && w.reason) || "Token accounts were not read.");
        if (!w.delegated_accounts) return PASS("No token account has a delegate with an amount above zero.");
        var names = (w.delegates || []).slice(0, 3).map(function (d) { return "delegate " + short(d.delegate) + " on mint " + short(d.mint); }).join("; ");
        return FLAG(w.delegated_accounts + " token account" + (w.delegated_accounts === 1 ? "" : "s") + " let another address move tokens" + (names ? " (" + names + (w.delegated_accounts > 3 ? "; more not shown" : "") + ")" : "") + "."); } },
    { id: "SOL-W06", chain: "solana", kinds: ["wallet"], name: "Frozen token accounts", points: 5,
      when: "At least one token account is frozen by a token's freeze authority.", source: "Holder provider: getTokenAccountsByOwner (account state)",
      test: function (f) { var w = wtok(f); if (!w || w.status !== "ok") return NC((w && w.reason) || "Token accounts were not read.");
        return w.frozen_accounts ? FLAG(w.frozen_accounts + " token account" + (w.frozen_accounts === 1 ? " is" : "s are") + " frozen.") : PASS("No frozen token accounts."); } },
    { id: "SOL-A01", chain: "solana", kinds: ["token-account"], name: "Token account frozen", points: 10,
      when: "The token account is frozen and cannot send tokens.", source: "getAccountInfo on the token account: state",
      test: function (f) { var t = f.facts.token_account || {}; return t.state ? (t.state === "frozen" ? FLAG("Frozen.") : PASS("State: " + t.state + ".")) : NC("State not read."); } },
    { id: "SOL-A02", chain: "solana", kinds: ["token-account"], name: "Delegate on the token account", points: 15,
      when: "A delegate can move tokens out of this account.", source: "getAccountInfo on the token account: delegate",
      test: function (f) { var t = f.facts.token_account || {}; return t.delegate ? FLAG("Delegate " + t.delegate + " can move up to " + (t.delegated_amount || "?") + " tokens.") : PASS("No delegate."); } },
    { id: "SOL-A03", chain: "solana", kinds: ["token-account"], name: "Close authority set", points: 5,
      when: "Someone other than the owner can close this token account.", source: "getAccountInfo on the token account: closeAuthority",
      test: function (f) { var t = f.facts.token_account || {}; return t.close_authority && t.close_authority !== t.owner ? FLAG("Close authority: " + t.close_authority + ".") : PASS("Only the owner can close it."); } },
    { id: "SOL-A04", chain: "solana", kinds: ["account"], name: "Owner program", points: 0,
      when: "Shows which program owns this account.", source: "getAccountInfo: owner",
      test: function (f) { return f.facts.exists === false ? INFO("No account at this address.") : INFO("Owned by " + (f.facts.owner_label || f.facts.owner) + "."); } },

    // ------------------------------------------------------------ Solana transaction
    { id: "SOL-X01", chain: "solana", kinds: ["tx"], name: "Result", points: 0,
      when: "Shows whether the transaction succeeded.", source: "getTransaction: meta.err",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found."); return INFO(f.facts.succeeded ? "Succeeded." : "Failed: " + f.facts.error); } },
    { id: "SOL-X02", chain: "solana", kinds: ["tx"], name: "Token approval", points: 20,
      when: "The transaction gives a delegate permission to move someone's tokens (SPL Token approve).", source: "getTransaction (jsonParsed): spl-token approve and approveChecked, outer and inner",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found."); var a = f.facts.approvals || [];
        return a.length ? FLAG(a.map(function (x) { return "Delegate " + x.delegate + " on " + short(x.source); }).join("; ")) : PASS("No token approvals."); } },
    { id: "SOL-X03", chain: "solana", kinds: ["tx"], name: "Token account owner changed", points: 30,
      when: "The owner of a token account is handed to another address (SPL Token setAuthority, accountOwner).", source: "getTransaction (jsonParsed): spl-token setAuthority",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found."); var a = f.facts.owner_changes || [];
        return a.length ? FLAG(a.map(function (x) { return short(x.account) + " now owned by " + x.new_authority; }).join("; ")) : PASS("No token account changed owner."); } },
    { id: "SOL-X04", chain: "solana", kinds: ["tx"], name: "Mint or freeze authority changed", points: 10,
      when: "A token's mint or freeze authority is handed to another address or removed.", source: "getTransaction (jsonParsed): spl-token setAuthority",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found."); var a = f.facts.authority_changes || [];
        return a.length ? FLAG(a.map(function (x) { return x.type + " on " + short(x.account) + (x.new_authority ? " set to " + x.new_authority : " removed"); }).join("; ")) : PASS("No authority changes."); } },
    { id: "SOL-X05", chain: "solana", kinds: ["tx"], name: "Signer's wallet handed to a program", points: 30,
      when: "A signing wallet is assigned to a program other than the System Program (System assign).", source: "getTransaction (jsonParsed): system assign",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found.");
        var a = (f.facts.assigns || []).filter(function (x) { return (f.facts.signers || []).indexOf(x.account) >= 0 && x.new_owner !== "11111111111111111111111111111111"; });
        return a.length ? FLAG(a.map(function (x) { return short(x.account) + " assigned to " + x.new_owner; }).join("; ")) : PASS("No signer was assigned to a program."); } },
    { id: "SOL-X06", chain: "solana", kinds: ["tx"], name: "Durable nonce", points: 10,
      when: "The transaction uses a durable nonce, so it could be signed long before it was sent.", source: "getTransaction (jsonParsed): first instruction is advanceNonce",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found."); return f.facts.durable_nonce ? FLAG("Starts with advanceNonce.") : PASS("Uses a recent blockhash."); } },
    { id: "SOL-X07", chain: "solana", kinds: ["tx"], name: "Programs called", points: 0,
      when: "Lists the programs the transaction called and how many are not on our label list.", source: "getTransaction: program ids, against the label list",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found."); var p = f.facts.programs || [], u = f.facts.unlabelled_programs || [];
        return INFO(p.length + " program" + (p.length === 1 ? "" : "s") + " called; " + u.length + " not on our label list."); } },

    // ------------------------------------------------------------ Base contract (EVM Token Check engine)
    { id: "BASE-C01", chain: "base", kinds: ["contract"], name: "Owner address", points: 10,
      when: "owner() returns a non-zero address that controls admin functions.", source: "eth_call owner()",
      test: function (f) { var c = f.facts.contract; if (!c) return NC("Contract not read."); var o = c.owner || {};
        if (!o.answered) return INFO("owner() did not answer; the contract may use another access pattern.");
        return o.is_zero_address ? PASS("owner() is the zero address (renounced).") : FLAG("owner() is " + o.address + "."); } },
    { id: "BASE-C02", chain: "base", kinds: ["contract"], name: "Upgradeable proxy", points: 20,
      when: "A proxy implementation slot is set (EIP-1967, or the older zos slot), so the code behind the address can be swapped.", source: "eth_getStorageAt on the EIP-1967 and zos implementation slots",
      test: function (f) { var c = f.facts.contract; if (!c) return NC("Contract not read.");
        if ((c.not_checked || []).some(function (x) { return x.item === "eip1967.implementation"; })) return NC("The implementation slot could not be read.");
        if (c.eip1967 && c.eip1967.implementation) return FLAG("Implementation (EIP-1967 slot): " + c.eip1967.implementation + ".");
        if (f.facts.legacy_proxy) return FLAG("Implementation (older zos proxy slot): " + f.facts.legacy_proxy.implementation + ".");
        return PASS("No implementation in the EIP-1967 or zos proxy slots (other proxy patterns are not read)."); } },
    { id: "BASE-C03", chain: "base", kinds: ["contract"], name: "Paused now", points: 25,
      when: "paused() returns true.", source: "eth_call paused()",
      test: function (f) { var c = f.facts.contract; if (!c) return NC("Contract not read."); var p = c.paused || {};
        if (!p.answered) return INFO("paused() did not answer."); return p.value ? FLAG("paused() is true.") : PASS("paused() is false."); } },
    { id: "BASE-C04", chain: "base", kinds: ["contract"], name: "Mint function in code", points: 10,
      when: "A common mint selector is in the bytecode (or the proxy implementation's).", source: "eth_getCode, selector scan",
      test: selRule("mint") },
    { id: "BASE-C05", chain: "base", kinds: ["contract"], name: "Blacklist functions in code", points: 15,
      when: "A common blacklist selector is in the bytecode (or the proxy implementation's).", source: "eth_getCode, selector scan",
      test: selRule("blacklist") },
    { id: "BASE-C06", chain: "base", kinds: ["contract"], name: "Pause functions in code", points: 5,
      when: "pause() or unpause() is in the bytecode (or the proxy implementation's).", source: "eth_getCode, selector scan",
      test: selRule("pause", ["paused()"]) },
    { id: "BASE-W01", chain: "base", kinds: ["wallet"], name: "Code delegation (EIP-7702)", points: 15,
      when: "The account has delegated its code to a contract, which runs whenever the account is called.", source: "eth_getCode (0xef0100 prefix)",
      test: function (f) { return f.facts.delegated_to ? FLAG("Delegates to " + f.facts.delegated_to + (f.facts.delegated_label ? " (" + f.facts.delegated_label + ")" : "") + ".") : PASS("No code delegation."); } },
    { id: "BASE-W02", chain: "base", kinds: ["wallet"], name: "Sent transactions", points: 0,
      when: "Shows how many transactions this address has sent.", source: "eth_getTransactionCount",
      test: function (f) { return f.facts.nonce == null ? NC("Not read.") : INFO(f.facts.nonce === 0 ? "No transactions sent from this address." : f.facts.nonce + " transactions sent."); } },

    // ------------------------------------------------------------ Base transaction
    { id: "BASE-X01", chain: "base", kinds: ["tx"], name: "Result", points: 0,
      when: "Shows whether the transaction succeeded.", source: "eth_getTransactionReceipt: status",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found on " + (f.chain_name || "this chain") + "."); return f.facts.status ? INFO(f.facts.status === "success" ? "Succeeded." : "Failed (reverted).") : NC("No receipt yet."); } },
    { id: "BASE-X02", chain: "base", kinds: ["tx"], name: "Unlimited token approval", points: 25,
      when: "An ERC-20 approval of 2^255 or more (often the maximum) is given to a spender.", source: "approve() call data and Approval events in the receipt",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found on " + (f.chain_name || "this chain") + "."); var a = (f.facts.approvals || []).filter(function (x) { return x.unlimited; });
        return a.length ? FLAG(a.map(function (x) { return "Spender " + x.spender + " on token " + short(x.token); }).join("; ")) : PASS("No unlimited approvals."); } },
    { id: "BASE-X03", chain: "base", kinds: ["tx"], name: "Token approval", points: 10,
      when: "A limited ERC-20 approval is given to a spender.", source: "approve() call data and Approval events in the receipt",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found on " + (f.chain_name || "this chain") + "."); var a = (f.facts.approvals || []).filter(function (x) { return !x.unlimited; });
        return a.length ? FLAG(a.map(function (x) { return "Spender " + x.spender + " on token " + short(x.token); }).join("; ")) : PASS("No limited approvals."); } },
    { id: "BASE-X04", chain: "base", kinds: ["tx"], name: "Approval for a whole collection", points: 25,
      when: "setApprovalForAll(true) lets an operator move every item in a collection.", source: "setApprovalForAll call data and ApprovalForAll events",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found on " + (f.chain_name || "this chain") + "."); var a = f.facts.approval_for_all || [];
        return a.length ? FLAG(a.map(function (x) { return "Operator " + x.operator + " on " + short(x.collection); }).join("; ")) : PASS("No collection-wide approvals."); } },
    { id: "BASE-X05", chain: "base", kinds: ["tx"], name: "Permit call", points: 15,
      when: "The transaction calls permit(), which sets an allowance from an off-chain signature.", source: "Call data selector 0xd505accf",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found on " + (f.chain_name || "this chain") + "."); return f.facts.permit_call ? FLAG("permit() called on " + f.facts.to + ".") : PASS("No direct permit() call."); } },
    { id: "BASE-X06", chain: "base", kinds: ["tx"], name: "Code delegation set (EIP-7702)", points: 15,
      when: "The transaction carries an EIP-7702 authorization list that sets code on an account.", source: "eth_getTransactionByHash: authorizationList",
      test: function (f) { if (!f.facts.found) return NC("Transaction not found on " + (f.chain_name || "this chain") + "."); return f.facts.authorization_list ? FLAG(f.facts.authorization_list + " authorization(s).") : PASS("No authorization list."); } }
  ];
  // Ethereum and Robinhood Chain run the same EVM rules as Base. Each chain has its own id prefix (BASE-, ETH-, RH-), so a
  // result and the method page name the chain the rule ran on.
  [["ETH", "ethereum"], ["RH", "robinhood"]].forEach(function (c) {
    RULES.filter(function (r) { return r.chain === "base"; }).forEach(function (r) {
      var copy = {}; Object.keys(r).forEach(function (k) { copy[k] = r[k]; });
      copy.id = c[0] + "-" + r.id.slice(5); copy.chain = c[1]; RULES.push(copy);
    });
  });

  function selRule(group, skip) {
    skip = skip || [];
    return function (f) {
      var c = f.facts.contract; if (!c) return NC("Contract not read.");
      if (!c.bytecode || !c.bytecode.present) return NC("No bytecode was read.");
      var sels = (c.selectors || []).concat((f.facts.legacy_proxy && f.facts.legacy_proxy.selectors) || []);
      var seen = {};
      var hit = sels.filter(function (s) { if (s.group !== group || !s.present_in_bytecode || skip.indexOf(s.signature) >= 0 || seen[s.signature]) return false; seen[s.signature] = 1; return true; });
      return hit.length ? FLAG(hit.map(function (s) { return s.signature; }).join(", ") + " (in bytecode; not proof it can be called today).") : PASS("None of the common selectors found.");
    };
  }

  // Token-2022 extension rules only apply to Token-2022 mints: on an SPL Token mint the extensions cannot exist.
  function applicable(f) {
    return RULES.filter(function (r) {
      if (r.chain !== f.chain || r.kinds.indexOf(f.kind) < 0) return false;
      if (r.t22only && tok(f) && !isT22(f)) return false;
      return true;
    });
  }

  function band(total) { for (var i = 0; i < BANDS.length; i++) if (total >= BANDS[i].min && total <= BANDS[i].max) return BANDS[i]; return BANDS[BANDS.length - 1]; }

  /** evaluate(facts) -> { checks, total, raw_total, band, flagged, passed, info, not_run, not_run_points } */
  function evaluate(f) {
    var checks = applicable(f).map(function (rule) {
      var res;
      try { res = rule.test(f) || NC("No result."); } catch (e) { res = NC("The rule could not run (" + String(e && e.message).slice(0, 80) + ")."); }
      return { id: rule.id, name: rule.name, result: res.r, detail: res.s, points: res.r === "flag" ? rule.points : 0, weight: rule.points, when: rule.when, source: rule.source };
    });
    var raw = checks.reduce(function (a, c) { return a + c.points; }, 0);
    var total = Math.min(CAP, raw);
    var count = function (r) { return checks.filter(function (c) { return c.result === r; }).length; };
    var notRun = checks.filter(function (c) { return c.result === "not_checked"; });
    return { method_version: METHOD_VERSION, checks: checks, total: total, raw_total: raw, band: band(total),
      flagged: count("flag"), passed: count("pass"), info: count("info"), not_run: notRun.length,
      not_run_points: notRun.reduce(function (a, c) { return a + c.weight; }, 0) };
  }

  return { METHOD_VERSION: METHOD_VERSION, CAP: CAP, BANDS: BANDS, KIND_NAMES: KIND_NAMES, RULES: RULES, applicable: applicable, evaluate: evaluate, band: band };
});
