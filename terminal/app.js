/* Read-only Solana account lookup. Talks only to Solana's official RPC. Never signs or sends. */
(function () {
  "use strict";

  var RPC = "https://api.mainnet-beta.solana.com";
  var READ_METHODS = {
    getAccountInfo: true,
    getBalance: true,
    getTokenAccountsByOwner: true,
    getSignaturesForAddress: true
  };
  var TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  var TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
  var SYSTEM_PROGRAM = "11111111111111111111111111111111";
  var B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

  function isPubkey(s) {
    if (typeof s !== "string" || s.length < 32 || s.length > 44) return false;
    var i, n = [];
    for (i = 0; i < s.length; i++) {
      var v = B58.indexOf(s.charAt(i));
      if (v < 0) return false;
      var j, carry = v;
      for (j = 0; j < n.length; j++) {
        carry += n[j] * 58;
        n[j] = carry & 255;
        carry >>= 8;
      }
      while (carry > 0) {
        n.push(carry & 255);
        carry >>= 8;
      }
    }
    var zeros = 0;
    while (zeros < s.length && s.charAt(zeros) === "1") zeros++;
    return zeros + n.length === 32;
  }

  function rpc(method, params) {
    if (!READ_METHODS[method]) return Promise.reject(new Error("method not allowed"));
    return fetch(RPC, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params || [] })
    }).then(function (res) {
      if (res.status === 403) {
        var err = new Error("rpc-refused");
        err.code = 403;
        throw err;
      }
      if (!res.ok) {
        var e = new Error("rpc-http");
        e.code = res.status;
        throw e;
      }
      return res.json();
    }).then(function (body) {
      if (body && body.error) {
        var er = new Error("rpc-error");
        er.rpcMessage = body.error.message;
        throw er;
      }
      return body && body.result;
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function para(parent, text) {
    parent.appendChild(el("p", null, text));
  }

  function shortAddr(a) {
    return a.slice(0, 4) + ".." + a.slice(-4);
  }

  function fmtUi(amount, decimals) {
    if (amount == null || decimals == null) return null;
    var d = Number(decimals);
    var raw = String(amount);
    if (!/^[0-9]+$/.test(raw) || d < 0) return null;
    if (d === 0) return raw;
    var pad = raw.padStart(d + 1, "0");
    var whole = pad.slice(0, pad.length - d);
    var frac = pad.slice(pad.length - d).replace(/0+$/, "");
    return frac ? whole + "." + frac : whole;
  }

  function mintFindings(addr, parsed, owner) {
    var info = (parsed && parsed.info) || {};
    var out = [];
    var prog = owner === TOKEN_2022_PROGRAM ? "Token-2022" : "SPL Token";
    out.push("This address is a mint on the " + prog + " program.");
    var supply = fmtUi(info.supply, info.decimals);
    if (supply != null) {
      out.push("Reported supply is " + supply + " tokens, with " + String(info.decimals) + " decimals.");
    }
    if (info.mintAuthority) {
      out.push("A mint authority is set (" + shortAddr(info.mintAuthority) + "), so new tokens can still be minted.");
    } else {
      out.push("No mint authority is set, so the supply cannot be increased by a mint authority.");
    }
    if (info.freezeAuthority) {
      out.push("A freeze authority is set (" + shortAddr(info.freezeAuthority) + "), so token accounts for this mint can be frozen.");
    } else {
      out.push("No freeze authority is set.");
    }
    var ex = info.extensions;
    if (Array.isArray(ex) && ex.length) {
      var names = ex.map(function (x) { return x.extension || x; }).filter(Boolean);
      if (names.length) out.push("Token-2022 extensions reported: " + names.join(", ") + ".");
    } else if (owner === TOKEN_2022_PROGRAM) {
      out.push("No Token-2022 extensions were reported on this mint.");
    }
    return out;
  }

  var addrInput = document.getElementById("term-addr");
  var go = document.getElementById("term-go");
  var status = document.getElementById("term-status");
  var out = document.getElementById("term-out");
  if (!addrInput || !go || !status || !out) return;

  function setStatus(text) {
    status.textContent = text || "";
  }

  function showRefused() {
    setStatus("");
    out.hidden = false;
    out.replaceChildren();
    out.appendChild(el("h2", null, "Lookup could not run"));
    para(out, "Solana's official RPC refused this request from the web page, so no account data was returned. You can still use Token Check or order a written report.");
    var p = el("p", null, null);
    p.appendChild(Object.assign(el("a", null, "Open Token Check"), { href: "/sol-token-check/" }));
    p.appendChild(document.createTextNode(" or "));
    p.appendChild(Object.assign(el("a", null, "get a report"), { href: "/solwhale-watch-pay/" }));
    p.appendChild(document.createTextNode("."));
    out.appendChild(p);
  }

  function showLines(title, lines, footnote) {
    setStatus("");
    out.hidden = false;
    out.replaceChildren();
    out.appendChild(el("h2", null, title));
    lines.forEach(function (t) { para(out, t); });
    if (footnote) para(out, footnote);
  }

  function lookup() {
    var addr = (addrInput.value || "").trim();
    out.hidden = true;
    out.replaceChildren();
    if (!isPubkey(addr)) {
      setStatus("That does not look like a Solana address. Paste a base58 address of 32 to 44 characters.");
      return;
    }
    setStatus("Reading the account from Solana's official RPC…");
    go.disabled = true;
    var account;
    rpc("getAccountInfo", [addr, { encoding: "jsonParsed", commitment: "finalized" }])
      .then(function (result) {
        account = result && result.value;
        if (!account) {
          showLines("No account found", [
            "The RPC returned no account at " + shortAddr(addr) + ". The address may be unused, or it may be a new account that has not been funded."
          ], "Findings are from Solana's official RPC. This is not a rating of the address.");
          return;
        }
        var parsed = account.data && account.data.parsed;
        if (parsed && parsed.type === "mint" && (account.owner === TOKEN_PROGRAM || account.owner === TOKEN_2022_PROGRAM)) {
          var lines = mintFindings(addr, parsed, account.owner);
          lines.push("Address: " + addr + ".");
          showLines("Token mint", lines, "Findings are from Solana's official RPC. They are facts about the mint account, not a rating of the token.");
          return;
        }
        var tasks = [
          rpc("getBalance", [addr, { commitment: "finalized" }]),
          rpc("getTokenAccountsByOwner", [addr, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed", commitment: "finalized" }]).catch(function () { return null; }),
          rpc("getTokenAccountsByOwner", [addr, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed", commitment: "finalized" }]).catch(function () { return null; }),
          rpc("getSignaturesForAddress", [addr, { limit: 10 }]).catch(function () { return null; })
        ];
        return Promise.all(tasks).then(function (parts) {
          var lines = [];
          if (account.owner === SYSTEM_PROGRAM) {
            lines.push("This address is owned by the System Program, which is the usual owner for a wallet.");
          } else {
            lines.push("This account is owned by program " + shortAddr(account.owner) + ".");
          }
          var lamports = parts[0] && parts[0].value;
          if (typeof lamports === "number") {
            lines.push("Reported SOL balance is " + (lamports / 1e9).toLocaleString(undefined, { maximumFractionDigits: 9 }) + " SOL.");
          } else {
            lines.push("The SOL balance was not checked.");
          }
          var nTok = 0, tokChecked = 0;
          [parts[1], parts[2]].forEach(function (r) {
            if (r && Array.isArray(r.value)) {
              tokChecked += 1;
              nTok += r.value.length;
            }
          });
          if (tokChecked === 2) {
            lines.push("The RPC returned " + nTok + " token account" + (nTok === 1 ? "" : "s") + " for this address.");
          } else {
            lines.push("Token holdings were not checked.");
          }
          var sigs = parts[3];
          if (Array.isArray(sigs)) {
            if (sigs.length === 0) {
              lines.push("The RPC returned no recent signatures for this address.");
            } else {
              lines.push("The RPC returned " + sigs.length + " recent signature" + (sigs.length === 1 ? "" : "s") + " for this address" + (sigs.length === 10 ? " (a short recent window, not a full history)" : "") + ".");
            }
          } else {
            lines.push("Recent signatures were not checked.");
          }
          lines.push("Address: " + addr + ".");
          showLines("Account", lines, "Findings are from Solana's official RPC. They describe this account, not a rating of it.");
        });
      })
      .catch(function (err) {
        if (err && err.code === 403) {
          showRefused();
          return;
        }
        setStatus("");
        out.hidden = false;
        out.replaceChildren();
        out.appendChild(el("h2", null, "Lookup could not run"));
        para(out, "The request to Solana's official RPC did not complete, so no account data is shown. You can try again, or use Token Check or a written report.");
      })
      .then(function () {
        go.disabled = false;
      });
  }

  go.addEventListener("click", lookup);
  addrInput.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") {
      ev.preventDefault();
      lookup();
    }
  });
})();
