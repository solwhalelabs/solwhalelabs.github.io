#!/usr/bin/env python3
"""audit-10 fixes (CEO decisions, 29 Nov 2026): socials and meta on every page, one disclaimer line on the
Contract Check form and one in Terms, AutoCall out of the nav and footer, the sweeper first in the shared copy,
per-page OG images, /security-reviews/ unlisted, 404 without a canonical, heading order.
Run: python3 tools/test-audit10.py   (standard library only)"""
import os, re, struct, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINE = "Prepared by SolWhale Labs. This review covers the items listed above; for a full independent security audit, engage a dedicated audit firm."
LINE_TERMS = "Prepared by SolWhale Labs. This review covers the items listed under What is covered below; for a full independent security audit, engage a dedicated audit firm."
LINE_PAGE = "Prepared by SolWhale Labs. This review covers the items listed on the Contract Check page; for a full independent security audit, engage a dedicated audit firm."
LINE_ENTRY = "Prepared by SolWhale Labs. This review covers the scope listed in this entry; for a full independent security audit, engage a dedicated audit firm."
REDDIT = "https://www.reddit.com/user/SolWhaleLabs/"
SKIP = ("autocall/app/", "_partials/")


def pages():
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if not x.startswith(".") and x not in ("node_modules",)]
        for f in files:
            if f.endswith(".html"):
                p = Path(d) / f; rel = p.relative_to(ROOT).as_posix()
                t = p.read_text(encoding="utf-8")
                if any(rel.startswith(s) for s in SKIP) or 'content="redirect"' in t or 'name="twitter:card"' not in t:
                    continue
                yield rel, t


