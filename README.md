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

### Phase 5 – Mehrspieler
Neu:
- **Transportschicht** (`src/net/transport.js`): drei austauschbare Wege mit gleicher Schnittstelle: Firebase Realtime Database (Produktivweg), BroadcastChannel (mehrere Browser-Tabs, ohne Server) und ein In-Memory-Hub für Tests (mit Verzögerung und Paketverlust).
- **Sitzung** (`src/net/session.js`): Anwesenheit, Host-Wahl (kleinste Spieler-ID, wechselt automatisch, wenn der Host geht), Zustand 15 Hz, Gegner-Snapshots 10 Hz (vollständig alle 2 s), max. 4 Spieler je Raum.
- **Interpolation** (`interp.js`): Zeitstempel + Sequenznummern, Lerp/Winkel-Slerp, begrenzte Extrapolation (250 ms), alte/doppelte Pakete verworfen, Uhrenabgleich je Mitspieler.
- **Client Prediction + Reconciliation** (`reconcile.js`): der Client bewegt sich sofort; korrigiert der Host, werden unbestätigte Eingaben auf der Host-Position wiederholt (kleine Fehler weich, große hart).
- **Host-autoritative Gegner**: nur der Host simuliert Gegner, Bosse und Projektile; Clients melden Treffer, der Host prüft (Schadenslimit nach Stufe, Rate-Limit, Reichweite) und wendet sie an. Gegnerschaden an Mitspielern kommt vom Host. Belohnungen (Erfahrung, Gold, Beute) bekommt jeder Spieler.
- **Gruppengröße skaliert Gegner**: Schaden wird durch (1 + 0,5 × Mitspieler) geteilt.
- **Dorf**: gemeinsamer Raum, Spieler sehen sich mit Namen und Stufe. **Dungeon**: gemeinsam nur mit gleichem **Gruppencode** (Portalmenü) und gleichem Gebiet; ohne Code immer allein. Solo funktioniert unverändert und ohne Verbindung.
- Mobil: weniger Tasten (leere Fähigkeits-Plätze ausgeblendet, Schlag = Angriffstaste lange halten, Menü oben rechts).
- Neue Realtime-Database-Regeln in `database.rules.json` (Zwischenlösung, siehe unten).
Getestet:
- `npm test`: 39 Simulationstests + **12 Netzwerktests** (Interpolation, Host-Wahl, Snapshots, geprüfte Treffer inkl. Ablehnung übertriebener/zu häufiger Treffer, Belohnung für alle, Schaden an entfernten Spielern, Teleport-Korrektur, Prediction, Host-Wechsel, 80 ms Verzögerung + 20 % Verlust, 4-Spieler-Grenze).
- `node test/two-tabs.mjs` (zwei echte Browser-Tabs über BroadcastChannel, nach `npm run build` und `npx vite preview --port 4173`): beide sehen sich im Dorf, Bewegung wird übertragen, gemeinsamer Dungeon mit Host und Client, Treffer des Clients wirkt auf den Host-Gegner.
Nicht getestet / ehrlich:
- **Der Firebase-Weg (RTDB-Transport und Regeln) wurde nicht live getestet**: die Sandbox erreicht Firebase nicht. Die Logik ist über die anderen Transporte getestet, die RTDB-Anbindung selbst nicht. Die neuen Regeln müssen von Hand in der Firebase-Konsole eingefügt werden und wurden nicht im Emulator geprüft.
- Die Host-Prüfung ist eine **Zwischenlösung**: der Host ist ein Spieler und kann cheaten; die Regeln erlauben jedem angemeldeten Spieler, den Gegner-Snapshot zu schreiben. Ein echter autoritativer Server (Cloud Run bzw. Cloud Functions, Blaze-Plan) ist nicht umgesetzt.
- Gegner zielen bei fehlender Sichtlinie zum entfernten Spieler per Direktlauf; Truhen, Rätsel und Fallen sind pro Spieler. Stirbt der Host, frieren Gegner kurz ein, bis der nächste Spieler übernimmt. Die Gruppengrenze (4) wird nur clientseitig durchgesetzt. Kein App Check.
- Mobil nicht auf echten Geräten getestet (nur Emulation).

## Phase 6 – Inhalte (Schleimfarben, Gebiete, Modi)

