#!/usr/bin/env python3
"""PWA checks: manifest fields, icon files and sizes, manifest link and theme-color on every page, and the
rules in sw.js and assets/sw-register.js. tools/test-pwa-sw.js runs sw.js against a mock browser.
Run: python3 tools/test-pwa.py   (standard library only)"""
import json, os, re, struct, subprocess, unittest, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SW = (ROOT / "sw.js").read_text(encoding="utf-8")
REG = (ROOT / "assets" / "sw-register.js").read_text(encoding="utf-8")
MANIFEST = json.loads((ROOT / "manifest.webmanifest").read_text(encoding="utf-8"))
SKIP = ("_partials/", "autocall/app/")


def png_info(path):
    d = path.read_bytes()
    assert d[:8] == b"\x89PNG\r\n\x1a\n", path
    i, chunks, size, text = 8, [], None, {}
    while i < len(d):
        n, = struct.unpack(">I", d[i:i + 4]); typ = d[i + 4:i + 8].decode(); body = d[i + 8:i + 8 + n]
        chunks.append(typ)
        if typ == "IHDR": size = struct.unpack(">II", body[:8])
        if typ == "tEXt": k, _, v = body.partition(b"\0"); text[k.decode()] = v.decode("latin-1")
        i += 12 + n
    return size, chunks, text


def pages():
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if not x.startswith(".") and x != "node_modules"]
        for f in files:
            if f.endswith(".html"):
                p = Path(d) / f; rel = p.relative_to(ROOT).as_posix()
                t = p.read_text(encoding="utf-8")
                if rel.startswith(SKIP) or 'content="redirect"' in t:
                    continue
                yield rel, t


class Manifest(unittest.TestCase):
    def test_fields(self):
        m = MANIFEST
        self.assertEqual(m["name"], "SolWhale Labs")
        self.assertEqual(m["short_name"], "SolWhale")
        self.assertEqual(m["start_url"], "/check/")
        self.assertEqual(m["scope"], "/")
        self.assertEqual(m["display"], "standalone")
        self.assertEqual(m["theme_color"], "#07090d")   # cyber-obsidian background, 20 Dec
        self.assertEqual(m["background_color"], "#07090d")
        self.assertTrue((ROOT / "check" / "index.html").exists())
        self.assertTrue(m["start_url"].startswith(m["scope"]))

    def test_icons(self):
        want = {("192x192", "any"), ("512x512", "any"), ("192x192", "maskable"), ("512x512", "maskable")}
        self.assertEqual({(i["sizes"], i["purpose"]) for i in MANIFEST["icons"]}, want)
        for i in MANIFEST["icons"] + [x for s in MANIFEST["shortcuts"] for x in s["icons"]]:
            self.assertEqual(i["type"], "image/png")
            f = ROOT / i["src"].lstrip("/")
            self.assertTrue(f.is_file(), i["src"])
            w, h = map(int, i["sizes"].split("x"))
            size, chunks, text = png_info(f)
            self.assertEqual(size, (w, h), i["src"])
            self.assertEqual(set(chunks) - {"IHDR", "IDAT", "IEND", "tEXt"}, set(), i["src"])
            self.assertEqual(text, {"Title": "SolWhale Labs", "Author": "SolWhale Labs", "Copyright": "SolWhale Labs"}, i["src"])

    def test_shortcuts_inside_scope(self):
        for s in MANIFEST["shortcuts"]:
            self.assertTrue(s["url"].startswith("/"))
            self.assertTrue((ROOT / s["url"].strip("/") / "index.html").is_file(), s["url"])


