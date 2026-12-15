#!/usr/bin/env python3
"""The /check/ page and its method page: shell, CSP, scripts, links from the menu, home and Tools page,
the roadmap and terms wording on risk points, and the copy rules (banned words, no personal names).
Engine behaviour is covered by tools/test-check.js. Run: python3 tools/test-check-page.py"""
import re
import unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "check" / "index.html").read_text(encoding="utf-8")
METHOD = (ROOT / "check" / "method" / "index.html").read_text(encoding="utf-8")
FILES = ["check/index.html", "check/method/index.html", "check/app.js"] + sorted("assets/check/" + p.name for p in (ROOT / "assets" / "check").iterdir())
BANNED = re.compile(r"\b(free|public|internal|proprietary|private|exclusive|insider|coming soon|safe|safety|safely|verified|score|scores|profit\w*|guarantee\w*|audit\w*|beta|signals?|usually|fails safe)\b", re.I)
NAMES = leak_ids.NameCheck()
GMAIL = "gmail"


def text_of(rel, src):
    if rel.endswith(".html"):
        src = re.sub(r"(?is)<script\b.*?</script>", " ", src)
        kept = " ".join(re.findall(r'(?i)\b(?:content|alt|title|aria-label|placeholder)="([^"]*)"', src))
        return re.sub(r"(?s)<[^>]+>", " ", src) + " " + kept
    return re.sub(r"\bsignal\s*:|\.signal\b", " ", src)   # the fetch() option name, not copy


