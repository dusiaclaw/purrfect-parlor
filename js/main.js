// Purrfect Parlor app: screens, game flow, computer turns and online play.
import { TREATS, ALL_TOKENS, CARDS, PATRONS, TREAT_NAMES, MAX_TOKENS, MAX_RESERVED, WIN_POINTS,
  newGame, apply, current, points, tokenCount, canAfford, checkTake, eligiblePatrons } from './rules.js';
import { chooseAction } from './ai.js';
import { esc, AVATARS, icon, backArt, cardHTML, patronHTML, oppHTML, meHTML, payHTML, describeAction, tokenImg, costChips } from './view.js';
import { play, setSound, unlock } from './sound.js';
import { recordGame, loadHof, resetHof, scoreRaceSVG, wireScoreRace, legendHTML, statsTableHTML, highlights, hofRecordsHTML, hofTotalsHTML, recentSVG, wireRecent, recentListHTML } from './stats.js';
import { hostRoom, joinRoom, normalizeCode } from './net/peer.js';
import { createOffer, answerOffer } from './net/manual.js';
import { drawQR, scanQR, stopScan } from './net/qrcodes.js';

const VERSION = '1.3.2';
const $app = document.getElementById('app');
const $modal = document.getElementById('modal-root');
const $toast = document.getElementById('toast');
const CPU_NAMES = ['Miso', 'Tofu', 'Mochi', 'Biscuit', 'Noodle', 'Pickles'];
const THEME_COLORS = { pastel: '#FFF1F5', cozy: '#6B4226', bold: '#FFD23F' };
const SPEED = { slow: 1600, normal: 950, fast: 450 };

// ---------- settings ----------
const defaults = { theme: 'pastel', palette: 'classic', name: '', avatar: 'av-grey', sound: true, speed: 'normal' };
const PALETTES = [['classic', 'Classic'], ['rose', 'Rose'], ['peach', 'Peach'], ['mint', 'Mint'], ['sky', 'Sky'], ['lavender', 'Lavender']];
let settings = { ...defaults, ...load('pp-settings', {}) };
function load(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (_) { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }
function saveSettings() { save('pp-settings', settings); applySettings(); }
function applySettings() {
  document.body.dataset.theme = settings.theme;
  document.body.dataset.palette = settings.palette || 'classic';
  const cs = getComputedStyle(document.body);
  const top = settings.theme === 'cozy' ? cs.getPropertyValue('--head-bg') : cs.getPropertyValue('--bg');
  document.querySelector('meta[name=theme-color]').setAttribute('content', top.trim() || THEME_COLORS[settings.theme]);
  setSound(settings.sound);
}
const myName = () => (settings.name || '').trim().slice(0, 14) || 'You';

// ---------- session ----------
// mode: 'local' | 'host' | 'guest'
let S = null;            // game state
let mode = null;
let mySeat = 0;          // host/guest: my seat; local: last human seat shown
let pick = {};           // token selection
let prevMarket = new Set();
let cpuTimer = 0;
let recaps = {};          // seat -> moves by others since that seat's last turn
let net = null;          // host: { room, links: Map(seat->link), pending:[], seats } guest: { link, seats }

function toast(msg, ms = 2200) {
  if (!msg) return;
  $toast.textContent = msg; $toast.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('show'), ms);
}
function closeModal() { stopScan(); $modal.innerHTML = ''; }
function modal(html, onClick, { dismiss = true, tapAnywhere = false } = {}) {
  $modal.innerHTML = `<div class="scrim"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  const scrim = $modal.firstElementChild;
  scrim.addEventListener('click', e => {
    if ((e.target === scrim && dismiss) || tapAnywhere) { closeModal(); return; }
    const b = e.target.closest('[data-act]');
    if (b && onClick) onClick(b.dataset.act, b, e);
  });
  const f = $modal.querySelector('button, input'); if (f) f.focus({ preventScroll: true });
  return $modal.querySelector('.sheet');
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $modal.innerHTML && !$modal.querySelector('[data-locked]')) closeModal(); });

// ---------- screens ----------
function screen(html, handlers = {}) {
  closeModal();
  $toast.classList.remove('show');
  $app.innerHTML = html;
  $app.onclick = e => { const b = e.target.closest('[data-go]'); if (b && handlers[b.dataset.go]) { play('tap'); handlers[b.dataset.go](b, e); } };
  window.scrollTo(0, 0);
  const h = $app.querySelector('h1, h2'); if (h) { h.setAttribute('tabindex', '-1'); }
}

function menu() {
  leaveNet();
  const saved = load('pp-save', null);
  const canContinue = saved && saved.phase !== 'over';
  screen(`<main class="screen">
    <div class="hero"><img src="${icon('mascot')}" alt=""><h1>Purrfect Parlor</h1><p>Collect treats, adopt cats, charm visitors.</p></div>
    <div class="menu">
      ${canContinue ? `<button class="btn primary" data-go="cont">Continue game</button>` : ''}
      <button class="btn ${canContinue ? '' : 'primary'}" data-go="local">Play on this phone</button>
      <button class="btn" data-go="host">Host online game</button>
      <button class="btn" data-go="join">Join online game</button>
      <button class="btn" data-go="hof">Hall of fame</button>
      <div class="row"><button class="btn grow" data-go="rules">How to play</button><button class="btn grow" data-go="settings">Settings</button></div>
    </div>
    <p class="note" style="text-align:center">v${VERSION}</p>
  </main>`, {
    cont: () => { mode = 'local'; S = saved; mySeat = S.players.findIndex(p => p.kind === 'human'); startGameView(); },
    local: localSetup, host: hostSetup, join: joinScreen, rules: rulesScreen, settings: () => settingsScreen(menu), hof: () => hofScreen('records'),
  });
}

// ----- settings -----
function settingsScreen(back) {
  const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button type="button" data-go="set" data-k="${key}" data-v="${v}" aria-pressed="${String(settings[key]) === String(v)}">${l}</button>`).join('')}</div>`;
  screen(`<main class="screen">
    <div class="row"><button class="linkbtn back" data-go="back">‹ Back</button><h2>Settings</h2></div>
    <div class="panel" style="display:flex;flex-direction:column;gap:10px">
      <label class="field">Your name<input type="text" id="name" maxlength="14" value="${esc(settings.name)}" placeholder="You" autocomplete="nickname"></label>
      <div class="field"><span>Your cat</span><div class="avatars">${AVATARS.map(a => `<button type="button" data-go="set" data-k="avatar" data-v="${a}" aria-pressed="${settings.avatar === a}" aria-label="${a.slice(3)} cat"><img src="${icon(a)}" alt=""></button>`).join('')}</div></div>
      <div class="field"><span>Style</span>${seg('theme', [['pastel', 'Cute pastel'], ['cozy', 'Cozy caf\u00e9'], ['bold', 'Bold']])}</div>
      <div class="field"><span>Colour palette</span><div class="swatches" role="group">${PALETTES.map(([v, l]) => `<button type="button" class="swatch" data-go="set" data-k="palette" data-v="${v}" data-p="${v}" aria-pressed="${(settings.palette || 'classic') === v}"><span class="dot" aria-hidden="true"></span>${l}</button>`).join('')}</div></div>
      <div class="field"><span>Computer speed</span>${seg('speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']])}</div>
      <div class="field"><span>Sound</span>${seg('sound', [['true', 'On'], ['false', 'Off']])}</div>
    </div>
    <div class="panel" style="display:flex;flex-direction:column;gap:8px">
      <h3 style="font-size:20px">Install the game</h3>
      ${isInstalled() ? `<p class="note">Purrfect Parlor is installed on this device. Open it from your home screen.</p>`
        : `<p class="note">Add Purrfect Parlor to your home screen. It opens full screen and works without internet.</p>
           <button class="btn primary" data-go="install">Install game</button>`}
    </div>
  </main>`, {
    install: () => installGame(() => settingsScreen(back)),
    back: () => { settings.name = $app.querySelector('#name').value; saveSettings(); back(); },
    set: b => {
      settings.name = $app.querySelector('#name').value;
      const v = b.dataset.v; settings[b.dataset.k] = v === 'true' ? true : v === 'false' ? false : v;
      saveSettings(); settingsScreen(back);
    },
  });
}

// ----- rules -----
function rulesScreen() {
  const chip = t => tokenImg(t).replace('class="tok', 'style="width:26px;height:26px;display:inline-flex;vertical-align:middle" class="tok');
  const sec = (title, body, open) => `<details name="rules" ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  screen(`<main class="screen fit">
    <button class="linkbtn back" data-go="back">‹ Back</button>
    <h2>How to play</h2>
    <div class="panel rules">
      ${sec('Goal', `<p>Run the coziest cat caf\u00e9 in town. The first player to reach <b>${WIN_POINTS} points</b> triggers the last round. Then the highest score wins (fewest cards breaks ties).</p>`, true)}
      ${sec('Treats', `<p>${TREATS.map(chip).join(' ')} Fish, yarn, catnip, milk and toy mice.</p><p>${chip('gold')} Golden stars are wild.</p>`)}
      ${sec('Your turn', `<ul>
        <li><b>Take treats:</b> 3 different kinds, or 2 of one kind if at least 4 are in that pile.</li>
        <li><b>Reserve a card:</b> keep it (up to ${MAX_RESERVED}) and get a golden star. You can reserve the top of a deck unseen.</li>
        <li><b>Adopt a card:</b> pay its cost (bottom-left).</li></ul>`)}
      ${sec('Cards', `<p>Each card gives a permanent treat <b>bonus</b> (top-right) that pays part of every future cost. Some cards also give points (top-left).</p>`)}
      ${sec('Patrons', `<p>When your card bonuses meet a patron\u2019s needs, they visit at the end of your turn for <b>3 points</b>. One patron per turn.</p>`)}
      ${sec('Limits', `<p>You can hold at most ${MAX_TOKENS} tokens. If you go over, return some.</p>`)}
    </div>
  </main>`, { back: menu });
}

