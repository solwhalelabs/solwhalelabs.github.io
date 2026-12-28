#!/usr/bin/env python3
"""Synchronize legacy link-preview paths with the current Optical Sonar Aperture cards.

Run: python3 tools/build-og-images.py
Optional contact sheet: python3 tools/build-og-images.py --sheet DIR
The current cards are assets/og-solwhale-2026.png and assets/og-reports-2026.png.
"""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "assets/og-solwhale-2026.png"
REPORTS = "assets/og-reports-2026.png"
GROUPS = {
    SITE: ['assets/og/android.png', 'assets/og/browser.png', 'assets/og/check.png', 'assets/og/contract-check.png', 'assets/og/dust-sweeper.png', 'assets/og/evm-token-check.png', 'assets/og/gas.png', 'assets/og/health-check.png', 'assets/og/home.png', 'assets/og/order.png', 'assets/og/post-checker.png', 'assets/og/solana-whale-tracker.png', 'assets/og/terminal.png', 'assets/og/testers.png', 'assets/og/token-check.png', 'assets/og/tools.png', 'og.png', 'og-request.png', 'og-work.png', 'og-tip.png'],
    REPORTS: ['assets/og/bank-of-cyprus-incident-20261228.png', 'assets/og/blackboard-2026-12-28-20261228.png', 'assets/og/coinbase-2026-12-25-20261228.png', 'assets/og/dataiku-2026-12-28-20261228.png', 'assets/og/fwb-belgium-2026-12-28-20261228.png', 'assets/og/hellofresh-2026-12-28-20261228.png', 'assets/og/j-t-banka-2026-12-28-20261228.png', 'assets/og/krakow-city-hall-2026-12-28-20261228.png', 'assets/og/maybank-singapore-2026-12-28-20261228.png', 'assets/og/mistral-ai-2026-12-28-20261228.png', 'assets/og/new-zealand-police-2026-12-28-20261228.png', 'assets/og/phoenix-contact-2026-12-28-20261228.png', 'assets/og/report.png', 'assets/og/reports.png', 'assets/og/rogers-communications-2026-12-27-20261228.png', 'assets/og/samsung-electronics-2026-12-28-20261228.png', 'assets/og/spark-nz-2026-12-28-20261228.png', 'assets/og/springer-nature-2026-12-28-20261228.png', 'assets/og/toss-2026-12-28-20261228.png', 'assets/og/vodafone-uk-2026-12-28-20261228.png', 'assets/og/zurich-life-japan-2026-12-28-20261228.png'],
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sheet", metavar="DIR", help="Write a contact sheet PNG into DIR")
    args = parser.parse_args()
    for source, aliases in GROUPS.items():
        for alias in aliases:
            shutil.copyfile(ROOT / source, ROOT / alias)
            print(f"{alias} <- {source}")
    if args.sheet:
        from PIL import Image
        sheet = Image.new("RGB", (1200, 315), (5, 7, 11))
        for i, source in enumerate(GROUPS):
            with Image.open(ROOT / source) as im:
                sheet.paste(im.convert("RGB").resize((600, 315)), (i * 600, 0))
        dest = Path(args.sheet)
        dest.mkdir(parents=True, exist_ok=True)
        sheet.save(dest / "og-images-contact-sheet.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
