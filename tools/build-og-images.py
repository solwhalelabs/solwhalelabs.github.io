#!/usr/bin/env python3
"""Build the 1200x630 link-preview PNGs for SolWhale Labs pages.

Reproducible: python3 tools/build-og-images.py
Optional contact sheet: python3 tools/build-og-images.py --sheet DIR

Fonts come from the Marketing IG sample set (the same TTF paths named in
/workspace/team/marketing/ig-visual-samples-20261206/src/build.py).
The mascot is /workspace/team/marketing/logos/solwhalelabs-logo-512.png.
Override with OG_FONT_DIR and OG_MASCOT if those paths move.

Each image is navy #0B1020 with a soft teal glow, the mascot at about 30% of
the image height (never stretched, recoloured or cropped), one headline in
Bricolage Grotesque, and a small solwhalelabs.com/<page> footer in Inter.
PNG text chunks are Author and Creator = SolWhale Labs only.
"""
from __future__ import annotations

import argparse
import os
import re
import struct
import sys
import tempfile
import zlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONT_DIR = Path(os.environ.get("OG_FONT_DIR", "/workspace/team/marketing/ig-visual-samples-20261206/src"))
MASCOT_PATH = Path(os.environ.get("OG_MASCOT", "/workspace/team/marketing/logos/solwhalelabs-logo-512.png"))
BRICO_VAR = FONT_DIR / "Bricolage.ttf"
INTER_VAR = FONT_DIR / "Inter-VariableFont_opsz_wght.ttf"
OUT_DIR = ROOT / "assets" / "og"

W, H = 1200, 630
NAVY = (0x0B, 0x10, 0x20, 255)
MINT = (0x10, 0xC9, 0x83)
WHITE = (255, 255, 255, 255)
# Mascot height as a share of the canvas. 0.30 is the brief; the 25-35% range
# from Marketing still leaves room around the drawing.
MASCOT_SHARE = 0.30
# Logo file navy is #0B1220; punch only near-navy pixels so the drawing sits on
# the canvas colour and the glow can show around it. The drawing itself is kept.
NAVY_KEY = (11, 18, 32)

# slug, path shown in the footer, Marketing-approved headline (exact).
# Voice is still with the CEO. Keep the current home line, or set this
# to "Look before you jump in." and rebuild to swap home.png in one place
# (then match the home alts and tests).
HOME_LINE = "Look before you ape in."

PAGES = [
    ("home", "/", HOME_LINE),
    ("check", "/check/", "Paste an address. See who still holds the strings."),
    ("gas", "/gas/", "What will it cost? Find out before you hit send."),
    ("dust-sweeper", "/dust-sweeper/", "Sweep the crumbs out of your wallet."),
    ("post-checker", "/post-checker/", "Too good to be true? Check the post first."),
    ("evm-token-check", "/evm-token-check/", "Who can still change this token?"),
    ("contract-check", "/contract-check/", "What's really in this contract?"),
    ("health-check", "/health-check/", "How's your wallet doing, really?"),
    ("solana-whale-tracker", "/solana-whale-tracker/", "See where the big fish swim."),
    ("terminal", "/terminal/", "Look up a Solana token or wallet."),
    ("tools", "/tools/", "Small tools for big on-chain questions."),
]

