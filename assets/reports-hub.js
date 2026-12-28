(function () {
  'use strict';
  var list = document.getElementById('active-cases');
  var search = document.getElementById('hub-search');
  if (!list || !search) return;

  var LIMIT = 8;
  var more = document.getElementById('hub-more');
  var moreWrap = document.getElementById('hub-more-wrap');
  var empty = document.getElementById('hub-empty');
  var reset = document.getElementById('hub-reset');
  var results = document.getElementById('hub-results');
  var controls = document.getElementById('hub-controls');
  var sortButtons = Array.prototype.slice.call(document.querySelectorAll('[data-hub-sort]'));
  var gradeButtons = Array.prototype.slice.call(document.querySelectorAll('[data-hub-grade]'));
  var state = { sort: 'latest', grade: 'all', expanded: false };

  function normalize(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  var entries = Array.prototype.slice.call(list.querySelectorAll(':scope > .report-card-item')).map(function (el, index) {
    var title = el.querySelector('.report-card-title');
    var summary = el.querySelector('.report-card-summary');
    var status = el.querySelector('.report-card-status');
    var badge = el.querySelector('.report-card-score');
    var time = el.querySelector('time');
    var score = el.hasAttribute('data-score') ? Number(el.getAttribute('data-score')) : Infinity;
    var grade = el.getAttribute('data-grade') || '';

    if (status) {
      var dot = document.createElement('span');
      dot.className = 'live-dot';
      dot.setAttribute('aria-hidden', 'true');
      status.textContent = '';
      status.appendChild(dot);
      status.appendChild(document.createTextNode('LIVE'));
    }
    if (badge && !el.hasAttribute('data-score')) {
      var match = badge.textContent.match(/(\d+)\s*(?:\/\s*100|·)\s*·?\s*([A-F])\b/);
      if (match) {
        score = Number(match[1]);
        grade = match[2];
        var full = 'SolWhale Score ' + score + '/100 · ' + grade;
        var visible = document.createElement('span');
        visible.setAttribute('aria-hidden', 'true');
        visible.textContent = score + ' · ' + grade;
        var spoken = document.createElement('span');
        spoken.className = 'sr-only report-card-sr';
        spoken.textContent = full;
        badge.textContent = '';
        badge.appendChild(visible);
        badge.appendChild(spoken);
        badge.setAttribute('role', 'img');
        badge.setAttribute('aria-label', full);
        badge.setAttribute('data-grade', grade);
      }
    }
    var stamp = time ? Date.parse(time.getAttribute('datetime') || '') : NaN;
    return {
      el: el,
      index: index,
      score: score,
      grade: grade,
      time: isNaN(stamp) ? 0 : stamp,
      text: normalize([title ? title.textContent : '', summary ? summary.textContent : '', el.getAttribute('data-search') || ''].join(' '))
    };
  });

  function latest(a, b) {
    return (b.time - a.time) || (a.index - b.index);
  }

  function render() {
    var query = normalize(search.value).trim().replace(/https?:\/\//g, '').replace(/\bwww\./g, '');
    var terms = query ? query.split(/\s+/) : [];
    var filtered = terms.length > 0 || state.grade !== 'all';
    var sorted = entries.slice().sort(function (a, b) {
      if (state.sort === 'score') {
        if (a.score !== b.score) return a.score < b.score ? -1 : 1;
      }
      return latest(a, b);
    });
    var matches = sorted.filter(function (entry) {
      if (state.grade !== 'all' && entry.grade !== state.grade) return false;
      return terms.every(function (term) { return entry.text.indexOf(term) !== -1; });
    });
    var visible = filtered || state.expanded ? matches : matches.slice(0, LIMIT);
    var fragment = document.createDocumentFragment();
    sorted.forEach(function (entry) {
      entry.el.hidden = visible.indexOf(entry) === -1;
      fragment.appendChild(entry.el);
    });
    list.appendChild(fragment);

    sortButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-hub-sort') === state.sort));
    });
    gradeButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-hub-grade') === state.grade));
    });

    empty.hidden = matches.length !== 0;
    list.hidden = matches.length === 0;
    moreWrap.hidden = filtered || entries.length <= LIMIT;
    more.setAttribute('aria-expanded', String(state.expanded));
    more.textContent = state.expanded ? 'Show fewer' : 'Show all (' + entries.length + ')';
    results.textContent = 'Showing ' + visible.length + ' of ' + entries.length + ' dossiers';
  }

  function reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  search.addEventListener('input', render);
  search.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && search.value) {
      search.value = '';
      render();
    }
  });
  sortButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      state.sort = button.getAttribute('data-hub-sort');
      render();
    });
  });
  gradeButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      state.grade = button.getAttribute('data-hub-grade');
      render();
    });
  });
  more.addEventListener('click', function () {
    state.expanded = !state.expanded;
    render();
    if (!state.expanded && controls.getBoundingClientRect().top < 0) {
      controls.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  });
  reset.addEventListener('click', function () {
    search.value = '';
    state.grade = 'all';
    render();
    search.focus();
  });
  window.addEventListener('pageshow', function () { render(); });

  var map = document.getElementById('investigation-map');
  var toggle = document.getElementById('hub-map-toggle');
  if (map && toggle) {
    var mobile = window.matchMedia('(max-width: 767.98px)');
    var mapOpen = window.location.hash === '#investigation-map';
    var syncMap = function () {
      map.classList.toggle('hub-map-open', mapOpen);
      toggle.setAttribute('aria-expanded', String(!mobile.matches || mapOpen));
      toggle.textContent = mapOpen ? 'Hide live map' : 'Show live map';
    };
    toggle.addEventListener('click', function () {
      mapOpen = !mapOpen;
      syncMap();
    });
    if (mobile.addEventListener) mobile.addEventListener('change', syncMap);
    else if (mobile.addListener) mobile.addListener(syncMap);
    window.addEventListener('hashchange', function () {
      if (window.location.hash === '#investigation-map') {
        mapOpen = true;
        syncMap();
      }
    });
    syncMap();
  }

  var pricingLink = document.querySelector('[data-hub-pricing]');
  if (pricingLink) {
    pricingLink.addEventListener('click', function (event) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var target = document.getElementById('intelligence-platform');
      if (!target) return;
      event.preventDefault();
      if (window.location.hash !== '#intelligence-platform') {
        window.history.pushState(null, '', '#intelligence-platform');
      }
      target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    });
  }

  render();
})();
