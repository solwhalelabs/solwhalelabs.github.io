import unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent

class HomeRedesign(unittest.TestCase):
    def test_meta_and_schema(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn("<title>SolWhale Labs | Website Security Scanner &amp; Business Defence</title>", html)
        self.assertIn("Internet security, made simple.", html)
        self.assertIn("https://solwhalelabs.com/website-scanner/?url={search_term_string}", html)

    def test_service_picker_and_neutral_cta(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        # 23 Dec: homepage is a Personal/Business doorway with no tools or inputs.
        self.assertNotIn("<form", html)
        self.assertNotIn("<input", html)
        self.assertIn('href="/tools/#personal">Personal tools</a>', html)
        self.assertIn('href="/website-scanner/">Check your website</a>', html)
        self.assertIn('href="/security/">Business security</a>', html)
        # 23 Dec 16:16 GMT: the owner dropped the clunky fee sentence.
        self.assertNotRegex(html, "(?i)" + "5% " + "service fee|taken from " + "recovered SOL|shown " + "before you sign")

if __name__ == "__main__":
    unittest.main()