# When a headline has two sentences, prefer that break over a mid-sentence wrap.
PREFERRED = {
    "Paste an address. See who still holds the strings.": (
        "Paste an address.",
        "See who still holds the strings.",
    ),
    "What will it cost? Find out before you hit send.": (
        "What will it cost?",
        "Find out before you hit send.",
    ),
    "Too good to be true? Check the post first.": (
        "Too good to be true?",
        "Check the post first.",
    ),
    "Sweep the crumbs out of your wallet.": (
        "Sweep the crumbs out",
        "of your wallet.",
    ),
    "Small tools for big on-chain questions.": (
        "Small tools for",
        "big on-chain questions.",
    ),
    "Who can still change this token?": (
        "Who can still change",
        "this token?",
    ),
    "What's really in this contract?": (
        "What's really in",
        "this contract?",
    ),
    "How's your wallet doing, really?": (
        "How's your wallet",
        "doing, really?",
    ),
    "See where the big fish swim.": (
        "See where the",
        "big fish swim.",
    ),
    "Look up a Solana token or wallet.": (
        "Look up a Solana",
        "token or wallet.",
    ),
    # Both voice options, so swapping HOME_LINE keeps the wrap.
    "Look before you ape in.": (
        "Look before you",
        "ape in.",
    ),
    "Look before you jump in.": (
        "Look before you",
        "jump in.",
    ),
}


def instanced_font(var_path: Path, axes: dict, dest: Path) -> Path:
    if dest.exists() and dest.stat().st_mtime >= var_path.stat().st_mtime:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    font = TTFont(var_path)
    instantiateVariableFont(font, axes, inplace=True, overlap=True)
    font.save(dest)
    return dest


def key_navy(im: Image.Image) -> Image.Image:
    """Turn near-navy pixels transparent. Does not cut the mascot drawing."""
    im = im.convert("RGBA")
    pix = im.load()
    w, h = im.size
    kr, kg, kb = NAVY_KEY
    for y in range(h):
        for x in range(w):
            r, g, b, a = pix[x, y]
            dist2 = (r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2
            # Navy field only: low luma, close to the logo's baked-in navy.
            # Green body and purple marks stay (high chroma).
            if dist2 <= 28 ** 2 and max(r, g, b) < 48 and (g - r) < 20 and (b - r) < 40:
                pix[x, y] = (r, g, b, 0)
    return im


def load_mascot(content_height: int) -> Image.Image:
    """Scale the full (uncropped) mascot so the drawing is about content_height tall."""
    src = Image.open(MASCOT_PATH)
    keyed = key_navy(src)
    bbox = keyed.getbbox()
    if not bbox:
        raise RuntimeError("mascot keying removed every pixel")
    bw, bh = bbox[2] - bbox[0], bbox[3] - bbox[1]
    scale = content_height / bh
    new = (max(1, round(src.size[0] * scale)), max(1, round(src.size[1] * scale)))
    return keyed.resize(new, Image.Resampling.LANCZOS)


def glow_layer(size, cx, cy, rx, ry, color, peak, blur):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=peak)
    mask = mask.filter(ImageFilter.GaussianBlur(blur))
    layer = Image.new("RGBA", size, color + (0,))
    layer.putalpha(mask)
    return layer


def text_width(font: ImageFont.FreeTypeFont, text: str, tracking: float) -> float:
    if not text:
        return 0.0
    return font.getlength(text) + tracking * (len(text) - 1)


def wrap_lines(text: str, font, max_width: float, tracking: float, preferred=None) -> list[str]:
    if preferred and all(text_width(font, line, tracking) <= max_width for line in preferred):
        return list(preferred)
    parts = re.split(r"(?<=[.!?])\s+", text)
    if len(parts) > 1 and all(text_width(font, p, tracking) <= max_width for p in parts):
        return parts
    words = text.split()
    lines, cur = [], ""
    for word in words:
        trial = word if not cur else cur + " " + word
        if text_width(font, trial, tracking) <= max_width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines or [text]


def measure(font, lines, size, tracking):
    line_h = size * 1.06
    height = line_h * len(lines)
    widest = max(text_width(font, line, tracking) for line in lines) if lines else 0
    return height, widest, line_h


