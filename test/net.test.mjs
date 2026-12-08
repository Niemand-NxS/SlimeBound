// Netzwerk-Tests ohne Server: MemoryHub simuliert Verbindungen (mit steuerbarer Verzögerung), jede "Maschine" hat eigene Simulation.
import assert from 'node:assert/strict';
import { createState, step, CFG } from '../src/game/sim.js';
import { newChar } from '../src/game/char.js';
import { openWorld } from '../src/game/world.js';
import { InterpBuffer, lerpAngle } from '../src/net/interp.js';
import { MemoryHub } from '../src/net/transport.js';
import { Session, MAX_PLAYERS } from '../src/net/session.js';
import { Predictor } from '../src/net/reconcile.js';

const DT = 1 / 60;
const idle = { mx: 0, mz: 0, ax: 0, az: 0, atk: false, heavy: false, roll: false, a1: false, a2: false, a3: false, ult: false, potion: false, use: false, menu: false, restart: false };
let ok = 0;
const test = async (name, fn) => { await fn(); ok++; console.log('ok -', name); };
const mkEnemy = (id, x, z, hp = 100) => ({ id, kind: 'wurzling', lvl: 1, x, z, hp, maxHp: hp, dmg: 4, xp: 10, gold: 2, speed: 2.5, kx: 0, kz: 0, hitT: 0, shootT: 99, aggro: true, room: 0, burn: null, r: 0.55, boss: 0, phase: 1, cdA: 0, sumT: 0, busy: 0, expose: 0 });

class World {
  constructor() { this.hub = new MemoryHub(); this.now = 100; this.nodes = []; }
  async add(uid, { x = 20, z = 20, mode = 'dungeon', room = 'room' } = {}) {
    const s = createState(3, { char: newChar() }, mode, 1);
    s.world = openWorld(40, 40);
    s.enemies = []; s.totalEnemies = 0;
    s.player.x = x; s.player.z = z; s.player.invuln = 0;
    s.stats.critChance = 0;
    const ses = new Session({ transport: this.hub.transport(uid), uid, clock: () => this.now, name: uid });
    await ses.join(room, s);
    const n = { uid, s, ses, inp: { ...idle } };
    this.nodes.push(n);
    return n;
  }
  tick(n = 1) {
    for (let i = 0; i < n; i++) {
      this.now += DT;
      for (const nd of this.nodes) {
        step(nd.s, nd.inp, DT);
        nd.ses.recordInput(nd.inp.mx, nd.inp.mz, DT);
        nd.ses.handleEvents(nd.s);
        nd.inp.atk = false; nd.inp.heavy = false; nd.inp.use = false;
        nd.s.events.length = 0;
        nd.ses.update(nd.s, DT);
      }
      this.hub.pump(this.now);
    }
  }
}

await test('Interpolation: Lerp, Winkel über 180° Grenze, Extrapolation begrenzt, alte Pakete verworfen', () => {
  const b = new InterpBuffer({ delay: 0.1, maxExtrap: 0.25 });
  assert.equal(b.push({ seq: 1, t: 1.0, x: 0, z: 0, vx: 10, vz: 0, fa: 3.0 }), true);
  assert.equal(b.push({ seq: 2, t: 1.1, x: 1, z: 0, vx: 10, vz: 0, fa: -3.0 }), true);
  assert.equal(b.push({ seq: 2, t: 1.1, x: 9, z: 9 }), false, 'doppelt');
  assert.equal(b.push({ seq: 1, t: 1.0, x: 9, z: 9 }), false, 'veraltet');
  const mid = b.sample(1.15); // Wiedergabezeit 1.05
  assert.ok(Math.abs(mid.x - 0.5) < 1e-9 && !mid.extrap);
  assert.ok(Math.abs(Math.abs(mid.fa) - Math.PI) < 0.2, 'kürzester Weg über Pi');
  const ex = b.sample(1.1 + 0.1 + 0.1); // 0.1 s hinter dem letzten Paket
  assert.ok(ex.extrap && Math.abs(ex.x - 2) < 1e-9);
  const far = b.sample(10);
  assert.ok(Math.abs(far.x - (1 + 10 * 0.25)) < 1e-9, 'Extrapolation endet nach 250 ms');
  assert.ok(Math.abs(lerpAngle(0, Math.PI * 1.9, 0.5) + 0.05 * Math.PI) < 1e-6);
});

