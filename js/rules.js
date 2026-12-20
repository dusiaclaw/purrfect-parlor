// Purrfect Parlor rules: card data and a pure game engine.
// State is plain JSON so it can be saved and sent over the network.

export const TREATS = ['fish', 'yarn', 'catnip', 'milk', 'mouse'];
export const GOLD = 'gold';
export const ALL_TOKENS = [...TREATS, GOLD];
export const TREAT_NAMES = { fish: 'Fish', yarn: 'Yarn', catnip: 'Catnip', milk: 'Milk', mouse: 'Toy mouse', gold: 'Golden star' };

export const WIN_POINTS = 15;
export const MAX_TOKENS = 10;
export const MAX_RESERVED = 3;
export const GOLD_COUNT = 5;
export const TOKENS_FOR = { 2: 4, 3: 5, 4: 7 };

// Cost patterns. Letters are offsets from the card's own treat:
// 0 = its own treat, 1..4 = the next treats in TREATS order (wrapping).
const T1 = [
  [0, { 1: 1, 2: 1, 3: 1, 4: 1 }],
  [0, { 1: 1, 2: 2, 3: 1, 4: 1 }],
  [0, { 1: 2, 2: 2, 4: 1 }],
  [0, { 0: 1, 1: 3, 3: 1 }],
  [0, { 1: 2, 3: 1 }],
  [0, { 2: 2, 3: 2 }],
  [0, { 4: 3 }],
  [1, { 2: 4 }],
];
const T2 = [
  [1, { 1: 3, 2: 2, 3: 2 }],
  [1, { 0: 2, 1: 3, 3: 3 }],
  [2, { 2: 4, 3: 2, 4: 1 }],
  [2, { 1: 5 }],
  [2, { 3: 5, 4: 3 }],
  [3, { 0: 6 }],
];
const T3 = [
  [3, { 1: 3, 2: 3, 3: 5, 4: 3 }],
  [4, { 1: 7 }],
  [4, { 0: 3, 1: 6, 4: 3 }],
  [5, { 0: 3, 1: 7 }],
];

function buildCards() {
  const cards = {};
  [T1, T2, T3].forEach((patterns, ti) => {
    const tier = ti + 1;
    TREATS.forEach((treat, k) => {
      patterns.forEach(([points, pat], pi) => {
        const cost = {};
        for (const off in pat) cost[TREATS[(k + Number(off)) % 5]] = pat[off];
        const id = `${tier}${treat[0]}${treat[1]}${pi}`;
        cards[id] = { id, tier, bonus: treat, points, cost };
      });
    });
  });
  return cards;
}
export const CARDS = buildCards();

export const PATRONS = {
  judge: { id: 'judge', name: 'Show Judge', points: 3, req: { fish: 4, milk: 4 } },
  critic: { id: 'critic', name: 'Caf\u00e9 Critic', points: 3, req: { yarn: 3, catnip: 3, mouse: 3 } },
  grandma: { id: 'grandma', name: 'Grandma Purl', points: 3, req: { yarn: 4, mouse: 4 } },
  vet: { id: 'vet', name: 'Dr. Mews', points: 3, req: { milk: 3, catnip: 3, fish: 3 } },
  girl: { id: 'girl', name: 'Little Pip', points: 3, req: { mouse: 3, milk: 3, yarn: 3 } },
  fisherman: { id: 'fisherman', name: 'Old Salt', points: 3, req: { fish: 4, catnip: 4 } },
};

// ---------- random ----------
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
const newStats = () => ({ taken: 0, reserved: 0, goldSpent: 0, tiers: { 1: 0, 2: 0, 3: 0 } });
function st(p) { return p.stats || (p.stats = newStats()); }
const zero = () => ({ fish: 0, yarn: 0, catnip: 0, milk: 0, mouse: 0, gold: 0 });

// ---------- setup ----------
/** seats: [{ name, kind: 'human'|'cpu'|'remote', level?, avatar?, peer? }] */
export function newGame(seats, seed = Date.now()) {
  const rand = rng(seed);
  const n = seats.length;
  const decks = { 1: [], 2: [], 3: [] };
  for (const c of Object.values(CARDS)) decks[c.tier].push(c.id);
  for (const t of [1, 2, 3]) shuffle(decks[t], rand);
  const market = { 1: [], 2: [], 3: [] };
  for (const t of [1, 2, 3]) market[t] = decks[t].splice(0, 4);
  const bank = zero();
  for (const t of TREATS) bank[t] = TOKENS_FOR[n];
  bank.gold = GOLD_COUNT;
  const patrons = shuffle(Object.keys(PATRONS), rand).slice(0, n + 1);
  return {
    v: 1, seed, turn: 0, round: 1, phase: 'play', finalRound: false, winner: null,
    players: seats.map((s, i) => ({ ...s, idx: i, tokens: zero(), cards: [], reserved: [], patrons: [], stats: newStats() })),
    bank, decks, market, patrons, log: [], lastAction: null, history: [seats.map(() => 0)], started: Date.now(),
  };
}

