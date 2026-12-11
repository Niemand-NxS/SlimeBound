// Spieldaten: Seltenheiten, Waffen, Ausrüstung, Fähigkeiten, Gegner. Reine Daten, keine Logik.
export const RARITY = [
  { id: 0, name: 'Gewöhnlich', color: 0xb8b0a0, css: '#c8c0b0', mult: 1 },
  { id: 1, name: 'Ungewöhnlich', color: 0x3ec030, css: '#5ae04a', mult: 1.25 },
  { id: 2, name: 'Selten', color: 0x2a78f0, css: '#5a9aff', mult: 1.55 },
  { id: 3, name: 'Episch', color: 0xb030e0, css: '#c860ff', mult: 1.9 },
  { id: 4, name: 'Legendär', color: 0xffa010, css: '#ffb830', mult: 2.4 },
];

export const SLOTS = { weapon: 'Waffe', helm: 'Helm', brust: 'Körperpanzer', schulter: 'Schulterstücke', amulett: 'Amulett', ring: 'Ring', relikt: 'Relikt', rune: 'Rune' };
export const SLOT_KEYS = Object.keys(SLOTS);
export const MAX_INV = 30;

// Waffentypen. kind 'melee' = Bogen vor dem Spieler, 'proj' = Geschoss.
export const WEAPONS = {
  schwert: { name: 'Schwert', kind: 'melee', cd: 0.4, range: 2.5, cos: 0.34, dmg: 1, knock: 5, heavy: { r: 3.2, m: 2.2, kn: 11 } },
  grossschwert: { name: 'Großschwert', kind: 'melee', cd: 0.7, range: 3.1, cos: 0.0, dmg: 1.9, knock: 8, heavy: { r: 3.8, m: 2.6, kn: 14 } },
  dolch: { name: 'Dolch', kind: 'melee', cd: 0.22, range: 1.9, cos: 0.5, dmg: 0.6, knock: 2, crit: 15, heavy: { r: 2.4, m: 2.0, kn: 6 } },
  stab: { name: 'Magischer Stab', kind: 'proj', cd: 0.5, speed: 13, life: 0.8, dmg: 1.0, knock: 3, heavy: { r: 3.2, m: 2.0, kn: 9 } },
  bogen: { name: 'Bogen', kind: 'proj', cd: 0.55, speed: 20, life: 1.1, dmg: 1.25, knock: 3, heavy: { r: 3.0, m: 2.0, kn: 8 } },
  speer: { name: 'Speer', kind: 'melee', cd: 0.45, range: 3.4, cos: 0.62, dmg: 1.1, knock: 4, heavy: { r: 3.4, m: 2.1, kn: 9 } },
  armbrust: { name: 'Armbrust', kind: 'proj', cd: 0.9, speed: 24, life: 1.2, dmg: 2.0, knock: 5, heavy: { r: 3.0, m: 2.4, kn: 10 } },
  hammer: { name: 'Hammer', kind: 'melee', cd: 0.85, range: 2.6, cos: -0.2, dmg: 2.4, knock: 12, heavy: { r: 4.2, m: 3.0, kn: 16 } },
};

export const SLOT_NAMES = {
  helm: ['Lederhaube', 'Eisenhelm', 'Schleimkrone', 'Kristallhelm', 'Schattenkapuze'],
  brust: ['Lederpanzer', 'Kettenhemd', 'Plattenpanzer', 'Schuppenpanzer', 'Tempelharnisch'],
  schulter: ['Lederschulter', 'Stahlschulter', 'Glutschulter', 'Knochenschulter'],
  amulett: ['Amulett', 'Talisman', 'Sonnenamulett', 'Mondanhänger'],
  ring: ['Ring', 'Siegelring', 'Runenring', 'Schlangenring'],
  relikt: ['Relikt', 'Kristallsplitter', 'Alte Münze', 'Seelenlaterne'],
};