await test('Anwesenheit, Host-Wahl und Gruppengröße', async () => {
  const w = new World();
  const a = await w.add('bob'); const b = await w.add('alice');
  w.tick(30);
  assert.equal(a.ses.active().length, 1);
  assert.equal(a.s.netMode, 'client');
  assert.equal(b.s.netMode, 'host', 'kleinste uid ist Host');
  const c = await w.add('carl');
  w.tick(30);
  assert.equal(b.ses.groupMult(), 2);
  assert.equal(b.s.others.length, 2);
  assert.ok(b.s.remotes.length === 2 && b.s.remotes[0].name);
});

await test('Gegner-Snapshots: Client sieht die Gegner des Hosts (Position, Leben)', async () => {
  const w = new World();
  const host = await w.add('a'); const cl = await w.add('b', { x: 30, z: 30 });
  host.s.enemies.push(mkEnemy(501, 24, 20), mkEnemy(502, 10, 10)); host.s.enemies[1].aggro = false; host.s.totalEnemies = 2;
  w.tick(90);
  assert.equal(cl.s.enemies.length, 2);
  const mine = host.s.enemies[0]; const theirs = cl.s.enemies.find((e) => e.id === 501);
  assert.ok(Math.hypot(mine.x - theirs.x, mine.z - theirs.z) < 1.2, 'folgt dem Host');
  assert.ok(cl.s.enemies.every((e) => e.net));
  host.s.enemies[0].hp = 40;
  w.tick(20);
  assert.equal(cl.s.enemies.find((e) => e.id === 501).hp, 40);
});

await test('Treffer vom Client werden vom Host geprüft und wirken skaliert auf die Gruppengröße', async () => {
  const w = new World();
  const host = await w.add('a', { x: 5, z: 5 }); const cl = await w.add('b', { x: 22, z: 20 });
  const e = mkEnemy(600, 24, 20, 500); e.speed = 0;
  host.s.enemies.push(e); host.s.totalEnemies = 1;
  w.tick(60);
  const proxy = cl.s.enemies.find((x) => x.id === 600);
  proxy.x = 24; proxy.z = 20;
  cl.s.player.x = 22.5; cl.s.player.z = 20;
  w.tick(10);
  const before = e.hp;
  cl.inp.ax = 1; cl.inp.atk = true;
  w.tick(3);
  const expect = Math.round(Math.round(cl.s.stats.meleeDmg) / 1.5);
  assert.ok(before - e.hp >= 1, 'Host hat Schaden angewendet');
  assert.equal(before - e.hp, expect, 'Schaden / (1 + 0.5 × Mitspieler)');
  assert.equal(host.ses.log.acceptedHits >= 1, true);
  w.tick(20);
  assert.equal(cl.s.enemies.find((x) => x.id === 600).hp, e.hp, 'Client sieht das Ergebnis');
});

await test('Übertriebene oder zu häufige Treffer werden abgelehnt', async () => {
  const w = new World();
  const host = await w.add('a', { x: 5, z: 5 }); const cl = await w.add('b', { x: 22, z: 20 });
  const e = mkEnemy(700, 24, 20, 5000); e.speed = 0;
  host.s.enemies.push(e); host.s.totalEnemies = 1;
  w.tick(60);
  const hp0 = e.hp;
  cl.ses.tr.sendMsg({ t: 'hit', to: 'a', id: 700, dmg: 999999 });
  cl.ses.tr.sendMsg({ t: 'hit', to: 'a', id: 700, dmg: -5 });
  cl.ses.tr.sendMsg({ t: 'hit', to: 'a', id: 700, dmg: NaN });
  w.tick(3);
  assert.equal(e.hp, hp0);
  assert.ok(host.ses.log.rejectedHits >= 3);
  for (let i = 0; i < 200; i++) cl.ses.tr.sendMsg({ t: 'hit', to: 'a', id: 700, dmg: 5 });
  w.tick(3);
  assert.ok(host.ses.log.acceptedHits <= 62, 'Rate-Limit');
  cl.s.player.x = 40; // zu weit entfernt
  w.tick(30);
  const n = host.ses.log.rejectedHits;
  cl.ses.tr.sendMsg({ t: 'hit', to: 'a', id: 700, dmg: 5 });
  w.tick(3);
  assert.ok(host.ses.log.rejectedHits > n || host.ses.log.corrections > 0);
});

