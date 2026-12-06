import { ensureSignedIn } from './firebase/index.js';
import { createState, step, CFG } from './game/sim.js';
import { HOUR_MS, themeForHour } from './game/theme.js';
import { createRenderer } from './game/render.js';
import { createInput } from './game/input.js';

const STEP = 1 / 60;
const $ = (id) => document.getElementById(id);
const q = (k) => document.querySelector(`[data-k="${k}"]`);

// ?h=3 erzwingt ein festes Dungeon-Gebiet, ?start=dungeon startet direkt im Dungeon (zum Testen)
const params = new URLSearchParams(location.search);
const forcedParam = params.get('h');
const forced = forcedParam !== null && !Number.isNaN(parseInt(forcedParam, 10)) ? parseInt(forcedParam, 10) : null;
const currentHour = () => (forced !== null ? forced : Math.floor(Date.now() / HOUR_MS));

const renderer = createRenderer($('game'));
const slots = { atk: q('atk'), heavy: q('heavy'), roll: q('roll'), fire: q('fire'), use: q('use') };
const input = createInput($('game'), slots);

let run = 0;
let state = createState(currentHour(), {}, params.get('start') === 'dungeon' ? 'dungeon' : 'village', 0);
renderer.setTheme(state);

let toastTimer = 0;
function toast(text, ms = 3500) {
  const el = $('toast');
  el.textContent = text;
  el.style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.opacity = 0), ms);
}

// NPC-Namensschilder
let labels = [];
function buildLabels() {
  for (const l of labels) l.el.remove();
  labels = state.world.npcs.map((n) => {
    const el = document.createElement('div');
    el.className = 'label';
    el.innerHTML = `${n.name}<small>${n.role}</small>`;
    $('labels').appendChild(el);
    return { el, n };
  });
}
function enter(mode) {
  const carry = { gold: state.gold, kills: state.kills, hp: state.player.hp };
  if (mode === 'dungeon') run++;
  state = createState(currentHour(), carry, mode, run);
  renderer.setTheme(state);
  buildLabels();
  toast(mode === 'village' ? 'Dorf auf der Himmelsinsel' : state.theme.name);
}
buildLabels();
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
const setCd = (el, cd, max) => el.style.setProperty('--cd', Math.min(1, cd / max) * 100 + '%');

let heartsKey = '';
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  acc += dt;

  const inp = input.read(renderer.screenToGround, state.player);
  if (!inp.ax && !inp.az) {
    const e = nearestEnemy(state);
    if (e) { inp.ax = e.x - state.player.x; inp.az = e.z - state.player.z; }
  }
  while (acc >= STEP) {
    step(state, inp, STEP);
    acc -= STEP;
  }

  for (const ev of state.events) {
    if (ev.type === 'talk') toast(`${ev.name} (${ev.role}): ${ev.text}`, 5000);
    else if (ev.type === 'cleared') toast('Dungeon gesäubert! +5 Gold. Das Portal bringt dich zurück ins Dorf.', 5000);
  }
  if (state.travel) { enter(state.travel); requestAnimationFrame(frame); return; }

  const p = state.player;
  const village = state.mode === 'village';
  if (heartsKey !== p.hp + '/' + p.maxHp) {
    heartsKey = p.hp + '/' + p.maxHp;
    $('hearts').innerHTML = Array.from({ length: p.maxHp }, (_, i) => `<div class="heart${i < p.hp ? ' full' : ''}"></div>`).join('');
  }
  $('stats').textContent = village
    ? `Gold ${state.gold}  ·  Besiegt ${state.kills}`
    : `Gold ${state.gold}  ·  Besiegt ${state.kills}  ·  Gegner übrig ${state.enemies.length}`;
  const next = forced !== null ? '' : ` · Wandlung in ${fmt((Math.floor(Date.now() / HOUR_MS) + 1) * HOUR_MS - Date.now())}`;
  $('theme').textContent = village ? `Dorf · Portal führt nach: ${themeForHour(currentHour()).name}${next}` : state.theme.name;
  $('death').style.display = p.dead ? 'flex' : 'none';
  setCd(slots.atk, p.cdAtk, CFG.atkCd);
  setCd(slots.heavy, p.cdHeavy, CFG.heavyCd);
  setCd(slots.roll, p.cdRoll, CFG.rollCd);
  setCd(slots.fire, p.cdFire, CFG.fireCd);

  const near = state.near;
  slots.use.classList.toggle('on', !!near);
  $('hint').style.display = near ? 'block' : 'none';
  $('hint').textContent = near ? (near.type === 'portal' ? `E – ${near.label}` : `E – Mit ${near.npc.name} sprechen`) : '';
  for (const l of labels) {
    const d = Math.hypot(l.n.x - p.x, l.n.z - p.z);
    const sp = renderer.project(l.n.x, 2.5, l.n.z);
    l.el.style.display = sp.visible && d < 14 ? 'block' : 'none';
    l.el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -100%)`;
  }

  renderer.render(state, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test-Zugriff (nur lesen): erlaubt automatisierte Prüfungen im Browser
window.__slimebound = { get state() { return state; } };
