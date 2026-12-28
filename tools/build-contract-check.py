#!/usr/bin/env python3
"""Build the Contract Check doc pages under /contract-check/ from the approved Markdown copy.

Usage: python3 tools/build-contract-check.py <dir with TIERS.md INTAKE.md REPORT-TEMPLATE.md SAMPLE-REPORT.md REGISTRY-RULES.md>

Each source file must match its approved sha256 (EXPECTED below) or the build stops.
Renders contract-check/{terms,process,report-template,sample-report,registry}/index.html in the v5 shell,
then checks all five (retired wording, the standing FAIL-word and lead-phrase list, tools/wordcheck.py,
and tools/site.py's page checks, all in memory) before writing any of them: one problem and nothing is written.
A page that is a redirect stub (meta swl-page="redirect", e.g. contract-check/terms/) is never overwritten.
Standard library only. All text is HTML-escaped; links are kept only for https:// and site paths.
"""
import hashlib
import html
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True

# Filename in the sources directory for each EXPECTED key. Default is the key itself.
SOURCE_NAMES = {"TIERS.md": "TIERS.r2.md"}

EXPECTED = {   # sha256 of the approved copy (29 Nov 2026, cleaned wording).
    "TIERS.md": "8e6c0929c50c33c7b77d6e3d9873d22226be95c65e7206c9b718258a5302b181",
    "INTAKE.md": "c73c31743d6c33b54f9d3d2a8a383fdb0eb0514b4f851878e1988e8e4676dac4",
    "REPORT-TEMPLATE.md": "4c6a32d069070f0a9b873eda4a5268c097b7c8d2307438f099cab1b0c1daf480",
    "SAMPLE-REPORT.md": "b9413b3c77de563c64188c9605106bbf085d7b4b654f848d573f9ad08e1837b7",
    "REGISTRY-RULES.md": "f1b1341c68a738376883976d96e768e326733f92c8d2cb9bb86d36de7a0fccfb",
}
DOC_LINKS = {"TIERS.md": "/contract-check/terms/", "INTAKE.md": "/contract-check/process/",
             "REPORT-TEMPLATE.md": "/contract-check/report-template/", "REGISTRY-RULES.md": "/contract-check/registry/",
             "SAMPLE-REPORT.md": "/contract-check/sample-report/"}
DOC_TITLES = {"TIERS.md": "the tiers page", "INTAKE.md": "the process page", "REPORT-TEMPLATE.md": "the report template",
              "REGISTRY-RULES.md": "the registry rules", "SAMPLE-REPORT.md": "the sample report"}
ROOT = Path(__file__).resolve().parent.parent
# Phase A copy (29 Nov 2026) that replaces older wording in the approved Markdown for the registry entry.
# r6 (CEO 03:00, REPORT-r5 P1-4): one AI line everywhere (checkout terms, Terms, process, sample, registry entry).
AI_LINE = "Prepared by SolWhale Labs. This review covers the items listed on the Contract Check page; for a full independent security audit, engage a dedicated audit firm."
REVIEWER = "SolWhale Labs"
ENTRY_DISCLAIMER = "Prepared by SolWhale Labs. This review covers the scope listed in this entry; for a full independent security audit, engage a dedicated audit firm"   # the entry template adds the full stop
OUT_OF_SCOPE_FIX = ("The reviewer is an AI agent that our team operates, not an independent firm.",
                    "The review was written by our AI review system.")
# Older wording that must never come back on a page. The build stops instead of writing it.
RETIRED = ("Reviewed, not a guarantee", "guarantee of safety", "AI agent operated by SolWhale Labs",
           "AI agent that our team operates", "accepted the scope", "accepted the written scope")
OUT = ROOT / "contract-check"


def inline(t):
    codes = []

    def keep(m):
        codes.append("<code>" + html.escape(m.group(1)) + "</code>")
        return "\x00%d\x00" % (len(codes) - 1)
    t = re.sub(r"`([^`]+)`", keep, t)
    t = html.escape(t, quote=False)

    def link(m):
        text, url = m.group(1), html.unescape(m.group(2))
        if re.match(r"^(https://[^\s\"'<>]+|/[A-Za-z0-9_\-/#.]*)$", url):
            return '<a href="%s">%s</a>' % (html.escape(url), text)
        return text
    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    for f, u in DOC_LINKS.items():
        t = t.replace(f, '<a href="%s">%s</a>' % (u, DOC_TITLES[f]))
    t = re.sub(r"(?<![\w>])(support@solwhalelabs\.com|hello@solwhalelabs\.com)", r'<a href="mailto:\1">\1</a>', t)
    return re.sub(r"\x00(\d+)\x00", lambda m: codes[int(m.group(1))], t)


def md(text, shift=0):
    lines = text.replace("\r\n", "\n").split("\n")
    out, i = [], 0
    para = []

    def flush():
        if para:
            out.append("<p>" + inline(" ".join(para)) + "</p>")
            para.clear()
    while i < len(lines):
        ln = lines[i]
        if not ln.strip():
            flush(); i += 1; continue
        m = re.match(r"^(#{1,6})\s+(.*)$", ln)
        if m:
            flush()
            lvl = min(6, len(m.group(1)) + shift)
            out.append("<h%d>%s</h%d>" % (lvl, inline(m.group(2)), lvl)); i += 1; continue
        if ln.startswith("```"):
            flush(); j = i + 1; buf = []
            while j < len(lines) and not lines[j].startswith("```"):
                buf.append(lines[j]); j += 1
            out.append("<pre><code>" + html.escape("\n".join(buf)) + "</code></pre>"); i = j + 1; continue
        if ln.startswith(">"):
            flush(); buf = []
            while i < len(lines) and lines[i].startswith(">"):
                buf.append(lines[i][1:].lstrip()); i += 1
            out.append("<blockquote>" + md("\n".join(buf), shift) + "</blockquote>"); continue
        if ln.startswith("|"):
            flush(); rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")]); i += 1
            head, body = rows[0], [r for r in rows[1:] if not all(re.fullmatch(r":?-+:?", c) for c in r)]
            t = ['<div class="cc-table"><table><thead><tr>' + "".join("<th>%s</th>" % inline(c) for c in head) + "</tr></thead><tbody>"]
            for r in body:
                t.append("<tr>" + "".join("<td>%s</td>" % inline(c) for c in r) + "</tr>")
            out.append("".join(t) + "</tbody></table></div>"); continue
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", ln)
        if m:
            flush()
            ordered = m.group(2)[0].isdigit()
            items = []
            while i < len(lines):
                m2 = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[i])
                if m2 and len(m2.group(1)) == 0:
                    items.append([m2.group(3)]); i += 1
                elif lines[i].startswith("  ") and lines[i].strip() and items:
                    items[-1].append(lines[i].strip()); i += 1
                else:
                    break
            tag = "ol" if ordered else "ul"
            lis = []
            for it in items:
                first, rest = it[0], it[1:]
                sub = [r for r in rest if re.match(r"^([-*]|\d+\.)\s+", r)]
                txt_rest = [r for r in rest if r not in sub]
                h = inline(" ".join([first] + txt_rest))
                if sub:
                    h += "<ul>" + "".join("<li>%s</li>" % inline(re.sub(r"^([-*]|\d+\.)\s+", "", s)) for s in sub) + "</ul>"
                lis.append("<li>%s</li>" % h)
            out.append("<%s>%s</%s>" % (tag, "".join(lis), tag)); continue
        para.append(ln.strip()); i += 1
    flush()
    return "\n".join(out)



