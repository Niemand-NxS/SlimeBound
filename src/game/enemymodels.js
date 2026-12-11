// Voxel-Modelle der Gegner: pro Gebiet drei Typen (Läufer, Schütze, Brecher) mit eigener Silhouette.
// Jede Funktion baut in Gruppe g und gibt die Höhe zurück (für Trefferblitz und Lebensbalken).
const EYE = 0xf4efe2;
const eyes = (P, g, y, z, dx = 0.22, s = 0.16, c = EYE) => { P(g, s, s, 0.1, c, -dx, y, z, false); P(g, s, s, 0.1, c, dx, y, z, false); };

const M = {
  // ---------- Wurzelwald ----------
  wurzling(g, t, P, S) { // Wurzelkrabbler: flacher Körper, sechs Wurzelbeine, Moosrücken
    P(g, 0.95, 0.5, 0.95, t.enemy, 0, 0.5, 0);
    P(g, 0.8, 0.22, 0.8, t.leaf, 0, 0.85, 0);
    P(g, 0.3, 0.3, 0.3, t.leaf, -0.2, 1.05, 0.1);
    for (const [x, z] of [[-0.55, -0.3], [-0.55, 0.1], [-0.5, 0.45], [0.55, -0.3], [0.55, 0.1], [0.5, 0.45]]) { P(g, 0.2, 0.3, 0.12, S(t.enemy, 0.7), x, 0.2, z); P(g, 0.12, 0.2, 0.12, S(t.enemy, 0.55), x * 1.25, 0.08, z); }
    eyes(P, g, 0.62, 0.48);
    return 1.2;
  },
  spuckpflanze(g, t, P, S) { // Blütenschütze: Stängel, Blatt, großer Kopf mit rotem Blütenkranz
    P(g, 0.28, 1.0, 0.28, t.leaf, 0, 0.5, 0);
    P(g, 0.6, 0.12, 0.25, t.leaf, -0.4, 0.55, 0); P(g, 0.6, 0.12, 0.25, t.leaf, 0.4, 0.4, 0);
    P(g, 0.75, 0.6, 0.75, t.enemy2, 0, 1.3, 0);
    for (const [x, z, w, d] of [[0, 0.5, 0.7, 0.14], [0, -0.5, 0.7, 0.14], [0.5, 0, 0.14, 0.7], [-0.5, 0, 0.14, 0.7]]) P(g, w, 0.5, d, S(t.enemy2, 1.25), x, 1.4, z);
    P(g, 0.4, 0.2, 0.1, 0x2a1a16, 0, 1.2, 0.4, false);
    P(g, 0.1, 0.1, 0.12, 0xf0e8c0, -0.12, 1.2, 0.42, false); P(g, 0.1, 0.1, 0.12, 0xf0e8c0, 0.12, 1.2, 0.42, false);
    eyes(P, g, 1.5, 0.4, 0.2, 0.14);
    return 1.9;
  },
  borkeneber(g, t, P, S) { // Borkeneber: massiger Eber mit Rindenplatten und Hauern
    P(g, 1.0, 0.75, 1.5, t.enemy, 0, 0.7, 0);
    P(g, 0.7, 0.55, 0.6, S(t.enemy, 1.1), 0, 0.82, 0.85);
    P(g, 0.4, 0.28, 0.2, S(t.enemy, 0.75), 0, 0.72, 1.2);
    for (let i = 0; i < 4; i++) P(g, 0.9, 0.12, 0.28, t.trunk, 0, 1.12 + (i % 2) * 0.04, -0.5 + i * 0.4);
    P(g, 0.2, 0.2, 0.3, 0xf0e6c8, -0.28, 0.6, 1.2); P(g, 0.2, 0.2, 0.3, 0xf0e6c8, 0.28, 0.6, 1.2);
    P(g, 0.25, 0.3, 0.2, t.leaf, 0, 0.95, -0.85);
    for (const [x, z] of [[-0.35, -0.55], [0.35, -0.55], [-0.35, 0.55], [0.35, 0.55]]) P(g, 0.25, 0.4, 0.25, S(t.enemy, 0.6), x, 0.2, z);
    eyes(P, g, 0.95, 1.12, 0.22, 0.12, 0xe8b040);
    return 1.3;
  },
  // ---------- Kristallhöhlen ----------
  kristallkaefer(g, t, P, S) { // Käfer mit dunklem Panzer, Kristallstacheln, Kieferzangen
    P(g, 1.0, 0.45, 1.2, S(t.enemy, 0.7), 0, 0.5, 0);
    P(g, 0.6, 0.35, 0.5, S(t.enemy, 0.55), 0, 0.55, 0.7);
    for (const [x, z, h] of [[-0.3, -0.3, 0.6], [0.3, -0.3, 0.5], [0, 0.0, 0.8], [-0.25, 0.3, 0.45], [0.28, 0.3, 0.55]]) P(g, 0.2, h, 0.2, t.leaf, x, 0.75 + h / 2, z);
    P(g, 0.12, 0.12, 0.3, 0xdcd8c8, -0.2, 0.45, 1.05); P(g, 0.12, 0.12, 0.3, 0xdcd8c8, 0.2, 0.45, 1.05);
    for (const z of [-0.4, 0, 0.4]) { P(g, 0.4, 0.1, 0.1, S(t.enemy, 0.5), -0.65, 0.22, z); P(g, 0.4, 0.1, 0.1, S(t.enemy, 0.5), 0.65, 0.22, z); }
    eyes(P, g, 0.7, 0.98, 0.18, 0.12, 0xb8e0f0);
    return 1.0;
  },
  splitterschuetze(g, t, P, S) { // Schwebender Kristallkern mit kreisenden Splittern
    P(g, 0.55, 0.9, 0.55, t.leaf, 0, 1.0, 0);
    P(g, 0.3, 0.5, 0.3, 0xe0f2fa, 0, 1.05, 0);
    P(g, 0.3, 0.55, 0.3, S(t.leaf, 1.15), -0.55, 1.3, 0.1); P(g, 0.25, 0.45, 0.25, S(t.leaf, 1.15), 0.55, 0.8, -0.1);
    P(g, 0.22, 0.4, 0.22, S(t.leaf, 0.9), 0.1, 1.75, 0.45); P(g, 0.22, 0.4, 0.22, S(t.leaf, 0.9), -0.15, 0.55, -0.5);
    P(g, 0.5, 0.2, 0.5, S(t.enemy, 0.7), 0, 0.3, 0);
    P(g, 0.12, 0.12, 0.1, 0x1a2a34, -0.13, 1.1, 0.28, false); P(g, 0.12, 0.12, 0.1, 0x1a2a34, 0.13, 1.1, 0.28, false);
    return 1.9;
  },
  kristallrammer(g, t, P, S) { // Felsiger Koloss mit großem Kristallhorn
    P(g, 1.2, 0.9, 1.4, t.enemy, 0, 0.75, 0);
    P(g, 0.9, 0.6, 0.6, S(t.enemy, 0.85), 0, 0.85, 0.85);
    P(g, 0.3, 0.3, 0.9, t.leaf, 0, 1.15, 1.35); P(g, 0.2, 0.2, 0.5, 0xe0f2fa, 0, 1.2, 1.9);
    for (const x of [-0.45, 0, 0.45]) P(g, 0.25, 0.55, 0.25, t.leaf, x, 1.45, -0.3);
    for (const [x, z] of [[-0.45, -0.5], [0.45, -0.5], [-0.45, 0.5], [0.45, 0.5]]) P(g, 0.35, 0.45, 0.35, S(t.enemy, 0.6), x, 0.22, z);
    eyes(P, g, 1.0, 1.18, 0.24, 0.14, 0xb8e0f0);
    return 1.7;
  },
  // ---------- Glutkluft ----------
  aschekrieger(g, t, P, S) { // Dunkler Krieger mit Glutrissen und Hörnerhelm
    P(g, 0.7, 0.8, 0.45, t.enemy, 0, 1.05, 0);
    P(g, 0.12, 0.5, 0.05, 0xe0701c, -0.1, 1.05, 0.24, false); P(g, 0.3, 0.1, 0.05, 0xe0701c, 0.08, 1.15, 0.24, false);
    P(g, 0.5, 0.5, 0.5, S(t.enemy, 1.15), 0, 1.7, 0);
    P(g, 0.12, 0.35, 0.12, 0xd8d0c0, -0.3, 2.05, 0); P(g, 0.12, 0.35, 0.12, 0xd8d0c0, 0.3, 2.05, 0);
    P(g, 0.3, 0.3, 0.3, S(t.enemy, 0.8), -0.55, 1.3, 0); P(g, 0.3, 0.3, 0.3, S(t.enemy, 0.8), 0.55, 1.3, 0);
    P(g, 0.2, 0.6, 0.2, S(t.enemy, 0.7), -0.2, 0.3, 0); P(g, 0.2, 0.6, 0.2, S(t.enemy, 0.7), 0.2, 0.3, 0);
    P(g, 0.15, 1.1, 0.15, 0x6b5a48, 0.65, 1.0, 0.1); P(g, 0.4, 0.1, 0.1, 0xb8b8c0, 0.65, 1.6, 0.1);
    eyes(P, g, 1.72, 0.27, 0.13, 0.1, 0xe0701c);
    return 2.2;
  },
  funkenwerfer(g, t, P, S) { // Kleiner Feuerwicht mit Flammenhaar und Glutbeuteln
    P(g, 0.55, 0.6, 0.45, t.enemy2, 0, 0.6, 0);
    P(g, 0.7, 0.6, 0.6, S(t.enemy2, 1.1), 0, 1.2, 0);
    for (const [x, h] of [[-0.2, 0.5], [0, 0.7], [0.2, 0.45]]) P(g, 0.16, h, 0.16, 0xe0701c, x, 1.5 + h / 2, 0);
    P(g, 0.12, 0.3, 0.12, 0xf0b030, 0, 1.55 + 0.3, 0);
    P(g, 0.3, 0.3, 0.3, 0xb8501e, -0.5, 0.65, 0.1); P(g, 0.3, 0.3, 0.3, 0xb8501e, 0.5, 0.65, 0.1);
    P(g, 0.4, 0.15, 0.1, 0x2a1410, 0, 1.05, 0.32, false);
    eyes(P, g, 1.3, 0.32, 0.17, 0.14, 0xf0b030);
    return 2.1;
  },
  lavabulle(g, t, P, S) { // Steinbulle mit leuchtenden Lavarissen
    P(g, 1.1, 0.9, 1.5, t.enemy, 0, 0.8, 0);
    P(g, 0.8, 0.7, 0.7, S(t.enemy, 1.1), 0, 1.0, 0.95);
    for (const [x, z, w, d] of [[0, 0.3, 0.1, 0.8], [0.35, -0.2, 0.5, 0.1], [-0.4, 0.1, 0.1, 0.5]]) P(g, w, 0.06, d, 0xe0701c, x, 1.26, z, false);
    P(g, 0.15, 0.15, 0.5, 0xe0701c, 0, 0.7, 1.35, false);
    P(g, 0.2, 0.55, 0.2, 0xd8d0c0, -0.5, 1.45, 1.0); P(g, 0.2, 0.55, 0.2, 0xd8d0c0, 0.5, 1.45, 1.0);
    P(g, 0.55, 0.15, 0.15, 0xd8d0c0, -0.4, 1.15, 1.05); P(g, 0.55, 0.15, 0.15, 0xd8d0c0, 0.4, 1.15, 1.05);
    for (const [x, z] of [[-0.4, -0.55], [0.4, -0.55], [-0.4, 0.55], [0.4, 0.55]]) P(g, 0.3, 0.5, 0.3, S(t.enemy, 0.6), x, 0.25, z);
    eyes(P, g, 1.1, 1.3, 0.25, 0.14, 0xe0701c);
    return 1.8;
  },
  // ---------- Vergessener Tempel ----------
  sandgeist(g, t, P, S) { // Schwebendes Tuchwesen, nach unten verjüngt, mit Goldreifen
    P(g, 0.9, 0.5, 0.7, t.enemy, 0, 1.2, 0);
    P(g, 0.65, 0.5, 0.5, S(t.enemy, 0.92), 0, 0.75, 0);
    P(g, 0.4, 0.45, 0.3, S(t.enemy, 0.84), 0, 0.3, 0);
    P(g, 0.95, 0.1, 0.75, 0xd8b040, 0, 1.0, 0);
    P(g, 0.55, 0.5, 0.5, S(t.enemy, 1.1), 0, 1.7, 0);
    P(g, 0.65, 0.12, 0.6, 0xd8b040, 0, 1.98, 0);
    P(g, 0.3, 0.12, 0.4, S(t.enemy, 0.9), -0.65, 1.25, 0.15); P(g, 0.3, 0.12, 0.4, S(t.enemy, 0.9), 0.65, 1.25, 0.15);
    P(g, 0.15, 0.2, 0.1, 0x2a2010, -0.12, 1.72, 0.27, false); P(g, 0.15, 0.2, 0.1, 0x2a2010, 0.12, 1.72, 0.27, false);
    return 2.2;
  },
  runenkultist(g, t, P, S) { // Kapuzenträger mit schwebenden Runensteinen
    P(g, 0.7, 1.0, 0.55, S(t.enemy2, 0.8), 0, 0.5, 0);
    P(g, 0.55, 0.55, 0.55, S(t.enemy2, 0.7), 0, 1.35, 0);
    P(g, 0.35, 0.3, 0.1, 0x14100a, 0, 1.35, 0.28, false);
    P(g, 0.1, 0.1, 0.1, 0xd8b040, -0.08, 1.38, 0.3, false); P(g, 0.1, 0.1, 0.1, 0xd8b040, 0.08, 1.38, 0.3, false);
    P(g, 0.75, 0.1, 0.6, 0xd8b040, 0, 0.9, 0);
    for (const [x, y, z] of [[-0.7, 1.4, 0.2], [0.7, 1.7, -0.1], [0, 2.0, 0.3]]) { P(g, 0.22, 0.28, 0.12, 0x5a5a50, x, y, z); P(g, 0.1, 0.14, 0.14, 0x58c08a, x, y, z + 0.02, false); }
    return 2.2;
  },
  steinskarabaeus(g, t, P, S) { // Skarabäus aus Sandstein mit goldenem Kopf und Edelstein
    P(g, 1.1, 0.6, 1.3, t.enemy, 0, 0.6, 0);
    P(g, 0.05, 0.62, 1.2, S(t.enemy, 0.7), 0, 0.62, 0, false);
    P(g, 0.7, 0.4, 0.5, 0xd8b040, 0, 0.55, 0.85);
    P(g, 0.15, 0.3, 0.15, 0xd8b040, -0.25, 0.85, 1.0); P(g, 0.15, 0.3, 0.15, 0xd8b040, 0.25, 0.85, 1.0);
    P(g, 0.3, 0.3, 0.1, 0x58c08a, 0, 1.0, -0.2, false);
    for (const z of [-0.45, 0, 0.45]) { P(g, 0.4, 0.12, 0.12, S(t.enemy, 0.6), -0.7, 0.25, z); P(g, 0.4, 0.12, 0.12, S(t.enemy, 0.6), 0.7, 0.25, z); }
    eyes(P, g, 0.65, 1.12, 0.2, 0.1, 0x2a2010);
    return 1.3;
  },
  // ---------- Schattenreich ----------
  schattenlaeufer(g, t, P, S) { // Hageres Schattenwesen mit überlangen Armen
    P(g, 0.4, 0.8, 0.3, t.enemy, 0, 0.95, 0);
    P(g, 0.45, 0.45, 0.4, S(t.enemy, 1.2), 0, 1.6, 0.05);
    P(g, 0.12, 1.0, 0.12, S(t.enemy, 0.8), -0.4, 0.9, 0.1); P(g, 0.12, 1.0, 0.12, S(t.enemy, 0.8), 0.4, 0.9, 0.1);
    P(g, 0.25, 0.1, 0.1, S(t.enemy, 0.6), -0.4, 0.35, 0.18); P(g, 0.25, 0.1, 0.1, S(t.enemy, 0.6), 0.4, 0.35, 0.18);
    P(g, 0.14, 0.55, 0.14, S(t.enemy, 0.7), -0.12, 0.28, 0); P(g, 0.14, 0.55, 0.14, S(t.enemy, 0.7), 0.12, 0.28, 0);
    for (const x of [-0.15, 0, 0.15]) P(g, 0.06, 0.3, 0.06, t.leaf, x, 1.98, 0);
    P(g, 0.28, 0.07, 0.1, 0xe8e0f4, 0, 1.62, 0.27, false); P(g, 0.07, 0.07, 0.1, 0xe8e0f4, -0.1, 1.7, 0.27, false);
    return 2.1;
  },
  seelenfluesterer(g, t, P, S) { // Schwebende Kapuze mit Seelenlaterne und Fetzenumhang
    P(g, 0.6, 0.9, 0.5, S(t.enemy, 0.8), 0, 0.9, 0);
    for (const x of [-0.25, 0, 0.25]) P(g, 0.18, 0.35 + Math.abs(x), 0.3, S(t.enemy, 0.65), x, 0.25, 0);
    P(g, 0.55, 0.55, 0.55, t.enemy, 0, 1.55, 0);
    P(g, 0.35, 0.3, 0.1, 0x0a0810, 0, 1.55, 0.28, false);
    P(g, 0.09, 0.09, 0.1, 0xc8b8f0, -0.08, 1.57, 0.3, false); P(g, 0.09, 0.09, 0.1, 0xc8b8f0, 0.08, 1.57, 0.3, false);
    P(g, 0.05, 0.9, 0.05, 0x5a4a6a, 0.55, 1.2, 0.2); P(g, 0.22, 0.28, 0.22, 0xc8b8f0, 0.55, 1.75, 0.2, false);
    for (const [x, y] of [[-0.6, 1.3], [-0.5, 1.9]]) P(g, 0.14, 0.14, 0.14, 0xb8a0e8, x, y, 0.1, false);
    return 2.1;
  },
  schattenhetzer(g, t, P, S) { // Schattenhund: tief, lang, mit Stachelmähne und Reißzähnen
    P(g, 0.6, 0.6, 1.4, t.enemy, 0, 0.7, 0);
    P(g, 0.55, 0.5, 0.6, S(t.enemy, 1.15), 0, 0.85, 0.85);
    P(g, 0.35, 0.2, 0.4, S(t.enemy, 0.8), 0, 0.7, 1.3);
    P(g, 0.06, 0.12, 0.06, 0xf0ece0, -0.1, 0.55, 1.45); P(g, 0.06, 0.12, 0.06, 0xf0ece0, 0.1, 0.55, 1.45);
    for (let i = 0; i < 5; i++) P(g, 0.14, 0.3, 0.14, t.leaf, 0, 1.15 + (i % 2) * 0.05, -0.5 + i * 0.28);
    P(g, 0.12, 0.12, 0.6, S(t.enemy, 0.7), 0, 0.85, -0.95);
    for (const [x, z] of [[-0.25, -0.5], [0.25, -0.5], [-0.25, 0.5], [0.25, 0.5]]) P(g, 0.16, 0.5, 0.16, S(t.enemy, 0.65), x, 0.25, z);
    P(g, 0.16, 0.16, 0.12, 0x2a2010, 0, 0, 0, false);
    eyes(P, g, 0.95, 1.14, 0.17, 0.1, 0xe8e0f4);
    return 1.5;
  },
};
export const hasModel = (kind) => !!M[kind];
export function buildEnemyModel(kind, theme, P, S, g) { return M[kind] ? M[kind](g, theme, P, S) : null; }
