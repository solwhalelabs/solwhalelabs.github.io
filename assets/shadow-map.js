/* Attack-Surface Shadow Map (/shadow-map/). Pure DOM + SVG only: no innerHTML, no inline styles. */
(function () {
  "use strict";
  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev/shadow-map?domain=";
  var SVGNS = "http://www.w3.org/2000/svg";
  var form = document.getElementById("sm-form");
  var input = document.getElementById("sm-domain");
  var go = document.getElementById("sm-go");
  var statusEl = document.getElementById("sm-status");
  var results = document.getElementById("sm-results");
  var mapEl = document.getElementById("sm-map");
  var tbody = document.getElementById("sm-tbody");
  var filterEl = document.getElementById("sm-filter");
  var catEl = document.getElementById("sm-cat");
  var emptyEl = document.getElementById("sm-table-empty");
  var copyBtn = document.getElementById("sm-copy");
  if (!form || !input) return;
  var current = null;
  var runId = 0;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svg(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, String(attrs[k]));
    if (text != null) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function setStatus(msg, err) {
    statusEl.textContent = msg || "";
    statusEl.classList.toggle("sm-error", !!err);
  }
  function $(id) { return document.getElementById(id); }

  function normalize(raw) {
    var d = String(raw || "").trim().toLowerCase();
    if (!d) return null;
    d = d.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/[\/?#].*$/, "").replace(/:\d+$/, "").replace(/\.$/, "");
    if (d.indexOf("@") !== -1 || d.indexOf(":") !== -1) return null;
    if (/^www\./.test(d) && d.split(".").length > 2) d = d.slice(4);
    if (!/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(d)) return null;
    if (/^[\d.]+$/.test(d) || /\.(local|localhost|lan)$/.test(d) || d === "localhost") return null;
    return d;
  }

  function short(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "\u2026" : s; }

  /* ---------- Map ---------- */
  function buildGroups(d) {
    var order = ["Admin / Login", "API / Dev / Staging", "Mail / Webmail", "App / Portal", "Other"];
    var groups = [];
    order.forEach(function (c) {
      var hosts = (d.subdomains || []).filter(function (s) { return s.category === c; });
      if (hosts.length) groups.push({ label: c, kind: "cluster", hosts: hosts });
    });
    var dns = d.dns || {}, sum = d.summary || {}, ex = d.exposure || {};
    groups.push({ label: "Mail posture", kind: "posture", hosts: [
      { host: dns.spf ? "SPF set" : "No SPF", flagged: !dns.spf },
      { host: dns.dmarc ? "DMARC p=" + (sum.dmarcPolicy || "?") : "No DMARC", flagged: !dns.dmarc || sum.dmarcPolicy === "none" },
      { host: sum.caaPresent ? "CAA set" : "No CAA", flagged: false },
      { host: (dns.mx && dns.mx.length) ? dns.mx.length + " MX" : "No MX", flagged: false }
    ] });
    var paths = ex.robotsSensitivePaths || [];
    groups.push({ label: "HTTPS & robots", kind: "posture", hosts: [
      { host: ex.httpsOk ? "HTTPS reachable" : "HTTPS not reached", flagged: !ex.httpsOk },
      { host: ex.hsts ? "HSTS on" : "No HSTS", flagged: !ex.hsts },
      { host: paths.length ? paths.length + " robots path" + (paths.length === 1 ? "" : "s") : (ex.robotsFound ? "robots.txt clean" : "No robots.txt"), flagged: paths.length > 0 },
      { host: ex.securityTxtFound ? "security.txt set" : "No security.txt", flagged: false }
    ] });
    return groups;
  }

  function leafNode(parent, x, y, host, r, anchor, labelX, maxChars) {
    parent.appendChild(svg("circle", { cx: x, cy: y, r: r, fill: host.flagged ? "#141414" : "#2a2a2a", stroke: host.flagged ? "#ffffff" : "#5a5a5a", "stroke-width": host.flagged ? 1.6 : 1, "stroke-dasharray": host.flagged ? "3 2" : "none" }));
    var t = svg("text", { x: labelX, y: y + 4, fill: host.flagged ? "#ffffff" : "#bdbdc4", "font-size": 11.5, "text-anchor": anchor, "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace" }, short(host.host, maxChars));
    var title = svg("title", {}, host.host + (host.flagged ? " (flagged)" : ""));
    t.appendChild(title);
    parent.appendChild(t);
  }

  function drawRadial(d, groups) {
    var W = 900, H = 640, cx = W / 2, cy = H / 2;
    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "presentation", focusable: "false" });
    var n = groups.length;
    groups.forEach(function (g, i) {
      var a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      var gx = cx + Math.cos(a) * 175, gy = cy + Math.sin(a) * 150;
      root.appendChild(svg("line", { x1: cx, y1: cy, x2: gx, y2: gy, stroke: "#3a3a3a", "stroke-width": 1.2 }));
      var leaves = g.hosts.slice(0, 5);
      var spread = Math.min(Math.PI / 3.2, 0.2 * leaves.length);
      leaves.forEach(function (h, j) {
        var la = leaves.length === 1 ? a : a - spread / 2 + (j * spread) / (leaves.length - 1);
        var lx = cx + Math.cos(la) * 270, ly = cy + Math.sin(la) * 235;
        root.appendChild(svg("line", { x1: gx, y1: gy, x2: lx, y2: ly, stroke: h.flagged ? "#8e8e96" : "#2e2e2e", "stroke-width": 1 }));
        var right = Math.cos(la) >= -0.05;
        leafNode(root, lx, ly, h, 5, right ? "start" : "end", lx + (right ? 9 : -9), 22);
      });
      if (g.hosts.length > 5) {
        var mx = cx + Math.cos(a) * 300, my = cy + Math.sin(a) * 262;
        root.appendChild(svg("text", { x: mx, y: my, fill: "#8e8e96", "font-size": 11, "text-anchor": "middle" }, "+" + (g.hosts.length - 5) + " more"));
      }
      root.appendChild(svg("circle", { cx: gx, cy: gy, r: 7, fill: g.kind === "posture" ? "#141414" : "#3a3a3a", stroke: g.kind === "posture" ? "#8e8e96" : "#9a9a9a", "stroke-width": 1.4 }));
      var out = Math.cos(a) >= -0.05;
      var lab = svg("text", { x: gx, y: gy - 13, fill: "#ffffff", "font-size": 12.5, "font-weight": 600, "text-anchor": "middle" }, g.label + (g.kind === "cluster" ? " (" + g.hosts.length + ")" : ""));
      root.appendChild(lab);
    });
    root.appendChild(svg("circle", { cx: cx, cy: cy, r: 46, fill: "#ffffff" }));
    root.appendChild(svg("circle", { cx: cx, cy: cy, r: 54, fill: "none", stroke: "#3a3a3a", "stroke-width": 1 }));
    root.appendChild(svg("text", { x: cx, y: cy + 4, fill: "#0f0f0f", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }, short(d.domain, 14)));
    return root;
  }

  function drawTree(d, groups) {
    var W = 380, rowH = 22, y = 20, rows = [];
    var H = 70;
    groups.forEach(function (g) { H += 30 + Math.min(g.hosts.length, 6) * rowH + 8; });
    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "presentation", focusable: "false" });
    root.appendChild(svg("rect", { x: 12, y: 8, width: 180, height: 34, rx: 17, fill: "#ffffff" }));
    root.appendChild(svg("text", { x: 102, y: 30, fill: "#0f0f0f", "font-size": 13, "font-weight": 700, "text-anchor": "middle" }, short(d.domain, 22)));
    y = 42;
    root.appendChild(svg("line", { x1: 30, y1: y, x2: 30, y2: H - 16, stroke: "#333333", "stroke-width": 1.2 }));
    y = 66;
    groups.forEach(function (g) {
      root.appendChild(svg("line", { x1: 30, y1: y, x2: 52, y2: y, stroke: "#333333", "stroke-width": 1.2 }));
      root.appendChild(svg("circle", { cx: 56, cy: y, r: 5, fill: g.kind === "posture" ? "#141414" : "#3a3a3a", stroke: "#9a9a9a", "stroke-width": 1.3 }));
      root.appendChild(svg("text", { x: 68, y: y + 4, fill: "#ffffff", "font-size": 13, "font-weight": 600 }, g.label + (g.kind === "cluster" ? " (" + g.hosts.length + ")" : "")));
      var leaves = g.hosts.slice(0, 5);
      leaves.forEach(function (h) {
        y += rowH;
        root.appendChild(svg("line", { x1: 56, y1: y - rowH, x2: 56, y2: y, stroke: "#2e2e2e", "stroke-width": 1 }));
        root.appendChild(svg("line", { x1: 56, y1: y, x2: 76, y2: y, stroke: "#2e2e2e", "stroke-width": 1 }));
        leafNode(root, 80, y, h, 4, "start", 90, 34);
      });
      if (g.hosts.length > 5) {
        y += rowH;
        root.appendChild(svg("text", { x: 90, y: y + 4, fill: "#8e8e96", "font-size": 11.5 }, "+" + (g.hosts.length - 5) + " more in the table"));
      }
      y += 30;
    });
    return root;
  }

  function drawMap(d) {
    clear(mapEl);
    var groups = buildGroups(d);
    var narrow = mapEl.clientWidth && mapEl.clientWidth < 600;
    mapEl.appendChild(narrow ? drawTree(d, groups) : drawRadial(d, groups));
  }

  /* ---------- Summary + table ---------- */
  function fmtTime(iso) {
    var t = new Date(iso);
    return isNaN(t.getTime()) ? "" : "Mapped " + t.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  }

  function renderSummary(d) {
    var s = d.summary || {}, ex = d.exposure || {}, dns = d.dns || {};
    $("sm-map-domain").textContent = d.domain;
    $("sm-map-time").textContent = fmtTime(d.scannedAt);
    $("sm-s-subs").textContent = String(s.subdomainCount || 0);
    var ctOk = !d.sources || d.sources.certificateTransparency === "ok";
    $("sm-s-subs-note").textContent = ctOk
      ? ((d.subdomains || []).length < (s.subdomainCount || 0) ? "From certificate records; showing " + d.subdomains.length + " below." : "Seen in certificate records for this domain.")
      : ((d.sources && d.sources.certificateTransparencyNote) || "Certificate records were unavailable.");
    $("sm-s-flag").textContent = String(s.flaggedSubdomains || 0);
    $("sm-s-flag-note").textContent = (d.flaggedHosts && d.flaggedHosts.length)
      ? d.flaggedHosts.slice(0, 4).join(", ") + (d.flaggedHosts.length > 4 ? " \u2026" : "")
      : "No staging, dev, admin or dashboard host names seen.";
    var lvl = s.mailPosture || "unknown";
    $("sm-s-mail").textContent = lvl === "strong" ? "Enforced" : lvl === "partial" ? "Partial" : lvl === "weak" ? "Weak" : "Unknown";
    $("sm-s-mail-note").textContent = (d.mail && d.mail.text) || "";
    $("sm-s-tls").textContent = ex.httpsOk ? (ex.hsts ? "HTTPS + HSTS" : "HTTPS, no HSTS") : "HTTPS not reached";
    var paths = ex.robotsSensitivePaths || [];
    $("sm-s-tls-note").textContent = (paths.length ? "robots.txt lists: " + paths.join(", ") + "." : (ex.robotsFound ? "robots.txt lists no sensitive paths." : "No robots.txt found.")) +
      (ex.securityTxtFound ? " security.txt is set." : " No security.txt.") + (ex.httpsOk ? "" : (ex.httpsNote ? " " + ex.httpsNote : ""));

    var dl = $("sm-dns");
    clear(dl);
    [["A", (dns.a || []).join(", ")], ["AAAA", (dns.aaaa || []).join(", ")], ["MX", (dns.mx || []).join(", ")],
     ["SPF", dns.spf || "None found"], ["DMARC", dns.dmarc || "None found"], ["CAA", (dns.caa || []).join(", ")]].forEach(function (row) {
      dl.appendChild(el("dt", "", row[0]));
      dl.appendChild(el("dd", "", row[1] || "None found"));
    });
  }

  function renderTable() {
    if (!current) return;
    var q = (filterEl.value || "").trim().toLowerCase();
    var cat = catEl.value;
    clear(tbody);
    var rows = (current.subdomains || []).filter(function (s) {
      if (q && s.host.toLowerCase().indexOf(q) === -1) return false;
      if (cat === "flagged") return !!s.flagged;
      if (cat && s.category !== cat) return false;
      return true;
    });
    rows.forEach(function (s) {
      var tr = el("tr");
      tr.appendChild(el("td", "sm-host", s.host));
      tr.appendChild(el("td", "", s.category));
      var td = el("td");
      if (s.flagged) td.appendChild(el("span", "sm-flag", "Flagged" + (s.flags && s.flags.length ? ": " + s.flags.join(", ") : "")));
      else td.textContent = "\u2014";
      tr.appendChild(td);
      tbody.appendChild(tr);
    });
    if (!rows.length) {
      emptyEl.hidden = false;
      emptyEl.textContent = (current.subdomains || []).length ? "No hosts match this filter." : "No subdomains were returned for this domain.";
    } else emptyEl.hidden = true;
  }

  function reportText(d) {
    var s = d.summary || {}, ex = d.exposure || {}, dns = d.dns || {};
    var lines = ["SolWhale Labs Attack-Surface Shadow Map", "Domain: " + d.domain, "Mapped: " + (d.scannedAt || ""), "",
      "Discovered subdomains: " + (s.subdomainCount || 0),
      "Flagged staging / admin hosts: " + (s.flaggedSubdomains || 0) + ((d.flaggedHosts || []).length ? " (" + d.flaggedHosts.join(", ") + ")" : ""),
      "SPF: " + (dns.spf || "none found"),
      "DMARC: " + (dns.dmarc || "none found"),
      "CAA: " + ((dns.caa || []).join(", ") || "none found"),
      "Mail posture: " + ((d.mail && d.mail.text) || ""),
      "HTTPS: " + (ex.httpsOk ? "reachable" : "not reached") + (ex.hsts ? ", HSTS on" : ", no HSTS"),
      "robots.txt sensitive paths: " + ((ex.robotsSensitivePaths || []).join(", ") || "none"),
      "", "Subdomains:"];
    (d.subdomains || []).forEach(function (x) { lines.push("- " + x.host + " [" + x.category + "]" + (x.flagged ? " FLAGGED" : "")); });
    lines.push("", "https://solwhalelabs.com/shadow-map/?domain=" + encodeURIComponent(d.domain));
    return lines.join("\n");
  }

  function correctMailPosture(d) {
    var dns = d.dns || {}, s = d.summary || {};
    if (s.mailPosture !== "partial" || !d.mail || d.mail.text !== "SPF uses ~all (soft fail), so spoofed mail may still be delivered.") return d;
    var spf = String(dns.spf || "").trim().toLowerCase();
    var records = String(dns.dmarc || "").trim().split(";");
    var tags = Object.create(null);
    for (var i = 0; i < records.length; i++) {
      var part = records[i].trim();
      if (!part) continue;
      var m = part.match(/^([a-z]+)\s*=\s*(.*)$/i);
      if (!m) return d;
      var key = m[1].toLowerCase();
      if (key in tags) return d;
      tags[key] = m[2].trim().toLowerCase();
    }
    var enforced = function (p) { return p === "reject" || p === "quarantine"; };
    if (!/^v=spf1(?:\s|$)/.test(spf) || !/(?:^|\s)~all$/.test(spf)) return d;
    if (tags.v !== "dmarc1" || !enforced(tags.p)) return d;
    if (tags.pct !== undefined && tags.pct !== "100") return d;
    if (tags.sp !== undefined && !enforced(tags.sp)) return d;
    if (tags.np !== undefined && !enforced(tags.np)) return d;
    if (tags.t !== undefined && tags.t !== "n") return d;
    s.mailPosture = "strong";
    d.mail = { level: "strong", text: "DMARC is enforced (p=" + tags.p + "). Receiving mail servers are told to " + (tags.p === "reject" ? "reject" : "quarantine") + " messages that fail DMARC, while SPF uses ~all (soft fail)." };
    return d;
  }

  function show(d) {
    current = d = correctMailPosture(d);
    results.hidden = false;
    renderSummary(d);
    drawMap(d);
    renderTable();
  }

  function run(domain) {
    var id = ++runId;
    go.disabled = true;
    setStatus("Mapping " + domain + "\u2026");
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
    fetch(API + encodeURIComponent(domain), { headers: { Accept: "application/json" }, credentials: "omit", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (res) {
        if (id !== runId) return;
        if (res.status !== 200 || !res.j || !res.j.ok) {
          setStatus((res.j && res.j.error) || "The map could not be built right now. Try again shortly.", true);
          return;
        }
        var dns = res.j.dns || {};
        var noAddr = !(dns.a && dns.a.length) && !(dns.aaaa && dns.aaaa.length);
        if (noAddr) {
          var probeCtrl = typeof AbortController === "function" ? new AbortController() : null;
          var probeTimer = setTimeout(function () { if (probeCtrl) probeCtrl.abort(); }, 8000);
          return fetch("https://solwhale-site-scanner.solwhalelabs.workers.dev/scan?url=" + encodeURIComponent(res.j.domain || domain), { headers: { Accept: "application/json" }, credentials: "omit", signal: probeCtrl ? probeCtrl.signal : undefined })
            .then(function (pr) { clearTimeout(probeTimer); return pr; }, function (err) { clearTimeout(probeTimer); throw err; })
            .then(function (pr) { return pr.json().then(function (pj) { return { ok: pr.ok, j: pj }; }); })
            .then(function (probe) {
              if (id !== runId) return;
              if (!probe.ok && probe.j && /did not resolve/i.test(String(probe.j.error || ""))) {
                results.hidden = true;
                setStatus("That domain did not resolve. Check the spelling and try again.", true);
                return;
              }
              setStatus("");
              show(res.j);
            })
            .catch(function () {
              if (id !== runId) return;
              setStatus("");
              show(res.j);
            });
        }
        setStatus("");
        show(res.j);
        try { history.replaceState(null, "", "/shadow-map/?domain=" + encodeURIComponent(res.j.domain)); } catch (e) {}
      })
      .catch(function (err) { if (id === runId) setStatus(err && err.name === "AbortError" ? "The map took too long and was stopped. Try again." : "The map could not be built right now. Check your connection and try again.", true); })
      .then(function () { clearTimeout(timer); if (id === runId) go.disabled = false; });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var d = normalize(input.value);
    if (!d) { setStatus("Enter a company domain such as acme.com (not an IP address).", true); input.focus(); return; }
    input.value = d;
    run(d);
  });
  filterEl.addEventListener("input", renderTable);
  catEl.addEventListener("change", renderTable);
  copyBtn.addEventListener("click", function () {
    if (!current) return;
    var text = reportText(current);
    var done = function () { copyBtn.textContent = "Copied"; setTimeout(function () { copyBtn.textContent = "Copy report"; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { setStatus("Copy is not available in this browser.", true); });
    else setStatus("Copy is not available in this browser.", true);
  });
  var rt;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { if (current) drawMap(current); }, 150); });

  var q = new URLSearchParams(window.location.search).get("domain");
  if (q) {
    var dq = normalize(q);
    if (dq) { input.value = dq; run(dq); }
    else setStatus("Enter a company domain such as acme.com (not an IP address).", true);
  }
})();
