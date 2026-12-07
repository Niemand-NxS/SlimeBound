// Spieldaten: Seltenheiten, Waffen, Ausrüstung, Fähigkeiten, Gegner. Reine Daten, keine Logik.
export const RARITY = [
  { id: 0, name: 'Gewöhnlich', color: 0xb8b0a0, css: '#c8c0b0', mult: 1 },
  { id: 1, name: 'Ungewöhnlich', color: 0x3ec030, css: '#5ae04a', mult: 1.25 },
  { id: 2, name: 'Selten', color: 0x2a78f0, css: '#5a9aff', mult: 1.55 },
  { id: 3, name: 'Episch', color: 0xb030e0, css: '#c860ff', mult: 1.9 },
  { id: 4, name: 'Legendär', color: 0xffa010, css: '#ffb830', mult: 2.4 },
];

export const SLOTS = { weapon: 'Waffe', helm: 'Helm', brust: 'Körperpanzer', schulter: 'Schulterstücke', amulett: 'Amulett', ring: 'Ring', relikt: 'Relikt' };
export const SLOT_KEYS = Object.keys(SLOTS);
export const MAX_INV = 30;

// Waffentypen. kind 'melee' = Bogen vor dem Spieler, 'proj' = Geschoss.
export const WEAPONS = {
  schwert: { name: 'Schwert', kind: 'melee', cd: 0.4, range: 2.5, cos: 0.34, dmg: 1, knock: 5, heavy: { r: 3.2, m: 2.2, kn: 11 } },
  grossschwert: { name: 'Großschwert', kind: 'melee', cd: 0.7, range: 3.1, cos: 0.0, dmg: 1.9, knock: 8, heavy: { r: 3.8, m: 2.6, kn: 14 } },
  dolch: { name: 'Dolch', kind: 'melee', cd: 0.22, range: 1.9, cos: 0.5, dmg: 0.6, knock: 2, crit: 15, heavy: { r: 2.4, m: 2.0, kn: 6 } },
  stab: { name: 'Magischer Stab', kind: 'proj', cd: 0.5, speed: 13, life: 0.8, dmg: 1.0, knock: 3, heavy: { r: 3.2, m: 2.0, kn: 9 } },
  bogen: { name: 'Bogen', kind: 'proj', cd: 0.55, speed: 20, life: 1.1, dmg: 1.25, knock: 3, heavy: { r: 3.0, m: 2.0, kn: 8 } },
  hammer: { name: 'Hammer', kind: 'melee', cd: 0.85, range: 2.6, cos: -0.2, dmg: 2.4, knock: 12, heavy: { r: 4.2, m: 3.0, kn: 16 } },
};

export const SLOT_NAMES = {
  helm: ['Lederhaube', 'Eisenhelm', 'Schleimkrone'],
  brust: ['Lederpanzer', 'Kettenhemd', 'Plattenpanzer'],
  schulter: ['Lederschulter', 'Stahlschulter'],
  amulett: ['Amulett', 'Talisman'],
  ring: ['Ring', 'Siegelring'],
  relikt: ['Relikt', 'Kristallsplitter'],
};

// Legendäre Gegenstände mit einzigartigen Effekten
export const LEGENDS = [
  { id: 'flammenherz', name: 'Flammenherz', slot: 'relikt', desc: 'Starke Angriffe lösen zusätzliche Explosionen aus.', stats: { hp: 30, mag: 15 } },
  { id: 'blutklinge', name: 'Blutklinge', slot: 'weapon', base: 'schwert', desc: 'Heilt dich bei Treffern um 6 % des Schadens.', stats: { atk: 8, ls: 6 } },
  { id: 'donnerfaust', name: 'Donnerfaust', slot: 'weapon', base: 'hammer', desc: 'Aufschläge rufen Blitze auf nahe Gegner herab.', stats: { atk: 10 } },
  { id: 'schutzgeist', name: 'Schutzgeist-Ring', slot: 'ring', desc: 'Ausweichrollen gewähren einen Schild.', stats: { armor: 10, hp: 25 } },
  { id: 'echo', name: 'Echostab', slot: 'weapon', base: 'stab', desc: 'Besiegte Gegner verkürzen alle Abklingzeiten.', stats: { atk: 6, mag: 20 } },
  { id: 'sturmamulett', name: 'Sturmamulett', slot: 'amulett', desc: 'Kritische Treffer springen als Blitz auf einen weiteren Gegner über.', stats: { crit: 10, spd: 8 } },
];

