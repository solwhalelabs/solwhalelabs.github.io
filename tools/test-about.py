#!/usr/bin/env python3
"""Checks for the /about/ redirect page. Run: python3 tools/test-about.py"""
import hashlib, base64, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "about" / "index.html"
SITEMAP = ROOT / "sitemap.xml"


class AboutRedirect(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()
        self.sitemap = SITEMAP.read_text()

    def test_redirects_to_home_about(self):
        self.assertRegex(self.html, r'<meta http-equiv="refresh" content="0;url=/#about">')
        self.assertIn('location.replace("/#about");', self.html)
        self.assertRegex(self.html, r'<a href="/#about">About SolWhale Labs</a>')

    def test_canonical_and_noindex(self):
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/">', self.html)
        self.assertIn('<meta name="robots" content="noindex">', self.html)

    def test_not_in_sitemap(self):
        self.assertNotIn("/about", self.sitemap)
        self.assertNotIn("solwhalelabs.com/about", self.sitemap)

    def test_inline_script_csp_hash(self):
        script = re.search(r"<script>(.*?)</script>", self.html, re.S).group(1)
        digest = "sha256-" + base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("script-src '%s';" % digest, csp)
        for bad in ("unsafe-inline", "unsafe-eval", "*"):
            self.assertNotIn(bad, csp)


if __name__ == "__main__":
    import sys
    sys.exit(unittest.main())
