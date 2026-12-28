#!/usr/bin/env python3
"""Contrast pins from the 7 Dec site sweep (dark canvas):
- /check/ result "High" band badge: var(--err) text on a dark red pill, at least 4.5:1.
- Connect-wallet modal "Open in app" button: white text on a purple that reaches 4.5:1 (and on hover).
- Cache-bust values for the changed stylesheets and the service worker cache name.
Run: python3 tools/test-sweep-contrast.py
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
CHECK = (ROOT / "assets" / "check" / "check.css").read_text(encoding="utf-8")


def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lum(h):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def ratio(a, b):
    x, y = lum(a), lum(b)
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)


def last_root_var(name):
    vals = re.findall(r"--%s:\s*(#[0-9a-fA-F]{3,6})\b" % re.escape(name), SITE)
    if not vals:
        raise AssertionError("no --%s in site.css" % name)
    return vals[-1]


def rule(css, selector):
    m = re.search(re.escape(selector) + r"\s*\{([^}]*)\}", css)
    if not m:
        raise AssertionError("missing rule " + selector)
    return dict((k.strip(), v.strip()) for k, v in (d.split(":", 1) for d in m.group(1).split(";") if ":" in d))


class SweepContrast(unittest.TestCase):
    def test_high_badge(self):
        r = rule(CHECK, ".ck-total .b.high")
        self.assertEqual(r["color"], "var(--err)")
        bg = r["background"]
        self.assertRegex(bg, r"^#[0-9a-fA-F]{6}$")
        self.assertLess(lum(bg), 0.05, "the High pill sits on the dark canvas, so its fill must be dark")
        self.assertGreaterEqual(ratio(last_root_var("err"), bg), 4.5)
        self.assertNotIn("#fde8e6", CHECK.lower())

    def test_open_in_app_button(self):
        for sel in (".swlw-act-main", ".swlw-act-main:hover"):
            bg = rule(SITE, sel)["background"]
            self.assertGreaterEqual(ratio("#ffffff", bg), 4.5, sel + " " + bg)
        self.assertEqual(rule(SITE, ".swlw-act-main")["color"], "#fff")

    def test_cache_busts(self):
        for rel in ("check/index.html", "check/method/index.html"):
            t = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('/assets/check/check.css?v=c12"', t, rel)
            self.assertIn('/assets/site.css?v=20261228stripe2"', t, rel)
        self.assertIn('const VERSION = "2026-12-16-r17";', (ROOT / "sw.js").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main(verbosity=1)
