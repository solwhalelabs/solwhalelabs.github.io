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
        self.assertIn('<p class="fine dsh-fine">Read-only scan. We never store your address, and nothing moves until you approve it in your wallet.</p>', hero)
        self.assertIn("<p class=\"lead\">Every token account holds about 0.0015 SOL as rent, more on older accounts. Close the empty ones and keep 100% of the reclaimed SOL. You pay only the network fee.</p>", hero)
        text = re.sub(r"<[^>]+>", " ", hero)
        for jargon in ("RPC", "PublicNode", "rent-exempt", "ATA", "Token-2022", "token-2022", "simulat", "Connect wallet and scan", "preview any address"):
            self.assertNotIn(jargon, text, jargon)
        tools = self.html.split('id="tools-title"', 1)[1].split("</section>", 1)[0]
        self.assertIn("Lookups go from your browser to PublicNode's Solana RPC.", tools)
        self.assertIn('href="/dust-sweeper/#ds-where-h">Where your scan goes</a>', tools)
        self.assertEqual(self.html.count("Lookups go from your browser to PublicNode's Solana RPC."), 1)
        self.assertIn('<h2 id="hero-title" class="hl">Check any Solana token', self.html)
        self.assertIn('id="tc-title"', self.html.split('id="token-check"', 1)[1].split("</section>", 1)[0])

    def test_meta_leads_with_sweeper(self):
        for pat in (r"<title>([^<]+)</title>", r'<meta name="description" content="([^"]+)"', r'<meta property="og:title" content="([^"]+)"',
                    r'<meta property="og:description" content="([^"]+)"', r'<meta name="twitter:title" content="([^"]+)"', r'<meta name="twitter:description" content="([^"]+)"'):
            v = re.search(pat, self.html).group(1)
            self.assertRegex(v[:90], r"SOL locked in empty token accounts|empty Solana token accounts", v)

    def test_scripts_csp_css(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("connect-src 'self' https://api.solwhalelabs.com https://solana-rpc.publicnode.com;", csp)   # full-scan proxy + PublicNode
        self.assertIn("full scans go through our server to a Solana RPC provider; your address is not stored.", self.html)
        self.assertNotIn("Helius", self.html)                                   # S4: no provider name in visitor copy
        self.assertIn("about 0.0015 SOL as rent, more on older accounts", self.html)   # S6
        self.assertNotIn("0.002 SOL", self.html)
        priv = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")   # S5
        self.assertIn("Dust Sweeper runs in your browser. For a full scan, the wallet address goes to our server (api.solwhalelabs.com), which asks a Solana RPC provider for that wallet's token accounts. We don't store or log the address. Quick scans, simulations and sends go from your browser to the Solana RPC named on the page, and signing happens only in your own wallet.", priv)
        srcs = re.findall(r'<script[^>]+src="(/assets/dust-sweeper/[^"]+)"', self.html)
        self.assertEqual(srcs, ["/assets/dust-sweeper/dust-core.js", "/assets/dust-sweeper/dust-rpc.js", "/assets/dust-sweeper/dust-wallet.js", "/assets/dust-sweeper/hero-scan.js"])
        self.assertIn('<link rel="stylesheet" href="/assets/dust-sweeper/dust-sweeper.css">', self.html)

    def test_links_everywhere(self):
        chips = re.search(r'<nav class="x-chips"[\s\S]*?</nav>', self.html).group(0)
        self.assertEqual(re.findall(r'href="([^"]+)"', chips)[0], "/dust-sweeper/")
        self.assertIn('<a class="x-card" href="/dust-sweeper/"><h3>Dust Sweeper</h3>', self.html)
        header = (ROOT / "_partials" / "header.html").read_text()
        tools = header.split('id="nav-tools"', 1)[1].split("</ul>", 1)[0]
        self.assertEqual(re.findall(r'href="([^"]+)"', tools)[0], "/dust-sweeper/")
        self.assertIn('<li><a href="/dust-sweeper/">Dust Sweeper</a></li>', (ROOT / "_partials" / "footer.html").read_text())
        self.assertIn('href="/dust-sweeper/">Open the Dust Sweeper</a>', (ROOT / "tools" / "index.html").read_text())
        road = (ROOT / "roadmap" / "index.html").read_text()
        now = road.split("<h2>Now</h2>", 1)[1].split("<h2>Next</h2>", 1)[0]
        self.assertIn("<strong>Dust Sweeper.</strong>", now)
        self.assertIn("https://solwhalelabs.com/dust-sweeper/", (ROOT / "sitemap.xml").read_text())

    def test_copy(self):
        low = self.html.lower()
        for w in ("incinerator", "sol-cleaner", "solmoon", "5%"):
            self.assertNotIn(w, low)


if __name__ == "__main__":
    unittest.main(verbosity=2)
