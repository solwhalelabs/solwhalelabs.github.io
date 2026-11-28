#!/usr/bin/env python3
"""Build-time QR generator for the donate block. Run from the repo root after setting real
addresses in assets/donate.js. Needs: pip install segno zxing-cpp pillow.
Refuses to run while an address is null, so no QR is ever made for a placeholder.
Each QR is decoded again and must match the constant exactly."""
import re, sys, io
from pathlib import Path
import segno, zxingcpp
from PIL import Image

src = Path("assets/donate.js").read_text(encoding="utf-8")
def const(name):
    m = re.search(r"export const %s = (null|\"([^\"]*)\");" % name, src)
    if not m: sys.exit("cannot read " + name)
    return m.group(2)
sol, evm = const("SOL_ADDRESS"), const("EVM_ADDRESS")
if not sol and not evm:
    sys.exit("both addresses are null: nothing to build")
for name, val in (("sol", sol), ("evm", evm)):
    if not val: continue
    q = segno.make(val, error="m")
    q.save(f"assets/qr-{name}.svg", kind="svg", scale=8, border=4, dark="#0B1220", light="#FFFFFF", xmldecl=True)
    buf = io.BytesIO(); q.save(buf, kind="png", scale=8, border=4, dark="#0B1220", light="#FFFFFF")
    got = [r.text for r in zxingcpp.read_barcodes(Image.open(buf).convert("RGB"))]
    if got != [val]: sys.exit(f"decode mismatch for {name}: {got!r}")
    print(f"qr-{name}.svg ok, decodes exactly")
