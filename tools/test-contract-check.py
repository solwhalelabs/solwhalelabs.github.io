#!/usr/bin/env python3
"""Checks for the Contract Check page: Stripe checkout, prices and terms."""
import json
import re
import unittest
from pathlib import Path

CC = Path(__file__).resolve().parent.parent / "contract-check"

class ContractCheckPage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (CC / "index.html").read_text()

    def test_stripe_checkout(self):
        h = self.html
        for key, amount in (("contract-check-quick", "49"), ("contract-check-standard", "149")):
            self.assertRegex(h, r'href="https://buy\.stripe\.com/[^"]+"[^>]*data-stripe-service="' + key + '"')
            self.assertIn('<span data-eur="' + amount + '">€' + amount + '</span>', h)
        self.assertIn('data-eur="299"', h)
        self.assertIn("mailto:hello@solwhalelabs.com?subject=Contract%20Check%20quote", h)
        self.assertIn("/terms/#contract-check", h)
        self.assertIn("One re-check of the listed issues is included", h)
        self.assertNotRegex(h.lower(), r"solana[ -]?pay|paid in usdc|pay in usdc")
        self.assertNotIn("/assets/checkout/", h)

    def test_structured_data_and_documents(self):
        data = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html, re.S).group(1))
        service = next(n for n in data["@graph"] if n.get("@type") == "Service")
        self.assertEqual(service["offers"]["priceCurrency"], "EUR")
        self.assertEqual(service["offers"]["lowPrice"], "49.00")
        self.assertEqual(service["offers"]["highPrice"], "299.00")
        for p in ("terms", "process", "report-template", "sample-report", "registry"):
            self.assertTrue((CC / p / "index.html").exists(), p)

if __name__ == "__main__":
    unittest.main()
