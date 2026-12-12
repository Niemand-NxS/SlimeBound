// Zentrale Firebase-Konfiguration. Werte kommen aus Umgebungsvariablen (.env.local / CI-Secrets),
// nie hartkodiert. Hinweis: Web-Config ist per Design im Client sichtbar; geschützt wird über
// Security Rules und App Check, nicht über Geheimhaltung.
const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  // Realtime Database: Adresse steht in der Konsole über den Daten (bei Region Europa: ...europe-west1.firebasedatabase.app)
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || "https://hub-infos-default-rtdb.europe-west1.firebasedatabase.app",
};

export const useEmulators = env.VITE_USE_EMULATORS === 'true';

export function isFirebaseConfigured() {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
}
