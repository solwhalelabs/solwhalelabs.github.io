# QA notes: SolWhale Labs hub

## Donate block (placeholder state)
- `assets/donate.js` is the single constants file. `SOL_ADDRESS` and `EVM_ADDRESS` are currently `null`. New addresses are pending and need a safety sign-off.
- While a value is null, the donate section, its nav link, the QR image and the Solana Pay link are hidden and nothing is generated. No addresses appear in the HTML, JS or any image.
- `tools/build-donate-qr.py` generates the QR SVGs at build time, decodes them and fails on any mismatch. It refuses to run while both values are null.
- Wiring was checked on a throwaway copy using the public system-program address (`1111...1111`) and the zero EVM address. It was not a team wallet, and the copy was deleted. Both QR codes decoded exactly. The copy buttons put exactly the address on the clipboard. The Solana Pay href was `solana:<addr>?label=SolWhale%20Labs`. There were zero wallet API calls.

## In-app browser emulation
**Emulated only, not a real-device test.** Headless Chrome mobile emulation: 4 user agents x 3 provider modes (none, `window.phantom.solana`/`window.solana` stub, `window.ethereum`/`window.trustwallet` stub). The stubs are Proxies that record any method call into `window.__walletCalls`.
- Phantom iOS in-app: `... Mobile/15E148 Phantom/ios/26.10.1.40555`. Phantom's mobile in-app browser UA token pattern, from public Phantom/dapp-compat discussions.
- Trust Wallet: no official UA string is published. Generic iOS WebView and Android `; wv)` WebView UAs were used. The `Trust/1.0` token variant is an unverified guess.
- Result with the placeholder build: 12/12 PASS, with zero wallet API calls, zero console or page errors, zero failed or 4xx requests, zero external requests, no horizontal overflow, and the "Try free tools" anchor working. The donate section is hidden and no QR is requested. Details are in `hub-qa/main-emulation.json`. The same 12 combinations also passed in the fixture run with donate enabled.
- The hub never calls a wallet API.

## Lighthouse 13.6.0, local build (reports in `hub-qa/`)
| Form factor | Perf | A11y | Best practices | SEO |
|---|---|---|---|---|
| Mobile | 100 | 100 | 100 | 100 |
| Desktop | 100 | 100 | 100 | 100 |

Mobile: FCP 0.8 s, LCP 0.8 s, TBT 0 ms, CLS 0. The reports are `lighthouse-mobile.report.json` and `lighthouse-desktop.report.json`.

## PWA
- Lighthouse 13 has no PWA category, so Chrome DevTools Protocol `Page.getInstallabilityErrors` was used: no errors. The manifest has 192/512 `any` icons and 192/512 `maskable` icons.
- The service worker `solwhale-hub-shell-v1` caches the static shell only (16 files). It ignores cross-origin requests and never caches wallet, RPC or API data. The cache was unchanged after extra fetches.
- Offline test (server stopped): home loads from the service worker (200). An unknown page serves `offline.html`.

## Known 404s in a local link check
- `assets/qr-*.svg` are intentionally absent until addresses are set (the `data-src` is never loaded while hidden).
- The canonical `https://solwhalelabs.github.io/` returns 404 until the repo is published.

## Checkout pause
- `assets/site.js` exports `CHECKOUT_PAUSED = true`. Buy and checkout links are hidden in the static HTML, and a "Payments paused, back shortly" note is shown in the SolWhale Watch section (and on the Watch tool card). The nav and hero CTAs are plain text: "SolWhale Watch (payments paused)". They are not links.
- `assets/site-ui.js` only toggles those `[data-checkout]` nodes from the flag. It never connects a wallet.
- The four listed products and prices are unchanged.

## AutoCall wording
The AutoCall card no longer says markets are "settled automatically". It says they are designed to settle from the Pyth price by a keeper, and that settlement may be delayed if the keeper is down.
