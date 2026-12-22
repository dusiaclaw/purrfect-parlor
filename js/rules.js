// Purrfect Parlor rules: card data and a pure game engine.
// State is plain JSON so it can be saved and sent over the network.

export const TREATS = ['fish', 'yarn', 'catnip', 'milk', 'mouse'];
export const GOLD = 'gold';
export const ALL_TOKENS = [...TREATS, GOLD];
export const TREAT_NAMES = { fish: 'Fish', yarn: 'Yarn', catnip: 'Catnip', milk: 'Milk', mouse: 'Toy mouse', gold: 'Golden star' };

export const MAX_TOKENS = 10;
export const MAX_RESERVED = 3;
export const GOLD_COUNT = 5;
export const PAWS = 3;
const TOKENS_FOR = { 2: 4, 3: 5, 4: 7 };
const CAFE_TOKENS_FOR = { 2: 6, 3: 7, 4: 8 };
const TRAYS_FOR = { 2: 3, 3: 4, 4: 4 };
export const tokensFor = (mode, n) => (mode === 'cafe' ? CAFE_TOKENS_FOR : TOKENS_FOR)[n];

// ---------- modes ----------
export const MODES = {
  cafe: { name: 'Caf\u00e9', goal: 22, blurb: 'Take whole trays of treats and collect cat personalities.' },
  market: { name: 'Market', goal: 15, blurb: 'The classic: pick treats one by one and build your parlor.' },
  furnish: { name: 'Furnish', goal: 15, blurb: 'Your cats unlock furniture with lasting powers.' },
  territory: { name: 'Territory', goal: 15, blurb: 'Mark cards with paw prints so only you can adopt them.' },
};
export const MODE_IDS = Object.keys(MODES);

// Personalities (used in the Caf\u00e9 mode).
export const TRAITS = ['playful', 'sleepy', 'greedy'];
export const TRAIT_NAMES = { playful: 'Playful', sleepy: 'Sleepy', greedy: 'Greedy' };
export const TRIO_POINTS = 2;

// Furniture (used in the Furnish mode). Everyone can own every piece.
export const ROOMS = {
  windowsill: { name: 'Window bed', req: { milk: 2, catnip: 1 }, text: 'You may take 4 different treats instead of 3.' },
  cattree: { name: 'Cat tree', req: { mouse: 2, yarn: 1 }, text: 'You can hold 12 tokens instead of 10.' },
  box: { name: 'Cardboard box', req: { yarn: 2, fish: 1 }, text: 'You get 2 golden stars when you reserve a card.' },
  counter: { name: 'Caf\u00e9 counter', req: { fish: 3, mouse: 1 }, text: 'Tier 2 and 3 cards cost you 1 treat less.' },
  hammock: { name: 'Hammock', req: { catnip: 3, milk: 1 }, text: 'Each of your patrons is worth 5 points instead of 3.' },
};
export const ROOM_IDS = Object.keys(ROOMS);

// ---------- cards ----------
// 99 cards: 44 / 33 / 22. Cost patterns use offsets from the card's own treat:
// 0 = its own treat, 1..4 = the next treats in TREATS order (wrapping).
// The third item, when present, lists the only treats that get this pattern.
const T1 = [
  [0, { 1: 1, 3: 1, 4: 1 }],
  [0, { 1: 1, 3: 3 }],
  [0, { 0: 1, 1: 1, 2: 2 }],
  [0, { 1: 2, 2: 1, 3: 1 }],
  [0, { 0: 1, 2: 3 }],
  [0, { 0: 1, 3: 1, 4: 2 }],
  [0, { 0: 1, 2: 1, 4: 1 }],
  [1, { 1: 2, 3: 3 }],
  [0, { 1: 1, 2: 1, 4: 2 }, ['fish', 'yarn', 'catnip', 'milk']],
];
const T2 = [
  [1, { 1: 3, 3: 2 }],
  [1, { 0: 1, 2: 3, 4: 2 }],
  [1, { 1: 1, 2: 4, 3: 1 }],
  [2, { 0: 1, 3: 5, 4: 1 }],
  [2, { 1: 4, 2: 3 }],
  [3, { 0: 5, 3: 3 }],
  [2, { 0: 2, 1: 2, 4: 4 }, ['mouse', 'fish', 'yarn']],
];
const T3 = [
  [3, { 1: 4, 2: 3, 3: 4, 4: 2 }],
  [4, { 3: 7, 4: 2 }],
  [4, { 0: 2, 2: 6, 3: 4 }],
  [5, { 0: 3, 1: 6, 4: 4 }],
  [4, { 0: 3, 1: 4, 2: 3, 4: 3 }, ['catnip', 'milk']],
];

