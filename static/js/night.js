// Greet: good-night balcony. Slide the door -> release the lantern -> catch fireflies in the jar -> message ->
// blow out the candle. Opens 6 PM - 6 AM local time; progress for the night is kept on this device.
(() => {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const W = 1600, H = 1000;                 // scene units (fills the screen, cropped at the sides on phones)
  const OPEN_HOUR = 18, CLOSE_HOUR = 6;     // the night experience runs 6 PM - 6 AM
  const NEED = 6, SPAWN = 8;                // fireflies to catch / fireflies flying around
  const NO_REPEAT_DAYS = 10;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = id => document.getElementById(id);

  const ds = document.body.dataset;
  const linkId = ds.link || '', toName = ds.to || '', fromName = ds.from || '';
  const linkMsg = ds.msg === '' || ds.msg == null ? null : Number(ds.msg);
  const MESSAGES = window.NIGHT_MESSAGES || [];
  const stage = $('stage'), world = $('world'), fx = $('fx'), ctx = fx.getContext('2d');
  const room = $('room'), glass = room.querySelector('.glass');
  const candle = $('candle'), jar = $('jar');

  // ---------------------------------------------------------------- helpers
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const sleep = ms => new Promise(r => setTimeout(r, reduce ? Math.min(ms, 150) : ms));
  function rng(seed) {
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
      const step = now => { const t = clamp((now - t0) / ms); fn(t); if (t < 1) requestAnimationFrame(step); else done(); };
      requestAnimationFrame(step);
    });
  }

  // ---------------------------------------------------------------- the night's date + storage
  // A night belongs to the evening it started: 1 AM on Wednesday is still Tuesday's night.
  const pad = n => String(n).padStart(2, '0');
  function nightKey(d = new Date()) {
    const x = new Date(d); if (x.getHours() < CLOSE_HOUR) x.setDate(x.getDate() - 1);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  }
  const isNight = (d = new Date()) => d.getHours() >= OPEN_HOUR || d.getHours() < CLOSE_HOUR;
  const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
  const STORE = 'greet.night.v1';
  const tonight = nightKey();
  let store;
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }
  store.history = Array.isArray(store.history) ? store.history : [];
  store.deck = Array.isArray(store.deck) ? store.deck : [];
  if (!store.night || store.night.date !== tonight) store.night = { date: tonight, entries: {} };
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* private mode */ } };

  function remember(id) {
    store.history.push({ id, date: tonight });
    store.history = store.history.filter(h => daysBetween(h.date, tonight) < 60);
    return id;
  }
  function pickMessage() {
    const recent = new Set(store.history.filter(h => daysBetween(h.date, tonight) < NO_REPEAT_DAYS).map(h => h.id));
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    for (let round = 0; round < 2; round++) {
      while (store.deck.length) { const id = store.deck.pop(); if (id < MESSAGES.length && !recent.has(id)) return remember(id); }
      store.deck = shuffle(MESSAGES.map((_, i) => i).filter(i => !recent.has(i)));
    }
    return remember(Math.floor(Math.random() * MESSAGES.length));
  }
  const key = 'n:' + linkId;
  const entry = store.night.entries[key] || (store.night.entries[key] = {
    msg: Number.isInteger(linkMsg) && linkMsg >= 0 && linkMsg < MESSAGES.length ? remember(linkMsg) : pickMessage(),
    door: false, lantern: false, caught: 0, done: false, blown: false,
  });
  save();

  // ---------------------------------------------------------------- tonight's look
  // Seeded by the night's date + this link: the same on every reopen tonight, a little different every night.
  const hash = str => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const lookRng = rng(hash(tonight + '|' + linkId));
  const pick = arr => arr[Math.floor(lookRng() * arr.length)];
  const SKIES = [   // top -> horizon
    { name: 'navy', stops: ['#141a36', '#232a52', '#3d3462', '#5e4672'] },
    { name: 'indigo plum', stops: ['#17142f', '#2a2050', '#4a2f5e', '#7a4a6e'] },
    { name: 'teal midnight', stops: ['#0f1c2e', '#17304a', '#24485e', '#3f6470'] },
    { name: 'purple rose', stops: ['#1a1433', '#2e2352', '#553a6b', '#8a5577'] },
    { name: 'deep blue', stops: ['#0c1430', '#18275a', '#2c3c78', '#52558a'] },
  ];
  const CANDLES = [   // body, top, drip
    { name: 'cream', c: ['#fbf1df', '#f3e3c7', '#f3e3c7'] }, { name: 'blush pink', c: ['#f8d7de', '#f0c1cb', '#f0c1cb'] },
    { name: 'lavender', c: ['#e3d9f5', '#d2c3ee', '#d2c3ee'] }, { name: 'mint', c: ['#d6efe2', '#bfe3cf', '#bfe3cf'] },
    { name: 'sky blue', c: ['#d8e8f7', '#c2d9f0', '#c2d9f0'] }, { name: 'butter', c: ['#fbf0c6', '#f3e2a3', '#f3e2a3'] },
    { name: 'peach', c: ['#fde0cc', '#f7cbad', '#f7cbad'] },
  ];
  const LEAVES = [['#c9a35a', '#b9874a', '#d8b36a'], ['#7fa86a', '#6b9a5a', '#93b87a'], ['#c97a5a', '#b8664a', '#d99a6a'], ['#a8a05a', '#8f8a4a', '#bdb46a']];
  // real moon phase for tonight: 0 = new, 0.5 = full (synodic month from a known new moon, 2000-01-06 18:14 UTC)
  const moonPhase = (() => {
    const d = new Date(tonight + 'T22:00');
    const p = (((d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % 29.530589 + 29.530589) % 29.530589 / 29.530589;
    return Math.min(0.94, Math.max(0.06, p));   // never fully dark: at least a thin crescent
  })();
  const look = {
    sky: pick(SKIES), candle: pick(CANDLES), leaves: pick(LEAVES),
    clouds: Math.floor(lookRng() * 6),                       // 0 (clear) .. 5 wisps
    wind: 0.15 + lookRng() * 0.85, windDir: lookRng() > 0.5 ? 1 : -1,
    stars: 140 + Math.floor(lookRng() * 120), lanterns: 3 + Math.floor(lookRng() * 6),
    moonPhase, moonX: 860 + lookRng() * 120, moonY: 150 + lookRng() * 80,
  };
  window.__nightLook = { sky: look.sky.name, candle: look.candle.name, clouds: look.clouds, wind: +look.wind.toFixed(2),
    windDir: look.windDir, moonPhase: +look.moonPhase.toFixed(2), stars: look.stars, lanterns: look.lanterns };

  // ---------------------------------------------------------------- the scene
  let lantern, lanternGlow, svgRoot, meteorLayer, leafLayer;
  const clouds = [], leaves = [];
  function buildScene() {
    const svg = svgRoot = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' }, world);
    const defs = el('defs', {}, svg);
    const grad = (id, stops, attrs) => {
      const g = el(attrs && attrs.r ? 'radialGradient' : 'linearGradient', Object.assign({ id }, attrs || { x1: 0, y1: 0, x2: 0, y2: 1 }), defs);
      stops.forEach(([o, c, a]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a == null ? 1 : a }, g));
    };
    const sk = look.sky.stops;
    grad('nsky', [[0, sk[0]], [0.45, sk[1]], [0.75, sk[2]], [1, sk[3]]]);
    grad('meteorR', [[0, '#ffffff', 0], [1, '#fffbe8', 1]], { x1: 0, y1: 0, x2: 1, y2: 0 });   // bright end leads (moving right)
    grad('meteorL', [[0, '#fffbe8', 1], [1, '#ffffff', 0]], { x1: 0, y1: 0, x2: 1, y2: 0 });   // ... moving left
    const blur = el('filter', { id: 'soft', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    el('feGaussianBlur', { stdDeviation: 14 }, blur);
    grad('moonglow', [[0, '#fff6dc', 0.55], [0.4, '#f6e7c8', 0.15], [1, '#f6e7c8', 0]], { r: '50%', cx: '50%', cy: '50%' });
    grad('lampglow', [[0, '#ffd8a0', 0.9], [0.35, '#ffb877', 0.35], [1, '#ff9f5a', 0]], { r: '50%', cx: '50%', cy: '50%' });
    grad('paper', [[0, '#ffcf96'], [0.55, '#ffb07a'], [1, '#f08a6a']]);
    grad('deck', [[0, '#3a2e48'], [1, '#2a2034']]);

    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#nsky)' }, svg);
    // stars
    const r = lookRng, stars = el('g', {}, svg);
    for (let i = 0; i < look.stars; i++) {
      const big = r() > 0.92;
      el('circle', { class: 'star', cx: r() * W, cy: r() * 640, r: big ? 2.6 : 0.8 + r() * 1.3, fill: big ? '#fff6d8' : '#e9e6ff',
        style: `animation-duration:${1.5 + r() * 3}s;animation-delay:-${r() * 4}s` }, stars);
    }
    meteorLayer = el('g', {}, svg);   // shooting stars streak behind the moon and hills
    // moon in tonight's real phase: lit limb (half circle) + terminator (half ellipse)
    const mx = look.moonX, my = look.moonY, R = 62, ph = look.moonPhase;
    const lit = (1 - Math.cos(2 * Math.PI * ph)) / 2;            // 0 new .. 1 full
    el('circle', { cx: mx, cy: my, r: 120 + 90 * lit, fill: 'url(#moonglow)', opacity: 0.45 + 0.55 * lit }, svg);
    el('circle', { cx: mx, cy: my, r: R, fill: '#ffffff', opacity: 0.05 }, svg);   // faint dark side
    const k = Math.cos(2 * Math.PI * ph), rx = Math.abs(k) * R, waxing = ph < 0.5;
    const limb = `M${mx},${my - R} A${R},${R} 0 0 ${waxing ? 1 : 0} ${mx},${my + R}`;
    const term = `A${rx},${R} 0 0 ${waxing ? (k > 0 ? 0 : 1) : (k > 0 ? 1 : 0)} ${mx},${my - R}Z`;
    el('path', { d: `${limb} ${term}`, fill: '#fff3d2' }, svg);
    // drifting clouds (how cloudy differs per night)
    for (let i = 0; i < look.clouds; i++) {
      const g = el('g', { filter: 'url(#soft)', opacity: 0.16 + r() * 0.16 }, svg);
      const cy = 90 + r() * 380, s = 0.8 + r() * 1.1;
      [[0, 0, 90], [80, -18, 70], [160, 4, 80], [-70, 10, 60]].forEach(([dx, dy, rr]) =>
        el('ellipse', { cx: dx * s, cy: dy * s, rx: rr * s * 1.5, ry: rr * s * 0.55, fill: '#c9cbe8' }, g));
      clouds.push({ g, x: r() * (W + 600) - 300, y: cy, speed: (6 + r() * 10) * (0.4 + look.wind) });
    }
    // far lanterns drifting up (other people's wishes)
    for (let i = 0; i < look.lanterns; i++) {
      const g = el('g', { class: 'far-lantern', style: `animation-duration:${38 + r() * 30}s;animation-delay:-${r() * 60}s` }, svg);
      const x = 300 + r() * 1000, y = 900 + r() * 200, s = 0.25 + r() * 0.3;
      el('circle', { cx: x, cy: y, r: 40 * s, fill: 'url(#lampglow)' }, g);
      el('path', { d: `M${x - 10 * s},${y - 14 * s} L${x + 10 * s},${y - 14 * s} L${x + 13 * s},${y + 12 * s} L${x - 13 * s},${y + 12 * s}Z`, fill: '#ffbf85', class: 'flicker' }, g);
    }
    // hills with town lights
    el('path', { d: `M0,600 C250,520 480,560 700,590 C950,620 1150,520 1400,550 C1500,560 1560,580 1600,575 L1600,${H} L0,${H}Z`, fill: '#2c2b4f' }, svg);
    for (let i = 0; i < 70; i++) {
      const x = r() * W, y = 600 + r() * 80;
      el('circle', { class: 'star', cx: x, cy: y, r: 1.4 + r() * 1.4, fill: r() > 0.5 ? '#ffd58a' : '#ffe9b8', style: `animation-duration:${2 + r() * 4}s` }, svg);
    }
    el('path', { d: `M0,660 C300,610 600,650 900,640 C1200,630 1400,600 1600,620 L1600,${H} L0,${H}Z`, fill: '#232241' }, svg);
    // tree silhouettes either side
    [[90, 1.2], [230, 0.9], [1390, 1.0], [1520, 1.3]].forEach(([x, s]) => {
      el('rect', { x: x - 8 * s, y: 560, width: 16 * s, height: 200, fill: '#1b1a33' }, svg);
      el('ellipse', { cx: x, cy: 560 - 60 * s, rx: 95 * s, ry: 140 * s, fill: '#1d1c37' }, svg);
    });
    // balcony: deck, railing, pots
    el('rect', { x: 0, y: 790, width: W, height: H - 790, fill: 'url(#deck)' }, svg);
    for (let x = 0; x < W; x += 120) el('line', { x1: x, y1: 790, x2: x - 60, y2: H, stroke: '#241b2e', 'stroke-width': 3 }, svg);
    el('rect', { x: 0, y: 690, width: W, height: 16, rx: 6, fill: '#5a4766' }, svg);
    el('rect', { x: 0, y: 770, width: W, height: 10, fill: '#4b3b57' }, svg);
    for (let x = 20; x < W; x += 46) el('rect', { x, y: 706, width: 9, height: 66, rx: 3, fill: '#4b3b57' }, svg);
    [[470, 1], [1150, 1.1]].forEach(([x, s]) => {
      el('path', { d: `M${x - 34 * s},${690} L${x + 34 * s},${690} L${x + 26 * s},${640} L${x - 26 * s},${640}Z`, fill: '#7a5a5e' }, svg);
      const plant = el('g', { class: 'windsway', style: `--amp:${(2 + look.wind * 7) * look.windDir}deg;animation-duration:${3.2 - look.wind * 1.6}s` }, svg);
      for (let k = 0; k < 7; k++) el('ellipse', { cx: x + (k - 3) * 9 * s, cy: 620 - (k % 3) * 14 * s, rx: 10 * s, ry: 30 * s, fill: '#2f4a3e', transform: `rotate(${(k - 3) * 12} ${x + (k - 3) * 9 * s} ${640})` }, plant);
    });
    // the paper lantern on the railing
    lantern = el('g', {}, svg);
    lanternGlow = el('circle', { cx: 800, cy: 630, r: 150, fill: 'url(#lampglow)', class: 'flicker' }, lantern);
    // sky lantern: rounded paper top, tapering to an open ring at the bottom with the flame inside
    el('path', { d: 'M748,590 C748,548 852,548 852,590 L838,676 Q800,686 762,676Z', fill: 'url(#paper)' }, lantern);
    for (let k = 1; k < 4; k++) {
      const y = 590 + k * 22, inset = k * 3.6;
      el('path', { d: `M${748 + inset},${y} Q800,${y + 8} ${852 - inset},${y}`, stroke: '#e48a6a', 'stroke-width': 2, fill: 'none', opacity: 0.55 }, lantern);
    }
    el('path', { d: 'M800,556 L800,676', stroke: '#e48a6a', 'stroke-width': 1.5, opacity: 0.35 }, lantern);
    el('ellipse', { cx: 800, cy: 677, rx: 39, ry: 7, fill: '#c9775c' }, lantern);
    el('ellipse', { cx: 800, cy: 676, rx: 30, ry: 4.5, fill: '#5a3a3a' }, lantern);
    el('ellipse', { cx: 800, cy: 668, rx: 7, ry: 11, fill: '#fff2c4', class: 'flicker' }, lantern);
    leafLayer = el('g', {}, svg);   // leaves blown across the balcony
  }

  // ---------------------------------------------------------------- living sky: clouds, leaves, shooting stars
  function visibleRangeX() {   // which scene x-range is on screen (the scene is cropped at the sides on tall screens)
    const sw = stage.clientWidth, sh = stage.clientHeight, visW = Math.min(W, H * sw / sh);
    return [W / 2 - visW / 2, W / 2 + visW / 2];
  }
  function spawnLeaf(initial) {
    const [x0, x1] = visibleRangeX(), r = Math.random, dir = look.windDir;
    const g = el('g', {}, leafLayer), size = 8 + r() * 9, col = look.leaves[Math.floor(r() * look.leaves.length)];
    el('path', { d: `M0,${-size} C${size * 0.7},${-size * 0.5} ${size * 0.6},${size * 0.6} 0,${size} C${-size * 0.6},${size * 0.6} ${-size * 0.7},${-size * 0.5} 0,${-size}Z`, fill: col }, g);
    el('path', { d: `M0,${-size} L0,${size}`, stroke: 'rgba(0,0,0,0.25)', 'stroke-width': 1.2 }, g);
    leaves.push({ g, x: initial ? x0 + r() * (x1 - x0) : (dir > 0 ? x0 - 40 : x1 + 40), y: 320 + r() * 600,
      vx: dir * (60 + look.wind * 220) * (0.7 + r() * 0.6), bob: 20 + r() * 40, ph: r() * 6, spin: (r() - 0.5) * 6, rot: r() * 360 });
  }
  function skyLoop(now) {
    const dt = Math.min(0.05, (now - (skyLoop.last || now)) / 1000); skyLoop.last = now;
    clouds.forEach(c => {
      c.x += c.speed * look.windDir * dt;
      if (c.x > W + 400) c.x = -400; if (c.x < -400) c.x = W + 400;
      c.g.setAttribute('transform', `translate(${c.x},${c.y})`);
    });
    const [x0, x1] = visibleRangeX(), t = now / 1000;
    for (let i = leaves.length - 1; i >= 0; i--) {
      const l = leaves[i];
      l.x += l.vx * dt; l.rot += l.spin * 60 * dt;
      const y = l.y + Math.sin(t * 1.7 + l.ph) * l.bob;
      l.g.setAttribute('transform', `translate(${l.x},${y}) rotate(${l.rot}) scale(1,${0.4 + 0.6 * Math.abs(Math.sin(t * 2 + l.ph))})`);
      if (l.x < x0 - 80 || l.x > x1 + 80) { l.g.remove(); leaves.splice(i, 1); }
    }
    const wanted = Math.round(1 + look.wind * 6);               // windier nights carry more leaves
    if (leaves.length < wanted && Math.random() < dt * (0.6 + look.wind)) spawnLeaf(false);
    requestAnimationFrame(skyLoop);
  }
  function shootingStar() {
    NightSound.star();
    const [x0, x1] = visibleRangeX(), r = Math.random, dir = r() > 0.5 ? 1 : -1;
    const sx = x0 + (dir > 0 ? 0.05 : 0.45) * (x1 - x0) + r() * 0.5 * (x1 - x0), sy = 40 + r() * 260;
    const ang = (18 + r() * 22) * Math.PI / 180, dist = 380 + r() * 320, tail = 140 + r() * 90, ms = 750 + r() * 450;
    const dx = Math.cos(ang) * dir, dy = Math.sin(ang);
    const line = el('line', { stroke: `url(#${dir > 0 ? 'meteorR' : 'meteorL'})`, 'stroke-width': 2.6, 'stroke-linecap': 'round' }, meteorLayer);
    const head = el('circle', { r: 2.6, fill: '#fffbe8' }, meteorLayer);
    animate(ms, t => {
      const d = dist * easeOut(t), hx = sx + dx * d, hy = sy + dy * d, tl = tail * Math.min(1, t * 3);
      line.setAttribute('x1', hx - dx * tl); line.setAttribute('y1', hy - dy * tl); line.setAttribute('x2', hx); line.setAttribute('y2', hy);
      head.setAttribute('cx', hx); head.setAttribute('cy', hy);
      const o = t < 0.15 ? t / 0.15 : 1 - Math.max(0, (t - 0.6) / 0.4);
      line.setAttribute('opacity', o); head.setAttribute('opacity', o);
    }).then(() => { line.remove(); head.remove(); });
  }
  function startSky() {
    if (reduce) return;
    for (let i = 0; i < Math.round(look.wind * 4); i++) spawnLeaf(true);
    requestAnimationFrame(skyLoop);
    const next = () => setTimeout(() => { if (!document.hidden) shootingStar(); next(); }, 5000 + Math.random() * 5000);   // every 5-10 s
    next();   // first star also after 5-10 s
  }

  // ---------------------------------------------------------------- effects canvas (smoke, sparkles)
  const parts = [];
  let dpr = 1, fxOn = false;
  function sizeCanvas() { dpr = Math.min(2, window.devicePixelRatio || 1); fx.width = stage.clientWidth * dpr; fx.height = stage.clientHeight * dpr; }
  function runFx() {
    if (fxOn) return;
    fxOn = true;
    let last = performance.now();
    const step = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, fx.width, fx.height);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx += (p.wob || 0) * Math.sin(now / 300 + p.seed) * dt; p.r += (p.grow || 0) * dt;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = clamp(p.life / p.max) * (p.alpha || 1);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, p.c); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (parts.length) requestAnimationFrame(step); else { fxOn = false; ctx.clearRect(0, 0, fx.width, fx.height); }
    };
    requestAnimationFrame(step);
  }
  function sparkle(x, y, n = 10, c = 'rgba(240,255,150,0.9)') {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 90;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 3 + Math.random() * 4, c, life: 0.9, max: 0.9, seed: Math.random() * 9 });
    }
    runFx();
  }

  // ---------------------------------------------------------------- hint helpers
  const show = id => { $(id).hidden = false; };
  const hide = id => { $(id).hidden = true; };

  // ---------------------------------------------------------------- 1. the sliding door
  let slide = 0, phase = 'door';
  function renderDoor(o) { slide = o; glass.style.transform = `translateX(${o * 104}%)`; }
  async function openDoor(animated) {
    phase = 'stepping';
    hide('hint');
    NightSound.door(animated);
    if (animated) {
      const from = slide;
      await animate(650 * (1 - from) + 200, t => renderDoor(lerp(from, 1, easeOut(t))));
      room.classList.add('leaving');
      animate(1500, t => { world.style.transform = `scale(${lerp(1.12, 1, easeInOut(t))})`; });
      await sleep(1300);
    }
    room.hidden = true;
    world.style.transform = 'scale(1)';
    entry.door = true; save();
    readyLantern();
  }
  function setupDoor() {
    let startX = 0, startSlide = 0, dragging = false;
    room.addEventListener('pointerdown', e => {
      if (phase !== 'door') return;
      dragging = true; startX = e.clientX; startSlide = slide;
      room.setPointerCapture(e.pointerId); room.classList.add('dragging'); hide('hint');
    });
    room.addEventListener('pointermove', e => {
      if (!dragging) return;
      renderDoor(clamp(startSlide + (e.clientX - startX) / (stage.clientWidth * 0.6)));
    });
    const up = () => {
      if (!dragging) return;
      dragging = false; room.classList.remove('dragging');
      if (slide > 0.3) openDoor(true);
      else { const from = slide; animate(300, t => renderDoor(lerp(from, 0, easeOut(t)))); show('hint'); }
    };
    room.addEventListener('pointerup', up);
    room.addEventListener('pointercancel', up);
  }

  // ---------------------------------------------------------------- 2. the lantern
  function placeLanternHit() {
    const r = lantern.getBoundingClientRect(), s = stage.getBoundingClientRect(), hit = $('lantern-hit');
    const size = Math.max(90, r.width * 0.9);
    Object.assign(hit.style, { left: `${r.left - s.left + r.width / 2 - size / 2}px`, top: `${r.top - s.top + r.height / 2 - size / 2}px`, width: `${size}px`, height: `${size}px` });
  }
  function readyLantern() {
    if (entry.lantern) { lantern.style.display = 'none'; startFireflies(); return; }
    phase = 'lantern';
    placeLanternHit();
    show('lantern-hit'); show('lantern-hint');
  }
  async function releaseLantern() {
    if (phase !== 'lantern') return;
    phase = 'rising';
    hide('lantern-hit'); hide('lantern-hint');
    if (navigator.vibrate) navigator.vibrate(15);
    NightSound.lantern();
    entry.lantern = true; save();
    const sway = look.windDir;
    animate(11000, t => {
      const y = -lerp(0, 1150, easeInOut(t) * 0.6 + t * 0.4), x = Math.sin(t * Math.PI * 3) * 40 * sway + t * (60 + look.wind * 260) * sway, s = lerp(1, 0.35, t);
      lantern.setAttribute('transform', `translate(${800 + x},${630 + y}) scale(${s}) translate(-800,-630)`);
      lantern.style.opacity = t > 0.85 ? (1 - t) / 0.15 : 1;
    }).then(() => { lantern.style.display = 'none'; });
    await sleep(2200);
    startFireflies();
  }

  // ---------------------------------------------------------------- 3. fireflies and the jar
  const flies = [];
  function jarMouth() { const r = jar.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { x: r.left - s.left + r.width / 2, y: r.top - s.top + 22 }; }
  function addJarBug(i) {
    const g = $('jar-bugs'), rr = rng(300 + i);
    el('circle', { cx: 36 + rr() * 48, cy: 62 + rr() * 70, r: 3.2, fill: '#fbffc8', style: `filter: drop-shadow(0 0 4px #e8ff7a);animation-delay:-${rr() * 2}s` }, g);
    jar.querySelector('.jar-glow').style.opacity = clamp(entry.caught / NEED) * 0.95;
    $('jar-count').textContent = `${Math.min(entry.caught, NEED)} / ${NEED}`;
    $('catch-count').textContent = `${Math.min(entry.caught, NEED)} / ${NEED}`;
  }
  async function startFireflies() {
    phase = 'catch';
    jar.hidden = false; jar.classList.add('enter');
    requestAnimationFrame(() => requestAnimationFrame(() => jar.classList.remove('enter')));
    for (let i = 0; i < entry.caught; i++) addJarBug(i);
    $('jar-count').textContent = `${entry.caught} / ${NEED}`;
    if (entry.caught >= NEED) { finish(false); return; }
    $('catch-count').textContent = `${entry.caught} / ${NEED}`;
    show('catch-hint');
    const box = document.getElementById('fireflies');
    const toSpawn = SPAWN - entry.caught;
    for (let i = 0; i < toSpawn; i++) {
      const d = document.createElement('div');
      d.className = 'ff';
      d.setAttribute('role', 'button'); d.setAttribute('aria-label', 'Catch firefly');
      const f = { d, bx: 0.12 + Math.random() * 0.76, by: 0.14 + Math.random() * 0.46, ax: 0.05 + Math.random() * 0.07, ay: 0.04 + Math.random() * 0.06,
        sx: 0.15 + Math.random() * 0.25, sy: 0.12 + Math.random() * 0.22, p: Math.random() * 10, caught: false, x: 0, y: 0 };
      d.style.opacity = 0; d.style.transition = 'opacity 1.2s';
      d.addEventListener('pointerdown', e => { e.preventDefault(); catchFly(f); });
      box.appendChild(d); flies.push(f);
      setTimeout(() => { d.style.opacity = 1; }, 200 + i * 260);
    }
    requestAnimationFrame(flyLoop);
  }
  function flyLoop(now) {
    const w = stage.clientWidth, h = stage.clientHeight, t = now / 1000;
    flies.forEach(f => {
      if (f.caught) return;
      f.x = w * (f.bx + Math.sin(t * f.sx + f.p) * f.ax + Math.sin(t * f.sx * 2.3 + f.p * 1.7) * f.ax * 0.4);
      f.y = h * (f.by + Math.cos(t * f.sy + f.p * 1.3) * f.ay + Math.sin(t * f.sy * 1.9 + f.p) * f.ay * 0.5);
      f.d.style.transform = `translate(${f.x}px,${f.y}px)`;
    });
    if (flies.some(f => !f.caught) && phase !== 'gone') requestAnimationFrame(flyLoop);
  }
  async function catchFly(f) {
    if (f.caught || phase !== 'catch') return;
    f.caught = true; f.d.classList.add('caught');
    if (navigator.vibrate) navigator.vibrate(12);
    NightSound.caught(entry.caught);
    sparkle(f.x, f.y, 8);
    const from = { x: f.x, y: f.y }, to = jarMouth(), lift = Math.min(from.y, to.y) - 80;
    await animate(750, t => {
      const k = easeInOut(t), x = lerp(from.x, to.x, k), y = (1 - k) * (1 - k) * from.y + 2 * (1 - k) * k * lift + k * k * to.y;
      f.d.style.transform = `translate(${x}px,${y}px) scale(${lerp(1, 0.6, k)})`;
    });
    f.d.remove();
    entry.caught += 1; save();
    addJarBug(entry.caught);
    sparkle(to.x, to.y + 30, 6);
    if (entry.caught >= NEED) {
      phase = 'gone';
      hide('catch-hint');
      flies.filter(x => !x.caught).forEach(x => { x.d.style.opacity = 0; setTimeout(() => x.d.remove(), 1300); });
      await sleep(900);
      finish(true);
    }
  }

  // ---------------------------------------------------------------- 4. message, 5. candle
  function showCard() {
    const d = new Date();
    $('card-date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    $('card-title').textContent = toName ? `Good night, ${toName} 🌙` : 'Good night 🌙';
    $('card-message').textContent = MESSAGES[entry.msg] || MESSAGES[0];
    if (fromName) { $('card-from').textContent = `— with love, ${fromName}`; $('card-from').hidden = false; }
    const card = $('card');
    card.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('show')));
  }
  async function finish(animated) {
    phase = 'message';
    entry.done = true; save();
    jar.querySelector('.jar-glow').style.opacity = 1;
    if (animated) { const m = jarMouth(); sparkle(m.x, m.y + 40, 20); if (navigator.vibrate) navigator.vibrate([20, 60, 30]); NightSound.done(); }
    showCard();
    if (entry.blown) { blowOut(false); return; }
    await sleep(animated ? 1800 : 600);
    phase = 'candle';
    show('blow-hint');
    if (micAllowed) startListening();   // permission was given on load: just blow
    else blowHint('Tap 🎤 and allow the microphone, then blow out the candle 🕯️');
  }

  let micStop = null;
  async function blowOut(animated) {
    if (animated && phase !== 'candle') return;
    phase = 'blown';
    if (micStop) micStop();
    hide('blow-hint');
    candle.classList.add('out');
    entry.blown = true; save();
    if (animated) {
      if (navigator.vibrate) navigator.vibrate(25);
      NightSound.puff();
      const r = candle.getBoundingClientRect(), s = stage.getBoundingClientRect(), x = r.left - s.left + r.width / 2, y = r.top - s.top + 30;
      for (let i = 0; i < 26; i++) {
        setTimeout(() => {
          parts.push({ x: x + (Math.random() - 0.5) * 4, y, vx: (Math.random() - 0.5) * 10, vy: -40 - Math.random() * 30, wob: 40, seed: Math.random() * 9,
            r: 5 + Math.random() * 4, grow: 9, c: 'rgba(225,220,235,0.55)', life: 2.4, max: 2.4, alpha: 0.8 });
          runFx();
        }, i * 70);
      }
    }
    // lights out: the whole balcony sinks into the night (night.css: body.lights-out); instant when reopening
    if (!animated) document.body.classList.add('no-fade');
    document.body.classList.add('lights-out');
    await sleep(animated ? 900 : 0);
    const dreams = $('card-dreams'); dreams.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => dreams.classList.add('show')));
  }
  // the candle only goes out by really blowing into the microphone (no tap / swipe / key)
  function setupCandle() {
    $('mic-btn').addEventListener('click', e => { e.stopPropagation(); if (phase === 'candle') startListening(); });
  }
  function blowHint(text) { $('blow-text').textContent = text; }

  // ---------------------------------------------------------------- microphone ("blow out the candle")
  // Permission is asked when the page opens; the mic is released right away and only switched on again
  // while the candle is waiting to be blown out (then off again after it goes out or 45 s).
  const MIC = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
  let micAllowed = false;
  async function askMicPermission() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { micUnavailable(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC);
      stream.getTracks().forEach(t => t.stop());
      micAllowed = true;
      if (phase === 'candle') startListening();
    } catch (err) {
      micAllowed = false;            // refused for now: the 🎤 button at the candle asks again
    }
  }
  function micUnavailable() {
    $('mic-btn').hidden = true;
    blowHint('This browser has no microphone access, so the candle will keep glowing for you 🕯️');
  }
  async function startListening() {
    if (micStop || phase !== 'candle') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { micUnavailable(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC);
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') await ac.resume().catch(() => {});
      const an = ac.createAnalyser(); an.fftSize = 512;
      ac.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      let loud = 0, stopped = false;
      $('mic-btn').classList.add('listening');
      micAllowed = true;
      NightSound.duck(true);
      blowHint('Blow into your mic to put out the candle 🕯️');
      micStop = () => { stopped = true; stream.getTracks().forEach(t => t.stop()); ac.close(); $('mic-btn').classList.remove('listening'); micStop = null; NightSound.duck(false); };
      const listen = () => {
        if (stopped) return;
        an.getByteFrequencyData(buf);
        let low = 0; for (let i = 1; i < 24; i++) low += buf[i];          // blowing = strong low-frequency rumble
        low /= 23;
        loud = low > 150 ? loud + 1 : Math.max(0, loud - 1);
        if (loud > 8) { blowOut(true); return; }
        requestAnimationFrame(listen);
      };
      listen();
      setTimeout(() => { if (micStop) { micStop(); blowHint('Tap 🎤 and blow to put out the candle 🕯️'); } }, 45000);
    } catch (err) {
      micAllowed = false;
      blowHint(err && err.name === 'NotAllowedError'
        ? 'The microphone is blocked. Allow it for this site in your browser settings, then tap 🎤 and blow 🕯️'
        : 'No microphone found. Connect one, then tap 🎤 and blow 🕯️');
    }
  }

  // ---------------------------------------------------------------- before 6 PM
  function waitForNight() {
    room.classList.add('locked');
    show('wait');
    $('wait-text').textContent = toName
      ? `${toName}'s night sky opens at 6:00 PM. Come back after sunset to step out onto the balcony.`
      : 'This little night sky opens at 6:00 PM. Come back after sunset.';
    const open = new Date(); open.setHours(OPEN_HOUR, 0, 0, 0);
    const tick = () => {
      const ms = open - new Date();
      if (ms <= 0) { location.reload(); return; }
      const hh = Math.floor(ms / 3.6e6), mm = Math.floor(ms % 3.6e6 / 6e4), ss = Math.floor(ms % 6e4 / 1e3);
      $('countdown').textContent = hh ? `${hh}h ${pad(mm)}m` : `${mm}m ${pad(ss)}s`;
    };
    tick(); setInterval(tick, 1000);
  }

  // ---------------------------------------------------------------- start
  function dressCandle() {
    const [body, top, drip] = look.candle.c;
    candle.querySelector('.c-body').setAttribute('fill', body);
    candle.querySelector('.c-top').setAttribute('fill', top);
    candle.querySelector('.c-drip').setAttribute('stroke', drip);
    candle.style.setProperty('--lean', `${look.windDir * look.wind * 7}deg`);
  }

  function init() {
    NightSound.setWind(look.wind);
    buildScene();
    dressCandle();
    startSky();
    sizeCanvas();
    setupCandle();
    $('lantern-hit').addEventListener('click', releaseLantern);
    let swipeY = null;
    stage.addEventListener('pointerdown', e => { if (phase === 'lantern') swipeY = e.clientY; });
    stage.addEventListener('pointerup', e => { if (phase === 'lantern' && swipeY !== null && swipeY - e.clientY > 60) releaseLantern(); swipeY = null; });
    window.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (phase === 'door') { e.preventDefault(); openDoor(true); }
      else if (phase === 'lantern') { e.preventDefault(); releaseLantern(); }
      else if (phase === 'catch') { const f = flies.find(x => !x.caught); if (f) { e.preventDefault(); catchFly(f); } }
    });
    window.addEventListener('resize', () => { sizeCanvas(); if (phase === 'lantern') placeLanternHit(); });

    if (!isNight() && !entry.door && !entry.done) { waitForNight(); return; }
    if (!entry.blown) askMicPermission();
    if (entry.done || entry.door) { NightSound.door(false); room.hidden = true; readyLantern(); if (entry.done) phase = 'done'; return; }
    setupDoor();
    show('hint');
  }
  init();
})();
