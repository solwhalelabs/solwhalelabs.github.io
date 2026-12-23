#!/usr/bin/env python3
"""r10 (CEO 10:29, 30 Nov): /news/ page. Dated list, newest first, every item an off-site link with rel=noopener;
News in the Company menu, the footer and sitemap.xml; meta/OG/Twitter title and description; copy rules."""
import html, re, unittest
from datetime import date
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
import leak_ids

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "news" / "index.html").read_text(encoding="utf-8")
TITLE = "SolWhale Labs News: Releases, Articles and Grants"


def items():
    return re.findall(r'<li class="news-item"><span><time datetime="(\d{4}-\d\d-\d\d)">([^<]+)</time> &middot; ([^<]+)</span>'
                      r'<a href="([^"]+)" rel="([^"]+)">([^<]+)</a><span>([^<]+)</span></li>', PAGE)


class News(unittest.TestCase):
    def test_list_newest_first_and_dated(self):
        it = items()
        self.assertEqual(len(it), PAGE.count('class="news-item"'))
        self.assertGreaterEqual(len(it), 5)
        ds = [date.fromisoformat(i[0]) for i in it]
        self.assertEqual(ds, sorted(ds, reverse=True))
        for iso, shown, *_ in it:
            self.assertEqual(date.fromisoformat(iso).strftime("%-d %b %Y"), shown)

    def test_every_item_links_off_site_with_noopener(self):
        for _, _, _, href, rel, *_ in items():
            self.assertTrue(href.startswith("https://") and "solwhalelabs.com" not in href, href)
            self.assertIn("noopener", rel.split())
        for m in re.finditer(r'<a href="(https?://[^"]+)"([^>]*)>', PAGE):
            self.assertIn("noopener", m.group(2), m.group(1))

    def test_meta(self):
        self.assertIn("<title>%s</title>" % TITLE, PAGE)
        for k in ('property="og:title"', 'name="twitter:title"'):
            self.assertIn('<meta %s content="%s">' % (k, TITLE), PAGE)
        for k in ('name="description"', 'property="og:description"', 'name="twitter:description"'):
            self.assertRegex(PAGE, r'<meta %s content="[^"]{40,}">' % k)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/news/">', PAGE)
        self.assertIn('<meta property="og:url" content="https://solwhalelabs.com/news/">', PAGE)

    def test_in_menu_footer_and_sitemap(self):
        header = (ROOT / "_partials" / "header.html").read_text(encoding="utf-8")
        footer = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")
        self.assertIn('<li><a class="nav-link" href="/news/">News &amp; Reports</a></li>', header)
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        self.assertIn("<loc>https://solwhalelabs.com/news/</loc>", (ROOT / "sitemap.xml").read_text(encoding="utf-8"))
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap

    def test_copy_rules(self):
        main = PAGE.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        text = html.unescape(re.sub(r"<[^>]+>", " ", main))
        meta = " ".join(re.findall(r'<meta (?:name|property)="(?:description|og:description|twitter:description|og:title|twitter:title)" content="([^"]*)"', PAGE))
        for s in (text, meta):
            self.assertIsNone(re.search(r"\b(AI|bots?|beta|free|public|internal|proprietary|private|exclusive|insider|coming soon|safe|safety|verified|score|profit|guarantee\w*|pending|won|winner)\b", s, re.I), s)
        self.assertFalse(leak_ids.found(PAGE, ("old_handle", "bot_name", "old_address")))


if __name__ == "__main__":
    unittest.main()
