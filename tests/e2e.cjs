// Browser end-to-end test (Playwright): local game against computers, then
// an online game between two pages through a local PeerJS server.
// Needs: python3 -m http.server 8140 (in the repo) and npx peerjs --port 9000.
// Run: node tests/e2e.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8140/';
const PEER = '?peer=127.0.0.1:9000';
let fails = 0;
// Tap away the "your turn" summary if it is showing.
const dismiss = async pg => { const v = await pg.$('.visit ~ .actions [data-act="go"]'); if (v) await v.click(); const b = await pg.$('.recap ~ .actions [data-act="go"]'); if (b) await b.click(); };
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL:', m); } else console.log('ok -', m); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const errors = [];
  const watch = p => { p.addInitScript(() => { window.__ppFirst = 0; }); p.on('pageerror', e => errors.push(e.message)); };

  // ---- local game vs computers
  const p = await ctx.newPage(); watch(p);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.setItem('pp-settings', JSON.stringify({ speed: 'fast', sound: false, mode: 'market' })));
  await p.reload();
  await p.click('text=Play on this phone');
  await p.click('[data-n="3"]');
  await p.click('text=Start game');
  await p.waitForSelector('.game');
  for (const t of ['fish', 'yarn', 'milk']) await p.click(`[data-coin="${t}"]`);
  await p.click('[data-a="take"]');
  await p.waitForFunction(() => window.__pp.state.turn === 0 && window.__pp.state.round === 2, null, { timeout: 8000 });
  const me = await p.evaluate(() => window.__pp.state.players[0].tokens);
  ok(me.fish === 1 && me.yarn === 1 && me.milk === 1, 'took 3 different treats');
  // Reserve from tier 1 deck
  await dismiss(p);
  const rc = await p.$('.recap'); ok(true, 'turn summary handled');
  await p.click('[data-deck="1"]');
  await p.click('[data-act="reserve"]');
  await p.waitForFunction(() => window.__pp.state.players[0].reserved.length === 1);
  ok(await p.evaluate(() => window.__pp.state.players[0].tokens.gold === 1), 'reserve gives a golden star');
  // Save and continue
  await p.waitForFunction(() => window.__pp.state.turn === 0, null, { timeout: 8000 });
  await dismiss(p);
  await p.click('[data-a="menu"]'); await p.click('[data-act="quit"]');
  await p.waitForSelector('text=Continue game');
  await p.click('text=Continue game');
  await p.waitForSelector('.game');
  ok(await p.evaluate(() => window.__pp.state.players[0].reserved.length === 1), 'continue restores the saved game');
  await p.close();

  // ---- online: host + guest + 1 computer
  const host = await ctx.newPage(); watch(host);
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const guest = await ctx2.newPage(); watch(guest);
  for (const pg of [host, guest]) { await pg.goto(BASE + PEER); await pg.evaluate(n => localStorage.setItem('pp-settings', JSON.stringify({ speed: 'fast', sound: false, name: n, mode: 'market' })), pg === host ? 'Hana' : 'Gus'); await pg.reload(); }
  await host.click('text=Host online game');
  await host.waitForSelector('.code-big', { timeout: 10000 });
  const code = (await host.textContent('.code-big')).trim();
  ok(/^[A-Z0-9]{4}$/.test(code), 'room code shown: ' + code);
  await guest.click('text=Join online game');
  await guest.fill('#code', code);
  await guest.click('[data-go="join"]');
  await host.waitForSelector('text=Gus', { timeout: 15000 });
  ok(true, 'guest joined the lobby');
  await host.click('[data-n="3"]');
  await host.selectOption('select[data-seat="2"]', 'cpu:easy');
  await guest.waitForSelector('text=At the table');
  await host.click('[data-go="mode"][data-v="territory"]');
  await guest.waitForSelector('text=Territory:');
  ok(true, 'guest sees the mode the host picks');
  await host.click('[data-go="start"]');
  await guest.waitForSelector('.game', { timeout: 10000 });
  ok(await guest.evaluate(() => window.__pp.state.mode === 'territory'), 'game started on both phones in the chosen mode');
  // Host's turn (seat 0)
  for (const t of ['catnip', 'mouse', 'fish']) await host.click(`[data-coin="${t}"]`);
  await host.click('[data-a="take"]');
  await guest.waitForFunction(() => window.__pp.state.turn === 1, null, { timeout: 5000 });
  ok(true, 'guest sees the host move and it is the guest turn');
  // Guest tries the 2-same rule
  await guest.waitForSelector('.recap', { timeout: 5000 });
  const recapText = await guest.textContent('.recap'); ok(/took/.test(recapText), 'guest sees what the host did in the turn summary: ' + recapText.replace(/\s+/g, ' ').trim());
  await dismiss(guest);
  await guest.click('[data-coin="yarn"]'); await guest.click('[data-coin="yarn"]');
  await guest.click('[data-a="take"]');
  await host.waitForFunction(() => window.__pp.state.players[1].tokens.yarn === 2, null, { timeout: 5000 });
  ok(true, 'guest action applied on the host');
  await host.waitForFunction(() => window.__pp.state.turn === 0, null, { timeout: 8000 });
  ok(await guest.evaluate(() => window.__pp.state.turn === 0), 'computer moved and state reached the guest');
  // Guest leaves: a computer takes over
  await guest.close();
  await host.waitForFunction(() => window.__pp.state.players[1].kind === 'cpu', null, { timeout: 25000 });
  ok(true, 'computer takes over a disconnected seat');

  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
  await browser.close();
  if (fails) { console.error(fails + ' failure(s)'); process.exit(1); }
  console.log('all e2e tests passed');
})().catch(e => { console.error(e); process.exit(1); });
