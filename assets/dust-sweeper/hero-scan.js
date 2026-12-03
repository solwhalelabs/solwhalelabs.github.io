/*! SolWhale Dust Sweeper home scan v1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 * Drop-in for the home page hero. Needs dust-core.js, dust-rpc.js and dust-wallet.js loaded first, and
 * one container:  <div class="dsh" id="swl-hero-scan" data-href="/dust-sweeper/"></div>
 * "Scan my wallet" connects the wallet (header picker), then runs a read-only scan (the same SWLDustRpc.scan
 * the sweeper page uses) -> "You receive X SOL" -> link to /dust-sweeper/ to review and close.
 * With data-inline="1" the address box is open from the start (paste, then "Scan"), the wallet button reads
 * "Connect wallet", and the result button reads "Sweep now" (address in the fragment). Same scan code either way.
 * "Or check any address" opens an address box right in the hero and runs the same read-only scan for that address
 * ("You receive X SOL" -> /dust-sweeper/#addr=... to see every account; the address
 * rides in the fragment, which browsers never send to a server).
 * It never builds or signs anything. No wallet, or a closed/rejected connection, shows a plain message with the
 * "check any address" link. Without JavaScript both are plain links to /dust-sweeper/.
 */
(function () {
  "use strict";
  var C = window.SWLDustCore, R = window.SWLDustRpc, W = window.SWLDustWallet;
  var box = document.getElementById("swl-hero-scan");
  if (!box || !C || !R || !W) return;
  var href = box.getAttribute("data-href") || "/dust-sweeper/";
  var cluster = R.clusterFromSearch(location.search);
  var q = cluster === "mainnet" ? "" : "cluster=" + cluster + "&";
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function short(a) { return a.slice(0, 4) + "\u2026" + a.slice(-4); }

  box.textContent = "";
  var inline = box.getAttribute("data-inline") === "1";
  var cta = inline ? el("a", "btn btn-outline dsh-cta", "Connect wallet") : el("a", "btn btn-primary btn-big dsh-cta", "Scan my wallet");
  cta.href = href; cta.id = "dsh-cta";
  var checkHref = href + (q ? "?" + q.slice(0, -1) : "") + "#preview";
  var alt = el("a", "dsh-alt", "Or check any address"); alt.href = checkHref; alt.id = "dsh-alt";
  alt.setAttribute("aria-controls", "dsh-addr-row"); alt.setAttribute("aria-expanded", inline ? "true" : "false");
  var out = el("div", "dsh-out"); out.setAttribute("role", "status"); out.setAttribute("aria-live", "polite");
  var row = el("div", "dsh-row"); row.appendChild(cta); if (!inline) row.appendChild(alt);
  // Inline address box (hidden until "Or check any address" is tapped).
  var addrRow = el("div", "dsh-addr"); addrRow.id = "dsh-addr-row"; addrRow.hidden = !inline;
  var lab = el("label", inline ? "sr-only" : "dsh-addr-l", "Solana wallet address"); lab.setAttribute("for", "dsh-addr");
  var inp = el("input", "dsh-addr-in"); inp.id = "dsh-addr"; inp.type = "text";
  inp.setAttribute("autocomplete", "off"); inp.setAttribute("autocapitalize", "off"); inp.setAttribute("spellcheck", "false");
  inp.setAttribute("inputmode", "text"); inp.setAttribute("enterkeyhint", "go"); inp.setAttribute("placeholder", "Paste a Solana wallet address");
  var chk = el("button", inline ? "btn btn-primary dsh-addr-go" : "btn btn-light dsh-addr-go", inline ? "Scan" : "Check"); chk.type = "button"; chk.id = "dsh-addr-go";
  var addrLine = el("div", "dsh-addr-line"); addrLine.appendChild(inp); addrLine.appendChild(chk);
  addrRow.appendChild(lab); addrRow.appendChild(addrLine);
  if (inline) { alt = null; box.appendChild(addrRow); box.appendChild(row); box.appendChild(out); }
  else { box.appendChild(row); box.appendChild(addrRow); box.appendChild(out); }

  var busy = false, lastOwner = null;
  function scan(owner, pasted) {
    if (busy || !owner) return;
    busy = true; if (!pasted) lastOwner = owner; out.textContent = ""; out.className = "dsh-out";
    out.appendChild(el("p", "dsh-wait", "Scanning " + short(owner) + "\u2026"));
    R.scan(R.makeRpc(R.endpointFor(cluster, null, location.hostname)), owner).then(function (res) {
      var t = res.totals; out.textContent = ""; out.className = "dsh-out dsh-has";
      if (t.emptyCount > 0) {
        var fee = C.feeOnRent(t.emptyRent), net = t.emptyRent - fee;
        out.appendChild(el("span", "dsh-k", "You receive"));
        out.appendChild(el("strong", "dsh-v", C.fmtSol(net, 6) + " SOL"));
        out.appendChild(el("span", "dsh-s", "from " + t.emptyCount + " empty account" + (t.emptyCount === 1 ? "" : "s") + "." + (pasted ? " Connect that wallet on the sweeper to recover it." : "")));
        out.appendChild(el("span", "dsh-fee", "A 5% service fee (" + C.fmtSol(fee, 6) + " SOL) is taken from recovered SOL; shown before you sign."));
      } else {
        out.appendChild(el("span", "dsh-k", "No empty token accounts found"));
        out.appendChild(el("span", "dsh-s", t.dustCount ? t.dustCount + " small balance" + (t.dustCount === 1 ? "" : "s") + " can be burned and closed." : "Open the sweeper to see every account and what it holds."));
      }
      out.appendChild(el("span", "dsh-note", res.full ? "Full scan of every token account in this wallet."
        : inline ? "Quick scan of the most common tokens. Some older accounts may not show yet."
        : "Quick scan. We checked the most common tokens. Some older accounts may not show yet. Scan again in a minute for the full list."));
      var go = el("a", inline && t.emptyCount > 0 ? "btn btn-primary dsh-go" : "btn btn-light dsh-go", inline && t.emptyCount > 0 ? "Sweep now" : pasted ? "See every account" : t.emptyCount ? "Review and close" : "Open the Dust Sweeper");
      go.href = pasted ? href + (q ? "?" + q.slice(0, -1) : "") + "#addr=" + encodeURIComponent(owner) : href + "?" + q + "scan=1"; out.appendChild(go);
    }, function () {
      out.textContent = ""; out.className = "dsh-out";
      out.appendChild(el("p", "dsh-wait", "The scan didn't finish. Open the Dust Sweeper to try again."));
      var go = el("a", "btn btn-light dsh-go", "Open the Dust Sweeper"); go.href = href + (q ? "?" + q.slice(0, -1) : ""); out.appendChild(go);
    }).then(function () { busy = false; });
  }
  var NO_WALLET = "No Solana wallet found in this browser. Install a wallet app or open this page inside one, or check any address instead.";
  var NOT_CONNECTED = "Your wallet didn't connect, so nothing was scanned. Try again, or check any address instead.";
  function say(msg) {
    if (busy) return;
    out.textContent = ""; out.className = "dsh-out dsh-msg";
    out.appendChild(el("p", "dsh-wait", msg));
    var go = el("a", "btn btn-light dsh-go", "Check any address"); go.href = checkHref; out.appendChild(go);
    go.addEventListener("click", openAddr);
  }
  function openAddr(e) {
    if (e) e.preventDefault();
    addrRow.hidden = false; if (alt) alt.setAttribute("aria-expanded", "true");
    if (inp.focus) inp.focus();
  }
  var BAD_ADDR = "That doesn't look like a Solana wallet address. Check it and try again.";
  function checkTyped() {
    if (busy) return;
    var r = C.readAddressInput(inp.value);
    if (!r.ok) {
      out.textContent = ""; out.className = "dsh-out dsh-msg";
      out.appendChild(el("p", "dsh-wait", r.error === "empty" ? "Paste a Solana wallet address first." : BAD_ADDR));
      if (inp.focus) inp.focus();
      return;
    }
    inp.value = r.value; scan(r.value, true);
  }
  if (alt) { alt.setAttribute("role", "button"); alt.addEventListener("click", openAddr); }
  chk.addEventListener("click", checkTyped);
  inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); checkTyped(); } });
  // One flow: connect (or reuse the connected wallet), then scan. The header picker shows install and
  // open-in-app links when no wallet is found; closing it or rejecting in the wallet ends here with a message.
  function connectThenScan(e) {
    if (e) e.preventDefault();
    if (busy) return;
    var a = W.address();
    if (a) { scan(a); return; }
    if (!W.anyInstalled()) say(NO_WALLET);
    W.connect().then(function (addr) {
      if (addr) scan(addr); else say(W.anyInstalled() ? NOT_CONNECTED : NO_WALLET);
    }, function (err) {
      if (W.address()) return;                             // connected through the picker; onChange scans
      if (!W.anyInstalled()) say(NO_WALLET);
      else if (err && err.name === "DustError") say(err.message);   // e.g. the wallet button is still loading
      else say(NOT_CONNECTED);
    });
  }
  cta.setAttribute("role", "button");
  cta.addEventListener("click", connectThenScan);
  W.onChange(function (addr) {
    if (addr && addr !== lastOwner) scan(addr);
  });
})();
