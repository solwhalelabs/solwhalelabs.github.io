# SolWhale Labs

Hub site for https://solwhalelabs.com/ (also served at https://solwhalelabs.github.io/): Token Check and written Solana reports, built from on-chain data.

## Publishing

Repository `solwhalelabs.github.io`, owned by `solwhalelabs`. GitHub Pages: branch `main`, folder `/`. Normal fast-forward pushes only.

## One look on every page

- `assets/site.css` is the only stylesheet for every page on solwhalelabs.com, including the pages served from the other repos (they link `/assets/site.css`, same origin). System fonts only; no external CSS, fonts, images or trackers.
- `_partials/header.html` and `_partials/footer.html` are the single header and footer. Pages carry them between `<!-- swl:header:start/end -->` and `<!-- swl:footer:start/end -->` markers.
- `python3 tools/site.py --write [ROOT ...]` copies the partials into every page; `python3 tools/site.py --check [ROOT ...]` fails on any drift, on any other stylesheet, or when 'Not financial advice' is not on the page exactly once. Pass the other repo checkouts as extra roots to check them too.
- The header wallet button is a vendored Wallet Standard module (`assets/wallet.js`, licences in `assets/LICENSES/`). It only connects; payments are approved in the buyer's wallet on the checkout.
- The 'Security Reviews' nav item is switched off with `hidden` on its `<li>` in `_partials/header.html`.

## Word check

`python3 tools/wordcheck.py` fails when a banned word (free, public, coming soon, proprietary, insider, exclusive, internal, private, in development) appears in a published file. Every exclusion is listed at the top of the script with its reason. Enable the pre-push hook once per clone with `git config core.hooksPath .githooks`; it runs the word check and the drift check.

## Retired pages

GitHub Pages cannot send a server 301, so retired paths (`/autocall/`, `/sealbook/`, `/tabtally/` and their demos, `/solwhale-watch/`, `/solwhale-watch/tip/`, `/health-check/`, `/dust-sweeper/`, `/contract-check/terms/`, `/offline.html`) are small stub pages: a 0-second meta refresh, a `location.replace` from `assets/redirect.js`, a canonical link to the new page and `noindex`. They are not in the sitemap, nav or footer.

## Service worker

`sw.js` only removes the offline cache of the old site and unregisters itself. Keep it at `/sw.js` for a while so returning browsers pick it up.

## Tests

`python3 tools/test-contract-check.py`, `tools/test-services.py`, `tools/test-security-reviews.py`, `tools/test-about.py`, `tools/test-learn.py` and `tools/test-how-we-built-it.py`.
