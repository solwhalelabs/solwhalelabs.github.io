#!/usr/bin/env python3
"""Shared navigation and footer links. Run: python3 tools/test-nav.py"""
import re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADER = (ROOT / "_partials" / "header.html").read_text(encoding="utf-8")
FOOTER = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")

class Navigation(unittest.TestCase):
    def test_header(self):
        links = re.findall(r'<a class="swu-pill" href="([^"]+)"(?: aria-current="page")?>([^<]+)</a>', HEADER)
        self.assertEqual(links, [("/reports/", "Reports"), ("/personal/", "Personal"), ("/business/", "Business"), ("/contact/", "Contact")])

    def test_every_page_carries_shared_header(self):
        checked = 0
        for p in sorted(ROOT.rglob("*.html")):
            rel = p.relative_to(ROOT).as_posix()
            if rel.startswith(("_partials/", ".git/")):
                continue
            html = p.read_text(encoding="utf-8")
            if 'name="swl-page" content="redirect"' in html:
                continue
            checked += 1
            links = re.findall(r'<a class="swu-pill" href="([^"]+)"(?: aria-current="page")?>([^<]+)</a>', html)
            self.assertEqual(links, [("/reports/", "Reports"), ("/personal/", "Personal"), ("/business/", "Business"), ("/contact/", "Contact")], rel)
        self.assertGreaterEqual(checked, 40)

    def test_footer(self):
        for href in ("/reports/", "/personal/", "/business/", "/tools/", "/about/", "/contact/", "/account/", "/privacy/", "/terms/", "/refunds/"):
            self.assertIn('href="%s"' % href, FOOTER)
        self.assertIn("&copy; 2026 SolWhale Labs.", FOOTER)

    def test_home(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        for href in ("/website-scanner/", "/tools/", "/app/", "/device-check/", "/reports/"):
            self.assertIn('href="%s"' % href, html)

if __name__ == "__main__":
    unittest.main(verbosity=1)
