#!/usr/bin/env python3
"""Checks for /evm-token-check/. The page may only claim chains the tool has a preset for: PRESETS below is the
`evm-token-check --list-chains` output of solwhalelabs/evm-token-check at commit 4432de9 (version 0.2.0, Base preset
with chain id 8453 and a recorded fixture). Update both together when the tool changes.
Run: python3 tools/test-evm-token-check.py"""
import html, json, re, unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "evm-token-check" / "index.html").read_text(encoding="utf-8")
URL = "https://solwhalelabs.com/evm-token-check/"
PRESETS = {"ethereum": "1", "bsc": "56", "flow": "747", "flow-testnet": "545", "avalanche": "43114",
           "avalanche-fuji": "43113", "taiko": "167000", "sonic": "146", "base": "8453", "base-sepolia": "84532",
           "arbitrum": "42161", "arbitrum-sepolia": "421614", "optimism": "10", "optimism-sepolia": "11155420",
           "robinhood": "4663", "robinhood-testnet": "46630"}
BANNED = re.compile(r"\b(free|public|beta|AI agents?|internal|private|exclusive|insider|coming soon|proprietary|safe|safety|verified|guarantee\w*|audit\w*|profit\w*|no guarantee|not a full audit)\b", re.I)


def main_text():
    m = PAGE.split('<main id="main">', 1)[1].split("</main>", 1)[0]
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", m)))


class EvmTokenCheck(unittest.TestCase):
    def test_head(self):
        title = re.search(r"<title>(.*?)</title>", PAGE).group(1)
        self.assertLessEqual(len(title), 60)
        self.assertEqual(len(re.findall(r"<h1\b", PAGE)), 1)
        self.assertIn('<link rel="canonical" href="%s">' % URL, PAGE)
        self.assertIn('<meta property="og:url" content="%s">' % URL, PAGE)
        desc = re.search(r'<meta name="description" content="([^"]*)"', PAGE).group(1)
        self.assertTrue(110 <= len(desc) <= 160, len(desc))
        self.assertNotIn("noindex", PAGE)

    def test_presets_listed_exactly(self):
        rows = dict(re.findall(r"<tr><td>[^<]+</td><td><code>([a-z-]+)</code></td><td>(\d+)</td></tr>", PAGE))
        self.assertEqual(rows, PRESETS)

    def test_base_claim_matches_a_preset(self):
        self.assertIn("<code>base</code>", PAGE)
        self.assertIn("8453", PAGE)
        self.assertIn("--chain base", PAGE)
        self.assertNotIn("stock", main_text().lower())   # the stock-token report is not described here (open question for Safety)

    def test_json_ld(self):
        g = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', PAGE, re.S).group(1))["@graph"]
        app = [n for n in g if n["@type"] == "SoftwareApplication"]
        self.assertEqual(len(app), 1)
        self.assertEqual(app[0]["softwareVersion"], "0.2.0")
        for n in g:
            for k in ("offers", "aggregateRating", "review"):
                self.assertNotIn(k, n)

    def test_read_only_methods_listed(self):
        for m in ("eth_chainId", "eth_getCode", "eth_call", "eth_getStorageAt", "eth_blockNumber", "eth_getLogs"):
            self.assertIn("<code>%s</code>" % m, PAGE)
        self.assertIn("does not rate the contract or issue a verdict", main_text())

    def test_copy_rules(self):
        meta = " ".join(re.findall(r'<meta (?:name|property)="(?:description|og:description|twitter:description|og:title|twitter:title)" content="([^"]*)"', PAGE))
        for s in (main_text(), meta):
            self.assertIsNone(BANNED.search(s), BANNED.search(s) and BANNED.search(s).group(0))
        self.assertNotIn("financial advice", main_text().lower())
        self.assertNotIn("gmail", PAGE.lower())
        self.assertFalse(leak_ids.found(PAGE, ("bot_name",)))

    def test_in_sitemap_and_linked(self):
        self.assertIn("<loc>%s</loc>" % URL, (ROOT / "sitemap.xml").read_text(encoding="utf-8"))
        for rel in ("index.html", "tools/index.html", "products/index.html"):
            self.assertIn('href="/evm-token-check/"', (ROOT / rel).read_text(encoding="utf-8"), rel)


if __name__ == "__main__":
    unittest.main()
