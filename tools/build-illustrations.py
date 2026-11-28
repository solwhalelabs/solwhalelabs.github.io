#!/usr/bin/env python3
"""Writes the card illustrations in assets/illustrations/src/*.svg.

All share the hero art (assets/hero-whale.svg): the same green whale, palette and
shadow, on a soft purple-to-white gradient. Illustrations only: no text, no UI.
Export to webp with tools/export-illustrations.sh.
"""
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets" / "illustrations" / "src"

HEAD = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" role="img" aria-labelledby="t">
<title id="t">{title}</title>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9dcff"/><stop offset=".55" stop-color="#f6f2ff"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
<linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#35f5a8"/><stop offset="1" stop-color="#10d58a"/></linearGradient>
<linearGradient id="sea1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a77bff"/><stop offset="1" stop-color="#7b3fe4"/></linearGradient>
<linearGradient id="sea2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7b3fe4"/><stop offset="1" stop-color="#4a1fa8"/></linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08f"/><stop offset="1" stop-color="#f5b638"/></linearGradient>
<linearGradient id="violet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a77bff"/><stop offset="1" stop-color="#6a2ee0"/></linearGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#3b1d8f" flood-opacity=".18"/></filter>
</defs>
<rect width="640" height="400" fill="url(#sky)"/>
<circle cx="560" cy="40" r="130" fill="#dccbff" opacity=".5"/>
<circle cx="40" cy="330" r="150" fill="#ece4ff" opacity=".8"/>
"""

# The hero whale, unchanged, placed with a transform.
WHALE = """<g transform="translate({tx} {ty}) scale({s})">
<g fill="#9a62ff"><circle cx="262" cy="150" r="11"/><circle cx="236" cy="124" r="9"/><circle cx="288" cy="124" r="9"/><circle cx="262" cy="98" r="7"/></g>
<path d="M262 196c-2-14-2-24 0-34" stroke="#9a62ff" stroke-width="6" stroke-linecap="round" fill="none"/>
<g filter="url(#sh)">
<path d="M120 318c0-74 70-122 168-122 86 0 142 40 162 88l52-44c14-12 34 0 27 18l-22 58 24 60c7 18-12 30-26 18l-57-46c-22 54-84 86-162 86-110 0-166-50-166-116z" fill="url(#body)"/>
<path d="M134 352c24 50 86 78 156 78 66 0 120-24 148-66-48 20-98 28-150 28-62 0-114-14-154-40z" fill="#d6fdec"/>
<path d="M276 372c18 34 54 46 78 34-20-8-40-24-50-46z" fill="#0fbf7c"/>
<circle cx="210" cy="292" r="13" fill="#13111f"/><circle cx="214" cy="287" r="4" fill="#fff"/>
<ellipse cx="236" cy="322" rx="15" ry="9" fill="#ff6f9f" opacity=".45"/>
<path d="M172 320q22 20 48 10" fill="none" stroke="#13111f" stroke-width="5" stroke-linecap="round"/>
</g>
</g>
"""

SEA = """<path d="M0 330c60-18 110-18 170 0s110 18 170 0 110-18 170 0 90 14 130 5v65H0z" fill="url(#sea1)" opacity=".5"/>
<path d="M0 356c70-20 120-20 180 0s120 20 180 0 120-20 180 0 70 13 100 6v58H0z" fill="url(#sea2)"/>
<g fill="#fff" opacity=".55"><circle cx="110" cy="382" r="3.5"/><circle cx="330" cy="390" r="3"/><circle cx="520" cy="378" r="3.5"/></g>
</svg>
"""

def sparkle(x, y, r, fill="#ffd27a"):
    return (f'<path d="M{x} {y-r}C{x+r*.18} {y-r*.18} {x+r*.18} {y-r*.18} {x+r} {y}'
            f'C{x+r*.18} {y+r*.18} {x+r*.18} {y+r*.18} {x} {y+r}'
            f'C{x-r*.18} {y+r*.18} {x-r*.18} {y+r*.18} {x-r} {y}'
            f'C{x-r*.18} {y-r*.18} {x-r*.18} {y-r*.18} {x} {y-r}z" fill="{fill}"/>\n')

def magnifier(cx, cy, r, angle_dx=1, lens="#ffffff"):
    hx, hy = cx + r * .72, cy + r * .72
    return (f'<g filter="url(#sh)"><path d="M{hx:.0f} {hy:.0f}l{r*.75:.0f} {r*.75:.0f}" stroke="#3b1d8f" stroke-width="{r*.34:.0f}" stroke-linecap="round"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{lens}" fill-opacity=".55" stroke="#7b3fe4" stroke-width="{r*.2:.0f}"/>'
            f'<path d="M{cx-r*.5:.0f} {cy-r*.15:.0f}a{r*.55:.0f} {r*.55:.0f} 0 0 1 {r*.4:.0f} -{r*.38:.0f}" stroke="#fff" stroke-width="{r*.12:.0f}" stroke-linecap="round" fill="none"/></g>\n')

def coin(cx, cy, r):
    return (f'<g filter="url(#sh)"><ellipse cx="{cx}" cy="{cy+r*.12:.0f}" rx="{r}" ry="{r}" fill="#e09a1f"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#gold)"/>'
            f'<circle cx="{cx}" cy="{cy}" r="{r*.72:.0f}" fill="none" stroke="#e8a52c" stroke-width="{r*.1:.0f}"/>'
            f'<path d="M{cx} {cy-r*.4:.0f}l{r*.34:.0f} {r*.4:.0f}-{r*.34:.0f} {r*.4:.0f}-{r*.34:.0f}-{r*.4:.0f}z" fill="#fff6d8"/></g>\n')

W = dict(tx=-40, ty=32, s=.72)   # whale on the left, props on the right

def watch():
    return ("A friendly whale beside a floating chart card and a search card",
        '<g filter="url(#sh)"><rect x="384" y="96" width="200" height="132" rx="18" fill="#fff"/>'
        '<rect x="404" y="116" width="70" height="10" rx="5" fill="#e6e0f7"/><rect x="404" y="134" width="44" height="8" rx="4" fill="#efeaf9"/>'
        '<g fill="#c9b3ff"><rect x="406" y="184" width="16" height="24" rx="4"/><rect x="430" y="170" width="16" height="38" rx="4"/><rect x="454" y="192" width="16" height="16" rx="4"/><rect x="478" y="160" width="16" height="48" rx="4"/></g>'
        '<polyline points="506,196 524,170 542,186 564,162" fill="none" stroke="#10c983" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="564" cy="162" r="6" fill="#10c983"/></g>\n'
        '<g filter="url(#sh)"><rect x="420" y="246" width="150" height="62" rx="16" fill="#fff"/>'
        '<circle cx="452" cy="277" r="12" fill="none" stroke="#7b3fe4" stroke-width="5"/><path d="M461 286l10 10" stroke="#7b3fe4" stroke-width="5" stroke-linecap="round"/>'
        '<rect x="484" y="264" width="68" height="9" rx="4.5" fill="#e6e0f7"/><rect x="484" y="281" width="46" height="9" rx="4.5" fill="#d3f7e7"/></g>\n'
        + sparkle(372, 82, 10) + '<circle cx="600" cy="60" r="26" fill="#ffd27a" opacity=".9"/>\n')

def token():
    return ("A friendly whale looking through a magnifier at a coin and a shield",
        '<g filter="url(#sh)"><path d="M520 108l58 22v46c0 40-26 70-58 84-32-14-58-44-58-84v-46z" fill="url(#violet)"/>'
        '<path d="M520 124l42 16v36c0 30-18 54-42 66z" fill="#ffffff" opacity=".14"/>'
        '<path d="M496 182l17 17 33-36" fill="none" stroke="#35f5a8" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/></g>\n'
        + coin(430, 226, 52) + magnifier(420, 196, 46) + sparkle(600, 84, 11) + sparkle(392, 108, 8, "#a77bff"))

def health():
    return ("A friendly whale with a stethoscope and a checklist beside a wallet",
        '<g filter="url(#sh)"><rect x="450" y="70" width="128" height="160" rx="16" fill="#fff"/>'
        '<rect x="486" y="60" width="56" height="20" rx="8" fill="#c9b3ff"/>'
        + "".join(f'<circle cx="478" cy="{y}" r="10" fill="#dcfaee"/><path d="M472 {y}l5 5 9-10" fill="none" stroke="#10c983" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="498" y="{y-5}" width="{w}" height="10" rx="5" fill="#e6e0f7"/>' for y, w in ((112, 58), (150, 46), (188, 52)))
        + '</g>\n'
        '<g filter="url(#sh)"><rect x="372" y="200" width="130" height="92" rx="18" fill="url(#violet)"/>'
        '<path d="M372 226h130" stroke="#5a22c9" stroke-width="4"/><rect x="452" y="232" width="62" height="36" rx="12" fill="#8f5cf5"/><circle cx="472" cy="250" r="7" fill="#ffd27a"/></g>\n'
        '<g fill="none" stroke="#3b1d8f" stroke-width="6" stroke-linecap="round"><path d="M356 92c-6 48 6 76 32 78s40-30 32-78"/><path d="M388 170c0 30 20 44 52 40"/></g>'
        '<g fill="#3b1d8f"><circle cx="356" cy="90" r="7"/><circle cx="420" cy="90" r="7"/></g>'
        '<g filter="url(#sh)"><circle cx="446" cy="212" r="16" fill="#c9cdd8" stroke="#3b1d8f" stroke-width="5"/><circle cx="446" cy="212" r="6" fill="#fff"/></g>\n'
        + sparkle(600, 262, 10) + sparkle(352, 74, 8, "#a77bff"))

def sweeper():
    dots = "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#gold)" stroke="#e8a52c" stroke-width="2"/>' for x, y, r in ((420, 318, 9), (398, 326, 6), (440, 330, 6), (376, 318, 5), (410, 300, 4)))
    return ("A friendly whale sweeping up tiny coins with a broom, with sparkles",
        '<g filter="url(#sh)"><path d="M572 66l-50 176" stroke="#8a5a2b" stroke-width="12" stroke-linecap="round"/>'
        '<path d="M496 236l56 16-4 14-56-16z" fill="#5a22c9"/>'
        '<path d="M492 250l56 16c-2 22-8 40-16 52l-78-22c4-16 18-34 38-46z" fill="url(#gold)"/>'
        '<path d="M500 262l-26 44M516 266l-18 46M532 270l-10 44" stroke="#e09a1f" stroke-width="4" stroke-linecap="round"/></g>\n'
        + dots + sparkle(392, 120, 16) + sparkle(430, 84, 9, "#a77bff") + sparkle(600, 170, 12) + sparkle(392, 230, 8, "#a77bff") + sparkle(540, 330, 9))

def contract():
    rows = ((136, [(0, 22, "#a77bff"), (30, 60, "#c9b3ff")]), (162, [(14, 40, "#35f5a8"), (60, 34, "#e6e0f7")]),
            (188, [(14, 70, "#c9b3ff"), (90, 20, "#ffd27a")]), (214, [(0, 22, "#a77bff"), (30, 44, "#e6e0f7")]))
    code = "".join(f'<rect x="{448+dx}" y="{y}" width="{w}" height="11" rx="5.5" fill="{c}"/>' for y, segs in rows for dx, w, c in segs)
    return ("A friendly whale checking a code scroll with a magnifier",
        '<g filter="url(#sh)"><rect x="424" y="96" width="160" height="164" rx="10" fill="#fff"/>'
        '<rect x="410" y="84" width="188" height="26" rx="13" fill="#d9c6ff"/><rect x="410" y="246" width="188" height="26" rx="13" fill="#d9c6ff"/>'
        '<circle cx="423" cy="97" r="8" fill="#b996ff"/><circle cx="585" cy="259" r="8" fill="#b996ff"/>'
        + code + '</g>\n'
        + magnifier(408, 222, 40) + sparkle(610, 72, 10) + sparkle(384, 120, 8, "#a77bff"))

def projects():
    return ("A friendly whale with a laptop and a small rocket taking off",
        '<g filter="url(#sh)"><rect x="396" y="168" width="150" height="100" rx="12" fill="url(#violet)"/>'
        '<rect x="408" y="180" width="126" height="76" rx="6" fill="#efe6ff"/>'
        '<g fill="#c9b3ff"><rect x="420" y="226" width="14" height="20" rx="3"/><rect x="440" y="214" width="14" height="32" rx="3"/><rect x="460" y="232" width="14" height="14" rx="3"/></g>'
        '<polyline points="486,236 500,218 514,228 526,206" fill="none" stroke="#10c983" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
        '<path d="M376 268h190l-12 18c-3 4-7 6-12 6H400c-5 0-9-2-12-6z" fill="#5a22c9"/></g>\n'
        '<g filter="url(#sh)" transform="rotate(35 570 110)"><path d="M570 48c22 18 30 48 26 84h-52c-4-36 4-66 26-84z" fill="#fff"/>'
        '<circle cx="570" cy="92" r="11" fill="#7b3fe4"/><circle cx="570" cy="92" r="5" fill="#d9c6ff"/>'
        '<path d="M544 116l-16 26 20-4zM596 116l16 26-20-4z" fill="#10c983"/>'
        '<path d="M556 136c4 18 10 26 14 34 4-8 10-16 14-34z" fill="url(#gold)"/></g>\n'
        + '<g fill="#d9c6ff" opacity=".9"><circle cx="520" cy="168" r="7"/><circle cx="506" cy="182" r="5"/><circle cx="530" cy="186" r="4"/></g>'
        + sparkle(388, 96, 10) + sparkle(612, 210, 9, "#a77bff") + sparkle(470, 70, 7))

def sealbook():
    return ("A friendly whale beside a document with a wax seal and a fingerprint",
        '<g filter="url(#sh)"><rect x="430" y="76" width="150" height="196" rx="14" fill="#fff"/>'
        '<rect x="450" y="100" width="70" height="10" rx="5" fill="#e6e0f7"/>'
        '<rect x="450" y="122" width="110" height="8" rx="4" fill="#efeaf9"/><rect x="450" y="140" width="96" height="8" rx="4" fill="#efeaf9"/><rect x="450" y="158" width="104" height="8" rx="4" fill="#efeaf9"/>'
        '<path d="M452 214c10-18 28-18 38 0M458 224c8-12 20-12 28 0M466 234c5-6 11-6 16 0" fill="none" stroke="#c9b3ff" stroke-width="5" stroke-linecap="round"/></g>\n'
        '<g filter="url(#sh)"><path d="M530 246l-14 40 22-10 12 18 8-42z" fill="#ff6f9f"/><path d="M548 246l8 40 12-18 22 10-14-40z" fill="#e5488a"/>'
        '<circle cx="548" cy="238" r="34" fill="url(#violet)"/><circle cx="548" cy="238" r="24" fill="none" stroke="#d9c6ff" stroke-width="4"/>'
        '<path d="M536 238l9 9 17-19" fill="none" stroke="#35f5a8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g>\n'
        + sparkle(404, 96, 10) + sparkle(606, 84, 9, "#a77bff") + coin(392, 270, 22))

def tabtally():
    rows = "".join(f'<rect x="452" y="{y}" width="{w}" height="9" rx="4.5" fill="#e6e0f7"/><rect x="540" y="{y}" width="30" height="9" rx="4.5" fill="#d3f7e7"/>' for y, w in ((118, 62), (140, 48), (162, 70)))
    return ("A friendly whale beside a bill with three coins to split it",
        '<g filter="url(#sh)"><path d="M436 70h144v208l-12-10-12 10-12-10-12 10-12-10-12 10-12-10-12 10-12-10-12 10-12-10z" fill="#fff"/>'
        '<rect x="452" y="90" width="64" height="10" rx="5" fill="#c9b3ff"/>' + rows +
        '<path d="M452 192h118" stroke="#e6e0f7" stroke-width="3" stroke-dasharray="6 6"/>'
        '<rect x="452" y="206" width="52" height="14" rx="7" fill="#a77bff"/><rect x="520" y="204" width="50" height="18" rx="9" fill="url(#gold)"/></g>\n'
        + coin(398, 226, 26) + coin(380, 290, 20) + coin(604, 280, 22) + sparkle(404, 100, 9, "#a77bff") + sparkle(608, 90, 10))

def tip():
    return ("A friendly whale beside a jar of coins with a heart",
        '<g filter="url(#sh)"><path d="M446 110h120l10 16v128c0 18-10 28-28 28H464c-18 0-28-10-28-28V126z" fill="#fff" fill-opacity=".7" stroke="#b996ff" stroke-width="6"/>'
        '<rect x="440" y="94" width="132" height="22" rx="11" fill="#d9c6ff"/>'
        '<g fill="url(#gold)" stroke="#e8a52c" stroke-width="2"><circle cx="478" cy="252" r="16"/><circle cx="514" cy="256" r="16"/><circle cx="550" cy="250" r="16"/><circle cx="496" cy="226" r="16"/><circle cx="532" cy="228" r="16"/></g>'
        '<path d="M506 196c-18-12-30-22-30-34 0-12 10-18 19-18 6 0 10 3 11 8 1-5 5-8 11-8 9 0 19 6 19 18 0 12-12 22-30 34z" fill="#ff6f9f"/></g>\n'
        + sparkle(410, 110, 10) + sparkle(600, 80, 11, "#a77bff") + coin(402, 290, 20))

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in (("whale-watch", watch), ("token-check", token), ("wallet-health-check", health),
                     ("dust-sweeper", sweeper), ("contract-check", contract), ("projects", projects),
                     ("sealbook", sealbook), ("tabtally", tabtally), ("tip-jar", tip)):
        title, props = fn()
        svg = HEAD.format(title=title) + WHALE.format(**W) + props + SEA
        (OUT / f"{name}.svg").write_text(svg, encoding="utf-8")
        print("wrote", f"assets/illustrations/src/{name}.svg")

if __name__ == "__main__":
    main()