// Runen: Hauptwert je Runenart (Stat-Schlüssel siehe items.js AFFIX). Wirkung in sim.js.
export const RUNES = [
  { name: 'Glutrune', stat: 'burnHit', desc: 'Chance, dass Standardangriffe Gegner entzünden.' },
  { name: 'Beuterune', stat: 'lootM', desc: 'Erhöht die Chance auf Gegenstands-Drops.' },
  { name: 'Wächterrune', stat: 'ward', desc: 'Schild zu Beginn jedes Dungeons (in % des Lebens).' },
  { name: 'Goldrune', stat: 'goldM', desc: 'Mehr Gold von Gegnern.' },
];

// Legendäre Gegenstände mit einzigartigen Effekten
export const LEGENDS = [
  { id: 'flammenherz', name: 'Flammenherz', slot: 'relikt', desc: 'Starke Angriffe lösen zusätzliche Explosionen aus.', stats: { hp: 30, mag: 15 } },
  { id: 'blutklinge', name: 'Blutklinge', slot: 'weapon', base: 'schwert', desc: 'Heilt dich bei Treffern um 6 % des Schadens.', stats: { atk: 8, ls: 6 } },
  { id: 'donnerfaust', name: 'Donnerfaust', slot: 'weapon', base: 'hammer', desc: 'Aufschläge rufen Blitze auf nahe Gegner herab.', stats: { atk: 10 } },
  { id: 'schutzgeist', name: 'Schutzgeist-Ring', slot: 'ring', desc: 'Ausweichrollen gewähren einen Schild.', stats: { armor: 10, hp: 25 } },
  { id: 'echo', name: 'Echostab', slot: 'weapon', base: 'stab', desc: 'Besiegte Gegner verkürzen alle Abklingzeiten.', stats: { atk: 6, mag: 20 } },
  { id: 'frostbiss', name: 'Frostbiss', slot: 'weapon', base: 'speer', desc: 'Treffer verlangsamen Gegner.', stats: { atk: 8, spd: 4 } },
  { id: 'giftzahn', name: 'Giftzahn', slot: 'weapon', base: 'dolch', desc: 'Treffer vergiften Gegner (Schaden über Zeit).', stats: { atk: 5, crit: 8 } },
  { id: 'wurzelkrone', name: 'Wurzelkrone', slot: 'helm', desc: 'Dein Leben regeneriert sich stark.', stats: { hp: 40, regen: 1.2 } },
  { id: 'lichtpanzer', name: 'Lichtpanzer', slot: 'brust', desc: 'Sehr hohe Rüstung und mehr Leben.', stats: { armor: 24, hp: 50 } },
  { id: 'sturmamulett', name: 'Sturmamulett', slot: 'amulett', desc: 'Kritische Treffer springen als Blitz auf einen weiteren Gegner über.', stats: { crit: 10, spd: 8 } },
];

// Schleimfarben: je 3 Fähigkeiten (Stufe 1/4/8) und 1 ultimative Fähigkeit (Stufe 15)
export const SLIMES = {
  rot: { name: 'Feuerschleim', role: 'Flächenschaden', body: 0xff4a24, core: 0xffa020, abil: ['feuerball', 'flammenexplosion', 'feuerspur'], ult: 'inferno' },
  blau: { name: 'Frostschleim', role: 'Kontrolle', body: 0x2a6af0, core: 0x80d4ff, abil: ['eisspeer', 'frostring', 'eisbahn'], ult: 'blizzard' },
  gruen: { name: 'Giftschleim', role: 'Heilung & Gift', body: 0x2eb83a, core: 0xc8f060, abil: ['giftpfeil', 'heilranke', 'dornenfeld'], ult: 'urwald' },
  lila: { name: 'Arkanschleim', role: 'Burst-Schaden', body: 0x9a36d8, core: 0xe494ff, abil: ['arkanstrahl', 'blinkschritt', 'leerensog'], ult: 'singularitaet' },
  gelb: { name: 'Blitzschleim', role: 'Tempo', body: 0xf0c01c, core: 0xfff27a, abil: ['blitzbolzen', 'donnerschlag', 'statikfeld'], ult: 'gewitter' },
  weiss: { name: 'Lichtschleim', role: 'Unterstützung', body: 0xe8e6f2, core: 0xffffff, abil: ['lichtstrahl', 'segen', 'lichtkreis'], ult: 'himmelslicht' },
};
export const NEUTRAL_ABIL = ['schleimwurf', 'stampfer', 'heilgel'];

