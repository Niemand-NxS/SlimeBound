// Dorf-Logik (rein, ohne DOM): Händler, Schmiede, Magierturm, Gilde (Tagesaufträge), Taverne, Dorfentwicklung, Kosmetik.
import { mulberry32 } from './rng.js';
import { genItem, itemValue } from './items.js';
import { addXp, rankOf, ownedAbilities } from './char.js';
import { MAX_INV, ABIL } from './data.js';
import { THEMES } from './theme.js';

export const VILLAGE_LEVELS = [0, 200, 600, 1500, 4000];
export const VILLAGE_NAMES = ['Kleine Siedlung', 'Dorf', 'Marktflecken', 'Stadt', 'Schleimmetropole'];
export const vLevel = (c) => { let l = 0; VILLAGE_LEVELS.forEach((v, i) => { if (c.village.fund >= v) l = i; }); return l; };
export const AREA_LVL = { wald: 1, kristall: 5, glut: 10, tempel: 15, schatten: 20 };
export const areaOpen = (c, id) => c.level >= (AREA_LVL[id] || 1);
export const themeById = (id) => THEMES.find((t) => t.id === id) || null;

// ---------- Dorfentwicklung ----------
export function donate(c, n) {
  n = Math.floor(n);
  if (n <= 0 || c.gold < n) return false;
  const before = vLevel(c);
  c.gold -= n;
  c.village.fund += n;
  return vLevel(c) > before ? 'levelup' : true;
}

// ---------- Händler ----------
export const potionPrice = (c) => Math.round(20 * (1 - 0.05 * vLevel(c)));
export function buyPotion(c) {
  const p = potionPrice(c);
  if (c.gold < p || c.potions >= 99) return false;
  c.gold -= p;
  c.potions++;
  return true;
}
// Sortiment ändert sich stündlich (deterministisch, damit Neuladen nichts neu würfelt)
export function genShop(hour, level, vl) {
  const rng = mulberry32((hour * 7919 + 13) >>> 0);
  const items = [];
  for (let i = 0; i < 4 + 2 * vl; i++) {
    const it = genItem(rng, level + (rng() < 0.3 ? 2 : 0), { boost: 0.04 * vl });
    it.id = `s${hour}_${i}`;
    it.price = Math.round(itemValue(it) * 2.5);
    items.push(it);
  }
  return items;
}
export function buyItem(c, shop, hour, idx) {
  const it = shop[idx];
  if (!it) return false;
  if (c.shop.hour !== hour) c.shop = { hour, bought: [] };
  if (c.shop.bought.includes(idx) || c.gold < it.price || c.inv.length >= MAX_INV) return false;
  c.gold -= it.price;
  c.shop.bought.push(idx);
  const { price, ...own } = it;
  c.inv.push({ ...own, id: `${it.id}_${Date.now().toString(36)}` });
  return true;
}

// ---------- Schmiede ----------
export const maxUp = (c) => 3 + vLevel(c);
export const upgradeCost = (it) => Math.round((20 + 15 * it.ilvl) * (1 + it.up) * (1 + it.r * 0.5));
export function upgradeItem(c, slot) {
  const it = c.equip[slot];
  if (!it || it.up >= maxUp(c)) return false;
  const cost = upgradeCost(it);
  if (c.gold < cost) return false;
  c.gold -= cost;
  it.up++;
  return true;
}

// ---------- Magierturm ----------
export const rankCost = (c, id) => 60 * rankOf(c, id) * rankOf(c, id);
export function rankUp(c, id) {
  if (!ownedAbilities(c).includes(id) && !ABIL[id]?.ult) return false;
  const r = rankOf(c, id);
  if (r >= 5 || c.gold < rankCost(c, id)) return false;
  c.gold -= rankCost(c, id);
  c.abil.ranks[id] = r + 1;
  return true;
}

// ---------- Taverne ----------
export const MEAL_PRICE = 40;
export function buyMeal(c) {
  if (c.meal || c.gold < MEAL_PRICE) return false;
  c.gold -= MEAL_PRICE;
  c.meal = true; // +15 % Erfahrung und Gold im nächsten Dungeon
  return true;
}

// ---------- Kosmetik ----------
export const COSMETICS = {
  kristall: { kind: 'shape', name: 'Kristallform', price: 300 },
  pyramide: { kind: 'shape', name: 'Pyramidenform', price: 300 },
  krone: { kind: 'hat', name: 'Krone', price: 500 },
  zylinder: { kind: 'hat', name: 'Zylinder', price: 250 },
  helm: { kind: 'hat', name: 'Eisenhelm', price: 200 },
};
export function buyCosmetic(c, id) {
  const d = COSMETICS[id];
  if (!d || c.cosmetics.owned.includes(id) || c.gold < d.price) return false;
  c.gold -= d.price;
  c.cosmetics.owned.push(id);
  return true;
}
export function wearCosmetic(c, id) {
  if (id === 'cube') { c.shape = 'cube'; return true; }
  if (id === null) { c.hat = null; return true; }
  const d = COSMETICS[id];
  if (!d || !c.cosmetics.owned.includes(id)) return false;
  if (d.kind === 'shape') c.shape = id; else c.hat = id;
  return true;
}

// ---------- Gilde: Tagesaufträge ----------
const QUEST_TYPES = ['kill', 'chest', 'clear', 'boss'];
export const QUEST_TEXT = { kill: (n) => `Besiege ${n} Gegner`, chest: (n) => `Öffne ${n} Truhen`, clear: (n) => `Säubere ${n} Dungeon`, boss: (n) => `Besiege ${n} Endboss` };
export function genQuests(day, level) {
  const rng = mulberry32((day * 104729 + 7) >>> 0);
  const types = [...QUEST_TYPES];
  const list = [];
  for (let i = 0; i < 3; i++) {
    const t = types.splice(Math.floor(rng() * types.length), 1)[0];
    const need = t === 'kill' ? Math.min(60, 12 + level * 2) : t === 'chest' ? 2 : 1;
    const base = { kill: need * 3, chest: 40, clear: 70, boss: 140 }[t] * (1 + level * 0.2);
    list.push({ t, need, have: 0, claimed: false, gold: Math.round(base), xp: Math.round(base * 0.6), potions: t === 'boss' ? 2 : t === 'clear' ? 1 : 0 });
  }
  return list;
}
export function ensureQuests(c, day) {
  if (c.quests.day !== day) c.quests = { day, list: genQuests(day, c.level) };
}
export function questProgress(c, t, n = 1) {
  for (const q of c.quests.list) if (q.t === t && !q.claimed) q.have = Math.min(q.need, q.have + n);
}
export function claimQuest(c, i) {
  const q = c.quests.list[i];
  if (!q || q.claimed || q.have < q.need) return null;
  q.claimed = true;
  c.gold += q.gold;
  c.potions = Math.min(99, c.potions + q.potions);
  return { levels: addXp(c, q.xp) };
}
