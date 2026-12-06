# SLIMEBOUND – Technische Entwicklungsplanung

## Technologie
- **Rendering:** Three.js (WebGL) mit orthografischer, isometrisch gedrehter Kamera. Voxel-Welt über `InstancedMesh` (ein Draw-Call für tausende Blöcke), weiche Schatten, Partikel als Instanzen.
- **Build/Hosting:** Vite, Auslieferung über GitHub Pages (Actions). Reines JavaScript in ES-Modulen, keine schwere Engine nötig.
- **Backend:** Firebase – Authentication (Identität), Firestore (Charakter, Inventar, Dorf), Realtime Database (Präsenz, Positionen), Cloud Functions (Validierung, Loot, Fortschritt), App Check.
- **Autorität:** Für Dungeon-Instanzen später ein kleiner autoritativer Server (Cloud Run), der Firebase-Tokens prüft. Bei 1–4 Spielern bewusst schlank.

## Architektur (Module)
| Ordner | Aufgabe |
|---|---|
| `src/game/sim.js` | Reine, deterministische Simulation (Bewegung, Kampf, Gegner, Loot). Kein Rendering, kein Netzwerk. |
| `src/game/render.js` | Szene, Voxel-Welt, Schleim-Animation, Partikel, Kamera |
| `src/game/input.js` | Tastatur, Maus, Touch, Gamepad -> einheitliches Input-Objekt |
| `src/firebase/` | Zentrale Konfiguration und Service-Zugriff, getrennt von der Spiellogik |
| geplant `src/net/` | Sync, Interpolation, Client Prediction, Reconciliation |
| geplant `src/game/{abilities,items,inventory,levels,dungeon,ai}` | Fähigkeiten, Items, Inventar, Level/Wachstum, Dungeon-Generierung, Gegner-KI |
| geplant `functions/` | Cloud Functions: serverseitige Validierung von Kämpfen und Loot |

Grundprinzip: `step(state, input, dt)` ist die einzige Stelle der Spiellogik. Dieselbe Funktion läuft später im Client (Prediction), im Server (Autorität) und in den Tests.

## Netzwerkplan
- Positionen mit Zeitstempel und Sequenznummer, ca. 15–20 Hz über Realtime Database.
- Entfernte Spieler: Interpolationspuffer (~100 ms), lineare Interpolation für Position, Slerp für Rotation, begrenzte Extrapolation.
- Eigene Figur: Client Prediction, Abgleich mit bestätigtem Zustand weich per Reconciliation.
- Selten wechselnde Daten (Inventar, Ausrüstung) laufen über Firestore/Functions, nie über den Bewegungskanal.
- Hindernisse und Gebiet werden aus einem Seed berechnet (deterministisch), nicht übertragen.

## Balancing-Prinzip
Jede Schleimfarbe bekommt dasselbe Budget an Schaden, Kontrolle und Mobilität, nur anders verteilt. Hitboxen wachsen nicht mit der Körpergröße (`CFG.playerR` ist konstant).

## Phasen
1. **Spielbarer Grundprototyp** (aktuell): isometrische Voxel-Testwelt, wabbelnder Feuerschleim, Pflanzengegner, Hieb/Aufschlag/Rolle/Feuerball, Loot.
2. **Charakterentwicklung:** Level, kontinuierliches Wachstum, Attributpunkte, Fähigkeiten, Items, Inventar. Firestore-Speicherstand.
3. **Erster Dungeon (Wurzelwald):** Räume, Gegnergruppen, Truhen, Endboss, Loot-System.
4. **Dorf:** Schwebende Insel, Händler, Schmiede, Magierturm, Portalplatz.
5. **Multiplayer:** 1–4 Spieler, Sync, Instanzen, Server-Validierung.
6. **Erweiterung:** übrige Schleimfarben, Dungeons, Bosse, Ausrüstung, Runen, Ereignisse.

Firebase-Anbindung steht seit Phase 0; Netzwerk-Sync wird bereits ab Phase 2 mit zwei Clients getestet, nicht erst in Phase 5.
