#!/usr/bin/env python3
"""Checks for the first-party article pages under /news/<slug>/: self canonical, one h1, Article JSON-LD, sitemap entry,
link from /news/, link back to the Hashnode original, the single footer disclaimer, no personal identifiers.
Run: python3 tools/test-news-articles.py"""
import json, re, unittest
from datetime import datetime
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
SITEMAP = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
NEWS = (ROOT / "news" / "index.html").read_text(encoding="utf-8")
PAGES = sorted(p for p in (ROOT / "news").glob("*/index.html"))


class Articles(unittest.TestCase):
    def test_there_are_articles(self):
        self.assertGreaterEqual(len(PAGES), 1)

    def test_each_article(self):
        for p in PAGES:
            t = p.read_text(encoding="utf-8")
            slug = p.parent.name
            url = "https://solwhalelabs.com/news/%s/" % slug
            self.assertIn('<link rel="canonical" href="%s">' % url, t, slug)
            self.assertIn('<meta property="og:url" content="%s">' % url, t, slug)
            self.assertIn('<meta property="og:type" content="article">', t, slug)
            self.assertEqual(len(re.findall(r"<h1\b", t)), 1, slug)
            self.assertNotIn("noindex", t, slug)
            self.assertIn("<loc>%s</loc>" % url, SITEMAP, slug)
            self.assertIn('<a href="/news/%s/">' % slug, NEWS, slug)
            self.assertEqual(len(re.findall(r"not financial advice", t, re.I)), 1, slug)   # the footer line only
            low = t.lower()
            self.assertNotIn("gmail", low)
            self.assertFalse(leak_ids.found(low, ("bot_name",)), slug)
            self.assertIn("rel=\"noopener noreferrer\">Hashnode</a>", t, slug)
            for m in re.finditer(r'<a href="(https?://[^"]+)"([^>]*)>', t.split('<main id="main">', 1)[1]):
                if "solwhalelabs.com" not in m.group(1).split("/")[2]:
                    self.assertIn("noopener", m.group(2), (slug, m.group(1)))
            levels = [int(x) for x in re.findall(r"<h([1-6])\b", t.split('<main id="main">', 1)[1])]
            for a, b in zip(levels, levels[1:]):
                self.assertLessEqual(b - a, 1, slug)

    def test_article_json_ld(self):
        for p in PAGES:
            t = p.read_text(encoding="utf-8")
            g = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', t, re.S).group(1))["@graph"]
            art = [n for n in g if n["@type"] == "Article"]
            self.assertEqual(len(art), 1, p)
            a = art[0]
            h1 = re.search(r"<h1[^>]*>(.*?)</h1>", t, re.S).group(1)
            self.assertEqual(a["headline"].replace("&", "&amp;").replace("'", "&#x27;"), h1)
            for k in ("description", "datePublished", "dateModified", "author", "publisher", "image", "mainEntityOfPage"):
                self.assertIn(k, a, (p, k))
            datetime.strptime(a["datePublished"], "%Y-%m-%dT%H:%M:%SZ")
            self.assertEqual(a["mainEntityOfPage"]["@id"], a["url"])
            self.assertNotIn("aggregateRating", a)
            self.assertIn("BreadcrumbList", [n["@type"] for n in g])

    def test_news_index_items_are_in_date_order(self):
        sec = NEWS.split('news-onsite">', 1)[1].split("</ol>", 1)[0]
        days = re.findall(r'<time datetime="(\d{4}-\d\d-\d\d)">', sec)
        self.assertEqual(days, sorted(days, reverse=True))
        self.assertEqual(len(days), len(PAGES))


if __name__ == "__main__":
    unittest.main()
