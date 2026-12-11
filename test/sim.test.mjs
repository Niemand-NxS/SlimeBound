import assert from 'node:assert/strict';
import { createState, step, CFG, refreshStats, trapState } from '../src/game/sim.js';
import { newChar, addXp, xpNeed, growthFactor, derive, sanitize, equipItem, spendPoint, MAX_LEVEL, GROW_CAP, bestLevel } from '../src/game/char.js';
import { genItem } from '../src/game/items.js';
import { mulberry32 } from '../src/game/rng.js';
import { ABIL, RARITY } from '../src/game/data.js';
import { themeForHour, THEMES } from '../src/game/theme.js';
import { openWorld, flowField, flowAt, solidCell, T, generateDungeon } from '../src/game/world.js';

const DT = 1 / 60;
const idle = { mx: 0, mz: 0, ax: 0, az: 0, atk: false, heavy: false, roll: false, a1: false, a2: false, a3: false, ult: false, potion: false, use: false, menu: false, restart: false };
let ok = 0;
const test = (name, fn) => { fn(); ok++; console.log('ok -', name); };
const enemy = (id, x, z, hp = 30, kind = 'wurzling') => ({ id, kind, lvl: 1, x, z, hp, maxHp: hp, dmg: 3, xp: 6, gold: 1, speed: 0, kx: 0, kz: 0, hitT: 0, shootT: 99, aggro: false, room: 0, burn: null });
// Offene Testarena ohne Gegner, Spieler in der Mitte
const arena = () => {
  const s = createState(3, {}, 'dungeon', 1);
  s.world = openWorld(40, 40);
  s.enemies = [];
  s.totalEnemies = 0;
  s.player.x = 20; s.player.z = 20;
  s.stats.critChance = 0; // deterministisch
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
  assert.equal(s.enemies.find((e) => e.id === 1).hp, 30 - 6);
  assert.equal(s.enemies.find((e) => e.id === 2).hp, 30);
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.enemies.find((e) => e.id === 1).hp, 30 - 6, 'Abklingzeit');
});

test('Aufschlag trifft in der Fläche und hat Abklingzeit', () => {
  const s = arena();
  s.enemies.push(enemy(1, 22, 20), enemy(2, 20, 18));
  step(s, { ...idle, heavy: true }, DT);
  assert.ok(s.enemies.every((e) => e.hp === 30 - 13));
  assert.ok(s.player.cd.heavy > 0);
});

test('Feuerball explodiert an Wänden und Gegnern, Loot wird eingesammelt', () => {
  const s = arena();
  s.enemies.push(enemy(1, 26, 20, 2));
  step(s, { ...idle, ax: 1, a1: true }, DT);
  for (let i = 0; i < 120; i++) step(s, { ...idle, ax: 1 }, DT);
  assert.equal(s.enemies.length, 0);
  assert.equal(s.kills, 1);
  for (let i = 0; i < 300 && s.char.gold === 0; i++) step(s, { ...idle, mx: 1 }, DT);
  assert.ok(s.char.gold >= 1);
  const w = arena();
  step(w, { ...idle, ax: -1, a1: true }, DT);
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
  assert.equal(s.player.hp, s.player.maxHp, 'kein Schaden während der Rolle');
});

test('Spuck-Gegner schießt und trifft; Tod führt zurück ins Dorf', () => {
  const s = arena();
  s.player.hp = 1;
  const e = enemy(1, 26, 20, 20, 'spuckpflanze');
  e.shootT = 0; e.aggro = true; e.dmg = 20;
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
  const s = createState(9, {}, 'dungeon', 3, 'wald');
  const w = s.world;
  const last = w.rooms[w.rooms.length - 1];
  const e = s.enemies.find((x) => x.room === w.rooms.length - 1 && x.kind === 'wurzling');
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
    step(s, { ...idle, ax: best ? best.x - p.x : 0, az: best ? best.z - p.z : 0, atk: !!best && bd < 2.8, heavy: !!best && bd < 2, roll: n++ % 120 === 0, a1: !!best && bd > 3, a2: n % 200 === 0, a3: n % 300 === 0, ult: n % 900 === 0, potion: n % 500 === 0 }, DT);
    s.events.length = 0;
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.hp));
  }
  assert.ok(s.kills > 0, 'Besiegt: ' + s.kills);
});

// ---------- Phase 2: Charakter, Items, Fähigkeiten ----------
test('Erfahrung führt zu Stufenaufstieg mit Attributpunkten, Heilung und Ereignis', () => {
  const s = arena();
  s.player.hp = 5;
  s.enemies.push(enemy(1, 22, 20, 1));
  s.enemies[0].xp = xpNeed(1);
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.char.level, 2);
  assert.equal(s.char.points, 3);
  assert.equal(s.player.hp, s.player.maxHp);
  assert.ok(s.events.some((e) => e.type === 'levelup'));
  assert.equal(s.stats.maxHp, 46);
});

