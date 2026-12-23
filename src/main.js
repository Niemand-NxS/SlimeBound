import { playSfx, setSfxVolume } from './sfx.js';
import { ensureSignedIn } from './firebase/index.js';
import { createState, step, CFG, refreshStats, abilCd } from './game/sim.js';
import { ABIL, ENEMIES, WORLD_EVENTS, SLIMES } from './game/data.js';
const ENEMY_NAME = Object.fromEntries(Object.entries(ENEMIES).map(([k, v]) => [k, v.name]));
import { xpNeed, ultOf, MAX_LEVEL, createChar, addXp } from './game/char.js';
import { createUI } from './ui.js';
import { ensureQuests, questProgress, themeById } from './game/town.js';
import { Session } from './net/session.js';
import { BroadcastTransport, RtdbTransport, MqttTransport, RtcMqttTransport } from './net/transport.js';
import { initFirebase, swapRtdb } from './firebase/index.js';
import { loadLocal, saveLocal, saveRemote, loadRemote } from './save.js';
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
const slots = {};
for (const k of ['atk', 'heavy', 'roll', 'a1', 'a2', 'a3', 'ult', 'potion', 'menu', 'use']) slots[k] = q(k);
const input = createInput($('game'), slots);

// ---------- Startbildschirm, Pause-Menü, Einstellungen ----------
const SKEY = 'mucoria.settings.v1';
const settings = { vig: 0.8, shadow: 1, res: 1, dmg: 1, help: 0, music: 0.5, sfx: 0.5, outline: 'dunkel', outlineW: 1.7 };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch { /* egal */ }
let menuOpen = true; // Spiel pausiert, solange das Menü offen ist
function applySettings() {
  $('s-vig').value = String(settings.vig); $('s-shadow').value = String(settings.shadow); $('s-res').value = String(settings.res);
  $('s-dmg').value = String(settings.dmg); $('s-help').value = String(settings.help); $('s-music').value = String(settings.music); $('s-sfx').value = String(settings.sfx); $('s-outline').value = settings.outline; $('s-outline-w').value = String(settings.outlineW);
  setSfxVolume(+settings.sfx);
  renderer.setQuality({ outline: settings.outline, outlineWidth: +settings.outlineW, shadows: !!+settings.shadow, res: +settings.res });
  $('help').style.display = +settings.help ? 'block' : 'none';
  $('dmg').style.display = +settings.dmg ? '' : 'none';
}
let menuStarted = false;
function showMenu(v, started = true) {
  if (v) { try { if (ui.isOpen()) ui.toggle(false); } catch { /* ui noch nicht erzeugt */ } } // nie zwei Menüs übereinander
  menuOpen = v; menuStarted = started;
  document.body.classList.toggle('menu', v);
  $('start').style.display = v ? 'flex' : 'none';
  if (!v) return;
  $('startmain').hidden = false; $('startsettings').hidden = true; $('startcontrols').hidden = true;
  $('startsub').textContent = started ? 'Pause' : 'Schleim-Dungeon-Abenteuer';
  $('startmain').querySelector('[data-m=play]').textContent = started ? 'Weiter' : 'Spielen';
  $('tovillage').hidden = !started || state.mode === 'village';
  const c = state.char;
  const ro = netSession ? netSession.roster() : [];
  $('plist').innerHTML = (netSession ? `<b>${state.mode === 'village' ? 'Lobby ' + lobbyN : 'Gruppe'}</b>: ` + [`${c.name} (du)`, ...ro.map((r) => `${r.name} · Stufe ${r.lv}`)].join(' · ') : '');
  $('stats').textContent = `${c.name} · Stufe ${c.level} · Gold ${c.gold} · Besiegt ${state.kills}` + (state.mode === 'village' ? '' : ` · Gegner übrig ${state.enemies.length}`);
  $('theme').textContent = state.mode === 'village' ? `Dorf · Portal führt nach: ${themeForHour(currentHour()).name}` : state.theme.name + (state.variant === 'bossjagd' ? ' · Boss-Jagd' : state.variant === 'endlos' ? ` · Endlos, Etage ${state.floor}` : '') + (state.anomaly ? ` · Anomalie: ${state.anomaly.name}` : '');
}
$('start').addEventListener('click', (e) => {
  const m = e.target.closest('[data-m]')?.dataset.m;
  if (!m) return;
  if (m === 'play') { if (!state.char.created) { showCreate(); return; } showMenu(false); }
  else if (m === 'settings') { $('startmain').hidden = true; $('startsettings').hidden = false; }
  else if (m === 'controls') { $('startmain').hidden = true; $('startcontrols').hidden = false; }
  else if (m === 'back') { $('startmain').hidden = false; $('startsettings').hidden = true; $('startcontrols').hidden = true; }
  else if (m === 'village') { showMenu(false); enter('village'); }
});
// Charaktererstellung: Schleimart und Name, vor dem ersten Spiel
let pick = null;
function showCreate() {
  $('start').style.display = 'none';
  $('create').style.display = 'flex';
  pick = null;
  $('cgo').disabled = true;
  // Mit NxS-HUB-Konto angemeldet (gleiche Domain): Kontoname als Vorschlag
  let hubName = '';
  try { hubName = (JSON.parse(localStorage.getItem('nxs_auth') || 'null') || {}).name || ''; } catch { /* kein Konto */ }
  $('cname').value = state.char.name === 'Schleim' ? hubName : state.char.name;
  $('cards').innerHTML = Object.entries(SLIMES).map(([id, sl]) => {
    const hex = (n) => '#' + n.toString(16).padStart(6, '0');
    const ab = sl.abil.map((a) => ABIL[a].name).join(' · ');
    return `<div class="card" data-id="${id}"><div class="sw" style="background:${hex(sl.body)}"><i style="background:${hex(sl.core)}"></i></div><b>${sl.name}</b><em>${sl.role}</em><small>${ab}</small><small>Ultimate: ${ABIL[sl.ult].name}</small></div>`;
  }).join('');
}
$('cards').addEventListener('click', (e) => {
  const c = e.target.closest('.card');
  if (!c) return;
  pick = c.dataset.id;
  for (const x of $('cards').children) x.classList.toggle('sel', x === c);
  $('cgo').disabled = false;
});
$('cgo').addEventListener('click', () => {
  if (!pick || !createChar(state.char, pick, $('cname').value)) return;
  refreshStats(state);
  state.player.hp = state.player.maxHp;
  saveLocal(state.char);
  $('create').style.display = 'none';
  showMenu(false);
});
$('start').addEventListener('change', () => {
  settings.vig = +$('s-vig').value; settings.shadow = +$('s-shadow').value; settings.res = +$('s-res').value; settings.dmg = +$('s-dmg').value; settings.help = +$('s-help').value; settings.music = +$('s-music').value; settings.sfx = +$('s-sfx').value; settings.outline = $('s-outline').value; settings.outlineW = +$('s-outline-w').value; setSfxVolume(settings.sfx);
  try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* egal */ }
  applySettings();
});
setInterval(() => { if (menuOpen && !$('startmain').hidden) showMenu(true, menuStarted); }, 1500);
$('pausebtn').addEventListener('click', () => { if (!menuOpen) showMenu(true); });
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (ui.isOpen()) ui.toggle(false); else showMenu(!menuOpen); });

