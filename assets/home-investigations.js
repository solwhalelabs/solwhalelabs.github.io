(function () {
  'use strict';
  var grid = document.getElementById('hs-investigations');
  if (!grid) return;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function card(b) {
    var li = el('li', 'hs-inv-item');
    var link = el('a', 'hs-inv-card');
    link.href = b.url;
    link.setAttribute('aria-label', b.org + ', grade ' + b.grade + '. ' + summary(b) + ' View dossier');

    var top = el('span', 'hs-inv-top');
    var closed = /^\s*closed\b/i.test(String(b.status || ''));
    var status = el('span', closed ? 'hs-inv-status hs-inv-status-closed' : 'hs-inv-status', closed ? 'CLOSED' : '● LIVE');
    var grade = el('span', 'hs-inv-grade hs-inv-grade-' + b.grade.toLowerCase(), 'Grade ' + b.grade);
    top.appendChild(status);
    top.appendChild(grade);

    var bottom = el('span', 'hs-inv-bottom');
    var time = el('time', 'hs-inv-date', formatDate(b.updated));
    time.setAttribute('datetime', b.updated);
    bottom.appendChild(time);
    bottom.appendChild(el('span', 'hs-inv-cta', 'View dossier →'));

    li.appendChild(link);
    link.appendChild(top);
    link.appendChild(el('h2', 'hs-inv-title', b.org));
    var p = el('p', 'hs-inv-summary', summary(b));
    p.title = summary(b);
    link.appendChild(p);
    link.appendChild(bottom);
    return li;
  }

  function summary(b) {
    return String(b.summary || '').split(' — ')[0].trim();
  }

  function formatDate(value) {
    var parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Nicosia', day: 'numeric', month: 'numeric', year: 'numeric'
    }).formatToParts(new Date(value));
    var get = function (type) {
      return parts.filter(function (p) { return p.type === type; })[0].value;
    };
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return Number(get('day')) + ' ' + months[Number(get('month')) - 1] + ' ' + get('year');
  }

  fetch('/reports/beacons.json', { cache: 'no-cache' })
    .then(function (response) {
      if (!response.ok) throw new Error('Dossier feed unavailable');
      return response.json();
    })
    .then(function (data) {
      if (!Array.isArray(data)) return;
      var seen = {};
      var items = data.filter(function (b) {
        if (!b || typeof b !== 'object' || typeof b.org !== 'string' || !b.org.trim()) return false;
        if (typeof b.url !== 'string' || !/^\/reports\/[a-zA-Z0-9_-]+\/$/.test(b.url)) return false;
        if (typeof b.grade !== 'string' || !/^[A-F]$/.test(b.grade)) return false;
        if (typeof b.updated !== 'string' || isNaN(Date.parse(b.updated)) || seen[b.url]) return false;
        seen[b.url] = true;
        return true;
      });
      items.sort(function (a, b) { return Date.parse(b.updated) - Date.parse(a.updated); });
      items = items.slice(0, 6);
      if (!items.length) return;
      var fragment = document.createDocumentFragment();
      items.forEach(function (b) { fragment.appendChild(card(b)); });
      grid.replaceChildren(fragment);
    })
    .catch(function () { /* Keep the static first-paint cards. */ });
})();
