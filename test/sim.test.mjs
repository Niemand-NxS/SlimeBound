import assert from 'node:assert/strict';
import { createState, step, CFG } from '../src/game/sim.js';
import { themeForHour, THEMES } from '../src/game/theme.js';

const DT = 1 / 60;
const idle = { mx: 0, mz: 0, ax: 0, az: 0, atk: false, heavy: false, roll: false, fire: false, restart: false };
let ok = 0;
const test = (name, fn) => { fn(); ok++; console.log('ok -', name); };
const enemy = (id, x, z, hp = 3, kind = 'root') => ({ id, kind, x, z, hp, maxHp: hp, speed: 0, kx: 0, kz: 0, hitT: 0, shootT: 99 });
const calm = (seed = 3) => { const s = createState(seed); s.waveTimer = 999; s.obstacles = []; return s; };

test('Gebiet ist pro Stunde deterministisch und wechselt', () => {
  const a = createState(100);
  assert.deepEqual(a.obstacles, createState(100).obstacles);
  assert.notEqual(createState(101).theme.id, a.theme.id);
  assert.equal(themeForHour(0).id, themeForHour(THEMES.length).id);
});

test('Spieler bleibt in der Arena und kollidiert mit Hindernissen', () => {
  const s = createState(7);
  s.waveTimer = 999;
  for (let i = 0; i < 600; i++) step(s, { ...idle, mx: 1, mz: 1 }, DT);
  assert.ok(Math.abs(s.player.x) <= CFG.half && Math.abs(s.player.z) <= CFG.half);
  for (const o of s.obstacles) assert.ok(Math.hypot(s.player.x - o.x, s.player.z - o.z) >= o.r + CFG.playerR - 1e-6);
});

test('Hieb trifft nur Gegner im Bogen vor dem Spieler', () => {
  const s = calm();
  s.enemies.push(enemy(1, 2, 0), enemy(2, -2, 0));
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.enemies.find((e) => e.id === 1).hp, 3 - CFG.atkDmg);
  assert.equal(s.enemies.find((e) => e.id === 2).hp, 3);
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.enemies.find((e) => e.id === 1).hp, 3 - CFG.atkDmg, 'Abklingzeit');
});

test('Aufschlag trifft in der Fläche und hat Abklingzeit', () => {
  const s = calm();
  s.enemies.push(enemy(1, 2, 0, 5), enemy(2, 0, -2, 5));
  step(s, { ...idle, heavy: true }, DT);
  assert.ok(s.enemies.every((e) => e.hp === 5 - CFG.heavyDmg));
  assert.ok(s.player.cdHeavy > 0);
});

test('Feuerball explodiert, besiegt Gegner, Loot wird eingesammelt', () => {
  const s = calm();
  s.enemies.push(enemy(1, 6, 0, 2));
  step(s, { ...idle, ax: 1, fire: true }, DT);
  for (let i = 0; i < 120; i++) step(s, { ...idle, ax: 1 }, DT);
  assert.equal(s.enemies.length, 0);
  assert.equal(s.kills, 1);
  for (let i = 0; i < 300 && s.gold === 0; i++) step(s, { ...idle, mx: 1 }, DT);
  assert.ok(s.gold >= 1);
});

test('Rolle macht unverwundbar und bewegt schnell', () => {
  const s = calm();
  s.enemies.push(enemy(1, 0.5, 0));
  step(s, { ...idle, mx: 0, mz: 1, roll: true }, DT);
  assert.ok(s.player.invuln > 0);
  const z0 = s.player.z;
  for (let i = 0; i < 10; i++) step(s, idle, DT);
  assert.ok(s.player.z - z0 > 1.5);
  assert.equal(s.player.hp, CFG.playerHp, 'kein Schaden während der Rolle');
  assert.ok(s.player.cdRoll > 0);
});

test('Spuck-Gegner schießt und trifft, Tod und Neustart funktionieren', () => {
  const s = calm();
  s.player.hp = 1;
  const e = enemy(1, 6, 0, 2, 'spitter');
  e.shootT = 0;
  s.enemies.push(e);
  for (let i = 0; i < 180 && !s.player.dead; i++) step(s, idle, DT);
  assert.equal(s.player.dead, true);
  step(s, { ...idle, restart: true }, DT);
  assert.equal(s.player.dead, false);
  assert.equal(s.player.hp, CFG.playerHp);
});

test('Bot spielt 3 Minuten ohne ungültige Werte, Wellen und Gold entstehen', () => {
  const s = createState(5);
  let maxWave = 0;
  let step_i = 0;
  for (let i = 0; i < 60 * 180; i++) {
    const p = s.player;
    let best = null, bd = 1e9;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bd) { bd = d; best = e; }
    }
    const inp = {
      mx: best && bd < 3 ? p.x - best.x : 0, mz: best && bd < 3 ? p.z - best.z : 0,
      ax: best ? best.x - p.x : 0, az: best ? best.z - p.z : 0,
      atk: !!best && bd < 2.8, heavy: !!best && bd < 2, roll: (step_i++ % 90) === 0, fire: !!best && bd > 4, restart: true,
    };
    step(s, inp, DT);
    s.events.length = 0;
    maxWave = Math.max(maxWave, s.wave);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.hp));
  }
  assert.ok(maxWave >= 2, 'Wellen: ' + maxWave);
  assert.ok(s.gold > 0);
});

console.log(`\n${ok} Tests bestanden`);
