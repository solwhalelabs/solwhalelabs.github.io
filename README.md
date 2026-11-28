# SolWhale Labs

Hub site for https://solwhalelabs.com/ (also served at https://solwhalelabs.github.io/). Free checkers and paid reports for Solana, from public on-chain data. Not financial advice.

## Publishing

Public repository named `solwhalelabs.github.io`, owned by `solwhalelabs`. GitHub Pages: branch `main`, folder `/`. Normal fast-forward pushes only.

## Donate block

Donation addresses live only in `assets/donate.js`. They are currently `null` (placeholders), and while a value is `null` the donate block, its nav link and its QR code are not rendered at all. New addresses need a safety sign-off before they are set. After setting them, run `python3 tools/build-donate-qr.py` from the repo root: it writes `assets/qr-sol.svg` and `assets/qr-evm.svg`, decodes each one and fails on any mismatch, and then add those two files to the `SHELL` list in `sw.js` if you want them cached offline. Donations are optional and unlock nothing. The tip jar never connects a wallet or sends a transaction. The free tools never ask you to connect a wallet. Paid checkout and Reclaim/Sweeper let you connect only to approve your own transaction.


## Checkout pause

`assets/site.js` holds `CHECKOUT_PAUSED`. It is currently `true`, so buy and checkout links are hidden and the page shows "Payments paused, back shortly". The static HTML matches that value, so the notice still appears if JavaScript is off. To unpause: set `CHECKOUT_PAUSED` to `false`, then flip the `hidden` attributes on `[data-checkout="open"]` and `[data-checkout="paused"]` so the no-JS HTML stays consistent.

## Illustrations

The card art lives in `assets/illustrations/`. The SVG sources are in `assets/illustrations/src/` and are written by `python3 tools/build-illustrations.py`, which reuses the whale from `assets/hero-whale.svg`. Export them to 1200x750 webp with `CHROME=<path to headless chrome> tools/export-illustrations.sh` (needs Python Pillow). Illustrations only: no text, screenshots or UI in the images.

## PWA

`manifest.webmanifest` and `sw.js` provide an installable app with an offline shell. The service worker caches only the static shell (HTML, CSS, icons, local JS) and never caches wallet data or any RPC or API response. Bump `CACHE` in `sw.js` when the shell changes.

See `QA-NOTES.md` for test results.
