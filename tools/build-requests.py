#!/usr/bin/env python3
"""Build the /requests/ board from data/requests.json (reviewed entries only).

Run: python3 tools/build-requests.py        (writes requests/index.html between the board markers)
     python3 tools/build-requests.py --check (validates only)

Nothing a visitor types is published automatically: someone reviews each request, rewrites it in our
own words and adds it to data/requests.json. The check refuses emails, links and unknown fields.
"""
import html, json, re, sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "requests.json"
PAGE = ROOT / "requests" / "index.html"
START, END = "<!-- swl:requests:start -->", "<!-- swl:requests:end -->"

STATUSES = ["Received", "Reviewing", "Planned", "In build", "Live", "Not planned"]
# cost is optional: leave it out until it is decided (no placeholder text on the board; CEO r5).
COSTS = ["No charge", "Paid"]
SOURCES = ["From our roadmap", "From a request"]
FIELDS = {"id", "title", "description", "cost", "status", "estimate", "target", "source", "reason"}
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}")
URL = re.compile(r"https?://|www\.", re.I)
MONTH = re.compile(r"^20\d\d-(0[1-9]|1[0-2])$")


def problems(d):
    out = []
    if not isinstance(d, dict) or d.get("version") != 1 or not isinstance(d.get("requests"), list):
        return ["top level needs version 1 and a requests list"]
    try:
        date.fromisoformat(d.get("updated", ""))
    except ValueError:
        out.append("updated must be YYYY-MM-DD")
    seen = set()
    for i, r in enumerate(d["requests"]):
        w = "request %d" % i
        if not isinstance(r, dict):
            out.append(w + ": not an object"); continue
        extra = set(r) - FIELDS
        if extra: out.append("%s: unknown fields %s" % (w, sorted(extra)))
        rid = r.get("id", "")
        if not re.fullmatch(r"[a-z0-9-]{3,48}", str(rid)): out.append(w + ": id must be 3-48 of a-z, 0-9, -")
        if rid in seen: out.append(w + ": duplicate id")
        seen.add(rid)
        t, desc = r.get("title"), r.get("description")
        if not isinstance(t, str) or not 3 <= len(t) <= 60: out.append(w + ": title 3-60 characters")
        if not isinstance(desc, str) or not 10 <= len(desc) <= 200: out.append(w + ": description 10-200 characters")
        if "cost" in r and r["cost"] not in COSTS: out.append(w + ": cost, when given, must be one of %s" % COSTS)
        st = r.get("status")
        if st not in STATUSES: out.append(w + ": status must be one of %s" % STATUSES)
        if r.get("source") not in SOURCES: out.append(w + ": source must be one of %s" % SOURCES)
        est, tgt = r.get("estimate"), r.get("target")
        if st in ("Planned", "In build"):
            if not isinstance(est, str) or not est.strip(): out.append(w + ": a planned item needs a build estimate")
            if not isinstance(tgt, str) or not MONTH.match(tgt): out.append(w + ": a planned item needs a target month YYYY-MM")
        elif st in ("Received", "Reviewing"):
            if est is not None or tgt is not None: out.append(w + ": no estimate or target before it is planned")
        if tgt is not None and not (isinstance(tgt, str) and MONTH.match(tgt)): out.append(w + ": target must be YYYY-MM")
        if st == "Not planned":
            if not isinstance(r.get("reason"), str) or len(r["reason"]) < 10: out.append(w + ": Not planned needs a reason")
        elif "reason" in r:
            out.append(w + ": reason is only for Not planned")
        for k in ("title", "description", "estimate", "reason"):
            v = r.get(k)
            if isinstance(v, str) and EMAIL.search(v): out.append("%s: %s contains an email address" % (w, k))
            if isinstance(v, str) and URL.search(v): out.append("%s: %s contains a link" % (w, k))
    return out


def month(s):
    y, m = s.split("-")
    return date(int(y), int(m), 1).strftime("%b %Y")


def render(d):
    e = lambda s: html.escape(s, quote=True)
    cards = []
    for st in STATUSES:
        for r in [x for x in d["requests"] if x["status"] == st]:
            tags = '<span class="rq-status rq-%s">%s</span>' % (e(st.lower().replace(" ", "-")), e(st))
            if r.get("cost"):
                tags += ' <span class="rq-cost">%s</span>' % e(r["cost"])
            bits = ['<article class="card rq-item" id="%s"><div class="card-body">' % e(r["id"]),
                    '<p class="rq-tags">%s</p>' % tags,
                    "<h3>%s</h3>" % e(r["title"]), "<p>%s</p>" % e(r["description"])]
            # Only real facts: an estimate and a target once planned, a reason when not planned. No filler.
            if st == "Not planned":
                bits.append('<dl class="rq-dl"><dt>Why not</dt><dd>%s</dd></dl>' % e(r["reason"]))
            elif st in ("Planned", "In build"):
                bits.append('<dl class="rq-dl"><dt>Build estimate</dt><dd>%s</dd><dt>Target (estimate)</dt><dd>%s</dd></dl>'
                            % (e(r["estimate"]), e(month(r["target"]))))
            src = r["source"]
            bits.append('<p class="muted small">%s%s</p>' % (e(src), ' &middot; <a href="/roadmap/#next">See the roadmap</a>' if src == "From our roadmap" else ""))
            bits.append("</div></article>")
            cards.append("".join(bits))
    upd = date.fromisoformat(d["updated"]).strftime("%-d %b %Y")
    return ('%s\n<p class="muted small">Updated %s. %d %s on the board.</p>\n<div class="rq-board">\n%s\n</div>\n%s'
            % (START, upd, len(cards), "item" if len(cards) == 1 else "items", "\n".join(cards), END))


def main(argv):
    d = json.loads(DATA.read_text(encoding="utf-8"))
    bad = problems(d)
    if bad:
        sys.exit("data/requests.json:\n  " + "\n  ".join(bad))
    if "--check" in argv:
        print("requests.json ok: %d entries" % len(d["requests"])); return
    page = PAGE.read_text(encoding="utf-8")
    i, j = page.index(START), page.index(END) + len(END)
    PAGE.write_text(page[:i] + render(d) + page[j:], encoding="utf-8")
    print("written: requests/index.html (%d entries)" % len(d["requests"]))


if __name__ == "__main__":
    main(sys.argv[1:])
