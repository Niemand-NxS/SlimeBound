// Einziger Einstiegspunkt zu Firebase. Spiellogik importiert nur von hier (bzw. aus src/net),
// nie direkt aus dem SDK -> Datenbankzugriffe bleiben getrennt von der Spiellogik.
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getDatabase, connectDatabaseEmulator, goOffline } from 'firebase/database';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { firebaseConfig, useEmulators, isFirebaseConfigured } from './config.js';

let services = null;
let gen = 0; // jede Verbindung bekommt einen eigenen App-Namen (Wechsel Relay <-> direkt)
let viaRelay = null; // null = noch nicht gewählt, true = Cloudflare-Relay, false = direkt (nxs-net.js: erst Relay, direkte Verbindung wird nebenbei getestet)
const net = () => (typeof window !== 'undefined' ? window.NXS_NET : null);

export function initFirebase() {
  if (services) return services;
  if (!isFirebaseConfigured()) return null; // Solo-Modus ohne Backend bleibt möglich

  const N = net();
  if (viaRelay === null) viaRelay = !!(N && N.cf && N.useCf('fb'));
  const relay = viaRelay && !!(N && N.cf);
  // Über den Relay: Realtime Database mit Namensraum, Anmeldung im Emulator-Stil (Pfade /identitytoolkit.googleapis.com/...)
  const app = relay
    ? initializeApp({ ...firebaseConfig, databaseURL: N.cf + '?ns=hub-infos-default-rtdb' }, 'nxs' + gen++)
    : initializeApp(firebaseConfig, 'nxs' + gen++);
  const auth = getAuth(app);
  const firestore = getFirestore(app);
  const rtdb = getDatabase(app);
  const functions = getFunctions(app);

  if (relay) connectAuthEmulator(auth, N.cf, { disableWarnings: true });
  if (useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }

  services = { app, auth, firestore, rtdb, functions, rtdbRelay: relay };
  return services;
}

// Dauerhafte Spieleridentität: anonymer Login als Start, später mit E-Mail/Provider verknüpfbar.
function signIn() {
  const s = initFirebase();
  if (!s) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const off = onAuthStateChanged(s.auth, async (user) => {
      off();
      try {
        resolve(user ?? (await signInAnonymously(s.auth)).user);
      } catch (e) {
        reject(e);
      }
    });
  });
}

// Erst der gewählte Weg (Relay oder direkt); schlägt die Anmeldung fehl, wird der andere versucht.
export async function ensureSignedIn() {
  try {
    const u = await signIn();
    if (viaRelay === false && net()) net().set('fb', true);
    return u;
  } catch (e) {
    const N = net();
    if (!N || !N.cf || /operation-not-allowed|admin-restricted/.test(String(e && e.code))) throw e;
    if (viaRelay === false) N.set('fb', false);
    viaRelay = !viaRelay;
    if (services) { try { deleteApp(services.app); } catch { /* egal */ } }
    services = null;
    const u = await signIn();
    if (viaRelay === false) N.set('fb', true);
    return u;
  }
}

// Datenbank-Weg wechseln (Relay <-> direkt), falls die Realtime Database über den gewählten Weg nicht verbindet.
// Die Anmeldung bleibt dieselbe, nur die Adresse der Datenbank ändert sich.
export function swapRtdb() {
  const s = services, N = net();
  if (!s || !N || !N.cf) return null;
  const toRelay = !s.rtdbRelay;
  try { goOffline(s.rtdb); } catch { /* egal */ }
  s.rtdb = getDatabase(s.app, toRelay ? N.cf + '?ns=hub-infos-default-rtdb' : firebaseConfig.databaseURL);
  s.rtdbRelay = toRelay;
  return s.rtdb;
}
