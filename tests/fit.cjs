// Checks that no screen needs vertical scrolling on common phone sizes
// (Settings may scroll on small phones). Needs the same servers as e2e.cjs.
// Run: node tests/fit.cjs
const { chromium } = require('playwright');
const SIZES = [[360, 640], [375, 667], [390, 844], [412, 915], [360, 740]];
(async () => {
  const b = await chromium.launch();
  const out = [];
  for (const [w, h] of SIZES) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.addInitScript(() => { window.__ppFirst = 0; });
    p.on('pageerror', e => out.push('ERR ' + e.message));
    await p.goto('http://localhost:8140/?peer=127.0.0.1:9000');
    await p.evaluate(() => localStorage.setItem('pp-settings', JSON.stringify({ sound: false, speed: 'fast', theme: 'cozy', mode: 'market' })));
    await p.reload(); await p.waitForTimeout(300);
    const check = async name => {
      await p.waitForTimeout(250);
      const r = await p.evaluate(() => {
        const sh = document.querySelector('.sheet');
        const doc = document.documentElement.scrollHeight;
        return { doc, inner: innerHeight, sheet: sh ? sh.scrollHeight - sh.clientHeight : 0 };
      });
      const bad = r.doc > r.inner + 1 || r.sheet > 1;
      out.push(`${bad ? 'OVER' : 'ok  '} ${w}x${h} ${name}: page ${r.doc}/${r.inner}${r.sheet ? ' sheet+' + r.sheet : ''}`);
      
    };
    await check('menu');
    await p.click('text=How to play'); await check('rules'); await p.click('text=‹ Back');
    await p.click('text=Play on this phone'); await p.click('[data-n="4"]'); await check('local-setup');
    await p.click('text=Start game'); await p.waitForSelector('.game'); await check('game');
    // reserve 3 cards to grow the player panel
    for (let i = 0; i < 3; i++) {
      await p.waitForFunction(() => window.__pp.state.turn === 0 && window.__pp.state.phase === 'play', null, { timeout: 15000 });
      await p.evaluate(() => window.__pp.act({ type: 'reserve', tier: 1 }));
    }
    await p.waitForFunction(() => window.__pp.state.turn === 0, null, { timeout: 15000 });
    await p.waitForTimeout(300); await check('game-reserved-recap');
    { const b = await p.$('.recap ~ .actions [data-act="go"]'); if (b) await b.click(); }
    await check('game-reserved');
    await p.click('.market .card >> nth=0'); await check('card-sheet'); await p.click('[data-act="close"]');
    await p.click('[data-a="menu"]'); await check('game-menu');
    await p.click('[data-act="log"]'); await check('log'); await p.click('[data-act="close"]');
    await p.click('[data-a="menu"]'); await p.click('[data-act="quit"]');
    for (const m of ['cafe', 'furnish', 'territory']) {
      await p.click('text=How to play'); await p.click(`[data-go="mode"][data-v="${m}"]`);
      for (const d of await p.$$('summary')) { await d.click(); await check(m + '-rules'); }
      await p.click('text=‹ Back'); await p.click('text=Play on this phone');
      await p.click(`[data-go="mode"][data-v="${m}"]`); await p.click('[data-n="4"]'); await check(m + '-setup');
      await p.click('text=Start game'); await p.waitForSelector('.game');
      await p.waitForFunction(() => window.__pp.state.turn === 0); await p.evaluate(() => window.__pp.act({ type: 'reserve', tier: 1 }));
      await p.waitForFunction(() => window.__pp.state.turn === 0 && window.__pp.state.round > 1, null, { timeout: 15000 }); await p.waitForTimeout(250);
      { const b = await p.$('.recap ~ .actions [data-act="go"]'); if (b) await b.click(); }
      await check(m + '-game');
      await p.click('[data-a="menu"]'); await p.click('[data-act="quit"]');
    }
    await p.click('text=Host online game'); await p.waitForSelector('.code-big'); await p.click('[data-n="4"]'); await check('host-lobby');
    await p.click('text=‹ Leave'); await p.click('text=Join online game'); await check('join');
    await p.click('text=‹ Back'); await p.click('text=Settings'); await check('settings');
    await p.close();
  }
  { // Dice screen, four players
    const p = await b.newPage({ viewport: { width: 360, height: 640 } });
    await p.goto('http://localhost:8140/'); await p.click('text=Play on this phone'); await p.click('[data-n="4"]'); await p.click('text=Start game');
    await p.waitForSelector('.r.starts', { timeout: 20000 });
    const over = await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollHeight - s.clientHeight; });
    out.push(`${over > 1 ? 'OVER' : 'ok  '} 360x640 dice`); await p.close();
  }
  console.log(out.join('\n'));
  await b.close();
  const bad = out.filter(l => l.startsWith('ERR') || (l.startsWith('OVER') && !(l.includes(' settings:') && /^OVER 3[67]\dx6/.test(l))));
  if (bad.length) { console.error(bad.length + ' screen(s) need scrolling'); process.exit(1); }
  console.log('all screens fit');
})();
