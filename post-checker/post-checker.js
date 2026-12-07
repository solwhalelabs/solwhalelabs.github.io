/* Crypto post checker: read-only Solana lookups from the visitor's browser. */
(function (global) {
  "use strict";

  var RPC_URL = "https://solana-rpc.publicnode.com";
  var METHOD_LINE = "Solana on-chain data, read via Solana RPC";
  var PRIVACY_LINE = "Read-only. Nothing is stored.";   // where lookups go: /privacy/#lookups (linked next to it)
  var LABELS = Object.freeze({
    MATCH: "Matches on-chain data",
    CANT: "Can't verify",
    LOOK: "Worth a closer look"
  });
  var B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  var B58_RE = /[1-9A-HJ-NP-Za-km-z]{32,88}/g;
  var EVM_RE = /\b0x[a-fA-F0-9]{40}\b/g;
  var URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/gi;
  var HANDLE_RE = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{2,32})\b/g;
  var AMOUNT_RE = /\b\d[\d,]*(?:\.\d+)?\s*(?:SOL|USDC|USDT|PYUSD|tokens?)\b/i;
  var HOLDERS_RE = /\bholders?\b/i;
  var POOL_RE = /\b(?:liquidity|pool reserves|reserves in (?:the |a )?pool|in the pool|pool TVL)\b/i;
  var TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  var TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
  var SYSTEM_PROGRAM = "11111111111111111111111111111111";
  var BPF_UPGRADEABLE = "BPFLoaderUpgradeab1e11111111111111111111111";
  var STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";
  var VOTE_PROGRAM = "Vote111111111111111111111111111111111111111";
  var MAX_ITEMS = 25;

  function decodeBase58(str) {
    if (!str || typeof str !== "string") return null;
    var n = 0n;
    var i, idx;
    for (i = 0; i < str.length; i++) {
      idx = B58.indexOf(str.charAt(i));
      if (idx < 0) return null;
      n = n * 58n + BigInt(idx);
    }
    var bytes = [];
    while (n > 0n) {
      bytes.push(Number(n % 256n));
      n = n / 256n;
    }
    bytes.reverse();
    var lead = 0;
    for (i = 0; i < str.length; i++) {
      if (str.charAt(i) === "1") lead++;
      else break;
    }
    var out = new Uint8Array(lead + bytes.length);
    for (i = 0; i < bytes.length; i++) out[lead + i] = bytes[i];
    return out;
  }

  function classifyBase58(str) {
    var bytes = decodeBase58(str);
    if (!bytes) return null;
    if (bytes.length === 32) return "pubkey";
    if (bytes.length === 64) return "signature";
    return null;
  }

  function stripUrlTrail(url) {
    return url.replace(/[.,;:!?)]+$/g, "");
  }

  function extract(text) {
    var src = text || "";
    var items = [];
    var seen = Object.create(null);
    function add(item) {
      var key = item.kind + ":" + item.value;
      if (seen[key]) return;
      seen[key] = true;
      items.push(item);
    }

    var urls = src.match(URL_RE) || [];
    var u, i;
    for (i = 0; i < urls.length; i++) {
      u = stripUrlTrail(urls[i]);
      if (u) add({ kind: "url", value: u });
    }

    var evm = src.match(EVM_RE) || [];
    for (i = 0; i < evm.length; i++) add({ kind: "evm", value: evm[i] });

    var found, typ;
    B58_RE.lastIndex = 0;
    while ((found = B58_RE.exec(src))) {
      typ = classifyBase58(found[0]);
      if (typ === "signature") add({ kind: "signature", value: found[0] });
      else if (typ === "pubkey") add({ kind: "pubkey", value: found[0] });
    }

    HANDLE_RE.lastIndex = 0;
    var h;
    while ((h = HANDLE_RE.exec(src))) {
      add({ kind: "handle", value: "@" + h[2] });
    }

    if (HOLDERS_RE.test(src)) {
      add({ kind: "claim", value: "Holder count", claim: "holders" });
    }
    if (POOL_RE.test(src)) {
      add({ kind: "claim", value: "Pool reserves", claim: "pool" });
    }
    if (AMOUNT_RE.test(src)) {
      add({ kind: "claim", value: "Amount named in the post", claim: "amount" });
    }

    return items;
  }

  function rpcBody(id, method, params) {
    return { jsonrpc: "2.0", id: id, method: method, params: params };
  }

  function postRpc(payload) {
    return fetch(RPC_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error("rpc-http-" + res.status);
      return res.json();
    });
  }

  function rpcCall(payload) {
    return postRpc(payload).then(function (data) {
      return data;
    }, function (err) {
      if (!Array.isArray(payload) || payload.length < 2) throw err;
      // Some methods are refused in a batch; retry each call on its own.
      return Promise.all(payload.map(function (one) {
        return postRpc(one).then(function (row) {
          return row;
        }, function (oneErr) {
          return { jsonrpc: "2.0", id: one.id, error: { message: String(oneErr && oneErr.message ? oneErr.message : oneErr) } };
        });
      }));
    });
  }

  function asArray(x) {
    return Array.isArray(x) ? x : [x];
  }

  function ownerLabel(owner) {
    if (owner === SYSTEM_PROGRAM) return "system account (wallet)";
    if (owner === TOKEN_PROGRAM) return "token program account";
    if (owner === TOKEN_2022) return "Token-2022 account";
    if (owner === BPF_UPGRADEABLE) return "upgradeable program data, or a program account";
    if (owner === STAKE_PROGRAM) return "stake account";
    if (owner === VOTE_PROGRAM) return "vote account";
    return "other. Owner: " + owner;   // audit-10 r3: the owner ends the line, shown short with Copy
  }

  function b64ToBytes(raw) {
    var bin = atob(raw);
    var out = new Uint8Array(bin.length);
    var i;
    for (i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // audit-10 r3: display helpers (assets/addr-ui.js) in the page; the same file under Node for tests.
  function addrUi() {
    if (global && global.SWLAddr) return global.SWLAddr;
    if (typeof require === "function") { try { return require("../assets/addr-ui.js"); } catch (e) { /* fall through */ } }
    return null;
  }

  function formatUiAmount(supply, decimals) {
    var s = supply.toString();
    if (!decimals) return s;
    s = s.padStart(decimals + 1, "0");
    var whole = s.slice(0, s.length - decimals);
    var frac = s.slice(s.length - decimals).replace(/0+$/, "");
    return frac ? whole + "." + frac : whole;
  }

  function parseMint(info) {
    if (!info || !info.owner) return null;
    if (info.owner !== TOKEN_PROGRAM && info.owner !== TOKEN_2022) return null;
    var raw = info.data && info.data[0];
    var encoding = info.data && info.data[1];
    if (!raw || encoding !== "base64") return null;
    try {
      var bytes = b64ToBytes(raw);
      // Classic SPL mint is 82 bytes; Token-2022 mints start with the same layout.
      if (bytes.length < 82) return null;
      var supply = 0n;
      var i;
      for (i = 0; i < 8; i++) supply += BigInt(bytes[36 + i]) << BigInt(8 * i);
      var decimals = bytes[44];
      return {
        decimals: decimals,
        supply: formatUiAmount(supply, decimals),
        rawSupply: supply.toString()
      };
    } catch (e) {
      return null;
    }
  }

  function lookupAll(items, opts) {
    opts = opts || {};
    var fetchFn = opts.rpcCall || rpcCall;
    var pubkeys = [];
    var sigs = [];
    var i, it;
    var capped = items.slice(0, MAX_ITEMS);
    for (i = 0; i < capped.length; i++) {
      it = capped[i];
      if (it.kind === "pubkey") pubkeys.push(it.value);
      else if (it.kind === "signature") sigs.push(it.value);
    }

    var batch = [rpcBody(1, "getSlot", [{ commitment: "confirmed" }])];
    var id = 2;
    var pubkeyIds = {};
    var sigId = null;
    for (i = 0; i < pubkeys.length; i++) {
      pubkeyIds[pubkeys[i]] = id;
      batch.push(rpcBody(id, "getAccountInfo", [pubkeys[i], { encoding: "base64", commitment: "confirmed" }]));
      id++;
    }
    if (sigs.length) {
      sigId = id;
      batch.push(rpcBody(id, "getSignatureStatuses", [sigs, { searchTransactionHistory: true }]));
      id++;
    }

    return fetchFn(batch).then(function (raw) {
      var rows = asArray(raw);
      var byId = Object.create(null);
      for (i = 0; i < rows.length; i++) {
        if (rows[i] && rows[i].id != null) byId[rows[i].id] = rows[i];
      }
      var slotRow = byId[1];
      var slot = slotRow && slotRow.result != null ? slotRow.result : null;
      var rpcFailed = !slotRow || slotRow.error;

      var results = [];
      var info, acc, typ, reason, label;

      function findById(rid) { return byId[rid]; }

      for (i = 0; i < capped.length; i++) {
        it = capped[i];
        if (it.kind === "url") {
          results.push({
            item: it,
            label: LABELS.CANT,
            reason: "Links are shown as text only. This tool does not open or check them."
          });
          continue;
        }
        if (it.kind === "evm") {
          results.push({
            item: it,
            label: LABELS.CANT,
            reason: "The checker reads Solana data only. Non-Solana addresses are marked Can't verify."
          });
          continue;
        }
        if (it.kind === "handle") {
          results.push({
            item: it,
            label: LABELS.CANT,
            reason: "A handle is a spelling we found in this post only; we cannot tell who owns a handle."
          });
          continue;
        }
        if (it.kind === "claim") {
          if (it.claim === "holders") {
            reason = "Holder counts are marked Can't verify. This tool does not read holder counts.";
          } else if (it.claim === "pool") {
            reason = "Pool reserves are not checked in this version, so they are marked Can't verify.";
          } else {
            reason = "Amounts named in a post are not checked in this version, so they are marked Can't verify.";
          }
          results.push({ item: it, label: LABELS.CANT, reason: reason });
          continue;
        }
        if (it.kind === "pubkey") {
          if (rpcFailed && !findById(pubkeyIds[it.value])) {
            results.push({
              item: it,
              label: LABELS.CANT,
              reason: "The on-chain lookup did not complete for this address.",
              slot: slot
            });
            continue;
          }
          info = findById(pubkeyIds[it.value]);
          if (!info || info.error) {
            results.push({
              item: it,
              label: LABELS.CANT,
              reason: "The on-chain lookup did not complete for this address.",
              slot: slot
            });
            continue;
          }
          acc = info.result && info.result.value;
          if (!acc) {
            results.push({
              item: it,
              label: LABELS.LOOK,
              reason: "No account exists at this address on Solana right now. A valid unused address also has no account.",
              slot: slot,
              accountType: "none"
            });
            continue;
          }
          var mint = parseMint(acc);
          if (mint) {
            results.push({
              item: it,
              label: LABELS.MATCH,
              reason: "This address is a token mint. Supply: " + (addrUi() ? addrUi().formatLarge(mint.supply) : mint.supply) + " tokens. Decimals: " + mint.decimals + ".",
              slot: slot,
              accountType: "mint",
              owner: acc.owner,
              supply: mint.supply,
              decimals: mint.decimals
            });
            continue;
          }
          typ = acc.executable ? "program account" : ownerLabel(acc.owner);
          results.push({
            item: it,
            label: LABELS.MATCH,
            reason: "This address exists on Solana. Account type: " + typ + (/Owner: /.test(typ) ? "" : "."),
            slot: slot,
            accountType: typ,
            owner: acc.owner
          });
          continue;
        }
        if (it.kind === "signature") {
          var sigRow = sigId != null ? findById(sigId) : null;
          if (!sigRow || sigRow.error || !sigRow.result) {
            results.push({
              item: it,
              label: LABELS.CANT,
              reason: "The on-chain lookup did not complete for this transaction signature.",
              slot: slot
            });
            continue;
          }
          var list = (sigRow.result.value || []);
          var sigIndex = sigs.indexOf(it.value);
          var st = sigIndex >= 0 ? list[sigIndex] : null;
          if (!st) {
            results.push({
              item: it,
              label: LABELS.CANT,
              reason: "Solana did not return a transaction for this signature. It may be missing, or the node we asked may not keep that history.",
              slot: slot
            });
            continue;
          }
          if (st.err) {
            results.push({
              item: it,
              label: LABELS.LOOK,
              reason: "This transaction signature exists on Solana, but the transaction did not succeed.",
              slot: st.slot || slot,
              confirmationStatus: st.confirmationStatus || "",
              failed: true
            });
          } else {
            results.push({
              item: it,
              label: LABELS.MATCH,
              reason: "This transaction signature exists on Solana and the transaction succeeded.",
              slot: st.slot || slot,
              confirmationStatus: st.confirmationStatus || ""
            });
          }
        }
      }

      if (items.length > MAX_ITEMS) {
        results.push({
          item: { kind: "note", value: "Further items in this post" },
          label: LABELS.CANT,
          reason: "The checker looks up at most " + MAX_ITEMS + " items. The remaining items were not checked."
        });
      }

      return { slot: slot, results: results, method: METHOD_LINE };
    }, function () {
      var fallback = [];
      for (i = 0; i < capped.length; i++) {
        fallback.push({
          item: capped[i],
          label: LABELS.CANT,
          reason: "The on-chain lookup did not complete. Pasted text stayed in your browser."
        });
      }
      return { slot: null, results: fallback, method: METHOD_LINE, failed: true };
    });
  }

  function kindTitle(kind) {
    if (kind === "pubkey") return "Solana address";
    if (kind === "signature") return "Transaction signature";
    if (kind === "evm") return "Non-Solana address";
    if (kind === "url") return "Link";
    if (kind === "handle") return "Handle";
    if (kind === "claim") return "Claim";
    return "Item";
  }

  function textNode(el, text) {
    el.textContent = text;
    return el;
  }

  function render(report, mount) {
    mount.textContent = "";
    if (!report || !report.results || !report.results.length) {
      var empty = document.createElement("p");
      empty.className = "notice";
      empty.textContent = "No Solana addresses, token mints or transaction signatures were found in that text.";
      mount.appendChild(empty);
      return;
    }
    var intro = document.createElement("p");
    intro.className = "muted small";
    intro.textContent = report.failed ? "We couldn't reach Solana just now. Try again in a minute." : "Checked just now.";
    mount.appendChild(intro);

    var list = document.createElement("ul");
    list.className = "fact-card";
    var i, r, li, body, badge, title, value, reason, slotLine;
    for (i = 0; i < report.results.length; i++) {
      r = report.results[i];
      li = document.createElement("li");
      body = document.createElement("div");
      badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = r.label;
      title = document.createElement("strong");
      title.textContent = kindTitle(r.item.kind);
      value = document.createElement("p");
      value.className = "addr";
      var ui = addrUi();
      if (ui && r.item.kind !== "url") ui.addrNodes(document, r.item.value).forEach(function (n) { value.appendChild(n); });
      else value.textContent = r.item.value;
      reason = document.createElement("span");
      if (ui) ui.fill(document, reason, r.reason); else reason.textContent = r.reason;
      body.appendChild(badge);
      body.appendChild(document.createTextNode(" "));
      body.appendChild(title);
      body.appendChild(value);
      body.appendChild(reason);
      if (r.confirmationStatus && r.item.kind !== "url") {   // audit-10 r2 P2-4: no slot numbers, plain status only
        slotLine = document.createElement("p");
        slotLine.className = "muted small";
        slotLine.textContent = "Transaction status: " + r.confirmationStatus;
        body.appendChild(slotLine);
      }
      li.appendChild(body);
      list.appendChild(li);
    }
    mount.appendChild(list);
  }


  // After a result is drawn from a visitor action, bring it into view (smoothly unless they asked for less motion).
  function reveal(el) {
    try {
      var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    } catch (e) { /* older browsers: the result stays where it is */ }
  }

  function bindPage() {
    var form = document.getElementById("pc-form");
    var area = document.getElementById("pc-text");
    var submit = document.getElementById("pc-submit");
    var error = document.getElementById("pc-error");
    var results = document.getElementById("pc-results");
    if (!form || !area || !results) return;

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var text = area.value || "";
      error.hidden = true;
      error.textContent = "";
      if (!text.trim()) {
        error.hidden = false;
        error.textContent = "Paste the text of a post to check it.";
        results.textContent = "";
        return;
      }
      var items = extract(text);
      submit.disabled = true;
      submit.textContent = "Reading on-chain data\u2026";
      results.textContent = "";
      lookupAll(items).then(function (report) {
        render(report, results);
        reveal(results);
      }).then(function () {
        submit.disabled = false;
        submit.textContent = "Check post";
      }, function () {
        submit.disabled = false;
        submit.textContent = "Check post";
        error.hidden = false;
        error.textContent = "The on-chain lookup did not complete. Pasted text stayed in your browser.";
      });
    });
  }

  var api = {
    RPC_URL: RPC_URL,
    METHOD_LINE: METHOD_LINE,
    PRIVACY_LINE: PRIVACY_LINE,
    LABELS: LABELS,
    MAX_ITEMS: MAX_ITEMS,
    decodeBase58: decodeBase58,
    classifyBase58: classifyBase58,
    parseMint: parseMint,
    formatUiAmount: formatUiAmount,
    extract: extract,
    lookupAll: lookupAll,
    render: render,
    bindPage: bindPage
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.SolWhalePostChecker = api;

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bindPage);
    } else {
      bindPage();
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
