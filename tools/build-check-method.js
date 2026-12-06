#!/usr/bin/env node
/* Writes the rule table into check/method/index.html from assets/check/rules.js, so the page and the code cannot drift.
 * Usage: node tools/build-check-method.js --write | --check */
"use strict";
var fs = require("fs"), path = require("path");
var ROOT = path.resolve(__dirname, "..");
var R = require(path.join(ROOT, "assets/check/rules.js"));
var FILE = path.join(ROOT, "check/method/index.html");
var KIND = { token: "token mint", wallet: "wallet", program: "program", "token-account": "token account", account: "program-owned account", tx: "transaction", contract: "contract" };
var CHAIN_NAME = { solana: "Solana", base: "Base", ethereum: "Ethereum", robinhood: "Robinhood Chain" };
function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function rows() {
  return R.RULES.map(function (r) {
    var applies = (CHAIN_NAME[r.chain] || r.chain) + " " + r.kinds.map(function (k) { return KIND[k] || k; }).join(", ");
    return '<tr id="' + esc(r.id) + '"><td data-label="Rule">' + esc(r.id) + '</td><td data-label="Applies to">' + esc(applies) +
      '</td><td data-label="Check">' + esc(r.name) + '</td><td class="pts" data-label="Points">' + (r.points ? r.points : "0 (info)") +
      '</td><td data-label="Flag when">' + esc(r.when) + '</td><td data-label="Data">' + esc(r.source) + "</td></tr>";
  }).join("\n");
}
function render(html) {
  var a = "<!-- ck:rules:start -->", b = "<!-- ck:rules:end -->";
  var i = html.indexOf(a), j = html.indexOf(b);
  if (i < 0 || j < i) throw new Error("rule markers missing in " + FILE);
  html = html.slice(0, i + a.length) + "\n" + rows() + "\n" + html.slice(j);
  return html.replace(/(<!-- ck:version -->)(?:<time[^>]*>[^<]*<\/time>)?/, '$1<time datetime="' + R.METHOD_VERSION + '">' + R.METHOD_VERSION + "</time>");
}
var cur = fs.readFileSync(FILE, "utf8"), next = render(cur);
if (process.argv.indexOf("--write") >= 0) { fs.writeFileSync(FILE, next); console.log("wrote " + path.relative(ROOT, FILE) + " (" + R.RULES.length + " rules)"); }
else if (cur !== next) { console.error("FAIL: check/method/index.html is out of date; run node tools/build-check-method.js --write"); process.exit(1); }
else console.log("OK: method page matches rules.js (" + R.RULES.length + " rules)");
