#!/usr/bin/env python3
"""Checks for /dust-sweeper/ and the home scan module. Run: python3 tools/test-dust-sweeper.py
The selection, fee and allow-list rules are tested in tools/test-dust-sweeper.js."""
import json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLUNKY = re.compile("(?i)" + "5% " + "service fee|taken from " + "recovered SOL|shown " + "before you sign")   # dropped by the owner on 23 Dec 2026
PAGE = ROOT / "dust-sweeper" / "index.html"
ASSETS = ROOT / "assets" / "dust-sweeper"
JS = ["dust-core.js", "dust-rpc.js", "dust-wallet.js", "dust-app.js", "hero-scan.js"]
SALES = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H"
BANNED = re.compile(
    r"\b(free|public|internal|proprietary|private|exclusive|insider|coming soon|safe|safety|safely|unsafe|"
    r"verified|verify|unverified|score|profits?|profitable|guarantee(?:d|s)?|bots?|team of AI|in development)\b",
    re.I,
)
COMPETITORS = re.compile(r"incinerator|sol-?cleaner|solmoon", re.I)
CSP_OK = (
    "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data:; font-src 'none'; "
    "connect-src 'self' https: https://cloudflareinsights.com; frame-src 'none'; manifest-src 'self'; base-uri 'none'; form-action 'none'"
)