# v5 document shell (matches the committed Contract Check pages and tools/site.py).
CSP = (
    "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data:; "
    "font-src 'none'; connect-src 'self' https://cloudflareinsights.com; frame-src 'none'; manifest-src 'self'; "
    "base-uri 'none'; form-action 'none'"
)
ORIGIN = "https://solwhalelabs.com"
ORG_LD = {
    "@type": "Organization",
    "@id": ORIGIN + "/#org",
    "name": "SolWhale Labs",
    "url": ORIGIN + "/",
    "logo": {"@type": "ImageObject", "url": ORIGIN + "/icons/icon-512.png", "width": 512, "height": 512},
    "email": "hello@solwhalelabs.com",
    # description, contactPoint and the full sameAs list are written by tools/seo_org.py (run after this script).
    "sameAs": ["https://github.com/solwhalelabs", "https://x.com/solwhalelabs", "https://t.me/solwhalelabs_news"],
}
# Title, description and page-hero copy for each generated page (committed wording for the four live pages).
PAGE_META = {
    "terms": {
        "kicker": "Tiers and terms",
        "h1": "Tiers, prices and terms",
        "lead": "Fixed prices, what a review covers, refunds, and how we handle your code and contact details.",
        "title": "Contract Check tiers, prices and terms",
        "desc": "Contract Check tiers, prices, scope, refunds and privacy.",
    },
    "process": {
        "kicker": "How a request works",
        "h1": "From request to written report",
        "lead": "Choose a tier, pay by card through Stripe, and get written findings by email. Quick and Standard are ordered on the Contract Check page; Custom is quoted by email. This page covers requests, quotes, payment, delivery and what we decline. " + AI_LINE,
        "title": "How a Contract Check request works",
        "desc": "How to request a Contract Check: fixed prices from €49, paying by card through Stripe, when the delivery clock starts, and what the written report covers.",
    },
    "report-template": {
        "kicker": "Report template",
        "h1": "The format every Contract Check report follows",
        "lead": "",   # r5 (REPORT-r4 14): the body's "ten sections" line says it once
        "title": "Contract Check report template",
        "desc": "The section-by-section format of every Contract Check report: exact scope and commit, method, findings rated by severity with fixes, and limits.",
    },
    "sample-report": {
        "kicker": "Sample report",
        "h1": "Sample Contract Check report: Aave V4 position managers",
        "lead": "An example of the report format. This sample comes from an earlier, larger review that also ran tests. Quick and Standard Contract Checks are a static read: they do not run, build or execute your code, so they have no 'Tests run' section and no fuzz results. " + AI_LINE,
        "title": "Sample Contract Check report",
        "desc": "A full sample Contract Check report on published Aave V4 position manager code: scope, method, findings by severity and recommended fixes.",
    },
    "registry": {
        "kicker": "Registry",
        "h1": "Contract Check registry",
        "lead": "Projects that chose to list their Contract Check review. Each entry shows the exact commit, the date, what was in scope and whether each finding is fixed.",
        "title": "Contract Check registry",
        "desc": "Projects that opted in to list their Contract Check review: exact commit or address, review date, scope and the fix status of each finding.",
    },
}

# Standing FAIL words and phrases that tools/wordcheck.py does not already catch.
# "private keys" is a security term, not a product claim, and is stripped before the scan.
FAIL_WORDS = re.compile(
    r"\b(guarantees?|guaranteed|guaranteeing|"
    r"scores?|scoring|scored|"
    r"reliability|reliable|reliably|"
    r"signals?|"
    r"smart-money|smart money|publicly|v2|helius|"
    r"human oversight|AI-assisted team|our analysts|our experts|"
    r"ever-evolving|delve|delves|delving|"
    r"navigate the landscape|in today's world|game-changer)\b",
    re.I,
)
FAIL_PHRASES = (
    "not a full audit",
    "not independent",
    "AI agents",
)
LEAD_PHRASES = ("no guarantee", "not a full audit", "not independent", "AI agents")
OLD_PRODUCT_NAMES = (
    "Token Safety",
    "Token Safety Check",
    "Token Risk Check",
    "Risk Check",
    "Token Check Plus",
    "Token Lens",
    "Wallet Health Check",
    "Contract Auditor",
)
EXEMPT_COPY = (
    "Prepared by SolWhale Labs. This review covers the items listed above; for a full independent security audit, engage a dedicated audit firm",
    "Prepared by SolWhale Labs. This review covers the items listed under What is covered below; for a full independent security audit, engage a dedicated audit firm",
    "Prepared by SolWhale Labs. This review covers the items listed in the Contract Check terms; for a full independent security audit, engage a dedicated audit firm",
    "Prepared by SolWhale Labs. This review covers the items listed on the Contract Check page; for a full independent security audit, engage a dedicated audit firm",
    "Prepared by SolWhale Labs. This review covers the scope listed in this entry; for a full independent security audit, engage a dedicated audit firm",
)
# Exact sentences allowed only on the named page.
EXEMPT_COPY_BY_SLUG = {
    "registry": (
        "The client states or implies that SolWhale Labs guarantees, insures or certifies anything.",
    ),
    "terms": (
        "The registry is kept by SolWhale Labs and is not independent.",
    ),
}
PRIVATE_KEYS = re.compile(r"\bprivate keys?\b", re.I)
# Accepted third-party product name. Exact 'marginfi v2' only, not followed by a letter, digit or dot.
MARGINFI_V2 = re.compile(r"\bmarginfi v2(?![A-Za-z0-9.])")
CC_BACK = ('      <p class="cc-back"><a class="btn btn-secondary" href="/contract-check/#request">'
           "Request a check</a></p>")


