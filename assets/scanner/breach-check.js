/* /breach-check/ — calls the SolWhale Labs /breach endpoint (XposedOrNot + LeakCheck merged).
 * Pure DOM rendering. An error, timeout or unavailable index never shows a "no records" result. */
(function () {
  "use strict";

  var API = "https://solwhale-site-scanner.solwhalelabs.workers.dev";
  var TIMEOUT_MS = 25000;
  var PAGE = 25;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  var form = document.getElementById("breach-email-form");
  var input = document.getElementById("breach-email-input");
  var out = document.getElementById("breach-email-out");
  var btn = document.getElementById("breach-email-btn");
  if (!form || !input || !out) return;

  var lastEmail = "";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function show(state) {
    out.hidden = false;
    out.className = "bc-out" + (state ? " " + state : "");
    clear(out);
  }

  function listText(arr) {
    arr = Array.isArray(arr) ? arr.filter(function (s) { return typeof s === "string" && s; }) : [];
    if (arr.length <= 1) return arr.join("");
    return arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1];
  }

  function prettyField(f) {
    var k = String(f).toLowerCase();
    var map = { dob: "Date of birth", ip: "IP address", ip1: "IP address", ip2: "IP address", ssn: "SSN", zip: "Postcode" };
    if (map[k]) return map[k];
    k = k.replace(/_/g, " ");
    return k.charAt(0).toUpperCase() + k.slice(1);
  }

  function button(label, cls, onClick) {
    var b = el("button", "hv4-btn " + cls, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  function link(label, href, cls) {
    var a = el("a", "hv4-btn " + cls, label);
    a.href = href;
    if (/^https:/.test(href)) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
    return a;
  }

  function renderError(message) {
    show("bc-out-error");
    out.appendChild(el("p", "bc-badge", "Lookup unavailable"));
    out.appendChild(el("h2", "bc-out-title", "Breach lookup is temporarily unavailable"));
    out.appendChild(el("p", "bc-out-text", message || "Try again in a moment. This does not mean your email is clear of breaches."));
    var actions = el("div", "bc-actions");
    actions.appendChild(button("Retry", "hv4-btn-white", function () { if (lastEmail) run(lastEmail); }));
    out.appendChild(actions);
  }

  function renderInvalid() {
    show("bc-out-error");
    out.appendChild(el("h2", "bc-out-title", "Enter a valid email address"));
    out.appendChild(el("p", "bc-out-text", "Use the full address, for example you@example.com."));
    input.focus();
  }

  function renderItem(b) {
    var li = el("li", "bc-item");
    var head = el("div", "bc-item-head");
    var name = typeof b === "string" ? b : (b && b.name) || "Unnamed breach";
    head.appendChild(el("span", "bc-item-name", name));
    var date = b && typeof b === "object" && b.date ? String(b.date) : "";
    head.appendChild(el("span", "bc-item-date", date || "Date not listed"));
    li.appendChild(head);
    if (b && typeof b === "object") {
      var bits = [];
      if (b.domain) bits.push(String(b.domain));
      if (Array.isArray(b.dataTypes) && b.dataTypes.length) bits.push("Exposed: " + b.dataTypes.slice(0, 8).join(", "));
      if (b.source) bits.push("Listed by " + String(b.source));
      if (bits.length) li.appendChild(el("p", "bc-item-sub", bits.join(" \u00b7 ")));
    }
    return li;
  }

  function renderSteps() {
    var box = el("div", "bc-steps");
    box.appendChild(el("h3", "", "What to do next"));
    var ol = el("ol");
    [
      "Change the password on every account tied to this address, starting with your email account.",
      "Use a different password for each account, stored in a password manager.",
      "Turn on two-factor authentication, preferably with an authenticator app or security key.",
      "Watch for phishing emails or texts that mention these breaches."
    ].forEach(function (t) { ol.appendChild(el("li", "", t)); });
    box.appendChild(ol);
    out.appendChild(box);
    var actions = el("div", "bc-actions");
    box.appendChild(el("p", "trial-subhead", "3-day trial · €0 today — cancel anytime before billing."));
    [
      ["Start 3-day trial — Team", "79", "https://buy.stripe.com/aFaeV5ezag7y4ds7OB1wY0J", "hv4-btn-white"],
      ["Start 3-day trial — Enterprise", "299", "https://buy.stripe.com/cNi14f4YAaNe25k2uh1wY0I", "hv4-btn-outline"],
      ["Start 3-day trial — Personal Shield", "4.99", "https://buy.stripe.com/5kQdR10Ikf3u4ds2uh1wY0F", "hv4-btn-outline"]
    ].forEach(function (t) {
      var a = link(t[0] + " — ", t[2], t[3]);
      var amount = document.createElement("span");
      amount.setAttribute("data-eur", t[1]);
      amount.setAttribute("data-eur-suffix", "/mo");
      amount.textContent = "€" + t[1] + "/mo";
      a.appendChild(amount);
      actions.appendChild(a);
    });
    out.appendChild(actions);
  }

  function renderBreached(d) {
    show("bc-out-hit");
    var items = Array.isArray(d.breaches) ? d.breaches : [];
    var count = typeof d.count === "number" ? d.count : (typeof d.breachCount === "number" ? d.breachCount : items.length);
    out.appendChild(el("p", "bc-badge", "Breaches found"));
    out.appendChild(el("h2", "bc-out-title", "This email appears in " + count + " known breach" + (count === 1 ? "" : "es")));

    if (Array.isArray(d.exposedFields) && d.exposedFields.length) {
      out.appendChild(el("p", "bc-out-text", "Data types exposed across these records include:"));
      var ul = el("ul", "bc-fields");
      d.exposedFields.slice(0, 24).forEach(function (f) { ul.appendChild(el("li", "bc-chip", prettyField(f))); });
      out.appendChild(ul);
    }

    var list = el("ul", "bc-list");
    var shown = 0;
    function addMore() {
      var end = Math.min(items.length, shown + PAGE);
      for (; shown < end; shown++) list.appendChild(renderItem(items[shown]));
      if (shown >= items.length && more.parentNode) more.parentNode.removeChild(more);
      else more.textContent = "Show more (" + (items.length - shown) + " left)";
    }
    var more = button("Show more", "hv4-btn-outline bc-more", addMore);
    out.appendChild(list);
    addMore();
    if (shown < items.length) out.appendChild(more);
    if (count > items.length) out.appendChild(el("p", "bc-out-meta", "Showing the first " + items.length + " of " + count + " breaches."));

    var checked = listText(d.sourcesChecked);
    if (checked) out.appendChild(el("p", "bc-out-meta", "Indexes checked: " + checked + "."));
    var un = listText(d.sourcesUnavailable);
    if (un) out.appendChild(el("p", "bc-out-meta", "Not reachable this time: " + un + ". The real number of breaches may be higher."));
    renderSteps();
  }

  function renderClean(d) {
    show("bc-out-clean");
    out.appendChild(el("p", "bc-badge", "No match"));
    out.appendChild(el("h2", "bc-out-title", "No records matched in checked breach indexes"));
    var checked = listText(d.sourcesChecked);
    if (checked) out.appendChild(el("p", "bc-out-text", "Indexes checked: " + checked + "."));
    var un = listText(d.sourcesUnavailable);
    if (un || d.partial) {
      out.appendChild(el("p", "bc-out-text", "Not reachable this time: " + (un || "some indexes") + ". This result is partial, so check again later."));
    }
    out.appendChild(el("p", "bc-out-meta", "Newly leaked or unindexed breaches may not appear yet. Keep using unique passwords and two-factor authentication."));
  }

  // Accepts the new status field and, defensively, the older breached boolean.
  function classify(httpOk, d) {
    if (!d || typeof d !== "object") return "error";
    if (!httpOk || d.error || d.status === "error") return "error";
    if (d.status === "breached") return "breached";
    if (d.status === "clean") return "clean";
    if (d.status) return "error";
    if (d.breached === true) return "breached";
    if (d.breached === false) return Array.isArray(d.sourcesChecked) ? "clean" : "error";
    return "error";
  }

  function run(email) {
    lastEmail = email;
    show("bc-loading");
    out.appendChild(el("p", "bc-out-text", "Checking breach indexes..."));
    if (btn) btn.disabled = true;

    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);
    var opts = { method: "GET", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" };
    if (ctrl) opts.signal = ctrl.signal;

    fetch(API + "/breach?email=" + encodeURIComponent(email), opts)
      .then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }, function () { return { ok: false, status: r.status, d: null }; });
      })
      .then(function (res) {
        var kind = classify(res.ok, res.d);
        if (res.status === 400) { renderInvalid(); return; }
        if (kind === "breached") renderBreached(res.d);
        else if (kind === "clean") renderClean(res.d);
        else renderError(res.status === 429 ? "Too many checks right now. Try again in a moment. This does not mean your email is clear of breaches." : "");
      })
      .catch(function () { renderError(""); })
      .then(function () {
        clearTimeout(timer);
        if (btn) btn.disabled = false;
      });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = (input.value || "").trim();
    if (!email) { input.focus(); return; }
    if (email.length > 254 || !EMAIL_RE.test(email)) { renderInvalid(); return; }
    run(email);
  });
})();
