# AutoConSim

Planungs- und Simulationswerkzeug für das Labor **„Automatisierte mobile Arbeitsmaschinen“** – DHBW Stuttgart mit dualen Partnern (u. a. Bosch Rexroth AG).

Ein hydraulischer Raupenbagger und autonome Dumper im Maßstab 1:12 arbeiten auf einer Modellbaustelle in der Sandkiste. Studierende nehmen Fahrzeuge, Vernetzung und Automatisierung in Study Challenges und Hackathons schrittweise in Betrieb – bis zum autonomen Betrieb mit Command Center.

## Reiter

- **Overview** – Vorhaben, sechs Ausbaustufen (S0 Infrastruktur … S5 Drohne) mit Zielen, Teilprojekten, benötigten Kompetenzen und Komponenten.
  - *Lead* je Ausbaustufe, Komponente und Teilprojekt wählbar: **DHBW**, **Bosch Rexroth AG**, **weitere**. Der Filter „Lead anzeigen“ hebt die Anteile eines Partners hervor.
  - *Kosten*: Menge und Einzelpreis je Komponente editierbar (Schätzwerte netto), Status (geplant/beantragt/bestellt/vorhanden), Summen je Stufe und Partner, Budget, Mittelabfluss je Jahr.
  - *Timeline*: aus Dauern und Abhängigkeiten abgeleitet (frühester Start, kritischer Pfad), Projektstart einstellbar.
  - *Systemarchitektur* je Stufe.
  - Änderungen werden im Browser gespeichert; **Export/Import** als JSON, Kostenliste als **CSV** (Excel).
- **Simulation** – 3D-Modellbaustelle (three.js) mit Command Center.
  - Ausbaustufen 1–5: Teleoperation → eingelernter Grabzyklus und Route mit Ultraschall-Notstopp → Wahrnehmung (Haufen/Mulde), A*-Pfadplanung, Hindernisumfahrung → zwei Dumper, Fremdfahrzeug, Vorfahrt und Kollisionsvermeidung → Drohne vermisst die Baustelle.
  - Command Center: Mission (Fuhren, Abladepunkt A/B), Not-Halt, WLAN-Störung, Hindernis setzen, Fahrzeuge übernehmen/freigeben, Ereignisprotokoll, Lagebild-Karte, Kennzahlen, Ventilöffnungen und Pumpenauslastung.
  - Teleoperation per Tastatur oder Gamepad (Bagger in ISO-Belegung).
  - „Komponenten an Bord“: Maus darüber hebt das Bauteil im Modell hervor, Klick erklärt es.
  - **Demo**: „▶ Demo Stufe n“ zeigt den Betrieb einer Stufe; „▶ Demo“ in der Kopfzeile läuft alle Stufen nacheinander durch. Bei bestimmten Ereignissen friert die Simulation ein, die beteiligten Komponenten werden hervorgehoben und beschrieben (Klick oder Leertaste: weiter, Esc: Ende).

## Starten

`index.html` im Browser öffnen (Chrome, Edge, Firefox). Für die 3D-Simulation wird three.js aus dem Internet geladen.

Direktlinks: `index.html#sim3` (Simulation Stufe 3), `index.html#demo` (Gesamtdemo), `index.html#demo4` (Demo Stufe 4).

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/data.js` | **Projektdaten**: Ausbaustufen, Komponenten mit Preisen, Teilprojekte mit Dauer/Abhängigkeiten, Kompetenzen, Bauteilbeschreibungen, Demo-Drehbuch; Planungsmodell (Kosten, Timeline) |
| `js/overview.js` | Reiter Overview (Tabellen, Kosten-Diagramm, Architektur, Gantt) |
| `js/sim.js` | Simulationskern ohne Grafik: Bagger-Kinematik und hydraulische Gelenkdynamik, Ladezyklus, Dumper (Einspurmodell, A*, Pure Pursuit), Ultraschall, Lidar, Flottenlogik, Fremdfahrzeug, Drohne |
| `js/scene.js` | 3D-Modelle und -Szene, Hervorhebung, Kameras |
| `js/simtab.js` | Reiter Simulation: Command Center, Teleoperation, Karte, Demo und Freeze |
| `js/core.js`, `js/main.js` | Hilfsfunktionen, Reiter, Hell/Dunkel |

Inhalte (Stufen, Komponenten, Preise, Teilprojekte, Erklärtexte) werden in `js/data.js` gepflegt. In der Browser-Konsole erlaubt `ACS.SimTab.debug.sim()` den Zugriff auf den Simulationszustand.

---
Prof. Dr.-Ing. Frank Bender · DHBW Stuttgart
