#!/usr/bin/env python3
"""Checks for /ecosystem/, /sources/ and /roadmap/. Run: python3 tools/test-eco-pages.py"""
import json, re, unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
SITEMAP = ROOT / "sitemap.xml"
CC_LINES = (
    "Prepared by SolWhale Labs. This review covers the items listed above; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the items listed under What is covered below; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the items listed in the Contract Check terms; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the items listed on the Contract Check page; for a full independent security audit, engage a dedicated audit firm.",
    "Prepared by SolWhale Labs. This review covers the scope listed in this entry; for a full independent security audit, engage a dedicated audit firm.",
)
BANNED = re.compile(
    r"\b(free|public|coming soon|proprietary|insider|exclusive|internal|"
    r"private|in development|safe|safety|safely|profits?|profitable|"
    r"audit(?:s|ed|ing|ors?)?|verified|unverified|beta|mainnet-beta|"
    r"score|guarantee(?:d|s)?|bots?|Helius)\b",
    re.I,
)
CSP_OK = (
    "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; "
    "img-src 'self' data:; font-src 'none'; connect-src 'self' https://cloudflareinsights.com; "
    "frame-src 'none'; manifest-src 'self'; base-uri 'none'; form-action 'none'"
)
PAGES = {
    "ecosystem": ROOT / "ecosystem" / "index.html",
    "sources": ROOT / "sources" / "index.html",
    "roadmap": ROOT / "roadmap" / "index.html",
}


