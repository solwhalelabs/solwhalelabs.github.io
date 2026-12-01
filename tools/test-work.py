#!/usr/bin/env python3
"""/work/ (Our work) and the home "Built in the open" strip. Run: python3 tools/test-work.py"""
import re, struct, unittest
from pathlib import Path
from html import unescape

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "work" / "index.html"
GH = "https://github.com/solwhalelabs/"
# Checked 30 Nov 2026 against api.github.com/users/solwhalelabs/repos: public, not archived, not forks.
LISTED = ["presigil", "sol-token-check", "solwhale-watch", "solana-pay-verify", "solwhale-watch-pay", "solwhale-order-worker",
          "solwhalelabs.github.io", "evm-token-check", "dz-ledger-watch", "autocall", "pm-pyth-resolver", "lowwater-refill", "sealbook", "tabtally"]
# Left out on purpose: forks, the profile README, solwhale-pro (its README still states the old refund and alert
# wording), her-hack-astron-8 (README describes how it was made, against the brand rules), and the image/creator repos.
LEFT_OUT = ["solwhale-pro", "autocall-old-private", "Awesome-Blockchain-Analytics", "awesome-solana-oss",
            "awesome-web3", "her-hack-astron-8", "news-image-20261127", "creator-entries"]
BANNED = re.compile(r"\b(free|public|internal|proprietary|private|exclusive|insider|coming soon|safe|safety|verified|"
                    r"score|profits?|guarantee[ds]?|beta|bots?|AI agents?|awarded|pending|winners?|payouts?)\b", re.I)


def visible(src):
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return unescape(re.sub(r"\s+", " ", s))


def main_of(src):
    return src.split('<main id="main">', 1)[1].split("</main>", 1)[0]


class WorkPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text(encoding="utf-8")
        self.main = main_of(self.html)

    def test_hero_on_this_page_card(self):
        # r5 layout (REPORT-r4): the hero's right half holds an "On this page" card on wide screens.
        self.assertIn('<div class="wrap work-hero">', self.html)
        toc = self.html.split('<nav class="card work-toc"', 1)[1].split("</nav>", 1)[0]
        for sid in ("open-source", "hackathon-and-grant-work", "security-reviews", "contract-reviews"):
            self.assertIn('href="#%s"' % sid, toc)
            self.assertIn('id="%s"' % sid, self.html)

    def test_head_patterns(self):
        h = self.html
        self.assertEqual(len(re.findall(r"<h1\b", h)), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/work/">', h)
        self.assertIn('<meta property="og:url" content="https://solwhalelabs.com/work/">', h)
        self.assertIn('<meta property="og:image" content="https://solwhalelabs.com/og-work.png">', h)
        self.assertIn('<meta name="twitter:image" content="https://solwhalelabs.com/og-work.png">', h)
        self.assertNotIn("noindex", h)
        self.assertIn("<title>Our work | SolWhale Labs</title>", h)
        png = (ROOT / "og-work.png").read_bytes()
        self.assertEqual(png[:8], b"\x89PNG\r\n\x1a\n")
        self.assertEqual(struct.unpack(">II", png[16:24]), (1200, 630))

    def test_sitemap_nav_footer_home(self):
        self.assertEqual((ROOT / "sitemap.xml").read_text().count("<loc>https://solwhalelabs.com/work/</loc>"), 1)
        header = (ROOT / "_partials" / "header.html").read_text()
        footer = (ROOT / "_partials" / "footer.html").read_text()
        self.assertIn('<li><a class="nav-link" href="/work/">Our work</a></li>', header)
        self.assertIn('<li><a href="/work/">Our work</a></li>', footer)
        home = (ROOT / "index.html").read_text()
        strip = home.split('id="built-in-the-open"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<a class="btn btn-outline" href="/work/">See all our work</a>', strip)
        cards = re.findall(r'<a class="x-card" href="([^"]+)"', strip)
        self.assertTrue(3 <= len(cards) <= 4, cards)
        for c in cards:
            if c == "/presigil/":   # r12 (CEO 16:15): the home strip links the Presigil page, which links the repo
                continue
            self.assertIn(c[len(GH):], LISTED, c)
        self.assertIn("/presigil/", cards)

    def test_links_are_our_repos_or_site_paths(self):
        hrefs = re.findall(r'href="([^"]+)"', self.main)
        self.assertTrue(hrefs)
        for h in hrefs:
            ok = h.startswith("/") and not h.startswith("//") or h == "https://github.com/solwhalelabs" or \
                (h.startswith("#") and ('id="%s"' % h[1:]) in self.html) or \
                (h.startswith(GH) and h[len(GH):] in LISTED)
            self.assertTrue(ok, h)
        for repo in LISTED:
            self.assertEqual(self.main.count('href="%s%s"' % (GH, repo)), 1, repo)
        for repo in LEFT_OUT:
            self.assertNotIn(GH + repo + '"', self.html, repo)
        for h in re.findall(r'href="(/[^"#]*)', self.main):
            p = ROOT / h.lstrip("/") / "index.html" if h.endswith("/") else ROOT / h.lstrip("/")
            self.assertTrue(p.exists() or h.startswith("/sol-token-check/") or h.startswith("/solwhale-watch-pay/"), h)

    def test_groups_and_copy(self):
        for gid in ("open-source", "hackathon-and-grant-work", "security-reviews", "contract-reviews"):
            self.assertIn('id="%s"' % gid, self.main)
        text = visible(self.main)
        m = BANNED.search(text)
        self.assertIsNone(m, m and m.group(0))
        for bad in ("github.com/" + "sks" + "1578", "gmail", "grok" + "bot", "58av" + "4qa1", "/workspace/", "/home/box"):
            self.assertNotIn(bad.lower(), self.html.lower(), bad)
        self.assertIn('href="/how-we-built-it/"', self.main)
        self.assertIn('href="/contract-check/registry/"', self.main)
        self.assertIn('href="/contract-check/sample-report/"', self.main)
        self.assertIn('href="/request/"', self.main)
        # Counts are recomputed from the GitHub API each round (method in relaunch-notes); only the shape is checked.
        self.assertRegex(text, r"\b[1-9]\d* repositories open on GitHub, with [1-9]\d* commits, as of [1-9]\d? [A-Z][a-z]{2} 20\d\d\.")
        self.assertRegex(text, r"We have submitted [1-9]\d* grant applications")
        rows = re.findall(r"<li><strong>[^<]+</strong> <span class=\"muted\">\(\d+ Nov 2026\)</span><br>Scope: ", self.main)
        self.assertEqual(len(rows), 6)
        self.assertEqual(text.count("Result: no reportable issues in scope."), 6)
        self.assertNotIn("Informal", text)
        self.assertNotIn("No findings filed", text)


if __name__ == "__main__":
    unittest.main()
