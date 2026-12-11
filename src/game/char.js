// Charakter: Level, Erfahrung, Wachstum, Attribute, Ausrüstung, abgeleitete Werte, Speicherformat.
import { SLIMES, NEUTRAL_ABIL, ABIL, WEAPONS, MAX_INV } from './data.js';
import { startWeapon, upMult, isValidItem, itemValue } from './items.js';

export const MAX_LEVEL = 100; // höchste erreichbare Stufe
export const GROW_CAP = 50; // ab dieser Stufe wächst der Schleim nicht mehr (Werte steigen weiter)
// Deutlich zähere Kurve als zuvor (30 * l^1.55): Stufe 10 braucht ~2,4-mal, Stufe 50 ~3,3-mal so viel Erfahrung
export const xpNeed = (lvl) => Math.round(50 * Math.pow(lvl, 1.7));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function newChar(slime = 'rot', name = 'Schleim') {
  const w = startWeapon();
  return {
    v: 1, created: false, name, slime, shape: 'cube', hat: null,
    level: 1, xp: 0, points: 0, attrs: { str: 0, vit: 0, agi: 0, mag: 0 },
    inv: [], equip: { weapon: w }, gold: 0, potions: 2,
    abil: { equipped: ['feuerball', null, null], ranks: {} }, classes: {},
    stats: { kills: 0, dungeons: 0, bosses: 0, bestFloor: 0 },
    quests: { day: -1, list: [] }, village: { fund: 0 }, cosmetics: { owned: [] }, meal: false, shop: { hour: -1, bought: [] },
    updated: 0,
  };
}

// Kontinuierliches Wachstum: Größenfaktor 0.65 (Stufe 1) bis 2.4 (Stufe 50, danach unverändert), auch innerhalb einer Stufe fließend
export function growthFactor(c) {
  const prog = c.level >= GROW_CAP ? GROW_CAP - 1 : c.level - 1 + c.xp / xpNeed(c.level);
  return 0.65 + 1.75 * clamp(prog / (GROW_CAP - 1), 0, 1);
}
export function sizeName(level) {
  const t = [[1, 'Winzig'], [5, 'Klein'], [10, 'Mittel'], [20, 'Groß'], [30, 'Riesig'], [40, 'Kolossal'], [50, 'Gigantisch']];
  let n = t[0][1];
  for (const [l, s] of t) if (level >= l) n = s;
  return n;
}

export const ownedAbilities = (c) => {
  const pool = [...SLIMES[c.slime].abil, ...NEUTRAL_ABIL];
  return pool.filter((id) => ABIL[id].lvl <= c.level);
};
export const ultOf = (c) => (ABIL[SLIMES[c.slime].ult].lvl <= c.level ? SLIMES[c.slime].ult : null);
export const rankOf = (c, id) => c.abil.ranks[id] || 1;

// Stufenaufstieg: Attributpunkte, volle Heilung (Aufrufer)
export function addXp(c, n) {
  let gained = 0;
  if (c.level >= MAX_LEVEL) return 0;
  c.xp += n;
  while (c.level < MAX_LEVEL && c.xp >= xpNeed(c.level)) {
    c.xp -= xpNeed(c.level);
    c.level++;
    c.points += 3;
    gained++;
    // neu freigeschaltete Fähigkeiten automatisch in freien Platz legen
    for (const id of ownedAbilities(c)) {
      if (ABIL[id].lvl === c.level && !c.abil.equipped.includes(id)) {
        const i = c.abil.equipped.indexOf(null);
        if (i >= 0) c.abil.equipped[i] = id;
      }
    }
  }
  if (c.level >= MAX_LEVEL) c.xp = 0;
  return gained;
}

// Abgeleitete Werte aus Level, Attributen und Ausrüstung
export function derive(c) {
  const st = { atk: 0, armor: 0, hp: 0, spd: 0, crit: 5, mag: 0, cdr: 0, regen: 0, ls: 0, str: c.attrs.str, vit: c.attrs.vit, agi: c.attrs.agi, matt: c.attrs.mag, leg: new Set() };
  for (const it of Object.values(c.equip)) {
    if (!it) continue;
    const m = upMult(it);
    for (const [k, v] of Object.entries(it.stats)) st[k] = (st[k] || 0) + v * m;
    if (it.leg) st.leg.add(it.leg);
  }
  const wItem = c.equip.weapon;
  const weapon = WEAPONS[(wItem && wItem.base) || 'schwert'];
  const g = growthFactor(c);
  st.weapon = weapon;
  st.maxHp = Math.round(40 + (c.level - 1) * 6 + st.vit * 5 + st.hp);
  st.meleeDmg = (4 + st.atk) * (1 + st.str * 0.05);
  st.magDmg = (4 + st.atk * 0.5) * (1 + st.mag / 100 + st.matt * 0.05);
  st.critChance = st.crit + st.agi * 0.5 + (weapon.crit || 0);
  st.speedMult = (1 + st.spd / 100 + st.agi * 0.015) * (1 - 0.16 * ((g - 0.65) / 1.75)); // größere Schleime sind schwerfälliger
  st.rollCdMult = Math.max(0.5, 1 - st.agi * 0.015);
  st.cdMult = Math.max(0.4, 1 - st.cdr / 100);
  st.growth = g;
  return st;
}

