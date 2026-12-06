#!/usr/bin/env node
// Runs assets/sw-register.js against a mock window: button, hint, standalone, iOS Safari, and the install event.
// Run: node tools/test-sw-register.js   (no packages)
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "assets", "sw-register.js"), "utf8");

const IOS_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IOS_WEBVIEW = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IOS_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36";

function load(opts) {
  const nodes = {
    btn: { hidden: true, closest: function (sel) { return sel === "[data-install]" ? this : null; } },
    hint: { hidden: true, closest: function () { return null; } },
  };
  const listeners = {};
  const mqListeners = [];
  const mq = {
    matches: !!opts.standalone,
    addEventListener: function (t, f) { mqListeners.push(f); },
    addListener: function (f) { mqListeners.push(f); },
  };
  const nav = {
    userAgent: opts.ua || ANDROID_CHROME,
    platform: opts.platform || "Linux armv8l",
    maxTouchPoints: opts.touches || 5,
    standalone: !!opts.iosStandalone,
    serviceWorker: opts.noSW ? undefined : { register: function () { return Promise.resolve({}); } },
  };
  const win = {
    matchMedia: function (q) { return q.indexOf("display-mode: standalone") >= 0 ? mq : { matches: false, addEventListener: function () {}, addListener: function () {} }; },
    addEventListener: function (t, f) { (listeners[t] = listeners[t] || []).push(f); },
    dispatchEvent: function (ev) { (listeners[ev.type] || []).slice().forEach(function (f) { f(ev); }); return true; },
    navigator: nav,
  };
  const doc = {
    readyState: "complete",
    querySelectorAll: function (sel) {
      if (sel === "[data-install]") return [nodes.btn];
      if (sel === "[data-install-hint]") return [nodes.hint];
      return [];
    },
    addEventListener: function (t, f) { (listeners[t] = listeners[t] || []).push(f); },
  };
  const env = { window: win, document: doc, navigator: nav, console: console };
  vm.createContext(env);
  vm.runInContext(src, env);
  return {
    btn: nodes.btn, hint: nodes.hint, mq: mq, mqListeners: mqListeners,
    fire: function (type, ev) { win.dispatchEvent(Object.assign({ type: type, preventDefault: function () {} }, ev || {})); },
    fireDoc: function (type, ev) { (listeners[type] || []).slice().forEach(function (f) { f(ev); }); },
  };
}

function visible(el) { return el.hidden === false; }

// 1. Chrome: hidden until beforeinstallprompt, then the button shows and the hint does not
let t = load({ ua: ANDROID_CHROME });
assert.ok(!visible(t.btn), "button starts hidden");
assert.ok(!visible(t.hint), "hint starts hidden");
t.fire("beforeinstallprompt");
assert.ok(visible(t.btn), "button shows on beforeinstallprompt");
assert.ok(!visible(t.hint), "hint stays hidden when the install event fired");
t.fire("appinstalled");
assert.ok(!visible(t.btn) && !visible(t.hint), "both hidden after install");

// 2. Already running as an app: stay hidden even if an install event arrives
t = load({ ua: ANDROID_CHROME, standalone: true });
assert.ok(!visible(t.btn) && !visible(t.hint));
t.fire("beforeinstallprompt");
assert.ok(!visible(t.btn) && !visible(t.hint), "standalone ignores beforeinstallprompt");

t = load({ ua: IOS_SAFARI, iosStandalone: true });
assert.ok(!visible(t.btn) && !visible(t.hint), "iOS standalone (navigator.standalone) stays hidden");

// 3. iOS Safari (not an app): the hint shows, the button does not
t = load({ ua: IOS_SAFARI });
assert.ok(!visible(t.btn), "no button on iOS Safari");
assert.ok(visible(t.hint), "hint shows on iOS Safari");

// 3b. iOS Safari ignores a beforeinstallprompt (real iOS Safari never fires one)
t.fire("beforeinstallprompt");
assert.ok(!visible(t.btn) && visible(t.hint), "iOS Safari keeps the hint if an install event is seen");

// 4. iOS WebView (no Safari token) and iOS Chrome: no hint, no button (no install event)
t = load({ ua: IOS_WEBVIEW });
assert.ok(!visible(t.btn) && !visible(t.hint), "iOS in-app browser gets no hint");
t = load({ ua: IOS_CHROME });
assert.ok(!visible(t.btn) && !visible(t.hint), "iOS Chrome gets no hint");

// 5. Display-mode change to standalone hides whatever was showing
t = load({ ua: ANDROID_CHROME });
t.fire("beforeinstallprompt");
assert.ok(visible(t.btn));
t.mq.matches = true;
t.mqListeners.forEach(function (f) { f(); });
assert.ok(!visible(t.btn) && !visible(t.hint), "switching to standalone hides the button");

console.log("ok: test-sw-register (button, hint, standalone, iOS Safari, iOS WebView, display-mode change)");
