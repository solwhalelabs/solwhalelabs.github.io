#!/usr/bin/env python3
"""Checks for /solana-whale-tracker/ (SolWhale Watch landing page). The report names, prices and wording must match
the live order page https://solwhalelabs.com/solwhale-watch-pay/ (prices are also pinned by that repo's config). Delivery wording is Safety R1; whale alerts are omitted (CEO, 5 Dec 2026).
Run: python3 tools/test-whale-tracker.py"""
import html, json, re, unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "solana-whale-tracker" / "index.html").read_text(encoding="utf-8")
URL = "https://solwhalelabs.com/solana-whale-tracker/"
# name, price in USDC, description: word for word from the order page
REPORTS = [
    ("Wallet report", "5", "One wallet in plain English: balances, recent activity, large moves and who it deals with. Delivered by email."),
    ("Token report", "3", "One token: who can mint or freeze it, its top holders, its age and their recent big moves. Delivered by email."),
]
QUOTES = [
    "A written report on one Solana wallet or token, built from on-chain data and sent by email. Fixed prices in USDC, and you approve the payment in your own wallet.",
    "From Solana itself: accounts, balances and transactions. SOL is priced from on-chain pool reserves and USDC, USDT and PYUSD at $1. Other tokens are listed without a price.",
    "Token reports don't check liquidity locks, sell tests or who the team is. Wallet reports cover the most recent 100 transactions, not the full history.",
    "If your report isn't delivered within 24 hours of your payment confirming, we deliver it or credit you with an extra report of your choice.",
    "Connect only to pay. We never ask for approvals or your recovery phrase, and you approve every payment in your wallet.",
]
BANNED = re.compile(r"\b(free|public|beta|AI agents?|internal|private|exclusive|insider|coming soon|proprietary|safe|safety|verified|guarantee\w*|audit\w*|profit\w*|no guarantee|not a full audit)\b", re.I)


def text_of(s):
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s))).replace("\u2019", "'")


def graph():
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', PAGE, re.S)
    return json.loads(m.group(1))["@graph"]


class WhaleTracker(unittest.TestCase):
    def test_head(self):
        title = re.search(r"<title>(.*?)</title>", PAGE).group(1)
        self.assertEqual(title, "Solana Whale Tracker: SolWhale Watch | SolWhale Labs")
        self.assertLessEqual(len(title), 60)
        self.assertEqual(len(re.findall(r"<h1\b", PAGE)), 1)
        self.assertIn('<link rel="canonical" href="%s">' % URL, PAGE)
        self.assertIn('<meta property="og:url" content="%s">' % URL, PAGE)
        desc = re.search(r'<meta name="description" content="([^"]*)"', PAGE).group(1)
        self.assertTrue(110 <= len(desc) <= 160, len(desc))
        self.assertNotIn("noindex", PAGE)

    def test_reports_match_order_page(self):
        main = text_of(PAGE.split('<main id="main">', 1)[1].split("</main>", 1)[0])
        for name, price, desc in REPORTS:
            self.assertIn(name, main)
            self.assertIn("%s USDC" % price, main)
            self.assertIn(desc, main)
        for q in QUOTES:
            self.assertIn(q, main)

    def test_json_ld(self):
        g = graph()
        types = [n["@type"] for n in g]
        self.assertEqual(types.count("SoftwareApplication"), 1)
        self.assertEqual(types.count("Product"), len(REPORTS))  # wallet and token reports only; no alerts product
        for n in g:
            self.assertNotIn("aggregateRating", n)
            self.assertNotIn("review", n)
            if n["@type"] == "SoftwareApplication":
                self.assertNotIn("offers", n)   # the scanner is not priced on the order page
        prod = {n["name"]: n for n in g if n["@type"] == "Product"}
        for name, price, desc in REPORTS:
            self.assertEqual(prod[name]["description"], desc)
            o = prod[name]["offers"]
            self.assertEqual((o["price"], o["priceCurrency"]), (price + ".00", "USDC"))
            self.assertNotIn("availability", o)

    def test_no_whale_alerts_product(self):
        # No daily sender is live (CEO, 5 Dec 2026). Do not describe alerts as a running service.
        self.assertNotIn("Whale alerts", PAGE)
        self.assertNotIn("one email a day", PAGE.lower())
        self.assertNotIn("daily email", PAGE.lower())
        self.assertNotIn("No auto-renew", PAGE)
        self.assertIn("Without a price there is no size threshold for tokens, so this run lists many small-token moves.", PAGE)
        tools = (ROOT / "tools" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("whale alerts", tools.lower())

    def test_copy_rules(self):

        main = text_of(PAGE.split('<main id="main">', 1)[1].split("</main>", 1)[0])
        meta = " ".join(re.findall(r'<meta (?:name|property)="(?:description|og:description|twitter:description|og:title|twitter:title)" content="([^"]*)"', PAGE))
        for s in (main, meta):
            self.assertIsNone(BANNED.search(s), BANNED.search(s) and BANNED.search(s).group(0))
        self.assertNotIn("financial advice", main.lower())   # the footer carries the one disclaimer
        low = PAGE.lower()
        self.assertNotIn("gmail", low)
        self.assertFalse(leak_ids.found(low, ("bot_name",)))

    def test_in_sitemap_and_linked(self):
        self.assertIn("<loc>%s</loc>" % URL, (ROOT / "sitemap.xml").read_text(encoding="utf-8"))
        for rel in ("index.html", "tools/index.html", "products/index.html"):
            self.assertIn('href="/solana-whale-tracker/"', (ROOT / rel).read_text(encoding="utf-8"), rel)


if __name__ == "__main__":
    unittest.main()