// Sicheres Laden: ungültige Werte werden korrigiert, Level/Gold sind begrenzt
// Gespeicherter Fortschritt einer nicht aktiven Schleimart (Stufe, Erfahrung, Punkte, Attribute, Fähigkeiten)
function sanitizeClass(id, r) {
  const t = { level: clamp(Math.floor(+r.level || 1), 1, MAX_LEVEL), slime: id };
  t.xp = clamp(Math.floor(+r.xp || 0), 0, xpNeed(t.level));
  let budget = (t.level - 1) * 3;
  const attrs = { str: 0, vit: 0, agi: 0, mag: 0 };
  for (const k of Object.keys(attrs)) { const v = Math.min(clamp((r.attrs || {})[k] | 0, 0, 200), budget); attrs[k] = v; budget -= v; }
  t.attrs = attrs;
  t.points = clamp(r.points | 0, 0, budget);
  const eq = (r.abil && r.abil.equipped) || [];
  t.abil = { equipped: [0, 1, 2].map((i) => (ownedAbilities(t).includes(eq[i]) ? eq[i] : null)), ranks: {} };
  for (const [aid, rk] of Object.entries((r.abil && r.abil.ranks) || {})) if (ABIL[aid]) t.abil.ranks[aid] = clamp(rk | 0, 1, 5);
  if (!t.abil.equipped.some(Boolean)) t.abil.equipped[0] = ownedAbilities(t)[0];
  return { level: t.level, xp: t.xp, points: t.points, attrs: t.attrs, abil: t.abil };
}
// Höchste Stufe über alle Schleimarten (für Cloud-Speicherung und Regeln: wird nie kleiner)
export const bestLevel = (c) => Math.max(c.level, ...Object.values(c.classes || {}).map((k) => k.level || 1));

export function sanitize(raw) {
  const base = newChar();
  if (!raw || typeof raw !== 'object') return base;
  const c = { ...base };
  c.name = String(raw.name || base.name).slice(0, 16);
  c.slime = SLIMES[raw.slime] ? raw.slime : 'rot';
  c.created = raw.created === undefined ? true : !!raw.created; // alte Spielstände gelten als angelegt
  c.shape = ['cube', 'kristall', 'pyramide'].includes(raw.shape) ? raw.shape : 'cube';
  c.hat = ['krone', 'zylinder', 'helm'].includes(raw.hat) ? raw.hat : null;
  c.level = clamp(Math.floor(+raw.level || 1), 1, MAX_LEVEL);
  c.xp = clamp(Math.floor(+raw.xp || 0), 0, xpNeed(c.level));
  const a = raw.attrs || {};
  // Gesamtbudget: 3 Punkte pro Stufe; zu viel verteilte Punkte werden verworfen
  let budget = (c.level - 1) * 3;
  c.attrs = { str: 0, vit: 0, agi: 0, mag: 0 };
  for (const k of Object.keys(c.attrs)) { const v = Math.min(clamp(a[k] | 0, 0, 200), budget); c.attrs[k] = v; budget -= v; }
  c.points = clamp(raw.points | 0, 0, budget);
  c.classes = {};
  for (const id of Object.keys(SLIMES)) if (id !== c.slime && raw.classes && raw.classes[id]) c.classes[id] = sanitizeClass(id, raw.classes[id]);
  c.gold = clamp(Math.floor(+raw.gold || 0), 0, 9999999);
  c.potions = clamp(raw.potions | 0, 0, 99);
  c.inv = (Array.isArray(raw.inv) ? raw.inv : []).filter(isValidItem).slice(0, MAX_INV);
  c.equip = {};
  for (const [slot, it] of Object.entries(raw.equip || {})) if (isValidItem(it) && it.slot === slot) c.equip[slot] = it;
  if (!c.equip.weapon) c.equip.weapon = startWeapon();
  const eq = (raw.abil && raw.abil.equipped) || [];
  c.abil = { equipped: [0, 1, 2].map((i) => (ownedAbilities(c).includes(eq[i]) ? eq[i] : null)), ranks: {} };
  for (const [id, r] of Object.entries((raw.abil && raw.abil.ranks) || {})) if (ABIL[id]) c.abil.ranks[id] = clamp(r | 0, 1, 5);
  if (!c.abil.equipped.some(Boolean)) c.abil.equipped[0] = ownedAbilities(c)[0];
  c.stats = { kills: Math.max(0, raw.stats?.kills | 0), dungeons: Math.max(0, raw.stats?.dungeons | 0), bosses: Math.max(0, raw.stats?.bosses | 0), bestFloor: clamp(raw.stats?.bestFloor | 0, 0, 999) };
  c.meal = !!raw.meal;
  c.village = { fund: clamp(Math.floor(+raw.village?.fund || 0), 0, 9999999) };
  const own = (Array.isArray(raw.cosmetics?.owned) ? raw.cosmetics.owned : []).filter((x) => ['kristall', 'pyramide', 'krone', 'zylinder', 'helm'].includes(x));
  c.cosmetics = { owned: [...new Set(own)] };
  if (c.shape !== 'cube' && !c.cosmetics.owned.includes(c.shape)) c.shape = 'cube';
  if (c.hat && !c.cosmetics.owned.includes(c.hat)) c.hat = null;
  const sh = raw.shop || {};
  c.shop = { hour: Math.floor(+sh.hour) || -1, bought: (Array.isArray(sh.bought) ? sh.bought : []).map((x) => x | 0).filter((x) => x >= 0 && x < 20) };
  const qs = raw.quests || {};
  c.quests = { day: Math.floor(+qs.day) || -1, list: (Array.isArray(qs.list) ? qs.list : []).slice(0, 3).filter((q) => q && ['kill', 'chest', 'clear', 'boss'].includes(q.t)).map((q) => ({ t: q.t, need: clamp(q.need | 0, 1, 60), have: clamp(q.have | 0, 0, 60), claimed: !!q.claimed, gold: clamp(q.gold | 0, 0, 5000), xp: clamp(q.xp | 0, 0, 3000), potions: clamp(q.potions | 0, 0, 3) })) };
  c.updated = +raw.updated || 0;
  return c;
}

