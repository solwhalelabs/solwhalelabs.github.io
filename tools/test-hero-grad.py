#!/usr/bin/env python3
"""Heading accent (.grad) on /check/, home, /check/method/ and /gas/:
solid colour only (no clipped gradient text), at least 7:1 on #000.
Run: python3 tools/test-hero-grad.py
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CSS = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
MIN_RATIO = 7.0
CSS_HREF = '/assets/site.css?v=m1'
NO_GRAD_SPAN = {
    "index.html": '<h1 id="home-title">Token checks, business security help and small client jobs</h1>',
    "check/index.html": '<h1 id="ck-title">Check a Solana or EVM wallet, token or transaction for risk points</h1>',
}
PAGES = [
    ("index.html", "rd-pick"),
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


def all_accent_assignments(css):
    found = []
    for i, block in enumerate(root_blocks(css)):
        tok = decls(block)
        if "--hero-accent" in tok:
            found.append((":root[%s] --hero-accent" % i, tok["--hero-accent"]))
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
        cls.rule = rule_for_grad(CSS)
        cls.assignments = all_accent_assignments(CSS)

    def test_pages_use_rf_hero_and_grad_span(self):
        for rel, hero in PAGES:
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('class="' + hero, html, rel + " hero class")
            if rel in NO_GRAD_SPAN:
                # brand copy 15 Dec: the /check/ h1 is plain text, with no accent span
                self.assertIn(NO_GRAD_SPAN[rel], html, rel + " h1")
                continue
            self.assertRegex(html, r"<span class=\"grad\">[^<]+</span>", rel + " grad span")

    def test_first_root_and_winning_root_define_the_same_solid_accent(self):
        blocks = root_blocks(CSS)
        first, winning = decls(blocks[0]), merge(blocks)
        for tok in (first, winning):
            self.assertIn("--hero-accent", tok)
            self.assertRegex(tok["--hero-accent"], r"^#[0-9a-fA-F]{3,6}$")
        # Modern overhaul 20 Dec: the winning :root sets a solid near-white hero accent.
        self.assertEqual(winning["--hero-accent"].lower(), "#f4f4f6")
        self.assertRegex(first["--hero-accent"], r"^#[0-9a-fA-F]{3,6}$")
        self.assertNotIn("--hero-text-grad", first)
        self.assertNotIn("--hero-text-grad", winning)
        self.assertNotIn("--hero-grad-fallback", first)
        self.assertNotIn("--hero-grad-fallback", winning)
        self.assertEqual(winning["--bg"].lower(), "#07080a")   # obsidian background, modern overhaul 20 Dec

    def test_every_accent_assignment_meets_seven_to_one_on_black(self):
        shown = "#07080a"   # obsidian background, modern overhaul 20 Dec
        self.assertGreaterEqual(len(self.assignments), 2, "expected --hero-accent in at least two :root blocks")
        for where, colour in self.assignments:
            ratio = contrast_ratio(colour, shown)
            print("%s %s vs %s  %.3f:1" % (where, colour, shown, ratio))
            self.assertGreaterEqual(
                ratio,
                MIN_RATIO,
                "%s %s vs %s is %.3f:1 (need %.1f:1)" % (where, colour, shown, ratio, MIN_RATIO),
            )

    def test_grouped_rule_is_solid_color_with_no_clipped_fill(self):
        rule = re.sub(r"\s+", " ", self.rule)
        self.assertIn("color: var(--hero-accent)", rule)
        self.assertNotIn("background-image", rule)
        self.assertNotIn("background-clip", rule)
        self.assertNotIn("-webkit-text-fill-color", rule)
        self.assertIsNone(re.search(r"(?<![-\w])color:\s*transparent", rule))

    def test_no_clipped_gradient_text_on_heading_grad_rules(self):
        src = strip_comments(CSS)
        for sel in (".hero h1 .grad", ".home-hero h1 .grad", ".rf-hero h1 .grad"):
            pattern = re.escape(sel) + r"\s*\{([^}]+)\}"
            for m in re.finditer(pattern, src):
                body = m.group(1)
                self.assertNotRegex(body, r"background(?:-image)?:\s*linear-gradient")
                self.assertNotIn("background-clip", body)
                self.assertNotIn("-webkit-text-fill-color", body)
                self.assertIsNone(re.search(r"(?<![-\w])color:\s*transparent", body))

    def test_forced_colors_media_sets_canvas_text(self):
        src = strip_comments(CSS)
        m = re.search(r"@media\s*\(\s*forced-colors\s*:\s*active\s*\)\s*\{([^{}]*\{[^}]*\}[^{}]*)\}", src)
        self.assertIsNotNone(m, "missing @media (forced-colors: active) block")
        body = m.group(1)
        self.assertIn("color: CanvasText", body)
        self.assertIn("forced-color-adjust: auto", body)
        for sel in (".hero h1 .grad", ".home-hero h1 .grad", ".rf-hero h1 .grad"):
            self.assertIn(sel, body)

    def test_color_scheme_is_dark_in_every_root_and_in_the_page_head(self):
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

    def test_pages_load_versioned_site_css(self):
        for rel, _hero in PAGES:
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('<link rel="stylesheet" href="%s">' % CSS_HREF, html, rel)
            self.assertNotIn('href="/assets/site.css"', html.replace(CSS_HREF, ""), rel)


if __name__ == "__main__":
    unittest.main()
