#!/usr/bin/env python3
"""Checks for the Contract Check page: prices, per-product refund terms, form rules and copy.
Run: python3 tools/test-contract-check.py   (standard library only)"""
import json
import re
import sys
import unittest
from pathlib import Path

CC = Path(__file__).resolve().parent.parent / "contract-check"
# Phase A wording: the exact AI-review line and the approved refund wording.
DISCLAIMER = "I accept the Contract Check terms above."
CC_LINE = "Prepared by SolWhale Labs. This review covers the items listed above; for a full independent security audit, engage a dedicated audit firm."
CC_ENTRY = "Prepared by SolWhale Labs. This review covers the scope listed in this entry; for a full independent security audit, engage a dedicated audit firm."
TERMS = [
    "Prepared by SolWhale Labs. This review covers the items listed in the Contract Check terms; for a full independent security audit, engage a dedicated audit firm.",
    "One re-check of the listed findings is included if a fix commit arrives within 14 days of delivery.",
    # r4 (CONTENT-AUDIT P0-4, P1-14): no accounts, no "handled by hand"; overpayments credited, as before.
    "If your Contract Check isn't delivered within its stated time (48 hours for Quick, 3–4 days for Standard, from on-chain confirmation), we deliver it or credit you for a future Contract Check. Refund requests are reviewed case by case at support@solwhalelabs.com. Paid after your order expired? Send us the transaction ID and we will match it.",
    "Paid too much? Email support@solwhalelabs.com with your order ID and we'll credit the difference toward a future Contract Check.",
]
SALES = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H"
METHOD_LINE = "Reports are prepared by static reading of the source, with automated pattern checks, and reviewed by SolWhale Labs."


