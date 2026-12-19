// Reine Spielsimulation ohne Rendering und ohne Netzwerk.
// step(state, input, dt) ist deterministisch gegeben State + Input -> Grundlage für
// Client Prediction / Reconciliation und einen späteren autoritativen Server.
import { mulberry32 } from './rng.js';
import { themeForHour, VILLAGE } from './theme.js';
import { T, generateVillage, generateDungeon, solidCell, isSolid, los, flowField, bestStep, flowAt } from './world.js';
import { ABIL, ENEMIES, AREA_ENEMIES, ANOMALIES, MODES, enemyScale, MAX_INV } from './data.js';
import { genItem } from './items.js';
import { themeById } from './town.js';
import { newChar, derive, addXp, rankOf, ultOf } from './char.js';

export const CFG = {
  speed: 5.8,
  accel: 14,
  playerR: 0.7, // Hitbox wächst NICHT mit der Schleimgröße
  enemyR: 0.55,
  invuln: 0.8,
  rollTime: 0.32, rollSpeed: 13, rollCd: 0.9,
  heavyCd: 2.2,
  spitSpeed: 7, spitCd: 2.4,
  aggroPath: 11, // Wegdistanz in Feldern, ab der Gegner aufwachen
  talkR: 2.3,
  portalR: 1.1, // Hineinlaufen löst den Portalsprung aus
  potionHeal: 0.4, potionCd: 1.5,
};

const rad = (e) => e.r || CFG.enemyR;
let uid = 1;
const nid = () => uid++;

function newPlayer(world, stats) {
  return {
    x: world.spawn.x, z: world.spawn.z, vx: 0, vz: 0, fx: 0, fz: 1,
    hp: stats.maxHp, maxHp: stats.maxHp, shield: 0,
    cd: { atk: 0, heavy: 0, roll: 0, a: [0, 0, 0], ult: 0, pot: 0 },
    rollT: 0, rx: 0, rz: 1, invuln: 0, dead: false, trail: null,
  };
}

export function refreshStats(s) {
  s.stats = derive(s.char);
  s.player.maxHp = s.stats.maxHp;
  s.player.hp = Math.min(s.player.hp, s.player.maxHp);
}

export const abilCd = (s, id) => ABIL[id].cd * s.stats.cdMult;

// mode: 'village' (sicher, nur NPCs) oder 'dungeon' (Räume, Gänge, Gegner)
// Anomalie und Weltereignis hängen nur von Stunde und Salt ab (alle Spieler eines Raums sehen dasselbe)
const hash2 = (a, b, m) => ((Math.imul(a | 0, m) ^ Math.imul((b | 0) + 17, 2246822519)) >>> 0);
export function anomalyFor(hour, salt) {
  const h = hash2(hour, salt, 2654435761);
  if (h % 100 >= 40) return null;
  const keys = Object.keys(ANOMALIES);
  return keys[(h >>> 8) % keys.length];
}
export function worldEventFor(hour, salt) {
  const h = hash2(hour, salt, 1597334677);
  const r = h % 100;
  const id = r < 25 ? 'flut' : r < 45 ? 'elite' : null;
  return id ? { id, at: 40 + ((h >>> 8) % 50), done: false } : null;
}

export function createState(hour, carry = {}, mode = 'village', salt = 0, themeId = null, variant = 'normal', floor = 1) {
  const rng = mulberry32((((hour * 2654435761) ^ 0x9e3779b9) ^ Math.imul(salt, 40503)) >>> 0);
  const world = mode === 'village' ? generateVillage(mulberry32(12345)) : generateDungeon(rng);
  const char = carry.char || newChar();
  // Stundengebiet gibt +25 %, Mahlzeit aus der Taverne +15 % auf Erfahrung und Gold (gilt für diesen Durchlauf)
  const theme = mode === 'village' ? VILLAGE : (themeById(themeId) || themeForHour(hour));
  if (!MODES[variant]) variant = 'normal';
  if (mode !== 'dungeon') { variant = 'normal'; floor = 1; }
  floor = Math.max(1, Math.min(999, floor | 0));
  const areaE = AREA_ENEMIES[theme.id] || AREA_ENEMIES.wald;
  const anomalyId = mode === 'dungeon' ? anomalyFor(hour, salt) : null;
  const anomaly = anomalyId ? { id: anomalyId, ...ANOMALIES[anomalyId] } : null;
  const hourly = !themeId || themeId === themeForHour(hour).id;
  let bonus = mode === 'dungeon' && hourly ? 1.25 : 1;
  if (anomaly && anomaly.reward) bonus *= anomaly.reward;
  if (variant === 'bossjagd') bonus *= MODES.bossjagd.reward;
  if (variant === 'endlos') bonus *= 1 + 0.15 * (floor - 1);
  if (mode === 'dungeon' && char.meal) { bonus *= 1.15; char.meal = false; }
  const stats = derive(char);
  const player = newPlayer(world, stats);
  if (mode === 'dungeon') player.shield = player.maxHp * (stats.ward || 0) / 100;
  if (mode === 'dungeon' && carry.hp) player.hp = Math.max(1, Math.min(carry.hp, player.maxHp));
  const elvl = Math.max(1, char.level);
  const floorLvl = variant === 'endlos' ? 2 * (floor - 1) : 0;
  const mk = (kind, sp, extra = 0) => {
    const def = ENEMIES[kind];
    const lvl = elvl + (sp.room > 3 ? 1 : 0) + extra + floorLvl;
    const k = enemyScale(lvl);
    const hp = Math.round(def.hp * k.hp * (anomaly?.hp || 1));
    return { id: nid(), kind, lvl, x: sp.x, z: sp.z, hp, maxHp: hp, dmg: def.dmg * k.dmg * (anomaly?.dmg || 1), xp: Math.round(def.xp * k.xp), gold: def.gold, speed: def.spd * (anomaly?.spd || 1), kx: 0, kz: 0, hitT: 0, shootT: 1 + rng() * 1.5, aggro: false, room: sp.room, burn: null, r: def.r, boss: def.boss || 0, phase: 1, cdA: 2.5, sumT: 8, busy: 0, expose: 0 };
  };
  // Spawn-Rollen (melee/ranged) werden je Gebiet auf eigene Gegnertypen abgebildet. Boss-Jagd: nur Mini-Boss und Endboss.
  const enemies = variant === 'bossjagd' ? [] : world.enemySpawns.map((sp) => mk(areaE[sp.kind === 'spuckpflanze' ? 'ranged' : sp.kind === 'brute' ? 'brute' : 'melee'], sp));
  if (world.miniSpawn) enemies.push(mk(areaE.mini, world.miniSpawn, variant === 'bossjagd' ? 1 : 0));
  if (world.bossSpawn) enemies.push(mk(areaE.boss, world.bossSpawn, 1));
  return {
    mode, hour, salt, rng, world, char, stats,
    theme, variant, floor, areaE, anomaly, anomHp: anomaly?.hp || 1, anomDmg: anomaly?.dmg || 1, anomSpd: anomaly?.spd || 1,
    wevent: mode === 'dungeon' ? worldEventFor(hour, salt) : null,
    bonus,
    time: 0, kills: carry.kills || 0, elvl,
    player, enemies, shots: [], eshots: [], loot: [], drops: [], zones: [], tele: [], events: [],
    chests: (world.chests || []).map((c) => ({ ...c, open: false, locked: c.kind === 'locked' })),
    braziers: (world.braziers || []).map((b) => ({ ...b, lit: false })),
    traps: (world.traps || []).map((t) => ({ ...t, hit: false })),
    puzzle: { total: (world.braziers || []).length, t: 0, active: false, solved: false },
    flow: null, flowCell: -1, near: null, travel: null,
    totalEnemies: enemies.length, cleared: false,
    talkIdx: {},
    netMode: null, // null = Solo, 'host' = Gegner werden hier simuliert, 'client' = Gegner kommen vom Host
    others: [], // andere Spieler (nur für den Host relevant): { id, x, z, alive }
    groupMult: 1,
    portalLock: true, // Start meist neben dem Portal: erst verlassen, dann wirkt es
  };
}

