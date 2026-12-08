// Gegenstände: zufällige Generierung, Werte, Beschreibung.
import { RARITY, SLOT_KEYS, SLOTS, WEAPONS, SLOT_NAMES, LEGENDS, RUNES } from './data.js';

let iid = Date.now() % 100000;
const nextId = () => 'i' + (iid++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

// Affixe: [Basis, pro Gegenstandsstufe, Anzeige]
export const AFFIX = {
  hp: [6, 2.2, 'Leben'], armor: [2, 0.9, 'Rüstung'], spd: [1.5, 0.15, '% Tempo'], crit: [1.5, 0.2, '% Krit'],
  mag: [3, 0.7, '% Magie'], cdr: [1.5, 0.15, '% Abklingzeit'], regen: [0.2, 0.04, ' Leben/s'], ls: [0.5, 0.05, '% Lebensraub'],
  str: [1, 0.12, ' Stärke'], vit: [1, 0.12, ' Vitalität'], agi: [1, 0.12, ' Gewandtheit'], matt: [1, 0.12, ' Magie (Attr.)'],
};
// Runen-Hauptwerte (nur auf Runen)
Object.assign(AFFIX, { burnHit: [4, 0.5, '% Brandchance'], lootM: [4, 0.4, '% Beutechance'], ward: [6, 0.5, '% Start-Schild'], goldM: [8, 0.8, '% Gold'] });
const AFFIX_KEYS = ['hp', 'armor', 'spd', 'crit', 'mag', 'cdr', 'regen', 'ls', 'str', 'vit', 'agi', 'matt'];
const PREFIX = { hp: 'Robustes', armor: 'Gepanzertes', spd: 'Flinkes', crit: 'Scharfes', mag: 'Mystisches', cdr: 'Rasches', regen: 'Heilendes', ls: 'Blutdürstiges', str: 'Mächtiges', vit: 'Zähes', agi: 'Wendiges', matt: 'Weises' };
const SLOT_MAIN = { helm: ['armor', 'hp'], brust: ['armor', 'hp'], schulter: ['armor', 'hp'], amulett: ['mag', 'crit'], ring: ['crit', 'spd'], relikt: ['regen', 'cdr'] };

function rollRarity(rng, boost = 0) {
  const x = rng() - boost;
  if (x < 0.015) return 4;
  if (x < 0.08) return 3;
  if (x < 0.22) return 2;
  if (x < 0.5) return 1;
  return 0;
}

export function genItem(rng, ilvl, opt = {}) {
  let r = Math.max(opt.minR || 0, rollRarity(rng, opt.boost || 0));
  let slot = opt.slot || SLOT_KEYS[Math.floor(rng() * SLOT_KEYS.length)];
  const it = { id: nextId(), slot, r, ilvl: Math.max(1, Math.round(ilvl)), up: 0, stats: {}, base: null, leg: null, name: '' };
  const mult = RARITY[r].mult;
  const val = (k) => { const a = AFFIX[k]; return +((a[0] + a[1] * it.ilvl) * mult * (0.85 + rng() * 0.3)).toFixed(k === 'regen' || k === 'ls' ? 2 : 1); };

  if (r === 4 && slot === 'rune' && !opt.slot) { slot = 'relikt'; it.slot = slot; } // Legendäres gibt es nicht als Rune
  if (r === 4 && slot !== 'rune') {
    const pool = LEGENDS.filter((l) => !opt.slot || l.slot === opt.slot);
    const lg = (pool.length ? pool : LEGENDS)[Math.floor(rng() * (pool.length || LEGENDS.length))];
    it.slot = lg.slot;
    it.leg = lg.id;
    it.base = lg.base || null;
    it.name = lg.name;
    for (const [k, v] of Object.entries(lg.stats)) it.stats[k] = +(v * (1 + it.ilvl * 0.04)).toFixed(1);
    return it;
  }

  slot = it.slot;
  if (slot === 'rune') {
    const ru = RUNES[Math.floor(rng() * RUNES.length)];
    it.name = ru.name;
    it.rune = ru.stat;
    it.stats[ru.stat] = val(ru.stat);
    const extra = AFFIX_KEYS.filter(() => true);
    for (let i = 0; i < Math.min(r, 3); i++) { const k = extra.splice(Math.floor(rng() * extra.length), 1)[0]; it.stats[k] = val(k); }
    return it;
  }
  if (slot === 'weapon') {
    it.base = opt.base || Object.keys(WEAPONS)[Math.floor(rng() * Object.keys(WEAPONS).length)];
    it.stats.atk = +((2 + it.ilvl * 0.9) * mult * (0.9 + rng() * 0.2)).toFixed(1);
  } else {
    for (const k of SLOT_MAIN[slot]) it.stats[k] = val(k);
  }
  const extra = [...AFFIX_KEYS].filter((k) => !(k in it.stats));
  const nExtra = Math.min(r + (slot === 'weapon' ? 1 : 0), 4);
  let first = null;
  for (let i = 0; i < nExtra; i++) {
    const k = extra.splice(Math.floor(rng() * extra.length), 1)[0];
    it.stats[k] = val(k);
    first = first || k;
  }
  const baseName = slot === 'weapon' ? WEAPONS[it.base].name : SLOT_NAMES[slot][Math.floor(rng() * SLOT_NAMES[slot].length)];
  it.name = (first ? PREFIX[first] + ' ' : '') + baseName;
  return it;
}

export const startWeapon = () => ({ id: nextId(), slot: 'weapon', r: 0, ilvl: 1, up: 0, base: 'schwert', leg: null, name: 'Holzschwert', stats: { atk: 2 } });

export const upMult = (it) => 1 + 0.08 * (it.up || 0);
export const itemValue = (it) => Math.round(5 * it.ilvl * (1 + it.r * it.r) * (1 + 0.3 * (it.up || 0)));

export function describe(it) {
  const lines = [];
  if (it.slot === 'weapon') lines.push(`${WEAPONS[it.base || 'schwert'].name}`);
  else lines.push(SLOTS[it.slot]);
  for (const [k, v] of Object.entries(it.stats)) {
    const a = AFFIX[k];
    const sv = +(v * upMult(it)).toFixed(1);
    lines.push(k === 'atk' ? `+${sv} Angriff` : `+${sv}${a[2].startsWith('%') || a[2].startsWith(' ') ? a[2] : ' ' + a[2]}`);
  }
  if (it.leg) lines.push('★ ' + LEGENDS.find((l) => l.id === it.leg).desc);
  if (it.rune) lines.push(RUNES.find((x) => x.stat === it.rune).desc);
  return lines;
}

export function isValidItem(it) {
  return it && typeof it.id === 'string' && SLOTS[it.slot] && it.r >= 0 && it.r <= 4 && it.stats && typeof it.name === 'string' && (it.slot !== 'weapon' || WEAPONS[it.base]);
}
