// HTML builders for the game board. All user-provided text goes through esc().
import { TREATS, ALL_TOKENS, CARDS, PATRONS, TREAT_NAMES, TRAITS, TRAIT_NAMES, ROOMS, ROOM_IDS,
  bonuses, traits, points, canAfford, payment, patronReq, patronPoints, hasRoom, pawsLeft, MAX_RESERVED } from './rules.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const AVATARS = ['av-grey', 'av-calico', 'av-black', 'av-siamese'];
export const icon = name => `assets/icons/${name}.png`;
export const cardArt = c => `assets/cards/t${c.tier}-${c.bonus}.webp`;
export const backArt = tier => `assets/cards/back${tier}.webp`;

// The board tells the builders which mode is being played.
let M = 'market';
export const viewMode = m => { M = m || 'market'; };

const TRAIT_ICONS = { playful: 'feather', sleepy: 'sleepy', greedy: 'bowl' };
export const traitImg = t => `<img class="trait" src="${icon(TRAIT_ICONS[t])}" alt="${TRAIT_NAMES[t]}">`;
// One colour per seat (the same order as the score chart).
const SEAT_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600'];
export const pawSVG = seat => `<svg class="paw" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11.2" fill="${SEAT_COLORS[seat]}" stroke="#fff" stroke-width="1.6"/><g fill="#fff"><ellipse cx="12" cy="15.4" rx="4.3" ry="3.5"/><ellipse cx="6.7" cy="11" rx="1.7" ry="2.2"/><ellipse cx="10.1" cy="7.8" rx="1.7" ry="2.3"/><ellipse cx="13.9" cy="7.8" rx="1.7" ry="2.3"/><ellipse cx="17.3" cy="11" rx="1.7" ry="2.2"/></g></svg>`;

/** Chips for a patron's or a furniture's needs: treats and personalities. */
export function reqChips(req, cls = 'cost') {
  return costChips(req, cls) + TRAITS.filter(t => req[t]).map(t => `<span class="treq${cls.includes('big') ? ' big' : ''}" aria-label="${req[t]} ${TRAIT_NAMES[t]}"><b>${req[t]}</b>${traitImg(t)}</span>`).join('');
}
export const reqText = req => [...TREATS.filter(t => req[t]).map(t => `${req[t]} ${TREAT_NAMES[t]}`), ...TRAITS.filter(t => req[t]).map(t => `${req[t]} ${TRAIT_NAMES[t]}`)].join(', ');

export function tokenImg(t, cls = '') {
  return `<span class="tok t-${t} ${cls}"><img src="${icon(t)}" alt=""></span>`;
}

export function costChips(cost, cls = 'cost') {
  return TREATS.filter(t => cost[t]).map(t => `<span class="${cls} t-${t}" aria-label="${cost[t]} ${TREAT_NAMES[t]}">${cost[t]}</span>`).join('');
}

export function cardLabel(c) {
  const parts = TREATS.filter(t => c.cost[t]).map(t => `${c.cost[t]} ${TREAT_NAMES[t]}`);
  return `Tier ${c.tier} card, ${c.points ? c.points + ' points, ' : ''}gives ${TREAT_NAMES[c.bonus]}, ${M === 'cafe' ? TRAIT_NAMES[c.trait] + ', ' : ''}costs ${parts.join(', ')}`;
}

export function cardHTML(id, { affordable = false, isNew = false, tag = 'button', attrs = '', paw = -1, blocked = false, target = false } = {}) {
  if (!id) return `<div class="card empty" aria-hidden="true"></div>`;
  const c = CARDS[id];
  const cls = `card${affordable ? ' affordable' : ''}${isNew ? ' new' : ''}${blocked ? ' blocked' : ''}${target ? ' target' : ''}`;
  const inner = `<img class="art" src="${cardArt(c)}" alt="" loading="lazy">
    <span class="banner"><b>${c.points || ''}</b>${tokenImg(c.bonus)}</span>
    <span class="costs">${costChips(c.cost)}</span>${M === 'cafe' ? traitImg(c.trait) : ''}${paw >= 0 ? pawSVG(paw) : ''}`;
  if (tag === 'div') return `<div class="${cls}" role="img" aria-label="${esc(cardLabel(c))}" ${attrs}>${inner}</div>`;
  return `<button type="button" class="${cls}" data-card="${id}" aria-label="${esc(cardLabel(c))}${affordable ? ', you can adopt it' : ''}${paw >= 0 ? (blocked ? ', marked by another player' : ', marked by you') : ''}" ${attrs}>${inner}</button>`;
}

export function patronHTML(id) {
  const p = PATRONS[id];
  const req = patronReq(M, id);
  const label = `${p.name}, 3 points, visits when you own ${reqText(req)} cards`;
  return `<button type="button" class="patron" data-patron="${id}" aria-label="${esc(label)}">
    <img class="art" src="${icon(id)}" alt=""><span class="p3">3</span><span class="reqs">${reqChips(req)}</span></button>`;
}

export function oppHTML(s, p) {
  const own = bonuses(p);
  return `<button type="button" class="opp${s.turn === p.idx && s.phase !== 'over' ? ' turn' : ''}" data-opp="${p.idx}" aria-label="${esc(p.name)}, ${points(p)} points${s.turn === p.idx ? ', playing now' : ''}">
    <img src="${icon(p.avatar)}" alt="" ${s.mode === 'territory' ? `class="seatring" style="border-color:${SEAT_COLORS[p.idx]}"` : ''}><span class="nm"><b>${esc(p.name)}</b></span><span class="pts">${points(p)}</span>
    <span class="ocards" aria-label="Cards: ${TREATS.map(t => own[t] + ' ' + TREAT_NAMES[t]).join(', ')}">${TREATS.map(t => `<span class="oc t-${t}${own[t] ? '' : ' zero'}">${own[t]}</span>`).join('')}<span class="oc gap"></span></span>
    <span class="otoks" aria-label="Tokens: ${ALL_TOKENS.map(t => p.tokens[t] + ' ' + TREAT_NAMES[t]).join(', ')}">${ALL_TOKENS.map(t => `<span class="ot t-${t}${p.tokens[t] ? '' : ' zero'}">${p.tokens[t]}</span>`).join('')}</span></button>`;
}

