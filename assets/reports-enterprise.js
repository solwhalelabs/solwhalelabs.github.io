/* SolWhale Labs interactive SVG charts for live incident dossiers (strict CSP compatible) */
(function(){
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, text){
    const n = document.createElementNS(NS, tag);
    if(attrs){ for(const k of Object.keys(attrs)) n.setAttribute(k, String(attrs[k])); }
    if(text !== undefined) n.textContent = String(text);
    return n;
  }

  function renderPillarBar(box, pillars, readout){
    box.textContent = "";
    const svg = el("svg", { viewBox: "0 0 360 190", role: "img", "aria-label": "Pillar score bar chart" });
    pillars.forEach((p, i) => {
      const y = 14 + i * 44;
      const pct = Math.max(0, Math.min(100, Math.round((p.score / 25) * 100)));
      const w = Math.round((pct / 100) * 210);
      const g = el("g", { tabindex: "0" });
      g.appendChild(el("text", { x: 0, y: y + 11, fill: "#e2e8f0", "font-size": "11.5", "font-weight": "600" }, p.short));
      g.appendChild(el("rect", { x: 108, y: y, width: 210, height: 14, rx: 7, fill: "rgba(255,255,255,0.08)" }));
      const fill = p.score >= 19 ? "#34d399" : p.score >= 13 ? "#60a5fa" : "#fbbf24";
      g.appendChild(el("rect", { x: 108, y: y, width: w, height: 14, rx: 7, fill: fill }));
      g.appendChild(el("text", { x: 326, y: y + 11, fill: "#fff", "font-size": "11.5", "font-weight": "700" }, p.score + "/25"));
      const show = () => { readout.textContent = p.name + ": " + p.score + " / 25 (" + pct + "%)"; };
      g.addEventListener("mouseenter", show);
      g.addEventListener("focus", show);
      g.addEventListener("click", show);
      svg.appendChild(g);
    });
    box.appendChild(svg);
  }

  function renderPillarRadar(box, pillars, readout){
    box.textContent = "";
    const cx = 180, cy = 98, r = 68;
    const svg = el("svg", { viewBox: "0 0 360 196", role: "img", "aria-label": "Pillar score radar chart" });
    const angles = [-Math.PI/2, 0, Math.PI/2, Math.PI];
    [0.25, 0.5, 0.75, 1].forEach(s => {
      const pts = angles.map(a => (cx + Math.cos(a)*r*s).toFixed(1) + "," + (cy + Math.sin(a)*r*s).toFixed(1)).join(" ");
      svg.appendChild(el("polygon", { points: pts, fill: "none", stroke: "rgba(255,255,255,0.12)", "stroke-width": "1" }));
    });
    angles.forEach(a => {
      svg.appendChild(el("line", { x1: cx, y1: cy, x2: (cx + Math.cos(a)*r).toFixed(1), y2: (cy + Math.sin(a)*r).toFixed(1), stroke: "rgba(255,255,255,0.14)", "stroke-width": "1" }));
    });
    const dataPts = pillars.map((p, i) => {
      const frac = Math.max(0.08, p.score / 25);
      return [cx + Math.cos(angles[i])*r*frac, cy + Math.sin(angles[i])*r*frac];
    });
    svg.appendChild(el("polygon", {
      points: dataPts.map(pt => pt[0].toFixed(1) + "," + pt[1].toFixed(1)).join(" "),
      fill: "rgba(96,165,250,0.28)", stroke: "#60a5fa", "stroke-width": "2"
    }));
    const labelPos = [
      { x: cx, y: 18, anchor: "middle" },
      { x: cx + r + 10, y: cy + 4, anchor: "start" },
      { x: cx, y: cy + r + 18, anchor: "middle" },
      { x: cx - r - 10, y: cy + 4, anchor: "end" }
    ];
    pillars.forEach((p, i) => {
      const dot = el("circle", { cx: dataPts[i][0].toFixed(1), cy: dataPts[i][1].toFixed(1), r: 5, fill: "#93c5fd", stroke: "#0a0b0f", "stroke-width": "1.5", tabindex: "0" });
      const show = () => { readout.textContent = p.name + ": " + p.score + " / 25"; };
      dot.addEventListener("mouseenter", show);
      dot.addEventListener("focus", show);
      dot.addEventListener("click", show);
      svg.appendChild(dot);
      svg.appendChild(el("text", { x: labelPos[i].x, y: labelPos[i].y, "text-anchor": labelPos[i].anchor, fill: "#cbd5e1", "font-size": "11", "font-weight": "600" }, p.short + " (" + p.score + ")"));
    });
    box.appendChild(svg);
  }

  function renderSeverity(box, sev, readout){
    box.textContent = "";
    const items = [
      { key: "Critical", count: sev.critical || 0, color: "#ef4444" },
      { key: "High", count: sev.high || 0, color: "#f97316" },
      { key: "Medium", count: sev.medium || 0, color: "#eab308" },
      { key: "Low", count: sev.low || 0, color: "#3b82f6" }
    ];
    const total = items.reduce((a, b) => a + b.count, 0) || 1;
    const svg = el("svg", { viewBox: "0 0 340 190", role: "img", "aria-label": "Severity distribution chart" });
    const cx = 86, cy = 95, rad = 58, circ = 2 * Math.PI * rad;
    let offset = 0;
    items.forEach((it, idx) => {
      if(it.count > 0){
        const len = (it.count / total) * circ;
        const c = el("circle", {
          cx, cy, r: rad, fill: "none", stroke: it.color, "stroke-width": "18",
          "stroke-dasharray": len.toFixed(2) + " " + (circ - len).toFixed(2),
          "stroke-dashoffset": (-offset).toFixed(2),
          transform: "rotate(-90 " + cx + " " + cy + ")",
          tabindex: "0"
        });
        const show = () => { readout.textContent = it.key + " severity: " + it.count + " of " + total + " tracked weaknesses"; };
        c.addEventListener("mouseenter", show);
        c.addEventListener("focus", show);
        c.addEventListener("click", show);
        svg.appendChild(c);
        offset += len;
      }
      const ly = 44 + idx * 32;
      const lg = el("g", { tabindex: "0" });
      lg.appendChild(el("rect", { x: 176, y: ly - 10, width: 12, height: 12, rx: 3, fill: it.color }));
      lg.appendChild(el("text", { x: 196, y: ly, fill: "#e2e8f0", "font-size": "12", "font-weight": "600" }, it.key));
      lg.appendChild(el("text", { x: 298, y: ly, fill: "#fff", "font-size": "12", "font-weight": "700", "text-anchor": "end" }, String(it.count)));
      const show = () => { readout.textContent = it.key + " severity: " + it.count + " of " + total + " tracked weaknesses"; };
      lg.addEventListener("mouseenter", show);
      lg.addEventListener("focus", show);
      lg.addEventListener("click", show);
      svg.appendChild(lg);
    });
    svg.appendChild(el("text", { x: cx, y: cy - 2, "text-anchor": "middle", fill: "#fff", "font-size": "22", "font-weight": "700" }, String(total)));
    svg.appendChild(el("text", { x: cx, y: cy + 16, "text-anchor": "middle", fill: "#94a3b8", "font-size": "10.5" }, "TRACKED ISSUES"));
    box.appendChild(svg);
  }

  function renderTrend(box, points, readout){
    box.textContent = "";
    const svg = el("svg", { viewBox: "0 0 360 190", role: "img", "aria-label": "Score trend and history chart" });
    const left = 40, right = 335, top = 22, bottom = 148;
    [0, 25, 50, 75, 100].forEach(val => {
      const y = bottom - (val / 100) * (bottom - top);
      svg.appendChild(el("line", { x1: left, y1: y, x2: right, y2: y, stroke: "rgba(255,255,255,0.09)", "stroke-width": "1" }));
      svg.appendChild(el("text", { x: left - 8, y: y + 4, "text-anchor": "end", fill: "#94a3b8", "font-size": "10" }, String(val)));
    });
    const step = points.length > 1 ? (right - left) / (points.length - 1) : 0;
    const coords = points.map((pt, i) => ({
      x: points.length > 1 ? left + i * step : (left + right) / 2,
      y: bottom - (pt.score / 100) * (bottom - top),
      pt
    }));
    if(coords.length > 1){
      for(let i = 0; i < coords.length - 1; i++){
        const a = coords[i], b = coords[i+1];
        const attrs = { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: b.pt.projected ? "#34d399" : "#60a5fa", "stroke-width": "2.5" };
        if(b.pt.projected) attrs["stroke-dasharray"] = "5 4";
        svg.appendChild(el("line", attrs));
      }
    }
    coords.forEach(c => {
      const dot = el("circle", {
        cx: c.x, cy: c.y, r: 6,
        fill: c.pt.projected ? "#10b981" : "#60a5fa",
        stroke: "#0a0b0f", "stroke-width": "2", tabindex: "0"
      });
      const show = () => { readout.textContent = c.pt.label + " — " + c.pt.score + " / 100" + (c.pt.note ? " (" + c.pt.note + ")" : ""); };
      dot.addEventListener("mouseenter", show);
      dot.addEventListener("focus", show);
      dot.addEventListener("click", show);
      svg.appendChild(dot);
      svg.appendChild(el("text", { x: c.x, y: c.y - 11, "text-anchor": "middle", fill: "#fff", "font-size": "11", "font-weight": "700" }, String(c.pt.score)));
      svg.appendChild(el("text", { x: c.x, y: bottom + 18, "text-anchor": "middle", fill: "#cbd5e1", "font-size": "10" }, c.pt.short));
    });
    box.appendChild(svg);
  }

  document.addEventListener("DOMContentLoaded", function(){
    const root = document.getElementById("enterprise-charts");
    if(!root) return;
    let cfg;
    try { cfg = JSON.parse(root.getAttribute("data-charts") || "{}"); } catch { return; }

    const pBox = document.getElementById("chart-pillars");
    const pRead = document.getElementById("readout-pillars");
    if(pBox && cfg.pillars){
      renderPillarBar(pBox, cfg.pillars, pRead);
      root.querySelectorAll("[data-pillar-mode]").forEach(btn => {
        btn.addEventListener("click", function(){
          root.querySelectorAll("[data-pillar-mode]").forEach(b => b.classList.remove("is-active"));
          btn.classList.add("is-active");
          if(btn.getAttribute("data-pillar-mode") === "radar") renderPillarRadar(pBox, cfg.pillars, pRead);
          else renderPillarBar(pBox, cfg.pillars, pRead);
        });
      });
    }
    const sBox = document.getElementById("chart-severity");
    const sRead = document.getElementById("readout-severity");
    if(sBox && cfg.severity) renderSeverity(sBox, cfg.severity, sRead);

    const tBox = document.getElementById("chart-trend");
    const tRead = document.getElementById("readout-trend");
    if(tBox && cfg.trend) renderTrend(tBox, cfg.trend, tRead);
  });
})();