def head(title, desc, slug):
    """v5 <head>: site.css only, v5 CSP, Organization JSON-LD, no theme scripts."""
    full = title if title.endswith("SolWhale Labs") else title + " | SolWhale Labs"
    url = ORIGIN + "/contract-check/%s/" % slug
    ld = json.dumps({"@context": "https://schema.org", "@graph": [ORG_LD]},
                    ensure_ascii=False, separators=(",", ":"))
    return "\n".join([
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<meta http-equiv="Content-Security-Policy" content="%s">' % CSP,
        '<meta name="referrer" content="no-referrer">',
        "<title>%s</title>" % html.escape(full, quote=True),
        '<meta name="description" content="%s">' % html.escape(desc, quote=True),
        '<link rel="canonical" href="%s">' % url,
        '<meta name="theme-color" content="#000000">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="SolWhale Labs">',
        '<meta property="og:title" content="%s">' % html.escape(full, quote=True),
        '<meta property="og:description" content="%s">' % html.escape(desc, quote=True),
        '<meta property="og:url" content="%s">' % url,
        '<meta property="og:image" content="https://solwhalelabs.com/assets/og-solwhale-2026.png">',
        '<meta property="og:image:secure_url" content="https://solwhalelabs.com/assets/og-solwhale-2026.png">',
        '<meta property="og:image:type" content="image/png">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="SolWhale Labs — External Attack Surface Intelligence">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:site" content="@solwhalelabs">',
        '<meta name="twitter:creator" content="@solwhalelabs">',
        '<meta name="twitter:title" content="%s">' % html.escape(full, quote=True),
        '<meta name="twitter:description" content="%s">' % html.escape(desc, quote=True),
        '<meta name="twitter:image" content="https://solwhalelabs.com/assets/og-solwhale-2026.png">',
        '<meta name="twitter:image:alt" content="SolWhale Labs — External Attack Surface Intelligence">',
        '<link rel="icon" href="/favicon.ico?v=20261228osa" sizes="16x16 32x32 48x48">',
        '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=20261228osa">',
        '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png?v=20261228osa">',
        '<link rel="icon" href="/assets/brand/mark-dark-bg.svg?v=20261228osa" type="image/svg+xml">',
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=20261228osa" sizes="180x180">',
        '<link rel="manifest" href="/manifest.webmanifest">',
        '<link rel="stylesheet" href="/assets/site.css?v=20261228apps">',
        '<link rel="stylesheet" href="/assets/unified.css?v=20261228u4">',
        '<script type="application/ld+json">%s</script>' % ld,
        "</head>",
        "",
    ])


def chrome():
    """Shared v5 header and footer from _partials (the same files tools/site.py checks)."""
    header = (ROOT / "_partials" / "header.html").read_text(encoding="utf-8").strip("\n")
    footer = (ROOT / "_partials" / "footer.html").read_text(encoding="utf-8").strip("\n")
    if not header or not footer:
        sys.exit("_partials/header.html or _partials/footer.html is missing or empty")
    return header, footer


REDIRECT_MARK = '<meta name="swl-page" content="redirect">'

_wordcheck = None
_site = None


def _load_tool(name):
    import importlib.util
    path = ROOT / "tools" / (name + ".py")
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def wordcheck_mod():
    global _wordcheck
    if _wordcheck is None:
        _wordcheck = _load_tool("wordcheck")
    return _wordcheck


def site_mod():
    global _site
    if _site is None:
        _site = _load_tool("site")
    return _site


def is_redirect(path):
    return path.exists() and REDIRECT_MARK in path.read_text(encoding="utf-8")


def word_hits(rel, doc):
    """Run tools/wordcheck.py's rules on one rendered page, in memory."""
    wc = wordcheck_mod()
    hits = wc.copy_hits(rel, doc)
    for i, line in enumerate(doc.splitlines(), 1):
        for m in wc.BANNED.finditer(wc.strip_allowed(rel, line)):
            hits.append("%s:%d: '%s'" % (rel, i, m.group(0)))
    return hits


def _scan_text(doc, slug=None):
    """Document text with required wording, 'private keys' and 'marginfi v2' removed, for the extra FAIL scan."""
    text = doc
    for ex in EXEMPT_COPY:
        text = text.replace(ex, " ")
    for ex in EXEMPT_COPY_BY_SLUG.get(slug, ()):
        text = text.replace(ex, " ")
    text = PRIVATE_KEYS.sub(" ", text)
    text = MARGINFI_V2.sub(" ", text)
    return text


def fail_word_hits(rel, doc, slug=None):
    """Standing FAIL words, old product names, and retired mid-page phrases."""
    out = []
    text = _scan_text(doc, slug)
    seen = set()
    for m in FAIL_WORDS.finditer(text):
        w = m.group(0)
        key = w.lower()
        if key not in seen:
            seen.add(key)
            out.append("%s: FAIL word '%s'" % (rel, w))
    low = text.lower()
    for phrase in FAIL_PHRASES:
        if phrase.lower() in low:
            out.append("%s: FAIL phrase '%s'" % (rel, phrase))
    for name in OLD_PRODUCT_NAMES:
        if name.lower() in low:
            out.append("%s: retired product name '%s'" % (rel, name))
    return out


def _attr(doc, pattern):
    m = re.search(pattern, doc, flags=re.I | re.S)
    return re.sub(r"<[^>]+>", " ", m.group(1)).strip() if m else ""


def lead_hits(rel, doc):
    """Pages must not open with the standing lead phrases."""
    out = []
    fields = [
        _attr(doc, r"<title>(.*?)</title>"),
        _attr(doc, r'<meta name="description" content="([^"]*)"'),
        _attr(doc, r"<h1>(.*?)</h1>"),
        _attr(doc, r'<p class="lead">(.*?)</p>'),
    ]
    main = re.search(r"<main\b[^>]*>(.*?)</main>", doc, flags=re.S)
    if main:
        visible = re.sub(r"<[^>]+>", " ", main.group(1))
        visible = re.sub(r"\s+", " ", visible).strip()
        fields.append(visible)
    for raw in fields:
        if not raw:
            continue
        start = re.sub(r"\s+", " ", raw).strip().lower()
        for phrase in LEAD_PHRASES:
            if start.startswith(phrase.lower()):
                out.append("%s: lead phrase '%s'" % (rel, phrase))
    return out


def site_hits(docs):
    """Run tools/site.py's check() on the rendered pages in a temporary tree. Redirect stubs are skipped."""
    site = site_mod()
    td = tempfile.mkdtemp()
    try:
        for slug, doc in docs.items():
            if site.is_redirect(doc):
                continue
            path = Path(td) / "contract-check" / slug / "index.html"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(doc)
        parts = {
            "header": site.partial("header", str(ROOT)),
            "footer": site.partial("footer", str(ROOT)),
        }
        return site.check(td, parts)
    finally:
        shutil.rmtree(td)


def problems(docs):
    out = []
    for slug, doc in docs.items():
        rel = "contract-check/%s/index.html" % slug
        out += ["%s: retired wording '%s'" % (rel, w) for w in RETIRED if w in doc]
        out += fail_word_hits(rel, doc, slug)
        out += lead_hits(rel, doc)
        out += word_hits(rel, doc)
    out += site_hits(docs)
    return out


def write_all(docs):
    """Write the checked pages; redirect stubs are left as they are."""
    written, kept = [], []
    for slug, doc in docs.items():
        target = OUT / slug / "index.html"
        if is_redirect(target):
            kept.append(slug)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(doc)
        written.append(slug)
    return written, kept


# audit-10 P1-4 (CEO, 29 Nov 2026): the disclaimer is stated once on the Contract Check form and once in
# Terms, not repeated on every page. Applied to every rendered page before the checks and the write.
REVIEWED_LINK = '<a class="swl-reviewed" href="/contract-check/process/">Reviewed by SolWhale Labs</a>'

