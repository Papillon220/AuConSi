/* ==========================================================================
   AutoConSim – Reiter „Simulation“: 3D-Baustelle, Command Center,
   Teleoperation, Karte, Kennzahlen und Demo-Modus mit Freeze & Erklärungen
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS, esc = ACS.esc, $ = ACS.$;
  const VEH_OF = (comp, ctx) => {
    const pre = comp.split('.')[0];
    if (pre === 'dmp') return ctx && /^d\d/.test(ctx) ? ctx : 'd1';
    if (pre === 'drone') return 'drone';
    return pre === 'lab' ? 'lab' : pre;
  };

  let stage = ACS.store.get('sim-stage', 3);
  let sim = null, scene = null, active = false, paused = false, speed = 1;
  let insets = ACS.store.get('sim-insets', ['exc', 'd1']), showSensors = true, showPaths = true, showLabels = true;
  const INSET_NAMES = { exc: 'Kamera Bagger', d1: 'Kamera Dumper 1', d2: 'Kamera Dumper 2', drone: 'Drohnenkamera (Nadir)', ceil: 'Deckenkamera', chase: 'Verfolger Dumper 1' };
  let monT = 0;
  let teleTarget = 'exc', placing = false, placeKind = 0;
  let camMode = 'overview', obstaclesChanged = false, uiT = 0, lastFrame = 0;
  const keys = new Set();
  // Freeze (Demo und Komponenten-Info) und Demo-Ablauf
  let freeze = null; // { items, veh, caption, t, dur, manual, camFrom, camTo }
  const demo = { on: false, all: false, seen: new Set(), queue: [], t: 0, stageT: 0, orbit: 0.6, script: {} };
  let tween = null;

  // ---------------------------------------------------------------------------
  // Aufbau einer Ausbaustufe
  function setStage(s, opt = {}) {
    stage = s; ACS.store.set('sim-stage', s);
    const target = Number($('#smTarget').value) || 0;
    sim = new ACS.Sim(s, { target, dump: $('#smDumpSeg .active') ? $('#smDumpSeg .active').dataset.dump : 'A' });
    sim.on('*', onSimEvent);
    sim.on('obstacles', () => (obstaclesChanged = true));
    scene.build(sim);
    teleTarget = 'exc';
    freeze = null; scene.clearHighlight(); renderCallouts();
    $('#smLog').innerHTML = '';
    sim.log(`Ausbaustufe ${s} geladen: ${ACS.STAGES[s].title}`, 'info');
    if (s === 1) sim.log('Bagger und Dumper sind in Teleoperation – Fahrzeug wählen und mit Tastatur oder Gamepad steuern', 'info');
    renderStageInfo(); renderVehicles(true); renderTeleHelp(); updateMissionBtns();
    if (!opt.keepCam) setCam(camMode);
  }

  function renderStageInfo() {
    const st = ACS.STAGES[stage];
    ACS.$$('#smStageSeg button').forEach((b) => b.classList.toggle('active', Number(b.dataset.stage) === stage));
    $('#smStageInfo').innerHTML = `<b>${esc(st.title)}</b><span>${esc(st.summary)}</span>`;
    const tasks = ACS.Plan.tasks(stage).filter((t) => t.type !== 'BE');
    $('#smTasks').innerHTML = tasks.map((t) => `<li><span class="type-badge t-${t.type}">${ACS.TASK_TYPES[t.type]}</span><span><b>${t.id}</b> ${esc(t.title)}<span class="muted"> · ${t.weeks} W · ${esc(ACS.leadName(t.lead))}</span></span></li>`).join('');
    $('#smComp').innerHTML = ACS.COMPETENCES[stage].map(([k, v]) => `<span class="chip" title="${esc(v)}">${esc(k)}</span>`).join('');
    // Komponenten an Bord, gruppiert nach Fahrzeug
    const groups = {};
    for (const [id, c] of Object.entries(ACS.COMP3D)) {
      if (c.stage > stage) continue;
      if (c.veh === 'veh' && !sim.foreign) continue; if (c.veh === 'drone' && !sim.drone) continue;
      (groups[c.veh] = groups[c.veh] || []).push([id, c]);
    }
    const order = ['exc', 'dmp', 'veh', 'drone', 'lab', 'cc'];
    $('#smParts').innerHTML = order.filter((g) => groups[g]).map((g) => `<div class="pg"><div class="pg-h">${esc(ACS.VEH[g])}</div>${groups[g].map(([id, c]) => `<button class="part${c.stage === stage ? ' new' : ''}" data-part="${id}" title="${esc(c.text)}">${esc(c.name)}${c.stage === stage ? '<i>neu</i>' : ''}</button>`).join('')}</div>`).join('');
    $('#smSurvey').hidden = !sim.drone;
    $('#smTeleCard').hidden = false;
    $('#smMissionHint').textContent = stage === 1 ? 'Stufe 1: keine Automatik – „Start“ spielt eine aufgezeichnete Bedienung ab.' : stage === 2 ? 'Stufe 2: eingelernte Positionen und Route, Ultraschall-Notstopp.' : stage === 3 ? 'Stufe 3: Wahrnehmung, Pfadplanung, Hindernisumfahrung.' : stage === 4 ? 'Stufe 4: Flottenmanager, zwei Dumper, Fremdfahrzeug.' : 'Stufe 5: Drohne vermisst die Baustelle zyklisch.';
    $('#smDemoStage').textContent = `▶ Demo Stufe ${stage}`;
  }

  // ---------------------------------------------------------------------------
  // Kamera
  const CAMS = {
    overview: () => ({ p: [0.4, 4.4, 5.3], t: [0, 0, 0.15] }),
    top: () => ({ p: [0, 7.6, 0.01], t: [0, 0, 0] }),
    exc: () => { const e = sim.exc; return { p: [e.x + 1.05, 0.85, e.z + 1.15], t: [e.x + 0.25, 0.12, e.z - 0.2] }; },
    d1: () => { const d = sim.dumpers[0]; return { p: [d.x - 0.9 * Math.cos(d.th) + 0.35, 0.65, d.z - 0.9 * Math.sin(d.th) + 0.35], t: [d.x, 0.1, d.z] }; },
    d2: () => { const d = sim.dumpers[1] || sim.dumpers[0]; return { p: [d.x - 0.9 * Math.cos(d.th) + 0.35, 0.65, d.z - 0.9 * Math.sin(d.th) + 0.35], t: [d.x, 0.1, d.z] }; },
    drone: () => (sim.drone ? { p: [sim.drone.x + 1.2, sim.drone.y + 0.6, sim.drone.z + 1.3], t: [sim.drone.x, sim.drone.y - 0.3, sim.drone.z] } : CAMS.overview()),
    cc: () => ({ p: [-5.0, 1.28, 0.4], t: [-4.05, 1.08, 0.4] }),
    ccsite: () => ({ p: [-5.05, 1.5, 0.4], t: [-1.0, 0.0, 0.2] }),
    ceil: () => ({ p: [3.3, 2.5, -2.3], t: [-0.2, 0, 0.1] }),
  };
  const FIXED_CAMS = ['overview', 'top', 'cc', 'ccsite', 'ceil'];
  function setCam(mode, dur = 0.9) {
    camMode = mode; ACS.$$('#smCamSeg button').forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));
    const c = CAMS[mode] ? CAMS[mode]() : CAMS.overview();
    tweenTo(new THREE.Vector3(...c.p), new THREE.Vector3(...c.t), dur);
  }
  function tweenTo(p, t, dur = 1.1) {
    tween = { p0: scene.camera.position.clone(), t0: scene.controls.target.clone(), p1: p, t1: t, k: 0, dur };
  }
  function focusOffset(veh) {
    if (veh === 'cc') return { p: new THREE.Vector3(-2.7, 1.9, 2.4), t: new THREE.Vector3(-4.0, 0.9, 0.4) };
    if (veh === 'overview') { const c = CAMS.overview(); return { p: new THREE.Vector3(...c.p), t: new THREE.Vector3(...c.t) }; }
    const P = scene.vehPos(veh);
    if (veh === 'drone') return { p: P.clone().add(new THREE.Vector3(0.9, 0.35, 1.0)), t: P.clone().add(new THREE.Vector3(0, -0.1, 0)) };
    if (veh === 'exc') return { p: P.clone().add(new THREE.Vector3(1.1, 0.75, 1.0)), t: P.clone().add(new THREE.Vector3(0.25, -0.05, -0.25)) };
    return { p: P.clone().add(new THREE.Vector3(0.75, 0.6, 0.8)), t: P.clone() };
  }

  // ---------------------------------------------------------------------------
  // Freeze: Simulation anhalten, Komponenten hervorheben und beschreiben
  function startFreeze(def, ctxId, manual) {
    let veh = def.focus;
    if (veh === 'auto' || /^d\d/.test(veh)) veh = ctxId && /^d\d/.test(ctxId) ? ctxId : veh === 'auto' ? ctxId || 'd1' : veh;
    const items = def.items.filter((c) => scene.findParts(c, VEH_OF(c, veh === 'exc' ? ctxId : veh)).length);
    freeze = { items, veh, ctx: ctxId, caption: def.caption, t: 0, dur: manual ? Infinity : 8.5, manual };
    // nur die Teile des betroffenen Fahrzeugs hervorheben
    scene.clearHighlight();
    const hl = []; items.forEach((c) => scene.findParts(c, VEH_OF(c, veh === 'exc' || veh === 'overview' || veh === 'cc' ? ctxId : veh)).forEach((p) => hl.push(p)));
    scene.hl = []; hl.forEach((p) => {
      const mats = []; p.obj.traverse((m) => { if (m.isMesh && m.material && m.material.emissive) { m.userData.em = m.userData.em || { c: m.material.emissive.getHex(), i: m.material.emissiveIntensity }; m.material.emissive.set(0xffb000); mats.push(m.material); } });
      const helper = new THREE.BoxHelper(p.obj, 0xffb000); helper.material.depthTest = false; helper.renderOrder = 10; scene.scene.add(helper); scene.hl.push({ p, mats, helper });
    });
    if (!manual || demo.on) { const f = focusOffset(veh); tweenTo(f.p, f.t, 1.2); }
    $('#smFreezeCap').textContent = def.caption;
    $('#smFreeze').hidden = false;
    $('#smFreeze').classList.toggle('manual', !!manual);
    sim.log(`Erklärung: ${def.caption}`, 'info', 'Demo');
  }
  function endFreeze() {
    if (!freeze) return;
    freeze = null; scene.clearHighlight(); $('#smFreeze').hidden = true; renderCallouts();
    if (demo.on && !demo.queue.length) demo.resumeCam = true;
  }
  function renderCallouts() {
    const host = $('#smCallouts');
    if (!freeze) { host.innerHTML = ''; return; }
    const W = host.clientWidth, H = host.clientHeight;
    const list = freeze.items.map((c) => {
      const veh = VEH_OF(c, freeze.veh === 'exc' || freeze.veh === 'overview' || freeze.veh === 'cc' ? freeze.ctx : freeze.veh);
      const ctr = scene.partCenter(c, veh); if (!ctr) return null;
      const p = scene.project(ctr); return { c, info: ACS.COMP3D[c], p };
    }).filter((x) => x && !x.p.behind);
    const BW = Math.min(280, W * 0.27);
    // Kästen links bzw. rechts je nach Lage des Bauteils; Höhe messen und überlappungsfrei stapeln
    host.innerHTML = `<svg class="co-svg" width="${W}" height="${H}"></svg>` + list.map((it) => `<div class="co" style="width:${BW}px"><b>${esc(it.info.name)}</b><span>${esc(it.info.text)}</span></div>`).join('');
    const boxes = ACS.$$('.co', host);
    let svg = '';
    [[list.filter((x) => x.p.x < W / 2), 16], [list.filter((x) => x.p.x >= W / 2), W - BW - 16]].forEach(([col, x]) => {
      col.sort((a, b) => a.p.y - b.p.y);
      const hs = col.map((it) => boxes[list.indexOf(it)].offsetHeight);
      const rest = (k) => hs.slice(k).reduce((a, b) => a + b + 10, -10); // Höhe der restlichen Kästen
      let y = 76;
      col.forEach((it, k) => {
        y = Math.max(y, Math.min(it.p.y - hs[k] / 2, H - 120 - rest(k)));
        const el = boxes[list.indexOf(it)]; el.style.left = x + 'px'; el.style.top = y + 'px';
        const ax = x === 16 ? x + BW : x, ay = y + Math.min(24, hs[k] / 2);
        svg += `<line x1="${ax}" y1="${ay}" x2="${it.p.x}" y2="${it.p.y}"/><circle cx="${it.p.x}" cy="${it.p.y}" r="5"/>`;
        y += hs[k] + 10;
      });
    });
    host.querySelector('svg').innerHTML = svg;
  }

  // ---------------------------------------------------------------------------
  // Ereignisse der Simulation (Protokoll, Demo-Drehbuch)
  function onSimEvent(ev, data) {
    if (ev === 'log') return addLog(data);
    if (!demo.on) return;
    const def = (ACS.DEMO[stage] || { freezes: [] }).freezes.find((f) => f.on === ev && !demo.seen.has(f.on));
    if (def) { demo.seen.add(def.on); demo.queue.push({ def, id: data && data.id }); }
    // Drehbuch: Hindernis auf die Route legen (Stufe 2 / 3)
    if (ev === 'dmp.depart' && (stage === 2 || stage === 3) && !demo.script.placed) { demo.script.placed = true; demo.script.placeAt = demo.t + 2.0; demo.script.dmp = data.id; }
  }
  function placeOnRoute(id) {
    const d = sim.dumpers.find((x) => x.id === id); if (!d || !d.path) return;
    let acc = 0;
    for (let i = d.pi; i < d.path.length - 1; i++) {
      acc += Math.hypot(d.path[i + 1].x - d.path[i].x, d.path[i + 1].z - d.path[i].z);
      if (acc > 0.85 && d.path.length - i > 25) { sim.addObstacle(d.path[i].x, d.path[i].z, 'drum'); return true; }
    }
  }
  function addLog(e) {
    const el = $('#smLog'); if (!el) return;
    const m = Math.floor(e.t / 60), s = Math.floor(e.t % 60);
    const li = document.createElement('li'); li.className = 'lg-' + e.lvl;
    li.innerHTML = `<time>${m}:${String(s).padStart(2, '0')}</time><span class="src">${esc(e.src)}</span><span>${esc(e.msg)}</span>`;
    el.prepend(li); while (el.children.length > 120) el.lastChild.remove();
  }

  // ---------------------------------------------------------------------------
  // Demo-Modus
  function startDemo(all) {
    demo.on = true; demo.all = all;
    document.body.classList.add('demo-active'); $('#smCenter').classList.add('demo');
    paused = false; updatePauseBtn();
    runDemoStage(all ? 1 : stage);
    scene.resize();
  }
  function runDemoStage(s) {
    setStage(s, { keepCam: true });
    demo.seen = new Set(); demo.queue = []; demo.t = 0; demo.stageT = 0; demo.script = {}; demo.started = false;
    sim.mission.target = 0;
    sim.startMission(s === 1);
    if (sim.drone) { sim.drone.nextT = 5; sim.addObstacle(0.15, 0.62, 'box'); }
    setInsets(s >= 5 ? ['exc', 'drone', 'd1'] : s >= 4 ? ['exc', 'd1', 'd2'] : ['exc', 'd1']);
    $('#smDemoTitle').textContent = ACS.DEMO[s] ? ACS.DEMO[s].title : ACS.STAGES[s].title;
    demo.resumeCam = true;
  }
  function stopDemo() {
    if (!demo.on) return;
    demo.on = false; endFreeze(); demo.queue = [];
    document.body.classList.remove('demo-active'); $('#smCenter').classList.remove('demo');
    scene.resize(); setCam('overview');
  }
  function demoTick(dt) {
    demo.t += dt;
    if (!demo.started && demo.t > 1.2) { demo.started = true; sim.emit('demo.start', { id: null }); }
    if (demo.script.placeAt && demo.t > demo.script.placeAt) { demo.script.placeAt = 0; placeOnRoute(demo.script.dmp); demo.script.clearAt = stage === 2 ? demo.t + 9 : 0; }
    if (demo.script.clearAt && demo.t > demo.script.clearAt && !freeze) { demo.script.clearAt = 0; sim.log('Command Center: Bediener räumt das Hindernis', 'info'); sim.clearUserObstacles(); }
    if (!freeze && demo.queue.length && !tween) { const q = demo.queue.shift(); startFreeze(q.def, q.id, false); }
    // Gesamtdemo: zur nächsten Stufe
    if (demo.all && !freeze && !demo.queue.length) {
      const all = (ACS.DEMO[stage] || { freezes: [] }).freezes.every((f) => demo.seen.has(f.on));
      if (demo.stageT > 150 || (all && sim.mission.delivered >= 2 && demo.stageT > 50)) { runDemoStage(stage >= 5 ? 1 : stage + 1); return; }
    }
  }
  // Kamerafahrt im Demo-Modus (ohne Freeze): langsame Umrundung
  function demoCam(dt) {
    demo.orbit += dt * 0.06;
    const r = 5.6, a = demo.orbit, p = new THREE.Vector3(Math.sin(a) * r * 0.85, 3.3 + 0.6 * Math.sin(a * 0.7), Math.cos(a) * r * 0.75), t = new THREE.Vector3(-0.2, 0, 0);
    if (demo.resumeCam) { demo.resumeCam = false; tweenTo(p, t, 2.0); return; }
    if (!tween) { scene.camera.position.lerp(p, Math.min(1, dt * 1.5)); scene.controls.target.lerp(t, Math.min(1, dt * 1.5)); }
  }

  // ---------------------------------------------------------------------------
  // Command Center: Fahrzeugliste, Kennzahlen, Karte
  function renderVehicles(force) {
    const host = $('#smVeh');
    const rows = sim.vehicles.map((v) => {
      const canTake = v.id === 'exc' || v.id === 'drone' || /^d\d/.test(v.id);
      const speedTxt = v.id === 'exc' ? `Löffel ${ACS.fmtNum(v.bucket, 1)} l` : v.id === 'drone' ? `Höhe ${ACS.fmtNum(v.y, 2)} m` : `${ACS.fmtNum(Math.abs(v.v || 0) * 100, 0)} cm/s${v.load !== undefined ? ` · ${ACS.fmtNum(v.load, 1)} l` : ''}`;
      const link = v.id === 'veh' ? '<span class="muted">nicht vernetzt</span>' : v.link ? `<span class="ok">● ${Math.round(v.lat)} ms</span>` : '<span class="fail">● getrennt</span>';
      return `<div class="vrow${teleTarget === v.id ? ' sel' : ''}" data-veh="${v.id}">
        <div class="vname"><i class="vdot v-${v.id}"></i>${esc(v.name)}${v.manual ? '<span class="tag">Teleop</span>' : ''}</div>
        <div class="vstat">${esc(v.statusText || '')}</div>
        <div class="vmeta">${speedTxt} · ${link} · 🔋 ${Math.round(v.battery)} %</div>
        ${canTake ? `<button class="btn small" data-take="${v.id}">${v.manual ? 'Freigeben' : 'Übernehmen'}</button>` : ''}
      </div>`;
    }).join('');
    host.innerHTML = rows;
  }
  function renderKPIs() {
    const k = sim.kpis();
    $('#smKpi').innerHTML = [
      ['Fuhren', `${k.delivered}${sim.mission.target ? ' / ' + sim.mission.target : ''}`],
      ['Transportiert', ACS.fmtNum(k.liters, 1) + ' l'],
      ['Ladespiele', k.cycles],
      ['Ø Füllgrad Löffel', Math.round(k.fill * 100) + ' %'],
      ['Leistung', ACS.fmtNum(k.rate, 1) + ' l/min'],
      ['Haufen (Rest)', ACS.fmtNum(k.pile, 1) + ' l'],
      ['Verschüttet', ACS.fmtNum(k.spilled, 2) + ' l'],
      ['Kollisionen', `<span class="${k.collisions ? 'fail' : 'ok'}">${k.collisions}</span>`],
    ].map(([a, b]) => `<div class="stat"><span class="k">${a}</span><span class="v">${b}</span></div>`).join('');
    const e = sim.exc, names = ['Drehwerk', 'Ausleger', 'Stiel', 'Löffel'];
    $('#smHyd').innerHTML = names.map((n, i) => `<div class="hb"><span>${n}</span><div class="hb-t"><div class="hb-f" style="left:${50 + Math.min(0, e.valve[i]) * 50}%;width:${Math.abs(e.valve[i]) * 50}%"></div><i></i></div><span class="num">${Math.round(e.valve[i] * 100)} %</span></div>`).join('')
      + `<div class="hb pump"><span>Pumpe</span><div class="hb-t"><div class="hb-f p" style="left:0;width:${e.flow * 100}%"></div></div><span class="num">${Math.round(e.flow * 100)} %</span></div>`;
  }
  function renderHUD() {
    const e = sim.exc, deg = (r) => Math.round((r * 180) / Math.PI);
    const st = ACS.STAGES[stage];
    let s = `Stufe ${stage} · ${st.short}   t = ${Math.floor(sim.t / 60)}:${String(Math.floor(sim.t % 60)).padStart(2, '0')}${paused ? '  ⏸' : ''}\n`;
    s += `Bagger: φ ${deg(e.q[0])}°  Ausleger ${deg(e.q[1])}°  Stiel ${deg(e.q[2])}°  Löffel ${deg(e.q[3])}°`;
    if (sim.caps.imu) s += '  (MM7.10)';
    if (sim.estop) s += '\n⛔ NOT-HALT';
    else if (sim.wifiDown) s += '\n⚠ WLAN gestört – sicherer Halt';
    $('#smHud').textContent = s;
  }
  function renderLabels() {
    const host = $('#smLabels');
    if (!showLabels || freeze || camMode === 'cc') { host.innerHTML = ''; return; }
    const out = [];
    const tag = (pos, html, cls = '') => { const p = scene.project(pos); if (!p.behind) out.push(`<div class="lbl ${cls}" style="left:${p.x}px;top:${p.y}px">${html}</div>`); };
    tag(scene.vehPos('exc').setY(0.5), `Bagger · ${esc(sim.exc.statusText)}`);
    sim.dumpers.forEach((d) => tag(scene.vehPos(d.id).setY(0.42), `${esc(d.name)} · ${esc(d.statusText)}`, d.blocked || d.conflictWith ? 'warn' : ''));
    if (sim.foreign) tag(scene.vehPos('veh').setY(0.35), 'Radlader (fremd)', 'mut');
    if (sim.drone && sim.drone.state !== 'pad') tag(scene.vehPos('drone').setY(sim.drone.y + 0.15), `Drohne · ${esc(sim.drone.statusText)}`);
    const det = sim.exc.det;
    if (showSensors && sim.caps.perception && det) {
      tag(new THREE.Vector3(det.pile.x, det.pile.h + 0.08, det.pile.z), `Haufen erkannt · ${ACS.fmtNum(det.pile.V, 1)} l · ${Math.round(det.pile.conf * 100)} %`, 'det');
      if (det.dumper) tag(new THREE.Vector3(det.dumper.x, 0.32, det.dumper.z), `Mulde erkannt · Δ ${Math.round(det.dumper.err * 1000)} mm`, 'det2');
    }
    host.innerHTML = out.join('');
  }

  // Draufsicht-Karte des Command Centers
  function drawMap() {
    const cv = $('#smMap'), ctx = cv.getContext('2d'), SB = ACS.SANDBOX;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, devicePixelRatio);
    if (W < 60 || H < 40) return; // ausgeblendet (Demo-Vollbild)
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = ACS.cssVar, sc = Math.min((W - 16) / 6, (H - 16) / 4), ox = W / 2, oz = H / 2;
    const X = (x) => ox + x * sc, Z = (z) => oz + z * sc;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = css('--map-free'); ctx.fillRect(X(SB.x0), Z(SB.z0), 6 * sc, 4 * sc);
    // bekannte Karte (aufgebläht)
    const g = sim.grid, { NX, NZ, CELL } = ACS.GRID;
    ctx.fillStyle = css('--map-infl');
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (g.occ[j * NX + i]) ctx.fillRect(X(SB.x0 + i * CELL), Z(SB.z0 + j * CELL), CELL * sc + 0.5, CELL * sc + 0.5);
    // Drohnen-Abdeckung
    if (sim.drone && sim.drone.surveys) { ctx.fillStyle = css('--map-cover'); for (let j = 0; j < 40; j++) for (let i = 0; i < 60; i++) if (sim.drone.cover[j * 60 + i]) ctx.fillRect(X(SB.x0 + i * 0.1), Z(SB.z0 + j * 0.1), 0.1 * sc + 0.5, 0.1 * sc + 0.5); }
    ctx.strokeStyle = css('--axis'); ctx.lineWidth = 1; ctx.strokeRect(X(SB.x0), Z(SB.z0), 6 * sc, 4 * sc);
    // Markierungen
    const L = sim.loadPose(), D = sim.dumpPose();
    ctx.strokeStyle = '#d9a400'; ctx.setLineDash([]); ctx.strokeRect(X(L.x) - 0.13 * sc, Z(L.z) - 0.25 * sc, 0.26 * sc, 0.5 * sc);
    ctx.strokeStyle = css('--good'); ctx.strokeRect(X(D.x - 0.25) - 0.0, Z(D.z) - 0.3 * sc, 0.95 * sc, 0.6 * sc);
    // Haufen
    for (const p of Object.values(sim.piles)) { const r = ACS.pileGeom(p.V).r; if (r < 0.02) continue; ctx.fillStyle = css('--pile'); ctx.beginPath(); ctx.arc(X(p.x), Z(p.z), r * sc, 0, 7); ctx.fill(); }
    // Hindernisse
    for (const o of sim.obstacles) {
      ctx.beginPath();
      if (o.type === 'circle') ctx.arc(X(o.x), Z(o.z), o.r * sc, 0, 7);
      else { ctx.save(); ctx.translate(X(o.x), Z(o.z)); ctx.rotate(o.ang || 0); ctx.rect((-o.w / 2) * sc, (-o.d / 2) * sc, o.w * sc, o.d * sc); ctx.restore(); }
      if (o.known) { ctx.fillStyle = css('--map-occ'); ctx.fill(); } else { ctx.setLineDash([3, 3]); ctx.strokeStyle = css('--bad'); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); }
    }
    // Pfade, Lidar
    sim.dumpers.forEach((d) => {
      const col = d.id === 'd1' ? '#e8772e' : '#3f86c9';
      if (d.path && !d.manual) { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); d.path.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Z(p.z)) : ctx.moveTo(X(p.x), Z(p.z)))); ctx.stroke(); }
      if (showSensors && sim.caps.lidar) { ctx.fillStyle = css('--ray'); d.lidar.forEach((p) => { if (p.hit) ctx.fillRect(X(p.x) - 1, Z(p.z) - 1, 2, 2); }); }
    });
    // Fahrzeuge
    const veh = (x, z, th, l, w, col, label) => { ctx.save(); ctx.translate(X(x), Z(z)); ctx.rotate(th); ctx.fillStyle = col; ctx.fillRect((-l / 2) * sc, (-w / 2) * sc, l * sc, w * sc); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo((l / 2) * sc, 0); ctx.lineTo((l / 2 - 0.1) * sc, -0.05 * sc); ctx.lineTo((l / 2 - 0.1) * sc, 0.05 * sc); ctx.fill(); ctx.restore(); if (label) { ctx.fillStyle = css('--ink'); ctx.font = '11px system-ui'; ctx.fillText(label, X(x) + 0.2 * sc, Z(z) - 0.15 * sc); } };
    const e = sim.exc; veh(e.x, e.z, e.th, 0.36, 0.3, '#d9a400', 'B');
    const tip = sim.tipWorld(); ctx.strokeStyle = '#d9a400'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(X(e.x), Z(e.z)); ctx.lineTo(X(tip.x), Z(tip.z)); ctx.stroke();
    sim.dumpers.forEach((d) => veh(d.x, d.z, d.th, 0.47, 0.2, d.id === 'd1' ? '#e8772e' : '#3f86c9', d.id === 'd1' ? 'D1' : 'D2'));
    if (sim.foreign) veh(sim.foreign.x, sim.foreign.z, sim.foreign.th, 0.53, 0.2, '#4f9a3a', 'R');
    if (sim.drone) { const dr = sim.drone; ctx.strokeStyle = css('--accent'); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(dr.x), Z(dr.z), 6, 0, 7); ctx.stroke(); }
  }

  function renderTeleHelp() {
    const v = teleVeh();
    const isExc = teleTarget === 'exc';
    $('#smTeleSel').innerHTML = [sim.exc, ...sim.dumpers, ...(sim.drone ? [sim.drone] : [])].map((x) => `<button data-tele="${x.id}" class="${x.id === teleTarget ? 'active' : ''}">${esc(x.name)}</button>`).join('');
    $('#smTeleHelp').innerHTML = (v && v.manual ? '' : '<p class="hint warn-t">Fahrzeug fährt automatisch – zum Steuern „Übernehmen“ wählen.</p>') + (teleTarget === 'drone'
      ? '<div class="keys"><span><kbd>W</kbd><kbd>S</kbd> vor/zurück</span><span><kbd>A</kbd><kbd>D</kbd> links/rechts</span><span><kbd>R</kbd><kbd>F</kbd> steigen/sinken</span><span><kbd>Q</kbd><kbd>E</kbd> drehen</span></div><p class="hint">Gamepad: linker Stick Bewegung, rechter Stick Höhe/Drehen. Geofence um die Baustelle; „Freigeben“ fliegt zur Plattform zurück.</p>'
      : isExc
      ? '<div class="keys"><span><kbd>A</kbd><kbd>D</kbd> Drehwerk</span><span><kbd>W</kbd><kbd>S</kbd> Stiel aus/ein</span><span><kbd>I</kbd><kbd>K</kbd> Ausleger heben/senken</span><span><kbd>J</kbd><kbd>L</kbd> Löffel schließen/öffnen</span><span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> Fahrwerk</span></div><p class="hint">Gamepad: linker Stick Drehwerk/Stiel, rechter Stick Löffel/Ausleger (ISO-Belegung).</p>'
      : '<div class="keys"><span><kbd>↑</kbd><kbd>↓</kbd> Fahren</span><span><kbd>←</kbd><kbd>→</kbd> Lenken</span><span><kbd>Leertaste</kbd> Mulde kippen</span><span><kbd>B</kbd> Mulde zurück</span></div><p class="hint">Gamepad: linker Stick Fahren, rechter Stick Lenken, RT/LT Mulde.</p>');
  }
  function updateMissionBtns() {
    $('#smStart').textContent = sim.mission.active ? '⏸ Mission anhalten' : stage === 1 ? '▶ Aufzeichnung abspielen' : '▶ Mission starten';
    $('#smEstop').classList.toggle('on', sim.estop); $('#smEstop').textContent = sim.estop ? 'Not-Halt quittieren' : 'NOT-HALT';
    $('#smWifi').classList.toggle('on', sim.wifiDown); $('#smWifi').textContent = sim.wifiDown ? 'WLAN wiederherstellen' : 'WLAN-Störung';
  }
  function updatePauseBtn() { $('#smPause').textContent = paused ? '▶ Weiter' : '⏸ Pause'; }

  // ---------------------------------------------------------------------------
  // Eingaben: Tastatur und Gamepad für die Teleoperation
  function readInputs() {
    const k = (c) => (keys.has(c) ? 1 : 0);
    const e = sim.exc, gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g) : null;
    const dz = (v) => (Math.abs(v) < 0.12 ? 0 : v);
    if (e.manual && teleTarget === 'exc') {
      e.input.swing = k('KeyD') - k('KeyA'); e.input.stick = k('KeyW') - k('KeyS'); e.input.boom = k('KeyI') - k('KeyK'); e.input.bucket = k('KeyL') - k('KeyJ');
      e.input.left = k('ArrowUp') - k('ArrowDown') + k('ArrowRight') - k('ArrowLeft'); e.input.right = k('ArrowUp') - k('ArrowDown') - k('ArrowRight') + k('ArrowLeft');
      e.input.left = ACS.clamp(e.input.left, -1, 1); e.input.right = ACS.clamp(e.input.right, -1, 1);
      if (gp) { e.input.swing += dz(gp.axes[0]); e.input.stick += -dz(gp.axes[1]); e.input.bucket += dz(gp.axes[2]); e.input.boom += -dz(gp.axes[3]); }
    }
    for (const d of sim.dumpers) {
      if (!d.manual || teleTarget !== d.id) { if (d.manual) { d.input.throttle = 0; d.input.steer = 0; d.input.tip = 0; } continue; }
      d.input.throttle = k('ArrowUp') + k('KeyW') - k('ArrowDown') - k('KeyS'); d.input.steer = k('ArrowRight') + k('KeyD') - k('ArrowLeft') - k('KeyA'); d.input.tip = k('Space') - k('KeyB');
      if (gp) { d.input.throttle += -dz(gp.axes[1]); d.input.steer += dz(gp.axes[2]); const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0; d.input.tip += rt - lt; }
      d.input.throttle = ACS.clamp(d.input.throttle, -1, 1); d.input.steer = ACS.clamp(d.input.steer, -1, 1); d.input.tip = ACS.clamp(d.input.tip, -1, 1);
    }
    if (e.manual && teleTarget !== 'exc') Object.keys(e.input).forEach((x) => (e.input[x] = 0));
    const dr = sim.drone;
    if (dr && dr.manual) {
      const u = dr.input, on = teleTarget === 'drone';
      u.fwd = on ? k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') : 0; u.side = on ? k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft') : 0;
      u.up = on ? k('KeyR') + k('PageUp') - k('KeyF') - k('PageDown') : 0; u.yaw = on ? k('KeyE') - k('KeyQ') : 0;
      if (on && gp) { u.fwd += -dz(gp.axes[1]); u.side += dz(gp.axes[0]); u.up += -dz(gp.axes[3]); u.yaw += dz(gp.axes[2]); }
      for (const x of Object.keys(u)) u[x] = ACS.clamp(u[x], -1, 1);
    }
  }
  function teleVeh() { return teleTarget === 'exc' ? sim.exc : teleTarget === 'drone' ? sim.drone : sim.dumpers.find((d) => d.id === teleTarget); }
  // Kamerafenster (bis zu vier gleichzeitig)
  function setInsets(list) {
    insets = list.slice(0, 4); ACS.store.set('sim-insets', insets);
    ACS.$$('#smInsets button').forEach((b) => b.classList.toggle('active', insets.includes(b.dataset.inset)));
  }

  // ---------------------------------------------------------------------------
  function frame(ts) {
    requestAnimationFrame(frame);
    const dtReal = Math.min(0.05, (ts - (lastFrame || ts)) / 1000); lastFrame = ts;
    if (!active) return;
    if (tween) {
      tween.k += dtReal / tween.dur; const s = ACS.smooth(Math.min(1, tween.k));
      scene.camera.position.lerpVectors(tween.p0, tween.p1, s); scene.controls.target.lerpVectors(tween.t0, tween.t1, s);
      if (tween.k >= 1) tween = null;
    }
    if (freeze) {
      freeze.t += dtReal;
      $('#smFreezeBar').style.width = isFinite(freeze.dur) ? Math.min(100, (freeze.t / freeze.dur) * 100) + '%' : '100%';
      if (freeze.t > freeze.dur) endFreeze();
    } else if (!paused) {
      readInputs();
      // genau die vergangene Zeit simulieren (Teilschritte ≤ 1/60 s) – gleichmäßige Bewegung bei jeder Bildrate
      const T = dtReal * speed, n = Math.max(1, Math.min(24, Math.ceil(T * 60 - 1e-6)));
      if (T > 0) for (let i = 0; i < n; i++) sim.step(T / n);
      if (demo.on) { demo.stageT += dtReal * speed; demoTick(dtReal); demoCam(dtReal); }
    }
    if (demo.on && freeze) { /* Kamera steht beim Freeze */ }
    if (!FIXED_CAMS.includes(camMode) && !demo.on && !tween && !freeze) {
      // Verfolgerkamera: Ziel mitführen
      const c = CAMS[camMode](); const t = new THREE.Vector3(...c.t), delta = t.clone().sub(scene.controls.target).multiplyScalar(Math.min(1, dtReal * 3));
      scene.controls.target.add(delta); scene.camera.position.add(delta);
    }
    scene.controls.update();
    scene.update(sim, freeze || paused ? 0 : dtReal * speed, { sensors: showSensors, paths: showPaths, obstaclesChanged, pulse: dtReal });
    obstaclesChanged = false;
    const rects = scene.render(insets);
    $('#smInsetLbls').innerHTML = rects.map((r) => `<div class="inset-lbl" style="left:${r.x}px;top:${r.y - 21}px">${INSET_NAMES[r.kind]}</div><div class="inset-frame" style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px"></div>`).join('');
    if ((monT += dtReal) > 0.5) { monT = 0; scene.drawMonitors(sim); }
    if (freeze) renderCallouts();
    renderLabels();
    if ((uiT += dtReal) > 0.25) { uiT = 0; renderVehicles(); renderKPIs(); renderHUD(); drawMap(); updateMissionBtns(); }
  }

  // ---------------------------------------------------------------------------
  ACS.SimTab = {
    init() {
      if (!window.THREE) { $('#smView').innerHTML = '<div class="no3d">three.js konnte nicht geladen werden – für die 3D-Simulation wird eine Internetverbindung benötigt.</div>'; return; }
      scene = new ACS.Scene3D($('#smView'));
      // Stufe
      $('#smStageSeg').innerHTML = ACS.STAGES.filter((s) => s.sim).map((s) => `<button data-stage="${s.id}" title="${esc(s.title)}">${s.id} · ${esc(s.short)}</button>`).join('');
      $('#smStageSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { stopDemo(); setStage(Number(b.dataset.stage)); } });
      // Kamera, Anzeige
      $('#smCamSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setCam(b.dataset.cam); });
      $('#smInsets').addEventListener('click', (e) => {
        const b = e.target.closest('[data-inset]'); if (!b) return;
        const k = b.dataset.inset;
        if (insets.includes(k)) setInsets(insets.filter((x) => x !== k));
        else if (insets.length >= 4) ACS.toast('Höchstens vier Kamerafenster gleichzeitig');
        else setInsets([...insets, k]);
      });
      setInsets(insets);
      $('#smSensors').addEventListener('change', (e) => (showSensors = e.target.checked));
      $('#smPaths').addEventListener('change', (e) => (showPaths = e.target.checked));
      $('#smLabelsChk').addEventListener('change', (e) => (showLabels = e.target.checked));
      $('#smSpeed').addEventListener('change', (e) => (speed = Number(e.target.value)));
      $('#smPause').addEventListener('click', () => { paused = !paused; updatePauseBtn(); });
      $('#smDemoStage').addEventListener('click', () => startDemo(false));
      $('#smDemoExit').addEventListener('click', stopDemo);
      $('#smFreeze').addEventListener('click', endFreeze);
      // Mission
      $('#smStart').addEventListener('click', () => { if (sim.mission.active) sim.stopMission(); else { sim.mission.target = Number($('#smTarget').value) || 0; sim.startMission(stage === 1); } updateMissionBtns(); renderVehicles(); });
      $('#smTarget').addEventListener('change', (e) => (sim.mission.target = Number(e.target.value) || 0));
      $('#smDumpSeg').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        ACS.$$('#smDumpSeg button').forEach((x) => x.classList.toggle('active', x === b));
        if (sim.dumpers.some((d) => ['toDump', 'dumping'].includes(d.state))) { sim.log('Abladepunkt wird nach der laufenden Fuhre gewechselt', 'info'); }
        sim.mission.dump = b.dataset.dump; sim.log(`Missionsvorgabe: ${ACS.SIMCONST.DUMPS[b.dataset.dump].name}`, 'info');
        scene.build(sim);
      });
      $('#smReset').addEventListener('click', () => { stopDemo(); setStage(stage); });
      $('#smEstop').addEventListener('click', () => { sim.setEstop(!sim.estop); updateMissionBtns(); });
      $('#smWifi').addEventListener('click', () => { sim.setWifi(!sim.wifiDown); updateMissionBtns(); });
      $('#smPlace').addEventListener('click', () => { placing = !placing; $('#smPlace').classList.toggle('on', placing); $('#smView').classList.toggle('pick', placing); $('#smPlaceHint').hidden = !placing; });
      $('#smClear').addEventListener('click', () => sim.clearUserObstacles());
      $('#smSurvey').addEventListener('click', () => { if (sim.drone && sim.drone.state === 'pad') sim.startSurvey(); else sim.log('Drohne ist bereits in der Luft', 'info'); });
      $('#smRefill').addEventListener('click', () => sim.refillPile());
      // Fahrzeuge: Übernehmen / Freigeben, Teleop-Ziel
      $('#smVeh').addEventListener('click', (e) => {
        const b = e.target.closest('[data-take]');
        if (b) {
          const id = b.dataset.take, v = id === 'exc' ? sim.exc : id === 'drone' ? sim.drone : sim.dumpers.find((d) => d.id === id);
          sim.setManual(id, !v.manual); teleTarget = id;
          if (id === 'drone' && v.manual && !insets.includes('drone')) setInsets([...insets.slice(0, 3), 'drone']);
          renderTeleHelp(); renderVehicles(); return;
        }
        const r = e.target.closest('[data-veh]'); if (r && r.dataset.veh !== 'veh') { teleTarget = r.dataset.veh; renderTeleHelp(); renderVehicles(); }
      });
      $('#smTeleSel').addEventListener('click', (e) => { const b = e.target.closest('[data-tele]'); if (b) { teleTarget = b.dataset.tele; renderTeleHelp(); renderVehicles(); } });
      // Komponenten-Info
      $('#smParts').addEventListener('mouseover', (e) => { const b = e.target.closest('[data-part]'); if (b && !freeze) scene.highlight([b.dataset.part], VEH_OF(b.dataset.part, teleTarget !== 'exc' ? teleTarget : 'd1')); });
      $('#smParts').addEventListener('mouseout', (e) => { if (e.target.closest('[data-part]') && !freeze) scene.clearHighlight(); });
      $('#smParts').addEventListener('click', (e) => {
        const b = e.target.closest('[data-part]'); if (!b) return;
        const id = b.dataset.part, c = ACS.COMP3D[id], veh = VEH_OF(id, 'd1');
        endFreeze(); startFreeze({ items: [id], focus: veh === 'lab' ? (id === 'lab.cc' ? 'cc' : 'overview') : veh, caption: `${c.name} – Klick zum Fortsetzen` }, veh, true);
        const f = focusOffset(veh === 'lab' ? (id === 'lab.cc' ? 'cc' : 'overview') : veh); tweenTo(f.p, f.t, 1.0);
      });
      // Hindernis per Klick setzen
      const view = $('#smView');
      view.addEventListener('click', (e) => {
        if (!placing) return;
        const p = scene.pickGround(e.clientX, e.clientY); if (!p) return;
        sim.addObstacle(p.x, p.z, placeKind++ % 2 ? 'box' : 'drum');
      });
      // Tastatur
      addEventListener('keydown', (e) => {
        if (!active || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
        if (e.code === 'Escape') { if (freeze && freeze.manual) endFreeze(); else stopDemo(); return; }
        if (demo.on && e.code === 'Space') { endFreeze(); e.preventDefault(); return; }
        if (e.code === 'KeyP') { paused = !paused; updatePauseBtn(); return; }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown'].includes(e.code)) e.preventDefault();
        keys.add(e.code);
      });
      addEventListener('keyup', (e) => keys.delete(e.code));
      addEventListener('blur', () => keys.clear());
      new ResizeObserver(() => scene.resize()).observe(view);
      setStage(stage);
      requestAnimationFrame(frame);
    },
    setActive(on) { active = on; if (on && scene) { scene.resize(); } if (!on) stopDemo(); },
    onTheme(dark) { if (scene) scene.setTheme(dark); },
    gotoStage(s) { stopDemo(); setStage(s); },
    startDemo(all) { if (scene) startDemo(all); },
    stopDemo,
    get demoOn() { return demo.on; },
    // für Tests in der Browser-Konsole: ACS.SimTab.debug.sim(), ACS.SimTab.debug.freeze(3, 0)
    debug: { sim: () => sim, scene: () => scene, view: (p, t) => { tween = null; camMode = 'overview'; scene.camera.position.set(...p); scene.controls.target.set(...t); }, freeze: (st, k, id) => startFreeze(ACS.DEMO[st].freezes[k], id || 'd1', false) },
  };
})();
