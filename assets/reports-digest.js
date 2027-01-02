/* SolWhale Weekly Executive Threat Digest — Live Renderer from /reports/beacons.json */
(function () {
  "use strict";

  function el(id) { return document.getElementById(id); }
  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function safeHref(url) {
    if (typeof url !== "string") return "/reports/";
    var u = url.trim();
    if (u.startsWith("/reports/") && !u.includes("..")) return u;
    return "/reports/";
  }

  function renderDigest(items) {
    var total = items.length;
    var sorted = items.slice().sort(function (a, b) {
      return Date.parse(b.updated || 0) - Date.parse(a.updated || 0);
    });

    var newestTs = sorted[0] ? Date.parse(sorted[0].updated || 0) : Date.now();
    var weekCutoff = newestTs - (7 * 86400 * 1000);
    var thisWeek = sorted.filter(function (i) { return Date.parse(i.updated || 0) >= weekCutoff; });

    var grades = { A: 0, B: 0, C: 0, D: 0, F: 0 };
    var sectors = {};
    var noCaa = 0;
    var weakDmarc = 0;
    var noDnssec = 0;

    items.forEach(function (i) {
      var g = String(i.grade || "").toUpperCase();
      if (grades[g] !== undefined) grades[g] += 1;
      var sec = String(i.sector || "Other").trim();
      sectors[sec] = (sectors[sec] || 0) + 1;
      var sum = String(i.summary || "").toLowerCase();
      if (sum.includes("no caa")) noCaa += 1;
      if (sum.includes("dmarc p=none") || sum.includes("no dmarc")) weakDmarc += 1;
      if (sum.includes("no dnssec")) noDnssec += 1;
    });

    var dfCount = grades.D + grades.F;
    var topSector = Object.keys(sectors).sort(function (a, b) { return sectors[b] - sectors[a]; })[0] || "Cross-Sector";

    if (el("dg-kpi-total")) el("dg-kpi-total").textContent = String(total);
    if (el("dg-kpi-week")) el("dg-kpi-week").textContent = String(thisWeek.length);
    if (el("dg-kpi-df")) el("dg-kpi-df").textContent = String(dfCount) + " (" + Math.round((dfCount / Math.max(1, total)) * 100) + "%)";
    if (el("dg-kpi-sector")) el("dg-kpi-sector").textContent = topSector;
    if (el("dg-updated")) {
      var dt = new Date(newestTs);
      el("dg-updated").textContent = "Live feed synced from " + total + " active dossiers · Latest update " + (isNaN(dt.getTime()) ? "current" : dt.toISOString().slice(0, 10));
    }

    // Grade distribution bars
    var gradeBox = el("dg-grades");
    if (gradeBox) {
      gradeBox.textContent = "";
      ["A", "B", "C", "D", "F"].forEach(function (g) {
        var count = grades[g];
        var pct = Math.round((count / Math.max(1, total)) * 100);
        var row = mk("div", "dg-grade-row");
        row.appendChild(mk("span", "", "Grade " + g));
        var track = mk("div", "dg-bar-track");
        var fill = mk("div", "dg-bar-fill dg-bar-" + g.toLowerCase());
        fill.style.width = pct + "%";
        track.appendChild(fill);
        row.appendChild(track);
        row.appendChild(mk("span", "", String(count)));
        gradeBox.appendChild(row);
      });
    }

    // Dynamic defender priorities
    var prioBox = el("dg-priorities");
    if (prioBox) {
      prioBox.textContent = "";
      var priorities = [
        {
          title: "1. Enforce DMARC p=reject + BIMI / MTA-STS / TLS-RPT",
          detail: weakDmarc + " tracked dossiers show missing or monitoring-only DMARC policies. Move domains to p=reject, publish MTA-STS and TLS-RPT, and lock parked domains with RFC 7505 Null-MX.",
        },
        {
          title: "2. Remediate Grade D & F External Exposure (" + dfCount + " dossiers)",
          detail: dfCount + " of " + total + " tracked organizations sit in Grade D or F. Prioritize HSTS, strict CSP, CAA records (" + noCaa + " missing CAA), and passive dangling-DNS cleanup.",
        },
        {
          title: "3. Automate CI Dependency & KEV Prioritization",
          detail: "Run /v1/sbom/check and /v1/prioritize in pull requests so CISA KEV and high-EPSS dependencies block merges before deployment.",
        },
      ];
      priorities.forEach(function (p) {
        var li = mk("li", "dg-prio-item");
        li.appendChild(mk("strong", "", p.title));
        li.appendChild(mk("span", "", p.detail));
        prioBox.appendChild(li);
      });
    }

    // Top 12 recent incidents
    var incBox = el("dg-incidents");
    if (incBox) {
      incBox.textContent = "";
      sorted.slice(0, 12).forEach(function (item) {
        var a = mk("a", "dg-inc-card");
        a.href = safeHref(item.url);

        var top = mk("div", "dg-inc-top");
        top.appendChild(mk("span", "dg-inc-org", item.org || item.domain || item.id));
        var g = String(item.grade || "N/A").toUpperCase();
        top.appendChild(mk("span", "dg-grade-pill dg-grade-" + g.toLowerCase(), "Grade " + g));
        a.appendChild(top);

        var metaParts = [item.sector || "", item.country || "", (item.updated || "").slice(0, 10)].filter(Boolean);
        a.appendChild(mk("div", "dg-inc-meta", metaParts.join(" · ")));
        a.appendChild(mk("p", "dg-inc-sum", String(item.summary || "").slice(0, 210)));
        incBox.appendChild(a);
      });
    }
  }

  fetch("/reports/beacons.json", { headers: { Accept: "application/json" } })
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (data) {
      if (!Array.isArray(data)) throw new Error("Invalid digest feed");
      renderDigest(data);
    })
    .catch(function () {
      if (el("dg-updated")) el("dg-updated").textContent = "Unable to load live dossier feed right now. Open /reports/ for the full archive.";
    });
})();