def visible(src):
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)
    s = re.sub(r"(?s)<!--.*?-->", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return s


class EcoPages(unittest.TestCase):
    def setUp(self):
        self.html = {k: p.read_text() for k, p in PAGES.items()}
        self.sitemap = SITEMAP.read_text()

    def test_one_h1_canonical_sitemap_nfa(self):
        for slug, html in self.html.items():
            with self.subTest(slug=slug):
                self.assertEqual(len(re.findall(r"<h1\b", html)), 1)
                canon = f"https://solwhalelabs.com/{slug}/"
                self.assertIn(f'<link rel="canonical" href="{canon}">', html)
                self.assertIn(canon, self.sitemap)
                self.assertNotIn('name="robots" content="noindex"', html)
                self.assertEqual(len(re.findall(r"not financial advice", html, re.I)), 1)
                foot = html[html.find('<footer class="site-footer"'):]
                self.assertIn("Not financial advice.", foot)
                self.assertNotIn("Not financial advice.", html[: html.find('<footer class="site-footer"')])

    def test_csp_and_no_inline_style(self):
        for slug, html in self.html.items():
            with self.subTest(slug=slug):
                csp = re.search(r'Content-Security-Policy" content="([^"]+)"', html).group(1)
                self.assertEqual(csp, CSP_OK)
                self.assertNotIn("unsafe-inline", csp)
                self.assertNotIn("unsafe-eval", csp)
                self.assertIsNone(re.search(r"<style[\s>]", html))
                self.assertIsNone(re.search(r'\sstyle="', html))
                sheets = re.findall(r'<link[^>]+rel="stylesheet"[^>]*>', html)
                hrefs = [re.search(r'href="([^"]+)"', s).group(1) for s in sheets]
                self.assertEqual(hrefs, ["/assets/site.css?v=20261228apps"])

    def test_copy_rules(self):
        for slug, html in self.html.items():
            with self.subTest(slug=slug):
                body = visible(html)
                for line in CC_LINES:
                    body = body.replace(line, " ")
                body = re.sub(r"\bprivate keys?\b", "", body, flags=re.I)
                m = BANNED.search(body)
                self.assertIsNone(m, m and m.group(0))
                self.assertFalse(leak_ids.found(html, ("box_workspace", "box_home")))
                self.assertNotIn("coming soon", html.lower())
                self.assertNotIn("in development", html.lower())

    def test_json_ld_no_ratings(self):
        for slug, html in self.html.items():
            with self.subTest(slug=slug):
                m = re.search(r'<script type="application/ld\+json">(.*?)</script>', html)
                self.assertIsNotNone(m)
                data = json.loads(m.group(1))
                blob = json.dumps(data)
                self.assertNotIn("aggregateRating", blob)
                self.assertNotIn("reviewRating", blob)
                types = {n.get("@type") for n in data["@graph"]}
                self.assertIn("Organization", types)

    def test_ecosystem_official_links_and_limits(self):
        h = self.html["ecosystem"]
        for url in (
            "https://solana.com",
            "https://docs.solana.com",
            "https://www.solana-program.com/docs/token",
            "https://www.solana-program.com/docs/token-2022",
            "https://www.metaplex.com",
            "https://www.circle.com/usdc",
            "https://solanapay.com",
            "https://solscan.io",
        ):
            self.assertIn(f'href="{url}"', h)
            self.assertIn('rel="noopener noreferrer"', h)
        self.assertNotIn("token reports", h)
        self.assertNotIn("whale-alert", h)
        self.assertNotIn("/reports/", h)
        self.assertNotIn("/solwhale-watch-pay/", h)
        self.assertIn("/sources/", h)
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap

    def test_sources_are_honest(self):
        h = self.html["sources"]
        self.assertIn("Solana RPC", h)
        self.assertIn("Raydium AMM v4", h)
        self.assertIn("Solscan", h)
        self.assertIn("USDC on Solana", h)
        self.assertNotIn("Token report", h)
        self.assertNotIn("Wallet report", h)
        self.assertNotIn("/reports/", h)
        self.assertIn("finalized", h)
        self.assertIn("official RPC", h)
        self.assertNotIn("AI review system", h)   # audit-10 P1-4: once on the Contract Check form and once in Terms only
        self.assertIn("does not read prices from a third-party market-data API", h)
        self.assertIn("not an on-chain data product", h)
        self.assertIn("getSlot", h)
        self.assertIn("getBlock", h)
        self.assertNotIn("Helius", h)
        self.assertNotIn("api.mainnet-beta.solana.com", h)
        self.assertNotIn("DexScreener is used", h)

    def test_roadmap_now_vs_next(self):
        h = self.html["roadmap"]
        # Relaunch 30 Nov: Learn and SolWhale Terminal ship live, so both sit under Now and neither under Next.
        parts = re.split(r"<h2[^>]*>(Now|Next|Later)</h2>", h)
        # parts: [pre, 'Now', now_body, 'Next', next_body, 'Later', later_body]
        self.assertEqual(parts[1:6:2], ["Now", "Next", "Later"])
        now, next_, later = parts[2], parts[4], parts[6]
        self.assertIn("Token Check", now)
        self.assertNotIn("SolWhale reports", h)
        self.assertNotIn("/reports/", h)
        self.assertIn("Contract Check", now)
        self.assertIn("guides", now)   # r4: "Learn and guides."
        self.assertIn('<a href="/learn/">', now)
        self.assertNotIn("learning hub", next_.lower())
        self.assertIn("SolWhale Terminal", now)
        self.assertIn('<a href="/terminal/">', now)
        self.assertNotIn("SolWhale Terminal", next_)
        self.assertNotIn("terminal", next_.lower())
        self.assertNotIn("pool coverage", next_)
        self.assertIn("Dust Sweeper", now)
        self.assertIn('<a href="/dust-sweeper/">', now)
        self.assertNotIn("Dust Sweeper</strong>", next_)
        self.assertIn("Wallet Health Check", next_)
        self.assertNotIn("AI review system", h)   # audit-10 P1-4: once on the Contract Check form and once in Terms only
        self.assertIn("These are directions, not dated commitments", h)
        self.assertIn("The code behind our tools is open source", h)   # r4: roadmap rewritten product-first
        self.assertNotIn("our reports and the scanner is open source", h)


if __name__ == "__main__":
    unittest.main(verbosity=2)
