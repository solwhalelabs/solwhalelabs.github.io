#!/usr/bin/env python3
"""Request a tool (/request/) and the requests board (/requests/). Standard library only."""
import importlib.util, json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQ = (ROOT / "request" / "index.html").read_text(encoding="utf-8")
BOARD = (ROOT / "requests" / "index.html").read_text(encoding="utf-8")
JS = (ROOT / "assets" / "request" / "request.js").read_text(encoding="utf-8")
DATA = json.loads((ROOT / "data" / "requests.json").read_text(encoding="utf-8"))
spec = importlib.util.spec_from_file_location("br", ROOT / "tools" / "build-requests.py")
br = importlib.util.module_from_spec(spec); spec.loader.exec_module(br)


class RequestForm(unittest.TestCase):
    def test_fields(self):
        for name in ("tool_name", "what", "who"):
            self.assertRegex(REQ, r'name="%s"[^>]*required' % name)
        self.assertIn('name="cost" value="no_charge"', REQ)
        self.assertIn('name="cost" value="paid"', REQ)
        self.assertIn(">No charge<", REQ)
        for v, label in (("under_10", "Under $10"), ("10_50", "$10 to $50"), ("50_plus", "$50 or more"), ("custom", "Custom quote")):
            self.assertIn('name="price_band" value="%s"' % v, REQ)
            self.assertIn("<span>%s</span>" % label, REQ)
        self.assertIn('id="rq-band-set" hidden', REQ)   # price bands only after "Paid"

    def test_estimates_are_labelled(self):
        # r5 Safety F2 + CEO 02:11: target months stay, labelled as estimates, with one plain line.
        self.assertEqual(BOARD.count("Best guesses, not promises; they can move."), 1)
        planned = [r for r in DATA["requests"] if r["status"] in ("Planned", "In build")]
        self.assertEqual(BOARD.count("<dt>Target (estimate)</dt>"), len(planned))
        self.assertNotIn("<dt>Target</dt>", BOARD)

    def test_board_has_no_placeholders(self):
        # CEO r5: roadmap "Next" items are Planned with an estimate and a target month; no "Set once…" filler,
        # and Wallet Health Check carries no price tag until a price is decided.
        self.assertNotIn("Set once", BOARD)
        self.assertNotIn("once it is planned", BOARD)
        # r6 (CEO 03:00, REPORT-r5 P1-2): cost from our product notes: SHIP-48H.md:77 "free tool #2 is now 'Wallet Health Check'".
        whc = [r for r in DATA["requests"] if r["id"] == "wallet-health-check"][0]
        self.assertEqual(whc.get("cost"), "No charge")
        we = [r for r in DATA["requests"] if r["id"] == "worked-examples"][0]
        self.assertEqual((we["estimate"], we["target"]), ("2–3 weeks, after the 1–8 Dec hackathon", "2027-01"))
        for r in DATA["requests"]:
            if r["source"] == "From our roadmap":
                self.assertEqual(r["status"], "Planned", r["id"])
        self.assertIn('<h2 class="h-sub" id="how-a-request-moves">How a request moves</h2>', BOARD)
        # A reviewing item shows its status once and nothing else.
        rev = dict(DATA["requests"][0], status="Reviewing", estimate=None, target=None)
        out = br.render(dict(DATA, requests=[rev]))
        self.assertEqual(out.count("Reviewing"), 1)
        self.assertNotIn("<dl", out)

    def test_never_posts_to_the_order_intake(self):
        # Until POST /request is deployed, nothing on this page talks to the order service or the checkout.
        for bad in ("api.solwhalelabs.com", "/order", "/contract-check", "fetch(", "XMLHttpRequest", "sendBeacon", "/assets/checkout/"):
            self.assertNotIn(bad, JS, bad)
            self.assertNotIn(bad, REQ.split("<!-- swl:header:start -->")[0], bad)
        self.assertNotRegex(REQ, r"<form[^>]*\baction=")
        csp = re.search(r'Content-Security-Policy" content="([^"]+)"', REQ).group(1)
        self.assertIn("connect-src 'self' https://cloudflareinsights.com;", csp)
        self.assertIn("form-action 'none'", csp)
        self.assertIn('var TO = "hello@solwhalelabs.com";', JS)
        self.assertIn('"mailto:" + TO', JS)
        self.assertIn('<script src="/assets/request/request.js" defer></script>', REQ)

    def test_no_email_app_fallback(self):
        # CEO r5 / REPORT-r4 P1-6: a visible fallback with a copy button; plain JS in the existing file, no network.
        self.assertIn('No email app? Send it to <strong id="rq-to">hello@solwhalelabs.com</strong>', REQ)
        self.assertIn('<button type="button" class="btn btn-outline btn-small" id="rq-copy">Copy address</button>', REQ)
        self.assertIn("clipboard.writeText(TO)", JS)
        self.assertIn("If nothing opens, write to", JS)
        self.assertNotIn("Your email stays with us", REQ)
        self.assertNotIn("<script>", REQ)   # no inline script, so the CSP stays script-src 'self'

    def test_privacy_wording(self):
        self.assertIn("We never publish it, and the requests board never shows names or email addresses.", REQ)
        self.assertIn('href="/privacy/#tool-requests"', REQ)
        priv = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")
        self.assertIn('<h2 id="tool-requests">Tool requests</h2>', priv)
        self.assertIn("We never publish it, and we never publish a request as you wrote it", priv)

    def test_links_sitemap_og(self):
        header = (ROOT / "_partials" / "header.html").read_text(encoding="utf-8")
        footer = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")
        self.assertIn('href="/tools/">Tools</a>', header)
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        for page in ("tools", "work", "roadmap"):
            self.assertIn('href="/request/"', (ROOT / page / "index.html").read_text(encoding="utf-8"), page)
        self.assertIn('href="/requests/"', (ROOT / "roadmap" / "index.html").read_text(encoding="utf-8"))
        sm = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
        for u in ("request", "requests"):
            self.assertIn("<loc>https://solwhalelabs.com/%s/</loc>" % u, sm)
        self.assertTrue((ROOT / "og-request.png").is_file())
        for h in (REQ, BOARD):
            self.assertIn('content="https://solwhalelabs.com/assets/og-solwhale-2026.png"', h)
            self.assertEqual(h.count("<h1"), 1)


