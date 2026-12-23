import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class HomeRedesign(unittest.TestCase):
    def test_meta_and_schema(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn("<title>SolWhale Labs | Website Security Scanner &amp; Business Defence</title>", html)
        self.assertIn("Internet security, made simple.", html)
        self.assertIn("https://solwhalelabs.com/website-scanner/?url={search_term_string}", html)

    def test_scanner_bar_and_no_sensitive_inputs(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        # 23 Dec: grok.com-benchmarked homepage has one centered GET website scanner bar.
        self.assertIn('action="/website-scanner/"', html)
        self.assertIn('name="url"', html)
        self.assertIn('href="/website-scanner/"', html)
        self.assertIn('href="/nullspy/"', html)
        self.assertIn('href="/security/"', html)
        self.assertIn('href="/login/"', html)
        # Strictly forbid any password, seed phrase, or private-key inputs on /, /login/, /account/.
        for rel in ("index.html", "login/index.html", "account/index.html"):
            page = (ROOT / rel).read_text(encoding="utf-8")
            self.assertNotRegex(page, r'(?i)type\s*=\s*["\']password["\']', rel)
            self.assertNotRegex(page, r'(?i)(seed\s*phrase|private\s*key|mnemonic)', rel)
        # 23 Dec 16:16 GMT: the owner dropped the clunky fee sentence.
        self.assertNotRegex(html, "(?i)" + "5% " + "service fee|taken from " + "recovered SOL|shown " + "before you sign")


if __name__ == "__main__":
    unittest.main()
