// Greet: morning garden sounds, all made with Web Audio (no sound files). Birdsong and a light breeze are muffled
// behind the curtains and open up when they part; effects for the curtains, watering, the bloom and swiped gusts.
// Browsers only allow sound after a tap or key press, so everything starts on the first one. The 🔊 button mutes
// (remembered on this device, shared with the night page).
window.GardenSound = (() => {
  'use strict';
  const KEY = 'greet.sound';
  const btn = document.getElementById('sound-btn');
  let on = localStorage.getItem(KEY) !== '0';
  let ac = null, master, muffle, amb, noise, outside = false, water = null;
  const now = () => ac.currentTime;
  const R = Math.random;

  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    master = ac.createGain(); master.gain.value = on ? 1 : 0; master.connect(ac.destination);
    muffle = ac.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = outside ? 14000 : 700; muffle.connect(master);
    amb = ac.createGain(); amb.gain.value = 0; amb.connect(muffle);
    amb.gain.setTargetAtTime(outside ? 1 : 0.5, now(), 1.5);   // fade in
    // light breeze: soft noise whose loudness drifts slowly
    const src = ac.createBufferSource(); src.buffer = noise; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const wg = ac.createGain(); wg.gain.value = 0.035;
    const lfo = ac.createOscillator(), depth = ac.createGain();
    lfo.frequency.value = 0.09; depth.gain.value = 0.025;
    lfo.connect(depth).connect(wg.gain); lfo.start();
    src.connect(lp).connect(wg).connect(amb); src.start();
    birds();
  }

  // birdsong: a few made-up calls (quick chirps, a two-note whistle, a trill) from random spots, now and then
  function note(out, t, f0, f1, dur, vol) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.2); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  const CALLS = [
    (out, t) => { const n = 2 + Math.floor(R() * 3), f = 2800 + R() * 900; for (let k = 0; k < n; k++) note(out, t + k * 0.11, f, f * 1.35, 0.06, 0.04); },
    (out, t) => { const f = 2600 + R() * 600; note(out, t, f, f * 1.08, 0.22, 0.035); note(out, t + 0.28, f * 0.82, f * 0.7, 0.3, 0.03); },
    (out, t) => { const f = 3800 + R() * 800; for (let k = 0; k < 8; k++) note(out, t + k * 0.04, f, f * 0.9, 0.03, 0.022); },
  ];
  function birds() {
    const sing = () => {
      if (!document.hidden) {
        const out = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
        if (out.pan) out.pan.value = R() * 1.6 - 0.8;
        out.connect(amb);
        CALLS[Math.floor(R() * CALLS.length)](out, now() + 0.05);
      }
      setTimeout(sing, 1200 + R() * 3500);
    };
    setTimeout(sing, 600);
  }

  function bell(freq, when = 0, vol = 0.1, len = 1.6) {
    if (!ac) return;
    const t = now() + when;
    [[1, 1], [2.76, 0.25], [5.4, 0.08]].forEach(([m, a]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = freq * m;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * a, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len / Math.sqrt(m));
      o.connect(g).connect(master); o.start(t); o.stop(t + len);
    });
  }
  function whoosh(dur, f0, f1, vol, q = 1) {
    if (!ac) return;
    const t = now(), s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true;
    bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp).connect(g).connect(master); s.start(t, R()); s.stop(t + dur + 0.05);
  }

  function render() {
    if (!btn) return;
    btn.textContent = on ? '🔊' : '🔇';
    btn.setAttribute('aria-label', on ? 'Mute sounds' : 'Turn sounds on');
  }
  if (btn) {
    btn.addEventListener('pointerdown', e => e.stopPropagation());   // not a curtain drag, watering or swipe
    btn.addEventListener('click', e => {
      e.stopPropagation();
      on = !on; localStorage.setItem(KEY, on ? '1' : '0'); render();
      start(); master.gain.setTargetAtTime(on ? 1 : 0, now(), 0.15);
    });
  }
  render();
  document.addEventListener('pointerdown', start, true);
  document.addEventListener('keydown', start, true);

  return {
    curtains(animated) {   // the garden opens up; fabric swish only when they really part
      outside = true;
      if (animated) whoosh(1.0, 700, 1600, 0.18, 0.6);
      if (ac) { muffle.frequency.setTargetAtTime(14000, now() + 0.2, 0.5); amb.gain.setTargetAtTime(1, now(), 0.5); }
    },
    waterStart() {         // a soft stream plus little droplet plinks, until waterStop()
      if (!ac || water) return;
      const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noise; s.loop = true; bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 0.7;
      g.gain.value = 0.0001; g.gain.setTargetAtTime(0.1, now(), 0.08);
      s.connect(bp).connect(g).connect(master); s.start();
      const drip = () => {
        if (!water) return;
        const o = ac.createOscillator(), dg = ac.createGain(), t = now(), f = 1100 + R() * 1300;
        o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.05);
        dg.gain.setValueAtTime(0.025, t); dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        o.connect(dg).connect(master); o.start(t); o.stop(t + 0.08);
        water.timer = setTimeout(drip, 60 + R() * 110);
      };
      water = { s, g }; drip();
    },
    waterStop() {
      if (!water) return;
      clearTimeout(water.timer);
      water.g.gain.setTargetAtTime(0.0001, now(), 0.08); water.s.stop(now() + 0.4);
      water = null;
    },
    bloom() { [659.25, 783.99, 987.77, 1318.5, 1567.98].forEach((f, k) => bell(f, k * 0.12, 0.07, 2.2)); },
    pollen() {             // a soft sparkle: three quick high notes
      const P = [1318.5, 1567.98, 1760, 2093, 2349.3];
      for (let k = 0; k < 3; k++) bell(P[Math.floor(R() * P.length)], k * 0.07, 0.035, 1.1);
      whoosh(0.8, 3000, 6000, 0.02, 2);
    },
    gust(strength) {       // wind rush, plus a brighter rustle of leaves
      whoosh(1.3, 350, 1100, 0.12 + 0.12 * strength, 0.7);
      whoosh(1.0, 2600, 4200, 0.03 + 0.04 * strength, 1.5);
    },
  };
})();
