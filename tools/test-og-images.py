#!/usr/bin/env python3
"""Every page points at a current 1200x630 link-preview PNG.
Run: python3 tools/test-og-images.py
"""
import os, re, struct, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CARDS = {
    "assets/og-solwhale-2026.png": "SolWhale Labs — External Attack Surface Intelligence",
    "assets/og-reports-2026.png": "Live Cyberattack Investigations & SolWhale Score",
}

class OgImages(unittest.TestCase):
    def test_pages_use_current_images(self):
        checked = 0
        for d, dirs, files in os.walk(ROOT):
            dirs[:] = [x for x in dirs if not x.startswith(".") and x not in ("_partials", "node_modules")]
            for fn in files:
                if not fn.endswith(".html"):
                    continue
                p = Path(d) / fn
                rel = p.relative_to(ROOT).as_posix()
                html = p.read_text(encoding="utf-8")
                og = re.findall(r'<meta property="og:image" content="([^"]+)">', html)
                tw = re.findall(r'<meta name="twitter:image" content="([^"]+)">', html)
                if not og and not tw:
                    continue
                with self.subTest(rel=rel):
                    self.assertEqual(len(og), 1)
                    self.assertEqual(og, tw)
                    self.assertIn(og[0].replace("https://solwhalelabs.com/", ""), CARDS)
                    self.assertIn('<meta property="og:image:width" content="1200">', html)
                    self.assertIn('<meta property="og:image:height" content="630">', html)
                    self.assertIn('<meta name="twitter:card" content="summary_large_image">', html)
                checked += 1
        self.assertGreaterEqual(checked, 40)

    def test_images_are_1200x630_with_lab_metadata(self):
        for name in CARDS:
            data = (ROOT / name).read_bytes()
            self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
            self.assertEqual(struct.unpack(">II", data[16:24]), (1200, 630))
            self.assertLess(len(data), 300_000)
            self.assertIn(b"Author\x00SolWhale Labs", data)
            self.assertIn(b"Creator\x00SolWhale Labs", data)
        self.assertFalse((ROOT / "assets" / "og").exists())

if __name__ == "__main__":
    unittest.main()
