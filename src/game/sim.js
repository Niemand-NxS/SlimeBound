// Reine Spielsimulation ohne Rendering und ohne Netzwerk.
// step(state, input, dt) ist deterministisch gegeben State + Input -> Grundlage für
// Client Prediction / Reconciliation und einen späteren autoritativen Server.
import { mulberry32 } from './rng.js';
import { themeForHour, VILLAGE } from './theme.js';
import { generateVillage, generateDungeon, solidCell, isSolid, los, flowField, bestStep, flowAt } from './world.js';
import { ABIL, ENEMIES, enemyScale, MAX_INV } from './data.js';
import { genItem } from './items.js';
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
  potionHeal: 0.4, potionCd: 1.5,
};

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
export function createState(hour, carry = {}, mode = 'village', salt = 0) {
  const rng = mulberry32((((hour * 2654435761) ^ 0x9e3779b9) ^ Math.imul(salt, 40503)) >>> 0);
  const world = mode === 'village' ? generateVillage(mulberry32(12345)) : generateDungeon(rng);
  const char = carry.char || newChar();
  const stats = derive(char);
  const player = newPlayer(world, stats);
  if (mode === 'dungeon' && carry.hp) player.hp = Math.max(1, Math.min(carry.hp, player.maxHp));
  const elvl = Math.max(1, char.level);
  const sc = enemyScale(elvl);
  const enemies = world.enemySpawns.map((sp) => {
    const def = ENEMIES[sp.kind] || ENEMIES.wurzling;
    const lvl = elvl + (sp.room > 3 ? 1 : 0);
    const k = enemyScale(lvl);
    const hp = Math.round(def.hp * k.hp);
    return { id: nid(), kind: sp.kind, lvl, x: sp.x, z: sp.z, hp, maxHp: hp, dmg: def.dmg * k.dmg, xp: Math.round(def.xp * k.xp), gold: def.gold, speed: def.spd, kx: 0, kz: 0, hitT: 0, shootT: 1 + rng() * 1.5, aggro: false, room: sp.room, burn: null };
  });
  void sc;
  return {
    mode, hour, salt, rng, world, char, stats,
    theme: mode === 'village' ? VILLAGE : themeForHour(hour),
    time: 0, kills: carry.kills || 0, elvl,
    player, enemies, shots: [], eshots: [], loot: [], drops: [], zones: [], events: [],
    flow: null, flowCell: -1, near: null, travel: null,
    totalEnemies: enemies.length, cleared: false,
    talkIdx: {},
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

function hurtPlayer(s, amount, fromX, fromZ) {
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
  if (status && status.burn) e.burn = { t: status.burn, tk: 0, dmg: Math.max(1, s.stats.magDmg * 0.3) };
}

// Schaden an einem Gegner: Krit, Lebensraub, Legendäres
function damage(s, e, dmg, kx, kz, opt = {}) {
  let crit = false;
  if (opt.canCrit && s.rng() * 100 < s.stats.critChance) { crit = true; dmg *= 1.8; }
  dmg = Math.max(1, Math.round(dmg));
  e.hp -= dmg;
  e.hitT = 0.12;
  e.kx += kx;
  e.kz += kz;
  wake(s, e);
  s.events.push({ type: 'dmg', x: e.x, z: e.z, v: dmg, crit });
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
    if (d < r + CFG.enemyR) {
      damage(s, e, dmg, (dx / d) * kn, (dz / d) * kn, { canCrit });
      applyStatus(s, e, status);
    }
  }
}

function useAbility(s, id, ax, az) {
  const p = s.player;
  const ab = ABIL[id];
  const mul = 1 + 0.25 * (rankOf(s.char, id) - 1);
  const dmg = s.stats.magDmg * (ab.dmg || 0) * mul;
  p.fx = ax; p.fz = az;
  if (ab.kind === 'proj') {
    s.shots.push({ id: nid(), x: p.x + ax * 0.9, z: p.z + az * 0.9, vx: ax * ab.speed, vz: az * ab.speed, life: ab.life, dmg, splash: ab.splash || 0, status: ab.status, color: ab.color, ab: id });
    s.events.push({ type: 'fire', x: p.x, z: p.z, color: ab.color });
  } else if (ab.kind === 'burst') {
    aoe(s, p.x, p.z, ab.r, dmg, ab.kn, ab.status);
    s.events.push({ type: 'slam', x: p.x, z: p.z, r: ab.r, color: ab.color });
  } else if (ab.kind === 'trail') {
    p.trail = { t: ab.dur, acc: 0, id, dmg };
    s.events.push({ type: 'fire', x: p.x, z: p.z, color: ab.color });
  } else if (ab.kind === 'heal') {
    healPlayer(s, p.maxHp * ab.pct * mul);
    s.events.push({ type: 'heal', x: p.x, z: p.z, color: ab.color });
  }
}

function explode(s, sh) {
  if (sh.splash > 0) {
    aoe(s, sh.x, sh.z, sh.splash, sh.dmg, 6, sh.status);
    s.events.push({ type: 'explode', x: sh.x, z: sh.z, r: sh.splash, color: sh.color });
  }
}

function giveItem(s, it) {
  if (s.char.inv.length >= MAX_INV) return false;
  s.char.inv.push(it);
  s.events.push({ type: 'item', item: it });
  return true;
}

function killReward(s, e) {
  const c = s.char;
  s.kills++;
  c.stats.kills++;
  const lv = addXp(c, e.xp);
  const goldN = e.gold + (s.rng() < 0.4 ? 1 : 0);
  for (let i = 0; i < goldN; i++) {
    s.loot.push({ id: nid(), x: e.x + (s.rng() - 0.5) * 0.8, z: e.z + (s.rng() - 0.5) * 0.8, value: 1 + Math.floor(e.lvl / 3), age: 0 });
  }
  if (s.rng() < 0.2 + (e.room > 3 ? 0.08 : 0)) {
    s.drops.push({ id: nid(), x: e.x, z: e.z, item: genItem(s.rng, e.lvl), age: 0 });
  }
  s.events.push({ type: 'kill', x: e.x, z: e.z });
  s.events.push({ type: 'xp', x: e.x, z: e.z, v: e.xp });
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

  const spd = CFG.speed * st.speedMult;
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
    if (d < nd) { nd = d; s.near = { type: 'portal', to: pt.to, label: pt.label }; }
  }
  for (const n of w.npcs) {
    const d = Math.hypot(n.x - p.x, n.z - p.z);
    if (d < nd) { nd = d; s.near = { type: 'npc', npc: n }; }
  }
  if (inp.use && s.near && p.rollT <= 0 && s.time > 0.5) {
    if (s.near.type === 'portal') {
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
          if (d < wp.range + CFG.enemyR && (dx / d) * ax + (dz / d) * az >= wp.cos && los(w, p.x, p.z, e.x, e.z)) {
            damage(s, e, base, (dx / d) * wp.knock, (dz / d) * wp.knock, { canCrit: true });
            s.events.push({ type: 'hit', x: e.x, z: e.z });
          }
        }
        s.events.push({ type: 'swing', x: p.x, z: p.z, dx: ax, dz: az });
      } else {
        const sp = wp.speed;
        s.shots.push({ id: nid(), x: p.x + ax * 0.9, z: p.z + az * 0.9, vx: ax * sp, vz: az * sp, life: wp.life, dmg: base, splash: 0, weapon: true, color: 0xf0e0a0 });
        s.events.push({ type: 'fire', x: p.x, z: p.z, color: 0xf0e0a0 });
      }
    }
    // Starker Angriff: Aufschlag mit Fläche und Rückstoß
    if (inp.heavy && cd.heavy <= 0) {
      cd.heavy = CFG.heavyCd * st.cdMult;
      const hv = wp.heavy;
      aoe(s, p.x, p.z, hv.r, st.meleeDmg * hv.m, hv.kn);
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

  // Wegfindung: Entfernungsfeld vom Spieler aus (nur neu, wenn er das Feld wechselt)
  if (s.enemies.length) {
    const cell = Math.floor(p.z) * w.W + Math.floor(p.x);
    if (cell !== s.flowCell) {
      s.flow = flowField(w, p.x, p.z, s.flow);
      s.flowCell = cell;
    }
  }

  // Gegner
  for (const e of s.enemies) {
    if (e.burn) {
      e.burn.t -= dt;
      e.burn.tk -= dt;
      if (e.burn.tk <= 0) { e.burn.tk = 0.5; damage(s, e, e.burn.dmg, 0, 0, { noLeech: true }); }
      if (e.burn.t <= 0) e.burn = null;
    }
    if (!e.aggro) {
      const fd = flowAt(w, s.flow, e.x, e.z);
      if (fd >= 0 && fd <= CFG.aggroPath) wake(s, e);
    }
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    let mvx = 0;
    let mvz = 0;
    if (e.aggro) {
      const seen = los(w, e.x, e.z, p.x, p.z);
      let tx = p.x;
      let tz = p.z;
      if (!seen) {
        const bs = bestStep(w, s.flow, e.x, e.z);
        if (bs) { tx = bs.x; tz = bs.z; }
      }
      const ddx = tx - e.x;
      const ddz = tz - e.z;
      const dd = Math.hypot(ddx, ddz) || 0.0001;
      mvx = ddx / dd;
      mvz = ddz / dd;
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
    e.x += (mvx * e.speed + e.kx) * dt;
    e.z += (mvz * e.speed + e.kz) * dt;
    const decay = Math.max(0, 1 - dt * 6);
    e.kx *= decay;
    e.kz *= decay;
    e.hitT = Math.max(0, e.hitT - dt);
    resolve(s, e, CFG.enemyR);
    if (d < CFG.playerR + CFG.enemyR) hurtPlayer(s, e.dmg, e.x, e.z);
  }
  for (let i = 0; i < s.enemies.length; i++) {
    for (let j = i + 1; j < s.enemies.length; j++) {
      const a = s.enemies[i];
      const b = s.enemies[j];
      if (!a.aggro && !b.aggro) continue; // Schlafende bleiben stehen
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz) || 0.0001;
      const min = CFG.enemyR * 2;
      if (d < min) {
        const push = (min - d) / 2;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
        resolve(s, a, CFG.enemyR);
        resolve(s, b, CFG.enemyR);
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
    for (const e of s.enemies) if (Math.hypot(sh.x - e.x, sh.z - e.z) < CFG.enemyR + 0.3) { hit = e; break; }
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
    if (Math.hypot(sh.x - p.x, sh.z - p.z) < CFG.playerR + 0.2) {
      hurtPlayer(s, sh.dmg, sh.x - sh.vx, sh.z - sh.vz);
      continue;
    }
    ekeep.push(sh);
  }
  s.eshots = ekeep;

  // Tote Gegner -> Belohnung
  const alive = [];
  for (const e of s.enemies) {
    if (e.hp > 0) { alive.push(e); continue; }
    killReward(s, e);
  }
  s.enemies = alive;
  if (s.mode === 'dungeon' && !s.cleared && s.totalEnemies > 0 && s.enemies.length === 0) {
    s.cleared = true;
    s.char.gold += 5 * s.elvl;
    s.char.stats.dungeons++;
    s.events.push({ type: 'cleared' });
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
