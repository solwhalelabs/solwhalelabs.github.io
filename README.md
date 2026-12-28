# SolWhale Labs

Hub site for https://solwhalelabs.com/ (also served at https://solwhalelabs.github.io/): live cyberattack investigations, SolWhale Android, SolWhale Browser and web security tools.

## Publishing

Repository `solwhalelabs.github.io`, owned by `solwhalelabs`. GitHub Pages: branch `main`, folder `/`. Normal fast-forward pushes only.

## One look on every page

- Pages share `assets/unified.css`, the Optical Sonar Aperture design system. System fonts only; no external CSS, fonts or images. Pages include a Cloudflare Web Analytics beacon (no cookies) from `_partials/analytics.html`.
- `_partials/header.html` and `_partials/footer.html` are the single header and footer. Pages carry them between `<!-- swl:header:start/end -->` and `<!-- swl:footer:start/end -->` markers, and the analytics beacon between `<!-- swl:analytics:start/end -->` immediately before `</body>`.
- `python3 tools/site.py --write [ROOT ...]` copies the partials into every page and adds the Cloudflare insights origins to each page's Content-Security-Policy; `python3 tools/site.py --check [ROOT ...]` fails on any drift, on any other stylesheet, when the analytics CSP origins are missing, or when 'Not financial advice' is not on the page exactly once. Pass the other repo checkouts as extra roots to check them too.

## Word check

`python3 tools/wordcheck.py` fails when a banned word (free, public, coming soon, proprietary, insider, exclusive, internal, private, in development) appears in a published file. Every exclusion is listed at the top of the script with its reason. Enable the pre-push hook once per clone with `git config core.hooksPath .githooks`; it runs the word check and the drift check.

## Installable app and service worker

`manifest.webmanifest` makes the site installable: it opens on `/`, scope `/`, standalone display, black theme and background, as on the dark site (the same value as the `theme-color` meta on every page), icons in `icons/` (192 and 512, plus a maskable 192 and 512, from the SolWhale Labs logo). `assets/sw-register.js` (loaded from the shared header) registers `/sw.js` and shows the footer Install app button only when the browser fires `beforeinstallprompt`. The button stays hidden when the site is already running as an app, after install, and where the browser does not offer installation. On iOS Safari it shows a short Add to Home Screen hint instead. It fails quietly where service workers are missing.

`sw.js` caches the same-origin static shell only. It never intercepts other hosts (the check API, RPC nodes, price sources), non-GET requests, Range requests or requests for `/sw.js` itself. Pages are network first and stored without any query string, so a `?q=` page load is never stored; versioned static files (`?v=`) are cache first; unversioned static files are network first with the stored copy as fallback. A failed cache write is ignored, so the network response is still returned. Activating deletes every other cache. Bump `VERSION` in `sw.js` when its rules change. `tools/test-pwa.py` and `tools/test-pwa-sw.js` check all of this.

## Tests

Run the test suites with:
```sh
for t in tools/test-*.py; do python3 "$t"; done
for t in tools/test-*.js; do node "$t"; done
```
