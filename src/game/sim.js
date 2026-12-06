// Reine Spielsimulation ohne Rendering und ohne Netzwerk.
// step(state, input, dt) ist deterministisch gegeben State + Input -> Grundlage für
// Client Prediction / Reconciliation und einen späteren autoritativen Server.
import { mulberry32 } from './rng.js';
import { themeForHour } from './theme.js';

export const CFG = {
  arenaR: 18,
  speed: 6.2,
  accel: 12,
  playerR: 0.8,
  enemyR: 0.6,
  playerHp: 5,
  invuln: 0.9,
  shotSpeed: 15,
  shotLife: 1.1,
  shotCd: 0.35,
  shotDmg: 1,
  slamCd: 2.6,
  slamR: 3.4,
  slamDmg: 2,
};

const TAU = Math.PI * 2;
let uid = 1;
const nid = () => uid++;

function newPlayer() {
  return { x: 0, z: 0, vx: 0, vz: 0, fx: 0, fz: 1, hp: CFG.playerHp, maxHp: CFG.playerHp, cd1: 0, cd2: 0, invuln: 0, dead: false };
}

export function createState(hour, carry = {}) {
  const rng = mulberry32(((hour * 2654435761) ^ 0x9e3779b9) >>> 0);
  const obstacles = [];
  const n = 6 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const a = rng() * TAU;
    const d = 5 + rng() * 10;
    obstacles.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: 0.9 + rng() * 0.9, kind: Math.floor(rng() * 3) });
  }
  const player = newPlayer();
  if (carry.hp) player.hp = Math.max(1, Math.min(carry.hp, player.maxHp));
  return {
    hour,
    theme: themeForHour(hour),
    rng,
    arenaR: CFG.arenaR,
    obstacles,
    time: 0,
    wave: 0,
    waveTimer: 1.2,
    kills: carry.kills || 0,
    gold: carry.gold || 0,
    player,
    enemies: [],
    shots: [],
    loot: [],
    events: [],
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
  const d = Math.hypot(o.x, o.z);
  const max = s.arenaR - r;
  if (d > max) {
    o.x = (o.x / d) * max;
    o.z = (o.z / d) * max;
  }
}

function spawnWave(s) {
  s.wave++;
  const n = Math.min(14, 3 + s.wave * 2);
  const hp = 3 + Math.floor(s.wave / 3);
  const speed = 2.7 + Math.min(s.wave * 0.1, 1.2);
  for (let i = 0; i < n; i++) {
    let x = 0, z = 0, tries = 0;
    do {
      const a = s.rng() * TAU;
      const d = s.arenaR - 2.5 - s.rng() * 2;
      x = Math.cos(a) * d;
      z = Math.sin(a) * d;
      tries++;
    } while (tries < 10 && blocked(s, x, z, 1));
    s.enemies.push({ id: nid(), x, z, hp, maxHp: hp, speed, kx: 0, kz: 0, hitT: 0 });
  }
  s.events.push({ type: 'wave', n: s.wave });
}

function respawn(s) {
  s.player = newPlayer();
  s.enemies = [];
  s.shots = [];
  s.loot = [];
  s.wave = Math.max(0, s.wave - 2);
  s.waveTimer = 1.5;
  s.events.push({ type: 'respawn' });
}

export function step(s, inp, dt) {
  const p = s.player;
  s.time += dt;
  if (p.dead) {
    if (inp.restart) respawn(s);
    return;
  }

  // Bewegung
  let mx = inp.mx;
  let mz = inp.mz;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const moving = ml > 0.08;
  const k = Math.min(1, dt * CFG.accel);
  p.vx += ((moving ? mx : 0) * CFG.speed - p.vx) * k;
  p.vz += ((moving ? mz : 0) * CFG.speed - p.vz) * k;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  if (moving) {
    const l = Math.hypot(mx, mz);
    p.fx = mx / l;
    p.fz = mz / l;
  }
  resolve(s, p, CFG.playerR);

  p.cd1 = Math.max(0, p.cd1 - dt);
  p.cd2 = Math.max(0, p.cd2 - dt);
  p.invuln = Math.max(0, p.invuln - dt);

  // Zielrichtung
  let ax = inp.ax;
  let az = inp.az;
  const al = Math.hypot(ax, az);
  if (al > 0.05) { ax /= al; az /= al; } else { ax = p.fx; az = p.fz; }

  // Fähigkeit 1: Schleimschuss
  if (inp.a1 && p.cd1 <= 0) {
    p.cd1 = CFG.shotCd;
    p.fx = ax;
    p.fz = az;
    s.shots.push({ id: nid(), x: p.x + ax * 0.9, z: p.z + az * 0.9, vx: ax * CFG.shotSpeed, vz: az * CFG.shotSpeed, life: CFG.shotLife });
    s.events.push({ type: 'shot', x: p.x, z: p.z });
  }

  // Fähigkeit 2: Schleimschlag (Flächenschaden mit Rückstoß)
  if (inp.a2 && p.cd2 <= 0) {
    p.cd2 = CFG.slamCd;
    for (const e of s.enemies) {
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz) || 0.0001;
      if (d < CFG.slamR + CFG.enemyR) {
        e.hp -= CFG.slamDmg;
        e.hitT = 0.12;
        e.kx = (dx / d) * 10;
        e.kz = (dz / d) * 10;
      }
    }
    s.events.push({ type: 'slam', x: p.x, z: p.z, r: CFG.slamR });
  }

  // Gegner
  for (const e of s.enemies) {
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const d = Math.hypot(dx, dz) || 0.0001;
    e.x += ((dx / d) * e.speed + e.kx) * dt;
    e.z += ((dz / d) * e.speed + e.kz) * dt;
    const decay = Math.max(0, 1 - dt * 6);
    e.kx *= decay;
    e.kz *= decay;
    e.hitT = Math.max(0, e.hitT - dt);
    resolve(s, e, CFG.enemyR);
    if (d < CFG.playerR + CFG.enemyR && p.invuln <= 0) {
      p.hp -= 1;
      p.invuln = CFG.invuln;
      p.vx = -(dx / d) * 8;
      p.vz = -(dz / d) * 8;
      s.events.push({ type: 'hurt' });
      if (p.hp <= 0) {
        p.dead = true;
        s.events.push({ type: 'death' });
      }
    }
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

  // Schüsse
  const keep = [];
  for (const sh of s.shots) {
    sh.x += sh.vx * dt;
    sh.z += sh.vz * dt;
    sh.life -= dt;
    let alive = sh.life > 0 && Math.hypot(sh.x, sh.z) < s.arenaR - 0.3;
    if (alive) alive = !s.obstacles.some((o) => Math.hypot(sh.x - o.x, sh.z - o.z) < o.r + 0.15);
    if (alive) {
      for (const e of s.enemies) {
        if (e.hp > 0 && Math.hypot(sh.x - e.x, sh.z - e.z) < CFG.enemyR + 0.25) {
          e.hp -= CFG.shotDmg;
          e.hitT = 0.12;
          s.events.push({ type: 'hit', x: sh.x, z: sh.z });
          alive = false;
          break;
        }
      }
    }
    if (alive) keep.push(sh);
  }
  s.shots = keep;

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
      s.events.push({ type: 'pickup' });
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
