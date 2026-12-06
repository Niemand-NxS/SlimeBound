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

### Phase 1 – Spielbarer Kern (lokal)
Neu: 3D-Slime (Three.js), Steuerung per Tastatur/Maus, Touch (Joystick + 2 Buttons) und Gamepad, zwei Fähigkeiten (Schleimschuss, Schleimschlag), Gegnerwellen, Loot, Tod/Neustart. Das Dungeon verwandelt sich jede volle Stunde (6 Themes, aus der Uhrzeit berechnet, daher für alle Spieler gleich). `?h=N` erzwingt ein Theme zum Testen.
Architektur: `src/game/sim.js` (reine Simulation, deterministisch, ohne Rendering), `render.js`, `input.js`.
Getestet: `npm test` (6 Simulationstests inkl. 3-Minuten-Bot), `npm run build`. Rendering und Eingabe wurden noch nicht im Browser gespielt.
Bekannt: noch kein Multiplayer-Sync, keine Speicherung des Spielstands, kein Sound; Fähigkeitsnamen und Werte sind Platzhalter.

### Phase 1 (überarbeitet nach Master-Prompt)
Neu: isometrische Voxel-Welt (schwebende Insel, 5 Gebiete aus dem Konzept, wechseln stündlich), würfelig-glibbriger Feuerschleim mit Feder-Verformung und Hüpfen, Hieb, Aufschlag, Ausweichrolle, Feuerball, zwei Gegnertypen (Wurzling, Spuck-Pflanze), Loot, Partikel. Plan: `docs/PLAN.md`.
Steuerung: WASD, J/Linksklick Hieb, K/Rechtsklick Aufschlag, Leertaste Rolle, Q Feuerball; Touch und Gamepad ebenfalls.
Getestet: `npm test` (8 Tests), Build, Headless-Render ohne Konsolenfehler (Screenshots geprüft). Nicht getestet: Touch und Gamepad auf echten Geräten.
Bekannt: Schleim kann hinter hohen Objekten verdeckt sein; nur Feuerschleim; kein Multiplayer-Sync, kein Speicherstand, kein Sound.