class Shell(unittest.TestCase):
    def test_csp_reads_only_the_two_rpcs_and_our_holder_service(self):
        csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', PAGE).group(1)
        self.assertIn("connect-src 'self' https://solana-rpc.publicnode.com https://mainnet.base.org https://check-api.solwhalelabs.com https://cloudflareinsights.com;", csp)
        self.assertIn("script-src 'self' https://static.cloudflareinsights.com;", csp)
        self.assertIn("form-action 'none'", csp)

    def test_scripts_in_order(self):
        srcs = re.findall(r'<script src="([^"?]+)', PAGE)
        want = ["/assets/addr-ui.js", "/sol-token-check/stc-util.js", "/sol-token-check/stc.js", "/assets/evm-token-check/etc-core.js",
                "/assets/wallet-detect.js", "/assets/check/labels.js", "/assets/check/detect.js", "/assets/check/holders.js",
                "/assets/check/sol-engine.js", "/assets/check/evm-engine.js", "/assets/check/rules.js", "/assets/check/explain.js",
                "/assets/check/report.js", "/check/app.js"]
        self.assertEqual([s for s in srcs if s in want], want)
        for s in want:
            if s.startswith("/assets/") or s.startswith("/check/"):
                self.assertTrue((ROOT / s.lstrip("/")).is_file(), s)

    def test_one_input_and_method_link(self):
        self.assertEqual(PAGE.count("<input "), 0)
        self.assertIn('<textarea id="ck-q"', PAGE)
        self.assertIn('rows="1"', PAGE)
        self.assertIn('href="/check/method/"', PAGE)
        self.assertIn('href="/privacy/#lookups"', PAGE)
        self.assertIn("the check never connects a wallet or asks it to sign", PAGE)
        self.assertIn("Nothing you paste is stored", PAGE)
        self.assertIn('<h1 id="ck-title">Check a Solana or EVM wallet, token or transaction for risk points</h1>', PAGE)
        self.assertEqual(PAGE.count("<h1"), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/check/">', PAGE)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/check/method/">', METHOD)

    def test_result_cards_are_plain(self):
        app = (ROOT / "check" / "app.js").read_text(encoding="utf-8")
        css = (ROOT / "assets" / "check" / "check.css").read_text(encoding="utf-8")
        self.assertNotIn("ck-pill", app)
        self.assertNotIn("Flag +", app)
        self.assertIn('el("details", "ck-more")', app)
        self.assertIn('el("summary", null, "Details")', app)
        self.assertNotIn("det.open", app)
        self.assertIn("ck-row-top", app)
        self.assertIn("ck-say", app)
        self.assertIn("ck-tag", css)
        self.assertIn("min-height: 44px", css)
        self.assertIn("#ck-h:focus:not(:focus-visible)", css)
        self.assertIn("grid-template-columns: repeat(2, minmax(0, 1fr))", css)
        self.assertIn("Ex.card(c)", app)
        self.assertIn('"Found: " + c.detail', app)
        self.assertNotIn(".ck-tag.flag.low { color: #9fdcbf; }", css)
        self.assertNotIn(".ck-tag.flag.low { color: #5dbb8e; }", css)
        ex = (ROOT / "assets" / "check" / "explain.js").read_text(encoding="utf-8")
        self.assertIn('flag: "A mint authority is set, so more tokens can be created."', ex)
        self.assertIn('A freeze authority is set, so holders\' token accounts can be frozen.', ex)
        self.assertIn('A transfer hook program runs on every transfer and can block it.', ex)
        self.assertIn('No authority-only hook was found. A hook program already set is counted under Transfer hook program.', ex)
        self.assertIn('No zero fee with a fee authority was found. A fee already set is counted under Transfer fee.', ex)
        self.assertIn('owner() returns a non-zero address, which may control admin functions.', ex)
        self.assertIn('paused() returned false.', ex)
        self.assertIn("This page could not read the transaction's result.", ex)
        self.assertIn('so its effect is not counted.', ex)

    def test_linked_from_menu_footer_home_tools_and_sitemap(self):
        for rel in ("_partials/header.html", "index.html", "tools/index.html", "terminal/index.html"):
            self.assertIn('<a class="nav-link" href="/check/">Check any address</a>', (ROOT / rel).read_text(encoding="utf-8"), rel)
        self.assertIn('<li><a href="/check/">Check any address</a></li>', (ROOT / "_partials/footer.html").read_text(encoding="utf-8"))
        self.assertIn('action="/check/" method="get" role="search"', (ROOT / "index.html").read_text(encoding="utf-8"))
        tools = (ROOT / "tools/index.html").read_text(encoding="utf-8")
        self.assertIn('<a class="btn btn-primary" href="/check/">Check an address</a>', tools)
        self.assertIn("or a Base, Ethereum or Robinhood Chain address or transaction hash", tools)
        self.assertNotIn("or a Base address or transaction hash", tools)
        sm = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
        self.assertIn("<loc>https://solwhalelabs.com/check/</loc>", sm)
        self.assertIn("<loc>https://solwhalelabs.com/check/method/</loc>", sm)


class Wording(unittest.TestCase):
    def test_roadmap_promise_matches_the_scored_page(self):
        r = (ROOT / "roadmap" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("not ratings, verdicts or trading advice", r)
        self.assertIn('every rule and its weight is published on the <a href="/check/method/">method page</a>', r)
        self.assertIn("never a verdict or trading advice", r)

    def test_terms_and_privacy_cover_check(self):
        t = (ROOT / "terms" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<p id="check">The Check page (/check/)', t)
        p = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")
        self.assertIn("The Check page runs in your browser.", p)
        self.assertIn("An address you paste into the home or /check/ box goes into the page URL (?q=), so it appears in your browser history and in the page address our web analytics see.", p)
        self.assertIn("mainnet.base.org", p)

    def test_holder_service_is_disclosed_and_matches_the_config(self):
        h = (ROOT / "assets" / "check" / "holders.js").read_text(encoding="utf-8")
        base = re.search(r'var CHECK_WORKER_BASE = "([^"]*)";', h).group(1)
        self.assertTrue(base == "" or base == "https://check-api.solwhalelabs.com", base)  # the host the CSP allows
        p = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")
        self.assertIn("check-api.solwhalelabs.com", p)
        self.assertIn("Alchemy", p)
        self.assertIn("Last updated 8 December 2026", p)
        self.assertIn("reads Alchemy's Solana RPC with a key kept as a Worker secret", METHOD)
        self.assertIn("never the raw RPC answer", METHOD)
        self.assertNotRegex(h, r"(?i)ALCHEMY_KEY|api_?key|/v2/[A-Za-z0-9]")

    def test_method_page_explains_the_total(self):
        for s in ("capped at 100", "not a probability and not a verdict", "No language model writes them", "adds nothing"):
            self.assertIn(s, METHOD)

    def test_copy_rules(self):
        for rel in FILES:
            src = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIsNone(NAMES.search(src), rel)
            self.assertNotIn(GMAIL, src.lower(), rel)
            txt = text_of(rel, src)
            m = BANNED.search(txt) or re.search(r"\bAI\b", txt)
            self.assertIsNone(m, "%s: %r" % (rel, m and m.group(0)))
            if rel.endswith(".html"):
                self.assertIsNone(re.search(r"\b[vV]\d+\b", txt), rel)   # no version shorthand in copy
            self.assertNotRegex(src, r"(?i)works (in|with) (phantom|backpack|metamask)")


if __name__ == "__main__":
    unittest.main(verbosity=2)
