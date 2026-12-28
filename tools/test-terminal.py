#!/usr/bin/env python3
"""Checks for /terminal/. Run: python3 tools/test-terminal.py"""
import json, re, unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "terminal" / "index.html"
APP = ROOT / "terminal" / "app.js"
SITEMAP = ROOT / "sitemap.xml"
URL = "https://solana-rpc.publicnode.com"
BANNED = re.compile(
    r"\b(free|public|coming soon|proprietary|insider|exclusive|internal|"
    r"private|in development|safe|safety|safely|profits?|profitable|"
    r"audit(?:s|ed|ing|ors?)?|verified|unverified|beta|mainnet-beta|"
    r"score|guarantee(?:d|s)?|bots?|Helius|risk rating)\b",
    re.I,
)
CSP_OK = (
    "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; "
    "img-src 'self' data:; font-src 'none'; "
    f"connect-src 'self' {URL} https://cloudflareinsights.com; "
    "frame-src 'none'; manifest-src 'self'; base-uri 'none'; form-action 'none'"
)


def visible(src):
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)
    s = re.sub(r"(?s)<!--.*?-->", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return s


class TerminalPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text()
        self.js = APP.read_text()

    def test_one_h1_canonical_sitemap_nfa(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/terminal/">', self.html)
        self.assertIn("https://solwhalelabs.com/terminal/", SITEMAP.read_text())
        self.assertNotIn('name="robots" content="noindex"', self.html)
        self.assertEqual(len(re.findall(r"not financial advice", self.html, re.I)), 1)
        foot = self.html[self.html.find('<footer class="site-footer"'):]
        self.assertIn("Not financial advice.", foot)

    def test_csp_publicnode_only(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertEqual(csp, CSP_OK)
        self.assertNotIn("unsafe-inline", csp)
        self.assertNotIn("unsafe-eval", csp)
        self.assertEqual(csp.count("https://"), 3)
        sheets = re.findall(r'<link[^>]+rel="stylesheet"[^>]*>', self.html)
        hrefs = [re.search(r'href="([^"]+)"', s).group(1) for s in sheets]
        self.assertEqual(hrefs, ["/assets/site.css?v=20261228stripe2", "/assets/terminal/terminal.css?v=tm1", "/assets/footer-unified.css?v=20261228osa"])
        self.assertIsNone(re.search(r"<style[\s>]", self.html))
        self.assertIsNone(re.search(r'\sstyle="', self.html))
        self.assertIn('src="/terminal/app.js?v=tm1"', self.html)

    def test_url_not_in_visible_copy(self):
        title = re.search(r"<title>([^<]+)</title>", self.html).group(1)
        desc = re.search(r'<meta name="description" content="([^"]+)"', self.html).group(1)
        alts = re.findall(r'\balt="([^"]*)"', self.html)
        for text in [title, desc, visible(self.html), *alts]:
            self.assertNotIn("mainnet-beta", text.lower())
            self.assertNotIn(URL, text)
            self.assertIsNone(re.search(r"\bbeta\b", text, re.I), text[:80])

    def test_exact_method_line(self):
        method = "Solana on-chain data, read via Solana RPC"
        self.assertIn(method, self.html)
        desc = re.search(r'<meta name="description" content="([^"]+)"', self.html).group(1)
        og = re.search(r'<meta property="og:description" content="([^"]+)"', self.html).group(1)
        tw = re.search(r'<meta name="twitter:description" content="([^"]+)"', self.html).group(1)
        for text in (desc, og, tw):
            self.assertIn(method, text)
        # audit-10 r2 P2-3: provider named on /privacy/#lookups, linked from the page; no PublicNode/RPC in the body.
        self.assertIn('id="term-privacy"><a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', self.html)
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        self.assertNotIn("PublicNode", main)
        self.assertNotIn("The RPC", self.js)
        self.assertNotIn("api.mainnet-beta.solana.com", self.html)
        self.assertNotIn("api.mainnet-beta.solana.com", self.js)

    def test_copy_rules(self):

        body = visible(self.html)
        m = BANNED.search(body)
        self.assertIsNone(m, m and m.group(0))
        self.assertFalse(leak_ids.found(self.html, ("box_workspace",)))
        self.assertNotIn("coming soon", self.html.lower())
        self.assertNotIn("risk rating", self.html.lower())
        self.assertNotIn("score", self.html.lower())

    def test_read_only_no_wallet_connect(self):
        js = self.js
        self.assertIn('var RPC = "%s";' % URL, js)
        self.assertIn("getAccountInfo: true", js)
        self.assertIn("READ_METHODS", js)
        for bad in (
            "signTransaction",
            "sendTransaction",
            "requestAirdrop",
            "window.solana",
            "connectWallet",
            "Connect wallet",
            "connect a wallet",
        ):
            self.assertNotIn(bad, js)
        self.assertNotIn("risk rating", js.lower())
        self.assertNotIn("score", js.lower())
        self.assertIn("rpc-refused", js)
        self.assertIn("the lookup never connects a wallet or asks it to sign", self.html.lower())

    def test_json_ld_no_ratings(self):
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html)
        self.assertIsNotNone(m)
        data = json.loads(m.group(1))
        blob = json.dumps(data)
        self.assertNotIn("aggregateRating", blob)
        types = {n.get("@type") for n in data["@graph"]}
        self.assertIn("Organization", types)

    def test_reduced_motion_reveal_and_examples(self):
        self.assertRegex(self.js, r"function reveal\s*\(")
        self.assertIn('matchMedia("(prefers-reduced-motion: reduce)")', self.js)
        self.assertRegex(self.js, r'behavior:\s*calm\s*\?\s*"auto"\s*:\s*"smooth"')
        css = (ROOT / "assets" / "terminal" / "terminal.css").read_text(encoding="utf-8")
        parts = css.split("@media (prefers-reduced-motion: no-preference)")
        self.assertEqual(len(parts), 2)
        self.assertNotIn("@keyframes", parts[0])
        self.assertIn("@keyframes term-rise", parts[1])
        self.assertIn(".term-try .btn:last-of-type:nth-of-type(odd)", css)
        self.assertIn('data-try="So11111111111111111111111111111111111111112"', self.html)
        self.assertIn('data-try="JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"', self.html)
        self.assertIn('data-try="675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8"', self.html)
        self.assertNotIn("EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H", self.html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