// Fähigkeiten. dmg ist ein Faktor auf den Magie-Schaden. lvl = Freischaltstufe.
// kind: proj (Geschoss) | burst (Fläche um dich; healPct/haste/shield optional) | trail (Bodenzone) | heal | dash (Sprung nach vorn)
export const ABIL = {
  feuerball: { name: 'Feuerball', lvl: 1, cd: 1.4, kind: 'proj', speed: 13, life: 1.2, dmg: 1.5, splash: 1.7, status: { burn: 3 }, color: 0xff7a20, desc: 'Explodierendes Geschoss, setzt Gegner in Brand.' },
  flammenexplosion: { name: 'Flammenexplosion', lvl: 4, cd: 6, kind: 'burst', at: 'self', r: 3.6, dmg: 2.2, kn: 9, status: { burn: 3 }, color: 0xff6a18, desc: 'Feuerwelle um dich herum.' },
  feuerspur: { name: 'Feuerspur', lvl: 8, cd: 9, kind: 'trail', dur: 4.5, r: 1.1, tick: 0.4, dmg: 0.7, status: { burn: 2 }, color: 0xff8a20, desc: 'Hinterlässt brennenden Boden.' },
  inferno: { name: 'Inferno', ult: true, lvl: 15, cd: 35, kind: 'burst', at: 'self', r: 7.5, dmg: 6, kn: 12, status: { burn: 5 }, color: 0xff5010, desc: 'Gewaltige Feuerexplosion.' },
  // Frost: verlangsamt
  eisspeer: { name: 'Eisspeer', lvl: 1, cd: 1.3, kind: 'proj', speed: 16, life: 1.2, dmg: 1.4, splash: 1.2, status: { slow: 2.5 }, color: 0x6ac4ff, desc: 'Eisgeschoss, verlangsamt getroffene Gegner.' },
  frostring: { name: 'Frostring', lvl: 4, cd: 7, kind: 'burst', at: 'self', r: 4, dmg: 1.8, kn: 5, status: { slow: 4 }, color: 0x8ad8ff, desc: 'Frostwelle, die Gegner stark verlangsamt.' },
  eisbahn: { name: 'Eisbahn', lvl: 8, cd: 9, kind: 'trail', dur: 4.5, r: 1.3, tick: 0.4, dmg: 0.6, status: { slow: 1.5 }, color: 0x9ae0ff, desc: 'Eisiger Boden verlangsamt und schädigt Gegner.' },
  blizzard: { name: 'Blizzard', ult: true, lvl: 15, cd: 35, kind: 'burst', at: 'self', r: 8, dmg: 5, kn: 6, status: { slow: 6 }, color: 0xb0e8ff, desc: 'Eissturm: großer Schaden, Gegner kriechen.' },
  // Gift: Schaden über Zeit und Heilung
  giftpfeil: { name: 'Giftpfeil', lvl: 1, cd: 1.1, kind: 'proj', speed: 18, life: 1.2, dmg: 1.1, splash: 0, status: { burn: 4 }, color: 0x4ad040, desc: 'Schneller Pfeil, vergiftet (Schaden über Zeit).' },
  heilranke: { name: 'Heilranke', lvl: 4, cd: 10, kind: 'heal', pct: 0.4, color: 0x70e060, desc: 'Heilt 40 % deines Lebens.' },
  dornenfeld: { name: 'Dornenfeld', lvl: 8, cd: 9, kind: 'trail', dur: 4.5, r: 1.2, tick: 0.4, dmg: 0.7, status: { burn: 3 }, color: 0x58b030, desc: 'Giftige Dornen auf dem Boden.' },
  urwald: { name: 'Urwald', ult: true, lvl: 15, cd: 35, kind: 'burst', at: 'self', r: 7, dmg: 4.5, kn: 4, healPct: 0.5, status: { burn: 5 }, color: 0x3a9a30, desc: 'Giftwelle, die dich zugleich zur Hälfte heilt.' },
  // Arkan: hoher Burst-Schaden
  arkanstrahl: { name: 'Arkanstrahl', lvl: 1, cd: 1.8, kind: 'proj', speed: 24, life: 1.0, dmg: 2.3, splash: 0.8, color: 0xc060f0, desc: 'Schneller Strahl mit hohem Einzelschaden.' },
  blinkschritt: { name: 'Blinkschritt', lvl: 4, cd: 6, kind: 'dash', dist: 5, r: 2.4, dmg: 1.6, kn: 4, color: 0xd080ff, desc: 'Teleportiert dich nach vorn, kurz unverwundbar, Schaden am Ziel.' },
  leerensog: { name: 'Leerensog', lvl: 8, cd: 8, kind: 'burst', at: 'self', r: 5, dmg: 2.8, kn: -9, color: 0x8a30c0, desc: 'Zieht Gegner zu dir und verletzt sie.' },
  singularitaet: { name: 'Singularität', ult: true, lvl: 15, cd: 35, kind: 'burst', at: 'self', r: 8.5, dmg: 7, kn: -12, color: 0x6a20a0, desc: 'Gewaltiger Sog mit sehr hohem Schaden.' },
  // Blitz: Tempo
  blitzbolzen: { name: 'Blitzbolzen', lvl: 1, cd: 0.9, kind: 'proj', speed: 26, life: 0.9, dmg: 1.2, splash: 0.9, color: 0xffe040, desc: 'Sehr schneller Bolzen, kurze Abklingzeit.' },
  donnerschlag: { name: 'Donnerschlag', lvl: 4, cd: 5, kind: 'burst', at: 'self', r: 3.4, dmg: 2.0, kn: 8, haste: 3, color: 0xffd830, desc: 'Schlag um dich herum, danach 3 s schneller.' },
  statikfeld: { name: 'Statikfeld', lvl: 8, cd: 8, kind: 'trail', dur: 4.5, r: 1.3, tick: 0.3, dmg: 0.8, color: 0xffe860, desc: 'Elektrisierter Boden.' },
  gewitter: { name: 'Gewitter', ult: true, lvl: 15, cd: 30, kind: 'burst', at: 'self', r: 9, dmg: 5.5, kn: 9, haste: 8, color: 0xffe020, desc: 'Gewaltiger Blitzsturm, danach 8 s deutlich schneller.' },
  // Licht: Unterstützung
  lichtstrahl: { name: 'Lichtstrahl', lvl: 1, cd: 1.2, kind: 'proj', speed: 20, life: 1.1, dmg: 1.3, splash: 1.0, color: 0xfff0b0, desc: 'Heller Strahl.' },
  segen: { name: 'Segen', lvl: 4, cd: 11, kind: 'heal', pct: 0.3, shield: 0.2, color: 0xfff4c0, desc: 'Heilt 30 % und gibt einen Schild (20 % des Lebens).' },
  lichtkreis: { name: 'Lichtkreis', lvl: 8, cd: 9, kind: 'trail', dur: 4.5, r: 1.4, tick: 0.4, dmg: 0.7, color: 0xfff0a0, desc: 'Geweihter Boden schädigt Gegner.' },
  himmelslicht: { name: 'Himmelslicht', ult: true, lvl: 15, cd: 35, kind: 'burst', at: 'self', r: 8, dmg: 4.5, kn: 6, healPct: 0.5, shield: 0.3, color: 0xfffadc, desc: 'Lichtexplosion: heilt zur Hälfte und gibt einen Schild.' },
  schleimwurf: { name: 'Schleimwurf', lvl: 1, cd: 1.0, kind: 'proj', speed: 14, life: 1, dmg: 1.0, splash: 0, color: 0x9ad24a, desc: 'Schneller Schleimklumpen.' },
  stampfer: { name: 'Stampfer', lvl: 2, cd: 5, kind: 'burst', at: 'self', r: 3, dmg: 1.6, kn: 8, color: 0xc8b070, desc: 'Erschütternder Aufprall.' },
  heilgel: { name: 'Heilgel', lvl: 3, cd: 12, kind: 'heal', pct: 0.3, color: 0x70e090, desc: 'Heilt 30 % deines Lebens.' },
};

