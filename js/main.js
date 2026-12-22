// Purrfect Parlor app: screens, game flow, computer turns and online play.
import { TREATS, ALL_TOKENS, CARDS, PATRONS, TREAT_NAMES, TRAITS, TRAIT_NAMES, TRIO_POINTS, MAX_TOKENS, MAX_RESERVED, MODES, MODE_IDS, ROOMS, ROOM_IDS, PAWS,
  newGame, apply, current, points, tokenCount, canAfford, checkTake, eligiblePatrons, patronReq, patronPoints, maxTokens, maxDifferent,
  hasRoom, isBlocked, pawOn, pawTargets, pawsLeft, trios } from './rules.js';
import { chooseAction } from './ai.js';
import { esc, AVATARS, icon, backArt, cardHTML, patronHTML, oppHTML, meHTML, payHTML, describeAction, tokenImg, costChips, reqChips, traitImg, traysHTML, roomsHTML, viewMode } from './view.js';
import { play, setSound, unlock } from './sound.js';
import { recordGame, loadHof, resetHof, scoreRaceSVG, wireScoreRace, legendHTML, statsTableHTML, highlights, hofRecordsHTML, hofTotalsHTML, recentSVG, wireRecent, recentListHTML } from './stats.js';
import { hostRoom, joinRoom, normalizeCode } from './net/peer.js';

const VERSION = '1.3.6';
const $app = document.getElementById('app');
const $modal = document.getElementById('modal-root');
const $toast = document.getElementById('toast');
const CPU_NAMES = ['Miso', 'Tofu', 'Mochi', 'Biscuit', 'Noodle', 'Pickles'];
const THEME_COLORS = { pastel: '#FFF1F5', cozy: '#6B4226', bold: '#FFD23F' };
const SPEED = { slow: 1600, normal: 950, fast: 450 };

// ---------- settings ----------
const defaults = { theme: 'pastel', palette: 'classic', name: '', avatar: 'av-grey', sound: true, speed: 'normal', mode: 'cafe' };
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
let rolling = false;      // dice for the first turn are on screen: don't give the result away
let net = null;          // host: { room, links: Map(seat->link), pending:[], seats } guest: { link, seats }

function toast(msg, ms = 2200) {
  if (!msg) return;
  $toast.textContent = msg; $toast.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('show'), ms);
}
function closeModal() { $modal.innerHTML = ''; }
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

// ----- home -----
const glyph = d => `<svg class="gl" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const GLYPH = {
  host: glyph('<path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-5h4v5"/>'),
  join: glyph('<path d="M14 4h6v16h-6"/><path d="M4 12h10M10 8l4 4-4 4"/>'),
  cup: glyph('<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3.5 5M17 6h3c0 3-1 5-3.5 5M12 14v4M8 20h8"/>'),
  book: glyph('<path d="M12 6c-2-1.6-5-2-8-2v14c3 0 6 .4 8 2 2-1.6 5-2 8-2V4c-3 0-6 .4-8 2zM12 6v14"/>'),
  gear: glyph('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>'),
};
// The parlor window behind the cats. Colours come from the theme.
const lamp = (x, y) => `<g class="lamp"><path d="M${x} 22V${y}" stroke="var(--h-dark)" stroke-width="2"/><circle cx="${x}" cy="${y + 16}" r="34" fill="#FFE9A8" opacity=".38"/><circle cx="${x}" cy="${y + 17}" r="6" fill="#FFF6D2"/><path d="M${x - 17} ${y + 16}c0-11 7-17 17-17s17 6 17 17z" fill="var(--btn)" stroke="var(--h-dark)" stroke-width="2"/></g>`;
const HOME_SCENE = `<svg class="window" viewBox="0 0 400 420" aria-hidden="true">
  <defs><linearGradient id="hsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#93CDF1"/><stop offset=".6" stop-color="#FFE3C2"/><stop offset="1" stop-color="#FFC2AE"/></linearGradient><clipPath id="hpane"><path d="M58 422V178a142 142 0 0 1 284 0v244z"/></clipPath></defs>
  <g clip-path="url(#hpane)"><rect x="50" y="20" width="300" height="410" fill="url(#hsky)"/><circle cx="268" cy="222" r="27" fill="#FFF4CF"/>
    <g fill="#fff" opacity=".85"><ellipse cx="128" cy="150" rx="27" ry="8"/><ellipse cx="143" cy="142" rx="16" ry="10"/><ellipse cx="292" cy="122" rx="25" ry="8"/><ellipse cx="280" cy="115" rx="13" ry="8"/></g>
    <g transform="translate(0 130)"><path d="M50 190l28-22 28 22v-34l24-19 25 19v30h24v-40l22-17 22 17v34l30-24 30 24v-20l26-19 30 19v150H50z" fill="#B98FA6" opacity=".6"/>
    <g fill="#FFE9A8"><rect x="121" y="166" width="8" height="11" rx="1"/><rect x="138" y="166" width="8" height="11" rx="1"/><rect x="190" y="160" width="8" height="11" rx="1"/><rect x="207" y="160" width="8" height="11" rx="1"/><rect x="312" y="180" width="8" height="11" rx="1"/></g></g></g>
  <path d="M200 36v386M58 178h284M58 300h284" fill="none" stroke="var(--h-frame)" stroke-width="6"/>
  <path d="M58 422V178a142 142 0 0 1 284 0v244" fill="none" stroke="var(--h-dark)" stroke-width="15" opacity=".3"/>
  <path d="M58 422V178a142 142 0 0 1 284 0v244" fill="none" stroke="var(--h-frame)" stroke-width="11"/>
  <g class="lamps">${lamp(138, 66)}${lamp(262, 66)}</g>
  <g transform="translate(0 58) scale(1 1.28)"><path d="M14-30h100c4 72-14 128-62 164-8 40-6 80-2 160H14z" fill="var(--btn)"/><path d="M386-30H286c-4 72 14 128 62 164 8 40 6 80 2 160h36z" fill="var(--btn)"/>
  <path d="M46-30c2 60-4 110-14 160M78-30c0 60-10 108-36 152M354-30c-2 60 4 110 14 160M322-30c0 60 10 108 36 152" fill="none" stroke="var(--h-dark)" stroke-width="2" opacity=".22"/>
  <path d="M16 134q18 9 39 1M345 135q21 8 39-1" fill="none" stroke="var(--c-gold)" stroke-width="7" stroke-linecap="round"/></g>
  <path d="M10 19h380" stroke="var(--h-dark)" stroke-width="7" stroke-linecap="round"/><circle cx="9" cy="19" r="7" fill="var(--c-gold)" stroke="var(--h-dark)" stroke-width="2"/><circle cx="391" cy="19" r="7" fill="var(--c-gold)" stroke="var(--h-dark)" stroke-width="2"/>
