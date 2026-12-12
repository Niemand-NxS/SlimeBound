// Zwei Tabs: Lobby (ohne Gruppencode) -> gemeinsamer Dungeon. Start: npm run build && npx vite preview --port 4173, dann: node test/lobby-tabs.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = process.env.URL || 'http://localhost:4173/';
const NETQ = '?net=' + (process.env.NET || 'broadcast') + (process.env.BROKER ? '&broker=' + process.env.BROKER : '');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 800, height: 500 } });
const A = await ctx.newPage(); const B = await ctx.newPage();
const errs = [];
for (const p of [A, B]) p.on('pageerror', (e) => errs.push(String(e)));
// A bleibt absichtlich im Startmenü (Menü offen): trotzdem sichtbar
await A.goto(base + NETQ + '&h=0');
await B.goto(base + NETQ + '&h=0&menu=off');
const until = (p, fn, ms = 30000) => p.waitForFunction(fn, null, { timeout: ms, polling: 250 });
await until(A, () => (window.__mucoria.state.remotes || []).length === 1);
await until(B, () => (window.__mucoria.state.remotes || []).length === 1);
console.log('ok - Lobby: beide sehen sich (auch mit offenem Startmenü)');
await A.click('[data-m=play]').catch(() => {});
await A.evaluate(() => { document.querySelector('#create').style.display = 'none'; document.querySelector('#start').style.display = 'none'; });
for (const p of [A, B]) await p.evaluate(() => { window.__mucoria.setParty(''); window.__mucoria.enter('dungeon', 'wald'); });
for (const p of [A, B]) await until(p, () => window.__mucoria.state.mode === 'dungeon' && (window.__mucoria.state.remotes || []).length === 1 && window.__mucoria.state.netMode);
const st = await Promise.all([A, B].map((p) => p.evaluate(() => { const s = window.__mucoria.state; return { spawn: [s.world.spawn.x, s.world.spawn.z], n: s.enemies.length }; })));
assert.deepEqual(st[0].spawn, st[1].spawn, 'gleiche Dungeon-Karte');
console.log('ok - Dungeon ohne Gruppencode: gleiche Karte, beide sehen sich');
assert.deepEqual(errs, []);
await b.close();
console.log('Lobby-Tabs-Test bestanden');