// ----- local setup -----
let localSeats = null;
function localSetup() {
  if (!localSeats) localSeats = [{ kind: 'human' }, { kind: 'cpu', level: 'normal' }];
  const opts = (s, i) => i === 0 ? `<span>${esc(myName())}</span>` : `<select data-seat="${i}" aria-label="Seat ${i + 1}">
      ${[['cpu:easy', 'Computer \u00b7 easy'], ['cpu:normal', 'Computer \u00b7 normal'], ['cpu:hard', 'Computer \u00b7 hard'], ['human', 'Friend on this phone']].map(([v, l]) => `<option value="${v}" ${(s.kind === 'human' ? 'human' : 'cpu:' + s.level) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  screen(`<main class="screen">
    <button class="linkbtn back" data-go="back">‹ Back</button>
    <h2>Play on this phone</h2>
    <div class="row"><span class="grow">Players</span><div class="seg" role="group" aria-label="Number of players">${[2, 3, 4].map(n => `<button type="button" data-go="n" data-n="${n}" aria-pressed="${localSeats.length === n}">${n}</button>`).join('')}</div></div>
    <div class="panel">${localSeats.map((s, i) => `<div class="seat"><img src="${icon(i === 0 ? settings.avatar : seatAvatar(i))}" alt=""><div class="who"><b>Seat ${i + 1}</b></div>${opts(s, i)}</div>`).join('')}</div>
    <p class="note">Friends on this phone take turns: pass it along when it\u2019s their go.</p>
    <button class="btn primary" data-go="start">Start game</button>
  </main>`, {
    back: menu,
    n: b => { const n = +b.dataset.n; while (localSeats.length < n) localSeats.push({ kind: 'cpu', level: 'normal' }); localSeats.length = n; localSetup(); },
    start: () => {
      let h = 1;
      const seats = localSeats.map((s, i) => i === 0 ? { name: myName(), kind: 'human', avatar: settings.avatar }
        : s.kind === 'human' ? { name: 'Player ' + (++h), kind: 'human', avatar: seatAvatar(i) }
        : { name: CPU_NAMES[(i - 1) % CPU_NAMES.length], kind: 'cpu', level: s.level, avatar: seatAvatar(i) });
      mode = 'local'; mySeat = 0;
      S = newGame(seats, (Math.random() * 2 ** 31) | 0);
      startGameView();
    },
  });
  $app.querySelectorAll('select[data-seat]').forEach(sel => sel.onchange = () => {
    const [k, l] = sel.value.split(':'); localSeats[+sel.dataset.seat] = k === 'cpu' ? { kind: 'cpu', level: l } : { kind: 'human' };
  });
}
function seatAvatar(i) { const others = AVATARS.filter(a => a !== settings.avatar); return others[(i - 1) % others.length]; }

// ---------- online: host ----------
function leaveNet() {
  clearTimeout(cpuTimer);
  if (!net) return;
  try { if (net.room) net.room.destroy(); } catch (_) {}
  try { if (net.links) for (const L of net.links.values()) L.close(); } catch (_) {}
  try { if (net.pending) net.pending.forEach(L => L.close()); } catch (_) {}
  try { if (net.link) net.link.close(); } catch (_) {}
  try { if (net.offer) net.offer.close(); } catch (_) {}
  net = null;
}

function hostSetup() {
  leaveNet();
  mode = 'host'; mySeat = 0;
  net = { room: null, code: '', links: new Map(), pending: [], error: '', seats: [
    { name: myName(), kind: 'human', avatar: settings.avatar },
    { kind: 'open' },
  ] };
  net.room = hostRoom({
    maxGuests: 3,
    onCode: code => { if (!net) return; net.code = code; renderLobby(); },
    onLink: L => hostAcceptLink(L),
    onError: msg => { if (!net) return; net.error = msg; renderLobby(); },
  });
  renderLobby();
}

function hostAcceptLink(L) {
  if (!net || mode !== 'host') { L.close(); return; }
  net.pending.push(L);
  L.lastSeen = Date.now();
  L.onmessage = m => { L.lastSeen = Date.now(); if (m.t === 'pong') return; hostMessage(L, m); };
  L.onclose = () => hostLinkClosed(L);
}

function seatOf(L) { for (const [i, l] of net.links) if (l === L) return i; return -1; }

function hostMessage(L, m) {
  if (!net) return;
  if (m.t === 'hello') {
    if (S) { L.send({ t: 'full', msg: 'That game has already started.' }); setTimeout(() => L.close(), 200); return; }
    const i = net.seats.findIndex(s => s.kind === 'open');
    if (i < 0) { L.send({ t: 'full', msg: 'That table is full.' }); setTimeout(() => L.close(), 200); return; }
    net.pending = net.pending.filter(x => x !== L);
    const used = net.seats.map(s => s.avatar);
    const avatar = used.includes(m.avatar) ? AVATARS.find(a => !used.includes(a)) : m.avatar;
    net.seats[i] = { name: String(m.name || 'Guest').slice(0, 14), kind: 'remote', avatar: AVATARS.includes(avatar) ? avatar : AVATARS[i % 4] };
    net.links.set(i, L);
    L.send({ t: 'welcome', seat: i });
    play('turn'); toast(`${net.seats[i].name} joined`);
    hostBroadcastLobby(); renderLobby();
  } else if (m.t === 'act') {
    const seat = seatOf(L);
    if (!S || seat < 0) return;
    if (S.turn !== seat) { L.send({ t: 'err', msg: 'It\u2019s not your turn.' }); return; }
    doAction(m.action, seat, L);
  } else if (m.t === 'bye') {
    L.close();
  }
}

function hostLinkClosed(L) {
  if (!net) return;
  net.pending = net.pending.filter(x => x !== L);
  const seat = seatOf(L);
  if (seat < 0) return;
  net.links.delete(seat);
  if (!S) {
    toast(`${net.seats[seat].name} left`);
    net.seats[seat] = { kind: 'open' };
    hostBroadcastLobby(); renderLobby();
  } else {
    const p = S.players[seat];
    toast(`${p.name} disconnected. A computer cat takes over.`, 3500);
    S = structuredClone(S);
    S.players[seat].kind = 'cpu'; S.players[seat].level = 'normal';
    broadcastState(); render(); pump();
  }
}

function hostBroadcastLobby() {
  const seats = net.seats.map(s => ({ name: s.name, kind: s.kind, avatar: s.avatar, level: s.level }));
  for (const L of net.links.values()) L.send({ t: 'lobby', seats });
}

function renderLobby(tab) {
  if (!net || mode !== 'host' || S) return;
  net.tab = tab || net.tab || 'code';
  const seatRow = (s, i) => {
    const img = s.avatar ? `<img src="${icon(s.avatar)}" alt="">` : `<img src="${icon('mascot')}" alt="" style="opacity:.35">`;
    let who = '', ctl = '';
    if (i === 0) who = `<b>${esc(s.name)}</b><small>You (host)</small>`;
    else if (s.kind === 'remote') { who = `<b>${esc(s.name)}</b><small>Online</small>`; ctl = `<button class="btn small" data-go="kick" data-i="${i}">Remove</button>`; }
    else {
      who = s.kind === 'open' ? `<b>Open seat</b><small>Waiting\u2026</small>` : `<b>${esc(CPU_NAMES[(i - 1) % CPU_NAMES.length])}</b><small>Computer</small>`;
      ctl = `<select data-seat="${i}" aria-label="Seat ${i + 1}">${[['open', 'Online player'], ['cpu:easy', 'Computer \u00b7 easy'], ['cpu:normal', 'Computer \u00b7 normal'], ['cpu:hard', 'Computer \u00b7 hard']].map(([v, l]) => `<option value="${v}" ${(s.kind === 'open' ? 'open' : 'cpu:' + s.level) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    }
    return `<div class="seat">${img}<div class="who">${who}</div>${ctl}</div>`;
  };
  const ready = net.seats.every(s => s.kind !== 'open');
  const n = net.seats.length;
  screen(`<main class="screen">
    <button class="linkbtn back" data-go="back">‹ Leave</button>
    <div class="row"><h2 class="grow">Host a game</h2><div class="seg" role="group" aria-label="Number of players">${[2, 3, 4].map(k => `<button type="button" data-go="n" data-n="${k}" aria-pressed="${n === k}">${k}</button>`).join('')}</div></div>
    <div class="panel">${net.seats.map(seatRow).join('')}</div>
    <div class="tabs"><button class="btn small ${net.tab === 'code' ? 'primary' : ''}" data-go="tab" data-t="code">Room code</button><button class="btn small ${net.tab === 'qr' ? 'primary' : ''}" data-go="tab" data-t="qr">No internet (QR)</button></div>
    ${net.tab === 'code' ? `<div class="panel" style="text-align:center">
        ${net.code ? `<div class="note">Friends tap <b>Join online game</b> and type:</div><div class="code-big" aria-label="Room code ${net.code.split('').join(' ')}">${net.code}</div>` : net.error ? '' : `<p class="note">Getting a room code\u2026</p>`}
        ${net.error ? `<p class="error">${esc(net.error)}</p><button class="btn small" data-go="retry">Try again</button>` : ''}
      </div>` : `<div class="panel" style="display:flex;flex-direction:column;gap:8px">
        <p class="note">For phones on the same WiFi with no internet. Add each friend one at a time: they scan your code, then you scan theirs.</p>
        <button class="btn" data-go="qradd" ${net.seats.some(s => s.kind === 'open') ? '' : 'disabled'}>Add a player by QR</button>
      </div>`}
    <button class="btn primary" data-go="start" ${ready ? '' : 'disabled'}>${ready ? 'Start game' : 'Waiting for players\u2026'}</button>
  </main>`, {
    back: menu,
    retry: hostSetup,
    tab: b => renderLobby(b.dataset.t),
    n: b => {
      const k = +b.dataset.n;
      while (net.seats.length < k) net.seats.push({ kind: 'open' });
      while (net.seats.length > k) {
        const i = net.seats.length - 1; const L = net.links.get(i);
        if (L) { L.send({ t: 'full', msg: 'The host made the table smaller.' }); net.links.delete(i); setTimeout(() => L.close(), 200); }
        net.seats.pop();
      }
      hostBroadcastLobby(); renderLobby();
    },
    kick: b => {
      const i = +b.dataset.i; const L = net.links.get(i);
      if (L) { L.send({ t: 'full', msg: 'The host removed you from the table.' }); net.links.delete(i); setTimeout(() => L.close(), 200); }
      net.seats[i] = { kind: 'open' }; hostBroadcastLobby(); renderLobby();
    },
    qradd: hostQR,
    start: hostStart,
  });
  $app.querySelectorAll('select[data-seat]').forEach(sel => sel.onchange = () => {
    const i = +sel.dataset.seat; const [k, l] = sel.value.split(':');
    net.seats[i] = k === 'cpu' ? { kind: 'cpu', level: l, name: CPU_NAMES[(i - 1) % CPU_NAMES.length], avatar: null } : { kind: 'open' };
    hostBroadcastLobby(); renderLobby();
  });
}

async function hostQR() {
  if (net.offer) { try { net.offer.close(); } catch (_) {} }
  const sheet = modal(`<h2>Add a player by QR</h2><p class="note">1. Your friend taps <b>Join online game</b> \u203a <b>Scan host\u2019s QR</b> and scans this.</p>
    <div class="qrbox"><canvas id="qr" aria-label="QR code for your friend to scan"></canvas></div>
    <p class="note">2. Then tap below and scan the code on their phone.</p>
    <div id="scan"></div><p class="error" id="qerr"></p>
    <div class="actions"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="scan">Scan their reply</button></div>`, async act => {
    if (act === 'close') { closeModal(); return; }
    if (act === 'scan') {
      const box = sheet.querySelector('#scan'); box.className = 'scanbox';
      try { const text = await scanQR(box); box.className = ''; await net.offer.accept(text); sheet.querySelector('#qerr').textContent = 'Connecting\u2026'; }
      catch (e) { box.className = ''; sheet.querySelector('#qerr').textContent = e.message; }
    }
  });
  try {
    net.offer = await createOffer({
      onLink: L => { closeModal(); hostAcceptLink(L); },
      onError: msg => { const e = document.getElementById('qerr'); if (e) e.textContent = msg; },
    });
    drawQR(sheet.querySelector('#qr'), net.offer.text);
  } catch (e) { sheet.querySelector('#qerr').textContent = 'Could not make a QR code: ' + e.message; }
}

function hostStart() {
  const seats = net.seats.map((s, i) => s.kind === 'cpu'
    ? { name: CPU_NAMES[(i - 1) % CPU_NAMES.length], kind: 'cpu', level: s.level, avatar: null }
    : { name: s.name, kind: s.kind, avatar: s.avatar });
  const used = new Set(seats.map(s => s.avatar).filter(Boolean));
  for (const s of seats) if (!s.avatar) { s.avatar = AVATARS.find(a => !used.has(a)) || AVATARS[0]; used.add(s.avatar); }
  if (net.room && net.room.stopListening) net.room.stopListening();
  S = newGame(seats, (Math.random() * 2 ** 31) | 0);
  broadcastState();
  startGameView();
}

function broadcastState() {
  if (mode !== 'host' || !net) return;
  for (const L of net.links.values()) L.send({ t: 'state', s: S });
}

// ---------- online: guest ----------
function joinScreen(err = '') {
  leaveNet();
  mode = 'guest';
  screen(`<main class="screen">
    <button class="linkbtn back" data-go="back">‹ Back</button>
    <h2>Join a game</h2>
    <div class="panel" style="display:flex;flex-direction:column;gap:10px">
      <label class="field">Room code<input type="text" class="code" id="code" maxlength="4" autocomplete="off" autocapitalize="characters" inputmode="text" placeholder="ABCD"></label>
      <button class="btn primary" data-go="join">Join</button>
      ${err ? `<p class="error">${esc(err)}</p>` : ''}
    </div>
    <div class="panel" style="display:flex;flex-direction:column;gap:8px">
      <p class="note">No internet? If you\u2019re on the same WiFi as the host, scan the QR code on their phone.</p>
      <button class="btn" data-go="scan">Scan host\u2019s QR</button>
    </div>
  </main>`, {
    back: menu,
    join: () => {
      const code = normalizeCode($app.querySelector('#code').value);
      if (code.length !== 4) { joinScreen('Type the 4-letter code.'); return; }
      waiting('Joining ' + code + '\u2026');
      net = { link: null, seats: null };
      net.join = joinRoom(code, { onLink: guestLinked, onError: msg => joinScreen(msg) });
    },
    scan: guestScan,
  });
  const input = $app.querySelector('#code');
  input.addEventListener('keydown', e => { if (e.key === 'Enter') $app.querySelector('[data-go=join]').click(); });
}

function waiting(text) {
  screen(`<main class="screen"><button class="linkbtn back" data-go="back">‹ Cancel</button>
    <div class="hero"><img src="${icon('mascot')}" alt=""><h2>${esc(text)}</h2></div></main>`, { back: () => joinScreen() });
}

function guestScan() {
  const sheet = modal(`<h2>Scan host\u2019s QR</h2><div id="scan" class="scanbox"></div><p class="error" id="qerr"></p>
    <div class="actions"><button class="btn" data-act="close">Cancel</button></div>`, act => { if (act === 'close') closeModal(); });
  (async () => {
    try {
      const text = await scanQR(sheet.querySelector('#scan'));
      net = { link: null, seats: null };
      const ans = await answerOffer(text, { onLink: L => { closeModal(); guestLinked(L); }, onError: msg => { const e = document.getElementById('qerr'); if (e) e.textContent = msg; } });
      net.offer = ans;
      sheet.innerHTML = `<h2>Show this to the host</h2><p class="note">The host taps <b>Scan their reply</b> and scans this code.</p>
        <div class="qrbox"><canvas id="qr" aria-label="Reply QR code for the host"></canvas></div><p class="error" id="qerr"></p>
        <div class="actions"><button class="btn" data-act="close">Cancel</button></div>`;
      drawQR(sheet.querySelector('#qr'), ans.text);
    } catch (e) { const el = sheet.querySelector('#qerr'); if (el) el.textContent = e.message; }
  })();
}

function guestLinked(L) {
  if (!net) net = {};
  net.link = L;
  L.lastSeen = Date.now();
  L.onmessage = m => { L.lastSeen = Date.now(); if (m.t === 'ping') { L.send({ t: 'pong' }); return; } guestMessage(m); };
  L.onclose = () => {
    if (mode !== 'guest') return;
    net = null;
    if (S && S.phase !== 'over') modal(`<h2>Connection lost</h2><p>The link to the host dropped.</p><div class="actions"><button class="btn primary" data-act="menu">Back to menu</button></div>`, () => { S = null; menu(); }, { dismiss: false });
    else if (!S) joinScreen('Disconnected from the host.');
  };
  L.send({ t: 'hello', name: myName(), avatar: settings.avatar, v: VERSION });
  waiting('Connected! Waiting for the host\u2026');
}

function guestMessage(m) {
  if (m.t === 'welcome') { mySeat = m.seat; }
  else if (m.t === 'lobby') { net.seats = m.seats; guestLobby(); }
  else if (m.t === 'full') { const msg = m.msg; net.link.onclose = null; leaveNet(); joinScreen(msg); }
  else if (m.t === 'state') {
    const prev = S;
    S = m.s;
    if (!prev || !document.querySelector('.game') || (prev.phase === 'over' && S.phase !== 'over') || prev.seed !== S.seed) { closeModal(); startGameView(); }
    else onState(prev);
  }
  else if (m.t === 'err') { play('error'); toast(m.msg); }
}

function guestLobby() {
  if (S) return;
  screen(`<main class="screen"><button class="linkbtn back" data-go="back">‹ Leave</button>
    <h2>At the table</h2>
    <div class="panel">${net.seats.map((s, i) => `<div class="seat"><img src="${icon(s.avatar || 'mascot')}" alt="" ${s.avatar ? '' : 'style="opacity:.35"'}><div class="who"><b>${esc(s.kind === 'open' ? 'Waiting for a player\u2026' : s.kind === 'cpu' ? CPU_NAMES[(i - 1) % CPU_NAMES.length] : s.name)}</b><small>${i === mySeat ? 'You' : i === 0 ? 'Host' : s.kind === 'cpu' ? 'Computer' : s.kind === 'open' ? '' : 'Online'}</small></div></div>`).join('')}</div>
    <p class="note" style="text-align:center">The host will start the game.</p></main>`, { back: menu });
}

// ---------- game ----------
function viewSeat() {
  if (mode !== 'local') return mySeat;
  const p = current(S);
  if (p.kind === 'human') mySeat = p.idx;
  return mySeat;
}
function myTurn() {
  if (!S || S.phase === 'over') return false;
  const p = current(S);
  if (mode === 'local') return p.kind === 'human';
  return S.turn === mySeat;
}

function startGameView() {
  pick = {};
  recaps = {};
  prevMarket = new Set([1, 2, 3].flatMap(t => S.market[t]));
  render();
  if (mode === 'local') save('pp-save', S);
  pump();
  phaseModals();
}

function onState(prevState) {
  const a = S.lastAction;
  recordMoves(prevState);
  const turnStart = myTurn() && (!prevState || prevState.turn !== S.turn) && S.phase === 'play';
  const viewer = viewSeat();
  if (a && (!prevState || prevState.log.length !== S.log.length)) {
    if (!turnStart && (a.who !== viewer || mode === 'local' && S.players[a.who].kind === 'cpu')) toast(describeAction(S, a));
    play(a.type === 'buy' ? 'buy' : a.type === 'reserve' ? 'reserve' : 'take');
    if (prevState && S.players.some((p, i) => p.patrons.length > prevState.players[i].patrons.length)) setTimeout(() => play('patron'), 350);
  }
  render();
  if (mode === 'local') save('pp-save', S);
  if (S.phase === 'over') { clearTimeout(cpuTimer); setTimeout(gameOver, 700); if (mode === 'local') localStorage.removeItem('pp-save'); return; }
  if (turnStart) {
    play('turn');
    const seat = S.turn;
    const pass = mode === 'local' && S.players.filter(p => p.kind === 'human').length > 1;
    if (pass || (recaps[seat] && recaps[seat].length)) showRecap(seat, pass);
  }
  phaseModals();
  pump();
}

// Remember each move for the other players' "since your last turn" summary.
function recordMoves(prev) {
  if (!prev || !S) return;
  if ((S.moveNo || 0) !== (prev.moveNo || 0) && S.lastAction) {
    const e = { ...S.lastAction, patrons: [] };
    recaps[e.who] = [];
    S.players.forEach(p => { if (p.idx !== e.who) (recaps[p.idx] = recaps[p.idx] || []).push({ ...e, patrons: [] }); });
  }
  S.players.forEach((p, i) => {
    const before = prev.players[i] ? prev.players[i].patrons : [];
    const gained = p.patrons.filter(id => !before.includes(id));
    if (!gained.length) return;
    S.players.forEach(q => {
      if (q.idx === i) return;
      const list = recaps[q.idx] = recaps[q.idx] || [];
      let e = [...list].reverse().find(x => x.who === i);
      if (!e) { e = { who: i, type: 'patron', patrons: [] }; list.push(e); }
      e.patrons.push(...gained.filter(id => !e.patrons.includes(id)));
    });
  });
}

function recapRow(e) {
  const p = S.players[e.who];
  let text = '', vis = '';
  if (e.type === 'take') {
    const ts = TREATS.filter(t => e.pick[t]);
    text = 'took ' + ts.map(t => e.pick[t] + ' ' + TREAT_NAMES[t].toLowerCase()).join(', ');
    vis = ts.map(t => `<span class="rtok">${tokenImg(t)}${e.pick[t] > 1 ? `<b>${e.pick[t]}</b>` : ''}</span>`).join('');
  } else if (e.type === 'buy') {
    const c = CARDS[e.id];
    text = `adopted a tier ${c.tier} card${c.points ? ` (+${c.points})` : ''}`;
    vis = cardHTML(e.id, { tag: 'div' });
  } else if (e.type === 'reserve') {
    if (e.blind) { text = `reserved a face-down tier ${CARDS[e.id].tier} card`; vis = `<div class="card" style="background:url(${backArt(CARDS[e.id].tier)}) center/cover" aria-hidden="true"></div>`; }
    else { text = 'reserved a card'; vis = cardHTML(e.id, { tag: 'div' }); }
  }
  const pat = (e.patrons || []).map(id => `<span class="rpat"><img src="${icon(id)}" alt="">+3</span>`).join('');
  if (e.patrons && e.patrons.length) text += (text ? ', and ' : '') + e.patrons.map(id => esc(PATRONS[id].name)).join(' and ') + ' visited (+3)';
  return `<div class="rc"><img class="av" src="${icon(p.avatar)}" alt=""><div class="rt"><b>${esc(p.name)}</b><span>${text}</span></div><div class="rv">${vis}${pat}</div></div>`;
}

function showRecap(seat, pass) {
  $toast.classList.remove('show');
  const entries = (recaps[seat] || []).slice(-3);
  recaps[seat] = [];
  const p = S.players[seat];
  const title = pass ? `${esc(p.name)}\u2019s turn` : 'Your turn!';
  const sub = entries.length ? (pass ? `Pass the phone to ${esc(p.name)}. Since your last turn:` : 'Since your last turn:') : `Pass the phone to ${esc(p.name)}.`;
  modal(`<div class="row"><img src="${icon(p.avatar)}" alt="" style="width:52px"><div><h2>${title}</h2><p class="note">${sub}</p></div></div>
    <div class="recap">${entries.map(recapRow).join('')}</div>
    <div class="actions"><button class="btn primary" data-act="go">${pass ? `I\u2019m ${esc(p.name)}, start my turn` : 'Start my turn'}</button></div>`,
    () => closeModal(), { dismiss: !pass, tapAnywhere: !pass });
}

function doAction(action, seat, fromLink) {
  if (!S) return;
  const prev = S;
  try { S = apply(S, action); }
  catch (e) {
    if (fromLink) fromLink.send({ t: 'err', msg: e.message });
    else { play('error'); toast(e.message); }
    return false;
  }
  broadcastState();
  onState(prev);
  return true;
}

function act(action) {
  if (!myTurn()) { toast('Wait for your turn.'); return; }
  unlock();
  if (mode === 'guest') {
    net && net.link && net.link.send({ t: 'act', action });
    pick = {};
    return;
  }
  if (doAction(action, S.turn)) pick = {};
}

// Computer turns (local and host only).
function pump() {
  clearTimeout(cpuTimer);
  if (!S || S.phase === 'over' || mode === 'guest') return;
  const p = current(S);
  if (p.kind !== 'cpu') return;
  const delay = SPEED[settings.speed] || 950;
  cpuTimer = setTimeout(() => {
    if (!S || current(S).idx !== p.idx || S.phase === 'over') return;
    const a = chooseAction(S, p.level || 'normal', (Math.random() * 2 ** 31) | 0);
    if (a) doAction(a, p.idx);
  }, S.phase === 'play' ? delay : 300);
}

function phaseModals() {
  if (!S || !myTurn()) return;
  if (S.phase === 'discard') discardModal();
  else if (S.phase === 'patron') patronChoice();
}

// ----- rendering -----
function render() {
  if (!S) return;
  const vs = viewSeat();
  const me = S.players[vs];
  const turn = myTurn();
  const cur = current(S);
  const others = S.players.filter(p => p.idx !== vs);
  const marketNow = [1, 2, 3].flatMap(t => S.market[t]);
  const tierRow = t => `<div class="tier">
      <button type="button" class="deck" data-deck="${t}" style="background-image:url(${backArt(t)})" aria-label="Tier ${t} deck, ${S.decks[t].length} cards. Reserve the top card." ${S.decks[t].length ? '' : 'disabled'}><span>${S.decks[t].length}</span></button>
      ${S.market[t].map(id => cardHTML(id, { affordable: turn && id && canAfford(me, CARDS[id]), isNew: id && !prevMarket.has(id) })).join('')}
    </div>`;
  const pickTotal = TREATS.reduce((a, t) => a + (pick[t] || 0), 0);
  const why = pickTotal ? checkTake(S, pick) : '';
  let actions = '';
  if (S.phase === 'over') actions = `<button class="btn small primary grow" data-a="over">See results</button>`;
  else if (turn && pickTotal) actions = `<button class="btn small" data-a="clear">Clear</button><button class="btn small primary grow" data-a="take" ${why ? 'disabled' : ''}>${why && pickTotal < 3 && !pickIsPair() ? 'Pick ' + (3 - pickTotal) + ' more' : why ? esc(why) : 'Take treats'}</button>`;
  const status = S.phase === 'over' ? 'Game over' : turn ? 'Your turn' : esc(cur.name) + '\u2019s turn';

  $app.innerHTML = `<div class="game">
    <header class="topbar"><h1>Purrfect Parlor</h1><span class="round">${S.finalRound ? 'Last round!' : 'Round ' + S.round} \u00b7 <b>${status}</b></span>
      <button class="iconbtn" data-a="menu" aria-label="Game menu"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></header>
    <main class="board">
      <div class="opps" style="--n:${Math.max(others.length, 1)}">${others.map(p => oppHTML(S, p)).join('')}</div>
      <div class="patrons" aria-label="Patrons">${S.patrons.map(patronHTML).join('')}</div>
      <div class="market" aria-label="Cards">${[3, 2, 1].map(tierRow).join('')}</div>
      <div class="bank" aria-label="Treats">${ALL_TOKENS.map(t => {
        const left = S.bank[t] - (pick[t] || 0);
        const can = turn && S.phase === 'play' && t !== 'gold' && canAdd(t);
        return `<button type="button" class="coin t-${t}${pick[t] ? ' sel' : ''}" data-coin="${t}" ${t === 'gold' ? 'aria-disabled="true"' : can || pick[t] ? '' : 'disabled'} aria-label="${TREAT_NAMES[t]}: ${S.bank[t]} left${pick[t] ? ', ' + pick[t] + ' picked' : ''}">
          <img src="${icon(t)}" alt=""><span class="n">${left}</span>${pick[t] ? `<span class="picked">${pick[t]}</span>` : ''}</button>`;
      }).join('')}</div>
      ${meHTML(S, me, turn, { actions })}
    </main>
  </div>`;
  prevMarket = new Set(marketNow);
  $app.onclick = onBoardClick;
  fitBoard();
}

// Size the cards so the whole board fits the screen with no scrolling.
function fitBoard() {
  const game = $app.querySelector('.game');
  if (!game) return;
  const board = game.querySelector('.board');
  const market = board.querySelector('.market');
  const H = window.innerHeight;
  const W = board.clientWidth - parseFloat(getComputedStyle(board).paddingLeft) * 2;
  const gap = 5;
  // Width limit: a deck column (0.55 of a card) plus 4 cards and 4 gaps.
  const byWidth = (W - 4 * gap) / 4.55;
  game.style.setProperty('--cw', byWidth + 'px');
  const bs = getComputedStyle(board);
  const parts = [...board.children].filter(el => el !== market);
  const used = game.querySelector('.topbar').offsetHeight
    + parseFloat(bs.paddingTop) + parseFloat(bs.paddingBottom) + parseFloat(bs.rowGap || 0) * (board.children.length - 1)
    + parts.reduce((a, el) => a + el.offsetHeight, 0) + 2;
  const rowGap = 6;
  const cardH = (H - used - 2 * rowGap) / 3;
  const byHeight = cardH * 163 / 222;
  const cw = Math.max(40, Math.min(byWidth, byHeight, 120));
  game.style.setProperty('--cw', cw + 'px');
}
let fitTimer = 0;
window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitBoard, 80); });

