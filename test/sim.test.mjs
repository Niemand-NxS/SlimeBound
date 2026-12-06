import assert from 'node:assert/strict';
import { createState, step, CFG } from '../src/game/sim.js';
import { themeForHour, THEMES } from '../src/game/theme.js';

const DT = 1 / 60;
const idle = { mx: 0, mz: 0, ax: 0, az: 0, a1: false, a2: false, restart: false };
let ok = 0;
const test = (name, fn) => { fn(); ok++; console.log('ok -', name); };

test('Dungeon ist pro Stunde deterministisch und wechselt', () => {
  const a = createState(100);
  const b = createState(100);
  assert.deepEqual(a.obstacles, b.obstacles);
  assert.notEqual(createState(101).theme.id, a.theme.id);
  assert.equal(themeForHour(0).id, themeForHour(THEMES.length).id);
});

test('Spieler bleibt in der Arena und kollidiert mit Hindernissen', () => {
  const s = createState(7);
  s.waveTimer = 999;
  for (let i = 0; i < 600; i++) step(s, { ...idle, mx: 1 }, DT);
  assert.ok(Math.hypot(s.player.x, s.player.z) <= CFG.arenaR + 1e-6);
  for (const o of s.obstacles) assert.ok(Math.hypot(s.player.x - o.x, s.player.z - o.z) >= o.r + CFG.playerR - 1e-6);
});

test('Schleimschuss trifft und besiegt einen Gegner, Loot wird eingesammelt', () => {
  const s = createState(3);
  s.waveTimer = 999;
  s.obstacles = [];
  s.enemies.push({ id: 9001, x: 6, z: 0, hp: 1, maxHp: 1, speed: 0, kx: 0, kz: 0, hitT: 0 });
  step(s, { ...idle, ax: 1, az: 0, a1: true }, DT);
  for (let i = 0; i < 120; i++) step(s, { ...idle, ax: 1, az: 0 }, DT);
  assert.equal(s.enemies.length, 0);
  assert.equal(s.kills, 1);
  for (let i = 0; i < 300 && s.gold === 0; i++) step(s, { ...idle, mx: 1 }, DT);
  assert.ok(s.gold >= 1);
});

test('Schleimschlag verletzt nahe Gegner und hat Abklingzeit', () => {
  const s = createState(3);
  s.waveTimer = 999;
  s.enemies.push({ id: 9002, x: 2, z: 0, hp: 5, maxHp: 5, speed: 0, kx: 0, kz: 0, hitT: 0 });
  step(s, { ...idle, a2: true }, DT);
  assert.equal(s.enemies[0].hp, 5 - CFG.slamDmg);
  step(s, { ...idle, a2: true }, DT);
  assert.equal(s.enemies[0].hp, 5 - CFG.slamDmg);
  assert.ok(s.player.cd2 > 0);
});

test('Tod und Neustart', () => {
  const s = createState(3);
  s.waveTimer = 999;
  s.player.hp = 1;
  s.enemies.push({ id: 9003, x: 0.5, z: 0, hp: 3, maxHp: 3, speed: 0, kx: 0, kz: 0, hitT: 0 });
  step(s, idle, DT);
  assert.equal(s.player.dead, true);
  step(s, { ...idle, restart: true }, DT);
  assert.equal(s.player.dead, false);
  assert.equal(s.player.hp, CFG.playerHp);
});

test('Bot spielt 3 Minuten ohne ungültige Werte, Wellen und Gold entstehen', () => {
  const s = createState(5);
  let maxWave = 0;
  for (let i = 0; i < 60 * 180; i++) {
    const p = s.player;
    let best = null, bd = 1e9;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bd) { bd = d; best = e; }
    }
    const inp = { mx: 0, mz: 0, ax: best ? best.x - p.x : 0, az: best ? best.z - p.z : 0, a1: !!best, a2: !!best && bd < 2.5, restart: true };
    step(s, inp, DT);
    s.events.length = 0;
    maxWave = Math.max(maxWave, s.wave);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.hp));
  }
  assert.ok(maxWave >= 2, 'Wellen: ' + maxWave);
  assert.ok(s.gold > 0);
});

console.log(`\n${ok} Tests bestanden`);
