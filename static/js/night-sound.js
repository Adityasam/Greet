// Greet: night sounds, all made with Web Audio (no sound files). Outdoor ambience (wind + two crickets) is muffled
// behind the closed door and opens up when it slides; small effects mark each step. Browsers only allow sound after
// a tap or key press, so everything starts on the first one. The 🔊 button mutes (remembered on this device).
window.NightSound = (() => {
  'use strict';
  const KEY = 'greet.sound';
  const btn = document.getElementById('sound-btn');
  let on = localStorage.getItem(KEY) !== '0';
  let ac = null, master, muffle, amb, noise, wind = 0.5, outside = false, ducked = false;
  const now = () => ac.currentTime;
  const ambLevel = () => (ducked ? 0 : outside ? 1 : 0.6);

  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    master = ac.createGain(); master.gain.value = on ? 1 : 0; master.connect(ac.destination);
    muffle = ac.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = outside ? 12000 : 500; muffle.connect(master);
    amb = ac.createGain(); amb.gain.value = 0; amb.connect(muffle);
    amb.gain.setTargetAtTime(ambLevel(), now(), 1.5);   // fade in
    // wind: looping noise through a low band, its loudness slowly rising and falling (windier nights: louder, brighter)
    const src = ac.createBufferSource(); src.buffer = noise; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 350 + wind * 500;
    const wg = ac.createGain(); wg.gain.value = 0.05 + wind * 0.1;
    const lfo = ac.createOscillator(), depth = ac.createGain();
    lfo.frequency.value = 0.07 + wind * 0.1; depth.gain.value = wg.gain.value * 0.7;
    lfo.connect(depth).connect(wg.gain); lfo.start();
    src.connect(lp).connect(wg).connect(amb); src.start();
    cricket(-0.6, 4300); cricket(0.5, 4750);
  }

  // a cricket: short trains of 3-4 high pulses every second or so
  function cricket(pan, freq) {
    const out = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
    if (out.pan) out.pan.value = pan;
    out.connect(amb);
    const chirp = () => {
      if (!document.hidden) {
        const t = now() + 0.05, o = ac.createOscillator(), g = ac.createGain(), n = 3 + Math.floor(Math.random() * 2);
        o.frequency.value = freq; g.gain.value = 0; o.connect(g).connect(out);
        for (let k = 0; k < n; k++) {
          const s = t + k * 0.045;
          g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.03, s + 0.008); g.gain.linearRampToValueAtTime(0, s + 0.03);
        }
        o.start(t); o.stop(t + n * 0.045 + 0.05);
      }
      setTimeout(chirp, 700 + Math.random() * 900);
    };
    setTimeout(chirp, Math.random() * 1000);
  }

  // soft bell: a sine with two faint overtones, fading out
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
  // breathy noise sweeping from f0 to f1 (door slide, lantern lift, candle puff, shooting star)
  function whoosh(dur, f0, f1, vol, q = 1) {
    if (!ac) return;
    const t = now(), s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true;
    bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  function render() {
    if (!btn) return;
    btn.textContent = on ? '🔊' : '🔇';
    btn.setAttribute('aria-label', on ? 'Mute sounds' : 'Turn sounds on');
  }
  if (btn) btn.addEventListener('click', e => {
    e.stopPropagation();
    on = !on; localStorage.setItem(KEY, on ? '1' : '0'); render();
    start(); master.gain.setTargetAtTime(on ? 1 : 0, now(), 0.15);
  });
  render();
  document.addEventListener('pointerdown', start, true);
  document.addEventListener('keydown', start, true);

  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];   // C major pentatonic, rising per firefly
  return {
    setWind(w) { wind = w; },
    door(animated) {   // outside sounds open up; whoosh only when it really slides
      outside = true;
      if (animated) whoosh(1.1, 250, 900, 0.25, 0.7);
      if (ac) { muffle.frequency.setTargetAtTime(12000, now() + 0.2, 0.5); amb.gain.setTargetAtTime(ambLevel(), now(), 0.5); }
    },
    lantern() { whoosh(2.5, 300, 1500, 0.12, 0.5); bell(392, 0.1, 0.07, 3); bell(587.33, 0.35, 0.05, 3); },
    caught(i) { bell(PENTA[i % PENTA.length], 0, 0.09, 1.4); },
    done() { [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => bell(f, k * 0.18, 0.08, 2.5)); },
    puff() { whoosh(0.5, 900, 300, 0.35, 0.6); },
    star() { whoosh(0.9, 3000, 7000, 0.03, 4); },
    // silence the ambience while the mic listens for a blow (the mic has no echo cancellation)
    duck(d) { ducked = d; if (ac) amb.gain.setTargetAtTime(ambLevel(), now(), 0.3); },
  };
})();