function pickIsPair() { const ts = TREATS.filter(t => pick[t]); return ts.length === 1 && pick[ts[0]] === 2; }
function canAdd(t) {
  if (S.bank[t] - (pick[t] || 0) <= 0) return false;
  const next = { ...pick, [t]: (pick[t] || 0) + 1 };
  const ts = TREATS.filter(x => next[x]);
  const total = ts.reduce((a, x) => a + next[x], 0);
  if (ts.length === 1 && next[t] === 2) return S.bank[t] >= 4;
  if (ts.some(x => next[x] > 1)) return false;
  return total <= 3;
}

function onBoardClick(e) {
  const el = e.target.closest('button');
  if (!el) return;
  if (el.dataset.coin) {
    const t = el.dataset.coin;
    if (t === 'gold') { toast('Golden stars come from reserving a card.'); return; }
    if (!myTurn()) return;
    play('tap');
    // Tapping a picked treat again makes a pair when allowed. If only this treat is
    // picked and the pile is too small for a pair, explain instead of silently undoing.
    const only = TREATS.filter(x => pick[x]).length === 1 && pick[t] === 1;
    if (canAdd(t)) pick[t] = (pick[t] || 0) + 1;
    else if (only && S.bank[t] < 4) { play('error'); toast(`2 of the same needs 4 in the pile. Only ${S.bank[t]} ${TREAT_NAMES[t].toLowerCase()} left.`, 3200); return; }
    else if (pick[t]) { pick[t]--; if (!pick[t]) delete pick[t]; }
    else { play('error'); toast(TREATS.some(x => pick[x] > 1) ? 'You\u2019re taking 2 of one kind: that\u2019s your whole pick.' : 'Take 3 different, or 2 of one kind.', 2600); return; }
    render();
    return;
  }
  if (el.dataset.card) { play('tap'); cardSheet(el.dataset.card); return; }
  if (el.dataset.deck) { play('tap'); deckSheet(+el.dataset.deck); return; }
  if (el.dataset.patron) { play('tap'); patronSheet(el.dataset.patron); return; }
  if (el.dataset.opp) { play('tap'); oppSheet(+el.dataset.opp); return; }
  const a = el.dataset.a;
  if (a === 'clear') { pick = {}; render(); }
  else if (a === 'take') act({ type: 'take', pick: { ...pick } });
  else if (a === 'menu') gameMenu();
  else if (a === 'over') gameOver();
}

