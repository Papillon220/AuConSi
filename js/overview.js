/* ==========================================================================
   AutoConSim – Reiter „Overview“: Vorhaben, Ausbaustufen, Lead, Kosten,
   Systemarchitektur und abgeleitete Timeline
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS, P = ACS.Plan, esc = ACS.esc;
  let sel = ACS.store.get('ov-stage', 0); // gewählte Ausbaustufe
  let leadFilter = 'all';
  let costTable = false;

  const leadSelect = (val, attrs) =>
    `<select class="lead-sel" ${attrs} data-lead="${val}">${ACS.LEADS.map((l) => `<option value="${l.id}"${l.id === val ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`;
  const leadDot = (id) => `<span class="lead-dot" style="--c:var(${ACS.LEADS.find((l) => l.id === id).cssVar})"></span>`;
  const dim = (lead) => (leadFilter !== 'all' && lead !== leadFilter ? ' dim' : '');

  // ---------------------------------------------------------------------------
  function renderKPIs() {
    const m = P.costMatrix(), total = m.reduce((a, r) => a + r.total, 0);
    const per = Object.fromEntries(ACS.LEADS.map((l) => [l.id, m.reduce((a, r) => a + r[l.id], 0)]));
    const sch = P.schedule(), months = Math.round((sch.end - sch.start) / (30.44 * 864e5));
    const rest = P.o.budget - total;
    const tasks = P.tasks().filter((t) => t.type !== 'BE');
    const cnt = (ty) => tasks.filter((t) => t.type === ty).length;
    const years = P.costPerYear();
    ACS.$('#ovKpis').innerHTML = `
      <div class="kpi"><div class="kpi-k">Gesamtkosten (Schätzung)</div><div class="kpi-v">${ACS.fmtEUR(total)}</div>
        <div class="kpi-s">${ACS.LEADS.map((l) => `<span class="${dim(l.id)}">${leadDot(l.id)}${esc(l.name)} ${ACS.fmtK(per[l.id])}</span>`).join('')}</div></div>
      <div class="kpi"><div class="kpi-k">Budget</div><div class="kpi-v ${rest < 0 ? 'neg' : ''}">${rest < 0 ? '⚠ ' : ''}${ACS.fmtEUR(rest)}</div>
        <div class="kpi-s"><span>${rest < 0 ? 'Überschreitung' : 'verbleibend'} von ${ACS.fmtEUR(P.o.budget)}</span></div></div>
      <div class="kpi"><div class="kpi-k">Mittelabfluss je Jahr</div><div class="kpi-v sm">${Object.entries(years).map(([y, v]) => `<span>${y}: <b>${ACS.fmtK(v)}</b></span>`).join('')}</div>
        <div class="kpi-s"><span>fällig zu Beginn der Beschaffung je Stufe</span></div></div>
      <div class="kpi"><div class="kpi-k">Projektlaufzeit</div><div class="kpi-v">${months} Monate</div>
        <div class="kpi-s"><span>${ACS.fmtDate(sch.start)} – ${ACS.fmtDate(sch.end)}</span></div></div>
      <div class="kpi"><div class="kpi-k">Teilprojekte</div><div class="kpi-v">${tasks.length}</div>
        <div class="kpi-s"><span>${cnt('SC')} Study Challenges · ${cnt('HK')} Hackathons · ${cnt('SA') + cnt('PR')} Arbeiten</span></div></div>`;
  }

  function renderStrip() {
    const sch = P.schedule();
    ACS.$('#ovStrip').innerHTML = ACS.STAGES.map((st) => {
      const lead = P.stageLead(st.id), s = sch.stages[st.id];
      return `<button class="stage-card${st.id === sel ? ' active' : ''}${dim(lead)}" data-stage="${st.id}">
        <span class="st-key">${st.key}</span>
        <span class="st-title">${esc(st.title)}</span>
        <span class="st-meta">${leadDot(lead)}${esc(ACS.leadName(lead))}</span>
        <span class="st-meta">${ACS.fmtEUR(P.stageCost(st.id))} · ${ACS.fmtMonth(s.start)}–${ACS.fmtMonth(s.end)}</span>
      </button>`;
    }).join('<span class="st-arrow" aria-hidden="true">›</span>');
  }

  function renderDetail() {
    const st = ACS.STAGES[sel], lead = P.stageLead(sel), sch = P.schedule();
    const comps = P.comps(sel), tasks = P.tasks(sel);
    const sum = comps.reduce((a, c) => a + P.cost(c), 0);
    const compRows = comps.map((c) => `<tr class="${dim(c.lead)}">
        <td class="wrap">${esc(c.name)}</td><td>${esc(c.cat)}</td><td>${esc(ACS.VEH[c.veh])}</td>
        <td class="num"><input type="number" min="0" step="1" value="${c.qty}" data-comp="${c.id}" data-k="qty" class="in-num"></td>
        <td class="num"><input type="number" min="0" step="10" value="${c.price}" data-comp="${c.id}" data-k="price" class="in-num wide"></td>
        <td class="num"><b>${ACS.fmtEUR(P.cost(c))}</b></td>
        <td>${leadSelect(c.lead, `data-comp="${c.id}" data-k="lead"`)}</td>
        <td><select data-comp="${c.id}" data-k="status" class="status-sel s-${c.status}">${ACS.STATUS.map(([k, n]) => `<option value="${k}"${k === c.status ? ' selected' : ''}>${n}</option>`).join('')}</select></td>
      </tr>`).join('');
    const taskRows = tasks.map((t) => {
      const r = sch.tasks[t.id];
      return `<tr class="${dim(t.lead)}${sch.crit.has(t.id) ? ' crit' : ''}">
        <td><span class="tp-id">${t.id}</span></td>
        <td class="wrap"><b>${esc(t.title)}</b>${t.desc ? `<div class="tp-desc">${esc(t.desc)}</div>` : ''}<div class="chips sm">${t.comp.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div></td>
        <td><span class="type-badge t-${t.type}">${ACS.TASK_TYPES[t.type]}</span></td>
        <td class="num"><input type="number" min="0.2" max="60" step="1" value="${t.weeks}" data-task="${t.id}" data-k="weeks" class="in-num"></td>
        <td class="num">${ACS.fmtDate(r.start)}<br><span class="muted">${ACS.fmtDate(r.end)}</span></td>
        <td class="muted">${t.deps.join(', ') || '–'}</td>
        <td>${leadSelect(t.lead, `data-task="${t.id}" data-k="lead"`)}</td>
      </tr>`;
    }).join('');
    ACS.$('#ovDetail').innerHTML = `
      <div class="det-head">
        <div><div class="det-key">Ausbaustufe ${st.id}</div><h2>${esc(st.title)}</h2></div>
        <label class="inline-sel">Lead ${leadSelect(lead, 'data-stagelead="1"')}</label>
        ${st.sim ? `<button class="btn primary" data-gosim="${st.id}">▶ In der Simulation ansehen</button>` : '<span class="muted">nicht simuliert (Laboraufbau)</span>'}
      </div>
      <p class="det-sum">${esc(st.summary)}</p>
      <div class="det-cols">
        <div><h3>Ziele</h3><ul class="goals">${st.goals.map((g) => `<li>${esc(g)}</li>`).join('')}</ul><p class="det-res"><b>Ergebnis:</b> ${esc(st.result)}</p></div>
        <div><h3>Benötigte Kompetenzen</h3><div class="comp-grid">${ACS.COMPETENCES[sel].map(([k, v]) => `<div class="comp-item"><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}</div></div>
      </div>
      <h3 class="sec">Teilprojekte <span class="muted">· Dauer editierbar, Termine werden abgeleitet · <span class="crit-key"></span> kritischer Pfad</span></h3>
      <div class="table-wrap tall"><table class="ov-table"><thead><tr><th>ID</th><th>Teilprojekt</th><th>Format</th><th class="num">Wochen</th><th class="num">Start / Ende</th><th>nach</th><th>Lead</th></tr></thead><tbody>${taskRows}</tbody></table></div>
      <h3 class="sec">Komponenten &amp; Kosten <span class="muted">· Summe Stufe ${st.id}: <b>${ACS.fmtEUR(sum)}</b> (Schätzwerte netto, editierbar)</span></h3>
      <div class="table-wrap tall"><table class="ov-table"><thead><tr><th>Komponente</th><th>Kategorie</th><th>Einsatz</th><th class="num">Menge</th><th class="num">Einzelpreis €</th><th class="num">Summe</th><th>Lead</th><th>Status</th></tr></thead><tbody>${compRows}</tbody></table></div>`;
  }

  // ---------------------------------------------------------------------------
  // Kosten je Stufe, gestapelt nach Partner
  function renderCost() {
    const host = ACS.$('#ovCost'), m = P.costMatrix();
    ACS.$('#ovCostLegend').innerHTML = ACS.LEADS.map((l) => `<span class="${dim(l.id)}"><i class="sw box" style="--c:var(${l.cssVar})"></i>${esc(l.name)}</span>`).join('');
    if (costTable) {
      host.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Stufe</th>${ACS.LEADS.map((l) => `<th class="num">${esc(l.name)}</th>`).join('')}<th class="num">Summe</th></tr></thead><tbody>
        ${m.map((r) => `<tr><td>${ACS.STAGES[r.stage].key} ${esc(ACS.STAGES[r.stage].short)}</td>${ACS.LEADS.map((l) => `<td class="num">${ACS.fmtEUR(r[l.id])}</td>`).join('')}<td class="num"><b>${ACS.fmtEUR(r.total)}</b></td></tr>`).join('')}
        <tr><td><b>Gesamt</b></td>${ACS.LEADS.map((l) => `<td class="num"><b>${ACS.fmtEUR(m.reduce((a, r) => a + r[l.id], 0))}</b></td>`).join('')}<td class="num"><b>${ACS.fmtEUR(m.reduce((a, r) => a + r.total, 0))}</b></td></tr></tbody></table></div>`;
      return;
    }
    const W = 560, H = 250, L = 52, B = 40, T = 22, max = Math.max(1000, ...m.map((r) => r.total));
    const step = max > 12000 ? 5000 : max > 5000 ? 2000 : 1000, top = Math.ceil(max / step) * step;
    const y = (v) => H - B - (v / top) * (H - B - T), bw = Math.min(52, ((W - L - 10) / m.length) * 0.56);
    let s = '';
    for (let v = 0; v <= top; v += step) s += `<line x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v / 1000}k</text>`;
    m.forEach((r, i) => {
      const cx = L + ((i + 0.5) * (W - L - 10)) / m.length, x = cx - bw / 2;
      let acc = 0;
      const segs = ACS.LEADS.filter((l) => r[l.id] > 0);
      segs.forEach((l, j) => {
        const y0 = y(acc), y1 = y(acc + r[l.id]); acc += r[l.id];
        const isTop = j === segs.length - 1, h = Math.max(0, y0 - y1 - (j > 0 ? 2 : 0));
        const yy = y1;
        s += isTop
          ? `<path d="M${x},${yy + h} V${yy + 4} Q${x},${yy} ${x + 4},${yy} H${x + bw - 4} Q${x + bw},${yy} ${x + bw},${yy + 4} V${yy + h} Z" fill="var(${l.cssVar})" class="bar-seg${dim(l.id)}" data-tip="${esc(`${ACS.STAGES[r.stage].key} ${ACS.STAGES[r.stage].short}\n${l.name}: ${ACS.fmtEUR(r[l.id])}\nStufe gesamt: ${ACS.fmtEUR(r.total)}`)}"/>`
          : `<rect x="${x}" y="${yy}" width="${bw}" height="${h}" fill="var(${l.cssVar})" class="bar-seg${dim(l.id)}" data-tip="${esc(`${ACS.STAGES[r.stage].key} ${ACS.STAGES[r.stage].short}\n${l.name}: ${ACS.fmtEUR(r[l.id])}\nStufe gesamt: ${ACS.fmtEUR(r.total)}`)}"/>`;
      });
      s += `<text x="${cx}" y="${y(r.total) - 6}" class="val" text-anchor="middle">${ACS.fmtK(r.total)}</text>`;
      s += `<text x="${cx}" y="${H - B + 16}" class="ax${r.stage === sel ? ' sel' : ''}" text-anchor="middle">${ACS.STAGES[r.stage].key}</text>`;
      s += `<text x="${cx}" y="${H - B + 30}" class="ax small" text-anchor="middle">${esc(ACS.STAGES[r.stage].short)}</text>`;
    });
    s += `<line x1="${L}" x2="${W - 6}" y1="${y(0)}" y2="${y(0)}" class="axis"/>`;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Kosten je Ausbaustufe nach Partner">${s}</svg>`;
  }

  // ---------------------------------------------------------------------------
  // Systemarchitektur (zeigt, was bis zur gewählten Stufe vorhanden ist)
  const ARCH = [
    { x: 300, y: 8, w: 400, h: 142, title: 'Command Center (PC-Arbeitsplatz)', st: 0, lines: [['Lagebild, Karte, Kamerabilder', 0], ['Not-Halt & Eingriff / Übernahme', 0], ['Teleoperation per Gamepad', 1], ['Simulink-Modelle · Digital Twin', 1], ['Missions- & Flottenmanager', 4], ['Baustellenkarte & Mengenbilanz', 5]] },
    { x: 20, y: 22, w: 230, h: 70, title: 'Deckenkameras', st: 0, lines: [['AprilTag-Ground-Truth', 0], ['Validierung der Lokalisierung', 0]] },
    { x: 750, y: 22, w: 230, h: 70, title: 'Entwicklung', st: 0, lines: [['MATLAB/Simulink → Codegenerierung', 1], ['ROS2-Pakete, Git, CI', 0]] },
    { x: 14, y: 210, w: 228, h: 160, title: 'Raupenbagger 1:12', st: 1, lines: [['Jetson Orin Nano · ROS2', 1], ['µC + Proportionalventile', 1], ['Pumpe, Zylinder, Drehwerk', 1], ['4× MM7.10 + Drehgeber', 2], ['Drucksensoren', 2], ['RGB-D-Kamera + 3D-Lidar', 3]] },
    { x: 254, y: 210, w: 228, h: 160, title: 'Dumper 1', st: 1, lines: [['Jetson Orin Nano · ROS2', 1], ['µC, Fahrantrieb, Kippzylinder', 1], ['MM7.10 + Radencoder', 2], ['6× Ultraschall', 2], ['2D-Lidar + Kamera', 3], ['Nav2 · Kollisionsvermeidung', 4]] },
    { x: 494, y: 210, w: 228, h: 160, title: 'Dumper 2', st: 4, lines: [['Jetson Orin Nano · ROS2', 4], ['MM7.10, Radencoder, Ultraschall', 4], ['2D-Lidar + Kamera', 4], ['V2V-Absichten über DDS', 4]] },
    { x: 734, y: 210, w: 120, h: 160, title: 'Drohne', st: 5, lines: [['Flugregler', 5], ['Companion', 5], ['Kamera', 5], ['Geofence', 5]] },
    { x: 866, y: 210, w: 120, h: 160, title: 'Radlader', st: 4, dashed: true, lines: [['nicht vernetzt', 4], ['Fernsteuerung', 4], ['wird per Lidar', 4], ['erkannt', 4]] },
  ];
  function renderArch() {
    let s = `<defs><marker id="arrA" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arch-arrow"/></marker></defs>`;
    // WLAN-Bus
    s += `<line x1="20" x2="980" y1="174" y2="174" class="arch-bus"/><text x="160" y="168" text-anchor="middle" class="arch-bus-t">Labor-WLAN · ROS2 / DDS · Zeitsynchronisation</text>`;
    s += `<line x1="500" x2="500" y1="150" y2="174" class="arch-link" marker-start="url(#arrA)"/>`;
    s += `<line x1="135" x2="135" y1="92" y2="174" class="arch-link" marker-start="url(#arrA)"/>`;
    ARCH.forEach((b) => {
      const on = b.st <= sel, now = b.st === sel;
      if (b.y > 150 && !b.dashed) s += `<line x1="${b.x + b.w / 2}" x2="${b.x + b.w / 2}" y1="174" y2="${b.y}" class="arch-link${on ? '' : ' off'}" marker-end="url(#arrA)"/>`;
      s += `<g class="arch-box${on ? '' : ' off'}${now ? ' now' : ''}${b.dashed ? ' dashed' : ''}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="9"/>`;
      s += `<text x="${b.x + 10}" y="${b.y + 19}" class="arch-title">${esc(b.title)}</text>`;
      b.lines.forEach(([t, st], i) => {
        const c = st > sel ? 'fut' : st === sel ? 'cur' : 'have';
        s += `<text x="${b.x + 10}" y="${b.y + 38 + i * 17}" class="arch-line ${c}">${st === sel ? '● ' : ''}${esc(t)}<tspan class="arch-st"> S${st}</tspan></text>`;
      });
      s += '</g>';
    });
    ACS.$('#ovArch').innerHTML = `<svg viewBox="0 0 1000 382" class="arch" role="img" aria-label="Systemarchitektur">${s}</svg>`;
    ACS.$('#ovArchStage').textContent = `bis Stufe ${sel}: ${ACS.STAGES[sel].short}`;
  }

  // ---------------------------------------------------------------------------
  // Gantt-Diagramm der abgeleiteten Timeline
  function renderGantt() {
    const host = ACS.$('#ovGantt'), sch = P.schedule();
    const W = Math.max(760, host.clientWidth || 1000), LW = 300, RH = 21, T = 34;
    const rows = [];
    ACS.STAGES.forEach((st) => {
      rows.push({ stage: st });
      P.tasks(st.id).forEach((t) => rows.push({ task: t, r: sch.tasks[t.id] }));
    });
    const H = T + rows.length * RH + 10;
    const t0 = new Date(sch.start.getFullYear(), sch.start.getMonth(), 1), t1 = new Date(sch.end.getFullYear(), sch.end.getMonth() + 1, 1);
    const xs = (d) => LW + ((d - t0) / (t1 - t0)) * (W - LW - 12);
    let s = `<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--panel-2)"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--muted)" stroke-width="2"/></pattern></defs>`;
    // Monats- und Jahresachse
    for (let d = new Date(t0); d < t1; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      const x = xs(d), xn = xs(new Date(d.getFullYear(), d.getMonth() + 1, 1));
      if (d.getMonth() === 0 || +d === +t0) s += `<text x="${x + 3}" y="12" class="ax yr">${d.getFullYear()}</text>`;
      s += `<line x1="${x}" x2="${x}" y1="${d.getMonth() === 0 ? 2 : 16}" y2="${H}" class="${d.getMonth() === 0 ? 'axis' : 'grid'}"/>`;
      if (xn - x > 18) s += `<text x="${(x + xn) / 2}" y="28" class="ax small" text-anchor="middle">${d.toLocaleDateString('de-DE', { month: xn - x > 34 ? 'short' : 'narrow' })}</text>`;
    }
    rows.forEach((row, i) => {
      const y = T + i * RH;
      if (row.stage) {
        const ss = sch.stages[row.stage.id];
        s += `<rect x="0" y="${y}" width="${W}" height="${RH}" class="g-stage-bg${row.stage.id === sel ? ' sel' : ''}" data-stage="${row.stage.id}"/>`;
        s += `<text x="8" y="${y + 15}" class="g-stage" data-stage="${row.stage.id}">${row.stage.key} · ${esc(row.stage.title)}</text>`;
        s += `<rect x="${xs(ss.start)}" y="${y + 8}" width="${Math.max(2, xs(ss.end) - xs(ss.start))}" height="5" rx="2" class="g-sum"/>`;
        return;
      }
      const t = row.task, r = row.r, x0 = xs(r.start), x1 = xs(r.end), crit = sch.crit.has(t.id);
      const tip = `${t.id} ${t.title}\n${ACS.TASK_TYPES[t.type]} · ${t.weeks} Wochen\n${ACS.fmtDate(r.start)} – ${ACS.fmtDate(r.end)}\nLead: ${ACS.leadName(t.lead)}${crit ? '\nauf dem kritischen Pfad' : ''}`;
      s += `<g class="g-row${dim(t.lead)}" data-tip="${esc(tip)}"><rect x="0" y="${y}" width="${W}" height="${RH}" class="g-hit"/>`;
      s += `<text x="20" y="${y + 14}" class="g-lbl"><tspan class="g-id">${t.id}</tspan> ${esc(t.title.length > 40 ? t.title.slice(0, 39) + '…' : t.title)}</text>`;
      const fill = t.type === 'BE' ? 'url(#hatch)' : `var(${ACS.LEADS.find((l) => l.id === t.lead).cssVar})`;
      s += `<rect x="${x0}" y="${y + 4}" width="${Math.max(4, x1 - x0 - 1)}" height="${RH - 8}" rx="4" fill="${fill}" class="g-bar${crit ? ' crit' : ''}${t.type === 'HK' ? ' hk' : ''}"/>`;
      if (t.type === 'HK') s += x1 + 70 < W ? `<text x="${x1 + 4}" y="${y + 14}" class="ax small">Hackathon</text>` : `<text x="${x0 - 4}" y="${y + 14}" class="ax small" text-anchor="end">Hackathon</text>`;
      s += '</g>';
    });
    const today = new Date();
    if (today > t0 && today < t1) s += `<line x1="${xs(today)}" x2="${xs(today)}" y1="16" y2="${H}" class="g-today"/><text x="${xs(today) + 3}" y="${H - 2}" class="ax small">heute</text>`;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="chart gantt" role="img" aria-label="Timeline der Teilprojekte">${s}</svg>`;
    ACS.$('#ovGanttInfo').textContent = `${ACS.fmtDate(sch.start)} – ${ACS.fmtDate(sch.end)} · ${sch.crit.size} Vorgänge auf dem kritischen Pfad`;
  }

  function renderAll() {
    ACS.$$('#ovLeadSeg button').forEach((b) => b.classList.toggle('active', b.dataset.lead === leadFilter));
    renderKPIs(); renderStrip(); renderDetail(); renderCost(); renderArch(); renderGantt();
  }

  function selectStage(s) { sel = s; ACS.store.set('ov-stage', s); renderAll(); }

  // ---------------------------------------------------------------------------
  ACS.OverviewTab = {
    init() {
      const root = ACS.$('#tab-overview');
      ACS.$('#ovStart').value = P.o.start;
      ACS.$('#ovBudget').value = P.o.budget;
      ACS.$('#ovStart').addEventListener('change', (e) => e.target.value && P.setStart(e.target.value));
      ACS.$('#ovBudget').addEventListener('change', (e) => P.setBudget(Math.max(0, Number(e.target.value) || 0)));
      ACS.$('#ovLeadSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { leadFilter = b.dataset.lead; renderAll(); } });
      ACS.$('#ovStrip').addEventListener('click', (e) => { const b = e.target.closest('[data-stage]'); if (b) selectStage(Number(b.dataset.stage)); });
      ACS.$('#ovGantt').addEventListener('click', (e) => { const b = e.target.closest('[data-stage]'); if (b) { selectStage(Number(b.dataset.stage)); ACS.$('#ovDetail').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
      ACS.$('#ovCostTbl').addEventListener('click', () => { costTable = !costTable; ACS.$('#ovCostTbl').textContent = costTable ? 'Diagramm' : 'Tabelle'; renderCost(); });
      // Änderungen in den Tabellen
      root.addEventListener('change', (e) => {
        const t = e.target, k = t.dataset.k;
        if (t.dataset.comp) P.setComp(t.dataset.comp, k, k === 'qty' || k === 'price' ? Math.max(0, Number(t.value) || 0) : t.value);
        else if (t.dataset.task) P.setTask(t.dataset.task, k, k === 'weeks' ? ACS.clamp(Number(t.value) || 1, 0.2, 60) : t.value);
        else if (t.dataset.stagelead) P.setStageLead(sel, t.value);
      });
      root.addEventListener('click', (e) => { const b = e.target.closest('[data-gosim]'); if (b) ACS.bus.emit('goto-sim', Number(b.dataset.gosim)); });
      // Tooltips der Diagramme
      root.addEventListener('mousemove', (e) => {
        const g = e.target.closest('[data-tip]');
        if (g && g.closest('svg')) ACS.tooltip.show(esc(g.dataset.tip).replace(/\n/g, '<br>'), e.clientX, e.clientY); else ACS.tooltip.hide();
      });
      root.addEventListener('mouseleave', () => ACS.tooltip.hide());
      // Export / Import / Zurücksetzen
      ACS.$('#ovExport').addEventListener('click', () => ACS.download(`AutoConSim_Planung_${ACS.isoDate(new Date())}.json`, P.exportJSON()));
      ACS.$('#ovCSV').addEventListener('click', () => ACS.download(`AutoConSim_Kosten_${ACS.isoDate(new Date())}.csv`, P.exportCSV(), 'text/csv'));
      ACS.$('#ovImport').addEventListener('click', () => ACS.$('#ovFile').click());
      ACS.$('#ovFile').addEventListener('change', (e) => {
        const f = e.target.files[0]; if (!f) return;
        f.text().then((txt) => { try { P.importJSON(txt); ACS.$('#ovStart').value = P.o.start; ACS.$('#ovBudget').value = P.o.budget; ACS.toast('Planung importiert'); } catch (err) { ACS.toast('Import fehlgeschlagen: ' + err.message); } });
        e.target.value = '';
      });
      ACS.$('#ovReset').addEventListener('click', () => {
        if (!confirm('Alle Änderungen an Lead, Kosten, Status und Dauern verwerfen?')) return;
        P.reset(); ACS.$('#ovStart').value = P.o.start; ACS.$('#ovBudget').value = P.o.budget; ACS.toast('Planung zurückgesetzt');
      });
      ACS.bus.on('plan', renderAll);
      let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => root.classList.contains('active') && renderGantt(), 150); });
      renderAll();
    },
    onShow() { renderAll(); },
  };
})();