**Neu**
- **6 Schleimfarben** (Rot, Blau, Grün, Lila, Gelb, Weiß), je 3 Fähigkeiten (Stufe 1/4/8) und 1 Ultimate (Stufe 15), insgesamt 24 Fähigkeiten. Wechsel im Magierturm (Fähigkeitsplätze werden neu belegt, Ränge bleiben). Neue Mechaniken: Verlangsamung (Frost), Blinkschritt, Sog (negativer Rückstoß), Tempo-Buff, Schild, Heilung durch Ultimates. Gift ist technisch ein Brand-Effekt in Grün.
- **5 Gebiete mit eigenen Gegnern**: je Nahkämpfer, Fernkämpfer, Mini-Boss und Endboss (Werte, Angriffsmuster und Kugelringe unterscheiden sich pro Boss).
- **Modi** im Portalplatz: Dungeon, **Boss-Jagd** (nur Mini-Boss + Endboss, +50 % EP/Gold), **Endlos** (Etage um Etage, +2 Gegnerstufen und +15 % Belohnung je Etage, bestes Ergebnis wird gespeichert). Stundengebiet (+25 %) gilt weiter.
- **Anomalien** (Blutmond, Eisenhaut, Hetzjagd, Glücksträhne) und **Weltereignisse** (Schleimflut, Elite-Jäger mit garantierter Beute) – pro Stunde/Gruppencode deterministisch, also für alle Mitspieler gleich.
- **Runen** (neuer Slot): Glut-, Beute-, Wächter-, Goldrune. Dazu Speer, Armbrust, 4 weitere Legendäre (Frostbiss, Giftzahn, Wurzelkrone, Lichtpanzer) und mehr Ausrüstungsnamen.
- Mitspieler werden in ihrer Schleimfarbe dargestellt.

**Tests**: `npm test` (jetzt 52 Sim-Tests + 12 Netz-Tests): Farben/Fähigkeiten, Farbwechsel, Gebietsgegner, Boss-Jagd/Endlos, Anomalien/Ereignisse, Verlangsamung, Blinkschritt, Schild/Heilung, Runen, neue Waffen.

**Bekannte Probleme / Grenzen**
- Verlangsamung wirkt nur, wenn der Host den Gegner simuliert; Treffer eines Clients auf Netz-Gegner verlangsamen nicht (nur Schaden/Brand werden gemeldet).
- Neue Spieler starten als Rotschleim; die Farbe wählt man im Magierturm (keine Auswahl bei Charaktererstellung). Farbwechsel ist kostenlos.
- Gebiets-Gegner teilen sich die Modelle (Farben folgen dem Gebiet); Bosse sind optisch ähnlich. Kein Sound.
- Balancing der neuen Fähigkeiten/Gebiete ist nur per Tests auf Funktion, nicht im Langzeitspiel geprüft. Firebase-Regeln/RTDB weiterhin unverändert und live ungetestet.

## UI-Update: Startbildschirm, Menü, Vignette
- **Startbildschirm** (Spielen / Einstellungen / Steuerung) und **Pause-Menü** (Esc oder Knopf „Menü“ oben rechts, pausiert das Spiel; „Zurück ins Dorf“ im Dungeon).
- **Einstellungen** (lokal gespeichert): Vignette (Aus/Leicht/Normal/Stark), Schatten, Auflösung, Schadenszahlen, Steuerungshinweis.
- **Vignette** nur in Dungeons (geschlossener Raum), im Dorf aus.
- HUD oben links nur noch Name/Stufe, Leben, Erfahrung. Gold, Besiegte, Gegner übrig, Gebiet und Verbindungsstatus stehen im Menü. Gold/Inventar weiterhin im Held-Menü (I).
- Hinweis: Im Mehrspielermodus pausiert das Menü nur lokal, die Welt läuft für Mitspieler weiter. `?menu=off` überspringt den Startbildschirm (für Tests).

## Menü, Portale, Hauptinsel (Update)
- Neues Hauptmenü mit freigestelltem Logo über der Spielwelt; HUD und Tasten sind im Menü ausgeblendet. Die Vignette liegt unter HUD und Tasten.
- **Portale** lösen beim Hineinlaufen sofort aus (E geht weiter). Nach dem Ankommen ist ein Portal gesperrt, bis man es verlassen hat.
- **Hauptinsel**: Das Dorf-Netzwerk nimmt bis zu 24 Spieler auf (Dungeons weiterhin 4). Bei vielen Spielern steigt der Datenverkehr im RTDB-Raum; nicht unter Last getestet.
- Screenshots: `docs/screenshots/`, Thumbnail: `docs/thumbnail.png` (auch als `og:image`).

