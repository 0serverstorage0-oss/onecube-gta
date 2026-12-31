// ONECUBE — zonas singulares: Plaza del Sol, Torre OneCube, parques, gasolineras, aparcamientos, obra,
// paseo marítimo y playa, muelle con noria, espigón con faro, puerto, colinas con el rótulo y océano.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M, W = G.World, C = G.City, Kit = G.Kit;
  const TAU = M.TAU, COL = Kit.COL, pset = Kit.pset, gq = Kit.gq, dq = Kit.dq;
  const SP = G.CitySpecial = {};
  const CURB = C.CURB, SW = C.SW;
  C.fountains = []; C.parks = []; C.gasStations = []; C.landmarks = [];
  const GOLD = [1.0, 0.66, 0.2];
  const CYAN = M.hex(0x0ad9fa), IRIS = M.hex(0xe433a1), INK = M.hex(0x25354c);


  // Barandilla recta (alineada a ejes) con su colisión
  function rail(ax, az, bx, bz, y, h, col) {
    const bp = W.B('prop', (ax + bx) / 2, (az + bz) / 2), len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.4));
    pset(bp, col || COL.steel, 0.45, 0.8);
    for (let k = 0; k <= n; k++) { const t = k / n, x = M.lerp(ax, bx, t), z = M.lerp(az, bz, t); bp.box(x - 0.04, y, z - 0.04, x + 0.04, y + h, z + 0.04, 51); }
    for (const yy of [h, h * 0.55]) bp.cylP(ax, y + yy, az, bx, y + yy, bz, 0.035, 0.035, 5, false);
    W.addBox(Math.min(ax, bx) - 0.06, Math.min(az, bz) - 0.06, Math.max(ax, bx) + 0.06, Math.max(az, bz) + 0.06, y, y + h, 2);
  }
  function hedge(ax, az, bx, bz, y, h) {
    const bp = W.B('prop', (ax + bx) / 2, (az + bz) / 2);
    pset(bp, [0.04, 0.10, 0.038], 0.95, 0);
    bp.box(ax, y, az, bx, y + h, bz, 55);
    W.addBox(ax, az, bx, bz, y, y + h, 2);
  }
  function lowWall(ax, az, bx, bz, y, h) {
    const bp = W.B('prop', (ax + bx) / 2, (az + bz) / 2);
    pset(bp, COL.conc, 0.85, 0);
    bp.box(ax, y, az, bx, y + h, bz, 55);
    W.addBox(ax, az, bx, bz, y, y + h, 2);
  }

  // ------------------------------------------------------------------ Plaza del Sol
  function plaza(b, rng) {
    const x0 = b.x0 + SW, x1 = b.x1 - SW, z0 = b.z0 + SW, z1 = b.z1 - SW, cx = b.cx, cz = b.cz, y = CURB;
    const bp = W.B('prop', cx, cz);
    const graphite = M.hex(0x253549), cyan = M.hex(0x14deff), amber = M.hex(0xff9f38);
    // El pavimento repite la esfera de un reloj solar. Los tramos están
    // integrados en el suelo, sin bordes que entorpezcan al jugador.
    gq(x0, z0, x1, z1, y, 9, 0.36, 1.0, 0.4);
    function arc(r, width, start, end, h) {
      const steps = Math.ceil((end - start) * r / 1.15);
      let sa = Math.sin(start), ca = Math.cos(start);
      for (let i = 1; i <= steps; i++) {
        const a = M.lerp(start, end, i / steps), sn = Math.sin(a), cs = Math.cos(a);
        bp.quadP(cx + r*sa, h, cz + r*ca, cx + (r+width)*sa, h, cz + (r+width)*ca,
          cx + (r+width)*sn, h, cz + (r+width)*cs, cx + r*sn, h, cz + r*cs);
        sa = sn; ca = cs;
      }
    }
    for (const r of [12.2, 22.4, 32.8]) {
      pset(bp, graphite, 0.24, 0.64);
      arc(r - 0.25, 0.5, 0, TAU, y + 0.012);
      pset(bp, r === 22.4 ? amber : cyan, 0.24, 0, 1.4);
      for (let k = 0; k < 12; k++) arc(r - 0.044, 0.088, k * TAU/12 + 0.028, (k+1) * TAU/12 - 0.028, y + 0.022);
    }
    for (let k = 0; k < 60; k++) {
      const a = k * TAU/60, major = k % 5 === 0, len = major ? 3 : 0.65;
      const r = 33.4 + len/2, x = cx + Math.sin(a)*r, z = cz + Math.cos(a)*r;
      pset(bp, major ? cyan : graphite, 0.27, 0.25, major ? 1.1 : 0);
      bp.obox(x, y + 0.01, z, major ? 0.072 : 0.09, 0.008, len/2, a, 4);
    }
    pset(bp, graphite, 0.26, 0.68);
    // Peldaños en ambos lados. Fuente.floor usa el mismo perfil.
    bp.lathe([[11.55,0],[11.55,0.22],[10.96,0.22],[10.96,0.46],[10.4,0.46],
      [10.4,0.58],[10.25,0.7],[9.4,0.7],[9.24,0.47],[8.94,0.47],[8.94,0.24],[8.75,0.24],[8.75,0]], cx, y, cz, 128);
    pset(bp, cyan, 0.16, 0, 2.6);
    for (const [r, h] of [[11.56, 0.13], [10.97, 0.37], [10.41, 0.51]])
      bp.cyl(cx, y + h, cz, r, r, 0.046, 128, false, false);
    arc(9.69, 0.075, 0, TAU, y + 0.712);
    for (let k = 0; k < 12; k++) {
      const a = k * TAU / 12, x = cx + Math.sin(a) * 8.55, z = cz + Math.cos(a) * 8.55;
      pset(bp, graphite, 0.18, 0.68);
      bp.cyl(x, y + 0.38, z, 0.19, 0.135, 0.16, 10, false, true);
      pset(bp, cyan, 0.18, 0.08, 1.8);
      bp.cyl(x, y + 0.54, z, 0.12, 0.12, 0.024, 10, false, true);
    }
    W.addCircle(cx, cz, 10.4, y, y + 0.72, 1);
    C.pool = { x: cx, y: y + 0.53, base: y, z: cz, r: 6.4, h: 4.2, ring: 12 };
    C.fountains.push(C.pool);
    pset(bp, graphite, 0.25, 0.72);
    bp.cyl(cx, y + 0.3, cz, 3.4, 3.2, 0.9, 32, false, true);
    bp.cyl(cx, y + 1.2, cz, 2.5, 1.8, 0.8, 32, false, true);
    bp.cyl(cx, y + 2, cz, 1.2, 0.74, 3.95, 12, false, true);
    pset(bp, cyan, 0.24, 0, 2.5);
    for (let k = 0; k < 4; k++) bp.cyl(cx, y + 2.4 + k * 0.84, cz, 1.22 - k * 0.1, 1.2 - k * 0.1, 0.11, 12, true, true);
    W.addCircle(cx, cz, 3.3, y, y + 1.2);
    W.addCircle(cx, cz, 2.2, y + 1.2, y + 2);
    W.addCircle(cx, cz, 1.08, y + 2, y + 5.95);
    // Sol suspendido en un aro, con horizonte de bandas de color.
    const yaw = 0.28, cs = Math.cos(yaw), sn = Math.sin(yaw), sy = y + 10.2;
    bp.setM(G.Geo.mat(cx, sy, cz, yaw));
    const radius = 3.18;
    for (let i = 0; i < 15; i++) {
      const a = M.lerp(-1, 1, i / 15), b = M.lerp(-1, 1, (i + 1) / 15);
      const bottom = Math.asin(a + Math.max(0, 0.042 - 0.005*i)) / Math.PI + 0.5;
      const top = Math.asin(b) / Math.PI + 0.5;
      const sun = [1, 0.012 + 0.75 * b ** 2 * (b > 0 ? 1 : 0), 0.022 + 0.32 * Math.max(0, -b)];
      pset(bp, sun, 0.3, 0.16, 1.65);
      bp.sphere(0, 0, 0, radius, radius, radius, 40, 3, 1 - top, 1 - bottom);
    }
    for (let i = 0; i < 48; i++) {
      const a = TAU * i/48, b = TAU * (i+1)/48;
      const x = Math.cos(a)*4.3, u = Math.cos(b)*4.3, y0 = Math.sin(a)*4.3, y1 = Math.sin(b)*4.3;
      pset(bp, graphite, 0.22, 0.72);
      bp.cylP(x, y0, 0, u, y1, 0, 0.26, 0.26, 10, false);
      pset(bp, i % 12 < 2 ? amber : cyan, 0.2, 0, 2.5);
      for (const side of [-0.25, 0.25]) bp.cylP(x, y0, side, u, y1, side, 0.075, 0.075, 5, false);
      const mid = (x + u)/2;
      W.addOBox(cx + cs*mid, cz - sn*mid, Math.abs(u - x)/2 + 0.22, 0.32, yaw, sy + Math.min(y0, y1) - 0.22, sy + Math.max(y0, y1) + 0.22);
    }
    bp.setM(null);
    // El coche volador puede rozar la escultura o pasar sobre ella.
    for (let k = -3; k <= 3; k++) {
      W.addCircle(cx, cz, Math.sqrt(radius * radius - k * k), sy + k - 0.5, sy + k + 0.5);
    }
    W.addLight(cx + 5, y + 9, cz + 5, 15, GOLD, 1.5); W.addLight(cx - 5, y + 9, cz - 5, 15, GOLD, 1.5);
    for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * TAU; W.addLight(cx + Math.sin(a) * 8, y + 2.2, cz + Math.cos(a) * 8, 16, [0.5, 0.8, 1.0], 0.8); }
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; Kit.place('lampDeco', cx + Math.sin(a) * 21, y, cz + Math.cos(a) * 21, a, { col: k % 3 ? cyan : amber }); }
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) / 8 * TAU, bx = cx + Math.sin(a) * 15.5, bz = cz + Math.cos(a) * 15.5;
      const br = Kit.place('bench', bx, y, bz, a + Math.PI, null);
      C.benches.push({ x: bx, z: bz, yaw: a + Math.PI, br: br });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      for (let k = 0; k < 3; k++) Kit.tree('palm', cx + sx * (40 + (k === 1 ? 5 : 0)), y, cz + sz * (36 - k * 6 + (k === 2 ? 14 : 0)), rng.range(0.9, 1.1), rng.int(0, 99999));
      Kit.place('planter', cx + sx * 30, y, cz + sz * 41, 0, null); Kit.place('planter', cx + sx * 45.5, y, cz + sz * 18, 0, null);
      Kit.place('bin', cx + sx * 24, y, cz + sz * 24, 0, null);
    }
    C.landmarks.push({ id: 'plaza', name: 'Plaza del Sol', x: cx, z: cz });
    C.spawn = { x: cx + 6, z: cz + 30, yaw: Math.PI };
  }

  // Edificio de reserva si no se puede cargar el GLB de Torre Capibara.
  function torre(b, rng) {
    const x0 = b.x0 + SW + 2, x1 = b.x1 - SW - 2, z0 = b.z0 + SW + 2, z1 = b.z1 - SW - 2, cx = b.cx, cz = b.cz, base = CURB, T = G.Tex;
    gq(b.x0 + SW, b.z0 + SW, b.x1 - SW, b.z1 - SW, base, 9, 0.95, 1, 0.4);
    const bf = W.B('fac', cx, cz), bp = W.B('prop', cx, cz), bs = W.B('sign', cx, cz);
    const po = { bay: 4.2, floorH: 4.4, wall: 7, seed: 0.31, style: 6, gH: 9, shopBay: 7, glassMetal: 0.7, litBias: 0.6, glassTint: 5, roof: 9, tint: [0.75, 0.74, 0.72] };
    const pH = 9 + 3 * 4.4;
    Kit.mass(bf, x0, z0, x1, z1, base, base + pH, po, 15, 15, base);
    Kit.plain(bf, 7, [0.6, 0.6, 0.6], 9); Kit.parapet(bf, x0, z0, x1, z1, base + pH, 1.2, 0.4);
    W.addBox(x0, z0, x1, z1, 0, base + pH + 1.2);
    for (const sd of Kit.SIDES) {
      const ab = Kit.sideAB(sd[0], x0, z0, x1, z1), mx = (ab[0][0] + ab[1][0]) / 2, mz = (ab[0][1] + ab[1][1]) / 2;
      W.addLight(mx + sd[1] * 3, base + 4, mz + sd[2] * 3, 18, COL.shopWarm, 0.9);
      Kit.sign(bs, mx + sd[1] * 0.2, base + 15, mz + sd[2] * 0.2, 3.6, 14.4, Math.atan2(sd[1], sd[2]), T.signsV[20], 0, 0.11 * sd[0], 2.6);
      W.addLight(mx + sd[1] * 5, base + 13, mz + sd[2] * 5, 20, GOLD, 0.8);
    }
    const so = { bay: 3.0, floorH: 3.9, wall: 4, seed: 0.77, style: 2, gH: 0, glassMetal: 0.95, litBias: -0.2, glassTint: 5, roof: 8, tint: [0.2, 0.21, 0.23] };
    let hx = 27, hz = 25, y = base + pH;
    const tiers = [22, 18, 14, 10, 7];
    for (let t = 0; t < tiers.length; t++) {
      const y1 = y + tiers[t] * 3.9, ax = cx - hx, bx = cx + hx, az = cz - hz, bz = cz + hz;
      Kit.mass(bf, ax, az, bx, bz, y, y1, so, 15, 0, base + pH);
      W.addBox(ax, az, bx, bz, y, y1);
      for (const c of [[ax, az], [bx, az], [bx, bz], [ax, bz]]) Kit.glow(bp, c[0], y, c[1], c[0], y1, c[1], 0.24, GOLD, 3.0, 3, 0.1 * t);
      Kit.plain(bf, 4, [0.2, 0.21, 0.23], 8); Kit.parapet(bf, ax, az, bx, bz, y1, 0.9, 0.3);
      const yy = y1 + 1.0;
      Kit.glow(bp, ax, yy, bz, bx, yy, bz, 0.18, GOLD, 3.4, 3, 0.2 * t); Kit.glow(bp, bx, yy, bz, bx, yy, az, 0.18, GOLD, 3.4, 3, 0.2 * t);
      Kit.glow(bp, bx, yy, az, ax, yy, az, 0.18, GOLD, 3.4, 3, 0.2 * t); Kit.glow(bp, ax, yy, az, ax, yy, bz, 0.18, GOLD, 3.4, 3, 0.2 * t);
      y = y1; hx -= 3.6; hz -= 3.2;
    }
    // corona: mirador, halo solar y aguja
    Kit.cylMass(bf, cx, cz, 8.5, y, y + 11, { bay: 2.8, floorH: 3.6, wall: 4, seed: 0.5, style: 2, gH: 0, glassMetal: 0.9, litBias: 0.5, glassTint: 5, roof: 8, tint: [0.2, 0.21, 0.23] }, 24, y);
    const hy = y + 7.5, HR = 15.5;
    let px = 0, pz = 0;
    for (let k = 0; k <= 48; k++) {
      const a = k / 48 * TAU, x = cx + Math.cos(a) * HR, z = cz + Math.sin(a) * HR;
      if (k > 0) { pset(bp, GOLD, 0.3, 0, 5.0, 3 + ((k / 48) % 1) * 0.5); bp.cylP(px, hy, pz, x, hy, z, 0.75, 0.75, 7, false); }
      px = x; pz = z;
    }
    pset(bp, COL.steel, 0.4, 0.8);
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; bp.cylP(cx + Math.cos(a) * 8.4, y + 4, cz + Math.sin(a) * 8.4, cx + Math.cos(a) * HR, hy, cz + Math.sin(a) * HR, 0.2, 0.2, 5, false); }
    bp.cyl(cx, y + 11, cz, 1.1, 0.12, 46, 8, false, false);
    pset(bp, [1, 0.06, 0.04], 0.4, 0, 10, 2.3);
    bp.sphere(cx, y + 57, cz, 0.5, 0.5, 0.5, 8, 5); bp.sphere(cx, y + 34, cz, 0.45, 0.45, 0.45, 8, 5);
    C.landmarks.push({ id: 'torre', name: 'Torre OneCube', x: cx, z: cz, h: y + 57 });
    SP.torreTop = y + 11;
  }

  // ------------------------------------------------------------------ parques
  function park(b, rng, variant) {
    const x0 = b.x0 + SW, x1 = b.x1 - SW, z0 = b.z0 + SW, z1 = b.z1 - SW, cx = b.cx, cz = b.cz, y = CURB, pw = 2.3, ph = 8, veg = G.Q.veg;
    const gr = (ax, az, bx, bz) => gq(ax, az, bx, bz, y, 4, 0.92 + 0.16 * rng.next(), 0.3, 0.7);
    const pa = (ax, az, bx, bz) => gq(ax, az, bx, bz, y, variant === 2 ? 6 : 3, 1.0, 0.85, 0.5);
    gr(x0, z0, cx - ph, cz - ph); gr(cx + ph, z0, x1, cz - ph); gr(x0, cz + ph, cx - ph, z1); gr(cx + ph, cz + ph, x1, z1);
    for (const q of [[z0, cz - ph], [cz + ph, z1]]) { gr(cx - ph, q[0], cx - pw, q[1]); pa(cx - pw, q[0], cx + pw, q[1]); gr(cx + pw, q[0], cx + ph, q[1]); }
    for (const q of [[x0, cx - ph], [cx + ph, x1]]) { gr(q[0], cz - ph, q[1], cz - pw); pa(q[0], cz - pw, q[1], cz + pw); gr(q[0], cz + pw, q[1], cz + ph); }
    gq(cx - ph, cz - ph, cx + ph, cz + ph, y, variant === 2 ? 5 : 3, 1.05, 0.85, 0.5);
    const bp = W.B('prop', cx, cz);
    if (variant === 0) {                                   // templete de música
      pset(bp, M.hex(0xd8d2c4), 0.6, 0);
      bp.cyl(cx, y, cz, 6.1, 6.1, 0.25, 8, false, true); bp.cyl(cx, y + 0.25, cz, 5.2, 5.2, 0.25, 8, false, true);
      W.addCircle(cx, cz, 6.0, y, y + 0.25); W.addCircle(cx, cz, 5.1, y, y + 0.5);
      pset(bp, COL.white, 0.5, 0.2);
      for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU, x = cx + Math.cos(a) * 4.6, z = cz + Math.sin(a) * 4.6; bp.cyl(x, y + 0.5, z, 0.11, 0.11, 3.2, 6, false, false); W.addCircle(x, z, 0.14, y, y + 4); }
      bp.cyl(cx, y + 3.55, cz, 5.6, 5.8, 0.15, 8, true, false);
      pset(bp, COL.teal, 0.5, 0.3); bp.cyl(cx, y + 3.7, cz, 5.8, 0.3, 2.3, 8, false, false);
      pset(bp, [1, 0.85, 0.6], 0.4, 0, 4, 1); bp.cyl(cx, y + 3.45, cz, 1.2, 1.2, 0.1, 10, true, false);
      W.addLight(cx, y + 3.2, cz, 15, COL.shopWarm, 1.0);
    } else if (variant === 1) {                            // estanque
      pset(bp, M.hex(0x8f897c), 0.7, 0);
      bp.lathe([[11.6, 0], [11.6, 0.34], [11.2, 0.42], [10.7, 0.42], [10.6, 0.2]], cx, y, cz, 36);
      pset(bp, [0.01, 0.05, 0.045], 0.05, 0.3); bp.cyl(cx, y + 0.26, cz, 10.65, 10.65, 0.01, 36, false, true);
      W.addCircle(cx, cz, 11.6, y, y + 0.45);
      C.fountains.push({ x: cx, y: y + 0.3, z: cz, r: 0.5, h: 6.5, ring: 1 });
      for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.4; W.addLight(cx + Math.cos(a) * 9, y + 1.2, cz + Math.sin(a) * 9, 12, [0.4, 0.85, 1.0], 0.5); }
    } else {                                               // zona de juegos
      const sw = (x, z) => {                               // columpio
        pset(bp, M.hex(0x1f5fbf), 0.5, 0.5);
        for (const s of [-1.7, 1.7]) { bp.cylP(x + s, y, z - 1.1, x + s, y + 2.4, z, 0.05, 0.05, 5, false); bp.cylP(x + s, y, z + 1.1, x + s, y + 2.4, z, 0.05, 0.05, 5, false); }
        bp.cylP(x - 1.7, y + 2.4, z, x + 1.7, y + 2.4, z, 0.05, 0.05, 5, false);
        for (const s of [-0.75, 0.75]) {
          pset(bp, COL.steel, 0.5, 0.8); bp.cylP(x + s - 0.22, y + 2.4, z, x + s - 0.22, y + 0.55, z, 0.012, 0.012, 3, false); bp.cylP(x + s + 0.22, y + 2.4, z, x + s + 0.22, y + 0.55, z, 0.012, 0.012, 3, false);
          pset(bp, COL.red, 0.6, 0); bp.box(x + s - 0.26, y + 0.5, z - 0.1, x + s + 0.26, y + 0.55, z + 0.1);
        }
        W.addCircle(x - 1.7, z, 0.12, y, y + 2.4); W.addCircle(x + 1.7, z, 0.12, y, y + 2.4);
      };
      sw(cx - 3.2, cz - 3.5);
      // tobogán
      pset(bp, COL.yellow, 0.5, 0.2); bp.box(cx + 2, y + 1.5, cz + 2, cx + 3.4, y + 1.6, cz + 3.4);
      for (const q of [[2, 2], [3.4, 2], [2, 3.4], [3.4, 3.4]]) bp.cyl(cx + q[0], y, cz + q[1], 0.05, 0.05, 2.5, 5, false, false);
      pset(bp, COL.red, 0.35, 0.3); bp.boxF(cx + 2.7, y + 0.82, cz + 0.3, 0.42, 0, 0, 0, 0.03, 0, 0, 0.75, 1.75);
      pset(bp, COL.steel, 0.5, 0.8); for (let k = 0; k < 5; k++) bp.box(cx + 2.3, y + 0.25 + k * 0.28, cz + 3.4, cx + 3.1, y + 0.29 + k * 0.28, cz + 3.6 + k * 0.08);
      W.addBox(cx + 1.9, cz - 1.5, cx + 3.5, cz + 3.6, y, y + 1.5, 2);
      // balancín
      pset(bp, COL.green, 0.5, 0.3); bp.boxF(cx - 3, y + 0.62, cz + 4, 1.6, 0.22, 0, 0, 0.04, 0, 0, 0, 0.12);
      pset(bp, COL.steel, 0.5, 0.8); bp.cyl(cx - 3, y, cz + 4, 0.08, 0.08, 0.6, 6, false, false);
      Kit.place('lampDeco', cx + 6.5, y, cz - 6.5, 0, null); Kit.place('lampDeco', cx - 6.5, y, cz + 6.5, 0, null);
    }
    // arbolado, césped y flores
    const nT = Math.round((variant === 2 ? 20 : 34) * veg);
    for (let k = 0, placed = 0; k < nT * 4 && placed < nT; k++) {
      const px = rng.range(x0 + 2.5, x1 - 2.5), pz = rng.range(z0 + 2.5, z1 - 2.5);
      if (Math.abs(px - cx) < pw + 2.4 || Math.abs(pz - cz) < pw + 2.4) continue;
      if (Math.abs(px - cx) < ph + 5.5 && Math.abs(pz - cz) < ph + 5.5) continue;
      const r = rng.next(), type = r < 0.66 ? 'broad' : (r < 0.78 ? 'cypress' : (r < 0.88 ? 'palm' : 'bush'));
      Kit.tree(type, px, y, pz, type === 'broad' ? rng.range(0.95, 1.4) : rng.range(0.85, 1.15), rng.int(0, 99999)); placed++;
    }
    const FLOWER = [[1.6, 0.5, 0.7], [1.7, 1.5, 0.4], [1.5, 1.5, 1.5], [1.5, 0.6, 1.5], [1.7, 0.8, 0.3]];
    for (let k = Math.round(170 * veg); k > 0; k--) {
      const px = rng.range(x0 + 1, x1 - 1), pz = rng.range(z0 + 1, z1 - 1);
      if (Math.abs(px - cx) < pw + 0.5 || Math.abs(pz - cz) < pw + 0.5 || (Math.abs(px - cx) < ph + 0.5 && Math.abs(pz - cz) < ph + 0.5)) continue;
      const nearPath = Math.min(Math.abs(Math.abs(px - cx) - pw), Math.abs(Math.abs(pz - cz) - pw)) < 1.6;
      Kit.grass(px, y, pz, rng.range(0.3, 0.55), rng.int(0, 99999), nearPath && rng.chance(0.7) ? rng.pick(FLOWER) : null);
    }
    // farolas, bancos y papeleras a lo largo de los caminos
    const arms = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (const a of arms) {
      const maxD = (a[0] ? (x1 - x0) : (z1 - z0)) / 2 - 3;
      let side = 1;
      for (let d = ph + 4; d < maxD; d += 14) {
        const ox = a[0] ? 0 : side * (pw + 0.75), oz = a[0] ? side * (pw + 0.75) : 0;
        Kit.place('lampDeco', cx + a[0] * d + ox, y, cz + a[1] * d + oz, 0, null);
        if (d + 7 < maxD) {
          const bx = cx + a[0] * (d + 7) - ox * 1.15, bz = cz + a[1] * (d + 7) - oz * 1.15;
          const yaw = Math.atan2(ox, oz);                 // mira hacia el camino
          const br = Kit.place('bench', bx, y, bz, yaw, null);
          C.benches.push({ x: bx, z: bz, yaw: yaw, br: br });
          if (rng.chance(0.5)) Kit.place('bin', bx + (a[0] ? 1.6 : 0), y, bz + (a[0] ? 0 : 1.6), 0, null);
        }
        side = -side;
      }
    }
    // seto perimetral con accesos en los caminos
    for (const zz of [z0 + 0.5, z1 - 0.5]) { hedge(x0 + 0.2, zz - 0.4, cx - 4, zz + 0.4, y, 0.9); hedge(cx + 4, zz - 0.4, x1 - 0.2, zz + 0.4, y, 0.9); }
    for (const xx of [x0 + 0.5, x1 - 0.5]) { hedge(xx - 0.4, z0 + 0.9, xx + 0.4, cz - 4, y, 0.9); hedge(xx - 0.4, cz + 4, xx + 0.4, z1 - 0.9, y, 0.9); }
    C.parks.push({ x0: x0, x1: x1, z0: z0, z1: z1, cx: cx, cz: cz, pw: pw });
  }

  // ------------------------------------------------------------------ gasolineras
  function gas(b, rng, front, brand) {
    const x0 = b.x0 + SW, x1 = b.x1 - SW, z0 = b.z0 + SW, z1 = b.z1 - SW, cx = b.cx, cz = b.cz, y = CURB, sg = front === 0 ? 1 : -1, T = G.Tex;
    const wx = (lx) => cx + sg * lx, wz = (lz) => cz + sg * lz;
    const rect = (ax, az, bx, bz) => [Math.min(wx(ax), wx(bx)), Math.min(wz(az), wz(bz)), Math.max(wx(ax), wx(bx)), Math.max(wz(az), wz(bz))];
    gq(x0, z0, x1, z1, y, 8, 0.86, 0.95, 0.7);
    const bp = W.B('prop', cx, cz), bf = W.B('fac', cx, cz), bs = W.B('sign', cx, cz), yawF = front === 0 ? 0 : Math.PI;
    const c0 = 6, hx = 14, hz = 6, ch = 5.3;
    let r = rect(-hx, c0 - hz, hx, c0 + hz);
    pset(bp, INK, 0.3, 0.61); bp.box(r[0], y + ch, r[1], r[2], y + ch + 0.9, r[3]);
    W.addBox(r[0], r[1], r[2], r[3], y + ch, y + ch + 0.9);
    // Marquesina de recarga. Paneles fotovoltaicos con juntas y testigos
    // sobre cada calle de servicio. Se distinguen también desde el Aero.
    for (let ix = 0; ix < 14; ix++) for (let iz = 0; iz < 3; iz++) {
      const x = cx - 13.92 + 2*ix, z = r[1] + 0.08 + 4*iz;
      pset(bp, [0.015, 0.056, 0.12], 0.12, 0.58);
      bp.box(x, y+ch+0.9, z, x+1.84, y+ch+0.96, z+3.84, 4);
    }
    for (const side of [-1, 1]) {
      const z = wz(c0 + side * hz);
      for (let k = 0; k < 5; k++) {
        const x = cx + (k - 2)*6;
        pset(bp, INK, 0.32, 0.68);
        bp.box(x-1.3, y+ch+0.04, z-0.11, x+1.3, y+ch+0.87, z+0.11);
        for (const dx of [-0.5, 0, 0.5]) {
          pset(bp, CYAN, 0.22, 0, 2.2, 4 + (dx+0.5)*0.08);
          for (const sign of [-1,1]) bp.cylP(x+dx, y+ch+0.25, z, x+dx+sign*0.2, y+ch+0.63, z, 0.145, 0.14, 6, false);
        }
      }
    }
    pset(bp, brand, 0.4, 0, 2.4, 3); bp.box(r[0] - 0.05, y + ch + 0.25, r[1] - 0.05, r[2] + 0.05, y + ch + 0.6, r[3] + 0.05, 51);
    pset(bp, [1, 0.97, 0.9], 0.4, 0, 7, 1);
    for (const lx of [-10.5, -3.5, 3.5, 10.5]) for (const lz of [c0 - 3, c0 + 3]) { const q = rect(lx - 1.2, lz - 0.6, lx + 1.2, lz + 0.6); bp.box(q[0], y + ch - 0.04, q[1], q[2], y + ch, q[3], 8); }
    for (const lx of [-9, -3, 3, 9]) {
      W.addLight(wx(lx), y + ch - 0.5, wz(c0), 17, [0.52, 0.83, 1], 1.2);
      let q = rect(lx - 0.6, c0 - 4.2, lx + 0.6, c0 + 4.2);
      pset(bp, COL.conc, 0.85, 0); bp.box(q[0], y, q[1], q[2], y + 0.16, q[3], 55);
      for (const lz of [c0 - 3.6, c0 + 3.6]) {
        if (Math.abs(lx) < 8) break;
        const k = rect(lx - 0.22, lz - 0.22, lx + 0.22, lz + 0.22);
        pset(bp, INK, 0.32, 0.6); bp.box(k[0], y, k[1], k[2], y + ch, k[3], 51); W.addBox(k[0], k[1], k[2], k[3], 0, y + ch);
        pset(bp, CYAN, 0.19, 0, 2.1, 3);
        bp.box(k[0]+0.1, y+0.35, k[1]-0.016, k[2]-0.1, y+ch-0.15, k[3]+0.016, 3);
      }
      for (const lz of [c0 - 1.6, c0 + 1.6]) {
        q = rect(lx - 0.36, lz - 0.28, lx + 0.36, lz + 0.28);
        pset(bp, INK, 0.28, 0.48); bp.box(q[0], y + 0.16, q[1], q[2], y + 1.85, q[3], 55);
        for (const side of [-1,1]) {
          const x = wx(lx) + side*0.37, z = wz(lz);
          pset(bp, COL.black, 0.5, 0.2);
          bp.cylP(x, y+1.53, z, x+0.16*side, y+0.53, z+0.11, 0.038, 0.038, 6, false);
          bp.cylP(x+0.16*side, y+0.53, z+0.11, x, y+0.87, z-0.14, 0.038, 0.038, 6, false);
          pset(bp, CYAN, 0.25, 0.1, 1.7);
          bp.box(x-0.018, y+0.79, z-0.21, x+0.018, y+0.96, z+0.07);
        }
        pset(bp, brand, 0.4, 0.2); bp.box(q[0] - 0.02, y + 1.5, q[1] - 0.02, q[2] + 0.02, y + 1.87, q[3] + 0.02, 55);
        pset(bp, [0.3, 1, 0.6], 0.3, 0, 2.2, 0); bp.box(q[0] - 0.03, y + 1.05, q[1] + 0.08, q[2] + 0.03, y + 1.4, q[3] - 0.08, 3);
        W.addBox(q[0], q[1], q[2], q[3], 0, y + 1.85);
      }
      for (let k = 0; k < 2; k++) dq(wx(lx + 3 + rng.range(-1, 1)), wz(c0 + rng.range(-3, 3)), 1.1, 1.1, rng.range(0, TAU), T.decalUV(9), [1, 1, 1, 0.8], 0, 0.25, y);
    }
    // tienda
    r = rect(-13, -37, 13, -24);
    const so = { bay: 3.2, floorH: 4.8, wall: 4, seed: rng.next(), style: 0, gH: 4.8, shopBay: 4.3, glassMetal: 0.2, litBias: 0.6, glassTint: 0, roof: 8, tint: [0.92, 0.93, 0.95] };
    Kit.mass(bf, r[0], r[1], r[2], r[3], y, y + 4.8, so, 1 << front, 1 << front, y);
    Kit.plain(bf, 4, [0.85, 0.86, 0.88], 8); Kit.parapet(bf, r[0], r[1], r[2], r[3], y + 4.8, 0.7, 0.25);
    W.addBox(r[0], r[1], r[2], r[3], 0, y + 5.5);
    Kit.sign(bs, wx(0), y + 5.4, wz(-24) + sg * 0.3, 9, 2.25, yawF, T.signsH[5], 0, 0.42, 2.2);
    pset(bp, COL.black, 0.5, 0.3); bp.box(wx(0) - 4.7, y + 4.2, wz(-24) + sg * 0.05 - 0.2, wx(0) + 4.7, y + 6.6, wz(-24) + sg * 0.05 + 0.2);
    W.addLight(wx(0), y + 3, wz(-20), 15, COL.shopCool, 0.9); W.addLight(wx(0), y + 5.5, wz(-21), 12, [1, 0.25, 0.2], 0.5);
    // tótem de precios
    const tx = wx(-36), tz = wz(35);
    pset(bp, COL.dark, 0.5, 0.5); bp.box(tx - 1.3, y, tz - 0.3, tx + 1.3, y + 8.6, tz + 0.3);
    Kit.sign(bs, tx, y + 5.2, tz + 0.32, 2.3, 4.6, 0, T.adsP[rng.int(0, 7)], 2, 0.2, 2.0); Kit.sign(bs, tx, y + 5.2, tz - 0.32, 2.3, 4.6, Math.PI, T.adsP[rng.int(0, 7)], 2, 0.5, 2.0);
    pset(bp, brand, 0.4, 0, 3.2, 3); bp.box(tx - 1.33, y + 7.8, tz - 0.33, tx + 1.33, y + 8.4, tz + 0.33, 51);
    W.addBox(tx - 1.3, tz - 0.3, tx + 1.3, tz + 0.3, 0, y + 8.6); W.addLight(tx, y + 5, tz + sg * 3, 13, brand, 0.6);
    for (const q of [[-38, -34], [38, -34], [38, 34]]) Kit.place('lamp', wx(q[0]), y, wz(q[1]), yawF + (q[0] < 0 ? Math.PI / 2 : -Math.PI / 2), { col: COL.cool, arm: 2.6 });
    for (const lx of [-20, 20]) Kit.place('bin', wx(lx), y, wz(-22.5), 0, null);
    C.gasStations.push({ x: wx(0), z: wz(c0), r: 13, name: 'Gasolinera' });
    C.parkSpots.push({ x: wx(-22), z: wz(-18), yaw: 0, lot: true, d: b.district }, { x: wx(24), z: wz(-18), yaw: Math.PI, lot: true, d: b.district });
  }

  // ------------------------------------------------------------------ aparcamientos en superficie
  function parking(b, rng) {
    const x0 = b.x0 + SW, x1 = b.x1 - SW, z0 = b.z0 + SW, z1 = b.z1 - SW, cx = b.cx, cz = b.cz, y = CURB, T = G.Tex;
    gq(x0, z0, x1, z1, y, 1, 0.82, 1.0, 0.7);
    const bw = 2.7, bd = 5.2, rows = [];
    // filas: [z inicial, profundidad (1 fila o 2 enfrentadas)]
    const D = z1 - z0 - 2.4, nd = Math.max(0, Math.floor((D - 2 * bd - 7) / (2 * bd + 7)));
    const aisle = (D - 2 * bd - nd * 2 * bd) / (nd + 1);
    let z = z0 + 1.2;
    rows.push([z, 1]); z += bd + aisle;
    for (let k = 0; k < nd; k++) { rows.push([z, 2]); z += 2 * bd + aisle; }
    rows.push([z, 1]);
    const nb = Math.floor((x1 - x0 - 9) / bw), xs0 = cx - nb * bw / 2;
    const W4 = [0.56, 0.85, 0.94, 1];
    const guide = W.B('prop', cx, cz);
    for (const side of [-1, 1]) {
      const z = side > 0 ? z1-0.35 : z0+0.35;
      for (const sign of [-1,1]) {
        const x0g = sign < 0 ? x0+0.55 : cx+5.1, x1g = sign < 0 ? cx-5.1 : x1-0.55;
        pset(guide, side > 0 ? CYAN : IRIS, 0.31, 0, 1.7, 3);
        guide.box(x0g, y+0.5, z-0.055, x1g, y+0.54, z+0.055);
      }
    }
    for (const rw of rows) {
      const len = rw[1] * bd, zc = rw[0] + len / 2;
      for (let k = 0; k <= nb; k++) dq(xs0 + k * bw, zc, 0.05, len / 2, 0, null, W4, 0.5, 0.55, y);
      if (rw[1] === 2) dq(cx, zc, nb * bw / 2, 0.05, 0, null, W4, 0.5, 0.55, y);
      for (let k = 0; k < nb; k++) for (let q = 0; q < rw[1]; q++) {
        C.parkSpots.push({ x: xs0 + (k + 0.5) * bw, z: rw[0] + (q + 0.5) * bd, yaw: rng.chance(0.5) ? 0 : Math.PI, lot: true, d: b.district });
      }
      if (rw[1] === 2) for (const lx of [-0.3, 0.3]) Kit.place('lamp', cx + lx * (x1 - x0), y, zc, 0, { double: true, arm: 3.0, h: 9, col: COL.cool });
    }
    for (let k = 0; k < 14; k++) { const s = rng.range(0.7, 1.5); dq(rng.range(x0 + 4, x1 - 4), rng.range(z0 + 3, z1 - 3), s, s, rng.range(0, TAU), T.decalUV(9), [1, 1, 1, 0.75], 0, 0.25, y); }
    // murete perimetral con dos accesos
    for (const zz of [z0 + 0.15, z1 - 0.55]) { lowWall(x0, zz, cx - 5, zz + 0.4, y, 0.5); lowWall(cx + 5, zz, x1, zz + 0.4, y, 0.5); }
    lowWall(x0, z0 + 0.55, x0 + 0.4, z1 - 0.55, y, 0.5); lowWall(x1 - 0.4, z0 + 0.55, x1, z1 - 0.55, y, 0.5);
    dq(cx, z1 - 3.4, 1.3, 1.3, Math.PI, T.decalUV(12), W4, 0.4, 0.55, y); dq(cx, z0 + 3.4, 1.3, 1.3, 0, T.decalUV(12), W4, 0.4, 0.55, y);
    // caseta y rótulo
    const bp = W.B('prop', cx, cz), bs = W.B('sign', cx, cz);
    pset(bp, COL.white, 0.6, 0.1); bp.box(cx + 6, y, z1 - 3.2, cx + 8.4, y + 2.5, z1 - 0.8, 55);
    pset(bp, [0.04, 0.06, 0.07], 0.1, 0.2); bp.box(cx + 5.98, y + 1.0, z1 - 2.9, cx + 8.42, y + 2.0, z1 - 1.1, 3);
    pset(bp, COL.dark, 0.5, 0.4); bp.box(cx + 5.8, y + 2.5, z1 - 3.4, cx + 8.6, y + 2.62, z1 - 0.6);
    W.addBox(cx + 6, z1 - 3.2, cx + 8.4, z1 - 0.8, 0, y + 2.6);
    const p0 = bp.n, s0 = bs.n;
    pset(bp, COL.steel, 0.5, 0.7); bp.cyl(cx - 6.5, y, z1 - 1, 0.1, 0.08, 7.5, 8, false, false);
    pset(bp, COL.black, 0.5, 0.3); bp.box(cx - 7.2, y + 2.6, z1 - 1.1, cx - 5.8, y + 7.5, z1 - 0.9);
    Kit.sign(bs, cx - 6.5, y + 5.05, z1 - 0.88, 1.2, 4.8, 0, T.signsV[30], 0, 0.3, 2.3); Kit.sign(bs, cx - 6.5, y + 5.05, z1 - 1.12, 1.2, 4.8, Math.PI, T.signsV[30], 0, 0.3, 2.3);
    const col = W.addCircle(cx - 6.5, z1 - 1, 0.14, y, y + 7.5);
    const light = W.addLight(cx - 6.5, y + 4.5, z1 + 0.6, 11, [0.25, 0.45, 1.0], 0.7);
    W.addBreakable('parkingSign', cx - 6.5, z1 - 1, 0, col, [
      { b: bp, v0: p0, v1: bp.n }, { b: bs, v0: s0, v1: bs.n }
    ], light, { y, h: 7.5, mass: 1.8, topple: true });
  }

  // ------------------------------------------------------------------ obra con grúa torre
  function obra(b, rng) {
    const x0 = b.x0 + SW, x1 = b.x1 - SW, z0 = b.z0 + SW, z1 = b.z1 - SW, cx = b.cx, cz = b.cz, y = CURB;
    gq(x0, z0, x1, z1, y, 6, 0.9, 0.9, 0.8);
    const bp = W.B('prop', cx, cz), bf = W.B('fac', cx, cz);
    // valla de obra (acceso por el sur)
    const FEN = [M.hex(0x2a5d8f), M.hex(0xd9d6cc), M.hex(0x2f7d4f), M.hex(0xd28a1f)];
    const fence = (ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.4));
      for (let k = 0; k < n; k++) {
        const xa = M.lerp(ax, bx, k / n), xb = M.lerp(ax, bx, (k + 1) / n), za = M.lerp(az, bz, k / n), zb = M.lerp(az, bz, (k + 1) / n);
        pset(bp, FEN[(k + (ax > cx ? 1 : 0)) % 4 === 3 ? 3 : (k % 3 === 0 ? 1 : 0)], 0.7, 0.1);
        bp.box(Math.min(xa, xb) - 0.03, y, Math.min(za, zb) - 0.03, Math.max(xa, xb) + 0.03, y + 2.2, Math.max(za, zb) + 0.03, 51);
      }
      W.addBox(Math.min(ax, bx) - 0.05, Math.min(az, bz) - 0.05, Math.max(ax, bx) + 0.05, Math.max(az, bz) + 0.05, y, y + 2.2);
    };
    fence(x0 + 0.3, z0 + 0.3, x1 - 0.3, z0 + 0.3); fence(x0 + 0.3, z0 + 0.3, x0 + 0.3, z1 - 0.3); fence(x1 - 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3);
    fence(x0 + 0.3, z1 - 0.3, cx - 5, z1 - 0.3); fence(cx + 5, z1 - 0.3, x1 - 0.3, z1 - 0.3);
    // estructura de hormigón a medio levantar
    const sx0 = cx - 30, sx1 = cx + 12, sz0 = cz - 30, sz1 = cz + 6, fh = 3.6, nf = 8;
    Kit.plain(bf, 0, [0.82, 0.82, 0.8], 0);
    for (let k = 1; k <= nf; k++) {
      const sh = k > nf - 2 ? 12 * (k - (nf - 2)) : 0;
      Kit.pbox(bf, sx0, y + k * fh - 0.3, sz0, sx1 - sh, y + k * fh, sz1, y + k * fh - 0.3, true, true);
    }
    for (let px = sx0 + 0.4; px <= sx1 - 0.3; px += 6.866) for (let pz = sz0 + 0.4; pz <= sz1 - 0.3; pz += 7.04) {
      const top = px > sx1 - 13 ? nf - 2 : (px > sx1 - 25 ? nf - 1 : nf);
      Kit.pbox(bf, px - 0.3, y, pz - 0.3, px + 0.3, y + top * fh + 1.2, pz + 0.3, y, true);
    }
    Kit.plain(bf, 0, [0.7, 0.7, 0.7], 0); Kit.pbox(bf, sx0 + 8, y, sz0 + 12, sx0 + 15, y + nf * fh + 5, sz0 + 19, y, true);
    W.addBox(sx0, sz0, sx1, sz1, 0, y + nf * fh);
    // andamio en la fachada sur
    pset(bp, COL.steel, 0.5, 0.8);
    for (let px = sx0; px <= sx1 + 0.1; px += 3) for (const pz of [sz1 + 0.3, sz1 + 1.3]) bp.cyl(px, y, pz, 0.035, 0.035, (nf - 2) * fh, 4, false, false);
    for (let k = 1; k <= nf - 2; k++) { pset(bp, COL.wood, 0.8, 0); bp.box(sx0, y + k * fh - 0.9, sz1 + 0.25, sx1, y + k * fh - 0.84, sz1 + 1.35); }
    W.addBox(sx0, sz1, sx1, sz1 + 1.4, 0, y + 3, 2);
    // grúa torre
    const gx = cx + 28, gz = cz + 22, GH = 66, yel = COL.yellow, ja = -2.5, jx = Math.sin(ja), jz = Math.cos(ja);
    pset(bp, COL.conc, 0.85, 0); bp.box(gx - 2.6, y, gz - 2.6, gx + 2.6, y + 0.7, gz + 2.6, 55);
    pset(bp, yel, 0.5, 0.5);
    for (const q of [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]]) bp.box(gx + q[0] - 0.09, y + 0.7, gz + q[1] - 0.09, gx + q[0] + 0.09, y + GH, gz + q[1] + 0.09, 51);
    for (let h = 2; h < GH; h += 3) {
      bp.box(gx - 0.95, y + h, gz - 0.95, gx + 0.95, y + h + 0.08, gz - 0.87); bp.box(gx - 0.95, y + h, gz + 0.87, gx + 0.95, y + h + 0.08, gz + 0.95);
      bp.box(gx - 0.95, y + h, gz - 0.87, gx - 0.87, y + h + 0.08, gz + 0.87); bp.box(gx + 0.87, y + h, gz - 0.87, gx + 0.95, y + h + 0.08, gz + 0.87);
      const s = (h / 3) % 2 ? 1 : -1;
      bp.cylP(gx - 0.9 * s, y + h, gz + 0.92, gx + 0.9 * s, y + h + 3, gz + 0.92, 0.04, 0.04, 4, false); bp.cylP(gx + 0.92, y + h, gz - 0.9 * s, gx + 0.92, y + h + 3, gz + 0.9 * s, 0.04, 0.04, 4, false);
    }
    W.addBox(gx - 2.6, gz - 2.6, gx + 2.6, gz + 2.6, 0, y + 0.7); W.addBox(gx - 1, gz - 1, gx + 1, gz + 1, 0, y + GH);
    const J = (d, h, o) => [gx + jx * d + jz * (o || 0), y + GH + h, gz + jz * d - jx * (o || 0)];
    const tubeJ = (a, c, r) => bp.cylP(a[0], a[1], a[2], c[0], c[1], c[2], r, r, 5, false);
    tubeJ(J(-16, 0.4, -0.7), J(50, 0.4, -0.7), 0.1); tubeJ(J(-16, 0.4, 0.7), J(50, 0.4, 0.7), 0.1); tubeJ(J(0, 1.9), J(50, 1.5), 0.1);
    for (let d = 0; d < 50; d += 2.5) { const s = (d / 2.5) % 2 ? 1 : -1; tubeJ(J(d, 0.4, 0.7 * s), J(d + 1.25, 1.9 - d * 0.008), 0.045); tubeJ(J(d + 1.25, 1.9 - d * 0.008), J(d + 2.5, 0.4, -0.7 * s), 0.045); tubeJ(J(d, 0.4, -0.7), J(d, 0.4, 0.7), 0.04); }
    tubeJ(J(0, 0), J(0, 9), 0.14); tubeJ(J(0, 9), J(34, 1.7), 0.035); tubeJ(J(0, 9), J(-15, 0.6), 0.035);
    pset(bp, COL.conc, 0.8, 0); { const c = J(-13, -0.4); bp.boxF(c[0], c[1], c[2], jx * 2.2, 0, jz * 2.2, 0, 1.0, 0, jz * 0.9, 0, -jx * 0.9); }
    pset(bp, COL.white, 0.5, 0.2); { const c = J(1.6, -0.6, 1.5); bp.boxF(c[0], c[1], c[2], jx * 0.9, 0, jz * 0.9, 0, 1.0, 0, jz * 0.8, 0, -jx * 0.8); }
    pset(bp, COL.black, 0.6, 0.2); { const a = J(31, 0.2), c = J(31, -38); tubeJ(a, c, 0.025); bp.box(c[0] - 0.3, c[1] - 0.9, c[2] - 0.3, c[0] + 0.3, c[1], c[2] + 0.3); }
    pset(bp, [1, 0.06, 0.04], 0.4, 0, 10, 2.5);
    { const a = J(50, 1.9), c = J(0, 9.3), d = J(-16, 0.9); bp.sphere(a[0], a[1], a[2], 0.3, 0.3, 0.3, 6, 4); bp.sphere(c[0], c[1], c[2], 0.3, 0.3, 0.3, 6, 4); bp.sphere(d[0], d[1], d[2], 0.3, 0.3, 0.3, 6, 4); }
    pset(bp, [1, 0.95, 0.85], 0.4, 0, 10, 1);
    bp.box(gx - 0.5, y + 22, gz - 1.25, gx + 0.5, y + 22.5, gz - 0.95); bp.box(gx - 1.25, y + 22, gz - 0.5, gx - 0.95, y + 22.5, gz + 0.5);
    W.addLight(cx - 6, y + 16, cz + 16, 42, [1, 0.95, 0.85], 1.3); W.addLight(cx + 20, y + 14, cz - 14, 36, [1, 0.95, 0.85], 1.0);
    // acopios: tubos, arena, casetas y vallas
    pset(bp, M.hex(0x7c7f84), 0.6, 0.4);
    for (let k = 0; k < 9; k++) { const row = k < 4 ? 0 : (k < 7 ? 1 : 2), i = k - [0, 4, 7][row]; bp.cylP(cx + 16, y + 0.5 + row * 0.86, cz - 26 + (i + row * 0.5) * 1.0, cx + 28, y + 0.5 + row * 0.86, cz - 26 + (i + row * 0.5) * 1.0, 0.48, 0.48, 10, true); }
    W.addBox(cx + 16, cz - 26.6, cx + 28, cz - 22.4, 0, y + 2.4);
    pset(bp, [0.42, 0.34, 0.2], 0.95, 0); bp.cyl(cx + 22, y, cz - 6, 5, 0.3, 2.6, 14, false, false); W.addCircle(cx + 22, cz - 6, 3.2, y, y + 1.6);
    Kit.container(cx - 22, cz + 26, 0, 0, rng); Kit.container(cx - 22, cz + 26, 0, 1, rng); Kit.container(cx - 8, cz + 30, 0, 0, rng);
    for (let k = 0; k < 6; k++) Kit.place('barrier', cx - 4.75 + k * 1.9, y, z1 - 0.3, 0, { ad: k });
    for (let k = 0; k < 6; k++) Kit.place('cone', cx - 4.5 + k * 1.8, y, z1 + 0.45, 0, null);
    C.landmarks.push({ id: 'obra', name: 'Obra Torre Aurora', x: cx, z: cz });
  }

  // ------------------------------------------------------------------ paseo marítimo y playa
  const PARASOL = [M.hex(0xe0432f), M.hex(0x1f8fd0), M.hex(0xf2c230), M.hex(0x2fae6a), M.hex(0xf2f2ee), M.hex(0xe86aa0), M.hex(0xf08a1f)];
  Kit.P.parasol = function (bp, o) {
    pset(bp, COL.white, 0.5, 0.4); bp.cyl(0, 0, 0, 0.03, 0.03, 2.25, 5, false, false);
    const c = PARASOL[(o.ad | 0) % PARASOL.length];
    for (let k = 0; k < 8; k++) {
      const a0 = k / 8 * TAU, a1 = (k + 1) / 8 * TAU;
      pset(bp, k % 2 ? c : COL.white, 0.8, 0);
      bp.triP(0, 2.32, 0, Math.cos(a1) * 1.45, 1.95, Math.sin(a1) * 1.45, Math.cos(a0) * 1.45, 1.95, Math.sin(a0) * 1.45);
      bp.triP(0, 2.31, 0, Math.cos(a0) * 1.45, 1.94, Math.sin(a0) * 1.45, Math.cos(a1) * 1.45, 1.94, Math.sin(a1) * 1.45);
    }
    // toalla / tumbona
    pset(bp, PARASOL[((o.ad | 0) + 3) % PARASOL.length], 0.9, 0); bp.box(0.5, 0.02, -0.5, 1.35, 0.06, 1.35);
    pset(bp, COL.white, 0.7, 0); bp.boxF(-0.9, 0.3, 0.3, 0.32, 0, 0, 0, 0.03, 0, 0, 0.12, 0.95); bp.box(-1.2, 0, -0.5, -1.14, 0.22, -0.44); bp.box(-0.66, 0, -0.5, -0.6, 0.22, -0.44); bp.box(-1.2, 0, 1.05, -1.14, 0.38, 1.11); bp.box(-0.66, 0, 1.05, -0.6, 0.38, 1.11);
  };
  Kit.PROP_DEF.parasol = { r: 0.1, h: 2.3, br: 1, mass: 0.15 };
  function coast(rng) {
    const BX = C.BEACH_X, X0 = C.X0, Z0 = C.Z0, Z1 = C.Z1, y = CURB;
    // barandilla del paseo con accesos a la playa
    const gaps = [0];
    for (let z = Z0 + 55; z < Z1 - 30; z += 68) if (Math.abs(z) > 40) gaps.push(z);
    gaps.sort((a, b) => a - b);
    let za = Z0 - SW + 0.5;
    for (const g of gaps) { const hw = g === 0 ? 10.5 : 3; if (g - hw > za + 1) rail(BX + 0.25, za, BX + 0.25, g - hw, y, 1.05, COL.white); za = g + hw; }
    rail(BX + 0.25, za, BX + 0.25, Z1 - 1, y, 1.05, COL.white);
    // farolas, palmeras y bancos mirando al mar
    let k = 0;
    for (let z = Z0 + 5; z < Z1 - 4; z += 10.5, k++) {
      if (Math.abs(z) < 12) continue;
      const m = k % 4;
      if (m === 0) Kit.place('lampDeco', BX + 1.0, y, z, 0, { col: COL.warm });
      else if (m === 2) { const br = Kit.place('bench', BX + 1.5, y, z, -Math.PI / 2, null); C.benches.push({ x: BX + 1.5, z: z, yaw: -Math.PI / 2, br: br }); if (rng.chance(0.4)) Kit.place('bin', BX + 1.1, y, z + 1.9, 0, null); }
      else if (rng.chance(G.Q.veg)) Kit.tree('palm', BX + 2.6, y, z, rng.range(0.95, 1.15), rng.int(0, 99999));
    }
    // farolas de calzada del Paseo del Mar (lado mar)
    for (let j = 0; j < C.NZ; j++) {
      const L = C.bz1[j] - C.bz0[j], nl = Math.max(2, Math.round((L - 18) / 30)), pitch = (L - 18) / nl;
      for (let q = 0; q <= nl; q++) Kit.place('lamp', X0 - 0.85, y, C.bz0[j] + 9 + q * pitch, Math.PI / 2, { col: COL.warm, arm: 2.9 });
    }
    // sombrillas, socorristas y red de voley
    for (let q = Math.round(64 * G.Q.veg); q > 0; q--) {
      const x = BX - rng.range(7, 38), z = rng.range(Z0 + 20, Z1 - 25);
      if (Math.abs(z) < 20) continue;
      Kit.place('parasol', x, C.naturalY(x, z), z, rng.range(0, TAU), { ad: rng.int(0, 99) });
    }
    const bp0 = (x, z) => W.B('prop', x, z);
    for (const z of [-330, 150, 400]) {
      const x = BX - 24, gy = C.naturalY(x, z), bp = bp0(x, z);
      pset(bp, COL.wood, 0.8, 0);
      for (const q of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]]) bp.cylP(x + q[0] * 1.25, gy - 0.3, z + q[1] * 1.25, x + q[0], gy + 2.4, z + q[1], 0.08, 0.08, 5, false);
      bp.box(x - 1.6, gy + 2.4, z - 1.6, x + 1.6, gy + 2.55, z + 1.6);
      pset(bp, COL.white, 0.7, 0); bp.box(x - 0.2, gy + 2.55, z - 1.3, x + 1.4, gy + 4.4, z + 1.3, 55);
      pset(bp, COL.red, 0.6, 0); bp.boxF(x + 0.45, gy + 4.55, z, 1.25, 0.12, 0, 0, 0.05, 0, 0, 0, 1.6);
      pset(bp, COL.wood, 0.8, 0); bp.boxF(x - 2.6, gy + 1.2, z, 1.6, -1.2, 0, 0, 0.05, 0, 0, 0, 0.5);
      W.addBox(x - 1.4, z - 1.4, x + 1.4, z + 1.4, gy, gy + 4.5);
    }
    { const x = BX - 20, z = -150, gy = C.naturalY(x, z), bp = bp0(x, z);
      pset(bp, COL.steel, 0.5, 0.7); bp.cyl(x, gy - 0.2, z - 4.6, 0.05, 0.05, 2.7, 5, false, false); bp.cyl(x, gy - 0.2, z + 4.6, 0.05, 0.05, 2.7, 5, false, false);
      pset(bp, COL.white, 0.8, 0); bp.box(x - 0.01, gy + 1.55, z - 4.6, x + 0.01, gy + 2.45, z + 4.6); }
    C.landmarks.push({ id: 'playa', name: 'Playa Dorada', x: BX - 28, z: -260 });
  }

  // ------------------------------------------------------------------ muelle con noria
  let wheel = null, gondolas = null, carousel = null, beam = null;
  const WHEEL = { x: -914, y: 0, R: 23, n: 16 };
  function pier(scene, rng) {
    const P = C.PIER, H = P.head, y = P.y, T = G.Tex, BX = C.BEACH_X;
    for (let k = 0; k < 3; k++) gq(M.lerp(H.x1, P.x1, k / 3), P.z0, M.lerp(H.x1, P.x1, (k + 1) / 3), P.z1, y, 7, 1.0, 0.85, 0.5);
    gq(H.x0, H.z0, H.x1, 0, y, 7, 0.94, 0.85, 0.5); gq(H.x0, 0, H.x1, H.z1, y, 7, 0.94, 0.85, 0.5);
    const bp = W.B('prop', -880, 0);
    pset(bp, M.hex(0x3a2a1c), 0.85, 0);
    bp.box(H.x1, y - 0.5, P.z0, P.x1, y - 0.004, P.z1, 8 | 16 | 32); bp.box(H.x0, y - 0.5, H.z0, H.x1, y - 0.004, H.z1, 1 | 2 | 8 | 16 | 32);
    for (let x = H.x1 + 6; x < P.x1 - 2; x += 12) for (const z of [P.z0 + 0.6, P.z1 - 0.6]) bp.cyl(x, -4, z, 0.3, 0.3, 4 + y - 0.45, 7, false, false);
    for (let x = H.x0 + 3; x < H.x1; x += 13.5) for (let z = H.z0 + 3; z <= H.z1; z += 15.5) bp.cyl(x, -4, z, 0.32, 0.32, 4 + y - 0.45, 7, false, false);
    // barandillas
    rail(H.x1, P.z0 + 0.15, BX, P.z0 + 0.15, y, 1.1, COL.white); rail(H.x1, P.z1 - 0.15, BX, P.z1 - 0.15, y, 1.1, COL.white);
    rail(H.x0 + 0.15, H.z0 + 0.15, H.x1 - 0.15, H.z0 + 0.15, y, 1.1, COL.white); rail(H.x0 + 0.15, H.z1 - 0.15, H.x1 - 0.15, H.z1 - 0.15, y, 1.1, COL.white);
    rail(H.x0 + 0.15, H.z0 + 0.15, H.x0 + 0.15, H.z1 - 0.15, y, 1.1, COL.white);
    rail(H.x1 - 0.15, H.z0 + 0.15, H.x1 - 0.15, P.z0, y, 1.1, COL.white); rail(H.x1 - 0.15, P.z1, H.x1 - 0.15, H.z1 - 0.15, y, 1.1, COL.white);
    // farolas y guirnaldas de la pasarela
    const NE = Object.keys(T.NEON).map((q) => Kit.lin3(T.hexRgb(T.NEON[q])));
    for (let x = BX - 8, k = 0; x > H.x1 + 4; x -= 16, k++) {
      Kit.place('lampDeco', x, y, P.z0 + 0.9, 0, { col: COL.warm }); Kit.place('lampDeco', x, y, P.z1 - 0.9, 0, { col: COL.warm });
      const xa = x - 8, nb = 13, ph = rng.next();
      let px = xa, py = y + 4.6, pz = P.z0 + 0.9;
      for (let q = 1; q <= nb; q++) {
        const t = q / nb, zz = M.lerp(P.z0 + 0.9, P.z1 - 0.9, t), yy = y + 4.6 - 0.9 * 4 * t * (1 - t);
        pset(bp, COL.black, 0.6, 0); bp.cylP(px, py, pz, xa, yy, zz, 0.012, 0.012, 3, false);
        if (q < nb) { pset(bp, NE[(q + k) % NE.length], 0.3, 0, 6, 4 + ((ph + q * 0.13) % 1) * 0.99); bp.box(xa - 0.07, yy - 0.2, zz - 0.07, xa + 0.07, yy - 0.06, zz + 0.07); }
        px = xa; py = yy; pz = zz;
      }
      pset(bp, COL.steel, 0.5, 0.7); bp.cyl(xa, y, P.z0 + 0.9, 0.05, 0.05, 4.6, 5, false, false); bp.cyl(xa, y, P.z1 - 0.9, 0.05, 0.05, 4.6, 5, false, false);
      if (k % 2 === 0) { const br = Kit.place('bench', x - 4, y, P.z1 - 1.3, Math.PI, null); C.benches.push({ x: x - 4, z: P.z1 - 1.3, yaw: Math.PI, br: br }); }
    }
    // puestos de feria
    const bf = W.B('fac', -910, 0), bs = W.B('sign', -910, 0);
    const stall = (x, z, yaw, si, tint) => {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), hx = Math.abs(fz) * 2.6 + Math.abs(fx) * 1.8, hz = Math.abs(fx) * 2.6 + Math.abs(fz) * 1.8;
      Kit.plain(bf, 10, tint, 5); Kit.pbox(bf, x - hx, y, z - hz, x + hx, y + 3.1, z + hz, y, true);
      W.addBox(x - hx, z - hz, x + hx, z + hz, y, y + 3.1);
      pset(bp, [0.03, 0.03, 0.035], 0.3, 0.2);
      bp.boxF(x + fx * 1.82, y + 1.75, z + fz * 1.82, fz * 2.1, 0, -fx * 2.1, 0, 0.75, 0, fx * 0.03, 0, fz * 0.03);
      pset(bp, [1, 0.85, 0.6], 0.4, 0, 3.5, 1); bp.boxF(x + fx * 1.86, y + 2.56, z + fz * 1.86, fz * 2.1, 0, -fx * 2.1, 0, 0.04, 0, fx * 0.03, 0, fz * 0.03);
      Kit.awning(bp, [x - fz * 2.6 + fx * 1.8, z + fx * 2.6 + fz * 1.8], [x + fz * 2.6 + fx * 1.8, z - fx * 2.6 + fz * 1.8], fx, fz, y + 3.3, 1.5, rng.pick(Kit.AWN), 0.1);
      Kit.sign(bs, x + fx * 1.9, y + 3.9, z + fz * 1.9, 5.0, 1.25, yaw, T.signsH[si], 0, rng.next(), 2.3);
      pset(bp, COL.black, 0.5, 0.3); bp.boxF(x + fx * 1.8, y + 3.9, z + fz * 1.8, fz * 2.6, 0, -fx * 2.6, 0, 0.7, 0, fx * 0.07, 0, fz * 0.07);
      W.addLight(x + fx * 3.4, y + 2.6, z + fz * 3.4, 11, Kit.lin3(T.signsH[si].col), 0.9);
    };
    stall(H.x1 - 8, H.z0 + 4.5, 0, 19, [1.2, 0.8, 0.9]); stall(H.x1 - 20, H.z0 + 4.5, 0, 29, [1.2, 0.9, 0.6]);
    stall(H.x1 - 8, H.z1 - 4.5, Math.PI, 1, [0.9, 1.1, 1.2]); stall(H.x1 - 20, H.z1 - 4.5, Math.PI, 10, [1.1, 1.1, 0.8]);
    for (const z of [H.z0 + 1.4, H.z1 - 1.4]) for (const x of [H.x0 + 8, H.x0 + 16]) { const yaw = z < 0 ? 0 : Math.PI; const br = Kit.place('bench', x, y, z, yaw, null); C.benches.push({ x: x, z: z, yaw: yaw, br: br }); }
    for (const q of [[H.x0 + 3, H.z0 + 3], [H.x0 + 3, H.z1 - 3], [H.x1 - 3, H.z0 + 14], [H.x1 - 3, H.z1 - 14]]) Kit.place('lampDeco', q[0], y, q[1], 0, { col: COL.warm });

    // --- noria "Rueda del Sol"
    const R = WHEEL.R, hubY = y + R + 4.5, hubX = WHEEL.x;
    WHEEL.y = hubY;
    pset(bp, COL.white, 0.5, 0.4);
    for (const sx of [-2.9, 2.9]) for (const sz of [-10, 10]) { bp.cylP(hubX + sx, y, sz, hubX + sx * 0.75, hubY, 0, 0.34, 0.26, 8, false); W.addCircle(hubX + sx, sz, 0.5, y, y + 4); }
    for (const sx of [-2.9, 2.9]) bp.cylP(hubX + sx * 0.93, y + 7, -7.2, hubX + sx * 0.93, y + 7, 7.2, 0.14, 0.14, 6, false);
    pset(bp, COL.conc, 0.8, 0); bp.box(hubX - 4.5, y, -12, hubX + 4.5, y + 0.25, 12, 55);
    W.addBox(hubX - 4.5, -12, hubX + 4.5, 12, y, y + 0.25);
    pset(bp, COL.red, 0.5, 0.3); bp.box(hubX + 3.2, y + 0.25, -3.5, hubX + 4.4, y + 1.4, 3.5, 55);
    const wb = W.newBuilder('prop', 16384);
    for (const sx of [-1.3, 1.3]) {
      for (let k = 0; k < 40; k++) {
        const a0 = k / 40 * TAU, a1 = (k + 1) / 40 * TAU;
        pset(wb, COL.white, 0.5, 0.4); wb.cylP(sx, Math.sin(a0) * R, Math.cos(a0) * R, sx, Math.sin(a1) * R, Math.cos(a1) * R, 0.13, 0.13, 5, false);
        pset(wb, GOLD, 0.4, 0, 5, 4 + (k / 40) * 0.99); wb.cylP(sx * 1.14, Math.sin(a0) * (R + 0.1), Math.cos(a0) * (R + 0.1), sx * 1.14, Math.sin(a1) * (R + 0.1), Math.cos(a1) * (R + 0.1), 0.055, 0.055, 4, false);
      }
      for (let k = 0; k < WHEEL.n; k++) {
        const a = k / WHEEL.n * TAU, s = Math.sin(a), c = Math.cos(a);
        pset(wb, COL.white, 0.5, 0.4); wb.cylP(sx * 0.6, s * 1.2, c * 1.2, sx, s * R, c * R, 0.07, 0.07, 4, false);
        pset(wb, GOLD, 0.4, 0, 4.5, 4 + (k / WHEEL.n) * 0.99); wb.cylP(sx * 1.1, s * 3, c * 3, sx * 1.1, s * (R - 0.6), c * (R - 0.6), 0.045, 0.045, 3, false);
        if (sx > 0) {
          const a2 = (k + 1) / WHEEL.n * TAU;
          pset(wb, COL.white, 0.5, 0.4); wb.cylP(-1.3, s * R, c * R, 1.3, s * R, c * R, 0.06, 0.06, 4, false);
          wb.cylP(sx, s * R * 0.6, c * R * 0.6, sx, Math.sin(a2) * R * 0.6, Math.cos(a2) * R * 0.6, 0.05, 0.05, 4, false); wb.cylP(-sx, s * R * 0.6, c * R * 0.6, -sx, Math.sin(a2) * R * 0.6, Math.cos(a2) * R * 0.6, 0.05, 0.05, 4, false);
        }
      }
    }
    pset(wb, COL.steel, 0.4, 0.8); wb.cylP(-2.3, 0, 0, 2.3, 0, 0, 1.0, 1.0, 14, true);
    pset(wb, [1, 0.7, 0.2], 0.3, 0, 6, 3); wb.cylP(2.3, 0, 0, 2.42, 0, 0, 2.3, 2.3, 20, true); wb.cylP(-2.3, 0, 0, -2.42, 0, 0, 2.3, 2.3, 20, true);
    wheel = new THREE.Mesh(wb.toGeometry(), G.Shaders.mats.props);
    wheel.position.set(hubX, hubY, 0); wheel.castShadow = true; wheel.receiveShadow = false; wheel.frustumCulled = false;
    scene.add(wheel);
    const gb = W.newBuilder('prop', 512);
    pset(gb, COL.steel, 0.5, 0.7); gb.cyl(0, -0.7, 0, 0.04, 0.04, 0.7, 5, false, false);
    pset(gb, [1, 1, 1], 0.45, 0.3); gb.box(-0.9, -2.7, -0.85, 0.9, -1.9, 0.85); gb.box(-0.95, -0.82, -0.9, 0.95, -0.7, 0.9);
    pset(gb, [0.05, 0.07, 0.08], 0.1, 0.3); gb.box(-0.86, -1.9, -0.8, 0.86, -0.82, 0.8, 51);
    pset(gb, [1, 0.9, 0.7], 0.4, 0, 2.5, 1); gb.box(-0.5, -0.86, -0.5, 0.5, -0.82, 0.5, 8);
    gondolas = new THREE.InstancedMesh(gb.toGeometry(), G.Shaders.mats.props, WHEEL.n);
    gondolas.castShadow = true; gondolas.frustumCulled = false;
    const cc = new THREE.Color();
    for (let k = 0; k < WHEEL.n; k++) { const c = PARASOL[k % PARASOL.length]; cc.setRGB(c[0] * 1.4, c[1] * 1.4, c[2] * 1.4); gondolas.setColorAt(k, cc); }
    scene.add(gondolas);
    W.addLight(hubX + 8, y + 8, 0, 30, GOLD, 1.3); W.addLight(hubX, hubY, 16, 34, [1.0, 0.4, 0.7], 0.8); W.addLight(hubX, hubY, -16, 34, [0.3, 0.7, 1.0], 0.8);

    // --- tiovivo
    const cx = H.x0 + 14, cz = -22;
    pset(bp, COL.conc, 0.8, 0); bp.cyl(cx, y, cz, 5.4, 5.4, 0.22, 20, false, true); W.addCircle(cx, cz, 5.4, y, y + 0.22);
    const cb = W.newBuilder('prop', 4096);
    pset(cb, COL.cream, 0.5, 0.1); cb.cyl(0, 0.22, 0, 1.0, 1.0, 3.6, 12, false, false);
    pset(cb, COL.wood, 0.6, 0); cb.cyl(0, 0.22, 0, 5.0, 5.0, 0.12, 20, false, true);
    for (let k = 0; k < 12; k++) {
      const a0 = k / 12 * TAU, a1 = (k + 1) / 12 * TAU;
      pset(cb, k % 2 ? COL.red : COL.cream, 0.6, 0);
      cb.triP(0, 5.6, 0, Math.cos(a1) * 5.5, 3.8, Math.sin(a1) * 5.5, Math.cos(a0) * 5.5, 3.8, Math.sin(a0) * 5.5);
      pset(cb, [1, 0.85, 0.5], 0.4, 0, 4.5, 4 + (k / 12) * 0.99); cb.cylP(Math.cos(a0) * 5.5, 3.78, Math.sin(a0) * 5.5, Math.cos(a1) * 5.5, 3.78, Math.sin(a1) * 5.5, 0.07, 0.07, 4, false);
      const a = (k + 0.5) / 12 * TAU, r = k % 2 ? 4.1 : 3.0, hx = Math.cos(a) * r, hz = Math.sin(a) * r, hh = 1.15 + 0.3 * Math.sin(k * 2.1);
      pset(cb, GOLD, 0.3, 0.9); cb.cyl(hx, 0.34, hz, 0.03, 0.03, 3.5, 5, false, false);
      pset(cb, PARASOL[k % PARASOL.length], 0.5, 0.1);
      cb.boxF(hx, hh, hz, -Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55, 0, 0.22, 0, Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16);
      cb.boxF(hx - Math.sin(a) * 0.62, hh + 0.36, hz + Math.cos(a) * 0.62, -Math.sin(a) * 0.2, 0.14, Math.cos(a) * 0.2, 0, 0.16, 0, Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1);
    }
    carousel = new THREE.Mesh(cb.toGeometry(), G.Shaders.mats.props);
    carousel.position.set(cx, y, cz); carousel.castShadow = true;
    scene.add(carousel);
    W.addLight(cx, y + 3.2, cz, 15, [1, 0.8, 0.5], 1.3);
    C.landmarks.push({ id: 'muelle', name: 'Muelle del Sol', x: hubX, z: 0 });
  }

  // ------------------------------------------------------------------ espigón y faro
  function mole(scene, rng) {
    const Mo = C.MOLE, y = CURB;
    gq(Mo.x0, Mo.z0, Mo.x1, Mo.z1, y, 8, 0.8, 0.9, 0.8);
    const bp = W.B('prop', Mo.x0 + 20, Mo.z0 + 5);
    pset(bp, [0.36, 0.35, 0.33], 0.9, 0); bp.box(Mo.x0, -3.4, Mo.z0, Mo.x1, y - 0.004, Mo.z1, 2 | 16 | 32);
    for (let k = 0; k < 70; k++) {                           // escollera
      const t = rng.next(), side = rng.sign(), x = M.lerp(Mo.x0 - 2, Mo.x1 - 4, t), z = side > 0 ? Mo.z1 + rng.range(0.5, 3) : Mo.z0 - rng.range(0.5, 3), s = rng.range(0.9, 1.9), g = rng.range(0.12, 0.22);
      pset(bp, [g, g, g * 0.95], 0.95, 0); bp.sphere(x, rng.range(-1.3, -0.4), z, s, s * 0.75, s * 0.9, 6, 4);
    }
    rail(Mo.x0 + 14, Mo.z0 + 0.2, Mo.x1, Mo.z0 + 0.2, y, 1.05, COL.white); rail(Mo.x0 + 14, Mo.z1 - 0.2, Mo.x1, Mo.z1 - 0.2, y, 1.05, COL.white);
    for (let x = Mo.x1 - 10; x > Mo.x0 + 18; x -= 18) Kit.place('lampDeco', x, y, Mo.z0 + 1.0, 0, { col: COL.cool });
    const lx = Mo.x0 + 7.5, lz = (Mo.z0 + Mo.z1) / 2, LH = 26;
    pset(bp, COL.conc, 0.8, 0); bp.cyl(lx, y, lz, 5.2, 4.8, 1.2, 20, false, true);
    for (let k = 0; k < 5; k++) { pset(bp, k % 2 ? COL.red : COL.white, 0.55, 0); const r0 = M.lerp(3.3, 2.0, k / 5), r1 = M.lerp(3.3, 2.0, (k + 1) / 5); bp.cyl(lx, y + 1.2 + k * LH / 5, lz, r0, r1, LH / 5, 18, false, false); }
    pset(bp, COL.dark, 0.5, 0.6); bp.cyl(lx, y + 1.2 + LH, lz, 3.0, 3.0, 0.25, 18, true, true);
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; bp.cyl(lx + Math.cos(a) * 2.9, y + 1.45 + LH, lz + Math.sin(a) * 2.9, 0.03, 0.03, 1.0, 4, false, false); }
    pset(bp, [1, 0.95, 0.8], 0.2, 0, 10, 1); bp.cyl(lx, y + 1.45 + LH, lz, 1.5, 1.5, 2.4, 12, false, false);
    pset(bp, COL.red, 0.5, 0.3); bp.cyl(lx, y + 3.85 + LH, lz, 1.9, 0.1, 1.5, 12, true, false);
    W.addCircle(lx, lz, 4.9, y, y + 30);
    W.addLight(lx + 6, y + 4, lz, 16, COL.warm, 0.8);
    // haz giratorio
    const bc = W.newBuilder('cone', 256);
    bc.setM(G.Geo.mat(0, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2)); Kit.cone(bc, 0, 0, 0, 0.5, 13, 230, 2.4, [1, 0.95, 0.8]);
    bc.setM(G.Geo.mat(0, 0, 0, 0, 1, 1, 1, 0, -Math.PI / 2)); Kit.cone(bc, 0, 0, 0, 0.5, 13, 230, 2.4, [1, 0.95, 0.8]);
    bc.setM(null);
    beam = new THREE.Mesh(bc.toGeometry(), G.Shaders.mats.cone);
    beam.position.set(lx, y + 2.65 + LH, lz); beam.frustumCulled = false; beam.renderOrder = 6; beam.layers.set(G.L.NOREFL);
    scene.add(beam);
    C.landmarks.push({ id: 'faro', name: 'Faro del Espigón', x: lx, z: lz });
  }

  // ------------------------------------------------------------------ puerto
  function port(rng) {
    const QZ = C.QUAY_Z, Z1 = C.Z1, y = CURB, BX = C.BEACH_X, XE = C.X1 + SW;
    for (let k = 0; k < 12; k++) {
      const xa = M.lerp(BX, XE, k / 12), xb = M.lerp(BX, XE, (k + 1) / 12);
      W.B('prop', (xa + xb) / 2, QZ - 2).set('color', 0.34, 0.33, 0.31).set('aMat', 0.9, 0, 0, 0).quadP(xa, -3.4, QZ, xb, -3.4, QZ, xb, y, QZ, xa, y, QZ);
      dq((xa + xb) / 2, QZ - 0.7, (xb - xa) / 2, 0.12, 0, null, [0.84, 0.56, 0.05, 1], 0.4, 0.6, y);
    }
    W.B('prop', BX, (Z1 + C.MOLE.z0) / 2).set('color', 0.34, 0.33, 0.31).set('aMat', 0.9, 0, 0, 0).quadP(BX, -3.4, Z1, BX, -3.4, C.MOLE.z0, BX, y, C.MOLE.z0, BX, y, Z1);
    for (let x = BX + 20; x < XE; x += 26) {
      const bp = W.B('prop', x, QZ - 1.2);
      // Guías azules del cantil, con pilotos de aproximación ámbar.
      pset(bp, CYAN, 0.18, 0, 2.4, 3);
      bp.box(x-12, y-0.76, QZ, Math.min(x+12, XE), y-0.6, QZ+0.06);
      pset(bp, GOLD, 0.22, 0, 2.4, 4 + (x - BX) * 0.0006);
      bp.box(x-0.5, y-0.31, QZ, x+0.5, y-0.07, QZ+0.06);
      pset(bp, COL.black, 0.5, 0.5); bp.lathe([[0.26, 0], [0.2, 0.3], [0.2, 0.42], [0.34, 0.5], [0.3, 0.6], [0.001, 0.62]], x, y, QZ - 1.3, 8);
      W.addCircle(x, QZ - 1.3, 0.3, y, y + 0.6);
    }
    // grúas pórtico
    const CRANE = [M.hex(0x1f5fbf), M.hex(0xd9741f), M.hex(0xe3b023)];
    const crane = (x, col) => {
      const bp = W.B('prop', x, QZ - 12), zb = QZ - 24, zf = QZ - 3.5, H = 42;
      for (const sx of [-10, 10]) {
        pset(bp, col, 0.5, 0.5);
        for (const z of [zb, zf]) { bp.box(x + sx - 0.8, y, z - 0.8, x + sx + 0.8, y + H, z + 0.8, 51); W.addBox(x + sx - 0.8, z - 0.8, x + sx + 0.8, z + 0.8, 0, H); }
        bp.box(x + sx - 0.6, y + 14, zb, x + sx + 0.6, y + 15.4, zf); bp.box(x + sx - 0.6, y + H - 1.5, zb - 0.8, x + sx + 0.6, y + H, zf + 0.8);
        bp.cylP(x + sx, y + 15, zb, x + sx, y + H - 1, zf, 0.35, 0.35, 6, false);
      }
      bp.box(x - 10.8, y + H - 1.5, zb - 0.8, x + 10.8, y + H, zb + 0.8); bp.box(x - 10.8, y + H - 1.5, zf - 0.8, x + 10.8, y + H, zf + 0.8);
      bp.box(x - 10.8, y + 14, zb - 0.6, x + 10.8, y + 15.4, zb + 0.6);
      for (const sx of [-3.2, 3.2]) bp.box(x + sx - 0.7, y + H, zb - 16, x + sx + 0.7, y + H + 2.6, QZ + 46);
      for (const s of [-1,1]) {
        pset(bp, CYAN, 0.24, 0, 2.7, 3);
        bp.box(x+3.2*s-0.73, y+H+0.28, zb-16, x+3.2*s+0.73, y+H+0.43, QZ+46);
        for (const z of [zb, zf]) {
          const cx = x + s*10;
          pset(bp, IRIS, 0.22, 0, 2.15, 3);
          bp.box(cx-0.09, y+1.5, z-0.83, cx+0.09, y+H-2, z+0.83, 3);
          pset(bp, GOLD, 0.25, 0, 2, 1);
          for (let j = 0; j < 5; j++) bp.box(cx-0.85, y+0.9+j*0.56, z-0.85, cx+0.85, y+1.03+j*0.56, z+0.85, 51);
        }
      }
      pset(bp, COL.white, 0.6, 0.2); bp.box(x - 5, y + H + 2.6, zb - 12, x + 5, y + H + 7.5, zb + 4);
      pset(bp, col, 0.5, 0.5);
      bp.box(x - 4.2, y + H + 2.6, zf - 1, x - 3.0, y + H + 22, zf + 1); bp.box(x + 3.0, y + H + 2.6, zf - 1, x + 4.2, y + H + 22, zf + 1);
      bp.box(x - 4.2, y + H + 20.5, zf - 1, x + 4.2, y + H + 22, zf + 1);
      for (const sx of [-3.6, 3.6]) { bp.cylP(x + sx, y + H + 21.5, zf, x + sx, y + H + 2.6, QZ + 42, 0.2, 0.2, 5, false); bp.cylP(x + sx, y + H + 21.5, zf, x + sx, y + H + 2.6, zb - 14, 0.2, 0.2, 5, false); }
      pset(bp, COL.dark, 0.5, 0.5); bp.box(x - 3, y + H - 1.4, QZ + 17, x + 3, y + H, QZ + 23);
      const sy = y + 25 + rng.range(-4, 6);
      pset(bp, COL.black, 0.6, 0.3); for (const q of [[-2.4, 18], [2.4, 18], [-2.4, 22], [2.4, 22]]) bp.cylP(x + q[0], y + H - 1.4, QZ + q[1], x + q[0] * 2, sy + 0.5, QZ + q[1], 0.03, 0.03, 3, false);
      pset(bp, COL.yellow, 0.5, 0.4); bp.box(x - 6.2, sy, QZ + 18.6, x + 6.2, sy + 0.5, QZ + 21.4);
      const bf = W.B('fac', x, QZ + 20), cc = rng.pick(CRANE);
      Kit.plain(bf, 5, [cc[0] * 3, cc[1] * 3, cc[2] * 3], 5); Kit.pbox(bf, x - 6.1, sy - 2.6, QZ + 18.78, x + 6.1, sy, QZ + 21.22, sy - 2.6, true, true);
      pset(bp, [1, 0.06, 0.04], 0.4, 0, 10, 2 + rng.next() * 0.9);
      bp.sphere(x - 3.6, y + H + 22.5, zf, 0.4, 0.4, 0.4, 6, 4); bp.sphere(x + 3.6, y + H + 22.5, zf, 0.4, 0.4, 0.4, 6, 4); bp.sphere(x, y + H + 3, QZ + 46, 0.4, 0.4, 0.4, 6, 4);
      pset(bp, [1, 0.95, 0.85], 0.4, 0, 10, 1);
      for (const z of [zb + 4, zf - 2, QZ + 10, QZ + 30]) bp.box(x - 2.4, y + H - 0.3, z - 0.5, x + 2.4, y + H - 0.05, z + 0.5, 8 | 16 | 32);
      W.addLight(x, y + 30, QZ - 13, 46, [1, 0.9, 0.75], 1.3); W.addLight(x, y + 26, QZ + 16, 40, [1, 0.9, 0.75], 0.9);
    };
    crane(-150, CRANE[0]); crane(-40, CRANE[1]); crane(70, CRANE[0]);
    // carguero atracado
    {
      const cx = -40, cz = QZ + 21, L = 112, w = 15, bp = W.B('prop', cx, cz), bf = W.B('fac', cx, cz);
      const pts = [[cx - L, cz - w * 0.8], [cx - L + 8, cz - w], [cx + L - 34, cz - w], [cx + L, cz], [cx + L - 34, cz + w], [cx - L + 8, cz + w], [cx - L, cz + w * 0.8]];
      pset(bp, M.hex(0x7a1f1f), 0.7, 0.2); bp.prism(pts, -3.2, 0.5, false, false);
      pset(bp, M.hex(0x14233a), 0.6, 0.3); bp.prism(pts, 0.5, 8.2, true, false);
      pset(bp, COL.white, 0.6, 0.2); bp.prism(pts.map((p) => [cx + (p[0] - cx) * 1.002, cz + (p[1] - cz) * 1.01]), 7.6, 8.3, false, false);
      W.addBox(cx - L, cz - w, cx + L - 20, cz + w, -4, 8.2);
      for (let x = cx - L + 46; x < cx + L - 42; x += 12.9) for (let k = -4; k <= 4; k++) {
        const st = rng.int(2, 5);
        for (let l = 0; l < st; l++) { const c = rng.pick(CRANE.concat([M.hex(0xa33b2a), M.hex(0x2f7d4f), M.hex(0xd9d6cc), M.hex(0x4a4f57)])); Kit.plain(bf, 5, [c[0] * 3, c[1] * 3, c[2] * 3], 5); Kit.pbox(bf, x - 6.1, 8.2 + l * 2.6, cz + k * 2.75 - 1.22, x + 6.1, 10.8 + l * 2.6, cz + k * 2.75 + 1.22, 8.2 + l * 2.6, true); }
      }
      const so = { bay: 2.6, floorH: 3.1, wall: 4, seed: 0.4, style: 1, gH: 0, glassMetal: 0.3, litBias: 0.7, glassTint: 0, roof: 4, tint: [1, 1, 1] };
      Kit.mass(bf, cx - L + 12, cz - 12, cx - L + 30, cz + 12, 8.2, 8.2 + 6 * 3.1, so, 15, 0, 8.2);
      Kit.mass(bf, cx - L + 26, cz - 14.5, cx - L + 32, cz + 14.5, 8.2 + 5 * 3.1, 8.2 + 6 * 3.1 + 0.4, so, 15, 0, 8.2 + 5 * 3.1);
      pset(bp, GOLD, 0.5, 0.3); bp.cyl(cx - L + 18, 8.2 + 18.6, cz, 2.6, 2.3, 7, 12, false, false);
      pset(bp, COL.black, 0.6, 0.3); bp.cyl(cx - L + 18, 8.2 + 25.6, cz, 2.35, 2.3, 1.2, 12, false, true);
      pset(bp, COL.white, 0.5, 0.5); bp.cyl(cx - L + 28, 8.2 + 19, cz, 0.15, 0.08, 9, 5, false, false); bp.cyl(cx + L - 14, 8.2, cz, 0.2, 0.1, 11, 5, false, false);
      pset(bp, [1, 1, 0.9], 0.4, 0, 9, 1); bp.sphere(cx - L + 28, 8.2 + 28.2, cz, 0.3, 0.3, 0.3, 6, 4); bp.sphere(cx + L - 14, 19.4, cz, 0.3, 0.3, 0.3, 6, 4);
      for (const x of [cx - 60, cx, cx + 55]) W.addLight(x, 18, cz, 34, COL.warm, 0.7);
    }
    // patio de contenedores sobre la explanada
    for (const g of [[-640, -500], [-440, -250], [200, 330], [400, 640]]) {
      for (let z = Z1 + 13; z < QZ - 32; z += 9.5) for (let x = g[0] + 7; x < g[1] - 6; x += 12.9) for (const dz of [0, 2.7]) {
        if (rng.chance(0.2)) continue;
        const st = rng.int(1, 4);
        for (let l = 0; l < st; l++) Kit.container(x, z + dz, 0, l, rng);
      }
    }
    // torres de focos
    for (const x of [-560, -345, -230, 130, 265, 520, 700]) {
      const z = Z1 + 8, bp = W.B('prop', x, z), p0 = bp.n;
      pset(bp, COL.steel, 0.5, 0.8); bp.cyl(x, y, z, 0.32, 0.18, 26, 8, false, false); bp.box(x - 2, y + 26, z - 0.25, x + 2, y + 26.5, z + 0.25);
      pset(bp, [1, 0.8, 0.5], 0.4, 0, 12, 1); for (let k = -1.5; k <= 1.5; k += 1) bp.box(x + k - 0.35, y + 25.3, z - 0.1, x + k + 0.35, y + 26, z + 0.5);
      const col = W.addCircle(x, z, 0.36, y, y + 26);
      const light = W.addLight(x, y + 23, z + 12, 50, COL.sodium, 1.3);
      W.addBreakable('floodlight', x, z, 0, col, [{ b: bp, v0: p0, v1: bp.n }], light,
        { y, h: 26, mass: 6, strength: 24, topple: true });
    }
    C.landmarks.push({ id: 'puerto', name: 'Terminal del Puerto', x: -40, z: QZ - 30 });
  }

  // ------------------------------------------------------------------ relieve, rótulo de la colina y océano
  const FONT = {
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'], U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'], N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110']
  };
  async function terrain(scene, rng, progress) {
    const hAt = C.naturalY, ZN = C.Z0 - SW, BX = C.BEACH_X, ST = 8;
    SP.terrain = await G.Campo.build(scene, progress);

    // playa (material de suelo con textura de arena), por celdas
    const offs = [-190, -150, -120, -108, -102, -96, -90, -84, -78, -72, -66, -60, -54, -48, -42, -36, -30, -24, -18, -12, -6, -3, 0];
    const zEnd = C.QUAY_Z + 70;
    for (let z = ZN; z < zEnd; z += ST) {
      const zb = Math.min(z + ST, zEnd);
      for (let i = 0; i < offs.length - 1; i++) {
        const xa = BX + offs[i], xb = BX + offs[i + 1], b = W.B('gnd', (xa + xb) / 2, (z + zb) / 2);
        const vv = (x, zz) => { const h = hAt(x, zz), wet = M.smooth(-0.25, -0.95, h); b.set('aSurf', 5, M.lerp(1.0, 0.5, wet) * (h < -1.2 ? 0.7 : 1), 0.25 + 0.75 * wet, 0.7); return b.v(x, h, zz, 0, 1, 0); };
        const a = vv(xa, zb), c = vv(xb, zb), d = vv(xb, z), e = vv(xa, z);
        b.quad(a, c, d, e);
      }
    }

    // rótulo "ONECUBE" en la ladera norte, alineado con la Avenida OneCube
    const text = 'ONECUBE', px = 2.3, cw = 6 * px, x0 = C.xs[6] - text.length * cw / 2, zs = ZN - 250;
    for (let q = 0; q < text.length; q++) {
      const ch = FONT[text[q]];
      if (!ch) continue;
      const lx = x0 + q * cw, mid = lx + 2.5 * px, gy = C.groundY(mid, zs), by = gy + 2.5, bp = W.B('prop', mid, zs);
      pset(bp, COL.steel, 0.6, 0.6);
      bp.cylP(lx + px, gy - 1, zs - 0.6, lx + px, by + 4 * px, zs - 0.6, 0.12, 0.12, 5, false); bp.cylP(lx + 4 * px, gy - 1, zs - 0.6, lx + 4 * px, by + 4 * px, zs - 0.6, 0.12, 0.12, 5, false);
      bp.cylP(lx + px, by + 3 * px, zs - 0.6, lx + px, gy - 1, zs - 5, 0.09, 0.09, 4, false); bp.cylP(lx + 4 * px, by + 3 * px, zs - 0.6, lx + 4 * px, gy - 1, zs - 5, 0.09, 0.09, 4, false);
      pset(bp, [0.95, 0.95, 0.92], 0.6, 0, 0.85, 1);
      for (let r = 0; r < 7; r++) {
        const row = ch[r];
        let c0 = -1;
        for (let c = 0; c <= 5; c++) {
          const on = c < 5 && row[c] === '1';
          if (on && c0 < 0) c0 = c;
          if (!on && c0 >= 0) { bp.box(lx + c0 * px, by + (6 - r) * px, zs - 0.45, lx + c * px, by + (7 - r) * px, zs + 0.1); c0 = -1; }
        }
      }
    }
    C.landmarks.push({ id: 'rotulo', name: 'Mirador del Rótulo', x: C.xs[6], z: zs });
    // antena de comunicaciones en la cima
    {
      let bx = 600, bz = ZN - 500, bh = 0;
      for (let k = 0; k < 60; k++) { const x = rng.range(200, 1100), z = rng.range(ZN - 620, ZN - 380), h = C.groundY(x, z); if (h > bh) { bh = h; bx = x; bz = z; } }
      const bp = W.B('prop', bx, bz), AH = 74;
      pset(bp, COL.red, 0.6, 0.5);
      for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bp.cylP(bx + q[0] * 2.2, bh - 1, bz + q[1] * 2.2, bx + q[0] * 0.35, bh + AH, bz + q[1] * 0.35, 0.12, 0.08, 5, false);
      for (let h = 6; h < AH; h += 6) { const s = M.lerp(2.2, 0.35, h / AH); pset(bp, (h / 6) % 2 ? COL.white : COL.red, 0.6, 0.5); bp.box(bx - s, bh + h, bz - s, bx + s, bh + h + 0.18, bz + s); }
      pset(bp, [1, 0.06, 0.04], 0.4, 0, 12, 2.6);
      bp.sphere(bx, bh + AH + 0.6, bz, 0.6, 0.6, 0.6, 8, 5); bp.sphere(bx, bh + AH * 0.66, bz, 0.5, 0.5, 0.5, 8, 5); bp.sphere(bx, bh + AH * 0.33, bz, 0.5, 0.5, 0.5, 8, 5);
    }
    // océano
    const wg = new THREE.PlaneGeometry(18000, 18000, 64, 64); wg.rotateX(-Math.PI / 2);
    const wm = G.Shaders.mats.water;
    wm.uniforms.uShore.value.set(C.SHORE_X, 1, 1, C.Z1 + 46);
    const sea = new THREE.Mesh(wg, wm);
    sea.position.set(-1000, C.SEA, 600); sea.matrixAutoUpdate = false; sea.updateMatrix(); sea.frustumCulled = false; sea.name = 'oceano';
    sea.layers.set(G.L.NOMIRROR);
    scene.add(sea);
    SP.sea = sea;
  }

  // Repartidores eléctricos. Los corredores norte-sur pasan por encima de
  // los transversales. Giran en los extremos y ceden altura al Aero.
  function couriers(scene) {
    const b = W.newBuilder('prop', 2048);
    pset(b, INK, 0.23, 0.72);
    b.sphere(0, 0, 0, 0.65, 0.32, 1.06, 14, 7);
    b.box(-0.45, -0.6, -0.58, 0.45, -0.1, 0.54);
    pset(b, [0.87, 0.55, 0.15], 0.38, 0.22);
    b.box(-0.46, -0.52, -0.59, 0.46, -0.25, 0.55);
    pset(b, CYAN, 0.21, 0, 4.8);
    b.box(-0.27, -0.05, 0.99, 0.27, 0.04, 1.08);
    for (const sx of [-1, 1]) {
      pset(b, INK, 0.25, 0.62);
      b.box(0.31*sx-0.04, -0.6, -0.61, 0.31*sx+0.04, -0.21, 0.56);
      for (const sz of [-1, 1]) {
        const x = sx*0.98, z = sz*0.73;
        pset(b, INK, 0.22, 0.64);
        b.cylP(0, 0, sz*0.28, x, 0.1, z, 0.105, 0.079, 6, false);
        b.cyl(x, -0.015, z, 0.37, 0.42, 0.23, 12, true, true);
        pset(b, sz > 0 ? CYAN : IRIS, 0.2, 0, 4.4);
        b.cyl(x, -0.07, z, 0.32, 0.37, 0.056, 12, true, false);
        b.cyl(x, 0.122, z, 0.41, 0.42, 0.046, 12, false, false);
      }
    }
    const routes = [];
    for (const ns of [true,false]) {
      const lanes = ns ? C.xs : C.zs, widths = ns ? C.xw : C.zw;
      for (let i=1; i<lanes.length-1; i++) {
        if (widths[i] < 10 && i%2 !== 0) continue;
        const lo = (ns ? C.Z0 : C.X0) + 32, hi = (ns ? C.Z1 : C.X1) - 32;
        const line = hi-lo, turn = 3*Math.PI, total = 2*(line+turn);
        const n = G.qualityName === 'bajo' ? 8 : 13;
        for (let j = 0; j < n; j++) routes.push({ ns, axis: lanes[i], lo, hi, line, turn, total,
          offset: total * (j + 0.17 * (i%4)) / n, speed: 12 + i*0.47, h: (ns ? 34 : 23) + i%3 * 2 });
      }
    }
    const fleet = new THREE.InstancedMesh(b.toGeometry(), G.Shaders.mats.props, routes.length);
    fleet.frustumCulled = false;
    fleet.name = 'Drones de reparto';
    fleet.layers.set(G.L.HIDEPROBE);
    const tint = new THREE.Color();
    fleet.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(fleet);
    return t => {
      const cam = G.Render.camera.position, player = G.Player;
      let visible = 0;
      for (const r of routes) {
        let u = (t*r.speed + r.offset) % r.total;
        const sign = u < r.total/2 ? 1 : -1;
        if (sign < 0) u -= r.total/2;
        const angle = Math.max(0, u - r.line) / 3;
        const along = sign > 0 ? r.lo + Math.min(u,r.line) + 3*Math.sin(angle) : r.hi - Math.min(u,r.line) - 3*Math.sin(angle);
        const lane = r.axis - sign * 3*Math.cos(angle);
        const x = r.ns ? lane : along, z = r.ns ? along : lane;
        if (M.dist2(cam.x,cam.z,x,z) > 380*380) continue;
        let y = r.h + Math.sin(t*1.6+r.offset)*0.33;
        const evade = M.smooth(0, 1, 1-M.dist2(player.x, player.z, x, z)/900);
        if (evade === 0) r.avoid = 0;
        else if (!r.avoid && Math.abs(player.y - y) < 15) r.avoid = player.y < y ? 1 : -1;
        y += (r.avoid || 0) * evade * 4.4;
        const yaw = (r.ns ? angle : Math.PI/2-angle) + (sign > 0 ? 0 : Math.PI);
        _m.makeRotationY(yaw); _m.setPosition(x,y,z);
        const variant = Math.floor(r.offset) % 3;
        if (variant === 1) _m.scale(longDrone);
        else if (variant === 2) _m.scale(smallDrone);
        fleet.setColorAt(visible,tint.setHex([0xffffff,0xff8cf8,0x79ffff][variant]));
        fleet.setMatrixAt(visible++, _m);
      }
      fleet.count = visible; fleet.instanceMatrix.needsUpdate = true;
      if (fleet.instanceColor) fleet.instanceColor.needsUpdate = true;
    };
  }
  const longDrone = new THREE.Vector3(0.84,1.18,1.46), smallDrone = new THREE.Vector3(0.71,0.77,0.71);
  let updateCouriers;

  // ------------------------------------------------------------------ ejecución y animación
  SP.run = async function (scene, progress) {
    const rngOf = (b) => new M.RNG(b.seed + 5151);
    for (const b of C.blocks) {
      const rng = rngOf(b);
      if (b.kind === 'plaza') plaza(b, rng);
      else if (b.kind === 'torre') {
        if (!await G.Torre?.build(scene, b)) torre(b, rng);
      }
      else if (b.kind === 'parque') park(b, rng, b.j === 4 ? 0 : (b.j === 5 ? 1 : 2));
      else if (b.kind === 'gasolinera') gas(b, rng, b.j === 2 ? 2 : 0, b.j === 2 ? [1.0, 0.55, 0.1] : [0.1, 0.8, 0.75]);
      else if (b.kind === 'parking') parking(b, rng);
      else if (b.kind === 'obra') obra(b, rng);
    }
    progress(0.3); await G.yield();
    const rng = new M.RNG(G.SEED + 8181);
    coast(rng); pier(scene, rng); mole(scene, rng);
    progress(0.55); await G.yield();
    port(rng);
    updateCouriers = couriers(scene);
    progress(0.7); await G.yield();
    await terrain(scene, rng, p => progress(.7 + .3 * p));
    progress(1);
  };

  const _m = new THREE.Matrix4();
  SP.update = function (dt, t) {
    G.Torre?.update(t);
    if (updateCouriers) updateCouriers(t);
    if (wheel) {
      const th = t * 0.085;
      wheel.rotation.x = th;
      for (let k = 0; k < WHEEL.n; k++) {
        const a = k / WHEEL.n * TAU - th;
        _m.makeTranslation(WHEEL.x, WHEEL.y + Math.sin(a) * WHEEL.R, Math.cos(a) * WHEEL.R);
        gondolas.setMatrixAt(k, _m);
      }
      gondolas.instanceMatrix.needsUpdate = true;
    }
    if (carousel) carousel.rotation.y = t * 0.5;
    if (beam) { beam.rotation.y = t * 0.42; beam.visible = G.uni.uLampOn.value > 0.02; }
  };
})();
