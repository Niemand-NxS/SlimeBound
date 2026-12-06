import { ensureSignedIn } from './firebase/index.js';
import { createState, step, CFG } from './game/sim.js';
import { HOUR_MS } from './game/theme.js';
import { createRenderer } from './game/render.js';
import { createInput } from './game/input.js';

const STEP = 1 / 60;
const $ = (id) => document.getElementById(id);
const q = (k) => document.querySelector(`[data-k="${k}"]`);

// ?h=3 erzwingt ein festes Gebiet (zum Testen der stündlichen Verwandlung)
const forcedParam = new URLSearchParams(location.search).get('h');
const forced = forcedParam !== null && !Number.isNaN(parseInt(forcedParam, 10)) ? parseInt(forcedParam, 10) : null;
const currentHour = () => (forced !== null ? forced : Math.floor(Date.now() / HOUR_MS));

const renderer = createRenderer($('game'));
const slots = { atk: q('atk'), heavy: q('heavy'), roll: q('roll'), fire: q('fire') };
const input = createInput($('game'), slots);
let state = createState(currentHour());
renderer.setTheme(state);

let toastTimer = 0;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.opacity = 0), 3500);
}
toast(state.theme.name);

// Backend im Hintergrund: Solo-Spiel läuft immer, auch ohne Verbindung
ensureSignedIn()
  .then((u) => { $('net').textContent = u ? 'Online' : 'Solo'; })
  .catch(() => { $('net').textContent = 'Solo (offline)'; });

function nearestEnemy(s) {
  const p = s.player;
  let best = null;
  let bd = 16;
  for (const e of s.enemies) {
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function setCd(el, cd, max) {
  el.style.setProperty('--cd', Math.min(1, cd / max) * 100 + '%');
}

let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  acc += dt;

  // Stündliche Verwandlung des Gebiets
  const h = currentHour();
  if (h !== state.hour) {
    state = createState(h, { gold: state.gold, kills: state.kills, hp: state.player.hp });
    renderer.setTheme(state);
    toast(`Das Gebiet verwandelt sich: ${state.theme.name}`);
  }

  const inp = input.read(renderer.screenToGround, state.player);
  if (!inp.ax && !inp.az) {
    const e = nearestEnemy(state);
    if (e) { inp.ax = e.x - state.player.x; inp.az = e.z - state.player.z; }
  }
  while (acc >= STEP) {
    step(state, inp, STEP);
    acc -= STEP;
  }

  const p = state.player;
  $('hearts').textContent = '♥'.repeat(Math.max(0, p.hp)) + '♡'.repeat(Math.max(0, p.maxHp - p.hp));
  $('stats').textContent = `Gold ${state.gold}  ·  Welle ${state.wave}  ·  Besiegt ${state.kills}`;
  $('theme').textContent = forced !== null ? `${state.theme.name} (Testmodus)` : `${state.theme.name} · Wandlung in ${fmt((state.hour + 1) * HOUR_MS - Date.now())}`;
  $('death').style.display = p.dead ? 'flex' : 'none';
  setCd(slots.atk, p.cdAtk, CFG.atkCd);
  setCd(slots.heavy, p.cdHeavy, CFG.heavyCd);
  setCd(slots.roll, p.cdRoll, CFG.rollCd);
  setCd(slots.fire, p.cdFire, CFG.fireCd);

  renderer.render(state, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