def fit_headline(text: str, font_path: Path, max_width: float, max_height: float, preferred=None):
    # Shrink to keep a chosen two-line break before falling back to a greedy wrap.
    def try_lines(lines, min_size):
        for size in range(88, min_size - 1, -1):
            font = ImageFont.truetype(str(font_path), size)
            tracking = -0.02 * size
            height, widest, line_h = measure(font, lines, size, tracking)
            if height <= max_height and widest <= max_width:
                return font, size, tracking, list(lines), line_h
        return None

    if preferred:
        hit = try_lines(preferred, 44)
        if hit:
            return hit
    parts = re.split(r"(?<=[.!?])\s+", text)
    if len(parts) > 1:
        hit = try_lines(parts, 44)
        if hit:
            return hit
    for size in range(88, 39, -1):
        font = ImageFont.truetype(str(font_path), size)
        tracking = -0.02 * size
        lines = wrap_lines(text, font, max_width, tracking, preferred=None)
        height, widest, line_h = measure(font, lines, size, tracking)
        if height <= max_height and widest <= max_width and len(lines) <= 3:
            return font, size, tracking, lines, line_h
    font = ImageFont.truetype(str(font_path), 40)
    tracking = -0.02 * 40
    lines = wrap_lines(text, font, max_width, tracking, preferred)
    _, _, line_h = measure(font, lines, 40, tracking)
    return font, 40, tracking, lines, line_h


def draw_spaced(draw: ImageDraw.ImageDraw, xy, text, font, fill, tracking):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=font, fill=fill)
        x += font.getlength(ch) + tracking


def write_png(path: Path, im: Image.Image) -> None:
    """Save as PNG with only Author/Creator text chunks (SolWhale Labs)."""
    import io

    buf = io.BytesIO()
    # No default Software chunk if we rebuild the file ourselves.
    im.save(buf, format="PNG", optimize=True, compress_level=9)
    data = buf.getvalue()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    out = data[:8]
    i = 8
    texts = (("Author", "SolWhale Labs"), ("Creator", "SolWhale Labs"))
    while i < len(data):
        ln = struct.unpack(">I", data[i : i + 4])[0]
        typ = data[i + 4 : i + 8]
        chunk = data[i : i + 12 + ln]
        i += 12 + ln
        if typ in (b"IHDR", b"IDAT", b"PLTE", b"tRNS"):
            out += chunk
        elif typ == b"IEND":
            for k, v in texts:
                payload = k.encode("latin-1") + b"\x00" + v.encode("latin-1")
                crc = zlib.crc32(b"tEXt" + payload) & 0xFFFFFFFF
                out += struct.pack(">I", len(payload)) + b"tEXt" + payload + struct.pack(">I", crc)
            out += chunk
    path.write_bytes(out)


def render_one(slug: str, page: str, headline: str, brico: Path, inter: Path) -> Image.Image:
    canvas = Image.new("RGBA", (W, H), NAVY)

    mascot = load_mascot(round(H * MASCOT_SHARE))
    mw, mh = mascot.size
    # Place by the drawing's box so the file's transparent padding does not
    # shove the mascot into the corner or leave a wide empty gap. The file
    # itself is not cropped.
    content = mascot.getbbox()
    left_pad = 72
    mx = left_pad - content[0]
    my = (H - (content[3] - content[1])) // 2 - 8 - content[1]
    cx = mx + (content[0] + content[2]) // 2
    cy = my + (content[1] + content[3]) // 2

    # Soft teal glow behind the mascot, plus a fainter wash over the headline.
    canvas = Image.alpha_composite(canvas, glow_layer((W, H), cx, cy, 280, 240, (14, 180, 170), 50, 90))
    canvas = Image.alpha_composite(canvas, glow_layer((W, H), cx, cy, 170, 150, MINT, 70, 55))
    canvas = Image.alpha_composite(canvas, glow_layer((W, H), 820, 300, 420, 260, (16, 201, 131), 22, 120))

    canvas.alpha_composite(mascot, (mx, my))

    text_x = mx + content[2] + 56
    text_r = W - 72
    text_w = text_r - text_x
    footer = "solwhalelabs.com" + (page if page != "/" else "/")
    footer_font = ImageFont.truetype(str(inter), 26)
    footer_y = H - 64

    preferred = PREFERRED.get(headline)
    font, size, tracking, lines, line_h = fit_headline(
        headline, brico, text_w, footer_y - 80, preferred
    )
    block_h = line_h * len(lines)
    # Centre the block against the visible mascot, above the footer.
    vis_top, vis_h = my + content[1], content[3] - content[1]
    text_y = vis_top + (vis_h - block_h) / 2
    text_y = max(72, min(text_y, footer_y - 28 - block_h))

    draw = ImageDraw.Draw(canvas)
    y = text_y
    for line in lines:
        draw_spaced(draw, (text_x, y), line, font, WHITE, tracking)
        y += line_h

    draw.text((text_x, footer_y), footer, font=footer_font, fill=MINT + (255,))
    return canvas.convert("RGB")


