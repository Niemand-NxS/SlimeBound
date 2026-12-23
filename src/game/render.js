// Darstellung mit Three.js: isometrische Kamera, Voxel-Welt, Voxel-Schleim.
// Liest nur den Simulationszustand, verändert ihn nie.
import { createOutline } from './outline.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG, trapState } from './sim.js';
import { T, hash } from './world.js';
import { RARITY, SLIMES, ENEMIES } from './data.js';
import { buildEnemyModel } from './enemymodels.js';

let SLIME_BODY = 0xf2461e; // Farbe wird je Schleimfarbe gesetzt (applySlime)
let SLIME_CORE = 0xffa21c;
// Sattere Farben (kräftig, aber nicht neon): Sättigung anheben, Helligkeit unangetastet
const vivid = (hex, k = 1.9) => {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  return c.setHSL(hsl.h, Math.min(0.85, hsl.s * k), hsl.l).getHex();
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
  const drawOutlined = createOutline(renderer, camera);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x5a5a5a, 1.25);
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 80;
  sun.shadow.bias = -0.0004;
  scene.add(hemi, sun, sun.target);

  // ---------- gemeinsame Ressourcen ----------
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  // ---------- 6x6-Texturen je Material ----------
  // Jedes Material hat zwei 6x6-Muster: Oberseite und Seite (Atlas 6x4 Zellen). Die Textur wird NICHT gestreckt: Ein Muster deckt immer
  // genau einen Voxel (Welt: 0,5 Einheiten, Modelle: 0,25) ab; kleinere Flächen schneiden es ab, größere wiederholen es.
  // Zugeordnet wird nach Material (Gras, Erde, Stein, Holz, Bretter, Dach, Laub, Wasser, Glas, Metall), nicht zufällig.
  // Zufällig ist nur die Drehung/Spiegelung, und nur bei Mustern, die keine Richtung haben (z. B. Gras-Oberseite, Erde, Laub).
  const TEXN = 6;
  const M = { gen: 0, grass: 1, dirt: 2, stone: 3, wood: 4, plank: 5, roof: 6, leaf: 7, water: 8, glass: 9, metal: 10 };
  const voxAtlas = (() => {
    const cv = document.createElement('canvas');
    cv.width = TEXN * 8; cv.height = TEXN * 4;
    const g = cv.getContext('2d');
    let seed = 20261219;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const n = (a) => (rnd() - 0.5) * a;
    const pat = (m, top, x, y, v = 0) => { // Helligkeit 0..1 (y zählt von unten nach oben), wird mit der Grundfarbe multipliziert; v = Variante
      const edge = x === 0 || y === 0 || x === 5 || y === 5;
      switch (m) {
        case M.grass:
          if (top) {
            if (v === 1) return 0.92 + n(0.06) - (rnd() < 0.1 ? 0.2 : 0) + (rnd() < 0.2 ? 0.07 : 0); // dichte helle Halme
            if (v === 2) return 0.88 + n(0.05) - (((x >> 1) + (y >> 1) * 3) % 4 === 0 ? 0.15 : 0); // dunkle Büschel
            if (v === 3) return 0.95 + n(0.04) - (rnd() < 0.06 ? 0.22 : 0) + ((x + y * 2) % 5 === 0 ? 0.04 : 0); // glatte Wiese mit Flecken
            return 0.9 + n(0.08) - (rnd() < 0.18 ? 0.16 : 0) + ((x * 3 + y * 5) % 7 === 0 ? 0.06 : 0);
          }
          return y >= 4 ? 0.98 - (rnd() < 0.35 ? 0.12 : 0) : 0.78 + n(0.06) - (rnd() < 0.12 ? 0.1 : 0);
        case M.dirt: return (top ? 0.88 : 0.82) + n(0.08) + (rnd() < (v ? 0.2 : 0.12) ? 0.1 : 0) - (rnd() < 0.12 ? 0.14 : 0) - (v && x === y ? 0.08 : 0);
        case M.stone:
          if (top) return 0.92 + n(0.04) - ((x + y * 2) % 7 === 0 && rnd() < 0.6 ? 0.15 : 0) - (x === 0 || y === 0 ? 0.06 : 0);
          return 0.92 + n(0.05) - (y % 3 === 0 || x === (y >= 3 ? 0 : 3) ? 0.18 : 0);
        case M.wood: {
          if (top) { const d = Math.min(x, y, 5 - x, 5 - y); return d % 2 === 0 ? 0.78 : 0.95; }
          return 0.92 + n(0.04) - (x % 3 === 1 ? 0.15 : 0) - (rnd() < 0.1 ? 0.1 : 0);
        }
        case M.plank:
          if (top) return 0.93 + n(0.03) - (x % 3 === 0 ? 0.12 : 0);
          return 0.94 + n(0.03) - (y % 3 === 0 ? 0.2 : 0) - (x === (y >= 3 ? 2 : 5) && y % 3 === 1 ? 0.1 : 0);
        case M.roof: {
          const row = y >> 1;
          return 0.93 + n(0.03) - (y % 2 === 0 ? 0.22 : 0) - (x === (row % 2 ? 1 : 4) && y % 2 === 1 ? 0.18 : 0);
        }
        case M.leaf: return 0.9 + n(0.07) - (((x >> 1) + (y >> 1) * (v ? 3 : 2)) % 3 === 0 ? 0.12 : 0) + (rnd() < 0.1 ? 0.08 : 0);
        case M.water: return 0.92 + n(0.02) + ((x + y) % 6 < 2 ? 0.06 : 0) - ((x + y) % 6 === 3 ? 0.06 : 0);
        case M.glass: return 0.96 - (edge ? 0.12 : 0) + (x === y ? 0.04 : 0);
        case M.metal: return 0.95 + n(0.02) - (x === 0 || y === 0 ? 0.06 : 0);
        default: return 0.93 + n(0.08);
      }
    };
    // Zellen 0-21: je Material Oberseite/Seite; 24-26: Gras-Oberseite V1-3, 27: Erde-Oberseite V1, 28/29: Laub oben/seitlich V1
    const cells = [];
    for (let m = 0; m <= 10; m++) { cells[m * 2] = [m, true, 0]; cells[m * 2 + 1] = [m, false, 0]; }
    cells[24] = [M.grass, true, 1]; cells[25] = [M.grass, true, 2]; cells[26] = [M.grass, true, 3];
    cells[27] = [M.dirt, true, 1]; cells[28] = [M.leaf, true, 1]; cells[29] = [M.leaf, false, 1];
    cells.forEach((cl, idx) => {
      if (!cl) return;
      const ox = (idx % 8) * TEXN, oy = (3 - Math.floor(idx / 8)) * TEXN;
      for (let y = 0; y < TEXN; y++) {
        for (let x = 0; x < TEXN; x++) {
          const c = Math.max(0, Math.min(255, Math.round(Math.min(1, pat(cl[0], cl[1], x, y, cl[2])) * 255)));
          g.fillStyle = `rgb(${c},${c},${c})`;
          g.fillRect(ox + x, oy + (TEXN - 1 - y), 1, 1);
        }
      }
    });
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  // Shader-Erweiterung: Texturkoordinaten aus der Größe des Objekts (Einheiten), nicht aus der Geometrie -> nie gestreckt
  function voxify(mat, unit) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.voxAtlas = { value: voxAtlas };
      sh.uniforms.voxUnit = { value: unit };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float vmat;\nvarying vec3 vVp;\nvarying vec3 vVn;\nvarying float vVs;\nvarying vec3 vVc;\nvarying float vInst;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mat4 vxm = modelMatrix;
          #ifdef USE_INSTANCING
            vxm = vxm * instanceMatrix;
          #endif
          vec3 vxs = vec3(length(vxm[0].xyz), length(vxm[1].xyz), length(vxm[2].xyz));
          vVp = (position + 0.5) * vxs;
          vVn = abs(normal);
          vVs = vmat;
          vVc = vec3(0.0); vInst = 0.0;
          #ifdef USE_INSTANCING
            vVc = vxm[3].xyz; vInst = 1.0;
          #endif`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D voxAtlas;\nuniform float voxUnit;\nvarying vec3 vVp;\nvarying vec3 vVn;\nvarying float vVs;\nvarying vec3 vVc;\nvarying float vInst;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec2 vuv = (vVn.x > vVn.y && vVn.x > vVn.z) ? vVp.zy : (vVn.y > vVn.z ? vVp.xz : vVp.xy);
            vuv /= voxUnit;
            vec2 tile = floor(vuv + 0.0001);
            if (vInst > 0.5) { // Instanzen (Welt): Kachel aus der Weltposition des Voxel-Mittelpunkts -> jedes Voxel hat eigene Variante/Drehung
              vec2 cc = (vVn.x > vVn.y && vVn.x > vVn.z) ? vVc.zy : (vVn.y > vVn.z ? vVc.xz : vVc.xy);
              tile = floor(cc / voxUnit);
            }
            float h2 = fract(sin(dot(tile, vec2(12.9898, 78.233)) + vVs * 3.7) * 43758.5453);
            bool isTop = vVn.y >= max(vVn.x, vVn.z);
            float mat = floor(vVs + 0.5);
            float idx = mat * 2.0 + (isTop ? 0.0 : 1.0);
            float h3 = fract(h2 * 91.7 + 0.37);
            if (mat == 1.0 && isTop) { float q = floor(h3 * 4.0); idx = q < 0.5 ? 2.0 : 23.0 + q; } // Gras: 4 Versionen
            else if (mat == 2.0 && isTop && h3 > 0.5) idx = 27.0;                                      // Erde: 2 Versionen
            else if (mat == 7.0 && h3 > 0.5) idx = isTop ? 28.0 : 29.0;                                // Laub: 2 Versionen
            vec2 f = clamp(fract(vuv), 0.001, 0.999);
            bool turnable = isTop ? (mat != 6.0 && mat != 9.0) : (mat == 0.0 || mat == 2.0 || mat == 7.0 || mat == 8.0 || mat == 10.0);
            if (turnable) { // richtungslose Muster: zufällig in 90°-Schritten drehen
              float r = floor(h2 * 4.0);
              if (r > 2.5) f = vec2(1.0 - f.y, f.x); else if (r > 1.5) f = 1.0 - f; else if (r > 0.5) f = vec2(f.y, 1.0 - f.x);
            } else if (h2 > 0.5) f.x = 1.0 - f.x; // Muster mit Richtung (Ziegel, Bretter, Schindeln): nur spiegeln
            vec2 tuv = (vec2(mod(idx, 8.0), floor(idx / 8.0)) + f) / vec2(8.0, 4.0);
            diffuseColor.rgb *= texture2D(voxAtlas, tuv).rgb;
          }`);
    };
    mat.customProgramCacheKey = () => 'vox';
    return mat;
  }

  // Kleine statische Objekte (Portal, Truhe, Feuerschale) aus Voxeln: ein zusammengefasstes Mesh mit Vertexfarben und Material-Textur
  const vmeshMats = new Map();
  function genCells(out, x0, x1, y0, y1, z0, z1, V, color, mat = 0) {
    const nx = Math.round((x1 - x0) / V), ny = Math.round((y1 - y0) / V), nz = Math.round((z1 - z0) / V);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      if (i > 0 && i < nx - 1 && j > 0 && j < ny - 1 && k > 0 && k < nz - 1) continue;
      out.push({ x: x0 + (i + 0.5) * V, y: y0 + (j + 0.5) * V, z: z0 + (k + 0.5) * V, color: typeof color === 'function' ? color(i, j, k) : color, mat });
    }
  }
  function voxMesh(cells, V) {
    const geos = cells.map((c) => {
      const g = new THREE.BoxGeometry(V, V, V);
      g.translate(c.x, c.y, c.z);
      const cnt = g.attributes.position.count, col = new THREE.Color(vivid(c.color)), ca = new Float32Array(cnt * 3), ma = new Float32Array(cnt).fill(c.mat || 0);
      for (let i = 0; i < cnt; i++) { ca[i * 3] = col.r; ca[i * 3 + 1] = col.g; ca[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      g.setAttribute('vmat', new THREE.BufferAttribute(ma, 1));
      return g;
    });
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    if (!vmeshMats.has(V)) vmeshMats.set(V, voxify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), V));
    const m = new THREE.Mesh(merged, vmeshMats.get(V));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  const jit = (c, i, j, k, a = 0.12) => shade(c, 1 + (((i * 7 + j * 13 + k * 5) % 5) - 2) * a / 2);
  const matCache = new Map();
  const std = (color) => {
    if (!matCache.has(color)) matCache.set(color, voxify(new THREE.MeshStandardMaterial({ color: vivid(color), roughness: 0.85 }), 0.25));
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

  // ---------- Würfel-Schleim ----------
  // Außen: durchsichtiger Gel-Würfel, der wabbelt, aber kantig bleibt (flache Flächen, scharfe Kanten).
  // Innen: ein kleiner, harter, kantiger Kern-Würfel, der nicht wabbelt.
  const BW = 1.3, BH = 1.2;
  const shellGeo = new THREE.BoxGeometry(BW, BH, BW, 4, 4, 4);
  const basePos = shellGeo.attributes.position.array.slice();
  const slime = new THREE.Group();
  const pivot = new THREE.Group();
  slime.add(pivot);
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: SLIME_BODY, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05,
    transparent: true, opacity: 0.58, depthWrite: true, flatShading: true, side: THREE.DoubleSide, emissive: 0x000000,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.castShadow = true;
  shell.frustumCulled = false;
  pivot.add(shell);
  const core = new THREE.Mesh(
    unitBox,
    voxify(new THREE.MeshStandardMaterial({ color: SLIME_CORE, roughness: 0.5, emissive: 0x6a2a10, emissiveIntensity: 0.8, flatShading: true }), 0.25),
  );
  core.scale.set(0.46, 0.46, 0.46);
  let slimeKey = 'rot';
  function applySlime(id) {
    if (id === slimeKey || !SLIMES[id]) return;
    slimeKey = id;
    SLIME_BODY = SLIMES[id].body; SLIME_CORE = SLIMES[id].core;
    shellMat.color.setHex(SLIME_BODY);
    core.material.color.setHex(SLIME_CORE);
    core.material.emissive.setHex(SLIME_BODY).multiplyScalar(0.3);
  }
  core.position.y = -0.05;
  core.castShadow = true;
  pivot.add(core);
  // Kosmetik: Hut als Voxel-Gruppe auf dem Schleim
  const hatG = new THREE.Group();
  hatG.position.y = BH / 2 - 0.02;
  pivot.add(hatG);
  let hatKey = null;
  function setHat(h) {
    if (h === hatKey) return;
    hatKey = h;
    hatG.clear();
    fillHat(hatG, h);
  }
  function fillHat(hatG, h) {
    if (h === 'krone') {
      part(hatG, 0.9, 0.14, 0.9, 0xf2b81a, 0, 0.07, 0);
      for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38], [0, 0]]) part(hatG, 0.14, 0.26, 0.14, 0xf2b81a, x, 0.27, z);
      part(hatG, 0.12, 0.12, 0.1, 0xd82a3a, 0, 0.1, 0.46);
    } else if (h === 'zylinder') {
      part(hatG, 1.0, 0.07, 1.0, 0x2a2a30, 0, 0.04, 0);
      part(hatG, 0.62, 0.55, 0.62, 0x34343c, 0, 0.32, 0);
      part(hatG, 0.64, 0.1, 0.64, 0xc0302a, 0, 0.14, 0);
    } else if (h === 'helm') {
      part(hatG, 0.95, 0.3, 0.95, 0x9aa0aa, 0, 0.15, 0);
      part(hatG, 0.2, 0.3, 0.2, 0xc8ced8, 0, 0.42, 0);
      part(hatG, 0.96, 0.08, 0.96, 0x6a707a, 0, 0.04, 0);
    }
  }
  const faceZ = BW / 2 + 0.03;
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(sx * 0.28, 0.12, faceZ);
    const white = new THREE.Mesh(unitBox, std(0xf4efe2));
    white.scale.set(0.22, 0.26, 0.06);
    const pupil = new THREE.Mesh(unitBox, std(0x1b1b1b));
    pupil.scale.set(0.11, 0.14, 0.05);
    pupil.position.z = 0.04;
    eye.add(white, pupil);
    pivot.add(eye);
    eyes.push(eye);
  }
  const mouth = new THREE.Mesh(unitBox, std(0x3a1a14));
  mouth.scale.set(0.22, 0.06, 0.05);
  mouth.position.set(0, -0.14, faceZ);
  pivot.add(mouth);
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.0, 4), new THREE.MeshBasicMaterial({ color: 0xf4e9d0, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  marker.rotation.x = -Math.PI / 2;
  marker.rotation.z = Math.PI / 4;
  scene.add(marker, slime);
  const spring = { sy: 1, v: 0 };
  let hopPhase = 0, blinkT = 2, flash = 0, shake = 0;
  const m4 = new THREE.Matrix4();
  const v3 = new THREE.Vector3();
  const v3s = new THREE.Vector3();
  const qI = new THREE.Quaternion();

  // ---------- Partikel ----------
  const MAXP = 700;
  const pm = new THREE.InstancedMesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAXP);
  pm.frustumCulled = false;
  pm.count = 0;
  for (let i = 0; i < MAXP; i++) pm.setColorAt(i, new THREE.Color(0xffffff));
  scene.add(pm);
  let parts = [];
  const tmpC = new THREE.Color();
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

  // ---------- Gegner (Voxel) ----------
  function makeEnemy(e, theme) {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const ranged = ENEMIES[e.kind] && ENEMIES[e.kind].ai === 'ranged';
    const mh = buildEnemyModel(e.kind, theme, part, shade, inner);
    if (mh) { /* eigenes Modell */ } else if (ranged) {
      part(inner, 0.35, 1.0, 0.35, theme.leaf, 0, 0.5, 0);
      part(inner, 0.9, 0.7, 0.9, theme.enemy2, 0, 1.25, 0);
      part(inner, 0.5, 0.25, 0.1, 0x2a1a16, 0, 1.1, 0.46);
      part(inner, 0.18, 0.18, 0.1, 0xf4efe2, -0.25, 1.45, 0.46);
      part(inner, 0.18, 0.18, 0.1, 0xf4efe2, 0.25, 1.45, 0.46);
    } else {
      part(inner, 0.95, 0.6, 0.95, theme.enemy, 0, 0.55, 0);
      part(inner, 0.75, 0.3, 0.75, theme.leaf, 0, 0.98, 0);
      for (const [lx, lz] of [[-0.32, -0.3], [0.32, -0.3], [-0.32, 0.3], [0.32, 0.3]]) part(inner, 0.2, 0.3, 0.2, shade(theme.enemy, 0.7), lx, 0.15, lz);
      part(inner, 0.17, 0.17, 0.1, 0xf4efe2, -0.22, 0.65, 0.48);
      part(inner, 0.17, 0.17, 0.1, 0xf4efe2, 0.22, 0.65, 0.48);
    }
    const dr = ENEMIES[e.kind] ? ENEMIES[e.kind].r : 0.55;
    if (!e.boss && e.r > dr * 1.1) { // Elite: größer, mit Goldkrone
      inner.scale.setScalar(e.r / dr);
      part(inner, 0.7, 0.14, 0.7, 0xe8b830, 0, 1.2, 0);
    }
    if (e.boss) {
      const sc = e.r / 0.55;
      inner.scale.setScalar(sc);
      part(inner, 0.14, 0.5, 0.14, 0xd8c070, -0.3, 1.45, 0);
      part(inner, 0.14, 0.7, 0.14, 0xd8c070, 0, 1.55, 0);
      part(inner, 0.14, 0.5, 0.14, 0xd8c070, 0.3, 1.45, 0);
      if (e.boss === 2) part(inner, 0.9, 0.12, 0.9, 0xe8b830, 0, 1.3, 0);
    }
    const flashM = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
    const hh = mh || (ranged ? 1.9 : 1.2);
    flashM.scale.set(1.15, hh, 1.15);
    flashM.position.y = hh / 2;
    flashM.visible = false;
    inner.add(flashM);
    const bar = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xd9604c }));
    bar.position.y = e.boss ? 1.6 * (e.r / 0.55) + 0.4 : (mh || (ranged ? 1.9 : 1.2)) + 0.3;
    bar.scale.set(0.9, 0.09, 0.09);
    bar.visible = false;
    g.add(bar);
    // Beine für den Laufzyklus: schmale Teile, die den Boden berühren (schwebende Wesen schweben stattdessen)
    const floaty = FLOATERS.has(e.kind);
    const legs = [];
    if (!floaty && !e.boss) inner.children.forEach((c) => { if (c !== flashM && c.scale.y >= c.scale.x && c.scale.x <= 0.45 && c.scale.y < 0.9 && c.position.y - c.scale.y / 2 < 0.1) legs.push({ m: c, x: c.position.x, y: c.position.y, z: c.position.z }); });
    g.userData = { inner, flashM, bar, legs, floaty, px: e.x, pz: e.z, mv: 0, ph: Math.random() * 6.28, age: 0, ind: e.id };
    return g;
  }
  const FLOATERS = new Set(['splitterschuetze', 'sandgeist', 'seelenfluesterer', 'spuckpflanze', 'runenkultist']);

  // ---------- NPCs (Voxel-Figuren) ----------
  function makeNpc(n) {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const skin = 0xe0b48a;
    // Gelenke als Gruppen (Drehpunkt an Hüfte/Schulter/Hals), damit sich Glieder wirklich bewegen
    const joint = (x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); inner.add(j); return j; };
    const legL = joint(-0.14, 0.5, 0), legR = joint(0.14, 0.5, 0);
    part(legL, 0.22, 0.5, 0.26, shade(n.color, 0.6), 0, -0.25, 0);
    part(legR, 0.22, 0.5, 0.26, shade(n.color, 0.6), 0, -0.25, 0);
    const body = joint(0, 0, 0);
    part(body, 0.62, 0.62, 0.38, n.color, 0, 0.8, 0);
    const armL = joint(-0.39, 1.08, 0), armR = joint(0.39, 1.08, 0);
    part(armL, 0.16, 0.55, 0.2, n.color, 0, -0.26, 0);
    part(armR, 0.16, 0.55, 0.2, n.color, 0, -0.26, 0);
    part(armL, 0.14, 0.12, 0.18, skin, 0, -0.56, 0); part(armR, 0.14, 0.12, 0.18, skin, 0, -0.56, 0);
    const head = joint(0, 1.1, 0);
    part(head, 0.5, 0.5, 0.5, skin, 0, 0.26, 0);
    part(head, 0.56, 0.18, 0.56, n.accent, 0, 0.56, 0);
    const eyeL = part(head, 0.1, 0.1, 0.06, 0x1b1b1b, -0.12, 0.3, 0.26), eyeR = part(head, 0.1, 0.1, 0.06, 0x1b1b1b, 0.12, 0.3, 0.26);
    if (n.id === 'magierin') part(head, 0.4, 0.5, 0.4, n.accent, 0, 0.85, 0);
    if (n.id === 'schmied') part(body, 0.5, 0.35, 0.06, 0x3a3a3a, 0, 0.75, 0.22);
    if (n.id === 'wache') part(armR, 0.08, 1.5, 0.08, 0x7a5a3a, 0.1, -0.35, 0.15);
    g.position.set(n.x, 0, n.z);
    g.userData = { inner, n, legL, legR, armL, armR, head, body, eyeL, eyeR, hx: n.x, hz: n.z, ph: Math.random() * 6, mv: 0, ang: Math.random() * 6.28, blink: 2 + Math.random() * 3, wave: 0 };
    return g;
  }

  // ---------- Portale ----------
  const portalPlaneGeo = new THREE.PlaneGeometry(2.4, 3);
  function makePortal(pt) {
    const g = new THREE.Group();
    const cells = [], V = 0.5, st = 0x8a8a80;
    genCells(cells, -2.5, 2.5, 0, 0.5, -1, 1, V, (i, j, k) => jit(0x6a6a60, i, j, k), M.stone); // Sockel
    for (const sg of [-1, 1]) genCells(cells, sg < 0 ? -2 : 1, sg < 0 ? -1 : 2, 0.5, 3.5, -0.5, 0.5, V, (i, j, k) => jit(st, i, j, k), M.stone); // Pfeiler
    genCells(cells, -2.5, 2.5, 3.5, 4, -0.5, 0.5, V, (i, j, k) => jit(0x9a9a90, i, j, k), M.stone); // Sturz
    genCells(cells, -1, 1, 4, 4.5, -0.5, 0.5, V, (i, j, k) => jit(0xa8a89c, i, j, k), M.stone); // Schlussstein
    g.add(voxMesh(cells, V));
    const plane = new THREE.Mesh(portalPlaneGeo, new THREE.MeshBasicMaterial({ color: pt.to === 'dungeon' ? 0x7ab8b0 : 0xe0b070, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
    plane.scale.set(2.0 / 2.4, 1, 1);
    plane.position.y = 2.0;
    g.add(plane);
    g.position.set(pt.x, 0, pt.z);
    g.userData = { plane, pt };
    return g;
  }

  // ---------- Welt ----------
  let envGroup = null, envMesh = null, theme = null, world = null;
  const enemies = new Map(), shots = new Map(), eshots = new Map(), loot = new Map(), drops = new Map(), zones = new Map(), remotes = new Map(), chests = new Map(), braziers = new Map(), traps = new Map(), teles = new Map();
  const npcMeshes = [], portalMeshes = [];
  const rings = [];
  const camTarget = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  const add = (L, x, y, z, sx, sy, sz, color, mat = 0) => L.push({ x, y, z, sx, sy, sz, color, mat });

  function addBuilding(L, p) {
    const { x0, z0, w, d, h, wall, roof, door } = p;
    const cx = x0 + w / 2, cz = z0 + d / 2;
    const stone = shade(wall, 0.6), wood = 0x4a3220, wood2 = 0x7a5a38, glass = 0xcfe0e8;
    const tower = Math.abs(w - d) < 1;
    // Sockel, Wände (Bänder), Dachbalken, Eckpfosten
    add(L, cx, 0.25, cz, w + 0.5, 0.5, d + 0.5, stone, M.stone);
    const wm = p.name === 'Schmiede' || p.name === 'Magierturm' ? M.stone : M.plank;
    for (let y = 0; y < h; y++) add(L, cx, y + 0.5, cz, w, 1, d, shade(wall, y % 2 ? 0.92 : 1.03), wm);
    add(L, cx, h - 0.12, cz, w + 0.3, 0.26, d + 0.3, wood, M.wood);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(L, cx + sx * (w / 2), (h + 0.5) / 2, cz + sz * (d / 2), 0.4, h - 0.5, 0.4, shade(wood, 1.15), M.wood);
    // Dach: Spitzturm bei quadratischem Grundriss, sonst Satteldach über die lange Seite
    let topY = h;
    if (tower) {
      let rw = w + 1, y = h, i = 0;
      while (rw >= 1) { add(L, cx, y + 0.5, cz, rw, 1, rw, shade(roof, 1 - i * 0.06), M.roof); rw -= 2; y += 1; i++; }
      topY = y;
    } else {
      const rx = w >= d, lenL = rx ? w : d, span = rx ? d : w, th = 0.5;
      let n = 0;
      for (let sp = span + 1; sp >= 1; sp -= 2, n++) {
        const yy = h + th * (n + 0.5), c = shade(roof, 1 - n * 0.04);
        if (rx) add(L, cx, yy, cz, lenL + 1, th, sp, c, M.roof); else add(L, cx, yy, cz, sp, th, lenL + 1, c, M.roof);
      }
      topY = h + th * n;
      const rc = shade(roof, 0.7); // Firstbalken
      if (rx) add(L, cx, topY + 0.1, cz, lenL + 1.1, 0.2, 0.5, rc, M.roof); else add(L, cx, topY + 0.1, cz, 0.5, 0.2, lenL + 1.1, rc, M.roof);
      if (p.name === 'Schmiede' || p.name === 'Taverne') { // Schornstein
        const ox = rx ? -lenL / 4 : 0, oz = rx ? 0 : -lenL / 4, ch = topY + 0.7 - (h + 0.5);
        add(L, cx + ox, h + 0.5 + ch / 2, cz + oz, 0.7, ch, 0.7, 0x7a6a60, M.stone);
        add(L, cx + ox, topY + 0.8, cz + oz, 0.9, 0.2, 0.9, 0x5a4a44, M.stone);
      }
    }
    // Wandhilfe: Teil auf einer Hauswand (t = entlang der Wand, y = Höhe, off = Abstand von der Wand nach außen)
    const FC = { e: [1, 0, 0, 1, d, x0 + w, cz], w: [-1, 0, 0, 1, d, x0, cz], s: [0, 1, 1, 0, w, cx, z0 + d], n: [0, -1, 1, 0, w, cx, z0] };
    const onWall = (f, t, y, wd, ht, th, off, color, mat = 0) => {
      const [nx, nz, tx, tz, , fx, fz] = FC[f];
      add(L, fx + nx * off + tx * t, y, fz + nz * off + tz * t, Math.abs(nx) * th + Math.abs(tx) * wd, ht, Math.abs(nz) * th + Math.abs(tz) * wd, color, mat);
    };
    // Tür mit Rahmen, Stufe, Vordach und Laterne
    onWall(door, 0, 1.15, 1.6, 2.3, 0.2, 0.1, wood, M.wood);
    onWall(door, 0, 1.05, 1.2, 2.1, 0.12, 0.17, wood2, M.plank);
    onWall(door, 0.38, 1.0, 0.12, 0.12, 0.1, 0.27, 0xd8b050, M.metal);
    onWall(door, 0, 0.1, 2.0, 0.2, 0.8, 0.4, shade(stone, 1.25), M.stone);
    onWall(door, 0, 2.55, 2.0, 0.16, 0.9, 0.45, shade(roof, 0.9), M.roof);
    onWall(door, 1.4, 1.7, 0.25, 0.35, 0.25, 0.14, 0xffd060, M.metal);
    // Fenster mit Rahmen, Läden und Blumenkasten
    const win = (f, t, y, big) => {
      onWall(f, t, y, 1.0, 1.0, 0.14, 0.07, wood, M.wood);
      onWall(f, t, y, 0.7, 0.7, 0.12, 0.06, glass, M.glass);
      if (big) {
        onWall(f, t - 0.72, y, 0.34, 0.95, 0.12, 0.06, shade(roof, 1.05), M.plank);
        onWall(f, t + 0.72, y, 0.34, 0.95, 0.12, 0.06, shade(roof, 1.05), M.plank);
        onWall(f, t, y - 0.68, 1.1, 0.22, 0.3, 0.15, 0x5a3a22, M.wood);
        onWall(f, t, y - 0.52, 0.95, 0.12, 0.24, 0.15, 0x4a8a3a, M.leaf);
        onWall(f, t - 0.25, y - 0.45, 0.18, 0.14, 0.2, 0.15, 0xe05a5a, M.gen);
        onWall(f, t + 0.22, y - 0.45, 0.18, 0.14, 0.2, 0.15, 0xf0d060, M.gen);
      }
    };
    for (const f of ['e', 'w', 's', 'n']) {
      const len = FC[f][4];
      if (tower) { for (const y of [2.4, 4.6]) if (y < h - 0.6) win(f, 0, y, false); continue; }
      if (h < 3) continue;
      const cnt = Math.max(1, Math.floor((len - 1) / 3));
      for (let k = 0; k < cnt; k++) {
        const t = (k - (cnt - 1) / 2) * 3;
        if (f === door && Math.abs(t) < 2.1) continue;
        win(f, t, 1.8, true);
      }
    }
    if (p.crystal) { add(L, cx, topY + 0.35, cz, 0.5, 0.3, 0.5, 0x5a5a70, M.stone); add(L, cx, topY + 1.1, cz, 0.7, 1.3, 0.7, 0x9ab8d8, M.glass); add(L, cx, topY + 1.1, cz, 0.35, 1.7, 0.35, 0xd0e8ff); }
  }

  function addProps(L, wd, t) {
    for (const p of wd.props) {
      if (p.kind === 'building') addBuilding(L, p);
      else if (p.kind === 'tree') {
        const sc = p.r, hh = hash(Math.floor(p.x), Math.floor(p.z), 7) / 4294967296;
        const cx = p.x + 0.5, cz = p.z + 0.5;
        const th = Math.round(2.6 * sc * 2) / 2; // Stammhöhe auf dem 0,5er-Raster
        // Stamm 1x1 mit Wurzelansätzen und Rinde
        for (let y = 0; y < th * 2; y++) add(L, cx, 0.25 + y * 0.5, cz, 1.0, 0.5, 1.0, shade(t.trunk, 0.9 + ((y * 37 + p.x * 11) % 5) * 0.04), M.wood);
        for (const [dx, dz] of [[-0.75, 0], [0.75, 0], [0, -0.75], [0, 0.75]]) add(L, cx + dx, 0.25, cz + dz, 0.5, 0.5, 0.5, shade(t.trunk, 0.8), M.wood);
        // Krone: abgerundete Ellipse aus 0,5er-Voxeln, außen leicht ausgefranst
        const rx = 1.6 * sc + 0.4, ry = 1.2 * sc + 0.3, cy = th + ry * 0.55;
        const R = Math.ceil(rx / 0.5) + 1, RY = Math.ceil(ry / 0.5) + 1;
        for (let i = -R; i <= R; i++) for (let j = -RY; j <= RY; j++) for (let k = -R; k <= R; k++) {
          const dx = i * 0.5 + 0.25 - 0.0, dz = k * 0.5 + 0.25 - 0.0, dy = j * 0.5;
          const nz = ((hash(Math.floor(p.x) * 31 + i, Math.floor(p.z) * 17 + k, j + 91) % 1000) / 1000 - 0.5) * 0.5;
          if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) + (dz * dz) / (rx * rx) + nz < 1) {
            const lit = 0.88 + (dy / ry) * 0.18 + nz * 0.3;
            add(L, p.x + dx, cy + dy, p.z + dz, 0.5, 0.5, 0.5, shade(t.leaf, lit), M.leaf);
          }
        }
        void hh;
      } else if (p.kind === 'crack') {
        // Rissige Wand: hellere, brüchige Steine mit dunklen Rissen, Geröll am Fuß
        for (let yy = 0; yy < 2; yy++) {
          const hk = hash(p.x * 7 + yy, p.z * 3);
          add(L, p.x + 0.5, 0.5 + yy, p.z + 0.5, 1.03, 1.0, 1.03, shade(0xd8c8a0, 0.9 + hk * 0.15), M.stone);
          for (let c = 0; c < 3; c++) { // gezackte Risse (dünne dunkle Leisten an allen vier Seiten)
            const ox = (hash(p.x + c * 5, p.z + yy * 11) - 0.5) * 0.7, oy = (hash(p.x + c * 3, p.z + yy * 7 + 1) - 0.5) * 0.7;
            add(L, p.x + 0.5 + ox, 0.5 + yy + oy, p.z + 0.5, 0.08, 0.45, 1.06, 0x241a12);
            add(L, p.x + 0.5, 0.5 + yy + oy, p.z + 0.5 + ox, 1.06, 0.08, 0.45, 0x241a12);
            add(L, p.x + 0.5 + ox, 0.5 + yy, p.z + 0.5 + oy * 0.4, 1.06, 0.4, 0.08, 0x241a12);
          }
        }
        for (let c = 0; c < 4; c++) add(L, p.x + 0.15 + hash(p.x + c, p.z) * 0.7, 0.125, p.z + (c % 2 ? -0.2 : 1.2), 0.25, 0.25, 0.25, shade(0xa89878, 0.8 + c * 0.07), M.stone);
      } else if (p.kind === 'rubble') {
        // aufgebrochene Wand: Geröllhaufen in der Lücke
        for (let c = 0; c < 9; c++) {
          const hx = hash(p.x * 5 + c, p.z * 3), hz = hash(p.x * 3, p.z * 5 + c);
          add(L, p.x + 0.12 + hx * 0.76, 0.125, p.z + 0.12 + hz * 0.76, 0.25, 0.25, 0.25, shade(0xa89878, 0.65 + hx * 0.35), M.stone);
          if (c < 3) add(L, p.x + 0.25 + hz * 0.5, 0.375, p.z + 0.25 + hx * 0.5, 0.25, 0.25, 0.25, shade(0x90846a, 0.7 + hz * 0.3), M.stone);
        }
      } else if (p.kind === 'fountain') {
        const st = 0x9a9a90, dk = 0x84847a, wt = 0x4aa0c8, wl = 0x9ad4f0;
        add(L, p.x, 0.03, p.z, 3.0, 0.06, 3.0, 0xb8b0a0, M.stone); // Pflaster
        add(L, p.x, 0.2, p.z, 2.0, 0.4, 2.0, st, M.stone); // Sockel (genau die 2x2 Kollisionsfelder)
        for (const sg of [-1, 1]) { // Beckenrand
          add(L, p.x + sg * 0.8, 0.65, p.z, 0.4, 0.5, 2.0, shade(st, 1.05), M.stone);
          add(L, p.x, 0.65, p.z + sg * 0.8, 1.2, 0.5, 0.4, shade(st, 0.95), M.stone);
          for (const sz of [-1, 1]) add(L, p.x + sg * 0.85, 1.0, p.z + sz * 0.85, 0.5, 0.2, 0.5, dk, M.stone);
        }
        add(L, p.x, 0.55, p.z, 1.2, 0.3, 1.2, wt, M.water); // Wasser im Becken
        add(L, p.x, 0.55, p.z, 0.8, 0.3, 0.8, shade(st, 1.1), M.stone); // Mittelsockel
        add(L, p.x, 1.2, p.z, 0.4, 1.0, 0.4, st, M.stone); // Säule
        add(L, p.x, 1.8, p.z, 1.1, 0.2, 1.1, shade(st, 1.08), M.stone); // obere Schale
        add(L, p.x, 1.93, p.z, 0.8, 0.06, 0.8, wt, M.water);
        add(L, p.x, 2.15, p.z, 0.2, 0.4, 0.2, dk, M.stone); // Spitze
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(L, p.x + sx * 0.5, 1.28, p.z + sz * 0.5, 0.08, 1.0, 0.08, wl, M.water); // fallendes Wasser
      } else if (p.kind === 'pillar') {
        const x = p.x + 0.5, z = p.z + 0.5;
        add(L, x, 0.3, z, 1.4, 0.6, 1.4, shade(t.rock, 0.9), M.stone);
        add(L, x, 2.1, z, 1.0, 3.0, 1.0, t.rock, M.stone);
        add(L, x, 3.85, z, 1.4, 0.5, 1.4, shade(t.rock, 1.1), M.stone);
      } else if (p.kind === 'flower') {
        add(L, p.x, 0.15, p.z, 0.06, 0.3, 0.06, 0x4a7a38, M.leaf);
        add(L, p.x, 0.34, p.z, 0.2, 0.14, 0.2, p.color);
      }
    }
  }

  // Zerlegt jede Box in Voxel der Kantenlänge 0,5 (nur Oberfläche, verdeckte Voxel entfallen); sehr dünne Teile bleiben ganz
  function voxelize(L, V = 0.5) {
    const cells = [];
    const set = new Set();
    const key = (x, y, z) => Math.round(x * 4) + ',' + Math.round(y * 4) + ',' + Math.round(z * 4);
    for (const b of L) {
      const nx = b.sx < 0.75 ? 1 : Math.max(1, Math.round(b.sx / V)), ny = b.sy < 0.75 ? 1 : Math.max(1, Math.round(b.sy / V)), nz = b.sz < 0.75 ? 1 : Math.max(1, Math.round(b.sz / V));
      const cx = b.sx / nx, cy = b.sy / ny, cz = b.sz / nz;
      const exact = Math.abs(cx - V) < 0.02 && Math.abs(cy - V) < 0.02 && Math.abs(cz - V) < 0.02;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
        if (i > 0 && i < nx - 1 && j > 0 && j < ny - 1 && k > 0 && k < nz - 1) continue;
        const c = { x: b.x - b.sx / 2 + (i + 0.5) * cx, y: b.y - b.sy / 2 + (j + 0.5) * cy, z: b.z - b.sz / 2 + (k + 0.5) * cz, sx: cx, sy: cy, sz: cz, color: b.color, mat: b.mat, exact };
        if (b.mat === M.grass || b.mat === M.dirt || (b.mat === M.stone && b.sx >= 1 && b.sz >= 1)) c.color = shade(b.color, 0.9 + hash(Math.round(c.x * 4) + Math.round(c.y * 8) * 7, Math.round(c.z * 4)) * 0.2); // Farbe pro kleinem Voxel
        cells.push(c);
        if (exact) set.add(key(c.x, c.y, c.z));
      }
    }
    // Voxel, die ringsum (Seiten und oben) von anderen Voxeln umgeben sind, sind nie sichtbar
    return cells.filter((c) => !(c.exact && set.has(key(c.x + V, c.y, c.z)) && set.has(key(c.x - V, c.y, c.z)) && set.has(key(c.x, c.y, c.z + V)) && set.has(key(c.x, c.y, c.z - V)) && set.has(key(c.x, c.y + V, c.z))));
  }

  function buildEnv(wd, t) {
    const W = wd.W, H = wd.H;
    let L = [];
    const grassy = wd.kind !== 'dungeon' || t.id === 'wald'; // Gras/Erde im Dorf und im Wurzelwald, sonst Stein
    // Abstand zum nächsten Leerfeld (für die verjüngte Unterseite der schwebenden Insel)
    const dist = new Int16Array(W * H).fill(99);
    const q = [];
    for (let i = 0; i < W * H; i++) if (wd.tiles[i] === T.VOID) { dist[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) {
      const c = q[h], cx = c % W, cz = (c / W) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const ni = nz * W + nx;
        if (dist[ni] > dist[c] + 1) { dist[ni] = dist[c] + 1; q.push(ni); }
      }
    }
    for (let z = 0; z < H; z++) {
      for (let x = 0; x < W; x++) {
        const tile = wd.tiles[z * W + x];
        if (tile === T.VOID) continue;
        const k = hash(x, z);
        const c = shade(t.ground, 0.95 + k * 0.1);
        add(L, x + 0.5, -0.5, z + 0.5, 1, 1, 1, c, grassy ? M.grass : M.stone);
        const layers = Math.min(4, dist[z * W + x]);
        for (let d = 1; d <= layers; d++) add(L, x + 0.5, -0.5 - d, z + 0.5, 1, 1, 1, shade(t.island, 1 - d * 0.07 + (k - 0.5) * 0.1), grassy ? M.dirt : M.stone);
      }
    }
    if (wd.kind === 'dungeon') {
      // Wände: Leerfelder neben Boden werden zu Mauersäulen
      for (let z = 0; z < H; z++) {
        for (let x = 0; x < W; x++) {
          if (wd.tiles[z * W + x] !== T.VOID) continue;
          let near = false;
          for (let dz = -1; dz <= 1 && !near; dz++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, nz = z + dz;
            if (nx >= 0 && nz >= 0 && nx < W && nz < H && wd.tiles[nz * W + nx] !== T.VOID) { near = true; break; }
          }
          if (!near) continue;
          const k = hash(x * 3, z * 5);
          // Wände zur Kamera hin (Boden liegt im Norden/Westen davon) bleiben niedrig, damit sie die Sicht nicht versperren
          const fl = (ax, az) => ax >= 0 && az >= 0 && ax < W && az < H && wd.tiles[az * W + ax] !== T.VOID;
          const front = fl(x - 1, z) || fl(x, z - 1) || fl(x - 1, z - 1);
          const hgt = front ? 1 : 3 + (k > 0.55 ? 1 : 0);
          for (let y = 0; y < hgt; y++) add(L, x + 0.5, y + 0.5, z + 0.5, 1, 1, 1, shade(t.wall, 0.78 + ((k * 7 + y * 0.37) % 1) * 0.3), M.stone);
        }
      }
    }
    addProps(L, wd, t);
    L = voxelize(L);
    const wgeo = unitBox.clone();
    const mats = new Float32Array(L.length);
    for (let i = 0; i < L.length; i++) mats[i] = L[i].mat || 0;
    wgeo.setAttribute('vmat', new THREE.InstancedBufferAttribute(mats, 1));
    const mesh = new THREE.InstancedMesh(wgeo, voxify(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 0.5), L.length);
    const c = new THREE.Color();
    L.forEach((v, i) => {
      m4.compose(v3.set(v.x, v.y, v.z), qI, v3s.set(v.sx, v.sy, v.sz));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, c.setHex(vivid(v.color)));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  function setTheme(state) {
    theme = state.theme;
    world = state.world;
    if (envGroup) {
      scene.remove(envGroup);
      envMesh.material.dispose();
      envMesh.dispose();
    }
    envGroup = new THREE.Group();
    envMesh = buildEnv(world, theme);
    envGroup.add(envMesh);
    npcMeshes.length = 0;
    portalMeshes.length = 0;
    for (const n of world.npcs) { const m = makeNpc(n); envGroup.add(m); npcMeshes.push(m); }
    for (const pt of world.portals) { const m = makePortal(pt); envGroup.add(m); portalMeshes.push(m); }
    scene.add(envGroup);
    scene.background = new THREE.Color(vivid(theme.sky, 1.3));
    hemi.color.setHex(vivid(theme.light, 1.2));
    sun.color.setHex(vivid(theme.light, 1.2));
    for (const m of [enemies, shots, eshots, loot, drops, zones, remotes, chests, braziers, traps, teles]) {
      for (const o of m.values()) scene.remove(o);
      m.clear();
    }
    parts = [];
    for (const d of dying) scene.remove(d.m);
    dying.length = 0;
    camTarget.set(state.player.x, 0, state.player.z); // Kamera springt direkt zum Spieler
  }

  function sync(map, list, make, update, onRemove) {
    const seen = new Set();
    for (const o of list) {
      let m = map.get(o.id);
      if (!m) { m = make(o); scene.add(m); map.set(o.id, m); }
      update(m, o);
      seen.add(o.id);
    }
    for (const [id, m] of map) if (!seen.has(id)) { if (onRemove) onRemove(m); else scene.remove(m); map.delete(id); }
  }
  const dying = []; // Sterbeanimationen: { m, t }

  const fireGeo = new THREE.IcosahedronGeometry(0.3, 1);
  const fireGlow = new THREE.IcosahedronGeometry(0.46, 1);
  const makeFire = () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(fireGeo, basic(0xf0a040)));
    g.add(new THREE.Mesh(fireGlow, new THREE.MeshBasicMaterial({ color: 0xd9573a, transparent: true, opacity: 0.5 })));
    return g;
  };
  const makeSeed = () => { const g = new THREE.Group(); part(g, 0.28, 0.28, 0.28, 0x4a7a3a, 0, 0, 0); return g; };
  const gemGeo = new THREE.OctahedronGeometry(0.26);
  const gemMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.4, roughness: 0.35 });
  const ringGeo = new THREE.RingGeometry(0.92, 1, 48);

  // ---------- Angriffe je Schleimart: eigene Farben und Formen ----------
  const starRing = (pts, inner) => {
    const sh = new THREE.Shape(); const hole = new THREE.Path();
    for (let i = 0; i < pts * 2; i++) {
      const r = i % 2 ? inner : 1; const a = (i * Math.PI) / pts - Math.PI / 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i) { sh.lineTo(x, y); hole.lineTo(x * 0.82, y * 0.82); } else { sh.moveTo(x, y); hole.moveTo(x * 0.82, y * 0.82); }
    }
    sh.holes.push(hole);
    return new THREE.ShapeGeometry(sh);
  };
  const RING_GEO = {
    star5: starRing(5, 0.45), hex: new THREE.RingGeometry(0.86, 1, 6, 1), circle: ringGeo,
    diamond: new THREE.RingGeometry(0.86, 1, 4, 1, Math.PI / 4), tri: new THREE.RingGeometry(0.8, 1, 3, 1, Math.PI / 2), sun: starRing(8, 0.7),
  };
  const STYLE = {
    rot:   { c: [0xff7a20, 0xffd040, 0xff3010], shot: 'flame', swing: 'flame', ring: 'star5', spin: 1.5 },
    blau:  { c: [0xbfeaff, 0x5aa8ff, 0xffffff], shot: 'shard', swing: 'shard', ring: 'hex', spin: 0 },
    gruen: { c: [0x6adf3a, 0xc8f060, 0x2a7a22], shot: 'drop', swing: 'drip', ring: 'circle', spin: 0 },
    lila:  { c: [0xc060ff, 0xe494ff, 0x5a1a9a], shot: 'orb', swing: 'arc', ring: 'diamond', spin: 2.5 },
    gelb:  { c: [0xfff27a, 0xf0c01c, 0xffffff], shot: 'bolt', swing: 'zig', ring: 'tri', spin: 3 },
    weiss: { c: [0xffffff, 0xfff2b0, 0xbfe0ff], shot: 'ray', swing: 'rays', ring: 'sun', spin: 0.8 },
  };
  const fxBox = (g, w, h, d, color, x = 0, y = 0, z = 0, opacity = 1) => {
    const m = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
    m.scale.set(w, h, d); m.position.set(x, y, z); g.add(m); return m;
  };
  function addRing(x, z, max, id, color) {
    const st = STYLE[id] || { ring: 'circle', c: [0xf0c890], spin: 0 };
    const r = new THREE.Mesh(RING_GEO[st.ring] || ringGeo, new THREE.MeshBasicMaterial({ color: color || st.c[0], transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    r.rotation.x = -Math.PI / 2;
    r.position.set(x, 0.06, z);
    r.userData = { life: 0.35, max, spin: st.spin };
    scene.add(r);
    rings.push(r);
  }
  // Nahkampf-Schwung: je Art eine andere Form aus Partikeln
  function swingFx(id, x, z, dx, dz) {
    const st = STYLE[id];
    const base = Math.atan2(dx, dz);
    const at = (a, r, y = 0.7) => [x + Math.sin(a) * r, y, z + Math.cos(a) * r];
    if (!st) {
      for (let i = 0; i < 10; i++) { const a = base + (Math.random() - 0.5) * 1.8; const [px, py, pz] = at(a, 1.4); spark(px, py, pz, Math.sin(a) * 3, 1.5, Math.cos(a) * 3, [0xf0a040, 0xd9573a][i % 2], 0.14, 0.3, 4); }
      return;
    }
    const col = (i) => st.c[i % st.c.length];
    if (st.swing === 'flame') { // Feuerzunge: aufsteigende Flammen im Fächer
      for (let i = 0; i < 16; i++) { const a = base + (Math.random() - 0.5) * 1.5; const r = 0.8 + Math.random() * 1.2; const [px, py, pz] = at(a, r, 0.5); spark(px, py, pz, Math.sin(a) * 2, 2.2 + Math.random() * 2, Math.cos(a) * 2, col(i), 0.18, 0.4, -3); }
    } else if (st.swing === 'shard') { // Eissplitter: spitze Streifen nach vorn
      for (let i = 0; i < 9; i++) { const a = base + (i - 4) * 0.17; const [px, py, pz] = at(a, 0.9); spark(px, py, pz, Math.sin(a) * 9, 0.2, Math.cos(a) * 9, col(i), 0.1, 0.28, 0); spark(px + Math.sin(a) * 0.4, py, pz + Math.cos(a) * 0.4, Math.sin(a) * 9, 0.2, Math.cos(a) * 9, col(i + 1), 0.07, 0.22, 0); }
    } else if (st.swing === 'drip') { // Schleimspritzer: dicke Tropfen im Bogen
      for (let i = 0; i < 12; i++) { const a = base + (Math.random() - 0.5) * 1.6; const [px, py, pz] = at(a, 0.9); spark(px, py + 0.2, pz, Math.sin(a) * 4, 3 + Math.random() * 2, Math.cos(a) * 4, col(i), 0.2 + Math.random() * 0.1, 0.55, 12); }
    } else if (st.swing === 'arc') { // Arkan-Sichel: Halbkreis aus ruhenden Funken
      for (let i = 0; i < 14; i++) { const a = base - 1.1 + (i / 13) * 2.2; const [px, py, pz] = at(a, 1.5, 0.75); spark(px, py, pz, 0, 0, 0, col(i), 0.17, 0.3, 0); }
    } else if (st.swing === 'zig') { // Blitz: Zickzack-Linie nach vorn
      for (let i = 0; i < 10; i++) { const off = (i % 2 ? 1 : -1) * 0.35; const r = 0.6 + i * 0.28; const px = x + Math.sin(base) * r + Math.cos(base) * off; const pz = z + Math.cos(base) * r - Math.sin(base) * off; spark(px, 0.75, pz, 0, 0, 0, col(i), 0.17, 0.2, 0); }
    } else { // Licht: Strahlen von der Mitte
      for (let i = 0; i < 7; i++) { const a = base + (i - 3) * 0.28; for (let k = 0; k < 3; k++) { const [px, py, pz] = at(a, 0.7 + k * 0.4); spark(px, py, pz, Math.sin(a) * 5, 0, Math.cos(a) * 5, col(k), 0.1, 0.26, 0); } }
    }
  }
  // Geschoss-Aussehen je Art
  const makeShot = (sh) => {
    const st = STYLE[sh && sh.sl];
    const g = new THREE.Group();
    if (!st) {
      g.add(new THREE.Mesh(fireGeo, basic(0xf0a040)));
      g.add(new THREE.Mesh(fireGlow, new THREE.MeshBasicMaterial({ color: 0xd9573a, transparent: true, opacity: 0.5 })));
      return g;
    }
    g.userData.st = st;
    const [c0, c1, c2] = st.c;
    if (st.shot === 'flame') { fxBox(g, 0.46, 0.46, 0.46, 0xff3010, 0, 0, 0, 0.9); fxBox(g, 0.32, 0.32, 0.32, c0); fxBox(g, 0.17, 0.17, 0.17, c1, 0, 0, 0.05); }
    else if (st.shot === 'shard') { fxBox(g, 0.17, 0.17, 1.0, c0); fxBox(g, 0.1, 0.1, 0.55, c1, 0.18, 0, -0.2).rotation.y = 0.45; fxBox(g, 0.1, 0.1, 0.55, c1, -0.18, 0, -0.2).rotation.y = -0.45; fxBox(g, 0.06, 0.06, 1.15, c2); }
    else if (st.shot === 'drop') { fxBox(g, 0.38, 0.38, 0.38, c0, 0, 0, 0, 0.92); fxBox(g, 0.16, 0.16, 0.16, c2, 0, 0.26, 0); g.userData.sat = [fxBox(g, 0.13, 0.13, 0.13, c1), fxBox(g, 0.1, 0.1, 0.1, c1)]; }
    else if (st.shot === 'orb') { const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), new THREE.MeshBasicMaterial({ color: c0 })); g.add(o); fxBox(g, 0.2, 0.2, 0.2, 0xffffff); g.userData.orb = o; fxBox(g, 0.7, 0.05, 0.7, c1, 0, 0, 0, 0.6); }
    else if (st.shot === 'bolt') { fxBox(g, 0.12, 0.12, 0.5, c0, -0.2, 0, -0.5).rotation.y = 0.5; fxBox(g, 0.12, 0.12, 0.5, c0, 0.2, 0, 0).rotation.y = -0.5; fxBox(g, 0.12, 0.12, 0.5, c0, -0.2, 0, 0.5).rotation.y = 0.5; fxBox(g, 0.05, 0.05, 1.5, c2, 0, 0, 0, 0.8); }
    else { fxBox(g, 0.1, 0.1, 1.5, c0); fxBox(g, 0.24, 0.24, 1.2, c1, 0, 0, 0, 0.35); fxBox(g, 0.5, 0.05, 0.05, c2, 0, 0, 0.7, 0.9); fxBox(g, 0.05, 0.5, 0.05, c2, 0, 0, 0.7, 0.9); }
    return g;
  };
  function updateShot(m, sh, t) {
    m.position.set(sh.x, 0.8, sh.z);
    const st = m.userData.st;
    if (!st) { m.rotation.y = t * 8; spark(sh.x, 0.8, sh.z, (Math.random() - 0.5) * 0.8, 0.6, (Math.random() - 0.5) * 0.8, Math.random() < 0.5 ? (sh.color || 0xf0a040) : 0xd9573a, 0.14, 0.35, -1); return; }
    const dir = Math.atan2(sh.vx, sh.vz);
    const r = () => (Math.random() - 0.5);
    if (st.shot === 'flame') { m.rotation.y = t * 9; spark(sh.x, 0.8, sh.z, r() * 0.8, 1.2, r() * 0.8, st.c[(Math.random() * 3) | 0], 0.2, 0.4, -2); }
    else if (st.shot === 'shard') { m.rotation.y = dir; spark(sh.x - sh.vx * 0.04, 0.8, sh.z - sh.vz * 0.04, r() * 0.4, 0.1, r() * 0.4, st.c[Math.random() < 0.5 ? 0 : 2], 0.08, 0.45, 0.5); }
    else if (st.shot === 'drop') { m.rotation.y = t * 3; const a = t * 9; m.userData.sat[0].position.set(Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4); m.userData.sat[1].position.set(Math.cos(a + 3.1) * 0.4, -0.1, Math.sin(a + 3.1) * 0.4); if (Math.random() < 0.6) spark(sh.x, 0.6, sh.z, r() * 0.6, 0, r() * 0.6, st.c[Math.random() < 0.5 ? 0 : 2], 0.14, 0.5, 10); }
    else if (st.shot === 'orb') { m.rotation.y = t * 5; m.userData.orb.rotation.x = t * 7; m.userData.orb.rotation.z = t * 4; const a = t * 14; spark(sh.x + Math.cos(a) * 0.5, 0.8, sh.z + Math.sin(a) * 0.5, 0, 0, 0, st.c[1], 0.1, 0.3, 0); spark(sh.x - Math.cos(a) * 0.5, 0.8, sh.z - Math.sin(a) * 0.5, 0, 0, 0, st.c[0], 0.1, 0.3, 0); }
    else if (st.shot === 'bolt') { m.rotation.y = dir; m.scale.setScalar(0.85 + Math.random() * 0.3); spark(sh.x + r() * 0.6, 0.8 + r() * 0.4, sh.z + r() * 0.6, 0, 0, 0, Math.random() < 0.5 ? 0xffffff : st.c[0], 0.1, 0.14, 0); }
    else { m.rotation.y = dir; if (Math.random() < 0.7) spark(sh.x - sh.vx * 0.05, 0.8 + r() * 0.3, sh.z - sh.vz * 0.05, 0, 0.3, 0, st.c[(Math.random() * 3) | 0], 0.07, 0.5, -0.3); }
  }

  // Andere Spieler (aus Netzwerk-Daten): einfacher Schleim mit eigener Farbe, gleiche Hüte
  function makeRemote(r) {
    let h = 0;
    for (const ch of String(r.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const col = SLIMES[r.sc] ? new THREE.Color(SLIMES[r.sc].body) : new THREE.Color().setHSL((h % 360) / 360, 0.8, 0.5);
    const g = new THREE.Group();
    const pv = new THREE.Group();
    g.add(pv);
    const sh = new THREE.Mesh(new THREE.BoxGeometry(BW, BH, BW), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.62, depthWrite: true, flatShading: true }));
    sh.castShadow = true;
    const co = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: col.clone().offsetHSL(0, 0, 0.18), roughness: 0.5, flatShading: true }));
    co.scale.setScalar(0.46);
    pv.add(sh, co);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(unitBox, std(0xf4efe2));
      e.scale.set(0.22, 0.26, 0.06);
      e.position.set(sx * 0.28, 0.12, BW / 2 + 0.03);
      pv.add(e);
    }
    const hg = new THREE.Group();
    hg.position.y = BH / 2 - 0.02;
    pv.add(hg);
    g.userData = { pv, hg, hat: null };
    return g;
  }

  const CHEST_COL = { normal: 0x9a5a28, locked: 0x5a5a68, secret: 0x8a38c8, mini: 0x2a78f0, boss: 0xffb020 };
  function makeChest(c) {
    const g = new THREE.Group();
    const col = CHEST_COL[c.kind] || CHEST_COL.normal, V = 0.25, band = 0x3a2a1a;
    const bc = (c0) => (i) => (i === 0 || i === 3 ? band : c0); // dunkle Bänder links/rechts
    const cells = [];
    genCells(cells, -0.5, 0.5, 0, 0.5, -0.5, 0.25, V, (i, j, k) => (i === 0 || i === 3 ? band : jit(col, i, j, k, 0.08)), M.wood);
    genCells(cells, -0.25, 0.25, 0.25, 0.5, 0.25, 0.5, V, 0xf0d060, M.metal); // Schloss
    const base = voxMesh(cells, V);
    base.position.z = 0.125;
    g.add(base);
    const lid = new THREE.Group();
    lid.position.set(0, 0.5, -0.375);
    const lc = [];
    genCells(lc, -0.5, 0.5, 0, 0.25, 0, 0.75, V, (i, j, k) => (i === 0 || i === 3 ? band : jit(shade(col, 1.15), i, j, k, 0.08)), M.wood);
    lid.add(voxMesh(lc, V));
    g.add(lid);
    g.userData = { lid };
    return g;
  }
  function makeBrazier() {
    const g = new THREE.Group();
    const cells = [], V = 0.25;
    genCells(cells, -0.25, 0.25, 0, 0.75, -0.25, 0.25, V, (i, j, k) => jit(0x6a6a64, i, j, k), M.stone); // Fuß
    genCells(cells, -0.5, 0.5, 0.75, 1.0, -0.5, 0.5, V, (i, j, k) => jit(0x4a4a46, i, j, k), M.stone); // Schale
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) if (i === 0 || i === 3 || k === 0 || k === 3) cells.push({ x: -0.375 + i * V, y: 1.125, z: -0.375 + k * V, color: 0x5a5a56, mat: M.stone }); // Rand
    g.add(voxMesh(cells, V));
    const flame = new THREE.Group();
    part(flame, 0.5, 0.5, 0.5, 0xff8a1a, 0, 0, 0, false);
    part(flame, 0.28, 0.5, 0.28, 0xffd040, 0, 0.2, 0, false);
    flame.position.y = 1.35;
    flame.visible = false;
    g.add(flame);
    g.userData = { flame };
    return g;
  }
  function makeTrap() {
    const g = new THREE.Group();
    const plate = part(g, 0.9, 0.05, 0.9, 0x3a3a3c, 0, 0.03, 0, false);
    const sp = [];
    for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25], [0, 0]]) sp.push(part(g, 0.12, 0.6, 0.12, 0xc8c8d0, x, -0.3, z, false));
    g.userData = { plate, sp };
    return g;
  }
  function makeTele(t) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
    let fill;
    if (t.kind === 'circle') {
      fill = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.05, 6), mat);
      const rim = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 6), new THREE.MeshBasicMaterial({ color: 0xffd0a0, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
      rim.rotation.x = -Math.PI / 2; rim.position.y = 0.06;
      g.add(rim);
    } else {
      fill = new THREE.Mesh(unitBox, mat);
    }
    g.add(fill);
    g.userData = { fill };
    return g;
  }

  function resize() {
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    const pr = renderer.getPixelRatio();
    const c = renderer.domElement;
    if (c.width !== Math.floor(w * pr) || c.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h);
      const aspect = w / h;
      let v = 10.5;
      if (aspect * v < 11) v = 11 / aspect;
      camera.left = -v * aspect; camera.right = v * aspect; camera.top = v; camera.bottom = -v;
      camera.updateProjectionMatrix();
    }
  }

  let needRebuild = false;
  let curSlime = 'rot'; // Schleimart des eigenen Spielers (bestimmt Form und Farbe der Angriffe)
  function handleEvent(ev, p) {
    switch (ev.type) {
      case 'roll': spring.sy = 0.55; spring.v = 0; burst(p.x, p.z, 8, [0xe9c9a0, 0xb89a74], 2.5, 1.5, 0.12, 0.5, 0.1); break;
      case 'swing':
        spring.v += 6;
        swingFx(curSlime, ev.x, ev.z, ev.dx, ev.dz);
        break;
      case 'rfx': { // Aktionen anderer Spieler: nur Partikel/Ringe, kein Wackeln der eigenen Kamera
        const st = STYLE[ev.sc];
        if (ev.k === 'roll') burst(ev.x, ev.z, 8, [0xe9c9a0, 0xb89a74], 2.5, 1.5, 0.12, 0.5, 0.1);
        else if (ev.k === 'swing') swingFx(ev.sc, ev.x, ev.z, ev.dx, ev.dz);
        else if (ev.k === 'fire') burst(ev.x, ev.z, 6, st ? st.c : [ev.color || 0xf0e0a0, 0xffffff], 2.5, 2, 0.1, 0.35, 0.6);
        else if (ev.k === 'heal') burst(ev.x, ev.z, 16, [ev.color || 0x70e090, 0xf4efe2], 2.5, 3, 0.12, 0.7, -0.2);
        else if (ev.k === 'slam') {
          addRing(ev.x, ev.z, ev.r || 3, ev.sc, ev.color || (st && st.c[0]));
          burst(ev.x, ev.z, 20, [0xb89a74, 0x8a7a60, ...(st ? st.c : [ev.color || 0xf0a040])], 5, 3, 0.16, 0.6, 0.15);
        }
        break;
      }
      case 'windup': // Brecher macht sich bereit zum Ansturm: Staub und rote Funken
        burst(ev.x, ev.z, 10, [0xc8b090, 0xd9573a], 2.5, 1.2, 0.16, 0.5, 0.3);
        break;
      case 'slam': {
        spring.sy = 0.5; spring.v = 0; shake = Math.max(shake, 0.3);
        const st = STYLE[curSlime];
        addRing(ev.x, ev.z, ev.r || 3, curSlime, ev.color || (st && st.c[0]));
        burst(ev.x, ev.z, 26, [0xb89a74, 0x8a7a60, ...(st ? st.c : [ev.color || 0xf0a040])], 5, 3, 0.16, 0.6, 0.15);
        break;
      }
      case 'fire': spring.v -= 4; break;
      case 'heal': burst(p.x, p.z, 16, [ev.color || 0x70e090, 0xf4efe2], 2.5, 3, 0.12, 0.7, -0.2); break;
      case 'bolt': for (let i = 0; i < 8; i++) spark(ev.x + (ev.x2 - ev.x) * i / 7, 0.8 + (i % 2) * 0.3, ev.z + (ev.z2 - ev.z) * i / 7, 0, 0.5, 0, 0xfff0a0, 0.14, 0.3, 0); break;
      case 'chest': burst(ev.x, ev.z, 24, [0xffd040, 0xffe890, 0xffa020], 3.5, 5, 0.12, 0.8, 0.5); break;
      case 'brazier': burst(ev.x, ev.z, 14, [0xff9a20, 0xffd040], 2.5, 4, 0.12, 0.6, 1.2); break;
      case 'puzzle': shake = Math.max(shake, 0.2); burst(p.x, p.z, 30, [0xffd040, 0xffffff], 5, 5, 0.12, 1.0, 0.5); break;
      case 'phase': shake = Math.max(shake, 0.5); break;
      case 'expose': burst(ev.x, ev.z, 26, [0xffd040, 0xffffff], 4, 5, 0.14, 0.8, 1.2); break;
      case 'summon': burst(ev.x, ev.z, 20, [0x5a8a30, 0x3a2a1a], 4, 3, 0.16, 0.7, 0.3); break;
      case 'secret': shake = Math.max(shake, 0.6); needRebuild = true; burst(ev.x ?? p.x, ev.z ?? p.z, 60, [0xd8c8a0, 0xa89878, 0x6a5e48, 0x2a2018], 4.5, 5, 0.16, 1.1, 0.6); burst(ev.x ?? p.x, ev.z ?? p.z, 30, [0xcfc4ac, 0xe6dcc4], 1.5, 1.2, 0.35, 1.8, 0.8); break;
      case 'bossdead': shake = Math.max(shake, 0.7); burst(ev.x, ev.z, 80, [0xffd040, 0x5a8a30, 0xffffff, 0x3a2a1a], 7, 8, 0.2, 1.4, 0.8); break;
      case 'levelup': burst(p.x, p.z, 50, [0xffd040, 0xffffff, 0xff9020], 6, 7, 0.14, 1.2, -0.3); break;
      case 'explode':
        shake = Math.max(shake, 0.12);
        burst(ev.x, ev.z, 28, [ev.color || 0xf0a040, 0xd9573a, 0x8a3a24, 0x3a2a24], 4.5, 4, 0.2, 0.55, 0.5);
        break;
      case 'hit': burst(ev.x, ev.z, 6, [0xf4efe2, 0xf0a040], 3, 2, 0.1, 0.3, 0.7); break;
      case 'kill': burst(ev.x, ev.z, 18, [theme.enemy, theme.leaf, 0x2a1a16], 3.5, 3.5, 0.18, 0.6, 0.5); break;
      case 'pickup': burst(ev.x, ev.z, 5, [0xd9a441, 0xf0d070], 2, 3, 0.08, 0.4, 0.5); break;
      case 'cleared': burst(p.x, p.z, 40, [0xd9a441, 0xf0d070, 0xf4efe2], 5, 5, 0.12, 1.0, 0.5); break;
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

    curSlime = state.char && state.char.slime;
    for (const ev of state.events) handleEvent(ev, p);
    state.events.length = 0;
    if (needRebuild) { needRebuild = false; setTheme(state); }

    // Schleim: Feder (Squash & Stretch), Hüpfen beim Laufen
    const moving = speed > 0.6 && p.rollT <= 0;
    const prevHop = Math.floor(hopPhase / Math.PI);
    if (moving) hopPhase += speed * dt * 2.6;
    if (Math.floor(hopPhase / Math.PI) !== prevHop) { spring.v -= 5; burst(p.x, p.z, 2, [0xe9c9a0], 1.2, 0.8, 0.08, 0.3, 0.05); }
    const hopY = moving ? Math.abs(Math.sin(hopPhase)) * 0.3 * Math.min(speed / CFG.speed, 1) : 0;
    const target = 1 + (moving ? Math.min(speed * 0.008, 0.06) : 0) + Math.sin(t * 3) * 0.02;
    for (let i = 0; i < 3; i++) {
      const h = Math.min(dt, 0.05) / 3;
      spring.v += (-140 * (spring.sy - target) - 9 * spring.v) * h;
      spring.sy += spring.v * h;
    }
    spring.sy = Math.max(0.35, Math.min(1.6, spring.sy));
    let sy = spring.sy;
    if (p.dead) sy = 0.25;
    const sxz = 1 / Math.sqrt(sy);
    const g = (state.stats && state.stats.growth) || 1;
    pivot.scale.set(sxz * g, sy * g, sxz * g);
    pivot.position.y = 0.6 * sy * g + hopY * Math.sqrt(g);
    pivot.rotation.x = p.rollT > 0 ? (1 - p.rollT / CFG.rollTime) * Math.PI * 2 : 0;
    const yaw = Math.atan2(p.fx, p.fz);
    slime.position.set(p.x, 0, p.z);
    slime.rotation.y = yaw;
    marker.position.set(p.x, 0.03, p.z);
    marker.scale.setScalar(Math.max(0.8, g));
    marker.visible = !p.dead;
    slime.visible = p.invuln <= 0 || p.rollT > 0 || Math.floor(t * 20) % 2 === 0;

    // Gel-Hülle wabbelt (Eckpunkte schwingen), obere Hälfte hinkt der Bewegung nach; Kern bleibt starr
    // Kein Nachziehen der oberen Hälfte mehr: die Form bleibt auch bei hohem Tempo ein Würfel.
    const shape = state.char && state.char.shape;
    setHat(state.char && state.char.hat);
    const amp = 0.028 * (1 + Math.min(speed, 8) * 0.12);
    const arr = shellGeo.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      const bx = basePos[i], by = basePos[i + 1], bz = basePos[i + 2];
      const lean = (by + BH / 2) / BH;
      const f = shape === 'pyramide' ? 1 - 0.6 * lean : shape === 'kristall' ? 1 - 0.5 * Math.abs(2 * lean - 1) : 1;
      arr[i] = bx * f + Math.sin(t * 7 + by * 6 + bz * 4) * amp;
      arr[i + 1] = by + Math.sin(t * 8 + bx * 5 + bz * 3) * amp * 0.6;
      arr[i + 2] = bz * f + Math.sin(t * 7.5 + bx * 4 + by * 5) * amp;
    }
    shellGeo.attributes.position.needsUpdate = true;
    core.rotation.y = t * 0.9;
    core.rotation.x = Math.sin(t * 1.3) * 0.15;
    blinkT -= dt;
    const blink = blinkT < 0.12 ? 0.1 : 1;
    if (blinkT < 0) blinkT = 2 + Math.random() * 3;
    for (const e of eyes) e.scale.y = p.hp <= 2 && !p.dead ? 0.7 : blink;
    flash = Math.max(0, flash - dt * 4);
    applySlime(state.char.slime);
    shellMat.emissive.setRGB(flash * 0.6, flash * 0.1, flash * 0.05);

    // NPCs: atmen, blinzeln, laufen kleine Runden, winken und schauen den Spieler an, wenn er nah ist
    for (const m of npcMeshes) {
      const u = m.userData, n = u.n;
      const d = Math.hypot(p.x - n.x, p.z - n.z);
      const near = d < 4.5;
      const dtc = Math.min(dt, 0.05);
      // Bummeln um den Standort (nur optisch), bleibt stehen wenn jemand in der Nähe ist
      let moving = false;
      if (!near && n.id !== 'wache') {
        u.ang += dtc * 0.25;
        const tx = u.hx + Math.cos(u.ang * 1.3 + n.x) * 0.9, tz = u.hz + Math.sin(u.ang + n.z) * 0.9;
        const dx = tx - m.position.x, dz = tz - m.position.z, dd = Math.hypot(dx, dz);
        if (dd > 0.05) {
          const st = Math.min(dd, dtc * 0.7);
          m.position.x += dx / dd * st; m.position.z += dz / dd * st; moving = true;
          const want = Math.atan2(dx, dz); let df = want - m.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df));
          m.rotation.y += df * Math.min(1, dtc * 6);
        }
      } else if (d < 7) {
        const target = Math.atan2(p.x - m.position.x, p.z - m.position.z);
        let diff = target - m.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        m.rotation.y += diff * Math.min(1, dtc * 5);
      }
      u.mv += ((moving ? 1 : 0) - u.mv) * Math.min(1, dtc * 6);
      u.ph += dtc * (moving ? 7 : 1.5);
      const sw = Math.sin(u.ph) * 0.6 * u.mv;
      u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
      u.armL.rotation.x = -sw * 0.8 + Math.sin(t * 1.7 + n.x) * 0.04; 
      u.wave = near ? Math.min(1, u.wave + dtc * 4) : Math.max(0, u.wave - dtc * 3);
      // Winken mit dem rechten Arm: hochheben und hin- und herschwenken
      u.armR.rotation.x = sw * 0.8 * (1 - u.wave) - 2.5 * u.wave;
      u.armR.rotation.z = u.wave * Math.sin(t * 9) * 0.45;
      u.inner.position.y = Math.abs(Math.sin(u.ph)) * 0.05 * u.mv + Math.sin(t * 2 + n.x) * 0.015;
      u.body.scale.y = 1 + Math.sin(t * 2.2 + n.z) * 0.012;
      // Kopf folgt dem Spieler, sonst leichtes Umschauen
      const look = d < 7 ? Math.atan2(p.x - m.position.x, p.z - m.position.z) - m.rotation.y : Math.sin(t * 0.6 + n.x) * 0.5;
      u.head.rotation.y += (Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(look), Math.cos(look)))) - u.head.rotation.y) * Math.min(1, dtc * 6);
      u.head.rotation.x = near ? -0.12 : Math.sin(t * 0.8 + n.z) * 0.05;
      u.blink -= dtc;
      const bl = u.blink < 0.12 && u.blink > 0 ? 0.1 : 1;
      u.eyeL.scale.y = u.eyeR.scale.y = 0.1 * bl;
      if (u.blink < -0.05) u.blink = 2 + Math.random() * 4;
    }
    // Umgebungsleben: schwebende Partikel je Gebiet (Glühwürmchen, Glut, Kristallfunkeln, Staub, Seelenlichter)
    const AMB = { dorf: [[0xf0e070, 0xffffff], 0.5, 0.05, 1.8], wald: [[0xe8e070, 0xb8f090], 0.5, 0.05, 1.6], kristall: [[0xa8d8f0, 0xffffff], 0.4, -0.05, 1.6], glut: [[0xe07030, 0xf0b030], 2.2, -0.8, 1.2], tempel: [[0xd8c080, 0xf0e0b0], 0.6, 0.1, 1.2], schatten: [[0xb8a0e8, 0xe8e0f4], 0.35, 0.1, 1.8] };
    const am = AMB[theme.id] || AMB.wald;
    if (Math.random() < dt * 11) {
      const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 11;
      spark(p.x + Math.cos(a) * r, 0.2 + Math.random() * am[3], p.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.4, am[1] * (0.4 + Math.random()), (Math.random() - 0.5) * 0.4, am[0][(Math.random() * am[0].length) | 0], 0.06 + Math.random() * 0.05, 2.5 + Math.random() * 3, am[2]);
    }
    // Staubwölkchen unter den Füßen beim Rollen
    if (p.rollT > 0 && Math.random() < dt * 40) spark(p.x, 0.1, p.z, (Math.random() - 0.5) * 1.2, 0.8, (Math.random() - 0.5) * 1.2, 0xd8c8a8, 0.12, 0.35, 2);
    // Rissige Wand: bröselt, Staub und kleine Steine rieseln, ein violetter Schimmer dringt durch
    if (state.world.secret && !state.world.secret.broken) {
      const sc = state.world.secret, cx = sc.gx + 1, cz = sc.gz + 0.5;
      if (Math.hypot(p.x - cx, p.z - cz) < 16 && Math.random() < dt * 14) {
        const px = sc.gx + Math.random() * 2, py = 0.3 + Math.random() * 1.8, zz = cz + (Math.random() < 0.5 ? -0.55 : 0.55);
        if (Math.random() < 0.3) spark(px, py, zz, 0, -0.5, 0, 0x6a5e48, 0.08, 0.7, 9); // Steinchen fällt
        else spark(px, py, zz, (Math.random() - 0.5) * 0.3, -0.2, 0, 0xcfc4ac, 0.1, 1.4, 0.3); // Staub
        if (Math.random() < 0.12) spark(sc.gx + Math.random() * 2, 0.4 + Math.random() * 1.2, zz, 0, 0.5, 0, 0xb070ff, 0.07, 1.0, -0.2); // Schimmer
      }
    }
    for (const m of portalMeshes) {
      const pt = m.userData.pt;
      m.userData.plane.material.opacity = 0.4 + Math.sin(t * 3) * 0.1;
      if (Math.hypot(p.x - pt.x, p.z - pt.z) < 16 && Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2;
        spark(pt.x + Math.cos(a) * 1.0, 0.3, pt.z + (Math.random() - 0.5) * 0.3, 0, 1.5 + Math.random(), 0, pt.to === 'dungeon' ? 0x9ad4c4 : 0xe0b070, 0.1, 1.2, -0.5);
      }
    }

    sync(enemies, state.enemies, (e) => makeEnemy(e, theme), (m, e) => {
      const u = m.userData, dtc = Math.min(dt, 0.05);
      // Bewegung aus Positionsänderung ableiten (funktioniert auch für Netzwerk-Gegner)
      const vx = (e.x - u.px) / Math.max(dtc, 1e-3), vz = (e.z - u.pz) / Math.max(dtc, 1e-3);
      u.px = e.x; u.pz = e.z;
      const sp = Math.min(8, Math.hypot(vx, vz));
      u.mv += (Math.min(1, sp / 2.2) - u.mv) * Math.min(1, dtc * 8);
      u.ph += dtc * (2 + sp * 3.2);
      u.age += dtc;
      m.position.set(e.x, 0, e.z);
      // Blickrichtung: aggressive Gegner zum Spieler, ruhige sehen sich um
      const face = e.aggro ? Math.atan2(p.x - e.x, p.z - e.z) : Math.sin(t * 0.4 + e.id * 1.7) * 1.4 + e.id;
      let df = face - m.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df));
      m.rotation.y += df * Math.min(1, dtc * (e.aggro ? 10 : 2));
      const inner = u.inner;
      const w = Math.sin(u.ph);
      // Laufzyklus: Beine schwingen und heben sich, Körper wippt und lehnt sich in Laufrichtung
      for (let i = 0; i < u.legs.length; i++) {
        const L = u.legs[i], s2 = Math.sin(u.ph + (i % 2) * Math.PI + (i >> 1) * 1.1);
        L.m.position.z = L.z + s2 * 0.16 * u.mv;
        L.m.position.y = L.y + Math.max(0, Math.cos(u.ph + (i % 2) * Math.PI + (i >> 1) * 1.1)) * 0.07 * u.mv;
      }
      const idle = Math.sin(t * 2.1 + e.id * 1.3);
      let by = Math.abs(w) * 0.09 * u.mv + idle * 0.02;
      let lean = -0.14 * u.mv, roll = w * 0.07 * u.mv, sx = 1, sy = 1 + idle * 0.025, sz = 1;
      if (u.floaty) { by = 0.28 + Math.sin(t * 2.2 + e.id) * 0.1 + u.mv * 0.05; roll = Math.sin(t * 1.6 + e.id) * 0.06 + w * 0.04 * u.mv; }
      // Anlauf-Posen: Brecher bäumt sich auf / stürmt, Schützen blähen sich vor dem Schuss auf
      if (e.chS === 1) { lean = 0.4; by += 0.08; sy = 1.1; }
      else if (e.chS === 2) { lean = -0.5; sz = 1.25; sy = 0.88; by = 0; }
      else if (e.chS === 3) { lean = 0.1; sy = 0.92; sx = 1.06; }
      if (e.shootT !== undefined && e.shootT < 0.35 && e.shootT > 0 && e.aggro) { const k = 1 - e.shootT / 0.35; sx = sz = 1 + k * 0.18; sy = 1 - k * 0.08; }
      // Rückstoß bei Treffern
      const hit = Math.max(0, Math.min(1, (e.hitT || 0) / 0.15));
      if (hit > 0) { inner.position.z = -0.22 * hit; sy *= 1 - 0.15 * hit; sx *= 1 + 0.1 * hit; lean += 0.25 * hit; } else inner.position.z = 0;
      // Auftauchen: kurzes Aufpoppen mit Überschwingen
      const pop = Math.min(1, u.age / 0.4);
      const ease = pop >= 1 ? 1 : 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2);
      inner.position.y = by;
      inner.rotation.x = lean; inner.rotation.z = roll;
      inner.scale.set(sx * ease, sy * ease, sz * ease);
      u.flashM.visible = e.hitT > 0 || e.expose > 0;
      u.flashM.material.color.setHex(e.expose > 0 ? 0xffc820 : 0xffffff);
      const bar = u.bar;
      bar.visible = e.hp < e.maxHp;
      bar.scale.x = 0.9 * Math.max(0, e.hp / e.maxHp);
      bar.rotation.y = -m.rotation.y + Math.PI / 4;
    }, (m) => {
      // Sterbeanimation statt sofortigem Verschwinden
      if (m.userData.flashM) { m.userData.flashM.visible = true; m.userData.flashM.material.color.setHex(0xffffff); m.userData.bar.visible = false; }
      dying.push({ m, t: 0, spin: (Math.random() - 0.5) * 8 });
      burst(m.position.x, m.position.z, 12, [0xe9d8b0, shade(theme.enemy, 1.1)], 3, 3, 0.12, 0.5, 0.6);
    });
    for (let i = dying.length - 1; i >= 0; i--) {
      const d = dying[i]; d.t += Math.min(dt, 0.05);
      const k = Math.min(1, d.t / 0.45), inn = d.m.userData.inner;
      inn.scale.set(1 + k * 0.35, Math.max(0.02, 1 - k * k), 1 + k * 0.35);
      inn.rotation.y = d.spin * k; inn.rotation.x = -0.5 * k;
      if (d.m.userData.flashM) d.m.userData.flashM.material.opacity = 0.6 * (1 - k);
      if (k >= 1) { scene.remove(d.m); dying.splice(i, 1); }
    }
    sync(shots, state.shots, makeShot, (m, sh) => updateShot(m, sh, t));
    sync(eshots, state.eshots, makeSeed, (m, sh) => { m.position.set(sh.x, 0.7, sh.z); m.rotation.y = t * 6; m.rotation.x = t * 4; });
    sync(
      loot, state.loot,
      () => { const m = new THREE.Mesh(gemGeo, gemMat); m.castShadow = true; return m; },
      (m, l) => { m.position.set(l.x, 0.45 + Math.sin(t * 4 + l.id) * 0.08, l.z); m.rotation.y = t * 2; },
    );

    sync(
      drops, state.drops,
      (d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: vivid(RARITY[d.item.r].color), emissive: RARITY[d.item.r].color, emissiveIntensity: 0.35, roughness: 0.4 })); m.castShadow = true; return m; },
      (m, d) => {
        m.position.set(d.x, 0.5 + Math.sin(t * 3 + d.id) * 0.1, d.z); m.rotation.y = t * 1.5; m.rotation.x = 0.4;
        if (d.item.r >= 2 && Math.random() < 0.25) spark(d.x, 0.2, d.z, 0, 2, 0, RARITY[d.item.r].color, 0.1, 0.7, -0.5);
      },
    );
    sync(remotes, state.remotes || [], makeRemote, (m, r) => {
      const gg = r.g || 0.65;
      m.position.set(r.x, 0, r.z);
      const u = m.userData;
      u.pv.scale.setScalar(gg);
      u.pv.position.y = 0.6 * gg + (r.rl ? 0 : Math.abs(Math.sin(t * 6 + r.x)) * 0.05 * Math.min(1, Math.hypot(0, 0) + 1));
      u.pv.rotation.y = r.fa || 0;
      // Rolle: flach gedrückt und kippend, mit Staubspur
      u.pv.scale.y = r.rl ? gg * 0.6 : gg;
      u.pv.rotation.x = r.rl ? (t * 18) % (Math.PI * 2) : 0;
      if (r.rl && Math.random() < 0.35) burst(r.x, r.z, 2, [0xe9c9a0, 0xb89a74], 1.2, 0.8, 0.1, 0.35, 0.1);
      if (u.hat !== (r.ht || '')) { u.hat = r.ht || ''; u.hg.clear(); fillHat(u.hg, u.hat); }
    });
    sync(chests, state.chests, makeChest, (m, c) => {
      m.position.set(c.x, 0, c.z);
      m.userData.lid.rotation.x = c.open ? -1.25 : 0;
      if (!c.open && c.locked === false && c.kind === 'locked' && Math.random() < 0.15) spark(c.x, 0.7, c.z, 0, 1.5, 0, 0xffe060, 0.1, 0.6, -0.5);
    });
    sync(braziers, state.braziers, makeBrazier, (m, b) => {
      m.position.set(b.x, 0, b.z);
      m.userData.flame.visible = b.lit;
      if (b.lit) {
        m.userData.flame.scale.setScalar(0.9 + Math.sin(t * 12 + b.x) * 0.15);
        if (Math.random() < 0.4) spark(b.x, 1.5, b.z, (Math.random() - 0.5) * 0.6, 1.6, (Math.random() - 0.5) * 0.6, Math.random() < 0.5 ? 0xff9a20 : 0xffd040, 0.1, 0.6, -0.6);
      }
    });
    sync(traps, state.traps, makeTrap, (m, tr) => {
      m.position.set(tr.x, 0, tr.z);
      const st = trapState(state, tr);
      m.userData.plate.material = std(st === 1 ? 0xc03a2a : 0x3a3a3c);
      const y = st === 0 ? -0.3 : st === 1 ? 0.0 : 0.3;
      m.userData.sp.forEach((sp, i) => { sp.position.y = y + (i === 4 ? 0.05 : 0); });
    });
    sync(teles, state.tele, makeTele, (m, tl) => {
      const k = 1 - tl.t / tl.t0;
      const f = m.userData.fill;
      f.material.opacity = 0.18 + 0.4 * k;
      if (tl.kind === 'circle') {
        m.position.set(tl.x, 0.05, tl.z);
        f.scale.set(tl.r * (0.25 + 0.75 * k), 1, tl.r * (0.25 + 0.75 * k));
      } else {
        m.position.set(tl.x + tl.dx * tl.len / 2, 0.06, tl.z + tl.dz * tl.len / 2);
        m.rotation.y = Math.atan2(tl.dx, tl.dz);
        f.scale.set(tl.w * (0.3 + 0.7 * k), 0.05, tl.len);
      }
    });
    sync(
      zones, state.zones,
      (z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.06, 6), new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.55 })); return m; },
      (m, z) => { m.position.set(z.x, 0.05, z.z); m.scale.set(z.r, 1, z.r); m.material.opacity = 0.25 + 0.3 * Math.min(1, z.t / 0.8); m.rotation.y = t; if (Math.random() < 0.2) spark(z.x + (Math.random() - 0.5) * z.r, 0.2, z.z + (Math.random() - 0.5) * z.r, 0, 1.5, 0, z.color, 0.12, 0.5, -0.6); },
    );

    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.userData.life -= dt;
      const k = 1 - Math.max(0, r.userData.life) / 0.35;
      r.scale.setScalar(0.3 + k * r.userData.max);
      r.rotation.z += (r.userData.spin || 0) * dt;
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
      m4.compose(v3.set(q.x, q.y, q.z), qI, v3s.set(sz, sz, sz));
      pm.setMatrixAt(n, m4);
      pm.setColorAt(n, tmpC.setHex(q.color));
      n++;
      next.push(q);
    }
    parts = next;
    pm.count = n;
    pm.instanceMatrix.needsUpdate = true;
    if (pm.instanceColor) pm.instanceColor.needsUpdate = true;

    // Isometrische Kamera und Licht/Schatten folgen dem Spieler
    camTarget.lerp(v3.set(p.x, 0, p.z), 1 - Math.exp(-dt * 6));
    shake = Math.max(0, shake - dt * 1.2);
    const sx = (Math.random() - 0.5) * shake;
    const sz = (Math.random() - 0.5) * shake;
    camera.position.set(camTarget.x + 22 + sx, 22, camTarget.z + 22 + sz);
    camera.lookAt(camTarget.x + sx, 0, camTarget.z + sz);
    camera.updateMatrixWorld();
    sun.position.set(camTarget.x - 10, 26, camTarget.z + 8);
    sun.target.position.set(camTarget.x, 0, camTarget.z);
    drawOutlined(scene);
  }

  function screenToGround(nx, ny) {
    ray.setFromCamera({ x: nx, y: ny }, camera);
    return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  // Weltpunkt -> Bildschirmpixel (für NPC-Namen)
  const pv = new THREE.Vector3();
  function project(x, y, z) {
    pv.set(x, y, z).project(camera);
    return { x: (pv.x * 0.5 + 0.5) * parent.clientWidth, y: (-pv.y * 0.5 + 0.5) * parent.clientHeight, visible: pv.z < 1 };
  }

  // Grafikeinstellungen: Schatten an/aus, Auflösung (1 = volle Gerätedichte, 0.6 = sparsam)
  function setQuality({ shadows = true, res = 1, outline = 'dunkel', outlineWidth = 1.7 } = {}) {
    drawOutlined.setStyle(outline, outlineWidth);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2) * res);
    sun.castShadow = shadows;
    scene.traverse((o) => { if (o.material) { for (const m of [].concat(o.material)) m.needsUpdate = true; } });
  }
  return { setTheme, render, screenToGround, project, setQuality, debugCounts: () => ({ parts: parts.length, rings: rings.length }) };
}
