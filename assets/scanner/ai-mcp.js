/* SolWhale Labs — AI & MCP Endpoint Exposure card (passive discovery paths + passive DNS). */
(function () {
  "use strict";
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var STATUS = {
    open_mcp: { label: "Open MCP Surface", tone: "open" },
    auth_protected: { label: "Auth-Gated", tone: "auth" },
    documented_only: { label: "Documented Only", tone: "doc" },
    none_detected: { label: "None Detected", tone: "none" }
  };
  function pill(cls, code, path) {
    var label, tone;
    if (cls === "open") { label = "Open (" + (code || 200) + ")"; tone = "open"; }
    else if (cls === "auth_gated") { label = "Auth-Gated (" + (code || "401/403") + ")"; tone = "auth"; }
    else if (cls === "documented") { label = path === "/llms.txt" ? "Documented (/llms.txt)" : "Documented"; tone = "doc"; }
    else if (cls === "unreachable") { label = "Unreachable"; tone = "na"; }
    else { label = "Not Exposed"; tone = "none"; }
    return '<span class="aimcp-pill aimcp-' + tone + '">' + esc(label) + "</span>";
  }
  function html(x) {
    if (!x || !x.status) return "";
    var st = STATUS[x.status] || STATUS.none_detected;
    var rows = (x.endpoints || []).map(function (e) {
      return '<li class="aimcp-row"><code class="aimcp-path">' + esc(e.path) + "</code>" + pill(e.classification, e.http_status, e.path) +
        '<span class="aimcp-note">' + esc(e.note || "") + "</span></li>";
    }).join("");
    var m = x.mcp_subdomain;
    if (m) {
      var dns = m.dns_status === "resolved" ? "DNS resolved" : m.dns_status === "NXDOMAIN" ? "NXDOMAIN" : m.dns_status === "unavailable" ? "DNS unavailable" : "No DNS records";
      rows += '<li class="aimcp-row"><code class="aimcp-path">' + esc(m.host) + '</code>' + pill(m.classification, m.http_status, "") +
        '<span class="aimcp-note">' + esc(dns + (m.http_status != null ? " · HTTPS " + m.http_status : "") + ". " + (m.note || "")) + "</span></li>";
    }
    var rem = (x.remediation || []).map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("");
    return '<section class="aimcp-card" aria-label="AI and MCP Endpoint Exposure">' +
      '<div class="aimcp-head"><h3>AI &amp; MCP Endpoint Exposure</h3><span class="aimcp-pill aimcp-status aimcp-' + st.tone + '">' + esc(st.label) + "</span></div>" +
      '<p class="aimcp-summary">' + esc(x.summary || "") + "</p>" +
      '<ul class="aimcp-list">' + rows + "</ul>" +
      (rem ? '<details class="aimcp-rem"><summary>Remediation guidance</summary><ul>' + rem + "</ul></details>" : "") +
      '<p class="aimcp-method">Passive check: standard HTTPS discovery paths and passive DNS for mcp.&lt;domain&gt;. No sign-in attempts.</p>' +
      "</section>";
  }
  function mount(anchorId, data, where) {
    var anchor = document.getElementById(anchorId);
    if (!anchor) return;
    var prev = anchor.parentNode.querySelector(".aimcp-card");
    if (prev) prev.parentNode.removeChild(prev);
    var h = html(data);
    if (!h) return;
    var tmp = document.createElement("div");
    tmp.innerHTML = h;
    var card = tmp.firstChild;
    if (where === "before") anchor.parentNode.insertBefore(card, anchor);
    else anchor.parentNode.insertBefore(card, anchor.nextSibling);
  }
  window.SWLAiMcp = { html: html, mount: mount };
})();
