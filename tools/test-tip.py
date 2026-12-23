#!/usr/bin/env python3
"""/tip/ tip jar. Run: python3 tools/test-tip.py"""
import hashlib, re, struct, subprocess, json, unittest
from pathlib import Path
from html import unescape

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "tip" / "index.html"
# The Sales wallet (CEO, 29 Nov 2026). Safety checks these byte-for-byte; nothing else may appear.
SOL = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H"
EVM = "0x672791c02ff009e8ba37A4C59ed9E2e0F67D201d"
# QR files are the ones built and decode-checked by tools/build-donate-qr.py at 079ec5b, unchanged.
QR_SHA = {"qr-sol.svg": "0126dcf174e791da593f19784c2bf4249ba0c9b85e19e41e388a3a3b29634b8b",
          "qr-evm.svg": "0b8fecf0e56bff6736aa8a4002cbc882d508bf2aca87dbfdc98fac1d0705c49e"}
B58 = re.compile(r"(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])")
HEX = re.compile(r"0x[0-9a-fA-F]{40}")


def main_of(src):
    return src.split('<main id="main">', 1)[1].split("</main>", 1)[0]


class Tip(unittest.TestCase):
    def setUp(self):
        self.html = PAGE.read_text(encoding="utf-8")
        self.main = main_of(self.html)

    def test_only_the_sales_addresses(self):
        self.assertEqual(self.main.count('<code class="tip-addr" id="tip-sol-addr">%s</code>' % SOL), 1)
        self.assertEqual(self.main.count('<code class="tip-addr" id="tip-evm-addr">%s</code>' % EVM), 1)
        self.assertEqual(self.main.count('href="solana:%s?label=SolWhale%%20Labs"' % SOL), 1)
        # The shared analytics token is hex and can look like base58; ignore that block.
        html_scan = re.sub(r"<!-- swl:analytics:start -->.*?<!-- swl:analytics:end -->", " ", self.html, flags=re.S)
        for src in (html_scan, (ROOT / "assets/tip/tip.js").read_text()):
            self.assertEqual(set(B58.findall(src)) - {SOL}, set())
            self.assertEqual(set(HEX.findall(src)) - {EVM}, set())
        for p in ROOT.rglob("*.html"):
            if p == PAGE or ".git" in p.parts:
                continue
            t = p.read_text(encoding="utf-8", errors="replace")
            self.assertNotIn(EVM, t, p)

    def test_qr_files_unchanged_and_decode(self):
        for name, sha in QR_SHA.items():
            self.assertEqual(hashlib.sha256((ROOT / "assets/tip" / name).read_bytes()).hexdigest(), sha, name)
        try:
            from PIL import Image  # noqa: F401
            import shutil
            if not shutil.which("zbarimg"):
                self.skipTest("zbarimg not installed")
        except ImportError:
            self.skipTest("Pillow not installed")
        from PIL import Image
        for name, want in (("qr-sol.svg", SOL), ("qr-evm.svg", EVM)):
            s = (ROOT / "assets/tip" / name).read_text()
            d = re.search(r'class="qrline"[^>]*d="([^"]+)"', s).group(1)
            size = int(re.search(r"M0 0h(\d+)v", s).group(1))
            im = Image.new("L", (size, size), 255); px = im.load(); x = y = 0.0
            for cmd, a in re.findall(r"([Mmh])([^Mmh]*)", d):
                n = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", a)]
                if cmd == "M": x, y = n
                elif cmd == "m": x += n[0]; y += n[1]
                else:
                    for i in range(int(round(n[0]))): px[int(x) + i, int(y)] = 0
                    x += n[0]
            out = Path("/tmp/swl-test-tip-%s.png" % name)
            im.resize((size * 8, size * 8), Image.NEAREST).save(out)
            got = subprocess.run(["zbarimg", "-q", "--raw", str(out)], capture_output=True, text=True).stdout.strip()
            self.assertEqual(got, want, name)

    def test_page_patterns_and_links(self):
        h = self.html
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/tip/">', h)
        self.assertIn('<meta property="og:image" content="https://solwhalelabs.com/og-tip.png">', h)
        self.assertNotIn("noindex", h)
        png = (ROOT / "og-tip.png").read_bytes()
        self.assertEqual(struct.unpack(">II", png[16:24]), (1200, 630))
        self.assertIn('src="/assets/tip/tip-jar.webp"', self.main)
        self.assertIn('<script src="/assets/tip/tip.js" defer></script>', self.main)
        self.assertEqual((ROOT / "sitemap.xml").read_text().count("<loc>https://solwhalelabs.com/tip/</loc>"), 1)
        pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap
        work = (ROOT / "work/index.html").read_text()
        self.assertIn('href="/tip/">Support our open-source work</a>', work)
        old = (ROOT / "solwhale-watch/tip/index.html").read_text()
        self.assertIn('content="0;url=/tip/"', old)
        self.assertIn('data-to="/tip/"', old)
        self.assertIn('<link rel="canonical" href="https://solwhalelabs.com/tip/">', old)
        for p in ROOT.rglob("index.html"):
            t = p.read_text(encoding="utf-8", errors="replace")
            if "<!-- swl:footer:start -->" in t:
                pass  # 2.0 rebrand (23 Dec): link removed from the 14-link global footer; page stays reachable via /tools/ and sitemap

    def test_copy_says_so_when_clipboard_fails(self):
        js = r"""
const fs=require('fs');const src=fs.readFileSync(process.argv[1],'utf8');
function run(clip){const target={textContent:' %s ',id:'a'};let handler;const btn={textContent:'Copy address',getAttribute:()=> 'a',addEventListener:(e,f)=>{handler=f}};
const document={querySelectorAll:()=>[btn],getElementById:()=>target,createRange:()=>({selectNodeContents(){}})};
const window={navigator:clip===undefined?{}:{clipboard:clip},getSelection:()=>({removeAllRanges(){},addRange(){}}),setTimeout(){}};
new Function('document','window',src)(document,window);handler();return new Promise(r=>setTimeout(()=>r(btn.textContent),5));}
(async()=>{const seen=[];const out=[await run(undefined),await run({writeText:v=>{seen.push(v);return Promise.resolve()}}),await run({writeText:()=>Promise.reject(new Error('no'))})];console.log(JSON.stringify({out,seen}));})();
""" % SOL
        r = subprocess.run(["node", "-e", js, str(ROOT / "assets/tip/tip.js")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        got = json.loads(r.stdout)
        self.assertEqual(got["out"], ["Couldn't copy. Select the address instead.", "Copied", "Couldn't copy. Select the address instead."])
        self.assertEqual(got["seen"], [SOL])

    def test_tone(self):
        text = unescape(re.sub(r"(?s)<[^>]+>", " ", re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", self.main)))
        for bad in (r"\bfree\b", r"\bplease\b", r"\bbeg", r"\bdonat", r"\bevery bit\b", r"\bguarantee", r"\bAI\b", r"\bbots?\b", r"\bbeta\b"):
            self.assertIsNone(re.search(bad, text, re.I), bad)


class TipGiftLine(unittest.TestCase):
    def test_tips_are_gifts(self):
        # CONTENT-AUDIT P0-7: a tip buys nothing.
        h = (ROOT / "tip" / "index.html").read_text(encoding="utf-8")
        self.assertIn("Tips are gifts: they don&rsquo;t buy a product or a share of anything.", h)


if __name__ == "__main__":
    unittest.main()