// ---------- Musik: Hauptthema auf Startbildschirm und im Dorf, eigener Song im Dungeon; blendet weich über ----------
const mk = (f) => { const a = new Audio(import.meta.env.BASE_URL + f); a.loop = true; a.preload = 'none'; a.volume = 0; return a; };
const bgm = mk('titelsong.mp3'), dgm = mk('dungeonsong.mp3');
const onStart = () => menuOpen && !menuStarted && $('start').style.display !== 'none';
const wantTrack = () => (onStart() || !state || state.world.kind !== 'dungeon' ? bgm : dgm);
const musicVol = () => (+settings.music || 0) * (menuOpen && !onStart() ? 0.45 : 1); // im Pausenmenü leiser
setInterval(() => {
  const cur = wantTrack(), v = musicVol();
  for (const a of [bgm, dgm]) {
    const w = a === cur ? v : 0;
    if (w > 0 && a.paused) a.play().catch(() => { /* Browser erlaubt Ton erst nach erster Eingabe */ });
    a.volume = Math.max(0, Math.min(1, a.volume + Math.max(-0.04, Math.min(0.02, w - a.volume))));
    if (w === 0 && a.volume < 0.005 && !a.paused) a.pause();
  }
}, 100);
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { const a = wantTrack(); if (musicVol() > 0 && a.paused) a.play().catch(() => {}); }, { once: false, passive: true });

