#!/usr/bin/env python3
"""Homepage service-picker checks (redesign 20 Dec 2026). Run: python3 tools/test-home-sweeper.py"""
import json, re, sys, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids


class HomeRedesign(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]

    def test_service_picker_and_neutral_cta(self):
        ids = re.findall(r'<section class="([^"]+)"(?: id="([^"]+)")?', self.main)
        self.assertEqual([i[1] for i in ids if i[1]], ["services-picker"])
        self.assertEqual(len(ids), 4)
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<h1 id="home-title">Token checks, <span class="cy-hl">business security</span> help and small client jobs</h1>', self.main)
        cards = re.findall(r'<a class="rd-card-link" href="([^"]+)">([^<]+)</a>', self.main)
        self.assertEqual(cards, [
            ("/tools/", "Community Tools"),
            ("/security/", "Business Security"),
            ("/client-work/", "Custom &amp; Client Work"),
        ])
        self.assertIn("A 5% service fee is taken from recovered SOL, shown before you sign.", self.main)
        for removed in ('id="home-check"', 'id="swl-hero-scan"', 'id="dust-sweeper"', 'id="contract-check"'):
            self.assertNotIn(removed, self.main)
        self.assertIn('<body class="home-no-wallet">', self.html)
        self.assertIn('<script src="/assets/hide-header-wallet.js"></script>', self.html)
        self.assertIn('<h2 id="cta-title" class="hl">Not sure where to start?</h2>', self.main)
        self.assertIn('href="mailto:hello@solwhalelabs.com">Get a quote', self.main)

    def test_copy_voice_and_honest_claims(self):
        text = re.sub(r"<[^>]+>", " ", self.main)
        self.assertIsNone(re.search(r"\b(free|public|safe|safety|guarantee\w*|risk-free|audit\w*|finding|profit\w*)\b", text, re.I))
        self.assertNotIn("Helius", self.html)
        self.assertFalse(leak_ids.found(self.html))

    def test_meta_and_schema(self):
        title = "Solana Tools, Business Security &amp; Client Work | SolWhale Labs"
        desc = "Open-source Solana and EVM token checks, Dust Sweeper, written business security reviews and hardening, and custom automation, web fixes and client work."
        self.assertEqual(re.search(r"<title>([^<]+)</title>", self.html).group(1), title)
        self.assertEqual(re.search(r'<meta name="description" content="([^"]+)"', self.html).group(1), desc)
        ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html, re.S).group(1))
        site = next(it for it in ld["@graph"] if it.get("@type") == "WebSite")
        self.assertEqual(site["description"], desc)
        org = next(it for it in ld["@graph"] if it.get("@type") == "Organization")
        self.assertIn("business security reviews", org["description"])
        self.assertIn("client work", org["description"])

    def test_css_cache_bust_and_csp(self):
        self.assertIn('<link rel="stylesheet" href="/assets/site.css?v=c1">', self.html)
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("script-src 'self' https://static.cloudflareinsights.com;", csp)


if __name__ == "__main__":
    unittest.main(verbosity=2)
