// Reine Spielsimulation ohne Rendering und ohne Netzwerk.
// step(state, input, dt) ist deterministisch gegeben State + Input -> Grundlage für
// Client Prediction / Reconciliation und einen späteren autoritativen Server.
import { mulberry32 } from './rng.js';
import { themeForHour, VILLAGE } from './theme.js';
import { generateVillage, generateDungeon, solidCell, isSolid, los, flowField, bestStep, flowAt } from './world.js';

export const CFG = {
  speed: 5.8,
  accel: 14,
  playerR: 0.7, // Hitbox wächst später NICHT mit der Schleimgröße
  enemyR: 0.55,
  playerHp: 6,
  invuln: 0.8,
  rollTime: 0.32, rollSpeed: 13, rollCd: 0.9,
  atkCd: 0.38, atkRange: 2.5, atkCos: 0.34, atkDmg: 1, atkKnock: 5,
  heavyCd: 2.2, heavyR: 3.2, heavyDmg: 3, heavyKnock: 11,
  fireCd: 1.4, fireSpeed: 13, fireLife: 1.2, fireDmg: 2, fireSplash: 1.7,
  spitSpeed: 7, spitCd: 2.4,
  aggroPath: 11, // Wegdistanz in Feldern, ab der Gegner aufwachen
  talkR: 2.3,
};

let uid = 1;
const nid = () => uid++;

function newPlayer(world) {
  return {
    x: world.spawn.x, z: world.spawn.z, vx: 0, vz: 0, fx: 0, fz: 1,
    hp: CFG.playerHp, maxHp: CFG.playerHp,
    cdAtk: 0, cdHeavy: 0, cdRoll: 0, cdFire: 0,
    rollT: 0, rx: 0, rz: 1, invuln: 0, dead: false,
  };
}

