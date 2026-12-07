# MUCORIA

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

### Phase 2 – Charakterentwicklung (Mucoria)
Neu:
- **Name**: das Spiel heißt jetzt Mucoria. **Fix**: Der Schleim wird beim schnellen Laufen nicht mehr verzerrt (kein Nachziehen der oberen Hälfte).
- **Satte Farben** in Welt, UI und Schleim (kräftig, kein Neon).
- **Level 1–50** mit Erfahrung, 3 Attributpunkten pro Stufe (Stärke, Vitalität, Gewandtheit, Magie), Heilung beim Aufstieg.
- **Wachstum**: der Schleim wächst stetig von 0,65× auf 2,4× Größe, die Hitbox bleibt gleich; große Schleime sind etwas langsamer.
- **Waffen** (Schwert, Großschwert, Dolch, Stab, Bogen, Hammer) mit eigener Reichweite/Tempo; Ausrüstung in 7 Plätzen, 5 Seltenheiten, Affixe, Stufe des Gegenstands, 6 Legendäre mit eigenen Effekten.
- **Fähigkeiten**: bis zu 3 ausrüstbare (Q/R/F) + Ultimative (C) + Trank (H); Feuerball (Brand), Flammenexplosion, Feuerspur, Inferno, Schleimwurf, Stampfer, Heilgel. Gegnerstatus Brand, Schaden-Zahlen, Krit, Lebensraub.
- **Charaktermenü** (I / Tab / Button „Held“): Ausrüstung, Inventar (30 Plätze), Attribute, Fähigkeiten. Verkaufen im Dorf.
- **Speichern**: `localStorage` (alle 10 s und beim Ortswechsel) und – wenn angemeldet – Firestore `players/{uid}` (alle 45 s). Geladene Daten werden bereinigt (`sanitize`).
Getestet: `npm test` (24 Tests, u. a. XP/Level, Wachstum, Items, Bereinigung manipulierter Daten, Waffen, Brand/Spur/Heilung, Drops, Legendäre), Build, Headless-Screenshot von Dungeon und Menü.
Bekannt / ehrlich:
- **Firestore-Regeln sind eine Zwischenlösung** (Spark-Plan, keine Cloud Functions): der Client darf nur sein eigenes Dokument schreiben, mit Grenzen für Level (+2 je Schreibvorgang), Gold (+3000) und Größe. Das ist **kein echter Cheat-Schutz**; dafür braucht es Cloud Functions (Blaze-Plan). Die neuen Regeln in `firestore.rules` müssen von Hand in der Firebase-Konsole eingefügt werden.
- Der Cloud-Speicher wurde **nicht live getestet** (Sandbox erreicht Firebase nicht). Lokales Speichern läuft.
- Wände können den Schleim teilweise verdecken. Nur Feuerschleim und 3 neutrale Fähigkeiten bis Phase 6. Fähigkeits-Ränge (Aufwerten) folgen mit dem Magierturm in Phase 4.

### Phase 3 – Dungeon-Inhalt (Wurzelwald und alle Gebiete)
Neu:
- **Truhen** (normal, verschlossen, geheim, Mini-Boss, Boss) mit Gegenständen, Gold und manchmal Tränken; öffnen mit E.
- **Rätselraum**: drei Feuerschalen müssen innerhalb von 22 s entzündet werden (sonst erlöschen sie), das entsperrt eine bessere Truhe.
- **Stachelfallen** (Warnung, dann Schaden; Rolle macht unverwundbar).
- **Geheimraum** hinter einer rissigen Wand: ein Aufschlag, die Flammenexplosion oder ein Feuerball in der Nähe sprengt sie auf; dahinter wartet eine bessere Truhe.
- **Mini-Boss (Wurzelwächter)** und **Endboss (Der Alte Wurzelkönig)** mit Telegraph-Angriffen (Kreis, Linie, Dornenring), drei Phasen, Verstärkung ab Phase 2 und **freigelegtem Schwachpunkt** (doppelter Schaden) nach jedem großen Aufschlag. Der Dungeon gilt erst nach dem Endboss als gesäubert; der Boss lässt eine Schatztruhe mit mindestens seltener Beute (40 % Chance auf Legendäres) zurück. Boss-Leiste oben.
Getestet: `npm test` (32 Tests, u. a. 40 zufällige Dungeons haben alle Inhalte, Geheimraum erst nach dem Aufbrechen erreichbar, Rätsel und Zeitlimit, Fallenphasen, Telegraph weicht aus/trifft, Schwachpunkt, Phasen, Boss-Tod und -Truhe), Build, Headless-Screenshots (Boss, Rätselraum, Fallen).
Bekannt: Bosse und Mini-Bosse sehen in allen Gebieten gleich aus und heißen Wurzelwächter/Wurzelkönig; gebietsspezifische Bosse folgen in Phase 6. Der Schleim kann hinter hohen Wänden verdeckt sein. Kein Sound.

### Phase 4 – Dorf mit Funktion
Neu (alle Dorf-NPCs öffnen mit E ein Menü, das Portal öffnet die Gebietswahl):
- **Händler**: Heiltränke, stündlich wechselndes Sortiment (pro Stunde stabil, jeder Artikel nur einmal kaufbar), Verkaufen, Kosmetik.
- **Schmiede**: Gegenstände verbessern (+8 % Werte je Stufe, Maximum wächst mit der Dorfstufe).
- **Magierturm**: Fähigkeiten auf Rang 1–5 verbessern (+25 % Schaden/Heilung je Rang).
- **Abenteurergilde**: 3 Tagesaufträge (Gegner, Truhen, Dungeon säubern, Endboss), Belohnungen abholen; **Dorfentwicklung** durch Gold-Spenden (5 Stufen: größeres Sortiment, mehr Schmiede-Stufen, günstigere Tränke).
- **Taverne**: Mahlzeit (+15 % Erfahrung/Gold im nächsten Dungeon), Statistik.
- **Portalplatz**: Gebietsauswahl nach Spielerstufe (Wald 1, Kristall 5, Glut 10, Tempel 15, Schatten 20); das Stundengebiet gibt +25 %.
- **Kosmetik**: Formen (Kristall, Pyramide) und Hüte (Krone, Zylinder, Eisenhelm); Hitbox bleibt gleich.
Getestet: `npm test` (39 Tests, u. a. Kauf-/Verkaufslogik, Sortiment, Schmiede-Grenzen, Ränge, Auftragsfortschritt/Auszahlung nur einmal, Spenden, Mahlzeit, Kosmetik-Besitz, Bereinigung, Gebietswahl), Build, Headless-Screenshots von Händler, Gilde und Hut/Form.
Bekannt / ehrlich:
- **Dorfentwicklung und Aufträge sind pro Spielstand**, noch nicht gemeinsam für alle Spieler. Eine gemeinsame Dorfkasse braucht den Server-Teil (Phase 5/Cloud Functions).
- Tagesaufträge richten sich nach dem Gerätedatum; ohne Server lässt sich das nicht fälschungssicher machen.
- Kosmetik und Schmiede-Werte sind clientseitig und damit manipulierbar, solange es keine serverseitige Prüfung gibt.
- Die Wache Gorm hat weiterhin nur Sprüche. Die Firestore-Regeln begrenzen nur Level und Gold, nicht die neuen Felder.
