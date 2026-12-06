import { ensureSignedIn } from './firebase/index.js';

const statusEl = document.getElementById('status');

async function start() {
  try {
    const user = await ensureSignedIn();
    statusEl.textContent = user
      ? `Online – Spieler ${user.uid.slice(0, 6)}`
      : 'Solo-Modus (Firebase nicht konfiguriert)';
  } catch (e) {
    console.warn('Firebase-Login fehlgeschlagen, Solo-Modus aktiv:', e);
    statusEl.textContent = 'Solo-Modus (Offline)';
  }
}

start();
