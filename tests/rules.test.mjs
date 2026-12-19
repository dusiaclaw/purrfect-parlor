// Simulation tests: run many computer-only games and check rules invariants.
// Run: node tests/rules.test.mjs
import { newGame, apply, CARDS, TREATS, ALL_TOKENS, TOKENS_FOR, GOLD_COUNT, points, tokenCount, checkTake } from '../js/rules.js';
import { chooseAction } from '../js/ai.js';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.error('FAIL:', msg); } };

ok(Object.keys(CARDS).length === 90, '90 cards');
for (const t of [1, 2, 3]) ok(Object.values(CARDS).filter(c => c.tier === t).length === [40, 30, 20][t - 1], `tier ${t} size`);

function conserved(s, n) {
  for (const t of ALL_TOKENS) {
    const total = s.bank[t] + s.players.reduce((a, p) => a + p.tokens[t], 0);
    const want = t === 'gold' ? GOLD_COUNT : TOKENS_FOR[n];
    if (total !== want) return `${t}: ${total} != ${want}`;
  }
  return '';
}

const levels = ['easy', 'normal', 'hard'];
const wins = { easy: 0, normal: 0, hard: 0 };
let totalRounds = 0, games = 0, stuck = 0;
for (let g = 0; g < 300; g++) {
  const n = 2 + (g % 3);
  const seats = Array.from({ length: n }, (_, i) => ({ name: 'P' + i, kind: 'cpu', level: levels[(i + g) % 3] }));
  let s = newGame(seats, 1000 + g);
  let steps = 0;
  while (s.phase !== 'over' && steps < 2000) {
    const p = s.players[s.turn];
    const a = chooseAction(s, p.level, g * 31 + steps);
    if (!a) { stuck++; break; }
    try { s = apply(s, a); } catch (e) { ok(false, `game ${g} step ${steps}: ${e.message} ${JSON.stringify(a)}`); break; }
    const c = conserved(s, n); ok(!c, `conservation game ${g}: ${c}`);
    for (const pl of s.players) {
      if (s.phase !== 'discard' || pl.idx !== s.turn) ok(tokenCount(pl) <= 10, `token limit game ${g}`);
      ok(pl.reserved.length <= 3, 'reserve limit');
      for (const t of ALL_TOKENS) ok(pl.tokens[t] >= 0, 'negative tokens');
    }
    steps++;
  }
  ok(s.phase === 'over', `game ${g} finished (steps ${steps}, round ${s.round})`);
  if (s.phase === 'over') {
    games++; totalRounds += s.round;
    wins[s.players[s.winner].level]++;
    ok(points(s.players[s.winner]) >= 15, 'winner has 15+');
  }
}

// Take rules
const s0 = newGame([{ name: 'A', kind: 'human' }, { name: 'B', kind: 'cpu' }], 1);
ok(checkTake(s0, { fish: 1, yarn: 1, milk: 1 }) === '', '3 different ok');
ok(checkTake(s0, { fish: 2 }) === '', '2 same ok with 4 in pile');
ok(checkTake(s0, { fish: 2, yarn: 1 }) !== '', '2+1 refused');
ok(checkTake(s0, { fish: 1, yarn: 1 }) !== '', '2 different refused when 3 available');
ok(checkTake(s0, { gold: 1 }) !== '', 'gold refused');

console.log(`games ${games}, avg rounds ${(totalRounds / games).toFixed(1)}, stuck ${stuck}, wins by level`, wins);
if (fails) { console.error(`${fails} failure(s)`); process.exit(1); }
console.log('all rules tests passed');
