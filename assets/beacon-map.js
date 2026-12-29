(function () {
  'use strict';
  var root = document.getElementById('investigation-map');
  if (!root) return;

  var S = window.SolWhaleInvestigationSearch;
  if (!S) return;
  var NS = 'http://www.w3.org/2000/svg';
  var W = 1000, H = 391.67, TOP = 84, BOTTOM = -57;
  var home = root.classList.contains('swm-home');
  var stage = root.querySelector('.swm-stage');
  var svg = root.querySelector('.swm-svg');
  var pins = root.querySelector('.swm-pins');
  var leaders = root.querySelector('.swm-leaders');
  var card = root.querySelector('.swm-card');
  var jumps = root.querySelector('.swm-jumps');
  var count = root.querySelector('[data-swm-count]');
  var data = [], region = 'world';
  var mapSearch = root.querySelector('#swm-search');
  var feedback = root.querySelector('#swm-search-feedback');
  var feedbackStatus = root.querySelector('#swm-search-status');
  var feedbackResults = root.querySelector('#swm-search-results');
  var clearButton = root.querySelector('#swm-clear');
  var records = {};
  var cardMetadata = {};
  Array.prototype.forEach.call(document.querySelectorAll('#active-cases > .report-card-item'), function (item) {
    var link = item.querySelector('a.report-card');
    if (!link) return;
    var title = item.querySelector('.report-card-title');
    var summary = item.querySelector('.report-card-summary');
    cardMetadata[link.getAttribute('href')] = {
      title: title ? title.textContent : '',
      extra: [summary ? summary.textContent : '', item.getAttribute('data-search') || ''].join(' ')
    };
  });
  var selected = null, pinned = false, hideTimer = null;
  var positions = {}, pinEls = {}, lastSignature = '';

  var regions = {
    world: [-180, 180, TOP, BOTTOM],
    americas: [-168, -28, 76, -57],
    europe: [-18, 46, 66, 30],
    asia: [88, 180, 58, -50]
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function svgEl(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mobile() { return window.matchMedia('(max-width: 700px)').matches; }
  function band(b) {
    var g = String(b.grade || '').toUpperCase();
    if (g === 'F') return 'f';
    if (g === 'D' || g === 'E') return 'd';
    if (g === 'C') return 'c';
    if (g === 'A' || g === 'B') return 'ab';
    return b.score < 55 ? 'f' : b.score < 70 ? 'd' : b.score < 80 ? 'c' : 'ab';
  }
  function normalise(input) {
    if (!Array.isArray(input)) throw new Error('Unexpected map data');
    var seen = {};
    return input.filter(function (b) {
      if (!b || typeof b !== 'object') return false;
      var ok = typeof b.id === 'string' && !seen[b.id] &&
        typeof b.org === 'string' &&
        typeof b.lat === 'number' && isFinite(b.lat) && Math.abs(b.lat) <= 90 &&
        typeof b.lon === 'number' && isFinite(b.lon) && Math.abs(b.lon) <= 180 &&
        typeof b.score === 'number' && isFinite(b.score) &&
        typeof b.url === 'string' && /^\/reports\/[a-zA-Z0-9_-]+\/$/.test(b.url);
      if (ok) seen[b.id] = true;
      return ok && !/^\s*closed\b/i.test(String(b.status || ''));
    });
  }
  function find(id) {
    for (var i = 0; i < data.length; i++) if (data[i].id === id) return data[i];
    return null;
  }
  function currentFilter() {
    var g = S.get().grade;
    return g === 'all' ? 'all' : g.toLowerCase();
  }
  function matches(b) {
    var state = S.get();
    if (state.grade !== 'all' && String(b.grade || '').toUpperCase() !== state.grade) return false;
    return !records[b.id] || S.matches(records[b.id], S.parse(state.query));
  }
  function project(lon, lat) {
    return { x: (lon + 180) / 360 * W, y: (TOP - lat) / (TOP - BOTTOM) * H };
  }
  function locationText(b) {
    return b.city === b.country ? b.country : [b.city, b.country].filter(Boolean).join(', ');
  }
  function dateText(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Nicosia', day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short'
      }).formatToParts(d);
      var p = {};
      parts.forEach(function (x) { p[x.type] = x.value; });
      return p.day + ' ' + p.month + ' ' + p.year + ', ' + p.hour + ':' + p.minute + ' ' + p.timeZoneName;
    } catch (e) {
      return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    }
  }

  var view = { x: 0, y: 0, w: W, h: H };
  function setView() {
    if (mobile()) {
      if (card.parentNode !== root) root.insertBefore(card, root.querySelector('.swm-bottom'));
    } else if (card.parentNode !== stage) {
      stage.appendChild(card);
    }
    var r = regions[region];
    if (region === 'world') {
      view = { x: 0, y: 0, w: W, h: H };
    } else {
      var a = project(r[0], r[2]), b = project(r[1], r[3]);
      var cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      var ratio = mobile() ? 1.25 : W / H;
      var w = b.x - a.x, h = b.y - a.y;
      if (w / h < ratio) w = h * ratio; else h = w / ratio;
      if (w > W) { w = W; h = w / ratio; }
      if (h > H) { h = H; w = h * ratio; }
      view = {
        x: clamp(cx - w / 2, 0, W - w),
        y: clamp(cy - h / 2, 0, H - h),
        w: w, h: h
      };
    }
    svg.setAttribute('viewBox', [view.x, view.y, view.w, view.h].map(function (n) { return n.toFixed(2); }).join(' '));
    stage.style.aspectRatio = 'auto';
    svg.style.aspectRatio = String(view.w / view.h);
    root.classList.toggle('is-zoomed', region !== 'world');
  }

  function layout() {
    var svgRect = svg.getBoundingClientRect(), stageRect = stage.getBoundingClientRect();
    var width = svgRect.width, height = svgRect.height;
    var offsetX = svgRect.left - stageRect.left, offsetY = svgRect.top - stageRect.top;
    if (!width || !height) return;
    var small = mobile();
    var minDist = small ? (region === 'world' ? 17 : 25) : (region === 'world' ? 27 : 30);
    var margin = small ? 10 : 16;
    var nodes = [];
    positions = {};

    data.forEach(function (b) {
      if (!matches(b)) return;
      var p = project(b.lon, b.lat);
      var x = (p.x - view.x) / view.w * width;
      var y = (p.y - view.y) / view.h * height;
      if (x < 0 || y < 0 || x > width || y > height) return;
      nodes.push({ b: b, ox: x, oy: y, x: clamp(x, margin, width - margin), y: clamp(y, margin, height - margin) });
    });

    for (var iter = 0; iter < 180; iter++) {
      var moved = false;
      for (var i = 0; i < nodes.length; i++) {
        for (var j = i + 1; j < nodes.length; j++) {
          var a = nodes[i], c = nodes[j];
          var dx = c.x - a.x, dy = c.y - a.y;
          var dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < minDist) {
            if (dist < 0.01) {
              var angle = (i + j + 1) * 2.39996;
              dx = Math.cos(angle); dy = Math.sin(angle); dist = 1;
            }
            var push = (minDist - dist) / 2 + 0.01;
            var ux = dx / dist, uy = dy / dist;
            a.x -= ux * push; a.y -= uy * push;
            c.x += ux * push; c.y += uy * push;
            moved = true;
          }
        }
      }
      nodes.forEach(function (n) {
        if (iter < 120) {
          n.x += (clamp(n.ox, margin, width - margin) - n.x) * 0.012;
          n.y += (clamp(n.oy, margin, width - margin) - n.y) * 0.012;
        }
        n.x = clamp(n.x, margin, width - margin);
        n.y = clamp(n.y, margin, height - margin);
      });
      if (!moved) break;
    }

    while (leaders.firstChild) leaders.removeChild(leaders.firstChild);
    nodes.forEach(function (n) { positions[n.b.id] = n; });
    data.forEach(function (b) {
      var pin = pinEls[b.id], n = positions[b.id];
      if (!pin) return;
      pin.hidden = !n;
      if (!n) return;
      pin.style.left = (n.x + offsetX).toFixed(2) + 'px';
      pin.style.top = (n.y + offsetY).toFixed(2) + 'px';
      var dx = n.x - n.ox, dy = n.y - n.oy;
      if (Math.sqrt(dx * dx + dy * dy) > 5) {
        var ox = view.x + n.ox / width * view.w;
        var oy = view.y + n.oy / height * view.h;
        var x = view.x + n.x / width * view.w;
        var y = view.y + n.y / height * view.h;
        var g = svgEl('g', { 'class': 'swm-leader swm-' + band(b) });
        g.appendChild(svgEl('line', { x1: ox.toFixed(2), y1: oy.toFixed(2), x2: x.toFixed(2), y2: y.toFixed(2) }));
        leaders.appendChild(g);
      }
    });
    Object.keys(positions).forEach(function (id) {
      positions[id].x += offsetX;
      positions[id].y += offsetY;
    });
    if (selected) placeCard();
  }

  function placeCard() {
    var n = positions[selected];
    if (mobile()) {
      card.style.left = '';
      card.style.top = '';
      return;
    }
    if (!n) return;
    var width = stage.clientWidth, height = stage.clientHeight;
    var cw = card.offsetWidth, ch = card.offsetHeight;
    var maxX = Math.max(12, width - cw - 12), maxY = Math.max(12, height - ch - 12);
    var candidates = [
      [n.x + 24, n.y - ch / 2], [n.x - cw - 24, n.y - ch / 2],
      [n.x - cw / 2, n.y + 24], [n.x - cw / 2, n.y - ch - 24],
      [n.x + 24, n.y + 24], [n.x - cw - 24, n.y + 24],
      [n.x + 24, n.y - ch - 24], [n.x - cw - 24, n.y - ch - 24],
      [12, 12], [maxX, 12], [12, maxY], [maxX, maxY],
      [(width - cw) / 2, maxY], [width * .27, maxY], [width * .60, maxY]
    ];
    var best = null, bestScore = Infinity;
    candidates.forEach(function (c, index) {
      var left = clamp(c[0], 12, maxX), top = clamp(c[1], 12, maxY);
      var penalty = 0;
      Object.keys(positions).forEach(function (id) {
        var p = positions[id], pad = 17;
        if (p.x > left - pad && p.x < left + cw + pad && p.y > top - pad && p.y < top + ch + pad) {
          penalty += id === selected ? 10000 : 1000;
        }
      });
      var dx = Math.max(left - n.x, 0, n.x - (left + cw));
      var dy = Math.max(top - n.y, 0, n.y - (top + ch));
      var score = penalty + Math.sqrt(dx * dx + dy * dy) + index * .1;
      if (score < bestScore) { bestScore = score; best = [left, top]; }
    });
    card.style.left = best[0] + 'px';
    card.style.top = best[1] + 'px';
  }

  function syncSelection() {
    Array.prototype.forEach.call(root.querySelectorAll('[data-swm-id]'), function (e) {
      var on = e.getAttribute('data-swm-id') === selected;
      e.classList.toggle('is-selected', on);
      e.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
  }

  function closeCard() {
    clearTimeout(hideTimer);
    selected = null;
    pinned = false;
    card.hidden = true;
    root.classList.remove('has-card');
    syncSelection();
  }

  function showCard(id, pinIt) {
    var b = find(id);
    if (!b) return;
    clearTimeout(hideTimer);
    if (!matches(b)) {
      S.clear();
      syncControls();
      applyFilterToJumps();
      layout();
    }
    if (!positions[id]) {
      region = 'world';
      syncControls();
      setView();
      layout();
    }
    var changed = selected !== id || card.hidden;
    selected = id;
    if (pinIt) pinned = true;
    if (changed || pinIt) {
      card.textContent = '';
      card.className = 'swm-card swm-' + band(b);

      var top = el('div', 'swm-card-top');
      var heading = el('div', 'swm-card-heading');
      heading.appendChild(el('p', 'swm-card-location', locationText(b)));
      heading.appendChild(el('h3', 'swm-card-title', b.org));
      top.appendChild(heading);
      var close = el('button', 'swm-close', '×');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close investigation details');
      close.addEventListener('click', function () {
        var target = pinEls[selected];
        closeCard();
        if (target && !target.hidden) restoreFocus(target);
      });
      top.appendChild(close);
      card.appendChild(top);

      var score = el('div', 'swm-score');
      score.appendChild(el('span', 'swm-score-label', 'SolWhale Score'));
      var value = el('span', 'swm-score-value');
      value.appendChild(el('strong', '', b.score));
      value.appendChild(el('span', 'swm-score-max', '/100'));
      value.appendChild(el('span', 'swm-grade', b.grade));
      score.appendChild(value);
      card.appendChild(score);

      var status = el('p', 'swm-status');
      status.appendChild(el('i', 'swm-status-dot'));
      status.appendChild(el('span', '', b.status || 'Open · Live investigation'));
      card.appendChild(status);
      if (b.summary) card.appendChild(el('p', 'swm-summary', b.summary));

      var foot = el('div', 'swm-card-foot');
      var updated = dateText(b.updated);
      var time = el('time', 'swm-updated', updated ? 'Updated ' + updated : '');
      if (b.updated) time.setAttribute('datetime', b.updated);
      foot.appendChild(time);
      var link = el('a', 'swm-read', 'Read Dossier →');
      link.href = b.url;
      foot.appendChild(link);
      card.appendChild(foot);
    }
    card.hidden = false;
    root.classList.add('has-card');
    syncSelection();
    placeCard();
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      if (!pinned && !card.contains(document.activeElement)) closeCard();
    }, 220);
  }

  function bind(e, id) {
    e.setAttribute('data-swm-id', id);
    e.setAttribute('aria-controls', 'swm-card');
    e.setAttribute('aria-expanded', 'false');
    e.addEventListener('pointerenter', function (ev) {
      if (ev.pointerType !== 'mouse') return;
      clearTimeout(hideTimer);
      if (!pinned) showCard(id, false);
    });
    e.addEventListener('pointerleave', function (ev) {
      if (ev.pointerType === 'mouse' && !pinned) scheduleHide();
    });
    e.addEventListener('click', function (ev) {
      ev.stopPropagation();
      showCard(id, true);
    });
    e.addEventListener('focus', function () {
      if (!suppressFocus && e.matches(':focus-visible')) showCard(id, pinned);
    });
  }

  function inRegion(b) {
    if (region === 'world') return true;
    var p = project(b.lon, b.lat);
    return p.x >= view.x && p.x <= view.x + view.w && p.y >= view.y && p.y <= view.y + view.h;
  }

  function syncControls() {
    var filter = currentFilter();
    var state = S.get();
    var parsed = S.parse(state.query);
    Array.prototype.forEach.call(root.querySelectorAll('[data-swm-filter]'), function (e) {
      var k = e.getAttribute('data-swm-filter');
      e.setAttribute('aria-pressed', k === filter ? 'true' : 'false');
      var n = data.filter(function (b) {
        var gradeOk = k === 'all' || (k === 'ab' ? band(b) === 'ab' : String(b.grade).toLowerCase() === k);
        return gradeOk && (!records[b.id] || S.matches(records[b.id], parsed));
      }).length;
      var c = e.querySelector('.swm-filter-count');
      if (!c) { c = el('span', 'swm-filter-count'); e.appendChild(c); }
      c.textContent = String(n);
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-swm-region]'), function (e) {
      e.setAttribute('aria-pressed', e.getAttribute('data-swm-region') === region ? 'true' : 'false');
    });
  }

  function ranked(next) {
    var parsed = S.parse(S.get().query);
    if (!parsed.terms.length) return next.slice();
    return next.slice().sort(function (a, b) {
      var ar = S.rank(records[a.id], parsed), br = S.rank(records[b.id], parsed);
      return ar - br || S.alpha((cardMetadata[a.url] || {}).title || a.org, (cardMetadata[b.url] || {}).title || b.org);
    });
  }

  function applyFilterToJumps() {
    var state = S.get();
    var searching = S.parse(state.query).terms.length > 0;
    var active = searching || state.grade !== 'all' || region !== 'world';
    var matching = ranked(data).filter(function (b) { return matches(b) && inRegion(b); });
    var ids = {};
    matching.forEach(function (b) { ids[b.id] = true; });

    var jumpById = {};
    Array.prototype.forEach.call(jumps.children, function (e) { jumpById[e.getAttribute('data-swm-id')] = e; });
    ranked(data).forEach(function (b) {
      var e = jumpById[b.id];
      if (e) { e.hidden = !ids[b.id]; jumps.appendChild(e); }
    });
    jumps.scrollLeft = 0;

    count.textContent = active ? matching.length + ' / ' + data.length : String(data.length);
    count.setAttribute('aria-label', matching.length + (matching.length === 1 ? ' active investigation' : ' active investigations') + (active ? ' of ' + data.length : ''));
    if (mapSearch && mapSearch.value !== state.query) mapSearch.value = state.query;

    if (feedback && feedbackResults) {
      feedback.hidden = !searching && state.grade === 'all';
      feedbackStatus.textContent = matching.length ?
        matching.length + ' matching ' + (matching.length === 1 ? 'investigation' : 'investigations') + (state.grade !== 'all' ? ' · Grade ' + state.grade : '') :
        'No matching investigations';
      feedbackResults.textContent = '';
      feedbackResults.hidden = !searching || matching.length === 0;
      if (searching) {
        matching.forEach(function (b) {
          var item = el('button', 'swm-search-result swm-' + band(b));
          item.type = 'button';
          item.appendChild(el('i'));
          var copy = el('span', 'swm-search-copy');
          copy.appendChild(el('strong', '', b.org));
          copy.appendChild(el('small', '', b.country + ' · Grade ' + b.grade));
          item.appendChild(copy);
          bind(item, b.id);
          feedbackResults.appendChild(item);
        });
        feedbackResults.scrollLeft = 0;
      }
    }
    syncSelection();
  }

  function updateFilters() {
    if (selected && (!find(selected) || !matches(find(selected)) || !inRegion(find(selected)))) closeCard();
    syncControls();
    applyFilterToJumps();
    layout();
  }

  function render(next, force) {
    var signature = JSON.stringify(next);
    if (!force && signature === lastSignature) return;
    lastSignature = signature;
    var previous = selected, wasPinned = pinned;
    data = next.map(function (b) {
      var copy = Object.assign({}, b);
      copy.grade = S.gradeFromScore(copy.score);
      return copy;
    });
    records = {};
    data.forEach(function (b) {
      var meta = cardMetadata[b.url];
      records[b.id] = S.record(meta ? meta.title : b.org, b, meta ? meta.extra : '');
    });
    pins.textContent = '';
    jumps.textContent = '';
    pinEls = {};

    data.forEach(function (b, i) {
      var pin = el('button', 'swm-pin swm-' + band(b));
      pin.type = 'button';
      pin.setAttribute('aria-label', b.org + ', ' + locationText(b) + ', SolWhale Score ' + b.score + ' out of 100, grade ' + b.grade);
      pin.appendChild(el('span', 'swm-ring'));
      pin.appendChild(el('span', 'swm-core'));
      pin.style.setProperty('--swm-delay', (-(i % 6) * 0.37) + 's');
      bind(pin, b.id);
      pins.appendChild(pin);
      pinEls[b.id] = pin;

      var jump = el('button', 'swm-jump swm-' + band(b));
      jump.type = 'button';
      jump.appendChild(el('i'));
      jump.appendChild(el('span', '', b.org));
      bind(jump, b.id);
      jumps.appendChild(jump);
    });
    root.classList.add('is-ready');
    syncControls();
    applyFilterToJumps();
    selected = null;
    setView();
    layout();
    if (previous && find(previous) && matches(find(previous))) {
      card.hidden = true;
      showCard(previous, wasPinned);
    } else closeCard();
  }

  Array.prototype.forEach.call(root.querySelectorAll('[data-swm-filter]'), function (e) {
    e.addEventListener('click', function () {
      var k = e.getAttribute('data-swm-filter');
      var next = k === 'all' ? 'all' : k.toUpperCase();
      S.set({ grade: S.get().grade === next && next !== 'all' ? 'all' : next });
    });
  });
  if (mapSearch) S.bindInput(mapSearch);
  if (clearButton) clearButton.addEventListener('click', function () {
    S.clear();
    if (region !== 'world') {
      region = 'world';
      setView();
      updateFilters();
    }
    if (mapSearch) mapSearch.focus({ preventScroll: true });
  });
  S.subscribe(function (state, previous) {
    // A new search should cover the whole world rather than hide results in another region.
    if (state.query !== previous.query && S.parse(state.query).terms.length && region !== 'world') {
      region = 'world';
      setView();
    }
    updateFilters();
  });
  Array.prototype.forEach.call(root.querySelectorAll('[data-swm-region]'), function (e) {
    e.addEventListener('click', function () {
      region = e.getAttribute('data-swm-region');
      closeCard();
      setView();
      updateFilters();
    });
  });

  pins.addEventListener('click', function (ev) {
    if (!ev.detail) return;
    var hit = ev.target.closest('.swm-pin');
    if (!hit) return;
    var rect = stage.getBoundingClientRect();
    var x = ev.clientX - rect.left, y = ev.clientY - rect.top;
    var nearest = null, best = Infinity;
    Object.keys(positions).forEach(function (id) {
      var n = positions[id];
      var d = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y);
      if (d < best) { best = d; nearest = id; }
    });
    if (nearest && nearest !== hit.getAttribute('data-swm-id')) {
      ev.preventDefault();
      ev.stopPropagation();
      showCard(nearest, true);
    }
  }, true);

  card.addEventListener('pointerenter', function () { clearTimeout(hideTimer); });
  card.addEventListener('pointerleave', function (ev) {
    if (ev.pointerType === 'mouse' && !pinned) scheduleHide();
  });
  card.addEventListener('click', function (ev) { ev.stopPropagation(); });
  document.addEventListener('click', function (ev) {
    if (!selected) return;
    if (card.contains(ev.target)) return;
    if (ev.target.closest && ev.target.closest('#investigation-map [data-swm-id]')) return;
    closeCard();
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && selected) {
      var inside = card.contains(document.activeElement);
      var target = pinEls[selected];
      closeCard();
      if (inside && target && !target.hidden) restoreFocus(target);
    }
  });

  try {
    render(normalise(JSON.parse(document.getElementById('swm-fallback').textContent)), true);
  } catch (e) {
    /* The live data request below remains available. */
  }

  var suppressFocus = false;
  function restoreFocus(target) {
    suppressFocus = true;
    target.focus({ preventScroll: true });
    suppressFocus = false;
  }
  var loading = false;
  function refresh() {
    if (loading) return;
    loading = true;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var opts = { cache: 'no-cache', credentials: 'same-origin' };
    if (ctrl) opts.signal = ctrl.signal;
    var timer;
    var timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (ctrl) ctrl.abort();
        reject(new Error('Map data timed out'));
      }, 15000);
    });
    var request = Promise.resolve().then(function () {
      return fetch('/reports/beacons.json', opts);
    }).then(function (res) {
      if (!res.ok) throw new Error('Map data unavailable');
      return res.json();
    }).then(function (json) { return normalise(json); });
    Promise.race([request, timeout])
      .then(function (next) {
        var changed = JSON.stringify(next) !== lastSignature;
        render(next, false);
        if (changed) document.dispatchEvent(new CustomEvent('solwhale:beacons', { detail: { data: next } }));
      })
      .catch(function () { /* Keep the last available data when the request fails. */ })
      .then(function () { clearTimeout(timer); loading = false; });
  }
  refresh();
  setInterval(function () { if (!document.hidden) refresh(); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(); });

  var lastWidth = 0;
  function resize() {
    var w = stage.clientWidth;
    if (w !== lastWidth) {
      lastWidth = w;
      setView();
    }
    layout();
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize', resize);
})();
