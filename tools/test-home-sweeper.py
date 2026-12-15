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
        self.assertEqual([i[1] for i in ids if i[1]], ["check", "dust-sweeper", "contract-check", "more-tools", "services"])   # Services section added 15 Dec
        self.assertEqual(ids[0], ("rf-hero hv2-check", "check"))
        self.assertEqual(len(re.findall(r"<h1\b", self.html)), 1)
        self.assertIn('<h1 id="home-title">Check a Solana or EVM wallet, token or transaction <span class="grad">for risk points</span></h1>', self.html)
        hero = main.split('id="check"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<form class="paste-box" id="home-check" action="/check/" method="get" role="search" novalidate>', hero)
        self.assertIn('<input id="home-q" name="q" type="text"', hero)
        self.assertIn('<button class="btn btn-primary" type="submit">Check</button>', hero)
        self.assertIn('href="/check/?q=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v">USDC on Solana</a>', hero)
        self.assertIn('<p class="rf-fine">Read-only: the check never asks for a wallet or a signature. Nothing you paste is stored. <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', hero)
        # three step cards, then the method link
        how = main.split('aria-labelledby="steps-title"', 1)[1].split("</section>", 1)[0]
        self.assertEqual(re.findall(r"</span>([A-Z][a-z]+)</h3>", how), ["Paste", "Check", "Report"])
        self.assertEqual(how.count("<svg"), 3)
        self.assertIn('<a href="/check/method/">How it works</a>', how)
        self.assertLess(main.index('id="steps-title"'), main.index('id="dust-sweeper"'))
        # Dust Sweeper keeps the DOM hero-scan.js builds in inline mode (no layout shift when it runs)
        sw = main.split('id="dust-sweeper"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<h2 class="rf-h2" id="sweep-title">Get back the SOL in your empty token accounts</h2>', sw)
        self.assertNotIn("rf-sub", sw)   # the line under the heading repeated the heading and the scan title
        self.assertIn('<div class="dsh dsh-inline" id="swl-hero-scan" data-href="/dust-sweeper/" data-inline="1">', sw)
        self.assertIn('<div class="dsh-addr" id="dsh-addr-row"><label class="sr-only" for="dsh-addr">Solana wallet address</label>', sw)
        self.assertIn('<button class="btn btn-primary dsh-addr-go" type="button" id="dsh-addr-go">Scan</button>', sw)
        self.assertIn('<div class="dsh-row"><a class="btn btn-outline dsh-cta" id="dsh-cta" href="/dust-sweeper/">Connect wallet</a></div><div class="dsh-out" role="status" aria-live="polite"></div>', sw)
        self.assertLess(sw.index('id="dsh-addr"'), sw.index('id="dsh-cta"'))
        self.assertIn('<p class="fine dsh-fine">The check is read-only; sweeping asks you to sign each transaction. Your address is never stored.</p>', sw)
        self.assertIn('A 5% service fee is taken from recovered SOL, shown before you sign.', sw)
        self.assertNotIn('You keep 95%', sw)
        text = re.sub(r"<[^>]+>", " ", sw)
        for jargon in ("RPC", "PublicNode", "rent-exempt", "ATA", "Token-2022", "token-2022", "simulat", "preview any address"):
            self.assertNotIn(jargon, text, jargon)
        self.assertNotIn("full scans go through our server", main)
        self.assertNotIn("Where your scan goes", main)
        self.assertNotIn("PublicNode", main)
        self.assertNotIn("x-home-fine", self.html)
        self.assertEqual(self.html.count("Your address is never stored."), 1)
        self.assertNotIn('class="price">5%', self.html)
        # the Check box lives in the hero only; tools are cards
        self.assertEqual(self.html.count('id="home-mint"'), 0)
        tools = main.split('id="more-tools"', 1)[1].split("</section>", 1)[0]
        self.assertEqual(re.findall(r'<a class="x-card swl-lift" href="([^"]+)"', tools), ["/sol-token-check/", "/terminal/", "/post-checker/"])
        self.assertIn('<h2 class="rf-h2" id="tools-title">More tools</h2>', tools)
        # the fee rule is stated in one place on home: the scan card and the scan result (JS)
        for old in ("keep 100%", "has no fee", "1% fee"):
            self.assertNotIn(old, self.html, old)
        # one closing CTA
        cta = self.html.split('id="cta-title"', 1)[1].split("</section>", 1)[0]
        self.assertEqual(re.findall(r'<a class="btn[^"]*" href="([^"]+)"', cta), ["/check/"])
        self.assertNotIn("/autocall/", main)
        # Services section (15 Dec): three freelance cards, each with a starting price and a quote link to /contact/
        svc = main.split('id="services"', 1)[1].split("</section>", 1)[0]
        self.assertEqual(re.findall(r"<h3>([^<]+)</h3>", svc), ["WordPress and Shopify fixes", "n8n, Make and Zapier automation", "Data entry and spreadsheet cleanup"])
        self.assertEqual(re.findall(r'<p class="hv2-service-price">([^<]+)</p>', svc), ["From $20", "From $25", "From $15"])
        self.assertEqual(re.findall(r'<a class="btn btn-primary" href="([^"]+)">Get a quote</a>', svc), ["/contact/"] * 3)
        # the risk-result caveats live on the method page, not on home
        for w in ("verdict", "could not run", "never looks"):
            self.assertNotIn(w, main)

    def test_copy_is_short(self):
        # The page's own copy (main, visible text) was 563 words. The Check-led rewrite stayed under 225 until the no-connect line was restored on the hero (review item 1), which adds about 10 words.
        main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]
        main = re.sub(r"<(script|style|svg)[\s\S]*?</\1>", "", main)
        # 15 Dec: the new Services section is left out of this count and checked on its own below.
        svc = re.search(r'<section class="rf-sec-tight hv2-services".*?</section>', main, re.S)
        self.assertIsNotNone(svc, "Services section")
        rest = main.replace(svc.group(0), "")
        words = re.sub(r"<[^>]+>", " ", rest).split()
        self.assertLess(len(words), 260, len(words))  # was 242 before the 15 Dec copy rewrite (home copy outside Services is now 256 words)
        svc_words = re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style|svg)[\s\S]*?</\1>", "", svc.group(0))).split()
        self.assertLess(len(svc_words), 160, len(svc_words))  # Services section stays short (now 143 words)

    def test_contract_check_card(self):
        card = self.html.split('id="contract-check"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<a class="btn btn-primary" href="/contract-check/#request">Request a check</a>', card)
        self.assertIn('href="/contract-check/sample-report/">See a sample review</a>', card)
        tiers = re.findall(r'<span class="hv2-tier-name">([^<]+)</span><span class="hv2-tier-price">([^<]+) <small>USDC</small></span><span class="hv2-tier-time">([^<]+)</span>', card)
        self.assertEqual(tiers, [("Quick", "49", "48 hours"), ("Standard", "149", "3 to 4 days"), ("Custom", "299+", "Quoted")])
        cc = json.loads((ROOT / "contract-check" / "config.json").read_text(encoding="utf-8"))
        self.assertEqual([t["prices"]["USDC"] for t in cc["tiers"]], ["49.00", "149.00", "299.00"])
        self.assertEqual(self.html.count("<h2 id=\"cc-title\""), 1)
        for bad in ("uarantee", "not a full audit", "AI agents", "beta"):
            self.assertNotIn(bad, self.html)

    def test_meta_leads_with_check(self):
        title = "Check a Solana or EVM Token or Wallet | SolWhale Labs"
        desc = "Paste a wallet, token, program or transaction on Solana, Base, Ethereum or Robinhood Chain. Named checks, risk points, and what was not checked."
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
        self.assertIn('<meta property="og:image" content="https://solwhalelabs.com/assets/og/home.png">', self.html)
        self.assertIn('<meta name="twitter:image" content="https://solwhalelabs.com/assets/og/home.png">', self.html)
        self.assertEqual(self.html.count('content="SolWhale Labs: Look before you ape in."'), 2)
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
        self.assertEqual(srcs, ["/assets/dust-sweeper/dust-core.js?v=ds11", "/assets/dust-sweeper/dust-rpc.js?v=ds8", "/assets/dust-sweeper/dust-wallet.js?v=ds5", "/assets/dust-sweeper/hero-scan.js?v=ds10"])
        self.assertIn('<link rel="stylesheet" href="/assets/dust-sweeper/dust-sweeper.css?v=ds12">', self.html)
        self.assertNotIn("<script>", self.html.replace('<script type="application/ld+json">', ""))   # CSP: script-src 'self', no inline scripts, no hashes
        self.assertNotIn(" onclick=", self.html)
        self.assertNotIn("style=", self.html)
        self.assertNotIn("/rpc/scan", self.html)

    def test_links_everywhere(self):
        self.assertIn('href="/dust-sweeper/"', self.html)
        self.assertIn('<a class="x-card swl-lift" href="/sol-token-check/">', self.html)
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