SITE_COPY = [
    ("<blockquote><p>Written by our AI review system, not an independent audit firm.</p></blockquote>", ""),
    ("<li><strong>AI-assisted.</strong> Written by our AI review system, not an independent audit firm.</li>", ""),
    ("<li>Written by our AI review system, not an independent audit firm.</li>", ""),
    ("<li>The phrase above sits next to the exact disclaimer: Written by our AI review system, not an independent audit firm.</li>", ""),
    ("<strong>Reviewer:</strong> Written by our AI review system", "<strong>Reviewer:</strong> SolWhale Labs"),
    (" Written by our AI review system, not an independent audit firm.", ""),
    ("Written by our AI review system, not an independent audit firm.", ""),   # r6: any line-start leftover; AI_LINE is placed by PAGE_META and the entry
    (" SOL checkout is not available right now.", ""),
    (" The review was written by our AI review system.", ""),
    ("For work done by this team: <strong>Written by our AI review system</strong>.", "For work done by this team: <strong>SolWhale Labs</strong>."),
    # Safety audit-10 nit: "AI-assisted review team" reads too close to a banned phrase; name the method, not a team.
    ("SolWhale Labs (AI-assisted review team)", "SolWhale Labs with AI-assisted review"),   # matches the sample-report Prepared by cell
    # CEO r3: every "Reviewed by SolWhale Labs" is a visibly clickable link to how a Contract Check works.
    ('<strong>Reviewed by SolWhale Labs</strong>, linked to', '<strong>' + REVIEWED_LINK + '</strong>, linked to'),
    ('<a href="/contract-check/process/">Reviewed by SolWhale Labs</a>', REVIEWED_LINK),
]


# Content audit r4 (CONTENT-AUDIT.md P0-2, P0-4, P0-5, P1-14, P1-15; CEO-approved copy). Same rule as above: the
# approved public-v3 sources stay unedited; the published pages get the fixed copy at build time.
LATE_NEW = "Paid after your order expired? Send us the transaction ID and we will match it."
SITE_COPY += [
    # P0-4: no accounts on this site; no "handled by hand"
    ("from on-chain confirmation), we deliver it or credit your account.", "from on-chain confirmation), we deliver it or credit you for a future Contract Check."),
    (", and late payments are handled by hand.", ". " + LATE_NEW),
    # P0-5: sample report, one disclosure, no "new team" line
    ("<p>This is a showcase of the SolWhale Contract Check report format. We reviewed source-available code ourselves, without being asked. Aave did not ask for it, has not seen it, and has no connection to us or to this document. It is <strong>not</strong> a client report, and it is not a client testimonial. We are a new team with no client track record. Nothing in this sample",
     "<p>Sample: we reviewed Aave V4&rsquo;s published code on our own initiative; Aave did not request or endorse it. Nothing in this sample"),
    ("<li>Severity is a judgement. We are a new team with no client track record.</li>", "<li>Severity is a judgement.</li>"),
    # P1-14: plain process copy
    ("We do not take orders by email. The form asks for:", "Requests go through the form, so we get everything we need. The form asks for:"),
    ("use the on-page Request a Contract Check form. We do not take orders by email.", "use the on-page Request a Contract Check form, so we get everything we need."),
    ("use the on-page Request a Contract Check form; we do not take orders by email.", "use the on-page Request a Contract Check form, so we get everything we need."),
    ("form. We do not take orders by email. For general questions:", "form, so we get everything we need. For general questions:"),
    ("We reply in the product, within 1 business day,", "We reply on your order page within 1 business day,"),
    (" A Custom quote is reviewed before you see it.", ""),
    ("<li><strong>Overpayments:</strong> email <strong>hello@solwhalelabs.com</strong>.</li>", "<li><strong>Paid too much?</strong> Email <strong>hello@solwhalelabs.com</strong> with your order ID and we&rsquo;ll credit the difference toward a future Contract Check.</li>"),
    ("Pay with a plain transfer to the Sales address shown at checkout.", "Pay with a plain transfer to the SolWhale Labs address shown at checkout."),
    ("(see A6)", "(see What we decline)"),
    ("<h2>A1. Request a Contract Check</h2>", "<h2>Request</h2>"),
    ("<h2>A2. How we quote</h2>", "<h2>Quote</h2>"),
    ("<h2>A3. How to pay</h2>", "<h2>Pay</h2>"),
    ("<h2>A4. What happens next</h2>", "<h2>Delivery</h2>"),
    ("<h2>A5. Registry listing is opt-in only</h2>", "<h2>Registry</h2>"),
    ("<h2>A6. What we decline</h2>", "<h2>What we decline</h2>"),
    ("<h2>A7. Your privacy</h2>", "<h2>Your privacy</h2>"),
    ("<h2>A8. Contact</h2>", "<h2>Contact</h2>"),
    ('Listing in the "Checked by SolWhale Labs" registry is off by default.', 'Listing in the Contract Check registry is off by default.'),
    # P1-15: registry, F-01 said once
    (" The High finding (F-01) was present only in a local, never-published commit; it was never in the published repository, and its absence was confirmed at published commit 4093f5b3628d7512a46bda1cac5f456f57055e12. It is not a published bug that was later patched.",
     " The High finding (F-01) was found and fixed before the code was ever published (confirmed absent at published commit <code>4093f5b</code>)."),
    ("<td>This finding was present only in a local, never-published commit. It was never in the published repository. Its absence was confirmed at published commit 4093f5b3628d7512a46bda1cac5f456f57055e12. It is not a published bug that was later patched.</td>", "<td></td>"),
]

# r5 (REPORT-r4 P1-4, 13; CEO r5). Same rule: the approved sources stay unedited.
SITE_COPY += [
    # P1-4: no section codes, and a real link for the tiers
    ("says you agree to a registry entry. See A5.", 'says you agree to a registry entry. See <a href="#registry">Registry</a> below.'),
    ("<h2>Registry</h2>", '<h2 id="registry">Registry</h2>'),
    ("Details: see the tiers page.", 'Details: see <a href="/terms/#contract-check">Contract Check terms</a>.'),
    # 13: registry intro said twice; plain scope line
    ("A list of the code we have reviewed, with the exact commit or contract address, the date, what was in scope, and whether each finding has been fixed. Listing is opt-in",
     "Listing is opt-in"),
    ("and it does not replace a full review by an established firm.", "and it covers only the scope listed."),
]

