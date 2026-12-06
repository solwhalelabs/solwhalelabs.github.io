#!/usr/bin/env node
// Tip button and modal on every page, plus the shared motion and example-chip helpers.
// Static checks always run. The browser checks (open, close by button, Esc and backdrop, focus trap, the address
// equals the one on /tip/, 390 and 1280 layouts, reduced motion, chips) need a headless Chrome; if none is installed
// they are skipped with a note. Run: node tools/test-tip-modal.js
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const assert = require("assert");
const { spawn, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
// The Sales wallet addresses, as in tools/test-tip.py. The modal must show exactly these, read from /tip/.
const SOL = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";
const EVM = "0x672791c02ff009e8ba37A4C59ed9E2e0F67D201d";
const B58 = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;
const HEX = /0x[0-9a-fA-F]{40}/g;
let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }
function eq(a, b, msg) { checks++; assert.strictEqual(a, b, msg); }

function walk(dir, out) {
  for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", "_partials", "tools"].includes(n.name)) continue;
    const p = path.join(dir, n.name);
    if (n.isDirectory()) walk(p, out); else if (n.name.endsWith(".html")) out.push(p);
  }
  return out;
}

// ---------- static ----------
const header = read("_partials/header.html"), footer = read("_partials/footer.html");
ok((header.match(/data-tip-open/g) || []).length === 1, "header has exactly one tip button");
ok(/<a class="btn btn-secondary nav-tip" href="\/tip\/" data-tip-open aria-haspopup="dialog">/.test(header), "header tip button is a link to /tip/ that the script upgrades");
ok(header.includes('<script src="/assets/ui.js?v=u1" defer></script>') && header.includes('<script src="/assets/tip/tip-modal.js?v=t1" defer></script>'), "header loads ui.js and tip-modal.js with ?v=");
ok((footer.match(/data-tip-open/g) || []).length === 1 && /class="tip-fab" href="\/tip\/" data-tip-open/.test(footer) && /aria-label="Tip SolWhale Labs"/.test(footer), "footer has the floating phone button");
eq(footer.indexOf("<footer"), 0, "footer partial still starts with the footer");

const pages = walk(ROOT, []);
let shell = 0;
for (const f of pages) {
  const t = fs.readFileSync(f, "utf8"), rel = path.relative(ROOT, f);
  if (!t.includes("<!-- swl:header:start -->")) {
    ok(/<meta name="swl-page" content="(redirect|embedded-app)"/.test(t), rel + ": no shell, so it must be a redirect stub or the embedded app");
    continue;
  }
  shell++;
  eq((t.match(/data-tip-open/g) || []).length >= 2, true, rel + ": tip button (header) and floating button (footer)");
  ok(t.includes('/assets/tip/tip-modal.js?v=t1') && t.includes('/assets/ui.js?v=u1'), rel + ": scripts");
  ok(/<a class="btn btn-secondary nav-tip"/.test(t) && /<a class="tip-fab"/.test(t), rel + ": both buttons");
}
ok(shell >= 60, "found the shell pages (" + shell + ")");

// No address is written in any script or page except /tip/ itself.
for (const f of ["assets/tip/tip-modal.js", "assets/ui.js", "assets/tip/tip.js"]) {
  const s = read(f);
  eq((s.match(B58) || []).length, 0, f + " holds no Solana address");
  eq((s.match(HEX) || []).length, 0, f + " holds no EVM address");
}
const tipJs = read("assets/tip/tip-modal.js");
ok(tipJs.includes('"tip-sol-addr"') && tipJs.includes('"tip-evm-addr"') && tipJs.includes('fetch("/tip/"'), "addresses are read from /tip/");
ok(!/signTransaction|signAndSend|signMessage|sendTransaction|personal_sign|eth_sign|eth_sendTransaction|signAllTransactions/.test(tipJs), "the modal never signs or sends");
ok(!/localStorage|sessionStorage|document\.cookie|XMLHttpRequest|sendBeacon/.test(tipJs + read("assets/ui.js")), "no storage and no other network");
ok(/<code class="tip-addr" id="tip-sol-addr">EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H<\/code>/.test(read("tip/index.html")) &&
   /<code class="tip-addr" id="tip-evm-addr">0x672791c02ff009e8ba37A4C59ed9E2e0F67D201d<\/code>/.test(read("tip/index.html")), "/tip/ still holds the two approved addresses");