function cardSheet(id) {
  const c = CARDS[id];
  const me = S.players[viewSeat()];
  const turn = myTurn() && S.phase === 'play';
  const inMarket = [1, 2, 3].some(t => S.market[t].includes(id));
  const mine = me.reserved.includes(id);
  const { ok, html } = payHTML(me, c);
  modal(`<div class="bigcard">${cardHTML(id, { tag: 'div' })}
      <div class="facts">
        <div><b>${c.points ? c.points + ' point' + (c.points > 1 ? 's' : '') : 'No points'}</b></div>
        <div class="row">Bonus: ${tokenImg(c.bonus).replace('class="tok', 'style="width:28px;height:28px" class="tok')} ${TREAT_NAMES[c.bonus]}</div>
        <div>Cost:</div><div class="paylist">${costChips(c.cost, 'cost big')}</div>
        ${turn ? `<div>You pay:</div><div class="paylist">${ok ? html : '<span>Not enough treats yet.</span>'}</div>` : ''}
      </div></div>
    <div class="actions">
      <button class="btn" data-act="close">Close</button>
      ${turn && inMarket ? `<button class="btn" data-act="reserve" ${me.reserved.length >= MAX_RESERVED ? 'disabled' : ''}>Reserve</button>` : ''}
      ${turn && (inMarket || mine) ? `<button class="btn primary" data-act="buy" ${ok ? '' : 'disabled'}>Adopt</button>` : ''}
    </div>
    ${turn && inMarket && me.reserved.length >= MAX_RESERVED ? '<p class="note">You already hold 3 reserved cards.</p>' : ''}`, a => {
    if (a === 'close') closeModal();
    if (a === 'buy') { closeModal(); act({ type: 'buy', id }); }
    if (a === 'reserve') { closeModal(); act({ type: 'reserve', id }); }
  });
}

