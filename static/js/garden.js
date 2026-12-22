// Greet: morning garden. Curtains -> sunrise -> camera to today's plant -> hold to water -> bloom -> message.
// Everything is local to the device: today's progress, the plant and message of the day, and which messages
// were already shown (never repeated within 10 days; the deck goes through all of them before reusing any).
(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const W = 3000, H = 1200;                 // scene size (SVG units)
  const WAKE_HOUR = 6;                      // watering opens at 6:00 local time
  const WATER_SECONDS = 7;                  // holding time for a full bloom
  const NO_REPEAT_DAYS = 10;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = id => document.getElementById(id);

  const linkId = document.body.dataset.link || '';
  const toName = document.body.dataset.to || '';
  const fromName = document.body.dataset.from || '';
  const linkMsg = document.body.dataset.msg === '' || document.body.dataset.msg == null ? null : Number(document.body.dataset.msg);
  const stage = $('stage'), world = $('world'), fx = $('fx'), ctx = fx.getContext('2d');
  const curtains = $('curtains'), leftC = curtains.querySelector('.left'), rightC = curtains.querySelector('.right');

  // ---------------------------------------------------------------- small helpers
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const backOut = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
  function rng(seed) {             // mulberry32: same garden layout on every visit
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs || {}) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function animate(ms, fn) {
    if (reduce) ms = Math.min(ms, 250);
    return new Promise(done => {
      const t0 = performance.now();
      const step = now => {
        const t = clamp((now - t0) / ms);
        fn(t);
        if (t < 1) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
  }
  const sleep = ms => new Promise(r => setTimeout(r, reduce ? Math.min(ms, 150) : ms));

  // ---------------------------------------------------------------- day, storage, messages
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
  const STORE = 'greet.v1';
  const MESSAGES = window.GREET_MESSAGES || [];
  const today = dayKey();
  const entryKey = linkId ? 'g:' + linkId : 'self';

  let store;
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.history = Array.isArray(store.history) ? store.history : [];
  store.deck = Array.isArray(store.deck) ? store.deck : [];
  if (!store.day || store.day.date !== today) store.day = { date: today, entries: {} };   // new day: fresh garden
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* private mode */ } };

  function pickMessage() {
    const recent = new Set(store.history.filter(h => daysBetween(h.date, today) < NO_REPEAT_DAYS).map(h => h.id));
    const shuffle = ids => { for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } return ids; };
    for (let round = 0; round < 2; round++) {
      while (store.deck.length) {
        const id = store.deck.pop();
        if (id < MESSAGES.length && !recent.has(id)) return remember(id);
      }
      store.deck = shuffle(MESSAGES.map((_, i) => i).filter(i => !recent.has(i)));   // new shuffled deck
    }
    return remember(Math.floor(Math.random() * MESSAGES.length));   // only if every message was used in 10 days
  }
  function remember(id) {
    store.history.push({ id, date: today });
    store.history = store.history.filter(h => daysBetween(h.date, today) < 60);
    return id;
  }

  // ---------------------------------------------------------------- the scene
  const PALETTE = { stem: '#86c290', stemDark: '#6faf7d', leaf: '#a6d9a8', leafDark: '#8ecb93', vein: '#7fbf86' };
  const PETAL = {
    round: 'M0,0 C-0.5,-0.18 -0.55,-0.86 0,-1 C0.55,-0.86 0.5,-0.18 0,0Z',
    thin: 'M0,0 C-0.17,-0.3 -0.16,-0.92 0,-1 C0.16,-0.92 0.17,-0.3 0,0Z',
    notched: 'M0,0 C-0.52,-0.28 -0.58,-0.96 -0.2,-1 L0,-0.86 L0.2,-1 C0.58,-0.96 0.52,-0.28 0,0Z',
    pointed: 'M0,0 C-0.26,-0.34 -0.2,-0.82 0,-1 C0.2,-0.82 0.26,-0.34 0,0Z',
    cup: 'M0,0 C-0.6,-0.1 -0.62,-0.82 -0.12,-1.04 Q0,-0.86 0.12,-1.04 C0.62,-0.82 0.6,-0.1 0,0Z',
  };
  // pastel flower kinds: rings are drawn outside-in
  const KINDS = {
    rose:      { size: [44, 54], count: [6, 8], rings: [{ n: 5, len: 1, shape: 'round', c: '#f5a9bb' }, { n: 5, len: 0.74, off: 36, shape: 'round', c: '#f198ae' }, { n: 4, len: 0.48, off: 10, shape: 'round', c: '#ea849f' }], center: { r: 0.12, c: '#df7896' } },
    daisy:     { size: [40, 48], count: [7, 9], rings: [{ n: 16, len: 1, shape: 'thin', c: '#fffafc', stroke: '#f0dde6' }], center: { r: 0.3, c: '#ffd36e', dots: '#f2b84b' } },
    sunflower: { size: [60, 70], count: [4, 5], rings: [{ n: 18, len: 1, shape: 'pointed', c: '#ffd86e' }, { n: 18, len: 0.84, off: 10, shape: 'pointed', c: '#ffc94d' }], center: { r: 0.42, c: '#b98a5c', dots: '#94693f' } },
    cosmos:    { size: [44, 52], count: [6, 8], rings: [{ n: 8, len: 1, shape: 'notched', c: '#f7b8cb' }], center: { r: 0.2, c: '#ffdc8a', dots: '#f5c15c' } },
    tulip:     { size: [46, 54], count: [5, 7], cup: true, rings: [{ n: 3, len: 1, shape: 'cup', c: '#f9a9c1' }, { n: 2, len: 0.92, off: 0, shape: 'cup', c: '#f493b0' }], center: null },
    peony:     { size: [50, 58], count: [5, 7], rings: [{ n: 5, len: 1, shape: 'round', c: '#ffcbad' }, { n: 5, len: 0.7, off: 36, shape: 'round', c: '#ffb896' }], center: { r: 0.16, c: '#ff9f80', dots: '#f08a6a' } },
    marigold:  { size: [40, 48], count: [6, 8], rings: [{ n: 12, len: 1, shape: 'round', c: '#ffc685' }, { n: 10, len: 0.74, off: 15, shape: 'round', c: '#ffb36a' }, { n: 8, len: 0.5, off: 5, shape: 'round', c: '#ffa257' }], center: { r: 0.1, c: '#f0904a' } },
    bluebell:  { size: [30, 36], count: [10, 13], rings: [{ n: 5, len: 1, shape: 'round', c: '#bcd4f6' }], center: { r: 0.22, c: '#fff1a8' } },
    lavender:  { size: [34, 40], count: [8, 10], rings: [{ n: 6, len: 1, shape: 'round', c: '#d9c4f2' }, { n: 6, len: 0.6, off: 30, shape: 'round', c: '#cdb3ee' }], center: { r: 0.14, c: '#fff4c4' } },
  };
  const LAYOUT = [   // x, ground y, kind, scale
    [270, 1075, 'rose', 1.05], [600, 1125, 'daisy', 1.0], [930, 1060, 'sunflower', 1.12], [1240, 1130, 'cosmos', 1.0],
    [1560, 1070, 'tulip', 1.04], [1880, 1135, 'peony', 1.0], [2200, 1065, 'marigold', 1.02], [2510, 1125, 'bluebell', 1.0],
    [2800, 1075, 'lavender', 1.02],
  ];

  let svg, sun, grass, plants = [];

  function buildScene() {
    svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' }, world);
    const defs = el('defs', {}, svg);
    const grad = (id, stops, attrs) => {
      const g = el(attrs && attrs.r ? 'radialGradient' : 'linearGradient', Object.assign({ id }, attrs || { x1: 0, y1: 0, x2: 0, y2: 1 }), defs);
      stops.forEach(([o, c, a]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a == null ? 1 : a }, g));
    };
    grad('sky', [[0, '#bfe0f2'], [0.45, '#d9e9f3'], [0.72, '#fde4d6'], [1, '#ffeedd']]);
    grad('sunglow', [[0, '#fff3c9', 0.95], [0.35, '#ffe2b0', 0.55], [1, '#ffd9b0', 0]], { r: '50%', cx: '50%', cy: '50%' });
    grad('hill1', [[0, '#d9eedb'], [1, '#c8e6cc']]);
    grad('hill2', [[0, '#c5e5c8'], [1, '#b4dcb9']]);
    grad('ground', [[0, '#bfe2b6'], [1, '#a9d6a2']]);
    grad('path', [[0, '#f6e6d4'], [1, '#efd7c0']]);

    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#sky)' }, svg);

    // sun (rises after the curtains open)
    sun = el('g', { transform: 'translate(0,240)' }, svg);
    el('circle', { cx: 2320, cy: 330, r: 300, fill: 'url(#sunglow)' }, sun);
    const rays = el('g', { class: 'sunrays' }, sun);
    for (let i = 0; i < 14; i++) {
      el('path', { d: 'M2320,330 L2306,150 L2334,150Z', fill: '#fff0c4', opacity: 0.5, transform: `rotate(${i * 360 / 14} 2320 330)` }, rays);
    }
    el('circle', { cx: 2320, cy: 330, r: 98, fill: '#ffe6a8' }, sun);
    el('circle', { cx: 2320, cy: 330, r: 80, fill: '#fff0c4' }, sun);

    // clouds and birds
    const r = rng(11);
    for (let i = 0; i < 6; i++) {
      const g = el('g', { class: 'cloud', style: `animation-duration:${180 + r() * 140}s;animation-delay:-${r() * 300}s` }, svg);
      const cx = -100, cy = 120 + r() * 260, s = 0.7 + r() * 0.8;
      [[0, 0, 70], [60, -20, 60], [120, 5, 55], [55, 20, 60]].forEach(([dx, dy, rr]) =>
        el('ellipse', { cx: cx + dx * s, cy: cy + dy * s, rx: rr * s * 1.3, ry: rr * s, fill: '#fffaf6', opacity: 0.92 }, g));
    }
    for (let i = 0; i < 3; i++) {
      const g = el('g', { class: 'bird', style: `animation-delay:-${i * 11 + r() * 6}s;animation-duration:${34 + r() * 12}s` }, svg);
      const y = 200 + i * 60 + r() * 40;
      el('path', { class: 'wing', d: `M0,${y} q14,-14 28,0`, stroke: '#9a8a94', 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round' }, g);
      el('path', { class: 'wing', d: `M28,${y} q14,-14 28,0`, stroke: '#9a8a94', 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round' }, g);
    }

    // hills, trees, fence, ground, path
    el('path', { d: `M0,760 C400,600 800,640 1150,720 C1500,800 1800,600 2200,650 C2550,690 2800,620 3000,660 L3000,${H} L0,${H}Z`, fill: 'url(#hill1)' }, svg);
    for (let i = 0; i < 14; i++) {
      const x = 80 + i * 215 + r() * 60, y = 700 + r() * 60, s = 0.8 + r() * 0.5;
      el('rect', { x: x - 6 * s, y, width: 12 * s, height: 60 * s, rx: 5, fill: '#c9a98f' }, svg);
      el('circle', { cx: x, cy: y - 10 * s, r: 48 * s, fill: i % 2 ? '#b7dcb3' : '#a9d4a8' }, svg);
      el('circle', { cx: x - 26 * s, cy: y + 8 * s, r: 32 * s, fill: i % 2 ? '#acd6a9' : '#b9ddb5' }, svg);
    }
    el('path', { d: `M0,840 C500,760 900,800 1400,830 C1900,860 2400,770 3000,810 L3000,${H} L0,${H}Z`, fill: 'url(#hill2)' }, svg);
    const fence = el('g', { opacity: 0.9 }, svg);
    for (let x = 20; x < W; x += 70) {
      const y = 860 + Math.sin(x / 300) * 12;
      el('path', { d: `M${x},${y} l0,-62 l10,-12 l10,12 l0,62z`, fill: '#fffaf3', stroke: '#eadccf', 'stroke-width': 2 }, fence);
    }
    el('path', { d: 'M0,830 C1000,815 2000,840 3000,820', stroke: '#fffaf3', 'stroke-width': 9, fill: 'none' }, fence);
    el('path', { d: 'M0,852 C1000,837 2000,862 3000,842', stroke: '#fffaf3', 'stroke-width': 9, fill: 'none' }, fence);
    el('path', { d: `M0,900 C600,880 1200,920 1800,900 C2300,885 2700,905 3000,895 L3000,${H} L0,${H}Z`, fill: 'url(#ground)' }, svg);
    el('path', { d: `M1380,${H} C1420,1100 1560,1010 1500,930 C1470,905 1540,900 1600,905 C1650,1000 1520,1100 1620,${H}Z`, fill: 'url(#path)', opacity: 0.8 }, svg);

    // plants
    LAYOUT.forEach(([x, y, kind, s], i) => plants.push(buildPlant(i, x, y, kind, s)));

    // butterflies and foreground grass
    [[700, 760, '#f7b8cb'], [2050, 720, '#bcd4f6'], [1350, 800, '#ffd98a']].forEach(([x, y, c], i) => {
      const b = el('g', { class: 'butterfly', style: `animation-delay:-${i * 3}s` }, svg);
      const g = el('g', { transform: `translate(${x},${y})` }, b);
      el('ellipse', { class: 'bw l', cx: -9, cy: 0, rx: 10, ry: 13, fill: c }, g);
      el('ellipse', { class: 'bw r', cx: 9, cy: 0, rx: 10, ry: 13, fill: c }, g);
      el('rect', { x: -2, y: -9, width: 4, height: 18, rx: 2, fill: '#8a7780' }, g);
    });
    const gr = rng(77); grass = el('g', { class: 'bend' }, svg);
    for (let i = 0; i < 160; i++) {
      const x = gr() * W, y = 1150 + gr() * 60, h = 24 + gr() * 34, lean = (gr() - 0.5) * 18;
      el('path', { d: `M${x - 4},${y} Q${x + lean * 0.4},${y - h * 0.6} ${x + lean},${y - h} Q${x + lean * 0.2},${y - h * 0.5} ${x + 4},${y}Z`, fill: gr() > 0.5 ? '#9fd09c' : '#b1dbac' }, grass);
    }
  }

  function buildPlant(index, x, groundY, kindName, scale) {
    const kind = KINDS[kindName], r = rng(1000 + index * 97);
    const g = el('g', { transform: `translate(${x},${groundY}) scale(${scale})` }, svg);
    const ph = r() * 5;   // this plant's own timing in the idle breeze
    const stems = el('g', {}, g), leaves = el('g', {}, g), blooms = el('g', {}, g);
    const stemH = 360 + r() * 90;
    const count = Math.round(lerp(kind.count[0], kind.count[1], r()));
    // stems and leaves are kept with their rest shape so motionLoop() can bend them every frame
    const stemArr = [], leafArr = [];
    const stem = (pts, attrs) => stemArr.push({ pts, el: el('path', Object.assign({ d: `M${pts[0]} C${pts[1]} ${pts[2]} ${pts[3]}`, fill: 'none', 'stroke-linecap': 'round' }, attrs), stems) });
    stem([[0, 0], [-10 + r() * 20, -stemH * 0.3], [-12 + r() * 24, -stemH * 0.55], [0, -stemH * 0.8]], { stroke: PALETTE.stem, 'stroke-width': 9 });
    const leaf = (lx, ly, ang, len) => {
      const lg = el('g', { transform: `translate(${lx},${ly}) rotate(${ang})` }, leaves);
      leafArr.push({ g: lg, x: lx, y: ly, ang, r: 0, v: 0, ph: r() * 6 });
      el('path', { d: `M0,0 C${len * 0.3},${-len * 0.28} ${len * 0.75},${-len * 0.24} ${len},0 C${len * 0.75},${len * 0.24} ${len * 0.3},${len * 0.28} 0,0Z`, fill: r() > 0.5 ? PALETTE.leaf : PALETTE.leafDark }, lg);
      el('path', { d: `M4,0 L${len * 0.85},0`, stroke: PALETTE.vein, 'stroke-width': 2, fill: 'none', opacity: 0.6 }, lg);
    };
    for (let i = 0; i < 4; i++) leaf(0, -40 - i * stemH * 0.12, i % 2 ? -150 - r() * 20 : -30 + r() * 20, 60 + r() * 30);

    // flowers sit on a fan around the top of the stem (bouquet shape, branches don't cross): the middle one
    // ends the main stem, outer ones branch off lower down
    const flowers = [];
    let minX = 0, maxX = 0, minY = -stemH;
    const fanTop = -stemH * 0.74, radius = stemH * (0.3 + r() * 0.06);
    const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => Math.abs(a - (count - 1) / 2) - Math.abs(b - (count - 1) / 2));
    order.forEach((i, rank) => {
      const u = count > 1 ? i / (count - 1) : 0.5;                       // 0..1 across the fan
      const a = (lerp(-68, 68, u) + (r() - 0.5) * 8) * Math.PI / 180;
      const rr = radius * (Math.abs(u - 0.5) < 0.01 ? 1.05 : 0.82 + r() * 0.3);
      const fx = Math.sin(a) * rr, fy = fanTop - Math.cos(a) * rr;
      const ay = -stemH * (0.42 + 0.38 * (1 - Math.abs(u - 0.5) * 2));    // outer branches start lower
      stem([[0, ay], [fx * 0.15, ay - 40], [fx * 0.75, fy + 50], [fx, fy]], { stroke: PALETTE.stemDark, 'stroke-width': rank === 0 ? 8 : 6 });
      if (rank && r() > 0.35) leaf(fx * 0.45, (ay + fy) / 2 + 10, fx < 0 ? -160 + r() * 20 : -20 - r() * 20, 38 + r() * 18);
      const size = lerp(kind.size[0], kind.size[1], r()) * (rank === 0 ? 1.12 : 1);
      flowers.push(buildFlower(blooms, kind, fx, fy, size, r));
      minX = Math.min(minX, fx - size); maxX = Math.max(maxX, fx + size); minY = Math.min(minY, fy - size);
    });
    // the plant's bounds in scene units (for the camera and the watering can)
    const bounds = { x: x + minX * scale, y: groundY + minY * scale, w: (maxX - minX) * scale, h: (-minY) * scale, groundY };
    return { index, kind: kindName, g, flowers, bounds, decoBloom: 0.55 + r() * 0.45, stemH, stemArr, leafArr, x0: x, ph, a: 0, v: 0 };
  }

  function buildFlower(parent, kind, x, y, size, r) {
    const g = el('g', { transform: `translate(${x},${y})` }, parent);
    const sepals = el('g', {}, g);
    for (let i = 0; i < 3; i++) el('path', { d: PETAL.pointed, fill: PALETTE.leafDark, transform: `rotate(${(i - 1) * 42}) scale(${size * 0.4},${size * 0.6})` }, sepals);
    const petals = [];
    kind.rings.forEach((ring, ri) => {
      for (let i = 0; i < ring.n; i++) {
        const p = el('path', { d: PETAL[ring.shape], fill: ring.c, stroke: ring.stroke || 'none', 'stroke-width': ring.stroke ? 0.02 : 0 }, g);
        const open = kind.cup ? (i - (ring.n - 1) / 2) * (ri ? 22 : 34) : (i / ring.n) * 360 + (ring.off || 0);
        const bud = (i / Math.max(1, ring.n - 1) - 0.5) * (14 + ri * 4);
        petals.push({ p, open, bud, len: ring.len });
      }
    });
    let center = null, dots = [];
    if (kind.center) {
      center = el('g', {}, g);
      el('circle', { r: kind.center.r * size, fill: kind.center.c }, center);
      if (kind.center.dots) for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, d = kind.center.r * size * 0.5;
        dots.push(el('circle', { cx: Math.cos(a) * d, cy: Math.sin(a) * d, r: kind.center.r * size * 0.12, fill: kind.center.dots }, center));
      }
    }
    const f = { g, sepals, petals, center, size, x, y, kind, b: -1, px: x, py: y, rot: 0, sc: 1, m: { r: 0, v: 0 } };
    setBloom(f, 0);
    return f;
  }

  function setBloom(f, b) {
    if (Math.abs(f.b - b) < 0.002) return;
    f.b = b;
    const e = easeOut(clamp(b)), size = f.size;
    f.petals.forEach(({ p, open, bud, len }) => {
      const L = size * len * lerp(0.62, 1, e), wd = lerp(0.62, 1, e);
      p.setAttribute('transform', `rotate(${lerp(bud, open, e)}) scale(${L * wd},${L})`);
    });
    f.sepals.setAttribute('opacity', lerp(1, 0.35, e));
    if (f.center) f.center.setAttribute('transform', `scale(${clamp((e - 0.25) / 0.75)})`);
    f.sc = lerp(0.82, 1, backOut(clamp(b)));
    placeFlower(f);
  }
  function placeFlower(f) { f.g.setAttribute('transform', `translate(${f.px},${f.py}) rotate(${f.rot}) scale(${f.sc})`); }

  // ---------------------------------------------------------------- camera
  let cam = { x: W / 2, y: H * 0.58, s: 1 };
  const stageSize = () => ({ w: stage.clientWidth, h: stage.clientHeight });
  const baseScale = () => { const { w, h } = stageSize(); return Math.max(w / W, h / H); };
  function overviewCam() { return { x: W / 2, y: H * 0.55, s: baseScale() }; }
  function plantCam(plant) {
    const { w, h } = stageSize(), b = plant.bounds;
    const portrait = h > w;
    // the plant's flowers fill most of the view, leaving room for the message card below
    let s = Math.min(w / (b.w * (portrait ? 1.25 : 2.2)), h / ((b.groundY - b.y) * (portrait ? 1.7 : 1.45)));
    s = clamp(s, baseScale() * 1.2, baseScale() * 4);
    return { x: b.x + b.w / 2, y: b.y + (b.groundY - b.y) * (portrait ? 0.62 : 0.5), s };
  }
  function applyCam(c) {
    const { w, h } = stageSize();
    let tx = w / 2 - c.x * c.s, ty = h / 2 - c.y * c.s;
    tx = clamp(tx, w - W * c.s, 0); ty = clamp(ty, h - H * c.s, 0);   // never show past the scene edges
    cam = c;
    world.style.transform = `translate(${tx}px,${ty}px) scale(${c.s})`;
    world._t = { tx, ty, s: c.s };
  }
  const toScreen = (x, y) => ({ x: world._t.tx + x * world._t.s, y: world._t.ty + y * world._t.s });
  function moveCam(target, ms) {
    const from = { ...cam };
    return animate(ms, t => { const k = easeInOut(t); applyCam({ x: lerp(from.x, target.x, k), y: lerp(from.y, target.y, k), s: lerp(from.s, target.s, k) }); });
  }

  // ---------------------------------------------------------------- effects canvas (water drops, sparkles)
  const parts = [];
  let dpr = 1;
  function sizeCanvas() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    fx.width = stage.clientWidth * dpr; fx.height = stage.clientHeight * dpr;
  }
  let fxRunning = false;
  function runFx() {
    if (fxRunning) return;
    fxRunning = true;
    let last = performance.now();
    const step = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, fx.width, fx.height);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt; p.vy += (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot = (p.rot || 0) + (p.spin || 0) * dt;
        if (p.wob) p.x += Math.sin(p.life * 2.6 + p.seed) * p.wob * dt;   // pollen sways as it drifts
        if (p.life <= 0 || (p.stopY && p.y > p.stopY)) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = clamp(p.life / p.max) * (p.alpha || 1);
        ctx.fillStyle = p.c;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
        if (p.kind === 'drop') { ctx.beginPath(); ctx.ellipse(0, 0, p.r * 0.7, p.r, 0, 0, Math.PI * 2); ctx.fill(); }
        else if (p.kind === 'pollen') { ctx.beginPath(); ctx.arc(0, 0, p.r * 2.6, 0, Math.PI * 2); ctx.globalAlpha *= 0.25; ctx.fill(); ctx.globalAlpha *= 4; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill(); }
        else if (p.kind === 'petal') { ctx.beginPath(); ctx.ellipse(0, 0, p.r * 0.55, p.r, 0, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; ctx.lineTo(Math.cos(a) * p.r, Math.sin(a) * p.r); ctx.lineTo(Math.cos(a + Math.PI / 4) * p.r * 0.35, Math.sin(a + Math.PI / 4) * p.r * 0.35); } ctx.fill(); }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (parts.length || holding) requestAnimationFrame(step); else { fxRunning = false; ctx.clearRect(0, 0, fx.width, fx.height); }
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- watering can (screen overlay)
  let can = null;
  function buildCan() {
    can = document.createElementNS(NS, 'svg');
    can.setAttribute('viewBox', '0 0 200 160');
    can.setAttribute('aria-hidden', 'true');
    Object.assign(can.style, { position: 'absolute', width: '150px', height: '120px', zIndex: 7, pointerEvents: 'none', transformOrigin: '30% 60%', transition: 'transform 0.35s ease, opacity 0.6s ease', opacity: 0 });
    // drawn with the spout on the right, then mirrored: the can sits right of the flowers, spout toward them
    const g = el('g', { transform: 'translate(200,0) scale(-1,1)' }, can);
    el('path', { d: 'M40,60 Q30,20 70,24 L130,24 Q165,20 160,60 L150,140 Q148,150 138,150 L62,150 Q52,150 50,140Z', fill: '#bfe3ea' }, g);
    el('path', { d: 'M150,70 Q190,50 196,18', stroke: '#bfe3ea', 'stroke-width': 14, fill: 'none', 'stroke-linecap': 'round' }, g);
    el('ellipse', { cx: 194, cy: 16, rx: 12, ry: 7, fill: '#a9d6df', transform: 'rotate(-30 194 16)' }, g);
    el('path', { d: 'M56,40 Q60,4 100,4 Q140,4 144,40', stroke: '#a9d6df', 'stroke-width': 10, fill: 'none', 'stroke-linecap': 'round' }, g);
    el('rect', { x: 58, y: 80, width: 84, height: 12, rx: 6, fill: '#ffd9c7' }, g);
    el('circle', { cx: 100, cy: 108, r: 14, fill: '#fff' , opacity: 0.6 }, g);
    stage.appendChild(can);
  }
  function placeCan(plant) {
    const b = plant.bounds;
    const p = toScreen(b.x + b.w * 0.92, b.y - 30);
    const x = clamp(p.x - 20, 8, stage.clientWidth - 160), y = clamp(p.y - 110, 10, stage.clientHeight - 200);
    can.style.left = x + 'px'; can.style.top = y + 'px';
    // the spout tip (194,16 drawn, 6,16 after the mirror, in the can's own units) on screen, including the CSS tilt while watering
    can._spout = () => {
      const m = can.getScreenCTM(), st = stage.getBoundingClientRect();
      if (!m) { const r = can.getBoundingClientRect(); return { x: r.left - st.left, y: r.top - st.top }; }
      const pt = new DOMPoint(6, 16).matrixTransform(m);
      return { x: pt.x - st.left, y: pt.y - st.top };
    };
  }

  // ---------------------------------------------------------------- flow
  const entry = store.day.entries[entryKey] || (store.day.entries[entryKey] = {
    // a link carries the message the sender picked on /create; otherwise this device picks one
    plant: Math.floor(Math.random() * LAYOUT.length),
    msg: Number.isInteger(linkMsg) && linkMsg >= 0 && linkMsg < MESSAGES.length ? remember(linkMsg) : pickMessage(),
    p: 0, done: false,
  });
  save();
  let target = null, holding = false, phase = 'curtains';

  function renderTarget(p) {
    const n = target.flowers.length;
    target.flowers.forEach((f, k) => setBloom(f, clamp((p - k * (0.45 / Math.max(1, n - 1))) / 0.55)));
  }

  function showCard() {
    const d = new Date();
    $('card-date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    $('card-title').textContent = toName ? `Good morning, ${toName} ☀️` : 'Good morning ☀️';
    $('card-message').textContent = MESSAGES[entry.msg] || MESSAGES[0];
    if (fromName) { const f = $('card-from'); f.textContent = `— with love, ${fromName}`; f.hidden = false; }
    const card = $('card');
    card.hidden = false;
    $('card-open').hidden = true;
    requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('show')));
    if (!entry.breezed) setTimeout(() => { if (!entry.breezed) $('breeze-hint').hidden = false; }, 2500);
  }
  function closeCard() {
    const card = $('card');
    card.classList.remove('show');
    setTimeout(() => { if (!card.classList.contains('show')) { card.hidden = true; $('card-open').hidden = false; } }, 500);
  }

  // ---------------------------------------------------------------- breeze (after the greeting): swipe sideways
  // Every plant gets a push that travels across the garden in the swipe's direction, then springs back;
  // the grass leans and petals and leaves blow across.
  const grassSpring = { a: 0, v: 0 };
  let breezeRunning = false;
  function gust(dir, strength, fromX) {
    strength = clamp(strength, 0.35, 1);
    GardenSound.gust(strength);
    if (!entry.breezed) { entry.breezed = true; save(); $('breeze-hint').hidden = true; }
    const sw = stage.clientWidth, start = fromX == null ? (dir > 0 ? 0 : sw) : fromX;
    plants.forEach(p => {
      const r = p.g.getBoundingClientRect(), px = r.left + r.width / 2;
      const delay = Math.max(0, dir * (px - start)) / 1400;           // the wave reaches far plants later
      setTimeout(() => { p.v += dir * strength * (55 + Math.random() * 20); runBreeze(); }, delay * 1000);
    });
    grassSpring.v += dir * strength * 40;
    // petals shaken loose from open flowers, and a few leaves carried along
    plants.forEach(p => p.flowers.forEach(f => {
      if (f.b < 0.5 || Math.random() > 0.35 * strength) return;
      const rect = f.g.getBoundingClientRect(), colors = f.kind.rings.map(ring => ring.c);
      for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) {
        parts.push({ kind: 'petal', x: rect.left + rect.width * Math.random(), y: rect.top + rect.height * Math.random(),
          vx: dir * (140 + Math.random() * 220) * strength, vy: -30 + Math.random() * 50, g: 35,
          r: 4 + Math.random() * 4, c: colors[i % colors.length], life: 2.6, max: 2.6, spin: (Math.random() - 0.5) * 10 });
      }
    }));
    for (let i = 0; i < Math.round(4 + strength * 6); i++) {
      parts.push({ kind: 'petal', x: dir > 0 ? -20 - Math.random() * 120 : sw + 20 + Math.random() * 120, y: stage.clientHeight * (0.2 + Math.random() * 0.6),
        vx: dir * (380 + Math.random() * 260) * strength, vy: -20 + Math.random() * 40, g: 25,
        r: 6 + Math.random() * 4, c: Math.random() > 0.5 ? PALETTE.leaf : PALETTE.leafDark, life: 3, max: 3, spin: (Math.random() - 0.5) * 8 });
    }
    runFx();
    runBreeze();
  }
  // ---------------------------------------------------------------- plant motion
  // Each stem bends along its length (the top most, the base stays put); flower heads and leaves follow the lean
  // on their own springs, so they lag behind, nod and overshoot. An idle breeze rolls across the garden all the time;
  // gusts (p.a: tip bend in degrees, on a spring) add to it.
  const D = Math.PI / 180;
  function bendPoint(p, A, x, y) {           // A: tip bend in radians -> bent point + the stem's lean there (degrees)
    const s = Math.max(0, -y) / p.stemH;
    return [x + p.stemH * A * s * s * 0.55, y + p.stemH * A * A * s * s * s * 0.15, A * s * 1.1 / D];
  }
  const follow = (o, target, k, c, dt) => { o.v += (k * (target - o.r) - c * o.v) * dt; o.r += o.v * dt; return o.r; };
  const fmt = n => n.toFixed(1);
  function posePlant(p, A, dt, t) {
    p.stemArr.forEach(st => {
      const q = st.pts.map(([x, y]) => bendPoint(p, A, x, y));
      st.el.setAttribute('d', `M${fmt(q[0][0])},${fmt(q[0][1])} C${fmt(q[1][0])},${fmt(q[1][1])} ${fmt(q[2][0])},${fmt(q[2][1])} ${fmt(q[3][0])},${fmt(q[3][1])}`);
    });
    const flutter = Math.min(7, Math.abs(p.v) * 0.12);   // leaves flap while the plant is moving fast
    p.leafArr.forEach(l => {
      const [x, y, lean] = bendPoint(p, A, l.x, l.y);
      const r = follow(l, lean + Math.sin(t * 4.3 + l.ph) * (0.8 + flutter), 26, 3, dt);   // floppy
      l.g.setAttribute('transform', `translate(${fmt(x)},${fmt(y)}) rotate(${fmt(l.ang + r)})`);
    });
    p.flowers.forEach(f => {
      const [x, y, lean] = bendPoint(p, A, f.x, f.y);
      f.px = fmt(x); f.py = fmt(y); f.rot = fmt(follow(f.m, lean * 1.3, 45, 5, dt));   // heavy head: lags, then nods
      placeFlower(f);
    });
  }
  let motionOn = false, calmUntil = 0;
  function runBreeze() {
    calmUntil = performance.now() + 3000;
    if (motionOn) return;
    motionOn = true;
    let last = performance.now();
    const step = now => {
      const dt = Math.min(0.033, (now - last) / 1000), t = now / 1000; last = now;
      plants.concat([grassSpring]).forEach(sp => {
        sp.v += (-30 * sp.a - 3.5 * sp.v) * dt;                       // gusts spring back, with damping
        sp.a = clamp(sp.a + sp.v * dt, -22, 22);
      });
      plants.forEach(p => {
        // idle breeze: two slow waves travelling left to right, so neighbours move a little out of step
        const idle = reduce ? 0 : 1.6 * Math.sin(t * 0.8 - p.x0 * 0.0025 + p.ph) + 0.9 * Math.sin(t * 2.1 - p.x0 * 0.006);
        posePlant(p, (p.a + idle) * D, dt, t);
      });
      grass.style.transform = `skewX(${fmt(-grassSpring.a * 1.2)}deg)`;
      if (!reduce || now < calmUntil) requestAnimationFrame(step); else motionOn = false;
    };
    requestAnimationFrame(step);
  }
  function setupBreeze() {
    let down = null, lastGust = 0;
    const canBlow = e => phase === 'done' && !(e.target.closest && e.target.closest('#card, button'));
    stage.addEventListener('pointerdown', e => { if (canBlow(e)) down = { x: e.clientX, y: e.clientY, x0: e.clientX, t: performance.now(), t0: performance.now() }; });
    stage.addEventListener('pointermove', e => {
      if (!down) return;
      if (Math.abs(e.clientX - down.x0) > 12) down.moved = true;
      const dx = e.clientX - down.x, ms = performance.now() - down.t;
      if (Math.abs(dx) < 50 || performance.now() - lastGust < 300) return;
      gust(Math.sign(dx), Math.abs(dx) / Math.max(40, ms) / 1.5, down.x);   // faster swipe, stronger gust
      lastGust = performance.now();
      Object.assign(down, { x: e.clientX, t: lastGust });            // a long swipe can send another gust
    });
    const up = () => { down = null; };
    stage.addEventListener('pointerup', e => {                         // a short, still press is a tap
      if (down && !down.moved && performance.now() - down.t0 < 500) tapFlower(e.clientX, e.clientY);
      down = null;
    });
    stage.addEventListener('pointercancel', up);
    window.addEventListener('keydown', e => {
      if (phase !== 'done' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault(); gust(e.key === 'ArrowRight' ? 1 : -1, 0.8);
    });
    $('card-close').addEventListener('click', closeCard);
    $('card-open').addEventListener('click', showCard);
  }

  // ---------------------------------------------------------------- tap a flower (after the greeting)
  // The flower nods, lets out a puff of glowing pollen that drifts up like scent, and a little compliment floats away.
  const COMPLIMENTS = [
    'You are amazing ✨', "Today is your day 🌞", 'You make things bloom 🌸', 'The world is better with you in it',
    'You are doing great 💛', 'Your smile is sunshine ☀️', 'You are so loved 💕', 'Something good is coming your way 🍀',
    'You are stronger than you think 🌱', 'You light up every room', 'Be proud of yourself today 🌼',
    'You deserve good things 🎀', 'Keep shining 🌟', 'You are one of a kind 🌷', 'Your kindness matters 🤍',
    'Bloom at your own pace 🌻', 'You make people happy 😊', 'Today will be lovely 🌈',
  ];
  let compDeck = [];
  function nextCompliment() {   // goes through all of them (shuffled) before repeating
    if (!compDeck.length) compDeck = COMPLIMENTS.map((_, i) => i).sort(() => Math.random() - 0.5);
    return COMPLIMENTS[compDeck.pop()];
  }
  function tapFlower(cx, cy) {
    let best = null, bestD = Infinity;
    plants.forEach(p => p.flowers.forEach(f => {
      if (f.b < 0.5) return;
      const r = f.g.getBoundingClientRect(), fx = r.left + r.width / 2, fy = r.top + r.height / 2, d = Math.hypot(cx - fx, cy - fy);
      if (d < Math.max(r.width, r.height) * 0.6 && d < bestD) { best = { f, fx, fy, r }; bestD = d; }
    }));
    if (!best) return;
    const { f, fx, fy, r } = best, st = stage.getBoundingClientRect(), x = fx - st.left, y = fy - st.top;
    f.m.v += (Math.random() > 0.5 ? 1 : -1) * 140;                     // nod
    if (navigator.vibrate) navigator.vibrate(8);
    GardenSound.pollen();
    const glow = ['#ffd24a', '#ffbf2e', '#ffe680'];   // warm enough to show against the pale sky
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, rad = Math.random() * r.width * 0.25;
      parts.push({ kind: 'pollen', x: x + Math.cos(a) * rad, y: y + Math.sin(a) * rad, vx: (Math.random() - 0.5) * 40, vy: -25 - Math.random() * 45,
        g: -6, wob: 18 + Math.random() * 22, seed: Math.random() * 9, r: 2 + Math.random() * 2.2, c: glow[i % glow.length],
        life: 2.2 + Math.random() * 1.6, max: 3.8, alpha: 0.95 });
    }
    runFx();
    const t = document.createElement('div');
    t.className = 'compliment';
    t.textContent = nextCompliment();
    t.style.left = `${clamp(x, 110, stage.clientWidth - 110)}px`;
    t.style.top = `${Math.max(40, y - r.height * 0.5)}px`;
    t.addEventListener('animationend', () => t.remove());
    stage.appendChild(t);
  }

  function celebrate() {
    const colors = target.flowers[0].kind.rings.map(r => r.c).concat(['#fff3c4', '#ffffff']);
    target.flowers.forEach(f => {
      const rect = f.g.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 160;
        parts.push({ kind: Math.random() > 0.5 ? 'petal' : 'spark', x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, g: 120,
          r: 4 + Math.random() * 6, c: colors[i % colors.length], life: 1.6, max: 1.6, spin: (Math.random() - 0.5) * 8 });
      }
    });
    runFx();
  }

  async function finishWatering() {
    phase = 'done';
    entry.done = true; entry.p = 1; save();
    holding = false;
    $('water-hint').hidden = true;
    stage.classList.remove('can-water');
    can.style.transform = 'rotate(0deg)';
    can.style.opacity = 0;
    renderTarget(1);
    GardenSound.waterStop();
    GardenSound.bloom();
    celebrate();
    if (navigator.vibrate) navigator.vibrate([20, 60, 30]);
    await sleep(1100);
    showCard();
  }

  let lastTick = 0, lastBuzz = 0, lastSave = 0;
  function waterLoop(now) {
    if (!holding || phase !== 'water') return;
    const dt = Math.min(0.05, (now - lastTick) / 1000); lastTick = now;
    entry.p = clamp(entry.p + dt / WATER_SECONDS);
    renderTarget(entry.p);
    // drops from the spout toward the flowers
    const s = can._spout(), b = target.bounds, aim = toScreen(b.x + b.w * 0.5, b.y + (b.groundY - b.y) * 0.25);
    for (let i = 0; i < 3; i++) {
      const tt = 0.55 + Math.random() * 0.2;
      parts.push({ kind: 'drop', x: s.x + (Math.random() - 0.5) * 8, y: s.y, vx: (aim.x - s.x) / tt + (Math.random() - 0.5) * 60,
        vy: (aim.y - s.y) / tt - 0.5 * 600 * tt, g: 600, r: 2.5 + Math.random() * 2.5, c: i % 2 ? '#a9d6f0' : '#cfe8f7', life: 1.1, max: 1.1, alpha: 0.9 });
    }
    if (now - lastBuzz > 380 && navigator.vibrate) { navigator.vibrate(12); lastBuzz = now; }
    if (now - lastSave > 600) { save(); lastSave = now; }
    if (entry.p >= 1) { finishWatering(); return; }
    requestAnimationFrame(waterLoop);
  }
  function startHold(e) {
    if (phase !== 'water' || holding) return;
    if (e && e.target.closest && e.target.closest('#card')) return;
    holding = true;
    $('water-hint').hidden = true;
    can.style.transform = 'rotate(-32deg)';
    GardenSound.waterStart();
    lastTick = performance.now();
    runFx();
    requestAnimationFrame(waterLoop);
  }
  function endHold() {
    if (!holding) return;
    holding = false;
    can.style.transform = 'rotate(0deg)';
    GardenSound.waterStop();
    save();
    if (phase === 'water' && entry.p < 1) $('water-hint').hidden = false;
  }

  async function revealGarden(animated) {
    phase = 'reveal';
    $('hint').hidden = true;
    if (animated) {
      animate(3200, t => sun.setAttribute('transform', `translate(0,${lerp(240, 0, easeOut(t))})`));
      await sleep(900);
      await moveCam(plantCam(target), 2800);
    } else {
      sun.setAttribute('transform', 'translate(0,0)');
      applyCam(plantCam(target));
    }
    placeCan(target);
    if (entry.done) { phase = 'done'; renderTarget(1); await sleep(animated ? 300 : 500); showCard(); return; }
    phase = 'water';
    stage.classList.add('can-water');
    can.style.opacity = 1;
    $('water-hint').hidden = false;
  }

  // ---------------------------------------------------------------- curtains
  let openness = 0;
  function renderCurtains(o) {
    openness = o;
    const sx = 1 - 0.86 * o;
    leftC.style.transform = `scaleX(${sx})`;
    rightC.style.transform = `scaleX(${sx})`;
    leftC.style.setProperty('--gather', o); rightC.style.setProperty('--gather', o);
    curtains.querySelector('.glow').style.opacity = 0.9 - o * 0.6;
  }
  async function openCurtains() {
    if (phase !== 'curtains') return;
    phase = 'opening';
    GardenSound.curtains(true);
    const from = openness;
    await animate(700 * (1 - from) + 200, t => renderCurtains(lerp(from, 1, easeOut(t))));
    curtains.classList.add('gone');
    setTimeout(() => { curtains.hidden = true; }, 900);
    revealGarden(true);
  }
  function setupCurtainDrag() {
    let startX = 0, startOpen = 0, dir = 1, dragging = false;
    curtains.addEventListener('pointerdown', e => {
      if (phase !== 'curtains') return;
      dragging = true; startX = e.clientX; startOpen = openness;
      dir = e.clientX < stage.clientWidth / 2 ? -1 : 1;    // pull the curtain you grabbed toward its side
      curtains.setPointerCapture(e.pointerId);
      curtains.classList.add('dragging');
      $('hint').hidden = true;
    });
    curtains.addEventListener('pointermove', e => {
      if (!dragging) return;
      renderCurtains(clamp(startOpen + dir * (e.clientX - startX) / (stage.clientWidth * 0.42)));
    });
    const up = () => {
      if (!dragging) return;
      dragging = false;
      curtains.classList.remove('dragging');
      if (openness > 0.3) openCurtains();
      else { const from = openness; animate(350, t => renderCurtains(lerp(from, 0, easeOut(t)))); $('hint').hidden = false; }
    };
    curtains.addEventListener('pointerup', up);
    curtains.addEventListener('pointercancel', up);
    window.addEventListener('keydown', e => {
      if (phase === 'curtains' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCurtains(); }
      if (phase === 'water' && e.key === ' ') { e.preventDefault(); startHold(); }
    });
    window.addEventListener('keyup', e => { if (e.key === ' ') endHold(); });
  }

  // ---------------------------------------------------------------- before 6 AM
  function sleepUntilMorning() {
    curtains.classList.add('locked');
    const panel = $('sleep');
    panel.hidden = false;
    $('sleep-text').textContent = toName
      ? `${toName}'s flowers wake up at 6:00 AM. Come back then to open the curtains and water them.`
      : 'It wakes up at 6:00 AM. Come back then to open the curtains and water today\'s flowers.';
    const wake = new Date(); wake.setHours(WAKE_HOUR, 0, 0, 0);
    const tick = () => {
      const ms = wake - new Date();
      if (ms <= 0) { location.reload(); return; }
      const hh = Math.floor(ms / 3.6e6), mm = Math.floor(ms % 3.6e6 / 6e4), ss = Math.floor(ms % 6e4 / 1e3);
      $('countdown').textContent = hh ? `${hh}h ${String(mm).padStart(2, '0')}m` : `${mm}m ${String(ss).padStart(2, '0')}s`;
    };
    tick(); setInterval(tick, 1000);
  }

  // ---------------------------------------------------------------- start
  function init() {
    buildScene();
    target = plants[entry.plant % plants.length];
    plants.forEach(p => { if (p !== target) p.flowers.forEach(f => setBloom(f, p.decoBloom * (0.7 + Math.random() * 0.3))); });
    renderTarget(entry.done ? 1 : entry.p);
    buildCan();
    setupBreeze();
    runBreeze();
    sizeCanvas();
    applyCam(overviewCam());

    stage.addEventListener('pointerdown', e => { if (phase === 'water') { e.preventDefault(); stage.setPointerCapture(e.pointerId); startHold(e); } });
    stage.addEventListener('pointerup', endHold);
    stage.addEventListener('pointercancel', endHold);
    stage.addEventListener('contextmenu', e => { if (phase === 'water') e.preventDefault(); });
    window.addEventListener('blur', endHold);
    window.addEventListener('resize', () => {
      sizeCanvas();
      if (phase === 'curtains' || phase === 'opening') applyCam(overviewCam());
      else if (target) { applyCam(plantCam(target)); placeCan(target); }
    });

    if (entry.done) {                         // already bloomed today: curtains stay open all day
      curtains.hidden = true;
      GardenSound.curtains(false);
      revealGarden(false);
      return;
    }
    if (new Date().getHours() < WAKE_HOUR) { sleepUntilMorning(); return; }
    setupCurtainDrag();
    $('hint').hidden = false;
  }
  init();
})();