const check = read("check/app.js");
ok(/el\("button", "btn btn-outline ck-tip", "Tip SolWhale Labs"\)[^\n]*data-tip-open/.test(check), "/check/ result card has a tip button");
ok(read("check/index.html").includes("/check/app.js?v=c7"), "check/app.js ?v= bumped");
const css = read("assets/site.css");
ok(/@media \(prefers-reduced-motion: no-preference\) \{\n  \/\* page transition/.test(css), "page transition sits inside no-preference");
ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*animation: none !important/.test(css.replace(/\n/g, " ")), "global reduced-motion rule is still there");
const tail = css.slice(css.indexOf("Shared motion, example chips"));
const np = tail.slice(tail.indexOf("@media (prefers-reduced-motion: no-preference)"));
for (const k of ["swl-page-in", "tipm-in", "tipm-fade", "[data-reveal]", ".swl-lift", ".btn:active"]) ok(np.includes(k), k + " is in the no-preference block");
ok(!/(^|\n)\s*(main|\.tipm\[open\]|\[data-reveal\]) *\{[^}]*animation/.test(tail.slice(0, tail.indexOf("@media (prefers-reduced-motion: no-preference)"))), "no animation outside the no-preference block");

// ---------- browser ----------
const chromeBin = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].find((b) => spawnSync("which", [b]).status === 0);
async function browser() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("no"); }
    const ext = path.extname(f), types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".json": "application/json" };
    res.writeHead(200, { "content-type": types[ext] || "application/octet-stream" }); res.end(fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "tipmodal-"));
  const dbg = 9400 + Math.floor(Math.random() * 400);
  const chrome = spawn(chromeBin, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + dbg, "--user-data-dir=" + prof, "about:blank"], { stdio: "ignore" });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    let ws;
    for (let i = 0; i < 60 && !ws; i++) { try { const t = await (await fetch("http://127.0.0.1:" + dbg + "/json/list")).json(); const p = t.find((x) => x.type === "page"); if (p) ws = p.webSocketDebuggerUrl; } catch (e) { /* not up yet */ } await sleep(250); }
    assert.ok(ws, "chrome did not start");
    const sock = new WebSocket(ws); await new Promise((r) => (sock.onopen = r));
    let id = 0; const pend = new Map();
    sock.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
    const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); sock.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception || r.result.exceptionDetails)); return r.result && r.result.result && r.result.result.value; };
    await send("Page.enable"); await send("Runtime.enable");
    const go = async (url, w, h, reduce) => {
      await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: reduce ? "reduce" : "no-preference" }] });
      await send("Page.navigate", { url: base + url });
      for (let i = 0; i < 40; i++) { if (await ev("document.readyState === 'complete' && !!window.SWLTip && !!window.SWLUI")) break; await sleep(150); }
      await sleep(250);
    };
    const key = async (k, code, vk, mods) => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, modifiers: mods || 0 }); await sleep(80); };
    const click = async (sel) => {
      const r = await ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");var b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];})()");
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: r[0], y: r[1], button: "left", clickCount: 1 });
      await sleep(300);
    };
    const isOpen = () => ev("!!document.querySelector('dialog.tipm') && document.querySelector('dialog.tipm').open");
    const visible = (sel) => ev("(function(){var e=document.querySelector(" + JSON.stringify(sel) + ");return !!e && e.getClientRects().length>0 && getComputedStyle(e).display!=='none';})()");

    // desktop 1280, from the home page (addresses come from a read of /tip/)
    await go("/", 1280, 900);
    eq(await visible(".nav-tip"), true, "1280: header tip button visible");
    eq(await visible(".tip-fab"), false, "1280: floating button hidden");
    eq(await isOpen(), false, "closed at load");
    await click(".nav-tip");
    eq(await isOpen(), true, "click opens the modal");
    eq(await ev("document.querySelector('dialog.tipm').getAttribute('aria-labelledby')"), "tipm-h", "labelled");
    await sleep(500);
    eq(await ev("document.querySelector('[data-tip-address=sol]').textContent"), SOL, "modal Solana address equals the /tip/ address");
    eq(await ev("document.querySelector('.tipm-open').getAttribute('href')"), "solana:" + SOL + "?amount=0.1&label=SolWhale%20Labs", "wallet link: address, amount, label");
    await click('.tipm-presets [data-amount="0.5"]');
    eq(await ev("document.querySelector('.tipm-open').getAttribute('href')"), "solana:" + SOL + "?amount=0.5&label=SolWhale%20Labs", "preset changes the amount");
    eq(await ev("document.querySelector('.tipm-presets [data-amount=\"0.5\"]').getAttribute('aria-pressed')"), "true", "preset pressed state");
    await click('.tipm-tab[data-net="evm"]');
    eq(await ev("document.querySelector('[data-tip-address=evm]').textContent"), EVM, "modal EVM address equals the /tip/ address");
    eq(await ev("document.querySelector('.tipm-qr').getAttribute('src')"), "/assets/tip/qr-evm.svg", "EVM QR is the existing file");
    eq(await visible(".tipm-open"), false, "no wallet link on the EVM tab");
    await click('.tipm-tab[data-net="sol"]');
    eq(await ev("document.querySelector('.tipm-qr').getAttribute('src')"), "/assets/tip/qr-sol.svg", "Solana QR is the existing file");
    // the only addresses in the dialog are the two approved ones
    const dlgText = await ev("document.querySelector('dialog.tipm').outerHTML");
    eq((dlgText.match(B58) || []).filter((a) => a !== SOL).length, 0, "no other Solana-like string in the modal");
    eq((dlgText.match(HEX) || []).filter((a) => a !== EVM).length, 0, "no other EVM-like string in the modal");
    // focus trap: tab forward and back many times, focus stays inside
    for (let i = 0; i < 14; i++) { await key("Tab", "Tab", 9); ok(await ev("document.querySelector('dialog.tipm').contains(document.activeElement)"), "focus stays in the modal (forward " + i + ")"); }
    for (let i = 0; i < 14; i++) { await key("Tab", "Tab", 9, 8); ok(await ev("document.querySelector('dialog.tipm').contains(document.activeElement)"), "focus stays in the modal (back " + i + ")"); }
    // Esc closes and focus returns to the button
    await key("Escape", "Escape", 27);
    eq(await isOpen(), false, "Esc closes");
    eq(await ev("document.activeElement.classList.contains('nav-tip')"), true, "focus returns to the tip button");
    // backdrop closes
    await click(".nav-tip"); eq(await isOpen(), true, "reopens");
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: 6, y: 6, button: "left", clickCount: 1 });
    await sleep(300); eq(await isOpen(), false, "backdrop click closes");
    // close button closes; a click inside the box does not
    await click(".nav-tip"); await click(".tipm-desc"); eq(await isOpen(), true, "a click inside does not close");
    await click(".tipm-x"); eq(await isOpen(), false, "close button closes");
    // copy button (clipboard may be refused in headless; the label must change either way)
    await click(".nav-tip"); await click(".tipm-copy");
    ok(/Copied|Couldn/.test(await ev("document.querySelector('.tipm-copy').textContent")), "copy gives feedback");
    await key("Escape", "Escape", 27);
    // the check page: a tip button inside a result card opens the same modal (the real card is built by check/app.js)
    await go("/check/", 1280, 900);
    await ev("(function(){var b=document.createElement('button');b.className='btn btn-outline ck-tip';b.type='button';b.setAttribute('data-tip-open','');b.id='t-ck';b.textContent='Tip SolWhale Labs';document.querySelector('main').prepend(b);})()");
    await click("#t-ck"); eq(await isOpen(), true, "/check/: a tip button added after load opens the modal");
    eq(await ev("document.querySelector('[data-tip-address=sol]').textContent"), SOL, "/check/: same address");
    await key("Escape", "Escape", 27);
    // the tip page itself
    await go("/tip/", 1280, 900);
    await click(".nav-tip"); eq(await isOpen(), true, "/tip/: opens");
    eq(await ev("document.querySelector('[data-tip-address=sol]').textContent"), SOL, "/tip/: same address");
    await key("Escape", "Escape", 27);

    // 1024: the header is full, so the floating button takes over; 1100 and up: the header button fits on one row
    await go("/", 1024, 800);
    eq(await visible(".nav-tip"), false, "1024: header tip button hidden");
    eq(await visible(".tip-fab"), true, "1024: floating button visible");
    await go("/", 1100, 800);
    eq(await visible(".nav-tip"), true, "1100: header tip button visible");
    eq(await visible(".tip-fab"), false, "1100: floating button hidden");
    eq(await ev("(function(){var h=document.querySelector('.header-inner');var b=[].slice.call(h.querySelectorAll('.btn')).filter(function(x){return x.getClientRects().length});return h.scrollWidth<=h.clientWidth && b.every(function(x){return x.getBoundingClientRect().height<=48;});})()"), true, "1100: header on one row, buttons not wrapped");

    // phone 390: floating button, not the header one; it fits and opens the modal
    await go("/", 390, 844);
    eq(await visible(".nav-tip"), false, "390: header tip button hidden");
    eq(await visible(".tip-fab"), true, "390: floating button visible");
    eq(await ev("document.documentElement.scrollWidth <= 390"), true, "390: no sideways scroll");
    eq(await ev("(function(){var b=document.querySelector('.tip-fab').getBoundingClientRect();return b.right<=390&&b.bottom<=844&&b.height>=44;})()"), true, "390: floating button on screen and at least 44px tall");
    await click(".tip-fab"); eq(await isOpen(), true, "390: floating button opens the modal");
    eq(await ev("(function(){var b=document.querySelector('dialog.tipm').getBoundingClientRect();return b.left>=0&&b.right<=390&&b.bottom<=844;})()"), true, "390: modal fits the screen");
    eq(await ev("document.documentElement.scrollWidth <= 390"), true, "390: modal adds no sideways scroll");
    await key("Escape", "Escape", 27);

    // reduced motion: no page transition, no modal animation, no reveal hiding, no hover movement
    await go("/", 1280, 900, true);
    eq(await ev("getComputedStyle(document.querySelector('main')).animationName"), "none", "reduce: no page transition");
    eq(await ev("getComputedStyle(document.querySelector('.btn')).transitionDuration"), "0s", "reduce: no button transition");
    await ev("(function(){var d=document.createElement('div');d.setAttribute('data-reveal','');d.id='rv';d.style.marginTop='3000px';d.textContent='x';document.body.appendChild(d);window.SWLUI.reveal();})()");
    eq(await ev("getComputedStyle(document.getElementById('rv')).opacity"), "1", "reduce: reveal never hides content");
    eq(await ev("document.documentElement.classList.contains('js-reveal')"), false, "reduce: no reveal class");
    await click(".nav-tip");
    eq(await ev("getComputedStyle(document.querySelector('dialog.tipm')).animationName"), "none", "reduce: no modal animation");
    await key("Escape", "Escape", 27);
    // normal motion: the transition and the reveal are on, and an off-screen block shows once scrolled to
    await go("/", 1280, 900, false);
    eq(await ev("getComputedStyle(document.querySelector('main')).animationName"), "swl-page-in", "motion: page transition on");
    await ev("(function(){var d=document.createElement('div');d.setAttribute('data-reveal','');d.id='rv';d.style.height='40px';d.style.marginTop='3000px';d.textContent='x';document.body.insertBefore(d, document.body.firstChild.nextSibling);window.SWLUI.reveal();})()");
    await sleep(800);
    eq(await ev("getComputedStyle(document.getElementById('rv')).opacity"), "0", "motion: off-screen block waits");
    await ev("document.getElementById('rv').scrollIntoView()"); await sleep(900);
    eq(await ev("getComputedStyle(document.getElementById('rv')).opacity"), "1", "motion: block shows when scrolled to");
    await ev("window.scrollTo(0,0)");

    // example chips: fills the input and fires input; with data-try-submit it submits the form
    await go("/", 1280, 900);
    await ev("(function(){var f=document.createElement('form');f.id='cf';f.onsubmit=function(e){e.preventDefault();window.__sub=(window.__sub||0)+1;};f.innerHTML='<input id=\"ci\"><div class=\"swl-chips\"><button type=\"button\" class=\"swl-chip\" id=\"c1\" data-try=\"hello\" data-try-target=\"#ci\">A</button><button type=\"button\" class=\"swl-chip\" id=\"c2\" data-try=\"world\" data-try-target=\"#ci\" data-try-submit>B</button></div>';document.querySelector('main').prepend(f);window.__inp=0;document.getElementById('ci').addEventListener('input',function(){window.__inp++;});})()");
    await click("#c1");
    eq(await ev("document.getElementById('ci').value"), "hello", "chip fills the input");
    eq(await ev("window.__inp"), 1, "chip fires input");
    eq(await ev("window.__sub||0"), 0, "no submit without data-try-submit");
    await click("#c2");
    eq(await ev("document.getElementById('ci').value"), "world", "second chip replaces the value");
    eq(await ev("window.__sub"), 1, "data-try-submit submits the form");
    eq(await ev("document.getElementById('c2').getAttribute('aria-pressed')+document.getElementById('c1').getAttribute('aria-pressed')"), "truefalse", "chip pressed state");
    sock.close();
  } finally {
    chrome.kill("SIGTERM"); server.close();
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* temp dir */ }
  }
}

(async () => {
  if (!chromeBin) console.log("SKIP browser checks: no Chrome found");
  else await browser();
  console.log("test-tip-modal: " + checks + " checks passed" + (chromeBin ? "" : " (browser checks skipped)"));
})().catch((e) => { console.error(e); process.exit(1); });
