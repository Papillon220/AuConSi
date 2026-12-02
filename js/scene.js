/* ==========================================================================
   AuConSim – 3D-Szene (three.js r147): Labor, Sandkiste, Maschinen,
   Sensorvisualisierung, Hervorhebung von Komponenten, Kameras
   Bagger: Geometrie angelehnt an einen 22-t-Serienbagger (1:12), Löffelumlenkung als
   Koppelgetriebe (Schwinge + Lasche). Dumper: Knicklenker angelehnt an
   einen 9-t-Serien-Dumper (1:12), Kabine vorn, Mulde hinten (Rückwärtskippen).
   Radlader: Hubgerüst aus CAD-Daten (js/wl_cad.js, vereinfachte STL), P-Kinematik.
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS;
  const G = ACS.EXC_GEO, DM = ACS.DMP_GEO;

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0.08 }, o));
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; return me; };
  const cyl = (r1, r2, h, m, seg = 20) => { const me = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); me.castShadow = true; return me; };
  const zcyl = (r, w, m, x, y, z, seg = 20) => { const c = cyl(r, r, w, m, seg); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); return c; };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // Fläche aus 2D-Profil (x, y) quer extrudiert (Breite w, mittig in z)
  const profile = (pts, w, m) => {
    const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }); g.translate(0, 0, -w / 2);
    const me = new THREE.Mesh(g, m); me.castShadow = true; me.receiveShadow = true; return me;
  };
  // Balken zwischen zwei Punkten in einer Ebene (für Laschen, Schläuche)
  const linkBox = (h, d, m) => { const g = new THREE.BoxGeometry(1, h, d); g.translate(0.5, 0, 0); const me = new THREE.Mesh(g, m); me.castShadow = true; return me; };
  const setLink = (me, ax, ay, bx, by) => { me.position.set(ax, ay, me.position.z); me.rotation.z = Math.atan2(by - ay, bx - ax); me.scale.x = Math.hypot(bx - ax, by - ay); };

  // Prozedurale Texturen
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    t.userData = { canvas: c };
    return t;
  }
  function noiseFill(ctx, w, h, base, spread, n, rmin, rmax) {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const l = spread[0] + Math.random() * (spread[1] - spread[0]);
      ctx.fillStyle = `hsl(${spread[2] + Math.random() * 12},${spread[3]}%,${l}%)`;
      ctx.beginPath(); ctx.arc(Math.random() * w, Math.random() * h, rmin + Math.random() * (rmax - rmin), 0, 7); ctx.fill();
    }
  }
  const TEX = {};
  function textures() {
    if (TEX.sand) return TEX;
    TEX.sand = canvasTex(512, 512, (c, w, h) => noiseFill(c, w, h, '#cbb38a', [55, 78, 32, 35], 9000, 0.6, 1.8), [6, 4]);
    TEX.gravel = canvasTex(256, 256, (c, w, h) => noiseFill(c, w, h, '#8d8a84', [32, 78, 30, 6], 2600, 1.2, 3.4), [3, 2]);
    TEX.floor = canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#9a9c9f'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 2; for (let x = 0; x <= w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); c.beginPath(); c.moveTo(0, x); c.lineTo(w, x); c.stroke(); } }, [6, 5]);
    TEX.wood = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#b07a45'; c.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { c.strokeStyle = `rgba(80,45,15,${0.1 + Math.random() * 0.2})`; c.beginPath(); const y = Math.random() * h; c.moveTo(0, y); c.bezierCurveTo(w / 3, y + 4, (2 * w) / 3, y - 4, w, y + 1); c.stroke(); } }, [4, 1]);
    TEX.tread = canvasTex(64, 128, (c, w, h) => { c.fillStyle = '#1b1c1e'; c.fillRect(0, 0, w, h); c.fillStyle = '#2c2e31'; for (let y = 0; y < h; y += 16) { c.beginPath(); c.moveTo(4, y); c.lineTo(w / 2, y + 8); c.lineTo(w - 4, y); c.lineTo(w - 4, y + 5); c.lineTo(w / 2, y + 13); c.lineTo(4, y + 5); c.fill(); } }, [1, 3]);
    return TEX;
  }
  // gut lesbare Beschriftung als Sprite (hohe Auflösung, Breite passend zum Text)
  function labelSprite(text, color = '#111', bg = 'rgba(255,255,255,0.92)', height = 0.08) {
    const fs = 96, pad = 36, ctx0 = document.createElement('canvas').getContext('2d'); ctx0.font = `bold ${fs}px system-ui, sans-serif`;
    const W = Math.ceil(ctx0.measureText(text).width + 2 * pad), H = fs + 2 * 22;
    const t = canvasTex(W, H, (c, w, h) => {
      c.fillStyle = bg; c.beginPath(); if (c.roundRect) c.roundRect(4, 4, w - 8, h - 8, 26); else c.rect(4, 4, w - 8, h - 8); c.fill();
      c.fillStyle = color; c.font = `bold ${fs}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 4);
    });
    t.minFilter = THREE.LinearMipmapLinearFilter;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true })); s.scale.set((height * W) / H, height, 1); return s;
  }

  // ---------------------------------------------------------------------------
  class Scene3D {
    constructor(host) {
      this.host = host;
      this.renderer = new THREE.WebGLRenderer({ antialias: true });
      this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      host.appendChild(this.renderer.domElement);
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(42, 1, 0.02, 80);
      this.camera.position.set(0.6, 4.6, 5.4);
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.target.set(0, 0, 0.1); this.controls.enableDamping = true; this.controls.maxPolarAngle = Math.PI * 0.49; this.controls.minDistance = 0.25; this.controls.maxDistance = 16;
      this.insetCam = new THREE.PerspectiveCamera(62, 4 / 3, 0.01, 30);
      this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a66, 0.75); this.scene.add(this.hemi);
      const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 0.95)); sun.position.set(-3, 7, 4); sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4, near: 1, far: 20 }); sun.shadow.bias = -0.0005;
      this.scene.add(sun);
      this.parts = []; this.hl = []; this.hlT = 0;
      this.raycaster = new THREE.Raycaster();
      textures();
      this.buildLab();
      this.dyn = new THREE.Group(); this.scene.add(this.dyn);
      this.resize();
    }
    resize() {
      const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500;
      this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    }
    setTheme(dark) {
      this.scene.background = new THREE.Color(dark ? 0x17191c : 0xe4e7ea);
      this.scene.fog = new THREE.Fog(this.scene.background, 14, 30);
      this.floor.material.color.set(dark ? 0x6b6e72 : 0xffffff);
      this.hemi.intensity = dark ? 0.6 : 0.75;
    }
    register(veh, comp, obj) {
      obj.traverse((m) => { if (m.isMesh && m.material && !m.userData.ownMat) { m.material = m.material.clone(); m.userData.ownMat = true; } });
      this.parts.push({ veh, comp, obj });
    }

    // ---- Labor und Sandkiste --------------------------------------------------
    buildLab() {
      const S = this.scene, T = TEX, SB = ACS.SANDBOX;
      const floor = (this.floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 11), mat(0xffffff, { map: T.floor, roughness: 0.9 })));
      floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; floor.receiveShadow = true; S.add(floor);
      const sand = new THREE.Mesh(new THREE.PlaneGeometry(SB.x1 - SB.x0, SB.z1 - SB.z0), mat(0xffffff, { map: T.sand, roughness: 1 }));
      sand.rotation.x = -Math.PI / 2; sand.position.y = 0.001; sand.receiveShadow = true; S.add(sand);
      const wm = mat(0xffffff, { map: T.wood, roughness: 0.8 });
      const W = SB.x1 - SB.x0, D = SB.z1 - SB.z0, th = 0.06, wh = 0.16;
      S.add(box(W + 2 * th, wh, th, wm, 0, wh / 2 - 0.02, SB.z0 - th / 2), box(W + 2 * th, wh, th, wm, 0, wh / 2 - 0.02, SB.z1 + th / 2), box(th, wh, D, wm, SB.x0 - th / 2, wh / 2 - 0.02, 0), box(th, wh, D, wm, SB.x1 + th / 2, wh / 2 - 0.02, 0));
      // Command Center (Echtmaßstab): Tisch, drei Monitore mit Live-Lagebild, PC, Gamepad, Stuhl
      const cc = new THREE.Group(); cc.position.set(-4.25, 0, 0.4); cc.rotation.y = -Math.PI / 2;
      const desk = mat(0xd9d4cc), dark = mat(0x2b2d31);
      cc.add(box(1.9, 0.04, 0.75, desk, 0, 0.74, 0));
      [[-0.9, -0.32], [0.9, -0.32], [-0.9, 0.32], [0.9, 0.32]].forEach(([x, z]) => cc.add(box(0.04, 0.74, 0.04, dark, x, 0.37, z)));
      this.monitors = [];
      [-0.63, 0, 0.63].forEach((x, i) => {
        const m = new THREE.Group(); m.position.set(x, 0.76, -0.2); m.rotation.y = (i - 1) * -0.28;
        m.add(box(0.62, 0.38, 0.03, dark, 0, 0.33, 0));
        const tex = canvasTex(1024, 620, () => {}); tex.minFilter = THREE.LinearMipmapLinearFilter;
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.59, 0.357), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.set(0, 0.33, 0.016); m.add(scr);
        m.add(box(0.05, 0.14, 0.05, dark, 0, 0.07, 0), box(0.22, 0.012, 0.16, dark, 0, 0.006, 0)); cc.add(m);
        this.monitors.push(tex);
      });
      cc.add(box(0.2, 0.44, 0.44, dark, 0.8, 0.96, -0.05));
      cc.add(box(0.44, 0.02, 0.15, dark, 0, 0.77, 0.16));
      cc.add(box(0.15, 0.04, 0.09, mat(0x3a3d44), -0.4, 0.78, 0.18));
      const chair = new THREE.Group(); chair.position.set(0, 0, 0.75); chair.add(box(0.45, 0.06, 0.45, mat(0x30343a), 0, 0.46, 0), box(0.45, 0.5, 0.06, mat(0x30343a), 0, 0.72, 0.22), box(0.05, 0.45, 0.05, dark, 0, 0.22, 0)); cc.add(chair);
      const sign = labelSprite('Command Center', '#ffffff', 'rgba(42,120,214,0.95)', 0.13); sign.position.set(0, 1.62, -0.25); cc.add(sign);
      S.add(cc); this.register('lab', 'lab.cc', cc); this.ccObj = cc;
      this.drawMonitors(null);
      // WLAN-Access-Point auf Stativ
      const ap = new THREE.Group(); ap.position.set(-3.4, 0, -2.45);
      ap.add(cyl(0.015, 0.015, 1.6, mat(0x555a60)).translateY(0.8));
      ap.add(box(0.22, 0.05, 0.16, mat(0xf2f2f2), 0, 1.62, 0));
      [-0.08, 0, 0.08].forEach((x) => ap.add(cyl(0.006, 0.006, 0.14, mat(0x222222)).translateX(x).translateY(1.72)));
      S.add(ap); this.register('lab', 'lab.ap', ap);
      // Deckenkameras (Referenzlokalisierung)
      const ceil = new THREE.Group();
      this.ceilCams = [];
      [[-3.35, 2.35], [3.35, -2.35]].forEach(([x, z]) => {
        const g = new THREE.Group(); g.position.set(x, 0, z);
        g.add(cyl(0.02, 0.02, 2.6, mat(0x555a60)).translateY(1.3));
        const cam = box(0.12, 0.08, 0.08, mat(0x24272b), 0, 2.6, 0); cam.lookAt(V3(-x * 0.4, -2, -z * 0.4)); g.add(cam);
        ceil.add(g); this.ceilCams.push(V3(x * 0.98, 2.55, z * 0.98));
      });
      S.add(ceil); this.register('lab', 'lab.ceil', ceil);
      // Landeplattform Drohne
      const dp = new THREE.Group(); dp.position.set(ACS.SIMCONST.DRONE_PAD.x, 0, ACS.SIMCONST.DRONE_PAD.z);
      dp.add(box(0.4, 0.06, 0.4, mat(0x3a3d44), 0, 0.03, 0));
      const H = canvasTex(256, 256, (c) => { c.fillStyle = '#3a3d44'; c.fillRect(0, 0, 256, 256); c.strokeStyle = '#fff'; c.lineWidth = 12; c.beginPath(); c.arc(128, 128, 104, 0, 7); c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 120px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', 128, 136); });
      const hp = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: H })); hp.rotation.x = -Math.PI / 2; hp.position.y = 0.062; dp.add(hp);
      S.add(dp); this.dronePad = dp;
      this.markers = new THREE.Group(); S.add(this.markers);
    }

    // Live-Inhalte der Command-Center-Monitore (große Schrift, gut lesbar)
    drawMonitors(sim) {
      if (!this.monitors) return;
      const [m1, m2, m3] = this.monitors.map((t) => t.userData.canvas.getContext('2d'));
      const W = 1024, H = 620, bg = '#0e1621', ink = '#e6edf5', mut = '#8ea3b8', acc = '#4ea1ff';
      const head = (c, t) => { c.fillStyle = bg; c.fillRect(0, 0, W, H); c.fillStyle = '#16263a'; c.fillRect(0, 0, W, 78); c.fillStyle = ink; c.font = 'bold 44px system-ui, sans-serif'; c.textBaseline = 'middle'; c.fillText(t, 28, 40); };
      // 1: Lagebild
      head(m1, 'Lagebild');
      const SB = ACS.SANDBOX, sc = Math.min((W - 60) / 6, (H - 120) / 4), ox = W / 2, oz = 78 + (H - 78) / 2, X = (x) => ox + x * sc, Z = (z) => oz + z * sc;
      m1.fillStyle = '#2a2418'; m1.fillRect(X(SB.x0), Z(SB.z0), 6 * sc, 4 * sc); m1.strokeStyle = '#6b5a3a'; m1.lineWidth = 4; m1.strokeRect(X(SB.x0), Z(SB.z0), 6 * sc, 4 * sc);
      if (sim) {
        for (const p of Object.values(sim.piles)) { const r = ACS.pileGeom(p.V).r; if (r > 0.02) { m1.fillStyle = '#8f8b85'; m1.beginPath(); m1.arc(X(p.x), Z(p.z), r * sc, 0, 7); m1.fill(); } }
        for (const o of sim.obstacles) { m1.fillStyle = o.known ? '#c9d2dc' : '#e5534b'; if (o.type === 'circle') { m1.beginPath(); m1.arc(X(o.x), Z(o.z), Math.max(5, o.r * sc), 0, 7); m1.fill(); } else { m1.save(); m1.translate(X(o.x), Z(o.z)); m1.rotate(o.ang || 0); m1.fillRect((-o.w / 2) * sc, (-o.d / 2) * sc, o.w * sc, o.d * sc); m1.restore(); } }
        sim.dumpers.forEach((d) => { if (d.path && !d.manual) { m1.strokeStyle = d.id === 'd1' ? '#ff9a52' : '#62a8ff'; m1.lineWidth = 5; m1.beginPath(); d.path.forEach((p, i) => (i ? m1.lineTo(X(p.x), Z(p.z)) : m1.moveTo(X(p.x), Z(p.z)))); m1.stroke(); } });
        const v = (x, z, th, col, lab) => { m1.save(); m1.translate(X(x), Z(z)); m1.rotate(th); m1.fillStyle = col; m1.fillRect(-0.23 * sc, -0.1 * sc, 0.46 * sc, 0.2 * sc); m1.restore(); m1.fillStyle = ink; m1.font = 'bold 34px system-ui, sans-serif'; m1.fillText(lab, X(x) + 0.22 * sc, Z(z) - 0.2 * sc); };
        v(sim.exc.x, sim.exc.z, sim.exc.th, '#f2b705', 'Bagger');
        sim.dumpers.forEach((d) => v(d.x, d.z, d.th, d.id === 'd1' ? '#e8772e' : '#3f86c9', d.id === 'd1' ? 'D1' : 'D2'));
        if (sim.foreign) v(sim.foreign.x, sim.foreign.z, sim.foreign.th, '#4f9a3a', 'R');
        if (sim.drone) { m1.strokeStyle = acc; m1.lineWidth = 6; m1.beginPath(); m1.arc(X(sim.drone.x), Z(sim.drone.z), 14, 0, 7); m1.stroke(); }
      }
      // 2: Fahrzeuge
      head(m2, 'Fahrzeuge');
      if (sim) {
        sim.vehicles.forEach((veh, i) => {
          const y = 120 + i * 98; m2.fillStyle = i % 2 ? '#132032' : '#101b2a'; m2.fillRect(16, y - 40, W - 32, 92);
          m2.fillStyle = ink; m2.font = 'bold 38px system-ui, sans-serif'; m2.fillText(veh.name, 34, y - 6);
          m2.fillStyle = mut; m2.font = '32px system-ui, sans-serif'; m2.fillText((veh.manual ? 'Teleop · ' : '') + (veh.statusText || ''), 34, y + 32);
          m2.textAlign = 'right'; m2.fillStyle = veh.id === 'veh' ? mut : veh.link ? '#4cbb6c' : '#e5534b'; m2.font = 'bold 32px system-ui, sans-serif';
          m2.fillText(veh.id === 'veh' ? 'nicht vernetzt' : veh.link ? `● ${Math.round(veh.lat)} ms` : '● getrennt', W - 34, y - 6); m2.textAlign = 'left';
        });
      }
      // 3: Mission
      head(m3, 'Mission');
      if (sim) {
        const k = sim.kpis(), rows = [['Fuhren', `${k.delivered}${sim.mission.target ? ' / ' + sim.mission.target : ''}`], ['Transportiert', ACS.fmtNum(k.liters, 1) + ' l'], ['Leistung', ACS.fmtNum(k.rate, 1) + ' l/min'], ['Haufen (Rest)', ACS.fmtNum(k.pile, 1) + ' l']];
        rows.forEach(([a, b], i) => { const y = 130 + i * 62; m3.fillStyle = mut; m3.font = '36px system-ui, sans-serif'; m3.fillText(a, 34, y); m3.fillStyle = ink; m3.font = 'bold 40px system-ui, sans-serif'; m3.textAlign = 'right'; m3.fillText(b, W - 34, y); m3.textAlign = 'left'; });
        if (sim.estop) { m3.fillStyle = '#c62828'; m3.fillRect(16, 390, W - 32, 70); m3.fillStyle = '#fff'; m3.font = 'bold 44px system-ui, sans-serif'; m3.fillText('NOT-HALT', 34, 426); }
        else sim.logs.slice(-4).reverse().forEach((e, i) => { m3.fillStyle = e.lvl === 'bad' ? '#ff8a80' : e.lvl === 'warn' ? '#ffcc66' : mut; m3.font = '28px system-ui, sans-serif'; const t = e.msg.length > 52 ? e.msg.slice(0, 51) + '…' : e.msg; m3.fillText(t, 34, 410 + i * 50); });
      }
      this.monitors.forEach((t) => (t.needsUpdate = true));
    }

    groundRect(cx, cz, w, d, ang, color, dashed) {
      const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]].map(([x, z]) => V3(cx + x * Math.cos(ang) - z * Math.sin(ang), 0.006, cz + x * Math.sin(ang) + z * Math.cos(ang)));
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const l = dashed ? new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: 0.05, gapSize: 0.035 })) : new THREE.Line(g, new THREE.LineBasicMaterial({ color }));
      if (dashed) l.computeLineDistances();
      return l;
    }

    // ---- Bagger (Geometrie angelehnt an einen 22-t-Serienbagger, 1:12) -----------------------
    buildExcavator(stage) {
      const yel = mat(0xf5b400, { roughness: 0.45, metalness: 0.15 });
      const dk = mat(0x2a2c30, { roughness: 0.7 }), steel = mat(0x8b9097, { metalness: 0.6, roughness: 0.35 }), chrome = mat(0xdfe3e8, { metalness: 0.9, roughness: 0.15 });
      const orange = mat(0xff6a13, { emissive: 0x401000 }), glass = mat(0x7fb1d6, { transparent: true, opacity: 0.45, metalness: 0.4, roughness: 0.05 });
      const root = new THREE.Group();
      // Unterwagen: Kettenlaufwerk (Länge 4,45 m, Spur 2,39 m, Bodenplatten 600 mm)
      const under = new THREE.Group(); root.add(under);
      const tracks = new THREE.Group(); this.excTracks = [];
      const TL = 0.37, TH = 0.075, TR = TH / 2, TW = 0.05, xs = TL / 2 - TR;
      const perim = 2 * (2 * xs) + 2 * Math.PI * TR;
      [-1, 1].forEach((sd) => {
        const t = new THREE.Group(); t.position.z = sd * 0.1;
        // Kettenrahmen, Turas (Antrieb hinten) und Leitrad (vorn), Laufrollen
        t.add(box(2 * xs, 0.04, TW * 0.7, dk, 0, TR, 0));
        t.add(zcyl(TR * 0.82, TW * 0.6, steel, -xs, TR, 0, 18), zcyl(TR * 0.8, TW * 0.6, dk, xs, TR, 0, 18));
        for (let k = 0; k < 6; k++) t.add(zcyl(0.011, TW * 0.55, steel, -xs + 0.03 + (k * (2 * xs - 0.06)) / 5, 0.016, 0, 10));
        t.add(zcyl(0.008, TW * 0.5, steel, -0.05, TH - 0.01, 0, 8), zcyl(0.008, TW * 0.5, steel, 0.05, TH - 0.01, 0, 8));
        t.add(zcyl(0.022, 0.02, steel, -xs, TR, -sd * 0.03, 14)); // Fahrmotor
        // Bodenplatten als Instanzen entlang der Kettenkontur
        const n = Math.round(perim / 0.0125), shoes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0105, 0.006, TW), mat(0x1c1d1f, { roughness: 0.85, metalness: 0.3 }), n);
        shoes.castShadow = true; t.add(shoes);
        tracks.add(t); this.excTracks.push({ shoes, n, xs, TR, TH, off: 0, last: -1 });
      });
      this.excTracks.forEach((tr) => this.layTrack(tr));
      under.add(tracks); this.register('exc', 'exc.tracks', tracks);
      under.add(box(0.14, 0.04, 0.16, dk, 0, 0.065, 0));
      const ring = cyl(0.075, 0.075, 0.016, steel, 32); ring.position.y = 0.087; under.add(ring); this.register('exc', 'exc.swing', ring);
      if (stage >= 2) { const enc = cyl(0.012, 0.012, 0.016, mat(0x3a7bd5)); enc.position.set(0.065, 0.087, 0.05); under.add(enc); this.register('exc', 'exc.enc', enc); }
      // Oberwagen (Heckradius 2,85 m)
      // Rahmen, Motorraum und Gegengewicht bilden einen geschlossenen Körper (Grundriss: Rechteck + Heckbogen)
      const up = new THREE.Group(); up.position.y = 0.095; root.add(up);
      const RT = 0.2375, HW = 0.114, BV = 0.008;
      const plan = (xf, r, hw, h, m, bevel) => {
        const al = Math.asin(hw / r), s = new THREE.Shape(); s.moveTo(xf, -hw);
        for (let k = 0; k <= 24; k++) { const a = Math.PI + al - (2 * al * k) / 24; s.lineTo(r * Math.cos(a), r * Math.sin(a)); }
        s.lineTo(xf, hw); s.closePath();
        const g = new THREE.ExtrudeGeometry(s, bevel ? { depth: h - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 } : { depth: h, bevelEnabled: false });
        g.rotateX(-Math.PI / 2); if (bevel) g.translate(0, bevel, 0);
        const me = new THREE.Mesh(g, m); me.castShadow = true; me.receiveShadow = true; return me;
      };
      up.add(plan(-0.02, RT - BV, HW - BV, 0.092, yel, BV)); // Motorraum + Gegengewicht (Oberkante 2,25 m)
      up.add(plan(-0.125, RT + 0.0012, HW + 0.0012, 0.03, dk, 0)); // dunkles Gegengewicht-Unterteil
      up.add(box(0.147, 0.028, 2 * HW, dk, 0.0525, 0.014, 0)); // Drehrahmen vorn
      const louv = mat(0xffffff, { map: canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#1e1f22'; c.fillRect(0, 0, w, h); c.fillStyle = '#3a3c40'; for (let y = 4; y < h; y += 8) c.fillRect(4, y, w - 8, 4); }), roughness: 0.8 });
      up.add(box(0.075, 0.036, 0.002, louv, -0.085, 0.058, HW + 0.001), box(0.05, 0.03, 0.002, louv, -0.06, 0.055, -HW - 0.001)); // Seitengitter
      // Motorhaube mit Lüftungsgittern, Auspuff
      up.add(box(0.13, 0.01, 0.13, yel, -0.105, 0.097, 0.03));
      up.add(box(0.07, 0.0015, 0.09, louv, -0.09, 0.1025, 0.03));
      up.add(cyl(0.005, 0.006, 0.04, dk).translateX(-0.045).translateY(0.12).translateZ(0.075));
      [-0.06, 0.06].forEach((z) => up.add(box(0.004, 0.01, 0.022, mat(0xd23b2a, { emissive: 0x400000 }), -Math.sqrt(RT * RT - z * z) - 0.001, 0.065, z))); // Heckleuchten
      // Tank und Staukasten rechts vorn mit Trittflächen, Geländer
      up.add(box(0.08, 0.062, 0.07, yel, 0.02, 0.059, 0.079));
      up.add(box(0.065, 0.036, 0.07, yel, 0.0925, 0.046, 0.079), box(0.06, 0.002, 0.064, dk, 0.0925, 0.065, 0.079));
      const rail = mat(0x1d1e21, { roughness: 0.5 });
      [[0.105, 0.064], [0.03, 0.09], [-0.06, 0.102], [-0.16, 0.092]].forEach(([x, y]) => up.add(cyl(0.0016, 0.0016, 0.142 - y, rail, 6).translateX(x).translateY((0.142 + y) / 2).translateZ(0.108)));
      up.add(box(0.265, 0.003, 0.003, rail, -0.0275, 0.142, 0.108), box(0.265, 0.003, 0.003, rail, -0.0275, 0.122, 0.108));
      // Kabine links vorn (Kabinendach ~3,0 m über Grund), Rahmen dunkel, Front geneigt
      const cab = new THREE.Group(); cab.position.set(0, 0.028, -0.08);
      const cabDk = mat(0x1e1f22, { roughness: 0.55 });
      cab.add(box(0.14, 0.022, 0.072, cabDk, 0.052, 0.011, 0));
      cab.add(profile([[-0.016, 0.022], [0.12, 0.022], [0.112, 0.138], [0.1, 0.147], [-0.016, 0.147]], 0.066, glass));
      [-0.034, 0.034].forEach((z) => {
        cab.add(box(0.006, 0.128, 0.006, cabDk, -0.016, 0.086, z));
        const fp = linkBox(0.006, 0.006, cabDk); fp.position.z = z; setLink(fp, 0.12, 0.022, 0.111, 0.142); cab.add(fp);
        cab.add(box(0.136, 0.006, 0.006, cabDk, 0.052, 0.025, z));
      });
      cab.add(box(0.005, 0.124, 0.006, cabDk, 0.04, 0.084, -0.034)); // Türholm
      cab.add(profile([[-0.02, 0.145], [0.102, 0.145], [0.117, 0.141], [0.118, 0.15], [0.104, 0.158], [-0.02, 0.158]], 0.074, cabDk)); // Dach
      cab.add(box(0.016, 0.034, 0.044, cabDk, 0.0, 0.05, 0), box(0.012, 0.04, 0.044, cabDk, -0.008, 0.076, 0)); // Sitz
      [-0.022, 0.022].forEach((z) => cab.add(box(0.03, 0.022, 0.01, cabDk, 0.015, 0.044, z))); // Konsolen
      cab.add(box(0.003, 0.004, 0.02, steel, 0.005, 0.07, -0.0375)); // Türgriff
      cab.add(cyl(0.0012, 0.0012, 0.05, cabDk, 5).translateX(-0.0).translateY(0.13).translateZ(-0.045)); // Spiegelhalter
      cab.add(box(0.004, 0.016, 0.01, cabDk, 0.0, 0.155, -0.048), box(0.004, 0.016, 0.01, cabDk, 0.124, 0.08, -0.04));
      const bea = cyl(0.005, 0.006, 0.01, mat(0xff9a1f, { emissive: 0x7a3a00 }), 10); bea.position.set(-0.008, 0.163, 0.022); cab.add(bea);
      up.add(cab);
      // Hydraulik: Pumpe und Ventilblock mittig hinter dem Auslegerfuß
      const hyd = new THREE.Group();
      const pump = zcyl(0.011, 0.03, steel, -0.004, 0.044, 0.026, 14); pump.rotation.set(0, 0, Math.PI / 2); hyd.add(pump);
      hyd.add(box(0.032, 0.026, 0.036, mat(0xb8bcc2, { metalness: 0.6, roughness: 0.3 }), 0.0, 0.041, -0.014));
      [-0.026, -0.018, -0.01, -0.002].forEach((z, i) => { const p = cyl(0.003, 0.003, 0.01, mat(i % 2 ? 0x2a6bd1 : 0xd23b2a)); p.position.set(0.0, 0.058, z); hyd.add(p); });
      up.add(hyd); this.register('exc', 'exc.hyd', hyd);
      // Elektronik auf der Motorhaube
      const jet = new THREE.Group(); jet.position.set(-0.1, 0.092, -0.065);
      jet.add(box(0.06, 0.016, 0.05, mat(0x1d1f22), 0, 0.008, 0)); for (let i = 0; i < 6; i++) jet.add(box(0.045, 0.01, 0.003, mat(0x9aa0a6, { metalness: 0.7 }), 0, 0.021, -0.019 + i * 0.0076)); jet.add(box(0.062, 0.003, 0.052, mat(0x76b900), 0, 0.001, 0));
      up.add(jet); this.register('exc', 'exc.jetson', jet);
      const mcu = box(0.035, 0.007, 0.028, mat(0x1f5fbf), -0.04, 0.0955, -0.07); up.add(mcu); this.register('exc', 'exc.mcu', mcu);
      up.add(box(0.034, 0.02, 0.03, mat(0x2f6fdb), -0.165, 0.112, 0.03));
      const wifi = new THREE.Group(); wifi.add(cyl(0.0025, 0.0025, 0.08, dk).translateY(0.04)); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), dk); ball.position.y = 0.08; wifi.add(ball); wifi.position.set(-0.19, 0.092, -0.07); up.add(wifi); this.register('exc', 'exc.wifi', wifi);
      if (stage >= 3) {
        const lid = new THREE.Group(); lid.position.set(0.025, 0.2, -0.08); lid.add(cyl(0.02, 0.02, 0.026, mat(0x222428))); lid.add(cyl(0.021, 0.021, 0.006, mat(0x3fa7d6, { emissive: 0x0b3346 })).translateY(0.004)); up.add(lid); this.register('exc', 'exc.lidar', lid);
        const cam = new THREE.Group(); cam.position.set(0.11, 0.195, -0.08); cam.add(box(0.02, 0.018, 0.064, mat(0x2b2b2b))); [-0.022, 0.022].forEach((z) => { const l = cyl(0.006, 0.006, 0.006, mat(0x0d3b66, { metalness: 0.6 })); l.rotation.z = Math.PI / 2; l.position.set(0.011, 0, z); cam.add(l); }); up.add(cam); this.register('exc', 'exc.cam', cam);
        this.excCamMount = cam;
      } else this.excCamMount = cab;
      const imu = (parent, x, y, z) => { const b = box(0.022, 0.01, 0.018, orange, x, y, z); parent.add(b); this.register('exc', 'exc.imu', b); return b; };
      // Auslegerfuß (Lagerbock zwischen Kabine und Tank)
      [-0.0255, 0.0255].forEach((z) => { const pl = profile([[0.012, 0.028], [0.105, 0.028], [G.OFF + 0.02, G.H0 - 0.095 + 0.004], [G.OFF - 0.004, G.H0 - 0.095 + 0.018], [G.OFF - 0.028, G.H0 - 0.095 + 0.004]], 0.006, dk); pl.position.z = z; up.add(pl); });
      [-0.031, 0.031].forEach((z) => up.add(box(0.02, 0.014, 0.018, dk, 0.122, 0.035, z))); // Lagerböcke Auslegerzylinder
      // Ausleger (Monoblock, gekröpft; Länge 5,70 m)
      const boom = new THREE.Group(); boom.position.set(G.OFF, G.H0 - 0.095, 0); up.add(boom);
      const L1 = G.L1;
      boom.add(profile([[-0.022, 0.0], [-0.012, 0.022], [0.12, 0.052], [0.245, 0.078], [0.32, 0.064], [L1 + 0.012, 0.02], [L1 + 0.016, -0.006], [L1 - 0.01, -0.02], [0.33, 0.016], [0.25, 0.024], [0.12, -0.01], [0.0, -0.025]], 0.042, yel));
      boom.add(zcyl(0.012, 0.06, steel, 0, 0, 0, 14), zcyl(0.011, 0.05, steel, L1, 0, 0, 14));
      const hose = (pts, parent, z) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => V3(x, y, z))); const m = new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.0028, 6), dk); parent.add(m); };
      hose([[0.02, 0.03], [0.13, 0.064], [0.245, 0.09], [0.3, 0.085]], boom, 0.013); hose([[0.02, 0.03], [0.13, 0.064], [0.245, 0.09], [0.3, 0.085]], boom, -0.013);
      // Stiel (2,90 m) mit Hebel für den Stielzylinder
      const L2 = G.L2;
      const stick = new THREE.Group(); stick.position.set(L1, 0, 0); boom.add(stick);
      stick.add(profile([[-0.072, 0.058], [-0.05, 0.068], [-0.02, 0.036], [0.1, 0.024], [L2 + 0.008, 0.013], [L2 + 0.012, -0.004], [L2 - 0.004, -0.013], [0.1, -0.02], [-0.02, -0.022], [-0.05, -0.006]], 0.034, yel));
      stick.add(zcyl(0.009, 0.05, steel, L2, 0, 0, 12), zcyl(0.008, 0.044, steel, -0.066, 0.06, 0, 12));
      hose([[0.0, 0.032], [0.12, 0.026], [0.2, 0.02]], stick, 0.012); hose([[0.0, 0.032], [0.12, 0.026], [0.2, 0.02]], stick, -0.012);
      // Löffel (Radius 1,50 m), Ohren, Zähne
      const L3 = G.L3, bucket = new THREE.Group(); bucket.position.set(L2, 0, 0); stick.add(bucket);
      const bk = mat(0x2d2f33, { roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide });
      const outer = [], inner = [];
      for (let k = 0; k <= 20; k++) { const t = k / 20; const x = L3 * t, y = Math.sin(Math.PI * Math.pow(t, 0.8)) * 0.074 + (1 - t) * 0.012; outer.push([x, y]); inner.push([x * 0.96 + 0.006, Math.max(0.0, y - 0.006)]); }
      const shell = profile([...outer, ...inner.reverse()], 0.084, bk); bucket.add(shell);
      [-0.0425, 0.0425].forEach((z) => { const sp = profile([[0, 0], ...outer.slice(1), [L3 * 0.8, 0.0]], 0.003, bk); sp.position.z = z; bucket.add(sp); });
      [-0.03, -0.01, 0.01, 0.03].forEach((z) => { const t = box(0.016, 0.007, 0.009, steel, L3 + 0.006, 0.002, z); bucket.add(t); });
      [-0.016, 0.016].forEach((z) => bucket.add(box(0.03, 0.045, 0.006, bk, 0.012, 0.03, z))); // Ohren
      const fill = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), mat(0x8d8a84, { map: TEX.gravel, roughness: 1 })); fill.scale.set(1, 0.55, 0.85); fill.position.set(0.062, 0.03, 0); bucket.add(fill);
      // Löffelumlenkung: Schwinge (an Stiel) und Lasche (zum Löffel)
      // Schwinge 0,72 m, Lasche 0,81 m, Laschenbolzen 0,42 m unter 80° am Löffel: Umlenkung bleibt über den ganzen Löffelwinkel außen am Stiel
      const linkS = { x: 0.167, y: 0.014 }, linkC = { x: 0.035 * Math.cos(1.396), y: 0.035 * Math.sin(1.396) }, linkR = [0.06, 0.0675];
      const rockers = [-0.022, 0.022].map((z) => { const m = linkBox(0.008, 0.005, dk); m.position.z = z; stick.add(m); return m; });
      const hlink = [-0.026, 0.026].map((z) => { const m = linkBox(0.009, 0.005, dk); m.position.z = z; stick.add(m); return m; });
      [-0.0185, 0.0185].forEach((z) => bucket.add(box(0.016, 0.016, 0.005, bk, linkC.x, linkC.y, z), zcyl(0.0055, 0.06, steel, linkC.x, linkC.y, 0, 10)));
      const jPin = zcyl(0.006, 0.05, steel, 0, 0, 0, 10); stick.add(jPin);
      stick.add(zcyl(0.006, 0.05, steel, linkS.x, linkS.y, 0, 10));
      const jAnchor = new THREE.Object3D(); stick.add(jAnchor);
      if (stage >= 2) { imu(up, -0.03, 0.097, -0.005); imu(boom, 0.13, 0.05, 0.024); imu(stick, 0.06, 0.005, 0.02); }
      if (stage >= 2) { const bi = box(0.018, 0.008, 0.012, orange, 0, 0, 0); stick.add(bi); this.register('exc', 'exc.imu', bi); this.excImuLink = bi; }
      // Zylinder (Rohr fester Länge + Kolbenstange)
      const anc = (parent, x, y, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
      const cyls = new THREE.Group();
      const mk = (A, B, r, barrelLen) => { const barrel = cyl(r, r, 1, yel, 14), rod = cyl(r * 0.55, r * 0.55, 1, chrome, 10); cyls.add(barrel, rod); return { A, B, barrel, rod, barrelLen }; };
      this.excCyl = [
        mk(anc(up, 0.128, 0.034, 0.031), anc(boom, 0.17, 0.002, 0.031), 0.0095, 0.085),
        mk(anc(up, 0.128, 0.034, -0.031), anc(boom, 0.17, 0.002, -0.031), 0.0095, 0.085),
        mk(anc(boom, 0.24, 0.085), anc(stick, -0.066, 0.06), 0.01, 0.17),
        mk(anc(stick, 0.03, 0.032), jAnchor, 0.0085, 0.12),
      ];
      this.dyn.add(cyls); this.register('exc', 'exc.cyl', cyls);
      this.dyn.add(root);
      this.exc3 = { root, up, boom, stick, bucket, fill, rockers, hlink, jPin, jAnchor, linkS, linkC, linkR };
    }
    // Kettenglieder entlang der Kontur verteilen (Versatz = Kettenweg)
    layTrack(tr) {
      const { shoes, n, xs, TR, TH } = tr, straight = 2 * xs, half = Math.PI * TR, P = 2 * straight + 2 * half;
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), ax = V3(0, 0, 1);
      for (let i = 0; i < n; i++) {
        let s = ((((i / n) * P + tr.off) % P) + P) % P, x, y, a;
        if (s < straight) { x = xs - s; y = TH; a = 0; }
        else if ((s -= straight) < half) { const t = s / TR; x = -xs - TR * Math.sin(t); y = TR + TR * Math.cos(t); a = t; }
        else if ((s -= half) < straight) { x = -xs + s; y = 0; a = Math.PI; }
        else { s -= straight; const t = s / TR; x = xs + TR * Math.sin(t); y = TR - TR * Math.cos(t); a = Math.PI + t; }
        q.setFromAxisAngle(ax, a); m.compose(V3(x, y + (a === 0 ? 0.002 : a === Math.PI ? -0.002 : 0), 0), q, V3(1, 1, 1)); shoes.setMatrixAt(i, m);
      }
      shoes.instanceMatrix.needsUpdate = true;
    }

    // ---- Dumper (Knicklenker angelehnt an einen 9-t-Serien-Dumper, 1:12) ---------------
    buildDumper(id, color, stage) {
      // Proportionen nach Seitenansicht des Vorbilds: Radstand 2,9 m, Räder Ø 1,3 m, Höhe 3,0 m, Breite 2,3 m (alle 1:12).
      // Knickgelenk bei x = 0. Kabine endet bei x = +0,07, Mulde beginnt bei x = -0,03 → bei vollem Knickwinkel bleibt Abstand.
      const body = mat(color, { roughness: 0.45, metalness: 0.12 }), dk = mat(0x2a2c30, { roughness: 0.7 }), steel = mat(0x8b9097, { metalness: 0.6, roughness: 0.35 });
      const gray = mat(0x55595f, { roughness: 0.6, metalness: 0.2 }), frameG = mat(0xa3a8ae, { roughness: 0.45, metalness: 0.3 });
      const chrome = mat(0xdfe3e8, { metalness: 0.9, roughness: 0.15 }), orange = mat(0xff6a13, { emissive: 0x401000 }), glass = mat(0x8fbad8, { transparent: true, opacity: 0.38, metalness: 0.4, roughness: 0.05, side: THREE.DoubleSide });
      const tyre = mat(0x1b1c1e, { roughness: 0.95 }), red = mat(0xc62828, { roughness: 0.5 });
      const WR = 0.053, WZ = 0.075;
      const root = new THREE.Group();
      const front = new THREE.Group(), rear = new THREE.Group(); root.add(front, rear);
      // Knickgelenk
      root.add(zcyl(0.012, 0.03, steel, 0, 0.075, 0, 12)); const kj = cyl(0.009, 0.009, 0.06, steel, 12); kj.position.set(0, 0.075, 0); root.add(kj);
      // Räder (Ø 1,3 m) mit Stollen
      const wheels = [], drive = new THREE.Group();
      const wheel = (parent, x, sd) => {
        const g = new THREE.Group(); g.position.set(x, WR, sd * WZ);
        const w = zcyl(WR - 0.004, 0.042, tyre, 0, 0, 0, 24); g.add(w);
        for (let k = 0; k < 16; k++) { const lug = box(0.006, 0.019, 0.011, tyre, 0, 0, 0); const a = (k / 16) * Math.PI * 2; [-1, 1].forEach((h) => { const l = lug.clone(); l.position.set((WR - 0.002) * Math.cos(a + h * 0.1), h * 0.011, (WR - 0.002) * Math.sin(a + h * 0.1)); l.rotation.y = -(a + h * 0.1); w.add(l); }); }
        g.add(zcyl(0.03, 0.044, mat(0xc9ccd0, { metalness: 0.5 }), 0, 0, sd * 0.001, 18), zcyl(0.012, 0.046, steel, 0, 0, sd * 0.001, 10));
        parent.add(g); wheels.push(w); return g;
      };
      // Vorderwagen: Rahmen, Motor-/Kabinensockel (gelb), Kühlergrill vorn, Dual-View-Kabine, Turm hinter der Kabine
      front.add(box(0.19, 0.03, 0.1, gray, 0.12, 0.07, 0));
      front.add(box(0.045, 0.13, 0.08, gray, 0.048, 0.125, 0)); // Turm (Hydrauliktank, Knickgelenk-Aufnahme)
      front.add(profile([[0.07, 0.085], [0.205, 0.085], [0.214, 0.1], [0.214, 0.148], [0.205, 0.154], [0.07, 0.154]], 0.172, body));
      front.add(box(0.003, 0.046, 0.104, gray, 0.2165, 0.122, 0)); // Grillfeld
      for (let k = 0; k < 7; k++) front.add(box(0.002, 0.04, 0.004, dk, 0.2185, 0.122, -0.042 + k * 0.014));
      [-1, 1].forEach((sd) => front.add(box(0.008, 0.014, 0.018, mat(0xfff3c4, { emissive: 0x665c33 }), 0.214, 0.104, sd * 0.07))); // Scheinwerfer
      front.add(box(0.008, 0.016, 0.16, gray, 0.215, 0.077, 0)); // Stoßfänger
      for (let k = 0; k < 6; k++) front.add(box(0.002, 0.012, 0.012, k % 2 ? red : mat(0xf2f2f2), 0.2195, 0.077, -0.06 + k * 0.024)); // Warnmarkierung
      front.add(box(0.03, 0.004, 0.03, red, 0.2, 0.045, -0.088), box(0.03, 0.004, 0.03, red, 0.2, 0.07, -0.088)); // Aufstieg
      [-1, 1].forEach((sd) => { // Kotflügel vorn
        const fd = profile([[0.06, 0.098], [0.08, 0.114], [0.16, 0.114], [0.18, 0.098], [0.175, 0.095], [0.158, 0.108], [0.082, 0.108], [0.065, 0.095]], 0.046, gray); fd.position.z = sd * WZ; front.add(fd);
      });
      const cab = new THREE.Group(); cab.position.set(0.137, 0.154, 0);
      cab.add(box(0.13, 0.088, 0.164, glass, 0, 0.045, 0));
      [[-0.063, -0.08], [0.063, -0.08], [-0.063, 0.08], [0.063, 0.08], [0.0, -0.08], [0.0, 0.08]].forEach(([x, z]) => cab.add(box(0.006, 0.094, 0.006, frameG, x, 0.045, z)));
      [-0.08, 0.08].forEach((z) => cab.add(box(0.132, 0.005, 0.006, frameG, 0, 0.002, z)));
      [-0.063, 0.063].forEach((x) => cab.add(box(0.006, 0.005, 0.166, frameG, x, 0.002, 0)));
      cab.add(box(0.142, 0.008, 0.174, frameG, 0, 0.093, 0), box(0.12, 0.004, 0.15, mat(0xc4c8cc), 0, 0.099, 0)); // Dach
      cab.add(box(0.026, 0.03, 0.04, dk, -0.01, 0.015, 0), box(0.008, 0.032, 0.04, dk, -0.024, 0.045, 0)); // Drehsitz
      const sw = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0018, 6, 16), dk); sw.position.set(0.035, 0.035, 0); sw.rotation.y = Math.PI / 2; sw.rotation.x = 0.5; cab.add(sw);
      [-1, 1].forEach((sd) => { // Spiegel an Auslegern
        const arm = box(0.004, 0.004, 0.035, dk, 0.062, 0.085, sd * 0.1); cab.add(arm);
        cab.add(box(0.004, 0.026, 0.016, dk, 0.064, 0.066, sd * 0.118));
      });
      cab.add(cyl(0.002, 0.002, 0.06, red, 6).translateX(0.066).translateY(0.03).translateZ(0.083)); // Haltegriff
      const bea = cyl(0.006, 0.007, 0.012, mat(0xff9a1f, { emissive: 0x7a3a00 }), 10); bea.position.set(-0.04, 0.105, -0.05); cab.add(bea);
      front.add(cab);
      wheel(front, 0.12, -1); wheel(front, 0.12, 1);
      // Hinterwagen: Rahmen, Kipplager, Mulde (wannenförmig, Seiten ausgestellt), Kabinenschutzgitter
      rear.add(box(0.195, 0.032, 0.1, gray, -0.122, 0.072, 0));
      rear.add(box(0.012, 0.022, 0.15, gray, -0.218, 0.07, 0)); // Heckträger
      [-1, 1].forEach((sd) => rear.add(box(0.006, 0.01, 0.014, red, -0.2245, 0.074, sd * 0.06)));
      [-0.04, 0.04].forEach((z) => rear.add(box(0.03, 0.02, 0.012, gray, -0.165, 0.093, z))); // Kipplager
      wheel(rear, -0.12, -1); wheel(rear, -0.12, 1);
      const PV = { x: -0.165, y: 0.102 };
      const skip = new THREE.Group(); skip.position.set(PV.x, PV.y, 0); rear.add(skip);
      const sk = mat(color, { roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide });
      // Querschnitte von der Kabinenseite (Front) bis zur Auskippkante: Oberkante (x, y, halbe Breite), Unterkante (x, y, halbe Breite)
      const secs = [
        [[-0.03, 0.198, 0.097], [-0.044, 0.104, 0.05]],
        [[-0.09, 0.19, 0.098], [-0.1, 0.103, 0.05]],
        [[-0.15, 0.181, 0.098], [-0.165, 0.103, 0.054]],
        [[-0.212, 0.172, 0.099], [-0.226, 0.134, 0.08]],
        [[-0.238, 0.175, 0.1], [-0.238, 0.163, 0.1]],
      ].map(([t, b]) => [[t[0] - PV.x, t[1] - PV.y, t[2]], [b[0] - PV.x, b[1] - PV.y, b[2]]]);
      const pos = [], idx = [];
      secs.forEach(([t, b]) => pos.push(t[0], t[1], -t[2], b[0], b[1], -b[2], b[0], b[1], b[2], t[0], t[1], t[2]));
      for (let i = 0; i < secs.length - 1; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, c = (i + 1) * 4 + j; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      idx.push(0, 1, 2, 0, 2, 3); // Stirnwand
      const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setIndex(idx); tg.computeVertexNormals();
      const tub = new THREE.Mesh(tg, sk); tub.castShadow = true; tub.receiveShadow = true; skip.add(tub);
      for (let i = 0; i < secs.length - 1; i++) [-1, 1].forEach((sd) => { // Randverstärkung oben
        const [p, q] = [secs[i][0], secs[i + 1][0]]; const m = linkBox(0.006, 0.006, sk); m.position.z = sd * (p[2] + q[2]) / 2; setLink(m, p[0], p[1], q[0], q[1]); skip.add(m);
      });
      skip.add(box(0.008, 0.008, 0.2, sk, secs[0][0][0], secs[0][0][1], 0)); // Oberkante Stirnwand
      [-0.025, -0.075].forEach((x) => skip.add(box(0.008, 0.012, 0.11, dk, x - PV.x + -0.07, -0.004, 0))); // Querträger
      [-0.035, 0.035].forEach((z) => skip.add(box(0.13, 0.01, 0.01, dk, 0.06, -0.004, z))); // Längsträger
      const guard = new THREE.Group(); guard.position.set(secs[0][0][0] - 0.004, secs[0][0][1], 0); // Kabinenschutzgitter
      [-0.045, 0.045].forEach((z) => guard.add(box(0.005, 0.05, 0.005, dk, 0, 0.025, z)));
      guard.add(box(0.005, 0.005, 0.095, dk, 0, 0.05, 0));
      for (let k = 0; k < 6; k++) guard.add(box(0.003, 0.046, 0.003, dk, 0, 0.025, -0.035 + k * 0.014));
      skip.add(guard);
      const load = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 12), mat(0x8d8a84, { map: TEX.gravel, roughness: 1 })); load.position.set(0.065, 0.03, 0); skip.add(load);
      // Kippzylinder, Lenkzylinder
      const cylG = new THREE.Group(); this.dyn.add(cylG);
      const mkc = (A, B, r, bl, m = body) => { const b = cyl(r, r, 1, m, 10), rd = cyl(r * 0.55, r * 0.55, 1, chrome, 8); cylG.add(b, rd); return { A, B, barrel: b, rod: rd, barrelLen: bl }; };
      const anc = (parent, x, y, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
      const tipCyl = [-0.028, 0.028].map((z) => mkc(anc(rear, -0.05, 0.08, z), anc(skip, 0.075, 0.0, z), 0.0075, 0.034, gray));
      const steerG = new THREE.Group(); this.dyn.add(steerG);
      const steerCyl = [-0.045, 0.045].map((z) => { const b = cyl(0.006, 0.006, 1, dk, 8), rd = cyl(0.0035, 0.0035, 1, chrome, 8); steerG.add(b, rd); return { A: anc(front, 0.045, 0.072, z), B: anc(rear, -0.05, 0.072, z), barrel: b, rod: rd, barrelLen: 0.05 }; });
      this.register(id, 'dmp.hyd', cylG);
      drive.add(steerG); this.dyn.add(drive);
      this.register(id, 'dmp.drive', drive);
      wheels.forEach((w) => this.register(id, 'dmp.drive', w));
      // Elektronik und Sensorik (Jetson auf dem Kabinendach, Lidar vorn auf dem Dach)
      const roofY = 0.154 + 0.101;
      const jet = new THREE.Group(); jet.position.set(0.1, roofY, 0.02);
      jet.add(box(0.055, 0.015, 0.045, mat(0x1d1f22), 0, 0.0075, 0)); for (let i = 0; i < 5; i++) jet.add(box(0.04, 0.009, 0.003, mat(0x9aa0a6, { metalness: 0.7 }), 0, 0.019, -0.016 + i * 0.008)); jet.add(box(0.057, 0.003, 0.047, mat(0x76b900), 0, 0.001, 0));
      front.add(jet); this.register(id, 'dmp.jetson', jet);
      front.add(box(0.03, 0.02, 0.04, mat(0x2f6fdb), 0.048, 0.2, 0));
      const wifi = new THREE.Group(); wifi.add(cyl(0.0025, 0.0025, 0.06, dk).translateY(0.03)); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), dk); ball.position.y = 0.06; wifi.add(ball); wifi.position.set(0.085, roofY, 0.065); front.add(wifi); this.register(id, 'dmp.wifi', wifi);
      const num = labelSprite(id === 'd1' ? '1' : '2', '#fff', 'rgba(20,20,20,0.88)', 0.05); num.position.set(0.12, roofY + 0.07, -0.03); front.add(num);
      let camMount = cab;
      if (stage >= 2 || id === 'd2') {
        const imuB = box(0.022, 0.01, 0.018, orange, 0.05, 0.095, -0.05); front.add(imuB); this.register(id, 'dmp.imu', imuB);
        // Ultraschallsensoren an Vorder- bzw. Hinterwagen
        const ussF = new THREE.Group(), ussR = new THREE.Group();
        ACS.USS_MOUNT.forEach((m) => { const u = zcyl(0.0085, 0.012, mat(0x9aa3ad, { metalness: 0.4 }), 0, 0, 0, 10); u.rotation.set(0, 0, Math.PI / 2); const g = new THREE.Group(); g.position.set(m.x, 0.06, m.z); g.rotation.y = -m.a; u.position.x = 0.005; g.add(u); (m.x > 0 ? ussF : ussR).add(g); });
        front.add(ussF); rear.add(ussR); this.register(id, 'dmp.uss', ussF); this.register(id, 'dmp.uss', ussR);
        rear.add(box(0.012, 0.018, 0.16, dk, -0.232, 0.06, 0));
        const enc = new THREE.Group(); [-1, 1].forEach((sd) => enc.add(zcyl(0.014, 0.008, mat(0x3a7bd5), -0.12, WR, sd * 0.1, 12))); rear.add(enc); this.register(id, 'dmp.enc', enc);
      }
      if (stage >= 3) {
        const lid = new THREE.Group(); lid.position.set(0.165, roofY + 0.012, 0); lid.add(cyl(0.019, 0.019, 0.024, mat(0x222428))); lid.add(cyl(0.02, 0.02, 0.006, mat(0x3fa7d6, { emissive: 0x0b3346 })).translateY(0.003)); front.add(lid); this.register(id, 'dmp.lidar', lid);
        const cam = new THREE.Group(); cam.position.set(0.2, roofY - 0.006, 0); cam.add(box(0.016, 0.016, 0.028, mat(0x2b2b2b))); const l = cyl(0.0055, 0.0055, 0.006, mat(0x0d3b66, { metalness: 0.6 })); l.rotation.z = Math.PI / 2; l.position.x = 0.009; cam.add(l); front.add(cam); this.register(id, 'dmp.cam', cam);
        camMount = cam;
      }
      this.dyn.add(root);
      return { root, front, rear, wheels, skip, load, cyls: [...tipCyl, ...steerCyl], camMount, WR };
    }

    // ---- Radlader (Fremdfahrzeug): Hubgerüst aus CAD-Daten (P-Kinematik), Fahrzeug knickgelenkt -----------
    // Alle Maße in mm (Original), Umrechnung 1:12. Gelenkpunkte aus den Bohrungen der STL-Teile:
    // Hubrahmen-Aufnahme: Hubarm (0,0), Hubzylinder (-42,-578), Kippzylinder (330,-130)
    // Hubarm: Lager (0,0), Hubzylinder (1525,-53), Kipphebel (1722,460), Schaufel (2655,0)
    // Kipphebel: Drehpunkt (0,0), Pendelstütze (633,0), Kippzylinder (-471,-266); Pendelstütze 774; Schaufel: Lager (0,0), Pendelstütze (0,375)
    buildForeign() {
      const S = 1 / 12000, mm = (v) => v * S;
      const grn = mat(0x4f9a3a, { roughness: 0.45, metalness: 0.15 }), dk = mat(0x2d2f33, { roughness: 0.7 }), gray = mat(0x55595f, { roughness: 0.6, metalness: 0.2 });
      const bk = mat(0x3a3c40, { roughness: 0.55, metalness: 0.35 }), chrome = mat(0xdfe3e8, { metalness: 0.9, roughness: 0.15 }), tyre = mat(0x1b1c1e, { roughness: 0.95 });
      const glass = mat(0x8fbad8, { transparent: true, opacity: 0.4, metalness: 0.4, roughness: 0.05, side: THREE.DoubleSide });
      const P = { jointY: 600, pivX: 250, pivY: 1528, axF: 1450, axR: -1400, wr: 650, wz: 925, shift: -935 };
      const cad = (name, m) => {
        const d = ACS.WL_CAD && ACS.WL_CAD[name]; if (!d) return new THREE.Group();
        const dec = (b, T) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer); };
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(dec(d.p, Int16Array), (v) => v * S), 3));
        g.setIndex(new THREE.BufferAttribute(dec(d.i, d.i32 ? Uint32Array : Uint16Array), 1));
        const gn = g.toNonIndexed(); gn.computeVertexNormals(); g.dispose();
        if (m.side !== THREE.DoubleSide) { m.side = THREE.DoubleSide; m.shadowSide = THREE.FrontSide; }
        const me = new THREE.Mesh(gn, m); me.castShadow = true; me.receiveShadow = true; return me;
      };
      const root = new THREE.Group(), body = new THREE.Group(); body.position.x = mm(P.shift); root.add(body);
      const front = new THREE.Group(), rear = new THREE.Group(); body.add(front, rear);
      const B = (parent, x0, x1, y0, y1, z0, z1, m) => { const b = box(mm(x1 - x0), mm(y1 - y0), mm(z1 - z0), m, mm((x0 + x1) / 2), mm((y0 + y1) / 2), mm((z0 + z1) / 2)); parent.add(b); return b; };
      // Knickgelenk
      B(body, -150, 150, 420, 780, -200, 200, dk);
      const wheels = [];
      const wheel = (parent, x, sd) => {
        const g = new THREE.Group(); g.position.set(mm(x), mm(P.wr), sd * mm(P.wz));
        const w = zcyl(mm(P.wr) - 0.003, mm(440), tyre, 0, 0, 0, 26); g.add(w);
        for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; [-1, 1].forEach((h) => { const l = box(0.005, mm(190), 0.009, tyre); l.position.set((mm(P.wr) - 0.002) * Math.cos(a + h * 0.09), h * mm(120), (mm(P.wr) - 0.002) * Math.sin(a + h * 0.09)); l.rotation.y = -(a + h * 0.09); w.add(l); }); }
        g.add(zcyl(mm(380), mm(450), mat(0xe2b400, { metalness: 0.3 }), 0, 0, sd * 0.0005, 18), zcyl(mm(140), mm(470), steel0, 0, 0, sd * 0.0005, 10));
        parent.add(g); wheels.push(w);
      };
      const steel0 = mat(0x8b9097, { metalness: 0.6, roughness: 0.35 });
      // Vorderwagen: Rahmen, Achse, Kotflügel, Hubrahmen-Aufnahme (CAD)
      B(front, 150, 1950, 420, 800, -560, 560, dk);
      B(front, 1250, 1650, 500, 760, -700, 700, gray); // Achsbrücke
      wheel(front, P.axF, -1); wheel(front, P.axF, 1);
      [-1, 1].forEach((sd) => { B(front, P.axF - 520, P.axF + 520, 1340, 1380, sd * 700, sd * 1160, dk); });
      [-1, 1].forEach((sd) => [-1, 1].forEach((fx) => { const l = box(mm(60), mm(120), mm(150), mat(0xfff3c4, { emissive: 0x665c33 }), mm(P.axF + fx * 0 + 300), mm(1420), sd * mm(800)); if (fx > 0) front.add(l); }));
      const tower = new THREE.Group(); tower.position.set(mm(P.pivX), mm(P.pivY), 0); front.add(tower);
      tower.add(cad('chassis_kinematik_ar250', grn));
      // Hubarm mit Kipphebel, Pendelstütze und Schaufel (CAD)
      const arm = new THREE.Group(); tower.add(arm); arm.add(cad('ausleger', grn));
      const crank = new THREE.Group(); crank.position.set(mm(1722), mm(460), 0); arm.add(crank); crank.add(cad('kipp_link', grn));
      const link = new THREE.Group(); arm.add(link); link.add(cad('pendelstuetze', bk));
      const bucket = new THREE.Group(); bucket.position.set(mm(2655), 0, 0); arm.add(bucket); bucket.add(cad('schaufelaufnahme', bk));
      // Hinterwagen: Rahmen, Achse, Kabine, Motorhaube, Gegengewicht
      B(rear, -2150, -150, 420, 900, -600, 600, dk);
      B(rear, -1600, -1200, 500, 760, -700, 700, gray);
      wheel(rear, P.axR, -1); wheel(rear, P.axR, 1);
      [-1, 1].forEach((sd) => { B(rear, P.axR - 520, P.axR + 450, 1340, 1380, sd * 700, sd * 1160, grn); B(rear, P.axR + 450, P.axR + 520, 900, 1360, sd * 700, sd * 1160, grn); });
      const hood = profile([[-2250, 900], [-1250, 900], [-1250, 1820], [-1400, 1900], [-2150, 1880], [-2250, 1780]].map(([x, y]) => [mm(x), mm(y)]), mm(1120), grn); rear.add(hood);
      B(rear, -2300, -2150, 450, 1350, -720, 720, gray); // Gegengewicht
      for (let k = 0; k < 6; k++) B(rear, -2262, -2252, 1300 + k * 80, 1340 + k * 80, -400, 400, dk); // Kühlergrill
      [-1, 1].forEach((sd) => B(rear, -2310, -2290, 1150, 1250, sd * 520, sd * 650, mat(0xd23b2a, { emissive: 0x400000 })));
      B(rear, -2100, -1900, 1880, 1900, -500, 500, dk);
      rear.add(cyl(mm(55), mm(65), mm(450), dk).translateX(mm(-1700)).translateY(mm(2100)).translateZ(mm(380))); // Auspuff
      const cab = new THREE.Group(); rear.add(cab);
      B(cab, -1300, -250, 900, 1250, -620, 620, dk);
      cab.add(profile([[-1300, 1250], [-250, 1250], [-200, 2650], [-1250, 2650]].map(([x, y]) => [mm(x), mm(y)]), mm(1180), glass));
      [-1, 1].forEach((sd) => {
        [[-1300, 1250, -1250, 2650], [-250, 1250, -200, 2650], [-780, 1250, -760, 2650]].forEach(([ax, ay, bx, by]) => { const p = linkBox(mm(60), mm(60), dk); p.position.z = sd * mm(600); setLink(p, mm(ax), mm(ay), mm(bx), mm(by)); cab.add(p); });
      });
      B(cab, -1350, -150, 2650, 2760, -680, 680, dk);
      B(cab, -1000, -700, 1250, 1650, -250, 250, dk); // Sitz
      const bea = cyl(mm(70), mm(80), mm(120), mat(0xffa500, { emissive: 0xff8800, emissiveIntensity: 0.6 }), 10); bea.position.set(mm(-1100), mm(2820), mm(-400)); cab.add(bea);
      [-1, 1].forEach((sd) => B(cab, -260, -230, 2200, 2500, sd * 760, sd * 830, dk)); // Spiegel
      // Hydraulikzylinder: zwei Hubzylinder, ein Kippzylinder
      const cylG = new THREE.Group(); this.dyn.add(cylG);
      const anc = (parent, x, y, z = 0) => { const o = new THREE.Object3D(); o.position.set(mm(x), mm(y), mm(z)); parent.add(o); return o; };
      const mkc = (A, Bp, r, bl) => { const b = cyl(mm(r), mm(r), 1, grn, 12), rd = cyl(mm(r * 0.55), mm(r * 0.55), 1, chrome, 10); cylG.add(b, rd); return { A, B: Bp, barrel: b, rod: rd, barrelLen: mm(bl) }; };
      const cyls = [
        ...[-430, 430].map((z) => mkc(anc(tower, -42, -578, z), anc(arm, 1525, -53, z), 85, 1000)),
        mkc(anc(tower, 330, -130), (this._wlD = anc(arm, 0, 0)), 95, 700),
      ];
      const beacon = bea;
      this.dyn.add(root); this.register('veh', 'veh.body', root);
      return { root, front, rear, wheels, beacon, arm, crank, link, bucket, cyls, D: this._wlD, wr: mm(P.wr), lastTh: null, gam: 0, lift: -0.39, tilt: 0.5 };
    }
    // P-Kinematik lösen: Hubwinkel alpha (Arm), Schaufelwinkel tilt (gegen Horizontale) → Kipphebel, Pendelstütze
    poseLoader(F, alpha, tilt) {
      const S = 1 / 12000, beta = tilt - alpha;
      F.arm.rotation.z = alpha; F.bucket.rotation.z = beta;
      const Bx = 2655 - 375 * Math.sin(beta), By = 375 * Math.cos(beta), Kx = 1722, Ky = 460, r1 = 633, r2 = 774;
      const dx = Bx - Kx, dy = By - Ky, d = Math.hypot(dx, dy), a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
      const mx = Kx + (a * dx) / d, my = Ky + (a * dy) / d, Ex = mx - (h * dy) / d, Ey = my + (h * dx) / d; // obere Lösung
      const phi = Math.atan2(Ey - Ky, Ex - Kx); F.crank.rotation.z = phi;
      F.link.position.set(Ex * S, Ey * S, 0); F.link.rotation.z = Math.atan2(By - Ey, Bx - Ex);
      const c = Math.cos(phi), s = Math.sin(phi); F.D.position.set((Kx + -471 * c + 266 * s) * S, (Ky + -471 * s - 266 * c) * S, 0);
    }

    buildDrone() {
      const dk = mat(0x2a2c30), root = new THREE.Group();
      const fc = new THREE.Group(); fc.add(box(0.08, 0.03, 0.08, dk)); fc.add(box(0.05, 0.012, 0.05, mat(0x76b900), 0, 0.021, 0)); root.add(fc); this.register('drone', 'drone.fc', fc);
      const rotors = [];
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => {
        const arm = box(0.12, 0.008, 0.012, dk, a * 0.04, 0, b * 0.04); arm.rotation.y = a * b > 0 ? -Math.PI / 4 : Math.PI / 4; root.add(arm);
        const m = cyl(0.01, 0.01, 0.02, dk); m.position.set(a * 0.08, 0.01, b * 0.08); root.add(m);
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.002, 24), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, transparent: true, opacity: 0.35 })); r.position.set(a * 0.08, 0.022, b * 0.08); root.add(r); rotors.push(r);
      });
      const cam = new THREE.Group(); cam.position.set(0.02, -0.03, 0); cam.add(box(0.025, 0.025, 0.025, mat(0x111111))); const l = cyl(0.008, 0.008, 0.006, mat(0x0d3b66, { metalness: 0.6 })); l.position.y = -0.014; cam.add(l); root.add(cam); this.register('drone', 'drone.cam', cam);
      [-0.035, 0.035].forEach((z) => root.add(box(0.1, 0.006, 0.006, dk, 0, -0.045, z)));
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0x22ff66 })); led.position.set(0.042, 0.005, 0); root.add(led);
      this.dyn.add(root);
      const foot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x5b9be8, transparent: true, opacity: 0.18, depthWrite: false })); foot.rotation.x = -Math.PI / 2; foot.position.y = 0.012; this.dyn.add(foot);
      return { root, rotors, cam, foot };
    }

    // Haufen: Kegel + Einzelsteine (Split)
    buildPile(n) {
      const g = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 48, 1, true), mat(0xffffff, { map: TEX.gravel.clone(), roughness: 1 }));
      cone.material.map.needsUpdate = true; cone.position.y = 0.5; cone.castShadow = true; cone.receiveShadow = true;
      const holder = new THREE.Group(); holder.add(cone); g.add(holder);
      const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.009, 0), mat(0x8f8b85, { roughness: 0.9, flatShading: true }), n);
      stones.castShadow = true; g.add(stones);
      const seeds = []; for (let i = 0; i < n; i++) seeds.push({ u: Math.sqrt(Math.random()), a: Math.random() * Math.PI * 2, s: 0.6 + Math.random() * 0.9, rot: [Math.random() * 3, Math.random() * 3, Math.random() * 3], c: 0.75 + Math.random() * 0.4 });
      const col = new THREE.Color(); seeds.forEach((s, i) => stones.setColorAt(i, col.setRGB(0.55 * s.c, 0.53 * s.c, 0.5 * s.c)));
      this.dyn.add(g);
      return { g, holder, stones, seeds, lastV: -1 };
    }
    updatePile(p3, pile) {
      if (Math.abs(p3.lastV - pile.V) < 0.02) return;
      p3.lastV = pile.V;
      const { r, h } = ACS.pileGeom(pile.V);
      p3.g.position.set(pile.x, 0, pile.z);
      p3.holder.scale.set(Math.max(1e-3, r), Math.max(1e-3, h), Math.max(1e-3, r)); p3.holder.visible = r > 0.01;
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      p3.seeds.forEach((s, i) => {
        const rr = s.u * r; e.set(...s.rot); q.setFromEuler(e);
        m.compose(V3(rr * Math.cos(s.a), Math.max(0.004, h * (1 - s.u)), rr * Math.sin(s.a)), q, V3(s.s, s.s * 0.8, s.s));
        p3.stones.setMatrixAt(i, m);
      });
      p3.stones.count = r > 0.02 ? p3.seeds.length : 0;
      p3.stones.instanceMatrix.needsUpdate = true;
    }

    buildObstacle(o) {
      const g = new THREE.Group(); g.position.set(o.x, 0, o.z); g.rotation.y = -(o.ang || 0);
      if (o.kind === 'pipes') {
        const pm = mat(0xb5541f); for (let i = 0; i < 5; i++) { const lay = i < 3 ? 0 : 1, k = i < 3 ? i : i - 3; const c = cyl(0.04, 0.04, o.w, pm, 16); c.rotation.z = Math.PI / 2; c.position.set(0, 0.04 + lay * 0.07, (k - (lay ? 0.5 : 1)) * 0.081); g.add(c); }
        g.add(box(0.04, 0.02, o.d, mat(0x7a5530), -o.w / 2 + 0.06, 0.01, 0), box(0.04, 0.02, o.d, mat(0x7a5530), o.w / 2 - 0.06, 0.01, 0));
      } else if (o.kind === 'container') {
        const cm = mat(0x2f6f9f); g.add(box(o.w, o.h, o.d, cm, 0, o.h / 2, 0));
        for (let i = -4; i <= 4; i++) g.add(box(0.012, o.h * 0.9, o.d + 0.006, mat(0x285f88), (i * o.w) / 10, o.h / 2, 0));
        g.add(box(0.1, 0.16, 0.004, mat(0xd9d4cc), 0.12, 0.09, o.d / 2 + 0.003));
      } else if (o.kind === 'cone') {
        const c = cyl(0.008, o.r * 0.8, o.h, mat(0xff5a1f), 16); c.position.y = o.h / 2; g.add(c);
        const st = cyl(0.02, 0.028, 0.02, mat(0xf2f2f2), 16); st.position.y = o.h * 0.55; g.add(st);
        g.add(box(o.r * 2, 0.008, o.r * 2, mat(0xff5a1f), 0, 0.004, 0));
      } else if (o.kind === 'pallet') {
        const wd = mat(0xc2955c); g.add(box(o.w, 0.018, o.d, wd, 0, 0.03, 0)); [-1, 0, 1].forEach((k) => g.add(box(o.w, 0.022, 0.03, wd, 0, 0.011, (k * o.d) / 2.6)));
        for (let i = 0; i < 9; i++) g.add(box(0.07, 0.05, 0.05, mat(0x9b9893), ((i % 3) - 1) * 0.085, 0.066, (Math.floor(i / 3) - 1) * 0.07));
      } else if (o.kind === 'box') {
        g.add(box(o.w, o.h, o.d, mat(0xb07a45, { map: TEX.wood }), 0, o.h / 2, 0));
      } else {
        const dm = mat(0x9c6b3c); [-1, 1].forEach((s) => { const d = cyl(o.r, o.r, 0.012, dm, 24); d.position.y = o.h / 2 + (s * o.h) / 2 - s * 0.006; g.add(d); });
        const core = cyl(o.r * 0.6, o.r * 0.6, o.h - 0.02, mat(0x1d4fa0), 20); core.position.y = o.h / 2; g.add(core);
      }
      g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 40), new THREE.MeshBasicMaterial({ color: 0xe5534b, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      const rr = o.type === 'circle' ? o.r + 0.04 : Math.hypot(o.w, o.d) / 2 + 0.03; ring.scale.set(rr, rr, rr); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.008; g.add(ring);
      this.dyn.add(g);
      return { g, ring };
    }

    // ---- Aufbau für eine Simulation -----------------------------------------------
    build(sim) {
      this.parts = this.parts.filter((p) => p.veh === 'lab');
      this.clearHighlight();
      this.scene.remove(this.dyn); this.dyn = new THREE.Group(); this.scene.add(this.dyn);
      this.markers.clear();
      const st = sim.stage;
      this.sim = sim;
      this.buildExcavator(st);
      this.d3 = {};
      sim.dumpers.forEach((d) => (this.d3[d.id] = this.buildDumper(d.id, d.id === 'd1' ? 0xe8772e : 0x3f86c9, st)));
      this.f3 = sim.foreign ? this.buildForeign() : null;
      this.dr3 = sim.drone ? this.buildDrone() : null;
      this.dronePad.visible = !!sim.drone;
      this.p3 = {}; for (const k of Object.keys(sim.piles)) this.p3[k] = this.buildPile(k === 'main' ? 420 : 160);
      this.register('lab', 'lab.pile', this.p3.main.g);
      this.o3 = new Map();
      this.syncObstacles();
      const L = sim.loadPose(), Q = sim.queuePose();
      this.markers.add(this.groundRect(L.x, L.z, 0.5, 0.24, L.th, 0xf2b705));
      if (sim.caps.fleet) this.markers.add(this.groundRect(Q.x, Q.z, 0.5, 0.24, Q.th, 0x9aa0a6, true));
      for (const [k, s] of Object.entries(ACS.SIMCONST.DUMPS)) {
        const on = k === sim.mission.dump;
        this.markers.add(this.groundRect(s.x - 0.42, s.z, 0.95, 0.6, 0, on ? 0x4cbb6c : 0x9aa0a6, !on));
        const lab = labelSprite(k, '#fff', on ? 'rgba(15,122,50,0.92)' : 'rgba(110,110,110,0.88)', 0.08); lab.position.set(s.x + 0.32, 0.12, s.z - 0.25); this.markers.add(lab);
      }
      const lt = labelSprite('Laden', '#111', 'rgba(242,183,5,0.95)', 0.06); lt.position.set(L.x + 0.2, 0.1, L.z); this.markers.add(lt);
      this.paths = {}; this.lidar = {}; this.uss = {};
      sim.dumpers.forEach((d) => {
        const col = d.id === 'd1' ? 0xe8772e : 0x3f86c9;
        const pl = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: col })); pl.frustumCulled = false; this.dyn.add(pl); this.paths[d.id] = { line: pl, ref: null };
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120 * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(120 * 3), 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.028, vertexColors: true })); pts.frustumCulled = false; this.dyn.add(pts); this.lidar[d.id] = pts;
        this.uss[d.id] = ACS.USS_MOUNT.map(() => { const c = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x4cbb6c, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })); c.geometry.translate(0, -0.5, 0); c.geometry.rotateZ(Math.PI / 2); this.dyn.add(c); return c; });
      });
      this.detPile = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x2a78d6 })); this.dyn.add(this.detPile);
      this.detDmp = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x1baf7a })); this.dyn.add(this.detDmp);
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * 3), 3));
      this.excPts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x3fa7d6, size: 0.02 })); this.excPts.frustumCulled = false; this.dyn.add(this.excPts);
      this.update(sim, 0, { sensors: true, paths: true });
      this.drawMonitors(sim);
    }
    syncObstacles() {
      const sim = this.sim, ids = new Set(sim.obstacles.map((o) => o.id));
      for (const [id, o3] of this.o3) if (!ids.has(id)) { this.dyn.remove(o3.g); this.o3.delete(id); }
      for (const o of sim.obstacles) if (!this.o3.has(o.id)) this.o3.set(o.id, this.buildObstacle(o));
    }

    // ---- Abgleich mit dem Simulationszustand ------------------------------------
    update(sim, dt, opt) {
      const e = sim.exc, X = this.exc3;
      X.root.position.set(e.x, 0, e.z); X.root.rotation.y = -e.th;
      X.up.rotation.y = -e.q[0]; X.boom.rotation.z = e.q[1]; X.stick.rotation.z = e.q[2]; X.bucket.rotation.z = e.q[3];
      X.fill.visible = e.bucket > 0.05; const f = Math.min(1, e.bucket / 1.2); X.fill.scale.set(0.5 + 0.55 * f, 0.25 + 0.4 * f, 0.85);
      // Löffelumlenkung: Gelenkpunkt J aus zwei Kreisen (Schwinge um S, Lasche um C)
      const a3 = e.q[3], c3 = Math.cos(a3), s3 = Math.sin(a3), S = X.linkS, L2 = G.L2;
      const C = { x: L2 + X.linkC.x * c3 - X.linkC.y * s3, y: X.linkC.x * s3 + X.linkC.y * c3 };
      const dx = C.x - S.x, dy = C.y - S.y, d = Math.hypot(dx, dy) || 1e-6, [r1, r2] = X.linkR, aa = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - aa * aa));
      const J = { x: S.x + (aa * dx) / d - (dy / d) * h, y: S.y + (aa * dy) / d + (dx / d) * h };
      X.rockers.forEach((m) => setLink(m, S.x, S.y, J.x, J.y)); X.hlink.forEach((m) => setLink(m, J.x, J.y, C.x, C.y));
      X.jPin.position.set(J.x, J.y, 0); X.jAnchor.position.set(J.x, J.y, 0);
      if (this.excImuLink) { this.excImuLink.position.set((S.x + J.x) / 2, (S.y + J.y) / 2 + 0.006, 0.027); this.excImuLink.rotation.z = Math.atan2(J.y - S.y, J.x - S.x); }
      // Ketten (nur bei Fahrt)
      if (e.trackV && dt) this.excTracks.forEach((tr, i) => { const v = e.manual ? e.trackV[i === 0 ? 0 : 1] || 0 : 0; if (v) { tr.off -= v * dt; this.layTrack(tr); } });
      X.root.updateMatrixWorld(true);
      this.excCyl.forEach((c) => this.placeCyl(c.A.getWorldPosition(V3()), c.B.getWorldPosition(V3()), c.barrel, c.rod, c.barrelLen));
      for (const dd of sim.dumpers) {
        const D = this.d3[dd.id];
        D.root.position.set(dd.x, 0, dd.z); D.root.rotation.y = -dd.th;
        const gam = ACS.artGamma(dd.steer); // Knickwinkel (wie in der Kinematik der Simulation)
        D.front.rotation.y = -gam / 2; D.rear.rotation.y = gam / 2;
        D.wheels.forEach((w) => (w.rotation.y -= (dd.v * dt) / D.WR));
        D.skip.rotation.z = dd.tip * 1.05;
        D.load.visible = dd.load > 0.05; const fl = Math.min(1, dd.load / DM.CAP); D.load.scale.set(0.55 + 0.45 * fl, 0.15 + 0.45 * fl, 0.6 + 0.45 * fl); D.load.position.y = 0.02 + 0.045 * fl;
        D.root.updateMatrixWorld(true);
        D.cyls.forEach((c) => this.placeCyl(c.A.getWorldPosition(V3()), c.B.getWorldPosition(V3()), c.barrel, c.rod, c.barrelLen));
      }
      if (this.f3) {
        const fv = sim.foreign, F = this.f3; F.root.position.set(fv.x, 0, fv.z); F.root.rotation.y = -fv.th;
        F.wheels.forEach((w) => (w.rotation.y -= (fv.v * dt) / F.wr));
        F.beacon.material.emissiveIntensity = 0.3 + 0.7 * (Math.sin(sim.t * 8) > 0 ? 1 : 0);
        // Knickwinkel aus dem Lenkzustand der Simulation (schlupffreie Knicklenker-Kinematik)
        F.gam = ACS.artGamma(fv.steer); F.front.rotation.y = -F.gam / 2; F.rear.rotation.y = F.gam / 2;
        // Hubgerüst: Fahrt = Transportstellung, Halt = Schaufel abgesenkt
        const moving = Math.abs(fv.v) > 0.01, k = Math.min(1, (dt || 0) * 0.8);
        F.lift += ((moving ? -0.39 : -0.53) - F.lift) * k; F.tilt += ((moving ? 0.5 : 0.02) - F.tilt) * k;
        this.poseLoader(F, F.lift, F.tilt);
        F.root.updateMatrixWorld(true);
        F.cyls.forEach((c) => this.placeCyl(c.A.getWorldPosition(V3()), c.B.getWorldPosition(V3()), c.barrel, c.rod, c.barrelLen));
      }
      if (this.dr3) {
        const dr = sim.drone, R = this.dr3; R.root.position.set(dr.x, dr.y, dr.z);
        const fwd = dr.vx * Math.cos(dr.yaw) + dr.vz * Math.sin(dr.yaw), side = -dr.vx * Math.sin(dr.yaw) + dr.vz * Math.cos(dr.yaw);
        R.root.rotation.set(0, 0, 0); R.root.rotateY(-dr.yaw); R.root.rotateZ(-fwd * 0.35); R.root.rotateX(side * 0.35);
        const spin = dr.state === 'pad' ? 0 : 1; R.rotors.forEach((r, i) => (r.rotation.y += spin * (dt || 0.016) * 60 * (i % 2 ? 1 : -1)));
        R.foot.visible = dr.y > 0.9; R.foot.position.set(dr.x, 0.012, dr.z); R.foot.scale.set(1.6 * (dr.y / 1.3), 1.2 * (dr.y / 1.3), 1);
      }
      for (const [k, p3] of Object.entries(this.p3)) this.updatePile(p3, sim.piles[k]);
      if (opt.obstaclesChanged) this.syncObstacles();
      for (const o of sim.obstacles) { const o3 = this.o3.get(o.id); if (o3) o3.ring.visible = sim.caps.lidar || sim.caps.drone ? o.known && !!o.user : false; }
      for (const dd of sim.dumpers) {
        const P = this.paths[dd.id];
        P.line.visible = !!(opt.paths && dd.path && !dd.manual);
        if (P.line.visible && P.ref !== dd.path) { P.ref = dd.path; P.line.geometry.dispose(); P.line.geometry = new THREE.BufferGeometry().setFromPoints(dd.path.map((p) => V3(p.x, 0.012, p.z))); }
      }
      for (const dd of sim.dumpers) {
        const pts = this.lidar[dd.id]; pts.visible = !!(opt.sensors && sim.caps.lidar && dd.lidar.length);
        if (pts.visible) {
          const pa = pts.geometry.attributes.position.array, ca = pts.geometry.attributes.color.array;
          dd.lidar.forEach((p, i) => { pa[i * 3] = p.x; pa[i * 3 + 1] = p.hit ? 0.08 : -10; pa[i * 3 + 2] = p.z; const c = p.unk ? [0.9, 0.2, 0.2] : [0.25, 0.75, 0.4]; ca[i * 3] = c[0]; ca[i * 3 + 1] = c[1]; ca[i * 3 + 2] = c[2]; });
          pts.geometry.attributes.position.needsUpdate = true; pts.geometry.attributes.color.needsUpdate = true;
        }
        const cs = Math.cos(dd.th), sn = Math.sin(dd.th);
        this.uss[dd.id].forEach((c, k) => {
          c.visible = !!(opt.sensors && sim.caps.uss);
          if (!c.visible) return;
          const m = ACS.USS_MOUNT[k], dist = dd.uss[k];
          c.position.set(dd.x + m.x * cs - m.z * sn, 0.06, dd.z + m.x * sn + m.z * cs);
          c.rotation.set(0, -(dd.th + m.a), 0);
          c.scale.set(dist, 1, 1);
          c.material.color.set(dist < 0.2 ? 0xe5534b : dist < 0.4 ? 0xf0b429 : 0x4cbb6c); c.material.opacity = dist < 0.59 ? 0.3 : 0.12;
        });
      }
      const det = sim.exc.det, showDet = !!(opt.sensors && sim.caps.perception && det);
      this.detPile.visible = this.excPts.visible = showDet && det.pile.r > 0.03;
      this.detDmp.visible = showDet && !!det.dumper;
      if (showDet) {
        const p = det.pile; this.detPile.position.set(p.x, p.h / 2 + 0.005, p.z); this.detPile.scale.set(p.r * 2 + 0.04, p.h + 0.02, p.r * 2 + 0.04);
        if (det.dumper) { this.detDmp.position.set(det.dumper.x, DM.SKIP_H - 0.05, det.dumper.z); this.detDmp.rotation.y = -det.dumper.th; this.detDmp.scale.set(0.23, 0.13, 0.21); }
        if ((this._ptsT = (this._ptsT || 0) - dt) <= 0) {
          this._ptsT = 0.25; const pa = this.excPts.geometry.attributes.position.array;
          for (let i = 0; i < 160; i++) { const u = Math.sqrt(Math.random()), a = Math.random() * 6.283; pa[i * 3] = p.x + u * p.r * Math.cos(a); pa[i * 3 + 1] = Math.max(0.004, p.h * (1 - u)) + 0.006; pa[i * 3 + 2] = p.z + u * p.r * Math.sin(a); }
          this.excPts.geometry.attributes.position.needsUpdate = true;
        }
      }
      if (this.hl.length) {
        this.hlT += opt.pulse || dt || 0.016;
        const k = 0.45 + 0.4 * Math.sin(this.hlT * 5);
        this.hl.forEach((hh) => { hh.mats.forEach((m) => (m.emissiveIntensity = k)); hh.helper.update(); });
      }
    }
    // Zylinder: Rohr fester Länge am Boden A, Kolbenstange zum Kopf B
    placeCyl(A, B, barrel, rod, barrelLen) {
      const dir = B.clone().sub(A), L = dir.length(); if (L < 1e-4) return;
      dir.normalize(); const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir);
      const lb = Math.min(L * 0.92, barrelLen), lr = Math.max(0.005, L - lb + 0.012);
      barrel.position.copy(A).addScaledVector(dir, lb / 2); barrel.quaternion.copy(q); barrel.scale.set(1, lb, 1);
      rod.position.copy(B).addScaledVector(dir, -lr / 2); rod.quaternion.copy(q); rod.scale.set(1, lr, 1);
    }

    // ---- Hervorhebung von Komponenten ---------------------------------------------
    findParts(comp, veh) { return this.parts.filter((p) => p.comp === comp && (!veh || p.veh === veh || p.veh === 'lab')); }
    highlight(comps, veh, color = 0xffb000) {
      this.clearHighlight();
      for (const c of comps) for (const p of this.findParts(c, veh)) this.addHighlight(p, color);
    }
    addHighlight(p, color = 0xffb000) {
      const mats = []; p.obj.traverse((m) => { if (m.isMesh && m.material && m.material.emissive) { m.userData.em = m.userData.em || { c: m.material.emissive.getHex(), i: m.material.emissiveIntensity }; m.material.emissive.set(color); mats.push(m.material); } });
      const helper = new THREE.BoxHelper(p.obj, color); helper.material.depthTest = false; helper.renderOrder = 10; this.scene.add(helper);
      this.hl.push({ p, mats, helper });
    }
    clearHighlight() {
      this.hl.forEach((h) => { h.p.obj.traverse((m) => { if (m.isMesh && m.userData.em) { m.material.emissive.setHex(m.userData.em.c); m.material.emissiveIntensity = m.userData.em.i; delete m.userData.em; } }); this.scene.remove(h.helper); h.helper.geometry.dispose(); });
      this.hl = [];
    }
    partCenter(comp, veh) {
      const ps = this.findParts(comp, veh); if (!ps.length) return null;
      const b = new THREE.Box3(); ps.forEach((p) => b.expandByObject(p.obj)); return b.getCenter(V3());
    }
    vehPos(id) {
      if (id === 'exc') return this.exc3.root.position.clone().setY(0.2);
      if (this.d3 && this.d3[id]) return this.d3[id].root.position.clone().setY(0.12);
      if (id === 'veh' && this.f3) return this.f3.root.position.clone().setY(0.12);
      if (id === 'drone' && this.dr3) return this.dr3.root.position.clone();
      if (id === 'cc') return this.ccObj.position.clone().setY(1.0);
      return V3(0, 0, 0);
    }
    pickGround(cx, cy) {
      const r = this.renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const p = new THREE.Vector3(); return this.raycaster.ray.intersectPlane(new THREE.Plane(V3(0, 1, 0), 0), p) ? p : null;
    }
    project(v) {
      const p = v.clone().project(this.camera), r = this.renderer.domElement;
      return { x: (p.x * 0.5 + 0.5) * r.clientWidth, y: (-p.y * 0.5 + 0.5) * r.clientHeight, behind: p.z > 1 };
    }

    // Kamerafenster: Bagger, Dumper 1/2, Drohne, Deckenkamera, Verfolger
    setInsetCam(kind) {
      const c = this.insetCam, sim = this.sim; if (!sim) return false;
      c.up.set(0, 1, 0);
      if (kind === 'exc') {
        const m = this.excCamMount; m.updateMatrixWorld(true); const p = m.getWorldPosition(V3());
        const e = sim.exc, a = e.th + e.q[0], lx = Math.sin(a), lz = -Math.cos(a);
        c.position.copy(p).add(V3(0.04 * lx, 0.08, 0.04 * lz)); c.lookAt(e.x + 0.62 * Math.cos(a) + 0.08 * lx, 0.0, e.z + 0.62 * Math.sin(a) + 0.08 * lz); c.fov = 74;
      } else if (kind === 'd1' || kind === 'd2') {
        const D = this.d3[kind], d = sim.dumpers.find((x) => x.id === kind); if (!D) return false;
        const p = D.camMount.getWorldPosition(V3()); c.position.copy(p).add(V3(0.03 * Math.cos(d.th), 0.03, 0.03 * Math.sin(d.th)));
        c.lookAt(p.x + 1.6 * Math.cos(d.th), 0.0, p.z + 1.6 * Math.sin(d.th)); c.fov = 75;
      } else if (kind === 'chase') {
        const d = sim.dumpers[0]; c.position.set(d.x - 0.75 * Math.cos(d.th), 0.42, d.z - 0.75 * Math.sin(d.th)); c.lookAt(d.x + 0.4 * Math.cos(d.th), 0.06, d.z + 0.4 * Math.sin(d.th)); c.fov = 60;
      } else if (kind === 'drone') {
        if (!this.dr3) return false; const dr = sim.drone; c.position.set(dr.x, dr.y - 0.05, dr.z); c.up.set(Math.cos(dr.yaw), 0, Math.sin(dr.yaw)); c.lookAt(dr.x, 0, dr.z); c.fov = 75;
      } else if (kind === 'ceil') {
        c.position.copy(this.ceilCams[1]); c.lookAt(-0.2, 0, 0.1); c.fov = 66;
      } else return false;
      c.updateProjectionMatrix(); return true;
    }
    // Hauptansicht und bis zu vier Kamerafenster nebeneinander (unten links).
    // opt.map: rechts daneben einen Platz für das Lagebild freihalten (Seitenverhältnis 6:4 + Rand);
    // er wird als Rechteck { kind: 'map' } zurückgegeben und von der Seite selbst gezeichnet.
    render(insets, opt = {}) {
      const r = this.renderer, el = r.domElement, w = el.clientWidth, h = el.clientHeight;
      r.setScissorTest(false); r.setViewport(0, 0, w, h); r.render(this.scene, this.camera);
      const list = (insets || []).filter((k) => (k !== 'drone' || this.dr3) && (k !== 'd2' || (this.d3 && this.d3.d2)));
      if (!list.length && !opt.map) return [];
      const MAP = 0.62 * 1.5, slots = list.length + (opt.map ? MAP : 0), gaps = list.length - 1 + (opt.map && list.length ? 1 : 0);
      const gap = 8, iw = Math.round(Math.min(330, (w - 24 - gaps * gap) / slots)), ih = Math.round(iw * 0.62);
      const hlv = this.hl.map((x) => x.helper.visible); this.hl.forEach((x) => (x.helper.visible = false));
      const rects = [];
      list.forEach((kind, i) => {
        if (!this.setInsetCam(kind)) return;
        const x = 12 + i * (iw + gap), y = 12;
        this.insetCam.aspect = iw / ih; this.insetCam.updateProjectionMatrix();
        r.setScissorTest(true); r.setScissor(x, y, iw, ih); r.setViewport(x, y, iw, ih); r.render(this.scene, this.insetCam);
        rects.push({ kind, x, y: h - y - ih, w: iw, h: ih });
      });
      r.setScissorTest(false);
      this.hl.forEach((x, i) => (x.helper.visible = hlv[i]));
      if (opt.map) { const x = 12 + list.length * (iw + gap); rects.push({ kind: 'map', x, y: h - 12 - ih, w: Math.round(ih * 1.5), h: ih }); }
      return rects;
    }
  }
  ACS.Scene3D = Scene3D;
})();
