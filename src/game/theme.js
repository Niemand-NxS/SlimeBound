// Das Dungeon verwandelt sich jede volle Stunde. Gedeckte, erdige Farben.
export const HOUR_MS = 3600000;

export const THEMES = [
  { id: 'moos', name: 'Moosgrotte', ground: 0x4b5a3a, wall: 0x3a3f33, rock: 0x6e6a5c, fog: 0x1f2a1e, light: 0xfff2d0, enemy: 0x7a3b2e },
  { id: 'glut', name: 'Glutkeller', ground: 0x4a3a33, wall: 0x2e2522, rock: 0x6b4a3a, fog: 0x2a1a14, light: 0xffc890, enemy: 0x8a8f99 },
  { id: 'eis', name: 'Eishöhle', ground: 0x8fa3ad, wall: 0x62737c, rock: 0xb9c8cf, fog: 0x2c3a42, light: 0xe6f1f7, enemy: 0x5a4a6b },
  { id: 'pilz', name: 'Pilzhain', ground: 0x5a4a45, wall: 0x3c302d, rock: 0x8a6a5a, fog: 0x241c24, light: 0xf3dcc8, enemy: 0x4f6b3a },
  { id: 'kristall', name: 'Kristallmine', ground: 0x4a5560, wall: 0x2f3841, rock: 0x6f8590, fog: 0x1a2229, light: 0xdbe7ee, enemy: 0x9a5a2e },
  { id: 'sumpf', name: 'Sumpf', ground: 0x555a33, wall: 0x3a3d26, rock: 0x6a6b4a, fog: 0x22251a, light: 0xeee6b8, enemy: 0x6b3550 },
];

export function themeForHour(hour) {
  const n = THEMES.length;
  return THEMES[((hour % n) + n) % n];
}