await test('Besiegter Gegner: alle Mitspieler bekommen Erfahrung und Gold', async () => {
  const w = new World();
  const host = await w.add('a', { x: 22, z: 20 }); const cl = await w.add('b', { x: 30, z: 30 });
  const e = mkEnemy(800, 24, 20, 3); e.speed = 0;
  host.s.enemies.push(e); host.s.totalEnemies = 1; cl.s.totalEnemies = 1;
  w.tick(60);
  host.inp.ax = 1; host.inp.atk = true;
  w.tick(5);
  assert.equal(host.s.enemies.length, 0);
  assert.ok(host.s.char.xp > 0);
  w.tick(10);
  assert.ok(cl.s.char.xp > 0, 'Client erhält Erfahrung');
  assert.equal(cl.s.enemies.length, 0);
  assert.equal(cl.s.cleared, true);
});

await test('Gegner verletzen entfernte Spieler über den Host', async () => {
  const w = new World();
  const host = await w.add('a', { x: 5, z: 5 }); const cl = await w.add('b', { x: 24, z: 20 });
  const e = mkEnemy(900, 24.4, 20, 100); e.speed = 0;
  host.s.enemies.push(e); host.s.totalEnemies = 1;
  w.tick(40);
  assert.ok(cl.s.player.hp < cl.s.player.maxHp, 'Client wurde getroffen');
  assert.equal(host.s.player.hp, host.s.player.maxHp, 'Host nicht');
});

await test('Host-Prüfung: unmögliche Sprünge werden zurückgesetzt (Reconciliation)', async () => {
  const w = new World();
  const host = await w.add('a'); const cl = await w.add('b', { x: 10, z: 10 });
  w.tick(60);
  cl.s.player.x = 35; cl.s.player.z = 35; // Teleport-Cheat
  w.tick(40);
  assert.ok(host.ses.log.corrections >= 1);
  assert.ok(Math.hypot(cl.s.player.x - 10, cl.s.player.z - 10) < 2, 'Client wurde zurückgesetzt');
  const seen = host.s.remotes.find((r) => r.id === 'b');
  assert.ok(Math.hypot(seen.x - 10, seen.z - 10) < 2, 'Host sah nie die falsche Position');
  cl.s.player.x = 0.4; cl.s.player.z = 0.4; // in der Wand
  w.tick(40);
  assert.ok(host.ses.log.corrections >= 2);
});

await test('Prediction: unbestätigte Eingaben werden auf der Host-Position wiederholt', () => {
  const world = openWorld(40, 40);
  const pr = new Predictor();
  for (let i = 0; i < 10; i++) pr.record(1, 0, DT);
  const local = { x: 20, z: 20, vx: 5, vz: 0 };
  const r = pr.reconcile(world, local, { x: 10, z: 20, vx: 0, vz: 0, ack: 4 }, 5.8);
  assert.equal(pr.pending.length, 6);
  assert.ok(r.snapped && local.x > 10 && local.x < 12, 'neu aufgesetzt mit 6 wiederholten Eingaben');
  const l2 = { x: 12, z: 20, vx: 0, vz: 0 };
  const p2 = new Predictor();
  const r2 = p2.reconcile(world, l2, { x: 12.8, z: 20, vx: 0, vz: 0, ack: 0 }, 5.8);
  assert.ok(!r2.snapped && l2.x > 12 && l2.x < 12.8, 'kleine Abweichung wird weich ausgeglichen');
});