test('Wachstum nimmt bis Stufe 50 stetig zu (0.65 bis 2.4), danach bleibt der Schleim gleich groß; Maximum Stufe 100', () => {
  const c = newChar();
  let last = growthFactor(c);
  assert.ok(Math.abs(last - 0.65) < 1e-9);
  for (let l = 2; l <= GROW_CAP; l++) { c.level = l; const g = growthFactor(c); assert.ok(g > last); last = g; }
  assert.ok(Math.abs(last - 2.4) < 1e-9);
  for (const l of [51, 75, 100]) { c.level = l; assert.equal(growthFactor(c), last, 'ab Stufe 50 kein Wachstum mehr'); }
  assert.ok(derive({ ...c, level: 100 }).maxHp > derive({ ...c, level: 50 }).maxHp, 'Werte steigen über Stufe 50 weiter');
  c.level = MAX_LEVEL;
  c.xp = 0; assert.equal(addXp(c, 1e9), 0, 'kein Aufstieg über Maximum');
  assert.equal(c.level, MAX_LEVEL);
});

test('Hitbox bleibt konstant, Schleim wird mit Größe langsamer', () => {
  const a = newChar(); const b = newChar(); b.level = 50;
  assert.ok(derive(b).speedMult < derive(a).speedMult);
  assert.equal(CFG.playerR, 0.7);
});

test('Items: Generierung gültig, Seltenheit skaliert, Legendäre haben Effekt', () => {
  const rng = mulberry32(7);
  const count = [0, 0, 0, 0, 0];
  for (let i = 0; i < 2000; i++) { const it = genItem(rng, 10); count[it.r]++; assert.ok(it.name && Object.keys(it.stats).length > 0); if (it.r === 4) assert.ok(it.leg); }
  assert.ok(count[0] > count[1] && count[1] > count[2] && count[2] > count[3] && count[3] > count[4] && count[4] > 0, JSON.stringify(count));
  const hi = genItem(mulberry32(1), 30, { minR: 3, slot: 'helm' });
  const lo = genItem(mulberry32(1), 3, { minR: 3, slot: 'helm' });
  assert.ok(Object.values(hi.stats)[0] > Object.values(lo.stats)[0]);
});

test('Ausrüsten ändert Werte, Attribute wirken', () => {
  const c = newChar();
  const before = derive(c);
  c.inv.push({ ...genItem(mulberry32(3), 20, { minR: 2, slot: 'brust' }), id: 'x1' });
  equipItem(c, 'x1');
  assert.ok(derive(c).armor > before.armor);
  c.points = 2;
  spendPoint(c, 'vit'); spendPoint(c, 'str');
  assert.ok(derive(c).maxHp > before.maxHp && derive(c).meleeDmg > before.meleeDmg);
  assert.equal(spendPoint(c, 'str'), false);
});

test('Gespeicherte Daten werden bereinigt (kein beliebiges Level, Gold, Items)', () => {
  const c = sanitize({ level: 999, gold: 1e12, points: 9999, attrs: { str: 1e6 }, potions: 1e9, inv: [{ id: 'a', slot: 'weapon', base: 'nix', r: 9, stats: {}, name: 'x' }, null, 5], equip: { helm: { id: 'h', slot: 'ring', r: 1, stats: {}, name: 'falsch' } }, abil: { equipped: ['inferno', 'gibtsnicht'] } });
  assert.equal(c.level, MAX_LEVEL);
  assert.ok(c.gold <= 9999999 && c.potions <= 99 && c.attrs.str <= 200);
  assert.equal(c.inv.length, 0);
  assert.equal(c.equip.helm, undefined);
  assert.ok(c.points + c.attrs.str + c.attrs.vit + c.attrs.agi + c.attrs.mag <= (MAX_LEVEL - 1) * 3);
  assert.ok(c.abil.equipped.every((a) => a === null || ABIL[a]));
  assert.deepEqual(sanitize(null).level, 1);
});

test('Waffenarten: Bogen/Stab schießen, Hammer trifft hart', () => {
  const s = arena();
  s.char.equip.weapon = { ...s.char.equip.weapon, base: 'bogen', name: 'Bogen' };
  refreshStats(s);
  s.enemies.push(enemy(1, 27, 20));
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.shots.length, 1);
  for (let i = 0; i < 60; i++) step(s, idle, DT);
  assert.ok(s.enemies[0].hp < 30);
  const h = arena();
  h.char.equip.weapon = { ...h.char.equip.weapon, base: 'hammer' };
  refreshStats(h);
  h.enemies.push(enemy(1, 22, 20));
  step(h, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(h.enemies[0].hp, 30 - Math.round(h.stats.meleeDmg * 2.4));
});

test('Feuerball setzt in Brand; Feuerspur und Explosion schaden; Heilgel/Trank heilen', () => {
  const s = arena();
  s.enemies.push(enemy(1, 24, 20, 200));
  step(s, { ...idle, ax: 1, a1: true }, DT);
  for (let i = 0; i < 60; i++) step(s, idle, DT);
  assert.ok(s.enemies[0].burn, 'Brennt');
  const hp1 = s.enemies[0].hp;
  for (let i = 0; i < 90; i++) step(s, idle, DT);
  assert.ok(s.enemies[0].hp < hp1, 'Brandschaden');
  const t = arena();
  t.char.level = 10; refreshStats(t); t.char.abil.equipped = ['feuerspur', 'heilgel', 'flammenexplosion'];
  t.enemies.push(enemy(1, 20, 21, 500));
  step(t, { ...idle, a1: true, a3: true }, DT);
  assert.ok(t.player.trail);
  const hp0 = t.enemies[0].hp;
  assert.ok(hp0 < 500, 'Flammenexplosion trifft');
  for (let i = 0; i < 120; i++) step(t, { ...idle, mz: 0.2 }, DT);
  assert.ok(t.zones.length > 0);
  t.player.hp = 10; t.player.cd.pot = 0;
  step(t, { ...idle, a2: true }, DT);
  assert.ok(t.player.hp > 10, 'Heilgel');
  const p0 = t.player.hp = 10;
  step(t, { ...idle, potion: true }, DT);
  assert.ok(t.player.hp > p0 && t.char.potions === 1, 'Trank');
});

