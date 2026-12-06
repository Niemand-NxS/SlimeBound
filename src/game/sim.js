// Reine Spielsimulation ohne Rendering und ohne Netzwerk.
// step(state, input, dt) ist deterministisch gegeben State + Input -> Grundlage für
// Client Prediction / Reconciliation und einen späteren autoritativen Server.
import { mulberry32 } from './rng.js';
import { themeForHour } from './theme.js';

export const CFG = {
  half: 16, // Arena ist ein Quadrat von -half..half
  speed: 5.8,
  accel: 14,
  playerR: 0.7, // Hitbox wächst später NICHT mit der Schleimgröße
  enemyR: 0.55,
  playerHp: 6,
  invuln: 0.8,
  rollTime: 0.32,
  rollSpeed: 13,
  rollCd: 0.9,
  atkCd: 0.38, atkRange: 2.5, atkCos: 0.34, atkDmg: 1, atkKnock: 5,
  heavyCd: 2.2, heavyR: 3.2, heavyDmg: 3, heavyKnock: 11,
  fireCd: 1.4, fireSpeed: 13, fireLife: 1.2, fireDmg: 2, fireSplash: 1.7,
  spitSpeed: 7, spitCd: 2.4,
};

const TAU = Math.PI * 2;
let uid = 1;
const nid = () => uid++;

function newPlayer() {
  return {
    x: 0, z: 0, vx: 0, vz: 0, fx: 0, fz: 1,
    hp: CFG.playerHp, maxHp: CFG.playerHp,
    cdAtk: 0, cdHeavy: 0, cdRoll: 0, cdFire: 0,
    rollT: 0, rx: 0, rz: 1, invuln: 0, dead: false,
  };
}

export function createState(hour, carry = {}) {
  const rng = mulberry32(((hour * 2654435761) ^ 0x9e3779b9) >>> 0);
  const obstacles = [];
  const n = 7 + Math.floor(rng() * 4);
  const lim = CFG.half - 4; // lässt zwischen Hindernis und Mauer Platz für den Spieler
  for (let i = 0; i < n; i++) {
    let x, z, tries = 0;
    do {
      x = (rng() * 2 - 1) * lim;
      z = (rng() * 2 - 1) * lim;
      tries++;
    } while (tries < 20 && Math.hypot(x, z) < 5);
    obstacles.push({ x, z, r: 0.9 + rng() * 0.8, kind: Math.floor(rng() * 3) });
  }
  const player = newPlayer();
  if (carry.hp) player.hp = Math.max(1, Math.min(carry.hp, player.maxHp));
  return {
    hour, theme: themeForHour(hour), rng, half: CFG.half, obstacles,
    time: 0, wave: 0, waveTimer: 1.2,
    kills: carry.kills || 0, gold: carry.gold || 0,
    player, enemies: [], shots: [], eshots: [], loot: [], events: [],
  };
}

function blocked(s, x, z, r) {
  return s.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r);
}

function resolve(s, o, r) {
  for (const ob of s.obstacles) {
    const dx = o.x - ob.x;
    const dz = o.z - ob.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    const min = ob.r + r;
    if (d < min) {
      o.x = ob.x + (dx / d) * min;
      o.z = ob.z + (dz / d) * min;
    }
  }
  const m = s.half - r;
  o.x = Math.max(-m, Math.min(m, o.x));
  o.z = Math.max(-m, Math.min(m, o.z));
}

function outside(s, x, z) {
  return Math.abs(x) > s.half - 0.2 || Math.abs(z) > s.half - 0.2;
}

function spawnWave(s) {
  s.wave++;
  const n = Math.min(14, 3 + s.wave * 2);
  const spitters = s.wave >= 2 ? Math.min(1 + Math.floor((s.wave - 2) / 2), 5) : 0;
  const hp = 3 + Math.floor(s.wave / 3);
  for (let i = 0; i < n; i++) {
    let x = 0, z = 0, tries = 0;
    do {
      const side = Math.floor(s.rng() * 4);
      const t = (s.rng() * 2 - 1) * (s.half - 2);
      const e = s.half - 1.5;
      if (side === 0) { x = t; z = -e; } else if (side === 1) { x = t; z = e; } else if (side === 2) { x = -e; z = t; } else { x = e; z = t; }
      tries++;
    } while (tries < 10 && blocked(s, x, z, 1));
    const spit = i < spitters;
    s.enemies.push({
      id: nid(), kind: spit ? 'spitter' : 'root', x, z,
      hp: spit ? 2 + Math.floor(s.wave / 4) : hp, maxHp: spit ? 2 + Math.floor(s.wave / 4) : hp,
      speed: spit ? 2.0 : 2.7 + Math.min(s.wave * 0.1, 1.2),
      kx: 0, kz: 0, hitT: 0, shootT: 1 + s.rng() * 1.5,
    });
  }
  s.events.push({ type: 'wave', n: s.wave });
}

