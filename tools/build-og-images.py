#!/usr/bin/env python3
"""Build 1200x630 link-preview PNGs using the official Optical Sonar Aperture card.

Run: python3 tools/build-og-images.py
Optional contact sheet: python3 tools/build-og-images.py --sheet DIR
The neutral assets/og/home.png is the approved template and is never overwritten.
Set OG_FONT to an Inter font file if Inter is not installed system-wide.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "og"
TEMPLATE = OUT_DIR / "home.png"
W, H = 1200, 630
BG = (5, 7, 11)
WHITE = (255, 255, 255)

# Output file, headline lines, optional supporting line.
PAGES = [
    ("assets/og/check.png", ["Paste an address.", "See who still holds the strings."], ""),
    ("assets/og/gas.png", ["What will it cost?", "Find out before you hit send."], ""),
    ("assets/og/dust-sweeper.png", ["Sweep the crumbs", "out of your wallet."], ""),
    ("assets/og/post-checker.png", ["Too good to be true?", "Check the post first."], ""),
    ("assets/og/evm-token-check.png", ["Who can still change", "this token?"], ""),
    ("assets/og/contract-check.png", ["What's really in", "this contract?"], ""),
    ("assets/og/health-check.png", ["How's your wallet", "doing, really?"], ""),
    ("assets/og/solana-whale-tracker.png", ["See where the", "big fish swim."], ""),
    ("assets/og/terminal.png", ["Look up a Solana", "token or wallet."], ""),
    ("assets/og/tools.png", ["Security & Privacy Tools"], "Instant checks for sites, browsers & networks."),
    ("assets/og/android.png", ["SolWhale Android", "Your data. Your phone. Your rules."], ""),
    ("assets/og/browser.png", ["SolWhale Browser", "Built-in Tor. 1-Tap Burn.", "Zero Server History."], ""),
    ("assets/og/testers.png", ["SolWhale Android Testers"], "1 Month of Apex ($19.99 Value) at $0 via Google Play"),
    ("assets/og/order.png", ["Order a written", "Solana report."], "Token report 3 USDC · Wallet report 5 USDC · pay in USDC"),
    ("assets/og/token-check.png", ["Check any Solana token", "before you buy."], "Token Check · mint, freeze, metadata and extensions"),
    ("og-request.png", ["Request a tool."], "Tell us what to build next on Solana"),
    ("og-tip.png", ["Back the tools you use."], "Tip SolWhale Labs in SOL or on EVM networks"),
    ("og-work.png", ["Built in the open."], "Our tools, the code behind them, and our reviews"),
]


def find_font() -> str:
    if os.environ.get("OG_FONT"):
        return os.environ["OG_FONT"]
    if os.environ.get("OG_FONT_DIR"):
        p = Path(os.environ["OG_FONT_DIR"]) / "Inter-VariableFont_opsz_wght.ttf"
        if p.is_file():
            return str(p)
    if shutil.which("fc-match"):
        p = subprocess.check_output(["fc-match", "-f", "%{file}", "Inter:weight=semibold"], text=True).strip()
        if p and Path(p).is_file():
            return p
    raise FileNotFoundError("Inter font not found; set OG_FONT to an Inter font file.")


def font(path: str, size: int, weight: int = 600):
    f = ImageFont.truetype(path, size)
    try:
        axes = f.get_variation_axes()
    except OSError:
        return f
    values = []
    for a in axes:
        name = a.get("name", b"")
        if isinstance(name, bytes):
            name = name.decode(errors="ignore")
        if name.lower() in ("weight", "wght"):
            values.append(weight)
        elif name.lower() in ("optical size", "opsz"):
            values.append(min(a["maximum"], max(a["minimum"], size)))
        else:
            values.append(a["default"])
    f.set_variation_by_axes(values)
    return f


def write_png(path: Path, im: Image.Image) -> None:
    info = PngImagePlugin.PngInfo()
    info.add_text("Author", "SolWhale Labs")
    info.add_text("Creator", "SolWhale Labs")
    im.convert("RGB").save(path, pnginfo=info, optimize=True)


def render_one(lines: list[str], support: str, font_path: str) -> Image.Image:
    im = Image.open(TEMPLATE).convert("RGB")
    if im.size != (W, H):
        raise ValueError("The brand template must be 1200x630.")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 240, W - 1, 500), fill=BG)
    size = 76 if len(lines) < 3 else 60
    while size > 30:
        f = font(font_path, size)
        if all(d.textlength(line, font=f) <= W - 160 for line in lines):
            break
        size -= 1
    f = font(font_path, size)
    step = round(size * 1.06)
    total = step * len(lines) + (58 if support else 0)
    y = 240 + (260 - total) / 2
    for line in lines:
        d.text((80, y), line, font=f, fill=WHITE, anchor="lt")
        y += step
    if support:
        d.text((80, y + 14), support, font=font(font_path, 28, 400), fill=(213, 220, 227), anchor="lt")
    return im


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sheet", metavar="DIR", help="Write a contact sheet PNG into DIR")
    args = parser.parse_args()
    try:
        font_path = find_font()
    except FileNotFoundError as e:
        print(e, file=sys.stderr)
        return 1

    built = [("assets/og/home.png", Image.open(TEMPLATE).convert("RGB"))]
    for alias in ("og.png", "assets/og/reports.png"):
        shutil.copyfile(TEMPLATE, ROOT / alias)
    for rel, lines, support in PAGES:
        im = render_one(lines, support, font_path)
        dest = ROOT / rel
        write_png(dest, im)
        built.append((rel, im))
        print(f"{rel}  {dest.stat().st_size} bytes  {im.width}x{im.height}")

    if args.sheet:
        cols, tw, th = 3, 400, 230
        sheet = Image.new("RGB", (cols * tw, ((len(built) + cols - 1) // cols) * th), BG)
        d = ImageDraw.Draw(sheet)
        for i, (rel, im) in enumerate(built):
            x, y = (i % cols) * tw, (i // cols) * th
            sheet.paste(im.resize((400, 210), Image.Resampling.LANCZOS), (x, y))
            d.text((x + 6, y + 213), rel, fill=WHITE)
        dest = Path(args.sheet)
        dest.mkdir(parents=True, exist_ok=True)
        sheet.save(dest / "og-images-contact-sheet.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