let run = 0;
// ---------- Mehrspieler ----------
// Dorf: gemeinsamer Raum. Dungeon: nur mit Gruppencode gemeinsam (ohne Code immer allein, auch offline).
const netParam = params.get('net') || 'auto'; // off | broadcast | mqtt | rtdb | auto (= mqtt)
const localId = 'p' + Math.random().toString(36).slice(2, 8);
let netSession = null;
let partyCode = '';
try { partyCode = sessionStorage.getItem('mucoria.party') || ''; } catch { /* privat */ }
const hashStr = (str) => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
let netProblem = '';
let rtdbSwapped = false; // Datenbank-Weg (Relay/direkt) wird pro Seitenaufruf höchstens einmal gewechselt
let lobbyN = 1;
try { lobbyN = Math.max(1, parseInt(sessionStorage.getItem('mucoria.lobby') || '1', 10) || 1); } catch { /* egal */ }
let lastGo = null; // zuletzt in der Lobby gestarteter Dungeon eines Mitspielers
async function startNet(s) {
  if (netSession) { try { netSession.leave(); } catch { /* egal */ } netSession = null; }
  s.netMode = null;
  if (netParam === 'off') return;
  const inDungeon = s.mode === 'dungeon';
  // Lobby (Hauptinsel) hat bis zu 5 Spieler, danach springt man in die nächste Lobby. Ohne Gruppencode ist der Dungeon-Raum an die Lobby gebunden.
  const room = inDungeon
    ? `d_${partyCode ? 'c' + hashStr(partyCode).toString(36) : 'l' + lobbyN}_${s.theme.id}_${s.variant}${s.floor}_${s.hour}`
    : `village_${lobbyN}`;
  let tr;
  const fb = netParam === 'rtdb' ? initFirebase() : null;
  if (netParam === 'rtdb' && user && fb) tr = new RtdbTransport(user.uid, fb.rtdb);
  else if (netParam === 'mqtt' || netParam === 'auto') tr = new (params.get('rtc') === 'off' ? MqttTransport : RtcMqttTransport)(localId, params.get('broker') ? [params.get('broker')] : undefined);
  else if (typeof BroadcastChannel !== 'undefined') tr = new BroadcastTransport(localId);
  else return;
  const ses = new Session({ transport: tr, uid: user && tr instanceof RtdbTransport ? user.uid : localId, name: s.char.name });
  try {
    await ses.join(room, s);
  } catch (e) {
    toast('Mehrspieler nicht erreichbar – Solo-Spiel läuft weiter');
    return;
  }
  if (state !== s) { ses.leave(); return; } // inzwischen woanders
  netSession = ses;
  if (tr instanceof MqttTransport) {
    tr.on('conn', (c) => { if (netSession === ses && !c) toast('Mehrspieler: Verbindung unterbrochen – verbinde neu …', 4000); });
  }
  if (tr instanceof RtdbTransport) {
    tr.on('error', (e) => { netProblem = /permission/i.test(String(e && (e.code || e.message))) ? 'Zugriff verweigert (Datenbank-Regeln)' : 'Datenbankfehler'; toast('Mehrspieler: ' + netProblem + ' – Mitspieler sind so nicht sichtbar.', 7000); });
    tr.on('conn', (c) => { if (c && fb && !fb.rtdbRelay && window.NXS_NET) window.NXS_NET.set('fb', true); });
    setTimeout(() => { if (netSession === ses && !tr.connected) { if (!rtdbSwapped && swapRtdb()) { rtdbSwapped = true; ses.leave(); netSession = null; s.netMode = null; startNet(s); return; } netProblem = 'keine Verbindung zur Datenbank'; toast('Mehrspieler: ' + netProblem + ' – Mitspieler sind so nicht sichtbar.', 7000); } }, 8000);
  }
  ses.onGo = (g) => { lastGo = { ...g, at: Date.now() }; if (state.mode === 'village') toast(`${g.name} startet ${themeById(g.theme)?.name || 'einen Dungeon'}${g.variant === 'bossjagd' ? ' (Boss-Jagd)' : g.variant === 'endlos' ? ' (Endlos)' : ''} – im Portal-Menü kannst du beitreten.`, 5000); };
  setTimeout(() => {
    if (netSession !== ses || !ses.full) return;
    ses.leave(); netSession = null; s.netMode = null;
    if (!inDungeon && lobbyN < 40) { lobbyN++; try { sessionStorage.setItem('mucoria.lobby', String(lobbyN)); } catch { /* egal */ } toast(`Lobby voll – du bist jetzt in Lobby ${lobbyN}`); startNet(s); }
    else toast('Gruppe voll – du spielst allein');
  }, 3200);
}
const remoteLabels = new Map();
let state = createState(currentHour(), { char: loadLocal() }, params.get('start') === 'dungeon' ? 'dungeon' : 'village', 0);
const dayNow = () => Math.floor((forced !== null ? forced * 3600000 : Date.now()) / 86400000);
const ui = createUI($('ui'), () => state, () => { saveLocal(state.char); }, { hour: () => currentHour(), toast: (t) => toast(t), travel: (id, code, variant) => { try { if (netSession && !code.trim() && netParam !== 'off') netSession.tr.sendMsg({ t: 'go', theme: id, variant: variant || 'normal', name: state.char.name }); } catch { /* egal */ } partyCode = (code || '').trim().slice(0, 24); try { sessionStorage.setItem('mucoria.party', partyCode); } catch { /* egal */ } enter('dungeon', id, variant || 'normal'); }, party: () => partyCode, groupGo: () => (lastGo && Date.now() - lastGo.at < 600000 && state.mode === 'village' ? lastGo : null) });
let user = null;
ensureQuests(state.char, dayNow());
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
function enter(mode, themeId = null, variant = 'normal', floor = 1) {
  saveLocal(state.char);
  const carry = { char: state.char, kills: state.kills, hp: state.player.hp };
  if (mode === 'dungeon') run++;
  state = createState(currentHour(), carry, mode, (mode === 'dungeon' ? (partyCode ? hashStr(partyCode) : netParam === 'off' ? run : hashStr('L' + lobbyN)) : run) + floor * 7919, themeId, variant, floor);
  ensureQuests(state.char, dayNow());
  renderer.setTheme(state);
  buildLabels();
  startNet(state);
  toast(mode === 'village' ? 'Dorf auf der Himmelsinsel' : dungeonTitle());
}
function dungeonTitle() {
  const v = state.variant === 'bossjagd' ? ' – Boss-Jagd' : state.variant === 'endlos' ? ` – Endlos, Etage ${state.floor}` : '';
  return state.theme.name + v + (state.anomaly ? ` · Anomalie: ${state.anomaly.name} (${state.anomaly.desc})` : '');
}
buildLabels();
toast(state.theme.name);
startNet(state);