function deckSheet(t) {
  const me = S.players[viewSeat()];
  const turn = myTurn() && S.phase === 'play';
  modal(`<h2>Tier ${t} deck</h2><p>${S.decks[t].length} cards left.${turn ? ' Reserve the top card without seeing it, and take a golden star.' : ''}</p>
    <div class="actions"><button class="btn" data-act="close">Close</button>
    ${turn ? `<button class="btn primary" data-act="reserve" ${me.reserved.length >= MAX_RESERVED || !S.decks[t].length ? 'disabled' : ''}>Reserve top card</button>` : ''}</div>`, a => {
    closeModal(); if (a === 'reserve') act({ type: 'reserve', tier: t });
  });
}

function patronSheet(id) {
  const p = PATRONS[id];
  modal(`<div class="row" style="gap:14px"><img src="${icon(id)}" alt="" style="width:110px">
    <div><h2>${esc(p.name)}</h2><p>Visits the first parlor that owns these card bonuses, worth <b>3 points</b>:</p><div class="paylist">${costChips(p.req, 'cost big')}</div></div></div>
    <div class="actions"><button class="btn" data-act="close">Close</button></div>`, () => closeModal());
}

function oppSheet(i) {
  const p = S.players[i];
  modal(`<div class="row"><img src="${icon(p.avatar)}" alt="" style="width:56px"><h2 class="grow">${esc(p.name)}</h2><span class="pts" style="font-family:var(--font-h);font-size:28px">${points(p)}</span></div>
    ${meHTML(S, p, false, { interactive: false })}
    ${p.reserved.length ? '' : '<p class="note">No reserved cards.</p>'}
    ${p.patrons.length ? `<p>Patrons: ${p.patrons.map(id => esc(PATRONS[id].name)).join(', ')}</p>` : ''}
    <div class="actions"><button class="btn" data-act="close">Close</button></div>`, () => closeModal());
}