function resolve(s, o, r) {
  const w = s.world;
  for (let iter = 0; iter < 2; iter++) {
    const cx = Math.floor(o.x);
    const cz = Math.floor(o.z);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (!solidCell(w, ix, iz)) continue;
        const nx = Math.max(ix, Math.min(o.x, ix + 1));
        const nz = Math.max(iz, Math.min(o.z, iz + 1));
        const ddx = o.x - nx;
        const ddz = o.z - nz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          o.x = nx + (ddx / d) * r;
          o.z = nz + (ddz / d) * r;
        } else {
          const l = o.x - ix, rr = ix + 1 - o.x, t = o.z - iz, b = iz + 1 - o.z;
          const m = Math.min(l, rr, t, b);
          if (m === l) o.x = ix - r; else if (m === rr) o.x = ix + 1 + r; else if (m === t) o.z = iz - r; else o.z = iz + 1 + r;
        }
      }
    }
  }
}

function wake(s, e) {
  if (e.aggro) return;
  e.aggro = true;
  for (const o of s.enemies) if (!o.aggro && Math.hypot(o.x - e.x, o.z - e.z) < 7) o.aggro = true;
}

function respawn(s) {
  s.player = newPlayer(s.world, s.stats);
  s.shots = [];
  s.eshots = [];
  s.travel = 'village'; // Wer fällt, erwacht im Dorf
  s.events.push({ type: 'respawn' });
}

function healPlayer(s, n) {
  const p = s.player;
  const before = p.hp;
  p.hp = Math.min(p.maxHp, p.hp + n);
  if (p.hp > before) s.events.push({ type: 'dmg', x: p.x, z: p.z, v: Math.round(p.hp - before), heal: true });
}

export function hurtPlayer(s, amount, fromX, fromZ) {
  const p = s.player;
  if (p.invuln > 0 || p.dead) return;
  let d = amount * 50 / (50 + s.stats.armor);
  if (p.shield > 0) { const ab = Math.min(p.shield, d); p.shield -= ab; d -= ab; }
  d = Math.max(0, Math.round(d));
  p.hp -= d;
  p.invuln = CFG.invuln;
  const dx = p.x - fromX;
  const dz = p.z - fromZ;
  const l = Math.hypot(dx, dz) || 0.0001;
  p.vx = (dx / l) * 8;
  p.vz = (dz / l) * 8;
  s.events.push({ type: 'hurt' });
  if (d > 0) s.events.push({ type: 'dmg', x: p.x, z: p.z, v: d, hurt: true });
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
    s.events.push({ type: 'death' });
  }
}

function applyStatus(s, e, status) {
  if (status && status.burn && s.netMode === 'client' && e.net) { s.events.push({ type: 'netburn', id: e.id, t: status.burn, dmg: Math.max(1, s.stats.magDmg * 0.3) }); return; }
  if (status && status.burn) e.burn = { t: status.burn, tk: 0, dmg: Math.max(1, s.stats.magDmg * 0.3) };
  if (status && status.slow && !(s.netMode === 'client' && e.net)) e.slow = Math.max(e.slow || 0, status.slow); // Client: Verlangsamung nur lokal sichtbar nicht möglich, Host simuliert
}

