// Darstellung mit Three.js. Liest nur den Simulationszustand, verändert ihn nie.
import * as THREE from 'three';

const SLIME = 0x6fb36a;

export function createRenderer(parent) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 150);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x3a3a3a, 0.9);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(9, 20, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 60;
  scene.add(hemi, sun);

  const geo = {
    body: new THREE.SphereGeometry(0.8, 32, 24),
    eye: new THREE.SphereGeometry(0.16, 12, 10),
    pupil: new THREE.SphereGeometry(0.08, 10, 8),
    enemy: new THREE.IcosahedronGeometry(0.6, 1),
    shot: new THREE.SphereGeometry(0.22, 16, 12),
    gem: new THREE.OctahedronGeometry(0.26),
    ring: new THREE.RingGeometry(0.92, 1, 48),
  };
  const mat = {
    white: new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.4 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.3 }),
    shot: new THREE.MeshStandardMaterial({ color: 0x9ad28f, roughness: 0.2, emissive: 0x2f5a2c, emissiveIntensity: 0.4 }),
    gem: new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.4, roughness: 0.35 }),
  };

  function addEyes(parentMesh, scale) {
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(geo.eye, mat.white);
      eye.position.set(sx * 0.3 * scale, 0.2 * scale, 0.68 * scale);
      eye.scale.setScalar(scale);
      const pupil = new THREE.Mesh(geo.pupil, mat.black);
      pupil.position.set(0, 0, 0.11);
      eye.add(pupil);
      parentMesh.add(eye);
    }
  }

  // Spieler-Slime
  const slime = new THREE.Group();
  const body = new THREE.Mesh(
    geo.body,
    new THREE.MeshPhysicalMaterial({ color: SLIME, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1, transparent: true, opacity: 0.93 }),
  );
  body.castShadow = true;
  addEyes(body, 1);
  slime.add(body);
  scene.add(slime);

  let env = null;
  const enemies = new Map();
  const shots = new Map();
  const loot = new Map();
  const rings = [];
  const camTarget = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }

  function clearEntities() {
    for (const m of [enemies, shots, loot]) {
      for (const o of m.values()) scene.remove(o);
      m.clear();
    }
  }

  function setTheme(state) {
    const t = state.theme;
    if (env) { scene.remove(env); disposeGroup(env); }
    env = new THREE.Group();
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(state.arenaR, 64),
      new THREE.MeshStandardMaterial({ color: t.ground, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    env.add(ground);
    const outer = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: t.wall, roughness: 1 }),
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.05;
    env.add(outer);
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(state.arenaR + 0.6, state.arenaR + 1.2, 3, 64, 1, true),
      new THREE.MeshStandardMaterial({ color: t.wall, roughness: 1, side: THREE.DoubleSide }),
    );
    wall.position.y = 1.5;
    wall.castShadow = true;
    env.add(wall);
    const rockMat = new THREE.MeshStandardMaterial({ color: t.rock, roughness: 0.9, flatShading: true });
    for (const o of state.obstacles) {
      let m;
      if (o.kind === 0) {
        m = new THREE.Mesh(new THREE.DodecahedronGeometry(o.r, 0), rockMat);
        m.position.set(o.x, o.r * 0.8, o.z);
        m.rotation.y = o.x;
      } else if (o.kind === 1) {
        m = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.8, o.r, 2.6, 8), rockMat);
        m.position.set(o.x, 1.3, o.z);
      } else {
        m = new THREE.Mesh(new THREE.ConeGeometry(o.r, o.r * 2.4, 7), rockMat);
        m.position.set(o.x, o.r * 1.2, o.z);
      }
      m.castShadow = true;
      m.receiveShadow = true;
      env.add(m);
    }
    scene.add(env);
    scene.background = new THREE.Color(t.fog);
    scene.fog = new THREE.Fog(t.fog, 22, 48);
    hemi.color.setHex(t.light);
    sun.color.setHex(t.light);
    clearEntities();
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
      if (!seen.has(id)) {
        scene.remove(m);
        if (m.userData.mat) m.userData.mat.dispose();
        map.delete(id);
      }
    }
  }

  function makeEnemy(state) {
    return () => {
      const g = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color: state.theme.enemy, roughness: 0.7, flatShading: true });
      const b = new THREE.Mesh(geo.enemy, m);
      b.castShadow = true;
      addEyes(b, 0.8);
      g.add(b);
      g.userData.mat = m;
      return g;
    };
  }

  function resize() {
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    const c = renderer.domElement;
    if (c.width !== Math.floor(w * renderer.getPixelRatio()) || c.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }

  function render(state, dt) {
    resize();
    const p = state.player;
    const t = state.time;

    // Slime: Quetschen/Strecken je nach Tempo, leichtes Atmen
    const speed = Math.hypot(p.vx, p.vz);
    let sy = 0.92 + 0.07 * Math.sin(t * 5) - Math.min(speed * 0.012, 0.12);
    if (p.dead) sy = 0.25;
    const sxz = 1 / Math.sqrt(sy);
    body.scale.set(sxz, sy, sxz);
    body.position.y = 0.8 * sy;
    slime.position.set(p.x, 0, p.z);
    slime.rotation.y = Math.atan2(p.fx, p.fz);
    slime.visible = p.invuln <= 0 || Math.floor(t * 20) % 2 === 0;

    sync(enemies, state.enemies, makeEnemy(state), (m, e) => {
      m.position.set(e.x, 0.6 + Math.abs(Math.sin(t * 6 + e.id)) * 0.12, e.z);
      m.rotation.y = Math.atan2(p.x - e.x, p.z - e.z);
      m.userData.mat.emissive.setHex(e.hitT > 0 ? 0xffffff : 0x000000);
      m.userData.mat.emissiveIntensity = 0.5;
    });
    sync(shots, state.shots, () => new THREE.Mesh(geo.shot, mat.shot), (m, s) => m.position.set(s.x, 0.7, s.z));
    sync(
      loot,
      state.loot,
      () => { const m = new THREE.Mesh(geo.gem, mat.gem); m.castShadow = true; return m; },
      (m, l) => { m.position.set(l.x, 0.45 + Math.sin(t * 4 + l.id) * 0.08, l.z); m.rotation.y = t * 2; },
    );

    for (const ev of state.events) {
      if (ev.type === 'slam') {
        const r = new THREE.Mesh(geo.ring, new THREE.MeshBasicMaterial({ color: 0xd8f0cf, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
        r.rotation.x = -Math.PI / 2;
        r.position.set(ev.x, 0.06, ev.z);
        r.userData = { life: 0.35, max: ev.r };
        scene.add(r);
        rings.push(r);
      }
    }
    state.events.length = 0;
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.userData.life -= dt;
      const k = 1 - Math.max(0, r.userData.life) / 0.35;
      r.scale.setScalar(0.3 + k * r.userData.max);
      r.material.opacity = 0.8 * (1 - k);
      if (r.userData.life <= 0) {
        scene.remove(r);
        r.material.dispose();
        rings.splice(i, 1);
      }
    }

    camTarget.lerp(new THREE.Vector3(p.x, 0, p.z), 1 - Math.exp(-dt * 6));
    camera.position.set(camTarget.x, 13, camTarget.z + 9.5);
    camera.lookAt(camTarget.x, 0, camTarget.z);
    renderer.render(scene, camera);
  }

  function screenToGround(nx, ny) {
    ray.setFromCamera({ x: nx, y: ny }, camera);
    return ray.ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  return { setTheme, render, screenToGround };
}
