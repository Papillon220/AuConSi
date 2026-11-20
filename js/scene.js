/* ==========================================================================
   AutoConSim – 3D-Szene (three.js r147): Labor, Sandkiste, Maschinen,
   Sensorvisualisierung, Hervorhebung von Komponenten, Kameras
   Bagger: Geometrie angelehnt an JCB JS220 (1:12), Löffelumlenkung als
   Koppelgetriebe (Schwinge + Lasche). Dumper: Knicklenker angelehnt an
   Wacker Neuson DV90 (1:12), Kabine vorn, Mulde hinten (Rückwärtskippen).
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

    // ---- Bagger (Geometrie angelehnt an JCB JS220, 1:12) -----------------------
    buildExcavator(stage) {
      const yel = mat(0xf5b400, { roughness: 0.45, metalness: 0.15 }), yel2 = mat(0xe0a200, { roughness: 0.5 });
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
      const up = new THREE.Group(); up.position.y = 0.095; root.add(up);
      up.add(box(0.25, 0.028, 0.224, dk, -0.005, 0.014, 0));
      const cw = new THREE.Shape(); const R = 0.236, a0 = (152 * Math.PI) / 180, a1 = (208 * Math.PI) / 180;
      cw.moveTo(-0.13, -0.112); for (let k = 0; k <= 16; k++) { const a = a1 - ((a1 - a0) * k) / 16; cw.lineTo(R * Math.cos(a), -R * Math.sin(a)); } cw.lineTo(-0.13, 0.112); cw.closePath();
      const cwg = new THREE.ExtrudeGeometry(cw, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }); cwg.rotateX(-Math.PI / 2);
      const cwm = new THREE.Mesh(cwg, yel); cwm.position.y = 0.028; cwm.castShadow = true; up.add(cwm);
      up.add(box(0.005, 0.02, 0.2, dk, -0.236, 0.05, 0)); // Heckleuchtenleiste
      // Motorhaube mit Lüftungsgittern
      up.add(box(0.11, 0.085, 0.222, yel, -0.075, 0.07, 0));
      for (let k = 0; k < 5; k++) up.add(box(0.07, 0.003, 0.012, dk, -0.075, 0.114, -0.08 + k * 0.012));
      up.add(cyl(0.006, 0.006, 0.05, dk).translateX(-0.06).translateY(0.135).translateZ(0.07)); // Auspuff
      // Tankblock rechts vorn, Werkzeugkasten
      up.add(box(0.13, 0.085, 0.074, yel, 0.055, 0.07, 0.074));
      up.add(box(0.05, 0.04, 0.074, yel2, 0.13, 0.048, 0.074));
      // Geländer rechts
      [0.0, 0.1].forEach((x) => up.add(cyl(0.002, 0.002, 0.035, dk).translateX(x).translateY(0.13).translateZ(0.108)));
      up.add(box(0.11, 0.003, 0.003, dk, 0.05, 0.147, 0.108));
      // Kabine links vorn (Kabinenhöhe ~3,0 m über Grund)
      const cab = new THREE.Group(); cab.position.set(0.058, 0.028, -0.076);
      cab.add(box(0.12, 0.006, 0.074, dk, 0, 0.004, 0));
      cab.add(box(0.114, 0.112, 0.068, glass, 0, 0.064, 0));
      [[-0.057, -0.034], [0.057, -0.034], [-0.057, 0.034], [0.057, 0.034]].forEach(([x, z]) => cab.add(box(0.007, 0.118, 0.007, dk, x, 0.064, z)));
      cab.add(box(0.12, 0.008, 0.074, dk, 0, 0.124, 0), box(0.11, 0.004, 0.064, yel, -0.003, 0.13, 0));
      cab.add(box(0.012, 0.03, 0.05, dk, -0.03, 0.03, 0)); // Fahrersitz
      cab.add(box(0.003, 0.004, 0.02, steel, 0.02, 0.06, -0.035)); // Türgriff
      up.add(cab);
      // Hydraulik: Pumpe, Ventilblock mit Schläuchen
      const hyd = new THREE.Group();
      const pump = zcyl(0.014, 0.04, steel, -0.01, 0.126, 0.06, 14); pump.rotation.set(0, 0, Math.PI / 2); hyd.add(pump);
      hyd.add(box(0.045, 0.02, 0.04, mat(0xb8bcc2, { metalness: 0.6, roughness: 0.3 }), 0.06, 0.124, 0.07));
      [0.045, 0.055, 0.065, 0.075].forEach((x, i) => { const p = cyl(0.0035, 0.0035, 0.01, mat(i % 2 ? 0x2a6bd1 : 0xd23b2a)); p.position.set(x, 0.138, 0.07); hyd.add(p); });
      up.add(hyd); this.register('exc', 'exc.hyd', hyd);
      // Elektronik auf der Motorhaube
      const jet = new THREE.Group(); jet.position.set(-0.07, 0.1135, -0.03);
      jet.add(box(0.06, 0.016, 0.05, mat(0x1d1f22), 0, 0.008, 0)); for (let i = 0; i < 6; i++) jet.add(box(0.045, 0.01, 0.003, mat(0x9aa0a6, { metalness: 0.7 }), 0, 0.021, -0.019 + i * 0.0076)); jet.add(box(0.062, 0.003, 0.052, mat(0x76b900), 0, 0.001, 0));
      up.add(jet); this.register('exc', 'exc.jetson', jet);
      const mcu = box(0.035, 0.007, 0.028, mat(0x1f5fbf), -0.12, 0.117, -0.06); up.add(mcu); this.register('exc', 'exc.mcu', mcu);
      up.add(box(0.04, 0.025, 0.035, mat(0x2f6fdb), -0.12, 0.126, 0.02));
      const wifi = new THREE.Group(); wifi.add(cyl(0.0025, 0.0025, 0.08, dk).translateY(0.04)); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), dk); ball.position.y = 0.08; wifi.add(ball); wifi.position.set(-0.2, 0.103, -0.07); up.add(wifi); this.register('exc', 'exc.wifi', wifi);
      if (stage >= 3) {
        const lid = new THREE.Group(); lid.position.set(0.04, 0.178, -0.076); lid.add(cyl(0.02, 0.02, 0.026, mat(0x222428))); lid.add(cyl(0.021, 0.021, 0.006, mat(0x3fa7d6, { emissive: 0x0b3346 })).translateY(0.004)); up.add(lid); this.register('exc', 'exc.lidar', lid);
        const cam = new THREE.Group(); cam.position.set(0.105, 0.17, -0.076); cam.add(box(0.02, 0.018, 0.064, mat(0x2b2b2b))); [-0.022, 0.022].forEach((z) => { const l = cyl(0.006, 0.006, 0.006, mat(0x0d3b66, { metalness: 0.6 })); l.rotation.z = Math.PI / 2; l.position.set(0.011, 0, z); cam.add(l); }); up.add(cam); this.register('exc', 'exc.cam', cam);
        this.excCamMount = cam;
      } else this.excCamMount = cab;
      const imu = (parent, x, y, z) => { const b = box(0.022, 0.01, 0.018, orange, x, y, z); parent.add(b); this.register('exc', 'exc.imu', b); return b; };
      // Auslegerfuß
      up.add(box(0.05, 0.05, 0.06, dk, G.OFF - 0.005, G.H0 - 0.095 - 0.02, 0));
      // Ausleger (Monoblock, gekröpft; Länge 5,70 m)
      const boom = new THREE.Group(); boom.position.set(G.OFF, G.H0 - 0.095, 0); up.add(boom);
      const L1 = G.L1;
      boom.add(profile([[-0.022, 0.0], [-0.012, 0.022], [0.12, 0.052], [0.245, 0.078], [0.32, 0.064], [L1 + 0.012, 0.02], [L1 + 0.016, -0.006], [L1 - 0.01, -0.02], [0.33, 0.022], [0.25, 0.034], [0.12, -0.004], [0.0, -0.025]], 0.042, yel));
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
      const linkS = { x: L2 - 0.04, y: 0.012 }, linkC = { x: 0.015, y: 0.05 }, linkR = 0.05;
      const rockers = [-0.022, 0.022].map((z) => { const m = linkBox(0.008, 0.005, dk); m.position.z = z; stick.add(m); return m; });
      const hlink = linkBox(0.01, 0.026, dk); stick.add(hlink);
      const jPin = zcyl(0.006, 0.05, steel, 0, 0, 0, 10); stick.add(jPin);
      stick.add(zcyl(0.006, 0.05, steel, linkS.x, linkS.y, 0, 10));
      const jAnchor = new THREE.Object3D(); stick.add(jAnchor);
      if (stage >= 2) { imu(up, 0.0, 0.03, -0.025); imu(boom, 0.13, 0.05, 0.024); imu(stick, 0.06, 0.005, 0.02); }
      if (stage >= 2) { const bi = box(0.018, 0.008, 0.012, orange, 0, 0, 0); stick.add(bi); this.register('exc', 'exc.imu', bi); this.excImuLink = bi; }
      // Zylinder (Rohr fester Länge + Kolbenstange)
      const anc = (parent, x, y, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
      const cyls = new THREE.Group();
      const mk = (A, B, r, barrelLen) => { const barrel = cyl(r, r, 1, yel, 14), rod = cyl(r * 0.55, r * 0.55, 1, chrome, 10); cyls.add(barrel, rod); return { A, B, barrel, rod, barrelLen }; };
      this.excCyl = [
        mk(anc(up, 0.125, 0.018, 0.031), anc(boom, 0.17, 0.002, 0.031), 0.0095, 0.085),
        mk(anc(up, 0.125, 0.018, -0.031), anc(boom, 0.17, 0.002, -0.031), 0.0095, 0.085),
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

    // ---- Dumper (Knicklenker angelehnt an Wacker Neuson DV90, 1:12) ---------------
    buildDumper(id, color, stage) {
      const body = mat(color, { roughness: 0.45, metalness: 0.12 }), dk = mat(0x2a2c30, { roughness: 0.7 }), steel = mat(0x8b9097, { metalness: 0.6, roughness: 0.35 });
      const chrome = mat(0xdfe3e8, { metalness: 0.9, roughness: 0.15 }), orange = mat(0xff6a13, { emissive: 0x401000 }), glass = mat(0x7fb1d6, { transparent: true, opacity: 0.45, metalness: 0.4, roughness: 0.05 });
      const tyre = mat(0x1b1c1e, { roughness: 0.95 });
      const root = new THREE.Group();
      const front = new THREE.Group(), rear = new THREE.Group(); root.add(front, rear);
      // Knickgelenk
      root.add(zcyl(0.012, 0.03, steel, 0, 0.075, 0, 12)); const kj = cyl(0.01, 0.01, 0.07, steel, 12); kj.position.set(0, 0.075, 0); root.add(kj);
      // Räder (Ø ~1,1 m)
      const wheels = [], drive = new THREE.Group();
      const wheel = (parent, x, sd) => {
        const g = new THREE.Group(); g.position.set(x, 0.048, sd * 0.077);
        const w = zcyl(0.048, 0.036, tyre, 0, 0, 0, 22); g.add(w);
        for (let k = 0; k < 14; k++) { const lug = box(0.006, 0.03, 0.01, tyre, 0, 0, 0); const a = (k / 14) * Math.PI * 2; lug.position.set(0.048 * Math.cos(a), 0, 0.048 * Math.sin(a)); lug.rotation.y = -a; w.add(lug); }
        g.add(zcyl(0.026, 0.038, mat(0xc9ccd0, { metalness: 0.5 }), 0, 0, sd * 0.001, 16));
        parent.add(g); wheels.push(w); return g;
      };
      // Vorderwagen: Fahrgestell, Motorhaube, Kabine (Dual-View-Kabine)
      front.add(box(0.2, 0.034, 0.12, dk, 0.11, 0.066, 0));
      front.add(profile([[0.07, 0.0], [0.07, 0.07], [0.2, 0.066], [0.232, 0.04], [0.232, 0.0]], 0.15, body).translateY(0.08));
      for (let k = 0; k < 4; k++) front.add(box(0.004, 0.005, 0.12, dk, 0.233, 0.09 + k * 0.01, 0)); // Kühlergrill
      front.add(box(0.012, 0.022, 0.18, dk, 0.236, 0.058, 0)); // Stoßfänger
      [-1, 1].forEach((sd) => { front.add(box(0.008, 0.012, 0.025, mat(0xfff3c4, { emissive: 0x665c33 }), 0.237, 0.118, sd * 0.05)); }); // Scheinwerfer
      const cab = new THREE.Group(); cab.position.set(0.035, 0.08, 0);
      cab.add(box(0.075, 0.006, 0.14, dk, 0, 0.003, 0), box(0.07, 0.15, 0.13, glass, 0, 0.081, 0));
      [[-0.035, -0.066], [0.035, -0.066], [-0.035, 0.066], [0.035, 0.066]].forEach(([x, z]) => cab.add(box(0.007, 0.158, 0.007, dk, x, 0.081, z)));
      cab.add(box(0.084, 0.01, 0.148, dk, 0, 0.162, 0), box(0.076, 0.004, 0.14, body, 0, 0.169, 0));
      cab.add(box(0.03, 0.03, 0.045, dk, -0.008, 0.035, 0)); // Drehsitz
      front.add(cab);
      wheel(front, 0.125, -1); wheel(front, 0.125, 1);
      [-1, 1].forEach((sd) => front.add(box(0.06, 0.006, 0.04, dk, 0.125, 0.1, sd * 0.077))); // Kotflügel
      // Hinterwagen mit Mulde (Rückwärtskippen)
      rear.add(box(0.22, 0.034, 0.12, dk, -0.115, 0.066, 0));
      wheel(rear, -0.125, -1); wheel(rear, -0.125, 1);
      const skip = new THREE.Group(); skip.position.set(-0.215, 0.1, 0); rear.add(skip);
      const sk = mat(color, { roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide });
      const prof = [[-0.012, 0.0], [0.198, 0.0], [0.214, 0.112], [0.02, 0.1], [-0.03, 0.055]];
      [-0.094, 0.094].forEach((z) => { const p = profile(prof, 0.004, sk); p.position.z = z; skip.add(p); });
      skip.add(box(0.21, 0.005, 0.19, sk, 0.093, 0.0025, 0));
      const fw = box(0.006, 0.115, 0.19, sk, 0.206, 0.056, 0); fw.rotation.z = -0.14; skip.add(fw);
      skip.add(box(0.03, 0.006, 0.196, sk, 0.226, 0.118, 0)); // Kabinenschutz-Kante
      const rl = box(0.06, 0.005, 0.19, sk, -0.008, 0.028, 0); rl.rotation.z = -0.75; skip.add(rl); // Heckauslauf
      [0.05, 0.12].forEach((x) => skip.add(box(0.006, 0.012, 0.192, sk, x, -0.006, 0))); // Querträger
      const load = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), mat(0x8d8a84, { map: TEX.gravel, roughness: 1 })); load.scale.set(1.15, 0.45, 1.05); load.position.set(0.1, 0.03, 0); skip.add(load);
      // Kippzylinder, Lenkzylinder
      const cylG = new THREE.Group(); this.dyn.add(cylG);
      const mkc = (A, B, r, bl, m = body) => { const b = cyl(r, r, 1, m, 10), rd = cyl(r * 0.55, r * 0.55, 1, chrome, 8); cylG.add(b, rd); return { A, B, barrel: b, rod: rd, barrelLen: bl }; };
      const anc = (parent, x, y, z = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
      const tipCyl = [-0.035, 0.035].map((z) => mkc(anc(rear, -0.03, 0.07, z), anc(skip, 0.16, 0.0, z), 0.007, 0.05));
      const steerG = new THREE.Group(); this.dyn.add(steerG);
      const steerCyl = [-0.05, 0.05].map((z) => { const b = cyl(0.006, 0.006, 1, dk, 8), rd = cyl(0.0035, 0.0035, 1, chrome, 8); steerG.add(b, rd); return { A: anc(front, 0.05, 0.075, z), B: anc(rear, -0.05, 0.075, z), barrel: b, rod: rd, barrelLen: 0.05 }; });
      this.register(id, 'dmp.hyd', cylG);
      drive.add(steerG); this.dyn.add(drive);
      this.register(id, 'dmp.drive', drive);
      wheels.forEach((w) => this.register(id, 'dmp.drive', w));
      // Elektronik und Sensorik
      const jet = new THREE.Group(); jet.position.set(0.16, 0.148, 0);
      jet.add(box(0.055, 0.015, 0.045, mat(0x1d1f22), 0, 0.0075, 0)); for (let i = 0; i < 5; i++) jet.add(box(0.04, 0.009, 0.003, mat(0x9aa0a6, { metalness: 0.7 }), 0, 0.019, -0.016 + i * 0.008)); jet.add(box(0.057, 0.003, 0.047, mat(0x76b900), 0, 0.001, 0));
      front.add(jet); this.register(id, 'dmp.jetson', jet);
      front.add(box(0.035, 0.02, 0.03, mat(0x2f6fdb), 0.2, 0.156, 0.045));
      const wifi = new THREE.Group(); wifi.add(cyl(0.0025, 0.0025, 0.06, dk).translateY(0.03)); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), dk); ball.position.y = 0.06; wifi.add(ball); wifi.position.set(0.015, 0.252, 0.055); front.add(wifi); this.register(id, 'dmp.wifi', wifi);
      const num = labelSprite(id === 'd1' ? '1' : '2', '#fff', 'rgba(20,20,20,0.88)', 0.05); num.position.set(0.035, 0.29, -0.03); front.add(num);
      let camMount = cab;
      if (stage >= 2 || id === 'd2') {
        const imuB = box(0.022, 0.01, 0.018, orange, 0.1, 0.088, -0.045); front.add(imuB); this.register(id, 'dmp.imu', imuB);
        // Ultraschallsensoren an Vorder- bzw. Hinterwagen
        const ussF = new THREE.Group(), ussR = new THREE.Group();
        ACS.USS_MOUNT.forEach((m) => { const u = zcyl(0.0085, 0.012, mat(0x9aa3ad, { metalness: 0.4 }), 0, 0, 0, 10); u.rotation.set(0, 0, Math.PI / 2); const g = new THREE.Group(); g.position.set(m.x, 0.06, m.z); g.rotation.y = -m.a; u.position.x = 0.005; g.add(u); (m.x > 0 ? ussF : ussR).add(g); });
        front.add(ussF); rear.add(ussR); this.register(id, 'dmp.uss', ussF); this.register(id, 'dmp.uss', ussR);
        rear.add(box(0.012, 0.018, 0.16, dk, -0.236, 0.06, 0));
        const enc = new THREE.Group(); [-1, 1].forEach((sd) => enc.add(zcyl(0.014, 0.008, mat(0x3a7bd5), -0.125, 0.048, sd * 0.1, 12))); rear.add(enc); this.register(id, 'dmp.enc', enc);
      }
      if (stage >= 3) {
        const lid = new THREE.Group(); lid.position.set(0.035, 0.268, 0); lid.add(cyl(0.019, 0.019, 0.024, mat(0x222428))); lid.add(cyl(0.02, 0.02, 0.006, mat(0x3fa7d6, { emissive: 0x0b3346 })).translateY(0.003)); front.add(lid); this.register(id, 'dmp.lidar', lid);
        const cam = new THREE.Group(); cam.position.set(0.077, 0.24, 0); cam.add(box(0.016, 0.016, 0.028, mat(0x2b2b2b))); const l = cyl(0.0055, 0.0055, 0.006, mat(0x0d3b66, { metalness: 0.6 })); l.rotation.z = Math.PI / 2; l.position.x = 0.009; cam.add(l); front.add(cam); this.register(id, 'dmp.cam', cam);
        camMount = cam;
      }
      this.dyn.add(root);
      return { root, front, rear, wheels, skip, load, cyls: [...tipCyl, ...steerCyl], camMount };
    }

    buildForeign() {
      const g = mat(0x4f9a3a), dk = mat(0x2d2f33);
      const root = new THREE.Group();
      root.add(box(0.22, 0.06, 0.15, g, -0.06, 0.09, 0));
      root.add(box(0.14, 0.05, 0.13, g, 0.12, 0.085, 0));
      root.add(box(0.09, 0.1, 0.1, mat(0x6fa3c7, { transparent: true, opacity: 0.6 }), -0.02, 0.17, 0), box(0.1, 0.01, 0.11, g, -0.02, 0.225, 0));
      [-0.06, 0.06].forEach((z) => root.add(box(0.14, 0.02, 0.015, g, 0.22, 0.09, z)));
      root.add(box(0.05, 0.06, 0.2, dk, 0.31, 0.06, 0));
      const wheels = [];
      [0.12, -0.12].forEach((x) => [-1, 1].forEach((sd) => { const w = zcyl(0.05, 0.04, mat(0x1e1f21), x, 0.05, sd * 0.095, 16); root.add(w); wheels.push(w); }));
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), mat(0xffa500, { emissive: 0xff8800, emissiveIntensity: 0.6 })); beacon.position.set(-0.02, 0.24, 0); root.add(beacon);
      this.dyn.add(root); this.register('veh', 'veh.body', root);
      return { root, wheels, beacon };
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
      const dx = C.x - S.x, dy = C.y - S.y, d = Math.hypot(dx, dy) || 1e-6, h = Math.sqrt(Math.max(0, X.linkR * X.linkR - (d / 2) ** 2));
      const J = { x: S.x + dx / 2 - (dy / d) * h, y: S.y + dy / 2 + (dx / d) * h };
      X.rockers.forEach((m) => setLink(m, S.x, S.y, J.x, J.y)); setLink(X.hlink, J.x, J.y, C.x, C.y);
      X.jPin.position.set(J.x, J.y, 0); X.jAnchor.position.set(J.x, J.y, 0);
      if (this.excImuLink) { this.excImuLink.position.set((S.x + J.x) / 2, (S.y + J.y) / 2 + 0.006, 0.027); this.excImuLink.rotation.z = Math.atan2(J.y - S.y, J.x - S.x); }
      // Ketten (nur bei Fahrt)
      if (e.trackV && dt) this.excTracks.forEach((tr, i) => { const v = e.manual ? e.trackV[i === 0 ? 0 : 1] || 0 : 0; if (v) { tr.off -= v * dt; this.layTrack(tr); } });
      X.root.updateMatrixWorld(true);
      this.excCyl.forEach((c) => this.placeCyl(c.A.getWorldPosition(V3()), c.B.getWorldPosition(V3()), c.barrel, c.rod, c.barrelLen));
      for (const dd of sim.dumpers) {
        const D = this.d3[dd.id];
        D.root.position.set(dd.x, 0, dd.z); D.root.rotation.y = -dd.th;
        const gam = 2 * Math.atan(Math.tan(dd.steer) / 2); // Knickwinkel
        D.front.rotation.y = -gam / 2; D.rear.rotation.y = gam / 2;
        D.wheels.forEach((w) => (w.rotation.y -= (dd.v * dt) / 0.048));
        D.skip.rotation.z = dd.tip * 1.05;
        D.load.visible = dd.load > 0.05; const fl = Math.min(1, dd.load / DM.CAP); D.load.scale.set(0.6 + 0.55 * fl, 0.15 + 0.4 * fl, 0.6 + 0.45 * fl); D.load.position.y = 0.01 + 0.03 * fl;
        D.root.updateMatrixWorld(true);
        D.cyls.forEach((c) => this.placeCyl(c.A.getWorldPosition(V3()), c.B.getWorldPosition(V3()), c.barrel, c.rod, c.barrelLen));
      }
      if (this.f3) { const fv = sim.foreign; this.f3.root.position.set(fv.x, 0, fv.z); this.f3.root.rotation.y = -fv.th; this.f3.wheels.forEach((w) => (w.rotation.y -= (fv.v * dt) / 0.05)); this.f3.beacon.material.emissiveIntensity = 0.3 + 0.7 * (Math.sin(sim.t * 8) > 0 ? 1 : 0); }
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
    // Hauptansicht und bis zu vier Kamerafenster nebeneinander (unten links)
    render(insets) {
      const r = this.renderer, el = r.domElement, w = el.clientWidth, h = el.clientHeight;
      r.setScissorTest(false); r.setViewport(0, 0, w, h); r.render(this.scene, this.camera);
      const list = (insets || []).filter((k) => (k !== 'drone' || this.dr3) && (k !== 'd2' || (this.d3 && this.d3.d2)));
      if (!list.length) return [];
      const n = list.length, gap = 8, iw = Math.round(Math.min(330, (w - 24 - (n - 1) * gap) / n)), ih = Math.round(iw * 0.62);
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
      return rects;
    }
  }
  ACS.Scene3D = Scene3D;
})();