export function holdingsHTML(p) {
  const b = bonuses(p);
  return TREATS.map(t => `<div class="hold" aria-label="${TREAT_NAMES[t]}: ${b[t]} cards, ${p.tokens[t]} tokens">
      <span class="bonus t-${t}${b[t] ? '' : ' none'}">${b[t]}</span>
      <span class="have"><span class="cost t-${t}" style="width:14px;height:14px;font-size:0"></span>${p.tokens[t]}</span></div>`).join('') +
    `<div class="hold" aria-label="Golden stars: ${p.tokens.gold}"><span class="bonus t-gold"><img src="${icon('gold')}" alt="" style="width:24px"></span><span class="have">${p.tokens.gold}</span></div>`;
}

export function miniCardHTML(id, affordable) {
  const c = CARDS[id];
  return `<button type="button" class="mini${affordable ? ' affordable' : ''}" data-card="${id}" aria-label="Reserved: ${esc(cardLabel(c))}${affordable ? ', you can adopt it' : ''}">
    <img src="${cardArt(c)}" alt=""><span class="mb t-${c.bonus}">${c.points || ''}</span></button>`;
}

/** Mode extras next to a player's name. */
function extrasHTML(s, p) {
  if (s.mode === 'cafe') { const c = traits(p); return `<span class="mx">${TRAITS.map(t => `<span aria-label="${c[t]} ${TRAIT_NAMES[t]}">${traitImg(t)}${c[t]}</span>`).join('')}</span>`; }
  if (s.mode === 'territory') return `<span class="mx" aria-label="${pawsLeft(s, p.idx)} paws left">${pawSVG(p.idx)}\u00d7${pawsLeft(s, p.idx)}</span>`;
  return '';
}

export function roomsHTML(p) {
  return `<div class="rooms" aria-label="Furniture">${ROOM_IDS.map(id => { const own = hasRoom(p, id); return `<button type="button" class="room${own ? ' own' : ''}" data-room="${id}" aria-label="${ROOMS[id].name}, ${own ? 'yours' : 'needs ' + reqText(ROOMS[id].req) + ' cards'}">
    <img src="${icon(id)}" alt="">${own ? '<b>\u2713</b>' : `<span class="rq">${costChips(ROOMS[id].req)}</span>`}</button>`; }).join('')}</div>`;
}

export function traysHTML(s, { sel = -1, enabled = false } = {}) {
  return `<div class="trays" style="--t:${s.trays.length}" aria-label="Trays of treats">${s.trays.map((tr, i) => `<button type="button" class="tray${sel === i ? ' sel' : ''}" data-tray="${i}" ${enabled && tr.length ? '' : 'disabled'} aria-pressed="${sel === i}" aria-label="Tray: ${tr.map(t => TREAT_NAMES[t]).join(', ') || 'empty'}">${tr.map(t => tokenImg(t)).join('')}</button>`).join('')}
    <button type="button" class="coin t-gold" data-coin="gold" aria-disabled="true" aria-label="Golden star: ${s.bank.gold} left"><img src="${icon('gold')}" alt=""><span class="n">${s.bank.gold}</span></button></div>`;
}

export function meHTML(s, p, myTurn, { interactive = true, actions = '' } = {}) {
  const res = p.reserved.map(id => interactive ? miniCardHTML(id, myTurn && canAfford(p, CARDS[id])) : miniCardHTML(id, false).replace('<button', '<button disabled')).join('');
  return `<section class="me${myTurn ? ' turn' : ''}" aria-label="${esc(p.name)}'s parlor">
    <div class="head"><img src="${icon(p.avatar)}" alt="">${actions ? `<span class="acts">${actions}</span>` : `<b>${esc(p.name)}${p.patrons.length ? ' \u00b7 ' + p.patrons.length + '\u2605' : ''}</b>${extrasHTML(s, p)}
      ${p.reserved.length ? `<span class="minis" aria-label="Reserved cards">${res}</span>` : ''}`}<span class="pts">${points(p)}</span></div>
    <div class="holdings">${holdingsHTML(p)}</div>
  </section>`;
}

export function payHTML(p, c) {
  const { pay, ok } = payment(p, c);
  const chips = ALL_TOKENS.filter(t => pay[t]).map(t => `<span class="cost big t-${t}">${pay[t]}</span>`).join('');
  return { ok, html: chips || '<span>Free! Your cards cover it.</span>' };
}

export function describeAction(s, a) {
  if (!a) return '';
  const p = s.players[a.who];
  const n = p ? p.name : '';
  if (a.type === 'take') return `${n} took ${a.tray ? 'a tray: ' : ''}${TREATS.filter(t => a.pick[t]).map(t => a.pick[t] + ' ' + TREAT_NAMES[t].toLowerCase()).join(', ')}`;
  if (a.type === 'reserve') return `${n} reserved a ${a.blind ? 'face-down ' : ''}card`;
  if (a.type === 'buy') { const c = CARDS[a.id]; return `${n} adopted a tier ${c.tier} card${c.points ? ' (+' + c.points + ')' : ''}`; }
  if (a.type === 'paw') return a.push != null ? `${n} pushed ${s.players[a.push].name}\u2019s paw off a card` : `${n} marked a card`;
  return '';
}

export { MAX_RESERVED, patronPoints };
