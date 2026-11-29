#!/usr/bin/env python3
"""Checks for the /how-we-built-it/ page. Run: python3 tools/test-how-we-built-it.py"""
import re, unittest
from pathlib import Path
from html import unescape

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "how-we-built-it" / "index.html"
SITEMAP = ROOT / "sitemap.xml"
ABOUT = ROOT / "about" / "index.html"


def visible_text(src):
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)
    s = re.sub(r"(?s)<!--.*?-->", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return unescape(re.sub(r"\s+", " ", s))


class HowWeBuiltItPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()
        self.visible = visible_text(self.html)

    def test_one_h1_canonical_in_sitemap(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/how-we-built-it/">', self.html)
        self.assertNotIn('name="robots" content="noindex"', self.html)
        self.assertIn("https://solwhalelabs.com/how-we-built-it/", SITEMAP.read_text())

    def test_about_links_here(self):
        self.assertIn('href="/how-we-built-it/"', ABOUT.read_text())

    def test_our_systems_seven_public_names(self):
        self.assertIn('id="our-systems"', self.html)
        names = [
            "Engineering",
            "Review",
            "Marketing",
            "Treasury",
            "Grants",
            "Contests",
            "Security research",
        ]
        for name in names:
            self.assertIn("<h3>%s</h3>" % name, self.html)
        self.assertEqual(len(re.findall(r"<article class=\"card\"", self.html)), 7)

    def test_no_agent_names_or_bots_in_copy(self):
        # Public copy must not use role aliases or 'bots'.
        for word in ("Builder", "Safety", "bots", "bot", "AI bots", "team of AI bots"):
            self.assertNotRegex(self.visible, r"\b%s\b" % re.escape(word), msg="found %r in visible copy" % word)

    def test_ai_not_in_h1_or_description_lead(self):
        h1 = re.search(r"<h1[^>]*>(.*?)</h1>", self.html, re.S).group(1)
        self.assertNotIn("AI", h1)
        desc = re.search(r'<meta name="description" content="([^"]+)"', self.html).group(1)
        self.assertFalse(desc.lower().startswith(("ai agents", "no guarantee", "beta")))
        hero = re.search(r'<section class="page-hero">(.*?)</section>', self.html, re.S).group(1)
        self.assertNotIn("AI review system", hero)
        self.assertEqual(self.html.count("AI agents"), 0)
        # audit-10 P1-4: the AI review line lives on the Contract Check form and in Terms only.
        self.assertEqual(self.html.count("AI review system"), 0)
        self.assertIn('class="fine">Questions about this page:', self.html)

    def test_fix_copy_rules(self):
        self.assertIn("11 directory listings submitted", self.html)
        self.assertNotIn("12 directory listings", self.html)
        self.assertNotIn("Wallet Health Check", self.html)
        main = self.html.split("<main", 1)[1].split("</main>", 1)[0]
        self.assertNotIn("Dust Sweeper", main)  # the shared menu and footer link to the live Dust Sweeper
        self.assertIn('href="/roadmap/"', self.html)
        self.assertNotIn("team ledger", self.html)
        self.assertNotIn("payout addresses", self.html)
        self.assertNotIn("checks wallet activity", self.html)
        self.assertIn("Checks pages and copy before release", self.html)
        self.assertIn("shipping the Learning Hub on this site", self.html)
        now = re.search(r"<li>Now: (.*?)</li>", self.html).group(1)
        self.assertNotIn("Learning Hub", now)

    def test_csp_strict(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        for bad in ("unsafe-inline", "unsafe-eval"):
            self.assertNotIn(bad, csp)


if __name__ == "__main__":
    import sys
    sys.exit(unittest.main())
