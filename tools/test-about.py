#!/usr/bin/env python3
"""Checks for the /about/ page (Phase A: a real page, no longer a redirect). Run: python3 tools/test-about.py"""
import re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "about" / "index.html"
SITEMAP = ROOT / "sitemap.xml"


class AboutPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()

    def test_one_h1_canonical_in_sitemap(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/about/">', self.html)
        self.assertNotIn('name="robots" content="noindex"', self.html)
        self.assertIn("https://solwhalelabs.com/about/", SITEMAP.read_text())

    def test_agents_lines_here_not_in_hero(self):
        # r4 CONTENT-AUDIT P1-3: the "builds and runs" line became a plain "Who we are" paragraph.
        self.assertIn("We are a small, independent team. We help individuals and organizations understand what their domains, websites and devices expose, and we explain live cyber incidents with dated, sourced evidence.", self.html)
        self.assertNotIn("AI agents", self.html)
        # The AI review line must not appear.
        self.assertNotIn("AI review system", self.html)
        self.assertIn('<a href="/reports/"><strong>Live cyberattack investigations</strong></a>', self.html)
        h1 = re.search(r"<h1[^>]*>(.*?)</h1>", self.html, re.S).group(1)
        self.assertNotIn("AI", h1)
        desc = re.search(r'<meta name="description" content="([^"]+)"', self.html).group(1)
        self.assertFalse(desc.lower().startswith(("ai agents", "no guarantee", "beta")))

    def test_csp_strict(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        for bad in ("unsafe-inline", "unsafe-eval"):
            self.assertNotIn(bad, csp)


if __name__ == "__main__":
    import sys
    sys.exit(unittest.main())
