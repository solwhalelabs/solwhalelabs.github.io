#!/usr/bin/env python3
"""The /gas/ page (Gas Fee Calculator): shell, CSP, scripts and ?v= cache-busting, menu/footer/Tools/sitemap links, the
privacy, terms, sources and roadmap wording, and the copy rules (banned words, no personal names, no price data).
Engine behaviour is covered by tools/test-gas.js. Run: python3 tools/test-gas-page.py"""
import re
import unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "gas" / "index.html").read_text(encoding="utf-8")
FILES = ["gas/index.html", "gas/app.js", "assets/gas/gas-engine.js", "assets/gas/gas.css"]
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
    def test_csp_reads_only_the_two_rpcs(self):
        csp = re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', PAGE).group(1)
        self.assertIn("connect-src 'self' https://solana-rpc.publicnode.com https://mainnet.base.org https://check-api.solwhalelabs.com https://cloudflareinsights.com;", csp)
        self.assertIn("check-api.solwhalelabs.com", csp)
        self.assertIn("script-src 'self' https://static.cloudflareinsights.com;", csp)
        self.assertIn("default-src 'none'", csp)
        self.assertIn("form-action 'none'", csp)

    def test_scripts_in_order_and_cache_busted(self):
        srcs = re.findall(r'<script src="([^"]+)"', PAGE)
        want = ["/sol-token-check/stc-util.js", "/assets/check/detect.js?v=c2", "/assets/gas/gas-engine.js?v=g2", "/gas/app.js?v=g4"]
        self.assertEqual([s for s in srcs if s in want], want)
        for s in want:
            p = s.split("?")[0]
            if not p.startswith("/sol-token-check/"):
                self.assertTrue((ROOT / p.lstrip("/")).is_file(), s)
        # the shared detect.js keeps the version the Check page uses
        self.assertIn('<script src="/assets/check/detect.js?v=c2" defer></script>', (ROOT / "check" / "index.html").read_text(encoding="utf-8"))
        self.assertIn('<link rel="stylesheet" href="/assets/gas/gas.css?v=g4">', PAGE)
        self.assertIn('class="gc-toolbar"', PAGE)
        # Read again sits outside the chain group, so it is not a fifth chain button in the 2x2 grid.
        import re as _re
        m = _re.search(r'<div class="gc-chains"[^>]*>(.*?)</div>', PAGE, _re.S)
        self.assertIsNotNone(m)
        self.assertNotIn("gc-refresh", m.group(1))
        self.assertIn('id="gc-refresh"', PAGE)

    def test_head_and_headings(self):
        self.assertEqual(PAGE.count("<h1"), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/gas/">', PAGE)
        self.assertIn('<meta property="og:url" content="https://solwhalelabs.com/gas/">', PAGE)
        self.assertIn("Read-only: no wallet, no signing, no price data. Nothing you type is stored.", PAGE)
        self.assertIn('href="/privacy/#lookups"', PAGE)
        self.assertIn("An Arbitrum Layer-2 that posts its data to Ethereum as blobs", PAGE)
        self.assertIn('href="https://docs.robinhood.com/chain/connecting/"', PAGE)
        self.assertIn('href="https://docs.robinhood.com/chain/gas-and-fees/"', PAGE)
        self.assertNotIn("It does not read Ethereum or Robinhood Chain", PAGE)
        self.assertEqual(len(re.findall(r"<input ", PAGE)), 0)     # the optional account box is a textarea; the rest are built by the script
        self.assertIn('<textarea id="gc-acct"', PAGE)
        self.assertNotIn(' style="', PAGE)
        self.assertEqual(len(re.findall(r"(?i)not financial advice", re.sub(r"<!--.*?-->", "", PAGE, flags=re.S))), 1)   # the footer's, once

    def test_stylesheet_is_listed_with_a_reason(self):
        site = (ROOT / "tools" / "site.py").read_text(encoding="utf-8")
        self.assertIn('"/assets/gas/gas.css": "Gas Fee Calculator page', site)

    def test_linked_from_menu_footer_tools_and_sitemap(self):
        self.assertIn('<li><a class="nav-link" href="/gas/">Gas Fee Calculator</a></li>', (ROOT / "_partials" / "header.html").read_text(encoding="utf-8"))
        self.assertIn('<li><a href="/gas/">Gas Fee Calculator</a></li>', (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8"))
        n = 0
        for p in ROOT.rglob("index.html"):
            t = p.read_text(encoding="utf-8")
            if "swl:header:start" in t:
                n += 1
                self.assertIn('<a class="nav-link" href="/gas/">Gas Fee Calculator</a>', t, p)
        self.assertGreater(n, 40)
        self.assertIn('<a class="btn btn-primary" href="/gas/">Open the Gas Fee Calculator</a>', (ROOT / "tools" / "index.html").read_text(encoding="utf-8"))
        sm = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
        self.assertEqual(sm.count("<loc>https://solwhalelabs.com/gas/</loc>"), 1)


class Wording(unittest.TestCase):
    def test_privacy_terms_sources_roadmap_cover_the_page(self):
        p = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")
        self.assertIn("The Gas Fee Calculator runs in your browser and reads only fee data.", p)
        self.assertIn("For Ethereum and Robinhood Chain the same two fee reads go to our Worker at check-api.solwhalelabs.com", p)
        self.assertIn("If you type an account address to read the fees paid near it, that address goes to PublicNode with the request.", p)
        self.assertIn("Nothing goes to our server", p)
        self.assertIn("The Worker keeps that fee answer for 12 seconds so a repeat read needs no new call; it holds no address or visitor detail.", p)
        self.assertIn("the Gas Fee Calculator's two fee reads are, for 12 seconds, and they carry no address", p)
        t = (ROOT / "terms" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<p id="gas">The Gas Fee Calculator (/gas/)', t)
        self.assertIn("On Robinhood Chain the estimate uses L2 execution sizes only", t)
        self.assertIn("An estimate is not a quote", t)
        s = (ROOT / "sources" / "index.html").read_text(encoding="utf-8")
        self.assertIn("getRecentPrioritizationFees", s)
        self.assertIn("eth_feeHistory", s)
        self.assertIn("keeps each answer for 12 seconds", s)
        self.assertIn('href="https://docs.robinhood.com/chain/connecting/"', s)
        self.assertIn('href="https://docs.robinhood.com/chain/gas-and-fees/"', s)
        self.assertIn("keeps each answer for 12 seconds", PAGE)
        r = (ROOT / "roadmap" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<a href="/gas/">Open the Gas Fee Calculator</a>', r)

    def test_no_price_data_claims_or_sources(self):
        for rel in FILES:
            src = (ROOT / rel).read_text(encoding="utf-8")
            self.assertNotRegex(src, r"(?i)coingecko|coinmarketcap|\busd\b|dollar|exchange rate")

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
            self.assertNotRegex(txt, r"(?i)\b(should|recommend\w*|best time|cheapest time|hurry|act now|don't miss)\b", )


if __name__ == "__main__":
    unittest.main(verbosity=2)
