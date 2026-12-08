// Eingabe: Tastatur, Maus, Touch (Joystick + Fähigkeiten-Buttons) und Gamepad.
// Liefert ein einheitliches Input-Objekt in WELT-Koordinaten (Kamera ist isometrisch gedreht).
const DEAD = 0.18;
const dz = (v) => (Math.abs(v) > DEAD ? v : 0);
const ACTS = ['atk', 'heavy', 'roll', 'a1', 'a2', 'a3', 'ult', 'potion', 'use', 'menu'];
const KEYS = {
  atk: ['KeyJ'],
  heavy: ['KeyK'],
  roll: ['Space', 'ShiftLeft', 'ShiftRight'],
  a1: ['KeyQ'],
  a2: ['KeyR'],
  a3: ['KeyF'],
  ult: ['KeyC'],
  potion: ['KeyH'],
  use: ['KeyE'],
  menu: ['KeyI', 'Tab'],
};

// Bildschirm (rechts, unten) -> Welt (x, z) bei Kamera auf (1,1,1) blickend
const toWorld = (sx, sy) => ({ x: (sx + sy) / Math.SQRT2, z: (-sx + sy) / Math.SQRT2 });

export function createInput(area, btns) {
  const keys = new Set();
  const held = {};
  const latch = {};
  const st = { ptr: null, ptrT: -1e9, mouseBtn: 0, restart: false, joy: null, joyVec: { x: 0, y: 0 } };

  addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) for (const a of ACTS) if (KEYS[a].includes(e.code)) latch[a] = true;
    keys.add(e.code);
    if (e.code === 'Enter') st.restart = true;
    if (typeof window.__uiOpen === 'function' && window.__uiOpen()) return;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); st.mouseBtn = 0; for (const a of ACTS) held[a] = false; });

  area.style.touchAction = 'none';
  area.addEventListener('contextmenu', (e) => e.preventDefault());

  const ndc = (e) => {
    const r = area.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };

  // Ability-Buttons (funktionieren per Maus und Touch)
  for (const a of ACTS) {
    const b = btns[a];
    if (!b) continue;
    b.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); b.setPointerCapture(e.pointerId); held[a] = true; latch[a] = true;
      // Handy: Angriffstaste lange halten = starker Schlag (die eigene Schlag-Taste ist dort ausgeblendet)
      if (a === 'atk') { clearTimeout(b._lp); b._lp = setTimeout(() => { if (held.atk) { held.atk = false; latch.heavy = true; } }, 380); }
    });
    const up = () => { held[a] = false; clearTimeout(b._lp); };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  }

  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const joyBase = document.createElement('div');
  joyBase.className = 'joy-base';
  const joyKnob = document.createElement('div');
  joyKnob.className = 'joy-knob';
  joyBase.appendChild(joyKnob);
  document.body.appendChild(joyBase);

  area.addEventListener('pointerdown', (e) => {
    st.restart = true;
    if (e.pointerType === 'mouse') {
      const b = e.button === 2 ? 2 : 1;
      st.mouseBtn |= b;
      latch[b === 2 ? 'heavy' : 'atk'] = true;
      st.ptr = ndc(e);
      st.ptrT = performance.now();
    } else if (isTouch && !st.joy && e.clientX < innerWidth * 0.55) {
      area.setPointerCapture(e.pointerId);
      st.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
      joyBase.style.display = 'block';
      joyBase.style.left = e.clientX - 55 + 'px';
      joyBase.style.top = e.clientY - 55 + 'px';
      joyKnob.style.transform = 'translate(0,0)';
    }
  });
  area.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      st.ptr = ndc(e);
      st.ptrT = performance.now();
    } else if (st.joy && e.pointerId === st.joy.id) {
      let x = (e.clientX - st.joy.ox) / 55;
      let y = (e.clientY - st.joy.oy) / 55;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      st.joyVec = { x, y };
      joyKnob.style.transform = `translate(${x * 40}px, ${y * 40}px)`;
    }
  });
  const end = (e) => {
    if (e.pointerType === 'mouse') st.mouseBtn &= e.button === 2 ? ~2 : ~1;
    else if (st.joy && e.pointerId === st.joy.id) {
      st.joy = null;
      st.joyVec = { x: 0, y: 0 };
      joyBase.style.display = 'none';
    }
  };
  area.addEventListener('pointerup', end);
  area.addEventListener('pointercancel', end);

  return {
    // groundFn(ndcX, ndcY) -> {x,z}: Punkt auf dem Boden unter dem Mauszeiger
    read(groundFn, player) {
      const now = performance.now();
      let sx = 0, sy = 0, gx = 0, gy = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) sx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) sx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) sy -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) sy += 1;
      sx += st.joyVec.x;
      sy += st.joyVec.y;

      const on = {};
      for (const a of ACTS) on[a] = !!(held[a] || latch[a] || KEYS[a]?.some((c) => keys.has(c)));
      if (st.mouseBtn & 1) on.atk = true;
      if (st.mouseBtn & 2) on.heavy = true;
      let restart = st.restart;
      on.use = !!latch.use; // Nutzen/Menü zählen nur als einzelner Tastendruck, nie gehalten
      on.menu = !!latch.menu;

      const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
      if (gp) {
        sx += dz(gp.axes[0] || 0);
        sy += dz(gp.axes[1] || 0);
        gx = dz(gp.axes[2] || 0);
        gy = dz(gp.axes[3] || 0);
        const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
        on.atk = on.atk || b(7) || b(2);
        on.heavy = on.heavy || b(5) || b(1);
        on.roll = on.roll || b(0);
        on.a1 = on.a1 || b(6) || b(3);
        on.a2 = on.a2 || b(8);
        on.a3 = on.a3 || b(10);
        on.ult = on.ult || b(11);
        on.potion = on.potion || b(12);
        const gpUse = b(4);
        if (gpUse && !st.gpUse) on.use = true;
        st.gpUse = gpUse;
        const gpMenu = b(13);
        if (gpMenu && !st.gpMenu) on.menu = true;
        st.gpMenu = gpMenu;
        restart = restart || b(9);
      }

      const m = toWorld(sx, sy);
      let ax = 0, az = 0;
      if (gx || gy) {
        const g = toWorld(gx, gy);
        ax = g.x; az = g.z;
      } else if (st.ptr && now - st.ptrT < 3000) {
        const g = groundFn(st.ptr.x, st.ptr.y);
        if (g) { ax = g.x - player.x; az = g.z - player.z; }
      }
      st.restart = false;
      for (const a of ACTS) latch[a] = false;
      return { mx: m.x, mz: m.z, ax, az, atk: on.atk, heavy: on.heavy, roll: on.roll, a1: on.a1, a2: on.a2, a3: on.a3, ult: on.ult, potion: on.potion, use: on.use, menu: on.menu, restart };
    },
  };
}
