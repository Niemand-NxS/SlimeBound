// Weltkarten: Dorf auf der Himmelsinsel und Dungeon aus Räumen und Gängen.
// Eine Karte ist ein Raster aus 1x1-Feldern (Voxel). Keine Abhängigkeit von Rendering oder Netzwerk.
export const T = { VOID: 0, FLOOR: 1, SOLID: 2 };

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function makeWorld(kind, W, H) {
  return { kind, W, H, tiles: new Uint8Array(W * H), props: [], portals: [], npcs: [], rooms: [], enemySpawns: [], chests: [], braziers: [], traps: [], secret: null, miniSpawn: null, bossSpawn: null, spawn: { x: W / 2, z: H / 2 } };
}

export function solidCell(w, cx, cz) {
  if (cx < 0 || cz < 0 || cx >= w.W || cz >= w.H) return true;
  return w.tiles[cz * w.W + cx] !== T.FLOOR;
}
export const isSolid = (w, x, z) => solidCell(w, Math.floor(x), Math.floor(z));

// Sichtlinie auf dem Raster
export function los(w, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const n = Math.ceil(Math.hypot(dx, dz) / 0.35);
  for (let i = 1; i < n; i++) if (isSolid(w, x0 + (dx * i) / n, z0 + (dz * i) / n)) return false;
  return true;
}

// Wegdistanz (in Feldern) von (x,z) zu jedem Feld; -1 = nicht erreichbar
export function flowField(w, x, z, out) {
  const N = w.W * w.H;
  const f = out && out.length === N ? out : new Int16Array(N);
  f.fill(-1);
  const sx = Math.floor(x);
  const sz = Math.floor(z);
  if (solidCell(w, sx, sz)) return f;
  const q = new Int32Array(N);
  let h = 0, t = 0;
  q[t++] = sz * w.W + sx;
  f[q[0]] = 0;
  while (h < t) {
    const c = q[h++];
    const cx = c % w.W;
    const cz = (c / w.W) | 0;
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (solidCell(w, nx, nz)) continue;
      if (dx && dz && (solidCell(w, cx + dx, cz) || solidCell(w, cx, cz + dz))) continue;
      const ni = nz * w.W + nx;
      if (f[ni] !== -1) continue;
      f[ni] = f[c] + 1;
      q[t++] = ni;
    }
  }
  return f;
}

// Nächstes Feld Richtung Ziel (kleinster Wert im flowField)
export function bestStep(w, f, x, z) {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const cur = cx >= 0 && cz >= 0 && cx < w.W && cz < w.H ? f[cz * w.W + cx] : -1;
  if (cur <= 0) return null;
  let best = null, bv = cur;
  for (const [dx, dz] of DIRS) {
    const nx = cx + dx;
    const nz = cz + dz;
    if (solidCell(w, nx, nz)) continue;
    if (dx && dz && (solidCell(w, cx + dx, cz) || solidCell(w, cx, cz + dz))) continue;
    const v = f[nz * w.W + nx];
    if (v >= 0 && v < bv) { bv = v; best = { x: nx + 0.5, z: nz + 0.5 }; }
  }
  return best;
}

export function flowAt(w, f, x, z) {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= w.W || cz >= w.H) return -1;
  return f[cz * w.W + cx];
}

const hash = (x, z) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function carve(w, x0, z0, x1, z1) {
  for (let z = Math.max(1, z0); z <= Math.min(w.H - 2, z1); z++) {
    for (let x = Math.max(1, x0); x <= Math.min(w.W - 2, x1); x++) w.tiles[z * w.W + x] = T.FLOOR;
  }
}

