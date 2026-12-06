// Eingabe: Tastatur, Maus, Touch (Joystick + 2 Buttons) und Gamepad -> ein einheitliches Input-Objekt.
const DEAD = 0.18;
const dz = (v) => (Math.abs(v) > DEAD ? v : 0);

export function createInput(area, controlsRoot) {
  const keys = new Set();
  const st = { ptr: null, ptrT: -1e9, mouseBtn: 0, restart: false, joy: null, joyVec: { x: 0, y: 0 }, t1: false, t2: false };

  addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') st.restart = true;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); st.mouseBtn = 0; });

  area.style.touchAction = 'none';
  area.addEventListener('contextmenu', (e) => e.preventDefault());

  const ndc = (e) => {
    const r = area.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };

  // Touch-UI nur auf Touch-Geräten
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  let joyBase = null, joyKnob = null, btn1 = null, btn2 = null;
  if (isTouch) {
    joyBase = document.createElement('div');
    joyBase.className = 'joy-base';
    joyKnob = document.createElement('div');
    joyKnob.className = 'joy-knob';
    joyBase.appendChild(joyKnob);
    controlsRoot.appendChild(joyBase);
    const mk = (cls, label, key) => {
      const b = document.createElement('div');
      b.className = 'abtn ' + cls;
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); b.setPointerCapture(e.pointerId); st[key] = true; });
      const up = () => { st[key] = false; };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      controlsRoot.appendChild(b);
      return b;
    };
    btn1 = mk('b1', 'Schuss', 't1');
    btn2 = mk('b2', 'Schlag', 't2');
  }

  area.addEventListener('pointerdown', (e) => {
    st.restart = true;
    if (e.pointerType === 'mouse') {
      st.mouseBtn |= e.button === 2 ? 2 : 1;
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
    // groundFn(ndcX, ndcY) -> {x,z} Punkt auf dem Boden unter dem Mauszeiger
    read(groundFn, player) {
      const now = performance.now();
      let mx = 0, mz = 0, ax = 0, az = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
      mx += st.joyVec.x;
      mz += st.joyVec.y;
      let a1 = keys.has('Space') || (st.mouseBtn & 1) !== 0 || st.t1;
      let a2 = keys.has('KeyE') || keys.has('ShiftLeft') || keys.has('ShiftRight') || (st.mouseBtn & 2) !== 0 || st.t2;
      let restart = st.restart;

      const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
      if (gp) {
        mx += dz(gp.axes[0] || 0);
        mz += dz(gp.axes[1] || 0);
        ax = dz(gp.axes[2] || 0);
        az = dz(gp.axes[3] || 0);
        a1 = a1 || !!(gp.buttons[0] && gp.buttons[0].pressed) || !!(gp.buttons[7] && gp.buttons[7].pressed);
        a2 = a2 || !!(gp.buttons[2] && gp.buttons[2].pressed) || !!(gp.buttons[1] && gp.buttons[1].pressed) || !!(gp.buttons[6] && gp.buttons[6].pressed);
        restart = restart || !!(gp.buttons[9] && gp.buttons[9].pressed);
      }
      if (!ax && !az && st.ptr && now - st.ptrT < 3000) {
        const g = groundFn(st.ptr.x, st.ptr.y);
        if (g) { ax = g.x - player.x; az = g.z - player.z; }
      }
      st.restart = false;
      return { mx, mz, ax, az, a1, a2, restart };
    },
    setCooldowns(r1, r2) {
      if (btn1) btn1.style.opacity = r1 > 0 ? 0.45 : 1;
      if (btn2) btn2.style.opacity = r2 > 0 ? 0.45 : 1;
    },
  };
}
