// The popup when a patron visits. Needs: python3 -m http.server 8140. Run: node tests/visit.cjs [screenshot folder]
const { chromium } = require('playwright');
const DIR = process.argv[2];
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.error('FAIL:', m); } else console.log('ok -', m); };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 360, height: 640 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => localStorage.setItem('pp-settings', JSON.stringify({ speed: 'fast', sound: false })));
  await p.goto('http://localhost:8140/');
  // `seat` starts and already meets the only patron's needs, so they visit after any move.
  const setup = (seat, { goalNear = false, friends = false } = {}) => p.evaluate(async ([seat, goalNear, friends]) => {
    const { newGame, CARDS } = await import('./js/rules.js');
    const s = newGame([{ name: 'You', kind: 'human', avatar: 'av-grey' }, { name: friends ? 'Player 2' : 'Miso', kind: friends ? 'human' : 'cpu', level: 'easy', avatar: 'av-calico' }], 5, 'market', seat);
    s.patrons = ['grandma']; // needs 5 yarn, 4 milk
    s.players[seat].cards = Object.values(CARDS).filter(c => (c.bonus === 'yarn' || c.bonus === 'milk') && c.tier === 1 && !c.points).slice(0, 14).map(c => c.id);
    if (goalNear) s.goal = 3;
    window.__pp.load(s);
  }, [seat, goalNear, friends]);
  const take = async () => { for (const t of ['fish', 'yarn', 'milk']) await p.click(`[data-coin="${t}"]`); await p.click('[data-a="take"]'); };
  const fits = () => p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollHeight <= s.clientHeight + 1; });

  await setup(0); await take(); await p.waitForSelector('.visit.mine');
  ok(/Grandma Purl visits you!/.test(await p.textContent('.visit')) && /\+3/.test(await p.textContent('.visit')) && await fits(), 'my patron: popup with name and points');
  await p.waitForTimeout(500); if (DIR) await p.screenshot({ path: DIR + '/visit-me.png' });
  await p.waitForTimeout(900); ok(await p.evaluate(() => window.__pp.state.turn === 1), 'the computer waits while it is open');
  await p.click('[data-act="go"]'); await p.waitForFunction(() => window.__pp.state.turn === 0, null, { timeout: 5000 }); ok(true, 'the game goes on after closing');

  await setup(1); await p.waitForSelector('.visit:not(.mine)', { timeout: 5000 });
  ok(/visits Miso/.test(await p.textContent('.visit')), 'rival patron: popup says who');
  await p.waitForTimeout(500); if (DIR) await p.screenshot({ path: DIR + '/visit-rival.png' });
  await p.waitForSelector('text=Since your last turn', { timeout: 6000 }); ok(true, 'closes by itself, then the turn summary comes');

  await setup(0, { goalNear: true }); await take(); await p.waitForSelector('.visit'); await p.click('[data-act="go"]');
  await p.waitForSelector('text=wins!', { timeout: 15000 }); ok(true, 'a winning visit is followed by the results');

  await setup(0, { friends: true }); await p.click('text=start my turn'); await take(); await p.waitForSelector('.visit'); await p.click('[data-act="go"]');
  await p.waitForSelector('text=start my turn'); ok(true, 'two people on one phone: popup, then pass the phone');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); if (fails) process.exit(1); console.log('visit tests passed');
})().catch(e => { console.error(e); process.exit(1); });
