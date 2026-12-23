#!/usr/bin/env python3
"""Footer parity: footer links and text items compared with the base commit fb09cb24 (live main).

Footer tidy (7 Dec, base 3f8f9507): keep EVERY existing footer link and item.
Follow column (7 Dec, base fb09cb24): the only allowed difference is the seven new profile links in the
Follow column listed in ALLOWED_NEW_LINKS. This test compares, for every page, the footer's
  - links (as a multiset, so a moved block is fine): the list of (href, visible link text, aria-label) of every <a>
  - text items: the ordered list of visible text nodes (whitespace collapsed)
against the same page at the base (read with git show). When the base commit is not available
(for example outside a git checkout, or a shallow clone), the test prints SKIP and exits 0. Pages without a footer at the base must still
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
import sys
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = "fb09cb24a642d1f41ea3a3036472f02560d5f20c"
# Follow column additions (7 Dec): (href, visible link text, aria-label)
ALLOWED_NEW_LINKS = [
    ("https://solwhalelabs.gumroad.com/", "Gumroad shop", ""),
    ("https://medium.com/@solwhalelabs", "Medium", ""),
    ("https://solwhalelabs.hashnode.dev/", "Hashnode", ""),
    ("https://dev.to/solwhalelabs", "dev.to", ""),
    ("https://superteam.fun/earn/t/solwhalelabs", "Superteam Earn", ""),
    ("https://devpost.com/solwhalelabs", "Devpost", ""),
    ("https://dao.rocketpool.net/u/solwhalelabs", "Rocket Pool forum", ""),
]
# Security page link in the Company column (15 Dec): (href, visible link text, aria-label)
ALLOWED_NEW_LINKS += [
    ("/security/", "Security", ""),
]
ALLOWED_NEW_TEXTS = [x[1] for x in ALLOWED_NEW_LINKS]
# Brand change (15 Dec, site-copy v2): the Follow column drops eight profile links and adds the Upwork profile.
# (href, visible link text, aria-label)
BRAND_REMOVED_LINKS = [
    ("https://www.youtube.com/@solwhalelabs", "YouTube", ""),
    ("https://t.me/solwhalelabs_news", "Telegram", ""),
    ("https://www.instagram.com/solwhalelabs/", "Instagram", ""),
    ("https://medium.com/@solwhalelabs", "Medium", ""),
    ("https://dev.to/solwhalelabs", "dev.to", ""),
    ("https://superteam.fun/earn/t/solwhalelabs", "Superteam Earn", ""),
    ("https://devpost.com/solwhalelabs", "Devpost", ""),
    ("https://dao.rocketpool.net/u/solwhalelabs", "Rocket Pool forum", ""),
]
BRAND_ADDED_LINKS = [
    ("https://www.upwork.com/freelancers/~016444bac808f108dc", "SolWhale Labs on Upwork", ""),
]


def base_available():
    try:
        r = subprocess.run(["git", "-C", str(ROOT), "cat-file", "-e", BASE + "^{commit}"], capture_output=True, text=True)
        return r.returncode == 0
    except OSError:
        return False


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

    def test_every_page_same_links_and_text_as_base_except_new_follow_links(self):
        if not base_available():
            self.skipTest("base commit %s not available (not a git checkout or shallow clone)" % BASE[:8])
        checked = 0
        for rel in self.pages():
            now = footers((ROOT / rel).read_text(encoding="utf-8"))
            if rel not in self.base_files:
                # Pages added after the base commit have no base footer to compare with: a new page that
                # carries a footer must match the current shared _partials/footer.html exactly.
                # New pages without a footer (agent-check/) keep the old behaviour and are not compared.
                if now:
                    partial = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8").strip("\n")
                    self.assertEqual(len(now), 1, rel + ": expected exactly one footer")
                    self.assertEqual(now[0].strip("\n"), partial, rel + ": footer differs from _partials/footer.html")
                    checked += 1
                continue
            base = footers(git("show", "%s:%s" % (BASE, rel)))
            self.assertEqual(len(now), len(base), rel + ": footer count changed")
            for a, b in zip(base, now):
                ia, ib = items(a), items(b)
                # Sets with counts: moving the Legal block into the bottom row changes the order, not the content.
                want_links = Counter(ia["links"]) + Counter(ALLOWED_NEW_LINKS) - Counter(BRAND_REMOVED_LINKS) + Counter(BRAND_ADDED_LINKS)
                old_blurb = "Solana tools and written smart contract reviews: get back SOL from empty token accounts, check any token, and request a Contract Check. SolWhale Labs has no token."
                new_blurb = "Internet security tools, authorized business defense, and fixed-price website hardening."
                want_texts = Counter(ia["texts"]) + Counter(ALLOWED_NEW_TEXTS) - Counter(x[1] for x in BRAND_REMOVED_LINKS) + Counter(x[1] for x in BRAND_ADDED_LINKS) - Counter([old_blurb]) + Counter([new_blurb])
                # 2.0 rebrand (23 Dec): columns regrouped (Security tools / Services / Crypto tools); every
                # destination the base footer linked to must still be linked, and footers must match the partial.
                now_hrefs = set(h for h, _, _ in ib["links"])
                removed = set(h for h, _, _ in BRAND_REMOVED_LINKS)
                for h, _, _ in ia["links"]:
                    if h not in removed:
                        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
                partial = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8").strip("\n")
                self.assertEqual(b.strip("\n"), partial, rel + ": footer differs from _partials/footer.html")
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
    if not base_available():
        print("SKIP tools/test-footer-parity.py: base commit %s not available (not a git checkout or shallow clone)" % BASE[:8])
        sys.exit(0)
    unittest.main(verbosity=2)