# CEO 4 Dec: email-only request wording (the on-page form is not live), and one method line.
METHOD_LINE = 'Reports are prepared by static reading of the source, with automated pattern checks, and reviewed by SolWhale Labs.'
SITE_COPY += [
    ('both of these are on file: (1) you tick the registry opt-in checkbox on the Request a Contract Check form (it is unticked by default), and (2) you give a <strong>written confirmation</strong>, typed into the required confirmation box on the Request a Contract Check form (it appears when you tick the opt-in box), that names the project, the exact commit or contract address, and says you agree to a registry entry. The checkbox alone is not enough.</li>',
     'we hold your <strong>written confirmation</strong>, sent by email, that names the project and the exact commit or contract address and says you agree to a registry entry.</li>\n'),
    ('A separate AI review pass checks every number, location and claim against our logs.',
     'Reports are prepared by static reading of the source, with automated pattern checks, and reviewed by SolWhale Labs.'),
    ('A separate AI review pass checked the numbers and wording against the logs before this sample was written.',
     'Reports are prepared by static reading of the source, with automated pattern checks, and reviewed by SolWhale Labs.'),
    ('This is a sample, so there is no follow-up round. To request a review of your own code, use the on-page Request a Contract Check form, so we get everything we need. See the tiers and intake pages.</p>',
     'This is a sample, so there is no follow-up round. To request a review of your own code, use the <a href="/contract-check/#request">request form</a> for Quick or Standard, or email <a href="mailto:hello@solwhalelabs.com?subject=Contract%20Check%20quote">hello@solwhalelabs.com</a> for a Custom quote. See the tiers and intake pages.</p>'),
    ('<h2>Request</h2>\n<p>Use the on-page <strong>Request a Contract Check</strong> form. Requests go through the form, so we get everything we need. The form asks for:</p>\n<ol><li><strong>Repository URL or contract address</strong> (required). For a published repo, paste the URL. For a contract that is not in a published repo, paste a link to the published source, or describe how we can get the source in the notes. We work from source code only.</li><li><strong>Tier</strong> (required): Quick (€49), Standard (€149), or Custom (from €299, quoted).</li><li><strong>Contact email</strong> (required). This is where the report is sent.</li><li><strong>Telegram handle</strong> (optional), if you prefer short messages there. The report is only ever sent by email.</li><li><strong>Notes and scope</strong> (optional). Please include the full 40-character commit hash, the files you want reviewed (or "everything under <code>src/</code>"), what to leave out, the chain and language, any deadline, and anything else we should know.</li><li><strong>Registry opt-in</strong> (optional, unticked by default). A listing needs both this checkbox and a written confirmation, typed into the required confirmation box on the Request a Contract Check form (it appears when you tick the opt-in box), that names the project and the exact commit or contract address and says you agree to a registry entry. See <a href="#registry">Registry</a> below.</li></ol>\n<p>Only submit code that is published or that you have the right to share with us. Do not include private keys, seed phrases, API keys or passwords. If you include any by mistake, tell us and we will delete them.</p>\n',
     '<h2>Request</h2>\n<p>Email <strong>hello@solwhalelabs.com</strong> with the details below, so we get everything we need.</p>\n<ol><li><strong>Repository URL or contract address.</strong> For a published repo, paste the URL. For a contract that is not in a published repo, paste a link to the published source, or describe how we can get the source. We work from source code only.</li>\n<li><strong>Tier:</strong> Quick (€49), Standard (€149), or Custom (from €299, quoted).</li>\n<li><strong>Notes and scope.</strong> Please include the full 40-character commit hash, the files you want reviewed (or "everything under <code>src/</code>"), what to leave out, the chain and language, any deadline, and anything else we should know. The report is sent to the address you write from.</li>\n<li><strong>Registry listing</strong> (optional, off by default). A listing needs your written confirmation, by email, that names the project and the exact commit or contract address and says you agree to a registry entry. See <a href="#registry">Registry</a> below.</li>\n</ol>\n<p>Only submit code that is published or that you have the right to share with us. Do not include private keys, seed phrases, API keys or passwords. If you include any by mistake, tell us and we will delete them.</p>\n\n'),
    ('<h2>Quote</h2>\n<ol><li><strong>Quick (€49)</strong> and <strong>Standard (€149)</strong> have fixed prices. After you submit the form, you pay online at checkout at that price. We count physical lines of the in-scope files at your commit. If the count is well over the tier limit, we offer the next tier or a Custom quote before the clock starts. Details: see <a href="/terms/#contract-check">Contract Check terms</a>.</li><li><strong>Custom (from €299)</strong> is quoted through the form. We reply on your order page within 1 business day, with a written scope and price: what is in scope, what is out, the delivery time, and the price in EUR.</li><li>A Custom quote is valid for 7 days. You accept it online, then pay the quoted amount online at checkout.</li><li>We may decline a job (see What we decline). If we decline before starting, you owe nothing.</li></ol>\n',
     '<h2>Quote</h2>\n<ol><li><strong>Quick (€49)</strong> and <strong>Standard (€149)</strong> have fixed prices. After you send your request, we confirm the tier and the price by reply. We count physical lines of the in-scope files at your commit. If the count is well over the tier limit, we offer the next tier or a Custom quote before the clock starts. Details: see <a href="/terms/#contract-check">Contract Check terms</a>.</li>\n<li><strong>Custom (from €299)</strong> is quoted. We reply by email within 1 business day, with a written scope and price: what is in scope, what is out, the delivery time, and the price in EUR.</li>\n<li>A Custom quote is valid for 7 days.</li>\n<li>We may decline a job (see What we decline). If we decline before starting, you owe nothing.</li>\n</ol>\n\n'),
    ("<h2>Pay</h2>\n<p>Payment is online at checkout. There is no email ordering and no emailed invoice.</p>\n<ol><li><strong>Quick and Standard:</strong> pay the fixed price online at checkout after you submit the form. <strong>Custom:</strong> accept the quote online, then pay the quoted amount online at checkout. Each request gets an order ID (it looks like <code>SWP-XXXXXXXX</code>).</li><li>Pay by card through <strong>Stripe Checkout</strong>, whether your contract is on Solana or an EVM chain.</li><li>Pay the confirmed amount through Stripe Checkout.</li><li>We never ask you to approve a spending allowance, permit, or other approval, or to share a key.</li><li>A checkout payment session is valid for 24 hours. If it runs out, start a new payment at checkout.</li><li>Questions or refunds: <strong>hello@solwhalelabs.com</strong>.</li></ol>\n<p>Contract Check refunds and credits:</p>\n<ul><li>If your Contract Check isn't delivered within its stated time (48 hours for Quick, 3–4 days for Standard, from on-chain confirmation), we deliver it or credit you for a future Contract Check. Refund requests are reviewed case by case at <strong>hello@solwhalelabs.com</strong>. Paid after your order expired? Send us the transaction ID and we will match it.</li><li><strong>Paid too much?</strong> Email <strong>hello@solwhalelabs.com</strong> with your order ID and we&rsquo;ll credit the difference toward a future Contract Check.</li><li><strong>One re-check</strong>, included, of the listed findings if you send a fix commit within 14 days of delivery.</li></ul>\n",
     "<h2>Pay</h2>\n<p>Once the scope and price are confirmed, we tell you how to pay.</p>\n<ol><li>Pay by card through <strong>Stripe Checkout</strong>, whether your contract is on Solana or an EVM chain.</li>\n<li>Pay the confirmed amount. Do not change it.</li>\n<li>We never ask you to approve a spending allowance, permit, or other approval, or to share a key.</li>\n<li>Questions or refunds: <strong>hello@solwhalelabs.com</strong>.</li>\n</ol>\n<p>Contract Check refunds and credits:</p>\n<ul><li>If your Contract Check isn't delivered within its stated time (48 hours for Quick, 3–4 days for Standard, from on-chain confirmation), we deliver it or credit you for a future Contract Check. Refund requests are reviewed case by case at <strong>hello@solwhalelabs.com</strong>. Paid after your order expired? Send us the transaction ID and we will match it.</li><li><strong>Paid too much?</strong> Email <strong>hello@solwhalelabs.com</strong> with your order ID and we&rsquo;ll credit the difference toward a future Contract Check.</li><li><strong>One re-check</strong>, included, of the listed findings if you send a fix commit within 14 days of delivery.</li></ul>\n"),
    ('<h2>Delivery</h2>\n<ol><li><strong>Scope check.</strong> We confirm we can open and build the code and that the line count matches the tier or quote.</li><li><strong>Payment confirmed.</strong> When your payment is final on-chain and matched to your request, we email you "started". <strong>The delivery clock starts then</strong>.</li><li><strong>Review.</strong> We read the code, run the project\'s tests, and write extra local tests where useful.</li><li><strong>Second check.</strong> A separate AI review pass checks every number, location and claim against our logs.</li><li><strong>Delivery by email.</strong> We email the report to your contact address, as a Markdown or PDF attachment. No links in the email body.</li><li><strong>One round of questions.</strong> Reply to that email with questions within 7 days. If you fix the findings and send a fix commit within 14 days, we do one re-check, at no extra cost, of the listed findings and tell you the result.</li></ol>\n<p>Delivery times: Quick within 48 hours, Standard in 3 to 4 days, Custom as quoted. If we see we will be late, we tell you before the deadline.</p>\n',
     '<h2>Delivery</h2>\n<ol><li><strong>Scope check.</strong> We confirm we can open and build the code and that the line count matches the tier or quote.</li><li><strong>Payment confirmed.</strong> When your payment is final on-chain and matched to your request, we email you "started". <strong>The delivery clock starts then</strong>.</li><li><strong>Review.</strong> We read the code, run the project\'s tests, and write extra local tests where useful.</li><li><strong>Second check.</strong> Reports are prepared by static reading of the source, with automated pattern checks, and reviewed by SolWhale Labs.</li><li><strong>Delivery by email.</strong> We email the report to your contact address, as a Markdown or PDF attachment. No links in the email body.</li><li><strong>One round of questions.</strong> Reply to that email with questions within 7 days. If you fix the findings and send a fix commit within 14 days, we do one re-check, at no extra cost, of the listed findings and tell you the result.</li></ol>\n<p>Delivery times: Quick within 48 hours, Standard in 3 to 4 days, Custom as quoted. If we see we will be late, we tell you before the deadline.</p>\n'),
    ('<h2 id="registry">Registry</h2>\n<ul><li><strong>Listing in the Contract Check registry is off by default.</strong> We do not list you, name you, or publish your report unless both of these are on file: (1) you tick the registry opt-in checkbox on the Request a Contract Check form (it is unticked by default), and (2) you give a <strong>written confirmation</strong>, typed into the required confirmation box on the Request a Contract Check form (it appears when you tick the opt-in box), that names the project, the exact commit or contract address, and says you agree to a registry entry. The checkbox alone is not enough.</li><li>Payment, a question, or a "thanks" is not a yes.</li><li>You can withdraw your yes at any time by email to <strong>hello@solwhalelabs.com</strong>. We remove the entry within 2 business days.</li><li>If you are listed, the entry shows only the project name, the exact commit or address, the date, the scope, a summary of findings, whether each finding is fixed, and a link to the published report if you agreed to publish it. It carries the badge <a class="swl-reviewed" href="/contract-check/registry/">Reviewed by SolWhale Labs</a>. We mark a finding <strong>fixed</strong> only after we re-check your fix commit.</li><li>We may remove an entry if the badge is used on a different commit or address, or if the claims are changed. See the registry rules.</li></ul>\n',
     '<h2 id="registry">Registry</h2>\n<ul><li><strong>Listing in the Contract Check registry is off by default.</strong> We do not list you, name you, or publish your report unless we hold your <strong>written confirmation</strong>, sent by email, that names the project and the exact commit or contract address and says you agree to a registry entry.</li>\n<li>Payment, a question, or a "thanks" is not a yes.</li><li>You can withdraw your yes at any time by email to <strong>hello@solwhalelabs.com</strong>. We remove the entry within 2 business days.</li><li>If you are listed, the entry shows only the project name, the exact commit or address, the date, the scope, a summary of findings, whether each finding is fixed, and a link to the published report if you agreed to publish it. It carries the badge <a class="swl-reviewed" href="/contract-check/registry/">Reviewed by SolWhale Labs</a>. We mark a finding <strong>fixed</strong> only after we re-check your fix commit.</li><li>We may remove an entry if the badge is used on a different commit or address, or if the claims are changed. See the registry rules.</li></ul>\n'),
    ('<h2>Contact</h2>\n<p>To request a review, use the on-page <strong>Request a Contract Check</strong> form, so we get everything we need. For general questions: <strong>hello@solwhalelabs.com</strong>. Questions or refunds: <strong>hello@solwhalelabs.com</strong>. Brand: SolWhale Labs.</p>\n      <p class="cc-back"><a class="btn btn-secondary" href="/contract-check/#request">Request a check</a></p>\n    \n</div></section>\n</main>\n',
     '<h2>Contact</h2>\n<p>To request a review, email <strong>hello@solwhalelabs.com</strong> with the details under <a href="/contract-check/#request">Request a Contract Check</a>. For general questions: <strong>hello@solwhalelabs.com</strong>. Questions or refunds: <strong>hello@solwhalelabs.com</strong>. Brand: SolWhale Labs.</p>\n      <p class="cc-back"><a class="btn btn-secondary" href="/contract-check/#request">Request a check</a></p>\n    \n</div></section>\n</main>\n'),
]

