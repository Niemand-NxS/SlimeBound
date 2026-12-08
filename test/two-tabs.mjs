// Zwei Browser-Tabs im selben Kontext (BroadcastChannel). Start: npm run build && npx vite preview --port 4173, dann: node test/two-tabs.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = process.env.URL || 'http://localhost:4173/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 960, height: 600 } });
const A = await ctx.newPage(); const B = await ctx.newPage();
const errs = [];
for (const p of [A, B]) { p.on('pageerror', (e) => errs.push(String(e))); }
await A.goto(base + '?net=broadcast&h=0&menu=off'); await B.goto(base + '?net=broadcast&h=0&menu=off');
const until = (p, fn, arg, ms = 30000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 250 });
await until(A, () => (window.__mucoria.state.remotes || []).length === 1);
await until(B, () => (window.__mucoria.state.remotes || []).length === 1);
const rem = (p) => p.evaluate(() => (window.__mucoria.state.remotes || []).length);
assert.equal(await rem(A), 1, 'A sieht B im Dorf'); assert.equal(await rem(B), 1, 'B sieht A im Dorf');
console.log('ok - Dorf: beide Spieler sehen sich');
// Bewegung wird übertragen
await A.evaluate(() => { window.__mucoria.state.player.x += 3; });
await until(B, () => { const r = window.__mucoria.state.remotes[0]; return r && r.x > window.__mucoria.state.world.spawn.x + 1.5; });
const pos = await Promise.all([A, B].map((p) => p.evaluate(() => { const s = window.__mucoria.state; return { me: [s.player.x, s.player.z], other: (s.remotes[0] || {}) }; })));
assert.ok(Math.hypot(pos[0].me[0] - pos[1].other.x, pos[0].me[1] - pos[1].other.z) < 1.5, 'Position von A bei B');
console.log('ok - Bewegung synchron');
// gemeinsamer Dungeon mit Gruppencode
for (const p of [A, B]) await p.evaluate(() => { window.__mucoria.setParty('test1'); window.__mucoria.enter('dungeon'); });
for (const p of [A, B]) await until(p, () => window.__mucoria.state.mode === 'dungeon' && window.__mucoria.state.remotes.length === 1 && window.__mucoria.state.netMode);
await until(A, () => window.__mucoria.state.netMode && (window.__mucoria.state.netMode === 'host' || window.__mucoria.state.netReady));
await until(B, () => window.__mucoria.state.netMode && (window.__mucoria.state.netMode === 'host' || window.__mucoria.state.netReady));
const st = await Promise.all([A, B].map((p) => p.evaluate(() => { const s = window.__mucoria.state; return { mode: s.mode, net: s.netMode, n: s.enemies.length, remotes: s.remotes.length, mult: s.groupMult, spawn: [s.world.spawn.x, s.world.spawn.z], theme: s.theme.id }; })));
console.log(JSON.stringify(st));
assert.equal(st[0].mode, 'dungeon'); assert.deepEqual(st[0].spawn, st[1].spawn); assert.equal(st[0].theme, st[1].theme);
assert.ok(st.some((x) => x.net === 'host') && st.some((x) => x.net === 'client'), 'ein Host, ein Client');
assert.equal(st[0].remotes, 1); assert.equal(st[0].mult, 1.5);
assert.equal(st[0].n, st[1].n, 'gleiche Gegneranzahl');
console.log('ok - Dungeon: Host/Client, gleiche Welt, gleiche Gegner');
// Client greift einen Gegner an: Host-Gegner verliert Leben
const roles = st.map((x) => x.net);
const host = roles[0] === 'host' ? A : B; const client = host === A ? B : A;
const cpos = await client.evaluate(() => { const s = window.__mucoria.state; return [s.player.x, s.player.z]; });
// Der Host stellt einen schlafenden Gegner direkt neben den Client (der Client selbst darf nicht teleportieren: der Host würde ihn zurücksetzen)
const target = await host.evaluate(([x, z]) => { const s = window.__mucoria.state; const e = s.enemies[0]; e.speed = 0; e.aggro = false; e.x = x + 1.4; e.z = z; e.hp = e.maxHp = 400; return { id: e.id, x: e.x, z: e.z, hp: e.hp }; }, cpos);
await client.waitForFunction((id) => { const e = window.__mucoria.state.enemies.find((x) => x.id === id); return e && e.hp === 400; }, target.id, { timeout: 30000, polling: 250 });
await client.evaluate(() => { const s = window.__mucoria.state; s.player.fx = 1; s.player.fz = 0; });
await client.bringToFront();
await client.keyboard.down('KeyJ'); await client.waitForTimeout(3000); await client.keyboard.up('KeyJ');
await client.waitForTimeout(2500);
const hpAfter = await host.evaluate((id) => window.__mucoria.state.enemies.find((x) => x.id === id)?.hp ?? 0, target.id);
const hpClient = await client.evaluate((id) => window.__mucoria.state.enemies.find((x) => x.id === id)?.hp ?? 0, target.id);
console.log('Gegner-HP vorher/nachher (Host/Client):', target.hp, hpAfter, hpClient);
assert.ok(hpAfter < target.hp, 'Treffer des Clients wirkt beim Host');
assert.ok(Math.abs(hpAfter - hpClient) <= 1 || hpClient <= hpAfter + 2, 'Client sieht den Schaden');
console.log('ok - Treffer des Clients wirkt auf den Host-Gegner');
console.log(errs.length ? 'Fehler: ' + errs.join('|') : 'keine Seitenfehler');
await b.close();
