// End-of-game statistics, charts and the Hall of fame (kept on this device).
import { TREATS, CARDS, PATRONS, TREAT_NAMES, MODES, TRIO_POINTS, points, trios, patronPoints } from './rules.js';
import { esc, icon } from './view.js';

// Player line colours: the first four slots of a validated categorical palette
// (blue, orange, aqua, yellow). Lines carry direct name labels and a legend, and
// the Stats table is the table view, so identity never relies on colour alone.
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600'];

const HOF_KEY = 'pp-hof';
const emptyHof = () => ({
  v: 1, games: 0, wins: 0, streak: 0, bestStreak: 0,
  best: { score: 0, fastestWin: 0, mostCards: 0, margin: 0, patrons: 0 },
  totals: { points: 0, cards: 0, patrons: 0, treats: 0, gold: 0, reserved: 0, rounds: 0 },
  vs: { easy: [0, 0], normal: [0, 0], hard: [0, 0], online: [0, 0], friends: [0, 0] },
  recent: [], seen: [],
});
export function loadHof() {
  try { return { ...emptyHof(), ...JSON.parse(localStorage.getItem(HOF_KEY) || '{}') }; } catch (_) { return emptyHof(); }
}
function saveHof(h) { try { localStorage.setItem(HOF_KEY, JSON.stringify(h)); } catch (_) {} }
export function resetHof() { try { localStorage.removeItem(HOF_KEY); } catch (_) {} }

const statsOf = p => p.stats || { taken: 0, reserved: 0, goldSpent: 0, tiers: { 1: 0, 2: 0, 3: 0 } };

/** Record a finished game for the player in `seat`. Safe to call more than once. */
export function recordGame(s, seat, mode) {
  if (!s || s.phase !== 'over' || seat < 0) return null;
  const h = loadHof();
  const key = `${s.seed}-${s.round}-${seat}`;
  if (h.seen.includes(key)) return h;
  h.seen = [...h.seen, key].slice(-40);
  const me = s.players[seat];
  const won = s.winner === seat;
  const pts = points(me);
  const rank = s.ranking.indexOf(seat) + 1;
  const others = s.players.filter(p => p.idx !== seat);
  const st = statsOf(me);
  h.games++;
  if (won) { h.wins++; h.streak++; h.bestStreak = Math.max(h.bestStreak, h.streak); } else h.streak = 0;
  h.best.score = Math.max(h.best.score, pts);
  h.best.mostCards = Math.max(h.best.mostCards, me.cards.length);
  h.best.patrons = Math.max(h.best.patrons, me.patrons.length);
  if (won) {
    h.best.fastestWin = h.best.fastestWin ? Math.min(h.best.fastestWin, s.round) : s.round;
    const second = Math.max(...others.map(points));
    h.best.margin = Math.max(h.best.margin, pts - second);
  }
  const t = h.totals;
  t.points += pts; t.cards += me.cards.length; t.patrons += me.patrons.length; t.treats += st.taken;
  t.gold += st.goldSpent; t.reserved += st.reserved; t.rounds += s.round;
  let kind = mode === 'local' ? 'friends' : 'online';
  if (others.every(p => p.kind === 'cpu')) {
    const lv = ['hard', 'normal', 'easy'].find(l => others.some(p => (p.level || 'normal') === l));
    kind = lv || 'normal';
  }
  h.vs[kind] = h.vs[kind] || [0, 0];
  h.vs[kind][won ? 0 : 1]++;
  h.recent = [{ d: Date.now(), won, pts, rank, n: s.players.length, rounds: s.round, kind, mode: s.mode,
    opp: others.map(p => p.name).join(', ') }, ...h.recent].slice(0, 20);
  saveHof(h);
  return h;
}

// ---------- shared SVG helpers ----------
const svgOpen = (w, h, label) => `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}">`;
const niceMax = (v, goal = 15) => Math.max(goal + 3, Math.ceil(v / 5) * 5);

