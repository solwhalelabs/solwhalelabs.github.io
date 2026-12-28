#!/usr/bin/env python3
"""Checks for the lite /post-checker/ page. Run: python3 tools/test-post-checker.py"""
import os, re, subprocess, sys, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "post-checker" / "index.html"
SCRIPT = ROOT / "post-checker" / "post-checker.js"
SITEMAP = ROOT / "sitemap.xml"
HEADER = ROOT / "_partials" / "header.html"
METHOD = "Solana on-chain data, read via Solana RPC"
PRIVACY = "Read-only. Nothing is stored."
LABELS = ("Matches on-chain data", "Can't verify", "Worth a closer look")
RPC_HOST = "https://solana-rpc.publicnode.com"
BANNED_COPY = re.compile(
    r"\b(free|public|coming soon|proprietary|insider|exclusive|internal|private|"
    r"in development|safe|safety|safely|profits?|profitable|guarantees?|guaranteed|"
    r"verified|unverified|score|scores|ratings?|bots?|scam|drainer|fake)\b",
    re.I,
)

# "PublicNode" is the required product name; it must not be treated as the word "public".
PUBLICNODE_OK = re.compile(r"PublicNode|solana-rpc\.publicnode\.com")


def visible_text(src: str) -> str:
    kept = " ".join(re.findall(r'(?i)\b(?:content|alt|title|aria-label|placeholder)="([^"]*)"', re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)))
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)
    s = re.sub(r"(?s)<!--.*?-->", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s + " " + kept)


