#!/usr/bin/env python3
"""Social metadata, privacy disclosures, unlisted pages and heading order.
Run: python3 tools/test-audit10.py   (standard library only)"""
import os, re, struct, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REDDIT = "https://www.reddit.com/user/SolWhaleLabs/"
SKIP = ("_partials/",)


def pages():
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if not x.startswith(".") and x not in ("node_modules",)]
        for f in files:
            if f.endswith(".html"):
                p = Path(d) / f; rel = p.relative_to(ROOT).as_posix()
                t = p.read_text(encoding="utf-8")
                if any(rel.startswith(s) for s in SKIP) or 'content="redirect"' in t or 'name="twitter:card"' not in t:
                    continue
                yield rel, t


class Audit10(unittest.TestCase):
    def test_social_meta_on_every_page(self):
        n = 0
        for rel, t in pages():
            n += 1
            self.assertIn('<meta name="twitter:site" content="@solwhalelabs">', t, rel)
            self.assertIn('<meta name="twitter:creator" content="@solwhalelabs">', t, rel)
            self.assertRegex(t, r'<meta property="og:image:alt" content="[^"]{20,}">', rel)
            self.assertRegex(t, r'<meta name="twitter:image:alt" content="[^"]{20,}">', rel)
            img = re.search(r'<meta property="og:image" content="https://solwhalelabs.com/([^"]+)">', t).group(1)
            self.assertEqual(img, re.search(r'<meta name="twitter:image" content="https://solwhalelabs.com/([^"]+)">', t).group(1), rel)
            self.assertTrue((ROOT / img).is_file(), (rel, img))
            for same in re.findall(r'"sameAs":\[([^\]]*)\]', t):
                self.assertNotIn(REDDIT, same, rel)
                self.assertIn("https://github.com/solwhalelabs", same, rel)
                self.assertIn("https://x.com/solwhalelabs", same, rel)
                self.assertIn("https://t.me/solwhalelabs_news", same, rel)
                self.assertNotIn("instagram", same.lower(), rel)
            self.assertNotIn(REDDIT, t, rel)
        self.assertGreater(n, 50)

    def test_og_images_1200x630_with_text(self):
        expect = {"index.html": "assets/og-solwhale-2026.png", "tools/index.html": "assets/og-solwhale-2026.png",
                  "reports/index.html": "assets/og-reports-2026.png"}
        for rel, img in expect.items():
            self.assertIn('content="https://solwhalelabs.com/%s"' % img, (ROOT / rel).read_text(), rel)
        for img in set(expect.values()):
            b = (ROOT / img).read_bytes()
            self.assertEqual(struct.unpack(">II", b[16:24]), (1200, 630), img)
            self.assertLess(len(b), 120_000, img)


    def test_footer_follow_and_contact(self):
        f = (ROOT / "_partials" / "footer.html").read_text()
        for h in ("/about/", "/contact/", "/privacy/", "/terms/"):
            self.assertIn('href="%s"' % h, f)
        self.assertIn("&copy; 2026 SolWhale Labs.", f)
        self.assertNotIn(REDDIT, f)
        c = (ROOT / "contact" / "index.html").read_text()
        self.assertIn("hello@solwhalelabs.com", c)
        self.assertNotIn(REDDIT, c)
        self.assertNotIn(">Reddit<", c)


    def test_header_has_no_devnet_demo(self):
        self.assertNotIn("devnet demo", (ROOT / "_partials" / "header.html").read_text())

    def test_third_party_rpc_disclosed(self):
        priv = (ROOT / "privacy" / "index.html").read_text()
        sec = priv[priv.index('id="lookups"'):priv.index('<h2 id="accounts">')]
        self.assertIn("Wallet Drainer Check", sec)
        self.assertIn("solwhale-site-scanner.solwhalelabs.workers.dev", sec)


    def test_lookups_anchor_is_the_paragraph(self):
        priv = (ROOT / "privacy" / "index.html").read_text()
        self.assertEqual(priv.count('id="lookups"'), 1)
        for rel, t in pages():
            for m in re.findall(r'href="([^"]*#lookups)"', t):
                self.assertEqual(m, "/privacy/#lookups", rel)



    def test_noindex_on_unlisted_pages(self):
        sm = (ROOT / "sitemap.xml").read_text()
        locs = set(re.findall(r'<loc>https://solwhalelabs.com(/[^<]*)</loc>', sm))
        for rel, t in pages():
            url = "/" + (rel[: -len("index.html")] if rel.endswith("index.html") else rel)
            if url not in locs:
                self.assertRegex(t, r'<meta name="robots" content="noindex[^"]*">', rel)


    def test_one_disclaimer_on_the_form_and_one_in_terms(self):
        self.assertEqual([rel for rel, t in pages() if "AI review system" in t], [])


    def test_not_found_page(self):
        nf = (ROOT / "404.html").read_text()
        self.assertIn('<a class="btn btn-primary" href="/reports/">Read investigations</a>', nf)
        self.assertNotIn('rel="canonical"', nf)
        self.assertIn('content="noindex', nf)


    def test_heading_order(self):
        for rel in ("contact/index.html", "business/index.html", "tools/index.html"):
            main = re.search(r"<main\b[^>]*>(.*?)</main>", (ROOT / rel).read_text(), re.S).group(1)
            levels = [int(x) for x in re.findall(r"<h([1-6])\b", main)]
            for a, b in zip(levels, levels[1:]):
                self.assertLessEqual(b - a, 1, rel)


    def test_titles_and_descriptions(self):
        for rel, t in pages():
            title = re.search(r"<title>(.*?)</title>", t, re.S).group(1)
            desc = re.search(r'<meta name="description" content="([^"]*)"', t).group(1)
            self.assertLessEqual(len(title.replace("&#x27;", "'").replace("&amp;", "&")), 62, rel)
            self.assertLessEqual(len(desc.replace("&#x27;", "'").replace("&amp;", "&")), 160, rel)



if __name__ == "__main__":
    unittest.main(verbosity=2)