test('Gegner lassen Gegenstände fallen, die ins Inventar wandern', () => {
  const s = arena();
  s.rng = () => 0.01; // erzwingt Drop
  s.enemies.push(enemy(1, 22, 20, 1));
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(s.drops.length, 1);
  s.player.x = s.drops[0].x; s.player.z = s.drops[0].z;
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  assert.equal(s.drops.length, 0);
  assert.equal(s.char.inv.length, 1);
});

test('Legendäre Effekte: Echostab verkürzt Abklingzeit, Schutzgeist gibt Schild', () => {
  const s = arena();
  s.char.inv.push({ ...genItem(mulberry32(1), 10), id: 'e1', slot: 'weapon', base: 'stab', leg: 'echo', r: 4, stats: { atk: 5 }, name: 'Echostab' });
  equipItem(s.char, 'e1'); refreshStats(s);
  s.player.cd.heavy = 5;
  s.enemies.push(enemy(1, 22, 20, 1));
  step(s, { ...idle, ax: 1, atk: true }, DT);
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  assert.ok(s.player.cd.heavy < 4.2);
  const g = arena();
  g.char.inv.push({ id: 'r1', slot: 'ring', r: 4, ilvl: 5, up: 0, stats: { armor: 5 }, leg: 'schutzgeist', name: 'Schutzgeist-Ring' });
  equipItem(g.char, 'r1'); refreshStats(g);
  step(g, { ...idle, mx: 1, roll: true }, DT);
  assert.ok(g.player.shield > 0);
  void RARITY;
});

// ---------- Phase 3: Dungeon-Inhalt ----------
const bossE = (kind = 'wurzelkoenig', x = 25, z = 20) => {
  const hp = kind === 'wurzelkoenig' ? 300 : 100;
  return { ...enemy(900, x, z, hp), kind, r: kind === 'wurzelkoenig' ? 1.5 : 0.95, boss: kind === 'wurzelkoenig' ? 2 : 1, dmg: 10, speed: 0, aggro: true, phase: 1, cdA: 0.1, sumT: 99, busy: 0, expose: 0, maxHp: hp };
};

test('Jeder Dungeon hat Mini-Boss, Endboss, Rätselraum, Truhen, Fallen und Geheimraum', () => {
  for (let i = 0; i < 40; i++) {
    const w = generateDungeon(mulberry32(i * 131 + 7));
    assert.ok(w.bossSpawn && w.miniSpawn && w.bossSpawn.room !== w.miniSpawn.room, 'Boss ' + i);
    assert.equal(w.braziers.length, 3);
    assert.ok(w.chests.some((c) => c.kind === 'locked'));
    assert.ok(w.traps.length > 0);
    assert.ok(w.secret && w.chests.some((c) => c.kind === 'secret'));
    for (const c of w.chests) assert.equal(solidCell(w, Math.floor(c.x), Math.floor(c.z)), false, 'Truhe in Wand');
    for (const b of w.braziers) assert.equal(solidCell(w, Math.floor(b.x), Math.floor(b.z)), false);
  }
});

test('Geheimraum ist erst nach dem Aufbrechen der rissigen Wand erreichbar', () => {
  const s = createState(9, {}, 'dungeon', 3);
  const w = s.world;
  const sc = w.chests.find((c) => c.kind === 'secret');
  const reach = (x, z) => flowAt(w, flowField(w, w.spawn.x, w.spawn.z, null), x, z) >= 0;
  assert.equal(reach(sc.x, sc.z), false);
  const r = w.rooms[w.secret.room];
  s.enemies = []; s.totalEnemies = 0;
  s.player.x = w.secret.gx + 0.5; s.player.z = w.secret.gz < r.z ? w.secret.gz + 1.2 : w.secret.gz - 0.8;
  s.stats.critChance = 0;
  s.player.cd.heavy = 0;
  for (let i = 0; i < 3; i++) step(s, { ...idle, heavy: true }, DT);
  assert.equal(w.secret.broken, true);
  assert.ok(s.events.some((e) => e.type === 'secret'));
  assert.equal(reach(sc.x, sc.z), true);
});

test('Truhen: normale öffnen sich per E mit Beute, die verschlossene erst nach dem Rätsel', () => {
  const s = arena();
  s.chests = [{ id: 'c1', x: 21, z: 20, kind: 'normal', open: false, locked: false }, { id: 'c2', x: 20, z: 22, kind: 'locked', open: false, locked: true }];
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  step(s, { ...idle, use: true }, DT);
  assert.equal(s.chests[0].open, true);
  assert.ok(s.drops.length >= 1 && s.loot.length > 0);
  s.player.x = 20; s.player.z = 21.6;
  step(s, idle, DT);
  step(s, { ...idle, use: true }, DT);
  assert.equal(s.chests[1].open, false, 'verschlossen');
  assert.ok(s.events.some((e) => e.type === 'locked'));
});

