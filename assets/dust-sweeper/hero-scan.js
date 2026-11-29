/*! SolWhale Dust Sweeper home scan v1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 * Drop-in for the home page hero. Needs dust-core.js, dust-rpc.js and dust-wallet.js loaded first, and
 * one container:  <div class="dsh" id="swl-hero-scan" data-href="/dust-sweeper/"></div>
 * "Scan my wallet" connects the wallet (header picker), then runs a read-only scan (the same SWLDustRpc.scan
 * the sweeper page uses) -> "You can reclaim X SOL" -> link to /dust-sweeper/ to review and close.
 * It never builds or signs anything. No wallet, or a closed/rejected connection, shows a plain message with the
 * "check any address" link. Without JavaScript the button is a plain link to /dust-sweeper/.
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
  var cta = el("a", "btn btn-primary btn-big dsh-cta", "Scan my wallet");
  cta.href = href; cta.id = "dsh-cta";
  var checkHref = href + (q ? "?" + q.slice(0, -1) : "") + "#preview";
  var alt = el("a", "dsh-alt", "Or check any address"); alt.href = checkHref;
  var out = el("div", "dsh-out"); out.setAttribute("role", "status"); out.setAttribute("aria-live", "polite");
  var row = el("div", "dsh-row"); row.appendChild(cta); row.appendChild(alt);
  box.appendChild(row); box.appendChild(out);

  var busy = false, lastOwner = null;
  function scan(owner) {
    if (busy || !owner) return;
    busy = true; lastOwner = owner; out.textContent = ""; out.className = "dsh-out";
    out.appendChild(el("p", "dsh-wait", "Scanning " + short(owner) + "\u2026"));
    R.scan(R.makeRpc(R.endpointFor(cluster, null, location.hostname)), owner).then(function (res) {
      var t = res.totals; out.textContent = ""; out.className = "dsh-out dsh-has";
      if (t.emptyCount > 0) {
        out.appendChild(el("span", "dsh-k", "You can reclaim"));
        out.appendChild(el("strong", "dsh-v", C.fmtSol(t.emptyRent, 6) + " SOL"));
        out.appendChild(el("span", "dsh-s", "from " + t.emptyCount + " empty account" + (t.emptyCount === 1 ? "" : "s") + ". Keep 100% of your reclaimed SOL."));
      } else {
        out.appendChild(el("span", "dsh-k", "No empty token accounts found"));
        out.appendChild(el("span", "dsh-s", t.dustCount ? t.dustCount + " small balance" + (t.dustCount === 1 ? "" : "s") + " can be burned and closed." : "Open the sweeper to see every account and what it holds."));
      }
      out.appendChild(el("span", "dsh-note", res.full ? "Full scan of every token account in this wallet."
        : "Quick scan of widely held tokens and recent activity. The sweeper page has the details."));
      var go = el("a", "btn btn-light dsh-go", t.emptyCount ? "Review and close" : "Open the Dust Sweeper");
      go.href = href + "?" + q + "scan=1"; out.appendChild(go);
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
  }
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
