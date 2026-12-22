// Plays every mode in the browser by tapping, as a person would, to the end of a game.
// Needs: python3 -m http.server 8140. Run: node tests/modes.cjs [screenshot folder]
const { chromium } = require('playwright');
const DIR = process.argv[2];
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL:', m); } else console.log('ok -', m); };
(async () => {
  const b = await chromium.launch();
  for (const mode of ['cafe', 'market', 'furnish', 'territory']) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8140/');
    await p.evaluate(() => localStorage.setItem('pp-settings', JSON.stringify({ sound: false, speed: 'fast' })));
    await p.reload();
    await p.click('text=Play on this phone'); await p.click(`[data-go="mode"][data-v="${mode}"]`); await p.click('[data-n="3"]');
    await p.click('text=Start game'); await p.waitForSelector('.game');
    const shot = async n => { if (DIR) await p.screenshot({ path: `${DIR}/${mode}-${n}.png` }); };
    const seen = new Set(); let steps = 0;
    while (steps++ < 900) {
      const st = await p.evaluate(() => { const s = window.__pp.state; return { over: s.phase === 'over', turn: s.turn, phase: s.phase, round: s.round, sheet: !!document.querySelector('.sheet') }; });
      if (st.over) break;
      if (await p.$('.dicebox')) { if (await p.$('.r.starts')) { if (!seen.has('dice')) { seen.add('dice'); await shot('dice'); } await p.click('[data-act="go"]').catch(() => {}); } else await p.waitForTimeout(60); continue; }
      if (await p.$('.visit')) { if (!seen.has('visit')) { seen.add('visit'); await p.waitForTimeout(400); await shot('visit'); } await p.click('[data-act="go"]').catch(() => {}); continue; }
      const go = await p.$('.recap ~ .actions [data-act="go"]');
      if (go) { if (st.round === 8) await shot('recap'); await go.click(); continue; }
      if (st.turn !== 0) { await p.waitForTimeout(60); continue; }
      if (st.phase === 'discard') { seen.add('discard'); const ok2 = await p.$('[data-act="ok"]:not([disabled])'); if (ok2) await ok2.click(); else { const g = await p.$('.sheet [data-act="give"]:not([disabled])'); if (g) await g.click(); else await p.waitForTimeout(40); } continue; }
      if (st.phase === 'patron') { const x = await p.$('.sheet [data-act="pick"]'); if (x) await x.click(); else await p.waitForTimeout(40); continue; }
      if (st.phase === 'paw') { if (!seen.has('paw')) { await p.waitForTimeout(2600); await shot('paw'); } seen.add('paw'); await p.click('.card.target >> nth=' + (steps % 3)); await p.waitForTimeout(30); continue; }
      if (st.round === 14 && !seen.has('mid')) { seen.add('mid'); await p.waitForTimeout(2600); await shot('mid'); }
      const buy = await p.$('.card.affordable, .mini.affordable');
      if (buy) { await buy.click(); if (!seen.has('card')) { seen.add('card'); await p.waitForTimeout(300); await shot('card'); } await p.click('[data-act="buy"]'); seen.add('buy'); await p.waitForTimeout(30); continue; }
      if (mode === 'cafe') { await p.click(`[data-tray]:not([disabled]) >> nth=${steps % 3}`); await p.click('[data-a="tray"]'); }
      else {
        const coins = await p.$$eval('[data-coin]:not([disabled]):not([data-coin="gold"])', e => e.map(x => x.dataset.coin));
        if (!coins.length) { await p.evaluate(() => window.__pp.act({ type: 'reserve', tier: 1 })); continue; }
        for (let i = 0; i < Math.min(3, coins.length); i++) await p.click(`[data-coin="${coins[(i + steps) % coins.length]}"]`);
        await p.click('[data-a="take"]');
      }
      await p.waitForTimeout(30);
    }
    const end = await p.evaluate(() => { const s = window.__pp.state; return { over: s.phase === 'over', rooms: s.players.map(x => x.rooms.length), cards: s.players[0].cards.length, round: s.round }; });
    ok(end.over, `${mode}: played to the end by tapping (round ${end.round}, ${end.cards} cards adopted)`);
    if (mode === 'territory') ok(seen.has('paw'), 'territory: placed paws by tapping');
    if (mode === 'furnish') ok(end.rooms.some(n => n), 'furnish: furniture unlocked ' + end.rooms);
    await p.waitForSelector('text=wins!'); await p.click('[data-t="race"]'); await p.click('[data-t="stats"]'); await p.waitForTimeout(300); await shot('stats');
    await p.click('[data-act="again"]'); await p.waitForTimeout(900);
    ok(seen.has('dice'), `${mode}: dice shown before the first turn`);
    await p.waitForSelector('.r.starts', { timeout: 20000 }); await p.click('[data-act="go"]');
    const again = await p.evaluate(() => ({ sheet: !!document.querySelector('.dicebox, .trophy, .tablebox'), round: window.__pp.state.round, mode: window.__pp.state.mode }));
    ok(!again.sheet && again.round === 1 && again.mode === mode, `${mode}: Play again closes the popup and starts a new game`);
    ok(!errs.length, `${mode}: no page errors ${errs.join(' | ')}`);
    await p.close();
  }
  await b.close(); if (fails) process.exit(1); console.log('all modes work');
})().catch(e => { console.error(e); process.exit(1); });