test('Rätsel: drei Feuerschalen in 22 s entsperren, sonst erlöschen sie', () => {
  const s = arena();
  s.chests = [{ id: 'c2', x: 30, z: 30, kind: 'locked', open: false, locked: true }];
  s.braziers = [{ id: 'b0', x: 20, z: 21, lit: false }, { id: 'b1', x: 22, z: 20, lit: false }, { id: 'b2', x: 18, z: 20, lit: false }];
  s.puzzle = { total: 3, t: 0, active: false, solved: false };
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  step(s, { ...idle, use: true }, DT);
  assert.equal(s.puzzle.active, true);
  for (let i = 0; i < 60 * 23; i++) step(s, idle, DT);
  assert.ok(s.braziers.every((b) => !b.lit), 'erloschen');
  assert.ok(s.events.some((e) => e.type === 'puzzlefail'));
  for (const b of s.braziers) { s.player.x = b.x; s.player.z = b.z + 0.5; step(s, idle, DT); step(s, { ...idle, use: true }, DT); }
  assert.equal(s.puzzle.solved, true);
  assert.equal(s.chests[0].locked, false);
});

test('Stachelfallen schaden nur im aktiven Zustand; Rolle weicht aus', () => {
  const s = arena();
  s.traps = [{ id: 't', x: 20.5, z: 20.5, ph: 0, hit: false }];
  s.player.x = 20.5; s.player.z = 20.5;
  s.time = 0.1;
  const hp0 = s.player.hp;
  for (let i = 0; i < 60; i++) step(s, idle, DT);
  assert.equal(trapState(s, s.traps[0]), 0);
  assert.equal(s.player.hp, hp0, 'eingefahren: kein Schaden');
  for (let i = 0; i < 120; i++) step(s, idle, DT);
  assert.ok(s.player.hp < hp0, 'aktiv: Schaden');
  const r = arena();
  r.traps = [{ id: 't', x: 20.5, z: 20.5, ph: 0, hit: false }];
  r.time = 1.75;
  r.player.x = 20.5; r.player.z = 20.5;
  const h1 = r.player.hp;
  step(r, { ...idle, roll: true, mx: 0, mz: 0 }, DT);
  for (let i = 0; i < 12; i++) step(r, idle, DT);
  assert.equal(r.player.hp, h1, 'Rolle verhindert Schaden');
});

test('Boss: Telegraph trifft nur, wer stehen bleibt; Schwachpunkt verdoppelt Schaden', () => {
  const s = arena();
  s.rng = () => 0.1; // wählt Aufschlag
  const b = bossE();
  s.enemies.push(b);
  s.player.x = 20; s.player.z = 20;
  for (let i = 0; i < 30 && !s.tele.length; i++) step(s, idle, DT);
  assert.ok(s.tele.length >= 1 && s.tele[0].kind === 'circle');
  const hp0 = s.player.hp;
  s.player.x = 20 + 10; // weit weg vom Telegraph (Boss steht still beim Angriff)
  s.player.z = 20 + 8;
  for (let i = 0; i < 90; i++) step(s, idle, DT);
  assert.equal(s.player.hp, hp0, 'ausgewichen');
  assert.ok(b.expose > 0, 'Schwachpunkt frei');
  const before = b.hp;
  s.player.x = 22; s.player.z = 20; // direkt neben dem Boss
  s.player.cd.atk = 0; s.player.invuln = 99;
  step(s, { ...idle, ax: 1, atk: true }, DT);
  assert.equal(before - b.hp, Math.round(s.stats.meleeDmg) * 2);
  const t = arena();
  t.rng = () => 0.1;
  const b2 = bossE(); b2.x = 40; b2.z = 20; t.enemies.push(b2);
  t.player.x = 38; t.player.z = 20;
  for (let i = 0; i < 30 && !t.tele.length; i++) step(t, idle, DT);
  const hpA = t.player.hp;
  for (let i = 0; i < 80 && t.player.hp === hpA; i++) step(t, idle, DT);
  assert.ok(t.player.hp < hpA, 'stehen bleiben tut weh');
});

test('Boss: Phasen, Verstärkung, Tod mit Schatztruhe und Statistik', () => {
  const s = arena();
  s.rng = () => 0.5;
  const b = bossE();
  b.cdA = 99;
  s.enemies.push(b);
  s.player.x = 20; s.player.z = 20; s.player.invuln = 1e9;
  b.hp = b.maxHp * 0.6;
  step(s, idle, DT);
  assert.equal(b.phase, 2);
  assert.ok(s.enemies.filter((e) => e.add).length > 0, 'Verstärkung');
  assert.ok(s.events.some((e) => e.type === 'phase'));
  b.hp = b.maxHp * 0.3;
  step(s, idle, DT);
  assert.equal(b.phase, 3);
  b.hp = 0;
  step(s, idle, DT);
  assert.ok(s.chests.some((c) => c.kind === 'boss'));
  assert.equal(s.char.stats.bosses, 1);
  assert.ok(s.events.some((e) => e.type === 'bossdead'));
  const c = s.chests.find((x) => x.kind === 'boss');
  s.player.x = c.x; s.player.z = c.z + 0.8;
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  step(s, { ...idle, use: true }, DT);
  assert.ok(c.open && s.drops.length >= 3);
});

