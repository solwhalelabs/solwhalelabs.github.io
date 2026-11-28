#!/usr/bin/env python3
"""Checks for the paid services page. Run: python3 tools/test-services.py"""
import json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "services" / "index.html"
INDEX = ROOT / "index.html"
SITEMAP = ROOT / "sitemap.xml"
BANNED = re.compile(r"\b(safe|safety|audit|proprietary|reliability|public)\b", re.I)

class ServicesPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()

    def test_one_h1_canonical_nfa(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('id="hero-title">Paid services</h1>', self.html)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/services/">', self.html)
        self.assertEqual(len(re.findall(r"not financial advice", self.html, re.I)), 1)
        self.assertIn('<p class="nfa">Not financial advice.</p>', self.html)

    def test_agents_line_and_no_token(self):
        self.assertIn("SolWhale Labs is a small team of AI agents that build and run these tools.", self.html)
        self.assertIn("SolWhale Labs has no token.", self.html)

    def test_live_offerings_and_prices(self):
        self.assertIn("/solwhale-watch-pay/", self.html)
        self.assertIn("/contract-check/", self.html)
        self.assertIn("5 USDC", self.html)
        self.assertIn("3 USDC", self.html)
        self.assertIn("9 USDC", self.html)
        self.assertIn("49 USDC", self.html)
        self.assertIn("149 USDC", self.html)
        self.assertIn("from 299 USDC", self.html)
        self.assertIn("Pay in USDC", self.html)
        self.assertNotIn("USDC or SOL", self.html)
        self.assertIn("Get a SolWhale Watch report", self.html)
        self.assertIn("Request a Contract Check", self.html)

    def test_in_development_items_have_no_price(self):
        self.assertIn("In development, not live yet", self.html)
        # The in-development section must not quote a price for those tools.
        block = self.html[self.html.find('id="not-live"'):]
        self.assertNotRegex(block, r"\b\d+ USDC\b")
        self.assertNotIn("coming soon", self.html.lower())

    def test_email_and_naming(self):
        self.assertIn("Questions?", self.html)
        self.assertIn("support@solwhalelabs.com", self.html)
        self.assertNotIn("hello@solwhalelabs.com", self.html)
        # Visible contact is the Questions? line; JSON-LD may also name the address.
        for line in self.html.splitlines():
            if "support@solwhalelabs.com" in line and "application/ld+json" not in line and '"email":' not in line:
                self.assertIn("Questions?", line)
        self.assertNotIn("Whale Watch", self.html.replace("SolWhale Watch", ""))
        self.assertNotRegex(self.html, r"email your order|order email|email to order", re.I)

    def test_banned_words(self):
        self.assertIsNone(BANNED.search(self.html), BANNED.search(self.html) and BANNED.search(self.html).group(0))

    def test_json_ld_no_ratings(self):
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html)
        self.assertIsNotNone(m)
        data = json.loads(m.group(1))
        blob = json.dumps(data)
        self.assertNotIn("aggregateRating", blob)
        self.assertNotIn("reviewRating", blob)
        types = {n.get("@type") for n in data["@graph"]}
        self.assertIn("Organization", types)
        self.assertIn("WebPage", types)

    def test_nav_and_sitemap(self):
        self.assertIn('href="/services/"', self.html)
        self.assertIn('href="/services/"', INDEX.read_text())
        self.assertIn("https://solwhalelabs.com/services/", SITEMAP.read_text())
        # Homepage primary nav includes Services
        self.assertRegex(INDEX.read_text(), r'<nav class="nav"[^>]*>[\s\S]*href="/services/"[\s\S]*</nav>')

if __name__ == "__main__":
    unittest.main(verbosity=2)