function discardModal() {
  const me = current(S);
  const need = tokenCount(me) - MAX_TOKENS;
  const give = {};
  const draw = () => {
    const n = ALL_TOKENS.reduce((a, t) => a + (give[t] || 0), 0);
    sheet.innerHTML = `<h2>Too many treats</h2><p>You can hold ${MAX_TOKENS}. Tap to return <b>${need}</b> (${n} chosen).</p>
      <div class="bank">${ALL_TOKENS.map(t => `<button type="button" class="coin t-${t}" data-act="give" data-t="${t}" ${me.tokens[t] - (give[t] || 0) > 0 ? '' : 'disabled'} aria-label="Return one ${TREAT_NAMES[t]}">
        <img src="${icon(t)}" alt=""><span class="n">${me.tokens[t] - (give[t] || 0)}</span>${give[t] ? `<span class="picked">-${give[t]}</span>` : ''}</button>`).join('')}</div>
      <div class="actions"><button class="btn" data-act="reset">Reset</button><button class="btn primary" data-act="ok" ${n === need ? '' : 'disabled'}>Return</button></div>`;
  };
  const sheet = modal('<div data-locked></div>', (a, b) => {
    if (a === 'give') { const t = b.dataset.t; const n = ALL_TOKENS.reduce((x, k) => x + (give[k] || 0), 0); if (n < need) give[t] = (give[t] || 0) + 1; draw(); }
    if (a === 'reset') { for (const k in give) delete give[k]; draw(); }
    if (a === 'ok') { closeModal(); act({ type: 'discard', give: { ...give } }); }
  }, { dismiss: false });
  sheet.dataset.locked = '1';
  draw();
}

