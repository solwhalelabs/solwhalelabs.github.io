#!/usr/bin/env python3
"""Checks for the Security reviews page. Run: python3 tools/test-security-reviews.py"""
import json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "security-reviews" / "index.html"
CC = ROOT / "contract-check" / "index.html"
SITEMAP = ROOT / "sitemap.xml"

PUBLIC_PROTOCOLS = [
    "Aave V4 — tokenization vault",
    "Aave V4 — position managers",
    "marginfi v2 — liquidation tagging",
    "Aave V4 — liquidation",
    "Aave V4 — Hub interest and premium accrual",
    "marginfi v2 — bank, oracle and integration pricing",
]
OUTCOME = "No reportable issues in scope"

class SecurityReviewsPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()

    def test_one_h1_canonical_nfa(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('id="hero-title">Security reviews</h1>', self.html)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/security-reviews/">', self.html)
        self.assertEqual(len(re.findall(r"not financial advice", self.html, re.I)), 1)
        self.assertIn("Not financial advice.", self.html[self.html.find('<footer class="site-footer"'):])

    def test_page_name_has_no_safe_or_audit(self):
        title = re.search(r"<title>(.*?)</title>", self.html).group(1)
        h1 = re.search(r"<h1[^>]*>(.*?)</h1>", self.html).group(1)
        self.assertIsNone(re.search(r"safe|safety|audit", title, re.I))
        self.assertIsNone(re.search(r"safe|safety|audit", h1, re.I))

    def test_informal_header_and_no_endorsement(self):
        # content audit P0-5: coverage notes that say what was checked; no "Informal", no "No findings filed".
        self.assertIn("Coverage notes from our security reviews of live protocols, under their published security research rules.", self.html)
        self.assertNotIn("Informal", self.html)
        self.assertNotIn("No findings filed", self.html)
        self.assertIn(
            "Reviews were done independently under each protocol&rsquo;s published security research rules.",
            self.html,
        )

    def test_six_public_rows_verbatim(self):
        body = re.search(r"<tbody>(.*?)</tbody>", self.html, re.S).group(1)
        rows = re.findall(r"<tr>(.*?)</tr>", body, re.S)
        self.assertEqual(len(rows), 6)
        texts = [" ".join(re.sub(r"<[^>]+>", " ", r).split()) for r in rows]
        for name in PUBLIC_PROTOCOLS:
            self.assertTrue(any(name in t for t in texts), name)
        self.assertEqual(sum(OUTCOME in t for t in texts), 6)
        self.assertIn("28 Nov 2026", self.html)
        self.assertIn("29 Nov 2026", self.html)

    def test_no_internal_section(self):
        self.assertNotIn("INTERNAL", self.html)
        self.assertNotIn("DELETE BEFORE PUBLISHING", self.html)
        self.assertNotIn("HELD", self.html)

    def test_email_and_urgency(self):
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        self.assertIn("support@solwhalelabs.com", self.html)
        for line in self.html.splitlines():
            if "support@solwhalelabs.com" in line and "application/ld+json" not in line and '"email":' not in line:
                self.assertRegex(line, r"Questions\?|Support:")
        self.assertNotRegex(self.html, r"limited time|act now|hurry|don't miss|coming soon", re.I)

    def test_json_ld_no_ratings(self):
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html)
        self.assertIsNotNone(m)
        data = json.loads(m.group(1))
        blob = json.dumps(data)
        self.assertNotIn("aggregateRating", blob)
        self.assertNotIn("reviewRating", blob)

    def test_cc_link_and_sitemap(self):
        # r4: the hidden nav item that carried this link is gone; /work/ links here instead (checked below).
        # audit-10 P1-11: the page is unlisted (noindex, hidden in the nav), so it stays out of the sitemap.
        self.assertNotIn("https://solwhalelabs.com/security-reviews/", SITEMAP.read_text())
        self.assertIn('<meta name="robots" content="noindex">', self.html)
        # content audit P1-10: folded into Our work; no longer in the shared nav.
        self.assertNotIn('href="/security-reviews/">Security Reviews', self.html)
        self.assertIn('href="/security-reviews/"', (ROOT / "work" / "index.html").read_text())

if __name__ == "__main__":
    unittest.main(verbosity=2)
