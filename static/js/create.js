// "Send a good morning": makes a link that works until midnight tonight (this device's local time).
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const SENT = 'greet.sent';
  const load = () => { try { return JSON.parse(localStorage.getItem(SENT)) || []; } catch (e) { return []; } };
  const save = list => { try { localStorage.setItem(SENT, JSON.stringify(list)); } catch (e) { /* private mode */ } };
  const now = () => Date.now() / 1000;

  const fromInput = $('from');
  fromInput.value = localStorage.getItem('greet.from') || '';

  // ---- morning garden or night balcony
  const KIND = {
    morning: { messages: window.GREET_MESSAGES || [], emoji: '☀️', hello: 'Good morning', title: 'Send a good morning 💌',
      lead: 'Plant a little garden for someone. They open the curtains, water the flowers and a warm message blooms. <b>Each link blooms only today.</b>' },
    night: { messages: window.NIGHT_MESSAGES || [], emoji: '🌙', hello: 'Good night', title: 'Send a good night 🌙',
      lead: 'Leave a lantern on a balcony for someone. They slide the door open, set the lantern free, catch fireflies and a gentle message appears. <b>Each link glows only tonight (until 6 AM).</b>' },
  };
  let kind = localStorage.getItem('greet.kind') === 'night' ? 'night' : 'morning';
  let MESSAGES = KIND[kind].messages;

  // ---- the message they'll see: picked here, saved with the link
  let msgId = null;
  function pickMessage() {
    // skip the one on screen and (when possible) ones already sent to someone today
    const used = new Set(load().filter(l => l.expires > now() && (l.kind || 'morning') === kind).map(l => l.msg));
    let options = MESSAGES.map((_, i) => i).filter(i => i !== msgId && !used.has(i));
    if (!options.length) options = MESSAGES.map((_, i) => i).filter(i => i !== msgId);
    return options[Math.floor(Math.random() * options.length)];
  }
  function showMessage(id) {
    const text = $('msg-text');
    text.classList.add('fade');
    setTimeout(() => { msgId = id; text.textContent = MESSAGES[id]; text.classList.remove('fade'); }, msgId === null ? 0 : 180);
  }
  const updateTitle = () => {
    const to = $('to').value.trim(), k = KIND[kind];
    $('msg-title').textContent = to ? `${k.hello}, ${to} ${k.emoji}` : `${k.hello} ${k.emoji}`;
  };
  function setKind(next) {
    kind = next; MESSAGES = KIND[kind].messages; localStorage.setItem('greet.kind', kind);
    document.body.classList.toggle('is-night', kind === 'night');
    document.querySelectorAll('.kinds button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.kind === kind)));
    $('page-title').textContent = KIND[kind].title;
    $('lead').innerHTML = KIND[kind].lead;
    $('go').textContent = kind === 'night' ? "🏮 Create tonight's link" : "🌱 Create today's link";
    msgId = null;
    updateTitle();
    showMessage(pickMessage());
  }
  document.querySelectorAll('.kinds button').forEach(b => b.addEventListener('click', () => { if (b.dataset.kind !== kind) setKind(b.dataset.kind); }));
  $('to').addEventListener('input', updateTitle);
  $('msg-change').addEventListener('click', () => showMessage(pickMessage()));
  setKind(kind);

  const waText = (k, to, url) => k === 'night'
    ? `Good night ${to} 🌙 I left a little lantern on the balcony for you. Slide the door open, set it free and catch some fireflies ✨ ${url}`
    : `Good morning ${to} ☀️ I planted a little garden for you. Open the curtains and water it to see today's message 🌸 ${url}`;
  const untilText = (k, exp) => k === 'night'
    ? `Glows tonight until 6 AM (${new Date(exp * 1000).toLocaleDateString(undefined, { weekday: 'long' })} morning). Opens after 6 PM.`
    : `Blooms until midnight tonight (end of ${new Date(exp * 1000 - 1000).toLocaleDateString(undefined, { weekday: 'long' })}). Make a new one tomorrow.`;

  function showResult(link) {
    const k = link.kind || 'morning', list = KIND[k].messages;
    $('res-to').textContent = `For ${link.to} ${k === 'night' ? '🏮' : '🌷'}`;
    $('res-url').value = link.url;
    $('wa').href = 'https://wa.me/?text=' + encodeURIComponent(waText(k, link.to, link.url));
    $('res-msg').textContent = Number.isInteger(link.msg) && list[link.msg] ? `“${list[link.msg]}”` : '';
    $('res-note').textContent = untilText(k, link.expires);
    $('result').hidden = false;
  }

  async function renderSent() {
    const list = load().filter(l => l.expires > now());   // links that still work today
    save(list);
    const ul = $('sent');
    ul.innerHTML = '';
    $('sent-title').hidden = !list.length;
    if (!list.length) return;
    let status = {};
    try { status = await (await fetch('/api/links/status?ids=' + list.map(l => l.id).join(','))).json(); } catch (e) { /* offline */ }
    list.slice().reverse().forEach(l => {
      const li = document.createElement('li');
      const name = document.createElement('span'); name.className = 'name'; name.textContent = `${l.kind === 'night' ? '🌙' : '☀️'} ${l.to}`;
      const state = document.createElement('span'); state.className = 'state' + (status[l.id] ? ' opened' : '');
      state.textContent = status[l.id] ? 'Opened ✓' : 'Not opened yet';
      const share = document.createElement('button'); share.type = 'button'; share.textContent = 'Share';
      share.onclick = () => showResult(l) || $('result').scrollIntoView({ behavior: 'smooth', block: 'center' });
      li.append(name, state, share);
      ul.appendChild(li);
    });
  }

  $('form').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('err'), go = $('go');
    err.hidden = true;
    const to = $('to').value.trim(), from = fromInput.value.trim();
    if (!to) return;
    // morning links end at midnight; night links at the coming 6 AM
    const end = new Date();
    if (kind === 'night') { if (end.getHours() >= 6) end.setDate(end.getDate() + 1); end.setHours(6, 0, 0, 0); }
    else end.setHours(24, 0, 0, 0);
    go.disabled = true;
    try {
      const res = await fetch('/api/links', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, from, kind, msg: msgId, expires: Math.floor(end.getTime() / 1000) }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong.');
      localStorage.setItem('greet.from', from);
      const list = load(); list.push(data); save(list);
      showResult(data);
      $('to').value = '';
      updateTitle();
      showMessage(pickMessage());   // fresh message for the next person
      renderSent();
    } catch (ex) {
      err.textContent = ex.message || 'Could not create the link. Check your connection.';
      err.hidden = false;
    }
    go.disabled = false;
  });

  $('copy').addEventListener('click', async () => {
    const url = $('res-url').value;
    try { await navigator.clipboard.writeText(url); } catch (e) { $('res-url').select(); document.execCommand('copy'); }
    $('copy').textContent = 'Copied ✓';
    setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1600);
  });

  renderSent();
})();
