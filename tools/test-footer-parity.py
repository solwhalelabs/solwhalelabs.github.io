#!/usr/bin/env python3
"""Every page footer matches the shared footer partial. Run: python3 tools/test-footer-parity.py"""
import os, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOOTER_RE = re.compile(r"<!-- swl:footer:start -->\n?(.*?)\n?<!-- swl:footer:end -->", re.S)

class FooterParity(unittest.TestCase):
    def test_every_page_uses_shared_footer(self):
        partial = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8").strip("\n")
        checked = 0
        for d, dirs, files in os.walk(ROOT):
            dirs[:] = sorted(x for x in dirs if not x.startswith(".") and x not in ("node_modules", "_partials"))
            for fn in sorted(files):
                if not fn.endswith(".html"):
                    continue
                p = Path(d) / fn
                rel = p.relative_to(ROOT).as_posix()
                t = p.read_text(encoding="utf-8")
                if 'name="swl-page" content="redirect"' in t:
                    continue
                now = FOOTER_RE.findall(t)
                self.assertEqual(len(now), 1, rel + ": expected one footer")
                self.assertEqual(now[0].strip("\n"), partial, rel + ": footer differs from shared footer")
                for href in ("/terms/", "/privacy/"):
                    self.assertIn('href="%s"' % href, now[0], rel)
                self.assertIn("&copy; 2026 SolWhale Labs.", now[0], rel)
                checked += 1
        self.assertGreaterEqual(checked, 40)

if __name__ == "__main__":
    unittest.main(verbosity=2)