await test('Host-Wechsel: der nächste Spieler übernimmt die Gegner und simuliert weiter', async () => {
  const w = new World();
  const host = await w.add('a', { x: 5, z: 5 }); const cl = await w.add('b', { x: 30, z: 30 });
  const e = mkEnemy(1000, 20, 20, 100);
  host.s.enemies.push(e); host.s.totalEnemies = 1;
  w.tick(90);
  assert.equal(cl.s.netMode, 'client');
  host.ses.leave();
  w.nodes = w.nodes.filter((n) => n !== host);
  w.tick(30);
  assert.equal(cl.s.netMode, null, 'allein: wieder Solo-Simulation');
  const mine = cl.s.enemies[0];
  assert.ok(mine && mine.id === 1000 && !mine.net);
  const x0 = mine.x; const z0 = mine.z;
  w.tick(60);
  assert.ok(Math.hypot(mine.x - x0, mine.z - z0) > 0.5, 'Gegner läuft weiter auf den Spieler zu');
});

await test('Datenverlust und Verzögerung: Zustand bleibt konsistent', async () => {
  const w = new World();
  w.hub.latency = 0.08; w.hub.drop = 0.2;
  const a = await w.add('a'); const b = await w.add('b', { x: 10, z: 10 });
  b.inp.mx = 1;
  w.tick(180);
  const seen = a.s.remotes.find((r) => r.id === 'b');
  assert.ok(seen, 'sichtbar');
  assert.ok(Math.hypot(seen.x - b.s.player.x, seen.z - b.s.player.z) < 3, 'bei 80 ms Verzögerung und 20 % Verlust nah dran');
});

await test('Maximal 5 Spieler pro Raum', async () => {
  const w = new World();
  for (const u of ['a', 'b', 'c', 'd', 'e']) await w.add(u);
  const e = await w.add('f');
  w.tick(30);
  assert.equal(e.ses.active().length, MAX_PLAYERS - 1);
  assert.equal(w.nodes[0].ses.active().length, 4);
  assert.equal(e.ses.full, true);
  assert.equal(w.nodes[0].ses.peers.has('f'), false, 'Sechster wird nicht aufgenommen');
});

await test('Lobby: 5 Spieler sehen sich gegenseitig, 6. wird abgewiesen und kann in eine zweite Lobby', async () => {
  const w = new World();
  for (let i = 0; i < 5; i++) await w.add('p' + i, { mode: 'village', room: 'village_1', x: 20 + i, z: 20 });
  const six = await w.add('p5', { mode: 'village', room: 'village_1' });
  w.tick(60);
  for (const nd of w.nodes.slice(0, 5)) assert.equal(nd.ses.active().length, 4);
  assert.equal(six.ses.full, true);
  six.ses.leave();
  const two = await w.add('p6', { mode: 'village', room: 'village_2' });
  w.tick(30);
  assert.equal(two.ses.full, false);
  assert.equal(two.ses.active().length, 0);
});

await test('Lobby-Gruppe: Dungeon-Start wird den Lobby-Mitgliedern gemeldet, Spielerliste zeigt Namen', async () => {
  const w = new World();
  const a = await w.add('a', { mode: 'village', room: 'village_1' });
  const b = await w.add('b', { mode: 'village', room: 'village_1', x: 22 });
  let got = null;
  b.ses.onGo = (g) => { got = g; };
  w.tick(30);
  a.ses.tr.sendMsg({ t: 'go', theme: 'glut', variant: 'bossjagd', name: 'Anna' });
  w.tick(5);
  assert.deepEqual(got, { name: 'Anna', theme: 'glut', variant: 'bossjagd' });
  assert.deepEqual(b.ses.roster().map((r) => r.name), ['a']);
});

console.log(`\n${ok} Netzwerk-Tests bestanden`);