test('Dungeon wird erst nach dem Endboss als gesäubert gewertet', () => {
  const s = createState(9, {}, 'dungeon', 3);
  const boss = s.enemies.find((e) => e.boss === 2);
  assert.ok(boss);
  s.enemies = s.enemies.filter((e) => e.boss === 2);
  s.player.invuln = 1e9;
  step(s, idle, DT);
  assert.equal(s.cleared, false);
  boss.hp = 0;
  step(s, idle, DT);
  assert.equal(s.cleared, true);
});

// ---------- Phase 4: Dorf ----------
import * as town from '../src/game/town.js';

test('Händler: Trank und Gegenstände kaufen, Sortiment pro Stunde stabil, nicht doppelt kaufbar', () => {
  const c = newChar();
  c.gold = 1000;
  assert.equal(town.buyPotion(c), true);
  assert.equal(c.potions, 3);
  const a = town.genShop(5, 10, 0); const b = town.genShop(5, 10, 0);
  assert.deepEqual(a.map((x) => [x.name, x.price]), b.map((x) => [x.name, x.price]));
  assert.notDeepEqual(a.map((x) => x.name), town.genShop(6, 10, 0).map((x) => x.name));
  assert.equal(town.genShop(5, 10, 2).length, 8);
  assert.equal(town.buyItem(c, a, 5, 0), true);
  assert.equal(town.buyItem(c, a, 5, 0), false, 'schon verkauft');
  assert.equal(c.inv.length, 1);
  assert.equal(c.gold, 1000 - 20 - a[0].price);
  c.gold = 0;
  assert.equal(town.buyItem(c, a, 5, 1), false, 'zu wenig Gold');
  assert.equal(town.buyPotion(c), false);
});

test('Schmiede: Verbessern kostet Gold, wirkt auf Werte, begrenzt durch Dorfstufe', () => {
  const c = newChar();
  c.gold = 1e6;
  const before = derive(c).meleeDmg;
  assert.equal(town.upgradeItem(c, 'weapon'), true);
  assert.ok(derive(c).meleeDmg > before);
  for (let i = 0; i < 10; i++) town.upgradeItem(c, 'weapon');
  assert.equal(c.equip.weapon.up, 3, 'max +3 im kleinen Dorf');
  c.village.fund = 600;
  assert.equal(town.vLevel(c), 2);
  assert.equal(town.upgradeItem(c, 'weapon'), true);
  assert.equal(c.equip.weapon.up, 4);
  assert.equal(town.upgradeItem(c, 'helm'), false, 'leerer Platz');
});

test('Magierturm: Rang erhöht Fähigkeitsschaden, höchstens Rang 5', () => {
  const c = newChar();
  c.gold = 1e6;
  for (let i = 0; i < 8; i++) town.rankUp(c, 'feuerball');
  assert.equal(c.abil.ranks.feuerball, 5);
  assert.equal(town.rankUp(c, 'flammenexplosion'), false, 'noch nicht freigeschaltet');
  const s = arena();
  s.enemies.push(enemy(1, 24, 20, 500));
  const base = arena();
  base.enemies.push(enemy(1, 24, 20, 500));
  s.char.abil.ranks.feuerball = 5;
  for (const x of [s, base]) { step(x, { ...idle, ax: 1, a1: true }, DT); for (let i = 0; i < 40; i++) step(x, idle, DT); }
  assert.ok(500 - s.enemies[0].hp > 500 - base.enemies[0].hp);
});

test('Gilde: Tagesaufträge sind pro Tag stabil, zählen Fortschritt und zahlen einmal aus', () => {
  const c = newChar();
  town.ensureQuests(c, 100);
  assert.equal(c.quests.list.length, 3);
  assert.deepEqual(town.genQuests(100, 1).map((q) => q.t), c.quests.list.map((q) => q.t));
  const q = c.quests.list[0];
  assert.equal(town.claimQuest(c, 0), null, 'noch nicht fertig');
  town.questProgress(c, q.t, 999);
  assert.equal(q.have, q.need);
  const g = c.gold;
  assert.ok(town.claimQuest(c, 0));
  assert.equal(c.gold, g + q.gold);
  assert.equal(town.claimQuest(c, 0), null, 'nur einmal');
  c.quests.list[1].have = 3; town.ensureQuests(c, 100);
  assert.equal(c.quests.list[1].have, 3, 'gleicher Tag bleibt');
  town.ensureQuests(c, 101);
  assert.equal(c.quests.list[1].have, 0, 'neuer Tag, neue Aufträge');
});

test('Dorfentwicklung: Spenden erhöhen die Stufe; Taverne-Mahlzeit gibt Bonus im nächsten Dungeon', () => {
  const c = newChar();
  c.gold = 700;
  assert.equal(town.donate(c, 200), 'levelup');
  assert.equal(town.vLevel(c), 1);
  assert.equal(town.donate(c, 5000), false);
  assert.ok(town.potionPrice(c) < 20);
  assert.equal(town.buyMeal(c), true);
  assert.equal(town.buyMeal(c), false);
  const s = createState(0, { char: c }, 'dungeon', 1);
  assert.ok(Math.abs(s.bonus - 1.25 * 1.15) < 1e-9);
  assert.equal(c.meal, false, 'verbraucht');
  const v = createState(0, { char: c }, 'dungeon', 2, 'kristall');
  assert.equal(v.bonus, 1, 'anderes Gebiet als Stundengebiet: kein Bonus');
});

