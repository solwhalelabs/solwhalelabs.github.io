#!/usr/bin/env python3
"""FAIL if banned words appear in published site files.

Banned (any case, whole word): free, public, coming soon, proprietary, insider, exclusive,
internal, private, beta (in copy), "in development".
Checked: .html .xml .txt .json .webmanifest .js .css .svg .md files that the site publishes.
Code identifiers such as PublicKey or public_api do not match because the check uses whole words.
Exclusions are listed in ALLOW below with a reason; keep that list short.
Second tier (customer copy only): safe, safety, profit, audit, insider, verified, beta, mainnet-beta.
These are checked in the text a visitor reads: visible HTML text plus meta/alt/title/aria-label/
placeholder values, and the customer-facing strings in config.json (product and tier descriptions,
refund and delivery text). Code, element ids and the config "cluster" value are not copy.
One extra exemption, applied only in copy_hits: the literal URL
https://api.mainnet-beta.solana.com is removed from a Content-Security-Policy
meta tag's connect-src before visible text is checked. It is not exempt in
visible copy, titles, meta descriptions or alt text, and longer hosts or paths
that merely start with that URL are not exempt.
Usage: python3 tools/wordcheck.py [ROOT]
"""
import html, json, os, re, sys

BANNED = re.compile(r"\b(free|public|coming soon|proprietary|insider|exclusive|internal|private|in development)\b", re.I)
EXTS = (".html", ".xml", ".txt", ".json", ".webmanifest", ".js", ".css", ".svg")
SKIP_DIRS = {".git", "node_modules", "tests", "test", ".github", ".githooks"}
# Every exclusion, with its reason. Keep this list short.
# 1) Phrases removed from a line before it is checked: (path suffix or "", phrase regex, reason)
ALLOW = [
    ("", r"\bprivate keys?\b", "security term in 'we never ask for private keys'; not a claim about the product"),
    ("samples/wallet-DWo8SNtd.html", r"\bFrEe\.\.XtTy\b", "a shortened token mint address in the sample wallet report, not a word"),
]
# 3) Comment lines in .js files (see strip_allowed).
# 2) Files not checked at all: (path prefix or exact path, reason)
SKIP_PATHS = [
    ("assets/LICENSES/", "third-party licence texts (Apache-2.0), reproduced word for word as the licence requires"),
    ("assets/wallet.js", "vendored, minified Wallet Standard bundle; matches are code identifiers, not copy"),
]


COPY_WORDS = re.compile(r"\b(safe|safety|safely|profits?|profitable|audit(?:s|ed|ing|ors?)?|insider|verified|unverified|beta|mainnet-beta)\b", re.I)
# The exact Contract Check line is required wording; its 'audit' is not a claim. Removed before the copy tier runs.
COPY_EXEMPT = ["Written by our AI review system, not an independent audit firm."]
COPY_KEYS = {"name", "summary", "description", "refund_policy", "refund_terms", "delivery_instructions", "disclaimer", "note", "notes"}

# Exact official Solana RPC URL, stripped only from a CSP connect-src on a
# Content-Security-Policy meta tag. Not a general 'mainnet-beta' or 'beta' exemption.
OFFICIAL_RPC_URL = "https://api.mainnet-beta.solana.com"
CSP_META = re.compile(r"(?is)<meta\b[^>]*>")
CSP_EQ = re.compile(r'(?i)http-equiv\s*=\s*"Content-Security-Policy"')
# The URL as a whole CSP source, not a prefix of a longer host or path.
OFFICIAL_RPC_TOKEN = re.compile(
    r"(?<![\w./-])" + re.escape(OFFICIAL_RPC_URL) + r"(?![\w./-])"
)


def strip_official_rpc_from_csp(src):
    def repl(m):
        tag = m.group(0)
        if CSP_EQ.search(tag):
            return OFFICIAL_RPC_TOKEN.sub("", tag)
        return tag
    return CSP_META.sub(repl, src)


def visible_text(src):
    """The text a visitor reads in an HTML file: no scripts, styles, comments or tags; keeps meta and alt text."""
    kept = " ".join(re.findall(r'(?i)\b(?:content|alt|title|aria-label|placeholder)="([^"]*)"', re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)))
    s = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", src)
    s = re.sub(r"(?s)<!--.*?-->", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return html.unescape(s + " " + kept)


def copy_strings(obj, key=None):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from copy_strings(v, k)
    elif isinstance(obj, list):
        for v in obj:
            yield from copy_strings(v, key)
    elif isinstance(obj, str) and key in COPY_KEYS:
        yield key, obj


def copy_hits(rel, src):
    out = []
    if rel.endswith(".html"):
        text = re.sub(r"\s+", " ", visible_text(strip_official_rpc_from_csp(src)))
        for ex in COPY_EXEMPT:
            text = text.replace(ex, " ")
        for m in COPY_WORDS.finditer(text):
            out.append("%s: copy word '%s' in: ...%s..." % (rel, m.group(0), text[max(0, m.start() - 60):m.end() + 40].strip()))
    elif rel.endswith(".json"):
        try:
            data = json.loads(src)
        except ValueError:
            return out
        for k, s in copy_strings(data):
            for ex in COPY_EXEMPT:
                s = s.replace(ex, " ")
            for m in COPY_WORDS.finditer(s):
                out.append("%s: copy word '%s' in %s: %s" % (rel, m.group(0), k, s[:140]))
    return out


def skipped(rel):
    rel = rel.replace(os.sep, "/")
    return any(rel == p or rel.startswith(p) for p, _ in SKIP_PATHS)


JS_COMMENT = re.compile(r"^\s*(//|/\*|\*)")


def strip_allowed(rel, line):
    # 3) Comment lines in .js files are developer notes, not page copy (e.g. "the site key is public").
    if rel.endswith(".js") and JS_COMMENT.match(line):
        return ""
    for suffix, rx, _ in ALLOW:
        if rel.endswith(suffix):
            line = re.sub(rx, "", line, flags=re.I)
    return line


def scan(root):
    hits = []
    for d, dirs, files in os.walk(root):
        dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS and not x.startswith("."))
        for fn in sorted(files):
            if not fn.endswith(EXTS):
                continue
            p = os.path.join(d, fn)
            rel = os.path.relpath(p, root)
            if skipped(rel):
                continue
            try:
                src = open(p, encoding="utf-8").read()
            except UnicodeDecodeError:
                continue
            lines = src.splitlines()
            hits.extend(copy_hits(rel, src))
            for i, line in enumerate(lines, 1):
                for m in BANNED.finditer(strip_allowed(rel, line)):
                    hits.append("%s:%d: '%s' in: %s" % (rel, i, m.group(0), line.strip()[:160]))
    return hits


if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    hits = scan(root)
    for h in hits:
        print("FAIL " + h)
    print("word check: %s (%d hit(s))" % ("FAIL" if hits else "OK", len(hits)))
    sys.exit(1 if hits else 0)
