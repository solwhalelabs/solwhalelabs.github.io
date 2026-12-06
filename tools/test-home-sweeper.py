#!/usr/bin/env python3
"""Home page with the Dust Sweeper hero. Run: python3 tools/test-home-sweeper.py"""
import json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class HomeSweeper(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT / "index.html").read_text()

    def test_check_hero_first_then_steps_sweeper_card_tools(self):
        # Check hero with the paste box, Paste/Check/Report cards, Dust Sweeper scan, Contract Check card, tools, trust row, one closing CTA.
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        ids = re.findall(r'<section class="([^"]+)"(?: id="([^"]+)")?', main)
        self.assertEqual([i[1] for i in ids if i[1]], ["check", "dust-sweeper", "contract-check", "more-tools"])
        self.assertEqual(ids[0], ("rf-hero hv2-check", "check"))
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<h1 id="home-title">Paste an address. <span class="grad">Get a risk result.</span></h1>', self.html)
        hero = main.split('id="check"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<form class="paste-box" id="home-check" action="/check/" method="get" role="search" novalidate>', hero)
        self.assertIn('<input id="home-q" name="q" type="text"', hero)
        self.assertIn('<button class="btn btn-primary" type="submit">Check</button>', hero)
        self.assertIn('href="/check/?q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v">USDC on Solana</a>', hero)
        self.assertIn('<p class="rf-fine">Read-only: the check never connects a wallet or asks it to sign. Nothing you paste is stored. <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', hero)
        # three step cards, then the method link
        how = main.split('aria-labelledby="steps-title"', 1)[1].split("</section>", 1)[0]
        self.assertEqual(re.findall(r"</span>([A-Z][a-z]+)</h3>", how), ["Paste", "Check", "Report"])
        self.assertEqual(how.count("<svg"), 3)
        self.assertIn('<a href="/check/method/">How it works</a>', how)
        self.assertLess(main.index('id="steps-title"'), main.index('id="dust-sweeper"'))
        # Dust Sweeper keeps the DOM hero-scan.js builds in inline mode (no layout shift when it runs)
        sw = main.split('id="dust-sweeper"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<h2 class="rf-h2" id="sweep-title">Get back the SOL in your empty token accounts</h2>', sw)
        self.assertIn('<div class="dsh dsh-inline" id="swl-hero-scan" data-href="/dust-sweeper/" data-inline="1">', sw)
        self.assertIn('<div class="dsh-addr" id="dsh-addr-row"><label class="sr-only" for="dsh-addr">Solana wallet address</label>', sw)
        self.assertIn('<button class="btn btn-primary dsh-addr-go" type="button" id="dsh-addr-go">Scan</button>', sw)
        self.assertIn('<div class="dsh-row"><a class="btn btn-outline dsh-cta" id="dsh-cta" href="/dust-sweeper/">Connect wallet</a></div><div class="dsh-out" role="status" aria-live="polite"></div>', sw)
        self.assertLess(sw.index('id="dsh-addr"'), sw.index('id="dsh-cta"'))
        self.assertIn('<p class="fine dsh-fine">Read-only. We never store your address. <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', sw)
        self.assertIn('A 5% service fee is taken from recovered SOL; shown before you sign.', sw)
        self.assertNotIn('You keep 95%', sw)
        text = re.sub(r"<[^>]+>", " ", sw)
        for jargon in ("RPC", "PublicNode", "rent-exempt", "ATA", "Token-2022", "token-2022", "simulat", "preview any address"):
            self.assertNotIn(jargon, text, jargon)
        self.assertNotIn("full scans go through our server", main)
        self.assertNotIn("Where your scan goes", main)
        self.assertNotIn("PublicNode", main)
        self.assertNotIn("x-home-fine", self.html)
        self.assertEqual(self.html.count("We never store your address."), 1)
        self.assertNotIn('class="price">5%', self.html)
        # the Check box lives in the hero only; tools are cards
        self.assertEqual(self.html.count('id="home-mint"'), 0)
        tools = main.split('id="more-tools"', 1)[1].split("</section>", 1)[0]
        self.assertEqual(re.findall(r'<a class="x-card" href="([^"]+)"', tools), ["/sol-token-check/", "/terminal/", "/post-checker/"])
        self.assertIn('<h2 class="rf-h2" id="tools-title">More tools</h2>', tools)
        # the fee rule is stated in one place on home: the scan card and the scan result (JS)
        for old in ("keep 100%", "has no fee", "1% fee"):
            self.assertNotIn(old, self.html, old)
        # one closing CTA
        cta = self.html.split('id="cta-title"', 1)[1].split("</section>", 1)[0]
        self.assertEqual(re.findall(r'<a class="btn[^"]*" href="([^"]+)"', cta), ["/check/"])
        self.assertNotIn("/autocall/", main)
        # the risk-result caveats live on the method page, not on home
        for w in ("verdict", "could not run", "never looks"):
            self.assertNotIn(w, main)

    def test_copy_is_short(self):
        # The page's own copy (main, visible text) was 563 words. The Check-led rewrite stayed under 225 until the no-connect line was restored on the hero (review item 1), which adds about 10 words.
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        main = re.sub(r"<(script|style|svg)[\s\S]*?</\1>", "", main)
        words = re.sub(r"<[^>]+>", " ", main).split()
        self.assertLess(len(words), 240, len(words))

    def test_contract_check_card(self):
        card = self.html.split('id="contract-check"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<a class="btn btn-primary" href="mailto:support@solwhalelabs.com?subject=Contract%20Check%20request">Request a check</a>', card)
        self.assertIn('href="/contract-check/sample-report/">See a sample review</a>', card)
        tiers = re.findall(r'<span class="hv2-tier-name">([^<]+)</span><span class="hv2-tier-price">([^<]+) <small>USDC</small></span><span class="hv2-tier-time">([^<]+)</span>', card)
        self.assertEqual(tiers, [("Quick", "49", "48 hours"), ("Standard", "149", "3 to 4 days"), ("Custom", "299+", "Quoted")])
        cc = json.loads((ROOT / "contract-check" / "config.json").read_text(encoding="utf-8"))
        self.assertEqual([t["prices"]["USDC"] for t in cc["tiers"]], ["49.00", "149.00", "299.00"])
        self.assertEqual(self.html.count("<h2 id=\"cc-title\""), 1)
        for bad in ("uarantee", "not a full audit", "AI agents", "beta"):
            self.assertNotIn(bad, self.html)

    def test_meta_leads_with_check(self):
        title = "Paste an Address. Get a Risk Result | SolWhale Labs"
        desc = "Paste a Solana or Base wallet, token, program or transaction. Named checks, risk points from a published rule table, and a list of what was not checked."
        self.assertLessEqual(len(title), 60)
        self.assertLessEqual(len(desc), 155)
        self.assertEqual(re.search(r"<title>([^<]+)</title>", self.html).group(1), title)
        for pat in (r'<meta name="description" content="([^"]+)"', r'<meta property="og:description" content="([^"]+)"',
                    r'<meta name="twitter:description" content="([^"]+)"'):
            self.assertEqual(re.search(pat, self.html).group(1), desc)
        for pat in (r'<meta property="og:title" content="([^"]+)"', r'<meta name="twitter:title" content="([^"]+)"'):
            self.assertEqual(re.search(pat, self.html).group(1), title)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/">', self.html)
        self.assertIn('<meta property="og:url" content="https://solwhalelabs.com/">', self.html)
        self.assertIn('<meta property="og:image" content="https://solwhalelabs.com/assets/og/check.png">', self.html)
        self.assertIn('<meta name="twitter:image" content="https://solwhalelabs.com/assets/og/check.png">', self.html)
        self.assertEqual(self.html.count('content="SolWhale Labs: paste an address and get a risk result."'), 2)
        ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html, re.S).group(1))
        site = next(it for it in ld["@graph"] if it.get("@type") == "WebSite")
        self.assertEqual(site["description"], desc)
        org = next(it for it in ld["@graph"] if it.get("@type") == "Organization")
        self.assertEqual(org["description"], "SolWhale Labs builds Solana tools and writes smart contract reviews.")

    def test_scripts_csp_css(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("connect-src 'self' https://api.solwhalelabs.com https://solana-rpc.publicnode.com https://cloudflareinsights.com;", csp)   # full-scan proxy + PublicNode + analytics
        self.assertNotIn("Helius", self.html)                                   # S4: no provider name in visitor copy
        self.assertNotIn("0.002 SOL", self.html)
        priv = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")   # S5
        self.assertIn("Dust Sweeper runs in your browser. For a full scan, the wallet address goes to our server (api.solwhalelabs.com), which asks a Solana RPC provider for that wallet's token accounts. We don't store or log the address. If our server doesn't answer, a quick scan runs from your browser instead. Quick scans, test-runs and sends go from your browser to PublicNode's Solana RPC, or to your own RPC URL if you set one, and signing happens only in your own wallet.", priv)   # audit-10 r2: provider named on /privacy/#lookups
        srcs = re.findall(r'<script[^>]+src="(/assets/dust-sweeper/[^"]+)"', self.html)
        self.assertEqual(srcs, ["/assets/dust-sweeper/dust-core.js?v=ds6", "/assets/dust-sweeper/dust-rpc.js?v=ds6", "/assets/dust-sweeper/dust-wallet.js?v=ds5", "/assets/dust-sweeper/hero-scan.js?v=ds9"])
        self.assertIn('<link rel="stylesheet" href="/assets/dust-sweeper/dust-sweeper.css?v=ds11">', self.html)
        self.assertNotIn("<script>", self.html.replace('<script type="application/ld+json">', ""))   # CSP: script-src 'self', no inline scripts, no hashes
        self.assertNotIn(" onclick=", self.html)
        self.assertNotIn("style=", self.html)
        self.assertNotIn("/rpc/scan", self.html)

    def test_links_everywhere(self):
        self.assertIn('href="/dust-sweeper/"', self.html)
        self.assertIn('<a class="x-card" href="/sol-token-check/">', self.html)
        header = (ROOT / "_partials" / "header.html").read_text()
        tools = header.split('id="nav-tools"', 1)[1].split("</ul>", 1)[0]
        self.assertEqual(re.findall(r'href="([^"]+)"', tools)[0], "/dust-sweeper/")
        self.assertIn('<li><a href="/dust-sweeper/">Dust Sweeper</a></li>', (ROOT / "_partials" / "footer.html").read_text())
        self.assertIn('href="/dust-sweeper/">Open the Dust Sweeper</a>', (ROOT / "tools" / "index.html").read_text())
        road = (ROOT / "roadmap" / "index.html").read_text()
        now = road.split('<h2 id="now">Now</h2>', 1)[1].split('<h2 id="next">Next</h2>', 1)[0]
        self.assertIn("<strong>Dust Sweeper.</strong>", now)
        self.assertIn("https://solwhalelabs.com/dust-sweeper/", (ROOT / "sitemap.xml").read_text())

    def test_copy(self):
        low = self.html.lower()
        for w in ("incinerator", "sol-cleaner", "solmoon", "keep 100%"):
            self.assertNotIn(w, low)


if __name__ == "__main__":
    unittest.main(verbosity=2)