## Charaktererstellung
Beim ersten Start (neuer Spielstand) wählt man nach „Spielen“ zuerst Schleimart und Name. Bestehende Spielstände überspringen die Auswahl; die Farbe lässt sich weiterhin im Magierturm wechseln.

## Lobby und gemeinsame Dungeons (Update)
- **Lobby** = Hauptinsel mit bis zu **5 Spielern**. Ist sie voll, wechselt man automatisch in Lobby 2, 3 … (Raum `village_N`). Die Spielerliste steht im Menü (Esc), die Anzeige „Lobby N · x/5“ ebenfalls.
- **Dungeons ohne Gruppencode** gehören zur Lobby: Wer dasselbe Gebiet und denselben Modus wählt, trifft sich im selben Dungeon (Karte und Gegner kommen vom Host). Startet ein Lobby-Mitglied, erscheint bei den anderen ein Hinweis und im Portal-Menü der Knopf „Gruppe beitreten“. Mit Gruppencode gilt weiter: gleicher Code + gleiches Gebiet. Dungeons fassen ebenfalls 5 Spieler.
- **Fehler behoben**: Solche Dungeons waren zuvor immer Solo, und solange das Start-/Pause-Menü offen war, wurde der Spieler nicht übertragen (unsichtbar für andere). Das Netzwerk läuft jetzt auch bei offenem Menü weiter (die Welt pausiert lokal; im Mehrspielermodus läuft sie für andere weiter).
- Die Dungeon-Karte ist je Lobby und Stunde identisch (kein Neuwürfeln pro Besuch); mit Gruppencode ebenso.
- Tests: `npm test` (14 Netzwerk-Tests inkl. Lobby voll → zweite Lobby, „Gruppe beitreten“-Nachricht), `node test/lobby-tabs.mjs` und `node test/two-tabs.mjs` (zwei echte Browser-Tabs). **Nicht getestet**: Lobby-Wechsel mit 6 echten Clients und der Firebase-RTDB-Pfad live (Sandbox erreicht Firebase nicht).

## Drei Gegnerarten pro Dungeon
- Jedes der 5 Gebiete hat jetzt **Läufer, Schütze und Brecher** mit eigener Voxel-Silhouette (`src/game/enemymodels.js`): z. B. Wurzelkrabbler / Blütenschütze / Borkeneber (Wald), Kristallkäfer / Splitterkern / Kristallrammer, Aschekrieger / Funkenwicht / Lavabulle, Sandgeist / Runenkultist / Steinskarabäus, Schattenläufer / Seelenflüsterer / Schattenhetzer.
- **Brecher** greifen mit Ansturm an: kurzes Aufbäumen (Staub und Funken als Warnung), dann Sturmlauf mit 1,5-fachem Schaden, danach kurz benommen.
- Verteilung beim Erzeugen: 30 % Schütze, 25 % Brecher, Rest Läufer. Bosse behalten ihr bisheriges Modell.
- Übersicht pro Gebiet: `docs/screenshots/gegner-*.png`. Grenze: Der Ansturm-Zustand wird nicht über das Netz gesendet; Mitspieler (Clients) sehen den Sturmlauf nur als schnelle Bewegung, die Aufbäum-Warnung als Staubeffekt.

## Klassenwechsel und höhere Stufen
- **Schleimarten sind Klassen**: Im Magierturm lässt sich die Art jederzeit wechseln. Der Fortschritt der bisherigen Art (Stufe, Erfahrung, Punkte, Attribute, Fähigkeiten und Ränge) wird gespeichert und beim Zurückwechseln wiederhergestellt. Neue Arten starten bei Stufe 1. Gemeinsam bleiben Gold, Beutel, Ausrüstung, Dorf, Aufträge und Kosmetik.
- **Zäheres Leveln**: Erfahrungskurve `50 · Stufe^1,7` (vorher `30 · Stufe^1,55`), also Stufe 10 ca. 2,4-mal und Stufe 50 ca. 3,3-mal so aufwendig.
- **Höchststufe 100**; der Schleim **wächst nur bis Stufe 50** (Größe bleibt danach gleich), Leben/Schaden und Punkte steigen weiter.
- Cloud-Speicherstand meldet die höchste Stufe über alle Arten, damit die Firestore-Regel „Stufe nie kleiner“ beim Wechsel nicht greift.
- **Wichtig**: `firestore.rules` wurde auf Stufe ≤ 100 geändert; die Regeln müssen wie bisher manuell in der Firebase-Konsole eingefügt werden, sonst lehnt Firestore Stände über Stufe 50 ab (lokal wird weiter gespeichert).
- Nicht getestet: Wechsel gegen die echte Cloud.

