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
  var CHAIN = { solana: "Solana", base: "Base" };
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
      case "base:contract": {
        var c = x.contract || {}, e = c.erc20 || {};
        return "This is a contract on Base" + (e.symbol ? " that answers as the token " + [clean(e.name), clean(e.symbol)].filter(Boolean).join(" / ") : "") + "." + lab;
      }
      case "base:wallet":
        return "This is an account on Base with no contract code" + (x.delegated_to ? ", but it delegates its code to " + x.delegated_to : "") + "." + lab;
      case "base:tx":
        if (!x.found) return "No transaction with this hash was found on Base.";
        return "This is a Base transaction from " + x.from + (x.to ? " to " + (x.to_label || x.to) : " that created a contract") + (x.status ? " that " + (x.status === "success" ? "succeeded" : "failed") : "") + ".";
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

  return { what: what, summarize: summarize, clean: clean };
});
