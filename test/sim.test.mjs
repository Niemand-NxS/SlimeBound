import assert from 'node:assert/strict';
import { createState, step, CFG } from '../src/game/sim.js';
import { themeForHour, THEMES } from '../src/game/theme.js';
import { openWorld, flowField, flowAt, solidCell, T } from '../src/game/world.js';

const DT = 1 / 60;
const idle = { mx: 0, mz: 0, ax: 0, az: 0, atk: false, heavy: false, roll: false, fire: false, use: false, restart: false };
let ok = 0;
const test = (name, fn) => { fn(); ok++; console.log('ok -', name); };
const enemy = (id, x, z, hp = 3, kind = 'root') => ({ id, kind, x, z, hp, maxHp: hp, speed: 0, kx: 0, kz: 0, hitT: 0, shootT: 99, aggro: false });
// Offene Testarena ohne Gegner, Spieler in der Mitte
const arena = () => {
  const s = createState(3, {}, 'dungeon', 1);
  s.world = openWorld(40, 40);
  s.enemies = [];
  s.totalEnemies = 0;
  s.player.x = 20; s.player.z = 20;
  s.flowCell = -1;
  return s;
};

test('Dungeon ist pro Stunde/Durchlauf deterministisch und wechselt', () => {
  const a = createState(100, {}, 'dungeon', 1);
  const b = createState(100, {}, 'dungeon', 1);
  assert.deepEqual(a.world.rooms, b.world.rooms);
  assert.deepEqual(Array.from(a.world.tiles), Array.from(b.world.tiles));
  assert.notEqual(createState(101, {}, 'dungeon', 1).theme.id, a.theme.id);
  assert.notDeepEqual(createState(100, {}, 'dungeon', 2).world.rooms, a.world.rooms);
  assert.equal(themeForHour(0).id, themeForHour(THEMES.length).id);
});

test('Dungeon besteht aus mehreren Räumen und Gängen, alles ist erreichbar', () => {
  for (let h = 0; h < 25; h++) {
    const s = createState(h, {}, 'dungeon', h);
    const w = s.world;
    assert.ok(w.rooms.length >= 5, `Räume: ${w.rooms.length}`);
    const f = flowField(w, s.player.x, s.player.z);
    for (const r of w.rooms) assert.ok(flowAt(w, f, r.cx + 0.5, r.cz + 0.5) >= 0, 'Raummitte erreichbar');
    for (const sp of w.enemySpawns) assert.ok(flowAt(w, f, sp.x, sp.z) >= 0, 'Gegner-Spawn erreichbar');
    for (const pt of w.portals) assert.ok(flowAt(w, f, pt.x, pt.z) >= 0, 'Portal erreichbar');
    assert.ok(s.enemies.length > 0);
    // Nicht nur eine große Fläche: erhebliche Wandanteile zwischen den Räumen
    const floor = Array.from(w.tiles).filter((t) => t === T.FLOOR).length;
    assert.ok(floor < w.W * w.H * 0.5, 'Boden ist keine einzelne Fläche');
  }
});

test('Dorf: Start ohne Gegner, mit NPCs und Portal, alles erreichbar', () => {
  const s = createState(0, {}, 'village');
  assert.equal(s.enemies.length, 0);
  assert.ok(s.world.npcs.length >= 5);
  assert.equal(s.world.portals[0].to, 'dungeon');
  assert.ok(!solidCell(s.world, Math.floor(s.player.x), Math.floor(s.player.z)));
  const f = flowField(s.world, s.player.x, s.player.z);
  for (const n of s.world.npcs) assert.ok(flowAt(s.world, f, n.x, n.z) >= 0, n.name);
  assert.ok(flowAt(s.world, f, s.world.portals[0].x, s.world.portals[0].z) >= 0);
  for (let i = 0; i < 600; i++) step(s, idle, DT);
  assert.equal(s.enemies.length, 0);
});

test('Spieler läuft nie in Wände (Dorf und Dungeon, alle Richtungen)', () => {
  for (const mode of ['village', 'dungeon']) {
    for (let a = 0; a < 8; a++) {
      const s = createState(4, {}, mode, 2);
      s.enemies = [];
      const mx = Math.cos((a * Math.PI) / 4), mz = Math.sin((a * Math.PI) / 4);
      for (let i = 0; i < 600; i++) {
        step(s, { ...idle, mx, mz }, DT);
        const p = s.player;
        assert.ok(!solidCell(s.world, Math.floor(p.x), Math.floor(p.z)), `${mode} Richtung ${a} in Wand`);
      }
    }
  }
});

test('Portal im Dorf führt in den Dungeon, NPC spricht', () => {
  const s = createState(0, {}, 'village');
  const pt = s.world.portals[0];
  s.player.x = pt.x; s.player.z = pt.z + 0.8;
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  step(s, { ...idle, use: true }, DT);
  assert.equal(s.travel, 'dungeon');
  const t = createState(0, {}, 'village');
  const n = t.world.npcs[0];
  t.player.x = n.x - 1; t.player.z = n.z;
  for (let i = 0; i < 40; i++) step(t, idle, DT);
  step(t, { ...idle, use: true }, DT);
  const ev = t.events.find((e) => e.type === 'talk');
  assert.ok(ev && ev.text.length > 5);
});

test('Im Dungeon landet man nicht neben dem Rückportal und wird nicht sofort zurückgeschickt', () => {
  for (let h = 0; h < 25; h++) {
    const s = createState(h, {}, 'dungeon', h);
    const pt = s.world.portals[0];
    assert.ok(Math.hypot(s.player.x - pt.x, s.player.z - pt.z) > CFG.talkR + 0.5);
    for (let i = 0; i < 90; i++) step(s, { ...idle, use: true }, DT);
    assert.equal(s.travel, null);
  }
});