## Mehr Leben: Animationen für Gegner und NPCs
- **Gegner**: Laufzyklus (Beine schwingen und heben sich, Körper wippt und lehnt sich in Laufrichtung), Atmen im Stand, schwebende Wesen (Sandgeist, Splitterkern, Seelenflüsterer, Blütenschütze, Runenkultist) schweben und wiegen sich, ruhige Gegner sehen sich um, aggressive drehen sich zum Spieler, Auftauchen mit Überschwingen, Rückstoß und Quetschen bei Treffern, Schützen blähen sich vor dem Schuss auf, Brecher bäumen sich auf und stürmen gestreckt, **Sterbeanimation** (Quetschen, Drehen, Staubwolke).
- **NPCs**: Gelenke (Hüfte, Schultern, Kopf) – sie bummeln kleine Runden, bleiben stehen, wenn man nah ist, **winken**, drehen den Kopf zum Spieler, atmen und blinzeln.
- **Umgebung**: schwebende Partikel je Gebiet (Glühwürmchen im Dorf/Wald, Glut in der Glutkluft, Kristallfunkeln, Staub im Tempel, Seelenlichter im Schattenreich), Staub beim Rollen.
- Grenzen: NPC-Bummeln ist nur optisch (Gesprächsreichweite bleibt am Standort); Gegner-Animationen werden bei Mitspielern aus Positionsänderungen abgeleitet (Brecher-Haltungen nur beim Host/Solo exakt); es gibt weiterhin **keinen Ton**.

## Neuer Mehrspieler-Weg: MQTT (ohne Datenbank-Konto)
- **Warum**: Der Firebase-RTDB-Weg hing an Konfiguration (Datenbank-Adresse, manuell eingefügte Regeln, anonyme Anmeldung). Fehlte etwas, fielen Spieler still auf „nur Tabs desselben Browsers“ zurück. Der neue Standard (`?net=auto` = `mqtt`) braucht **weder Konto noch Schlüssel noch Regeln**.
- **Wie**: `MqttTransport` (`src/net/transport.js`) spricht MQTT über WebSocket mit einem öffentlichen Broker (Standard `broker.emqx.io`, Ersatz `broker.hivemq.com`; eigener Broker per `?broker=wss://…`). Zustand wird retained veröffentlicht (Neuankömmlinge sehen Bestehende sofort), „Letzter Wille“ und Abschied löschen ihn, Verwaiste fallen nach 12 s weg.
- **Weiter möglich**: `?net=rtdb` (Firebase), `?net=broadcast` (nur Tabs), `?net=off`. Speichern/Anmelden läuft weiter über Firebase.
- **Tests**: `test/mqtt.test.mjs` (8 Tests gegen lokalen Broker, Teil von `npm test`) und `NET=mqtt BROKER=ws://localhost:18830 node test/lobby-tabs.mjs` mit `node test/broker.mjs` (zwei echte Browser-Tabs: Lobby + gemeinsamer Dungeon).
- **Nicht getestet**: die öffentlichen Broker selbst (aus der Sandbox nicht erreichbar).
- **Sicherheit, ehrlich**: Öffentliche Broker sind offen und unverschlüsselt für den Inhalt – Mitlesen und Fälschen von Positionen/Ereignissen ist möglich; es gibt keine Konten- oder Regelprüfung. Für ein Hobbyspiel in Ordnung, für Wertungen/Belohnungen nicht. Perspektive: eigener Broker oder Cloud Run Server mit echter Prüfung.

### Stabilität im Mehrspieler (Update)
- Mitspieler verschwinden nicht mehr bei kurzen Aussetzern: „veraltet“ nach 10 s, Entfernen nach 20 s (vorher 4/8 s), MQTT-Aufräumen nach 30 s.
- Herzschlag alle 3 s hält Spieler mit gedrosseltem Hintergrund-Tab sichtbar.
- Paketnummern starten zeitbasiert, damit ein Neuladen nicht dazu führt, dass der Spieler als „alt“ ignoriert wird.
- Weniger Ruckeln: Wiedergabe-Verzögerung 0,18 s (vorher 0,1 s), Vorausberechnung bis 0,4 s.

