/* SolWhale System Status — Live Telemetry Renderer */
(function () {
  "use strict";
  var STATUS_URL = "https://api.solwhalelabs.com/v1/status";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function statusClass(s) {
    if (s === "operational") return "is-operational";
    if (s === "degraded") return "is-degraded";
    if (s === "outage") return "is-outage";
    return "";
  }

  function overallHeading(s) {
    if (s === "operational") return "All SolWhale Systems Operational";
    if (s === "degraded") return "Partial Service Degradation Detected";
    if (s === "outage") return "Service Disruption Detected";
    return "Checking System Telemetry...";
  }

  function render(data) {
    var banner = document.getElementById("st-banner");
    var dot = document.getElementById("st-overall-dot");
    var title = document.getElementById("st-overall-title");
    var sub = document.getElementById("st-overall-sub");
    var list = document.getElementById("st-list");
    var incWrap = document.getElementById("st-incidents-body");

    var cls = statusClass(data.overall_status);
    banner.className = "st-banner " + cls;
    dot.className = "st-dot " + cls;
    title.textContent = overallHeading(data.overall_status);
    var checkedLabel = data.checked_at ? new Date(data.checked_at).toUTCString() : "just now";
    sub.textContent = data.components_count + " monitored services · Last measured probe: " + checkedLabel;

    list.textContent = "";
    (data.components || []).forEach(function (c) {
      var card = el("article", "st-card");
      var top = el("div", "st-card-top");
      var left = el("div", "st-card-title");
      left.appendChild(el("span", "st-dot " + statusClass(c.status)));
      left.appendChild(el("h2", "", c.name));
      top.appendChild(left);
      top.appendChild(el("span", "st-pill " + statusClass(c.status), c.status || "unknown"));
      card.appendChild(top);
      card.appendChild(el("p", "st-card-desc", c.description || ""));

      var metrics = el("div", "st-metrics");
      metrics.appendChild(el("span", "", "Latency: " + (c.latency_ms != null ? c.latency_ms + " ms" : "—")));
      metrics.appendChild(el("span", "", "Recorded uptime: " + (c.uptime_pct != null ? c.uptime_pct + "%" : "—")));
      metrics.appendChild(el("span", "", "Checks: " + (c.checks_count != null ? c.checks_count : 0)));
      card.appendChild(metrics);

      var bars = el("div", "st-bars");
      bars.setAttribute("aria-label", c.name + " recent probe history");
      var hist = Array.isArray(c.history) ? c.history : [];
      hist.forEach(function (h) {
        var b = el("span", "st-bar " + statusClass(h.status));
        b.title = h.checked_at + " · " + h.status + " · " + h.latency_ms + " ms (HTTP " + h.http_code + ")";
        bars.appendChild(b);
      });
      card.appendChild(bars);
      list.appendChild(card);
    });

    incWrap.textContent = "";
    var incs = Array.isArray(data.incidents) ? data.incidents : [];
    if (!incs.length) {
      incWrap.appendChild(el("p", "st-inc-empty", "No degraded or outage events recorded in the current telemetry window."));
    } else {
      incs.forEach(function (inc) {
        var row = el("div", "st-inc-item");
        row.appendChild(el("strong", "", inc.component + " — " + inc.status + " (HTTP " + inc.http_code + ", " + inc.latency_ms + " ms)"));
        row.appendChild(el("span", "", inc.detected_at));
        incWrap.appendChild(row);
      });
    }
  }

  function loadStatus() {
    var btn = document.getElementById("st-refresh");
    if (btn) btn.disabled = true;
    fetch(STATUS_URL, { headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) { if (data && data.ok) render(data); })
      .catch(function () {
        var sub = document.getElementById("st-overall-sub");
        if (sub) sub.textContent = "Unable to load live status telemetry right now. Retry in a moment.";
      })
      .finally(function () { if (btn) btn.disabled = false; });
  }

  var btn = document.getElementById("st-refresh");
  if (btn) btn.addEventListener("click", loadStatus);
  loadStatus();
})();
