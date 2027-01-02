/* Warlike Honor — prototype web (three.js r128). Models come from models.json:
   record 0 = palette, then one record per model: {name, groups:[{n, p:[pivot], v:[mm ints], c:[palette index per triangle]}]}.
   Models: metres, Y up, front = +Z. */
(async function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const hot = window.claude && window.claude.hot;

  // ---------- models ----------
  const data = await (await fetch('models.json')).json();
  const PALETTE = data[0].palette, MODELS = {};
  const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const m of data.slice(1)) {
    const box = new THREE.Box3();
    m.geoms = m.groups.map(g => {
      const n = g.v.length, pos = new Float32Array(n), col = new Float32Array(n);
      for (let i = 0; i < n; i++) pos[i] = g.v[i] / 1000;
      for (let t = 0; t < g.c.length; t++) {
        const c = PALETTE[g.c[t]];
        for (let k = 0; k < 3; k++) { col[t * 9 + k * 3] = c[0] / 255; col[t * 9 + k * 3 + 1] = c[1] / 255; col[t * 9 + k * 3 + 2] = c[2] / 255; }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      box.union(geo.boundingBox.clone().translate(new THREE.Vector3(...g.p)));
      return geo;
    });
    m.box = box;
    MODELS[m.name] = m;
  }
  const MAT_E = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x9c6660 }), MAT_W = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x3a3632 });
  function make(name, mat) {
    const m = MODELS[name], root = new THREE.Group();
    root.parts = {};
    m.groups.forEach((g, i) => {
      const mesh = new THREE.Mesh(m.geoms[i], mat || MAT);
      mesh.position.set(g.p[0], g.p[1], g.p[2]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      root.add(mesh); root.parts[g.n] = mesh;
    });
    return root;
  }

  // ---------- scene ----------
  const canvas = $('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc9cfc4);
  scene.fog = new THREE.Fog(0xc9cfc4, 90, 300);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 700);
  scene.add(new THREE.HemisphereLight(0xf4f0e0, 0x6b6248, 0.62));
  const sun = new THREE.DirectionalLight(0xfff2d8, 0.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
  scene.add(sun, sun.target);
  // The canvas is sized by CSS; the drawing buffer follows it. fit() runs every frame, so a rotated phone is picked up
  // even when the browser sends its resize event before the new dimensions are in place.
  let viewW = 0, viewH = 0, onFit = null, baseFov = 62;
  function resize() {
    viewW = canvas.clientWidth || window.innerWidth; viewH = canvas.clientHeight || window.innerHeight;
    renderer.setSize(viewW, viewH, false);
    camera.aspect = viewW / viewH; baseFov = viewW < viewH ? 78 : 62; camera.fov = baseFov; camera.updateProjectionMatrix();
  }
  function fit() { if (canvas.clientWidth !== viewW || canvas.clientHeight !== viewH) { resize(); if (onFit) onFit(); } }
  for (const ev of ['resize', 'orientationchange']) window.addEventListener(ev, () => { fit(); setTimeout(fit, 150); setTimeout(fit, 500); });
  resize();

  const HALF = 240;   // the map is a 480 m square
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---------- terrain ----------
  // Rolling hills everywhere except the places that must stay level: sectors, helipads, the airstrip and the centre.
  const SECT = [{ x: 0, z: -160 }, { x: -30, z: -80 }, { x: 0, z: 0 }, { x: 30, z: 80 }, { x: 0, z: 160 }];
  const PADS = [[48, -48], [-45, -185], [60, -175], [-45, 185]], RUN = { x: 212, z0: -196, z1: 196 };
  const VILLAGES = [[-70, -100], [80, -50], [-90, 40], [70, 130], [-40, 200], [130, 60], [-150, -30], [150, -150], [-160, 150], [50, -200], [-190, -170], [190, 170], [-200, 60], [200, -30]];
  const ROADS = [
    [[0, -236], [0, -160], [-30, -80], [0, 0], [30, 80], [0, 160], [0, 236]],
    [[-236, 0], [-100, 20], [0, 0], [100, -20], [192, -20]],
    [[0, -160], [60, -160], [150, -150], [192, -170]],
    [[30, 80], [70, 130], [190, 170]],
    [[-30, -80], [-70, -100], [-150, -30], [-200, 60]],
  ];
  const FLAT = [[0, 0, 36, 64], ...SECT.map(s => [s.x, s.z, 18, 38]), ...PADS.map(p => [p[0], p[1], 11, 26])];
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function rawH(x, z) {
    let m = 1;
    for (const f of FLAT) { m *= sstep(f[2], f[3], Math.hypot(x - f[0], z - f[1])); if (!m) return 0; }
    m *= sstep(4, 26, Math.hypot(Math.max(RUN.x - 32 - x, 0, x - RUN.x - 12), Math.max(RUN.z0 - z, 0, z - RUN.z1)));
    return m * (3.0 * Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027 - 0.6) + 2.0 * Math.sin(x * 0.058 - z * 0.049 + 2.1) + 1.3 * Math.cos(x * 0.013 + z * 0.071) + 0.5 * Math.sin(x * 0.13) * Math.sin(z * 0.11));
  }
  const GN = 200, GS = 8, G0 = -GN * GS / 2, GW = GN + 1, HG = new Float32Array(GW * GW);
  for (let iz = 0; iz < GW; iz++) for (let ix = 0; ix < GW; ix++) {
    const x = G0 + ix * GS, z = G0 + iz * GS; let h = rawH(x, z);
    for (const v of VILLAGES) { const d = Math.hypot(x - v[0], z - v[1]); if (d < 54) { const t = sstep(36, 54, d); h = rawH(v[0], v[1]) * (1 - t) + h * t; } }   // each village sits on a level shelf
    HG[iz * GW + ix] = h;
  }
  let mission=null;
  function H(x, z) { if (mission) return 0;   // ground height, exact on the triangles that are drawn
    const fx = (x - G0) / GS, fz = (z - G0) / GS, ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 0 || iz < 0 || ix >= GN || iz >= GN) return 0;
    const u = fx - ix, v = fz - iz, i = iz * GW + ix, a = HG[i], d = HG[i + 1], b = HG[i + GW], c = HG[i + GW + 1];
    return u + v <= 1 ? a + u * (d - a) + v * (b - a) : c + (1 - u) * (b - c) + (1 - v) * (d - c);
  }
  {
    const pos = new Float32Array(GW * GW * 3), col = new Float32Array(GW * GW * 3), idx = [];
    for (let iz = 0; iz < GW; iz++) for (let ix = 0; ix < GW; ix++) {
      const i = iz * GW + ix, h = HG[i], n = 0.9 + rnd() * 0.16, g = Math.max(0, Math.min(0.7, (1.2 - h) / 5));   // hollows are greener, crests paler
      pos[i * 3] = G0 + ix * GS; pos[i * 3 + 1] = h; pos[i * 3 + 2] = G0 + iz * GS;
      col[i * 3] = (0.71 - 0.2 * g + Math.max(0, h) * 0.012) * n; col[i * 3 + 1] = (0.64 - 0.06 * g + Math.max(0, h) * 0.012) * n; col[i * 3 + 2] = (0.455 - 0.13 * g) * n;
      if (ix < GN && iz < GN) idx.push(i, i + GW, i + 1, i + GW, i + GW + 1, i + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); ground.receiveShadow = true; scene.add(ground);
  }
  function roadDist(x, z) {
    let best = 1e9;
    for (const r of ROADS) for (let i = 0; i + 1 < r.length; i++) {
      const ax = r[i][0], az = r[i][1], bx = r[i + 1][0] - ax, bz = r[i + 1][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
      best = Math.min(best, Math.hypot(x - ax - bx * t, z - az - bz * t));
    }
    return best;
  }
  {   // dirt roads: ribbons laid on the ground
    const mat = new THREE.MeshLambertMaterial({ color: 0x8a7753, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (const r of ROADS) {
      const P = [], I = [];
      for (let i = 0; i + 1 < r.length; i++) {
        const ax = r[i][0], az = r[i][1], bx = r[i + 1][0], bz = r[i + 1][1], len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len * 3.4, nz = (bx - ax) / len * 3.4, n = Math.ceil(len / 2);
        for (let k = 0; k <= n; k++) {
          const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, b = P.length / 3;
          P.push(x + nx, H(x + nx, z + nz) + 0.1, z + nz, x - nx, H(x - nx, z - nz) + 0.1, z - nz);
          if (k < n) I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m);
    }
  }

  // ---------- world props and colliders ----------
  // Drivable machines. R = collision radius, h = height, cam = [camera height, camera distance], armor = share of damage that reaches the player.
  const VEH = {
    vehicle_tactical_4x4: { kind: 'car', name: '4x4 tactique', R: 1.7, h: 2.0, cam: [3.4, 9], armor: 0.45, hp: 450, seats: 4, seat: [0, 0.78, -0.2] },
    vehicle_battle_tank: { kind: 'tank', name: 'Char', R: 2.6, h: 2.1, cam: [4.6, 12], armor: 0.12, hp: 1600, seats: 0, seat: [0.45, 0.8, -0.6] },
    vehicle_attack_helicopter: { kind: 'heli', name: 'Hélicoptère', R: 2.6, h: 3.2, cam: [5.2, 16], armor: 0.5, hp: 550, seats: 4 },
    vehicle_strike_plane: { kind: 'plane', name: 'Avion', R: 3.2, h: 3.2, cam: [5.6, 18], armor: 0.5, hp: 450, seats: 0 },
  };
  const vehicles = [];
  const obstacles = [], barrels = [];
  function place(name, x, z, quarter, size) {
    const gy = H(x, z), o = make(name); o.position.set(x, gy - 0.04, z); o.rotation.y = quarter * Math.PI / 2; scene.add(o);
    const b = MODELS[name].box;
    let sx = size ? size[0] : b.max.x - b.min.x, sz = size ? size[1] : b.max.z - b.min.z;
    if (quarter % 2) { const t = sx; sx = sz; sz = t; }
    const ob = { min: [x - sx / 2, gy, z - sz / 2], max: [x + sx / 2, gy + (size ? size[2] : b.max.y), z + sz / 2], obj: o };
    obstacles.push(ob);
    if (VEH[name]) { o.rotation.order = 'YXZ'; vehicles.push({ D: VEH[name], hp: VEH[name].hp, obj: o, ob, yaw: o.rotation.y, home: [x, z, o.rotation.y], speed: 0, vx: 0, vz: 0, pitch: 0 }); }
    return ob;
  }
  const LAYOUT = [
    ['prop_bunker', 0, 26, 2], ['prop_bunker', -38, -30, 1], ['prop_bunker', 44, -8, 3],
    ['vehicle_battle_tank', -22, 14, 1, [3.5, 7.2, 2.1]], ['vehicle_tactical_4x4', 16, -16, 0, [2.2, 4.9, 2.0]],
    ['vehicle_tactical_4x4', -50, 34, 1, [2.2, 4.9, 2.0]], ['vehicle_battle_tank', 52, 40, 0, [3.5, 7.2, 2.1]],
    ['prop_sandbag_wall', 0, 7, 0], ['prop_sandbag_wall', 2.6, 7, 0], ['prop_sandbag_wall', -2.6, 7, 0],
    ['prop_sandbag_wall', -7, 0, 1], ['prop_sandbag_wall', 7, 0, 1], ['prop_sandbag_wall', 0, -7, 0], ['prop_sandbag_wall', 2.6, -7, 0],
    ['prop_sandbag_wall', -18, -18, 0], ['prop_sandbag_wall', 24, 12, 1], ['prop_sandbag_wall', -30, 4, 1], ['prop_sandbag_wall', 30, -30, 0],
    ['prop_concrete_barrier', 12, 4, 1], ['prop_concrete_barrier', 12, 6.3, 1], ['prop_concrete_barrier', -12, -6, 1],
    ['prop_concrete_barrier', -4, -20, 0], ['prop_concrete_barrier', -1.7, -20, 0], ['prop_concrete_barrier', 34, 22, 0],
    ['prop_concrete_barrier', -34, 22, 0], ['prop_concrete_barrier', 8, 40, 0], ['prop_concrete_barrier', -44, -8, 1],
    ['prop_ammo_crate', 3, 3, 0], ['prop_ammo_crate', -4, 2.5, 1], ['prop_ammo_crate', 19, -12, 0], ['prop_ammo_crate', -24, 20, 1],
    ['prop_ammo_crate', 40, 0, 0], ['prop_ammo_crate', -36, -22, 0],
  ];
  for (const l of LAYOUT) place(...l);
  for (const [x, z] of [[9, -9], [9.8, -9.5], [-14, 9], [22, 24], [-26, -10], [-27, -10.6], [36, -18], [-8, 34], [48, 18], [-48, 6], [14, -34], [-16, -40]]) {
    const ob = place('prop_oil_barrel', x, z, 0); ob.barrel = { hp: 40, x, z, ob }; barrels.push(ob.barrel);
  }
  // helipads and the airstrip (east edge), also kept clear
  const clear = (x, z, r) => Math.hypot(x, z) > 30 && SECT.every(s => Math.hypot(x - s.x, z - s.z) > r) && PADS.every(p => Math.hypot(x - p[0], z - p[1]) > 13)
    && !(x > RUN.x - 32 && x < RUN.x + 16 && z > RUN.z0 - 8 && z < RUN.z1 + 8) && roadDist(x, z) > 7;
  {
    const tar = new THREE.MeshLambertMaterial({ color: 0x4b4a46 }), paint = new THREE.MeshBasicMaterial({ color: 0xe3b23c });
    const flat = (geo, mat, x, z, y) => { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); };
    for (const [x, z] of PADS) {
      flat(new THREE.CircleGeometry(7.5, 24), tar, x, z, 0.03); flat(new THREE.RingGeometry(6.2, 6.6, 32), paint, x, z, 0.04);
      place('vehicle_attack_helicopter', x, z, 0, [5, 5, 3.2]);
    }
    flat(new THREE.PlaneGeometry(18, RUN.z1 - RUN.z0), tar, RUN.x, 0, 0.03); flat(new THREE.PlaneGeometry(24, 30), tar, RUN.x - 20, RUN.z0 + 15, 0.03);
    for (let z = RUN.z0 + 12; z < RUN.z1; z += 24) flat(new THREE.PlaneGeometry(0.5, 10), paint, RUN.x, z, 0.04);
    place('vehicle_strike_plane', RUN.x, RUN.z0 + 12, 0, [6.4, 6.4, 3.2]); place('vehicle_strike_plane', RUN.x - 20, RUN.z0 + 14, 0, [6.4, 6.4, 3.2]);
  }
  for (const l of [
    ['prop_bunker', -90, -120, 0], ['prop_bunker', 100, 90, 2], ['prop_bunker', -120, 100, 1], ['prop_bunker', 130, -60, 3],
    ['prop_bunker', 18, -196, 0], ['prop_bunker', -18, 196, 2], ['prop_bunker', -50, -72, 1], ['prop_bunker', 52, 72, 3],
    ['vehicle_battle_tank', 80, -150, 0, [3.5, 7.2, 2.1]], ['vehicle_battle_tank', -100, 160, 1, [3.5, 7.2, 2.1]], ['vehicle_battle_tank', -170, -80, 0, [3.5, 7.2, 2.1]],
    ['vehicle_battle_tank', 24, -140, 1, [3.5, 7.2, 2.1]], ['vehicle_battle_tank', -24, 142, 1, [3.5, 7.2, 2.1]],
    ['vehicle_tactical_4x4', 150, 20, 1, [2.2, 4.9, 2.0]], ['vehicle_tactical_4x4', -60, -170, 0, [2.2, 4.9, 2.0]], ['vehicle_tactical_4x4', 40, 190, 1, [2.2, 4.9, 2.0]],
    ['vehicle_tactical_4x4', -16, -98, 0, [2.2, 4.9, 2.0]], ['vehicle_tactical_4x4', 44, 98, 0, [2.2, 4.9, 2.0]],
  ]) place(...l);
  // cover inside each sector ring
  for (const s of SECT) if (s.z !== 0) for (const [dx, dz, q, n] of [[0, 6, 0, 'prop_sandbag_wall'], [0, -6, 0, 'prop_sandbag_wall'], [7, 0, 1, 'prop_concrete_barrier'], [-7, 0, 1, 'prop_concrete_barrier'], [4, 3, 0, 'prop_ammo_crate']]) place(n, s.x + dx, s.z + dz, q);
  for (let i = 0; i < 150; i++) {   // scattered cover across the whole map
    const x = (rnd() - .5) * 2 * (HALF - 8), z = (rnd() - .5) * 2 * (HALF - 8);
    if (!clear(x, z, 14)) continue;
    const ob = place(['prop_sandbag_wall', 'prop_concrete_barrier', 'prop_ammo_crate', 'prop_oil_barrel'][i % 4], x, z, i % 2);
    if (i % 4 === 3) { ob.barrel = { hp: 40, x, z, ob }; barrels.push(ob.barrel); }
  }
  // villages: plain block houses with a roof slab, door and windows
  const wallMat = [0xcbb98f, 0xb9a27a, 0xd8cdb0, 0xa89472].map(c => new THREE.MeshLambertMaterial({ color: c }));
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x7d6f55 }), darkMat = new THREE.MeshLambertMaterial({ color: 0x2c2a26 });
  function house(x, z, w, d, h, k) {
    const gy = H(x, z), g = new THREE.Group(); g.position.set(x, gy, z);
    const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; g.add(m); };
    const wall = (bw, bh, bd, px, py, pz, air) => {   // a visible wall with its own collider; "air" pieces block shots but not feet
      add(new THREE.BoxGeometry(bw, bh, bd), wallMat[k % 4], px, py, pz);
      obstacles.push({ min: [x + px - bw / 2, gy + py - bh / 2, z + pz - bd / 2], max: [x + px + bw / 2, gy + py + bh / 2, z + pz + bd / 2], obj: g, air: !!air });
    };
    add(new THREE.BoxGeometry(w + 0.5, 0.3, d + 0.5), roofMat, 0, h + 0.15, 0);
    add(new THREE.BoxGeometry(w, 1.6, d), wallMat[k % 4], 0, -0.81, 0);   // footing, so no gap shows on a slope
    if (k % 2) {   // closed house
      wall(w, h, d, 0, h / 2, 0); add(new THREE.BoxGeometry(1.1, 2.1, 0.12), darkMat, w * 0.2, 1.05, d / 2);
      for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(0.12, 1.0, 1.2), darkMat, sx * w / 2, h * 0.6, 0); add(new THREE.BoxGeometry(1.2, 1.0, 0.12), darkMat, sx * w * 0.25, h * 0.6, -d / 2); }
    } else {       // open house: four walls, a doorway facing +Z, a floor and a roof you can shelter under
      const t = 0.3, door = 1.7, sw = (w - door) / 2;
      wall(w, h, t, 0, h / 2, -d / 2 + t / 2);
      for (const sx of [-1, 1]) { wall(t, h, d, sx * (w / 2 - t / 2), h / 2, 0); wall(sw, h, t, sx * (door / 2 + sw / 2), h / 2, d / 2 - t / 2); }
      wall(door, h - 2.3, t, 0, 2.3 + (h - 2.3) / 2, d / 2 - t / 2, true);
      add(new THREE.BoxGeometry(w - 0.4, 0.06, d - 0.4), roofMat, 0, 0.03, 0);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.34, 1.0, 1.2), darkMat, sx * (w / 2 - t / 2), h * 0.6, -d * 0.15);
      obstacles.push({ min: [x - w / 2, gy + h, z - d / 2], max: [x + w / 2, gy + h + 0.3, z + d / 2], obj: g, air: true });
    }
    scene.add(g);
  }
  for (const [vx, vz] of VILLAGES) {
    for (let i = 0; i < 6; i++) {
      const x = vx + (i % 3 - 1) * 17 + (rnd() - .5) * 5, z = vz + (i < 3 ? -9 : 9) + (rnd() - .5) * 5;
      if (clear(x, z, 20) && Math.abs(x) < HALF - 8 && Math.abs(z) < HALF - 8) house(x, z, 7 + rnd() * 5, 6 + rnd() * 4, 3.2 + (rnd() < 0.3 ? 3 : 0) + rnd(), i);
    }
  }
  const rockGeo = new THREE.IcosahedronGeometry(1, 0), rockMat = new THREE.MeshLambertMaterial({ color: 0x8f8468 });
  for (let i = 0; i < 170; i++) {
    const x = (rnd() - .5) * 2 * (HALF - 4), z = (rnd() - .5) * 2 * (HALF - 4), s = 0.9 + rnd() * 2.8;
    if (!clear(x, z, 14)) continue;
    const gy = H(x, z), m = new THREE.Mesh(rockGeo, rockMat); m.scale.set(s * (0.8 + rnd() * 0.6), s * 0.7, s * (0.8 + rnd() * 0.6)); m.position.set(x, gy + s * 0.25, z); m.rotation.y = rnd() * 6;
    m.castShadow = m.receiveShadow = true; scene.add(m);
    obstacles.push({ min: [x - s * 0.75, gy, z - s * 0.75], max: [x + s * 0.75, gy + s * 0.9, z + s * 0.75], obj: m });
  }
  {   // vegetation: trees (their trunks block movement and shots) and scrub (decoration only)
    const TR = [], BU = [], M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 900 && TR.length < 380; i++) {
      const x = (rnd() - .5) * 2 * (HALF - 3), z = (rnd() - .5) * 2 * (HALF - 3);
      if (Math.sin(x * 0.021 + 2) + Math.cos(z * 0.026 - 1) + Math.sin((x + z) * 0.015) < 0.35 || !clear(x, z, 16)) continue;   // trees grow in groves
      TR.push([x, z, 0.8 + rnd() * 0.7, rnd() * 6]);
    }
    for (let i = 0; i < 1500 && BU.length < 700; i++) {
      const x = (rnd() - .5) * 2.4 * HALF, z = (rnd() - .5) * 2.4 * HALF;
      if (Math.hypot(x, z) > 12 && roadDist(x, z) > 4.5 && SECT.every(s => Math.hypot(x - s.x, z - s.z) > 6)) BU.push([x, z, 0.35 + rnd() * 0.7, rnd() * 6]);
    }
    const inst = (geo, color, list, fn) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color }), list.length);
      list.forEach((t, i) => { fn(t); M4.compose(V3, Q.setFromAxisAngle(UP, t[3]), S); m.setMatrixAt(i, M4); });
      m.castShadow = true; m.receiveShadow = true; scene.add(m);
    };
    inst(new THREE.CylinderGeometry(0.16, 0.3, 3.4, 5), 0x5e4a33, TR, t => { V3.set(t[0], H(t[0], t[1]) + 1.7 * t[2], t[1]); S.set(t[2], t[2], t[2]); });
    inst(new THREE.IcosahedronGeometry(1.9, 0), 0x55683a, TR, t => { V3.set(t[0], H(t[0], t[1]) + 4.1 * t[2], t[1]); S.set(t[2], t[2] * 0.62, t[2]); });
    inst(new THREE.IcosahedronGeometry(1.2, 0), 0x687a44, TR, t => { V3.set(t[0] + 0.9 * t[2], H(t[0], t[1]) + 3.3 * t[2], t[1] - 0.5 * t[2]); S.set(t[2], t[2] * 0.6, t[2]); });
    inst(new THREE.IcosahedronGeometry(1, 0), 0x77803f, BU, t => { V3.set(t[0], H(t[0], t[1]) + t[2] * 0.3, t[1]); S.set(t[2] * 1.3, t[2] * 0.7, t[2] * 1.3); });
    for (const t of TR) { const gy = H(t[0], t[1]); obstacles.push({ min: [t[0] - 0.32, gy, t[1] - 0.32], max: [t[0] + 0.32, gy + 3.6 * t[2], t[1] + 0.32] }); }
  }

  const world=scene.children.filter(o=>!o.isLight && o!==sun.target);
  function rayBox(o, d, mn, mx) {
    let t0 = 0, t1 = Infinity;
    for (let a = 0; a < 3; a++) {
      const oo = a === 0 ? o.x : a === 1 ? o.y : o.z, dd = a === 0 ? d.x : a === 1 ? d.y : d.z;
      if (Math.abs(dd) < 1e-8) { if (oo < mn[a] || oo > mx[a]) return Infinity; continue; }
      let a0 = (mn[a] - oo) / dd, a1 = (mx[a] - oo) / dd;
      if (a0 > a1) { const t = a0; a0 = a1; a1 = t; }
      if (a0 > t0) t0 = a0; if (a1 < t1) t1 = a1;
      if (t0 > t1) return Infinity;
    }
    return t0;
  }
  function collide(p, r, skip, lim) {   // push a circle out of the obstacle boxes (flying machines do not block the ground)
    lim = lim || HALF;
    for (const o of obstacles) {
      if (o === skip || o.air) continue;
      const cx = Math.max(o.min[0], Math.min(p.x, o.max[0])), cz = Math.max(o.min[2], Math.min(p.z, o.max[2]));
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
      else {   // centre inside the box: leave through the nearest side
        const l = p.x - o.min[0], rr = o.max[0] - p.x, b = p.z - o.min[2], f = o.max[2] - p.z, m = Math.min(l, rr, b, f);
        if (m === l) p.x = o.min[0] - r; else if (m === rr) p.x = o.max[0] + r; else if (m === b) p.z = o.min[2] - r; else p.z = o.max[2] + r;
      }
    }
    p.x = Math.max(-lim, Math.min(lim, p.x)); p.z = Math.max(-lim, Math.min(lim, p.z));
  }
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _g = new THREE.Vector3();
  function lineOfSight(a, b) {
    _o.copy(a); _d.subVectors(b, a); const len = _d.length(); _d.divideScalar(len);
    for (let k = 1; k < 6; k++) { const t = k / 6; if (H(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > a.y + (b.y - a.y) * t) return false; }   // a hill in the way
    for (const o of obstacles) if (rayBox(_o, _d, o.min, o.max) < len) return false;
    return true;
  }

  // ---------- soldiers ----------
  function setGun(s, model) {   // swap the weapon a soldier carries; the launcher rides on the shoulder
    if (s.gun) s.remove(s.gun);
    const L = model === 'weapon_rocket_launcher', gun = make(model); gun.position.set(L ? -0.2 : -0.13, L ? 1.5 : 1.27, L ? 0.05 : 0.30); s.add(gun); s.gun = gun;
  }
  function soldier(model, weapon) {
    const s = make(model); setGun(s, weapon);
    for (const [n, sg] of [['armL', 1], ['armR', -1]]) {
      const a = s.parts[n]; a.rotation.order = 'YXZ'; a.rotation.x = -Math.PI / 2 + 0.12; a.rotation.y = sg > 0 ? -1.0 : 0.32;
    }
    s.phase = 0;
    return s;
  }
  function animate(s, speed, dt) {
    s.phase += dt * (4 + speed * 1.6);
    const sw = speed > 0.2 ? Math.sin(s.phase) * Math.min(0.75, 0.25 + speed * 0.09) : 0;
    s.parts.legL.rotation.x += (sw - s.parts.legL.rotation.x) * Math.min(1, dt * 14);
    s.parts.legR.rotation.x += (-sw - s.parts.legR.rotation.x) * Math.min(1, dt * 14);
    s.parts.body.position.y = speed > 0.2 ? Math.abs(Math.cos(s.phase)) * 0.03 : 0;
  }

  const player = { obj: soldier('soldier_player', 'weapon_assault_rifle'), pos: new THREE.Vector3(0, 0, 0), yaw: 0, pitch: 0.05 };
  scene.add(player.obj);
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: 0xffd96a }));
  flash.position.set(0, 0.04, 0.72); flash.visible = false; player.obj.gun.add(flash);

  // ---------- effects ----------
  const tracers = [], blasts = [], grenades = [];
  const tracerMat = new THREE.LineBasicMaterial({ color: 0xfff0a0 }), tracerMatE = new THREE.LineBasicMaterial({ color: 0xff7a5a });
  function tracer(a, b, enemy) {
    const g = new THREE.BufferGeometry().setFromPoints([a, b]);
    const l = new THREE.Line(g, enemy ? tracerMatE : tracerMat); l.life = 0.06; scene.add(l); tracers.push(l);
  }
  function blast(p, size) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true }));
    m.position.copy(p); m.size = size; m.life = 0; scene.add(m); blasts.push(m);
  }
  // Everything is synthesised with Web Audio: no sound files. master = effects, musicG = music.
  let actx = null, master = null, musicG = null, noiseBuf = null, eng = null, nextBar = 0, barN = 0;
  const SND = { shot: [2600, 0.11, 0.28], eshot: [1500, 0.09, 0.12], boom: [380, 0.9, 0.9], step: [260, 0.07, 0.09], click: [3800, 0.03, 0.06] };   // [low-pass Hz, seconds, gain]
  function audioInit() {   // must be called from a click or tap
    if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain(); master.connect(actx.destination); musicG = actx.createGain(); musicG.connect(actx.destination);
      noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      // engine drone (sawtooth) and a noise bed chopped by a slow square wave for rotors
      const o = actx.createOscillator(); o.type = 'sawtooth'; const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; const og = actx.createGain(); og.gain.value = 0;
      o.connect(f); f.connect(og); og.connect(master); o.start();
      const n = actx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const nf = actx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 220; nf.Q.value = 0.8;
      const chop = actx.createGain(), ng = actx.createGain(); ng.gain.value = 0; const lfo = actx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 11; const lg = actx.createGain(); lg.gain.value = 0;
      lfo.connect(lg); lg.connect(chop.gain); n.connect(nf); nf.connect(chop); chop.connect(ng); ng.connect(master); n.start(); lfo.start();
      eng = { o, og, nf, ng, lfo, lg }; setVolumes(); setInterval(musicTick, 200);
    } catch (e) { actx = null; }
  }
  function setVolumes() { if (actx) { master.gain.value = OPT.vol; musicG.gain.value = OPT.mus * 0.6; } }
  function sound(kind, w) {
    if (!actx) return;
    try {
      const p = (w && w.snd) || SND[kind] || SND.shot, t = actx.currentTime;
      const src = actx.createBufferSource(); src.buffer = noiseBuf;
      const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p[0];
      const gn = actx.createGain(); gn.gain.setValueAtTime(p[2], t); gn.gain.exponentialRampToValueAtTime(0.001, t + p[1]);
      src.connect(f); f.connect(gn); gn.connect(master); src.start(t, Math.random() * 1.5, p[1] + 0.03);
    } catch (e) { /* audio is optional */ }
  }
  function tone(freq, dur, vol, type, when, dest, slide) {
    if (!actx) return;
    try {
      const t = when || actx.currentTime, o = actx.createOscillator(), gn = actx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 4)); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(gn); gn.connect(dest || master); o.start(t); o.stop(t + dur + 0.05);
    } catch (e) { }
  }
  function loopsUpdate() {   // engines and rotors: the player's machine, or the nearest crewed one
    if (!eng) return;
    let k = null, sp = 0, vol = 1;
    if (G.running && veh) { k = veh.D.kind; sp = Math.abs(veh.speed); }
    else if (G.running) for (const u of units) if (u.alive && u.T.veh) { const d = u.pos.distanceTo(player.pos); if (d < 95 && (1 - d / 95) * 0.7 > (k ? vol : 0)) { k = u.T.veh; sp = u.T.speed * 0.6; vol = (1 - d / 95) * 0.7; } }
    let og = 0, of = 50, ng = 0, nfq = 220, chop = 0, rate = 11;
    if (k === 'car') { og = 0.09; of = 48 + sp * 4.5; }
    else if (k === 'tank') { og = 0.13; of = 30 + sp * 3; ng = 0.05; nfq = 120; }
    else if (k === 'heli') { ng = 0.34; nfq = 240; chop = 0.75; rate = 12; og = 0.03; of = 160; }
    else if (k === 'plane') { ng = 0.3; nfq = 500 + sp * 12; og = 0.05; of = 90 + sp * 2; }
    const t = actx.currentTime;
    eng.og.gain.setTargetAtTime(og * vol, t, 0.12); eng.o.frequency.setTargetAtTime(of, t, 0.12); eng.ng.gain.setTargetAtTime(ng * vol, t, 0.12);
    eng.nf.frequency.setTargetAtTime(nfq, t, 0.12); eng.lg.gain.setTargetAtTime(chop, t, 0.12); eng.lfo.frequency.setTargetAtTime(rate, t, 0.12);
  }
  const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
  function musicTick() {   // a slow four-chord march, scheduled one bar ahead; drums join in during a game
    if (!actx || OPT.mus <= 0 || actx.state !== 'running') return;
    const now = actx.currentTime; if (nextBar < now) nextBar = now + 0.1; if (nextBar > now + 0.6) return;
    const t = nextBar, B = 4.8, bar = barN % 4;
    for (const n of [[38, 45, 50, 53], [34, 41, 46, 50], [36, 43, 48, 52], [33, 40, 45, 49]][bar]) {   // Dm, Bb, C, A
      const o = actx.createOscillator(), f = actx.createBiquadFilter(), gn = actx.createGain(); o.type = 'sawtooth'; o.frequency.value = NOTE(n) * (1 + (n % 3 - 1) * 0.003);
      f.type = 'lowpass'; f.frequency.value = 420; gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(0.07, t + 1.2); gn.gain.linearRampToValueAtTime(0.0001, t + B + 0.4);
      o.connect(f); f.connect(gn); gn.connect(musicG); o.start(t); o.stop(t + B + 0.5);
    }
    for (const b of G.running ? [0, 1.5, 2, 3.5] : [0, 2]) tone(95, 0.45, 0.5, 'sine', t + b * B / 4, musicG, 38);
    if (G.running) for (const b of [1, 3, 3.25]) {
      const src = actx.createBufferSource(), f = actx.createBiquadFilter(), gn = actx.createGain(), tt = t + b * B / 4; src.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = 1900;
      gn.gain.setValueAtTime(0.1, tt); gn.gain.exponentialRampToValueAtTime(0.001, tt + 0.12); src.connect(f); f.connect(gn); gn.connect(musicG); src.start(tt, Math.random(), 0.15);
    }
    if (barN % 8 >= 4) [[62, 65], [62, 58], [60, 64], [57, 61]][bar].forEach((n, i) => tone(NOTE(n), B / 2 - 0.1, 0.06, 'triangle', t + i * B / 2, musicG));
    nextBar += B; barN++;
  }
  function say(text) {   // radio voice for announcements, where the browser can speak
    if (!OPT.voice) return;
    try { const u = new SpeechSynthesisUtterance(text.toLowerCase()); u.lang = 'fr-FR'; u.rate = 1.08; u.pitch = 0.8; u.volume = OPT.vol; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { }
  }

  // ---------- game state ----------
  // Two modes: 'surv' (waves hunt the player) and 'front' (two teams fight over five sectors; the player leads a squad).
  // Every AI soldier is a "unit" with a team: 0 = allies, 1 = enemies. P stands in for the player as a target.
  const TYPES = {
    rifle: { model: 'soldier_enemy_rifleman', weapon: 'weapon_smg', hp: 100, speed: 3.4, dmg: 7, rate: 0.55, range: 34, w: 0.32, score: 100 },
    heavy: { model: 'soldier_enemy_heavy', weapon: 'weapon_assault_rifle', hp: 260, speed: 2.2, dmg: 11, rate: 0.4, range: 30, w: 0.40, score: 300 },
    ally: { model: 'soldier_player', weapon: 'weapon_assault_rifle', hp: 110, speed: 3.5, dmg: 7, rate: 0.5, range: 34, w: 0.32, score: 0 },
    // AI-crewed machines. bullet / boom = share of bullet and blast damage they take; fly = cruising height.
    vcar: { veh: 'car', model: 'vehicle_tactical_4x4', hp: 350, speed: 9, dmg: 6, rate: 0.16, range: 46, w: 1.3, hh: 2.2, rad: 2.0, turn: 1.6, bullet: 0.35, boom: 1.5, score: 300 },
    vtank: { veh: 'tank', model: 'vehicle_battle_tank', hp: 900, speed: 5, dmg: 110, rate: 3.6, range: 62, w: 1.9, hh: 2.3, rad: 2.8, turn: 0.8, bullet: 0.05, boom: 1.6, score: 500 },
    vheli: { veh: 'heli', model: 'vehicle_attack_helicopter', hp: 450, speed: 15, dmg: 6, rate: 0.2, range: 76, w: 1.7, hh: 3.1, rad: 3, turn: 1.5, bullet: 0.5, boom: 2, fly: 24, score: 600 },
    rpg: { model: 'soldier_enemy_rifleman', weapon: 'weapon_rocket_launcher', hp: 100, speed: 3.2, dmg: 7, rate: 0.9, range: 42, w: 0.32, score: 150, rpg: true },
    arpg: { model: 'soldier_player', weapon: 'weapon_rocket_launcher', hp: 110, speed: 3.4, dmg: 7, rate: 0.9, range: 42, w: 0.32, score: 0, rpg: true },
    vplane: { veh: 'plane', model: 'vehicle_strike_plane', hp: 400, speed: 42, dmg: 7, rate: 0.14, range: 95, w: 2.4, hh: 3.2, rad: 3.5, turn: 0.55, bullet: 0.5, boom: 2, fly: 46, score: 800 },
    squad: { model: 'soldier_player', weapon: 'weapon_assault_rifle', hp: 150, speed: 4.6, dmg: 8, rate: 0.45, range: 36, w: 0.32, score: 0 },
  };
  const SNAME = 'ABCDE', SRAD = 12, SQUAD_NAMES = ['Renard', 'Loup', 'Faucon', 'Ours'];
  const ORDERS = { follow: 'suivre', hold: 'tenir', attack: 'assaut' };
  let MODE = 'surv', units = [], queue = [], spawnT = 0, waveT = 0, order = 'follow', tickets = [80, 80], front = { a: 2, b: 2 };
  let best = 0;
  try { best = +(localStorage.getItem('wh_best') || 0); } catch (e) { }
  if (hot && hot.data && hot.data.best > best) best = hot.data.best;
  // Player weapons. adsSpread = spread when aiming; zoom = field of view when aiming; snd = [low-pass Hz, seconds, gain].
  const WEAP = [
    { id: 'rifle', name: 'Fusil d\'assaut', short: 'FUSIL', model: 'weapon_assault_rifle', dmg: 34, head: 90, rate: 0.1, mag: 30, res0: 120, max: 240, reload: 1.6, spread: 0.004, kick: 0.005, zoom: 42 },
    { id: 'smg', name: 'Pistolet-mitrailleur', short: 'PM', model: 'weapon_smg', dmg: 22, head: 55, rate: 0.065, mag: 35, res0: 140, max: 280, reload: 1.4, spread: 0.009, kick: 0.004, zoom: 46, snd: [3400, 0.08, 0.2] },
    { id: 'sniper', name: 'Fusil de précision', short: 'PRÉC.', model: 'weapon_sniper_rifle', dmg: 160, head: 420, rate: 1.1, mag: 5, res0: 20, max: 40, reload: 2.4, spread: 0.03, adsSpread: 0.0004, kick: 0.03, zoom: 13, snd: [1300, 0.35, 0.5] },
    { id: 'rpg', name: 'Lance-roquettes', short: 'ROQ.', model: 'weapon_rocket_launcher', rocket: true, rate: 0.5, mag: 1, res0: 5, max: 8, reload: 2.6, spread: 0.004, kick: 0.02, zoom: 42 },
    { id: 'pistol', name: 'Pistolet', short: 'PIST.', model: 'weapon_pistol', dmg: 40, head: 100, rate: 0.2, mag: 12, res0: Infinity, max: Infinity, reload: 1.1, spread: 0.006, kick: 0.012, zoom: 48, snd: [3000, 0.09, 0.24] },
  ];
  let wi = 0, ads = false, crouch = false, jumpY = 0, jumpV = 0, stepN = 0, camNow = 3.3, fovNow = 62;
  const cw = () => WEAP[wi];
  function resetWeapons() { for (const w of WEAP) { w.ammo = w.mag; w.res = w.res0; } }
  function resupply(full) {   // top up every weapon and the grenades
    for (const w of WEAP) { if (full) { w.ammo = w.mag; w.res = Math.max(w.res, w.res0); } else w.res = Math.min(w.max, w.res + Math.ceil(w.res0 * 0.75)); }
    G.nades = full ? Math.max(G.nades, 3) : Math.min(5, G.nades + 1);
  }
  resetWeapons();
  const G = { running: false, over: false, hp: 100, nades: 3, wave: 0, score: 0, reload: 0, cool: 0, sinceHit: 9, recoil: 0, started: false, down: 0 };
  Object.defineProperty(G, 'ammo', { get: () => cw().ammo, set: v => { cw().ammo = v; } });   // G.ammo and G.res always mean the weapon in hand
  Object.defineProperty(G, 'res', { get: () => cw().res, set: v => { cw().res = v; } });
  if (hot && hot.snapshot) hot.snapshot(() => ({ best }));
  const P = { isPlayer: true, team: 0, pos: player.pos, alive: true, h: 1.3, T: { w: 0.32 } };
  const OPT = { sens: 1, vol: 0.8, mus: 0.5, voice: true, quality: 'high', invert: false, diff: 1 };
  try { Object.assign(OPT, JSON.parse(localStorage.getItem('wh_opts') || '{}')); } catch (e) { }
  const DIFF = [{ acc: 0.7, dmg: 0.7 }, { acc: 1, dmg: 1 }, { acc: 1.3, dmg: 1.35 }];
  function applyOpts(save) {
    sun.castShadow = OPT.quality === 'high';
    renderer.setPixelRatio(OPT.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1); resize();
    $('oSens').value = Math.round(OPT.sens * 100); $('oVol').value = Math.round(OPT.vol * 100); $('oMus').value = Math.round(OPT.mus * 100); $('oInv').checked = !!OPT.invert; $('oVoice').checked = !!OPT.voice; setVolumes();
    for (const b of document.querySelectorAll('[data-q]')) b.classList.toggle('act', b.dataset.q === OPT.quality);
    for (const b of document.querySelectorAll('[data-diff]')) b.classList.toggle('act', +b.dataset.diff === OPT.diff);
    if (save) try { localStorage.setItem('wh_opts', JSON.stringify(OPT)); } catch (e) { }
  }
  const keys = {};
  let menuRoot = 'main', screenNow = 'main';
  function show(s) {
    if(s==='komgo')refreshCampaignMenu();screenNow = s; $('touch').classList.remove('on'); $('menu').style.display = 'flex';
    for (const el of document.querySelectorAll('.screen')) el.classList.toggle('on', el.dataset.s === s);
    $('menu').scrollTop = 0;
  }
  let firing = false, locked = false, playerSpeed = 0, touchMode = false, veh = null, sec = 0, camDist = 3.3;
  const stickV = { x: 0, z: 0 };

  // sector markers (front mode only)
  const COL = { ally: 0x6a7745, foe: 0xc23b2e, none: 0xece6d2, amber: 0xe3b23c };
  const sectorRoot = new THREE.Group(); sectorRoot.visible = false; scene.add(sectorRoot);
  SECT.forEach((s, i) => {
    s.c = 0; s.owner = -1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 7, 6), new THREE.MeshLambertMaterial({ color: 0x3a3e44 }));
    pole.position.set(s.x, 3.5, s.z);
    s.flag = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 0.05), new THREE.MeshLambertMaterial({ color: COL.none }));
    s.flag.position.set(s.x + 1.0, 6.3, s.z);
    s.ring = new THREE.Mesh(new THREE.RingGeometry(SRAD - 0.35, SRAD, 40), new THREE.MeshBasicMaterial({ color: COL.none, transparent: true, opacity: 0.75 }));
    s.ring.rotation.x = -Math.PI / 2; s.ring.position.set(s.x, 0.05, s.z);
    s.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 60, 8), new THREE.MeshBasicMaterial({ color: COL.amber, transparent: true, opacity: 0.22, depthWrite: false }));
    s.beam.position.set(s.x, 30, s.z);
    sectorRoot.add(pole, s.flag, s.ring, s.beam);
    const d = document.createElement('div'); d.textContent = SNAME[i]; d.appendChild(document.createElement('i')); $('sectors').appendChild(d); s.cell = d;
  });
  SQUAD_NAMES.forEach(n => {
    const r = document.createElement('div'); r.className = 'row'; r.innerHTML = '<span></span><b><i></i></b>'; r.firstChild.textContent = n; $('sqRows').appendChild(r);
  });
  function frontLine() {
    let a = 0; while (a < 5 && SECT[a].owner === 0) a++;
    let b = 4; while (b >= 0 && SECT[b].owner === 1) b--;
    front.a = a; front.b = b;
  }
  function paintSectors() {
    SECT.forEach((s, i) => {
      const col = s.owner === 0 ? COL.ally : s.owner === 1 ? COL.foe : COL.none;
      s.flag.material.color.setHex(col); s.ring.material.color.setHex(col);
      s.beam.visible = i === front.a || i === front.b;
      s.beam.material.color.setHex(i === front.a ? COL.amber : COL.foe);
      s.cell.className = (s.owner === 0 ? 'ally' : s.owner === 1 ? 'foe' : '') + (i === front.a ? ' obj' : '');
      const bar = s.cell.lastChild, live = i === front.a || i === front.b;
      bar.style.width = live ? Math.abs(s.c) * 100 + '%' : '0'; bar.className = s.c < 0 ? 'neg' : '';
    });
    const a = Math.min(4, front.a);
    $('objTxt').textContent = front.b < front.a && front.b >= 0 && SECT[front.b].c < 0.5 ? 'Défendre : secteur ' + SNAME[front.b] : 'Objectif : secteur ' + SNAME[a];
  }

  function banner(t, quiet) { if (!quiet) say(t); const b = $('banner'); b.textContent = t; b.style.opacity = 1; clearTimeout(banner.t); banner.t = setTimeout(() => b.style.opacity = 0, 2200); }
  // Salon privé : une seule connexion par navigateur, aucun identifiant persistant.
  let room = null;
  function leaveRoom() {
    const old = room; room = null;
    if (old) { clearInterval(old.keep); old.ws.close(); }
  }
  // Dedicated scene, cached between attempts. Restore the original world on exit.
  let island, partner, side, coopLobby=false, campaignLobby=false, campaignIsland=null, campaignRevision=-1, campaignKey='', campaignResume=false, campaignLastVehicle=-1;
  const onCampaign=()=>MODE==='campaign'||MODE==='campaign-coop';
  const networkCampaign=()=>MODE==='campaign-coop';
  const onMission=()=>MODE==='komgo'||MODE==='coop'||onCampaign();
  const checkpointKey='wh_komgo_campaign_v2';
  function savedCampaign(){
    try{return JSON.parse(localStorage.getItem(checkpointKey)||'null')}catch{return null}
  }
  function refreshCampaignMenu(){
    const save=savedCampaign(),resume=$('resumeCampaign');
    resume.hidden=!save||save.version!==2||!KomgoCampaign.chapters[save.chapter];resume.style.display=resume.hidden?'none':'';
    if(!resume.hidden)resume.querySelector('small').textContent=KomgoCampaign.chapters[save.chapter].name+' · objectif '+(save.stage+1);
    $('openCampaignCoop').disabled=!globalThis.WARLIKE_CAMPAIGN_WS;
  }
  function saveCampaign(){
    if(MODE!=='campaign')return;
    try{localStorage.setItem(checkpointKey,JSON.stringify(mission.checkpoint()));refreshCampaignMenu()}catch{}
  }
  function removeCampaignMap(){
    if(!campaignIsland)return;
    scene.remove(campaignIsland.root);
    campaignIsland.root.traverse(o=>{if(o.userData.campaignOwn){o.geometry?.dispose();o.material?.dispose()}});
    campaignIsland=null;
  }
  function buildCampaignMap(chapter){
    const c=KomgoCampaign.chapters[chapter],map=KomgoCampaign.layout(chapter);
    const root=new THREE.Group(),boxes=[],cube=new THREE.BoxGeometry(),mats=new Map(),owned=[];
    const groundColor={river:0x68884b,forest:0x597c47,town:0x7d8268,plateau:0x8e8761,dry:0xa69b68}[c.biome];
    function material(color){if(!mats.has(color))mats.set(color,new THREE.MeshLambertMaterial({color}));return mats.get(color)}
    function box(color,x,y,z,w,h,d){
      const o=new THREE.Mesh(cube,material(color));o.position.set(x,y,z);o.scale.set(w,h,d);o.receiveShadow=true;root.add(o);return o;
    }
    if(map.river){
      box(groundColor,0,-.55,-127.5,480,1.1,245);box(groundColor,0,-.55,127.5,480,1.1,245);
      box(0x298e9a,0,-.28,0,480,.2,10);box(0xa57948,0,.03,0,8.5,.1,12);
      for(const x of [-4.3,4.3])box(0x66442d,x,.6,0,.15,.65,12);
    }else box(groundColor,0,-.55,0,480,1.1,480);
    const route=[c.start,...c.route];
    for(let i=1;i<route.length;i++){
      const [x,z]=route[i-1],[a,b]=route[i],d=Math.hypot(a-x,b-z);
      const road=box(0xb8a27a,(x+a)/2,.016,(z+b)/2,6,.025,d);road.rotation.y=Math.atan2(a-x,b-z);
    }
    for(const {x,z} of map.huts){
      box(0xc59762,x,1.6,z,8,3.2,8);boxes.push({min:[x-4,0,z-4],max:[x+4,4,z+4]});
      for(const side of [-1,1])box(0x693f29,x+side*2.35,4,z,5.25,.25,9.5).rotation.z=-side*.39;
      box(0x543b28,x,1.14,z-4.02,1.55,2.28,.08);
    }
    for(const [x,z] of c.route){
      box(0x404c3b,x+9,.7,z+5,3,1.4,2);
      box(0x404c3b,x-9,.7,z-5,3,1.4,2);
      // Colored landmark to visually distinguish each objective.
      box(0x847b52,x+10,1.1,z-8,2,2.2,2);
    }
    let seed=chapter*1359+147;
    const random=()=>((seed=seed*16807%2147483647)/2147483647),dummy=new THREE.Object3D(),trunks=[],crowns=[];
    const sample=(list,x,y,z,w,h,d)=>{dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();list.push(dummy.matrix.clone())};
    for(let i=0;i<470;i++){
      const x=random()*450-225,z=random()*450-225,h=4+random()*5;
      if(map.river&&Math.abs(z)<12||map.huts.some(p=>Math.hypot(p.x-x,p.z-z)<9)||route.some(([a,b])=>Math.hypot(a-x,b-z)<27))continue;
      // Avoid trunks on the actual connecting roads.
      if(route.slice(1).some(([a,b],j)=>{const [u,v]=route[j],dx=a-u,dz=b-v,t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz)));return Math.hypot(x-u-t*dx,z-v-t*dz)<5}))continue;
      sample(trunks,x,h/2,z,.33,h,.33);sample(crowns,x,h,z,4.5,4,4.5);
    }
    for(const [list,geo,color] of [[trunks,new THREE.CylinderGeometry(.6,1,1,5),0x6c5135],[crowns,new THREE.IcosahedronGeometry(1,0),0x3e713e]]){
      const o=new THREE.InstancedMesh(geo,material(color),list.length);list.forEach((v,i)=>o.setMatrixAt(i,v));root.add(o);owned.push(geo);
    }
    const ring=new THREE.Mesh(new THREE.RingGeometry(8.7,9,48),new THREE.MeshBasicMaterial({color:0xffc442,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;
    const beacon=new THREE.Mesh(new THREE.OctahedronGeometry(.7),ring.material);
    const civilianMats=[];const civilians=map.villagers.map((_,i)=>{const mat=new THREE.MeshLambertMaterial({color:[0xbfb7a2,0x6799ab,0xd4a15b,0x9e8caf][i%4]});civilianMats.push(mat);const o=make('soldier_player',mat);o.phase=0;o.position.set(map.villagers[i].x,0,map.villagers[i].z);return o});
    const escorted=Array.from({length:3},(_,i)=>{const mat=new THREE.MeshLambertMaterial({color:0xf0af42});civilianMats.push(mat);const o=make('soldier_player',mat);o.phase=0;o.visible=false;return o});
    root.add(ring,beacon,...civilians,...escorted);scene.add(root);
    // Shared model meshes/materials are preserved; dispose only this level's new assets.
    return {root,chapter,boxes,ring,beacon,civilians,escorted,dispose:()=>{cube.dispose();owned.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());ring.geometry.dispose();ring.material.dispose();beacon.geometry.dispose();civilianMats.forEach(m=>m.dispose());}};
  }
  function campaignVehicle(){return onCampaign()&&mission?.vehicles?.[mission.players[side]?.vehicle]||null}
  function campaignNearVehicle(){
    if(!onCampaign()||!mission||campaignVehicle()||G.down>0)return null;
    return (mission.vehicles||[]).filter(v=>v.driver<0&&Math.hypot(v.x-player.pos.x,v.z-player.pos.z)<8).sort((a,b)=>Math.hypot(a.x-player.pos.x,a.z-player.pos.z)-Math.hypot(b.x-player.pos.x,b.z-player.pos.z))[0]||null;
  }
  function campaignVehicleName(v){return v.kind==='tank'?'Blindé':'4×4'}
  function syncCampaignVisuals(force=false){
    const changed=!campaignIsland||campaignIsland.chapter!==mission.chapter;
    if(changed){
      if(campaignIsland){campaignIsland.dispose();removeCampaignMap()}
      campaignIsland=buildCampaignMap(mission.chapter);
      campaignIsland.vehicles=(mission.vehicles||[]).map(v=>{
        const obj=make(v.kind==='tank'?'vehicle_battle_tank':'vehicle_tactical_4x4');obj.position.set(v.x,0,v.z);campaignIsland.root.add(obj);return obj
      });
      obstacles.splice(0,obstacles.length,...campaignIsland.boxes);
      scene.background.set(0xb4ccc4);scene.fog=new THREE.Fog(0xb4ccc4,65,215);
      const p=mission.players[side];player.pos.set(p.x,0,p.z);player.yaw=p.yaw;player.obj.position.copy(player.pos);
    }
    if(force||changed||campaignRevision!==mission.revision){
      for(const u of units)scene.remove(u.obj);units=[];partner=null;
      for(const g of mission.guards){const u=newUnit('rifle',1,g.x,g.z);u.pos.set(g.x,0,g.z)}
      if(room){const mate=mission.players[1-side];partner=newUnit('ally',0,mate.x,mate.z)}
      campaignIsland.allies=(mission.squad||[]).map(a=>{
        const u=newUnit('ally',0,a.x,a.z);u.pos.set(a.x,0,a.z);u.obj.position.copy(u.pos);u.obj.rotation.y=a.yaw;return u
      });
      campaignRevision=mission.revision;
    }
    const key=mission.chapter+':'+mission.stage;
    if(key!==campaignKey){campaignKey=key;banner(KomgoCampaign.chapters[mission.chapter].name+' · '+mission.order);saveCampaign()}
  }
  function enterCampaign(){
    island={base:obstacles.slice(),hidden:world.filter(o=>o.visible)};
    for(const o of island.hidden)o.visible=false;
    side=room?.side||0;campaignRevision=-1;campaignKey='';campaignLastVehicle=-1;
    mission=new KomgoCampaign(room?2:1,campaignResume?savedCampaign():null);campaignResume=false;
    G.nades=0;cw().res=Infinity;
    syncCampaignVisuals(true);missionTick(0);
  }
  function campaignTick(dt){
    if(MODE==='campaign'){
      if(!mission.move(0,{...player.pos,yaw:player.yaw,low:crouch,jump:jumpY},dt)){const p=mission.players[side];player.pos.x=p.x;player.pos.z=p.z;}
      mission.tick(dt);
    }else {const p=mission.players[side];if(p.vehicle!==campaignLastVehicle||Math.hypot(player.pos.x-p.x,player.pos.z-p.z)>3){player.pos.x=p.x;player.pos.z=p.z;campaignLastVehicle=p.vehicle}sendPosition()}
    syncCampaignVisuals();
    const p=mission.players[side],mate=mission.players[1-side],map=campaignIsland,t=KomgoCampaign.chapters[mission.chapter].route[mission.stage];
    map.ring.position.set(t[0],.17,t[1]);map.beacon.position.set(t[0],3.8+Math.sin(mission.time*3)*.25,t[1]);
    if(p.hp<G.hp)$('hurt').style.opacity=.65;
    $('hurt').style.opacity=Math.max(0,+$('hurt').style.opacity-dt);G.hp=p.hp;G.down=p.hp?0:1;player.obj.rotation.x=p.hp?0:-1.45;
    if(partner&&mate){
      const ox=partner.pos.x,oz=partner.pos.z;partner.pos.lerp(tmp.set(mate.x,mate.jump||0,mate.z),Math.min(1,dt*17));
      partner.obj.position.copy(partner.pos);partner.obj.rotation.y=mate.yaw;partner.obj.rotation.x=mate.hp?0:-1.45;partner.obj.visible=!(mate.vehicle>=0);
      animate(partner.obj,Math.hypot(partner.pos.x-ox,partner.pos.z-oz)/Math.max(dt,.001),dt);
    }
    (mission.vehicles||[]).forEach((v,i)=>{const o=map.vehicles[i];if(!o)return;o.position.set(v.x,0,v.z);o.rotation.y=v.yaw});
    (mission.squad||[]).forEach((a,i)=>{
      const u=map.allies[i];if(!u)return;
      u.alive=!!a.hp;u.aboard=!!a.aboard;u.hp=a.hp;u.obj.visible=!a.aboard;
      u.pos.set(a.x,0,a.z);u.obj.position.copy(u.pos);u.obj.rotation.x=a.hp?0:-1.45;u.obj.rotation.y=a.yaw;
      animate(u.obj,a.hp?a.moving||0:0,dt);
      const g=mission.guards[a.aim];
      if(g&&a.shot>=0&&u.lastFire!==a.shot){u.lastFire=a.shot;tracer(u.pos.clone().setY(1.35),new THREE.Vector3(g.x,1,g.z),false)}
    });
    mission.guards.forEach((g,i)=>{const u=units[i];if(!u)return;u.obj.visible=u.alive=g.hp>0;if(!g.hp)return;
      const target=mission.players[g.aim]||mission.squad?.[g.aimSquad];u.pos.set(g.x,0,g.z);u.obj.position.copy(u.pos);
      u.obj.rotation.y=g.yaw??(target?Math.atan2(target.x-g.x,target.z-g.z):u.obj.rotation.y);
      animate(u.obj,g.moving||0,dt);
      if(target&&g.shot>=0&&u.lastFire!==g.shot){u.lastFire=g.shot;tracer(u.pos.clone().setY(1.35),new THREE.Vector3(target.x,1,target.z),true);if(u.pos.distanceTo(player.pos)<55)sound('eshot')}
    });
    mission.civilians.forEach((c,i)=>{const o=map.civilians[i];if(!o)return;o.visible=!c.hiding;const dx=c.x-o.position.x,dz=c.z-o.position.z;o.position.set(c.x,0,c.z);if(Math.hypot(dx,dz)>.02)o.rotation.y=Math.atan2(dx,dz);animate(o,c.fleeing&&!c.hiding?4.8:0,dt)});
    map.escorted.forEach((o,i)=>{o.visible=!!mission.escort;if(mission.escort){const x=mission.escort.x+(i-1)*1.25,z=mission.escort.z;const dx=x-o.position.x,dz=z-o.position.z;o.position.set(x,0,z);if(Math.hypot(dx,dz)>.02)o.rotation.y=Math.atan2(dx,dz);animate(o,Math.hypot(dx,dz)>.02?3:0,dt)}});
    const left=mission.guards.filter(g=>g.hp).length,d=Math.round(Math.hypot(player.pos.x-t[0],player.pos.z-t[1]));
    $('kOrder').textContent=!p.hp?'À terre · Attends ton allié':mate&&!mate.hp?'Rejoins ton allié pour le relever':mission.order;
    $('kDetail').textContent=KomgoCampaign.chapters[mission.chapter].name+' · '+(mission.stage+1)+'/9 · '+d+' m'+(left?' · '+left+' adversaires':'')+(mission.task==='defend'?' · Vague '+mission.wave+'/'+mission.totalWaves:'')+(mission.escort?' · Escorte '+mission.progress+' %':'')+' · Civils protégés : '+mission.saved+' · Équipiers '+(mission.squad||[]).filter(a=>a.hp).length+'/4';
    hud();
    if(mission.result){const won=mission.result==='won';if(won&&MODE==='campaign')try{localStorage.removeItem(checkpointKey);refreshCampaignMenu()}catch{}leaveRoom();endGame(won?'KOMGO · CAMPAGNE TERMINÉE':'KOMGO · REPRENDRE LE CHECKPOINT',won?'5 chapitres terminés · '+mission.saved+' civils évacués.':'L’équipe est à terre. Le dernier objectif est sauvegardé en solo.')}
  }
  function buildIsland(){
    const root=new THREE.Group(), boxes=[], cube=new THREE.BoxGeometry(), mats=new Map();
    function mesh(geo,color,x,y,z,w,h,d,parent=root){
      if(!mats.has(color))mats.set(color,new THREE.MeshLambertMaterial({color}));
      const o=new THREE.Mesh(geo,mats.get(color));
      o.position.set(x,y,z);o.scale.set(w,h,d);o.receiveShadow=true;parent.add(o);return o;
    }
    const box=(...args)=>mesh(cube,...args);
    for(const [z,len] of [[-76,128],[62,128]]){
      box(0x68884b,0,-.55,z,300,1.1,len);
      box(0xb68b58,0,.01,z,7,.025,len);
    }
    box(0x269da2,0,-.28,-7,300,.2,10);
    for(let i=0;i<22;i++)box(i%2?0x92643c:0xa57948,0,.04,-12.25+i*.5,8,.13,.47);
    for(const x of [-4,4]){
      box(0x66442d,x,.78,-7,.14,.12,11);
      for(let z=-12;z<=-2;z+=2)box(0x593726,x,.47,z,.18,1,.18);
    }
    for(const [x,z] of Komgo.huts){
      box(0xc59762,x,1.6,z,8,3.2,8);
      boxes.push({min:[x-4,0,z-4],max:[x+4,4,z+4]});
      for(const s of [-1,1]){
        box(0x693f29,x+s*2.35,4,z,5.25,.25,9.5).rotation.z=-s*.39;
        box(0x30291f,x+s*2.5,1.8,z-4.02,1.6,1,.08);
      }
      box(0x513927,x,1.14,z-4.02,1.55,2.28,.08);
      box(0x342f22,x-Math.sign(x)*4.02,1.6,z,.08,1.2,3);
    }
    // Seeded groves and palm fronds in four instanced batches.
    let seed=147;
    const random=()=>((seed=seed*16807%2147483647)/2147483647);
    const stems=[],leaves=[],bushes=[],crowns=[],dummy=new THREE.Object3D();
    function plant(list,x,y,z,w,h,d,yaw=0,tilt=0){
      dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(0,yaw,tilt,'YXZ');
      dummy.updateMatrix();list.push(dummy.matrix.clone());
    }
    for(let i=0;i<300;i++){
      const x=(random()<.5?-1:1)*(i<40?8+random()*12:23+random()*58),z=random()*190-95,h=5+random()*10;
      if(Math.abs(z+7)<6||Komgo.huts.some(([a,b])=>Math.hypot(a-x,b-z)<6))continue;
      plant(stems,x,h/2,z,.24,h,.24);
      if(i<90)for(let j=0;j<8;j++){
        const a=j*Math.PI/4;
        plant(leaves,x+Math.cos(a)*1.95,h,z-Math.sin(a)*1.95,2.65,.24,.77,a,random()*.72-.5);
      }else plant(crowns,x,h,z,6,4,6);
      plant(bushes,x,.45,z,2,1.4,2);
    }
    for(const [list,color,geo] of [[stems,0x684732,new THREE.CylinderGeometry(.6,1,1,6)],[leaves,0x58a344],[crowns,0x226445],[bushes,0x438539]]){
      const o=new THREE.InstancedMesh(geo||new THREE.IcosahedronGeometry(1,0),new THREE.MeshLambertMaterial({color}),list.length);
      list.forEach((v,i)=>o.setMatrixAt(i,v));root.add(o);
    }
    const relay=new THREE.Group();root.add(relay);
    box(0x3e4a42,3,1.6,16,3,3.2,5,relay);
    box(0xbcbeb3,3,6,16,.22,10,.22,relay);
    for(let i=0;i<4;i++)box(0xeb5127,3,5+i*1.6,16,.29,.85,.29,relay);
    mesh(new THREE.CylinderGeometry(1.3,.3,.85,12),0xf1dfbb,3,9,16,1,1,1,relay).rotation.z=1;
    for(const s of [-1,1]){
      box(0x465746,s*8,1.3,18,3.8,2.6,4,relay);
      box(0x273b32,s*8,2.7,18,4.3,.32,4.5,relay);
      for(let j=-1;j<=1;j++)box(0x172320,s*8+j,.95,15.95,.58,1.35,.1,relay);
    }
    const heli=make('vehicle_attack_helicopter'),truck=make('vehicle_tactical_4x4');
    const ring=new THREE.Mesh(new THREE.RingGeometry(4.7,5,48),new THREE.MeshBasicMaterial({color:0xffc442,side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2;
    const beacon=new THREE.Mesh(new THREE.OctahedronGeometry(.55),ring.material);
    const civilians=[-1,1].map(s=>{
      const o=make('soldier_player',new THREE.MeshLambertMaterial({color:0xf0af42}));
      o.phase=0;o.position.set(s*1.6,0,24);return o;
    });
    root.add(heli,truck,ring,beacon,...civilians);
    return {root,boxes,relay,heli,truck,ring,beacon,civilians,base:obstacles.slice()};
  }
  function exitIsland(){
    if(!mission)return;
    if(campaignIsland){campaignIsland.dispose();removeCampaignMap();}else scene.remove(island.root);for(const obj of island.hidden)obj.visible=true;
    scene.background.set(0xc9cfc4);scene.fog=new THREE.Fog(0xc9cfc4,90,300);
    obstacles.splice(0,obstacles.length,...island.base);
    mission=null;partner=null;if(!island.root)island=null;
  }
  function enterIsland(){
    if(onCampaign())return enterCampaign();
    island ||= buildIsland();
    island.hidden=world.filter(o=>o.visible);
    for(const o of island.hidden)o.visible=false;
    scene.add(island.root);scene.background.set(0xaddcd2);scene.fog=new THREE.Fog(0xaddcd2,38,116);
    obstacles.splice(0,obstacles.length,...island.boxes);
    mission=new Komgo(room?2:1);side=room?.side||0;
    G.nades=0;cw().res=Infinity;
    const p=mission.players[side];player.pos.set(p.x,0,p.z);
    for(const g of mission.guards)newUnit('rifle',1,g.x,g.z);
    if(room){
      partner=newUnit('ally',0,-p.x,p.z);
      const marker=new THREE.Mesh(island.beacon.geometry,new THREE.MeshBasicMaterial({color:0x60edec}));
      marker.scale.setScalar(.32);marker.position.y=2.3;partner.obj.add(marker);
    }
    island.relay.visible=true;hud();missionTick(0);
  }
  function conclude(result){
    leaveRoom();
    endGame(result==='won'?'KOMGO · MISSION ACCOMPLIE':'KOMGO · MISSION ÉCHOUÉE',
      result==='won'?'Base détruite · 2 otages évacués en 4×4.':'Équipe à terre. Reprenez depuis la zone de dépose.');
  }
  const ordersK=['Insertion en hélicoptère','Neutraliser la patrouille','Détruire le relais de la base','Libérer les deux otages','Extraction en 4×4'];
  function missionTick(dt){
    if(onCampaign())return campaignTick(dt);
    if(MODE==='komgo'){
      mission.move(0,{...player.pos,yaw:player.yaw,low:crouch,jump:jumpY});
      mission.tick(dt);
    }else sendPosition();
    const {stage,time,players,guards,progress,escort}=mission,p=players[side],mate=players[1-side];
    const {ring,beacon,heli,truck,civilians,relay}=island;
    const [x,z]=Komgo.points[stage];
    ring.position.set(x,.17,z);beacon.position.set(x,3.8+Math.sin(time*3)*.25,z);
    heli.position.set(-6,Math.max(0,4-time)*2.5+Math.max(0,time-4)*6,-49-Math.max(0,4-time)*4+Math.max(0,time-4)*8);
    heli.visible=time<9;heli.parts.rotor.rotation.y+=dt*28;heli.parts.tail.rotation.x+=dt*38;
    truck.position.set(0,0,54+(stage===4?Math.max(0,progress-3)*6:0));
    if(stage>=3&&relay.visible){relay.visible=false;for(const x of [-6,3,6])blast(new THREE.Vector3(x,1.7,17),5);sound('boom')}
    for(const c of civilians){c.position.z=escort;c.visible=escort<49;animate(c,escort>24?4:0,dt)}
    if(p.hp<G.hp)$('hurt').style.opacity=.65;
    $('hurt').style.opacity=Math.max(0,+$('hurt').style.opacity-dt);
    G.hp=p.hp;G.down=p.hp?0:1;player.obj.rotation.x=p.hp?0:-1.45;
    if(partner){
      partner.obj.visible=true;
      const o=partner.obj,d=Math.hypot(mate.x-partner.pos.x,mate.z-partner.pos.z);
      partner.pos.lerp(tmp.set(mate.x,mate.jump||0,mate.z),Math.min(1,dt*17));
      o.position.copy(partner.pos);o.rotation.y=mate.yaw;o.rotation.x=mate.hp?0:-1.45;
      o.scale.y=mate.low?.68:1;animate(o,d>.05?4:0,dt);
      if(mate.shot>=0&&partner.lastShot!==mate.shot){
        partner.lastShot=mate.shot;
        const a=partner.pos.clone().setY(1.3);
        tracer(a,a.clone().add(tmp.set(Math.sin(mate.yaw)*24,0,Math.cos(mate.yaw)*24)),false);
      }
    }
    guards.forEach((g,i)=>{
      const u=units[i];u.obj.visible=u.alive=g.hp>0&&(i<6||stage===4);
      if(!u.alive)return;
      const t=players[g.aim]||p;
      u.pos.x=g.x;u.obj.position.copy(u.pos);u.obj.rotation.y=Math.atan2(t.x-g.x,t.z-g.z);
      animate(u.obj,1,dt);
      if(g.aim>=0&&u.lastFire!==g.fire){
        u.lastFire=g.fire;tracer(u.pos.clone().setY(1.35),new THREE.Vector3(t.x,1,t.z),true);sound('eshot');
      }
    });
    const distance=Math.round(Math.hypot(player.pos.x-x,player.pos.z-z));
    const patrol=stage===1&&guards.slice(0,2).some(g=>g.hp);
    $('kOrder').textContent=!p.hp?'À terre · Attends ton allié':mate&&!mate.hp?'Rejoins ton allié pour le relever':stage===1&&!patrol?'Sécuriser le village':ordersK[stage];
    $('kDetail').textContent=(!stage?'Dépose dans '+Math.ceil(4-time)+' s':patrol?guards.slice(0,2).filter(g=>g.hp).length+' gardes':distance>=5?'Losange jaune · '+distance+' m':stage===4&&!progress?'Regroupez-vous avec les otages':'Restez dans le cercle · '+Math.floor(100*progress/(stage===4?4:stage===2?3:1.5))+' %')+(mate?' · Allié '+Math.ceil(mate.hp)+' PV':'');
    hud();
    if(mission.result)conclude(mission.result);
  }
  function lobby(message = '') {
    leaveRoom();
    document.querySelector('[data-s="duel"] h2').textContent=coopLobby?'KOMGO · COOP À DEUX':'DUEL EN LIGNE · 1 CONTRE 1';
    document.querySelector('[data-s="duel"] p').textContent=coopLobby?'Partage le code avec ton allié. Restez ensemble jusqu’à l’extraction.':'Fusil d’assaut · Trois impacts pour gagner. Le point rouge sur le radar indique ton adversaire.';
    $('duelStatus').textContent = message;
    $('roomCode').textContent = '';
    $('joinCode').previousElementSibling.textContent=coopLobby?'Ou entre le code de ton allié':'Ou entre le code de ton adversaire';
    $('duelEntry').hidden = false;
    $('readyDuel').hidden = true;
    show('duel');
  }
  function connectRoom(create) {
    const code = create ? crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0').toUpperCase() :
      $('joinCode').value.trim().toUpperCase();
    if (!/^[0-9A-F]{8}$/.test(code)) { $('duelStatus').textContent = 'Saisis les 8 caractères du code.'; return; }
    leaveRoom();
    $('duelEntry').hidden = true;
    $('duelStatus').textContent = 'Connexion…';
    const ws = new WebSocket(campaignLobby?globalThis.WARLIKE_CAMPAIGN_WS.replace(/\/$/,'')+'/'+code+(create?'?create':''):'wss://warlike-honor-'+(coopLobby?'komgo':'duel')+'.warlikeofficiel.workers.dev/' + code + (create ? '?create' : ''));
    const r = room = {ws, code, last:0, incoming:null, active:false};
    r.keep = setInterval(()=>{ if(ws.readyState===1) ws.send('{"type":"ping"}'); },8000);
    setTimeout(()=>{if(room===r && r.side===undefined) lobby('Connexion impossible. Réessaie.');},12000);
    function finish(title,msg) {
      if(room!==r)return;
      if (!r.active) { lobby(msg); return; }
      leaveRoom(); endGame(title,msg);
    }
    ws.onclose = ()=>finish(coopLobby?'COOP INTERROMPUE':'DUEL INTERROMPU','Connexion fermée. Crée ou rejoins un autre salon.');
    ws.onmessage = event=>{
      if(room!==r)return;
      const m = JSON.parse(event.data);
      if (m.type==='error') return lobby(m.message);
      if (m.type==='seat') {
        r.side=m.side;
        $('roomCode').textContent=code;
        $('duelStatus').textContent=coopLobby?'Partage ce code avec ton allié. En attente…':'Partage ce code avec ton adversaire. En attente…';
      } else if (m.type==='paired') {
        $('duelStatus').textContent='Deux joueurs connectés. Les deux joueurs doivent être prêts.';
        $('readyDuel').hidden=false;
      } else if (m.type==='start') {
        r.active=true;
        go(campaignLobby?'campaign-coop':coopLobby?'coop':'duel');
      } else if(m.type==='state'&&r.active&&(MODE==='coop'||networkCampaign())){
        mission=m.mission;
      } else if(m.type==='complete'&&(MODE==='coop'||networkCampaign())){
        if(networkCampaign()){mission.result=m.result;campaignTick(0)}else conclude(m.result);
      } else if(m.type==='move') {
        r.incoming=m;
      } else if(m.type==='shot' && r.active) {
        if (m.side===r.side) {
          r.enemy.hp=m.hp;
          if(m.hit){
            const h=$('hit'); h.className=m.hp?'':'kill'; h.style.opacity=1;
            setTimeout(()=>h.style.opacity=0,170);
          }
        } else {
          const from=r.enemy.pos.clone(); from.y+=1.35;
          const to=player.pos.clone(); to.y+=1.2;
          if(!m.hit)to.x+=2;
          tracer(from,to,true); sound('shot',cw());
          G.hp=m.hp;
          if(m.hit)$('hurt').style.opacity=0.85;
        }
        hud();
      } else if(m.type==='end') {
        if(m.reason)return finish(coopLobby?'FIN DE LA COOP':'FIN DU DUEL',m.reason);
        finish(m.winner===r.side?'VICTOIRE':'DÉFAITE','Duel terminé · Salon '+code);
      }
    };
  }
  function sendPosition(force=false) {
    if(!room?.active || room.ws.readyState!==1 || room.ws.bufferedAmount>4096)return;
    const now=performance.now();
    if(!force && now-room.last<55)return;
    room.last=now;
    room.ws.send(JSON.stringify({type:'move',x:player.pos.x,z:player.pos.z,yaw:player.yaw,jump:jumpY,low:crouch}));
  }
  function duelTick(dt) {
    sendPosition();
    const m=room.incoming, e=room.enemy;
    if(!m)return;
    const a=1-Math.exp(-22*dt), oldX=e.pos.x, oldZ=e.pos.z;
    e.pos.x+=(m.x-oldX)*a; e.pos.z+=(m.z-oldZ)*a;
    e.pos.y=H(e.pos.x,e.pos.z)+m.jump;
    e.obj.position.copy(e.pos); e.obj.rotation.y=m.yaw; e.obj.scale.y=m.low?0.68:1;
    animate(e.obj,Math.hypot(e.pos.x-oldX,e.pos.z-oldZ)/Math.max(dt,0.001),dt);
  }
  $('openDuel').onclick=()=>{coopLobby=false;campaignLobby=false;lobby()};
  $('backK').onclick=()=>show('modes');
  $('openCoop').onclick=()=>{coopLobby=true;campaignLobby=false;lobby()};
  $('openCampaignCoop').onclick=()=>{if(globalThis.WARLIKE_CAMPAIGN_WS){coopLobby=true;campaignLobby=true;lobby()}};
  $('createDuel').onclick=()=>connectRoom(true);
  $('joinDuel').onclick=()=>connectRoom(false);
  $('readyDuel').onclick=()=>{
    if(!room||room.ws.readyState!==1)return;
    room.ws.send('{"type":"ready"}'); $('readyDuel').hidden=true;
    $('duelStatus').textContent="Prêt · En attente de l’autre joueur…";
  };
  $('exitDuel').onclick=()=>{leaveRoom();show(coopLobby?'komgo':'modes')};
  window.addEventListener('pagehide',leaveRoom);
  function hud() {
    if (MODE === 'duel' && room?.enemy) $('enemyHP').textContent=room.enemy.hp+' PV';
    $('score').textContent = G.score;
    $('hp').textContent = Math.max(0, Math.ceil(G.hp)); $('hpfill').style.width = Math.max(0, G.hp) + '%';
    $('hpfill').style.background = G.hp < 35 ? 'var(--blood)' : 'var(--olive)';
    $('wname').textContent = veh ? veh.D.name : cw().name; $('tWeap').textContent = cw().short;
    $('ammo').textContent = veh ? '∞' : G.reload > 0 ? '--' : G.ammo; $('res').textContent = veh || G.res === Infinity ? '∞' : G.res; $('nades').textContent = G.nades;
    if (MODE === 'surv') {
      $('wave').textContent = G.wave; $('best').textContent = Math.max(best, G.score);
      $('left').textContent = units.filter(e => e.alive).length + queue.length;
    } else { $('tkA').textContent = tickets[0]; $('tkE').textContent = tickets[1]; }
  }
  function squadHud() {
    $('order').textContent = ORDERS[order];
    for (const b of $('tOrders').children) b.className = b.dataset.o === order ? 'act' : '';
    const rows = $('sqRows').children;
    units.filter(u => u.squad).forEach((u, i) => {
      rows[i].className = 'row' + (u.alive ? '' : ' down');
      rows[i].lastChild.firstChild.style.width = (u.alive ? Math.max(0, u.hp / u.T.hp * 100) : 0) + '%';
    });
  }
  function setMode(m) {
    MODE = m; const f = m === 'front';
    const duel=m==='duel'||onMission();
    $('tlK').style.display=onMission()?'':'none';
    $('tlD').style.display=m==='duel'?'':'none';
    $('tr').style.display=duel?'none':'';
    $('touch').classList.toggle('duelling',duel);$('touch').classList.toggle('campaign-driving',onCampaign());
    $('restart').style.display=duel&&m!=='komgo'&&m!=='campaign'?'none':'';
    $('tlS').style.display = f || duel ? 'none' : ''; $('tlF').style.display = f ? '' : 'none';
    $('sectors').style.display = f ? 'flex' : 'none'; $('squad').style.display = f ? '' : 'none';
    $('bestLine').style.display = f ? 'none' : ''; sectorRoot.visible = f; $('tOrders').style.display = f ? 'flex' : 'none';
  }

  // ---------- units ----------
  function newUnit(kind, team, x, z) {
    const T = TYPES[kind];
    const u = { T, kind, team, hp: T.hp, alive: true, obj: T.veh ? make(T.model, team ? MAT_E : MAT) : soldier(T.model, T.weapon), pos: new THREE.Vector3(x, H(x, z) + (T.fly || 0), z), goal: new THREE.Vector3(x, 0, z),
      fire: 1 + Math.random(), side: 1, sideT: 0, dead: 0, yaw: team ? Math.PI : 0, target: null, thinkT: Math.random() * 0.3, squad: kind === 'squad', role: 'atk', aboard: false, id: units.length,
      off: new THREE.Vector3((Math.random() - .5) * 11, 0, (Math.random() - .5) * 11), hold: new THREE.Vector3(),
      cover: new THREE.Vector3(), coverT: 0, fleeT: 0, fled: false, low: false, crewOf: null, board: null, passT: 0, bombT: 3 };
    if (T.veh) u.obj.rotation.order = 'YXZ';
    if (u.squad) {
      const mk = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: COL.amber })); mk.position.y = 2.1; u.obj.add(mk);
    }
    if (!T.fly) { collide(u.pos, T.rad || 0.5); u.pos.y = H(u.pos.x, u.pos.z); } u.obj.position.copy(u.pos); u.obj.rotation.y = u.yaw; scene.add(u.obj); units.push(u); return u;
  }
  function spawnPoint(team) {
    // reinforcements arrive 34 m behind their side's most forward held sector
    if (team === 0) { const i = front.a - 1; return i < 0 ? { x: 0, z: -HALF + 12 } : { x: SECT[i].x, z: SECT[i].z - 34 }; }
    const i = front.b + 1; return i > 4 ? { x: 0, z: HALF - 12 } : { x: SECT[i].x, z: SECT[i].z + 34 };
  }
  function revive(u) {
    const s = spawnPoint(u.team);
    u.pos.set(s.x + (Math.random() - .5) * 14, 0, s.z + (Math.random() - .5) * 8); if (!u.T.fly) collide(u.pos, u.T.rad || 0.5); u.pos.y = H(u.pos.x, u.pos.z) + (u.T.fly || 0);
    u.hp = u.T.hp; u.alive = true; u.dead = 0; u.target = null; u.aboard = false; u.coverT = u.fleeT = 0; u.fled = u.low = false; u.crewOf = u.board = null; u.obj.scale.y = 1; u.obj.visible = true; u.obj.rotation.set(0, u.yaw, 0); u.obj.position.copy(u.pos);
    if (u.T.veh) for (const k in u.obj.parts) u.obj.parts[k].material = u.team ? MAT_E : MAT;
    if (u.squad) squadHud();
  }
  function setGoal(u) {
    setGoalBase(u);
    if (!u.T.veh && !u.squad && u.id % 3 === 0) {   // one soldier in three swings wide and comes in from the side
      const dx = u.goal.x - u.pos.x, dz = u.goal.z - u.pos.z, d = Math.hypot(dx, dz);
      if (d > 20) { const k = (u.id % 2 ? 1 : -1) * 15 / d; u.goal.x += -dz * k; u.goal.z += dx * k; }
    }
  }
  function setGoalBase(u) {
    if (MODE === 'surv') { u.goal.copy(player.pos); u.goal.y = 0; return; }
    if (u.squad && order === 'follow') {
      const k = u.slot, ox = (k % 2 ? 1 : -1) * (2.6 + (k > 1 ? 2.0 : 0)), oz = k > 1 ? 0.5 : 2.5;   // beside the player, out of the camera's way
      u.goal.set(player.pos.x - Math.cos(player.yaw) * ox + Math.sin(player.yaw) * oz, 0, player.pos.z + Math.sin(player.yaw) * ox + Math.cos(player.yaw) * oz);
      return;
    }
    if (u.squad && order === 'hold') { u.goal.copy(u.hold); return; }
    const a = Math.min(4, front.a), b = Math.max(0, front.b);
    if (u.T.fly) {   // helicopters circle their side's objective; planes fly straight at it and come round again
      const s = SECT[u.team === 0 ? a : b], ang = performance.now() / 1000 * 0.22 + u.id;
      if (u.T.veh === 'plane') { u.goal.set(s.x, 0, s.z); return; }
      u.goal.set(s.x + Math.cos(ang) * 38, 0, s.z + Math.sin(ang) * 38); return;
    }
    const i = u.team === 0 ? (u.role === 'def' && front.b < front.a ? b : a) : (u.role === 'def' && front.b < front.a ? a : b);
    u.goal.set(SECT[i].x + u.off.x, 0, SECT[i].z + u.off.z);
  }
  function think(u) {
    const range = u.T.range * 1.1; let cand = [];
    const add = t => { if (t.alive && !t.aboard && !t.crewOf && t.team !== u.team) { const d = t.pos.distanceTo(u.pos); if (d < range) cand.push([d, t]); } };
    if (u.team === 1) add(P);
    for (const t of units) add(t);
    cand.sort((x, y) => x[0] - y[0]); u.target = null;
    chestA.copy(u.pos); chestA.y += u.T.veh ? 2.2 : 1.3;
    for (let i = 0; i < cand.length && i < 3; i++) { chestB.copy(cand[i][1].pos); chestB.y += cand[i][1].isPlayer ? P.h : 1.3; if (lineOfSight(chestA, chestB)) { u.target = cand[i][1]; break; } }
    setGoal(u);
    // a soldier with nothing to shoot at may take an empty 4x4 or tank standing nearby
    if (!u.T.veh && !u.squad && !u.target && !u.board && Math.random() < 0.12 && units.filter(x => x.temp && x.alive && x.team === u.team).length < 2) {
      for (const v of vehicles) if (!v.dead && !v.taken && v !== veh && (v.D.kind === 'car' || v.D.kind === 'tank') && Math.hypot(v.obj.position.x - u.pos.x, v.obj.position.z - u.pos.z) < 24
        && !units.some(x => x.board === v)) { u.board = v; break; }
    }
  }
  function seekCover(u) {   // run to the far side of the nearest solid object, away from whoever is shooting
    const th = u.target ? u.target.pos : player.pos; let best = null, bd = 16;
    for (const o of obstacles) {
      if (o.air || o.max[1] - o.min[1] < 0.5) continue;
      const cx = (o.min[0] + o.max[0]) / 2, cz = (o.min[2] + o.max[2]) / 2, d = Math.hypot(cx - u.pos.x, cz - u.pos.z);
      if (d < bd && o.max[0] - o.min[0] < 14 && o.max[2] - o.min[2] < 14) { bd = d; best = o; }
    }
    if (!best) return;
    const cx = (best.min[0] + best.max[0]) / 2, cz = (best.min[2] + best.max[2]) / 2, dx = cx - th.x, dz = cz - th.z, d = Math.hypot(dx, dz) || 1;
    const half = Math.max(best.max[0] - best.min[0], best.max[2] - best.min[2]) / 2 + 0.8;
    u.cover.set(cx + dx / d * half, 0, cz + dz / d * half); u.coverT = 5 + Math.random() * 3;
  }
  function commandeer(e, v) {   // the soldier becomes the crew of a parked machine, which turns into a unit of his side
    const p = v.obj.position, u = newUnit(v.D.kind === 'car' ? 'vcar' : 'vtank', e.team, p.x, p.z);
    u.temp = true; u.src = v; u.yaw = v.yaw; u.pos.set(p.x, p.y, p.z); u.role = e.role;
    v.taken = true; v.obj.visible = false; v.obj.position.set(9999, 0, 9999); syncOb(v);
    e.board = null; e.crewOf = u; e.obj.visible = false; e.target = null;
  }
  function damageUnit(u, d, byPlayer, head, boom) {
    if (!u.alive || u.aboard) return;
    if (u.crewOf) return;
    if (u.T.veh) d *= boom ? u.T.boom : u.T.bullet;
    u.hp -= d;
    if (!u.T.veh && u.hp > 0 && !u.aboard) {   // wounded soldiers fall back once; others look for cover
      if (u.hp < u.T.hp * 0.3 && !u.fled && !u.squad) { u.fled = true; u.fleeT = 5; u.coverT = 0; }
      else if (u.coverT <= 0 && u.fleeT <= 0 && !(u.squad && order === 'follow') && Math.random() < 0.6) seekCover(u);
    }
    if (byPlayer) {
      const h = $('hit'); h.className = u.hp <= 0 ? 'kill' : ''; h.style.transition = 'none'; h.style.opacity = 1;
      requestAnimationFrame(() => { h.style.transition = ''; h.style.opacity = 0; });
    }
    if (u.hp <= 0) {
      u.alive = false; u.dead = 0; u.target = null;
      if (u.T.veh) { blast(u.pos, 6); sound('boom'); for (const k in u.obj.parts) u.obj.parts[k].material = MAT_W; }   // burnt-out wreck
      if (byPlayer) G.score += u.T.score + (head ? 50 : 0);
      if (u.team === 1 && !u.T.veh && Math.random() < 0.28) drop(u.pos, Math.random() < 0.5 ? 'med' : 'ammo');
      if (u.temp && u.src) { u.src.dead = true; u.src.deadT = 0; }
      if (MODE === 'front') tickets[u.team] = Math.max(0, tickets[u.team] - (u.T.veh ? 2 : 1));
      hud();
    }
    if (u.squad) squadHud();
  }
  function hurtPlayer(d, raw) {
    if (G.over || G.down > 0) return;
    if (veh && !raw) {   // the machine takes the hit; only part of it reaches the crew
      veh.hp -= d;
      if (veh.hp <= 0) return wreck(veh);
      d *= veh.D.armor;
    }
    G.hp -= d; G.sinceHit = 0; $('hurt').style.opacity = Math.min(0.9, 0.35 + d / 40);
    if (G.hp > 0) return;
    if (veh) exitVeh(true);
    if (MODE === 'surv') return endGame('POSITION PERDUE', 'Vous êtes tombé à la vague ' + G.wave + '. Score ' + G.score + '.');
    G.down = 4; P.alive = false; firing = false; tickets[0] = Math.max(0, tickets[0] - 1); banner('TOUCHÉ — RETOUR AU FRONT'); hud();
  }
  function endGame(title, text) {
    G.over = true; G.running = false; firing = false; stickV.x = stickV.z = 0;
    if (MODE === 'surv' && G.score > best) { best = G.score; try { localStorage.setItem('wh_best', best); } catch (e) { } }
    if (document.exitPointerLock) try { document.exitPointerLock(); } catch (e) { }
    $('endTitle').textContent = title; $('endText').textContent = text + (MODE === 'surv' ? ' Record ' + best + '.' : '');
    menuRoot = 'main'; show('end');
  }
  function toMain() {
    exitIsland();
    leaveRoom();   // leave the current game and return to the title menu
    for (const e of units) scene.remove(e.obj);
    for (const g of grenades) scene.remove(g.obj);
    units = []; grenades.length = 0; queue = []; resetVehicles(); clearPickups();
    G.running = false; G.started = false; G.over = false; G.down = 0; firing = false;
    player.pos.set(0, 0, 0); player.pitch = 0.05; player.obj.rotation.x = 0; sectorRoot.visible = false;
    $('hud').style.display = 'none'; menuRoot = 'main'; show('main');
  }
  function explode(p, radius, dmg) {   // a blast caused by the player (grenade, shell, rocket, bomb, barrel)
    blast(p, radius); sound('boom');
    for (const e of units) { if (e.team !== 1 || !e.alive) continue; const d = e.pos.distanceTo(p) - (e.T.rad || 0); if (d < radius) damageUnit(e, dmg * (1 - Math.max(0, d) / radius) + 20, true, false, true); }
    const dp = player.pos.distanceTo(p); if (dp < radius) hurtPlayer(dmg * 0.45 * (1 - dp / radius));
    for (const b of barrels.slice()) if (b.hp > 0 && Math.hypot(b.x - p.x, b.z - p.z) < radius * 0.8) { b.hp = 0; setTimeout(() => popBarrel(b), 140); }
  }
  function shellHit(p, team, dmg) {   // a shell from an AI tank: hurts the other side around the impact
    blast(p, 5); if (p.distanceTo(player.pos) < 90) sound('boom');
    for (const e of units) { if (e.team === team || !e.alive) continue; const d = e.pos.distanceTo(p) - (e.T.rad || 0); if (d < 6) damageUnit(e, dmg * (1 - Math.max(0, d) / 6), false, false, true); }
    if (team === 1 && P.alive) { const d = player.pos.distanceTo(p) - (veh ? veh.D.R : 0); if (d < 6) hurtPlayer(dmg * 0.6 * (1 - Math.max(0, d) / 6)); }
  }
  function popBarrel(b) {
    if (b.gone) return; b.gone = true;
    scene.remove(b.ob.obj); obstacles.splice(obstacles.indexOf(b.ob), 1); barrels.splice(barrels.indexOf(b), 1);
    explode(new THREE.Vector3(b.x, H(b.x, b.z) + 0.6, b.z), 6.5, 170);
  }

  // ---------- supplies and pickups ----------
  // Supply crates refill ammunition and health when the player walks up to them; fallen enemies sometimes leave a pack.
  const supplies = [], pickups = [];
  const pickGeo = new THREE.BoxGeometry(0.42, 0.28, 0.3), medMat = new THREE.MeshLambertMaterial({ color: 0xeeeae0 }), ammoMat = new THREE.MeshLambertMaterial({ color: 0xe3b23c }), crossMat = new THREE.MeshBasicMaterial({ color: 0xc23b2e });
  function addSupply(x, z, sector) {
    const y = H(x, z), o = make('prop_ammo_crate'); o.position.set(x, y, z); scene.add(o);
    const mk = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0xe3b23c })); mk.position.set(0, 1.5, 0); o.add(mk);
    supplies.push({ obj: o, mk, x, z, sector, cool: 0 });
  }
  function drop(pos, kind) {
    const o = new THREE.Mesh(pickGeo, kind === 'med' ? medMat : ammoMat); o.position.set(pos.x, H(pos.x, pos.z) + 0.45, pos.z);
    if (kind === 'med') { const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.32), crossMat), c2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.32), crossMat); o.add(c1, c2); }
    scene.add(o); pickups.push({ obj: o, kind, life: 40 });
  }
  function clearPickups() { for (const p of pickups) scene.remove(p.obj); for (const sp of supplies) scene.remove(sp.obj); pickups.length = supplies.length = 0; }
  function updateSupplies(dt) {
    const foot = !veh && G.down <= 0;
    for (const sp of supplies) {
      sp.cool -= dt; const open = sp.cool <= 0 && (!sp.sector || sp.sector.owner === 0);
      sp.mk.visible = open; sp.mk.rotation.y += dt * 2;
      if (open && foot && Math.hypot(sp.x - player.pos.x, sp.z - player.pos.z) < 2.6) { sp.cool = 25; resupply(false); cw().ammo = cw().mag; G.hp = 100; tone(660, 0.12, 0.2, 'triangle'); tone(880, 0.18, 0.2, 'triangle', actx ? actx.currentTime + 0.1 : 0); banner('RAVITAILLÉ'); hud(); }
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i]; p.life -= dt; p.obj.rotation.y += dt * 2.5;
      const take = foot && Math.hypot(p.obj.position.x - player.pos.x, p.obj.position.z - player.pos.z) < 1.5;
      if (take) { if (p.kind === 'med') G.hp = Math.min(100, G.hp + 40); else resupply(false); tone(p.kind === 'med' ? 520 : 700, 0.15, 0.2, 'triangle'); hud(); }
      if (take || p.life <= 0) { scene.remove(p.obj); pickups.splice(i, 1); }
    }
    for (const v of vehicles) if (v.dead && v !== veh) { v.deadT = (v.deadT || 0) + dt; if (v.deadT > 45) restoreVeh(v); }   // wrecks are replaced at their parking spot
  }

  // ---------- mode set-up ----------
  function nextWave() {
    G.wave++; const n = G.wave;
    queue = [];
    for (let i = 0; i < 3 + n * 2; i++) queue.push('rifle');
    for (let i = 0; i < Math.floor(n / 2); i++) queue.splice(Math.floor(Math.random() * queue.length), 0, 'heavy');
    if (n >= 3) queue.push('vcar', 'rpg'); if (n >= 5) queue.push('vtank', 'rpg'); if (n >= 7) queue.push('vheli'); if (n >= 9) queue.push('vplane');   // enemy machines and rocket soldiers join later waves
    if (n > 1) resupply(false);
    spawnT = 1.5; banner('VAGUE ' + n); hud();
  }
  function spawnWave(kind) {
    const a = Math.random() * Math.PI * 2, r = 50 + Math.random() * 25;
    newUnit(kind, 1, Math.max(-HALF, Math.min(HALF, player.pos.x + Math.cos(a) * r)), Math.max(-HALF, Math.min(HALF, player.pos.z + Math.sin(a) * r)));
  }
  function reset(mode) {
    exitIsland();
    for (const e of units) scene.remove(e.obj);
    for (const g of grenades) scene.remove(g.obj);
    units = []; grenades.length = 0; queue = []; resetVehicles();
    resetWeapons(); setWeapon(0); ads = crouch = false; jumpY = jumpV = 0;
    Object.assign(G, { over: false, hp: 100, nades: 3, wave: 0, score: 0, reload: 0, cool: 0, sinceHit: 9, recoil: 0, down: 0 });
    P.alive = true; player.yaw = 0; player.pitch = 0.05; player.obj.rotation.x = 0;
    setMode(mode);
    clearPickups();
    if(onMission())return enterIsland();
    if(mode==='duel'){
      const z=room.side?14:-14;
      player.pos.set(0,0,z); player.yaw=room.side?Math.PI:0; player.pitch=0.023;
      G.nades=0; cw().res=Infinity;
      room.enemy=newUnit('rifle',1,0,-z); room.enemy.hp=100;
      room.enemy.obj.rotation.y=room.side?0:Math.PI;
      hud(); sendPosition(true); return;
    }
    if (mode === 'surv') { player.pos.set(0, 0, 0); addSupply(3, 3, null); nextWave(); return; }
    tickets = [80, 80]; order = 'follow';
    SECT.forEach((s, i) => { s.owner = i < 2 ? 0 : i > 2 ? 1 : -1; s.c = i < 2 ? 1 : i > 2 ? -1 : 0; });
    frontLine(); paintSectors();
    player.pos.set(SECT[1].x, 0, SECT[1].z + 9);
    for (let i = 0; i < 4; i++) { const u = newUnit('squad', 0, player.pos.x + (i % 2 ? 1 : -1) * (2.6 + (i > 1 ? 2 : 0)), player.pos.z + (i > 1 ? 0.5 : 2.5)); u.slot = i; }
    for (let i = 0; i < 6; i++) newUnit(i === 2 ? 'arpg' : 'ally', 0, SECT[1].x + (i - 2.5) * 3, SECT[1].z + 16).role = i < 4 ? 'atk' : 'def';
    for (let i = 0; i < 10; i++) newUnit(i % 5 === 4 ? 'heavy' : i === 3 ? 'rpg' : 'rifle', 1, SECT[3].x + (i - 4.5) * 2.6, SECT[3].z - 14 - (i % 2) * 3).role = i % 3 === 2 ? 'def' : 'atk';
    // each side also fields a crewed tank, a gun truck and a helicopter
    newUnit('vtank', 0, SECT[1].x + 14, SECT[1].z - 6); newUnit('vcar', 0, SECT[1].x - 16, SECT[1].z - 4); newUnit('vheli', 0, SECT[0].x, SECT[0].z);
    newUnit('vtank', 1, SECT[3].x - 14, SECT[3].z + 6); newUnit('vcar', 1, SECT[3].x + 16, SECT[3].z + 4); newUnit('vheli', 1, SECT[4].x, SECT[4].z);
    newUnit('vplane', 0, 0, -HALF + 20); newUnit('vplane', 1, 0, HALF - 20);
    for (const sc of SECT) addSupply(sc.x - 6, sc.z + 5, sc);
    banner('PRENEZ LE SECTEUR C'); hud(); squadHud();
  }
  function giveOrder(o) {
    if (MODE !== 'front' || G.down > 0) return;
    order = o;
    for (const u of units) if (u.squad) { u.hold.copy(u.pos); setGoal(u); }
    banner(o === 'follow' ? 'ESCOUADE : SUIVEZ-MOI' : o === 'hold' ? 'ESCOUADE : TENEZ LA POSITION' : 'ESCOUADE : À L\'ASSAUT'); squadHud();
  }
  function updateFront(dt) {
    let changed = false;
    SECT.forEach((s, i) => {
      if (i !== front.a && i !== front.b) return;
      let n = Math.hypot(player.pos.x - s.x, player.pos.z - s.z) < SRAD && P.alive ? 1 : 0;
      for (const u of units) if (u.alive && !u.T.fly && !u.aboard && !u.crewOf && Math.hypot(u.pos.x - s.x, u.pos.z - s.z) < SRAD) n += u.team === 0 ? 1 : -1;
      if (!n) return;
      s.c = Math.max(-1, Math.min(1, s.c + Math.max(-0.12, Math.min(0.12, n * 0.03)) * dt));
      const o = s.c >= 1 ? 0 : s.c <= -1 ? 1 : s.owner;
      if (o !== s.owner) {
        s.owner = o; changed = true;
        banner('SECTEUR ' + SNAME[i] + (o === 0 ? ' CAPTURÉ' : ' PERDU'));
        if (o === 0) { G.score += 500; resupply(false); }
      }
    });
    if (changed) { frontLine(); for (const u of units) setGoal(u); hud(); }
    paintSectors();
    if (front.a > 4) return endGame('VICTOIRE', 'Les cinq secteurs sont à vous. Score ' + G.score + '.');
    if (front.b < 0) return endGame('DÉFAITE', 'L\'ennemi tient les cinq secteurs. Score ' + G.score + '.');
    if (tickets[1] <= 0) return endGame('VICTOIRE', 'L\'ennemi n\'a plus de renforts. Score ' + G.score + '.');
    if (tickets[0] <= 0) return endGame('DÉFAITE', 'Vos renforts sont épuisés. Score ' + G.score + '.');
    if (G.down > 0) {
      G.down -= dt; player.obj.rotation.x = -Math.min(1, (4 - G.down) / 0.35) * Math.PI / 2;
      if (G.down <= 0) {
        const s = spawnPoint(0); player.pos.set(s.x, 0, s.z); collide(player.pos, 0.4); player.obj.rotation.x = 0;
        G.hp = 100; resupply(true); G.reload = 0; P.alive = true; hud();
      }
    }
  }

  // ---------- player actions ----------
  const camDir = new THREE.Vector3(), muzzle = new THREE.Vector3();
  function aimRay(sp) {   // what the crosshair points at: an enemy, a barrel, an obstacle or the ground
    _d.copy(camDir); _d.x += (Math.random() - .5) * sp; _d.y += (Math.random() - .5) * sp; _d.z += (Math.random() - .5) * sp; _d.normalize();
    _o.copy(camera.position);
    let bestT = 420, target = null, head = false, barrel = null; const near = Math.max(0.3, camNow * 0.8);
    for (let t = near; t < bestT;) {   // walk the ray until it dips under the ground
      const y = _o.y + _d.y * t - H(_o.x + _d.x * t, _o.z + _d.z * t);
      if (y <= 0) { bestT = t; break; }
      t += Math.max(0.6, y * 0.6);
    }
    for (const o of obstacles) { if (veh && o === veh.ob) continue; const t = rayBox(_o, _d, o.min, o.max); if (t > near && t < bestT) { bestT = t; barrel = o.barrel || null; } }
    for (const e of units) {
      if (!e.alive || e.team !== 1) continue;
      if (e.aboard || e.crewOf) continue;
      const w = e.T.w, x = e.pos.x, y = e.pos.y, z = e.pos.z;
      const scaleY = MODE === 'duel' ? e.obj.scale.y : 1;
      const tb = rayBox(_o, _d, [x - w, y, z - w], [x + w, y + (e.T.hh || 1.52) * scaleY, z + w]), th = e.T.veh ? Infinity : rayBox(_o, _d, [x - .15, y + 1.52 * scaleY, z - .15], [x + .15, y + 1.88 * scaleY, z + .15]);
      const t = Math.min(tb, th);
      if (t > near && t < bestT) { bestT = t; target = e; head = th <= tb; barrel = null; }
    }
    return { end: _o.clone().addScaledVector(_d, bestT), target, head, barrel };
  }
  function applyHit(h, dmg, headDmg) {
    if (h.target) damageUnit(h.target, h.head ? headDmg : dmg, true, h.head);
    else if (h.barrel && h.barrel.hp > 0) { h.barrel.hp -= dmg; if (h.barrel.hp <= 0) popBarrel(h.barrel); }
  }
  function shoot() {
    if(campaignVehicle())return; // combat on foot; campaign vehicles are transport
    if (veh) return vehFire();
    const w = cw(); if (G.reload > 0) return;
    if (w.ammo <= 0) { startReload(); return; }
    w.ammo--; G.cool = w.rate; G.recoil = Math.min(1, G.recoil + 0.22);
    const h = aimRay(ads ? (w.adsSpread !== undefined ? w.adsSpread : w.spread * 0.35) : w.spread + G.recoil * 0.014);
    flash.getWorldPosition(muzzle); tracer(muzzle.clone(), h.end, false);
    flash.visible = true; flash.rotation.z = Math.random() * 3; setTimeout(() => flash.visible = false, 45);
    player.pitch -= w.kick;
    if (onMission()){
      sound('shot',w);
      const id=h.target?.id??-1;
      if(id>=0){$('hit').className='';$('hit').style.opacity=1;setTimeout(()=>$('hit').style.opacity=0,120)}
      if(room?.ws.readyState===1){sendPosition(true);room.ws.send(JSON.stringify({type:'shot',id}))}
      else if((MODE==='komgo'||MODE==='campaign'))mission.shoot(0,id);
    } else if (MODE==='duel') {
      sound('shot',w);
      if(room?.ws.readyState===1){
        sendPosition(true);
        room.ws.send(JSON.stringify({type:'shot',hit:h.target===room.enemy}));
      }
    } else if (w.rocket) explode(h.end, 6, 260); else { sound('shot', w); applyHit(h, w.dmg, w.head); }
    if (w.ammo <= 0 && w.res > 0) startReload();
    hud();
  }
  function setWeapon(i) {
    if((MODE==="duel"||onMission()) && i!==0)return;
    wi = (i + WEAP.length) % WEAP.length; G.reload = 0; G.cool = Math.max(G.cool, 0.25);
    setGun(player.obj, cw().model); player.obj.gun.add(flash); flash.position.set(0, 0.04, MODELS[cw().model].box.max.z + 0.05); hud();
  }
  function jump() { if (!veh && jumpY === 0 && G.down <= 0) { jumpV = 6.2; crouch = false; } }

  // ---------- vehicles: 4x4, tank, helicopter, plane ----------
  function gunPos(v) { const p = v.obj.position; return new THREE.Vector3(p.x + Math.sin(v.yaw) * v.D.R, p.y + v.D.h * 0.75, p.z + Math.cos(v.yaw) * v.D.R); }
  function vehFire() {
    const k = veh.D.kind;
    if (k === 'tank') { if (sec > 0) return; sec = 2.2; G.cool = 0.2; const h = aimRay(0.003); tracer(gunPos(veh), h.end, false); explode(h.end, 6, 220); return; }
    G.cool = 0.085; const h = aimRay(0.008); tracer(gunPos(veh), h.end, false); sound('shot'); applyHit(h, k === 'plane' ? 45 : 30, 80);
  }
  function vehSecondary() {   // G: tank shell, helicopter rocket, plane bomb
    if (!veh || sec > 0) return; const k = veh.D.kind;
    if (k === 'tank') vehFire();
    else if (k === 'heli') { sec = 0.7; const h = aimRay(0.01); tracer(gunPos(veh), h.end, false); explode(h.end, 5, 150); }
    else if (k === 'plane') {
      sec = 1.2; const o = make('weapon_frag_grenade'); o.scale.setScalar(6); o.position.copy(veh.obj.position); o.position.y -= 0.6; scene.add(o);
      const c = Math.cos(veh.pitch) * veh.speed;
      grenades.push({ obj: o, v: new THREE.Vector3(Math.sin(veh.yaw) * c, Math.sin(veh.pitch) * veh.speed, Math.cos(veh.yaw) * c), fuse: 40, bomb: true });
    }
  }
  function nearVeh() {
    let best = null, bd = 1e9;
    for (const v of vehicles) { if (v.dead || v.taken) continue; const d = Math.hypot(v.obj.position.x - player.pos.x, v.obj.position.z - player.pos.z); if (d < v.D.R + 3.2 && d < bd) { best = v; bd = d; } }
    return best;
  }
  function syncOb(v) {
    const p = v.obj.position, R = v.D.R, o = v.ob;
    o.min[0] = p.x - R; o.max[0] = p.x + R; o.min[2] = p.z - R; o.max[2] = p.z + R; o.min[1] = p.y; o.max[1] = p.y + v.D.h; o.air = p.y > H(p.x, p.z) + 2.5;
  }
  function enterVeh(v) {
    veh = v; player.obj.visible = !!v.D.seat; firing = false; v.speed = v.vx = v.vz = 0; camDist = v.D.cam[1]; sec = 0;
    let n = 0;   // the squad climbs in when it is following and close by
    if (order === 'follow') for (const u of units) if (u.squad && u.alive && n < v.D.seats && u.pos.distanceTo(player.pos) < 30) { u.aboard = true; u.obj.visible = false; u.target = null; n++; }
    if (n) banner('ESCOUADE À BORD'); hud();
  }
  function exitVeh(force) {
    const v = veh, p = v.obj.position; veh = null; camDist = 3.3; player.obj.visible = true;
    if (force) { p.y = H(p.x, p.z); v.pitch = 0; v.obj.rotation.x = v.obj.rotation.z = 0; }
    v.speed = v.vx = v.vz = 0; syncOb(v);
    player.pos.set(p.x - Math.cos(v.yaw) * (v.D.R + 1.2), 0, p.z + Math.sin(v.yaw) * (v.D.R + 1.2)); collide(player.pos, 0.4); player.pos.y = H(player.pos.x, player.pos.z);
    let n = 0;
    for (const u of units) if (u.aboard) { u.aboard = false; u.obj.visible = true; u.pos.set(p.x + Math.cos(v.yaw) * (v.D.R + 1.2) + (n % 2) * 1.2, 0, p.z - Math.sin(v.yaw) * (v.D.R + 1.2) + (n >> 1) * 1.4 - 0.7); collide(u.pos, 0.42); n++; }
    hud();
  }
  function wreck(v) {   // the player's machine is destroyed: everyone bails out, the hulk stays where it fell
    const p = v.obj.position.clone(); p.y += 0.5;
    exitVeh(true); v.dead = true; v.obj.rotation.z = 0.12; for (const k in v.obj.parts) v.obj.parts[k].material = MAT_W;
    blast(p, 8); sound('boom'); hurtPlayer(35, true); banner(v.D.name.toUpperCase() + ' DÉTRUIT');
  }
  function useKey() {
    if (!G.running || G.down > 0) return;
    if(onCampaign()){
      if(room?.ws.readyState===1){sendPosition(true);room.ws.send(JSON.stringify({type:'vehicle'}))}
      else if(MODE==='campaign'&&mission.toggleVehicle(side)){const p=mission.players[side];player.pos.set(p.x,0,p.z);jumpY=jumpV=0}
      return
    }
    if(MODE==="duel"||onMission())return;
    if (!veh) { const v = nearVeh(); if (v) enterVeh(v); return; }
    if (veh.obj.position.y > H(veh.obj.position.x, veh.obj.position.z) + 0.3) return banner('POSEZ-VOUS POUR SORTIR');
    if (Math.abs(veh.speed) > 4) return banner('RALENTISSEZ POUR SORTIR');
    exitVeh(false);
  }
  function restoreVeh(v) {
    v.obj.position.set(v.home[0], H(v.home[0], v.home[1]), v.home[1]); v.yaw = v.home[2]; v.obj.rotation.set(0, v.yaw, 0); v.speed = v.vx = v.vz = v.pitch = 0; v.hp = v.D.hp;
    for (const k in v.obj.parts) v.obj.parts[k].material = MAT;
    v.dead = v.taken = false; v.deadT = 0; v.obj.visible = true; syncOb(v);
  }
  function resetVehicles() { veh = null; camDist = 3.3; player.obj.visible = true; for (const v of vehicles) restoreVeh(v); }
  function crash(v) {
    const p = v.obj.position.clone(); p.y += 0.5;
    v.hp = 0; exitVeh(true); v.dead = true; v.obj.rotation.z = 0.12; for (const k in v.obj.parts) v.obj.parts[k].material = MAT_W;
    explode(p, 8, 120); hurtPlayer(50, true); banner('APPAREIL ÉCRASÉ');
  }
  const clampN = (x, a) => Math.max(-a, Math.min(a, x));
  function drive(dt, mx, mz) {
    const v = veh, p = v.obj.position, k = v.D.kind; sec -= dt;
    if (k === 'car' || k === 'tank') {
      const car = k === 'car';
      v.speed += mz * (car ? 12 : 6) * dt; if (!mz) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), (car ? 7 : 8) * dt);
      v.speed = Math.max(car ? -8 : -5, Math.min(car ? 24 : 10, v.speed));
      v.yaw -= mx * (car ? 1.7 : 0.9) * dt * (car ? clampN(v.speed / 6, 1) : 1);
      p.x += Math.sin(v.yaw) * v.speed * dt; p.z += Math.cos(v.yaw) * v.speed * dt;
      const ax = p.x, az = p.z; collide(p, v.D.R, v.ob); if (Math.hypot(p.x - ax, p.z - az) > 1e-4) v.speed *= 0.6;
      const gy = H(p.x, p.z), fx = Math.sin(v.yaw) * 2, fz = Math.cos(v.yaw) * 2; p.y = gy;
      v.obj.rotation.x = -Math.atan2(H(p.x + fx, p.z + fz) - H(p.x - fx, p.z - fz), 4); v.obj.rotation.z = Math.atan2(H(p.x + fz, p.z - fx) - H(p.x - fz, p.z + fx), 4);   // lean with the slope
      if (Math.abs(v.speed) > 4) for (const e of units) if (e.alive && e.team === 1 && !e.T.veh && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < v.D.R + 0.3) damageUnit(e, 300, true, false);
    } else if (k === 'heli') {
      const d = Math.atan2(Math.sin(player.yaw - v.yaw), Math.cos(player.yaw - v.yaw)); v.yaw += clampN(d, 1.8 * dt);
      const up = (keys.Space || T.up ? 1 : 0) - (keys.KeyC || keys.ControlLeft || T.dn ? 1 : 0);
      let gy = H(p.x, p.z); p.y = Math.max(gy, Math.min(gy + 140, p.y + up * 8 * dt));
      const air = p.y > gy + 0.05 ? 1 : 0;
      const tx = (Math.sin(v.yaw) * mz * 30 - Math.cos(v.yaw) * mx * 14) * air, tz = (Math.cos(v.yaw) * mz * 30 + Math.sin(v.yaw) * mx * 14) * air;
      const a = Math.min(1, dt * (air ? 1.3 : 6)); v.vx += (tx - v.vx) * a; v.vz += (tz - v.vz) * a;
      p.x += v.vx * dt; p.z += v.vz * dt; v.speed = Math.hypot(v.vx, v.vz); gy = H(p.x, p.z); if (p.y < gy) p.y = gy;
      if (p.y < gy + 8) { const ax = p.x, az = p.z; collide(p, v.D.R, v.ob, HALF + 120); if (Math.hypot(p.x - ax, p.z - az) > 1e-4) { v.vx *= 0.3; v.vz *= 0.3; } }
      else { p.x = clampN(p.x, HALF + 120); p.z = clampN(p.z, HALF + 120); }
      const fs = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw), rs = -v.vx * Math.cos(v.yaw) + v.vz * Math.sin(v.yaw);
      v.obj.rotation.x = fs / 30 * 0.24; v.obj.rotation.z = rs / 14 * 0.2;
      v.obj.parts.rotor.rotation.y += dt * 26; v.obj.parts.tail.rotation.x += dt * 40;
    } else {   // plane: the nose follows the camera; W and S set the throttle
      let gy = H(p.x, p.z); const air = p.y > gy + 0.05;
      v.speed += (mz > 0 ? 10 * mz : mz < 0 ? 12 * mz : air ? 0 : -2) * dt; v.speed = Math.max(0, Math.min(78, v.speed));
      const d = Math.atan2(Math.sin(player.yaw - v.yaw), Math.cos(player.yaw - v.yaw)), dy = clampN(d, (air ? 1.1 : 0.7) * Math.min(1, v.speed / 12) * dt);
      v.yaw += dy;
      const want = clampN(0.12 - player.pitch, 0.6);
      if (air || (v.speed > 28 && want > 0.04)) v.pitch += clampN(want - v.pitch, 0.9 * dt); else v.pitch = 0;
      let vy = Math.sin(v.pitch) * v.speed; if (air && v.speed < 26) vy -= (26 - v.speed) * 0.6 + 3;
      const c = Math.cos(v.pitch) * v.speed;
      p.x += Math.sin(v.yaw) * c * dt; p.z += Math.cos(v.yaw) * c * dt; p.y = Math.min(240, p.y + vy * dt); gy = H(p.x, p.z);
      if (p.y <= gy) { if (air && vy < -11) return crash(v); p.y = gy; if (v.pitch < 0) v.pitch = 0; }
      if (p.y < gy + 8) { const ax = p.x, az = p.z; collide(p, v.D.R, v.ob, HALF + 120); if (Math.hypot(p.x - ax, p.z - az) > 1e-4) { if (v.speed > 15) return crash(v); v.speed *= 0.5; } }
      else { p.x = clampN(p.x, HALF + 120); p.z = clampN(p.z, HALF + 120); }
      v.obj.rotation.x = -v.pitch; v.obj.rotation.z += (clampN(-dy / Math.max(dt, 1e-3) * 0.7, 0.9) - v.obj.rotation.z) * Math.min(1, dt * 4);
    }
    v.obj.rotation.y = v.yaw; syncOb(v); player.pos.copy(p);
  }
  function startReload() { const w = cw(); if (veh || G.reload > 0 || w.ammo === w.mag || w.res <= 0) return; G.reload = w.reload; sound('click'); hud(); }
  function throwGrenade() {
    if(MODE==="duel"||onMission())return;
    if (veh) return vehSecondary();
    if (G.nades <= 0 || G.over || G.down > 0) return;
    G.nades--; hud();
    const o = make('weapon_frag_grenade'); o.scale.setScalar(1.6);
    o.position.copy(player.pos).add(new THREE.Vector3(0, 1.5, 0)).addScaledVector(camDir, 0.6);
    scene.add(o);
    grenades.push({ obj: o, v: camDir.clone().multiplyScalar(15).add(new THREE.Vector3(0, 5, 0)), fuse: 2.2 });
  }

  // ---------- input ----------
  function look(dx, dy) {
    const k = 0.0023 * OPT.sens * Math.min(1, fovNow / 62);   // slower when zoomed in
    player.yaw -= dx * k; player.pitch = Math.max(-0.6, Math.min(0.9, player.pitch + dy * k * (OPT.invert ? -1 : 1)));
  }
  document.addEventListener('mousemove', e => { if (G.running) look(e.movementX || 0, e.movementY || 0); });
  canvas.addEventListener('mousedown', e => { if (!G.running) return; if (room && !locked && !touchMode) canvas.requestPointerLock?.()?.catch?.(()=>{});
    if (e.button === 0) firing = true; if (e.button === 2) ads = true; });
  window.addEventListener('mouseup', e => { if (e.button === 2) ads = false; else firing = false; });
  canvas.addEventListener('wheel', e => { if (G.running && !veh) setWeapon(wi + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if(e.code==='Escape' && !G.running && screenNow==='duel'){leaveRoom();show(coopLobby?'komgo':'modes');return}
    if (!G.running) {   // Escape walks back through the menu, or resumes from pause
      if (e.code === 'Escape' && $('menu').style.display !== 'none') { if (screenNow === 'pause') go(null); else if (screenNow !== 'main' && screenNow !== 'end') show(menuRoot); }
      return;
    }
    if (e.code === 'KeyR') startReload();
    if (e.code === 'KeyG') throwGrenade();
    if (e.code === 'KeyE' || e.code === 'KeyF') useKey();
    if (e.code === 'KeyT') giveOrder('follow');
    if (e.code === 'KeyY') giveOrder('hold');
    if (e.code === 'KeyU') giveOrder('attack');
    if (/^Digit[1-5]$/.test(e.code) && !veh) setWeapon(+e.code[5] - 1);
    if (e.code === 'Space') jump();
    if (e.code === 'KeyC' && !veh) crouch = !crouch;
    if (e.code === 'Escape') pause();
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', e => keys[e.code] = false);
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; firing = false; });
  function pause() {
    if (!G.running) return;
    document.querySelector('[data-s="pause"] h2').textContent=(MODE==='coop'||networkCampaign())?'KOMGO · La mission continue':MODE==='duel'?'Duel en cours · La partie continue':'Pause';
    G.running = false; firing = false; ads = false; stickV.x = stickV.z = 0; menuRoot = 'pause'; show('pause');
    if (document.pointerLockElement && document.exitPointerLock) try { document.exitPointerLock(); } catch (e) { }
  }
  document.addEventListener('pointerlockchange', () => {
    const was = locked; locked = document.pointerLockElement === canvas;
    if (was && !locked) pause();
  });
  document.addEventListener('pointerlockerror', () => { locked = false; });
  function go(mode) {
    audioInit();
    if (!touchMode) try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { }
    $('touch').classList.add('on'); radarT = 0;
    if (touchMode) try {   // on phones: go full screen and ask for landscape, where the browser allows it
      const el = document.documentElement, p = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null;
      if (p && p.then) p.then(() => { try { const l = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (l && l.catch) l.catch(() => { }); } catch (e) { } }).catch(() => { });
    } catch (e) { }
    if (mode) { G.started = true; reset(mode); }
    $('menu').style.display = 'none'; $('hud').style.display = 'block'; G.running = true; last = performance.now();
  }
  $('menu').addEventListener('click', e => {
    audioInit();   // the first click also starts the music
    const b = e.target.closest('button'); if (!b) return; sound('click');
    if (b.dataset.go) show(b.dataset.go === 'back' ? menuRoot : b.dataset.go);
    else if (b.dataset.mode) {campaignResume=b.id==='resumeCampaign';go(b.dataset.mode);}
    else if (b.dataset.diff) { OPT.diff = +b.dataset.diff; applyOpts(true); }
    else if (b.dataset.q) { OPT.quality = b.dataset.q; applyOpts(true); }
    else if (b.id === 'resume') go(null);
    else if (b.id === 'restart' || b.id === 'again') { if(MODE==='duel'||MODE==='coop'||networkCampaign()){toMain();lobby()}else {campaignResume=MODE==='campaign';go(MODE);} }
    else if (b.id === 'quit' || b.id === 'toMain') toMain();
  });
  $('oSens').addEventListener('input', e => { OPT.sens = e.target.value / 100; applyOpts(true); });
  $('oVol').addEventListener('input', e => { OPT.vol = e.target.value / 100; applyOpts(true); });
  $('oInv').addEventListener('change', e => { OPT.invert = e.target.checked; applyOpts(true); });
  $('oMus').addEventListener('input', e => { OPT.mus = e.target.value / 100; applyOpts(true); });
  $('oVoice').addEventListener('change', e => { OPT.voice = e.target.checked; applyOpts(true); });
  applyOpts(false);

  // ---------- touch controls (phones and tablets) ----------
  // Left thumb = movement stick (appears where the thumb lands), right thumb = look; FEU can be held and dragged to aim.
  function compact() {
    document.body.classList.toggle('compact', touchMode || window.innerWidth < 820 || window.innerHeight < 520);
    document.body.classList.toggle('land', touchMode && window.innerWidth > window.innerHeight);   // phone held sideways: its own layout
  }
  compact();
  window.addEventListener('touchstart', () => { touchMode = true; document.body.classList.add('touch'); compact(); if (touchMode) renderer.shadowMap.enabled = true; }, { once: true, passive: true });
  const T = { move: null, look: null, ox: 0, oy: 0, lx: 0, ly: 0, up: false, dn: false }, touchEl = $('touch'), stickEl = $('stick'), knobEl = $('knob');
  function endMove() { T.move = null; stickV.x = stickV.z = 0; stickEl.style.display = knobEl.style.display = 'none'; }
  onFit = () => { compact(); endMove(); T.look = null; T.up = T.dn = false; firing = false; $('tFire').classList.remove('act'); };   // window resized or phone rotated
  touchEl.addEventListener('touchstart', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const btn = t.target.closest && t.target.closest('button');
      if (btn) {
        if (btn.id === 'tFire') { firing = true; btn.classList.add('act'); if (T.look === null) { T.look = t.identifier; T.lx = t.clientX; T.ly = t.clientY; T.fire = true; } }
        else if (btn.id === 'tReload') startReload();
        else if (btn.id === 'tNade') throwGrenade();
        else if (btn.id === 'tPause') pause();
        else if (btn.id === 'tUse') useKey();
        else if (btn.id === 'tAim') { ads = !ads; btn.classList.toggle('act', ads); }
        else if (btn.id === 'tCrouch') { crouch = !crouch; btn.classList.toggle('act', crouch); }
        else if (btn.id === 'tJump') { jump(); $('tCrouch').classList.remove('act'); }
        else if (btn.id === 'tWeap') setWeapon(wi + 1);
        else if (btn.id === 'tUp') T.up = true;
        else if (btn.id === 'tDn') T.dn = true;
        else if (btn.dataset.o) giveOrder(btn.dataset.o);
      } else if (t.clientX < window.innerWidth * 0.45 && T.move === null) {
        T.move = t.identifier; T.ox = t.clientX; T.oy = t.clientY;
        for (const el of [stickEl, knobEl]) { el.style.display = 'block'; el.style.left = T.ox + 'px'; el.style.top = T.oy + 'px'; }
      } else if (T.look === null) { T.look = t.identifier; T.lx = t.clientX; T.ly = t.clientY; T.fire = false; }
    }
  }, { passive: false });
  touchEl.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === T.move) {
        let dx = t.clientX - T.ox, dy = t.clientY - T.oy; const d = Math.hypot(dx, dy), R = 52;
        if (d > R) { dx *= R / d; dy *= R / d; }
        stickV.x = dx / R; stickV.z = -dy / R; knobEl.style.left = T.ox + dx + 'px'; knobEl.style.top = T.oy + dy + 'px';
      } else if (t.identifier === T.look) { if (G.running) look((t.clientX - T.lx) * 2.6, (t.clientY - T.ly) * 2.2); T.lx = t.clientX; T.ly = t.clientY; }
    }
  }, { passive: false });
  function touchEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === T.move) endMove();
      if (t.identifier === T.look) { T.look = null; if (T.fire) { firing = false; $('tFire').classList.remove('act'); } }
      else if (t.target.id === 'tFire') { firing = false; $('tFire').classList.remove('act'); }
      if (t.target.id === 'tUp') T.up = false;
      if (t.target.id === 'tDn') T.dn = false;
    }
  }
  touchEl.addEventListener('touchend', touchEnd); touchEl.addEventListener('touchcancel', touchEnd);

  // ---------- main loop ----------
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), tmp = new THREE.Vector3(), tgt = new THREE.Vector3(), chestA = new THREE.Vector3(), chestB = new THREE.Vector3();
  const radar = $('radar').getContext('2d');
  let last = performance.now(), radarT = 0;

  function updateUnit(e, dt) {
    const T = e.T, V = T.veh;
    if (e.aboard) { if (veh) { e.pos.copy(veh.obj.position); } else { e.aboard = false; e.obj.visible = true; } return; }
    if (e.crewOf) {   // riding in a machine he took; he bails out wounded if it is destroyed
      if (e.crewOf.alive) { e.pos.copy(e.crewOf.pos); return; }
      e.pos.x += 2.5; collide(e.pos, 0.42); e.pos.y = H(e.pos.x, e.pos.z); e.crewOf = null; e.obj.visible = true; e.hp = Math.min(e.hp, 45);
    }
    if (!e.alive) {
      e.dead += dt;
      const gy = H(e.pos.x, e.pos.z);
      if (V) { if (e.pos.y > gy) { e.pos.y = Math.max(gy, e.pos.y - 18 * dt); e.obj.position.y = e.pos.y; e.obj.rotation.z += dt * 0.5; } }
      else { e.obj.rotation.x = -Math.min(1, e.dead / 0.35) * Math.PI / 2; e.obj.position.y = gy + Math.min(1, e.dead / 0.35) * 0.18; }
      if (MODE === 'front' && !e.temp) { if (e.dead > (V ? 32 : e.squad ? 8 : 6) && tickets[e.team] > 0) revive(e); }
      else if (e.dead > (V ? 9 : 5)) { scene.remove(e.obj); e.gone = true; }
      return;
    }
    e.thinkT -= dt; if (e.thinkT <= 0) { e.thinkT = 0.3; think(e); }
    const t = e.target && e.target.alive && !e.target.aboard && !e.target.crewOf ? e.target : null;
    let dt2 = 1e9; if (t) dt2 = Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z);

    if (V === 'plane') {   // always moving: dive at the objective, overshoot, turn round
      tmp.subVectors(e.goal, e.pos); tmp.y = 0; const dg = tmp.length();
      e.passT -= dt; if (e.passT <= 0 && dg < 40) e.passT = 6;
      const want = e.passT > 0 ? e.yaw : Math.atan2(tmp.x, tmp.z), d = Math.atan2(Math.sin(want - e.yaw), Math.cos(want - e.yaw)), dy = Math.max(-T.turn * dt, Math.min(T.turn * dt, d));
      e.yaw += dy; e.pos.x += Math.sin(e.yaw) * T.speed * dt; e.pos.z += Math.cos(e.yaw) * T.speed * dt;
      e.pos.y += (H(e.pos.x, e.pos.z) + T.fly - e.pos.y) * Math.min(1, dt * 0.8);
      e.obj.rotation.z += (Math.max(-0.9, Math.min(0.9, -dy / Math.max(dt, 1e-3) * 0.9)) - e.obj.rotation.z) * Math.min(1, dt * 3);
      e.bombT -= dt;
      if (e.bombT <= 0) {   // release a bomb when passing over an enemy on the ground
        let hit = null;
        if (e.team === 1 && P.alive && Math.hypot(player.pos.x - e.pos.x, player.pos.z - e.pos.z) < 16 && player.pos.y < e.pos.y - 15) hit = player.pos;
        if (!hit) for (const u of units) if (u.alive && u.team !== e.team && !u.T.fly && !u.crewOf && Math.hypot(u.pos.x - e.pos.x, u.pos.z - e.pos.z) < 16) { hit = u.pos; break; }
        if (hit) { e.bombT = 7; shellHit(new THREE.Vector3(hit.x + (Math.random() - .5) * 6, hit.y + 0.3, hit.z + (Math.random() - .5) * 6), e.team, 130 * (e.team === 1 ? DIFF[OPT.diff].dmg : 1)); }
      }
    } else {
      // where to go: normally the goal; in cover, the cover spot; wounded, away from the enemy; or to a machine to take
      let goal = e.goal, stop = V ? (T.fly ? 4 : 7) : e.squad && order === 'follow' ? 1.2 : MODE === 'surv' ? 0 : 1.5, hurry = false;
      e.low = false;
      if (!V) {
        if (e.fleeT > 0) {
          e.fleeT -= dt; const th = t ? t.pos : player.pos, dx = e.pos.x - th.x, dz = e.pos.z - th.z, d = Math.hypot(dx, dz) || 1;
          goal = _g.set(e.pos.x + dx / d * 20, 0, e.pos.z + dz / d * 20); stop = 0; hurry = true;
          if (e.fleeT <= 0) e.hp = Math.min(T.hp, e.hp + 30);   // patched up, back into the fight
        } else if (e.coverT > 0) {
          e.coverT -= dt; goal = e.cover; stop = 0.7; hurry = true;
          if (Math.hypot(goal.x - e.pos.x, goal.z - e.pos.z) < 1.2) e.low = true;
        } else if (e.board) {
          const v = e.board;
          if (v.dead || v.taken || v === veh) e.board = null;
          else { goal = v.obj.position; stop = 0; hurry = true; if (Math.hypot(goal.x - e.pos.x, goal.z - e.pos.z) < v.D.R + 1.6) { commandeer(e, v); return; } }
        }
        e.obj.scale.y += ((e.low ? 0.7 : 1) - e.obj.scale.y) * Math.min(1, dt * 10);
      }
      tmp.subVectors(goal, e.pos); tmp.y = 0; const dg = tmp.length(); tmp.divideScalar(dg || 1);
      const holdFire = !hurry && t && dt2 < T.range * (V ? 0.4 : 0.55) && (MODE === 'surv' || dg < 9);
      let sp = 0;
      if (dg > stop && !holdFire) {
        sp = T.speed * (t && !V && !hurry ? 0.55 : hurry ? 1.25 : 1); if (e.squad && order === 'follow' && dg > 8) sp = 7.4;
        if (V) {   // machines turn at a limited rate and only roll the way they face
          const want = Math.atan2(tmp.x, tmp.z), d = Math.atan2(Math.sin(want - e.yaw), Math.cos(want - e.yaw));
          e.yaw += Math.max(-T.turn * dt, Math.min(T.turn * dt, d)); sp *= Math.max(0, Math.cos(d));
          tmp.set(Math.sin(e.yaw), 0, Math.cos(e.yaw));
        }
        const bx = e.pos.x, bz = e.pos.z;
        e.pos.addScaledVector(tmp, Math.min(sp * dt, dg));
        if (!T.fly) {
          if (e.sideT > 0) { e.sideT -= dt; e.pos.x += -tmp.z * e.side * sp * dt * 1.2; e.pos.z += tmp.x * e.side * sp * dt * 1.2; }
          collide(e.pos, T.rad || 0.42);
          if (Math.hypot(e.pos.x - bx, e.pos.z - bz) < sp * dt * 0.5 && e.sideT <= 0) { e.sideT = 1.2 + Math.random(); e.side = Math.random() < .5 ? 1 : -1; }
        }
      }
      if (V) {
        if (T.fly) { e.pos.y += (H(e.pos.x, e.pos.z) + T.fly - e.pos.y) * Math.min(1, dt); e.obj.parts.rotor.rotation.y += dt * 26; e.obj.parts.tail.rotation.x += dt * 40; e.obj.rotation.x = sp / T.speed * 0.2; }
      } else {
        if (t && !(e.fleeT > 0)) e.yaw = Math.atan2(t.pos.x - e.pos.x, t.pos.z - e.pos.z); else if (sp > 0) e.yaw = Math.atan2(tmp.x, tmp.z);
        animate(e.obj, sp, dt);
      }
      if (!T.fly) e.pos.y = H(e.pos.x, e.pos.z);
    }
    e.obj.rotation.y = e.yaw; e.obj.position.copy(e.pos);
    e.fire -= dt;
    if (t && e.fire <= 0 && !(e.fleeT > 0)) {
      const aim = Math.atan2(t.pos.x - e.pos.x, t.pos.z - e.pos.z), tv = t.isPlayer ? !!veh : !!t.T.veh;
      chestA.set(e.pos.x + Math.sin(aim) * (T.rad || 0.8), e.pos.y + (V ? (T.fly ? 0.8 : 2.2) : 1.3), e.pos.z + Math.cos(aim) * (T.rad || 0.8));
      if (V === 'tank' || (T.rpg && tv)) {   // a shell or a rocket lands near the target; the blast does the damage
        e.fire = (V ? T.rate : 4.2) * (0.85 + Math.random() * 0.3);
        const miss = 1 + dt2 / 14; tgt.set(t.pos.x + (Math.random() - .5) * miss, t.pos.y + 0.3, t.pos.z + (Math.random() - .5) * miss);
        tracer(chestA.clone(), tgt.clone(), e.team === 1); shellHit(tgt.clone(), e.team, (V ? T.dmg : 190) * (e.team === 1 ? DIFF[OPT.diff].dmg : 1));
        return;
      }
      e.fire = T.rate * (0.8 + Math.random() * 0.6) + (!V && Math.random() < 0.25 ? 1.2 : 0);
      const moving = t.isPlayer ? (playerSpeed > 5 ? 0.6 : 1) * (P.h < 1 ? 0.6 : 1) : t.low ? 0.5 : 1, p = Math.max(0.06, 0.36 * (1 - dt2 / (T.range * 1.25))) * moving * (e.team === 1 ? DIFF[OPT.diff].acc : 1);
      const hit = Math.random() < p;
      tgt.set(t.pos.x, t.pos.y + (t.isPlayer ? P.h : 1.3), t.pos.z); if (!hit) tgt.add(_d.set((Math.random() - .5) * 2.4, (Math.random() - .3) * 1.4, (Math.random() - .5) * 2.4));
      tracer(chestA.clone(), tgt.clone(), e.team === 1);
      if (e.pos.distanceTo(player.pos) < 40) sound('eshot');
      if (hit) { if (t.isPlayer) hurtPlayer(T.dmg * DIFF[OPT.diff].dmg); else damageUnit(t, T.dmg * 2.4, false, false, false); }
    }
  }

  function update(dt) {
    if(mission&&!onCampaign()&&!mission.stage){missionTick(dt);return}
    // player
    let speed = 0;
    if (G.down <= 0) {
      if (keys.ArrowLeft) player.yaw += dt * 2.2; if (keys.ArrowRight) player.yaw -= dt * 2.2;
      fwd.set(Math.sin(player.yaw), 0, Math.cos(player.yaw)); right.set(-Math.cos(player.yaw), 0, Math.sin(player.yaw));
      const mx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + stickV.x, mz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + stickV.z;
      if (veh) { drive(dt, clampN(mx, 1), clampN(mz, 1)); if (veh) speed = Math.abs(veh.speed); }
      else {
        const run = (keys.ShiftLeft || keys.ShiftRight || stickV.z > 0.92) && mz > 0 && !firing && !ads && !crouch, mag = Math.hypot(mx, mz);
        if (mag > 0.12) {
          const cv=campaignVehicle(), travel=cv?(cv.kind==='tank'?12:18):null;
          speed = (travel??(crouch ? 2.2 : ads ? 2.6 : run ? 7.2 : 4.4)) * Math.min(1, mag);
          player.pos.addScaledVector(fwd, mz / Math.max(1, mag) * speed * dt).addScaledVector(right, mx / Math.max(1, mag) * speed * dt);
          collide(player.pos, 0.38, null, onCampaign()?KomgoCampaign.limit:mission?59:MODE==='duel'?48:HALF);
          if(onCampaign()&&KomgoCampaign.chapters[mission.chapter].biome==='river'){
            const a=player.pos;if(Math.abs(a.z)<5.4&&Math.abs(a.x)>4){a.z=Math.sign(a.z||-1)*5.4}
          }else if(mission&&!onCampaign()){
            const a=player.pos;
            a.x=clampN(a.x,24);
            if(Math.abs(a.z+7)<5.4&&Math.abs(a.x)>3.65){
              if(Math.abs(a.z+7)<5.01)a.x=clampN(a.x,3.65);
              else a.z=-7+Math.sign(a.z+7)*5.4;
            }
          }
        }
        if(campaignVehicle()){jumpY=jumpV=0}
        if (jumpY > 0 || jumpV > 0) { jumpV -= 18 * dt; jumpY += jumpV * dt; if (jumpY <= 0) { jumpY = jumpV = 0; sound('step'); } }
        player.pos.y = H(player.pos.x, player.pos.z) + jumpY;
      }
      G.cool -= dt;
      if (!veh && G.reload > 0) { G.reload -= dt; if (G.reload <= 0) { const w = cw(), n = Math.min(w.mag - w.ammo, w.res); w.ammo += n; w.res -= n; hud(); } }
      if (firing && G.cool <= 0) shoot();
    }
    P.h = crouch && !veh ? 0.55 : 1.3;   // how high enemies have to see to hit: crouching hides behind low cover
    player.obj.scale.y += ((crouch && !veh ? 0.68 : 1) - player.obj.scale.y) * Math.min(1, dt * 12);
    if (!veh&&!campaignVehicle()) { const st = Math.floor(player.obj.phase / Math.PI); if (speed > 0.5 && st !== stepN && jumpY === 0) sound('step'); stepN = st; }
    playerSpeed = speed;
    if (veh && veh.D.seat) {   // the player stands in the roof turret (4x4) or the commander's hatch (tank) and turns with the aim
      const s = veh.D.seat, c = Math.cos(veh.yaw), sn = Math.sin(veh.yaw);
      player.obj.position.set(veh.obj.position.x + c * s[0] + sn * s[2], veh.obj.position.y + s[1], veh.obj.position.z - sn * s[0] + c * s[2]);
      player.obj.rotation.y = player.yaw; animate(player.obj, 0, dt);
    } else { player.obj.position.copy(player.pos); player.obj.rotation.y = player.yaw; animate(player.obj, speed, dt); }
    G.recoil = Math.max(0, G.recoil - dt * 1.6); G.sinceHit += dt;
    if(mission){missionTick(dt);return}
    if (MODE==='duel') {
      $('hurt').style.opacity = Math.max(0,+$('hurt').style.opacity-dt*1.4);
      if(room?.active)duelTick(dt);
      return;
    }
    if (G.sinceHit > 5 && G.hp < 100 && G.hp > 0) { G.hp = Math.min(100, G.hp + 9 * dt); hud(); }
    $('hurt').style.opacity = Math.max(0, +$('hurt').style.opacity - dt * 1.4);

    for (const e of units) updateUnit(e, dt);
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {   // keep soldiers apart
      const a = units[i], b = units[j]; if (!a.alive || !b.alive || a.aboard || b.aboard || a.crewOf || b.crewOf || a.T.fly || b.T.fly) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = (a.T.rad || 0.45) + (b.T.rad || 0.45);
      if (d < min && d > 1e-4) { const k = (min - d) / d * 0.5; a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k; }
    }
    units = units.filter(e => !e.gone);

    if (MODE === 'surv') {
      if (queue.length) { spawnT -= dt; if (spawnT <= 0) { spawnWave(queue.shift()); spawnT = 0.9; hud(); } }
      else if (!units.some(e => e.alive)) { waveT += dt; if (waveT > 3.5) { waveT = 0; G.score += 250 * G.wave; nextWave(); } }
    } else updateFront(dt);
    updateSupplies(dt);

    // grenades
    for (const g of grenades) {
      g.fuse -= dt; g.v.y -= 16 * dt; g.obj.position.addScaledVector(g.v, dt); g.obj.rotation.x += dt * 8;
      const gy = H(g.obj.position.x, g.obj.position.z);
      if (g.bomb && g.obj.position.y <= gy + 0.3) g.fuse = 0;
      if (g.obj.position.y < gy + 0.07) { g.obj.position.y = gy + 0.07; g.v.y *= -0.35; g.v.x *= 0.6; g.v.z *= 0.6; }
      if (!g.bomb) {
        const before = g.obj.position.clone(); collide(g.obj.position, 0.1);
        if (before.distanceToSquared(g.obj.position) > 1e-6 && g.obj.position.y < 2) { g.v.x *= -0.4; g.v.z *= -0.4; }
      }
      if (g.fuse <= 0) { scene.remove(g.obj); g.done = true; explode(g.obj.position.clone().setY(gy + 0.5), g.bomb ? 10 : 7, g.bomb ? 260 : 190); }
    }
    for (let i = grenades.length - 1; i >= 0; i--) if (grenades[i].done) grenades.splice(i, 1);
  }

  function effects(dt) {
    for (let i = tracers.length - 1; i >= 0; i--) { const t = tracers[i]; t.life -= dt; if (t.life <= 0) { scene.remove(t); t.geometry.dispose(); tracers.splice(i, 1); } }
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i]; b.life += dt; const k = b.life / 0.45;
      b.scale.setScalar(0.5 + k * b.size * 0.75); b.material.opacity = Math.max(0, 1 - k);
      b.material.color.setHex(k < 0.3 ? 0xffe08a : k < 0.6 ? 0xff8a30 : 0x554a40);
      if (k >= 1) { scene.remove(b); b.geometry.dispose(); b.material.dispose(); blasts.splice(i, 1); }
    }
  }

  function placeCamera() {
    const cp = Math.cos(player.pitch), sp = Math.sin(player.pitch);
    camDir.set(Math.sin(player.yaw) * cp, -sp, Math.cos(player.yaw) * cp);
    right.set(-Math.cos(player.yaw), 0, Math.sin(player.yaw));
    const cv=campaignVehicle(),aim = ads && !veh&&!cv, scope = aim && cw().id === 'sniper';
    tgt.copy(player.pos); tgt.y += veh ? veh.D.cam[0] : cv?3.2:crouch ? 1.18 : 1.62; tgt.addScaledVector(right, veh || cv || scope ? 0 : aim ? 0.42 : 0.62);
    let want = veh ? camDist : cv?7.5:scope ? 0.05 : aim ? 1.7 : 3.3;
    _o.copy(tgt); _d.copy(camDir).negate();   // a wall behind the shoulder pulls the camera in
    if (!veh) for (const o of obstacles) { const t = rayBox(_o, _d, o.min, o.max); if (t < want + 0.3) want = Math.max(0.35, t - 0.3); }
    camNow = scope ? want : camNow + (want - camNow) * 0.35;
    camera.position.copy(tgt).addScaledVector(camDir, -camNow);
    camera.position.y = Math.max(camera.position.y, H(camera.position.x, camera.position.z) + 0.3);
    const fv = aim ? cw().zoom : baseFov; if (Math.abs(fv - fovNow) > 0.05) { fovNow += (fv - fovNow) * 0.3; camera.fov = fovNow; camera.updateProjectionMatrix(); }
    player.obj.visible = cv||scope ? false : !veh || !!veh.D.seat; $('scope').style.display = scope ? 'block' : 'none'; $('cross').style.display = scope ? 'none' : 'block';
    camera.lookAt(tmp.copy(camera.position).add(camDir));
    if(mission&&!onCampaign()&&mission.stage===4&&mission.progress>3){
      const o=island.truck.position;
      player.obj.visible=false;if(partner)partner.obj.visible=false;
      camera.position.set(6,4,45);camera.lookAt(o);$('cross').style.display='none';
    }else if(mission&&!onCampaign()&&!mission.stage){
      const o=island.heli.position;
      camera.position.set(o.x+9,o.y+5,o.z-12);camera.lookAt(o);
      player.obj.visible=false;$('cross').style.display='none';
    }
    sun.target.position.copy(player.pos); sun.position.copy(player.pos).add(tmp.set(30, 60, 22));
  }

  function drawRadar() {
    radar.clearRect(0, 0, 120, 120);
    radar.fillStyle = '#ece6d2'; radar.beginPath(); radar.moveTo(60, 53); radar.lineTo(65, 65); radar.lineTo(55, 65); radar.fill();
    const c = Math.cos(player.yaw), s = Math.sin(player.yaw);
    const dot = (x, z, col, r, sq) => {
      const dx = x - player.pos.x, dz = z - player.pos.z, rx = -(dx * c - dz * s), ry = -(dx * s + dz * c);   // screen right = player right, up = forward
      const d = Math.hypot(rx, ry), m = 54 / 60, k = d * m > 54 ? 54 / d : m;
      radar.fillStyle = col;
      if (sq) radar.fillRect(60 + rx * k - r, 60 + ry * k - r, r * 2, r * 2);
      else { radar.beginPath(); radar.arc(60 + rx * k, 60 + ry * k, r, 0, 7); radar.fill(); }
    };
    if(mission){
      dot(...(onCampaign()?KomgoCampaign.chapters[mission.chapter].route[mission.stage]:Komgo.points[mission.stage]),'#ffca42',4,true);
      if(partner)dot(partner.pos.x,partner.pos.z,'#60edec',5);
      if(onCampaign())for(const v of mission.vehicles||[])if(v.driver<0)dot(v.x,v.z,'#60edec',3,true);
    }
    if (MODE === 'front') { const o = SECT[Math.min(4, front.a)]; dot(o.x, o.z, '#e3b23c', 5, true); }
    for (const e of units) if (e.alive && !e.aboard && !e.crewOf) dot(e.pos.x, e.pos.z, e.team === 0 ? (e.squad ? '#e3b23c' : '#a9bb7a') : e.kind === 'heavy' ? '#ff8a30' : '#c23b2e', e.T.veh ? 4 : e.kind === 'heavy' ? 4 : e.team === 0 ? 2.5 : 3, !!e.T.veh);
  }

  function vehHud() {   // boarding prompt, speed and altitude, touch buttons that only apply to machines
    if(onCampaign()){
      const cv=campaignVehicle(),near=campaignNearVehicle();
      $('prompt').textContent=!touchMode?(cv?'E — descendre • combat à pied':near?'E — monter : '+campaignVehicleName(near):''):'';
      $('vinfo').textContent=cv?campaignVehicleName(cv)+' · Transport · '+Math.round(playerSpeed*3.6)+' km/h':'';
      $('tUse').style.display=cv||near?'block':'none';$('tUse').textContent=cv?'SORTIR':'MONTER';
      for(const id of ['tAim','tCrouch','tJump','tWeap','tUp','tDn'])$(id).style.display=cv||['tUp','tDn'].includes(id)?'none':'block';
      return
    }
    const near = mission || MODE==='duel' || veh || G.down > 0 ? null : nearVeh();
    $('prompt').textContent = near && !touchMode ? 'E — monter : ' + near.D.name : '';
    $('vinfo').textContent = veh ? 'Blindage ' + Math.max(0, Math.round(veh.hp / veh.D.hp * 100)) + ' % · ' + Math.round(Math.abs(veh.speed) * 3.6) + ' km/h' + (veh.D.kind === 'heli' || veh.D.kind === 'plane' ? ' · alt. ' + Math.round(veh.obj.position.y - H(veh.obj.position.x, veh.obj.position.z)) + ' m' : '') : '';
    $('tUse').style.display = veh || near ? 'block' : 'none'; $('tUse').textContent = veh ? 'SORTIR' : 'MONTER';
    const h = veh && veh.D.kind === 'heli' ? 'block' : 'none'; $('tUp').style.display = h; $('tDn').style.display = h;
    for (const id of ['tAim', 'tCrouch', 'tJump', 'tWeap']) $(id).style.display = veh ? 'none' : 'block';
    $('tNade').textContent = veh ? (veh.D.kind === 'plane' ? 'BOMBE' : veh.D.kind === 'heli' ? 'ROQ.' : veh.D.kind === 'tank' ? 'OBUS' : '—') : 'GREN.';
  }
