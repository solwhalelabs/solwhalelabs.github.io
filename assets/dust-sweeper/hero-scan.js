/*! SolWhale Dust Sweeper home scan v1.0.0 (MIT, SolWhale Labs). Hand-written, no third-party code.
 * Drop-in for the home page hero. Needs dust-core.js, dust-rpc.js and dust-wallet.js loaded first, and
 * one container:  <div class="dsh" id="swl-hero-scan" data-href="/dust-sweeper/"></div>
 * Connect wallet and scan -> read-only scan (the same SWLDustRpc.scan the sweeper page uses) ->
 * "You can reclaim X SOL" -> link to /dust-sweeper/ to review and close. It never builds or signs anything.
 * With no wallet in the browser, the button is a plain link to /dust-sweeper/, where the address preview works.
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
  var cta = el("a", "btn btn-primary btn-big dsh-cta", "Connect wallet and scan");
  cta.href = href; cta.id = "dsh-cta";
  var alt = el("a", "dsh-alt", "Or preview any address"); alt.href = href + (q ? "?" + q.slice(0, -1) : "") + "#preview";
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
  function wire() {
    // With a wallet in the browser the CTA connects in place; without one it stays a link to the sweeper page.
    if (!W.anyInstalled() || cta.getAttribute("data-wired")) return;
    cta.setAttribute("data-wired", "1"); cta.setAttribute("role", "button");
    cta.addEventListener("click", function (e) {
      e.preventDefault();
      var a = W.address();
      if (a) { scan(a); return; }
      W.connect().then(function (addr) { scan(addr); }, function () { /* the picker was closed */ });
    });
  }
  window.addEventListener("swl:dust-wallets", wire);
  W.onChange(function (addr) {
    cta.textContent = addr ? "Scan my wallet" : "Connect wallet and scan";
    if (addr && addr !== lastOwner) scan(addr);
  });
  wire(); setTimeout(wire, 800);
})();