</svg>`;

function menu() {
  leaveNet();
  const saved = load('pp-save', null);
  const canContinue = saved && saved.v === 2 && saved.phase !== 'over'; // v1 saves used the old card set
  viewMode('market'); // plain cards, without personalities
  const show = ['3fi1', '3ca2', '3ya3', '3mi2', '3mo1'].map((id, i) => `<span class="slot s${i}"><button type="button" class="pet" data-go="pet" tabindex="-1">${cardHTML(id, { tag: 'div' })}</button></span>`).join('');
  const treats = ALL_TOKENS.map(t => `<button type="button" class="pet" data-go="pet" tabindex="-1">${tokenImg(t)}</button>`).join('');
  screen(`<main class="home">
    <div class="awning" aria-hidden="true"></div>
    <header class="sign"><h1>Purrfect Parlor</h1><p>Collect treats, adopt cats, charm visitors.</p></header>
    <div class="scene">${HOME_SCENE}
      <div class="show" aria-hidden="true"><img class="guest g1" src="${icon('grandma')}" alt=""><img class="guest g2" src="${icon('baker')}" alt=""><div class="fan">${show}</div><div class="treats">${treats}</div></div>
    </div>
    <div class="counter"><div class="counter-in">
      ${canContinue ? `<button class="btn primary big" data-go="cont">Continue game</button>` : ''}
      <button class="btn big ${canContinue ? '' : 'primary'}" data-go="local">Play on this phone</button>
      <div class="two"><button class="btn" data-go="host">${GLYPH.host}<span>Host online game</span></button><button class="btn" data-go="join">${GLYPH.join}<span>Join online game</span></button></div>
      <div class="three"><button class="btn" data-go="hof">${GLYPH.cup}<span>Hall of fame</span></button><button class="btn" data-go="rules">${GLYPH.book}<span>How to play</span></button><button class="btn" data-go="settings">${GLYPH.gear}<span>Settings</span></button></div>
      <p class="ver">v${VERSION}</p>
    </div></div>
  </main>`, {
    cont: () => { mode = 'local'; S = saved; mySeat = S.players.findIndex(p => p.kind === 'human'); startGameView(); },
    local: localSetup, host: hostSetup, join: joinScreen, rules: () => rulesScreen(), settings: () => settingsScreen(menu), hof: () => hofScreen('records'),
    pet: b => { b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop'); },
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
const modeSeg = m => `<div class="modes"><div class="seg" role="group" aria-label="Game mode">${MODE_IDS.map(k => `<button type="button" data-go="mode" data-v="${k}" aria-pressed="${m === k}">${MODES[k].name}</button>`).join('')}</div><p class="note">${MODES[m].blurb}</p></div>`;
const gameMode = () => (MODES[settings.mode] ? settings.mode : 'cafe');

function rulesScreen(m) {
  if (!MODES[m]) m = gameMode();
  const chip = t => tokenImg(t).replace('class="tok', 'style="width:26px;height:26px;display:inline-flex;vertical-align:middle" class="tok');
  const sec = (title, body, open) => `<details name="rules" ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  const special = {
    cafe: () => sec('Personalities', `<p>Every cat is ${TRAITS.map(t => `${traitImg(t)} <b>${TRAIT_NAMES[t]}</b>`).join(', ')}. Each set of all three is worth <b>${TRIO_POINTS} points</b>. Patrons ask for personalities too.</p>`),
    market: () => '',
    furnish: () => sec('Furniture', `<p>Own the cards a piece needs and you get it at once, for the whole game. Everyone can have every piece.</p><ul class="rooml">${ROOM_IDS.map(id => `<li><img src="${icon(id)}" alt=""><span><b>${ROOMS[id].name}:</b> ${ROOMS[id].text}</span></li>`).join('')}</ul>`),
    territory: () => sec('Paw prints', `<p>You have ${PAWS} paws. After you adopt a card, <b>mark</b> one card in the market: only you can adopt or reserve it. Or <b>push</b> a rival\u2019s paw off a card. If all your paws are out, the oldest one moves.</p>`),
  }[m]();
  const take = m === 'cafe' ? 'choose one tray and take everything on it. The tray is then refilled.' : '3 different kinds, or 2 of one kind if at least 4 are in that pile.';
  screen(`<main class="screen fit rulescreen">
    <div class="rulehead"><button class="linkbtn back" data-go="back">\u2039 Back</button><h2>How to play</h2></div>
    ${modeSeg(m)}
    <div class="panel rules">
      ${sec('Goal', `<p>Everyone rolls a die and the highest starts. The first player to reach <b>${MODES[m].goal} points</b> triggers the last round. Then the highest score wins (fewest cards breaks ties).</p>`, true)}
      ${sec('Your turn', `<p>Do one of these:</p><ul>
        <li><b>Take treats:</b> ${take}</li>
        <li><b>Reserve a card:</b> keep it (up to ${MAX_RESERVED}) and get a golden star ${chip('gold')}, which is wild. You can reserve the top of a deck unseen.</li>
        <li><b>Adopt a card:</b> pay its cost (bottom-left).</li></ul><p>You can hold ${MAX_TOKENS} tokens. If you go over, return some.</p>`)}
      ${special}
      ${sec('Cards', `<p>Each card gives a permanent treat <b>bonus</b> (top-right) that pays part of every future cost. Some cards also give points (top-left).</p><p>${TREATS.map(chip).join(' ')} Fish, yarn, catnip, milk and toy mice.</p>`)}
      ${sec('Patrons', `<p>When your cards meet a patron\u2019s needs, they visit at the end of your turn for <b>3 points</b>. One patron per turn.</p>`)}
    </div>
  </main>`, { back: menu, mode: b => rulesScreen(b.dataset.v) });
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
    ${modeSeg(gameMode())}
    <div class="row"><span class="grow">Players</span><div class="seg" role="group" aria-label="Number of players">${[2, 3, 4].map(n => `<button type="button" data-go="n" data-n="${n}" aria-pressed="${localSeats.length === n}">${n}</button>`).join('')}</div></div>
    <div class="panel">${localSeats.map((s, i) => `<div class="seat"><img src="${icon(i === 0 ? settings.avatar : seatAvatar(i))}" alt=""><div class="who"><b>Seat ${i + 1}</b></div>${opts(s, i)}</div>`).join('')}</div>
    <p class="note">Friends on this phone take turns: pass it along when it\u2019s their go.</p>
    <button class="btn primary" data-go="start">Start game</button>
  </main>`, {
    back: menu,
    mode: b => { settings.mode = b.dataset.v; saveSettings(); localSetup(); },
    n: b => { const n = +b.dataset.n; while (localSeats.length < n) localSeats.push({ kind: 'cpu', level: 'normal' }); localSeats.length = n; localSetup(); },
    start: () => {
      let h = 1;
      const seats = localSeats.map((s, i) => i === 0 ? { name: myName(), kind: 'human', avatar: settings.avatar }
        : s.kind === 'human' ? { name: 'Player ' + (++h), kind: 'human', avatar: seatAvatar(i) }
        : { name: CPU_NAMES[(i - 1) % CPU_NAMES.length], kind: 'cpu', level: s.level, avatar: seatAvatar(i) });
      mode = 'local'; mySeat = 0;
      S = newGame(seats, (Math.random() * 2 ** 31) | 0, gameMode(), firstSeat());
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
  for (const L of net.links.values()) L.send({ t: 'lobby', seats, mode: gameMode() });
}

function renderLobby() {
  if (!net || mode !== 'host' || S) return;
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
    ${modeSeg(gameMode())}
    <div class="panel">${net.seats.map(seatRow).join('')}</div>
    <div class="panel" style="text-align:center">
        ${net.code ? `<div class="note">Friends tap <b>Join online game</b> and type:</div><div class="code-big" aria-label="Room code ${net.code.split('').join(' ')}">${net.code}</div>` : net.error ? '' : `<p class="note">Getting a room code\u2026</p>`}
        ${net.error ? `<p class="error">${esc(net.error)}</p><button class="btn small" data-go="retry">Try again</button>` : ''}
    </div>
    <button class="btn primary" data-go="start" ${ready ? '' : 'disabled'}>${ready ? 'Start game' : 'Waiting for players\u2026'}</button>
  </main>`, {
    back: menu,
    retry: hostSetup,
    mode: b => { settings.mode = b.dataset.v; saveSettings(); hostBroadcastLobby(); renderLobby(); },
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
    start: hostStart,
  });
  $app.querySelectorAll('select[data-seat]').forEach(sel => sel.onchange = () => {
    const i = +sel.dataset.seat; const [k, l] = sel.value.split(':');
    net.seats[i] = k === 'cpu' ? { kind: 'cpu', level: l, name: CPU_NAMES[(i - 1) % CPU_NAMES.length], avatar: null } : { kind: 'open' };
    hostBroadcastLobby(); renderLobby();
  });
}

