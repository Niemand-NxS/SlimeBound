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

### Phase 1 (überarbeitet nach Feedback)
Neu:
- **Start im Dorf** auf der schwebenden Himmelsinsel: keine Gegner, sechs NPCs mit Namen (Schmiedin, Händler, Magierin, Gildenmeister, Wirtin, Portalwächter), Gebäude, Brunnen, Bäume. NPCs sprechen mit E; Funktionen wie Handel und Schmieden folgen in Phase 2 und 4.
- **Dungeon aus Räumen und Gängen** (zufällig, pro Durchlauf und Stunde anderes Layout, Gebiet wechselt stündlich): schlafende Gegnergruppen, Wegfindung durch die Gänge, Säulen, Rückportal ins Dorf. Wer fällt, erwacht im Dorf.
- **Würfel-Schleim**: durchsichtiger, wabbelnder, aber kantiger Gel-Würfel mit einem kleinen, harten, kantigen Kern-Würfel in der Mitte; dazu Feder-Verformung, Hüpfen und Rolle.
- **UI**: eckiges Blockdesign mit dicken Rändern und harten Schatten (Herzen als Blöcke).
- **Fix**: Portal wirft einen nicht mehr sofort zurück (E zählt nur als einzelner Tastendruck, Dungeon-Start liegt weit vom Rückportal).
- Kampf: Hieb, Aufschlag, Rolle, Feuerball; Wurzlinge und Spuck-Pflanzen.
Plan: `docs/PLAN.md`. Steuerung: WASD, J/Linksklick, K/Rechtsklick, Leertaste, Q, E; Touch und Gamepad ebenfalls.
Test-URLs: `?start=dungeon` startet im Dungeon, `?h=N` erzwingt ein Gebiet.
Getestet: `npm test` (13 Tests: Karten-Erreichbarkeit, Wandkollision, Wegfindung, Kampf, Portale/NPCs, 3-Minuten-Bot), Build, Headless-Render von Dorf und Dungeon ohne Konsolenfehler. Nicht getestet: Touch/Gamepad auf echten Geräten.
Bekannt: **andere Spieler im Dorf fehlen noch** (kommt mit dem Multiplayer, Phase 5); Wände können Sicht teilweise verdecken; nur Feuerschleim; kein Speicherstand, kein Sound.
