/* SolWhale Labs — Industry-Sector Threat & Exposure Renderer (W2) */
(function () {
  "use strict";

  var SECTORS = [
    { id: "finance", name: "Finance", desc: "Banking, payments, brokerage, insurance, and digital-asset platforms." },
    { id: "healthcare", name: "Healthcare", desc: "Hospitals, health insurers, clinical networks, and patient portals." },
    { id: "telecoms", name: "Telecoms", desc: "Carriers, mobile networks, ISP infrastructure, and communications providers." },
    { id: "government", name: "Government", desc: "National ministries, local municipalities, tax authorities, and emergency services." },
    { id: "tech", name: "Tech/SaaS", desc: "Cloud software, AI platforms, open-source tooling, and IT service providers." },
    { id: "retail", name: "Retail", desc: "Consumer brands, commerce platforms, hospitality, food delivery, and media." },
    { id: "energy_transport", name: "Energy/Transport", desc: "Aviation, rail, postal logistics, automotive, mobility, and industrial supply chains." }
  ];

  function classifySector(raw) {
    var s = String(raw || "").toLowerCase();
    if (/bank|financ|payment|crypto|insur|brokerage|lottery|betting/.test(s) && !/health/.test(s)) return "finance";
    if (/health|medical|hospital|pharma|clinic/.test(s)) return "healthcare";
    if (/telecom|carrier|isp|wireless|mobile network/.test(s)) return "telecoms";
    if (/government|municipal|police|tax|education|university|higher ed|association|federation/.test(s)) return "government";
    if (/transport|rail|airline|travel|tourism|postal|automotive|fuel|mobility|energy|industrial|manufacturing|logistics/.test(s)) return "energy_transport";
    if (/retail|luxury|furnish|appliance|food delivery|consumer electronics|publishing|sports timing/.test(s)) return "retail";
    return "tech";
  }

  function gradeToNum(g) {
    var u = String(g || "").toUpperCase();
    if (u === "A" || u === "A+") return 4.0;
    if (u === "B") return 3.0;
    if (u === "C") return 2.0;
    if (u === "D") return 1.0;
    if (u === "F") return 0.0;
    return null;
  }

  function numToGrade(n) {
    if (n === null) return "N/A";
    if (n >= 3.5) return "A";
    if (n >= 2.5) return "B";
    if (n >= 1.5) return "C";
    if (n >= 0.75) return "D";
    return "F";
  }

  function gradeClass(g) {
    var u = String(g || "").toLowerCase().charAt(0);
    if ("abcdf".indexOf(u) !== -1) return "sec-grade sec-grade-" + u;
    return "sec-grade";
  }

  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  var allItems = [];
  var activeSector = "all";

  function render() {
    var cardsEl = document.getElementById("sec-cards");
    var pillsEl = document.getElementById("sec-pills");
    var listEl = document.getElementById("sec-dossiers");
    var sumEl = document.getElementById("sec-filter-summary");
    if (!cardsEl || !pillsEl || !listEl) return;

    cardsEl.textContent = "";
    pillsEl.textContent = "";
    listEl.textContent = "";

    var allPill = mk("button", "sec-pill" + (activeSector === "all" ? " is-active" : ""), "All Sectors (" + allItems.length + ")");
    allPill.type = "button";
    allPill.addEventListener("click", function () { activeSector = "all"; render(); });
    pillsEl.appendChild(allPill);

    SECTORS.forEach(function (sec) {
      var subset = allItems.filter(function (b) { return b._bucket === sec.id; });
      var nums = subset.map(function (b) { return gradeToNum(b.grade); }).filter(function (v) { return v !== null; });
      var avg = nums.length ? (nums.reduce(function (a, b) { return a + b; }, 0) / nums.length) : null;
      var avgGrade = numToGrade(avg);
      var dfCount = subset.filter(function (b) { return b.grade === "D" || b.grade === "F"; }).length;

      var card = mk("button", "sec-card" + (activeSector === sec.id ? " is-active" : ""));
      card.type = "button";
      card.addEventListener("click", function () {
        activeSector = activeSector === sec.id ? "all" : sec.id;
        render();
      });

      var top = mk("div", "sec-card-top");
      top.appendChild(mk("span", "sec-card-name", sec.name));
      top.appendChild(mk("span", gradeClass(avgGrade), "Avg " + avgGrade));
      card.appendChild(top);

      var metrics = mk("div", "sec-card-metrics");
      var m1 = mk("span");
      m1.appendChild(mk("strong", "", String(subset.length)));
      m1.appendChild(document.createTextNode(" dossiers"));
      var m2 = mk("span");
      m2.appendChild(mk("strong", "", String(dfCount)));
      m2.appendChild(document.createTextNode(" Grade D/F"));
      metrics.appendChild(m1);
      metrics.appendChild(m2);
      card.appendChild(metrics);
      card.appendChild(mk("p", "sec-card-desc", sec.desc));
      cardsEl.appendChild(card);

      var pill = mk("button", "sec-pill" + (activeSector === sec.id ? " is-active" : ""), sec.name + " (" + subset.length + ")");
      pill.type = "button";
      pill.addEventListener("click", function () { activeSector = sec.id; render(); });
      pillsEl.appendChild(pill);
    });

    var filtered = activeSector === "all"
      ? allItems
      : allItems.filter(function (b) { return b._bucket === activeSector; });

    if (sumEl) {
      var label = activeSector === "all"
        ? "All 7 sectors"
        : (SECTORS.find(function (s) { return s.id === activeSector; }) || { name: activeSector }).name;
      sumEl.textContent = "Showing " + filtered.length + " tracked investigation dossiers in " + label + ".";
    }

    filtered.slice(0, 36).forEach(function (item) {
      var a = mk("a", "sec-dossier");
      a.href = item.url || "/reports/";

      var h = mk("div", "sec-dossier-head");
      h.appendChild(mk("span", "sec-dossier-org", item.org || item.domain || "Organization"));
      h.appendChild(mk("span", gradeClass(item.grade), "Grade " + (item.grade || "N/A")));
      a.appendChild(h);

      var metaTxt = [item.sector || "Tracked Sector", item.country || "", item.domain || ""].filter(Boolean).join(" · ");
      a.appendChild(mk("div", "sec-dossier-meta", metaTxt));
      a.appendChild(mk("p", "sec-dossier-sum", item.summary || "External posture snapshot recorded in dossier."));
      listEl.appendChild(a);
    });
  }

  fetch("/reports/beacons.json", { headers: { Accept: "application/json" } })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (rows) {
      var list = Array.isArray(rows) ? rows : [];
      allItems = list.map(function (b) {
        return Object.assign({}, b, { _bucket: classifySector(b.sector) });
      }).sort(function (a, b) {
        return String(b.updated || "").localeCompare(String(a.updated || ""));
      });
      var upd = document.getElementById("sec-updated");
      if (upd) upd.textContent = "Live telemetry loaded: " + allItems.length + " investigation dossiers across 7 industry sectors.";
      render();
    })
    .catch(function () {
      var upd = document.getElementById("sec-updated");
      if (upd) upd.textContent = "Unable to load live dossier telemetry right now. Please refresh.";
    });
})();