class ContractCheckPage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cfg = json.loads((CC / "config.json").read_text())
        cls.html = (CC / "index.html").read_text()
        cls.js = (CC / "cc.js").read_text()

    def test_prices_and_payment_config(self):
        t = {x["tier"]: x for x in self.cfg["tiers"]}
        self.assertEqual({k: v["prices"]["USDC"] for k, v in t.items()}, {"quick": "49.00", "standard": "149.00", "custom": "299.00"})
        self.assertTrue(t["custom"]["quoted"])
        self.assertEqual(self.cfg["recipient"], SALES)
        self.assertEqual(self.cfg["usdc_mint"], "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
        self.assertEqual(self.cfg["caps"], {"USDC": "5000.00", "SOL": "100"})
        self.assertIs(self.cfg["allow_quoted"], True)
        self.assertEqual((self.cfg["session_hours"], self.cfg["quote_valid_days"]), (24, 7))

    def test_each_product_has_contract_check_refund_terms(self):
        for t in self.cfg["tiers"]:
            self.assertEqual(t["refund_terms"], TERMS, t["id"])
        blob = (CC / "config.json").read_text() + self.html
        for watch in ("No cash refunds", "credited as extra reports", "alert time"):
            self.assertNotIn(watch, blob)
        self.assertIn("I accept the Contract Check terms: " + TERMS[0], (CC / "config.json").read_text())
        for line in TERMS[1:]:
            self.assertIn(line.replace("\u2019", "'"), self.html)
        self.assertIn("<li>" + CC_LINE + "</li>", self.html)

    def test_quick_and_standard_checkout_custom_by_email(self):
        # 8 Dec 2026 (CEO): Quick and Standard are ordered and paid on the page (Solana Pay USDC, order Worker);
        # Custom stays "quote on request" by email. No wallet-connect scripts, no registry box, no quote form.
        h = self.html
        self.assertEqual(h.count("<form"), 1)
        self.assertIn('id="cc-form"', h)
        self.assertEqual(re.findall(r'name="tier" value="([a-z]+)"', h), ["quick", "standard"])
        for src in ("/assets/checkout/qrcode.js", "/assets/checkout/order-form.js", "/assets/checkout/turnstile.js", "/contract-check/cc.js"):
            self.assertEqual(h.count('<script src="%s"></script>' % src), 1, src)
        for gone in ("wallet-pay", "cc-quote-form", "cc-optin", "cc-telegram", "SOL checkout"):
            self.assertNotIn(gone, h)
            self.assertNotIn(gone, self.js)
        self.assertIn('<div id="swl-checkout" class="cc-checkout" data-mode="contract-check" data-api="https://api.solwhalelabs.com"></div>', h)
        self.assertIn("Custom (from 299 USDC) is quoted on request by email", h)
        self.assertIn('href="mailto:hello@solwhalelabs.com?subject=Contract%20Check%20quote"', h)
        self.assertNotIn("Contract%20Check%20request", h)
        self.assertIn('href="#request">Request a Contract Check</a>', h)
        self.assertIn("40-character commit", h)
        self.assertIn("written confirmation", (CC / "process" / "index.html").read_text())
        self.assertIn("cc-form", (CC / "cc.js").read_text())
        for rel in ("process", "registry", "report-template", "sample-report"):
            page = (CC / rel / "index.html").read_text()
            self.assertNotIn("on-page", page, rel)
            self.assertNotIn("request form</strong>", page, rel)

    def test_checkout_pays_the_sales_address_in_usdc(self):
        # The page never sets an address or an amount: the order Worker does, and order-form.js checks the answer
        # against the Sales address and the USDC mint (config.json mirrors them).
        of = (CC.parent / "assets" / "checkout" / "order-form.js").read_text()
        self.assertIn('var SALES = "%s";' % SALES, of)
        self.assertIn('var USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";', of)
        self.assertEqual(self.cfg["recipient"], SALES)
        for forbidden in ("recipient", "amount", "reference", "solana:"):
            self.assertNotIn(forbidden, self.js)
        self.assertNotIn(SALES, self.html)   # no address typed into the page copy
        self.assertIn('O.post("/contract-check", body)', self.js)
        self.assertIn('body.currency = "USDC"', self.js)

    def test_no_tests_or_builds_claim(self):
        # 8 Dec 2026 (CEO): a Contract Check is a static read; nothing may say we run, build or execute the code.
        pages = [CC / "index.html", CC / "process" / "index.html", CC / "report-template" / "index.html",
                 CC.parent / "terms" / "index.html"]
        for pg in pages:
            h = pg.read_text()
            for bad in ("run the project", "open and build", "named commit builds", "Running the project", "extra local tests",
                        "ran the tests", "on our own machines", "run tests on a live network"):
                self.assertNotIn(bad, h, "%s: %s" % (pg.name, bad))
        for pg in (CC / "index.html", CC / "process" / "index.html", CC.parent / "terms" / "index.html"):
            self.assertRegex(pg.read_text(), r"(?i)static read", pg)
            self.assertRegex(pg.read_text(), r"(?i)do(es)? not run, build or execute|not run, build or execute", pg)

    def test_labels_and_copy(self):
        h = self.html
        # r6 (CEO 03:00, REPORT-r5 P1-4): the one AI line, once on this page, in the form terms.
        self.assertEqual(h.count(CC_LINE), 1)
        self.assertNotIn("AI review system", h)
        self.assertIn("<li>" + CC_LINE + "</li>", h)
        self.assertNotIn("SOL checkout is not available", h)
        self.assertIn("Pay in USDC on Solana, even when your contract is on an EVM chain.", h)
        self.assertNotIn("not independent", h)
        self.assertIn("published or customer-provided", h)
        main = h.split("<!-- swl:footer:start -->", 1)[0]   # r4: the site-wide footer tagline speaks for our open-source tools
        text = re.sub(r"<[^>]+>", " ", main) + self.js
        self.assertNotRegex(text, r"(?i)open[- ]source(?! tools under the MIT)")
        for m in re.finditer(r"(?i)\bpublic\b", text):
            self.assertRegex(text[m.start():m.start() + 40], r"(?i)public (registry|list)")
        self.assertNotRegex(text, r"(?i)coming soon|proprietary|exclusive")
        self.assertNotRegex(h, r"(?i)token safety|safety check")


    def test_method_line_is_consistent(self):
        """One method line on process, sample-report and the report template; prepared-by is unchanged."""
        for rel in ("process/index.html", "sample-report/index.html", "report-template/index.html"):
            page = (CC / rel).read_text()
            self.assertIn(METHOD_LINE, page, rel)
            self.assertNotIn("A separate AI review pass", page, rel)
            self.assertNotIn("Written by our AI review system", page, rel)
        sample = (CC / "sample-report/index.html").read_text()
        self.assertIn("<td>Prepared by</td><td>SolWhale Labs with AI-assisted review</td>", sample)


    def test_what_this_check_covers(self):
        # CEO 4 Dec: short, positively framed coverage list on the landing page.
        # The five list items match the live terms "What is covered" copy (source: TIERS.md).
        # The intro and the Solana/EVM paragraph come from the report-template methodology.
        h = self.html
        self.assertEqual(h.count("What this check covers"), 1)
        self.assertIn('<h2 id="covers-title">What this check covers</h2>', h)
        self.assertLess(h.index('id="covers"'), h.index('id="request"'))
        self.assertGreater(h.index('id="covers"'), h.index('id="how-title"'))
        items = [
            "A line-by-line reading of the in-scope source code at the commit you name, by our review system, with automated pattern checks on the source text.",
            "Common vulnerability classes for the stack, such as access control, signer and account validation, reentrancy, arithmetic and rounding, oracle exposure visible in code, upgrade and initialisation mistakes, and unsafe admin powers.",
            "A static read of the code as written. We do not run, build or execute it or its tests, and we have no access to live systems.",
            "A written report with findings rated Critical, High, Medium, Low or Informational, each with location, impact and a recommended fix.",
            "One round of follow-up questions within 7 days of delivery, and one re-check of the listed findings, at no extra cost, if you send a fix commit within 14 days.",
        ]
        for item in items:
            self.assertIn("<li>" + item + "</li>", h)
        terms = (CC.parent / "terms" / "index.html").read_text()
        tsec = terms.split("<h3>What is covered</h3>", 1)[1].split("<h3>", 1)[0]
        for item in items:
            self.assertIn("<li>" + item + "</li>", tsec)
        self.assertIn("We check that the in-scope files and line counts match the agreed scope, then read every in-scope file. This is a static read: we do not run, build or execute your code.", h)
        self.assertIn("The line-by-line reading follows value flows, authority checks and external calls.", h)
        self.assertIn("For Solana programs it covers signer and owner checks, account validation, PDA seeds and bumps, CPI targets, and rent and close handling.", h)
        self.assertIn("For EVM contracts it covers access control, reentrancy, external-call handling, rounding and arithmetic, upgrade and initialisation, and signature and replay handling.", h)
        start = h.index('id="covers"')
        end = h.index('id="request"')
        covers = h[start:end]
        self.assertNotIn("What is not covered", covers)
        self.assertNotIn("<h3>Limits</h3>", covers)
        self.assertNotRegex(covers, r"(?i)no guarantee|not a full audit|\bbeta\b|\bAI\b|\bfree\b")
        self.assertNotRegex(covers, r"(?i)sol-shield|rugcheck|goplus|token.?sniffer")

    def test_csp_allows_only_the_order_service_and_turnstile(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("connect-src 'self' https://api.solwhalelabs.com https://cloudflareinsights.com;", csp)
        self.assertIn("script-src 'self' https://challenges.cloudflare.com https://static.cloudflareinsights.com;", csp)
        self.assertIn("frame-src https://challenges.cloudflare.com;", csp)
        self.assertIn("default-src 'none';", csp)
        self.assertIn("form-action 'none'", csp)
        self.assertNotIn("publicnode", csp.lower())   # no connected-wallet RPC on this page
        self.assertNotIn("PublicNode", self.html)

    def test_reviewed_by_is_always_a_visible_link(self):
        # CEO r3: every "Reviewed by SolWhale Labs" on the hub is a link to /contract-check/process/
        # with the swl-reviewed class, and the CSS makes it look like a link even inside the .cc-wording warn box.
        import re
        ROOT = CC.parent
        hits = 0
        for p in ROOT.rglob("*.html"):
            rel = p.relative_to(ROOT).as_posix()
            if rel.startswith((".git", "node_modules")):
                continue
            t = p.read_text(encoding="utf-8")
            for m in re.finditer(r"Reviewed by SolWhale Labs", t):
                hits += 1
                before = t[max(0, m.start() - 80):m.start()]
                # r6: on the process page itself the badge points to the registry instead of to itself.
                target = "/contract-check/registry/" if rel == "contract-check/process/index.html" else "/contract-check/process/"
                self.assertTrue(before.endswith('<a class="swl-reviewed" href="%s">' % target), "%s: %r" % (rel, before[-80:]))
        self.assertGreaterEqual(hits, 4)   # r4: the registry rules SOP (one badge) was replaced by two plain lines
        css = (ROOT / "assets" / "site.css").read_text(encoding="utf-8")
        rule = re.search(r"a\.swl-reviewed, \.cc-wording a\.swl-reviewed[^{]*\{([^}]*)\}", css).group(1)
        for decl in ("color: var(--link)", "text-decoration: underline", "min-height: 44px", "display: inline-flex"):
            self.assertIn(decl, rule)
        self.assertNotIn("font-size: 1", rule)   # tap area from min-height, not from a bigger font
        self.assertRegex(css, r"a\.swl-reviewed:focus-visible, \.cc-wording a\.swl-reviewed:focus-visible \{[^}]*outline: 3px solid var\(--link\)")
        # The rule must come after the .cc-wording box rule so it wins on equal specificity too.
        self.assertGreater(css.index("a.swl-reviewed, .cc-wording"), css.index(".cc-wording {"))

    def test_registry_entry(self):
        r = (CC / "registry" / "index.html").read_text()
        self.assertIn("SWL-2026-001", r)
        self.assertIn("<strong>Reviewer:</strong> SolWhale Labs", r)
        self.assertNotIn("AI review system", r)
        self.assertIn("4093f5b3628d7512a46bda1cac5f456f57055e12", r)
        self.assertIn('<a class="swl-reviewed" href="/contract-check/process/">Reviewed by SolWhale Labs</a>', r)
        self.assertIn("Reviewed by SolWhale Labs</a></strong>. " + CC_ENTRY + "</p>", r)   # r6: the one AI line on the entry
        self.assertNotIn("guarantee of safety", r)
        self.assertNotIn("EXAMPLE", r)
        self.assertNotIn("Sample, not a client", r)


    def test_one_h1_and_seo(self):
        # Phase A: /contract-check/terms/ is a redirect stub to /terms/#contract-check.
        for name in ("index.html", "process/index.html", "report-template/index.html",
                     "sample-report/index.html", "registry/index.html"):
            html = (CC / name).read_text()
            self.assertEqual(html.count("<h1"), 1, name)
            self.assertIn('rel="canonical" href="https://solwhalelabs.com/contract-check/', html)
            self.assertIn('property="og:title"', html)
            self.assertIn('name="twitter:card"', html)
            self.assertIn('https://solwhalelabs.com/assets/og/contract-check.png', html)
            self.assertIn('name="twitter:site" content="@solwhalelabs"', html)
            if name != "index.html":
                self.assertNotIn("AI review system", html)
        self.assertIn("A smart contract review for Solana and EVM code, at a fixed price.", self.html)   # r4 CONTENT-AUDIT P0-6
        self.assertIn("application/ld+json", self.html)
        self.assertIn("Service", self.html)
        nfa = [l for l in self.html.splitlines() if "not financial advice" in l.lower()]
        self.assertEqual(len(nfa), 1, nfa)
        self.assertIn("Internet security tools, authorized business defense, and fixed-price website hardening.", nfa[0])  # the shared footer line (r4 CONTENT-AUDIT P1-10)

    def test_registry_source_has_no_build_time_repair(self):
        b = (CC.parent / "tools" / "build-contract-check.py").read_text()
        self.assertNotIn("missing comma", b)
        self.assertNotIn("repair only that", b)
        self.assertIn("f1b1341c68a738376883976d96e768e326733f92c8d2cb9bb86d36de7a0fccfb", b)
        self.assertIn("e = json.loads(raw)", b)

    def test_approved_copy_versions(self):
        b = (CC.parent / "tools" / "build-contract-check.py").read_text()
        for name, pre in {"TIERS.md": "8e6c0929c50c33c7b77d6e3d9873d22226be95c65e7206c9b718258a5302b181",
                          "INTAKE.md": "c73c31743d6c33b54f9d3d2a8a383fdb0eb0514b4f851878e1988e8e4676dac4",
                          "REPORT-TEMPLATE.md": "4c6a32d069070f0a9b873eda4a5268c097b7c8d2307438f099cab1b0c1daf480",
                          "SAMPLE-REPORT.md": "b9413b3c77de563c64188c9605106bbf085d7b4b654f848d573f9ad08e1837b7",
                          "REGISTRY-RULES.md": "f1b1341c68a738376883976d96e768e326733f92c8d2cb9bb86d36de7a0fccfb"}.items():
            self.assertIn('"%s": "%s"' % (name, pre), b)
        for p in ("terms", "process", "report-template", "sample-report", "registry"):
            self.assertTrue((CC / p / "index.html").exists(), p)

    def test_usdc_only_checkout(self):
        terms = (CC.parent / "terms" / "index.html").read_text()
        process = (CC / "process" / "index.html").read_text()
        for text in (self.html, terms, process):
            plain = text.replace("<strong>", "").replace("</strong>", "")
            self.assertTrue("Pay in USDC" in plain or "paid in USDC on Solana" in plain)
            self.assertNotIn("USDC or SOL", plain)
            self.assertNotIn('value="SOL"', text)
        self.assertNotIn("A SOL amount", self.html)
        self.assertNotIn("wp-o-solnote", self.html)
        self.assertIn('body.currency = "USDC"', self.js)
        self.assertNotIn('radio("currency")', self.js)
        self.assertNotIn('radio("cq-currency")', self.js)

    def test_homepage_usdc_only(self):
        home = (CC.parent / "index.html").read_text()
        self.assertNotIn("USDC or SOL", home)
        self.assertNotIn("Order in two steps", home)
        self.assertIn("USDC", (CC.parent / "services" / "index.html").read_text())


class ProcessBadge(unittest.TestCase):
    def test_process_badge_points_to_the_registry(self):
        # r6 (CEO 03:00, REPORT-r5 P2-6): on /contract-check/process/ the badge goes to the registry, not to itself.
        p = (CC / "process" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<a class="swl-reviewed" href="/contract-check/registry/">Reviewed by SolWhale Labs</a>', p)
        self.assertNotIn('class="swl-reviewed" href="/contract-check/process/"', p)


class AaveSampleLine(unittest.TestCase):
    def test_one_neutral_aave_line_per_page(self):
        # r5 Safety F (CEO): the Aave sample keeps "did not request or endorse", once per page, and no other endorse line.
        import re as _re
        root = Path(__file__).resolve().parent.parent
        for rel, line in (("contract-check/registry/index.html", "Aave did not request or endorse it, so it is not a registry entry."),
                          ("contract-check/sample-report/index.html", "on our own initiative; Aave did not request or endorse it.")):
            html = (root / rel).read_text(encoding="utf-8")
            self.assertEqual(html.count(line), 1, rel)
            self.assertEqual(len(_re.findall("endorse", html, _re.I)), 1, rel)

if __name__ == "__main__":
    sys.exit(unittest.main())