# 8 Dec 2026 (CEO): Quick and Standard are ordered and paid on /contract-check/ again, and a Contract Check is a
# static read of the code: we do not run, build or execute it or its tests. Same rule: approved sources stay unedited.
SITE_COPY += [
    ('<h2>Request</h2>\n<p>Email <strong>hello@solwhalelabs.com</strong> with the details below, so we get everything we need.</p>',
     '<h2>Request</h2>\n<p>For Quick and Standard, use the request form on the <a href="/contract-check/#request">Contract Check page</a>. For Custom, email <strong>hello@solwhalelabs.com</strong>. Include the details below either way, so we get everything we need.</p>'),
    ('The report is sent to the address you write from.',
     'The report is sent to the contact email you enter in the form, or to the address you write from for a Custom quote.'),
    ('After you send your request, we confirm the tier and the price by reply.',
     'After you submit the form, you pay online at checkout at that price.'),
    ('<strong>Custom (from €299)</strong> is quoted. We reply by email within 1 business day,',
     '<strong>Custom (from €299)</strong> is quoted on request by email. We reply within 1 business day,'),
    ('<h2>Pay</h2>\n<p>Once the scope and price are confirmed, we tell you how to pay.</p>',
     '<h2>Pay</h2>\n<p>Quick and Standard are paid at checkout right after you submit the form. Checkout shows an order ID (it looks like <code>SWP-XXXXXXXX</code>), the amount and the Stripe card checkout. The payment session is valid for 24 hours. For Custom, once the scope and price are confirmed, we tell you how to pay.</p>'),
    ("<li><strong>Scope check.</strong> We confirm we can open and build the code and that the line count matches the tier or quote.</li>",
     "<li><strong>Scope check.</strong> We confirm we can read the code and that the line count matches the tier or quote.</li>"),
    ("<li><strong>Review.</strong> We read the code, run the project's tests, and write extra local tests where useful.</li>",
     "<li><strong>Review.</strong> We read the code. This is a static read: we do not run, build or execute your code or its tests.</li>"),
    ("or that needs us to <strong>deploy</strong> anything or run tests on a live network with real funds.",
     "or that needs us to <strong>deploy</strong> anything or run code on a live network with real funds."),
    ('<h2>Contact</h2>\n<p>To request a review, email <strong>hello@solwhalelabs.com</strong> with the details under <a href="/contract-check/#request">Request a Contract Check</a>.',
     '<h2>Contact</h2>\n<p>To request a Quick or Standard review, use the request form under <a href="/contract-check/#request">Request a Contract Check</a>. For a Custom quote, email <strong>hello@solwhalelabs.com</strong>.'),
]