test('Hieb trifft nur Gegner im Bogen vor dem Spieler', () => {
  const s = arena();
  s.enemies.push(enemy(1, 22, 20), enemy(2, 18, 20));
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.enemies.find((e) => e.id === 1).hp, 3 - CFG.atkDmg);
  assert.equal(s.enemies.find((e) => e.id === 2).hp, 3);
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.enemies.find((e) => e.id === 1).hp, 3 - CFG.atkDmg, 'Abklingzeit');
});

test('Aufschlag trifft in der Fläche und hat Abklingzeit', () => {
  const s = arena();
  s.enemies.push(enemy(1, 22, 20, 5), enemy(2, 20, 18, 5));
  step(s, { ...idle, heavy: true }, DT);
  assert.ok(s.enemies.every((e) => e.hp === 5 - CFG.heavyDmg));
  assert.ok(s.player.cdHeavy > 0);
});

test('Feuerball explodiert an Wänden und Gegnern, Loot wird eingesammelt', () => {
  const s = arena();
  s.enemies.push(enemy(1, 26, 20, 2));
  step(s, { ...idle, ax: 1, fire: true }, DT);
  for (let i = 0; i < 120; i++) step(s, { ...idle, ax: 1 }, DT);
  assert.equal(s.enemies.length, 0);
  assert.equal(s.kills, 1);
  for (let i = 0; i < 300 && s.gold === 0; i++) step(s, { ...idle, mx: 1 }, DT);
  assert.ok(s.gold >= 1);
  const w = arena();
  step(w, { ...idle, ax: -1, fire: true }, DT);
  for (let i = 0; i < 80; i++) step(w, idle, DT);
  assert.equal(w.shots.length, 0);
  assert.ok(w.events.some((e) => e.type === 'explode'));
});

test('Rolle macht unverwundbar und bewegt schnell', () => {
  const s = arena();
  s.enemies.push(enemy(1, 20.5, 20));
  step(s, { ...idle, mz: 1, roll: true }, DT);
  assert.ok(s.player.invuln > 0);
  const z0 = s.player.z;
  for (let i = 0; i < 10; i++) step(s, idle, DT);
  assert.ok(s.player.z - z0 > 1.5);
  assert.equal(s.player.hp, CFG.playerHp, 'kein Schaden während der Rolle');
});

test('Spuck-Gegner schießt und trifft; Tod führt zurück ins Dorf', () => {
  const s = arena();
  s.player.hp = 1;
  const e = enemy(1, 26, 20, 2, 'spitter');
  e.shootT = 0; e.aggro = true;
  s.enemies.push(e);
  for (let i = 0; i < 180 && !s.player.dead; i++) step(s, idle, DT);
  assert.equal(s.player.dead, true);
  step(s, { ...idle, restart: true }, DT);
  assert.equal(s.player.dead, true, 'kurze Sperre nach dem Tod');
  for (let i = 0; i < 60; i++) step(s, idle, DT);
  step(s, { ...idle, restart: true }, DT);
  assert.equal(s.player.dead, false);
  assert.equal(s.travel, 'village');
});

test('Gegner finden den Weg durch Gänge zum Spieler', () => {
  const s = createState(9, {}, 'dungeon', 3);
  const w = s.world;
  const last = w.rooms[w.rooms.length - 1];
  const e = s.enemies.find((x) => x.room === w.rooms.length - 1 && x.kind === 'root');
  assert.ok(e);
  s.enemies = [e];
  e.aggro = true;
  s.player.invuln = 1e9;
  let best = 1e9;
  const d0 = Math.hypot(e.x - s.player.x, e.z - s.player.z);
  for (let i = 0; i < 60 * 90; i++) {
    step(s, idle, DT);
    best = Math.min(best, Math.hypot(e.x - s.player.x, e.z - s.player.z));
    if (best < 1.5) break;
  }
  assert.ok(best < 1.5, `Gegner kam nur bis ${best.toFixed(1)} (Start ${d0.toFixed(1)}), Raum ${last.cx},${last.cz}`);
});

test('Gegner schlafen, bis der Spieler nah genug ist', () => {
  const s = createState(9, {}, 'dungeon', 3);
  const far = s.enemies.filter((e) => Math.hypot(e.x - s.player.x, e.z - s.player.z) > 30);
  assert.ok(far.length > 0);
  const pos = far.map((e) => [e.x, e.z]);
  for (let i = 0; i < 120; i++) step(s, idle, DT);
  far.forEach((e, i) => { assert.equal(e.aggro, false); assert.equal(e.x, pos[i][0]); });
});

test('Bot kämpft 3 Minuten im Dungeon ohne ungültige Werte', () => {
  const s = createState(5, {}, 'dungeon', 1);
  for (const e of s.enemies) e.aggro = true;
  s.player.hp = s.player.maxHp = 400; // Dauertest der Kampfsysteme
  let n = 0;
  for (let i = 0; i < 60 * 180; i++) {
    const p = s.player;
    let best = null, bd = 1e9;
    for (const e of s.enemies) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bd) { bd = d; best = e; }
    }
    step(s, { ...idle, ax: best ? best.x - p.x : 0, az: best ? best.z - p.z : 0, atk: !!best && bd < 2.8, heavy: !!best && bd < 2, roll: n++ % 120 === 0, fire: !!best && bd > 3 }, DT);
    s.events.length = 0;
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.hp));
  }
  assert.ok(s.kills > 0, 'Besiegt: ' + s.kills);
});

console.log(`\n${ok} Tests bestanden`);
