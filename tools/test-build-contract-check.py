#!/usr/bin/env python3
"""Checks for tools/build-contract-check.py: all five pages are checked before any is written,
and a rebuild never overwrites a redirect stub such as contract-check/terms/.
Run: CC_SOURCES=<dir with the approved Markdown> python3 tools/test-build-contract-check.py
(standard library only; works on a temp copy; the source test is skipped without CC_SOURCES).
Also checks that 'guaranteed' writes nothing, and that all five rendered pages pass tools/site.py --check."""
import hashlib
import importlib.util
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
import os
SOURCES = Path(os.environ.get("CC_SOURCES", "")) if os.environ.get("CC_SOURCES") else Path("/nonexistent")   # dir with the approved Markdown
SLUGS = ("terms", "process", "report-template", "sample-report", "registry")


def load(root):
    spec = importlib.util.spec_from_file_location("build_cc", root / "tools" / "build-contract-check.py")
    b = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(b)
    b.ROOT, b.OUT = root, root / "contract-check"
    return b


def digests(root):
    return {s: hashlib.sha256((root / "contract-check" / s / "index.html").read_bytes()).hexdigest() for s in SLUGS}


class BuildContractCheck(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / "contract-check", self.tmp / "contract-check")
        shutil.copytree(ROOT / "tools", self.tmp / "tools")
        shutil.copytree(ROOT / "_partials", self.tmp / "_partials")
        self.b = load(self.tmp)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def clean_docs(self):
        page = self.b.page
        return {s: page(s, "Page " + s, "A Contract Check page.", "<h1>Page %s</h1><p>Plain text.</p>" % s) for s in SLUGS}

    def test_terms_is_a_redirect_stub(self):
        self.assertTrue(self.b.is_redirect(self.tmp / "contract-check" / "terms" / "index.html"))

    @unittest.skipUnless(SOURCES.is_dir(), "approved Markdown not on this machine")
    def test_approved_sources_match_committed_pages(self):
        # Cleaned sources should rebuild the four committed pages and leave the terms stub alone.
        before = digests(self.tmp)
        self.b.main(SOURCES)
        self.assertEqual(digests(self.tmp), before)
        self.assertTrue(self.b.is_redirect(self.tmp / "contract-check" / "terms" / "index.html"))

    def test_one_bad_page_blocks_all(self):
        docs = self.clean_docs()
        self.assertEqual(self.b.problems(docs), [])
        docs["sample-report"] = docs["sample-report"].replace("Plain text.", "Reviewed, not a guarantee of anything.")
        docs["registry"] = docs["registry"].replace("Plain text.", "A " + "fr" + "ee check.")
        bad = self.b.problems(docs)
        self.assertTrue(any("sample-report" in x and "retired" in x for x in bad), bad)
        self.assertTrue(any("registry" in x for x in bad), bad)

    def test_word_check_runs_on_rendered_pages(self):
        docs = self.clean_docs()
        docs["process"] = docs["process"].replace("Plain text.", "This is " + "sa" + "fe.")
        self.assertTrue(any("process" in x for x in self.b.problems(docs)))

    def test_redirect_never_overwritten(self):
        terms = self.tmp / "contract-check" / "terms" / "index.html"
        before = terms.read_bytes()
        written, kept = self.b.write_all(self.clean_docs())
        self.assertEqual(terms.read_bytes(), before)
        self.assertEqual(kept, ["terms"])
        self.assertEqual(written, ["process", "report-template", "sample-report", "registry"])

    def test_registry_entry_matches_committed_page(self):
        if not SOURCES.is_dir():
            self.skipTest("approved Markdown not on this machine")
        # Safety N1: publish() applies site_copy() before writing, so compare what publish() would write.
        body = self.b.site_copy(self.b.registry((SOURCES / "REGISTRY-RULES.md").read_text()))
        com = (ROOT / "contract-check" / "registry" / "index.html").read_text()
        art = lambda t: t[t.index('<article class="card cc-entry"'):t.index("</article>", t.index('<article class="card cc-entry"'))]
        self.assertEqual(art(body), art(com))
        self.assertIn('<a class="swl-reviewed" href="/contract-check/process/">Reviewed by SolWhale Labs</a>', art(body))

    def test_generator_reproduces_committed_pages(self):
        # Safety N1: the generator run on the approved Markdown (with the site copy step) must give the committed pages.
        if not SOURCES.is_dir():
            self.skipTest("approved Markdown not on this machine")
        import shutil, subprocess, tempfile
        with tempfile.TemporaryDirectory() as tmp:
            shutil.copytree(ROOT, tmp + "/site", ignore=shutil.ignore_patterns(".git", "node_modules"))
            r = subprocess.run([sys.executable, tmp + "/site/tools/build-contract-check.py", str(SOURCES)], cwd=tmp + "/site", capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            for rel in ("contract-check/process/index.html", "contract-check/report-template/index.html",
                        "contract-check/sample-report/index.html", "contract-check/registry/index.html"):
                self.assertEqual((Path(tmp) / "site" / rel).read_text(), (ROOT / rel).read_text(), rel)
                self.assertNotIn("review team", (ROOT / rel).read_text(), rel)


    def test_inflected_fail_words_are_caught(self):
        docs = self.clean_docs()
        docs["process"] = docs["process"].replace("Plain text.", "High scores and delving follow.")
        bad = " ".join(self.b.problems(docs)).lower()
        self.assertIn("scores", bad)
        self.assertIn("delving", bad)

    def test_signaling_passes(self):
        docs = self.clean_docs()
        docs["process"] = docs["process"].replace("Plain text.", "A WebRTC signaling server is used.")
        self.assertEqual(self.b.problems(docs), [])

    def test_registry_guarantee_exemption_is_registry_only(self):
        sentence = "The client states or implies that SolWhale Labs guarantees, insures or certifies anything."
        docs = self.clean_docs()
        docs["registry"] = docs["registry"].replace("Plain text.", sentence)
        self.assertEqual(self.b.problems(docs), [])
        docs = self.clean_docs()
        docs["process"] = docs["process"].replace("Plain text.", sentence)
        bad = " ".join(self.b.problems(docs)).lower()
        self.assertIn("process", bad)
        self.assertIn("guarantees", bad)
        docs = self.clean_docs()
        docs["sample-report"] = docs["sample-report"].replace("Plain text.", sentence)
        bad = " ".join(self.b.problems(docs)).lower()
        self.assertIn("sample-report", bad)
        self.assertIn("guarantees", bad)

    def test_marginfi_v2_is_exempt_but_other_v2_is_not(self):
        docs = self.clean_docs()
        docs["process"] = docs["process"].replace("Plain text.", "Support for marginfi v2 is listed.")
        self.assertEqual(self.b.problems(docs), [])
        docs["process"] = docs["process"].replace("marginfi v2", "protocol v2")
        bad = " ".join(self.b.problems(docs)).lower()
        self.assertIn("v2", bad)

    def test_marginfi_v2_dot_one_is_refused(self):
        docs = self.clean_docs()
        docs["process"] = docs["process"].replace("Plain text.", "Support for marginfi v2.1 is listed.")
        bad = " ".join(self.b.problems(docs)).lower()
        self.assertIn("v2", bad)

    def test_guaranteed_writes_nothing(self):
        docs = self.clean_docs()
        self.assertEqual(self.b.problems(docs), [])
        docs["sample-report"] = docs["sample-report"].replace("Plain text.", "This result is guaranteed.")
        before = digests(self.tmp)
        with self.assertRaises(SystemExit) as cm:
            self.b.publish(docs)
        self.assertIn("Nothing written", str(cm.exception))
        self.assertTrue(any("guaranteed" in x.lower() for x in str(cm.exception).splitlines()), cm.exception)
        self.assertEqual(digests(self.tmp), before)

    def test_site_checks_run_in_memory(self):
        docs = self.clean_docs()
        docs["process"] = docs["process"].replace("/assets/site.css", "/assets/swl.css")
        bad = self.b.problems(docs)
        self.assertTrue(any("process" in x and "stylesheet" in x for x in bad), bad)

    def test_all_five_pages_pass_site_check(self):
        docs = self.clean_docs()
        self.assertEqual(len(docs), 5)
        self.assertEqual(self.b.problems(docs), [])
        check_root = Path(tempfile.mkdtemp())
        try:
            for slug, doc in docs.items():
                target = check_root / "contract-check" / slug / "index.html"
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(doc)
            import subprocess
            proc = subprocess.run(
                [sys.executable, str(ROOT / "tools" / "site.py"), "--check", str(check_root)],
                capture_output=True, text=True,
            )
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
            self.assertIn("OK", proc.stdout)
        finally:
            shutil.rmtree(check_root)


if __name__ == "__main__":
    sys.exit(unittest.main(verbosity=1))
