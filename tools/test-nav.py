#!/usr/bin/env python3
"""Grouped main menu, footer clean-up and the home Tools section.

Run: python3 tools/test-nav.py
"""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADER = (ROOT / "_partials" / "header.html").read_text(encoding="utf-8")
FOOTER = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")
HOME = (ROOT / "index.html").read_text(encoding="utf-8")

GROUPS = {
    "Products": [("SolWhale Token Report", "/reports/"), ("Wallet report", "/reports/"),
                 ("Contract Check", "/contract-check/")],
    "Tools": [("Token Check", "/sol-token-check/"), ("SolWhale Terminal", "/terminal/"),
              ("Crypto post checker", "/post-checker/"),
              ("SolWhale Watch scanner", "https://github.com/solwhalelabs/solwhale-watch"),
              ("Contract Check registry", "/contract-check/registry/")],
    "Learn": [("Learn hub", "/learn/")],
    "Company": [("About", "/about/"), ("How we built it", "/how-we-built-it/"), ("Roadmap", "/roadmap/")],
}


def group_panels(html):
    out = {}
    for m in re.finditer(r'<button class="nav-group-btn" type="button" aria-expanded="false" '
                         r'aria-controls="([^"]+)" id="([^"]+)">([^<]+)</button>\s*'
                         r'<ul class="nav-panel" id="\1" aria-labelledby="\2">(.*?)</ul>', html, re.S):
        out[m.group(3)] = re.findall(r'<a class="nav-link" href="([^"]+)"[^>]*>([^<]+)</a>', m.group(4))
    return out


class Header(unittest.TestCase):
    def test_four_groups_in_order(self):
        self.assertEqual(list(group_panels(HEADER)), ["Products", "Tools", "Learn", "Company"])

    def test_each_link_in_its_group(self):
        panels = group_panels(HEADER)
        for g, items in GROUPS.items():
            for label, href in items:
                self.assertIn((href, label), panels[g], (g, label))

    def test_every_page_carries_the_grouped_menu(self):
        pages = [p for p in ROOT.rglob("index.html")
                 if "swl:header:start" in p.read_text(encoding="utf-8")]
        self.assertGreater(len(pages), 40)
        for p in pages:
            self.assertIn('aria-controls="nav-tools"', p.read_text(encoding="utf-8"), p)

    def test_menu_script_handles_groups(self):
        js = (ROOT / "assets" / "nav.js").read_text(encoding="utf-8")
        self.assertIn(".nav-group-btn", js)
        self.assertIn("aria-expanded", js)
        self.assertIn("Escape", js)


class Footer(unittest.TestCase):
    def test_guides_removed(self):
        self.assertNotIn('href="/guides/"', FOOTER)
        self.assertNotIn(">Guides<", FOOTER)

    def test_no_duplicate_links(self):
        hrefs = re.findall(r'href="([^"]+)"', FOOTER)
        dup = sorted({h for h in hrefs if hrefs.count(h) > 1} - {"/reports/"})
        self.assertEqual(dup, [])

    def test_nfa_once(self):
        self.assertEqual(FOOTER.count("Not financial advice."), 1)


class HomeTools(unittest.TestCase):
    def setUp(self):
        m = re.search(r'<section class="section x-tools".*?</section>', HOME, re.S)
        self.assertIsNotNone(m)
        self.sec = m.group(0)

    def test_directly_below_hero(self):
        hero_end = HOME.index("</section>", HOME.index('class="x-hero x-tc'))  # Token Check block, below the Dust Sweeper hero
        self.assertEqual(HOME.index('<section class="section x-tools"'),
                         HOME.index("<section", hero_end))

    def test_tool_cards(self):
        for label, href in GROUPS["Tools"]:
            self.assertRegex(self.sec, r'<a class="x-card" href="%s"[^>]*><h3>%s</h3>' %
                             (re.escape(href), re.escape(label)))

    def test_product_prices_match_config(self):
        cc = json.loads((ROOT / "contract-check" / "config.json").read_text(encoding="utf-8"))
        quick = [t for t in cc["tiers"] if t["id"] == "cc_quick"][0]["prices"]["USDC"]
        self.assertEqual(quick, "49.00")
        # Safety audit-10 nit: products are listed once on home, in the Written reports offers (not again under Tools).
        self.assertNotIn("x-card-price", self.sec)
        self.assertNotIn('id="products-title"', HOME)
        offers = HOME[HOME.index('aria-labelledby="offers-title"'):HOME.index('aria-labelledby="how-title"')]
        for label, price in [("SolWhale Token Report", "3<small>USDC</small>"), ("Wallet report", "5<small>USDC</small>"),
                             ("Contract Check", "from 49<small>USDC</small>")]:
            self.assertRegex(offers, r'<h3>%s</h3>\s*<p class="price">%s</p>' % (re.escape(label), re.escape(price)))
            self.assertEqual(HOME.count("<h3>%s</h3>" % label), 1, label)
        self.assertNotIn("AI review system", self.sec)   # audit-10 P1-4

    def test_old_family_section_gone(self):
        self.assertNotIn("fam-title", HOME)