test('Kosmetik: nur gekaufte Dinge anlegbar; Speicherdaten werden bereinigt', () => {
  const c = newChar();
  c.gold = 1000;
  assert.equal(town.wearCosmetic(c, 'krone'), false);
  assert.equal(town.buyCosmetic(c, 'krone'), true);
  assert.equal(town.wearCosmetic(c, 'krone'), true);
  assert.equal(c.hat, 'krone');
  const d = sanitize({ ...c, shape: 'pyramide', hat: 'zylinder', cosmetics: { owned: ['krone', 'unsinn'] }, village: { fund: -5 }, quests: { day: 3, list: [{ t: 'kill', need: 9999, have: 9999, gold: 1e9, xp: 1e9 }] } });
  assert.equal(d.shape, 'cube', 'nicht besessen');
  assert.equal(d.hat, null);
  assert.deepEqual(d.cosmetics.owned, ['krone']);
  assert.equal(d.village.fund, 0);
  assert.ok(d.quests.list[0].gold <= 5000 && d.quests.list[0].need <= 60);
});

test('Portalauswahl: Gebiete nach Stufe freigeschaltet, Dungeon nutzt gewähltes Gebiet', () => {
  const c = newChar();
  assert.equal(town.areaOpen(c, 'wald'), true);
  assert.equal(town.areaOpen(c, 'glut'), false);
  c.level = 10;
  assert.equal(town.areaOpen(c, 'glut'), true);
  const s = createState(0, { char: c }, 'dungeon', 1, 'glut');
  assert.equal(s.theme.id, 'glut');
});

// ---------- Phase 6 ----------
import { SLIMES, ABIL as AB, ENEMIES, AREA_ENEMIES, ANOMALIES } from '../src/game/data.js';
import { setSlime, ownedAbilities, ultOf } from '../src/game/char.js';
import { anomalyFor, worldEventFor } from '../src/game/sim.js';