### Echtzeit: direkte WebRTC-Verbindung (Update)
- Spieler verbinden sich nun **direkt** (WebRTC-Datenkanäle, `RtcMqttTransport`): Position/Gegner laufen ohne Umweg über den Broker und ohne Wiederholungen (unzuverlässiger Kanal, `maxRetransmits: 0`); Treffer/Meldungen über einen zuverlässigen Kanal.
- MQTT bleibt für Anwesenheit/Verabredung (Signalisierung) und als **automatischer Rückfall**, falls keine direkte Verbindung klappt (z. B. strenge Netze/Mobilfunk ohne TURN-Server). Pro Spieler-Paar wird einzeln entschieden.
- Abschalten: `?rtc=off`. STUN: Google/Cloudflare (öffentlich, ohne Konto). Es gibt **keinen TURN-Server**, daher klappt es nicht in jedem Netz direkt.
- Test: `RTC=1 NET=mqtt BROKER=ws://localhost:18830 node test/lobby-tabs.mjs` (zwei echte Tabs: Verbindung steht, Broker-Verkehr danach nur noch ~2 Pakete/3 s). Mit echten Geräten in verschiedenen Netzen noch nicht getestet.
- Interpolation (Update): Verzögerung bei direkter WebRTC-Verbindung nur 0,07 s, über den Broker 0,14 s; Angleichung sanft; Vorausberechnung max. 0,3 s.

### Titelmusik
- „Beneath The Cavern Floor“ (`public/titelsong.mp3`, ~3 min, Schleife) läuft auf dem Startbildschirm und blendet beim Spielstart weich aus; im Pausenmenü und im Spiel ist es still.
- Einstellungen → „Titelmusik“: Aus / Leise / Normal / Laut (wird gespeichert).
- Browser erlauben Ton erst nach der ersten Eingabe (Klick/Taste); davor startet die Musik automatisch, sobald man etwas anklickt.

### Aktionen der Mitspieler sichtbar
- Schwung (Angriff), Schuss, Aufschlag/Fähigkeiten-Ring, Heilung und Rolle anderer Spieler werden jetzt bei dir angezeigt: Funken, Ringe, Staub; rollende Mitspieler sind flach gedrückt, kippen und hinterlassen Staub.
- Technik: kleine, zuverlässige `fx`-Meldungen (nur Darstellung, nichts wird verrechnet; Schaden bleibt Sache des Hosts). Der Empfänger zeigt sie nur, wenn der Absender im gleichen Modus ist; Kamera und eigener Schleim wackeln dabei nicht.
- Im selben Zug: kompaktere Netzwerkpakete (Spielerzustand ~118 Byte statt ~200, Gegner-Daten in kleinen Häppchen).
- Test: zwei echte Tabs, Tab B empfing swing/roll/slam/fire von Tab A.

### Fehlerbehebung und Menü-Überarbeitung (Dezember)
- **Schleimart wechseln** ging nicht (`setSlime is not defined`): Import in `src/ui.js` fehlte. Behoben, im Browser getestet (Feuer → Frost).
- **Schmiede/Händler sprang nach oben** beim Kaufen: Das Panel wurde komplett neu gezeichnet. Jetzt gibt es eine feste Kopfzeile und einen scrollenden Inhaltsbereich (`.pbody`), dessen Position beim Neuzeichnen erhalten bleibt (getestet: Händler 150 px gescrollt → Kauf → weiter 150 px).
- **Voxel-Texturen**: jeder Voxel (Welt, Modelle, Gegner, Schleim) hat eine 20×20-Pixel-Textur mit harten Pixeln (4 Varianten: Rauschen, Maserung, Ziegel, Flecken), hell gehalten, damit die Farben bleiben.
- **Menüs ohne Überlappung**: feste Ebenen (HUD 2 < Menü-Knopf 5 < Panel 30 < Hinweis 40 < Startmenü 60 < Charaktererstellung 65). Menü-Knopf wird bei offenem Panel ausgeblendet, Hinweise (Toast) rutschen nach unten bzw. auf dem Handy nach oben, Esc schließt zuerst das Panel, das Pausenmenü schließt offene Panels.
- **Neues Layout**: Kopfzeile mit Titel, Gold/Tränke-Anzeige und EP-Balken, Waren in Kartenraster, Haupt-Aktionen (Kaufen, Verbessern, Wechseln …) farblich hervorgehoben, auf dem Handy als Bottom-Sheet mit großen Tasten.