class AuditFixes(unittest.TestCase):
    def test_phone_menu_closes(self):
        js = (ROOT / "assets" / "nav.js").read_text(encoding="utf-8")
        css = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
        self.assertIn("setOpen(false, true)", js)          # Escape and overlay tap restore focus
        self.assertIn('document.addEventListener("click"', js)
        self.assertRegex(css, r"\.site-header \.nav-toggle \{ position: relative; z-index: 75;")

    def test_tables_scroll_inside_on_phones(self):
        css = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
        self.assertIn("table.stack td[data-label]::before", css)
        self.assertIn(".cc-table::before", css)
        for p in ("services", "terms"):
            self.assertIn('<table class="stack">', (ROOT / p / "index.html").read_text(encoding="utf-8"))

    def test_no_ai_agents_team_line(self):
        for p in ROOT.rglob("*.html"):
            if "tools" in p.relative_to(ROOT).parts[:1]:
                continue
            html = p.read_text(encoding="utf-8")
            self.assertNotIn("team of AI agents", html, p)
            self.assertNotIn("using AI agents", html, p)

    def test_token_check_claims_match_the_tool(self):
        tools = (ROOT / "tools" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("holder concentration, LP burn and age", tools)
        self.assertNotIn("how its holders are spread", HOME)

    def test_terminal_uses_the_standard_address_message(self):
        js = (ROOT / "terminal" / "app.js").read_text(encoding="utf-8")
        # audit-10 r2 P2-6: plain message, no "Ethereum addresses aren't supported yet".
        self.assertIn('setStatus("Paste a Solana token or wallet address.");', js)
        self.assertNotIn("Ethereum", js)
        self.assertNotIn("not a rating", js)   # audit-10 r2 P2-8

    def test_one_product_name(self):
        for p in ROOT.rglob("*.html"):
            self.assertNotIn("SolWhale Watch reports", p.read_text(encoding="utf-8"), p)


class PhonePass(unittest.TestCase):
    def hero(self):
        # The Token Check block (second section, after the Dust Sweeper hero).
        return re.search(r'<section class="x-hero x-tc".*?</section>', HOME, re.S).group(0)

    def test_what_we_check_is_in_the_hero(self):
        hero = self.hero()
        self.assertIn('<h2 id="tc-title" class="x-wwc-title">What Token Check reads. <span class="l2">Five questions, answered from the chain.</span></h2>', hero)
        self.assertIn('data-swl-check="home-mint">Check a token</a>', hero)
        self.assertIn('href="/sol-token-check/?mint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v">Try it with USDC</a>', hero)
        self.assertIn('id="token-check"', hero)
        self.assertEqual(HOME.count('class="x-rows"'), 1)
        self.assertEqual(HOME.count('<form'), 1)

    def test_safety_l2_to_l6_and_h1(self):
        # L2: trust strip sits directly above the final CTA, with a heading and three links
        trust = HOME.index('class="section x-trust"')
        self.assertLess(trust, HOME.index('class="x-cta"'))
        self.assertGreater(trust, HOME.index('aria-labelledby="how-title"'))
        strip = HOME[trust:HOME.index('class="x-cta"')]
        for href in ('/contract-check/registry/', 'https://github.com/solwhalelabs', '/refunds/'):
            self.assertIn('href="%s"' % href, strip)
        # L3: no separate Fixed prices section; the All prices note sits under the report cards
        self.assertNotIn("Fixed prices.", HOME)
        offers = HOME[HOME.index('aria-labelledby="offers-title"'):HOME.index('aria-labelledby="how-title"')]
        self.assertIn('<p class="x-stats-note">All prices in USDC. <a class="tap" href="/services/">See all prices</a></p>', offers)   # audit-10 P2-7
        # L4
        how = HOME[HOME.index('aria-labelledby="how-title"'):trust]
        self.assertIn('href="/reports/">Get a report</a>', how)
        # L5, L6
        services = (ROOT / "services" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<h2 class="h-sub">Delivery and refunds</h2>', services)
        about = (ROOT / "about" / "index.html").read_text(encoding="utf-8")
        for a in ('<a href="/sol-token-check/"><strong>Token Check</strong></a>', '<a href="/reports/"><strong>SolWhale reports</strong></a>', '<a href="/contract-check/"><strong>Contract Check</strong></a>'):
            self.assertIn(a, about)
        # H1
        self.assertIn("By email, up to about 12 hours.", HOME)
        self.assertIn("By email, up to about 12 hours.", (ROOT / "reports" / "index.html").read_text(encoding="utf-8"))
        terms = (ROOT / "terms" / "index.html").read_text(encoding="utf-8")
        self.assertIn("Token reports can take up to about 12 hours.", terms)
        self.assertNotIn("within about 12 hours", HOME + terms)

    def test_how_we_work_links_map_to_their_labels(self):
        # T3: exactly three items link, each to its own target; the other three are plain; <a> tags balance.
        ul = re.search(r'<ul class="x-trust-grid">(.*?)</ul>', HOME, re.S).group(1)
        self.assertEqual(ul.count("<a "), ul.count("</a>"))
        items = re.findall(r"<li>(.*?)</li>", ul, re.S)
        self.assertEqual(len(items), 6)
        expected = {
            "Solana Pay USDC checkout": None,
            "No token approvals": None,
            "Contract Check registry": "/contract-check/registry/",
            "Open source (MIT)": "https://github.com/solwhalelabs",
            "Reports by email": None,
            "Reports delivered in 24 hours or credited": "/refunds/",
        }
        seen = {}
        for it in items:
            self.assertLessEqual(it.count("<a "), 1, it)
            self.assertEqual(it.count("<a "), it.count("</a>"), it)
            label = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", re.sub(r"<svg.*?</svg>", "", it, flags=re.S))).strip()
            m = re.search(r'<a href="([^"]+)"', it)
            seen[label] = m.group(1) if m else None
        self.assertEqual(seen, expected)

    def test_h2_dev_files_excluded(self):
        cfg = (ROOT / "_config.yml").read_text(encoding="utf-8")
        for s in ("tools/*.py", "tools/test-*.js", "tools/__pycache__", "README.md"):
            self.assertIn("  - " + s, cfg)
        self.assertNotIn("  - tools\n", cfg)
        self.assertFalse((ROOT / ".nojekyll").exists())

    def test_no_noindex_in_production_files(self):
        # C3: only redirect stubs, the 404 page, the unlisted security-reviews page and AutoCall (page and framed app) carry noindex.
        allowed = {"404.html", "security-reviews/index.html", "autocall/app/index.html", "autocall/index.html"}   # Safety r3 F4: AutoCall is direct-URL only
        for f in ROOT.rglob("*.html"):
            rel = f.relative_to(ROOT).as_posix()
            if rel.startswith(".git"):
                continue
            html = f.read_text(encoding="utf-8")
            if 'content="redirect"' in html or rel in allowed:
                continue
            self.assertNotIn('content="noindex', html, rel)
        self.assertFalse((ROOT / "_headers").exists())

    def test_tool_chips_right_after_the_sweeper_hero(self):
        # The chip bar sits between the Dust Sweeper hero and the Token Check block, so it shows within one swipe at 390x844.
        bar = re.search(r'<div class="x-chipbar">.*?</nav>', HOME, re.S).group(0)
        # audit-10 P1-3: six chips; the Dust Sweeper chip is gone because the hero above is the sweeper.
        self.assertEqual(re.findall(r'href="([^"]+)"', bar), ["/sol-token-check/", "/terminal/", "/post-checker/", "/contract-check/", "/reports/", "/learn/"])
        self.assertEqual(HOME.count('class="x-chips"'), 1)
        self.assertLess(HOME.index('id="dust-sweeper"'), HOME.index('class="x-chipbar"'))
        self.assertLess(HOME.index('class="x-chipbar"'), HOME.index('id="token-check"'))

    def test_tools_group_first_on_phones(self):
        self.assertIn('class="nav-group nav-group-tools"', HEADER)
        self.assertIn(".site-nav .nav-group-tools { order: -1; }", (ROOT / "assets" / "site.css").read_text(encoding="utf-8"))

    def test_service_worker_rules(self):
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        for s in ("self.skipWaiting()", "self.clients.claim()", "caches.delete", "networkFirst", "staleWhileRevalidate", 'const CACHE = "swl-2026-11-30-r15"'):
            self.assertIn(s, sw)


if __name__ == "__main__":
    unittest.main()
