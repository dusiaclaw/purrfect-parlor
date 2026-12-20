// HTML builders for the game board. All user-provided text goes through esc().
import { TREATS, ALL_TOKENS, CARDS, PATRONS, TREAT_NAMES, bonuses, points, tokenCount, canAfford, payment, MAX_RESERVED } from './rules.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const AVATARS = ['av-grey', 'av-calico', 'av-black', 'av-siamese'];
export const icon = name => `assets/icons/${name}.png`;
export const cardArt = c => `assets/cards/t${c.tier}-${c.bonus}.webp`;
export const backArt = tier => `assets/cards/back${tier}.webp`;

export function tokenImg(t, cls = '') {
  return `<span class="tok t-${t} ${cls}"><img src="${icon(t)}" alt=""></span>`;
}

export function costChips(cost, cls = 'cost') {
  return TREATS.filter(t => cost[t]).map(t => `<span class="${cls} t-${t}" aria-label="${cost[t]} ${TREAT_NAMES[t]}">${cost[t]}</span>`).join('');
}

export function cardLabel(c) {
  const parts = TREATS.filter(t => c.cost[t]).map(t => `${c.cost[t]} ${TREAT_NAMES[t]}`);
  return `Tier ${c.tier} card, ${c.points ? c.points + ' points, ' : ''}gives ${TREAT_NAMES[c.bonus]}, costs ${parts.join(', ')}`;
}

export function cardHTML(id, { affordable = false, isNew = false, tag = 'button', attrs = '' } = {}) {
  if (!id) return `<div class="card empty" aria-hidden="true"></div>`;
  const c = CARDS[id];
  const cls = `card${affordable ? ' affordable' : ''}${isNew ? ' new' : ''}`;
  const inner = `<img class="art" src="${cardArt(c)}" alt="" loading="lazy">
    <span class="banner"><b>${c.points || ''}</b>${tokenImg(c.bonus)}</span>
    <span class="costs">${costChips(c.cost)}</span>`;
  if (tag === 'div') return `<div class="${cls}" role="img" aria-label="${esc(cardLabel(c))}" ${attrs}>${inner}</div>`;
  return `<button type="button" class="${cls}" data-card="${id}" aria-label="${esc(cardLabel(c))}${affordable ? ', you can adopt it' : ''}" ${attrs}>${inner}</button>`;
}

export function patronHTML(id) {
  const p = PATRONS[id];
  const req = TREATS.filter(t => p.req[t]).map(t => `<span class="cost t-${t}">${p.req[t]}</span>`).join('');
  const label = `${p.name}, 3 points, visits when you own ${TREATS.filter(t => p.req[t]).map(t => p.req[t] + ' ' + TREAT_NAMES[t]).join(', ')} cards`;
  return `<button type="button" class="patron" data-patron="${id}" aria-label="${esc(label)}">
    <img class="art" src="${icon(id)}" alt=""><span class="p3">3</span><span class="reqs">${req}</span></button>`;
}

export function oppHTML(s, p) {
  const who = p.kind === 'cpu' ? 'Computer' : p.kind === 'remote' ? 'Online' : 'This phone';
  return `<button type="button" class="opp${s.turn === p.idx && s.phase !== 'over' ? ' turn' : ''}" data-opp="${p.idx}" aria-label="${esc(p.name)}, ${points(p)} points${s.turn === p.idx ? ', playing now' : ''}">
    <img src="${icon(p.avatar)}" alt=""><span class="nm"><b>${esc(p.name)}</b></span><span class="pts">${points(p)}</span>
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

export function meHTML(s, p, myTurn, { interactive = true, actions = '' } = {}) {
  const res = p.reserved.map(id => interactive ? miniCardHTML(id, myTurn && canAfford(p, CARDS[id])) : miniCardHTML(id, false).replace('<button', '<button disabled')).join('');
  return `<section class="me${myTurn ? ' turn' : ''}" aria-label="${esc(p.name)}'s parlor">
    <div class="head"><img src="${icon(p.avatar)}" alt="">${actions ? `<span class="acts">${actions}</span>` : `<b>${esc(p.name)}${p.patrons.length ? ' \u00b7 ' + p.patrons.length + '\u2605' : ''}</b>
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
  if (a.type === 'take') return `${n} took ${TREATS.filter(t => a.pick[t]).map(t => a.pick[t] + ' ' + TREAT_NAMES[t].toLowerCase()).join(', ')}`;
  if (a.type === 'reserve') return `${n} reserved a ${a.blind ? 'face-down ' : ''}card`;
  if (a.type === 'buy') { const c = CARDS[a.id]; return `${n} adopted a tier ${c.tier} card${c.points ? ' (+' + c.points + ')' : ''}`; }
  return '';
}

export { MAX_RESERVED };