// Gegnertypen. ai: melee | ranged | boss. Werte gelten für Gegnerstufe 1 und werden mit der Stufe skaliert.
// Boss-Felder: pat = [Grenze Aufschlag, Grenze Linie] (Rest = Kugelring), ring = Anzahl Kugeln, rspd = Kugeltempo.
export const ENEMIES = {
  wurzling: { name: 'Wurzling', ai: 'melee', hp: 14, spd: 2.8, dmg: 3, r: 0.55, xp: 6, gold: 1 },
  spuckpflanze: { name: 'Spuckpflanze', ai: 'ranged', hp: 9, spd: 2.0, dmg: 3, r: 0.55, xp: 8, gold: 1 },
  borkeneber: { name: 'Borkeneber', ai: 'brute', hp: 30, spd: 2.3, dmg: 5, r: 0.75, xp: 11, gold: 2 },
  waechter: { name: 'Wurzelwächter', ai: 'boss', boss: 1, hp: 90, spd: 2.2, dmg: 6, r: 0.95, xp: 60, gold: 6 },
  wurzelkoenig: { name: 'Der Alte Wurzelkönig', ai: 'boss', boss: 2, hp: 260, spd: 1.8, dmg: 9, r: 1.5, xp: 220, gold: 25 },
  // Kristallhöhlen: schnelle Käfer, Splitterschützen, Linien-Angriffe
  kristallkaefer: { name: 'Kristallkäfer', ai: 'melee', hp: 18, spd: 3.6, dmg: 4, r: 0.5, xp: 8, gold: 1 },
  splitterschuetze: { name: 'Splitterschütze', ai: 'ranged', hp: 11, spd: 2.2, dmg: 4, r: 0.55, xp: 10, gold: 2 },
  kristallrammer: { name: 'Kristallrammer', ai: 'brute', hp: 38, spd: 2.4, dmg: 7, r: 0.8, xp: 14, gold: 2 },
  kristallgolem: { name: 'Kristallgolem', ai: 'boss', boss: 1, hp: 120, spd: 2.0, dmg: 8, r: 1.0, xp: 80, gold: 8, pat: [0.3, 0.7], ring: 10 },
  kristallfuerst: { name: 'Der Kristallfürst', ai: 'boss', boss: 2, hp: 340, spd: 2.0, dmg: 11, r: 1.5, xp: 300, gold: 32, pat: [0.25, 0.65], ring: 18, rspd: 7 },
  // Glutkluft: zähe Krieger, feuerspeiende Schützen, viele Kugeln
  aschekrieger: { name: 'Aschekrieger', ai: 'melee', hp: 28, spd: 2.6, dmg: 6, r: 0.6, xp: 12, gold: 2 },
  funkenwerfer: { name: 'Funkenwerfer', ai: 'ranged', hp: 14, spd: 2.2, dmg: 6, r: 0.55, xp: 14, gold: 2 },
  lavabulle: { name: 'Lavabulle', ai: 'brute', hp: 55, spd: 2.3, dmg: 10, r: 0.85, xp: 20, gold: 3 },
  schlackenbrecher: { name: 'Schlackenbrecher', ai: 'boss', boss: 1, hp: 170, spd: 2.1, dmg: 11, r: 1.05, xp: 110, gold: 10, pat: [0.35, 0.6], ring: 14 },
  magmatitan: { name: 'Der Magmatitan', ai: 'boss', boss: 2, hp: 460, spd: 1.7, dmg: 15, r: 1.7, xp: 420, gold: 42, pat: [0.35, 0.55], ring: 22, rspd: 6.5 },
  // Vergessener Tempel: Steinwächter mit viel Leben, Kultisten, viele Aufschläge
  sandgeist: { name: 'Sandgeist', ai: 'melee', hp: 36, spd: 2.4, dmg: 8, r: 0.6, xp: 16, gold: 3 },
  runenkultist: { name: 'Runenkultist', ai: 'ranged', hp: 18, spd: 2.4, dmg: 8, r: 0.55, xp: 18, gold: 3 },
  steinskarabaeus: { name: 'Steinskarabäus', ai: 'brute', hp: 68, spd: 2.4, dmg: 13, r: 0.8, xp: 26, gold: 4 },
  tempelhueter: { name: 'Tempelhüter', ai: 'boss', boss: 1, hp: 230, spd: 2.0, dmg: 14, r: 1.05, xp: 150, gold: 12, pat: [0.6, 0.85], ring: 12 },
  sonnenpharao: { name: 'Der Sonnenpharao', ai: 'boss', boss: 2, hp: 600, spd: 1.8, dmg: 19, r: 1.6, xp: 560, gold: 55, pat: [0.6, 0.85], ring: 16, rspd: 6 },
  // Schattenreich: flinke Läufer, Seelenflüsterer, schnelle Kugelringe
  schattenlaeufer: { name: 'Schattenläufer', ai: 'melee', hp: 40, spd: 3.9, dmg: 10, r: 0.5, xp: 20, gold: 3 },
  seelenfluesterer: { name: 'Seelenflüsterer', ai: 'ranged', hp: 22, spd: 2.6, dmg: 10, r: 0.55, xp: 22, gold: 4 },
  schattenhetzer: { name: 'Schattenhetzer', ai: 'brute', hp: 76, spd: 2.8, dmg: 16, r: 0.75, xp: 32, gold: 5 },
  albtraumritter: { name: 'Albtraumritter', ai: 'boss', boss: 1, hp: 300, spd: 2.6, dmg: 17, r: 1.0, xp: 200, gold: 15, pat: [0.3, 0.7], ring: 12 },
  schattenregent: { name: 'Der Schattenregent', ai: 'boss', boss: 2, hp: 780, spd: 2.2, dmg: 24, r: 1.6, xp: 760, gold: 70, pat: [0.25, 0.6], ring: 24, rspd: 8 },
};
// Rollen je Gebiet: melee (Läufer) / ranged (Schütze) / brute (Brecher, greift mit Ansturm an), mini (Mini-Boss), boss (Endboss)
export const AREA_ENEMIES = {
  wald: { melee: 'wurzling', ranged: 'spuckpflanze', brute: 'borkeneber', mini: 'waechter', boss: 'wurzelkoenig' },
  kristall: { melee: 'kristallkaefer', ranged: 'splitterschuetze', brute: 'kristallrammer', mini: 'kristallgolem', boss: 'kristallfuerst' },
  glut: { melee: 'aschekrieger', ranged: 'funkenwerfer', brute: 'lavabulle', mini: 'schlackenbrecher', boss: 'magmatitan' },
  tempel: { melee: 'sandgeist', ranged: 'runenkultist', brute: 'steinskarabaeus', mini: 'tempelhueter', boss: 'sonnenpharao' },
  schatten: { melee: 'schattenlaeufer', ranged: 'seelenfluesterer', brute: 'schattenhetzer', mini: 'albtraumritter', boss: 'schattenregent' },
};
export const enemyScale = (lvl) => ({ hp: 1 + 0.18 * (lvl - 1), dmg: 1 + 0.12 * (lvl - 1), xp: 1 + 0.25 * (lvl - 1) });

