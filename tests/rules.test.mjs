// Simulation tests: run many computer-only games and check rules invariants.
// Run: node tests/rules.test.mjs
import { newGame, rollForFirst, apply, CARDS, TREATS, ALL_TOKENS, tokensFor, GOLD_COUNT, MODE_IDS, PAWS, points, tokenCount, maxTokens, checkTake, isBlocked, pawTargets, pawsLeft, trios, bonuses } from '../js/rules.js';
import { chooseAction } from '../js/ai.js';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL:', msg); } };

ok(Object.keys(CARDS).length === 99, '99 cards');
for (const t of [1, 2, 3]) ok(Object.values(CARDS).filter(c => c.tier === t).length === [44, 33, 22][t - 1], `tier ${t} size`);

function conserved(s, n) {
  for (const t of ALL_TOKENS) {
    const total = s.bank[t] + s.players.reduce((a, p) => a + p.tokens[t], 0) + s.trays.flat().filter(x => x === t).length;
    const want = t === 'gold' ? GOLD_COUNT : tokensFor(s.mode, n);
    if (total !== want) return `${t}: ${total} != ${want}`;
  }
  return '';
}

const levels = ['easy', 'normal', 'hard'];
const wins = { easy: 0, normal: 0, hard: 0 };
let totalRounds = 0, games = 0, stuck = 0;
for (const mode of MODE_IDS) for (let g = 0; g < 150; g++) {
  const n = 2 + (g % 3);
  const seats = Array.from({ length: n }, (_, i) => ({ name: 'P' + i, kind: 'cpu', level: levels[(i + g) % 3] }));
  let s = newGame(seats, 1000 + g, mode, 'roll');
  let steps = 0;
  while (s.phase !== 'over' && steps < 2000) {
    const p = s.players[s.turn];
    const a = chooseAction(s, p.level, g * 31 + steps);
    if (!a) { stuck++; break; }
    try { s = apply(s, a); } catch (e) { ok(false, `${mode} game ${g} step ${steps}: ${e.message} ${JSON.stringify(a)}`); break; }
    const c = conserved(s, n); ok(!c, `conservation ${mode} game ${g}: ${c}`);
    for (const pl of s.players) {
      if (s.phase !== 'discard' || pl.idx !== s.turn) ok(tokenCount(pl) <= maxTokens(pl), `token limit game ${g}`);
      ok(pl.reserved.length <= 3, 'reserve limit');
      ok(pawsLeft(s, pl.idx) >= 0, 'paw limit');
      for (const t of ALL_TOKENS) ok(pl.tokens[t] >= 0, 'negative tokens');
    }
    ok(s.paws.every(w => [1, 2, 3].some(t => s.market[t].includes(w.id))), 'paws only on market cards');
    steps++;
  }
  ok(s.phase === 'over', `${mode} game ${g} finished (steps ${steps}, round ${s.round})`);
  if (s.phase === 'over') {
    ok(s.turn === (s.first + n - 1) % n, 'everyone had the same number of turns');
    games++; totalRounds += s.round;
    wins[s.players[s.winner].level]++;
    ok(points(s.players[s.winner]) >= s.goal, 'winner reached the goal');
  }
}

// Take rules
const s0 = newGame([{ name: 'A', kind: 'human' }, { name: 'B', kind: 'cpu' }], 1);
ok(checkTake(s0, { fish: 1, yarn: 1, milk: 1 }) === '', '3 different ok');
ok(checkTake(s0, { fish: 2 }) === '', '2 same ok with 4 in pile');
ok(checkTake(s0, { fish: 2, yarn: 1 }) !== '', '2+1 refused');
ok(checkTake(s0, { fish: 1, yarn: 1 }) !== '', '2 different refused when 3 available');
ok(checkTake(s0, { gold: 1 }) !== '', 'gold refused');

// Dice for the first turn: highest starts, ties roll again, and it is fair
for (const n of [2, 3, 4]) {
  const starts = Array(n).fill(0); let ties = 0;
  for (let i = 0; i < 12000; i++) {
    const { throws, first } = rollForFirst(n, i * 7919 + 13);
    const end = throws[throws.length - 1]; starts[first]++; if (throws.length > 1) ties++;
    ok(end.every((v, k) => k === first || v == null || v < end[first]), 'highest roll starts');
    ok(throws.flat().every(v => v == null || (v >= 1 && v <= 6)), 'dice show 1 to 6');
  }
  ok(starts.every(x => Math.abs(x / 12000 - 1 / n) < 0.02), `fair start for ${n}: ${starts}`);
  ok(ties > 0, 'ties happen');
}