function buildCards() {
  const cards = {};
  let n = 0;
  [T1, T2, T3].forEach((patterns, ti) => {
    const tier = ti + 1;
    TREATS.forEach((treat, k) => {
      patterns.forEach(([points, pat, only], pi) => {
        if (only && !only.includes(treat)) return;
        const cost = {};
        for (const off in pat) cost[TREATS[(k + Number(off)) % 5]] = pat[off];
        const id = `${tier}${treat[0]}${treat[1]}${pi}`;
        cards[id] = { id, tier, bonus: treat, points, cost, trait: TRAITS[n++ % 3] };
      });
    });
  });
  return cards;
}
export const CARDS = buildCards();

// req: card bonuses needed. cafe: needs in the Caf\u00e9 mode (bonuses and personalities).
export const PATRON_POINTS = 3;
export const PATRONS = {
  fisherman: { id: 'fisherman', name: 'Old Salt', req: { fish: 5, mouse: 4 }, cafe: { fish: 3, greedy: 4 } },
  baker: { id: 'baker', name: 'Baker Crumb', req: { milk: 5, fish: 4 }, cafe: { milk: 3, greedy: 4 } },
  grandma: { id: 'grandma', name: 'Grandma Purl', req: { yarn: 5, milk: 4 }, cafe: { yarn: 3, sleepy: 4 } },
  gardener: { id: 'gardener', name: 'Miss Fern', req: { catnip: 4, milk: 3, yarn: 2 }, cafe: { catnip: 3, sleepy: 4 } },
  girl: { id: 'girl', name: 'Little Pip', req: { mouse: 4, catnip: 3, yarn: 2 }, cafe: { mouse: 3, playful: 4 } },
  vet: { id: 'vet', name: 'Dr. Mews', req: { milk: 4, mouse: 3, catnip: 2 }, cafe: { milk: 2, catnip: 2, sleepy: 3 } },
  judge: { id: 'judge', name: 'Show Judge', req: { fish: 3, yarn: 2, catnip: 2, mouse: 2 }, cafe: { fish: 2, yarn: 2, playful: 3 } },
  critic: { id: 'critic', name: 'Caf\u00e9 Critic', req: { yarn: 3, fish: 2, milk: 2, mouse: 2 }, cafe: { fish: 2, mouse: 2, greedy: 3 } },
  painter: { id: 'painter', name: 'Madame Smudge', req: { catnip: 3, yarn: 2, milk: 2, mouse: 2 }, cafe: { yarn: 2, catnip: 2, playful: 3 } },
  musician: { id: 'musician', name: 'Strumming Sam', req: { catnip: 4, fish: 3, mouse: 2 }, cafe: { catnip: 2, mouse: 2, playful: 3 } },
  postwoman: { id: 'postwoman', name: 'Postie Paula', req: { fish: 4, catnip: 3, mouse: 2 }, cafe: { fish: 2, milk: 2, greedy: 3 } },
  student: { id: 'student', name: 'Sleepy Theo', req: { yarn: 4, milk: 3, fish: 2 }, cafe: { milk: 2, yarn: 2, sleepy: 3 } },
};
export const patronReq = (mode, id) => (mode === 'cafe' ? PATRONS[id].cafe : PATRONS[id].req);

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
/** Everyone rolls a die; the highest starts and ties roll again. Each entry is one throw (null = not rolling). */
export function rollForFirst(n, seed) {
  const rand = rng(seed ^ 0x5bd1e995);
  for (let i = 0; i < 5; i++) rand();
  const throws = [];
  let left = Array.from({ length: n }, (_, i) => i);
  while (left.length > 1) {
    const row = Array(n).fill(null);
    for (const i of left) row[i] = 1 + Math.floor(rand() * 6);
    throws.push(row);
    const top = Math.max(...left.map(i => row[i]));
    left = left.filter(i => row[i] === top);
  }
  return { throws, first: left[0] };
}