/** Line chart of every player's score after each round. */
export function scoreRaceSVG(s) {
  const hist = (s.history && s.history.length > 1) ? s.history : [s.players.map(() => 0), s.players.map(points)];
  const W = 340, H = 230, L = 26, R = 62, T = 10, B = 36;
  const n = hist.length - 1;
  const goal = s.goal || 15;
  const maxY = niceMax(Math.max(...hist.flat()), goal);
  const x = i => L + (W - L - R) * (n ? i / n : 0);
  const y = v => T + (H - T - B) * (1 - v / maxY);
  let g = '';
  for (let v = 0; v <= maxY; v += 5) {
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    g += `<text x="${L - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${v}</text>`;
  }
  g += `<line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" class="grid goal"/>`;
  g += `<text x="${L + 4}" y="${y(goal) - 4}" class="tick goal-label">goal ${goal}</text>`;
  const step = Math.max(1, Math.ceil(n / 6));
  for (let i = 0; i <= n; i += step) if (n - i >= step / 2 || i === n) g += `<text x="${x(i)}" y="${H - B + 15}" class="tick" text-anchor="middle">${i}</text>`;
  if (n % step) g += `<text x="${x(n)}" y="${H - B + 15}" class="tick" text-anchor="middle">${n}</text>`;
  g += `<text x="${L + (W - L - R) / 2}" y="${H - 3}" class="tick" text-anchor="middle">Round</text>`;
  // Lines, end markers and direct labels (nudged apart so they don't collide).
  const ends = s.players.map((p, k) => ({ k, v: hist[n][k], y: y(hist[n][k]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  const labelY = {}; ends.forEach(e => { labelY[e.k] = e.y; });
  s.players.forEach((p, k) => {
    const d = hist.map((row, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(row[k]).toFixed(1)}`).join('');
    g += `<path d="${d}" fill="none" stroke="${SERIES[k]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    g += `<circle cx="${x(n)}" cy="${y(hist[n][k])}" r="4" fill="${SERIES[k]}" stroke="var(--panel)" stroke-width="2"/>`;
    g += `<text x="${x(n) + 8}" y="${labelY[k] + 4}" class="dlabel">${esc(p.name.slice(0, 8))} ${hist[n][k]}</text>`;
  });
  g += `<line class="xhair" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none"/>`;
  g += `<rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" data-n="${n}" data-l="${L}" data-w="${W - L - R}"/>`;
  return svgOpen(W, H, `Score after each round. ${s.players.map(p => `${p.name} ended on ${points(p)}`).join('. ')}.`) + g + '</svg>';
}

/** Wire the crosshair + tooltip (hover or tap) on a score race chart. */
export function wireScoreRace(root, s) {
  const svg = root.querySelector('svg.chart'); if (!svg) return;
  const hit = svg.querySelector('.hit'), xh = svg.querySelector('.xhair');
  const tip = root.querySelector('.ctip');
  const hist = s.history && s.history.length > 1 ? s.history : [s.players.map(() => 0), s.players.map(points)];
  const n = +hit.dataset.n, L = +hit.dataset.l, Wd = +hit.dataset.w;
  const show = ev => {
    const r = svg.getBoundingClientRect();
    const vx = (ev.clientX - r.left) * (340 / r.width);
    const i = Math.max(0, Math.min(n, Math.round(((vx - L) / Wd) * n)));
    const px = L + Wd * (n ? i / n : 0);
    xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.style.display = '';
    const rows = s.players.map((p, k) => ({ p, k, v: hist[i][k] })).sort((a, b) => b.v - a.v)
      .map(({ p, k, v }) => `<div><i style="background:${SERIES[k]}"></i>${esc(p.name)}<b>${v}</b></div>`).join('');
    tip.innerHTML = `<div class="th">${i === 0 ? 'Start' : 'After round ' + i}</div>${rows}`;
    tip.hidden = false;
    const left = (px / 340) * r.width;
    tip.style.left = Math.min(Math.max(left - 70, 0), r.width - 140) + 'px';
  };
  const hide = () => { xh.style.display = 'none'; tip.hidden = true; };
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerdown', show);
  hit.addEventListener('pointerleave', hide);
}

export function legendHTML(s) {
  return `<div class="clegend">${s.players.map((p, k) => `<span><i style="background:${SERIES[k]}"></i><img src="${icon(p.avatar)}" alt="">${esc(p.name)}</span>`).join('')}</div>`;
}

/** Per-player statistics table (also the chart's table view). */
export function statsTableHTML(s) {
  const ps = s.ranking.map(i => s.players[i]);
  const col = (f) => ps.map(p => `<td>${f(p)}</td>`).join('');
  const cardPts = p => p.cards.reduce((a, id) => a + CARDS[id].points, 0);
  const best = p => p.cards.reduce((a, id) => Math.max(a, CARDS[id].points), 0);
  const byTreat = p => { const b = {}; for (const id of p.cards) b[CARDS[id].bonus] = (b[CARDS[id].bonus] || 0) + 1; return b; };
  const chips = p => { const b = byTreat(p); return `<span class="mchips">${TREATS.map(t => `<span class="cost t-${t}${b[t] ? '' : ' zero'}" title="${TREAT_NAMES[t]}">${b[t] || 0}</span>`).join('')}</span>`; };
  const rows = [
    ['Points', p => `<b>${points(p)}</b>`],
    ['\u2026 from cards', cardPts],
    ['\u2026 from patrons', p => p.patrons.length * patronPoints(p)],
    ...(s.mode === 'cafe' ? [['\u2026 from trios', p => trios(p) * TRIO_POINTS]] : []),
    ...(s.mode === 'furnish' ? [['Furniture', p => p.rooms.length]] : []),
    ['Cards adopted', p => p.cards.length],
    ['Tiers I\u00b7II\u00b7III', p => { const t = statsOf(p).tiers; return `${t[1]} \u00b7 ${t[2]} \u00b7 ${t[3]}`; }],
    ['Cards by treat', chips],
    ['Best card', p => best(p) ? best(p) + ' pts' : '\u2013'],
    ['Treats taken', p => statsOf(p).taken],
    ['Cards reserved', p => statsOf(p).reserved],
    ['Stars used', p => statsOf(p).goldSpent],
  ];
  return `<table class="stable"><colgroup><col class="lab">${ps.map(() => '<col>').join('')}</colgroup><thead><tr><th></th>${ps.map((p, k) => `<th><img src="${icon(p.avatar)}" alt=""><span>${esc(p.name)}</span></th>`).join('')}</tr></thead>
    <tbody>${rows.map(([l, f]) => `<tr><th scope="row">${l}</th>${col(f)}</tr>`).join('')}</tbody></table>`;
}

export function highlights(s, seat) {
  const mins = s.ended && s.started ? Math.max(1, Math.round((s.ended - s.started) / 60000)) : null;
  const all = s.players;
  const most = (f) => all.reduce((a, p) => (f(p) > f(a) ? p : a), all[0]);
  const mc = most(p => p.cards.length), mp = most(p => p.patrons.length);
  const out = [`${s.round} rounds${mins ? ` \u00b7 ${mins} min` : ''}`];
  out.push(`Most cards: ${esc(mc.name)} (${mc.cards.length})`);
  if (mp.patrons.length) out.push(`Most patrons: ${esc(mp.name)} (${mp.patrons.length})`);
  return out.join(' \u00b7 ');
}

// ---------- Hall of fame views ----------
const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '\u2013';
const tile = (label, value, sub = '') => `<div class="tile"><span class="tl">${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;

export function hofRecordsHTML(h) {
  return `<div class="tiles">
    ${tile('Games played', h.games)}
    ${tile('Wins', h.wins, pct(h.wins, h.games) + ' win rate')}
    ${tile('Best score', h.best.score || '\u2013')}
    ${tile('Fastest win', h.best.fastestWin ? h.best.fastestWin + ' rounds' : '\u2013')}
    ${tile('Best win streak', h.bestStreak, h.streak ? `current ${h.streak}` : '')}
    ${tile('Biggest win margin', h.best.margin ? '+' + h.best.margin : '\u2013')}
    ${tile('Most cards in a game', h.best.mostCards || '\u2013')}
    ${tile('Most patrons in a game', h.best.patrons || '\u2013')}
  </div>`;
}

export function hofTotalsHTML(h) {
  const t = h.totals;
  const vs = [['Computer \u00b7 easy', 'easy'], ['Computer \u00b7 normal', 'normal'], ['Computer \u00b7 hard', 'hard'], ['Friends on this phone', 'friends'], ['Online', 'online']]
    .map(([l, k]) => { const [w, lo] = h.vs[k] || [0, 0]; return `<tr><th scope="row">${l}</th><td>${w}</td><td>${lo}</td><td>${pct(w, w + lo)}</td></tr>`; }).join('');
  return `<div class="tiles small">
      ${tile('Points', t.points)}${tile('Cards adopted', t.cards)}${tile('Patrons', t.patrons)}
      ${tile('Treats taken', t.treats)}${tile('Golden stars', t.gold)}${tile('Rounds', t.rounds)}
    </div>
    <table class="stable vs"><thead><tr><th>Against</th><th>Won</th><th>Lost</th><th>Rate</th></tr></thead><tbody>${vs}</tbody></table>`;
}

/** Bar chart of your score in the most recent games (oldest on the left). */
export function recentSVG(h) {
  const games = h.recent.slice(0, 10).reverse();
  if (!games.length) return '<p class="note">No games yet. Finish a game to start your record.</p>';
  const W = 340, H = 170, L = 26, R = 8, T = 18, B = 22;
  const maxY = niceMax(Math.max(...games.map(g => g.pts)));
  const y = v => T + (H - T - B) * (1 - v / maxY);
  const slot = (W - L - R) / games.length;
  const bw = Math.min(22, slot * 0.6);
  let g = '';
  for (let v = 0; v <= maxY; v += 5) {
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    g += `<text x="${L - 6}" y="${y(v) + 4}" class="tick" text-anchor="end">${v}</text>`;
  }
  games.forEach((gm, i) => {
    const cx = L + slot * (i + 0.5), top = y(gm.pts), base = y(0);
    const hgt = Math.max(0, base - top), r = Math.min(4, hgt);
    g += `<path d="M${cx - bw / 2},${base}V${top + r}Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top}H${cx + bw / 2 - r}Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r}V${base}Z" fill="${SERIES[0]}"/>`;
    if (gm.won) g += `<text x="${cx}" y="${top - 5}" class="tick win" text-anchor="middle">\u2605</text>`;
    g += `<rect class="bhit" x="${cx - slot / 2}" y="${T}" width="${slot}" height="${H - T - B}" fill="transparent" data-i="${i}"/>`;
  });
  g += `<text x="${W - R}" y="${H - 6}" class="tick" text-anchor="end">\u2190 older \u00b7 newer \u2192</text>`;
  return svgOpen(W, H, `Your score in your last ${games.length} games: ${games.map(g => g.pts + (g.won ? ' (won)' : '')).join(', ')}`) + g + '</svg>';
}

export function wireRecent(root, h) {
  const svg = root.querySelector('svg.chart'); const tip = root.querySelector('.ctip');
  if (!svg || !tip) return;
  const games = h.recent.slice(0, 10).reverse();
  svg.querySelectorAll('.bhit').forEach(b => {
    const show = () => {
      const gm = games[+b.dataset.i];
      const r = svg.getBoundingClientRect(), br = b.getBoundingClientRect();
      tip.innerHTML = `<div class="th">${new Date(gm.d).toLocaleDateString()} \u00b7 ${gm.won ? 'Won \u2605' : 'Place ' + gm.rank + ' of ' + gm.n}</div><div>${gm.pts} points in ${gm.rounds} rounds</div><div class="note">${gm.mode && MODES[gm.mode] ? MODES[gm.mode].name + ' \u00b7 ' : ''}vs ${esc(gm.opp)}</div>`;
      tip.hidden = false;
      tip.style.left = Math.min(Math.max(br.left - r.left + br.width / 2 - 80, 0), r.width - 160) + 'px';
    };
    b.addEventListener('pointerenter', show); b.addEventListener('pointerdown', show);
    b.addEventListener('pointerleave', () => { tip.hidden = true; });
  });
}

export function recentListHTML(h) {
  return `<ul class="rlist">${h.recent.slice(0, 4).map(g => `<li><span class="${g.won ? 'w' : 'l'}">${g.won ? 'Won' : '#' + g.rank}</span>${g.pts} pts \u00b7 ${g.rounds} rnd<small>${g.mode && MODES[g.mode] ? MODES[g.mode].name + ' \u00b7 ' : ''}vs ${esc(g.opp)}</small></li>`).join('')}</ul>`;
}