class HomePolish(unittest.TestCase):
    """Home polish: short copy with no repeated lines, the live paste-box hint, and the shared motion and chips."""
    def setUp(self):
        self.html = (ROOT / "index.html").read_text()
        self.main = self.html.split('<main id="main">', 1)[1].split("</main>", 1)[0]

    def visible_lines(self):
        m = re.sub(r"<(script|style|svg)[\s\S]*?</\1>", "", self.main)
        return [re.sub(r"\s+", " ", t).strip() for t in re.findall(r">([^<>]+)<", m) if t.strip()]

    def test_no_repeated_lines(self):
        # no visible text node appears twice in main, apart from the two button labels that are the same action
        lines = [l for l in self.visible_lines() if l not in ("Check", "Scan", "USDC", "&middot;", "Where lookups go", "Get a quote")]   # "Get a quote" is the same action on each Services card
        dupes = sorted({l for l in lines if lines.count(l) > 1})
        self.assertEqual(dupes, [])
        # the hero headline, the steps heading and the closing heading are three different lines
        self.assertNotIn("Paste, Check, Report", self.html)
        self.assertEqual(self.main.count("Check a token or wallet before you buy."), 1)   # kicker, once in the page body (was "Look before you ape in.")
        self.assertEqual(self.main.count("Look before you ape in."), 0)
        self.assertEqual(self.html.count("Look before you ape in."), 2)   # only the two OG/twitter image alts from live main
        self.assertEqual(self.html.count("Check it now"), 1)   # the closing button only (was "Check an address")
        self.assertEqual(self.html.count("Where lookups go"), 2)   # hero, and next to step 2 (Safety F1)
        self.assertEqual(self.html.count('href="/privacy/#lookups">Where lookups go</a>'), 2)
        how = self.main.split('aria-labelledby="steps-title"', 1)[1].split("</section>", 1)[0]
        self.assertIn('<p>The check runs in your browser and reads data from the blockchain. <a class="tap" href="/privacy/#lookups">Where lookups go</a></p>', how)
        self.assertNotIn("Runs in your browser.", self.html)

    def test_copy_voice_and_honest_claims(self):
        text = " ".join(self.visible_lines())
        for w in ("Check a token or wallet before you buy.", "Three steps, no fuss", "Have a token or wallet you want checked?", "Also try:"):
            self.assertIn(w, text)
        # claims kept: read-only, nothing stored, no approvals, fee shown before signing
        for w in ("Read-only: the check never asks for a wallet or a signature.", "Nothing you paste is stored.", "No token approvals, ever", "shown before you sign"):
            self.assertIn(w, text)
        banned = r"scams?|guarantee[ds]?|guarantees|safe|safely|safety|verified|unverified|beta|usually|free|scores?|profits?|profitable|audits?|audited|auditable|signals?|private|public|exclusive|insider|proprietary|internal|coming soon"
        self.assertIsNone(re.search(r"\b(?:%s)\b" % banned, text.lower()))
        self.assertIsNone(re.search(r"\bAI\b", text))
        self.assertIsNone(re.search(r"\bonly\b", text.lower().replace("read-only", "")))   # 'only' as a superlative is out; 'read-only' is the product's word
        # title, description and H1: description and H1 stay as they are; title is pinned here
        self.assertIn("<title>Check a Solana or EVM Token or Wallet | SolWhale Labs</title>", self.html)
        self.assertIn('content="Paste a wallet, token, program or transaction on Solana, Base, Ethereum or Robinhood Chain. Named checks, risk points, and what was not checked."', self.html)

    def test_every_tool_link_kept(self):
        for href in ("/check/method/", "/dust-sweeper/", "/contract-check/sample-report/", "/sol-token-check/", "/terminal/", "/post-checker/",
                     "/solana-whale-tracker/", "/evm-token-check/", "/gas/", "/tools/", "/work/", "/privacy/#lookups"):
            self.assertIn('href="%s"' % href, self.html, href)
        self.assertEqual(len(re.findall(r'class="swl-chip" href="/check/\?q=', self.html)), 3)

    def test_motion_and_hint_wiring(self):
        for hook in ("data-reveal-group", "data-reveal>", "swl-lift", "swl-chips", 'id="home-hint"'):
            self.assertIn(hook, self.main)
        # the hint line reads from a live region and has room reserved, so nothing jumps
        self.assertIn('<p class="rf-hint" id="home-hint" role="status" aria-live="polite"></p>', self.main)
        css = (ROOT / "assets" / "site.css").read_text()
        self.assertRegex(css, r"\.rf-hint \{[^}]*min-height")
        self.assertIn('<link rel="stylesheet" href="/assets/site.css?v=hc7">', self.html)   # pinned href with cache-bust
        order = [m for m in re.findall(r'<script src="([^"]+)" defer>', self.html)]
        self.assertEqual(order[-3:], ["/sol-token-check/stc-util.js", "/assets/check/detect.js?v=c2", "/assets/home.js?v=h1"])
        self.assertIn('<script src="/assets/ui.js?v=u1" defer></script>', self.html)
        js = (ROOT / "assets" / "home.js").read_text()
        for bad in ("fetch(", "XMLHttpRequest", "localStorage", "sessionStorage", "innerHTML", "eval(", "document.cookie"):
            self.assertNotIn(bad, js, bad)
        self.assertIn("textContent", js)
        # CSP unchanged: same-origin scripts only
        self.assertIn("script-src 'self' https://static.cloudflareinsights.com;", self.html)


    def test_phone_closing_sections_center(self):
        css = (ROOT / "assets" / "site.css").read_text()
        self.assertIn('<link rel="stylesheet" href="/assets/site.css?v=hc7">', self.html)   # still pinned with cache-bust
        # the new rules live inside a 560px query, so desktop stays the same
        blocks = re.findall(r"@media \(max-width: 560px\) \{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}", css)
        joined = "\n".join(blocks)
        for needle in (
            ".x-cta { text-align: center; }",
            ".x-cta .x-actions { justify-content: center; }",
            ".hv2-tools .sec-head { flex-direction: column; align-items: center; justify-content: center; text-align: center;",
            ".hv2-tool-cards .x-card { align-items: center; text-align: center; }",
            ".hv2-more { text-align: center; }",
            ".footer-top { flex-direction: column; align-items: center; justify-content: center; text-align: center; }",
            ".footer-top .brand { justify-content: center; }",
            ".footer-bottom { justify-content: center; text-align: center; }",
        ):
            self.assertIn(needle, joined, needle)
        outside = re.sub(r"@media[^{]+\{(?:[^{}]|\{[^{}]*\})*\}", "", css)
        self.assertNotIn(".x-cta { text-align: center; }", outside)
        self.assertNotIn(".hv2-more { text-align: center; }", outside)
        self.assertNotIn(".footer-bottom { justify-content: center; text-align: center; }", outside)


if __name__ == "__main__":
    unittest.main(verbosity=2)
