#!/usr/bin/env python3
"""Keep the schema.org Organization block identical on every page (idempotent).

Usage: python3 tools/seo_org.py [ROOT ...]     (default: the repo root)
Rewrites the Organization object inside each page's application/ld+json script:
adds description and contactPoint, and the full sameAs list. Other JSON-LD types on
the page are left as they are. Run after tools/build-*.py and tools/site.py --write.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ORG_EXTRA = {
    "description": "SolWhale Labs builds community Solana and EVM tools, provides written business security reviews and hardening, and takes custom automation and web client work.",
    "contactPoint": [
        {"@type": "ContactPoint", "contactType": "customer support", "email": "support@solwhalelabs.com"},
    ],
}
SAME_AS = [
    "https://github.com/solwhalelabs",
    "https://x.com/solwhalelabs",
    "https://t.me/solwhalelabs_news",
    "https://www.youtube.com/@solwhalelabs",
    "https://solwhalelabs.hashnode.dev",
    "https://medium.com/@solwhalelabs",
    "https://solwhalelabs.gumroad.com/",
]
LD = re.compile(r'(<script type="application/ld\+json">)(.*?)(</script>)', re.S)


def fix_org(org: dict) -> dict:
    out = {}
    for k, v in org.items():
        if k in ("description", "contactPoint", "sameAs"):
            continue
        out[k] = v
        if k == "email":
            out.update(ORG_EXTRA)
    if "description" not in out:
        out.update(ORG_EXTRA)
    out["sameAs"] = list(SAME_AS)
    return out


def fix_page(text: str) -> str:
    def repl(m):
        data = json.loads(m.group(2))
        items = data.get("@graph", [data]) if isinstance(data, dict) else data
        for i, it in enumerate(items):
            if it.get("@type") == "Organization":
                items[i] = fix_org(it)
        return m.group(1) + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + m.group(3)
    return LD.sub(repl, text)


def main(roots):
    n = 0
    for root in roots:
        for p in Path(root).rglob("*.html"):
            if "autocall/app" in p.as_posix() or ".git" in p.parts:
                continue
            t = p.read_text(encoding="utf-8")
            new = fix_page(t)
            if new != t:
                p.write_text(new, encoding="utf-8")
                n += 1
    print("seo_org: updated %d file(s)" % n)


if __name__ == "__main__":
    main(sys.argv[1:] or [Path(__file__).resolve().parent.parent])
