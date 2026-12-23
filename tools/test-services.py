#!/usr/bin/env python3
"""Checks for the paid services page. Run: python3 tools/test-services.py"""
import json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "services" / "index.html"
INDEX = ROOT / "index.html"
SITEMAP = ROOT / "sitemap.xml"
BANNED = re.compile(r"\b(safe|safety|audit|proprietary|reliability|public)\b", re.I)
# Phase A: the exact Contract Check line near the buy button is required wording, so it is not a banned-word hit.
CC_LINES = (
    "Prepared by SolWhale Labs. This review covers the items listed above; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the items listed under What is covered below; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the items listed in the Contract Check terms; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the items listed on the Contract Check page; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the scope listed in this entry; for a full independent security audit, engage a dedicated audit firm.",
)

class ServicesPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()

    def test_one_h1_canonical_nfa(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<h1>Services and prices</h1>', self.html)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/services/">', self.html)
        self.assertEqual(len(re.findall(r"not financial advice", self.html, re.I)), 1)
        self.assertIn("Not financial advice.", self.html[self.html.find('<footer class="site-footer"'):])

    def test_agents_line_and_no_token(self):
        # Relaunch: no "AI agents" team line anywhere; About carries the AI review system line.
        self.assertNotIn("small team of AI agents", self.html)
        self.assertNotIn("AI review system", (ROOT / "about" / "index.html").read_text())   # audit-10 P1-4

    def test_live_offerings_and_prices(self):
        # Report offers are gone: no pay-page link, no report prices, no order buttons.
        self.assertNotIn("/solwhale-watch-pay/", self.html)
        self.assertNotIn("/reports/", self.html)
        self.assertNotIn(">Get a report<", self.html)
        self.assertNotIn("Token report", self.html)
        self.assertNotIn("Wallet report", self.html)
        self.assertNotIn("Whale alerts", self.html)
        self.assertIsNone(re.search(r"(?<![\d,])(3|5|9|19) USDC", self.html))
        self.assertIn("/contract-check/", self.html)
        self.assertIn("5% of the SOL", self.html)
        self.assertIn("Dust Sweeper", self.html)
        self.assertIn("49 USDC", self.html)
        self.assertIn("149 USDC", self.html)
        self.assertIn("from 299 USDC", self.html)
        self.assertIn("USDC", self.html)
        self.assertNotIn("USDC or SOL", self.html)
        # Quick and Standard are requested and paid on /contract-check/ (8 Dec 2026); the button links there, no order button.
        self.assertIn('href="/contract-check/#request">Request a check</a>', self.html)
        self.assertNotIn("Contract%20Check%20request", self.html)
        self.assertIn(">Request a check<", self.html)
        self.assertNotIn(">Order", self.html)
        self.assertNotIn("Request a Contract Check", self.html)

    def test_no_in_development_items(self):
        # Phase A: tools that are not live are not listed at all.
        self.assertNotIn("in development", self.html.lower())
        self.assertNotIn("coming soon", self.html.lower())

    def test_email_and_naming(self):
        self.assertIn("support@solwhalelabs.com", self.html)
        # Redesign 20 Dec: hello@ appears in the 2 shared header Get a quote CTAs + footer Follow column (mailto + text).
        self.assertEqual(self.html.count("hello@solwhalelabs.com"), 4)
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        # Visible contact is the Questions? line; JSON-LD may also name the address.
        for line in self.html.splitlines():
            if "support@solwhalelabs.com" in line and "application/ld+json" not in line and '"email":' not in line:
                self.assertTrue("Questions?" in line or "Support:" in line or "refund" in line.lower() or "Request a check" in line, line[:120])
        self.assertNotIn("Whale Watch", self.html.replace("SolWhale Watch", ""))
        self.assertNotRegex(self.html, r"email your order|order email|email to order", re.I)

    def test_banned_words(self):
        h = self.html
        for line in CC_LINES:
            h = h.replace(line, "")
        self.assertIsNone(BANNED.search(h), BANNED.search(h) and BANNED.search(h).group(0))

    def test_json_ld_no_ratings(self):
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html)
        self.assertIsNotNone(m)
        data = json.loads(m.group(1))
        blob = json.dumps(data)
        self.assertNotIn("aggregateRating", blob)
        self.assertNotIn("reviewRating", blob)
        types = {n.get("@type") for n in data["@graph"]}
        self.assertIn("Organization", types)


    def test_nav_and_sitemap(self):
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        self.assertIn("https://solwhalelabs.com/services/", SITEMAP.read_text())
        # Phase A: the shared footer links Services on every page.
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap

if __name__ == "__main__":
    unittest.main(verbosity=2)
