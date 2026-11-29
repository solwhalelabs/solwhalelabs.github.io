#!/usr/bin/env python3
"""Build the Contract Check doc pages under /contract-check/ from the approved Markdown copy.

Usage: python3 tools/build-contract-check.py <dir with TIERS.md INTAKE.md REPORT-TEMPLATE.md SAMPLE-REPORT.md REGISTRY-RULES.md>

Each source file must match its approved sha256 (EXPECTED below) or the build stops.
Renders contract-check/{terms,process,report-template,sample-report,registry}/index.html, then checks all
five (retired wording and tools/wordcheck.py) before writing any of them: one problem and nothing is written.
A page that is a redirect stub (meta swl-page="redirect", e.g. contract-check/terms/) is never overwritten.
Standard library only. All text is HTML-escaped; links are kept only for https:// and site paths.
"""
import hashlib
import html
import json
import re
import sys
from pathlib import Path

EXPECTED = {   # sha256 of the approved copy (29 Nov 2026). Full digest for REGISTRY-RULES (a90ab63b…).
    "TIERS.md": "ed3c8e20", "INTAKE.md": "b589b037", "REPORT-TEMPLATE.md": "063d4c8a",
    "SAMPLE-REPORT.md": "49fe193a",
    "REGISTRY-RULES.md": "a90ab63b28b7cbb4f7f82a4297b1f38c9c9aa2ecbb775b64b6adcda25bf7593a",
}
DOC_LINKS = {"TIERS.md": "/contract-check/terms/", "INTAKE.md": "/contract-check/process/",
             "REPORT-TEMPLATE.md": "/contract-check/report-template/", "REGISTRY-RULES.md": "/contract-check/registry/",
             "SAMPLE-REPORT.md": "/contract-check/sample-report/"}
DOC_TITLES = {"TIERS.md": "the tiers page", "INTAKE.md": "the process page", "REPORT-TEMPLATE.md": "the report template",
              "REGISTRY-RULES.md": "the registry rules", "SAMPLE-REPORT.md": "the sample report"}
ROOT = Path(__file__).resolve().parent.parent
# Phase A copy (29 Nov 2026) that replaces older wording in the approved Markdown for the registry entry.
REVIEWER = "Written by our AI review system"
ENTRY_DISCLAIMER = "Written by our AI review system, not an independent audit firm"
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


HEAD = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'none'; connect-src 'self'; base-uri 'none'; form-action 'none'">
  <meta name="referrer" content="no-referrer">
  <title>{title} | SolWhale Contract Check</title>
  <meta name="description" content="{desc}">
  <meta name="color-scheme" content="light dark">
  <link rel="canonical" href="https://solwhalelabs.com/contract-check/{slug}/">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="SolWhale Labs">
  <meta property="og:title" content="{title} | SolWhale Contract Check">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="https://solwhalelabs.com/contract-check/{slug}/">
  <meta property="og:image" content="https://solwhalelabs.com/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{title} | SolWhale Contract Check">
  <meta name="twitter:description" content="{desc}">
  <meta name="twitter:image" content="https://solwhalelabs.com/og.png">
  <link rel="icon" href="/favicon.png" type="image/png" sizes="32x32">
  <link rel="icon" href="/assets/mark.svg" type="image/svg+xml">
  <script src="/assets/theme-init.js"></script>
  <link rel="stylesheet" href="/assets/swl.css">
  <link rel="stylesheet" href="/contract-check/cc.css">
</head>
<body>
"""


def chrome():
    page = (OUT / "index.html").read_text()
    h = re.search(r'(?m)^[ \t]*<a class="skip"', page)
    m = re.search(r'(?m)^[ \t]*<main\b', page)
    f = re.search(r'(?m)^[ \t]*<footer\b', page)
    e = re.search(r'</footer>\n?', page)
    if not (h and m and f and e):
        sys.exit("contract-check/index.html: header, main or footer not found")
    return page[h.start():m.start()], page[f.start():e.end()]


REDIRECT_MARK = '<meta name="swl-page" content="redirect">'


def is_redirect(path):
    return path.exists() and REDIRECT_MARK in path.read_text(encoding="utf-8")


def word_hits(rel, doc):
    """Run tools/wordcheck.py's rules on one rendered page, in memory."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("wordcheck", ROOT / "tools" / "wordcheck.py")
    wc = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(wc)
    hits = wc.copy_hits(rel, doc)
    for i, line in enumerate(doc.splitlines(), 1):
        for m in wc.BANNED.finditer(wc.strip_allowed(rel, line)):
            hits.append("%s:%d: '%s'" % (rel, i, m.group(0)))
    return hits


def problems(docs):
    out = []
    for slug, doc in docs.items():
        rel = "contract-check/%s/index.html" % slug
        out += ["%s: retired wording '%s'" % (rel, w) for w in RETIRED if w in doc]
        out += word_hits(rel, doc)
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


def one_h1(body):
    """Keep the first H1; demote any later H1 (SEO: one H1 per page)."""
    seen = [False]
    def repl(m):
        if not seen[0]:
            seen[0] = True
            return m.group(0)
        return "<h2>" + m.group(1) + "</h2>"
    return re.sub(r"<h1>(.*?)</h1>", repl, body, flags=re.S)

def page(slug, title, desc, body):
    """Render one page and return its HTML. Nothing is written here."""
    body = one_h1(body)
    header, footer = chrome()
    nav = ('<nav class="cc-crumbs" aria-label="Breadcrumb"><a href="/contract-check/">Contract Check</a> '
           '<span aria-hidden="true">/</span> <span>%s</span></nav>' % html.escape(title))
    doc = (HEAD.format(title=html.escape(title), desc=html.escape(desc), slug=slug) + header +
           '  <main id="main" class="section cc-doc">\n    <div class="wrap-narrow prose">\n' + nav + "\n" + body +
           '\n      <p class="cc-back"><a class="btn btn-secondary" href="/contract-check/#request">Request a Contract Check</a></p>\n'
           "    </div>\n  </main>\n" + footer +
           '  <script src="/assets/theme-toggle.js" defer></script>\n</body>\n</html>\n')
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
    src = Path(src)
    texts = {}
    for name, pre in EXPECTED.items():
        b = (src / name).read_bytes()
        h = hashlib.sha256(b).hexdigest()
        ok = (h == pre) if len(pre) == 64 else h.startswith(pre)
        if not ok:
            sys.exit("%s: sha256 %s does not match the approved %s" % (name, h, pre))
        texts[name] = b.decode("utf-8")
        print(name, h[:8], "ok")
    docs = render_all(texts)
    bad = problems(docs)
    if bad:
        sys.exit("Nothing written. Fix the source copy first:\n  " + "\n  ".join(bad))
    written, kept = write_all(docs)
    print("written:", ", ".join(written) or "none", "| redirect kept:", ", ".join(kept) or "none")


def render_all(texts):
    """All five pages in memory, in build order."""
    return {
        "terms": page("terms", "Tiers, prices and terms", "Contract Check tiers, prices, scope, refunds and privacy.", md(texts["TIERS.md"])),
        "process": page("process", "How a request works", "How we quote, how you pay, what happens next and what we decline.", md(texts["INTAKE.md"])),
        "report-template": page("report-template", "Report template", "The format every Contract Check report follows.", md(texts["REPORT-TEMPLATE.md"])),
        "sample-report": page("sample-report", "Sample report", "A sample Contract Check report.", md(texts["SAMPLE-REPORT.md"])),
        "registry": page("registry", "Registry", "Checked by SolWhale Labs: opt-in list of reviewed code.", registry(texts["REGISTRY-RULES.md"])),
    }


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