/** seats as above. first: the seat that starts, or 'roll' to throw dice for it. */
export function newGame(seats, seed = Date.now(), mode = 'market', first = 0) {
  if (!MODES[mode]) mode = 'market';
  const rand = rng(seed);
  const n = seats.length;
  const decks = { 1: [], 2: [], 3: [] };
  for (const c of Object.values(CARDS)) decks[c.tier].push(c.id);
  for (const t of [1, 2, 3]) shuffle(decks[t], rand);
  const market = { 1: [], 2: [], 3: [] };
  for (const t of [1, 2, 3]) market[t] = decks[t].splice(0, 4);
  const bank = zero();
  for (const t of TREATS) bank[t] = tokensFor(mode, n);
  bank.gold = GOLD_COUNT;
  const patrons = shuffle(Object.keys(PATRONS), rand).slice(0, n + 1);
  const dice = first === 'roll' ? rollForFirst(n, seed) : null;
  if (dice) first = dice.first;
  const s = {
    v: 2, first, dice: dice && dice.throws, mode, goal: MODES[mode].goal, seed, turn: first, round: 1, phase: 'play', finalRound: false, winner: null,
    players: seats.map((s, i) => ({ ...s, idx: i, mode, rooms: [], tokens: zero(), cards: [], reserved: [], patrons: [], stats: newStats() })),
    bank, decks, market, patrons, log: [], lastAction: null, history: [seats.map(() => 0)], started: Date.now(),
    trays: [], paws: [],
  };
  if (mode === 'cafe') { s.trays = Array.from({ length: TRAYS_FOR[n] }, () => []); fillTrays(s); }
  return s;
}

