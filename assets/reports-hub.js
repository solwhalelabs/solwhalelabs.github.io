(function () {
  'use strict';
  var list = document.getElementById('active-cases');
  var search = document.getElementById('hub-search');
  var S = window.SolWhaleInvestigationSearch;
  if (!list || !search || !S) return;

  var LIMIT = 8;
  var more = document.getElementById('hub-more');
  var moreWrap = document.getElementById('hub-more-wrap');
  var empty = document.getElementById('hub-empty');
  var reset = document.getElementById('hub-reset');
  var clear = document.getElementById('hub-clear');
  var results = document.getElementById('hub-results');
  var controls = document.getElementById('hub-controls');
  var sortButtons = Array.prototype.slice.call(document.querySelectorAll('[data-hub-sort]'));
  var gradeButtons = Array.prototype.slice.call(document.querySelectorAll('[data-hub-grade]'));
  var state = { sort: 'latest', grade: 'all', expanded: false };
  var beaconByUrl = {};

  try {
    var initial = JSON.parse(document.getElementById('swm-fallback').textContent);
    initial.forEach(function (b) { beaconByUrl[b.url] = b; });
  } catch (e) { /* Card metadata remains searchable. */ }

  var entries = Array.prototype.slice.call(list.querySelectorAll(':scope > .report-card-item')).map(function (el, index) {
    var title = el.querySelector('.report-card-title');
    var summary = el.querySelector('.report-card-summary');
    var status = el.querySelector('.report-card-status');
    var badge = el.querySelector('.report-card-score');
    var time = el.querySelector('time');
    var link = el.querySelector('a.report-card');
    var url = link ? link.getAttribute('href') : '';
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
    if (badge) {
      var match = badge.textContent.match(/(\d+)\s*(?:\/\s*100|·)\s*·?\s*(?:Grade\s*)?([A-F])\b/i);
      if (match) {
        score = Number(match[1]);
        grade = S.gradeFromScore(score);
        var full = 'SolWhale Score ' + score + '/100 · Grade ' + grade;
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
        el.setAttribute('data-grade', grade);
      }
    }
    var stamp = time ? Date.parse(time.getAttribute('datetime') || '') : NaN;
    var entry = {
      el: el,
      index: index,
      url: url,
      title: title ? title.textContent : '',
      extra: [summary ? summary.textContent : '', el.getAttribute('data-search') || ''].join(' '),
      score: score,
      grade: grade,
      time: isNaN(stamp) ? 0 : stamp
    };
    entry.record = S.record(entry.title, beaconByUrl[url], entry.extra);
    return entry;
  });

  function latest(a, b) {
    return (b.time - a.time) || (a.index - b.index);
  }

  function render() {
    var shared = S.get();
    state.grade = shared.grade;
    if (search.value !== shared.query) search.value = shared.query;
    var parsed = S.parse(shared.query);
    var searching = parsed.terms.length > 0;
    var filtered = searching || state.grade !== 'all';
    entries.forEach(function (entry) { entry.rank = S.rank(entry.record, parsed); });
    var sorted = entries.slice().sort(function (a, b) {
      if (state.sort === 'score') {
        if (a.score !== b.score) return a.score < b.score ? -1 : 1;
      } else if (state.sort === 'name') {
        return S.alpha(a.title, b.title) || latest(a, b);
      } else if (searching && a.rank !== b.rank) {
        return a.rank - b.rank;
      } else if (searching) {
        return S.alpha(a.title, b.title) || latest(a, b);
      }
      return latest(a, b);
    });
    var matches = sorted.filter(function (entry) {
      if (state.grade !== 'all' && entry.grade !== state.grade) return false;
      return S.matches(entry.record, parsed);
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
    if (clear) clear.hidden = !filtered && !shared.query;
  }

  function reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  S.bindInput(search);
  S.subscribe(render);
  document.addEventListener('solwhale:beacons', function (event) {
    if (!event.detail || !Array.isArray(event.detail.data)) return;
    event.detail.data.forEach(function (b) { beaconByUrl[b.url] = b; });
    entries.forEach(function (entry) {
      var b = beaconByUrl[entry.url];
      entry.record = S.record(entry.title, b, entry.extra);
    });
    render();
  });

  sortButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      state.sort = button.getAttribute('data-hub-sort');
      render();
    });
  });
  gradeButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      S.set({ grade: button.getAttribute('data-hub-grade') });
    });
  });
  more.addEventListener('click', function () {
    state.expanded = !state.expanded;
    render();
    if (!state.expanded && controls.getBoundingClientRect().top < 0) {
      controls.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    }
  });
  [reset, clear].forEach(function (button) {
    if (!button) return;
    button.addEventListener('click', function () {
      S.clear();
      render();
      search.focus({ preventScroll: true });
    });
  });
  window.addEventListener('pageshow', function () {
    // Preserve a query restored by the browser on back navigation only when already shared.
    render();
  });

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

  if (search.value) S.set({ query: search.value });
  render();
})();
