/*! SolWhale Labs Check: downloadable report, built in the browser (MIT). No network.
 * build(facts, evaluation, summary) -> report object (schema "solwhale-check/1").
 * toJson(report) and toHtml(report) return strings; the page turns them into a Blob download.
 * The HTML file is self-contained (inline styles, no scripts, no external requests) and can be printed to PDF.
 * Works in a browser (window.SWLCheckReport) and in node (module.exports).
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SWLCheckReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var SCHEMA = "solwhale-check/1";
  var METHOD_URL = "https://solwhalelabs.com/check/method/";
  var NOTE = "Not financial advice. Risk points are the sum of the rules this page flagged, read from on-chain data at one moment. " +
    "A low total does not mean a token or address is without risk, and a flag does not mean a scam. Rules that could not run add no points and are listed.";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"'`]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" }[c]; }); }
  function safeJson(v) { return JSON.stringify(v, function (k, x) { return typeof x === "bigint" ? x.toString() : x; }, 2); }

  function build(f, ev, summary) {
    return {
      schema: SCHEMA, generator: "SolWhale Labs Check", publisher: "SolWhale Labs", method: METHOD_URL, method_version: ev.method_version,
      generated_at: f.generated_at, chain: f.chain, input: f.input, input_type: f.input_type, kind: f.kind, label: f.label || null,
      risk_points: ev.total, risk_points_uncapped: ev.raw_total, band: ev.band.label,
      counts: { flagged: ev.flagged, passed: ev.passed, info: ev.info, not_run: ev.not_run, not_run_points: ev.not_run_points },
      summary: summary, checks: ev.checks, not_checked: f.not_checked || [],
      data_source: { rpc_host: f.rpc_host || null, read_methods: Array.from(new Set((f.reads || []).map(function (r) { return r.method; }))), calls: f.rpc_calls || 0 },
      facts: f.facts, note: NOTE
    };
  }

  function fileName(rep, ext) {
    var id = String(rep.input || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 10);
    return "solwhale-check-" + rep.chain + "-" + rep.kind + "-" + id + "-" + String(rep.generated_at || "").slice(0, 10) + "." + ext;
  }

  function toJson(rep) { return safeJson(rep) + "\n"; }

  var RES = { flag: "Flag", pass: "Pass", info: "Info", not_checked: "Not checked" };
  function toHtml(rep) {
    var rows = rep.checks.map(function (c) {
      return "<tr><td>" + esc(c.id) + "</td><td>" + esc(c.name) + "</td><td class=\"r-" + esc(c.result) + "\">" + esc(RES[c.result] || c.result) + "</td><td>" +
        esc(c.points) + " / " + esc(c.weight) + "</td><td>" + esc(c.detail) + "<br><small>Looked at: " + esc(c.source) + "</small></td></tr>";
    }).join("\n");
    var nc = (rep.not_checked || []).map(function (x) { return "<li><strong>" + esc(x.check) + "</strong>: " + esc(x.reason) + "</li>"; }).join("\n");
    return "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\">\n" +
      "<meta name=\"author\" content=\"SolWhale Labs\">\n<meta name=\"generator\" content=\"SolWhale Labs Check\">\n" +
      "<title>SolWhale Labs Check: " + esc(rep.kind) + " " + esc(rep.input) + "</title>\n" +
      "<style>body{font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#13111f;max-width:920px;margin:24px auto;padding:0 16px}" +
      "h1{font-size:22px}code{word-break:break-all}table{border-collapse:collapse;width:100%}td,th{border:1px solid #e4e3ef;padding:6px 8px;text-align:left;vertical-align:top}" +
      ".r-flag{color:#8a2a00;font-weight:700}.r-pass{color:#0b6b45}.r-not_checked{color:#5f5b78;font-style:italic}.total{font-size:20px;font-weight:700}small{color:#5f5b78}</style>\n" +
      "</head><body>\n<h1>SolWhale Labs Check report</h1>\n" +
      "<p><strong>Input:</strong> <code>" + esc(rep.input) + "</code><br><strong>Chain:</strong> " + esc(rep.chain) + " &middot; <strong>Type:</strong> " + esc(rep.kind) +
      "<br><strong>Read at:</strong> " + esc(rep.generated_at) + " (UTC) from " + esc(rep.data_source.rpc_host || "RPC") + "</p>\n" +
      "<p class=\"total\">" + esc(rep.risk_points) + " risk points &middot; " + esc(rep.band) + "</p>\n" +
      "<p>" + esc(rep.counts.flagged) + " flagged, " + esc(rep.counts.passed) + " passed, " + esc(rep.counts.info) + " info, " + esc(rep.counts.not_run) + " could not run (up to " + esc(rep.counts.not_run_points) + " points).</p>\n" +
      "<h2>Summary</h2>\n" + rep.summary.map(function (s) { return "<p>" + esc(s) + "</p>"; }).join("\n") + "\n" +
      "<h2>Checks</h2>\n<table><thead><tr><th>Rule</th><th>Check</th><th>Result</th><th>Points</th><th>What was found</th></tr></thead><tbody>\n" + rows + "\n</tbody></table>\n" +
      "<h2>Not checked</h2>\n<ul>\n" + (nc || "<li>Nothing listed.</li>") + "\n</ul>\n" +
      "<p><small>Method (" + esc(rep.method_version) + "): " + esc(rep.method) + "</small></p>\n" +
      "<p><small>" + esc(rep.note) + "</small></p>\n<p><small>SolWhale Labs &middot; solwhalelabs.com &middot; hello@solwhalelabs.com</small></p>\n</body></html>\n";
  }

  return { SCHEMA: SCHEMA, METHOD_URL: METHOD_URL, NOTE: NOTE, build: build, fileName: fileName, toJson: toJson, toHtml: toHtml, esc: esc };
});