function hostStart() {
  const seats = net.seats.map((s, i) => s.kind === 'cpu'
    ? { name: CPU_NAMES[(i - 1) % CPU_NAMES.length], kind: 'cpu', level: s.level, avatar: null }
    : { name: s.name, kind: s.kind, avatar: s.avatar });
  const used = new Set(seats.map(s => s.avatar).filter(Boolean));
  for (const s of seats) if (!s.avatar) { s.avatar = AVATARS.find(a => !used.has(a)) || AVATARS[0]; used.add(s.avatar); }
  if (net.room && net.room.stopListening) net.room.stopListening();
  S = newGame(seats, (Math.random() * 2 ** 31) | 0, gameMode(), firstSeat());
  broadcastState();
  startGameView();
}

function broadcastState() {
  if (mode !== 'host' || !net) return;
  for (const L of net.links.values()) L.send({ t: 'state', s: S });
}

// ---------- online: guest ----------
function joinScreen(err = '') {
  if (typeof err !== 'string') err = ''; // a menu tap passes the button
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
  </main>`, {
    back: menu,
    join: () => {
      const code = normalizeCode($app.querySelector('#code').value);
      if (code.length !== 4) { joinScreen('Type the 4-letter code.'); return; }
      waiting('Joining ' + code + '\u2026');
      net = { link: null, seats: null };
      net.join = joinRoom(code, { onLink: guestLinked, onError: msg => joinScreen(msg) });
    },
  });
  const input = $app.querySelector('#code');
  input.addEventListener('keydown', e => { if (e.key === 'Enter') $app.querySelector('[data-go=join]').click(); });
}

function waiting(text) {
  screen(`<main class="screen"><button class="linkbtn back" data-go="back">‹ Cancel</button>
    <div class="hero"><img src="${icon('mascot')}" alt=""><h2>${esc(text)}</h2></div></main>`, { back: () => joinScreen() });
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
  else if (m.t === 'lobby') { net.seats = m.seats; net.mode = m.mode; guestLobby(); }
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
    ${MODES[net.mode] ? `<p><b>${MODES[net.mode].name}:</b> ${MODES[net.mode].blurb}</p>` : ''}
    <div class="panel">${net.seats.map((s, i) => `<div class="seat"><img src="${icon(s.avatar || 'mascot')}" alt="" ${s.avatar ? '' : 'style="opacity:.35"'}><div class="who"><b>${esc(s.kind === 'open' ? 'Waiting for a player\u2026' : s.kind === 'cpu' ? CPU_NAMES[(i - 1) % CPU_NAMES.length] : s.name)}</b><small>${i === mySeat ? 'You' : i === 0 ? 'Host' : s.kind === 'cpu' ? 'Computer' : s.kind === 'open' ? '' : 'Online'}</small></div></div>`).join('')}</div>
    <p class="note" style="text-align:center">The host will start the game.</p></main>`, { back: menu });
}

