// Dice for the first turn in the browser: a computer starting, hands-free start,
// passing the phone, and both phones agreeing online. Needs the same servers as e2e.cjs.
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.error('FAIL:', m); } else console.log('ok -', m); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const page = async (q = '') => { const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8140/' + q); await p.evaluate(() => localStorage.setItem('pp-settings', JSON.stringify({ speed: 'fast', sound: false, mode: 'market' }))); await p.reload(); return p; };
  const p = await page(); const firsts = new Set(); let cpu = false, tie = false;
  for (let i = 0; i < 40 && !(cpu && firsts.size > 1 && tie); i++) {
    await p.click('text=Play on this phone'); await p.click('text=Start game'); await p.waitForSelector('.dicebox');
    const s = await p.evaluate(() => { const s = window.__pp.state; return { first: s.first, turn: s.turn, n: s.dice.length, move: s.moveNo || 0 }; });
    firsts.add(s.first);
    if (firsts.size === 1 && !i) ok(/Who starts/.test(await p.textContent('.round')) && !(await p.$('.opp.turn, .me.turn')), 'the board does not give the result away');
    if (s.n > 1 && !tie) { tie = true; await p.waitForSelector('text=A tie! Roll again'); await p.waitForSelector('.r.starts', { timeout: 20000 }); ok(true, 'a tie rolls again'); if (process.argv[2]) await p.screenshot({ path: process.argv[2] }); }
    if (s.first === 1 && !cpu) {
      cpu = true; await p.waitForSelector('.r.starts', { timeout: 20000 });
      ok(await p.evaluate(() => !window.__pp.state.moveNo), 'the computer waits for the dice');
      await p.waitForFunction(() => window.__pp.state.moveNo > 0 && window.__pp.state.turn === 0, null, { timeout: 8000 });
      ok(await p.evaluate(() => window.__pp.state.round === 1), 'closes by itself, then the computer goes first');
      await p.click('[data-act="go"]').catch(() => {});
    } else await p.click('[data-act="go"]');
    await p.waitForTimeout(50);
    { const g = await p.$('.recap ~ .actions [data-act="go"]'); if (g) await g.click(); }
    await p.click('[data-a="menu"]'); await p.click('[data-act="quit"]');
  }
  ok(firsts.size === 2, 'different players start');
  // Two people on one phone
  await p.click('text=Play on this phone'); await p.selectOption('select[data-seat="1"]', 'human'); await p.click('text=Start game');
  await p.waitForSelector('.r.starts', { timeout: 20000 }); await p.click('[data-act="go"]');
  await p.waitForSelector('text=start my turn'); ok(true, 'asks to pass the phone to whoever starts');
  // Online
  const Q = '?peer=127.0.0.1:9000'; const h = await page(Q), g = await page(Q);
  await h.click('text=Host online game'); await h.waitForSelector('.code-big'); const code = (await h.textContent('.code-big')).trim();
  await g.click('text=Join online game'); await g.fill('#code', code); await g.click('[data-go="join"]'); await h.waitForSelector('[data-go="start"]:not([disabled])'); await h.click('[data-go="start"]');
  for (const x of [h, g]) await x.waitForSelector('.r.starts', { timeout: 20000 });
  const st = await Promise.all([h, g].map(x => x.evaluate(() => ({ t: window.__pp.state.turn, seat: window.__pp.seat, h: document.querySelector('.sheet h2').textContent }))));
  ok(st.every(x => x.t === st[0].t) && st.filter(x => x.h === 'You start!').length === 1 && st.find(x => x.h === 'You start!').seat === st[0].t, 'both phones agree who starts');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); if (fails) process.exit(1); console.log('dice tests passed');
})().catch(e => { console.error(e); process.exit(1); });