// ---------------------------------------------------------------- Dungeon
export function generateDungeon(rng) {
  const W = 64, H = 64;
  const w = makeWorld('dungeon', W, H);
  const rooms = [];
  for (let tries = 0; tries < 900 && rooms.length < 9; tries++) {
    const rw = 7 + Math.floor(rng() * 6);
    const rh = 7 + Math.floor(rng() * 5);
    const rx = 2 + Math.floor(rng() * (W - rw - 4));
    const rz = 2 + Math.floor(rng() * (H - rh - 4));
    if (rooms.some((r) => rx < r.x + r.w + 4 && rx + rw + 4 > r.x && rz < r.z + r.h + 4 && rz + rh + 4 > r.z)) continue;
    rooms.push({ x: rx, z: rz, w: rw, h: rh, cx: rx + (rw >> 1), cz: rz + (rh >> 1) });
  }
  rooms.sort((a, b) => a.cx + a.cz - (b.cx + b.cz));
  for (const r of rooms) carve(w, r.x, r.z, r.x + r.w - 1, r.z + r.h - 1);
  // Gänge (3 Felder breit): erst waagerecht, dann senkrecht
  for (let i = 0; i < rooms.length - 1; i++) {
    const a = rooms[i];
    const b = rooms[i + 1];
    carve(w, Math.min(a.cx, b.cx), a.cz - 1, Math.max(a.cx, b.cx), a.cz + 1);
    carve(w, b.cx - 1, Math.min(a.cz, b.cz), b.cx + 1, Math.max(a.cz, b.cz));
  }
  w.rooms = rooms;

  // Säulen in größeren Räumen (nie auf den Achsen durch die Raummitte -> Gänge bleiben frei)
  rooms.forEach((r, idx) => {
    if (idx === 0) return;
    const n = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const px = r.x + 2 + Math.floor(rng() * (r.w - 4));
      const pz = r.z + 2 + Math.floor(rng() * (r.h - 4));
      if (Math.abs(px - r.cx) <= 1 || Math.abs(pz - r.cz) <= 1) continue;
      if (w.tiles[pz * W + px] !== T.FLOOR) continue;
      w.tiles[pz * W + px] = T.SOLID;
      w.props.push({ kind: 'pillar', x: px, z: pz });
    }
  });

  // Start: Rückportal im ersten Raum
  const s = rooms[0];
  w.spawn = { x: s.cx + 0.5, z: s.z + 4.6 }; // weit genug vom Rückportal entfernt
  w.portals.push({ x: s.cx + 0.5, z: s.z + 1.3, to: 'village', label: 'Zurück ins Dorf' });

  // Gegnergruppen in allen anderen Räumen
  const last = rooms.length - 1;
  rooms.forEach((r, idx) => {
    if (idx === 0) return;
    const n = 2 + Math.min(idx, 4) + (rng() < 0.4 ? 1 : 0) + (idx === last ? 3 : 0);
    for (let k = 0; k < n; k++) {
      let x = 0, z = 0, tries = 0;
      do {
        x = r.x + 1.5 + rng() * (r.w - 3);
        z = r.z + 1.5 + rng() * (r.h - 3);
        tries++;
      } while (tries < 20 && (isSolid(w, x, z) || w.props.some((p) => Math.hypot(p.x + 0.5 - x, p.z + 0.5 - z) < 1.6)));
      const kr = rng(); // 30 % Schütze, 25 % Brecher, Rest Läufer
      w.enemySpawns.push({ kind: kr < 0.3 ? 'spuckpflanze' : kr < 0.55 ? 'brute' : 'wurzling', x, z, room: idx });
    }
  });

  // ---- Dungeon-Inhalt: Mini-Boss, Endboss, Rätselraum, Truhen, Fallen, Geheimraum ----
  const n = rooms.length;
  const room = (i) => rooms[i];
  if (n >= 4) {
    const br = room(last);
    w.bossSpawn = { x: br.cx + 0.5, z: br.cz + 0.5, room: last };
    let mini = Math.max(2, Math.floor(last * 0.6));
    if (mini >= last) mini = last - 1;
    const mr = room(mini);
    w.miniSpawn = { x: mr.cx + 0.5, z: mr.cz + 0.5, room: mini };
    let puz = 1;
    if (puz === mini) puz = 2;
    const pr = room(puz);
    // drei Feuerschalen in den Ecken, verschlossene Truhe an der vierten Seite
    w.braziers = [
      { id: 'b0', x: pr.x + 1.5, z: pr.z + 1.5, room: puz },
      { id: 'b1', x: pr.x + pr.w - 1.5, z: pr.z + 1.5, room: puz },
      { id: 'b2', x: pr.x + 1.5, z: pr.z + pr.h - 1.5, room: puz },
    ];
    w.chests.push({ id: 'c_puz', x: pr.x + pr.w - 1.5, z: pr.z + pr.h - 1.5, room: puz, kind: 'locked' });
    // normale Truhen
    for (let i = 1; i < last; i++) {
      if (i === puz || i === mini || rng() > 0.5) continue;
      const r = room(i);
      w.chests.push({ id: 'c' + i, x: r.x + r.w - 1.5, z: r.z + 1.5, room: i, kind: 'normal' });
    }
    // Stachelfallen in Räumen ab Index 2 (abseits der Mittelachsen, sonst blockieren sie Gänge nicht – sie schaden nur)
    for (let i = 2; i < last; i++) {
      if (rng() > 0.7) continue;
      const r = room(i);
      for (let k = 0; k < 3 + Math.floor(rng() * 3); k++) {
        const tx = Math.floor(r.x + 1 + rng() * (r.w - 2)) + 0.5;
        const tz = Math.floor(r.z + 1 + rng() * (r.h - 2)) + 0.5;
        if (isSolid(w, tx, tz) || w.props.some((p) => Math.hypot(p.x + 0.5 - tx, p.z + 0.5 - tz) < 1.2)) continue;
        w.traps.push({ id: 't' + i + '_' + k, x: tx, z: tz, ph: rng() * 3 });
      }
    }
    // Geheimraum hinter rissiger Wand (nördlich oder südlich eines Raums)
    const dirs = [-1, 1];
    outer:
    for (let i = 2; i < n; i++) {
      if (i === puz) continue;
      const r = room(i);
      for (const d of dirs) {
        const gz = d < 0 ? r.z - 1 : r.z + r.h;
        const gx = r.x + 2;
        const z0 = d < 0 ? gz - 3 : gz + 1;
        const za = d < 0 ? z0 - 1 : gz;
        const zb = d < 0 ? gz : z0 + 3;
        let free = true;
        for (let zz = za; zz <= zb && free; zz++) {
          for (let xx = gx - 2; xx <= gx + 3; xx++) {
            if (xx < 1 || zz < 1 || xx >= W - 1 || zz >= H - 1 || w.tiles[zz * W + xx] !== T.VOID) { free = false; break; }
          }
        }
        if (!free) continue;
        carve(w, gx - 1, z0, gx + 2, z0 + 2);
        // Die Lücke ist 2 Felder breit (der Schleim ist 1,4 breit und passt sonst nicht durch)
        w.secret = { gx, gz, gw: 2, broken: false, room: i };
        w.props.push({ kind: 'crack', x: gx, z: gz }, { kind: 'crack', x: gx + 1, z: gz });
        w.chests.push({ id: 'c_sec', x: gx + 1, z: z0 + 1.5, room: i, kind: 'secret' });
        break outer;
      }
    }
  }
  return w;
}

