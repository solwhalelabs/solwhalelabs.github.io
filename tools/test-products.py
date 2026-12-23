#!/usr/bin/env python3
"""Checks for the Gumroad store packs page. Run: python3 tools/test-products.py"""
import html
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "products" / "index.html"
SITEMAP = ROOT / "sitemap.xml"
HEADER = ROOT / "_partials" / "header.html"
FOOTER = ROOT / "_partials" / "footer.html"

PACKS = [
    ("Solana Pay Integration Kit (second edition)", "$24", "https://solwhalelabs.gumroad.com/l/asmjjs"),
    ("Solana Pay Verify", "$15", "https://solwhalelabs.gumroad.com/l/fcllb"),
    ("Token & Program Starter Pack", "$24", "https://solwhalelabs.gumroad.com/l/iztdme"),
    ("Smart Contract Review Kit", "$24", "https://solwhalelabs.gumroad.com/l/kfvnz"),
    ("Builder Ops Workspace", "$24", "https://solwhalelabs.gumroad.com/l/qrvihf"),
    ("Hackathon & Grant Submission Kit", "$15", "https://solwhalelabs.gumroad.com/l/abcwpy"),
    ("SolWhale Watch", "$12", "https://solwhalelabs.gumroad.com/l/rmmyam"),
    ("EVM Token Check", "$9", "https://solwhalelabs.gumroad.com/l/bfddg"),
]


class ProductsPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text(encoding="utf-8")

    def test_one_h1_canonical_nfa(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn("<h1>Developer kits and local tool packs</h1>", self.html)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/products/">', self.html)
        self.assertEqual(len(re.findall(r"not financial advice", self.html, re.I)), 1)
        self.assertIn("Not financial advice.", self.html[self.html.find('<footer class="site-footer"'):])

    def test_intro_and_store_root(self):
        self.assertIn(
            "Developer kits and local tool packs from SolWhale Labs, sold on our Gumroad store. Each pack is a zip of the files listed on its product page.",
            self.html,
        )
        self.assertIn('href="https://solwhalelabs.gumroad.com/"', self.html)
        self.assertIn('rel="noopener noreferrer"', self.html)

    def test_eight_packs_in_group_order(self):
        raw = self.html[self.html.index("<main"):self.html.index("</main>")]
        body = html.unescape(raw)
        positions = []
        for name, price, url in PACKS:
            self.assertIn(name, body)
            self.assertIn(f'href="{url}"', body)
            positions.append(body.index(name))
        self.assertEqual(positions, sorted(positions))
        # Prices appear next to the names (visible copy from the promo plan).
        for name, price, url in PACKS:
            chunk_start = body.index(f"<h3>{name}</h3>")
            self.assertIn(price, body[chunk_start:chunk_start + 400], name)

    def test_external_links_noopener(self):
        for href in re.findall(r'<a[^>]+href="(https?://[^"]+)"[^>]*>', self.html):
            # footer social links and pack links
            tag = re.search(r'<a[^>]+href="%s"[^>]*>' % re.escape(href), self.html).group(0)
            self.assertIn('rel="noopener', tag, href)

    def test_json_ld_itemlist(self):
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html)
        self.assertIsNotNone(m)
        data = json.loads(m.group(1))
        blob = json.dumps(data)
        self.assertNotIn("aggregateRating", blob)
        self.assertNotIn("reviewRating", blob)
        types = {n.get("@type") for n in data["@graph"]}
        self.assertIn("Organization", types)
        self.assertIn("ItemList", types)
        items = [n for n in data["@graph"] if n.get("@type") == "ItemList"][0]["itemListElement"]
        self.assertEqual([i["name"] for i in items], [p[0] for p in PACKS])
        self.assertEqual([i["url"] for i in items], [p[2] for p in PACKS])
        self.assertFalse(any("price" in json.dumps(i).lower() for i in items))

    def test_nav_footer_sitemap_and_services_pointer(self):
        self.assertIn('<a class="nav-link" href="/tools/">Tools</a>', HEADER.read_text(encoding="utf-8"))
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        self.assertIn("https://solwhalelabs.com/products/", SITEMAP.read_text(encoding="utf-8"))
        services = (ROOT / "services" / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="/products/"', services)
        self.assertIn('href="/services/"', self.html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