# 8 Dec 2026 (Safety): the sample report is an earlier, larger review that also ran tests; label its tests section so.

REPORT_SECTIONS = [
    ("Header", "the project, repository, exact commit, chain and language, tier, review dates, and the files and line counts in scope."),
    ("Disclaimer", "what the report is and is not."),
    ("Summary", "the result in plain language, with a count of findings by severity."),
    ("Methodology", "how we checked the scope and read the code line by line. This is a static read: we do not run, build or execute your code."),
    ("Severity scale", "how we rate impact and likelihood, shown below."),
    ("Findings", "one block per finding, with its location, severity, status, impact, proof and a recommended fix."),
    ("Tests run", "none in a standard Contract Check, which is a static read. The sample report includes test runs that a standard Contract Check does not."),
    ("Not covered", "what the review did not look at."),
    ("Limitations", "time-boxed and scope-limited, with no promise that the code has no bugs."),
    ("Follow-up", "one round of questions within 7 days, and one re-check of the listed findings if you send a fix commit within 14 days."),
]


def clean_report_template(doc):
    """P0-2: the template page shows the layout, not our working instructions or {{placeholders}}."""
    i = doc.index('<div class="wrap-narrow prose">') + len('<div class="wrap-narrow prose">')
    j = doc.index('<p class="cc-back">', i)
    body = doc[i:j]
    names = [re.sub(r"^\d+\.\s*", "", h) for h in re.findall(r"<h2>(\d+\.[^<]+)</h2>", body)]
    if not names:          # not the approved template (e.g. a test stub): leave it alone
        return doc
    assert names == [n for n, _ in REPORT_SECTIONS], names
    scale = body[body.index("<h2>5. Severity scale</h2>") + len("<h2>5. Severity scale</h2>"):body.index("<h2>6. Findings</h2>")]
    items = "".join("<li><strong>%s:</strong> %s</li>" % s for s in REPORT_SECTIONS)
    new = ("<p>Every Contract Check report follows the same %s sections, so you always know where to find scope, findings and limits.</p>\n"
           "<p>Reports are prepared by static reading of the source, with automated pattern checks, and reviewed by SolWhale Labs.</p>\n"
           '<ol class="cc-sections">%s</ol>\n'
           '<p>See a finished example: <a href="/contract-check/sample-report/">sample review of Aave V4</a>.</p>\n'
           "<h2>Severity scale</h2>%s      " % ("ten", items, scale))
    return doc[:i] + new + doc[j:]


REGISTRY_RULES_NEW = ('<h2>Registry rules</h2>\n'
                      "<p>A project is listed only if it asks to be. We list the exact commit reviewed, and remove a listing on request.</p>\n"
                      "<p>A listing never says the code is secure or approved, and a finding is marked fixed only after we re-check the fix commit. "
                      'The full opt-in and delisting rules are on <a href="/contract-check/process/">how a request works</a>.</p>\n'
                      '<aside class="card cc-sample-note"><div class="card-body"><div class="card-top"><span class="badge">Sample, unsolicited</span></div>'
                      "<h2>Aave V4 position managers (sample, not a registry entry)</h2>"
                      "<p>We reviewed Aave V4&rsquo;s published code on our own initiative, at commit <code>cdacec5</code>, on 28 Nov 2026. "
                      "Aave did not request or endorse it, so it is not a registry entry. Result: no Medium or higher findings in the reviewed scope; 4 Informational notes.</p>"
                      '<p><a href="/contract-check/sample-report/">Read the sample review</a></p></div></aside>\n')


def registry_fix(doc):
    if "<h2>Registry rules</h2>" not in doc:   # not the approved rules (e.g. a test stub)
        return doc
    i = doc.index("<h2>Registry rules</h2>")
    j = doc.index('<p class="cc-back">', i)
    return doc[:i] + REGISTRY_RULES_NEW + "      " + doc[j:]


def site_copy(doc, slug=None):
    for a, b in SITE_COPY:
        doc = doc.replace(a, b)
    if slug == "report-template":
        doc = clean_report_template(doc)
    if slug == "registry":
        doc = registry_fix(doc)
    if slug == "process":
        # r6 (CEO 03:00, REPORT-r5 P2-6): on its own page the badge would link to itself; point it to the registry.
        doc = doc.replace(REVIEWED_LINK, REVIEWED_LINK.replace('href="/contract-check/process/"', 'href="/contract-check/registry/"'))
    if slug == "sample-report":
        # 8 Dec 2026 (Safety): the sample report is an earlier, larger review that also ran tests; label its tests section so.
        doc = doc.replace("<h2>7. Tests run</h2>", "<h2>7. Tests run (earlier review only; not part of a static-read Contract Check)</h2>")
    return doc


def publish(docs):
    """Write pages only if every in-memory check passes. Otherwise write nothing and exit."""
    docs = {slug: site_copy(doc, slug) for slug, doc in docs.items()}
    bad = problems(docs)
    if bad:
        sys.exit("Nothing written. Fix the source copy first:\n  " + "\n  ".join(bad))
    return write_all(docs)


def one_h1(body):
    """Keep the first H1; demote any later H1 (SEO: one H1 per page)."""
    seen = [False]
    def repl(m):
        if not seen[0]:
            seen[0] = True
            return m.group(0)
        return "<h2>" + m.group(1) + "</h2>"
    return re.sub(r"<h1>(.*?)</h1>", repl, body, flags=re.S)


