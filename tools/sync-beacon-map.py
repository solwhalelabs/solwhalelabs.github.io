#!/usr/bin/env python3
"""Sync the embedded first-paint map fallback on the homepage and reports hub.

Usage: python3 tools/sync-beacon-map.py
Source of truth: reports/beacons.json (a JSON array).
"""
from pathlib import Path
import html
import json
import re

ROOT = Path(__file__).resolve().parents[1]
data = json.loads((ROOT / "reports/beacons.json").read_text())
assert isinstance(data, list), "reports/beacons.json must contain an array"
seen = set()
for b in data:
    for key in ("id", "org", "city", "country", "lat", "lon", "score", "grade", "status", "updated", "url", "summary"):
        assert key in b, f"Missing {key}: {b}"
    assert b["id"] not in seen, f"Duplicate id: {b['id']}"
    seen.add(b["id"])
    assert re.fullmatch(r"/reports/[a-zA-Z0-9_-]+/", b["url"]), b["url"]
    assert (ROOT / b["url"].strip("/") / "index.html").is_file(), b["url"]
    assert -90 <= b["lat"] <= 90 and -180 <= b["lon"] <= 180, b["id"]
    assert b["grade"] in ("A", "B", "C", "D", "E", "F"), b["id"]


# Keep searchable metadata consistent between the reports hub and homepage map.
hub = (ROOT / "reports/index.html").read_text()
card_data = {}
for match in re.finditer(r'<article\b([^>]*\bclass="report-card-item"[^>]*)>(.*?)</article>', hub, re.S):
    attrs, body = match.groups()
    link = re.search(r'<a\b[^>]*class="report-card"[^>]*href="([^"]+)"', body)
    if not link:
        continue
    title = re.search(r'<[^>]*class="report-card-title"[^>]*>(.*?)</h2>', body, re.S)
    summary = re.search(r'<p\b[^>]*class="report-card-summary"[^>]*>(.*?)</p>', body, re.S)
    search = re.search(r'\bdata-search="([^"]*)"', attrs)
    def plain(m):
        return html.unescape(re.sub(r"<[^>]+>", " ", m.group(1))) if m else ""
    card_data[link.group(1)] = (plain(title), plain(search), plain(summary))

changed = False
for b in data:
    if b["url"] not in card_data:
        continue
    title, search, summary = card_data[b["url"]]
    if not b.get("domains"):
        domains = []
        for token in search.split():
            token = token.strip(".,;:()")
            if re.fullmatch(r"(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}", token) and token not in domains:
                domains.append(token)
        if domains:
            b["domain"] = domains[0]
            b["domains"] = domains
            changed = True
    existing = b.get("keywords", "")
    existing = " ".join(existing) if isinstance(existing, list) else str(existing)
    known = set(existing.lower().split())
    added = []
    for token in " ".join((title, search, summary)).split():
        low = token.lower()
        if low not in known:
            known.add(low)
            added.append(token)
    if added:
        b["keywords"] = " ".join(([existing] if existing else []) + added)
        changed = True
if changed:
    (ROOT / "reports/beacons.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")

active = [b for b in data if not re.match(r"\s*closed\b", str(b["status"]), re.I)]
payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")

def band(b):
    return {"F": "f", "E": "d", "D": "d", "C": "c", "B": "ab", "A": "ab"}[b["grade"]]

initial = ""
for b in active:
    x = (b["lon"] + 180) / 360 * 1000
    y = (84 - b["lat"]) / 141 * 391.67
    initial += f'<circle class="swm-initial swm-{band(b)}" cx="{x:.1f}" cy="{y:.1f}" r="4"/>'

for name in ("index.html", "reports/index.html"):
    p = ROOT / name
    s = p.read_text()
    s, n = re.subn(r'(<script type="application/json" id="swm-fallback">).*?(<\/script>)',
                   lambda m: m.group(1) + payload + m.group(2), s, flags=re.S)
    assert n == 1, name
    s, n = re.subn(r'(<g class="swm-initials">).*?(</g>)', lambda m: m.group(1) + initial + m.group(2), s, flags=re.S)
    assert n == 1, name
    count = len(active)
    label = str(count)
    s, n = re.subn(r'(<span[^>]* data-swm-count[^>]*>).*?(</span>)', lambda m: m.group(1) + label + m.group(2), s)
    assert n == 1, name
    p.write_text(s)

print(f"Synced {len(active)} active beacons to homepage and reports hub.")