// Schleimfarben (weitere Farben folgen in Phase 6)
export const SLIMES = {
  rot: { name: 'Feuerschleim', role: 'Flächenschaden', body: 0xff4a24, core: 0xffa020, abil: ['feuerball', 'flammenexplosion', 'feuerspur'], ult: 'inferno' },
};
export const NEUTRAL_ABIL = ['schleimwurf', 'stampfer', 'heilgel'];

// Fähigkeiten. dmg ist ein Faktor auf den Magie-Schaden. lvl = Freischaltstufe.
export const ABIL = {
  feuerball: { name: 'Feuerball', lvl: 1, cd: 1.4, kind: 'proj', speed: 13, life: 1.2, dmg: 1.5, splash: 1.7, status: { burn: 3 }, color: 0xff7a20, desc: 'Explodierendes Geschoss, setzt Gegner in Brand.' },
  flammenexplosion: { name: 'Flammenexplosion', lvl: 4, cd: 6, kind: 'burst', at: 'self', r: 3.6, dmg: 2.2, kn: 9, status: { burn: 3 }, color: 0xff6a18, desc: 'Feuerwelle um dich herum.' },
  feuerspur: { name: 'Feuerspur', lvl: 8, cd: 9, kind: 'trail', dur: 4.5, r: 1.1, tick: 0.4, dmg: 0.7, status: { burn: 2 }, color: 0xff8a20, desc: 'Hinterlässt brennenden Boden.' },
  inferno: { name: 'Inferno', ult: true, lvl: 15, cd: 35, kind: 'burst', at: 'self', r: 7.5, dmg: 6, kn: 12, status: { burn: 5 }, color: 0xff5010, desc: 'Gewaltige Feuerexplosion.' },
  schleimwurf: { name: 'Schleimwurf', lvl: 1, cd: 1.0, kind: 'proj', speed: 14, life: 1, dmg: 1.0, splash: 0, color: 0x9ad24a, desc: 'Schneller Schleimklumpen.' },
  stampfer: { name: 'Stampfer', lvl: 2, cd: 5, kind: 'burst', at: 'self', r: 3, dmg: 1.6, kn: 8, color: 0xc8b070, desc: 'Erschütternder Aufprall.' },
  heilgel: { name: 'Heilgel', lvl: 3, cd: 12, kind: 'heal', pct: 0.3, color: 0x70e090, desc: 'Heilt 30 % deines Lebens.' },
};

// Gegnertypen. ai: melee | ranged. Werte gelten für Gegnerstufe 1 und werden mit der Stufe skaliert.
export const ENEMIES = {
  wurzling: { name: 'Wurzling', ai: 'melee', hp: 14, spd: 2.8, dmg: 3, r: 0.55, xp: 6, gold: 1 },
  spuckpflanze: { name: 'Spuckpflanze', ai: 'ranged', hp: 9, spd: 2.0, dmg: 3, r: 0.55, xp: 8, gold: 1 },
  // Mini-Boss und Endboss (ai 'boss'): große Hitbox, Telegraph-Angriffe, Phasen, Schwachpunkt
  waechter: { name: 'Wurzelwächter', ai: 'boss', boss: 1, hp: 90, spd: 2.2, dmg: 6, r: 0.95, xp: 60, gold: 6 },
  wurzelkoenig: { name: 'Der Alte Wurzelkönig', ai: 'boss', boss: 2, hp: 260, spd: 1.8, dmg: 9, r: 1.5, xp: 220, gold: 25 },
};
export const enemyScale = (lvl) => ({ hp: 1 + 0.18 * (lvl - 1), dmg: 1 + 0.12 * (lvl - 1), xp: 1 + 0.25 * (lvl - 1) });