// ---------- queries ----------
export function bonuses(p) {
  const b = { fish: 0, yarn: 0, catnip: 0, milk: 0, mouse: 0 };
  for (const id of p.cards) b[CARDS[id].bonus]++;
  return b;
}
export function points(p) {
  let s = 0;
  for (const id of p.cards) s += CARDS[id].points;
  for (const id of p.patrons) s += PATRONS[id].points;
  return s;
}
export function tokenCount(p) { return ALL_TOKENS.reduce((s, t) => s + p.tokens[t], 0); }

/** What a player would pay for a card: { pay: {treat:n, gold:n}, ok } */
export function payment(p, card) {
  const b = bonuses(p);
  const pay = zero();
  let goldNeeded = 0;
  for (const t of TREATS) {
    const need = Math.max(0, (card.cost[t] || 0) - b[t]);
    const use = Math.min(need, p.tokens[t]);
    pay[t] = use;
    goldNeeded += need - use;
  }
  pay.gold = goldNeeded;
  return { pay, ok: goldNeeded <= p.tokens.gold };
}
export function canAfford(p, card) { return payment(p, card).ok; }

export function current(s) { return s.players[s.turn]; }

export function findCard(s, id) {
  for (const t of [1, 2, 3]) { const i = s.market[t].indexOf(id); if (i >= 0) return { where: 'market', tier: t, i }; }
  const p = current(s);
  const r = p.reserved.indexOf(id);
  if (r >= 0) return { where: 'reserved', i: r };
  return null;
}

export function eligiblePatrons(s, p) {
  const b = bonuses(p);
  return s.patrons.filter(id => Object.entries(PATRONS[id].req).every(([t, n]) => b[t] >= n));
}

/** Rule check for a token pick. Returns '' when legal, otherwise a reason. */
export function checkTake(s, pick) {
  const ts = TREATS.filter(t => (pick[t] || 0) > 0);
  if (pick.gold) return 'Golden stars come only from reserving.';
  const total = ts.reduce((a, t) => a + pick[t], 0);
  if (!total) return 'Pick some treats.';
  for (const t of ts) if (pick[t] > s.bank[t]) return 'Not enough left.';
  if (ts.length === 1 && pick[ts[0]] === 2) {
    if (s.bank[ts[0]] < 4) return 'Two of the same needs 4 in the pile.';
    return '';
  }
  if (ts.some(t => pick[t] > 1)) return 'Take 3 different, or 2 of one kind.';
  if (total > 3) return 'At most 3 treats.';
  if (total < 3) {
    // Fewer than 3 different is allowed only when fewer kinds are available.
    const avail = TREATS.filter(t => s.bank[t] > 0).length;
    if (total < Math.min(3, avail)) return 'Take 3 different treats.';
  }
  return '';
}

// ---------- actions ----------
// Actions: {type:'take', pick:{treat:n}} | {type:'reserve', id} | {type:'reserve', tier}
//          {type:'buy', id} | {type:'discard', give:{token:n}} | {type:'patron', id}
export function apply(state, action) {
  const s = structuredClone(state);
  if (s.phase === 'over') throw new Error('The game is over.');
  const p = current(s);
  const name = p.name;
  if (s.phase === 'discard' && action.type !== 'discard') throw new Error('Return treats first.');
  if (s.phase === 'patron' && action.type !== 'patron') throw new Error('Choose a patron first.');

  switch (action.type) {
    case 'take': {
      const why = checkTake(s, action.pick);
      if (why) throw new Error(why);
      for (const t of TREATS) { const n = action.pick[t] || 0; s.bank[t] -= n; p.tokens[t] += n; st(p).taken += n; }
      s.lastAction = { who: p.idx, type: 'take', pick: action.pick }; s.moveNo = (s.moveNo || 0) + 1;
      s.log.push(`${name} took ${fmt(action.pick)}`);
      return afterMain(s);
    }
    case 'reserve': {
      if (p.reserved.length >= MAX_RESERVED) throw new Error('You can hold only 3 reserved cards.');
      let id;
      if (action.tier) {
        if (!s.decks[action.tier].length) throw new Error('That deck is empty.');
        id = s.decks[action.tier].shift();
      } else {
        const f = findCard(s, action.id);
        if (!f || f.where !== 'market') throw new Error('That card is not in the market.');
        id = action.id;
        refill(s, f.tier, f.i);
      }
      p.reserved.push(id);
      st(p).reserved++;
      const gotGold = s.bank.gold > 0;
      if (gotGold) { s.bank.gold--; p.tokens.gold++; }
      s.lastAction = { who: p.idx, type: 'reserve', id, blind: !!action.tier }; s.moveNo = (s.moveNo || 0) + 1;
      s.log.push(`${name} reserved a ${action.tier ? 'face-down ' : ''}tier ${CARDS[id].tier} card${gotGold ? ' and got a golden star' : ''}`);
      return afterMain(s);
    }
    case 'buy': {
      const f = findCard(s, action.id);
      if (!f) throw new Error('You can\u2019t adopt that card.');
      const card = CARDS[action.id];
      const { pay, ok } = payment(p, card);
      if (!ok) throw new Error('Not enough treats.');
      for (const t of ALL_TOKENS) { p.tokens[t] -= pay[t]; s.bank[t] += pay[t]; }
      if (f.where === 'market') refill(s, f.tier, f.i); else p.reserved.splice(f.i, 1);
      p.cards.push(card.id);
      st(p).tiers[card.tier]++; st(p).goldSpent += pay.gold;
      s.lastAction = { who: p.idx, type: 'buy', id: card.id }; s.moveNo = (s.moveNo || 0) + 1;
      s.log.push(`${name} adopted a tier ${card.tier} card${card.points ? ` (+${card.points})` : ''}`);
      return afterMain(s);
    }
    case 'discard': {
      const give = action.give || {};
      const total = ALL_TOKENS.reduce((a, t) => a + (give[t] || 0), 0);
      if (total !== tokenCount(p) - MAX_TOKENS) throw new Error(`Return exactly ${tokenCount(p) - MAX_TOKENS}.`);
      for (const t of ALL_TOKENS) {
        const n = give[t] || 0;
        if (n < 0 || n > p.tokens[t]) throw new Error('You don\u2019t have those.');
        p.tokens[t] -= n; s.bank[t] += n;
      }
      s.log.push(`${name} returned ${fmt(give)}`);
      s.phase = 'play';
      return afterDiscard(s);
    }
    case 'patron': {
      const el = eligiblePatrons(s, p);
      if (!el.includes(action.id)) throw new Error('That patron won\u2019t visit yet.');
      takePatron(s, p, action.id);
      s.phase = 'play';
      return endTurn(s);
    }
  }
  throw new Error('Unknown action.');
}