class PostCheckerPage(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text(encoding="utf-8")
        self.js = SCRIPT.read_text(encoding="utf-8")
        self.header = HEADER.read_text(encoding="utf-8")
        self.sitemap = SITEMAP.read_text(encoding="utf-8")

    def test_one_h1_canonical_in_sitemap_and_nav(self):
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn("<h1>Crypto post checker</h1>", self.html)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/post-checker/">', self.html)
        self.assertNotIn('name="robots" content="noindex"', self.html)
        # Relaunch 30 Nov: the post checker is listed in the sitemap and the main nav.
        self.assertEqual(self.sitemap.count("<loc>https://solwhalelabs.com/post-checker/</loc>"), 1)
        self.assertIn('<a class="nav-link" href="/tools/">Tools</a>', self.header)
        footer = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap

    def test_method_line_exact_and_once_visible(self):
        vis = visible_text(self.html)
        # audit-10 r2 P2-3: no provider or RPC wording in the page body; the footer keeps the method line and
        # /privacy/#lookups names the provider.
        self.assertIn(PRIVACY, vis)
        self.assertIn('id="pc-privacy">' + PRIVACY + ' <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', self.html)
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        self.assertNotIn("PublicNode", main)
        self.assertNotIn("Read at slot", self.js)
        self.assertNotIn('"Slot " +', self.js)
        self.assertIn('"Checked just now."', self.js)
        # Safety r3 F5: the label names what the value is.
        self.assertIn('"Transaction status: " + r.confirmationStatus', self.js)
        self.assertNotIn("Network status", self.js)
        # Canonical method line is in the three descriptions, not the PublicNode wording.
        for label, rx in (
            ("meta", r'<meta name="description" content="([^"]+)"'),
            ("og", r'<meta property="og:description" content="([^"]+)"'),
            ("twitter", r'<meta name="twitter:description" content="([^"]+)"'),
        ):
            m = re.search(rx, self.html)
            self.assertIsNotNone(m, label)
            self.assertIn(METHOD, m.group(1), label)
            self.assertNotIn("PublicNode RPC from your browser", m.group(1), label)
        self.assertIn('"description":"%s"' % (
            "Paste a post to look up Solana wallets, token mints and transaction signatures on chain. " + METHOD + "."
        ), self.html)
        self.assertIn('METHOD_LINE = "%s"' % METHOD, self.js)
        self.assertIn('PRIVACY_LINE = "%s"' % PRIVACY, self.js)
        self.assertIn('RPC_URL = "%s"' % RPC_HOST, self.js)
        self.assertNotIn("read via PublicNode RPC from your browser", self.html)
        self.assertNotIn("read via PublicNode RPC from your browser", self.js)
        self.assertIn("The check never connects a wallet or asks it to sign.", vis)
        self.assertEqual(len(re.findall(r'id="pc-method"', self.html)), 0)

    def test_only_three_labels(self):
        vis = visible_text(self.html)
        for lab in LABELS:
            self.assertIn(lab, vis)
            self.assertIn(lab, self.js)
        # No other verdict-style labels
        for bad in ("Verified", "Red flags", "safe", "scam", "fake", "drainer"):
            self.assertNotIn(bad, visible_text(self.html))
            self.assertNotIn(bad, self.js)

    def test_csp_allows_only_publicnode_connect(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        for bad in ("unsafe-inline", "unsafe-eval"):
            self.assertNotIn(bad, csp)
        self.assertIn("default-src 'none'", csp)
        self.assertIn("script-src 'self'", csp)
        self.assertIn("style-src 'self'", csp)
        m = re.search(r"connect-src\s+([^;]+)", csp)
        self.assertIsNotNone(m)
        sources = m.group(1).split()
        self.assertEqual(sources, ["'self'", RPC_HOST, "https://cloudflareinsights.com"])
        self.assertNotIn("api.mainnet-beta.solana.com", csp)
        self.assertNotIn("helius", csp.lower())

    def test_stylesheet_and_no_inline_style_or_script(self):
        sheets = re.findall(r'<link[^>]+rel="stylesheet"[^>]*>', self.html)
        hrefs = [re.search(r'href="([^"]+)"', s).group(1) for s in sheets]
        self.assertEqual(hrefs, ["/assets/site.css?v=v3f", "/assets/post-checker/post-checker.css?v=pc1", "/assets/footer-unified.css?v=20261228t1"])
        self.assertIsNone(re.search(r"<style[\s>]", self.html))
        self.assertIsNone(re.search(r'\sstyle="', self.html))
        # Scripts: JSON-LD, the shared header files, and this page's script. No inline JS.
        page_scripts = []
        for m in re.finditer(r"<script\b([^>]*)>(.*?)</script>", self.html, re.S):
            attrs, body = m.group(1), m.group(2).strip()
            if "application/ld+json" in attrs:
                self.assertTrue(body.startswith("{"))
                continue
            self.assertEqual(body, "")
            src = re.search(r"src=['\"]([^'\"]+)['\"]", attrs)
            self.assertIsNotNone(src)
            page_scripts.append(src.group(1))
        self.assertIn("/post-checker/post-checker.js?v=pc1", page_scripts)
        self.assertIn("/assets/nav.js", page_scripts)
        allowed = {
            "/post-checker/post-checker.js?v=pc1",
            "/assets/nav.js",
            "/assets/wallet.js",
            "/assets/sw-register.js",  # PWA: registers /sw.js
            "/assets/ui.js?v=u1",  # shared motion and example chips
            "/assets/tip/tip-modal.js?v=t2",  # tip button and modal, every page
            "/assets/addr-ui.js",  # audit-10 r3: display helpers
            "https://static.cloudflareinsights.com/beacon.min.js",
        }
        self.assertLess(page_scripts.index("/assets/addr-ui.js"), page_scripts.index("/post-checker/post-checker.js?v=pc1"))
        self.assertTrue(set(page_scripts) <= allowed, page_scripts)

    def test_nfa_only_in_footer_and_not_in_page_copy(self):
        # site.py also checks this; pin it for this page's body.
        main = re.search(r"<main\b.*?</main>", self.html, re.S).group(0)
        self.assertEqual(len(re.findall(r"not financial advice", main, re.I)), 0)
        self.assertIn("Not financial advice.", self.html)

    def test_copy_avoids_banned_words_except_publicnode_name(self):
        vis = visible_text(self.html)
        # Strip the required product name before scanning visible copy.
        cleaned = PUBLICNODE_OK.sub("RPCNAME", vis)
        hits = [m.group(0) for m in BANNED_COPY.finditer(cleaned)]
        self.assertEqual(hits, [], "banned copy in visible text: %s" % hits)
        # JS string literals / comments: allow PublicNode and the hostname only.
        js_clean = PUBLICNODE_OK.sub("RPCNAME", self.js)
        js_hits = [m.group(0) for m in BANNED_COPY.finditer(js_clean)]
        self.assertEqual(js_hits, [], "banned copy in js: %s" % js_hits)

    def test_public_word_exemption_does_not_cover_visible_public(self):
        """PublicNode is allowed; a lone 'public' in visible copy must still fail the scan."""
        fake = self.html.replace(METHOD, METHOD + " from a public endpoint", 1)
        vis = PUBLICNODE_OK.sub("RPCNAME", visible_text(fake))
        hits = [m.group(0) for m in BANNED_COPY.finditer(vis)]
        self.assertTrue(any(h.lower() == "public" for h in hits), hits)

    def test_json_ld_and_referrer(self):
        self.assertIn('content="no-referrer"', self.html)
        self.assertIn('"@type":"WebPage"', self.html)
        self.assertIn("https://solwhalelabs.com/post-checker/", self.html)

    def test_links_rendered_as_text_not_anchors(self):
        # The renderer must set textContent for extracted URLs, never create an <a>.
        self.assertIn("value.textContent = r.item.value", self.js)
        self.assertNotIn("createElement(\"a\")", self.js)
        self.assertNotIn("createElement('a')", self.js)

    def test_no_wallet_connect_in_page_script(self):
        low = self.js.lower()
        for needle in ("wallet standard", "solana.sign", "connect wallet", "window.solana", "phantom"):
            self.assertNotIn(needle, low)

    def test_form_does_not_post_to_a_server(self):
        self.assertIn('id="pc-form"', self.html)
        self.assertIn("ev.preventDefault()", self.js)
        self.assertIn("fetch(RPC_URL", self.js)
        # Only extracted items should go to the RPC, not the full pasted text.
        self.assertIn("lookupAll(items)", self.js)
        self.assertNotIn("area.value)", self.js.split("lookupAll")[1][:200] if "lookupAll" in self.js else "area.value)")



    def test_reduced_motion_reveal_and_examples(self):
        self.assertRegex(self.js, r"function reveal\s*\(")
        self.assertIn('matchMedia("(prefers-reduced-motion: reduce)")', self.js)
        self.assertRegex(self.js, r'behavior:\s*calm\s*\?\s*"auto"\s*:\s*"smooth"')
        css = (ROOT / "assets" / "post-checker" / "post-checker.css").read_text(encoding="utf-8")
        parts = css.split("@media (prefers-reduced-motion: no-preference)")
        self.assertEqual(len(parts), 2)
        self.assertNotIn("@keyframes", parts[0])
        self.assertIn("@keyframes pc-rise", parts[1])
        self.assertIn(".pc-try .btn:last-of-type:nth-of-type(odd)", css)
        self.assertIn('data-try="USDC mint: EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"', self.html)
        self.assertIn('data-try="Jupiter program: JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"', self.html)
        self.assertIn('data-try="Raydium AMM: 675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8"', self.html)
        self.assertNotIn("EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H", self.html)

class ExtractUnit(unittest.TestCase):
    def test_node_extract_suite(self):
        script = ROOT / "tools" / "test-post-checker-extract.js"
        r = subprocess.run(
            ["node", str(script)],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        if r.returncode != 0:
            self.fail("extract tests failed:\n%s\n%s" % (r.stdout, r.stderr))
        self.assertIn("extract tests: OK", r.stdout)



class OneBreadcrumb(unittest.TestCase):
    """REPORT-r4 P0-1: no page shows two breadcrumbs; Post checker keeps Home / Tools / Crypto post checker."""
    def test_one_breadcrumb_per_page(self):
        for p in ROOT.rglob("*.html"):
            rel = p.relative_to(ROOT).as_posix()
            if rel.startswith(("_site/", "node_modules/", "autocall/app/")):
                continue
            self.assertLessEqual(p.read_text(encoding="utf-8").count('aria-label="Breadcrumb"'), 1, rel)
        pc = (ROOT / "post-checker" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("guide-crumbs", pc)
        self.assertIn('<a href="/tools/">Tools</a>', pc.split('class="crumbs"', 1)[1].split("</nav>", 1)[0])


if __name__ == "__main__":
    os.chdir(ROOT)
    sys.exit(0 if unittest.main(verbosity=2, exit=False).result.wasSuccessful() else 1)
