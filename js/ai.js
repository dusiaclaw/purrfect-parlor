// Computer players. Levels: easy, normal, hard.
import { TREATS, ALL_TOKENS, CARDS, MAX_RESERVED, TRIO_POINTS, ROOMS, ROOM_IDS,
  patronReq, traits, maxTokens, patronPoints, hasRoom, isBlocked, pawOn, pawTargets, trayPick, bonuses, points, payment, canAfford, current, legalTakes, tokenCount, eligiblePatrons, rng } from './rules.js';

const W = {
  easy: { pts: 2, bonus: 0.6, patron: 0.2, trio: 0.3, noise: 3.0, reserve: 0.05 },
  normal: { pts: 3, bonus: 1.0, patron: 0.6, trio: 0.7, noise: 0.6, reserve: 0.25 },
  hard: { pts: 3.4, bonus: 1.2, patron: 0.9, trio: 0.9, noise: 0.1, reserve: 0.1 },
};

const marketCards = s => [1, 2, 3].flatMap(t => s.market[t]).filter(Boolean);
/** Market cards the current player can use (not marked by a rival). */
function visibleCards(s) { return marketCards(s).filter(id => !isBlocked(s, s.turn, id)); }

/** How many tokens short the player is for a card (after bonuses, gold counted). */
function shortfall(p, card) { return Math.max(0, payment(p, card).pay.gold - p.tokens.gold); }

// How much closer a card brings the player to patrons (and furniture).
function goalValue(s, p, card, w) {
  const have = { ...bonuses(p), ...traits(p) };
  const toward = (req, worth) => {
    let gain = 0, left = 0;
    for (const k in req) {
      const need = Math.max(0, req[k] - have[k]);
      left += need;
      if (need && (k === card.bonus || k === card.trait)) gain++;
    }
    return gain ? worth * gain / left : 0;
  };
  let v = 0;
  for (const id of s.patrons) v += toward(patronReq(s.mode, id), w.patron * patronPoints(p));
  if (s.mode === 'furnish') for (const id of ROOM_IDS) if (!hasRoom(p, id)) v += toward(ROOMS[id].req, w.patron * 1.6);
  if (s.mode === 'cafe') {
    const c = Object.entries(traits(p));
    const low = Math.min(...c.map(x => x[1]));
    const atLow = c.filter(x => x[1] === low).map(x => x[0]);
    if (atLow.includes(card.trait)) v += w.pts * TRIO_POINTS * w.trio / atLow.length;
  }
  return v;
}

/** Desirability of owning a card (ignores cost). */
function cardValue(s, p, card, w) {
  const myPts = points(p);
  let v = card.points * w.pts;
  // Bonuses matter less late in the game.
  const lateness = Math.min(1, myPts / s.goal);
  v += w.bonus * (1.6 - lateness);
  // Usefulness of the bonus for other visible cards.
  let useful = 0;
  for (const id of visibleCards(s)) if (CARDS[id].cost[card.bonus]) useful += 0.15;
  v += useful * w.bonus;
  v += goalValue(s, p, card, w);
  // Winning move.
  if (myPts + card.points >= s.goal) v += 50;
  return v;
}

function costOf(p, card) {
  const { pay } = payment(p, card);
  return ALL_TOKENS.reduce((a, t) => a + pay[t], 0) + pay.gold * 0.5;
}

