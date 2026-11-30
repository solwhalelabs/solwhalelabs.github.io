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
CC_LINE = "Prepared by SolWhale Labs with AI-assisted review. We are not an independent audit firm."
TERMS = [
    "Prepared by SolWhale Labs with AI-assisted review. We are not an independent audit firm.",
    "One re-check of the listed findings is included if a fix commit arrives within 14 days of delivery.",
    # r4 (CONTENT-AUDIT P0-4, P1-14): no accounts, no "handled by hand"; overpayments credited, as before.
    "If your Contract Check isn't delivered within its stated time (48 hours for Quick, 3–4 days for Standard, from on-chain confirmation), we deliver it or credit you for a future Contract Check. Refund requests are reviewed case by case at support@solwhalelabs.com. Paid after your order expired? Send us the transaction ID and we will match it.",
    "Paid too much? Email support@solwhalelabs.com with your order ID and we'll credit the difference toward a future Contract Check.",
]
SALES = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H"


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
        for line in TERMS:
            self.assertIn(line.replace("\u2019", "'"), self.html)

    def test_form_fields(self):
        h = self.html
        for pat in (r'id="cc-repo"[^>]*maxlength="2048"[^>]*required', r'id="cc-email"[^>]*maxlength="254"[^>]*required',
                    r'id="cc-telegram"[^>]*maxlength="64"', r'id="cc-notes"[^>]*maxlength="4000"',
                    r'id="cc-confirm"[^>]*maxlength="2000"', r'id="cc-disclaimer"[^>]*required'):
            self.assertRegex(h, pat)
        self.assertNotRegex(h, r'id="cc-optin"[^>]*checked')                 # opt-in unticked by default
        self.assertRegex(h, r'id="cc-confirm-wrap" hidden')                   # confirmation hidden until ticked
        self.assertNotRegex(h, r'id="cc-confirm"[^>]*required')               # and not required until ticked
        self.assertIn("conf.required = optin.checked", self.js)
        self.assertIn("40-character commit", h)
        self.assertRegex(h, r'id="cc-disclaimer"[^>]*> <span>' + re.escape(DISCLAIMER) + "</span>")
        for tier in ("quick", "standard", "custom"):
            self.assertIn('name="tier" value="%s"' % tier, h)

    def test_labels_and_copy(self):
        h = self.html
        # r6 (CEO 03:00, REPORT-r5 P1-4): the one AI line, once on this page, in the form terms.
        self.assertEqual(h.count(CC_LINE), 1)
        self.assertNotIn("AI review system", h)
        self.assertIn("<li>" + CC_LINE + "</li>", h)
        self.assertNotIn("SOL checkout is not available", h)
        self.assertIn("Pay in USDC on Solana. The payment session is valid for 24 hours.", h)
        self.assertNotIn("not independent", h)
        self.assertIn("published or customer-provided", h)
        main = h.split("<!-- swl:footer:start -->", 1)[0]   # r4: the site-wide footer tagline speaks for our open-source tools
        text = re.sub(r"<[^>]+>", " ", main) + self.js
        self.assertNotRegex(text, r"(?i)open[- ]source(?! tools under the MIT)")
        for m in re.finditer(r"(?i)\bpublic\b", text):
            self.assertRegex(text[m.start():m.start() + 40], r"(?i)public (registry|list)")
        self.assertNotRegex(text, r"(?i)coming soon|proprietary|exclusive")
        self.assertNotRegex(h, r"(?i)token safety|safety check")

    def test_csp_allows_only_the_order_service_and_rpc(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("connect-src 'self' https://api.solwhalelabs.com https://solana-rpc.publicnode.com;", csp)
        self.assertIn("script-src 'self' https://challenges.cloudflare.com;", csp)   # Turnstile only
        # The checkout reads payment status through PublicNode, so the page says so once, as its own line.
        note = ("Connected-wallet payments use PublicNode's Solana RPC from your browser to check your balance and payment "
                "status and, for some wallets, to send the payment. PublicNode can see your IP address.")
        self.assertEqual(self.html.count(note), 1)
        self.assertIn('<p class="muted small" id="cc-rpc-note">' + note + "</p>", self.html)
        self.assertNotIn("third-party Solana RPC providers", self.html)
        self.assertNotIn("Payment status is checked from your browser", self.html)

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
        self.assertIn("Reviewed by SolWhale Labs</a></strong>. " + CC_LINE + "</p>", r)   # r6: the one AI line on the entry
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
        self.assertIn("Open-source Solana tools and reports.", nfa[0])  # the shared footer line (r4 CONTENT-AUDIT P1-10)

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

    def test_turnstile_wiring(self):
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', self.html).group(1)
        self.assertIn("script-src 'self' https://challenges.cloudflare.com;", csp)
        self.assertIn("frame-src https://challenges.cloudflare.com;", csp)
        for bad in ("unsafe-inline", "unsafe-eval", "*"):
            self.assertNotIn(bad, csp)
        # one widget box inside each form that creates an order (request form, quote acceptance form)
        for form_id, box_id in (("cc-form", "cc-turnstile"), ("cc-quote-form", "cq-turnstile")):
            form = re.search(r'<form id="' + form_id + r'".*?</form>', self.html, re.S).group(0)
            self.assertIn('<div class="swl-turnstile" id="' + box_id + '" hidden></div>', form)
        self.assertLess(self.html.index("/assets/checkout/turnstile.js"), self.html.index("/contract-check/cc.js"))
        # the public site key (not a secret) is set; the browser never handles a secret
        self.assertEqual(self.cfg["turnstile_sitekey"], "0x4AAAAAAGXrz6JsAL2CJ2zI")
        self.assertNotRegex(self.js + self.html, r"(?i)turnstile_secret|secret\s*[:=]")
        # token is sent on both order requests; the widget is waited for and mounted
        self.assertIn("body.turnstile_token = O.turnstileToken(form);", self.js)
        self.assertIn("turnstile_token: O.turnstileToken(qform)", self.js)
        self.assertEqual(self.js.count("T.pending("), 2)
        self.assertIn('T.mount($("cc-turnstile"))', self.js)
        self.assertIn('T.mount($("cq-turnstile"))', self.js)
        self.assertNotIn("cf-turnstile-slot", self.html)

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
        self.assertIn('currency: "USDC"', self.js)
        self.assertNotIn('radio("currency")', self.js)
        self.assertNotIn('radio("cq-currency")', self.js)

    def test_homepage_usdc_only(self):
        home = (CC.parent / "index.html").read_text()
        self.assertNotIn("USDC or SOL", home)
        self.assertIn("plain USDC transfer on Solana", home)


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