// ---------------------------------------------------------------- Dorf
function genVillageCore(rng) {
  const W = 44, H = 44;
  const w = makeWorld('village', W, H);
  const cx = 22, cz = 22;
  for (let z = 0; z < H; z++) {
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - cx) / 19;
      const dz = (z + 0.5 - cz) / 17.5;
      const ang = Math.atan2(dz, dx);
      const rim = 0.94 + 0.07 * Math.sin(ang * 3 + 1.3) + 0.04 * Math.sin(ang * 7 + 0.4);
      if (dx * dx + dz * dz <= rim * rim) w.tiles[z * W + x] = T.FLOOR;
    }
  }
  const building = (name, x0, z0, bw, bd, h, wall, roof, door, extra = {}) => {
    carve(w, x0, z0, x0 + bw - 1, z0 + bd - 1);
    for (let z = z0; z < z0 + bd; z++) for (let x = x0; x < x0 + bw; x++) w.tiles[z * W + x] = T.SOLID;
    w.props.push({ kind: 'building', name, x0, z0, w: bw, d: bd, h, wall, roof, door, ...extra });
  };
  building('Schmiede', 8, 17, 6, 5, 3, 0x7a7770, 0x5a4a44, 'e');
  building('Händler', 30, 17, 6, 5, 3, 0x9a7a52, 0xa0503c, 'w');
  building('Magierturm', 9, 8, 4, 4, 7, 0x7a7488, 0x4a4468, 's', { crystal: true });
  building('Abenteurergilde', 30, 8, 6, 5, 4, 0x8a6a48, 0x3f6b5a, 's');
  building('Taverne', 17, 31, 10, 6, 3, 0x9a7a52, 0x8a4a38, 'n');

  // Brunnen auf dem Platz
  for (let z = 21; z <= 22; z++) for (let x = 21; x <= 22; x++) w.tiles[z * W + x] = T.SOLID;
  w.props.push({ kind: 'fountain', x: 22, z: 22 });

  w.spawn = { x: 22, z: 26.5 };
  w.portals.push({ x: 22, z: 9.2, to: 'dungeon', label: 'Dungeon betreten' });

  w.npcs = [
    { id: 'schmied', name: 'Brunhild', role: 'Schmiedin', x: 15.2, z: 19.5, color: 0x6a5a4a, accent: 0x3a3a3a, lines: ['Die Esse glüht. Bald kannst du hier Waffen und Rüstung verbessern.', 'Bring mir Beute aus den Dungeons, dann schmiede ich dir etwas Ordentliches.'] },
    { id: 'haendler', name: 'Kasimir', role: 'Händler', x: 28.6, z: 19.5, color: 0x8a5a3a, accent: 0xb89a4a, lines: ['Frische Ware! Das Sortiment wächst mit dem Dorf.', 'Gold zählt hier mehr als Worte, kleiner Schleim.'] },
    { id: 'magierin', name: 'Elowen', role: 'Magierin', x: 11, z: 13.6, color: 0x4a4468, accent: 0x7a6aa8, lines: ['Jede Schleimfarbe trägt ihre eigene Magie. Deine ist das Feuer.', 'Im Turm lernst du bald neue Fähigkeiten.'] },
    { id: 'gilde', name: 'Torvald', role: 'Gildenmeister', x: 33, z: 14.6, color: 0x3f6b5a, accent: 0xc9b070, lines: ['Aufträge und Herausforderungen gibt es hier bald.', 'Der Dungeon wandelt sein Gesicht jede Stunde. Sei vorbereitet.'] },
    { id: 'wirt', name: 'Hilda', role: 'Wirtin', x: 22, z: 29.4, color: 0x8a4a38, accent: 0xe0d0b0, lines: ['Setz dich! In der Taverne treffen sich bald alle Abenteurer.', 'Gemeinsam kommt man weiter, auch als Schleim.'] },
    { id: 'wache', name: 'Gorm', role: 'Portalwächter', x: 25.2, z: 10.8, color: 0x5a6068, accent: 0xa0a8b0, lines: ['Das Portal führt in die Tiefe. Drück E davor.', 'Räume und Gänge voller Gegner. Rolle ausweichen, Feuer werfen, dann wiederkommen.'] },
  ];

  // Bäume am Rand und Blumen
  let placed = 0;
  for (let tries = 0; tries < 400 && placed < 16; tries++) {
    const x = 2 + Math.floor(rng() * (W - 4));
    const z = 2 + Math.floor(rng() * (H - 4));
    const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
    if (d < 10 || w.tiles[z * W + x] !== T.FLOOR) continue;
    let ok = true;
    for (let dz = -2; dz <= 2 && ok; dz++) for (let dx = -2; dx <= 2; dx++) {
      const t = w.tiles[(z + dz) * W + x + dx];
      if (t === T.SOLID) { ok = false; break; }
    }
    if (!ok || w.npcs.some((n) => Math.hypot(n.x - x, n.z - z) < 3) || Math.hypot(x - 22, z - 9) < 4 || Math.hypot(x - 22, z - 26) < 4) continue;
    w.tiles[z * W + x] = T.SOLID;
    w.props.push({ kind: 'tree', x, z, r: 0.9 + rng() * 0.5 });
    placed++;
  }
  for (let i = 0; i < 40; i++) {
    const x = 1 + Math.floor(rng() * (W - 2));
    const z = 1 + Math.floor(rng() * (H - 2));
    if (w.tiles[z * W + x] !== T.FLOOR) continue;
    w.props.push({ kind: 'flower', x: x + 0.2 + rng() * 0.6, z: z + 0.2 + rng() * 0.6, color: [0xd9c25a, 0xe0e0d0, 0xc46a5a, 0x9a7ac0][i % 4] });
  }
  return w;
}