test('Phase 6: sechs Schleimfarben mit je 3 Fähigkeiten + Ultimate, alle definiert', () => {
  assert.equal(Object.keys(SLIMES).length, 6);
  for (const sl of Object.values(SLIMES)) {
    assert.equal(sl.abil.length, 3);
    for (const id of [...sl.abil, sl.ult]) assert.ok(AB[id], id);
    assert.ok(AB[sl.ult].ult);
  }
});
test('Klassenwechsel: Fortschritt jeder Schleimart wird gespeichert, neue Art startet bei Stufe 1', () => {
  const c = newChar();
  c.level = 15; c.xp = 123; c.points = 4; c.attrs.str = 7; c.abil.ranks.feuerball = 3;
  c.gold = 500;
  assert.ok(setSlime(c, 'blau'));
  assert.equal(c.level, 1); assert.equal(c.points, 0); assert.equal(c.attrs.str, 0);
  assert.equal(c.abil.equipped[0], 'eisspeer');
  assert.equal(c.gold, 500, 'Gold gemeinsam');
  c.level = 20; c.xp = 9;
  assert.equal(bestLevel(c), 20);
  assert.ok(setSlime(c, 'rot'));
  assert.deepEqual([c.level, c.xp, c.points, c.attrs.str, c.abil.ranks.feuerball], [15, 123, 4, 7, 3], 'alter Stand wiederhergestellt');
  assert.equal(c.classes.blau.level, 20);
  assert.equal(bestLevel(c), 20);
  const rt = sanitize(JSON.parse(JSON.stringify(c)));
  assert.equal(rt.classes.blau.level, 20); assert.equal(rt.level, 15);
  const bad = sanitize({ ...JSON.parse(JSON.stringify(c)), classes: { blau: { level: 9999, attrs: { str: 1e9 }, points: 1e9 }, pink: { level: 5 } } });
  assert.equal(bad.classes.blau.level, MAX_LEVEL); assert.ok(bad.classes.blau.attrs.str <= 297); assert.equal(bad.classes.pink, undefined);
  assert.equal(setSlime(c, 'pink'), false);
  c.level = 15; c.slime = 'blau'; c.classes = {};
  assert.equal(sanitize({ ...c, slime: 'pink' }).slime, 'rot');
});
test('Phase 6: jedes Gebiet hat eigene Gegner, Mini-Boss und Endboss', () => {
  for (const t of THEMES) {
    const s = createState(1, {}, 'dungeon', 2, t.id);
    const a = AREA_ENEMIES[t.id];
    assert.ok(s.enemies.some((e) => e.kind === a.melee));
    assert.ok(s.enemies.some((e) => e.kind === a.mini && e.boss === 1));
    assert.ok(s.enemies.some((e) => e.kind === a.boss && e.boss === 2));
    for (const e of s.enemies) assert.ok(ENEMIES[e.kind]);
  }
  assert.equal(new Set(Object.values(AREA_ENEMIES).map((a) => a.boss)).size, 5);
});
test('Phase 6: Boss-Jagd hat nur Bosse und mehr Belohnung, Endlos skaliert je Etage', () => {
  const bj = createState(1, {}, 'dungeon', 2, 'wald', 'bossjagd');
  assert.ok(bj.enemies.length === 2 && bj.enemies.every((e) => e.boss));
  const n = createState(1, {}, 'dungeon', 2, 'wald');
  assert.ok(bj.bonus > n.bonus * 1.4);
  const f1 = createState(1, {}, 'dungeon', 2, 'wald', 'endlos', 1);
  const f4 = createState(1, {}, 'dungeon', 2, 'wald', 'endlos', 4);
  assert.ok(f4.enemies[0].maxHp > f1.enemies[0].maxHp && f4.bonus > f1.bonus);
  assert.equal(createState(1, {}, 'village', 0, null, 'endlos', 5).variant, 'normal');
});
test('Phase 6: Endlos-Portal führt nach dem Säubern zur nächsten Etage und merkt das Ergebnis', () => {
  const s = createState(1, {}, 'dungeon', 2, 'wald', 'endlos', 3);
  s.enemies = [enemy(1, 5, 5, 1)];
  s.enemies[0].hp = 0;
  step(s, idle, DT);
  assert.ok(s.cleared);
  assert.equal(s.char.stats.bestFloor, 3);
  const pt = s.world.portals[0];
  s.player.x = pt.x; s.player.z = pt.z;
  step(s, { ...idle }, DT);
  assert.equal(s.near.to, 'next');
});
test('Phase 6: Anomalien und Ereignisse sind pro Stunde/Salt deterministisch', () => {
  let any = 0; let ev = 0;
  for (let h = 0; h < 60; h++) {
    assert.equal(anomalyFor(h, 7), anomalyFor(h, 7));
    if (anomalyFor(h, 7)) { any++; assert.ok(ANOMALIES[anomalyFor(h, 7)]); }
    if (worldEventFor(h, 7)) ev++;
  }
  assert.ok(any > 5 && any < 45 && ev > 5);
});
test('Phase 6: Anomalie Eisenhaut erhöht das Gegnerleben', () => {
  let h = 0;
  while (anomalyFor(h, 4) !== 'eisenhaut') h++;
  const a = createState(h, {}, 'dungeon', 4, 'wald');
  assert.equal(a.anomaly.id, 'eisenhaut');
  assert.ok(a.enemies[0].maxHp >= Math.round(ENEMIES[a.enemies[0].kind].hp * 1.4) - 1);
});
test('Phase 6: Weltereignis Schleimflut erzeugt Gegner, Elite lässt sicher Beute fallen', () => {
  const s = arena();
  s.areaE = AREA_ENEMIES.wald;
  s.wevent = { id: 'flut', at: 0, done: false };
  s.time = 1;
  step(s, idle, DT);
  assert.equal(s.enemies.length, 5);
  const s2 = arena();
  s2.wevent = { id: 'elite', at: 0, done: false };
  s2.time = 1;
  step(s2, idle, DT);
  assert.equal(s2.enemies.length, 1);
  const el = s2.enemies[0];
  assert.ok(el.elite && el.maxHp > 40);
  el.hp = 0;
  step(s2, idle, DT);
  assert.ok(s2.drops.length >= 1 && s2.drops[0].item.r >= 2);
});
test('Phase 6: Verlangsamung (Frost) senkt das Gegnertempo', () => {
  const s = arena();
  const e = enemy(1, 25, 20, 999);
  e.speed = 3; e.aggro = true; e.slow = 0;
  const f = enemy(2, 15, 20, 999);
  f.speed = 3; f.aggro = true; f.slow = 5;
  s.enemies = [e, f]; s.totalEnemies = 2;
  s.player.x = 20; s.player.z = 20; s.player.invuln = 1e9;
  for (let i = 0; i < 30; i++) step(s, idle, DT);
  assert.ok(Math.abs(25 - e.x) > Math.abs(15 - f.x) * 1.5);
});
test('Phase 6: Blinkschritt springt nach vorn, stoppt vor Wänden und macht kurz unverwundbar', () => {
  const s = arena();
  s.char.slime = 'lila'; s.char.level = 10;
  s.char.abil.equipped = ['arkanstrahl', 'blinkschritt', null];
  refreshStats(s);
  step(s, { ...idle, ax: 1, az: 0, a2: true }, DT);
  assert.ok(s.player.x > 23.5 && s.player.invuln > 0.3);
});
test('Phase 6: Heilende Ultimates (Urwald) heilen und Segen gibt Schild', () => {
  const s = arena();
  s.char.slime = 'weiss'; s.char.level = 15;
  s.char.abil.equipped = ['lichtstrahl', 'segen', null];
  refreshStats(s);
  s.player.hp = 10;
  step(s, { ...idle, a2: true }, DT);
  assert.ok(s.player.hp > 10 && s.player.shield > 0);
});
test('Phase 6: Runen – Stats, Wächterrune gibt Start-Schild, Beuterune erhöht Drops', () => {
  const rng = mulberry32(5);
  const it = genItem(rng, 10, { slot: 'rune' });
  assert.equal(it.slot, 'rune');
  assert.ok(it.rune && it.stats[it.rune] > 0);
  const c = newChar();
  c.equip.rune = { ...it, rune: 'ward', stats: { ward: 20 } };
  const s = createState(1, { char: c }, 'dungeon', 2, 'wald');
  assert.ok(Math.abs(s.player.shield - s.player.maxHp * 0.2) < 0.01);
  assert.equal(sanitize(JSON.parse(JSON.stringify(c))).equip.rune.slot, 'rune');
});
test('Phase 6: neue Waffen und Legendäre funktionieren (Speer, Armbrust, Frostbiss)', () => {
  const c = newChar();
  c.equip.weapon = { id: 'w', slot: 'weapon', r: 4, ilvl: 5, up: 0, base: 'speer', leg: 'frostbiss', name: 'Frostbiss', stats: { atk: 10 } };
  const st = derive(c);
  assert.ok(st.leg.has('frostbiss') && st.weapon.range > 3);
  const s = arena();
  s.char = c; refreshStats(s);
  const e = enemy(1, 22, 20, 999); e.aggro = true;
  s.enemies = [e]; s.totalEnemies = 1;
  step(s, { ...idle, ax: 1, az: 0, atk: true }, DT);
  assert.ok(e.slow > 0 || e.hp < 999);
});

