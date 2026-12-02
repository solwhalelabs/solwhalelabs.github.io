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

# r4 (CONTENT-AUDIT P1-9, P1-10): report anchors, the scanner moved to Our work, the registry to Resources,
# "Learn" group renamed "Resources" with Guides added.
GROUPS = {
    "Products": [("Dust Sweeper", "/dust-sweeper/"), ("Contract Check", "/contract-check/"), ("Prices", "/services/")],
    "Tools": [("Dust Sweeper", "/dust-sweeper/"), ("Token Check", "/sol-token-check/"), ("SolWhale Terminal", "/terminal/"),
              ("Crypto post checker", "/post-checker/"), ("All tools", "/tools/"), ("Request a tool", "/request/")],
    "Resources": [("Learn", "/learn/"), ("Guides", "/guides/"), ("Contract Check registry", "/contract-check/registry/")],
    "Company": [("About", "/about/"), ("News", "/news/"), ("Our work", "/work/"), ("How we built it", "/how-we-built-it/"), ("Roadmap", "/roadmap/")],
}
TOOL_CARDS = GROUPS["Tools"][:4]   # the home Tools section shows the four tools, not the menu's extra links


def group_panels(html):
    out = {}
    for m in re.finditer(r'<button class="nav-group-btn" type="button" aria-expanded="false" '
                         r'aria-controls="([^"]+)" id="([^"]+)">([^<]+)</button>\s*'
                         r'<ul class="nav-panel" id="\1" aria-labelledby="\2">(.*?)</ul>', html, re.S):
        out[m.group(3)] = re.findall(r'<a class="nav-link" href="([^"]+)"[^>]*>([^<]+)</a>', m.group(4))
    return out