export function chooseAction(s, level = 'normal', seed = Date.now()) {
  const rand = rng(seed ^ (s.turn * 7919) ^ (s.round * 104729));
  const w = W[level] || W.normal;
  const p = current(s);
  const noise = () => (rand() - 0.5) * w.noise;

  if (s.phase === 'discard') return { type: 'discard', give: chooseDiscard(s, p) };
  if (s.phase === 'patron') {
    const el = eligiblePatrons(s, p);
    return { type: 'patron', id: el[0] };
  }

  if (s.phase === 'paw') return choosePaw(s, p, w, noise);

  const pool = [...visibleCards(s), ...p.reserved];
  // 1. Buy the best affordable card.
  let best = null;
  for (const id of pool) {
    const c = CARDS[id];
    if (!canAfford(p, c)) continue;
    const score = cardValue(s, p, c, w) - costOf(p, c) * 0.35 + noise();
    if (!best || score > best.score) best = { score, id };
  }
  // 2. Pick a target card to work toward.
  let target = null;
  for (const id of pool) {
    const c = CARDS[id];
    const short = shortfall(p, c);
    if (short === 0) continue;
    const score = cardValue(s, p, c, w) / (1 + short) + noise() * 0.3;
    if (!target || score > target.score) target = { score, id, short };
  }
  if (best && (!target || best.score > target.score * 0.8 - 0.5)) return { type: 'buy', id: best.id };

  // 3. Take tokens that help the target.
  const cafe = s.mode === 'cafe';
  const takes = cafe ? s.trays.map((tr, i) => ({ ...trayPick(tr), i })).filter(x => s.trays[x.i].length) : legalTakes(s);
  const asAction = pick => cafe ? { type: 'tray', i: pick.i } : { type: 'take', pick };
  const limit = maxTokens(p);
  const room = limit - tokenCount(p);
  let bestTake = null;
  if (takes.length && room > 0) {
    const tc = target ? CARDS[target.id] : null;
    const b = bonuses(p);
    for (const pick of takes) {
      let score = noise() * 0.5;
      for (const t of TREATS) {
        const n = pick[t] || 0;
        if (!n) continue;
        if (tc) {
          const need = Math.max(0, (tc.cost[t] || 0) - b[t] - p.tokens[t]);
          score += Math.min(n, need) * 1.5;
        }
        // General usefulness across the market.
        for (const id of pool) { const c = CARDS[id]; if ((c.cost[t] || 0) > b[t] + p.tokens[t]) score += 0.08 * n; }
      }
      const total = TREATS.reduce((a, t) => a + (pick[t] || 0), 0);
      if (total > room) score -= (total - room) * 1.2;
      if (!bestTake || score > bestTake.score) bestTake = { score, pick };
    }
  }

  // 4. Reserve a strong card when taking is poor.
  const canReserve = p.reserved.length < MAX_RESERVED;
  if (canReserve) {
    let rbest = null;
    for (const id of visibleCards(s)) {
      const c = CARDS[id];
      const sc = cardValue(s, p, c, w) / (1 + shortfall(p, c) * 0.6) + (s.bank.gold > 0 ? 0.8 : 0) + noise();
      if (!rbest || sc > rbest.sc) rbest = { sc, id };
    }
    const takeScore = bestTake ? bestTake.score : -Infinity;
    if (rbest && (takeScore < 1.5 || rand() < w.reserve * 0.3) && (rand() < w.reserve + (takeScore < 1 ? 0.5 : 0))) {
      if (tokenCount(p) < limit || s.bank.gold === 0) return { type: 'reserve', id: rbest.id };
    }
  }
  if (bestTake && bestTake.score > -2) return asAction(bestTake.pick);
  if (best) return { type: 'buy', id: best.id };
  if (canReserve) {
    const id = visibleCards(s)[0];
    if (id) return { type: 'reserve', id };
    for (const t of [1, 2, 3]) if (s.decks[t].length) return { type: 'reserve', tier: t };
  }
  if (takes.length) return asAction(takes[0]);
  return null;
}

function chooseDiscard(s, p) {
  let extra = tokenCount(p) - maxTokens(p);
  const give = {};
  const b = bonuses(p);
  // Return the treats we need least (most surplus), never gold first.
  const want = {};
  for (const t of TREATS) {
    want[t] = 0;
    for (const id of [...visibleCards(s), ...p.reserved]) want[t] += Math.max(0, (CARDS[id].cost[t] || 0) - b[t]);
  }
  while (extra > 0) {
    const t = TREATS.filter(t => p.tokens[t] - (give[t] || 0) > 0)
      .sort((a, c) => (want[a] - (p.tokens[a] - (give[a] || 0))) - (want[c] - (p.tokens[c] - (give[c] || 0))))[0] || 'gold';
    give[t] = (give[t] || 0) + 1;
    extra--;
  }
  return give;
}

/** Territory: mark the card we want next, or push a rival off one we could use sooner. */
function choosePaw(s, p, w, noise) {
  let best = null;
  for (const id of pawTargets(s)) {
    const c = CARDS[id];
    const short = shortfall(p, c);
    let v = cardValue(s, p, c, w) / (1.5 + short) + noise() * 0.3;
    if (pawOn(s, id) >= 0) v = v * 0.7 + c.points * 0.25; // clearing also hurts the rival
    if (!best || v > best.v) best = { v, id };
  }
  return best ? { type: 'paw', id: best.id } : { type: 'paw', skip: true };
}
