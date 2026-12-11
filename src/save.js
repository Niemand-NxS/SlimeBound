// Persistenz: localStorage (immer) + Firestore players/{uid} (wenn angemeldet). Fehler brechen das Spiel nie ab.
import { sanitize, newChar, bestLevel } from './game/char.js';
import { initFirebase } from './firebase/index.js';
import './nxl.js';

const KEY = 'mucoria.char.v1';

export function loadLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? sanitize(JSON.parse(raw)) : newChar();
  } catch { return newChar(); }
}

export function saveLocal(c) {
  try { c.updated = Date.now(); localStorage.setItem(KEY, JSON.stringify(c)); } catch { return false; }
  hubSync(c);
  return true;
}

// Fortschritt ans NxS-HUB-Konto melden (nur wenn ein HUB-Konto vorhanden ist oder das Spiel über den HUB geöffnet wurde)
function hubSync(c) {
  if (!c.created || !globalThis.NXL) return;
  globalThis.NXL.syncSoon('mucoria', () => ({ name: c.name, level: c.level, gold: c.gold, slime: c.slime, stats: c.stats }));
}

// Zwischenlösung: validierte Client-Schreibzugriffe (siehe firestore.rules). Endgültig gehört das in Cloud Functions.
export async function saveRemote(user, c) {
  const s = initFirebase();
  if (!s || !user) return false;
  try {
    const { doc, setDoc } = await import('firebase/firestore');
    await setDoc(doc(s.firestore, 'players', user.uid), { v: 1, level: bestLevel(c), gold: c.gold, updated: Date.now(), data: JSON.stringify(c) });
    return true;
  } catch { return false; }
}

export async function loadRemote(user) {
  const s = initFirebase();
  if (!s || !user) return null;
  try {
    const { doc, getDoc } = await import('firebase/firestore');
    const snap = await getDoc(doc(s.firestore, 'players', user.uid));
    return snap.exists() ? sanitize(JSON.parse(snap.data().data)) : null;
  } catch { return null; }
}