class Board(unittest.TestCase):
    def test_schema(self):
        self.assertEqual(br.problems(DATA), [])
        self.assertGreaterEqual(len(DATA["requests"]), 1)

    def test_no_emails_or_links_in_json(self):
        raw = (ROOT / "data" / "requests.json").read_text(encoding="utf-8")
        self.assertNotRegex(raw, r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}")
        bad = json.loads(raw); bad["requests"][0]["description"] = "Ask me at someone@example.org about it."
        self.assertTrue(any("email" in p for p in br.problems(bad)))
        bad = json.loads(raw); bad["requests"][0]["status"] = "Planned"; bad["requests"][0]["estimate"] = None
        self.assertTrue(any("estimate" in p for p in br.problems(bad)))
        bad = json.loads(raw); bad["requests"][0]["status"] = "Not planned"
        self.assertTrue(any("reason" in p for p in br.problems(bad)))
        bad = json.loads(raw); bad["requests"][0]["contact"] = "x"
        self.assertTrue(any("unknown fields" in p for p in br.problems(bad)))

    def test_seeds_match_the_roadmap(self):
        road = (ROOT / "roadmap" / "index.html").read_text(encoding="utf-8")
        nxt = road.split('<h2 id="next">Next</h2>', 1)[1].split('<h2 id="later">', 1)[0]
        for r in DATA["requests"]:
            if r["source"] == "From our roadmap":
                self.assertIn(r["status"], ("Received", "Reviewing", "Planned", "In build"))
                key = r["title"].split(" in ")[0].replace("Search Token Check by", "Search by")
                self.assertIn(key.split(" ")[0], nxt, r["id"])

    def test_board_matches_json(self):
        self.assertEqual(br.render(DATA), BOARD[BOARD.index(br.START):BOARD.index(br.END) + len(br.END)])
        for r in DATA["requests"]:
            self.assertIn('id="%s"' % r["id"], BOARD)
        self.assertNotRegex(BOARD.split("<!-- swl:footer:start -->")[0].split("<!-- swl:header:end -->")[1], r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