### Angriffe je Schleimart, Voxel-Muster, Häuser und Brunnen (Update)
- **Angriffe nach Schleimart** (Farbe und Form, auch bei Mitspielern sichtbar): Feuer = Flammenwürfel und Flammenzunge, Aufschlagring als Stern; Frost = Eissplitter, Aufschlag als Sechseck; Gift = Schleimtropfen mit Satelliten und Spritzer, Ring rund; Arkan = drehende Kugel, Sichel, Ring als Raute; Blitz = Zickzack-Bolzen und Blitzlinie, Ring als Dreieck; Licht = Strahl mit Kreuzfunkeln, Strahlen, Ring als Sonne. Geschosse tragen die Schleimart (`sl`), Mitspieler-Aktionen senden sie mit (`sc`).
- **6×6-Texturen**: Atlas aus 16 Mustern à 6×6 Pixel, harte Pixel, per Shader nach Objektgröße abgebildet — also nie gestreckt: zu kleine Flächen schneiden das Muster ab, größere wiederholen es. Jeder Voxel (und jede Kachel großer Flächen) bekommt ein zufälliges Muster.
- **Welt-Voxel halb so lang** (¼ der Fläche): jede Box wird in 0,5er-Voxel zerlegt, nur Oberfläche, unsichtbare Voxel werden weggelassen. Schleim, Gegner und NPCs behalten ihre Größe (Muster 0,25).
- **Häuser neu**: Sockel, Bänder, Eckpfosten, flaches Satteldach über die lange Seite (Turm: Spitzdach), Firstbalken, Schornstein (Schmiede, Taverne), Tür mit Rahmen, Stufe, Vordach und Laterne, Fenster mit Läden und Blumenkasten. Brunnen: Pflaster, Becken mit Rand und Eckblöcken, Wasser, Säule, obere Schale, fallendes Wasser; passt genau auf die 2×2 Kollisionsfelder.
- **Ehrlich**: Schwung-/Aufschlag-Effekte konnte ich hier nur per Zählung prüfen (der Software-Renderer der Sandbox schafft ~3 Bilder/s, die kurzen Effekte sind dort nicht auf Bildern zu sehen); Geschosse, Häuser, Brunnen und Texturen sind auf Screenshots geprüft.

### Texturen nach Material (Update)
- Die Muster sind jetzt **nach Material zugeordnet statt zufällig**: Gras, Erde, Stein, Holz, Bretter (Hauswände, Türen), Dachschindeln, Laub, Wasser, Glas, Metall und ein neutrales Muster für Modelle. Jedes Material hat zwei 6×6-Muster: **Oberseite** und **Seite** (z. B. Gras: Halme oben, Erdkante an der Seite; Stein: Platte oben, Ziegel an der Seite; Holz: Jahresringe oben, Rinde an der Seite).
- Die Textur wird nicht gestreckt, sondern nach Objektgröße abgeschnitten bzw. wiederholt (Welt: 0,5 Einheiten je Voxel, Modelle: 0,25).
- Zufällig ist nur noch die **Drehung in 90°-Schritten**, und nur bei Mustern ohne Richtung (Gras-/Erd-/Stein-Oberseite, Laub, Wasser, Metall, neutral). Muster mit Richtung (Ziegel, Bretter, Schindeln, Rinde, Glas) werden höchstens gespiegelt, damit die Linien richtig liegen.
- Im Dorf und im Wurzelwald ist der Boden Gras mit Erde darunter, in den anderen Dungeons Stein.

## Gras-Varianten und kleine Voxel für alles Statische
- Die Gras-Oberseite hat jetzt mehrere Varianten (zufällig pro Voxel gewählt) und wird zufällig um 90° gedreht. Erde und Laub haben ebenfalls eine Zusatzvariante.
- Alles, was sich nicht bewegt, besteht aus den kleinen Voxeln: Welt, Häuser, Brunnen, Bäume (runde Krone aus Laub-Voxeln, Wurzeln, Rinde), Portal, Truhen und Feuerschalen. Bewegliche Dinge (Figuren, Gegner) behalten ihre Größe.
- Getestet: Build, `npm test`, Screenshots von Dorf und Portal ohne Konsolenfehler. Nicht getestet: Dungeon-Truhen und Feuerschalen visuell, Fallen/Schilder sind noch nicht umgebaut.

