#!/usr/bin/env node
// Runs assets/sw-register.js against a mock window: it registers /sw.js and never reveals an install button or hint.
// Run: node tools/test-sw-register.js   (no packages)
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "assets", "sw-register.js"), "utf8");

const registered = [];
const listeners = {};
const nav = { serviceWorker: { register: function (u, o) { registered.push([u, o && o.scope]); return Promise.resolve({}); } } };
const win = {
  addEventListener: function (t, f) { (listeners[t] = listeners[t] || []).push(f); },
  navigator: nav,
};
const doc = { readyState: "complete", querySelectorAll: function () { return []; }, addEventListener: function () {} };
const env = { window: win, document: doc, navigator: nav, console: console };
vm.createContext(env);
vm.runInContext(src, env);
(listeners.load || []).forEach(function (f) { f(); });
assert.deepStrictEqual(registered, [["/sw.js", "/"]]);
assert.ok(!listeners.beforeinstallprompt, "no install prompt handling");
console.log("ok: test-sw-register (registers /sw.js, no install button)");
