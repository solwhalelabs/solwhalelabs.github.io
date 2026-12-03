# SolWhale Labs

Hub site for https://solwhalelabs.com/ (also served at https://solwhalelabs.github.io/): Dust Sweeper, Token Check and Contract Check smart contract reviews.

## Publishing

Repository `solwhalelabs.github.io`, owned by `solwhalelabs`. GitHub Pages: branch `main`, folder `/`. Normal fast-forward pushes only.

## One look on every page

- `assets/site.css` is the only stylesheet for every page on solwhalelabs.com, including the pages served from the other repos (they link `/assets/site.css`, same origin). System fonts only; no external CSS, fonts or images. Pages include a Cloudflare Web Analytics beacon (no cookies) from `_partials/analytics.html`.
- `_partials/header.html` and `_partials/footer.html` are the single header and footer. Pages carry them between `<!-- swl:header:start/end -->` and `<!-- swl:footer:start/end -->` markers, and the analytics beacon between `<!-- swl:analytics:start/end -->` immediately before `</body>`.
- `python3 tools/site.py --write [ROOT ...]` copies the partials into every page and adds the Cloudflare insights origins to each page's Content-Security-Policy; `python3 tools/site.py --check [ROOT ...]` fails on any drift, on any other stylesheet, when the analytics CSP origins are missing, or when 'Not financial advice' is not on the page exactly once. Pass the other repo checkouts as extra roots to check them too.
- The header wallet button is a vendored Wallet Standard module (`assets/wallet.js`, licences in `assets/LICENSES/`). It only connects; payments are approved in the buyer's own wallet.
- The 'Security Reviews' nav item is switched off with `hidden` on its `<li>` in `_partials/header.html`.

## Word check

`python3 tools/wordcheck.py` fails when a banned word (free, public, coming soon, proprietary, insider, exclusive, internal, private, in development) appears in a published file. Every exclusion is listed at the top of the script with its reason. Enable the pre-push hook once per clone with `git config core.hooksPath .githooks`; it runs the word check and the drift check.

## Retired pages

GitHub Pages cannot send a server 301, so retired paths (`/autocall/web/`, `/sealbook/`, `/tabtally/` and their demos, `/solwhale-watch/`, `/solwhale-watch/tip/`, `/health-check/`, `/contract-check/terms/`, `/offline.html`) are small stub pages: a 0-second meta refresh, a `location.replace` from `assets/redirect.js`, a canonical link to the new page and `noindex`. They are not in the sitemap, nav or footer.

## AutoCall demo

`/autocall/` is a thin v5 shell (the shared header and footer, and only `/assets/site.css`) that frames the AutoCall web app at `/autocall/app/`. The demo is devnet only and read-only by default: markets and stats load without a wallet; a test wallet is opt-in and stays on devnet.

The app is a Vite-built page with its own CSS and React inline styles, so `tools/site.py` skips HTML under `autocall/app/` only (path prefix, not a meta tag). The wrapper at `autocall/index.html` is still checked like every other page. That exemption is narrower than skipping all of `/autocall/`. To rebuild the app, set `PAGES_BASE=/autocall/app/` in the AutoCall repo and copy the output into `autocall/app/`.

RPC: `https://api.devnet.solana.com` (CORS checked from Origin `https://solwhalelabs.com`). The app Content-Security-Policy `connect-src` allows only that origin, its `wss://` form, this site, and the Spark mUSDC faucet origin used after opt-in.

## Dust Sweeper

`/dust-sweeper/` and the home hero scan module run in the browser only: `assets/dust-sweeper/dust-core.js` (rules, fees, builder, allow-list), `dust-rpc.js` (reads, scan, simulation), `dust-wallet.js` (header wallet bridge), `dust-app.js` (page), `hero-scan.js` (home hero) and `dust-sweeper.css`. One fee rule: 5% of the rent (lamports) the closed accounts return, floored to integer lamports, sent to the Sales address in the same transaction as the closes (each transaction carries the fee for its own closes; a fee that rounds to 0 adds no instruction). The user keeps 95%. Every transaction is checked against the allow-list and simulated before the wallet prompt.

## Service worker

`sw.js` is not registered by any page. It stays at `/sw.js` so browsers that kept a worker from an older site version replace it: pages are network-first (cache only when offline), unversioned `/assets/` files are stale-while-revalidate, checkout and the token-check and watch-pay paths pass straight through, and old caches are deleted on activate. Bump `CACHE` when the rules change.

## Tests

Run every suite with `for t in tools/test-*.py; do python3 "$t" || break; done`, `node tools/test-post-checker-extract.js` `node tools/test-address-check.js` and `node tools/test-dust-sweeper.js`: Contract Check (page and generator), services, security reviews, about, Learn, How we built it, the ecosystem, sources and roadmap pages, Terminal, the post checker, the grouped menu, footer and home Tools section, and the home page address box.