// ---------- queries ----------
export function bonuses(p) {
  const b = { fish: 0, yarn: 0, catnip: 0, milk: 0, mouse: 0 };
  for (const id of p.cards) b[CARDS[id].bonus]++;
  return b;
}
export function traits(p) {
  const c = { playful: 0, sleepy: 0, greedy: 0 };
  for (const id of p.cards) c[CARDS[id].trait]++;
  return c;
}
/** Complete sets of all three personalities (Caf\u00e9 mode). */
export const trios = p => (p.mode === 'cafe' ? Math.min(...Object.values(traits(p))) : 0);
export const hasRoom = (p, id) => !!p.rooms && p.rooms.includes(id);
export const patronPoints = p => (hasRoom(p, 'hammock') ? 5 : PATRON_POINTS);
export const maxTokens = p => (hasRoom(p, 'cattree') ? 12 : MAX_TOKENS);
export function points(p) {
  let s = trios(p) * TRIO_POINTS + p.patrons.length * patronPoints(p);
  for (const id of p.cards) s += CARDS[id].points;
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
  // Caf\u00e9 counter: one treat less on tier 2 and 3 cards.
  if (card.tier > 1 && hasRoom(p, 'counter')) {
    if (goldNeeded > 0) goldNeeded--;
    else { const t = TREATS.reduce((a, x) => (pay[x] > pay[a] ? x : a)); if (pay[t] > 0) pay[t]--; }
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

/** Paw print on a market card: the seat that owns it, or -1 (Territory mode). */
export function pawOn(s, id) { const w = (s.paws || []).find(w => w.id === id); return w ? w.who : -1; }
export function isBlocked(s, seat, id) { const w = pawOn(s, id); return w >= 0 && w !== seat; }
export const pawsLeft = (s, seat) => PAWS - (s.paws || []).filter(w => w.who === seat).length;
/** Market cards the current player may mark or clear. */
export function pawTargets(s) {
  return [1, 2, 3].flatMap(t => s.market[t]).filter(id => id && pawOn(s, id) !== s.turn);
}

const meets = (have, req) => Object.entries(req).every(([k, n]) => have[k] >= n);
export function eligiblePatrons(s, p) {
  const have = { ...bonuses(p), ...traits(p) };
  return s.patrons.filter(id => meets(have, patronReq(s.mode, id)));
}
/** How many different treats this player may take at once. */
export const maxDifferent = p => (hasRoom(p, 'windowsill') ? 4 : 3);

/** Rule check for a token pick. Returns '' when legal, otherwise a reason. */
export function checkTake(s, pick) {
  if (s.mode === 'cafe') return 'Take a whole tray.';
  const most = maxDifferent(current(s));
  const ts = TREATS.filter(t => (pick[t] || 0) > 0);
  if (pick.gold) return 'Golden stars come only from reserving.';
  const total = ts.reduce((a, t) => a + pick[t], 0);
  if (!total) return 'Pick some treats.';
  for (const t of ts) if (pick[t] > s.bank[t]) return 'Not enough left.';
  if (ts.length === 1 && pick[ts[0]] === 2) {
    if (s.bank[ts[0]] < 4) return 'Two of the same needs 4 in the pile.';
    return '';
  }
  if (ts.some(t => pick[t] > 1)) return `Take ${most} different, or 2 of one kind.`;
  if (total > most) return `At most ${most} treats.`;
  if (total < 3) {
    // Fewer than 3 different is allowed only when fewer kinds are available.
    const avail = TREATS.filter(t => s.bank[t] > 0).length;
    if (total < Math.min(3, avail)) return 'Take 3 different treats.';
  }
  return '';
}

// ---------- actions ----------
// Actions: {type:'take', pick:{treat:n}} | {type:'reserve', id} | {type:'reserve', tier}
//          {type:'tray', i} (Caf\u00e9) | {type:'paw', id} or {type:'paw', skip:true} (Territory)
//          {type:'buy', id} | {type:'discard', give:{token:n}} | {type:'patron', id}
export function apply(state, action) {
  const s = structuredClone(state);
  if (s.phase === 'over') throw new Error('The game is over.');
  const p = current(s);
  const name = p.name;
  if (s.phase === 'discard' && action.type !== 'discard') throw new Error('Return treats first.');
  if (s.phase === 'patron' && action.type !== 'patron') throw new Error('Choose a patron first.');
  if (s.phase === 'paw' && action.type !== 'paw') throw new Error('Place your paw print first.');
  if (s.phase === 'play' && ['discard', 'patron', 'paw'].includes(action.type)) throw new Error('You can\u2019t do that now.');

  switch (action.type) {
    case 'take': {
      const why = checkTake(s, action.pick);
      if (why) throw new Error(why);
      for (const t of TREATS) { const n = action.pick[t] || 0; s.bank[t] -= n; p.tokens[t] += n; st(p).taken += n; }
      s.lastAction = { who: p.idx, type: 'take', pick: action.pick }; s.moveNo = (s.moveNo || 0) + 1;
      s.log.push(`${name} took ${fmt(action.pick)}`);
      return afterMain(s);
    }
    case 'tray': {
      const tray = s.trays && s.trays[action.i];
      if (!tray || !tray.length) throw new Error('That tray is empty.');
      const pick = trayPick(tray);
      for (const t of TREATS) { const n = pick[t] || 0; p.tokens[t] += n; st(p).taken += n; }
      s.trays[action.i] = [];
      s.lastAction = { who: p.idx, type: 'take', pick, tray: true }; s.moveNo = (s.moveNo || 0) + 1;
      s.log.push(`${name} took a tray: ${fmt(pick)}`);
      return afterMain(s);
    }
    case 'paw': {
      s.phase = 'play';
      if (!action.skip) {
        if (!pawTargets(s).includes(action.id)) throw new Error('You can\u2019t put a paw there.');
        const c = CARDS[action.id];
        const rival = pawOn(s, action.id);
        if (rival >= 0) {
          s.paws = s.paws.filter(w => w.id !== action.id);
          s.log.push(`${name} pushed ${s.players[rival].name}\u2019s paw off a tier ${c.tier} card`);
        } else {
          // All paws in use: the oldest one moves.
          if (!pawsLeft(s, p.idx)) s.paws.splice(s.paws.findIndex(w => w.who === p.idx), 1);
          s.paws.push({ id: action.id, who: p.idx });
          s.log.push(`${name} marked a tier ${c.tier} card`);
        }
        s.lastAction = { who: p.idx, type: 'paw', id: action.id, push: rival >= 0 ? rival : null }; s.moveNo = (s.moveNo || 0) + 1;
      }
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
        if (isBlocked(s, p.idx, action.id)) throw new Error('That card has another player\u2019s paw on it.');
        id = action.id;
        refill(s, f.tier, f.i);
      }
      p.reserved.push(id);
      st(p).reserved++;
      s.paws = (s.paws || []).filter(w => w.id !== id);
      const stars = Math.min(s.bank.gold, hasRoom(p, 'box') ? 2 : 1);
      s.bank.gold -= stars; p.tokens.gold += stars;
      s.lastAction = { who: p.idx, type: 'reserve', id, blind: !!action.tier }; s.moveNo = (s.moveNo || 0) + 1;
      s.log.push(`${name} reserved a ${action.tier ? 'face-down ' : ''}tier ${CARDS[id].tier} card${stars ? ` and got ${stars === 1 ? 'a golden star' : stars + ' golden stars'}` : ''}`);
      return afterMain(s);
    }
    case 'buy': {
      const f = findCard(s, action.id);
      if (!f) throw new Error('You can\u2019t adopt that card.');
      if (isBlocked(s, p.idx, action.id)) throw new Error('That card has another player\u2019s paw on it.');
      const card = CARDS[action.id];
      const { pay, ok } = payment(p, card);
      if (!ok) throw new Error('Not enough treats.');
      for (const t of ALL_TOKENS) { p.tokens[t] -= pay[t]; s.bank[t] += pay[t]; }
      if (f.where === 'market') refill(s, f.tier, f.i); else p.reserved.splice(f.i, 1);
      p.cards.push(card.id);
      s.paws = (s.paws || []).filter(w => w.id !== card.id);
      st(p).tiers[card.tier]++; st(p).goldSpent += pay.gold;
      s.lastAction = { who: p.idx, type: 'buy', id: card.id }; s.moveNo = (s.moveNo || 0) + 1;
      s.log.push(`${name} adopted a tier ${card.tier} card${card.points ? ` (+${card.points})` : ''}`);
      if (s.mode === 'furnish') furnish(s, p);
      if (s.mode === 'territory' && pawTargets(s).length) { s.phase = 'paw'; return s; }
      return afterMain(s);
    }
    case 'discard': {
      const give = action.give || {};
      const total = ALL_TOKENS.reduce((a, t) => a + (give[t] || 0), 0);
      if (total !== tokenCount(p) - maxTokens(p)) throw new Error(`Return exactly ${tokenCount(p) - maxTokens(p)}.`);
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

export function trayPick(tray) { const m = {}; for (const t of tray) m[t] = (m[t] || 0) + 1; return m; }
/** Top every tray up to 3 treats, drawn at random from the bank. */
function fillTrays(s) {
  const rand = rng((s.seed ^ Math.imul((s.moveNo || 0) + 1, 2654435761)) | 0);
  rand(); rand();
  for (const tray of s.trays) while (tray.length < 3) {
    const pool = TREATS.flatMap(t => Array(s.bank[t]).fill(t));
    if (!pool.length) return;
    // At most 2 of a kind on one tray, unless nothing else is left.
    const ok = pool.filter(t => tray.filter(x => x === t).length < 2);
    const from = ok.length ? ok : pool;
    const t = from[Math.floor(rand() * from.length)];
    s.bank[t]--; tray.push(t);
  }
}
function furnish(s, p) {
  const b = bonuses(p);
  for (const id of ROOM_IDS) if (!hasRoom(p, id) && meets(b, ROOMS[id].req)) {
    p.rooms.push(id);
    s.log.push(`${p.name} unlocked the ${ROOMS[id].name.toLowerCase()}`);
  }
}

function refill(s, tier, i) {
  const next = s.decks[tier].shift();
  if (next) s.market[tier][i] = next; else s.market[tier][i] = null;
}

function afterMain(s) {
  if (tokenCount(current(s)) > maxTokens(current(s))) { s.phase = 'discard'; return s; }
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
  s.log.push(`${PATRONS[id].name} visited ${p.name} (+${patronPoints(p)})`);
}
function endTurn(s) {
  const p = current(s);
  if (s.mode === 'cafe') fillTrays(s);
  if (points(p) >= s.goal && !s.finalRound) { s.finalRound = true; s.log.push(`${p.name} reached ${s.goal}: last round!`); }
  // A round ends just before the starting player's next turn, so everyone gets the same number of turns.
  const next = (s.turn + 1) % s.players.length;
  const last = next === (s.first || 0);
  if (last && s.finalRound) { finish(s); return s; }
  s.turn = next;
  if (last) { s.round++; (s.history = s.history || []).push(s.players.map(points)); }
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
  if (s.mode === 'cafe' ? s.trays.some(t => t.length) : TREATS.some(t => s.bank[t] > 0)) return true;
  if (p.reserved.length < MAX_RESERVED && ([1, 2, 3].some(t => s.decks[t].length || s.market[t].some(id => id && !isBlocked(s, p.idx, id))))) return true;
  const all = [...[1, 2, 3].flatMap(t => s.market[t]), ...p.reserved].filter(Boolean);
  return all.some(id => canAfford(p, CARDS[id]) && !isBlocked(s, p.idx, id));
}

function fmt(m) {
  const parts = ALL_TOKENS.filter(t => m[t]).map(t => `${m[t]} ${TREAT_NAMES[t].toLowerCase()}`);
  return parts.join(', ') || 'nothing';
}

/** Every legal 'take' pick in the current state (used by the AI). */
export function legalTakes(s) {
  const out = [];
  const avail = TREATS.filter(t => s.bank[t] > 0);
  const most = maxDifferent(current(s));
  const k = Math.min(3, avail.length);
  const combos = (arr, k, start = 0, acc = []) => {
    if (acc.length === k) { out.push(Object.fromEntries(acc.map(t => [t, 1]))); return; }
    for (let i = start; i < arr.length; i++) combos(arr, k, i + 1, [...acc, arr[i]]);
  };
  if (k) combos(avail, k);
  if (most > 3 && avail.length > 3) combos(avail, 4);
  for (const t of TREATS) if (s.bank[t] >= 4) out.push({ [t]: 2 });
  return out;
}
