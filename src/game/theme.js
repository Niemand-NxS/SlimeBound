// Gebiete. Das Dorf ist fest, die Dungeon-Gebiete wechseln stündlich. Gedeckte Farben, bewusst kein Neon.
export const HOUR_MS = 3600000;

export const VILLAGE = {
  id: 'dorf', name: 'Dorf auf der Himmelsinsel',
  ground: 0x6d8f48, wall: 0x6a6a60, rock: 0x8a8a80, trunk: 0x6a4a30, leaf: 0x4a7a38, island: 0x7a5a3c,
  sky: 0x8fb5cf, light: 0xfff3d8, enemy: 0x6b4a2e, enemy2: 0x7a3b3b,
};

export const THEMES = [
  { id: 'wald', name: 'Wurzelwald', ground: 0x56703f, wall: 0x4a4636, rock: 0x7a7766, trunk: 0x5e4630, leaf: 0x3f6b35, island: 0x6a5238, sky: 0x1d2a22, light: 0xfff0cc, enemy: 0x6b4a2e, enemy2: 0x7a3b3b },
  { id: 'kristall', name: 'Kristallhöhlen', ground: 0x4c5662, wall: 0x2f3841, rock: 0x6f8590, trunk: 0x5a6b78, leaf: 0x7fa6b8, island: 0x3b434b, sky: 0x151c22, light: 0xdbe7ee, enemy: 0x6e7f8c, enemy2: 0x9a6a3a },
  { id: 'glut', name: 'Glutkluft', ground: 0x5a4036, wall: 0x2e2522, rock: 0x6b4a3a, trunk: 0x3b2a24, leaf: 0xb4502e, island: 0x3a2a24, sky: 0x241410, light: 0xffc890, enemy: 0x5d6068, enemy2: 0x8a7a4a },
  { id: 'tempel', name: 'Vergessener Tempel', ground: 0x8a7e63, wall: 0x6a6048, rock: 0xa89c80, trunk: 0x7a6e56, leaf: 0x6a8a5a, island: 0x6a5e46, sky: 0x2b2820, light: 0xfff2d6, enemy: 0x8f8470, enemy2: 0x58704a },
  { id: 'schatten', name: 'Schattenreich', ground: 0x3b3646, wall: 0x241f2d, rock: 0x4d4660, trunk: 0x2f2a3a, leaf: 0x6a5a8a, island: 0x2a2634, sky: 0x100e15, light: 0xc9c0e0, enemy: 0x4a3f5c, enemy2: 0x7a4a5a },
];

export function themeForHour(hour) {
  const n = THEMES.length;
  return THEMES[((hour % n) + n) % n];
}
