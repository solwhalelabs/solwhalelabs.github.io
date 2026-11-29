#!/usr/bin/env python3
"""The official RPC URL is exempt only inside a CSP connect-src, not in visible copy.

Run: python3 tools/test-wordcheck-csp-exempt.py
"""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("wordcheck", ROOT / "tools" / "wordcheck.py")
WC = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(WC)

URL = "https://api.mainnet-beta.solana.com"
CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self'; "
    "img-src 'self' data:; font-src 'none'; "
    f"connect-src 'self' {URL}; "
    "frame-src 'none'; manifest-src 'self'; base-uri 'none'; form-action 'none'"
)


def hits_for(html, name="page.html"):
    return WC.copy_hits(name, html)


def page(extra_head="", body=""):
    return (
        "<!doctype html><html lang=\"en\"><head>"
        f"<meta http-equiv=\"Content-Security-Policy\" content=\"{CSP}\">"
        f"{extra_head}"
        "</head><body>"
        f"{body}"
        "</body></html>"
    )


class CspRpcExemption(unittest.TestCase):
    def test_url_in_csp_connect_src_is_exempt(self):
        h = page(body="<p>Look up a token. Results come from Solana RPC.</p>")
        self.assertEqual(hits_for(h), [])

    def test_url_in_paragraph_still_fails(self):
        h = page(body=f"<p>Endpoint: {URL}</p>")
        hits = hits_for(h)
        self.assertTrue(hits, "expected a copy-tier hit for a paragraph")
        self.assertTrue(any("mainnet-beta" in x or "beta" in x for x in hits), hits)

    def test_url_in_title_still_fails(self):
        h = page(extra_head=f"<title>Using {URL}</title>")
        hits = hits_for(h)
        self.assertTrue(hits, "expected a copy-tier hit for a title")
        self.assertTrue(any("mainnet-beta" in x or "beta" in x for x in hits), hits)

    def test_url_in_meta_description_still_fails(self):
        h = page(extra_head=f'<meta name="description" content="Uses {URL}">')
        hits = hits_for(h)
        self.assertTrue(hits, "expected a copy-tier hit for a meta description")
        self.assertTrue(any("mainnet-beta" in x or "beta" in x for x in hits), hits)

    def test_url_in_alt_still_fails(self):
        h = page(body=f'<img src="/og.png" alt="Uses {URL}">')
        hits = hits_for(h)
        self.assertTrue(hits, "expected a copy-tier hit for alt text")
        self.assertTrue(any("mainnet-beta" in x or "beta" in x for x in hits), hits)

    def test_longer_host_in_csp_is_not_exempt(self):
        csp = CSP.replace(URL, URL + ".evil.example")
        h = (
            "<!doctype html><html lang=\"en\"><head>"
            f"<meta http-equiv=\"Content-Security-Policy\" content=\"{csp}\">"
            "</head><body><p>Look up a token.</p></body></html>"
        )
        hits = hits_for(h)
        self.assertTrue(hits, "a longer host that only starts with the official URL must still fail")
        self.assertTrue(any("mainnet-beta" in x or "beta" in x for x in hits), hits)

    def test_content_before_http_equiv_still_exempt_in_csp_only(self):
        h = (
            "<!doctype html><html lang=\"en\"><head>"
            f"<meta content=\"{CSP}\" http-equiv=\"Content-Security-Policy\">"
            "</head><body><p>Look up a token.</p></body></html>"
        )
        self.assertEqual(hits_for(h), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