// Mesurer le temps réel, indépendamment du pas de simulation.
let frameStart = 0, sampleTime = 0, sampleCount = 0, fastSamples = 0;
function tuneResolution(now) {
  const ms = now - frameStart;
  frameStart = now;
  if (ms <= 0 || ms > 1000 || document.hidden) {
    sampleCount = sampleTime = fastSamples = 0;
    return;
  }
  sampleTime += ms;
  sampleCount++;
  if (sampleTime < 900 || sampleCount < 3) return;
  const fps = 1000 * sampleCount / sampleTime;
  sampleTime = sampleCount = 0;
  fastSamples = fps > 55 ? fastSamples + 1 : 0;
  const current = renderer.getPixelRatio();
  let next = current;
  if (fps < 38) next = Math.max(0.75, current - (fps < 23 ? 0.5 : 0.25));
  else if (fastSamples >= 10) next = Math.min((OPT.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1), current + 0.25);
  if (next !== current) {
    fastSamples = 0;
    renderer.setPixelRatio(next);
  }
}
  function frame(now) {
    tuneResolution(now);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; fit();
    if (G.running) { update(dt); radarT += dt; if (radarT > 0.08) { radarT = 0; drawRadar(); vehHud(); loopsUpdate(); if (MODE === 'front') squadHud(); } }
    else if (eng && radarT !== -1) { radarT = -1; loopsUpdate(); }
    else if (!G.started) player.yaw += dt * 0.15;   // slow orbit behind the menu
    effects(dt); placeCamera(); renderer.render(scene, camera);
    if (!window.__manual) requestAnimationFrame(frame);
  }
  window.__wh = { mission:()=>mission, supplies, pickups, drop, H, setWeapon, cw, WEAP, jump, state: () => ({ crouch, ads, jumpY, wi, camNow }), setAds: v => ads = v, setCrouch: v => crouch = v, vehicles, useKey, nextWave, enterVeh, veh: () => veh, G, player, frame, units: () => units, keys, SECT, front, tickets: () => tickets, setFiring: v => firing = v };
  hud();
  requestAnimationFrame(frame);
})().catch(err => {
  const s = document.getElementById('err'); if (s) s.textContent = 'Le jeu n\'a pas pu démarrer : ' + err.message;
});