## Soundeffekte
- Neue Datei `src/sfx.js`: alle Effekte werden per WebAudio synthetisiert (keine Audiodateien). Sie hängen an den Sim-Ereignissen: Hieb, Treffer, Rolle, Feuerball, Schlag, Explosion, Heilung, Schaden, Tod, Kill, Levelaufstieg, Items, Truhen, Feuerschalen, Blitz, Boss-Phasen, Portal u. a.
- Ferne Ereignisse sind leiser (ab ca. 22 Einheiten Abstand stumm). Einstellung „Soundeffekte“ (Aus/Leise/Normal/Laut) im Startmenü.
- Getestet: Build, `npm test`, Seite lädt ohne Fehler. Nicht getestet: wie es klingt (Sandbox ohne Ton) – Lautstärke/Klang bitte selbst prüfen. Musik im Dorf gibt es noch nicht (nur der Titelsong).

## Fix: Texturvarianten und Bodenfarbe
- Fehler: Die Kachel für Variante/Drehung wurde aus der lokalen Position im einzelnen Voxel berechnet, daher war sie für jedes Voxel gleich (alle Texturen identisch, nie gedreht). Jetzt kommt sie aus der Weltposition des Voxel-Mittelpunkts.
- Der Boden hatte Farbvariation pro großer Kachel (1×1, Schachbrett). Jetzt variiert die Farbe pro kleinem Voxel (0,5).
- Getestet: Build, `npm test`, Screenshot vom Dorf (Variation und Drehung sichtbar, keine Konsolenfehler).

## Größere Insel, Geheimwand, Musik
- **Dorfinsel:** 54×54 statt 44×44, breiterer Außenring mit zusätzlichen Bäumen und Blumen. Gebäude, NPCs, Portal und Spawn sind unverändert (Kern ist verschoben).
- **Rissige Wand (Fix):** Die Lücke war 1 Feld breit, der Schleim ist 1,4 breit (`playerR` 0,7) und kam nie durch. Jetzt 2 Felder breit; der Geheimraum ist entsprechend breiter und prüft einen zusätzlichen Rand, damit er nicht versehentlich an einen Gang grenzt (sonst wäre er ohne Aufbrechen erreichbar).
- **Design:** Die rissige Wand besteht aus hellen, brüchigen Steinen mit dunklen Rissen und Geröll am Fuß; es rieseln Staub, Steinchen und violetter Schimmer. Beim Aufbrechen: Erschütterung, Brocken- und Staubwolke, danach bleibt ein Geröllhaufen in der Lücke.
- **Musik:** Hauptthema (Beneath The Cavern Floor) im Startmenü und im Dorf, neuer Song (Blade of the Sunken Hall, `public/dungeonsong.mp3`) im Dungeon, weicher Übergang; im Pausenmenü leiser. Einstellung „Musik“.
- Getestet: `npm test`, Simulation (Spieler läuft durch die Lücke in 12 Seeds), Screenshots von Dorf, Wand und Geröll, Musikzustand per Browser. Nicht getestet: wie die Musik klingt (Sandbox ohne Ton).

## Konturen
- `src/game/outline.js`: dunkle Linien (ca. 2 px) an allen Stufen, Kanten und Silhouetten, für Welt, Figuren und Gegner. Voxel, die bündig nebeneinander liegen, bekommen keine Linie (Nachbearbeitung aus dem Tiefenbild).
- Die Schleim-Hülle schreibt dafür jetzt ins Tiefenbild.
- Getestet: Build, `npm test`, Screenshots von Dorf und Dungeon ohne Konsolenfehler. Nicht getestet: Leistung auf echter Hardware und schwachen Handys (ein zusätzlicher Durchgang pro Bild).

## Kontur-Einstellungen
- Standard: Linien in der Farbe der Fläche, abgedunkelt. Im Startmenü wählbar: „Konturen“ (Dunkel / Hell / Aus) und „Konturstärke“ (Dünn / Normal / Dick). „Aus“ spart auch den zusätzlichen Zeichendurchgang.
- Getestet: Build, `npm test`, Umschalten im Browser (Screenshots), Einstellung bleibt nach Neuladen gespeichert. Nicht getestet: die drei Stärken einzeln, Leistung auf schwachen Geräten.
