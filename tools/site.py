#!/usr/bin/env python3
"""SolWhale Labs shared shell: one header, one footer, one stylesheet on every page.

The header, footer and analytics beacon live in _partials/header.html, _partials/footer.html
and _partials/analytics.html (this repo, solwhalelabs.github.io, is the single source). Every
page carries the header and footer between markers, and the Cloudflare Web Analytics beacon
immediately before </body>:

    <!-- swl:header:start --> ... <!-- swl:header:end -->
    <!-- swl:footer:start --> ... <!-- swl:footer:end -->
    <!-- swl:analytics:start --> ... <!-- swl:analytics:end -->

Usage:
    python3 tools/site.py --write [ROOT ...]   inject the partials into every page under ROOT,
                                              and add the analytics origins to each page's CSP
    python3 tools/site.py --check [ROOT ...]   FAIL if any page's header/footer/analytics differs from the source,
                                              links any stylesheet other than /assets/site.css (plus PAGE_CSS),
                                              is missing the Cloudflare Web Analytics CSP origins,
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
    "/assets/evm-token-check/etc.css": "EVM Token Check page (report blocks and the stacked selector table); used by that page only",
    "/assets/check/check.css": "Check page and its method page (result cards, rule table); used by /check/ only",
    "/assets/gas/gas.css": "Gas Fee Calculator page (fee cards, estimate rows); used by /gas/ only",
    "/assets/post-checker/post-checker.css": "Post checker page (example buttons and result motion); used by /post-checker/ only",
    "/assets/terminal/terminal.css": "Terminal page (example buttons and result motion); used by /terminal/ only",
}

# Cloudflare Web Analytics (cookieless). The token is public by design.
SCRIPT_BEACON = "https://static.cloudflareinsights.com"
CONNECT_BEACON = "https://cloudflareinsights.com"
CSP_META_RE = re.compile(
    r'<meta\b[^>]*http-equiv=["\']Content-Security-Policy["\'][^>]*>',
    re.I,
)


def patch_csp_content(csp):
    """Add the analytics origins to script-src and connect-src; leave every other directive as it is."""
    raw = csp.strip()
    trailing = raw.endswith(";")
    parts = [p.strip() for p in raw.split(";") if p.strip()]
    have_script = have_connect = False
    out = []
    for p in parts:
        name, _, rest = p.partition(" ")
        sources = rest.split()
        if name.lower() == "script-src":
            have_script = True
            if SCRIPT_BEACON not in sources:
                sources.append(SCRIPT_BEACON)
            out.append(name + " " + " ".join(sources))
        elif name.lower() == "connect-src":
            have_connect = True
            if CONNECT_BEACON not in sources:
                sources.append(CONNECT_BEACON)
            out.append(name + " " + " ".join(sources))
        else:
            out.append(p)
    if not have_script:
        out.append("script-src " + SCRIPT_BEACON)
    if not have_connect:
        out.append("connect-src " + CONNECT_BEACON)
    result = "; ".join(out)
    if trailing:
        result += ";"
    return result


def patch_csp_in_html(text):
    def repl_tag(m):
        tag = m.group(0)

        def repl_content(cm):
            return cm.group(1) + patch_csp_content(cm.group(2)) + cm.group(3)

        new, n = re.subn(r'(\bcontent=")([^"]+)(")', repl_content, tag, count=1, flags=re.I)
        if n != 1:
            return tag
        return new

    return CSP_META_RE.sub(repl_tag, text, count=1)


def csp_has_analytics(csp):
    script_ok = connect_ok = False
    for p in (x.strip() for x in csp.split(";") if x.strip()):
        name, _, rest = p.partition(" ")
        sources = rest.split()
        if name.lower() == "script-src" and SCRIPT_BEACON in sources:
            script_ok = True
        if name.lower() == "connect-src" and CONNECT_BEACON in sources:
            connect_ok = True
    return script_ok and connect_ok


def analytics_block(src=SRC):
    return "<!-- swl:analytics:start -->\n%s\n<!-- swl:analytics:end -->" % partial("analytics", src)


def inject_analytics(text, block):
    if block_re("analytics").search(text):
        return block_re("analytics").sub(lambda m: block, text, count=1)
    m = re.search(r"</body>", text, re.I)
    if not m:
        return text
    return text[: m.start()] + block + "\n" + text[m.start() :]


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
    beacon = analytics_block()
    for p in pages(root):
        t = open(p, encoding="utf-8").read()
        if is_redirect(t) or is_embedded_app(os.path.relpath(p, root), t):
            continue
        n = t
        for name, body in parts.items():
            n = block_re(name).sub(lambda m: "<!-- swl:%s:start -->\n%s\n<!-- swl:%s:end -->" % (name, body, name), n)
        n = patch_csp_in_html(n)
        n = inject_analytics(n, beacon)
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
        found_a = block_re("analytics").findall(t)
        want_a = partial("analytics")
        if len(found_a) != 1:
            errs.append("%s: expected exactly one analytics block, found %d" % (rel, len(found_a)))
        elif found_a[0].strip("\n") != want_a:
            errs.append("%s: analytics differs from _partials/analytics.html (run tools/site.py --write)" % rel)
        else:
            # The beacon must sit immediately before </body>.
            after = block_re("analytics").search(t)
            tail = t[after.end():]
            if not re.match(r"\s*</body>", tail, re.I):
                errs.append("%s: analytics block must sit immediately before </body>" % rel)
        csp_m = re.search(r'Content-Security-Policy" content="([^"]+)"', t)
        if not csp_m or not csp_has_analytics(csp_m.group(1)):
            errs.append("%s: CSP script-src must include %s and connect-src must include %s" % (rel, SCRIPT_BEACON, CONNECT_BEACON))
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