// ---------- game ----------
function viewSeat() {
  if (mode !== 'local') return mySeat;
  const p = current(S);
  if (p.kind === 'human' && !rolling) mySeat = p.idx;
  return mySeat;
}
function myTurn() {
  if (!S || S.phase === 'over' || rolling) return false;
  const p = current(S);
  if (mode === 'local') return p.kind === 'human';
  return S.turn === mySeat;
}

// Tests can fix the starting seat with window.__ppFirst.
const firstSeat = () => window.__ppFirst ?? 'roll';
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieSVG = v => `<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="1.5" y="1.5" width="37" height="37" rx="9" fill="#fff" stroke="#3B2F4A" stroke-width="2"/>${PIPS[v].map(i => `<circle cx="${10 + (i % 3) * 10}" cy="${10 + Math.floor(i / 3) * 10}" r="3.6" fill="#3B2F4A"/>`).join('')}</svg>`;

/** Show the dice throws that decided who starts, then call done(). */
function showDice(done) {
  const game = S.seed;
  const { dice, first } = S;
  const mine = mode === 'local' ? S.players.filter(p => p.kind === 'human').length === 1 && S.players[first].kind === 'human' : first === mySeat;
  let ended = false, timer = 0;
  const sheet = modal(`<h2 aria-live="polite">Who starts?</h2><p class="note">Everyone rolls. The highest goes first.</p>
    <div class="ranking dicebox">${S.players.map((p, i) => `<div class="r" data-seat="${i}"><img src="${icon(p.avatar)}" alt=""><b>${esc(p.name)}</b><span class="dice"></span></div>`).join('')}</div>
    <div class="actions"><button class="btn primary" data-act="go">Skip</button></div>`, () => finish(), { dismiss: false });
  sheet.dataset.locked = '1';
  const here = () => S && S.seed === game && sheet.isConnected;
  function finish() {
    if (ended) return;
    ended = true; clearTimeout(timer);
    if (!S || S.seed === game) rolling = false;
    if (here()) closeModal();
    if (S && S.seed === game) done();
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const throwRow = k => {
    const rolling = dice[k].map((v, i) => {
      if (v == null) return null;
      const el = document.createElement('span');
      el.className = 'die' + (calm ? '' : ' roll'); el.innerHTML = dieSVG(1 + (i + k) % 6);
      sheet.querySelector(`[data-seat="${i}"] .dice`).append(el);
      return { el, v };
    }).filter(Boolean);
    let ticks = calm ? 0 : 10;
    const step = () => {
      if (!here()) { finish(); return; }
      if (ticks-- > 0) { rolling.forEach(d => { d.el.innerHTML = dieSVG(1 + Math.floor(Math.random() * 6)); }); timer = setTimeout(step, 90); return; }
      rolling.forEach(d => { d.el.classList.remove('roll'); d.el.innerHTML = dieSVG(d.v); d.el.setAttribute('role', 'img'); d.el.setAttribute('aria-label', 'rolled ' + d.v); });
      play('take');
      if (k + 1 < dice.length) { sheet.querySelector('h2').textContent = 'A tie! Roll again'; timer = setTimeout(() => throwRow(k + 1), 900); return; }
      sheet.querySelector('h2').textContent = mine ? 'You start!' : `${S.players[first].name} starts!`;
      sheet.querySelector(`[data-seat="${first}"]`).classList.add('starts');
      sheet.querySelector('[data-act="go"]').textContent = 'Let\u2019s play';
      timer = setTimeout(finish, 3000);
    };
    step();
  };
  throwRow(0);
}

function startGameView() {
  closeModal(); // nothing from the last game stays on top
  visit = null;
  viewMode(S.mode);
  pick = {};
  recaps = {};
  prevMarket = new Set([1, 2, 3].flatMap(t => S.market[t]));
  rolling = !!S.dice && !S.moveNo;
  render();
  if (mode === 'local') save('pp-save', S);
  const begin = () => {
    // Several people on one phone: hand it to the one who starts.
    if (mode === 'local' && !S.moveNo && S.players[S.turn].kind === 'human' && S.players.filter(p => p.kind === 'human').length > 1) showRecap(S.turn, true);
    pump();
    phaseModals();
  };
  if (rolling) showDice(() => { rolling = false; render(); begin(); }); else begin();
}

// Announce a patron's visit, then carry on. Closes by itself; the game waits for it.
let visit = null; // the announcement on screen: { turnStart }
function showVisit(i, id, turnStart, done) {
  const p = S.players[i], game = S.seed, me = { turnStart };
  const mine = mode === 'local' ? p.kind === 'human' && S.players.filter(q => q.kind === 'human').length === 1 : i === mySeat;
  $toast.classList.remove('show');
  const sheet = modal(`<div class="visit${mine ? ' mine' : ''}" aria-live="polite">
      <span class="vart"><img src="${icon(id)}" alt=""><b>+${patronPoints(p)}</b></span>
      <h2>${esc(PATRONS[id].name)} visits ${mine ? 'you!' : esc(p.name)}</h2>
      <p class="note"><img src="${icon(p.avatar)}" alt=""> ${mine ? 'You now have' : esc(p.name) + ' now has'} ${points(p)} points</p></div>
    <div class="actions"><button class="btn primary" data-act="go">${mine ? 'Lovely!' : 'OK'}</button></div>`, () => finish(), { dismiss: false });
  sheet.dataset.locked = '1';
  visit = me;
  const timer = setTimeout(() => finish(), mine ? 4500 : 3000);
  function finish() {
    clearTimeout(timer);
    if (visit !== me) return; // a newer state took over
    visit = null;
    if (sheet.isConnected) closeModal();
    if (S && S.seed === game) done();
  }
}

function onState(prevState) {
  rolling = false; // someone has moved
  const a = S.lastAction;
  recordMoves(prevState);
  const waiting = visit; visit = null;
  if (waiting) closeModal();
  const turnStart = myTurn() && (!prevState || prevState.turn !== S.turn || (waiting && waiting.turnStart)) && S.phase === 'play';
  const viewer = viewSeat();
  if (a && (!prevState || prevState.log.length !== S.log.length)) {
    if (!turnStart && (a.who !== viewer || mode === 'local' && S.players[a.who].kind === 'cpu')) toast(describeAction(S, a));
    play(a.type === 'buy' ? 'buy' : a.type === 'reserve' || a.type === 'paw' ? 'reserve' : 'take');
    if (prevState && S.players.some((p, i) => p.patrons.length > prevState.players[i].patrons.length)) setTimeout(() => play('patron'), 350);
    const got = prevState && a.who === viewer ? S.players[viewer].rooms.filter(r => !prevState.players[viewer].rooms.includes(r)) : [];
    if (got.length) toast(got.map(r => `${ROOMS[r].name} unlocked! ${ROOMS[r].text}`).join(' '), 4200);
  }
  render();
  if (mode === 'local') save('pp-save', S.phase === 'over' ? null : S);
  clearTimeout(cpuTimer);
  const guests = prevState ? S.players.flatMap((p, i) => p.patrons.filter(id => !prevState.players[i].patrons.includes(id)).map(id => [i, id])) : [];
  if (guests.length) showVisit(...guests[0], turnStart, () => afterState(turnStart));
  else afterState(turnStart);
}

function afterState(turnStart) {
  if (S.phase === 'over') { setTimeout(gameOver, 700); return; }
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
  if ((S.moveNo || 0) !== (prev.moveNo || 0) && S.lastAction && S.lastAction.type === 'paw') {
    // A paw print belongs to the adoption just before it.
    const { who, push } = S.lastAction;
    for (const k in recaps) { const e = [...recaps[k]].reverse().find(x => x.who === who); if (e) e.paw = push == null ? 'marked a card' : `pushed ${S.players[push].name}\u2019s paw off a card`; }
  } else if ((S.moveNo || 0) !== (prev.moveNo || 0) && S.lastAction) {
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
    text = (e.tray ? 'took a tray: ' : 'took ') + ts.map(t => e.pick[t] + ' ' + TREAT_NAMES[t].toLowerCase()).join(', ');
    vis = ts.map(t => `<span class="rtok">${tokenImg(t)}${e.pick[t] > 1 ? `<b>${e.pick[t]}</b>` : ''}</span>`).join('');
  } else if (e.type === 'buy') {
    const c = CARDS[e.id];
    text = `adopted a tier ${c.tier} card${c.points ? ` (+${c.points})` : ''}`;
    vis = cardHTML(e.id, { tag: 'div' });
  } else if (e.type === 'reserve') {
    if (e.blind) { text = `reserved a face-down tier ${CARDS[e.id].tier} card`; vis = `<div class="card" style="background:url(${backArt(CARDS[e.id].tier)}) center/cover" aria-hidden="true"></div>`; }
    else { text = 'reserved a card'; vis = cardHTML(e.id, { tag: 'div' }); }
  }
  const pat = (e.patrons || []).map(id => `<span class="rpat"><img src="${icon(id)}" alt="">+${patronPoints(p)}</span>`).join('');
  if (e.paw) text += ' and ' + esc(e.paw);
  if (e.patrons && e.patrons.length) text += (text ? ', and ' : '') + e.patrons.map(id => esc(PATRONS[id].name)).join(' and ') + ` visited (+${patronPoints(p)})`;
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
  const playing = turn && S.phase === 'play';
  const pawing = turn && S.phase === 'paw';
  const targets = pawing ? pawTargets(S) : [];
  const others = S.players.filter(p => p.idx !== vs);
  const marketNow = [1, 2, 3].flatMap(t => S.market[t]);
  const tierRow = t => `<div class="tier">
      <button type="button" class="deck" data-deck="${t}" style="background-image:url(${backArt(t)})" aria-label="Tier ${t} deck, ${S.decks[t].length} cards. Reserve the top card." ${S.decks[t].length ? '' : 'disabled'}><span>${S.decks[t].length}</span></button>
      ${S.market[t].map(id => cardHTML(id, { affordable: playing && id && canAfford(me, CARDS[id]) && !isBlocked(S, vs, id), isNew: id && !prevMarket.has(id),
        paw: id ? pawOn(S, id) : -1, blocked: !!id && isBlocked(S, vs, id), target: targets.includes(id) })).join('')}
    </div>`;
  const pickTotal = TREATS.reduce((a, t) => a + (pick[t] || 0), 0);
  const why = pickTotal ? checkTake(S, pick) : '';
  const most = maxDifferent(me);
  let actions = '';
  if (S.phase === 'over') actions = `<button class="btn small primary grow" data-a="over">See results</button>`;
  else if (pawing) actions = `<b class="hint">${pawsLeft(S, vs) ? 'Mark a card' : 'Move your oldest paw'}, or push one off</b><button class="btn small" data-a="skippaw">Skip</button>`;
  else if (playing && pick.tray != null) actions = `<button class="btn small" data-a="clear">Clear</button><button class="btn small primary grow" data-a="tray">Take this tray</button>`;
  else if (turn && pickTotal) actions = `<button class="btn small" data-a="clear">Clear</button><button class="btn small primary grow" data-a="take" ${why ? 'disabled' : ''}>${why && pickTotal < 3 && !pickIsPair() ? 'Pick ' + (3 - pickTotal) + ' more' : why ? esc(why) : most > 3 && pickTotal === 3 ? 'Take 3 (or pick 1 more)' : 'Take treats'}</button>`;
  const status = S.phase === 'over' ? 'Game over' : rolling ? 'Who starts?' : turn ? 'Your turn' : esc(cur.name) + '\u2019s turn';

  $app.innerHTML = `<div class="game">
    <header class="topbar"><h1>${MODES[S.mode].name}</h1><span class="round">${S.finalRound ? 'Last round!' : 'Round ' + S.round} \u00b7 <b>${status}</b></span>
      <button class="iconbtn" data-a="menu" aria-label="Game menu"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button></header>
    <main class="board">
      <div class="opps" style="--n:${Math.max(others.length, 1)}">${others.map(p => oppHTML(rolling ? { ...S, turn: -1 } : S, p)).join('')}</div>
      <div class="patrons" aria-label="Patrons">${S.patrons.map(patronHTML).join('')}</div>
      <div class="market" aria-label="Cards">${[3, 2, 1].map(tierRow).join('')}</div>
      ${S.mode === 'furnish' ? roomsHTML(me) : ''}
      ${S.mode === 'cafe' ? traysHTML(S, { sel: pick.tray ?? -1, enabled: playing }) : `<div class="bank" aria-label="Treats">${ALL_TOKENS.map(t => {
        const left = S.bank[t] - (pick[t] || 0);
        const can = turn && S.phase === 'play' && t !== 'gold' && canAdd(t);
        return `<button type="button" class="coin t-${t}${pick[t] ? ' sel' : ''}" data-coin="${t}" ${t === 'gold' ? 'aria-disabled="true"' : can || pick[t] ? '' : 'disabled'} aria-label="${TREAT_NAMES[t]}: ${S.bank[t]} left${pick[t] ? ', ' + pick[t] + ' picked' : ''}">
          <img src="${icon(t)}" alt=""><span class="n">${left}</span>${pick[t] ? `<span class="picked">${pick[t]}</span>` : ''}</button>`;
      }).join('')}</div>`}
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
  // Opponents' card counts need an extra row: show it only if the market cards stay a good size.
  const size = () => {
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
    return Math.max(40, Math.min(byWidth, byHeight, 120));
  };
  game.classList.remove('oppcards');
  let cw = size();
  game.classList.add('oppcards');
  const withCards = size();
  if (withCards > 40 && withCards >= Math.min(cw * .98, 58)) cw = withCards; else game.classList.remove('oppcards');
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
  return total <= maxDifferent(current(S));
}

function onBoardClick(e) {
  const el = e.target.closest('button');
  if (!el) return;
  if (el.dataset.coin) {
    const t = el.dataset.coin;
    if (t === 'gold') { toast('Golden stars come from reserving a card.'); return; }
    if (!myTurn() || S.phase !== 'play') return;
    play('tap');
    // Tapping a picked treat again makes a pair when allowed. If only this treat is
    // picked and the pile is too small for a pair, explain instead of silently undoing.
    const only = TREATS.filter(x => pick[x]).length === 1 && pick[t] === 1;
    if (canAdd(t)) pick[t] = (pick[t] || 0) + 1;
    else if (only && S.bank[t] < 4) { play('error'); toast(`2 of the same needs 4 in the pile. Only ${S.bank[t]} ${TREAT_NAMES[t].toLowerCase()} left.`, 3200); return; }
    else if (pick[t]) { pick[t]--; if (!pick[t]) delete pick[t]; }
    else { play('error'); toast(TREATS.some(x => pick[x] > 1) ? 'You\u2019re taking 2 of one kind: that\u2019s your whole pick.' : `Take ${maxDifferent(current(S))} different, or 2 of one kind.`, 2600); return; }
    render();
    return;
  }
  if (el.dataset.tray) { play('tap'); const i = +el.dataset.tray; pick = pick.tray === i ? {} : { tray: i }; render(); return; }
  if (el.dataset.room) { play('tap'); roomSheet(el.dataset.room); return; }
  if (el.dataset.card && myTurn() && S.phase === 'paw' && pawTargets(S).includes(el.dataset.card)) { act({ type: 'paw', id: el.dataset.card }); return; }
  if (el.dataset.card) { play('tap'); cardSheet(el.dataset.card); return; }
  if (el.dataset.deck) { play('tap'); deckSheet(+el.dataset.deck); return; }
  if (el.dataset.patron) { play('tap'); patronSheet(el.dataset.patron); return; }
  if (el.dataset.opp) { play('tap'); oppSheet(+el.dataset.opp); return; }
  const a = el.dataset.a;
  if (a === 'clear') { pick = {}; render(); }
  else if (a === 'take') act({ type: 'take', pick: { ...pick } });
  else if (a === 'tray') act({ type: 'tray', i: pick.tray });
  else if (a === 'skippaw') act({ type: 'paw', skip: true });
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
  const paw = inMarket ? pawOn(S, id) : -1;
  const blocked = inMarket && isBlocked(S, viewSeat(), id);
  modal(`<div class="bigcard">${cardHTML(id, { tag: 'div', paw })}
      <div class="facts">
        <div><b>${c.points ? c.points + ' point' + (c.points > 1 ? 's' : '') : 'No points'}</b></div>
        <div class="row">Bonus: ${tokenImg(c.bonus).replace('class="tok', 'style="width:28px;height:28px" class="tok')} ${TREAT_NAMES[c.bonus]}</div>
        ${S.mode === 'cafe' ? `<div class="row">${traitImg(c.trait)} ${TRAIT_NAMES[c.trait]}</div>` : ''}
        ${paw >= 0 ? `<div>${blocked ? `Marked by <b>${esc(S.players[paw].name)}</b>. Only they can take it.` : 'Marked by you.'}</div>` : ''}
        <div>Cost:</div><div class="paylist">${costChips(c.cost, 'cost big')}</div>
        ${turn ? `<div>You pay:</div><div class="paylist">${ok ? html : '<span>Not enough treats yet.</span>'}</div>` : ''}
      </div></div>
    <div class="actions">
      <button class="btn" data-act="close">Close</button>
      ${turn && inMarket ? `<button class="btn" data-act="reserve" ${me.reserved.length >= MAX_RESERVED || blocked ? 'disabled' : ''}>Reserve</button>` : ''}
      ${turn && (inMarket || mine) ? `<button class="btn primary" data-act="buy" ${ok && !blocked ? '' : 'disabled'}>Adopt</button>` : ''}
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
  modal(`<h2>Tier ${t} deck</h2><p>${S.decks[t].length} cards left.${turn ? ` Reserve the top card without seeing it, and take ${hasRoom(me, 'box') ? '2 golden stars' : 'a golden star'}.` : ''}</p>
    <div class="actions"><button class="btn" data-act="close">Close</button>
    ${turn ? `<button class="btn primary" data-act="reserve" ${me.reserved.length >= MAX_RESERVED || !S.decks[t].length ? 'disabled' : ''}>Reserve top card</button>` : ''}</div>`, a => {
    closeModal(); if (a === 'reserve') act({ type: 'reserve', tier: t });
  });
}

function patronSheet(id) {
  const p = PATRONS[id];
  const req = patronReq(S.mode, id);
  modal(`<div class="row" style="gap:14px"><img src="${icon(id)}" alt="" style="width:110px">
    <div><h2>${esc(p.name)}</h2><p>Visits the first parlor that owns these cards, worth <b>3 points</b>:</p><div class="paylist">${reqChips(req, 'cost big')}</div></div></div>
    <div class="actions"><button class="btn" data-act="close">Close</button></div>`, () => closeModal());
}

function roomSheet(id) {
  const r = ROOMS[id];
  const have = S.players.filter(p => hasRoom(p, id)).map(p => esc(p.name));
  modal(`<div class="row" style="gap:14px"><img src="${icon(id)}" alt="" style="width:96px">
    <div><h2>${r.name}</h2><p><b>${r.text}</b></p><p>You get it when you own these cards:</p><div class="paylist">${costChips(r.req, 'cost big')}</div></div></div>
    <p class="note">${have.length ? 'Owned by ' + have.join(', ') + '.' : 'Nobody has it yet. Everyone can own it.'}</p>
    <div class="actions"><button class="btn" data-act="close">Close</button></div>`, () => closeModal());
}

function oppSheet(i) {
  const p = S.players[i];
  modal(`<div class="row"><img src="${icon(p.avatar)}" alt="" style="width:56px"><h2 class="grow">${esc(p.name)}</h2><span class="pts" style="font-family:var(--font-h);font-size:28px">${points(p)}</span></div>
    ${meHTML(S, p, false, { interactive: false })}
    ${p.reserved.length ? '' : '<p class="note">No reserved cards.</p>'}
    ${p.patrons.length ? `<p>Patrons: ${p.patrons.map(id => esc(PATRONS[id].name)).join(', ')}</p>` : ''}
    ${S.mode === 'cafe' ? `<p>Personality sets: ${trios(p)} (+${trios(p) * TRIO_POINTS} points)</p>` : ''}
    ${S.mode === 'furnish' ? `<p>Furniture: ${p.rooms.map(id => ROOMS[id].name).join(', ') || 'none yet'}</p>` : ''}
    <div class="actions"><button class="btn" data-act="close">Close</button></div>`, () => closeModal());
}

function discardModal() {
  const me = current(S);
  const need = tokenCount(me) - maxTokens(me);
  const give = {};
  const draw = () => {
    const n = ALL_TOKENS.reduce((a, t) => a + (give[t] || 0), 0);
    sheet.innerHTML = `<h2>Too many treats</h2><p>You can hold ${maxTokens(me)}. Tap to return <b>${need}</b> (${n} chosen).</p>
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
  modal(`<h2>Menu</h2><p class="note">${MODES[S.mode].name} \u00b7 first to ${S.goal} points</p>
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
  const m = S.mode;
  const extra = {
    cafe: `<p>${TRAITS.map(traitImg).join(' ')} Each set of all three personalities is worth ${TRIO_POINTS} points.</p>`,
    market: '',
    furnish: '<p>Furniture unlocks by itself when you own the cards it needs. Tap a piece to see its power.</p>',
    territory: '<p>After you adopt a card, mark a market card with a paw so only you can take it, or push a rival\u2019s paw off.</p>',
  }[m];
  modal(`<h2>Quick rules</h2><div class="rules">
    <p><b>On your turn, do one:</b></p><ul>
    <li>${m === 'cafe' ? 'Take one whole tray of treats.' : 'Take 3 different treats, or 2 of one kind (needs 4 in the pile).'}</li>
    <li>Reserve a card (max ${MAX_RESERVED}) and get a golden star (wild).</li>
    <li>Adopt a card by paying its cost. Your cards\u2019 bonuses pay part of every cost.</li></ul>${extra}
    <p>Patrons visit when your cards match, for 3 points. First to ${S.goal} triggers the last round. Max ${MAX_TOKENS} tokens.</p></div>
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
      closeModal();
      const seats = S.players.map(p => ({ name: p.name, kind: p.kind, level: p.level, avatar: p.avatar }));
      if (mode === 'host') for (const s of seats) if (s.kind === 'remote' && ![...net.links.keys()].includes(seats.indexOf(s))) { s.kind = 'cpu'; s.level = 'normal'; }
      S = newGame(seats, (Math.random() * 2 ** 31) | 0, S.mode, firstSeat());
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
window.__pp = { get state() { return S; }, get mode() { return mode; }, get seat() { return mySeat; }, act: a => act(a), load: s => { S = s; mode = 'local'; mySeat = 0; startGameView(); } };
