#!/usr/bin/env python3
"""Heading accent (.grad) on /check/, home, /check/method/ and /gas/:
the live canvas is black, so every --hero-text-grad and --hero-grad-fallback
assignment (including the first :root) must meet a 3:1 contrast ratio vs #000.
Run: python3 tools/test-hero-grad.py
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSS = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
MIN_RATIO = 3.0
PAGES = [
    ("index.html", "rf-hero"),
    ("check/index.html", "rf-hero"),
    ("check/method/index.html", "rf-hero"),
    ("gas/index.html", "rf-hero"),
]


def srgb_lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def parse_hex(value):
    h = value.strip().lower()
    if h.startswith("#"):
        h = h[1:]
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    if len(h) != 6 or any(ch not in "0123456789abcdef" for ch in h):
        raise ValueError("not a hex colour: " + value)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def relative_luminance(hex_color):
    r, g, b = parse_hex(hex_color)
    return 0.2126 * srgb_lin(r) + 0.7152 * srgb_lin(g) + 0.0722 * srgb_lin(b)


def contrast_ratio(fg, bg):
    l1, l2 = relative_luminance(fg), relative_luminance(bg)
    hi, lo = (l1, l2) if l1 > l2 else (l2, l1)
    return (hi + 0.05) / (lo + 0.05)


def strip_comments(css):
    return re.sub(r"/\*.*?\*/", " ", css, flags=re.S)


def root_blocks(css):
    src = strip_comments(css)
    blocks = []
    i = 0
    while True:
        m = re.search(r":root\s*\{", src[i:])
        if not m:
            break
        start = i + m.end()
        depth = 1
        j = start
        while j < len(src) and depth:
            if src[j] == "{":
                depth += 1
            elif src[j] == "}":
                depth -= 1
            j += 1
        blocks.append(src[start : j - 1])
        i = j
    return blocks


def decls(block):
    found = {}
    for m in re.finditer(r"(--[a-z0-9-]+)\s*:\s*([^;]+);", block, re.I):
        found[m.group(1)] = re.sub(r"\s+", " ", m.group(2)).strip()
    return found


def merge(blocks):
    out = {}
    for b in blocks:
        out.update(decls(b))
    return out


def hex_stops(gradient):
    stops = re.findall(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b", gradient)
    if not stops:
        raise ValueError("no hex stops in " + gradient)
    return stops


def is_light_bg(hex_color):
    return relative_luminance(hex_color) > 0.5


def themes():
    blocks = root_blocks(CSS)
    if len(blocks) < 2:
        raise AssertionError("expected at least two :root blocks, got %s" % len(blocks))
    first = decls(blocks[0])
    winning = merge(blocks)
    return {"first": first, "winning": winning}


def all_grad_assignments(css):
    """Every --hero-text-grad / --hero-grad-fallback declaration in each :root block."""
    found = []
    for i, block in enumerate(root_blocks(css)):
        tok = decls(block)
        if "--hero-text-grad" in tok:
            found.append((":root[%s] --hero-text-grad" % i, "grad", tok["--hero-text-grad"]))
        if "--hero-grad-fallback" in tok:
            found.append((":root[%s] --hero-grad-fallback" % i, "fallback", tok["--hero-grad-fallback"]))
    return found


def rule_for_grad(css):
    src = strip_comments(css)
    m = re.search(
        r"\.hero\s+h1\s+\.grad\s*,\s*\.home-hero\s+h1\s+\.grad\s*,\s*\.rf-hero\s+h1\s+\.grad\s*\{([^}]+)\}",
        src,
    )
    if not m:
        raise AssertionError("missing grouped heading accent rule")
    return m.group(1)


class HeroGrad(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.themes = themes()
        cls.rule = rule_for_grad(CSS)

    def test_pages_use_rf_hero_and_grad_span(self):
        for rel, hero in PAGES:
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('class="' + hero, html, rel + " hero class")
            self.assertRegex(html, r"<span class=\"grad\">[^<]+</span>", rel + " grad span")

    def test_first_root_and_winning_root_define_the_same_bright_tokens(self):
        first, winning = self.themes["first"], self.themes["winning"]
        for tok in (first, winning):
            self.assertIn("--hero-text-grad", tok)
            self.assertIn("--hero-grad-fallback", tok)
            self.assertTrue(tok["--hero-text-grad"].startswith("linear-gradient"))
            self.assertRegex(tok["--hero-grad-fallback"], r"^#[0-9a-fA-F]{3,6}$")
        self.assertEqual(first["--hero-text-grad"], winning["--hero-text-grad"])
        self.assertEqual(first["--hero-grad-fallback"], winning["--hero-grad-fallback"])
        self.assertFalse(is_light_bg(winning["--bg"]))
        self.assertEqual(winning["--bg"].lower(), "#000")

    def test_every_token_assignment_meets_three_to_one_on_black(self):
        """No dark (low-contrast-on-black) stop may be reachable, including the first :root."""
        shown = "#000"
        rows = []
        assignments = all_grad_assignments(CSS)
        self.assertGreaterEqual(len(assignments), 2, "expected tokens in at least two :root blocks")
        for where, kind, value in assignments:
            colours = hex_stops(value) if kind == "grad" else [value]
            self.assertTrue(colours, where)
            for colour in colours:
                ratio = contrast_ratio(colour, shown)
                rows.append((where, kind, colour, shown, ratio))
                self.assertGreaterEqual(
                    ratio,
                    MIN_RATIO,
                    "%s %s %s vs %s is %.3f:1 (need %.1f:1)" % (where, kind, colour, shown, ratio, MIN_RATIO),
                )
        for where, kind, colour, bg, ratio in rows:
            print("%s %s %s vs %s  %.3f:1" % (where, kind, colour, bg, ratio))

    def test_grouped_rule_has_solid_color_and_clip_and_fill(self):
        rule = re.sub(r"\s+", " ", self.rule)
        self.assertIn("color: var(--hero-grad-fallback)", rule)
        self.assertIsNone(re.search(r"(?<![-\w])color:\s*transparent", rule))
        self.assertIn("background-image: var(--hero-text-grad)", rule)
        self.assertIn("-webkit-background-clip: text", rule)
        self.assertIn("background-clip: text", rule)
        self.assertIn("-webkit-text-fill-color: transparent", rule)

    def test_color_scheme_is_dark_in_every_root_and_in_the_page_head(self):
        """Chrome Auto Dark skips pages that declare dark. The first :root must
        not say light, and the four heading pages must declare it in the head
        before any stylesheet loads."""
        src = strip_comments(CSS)
        schemes = re.findall(r"color-scheme\s*:\s*([^;]+);", src)
        self.assertTrue(schemes, "expected color-scheme in site.css")
        for i, value in enumerate(schemes):
            self.assertEqual(value.strip().lower(), "dark", "color-scheme[%s] is %s" % (i, value))
        for rel, _hero in PAGES:
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('<meta name="color-scheme" content="dark">', html, rel)
            self.assertLess(
                html.index('<meta charset="utf-8">'),
                html.index('<meta name="color-scheme" content="dark">'),
                rel,
            )
            self.assertLess(
                html.index('<meta name="color-scheme" content="dark">'),
                html.lower().index("stylesheet") if "stylesheet" in html.lower() else len(html),
                rel + " color-scheme must precede the stylesheet",
            )

    def test_no_earlier_heading_rule_sets_a_hard_coded_gradient(self):
        src = strip_comments(CSS)
        # The three heading selectors must not keep a hard-coded gradient or a transparent color
        # outside the grouped rule that uses the tokens.
        for sel in (".hero h1 .grad", ".home-hero h1 .grad", ".rf-hero h1 .grad"):
            pattern = re.escape(sel) + r"\s*\{([^}]+)\}"
            for m in re.finditer(pattern, src):
                body = m.group(1)
                self.assertIsNone(re.search(r"(?<![-\w])color:\s*transparent", body))
                self.assertNotRegex(body, r"background(?:-image)?:\s*linear-gradient")


if __name__ == "__main__":
    unittest.main()
