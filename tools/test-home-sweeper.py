#!/usr/bin/env python3
"""Home page with the Dust Sweeper hero. Run: python3 tools/test-home-sweeper.py"""
import re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class HomeSweeper(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT / "index.html").read_text()

    def test_hero_first_token_check_second(self):
        sections = re.findall(r'<section class="([^"]+)"[^>]*id="([^"]+)"', self.html)
        self.assertEqual(sections[0], ("x-hero x-sweep", "dust-sweeper"))
        self.assertEqual(sections[1][1], "token-check")
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<h1 id="sweep-title" class="hl">Get back the SOL locked in', self.html)
        self.assertIn('<div class="dsh" id="swl-hero-scan" data-href="/dust-sweeper/">', self.html)
        # CEO copy: the hero says it plainly; the RPC detail sits below the fold (Tools section) and on /dust-sweeper/.
        hero = self.html.split('id="dust-sweeper"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<a class="btn btn-primary btn-big dsh-cta" href="/dust-sweeper/">Scan my wallet</a>', hero)
        # r5 layout (REPORT-r4 CLS 0.048): the HTML already holds the row hero-scan.js builds, so the hero doesn't grow when it runs.
        self.assertIn('<div class="dsh-row"><a class="btn btn-primary btn-big dsh-cta" href="/dust-sweeper/">Scan my wallet</a><a class="dsh-alt" href="/dust-sweeper/#ds-start">Or check any address</a></div><div class="dsh-out" role="status" aria-live="polite"></div>', hero)
        # Safety r3 F2: the hero fine print carries the Where lookups go link.
        self.assertIn('<p class="fine dsh-fine">Read-only. We never store your address, and nothing moves until you approve it in your wallet. <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', hero)
        self.assertIn("<p class=\"lead\">Every token account holds about 0.0015 SOL as a refundable deposit. Recover the SOL from the empty ones: we keep 5% of what you recover and you keep 95%, sent straight to your wallet in the same transaction.</p>", hero)
        text = re.sub(r"<[^>]+>", " ", hero)
        for jargon in ("RPC", "PublicNode", "rent-exempt", "ATA", "Token-2022", "token-2022", "simulat", "Connect wallet and scan", "preview any address"):
            self.assertNotIn(jargon, text, jargon)
        # audit-10 P0-1 / CEO: no scan-routing paragraph in the main UI; the PublicNode line is page fine print after the last section.
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        self.assertNotIn("full scans go through our server", main)
        self.assertNotIn("Where your scan goes", main)
        sections = main.rsplit("</section>", 1)
        self.assertNotIn("PublicNode", sections[0])
        # audit-10 r2 P1-1: the footnote is the one-line privacy note; provider detail lives on /privacy/#lookups.
        # Safety r3 F2: the duplicate bottom footnote is gone; the sentence appears once, in the hero.
        self.assertNotIn("x-home-fine", self.html)
        self.assertEqual(self.html.count("We never store your address, and nothing moves until you approve it in your wallet."), 1)
        # CEO r3 (b): the token box has its own Where lookups go link, right after the form and its message.
        tc = self.html.split('id="token-check"', 1)[1].split("</section>", 1)[0]
        form_end, msg = tc.index("</form>"), tc.index('id="home-mint-msg"')
        link = tc.index('<p class="paste-hint fine" id="home-mint-lookups">Read-only. Nothing is stored. <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>')
        self.assertTrue(form_end < msg < link < tc.index('<aside class="x-box x-wwc"'))
        self.assertNotIn("PublicNode", main)
        # audit-10 P1-3: six chips, no Dust Sweeper chip (the hero is the sweeper).
        chips = re.search(r'<nav class="x-chips"[\s\S]*?</nav>', self.html).group(0)
        self.assertEqual(re.findall(r'>([^<]+)</a>', chips), ["Token Check", "Terminal", "Post checker", "Contract Check", "Reports", "Learn"])
        # Safety optional item / CEO 12: the fee rule in one plain line.
        self.assertEqual(self.html.count("We keep 5% of the SOL you recover. You keep 95%."), 1)
        for old in ("keep 100%", "has no fee", "1% fee"):
            self.assertNotIn(old, self.html, old)
        # audit-10 P1-1: closing CTA leads with the sweeper.
        cta = self.html.split('id="cta-title"', 1)[1].split("</section>", 1)[0]
        self.assertIn("Get your SOL back.", cta)
        self.assertEqual(re.findall(r'<a class="btn[^"]*" href="([^"]+)"', cta), ["/dust-sweeper/", "/sol-token-check/"])
        self.assertNotIn("/autocall/", main)
        self.assertIn('<h2 id="hero-title" class="hl">Check any Solana token', self.html)
        self.assertIn('id="tc-title"', self.html.split('id="token-check"', 1)[1].split("</section>", 1)[0])

    def test_meta_leads_with_sweeper(self):
        for pat in (r"<title>([^<]+)</title>", r'<meta name="description" content="([^"]+)"', r'<meta property="og:title" content="([^"]+)"',
                    r'<meta property="og:description" content="([^"]+)"', r'<meta name="twitter:title" content="([^"]+)"', r'<meta name="twitter:description" content="([^"]+)"'):
            v = re.search(pat, self.html).group(1)
            self.assertRegex(v[:90], r"(?i)SOL from empty token accounts|empty Solana token accounts|^Empty token accounts,", v)
            self.assertLessEqual(len(v), 160, v)

    def test_scripts_csp_css(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("connect-src 'self' https://api.solwhalelabs.com https://solana-rpc.publicnode.com;", csp)   # full-scan proxy + PublicNode
        self.assertNotIn("Helius", self.html)                                   # S4: no provider name in visitor copy
        self.assertIn("about 0.0015 SOL as a refundable deposit", self.html)   # S6, content audit P2
        self.assertNotIn("0.002 SOL", self.html)
        priv = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")   # S5
        self.assertIn("Dust Sweeper runs in your browser. For a full scan, the wallet address goes to our server (api.solwhalelabs.com), which asks a Solana RPC provider for that wallet's token accounts. We don't store or log the address. If our server doesn't answer, a quick scan runs from your browser instead. Quick scans, test-runs and sends go from your browser to PublicNode's Solana RPC, or to your own RPC URL if you set one, and signing happens only in your own wallet.", priv)   # audit-10 r2: provider named on /privacy/#lookups
        srcs = re.findall(r'<script[^>]+src="(/assets/dust-sweeper/[^"]+)"', self.html)
        self.assertEqual(srcs, ["/assets/dust-sweeper/dust-core.js?v=ds5", "/assets/dust-sweeper/dust-rpc.js?v=ds5", "/assets/dust-sweeper/dust-wallet.js?v=ds5", "/assets/dust-sweeper/hero-scan.js?v=ds5"])
        self.assertIn('<link rel="stylesheet" href="/assets/dust-sweeper/dust-sweeper.css?v=ds5">', self.html)

    def test_links_everywhere(self):
        chips = re.search(r'<nav class="x-chips"[\s\S]*?</nav>', self.html).group(0)
        self.assertNotIn('href="/dust-sweeper/"', chips)
        self.assertIn('<a class="x-card" href="/dust-sweeper/"><h3>Dust Sweeper</h3>', self.html)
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
