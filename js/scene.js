/* ==========================================================================
   AutoConSim – 3D-Szene (three.js r147): Labor, Sandkiste, Maschinen,
   Sensorvisualisierung, Hervorhebung von Komponenten, Kameras
   ========================================================================== */
(function () {
  'use strict';
  const ACS = window.ACS;
  const G = ACS.EXC_GEO, DM = ACS.DMP_GEO;

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.62, metalness: 0.08 }, o));
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; return me; };
  const cyl = (r1, r2, h, m, seg = 20) => { const me = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); me.castShadow = true; return me; };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  // Prozedurale Texturen
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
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
    TEX.track = canvasTex(64, 16, (c, w, h) => { c.fillStyle = '#2a2a2a'; c.fillRect(0, 0, w, h); c.fillStyle = '#4a4a4a'; for (let x = 0; x < w; x += 8) c.fillRect(x, 0, 4, h); }, [8, 1]);
    TEX.floor = canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#9a9c9f'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 2; for (let x = 0; x <= w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); c.beginPath(); c.moveTo(0, x); c.lineTo(w, x); c.stroke(); } }, [6, 5]);
    TEX.wood = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#b07a45'; c.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { c.strokeStyle = `rgba(80,45,15,${0.1 + Math.random() * 0.2})`; c.beginPath(); const y = Math.random() * h; c.moveTo(0, y); c.bezierCurveTo(w / 3, y + 4, (2 * w) / 3, y - 4, w, y + 1); c.stroke(); } }, [4, 1]);
    TEX.monitor = canvasTex(256, 160, (c, w, h) => {
      c.fillStyle = '#0f1720'; c.fillRect(0, 0, w, h); c.fillStyle = '#c7d2de'; c.font = 'bold 13px sans-serif'; c.fillText('Command Center', 8, 18);
      c.strokeStyle = '#3a8dde'; c.lineWidth = 2; c.strokeRect(8, 28, 140, 120); c.fillStyle = '#e8772e'; c.fillRect(40, 70, 10, 6); c.fillStyle = '#f2b705'; c.fillRect(24, 100, 12, 12);
      c.strokeStyle = '#4cbb6c'; c.beginPath(); c.moveTo(50, 73); c.bezierCurveTo(90, 60, 110, 120, 140, 90); c.stroke();
      for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#2b3a4a' : '#22303d'; c.fillRect(158, 28 + i * 20, 90, 16); c.fillStyle = '#9fb3c8'; c.font = '10px sans-serif'; c.fillText(['Bagger', 'Dumper 1', 'Dumper 2', 'Drohne', 'WLAN', 'NOT-HALT'][i], 162, 40 + i * 20); }
    });
    return TEX;
  }
  function labelSprite(text, color = '#111', bg = 'rgba(255,255,255,0.9)', scale = 0.14) {
    const t = canvasTex(128, 64, (c, w, h) => { c.fillStyle = bg; c.beginPath(); c.roundRect ? c.roundRect(4, 4, w - 8, h - 8, 12) : c.rect(4, 4, w - 8, h - 8); c.fill(); c.fillStyle = color; c.font = 'bold 38px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 2); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true })); s.scale.set(scale * 2, scale, 1); return s;
  }

  // ---------------------------------------------------------------------------
  class Scene3D {
    constructor(host) {
      this.host = host;
      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
      this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      host.appendChild(this.renderer.domElement);
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(42, 1, 0.02, 80);
      this.camera.position.set(0.6, 4.6, 5.4);
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.target.set(0, 0, 0.1); this.controls.enableDamping = true; this.controls.maxPolarAngle = Math.PI * 0.49; this.controls.minDistance = 0.4; this.controls.maxDistance = 16;
      this.insetCam = new THREE.PerspectiveCamera(62, 4 / 3, 0.02, 30);
      // Licht
      this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a66, 0.75); this.scene.add(this.hemi);
      const sun = (this.sun = new THREE.DirectionalLight(0xffffff, 0.95)); sun.position.set(-3, 7, 4); sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4, near: 1, far: 20 }); sun.shadow.bias = -0.0005;
      this.scene.add(sun);
      this.parts = []; // {veh, comp, obj}
      this.hl = []; this.hlT = 0;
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
      sand.rotation.x = -Math.PI / 2; sand.position.y = 0.001; sand.receiveShadow = true; S.add(sand); this.sand = sand;
      const wm = mat(0xffffff, { map: T.wood, roughness: 0.8 });
      const W = SB.x1 - SB.x0, D = SB.z1 - SB.z0, th = 0.06, wh = 0.16;
      S.add(box(W + 2 * th, wh, th, wm, 0, wh / 2 - 0.02, SB.z0 - th / 2), box(W + 2 * th, wh, th, wm, 0, wh / 2 - 0.02, SB.z1 + th / 2), box(th, wh, D, wm, SB.x0 - th / 2, wh / 2 - 0.02, 0), box(th, wh, D, wm, SB.x1 + th / 2, wh / 2 - 0.02, 0));
      // Command Center
      const cc = new THREE.Group(); cc.position.set(-4.25, 0, 0.4); cc.rotation.y = -Math.PI / 2;
      const desk = mat(0xd9d4cc), dark = mat(0x2b2d31);
      cc.add(box(1.6, 0.04, 0.7, desk, 0, 0.74, 0));
      [[-0.75, -0.3], [0.75, -0.3], [-0.75, 0.3], [0.75, 0.3]].forEach(([x, z]) => cc.add(box(0.04, 0.74, 0.04, dark, x, 0.37, z)));
      [-0.5, 0, 0.5].forEach((x, i) => {
        const m = new THREE.Group(); m.position.set(x, 0.76, -0.2); m.rotation.y = (i - 1) * -0.3;
        m.add(box(0.5, 0.31, 0.03, dark, 0, 0.27, 0));
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.47, 0.28), new THREE.MeshBasicMaterial({ map: T.monitor })); scr.position.set(0, 0.27, 0.017); m.add(scr);
        m.add(box(0.04, 0.12, 0.04, dark, 0, 0.06, 0)); cc.add(m);
      });
      cc.add(box(0.2, 0.42, 0.42, dark, 0.65, 0.95, -0.05));
      cc.add(box(0.4, 0.03, 0.14, dark, 0, 0.77, 0.15));
      const pad = box(0.14, 0.04, 0.09, mat(0x3a3d44), -0.35, 0.78, 0.18); cc.add(pad);
      const chair = new THREE.Group(); chair.position.set(0, 0, 0.75); chair.add(box(0.45, 0.06, 0.45, mat(0x30343a), 0, 0.46, 0), box(0.45, 0.5, 0.06, mat(0x30343a), 0, 0.72, 0.22), box(0.05, 0.45, 0.05, dark, 0, 0.22, 0)); cc.add(chair);
      const sign = labelSprite('Command Center', '#fff', 'rgba(42,120,214,0.92)', 0.18); sign.position.set(0, 1.55, -0.2); cc.add(sign);
      S.add(cc); this.register('lab', 'lab.cc', cc); this.ccObj = cc;
      // WLAN-Access-Point auf Stativ
      const ap = new THREE.Group(); ap.position.set(-3.4, 0, -2.45);
      ap.add(cyl(0.015, 0.015, 1.6, mat(0x555a60)).translateY(0.8));
      ap.add(box(0.22, 0.05, 0.16, mat(0xf2f2f2), 0, 1.62, 0));
      [-0.08, 0, 0.08].forEach((x) => ap.add(cyl(0.006, 0.006, 0.14, mat(0x222222)).translateX(x).translateY(1.72)));
      S.add(ap); this.register('lab', 'lab.ap', ap);
      // Deckenkameras (Referenzlokalisierung)
      const ceil = new THREE.Group();
      [[-3.35, 2.35], [3.35, -2.35]].forEach(([x, z]) => {
        const g = new THREE.Group(); g.position.set(x, 0, z);
        g.add(cyl(0.02, 0.02, 2.6, mat(0x555a60)).translateY(1.3));
        const cam = box(0.12, 0.08, 0.08, mat(0x24272b), 0, 2.6, 0); cam.lookAt(V3(-x * 0.4, -2, -z * 0.4)); g.add(cam);
        ceil.add(g);
      });
      S.add(ceil); this.register('lab', 'lab.ceil', ceil);
      // Landeplattform Drohne
      const dp = new THREE.Group(); dp.position.set(ACS.SIMCONST.DRONE_PAD.x, 0, ACS.SIMCONST.DRONE_PAD.z);
      dp.add(box(0.4, 0.06, 0.4, mat(0x3a3d44), 0, 0.03, 0));
      const H = canvasTex(64, 64, (c) => { c.fillStyle = '#3a3d44'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(32, 32, 26, 0, 7); c.stroke(); c.fillStyle = '#fff'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.fillText('H', 32, 43); });
      const hp = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), new THREE.MeshBasicMaterial({ map: H })); hp.rotation.x = -Math.PI / 2; hp.position.y = 0.062; dp.add(hp);
      S.add(dp); this.dronePad = dp;
      // Markierungen: Ladeposition, Warteposition
      this.markers = new THREE.Group(); S.add(this.markers);
    }

    groundRect(cx, cz, w, d, ang, color, dashed) {
      const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]].map(([x, z]) => V3(cx + x * Math.cos(ang) - z * Math.sin(ang), 0.006, cz + x * Math.sin(ang) + z * Math.cos(ang)));
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const l = dashed ? new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: 0.05, gapSize: 0.035 })) : new THREE.Line(g, new THREE.LineBasicMaterial({ color }));
      if (dashed) l.computeLineDistances();
      return l;
    }

    // ---- Maschinen ---------------------------------------------------------------
    buildExcavator(stage) {
      const yel = mat(0xf2b705), dk = mat(0x2d2f33), steel = mat(0x8b9097, { metalness: 0.5, roughness: 0.4 }), orange = mat(0xff6a13, { emissive: 0x401000 });
      const root = new THREE.Group();
      // Unterwagen
      const under = new THREE.Group(); root.add(under);
      const tracks = new THREE.Group();
      [-1, 1].forEach((sd) => {
        const t = new THREE.Group(); t.position.z = sd * 0.115;
        const tm = mat(0xffffff, { map: TEX.track.clone(), roughness: 0.9 }); tm.map.needsUpdate = true;
        t.add(box(0.34, 0.07, 0.075, tm, 0, 0.035, 0));
        [-0.17, 0.17].forEach((x) => { const c = cyl(0.035, 0.035, 0.075, dk); c.rotation.x = Math.PI / 2; c.position.set(x, 0.035, 0); t.add(c); });
        t.add(box(0.3, 0.03, 0.05, dk, 0, 0.055, 0));
        const mot = cyl(0.022, 0.022, 0.03, steel); mot.rotation.x = Math.PI / 2; mot.position.set(-0.17, 0.035, sd * 0.05); t.add(mot);
        tracks.add(t);
      });
      under.add(tracks); this.register('exc', 'exc.tracks', tracks);
      under.add(box(0.22, 0.04, 0.16, dk, 0, 0.06, 0));
      const ring = cyl(0.085, 0.085, 0.02, steel, 32); ring.position.y = 0.085; under.add(ring); this.register('exc', 'exc.swing', ring);
      if (stage >= 2) { const enc = cyl(0.014, 0.014, 0.02, mat(0x3a7bd5)); enc.position.set(0.07, 0.085, 0.06); under.add(enc); this.register('exc', 'exc.enc', enc); }
      // Oberwagen
      const up = new THREE.Group(); up.position.y = 0.095; root.add(up);
      up.add(box(0.34, 0.035, 0.25, yel, -0.02, 0.018, 0));
      up.add(box(0.07, 0.085, 0.25, yel, -0.165, 0.075, 0));
      // Kabine links vorn
      const cab = new THREE.Group(); cab.position.set(0.06, 0.035, -0.07);
      cab.add(box(0.11, 0.012, 0.1, yel, 0, 0.122, 0));
      cab.add(box(0.105, 0.11, 0.095, mat(0x6fa3c7, { transparent: true, opacity: 0.55, metalness: 0.3, roughness: 0.15 }), 0, 0.06, 0));
      [[-0.052, -0.046], [0.052, -0.046], [-0.052, 0.046], [0.052, 0.046]].forEach(([x, z]) => cab.add(box(0.008, 0.115, 0.008, dk, x, 0.06, z)));
      up.add(cab);
      // Hydraulik: Tank, Pumpe, Ventilblock
      const hyd = new THREE.Group();
      hyd.add(box(0.08, 0.06, 0.075, mat(0x5b6168), -0.08, 0.065, 0.075));
      const pump = cyl(0.018, 0.018, 0.05, steel); pump.rotation.z = Math.PI / 2; pump.position.set(-0.02, 0.05, 0.08); hyd.add(pump);
      hyd.add(box(0.05, 0.03, 0.06, mat(0xb8bcc2, { metalness: 0.6, roughness: 0.3 }), 0.03, 0.05, 0.075));
      [0.012, 0.024, 0.036, 0.048].forEach((x, i) => { const p = cyl(0.004, 0.004, 0.012, mat(i % 2 ? 0x2a6bd1 : 0xd23b2a)); p.position.set(0.006 + x, 0.07, 0.075); hyd.add(p); });
      const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(0.05, 0.06, 0.06), V3(0.08, 0.07, 0.02), V3(0.09, 0.06, 0)]), 12, 0.004, 6), dk); hyd.add(hose);
      up.add(hyd); this.register('exc', 'exc.hyd', hyd);
      // Elektronik
      const jet = new THREE.Group(); jet.position.set(-0.11, 0.035, -0.07);
      jet.add(box(0.07, 0.018, 0.06, mat(0x1d1f22), 0, 0.009, 0));
      for (let i = 0; i < 7; i++) jet.add(box(0.05, 0.012, 0.003, mat(0x9aa0a6, { metalness: 0.7 }), 0, 0.024, -0.024 + i * 0.008));
      jet.add(box(0.072, 0.003, 0.062, mat(0x76b900), 0, 0.001, 0));
      up.add(jet); this.register('exc', 'exc.jetson', jet);
      const mcu = box(0.045, 0.008, 0.035, mat(0x1f5fbf), -0.165, 0.123, 0.07); up.add(mcu); this.register('exc', 'exc.mcu', mcu);
      up.add(box(0.06, 0.03, 0.04, mat(0x2f6fdb), -0.165, 0.133, -0.06));
      const wifi = new THREE.Group(); wifi.add(cyl(0.003, 0.003, 0.09, dk).translateY(0.045)); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), dk); ball.position.y = 0.09; wifi.add(ball); wifi.position.set(-0.19, 0.12, -0.1); up.add(wifi); this.register('exc', 'exc.wifi', wifi);
      if (stage >= 3) {
        const lid = new THREE.Group(); lid.position.set(0.05, 0.2, -0.07); lid.add(cyl(0.024, 0.024, 0.03, mat(0x222428))); lid.add(cyl(0.025, 0.025, 0.008, mat(0x3fa7d6, { emissive: 0x0b3346 })).translateY(0.004)); up.add(lid); this.register('exc', 'exc.lidar', lid);
        const cam = new THREE.Group(); cam.position.set(0.11, 0.18, -0.07); cam.add(box(0.022, 0.02, 0.075, mat(0x2b2b2b))); [-0.025, 0.025].forEach((z) => { const l = cyl(0.007, 0.007, 0.006, mat(0x0d3b66, { metalness: 0.6 })); l.rotation.z = Math.PI / 2; l.position.set(0.012, 0, z); cam.add(l); }); up.add(cam); this.register('exc', 'exc.cam', cam);
        this.excCamMount = cam;
      } else this.excCamMount = cab;
      const imu = (parent, x, y, z) => { const b = box(0.026, 0.012, 0.022, orange, x, y, z); parent.add(b); this.register('exc', 'exc.imu', b); return b; };
      // Ausleger, Stiel, Löffel
      const boom = new THREE.Group(); boom.position.set(G.OFF, G.H0 - 0.095, 0); up.add(boom);
      const bshape = new THREE.Shape(); bshape.moveTo(0, -0.02); bshape.lineTo(0.2, -0.022); bshape.lineTo(G.L1 + 0.012, -0.012); bshape.lineTo(G.L1 + 0.012, 0.014); bshape.lineTo(0.2, 0.032); bshape.lineTo(0, 0.02); bshape.lineTo(-0.015, 0); bshape.closePath();
      const bgeo = new THREE.ExtrudeGeometry(bshape, { depth: 0.04, bevelEnabled: false }); bgeo.translate(0, 0, -0.02);
      const bm = new THREE.Mesh(bgeo, yel); bm.castShadow = true; boom.add(bm);
      const stick = new THREE.Group(); stick.position.set(G.L1, 0, 0); boom.add(stick);
      const sshape = new THREE.Shape(); sshape.moveTo(-0.055, 0.02); sshape.lineTo(G.L2, 0.01); sshape.lineTo(G.L2, -0.012); sshape.lineTo(-0.02, -0.016); sshape.lineTo(-0.055, 0.0); sshape.closePath();
      const sgeo = new THREE.ExtrudeGeometry(sshape, { depth: 0.032, bevelEnabled: false }); sgeo.translate(0, 0, -0.016);
      const sm = new THREE.Mesh(sgeo, yel); sm.castShadow = true; stick.add(sm);
      const bucket = new THREE.Group(); bucket.position.set(G.L2, 0, 0); stick.add(bucket);
      const pshape = new THREE.Shape(); pshape.moveTo(0, 0); pshape.quadraticCurveTo(0.0, 0.06, 0.05, 0.066); pshape.quadraticCurveTo(0.1, 0.06, G.L3, 0); pshape.lineTo(G.L3 - 0.01, 0.004); pshape.quadraticCurveTo(0.09, 0.05, 0.05, 0.056); pshape.quadraticCurveTo(0.01, 0.05, 0.008, 0.002); pshape.closePath();
      const pgeo = new THREE.ExtrudeGeometry(pshape, { depth: 0.085, bevelEnabled: false }); pgeo.translate(0, 0, -0.0425);
      const bkm = new THREE.Mesh(pgeo, dk); bkm.castShadow = true; bucket.add(bkm);
      [-0.0425, 0.0405].forEach((z) => { const sp = new THREE.Mesh(new THREE.ShapeGeometry(pshape.clone ? (() => { const s2 = new THREE.Shape(); s2.moveTo(0, 0); s2.quadraticCurveTo(0.0, 0.06, 0.05, 0.066); s2.quadraticCurveTo(0.1, 0.06, G.L3, 0); s2.closePath(); return s2; })() : pshape), dk); sp.position.z = z; sp.material = dk; bucket.add(sp); });
      [-0.03, -0.01, 0.01, 0.03].forEach((z) => bucket.add(box(0.014, 0.006, 0.008, steel, G.L3 + 0.004, 0.0, z)));
      const fill = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), mat(0x8d8a84, { map: TEX.gravel, roughness: 1 })); fill.scale.set(1, 0.6, 0.9); fill.position.set(0.05, 0.035, 0); bucket.add(fill);
      if (stage >= 2) { imu(up, 0.0, 0.042, 0.03); imu(boom, 0.12, 0.012, 0.026); imu(stick, 0.05, 0.004, 0.022); imu(bucket, 0.015, 0.05, 0.045); }
      // Anker der Zylinder
      const anc = (parent, x, y) => { const o = new THREE.Object3D(); o.position.set(x, y, 0); parent.add(o); return o; };
      const cylMat = yel, rodMat = mat(0xd9dde2, { metalness: 0.85, roughness: 0.2 });
      const cyls = new THREE.Group();
      const mk = (A, B, r) => { const barrel = cyl(r, r, 1, cylMat, 12), rod = cyl(r * 0.55, r * 0.55, 1, rodMat, 10); cyls.add(barrel, rod); return { A, B, barrel, rod }; };
      this.excCyl = [
        mk(anc(up, 0.115, 0.03), anc(boom, 0.17, -0.022), 0.011),
        mk(anc(boom, 0.2, 0.03), anc(stick, -0.052, 0.018), 0.01),
        mk(anc(stick, 0.03, 0.02), anc(bucket, 0.005, 0.045), 0.008),
      ];
      this.dyn.add(cyls); this.register('exc', 'exc.cyl', cyls);
      this.dyn.add(root);
      this.exc3 = { root, up, boom, stick, bucket, fill };
    }

    buildDumper(id, color, stage) {
      const body = mat(color), dk = mat(0x2d2f33), steel = mat(0x8b9097, { metalness: 0.5, roughness: 0.4 }), orange = mat(0xff6a13, { emissive: 0x401000 });
      const root = new THREE.Group();
      root.add(box(0.2, 0.05, 0.16, body, -0.1, 0.085, 0));
      root.add(box(0.22, 0.035, 0.14, body, 0.13, 0.075, 0));
      const joint = cyl(0.02, 0.02, 0.06, steel); joint.position.set(0.0, 0.085, 0); root.add(joint);
      // Räder
      const drive = new THREE.Group(), wheels = [], steerG = [];
      [[0.13, 1], [-0.12, 0]].forEach(([x, front]) => [-1, 1].forEach((sd) => {
        const g = new THREE.Group(); g.position.set(x, 0.05, sd * 0.1);
        const w = cyl(0.05, 0.05, 0.045, mat(0x1e1f21, { roughness: 0.95 }), 18); w.rotation.x = Math.PI / 2; g.add(w);
        const hub = cyl(0.02, 0.02, 0.047, mat(color)); hub.rotation.x = Math.PI / 2; g.add(hub);
        drive.add(g); wheels.push(w); if (front) steerG.push(g);
      }));
      root.add(drive); this.register(id, 'dmp.drive', drive);
      // Frontkippmulde, Drehpunkt vorn unten
      const skip = new THREE.Group(); skip.position.set(0.255, 0.095, 0); root.add(skip);
      const sk = mat(color, { side: THREE.DoubleSide });
      const prof = new THREE.Shape(); prof.moveTo(-0.18, 0); prof.lineTo(-0.035, 0); prof.lineTo(0.03, 0.105); prof.lineTo(-0.18, 0.105); prof.closePath();
      [-0.085, 0.079].forEach((z) => { const g = new THREE.ExtrudeGeometry(prof, { depth: 0.006, bevelEnabled: false }); const m = new THREE.Mesh(g, sk); m.position.z = z; m.castShadow = true; skip.add(m); });
      skip.add(box(0.15, 0.006, 0.17, sk, -0.108, 0.003, 0));
      skip.add(box(0.006, 0.105, 0.17, sk, -0.18, 0.0525, 0));
      const fp = box(0.124, 0.006, 0.17, sk, -0.002, 0.0525, 0); fp.rotation.z = Math.atan2(0.105, 0.065); skip.add(fp);
      const load = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), mat(0x8d8a84, { map: TEX.gravel, roughness: 1 })); load.scale.set(1, 0.5, 0.95); load.position.set(-0.1, 0.03, 0); skip.add(load);
      // Kippzylinder
      const kcyl = new THREE.Group(); const kb = cyl(0.009, 0.009, 1, body, 10), kr = cyl(0.005, 0.005, 1, mat(0xd9dde2, { metalness: 0.85, roughness: 0.2 }), 8); kcyl.add(kb, kr); this.dyn.add(kcyl);
      const kA = new THREE.Object3D(); kA.position.set(0.05, 0.08, 0); root.add(kA);
      const kB = new THREE.Object3D(); kB.position.set(-0.13, 0.0, 0); skip.add(kB);
      this.register(id, 'dmp.hyd', kcyl);
      // Überrollbügel mit Sensorik
      const rops = new THREE.Group(); rops.position.set(-0.05, 0.11, 0);
      [-0.07, 0.07].forEach((z) => rops.add(box(0.012, 0.15, 0.012, dk, 0, 0.075, z)));
      rops.add(box(0.03, 0.012, 0.16, dk, 0, 0.15, 0));
      root.add(rops);
      const jet = new THREE.Group(); jet.position.set(-0.14, 0.11, 0);
      jet.add(box(0.07, 0.018, 0.06, mat(0x1d1f22), 0, 0.009, 0)); for (let i = 0; i < 7; i++) jet.add(box(0.05, 0.012, 0.003, mat(0x9aa0a6, { metalness: 0.7 }), 0, 0.024, -0.024 + i * 0.008)); jet.add(box(0.072, 0.003, 0.062, mat(0x76b900), 0, 0.001, 0));
      root.add(jet); this.register(id, 'dmp.jetson', jet);
      root.add(box(0.05, 0.03, 0.05, mat(0x2f6fdb), -0.17, 0.125, 0.0));
      const wifi = new THREE.Group(); wifi.add(cyl(0.003, 0.003, 0.08, dk).translateY(0.04)); const ball = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), dk); ball.position.y = 0.08; wifi.add(ball); wifi.position.set(-0.05, 0.27, 0.07); root.add(wifi); this.register(id, 'dmp.wifi', wifi);
      const num = labelSprite(id === 'd1' ? '1' : '2', '#fff', 'rgba(20,20,20,0.85)', 0.07); num.position.set(-0.05, 0.31, -0.02); root.add(num);
      if (stage >= 2 || id === 'd2') {
        const imu = box(0.026, 0.012, 0.022, orange, -0.06, 0.116, 0.05); root.add(imu); this.register(id, 'dmp.imu', imu);
        const uss = new THREE.Group();
        ACS.USS_MOUNT.forEach((m) => { const u = cyl(0.009, 0.009, 0.012, mat(0x9aa3ad, { metalness: 0.4 }), 10); u.rotation.z = Math.PI / 2; const g = new THREE.Group(); g.position.set(m.x, 0.065, m.z); g.rotation.y = -m.a; u.position.x = 0.004; g.add(u); uss.add(g); });
        uss.add(box(0.03, 0.02, 0.2, dk, 0.245, 0.065, 0)); uss.add(box(0.02, 0.02, 0.16, dk, -0.205, 0.065, 0));
        root.add(uss); this.register(id, 'dmp.uss', uss);
        const enc = new THREE.Group(); [-1, 1].forEach((sd) => { const e = cyl(0.016, 0.016, 0.008, mat(0x3a7bd5)); e.rotation.x = Math.PI / 2; e.position.set(-0.12, 0.05, sd * 0.128); enc.add(e); }); root.add(enc); this.register(id, 'dmp.enc', enc);
      }
      let camMount = rops;
      if (stage >= 3) {
        const lid = new THREE.Group(); lid.position.set(-0.05, 0.285, 0); lid.add(cyl(0.022, 0.022, 0.028, mat(0x222428))); lid.add(cyl(0.023, 0.023, 0.007, mat(0x3fa7d6, { emissive: 0x0b3346 })).translateY(0.004)); root.add(lid); this.register(id, 'dmp.lidar', lid);
        const cam = new THREE.Group(); cam.position.set(-0.03, 0.255, 0); cam.add(box(0.018, 0.018, 0.03, mat(0x2b2b2b))); const l = cyl(0.006, 0.006, 0.006, mat(0x0d3b66, { metalness: 0.6 })); l.rotation.z = Math.PI / 2; l.position.x = 0.01; cam.add(l); root.add(cam); this.register(id, 'dmp.cam', cam);
        camMount = cam;
      }
      this.dyn.add(root);
      return { root, wheels, steerG, skip, load, kcyl, kA, kB, kb, kr, camMount };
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
      [[0.12], [-0.12]].forEach(([x]) => [-1, 1].forEach((sd) => { const w = cyl(0.05, 0.05, 0.04, mat(0x1e1f21), 16); w.rotation.x = Math.PI / 2; w.position.set(x, 0.05, sd * 0.095); root.add(w); wheels.push(w); }));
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
        for (let i = 0; i < 9; i++) g.add(box(0.07, 0.05, 0.05, mat(0x9b9893), ((i % 3) - 1) * 0.085, 0.066 + Math.floor(i / 3) * 0.0, (Math.floor(i / 3) - 1) * 0.07));
      } else if (o.kind === 'box') {
        g.add(box(o.w, o.h, o.d, mat(0xb07a45, { map: TEX.wood }), 0, o.h / 2, 0));
      } else {
        // Kabeltrommel
        const dm = mat(0x9c6b3c); [-1, 1].forEach((s) => { const d = cyl(o.r, o.r, 0.012, dm, 24); d.position.y = o.h / 2 + (s * o.h) / 2 - s * 0.006; g.add(d); });
        const core = cyl(o.r * 0.6, o.r * 0.6, o.h - 0.02, mat(0x1d4fa0), 20); core.position.y = o.h / 2; g.add(core);
      }
      g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      // Markierung: in Karte eingetragen
      const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 40), new THREE.MeshBasicMaterial({ color: 0xe5534b, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      const rr = o.type === 'circle' ? o.r + 0.04 : Math.hypot(o.w, o.d) / 2 + 0.03; ring.scale.set(rr, rr, rr); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.008; g.add(ring);
      this.dyn.add(g);
      return { g, ring };
    }

    // ---- Aufbau für eine Simulation -----------------------------------------------
    build(sim) {
      // alles Dynamische entfernen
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
      // Markierungen
      const L = sim.loadPose(), Q = sim.queuePose();
      this.markers.add(this.groundRect(L.x, L.z, 0.5, 0.26, L.th, 0xf2b705));
      if (sim.caps.fleet) this.markers.add(this.groundRect(Q.x, Q.z, 0.5, 0.26, Q.th, 0x9aa0a6, true));
      for (const [k, s] of Object.entries(ACS.SIMCONST.DUMPS)) {
        this.markers.add(this.groundRect(s.x - 0.25, s.z, 0.95, 0.6, 0, k === sim.mission.dump ? 0x4cbb6c : 0x9aa0a6, k !== sim.mission.dump));
        const lab = labelSprite(k, '#fff', k === sim.mission.dump ? 'rgba(15,122,50,0.9)' : 'rgba(110,110,110,0.85)', 0.09); lab.position.set(s.x + 0.32, 0.12, s.z - 0.25); this.markers.add(lab);
      }
      const lt = labelSprite('Laden', '#111', 'rgba(242,183,5,0.92)', 0.08); lt.position.set(L.x + 0.22, 0.1, L.z); this.markers.add(lt);
      // Pfade, Lidar, Ultraschall, Wahrnehmung
      this.paths = {}; this.lidar = {}; this.uss = {};
      sim.dumpers.forEach((d) => {
        const col = d.id === 'd1' ? 0xe8772e : 0x3f86c9;
        const pl = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: col })); pl.frustumCulled = false; this.dyn.add(pl); this.paths[d.id] = { line: pl, ref: null };
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120 * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(120 * 3), 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.028, vertexColors: true })); pts.frustumCulled = false; this.dyn.add(pts); this.lidar[d.id] = pts;
        this.uss[d.id] = ACS.USS_MOUNT.map(() => { const c = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x4cbb6c, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })); c.geometry.translate(0, -0.5, 0); c.geometry.rotateZ(Math.PI / 2); this.dyn.add(c); return c; });
      });
      // Wahrnehmung Bagger: Rahmen um Haufen und Mulde, Lidarpunkte auf der Oberfläche
      const lm = new THREE.LineBasicMaterial({ color: 0x2a78d6 });
      this.detPile = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), lm); this.dyn.add(this.detPile);
      this.detDmp = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0x1baf7a })); this.dyn.add(this.detDmp);
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(160 * 3), 3));
      this.excPts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x3fa7d6, size: 0.02 })); this.excPts.frustumCulled = false; this.dyn.add(this.excPts);
      this.update(sim, 0, { sensors: true, paths: true });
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
      X.fill.visible = e.bucket > 0.05; X.fill.scale.set(0.5 + 0.6 * Math.min(1, e.bucket / 1.2), 0.25 + 0.4 * Math.min(1, e.bucket / 1.2), 0.9);
      if (this._trackOff === undefined) this._trackOff = 0;
      X.root.updateMatrixWorld(true);
      this.excCyl.forEach((c) => this.placeCyl(c.A.getWorldPosition(V3()), c.B.getWorldPosition(V3()), c.barrel, c.rod, 0.55));
      for (const d of sim.dumpers) {
        const D = this.d3[d.id];
        D.root.position.set(d.x, 0, d.z); D.root.rotation.y = -d.th;
        D.steerG.forEach((g) => (g.rotation.y = -d.steer));
        D.wheels.forEach((w) => (w.rotation.y -= (d.v * dt) / 0.05));
        D.skip.rotation.z = -d.tip * 1.95;
        D.load.visible = d.load > 0.05; const f = Math.min(1, d.load / DM.CAP); D.load.scale.set(0.5 + 0.55 * f, 0.15 + 0.7 * f, 0.5 + 0.5 * f); D.load.position.y = 0.01 + 0.03 * f;
        D.root.updateMatrixWorld(true);
        this.placeCyl(D.kA.getWorldPosition(V3()), D.kB.getWorldPosition(V3()), D.kb, D.kr, 0.6);
      }
      if (this.f3) { const f = sim.foreign; this.f3.root.position.set(f.x, 0, f.z); this.f3.root.rotation.y = -f.th; this.f3.wheels.forEach((w) => (w.rotation.y -= (f.v * dt) / 0.05)); this.f3.beacon.material.emissiveIntensity = 0.3 + 0.7 * (Math.sin(sim.t * 8) > 0 ? 1 : 0); }
      if (this.dr3) {
        const dr = sim.drone, R = this.dr3; R.root.position.set(dr.x, dr.y, dr.z); R.root.rotation.set(dr.vz * 0.35, -dr.yaw, -dr.vx * 0.0);
        const spin = dr.state === 'pad' ? 0 : 1; R.rotors.forEach((r, i) => (r.rotation.y += spin * dt * 60 * (i % 2 ? 1 : -1)));
        R.foot.visible = dr.y > 0.9; R.foot.position.set(dr.x, 0.012, dr.z); R.foot.scale.set(1.6 * (dr.y / 1.3), 1.2 * (dr.y / 1.3), 1);
      }
      for (const [k, p3] of Object.entries(this.p3)) this.updatePile(p3, sim.piles[k]);
      if (opt.obstaclesChanged) this.syncObstacles();
      for (const o of sim.obstacles) { const o3 = this.o3.get(o.id); if (o3) o3.ring.visible = sim.caps.lidar || sim.caps.drone ? o.known && !!o.user : false; }
      // Pfade
      for (const d of sim.dumpers) {
        const P = this.paths[d.id];
        P.line.visible = !!(opt.paths && d.path && !d.manual);
        if (P.line.visible && P.ref !== d.path) { P.ref = d.path; P.line.geometry.dispose(); P.line.geometry = new THREE.BufferGeometry().setFromPoints(d.path.map((p) => V3(p.x, 0.012, p.z))); }
      }
      // Lidar
      for (const d of sim.dumpers) {
        const pts = this.lidar[d.id]; pts.visible = !!(opt.sensors && sim.caps.lidar && d.lidar.length);
        if (pts.visible) {
          const pa = pts.geometry.attributes.position.array, ca = pts.geometry.attributes.color.array;
          d.lidar.forEach((p, i) => { pa[i * 3] = p.x; pa[i * 3 + 1] = p.hit ? 0.08 : -10; pa[i * 3 + 2] = p.z; const c = p.unk ? [0.9, 0.2, 0.2] : [0.25, 0.75, 0.4]; ca[i * 3] = c[0]; ca[i * 3 + 1] = c[1]; ca[i * 3 + 2] = c[2]; });
          pts.geometry.attributes.position.needsUpdate = true; pts.geometry.attributes.color.needsUpdate = true;
        }
        // Ultraschallkeulen
        const cs = Math.cos(d.th), sn = Math.sin(d.th);
        this.uss[d.id].forEach((c, k) => {
          c.visible = !!(opt.sensors && sim.caps.uss);
          if (!c.visible) return;
          const m = ACS.USS_MOUNT[k], dist = d.uss[k];
          c.position.set(d.x + m.x * cs - m.z * sn, 0.065, d.z + m.x * sn + m.z * cs);
          c.rotation.set(0, -(d.th + m.a), 0);
          c.scale.set(dist, 1, 1);
          c.material.color.set(dist < 0.22 ? 0xe5534b : dist < 0.4 ? 0xf0b429 : 0x4cbb6c); c.material.opacity = dist < 0.59 ? 0.3 : 0.12;
        });
      }
      // Wahrnehmung Bagger
      const det = sim.exc.det, showDet = !!(opt.sensors && sim.caps.perception && det);
      this.detPile.visible = this.excPts.visible = showDet && det.pile.r > 0.03;
      this.detDmp.visible = showDet && !!det.dumper;
      if (showDet) {
        const p = det.pile; this.detPile.position.set(p.x, p.h / 2 + 0.005, p.z); this.detPile.scale.set(p.r * 2 + 0.04, p.h + 0.02, p.r * 2 + 0.04);
        if (det.dumper) { this.detDmp.position.set(det.dumper.x, DM.SKIP_H - 0.02, det.dumper.z); this.detDmp.rotation.y = -det.dumper.th; this.detDmp.scale.set(0.2, 0.12, 0.19); }
        if ((this._ptsT = (this._ptsT || 0) - dt) <= 0) {
          this._ptsT = 0.25; const pa = this.excPts.geometry.attributes.position.array;
          for (let i = 0; i < 160; i++) { const u = Math.sqrt(Math.random()), a = Math.random() * 6.283; pa[i * 3] = p.x + u * p.r * Math.cos(a); pa[i * 3 + 1] = Math.max(0.004, p.h * (1 - u)) + 0.006; pa[i * 3 + 2] = p.z + u * p.r * Math.sin(a); }
          this.excPts.geometry.attributes.position.needsUpdate = true;
        }
      }
      // Hervorhebung pulsieren lassen
      if (this.hl.length) {
        this.hlT += opt.pulse || dt || 0.016;
        const k = 0.45 + 0.4 * Math.sin(this.hlT * 5);
        this.hl.forEach((h) => { h.mats.forEach((m) => m.emissiveIntensity = k); h.helper.update(); });
      }
    }
    placeCyl(A, B, barrel, rod, frac) {
      const dir = B.clone().sub(A), L = dir.length(); if (L < 1e-4) return;
      dir.normalize(); const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir);
      const lb = L * frac, lr = L * (1 - frac) + 0.02;
      barrel.position.copy(A).addScaledVector(dir, lb / 2); barrel.quaternion.copy(q); barrel.scale.set(1, lb, 1);
      rod.position.copy(B).addScaledVector(dir, -lr / 2); rod.quaternion.copy(q); rod.scale.set(1, lr, 1);
    }

    // ---- Hervorhebung von Komponenten ---------------------------------------------
    findParts(comp, veh) { return this.parts.filter((p) => p.comp === comp && (!veh || p.veh === veh || p.veh === 'lab')); }
    highlight(comps, veh, color = 0xffb000) {
      this.clearHighlight();
      for (const c of comps) for (const p of this.findParts(c, veh)) {
        const mats = []; p.obj.traverse((m) => { if (m.isMesh && m.material && m.material.emissive) { m.userData.em = m.userData.em || { c: m.material.emissive.getHex(), i: m.material.emissiveIntensity }; m.material.emissive.set(color); mats.push(m.material); } });
        const helper = new THREE.BoxHelper(p.obj, color); helper.material.depthTest = false; helper.renderOrder = 10; this.scene.add(helper);
        this.hl.push({ p, mats, helper });
      }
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

    // Bodenpunkt unter dem Mauszeiger (Hindernis platzieren)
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

    // Kamerabild (Bagger, Dumper, Drohne) im Bild-im-Bild
    setInsetCam(kind) {
      const c = this.insetCam, sim = this.sim; if (!sim) return false;
      if (kind === 'exc') {
        const m = this.excCamMount; m.updateMatrixWorld(true); const p = m.getWorldPosition(V3());
        // Kamera auf kurzem Mast links über der Kabine, Blick schräg nach vorn-unten in den Arbeitsbereich
        const e = sim.exc, a = e.th + e.q[0], lx = Math.sin(a), lz = -Math.cos(a);
        c.position.copy(p).add(V3(0.05 * lx, 0.1, 0.05 * lz)); c.lookAt(e.x + 0.62 * Math.cos(a) + 0.1 * lx, 0.0, e.z + 0.62 * Math.sin(a) + 0.1 * lz); c.fov = 74;
      } else if (kind === 'd1' || kind === 'd2') {
        const D = this.d3[kind], d = sim.dumpers.find((x) => x.id === kind); if (!D) return false;
        const p = D.camMount.getWorldPosition(V3()); c.position.copy(p).add(V3(0.03 * Math.cos(d.th), 0.05, 0.03 * Math.sin(d.th)));
        c.lookAt(p.x + 1.8 * Math.cos(d.th), 0.0, p.z + 1.8 * Math.sin(d.th)); c.fov = 75;
      } else if (kind === 'drone') {
        if (!this.dr3) return false; const dr = sim.drone; c.position.set(dr.x, dr.y - 0.05, dr.z); c.up.set(Math.cos(dr.yaw), 0, Math.sin(dr.yaw)); c.lookAt(dr.x, 0, dr.z); c.fov = 75;
      } else return false;
      if (kind !== 'drone') c.up.set(0, 1, 0);
      c.updateProjectionMatrix(); return true;
    }
    render(inset) {
      const r = this.renderer, el = r.domElement, w = el.clientWidth, h = el.clientHeight;
      r.setScissorTest(false); r.setViewport(0, 0, w, h); r.render(this.scene, this.camera);
      if (inset && this.setInsetCam(inset)) {
        const iw = Math.round(Math.min(360, w * 0.3)), ih = Math.round(iw * 0.66), x = 12, y = 12;
        this.insetCam.aspect = iw / ih; this.insetCam.updateProjectionMatrix();
        const hlv = this.hl.map((x) => x.helper.visible); this.hl.forEach((x) => (x.helper.visible = false));
        r.setScissorTest(true); r.setScissor(x, y, iw, ih); r.setViewport(x, y, iw, ih); r.render(this.scene, this.insetCam); r.setScissorTest(false);
        this.hl.forEach((x, i) => (x.helper.visible = hlv[i]));
        return { x, y: h - y - ih, w: iw, h: ih };
      }
      return null;
    }
  }
  ACS.Scene3D = Scene3D;
})();
