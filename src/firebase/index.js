// Einziger Einstiegspunkt zu Firebase. Spiellogik importiert nur von hier (bzw. aus src/net),
// nie direkt aus dem SDK -> Datenbankzugriffe bleiben getrennt von der Spiellogik.
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getDatabase, connectDatabaseEmulator } from 'firebase/database';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { firebaseConfig, useEmulators, isFirebaseConfigured } from './config.js';

let services = null;

export function initFirebase() {
  if (services) return services;
  if (!isFirebaseConfigured()) return null; // Solo-Modus ohne Backend bleibt möglich

  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const firestore = getFirestore(app);
  const rtdb = getDatabase(app);
  const functions = getFunctions(app);

  if (useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  }

  services = { app, auth, firestore, rtdb, functions };
  return services;
}

// Dauerhafte Spieleridentität: anonymer Login als Start, später mit E-Mail/Provider verknüpfbar.
export function ensureSignedIn() {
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