// Anomalien (je Dungeon-Durchlauf zufällig, für alle Spieler eines Raums gleich): Multiplikatoren
export const ANOMALIES = {
  blutmond: { name: 'Blutmond', desc: 'Gegner schlagen 30 % härter, dafür +40 % Erfahrung und Gold.', dmg: 1.3, reward: 1.4 },
  eisenhaut: { name: 'Eisenhaut', desc: 'Gegner haben 40 % mehr Leben, dafür +25 % Erfahrung und Gold.', hp: 1.4, reward: 1.25 },
  hetzjagd: { name: 'Hetzjagd', desc: 'Gegner sind 25 % schneller, dafür +30 % Erfahrung und Gold.', spd: 1.25, reward: 1.3 },
  gluecksstraehne: { name: 'Glücksträhne', desc: 'Mehr Gegenstands-Drops, keine Nachteile.', drop: 2 },
};
// Weltereignisse (zeitgesteuert im Dungeon)
export const WORLD_EVENTS = {
  flut: { name: 'Schleimflut', text: 'Eine Welle von Gegnern bricht herein!' },
  elite: { name: 'Elite-Jäger', text: 'Ein mächtiger Elite-Gegner erscheint – er lässt sicher Beute fallen!' },
};
// Spielmodi
export const MODES = {
  normal: { name: 'Dungeon' },
  bossjagd: { name: 'Boss-Jagd', reward: 1.5 },
  endlos: { name: 'Endlos' },
};