def contact_sheet(images: list[tuple[str, Image.Image]], dest: Path, inter: Path) -> None:
    cols, rows = 3, 4
    thumb_w, thumb_h = 400, 210
    label_h, gap, pad = 36, 16, 28
    title_h = 64
    sheet_w = pad * 2 + cols * thumb_w + (cols - 1) * gap
    sheet_h = pad + title_h + rows * (thumb_h + label_h) + (rows - 1) * gap + pad
    sheet = Image.new("RGB", (sheet_w, sheet_h), (0x0B, 0x10, 0x20))
    draw = ImageDraw.Draw(sheet)
    title_font = ImageFont.truetype(str(inter), 28)
    label_font = ImageFont.truetype(str(inter), 16)
    draw.text((pad, pad), "SolWhale Labs  link previews  1200x630", font=title_font, fill=WHITE)
    for i, (slug, im) in enumerate(images):
        r, c = divmod(i, cols)
        x = pad + c * (thumb_w + gap)
        y = pad + title_h + r * (thumb_h + label_h + gap)
        thumb = im.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (x, y))
        # mint hairline around each thumb
        draw.rectangle((x, y, x + thumb_w - 1, y + thumb_h - 1), outline=MINT)
        draw.text((x, y + thumb_h + 8), slug, font=label_font, fill=MINT + (255,))
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Keep metadata consistent on the sheet too.
    write_png(dest, sheet)


def main() -> int:
    parser = argparse.ArgumentParser(description="Build SolWhale Labs 1200x630 link-preview PNGs.")
    parser.add_argument("--sheet", metavar="DIR", help="Write a contact sheet PNG into DIR")
    args = parser.parse_args()

    for p, label in ((BRICO_VAR, "Bricolage.ttf"), (INTER_VAR, "Inter TTF"), (MASCOT_PATH, "mascot")):
        if not p.is_file():
            print("missing %s at %s" % (label, p), file=sys.stderr)
            return 1

    cache = Path(tempfile.gettempdir()) / "solwhale-og-fonts"
    brico = instanced_font(BRICO_VAR, {"wght": 800, "wdth": 100, "opsz": 96}, cache / "Bricolage-800.ttf")
    inter = instanced_font(INTER_VAR, {"wght": 600, "opsz": 14}, cache / "Inter-600.ttf")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    built = []
    for slug, page, headline in PAGES:
        im = render_one(slug, page, headline, brico, inter)
        dest = OUT_DIR / ("%s.png" % slug)
        write_png(dest, im)
        built.append((slug, im))
        print("%s  %d bytes  %dx%d" % (dest.relative_to(ROOT), dest.stat().st_size, *im.size))

    if args.sheet:
        sheet_dir = Path(args.sheet)
        sheet_path = sheet_dir / "og-images-contact-sheet.png"
        contact_sheet(built, sheet_path, inter)
        print("sheet  %s  %d bytes" % (sheet_path, sheet_path.stat().st_size))
    return 0


if __name__ == "__main__":
    sys.exit(main())
