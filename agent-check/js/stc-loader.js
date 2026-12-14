// Loads the unchanged sol-token-check browser port (js/stc-util.js, js/stc.js), which is written
// for a classic <script> tag and for node. In the page, index.html loads those scripts first, so
// window.STC already exists. In the action bridge frame, and in node tests, this module loads them
// itself. Nothing in js/stc.js or js/stc-util.js is modified, so they stay identical to the
// upstream files in github.com/solwhalelabs/sol-token-check (see NOTICE.md).

let loading = null;

function nodeRequire() {
  // Node only. The browser never takes this branch.
  if (typeof process === "undefined" || !process.versions || !process.versions.node) return null;
  if (typeof process.getBuiltinModule !== "function") return null;
  return process.getBuiltinModule("node:module").createRequire(import.meta.url);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-stc-src="' + src + '"]');
    if (existing && existing.dataset.loaded === "yes") { resolve(); return; }
    const s = existing || document.createElement("script");
    s.addEventListener("load", () => { s.dataset.loaded = "yes"; resolve(); });
    s.addEventListener("error", () => reject(new Error("Could not load " + src)));
    if (!existing) {
      s.src = src;
      s.async = false;
      s.dataset.stcSrc = src;
      document.head.appendChild(s);
    }
  });
}

/** @return Promise of {STC, U} */
export function loadStc() {
  if (loading) return loading;
  loading = (async () => {
    const req = nodeRequire();
    if (req) return { STC: req("./stc.js"), U: req("./stc-util.js") };
    if (!globalThis.STCUtil) await loadScript(new URL("./stc-util.js", import.meta.url).href);
    if (!globalThis.STC) await loadScript(new URL("./stc.js", import.meta.url).href);
    return { STC: globalThis.STC, U: globalThis.STCUtil };
  })();
  return loading;
}