function patronChoice() {
  const el = eligiblePatrons(S, current(S));
  const sheet = modal(`<h2>Two patrons want to visit!</h2><p>Choose one (the other may visit later).</p>
    <div class="patrons" style="grid-template-columns:repeat(${el.length},minmax(0,1fr))">${el.map(id => patronHTML(id).replace('data-patron=', 'data-act="pick" data-id=')).join('')}</div>`, (a, b) => {
    if (a === 'pick') { closeModal(); act({ type: 'patron', id: b.dataset.id }); }
  }, { dismiss: false });
  sheet.dataset.locked = '1';
}

function gameMenu() {
  modal(`<h2>Menu</h2>
    <div class="menu">
      <button class="btn" data-act="rules">How to play</button>
      <button class="btn" data-act="style">Style: ${({ pastel: 'Cute pastel', cozy: 'Cozy caf\u00e9', bold: 'Bold' })[settings.theme]} (tap to change)</button>
      <button class="btn" data-act="sound">Sound: ${settings.sound ? 'On' : 'Off'}</button>
      <button class="btn" data-act="log">Game log</button>
      <button class="btn" data-act="quit">${mode === 'local' ? 'Save and quit' : 'Leave game'}</button>
      <button class="btn primary" data-act="close">Back to game</button>
    </div>`, a => {
    if (a === 'close') closeModal();
    if (a === 'style') { const order = ['pastel', 'cozy', 'bold']; settings.theme = order[(order.indexOf(settings.theme) + 1) % 3]; saveSettings(); gameMenu(); }
    if (a === 'sound') { settings.sound = !settings.sound; saveSettings(); gameMenu(); }
    if (a === 'rules') rulesSheet();
    if (a === 'log') modal(`<h2>Recent moves</h2><ol class="rules" style="padding-left:20px;margin:0">${S.log.slice(-12).map(l => `<li>${esc(l)}</li>`).join('')}</ol><div class="actions"><button class="btn" data-act="close">Close</button></div>`, () => closeModal());
    if (a === 'quit') {
      if (mode === 'local') { save('pp-save', S); S = null; menu(); return; }
      modal(`<h2>Leave the game?</h2><p>${mode === 'host' ? 'You are the host: the game ends for everyone.' : 'A computer cat will take your seat.'}</p>
        <div class="actions"><button class="btn" data-act="close">Stay</button><button class="btn primary" data-act="leave">Leave</button></div>`, b => {
        if (b === 'close') closeModal(); else { S = null; menu(); }
      });
    }
  });
}

