#!/usr/bin/env python3
"""Home page with the Dust Sweeper hero. Run: python3 tools/test-home-sweeper.py"""
import json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class HomeSweeper(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT / "index.html").read_text()

    def test_hero_first_token_check_second(self):
        # Short hero with the inline scan, step strip, Contract Check card, token check, trust row, closing CTA.
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        ids = re.findall(r'<section class="([^"]+)"(?: id="([^"]+)")?', main)
        self.assertEqual([i[1] for i in ids if i[1]], ["dust-sweeper", "contract-check", "token-check"])
        self.assertEqual(ids[0], ("x-hero x-sweep hv2-hero", "dust-sweeper"))
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<h1 id="sweep-title" class="hl">Get back the SOL locked in', self.html)
        self.assertIn('<div class="dsh dsh-inline" id="swl-hero-scan" data-href="/dust-sweeper/" data-inline="1">', self.html)
        hero = self.html.split('id="dust-sweeper"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<p class="lead">Scan any wallet in seconds and see what you can recover.</p>', hero)
        # The HTML already holds the DOM hero-scan.js builds in inline mode (no layout shift when it runs): address box open, then wallet button, then the result slot.
        self.assertIn('<div class="dsh-addr" id="dsh-addr-row"><label class="sr-only" for="dsh-addr">Solana wallet address</label>', hero)
        self.assertIn('<button class="btn btn-primary dsh-addr-go" type="button" id="dsh-addr-go">Scan</button>', hero)
        self.assertIn('<div class="dsh-row"><a class="btn btn-outline dsh-cta" id="dsh-cta" href="/dust-sweeper/">Connect wallet</a></div><div class="dsh-out" role="status" aria-live="polite"></div>', hero)
        self.assertLess(hero.index('id="dsh-addr"'), hero.index('id="dsh-cta"'))
        self.assertIn('<p class="fine dsh-fine">Read-only. We never store your address. <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', hero)
        self.assertIn('A 5% service fee is taken from recovered SOL; shown before you sign.', hero)
        self.assertNotIn('You keep 95%', hero)
        self.assertNotIn('What Token Check reads', self.html)
        self.assertNotIn('id="tc-title"', self.html)
        self.assertNotIn('class="price">5%', self.html)
        text = re.sub(r"<[^>]+>", " ", hero)
        for jargon in ("RPC", "PublicNode", "rent-exempt", "ATA", "Token-2022", "token-2022", "simulat", "preview any address"):
            self.assertNotIn(jargon, text, jargon)
        # no scan-routing paragraph in the main UI; provider detail lives on /privacy/#lookups
        self.assertNotIn("full scans go through our server", main)
        self.assertNotIn("Where your scan goes", main)
        self.assertNotIn("PublicNode", main)
        self.assertNotIn("x-home-fine", self.html)
        self.assertEqual(self.html.count("We never store your address."), 1)
        # step strip, then the Contract Check card
        self.assertLess(self.html.index('class="hv2-steps"'), self.html.index('id="contract-check"'))
        self.assertEqual(re.findall(r"<b>([^<]+)</b>", main.split('class="hv2-steps"', 1)[1].split("</section>", 1)[0]), ["Scan", "Review", "Approve"])
        # token box keeps its message and its own Where lookups go link
        tc = self.html.split('id="token-check"', 1)[1].split("</section>", 1)[0]
        form_end, msg = tc.index("</form>"), tc.index('id="home-mint-msg"')
        link = tc.index('id="home-mint-lookups"')
        self.assertTrue(form_end < msg < link)
        self.assertIn('<p class="fine">Read-only. Nothing is stored.</p>', tc)
        self.assertIn('<p class="paste-hint-actions">', tc)
        self.assertIn('<a class="btn btn-outline btn-small" href="/privacy/#lookups">Where lookups go</a>', tc)
        self.assertIn('<a class="btn btn-outline btn-small" href="/sol-token-check/?mint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v">Try it with USDC</a>', tc)
        self.assertIn('<h2 id="tools-title" class="hl">Check any token</h2>', tc)
        # the fee rule is stated in one place on home: the hero lead and the scan result (JS)
        for old in ("keep 100%", "has no fee", "1% fee"):
            self.assertNotIn(old, self.html, old)
        # closing CTA
        cta = self.html.split('id="cta-title"', 1)[1].split("</section>", 1)[0]
        self.assertIn("Get your SOL back.", cta)
        self.assertEqual(re.findall(r'<a class="btn[^"]*" href="([^"]+)"', cta), ["/dust-sweeper/", "mailto:support@solwhalelabs.com?subject=Contract%20Check%20request"])
        self.assertNotIn("/autocall/", main)

    def test_copy_is_short(self):
        # The page's own copy (main, visible text) was 563 words; it stays under 40% of that.
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        main = re.sub(r"<(script|style|svg)[\s\S]*?</\1>", "", main)
        words = re.sub(r"<[^>]+>", " ", main).split()
        self.assertLess(len(words), 225, len(words))

    def test_contract_check_card(self):
        card = self.html.split('id="contract-check"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<a class="btn btn-primary" href="mailto:support@solwhalelabs.com?subject=Contract%20Check%20request">Request a check</a>', card)
        self.assertIn('href="/contract-check/sample-report/">See a sample review</a>', card)
        tiers = re.findall(r'<span class="hv2-tier-name">([^<]+)</span><span class="hv2-tier-price">([^<]+) <small>USDC</small></span><span class="hv2-tier-time">([^<]+)</span>', card)
        self.assertEqual(tiers, [("Quick", "49", "48 hours"), ("Standard", "149", "3 to 4 days"), ("Custom", "299+", "Quoted")])
        cc = json.loads((ROOT / "contract-check" / "config.json").read_text(encoding="utf-8"))
        self.assertEqual([t["prices"]["USDC"] for t in cc["tiers"]], ["49.00", "149.00", "299.00"])
        self.assertEqual(self.html.count("<h2 id=\"cc-title\""), 1)
        for bad in ("uarantee", "not a full audit", "AI agents", "beta"):
            self.assertNotIn(bad, self.html)

    def test_meta_leads_with_sweeper(self):
        for pat in (r"<title>([^<]+)</title>", r'<meta name="description" content="([^"]+)"', r'<meta property="og:title" content="([^"]+)"',
                    r'<meta property="og:description" content="([^"]+)"', r'<meta name="twitter:title" content="([^"]+)"', r'<meta name="twitter:description" content="([^"]+)"'):
            v = re.search(pat, self.html).group(1)
            self.assertRegex(v[:90], r"(?i)SOL from empty token accounts|empty Solana token accounts|^Empty token accounts,", v)
            self.assertLessEqual(len(v), 160, v)

    def test_scripts_csp_css(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("connect-src 'self' https://api.solwhalelabs.com https://solana-rpc.publicnode.com https://cloudflareinsights.com;", csp)   # full-scan proxy + PublicNode + analytics
        self.assertNotIn("Helius", self.html)                                   # S4: no provider name in visitor copy
        self.assertNotIn("0.002 SOL", self.html)
        priv = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")   # S5
        self.assertIn("Dust Sweeper runs in your browser. For a full scan, the wallet address goes to our server (api.solwhalelabs.com), which asks a Solana RPC provider for that wallet's token accounts. We don't store or log the address. If our server doesn't answer, a quick scan runs from your browser instead. Quick scans, test-runs and sends go from your browser to PublicNode's Solana RPC, or to your own RPC URL if you set one, and signing happens only in your own wallet.", priv)   # audit-10 r2: provider named on /privacy/#lookups
        srcs = re.findall(r'<script[^>]+src="(/assets/dust-sweeper/[^"]+)"', self.html)
        self.assertEqual(srcs, ["/assets/dust-sweeper/dust-core.js?v=ds6", "/assets/dust-sweeper/dust-rpc.js?v=ds6", "/assets/dust-sweeper/dust-wallet.js?v=ds5", "/assets/dust-sweeper/hero-scan.js?v=ds9"])
        self.assertIn('<link rel="stylesheet" href="/assets/dust-sweeper/dust-sweeper.css?v=ds10">', self.html)
        self.assertNotIn("<script>", self.html.replace('<script type="application/ld+json">', ""))   # CSP: script-src 'self', no inline scripts, no hashes
        self.assertNotIn(" onclick=", self.html)
        self.assertNotIn("style=", self.html)
        self.assertNotIn("/rpc/scan", self.html)

    def test_links_everywhere(self):
        self.assertIn('href="/dust-sweeper/"', self.html)
        self.assertIn('<a class="x-card" href="/sol-token-check/">', self.html)
        header = (ROOT / "_partials" / "header.html").read_text()
        tools = header.split('id="nav-tools"', 1)[1].split("</ul>", 1)[0]
        self.assertEqual(re.findall(r'href="([^"]+)"', tools)[0], "/dust-sweeper/")
        self.assertIn('<li><a href="/dust-sweeper/">Dust Sweeper</a></li>', (ROOT / "_partials" / "footer.html").read_text())
        self.assertIn('href="/dust-sweeper/">Open the Dust Sweeper</a>', (ROOT / "tools" / "index.html").read_text())
        road = (ROOT / "roadmap" / "index.html").read_text()
        now = road.split('<h2 id="now">Now</h2>', 1)[1].split('<h2 id="next">Next</h2>', 1)[0]
        self.assertIn("<strong>Dust Sweeper.</strong>", now)
        self.assertIn("https://solwhalelabs.com/dust-sweeper/", (ROOT / "sitemap.xml").read_text())

    def test_copy(self):
        low = self.html.lower()
        for w in ("incinerator", "sol-cleaner", "solmoon", "keep 100%"):
            self.assertNotIn(w, low)


if __name__ == "__main__":
    unittest.main(verbosity=2)
