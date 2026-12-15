#!/usr/bin/env python3
"""Grouped main menu, footer clean-up and the home Tools section.

Run: python3 tools/test-nav.py
"""
import json
import re
import unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
HEADER = (ROOT / "_partials" / "header.html").read_text(encoding="utf-8")
FOOTER = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")
HOME = (ROOT / "index.html").read_text(encoding="utf-8")

# r4 (CONTENT-AUDIT P1-9, P1-10): report anchors, the scanner moved to Our work, the registry to Resources,
# "Learn" group renamed "Resources" with Guides added.
GROUPS = {
    "Products": [("Dust Sweeper", "/dust-sweeper/"), ("Contract Check", "/contract-check/"), ("Prices", "/services/"), ("Store packs", "/products/")],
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
        for p in ROOT.rglob("*"):
            if p.is_file() and p.suffix in (".html", ".json", ".xml", ".txt", ".js", ".md", ".webmanifest") and ".git" not in p.parts and "tools" not in p.parts:
                self.assertFalse(leak_ids.found(p.read_text(encoding="utf-8", errors="ignore"), ("old_handle",)), p)
        for page in ROOT.rglob("index.html"):
            t = page.read_text(encoding="utf-8")
            if 'name="twitter:site"' in t:
                self.assertIn('<meta name="twitter:site" content="@solwhalelabs">', t, page)

    def test_youtube_in_footer_and_contact(self):
        # r5 (CEO decision 6): the channel URL Marketing sent, exactly; no placeholder.
        url = "https://www.youtube.com/@solwhalelabs"
        # brand change 15 Dec: the footer Follow column lists X, GitHub, Hashnode, Gumroad and Upwork; YouTube stays on /contact/.
        follow = FOOTER.split("<h2>Follow</h2>", 1)[1].split("</ul>", 1)[0]
        self.assertEqual(re.findall(r'href="([^"]+)"', follow), ["https://x.com/solwhalelabs", "https://github.com/solwhalelabs", "https://solwhalelabs.hashnode.dev/", "https://solwhalelabs.gumroad.com/", "https://www.upwork.com/freelancers/~016444bac808f108dc"])
        self.assertNotIn("youtube.com/channel", FOOTER.lower())
        contact = (ROOT / "contact" / "index.html").read_text(encoding="utf-8")
        self.assertIn(f'<a class="tap" href="{url}" rel="noopener noreferrer">youtube.com/@solwhalelabs</a>', contact)
        for page in [p for p in ROOT.rglob("*.html") if "youtube" in p.read_text(encoding="utf-8").lower()]:
            t = page.read_text(encoding="utf-8").lower()
            self.assertNotIn("youtube.com/channel", t, page)
            self.assertNotIn("@solwhale\"", t, page)


class HomeTools(unittest.TestCase):
    # The Tools block is three tool cards (Token Check, Terminal, Post checker); the Check box is in the hero.
    def setUp(self):
        m = re.search(r'<section class="rf-sec-tight hv2-tools".*?</section>', HOME, re.S)
        self.assertIsNotNone(m)
        self.sec = m.group(0)

    def test_directly_below_cc_card(self):
        cc_end = HOME.index("</section>", HOME.index('class="rf-sec-tight hv2-cc"'))
        self.assertEqual(HOME.index('<section class="rf-sec-tight hv2-tools"'), HOME.index("<section", cc_end))

    def test_tool_cards(self):
        for label, href in TOOL_CARDS[1:]:   # Dust Sweeper is the hero; Token Check, Terminal and Post checker are cards
            short = {"SolWhale Terminal": "Terminal", "Crypto post checker": "Post checker"}.get(label, label)
            self.assertRegex(self.sec, r'<a class="x-card swl-lift" href="%s">(?:<svg.*?</svg>)?<h3>%s</h3>' %
                             (re.escape(href), re.escape(short)))

    def test_product_prices_match_config(self):
        cc = json.loads((ROOT / "contract-check" / "config.json").read_text(encoding="utf-8"))
        quick = [t for t in cc["tiers"] if t["id"] == "cc_quick"][0]["prices"]["USDC"]
        self.assertEqual(quick, "49.00")
        self.assertIn('<span class="hv2-tier-price">49 <small>USDC</small></span>', HOME)
        self.assertEqual(HOME.count("<h2 id=\"cc-title\""), 1)   # Contract Check is listed once
        self.assertNotIn("x-card-price", self.sec)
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
        # The tools block (after the Check hero, the steps, Dust Sweeper and the Contract Check card).
        return re.search(r'<section class="rf-sec-tight hv2-tools".*?</section>', HOME, re.S).group(0)

    def test_check_box_is_in_the_hero_and_token_check_is_a_card(self):
        hero = self.hero()
        self.assertIn('<a class="x-card swl-lift" href="/sol-token-check/">', hero)
        self.assertIn('id="home-q" name="q"', HOME)
        self.assertEqual(HOME.count('<form'), 1)

    def test_safety_l2_to_l6_and_h1(self):
        # L2: trust row sits directly above the final CTA, three items, one link (our work)
        trust = HOME.index('class="section x-trust hv2-trust"')
        self.assertLess(trust, HOME.index('class="x-cta"'))
        self.assertGreater(trust, HOME.index('id="contract-check"'))
        strip = HOME[trust:HOME.index('class="x-cta"')]
        self.assertIn('href="/work/"', strip)
        # L3: no separate Fixed prices section
        self.assertNotIn("Fixed prices.", HOME)
        # L4: no order buttons, no report offers; the Contract Check card leads with Request a check
        self.assertNotIn("how-title", HOME)
        self.assertNotIn("Order in two steps", HOME)
        card = HOME[HOME.index('id="contract-check"'):HOME.index('class="rf-sec-tight hv2-tools"')]
        self.assertIn('href="/contract-check/#request">Request a check</a>', card)
        # L5, L6
        services = (ROOT / "services" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<h2 class="h-sub">Delivery and refunds</h2>', services)
        about = (ROOT / "about" / "index.html").read_text(encoding="utf-8")
        for a in ('<a href="/sol-token-check/"><strong>Token Check</strong></a>', '<a href="/contract-check/"><strong>Contract Check</strong></a>'):
            self.assertIn(a, about)
        self.assertNotIn("SolWhale reports", about)
        # H1: the delivery promise is Contract Check's (Quick 48 hours on the home card); reports are not sold on the hub.
        self.assertIn('<span class="hv2-tier-name">Quick</span><span class="hv2-tier-price">49 <small>USDC</small></span><span class="hv2-tier-time">48 hours</span>', HOME)
        self.assertNotIn("uarantee", HOME)
        self.assertEqual({p.name for p in (ROOT / "reports").iterdir()}, {"index.html"})
        self.assertIn('content="redirect"', (ROOT / "reports" / "index.html").read_text(encoding="utf-8"))
        self.assertIn('content="redirect"', (ROOT / "samples" / "index.html").read_text(encoding="utf-8"))
        terms = (ROOT / "terms" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("within about 12 hours", HOME + terms)

    def test_trust_row_links_map_to_their_labels(self):
        ul = re.search(r'<ul class="hv2-trust-grid"( data-reveal-group)?>(.*?)</ul>', HOME, re.S).group(2)
        self.assertEqual(ul.count("<a "), ul.count("</a>"))
        items = re.findall(r"<li>(.*?)</li>", ul, re.S)
        self.assertEqual(len(items), 3)
        expected = {
            "No token approvals, ever": None,
            "Every transaction test-run": None,
            "Open source, MIT": "/work/",
        }
        seen = {}
        for it in items:
            self.assertLessEqual(it.count("<a "), 1, it)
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

    def test_check_hero_then_steps_then_sweeper(self):
        self.assertEqual(HOME.count('class="x-chips"'), 0)
        self.assertLess(HOME.index('id="check"'), HOME.index('class="rf-steps"'))
        self.assertLess(HOME.index('class="rf-steps"'), HOME.index('id="dust-sweeper"'))
        self.assertLess(HOME.index('id="dust-sweeper"'), HOME.index('id="contract-check"'))

    def test_tools_group_first_on_phones(self):
        self.assertIn('class="nav-group nav-group-tools"', HEADER)
        self.assertIn(".site-nav .nav-group-tools { order: -1; }", (ROOT / "assets" / "site.css").read_text(encoding="utf-8"))

    def test_service_worker_rules(self):
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        for s in ("self.skipWaiting()", "self.clients.claim()", "caches.delete", "pageNetworkFirst", "staticCacheFirst", 'const CACHE = "swl-pwa-" + VERSION'):
            self.assertIn(s, sw)


if __name__ == "__main__":
    unittest.main()
