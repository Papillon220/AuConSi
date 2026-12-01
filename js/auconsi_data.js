/* ==========================================================================
   AuConSi – Automated Construction Site
   Inhalte der Lehrvariante: verknüpfte Lehrveranstaltungen, Zuordnung zu den
   Ausbaustufen und Demo-Drehbuch mit den zu entwickelnden Funktionen.
   Ausbaustufen, Teilprojekte und Kompetenzen kommen aus js/data.js.
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS;

  // ---------------------------------------------------------------------------
  // Lehrveranstaltungen, die im Labor zusammenlaufen
  // ---------------------------------------------------------------------------
  ACS.LV = [
    { id: 'sim', code: 'SIM', name: 'Simulationstechnik', text: 'Digitaler Zwilling von Bagger, Dumper und Baustelle in Simulink/Simscape und 3D; jede Funktion wird zuerst in der Simulation erprobt (Software-in-the-Loop).' },
    { id: 'rt', code: 'RT', name: 'Regelungstechnik', text: 'Gelenk- und Zylinderregelung hydraulischer Achsen, Pfadfolgeregelung der Dumper, Flugregelung der Drohne – modellbasiert entworfen, Code automatisch generiert.' },
    { id: 'rob', code: 'ROB', name: 'Robotik', text: 'Kinematik des Baggers, Lokalisierung und SLAM, Bahn- und Pfadplanung, Koordination mehrerer mobiler Roboter.' },
    { id: 'aut', code: 'AUT', name: 'Automationssysteme', text: 'Zustandsautomaten und Ablaufsteuerung, Command Center als Leitstand, Flottenmanagement, Sicherheitskonzept.' },
    { id: 'bus', code: 'BUS', name: 'Bussysteme', text: 'CAN/SAE J1939 der IMUs, ROS2/DDS über WLAN, Quality of Service, Zeitsynchronisation, Ausfallverhalten.' },
    { id: 'ki', code: 'KI', name: 'KI / Machine Learning', text: 'Erkennung von Schüttguthaufen, Mulde und Fahrzeugen: Datensatz aufnehmen und labeln, Netze trainieren, auf dem Jetson ausführen; Bewegungsprädiktion.' },
    { id: 'pm', code: 'PM', name: 'Projektmanagement', text: 'Jede Ausbaustufe ist ein Projekt: Study Challenges und Hackathons mit Meilensteinen, Beschaffung, Budget und Zusammenarbeit mit den dualen Partnern.' },
    { id: 'el', code: 'EL', name: 'Elektronik', text: 'Ventiltreiber und Leistungselektronik, Energieversorgung mit BMS, Not-Halt-Kette, Sensorschnittstellen.' },
    { id: 'mct', code: 'MCT', name: 'Microcomputertechnik', text: 'Mikrocontroller auf jeder Maschine: PWM für Ventile und Fahrantriebe, Timer und Interrupts für Encoder und Ultraschall, CAN-Controller, Watchdog, micro-ROS in Echtzeit; Embedded-Rechner Jetson für Wahrnehmung und KI.' },
    { id: 'mbse', code: 'MBSE', name: 'Model-based Systems Engineering', text: 'Anforderungen, Systemarchitektur und Schnittstellen aller Maschinen in einem SysML-Systemmodell; vom Modell über Simulation und Codegenerierung bis zur Verifikation im Systemtest.' },
    { id: 'mt', code: 'MT', name: 'Messtechnik', text: 'Inertial-, Druck- und Ultraschallsensoren, Lidar und Kameras, Kalibrierung, Referenzmessung (Ground Truth), Photogrammetrie und Volumenbestimmung.' },
  ];
  ACS.lvById = (id) => ACS.LV.find((l) => l.id === id);

  // ---------------------------------------------------------------------------
  // Ausbaustufen: verknüpfte Lehrveranstaltungen, Simulationsstufe und Kurzbeschreibung
  // ---------------------------------------------------------------------------
  ACS.AU_STAGES = {
    0: { sim: 1, lv: ['pm', 'mbse', 'aut', 'bus', 'el', 'mt'], partner: 'Anforderungen aus dem Praxiseinsatz autonomer Baumaschinen, Sicherheits- und Laborkonzept gemeinsam abgestimmt.', lead: 'Leitstand, Labornetz und Referenzmessung – die Basis, auf der alle weiteren Stufen aufbauen.' },
    1: { sim: 1, lv: ['pm', 'el', 'mct', 'bus', 'sim', 'mbse', 'aut', 'mt'], partner: 'Workshop Mobilhydraulik und Elektrifizierung; Inbetriebnahme der Hydraulik mit Fachleuten aus den Partnerunternehmen.', lead: 'Hydraulische Modellmaschinen werden „digital“: Steuerrechner, Mikrocontroller, Fernsteuerung und Digitaler Zwilling.' },
    2: { sim: 2, lv: ['pm', 'mt', 'mct', 'bus', 'rt', 'rob', 'sim', 'mbse', 'aut', 'el'], partner: 'IMU-Sensorik und CAN-Know-how aus der Industrie; Partner betreuen die Study Challenge zur Lageschätzung.', lead: 'Die Maschinen kennen ihre eigene Lage und führen eingelernte Abläufe selbstständig aus.' },
    3: { sim: 3, lv: ['pm', 'ki', 'mct', 'rob', 'rt', 'mt', 'sim'], partner: 'Praxisnahe Fragestellung „autonomes Beladen“; ein Partner leitet die Studienarbeit Grabpunkt- und Abwurfplanung.', lead: 'Die Maschinen sehen ihre Umgebung und entscheiden selbst: autonome Ladeschleife Bagger → Dumper → Abladepunkt.' },
    4: { sim: 4, lv: ['pm', 'mbse', 'aut', 'bus', 'rob', 'ki', 'el'], partner: 'Workshop Funktionale Sicherheit; Partner leiten Kollisionsvermeidung und Sicherheitskonzept nach Industrienormen.', lead: 'Mehrere Fahrzeuge teilen sich die Baustelle – Koordination, Vorfahrt und Sicherheit.' },
    5: { sim: 5, lv: ['pm', 'mbse', 'rob', 'rt', 'mct', 'mt', 'ki', 'sim', 'aut'], partner: 'Weitere Partner bringen Drohnentechnik ein; im Abschluss-Hackathon bewerten die Partner die Ergebnisse.', lead: 'Eine Drohne vermisst die Baustelle; der Digitale Zwilling hält alle Maschinen auf dem aktuellen Stand.' },
  };

  // ---------------------------------------------------------------------------
  // Demo-Drehbuch: je Ausbaustufe Schritte, die bei Ereignissen der Simulation
  // anhalten und die zu entwickelnden Funktionen erklären.
  // on:     Ereignis der Simulation oder 't:<s>' (Demozeit seit Start der Stufe)
  // after:  Ereignis zählt erst, wenn dieser Schritt schon gezeigt wurde
  // focus:  Kameraziel (exc, d1, d2, auto, drone, cc, overview)
  // items:  hervorgehobene Bauteile (ACS.COMP3D)
  // ---------------------------------------------------------------------------
  ACS.AU_DEMO = {
    0: { mission: false, steps: [
      { on: 't:1.2', focus: 'cc', items: ['lab.cc', 'lab.ap'], who: 'Command Center',
        title: 'Leitstand & Labornetz',
        caption: 'Das Command Center ist der Leitstand der Baustelle: Lagebild, Fahrzeugstatus und zentraler Not-Halt. Alle Maschinen arbeiten in einem eigenen Labor-WLAN in einer gemeinsamen ROS2-Domäne.',
        func: 'Systemarchitektur und Schnittstellen im SysML-Modell, Leitstand-Software mit Karte und Not-Halt-Kette, Labornetz mit QoS und Zeitsynchronisation',
        lv: ['mbse', 'aut', 'bus', 'el', 'pm'], tasks: ['T0.2', 'T0.3'],
        partner: 'Die dualen Partner bringen Anforderungen aus dem realen Baustellenbetrieb ein – das Systemmodell startet mit Praxisfällen.' },
      { on: 't:3.5', focus: 'overview', items: ['lab.ceil', 'lab.pile'], who: 'Modellbaustelle',
        title: 'Sandkiste & Referenzlokalisierung',
        caption: 'Sandkiste 6 × 4 m mit Edelsplitt als Schüttgut im Maßstab 1:12. Deckenkameras verfolgen Marker auf allen Fahrzeugen und liefern die Referenz für jede spätere Validierung.',
        func: 'Kamerakalibrierung, Referenzlokalisierung (Ground Truth) als ROS2-Topic, Laborordnung und Sicherheitsbereich',
        lv: ['mt', 'pm'], tasks: ['T0.1', 'T0.4'] },
    ] },
    1: { mission: 'replay', steps: [
      { on: 'demo.start', focus: 'exc', items: ['exc.jetson', 'exc.mcu', 'exc.wifi'], who: 'Bagger',
        title: 'Steuerrechner & Low-Level-Controller',
        caption: 'Jede Maschine erhält einen NVIDIA Jetson Orin Nano und einen Mikrocontroller. Bediener steuern Bagger und Dumper aus dem Command Center per Gamepad über WLAN.',
        func: 'ROS2-Treiber, micro-ROS auf dem Mikrocontroller, PWM-Ansteuerung der Ventile, Watchdog mit sicherem Halt bei Verbindungsverlust',
        lv: ['mct', 'el', 'bus', 'aut'], tasks: ['T1.2', 'T1.3'] },
      { on: 'exc.dig', focus: 'exc', items: ['exc.hyd', 'exc.cyl'], who: 'Bagger',
        title: 'Hydraulik & Digitaler Zwilling',
        caption: 'Grabbewegung: Ventilbefehl → Proportionalventil → Zylinder. Die Pumpe begrenzt den Gesamtvolumenstrom, wenn mehrere Funktionen gleichzeitig arbeiten.',
        func: 'Ventilkennlinien vermessen, Streckenmodell von Kinematik, Ventil- und Zylinderdynamik in Simulink/Simscape identifizieren und mit dem Systemmodell verknüpfen',
        lv: ['sim', 'mbse', 'mt'], tasks: ['T1.1', 'T1.4'],
        partner: 'Inbetriebnahme gemeinsam mit Hydraulik-Fachleuten der Partner, begleitet von einem Workshop Mobilhydraulik.' },
      { on: 'dmp.depart', focus: 'd1', items: ['dmp.drive', 'dmp.hyd'], who: 'Dumper',
        title: 'Knicklenkung & Kippmulde',
        caption: 'Der knickgelenkte Dumper wird ferngesteuert zum Abladepunkt gefahren, setzt rückwärts an und kippt die Mulde nach hinten ab.',
        func: 'Fahrdynamikmodell der Knicklenkung, Kamerastream und Latenzmessung im Command Center',
        lv: ['sim', 'bus', 'mt'], tasks: ['T1.3', 'T1.4'] },
    ] },
    2: { mission: 'auto', obstacle: 'stop', steps: [
      { on: 'exc.cycle', focus: 'exc', items: ['exc.imu', 'exc.enc'], who: 'Bagger',
        title: 'Lageschätzung mit IMUs',
        caption: 'Vier IMUs und ein Drehgeber liefern über CAN die Lage von Oberwagen, Ausleger, Stiel und Löffel.',
        func: 'CAN/J1939-Anbindung, Sensorfusion mit Kalman-Filter, Vorwärts- und Rückwärtskinematik',
        lv: ['mt', 'bus', 'rob'], tasks: ['T2.1'],
        partner: 'Industriepartner stellen IMU-Sensorik und CAN-Erfahrung bereit und betreuen diese Study Challenge.' },
      { on: 'exc.dig', after: 'exc.cycle', focus: 'exc', items: ['exc.cyl', 'exc.jetson'], who: 'Bagger',
        title: 'Gelenkregelung & automatischer Grabzyklus',
        caption: 'Der Bagger fährt einen eingelernten Grabzyklus selbstständig ab: Grabposition, Anheben, Schwenken, Abwurf – als Zustandsautomat mit geregelten Gelenken.',
        func: 'Modellbasierter Reglerentwurf in Simulink, Codegenerierung nach ROS2, Grabzyklus als Zustandsautomat mit Teach-in',
        lv: ['rt', 'sim', 'mbse', 'aut'], tasks: ['T2.2', 'T2.3'] },
      { on: 'dmp.depart', focus: 'd1', items: ['dmp.imu', 'dmp.enc'], who: 'Dumper',
        title: 'Odometrie & Wegpunktfahrt',
        caption: 'Der Dumper folgt einer eingelernten Route. Seine Position schätzt er aus Radencodern und Inertialsensor.',
        func: 'Encoder-Auswertung mit Timern und Interrupts auf dem Mikrocontroller, Radodometrie mit IMU-Fusion, Pfadfolgeregelung (Pure Pursuit) für die Knicklenkung',
        lv: ['rt', 'rob', 'mt', 'mct'], tasks: ['T2.4'] },
      { on: 'dmp.ussstop', focus: 'd1', items: ['dmp.uss'], who: 'Dumper',
        title: 'Ultraschall-Notstopp',
        caption: 'Hindernis auf der Route: Die Ultraschallsensoren erkennen es, der Dumper hält an und wartet. Umfahren kann er es erst in Stufe 3.',
        func: 'Sensorschnittstelle und Signalauswertung, sichere Reaktion im Zustandsautomaten',
        lv: ['el', 'mct', 'mt', 'aut'], tasks: ['T2.4'] },
    ] },
    3: { mission: 'auto', obstacle: 'avoid', steps: [
      { on: 'exc.detect', focus: 'exc', items: ['exc.cam', 'exc.lidar', 'lab.pile'], who: 'Bagger',
        title: 'Haufenerkennung mit KI',
        caption: 'Kamera und 3D-Lidar erkennen den Schüttguthaufen. Aus der Punktwolke entstehen Oberflächenmodell, Grabpunkt und Restvolumen.',
        func: 'Datensatz aufnehmen und labeln, neuronales Netz trainieren und mit TensorRT auf dem Jetson ausführen, Punktwolkenverarbeitung',
        lv: ['ki', 'mct', 'mt'], tasks: ['T3.1'] },
      { on: 'exc.dump', after: 'exc.detect', focus: 'exc', items: ['exc.cam', 'dmp.cam'], who: 'Bagger & Dumper',
        title: 'Mulde erkennen, gezielt abwerfen',
        caption: 'Die tatsächliche Parkposition des Dumpers wird erkannt – der Bagger wirft auf die gemessene Muldenlage ab, nicht auf eine eingelernte Position.',
        func: 'Posenschätzung der Mulde, Bahnplanung des Löffels, Füllgradschätzung',
        lv: ['ki', 'rob', 'rt'], tasks: ['T3.3'],
        partner: 'Studienarbeit unter Leitung eines dualen Partners – duale Studierende übertragen die Ergebnisse in ihre Unternehmen.' },
      { on: 'dmp.replan', focus: 'd1', items: ['dmp.lidar', 'dmp.jetson'], who: 'Dumper',
        title: 'Autonome Navigation',
        caption: 'Ein unbekanntes Hindernis erscheint im Lidar: Die Karte wird aktualisiert, der Pfad neu geplant und das Hindernis umfahren.',
        func: 'Lokalisierung mit Lidar-SLAM, Pfadplanung (A*/Hybrid-A*), Pfadfolgeregelung, Behavior Trees – zuerst in der Simulation getestet',
        lv: ['rob', 'rt', 'sim'], tasks: ['T3.2', 'T3.4'] },
    ] },
    4: { mission: 'auto', steps: [
      { on: 'demo.start', focus: 'overview', items: ['lab.cc', 'dmp.wifi', 'veh.body'], who: 'Command Center',
        title: 'Flottenmanager',
        caption: 'Ein zweiter Dumper und ein nicht vernetzter Radlader kommen hinzu. Der Flottenmanager vergibt Aufträge und reserviert Lade- und Abladeplatz.',
        func: 'Auftragsvergabe und Reservierung, Erweiterung des Leitstands, Ausrüstung von Dumper 2',
        lv: ['aut', 'el', 'pm'], tasks: ['T4.1', 'T4.3'] },
      { on: 'fleet.queue', focus: 'd2', items: ['dmp.wifi', 'dmp.jetson'], who: 'Dumper 2',
        title: 'Koordination über ROS2/DDS',
        caption: 'Ladeplatz belegt: Dumper 2 wartet auf der Warteposition, bis der Platz freigegeben wird. Fahrzeuge teilen Position, Absicht und geplanten Pfad.',
        func: 'Fahrzeug-zu-Fahrzeug-Kommunikation über DDS, Quality of Service, Verhalten bei Verbindungsverlust',
        lv: ['bus', 'aut'], tasks: ['T4.2'] },
      { on: 'dmp.depart', focus: 'auto', items: ['dmp.lidar', 'dmp.uss', 'dmp.wifi'], who: 'Dumper',
        title: 'Kollisionsvermeidung',
        caption: 'Der beladene Dumper fährt los. Lidar und Ultraschall überwachen seinen Fahrkorridor: Kreuzt ein Fahrzeug, gewährt er Vorfahrt oder weicht aus – auch gegenüber dem Radlader, der nicht vernetzt ist und nur über die Sensoren erkannt wird.',
        func: 'Bewegungsprädiktion, Vorfahrtsregeln, Sicherheitsanforderungen nach ISO 12100 und ISO 17757 im Systemmodell nachverfolgbar',
        lv: ['rob', 'ki', 'mbse', 'aut'], tasks: ['T4.2', 'T4.4'],
        partner: 'Partner leiten Kollisionsvermeidung und Sicherheitskonzept und bringen ihre Erfahrung mit Normen in einem Workshop ein.' },
    ] },
    5: { mission: 'auto', steps: [
      { on: 'drone.takeoff', focus: 'drone', items: ['drone.fc', 'drone.cam'], who: 'Drohne',
        title: 'Vermessungsflug',
        caption: 'Die Indoor-Drohne startet zum Mäanderflug über die Baustelle – sicher im Flugkäfig mit Geofence.',
        func: 'Flugregelung und Positionsschätzung (Visual-Inertial-Odometrie), Flugplanung, ROS2-Anbindung',
        lv: ['rt', 'rob', 'mct', 'mt'], tasks: ['T5.1'] },
      { on: 'drone.result', focus: 'overview', items: ['lab.cc', 'lab.pile'], who: 'Command Center',
        title: 'Digitaler Zwilling der Baustelle',
        caption: 'Aus den Bildern entstehen Orthofoto und Höhenmodell: Haufenvolumen, Abladevolumen und neu erkannte Hindernisse gehen an alle Maschinen.',
        func: 'Photogrammetrie, Volumenberechnung, Abgleich mit der Füllgradschätzung des Baggers',
        lv: ['mt', 'sim', 'ki'], tasks: ['T5.2', 'T5.3'] },
      { on: 'dmp.depart', after: 'drone.result', focus: 'auto', items: ['dmp.lidar', 'dmp.jetson'], who: 'Gesamtsystem',
        title: 'Autonome Baustelle',
        caption: 'Die Dumper planen ihre Fahrten mit der aktualisierten Karte. Im Abschluss-Hackathon gibt das Command Center die Mission vor – alle Maschinen arbeiten autonom zusammen.',
        func: 'Integration aller Teilprojekte, Verifikation gegen die Anforderungen im Systemmodell, Präsentation für die Partner',
        lv: ['pm', 'mbse', 'aut', 'rob'], tasks: ['T5.4'],
        partner: 'Abschluss-Hackathon mit allen dualen Partnern: Sie geben die Mission vor und bewerten die Lösungen.' },
    ] },
  };

  // ---------------------------------------------------------------------------
  // Duale Partner: Formen der Mitwirkung (rechte Spalte, Abschlussbild)
  // ---------------------------------------------------------------------------
  ACS.AU_PARTNER = {
    title: 'Duale Partner wirken mit',
    points: [
      ['Aufgaben aus der Praxis', 'Study Challenges und Studienarbeiten greifen Fragestellungen der Partnerunternehmen auf.'],
      ['Betreuung', 'Fachleute der Partner leiten Teilprojekte und betreuen Teams.'],
      ['Workshops', 'Mobilhydraulik, Elektrifizierung, funktionale Sicherheit.'],
      ['Komponenten & Know-how', 'Sensorik, Hydraulik und Erfahrung aus dem Serieneinsatz.'],
      ['Transfer', 'Duale Studierende tragen Ergebnisse in ihre Unternehmen und bringen Erfahrungen aus den Praxisphasen ein.'],
    ],
  };
  // Teilprojekte, die ein dualer Partner leitet (lead in js/data.js)
  ACS.isPartnerTask = (t) => t.lead && t.lead !== 'dhbw';

  // ---------------------------------------------------------------------------
  // Projektphasen: Start Mai 2027; alles vor dem Förderbeginn ist Vorarbeit
  // (duale Partner, Eigenmittel der Studiengänge), danach die geplante Förderphase
  // ---------------------------------------------------------------------------
  ACS.AU_PROJECT = {
    start: '2027-05-03', fundStart: '2028-04-01', fundEnd: '2030-03-31',
    pre: { name: 'Vorarbeit', fin: 'in Zusammenarbeit mit dualen Partnern und aus Eigenmitteln der Studiengänge' },
    fund: { name: 'Förderphase (geplant)' },
    after: { name: 'Zweite Kohorte, Evaluation & Transfer', text: 'Die nächste Kohorte durchläuft alle Ausbaustufen mit dem überarbeiteten Konzept; Auswertung, Veröffentlichung und Übertragung auf andere Studiengänge und Standorte.' },
  };
  // Die Zeitplanung folgt fest den Vorgaben aus js/data.js (lokale Änderungen aus AutoConSim gelten hier nicht)
  ACS.Plan.o = { comp: {}, task: {}, stage: {}, start: ACS.AU_PROJECT.start, budget: 0 };

  // Abschlussbild der Demo
  ACS.AU_FINALE = {
    title: 'Ein Labor – elf Lehrveranstaltungen',
    caption: 'Was in den Vorlesungen einzeln gelehrt wird, wirkt hier an einer realen Aufgabe zusammen. Studierende verschiedener Semester und Studiengänge entwickeln in Study Challenges, Hackathons und Studienarbeiten Funktionen, die aufeinander aufbauen – gemeinsam mit den dualen Partnern, die Aufgabenstellungen aus der Praxis, Fachwissen und Betreuung einbringen.',
  };
})();
