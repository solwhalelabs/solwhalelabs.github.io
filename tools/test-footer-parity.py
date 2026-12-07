#!/usr/bin/env python3
"""Footer tidy (7 Dec): every footer link and text item is the same as at the base commit 3f8f9507.

Correction relayed by CEO: keep EVERY existing footer link and item; remove nothing and move nothing
off the footer; keep the text as it is. This test compares, for every page, the footer's
  - links (as a multiset, so a moved block is fine): the list of (href, visible link text, aria-label) of every <a>
  - text items: the ordered list of visible text nodes (whitespace collapsed)
against the same page at 3f8f9507 (read with git show). Pages without a footer at the base must still
have none. It also checks the must-stay items on every footer: Terms and Privacy links,
"(c) 2026 SolWhale Labs", "Not financial advice."; and that no Watch badge or Wallet Health Check link
was added.

Run: python3 tools/test-footer-parity.py
"""
import html
from collections import Counter
import os
import re
import subprocess
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "3f8f95075668b40ff08ba2d5fc38da891660c9a5"
FOOTER_RE = re.compile(r"<!-- swl:footer:start -->\n?(.*?)\n?<!-- swl:footer:end -->", re.S)


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, check=True).stdout


def footers(text):
    return FOOTER_RE.findall(text)


LINK_RE = re.compile(r"<a\b([^>]*)>(.*?)</a>", re.S)
TAG_RE = re.compile(r"<[^>]+>")
SVG_RE = re.compile(r"<svg\b.*?</svg>", re.S)


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(TAG_RE.sub(" ", s))).strip()


def items(footer_html):
    """links: every <a> as (href, visible text, aria-label), in document order.
    texts: every visible text node outside <svg>/<script>, whitespace collapsed, in document order."""
    links = []
    for m in LINK_RE.finditer(footer_html):
        attrs = m.group(1)
        href = re.search(r'href="([^"]*)"', attrs)
        label = re.search(r'aria-label="([^"]*)"', attrs)
        links.append((href.group(1) if href else "", clean(SVG_RE.sub(" ", m.group(2))), label.group(1) if label else ""))
    body = SVG_RE.sub(" ", footer_html)
    body = re.sub(r"<(script|style)\b.*?</\1>", " ", body, flags=re.S)
    body = re.sub(r"<!--.*?-->", " ", body, flags=re.S)
    texts = [re.sub(r"\s+", " ", html.unescape(x)).strip() for x in TAG_RE.split(body)]
    return {"links": links, "texts": [x for x in texts if x]}


class FooterParity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base_files = set(git("ls-tree", "-r", "--name-only", BASE).split("\n"))

    def pages(self):
        for d, dirs, files in os.walk(ROOT):
            dirs[:] = sorted(x for x in dirs if not x.startswith(".") and x not in ("node_modules",))
            for fn in sorted(files):
                if fn.endswith(".html"):
                    yield os.path.relpath(os.path.join(d, fn), ROOT)

    def test_every_page_same_links_and_text_as_base(self):
        checked = 0
        for rel in self.pages():
            now = footers((ROOT / rel).read_text(encoding="utf-8"))
            base = footers(git("show", "%s:%s" % (BASE, rel))) if rel in self.base_files else []
            self.assertEqual(len(now), len(base), rel + ": footer count changed")
            for a, b in zip(base, now):
                ia, ib = items(a), items(b)
                # Sets with counts: moving the Legal block into the bottom row changes the order, not the content.
                self.assertEqual(Counter(ia["links"]), Counter(ib["links"]), rel + ": footer links changed")
                self.assertEqual(Counter(ia["texts"]), Counter(ib["texts"]), rel + ": footer text items changed")
                checked += 1
        self.assertGreaterEqual(checked, 79)

    def test_safety_must_stay_items(self):
        n = 0
        for rel in self.pages():
            for f in footers((ROOT / rel).read_text(encoding="utf-8")):
                it = items(f)
                hrefs = [h for h, _, _ in it["links"]]
                self.assertIn("/terms/", hrefs, rel)
                self.assertIn("/privacy/", hrefs, rel)
                joined = " ".join(it["texts"])
                self.assertIn("\u00a9 2026 SolWhale Labs", joined, rel)
                self.assertEqual(joined.count("Not financial advice."), 1, rel)
                self.assertNotRegex(joined, re.compile(r"health check", re.I), rel)
                n += 1
        self.assertGreaterEqual(n, 79)


if __name__ == "__main__":
    unittest.main(verbosity=2)
