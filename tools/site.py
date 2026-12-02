#!/usr/bin/env python3
"""SolWhale Labs shared shell: one header, one footer, one stylesheet on every page.

The header and footer live in _partials/header.html and _partials/footer.html (this repo,
solwhalelabs.github.io, is the single source). Every page carries them between markers:

    <!-- swl:header:start --> ... <!-- swl:header:end -->
    <!-- swl:footer:start --> ... <!-- swl:footer:end -->

Usage:
    python3 tools/site.py --write [ROOT ...]   inject the partials into every page under ROOT
    python3 tools/site.py --check [ROOT ...]   FAIL if any page's header/footer differs from the source,
                                              links any stylesheet other than /assets/site.css (plus PAGE_CSS),
                                              or does not say "Not financial advice" exactly once
ROOT defaults to this repo. Pass other repo checkouts to check them against this repo's partials.
Redirect stubs (<meta name="swl-page" content="redirect">) are skipped for the shell rules.
The AutoCall web app under autocall/app/ is skipped too: it is a Vite SPA with its own
CSS and React inline styles, framed by the thin v5 wrapper at autocall/index.html. That wrapper
is still checked like every other page. The skip is path-only (autocall/app/), not a meta tag,
so a stray embedded-app marker cannot drop shell checks on another page. This is narrower than
exempting all of /autocall/.
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.dirname(HERE)
SKIP_DIRS = {".git", "node_modules", "_partials", "vendor", "tests", "test", ".github"}
CSS_HREF = "/assets/site.css"
# Page stylesheets allowed after site.css, each with its reason. Keep this list short.
PAGE_CSS = {
    "/assets/dust-sweeper/dust-sweeper.css": "Dust Sweeper page and home scan module; kept out of site.css until the relaunch merge",
}


def partial(name, src=SRC):
    with open(os.path.join(src, "_partials", name + ".html"), encoding="utf-8") as f:
        return f.read().strip("\n")


def pages(root):
    for d, dirs, files in os.walk(root):
        dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS and not x.startswith("."))
        for fn in sorted(files):
            if fn.endswith(".html"):
                yield os.path.join(d, fn)


def block_re(name):
    return re.compile(r"<!-- swl:%s:start -->\n?(.*?)\n?<!-- swl:%s:end -->" % (name, name), re.S)


def is_redirect(text):
    return 'name="swl-page" content="redirect"' in text


def is_embedded_app(rel, text):
    """Skip the framed AutoCall SPA by path only; the /autocall/ wrapper remains checked."""
    rel = rel.replace(os.sep, "/")
    return rel.startswith("autocall/app/")


def write(root, parts):
    changed = 0
    for p in pages(root):
        t = open(p, encoding="utf-8").read()
        if is_redirect(t) or is_embedded_app(os.path.relpath(p, root), t):
            continue
        n = t
        for name, body in parts.items():
            n = block_re(name).sub(lambda m: "<!-- swl:%s:start -->\n%s\n<!-- swl:%s:end -->" % (name, body, name), n)
        if n != t:
            open(p, "w", encoding="utf-8").write(n)
            changed += 1
    return changed


def check(root, parts):
    errs = []
    for p in pages(root):
        rel = os.path.relpath(p, root)
        t = open(p, encoding="utf-8").read()
        if is_redirect(t) or is_embedded_app(rel, t):
            continue
        for name, body in parts.items():
            found = block_re(name).findall(t)
            if len(found) != 1:
                errs.append("%s: expected exactly one %s block, found %d" % (rel, name, len(found)))
            elif found[0].strip("\n") != body:
                errs.append("%s: %s differs from _partials/%s.html (run tools/site.py --write)" % (rel, name, name))
        sheets = re.findall(r'<link[^>]+rel="stylesheet"[^>]*>', t)
        hrefs = [re.search(r'href="([^"]+)"', s).group(1) for s in sheets]
        # A short ?v= cache-bust on a listed page stylesheet is allowed; comparison uses the path only.
        def css_path(h):
            if "?" in h:
                path, q = h.split("?", 1)
                if not re.fullmatch(r"v=[A-Za-z0-9._-]+", q):
                    return h  # any other query is not a cache-bust and stays a mismatch
                return path
            return h
        paths = [css_path(h) for h in hrefs]
        if not paths or paths[0] != CSS_HREF or any(h not in PAGE_CSS for h in paths[1:]) or len(set(paths)) != len(paths):
            errs.append("%s: stylesheets must be [%s] plus listed page stylesheets, found %s" % (rel, CSS_HREF, hrefs))
        if re.search(r"<style[\s>]", t) or re.search(r'\sstyle="', t):
            errs.append("%s: inline styles are not allowed (one design system)" % rel)
        nfa = len(re.findall(r"not financial advice", re.sub(r"<!--.*?-->", "", t, flags=re.S), re.I))
        if nfa != 1:
            errs.append("%s: 'Not financial advice' must appear exactly once (footer), found %d" % (rel, nfa))
    return errs


def main(argv):
    mode = argv[1] if len(argv) > 1 else "--check"
    roots = argv[2:] or [SRC]
    parts = {"header": partial("header"), "footer": partial("footer")}
    if mode == "--write":
        for r in roots:
            print("%s: updated %d page(s)" % (r, write(r, parts)))
        return 0
    bad = []
    for r in roots:
        e = check(r, parts)
        bad += e
        print("%s: %s" % (r, "OK" if not e else "%d problem(s)" % len(e)))
    for e in bad:
        print("  FAIL " + e)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