class Pages(unittest.TestCase):
    def test_every_page_links_manifest_icon_theme_and_register(self):
        n = 0
        for rel, t in pages():
            n += 1
            self.assertEqual(t.count('<link rel="manifest" href="/manifest.webmanifest">'), 1, rel)
            self.assertIn('<link rel="apple-touch-icon"', t, rel)
            self.assertIn('<meta name="theme-color" content="%s">' % MANIFEST["theme_color"], t, rel)
            self.assertIn('<meta name="color-scheme" content="dark">', t, rel)
            self.assertIn('<link rel="stylesheet" href="/assets/site.css?v=rebrand2">', t, rel)
            self.assertNotIn('href="/assets/site.css"', t.replace('/assets/site.css?v=rebrand2', ''), rel)
            self.assertTrue(
                t.index('<meta charset="utf-8">') < t.index('<meta name="color-scheme" content="dark">') < t.index('<meta name="theme-color"'),
                rel + " color-scheme must sit after charset and before theme-color",
            )
            self.assertIn("manifest-src 'self'", t, rel)
            self.assertEqual(t.count('<script src="/assets/sw-register.js" defer></script>'), 1, rel)
            csp = re.search(r'Content-Security-Policy" content="([^"]+)"', t).group(1)
            self.assertNotIn("worker-src", csp, rel)           # a worker falls back to script-src 'self'
            self.assertRegex(csp, r"script-src 'self'", rel)
        self.assertGreater(n, 50)

    def test_install_button_in_footer_only(self):
        f = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8")
        self.assertEqual(len(re.findall(r"\bdata-install[\s>]", f)), 1)
        self.assertEqual(f.count("data-install-hint"), 1)
        self.assertIn(">Install app</button>", f)
        self.assertIn("To add this site to your Home Screen, tap Share, then Add to Home Screen.", f)
        # Both start hidden; the script reveals one of them only when it should.
        btn = re.search(r"<button[^>]*data-install[^>]*>", f).group(0)
        hint = re.search(r"<p[^>]*data-install-hint[^>]*>", f).group(0)
        self.assertIn(" hidden", btn)
        self.assertIn(" hidden", hint)
        # No install control outside the shared footer (redirect stubs have no footer).
        n_btn = n_hint = 0
        for rel, t in pages():
            n_btn += t.count('data-install ')
            n_hint += t.count("data-install-hint")
            self.assertEqual(t.count(">Install app</button>"), 1, rel)
            self.assertEqual(t.count("data-install-hint"), 1, rel)
        self.assertGreater(n_btn, 50)
        self.assertGreater(n_hint, 50)

    def test_register_script_hides_in_standalone_and_hints_on_ios_safari(self):
        self.assertIn("(display-mode: standalone)", REG)
        self.assertIn("navigator.standalone", REG)
        self.assertIn("beforeinstallprompt", REG)
        self.assertIn("appinstalled", REG)
        self.assertIn("data-install-hint", REG)
        self.assertIn("Add to Home Screen", REG)
        r = subprocess.run(["node", str(ROOT / "tools" / "test-sw-register.js")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class ServiceWorker(unittest.TestCase):
    def test_cache_name_versioned_and_old_caches_deleted(self):
        self.assertRegex(SW, r'const VERSION = "\d{4}-\d{2}-\d{2}-r\d+";')
        self.assertIn('const CACHE = "swl-pwa-" + VERSION;', SW)
        for s in ("caches.delete", "k !== CACHE", "self.clients.claim()", "self.skipWaiting()"):
            self.assertIn(s, SW)

    def test_skips_cross_origin_and_non_get(self):
        self.assertIn('if (req.method !== "GET") return;', SW)
        self.assertIn("if (url.origin !== self.location.origin) return;", SW)
        self.assertIn('req.headers.has("range")', SW)

    def test_no_cross_origin_host_is_named_as_cached(self):
        code = "\n".join(l for l in SW.splitlines() if not l.lstrip().startswith(("/*", "*", "//")))
        self.assertNotRegex(code, r"https?://")
        for host in ("check-api", "publicnode", "alchemy", "ankr", "coingecko", "helius"):
            self.assertNotIn(host, code.lower())
        self.assertNotIn("no-cors", code)

    def test_query_pages_never_stored(self):
        self.assertIn('if (url.search === "" && storable(res)) await putSafe(cache, shellKey(url), res.clone());', SW)
        self.assertIn("return url.origin + url.pathname;", SW)
        puts = re.findall(r"await putSafe\(cache, ([^,]+),", SW)
        self.assertEqual(sorted(puts), ["req.url", "shellKey(url)", "shellKey(url)"])

    def test_checkout_and_payment_paths_pass_through(self):
        for path in ("/assets/checkout/", "/solwhale-watch-pay/", "/sw.js",
                     "/assets/dust-sweeper/", "/assets/wallet.js", "/assets/wallet-detect.js",
                     "/assets/wallets/", "/assets/evm-token-check/", "/dust-sweeper",
                     "/autocall/", "/contract-check/", "/sol-token-check/"):
            self.assertIn('"%s"' % path, SW, path)
        self.assertNotIn('"/dust-sweeper/"', SW.split("const SHELL", 1)[1].split("]", 1)[0])
        # "/dust-sweeper" (no trailing slash) also matches /dust-sweeper/ via startsWith.
        self.assertIn('url.pathname.startsWith(p)', SW)

    def test_privacy_mentions_device_copies(self):
        priv = (ROOT / "privacy" / "index.html").read_text(encoding="utf-8")
        self.assertIn("If you install the site as an app or your browser keeps it for offline use, it stores copies of our pages, styles, scripts and icons on your device. It stores no addresses you paste, lookup results or wallet data. Clearing this site's data in your browser removes them.", priv)

    def test_manifest_description(self):
        self.assertEqual(MANIFEST["description"], "Paste a wallet, token, program or transaction on Solana, Base, Ethereum or Robinhood Chain and get a risk result. Dust Sweeper gets back SOL from empty token accounts for a 5% fee on the rent returned.")

    def test_register_script_is_quiet(self):
        self.assertIn('"serviceWorker" in navigator', REG)
        self.assertIn('register("/sw.js", { scope: "/" }).catch(', REG)
        self.assertNotIn("localStorage", REG)
        self.assertNotIn("fetch(", REG)
        self.assertNotIn("XMLHttpRequest", REG)

    def test_behaviour_against_mock_browser(self):
        r = subprocess.run(["node", str(ROOT / "tools" / "test-pwa-sw.js")], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
