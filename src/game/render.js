// Darstellung mit Three.js: isometrische Kamera, Voxel-Welt, glibberiger Schleim.
// Liest nur den Simulationszustand, verändert ihn nie.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CFG } from './sim.js';

const SLIME_BODY = 0xc4503a; // Feuerschleim (erste Farbe)
const SLIME_CORE = 0xe08a3c;

const hash = (x, z) => {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const shade = (hex, f) => new THREE.Color(hex).multiplyScalar(f).getHex();

export function createRenderer(parent) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, -80, 160);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x3a3a3a, 0.85);
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(-10, 24, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 70;
  sun.shadow.bias = -0.0004;
  scene.add(hemi, sun);

  // ---------- gemeinsame Ressourcen ----------
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const matCache = new Map();
  const std = (color) => {
    if (!matCache.has(color)) matCache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    return matCache.get(color);
  };
  const basic = (color) => new THREE.MeshBasicMaterial({ color });
  const part = (g, w, h, d, color, x, y, z, cast = true) => {
    const m = new THREE.Mesh(unitBox, std(color));
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = cast;
    g.add(m);
    return m;
  };

  // ---------- Schleim ----------
  const slime = new THREE.Group();
  const pivot = new THREE.Group();
  slime.add(pivot);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: SLIME_BODY, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08,
    transparent: true, opacity: 0.9, emissive: 0x000000,
  });
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.3, 1.15, 1.3, 5, 0.4), bodyMat);
  body.castShadow = true;
  const core = new THREE.Mesh(
    new RoundedBoxGeometry(0.6, 0.55, 0.6, 3, 0.18),
    new THREE.MeshStandardMaterial({ color: SLIME_CORE, roughness: 0.4, emissive: 0x6a2a10, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 }),
  );
  core.position.y = -0.1;
  pivot.add(body, core);
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(sx * 0.3, 0.12, 0.62);
    const white = new THREE.Mesh(unitBox, std(0xf4efe2));
    white.scale.set(0.27, 0.32, 0.1);
    const pupil = new THREE.Mesh(unitBox, std(0x1b1b1b));
    pupil.scale.set(0.13, 0.18, 0.06);
    pupil.position.z = 0.06;
    eye.add(white, pupil);
    pivot.add(eye);
    eyes.push(eye);
  }
  // heller Ring unter dem Schleim: bleibt auf jedem Untergrund erkennbar
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0xf4e9d0, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.03;
  scene.add(marker);
  scene.add(slime);
  const spring = { sy: 1, v: 0 };
  let hopPhase = 0;
  let blinkT = 2;
  let flash = 0;
  let shake = 0;

  // ---------- Gegner-Modelle (Voxel) ----------
  function makeEnemy(e, theme) {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    if (e.kind === 'spitter') {
      part(inner, 0.35, 1.0, 0.35, theme.leaf, 0, 0.5, 0);
      part(inner, 0.9, 0.7, 0.9, theme.enemy2, 0, 1.25, 0);
      part(inner, 0.5, 0.25, 0.1, 0x2a1a16, 0, 1.1, 0.46);
      part(inner, 0.18, 0.18, 0.1, 0xf4efe2, -0.25, 1.45, 0.46);
      part(inner, 0.18, 0.18, 0.1, 0xf4efe2, 0.25, 1.45, 0.46);
    } else {
      part(inner, 0.95, 0.6, 0.95, theme.enemy, 0, 0.55, 0);
      part(inner, 0.75, 0.3, 0.75, theme.leaf, 0, 0.98, 0);
      part(inner, 0.2, 0.3, 0.2, shade(theme.enemy, 0.7), -0.32, 0.15, -0.3);
      part(inner, 0.2, 0.3, 0.2, shade(theme.enemy, 0.7), 0.32, 0.15, -0.3);
      part(inner, 0.2, 0.3, 0.2, shade(theme.enemy, 0.7), -0.32, 0.15, 0.3);
      part(inner, 0.2, 0.3, 0.2, shade(theme.enemy, 0.7), 0.32, 0.15, 0.3);
      part(inner, 0.17, 0.17, 0.1, 0xf4efe2, -0.22, 0.65, 0.48);
      part(inner, 0.17, 0.17, 0.1, 0xf4efe2, 0.22, 0.65, 0.48);
    }
    const flashM = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
    flashM.scale.set(1.05, e.kind === 'spitter' ? 1.9 : 1.2, 1.05);
    flashM.position.y = e.kind === 'spitter' ? 0.95 : 0.6;
    flashM.visible = false;
    inner.add(flashM);
    const bar = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xd9604c }));
    bar.position.y = e.kind === 'spitter' ? 2.15 : 1.6;
    bar.scale.set(0.9, 0.09, 0.09);
    bar.visible = false;
    g.add(bar);
    g.userData = { inner, flashM, bar, kind: e.kind };
    return g;
  }

  // ---------- Partikel ----------
  const MAXP = 600;
  const pm = new THREE.InstancedMesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAXP);
  pm.frustumCulled = false;
  pm.count = 0;
  for (let i = 0; i < MAXP; i++) pm.setColorAt(i, new THREE.Color(0xffffff));
  scene.add(pm);
  let parts = [];
  const tmpM = new THREE.Matrix4();
  const tmpC = new THREE.Color();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  function spark(x, y, z, vx, vy, vz, color, size, life, grav = 9) {
    if (parts.length < MAXP) parts.push({ x, y, z, vx, vy, vz, color, size, life, max: life, grav });
  }
  function burst(x, z, n, colors, speed, up, size, life, y = 0.4) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.6);
      spark(x, y, z, Math.cos(a) * sp, up * (0.5 + Math.random()), Math.sin(a) * sp, colors[(Math.random() * colors.length) | 0], size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6));
    }
  }

  // ---------- Welt ----------
  let env = null;
  const enemies = new Map();
  const shots = new Map();
  const eshots = new Map();
  const loot = new Map();
  const rings = [];
  const camTarget = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  let theme = null;

  function addVox(list, x, y, z, sx, sy, sz, color) {
    list.push({ x, y, z, sx, sy, sz, color });
  }

  function buildEnv(state) {
    const t = state.theme;
    const H = state.half;
    const L = [];
    for (let x = -H; x < H; x++) {
      for (let z = -H; z < H; z++) {
        const k = hash(x, z);
        let c = shade(t.ground, 0.86 + k * 0.26);
        if ((x + z) % 2 === 0) c = shade(c, 0.96);
        addVox(L, x + 0.5, -0.5, z + 0.5, 1, 1, 1, c);
      }
    }
    // Mauer
    for (let i = -H - 1; i <= H; i++) {
      for (const [x, z] of [[i + 0.5, -H - 0.5], [i + 0.5, H + 0.5], [-H - 0.5, i + 0.5], [H + 0.5, i + 0.5]]) {
        const k = hash(x * 3, z * 5);
        addVox(L, x, 0.5, z, 1, 1, 1, shade(t.wall, 0.85 + k * 0.3));
        addVox(L, x, 1.5, z, 1, 1, 1, shade(t.wall, 0.8 + k * 0.3));
        if (k > 0.45) addVox(L, x, 2.5, z, 1, 1, 1, shade(t.wall, 0.9 + k * 0.2));
      }
    }
    // Schwebende Insel: Unterbau verjüngt sich
    for (let d = 1; d <= 5; d++) {
      const size = 2 * H - d * 4;
      if (size <= 2) break;
      addVox(L, 0, -0.5 - d, 0, size, 1, size, shade(t.island, 1 - d * 0.06));
    }
    // Deko / Hindernisse
    for (const o of state.obstacles) {
      const s = o.r / 1.2;
      if (o.kind === 0) {
        addVox(L, o.x, 1.5 * s, o.z, 0.8 * s, 3 * s, 0.8 * s, t.trunk);
        addVox(L, o.x, 3.4 * s, o.z, 2.6 * s, 1.2 * s, 2.6 * s, t.leaf);
        addVox(L, o.x, 4.4 * s, o.z, 1.6 * s, 1.0 * s, 1.6 * s, shade(t.leaf, 1.15));
      } else if (o.kind === 1) {
        addVox(L, o.x, 0.5 * s, o.z, 2.0 * s, 1.0 * s, 1.7 * s, t.rock);
        addVox(L, o.x + 0.2 * s, 1.35 * s, o.z - 0.1 * s, 1.3 * s, 0.8 * s, 1.2 * s, shade(t.rock, 1.12));
        addVox(L, o.x - 0.7 * s, 0.3 * s, o.z + 0.6 * s, 0.7 * s, 0.6 * s, 0.7 * s, shade(t.rock, 0.9));
      } else {
        addVox(L, o.x, 0.3 * s, o.z, 1.7 * s, 0.6 * s, 1.7 * s, shade(t.rock, 0.9));
        addVox(L, o.x, 2.1 * s, o.z, 1.1 * s, 3.0 * s, 1.1 * s, t.rock);
        addVox(L, o.x, 3.85 * s, o.z, 1.5 * s, 0.5 * s, 1.5 * s, shade(t.rock, 1.1));
        addVox(L, o.x + 0.4 * s, 1.0 * s, o.z + 0.4 * s, 0.4 * s, 0.9 * s, 0.4 * s, t.leaf);
      }
    }
    const mesh = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ roughness: 0.95 }), L.length);
    const c = new THREE.Color();
    L.forEach((v, i) => {
      tmpM.compose(tmpP.set(v.x, v.y, v.z), quat, tmpS.set(v.sx, v.sy, v.sz));
      mesh.setMatrixAt(i, tmpM);
      mesh.setColorAt(i, c.setHex(v.color));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  function setTheme(state) {
    theme = state.theme;
    if (env) { scene.remove(env); env.material.dispose(); env.dispose(); }
    env = buildEnv(state);
    scene.add(env);
    scene.background = new THREE.Color(theme.sky);
    hemi.color.setHex(theme.light);
    sun.color.setHex(theme.light);
    for (const m of [enemies, shots, eshots, loot]) {
      for (const o of m.values()) scene.remove(o);
      m.clear();
    }
  }

  function sync(map, list, make, update) {
    const seen = new Set();
    for (const o of list) {
      let m = map.get(o.id);
      if (!m) { m = make(o); scene.add(m); map.set(o.id, m); }
      update(m, o);
      seen.add(o.id);
    }
    for (const [id, m] of map) {
      if (!seen.has(id)) { scene.remove(m); map.delete(id); }
    }
  }

  const fireGeo = new THREE.IcosahedronGeometry(0.3, 1);
  const fireGlow = new THREE.IcosahedronGeometry(0.46, 1);
  const makeFire = () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(fireGeo, basic(0xf0a040)));
    g.add(new THREE.Mesh(fireGlow, new THREE.MeshBasicMaterial({ color: 0xd9573a, transparent: true, opacity: 0.5 })));
    return g;
  };
  const makeSeed = () => {
    const g = new THREE.Group();
    part(g, 0.28, 0.28, 0.28, 0x4a7a3a, 0, 0, 0);
    return g;
  };
  const gemGeo = new THREE.OctahedronGeometry(0.26);
  const gemMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.4, roughness: 0.35 });
  const ringGeo = new THREE.RingGeometry(0.92, 1, 48);

  function resize() {
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    const pr = renderer.getPixelRatio();
    const c = renderer.domElement;
    if (c.width !== Math.floor(w * pr) || c.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h);
      const aspect = w / h;
      let v = 10.5; // halbe Bildhöhe in Welteinheiten
      if (aspect * v < 11) v = 11 / aspect;
      camera.left = -v * aspect;
      camera.right = v * aspect;
      camera.top = v;
      camera.bottom = -v;
      camera.updateProjectionMatrix();
    }
  }

  function handleEvent(ev, p) {
    switch (ev.type) {
      case 'roll': spring.sy = 0.55; spring.v = 0; burst(p.x, p.z, 8, [0xe9c9a0, 0xb89a74], 2.5, 1.5, 0.12, 0.5, 0.1); break;
      case 'swing': {
        spring.v += 6;
        for (let i = 0; i < 10; i++) {
          const a = Math.atan2(ev.dx, ev.dz) + (Math.random() - 0.5) * 1.8;
          spark(ev.x + Math.sin(a) * 1.4, 0.7, ev.z + Math.cos(a) * 1.4, Math.sin(a) * 3, 1.5, Math.cos(a) * 3, [0xf0a040, 0xd9573a][i % 2], 0.14, 0.3, 4);
        }
        break;
      }
      case 'slam': {
        spring.sy = 0.5; spring.v = 0; shake = Math.max(shake, 0.3);
        const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xf0c890, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
        r.rotation.x = -Math.PI / 2;
        r.position.set(ev.x, 0.06, ev.z);
        r.userData = { life: 0.35, max: ev.r };
        scene.add(r);
        rings.push(r);
        burst(ev.x, ev.z, 26, [0xb89a74, 0x8a7a60, 0xf0a040], 5, 3, 0.16, 0.6, 0.15);
        break;
      }
      case 'fire': spring.v -= 4; break;
      case 'explode':
        shake = Math.max(shake, 0.12);
        burst(ev.x, ev.z, 28, [0xf0a040, 0xd9573a, 0x8a3a24, 0x3a2a24], 4.5, 4, 0.2, 0.55, 0.5);
        break;
      case 'hit': burst(ev.x, ev.z, 6, [0xf4efe2, 0xf0a040], 3, 2, 0.1, 0.3, 0.7); break;
      case 'kill': burst(ev.x, ev.z, 18, [theme.enemy, theme.leaf, 0x2a1a16], 3.5, 3.5, 0.18, 0.6, 0.5); break;
      case 'pickup': burst(ev.x, ev.z, 5, [0xd9a441, 0xf0d070], 2, 3, 0.08, 0.4, 0.5); break;
      case 'hurt': spring.sy = 1.4; spring.v = 0; flash = 1; shake = Math.max(shake, 0.25); break;
      case 'death': burst(p.x, p.z, 30, [SLIME_BODY, SLIME_CORE], 4, 4, 0.2, 0.9, 0.5); break;
      default: break;
    }
  }

  function render(state, dt) {
    resize();
    const p = state.player;
    const t = state.time;
    const speed = Math.hypot(p.vx, p.vz);

    for (const ev of state.events) handleEvent(ev, p);
    state.events.length = 0;

    // Schleim: Feder-Verformung (Squash & Stretch), Hüpfen beim Laufen
    const moving = speed > 0.6 && p.rollT <= 0;
    const prevHop = Math.floor(hopPhase / Math.PI);
    if (moving) hopPhase += speed * dt * 2.6;
    if (Math.floor(hopPhase / Math.PI) !== prevHop) { spring.v -= 5; burst(p.x, p.z, 2, [0xe9c9a0], 1.2, 0.8, 0.08, 0.3, 0.05); }
    const hopY = moving ? Math.abs(Math.sin(hopPhase)) * 0.3 * Math.min(speed / CFG.speed, 1) : 0;
    const target = 1 + (moving ? Math.min(speed * 0.008, 0.06) : 0) + Math.sin(t * 3) * 0.02;
    const sub = 3;
    for (let i = 0; i < sub; i++) {
      const h = Math.min(dt, 0.05) / sub;
      spring.v += (-140 * (spring.sy - target) - 9 * spring.v) * h;
      spring.sy += spring.v * h;
    }
    spring.sy = Math.max(0.35, Math.min(1.6, spring.sy));
    let sy = spring.sy;
    if (p.dead) sy = 0.25;
    const sxz = 1 / Math.sqrt(sy);
    pivot.scale.set(sxz, sy, sxz);
    pivot.position.y = 0.575 * sy + hopY;
    pivot.rotation.x = p.rollT > 0 ? (1 - p.rollT / CFG.rollTime) * Math.PI * 2 : 0;
    slime.position.set(p.x, 0, p.z);
    marker.position.set(p.x, 0.03, p.z);
    marker.visible = !p.dead;
    slime.rotation.y = Math.atan2(p.fx, p.fz);
    slime.visible = p.invuln <= 0 || p.rollT > 0 || Math.floor(t * 20) % 2 === 0;
    blinkT -= dt;
    const blink = blinkT < 0.12 ? 0.1 : 1;
    if (blinkT < 0) blinkT = 2 + Math.random() * 3;
    for (const e of eyes) e.scale.y = p.hp <= 2 && !p.dead ? 0.7 : blink;
    flash = Math.max(0, flash - dt * 4);
    bodyMat.emissive.setRGB(flash * 0.6, flash * 0.1, flash * 0.05);

    sync(enemies, state.enemies, (e) => makeEnemy(e, theme), (m, e) => {
      m.position.set(e.x, 0, e.z);
      m.rotation.y = Math.atan2(p.x - e.x, p.z - e.z);
      const bob = Math.abs(Math.sin(t * 6 + e.id));
      m.userData.inner.position.y = bob * 0.1;
      m.userData.inner.rotation.z = Math.sin(t * 5 + e.id) * 0.06;
      m.userData.flashM.visible = e.hitT > 0;
      const bar = m.userData.bar;
      bar.visible = e.hp < e.maxHp;
      bar.scale.x = 0.9 * Math.max(0, e.hp / e.maxHp);
      bar.rotation.y = -m.rotation.y + Math.PI / 4;
    });
    sync(shots, state.shots, makeFire, (m, s) => {
      m.position.set(s.x, 0.8, s.z);
      m.rotation.y = t * 8;
      spark(s.x, 0.8, s.z, (Math.random() - 0.5) * 0.8, 0.6, (Math.random() - 0.5) * 0.8, Math.random() < 0.5 ? 0xf0a040 : 0xd9573a, 0.14, 0.35, -1);
    });
    sync(eshots, state.eshots, makeSeed, (m, s) => { m.position.set(s.x, 0.7, s.z); m.rotation.y = t * 6; m.rotation.x = t * 4; });
    sync(
      loot,
      state.loot,
      () => { const m = new THREE.Mesh(gemGeo, gemMat); m.castShadow = true; return m; },
      (m, l) => { m.position.set(l.x, 0.45 + Math.sin(t * 4 + l.id) * 0.08, l.z); m.rotation.y = t * 2; },
    );

    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.userData.life -= dt;
      const k = 1 - Math.max(0, r.userData.life) / 0.35;
      r.scale.setScalar(0.3 + k * r.userData.max);
      r.material.opacity = 0.8 * (1 - k);
      if (r.userData.life <= 0) { scene.remove(r); r.material.dispose(); rings.splice(i, 1); }
    }

    // Partikel
    let n = 0;
    const next = [];
    for (const q of parts) {
      q.life -= dt;
      if (q.life <= 0) continue;
      q.vy -= q.grav * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.05 && q.grav > 0) { q.y = 0.05; q.vy *= -0.3; q.vx *= 0.7; q.vz *= 0.7; }
      const k = q.life / q.max;
      const sz = q.size * (0.3 + 0.7 * k);
      tmpM.compose(tmpP.set(q.x, q.y, q.z), quat, tmpS.set(sz, sz, sz));
      pm.setMatrixAt(n, tmpM);
      pm.setColorAt(n, tmpC.setHex(q.color));
      n++;
      next.push(q);
    }
    parts = next;
    pm.count = n;
    pm.instanceMatrix.needsUpdate = true;
    if (pm.instanceColor) pm.instanceColor.needsUpdate = true;

    // Isometrische Kamera folgt dem Spieler
    camTarget.lerp(tmpP.set(p.x, 0, p.z), 1 - Math.exp(-dt * 6));
    shake = Math.max(0, shake - dt * 1.2);
    const sx = (Math.random() - 0.5) * shake;
    const sz = (Math.random() - 0.5) * shake;
    camera.position.set(camTarget.x + 22 + sx, 22, camTarget.z + 22 + sz);
    camera.lookAt(camTarget.x + sx, 0, camTarget.z + sz);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  function screenToGround(nx, ny) {
    ray.setFromCamera({ x: nx, y: ny }, camera);
    return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  return { setTheme, render, screenToGround };
}