function respawn(s) {
  s.player = newPlayer();
  s.enemies = [];
  s.shots = [];
  s.eshots = [];
  s.loot = [];
  s.wave = Math.max(0, s.wave - 2);
  s.waveTimer = 1.5;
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

function damage(e, dmg, kx, kz) {
  e.hp -= dmg;
  e.hitT = 0.12;
  e.kx += kx;
  e.kz += kz;
}

function explode(s, x, z) {
  for (const e of s.enemies) {
    const dx = e.x - x;
    const dz = e.z - z;
    const d = Math.hypot(dx, dz) || 0.0001;
    if (d < CFG.fireSplash + CFG.enemyR) damage(e, CFG.fireDmg, (dx / d) * 6, (dz / d) * 6);
  }
  s.events.push({ type: 'explode', x, z, r: CFG.fireSplash });
}

export function step(s, inp, dt) {
  const p = s.player;
  s.time += dt;
  if (p.dead) {
    if (inp.restart) respawn(s);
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

  if (p.rollT <= 0) {
    // Normaler Angriff: Schleimhieb im Bogen
    if (inp.atk && p.cdAtk <= 0) {
      p.cdAtk = CFG.atkCd;
      p.fx = ax; p.fz = az;
      for (const e of s.enemies) {
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dz) || 0.0001;
        if (d < CFG.atkRange + CFG.enemyR && (dx / d) * ax + (dz / d) * az >= CFG.atkCos) {
          damage(e, CFG.atkDmg, (dx / d) * CFG.atkKnock, (dz / d) * CFG.atkKnock);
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
        if (d < CFG.heavyR + CFG.enemyR) damage(e, CFG.heavyDmg, (dx / d) * CFG.heavyKnock, (dz / d) * CFG.heavyKnock);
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

  // Gegner
  for (const e of s.enemies) {
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    let mvx = dx / d;
    let mvz = dz / d;
    if (e.kind === 'spitter') {
      if (d < 5) { mvx = -mvx; mvz = -mvz; } else if (d < 8) { const t = mvx; mvx = -mvz * 0.6; mvz = t * 0.6; }
      e.shootT -= dt;
      if (e.shootT <= 0 && d < 12) {
        e.shootT = CFG.spitCd;
        const a = Math.atan2(dz, dx) + (s.rng() - 0.5) * 0.12;
        s.eshots.push({ id: nid(), x: e.x, z: e.z, vx: Math.cos(a) * CFG.spitSpeed, vz: Math.sin(a) * CFG.spitSpeed, life: 3 });
        s.events.push({ type: 'spit', x: e.x, z: e.z });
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
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz) || 0.0001;
      const min = CFG.enemyR * 2;
      if (d < min) {
        const push = (min - d) / 2;
        a.x -= (dx / d) * push; a.z -= (dz / d) * push;
        b.x += (dx / d) * push; b.z += (dz / d) * push;
      }
    }
  }

  // Feuerbälle
  const keep = [];
  for (const sh of s.shots) {
    sh.x += sh.vx * dt;
    sh.z += sh.vz * dt;
    sh.life -= dt;
    let boom = sh.life <= 0 || outside(s, sh.x, sh.z) || blocked(s, sh.x, sh.z, 0.2);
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
    if (sh.life <= 0 || outside(s, sh.x, sh.z) || blocked(s, sh.x, sh.z, 0.15)) continue;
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

  // Nächste Welle
  if (s.enemies.length === 0) {
    s.waveTimer -= dt;
    if (s.waveTimer <= 0) {
      spawnWave(s);
      s.waveTimer = 2;
    }
  } else {
    s.waveTimer = 2;
  }
}