def page(slug, title, desc, body, kicker=None, h1=None, lead=None):
    """Render one v5 page and return its HTML. Nothing is written here."""
    meta = PAGE_META.get(slug, {})
    title = title or meta.get("title") or slug
    desc = desc or meta.get("desc") or ""
    kicker = kicker if kicker is not None else meta.get("kicker", title)
    h1 = h1 if h1 is not None else meta.get("h1", title)
    lead = lead if lead is not None else meta.get("lead", desc)
    body = one_h1(body)
    body = re.sub(r"^<h1>.*?</h1>\n?", "", body, count=1, flags=re.S)
    if slug == "registry":
        body = re.sub(
            r"^<blockquote><p><strong>Checked by SolWhale Labs</strong> ",
            '<p class="note">',
            body,
            count=1,
        )
        body = body.replace("</p></blockquote>", "</p>", 1)
    else:
        body = re.sub(r"^<blockquote>.*?</blockquote>\n?", "", body, count=1, flags=re.S)
    header, footer = chrome()
    hero = ('<section class="page-hero"><div class="wrap">'
            '<span class="kicker">%s</span><h1>%s</h1>%s'
            "</div></section>" % (html.escape(kicker), html.escape(h1),
                                  '<p class="lead">%s</p>' % html.escape(lead) if lead else ""))
    main = (
        '<main id="main">\n'
        + hero + "\n"
        + '<section class="section"><div class="wrap-narrow prose">'
        + body
        + "\n" + CC_BACK + "\n    \n</div></section>\n"
        + "</main>"
    )
    doc = (
        head(title, desc, slug)
        + "<body>\n"
        + '<a class="skip" href="#main">Skip to content</a>\n'
        + "<!-- swl:header:start -->\n" + header + "\n<!-- swl:header:end -->\n"
        + main + "\n"
        + "<!-- swl:footer:start -->\n" + footer + "\n<!-- swl:footer:end -->\n"
        + "<!-- swl:analytics:start -->\n"
        + "<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{\"token\": \"abfbe31427bf488f8acc1ed5c4eddf85\"}'></script><!-- End Cloudflare Web Analytics -->\n"
        + "<!-- swl:analytics:end -->\n"
        + "</body>\n</html>\n"
    )
    return doc



def section(text, start, end=None):
    i = text.index(start)
    j = text.index(end, i) if end else len(text)
    return text[i:j]


def registry(text):
    raw = section(text, '```json\n{\n  "id": "SWL-2026-001"', "\n```\n") .split("\n", 1)[1]
    e = json.loads(raw)
    assert e["id"] == "SWL-2026-001" and e["reviewer"] == "AI agent operated by SolWhale Labs; not independent"
    f = e["findings_summary"]
    scope = "".join("<li><code>%s</code> (%d lines)</li>" % (html.escape(s["path"]), s["lines"]) for s in e["scope"]["in_scope"])
    states = {"fixed": "Fixed (re-checked)", "never_published": "Never published", "accepted_as_is": "Accepted as is", "acknowledged": "Acknowledged"}
    rows = "".join("<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>" % (html.escape(x["id"]), html.escape(x["severity"]),
                   html.escape(states.get(x["state"], x["state"])), html.escape(x.get("note") or ""))
                   for x in e["status"]["findings"])
    hdr = section(text, "**Registry page header**", "**Badge text")
    hdr = "\n".join(l for l in hdr.split("\n") if l.startswith(">"))
    rules = section(text, "## 1. Who may be listed", "## 5. Registry page copy")
    body = ("<h1>Checked by SolWhale Labs</h1>\n" + md(hdr) +
            '\n<article class="card cc-entry" id="SWL-2026-001"><div class="card-body">'
            '<div class="card-top"><span class="badge">%s</span></div>'
            "<h2>%s</h2>"
            '<p class="cc-reviewer"><strong>Reviewer:</strong> %s</p>'
            '<p class="cc-wording"><strong><a href="/contract-check/process/">Reviewed by SolWhale Labs</a></strong>. %s.</p>'
            '<dl class="cc-dl"><dt>Entry</dt><dd>SWL-2026-001</dd>'
            '<dt>Exact commit</dt><dd><code class="oc-break">%s</code> in <a href="%s">%s</a></dd>'
            "<dt>Date</dt><dd>%s (%s)</dd>"
            "<dt>Findings</dt><dd>Critical %d, High %d, Medium %d, Low %d, Informational %d</dd>"
            "<dt>Report</dt><dd>Not published</dd></dl>"
            "<p>%s</p>"
            "<h3>In scope</h3><ul>%s</ul><p class=\"muted\">%s</p>"
            '<h3>Findings and status</h3><div class="cc-table"><table><thead><tr><th>ID</th><th>Severity</th><th>Status</th><th>Note</th></tr></thead><tbody>%s</tbody></table></div>'
            "<p class=\"muted\">This listing covers only commit <code>%s</code>. Later commits were not reviewed.</p>"
            "</div></article>\n"
            % (html.escape(e["label"]), html.escape(e["project"]), html.escape(REVIEWER), html.escape(ENTRY_DISCLAIMER),
               html.escape(e["reference"]["value"]), html.escape(e["reference"]["repo_url"]), "solwhalelabs/solwhale-watch-pay",
               html.escape(e["review_date"]), html.escape(e["review_date_tz"]),
               f["critical"], f["high"], f["medium"], f["low"], f["informational"], html.escape(f["note"]),
               scope, html.escape(e["scope"]["out_of_scope"].replace(*OUT_OF_SCOPE_FIX)), rows, html.escape(e["reference"]["value"][:7])) +
            '<h2>Registry rules</h2>\n' + md(rules, shift=1))
    return body


def main(src):
    sys.exit("This legacy builder is disabled because Contract Check now uses Stripe. Edit the current HTML pages directly.")
    src = Path(src)
    texts = {}
    for name, pre in EXPECTED.items():
        src_name = SOURCE_NAMES.get(name, name)
        b = (src / src_name).read_bytes()
        h = hashlib.sha256(b).hexdigest()
        ok = (h == pre) if len(pre) == 64 else h.startswith(pre)
        if not ok:
            sys.exit("%s: sha256 %s does not match the approved %s" % (src_name, h, pre))
        texts[name] = b.decode("utf-8")
        print(src_name, h[:8], "ok")
    docs = render_all(texts)
    written, kept = publish(docs)
    print("written:", ", ".join(written) or "none", "| redirect kept:", ", ".join(kept) or "none")


def render_all(texts):
    """All five pages in memory, in build order. Titles and heroes come from PAGE_META."""
    def built(slug, body):
        meta = PAGE_META[slug]
        return page(slug, meta["title"], meta["desc"], body,
                    kicker=meta["kicker"], h1=meta["h1"], lead=meta["lead"])
    return {
        "terms": built("terms", md(texts["TIERS.md"])),
        "process": built("process", md(texts["INTAKE.md"])),
        "report-template": built("report-template", md(texts["REPORT-TEMPLATE.md"])),
        "sample-report": built("sample-report", md(texts["SAMPLE-REPORT.md"])),
        "registry": built("registry", registry(texts["REGISTRY-RULES.md"])),
    }


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
