#!/usr/bin/env python3
"""Each listed page points at a 1200x630 link-preview PNG under assets/og/.

health-check.png is built and checked, but /health-check/ is a redirect stub
and is not wired.
Run: python3 tools/test-og-images.py
"""
import struct
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ABS = "https://solwhalelabs.com/assets/og/%s.png"

# page path (site-relative), slug, Marketing-approved line (exact)
PAGES = [
    ("/", "home", "website security scanner and authorised business defence."),
    ("/check/", "check", "Paste an address. See who still holds the strings."),
    ("/gas/", "gas", "What will it cost? Find out before you hit send."),
    ("/dust-sweeper/", "dust-sweeper", "Sweep the crumbs out of your wallet."),
    ("/post-checker/", "post-checker", "Too good to be true? Check the post first."),
    ("/evm-token-check/", "evm-token-check", "Who can still change this token?"),
    ("/contract-check/", "contract-check", "What's really in this contract?"),
    ("/solana-whale-tracker/", "solana-whale-tracker", "See where the big fish swim."),
    ("/terminal/", "terminal", "Look up a Solana token or wallet."),
    ("/tools/", "tools", "Small tools for big on-chain questions."),
]

# Built, kept in assets/og/, not wired on the /health-check/ redirect stub.
UNWIRED = ("health-check",)

# Also keep sibling pages in step with the image they share.
SIBLINGS = [
    ("/check/method/", "check", "Paste an address. See who still holds the strings."),
    ("/evm-token-check/app/", "evm-token-check", "Who can still change this token?"),
]


def png_size(path: Path):
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        return None, None, data
    w, h = struct.unpack(">II", data[16:24])
    return w, h, data


def text_chunks(data: bytes):
    out = []
    i = 8
    while i < len(data):
        ln = struct.unpack(">I", data[i : i + 4])[0]
        typ = data[i + 4 : i + 8]
        chunk = data[i + 8 : i + 8 + ln]
        if typ == b"tEXt":
            k, _, v = chunk.partition(b"\x00")
            out.append((k.decode("latin-1"), v.decode("latin-1")))
        i += 12 + ln
        if typ == b"IEND":
            break
    return out


def page_html(url_path: str) -> tuple[str, str]:
    rel = "index.html" if url_path == "/" else url_path.strip("/") + "/index.html"
    return rel, (ROOT / rel).read_text(encoding="utf-8")


class OgImages(unittest.TestCase):
    def assert_wired(self, url_path, slug, line):
        rel, html = page_html(url_path)
        img = ABS % slug
        alt = "SolWhale Labs: " + line
        if slug == "home":
            alt = "SolWhale Labs — Live Cyberattack Investigations &amp; Threat Intelligence"
        self.assertIn('<meta property="og:image" content="%s">' % img, html, rel)
        self.assertIn('<meta property="og:image:width" content="1200">', html, rel)
        self.assertIn('<meta property="og:image:height" content="630">', html, rel)
        self.assertIn('<meta property="og:image:alt" content="%s">' % alt, html, rel)
        self.assertIn('<meta name="twitter:card" content="summary_large_image">', html, rel)
        self.assertIn('<meta name="twitter:image" content="%s">' % img, html, rel)
        self.assertIn('<meta name="twitter:image:alt" content="%s">' % alt, html, rel)
        # One of each image URL tag (not leftover prior images).
        self.assertEqual(html.count('property="og:image" content='), 1, rel)
        self.assertEqual(html.count('name="twitter:image" content='), 1, rel)

    def assert_png(self, slug):
        path = ROOT / "assets" / "og" / ("%s.png" % slug)
        self.assertTrue(path.is_file(), path)
        w, h, data = png_size(path)
        self.assertEqual((w, h), (1200, 630), slug)
        self.assertLess(len(data), 300_000, slug)
        texts = dict(text_chunks(data))
        self.assertEqual(texts.get("Author"), "SolWhale Labs", slug)
        self.assertEqual(texts.get("Creator"), "SolWhale Labs", slug)
        self.assertEqual(set(texts), {"Author", "Creator"}, slug)

    def test_listed_pages_point_at_their_image(self):
        for url_path, slug, line in PAGES:
            with self.subTest(url_path):
                self.assert_wired(url_path, slug, line)

    def test_sibling_pages_share_the_same_image(self):
        for url_path, slug, line in SIBLINGS:
            with self.subTest(url_path):
                self.assert_wired(url_path, slug, line)

    def test_images_are_1200x630_with_lab_metadata(self):
        slugs = [s for _, s, _ in PAGES] + list(UNWIRED)
        for slug in slugs:
            with self.subTest(slug):
                self.assert_png(slug)

    def test_health_check_stub_is_not_wired(self):
        html = (ROOT / "health-check" / "index.html").read_text(encoding="utf-8")
        self.assertIn('content="redirect"', html)
        self.assertNotIn("og:image", html)
        self.assertNotIn("twitter:image", html)
        self.assertNotIn("twitter:card", html)
        self.assertNotIn("health-check.png", html)
        self.assert_png("health-check")

    def test_home_no_longer_uses_the_check_image(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("assets/og/check.png", html)
        self.assertIn("assets/og/home.png", html)


if __name__ == "__main__":
    unittest.main()