class Header(unittest.TestCase):
    def test_four_groups_in_order(self):
        self.assertEqual(list(group_panels(HEADER)), ["Products", "Tools", "Resources", "Company"])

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
    def test_guides_listed_once(self):
        # r4 CONTENT-AUDIT P1-10: Guides were in neither menu nor footer; now under Resources in both.
        self.assertEqual(FOOTER.count('href="/guides/"'), 1)
        self.assertIn('<li><a href="/guides/">Guides</a></li>', FOOTER)

    def test_no_duplicate_links(self):
        hrefs = re.findall(r'href="([^"]+)"', FOOTER)
        dup = sorted({h for h in hrefs if hrefs.count(h) > 1} - {"/dust-sweeper/"})   # Dust Sweeper leads Products and is also a tool
        self.assertEqual(dup, [])

    def test_nfa_once(self):
        self.assertEqual(FOOTER.count("Not financial advice."), 1)

    def test_no_report_upsell_on_home_or_tools(self):
        # Report-removal pass (2 Dec): the token and wallet report offers are gone from the hub.
        for rel in ("index.html", "tools/index.html"):
            t = (ROOT / rel).read_text(encoding="utf-8")
            for gone in ("token report", "wallet report", "Get a report", "/reports/", "/solwhale-watch-pay/", "Want liquidity"):
                self.assertNotIn(gone, t, (rel, gone))

            self.assertNotIn("Want its age", t, rel)

    def test_x_handle_is_solwhalelabs(self):
        # r9 (CEO 09:24): the X handle is @solwhalelabs; the old handle does not redirect, so it must not appear in anything served.
        self.assertIn('<li><a href="https://x.com/solwhalelabs" rel="noopener noreferrer">SolWhale Labs on X</a></li>', FOOTER)
        old = "sks" + "1578"
        for p in ROOT.rglob("*"):
            if p.is_file() and p.suffix in (".html", ".json", ".xml", ".txt", ".js", ".md", ".webmanifest") and ".git" not in p.parts and "tools" not in p.parts:
                self.assertNotIn(old, p.read_text(encoding="utf-8", errors="ignore"), p)
        for page in ROOT.rglob("index.html"):
            t = page.read_text(encoding="utf-8")
            if 'name="twitter:site"' in t:
                self.assertIn('<meta name="twitter:site" content="@solwhalelabs">', t, page)

    def test_youtube_in_footer_and_contact(self):
        # r5 (CEO decision 6): the channel URL Marketing sent, exactly; no placeholder.
        url = "https://www.youtube.com/@solwhalelabs"
        self.assertIn(f'<li><a href="{url}" rel="noopener noreferrer">YouTube</a></li>', FOOTER)
        contact = (ROOT / "contact" / "index.html").read_text(encoding="utf-8")
        self.assertIn(f'<a class="tap" href="{url}" rel="noopener noreferrer">youtube.com/@solwhalelabs</a>', contact)
        for page in [p for p in ROOT.rglob("*.html") if "youtube" in p.read_text(encoding="utf-8").lower()]:
            t = page.read_text(encoding="utf-8").lower()
            self.assertNotIn("youtube.com/channel", t, page)
            self.assertNotIn("@solwhale\"", t, page)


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
        for label, href in TOOL_CARDS:
            self.assertRegex(self.sec, r'<a class="x-card" href="%s"[^>]*><h3>%s</h3>' %
                             (re.escape(href), re.escape(label)))

    def test_product_prices_match_config(self):
        cc = json.loads((ROOT / "contract-check" / "config.json").read_text(encoding="utf-8"))
        quick = [t for t in cc["tiers"] if t["id"] == "cc_quick"][0]["prices"]["USDC"]
        self.assertEqual(quick, "49.00")
        # Safety audit-10 nit: products are listed once on home, in the Written reports offers (not again under Tools).
        self.assertNotIn("x-card-price", self.sec)
        self.assertNotIn('id="products-title"', HOME)
        offers = HOME[HOME.index('aria-labelledby="offers-title"'):HOME.index('class="x-hero x-tc"')]
        for label, price in [("Dust Sweeper", "5%<small>of the SOL you recover</small>"),
                             ("Contract Check", "49<small>USDC for Quick</small>")]:   # r4 P1-6: fixed prices, no "from"
            self.assertRegex(offers, r'<h3>%s</h3>\s*<p class="price">%s</p>' % (re.escape(label), re.escape(price)))
            if label == "Contract Check":   # Dust Sweeper is also a tool card below; Contract Check is listed once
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
        self.assertGreater(trust, HOME.index('aria-labelledby="offers-title"'))
        strip = HOME[trust:HOME.index('class="x-cta"')]
        for href in ('https://github.com/solwhalelabs', '/refunds/'):   # r4 P1-7: registry moved out of How we work
            self.assertIn('href="%s"' % href, strip)
        # L3: no separate Fixed prices section; the All prices note sits under the report cards
        self.assertNotIn("Fixed prices.", HOME)
        offers = HOME[HOME.index('aria-labelledby="offers-title"'):HOME.index('class="x-hero x-tc"')]
        self.assertIn('<p class="x-stats-note">Contract Check prices are in USDC. <a class="tap" href="/services/">See all prices</a></p>', offers)   # audit-10 P2-7
        # L4: two offers lead the page (Dust Sweeper, Contract Check); no order buttons, no report offers
        self.assertNotIn("how-title", HOME)
        self.assertNotIn("Order in two steps", HOME)
        self.assertIn('href="mailto:support@solwhalelabs.com?subject=Contract%20Check%20request">Request a check</a>', offers)
        # L5, L6
        services = (ROOT / "services" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<h2 class="h-sub">Delivery and refunds</h2>', services)
        about = (ROOT / "about" / "index.html").read_text(encoding="utf-8")
        for a in ('<a href="/sol-token-check/"><strong>Token Check</strong></a>', '<a href="/contract-check/"><strong>Contract Check</strong></a>'):
            self.assertIn(a, about)
        self.assertNotIn("SolWhale reports", about)
        # H1: the delivery promise is Contract Check's, stated once on home; reports are not sold on the hub.
        self.assertIn("Quick within 48 hours", HOME)
        self.assertNotIn("uarantee", HOME)
        self.assertEqual({p.name for p in (ROOT / "reports").iterdir()}, {"index.html"})
        self.assertIn('content="redirect"', (ROOT / "reports" / "index.html").read_text(encoding="utf-8"))
        self.assertIn('content="redirect"', (ROOT / "samples" / "index.html").read_text(encoding="utf-8"))
        terms = (ROOT / "terms" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("within about 12 hours", HOME + terms)

    def test_how_we_work_links_map_to_their_labels(self):
        # r4 CONTENT-AUDIT P1-7: four sentences, two link (GitHub, refunds); the registry moved out of this list.
        ul = re.search(r'<ul class="x-trust-grid">(.*?)</ul>', HOME, re.S).group(1)
        self.assertEqual(ul.count("<a "), ul.count("</a>"))
        items = re.findall(r"<li>(.*?)</li>", ul, re.S)
        self.assertEqual(len(items), 4)
        expected = {
            "Dust Sweeper test-runs every transaction before your wallet asks you to sign.": None,
            "No token approvals, ever.": None,
            "Open source under MIT. Read the code on GitHub.": "https://github.com/solwhalelabs",
            "Contract Check reports by email, Quick within 48 hours.": "/refunds/",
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
        self.assertEqual(re.findall(r'href="([^"]+)"', bar), ["/sol-token-check/", "/terminal/", "/post-checker/", "/contract-check/", "/learn/"])
        self.assertEqual(HOME.count('class="x-chips"'), 1)
        self.assertLess(HOME.index('id="dust-sweeper"'), HOME.index('class="x-chipbar"'))
        self.assertLess(HOME.index('class="x-chipbar"'), HOME.index('id="token-check"'))

    def test_tools_group_first_on_phones(self):
        self.assertIn('class="nav-group nav-group-tools"', HEADER)
        self.assertIn(".site-nav .nav-group-tools { order: -1; }", (ROOT / "assets" / "site.css").read_text(encoding="utf-8"))

    def test_service_worker_rules(self):
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        for s in ("self.skipWaiting()", "self.clients.claim()", "caches.delete", "networkFirst", "staleWhileRevalidate", 'const CACHE = "swl-2026-11-30-r19"'):
            self.assertIn(s, sw)


if __name__ == "__main__":
    unittest.main()