function rulesSheet() {
  modal(`<h2>Quick rules</h2><div class="rules">
    <p><b>On your turn, do one:</b></p><ul>
    <li>Take 3 different treats, or 2 of one kind (needs 4 in the pile).</li>
    <li>Reserve a card (max ${MAX_RESERVED}) and get a golden star (wild).</li>
    <li>Adopt a card by paying its cost. Your cards\u2019 bonuses pay part of every cost.</li></ul>
    <p>Patrons visit when your bonuses match, for 3 points. First to ${WIN_POINTS} triggers the last round. Max ${MAX_TOKENS} tokens.</p></div>
    <div class="actions"><button class="btn primary" data-act="close">Got it</button></div>`, () => closeModal());
}

let overTab = 'results';
function gameOver(tab) {
  if (!S || S.phase !== 'over') return;
  const seat = mode === 'local' ? 0 : mySeat;
  const first = !tab;
  $toast.classList.remove('show');
  if (first) { recordGame(S, seat, mode); overTab = 'results'; }
  else overTab = tab;
  const w = S.players[S.winner];
  const iWon = mode === 'local' ? w.kind === 'human' : S.winner === mySeat;
  if (first) play(iWon ? 'win' : 'patron');
  const tabs = [['results', 'Results'], ['race', 'Score race'], ['stats', 'Stats']]
    .map(([k, l]) => `<button class="btn small ${overTab === k ? 'primary' : ''}" data-act="tab" data-t="${k}" aria-pressed="${overTab === k}">${l}</button>`).join('');
  let body = '';
  if (overTab === 'results') body = `<img class="trophy" src="${icon('trophy')}" alt="">
    <h2 style="text-align:center">${esc(w.name)} wins!</h2>
    <p class="note" style="text-align:center;margin:0">${highlights(S, seat)}</p>
    <div class="ranking">${S.ranking.map((i, k) => { const p = S.players[i]; return `<div class="r"><span>${k + 1}.</span><img src="${icon(p.avatar)}" alt=""><b>${esc(p.name)}</b><small>${p.cards.length} cards</small><span class="pts">${points(p)}</span></div>`; }).join('')}</div>`;
  else if (overTab === 'race') body = `<h2>Score race</h2>${legendHTML(S)}<div class="chartbox">${scoreRaceSVG(S)}<div class="ctip" hidden></div></div><p class="note">Tap or drag on the chart to see the scores after each round.</p>`;
  else body = `<h2>Stats</h2><div class="tablebox">${statsTableHTML(S)}</div>`;
  const sheet = modal(`<div class="tabs">${tabs}</div>${body}
    <div class="actions"><button class="btn" data-act="close">Board</button>${mode !== 'guest' ? '<button class="btn" data-act="again">Play again</button>' : ''}<button class="btn primary" data-act="menu">Menu</button></div>`, (a, b) => {
    if (a === 'tab') gameOver(b.dataset.t);
    if (a === 'close') closeModal();
    if (a === 'menu') { S = null; menu(); }
    if (a === 'again') {
      const seats = S.players.map(p => ({ name: p.name, kind: p.kind, level: p.level, avatar: p.avatar }));
      if (mode === 'host') for (const s of seats) if (s.kind === 'remote' && ![...net.links.keys()].includes(seats.indexOf(s))) { s.kind = 'cpu'; s.level = 'normal'; }
      S = newGame(seats, (Math.random() * 2 ** 31) | 0);
      broadcastState(); startGameView();
    }
  });
  if (overTab === 'race') wireScoreRace(sheet, S);
}

function hofScreen(tab = 'records') {
  const h = loadHof();
  const tabs = [['records', 'Records'], ['totals', 'Totals'], ['recent', 'Recent']]
    .map(([k, l]) => `<button class="btn small ${tab === k ? 'primary' : ''}" data-go="tab" data-t="${k}" aria-pressed="${tab === k}">${l}</button>`).join('');
  let body = '';
  if (tab === 'records') body = hofRecordsHTML(h);
  else if (tab === 'totals') body = hofTotalsHTML(h);
  else body = `<div class="panel"><div class="ptitle">Your score, last ${Math.min(10, h.recent.length)} games <span class="note">\u2605 = win</span></div><div class="chartbox">${recentSVG(h)}<div class="ctip" hidden></div></div></div>${recentListHTML(h)}`;
  screen(`<main class="screen fit">
    <div class="row"><button class="linkbtn back" data-go="back">\u2039 Back</button><h2 class="grow">Hall of fame</h2>${h.games ? '<button class="linkbtn" data-go="reset">Reset</button>' : ''}</div>
    <div class="tabs">${tabs}</div>
    ${h.games || tab === 'recent' ? body : `<div class="hero"><img src="${icon('trophy')}" alt="" style="height:120px;width:auto"><p>No games yet. Finish a game and your records will appear here.</p></div>`}
    <p class="note">Records are kept on this device${settings.name ? ' for ' + esc(settings.name) : ''}.</p>
  </main>`, {
    back: menu,
    tab: b => hofScreen(b.dataset.t),
    reset: () => modal(`<h2>Reset the Hall of fame?</h2><p>All records and totals on this device will be deleted.</p>
      <div class="actions"><button class="btn" data-act="close">Keep</button><button class="btn primary" data-act="reset">Reset</button></div>`, a => {
      closeModal(); if (a === 'reset') { resetHof(); hofScreen(tab); }
    }),
  });
  if (tab === 'recent') wireRecent($app, h);
}

// ---------- install ----------
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('Purrfect Parlor is installed!'); });
function isInstalled() { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true; }
async function installGame(after) {
  if (installPrompt) {
    const p = installPrompt; installPrompt = null;
    try { await p.prompt(); const r = await p.userChoice; if (r && r.outcome === 'accepted') toast('Installing\u2026'); } catch (_) {}
    after && after();
    return;
  }
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const steps = ios
    ? `<ol class="rules"><li>Tap the <b>Share</b> button (the square with an arrow) in Safari.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol><p class="note">On iPhone and iPad this works from Safari.</p>`
    : `<ol class="rules"><li>Open your browser\u2019s menu (\u22ee or \u2261).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li></ol><p class="note">If you don\u2019t see it, reload the page and try again in a moment.</p>`;
  modal(`<h2>Install Purrfect Parlor</h2>${steps}<div class="actions"><button class="btn primary" data-act="close">OK</button></div>`, () => closeModal());
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ---------- heartbeat ----------
// WebRTC can take a long time to notice a closed phone, so both sides ping.
const HEARTBEAT_MS = 3000, TIMEOUT_MS = 10000;
function dropLink(L) { const f = L.onclose; L.close(); if (f) f(); }
setInterval(() => {
  if (!net) return;
  const now = Date.now();
  if (mode === 'host' && net.links) {
    for (const L of [...net.links.values(), ...net.pending]) {
      if (now - L.lastSeen > TIMEOUT_MS) { dropLink(L); continue; }
      L.send({ t: 'ping' });
    }
  } else if (mode === 'guest' && net.link) {
    const L = net.link;
    if (now - L.lastSeen > TIMEOUT_MS) dropLink(L);
    else L.send({ t: 'pong' });
  }
}, HEARTBEAT_MS);
window.addEventListener('pagehide', () => { if (net) { try { leaveNet(); } catch (_) {} } });

// ---------- boot ----------
applySettings();
window.addEventListener('pointerdown', unlock, { once: true });
menu();
// Test hook (used by tests/e2e.cjs).
window.__pp = { get state() { return S; }, get mode() { return mode; }, get seat() { return mySeat; }, act: a => act(a) };
