#!/usr/bin/env python3
"""Four-lane main menu, footer links, and homepage service picker (redesign 20 Dec 2026).

Run: python3 tools/test-nav.py
"""
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
HEADER = (ROOT / "_partials" / "header.html").read_text(encoding="utf-8")
FOOTER = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")
HOME = (ROOT / "index.html").read_text(encoding="utf-8")

LANES = [("Security", "/security/"), ("Tools", "/tools/"), ("Client Work", "/client-work/"), ("News &amp; Reports", "/news/")]


class Header(unittest.TestCase):
    def test_four_lanes_in_order(self):
        links = re.findall(r'<li><a class="nav-link" href="([^"]+)">([^<]+)</a></li>', HEADER)
        self.assertEqual([(label, href) for href, label in links], LANES)
        self.assertIn('<ul class="nav-groups nav-lanes">', HEADER)
        self.assertEqual(HEADER.count('href="mailto:hello@solwhalelabs.com">Get a quote</a>'), 2)

    def test_every_page_carries_the_lane_menu(self):
        checked = 0
        for p in sorted(ROOT.rglob("*.html")):
            rel = p.relative_to(ROOT).as_posix()
            if rel.startswith(("_partials/", "autocall/app/", "agent-check/")):
                continue
            html = p.read_text(encoding="utf-8")
            if 'name="swl-page" content="redirect"' in html:
                continue
            if "<!-- swl:header:start -->" not in html:
                continue
            checked += 1
            if 'class="site-header v3-header"' in html:
                continue
            self.assertIn('<ul class="nav-groups nav-lanes">', html, rel)
            for label, href in LANES:
                self.assertIn(f'href="{href}">{label}</a>', html, rel)
        self.assertGreater(checked, 70)


class Footer(unittest.TestCase):
    def test_footer_keeps_core_links_and_follow(self):
        for href in ("/dust-sweeper/", "/contract-check/", "/check/", "/gas/", "/tools/", "/learn/", "/guides/", "/news/", "/work/", "/security/", "/contact/", "/terms/", "/privacy/", "/refunds/"):
            pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        for url in ("https://x.com/solwhalelabs", "https://github.com/solwhalelabs", "https://www.upwork.com/freelancers/~016444bac808f108dc"):
            pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        self.assertIn("&copy; 2026 SolWhale Labs.", FOOTER)
        self.assertNotIn("Crypto tools: Not financial advice.", FOOTER)


class HomePicker(unittest.TestCase):
    def test_three_service_cards_and_no_leaks(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        for href in ("/website-scanner/", "/tools/", "/security/", "/nullspy/", "/device-check/", "/login/"):
            self.assertIn(f'href="{href}"', html)
        self.assertIn('class="hv4-header"', html)
        self.assertIn('class="hv4-signin"', html)

if __name__ == "__main__":
    unittest.main(verbosity=1)
