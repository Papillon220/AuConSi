/* ==========================================================================
   AuConSite – Automated Construction Site
   Seite mit drei Spalten: Ausbaustufen (links), 3D-Simulation (Mitte) und
   verknüpfte Lehrveranstaltungen (rechts). Die Demo läuft die Stufen der Reihe
   nach ab, hält bei passenden Ereignissen an und erklärt die Fahrzeuge und die
   darin zu entwickelnden Funktionen. Simulation und 3D-Szene: js/sim.js, js/scene.js
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS, esc = ACS.esc, $ = ACS.$, $$ = ACS.$$;
  const STAGE_IDS = ACS.STAGES.map((s) => s.id);
  const LAST = STAGE_IDS[STAGE_IDS.length - 1];
  const VEH_OF = (comp, ctx) => {
    const pre = comp.split('.')[0];
    if (pre === 'dmp') return ctx && /^d\d/.test(ctx) ? ctx : 'd1';
    if (pre === 'drone') return 'drone';
    return pre === 'lab' ? 'lab' : pre;
  };
  const INSET_NAMES = { map: 'Lagebild (Command Center)', exc: 'Kamera Bagger', d1: 'Kamera Dumper 1', d2: 'Kamera Dumper 2', drone: 'Drohnenkamera (Nadir)', ceil: 'Deckenkamera', chase: 'Verfolger Dumper 1' };
  const lvBadge = (id, cls = '') => { const l = ACS.lvById(id); return `<span class="lvb ${cls}" data-lv="${id}" title="${esc(l.name)}">${esc(l.code)}</span>`; };
  const lvName = (id) => ACS.lvById(id).name;

  let stage = ACS.store.get('au-stage', 3);
  if (!STAGE_IDS.includes(stage)) stage = 3;
  let sim = null, scene = null, paused = false, speed = 1, showInsets = true, showMap = true, showLabels = true;
  const mapEl = $('#auMap');
  let insets = [], tween = null, lastFrame = 0, uiT = 0, monT = 0, obstaclesChanged = false;
  let expandAll = false, selLv = null;
  let step = null; // angezeigter Demo-Schritt { def, ctx, veh, items, t, dur }
  const demo = { on: false, t: 0, seen: new Set(), queue: [], shown: 0, lastEnd: 0, started: false, script: {}, orbit: 0.6, resumeCam: false, finale: null, done: new Set() };

  // ---------------------------------------------------------------------------
  // Projektphasen aus der abgeleiteten Zeitplanung (Vorarbeit bzw. geplante Förderphase)
  const PRJ = ACS.AU_PROJECT, SCH = ACS.Plan.schedule();
  const FUND0 = ACS.parseDate(PRJ.fundStart), FUND1 = ACS.parseDate(PRJ.fundEnd), START = ACS.parseDate(PRJ.start);
  const PRE_END = new Date(FUND0.getTime() - 864e5);
  const mmyy = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const phaseOf = (a, b) => (b <= FUND0 ? 'pre' : a >= FUND0 ? 'fund' : 'mix');
  const taskPhase = (id) => { const t = SCH.tasks[id]; return phaseOf(t.start, t.end); };
  const stagePhase = (s) => { const t = SCH.stages[s]; return phaseOf(t.start, t.end); };
  const PHASE_TXT = { pre: PRJ.pre.name, fund: PRJ.fund.name, mix: `${PRJ.pre.name} → Förderphase` };
  function phaseLine(s) {
    const ph = stagePhase(s), t = SCH.stages[s];
    const fin = ph === 'pre' ? `Vorarbeit ${PRJ.pre.fin}.` : ph === 'fund' ? 'Umsetzung in der geplanten Förderphase.' : `Bis ${mmyy(PRE_END)} Vorarbeit ${PRJ.pre.fin}; Abschluss in der geplanten Förderphase.`;
    return `<div class="st-phase ph-${ph}"><span class="ph-tag">${esc(PHASE_TXT[ph])}</span><span class="ph-when">${mmyy(t.start)} – ${mmyy(t.end)}</span><span class="ph-fin">${esc(fin)}</span></div>`;
  }
  // Zeitstrahl: Vorarbeit | Förderphase mit den Ausbaustufen
  function renderTimeline() {
    const t0 = START.getTime(), t1 = FUND1.getTime(), X = (d) => ((d.getTime() - t0) / (t1 - t0)) * 100;
    const bars = STAGE_IDS.map((s) => { const t = SCH.stages[s]; return `<i class="tl-st" data-stage="${s}" style="left:${X(t.start)}%;width:${Math.max(1.5, X(t.end) - X(t.start))}%;top:${2 + s * 5}px" title="${ACS.STAGES[s].key} ${esc(ACS.STAGES[s].short)}: ${mmyy(t.start)} – ${mmyy(t.end)}"></i>`; }).join('');
    const after = SCH.end < FUND1 ? `<i class="tl-after" style="left:${X(SCH.end)}%;width:${100 - X(SCH.end)}%" title="${esc(PRJ.after.name)}: ${esc(PRJ.after.text)}"></i>` : '';
    $('#auTimeline').innerHTML = `<div class="tl-bar">
        <div class="tl-pre" style="width:${X(FUND0)}%"><b>${esc(PRJ.pre.name)}</b><span>${mmyy(START)} – ${mmyy(PRE_END)}</span></div>
        <div class="tl-fund" style="width:${100 - X(FUND0)}%"><b>${esc(PRJ.fund.name)}</b><span>${mmyy(FUND0)} – ${mmyy(FUND1)}</span></div>
      </div>
      <div class="tl-stages">${bars}${after}</div>
      <div class="tl-legend"><span><i class="sw-pre"></i>${esc(PRJ.pre.name)}: duale Partner, Eigenmittel der Studiengänge</span><span><i class="sw-st"></i>Ausbaustufen S0–S5</span><span><i class="sw-after"></i>${esc(PRJ.after.name)}</span></div>`;
  }

  // ---------------------------------------------------------------------------
  // Linke Spalte: Ausbaustufen mit Aufgaben und Kompetenzen
  function renderStageList() {
    $('#auStageList').innerHTML = ACS.STAGES.map((st) => {
      const au = ACS.AU_STAGES[st.id];
      const tasks = ACS.Plan.tasks(st.id).filter((t) => t.type !== 'BE');
      const comp = (ACS.COMPETENCES[st.id] || []).map(([k, v]) => `<div><b>${esc(k)}</b> – ${esc(v)}</div>`).join('');
      return `<li class="st" data-stage="${st.id}">
        <div class="st-head"><span class="st-key">${st.key}</span><span class="st-title">${esc(st.title)}</span></div>
        ${phaseLine(st.id)}
        <p class="st-lead">${esc(au.lead)}</p>
        <div class="lvc">${au.lv.map((id) => lvBadge(id)).join('')}</div>
        <div class="st-body">
          <div class="st-sub">Aufgaben</div>
          <ul class="st-tasks">${tasks.map((t) => `<li data-task="${t.id}"><span class="type-badge t-${t.type}">${esc(ACS.TASK_TYPES[t.type])}</span><span>${esc(t.title)}${ACS.isPartnerTask(t) ? '<i class="pt-badge" title="Leitung durch einen dualen Partner">Partner</i>' : ''}${stagePhase(st.id) === 'mix' ? `<i class="tph ph-${taskPhase(t.id)}" title="${mmyy(SCH.tasks[t.id].start)} – ${mmyy(SCH.tasks[t.id].end)}">${esc(PHASE_TXT[taskPhase(t.id)])}</i>` : ''}</span></li>`).join('')}</ul>
          <div class="st-partner"><span>Duale Partner</span>${esc(au.partner)}</div>
          <div class="st-sub">Kompetenzen</div>
          <div class="st-comp">${comp}</div>
          <div class="st-sub">Ergebnis</div>
          <div class="st-comp">${esc(st.result)}</div>
        </div>
      </li>`;
    }).join('');
  }
  function updateStageList() {
    const hotLv = step ? step.def.lv : [], hotTasks = step ? step.def.tasks : [];
    $$('#auStageList .st').forEach((el) => {
      const s = Number(el.dataset.stage), act = s === stage;
      el.classList.toggle('active', act);
      el.classList.toggle('open', act || expandAll);
      el.classList.toggle('done', (demo.on || !!demo.finale) && demo.done.has(s));
      el.classList.toggle('lv-match', !!selLv && ACS.AU_STAGES[s].lv.includes(selLv));
      $$('.lvb', el).forEach((b) => { b.classList.toggle('hot', act && hotLv.includes(b.dataset.lv)); b.classList.toggle('sel', b.dataset.lv === selLv); });
      $$('.st-tasks li', el).forEach((li) => li.classList.toggle('hot', act && hotTasks.includes(li.dataset.task)));
    });
    $$('#auTimeline .tl-st').forEach((el) => el.classList.toggle('active', Number(el.dataset.stage) === stage));
    const a = $(`#auStageList .st[data-stage="${stage}"]`);
    if (a && demo.on) a.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('#auExpand').textContent = expandAll ? 'Nur aktive Stufe' : 'Alle aufklappen';
  }

  // ---------------------------------------------------------------------------
  // Rechte Spalte: Lehrveranstaltungen mit Beteiligung je Stufe
  function stagesOf(lv) { return STAGE_IDS.filter((s) => ACS.AU_STAGES[s].lv.includes(lv)); }
  function renderLvList() {
    const tasks = ACS.TASKS.filter((t) => t.type !== 'BE');
    $('#auKpis').innerHTML = `<div><b>${ACS.LV.length}</b><span>Lehrveran&shy;staltungen</span></div><div><b>${STAGE_IDS.length}</b><span>Ausbaustufen</span></div><div><b>${tasks.length}</b><span>Teilprojekte</span></div><div class="pk"><b>${tasks.filter(ACS.isPartnerTask).length}</b><span>unter Leitung dualer Partner</span></div>`;
    $('#auPartner').innerHTML = `<h3>${esc(ACS.AU_PARTNER.title)}</h3><ul>${ACS.AU_PARTNER.points.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ul>`;
    $('#auLvList').innerHTML = ACS.LV.map((l) => `<li class="lv" data-lv="${l.id}">
      <span class="lv-code">${esc(l.code)}</span>
      <span class="lv-name">${esc(l.name)}</span>
      <span class="lv-dots">${STAGE_IDS.map((s) => `<i data-s="${s}" class="${ACS.AU_STAGES[s].lv.includes(l.id) ? 'on' : ''}" title="${ACS.STAGES[s].key} ${esc(ACS.STAGES[s].short)}">${s}</i>`).join('')}</span>
      <span class="lv-text">${esc(l.text)}</span>
    </li>`).join('');
  }
  function updatePartner() { $('#auPartner').classList.toggle('hot', !!(step && step.def.partner) || !!demo.finale); }
  function updateLvList() {
    const stLv = ACS.AU_STAGES[stage].lv, hot = step ? step.def.lv : [];
    $$('#auLvList .lv').forEach((el) => {
      const id = el.dataset.lv;
      el.classList.toggle('stage', stLv.includes(id));
      el.classList.toggle('hot', hot.includes(id));
      el.classList.toggle('fin', !!demo.finale);
      el.classList.toggle('sel', id === selLv);
      $$('.lv-dots i', el).forEach((i) => i.classList.toggle('cur', Number(i.dataset.s) === stage));
    });
  }
  function renderMatrix() {
    const head = STAGE_IDS.map((s) => `<th title="${esc(ACS.STAGES[s].title)}">${ACS.STAGES[s].key}<br>${esc(ACS.STAGES[s].short)}</th>`).join('');
    const rows = ACS.LV.map((l) => `<tr><td><b>${esc(l.code)}</b> ${esc(l.name)}</td>${STAGE_IDS.map((s) => `<td class="${ACS.AU_STAGES[s].lv.includes(l.id) ? 'on' : ''}"></td>`).join('')}<td>${stagesOf(l.id).length}</td></tr>`).join('');
    const foot = `<tr><td>Lehrveranstaltungen je Stufe</td>${STAGE_IDS.map((s) => `<td>${ACS.AU_STAGES[s].lv.length}</td>`).join('')}<td></td></tr><tr class="mx-ph"><td>Projektphase</td>${STAGE_IDS.map((s) => `<td class="ph-${stagePhase(s)}">${esc(PHASE_TXT[stagePhase(s)])}<br><small>${mmyy(SCH.stages[s].start)} – ${mmyy(SCH.stages[s].end)}</small></td>`).join('')}<td></td></tr><tr class="mx-p"><td>Teilprojekte unter Leitung dualer Partner</td>${STAGE_IDS.map((s) => `<td>${ACS.TASKS.filter((t) => t.stage === s && t.type !== 'BE' && ACS.isPartnerTask(t)).length}</td>`).join('')}<td></td></tr>`;
    $('#auMatrixBody').innerHTML = `<table class="mx"><thead><tr><th></th>${head}<th>Stufen</th></tr></thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table>`;
  }

  function renderNow() {
    const st = ACS.STAGES[stage];
    $('#auNow').innerHTML = `<span class="k">${st.key}</span><span class="t">${esc(st.title)}</span>${demo.finale ? '<span class="m">Demo abgeschlossen</span>' : demo.on ? '<span class="m">Demo läuft · → nächste Stufe · Esc beendet</span>' : '<span class="m">Stufe links wählen · ▶ Demo startet die Führung</span>'}`;
  }
  function refreshPanels() { updateStageList(); updateLvList(); updatePartner(); renderNow(); }

  // ---------------------------------------------------------------------------
  // Ausbaustufe in der Simulation aufbauen und den passenden Betrieb starten
  function setStage(s) {
    stage = s; ACS.store.set('au-stage', s);
    const au = ACS.AU_STAGES[s], script = ACS.AU_DEMO[s] || { steps: [] };
    sim = new ACS.Sim(au.sim, { target: 0, dump: 'A' });
    sim.on('*', onSimEvent);
    sim.on('obstacles', () => (obstaclesChanged = true));
    scene.build(sim);
    endStep(true);
    demo.script = { kind: script.obstacle || null };
    if (script.mission) { sim.mission.target = 0; sim.startMission(script.mission === 'replay'); }
    if (sim.drone) { sim.drone.nextT = 5; sim.addObstacle(0.15, 0.62, 'box'); }
    insets = s === 0 ? ['ceil'] : s >= 5 ? ['exc', 'drone', 'd1'] : s >= 4 ? ['exc', 'd1', 'd2'] : ['exc', 'd1'];
    refreshPanels();
  }

  // ---------------------------------------------------------------------------
  // Kamera
  const CAMS = {
    overview: () => ({ p: [0.4, 4.4, 5.3], t: [0, 0, 0.15] }),
  };
  function tweenTo(p, t, dur = 1.1) { tween = { p0: scene.camera.position.clone(), t0: scene.controls.target.clone(), p1: p, t1: t, k: 0, dur }; }
  function focusOffset(veh) {
    if (veh === 'cc') return { p: new THREE.Vector3(-2.7, 1.9, 2.4), t: new THREE.Vector3(-4.0, 0.9, 0.4) };
    if (veh === 'overview') { const c = CAMS.overview(); return { p: new THREE.Vector3(...c.p), t: new THREE.Vector3(...c.t) }; }
    const P = scene.vehPos(veh);
    if (veh === 'drone') return { p: P.clone().add(new THREE.Vector3(0.9, 0.35, 1.0)), t: P.clone().add(new THREE.Vector3(0, -0.1, 0)) };
    if (veh === 'exc') return { p: P.clone().add(new THREE.Vector3(1.1, 0.75, 1.0)), t: P.clone().add(new THREE.Vector3(0.25, -0.05, -0.25)) };
    return { p: P.clone().add(new THREE.Vector3(0.75, 0.6, 0.8)), t: P.clone() };
  }
  // Demo ohne Schritt: langsame Umrundung der Baustelle
  function demoCam(dt) {
    demo.orbit += dt * 0.06;
    const r = 5.6, a = demo.orbit, p = new THREE.Vector3(Math.sin(a) * r * 0.85, 3.3 + 0.6 * Math.sin(a * 0.7), Math.cos(a) * r * 0.75), t = new THREE.Vector3(-0.2, 0, 0);
    if (demo.resumeCam) { demo.resumeCam = false; tweenTo(p, t, 2.0); return; }
    if (!tween) { scene.camera.position.lerp(p, Math.min(1, dt * 1.5)); scene.controls.target.lerp(t, Math.min(1, dt * 1.5)); }
  }

  // ---------------------------------------------------------------------------
  // Demo-Schritt: Simulation anhalten, Bauteile hervorheben, Funktion erklären
  function startStep(def, ctxId) {
    let veh = def.focus;
    if (veh === 'auto' || /^d\d/.test(veh)) veh = ctxId && /^d\d/.test(ctxId) ? ctxId : veh === 'auto' ? ctxId || 'd1' : veh;
    const ctxVeh = veh === 'exc' || veh === 'overview' || veh === 'cc' ? ctxId : veh;
    const items = def.items.filter((c) => scene.findParts(c, VEH_OF(c, ctxVeh)).length);
    step = { def, ctx: ctxId, ctxVeh, items, t: 0, dur: 14 };
    scene.clearHighlight(); scene.hl = [];
    items.forEach((c) => scene.findParts(c, VEH_OF(c, ctxVeh)).forEach((p) => {
      const mats = []; p.obj.traverse((m) => { if (m.isMesh && m.material && m.material.emissive) { m.userData.em = m.userData.em || { c: m.material.emissive.getHex(), i: m.material.emissiveIntensity }; m.material.emissive.set(0xffb000); mats.push(m.material); } });
      const helper = new THREE.BoxHelper(p.obj, 0xffb000); helper.material.depthTest = false; helper.renderOrder = 10; scene.scene.add(helper); scene.hl.push({ p, mats, helper });
    }));
    const f = focusOffset(veh); tweenTo(f.p, f.t, 1.2);
    const steps = (ACS.AU_DEMO[stage] || { steps: [] }).steps;
    demo.shown++;
    $('#auStepTag').textContent = `${ACS.STAGES[stage].key} · ${PHASE_TXT[stagePhase(stage)]} · Schritt ${demo.shown} von ${steps.length}`;
    $('#auStepWho').textContent = def.who || '';
    $('#auStepTitle').textContent = def.title;
    $('#auStepCap').textContent = def.caption;
    $('#auStepFunc').textContent = def.func;
    $('#auStepPartner').hidden = !def.partner; $('#auStepPartnerText').textContent = def.partner || '';
    $('#auStepLv').innerHTML = def.lv.map((id) => `<span class="lvb">${esc(ACS.lvById(id).code)} · ${esc(lvName(id))}</span>`).join('');
    $('#auStep').hidden = false;
    $('#auCallouts').innerHTML = '';
    refreshPanels();
  }
  function endStep(silent) {
    if (!step) return;
    step = null; scene.clearHighlight(); $('#auStep').hidden = true; $('#auCallouts').innerHTML = '';
    demo.lastEnd = demo.t;
    if (demo.on && !demo.queue.length) demo.resumeCam = true;
    if (!silent) refreshPanels();
  }
  function renderCallouts() {
    const host = $('#auCallouts');
    if (!step) { host.innerHTML = ''; return; }
    const W = host.clientWidth, H = host.clientHeight, bottom = H - $('#auStep').offsetHeight - 30;
    const list = step.items.map((c) => {
      const ctr = scene.partCenter(c, VEH_OF(c, step.ctxVeh)); if (!ctr) return null;
      return { c, info: ACS.COMP3D[c], p: scene.project(ctr) };
    }).filter((x) => x && !x.p.behind);
    const BW = Math.min(270, W * 0.26);
    host.innerHTML = `<svg class="co-svg" width="${W}" height="${H}"></svg>` + list.map((it) => `<div class="co" style="width:${BW}px"><b>${esc(it.info.name)}</b><span>${esc(it.info.text)}</span></div>`).join('');
    const boxes = $$('.co', host);
    let svg = '';
    [[list.filter((x) => x.p.x < W / 2), 14], [list.filter((x) => x.p.x >= W / 2), W - BW - 14]].forEach(([col, x]) => {
      col.sort((a, b) => a.p.y - b.p.y);
      const hs = col.map((it) => boxes[list.indexOf(it)].offsetHeight);
      const rest = (k) => hs.slice(k).reduce((a, b) => a + b + 10, -10);
      let y = 56;
      col.forEach((it, k) => {
        y = Math.max(y, Math.min(it.p.y - hs[k] / 2, bottom - rest(k)));
        const el = boxes[list.indexOf(it)]; el.style.left = x + 'px'; el.style.top = y + 'px';
        const ax = x === 14 ? x + BW : x, ay = y + Math.min(24, hs[k] / 2);
        svg += `<line x1="${ax}" y1="${ay}" x2="${it.p.x}" y2="${it.p.y}"/><circle cx="${it.p.x}" cy="${it.p.y}" r="5"/>`;
        y += hs[k] + 10;
      });
    });
    host.querySelector('svg').innerHTML = svg;
  }

  // ---------------------------------------------------------------------------
  // Ereignisse der Simulation → Demo-Schritte und Drehbuch (Hindernis auf der Route)
  function onSimEvent(ev, data) {
    if (ev === 'log') return;
    if (ev === 'dmp.depart' && demo.script.kind && !demo.script.placed) { demo.script.placed = true; demo.script.placeAt = demo.t + 2.0; demo.script.dmp = data.id; }
    if (demo.on) queueStep(ev, data && data.id);
  }
  function queueStep(ev, id) {
    const def = (ACS.AU_DEMO[stage] || { steps: [] }).steps.find((f) => f.on === ev && !demo.seen.has(f.on) && (!f.after || demo.seen.has(f.after)));
    if (def) { demo.seen.add(def.on); demo.queue.push({ def, id }); }
  }
  function placeOnRoute(id) {
    const d = sim.dumpers.find((x) => x.id === id); if (!d || !d.path) return;
    let acc = 0;
    for (let i = d.pi; i < d.path.length - 1; i++) {
      acc += Math.hypot(d.path[i + 1].x - d.path[i].x, d.path[i + 1].z - d.path[i].z);
      if (acc > 0.85 && d.path.length - i > 25) { sim.addObstacle(d.path[i].x, d.path[i].z, 'drum'); return; }
    }
  }
  function scriptTick() {
    const S = demo.script;
    if (S.placeAt && demo.t > S.placeAt) { S.placeAt = 0; placeOnRoute(S.dmp); S.clearAt = S.kind === 'stop' ? demo.t + 9 : 0; }
    if (S.clearAt && demo.t > S.clearAt && !step) { S.clearAt = 0; sim.log('Command Center: Bediener räumt das Hindernis', 'info'); sim.clearUserObstacles(); }
  }

  // ---------------------------------------------------------------------------
  // Demo: alle Stufen nacheinander, je Stufe die Schritte des Drehbuchs
  function startDemo(from = 0) {
    hideFinale();
    demo.on = true; demo.done = new Set(); document.body.classList.add('demo-on');
    paused = false; updatePauseBtn();
    $('#auDemoBtn').textContent = '■ Demo beenden';
    runDemoStage(from);
  }
  function runDemoStage(s) {
    demo.t = 0; demo.seen = new Set(); demo.queue = []; demo.shown = 0; demo.lastEnd = 0; demo.started = false;
    setStage(s);
    demo.resumeCam = true;
    const st = ACS.STAGES[s], intro = $('#auIntro');
    intro.hidden = true; void intro.offsetWidth;
    intro.innerHTML = `<div class="ik">Ausbaustufe ${st.id} · ${esc(PHASE_TXT[stagePhase(s)])} · ${mmyy(SCH.stages[s].start)} – ${mmyy(SCH.stages[s].end)}</div><div class="it">${esc(st.title)}</div>`;
    intro.hidden = false;
  }
  function nextDemoStage(dir = 1) {
    demo.done.add(stage);
    const n = stage + dir;
    if (n > LAST) return showFinale();
    runDemoStage(Math.max(0, n));
  }
  function stopDemo() {
    if (!demo.on && !demo.finale) return;
    demo.on = false; demo.queue = []; endStep(true); hideFinale();
    document.body.classList.remove('demo-on'); $('#auIntro').hidden = true;
    $('#auDemoBtn').textContent = '▶ Demo';
    const c = CAMS.overview(); tweenTo(new THREE.Vector3(...c.p), new THREE.Vector3(...c.t), 1.2);
    refreshPanels();
  }
  function demoTick(dt) {
    demo.t += dt;
    if (!demo.started && demo.t > 1.2) { demo.started = true; queueStep('demo.start', null); }
    (ACS.AU_DEMO[stage] || { steps: [] }).steps.forEach((f) => { const m = /^t:([\d.]+)$/.exec(f.on); if (m && demo.t > Number(m[1])) queueStep(f.on, null); });
    if (!step && demo.queue.length && !tween) { const q = demo.queue.shift(); startStep(q.def, q.id); return; }
    const steps = (ACS.AU_DEMO[stage] || { steps: [] }).steps;
    const allSeen = steps.every((f) => demo.seen.has(f.on));
    if (!step && !demo.queue.length && ((allSeen && demo.t - demo.lastEnd > 5) || demo.t > 110)) nextDemoStage(1);
  }

  // Abschlussbild: alle Lehrveranstaltungen
  function showFinale() {
    endStep(true);
    demo.done.add(stage); demo.on = false; demo.finale = { t: 0 };
    const tasks = ACS.TASKS.filter((t) => t.type !== 'BE'), cnt = (ty) => tasks.filter((t) => t.type === ty).length;
    $('#auFinale').innerHTML = `<div class="af-card">
      <h2>${esc(ACS.AU_FINALE.title)}</h2>
      <p>${esc(ACS.AU_FINALE.caption)}</p>
      <div class="af-grid">${ACS.LV.map((l) => `<div>${esc(l.name)}<span>${stagesOf(l.id).length} von ${STAGE_IDS.length} Stufen</span></div>`).join('')}</div>
      <div class="af-nums">
        <div><b>${STAGE_IDS.length}</b><span>Ausbaustufen</span></div>
        <div><b>${tasks.length}</b><span>Teilprojekte</span></div>
        <div><b>${cnt('SC')}</b><span>Study Challenges</span></div>
        <div><b>${cnt('HK')}</b><span>Hackathons</span></div>
        <div><b>${cnt('SA') + cnt('PR')}</b><span>Studien- und Projektarbeiten</span></div>
        <div><b>${tasks.filter(ACS.isPartnerTask).length}</b><span>unter Leitung dualer Partner</span></div>
      </div>
      <div class="af-phase"><span>${esc(PRJ.pre.name)} ${mmyy(START)} – ${mmyy(PRE_END)}</span> ${esc(PRJ.pre.fin)} · <span>${esc(PRJ.fund.name)} ${mmyy(FUND0)} – ${mmyy(FUND1)}</span> Abschluss ${STAGE_IDS.filter((s) => stagePhase(s) !== 'pre').map((s) => ACS.STAGES[s].key).join(', ')}, ${esc(PRJ.after.name)}</div>
      <div class="af-partner"><span>Duale Partner</span><div>${ACS.AU_PARTNER.points.map(([k]) => esc(k)).join(' · ')}</div></div>
      <div class="af-foot">Klick oder Leertaste: Demo beenden · startet sonst nach 30 s neu</div>
    </div>`;
    $('#auFinale').hidden = false;
    refreshPanels();
  }
  function hideFinale() { demo.finale = null; $('#auFinale').hidden = true; }

  // ---------------------------------------------------------------------------
  // Anzeigen im 3D-Fenster
  function renderLabels() {
    const host = $('#auLabels');
    if (!showLabels || step || demo.finale) { host.innerHTML = ''; return; }
    const out = [];
    const tag = (pos, html, cls = '') => { const p = scene.project(pos); if (!p.behind) out.push(`<div class="lbl ${cls}" style="left:${p.x}px;top:${p.y}px">${html}</div>`); };
    tag(scene.vehPos('exc').setY(0.5), `Bagger · ${esc(sim.exc.statusText)}`);
    sim.dumpers.forEach((d) => tag(scene.vehPos(d.id).setY(0.42), `${esc(d.name)} · ${esc(d.statusText)}`, d.blocked || d.conflictWith ? 'warn' : ''));
    if (sim.foreign) tag(scene.vehPos('veh').setY(0.35), 'Radlader (nicht vernetzt)', 'mut');
    if (sim.drone && sim.drone.state !== 'pad') tag(scene.vehPos('drone').setY(sim.drone.y + 0.15), `Drohne · ${esc(sim.drone.statusText)}`);
    if (stage === 0) tag(scene.vehPos('cc').setY(1.9), 'Command Center');
    const det = sim.exc.det;
    if (sim.caps.perception && det) {
      tag(new THREE.Vector3(det.pile.x, det.pile.h + 0.08, det.pile.z), `Haufen erkannt · ${ACS.fmtNum(det.pile.V, 1)} l · ${Math.round(det.pile.conf * 100)} %`, 'det');
      if (det.dumper) tag(new THREE.Vector3(det.dumper.x, 0.32, det.dumper.z), `Mulde erkannt · Δ ${Math.round(det.dumper.err * 1000)} mm`, 'det2');
    }
    host.innerHTML = out.join('');
  }
  function renderHUD() {
    const st = ACS.STAGES[stage], k = sim.kpis();
    let s = `${st.key} · ${st.short}   t = ${Math.floor(sim.t / 60)}:${String(Math.floor(sim.t % 60)).padStart(2, '0')}${paused ? '  ⏸' : ''}${demo.on && !step ? '  ⏩ Zeitraffer 2×' : ''}`;
    if (stage > 0) s += `\nFuhren ${k.delivered} · ${ACS.fmtNum(k.liters, 1)} l transportiert · Kollisionen ${k.collisions}`;
    $('#auHud').textContent = s;
  }
  function updatePauseBtn() { $('#auPause').textContent = paused ? '▶ Weiter' : '⏸ Pause'; }

  // ---------------------------------------------------------------------------
  function frame(ts) {
    requestAnimationFrame(frame);
    const dtReal = Math.min(0.05, (ts - (lastFrame || ts)) / 1000); lastFrame = ts;
    if (tween) {
      tween.k += dtReal / tween.dur; const s = ACS.smooth(Math.min(1, tween.k));
      scene.camera.position.lerpVectors(tween.p0, tween.p1, s); scene.controls.target.lerpVectors(tween.t0, tween.t1, s);
      if (tween.k >= 1) tween = null;
    }
    const frozen = !!step || !!demo.finale;
    if (step) {
      step.t += dtReal;
      $('#auStepBar').style.width = Math.min(100, (step.t / step.dur) * 100) + '%';
      if (step.t > step.dur) endStep();
    } else if (demo.finale) {
      if ((demo.finale.t += dtReal) > 30) startDemo(0);
    } else if (!paused) {
      // genau die vergangene Zeit simulieren (Teilschritte ≤ 1/60 s); Demo zwischen den Schritten im Zeitraffer
      const T = dtReal * speed * (demo.on ? 2 : 1), n = Math.max(1, Math.min(24, Math.ceil(T * 60 - 1e-6)));
      if (T > 0) for (let i = 0; i < n; i++) sim.step(T / n);
      scriptTick();
      if (demo.on) { demoTick(dtReal * speed); if (!step) demoCam(dtReal); } else demo.t += dtReal * speed;
    }
    scene.controls.update();
    scene.update(sim, frozen || paused ? 0 : dtReal * speed, { sensors: true, paths: true, obstaclesChanged, pulse: dtReal });
    obstaclesChanged = false;
    const rects = scene.render(showInsets && !frozen ? insets : [], { map: showMap && !frozen });
    $('#auInsetLbls').innerHTML = rects.map((r) => `<div class="inset-lbl" style="left:${r.x}px;top:${r.y - 21}px">${INSET_NAMES[r.kind]}</div>` + (r.kind === 'map' ? '' : `<div class="inset-frame" style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px"></div>`)).join('');
    placeMap(rects.find((r) => r.kind === 'map'));
    if ((monT += dtReal) > 0.5) { monT = 0; scene.drawMonitors(sim); }
    if (step) renderCallouts();
    renderLabels();
    if ((uiT += dtReal) > 0.25) { uiT = 0; renderHUD(); if (!mapEl.hidden) ACS.drawMap(mapEl, sim); }
  }
  // Lagebild (Karte des Command Centers) als Fenster rechts neben den Kamerabildern
  function placeMap(r) {
    const was = mapEl.hidden; mapEl.hidden = !r; if (!r) return;
    const s = mapEl.style, w = r.w + 'px', h = r.h + 'px', l = r.x + 'px', t = r.y + 'px';
    if (s.width !== w || s.height !== h || s.left !== l || s.top !== t || was) { Object.assign(s, { width: w, height: h, left: l, top: t }); ACS.drawMap(mapEl, sim); }
  }

  // ---------------------------------------------------------------------------
  // Kopfzeile: Version, Datum der letzten Änderung, Hell/Dunkel
  const THEMES = [['auto', '◐ Auto'], ['light', '☀ Hell'], ['dark', '☾ Dunkel']];
  const darkQuery = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : darkQuery.matches; };
  function applyTheme(t) {
    if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    $('#themeBtn').textContent = THEMES.find((x) => x[0] === t)[1];
    if (scene) scene.setTheme(isDark());
  }
  function showLastModified() {
    const set = (t) => $$('.last-modified').forEach((el) => (el.textContent = new Date(t).toLocaleDateString('de-DE')));
    set(Date.parse(document.lastModified) || Date.now());
    if (!location.protocol.startsWith('http')) return;
    const urls = [location.href, ...[...document.scripts].map((s) => s.src), ...[...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href)]
      .filter((u) => u && new URL(u).origin === location.origin);
    Promise.all(urls.map((u) => fetch(u, { method: 'HEAD', cache: 'no-store' }).then((r) => Date.parse(r.headers.get('Last-Modified')) || 0, () => 0)))
      .then((ts) => { const t = Math.max(...ts); if (t) set(t); });
  }

  window.addEventListener('DOMContentLoaded', () => {
    $$('.version').forEach((el) => (el.textContent = ACS.VERSION));
    showLastModified();
    renderTimeline(); renderStageList(); renderLvList(); renderMatrix();
    applyTheme(document.documentElement.dataset.theme || 'auto');
    $('#themeBtn').addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme || 'auto';
      const next = THEMES[(THEMES.findIndex((x) => x[0] === cur) + 1) % THEMES.length][0];
      ACS.store.set('theme', next); applyTheme(next);
    });
    darkQuery.addEventListener('change', () => { if (!document.documentElement.dataset.theme && scene) scene.setTheme(isDark()); });

    // Linke Spalte
    $('#auStageList').addEventListener('click', (e) => {
      const li = e.target.closest('.st'); if (!li) return;
      const s = Number(li.dataset.stage);
      if (demo.on) { demo.done.add(stage); runDemoStage(s); } else if (s !== stage) setStage(s); else refreshPanels();
    });
    $('#auExpand').addEventListener('click', () => { expandAll = !expandAll; updateStageList(); });
    // Rechte Spalte: Lehrveranstaltung auswählen → beteiligte Stufen markieren
    $('#auLvList').addEventListener('click', (e) => { const li = e.target.closest('.lv'); if (!li) return; selLv = selLv === li.dataset.lv ? null : li.dataset.lv; refreshPanels(); });
    $('#auMatrixBtn').addEventListener('click', () => $('#auMatrix').showModal());
    $('#auMatrixClose').addEventListener('click', () => $('#auMatrix').close());

    if (!window.THREE) { $('#auView').innerHTML = '<div class="no3d">three.js konnte nicht geladen werden – für die 3D-Simulation wird eine Internetverbindung benötigt.</div>'; refreshPanels(); return; }
    scene = new ACS.Scene3D($('#auView'));
    scene.setTheme(isDark());

    $('#auDemoBtn').addEventListener('click', () => (demo.on || demo.finale ? stopDemo() : startDemo(0)));
    $('#auInsets').addEventListener('change', (e) => (showInsets = e.target.checked));
    $('#auLabelsChk').addEventListener('change', (e) => (showLabels = e.target.checked));
    $('#auMapChk').addEventListener('change', (e) => (showMap = e.target.checked));
    $('#auSpeed').addEventListener('change', (e) => (speed = Number(e.target.value)));
    $('#auPause').addEventListener('click', () => { paused = !paused; updatePauseBtn(); });
    $('#auStep').addEventListener('click', () => endStep());
    $('#auFinale').addEventListener('click', stopDemo);
    addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || $('#auMatrix').open) return;
      if (e.code === 'Escape') { stopDemo(); return; }
      if (e.code === 'Space') { e.preventDefault(); if (demo.finale) stopDemo(); else if (step) endStep(); else { paused = !paused; updatePauseBtn(); } return; }
      if (e.code === 'KeyP') { paused = !paused; updatePauseBtn(); return; }
      if (demo.on && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) { e.preventDefault(); nextDemoStage(e.code === 'ArrowRight' ? 1 : -1); }
    });
    new ResizeObserver(() => scene.resize()).observe($('#auView'));
    setStage(stage);
    const c = CAMS.overview(); scene.camera.position.set(...c.p); scene.controls.target.set(...c.t);
    // Direktlinks: auconsi.html#demo (Demo ab S0), #demo3 (ab Stufe 3), #s2 (Stufe 2)
    const m = /^(demo|s)(\d)?$/.exec(location.hash.slice(1));
    if (m && m[1] === 'demo') startDemo(m[2] ? Math.min(LAST, Number(m[2])) : 0);
    else if (m && m[2]) setStage(Math.min(LAST, Number(m[2])));
    requestAnimationFrame(frame);
  });

  // für Tests in der Browser-Konsole
  ACS.AuConSite = { sim: () => sim, scene: () => scene, demo, startDemo, stopDemo, step: () => step };
})();