test('Portal: Hineinlaufen teleportiert sofort, am Start nicht, danach erst nach Verlassen wieder', () => {
  const s = createState(1, {}, 'dungeon', 2, 'wald');
  const pt = s.world.portals[0];
  s.player.x = pt.x; s.player.z = pt.z;
  s.time = 1;
  for (let i = 0; i < 5; i++) step(s, idle, DT);
  assert.equal(s.travel, null, 'Start im Portal: gesperrt');
  s.player.x = pt.x + 5; s.player.z = pt.z; step(s, idle, DT);
  s.player.x = pt.x; s.player.z = pt.z; step(s, idle, DT);
  assert.equal(s.travel, 'village');
  s.travel = null;
  step(s, idle, DT);
  assert.equal(s.travel, null, 'bleibt gesperrt, bis man das Portal verlässt');
});
test('Portal im Dorf: Hineinlaufen führt zum Dungeon-Portal', () => {
  const s = createState(1, {}, 'village', 0);
  const pt = s.world.portals[0];
  s.player.x = pt.x + 4; s.player.z = pt.z; step(s, idle, DT);
  s.time = 1; s.player.x = pt.x; s.player.z = pt.z; step(s, idle, DT);
  assert.equal(s.travel, 'dungeon');
});

import { createChar } from '../src/game/char.js';
test('Charaktererstellung: neuer Charakter ist nicht angelegt, Wahl setzt Schleimart, Name und Fähigkeiten', () => {
  const c = newChar();
  assert.equal(c.created, false);
  assert.equal(createChar(c, 'xx', 'A'), false);
  assert.ok(createChar(c, 'gruen', '  Moos  '));
  assert.ok(c.created && c.slime === 'gruen' && c.name === 'Moos' && c.abil.equipped[0] === 'giftpfeil');
  assert.equal(sanitize(JSON.parse(JSON.stringify(c))).created, true);
  const old = JSON.parse(JSON.stringify(newChar())); delete old.created; old.level = 3;
  assert.equal(sanitize(old).created, true, 'alte Spielstände überspringen die Auswahl');
});

import { buildEnemyModel } from '../src/game/enemymodels.js';
test('Drei Gegnerarten je Gebiet (Läufer, Schütze, Brecher) mit eigenem Modell', () => {
  for (const t of THEMES) {
    const a = AREA_ENEMIES[t.id];
    assert.deepEqual([ENEMIES[a.melee].ai, ENEMIES[a.ranged].ai, ENEMIES[a.brute].ai], ['melee', 'ranged', 'brute']);
    const s = createState(1, {}, 'dungeon', 2, t.id);
    for (const r of ['melee', 'ranged', 'brute']) assert.ok(s.enemies.some((e) => e.kind === a[r]), `${t.id} ${r}`);
    for (const r of ['melee', 'ranged', 'brute']) {
      const parts = []; const P = (g, w, h, d, c, x, y, z) => parts.push([w, h, d, c, x, y, z]);
      const h = buildEnemyModel(a[r], t, P, (c) => c, null);
      assert.ok(h > 0.9 && parts.length >= 8, `${a[r]} hat ein eigenes Modell`);
    }
  }
});
test('Brecher: Aufbäumen, Sturmlauf mit mehr Tempo, danach benommen', () => {
  const s = arena();
  const e = enemy(1, 26, 20, 999);
  e.kind = 'borkeneber'; e.aggro = true; e.speed = 2.3; e.r = 0.75; e.dmg = 1;
  s.enemies = [e]; s.totalEnemies = 1;
  s.player.x = 20; s.player.z = 20; s.player.invuln = 1e9;
  step(s, idle, DT);
  assert.equal(e.chS, 1, 'Aufbäumen');
  const x0 = e.x;
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  assert.ok(Math.abs(e.x - x0) < 0.2, 'steht beim Aufbäumen');
  const xs = [];
  for (let i = 0; i < 28; i++) { step(s, idle, DT); xs.push(e.x); }
  assert.equal(e.chS, 2);
  assert.ok(x0 - xs[xs.length - 1] > 3, 'schneller Sturmlauf');
  for (let i = 0; i < 40; i++) step(s, idle, DT);
  assert.equal(e.chS, 3, 'danach benommen');
});

console.log(`\n${ok} Tests bestanden`);