// Backend im Hintergrund: Solo-Spiel läuft immer, auch ohne Verbindung
ensureSignedIn()
  .then(async (u) => {
    user = u;
    $('net').textContent = u ? 'Online' : 'Solo';
    startNet(state);
    const remote = await loadRemote(u);
    if (remote && remote.updated > state.char.updated && remote.level >= state.char.level) {
      Object.assign(state.char, remote);
      refreshStats(state);
      toast('Spielstand aus der Cloud geladen');
    }
  })
  .catch((e) => { $('net').textContent = 'Solo (offline)'; toast(/operation-not-allowed|admin-restricted/.test(String(e && e.code)) ? 'Mehrspieler aus: Anonyme Anmeldung ist in Firebase nicht aktiviert.' : 'Mehrspieler aus: Anmeldung fehlgeschlagen (' + ((e && e.code) || 'Netzwerk') + ').', 8000); });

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

let dmgCount = 0;
function dmgNumber(ev) {
  if (dmgCount > 40) return;
  const sp = renderer.project(ev.x, 1.6, ev.z);
  if (!sp.visible) return;
  const el = document.createElement('div');
  el.className = 'dn' + (ev.crit ? ' crit' : '') + (ev.hurt ? ' hurt' : '') + (ev.heal ? ' heal' : '') + (ev.xp ? ' xp' : '');
  el.textContent = ev.xp ? `+${ev.v} EP` : (ev.heal ? '+' : '') + ev.v + (ev.crit ? '!' : '');
  el.style.transform = `translate(${sp.x + (Math.random() - 0.5) * 24}px, ${sp.y}px)`;
  $('dmg').appendChild(el);
  dmgCount++;
  setTimeout(() => { el.remove(); dmgCount--; }, 900);
}
let saveT = 0;
let remoteT = 0;
const abLabel = (el, text) => { const sp = el.querySelector('span'); if (sp && sp.textContent !== text) sp.textContent = text; };
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  acc += dt;
  if (menuOpen) { // Menü offen: Welt pausiert lokal, Netzwerk läuft weiter (man bleibt in der Lobby sichtbar)
    acc = 0; $('vignette').style.opacity = 0;
    if (netSession) netSession.update(state, dt);
    renderer.render(state, dt); requestAnimationFrame(frame); return;
  }
  $('vignette').style.opacity = state.mode === 'dungeon' ? settings.vig : 0;

  const inp = input.read(renderer.screenToGround, state.player);
  if (inp.menu) ui.toggle();
  if (ui.isOpen()) { for (const k of Object.keys(inp)) if (k !== 'menu') inp[k] = typeof inp[k] === 'number' ? 0 : false; }
  if (!inp.ax && !inp.az) {
    const e = nearestEnemy(state);
    if (e) { inp.ax = e.x - state.player.x; inp.az = e.z - state.player.z; }
  }
  while (acc >= STEP) {
    step(state, inp, STEP);
    if (netSession) netSession.recordInput(inp.mx, inp.mz, STEP);
    acc -= STEP;
  }
  saveT += dt; remoteT += dt;
  if (saveT > 10) { saveT = 0; saveLocal(state.char); }
  if (remoteT > 45) { remoteT = 0; saveRemote(user, state.char); }

  if (netSession) netSession.handleEvents(state);
  for (const ev of state.events) {
    { const pl = state.player, dd = ev.x != null && pl ? Math.hypot(ev.x - pl.x, ev.z - pl.z) : 0; playSfx(ev.type, dd); }
    if (ev.type === 'talk') { if (!ui.openNpc(ev.id, `${ev.name}: ${ev.text}`)) toast(`${ev.name} (${ev.role}): ${ev.text}`, 5000); }
    else if (ev.type === 'kill') questProgress(state.char, 'kill');
    else if (ev.type === 'cleared') { questProgress(state.char, 'clear'); toast(ev.variant === 'endlos' ? `Etage ${ev.floor} geschafft! Das Portal führt auf die nächste Etage.` : `Dungeon gesäubert! +${5 * state.elvl} Gold. Das Portal bringt dich zurück ins Dorf.`, 5000); }
    else if (ev.type === 'worldevent') toast(`Ereignis: ${WORLD_EVENTS[ev.id].name} – ${WORLD_EVENTS[ev.id].text}`, 4500);
    else if (ev.type === 'dmg') dmgNumber(ev);
    else if (ev.type === 'xp') dmgNumber({ x: ev.x, z: ev.z, v: ev.v, xp: true });
    else if (ev.type === 'levelup') { toast(`Stufe ${ev.level}! Du bist gewachsen. 3 Attributpunkte (I)`, 4500); ui.refresh(); saveLocal(state.char); }
    else if (ev.type === 'item') { toast(`Gefunden: ${ev.item.name}`, 2500); ui.refresh(); }
    else if (ev.type === 'chest') { questProgress(state.char, 'chest'); toast(ev.kind === 'boss' ? 'Schatz des Bosses!' : 'Truhe geöffnet!', 2500); }
    else if (ev.type === 'locked') toast('Die Truhe ist verschlossen. Entzünde alle drei Feuerschalen im Raum (22 s Zeit).', 4000);
    else if (ev.type === 'brazier') toast('Feuerschale entzündet', 1500);
    else if (ev.type === 'puzzle') toast('Rätsel gelöst! Die Truhe ist entsperrt.', 3500);
    else if (ev.type === 'puzzlefail') toast('Die Flammen sind erloschen. Noch einmal!', 3000);
    else if (ev.type === 'secret') { toast('Die rissige Wand bricht auf – ein Geheimraum!', 4000); }
    else if (ev.type === 'phase') toast(`${ev.name}: Phase ${ev.phase}!`, 3000);
    else if (ev.type === 'expose') toast('Schwachpunkt freigelegt – jetzt zuschlagen!', 2200);
    else if (ev.type === 'summon') toast('Der Boss ruft Verstärkung!', 2000);
    else if (ev.type === 'bossdead') { if (ev.boss === 2) questProgress(state.char, 'boss'); toast(`${ev.name} besiegt!`, 4000); }
    else if (ev.type === 'invfull') toast('Inventar voll!', 2000);
  }
  if (state.travel === 'dungeon' && state.mode === 'village') { state.travel = null; ui.openPortal(); }
  if (state.travel === 'next') { state.travel = null; enter('dungeon', state.theme.id, 'endlos', state.floor + 1); requestAnimationFrame(frame); return; }
  if (state.travel) { enter(state.travel); requestAnimationFrame(frame); return; }

  const p = state.player;
  const village = state.mode === 'village';
  const c = state.char;
  $('lv').textContent = `${c.name} · Stufe ${c.level}`;
  $('hpbar').firstChild.style.width = (100 * p.hp / p.maxHp) + '%';
  $('hpbar').lastChild.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}${p.shield > 0 ? ' +' + Math.ceil(p.shield) : ''}`;
  $('xpbar').firstChild.style.width = (c.level >= MAX_LEVEL ? 100 : 100 * c.xp / xpNeed(c.level)) + '%';
  $('death').style.display = p.dead ? 'flex' : 'none';
  const wp = state.stats.weapon;
  setCd(slots.atk, p.cd.atk, wp.cd);
  setCd(slots.heavy, p.cd.heavy, CFG.heavyCd * state.stats.cdMult);
  setCd(slots.roll, p.cd.roll, CFG.rollCd * state.stats.rollCdMult);
  ['a1', 'a2', 'a3'].forEach((k, i) => {
    const id = c.abil.equipped[i];
    abLabel(slots[k], id ? ABIL[id].name : '–');
    slots[k].style.opacity = id ? 1 : 0.4;
    slots[k].classList.toggle('off', !id);
    setCd(slots[k], id ? p.cd.a[i] : 0, id ? abilCd(state, id) : 1);
  });
  const ult = ultOf(c);
  slots.ult.style.opacity = ult ? 1 : 0.4;
  slots.ult.classList.toggle('off', !ult);
  setCd(slots.ult, ult ? p.cd.ult : 0, ult ? abilCd(state, ult) : 1);
  abLabel(slots.potion, `Trank ${c.potions}`);
  setCd(slots.potion, p.cd.pot, CFG.potionCd);

  const near = state.near;
  slots.use.classList.toggle('on', !!near);
  $('hint').style.display = near ? 'block' : 'none';
  $('hint').textContent = near ? (near.type === 'npc' ? `E – Mit ${near.npc.name} sprechen` : `E – ${near.label}`) : '';
  const boss = state.enemies.find((e) => e.boss && e.aggro);
  const bb = $('bossbar');
  bb.style.display = boss ? 'block' : 'none';
  if (boss) {
    bb.firstChild.textContent = ENEMY_NAME[boss.kind] + (boss.expose > 0 ? ' – Schwachpunkt frei!' : '');
    bb.classList.toggle('exposed', boss.expose > 0);
    bb.querySelector('i').style.width = (100 * Math.max(0, boss.hp) / boss.maxHp) + '%';
  }
  for (const l of labels) {
    const d = Math.hypot(l.n.x - p.x, l.n.z - p.z);
    const sp = renderer.project(l.n.x, 2.5, l.n.z);
    l.el.style.display = sp.visible && d < 14 ? 'block' : 'none';
    l.el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -100%)`;
  }

  if (netSession) {
    netSession.update(state, dt);
    const n = netSession.active().length;
    $('net').textContent = netProblem ? `Nur lokal · ${netProblem}` : state.mode === 'village' ? `Lobby ${lobbyN} · ${n + 1}/5 Spieler online` : `Gruppe ${n + 1}/5${state.netMode ? ' · ' + (state.netMode === 'host' ? 'Host' : 'Mitspieler') : ''}`;
  }
  const rl = state.remotes || [];
  for (const r of rl) {
    let el = remoteLabels.get(r.id);
    if (!el) { el = document.createElement('div'); el.className = 'label'; $('labels').appendChild(el); remoteLabels.set(r.id, el); }
    const sp = renderer.project(r.x, 1.6 * (r.g || 0.65) + 1.2, r.z);
    el.innerHTML = `${(r.name || 'Spieler').replace(/[<>&]/g, '')}<small>Stufe ${r.lv}</small>`;
    el.style.display = sp.visible && r.md === state.mode ? 'block' : 'none';
    el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -100%)`;
  }
  for (const [id, el] of remoteLabels) if (!rl.some((r) => r.id === id)) { el.remove(); remoteLabels.delete(id); }

  renderer.render(state, dt);
  requestAnimationFrame(frame);
}

// ---------- Admin-Cheats (nur sichtbar für HUB-Admins; mit Mitspielern gesperrt) ----------
try {
  if (window.NXS_NET && window.NXS_NET.addCheat) {
    const online = () => !!(netSession && netSession.active().length > 0);
    const free = () => !online();
    const flags = { god: false, cd: false };
    const BASE_SPEED = CFG.speed;
    setInterval(() => {
      try {
        if (online() || !state || !state.player) return;
        const p = state.player;
        if (flags.god && !p.dead) { p.hp = p.maxHp; p.invuln = Math.max(p.invuln, 0.2); }
        if (flags.cd) { p.cd.atk = 0; p.cd.heavy = 0; p.cd.roll = 0; p.cd.ult = 0; p.cd.pot = 0; p.cd.a[0] = 0; p.cd.a[1] = 0; p.cd.a[2] = 0; }
      } catch { /* egal */ }
    }, 50);
    const add = (c) => window.NXS_NET.addCheat(Object.assign({ group: 'Dieses Spiel', when: free }, c));
    add({ name: 'Unverwundbar', type: 'toggle', run: (v) => { flags.god = !!v; } });
    add({ name: 'Keine Abklingzeiten', type: 'toggle', run: (v) => { flags.cd = !!v; } });
    add({ name: 'Heilen', type: 'button', run: () => { if (online()) return; state.player.hp = state.player.maxHp; state.player.dead = false; } });
    add({ name: '+10.000 Gold', type: 'button', run: () => { if (online()) return; state.char.gold += 10000; ui.refresh(); saveLocal(state.char); } });
    add({ name: '+10 Tränke', type: 'button', run: () => { if (online()) return; state.char.potions += 10; ui.refresh(); saveLocal(state.char); } });
    add({ name: '+1 Stufe', type: 'button', run: () => { if (online() || state.char.level >= MAX_LEVEL) return; addXp(state.char, xpNeed(state.char.level)); refreshStats(state); state.player.hp = state.player.maxHp; ui.refresh(); saveLocal(state.char); } });
    add({ name: 'Geschwindigkeit', type: 'number', min: 0.5, max: 3, step: 0.25, get: () => CFG.speed / BASE_SPEED, run: (v) => { CFG.speed = online() ? BASE_SPEED : BASE_SPEED * (+v || 1); } });
  }
} catch { /* Cheats optional */ }
applySettings();
showMenu(params.get('menu') !== 'off', false);
requestAnimationFrame(frame);

// Test-Zugriff (nur lesen): erlaubt automatisierte Prüfungen im Browser
window.__mucoria = { ui, renderer, music: bgm, dungeonMusic: dgm, get state() { return state; }, get net() { return netSession; }, enter, setParty: (c) => { partyCode = c; } };
