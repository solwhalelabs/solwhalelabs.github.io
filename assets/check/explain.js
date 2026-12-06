/*! SolWhale Labs Check: plain-English summary built from the rule results (MIT).
 * Templated sentences only: every sentence comes from a fixed template filled with values the rules read.
 * No language model, no network. Works in a browser (window.SWLCheckExplain) and in node (module.exports).
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLCheckExplain = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var CHAIN = { solana: "Solana", base: "Base", ethereum: "Ethereum", robinhood: "Robinhood Chain" };
  // Names and symbols come from the token itself: drop control and direction characters, keep it short.
  function clean(v) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, "").trim().slice(0, 40); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }

  function what(f) {
    var x = f.facts || {};
    var lab = f.label ? " It is on our label list as " + f.label.name + "." : "";
    switch (f.chain + ":" + f.kind) {
      case "solana:token": {
        var t = x.token || {}, tk = t.token || {}, m = t.metadata || {};
        var nm = m.name || m.symbol ? " (" + [clean(m.name), clean(m.symbol)].filter(Boolean).join(", ") + ")" : "";
        return "This is a Solana token mint" + nm + " on the " + (tk.program || "token") + " program." + lab;
      }
      case "solana:program": {
        var p = x.program || {};
        return "This is a Solana program" + (p.loader_name ? " on the " + p.loader_name : "") + "." + lab;
      }
      case "solana:wallet":
        if (x.exists === false) return "No account exists at this Solana address yet: it holds no SOL." + lab;
        if (x.on_curve === false) return "This is a System Program account at a program-derived address: no one holds its key, a program signs for it." + lab;
        return "This is a Solana wallet (an account owned by the System Program)." + lab;
      case "solana:token-account": {
        var ta = x.token_account || {};
        return "This is a " + (ta.program || "token") + " account holding " + (ta.amount == null ? "an unknown amount" : ta.amount) + " of mint " + ta.mint + ", owned by " + ta.owner + "." + lab;
      }
      case "solana:account":
        return x.exists === false ? "No account exists at this program-derived address." : "This is an account owned by " + (x.owner_label || "program " + x.owner) + ", not a wallet." + lab;
      case "solana:tx":
        if (!x.found) return "No transaction with this signature was found on Solana mainnet.";
        return "This is a Solana transaction that " + (x.succeeded ? "succeeded" : "failed") + ". It called " + plural((x.programs || []).length, "program") +
          " and was paid for by " + x.fee_payer + ".";
      case "base:contract": case "ethereum:contract": case "robinhood:contract": {
        var c = x.contract || {}, e = c.erc20 || {};
        return "This is a contract on " + CHAIN[f.chain] + (e.symbol ? " that answers as the token " + [clean(e.name), clean(e.symbol)].filter(Boolean).join(" / ") : "") + "." + lab;
      }
      case "base:wallet": case "ethereum:wallet": case "robinhood:wallet":
        return "This is an account on " + CHAIN[f.chain] + " with no contract code" + (x.delegated_to ? ", but it delegates its code to " + x.delegated_to : "") + "." + lab;
      case "base:tx": case "ethereum:tx": case "robinhood:tx":
        if (!x.found) return "No transaction with this hash was found on " + CHAIN[f.chain] + ".";
        return "This is a " + CHAIN[f.chain] + " transaction from " + x.from + (x.to ? " to " + (x.to_label || x.to) : " that created a contract") + (x.status ? " that " + (x.status === "success" ? "succeeded" : "failed") : "") + ".";
    }
    return "This is a " + (CHAIN[f.chain] || f.chain) + " " + f.kind + ".";
  }

  /** summarize(facts, evaluation) -> array of plain-English sentences */
  function summarize(f, ev) {
    var out = [what(f)];
    var flagged = ev.checks.filter(function (c) { return c.result === "flag"; }).sort(function (a, b) { return b.points - a.points; });
    var ran = ev.checks.length - ev.not_run;
    if (!flagged.length) {
      out.push("None of the " + plural(ran, "rule") + " that ran raised a flag, so the total is 0 risk points.");
    } else {
      out.push(plural(flagged.length, "rule") + " of " + ran + " raised a flag, for " + ev.total + " risk point" + (ev.total === 1 ? "" : "s") + " (" + ev.band.label.toLowerCase() + ").");
      flagged.slice(0, 3).forEach(function (c) { out.push(c.name + " (" + c.points + "): " + c.when); });
      if (flagged.length > 3) out.push("The other " + plural(flagged.length - 3, "flag") + " are listed below.");
    }
    if ((f.kind === "token" || f.kind === "contract") && f.label && /token/.test(f.label.kind) && flagged.length)
      out.push("This is on our label list as " + f.label.name + ". Issuers of regulated stablecoins and similar tokens often keep these controls on purpose; the rules count them either way.");
    if (ev.not_run) out.push(plural(ev.not_run, "rule") + " could not run, worth up to " + ev.not_run_points + " points, so the total may be low.");
    var extra = (f.not_checked || []).length;
    if (extra) out.push(plural(extra, "other thing") + " this page did not check " + (extra === 1 ? "is" : "are") + " listed under Not checked.");
    out.push("Risk points count what the rules found at one moment. A low total does not mean a token or address is without risk, and a flag does not mean a scam.");
    return out;
  }


  // One short sentence per check, from a fixed template filled with values the rules already read.
  function pick(t, c) {
    var v = t && t[c.result];
    if (typeof v === "function") return v(c);
    if (typeof v === "string") return v;
    if (c.detail) return c.detail;
    if (c.result === "flag" && c.when) return c.when;
    return "";
  }
  function useDetail(c) { return c.detail || ""; }
  var NC_GENERIC = "This page could not run this check.";
  var SAY = {
    "SOL-T01": { flag: "A mint authority is set, so more tokens can be created.", pass: "No one can mint more of this token.", not_checked: "This page could not tell whether more tokens can be minted." },
    "SOL-T02": { flag: "A freeze authority is set, so holders' token accounts can be frozen.", pass: "No one can freeze holders' token accounts.", not_checked: "This page could not tell whether accounts can be frozen." },
    "SOL-T03": { flag: "A permanent delegate can move or burn tokens from any holder.", pass: "No permanent delegate is set.", not_checked: "This page could not tell whether a permanent delegate is set." },
    "SOL-T04": { flag: "A transfer hook program runs on every transfer and can block it.", pass: "No transfer hook program is set.", not_checked: "This page could not tell whether a transfer hook is set." },
    "SOL-T05": { flag: "No hook program is set now, but an authority can add one later.", pass: "No authority-only hook was found. A hook program already set is counted under Transfer hook program.", not_checked: "This page could not tell whether a hook can be added later." },
    "SOL-T06": { flag: "A transfer fee is taken on each transfer.", pass: "No transfer fee is set.", not_checked: "This page could not tell whether a transfer fee is set." },
    "SOL-T07": { flag: "The transfer fee is 0 now, but an authority can raise it.", pass: "No zero fee with a fee authority was found. A fee already set is counted under Transfer fee.", not_checked: "This page could not tell whether a fee can be turned on later." },
    "SOL-T08": { flag: "New token accounts start frozen and need to be thawed before they can send.", pass: "New accounts are not frozen by default.", not_checked: "This page could not tell how new accounts start." },
    "SOL-T09": { flag: "This token cannot be transferred.", pass: "Transfers are allowed.", not_checked: "This page could not tell whether transfers are allowed." },
    "SOL-T10": { flag: "An authority can pause all transfers.", pass: "No pause control is set.", not_checked: "This page could not tell whether transfers can be paused." },
    "SOL-T11": { flag: "An authority can close the mint account.", pass: "No one can close the mint account.", not_checked: "This page could not tell whether the mint can be closed." },
    "SOL-T12": { flag: "This mint has an extension this page does not interpret, so its effect is not counted.", pass: "Every extension present was read.", not_checked: "This page could not read the mint's extensions." },
    "SOL-T13": { flag: "The name, symbol or image can still be changed.", pass: "The name, symbol and image are fixed.", info: "No metadata account was found, so there is no name to change.", not_checked: "This page could not tell whether metadata can be changed." },
    "SOL-T14": { flag: useDetail, pass: useDetail, not_checked: "This page could not read how supply is spread among wallets." },
    "SOL-T15": { flag: useDetail, pass: useDetail, not_checked: "This page could not read the largest wallet's share of supply." },
    "SOL-T16": { flag: useDetail, pass: useDetail, info: useDetail, not_checked: "This page could not read the mint's age." },
    "SOL-P01": { flag: "An upgrade authority is set, so this program's code can be replaced.", pass: "This program's code cannot be replaced.", not_checked: "This page could not tell whether the code can be replaced." },
    "SOL-P02": { flag: "One ordinary key can sign an upgrade.", pass: useDetail, not_checked: "This page could not tell who can sign an upgrade." },
    "SOL-P03": { flag: useDetail, pass: useDetail, not_checked: "This page could not read when the program was last deployed." },
    "SOL-W01": { flag: "This wallet is new: fewer than 100 transactions, and the oldest is under 7 days old.", pass: "This wallet has a longer history than the new-wallet rule looks for.", info: useDetail, not_checked: "This page could not read this wallet's recent transactions." },
    "SOL-W02": { flag: useDetail, pass: useDetail, info: useDetail, not_checked: "This page could not read recent transactions." },
    "SOL-W03": { info: useDetail, not_checked: "This page could not tell whether this is a key address or a program-derived one." },
    "SOL-W04": { info: useDetail, not_checked: "This page could not read the wallet's token accounts." },
    "SOL-W05": { flag: useDetail, pass: "No token account has a delegate with an amount above zero.", not_checked: "This page could not read whether any token account has a delegate." },
    "SOL-W06": { flag: useDetail, pass: "No frozen token accounts were found.", not_checked: "This page could not read whether any token account is frozen." },
    "SOL-A01": { flag: "This token account is frozen and cannot send tokens.", pass: "This token account is not frozen.", not_checked: "This page could not read whether the account is frozen." },
    "SOL-A02": { flag: useDetail, pass: "No delegate can move tokens out of this account.", not_checked: "This page could not tell whether a delegate is set." },
    "SOL-A03": { flag: "Someone other than the owner can close this token account.", pass: "Only the owner can close this token account.", not_checked: "This page could not tell who can close this account." },
    "SOL-A04": { info: useDetail },
    "SOL-X01": { info: useDetail, not_checked: "This page could not find the transaction." },
    "SOL-X02": { flag: "This transaction gives a delegate permission to move someone's tokens.", pass: "This transaction does not give a token approval.", not_checked: "This page could not find the transaction." },
    "SOL-X03": { flag: "This transaction hands the owner of a token account to another address.", pass: "This transaction does not change a token account's owner.", not_checked: "This page could not find the transaction." },
    "SOL-X04": { flag: "This transaction changes a token's mint or freeze authority.", pass: "This transaction does not change a mint or freeze authority.", not_checked: "This page could not find the transaction." },
    "SOL-X05": { flag: "A signing wallet is handed to a program other than the System Program.", pass: "No signer was assigned to a program.", not_checked: "This page could not find the transaction." },
    "SOL-X06": { flag: "This transaction uses a durable nonce, so it could have been signed long before it was sent.", pass: "This transaction uses a recent blockhash.", not_checked: "This page could not find the transaction." },
    "SOL-X07": { info: useDetail, not_checked: "This page could not find the transaction." },
    "BASE-C01": { flag: "owner() returns a non-zero address, which may control admin functions.", pass: "The owner address is the zero address (renounced).", info: "owner() did not answer; the contract may use another access pattern.", not_checked: "This page could not read the contract." },
    "BASE-C02": { flag: "This address is a proxy, so the code behind it can be swapped.", pass: "No implementation was found in the common proxy slots. Other proxy patterns are not read.", not_checked: "This page could not tell whether this is a proxy." },
    "BASE-C03": { flag: "Transfers or other actions are paused right now.", pass: "paused() returned false.", info: useDetail, not_checked: "This page could not tell whether the contract is paused." },
    "BASE-C04": { flag: "The bytecode includes a common mint function, so new tokens may be creatable.", pass: "No common mint function was found in the bytecode.", not_checked: "This page could not read the bytecode." },
    "BASE-C05": { flag: "The bytecode includes a common blacklist function, so some addresses may be blocked.", pass: "No common blacklist function was found in the bytecode.", not_checked: "This page could not read the bytecode." },
    "BASE-C06": { flag: "The bytecode includes pause or unpause functions.", pass: "No common pause function was found in the bytecode.", not_checked: "This page could not read the bytecode." },
    "BASE-W01": { flag: "This account has delegated its code to a contract, which runs whenever the account is called.", pass: "This account has not delegated its code.", not_checked: "This page could not tell whether code is delegated." },
    "BASE-W02": { info: useDetail, not_checked: "This page could not read how many transactions this address has sent." },
    "BASE-X01": { info: useDetail, not_checked: "This page could not read the transaction's result." },
    "BASE-X02": { flag: "This transaction gives a spender an unlimited token approval.", pass: "This transaction does not give an unlimited token approval.", not_checked: "This page could not find the transaction." },
    "BASE-X03": { flag: "This transaction gives a spender a limited token approval.", pass: "This transaction does not give a limited token approval.", not_checked: "This page could not find the transaction." },
    "BASE-X04": { flag: "This transaction lets an operator move every item in a collection.", pass: "This transaction does not approve an operator for a whole collection.", not_checked: "This page could not find the transaction." },
    "BASE-X05": { flag: "This transaction calls permit(), which sets an allowance from an off-chain signature.", pass: "This transaction does not call permit().", not_checked: "This page could not find the transaction." },
    "BASE-X06": { flag: "This transaction sets code on an account through an authorization list.", pass: "This transaction does not set code on an account.", not_checked: "This page could not find the transaction." }
  };
  // Ethereum and Robinhood Chain run the same EVM rules as Base, so they use the same sentences under their own ids.
  Object.keys(SAY).filter(function (k) { return k.indexOf("BASE-") === 0; }).forEach(function (k) {
    SAY["ETH-" + k.slice(5)] = SAY[k]; SAY["RH-" + k.slice(5)] = SAY[k];
  });

  // Words about how the page talks to its data sources. None of them belong in a sentence a visitor reads;
  // the exact text goes behind a Details toggle instead.
  var JARGON = /\bRPCs?\b|\bHTTP(?:S)?\b|\b(?:status|error|code) [45]\d\d\b|\b(?:get[A-Z]\w*|eth_\w+)\b|--[a-z][\w-]*|PublicNode|Alchemy|Ankr|\bWorkers?\b|\bJSON\b|\bendpoints?\b|\bkeyless\b|holder service|holder read|\bAPI\b|\bnodes?\b/;

  var CHECK_NAMES = {
    concentration: "Holder concentration", "holder concentration": "Holder concentration", "eth balance": "ETH balance", "sent transactions": "Sent transactions",
    "upgrade authority": "Upgrade authority", "last deploy age": "Last deployment", "recent activity": "Recent activity", "wallet age": "Wallet age", age: "Token age", metadata: "Token details", lp: "Liquidity pool", "token holdings": "Token holdings",
    "wallet history": "Wallet history", "token accounts": "Token accounts", "program data": "Program data", "transaction details": "Transaction details"
  };
  var SUBJECTS = {
    concentration: "We couldn't read who holds this token", "holder concentration": "We couldn't read who holds this token",
    "eth balance": "We couldn't read this address's ETH balance", "sent transactions": "We couldn't read how many transactions this address has sent",
    "upgrade authority": "We couldn't read who can upgrade this program", "last deploy age": "We couldn't read when this program was last deployed",
    "recent activity": "We couldn't read this wallet's recent activity", age: "We couldn't find when this token was created", metadata: "We couldn't read this token's name and image",
    lp: "We couldn't read this token's liquidity pools", "token holdings": "We couldn't read this wallet's token holdings", "wallet history": "We couldn't read this wallet's history",
    "token accounts": "We couldn't read this wallet's token accounts", "program data": "We couldn't read this program's data", "transaction details": "We couldn't read this transaction"
  };
  function plainCheck(name) { var n = String(name == null ? "" : name); return CHECK_NAMES[n.toLowerCase()] || (n ? n.charAt(0).toUpperCase() + n.slice(1) : n); }
  function causeOf(raw) {
    if (/\b429\b|rate.?limit|limiting requests|too many requests|busy/i.test(raw)) return "the data source was limiting requests";
    if (/\b40[13]\b|blocked|forbidden|not allowed|refus|restrict|denied/i.test(raw)) return "the data source refused the request";
    if (/time.?out|timed out|abort|too long/i.test(raw)) return "the data source took too long to answer";
    if (/pruned|short window|only keeps|history/i.test(raw)) return "the data source only keeps recent history";
    if (/\b5\d\d\b|did not answer|no answer|unavailable|network|fetch|failed|offline|unexpected/i.test(raw)) return "the data source did not answer";
    return null;
  }
  /** plainReason(check, raw) -> { text, detail }. A reason that is already plain passes through; one that talks about
   *  servers, methods or status codes becomes one plain sentence and the original moves to `detail` (shown under Details). */
  function plainReason(check, raw) {
    var r = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim();
    if (r && !JARGON.test(r)) return { text: r, detail: "" };
    var subject = SUBJECTS[String(check || "").toLowerCase()] || "We couldn't read this part";
    var cause = r ? causeOf(r) : null;
    return { text: subject + (cause ? " because " + cause : "") + ".", detail: r };
  }
  /** Where a holder list came from, in plain words. */
  function plainSource(src) {
    var s = String(src == null ? "" : src);
    if (/Token Check holder read/.test(s)) return "Read in your browser: the 20 largest token accounts";
    if (/SolWhale Labs|Ankr/.test(s)) return "Read by SolWhale Labs' lookup service: the 20 largest token accounts";
    return s && !JARGON.test(s) ? s : "Read by this page";
  }
  var HOSTS = { "solana-rpc.publicnode.com": "PublicNode (Solana)", "base-rpc.publicnode.com": "PublicNode (Base)", "mainnet.base.org": "Base's own node", "check-api.solwhalelabs.com": "SolWhale Labs' lookup service" };
  function plainHost(h) { var s = String(h == null ? "" : h); return HOSTS[s] || (s && !/rpc/i.test(s) ? s : "the data source"); }

  function sentence(c) {
    var t = SAY[c && c.id];
    var out = String(pick(t, c) || NC_GENERIC);
    if (JARGON.test(out)) return c && c.result === "not_checked" ? NC_GENERIC : (c && c.result === "flag" ? "This check found something. Details has the exact wording." : "Details has the exact wording for this check.");
    return out;
  }

  function tone(c) {
    if (c.result === "flag") return c.weight >= 25 ? "high" : (c.weight >= 10 ? "medium" : "low");
    return c.result;
  }

  function tagText(c) {
    if (c.result === "flag") return "+" + c.points + " risk points";
    if (c.result === "pass") return "";
    if (c.result === "info") return "Info";
    return "Not checked";
  }

  function lookedAt(c) {
    return "Looked at: " + c.source + (c.weight ? " \u00b7 weight " + c.weight : "");
  }

  /** card(check) -> fields the result row renders: title, sentence, tag, id, looked-at line. */
  function card(c) {
    return { title: c.name, sentence: sentence(c), result: c.result, tone: tone(c), tag: tagText(c), id: c.id, lookedAt: lookedAt(c), weight: c.weight || 0 };
  }

  return { what: what, summarize: summarize, clean: clean, sentence: sentence, card: card, SAY: SAY, JARGON: JARGON, plainReason: plainReason, plainCheck: plainCheck, plainSource: plainSource, plainHost: plainHost };
});