// Dorfinsel: Kern (44x44) wird in eine größere Welt (54x54) gesetzt, die Insel bekommt einen breiteren Rand mit Bäumen und Blumen
export function generateVillage(rng) {
  const core = genVillageCore(rng);
  const O = 5, W = 54, H = 54, cx = 27, cz = 27;
  const w = makeWorld('village', W, H);
  for (let z = 0; z < core.H; z++) for (let x = 0; x < core.W; x++) w.tiles[(z + O) * W + x + O] = core.tiles[z * core.W + x];
  for (let z = 0; z < H; z++) {
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - cx) / 23.5, dz = (z + 0.5 - cz) / 21.5;
      const ang = Math.atan2(dz, dx);
      const rim = 0.95 + 0.06 * Math.sin(ang * 3 + 0.7) + 0.035 * Math.sin(ang * 7 + 1.9);
      if (dx * dx + dz * dz <= rim * rim && w.tiles[z * W + x] === T.VOID) w.tiles[z * W + x] = T.FLOOR;
    }
  }
  for (const p of core.props) { if (p.x0 != null) { p.x0 += O; p.z0 += O; } else { p.x += O; p.z += O; } w.props.push(p); }
  for (const n of core.npcs) { n.x += O; n.z += O; w.npcs.push(n); }
  for (const pt of core.portals) { pt.x += O; pt.z += O; w.portals.push(pt); }
  w.spawn = { x: core.spawn.x + O, z: core.spawn.z + O };
  // zusätzliche Bäume und Blumen im neuen Außenring
  let placed = 0;
  for (let tries = 0; tries < 600 && placed < 14; tries++) {
    const x = 2 + Math.floor(rng() * (W - 4)), z = 2 + Math.floor(rng() * (H - 4));
    const inCore = x >= O && x < O + core.W && z >= O && z < O + core.H && Math.hypot(x + 0.5 - cx, z + 0.5 - cz) < 19;
    if (inCore || w.tiles[z * W + x] !== T.FLOOR) continue;
    let ok = true;
    for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) if (w.tiles[(z + dz) * W + x + dx] === T.SOLID) { ok = false; break; }
    if (!ok) continue;
    w.tiles[z * W + x] = T.SOLID;
    w.props.push({ kind: 'tree', x, z, r: 0.9 + rng() * 0.5 });
    placed++;
  }
  for (let i = 0; i < 30; i++) {
    const x = 1 + Math.floor(rng() * (W - 2)), z = 1 + Math.floor(rng() * (H - 2));
    if (w.tiles[z * W + x] !== T.FLOOR) continue;
    w.props.push({ kind: 'flower', x: x + 0.2 + rng() * 0.6, z: z + 0.2 + rng() * 0.6, color: [0xd9c25a, 0xe0e0d0, 0xc46a5a, 0x9a7ac0][i % 4] });
  }
  return w;
}

// Offene Testwelt (für Unit-Tests)
export function openWorld(W = 40, H = 40) {
  const w = makeWorld('dungeon', W, H);
  for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) w.tiles[z * W + x] = T.FLOOR;
  w.spawn = { x: W / 2, z: H / 2 };
  return w;
}

export { hash };