// Schaden an einem Gegner: Krit, Lebensraub, Legendäres
function damage(s, e, dmg, kx, kz, opt = {}) {
  let crit = false;
  const netProxy = s.netMode === 'client' && e.net;
  if (opt.canCrit && s.rng() * 100 < s.stats.critChance) { crit = true; dmg *= 1.8; }
  if (netProxy) {
    // Client: Schaden wird dem Host gemeldet (er prüft und wendet an); lokal nur Rückmeldung
    dmg = Math.max(1, Math.round(dmg));
    s.events.push({ type: 'nethit', id: e.id, dmg, crit });
    e.hitT = 0.12;
    s.events.push({ type: 'dmg', x: e.x, z: e.z, v: dmg, crit });
    if (s.stats.ls > 0 && !opt.noLeech) healPlayer(s, dmg * s.stats.ls / 100);
    return;
  }
  if (opt.canCrit) {
    const st = s.stats;
    if (st.burnHit > 0 && s.rng() * 100 < st.burnHit) applyStatus(s, e, { burn: 2 });
    if (st.leg.has('giftzahn')) applyStatus(s, e, { burn: 3 });
    if (st.leg.has('frostbiss')) applyStatus(s, e, { slow: 1.5 });
  }
  if (e.expose > 0) dmg *= 2;
  dmg = Math.max(1, Math.round(dmg));
  e.hp -= dmg;
  e.hitT = 0.12;
  const kk = e.boss ? 0.08 : 1;
  e.kx += kx * kk;
  e.kz += kz * kk;
  wake(s, e);
  s.events.push({ type: 'dmg', x: e.x, z: e.z, v: dmg, crit: crit || e.expose > 0 });
  if (s.stats.ls > 0 && !opt.noLeech) healPlayer(s, dmg * s.stats.ls / 100);
  if (crit && s.stats.leg.has('sturmamulett') && !opt.chain) {
    let best = null; let bd = 5;
    for (const o of s.enemies) {
      if (o === e || o.hp <= 0) continue;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (best) { s.events.push({ type: 'bolt', x: e.x, z: e.z, x2: best.x, z2: best.z }); damage(s, best, dmg * 0.6, 0, 0, { chain: true, noLeech: true }); }
  }
}

function aoe(s, x, z, r, dmg, kn, status, canCrit = true) {
  for (const e of s.enemies) {
    const dx = e.x - x;
    const dz = e.z - z;
    const d = Math.hypot(dx, dz) || 0.0001;
    if (d < r + rad(e)) {
      damage(s, e, dmg, (dx / d) * kn, (dz / d) * kn, { canCrit });
      applyStatus(s, e, status);
    }
  }
}

// Rissige Wand: starke Flächenangriffe in der Nähe sprengen den Geheimraum auf
function tryBreak(s, x, z, r) {
  const sec = s.world.secret;
  if (!sec || sec.broken) return;
  if (Math.hypot(sec.gx + 1 - x, sec.gz + 0.5 - z) < r + 1.7) {
    sec.broken = true;
    for (let i = 0; i < (sec.gw || 1); i++) s.world.tiles[sec.gz * s.world.W + sec.gx + i] = T.FLOOR;
    s.world.props = s.world.props.filter((p) => p.kind !== 'crack');
    for (let i = 0; i < (sec.gw || 1); i++) s.world.props.push({ kind: 'rubble', x: sec.gx + i, z: sec.gz });
    s.flowCell = -1;
    s.events.push({ type: 'secret', x: sec.gx + 1, z: sec.gz + 0.5 });
  }
}

const CHEST = {
  normal: { n: 1, gold: 6, opt: {} },
  locked: { n: 2, gold: 14, opt: { minR: 2 } },
  secret: { n: 2, gold: 20, opt: { minR: 2 } },
  mini: { n: 2, gold: 20, opt: { minR: 2 } },
  boss: { n: 3, gold: 60, opt: { minR: 3 } },
};
function openChest(s, c) {
  c.open = true;
  const def = CHEST[c.kind] || CHEST.normal;
  const lvl = s.elvl + (c.kind === 'boss' ? 2 : 0);
  for (let i = 0; i < def.n; i++) {
    const opt = { ...def.opt };
    if (c.kind === 'boss' && i === 0 && s.rng() < 0.4) opt.minR = 4;
    s.drops.push({ id: nid(), x: c.x + (s.rng() - 0.5) * 1.6, z: c.z + (s.rng() - 0.5) * 1.6, item: genItem(s.rng, lvl, opt), age: 0 });
  }
  const gems = 5;
  const val = Math.max(1, Math.round(def.gold * (1 + 0.3 * lvl) / gems));
  for (let i = 0; i < gems; i++) s.loot.push({ id: nid(), x: c.x + (s.rng() - 0.5) * 1.2, z: c.z + (s.rng() - 0.5) * 1.2, value: val, age: 0 });
  if (c.kind === 'normal' && s.rng() < 0.3) s.char.potions = Math.min(99, s.char.potions + 1);
  s.events.push({ type: 'chest', kind: c.kind, x: c.x, z: c.z });
}

function lightBrazier(s, b) {
  b.lit = true;
  const pz = s.puzzle;
  if (!pz.active) { pz.active = true; pz.t = 22; }
  s.events.push({ type: 'brazier', x: b.x, z: b.z });
  if (s.braziers.every((x) => x.lit)) {
    pz.solved = true;
    pz.active = false;
    for (const c of s.chests) if (c.kind === 'locked') c.locked = false;
    s.events.push({ type: 'puzzle' });
  }
}

export const trapState = (s, tr) => { const t = (s.time + tr.ph) % 3; return t < 1.8 ? 0 : t < 2.3 ? 1 : 2; };

function addTele(s, o) { s.tele.push({ id: nid(), ...o, t0: o.t }); }

// Boss-Verhalten: Telegraph-Angriffe, Phasen, Schwachpunkt nach großem Aufschlag
function bossAct(s, e, dt, d) {
  const p = s.player;
  const hpf = e.hp / e.maxHp;
  const phase = e.boss === 2 ? (hpf > 0.66 ? 1 : hpf > 0.33 ? 2 : 3) : 1;
  if (phase !== e.phase) {
    e.phase = phase;
    e.speed *= 1.2;
    s.events.push({ type: 'phase', phase, name: ENEMIES[e.kind].name });
    summon(s, e, 2);
  }
  e.expose = Math.max(0, e.expose - dt);
  e.busy = Math.max(0, e.busy - dt);
  if (e.busy > 0) return true; // steht still beim Angriff
  e.cdA -= dt;
  e.sumT -= dt;
  if (e.boss === 2 && phase >= 2 && e.sumT <= 0 && s.enemies.filter((x) => !x.boss).length < 6) {
    e.sumT = 14;
    summon(s, e, 2);
    e.busy = 1;
    return true;
  }
  if (e.cdA <= 0) {
    e.cdA = phase === 1 ? 2.6 : phase === 2 ? 2.0 : 1.5;
    const roll = s.rng();
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const l = Math.hypot(dx, dz) || 1;
    const pat = ENEMIES[e.kind].pat || [0.45, 0.8];
    if (roll < pat[0] || (roll >= pat[1] && phase < 3)) {
      // Aufschlag: Kreis am Zielort, danach liegt der Schwachpunkt frei
      addTele(s, { kind: 'circle', x: p.x, z: p.z, r: 2.8, t: 1.1, dmg: e.dmg * 1.6, owner: e, expose: true });
      if (phase >= 2) for (const sg of [-1, 1]) addTele(s, { kind: 'circle', x: p.x - (dz / l) * 3.6 * sg, z: p.z + (dx / l) * 3.6 * sg, r: 2.2, t: 1.3, dmg: e.dmg * 1.2 });
      e.busy = 1.6;
    } else if (roll < pat[1]) {
      addTele(s, { kind: 'line', x: e.x, z: e.z, dx: dx / l, dz: dz / l, len: 14, w: 1.8, t: 1.0, dmg: e.dmg * 1.1 });
      e.busy = 1.4;
    } else {
      const nr = ENEMIES[e.kind].ring || 14;
      const rs = ENEMIES[e.kind].rspd || 6;
      for (let i = 0; i < nr; i++) {
        const a = (i / nr) * Math.PI * 2 + e.cdA;
        s.eshots.push({ id: nid(), x: e.x, z: e.z, vx: Math.cos(a) * rs, vz: Math.sin(a) * rs, life: 2.6, dmg: e.dmg * 0.7 });
      }
      s.events.push({ type: 'spit', x: e.x, z: e.z });
      e.busy = 0.8;
    }
  }
  return d < 3.2; // nah genug: nicht weiter annähern
}

// Gegner zur Laufzeit erzeugen (Beschwörung, Weltereignisse)
function spawnEnemy(s, kind, x, z, lvl, room, o = {}) {
  const def = ENEMIES[kind];
  const k = enemyScale(lvl);
  const hpM = (o.hpM || 1) * s.anomHp;
  const hp = Math.round(def.hp * k.hp * hpM);
  const en = { id: nid(), kind, lvl, x, z, hp, maxHp: hp, dmg: def.dmg * k.dmg * (o.dmgM || 1) * s.anomDmg, xp: Math.round(def.xp * k.xp * (o.xpM || 1)), gold: o.gold ?? def.gold, speed: def.spd * s.anomSpd, kx: 0, kz: 0, hitT: 0, shootT: 99, aggro: true, room, burn: null, r: def.r * (o.rM || 1), boss: 0, phase: 1, cdA: 0, sumT: 0, busy: 0, expose: 0, add: true };
  if (o.elite) en.elite = true;
  s.enemies.push(en);
  return en;
}

function summon(s, e, n) {
  for (let i = 0; i < n; i++) {
    const a = s.rng() * Math.PI * 2;
    const x = e.x + Math.cos(a) * 2.6;
    const z = e.z + Math.sin(a) * 2.6;
    if (isSolid(s.world, x, z)) continue;
    spawnEnemy(s, s.areaE.melee, x, z, e.lvl, e.room, { xpM: 0.5, gold: 0 });
  }
  s.events.push({ type: 'summon', x: e.x, z: e.z });
}

function useAbility(s, id, ax, az) {
  const p = s.player;
  const ab = ABIL[id];
  const mul = 1 + 0.25 * (rankOf(s.char, id) - 1);
  const dmg = s.stats.magDmg * (ab.dmg || 0) * mul;
  p.fx = ax; p.fz = az;
  if (ab.kind === 'proj') {
    s.shots.push({ id: nid(), x: p.x + ax * 0.9, z: p.z + az * 0.9, vx: ax * ab.speed, vz: az * ab.speed, life: ab.life, dmg, splash: ab.splash || 0, status: ab.status, color: ab.color, ab: id, sl: s.char.slime });
    s.events.push({ type: 'fire', x: p.x, z: p.z, color: ab.color });
  } else if (ab.kind === 'burst') {
    aoe(s, p.x, p.z, ab.r, dmg, ab.kn, ab.status);
    tryBreak(s, p.x, p.z, ab.r);
    s.events.push({ type: 'slam', x: p.x, z: p.z, r: ab.r, color: ab.color });
    if (ab.healPct) healPlayer(s, p.maxHp * ab.healPct * mul);
    if (ab.shield) p.shield = Math.max(p.shield, p.maxHp * ab.shield);
    if (ab.haste) p.haste = ab.haste;
  } else if (ab.kind === 'dash') {
    // Sprung nach vorn in kleinen Schritten, stoppt vor Wänden
    let nx = p.x, nz = p.z;
    for (let i = 1; i <= 10; i++) {
      const tx = p.x + ax * ab.dist * (i / 10);
      const tz = p.z + az * ab.dist * (i / 10);
      if (isSolid(s.world, tx, tz)) break;
      nx = tx; nz = tz;
    }
    s.events.push({ type: 'fire', x: p.x, z: p.z, color: ab.color });
    p.x = nx; p.z = nz;
    p.invuln = Math.max(p.invuln, 0.4);
    aoe(s, p.x, p.z, ab.r, dmg, ab.kn, ab.status);
    s.events.push({ type: 'slam', x: p.x, z: p.z, r: ab.r, color: ab.color });
  } else if (ab.kind === 'trail') {
    p.trail = { t: ab.dur, acc: 0, id, dmg };
    s.events.push({ type: 'fire', x: p.x, z: p.z, color: ab.color });
  } else if (ab.kind === 'heal') {
    healPlayer(s, p.maxHp * ab.pct * mul);
    if (ab.shield) p.shield = Math.max(p.shield, p.maxHp * ab.shield);
    s.events.push({ type: 'heal', x: p.x, z: p.z, color: ab.color });
  }
}

function explode(s, sh) {
  if (sh.splash > 0) {
    aoe(s, sh.x, sh.z, sh.splash, sh.dmg, 6, sh.status);
    tryBreak(s, sh.x, sh.z, sh.splash);
    s.events.push({ type: 'explode', x: sh.x, z: sh.z, r: sh.splash, color: sh.color });
  }
}

function giveItem(s, it) {
  if (s.char.inv.length >= MAX_INV) return false;
  s.char.inv.push(it);
  s.events.push({ type: 'item', item: it });
  return true;
}

export function killReward(s, e, remote = false) {
  const c = s.char;
  s.kills++;
  c.stats.kills++;
  const xpGain = Math.round(e.xp * s.bonus);
  const lv = addXp(c, xpGain);
  const goldN = e.gold + (s.rng() < 0.4 ? 1 : 0);
  for (let i = 0; i < goldN; i++) {
    s.loot.push({ id: nid(), x: e.x + (s.rng() - 0.5) * 0.8, z: e.z + (s.rng() - 0.5) * 0.8, value: Math.max(1, Math.round((1 + Math.floor(e.lvl / 3)) * s.bonus * (1 + (s.stats.goldM || 0) / 100))), age: 0 });
  }
  const dropP = (0.2 + (e.room > 3 ? 0.08 : 0) + (s.stats.lootM || 0) / 100) * (s.anomaly?.drop || 1);
  if (e.elite) s.drops.push({ id: nid(), x: e.x, z: e.z, item: genItem(s.rng, e.lvl + 2, { minR: 2 }), age: 0 });
  else if (s.rng() < dropP) {
    s.drops.push({ id: nid(), x: e.x, z: e.z, item: genItem(s.rng, e.lvl), age: 0 });
  }
  if (e.boss) {
    if (e.boss === 2) c.stats.bosses++;
    s.chests.push({ id: 'cb' + e.id, x: e.x, z: e.z, kind: e.boss === 2 ? 'boss' : 'mini', open: false, locked: false });
    s.events.push({ type: 'bossdead', boss: e.boss, name: ENEMIES[e.kind].name, x: e.x, z: e.z });
  }
  s.events.push({ type: 'kill', x: e.x, z: e.z, meta: remote ? null : { id: e.id, kind: e.kind, x: e.x, z: e.z, xp: e.xp, gold: e.gold, lvl: e.lvl, room: e.room, boss: e.boss } });
  s.events.push({ type: 'xp', x: e.x, z: e.z, v: xpGain });
  if (s.stats.leg.has('echo')) {
    const cd = s.player.cd;
    cd.heavy = Math.max(0, cd.heavy - 1); cd.ult = Math.max(0, cd.ult - 1);
    for (let i = 0; i < 3; i++) cd.a[i] = Math.max(0, cd.a[i] - 1);
  }
  if (lv > 0) {
    refreshStats(s);
    s.player.hp = s.player.maxHp;
    s.events.push({ type: 'levelup', level: c.level });
  }
}

// Reine Bewegung (Beschleunigung + Wandkollision) für Vorhersage/Wiederholung durch das Netzwerk
export function moveOnly(world, p, mx, mz, dt, speed) {
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const moving = ml > 0.08;
  const k = Math.min(1, dt * CFG.accel);
  p.vx += ((moving ? mx : 0) * speed - p.vx) * k;
  p.vz += ((moving ? mz : 0) * speed - p.vz) * k;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  resolve({ world }, p, CFG.playerR);
}

// Ziel eines Gegners: nächster lebender Spieler (lokal oder entfernt)
function pickTarget(s, e) {
  const p = s.player;
  let best = { x: p.x, z: p.z, id: null, d: Math.hypot(p.x - e.x, p.z - e.z) };
  for (const o of s.others) {
    if (o.alive === false) continue;
    const d = Math.hypot(o.x - e.x, o.z - e.z);
    if (d < best.d) best = { x: o.x, z: o.z, id: o.id, d };
  }
  return best;
}
function teleHits(t, x, z) {
  if (t.kind === 'circle') return Math.hypot(x - t.x, z - t.z) < t.r + 0.3;
  const px = x - t.x, pz = z - t.z;
  const proj = Math.max(0, Math.min(t.len, px * t.dx + pz * t.dz));
  return Math.hypot(px - t.dx * proj, pz - t.dz * proj) < t.w / 2 + 0.3;
}

// Vom Host aufgerufen, wenn ein Mitspieler Schaden meldet (nach Prüfung in session.js). Gruppengröße skaliert die Gegner.
export function netDamage(s, id, dmg, groupMult = 1) {
  const e = s.enemies.find((x) => x.id === id);
  if (!e || e.hp <= 0) return false;
  damage(s, e, dmg / groupMult, 0, 0, { noLeech: true, chain: true });
  return true;
}
export function netBurn(s, id, t, dmg) {
  const e = s.enemies.find((x) => x.id === id);
  if (!e || e.hp <= 0) return false;
  e.burn = { t: Math.min(6, t), tk: 0, dmg: Math.min(200, Math.max(1, dmg)) };
  return true;
}

export function step(s, inp, dt) {
  const p = s.player;
  const w = s.world;
  const st = s.stats;
  s.time += dt;
  if (p.dead) {
    p.deadT = (p.deadT || 0) + dt;
    if (inp.restart && p.deadT > 0.8) respawn(s); // kurze Sperre gegen versehentliches Überspringen
    return;
  }

  const cd = p.cd;
  cd.atk = Math.max(0, cd.atk - dt);
  cd.heavy = Math.max(0, cd.heavy - dt);
  cd.roll = Math.max(0, cd.roll - dt);
  cd.ult = Math.max(0, cd.ult - dt);
  cd.pot = Math.max(0, cd.pot - dt);
  for (let i = 0; i < 3; i++) cd.a[i] = Math.max(0, cd.a[i] - dt);
  p.invuln = Math.max(0, p.invuln - dt);
  if (s.mode === 'village') p.hp = p.maxHp;
  else if (st.regen > 0) p.hp = Math.min(p.maxHp, p.hp + st.regen * dt);

  let mx = inp.mx;
  let mz = inp.mz;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const moving = ml > 0.08;

  let ax = inp.ax;
  let az = inp.az;
  const al = Math.hypot(ax, az);
  if (al > 0.05) { ax /= al; az /= al; } else { ax = p.fx; az = p.fz; }

  // Ausweichrolle: kurzer Dash mit Unverwundbarkeit
  if (inp.roll && cd.roll <= 0 && p.rollT <= 0) {
    p.rollT = CFG.rollTime;
    cd.roll = CFG.rollCd * st.rollCdMult;
    p.invuln = Math.max(p.invuln, CFG.rollTime + 0.08);
    const l = Math.hypot(mx, mz);
    p.rx = moving ? mx / l : p.fx;
    p.rz = moving ? mz / l : p.fz;
    p.fx = p.rx;
    p.fz = p.rz;
    if (st.leg.has('schutzgeist')) p.shield = Math.max(p.shield, p.maxHp * 0.15);
    s.events.push({ type: 'roll' });
  }

  if (p.haste > 0) p.haste = Math.max(0, p.haste - dt);
  const spd = CFG.speed * st.speedMult * (p.haste > 0 ? 1.3 : 1);
  if (p.rollT > 0) {
    p.rollT = Math.max(0, p.rollT - dt);
    p.vx = p.rx * CFG.rollSpeed;
    p.vz = p.rz * CFG.rollSpeed;
  } else {
    const k = Math.min(1, dt * CFG.accel);
    p.vx += ((moving ? mx : 0) * spd - p.vx) * k;
    p.vz += ((moving ? mz : 0) * spd - p.vz) * k;
    if (moving) {
      const l = Math.hypot(mx, mz);
      p.fx = mx / l;
      p.fz = mz / l;
    }
  }
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  resolve(s, p, CFG.playerR);

  // Interaktion: Portale und NPCs
  s.near = null;
  let nd = CFG.talkR;
  for (const pt of w.portals) {
    const d = Math.hypot(pt.x - p.x, pt.z - p.z);
    if (d < nd) {
      nd = d;
      s.near = { type: 'portal', to: pt.to, label: pt.label };
      if (s.variant === 'endlos' && s.cleared && pt.to === 'village') s.near = { type: 'portal', to: 'next', label: `Nächste Etage (${s.floor + 1})` };
    }
  }
  for (const n of w.npcs) {
    const d = Math.hypot(n.x - p.x, n.z - p.z);
    if (d < nd) { nd = d; s.near = { type: 'npc', npc: n }; }
  }
  for (const c of s.chests) {
    if (c.open) continue;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d < nd) { nd = d; s.near = { type: 'chest', chest: c, label: c.locked ? 'Verschlossen – entzünde alle Feuerschalen' : 'Truhe öffnen' }; }
  }
  for (const b of s.braziers) {
    if (b.lit) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d < nd) { nd = d; s.near = { type: 'brazier', brazier: b, label: 'Feuerschale entzünden' }; }
  }
  // Portal: Hineinlaufen reicht. Nach dem Eintreffen gesperrt, bis man das Portal verlassen hat (kein Teleport-Schleifen)
  const pin = w.portals.find((pt) => Math.hypot(pt.x - p.x, pt.z - p.z) < CFG.portalR);
  if (!pin) s.portalLock = false;
  else if (!s.portalLock && s.time > 0.4 && !p.dead && !s.travel) {
    const to = s.variant === 'endlos' && s.cleared && pin.to === 'village' ? 'next' : pin.to;
    s.travel = to; s.portalLock = true; s.events.push({ type: 'travel', to });
  }
  if (inp.use && s.near && p.rollT <= 0 && s.time > 0.5) {
    if (s.near.type === 'chest') {
      if (s.near.chest.locked) s.events.push({ type: 'locked' });
      else openChest(s, s.near.chest);
    } else if (s.near.type === 'brazier') lightBrazier(s, s.near.brazier);
    else if (s.near.type === 'portal') {
      s.travel = s.near.to;
      s.events.push({ type: 'travel', to: s.near.to });
    } else {
      const n = s.near.npc;
      const i = (s.talkIdx[n.id] || 0) % n.lines.length;
      s.talkIdx[n.id] = i + 1;
      s.events.push({ type: 'talk', id: n.id, name: n.name, role: n.role, text: n.lines[i] });
    }
  }

  if (p.rollT <= 0) {
    const wp = st.weapon;
    // Normaler Angriff (Waffe bestimmt Art, Reichweite, Tempo)
    if (inp.atk && cd.atk <= 0) {
      cd.atk = wp.cd * Math.max(0.5, st.cdMult + 0.1);
      p.fx = ax; p.fz = az;
      const base = st.meleeDmg * wp.dmg;
      if (wp.kind === 'melee') {
        for (const e of s.enemies) {
          const dx = e.x - p.x;
          const dz = e.z - p.z;
          const d = Math.hypot(dx, dz) || 0.0001;
          if (d < wp.range + rad(e) && (dx / d) * ax + (dz / d) * az >= wp.cos && los(w, p.x, p.z, e.x, e.z)) {
            damage(s, e, base, (dx / d) * wp.knock, (dz / d) * wp.knock, { canCrit: true });
            s.events.push({ type: 'hit', x: e.x, z: e.z });
          }
        }
        s.events.push({ type: 'swing', x: p.x, z: p.z, dx: ax, dz: az });
      } else {
        const sp = wp.speed;
        s.shots.push({ id: nid(), x: p.x + ax * 0.9, z: p.z + az * 0.9, vx: ax * sp, vz: az * sp, life: wp.life, dmg: base, splash: 0, weapon: true, color: 0xf0e0a0, sl: s.char.slime });
        s.events.push({ type: 'fire', x: p.x, z: p.z, color: 0xf0e0a0 });
      }
    }
    // Starker Angriff: Aufschlag mit Fläche und Rückstoß
    if (inp.heavy && cd.heavy <= 0) {
      cd.heavy = CFG.heavyCd * st.cdMult;
      const hv = wp.heavy;
      aoe(s, p.x, p.z, hv.r, st.meleeDmg * hv.m, hv.kn);
      tryBreak(s, p.x, p.z, hv.r);
      if (st.leg.has('flammenherz')) aoe(s, p.x, p.z, hv.r + 1.5, st.magDmg * 1.2, 4, { burn: 3 });
      if (st.leg.has('donnerfaust')) {
        const near = s.enemies.filter((e) => Math.hypot(e.x - p.x, e.z - p.z) < 9).slice(0, 4);
        for (const e of near) { s.events.push({ type: 'bolt', x: e.x, z: e.z - 3, x2: e.x, z2: e.z }); damage(s, e, st.meleeDmg * 1.4, 0, 0, { canCrit: true }); }
      }
      s.events.push({ type: 'slam', x: p.x, z: p.z, r: hv.r });
    }
    // Ausgerüstete Fähigkeiten
    const keys = ['a1', 'a2', 'a3'];
    for (let i = 0; i < 3; i++) {
      const id = s.char.abil.equipped[i];
      if (inp[keys[i]] && id && cd.a[i] <= 0) {
        cd.a[i] = abilCd(s, id);
        useAbility(s, id, ax, az);
      }
    }
    const ult = ultOf(s.char);
    if (inp.ult && ult && cd.ult <= 0) {
      cd.ult = abilCd(s, ult);
      useAbility(s, ult, ax, az);
    }
    if (inp.potion && cd.pot <= 0 && s.char.potions > 0 && p.hp < p.maxHp) {
      s.char.potions--;
      cd.pot = CFG.potionCd;
      healPlayer(s, p.maxHp * CFG.potionHeal);
      s.events.push({ type: 'heal', x: p.x, z: p.z, color: 0xe03a5a });
    }
  }

  // Feuerspur
  if (p.trail) {
    p.trail.t -= dt;
    p.trail.acc -= dt;
    if (p.trail.acc <= 0) {
      p.trail.acc = 0.2;
      const ab = ABIL[p.trail.id];
      s.zones.push({ id: nid(), x: p.x, z: p.z, r: ab.r, t: 1.8, tk: 0.1, tick: ab.tick, dmg: p.trail.dmg, status: ab.status, color: ab.color });
    }
    if (p.trail.t <= 0) p.trail = null;
  }
  const zk = [];
  for (const z of s.zones) {
    z.t -= dt;
    z.tk -= dt;
    if (z.tk <= 0) { z.tk = z.tick; aoe(s, z.x, z.z, z.r, z.dmg, 0, z.status, false); }
    if (z.t > 0) zk.push(z);
  }
  s.zones = zk;

  // Rätsel: Feuerschalen müssen innerhalb von 22 s alle brennen
  if (s.puzzle.active) {
    s.puzzle.t -= dt;
    if (s.puzzle.t <= 0) {
      s.puzzle.active = false;
      for (const b of s.braziers) b.lit = false;
      s.events.push({ type: 'puzzlefail' });
    }
  }
  // Stachelfallen: Warnung, dann Schaden (Rolle macht unverwundbar)
  for (const tr of s.traps) {
    const ts = trapState(s, tr);
    if (ts === 2 && !tr.hit && Math.hypot(tr.x - p.x, tr.z - p.z) < 0.85) {
      tr.hit = true;
      hurtPlayer(s, 4 * (1 + 0.15 * (s.elvl - 1)), tr.x, tr.z);
    }
    if (ts === 0) tr.hit = false;
  }
  // Telegraph-Angriffe der Bosse
  const tk = [];
  for (const t of s.tele) {
    t.t -= dt;
    if (t.t > 0) { tk.push(t); continue; }
    if (s.netMode !== 'client') {
      if (teleHits(t, p.x, p.z)) hurtPlayer(s, t.dmg, t.x, t.z);
      for (const o of s.others) if (o.alive !== false && teleHits(t, o.x, o.z)) s.events.push({ type: 'nethurt', to: o.id, dmg: t.dmg, x: t.x, z: t.z });
    }
    if (t.expose && t.owner && t.owner.hp > 0) { t.owner.expose = 3; s.events.push({ type: 'expose', x: t.owner.x, z: t.owner.z }); }
    s.events.push({ type: 'slam', x: t.x, z: t.z, r: t.kind === 'circle' ? t.r : 1.5, color: 0x6a9a30, enemy: true });
  }
  s.tele = tk;

  // Wegfindung: Entfernungsfeld vom Spieler aus (nur neu, wenn er das Feld wechselt)
  if (s.enemies.length) {
    const cell = Math.floor(p.z) * w.W + Math.floor(p.x);
    if (cell !== s.flowCell) {
      s.flow = flowField(w, p.x, p.z, s.flow);
      s.flowCell = cell;
    }
  }

  // Gegner (nur Solo/Host; ein Client bekommt sie als Snapshot vom Host)
  if (s.netMode !== 'client') for (const e of s.enemies) {
    if (e.burn) {
      e.burn.t -= dt;
      e.burn.tk -= dt;
      if (e.burn.tk <= 0) { e.burn.tk = 0.5; damage(s, e, e.burn.dmg, 0, 0, { noLeech: true }); }
      if (e.burn.t <= 0) e.burn = null;
    }
    if (!e.aggro) {
      const fd = flowAt(w, s.flow, e.x, e.z);
      if (fd >= 0 && fd <= CFG.aggroPath) wake(s, e);
      else if (s.others.some((o) => o.alive !== false && Math.hypot(o.x - e.x, o.z - e.z) < 9 && los(w, e.x, e.z, o.x, o.z))) wake(s, e);
    }
    const T = pickTarget(s, e);
    const dx = T.x - e.x;
    const dz = T.z - e.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    let mvx = 0;
    let mvz = 0;
    if (e.aggro) {
      const seen = los(w, e.x, e.z, T.x, T.z);
      let tx = T.x;
      let tz = T.z;
      if (!seen) {
        const bs = bestStep(w, s.flow, e.x, e.z);
        if (bs) { tx = bs.x; tz = bs.z; }
      }
      const ddx = tx - e.x;
      const ddz = tz - e.z;
      const dd = Math.hypot(ddx, ddz) || 0.0001;
      mvx = ddx / dd;
      mvz = ddz / dd;
      if (e.boss && bossAct(s, e, dt, d)) { mvx = 0; mvz = 0; }
      if (ENEMIES[e.kind].ai === 'brute') {
        // Ansturm: erst kurz aufbäumen (Warnung), dann schneller Sturmlauf in die gemerkte Richtung, danach Erholung
        e.chCd = (e.chCd || 0) - dt;
        if (e.chS === 1) {
          mvx = 0; mvz = 0; e.chT -= dt;
          if (e.chT <= 0) { e.chS = 2; e.chT = 0.55; }
        } else if (e.chS === 2) {
          mvx = e.chx; mvz = e.chz; e.chT -= dt;
          if (e.chT <= 0 || isSolid(w, e.x + e.chx * 0.8, e.z + e.chz * 0.8)) { e.chS = 3; e.chT = 0.7; }
        } else if (e.chS === 3) {
          mvx = 0; mvz = 0; e.chT -= dt; // benommen
          if (e.chT <= 0) { e.chS = 0; e.chCd = 2.2; }
        } else if (seen && d < 7.5 && d > 2 && e.chCd <= 0) {
          e.chS = 1; e.chT = 0.65; e.chx = dx / d; e.chz = dz / d; e.busy = 0.65;
          s.events.push({ type: 'windup', x: e.x, z: e.z });
        }
      }
      if (ENEMIES[e.kind].ai === 'ranged' && seen) {
        if (d < 5) { mvx = -dx / d; mvz = -dz / d; } else if (d < 8) { mvx = (-dz / d) * 0.6; mvz = (dx / d) * 0.6; }
        e.shootT -= dt;
        if (e.shootT <= 0 && d < 12) {
          e.shootT = CFG.spitCd;
          const a = Math.atan2(dz, dx) + (s.rng() - 0.5) * 0.12;
          s.eshots.push({ id: nid(), x: e.x, z: e.z, vx: Math.cos(a) * CFG.spitSpeed, vz: Math.sin(a) * CFG.spitSpeed, life: 3, dmg: e.dmg });
          s.events.push({ type: 'spit', x: e.x, z: e.z });
        }
      }
    }
    const slowM = e.slow > 0 ? 0.45 : 1;
    if (e.slow > 0) e.slow -= dt;
    const chM = e.chS === 2 ? 3.6 : 1; // Sturmlauf
    e.x += (mvx * e.speed * slowM * chM + e.kx) * dt;
    e.z += (mvz * e.speed * slowM * chM + e.kz) * dt;
    const decay = Math.max(0, 1 - dt * 6);
    e.kx *= decay;
    e.kz *= decay;
    e.hitT = Math.max(0, e.hitT - dt);
    resolve(s, e, rad(e));
    if (Math.hypot(p.x - e.x, p.z - e.z) < CFG.playerR + rad(e)) hurtPlayer(s, e.dmg * (e.chS === 2 ? 1.5 : 1), e.x, e.z);
    for (const o of s.others) {
      if (o.alive === false || Math.hypot(o.x - e.x, o.z - e.z) >= CFG.playerR + rad(e)) continue;
      e.hc = e.hc || {};
      if ((e.hc[o.id] || 0) <= s.time) { e.hc[o.id] = s.time + CFG.invuln; s.events.push({ type: 'nethurt', to: o.id, dmg: e.dmg, x: e.x, z: e.z }); }
    }
  }
  if (s.netMode !== 'client') for (let i = 0; i < s.enemies.length; i++) {
    for (let j = i + 1; j < s.enemies.length; j++) {
      const a = s.enemies[i];
      const b = s.enemies[j];
      if (!a.aggro && !b.aggro) continue; // Schlafende bleiben stehen
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz) || 0.0001;
      const min = rad(a) + rad(b);
      if (d < min) {
        const push = (min - d) / 2;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
        resolve(s, a, rad(a));
        resolve(s, b, rad(b));
      }
    }
  }

  // Spielerprojektile
  const keep = [];
  for (const sh of s.shots) {
    sh.x += sh.vx * dt;
    sh.z += sh.vz * dt;
    sh.life -= dt;
    let hit = null;
    for (const e of s.enemies) if (Math.hypot(sh.x - e.x, sh.z - e.z) < rad(e) + 0.3) { hit = e; break; }
    const boom = sh.life <= 0 || isSolid(w, sh.x, sh.z) || hit;
    if (!boom) { keep.push(sh); continue; }
    if (sh.splash > 0) explode(s, sh);
    else if (hit) {
      const l = Math.hypot(sh.vx, sh.vz) || 1;
      damage(s, hit, sh.dmg, (sh.vx / l) * 3, (sh.vz / l) * 3, { canCrit: true });
      applyStatus(s, hit, sh.status);
      s.events.push({ type: 'hit', x: hit.x, z: hit.z });
    }
  }
  s.shots = keep;

  // Gegnerprojektile
  const ekeep = [];
  for (const sh of s.eshots) {
    sh.x += sh.vx * dt;
    sh.z += sh.vz * dt;
    sh.life -= dt;
    if (sh.life <= 0 || isSolid(w, sh.x, sh.z)) continue;
    if (s.netMode !== 'client' && Math.hypot(sh.x - p.x, sh.z - p.z) < CFG.playerR + 0.2) {
      hurtPlayer(s, sh.dmg, sh.x - sh.vx, sh.z - sh.vz);
      continue;
    }
    const oh = s.netMode === 'host' ? s.others.find((o) => o.alive !== false && Math.hypot(sh.x - o.x, sh.z - o.z) < CFG.playerR + 0.2) : null;
    if (oh) { s.events.push({ type: 'nethurt', to: oh.id, dmg: sh.dmg, x: sh.x - sh.vx, z: sh.z - sh.vz }); continue; }
    ekeep.push(sh);
  }
  s.eshots = ekeep;

  // Weltereignis (zeitgesteuert, nur der Host/Solo erzeugt die Gegner)
  const we = s.wevent;
  if (we && !we.done && s.time >= we.at) {
    we.done = true;
    s.events.push({ type: 'worldevent', id: we.id });
    if (s.netMode !== 'client' && !s.cleared) {
      const n = we.id === 'flut' ? 5 : 1;
      for (let i = 0; i < n; i++) {
        for (let tries = 0; tries < 12; tries++) {
          const a = s.rng() * Math.PI * 2;
          const dist = 7 + s.rng() * 3;
          const x = p.x + Math.cos(a) * dist, z = p.z + Math.sin(a) * dist;
          if (isSolid(w, x, z)) continue;
          if (we.id === 'flut') spawnEnemy(s, s.areaE.melee, x, z, s.elvl, 0, { xpM: 0.8 });
          else spawnEnemy(s, s.areaE.melee, x, z, s.elvl + 2, 0, { hpM: 4, dmgM: 1.4, xpM: 4, gold: 6, rM: 1.3, elite: true });
          break;
        }
      }
      s.totalEnemies += n;
    }
  }

  // Tote Gegner -> Belohnung
  const alive = [];
  for (const e of s.enemies) {
    if (e.hp > 0 || s.netMode === 'client') { alive.push(e); continue; }
    killReward(s, e);
  }
  s.enemies = alive;
  if (s.mode === 'dungeon' && !s.cleared && s.totalEnemies > 0 && s.enemies.length === 0 && (s.netMode !== 'client' || s.netReady)) {
    s.cleared = true;
    s.char.gold += Math.round(5 * s.elvl * s.bonus);
    s.char.stats.dungeons++;
    if (s.variant === 'endlos') s.char.stats.bestFloor = Math.max(s.char.stats.bestFloor || 0, s.floor);
    s.events.push({ type: 'cleared', variant: s.variant, floor: s.floor });
  }

  // Gold und Gegenstände einsammeln
  const rest = [];
  for (const l of s.loot) {
    l.age += dt;
    const dx = p.x - l.x;
    const dz = p.z - l.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    if (d < 3.5 && l.age > 0.25) {
      l.x += (dx / d) * 7 * dt;
      l.z += (dz / d) * 7 * dt;
    }
    if (d < 1.0 && l.age > 0.25) {
      s.char.gold += l.value;
      s.events.push({ type: 'pickup', x: l.x, z: l.z });
    } else {
      rest.push(l);
    }
  }
  s.loot = rest;
  const dr = [];
  for (const it of s.drops) {
    it.age += dt;
    const d = Math.hypot(p.x - it.x, p.z - it.z);
    if (d < 1.1 && it.age > 0.4) {
      if (giveItem(s, it.item)) continue;
      if (!it.warned) { it.warned = true; s.events.push({ type: 'invfull' }); }
    }
    dr.push(it);
  }
  s.drops = dr;
}