// Mode rules
const throws = (fn, m) => { try { fn(); ok(false, m); } catch (_) {} };
const two = [{ name: 'A', kind: 'human' }, { name: 'B', kind: 'cpu' }];
// Plenty of 0-point cards, so everything is free, and no patrons to interrupt.
const rich = s => { s.patrons = []; for (const p of s.players) p.cards = Object.values(CARDS).filter(c => c.tier === 1 && !c.points).map(c => c.id); return s; };
{ // Café: take a whole tray; trays refill; no single treats
  const s = newGame(two, 7, 'cafe'); const tray = [...s.trays[0]];
  ok(s.trays.every(t => t.length === 3), 'trays start full');
  throws(() => apply(s, { type: 'take', pick: { fish: 2 } }), 'no single treats in cafe');
  const n = apply(s, { type: 'tray', i: 0 });
  ok(tokenCount(n.players[0]) === 3 && tray.every(t => n.players[0].tokens[t] > 0), 'took the tray');
  ok(n.trays[0].length === 3, 'tray refilled');
  const p = { ...s.players[0], cards: Object.keys(CARDS).slice(0, 3) };
  ok(trios(p) === 1, 'three personalities make a set');
}
{ // Territory: marking, blocking, pushing, returning paws
  let s = rich(newGame(two, 7, 'territory'));
  s = apply(s, { type: 'buy', id: s.market[1][0] });
  ok(s.phase === 'paw' && s.turn === 0, 'adopting asks for a paw');
  throws(() => apply(s, { type: 'take', pick: { fish: 2 } }), 'must place the paw first');
  const id = s.market[1][1]; s = apply(s, { type: 'paw', id });
  ok(s.turn === 1 && isBlocked(s, 1, id) && !isBlocked(s, 0, id), 'card is blocked for the rival only');
  throws(() => apply(s, { type: 'buy', id }), 'rival cannot adopt a marked card');
  throws(() => apply(s, { type: 'reserve', id }), 'rival cannot reserve a marked card');
  const pushed = apply(apply(s, { type: 'buy', id: s.market[1][2] }), { type: 'paw', id });
  ok(!isBlocked(pushed, 1, id) && pawsLeft(pushed, 0) === PAWS, 'push returns the paw');
  let k = apply(s, { type: 'reserve', tier: 1 }); k = apply(k, { type: 'buy', id });
  ok(pawsLeft(k, 0) === PAWS, 'adopting your marked card returns the paw');
  const oldest = structuredClone(k); oldest.paws = [0, 1, 2].map(i => ({ id: k.market[2][i], who: 0 }));
  const moved = apply(oldest, { type: 'paw', id: k.market[3][0] });
  ok(moved.paws.length === 3 && !moved.paws.some(w => w.id === k.market[2][0]), 'oldest paw moves');
}
{ // Furnish: unlocks and powers
  const own = (s, t) => Object.values(CARDS).filter(c => c.bonus === t).map(c => c.id);
  const s = rich(newGame(two, 7, 'furnish')); const p = s.players[0];
  p.cards = TREATS.flatMap(t => own(s, t).slice(-4));
  const b = apply(s, { type: 'buy', id: s.market[1][0] }).players[0];
  ok(b.rooms.length === 5, 'all furniture unlocks when its cards are owned');
  const f = newGame(two, 7, 'furnish');
  ok(checkTake(f, { fish: 1, yarn: 1, milk: 1, mouse: 1 }) !== '', '4 different refused');
  f.players[0].rooms = ['windowsill', 'box', 'cattree'];
  ok(checkTake(f, { fish: 1, yarn: 1, milk: 1, mouse: 1 }) === '' && checkTake(f, { fish: 1, yarn: 1, milk: 1 }) === '', 'window bed: 3 or 4 different');
  ok(apply(f, { type: 'reserve', tier: 1 }).players[0].tokens.gold === 2, 'box: 2 stars');
}

console.log(`games ${games}, avg rounds ${(totalRounds / games).toFixed(1)}, stuck ${stuck}, wins by level`, wins);
if (fails) { console.error(`${fails} failure(s)`); process.exit(1); }
console.log('all rules tests passed');
