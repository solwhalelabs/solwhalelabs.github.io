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

    def test_organised_by_what_we_ship(self):
        # CEO r3 + content audit P0-1: one card per product, each with its own numbers and roadmap lines.
        self.assertIn('id="what-we-ship"', self.html)
        names = ["Dust Sweeper", "Token Check", "SolWhale reports", "Contract Check", "SolWhale Terminal", "Crypto post checker",   # r6 (CEO 03:00): one card per product
                 "Learning Hub", "Grants and ecosystem work", "Contests and hackathons", "Security research"]
        cards = re.findall(r'<article class="card" id="[^"]+">(.*?)</article>', self.html, re.S)
        self.assertEqual([re.search(r"<h3>(.*?)</h3>", c).group(1) for c in cards], names)
        nums, roads = [], []
        for c in cards:
            self.assertIn("<h4>In numbers</h4>", c)
            self.assertIn("<h4>Roadmap</h4>", c)
            n = c.split("<h4>In numbers</h4>")[1].split("<h4>Roadmap</h4>")[0]
            r = c.split("<h4>Roadmap</h4>")[1]
            nums += re.findall(r"<li>(.*?)</li>", n)
            roads += re.findall(r"<li>(.*?)</li>", r)
            self.assertTrue(re.search(r"<li>(Now|Next|Later): ", r), c[:60])
        self.assertEqual(len(nums), len(set(nums)), "a number line is repeated")
        self.assertEqual(len(roads), len(set(roads)), "a roadmap line is repeated")
        v = self.visible
        for line in ("28 lessons, each with a quick check", "5 in-depth guides", "7 grant applications submitted", "5 entries submitted",
                     "6 protocol reviews"):
            self.assertEqual(v.count(line), 1, line)
        for gone in ("does not own", "6 Learning Hub guides", "3 quizzes", "10 GitHub repositories", "more guides",
                     "Each card is a function", "Next: SolWhale Terminal"):
            self.assertNotIn(gone, v, gone)
        self.assertIn('href="/work/"', self.html)
        self.assertIn('href="/how-we-built-it/"', (ROOT / "work" / "index.html").read_text())
        # no duplicate content with /work/: the repo totals live there only
        self.assertNotIn("173 commits", v)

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

    def test_csp_strict(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        for bad in ("unsafe-inline", "unsafe-eval"):
            self.assertNotIn(bad, csp)


if __name__ == "__main__":
    import sys
    sys.exit(unittest.main())