def visible(src):
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)
    s = re.sub(r"(?s)<!--.*?-->", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    meta = " ".join(re.findall(r'(?i)\b(?:content|alt|title|aria-label|placeholder)="([^"]*)"', src))
    return re.sub(r"\s+", " ", s + " " + meta)


def js_strings(src):
    """String literals in a JS file, comments removed: the copy a visitor can see."""
    src = re.sub(r"(?s)/\*.*?\*/", " ", src)
    src = re.sub(r"(?m)^\s*//.*$", " ", src)
    return " ".join(m.group(2) for m in re.finditer(r"(['\"])((?:\\.|(?!\1).)*)\1", src))


class DustSweeperPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()
        self.js = {n: (ASSETS / n).read_text() for n in JS}

    def test_page_not_a_redirect_stub(self):
        self.assertNotIn('content="redirect"', self.html)
        self.assertNotIn("http-equiv=\"refresh\"", self.html)
        self.assertNotIn('name="robots" content="noindex"', self.html)
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/dust-sweeper/">', self.html)

    def test_csp_and_assets(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertEqual(csp, CSP_OK)
        self.assertNotIn("unsafe-inline", csp)
        self.assertNotIn("unsafe-eval", csp)
        hrefs = re.findall(r'<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"', self.html)
        self.assertEqual(hrefs, ["/assets/site.css?v=20261228apps", "/assets/dust-sweeper/dust-sweeper.css?v=ds12", "/assets/footer-unified.css?v=20261228osa"])
        srcs = re.findall(r'<script[^>]+src="([^"]+)"', self.html)
        self.assertEqual(srcs, ["/assets/nav.js", "/assets/sw-register.js",
                           "/assets/ui.js?v=u1", "/assets/tip/tip-modal.js?v=t2", "/assets/crypto-wallet-mount.js", "/assets/wallet.js",
                           "/assets/dust-sweeper/dust-core.js?v=ds11",
                           "/assets/dust-sweeper/dust-rpc.js?v=ds8",
                           "/assets/wallet-detect.js?v=wd1",
                           "/assets/dust-sweeper/dust-wallet.js?v=ds7",
                           "/assets/dust-sweeper/dust-app.js?v=ds15"])
        self.assertIsNone(re.search(r"<style[\s>]", self.html))
        self.assertIsNone(re.search(r'\sstyle="', self.html))
        for n, src in self.js.items():
            self.assertNotRegex(src, r"https?://(cdn|unpkg|jsdelivr|esm\.sh|cdnjs)", n)
            self.assertNotIn("import(", src, n)
            self.assertNotIn("eval(", src, n)

    def test_required_lines(self):
        body = visible(self.html)
        # audit-10 P0-1: one plain line on the page; the technical detail once, in a closed <details> at the very bottom
        self.assertEqual(body.count("The check is read-only; sweeping asks you to sign each transaction. We never store your address, and nothing moves until you approve it in your wallet."), 1)
        self.assertNotIn("Where your scan goes", body)
        main = self.html.split("<main", 1)[1].split("</main>", 1)[0]
        tech = re.search(r'<details class="ds-tech" id="ds-tech">(.*?)</details>', main, re.S)
        self.assertIsNotNone(tech)
        self.assertNotRegex(self.html, r'id="ds-tech"[^>]*\bopen\b')
        self.assertGreater(main.index('id="ds-tech"'), main.index('class="next-step"'))
        self.assertEqual(re.sub(r"\s+", "", main[main.index(tech.group(0)) + len(tech.group(0)):]), "</div></section>")   # very bottom
        t = tech.group(1)
        self.assertIn("<summary>Technical details</summary>", t)
        for s_ in ("your wallet address goes to our server (api.solwhalelabs.com), which asks a Solana RPC provider", "We don't store or log your address.",
                   "Quick scan (only if our server doesn't answer):", "Your own RPC URL:", "Before you sign:"):
            self.assertIn(s_, visible(t), s_)
        self.assertNotIn("PublicNode", visible(main.replace(tech.group(0), "")))
        # REPORT-r4 P2-8: the two trailing technical lines are gone; the list above and /privacy/#lookups cover them.
        for gone in ("Solana on-chain data, read via Solana RPC.", "Quick scans, test-runs and sends go from your browser to PublicNode's Solana RPC.",
                     'id="ds-privacy"', 'id="ds-method"', "ds-method-all"):
            self.assertNotIn(gone, self.html, gone)
        self.assertLess(t.index('id="ds-proxy"'), t.index('id="ds-scan-how"'))
        for i in ("ds-scan-how", "ds-proxy"):
            self.assertIn('id="%s"' % i, t)
            self.assertEqual(self.html.count('id="%s"' % i), 1)
        # the RPC field sits in a closed "Advanced" panel
        self.assertIn('<details class="ds-options" id="ds-options">\n        <summary>Advanced</summary>', self.html)
        self.assertIn("Signing sends each transaction through your own wallet.", body)
        for line in ("If a close does not go through, the whole transaction fails and our 5% is not taken; the Solana network fee still applies."):
            self.assertIn(line, body, line)
        for old in ("Keep 100%", "keep 100%", "No service fee", "no service fee", "No fee on empty", "1%"):
            self.assertNotIn(old, body, old)
        self.assertIn("got its own small account on Solana, and a standard token account holds about 0.0015 SOL. Close the empty ones and that SOL comes back to you.", body)   # S6, content audit P1-11
        self.assertNotIn("0.002 SOL", body)
        self.assertNotIn("Burned tokens are gone for good", body)
        self.assertNotIn("burned and destroyed", body)
        self.assertNotIn("These tokens will be burned:", body)
        self.assertNotIn('id="ds-burn-list"', self.html)
        self.assertNotIn('id="ds-burn-warn"', self.html)
        self.assertNotIn('id="ds-burn-ok"', self.html)
        self.assertIn("Accounts that still hold tokens are listed, but they are not closed here.", body)
        self.assertIn("Empty accounts start ticked. Accounts that still hold tokens stay listed so you can see them, but they aren't closed here.", body)
        self.assertEqual(len(re.findall(r"not financial advice", re.sub(r"<!--.*?-->", "", self.html, flags=re.S), re.I)), 1)
        app = self.js["dust-app.js"]
        # before-sign summary: plain split line plus accounts, SOL recovered, our 5%, you receive
        self.assertIn("C.previewSplit(f, groups.length)", app)
        self.assertIn('C.previewSplit(splitFee, state.built.length)', app)
        self.assertIn('ds-sign-split', app)
        self.assertIn('id="ds-sign-split"', self.html)
        self.assertLess(self.html.index('id="ds-sign-split"'), self.html.index('id="ds-sign"'))
        for k in ('"Accounts to close"', '"SOL recovered"', '"Our 5%"', '"You receive"'):
            self.assertIn(k, app, k)
        self.assertNotIn('"We keep 5% ("', app)
        self.assertNotIn("100%", app)
        self.assertNotIn("1% of", app)
        core = self.js["dust-core.js"]
        self.assertIn('n === 1 ? "one transaction" : n + " transactions"', core)
        self.assertIn('"SolWhale fee waived"', core)
        self.assertIn('"SolWhale fee none"', core)
        self.assertIn('" of reclaimed rent"', core)

    def test_copy_rules(self):
        body = visible(self.html)
        m = BANNED.search(body)
        self.assertIsNone(m, m and body[max(0, m.start() - 60):m.end() + 40])
        self.assertIsNone(COMPETITORS.search(self.html))
        for n in ("dust-app.js", "hero-scan.js", "dust-wallet.js", "dust-rpc.js"):
            s = js_strings(self.js[n])
            m = BANNED.search(s)
            self.assertIsNone(m, "%s: %s" % (n, m and s[max(0, m.start() - 60):m.end() + 40]))
            self.assertIsNone(COMPETITORS.search(self.js[n]), n)
        self.assertNotIn("100%", body)
        self.assertNotRegex(body, r"(?i)(?<!and )close your (wallet|account)")
        for n in ("dust-app.js", "hero-scan.js"):
            self.assertNotRegex(js_strings(self.js[n]), r"(?i)(?<!and )close your (wallet|account)", n)
        # S4: no provider names in visitor-facing copy (only the RPC line's PublicNode).
        for n in ("dust-app.js", "hero-scan.js", "dust-wallet.js", "dust-rpc.js"):
            self.assertNotIn("Helius", js_strings(self.js[n]), n)
        self.assertNotIn("Helius", body)

    def test_never_asks_for_keys(self):
        low = self.html.lower()
        self.assertNotRegex(low, r'<input[^>]+(seed|mnemonic|secret|private)')
        self.assertIn("never asks for your seed phrase or secret key", low)
        for n, src in self.js.items():
            self.assertNotIn("localStorage", src, n)
            self.assertNotIn("sessionStorage", src, n)
            self.assertNotIn("document.cookie", src, n)

    def test_one_fee_recipient(self):
        core = self.js["dust-core.js"]
        self.assertEqual(core.count('var SALES_SOL = "%s";' % SALES), 1)
        self.assertIn("FEE_BPS = 500n", core)
        self.assertNotIn("FEE_BPS_DUST", core)
        self.assertNotIn("FEE_BPS_EMPTY", core)
        for n, src in self.js.items():
            if n != "dust-core.js":
                self.assertNotIn(SALES, src, n + " must use SWLDustCore.SALES_SOL")
        old = "".join(["Aq", "on", "Em"])
        for p in [PAGE] + [ASSETS / n for n in JS]:
            self.assertNotIn(old, p.read_text(), str(p))

    def test_simulate_before_sign(self):
        app = self.js["dust-app.js"]
        self.assertLess(app.index("R.simulate("), app.index("W.signAndSend("))
        self.assertIn('$("ds-sign").disabled = !ok', app)
        rpc = self.js["dust-rpc.js"]
        self.assertIn("sigVerify: false, replaceRecentBlockhash: true", rpc)
        self.assertIn('"https://solana-rpc.publicnode.com"', rpc)
        self.assertNotIn("api.mainnet-beta.solana.com", rpc)
        self.assertNotIn("requestAirdrop", rpc)

    def test_hero_module_contract(self):
        hero = self.js["hero-scan.js"]
        self.assertIn('getElementById("swl-hero-scan")', hero)
        self.assertIn('"Scan my wallet"', hero)
        self.assertIn('"Or check any address"', hero)
        self.assertNotIn("Connect wallet and scan", hero)
        self.assertNotIn("preview any address", hero)
        self.assertIn("W.connect().then(", hero)        # connect, then scan, in one flow
        self.assertIn('"You receive"', hero)
        self.assertNotIn('"You can reclaim"', hero)
        self.assertNotIn("This wallet can reclaim", hero)
        self.assertIn("R.scan(", hero)          # same scan code as the page
        for bad in ("signAndSend", "buildTx", "simulate", "classify("):
            self.assertNotIn(bad, hero)
        self.assertNotIn("getTokenAccountsByOwner", hero)

    def test_scan_labels(self):
        body = visible(self.html)
        self.assertIn("Scan my wallet", body)
        self.assertIn("Or check any address", body)
        # REPORT-r4 P2-8: one Scan my wallet / check any address pair (hero); the box keeps its title only.
        self.assertEqual(self.html.count(">Scan my wallet</button>"), 1)
        self.assertNotIn("or check any address</span>", self.html)
        self.assertIn('<a class="ds-hero-alt" href="#ds-start">Or check any address</a>', self.html)
        # 23 Dec 16:16 GMT: the owner dropped the clunky fee sentence; it must be gone from the page.
        self.assertNotRegex(self.html, CLUNKY)
        self.assertIn("Recover SOL you didn’t know you had.", body)
        self.assertNotIn("We keep 5% of the SOL you recover. You keep 95%,", body)
        for bad in ("Connect wallet and scan", "preview any address"):
            self.assertNotIn(bad, body)
            self.assertNotIn(bad, " ".join(js_strings(self.js["dust-app.js"])))
        hero = re.search(r'<section class="[^"]*ds-hero.*?</section>', self.html, re.S)
        hero_text = visible(hero.group(0)) if hero else ""
        self.assertTrue(hero_text)
        for jargon in ("RPC", "rent-exempt", "ATA", "Token-2022", "token-2022", "simulat"):
            self.assertNotIn(jargon, hero_text, jargon)

    def test_fee_waived_wording(self):
        app = self.js["dust-app.js"]
        self.assertIn('"Our 5% is waived on this transaction."', app)
        visible_copy = visible(self.html) + " " + " ".join(js_strings(self.js[n]) for n in ("dust-app.js", "hero-scan.js", "dust-wallet.js", "dust-rpc.js"))
        for bad in (r"unfunded", r"\bempty (sales|fee) (wallet|account)", r"(sales|fee) (wallet|account) (is|was) empty", r"holds? 0 SOL",
                    r"minimum a new Solana account", r"has no SOL", r"\bnot funded\b"):
            self.assertIsNone(re.search(bad, visible_copy, re.I), bad)
        self.assertIn('skipped = "fee-waived"', self.js["dust-core.js"])

    def test_full_scan_proxy(self):
        rpc = self.js["dust-rpc.js"]
        self.assertEqual(sum(src.count("api.solwhalelabs.com") for src in self.js.values()), 1)
        self.assertIn('var SCAN_PROXY = "https://api.solwhalelabs.com/rpc/scan";', rpc)
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("https:", csp.split("connect-src", 1)[1].split(";", 1)[0])   # covers https://api.solwhalelabs.com
        app = self.js["dust-app.js"]
        self.assertIn("if (res.fallback) return QUICK_NOTE", app)
        self.assertIn("ds-proxy", app)

    def test_polish_a(self):
        # Honest provenance: no "hand-written" claim in any file header (the code is written and reviewed with AI tools).
        for n, src in self.js.items():
            head = src.split("*/", 1)[0]
            self.assertNotRegex(head, r"(?i)hand-written", n)
            self.assertIn("Uses no third-party libraries.", head, n)
        self.assertNotIn("Helius", self.js["dust-rpc.js"])      # not even in a comment of the public file
        app = self.js["dust-app.js"]
        # "Tick all" says what it ticks and flips to "Untick all"
        self.assertIn('allOn ? "Untick all" : "Tick all"', app)
        self.assertIn('setAttribute("aria-label"', app)
        # a failed test-run is explained in plain words; the raw error stays in the details block
        self.assertNotIn('"Test-run failed: " + JSON.stringify', app)
        self.assertIn("The test-run failed, so this transaction can't be signed. Nothing was sent.", app)
        # nothing closed => the heading does not say "Accounts closed"
        self.assertIn('results.length ? "Accounts closed" : "Nothing was closed"', app)
        # focus moves to the new section heading for keyboard and screen-reader users
        for h in ("ds-results-h", "ds-sim-h", "ds-done-h"):
            self.assertIn('<h2 id="%s" tabindex="-1">' % h, self.html)
            self.assertIn('$("%s").focus({ preventScroll: true })' % h, app)
        # older accounts can hold more than 0.0015 SOL
        self.assertIn("Older accounts and accounts with extra token extensions can hold more; each row in the scan shows what that account returns.", visible(self.html))
        sm = (ROOT / "sitemap.xml").read_text()
        self.assertRegex(sm, r"<loc>https://solwhalelabs.com/dust-sweeper/</loc><lastmod>2026-12-1[4-9]</lastmod>")

    def test_sprint_b_page(self):
        app = self.js["dust-app.js"]
        html = self.html
        # week 3: scan summary and read-only share link are in the page, hidden until a scan
        for i in ("ds-scan-summary", "ds-share", "ds-shared"):
            self.assertRegex(html, r'id="%s"[^>]*hidden' % i)
        for i in ("ds-scan-summary-dl", "ds-summary-copy", "ds-share-url", "ds-share-copy", "ds-share-msg"):
            self.assertEqual(html.count('id="%s"' % i), 1, i)
        self.assertRegex(html, r'<input id="ds-share-url"[^>]*readonly')
        self.assertIn('<label class="sr-only" for="ds-share-url">Read-only scan link</label>', html)
        body = visible(html)
        self.assertIn("Share this scan", body)
        self.assertIn("A read-only link to this address's scan.", body)
        self.assertIn("nothing can be signed from it", body)
        self.assertIn("share it only if you are happy to connect that address to whoever you send it to", body)
        self.assertIn("the link holds the address after the #, the part of a web address your browser does not send to our site", body)
        # the summary never claims anything was closed, and says what it is
        self.assertIn("This is a scan. Nothing has been closed yet.", app)
        self.assertIn('"SOL recovered if all "', app)
        # a shared view never reaches the sign path
        self.assertRegex(app, r"function checkAll\(\) \{\s*if \(state\.shared\) return;")
        self.assertRegex(app, r"function signAll\(\) \{\s*if \(state\.shared\) return;")
        self.assertIn('runScan(shared, "preview", true)', app)
        # the address stays in the fragment: no query parameter, no server call for the link
        self.assertNotIn("?view=", app)
        self.assertEqual(sum(src.count("#view=") for n, src in self.js.items() if n != "dust-core.js"), 1)   # only a comment names the format outside core
        # week 2: the extra step is named wherever it applies
        for s_ in ("Withheld fees", "Extra step", "Includes a step that sends the token issuer's withheld fees"):
            self.assertIn(s_, app, s_)
        self.assertIn("(not to you, not to us)", app)
        core = self.js["dust-core.js"]
        self.assertIn("IX_TOKEN_FEE_EXT = 26, IX_HARVEST_TO_MINT = 4", core)
        self.assertNotIn("HarvestWithheldTokensToMint", visible(html))
        self.assertEqual(core.count("IX_BURN_CHECKED) {\n          throw"), 1)   # burn is still refused
        for n, src in self.js.items():
            self.assertNotRegex(js_strings(src), r"(?i)\b(guaranteed|risk-free)\b", n)

    def test_safety_c_wording(self):
        body = visible(self.html)
        app = self.js["dust-app.js"]; core = self.js["dust-core.js"]
        hero = (ROOT / "index.html").read_text()
        # N1: the owner always gets at least 95% (the 5% is rounded down)
        self.assertIn("We keep 5% of the SOL each account returns, rounded down to a whole lamport, so you keep at least 95%. It all happens in the same transaction.", body)
        self.assertNotIn("you keep 95%", body)
        self.assertIn('(fee > 0n ? " (at least 95%)" : "")', app)
        self.assertIn(': " (at least 95%)")', core)
        self.assertNotIn(': " (95%)")', core)
        # N5 (changed 23 Dec 16:16 GMT, owner: "Stop this please, it looks shit"): the clunky fee sentence is gone
        # everywhere in the repo, and the only fee label left in the sweep flow is the short "5% fee" row
        # in the breakdown shown before signing.
        for p in sorted(ROOT.rglob("*")):
            if ".git" in p.parts or not p.is_file() or p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".ico", ".woff", ".woff2", ".gif", ".pdf", ".zip"):
                continue
            try:
                src = p.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            self.assertNotRegex(src, CLUNKY, str(p.relative_to(ROOT)))
        self.assertIn('pair("5% fee", fee > 0n ?', app)
        self.assertNotIn("ds-fee-note", "A 5%", app)
        self.assertNotIn("5% fee on the SOL you recover", hero)
        # N2: privacy page names the share link, straight after the Dust Sweeper lookups item
        priv = (ROOT / "privacy" / "index.html").read_text()
        i = priv.index("<li>Dust Sweeper runs in your browser.")
        j = priv.index("<li>Dust Sweeper share link:", i)
        self.assertNotIn("<li>", priv[priv.index("</li>", i) + 5:j])
        self.assertRegex(priv[j:j+700], r"The link can(&#x27;|')t sign anything\.</li>")
        self.assertNotIn("analytics", priv[j:j+700].lower())

    def test_json_ld(self):
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html)
        data = json.loads(m.group(1))
        self.assertNotIn("aggregateRating", json.dumps(data))


if __name__ == "__main__":
    unittest.main(verbosity=2)
