# SLIMEBOUND

Multiplayer-Dungeon-Spiel (1–4 Spieler) mit Firebase-Backend.

## Setup
1. `npm install`
2. `.env.example` nach `.env.local` kopieren und mit den Werten aus der Firebase-Konsole füllen (wird nicht committet).
3. `npm run dev` bzw. `npm run build`
4. Lokale Backend-Tests: `npm run emulators`, dazu `VITE_USE_EMULATORS=true` setzen.

## Architektur (Zielbild)
- `src/firebase/` – zentrale Konfiguration und Service-Zugriff
- geplant: `src/game/` (lokale Simulation), `src/net/` (Sync, Interpolation, Prediction), `functions/` (autoritative Validierung)
- Solo-Spiel funktioniert ohne Backend.

## Phasen
### Phase 0 – Fundament
Neu: Vite-Projekt, zentrale Firebase-Anbindung (Auth anonym, Firestore, RTDB, Functions), Rules (Client darf keine Spielstände schreiben), Emulator-Konfiguration.
Getestet: siehe Commit/Push-Notiz.
Bekannt: App Check, Cloud Functions und Netzwerk-Sync noch nicht umgesetzt; Game-Inhalte folgen in Phase 1.