class Audit10(unittest.TestCase):
    def test_social_meta_on_every_page(self):
        n = 0
        for rel, t in pages():
            n += 1
            self.assertIn('<meta name="twitter:site" content="@solwhalelabs">', t, rel)
            self.assertIn('<meta name="twitter:creator" content="@solwhalelabs">', t, rel)
            self.assertRegex(t, r'<meta property="og:image:alt" content="[^"]{20,}">', rel)
            self.assertRegex(t, r'<meta name="twitter:image:alt" content="[^"]{20,}">', rel)
            img = re.search(r'<meta property="og:image" content="https://solwhalelabs.com/([^"]+)">', t).group(1)
            self.assertEqual(img, re.search(r'<meta name="twitter:image" content="https://solwhalelabs.com/([^"]+)">', t).group(1), rel)
            self.assertTrue((ROOT / img).is_file(), (rel, img))
            for same in re.findall(r'"sameAs":\[([^\]]*)\]', t):
                self.assertNotIn(REDDIT, same, rel)
                self.assertIn("https://github.com/solwhalelabs", same, rel)
                self.assertIn("https://x.com/solwhalelabs", same, rel)
                self.assertIn("https://t.me/solwhalelabs_news", same, rel)
                self.assertIn("https://www.instagram.com/solwhalelabs/", same, rel)
            self.assertNotIn(REDDIT, t, rel)
        self.assertGreater(n, 50)

    def test_og_images_1200x630_with_text(self):
        expect = {"index.html": "assets/og/home.png", "tools/index.html": "assets/og/tools.png",
                  "contract-check/index.html": "assets/og/contract-check.png",
                  "gas/index.html": "assets/og/gas.png"}
        for rel, img in expect.items():
            self.assertIn('content="https://solwhalelabs.com/%s"' % img, (ROOT / rel).read_text(), rel)
        for img in ["og.png"] + ["assets/og/%s.png" % n for n in (
                "dust-sweeper", "token-check", "reports", "contract-check", "order", "tools", "check",
                "home", "gas", "post-checker", "evm-token-check", "health-check",
                "solana-whale-tracker", "terminal")]:
            b = (ROOT / img).read_bytes()
            self.assertEqual(struct.unpack(">II", b[16:24]), (1200, 630), img)
            self.assertLess(len(b), 120_000, img)

    def test_footer_follow_and_contact(self):
        f = (ROOT / "_partials" / "footer.html").read_text()
        follow = f.split("<h2>Follow</h2>", 1)[1].split("</div>", 1)[0]
        self.assertEqual(re.findall(r'href="([^"]+)"', follow), ["https://x.com/solwhalelabs", "https://github.com/solwhalelabs", "https://www.youtube.com/@solwhalelabs", "https://t.me/solwhalelabs_news", "https://www.instagram.com/solwhalelabs/", "https://solwhalelabs.gumroad.com/", "https://medium.com/@solwhalelabs", "https://solwhalelabs.hashnode.dev/", "https://dev.to/solwhalelabs", "https://superteam.fun/earn/t/solwhalelabs", "https://devpost.com/solwhalelabs", "https://dao.rocketpool.net/u/solwhalelabs", "mailto:hello@solwhalelabs.com"])
        self.assertNotIn(REDDIT, f)
        self.assertIn("Solana tools and written smart contract reviews: get back SOL from empty token accounts, check any token, and request a Contract Check. SolWhale Labs has no token.", f)
        c = (ROOT / "contact" / "index.html").read_text()
        for s in ("mailto:hello@solwhalelabs.com", "mailto:support@solwhalelabs.com", 'href="https://github.com/solwhalelabs"'):
            self.assertIn(s, c)
        self.assertNotIn(REDDIT, c)
        self.assertNotIn(">Reddit<", c)

    def test_autocall_only_from_tools(self):
        for part in ("header", "footer"):
            self.assertNotIn("/autocall/", (ROOT / "_partials" / ("%s.html" % part)).read_text(), part)
        self.assertNotIn("devnet demo", (ROOT / "_partials" / "header.html").read_text())
        # audit-10 r2 P1-2, amended by CEO 5 Dec 2026: the /work/ AutoCall card is the only page linking AutoCall;
        # no nav, header, footer or sitemap entry.
        linking = [rel for rel, t in pages() if "/autocall/" in t and not rel.startswith("autocall/")]
        self.assertEqual(linking, ["work/index.html"])
        self.assertNotIn("/autocall/", (ROOT / "sitemap.xml").read_text())

    def test_third_party_rpc_disclosed(self):
        # audit-10 r2 honesty guard: tool pages drop the provider name, so /privacy/#lookups names it plainly.
        priv = (ROOT / "privacy" / "index.html").read_text()
        sec = priv[priv.index('id="lookups"'):priv.index("<h2>Orders and requests</h2>")]
        for tool in ("Token Check", "Dust Sweeper", "SolWhale Terminal", "Crypto post checker"):
            self.assertIn(tool, sec)
        self.assertGreaterEqual(sec.count("PublicNode"), 3)
        self.assertIn("third-party", sec)
        self.assertIn("can see your IP address", sec)
        for rel in ("index.html", "terminal/index.html", "post-checker/index.html", "dust-sweeper/index.html"):
            self.assertIn('href="/privacy/#lookups">Where lookups go</a>', (ROOT / rel).read_text(), rel)

    def test_lookups_anchor_is_the_paragraph(self):
        # CEO r3 (a): #lookups is the "Where lookups go" paragraph itself, once, not a heading.
        priv = (ROOT / "privacy" / "index.html").read_text()
        self.assertEqual(priv.count('id="lookups"'), 1)
        self.assertIn('<p id="lookups"><strong>Where lookups go.</strong> Our read-only tools ask a Solana RPC node', priv)
        self.assertNotIn('<h2 id="lookups"', priv)
        self.assertIn("<h2>Browsing the site</h2>", priv)
        self.assertIn(".prose p[id] { scroll-margin-top: 96px; }", (ROOT / "assets" / "site.css").read_text())
        # Every link to the anchor uses the same root-relative href.
        for rel, t in pages():
            for m in re.findall(r'href="([^"]*#lookups)"', t):
                self.assertEqual(m, "/privacy/#lookups", rel)

    def test_dust_sweeper_lookups_links(self):
        # Safety r3 F1: below Scan my wallet (hero) and below the address box, outside any <details>.
        html = (ROOT / "dust-sweeper" / "index.html").read_text()
        link = '<a class="tap" href="/privacy/#lookups">Where lookups go</a>'
        go, ro = html.index('id="ds-hero-go"'), html.index('id="ds-readonly"')
        self.assertTrue(go < ro and link in html[ro:html.index("</p>", ro)])
        box, msg = html.index('id="ds-preview"'), html.index('id="ds-addr-msg"')
        lk = html.index('<p class="fine ds-lookups" id="ds-lookups">' + link + '</p>')
        self.assertTrue(box < msg < lk < html.index('<details class="ds-options"'))
        for d in re.findall(r"<details[\s\S]*?</details>", html):
            self.assertNotIn('id="ds-lookups"', d)
            self.assertNotIn('id="ds-readonly"', d)

    def test_noindex_on_unlisted_pages(self):
        # Safety r3 F4: every page left out of the sitemap carries robots noindex (AutoCall included).
        sm = (ROOT / "sitemap.xml").read_text()
        locs = set(re.findall(r"<loc>https://solwhalelabs.com(/[^<]*)</loc>", sm))
        for rel, t in pages():
            url = "/" + (rel[: -len("index.html")] if rel.endswith("index.html") else rel)
            if url not in locs:
                self.assertIn('<meta name="robots" content="noindex">', t, rel)
        self.assertIn('<meta name="robots" content="noindex">', (ROOT / "autocall" / "index.html").read_text())
        self.assertIn('<meta name="robots" content="noindex">', (ROOT / "security-reviews" / "index.html").read_text())

    def test_one_disclaimer_on_the_form_and_one_in_terms(self):
        # CEO 4 Dec: the prepared-by line is adapted to each page; "AI review system" is gone.
        self.assertEqual([rel for rel, t in pages() if "AI review system" in t], [])
        expected = {
            "contract-check/index.html": LINE,
            "terms/index.html": LINE_TERMS,
            "contract-check/process/index.html": LINE_PAGE,
            "contract-check/sample-report/index.html": LINE_PAGE,
            "contract-check/registry/index.html": LINE_ENTRY,
        }
        self.assertEqual({rel: t.count(expected[rel]) for rel, t in pages() if rel in expected},
                         {rel: 1 for rel in expected})
        # No page carries a prepared-by variant that does not belong on it.
        all_lines = (LINE, LINE_TERMS, LINE_PAGE, LINE_ENTRY)
        for rel, t in pages():
            if rel in expected:
                for other in all_lines:
                    if other != expected[rel]:
                        self.assertNotIn(other, t, rel)
            else:
                for line in all_lines:
                    self.assertNotIn(line, t, rel)
        self.assertIn("<li>%s</li>" % LINE, (ROOT / "contract-check" / "index.html").read_text())
        self.assertIn("<p>%s</p>" % LINE_TERMS, (ROOT / "terms" / "index.html").read_text())

    def test_sweeper_leads(self):
        h = (ROOT / "_partials" / "header.html").read_text()
        self.assertIn('<a class="btn btn-light nav-cta" href="/dust-sweeper/">Scan my wallet</a>', h)
        self.assertIn('"description": "Paste a wallet, token, program or transaction on Solana, Base, Ethereum or Robinhood Chain and get a risk result. Dust Sweeper gets back SOL from empty token accounts for a 5% fee on the rent returned."', (ROOT / "manifest.webmanifest").read_text())
        t = (ROOT / "tools" / "index.html").read_text()
        self.assertIn("<h1>Solana tools. No account needed.</h1>", t)
        self.assertIn("<title>Solana Tools: Dust Sweeper and Token Check | SolWhale Labs</title>", t)
        tools_desc = "The Dust Sweeper gets SOL back from empty token accounts. A 5% service fee is taken from recovered SOL, shown before you sign. Token Check reads on-chain facts."
        self.assertIn('<meta name="description" content="%s">' % tools_desc, t)
        self.assertIn('<meta property="og:description" content="%s">' % tools_desc, t)
        self.assertIn('<meta name="twitter:description" content="%s">' % tools_desc, t)
        self.assertIn('"description":"%s"' % tools_desc, t)
        self.assertLess(t.index(">Dust Sweeper</h2>"), t.index(">Token Check</h2>"))
        nf = (ROOT / "404.html").read_text()
        self.assertIn('<a class="btn btn-primary" href="/dust-sweeper/">Scan my wallet</a>', nf)
        self.assertNotIn('rel="canonical"', nf)
        self.assertIn('content="noindex', nf)

    def test_heading_order(self):
        for rel in ("contact/index.html", "services/index.html", "tools/index.html"):
            main = (ROOT / rel).read_text().split('<main id="main">', 1)[1].split("</main>", 1)[0]
            levels = [int(x) for x in re.findall(r"<h([1-6])\b", main)]
            for a, b in zip(levels, levels[1:]):
                self.assertLessEqual(b - a, 1, rel)

    def test_titles_and_descriptions(self):
        for rel, t in pages():
            title = re.search(r"<title>(.*?)</title>", t, re.S).group(1)
            desc = re.search(r'<meta name="description" content="([^"]*)"', t).group(1)
            self.assertLessEqual(len(title.replace("&#x27;", "'").replace("&amp;", "&")), 62, rel)
            self.assertLessEqual(len(desc.replace("&#x27;", "'").replace("&amp;", "&")), 160, rel)

    def test_security_reviews_unlisted(self):
        self.assertNotIn("/security-reviews/", (ROOT / "sitemap.xml").read_text())


if __name__ == "__main__":
    unittest.main(verbosity=2)