// ---------- Aktionen auf dem Charakter (Menüs rufen diese auf; alles bleibt gültig) ----------
export function spendPoint(c, attr) {
  if (c.points <= 0 || !(attr in c.attrs) || c.attrs[attr] >= 200) return false;
  c.attrs[attr]++;
  c.points--;
  return true;
}
export function equipItem(c, id) {
  const i = c.inv.findIndex((x) => x.id === id);
  if (i < 0) return false;
  const it = c.inv[i];
  const old = c.equip[it.slot];
  c.equip[it.slot] = it;
  c.inv.splice(i, 1);
  if (old) c.inv.push(old);
  return true;
}
export function unequipItem(c, slot) {
  const it = c.equip[slot];
  if (!it || slot === 'weapon' || c.inv.length >= MAX_INV) return false;
  c.inv.push(it);
  delete c.equip[slot];
  return true;
}
export function sellItem(c, id) {
  const i = c.inv.findIndex((x) => x.id === id);
  if (i < 0) return 0;
  const g = Math.max(1, Math.floor(itemValue(c.inv[i]) * 0.4));
  c.inv.splice(i, 1);
  c.gold += g;
  return g;
}
export function setAbility(c, slot, id) {
  if (slot < 0 || slot > 2) return false;
  if (id !== null && !ownedAbilities(c).includes(id)) return false;
  if (id !== null) { const j = c.abil.equipped.indexOf(id); if (j >= 0) c.abil.equipped[j] = c.abil.equipped[slot]; }
  c.abil.equipped[slot] = id;
  return true;
}

// Schleimart (Klasse) wechseln (Magierturm): Fortschritt der bisherigen Art wird gespeichert, der der neuen geladen
// (neue Art startet bei Stufe 1). Gold, Beutel, Ausrüstung, Dorf, Aufträge bleiben gemeinsam.
export function setSlime(c, id) {
  if (!SLIMES[id] || c.slime === id) return false;
  c.classes = c.classes || {};
  c.classes[c.slime] = { level: c.level, xp: c.xp, points: c.points, attrs: { ...c.attrs }, abil: JSON.parse(JSON.stringify(c.abil)) };
  const k = c.classes[id] || { level: 1, xp: 0, points: 0, attrs: { str: 0, vit: 0, agi: 0, mag: 0 }, abil: null };
  delete c.classes[id];
  c.slime = id;
  c.level = k.level; c.xp = k.xp; c.points = k.points; c.attrs = { ...k.attrs };
  if (k.abil) c.abil = k.abil;
  else { const own = ownedAbilities(c); c.abil = { equipped: [0, 1, 2].map((i) => own[i] || null), ranks: {} }; }
  return true;
}

// Charaktererstellung: Schleimart und Name wählen (einmalig beim ersten Start)
export function createChar(c, id, name) {
  if (!SLIMES[id]) return false;
  c.slime = id;
  c.name = String(name || '').trim().slice(0, 16) || 'Schleim';
  c.abil.equipped = [0, 1, 2].map((i) => ownedAbilities(c)[i] || null);
  c.created = true;
  return true;
}
