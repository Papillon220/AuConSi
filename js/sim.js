/* ==========================================================================
   AutoConSim – Simulationskern (ohne Grafik)
   Modellbaustelle 6 × 4 m, Maßstab 1:12. Koordinaten: x nach rechts, z nach
   „unten“ in der Draufsicht, Gierwinkel θ: Vorwärtsrichtung (cos θ, sin θ).
   Bagger: Drehwerk + Ausleger/Stiel/Löffel mit hydraulischer Geschwindigkeits-
   begrenzung und Volumenstromaufteilung; Dumper: Knicklenker (schlupffreie Knickgelenk-Kinematik),
   A*-Planung auf Belegungsgitter, Pure Pursuit; Sensorik: Ultraschall, Lidar.
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS;
  const { clamp, wrap, hypot } = ACS;

  const TAN_B = Math.tan((32 * Math.PI) / 180); // Schüttwinkel Split
  // Bagger nach 22-t-Serienbagger (1:12): Ausleger 5,70 m, Stiel 2,90 m, Löffelradius 1,50 m, Auslegerfuß 1,98 m über Grund
  const GEO = (ACS.EXC_GEO = { OFF: 0.05, H0: 0.165, L1: 0.475, L2: 0.242, L3: 0.125 });
  // Dumper nach 9-t-Serien-Dumper (1:12): Knicklenker, Kabine vorn, Mulde hinten (Rückwärtskippen), Radstand ~2,9 m
  const DM = (ACS.DMP_GEO = { LW: 0.24, SKIP: -0.13, SKIP_H: 0.2, CAP: 3.6, VMAX: 0.3, DMAX: 0.655, SRATE: 1.0, L: 0.47, W: 0.19 });
  const BUCKET_CAP = 1.2; // Liter
  const SB = (ACS.SANDBOX = { x0: -3, x1: 3, z0: -2, z1: 2 });
  const CELL = 0.05, NX = Math.round((SB.x1 - SB.x0) / CELL), NZ = Math.round((SB.z1 - SB.z0) / CELL);
  const INFL = 0.2; // Aufblähung für die Planung (halbe Breite + Sicherheitsabstand)
  const EXC_POS = { x: -1.9, z: -0.1, th: 0 };
  const LOAD_SKIP = { x: -1.355, z: -0.298 }; // Muldenposition beim Beladen (eingelernt)
  const LOAD_TH = Math.PI / 2;
  const QUEUE_DIST = 0.8; // Warteposition: so weit vor der Ladeposition auf der Anfahrtslinie
  const DUMPS = { A: { x: 2.5, z: 1.45, name: 'Abladepunkt A' }, B: { x: 2.5, z: -1.2, name: 'Abladepunkt B' } };
  const DRONE_PAD = { x: 3.45, z: -1.55 };

  ACS.pileGeom = (V) => { const v = Math.max(0, V) / 1000; const r = Math.cbrt((3 * v) / (Math.PI * TAN_B)); return { r, h: r * TAN_B }; };
  ACS.TAN_B = TAN_B;

  // Knicklenker ohne Querschlupf. Bezugspunkt ist das Knickgelenk, a = Abstand Gelenk–Achse.
  // steer ist der gleichwertige Lenkwinkel, Knickwinkel gamma = 2·atan(tan(steer)/2);
  // Vorderwagen th + gamma/2, Hinterwagen th − gamma/2.
  // Gierrate: v·sin(gamma/2)/a. Quergeschwindigkeit des Gelenks beim Einknicken: −a·gamma'/(2·cos(gamma/2)).
  const artGamma = (ACS.artGamma = (steer) => 2 * Math.atan(Math.tan(steer) / 2));
  function articulate(o, steerNew, dt, a) {
    const g0 = artGamma(o.steer), g1 = artGamma(steerNew), g = (g0 + g1) / 2, gd = dt > 0 ? (g1 - g0) / dt : 0;
    const w = (-a * gd) / (2 * Math.cos(g / 2)), thd = (o.v * Math.sin(g / 2)) / a, tm = o.th + (thd * dt) / 2;
    return { x: o.x + (o.v * Math.cos(tm) - w * Math.sin(tm)) * dt, z: o.z + (o.v * Math.sin(tm) + w * Math.cos(tm)) * dt, th: wrap(o.th + thd * dt) };
  }
  // gleichwertiger Lenkwinkel für die Krümmung kappa des Gelenkpunkts
  const steerFor = (kappa, a) => { const gh = Math.asin(clamp(kappa * a, -0.95, 0.95)); return Math.atan(2 * Math.tan(gh)); };

  // ---------------------------------------------------------------------------
  // Geometrie: Abstandsfunktion und Strahlschnitt für Kreise und gedrehte Rechtecke
  function sdf(o, x, z) {
    if (o.type === 'circle') return hypot(x - o.x, z - o.z) - o.r;
    const c = Math.cos(o.ang || 0), s = Math.sin(o.ang || 0), dx = x - o.x, dz = z - o.z;
    const lx = dx * c + dz * s, lz = -dx * s + dz * c;
    const qx = Math.abs(lx) - o.w / 2, qz = Math.abs(lz) - o.d / 2;
    return hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
  }
  function rayShape(o, ox, oz, dx, dz) {
    if (o.type === 'circle') {
      const fx = ox - o.x, fz = oz - o.z, b = fx * dx + fz * dz, c = fx * fx + fz * fz - o.r * o.r, disc = b * b - c;
      if (disc < 0 || c < 0) return Infinity;
      const t = -b - Math.sqrt(disc);
      return t >= 0 ? t : Infinity;
    }
    const c = Math.cos(o.ang || 0), s = Math.sin(o.ang || 0), px = ox - o.x, pz = oz - o.z;
    const lx = px * c + pz * s, lz = -px * s + pz * c, ldx = dx * c + dz * s, ldz = -dx * s + dz * c;
    let t0 = -Infinity, t1 = Infinity;
    for (const [p, d, h] of [[lx, ldx, o.w / 2], [lz, ldz, o.d / 2]]) {
      if (Math.abs(d) < 1e-9) { if (p < -h || p > h) return Infinity; continue; }
      let a = (-h - p) / d, b = (h - p) / d; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity;
    }
    return t0 >= 0 ? t0 : Infinity;
  }
  function rayBounds(ox, oz, dx, dz) {
    const tx = dx > 0 ? (SB.x1 - ox) / dx : dx < 0 ? (SB.x0 - ox) / dx : Infinity;
    const tz = dz > 0 ? (SB.z1 - oz) / dz : dz < 0 ? (SB.z0 - oz) / dz : Infinity;
    return Math.max(0, Math.min(tx, tz));
  }

  // ---------------------------------------------------------------------------
  // Belegungsgitter und A*
  class Grid {
    constructor() { this.occ = new Uint8Array(NX * NZ); }
    static ix(x) { return clamp(Math.floor((x - SB.x0) / CELL), 0, NX - 1); }
    static iz(z) { return clamp(Math.floor((z - SB.z0) / CELL), 0, NZ - 1); }
    static cx(i) { return SB.x0 + (i + 0.5) * CELL; }
    static cz(j) { return SB.z0 + (j + 0.5) * CELL; }
    build(shapes, infl) {
      const o = this.occ;
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        const x = Grid.cx(i), z = Grid.cz(j);
        let occ = x - SB.x0 < 0.16 || SB.x1 - x < 0.16 || z - SB.z0 < 0.16 || SB.z1 - z < 0.16;
        for (let k = 0; !occ && k < shapes.length; k++) if (sdf(shapes[k], x, z) < infl) occ = true;
        o[j * NX + i] = occ ? 1 : 0;
      }
      return this;
    }
    copy() { const g = new Grid(); g.occ.set(this.occ); return g; }
    stampCircle(x, z, r) {
      const i0 = Grid.ix(x - r), i1 = Grid.ix(x + r), j0 = Grid.iz(z - r), j1 = Grid.iz(z + r);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (hypot(Grid.cx(i) - x, Grid.cz(j) - z) < r) this.occ[j * NX + i] = 1;
    }
    free(i, j) { return i >= 0 && j >= 0 && i < NX && j < NZ && !this.occ[j * NX + i]; }
    nearestFree(i, j) {
      if (this.free(i, j)) return [i, j];
      for (let r = 1; r < 30; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (this.free(i + di, j + dj)) return [i + di, j + dj];
      }
      return null;
    }
    lineFree(x0, z0, x1, z1) {
      const n = Math.ceil(hypot(x1 - x0, z1 - z0) / (CELL * 0.5));
      for (let k = 0; k <= n; k++) { const t = k / Math.max(1, n); if (!this.free(Grid.ix(x0 + (x1 - x0) * t), Grid.iz(z0 + (z1 - z0) * t))) return false; }
      return true;
    }
    astar(sx, sz, gx, gz) {
      const s = this.nearestFree(Grid.ix(sx), Grid.iz(sz)), g = this.nearestFree(Grid.ix(gx), Grid.iz(gz));
      if (!s || !g) return null;
      const N = NX * NZ, gs = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
      const start = s[1] * NX + s[0], goal = g[1] * NX + g[0];
      const h = (k) => { const dx = Math.abs((k % NX) - g[0]), dz = Math.abs(((k / NX) | 0) - g[1]); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
      const heap = [];
      const push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      gs[start] = 0; push(start, h(start));
      const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
      let found = false, iter = 0;
      while (heap.length && iter++ < 60000) {
        const [, k] = pop(); if (closed[k]) continue; closed[k] = 1;
        if (k === goal) { found = true; break; }
        const i = k % NX, j = (k / NX) | 0;
        for (const [di, dj, c] of NB) {
          const ni = i + di, nj = j + dj; if (!this.free(ni, nj)) continue;
          if (di && dj && (!this.free(i + di, j) || !this.free(i, j + dj))) continue;
          const nk = nj * NX + ni, ng = gs[k] + c;
          if (ng < gs[nk]) { gs[nk] = ng; came[nk] = k; push(nk, ng + h(nk)); }
        }
      }
      if (!found) return null;
      const cells = []; for (let k = goal; k !== -1; k = came[k]) cells.push(k);
      cells.reverse();
      let pts = cells.map((k) => ({ x: Grid.cx(k % NX), z: Grid.cz((k / NX) | 0) }));
      pts[0] = { x: sx, z: sz }; pts[pts.length - 1] = { x: gx, z: gz };
      // Abkürzungen über Sichtlinie
      const out = [pts[0]]; let a = 0;
      while (a < pts.length - 1) {
        let b = pts.length - 1;
        while (b > a + 1 && !this.lineFree(pts[a].x, pts[a].z, pts[b].x, pts[b].z)) b--;
        out.push(pts[b]); a = b;
      }
      return out;
    }
  }
  ACS.Grid = Grid; ACS.GRID = { NX, NZ, CELL };

  // Polylinie verdichten, Bögen an Ecken abrunden (fahrbar für Knicklenker)
  function densify(pts, step = 0.04) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(hypot(b.x - a.x, b.z - a.z) / step));
      for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
    }
    out.push({ ...pts[pts.length - 1] });
    // leichtes Glätten (Endpunkte fest)
    for (let it = 0; it < 6; it++) for (let i = 1; i < out.length - 1; i++) { out[i].x = (out[i - 1].x + 2 * out[i].x + out[i + 1].x) / 4; out[i].z = (out[i - 1].z + 2 * out[i].z + out[i + 1].z) / 4; }
    return out;
  }
  const pathLen = (p, from = 0) => { let L = 0; for (let i = Math.max(0, from); i < p.length - 1; i++) L += hypot(p[i + 1].x - p[i].x, p[i + 1].z - p[i].z); return L; };

  // ---------------------------------------------------------------------------
  // Bagger-Kinematik
  function excFK(q) {
    const [, a1, a2, a3] = q, c1 = a1, c12 = a1 + a2, c123 = c12 + a3;
    return { r: GEO.OFF + GEO.L1 * Math.cos(c1) + GEO.L2 * Math.cos(c12) + GEO.L3 * Math.cos(c123), h: GEO.H0 + GEO.L1 * Math.sin(c1) + GEO.L2 * Math.sin(c12) + GEO.L3 * Math.sin(c123), psi: c123 };
  }
  function excIK(r, h, psi) {
    const rw = r - GEO.L3 * Math.cos(psi), hw = h - GEO.L3 * Math.sin(psi);
    const dx = rw - GEO.OFF, dy = hw - GEO.H0;
    const D = clamp(hypot(dx, dy), Math.abs(GEO.L1 - GEO.L2) + 1e-3, GEO.L1 + GEO.L2 - 1e-3);
    const a2 = -Math.acos(clamp((D * D - GEO.L1 ** 2 - GEO.L2 ** 2) / (2 * GEO.L1 * GEO.L2), -1, 1));
    const a1 = Math.atan2(dy, dx) - Math.atan2(GEO.L2 * Math.sin(a2), GEO.L1 + GEO.L2 * Math.cos(a2));
    return [a1, a2, psi - a1 - a2];
  }
  ACS.excFK = excFK; ACS.excIK = excIK;
  // Gelenkgrenzen wie am Original (Löffeldrehbereich ~175°): verhindert Kollision von Löffel und Stiel
  const JLIM = [[-Infinity, Infinity], [-0.8, 1.05], [-2.6, -0.5], [-2.45, 0.6]];
  ACS.EXC_JLIM = JLIM;
  const VMAX = [0.75, 0.55, 0.8, 1.3]; // rad/s (hydraulische Grenzgeschwindigkeit)
  const FLOW_MAX = 2.1; // Summe der normierten Ventilöffnungen, die die Pumpe versorgen kann

  // ---------------------------------------------------------------------------
  class Sim {
    constructor(stage, opt = {}) {
      this.stage = stage; this.opt = opt;
      this.ev = ACS.makeEmitter();
      this.caps = {
        excAuto: stage >= 2, perception: stage >= 3, uss: stage >= 2, lidar: stage >= 3,
        fleet: stage >= 4, drone: stage >= 5, imu: stage >= 2,
      };
      this.t = 0; this.logs = [];
      this.mission = { active: false, target: opt.target || 0, dump: opt.dump || 'A', delivered: 0, liters: 0, cycles: 0, fillSum: 0, collisions: 0, spilled: 0, startT: 0, replay: false };
      this.estop = false; this.wifiDown = false; this.wifiT = 0;
      this.loadOwner = null; this.dumpOwner = null;
      this.mapVersion = 0;
      this.obstacles = [
        { id: 'pipes', kind: 'pipes', type: 'rect', x: 0.0, z: -0.62, w: 0.5, d: 0.24, ang: 0, h: 0.1, known: true, name: 'Rohrstapel' },
        { id: 'cont', kind: 'container', type: 'rect', x: 0.6, z: 1.32, w: 0.6, d: 0.34, ang: 0, h: 0.25, known: true, name: 'Baucontainer' },
        { id: 'cone1', kind: 'cone', type: 'circle', x: -0.45, z: 0.95, r: 0.06, h: 0.09, known: true, name: 'Pylone' },
        { id: 'cone2', kind: 'cone', type: 'circle', x: -0.25, z: 1.05, r: 0.06, h: 0.09, known: true, name: 'Pylone' },
        { id: 'cone3', kind: 'cone', type: 'circle', x: -0.05, z: 1.15, r: 0.06, h: 0.09, known: true, name: 'Pylone' },
        { id: 'pallet', kind: 'pallet', type: 'rect', x: -0.35, z: 1.6, w: 0.3, d: 0.26, ang: 0.3, h: 0.12, known: true, name: 'Palette mit Steinen' },
      ];
      this.piles = {
        main: { id: 'main', x: -2.167, z: -0.833, V: 30, V0: 30 },
        A: { id: 'A', x: DUMPS.A.x, z: DUMPS.A.z, V: 0.6 },
        B: { id: 'B', x: DUMPS.B.x, z: DUMPS.B.z, V: 0.6 },
      };
      // Bagger
      const restQ = [-0.5, ...excIK(0.42, 0.12, -2.4)];
      this.exc = {
        id: 'exc', name: 'Bagger', x: EXC_POS.x, z: EXC_POS.z, th: EXC_POS.th, q: restQ.slice(), qd: [0, 0, 0, 0], qt: restQ.slice(), valve: [0, 0, 0, 0], flow: 0,
        bucket: 0, state: 'idle', wp: [], manual: !this.caps.excAuto, input: { swing: 0, boom: 0, stick: 0, bucket: 0, left: 0, right: 0 },
        det: null, detT: 0, taught: null, statusText: 'bereit', link: 1, lat: 12, battery: 100, hold: false,
      };
      // Dumper
      this.dumpers = [this.makeDumper('d1', 'Dumper 1', 0.3, -1.55, Math.PI)];
      if (this.caps.fleet) this.dumpers.push(this.makeDumper('d2', 'Dumper 2', 1.6, 0.75, Math.PI));
      this.foreign = this.caps.fleet ? this.makeForeign() : null;
      this.drone = this.caps.drone ? { id: 'drone', name: 'Drohne', x: DRONE_PAD.x, y: 0.08, z: DRONE_PAD.z, yaw: Math.PI, vx: 0, vy: 0, vz: 0, state: 'pad', wps: [], wpi: 0, nextT: 8, manual: false, input: { fwd: 0, side: 0, up: 0, yaw: 0 }, cover: new Uint8Array(60 * 40), surveys: 0, result: null, link: 1, lat: 15, battery: 100, statusText: 'auf Landeplattform' } : null;
      this.rebuildMap();
    }

    // ---- Hilfen -------------------------------------------------------------
    on(ev, fn) { this.ev.on(ev, fn); }
    emit(ev, data) { this.ev.emit(ev, data); }
    log(msg, lvl = 'info', src = 'CC') { const e = { t: this.t, msg, lvl, src }; this.logs.push(e); if (this.logs.length > 200) this.logs.shift(); this.emit('log', e); }
    get vehicles() { return [this.exc, ...this.dumpers, ...(this.foreign ? [this.foreign] : []), ...(this.drone ? [this.drone] : [])]; }
    dumpSite() { return DUMPS[this.mission.dump]; }
    dumpPile() { return this.piles[this.mission.dump]; }

    makeDumper(id, name, x, z, th) {
      return { id, name, x, z, th, v: 0, steer: 0, load: 0, tip: 0, state: 'idle', path: null, pi: 0, goal: null, manual: this.stage === 1, input: { throttle: 0, steer: 0, tip: 0 },
        uss: new Float32Array(6).fill(0.6), corrF: 0.6, corrR: 0.6, lidar: [], lidarT: 0, blocked: '', blockT: 0, waitT: 0, avoid: [], timer: 0, odo: 0, link: 1, lat: 10, battery: 100,
        statusText: 'bereit', loadDone: false, buckets: 0, conflictWith: null, replans: 0, yieldEmitted: false, ussEmitted: false, prio: id === 'd1' ? 1 : 2, revFrom: null, collide: false };
    }
    makeForeign() {
      // Runde als Oval (zwei Geraden, Halbkreise R = 0,37 m > Wendekreis), im Uhrzeigersinn der Draufsicht
      const pts = [], R = 0.37, cz = -0.05, xa = 0.25, xb = 1.35, step = 0.06;
      const seg = (x0, z0, x1, z1) => { const n = Math.ceil(hypot(x1 - x0, z1 - z0) / step); for (let k = 0; k < n; k++) pts.push({ x: x0 + ((x1 - x0) * k) / n, z: z0 + ((z1 - z0) * k) / n }); };
      const arc = (cx, a0) => { const n = Math.ceil((Math.PI * R) / step); for (let k = 0; k < n; k++) { const a = a0 + (k / n) * Math.PI; pts.push({ x: cx + R * Math.cos(a), z: cz + R * Math.sin(a) }); } };
      arc(xb, -Math.PI / 2); seg(xb, cz + R, xa, cz + R); arc(xa, Math.PI / 2); seg(xa, cz - R, xb, cz - R);
      return { id: 'veh', name: 'Radlader (fremd)', x: pts[0].x, z: pts[0].z, th: 0, v: 0, steer: 0, loop: pts, pi: 0, stopT: 0, statusText: 'fährt Runde', link: 0, lat: 0, battery: 100 };
    }

    // Statische Hindernisse für die Planung (bekannte Hindernisse, Haufen, Bagger)
    planShapes() {
      const s = this.obstacles.filter((o) => o.known);
      for (const p of Object.values(this.piles)) { const g = ACS.pileGeom(p.V); if (g.r > 0.05) s.push({ type: 'circle', x: p.x, z: p.z, r: g.r * 0.85 }); }
      s.push({ type: 'circle', x: this.exc.x, z: this.exc.z, r: 0.27 });
      return s;
    }
    rebuildMap() { this.grid = new Grid().build(this.planShapes(), INFL); this.mapVersion++; }
    // Kollisions-/Sensorziele (wahre Welt)
    worldShapes(exceptId) {
      const s = this.obstacles.slice();
      for (const p of Object.values(this.piles)) { const g = ACS.pileGeom(p.V); if (g.r > 0.04) s.push({ type: 'circle', x: p.x, z: p.z, r: g.r * 0.8, pile: true }); }
      if (exceptId !== 'exc') s.push({ type: 'circle', x: this.exc.x, z: this.exc.z, r: 0.22, veh: 'exc' });
      for (const d of this.dumpers) if (d.id !== exceptId) s.push({ type: 'rect', x: d.x, z: d.z, w: DM.L, d: 0.2, ang: d.th, veh: d.id });
      if (this.foreign && exceptId !== 'veh') { const f = this.foreign; s.push({ type: 'rect', x: f.x, z: f.z, w: 0.53, d: 0.2, ang: f.th, veh: 'veh' }); }
      return s;
    }

    // ---- Mission ------------------------------------------------------------
    startMission(replay = false) {
      if (this.mission.active) return;
      this.mission.active = true; this.mission.replay = replay; this.mission.startT = this.t;
      if (replay || this.caps.excAuto) { this.exc.manual = false; this.dumpers.forEach((d) => (d.manual = false)); }
      // Teach-in (Stufe 1/2): Grabposition aus dem aktuellen Haufen
      const p = this.piles.main, g = ACS.pileGeom(p.V), dist = hypot(p.x - this.exc.x, p.z - this.exc.z);
      const rDig = clamp(dist - g.r * 0.55, 0.45, 0.64);
      this.exc.taught = { phi: wrap(Math.atan2(p.z - this.exc.z, p.x - this.exc.x) - this.exc.th), r: rDig, hs: this.pileHeightAt(this.exc.x + rDig * Math.cos(Math.atan2(p.z - this.exc.z, p.x - this.exc.x)), this.exc.z + rDig * Math.sin(Math.atan2(p.z - this.exc.z, p.x - this.exc.x))) };
      this.log(replay ? 'Aufgezeichnete Bedienung wird abgespielt' : `Mission gestartet: ${this.mission.target ? this.mission.target + ' Fuhren' : 'Dauerbetrieb'} → ${this.dumpSite().name}`, 'ok');
      this.emit('mission.start');
    }
    stopMission() { this.mission.active = false; this.log('Mission angehalten', 'warn'); this.dumpers.forEach((d) => { if (!d.manual) { d.v = 0; } }); }
    setEstop(on) {
      this.estop = on; this.log(on ? 'NOT-HALT ausgelöst – alle Maschinen stehen' : 'Not-Halt quittiert', on ? 'bad' : 'ok');
      if (on) { this.dumpers.forEach((d) => (d.v = 0)); this.exc.qd = [0, 0, 0, 0]; }
    }
    setWifi(down) { this.wifiDown = down; this.wifiT = 0; this.log(down ? 'WLAN-Störung: Verbindung zu den Maschinen unterbrochen' : 'WLAN wieder verfügbar', down ? 'bad' : 'ok'); if (down) this.emit('wifi.lost'); }
    setManual(id, on) {
      const v = id === 'exc' ? this.exc : id === 'drone' ? this.drone : this.dumpers.find((d) => d.id === id); if (!v) return;
      v.manual = on;
      if (on) { this.log(`${v.name}: Bediener übernimmt (Teleoperation)`, 'warn'); if (v.input) Object.keys(v.input).forEach((k) => (v.input[k] = 0)); if (id === 'drone' && v.state === 'flying') { v.state = 'manual'; v.wps = []; } }
      else {
        this.log(`${v.name}: an Automatik übergeben`, 'ok');
        if (v.id === 'drone') { if (v.state !== 'pad') this.droneReturn(v); }
        else if (v.id === 'exc') { v.state = 'idle'; v.wp = []; }
        else { if (this.loadOwner === v.id) this.loadOwner = null; if (this.dumpOwner === v.id) this.dumpOwner = null; v.state = 'idle'; v.path = null; v.tip = 0; }
      }
    }
    addObstacle(x, z, kind = 'drum') {
      if (x < SB.x0 + 0.1 || x > SB.x1 - 0.1 || z < SB.z0 + 0.1 || z > SB.z1 - 0.1) return null;
      const o = kind === 'box' ? { type: 'rect', w: 0.22, d: 0.16, ang: Math.random() * 3, h: 0.14, name: 'Kiste' } : { type: 'circle', r: 0.09, h: 0.13, name: 'Kabeltrommel' };
      Object.assign(o, { id: 'u' + Math.random().toString(36).slice(2, 7), kind, x, z, known: false, user: true });
      this.obstacles.push(o); this.log(`Neues Hindernis (${o.name}) bei x=${ACS.fmtNum(x, 2)} m, z=${ACS.fmtNum(z, 2)} m – der Karte unbekannt`, 'warn');
      this.emit('obstacles'); return o;
    }
    clearUserObstacles() { const n = this.obstacles.length; this.obstacles = this.obstacles.filter((o) => !o.user); if (this.obstacles.length !== n) { this.rebuildMap(); this.log('Zusätzliche Hindernisse entfernt', 'ok'); this.emit('obstacles'); this.dumpers.forEach((d) => this.replanIfNeeded(d, true)); } }
    refillPile() { this.piles.main.V = this.piles.main.V0; this.rebuildMap(); this.log('Neues Schüttgut angeliefert (Haufen aufgefüllt)', 'ok'); this.emit('obstacles'); }

    pileHeightAt(x, z) {
      let h = 0;
      for (const p of Object.values(this.piles)) { const g = ACS.pileGeom(p.V); h = Math.max(h, g.h - hypot(x - p.x, z - p.z) * TAN_B); }
      return Math.max(0, h);
    }
    skipPos(d) { return { x: d.x + DM.SKIP * Math.cos(d.th), z: d.z + DM.SKIP * Math.sin(d.th), y: DM.SKIP_H }; }
    loadPose() { return { x: LOAD_SKIP.x - DM.SKIP * Math.cos(LOAD_TH), z: LOAD_SKIP.z - DM.SKIP * Math.sin(LOAD_TH), th: LOAD_TH }; }
    queuePose() { const L = this.loadPose(); return { x: L.x - QUEUE_DIST * Math.cos(L.th), z: L.z - QUEUE_DIST * Math.sin(L.th), th: L.th }; }
    dumpPose() {
      const s = this.dumpSite(), g = ACS.pileGeom(this.dumpPile().V);
      // Mulde hinten: der Dumper steht mit dem Heck zum Abladehaufen (Blick nach Westen)
      const th = Math.PI, x = Math.min(s.x - 0.4, s.x - g.r - 0.32);
      return { x, z: s.z, th };
    }
    tipWorld() {
      const e = this.exc, k = excFK(e.q), a = e.th + e.q[0];
      return { x: e.x + k.r * Math.cos(a), z: e.z + k.r * Math.sin(a), y: k.h, psi: k.psi, r: k.r, a };
    }

    // ---- Hauptschritt -------------------------------------------------------
    step(dt) {
      this.t += dt;
      const halted = this.estop || (this.wifiDown && (this.wifiT += dt) > 0.5);
      for (const v of this.vehicles) { if (v.link !== undefined && v.id !== 'veh') { v.link = this.wifiDown ? 0 : 1; v.lat = this.wifiDown ? 0 : 8 + 6 * Math.abs(Math.sin(this.t * 0.7 + v.id.length * 3)) + Math.random() * 4; } }
      this.updExcavator(dt, halted);
      for (const d of this.dumpers) this.updDumper(d, dt, halted);
      if (this.foreign) this.updForeign(this.foreign, dt, halted);
      if (this.drone) this.updDrone(this.drone, dt, halted);
      if (this.mission.active && this.piles.main.V < 5) this.refillPile();
      // Akkus (nur Anzeige)
      for (const v of this.vehicles) if (v.battery !== undefined) v.battery = Math.max(18, 100 - this.t * 0.012 * (v.id === 'drone' ? 3 : 1));
    }

    // ---- Bagger -------------------------------------------------------------
    updExcavator(dt, halted) {
      const e = this.exc, cmd = [0, 0, 0, 0];
      if (halted) { e.qd = e.qd.map((v) => v * Math.max(0, 1 - dt * 12)); e.statusText = this.estop ? 'Not-Halt' : 'Verbindung verloren – sicherer Halt'; e.valve = [0, 0, 0, 0]; }
      else if (e.manual) {
        const u = e.input; cmd[0] = u.swing * VMAX[0]; cmd[1] = u.boom * VMAX[1]; cmd[2] = u.stick * VMAX[2]; cmd[3] = u.bucket * VMAX[3];
        // Fahrwerk
        const vl = u.left * 0.12, vr = u.right * 0.12, v = (vl + vr) / 2, w = (vl - vr) / 0.2;
        e.trackV = [vl, vr];
        if (v || w) { e.th = wrap(e.th + w * dt); e.x = clamp(e.x + v * Math.cos(e.th) * dt, SB.x0 + 0.3, SB.x1 - 0.3); e.z = clamp(e.z + v * Math.sin(e.th) * dt, SB.z0 + 0.3, SB.z1 - 0.3); this._excMoved = true; }
        else if (this._excMoved) { this._excMoved = false; this.rebuildMap(); }
        e.statusText = 'Teleoperation';
      } else {
        this.excAuto(e, dt);
        for (let i = 0; i < 4; i++) { const err = i === 0 ? wrap(e.qt[0] - e.q[0]) : e.qt[i] - e.q[i]; cmd[i] = clamp(4.0 * err, -VMAX[i], VMAX[i]); }
      }
      if (!halted) {
        // Volumenstromaufteilung: Pumpe begrenzt die Summe der Ventilöffnungen
        let flow = 0; for (let i = 0; i < 4; i++) flow += Math.abs(cmd[i]) / VMAX[i];
        const k = flow > FLOW_MAX ? FLOW_MAX / flow : 1;
        e.flow = Math.min(flow, FLOW_MAX) / FLOW_MAX;
        for (let i = 0; i < 4; i++) { e.valve[i] = (cmd[i] * k) / VMAX[i]; e.qd[i] += (cmd[i] * k - e.qd[i]) * Math.min(1, dt / 0.09); }
      } else e.flow = 0;
      const prevTip = this.tipWorld();
      for (let i = 0; i < 4; i++) { e.q[i] += e.qd[i] * dt; if (i > 0) { const [lo, hi] = JLIM[i]; if (e.q[i] < lo || e.q[i] > hi) { e.q[i] = clamp(e.q[i], lo, hi); e.qd[i] = 0; } } }
      e.q[0] = wrap(e.q[0]);
      // Löffel nicht unter den Boden
      let tip = this.tipWorld();
      if (tip.y < -0.03) { e.q[1] += 0.02; tip = this.tipWorld(); }
      this.excMaterial(e, dt, prevTip, tip);
      // Wahrnehmung (Stufe 3+)
      if (this.caps.perception && (e.detT -= dt) <= 0) {
        e.detT = 0.25;
        const p = this.piles.main, g = ACS.pileGeom(p.V);
        e.det = { pile: { x: p.x + (Math.random() - 0.5) * 0.01, z: p.z + (Math.random() - 0.5) * 0.01, V: p.V * (1 + (Math.random() - 0.5) * 0.06), r: g.r, h: g.h, conf: 0.9 + Math.random() * 0.08 } };
        const d = this.dumpers.find((x) => x.id === this.loadOwner && x.state === 'loading');
        if (d) { const s = this.skipPos(d); e.det.dumper = { id: d.id, x: s.x + (Math.random() - 0.5) * 0.006, z: s.z + (Math.random() - 0.5) * 0.006, th: d.th, err: hypot(s.x - LOAD_SKIP.x, s.z - LOAD_SKIP.z), conf: 0.93 + Math.random() * 0.05 }; }
      }
    }
    excMaterial(e, dt, prev, tip) {
      const surf = this.pileHeightAt(tip.x, tip.z), depth = surf - tip.y;
      const moving = hypot(tip.x - prev.x, tip.z - prev.z) + Math.abs(tip.y - prev.y) + Math.abs(tip.psi - prev.psi) * 0.05;
      const p = this.piles.main;
      // Füllen: Löffelspitze im Haufen, Löffel schließt bzw. zieht zum Bagger
      if (depth > 0 && tip.psi < -1.7 && moving > 1e-4 && e.bucket < BUCKET_CAP && hypot(tip.x - p.x, tip.z - p.z) < ACS.pileGeom(p.V).r + 0.02) {
        const rate = 5.0 * Math.min(1, depth / 0.05) * Math.min(1, moving / (0.12 * dt));
        const dv = Math.min(BUCKET_CAP - e.bucket, rate * dt, p.V);
        e.bucket += dv; p.V -= dv; this._pileDirty = true;
      }
      // Entleeren: Löffel geöffnet
      if (e.bucket > 0 && tip.psi > -1.75) {
        const dv = Math.min(e.bucket, 3.2 * dt * clamp((tip.psi + 1.75) / 0.4, 0.2, 1));
        e.bucket -= dv;
        const d = this.dumpers.find((x) => { const s = this.skipPos(x); return hypot(tip.x - s.x, tip.z - s.z) < 0.13 && tip.y > 0.1 && x.tip < 0.05; });
        if (d) { const room = DM.CAP * 1.05 - d.load; d.load += Math.min(dv, room); if (dv > room) this.mission.spilled += dv - room; }
        else if (tip.y > 0.02 || depth < 0) { this.mission.spilled += dv; }
        else { p.V += dv; }
        e._dumped = true;
      }
      if (this._pileDirty && (this._pileT = (this._pileT || 0) + dt) > 1.0) { this._pileT = 0; this._pileDirty = false; this.rebuildMap(); }
    }
    // Automatischer Ladezyklus als Zustandsautomat
    excAuto(e, dt) {
      const setWp = (list) => { e.wp = list; e.wpi = 0; };
      const reached = () => {
        const w = e.wp[e.wpi]; if (!w) return true;
        const err = Math.max(Math.abs(wrap(e.qt[0] - e.q[0])) * 0.8, Math.abs(e.qt[1] - e.q[1]), Math.abs(e.qt[2] - e.q[2]), Math.abs(e.qt[3] - e.q[3]) * 0.5);
        return err < (w.tol || 0.04);
      };
      const apply = () => { const w = e.wp[e.wpi]; if (!w) return; const [a1, a2, a3] = excIK(w.r, w.h, w.psi); e.qt = [e.q[0] + wrap(w.phi - e.q[0]), clamp(a1, JLIM[1][0], JLIM[1][1]), clamp(a2, JLIM[2][0], JLIM[2][1]), clamp(a3, JLIM[3][0], JLIM[3][1])]; };
      const active = this.mission.active;
      const owner = this.dumpers.find((d) => d.id === this.loadOwner && d.state === 'loading');
      switch (e.state) {
        case 'idle': {
          e.statusText = active ? 'plant Grabzyklus' : 'bereit';
          setWp([{ phi: e.q[0], r: 0.45, h: 0.24, psi: -2.6 }]); apply();
          if (!active) break;
          if (e.bucket > BUCKET_CAP * 0.5) { e.state = 'carry'; break; }
          // Grabpunkt: eingelernt (Stufe 1/2) oder aus dem Oberflächenmodell (Stufe 3+)
          let phi, r, hs;
          if (this.caps.perception && e.det) {
            const p = e.det.pile, dist = hypot(p.x - e.x, p.z - e.z), ang = Math.atan2(p.z - e.z, p.x - e.x);
            phi = wrap(ang - e.th);
            r = clamp(dist - p.r * 0.45, 0.42, 0.66);
            hs = this.pileHeightAt(e.x + r * Math.cos(ang), e.z + r * Math.sin(ang));
            if (hs < 0.03) { r = clamp(dist - 0.02, 0.42, 0.68); hs = this.pileHeightAt(e.x + r * Math.cos(ang), e.z + r * Math.sin(ang)); }
            if (!this._detEmitted) { this._detEmitted = true; this.log(`Bagger: Haufen erkannt (${ACS.fmtNum(p.V, 1)} l, Konfidenz ${Math.round(p.conf * 100)} %)`, 'info', 'Bagger'); this.emit('exc.detect', { id: 'exc' }); }
          } else { ({ phi, r, hs } = e.taught); }
          const depth = 0.045;
          e.cyc = { phi, r, hs, t0: this.t };
          setWp([
            { phi, r: r + 0.04, h: hs + 0.13, psi: -1.95, tol: 0.08 },
            { phi, r, h: hs - depth, psi: -2.05, tag: 'dig' },
            { phi, r: r - 0.11, h: hs - depth - 0.01, psi: -2.55 },
            { phi, r: r - 0.14, h: hs + 0.03, psi: -3.55 },
            { phi, r: r - 0.1, h: 0.36, psi: -3.65, tol: 0.08 },
          ]);
          apply(); e.state = 'dig'; this.mission.cycles++;
          if (this.mission.cycles === 1) this.emit('exc.cycle', { id: 'exc' });
          break;
        }
        case 'dig':
          e.statusText = ['Anfahren Grabpunkt', 'Eindringen', 'Ziehen', 'Ankippen', 'Heben'][e.wpi] || 'Graben';
          if (reached()) {
            if (e.wp[e.wpi] && e.wp[e.wpi].tag === 'dig') this.emit('exc.dig', { id: 'exc' });
            e.wpi++; if (e.wpi >= e.wp.length) { e.state = 'carry'; this.mission.fillSum += e.bucket / BUCKET_CAP; } else apply();
          }
          break;
        case 'carry': {
          // wartet mit gefülltem Löffel auf einen Dumper in Ladeposition
          if (!owner || owner.loadDone) { e.statusText = 'wartet auf Dumper'; setWp([{ phi: e.q[0] + 0.0, r: 0.38, h: 0.38, psi: -3.65 }]); apply(); break; }
          let sx, sz;
          if (this.caps.perception && e.det && e.det.dumper) { sx = e.det.dumper.x; sz = e.det.dumper.z; }
          else { sx = LOAD_SKIP.x; sz = LOAD_SKIP.z; }
          const ang = Math.atan2(sz - e.z, sx - e.x), phi = wrap(ang - e.th), r = clamp(hypot(sx - e.x, sz - e.z), 0.35, 0.72);
          setWp([{ phi, r: r - 0.02, h: DM.SKIP_H + 0.2, psi: -3.65, tol: 0.06 }, { phi, r: r + 0.02, h: DM.SKIP_H + 0.17, psi: -1.05, tol: 0.08 }, { phi, r: r - 0.02, h: DM.SKIP_H + 0.22, psi: -2.6, tol: 0.1 }]);
          apply(); e.state = 'toDumper'; e._dumped = false;
          break;
        }
        case 'toDumper':
          e.statusText = ['Schwenken zum Dumper', 'Abwerfen', 'Löffel zurück'][e.wpi] || '';
          if (reached()) {
            if (e.wpi === 1) this.emit('exc.dump', { id: 'exc' });
            e.wpi++;
            if (e.wpi >= e.wp.length) {
              if (owner) { owner.buckets++; if (owner.load >= DM.CAP * 0.88 || owner.buckets >= 4) { owner.loadDone = true; this.log(`Bagger: ${owner.name} beladen (${ACS.fmtNum(owner.load, 1)} l)`, 'ok', 'Bagger'); } }
              e.state = 'idle';
            } else apply();
          }
          break;
      }
    }

    // ---- Dumper -------------------------------------------------------------
    setPath(d, via, tail, label) {
      const g = d.avoid.length ? this.grid.copy() : this.grid;
      if (d.avoid.length) d.avoid.forEach((a) => g.stampCircle(a.x, a.z, a.r + INFL));
      const raw = g.astar(d.x, d.z, via.x, via.z);
      if (!raw) { d.path = null; d.statusText = 'kein Pfad gefunden'; this.log(`${d.name}: kein Pfad zu ${label}`, 'bad', d.name); return false; }
      d.path = densify([...raw, ...tail]); d.pi = 0; d.goal = { via, tail, label }; d.pathVer = this.mapVersion;
      return true;
    }
    goQueue(d) {
      // Einfahrt in die Ladespur über einen Kreisbogen (Radius > Wendekreis), damit der Dumper ausgerichtet ankommt
      const Q = this.queuePose(), R = 0.4, cx = Q.x + R, cz = Q.z;
      const V2 = { x: cx + 0.5, z: cz - R }, arc = [{ x: cx, z: cz - R }];
      for (let k = 1; k <= 8; k++) { const a = -Math.PI / 2 - (k / 8) * (Math.PI / 2); arc.push({ x: cx + R * Math.cos(a), z: cz + R * Math.sin(a) }); }
      if (this.setPath(d, V2, arc, 'Warteposition')) { d.state = 'toQueue'; d.statusText = 'fährt zur Ladestelle'; }
    }
    goLoad(d) {
      const Q = this.queuePose(), L = this.loadPose();
      d.path = densify([{ x: d.x, z: d.z }, { x: Q.x + 0.25 * Math.cos(Q.th), z: Q.z + 0.25 * Math.sin(Q.th) }, { x: L.x, z: L.z }]); d.pi = 0;
      d.goal = null; d.state = 'toLoad'; d.statusText = 'fährt in Ladeposition';
    }
    goDump(d) {
      // Wendeschleife (Halbkreis R = 0,4 m) bis zum Vorpunkt P mit Blick vom Haufen weg, dann rückwärts zum Abkippen
      const D = this.dumpPose(), R = 0.4, P = { x: D.x - 0.45, z: D.z }, s = P.z > 0 ? -1 : 1;
      const S0 = { x: P.x, z: P.z + s * 2 * R }, C = { x: P.x, z: P.z + s * R }, arc = [];
      for (let k = 0; k <= 12; k++) { const t = (k / 12) * Math.PI; arc.push({ x: C.x + R * Math.sin(t), z: C.z + s * R * Math.cos(t) }); }
      d.loadDone = false; d.buckets = 0;
      if (this.setPath(d, { x: S0.x - 0.35, z: S0.z }, arc, this.dumpSite().name)) { d.state = 'toDump'; d.statusText = 'fährt zum ' + this.dumpSite().name; }
    }
    replanIfNeeded(d, force) {
      if (!d.goal || !d.path || d.manual) return;
      if (!force) {
        // Pfad blockiert? (verbleibende Punkte gegen neues Gitter prüfen)
        let blocked = false;
        for (let i = d.pi; i < d.path.length - 3 && !blocked; i += 2) { const p = d.path[i]; if (!this.grid.free(Grid.ix(p.x), Grid.iz(p.z))) blocked = true; }
        if (!blocked) return;
      }
      if (this.setPath(d, d.goal.via, d.goal.tail, d.goal.label)) { d.replans++; this.log(`${d.name}: Pfad neu geplant`, 'info', d.name); this.emit('dmp.replan', { id: d.id }); }
    }

    // Pure Pursuit entlang d.path; liefert gewünschte Geschwindigkeit und Lenkwinkel
    pursue(d, vmax) {
      const P = d.path; if (!P) return { v: 0, steer: 0, done: true };
      let best = d.pi, bd = Infinity;
      for (let i = d.pi; i < Math.min(P.length, d.pi + 40); i++) { const dd = hypot(P[i].x - d.x, P[i].z - d.z); if (dd < bd) { bd = dd; best = i; } }
      d.pi = best;
      const rem = pathLen(P, best) + bd * 0.3;
      const end = P[P.length - 1];
      const dEnd = hypot(end.x - d.x, end.z - d.z);
      const aEnd = Math.abs(wrap(Math.atan2(end.z - d.z, end.x - d.x) - d.th));
      // angekommen – auch wenn der Endpunkt knapp verfehlt wurde (Wendekreis), statt um ihn zu kreisen
      if (dEnd < 0.03 || (best >= P.length - 3 && (dEnd < 0.1 || (aEnd > 1.3 && dEnd < 0.35)))) return { v: 0, steer: d.steer, done: true };
      const Ld = 0.2 + 0.25 * Math.abs(d.v);
      let tgt = end, acc = 0;
      // Zielpunkt stetig auf dem Pfadsegment interpolieren (kein Springen von Stützpunkt zu Stützpunkt)
      for (let i = best; i < P.length - 1; i++) { const sl = hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); if (acc + sl >= Ld) { const u = sl > 1e-9 ? (Ld - acc) / sl : 1; tgt = { x: P[i].x + u * (P[i + 1].x - P[i].x), z: P[i].z + u * (P[i + 1].z - P[i].z) }; break; } acc += sl; }
      const alpha = wrap(Math.atan2(tgt.z - d.z, tgt.x - d.x) - d.th);
      let steer = steerFor((2 * Math.sin(alpha)) / Math.max(0.08, hypot(tgt.x - d.x, tgt.z - d.z)), DM.LW / 2);
      steer = clamp(steer, -DM.DMAX, DM.DMAX);
      let v = vmax * clamp(rem / 0.45, 0.18, 1) * (1 - 0.55 * Math.abs(steer) / DM.DMAX);
      if (Math.abs(alpha) > 1.4) v = Math.min(v, 0.08);
      return { v, steer, done: false, rem };
    }

    // Konflikte mit anderen Fahrzeugen im Fahrkorridor (Stufe 4)
    fleetConflict(d) {
      if (!this.caps.fleet || !d.path || d.v < -0.01) return null;
      const look = 0.35 + 1.4 * Math.max(0.1, d.v), P = d.path, others = [...this.dumpers.filter((o) => o !== d), ...(this.foreign ? [this.foreign] : [])];
      let acc = 0, res = null;
      for (let i = d.pi; i < P.length - 1 && acc < look; i++) {
        acc += hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z);
        for (const o of others) {
          const px = o.x + Math.cos(o.th) * (o.v || 0) * 0.6, pz = o.z + Math.sin(o.th) * (o.v || 0) * 0.6;
          const dd = Math.min(hypot(P[i].x - o.x, P[i].z - o.z), hypot(P[i].x - px, P[i].z - pz));
          if (dd < 0.36 && (!res || acc < res.dist)) res = { o, dist: acc };
        }
      }
      if (!res) return null;
      const o = res.o;
      // nicht vernetzt: Vorfahrt gewähren – außer der Radlader wartet bereits und der eigene Fahrkorridor ist frei
      if (o.id === 'veh') return o.stopT > 1.0 && d.corrF > 0.28 ? null : res;
      // vernetzter Dumper: stehendes Fahrzeug (Laden/Warten) umfahren bzw. warten; gegenseitiger Konflikt → Priorität
      const mutual = (() => { if (!o.path) return false; let a = 0; for (let i = o.pi; i < o.path.length - 1 && a < 0.35 + 1.4 * Math.max(0.1, o.v); i++) { a += hypot(o.path[i + 1].x - o.path[i].x, o.path[i + 1].z - o.path[i].z); if (hypot(o.path[i].x - d.x, o.path[i].z - d.z) < 0.36) return true; } return false; })();
      if (mutual) { const pd = (d.load > 0.5 ? 0 : 10) + d.prio, po = (o.load > 0.5 ? 0 : 10) + o.prio; if (pd < po) return null; }
      return res;
    }

    updDumper(d, dt, halted) {
      let vCmd = 0, sCmd = d.steer;
      if (halted) { d.statusText = this.estop ? 'Not-Halt' : 'Verbindung verloren – sicherer Halt'; }
      else if (d.manual) {
        vCmd = d.input.throttle * DM.VMAX; sCmd = d.input.steer * DM.DMAX;
        d.tip = clamp(d.tip + d.input.tip * dt * 0.8, 0, 1);
        if (d.tip > 0.3 && d.load > 0) this.dumpMaterial(d, dt);
        d.statusText = 'Teleoperation';
      } else if (d.recoverT > 0) {
        // Ausweichmanöver: zurücksetzen, dann um das blockierende Objekt herum neu planen
        d.recoverT -= dt; vCmd = d.corrR > 0.12 ? -0.12 : 0; sCmd = 0; d.statusText = 'Ausweichmanöver: setzt zurück';
        if (d.recoverT <= 0) { d.avoid = [d.recoverAvoid]; this.replanIfNeeded(d, true); }
      } else {
        const r = this.dumperAuto(d, dt); vCmd = r.v; sCmd = r.steer;
      }
      const vWanted = vCmd;
      // Sensoren
      this.sense(d, dt);
      // Ultraschall-Notstopp (Sicherheitsebene)
      if (this.caps.uss && !halted) {
        const fw = d.corrF, bw = d.corrR;
        if (vCmd > 0 && fw < 0.2) {
          vCmd = 0;
          if (!d.manual && !d.ussEmitted) { d.ussEmitted = true; this.log(`${d.name}: Ultraschall-Notstopp (${Math.round(fw * 100)} cm)`, 'warn', d.name); this.emit('dmp.ussstop', { id: d.id }); }
          d.blocked = 'uss';
        } else if (vCmd < 0 && bw < 0.12) vCmd = 0;
        else if (d.blocked === 'uss' && fw > 0.3) { d.blocked = ''; d.ussFreeT = this.t; }
        if (d.ussEmitted && !d.blocked && this.t - (d.ussFreeT || 0) > 4) d.ussEmitted = false;
        if (vCmd > 0 && fw < 0.45) vCmd = Math.min(vCmd, 0.04 + 0.6 * (fw - 0.2));
      }
      if (halted) vCmd = 0;
      // Fahrerverhalten: Sollgeschwindigkeit vorwärts glätten (T = 0,4 s) – kein Pumpen durch Lenk- und Abstandsschwankungen.
      // Sicherheitsstopps (Ultraschall, Not-Halt, Konflikt-Halt) wirken ungefiltert.
      if (vCmd > 0 && !d.manual) { d.vf = (d.vf ?? d.v) + (vCmd - (d.vf ?? d.v)) * Math.min(1, dt / 0.4); vCmd = Math.min(d.vf, vCmd + 0.03); } else d.vf = Math.max(0, d.v);
      // Festgefahren (Ultraschall-Halt oder Konflikt) → ab Stufe 3 Ausweichmanöver
      if (!d.manual && !halted && this.caps.lidar && d.goal && vWanted >= 0 && Math.abs(d.v) < 0.01 && (d.blocked === 'uss' || (d.conflictWith && !this.dumpers.some((o) => o.id === d.conflictWith && (o.state === 'loading' || o.state === 'waitQueue'))))) {
        if ((d.stuckT = (d.stuckT || 0) + dt) > 3) {
          d.stuckT = 0; d.recoverT = 1.6;
          const vid = d.conflictWith || (d.blocked === 'uss' && d.corrFHit && d.corrFHit.veh) || null;
          const o = vid && vid !== 'exc' && [...this.dumpers, this.foreign].find((x) => x && x.id === vid);
          d.recoverAvoid = o ? { x: o.x, z: o.z, r: 0.24, until: this.t + 9 } : { x: d.x + (0.34 + d.corrF) * Math.cos(d.th), z: d.z + (0.34 + d.corrF) * Math.sin(d.th), r: 0.14, until: this.t + 9 };
          this.log(`${d.name}: blockiert – Ausweichmanöver`, 'warn', d.name);
        }
      } else d.stuckT = 0;
      // Dynamik: Beschleunigungs- und Lenkratenbegrenzung
      const acc = vCmd > d.v ? 0.4 : 1.0;
      d.v += clamp(vCmd - d.v, -acc * dt, acc * dt);
      const steerNew = d.steer + clamp(sCmd - d.steer, -DM.SRATE * dt, DM.SRATE * dt);
      const np = articulate(d, steerNew, dt, DM.LW / 2), nx = np.x, nz = np.z, nth = np.th;
      // Kollisionsprüfung mit der wahren Welt
      const shapes = this.worldShapes(d.id);
      let hitS = null;
      for (const o of [0.15, 0, -0.15]) { const cx = nx + o * Math.cos(nth), cz = nz + o * Math.sin(nth); for (const sh of shapes) if (sdf(sh, cx, cz) < 0.095) { hitS = sh; break; } if (hitS) break; }
      const hit = !!hitS || nx < SB.x0 + 0.12 || nx > SB.x1 - 0.12 || nz < SB.z0 + 0.12 || nz > SB.z1 - 0.12;
      if (hit && Math.abs(d.v) > 0.005) {
        if (!d.collide) {
          d.collide = true; this.mission.collisions++;
          const what = !hitS ? 'Rand der Sandkiste' : hitS.veh ? (this.vehicles.find((v) => v.id === hitS.veh) || {}).name : hitS.pile ? 'Schüttguthaufen' : hitS.name || 'Hindernis';
          this.log(`${d.name}: KOLLISION mit ${what} (${d.state}, v=${ACS.fmtNum(d.v * 100, 0)} cm/s)`, 'bad', d.name); this.emit('collision', { id: d.id });
        }
        d.v = 0;
        // Knicken im Stand bewegt das Gelenk seitlich: nur zulassen, wenn das frei ist
        const sp = articulate({ x: d.x, z: d.z, th: d.th, v: 0, steer: d.steer }, steerNew, dt, DM.LW / 2);
        if (!shapes.some((sh) => sdf(sh, sp.x, sp.z) < 0.095)) { d.x = sp.x; d.z = sp.z; d.steer = steerNew; }
      } else {
        if (!hit) d.collide = false;
        d.odo += Math.abs(d.v * dt); d.x = nx; d.z = nz; d.th = nth; d.steer = steerNew;
      }
    }

    dumpMaterial(d, dt) {
      const dv = Math.min(d.load, 2.6 * dt * d.tip);
      d.load -= dv;
      const s = this.skipPos(d), p = Object.values(this.piles).find((pp) => pp.id !== 'main' && hypot(pp.x - s.x, pp.z - s.z) < 0.7);
      if (p) p.V += dv; else this.mission.spilled += dv;
    }

    dumperAuto(d, dt) {
      const M = this.mission;
      d.waitT = Math.max(0, d.waitT - dt);
      // Abladebereich (Zone um den Abladepunkt) erst nach dem Verlassen freigeben
      const DZ = this.dumpPose(), ZONE = 1.3;
      if (this.dumpOwner === d.id && !['toDump', 'dock', 'dumping'].includes(d.state) && hypot(d.x - DZ.x, d.z - DZ.z) > ZONE + 0.05) this.dumpOwner = null;
      d.waitingZone = false;
      const follow = (vmax) => {
        const r = this.pursue(d, vmax);
        // Flotten-Konflikte
        const c = this.fleetConflict(d);
        if (c && !r.done) {
          // stetig abbremsen bis 0,3 m vor dem Konfliktpunkt (kein Stop-and-go)
          r.v = Math.min(r.v, Math.max(0, (c.dist - 0.3) * 0.7));
          d.conflictWith = c.o.id;
          if (!d.yieldEmitted && r.v < 0.02) { d.yieldEmitted = true; this.log(`${d.name}: gewährt Vorfahrt (${c.o.name})`, 'info', d.name); this.emit('fleet.yield', { id: d.id, other: c.o.id }); }
          const parked = c.o.state === 'loading' || c.o.state === 'waitQueue';
          // wartet der Radlader oder ein Dumper vor dem Abladebereich, wird er früher umfahren
          const lim = c.o.id === 'veh' ? (c.o.stopT > 1 ? 1.0 : 2.5) : c.o.waitingZone ? 1.5 : parked ? 10 : 3.5;
          if (r.v < 0.02 && (d.blockT += dt) > lim && d.goal) {
            d.blockT = 0; d.avoid = [{ x: c.o.x, z: c.o.z, r: 0.22, until: this.t + 6 }];
            this.replanIfNeeded(d, true);
          }
        } else { d.conflictWith = null; d.yieldEmitted = false; d.blockT = 0; }
        d.avoid = d.avoid.filter((a) => a.until > this.t);
        return r;
      };
      switch (d.state) {
        case 'idle':
          d.statusText = M.active ? 'wartet auf Auftrag' : 'bereit';
          if (M.active && d.waitT <= 0) {
            if (M.target && M.delivered + this.dumpers.filter((x) => x.load > 0.5 || ['toLoad', 'loading', 'toDump', 'dumping'].includes(x.state)).length >= M.target) break;
            if (d.load > 0.5) this.goDump(d); else this.goQueue(d);
          }
          return { v: 0, steer: d.steer };
        case 'toQueue': {
          if (this.loadOwner == null || this.loadOwner === d.id) {
            // Ladeplatz frei → direkt durchfahren, sobald nahe der Warteposition
            const Q = this.queuePose();
            if (hypot(d.x - Q.x, d.z - Q.z) < 0.3 && Math.abs(wrap(d.th - Q.th)) < 0.6) { this.loadOwner = d.id; this.goLoad(d); return { v: d.v, steer: d.steer }; }
          }
          d.statusText = 'fährt zur Ladestelle';
          const r = follow(DM.VMAX);
          if (r.done) {
            if (this.loadOwner == null || this.loadOwner === d.id) { this.loadOwner = d.id; this.goLoad(d); }
            else { d.state = 'waitQueue'; d.statusText = 'wartet: Ladeplatz belegt'; this.log(`${d.name}: wartet an der Warteposition (Ladeplatz belegt)`, 'info', d.name); this.emit('fleet.queue', { id: d.id }); }
          }
          return r;
        }
        case 'waitQueue':
          if (this.loadOwner == null) { this.loadOwner = d.id; this.goLoad(d); }
          return { v: 0, steer: d.steer };
        case 'toLoad': {
          const r = follow(DM.VMAX * 0.6);
          if (r.done) {
            d.state = 'loading'; d.loadDone = false; d.buckets = 0; d.statusText = 'wird beladen'; d.arriveT = this.t;
            const s = this.skipPos(d);
            this.log(`${d.name}: in Ladeposition (Abweichung ${Math.round(hypot(s.x - LOAD_SKIP.x, s.z - LOAD_SKIP.z) * 1000)} mm)`, 'info', d.name);
            this.emit('dmp.arrive', { id: d.id });
          }
          return r;
        }
        case 'loading':
          d.statusText = `wird beladen (${ACS.fmtNum(d.load, 1)} l)`;
          if (d.loadDone && this.exc.state !== 'toDumper') {
            if (this.loadOwner === d.id) this.loadOwner = null;
            this.goDump(d); this.emit('dmp.depart', { id: d.id });
            this.log(`${d.name}: fährt beladen zum ${this.dumpSite().name}`, 'info', d.name);
          }
          return { v: 0, steer: d.steer };
        case 'toDump': {
          // Abladebereich reservieren; ist er belegt, vor der Zone warten
          const D = DZ, dD = hypot(d.x - D.x, d.z - D.z);
          if (this.dumpOwner && this.dumpOwner !== d.id && dD < ZONE + 0.15) {
            d.waitingZone = true;
            if (d.statusText !== 'wartet: Abladebereich belegt') { d.statusText = 'wartet: Abladebereich belegt'; this.log(`${d.name}: wartet vor dem Abladebereich`, 'info', d.name); this.emit('fleet.queue', { id: d.id }); }
            return { v: 0, steer: d.steer };
          }
          if (!this.dumpOwner && dD < ZONE + 0.15) this.dumpOwner = d.id;
          d.statusText = 'fährt zum ' + this.dumpSite().name;
          const r = follow(DM.VMAX);
          if (r.done) { d.state = 'dock'; d.statusText = 'setzt rückwärts an den Abladehaufen'; this.dumpOwner = d.id; }
          return r;
        }
        case 'dock': {
          // rückwärts an den Abladepunkt: Heck auf den Zielpunkt ausrichten (Lenkung bei Rückwärtsfahrt umgekehrt)
          const D = this.dumpPose(), along = (d.x - D.x) * Math.cos(D.th) + (d.z - D.z) * Math.sin(D.th);
          if (along <= 0.01) { d.state = 'dumping'; d.timer = 0; d.statusText = 'kippt'; this.emit('dmp.dump', { id: d.id }); return { v: 0, steer: d.steer }; }
          const thDes = Math.atan2(d.z - D.z, d.x - D.x), herr = wrap(thDes - d.th);
          return { v: -0.12 * clamp(along / 0.15, 0.35, 1), steer: clamp(-1.6 * herr, -0.45, 0.45) };
        }
        case 'dumping':
          d.timer += dt;
          if (d.timer < 1.4) d.tip = d.timer / 1.4; else if (d.timer < 2.4) d.tip = 1; else d.tip = Math.max(0, 1 - (d.timer - 2.4) / 1.1);
          if (d.tip > 0.3) this.dumpMaterial(d, dt);
          if (d.timer > 3.6) {
            d.tip = 0; if (d.load > 0.05) { this.mission.spilled += d.load; } d.load = 0;
            M.delivered++; M.liters += DM.CAP; this._grow = true;
            this.log(`${d.name}: abgeladen – Fuhre ${M.delivered}${M.target ? ' / ' + M.target : ''}`, 'ok', d.name);
            // Mulde hinten: nach dem Kippen direkt vorwärts davon (Abladebereich wird beim Verlassen freigegeben)
            this.rebuildMap();
            if (M.target && M.delivered >= M.target) { d.state = 'idle'; d.path = null; if (this.dumpers.every((x) => x.state === 'idle' || x === d)) { this.log(`Mission abgeschlossen: ${M.delivered} Fuhren`, 'ok'); M.active = false; this.emit('mission.done'); } }
            else this.goQueue(d);
          }
          return { v: 0, steer: d.steer };
        case 'reverse':
          d.statusText = 'setzt zurück';
          if (hypot(d.x - d.revFrom.x, d.z - d.revFrom.z) > 0.4) {
            if (this.dumpOwner === d.id) this.dumpOwner = null;
            this.rebuildMap();
            if (M.target && M.delivered >= M.target) { d.state = 'idle'; d.path = null; if (this.dumpers.every((x) => x.state === 'idle' || x === d)) { this.log(`Mission abgeschlossen: ${M.delivered} Fuhren`, 'ok'); M.active = false; this.emit('mission.done'); } return { v: 0, steer: d.steer }; }
            this.goQueue(d); return { v: 0, steer: d.steer };
          }
          return { v: -0.15, steer: 0 };
      }
      return { v: 0, steer: d.steer };
    }

    // Ultraschall (Stufe 2+) und Lidar (Stufe 3+)
    sense(d, dt) {
      const shapes = this.worldShapes(d.id), c = Math.cos(d.th), s = Math.sin(d.th);
      const cast = (ox, oz, a, max, noPile) => { const dx = Math.cos(a), dz = Math.sin(a); let t = Math.min(max, rayBounds(ox, oz, dx, dz)), hitO = null; for (const o of shapes) { if (noPile && o.pile) continue; const tt = rayShape(o, ox, oz, dx, dz); if (tt < t) { t = tt; hitO = o; } } return [t, hitO]; };
      if (this.caps.uss) {
        // Echos je Sensor; für Halt/Verzögerung zählen nur Echos im Fahrkorridor (Fahrzeugbreite + Rand)
        d.corrF = 0.6; d.corrR = 0.6; d.corrFHit = null;
        ACS.USS_MOUNT.forEach((m, k) => {
          const ox = d.x + m.x * c - m.z * s, oz = d.z + m.x * s + m.z * c; let best = 0.6;
          for (const da of [-0.2, 0, 0.2]) {
            const a = m.a + da, [t, hitO] = cast(ox, oz, d.th + a, 0.6, true); best = Math.min(best, t);
            if (t < 0.6) {
              const lx = m.x + t * Math.cos(a), lz = m.z + t * Math.sin(a);
              if (Math.abs(lz) < 0.13) { if (lx > 0) { if (lx - 0.235 < d.corrF) { d.corrF = lx - 0.235; d.corrFHit = hitO; } } else d.corrR = Math.min(d.corrR, -0.24 - lx); }
            }
          }
          d.uss[k] = best;
        });
      }
      if (this.caps.lidar && (d.lidarT -= dt) <= 0) {
        d.lidarT = 0.1; d.lidar = [];
        const ox = d.x - 0.05 * c, oz = d.z - 0.05 * s, N = 120;
        let newly = [];
        for (let k = 0; k < N; k++) {
          const a = d.th + (k / N) * 2 * Math.PI, [t, o] = cast(ox, oz, a, 2.5);
          d.lidar.push({ x: ox + t * Math.cos(a), z: oz + t * Math.sin(a), hit: t < 2.5, unk: o && !o.known && !o.veh && !o.pile });
          if (o && o.known === false && t < 1.6) newly.push(o);
        }
        newly = [...new Set(newly)];
        if (newly.length) {
          newly.forEach((o) => { o.known = true; this.log(`${d.name}: Lidar erkennt Hindernis (${o.name})`, 'warn', d.name); });
          this.rebuildMap(); this.emit('obstacles');
          for (const dd of this.dumpers) this.replanIfNeeded(dd, false);
        }
      }
    }

    // ---- Fremdfahrzeug (nicht vernetzt) ---------------------------------------
    updForeign(f, dt, halted) {
      const P = f.loop, n = P.length;
      let best = f.pi, bd = Infinity;
      for (let k = 0; k < 10; k++) { const i = (f.pi + k) % n, dd = hypot(P[i].x - f.x, P[i].z - f.z); if (dd < bd) { bd = dd; best = i; } }
      f.pi = best;
      const tgt = P[(best + 6) % n], alpha = wrap(Math.atan2(tgt.z - f.z, tgt.x - f.x) - f.th);
      const fSteer = clamp(steerFor((2 * Math.sin(alpha)) / 0.3, 0.12), -0.62, 0.62);
      // Eigenschutz: hält an, wenn ein Fahrzeug unmittelbar vor ihm steht
      let blocked = false;
      // Dumperkontur (Front, Mitte, Heck) gegen den eigenen Weg voraus prüfen
      const pts = this.dumpers.flatMap((o) => [-0.2, 0, 0.2].map((l) => ({ x: o.x + l * Math.cos(o.th), z: o.z + l * Math.sin(o.th) })));
      for (let k = 1; k < 14 && !blocked; k++) { const p = P[(best + k) % n]; for (const o of pts) if (hypot(p.x - o.x, p.z - o.z) < 0.32 && hypot(o.x - f.x, o.z - f.z) < 0.9) blocked = true; }
      f.stopT = blocked && Math.abs(f.v) < 0.02 ? (f.stopT || 0) + dt : 0;
      const vT = blocked ? 0 : 0.17;
      f.statusText = blocked ? 'hält (Fahrzeug voraus)' : 'fährt Runde (ferngesteuert)';
      f.v += clamp(vT - f.v, -1.0 * dt, 0.5 * dt);
      const fp = articulate(f, f.steer + clamp(fSteer - f.steer, -dt, dt), dt, 0.12);
      f.steer += clamp(fSteer - f.steer, -dt, dt); f.x = fp.x; f.z = fp.z; f.th = fp.th;
    }

    // ---- Drohne -------------------------------------------------------------
    startSurvey() {
      const dr = this.drone; if (!dr || dr.state !== 'pad' || dr.manual) return;
      dr.x = DRONE_PAD.x; dr.z = DRONE_PAD.z;
      const wps = [{ x: DRONE_PAD.x, y: 1.3, z: DRONE_PAD.z }];
      const lines = [-1.55, -0.78, 0, 0.78, 1.55];
      lines.forEach((z, i) => { const xs = i % 2 ? [-2.7, 2.7] : [2.7, -2.7]; xs.forEach((x) => wps.push({ x, y: 1.3, z })); });
      wps.push({ x: DRONE_PAD.x, y: 1.3, z: DRONE_PAD.z }, { x: DRONE_PAD.x, y: 0.08, z: DRONE_PAD.z, land: true });
      dr.wps = wps; dr.wpi = 0; dr.state = 'flying'; dr.cover.fill(0); dr.surveys++;
      this.log('Drohne: Start zum Vermessungsflug', 'info', 'Drohne'); this.emit('drone.takeoff', { id: 'drone' });
    }
    droneReturn(dr) {
      dr.wps = [{ x: DRONE_PAD.x, y: Math.max(0.6, dr.y), z: DRONE_PAD.z }, { x: DRONE_PAD.x, y: 0.08, z: DRONE_PAD.z, land: true }];
      dr.wpi = 0; dr.state = 'flying'; dr.returning = true;
    }
    updDrone(dr, dt, halted) {
      if (dr.manual) {
        // Teleoperation: Geschwindigkeiten im Drohnen-Koordinatensystem, Geofence um die Baustelle
        const u = dr.input, k = halted ? 0 : 1;
        const fx = Math.cos(dr.yaw), fz = Math.sin(dr.yaw), rx = -Math.sin(dr.yaw), rz = Math.cos(dr.yaw);
        const tvx = k * 0.55 * (u.fwd * fx + u.side * rx), tvz = k * 0.55 * (u.fwd * fz + u.side * rz), tvy = k * 0.35 * u.up;
        const a = Math.min(1, dt * 3); dr.vx += (tvx - dr.vx) * a; dr.vz += (tvz - dr.vz) * a; dr.vy += (tvy - dr.vy) * a;
        dr.yaw = wrap(dr.yaw + k * 1.3 * u.yaw * dt);
        if (dr.y <= 0.081 && tvy <= 0) { dr.vx = dr.vz = dr.vy = 0; dr.state = 'pad'; dr.statusText = 'gelandet (Teleoperation)'; }
        else { dr.state = 'manual'; dr.statusText = halted ? 'schwebt (sicherer Halt)' : 'Teleoperation'; }
        dr.x = clamp(dr.x + dr.vx * dt, SB.x0 - 0.3, 3.8); dr.z = clamp(dr.z + dr.vz * dt, SB.z0 - 0.3, SB.z1 + 0.3); dr.y = clamp(dr.y + dr.vy * dt, 0.08, 2.0);
        this.droneCover(dr);
        return;
      }
      if (dr.state === 'pad') {
        dr.statusText = 'auf Landeplattform';
        if (this.mission.active && (dr.nextT -= dt) <= 0) { dr.nextT = 150; this.startSurvey(); }
        return;
      }
      if (dr.state === 'manual') this.droneReturn(dr);
      const w = dr.wps[dr.wpi]; if (!w) return;
      if (halted && !w.land) { // sicherer Halt: Schweben, bei Verbindungsverlust Rückkehr
        dr.vx *= 0.9; dr.vz *= 0.9; dr.vy *= 0.9; dr.statusText = 'schwebt (sicherer Halt)';
      } else {
        const dx = w.x - dr.x, dy = w.y - dr.y, dz = w.z - dr.z, dist = hypot(dx, dy, dz), vmax = w.land ? 0.25 : 0.55;
        const sp = Math.min(vmax, dist * 1.5);
        const tvx = (dx / (dist || 1)) * sp, tvy = (dy / (dist || 1)) * sp, tvz = (dz / (dist || 1)) * sp;
        dr.vx += (tvx - dr.vx) * Math.min(1, dt * 3); dr.vy += (tvy - dr.vy) * Math.min(1, dt * 3); dr.vz += (tvz - dr.vz) * Math.min(1, dt * 3);
        if (hypot(dr.vx, dr.vz) > 0.05) dr.yaw = Math.atan2(dr.vz, dr.vx);
        if (dist < 0.06) {
          dr.wpi++;
          if (dr.wpi >= dr.wps.length) { dr.state = 'pad'; dr.vx = dr.vy = dr.vz = 0; if (dr.returning) dr.returning = false; else this.droneResult(dr); return; }
        }
        dr.statusText = dr.returning ? (w.land ? 'landet' : 'Rückflug zur Plattform') : dr.wpi === 0 ? 'steigt' : w.land ? 'landet' : dr.wpi >= dr.wps.length - 2 ? 'Rückflug' : `Mäanderflug Bahn ${Math.ceil(dr.wpi / 2)}/5`;
      }
      dr.x += dr.vx * dt; dr.y += dr.vy * dt; dr.z += dr.vz * dt;
      this.droneCover(dr);
    }
    droneCover(dr) {
      // Bodenabdeckung der Kamera (Bildbereich ~ 1,6 × 1,2 m bei 1,3 m Flughöhe)
      if (dr.y > 0.9) {
        const fw = 0.8 * (dr.y / 1.3), fd = 0.6 * (dr.y / 1.3);
        for (let j = 0; j < 40; j++) for (let i = 0; i < 60; i++) { const x = SB.x0 + (i + 0.5) * 0.1, z = SB.z0 + (j + 0.5) * 0.1; if (Math.abs(x - dr.x) < fw && Math.abs(z - dr.z) < fd) dr.cover[j * 60 + i] = 1; }
        let found = false;
        for (const o of this.obstacles) if (!o.known && Math.abs(o.x - dr.x) < fw && Math.abs(o.z - dr.z) < fd) { o.known = true; found = true; this.log(`Drohne: Hindernis aus der Luft erkannt (${o.name})`, 'warn', 'Drohne'); }
        if (found) { this.rebuildMap(); this.emit('obstacles'); for (const d of this.dumpers) this.replanIfNeeded(d, false); }
      }
    }
    droneResult(dr) {
      const n = (v) => v * (1 + (Math.random() - 0.5) * 0.04);
      const cov = dr.cover.reduce((a, b) => a + b, 0) / dr.cover.length;
      dr.result = { t: this.t, pile: n(this.piles.main.V), dumpA: n(this.piles.A.V), dumpB: n(this.piles.B.V), cover: cov, obstacles: this.obstacles.length };
      this.log(`Drohne: Karte aktualisiert – Haufen ${ACS.fmtNum(dr.result.pile, 1)} l, Abladen A ${ACS.fmtNum(dr.result.dumpA, 1)} l, Abdeckung ${Math.round(cov * 100)} %`, 'ok', 'Drohne');
      this.emit('drone.result', { id: 'drone' });
    }

    // Kennzahlen
    kpis() {
      const M = this.mission, T = Math.max(1, this.t - M.startT);
      return { delivered: M.delivered, liters: M.liters, cycles: M.cycles, fill: M.cycles ? M.fillSum / Math.max(1, M.cycles - (this.exc.state === 'dig' ? 1 : 0)) : 0, collisions: M.collisions, spilled: M.spilled, rate: M.active || M.delivered ? (M.liters / T) * 60 : 0, pile: this.piles.main.V, dump: this.dumpPile().V };
    }
  }
  // Ultraschall-Anbauorte am Dumper (Fahrzeugkoordinaten, Blickrichtung)
  ACS.USS_MOUNT = [
    { x: 0.225, z: -0.08, a: -0.55 }, { x: 0.235, z: -0.03, a: -0.12 }, { x: 0.235, z: 0.03, a: 0.12 }, { x: 0.225, z: 0.08, a: 0.55 },
    { x: -0.24, z: -0.06, a: Math.PI + 0.25 }, { x: -0.24, z: 0.06, a: Math.PI - 0.25 },
  ];
  ACS.Sim = Sim;
  ACS.SIMCONST = { EXC_POS, LOAD_SKIP, DUMPS, DRONE_PAD, BUCKET_CAP, DM, GEO };
})();