function refill(s, tier, i) {
  const next = s.decks[tier].shift();
  if (next) s.market[tier][i] = next; else s.market[tier][i] = null;
}

function afterMain(s) {
  if (tokenCount(current(s)) > MAX_TOKENS) { s.phase = 'discard'; return s; }
  return afterDiscard(s);
}
function afterDiscard(s) {
  const p = current(s);
  const el = eligiblePatrons(s, p);
  if (el.length === 1) takePatron(s, p, el[0]);
  else if (el.length > 1) { s.phase = 'patron'; return s; }
  return endTurn(s);
}
function takePatron(s, p, id) {
  s.patrons.splice(s.patrons.indexOf(id), 1);
  p.patrons.push(id);
  s.log.push(`${PATRONS[id].name} visited ${p.name} (+3)`);
}
function endTurn(s) {
  const p = current(s);
  if (points(p) >= WIN_POINTS && !s.finalRound) { s.finalRound = true; s.log.push(`${p.name} reached ${WIN_POINTS}: last round!`); }
  const last = s.turn === s.players.length - 1;
  if (last && s.finalRound) { finish(s); return s; }
  s.turn = (s.turn + 1) % s.players.length;
  if (s.turn === 0) { s.round++; (s.history = s.history || []).push(s.players.map(points)); }
  // A player with no legal move passes automatically.
  if (!hasMove(s)) { s.log.push(`${current(s).name} had no move and passed`); return endTurn(s); }
  return s;
}
function finish(s) {
  s.phase = 'over';
  s.ended = Date.now();
  (s.history = s.history || []).push(s.players.map(points));
  const ranked = [...s.players].sort((a, b) => points(b) - points(a) || a.cards.length - b.cards.length);
  s.winner = ranked[0].idx;
  s.ranking = ranked.map(p => p.idx);
  s.log.push(`${ranked[0].name} wins!`);
}

export function hasMove(s) {
  const p = current(s);
  if (TREATS.some(t => s.bank[t] > 0)) return true;
  if (p.reserved.length < MAX_RESERVED && ([1, 2, 3].some(t => s.decks[t].length || s.market[t].some(Boolean)))) return true;
  const all = [...[1, 2, 3].flatMap(t => s.market[t]), ...p.reserved].filter(Boolean);
  return all.some(id => canAfford(p, CARDS[id]));
}

function fmt(m) {
  const parts = ALL_TOKENS.filter(t => m[t]).map(t => `${m[t]} ${TREAT_NAMES[t].toLowerCase()}`);
  return parts.join(', ') || 'nothing';
}

/** Every legal 'take' pick in the current state (used by the AI). */
export function legalTakes(s) {
  const out = [];
  const avail = TREATS.filter(t => s.bank[t] > 0);
  const k = Math.min(3, avail.length);
  const combos = (arr, k, start = 0, acc = []) => {
    if (acc.length === k) { out.push(Object.fromEntries(acc.map(t => [t, 1]))); return; }
    for (let i = start; i < arr.length; i++) combos(arr, k, i + 1, [...acc, arr[i]]);
  };
  if (k) combos(avail, k);
  for (const t of TREATS) if (s.bank[t] >= 4) out.push({ [t]: 2 });
  return out;
}
