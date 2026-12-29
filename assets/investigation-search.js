(function () {
  'use strict';
  var state = { query: '', grade: 'all' };
  var listeners = [];

  function flatten(value) {
    if (Array.isArray(value)) return value.map(flatten).join(' ');
    return value === undefined || value === null ? '' : String(value);
  }
  function normalize(value) {
    return flatten(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function parse(value) {
    var q = normalize(value).trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '').trim();
    return { q: q, terms: q ? q.split(/\s+/) : [] };
  }
  function gradeFromScore(score) {
    return score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 55 ? 'D' : 'F';
  }
  function words(value) {
    return normalize(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }
  function prefix(value, term) {
    var ws = words(value);
    if (ws.some(function (w) { return w.indexOf(term) === 0; })) return true;
    return false;
  }

  function record(title, beacon, extra) {
    var b = beacon || {};
    var names = [title || '', b.org || ''].filter(Boolean).join(' ');
    var countries = [b.country || '', b.countryAliases || ''];
    var aliases = {
      'United States': 'US USA America',
      'United Kingdom': 'UK Britain England',
      'South Korea': 'Korea',
      'Czechia': 'Czech Republic',
      'New Zealand': 'NZ Aotearoa'
    };
    if (aliases[b.country]) countries.push(aliases[b.country]);
    var r = {
      name: normalize(title || b.org || ''),
      names: normalize(names),
      country: normalize(countries.join(' ')),
      city: normalize(b.city || ''),
      domain: normalize([b.domain || ''].concat(Array.isArray(b.domains) ? b.domains : []).join(' ')),
      sector: normalize(b.sector || ''),
      keywords: normalize(b.keywords || ''),
      summary: normalize([b.summary || '', extra || ''].join(' '))
    };
    r.text = [r.names, r.country, r.city, r.domain, r.sector, r.keywords, r.summary].join(' ');
    return r;
  }

  function matches(r, p) {
    return p.terms.every(function (term) { return r.text.indexOf(term) !== -1; });
  }

  function termRank(r, t) {
    var single = Array.from(t).length === 1;
    if (prefix(r.names, t)) {
      if (single) return 1;
      if (r.name.indexOf(t) === 0) return 1;
      return 2;
    }
    if (prefix(r.country, t)) return 3;
    if (prefix(r.city, t) || prefix(r.domain, t)) return 4;
    if (prefix(r.sector, t) || prefix(r.keywords, t)) return 5;
    if (r.names.indexOf(t) !== -1 || r.domain.indexOf(t) !== -1) return 6;
    return 7;
  }

  function rank(r, p) {
    if (!p.terms.length) return 0;
    if (r.name === p.q) return -10;
    var score = p.terms.reduce(function (sum, t) { return sum + termRank(r, t); }, 0) / p.terms.length;
    if (p.terms.length > 1 && r.name.indexOf(p.q) === 0) score -= 0.5;
    return score;
  }

  function alpha(a, b) {
    return normalize(a).localeCompare(normalize(b), 'en');
  }

  function set(patch) {
    var next = {
      query: Object.prototype.hasOwnProperty.call(patch, 'query') ? String(patch.query || '') : state.query,
      grade: Object.prototype.hasOwnProperty.call(patch, 'grade') ? patch.grade : state.grade
    };
    if (next.query === state.query && next.grade === state.grade) return;
    var previous = state;
    state = next;
    listeners.slice().forEach(function (fn) { fn(state, previous); });
  }

  window.SolWhaleInvestigationSearch = {
    normalize: normalize,
    parse: parse,
    record: record,
    matches: matches,
    rank: rank,
    alpha: alpha,
    gradeFromScore: gradeFromScore,
    get: function () { return state; },
    set: set,
    clear: function () { set({ query: '', grade: 'all' }); },
    subscribe: function (fn) { listeners.push(fn); },
    bindInput: function (input) {
      ['input', 'change', 'search'].forEach(function (type) {
        input.addEventListener(type, function () { set({ query: input.value }); });
      });
      input.addEventListener('compositionend', function () { set({ query: input.value }); });
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && input.value) {
          event.stopPropagation();
          input.value = '';
          set({ query: '' });
        }
      });
    }
  };
})();
