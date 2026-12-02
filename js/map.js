/* ==========================================================================
   AuConSim – Lagebild: Draufsicht-Karte des Command Centers (2D-Canvas)
   Gemeinsam genutzt vom Reiter „Simulation“ (index.html) und von AuConSite.
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS;
  ACS.drawMap = function (cv, sim, opt = {}) {
    const showSensors = opt.sensors !== false;
    const ctx = cv.getContext('2d'), SB = ACS.SANDBOX;
    const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, devicePixelRatio);
    if (W < 60 || H < 40) return; // ausgeblendet (Demo-Vollbild)
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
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
  };
})();
