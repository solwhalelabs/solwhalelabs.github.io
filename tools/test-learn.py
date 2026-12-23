#!/usr/bin/env python3
"""Checks for the /learn/ index and topic pages. Run: python3 tools/test-learn.py"""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEARN = ROOT / "learn"
SITEMAP = ROOT / "sitemap.xml"
HEADER = ROOT / "_partials" / "header.html"
FOOTER = ROOT / "_partials" / "footer.html"
QUIZ_JS = ROOT / "assets" / "learn-quiz.js"
CSS = ROOT / "assets" / "site.css"

# Category ids used on the index; topic slugs must not collide (FORMAT.md).
CATEGORIES = {
    "wallets-keys",
    "solana-basics",
    "tokens",
    "reading-the-chain",
    "common-traps",
}


def topic_dirs():
    return sorted(p for p in LEARN.iterdir() if p.is_dir() and (p / "index.html").is_file())


class LearnHub(unittest.TestCase):
    def setUp(self):
        self.index = (LEARN / "index.html").read_text()
        self.sitemap = SITEMAP.read_text()
        self.topics = topic_dirs()

    def test_index_exists_and_is_in_sitemap(self):
        self.assertTrue((LEARN / "index.html").is_file())
        self.assertEqual(len(re.findall(r"<h1\b", self.index)), 1)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/learn/">', self.index)
        self.assertIn("https://solwhalelabs.com/learn/", self.sitemap)
        self.assertNotIn('name="robots" content="noindex"', self.index)

    def test_enough_topics(self):
        self.assertGreaterEqual(len(self.topics), 25, "batch 1 needs 25+ topic pages")

    def test_nav_and_footer_point_at_learn(self):
        self.assertIn('href="/tools/"', HEADER.read_text())
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        pass  # 2.0 rebrand (23 Dec): link removed from global footer/home

    def test_css_and_quiz_script_exist(self):
        css = CSS.read_text()
        self.assertIn("Learn hub (batch 1)", css)
        self.assertIn(".learn-grid", css)
        self.assertIn(".learn-quiz", css)
        js = QUIZ_JS.read_text()
        self.assertIn("learn-quiz", js)
        self.assertNotRegex(js, r"\blocalStorage\b")
        self.assertNotRegex(js, r"\bfetch\s*\(")
        self.assertNotIn("http://", js)
        self.assertNotIn("https://", js)

    def test_each_topic_page(self):
        slugs = []
        for d in self.topics:
            slug = d.name
            slugs.append(slug)
            html = (d / "index.html").read_text()
            with self.subTest(slug=slug):
                self.assertEqual(len(re.findall(r"<h1\b", html)), 1)
                canon = "https://solwhalelabs.com/learn/%s/" % slug
                self.assertIn('<link rel="canonical" href="%s">' % canon, html)
                self.assertIn(canon, self.sitemap)
                self.assertIn('src="/assets/learn-quiz.js"', html)
                self.assertIn('class="learn-quiz"', html)
                items = re.findall(r'class="learn-quiz-item"[^>]*data-answer="(\d+)"', html)
                self.assertTrue(3 <= len(items) <= 5, "%s quiz count %d" % (slug, len(items)))
                # each question has 3-5 choices and a valid answer index
                blocks = re.findall(
                    r'<li class="learn-quiz-item" data-answer="(\d+)">(.*?)</li>',
                    html,
                    re.S,
                )
                self.assertEqual(len(blocks), len(items))
                for ans, block in blocks:
                    n = len(re.findall(r'class="learn-quiz-choice"', block))
                    self.assertTrue(3 <= n <= 5, "%s choices %d" % (slug, n))
                    self.assertLess(int(ans), n)
                    self.assertGreaterEqual(int(ans), 0)
                csp = re.search(r'Content-Security-Policy" content="([^"]+)"', html).group(1)
                for bad in ("unsafe-inline", "unsafe-eval"):
                    self.assertNotIn(bad, csp)
                self.assertIn("script-src 'self'", csp)
                self.assertNotIn("<script>", html.replace('<script src="/assets/nav.js"></script>', "")
                                               .replace('<script src="/assets/wallet.js" defer></script>', "")
                                               .replace('<script src="/assets/learn-quiz.js" defer></script>', ""))
                self.assertNotIn('name="robots" content="noindex"', html)
                # index card exists
                self.assertIn('href="/learn/%s/"' % slug, self.index)
                self.assertNotIn(slug, CATEGORIES)
        self.assertEqual(len(slugs), len(set(slugs)))

    def test_index_csp_strict(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.index).group(1)
        for bad in ("unsafe-inline", "unsafe-eval"):
            self.assertNotIn(bad, csp)


    def test_json_ld_on_every_learn_page(self):
        pages = [LEARN / "index.html"] + [d / "index.html" for d in self.topics]
        self.assertGreaterEqual(len(pages), 26)
        for path in pages:
            html = path.read_text()
            with self.subTest(page=str(path.relative_to(ROOT))):
                blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
                self.assertEqual(len(blocks), 1, "expected one JSON-LD block")
                data = json.loads(blocks[0])
                types = [node.get("@type") for node in data["@graph"]]
                self.assertIn("Organization", types)
                self.assertIn("WebPage", types)
                self.assertNotIn("aggregateRating", blocks[0])
                self.assertNotIn("ratingValue", blocks[0])
                canon = re.search(r'<link rel="canonical" href="([^"]+)"', html).group(1)
                page = next(n for n in data["@graph"] if n.get("@type") == "WebPage")
                self.assertEqual(page["url"], canon)

    def test_old_rent_figure_gone(self):
        for path in [LEARN / "index.html"] + [d / "index.html" for d in self.topics]:
            text = path.read_text()
            self.assertNotIn("0.00203928", text, path)
        self.assertNotIn("0.00203928", (ROOT / "tools" / "build-learn.py").read_text())

    def test_confirmed_matches_current_docs(self):
        html = (LEARN / "confirmed-vs-finalized" / "index.html").read_text()
        self.assertNotIn("not yet rooted", html)
        self.assertNotIn("fail to become finalized", html)
        self.assertIn("same block as finalized", html)
        self.assertIn("https://solana.com/docs/rpc", html)
        self.assertIn("finalized on-chain", html)


if __name__ == "__main__":
    raise SystemExit(unittest.main())