// mode: 'village' (sicher, nur NPCs) oder 'dungeon' (Räume, Gänge, Gegner)
export function createState(hour, carry = {}, mode = 'village', salt = 0) {
  const rng = mulberry32((((hour * 2654435761) ^ 0x9e3779b9) ^ Math.imul(salt, 40503)) >>> 0);
  const world = mode === 'village' ? generateVillage(mulberry32(12345)) : generateDungeon(rng);
  const player = newPlayer(world);
  if (mode === 'dungeon' && carry.hp) player.hp = Math.max(1, Math.min(carry.hp, player.maxHp));
  const enemies = world.enemySpawns.map((sp) => {
    const spit = sp.kind === 'spitter';
    const hp = (spit ? 2 : 3) + (sp.room > 3 ? 1 : 0);
    return { id: nid(), kind: sp.kind, x: sp.x, z: sp.z, hp, maxHp: hp, speed: spit ? 2.0 : 2.8, kx: 0, kz: 0, hitT: 0, shootT: 1 + rng() * 1.5, aggro: false, room: sp.room };
  });
  return {
    mode, hour, salt, rng, world,
    theme: mode === 'village' ? VILLAGE : themeForHour(hour),
    time: 0, kills: carry.kills || 0, gold: carry.gold || 0,
    player, enemies, shots: [], eshots: [], loot: [], events: [],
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
  s.player = newPlayer(s.world);
  s.shots = [];
  s.eshots = [];
  s.travel = 'village'; // Wer fällt, erwacht im Dorf
  s.events.push({ type: 'respawn' });
}

function hurtPlayer(s, fromX, fromZ) {
  const p = s.player;
  if (p.invuln > 0 || p.dead) return;
  p.hp -= 1;
  p.invuln = CFG.invuln;
  const dx = p.x - fromX;
  const dz = p.z - fromZ;
  const d = Math.hypot(dx, dz) || 0.0001;
  p.vx = (dx / d) * 8;
  p.vz = (dz / d) * 8;
  s.events.push({ type: 'hurt' });
  if (p.hp <= 0) {
    p.dead = true;
    s.events.push({ type: 'death' });
  }
}

function damage(s, e, dmg, kx, kz) {
  e.hp -= dmg;
  e.hitT = 0.12;
  e.kx += kx;
  e.kz += kz;
  wake(s, e);
}

function explode(s, x, z) {
  for (const e of s.enemies) {
    const dx = e.x - x;
    const dz = e.z - z;
    const d = Math.hypot(dx, dz) || 0.0001;
    if (d < CFG.fireSplash + CFG.enemyR) damage(s, e, CFG.fireDmg, (dx / d) * 6, (dz / d) * 6);
  }
  s.events.push({ type: 'explode', x, z, r: CFG.fireSplash });
}

export function step(s, inp, dt) {
  const p = s.player;
  const w = s.world;
  s.time += dt;
  if (p.dead) {
    p.deadT = (p.deadT || 0) + dt;
    if (inp.restart && p.deadT > 0.8) respawn(s); // kurze Sperre gegen versehentliches Überspringen
    return;
  }

  p.cdAtk = Math.max(0, p.cdAtk - dt);
  p.cdHeavy = Math.max(0, p.cdHeavy - dt);
  p.cdRoll = Math.max(0, p.cdRoll - dt);
  p.cdFire = Math.max(0, p.cdFire - dt);
  p.invuln = Math.max(0, p.invuln - dt);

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
  if (inp.roll && p.cdRoll <= 0 && p.rollT <= 0) {
    p.rollT = CFG.rollTime;
    p.cdRoll = CFG.rollCd;
    p.invuln = Math.max(p.invuln, CFG.rollTime + 0.08);
    const l = Math.hypot(mx, mz);
    p.rx = moving ? mx / l : p.fx;
    p.rz = moving ? mz / l : p.fz;
    p.fx = p.rx;
    p.fz = p.rz;
    s.events.push({ type: 'roll' });
  }

  if (p.rollT > 0) {
    p.rollT = Math.max(0, p.rollT - dt);
    p.vx = p.rx * CFG.rollSpeed;
    p.vz = p.rz * CFG.rollSpeed;
  } else {
    const k = Math.min(1, dt * CFG.accel);
    p.vx += ((moving ? mx : 0) * CFG.speed - p.vx) * k;
    p.vz += ((moving ? mz : 0) * CFG.speed - p.vz) * k;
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
    // Normaler Angriff: Schleimhieb im Bogen
    if (inp.atk && p.cdAtk <= 0) {
      p.cdAtk = CFG.atkCd;
      p.fx = ax; p.fz = az;
      for (const e of s.enemies) {
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dz) || 0.0001;
        if (d < CFG.atkRange + CFG.enemyR && (dx / d) * ax + (dz / d) * az >= CFG.atkCos && los(w, p.x, p.z, e.x, e.z)) {
          damage(s, e, CFG.atkDmg, (dx / d) * CFG.atkKnock, (dz / d) * CFG.atkKnock);
          s.events.push({ type: 'hit', x: e.x, z: e.z });
        }
      }
      s.events.push({ type: 'swing', x: p.x, z: p.z, dx: ax, dz: az });
    }
    // Starker Angriff: Aufschlag mit Fläche und Rückstoß
    if (inp.heavy && p.cdHeavy <= 0) {
      p.cdHeavy = CFG.heavyCd;
      for (const e of s.enemies) {
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dz) || 0.0001;
        if (d < CFG.heavyR + CFG.enemyR && los(w, p.x, p.z, e.x, e.z)) damage(s, e, CFG.heavyDmg, (dx / d) * CFG.heavyKnock, (dz / d) * CFG.heavyKnock);
      }
      s.events.push({ type: 'slam', x: p.x, z: p.z, r: CFG.heavyR });
    }
    // Fähigkeit: Feuerball
    if (inp.fire && p.cdFire <= 0) {
      p.cdFire = CFG.fireCd;
      p.fx = ax; p.fz = az;
      s.shots.push({ id: nid(), x: p.x + ax * 0.9, z: p.z + az * 0.9, vx: ax * CFG.fireSpeed, vz: az * CFG.fireSpeed, life: CFG.fireLife });
      s.events.push({ type: 'fire', x: p.x, z: p.z });
    }
  }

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
        const st = bestStep(w, s.flow, e.x, e.z);
        if (st) { tx = st.x; tz = st.z; }
      }
      const ddx = tx - e.x;
      const ddz = tz - e.z;
      const dd = Math.hypot(ddx, ddz) || 0.0001;
      mvx = ddx / dd;
      mvz = ddz / dd;
      if (e.kind === 'spitter' && seen) {
        if (d < 5) { mvx = -dx / d; mvz = -dz / d; } else if (d < 8) { mvx = (-dz / d) * 0.6; mvz = (dx / d) * 0.6; }
        e.shootT -= dt;
        if (e.shootT <= 0 && d < 12) {
          e.shootT = CFG.spitCd;
          const a = Math.atan2(dz, dx) + (s.rng() - 0.5) * 0.12;
          s.eshots.push({ id: nid(), x: e.x, z: e.z, vx: Math.cos(a) * CFG.spitSpeed, vz: Math.sin(a) * CFG.spitSpeed, life: 3 });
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
    if (d < CFG.playerR + CFG.enemyR) hurtPlayer(s, e.x, e.z);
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

  // Feuerbälle
  const keep = [];
  for (const sh of s.shots) {
    sh.x += sh.vx * dt;
    sh.z += sh.vz * dt;
    sh.life -= dt;
    let boom = sh.life <= 0 || isSolid(w, sh.x, sh.z);
    if (!boom) boom = s.enemies.some((e) => Math.hypot(sh.x - e.x, sh.z - e.z) < CFG.enemyR + 0.3);
    if (boom) explode(s, sh.x, sh.z);
    else keep.push(sh);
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
      hurtPlayer(s, sh.x - sh.vx, sh.z - sh.vz);
      continue;
    }
    ekeep.push(sh);
  }
  s.eshots = ekeep;

  // Tote Gegner -> Loot
  const alive = [];
  for (const e of s.enemies) {
    if (e.hp > 0) { alive.push(e); continue; }
    s.kills++;
    const drops = 1 + (s.rng() < 0.35 ? 1 : 0);
    for (let i = 0; i < drops; i++) {
      s.loot.push({ id: nid(), x: e.x + (s.rng() - 0.5) * 0.8, z: e.z + (s.rng() - 0.5) * 0.8, value: 1, age: 0 });
    }
    s.events.push({ type: 'kill', x: e.x, z: e.z });
  }
  s.enemies = alive;
  if (s.mode === 'dungeon' && !s.cleared && s.totalEnemies > 0 && s.enemies.length === 0) {
    s.cleared = true;
    s.gold += 5;
    s.events.push({ type: 'cleared' });
  }

  // Loot einsammeln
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
      s.gold += l.value;
      s.events.push({ type: 'pickup', x: l.x, z: l.z });
    } else {
      rest.push(l);
    }
  }
  s.loot = rest;
}
