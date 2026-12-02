/* ==========================================================================
   AutoConSim – Projektdaten: Ausbaustufen, Komponenten & Kosten, Teilprojekte,
   Kompetenzen, Komponentenbeschreibungen für die 3D-Ansicht und Planungsmodell
   (Preise sind Schätzwerte netto, im Reiter „Overview“ editierbar)
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS;

  // ---------------------------------------------------------------------------
  // Ausbaustufen
  // ---------------------------------------------------------------------------
  ACS.STAGES = [
    {
      id: 0, key: 'S0', short: 'Infrastruktur', title: 'Labor-Infrastruktur & Command Center', lead: 'dhbw', sim: false,
      summary: 'Modellbaustelle in der Sandkiste, eigenes Labor-WLAN, ROS2-Grundgerüst, Referenzlokalisierung per Deckenkamera und ein erster Command-Center-Arbeitsplatz.',
      goals: ['Sandkiste 6 × 4 m mit Schüttgut (Edelsplitt 2–5 mm ≙ Schotter im Maßstab 1:12), Szenerie und Hindernissen',
        'Labor-WLAN mit festen Adressen, ROS2-Domäne, Zeitsynchronisation (Chrony/PTP)',
        'Command Center v1: Lagebild, Fahrzeugstatus, zentraler Not-Halt',
        'Ground-Truth-Lokalisierung über Deckenkameras und AprilTags für Validierung'],
      result: 'Laborbetrieb möglich, Sicherheitskonzept und Laborordnung stehen.',
    },
    {
      id: 1, key: 'S1', short: 'Teleoperation', title: 'Inbetriebnahme & Teleoperation', lead: 'dhbw', sim: true,
      summary: 'Hydraulischer Raupenbagger und Dumper (1:12) werden mit Jetson Orin Nano und Low-Level-Controller ausgerüstet und aus dem Command Center über WLAN ferngesteuert.',
      goals: ['Hydraulik in Betrieb nehmen: Pumpe, Ventilblock, Kennlinien der Proportionalventile',
        'Jetson Orin Nano + Mikrocontroller: ROS2-Treiber, Watchdog, sicherer Halt bei Verbindungsverlust',
        'Fernsteuerung mit Gamepad und Kamerastream im Command Center',
        'Simulink-Streckenmodelle (Digital Twin) von Bagger und Dumper'],
      result: 'Beide Maschinen fahren und arbeiten ferngesteuert über ROS2/WLAN.',
    },
    {
      id: 2, key: 'S2', short: 'Teilautomatisierung', title: 'Sensorik & Teilautomatisierung', lead: 'partner', sim: true,
      summary: 'Inertialsensoren (IMU) liefern die Lage von Oberwagen, Ausleger, Stiel und Löffel. Der Bagger fährt einen eingelernten Grabzyklus, der Dumper eine eingelernte Route mit Ultraschall-Notstopp.',
      goals: ['IMUs über CAN einbinden, Gelenkwinkel aus Neigungen schätzen (Sensorfusion)',
        'Gelenk- und Zylinderregelung in Simulink, Codegenerierung nach ROS2',
        'Automatisierter Grabzyklus als Zustandsautomat mit Teach-in-Positionen',
        'Dumper: Odometrie, Wegpunktfahrt, Ultraschall-Notstopp'],
      result: 'Ein Ladezyklus läuft auf eingelernten Positionen automatisch ab.',
    },
    {
      id: 3, key: 'S3', short: 'Autonomie', title: 'Autonomes Laden & Transportieren', lead: 'dhbw', sim: true,
      summary: 'Kamera und Lidar machen die Maschinen sehend: Der Bagger erkennt den Schüttguthaufen und die Parkposition des Dumpers, belädt ihn, der Dumper plant seinen Weg zum Abladepunkt und umfährt Hindernisse.',
      goals: ['Haufen- und Dumpererkennung (Kamera + Lidar, Deep Learning mit TensorRT auf dem Jetson)',
        'Lokalisierung & Kartierung (Lidar-SLAM, AMCL), Navigation mit Nav2',
        'Grabpunkt aus gemessener Oberfläche, Abwurf auf erkannte Muldenposition',
        'Pfadplanung und lokale Hindernisumfahrung mit Neuplanung'],
      result: 'Vollständige autonome Ladeschleife Bagger → Dumper → Abladepunkt.',
    },
    {
      id: 4, key: 'S4', short: 'Flotte', title: 'Flottenbetrieb & Kollisionsvermeidung', lead: 'partner', sim: true,
      summary: 'Ein zweiter Dumper und ein nicht vernetztes Fremdfahrzeug kommen hinzu. Ein Flottenmanager im Command Center vergibt Aufträge und Ladeplätze, die Fahrzeuge weichen einander aus.',
      goals: ['Zweiter Dumper, Fremdfahrzeug (Radlader) als nicht kooperativer Verkehr',
        'Vorfahrtsregeln, Reservierung von Lade-/Abladeplatz, Warteposition',
        'Kollisionsvermeidung: V2V über ROS2/DDS und Lidar für nicht vernetzte Fahrzeuge',
        'Sicherheitskonzept nach ISO 12100 / ISO 17757 (autonome Erdbaumaschinen)'],
      result: 'Mehrere Fahrzeuge arbeiten gleichzeitig ohne Kollision.',
    },
    {
      id: 5, key: 'S5', short: 'Drohne', title: 'Drohne: Kartierung & Vermessung', lead: 'other', sim: true,
      summary: 'Eine kleine Indoor-Drohne mit Kamera kartiert die Baustelle, vermisst Haufenvolumen und meldet neue Hindernisse an das Command Center – die Karte steht allen Maschinen zur Verfügung.',
      goals: ['Sicherer Indoor-Flug im Flugkäfig über der Sandkiste',
        'Orthofoto und Höhenmodell (Photogrammetrie / Visual SLAM)',
        'Volumen von Abbau- und Abladehaufen, Baufortschritt',
        'Hindernisse aus der Luft erkennen und in die Flottenkarte einspeisen'],
      result: 'Digitaler Zwilling der Baustelle mit aktueller Karte und Mengenbilanz.',
    },
  ];

  // ---------------------------------------------------------------------------
  // Komponenten und Kosten (Schätzwerte, netto). veh: wo verbaut / genutzt
  // ---------------------------------------------------------------------------
  ACS.CATS = ['Infrastruktur', 'Fahrzeug', 'Hydraulik', 'Rechner & Elektronik', 'Sensorik', 'Netzwerk', 'Software', 'Know-how'];
  ACS.VEH = { lab: 'Labor', cc: 'Command Center', exc: 'Bagger', dmp: 'Dumper', dmp2: 'Dumper 2', veh: 'Fremdfahrzeug', drone: 'Drohne', all: 'alle Fahrzeuge' };
  ACS.STATUS = [['plan', 'geplant'], ['req', 'beantragt'], ['ord', 'bestellt'], ['ok', 'vorhanden']];

  ACS.COMPONENTS = [
    // S0 – Infrastruktur
    { id: 'c-sand', stage: 0, name: 'Sandkiste 6 × 4 m (Holzrahmen, Folie, Bodenplatten)', cat: 'Infrastruktur', veh: 'lab', qty: 1, price: 2200, lead: 'dhbw' },
    { id: 'c-split', stage: 0, name: 'Schüttgut Edelsplitt 2–5 mm, 1 t Big Bag', cat: 'Infrastruktur', veh: 'lab', qty: 1, price: 250, lead: 'dhbw' },
    { id: 'c-scene', stage: 0, name: 'Szenerie & Hindernisse 1:12 (Rohre, Pylonen, Container, Paletten)', cat: 'Infrastruktur', veh: 'lab', qty: 1, price: 400, lead: 'dhbw' },
    { id: 'c-ap', stage: 0, name: 'WLAN-Access-Point Wi-Fi 6 + Switch (eigenes Labornetz)', cat: 'Netzwerk', veh: 'lab', qty: 2, price: 260, lead: 'dhbw' },
    { id: 'c-ccpc', stage: 0, name: 'Command-Center-PC (GPU, Ubuntu, ROS2, MATLAB)', cat: 'Rechner & Elektronik', veh: 'cc', qty: 1, price: 3200, lead: 'dhbw' },
    { id: 'c-mon', stage: 0, name: 'Monitore 27″ für Lagebild, Kameras, Karte', cat: 'Rechner & Elektronik', veh: 'cc', qty: 3, price: 260, lead: 'dhbw' },
    { id: 'c-ceil', stage: 0, name: 'Deckenkameras + AprilTags (Referenzlokalisierung)', cat: 'Sensorik', veh: 'lab', qty: 2, price: 650, lead: 'dhbw' },
    { id: 'c-estop', stage: 0, name: 'Funk-Not-Halt für alle Fahrzeuge', cat: 'Rechner & Elektronik', veh: 'all', qty: 1, price: 950, lead: 'partner' },
    { id: 'c-lipo', stage: 0, name: 'LiPo-Sicherheitsladeschrank & Ladegeräte', cat: 'Infrastruktur', veh: 'lab', qty: 1, price: 700, lead: 'dhbw' },
    { id: 'c-ml', stage: 0, name: 'MATLAB/Simulink inkl. ROS-, Embedded- und GPU-Coder (Campuslizenz)', cat: 'Software', veh: 'cc', qty: 1, price: 0, lead: 'dhbw' },
    { id: 'c-ros', stage: 0, name: 'ROS2 Jazzy, Nav2, Foxglove (Open Source)', cat: 'Software', veh: 'all', qty: 1, price: 0, lead: 'dhbw' },
    // S1 – Inbetriebnahme & Teleoperation
    { id: 'c-exc', stage: 1, name: 'Hydraulik-Raupenbagger 1:12, Geometrie angelehnt an einen Serienbagger der 22-t-Klasse (Pumpe, Ventilblock, Drehwerk, Fahrmotoren)', cat: 'Fahrzeug', veh: 'exc', qty: 1, price: 6500, lead: 'dhbw' },
    { id: 'c-dmp', stage: 1, name: 'Knickgelenkter Hydraulik-Dumper 1:12, angelehnt an einen Serien-Dumper der 9-t-Klasse (Mulde hinten)', cat: 'Fahrzeug', veh: 'dmp', qty: 1, price: 3800, lead: 'dhbw' },
    { id: 'c-valve', stage: 1, name: 'Proportionalventile & Ventiltreiber (Nachrüstung, Kennlinien)', cat: 'Hydraulik', veh: 'all', qty: 2, price: 420, lead: 'partner' },
    { id: 'c-jet', stage: 1, name: 'NVIDIA Jetson Orin Nano Super Dev Kit 8 GB + NVMe', cat: 'Rechner & Elektronik', veh: 'all', qty: 2, price: 320, lead: 'dhbw' },
    { id: 'c-mcu', stage: 1, name: 'Low-Level-Controller (Mikrocontroller, PWM, Watchdog, micro-ROS)', cat: 'Rechner & Elektronik', veh: 'all', qty: 2, price: 90, lead: 'dhbw' },
    { id: 'c-can', stage: 1, name: 'CAN-Interface (USB-CAN bzw. Transceiver-Board)', cat: 'Rechner & Elektronik', veh: 'all', qty: 2, price: 220, lead: 'dhbw' },
    { id: 'c-pwr', stage: 1, name: 'Akkus + BMS, DC/DC-Wandler, Verkabelung', cat: 'Rechner & Elektronik', veh: 'all', qty: 2, price: 220, lead: 'dhbw' },
    { id: 'c-pad', stage: 1, name: 'Gamepads / Joysticks für das Command Center', cat: 'Rechner & Elektronik', veh: 'cc', qty: 2, price: 70, lead: 'dhbw' },
    { id: 'c-ws1', stage: 1, name: 'Workshop Mobilhydraulik & Elektrifizierung (duale Partner)', cat: 'Know-how', veh: 'all', qty: 1, price: 0, lead: 'partner' },
    // S2 – Sensorik & Teilautomatisierung
    { id: 'c-imu', stage: 2, name: 'Inertialsensor IMU (Oberwagen, Ausleger, Stiel, Löffel, Dumper)', cat: 'Sensorik', veh: 'all', qty: 5, price: 380, lead: 'partner' },
    { id: 'c-swenc', stage: 2, name: 'Drehgeber Oberwagen (Drehwinkel)', cat: 'Sensorik', veh: 'exc', qty: 1, price: 90, lead: 'dhbw' },
    { id: 'c-press', stage: 2, name: 'Drucksensoren Zylinder (Last, Füllgrad)', cat: 'Sensorik', veh: 'exc', qty: 2, price: 140, lead: 'partner' },
    { id: 'c-uss', stage: 2, name: 'Ultraschallsensoren (6 je Dumper)', cat: 'Sensorik', veh: 'dmp', qty: 6, price: 35, lead: 'dhbw' },
    { id: 'c-wenc', stage: 2, name: 'Radencoder Dumper (Odometrie)', cat: 'Sensorik', veh: 'dmp', qty: 2, price: 45, lead: 'dhbw' },
    // S3 – Autonomes Laden & Transportieren
    { id: 'c-lidx', stage: 3, name: '3D-Lidar 360° am Bagger', cat: 'Sensorik', veh: 'exc', qty: 1, price: 780, lead: 'dhbw' },
    { id: 'c-lidd', stage: 3, name: '2D-Lidar 360° am Dumper', cat: 'Sensorik', veh: 'dmp', qty: 1, price: 420, lead: 'dhbw' },
    { id: 'c-rgbd', stage: 3, name: 'RGB-D-Stereokamera am Bagger', cat: 'Sensorik', veh: 'exc', qty: 1, price: 450, lead: 'dhbw' },
    { id: 'c-camd', stage: 3, name: 'Weitwinkelkamera (CSI) am Dumper', cat: 'Sensorik', veh: 'dmp', qty: 1, price: 80, lead: 'dhbw' },
    { id: 'c-tags', stage: 3, name: 'Marker für Lade-/Abladeplatz, Kalibriertafeln', cat: 'Infrastruktur', veh: 'lab', qty: 1, price: 60, lead: 'dhbw' },
    // S4 – Flottenbetrieb
    { id: 'c-dmp2', stage: 4, name: 'Zweiter Hydraulik-Dumper 1:12', cat: 'Fahrzeug', veh: 'dmp2', qty: 1, price: 3800, lead: 'dhbw' },
    { id: 'c-kit2', stage: 4, name: 'Ausrüstung Dumper 2 (Jetson, IMU, Lidar, Kamera, USS, Elektronik)', cat: 'Rechner & Elektronik', veh: 'dmp2', qty: 1, price: 2300, lead: 'partner' },
    { id: 'c-veh', stage: 4, name: 'Fremdfahrzeug: Radlader 1:12 (nicht vernetzt)', cat: 'Fahrzeug', veh: 'veh', qty: 1, price: 2600, lead: 'other' },
    { id: 'c-net2', stage: 4, name: 'WLAN-Erweiterung, QoS, PTP-fähiger Switch', cat: 'Netzwerk', veh: 'lab', qty: 1, price: 350, lead: 'dhbw' },
    { id: 'c-ws4', stage: 4, name: 'Workshop Funktionale Sicherheit autonomer Maschinen (duale Partner)', cat: 'Know-how', veh: 'all', qty: 1, price: 0, lead: 'partner' },
    // S5 – Drohne
    { id: 'c-drone', stage: 5, name: 'Indoor-Drohne mit Kamera & ROS2-Schnittstelle', cat: 'Fahrzeug', veh: 'drone', qty: 1, price: 3500, lead: 'other' },
    { id: 'c-net', stage: 5, name: 'Flugkäfig / Schutznetz über der Sandkiste', cat: 'Infrastruktur', veh: 'lab', qty: 1, price: 1600, lead: 'dhbw' },
    { id: 'c-dacc', stage: 5, name: 'Ersatzakkus, Propeller, Landeplattform', cat: 'Infrastruktur', veh: 'drone', qty: 1, price: 450, lead: 'other' },
    { id: 'c-photo', stage: 5, name: 'Photogrammetrie / Visual SLAM (Open Source)', cat: 'Software', veh: 'cc', qty: 1, price: 0, lead: 'dhbw' },
  ];

  // ---------------------------------------------------------------------------
  // Teilprojekte (Study Challenges, Hackathons, Studien-/Projektarbeiten, Beschaffung)
  // weeks: Dauer in Wochen, deps: Vorgänger (bestimmt die abgeleitete Timeline)
  // ---------------------------------------------------------------------------
  ACS.TASK_TYPES = { SC: 'Study Challenge', HK: 'Hackathon', SA: 'Studienarbeit', PR: 'Projekt', BE: 'Beschaffung' };
  ACS.TASKS = [
    { id: 'B0', stage: 0, type: 'BE', title: 'Beschaffung Infrastruktur', weeks: 6, deps: [], lead: 'dhbw', comp: ['Beschaffung'], desc: 'Sandkiste, Netzwerk, Command-Center-PC, Deckenkameras.' },
    { id: 'T0.1', stage: 0, type: 'PR', title: 'Aufbau Sandkiste & Modellbaustelle', weeks: 4, deps: ['B0'], lead: 'dhbw', comp: ['Konstruktion', 'Werkstatt', 'Arbeitssicherheit'], desc: 'Rahmen, Schüttgut, Szenerie, Laborordnung und Sicherheitsbereich.' },
    { id: 'T0.2', stage: 0, type: 'SC', title: 'Labornetz, ROS2-Grundgerüst & Zeitsynchronisation', weeks: 6, deps: ['B0'], lead: 'dhbw', comp: ['Linux', 'Netzwerktechnik', 'ROS2'], desc: 'WLAN mit QoS, ROS2-Domäne, Namenskonventionen, Chrony/PTP, Logging mit rosbag.' },
    { id: 'T0.3', stage: 0, type: 'SC', title: 'Command Center v1: Lagebild & Not-Halt', weeks: 8, deps: ['T0.2'], lead: 'dhbw', comp: ['UI/Web', 'ROS2', 'Safety'], desc: 'Dashboard (Foxglove/Web), Karte, Fahrzeugstatus, zentraler Not-Halt.' },
    { id: 'T0.4', stage: 0, type: 'SA', title: 'Referenzlokalisierung per Deckenkamera', weeks: 8, deps: ['T0.1'], lead: 'dhbw', comp: ['Bildverarbeitung', 'Kalibrierung'], desc: 'AprilTags auf den Fahrzeugen, Kamerakalibrierung, Ground Truth als ROS2-Topic.' },

    { id: 'B1', stage: 1, type: 'BE', title: 'Beschaffung Bagger, Dumper, Jetson, Elektronik', weeks: 10, deps: [], lead: 'dhbw', comp: ['Beschaffung'], desc: 'Längere Lieferzeit der Hydraulikmodelle einplanen.' },
    { id: 'T1.1', stage: 1, type: 'SC', title: 'Inbetriebnahme Hydraulik von Bagger & Dumper', weeks: 4, deps: ['B1', 'T0.1'], lead: 'partner', comp: ['Mobilhydraulik', 'Messtechnik'], desc: 'Pumpe, Druckbegrenzung, Ventilkennlinien, Totzonen, Leckage – mit Unterstützung der dualen Partner.' },
    { id: 'T1.2', stage: 1, type: 'SC', title: 'Jetson + Low-Level-Controller: ROS2-Treiber & Watchdog', weeks: 6, deps: ['B1', 'T0.2'], lead: 'dhbw', comp: ['Embedded C/C++', 'ROS2', 'Elektronik'], desc: 'micro-ROS auf dem Mikrocontroller, PWM für Ventile und Fahrantriebe, sicherer Halt bei Verbindungsverlust.' },
    { id: 'T1.3', stage: 1, type: 'HK', title: 'Hackathon „Fernsteuerung über WLAN“', weeks: 1, deps: ['T1.1', 'T1.2', 'T0.3'], lead: 'dhbw', comp: ['ROS2', 'Teamarbeit'], desc: 'Teleoperation mit Gamepad, Kamerastream im Command Center, Latenzmessung.' },
    { id: 'T1.4', stage: 1, type: 'SA', title: 'Simulink-Streckenmodelle & Digital Twin', weeks: 10, deps: ['B1'], lead: 'dhbw', comp: ['Modellbildung', 'Simulink', 'Hydraulik'], desc: 'Kinematik, Zylinder- und Ventildynamik, Fahrdynamik; Parameteridentifikation an den Modellen.' },

    { id: 'B2', stage: 2, type: 'BE', title: 'Beschaffung IMUs, Drehgeber, Ultraschall', weeks: 6, deps: ['T1.1'], lead: 'partner', comp: ['Beschaffung'], desc: 'Inertialsensoren (IMU) über die dualen Partner.' },
    { id: 'T2.1', stage: 2, type: 'SC', title: 'Lageschätzung mit IMUs über CAN', weeks: 6, deps: ['B2', 'T1.2'], lead: 'partner', comp: ['CAN/J1939', 'Sensorfusion', 'Kinematik'], desc: 'Gelenkwinkel aus Neigungen und Drehraten, Kalman-Filter, Kalibrierung.' },
    { id: 'T2.2', stage: 2, type: 'SC', title: 'Gelenk- & Zylinderregelung, Codegenerierung', weeks: 8, deps: ['T2.1', 'T1.4'], lead: 'dhbw', comp: ['Regelungstechnik', 'Simulink', 'Codegenerierung'], desc: 'Modellbasierter Reglerentwurf, Volumenstrombegrenzung, ROS2-Knoten aus Simulink.' },
    { id: 'T2.3', stage: 2, type: 'HK', title: 'Hackathon „Automatischer Grabzyklus“', weeks: 1, deps: ['T2.2'], lead: 'dhbw', comp: ['Zustandsautomaten', 'Teamarbeit'], desc: 'Teach-in von Grab- und Abwurfposition, Zyklus als Zustandsautomat.' },
    { id: 'T2.4', stage: 2, type: 'SC', title: 'Dumper: Odometrie, Wegpunktfahrt, Ultraschall-Notstopp', weeks: 6, deps: ['B2', 'T1.2'], lead: 'dhbw', comp: ['Fahrdynamik', 'Pfadfolgeregelung', 'Sensorik'], desc: 'Radodometrie + IMU, Pure Pursuit auf eingelernter Route, Notstopp über Ultraschall.' },

    { id: 'B3', stage: 3, type: 'BE', title: 'Beschaffung Lidar & Kameras', weeks: 6, deps: ['T2.1'], lead: 'dhbw', comp: ['Beschaffung'], desc: '' },
    { id: 'T3.1', stage: 3, type: 'SC', title: 'Haufen- & Dumpererkennung (Kamera + Lidar)', weeks: 10, deps: ['B3'], lead: 'dhbw', comp: ['Deep Learning', 'Punktwolken', 'TensorRT'], desc: 'Datensatz aufnehmen und labeln, Detektor trainieren, Volumen- und Posenschätzung.' },
    { id: 'T3.2', stage: 3, type: 'SC', title: 'Lokalisierung & Kartierung (Lidar-SLAM, Nav2)', weeks: 8, deps: ['B3', 'T2.4', 'T0.4'], lead: 'dhbw', comp: ['SLAM', 'Nav2', 'Sensorfusion'], desc: 'Karte der Baustelle, AMCL, Abgleich mit Ground Truth.' },
    { id: 'T3.3', stage: 3, type: 'SA', title: 'Grabpunkt-/Abwurfplanung & autonomes Beladen', weeks: 10, deps: ['T3.1', 'T2.3'], lead: 'partner', comp: ['Bahnplanung', 'Regelungstechnik'], desc: 'Grabpunkt aus Oberflächenmodell, Abwurf auf erkannte Mulde, Füllgradschätzung.' },
    { id: 'T3.4', stage: 3, type: 'SC', title: 'Pfadplanung & Hindernisumfahrung Dumper', weeks: 8, deps: ['T3.2'], lead: 'dhbw', comp: ['Bahnplanung', 'Nav2', 'Behavior Trees'], desc: 'Globaler Planer (Hybrid-A*), lokaler Planer, Neuplanung bei neuen Hindernissen.' },
    { id: 'T3.5', stage: 3, type: 'HK', title: 'Hackathon „Erste autonome Ladeschleife“', weeks: 1, deps: ['T3.3', 'T3.4'], lead: 'dhbw', comp: ['Systemintegration', 'Teamarbeit'], desc: 'Bagger erkennt, belädt, Dumper fährt autonom ab – und wieder zurück.' },

    { id: 'B4', stage: 4, type: 'BE', title: 'Beschaffung Dumper 2 & Fremdfahrzeug', weeks: 10, deps: ['T3.3'], lead: 'other', comp: ['Beschaffung'], desc: '' },
    { id: 'T4.1', stage: 4, type: 'HK', title: 'Hackathon „Inbetriebnahme Dumper 2“', weeks: 1, deps: ['B4', 'T3.5'], lead: 'dhbw', comp: ['Systemintegration'], desc: 'Software-Stack von Dumper 1 übertragen, Parametrierung, Namensräume.' },
    { id: 'T4.2', stage: 4, type: 'SC', title: 'Kollisionsvermeidung & Vorfahrtsregeln (V2V)', weeks: 8, deps: ['T4.1'], lead: 'partner', comp: ['Multi-Agenten', 'DDS/QoS', 'Prädiktion'], desc: 'Absichten über ROS2 teilen, Konfliktzonen, Vorfahrt, Ausweichen nicht vernetzter Fahrzeuge.' },
    { id: 'T4.3', stage: 4, type: 'SC', title: 'Missions- & Flottenmanagement im Command Center', weeks: 8, deps: ['T4.1'], lead: 'dhbw', comp: ['Optimierung', 'UI/Web', 'ROS2'], desc: 'Auftragsvergabe, Reservierung von Lade-/Abladeplatz, Warteschlange, Eingriffe.' },
    { id: 'T4.4', stage: 4, type: 'SA', title: 'Sicherheitskonzept autonome Baustelle', weeks: 8, deps: ['T3.5'], lead: 'partner', comp: ['Funktionale Sicherheit', 'Normen'], desc: 'Risikobeurteilung (ISO 12100), ISO 17757, ISO 13849, Notfallstrategien.' },

    { id: 'B5', stage: 5, type: 'BE', title: 'Beschaffung Drohne & Flugkäfig', weeks: 8, deps: ['T4.1'], lead: 'other', comp: ['Beschaffung'], desc: '' },
    { id: 'T5.1', stage: 5, type: 'SC', title: 'Drohne: Inbetriebnahme & sicherer Indoor-Flug', weeks: 6, deps: ['B5'], lead: 'other', comp: ['Flugrobotik', 'Safety'], desc: 'Flugkäfig, Geofence, Start/Landung auf Plattform, ROS2-Anbindung.' },
    { id: 'T5.2', stage: 5, type: 'SC', title: 'Kartierung: Orthofoto & Höhenmodell', weeks: 8, deps: ['T5.1'], lead: 'dhbw', comp: ['Photogrammetrie', '3D-Rekonstruktion'], desc: 'Flugplanung (Mäander), Bildverband, Höhenmodell, Übergabe als Karte an Nav2.' },
    { id: 'T5.3', stage: 5, type: 'SA', title: 'Volumenmessung & Baufortschritt', weeks: 8, deps: ['T5.2'], lead: 'dhbw', comp: ['Vermessung', 'Datenanalyse'], desc: 'Haufenvolumen, Mengenbilanz, Vergleich mit Füllgradschätzung des Baggers.' },
    { id: 'T5.4', stage: 5, type: 'HK', title: 'Abschluss-Hackathon „Autonome Baustelle“', weeks: 1, deps: ['T5.3', 'T4.2', 'T4.3'], lead: 'dhbw', comp: ['Systemintegration', 'Präsentation'], desc: 'Gesamtszenario mit Missionsvorgabe aus dem Command Center, Demo für Partner.' },
  ];

  // Benötigte Kompetenzen je Ausbaustufe (Fachgebiet → Inhalte)
  ACS.COMPETENCES = {
    0: [['Konstruktion & Werkstatt', 'Sandkiste, Halterungen, Laborausstattung'], ['Netzwerktechnik', 'WLAN, VLAN, QoS, Zeitsynchronisation'], ['Linux & ROS2', 'Ubuntu, Colcon, Launch, rosbag'], ['UI-Entwicklung', 'Dashboard, Visualisierung (Foxglove, Web)'], ['Arbeitssicherheit', 'Laborordnung, Not-Halt-Konzept, LiPo-Handling']],
    1: [['Mobilhydraulik', 'Pumpe, Ventile, Zylinder, Drehwerk, Kennlinien'], ['Elektronik', 'Leistungselektronik, Ventiltreiber, Energieversorgung'], ['Embedded Software', 'C/C++, micro-ROS, Echtzeit, Watchdog'], ['ROS2', 'Knoten, Topics, QoS, Teleoperation'], ['Modellbildung & Simulation', 'Simulink/Simscape, Parameteridentifikation']],
    2: [['Sensorik & Messtechnik', 'IMU, Drehgeber, Ultraschall, Drucksensoren'], ['Feldbusse', 'CAN, SAE J1939 / CANopen'], ['Sensorfusion', 'Kalman-Filter, Lageschätzung'], ['Kinematik', 'Vorwärts-/Rückwärtskinematik Bagger'], ['Regelungstechnik', 'Gelenk- und Zylinderregelung, Volumenstrombegrenzung'], ['Modellbasierte Entwicklung', 'Simulink → ROS2, Codegenerierung, HIL']],
    3: [['Bildverarbeitung & KI', 'Objekterkennung, Segmentierung, TensorRT'], ['Punktwolken', 'Lidar, Oberflächenmodell, Volumen'], ['Lokalisierung & SLAM', 'AMCL, Lidar-SLAM, Kartenformate'], ['Bahnplanung', 'A*/Hybrid-A*, Pure Pursuit, Nav2'], ['Ablaufsteuerung', 'Zustandsautomaten, Behavior Trees']],
    4: [['Multi-Agenten-Systeme', 'Koordination, Reservierung, Prioritäten'], ['Kommunikation', 'DDS, QoS, Latenz, Ausfallverhalten'], ['Kollisionsvermeidung', 'Prädiktion, Velocity Obstacles, Vorfahrt'], ['Funktionale Sicherheit', 'ISO 12100, ISO 13849, ISO 17757'], ['Optimierung', 'Auftragsvergabe, Taktzeit, Auslastung']],
    5: [['Flugrobotik', 'Flugregelung, Geofence, Indoor-Flug'], ['Photogrammetrie', 'Bildverband, Orthofoto, Höhenmodell'], ['Vermessung', 'Volumenberechnung, Genauigkeit, Passpunkte'], ['Datenmanagement', 'Kartenaktualisierung, Digitaler Zwilling']],
  };

  // ---------------------------------------------------------------------------
  // Komponenten in der 3D-Szene (Hervorhebung und Erklärung während eines Freeze)
  // ---------------------------------------------------------------------------
  ACS.COMP3D = {
    'exc.hyd': { stage: 1, veh: 'exc', name: 'Hydraulikpumpe & Ventilblock', text: 'Elektrisch angetriebene Pumpe, Proportionalventile je Funktion. Der Volumenstrom wird bei gleichzeitigen Bewegungen auf die Pumpenleistung begrenzt.' },
    'exc.cyl': { stage: 1, veh: 'exc', name: 'Hydraulikzylinder', text: 'Zwei Auslegerzylinder, Stielzylinder und Löffelzylinder mit Umlenkhebel – Gelenkgeschwindigkeit folgt dem Ventilstrom, begrenzt durch die Pumpe.' },
    'exc.swing': { stage: 1, veh: 'exc', name: 'Drehwerk', text: 'Hydraulischer Drehantrieb des Oberwagens; in Stufe 2 mit Drehgeber für den Drehwinkel.' },
    'exc.tracks': { stage: 1, veh: 'exc', name: 'Raupenfahrwerk', text: 'Zwei hydraulische Fahrmotoren, Lenkung über Geschwindigkeitsdifferenz der Ketten.' },
    'exc.jetson': { stage: 1, veh: 'exc', name: 'NVIDIA Jetson Orin Nano', text: 'ROS2-Knoten aus Simulink und Python/C++: Zustandsschätzung, Regelung, Wahrnehmung, Kommunikation.' },
    'exc.mcu': { stage: 1, veh: 'exc', name: 'Low-Level-Controller', text: 'Mikrocontroller mit micro-ROS: PWM für Ventile, Watchdog – bei Verbindungsverlust gehen alle Ventile in Mittelstellung.' },
    'exc.wifi': { stage: 1, veh: 'exc', name: 'WLAN', text: 'ROS2/DDS über das Labor-WLAN zum Command Center; Kamerastream komprimiert.' },
    'exc.imu': { stage: 2, veh: 'exc', name: 'Inertialsensoren (IMU)', text: 'IMUs an Oberwagen, Ausleger, Stiel und Löffelumlenkung: Neigung und Drehrate über CAN → Gelenkwinkel per Sensorfusion.' },
    'exc.enc': { stage: 2, veh: 'exc', name: 'Drehgeber', text: 'Absoluter Drehwinkel des Oberwagens gegenüber dem Unterwagen.' },
    'exc.cam': { stage: 3, veh: 'exc', name: 'RGB-D-Stereokamera', text: 'Erkennt Schüttguthaufen und Dumpermulde (Deep Learning auf dem Jetson, TensorRT).' },
    'exc.lidar': { stage: 3, veh: 'exc', name: '3D-Lidar', text: 'Oberflächenmodell des Haufens → Grabpunkt und Volumen; Lage der Mulde für den Abwurf.' },
    'dmp.drive': { stage: 1, veh: 'dmp', name: 'Fahrantrieb & Knicklenkung', text: 'Allradantrieb, Lenkung über zwei Zylinder am Knickgelenk zwischen Vorder- und Hinterwagen.' },
    'dmp.hyd': { stage: 1, veh: 'dmp', name: 'Kippzylinder', text: 'Mulde hinten: Der Dumper setzt rückwärts an den Abladehaufen und kippt nach hinten ab.' },
    'dmp.jetson': { stage: 1, veh: 'dmp', name: 'NVIDIA Jetson Orin Nano', text: 'Navigation (Nav2), Lokalisierung, Kollisionsvermeidung, Kommunikation mit Bagger und Command Center.' },
    'dmp.wifi': { stage: 1, veh: 'dmp', name: 'WLAN', text: 'Missionsaufträge, Status und Absichten (geplanter Pfad) über ROS2/DDS.' },
    'dmp.imu': { stage: 2, veh: 'dmp', name: 'Inertialsensor (IMU)', text: 'Gierrate und Neigung für die Odometrie; erkennt Schräglage beim Kippen.' },
    'dmp.uss': { stage: 2, veh: 'dmp', name: 'Ultraschallsensoren', text: 'Sechs Sensoren vorn und hinten: Nahbereichsüberwachung, Notstopp unter 25 cm.' },
    'dmp.enc': { stage: 2, veh: 'dmp', name: 'Radencoder', text: 'Wegmessung an den Rädern für die Odometrie.' },
    'dmp.lidar': { stage: 3, veh: 'dmp', name: '2D-Lidar 360°', text: 'Lokalisierung in der Karte und Erkennung unbekannter Hindernisse → Neuplanung des Pfads.' },
    'dmp.cam': { stage: 3, veh: 'dmp', name: 'Weitwinkelkamera', text: 'Marker an Lade- und Abladeplatz, Objektklassifikation (Fahrzeug, Hindernis).' },
    'veh.body': { stage: 4, veh: 'veh', name: 'Fremdfahrzeug (Radlader)', text: 'Knickgelenkter Radlader, Hubgerüst nach CAD-Daten (Hubarm, Kipphebel, Pendelstütze, Schaufel – P-Kinematik). Nicht vernetzt, fährt ferngesteuert eine eigene Runde – die autonomen Dumper erkennen ihn nur per Lidar und Ultraschall.' },
    'drone.cam': { stage: 5, veh: 'drone', name: 'Drohnenkamera (Gimbal)', text: 'Nadir-Bilder im Mäanderflug → Orthofoto und Höhenmodell der Baustelle.' },
    'drone.fc': { stage: 5, veh: 'drone', name: 'Flugregler & Companion Computer', text: 'Position über Visual-Inertial-Odometrie, ROS2-Schnittstelle zum Command Center, Geofence.' },
    'lab.ap': { stage: 0, veh: 'lab', name: 'WLAN-Access-Point', text: 'Eigenes Labornetz (Wi-Fi 6), feste Adressen, eine ROS2-Domäne für alle Maschinen.' },
    'lab.cc': { stage: 0, veh: 'cc', name: 'Command Center', text: 'Missionsvorgabe, Lagebild, Kamerabilder, Flottenmanager und Not-Halt – Eingriff jederzeit möglich.' },
    'lab.ceil': { stage: 0, veh: 'lab', name: 'Deckenkameras', text: 'AprilTag-Referenzlokalisierung aller Fahrzeuge als Ground Truth für die Validierung.' },
    'lab.pile': { stage: 0, veh: 'lab', name: 'Schüttguthaufen (Split)', text: 'Edelsplitt 2–5 mm – entspricht im Maßstab 1:12 grobem Schotter.' },
  };

  // Demo-Drehbuch je Ausbaustufe: bei Ereignissen der Simulation wird eingefroren und erklärt
  ACS.DEMO = {
    1: { title: 'Stufe 1 – Teleoperation über WLAN', freezes: [
      { on: 'demo.start', focus: 'cc', items: ['lab.cc', 'lab.ap'], caption: 'Bediener im Command Center steuern Bagger und Dumper per Gamepad über das Labor-WLAN.' },
      { on: 'exc.dig', focus: 'exc', items: ['exc.hyd', 'exc.cyl', 'exc.jetson', 'exc.mcu'], caption: 'Grabbewegung: Ventilbefehle über ROS2 → Mikrocontroller → Proportionalventile → Zylinder.' },
      { on: 'dmp.depart', focus: 'd1', items: ['dmp.drive', 'dmp.jetson', 'dmp.wifi'], caption: 'Der beladene Dumper wird ferngesteuert zum Abladepunkt gefahren.' },
      { on: 'dmp.dump', focus: 'd1', items: ['dmp.hyd'], caption: 'Abladen mit der hydraulischen Frontkippmulde.' },
    ] },
    2: { title: 'Stufe 2 – Sensorik & Teilautomatisierung', freezes: [
      { on: 'exc.cycle', focus: 'exc', items: ['exc.imu', 'exc.enc'], caption: 'Vier IMUs und ein Drehgeber liefern die Gelenkwinkel – Basis für den automatischen Grabzyklus auf eingelernten Positionen.' },
      { on: 'dmp.depart', focus: 'd1', items: ['dmp.imu', 'dmp.enc', 'dmp.uss'], caption: 'Der Dumper folgt einer eingelernten Route (Odometrie aus Radencodern + IMU).' },
      { on: 'dmp.ussstop', focus: 'd1', items: ['dmp.uss'], caption: 'Ultraschall-Notstopp: Hindernis auf der Route – der Dumper hält an und wartet (keine Umfahrung in Stufe 2).' },
    ] },
    3: { title: 'Stufe 3 – Autonomes Laden & Transportieren', freezes: [
      { on: 'exc.detect', focus: 'exc', items: ['exc.cam', 'exc.lidar', 'lab.pile'], caption: 'Bagger erkennt den Haufen: Oberflächenmodell aus dem Lidar → Grabpunkt und Restvolumen.' },
      { on: 'dmp.arrive', focus: 'exc', items: ['exc.cam', 'dmp.cam'], caption: 'Parkposition des Dumpers wird erkannt – Abwurf auf die tatsächliche Muldenlage.' },
      { on: 'dmp.replan', focus: 'd1', items: ['dmp.lidar', 'dmp.jetson'], caption: 'Unbekanntes Hindernis im Lidar → Karte aktualisiert, Pfad neu geplant und umfahren.' },
    ] },
    4: { title: 'Stufe 4 – Flottenbetrieb & Kollisionsvermeidung', freezes: [
      { on: 'demo.start', focus: 'overview', items: ['lab.cc', 'dmp.wifi', 'veh.body'], caption: 'Flottenmanager vergibt Aufträge und Ladeplatz; der Radlader ist nicht vernetzt.' },
      { on: 'fleet.queue', focus: 'd2', items: ['dmp.wifi', 'dmp.jetson'], caption: 'Ladeplatz belegt: Dumper 2 wartet auf der Warteposition, bis der Platz freigegeben wird.' },
      { on: 'fleet.yield', focus: 'auto', items: ['dmp.lidar', 'dmp.uss', 'dmp.wifi'], caption: 'Konflikt erkannt: Fahrzeug im Fahrkorridor – Vorfahrt gewähren bzw. ausweichen.' },
    ] },
    5: { title: 'Stufe 5 – Drohne: Kartierung & Vermessung', freezes: [
      { on: 'drone.takeoff', focus: 'drone', items: ['drone.fc', 'drone.cam'], caption: 'Die Drohne startet zum Vermessungsflug im Mäandermuster.' },
      { on: 'drone.result', focus: 'overview', items: ['lab.cc', 'lab.pile'], caption: 'Höhenmodell fertig: Haufenvolumen, Abladevolumen und neu erkannte Hindernisse gehen an alle Maschinen.' },
      { on: 'dmp.replan', focus: 'd1', items: ['dmp.lidar', 'dmp.jetson'], caption: 'Die Dumper planen mit der aktualisierten Karte.' },
    ] },
  };

  // ---------------------------------------------------------------------------
  // Planungsmodell: Vorgaben + Änderungen des Nutzers (Browser-Speicher, Export/Import)
  // ---------------------------------------------------------------------------
  const DEFAULT_START = '2027-05-03'; // Projektstart Mai 2027
  const Plan = (ACS.Plan = {
    o: null, // Änderungen
    load() {
      this.o = ACS.store.get('plan', null) || {};
      this.o.comp = this.o.comp || {}; this.o.task = this.o.task || {}; this.o.stage = this.o.stage || {};
      if (!this.o.start) this.o.start = DEFAULT_START;
      if (this.o.budget == null) this.o.budget = 45000;
      // ältere Speicherstände: unbekannte Lead-Kennung → duale Partner
      ['comp', 'task', 'stage'].forEach((k) => Object.values(this.o[k]).forEach((v) => { if (v.lead && !ACS.LEADS.some((l) => l.id === v.lead)) v.lead = 'partner'; }));
    },
    save() { ACS.store.set('plan', this.o); ACS.bus.emit('plan'); },
    reset() { this.o = null; ACS.store.del('plan'); this.load(); ACS.bus.emit('plan'); },
    comp(c) { return Object.assign({}, c, this.o.comp[c.id] || {}, { status: (this.o.comp[c.id] || {}).status || 'plan' }); },
    comps(stage) { return ACS.COMPONENTS.filter((c) => stage == null || c.stage === stage).map((c) => this.comp(c)); },
    setComp(id, k, v) { (this.o.comp[id] = this.o.comp[id] || {})[k] = v; this.save(); },
    task(t) { return Object.assign({}, t, this.o.task[t.id] || {}); },
    tasks(stage) { return ACS.TASKS.filter((t) => stage == null || t.stage === stage).map((t) => this.task(t)); },
    setTask(id, k, v) { (this.o.task[id] = this.o.task[id] || {})[k] = v; this.save(); },
    stageLead(s) { return (this.o.stage[s] && this.o.stage[s].lead) || ACS.STAGES[s].lead; },
    setStageLead(s, v) { (this.o.stage[s] = this.o.stage[s] || {}).lead = v; this.save(); },
    setStart(v) { this.o.start = v; this.save(); },
    setBudget(v) { this.o.budget = v; this.save(); },
    cost(c) { return (Number(c.qty) || 0) * (Number(c.price) || 0); },
    stageCost(s) { return this.comps(s).reduce((a, c) => a + this.cost(c), 0); },
    // Kosten je Stufe und Partner
    costMatrix() {
      return ACS.STAGES.map((st) => {
        const r = { stage: st.id, total: 0 };
        ACS.LEADS.forEach((l) => (r[l.id] = 0));
        this.comps(st.id).forEach((c) => { const k = this.cost(c); r[c.lead] += k; r.total += k; });
        return r;
      });
    },
    // Abgeleitete Timeline: frühester Start aus den Vorgängern (kritischer Pfad)
    schedule() {
      const start = ACS.parseDate(this.o.start), res = {}, tasks = this.tasks();
      const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
      const calc = (id, guard = 0) => {
        if (res[id]) return res[id];
        const t = byId[id]; if (!t || guard > 60) return { end: start };
        let s = start;
        t.deps.forEach((d) => { const e = calc(d, guard + 1).end; if (e > s) s = e; });
        const end = ACS.addDays(s, Math.max(1, Math.round((Number(t.weeks) || 1) * 7)));
        return (res[id] = { id, start: s, end, task: t });
      };
      tasks.forEach((t) => calc(t.id));
      const stages = ACS.STAGES.map((st) => {
        const r = tasks.filter((t) => t.stage === st.id).map((t) => res[t.id]);
        return { stage: st.id, start: new Date(Math.min(...r.map((x) => x.start))), end: new Date(Math.max(...r.map((x) => x.end))) };
      });
      // Kritischer Pfad: rückwärts vom spätesten Ende
      const last = Object.values(res).reduce((a, b) => (b.end > a.end ? b : a));
      const crit = new Set();
      const mark = (r) => { crit.add(r.id); r.task.deps.map((d) => res[d]).filter((p) => p && +p.end === +r.start).forEach(mark); };
      mark(last);
      return { start, end: last.end, tasks: res, stages, crit };
    },
    // Kosten je Kalenderjahr (fällig zum Beginn der Beschaffung der jeweiligen Stufe)
    costPerYear() {
      const sch = this.schedule(), out = {};
      ACS.STAGES.forEach((st) => {
        const b = sch.tasks['B' + st.id]; const y = (b ? b.start : sch.stages[st.id].start).getFullYear();
        out[y] = (out[y] || 0) + this.stageCost(st.id);
      });
      return out;
    },
    exportJSON() { return JSON.stringify({ app: 'AutoConSim', version: ACS.VERSION, saved: new Date().toISOString(), plan: this.o }, null, 2); },
    importJSON(txt) {
      const d = JSON.parse(txt); if (!d.plan) throw new Error('Keine Planungsdaten');
      this.o = d.plan; this.save(); this.load();
    },
    exportCSV() {
      const rows = [['Stufe', 'Komponente', 'Kategorie', 'Einsatz', 'Menge', 'Einzelpreis EUR', 'Summe EUR', 'Lead', 'Status']];
      this.comps().forEach((c) => rows.push([ACS.STAGES[c.stage].key, c.name, c.cat, ACS.VEH[c.veh], c.qty, c.price, this.cost(c), ACS.leadName(c.lead), (ACS.STATUS.find((s) => s[0] === c.status) || [])[1]]));
      return '﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    },
  });
  Plan.load();
})();
