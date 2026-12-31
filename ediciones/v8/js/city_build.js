// ONECUBE — kit de construcción (fachadas, carteles, vegetación) y generador de edificios por distrito.
(function () {
  'use strict';
  const G = window.G, M = G.M, W = G.World, C = G.City;
  const TAU = M.TAU;
  const Kit = G.Kit = {};
  const CB = G.CityBuild = {};

  // ------------------------------------------------------------------ primitivas de fachada
  // Pared vertical de A a B (normal exterior = (-dz,0,dx)); UV en metros (u a lo largo, v altura sobre la base)
  function wq(b, ax, az, bx, bz, y0, y1, base, u0) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 0.01 || y1 - y0 < 0.005) return;
    const nx = -dz / len, nz = dx / len;
    u0 = u0 || 0;
    b.set('uv', u0, y0 - base); const a = b.v(ax, y0, az, nx, 0, nz);
    b.set('uv', u0 + len, y0 - base); const c = b.v(bx, y0, bz, nx, 0, nz);
    b.set('uv', u0 + len, y1 - base); const d = b.v(bx, y1, bz, nx, 0, nz);
    b.set('uv', u0, y1 - base); const e = b.v(ax, y1, az, nx, 0, nz);
    b.quad(a, c, d, e);
  }
  function fset(b, o, len, shop) {
    const n = Math.max(1, Math.round(len / o.bay));
    const ns = Math.max(1, Math.round(len / (o.shopBay || 5)));
    b.set('aFac', len / n, o.floorH, o.wall, o.seed);
    b.set('aFac2', o.style, o.gH || 0, shop ? len / ns : 0, o.win === false ? 0 : 1);
    b.set('aFac3', o.glassMetal || 0, o.litBias || 0, o.glassTint || 0, o.roof === undefined ? 8 : o.roof);
    b.set('aTint', o.tint[0], o.tint[1], o.tint[2]);
  }
  function plain(b, layer, tint, roof) {
    b.set('aFac', 3, 3, layer, 0.37); b.set('aFac2', 0, 0, 0, 0);
    b.set('aFac3', 0, 0, 0, roof === undefined ? layer : roof); b.set('aTint', tint[0], tint[1], tint[2]);
  }
  function roofQ(b, x0, z0, x1, z1, y) { b.set('uv', 0, 0); b.quadP(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0); }
  // Caja "lisa" con UV correctas en los laterales (usa los atributos de fachada actuales)
  function pbox(b, x0, y0, z0, x1, y1, z1, base, top, bottom) {
    if (base === undefined) base = y0;
    wq(b, x0, z1, x1, z1, y0, y1, base, 0); wq(b, x1, z1, x1, z0, y0, y1, base, 0);
    wq(b, x1, z0, x0, z0, y0, y1, base, 0); wq(b, x0, z0, x0, z1, y0, y1, base, 0);
    if (top !== false) roofQ(b, x0, z0, x1, z1, y1);
    if (bottom) { b.set('uv', 0, 0); b.quadP(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1); }
  }
  // Volumen rectangular con fachada. Máscaras de lados: S=1 (+Z), E=2 (+X), N=4 (-Z), O=8 (-X)
  function mass(b, x0, z0, x1, z1, y0, y1, o, winMask, shopMask, base, roofOn) {
    const pts = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
    if (base === undefined) base = y0;
    for (let s = 0; s < 4; s++) {
      const A = pts[s], B = pts[(s + 1) % 4], len = Math.abs(B[0] - A[0]) + Math.abs(B[1] - A[1]), bit = 1 << s;
      o.win = (winMask & bit) !== 0;
      fset(b, o, len, (shopMask & bit) !== 0);
      wq(b, A[0], A[1], B[0], B[1], y0, y1, base, 0);
    }
    o.win = true;
    if (roofOn !== false) roofQ(b, x0, z0, x1, z1, y1);
  }
  // Volumen de planta poligonal regular (torres cilíndricas)
  function cylMass(b, cx, cz, r, y0, y1, o, seg, base) {
    const per = 2 * r * Math.sin(Math.PI / seg) * seg;
    o.win = true; fset(b, o, per, false);
    let u = 0;
    const pts = [];
    for (let i = 0; i < seg; i++) { const a = -i / seg * TAU; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    for (let i = 0; i < seg; i++) {
      const A = pts[i], B = pts[(i + 1) % seg];
      wq(b, A[0], A[1], B[0], B[1], y0, y1, base === undefined ? y0 : base, u); u += per / seg;
    }
    b.set('uv', 0, 0);
    const c0 = b.v(cx, y1, cz, 0, 1, 0), rb = b.n;
    for (let i = 0; i < seg; i++) b.v(pts[i][0], y1, pts[i][1], 0, 1, 0);
    for (let i = 0; i < seg; i++) b.tri(c0, rb + i, rb + (i + 1) % seg);
  }
  function parapet(b, x0, z0, x1, z1, y, h, t) {
    pbox(b, x0, y, z1 - t, x1, y + h, z1, y); pbox(b, x0, y, z0, x1, y + h, z0 + t, y);
    pbox(b, x0, y, z0 + t, x0 + t, y + h, z1 - t, y); pbox(b, x1 - t, y, z0 + t, x1, y + h, z1 - t, y);
  }
  function pset(bp, col, rough, metal, emis, mode) { bp.set('color', col[0], col[1], col[2]); bp.set('aMat', rough, metal || 0, emis || 0, mode || 0); }
  // Cartel plano mirando hacia yaw (normal = (sin yaw, 0, cos yaw)). r = rectángulo UV
  function sign(bs, cx, cy, cz, w, h, yaw, r, type, seed, inten, n) {
    const tx = Math.cos(yaw), tz = -Math.sin(yaw), nx = Math.sin(yaw), nz = Math.cos(yaw), hw = w / 2, hh = h / 2;
    bs.set('aSign', type, seed, inten, n || 0);
    bs.set('uv', r.u0, r.v0); const a = bs.v(cx - tx * hw, cy - hh, cz - tz * hw, nx, 0, nz);
    bs.set('uv', r.u1, r.v0); const b = bs.v(cx + tx * hw, cy - hh, cz + tz * hw, nx, 0, nz);
    bs.set('uv', r.u1, r.v1); const c = bs.v(cx + tx * hw, cy + hh, cz + tz * hw, nx, 0, nz);
    bs.set('uv', r.u0, r.v1); const d = bs.v(cx - tx * hw, cy + hh, cz - tz * hw, nx, 0, nz);
    bs.quad(a, b, c, d);
  }
  const FULL = { u0: 0, u1: 1, v0: 0, v1: 1 };
  const lin3 = (c) => [M.srgb2lin(c[0]), M.srgb2lin(c[1]), M.srgb2lin(c[2])];
  Object.assign(Kit, { wq, fset, plain, roofQ, pbox, mass, cylMass, parapet, pset, sign, FULL, lin3 });

  const COL = Kit.COL = {
    steel: M.hex(0x3a3d42), dark: M.hex(0x15171a), black: M.hex(0x0a0a0b), white: M.hex(0xe8e8e4), grey: M.hex(0x8a8d90), conc: M.hex(0x9a9690),
    bark: M.hex(0x4a3a2c), palmBark: M.hex(0x6b5d4c), leafDark: M.hex(0x1d3a16), red: M.hex(0xb3261e), yellow: M.hex(0xe3b023), blue: M.hex(0x1f5fbf),
    green: M.hex(0x2f7a3a), orange: M.hex(0xe0711c), wood: M.hex(0x7a5a3a), cream: M.hex(0xe9dcc0), teal: M.hex(0x1d8a86), brown: M.hex(0x5a4030),
    warm: [1.0, 0.72, 0.42], cool: [0.80, 0.90, 1.0], sodium: [1.0, 0.60, 0.25], shopWarm: [1.0, 0.80, 0.55], shopCool: [0.75, 0.88, 1.0]
  };

  // ------------------------------------------------------------------ vegetación (plantillas + instanciado)
  const UVC = { cluster: [0.5, 0.0, 1.0, 0.5], palm: [0.0, 0.0, 0.5, 0.5], bush: [0.0, 0.5, 0.5, 1.0], grass: [0.5, 0.5, 1.0, 1.0] };
  // Tarjeta de follaje centrada en P con normal N y normales esféricas respecto a (ox,oy,oz)
  function leafCard(g, px, py, pz, nx, ny, nz, size, rot, cell, col, sway, ox, oy, oz) {
    let ax = 0, ay = 1, az = 0; if (Math.abs(ny) > 0.9) { ax = 1; ay = 0; }
    let t1x = ay * nz - az * ny, t1y = az * nx - ax * nz, t1z = ax * ny - ay * nx;
    let l = Math.hypot(t1x, t1y, t1z) || 1; t1x /= l; t1y /= l; t1z /= l;
    const t2x = ny * t1z - nz * t1y, t2y = nz * t1x - nx * t1z, t2z = nx * t1y - ny * t1x;
    const c = Math.cos(rot), s = Math.sin(rot);
    const ux = (t1x * c + t2x * s) * size, uy = (t1y * c + t2y * s) * size, uz = (t1z * c + t2z * s) * size;
    const vx = (-t1x * s + t2x * c) * size, vy = (-t1y * s + t2y * c) * size, vz = (-t1z * s + t2z * c) * size;
    const r = UVC[cell], idx = [];
    const cs = [[-1, -1, r[0], r[3]], [1, -1, r[2], r[3]], [1, 1, r[2], r[1]], [-1, 1, r[0], r[1]]];
    for (const q of cs) {
      const x = px + ux * q[0] + vx * q[1], y = py + uy * q[0] + vy * q[1], z = pz + uz * q[0] + vz * q[1];
      let mx = x - ox, my = y - oy + 0.6, mz = z - oz; l = Math.hypot(mx, my, mz) || 1;
      g.set('uv', q[2], q[3]); g.set('color', col[0], col[1], col[2]); g.set('aWind', sway, 0, 1);
      idx.push(g.v(x, y, z, mx / l, my / l, mz / l));
    }
    g.quad(idx[0], idx[1], idx[2], idx[3]);
  }
  Kit.leafCard = leafCard;
  const treeT = Kit.treeT = { broad: [], palm: [], bush: [], cypress: [] };
  function makeTrees() {
    const rng = new M.RNG(G.SEED + 77);
    const greens = [[0.95, 1.0, 0.85], [0.78, 0.92, 0.70], [1.05, 1.02, 0.72], [0.70, 0.86, 0.78], [1.0, 0.92, 0.62]];
    for (let v = 0; v < 5; v++) {            // árbol de hoja ancha
      const p = W.newBuilder('prop'), g = W.newBuilder('veg');
      const h = rng.range(3.0, 4.4), r = rng.range(2.4, 3.3), cy = h + r * 0.52, tint = greens[v];
      pset(p, COL.bark, 0.92, 0, 0, 0);
      p.cyl(0, 0, 0, 0.24, 0.15, h + 0.3, 7, false, false);
      for (let k = 0; k < 3; k++) { const a = rng.range(0, TAU); p.cylP(0, h * 0.72, 0, Math.cos(a) * r * 0.5, h + r * 0.35, Math.sin(a) * r * 0.5, 0.09, 0.04, 5, false); }
      pset(p, [COL.leafDark[0] * tint[0], COL.leafDark[1] * tint[1], COL.leafDark[2] * tint[2]], 0.95, 0, 0, 0);
      p.sphere(0, cy, 0, r * 0.66, r * 0.52, r * 0.66, 8, 5);
      for (let k = 0; k < 15; k++) {
        const u = rng.range(-0.5, 1), a = rng.range(0, TAU), s = Math.sqrt(1 - u * u), dx = s * Math.cos(a), dz = s * Math.sin(a);
        const sh = rng.range(0.72, 1.0);
        leafCard(g, dx * r * 0.74, cy + u * r * 0.58, dz * r * 0.74, dx, u * 0.6 + 0.25, dz, rng.range(1.45, 2.1) * (r / 2.8), rng.range(0, TAU), 'cluster',
          [tint[0] * sh, tint[1] * sh, tint[2] * sh], 0.5 + 0.5 * (u * 0.5 + 0.5), 0, cy, 0);
      }
      treeT.broad.push({ p, g, r: 0.26, h: cy, crown: r * 0.55, strength: 15 });
    }
    for (let v = 0; v < 4; v++) {            // palmera
      const p = W.newBuilder('prop'), g = W.newBuilder('veg');
      const h = rng.range(7.0, 10.5), lean = rng.range(0.2, 1.1), la = rng.range(0, TAU);
      pset(p, COL.palmBark, 0.9, 0, 0, 0);
      const pts = [];
      for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push([Math.cos(la) * lean * t * t, h * t, Math.sin(la) * lean * t * t]); }
      for (let k = 0; k < 6; k++) { const a = pts[k], bq = pts[k + 1]; p.cylP(a[0], a[1], a[2], bq[0], bq[1], bq[2], M.lerp(0.24, 0.15, k / 6), M.lerp(0.24, 0.15, (k + 1) / 6), 7, false); }
      const top = pts[6];
      p.sphere(top[0], top[1], top[2], 0.3, 0.34, 0.3, 6, 4);
      const nf = 12;
      for (let k = 0; k < nf; k++) {
        const a = k / nf * TAU + rng.range(-0.2, 0.2), L = rng.range(3.0, 3.9), droop = k % 2 ? rng.range(0.85, 1.15) : rng.range(0.45, 0.7), rise = k % 2 ? 0.15 : 0.42;
        const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, wd = 0.72, sh = rng.range(0.75, 1.0);
        let prevL = -1, prevR = -1;
        for (let sI = 0; sI <= 4; sI++) {
          const t = sI / 4, hx = L * t, yy = L * (rise * t - droop * t * t);
          const x = top[0] + dx * hx, y = top[1] + 0.15 + yy, z = top[2] + dz * hx;
          g.set('color', 0.9 * sh, 1.0 * sh, 0.8 * sh); g.set('aWind', 1.0, 0, 0.4 + t * 1.6);
          g.set('uv', 0.008 + t * 0.482, 0.012); const vl = g.v(x + sx * wd, y - 0.10 * t, z + sz * wd, dx * 0.3, 0.95, dz * 0.3);
          g.set('uv', 0.008 + t * 0.482, 0.488); const vr = g.v(x - sx * wd, y - 0.10 * t, z - sz * wd, dx * 0.3, 0.95, dz * 0.3);
          if (sI > 0) g.quad(prevL, prevR, vr, vl);
          prevL = vl; prevR = vr;
        }
      }
      treeT.palm.push({ p, g, r: 0.24, h, top, crown: 0.45, strength: 12 });
    }
    for (let v = 0; v < 3; v++) {            // arbusto
      const p = W.newBuilder('prop'), g = W.newBuilder('veg');
      pset(p, COL.leafDark, 0.95, 0, 0, 0); p.sphere(0, 0.45, 0, 0.6, 0.45, 0.6, 6, 4);
      for (let k = 0; k < 6; k++) {
        const a = rng.range(0, TAU), sh = rng.range(0.7, 1.0);
        leafCard(g, Math.cos(a) * 0.3, 0.62, Math.sin(a) * 0.3, Math.cos(a), 0.35, Math.sin(a), rng.range(0.7, 0.95), rng.range(-0.3, 0.3), 'bush', [sh, sh, sh * 0.9], 0.12, 0, 0.3, 0);
      }
      treeT.bush.push({ p: p, g: g, r: 0.5 });
    }
    for (let v = 0; v < 2; v++) {            // ciprés
      const p = W.newBuilder('prop'), g = W.newBuilder('veg');
      const h = rng.range(7, 9.5);
      pset(p, COL.bark, 0.9, 0, 0, 0); p.cyl(0, 0, 0, 0.16, 0.12, 1.2, 6, false, false);
      pset(p, [0.03, 0.075, 0.035], 0.95, 0, 0, 0); p.sphere(0, h * 0.55 + 0.6, 0, 0.75, h * 0.5, 0.75, 7, 6);
      for (let k = 0; k < 14; k++) {
        const t = k / 13, a = rng.range(0, TAU), rr = 0.82 * Math.sin(Math.PI * (0.12 + 0.8 * t)), sh = rng.range(0.45, 0.62);
        leafCard(g, Math.cos(a) * rr, 1.2 + t * (h - 1.4), Math.sin(a) * rr, Math.cos(a), 0.3, Math.sin(a), rng.range(0.9, 1.25), rng.range(0, TAU), 'cluster', [sh * 0.8, sh, sh * 0.85], 0.3 + t * 0.7, 0, 1.2 + t * (h - 1.4), 0);
      }
      treeT.cypress.push({ p, g, r: 0.18, h, crown: 0.76, strength: 10 });
    }
  }
  // Los dos rangos comparten pivote para que el follaje siga al tronco al recibir un golpe.
  Kit.tree = function (type, x, y, z, scale, seed, collide) {
    const list = treeT[type], t = list[Math.floor(M.ihash(seed | 0, 7, 3) * list.length) % list.length];
    scale = scale || 1;
    const yaw = M.ihash(seed | 0, 3, 9) * TAU, sy = scale * (0.9 + 0.25 * M.ihash(seed | 0, 5, 1));
    const m = G.Geo.mat(x, y, z, yaw, scale, sy, scale);
    const bp = W.B('prop', x, z), bv = W.B('veg', x, z);
    const p0 = bp.add(t.p, m), v0 = bv.add(t.g, m);
    if (collide === false || type === 'bush') return;
    const h = sy * t.h, r = t.r * scale, col = W.addCircle(x, z, r, y, y + h);
    const extra = { y, h, mass: r * 16, topple: true, crown: scale * t.crown, strength: t.strength * scale };
    if (t.top) {
      extra.leanX = m[0] * t.top[0] + m[8] * t.top[2];
      extra.leanZ = m[2] * t.top[0] + m[10] * t.top[2];
    }
    return W.addBreakable(type, x, z, yaw, col, [
      { b: bp, v0: p0, v1: bp.n }, { b: bv, v0, v1: bv.n }
    ], null, extra);
  };
  // Mata de hierba / flores (parques)
  Kit.grass = function (x, y, z, s, seed, tint) {
    const g = W.B('veg', x, z);
    for (let k = 0; k < 2; k++) {
      const a = M.ihash(seed, k, 5) * Math.PI, dx = Math.cos(a) * s, dz = Math.sin(a) * s, r = UVC.grass, sh = 0.75 + 0.35 * M.ihash(seed, k, 8);
      if (tint) g.set('color', sh * tint[0], sh * tint[1], sh * tint[2]); else g.set('color', sh, sh, sh * 0.9);
      g.set('aWind', 0, 0, 0); g.set('uv', r[0] + 0.02, 0.992); const a0 = g.v(x - dx, y, z - dz, 0, 1, 0);
      g.set('uv', r[2] - 0.02, 0.992); const a1 = g.v(x + dx, y, z + dz, 0, 1, 0);
      g.set('aWind', 0.25, 0, 1.2); g.set('uv', r[2] - 0.02, 0.535); const a2 = g.v(x + dx, y + s * 1.7, z + dz, 0, 1, 0);
      g.set('uv', r[0] + 0.02, 0.535); const a3 = g.v(x - dx, y + s * 1.7, z - dz, 0, 1, 0);
      g.quad(a0, a1, a2, a3);
    }
  };

  // ------------------------------------------------------------------ paletas y arquetipos
  const PASTEL = [[1, 1, 1], [0.95, 0.80, 0.60], [0.95, 0.62, 0.48], [0.58, 0.74, 0.88], [0.66, 0.86, 0.68], [0.96, 0.80, 0.36], [0.90, 0.55, 0.62], [0.52, 0.62, 0.72], [0.86, 0.72, 0.56], [0.95, 0.50, 0.30], [0.42, 0.70, 0.72], [0.80, 0.80, 0.84]];
  const GREYS = [[1, 1, 1], [0.82, 0.84, 0.90], [1.0, 0.94, 0.86], [0.62, 0.64, 0.68], [0.9, 0.86, 0.8]];
  // El color del vidrio y la iluminación distinguen cada barrio, incluso a distancia.
  const GRAPHITE = [[0.12, 0.18, 0.25], [0.31, 0.4, 0.48], [0.24, 0.22, 0.31], [0.14, 0.25, 0.28], [0.50, 0.58, 0.63]];
  const ARCH = {
    brick: { wall: 1, tints: [[0.48, 0.61, 0.78], [0.32, 0.52, 0.83], [0.43, 0.42, 0.62]], styles: [3, 7, 1], fe: 0.7, trim: 4 },
    duplex: { wall: 11, tints: GRAPHITE, styles: [0, 4, 4, 1], balcony: 0.75, trim: 4 },
    coastal: { wall: 3, tints: [[0.61, 0.82, 0.86], [0.8, 0.86, 1], [0.4, 0.62, 0.73]], styles: [4, 4, 6], balcony: 0.6, trim: 4 },
    concrete: { wall: 0, tints: GRAPHITE, styles: [1, 3, 5, 6], trim: 0, fe: 0.3 },
    stone: { wall: 7, tints: GREYS, styles: [6, 3, 1], trim: 4, cornice: 1 },
    panel: { wall: 4, tints: GRAPHITE, styles: [1, 2, 6, 2], glassMetal: 0.58, trim: 4 }
  };
  const AQUA = M.hex(0x19f5ff), ROSE = M.hex(0xff227a), IRIS = M.hex(0xa172ff);
  const ICE = M.hex(0x90ceff), MINT = M.hex(0x29ffcc), SUN = M.hex(0xff9436);
  const DIST = {
    neon: { arch: ['brick', 'brick', 'duplex', 'concrete', 'stone', 'panel'], colors: [ROSE, ROSE, IRIS, AQUA], floors: [4, 10], w: [13, 26], signs: 1.0, back: [3, 9], shop: 0.98 },
    ensanche: { arch: ['duplex', 'brick', 'concrete', 'concrete', 'stone', 'panel'], colors: [AQUA, ICE, MINT, SUN], floors: [4, 10], w: [15, 30], signs: 0.58, back: [4, 11], shop: 0.75 },
    costa: { arch: ['coastal', 'coastal', 'duplex', 'panel'], colors: [AQUA, MINT, ICE], floors: [6, 15], w: [24, 44], signs: 0.6, back: [3, 8], shop: 0.9 },
    centro: { arch: ['stone', 'panel', 'panel', 'concrete'], colors: [AQUA, AQUA, ROSE, ICE, IRIS, MINT], floors: [7, 16], w: [22, 40], signs: 0.75, back: [2, 6], shop: 0.9 }
  };

  // ------------------------------------------------------------------ detalles
  function roofStuff(bf, bp, x0, z0, x1, z1, y, rng, rich) {
    const w = x1 - x0, d = z1 - z0;
    if (w < 6 || d < 6) return;
    const n = Math.min(7, Math.floor(rng.range(1, 2.5 + rich * 3) * (w * d > 500 ? 1.5 : 1)));
    for (let k = 0; k < n; k++) {
      const px = rng.range(x0 + 2.2, x1 - 2.2), pz = rng.range(z0 + 2.2, z1 - 2.2), kind = rng.next();
      if (kind < 0.42) {                                  // climatizador
        const sx = rng.range(0.9, 1.9), sz = rng.range(0.8, 1.4), sh = rng.range(0.8, 1.3);
        plain(bf, 4, [0.72, 0.74, 0.76]); pbox(bf, px - sx, y, pz - sz, px + sx, y + sh, pz + sz, y);
        pset(bp, COL.dark, 0.6, 0.5); bp.cyl(px, y + sh, pz, Math.min(sx, sz) * 0.62, Math.min(sx, sz) * 0.62, 0.08, 10, false, true);
      } else if (kind < 0.60) {                           // depósito de agua
        const r = rng.range(1.1, 1.6), hh = rng.range(1.8, 2.6);
        pset(bp, COL.steel, 0.7, 0.6);
        for (let q = 0; q < 4; q++) { const a = q / 4 * TAU + 0.78; bp.cyl(px + Math.cos(a) * r * 0.75, y, pz + Math.sin(a) * r * 0.75, 0.07, 0.07, 1.5, 5, false, false); }
        pset(bp, rng.chance(0.5) ? COL.wood : COL.grey, 0.8, 0.1);
        bp.cyl(px, y + 1.5, pz, r, r, hh, 12, true, false); bp.cyl(px, y + 1.5 + hh, pz, r * 1.04, 0.05, 0.7, 12, false, false);
      } else if (kind < 0.78) {                           // casetón de escalera
        const sx = rng.range(1.6, 2.6), sz = rng.range(1.6, 2.4);
        plain(bf, 0, [0.85, 0.85, 0.85], 8); pbox(bf, px - sx, y, pz - sz, px + sx, y + 2.7, pz + sz, y);
      } else if (kind < 0.90) {                           // antenas
        pset(bp, COL.steel, 0.5, 0.8);
        const hh = rng.range(3, 7); bp.cyl(px, y, pz, 0.05, 0.03, hh, 5, false, false);
        bp.box(px - 0.6, y + hh * 0.7, pz - 0.02, px + 0.6, y + hh * 0.7 + 0.04, pz + 0.02); bp.box(px - 0.4, y + hh * 0.85, pz - 0.02, px + 0.4, y + hh * 0.85 + 0.04, pz + 0.02);
      } else {                                            // parabólica
        pset(bp, COL.white, 0.5, 0.2);
        bp.cyl(px, y, pz, 0.06, 0.06, 0.9, 5, false, false);
        bp.sphere(px, y + 1.25, pz, 0.7, 0.28, 0.7, 10, 3, 0.55, 1.0);
      }
    }
  }
  // Marquesina/toldo a lo largo de una pared (lado s), sobresaliendo "out" metros
  function awning(bp, A, B, nx, nz, y, out, col, inset) {
    const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    const a0 = inset, a1 = len - inset;
    if (a1 - a0 < 2) return;
    const cx = A[0] + ux * (a0 + a1) / 2 + nx * out * 0.5, cz = A[1] + uz * (a0 + a1) / 2 + nz * out * 0.5;
    pset(bp, col, 0.85, 0);
    // tablero inclinado (semiejes: a lo largo, grosor, hacia fuera-abajo)
    bp.boxF(cx, y - 0.32, cz, ux * (a1 - a0) / 2, 0, uz * (a1 - a0) / 2, 0, 0.03, 0, nx * out * 0.5, -0.30, nz * out * 0.5);
    pset(bp, [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], 0.85, 0);
    bp.boxF(cx + nx * out * 0.5, y - 0.78, cz + nz * out * 0.5, ux * (a1 - a0) / 2, 0, uz * (a1 - a0) / 2, 0, 0.16, 0, nx * 0.02, 0, nz * 0.02);
  }
  const AWN = [M.hex(0xb3261e), M.hex(0x1d5f8a), M.hex(0x2f7a3a), M.hex(0xd9a441), M.hex(0x30343a), M.hex(0x7a2d5a), M.hex(0xd96a2a), M.hex(0xe8e2d0)];
  // Escalera de incendios en una pared
  function fireEscape(bp, A, B, nx, nz, base, gH, fh, n, rng) {
    const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    if (len < 8) return;
    const pos = rng.range(3.5, len - 3.5), w = 1.5, out = 1.0;
    pset(bp, COL.dark, 0.6, 0.7);
    const P = (a, o, y) => [A[0] + ux * a + nx * o, y, A[1] + uz * a + nz * o];
    for (let k = 1; k <= n; k++) {
      const y = base + gH + (k - 1) * fh + 0.25, c = P(pos, out * 0.5, y);
      bp.boxF(c[0], y, c[2], ux * w, 0, uz * w, 0, 0.04, 0, nx * out * 0.5, 0, nz * out * 0.5);
      const r1 = P(pos, out, y + 0.95);
      bp.boxF(r1[0], y + 0.95, r1[2], ux * w, 0, uz * w, 0, 0.03, 0, nx * 0.02, 0, nz * 0.02);
      for (const sd of [-1, 1]) { const e = P(pos + sd * w, out * 0.5, y + 0.5); bp.boxF(e[0], y + 0.5, e[2], ux * 0.02, 0, uz * 0.02, 0, 0.47, 0, nx * out * 0.5, 0, nz * out * 0.5); }
      for (let q = -2; q <= 2; q++) { const e = P(pos + q * w * 0.5, out, y + 0.48); bp.boxF(e[0], y + 0.48, e[2], ux * 0.015, 0, uz * 0.015, 0, 0.47, 0, nx * 0.015, 0, nz * 0.015); }
      if (k < n) {                                         // tramo de escalera inclinado
        const s = k % 2 ? 1 : -1, c2 = P(pos, out * 0.72, y + fh * 0.5);
        bp.boxF(c2[0], y + fh * 0.5, c2[2], ux * w * 0.8 * s, fh * 0.5, uz * w * 0.8 * s, 0, 0.03, 0, nx * 0.22, 0, nz * 0.22);
      }
    }
  }
  // Balcón corrido (losa + antepecho) por planta en una pared
  function balconies(bf, bp, A, B, nx, nz, base, gH, fh, n, tint, glassRail, i0, i1) {
    const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    const a0 = i0, a1 = len - i1, out = 1.25;
    if (a1 - a0 < 3) return;
    const cx = A[0] + ux * (a0 + a1) / 2, cz = A[1] + uz * (a0 + a1) / 2, hl = (a1 - a0) / 2;
    for (let k = 1; k <= n; k++) {
      const y = base + gH + (k - 1) * fh + 0.02;
      pset(bp, [tint[0] * 0.55, tint[1] * 0.55, tint[2] * 0.55], 0.85, 0);
      bp.boxF(cx + nx * out * 0.5, y, cz + nz * out * 0.5, ux * hl, 0, uz * hl, 0, 0.09, 0, nx * out * 0.5, 0, nz * out * 0.5);
      if (glassRail) pset(bp, [0.05, 0.09, 0.10], 0.08, 0.3); else pset(bp, [tint[0] * 0.5, tint[1] * 0.5, tint[2] * 0.5], 0.8, 0);
      bp.boxF(cx + nx * out, y + 0.55, cz + nz * out, ux * hl, 0, uz * hl, 0, 0.5, 0, nx * 0.03, 0, nz * 0.03);
      for (const sd of [-1, 1]) bp.boxF(cx + ux * hl * sd + nx * out * 0.5, y + 0.55, cz + uz * hl * sd + nz * out * 0.5, ux * 0.03, 0, uz * 0.03, 0, 0.5, 0, nx * out * 0.5, 0, nz * out * 0.5);
    }
  }
  // Tira luminosa (LED) entre dos puntos
  function glow(bp, ax, ay, az, bx, by, bz, t, col, E, mode, ph) {
    pset(bp, col, 0.4, 0, E, (mode === undefined ? 3 : mode) + (ph || 0) * 0.99);
    const cx = (ax + bx) / 2, cy = (ay + by) / 2, cz = (az + bz) / 2, hx = (bx - ax) / 2, hy = (by - ay) / 2, hz = (bz - az) / 2;
    if (Math.abs(hy) > Math.abs(hx) + Math.abs(hz)) bp.boxF(cx, cy, cz, t, 0, 0, hx, hy, hz, 0, 0, t);
    else { const l = Math.hypot(hx, hz) || 1; bp.boxF(cx, cy, cz, hx, hy, hz, 0, t, 0, -hz / l * t, 0, hx / l * t); }
  }
  Object.assign(Kit, { roofStuff, awning, fireEscape, balconies, glow, AWN, PASTEL, GREYS });

  const SIDES = [[0, 0, 1], [1, 1, 0], [2, 0, -1], [3, -1, 0]];     // índice, nx, nz
  function sideAB(s, x0, z0, x1, z1) { const p = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]; return [p[s], p[(s + 1) % 4]]; }

  // Ejes locales de fachada, en metros desde la esquina izquierda al mirar de frente.
  // Las tiras incrustadas solo necesitan su cara exterior.
  function frontage(bp, bs, A, B, nx, nz, phase) {
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const X = (u, d) => A[0] + nz * u + nx * d, Z = (u, d) => A[1] - nx * u + nz * d;
    function panel(u, y, w, h, d, depth, color, power, offset = 0) {
      if (w <= 0 || h <= 0) return;
      if (power) pset(bp, color, 0.28, 0.06, power, 3 + phase * 0.95);
      else pset(bp, color, 0.37, 0.62);
      bp.boxF(X(u,d), y, Z(u,d), nz*w/2, 0, -nx*w/2, nz*offset/2, h/2, -nx*offset/2,
        nx*depth/2, 0, nz*depth/2, depth ? 31 : 16);
    }
    function poster(u, y, w, d, index, color) {
      panel(u, y, w + .58, w*2 + .72, d/2, d, COL.black);
      sign(bs, X(u,d+.035), y, Z(u,d+.035), w, w*2, Math.atan2(nx,nz), G.Tex.adsP[index], 2, phase, 1.95);
      panel(u, y - w - .19, w*.89, .12, d+.01, 0, color, 2.8);
    }
    return { len, panel, poster };
  }

  // La marquesina es parte de la fachada. El borde luminoso queda bajo el
  // rótulo y los montantes sobresalen solo unos centímetros sobre la acera.
  function arcade(face, y, color, depth, inset) {
    const { len, panel } = face, width = len - inset * 2;
    panel(len/2, y, width, .38, depth/2, depth, COL.steel);
    panel(len/2, y-.17, width-.34, .14, depth, .055, color, 2.5);
    for (const side of [-1, 1]) {
      panel(len/2 + side*(width/2-.22), y/2, .42, y, .07, .14, COL.dark);
    }
  }

  // Aletas de fachada con el cableado protegido entre dos carcasas. Se
  // desvían sobre la segunda planta para enmarcar los locales a pie de calle.
  function fins(face, base, top, accent) {
    const { panel, len } = face, height = top - base;
    const jog = Math.min(2.1, len * .1), join = base + height * .36;
    for (const s of [-1,1]) {
      const edge = len/2 - s*(len/2-1.18);
      function strip(lo, hi, from, to) {
        const u = edge + s*(from + to)/2, h = hi - lo, cy = (hi + lo)/2, shift = s*(to - from);
        panel(u,cy, 1.42,h, .39,.8, COL.steel, 0,shift);
        panel(u,cy, .78,h, .81,.12, COL.dark, 0,shift);
        panel(u,cy, .22,h, .9,0, accent, 2.55,shift);
      }
      strip(base, join, jog, jog);
      strip(join, join+3.2, jog, 0);
      strip(join+3.2, top, 0, 0);
      for (let i = 0; i < 3; i++)
        panel(edge+s*(jog+.99),base+1+i*.8, .47,.18, .17,.37, ICE, 1.45, .13*s);
    }
    panel(len/2,top-.48, len-2.3,.95, .4,.8, COL.steel);
    panel(len/2,top-.6, len-2.4,.17, .82,0, accent, 2.1);
  }

  // Cartel de neón horizontal sobre un escaparate + su luz
  function shopSign(bs, bp, A, B, nx, nz, base, gH, rng, big, pos) {
    const T = G.Tex, len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
    const k = rng.int(0, T.signsH.length - 1), r = T.signsH[k];
    const h = big ? rng.range(1.25, 1.7) : rng.range(0.8, 1.05), w = Math.min(h * 4, len - 1.2);
    if (w < 2.4) return;
    const a = pos === undefined ? rng.range(w / 2 + 0.6, len - w / 2 - 0.6) : pos;
    const cy = base + gH + (big ? h * 0.35 : -h * 0.62), yaw = Math.atan2(nx, nz);
    const cx = A[0] + ux * a + nx * 0.22, cz = A[1] + uz * a + nz * 0.22;
    pset(bp, COL.black, 0.5, 0.3);
    bp.boxF(cx - nx * 0.11, cy, cz - nz * 0.11, ux * (w / 2 + 0.08), 0, uz * (w / 2 + 0.08), 0, h / 2 + 0.08, 0, nx * 0.1, 0, nz * 0.1);
    sign(bs, cx, cy, cz, w, w / 4, yaw, r, 0, rng.next(), big ? 2.4 : 2.0);
    W.addLight(cx + nx * 1.6, cy - 0.4, cz + nz * 1.6, big ? 13 : 10, lin3(r.col), big ? 0.85 : 0.6);
  }
  // Cartel vertical en banderola (dos caras)
  function bladeSign(bs, bp, A, B, nx, nz, y, rng) {
    const T = G.Tex, len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uz = (B[1] - A[1]) / len;
    const r = T.signsV[rng.int(0, T.signsV.length - 1)], h = rng.range(4.2, 6.6), w = h / 4, a = rng.range(1.2, len - 1.2), out = 0.35 + w / 2;
    const cx = A[0] + ux * a + nx * out, cz = A[1] + uz * a + nz * out, yawA = Math.atan2(ux, uz);
    pset(bp, COL.black, 0.5, 0.3);
    bp.boxF(cx, y, cz, nx * (w / 2 + 0.06), 0, nz * (w / 2 + 0.06), 0, h / 2 + 0.06, 0, ux * 0.07, 0, uz * 0.07);
    bp.boxF(cx - nx * (w / 2 + 0.15), y + h * 0.3, cz - nz * (w / 2 + 0.15), nx * 0.2, 0, nz * 0.2, 0, 0.04, 0, ux * 0.04, 0, uz * 0.04);
    bp.boxF(cx - nx * (w / 2 + 0.15), y - h * 0.3, cz - nz * (w / 2 + 0.15), nx * 0.2, 0, nz * 0.2, 0, 0.04, 0, ux * 0.04, 0, uz * 0.04);
    const sd = rng.next();
    sign(bs, cx + ux * 0.08, y, cz + uz * 0.08, w, h, yawA, r, 0, sd, 2.3);
    sign(bs, cx - ux * 0.08, y, cz - uz * 0.08, w, h, yawA + Math.PI, r, 0, sd, 2.3);
    W.addLight(cx + nx * 0.6, Math.min(y, 7), cz + nz * 0.6, 12, lin3(r.col), 0.7);
  }
  // Valla publicitaria en azotea (póster iluminado o pantalla LED)
  function billboard(bs, bp, x, y, z, yaw, w, led, rng) {
    const T = G.Tex, h = w / 2, nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
    pset(bp, COL.steel, 0.6, 0.7);
    for (const s of [-0.34, 0.34]) {
      bp.cyl(x + tx * w * s - nx * 0.25, y, z + tz * w * s - nz * 0.25, 0.09, 0.09, 1.6 + h, 5, false, false);
      bp.cylP(x + tx * w * s - nx * 0.25, y + 1.6 + h * 0.7, z + tz * w * s - nz * 0.25, x + tx * w * s - nx * 2.0, y, z + tz * w * s - nz * 2.0, 0.05, 0.05, 4, false);
    }
    pset(bp, COL.black, 0.6, 0.3);
    bp.boxF(x - nx * 0.12, y + 1.6 + h / 2, z - nz * 0.12, tx * (w / 2 + 0.15), 0, tz * (w / 2 + 0.15), 0, h / 2 + 0.15, 0, nx * 0.1, 0, nz * 0.1);
    if (led) {
      sign(bs, x, y + 1.6 + h / 2, z, w, h, yaw, FULL, 1, rng.next(), 2.6, Math.round(w * 14));
      W.addLight(x + nx * 4, y + 1.6 + h / 2, z + nz * 4, 20, [0.8, 0.85, 1.0], 0.9);
    } else {
      sign(bs, x, y + 1.6 + h / 2, z, w, h, yaw, T.adsL[rng.int(0, 7)], 2, rng.next(), 0.85);
      pset(bp, [1, 0.95, 0.85], 0.4, 0, 3.0, 1);
      for (const s of [-0.3, 0, 0.3]) bp.box(x + tx * w * s + nx * 0.9 - 0.1, y + 1.45, z + tz * w * s + nz * 0.9 - 0.1, x + tx * w * s + nx * 0.9 + 0.1, y + 1.55, z + tz * w * s + nz * 0.9 + 0.1);
    }
  }
  Object.assign(Kit, { shopSign, bladeSign, billboard, sideAB, SIDES });

  // ------------------------------------------------------------------ edificio de media altura
  function midrise(lot, street, rear, dname, rng, opt) {
    opt = opt || {};
    const D = DIST[dname] || DIST.ensanche;
    const A = ARCH[opt.arch || rng.pick(D.arch)];
    const x0 = lot.x0, z0 = lot.z0, x1 = lot.x1, z1 = lot.z1, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const bf = W.B('fac', cx, cz), bp = W.B('prop', cx, cz), bs = W.B('sign', cx, cz);
    const base = C.CURB;
    const n = opt.floors || rng.int(D.floors[0], D.floors[1]);
    const fh = rng.range(3.1, 3.6), hasShop = opt.shop !== undefined ? opt.shop : rng.chance(D.shop), gH = hasShop ? rng.range(4.3, 5.2) : rng.range(3.4, 3.9);
    const H = gH + n * fh, top = base + H;
    const style = rng.pick(A.styles);
    const o = {
      bay: style === 4 ? rng.range(3.4, 4.2) : rng.range(2.6, 3.6), floorH: fh, wall: A.wall, seed: rng.next(), style: style, gH: gH, shopBay: rng.range(4.0, 6.5),
      glassMetal: A.glassMetal ? A.glassMetal * rng.range(0.75, 1.2) : rng.range(0.2, 0.49), litBias: rng.range(-0.23, 0.22), glassTint: rng.pick([0, 0, 1, 4, 4, 6]), roof: 8,
      tint: opt.tint || rng.pick(A.tints)
    };
    mass(bf, x0, z0, x1, z1, base, top, o, street | rear, hasShop ? street : 0, base);
    const neon = dname === 'neon', civic = opt.cross || opt.beacon;
    const accent = opt.cross ? ICE : opt.beacon ? M.hex(0x427cff) : rng.pick(D.colors);
    const trimT = [o.tint[0] * 0.8, o.tint[1] * 0.8, o.tint[2] * 0.8];
    plain(bf, A.trim, A.trim === A.wall ? trimT : GRAPHITE[1], 8);
    const ph = rng.range(0.7, 1.2);
    parapet(bf, x0, z0, x1, z1, top, ph, 0.3);
    // cornisas en los lados a la calle
    for (const sd of SIDES) {
      if (!(street & (1 << sd[0]))) continue;
      const ab = sideAB(sd[0], x0, z0, x1, z1), Aq = ab[0], Bq = ab[1], nx = sd[1], nz = sd[2], e = 0.28;
      const bx0 = Math.min(Aq[0], Bq[0]) + (nx > 0 ? 0 : (nx < 0 ? -e : 0)), bx1 = Math.max(Aq[0], Bq[0]) + (nx > 0 ? e : 0);
      const bz0 = Math.min(Aq[1], Bq[1]) + (nz < 0 ? -e : 0), bz1 = Math.max(Aq[1], Bq[1]) + (nz > 0 ? e : 0);
      plain(bf, A.trim, A.trim === A.wall ? trimT : GRAPHITE[1], 8);
      if (hasShop) pbox(bf, bx0, base + gH - 0.28, bz0, bx1, base + gH + 0.05, bz1, base + gH - 0.28, true, true);
      pbox(bf, bx0, top + ph - 0.25, bz0, bx1, top + ph + 0.12, bz1, top + ph - 0.25, true, true);
      if (A.cornice && n > 4) pbox(bf, bx0, base + gH + (n - 1) * fh - 0.2, bz0, bx1, base + gH + (n - 1) * fh + 0.08, bz1, base, true, true);
      const face = frontage(bp, bs, Aq, Bq, nx, nz, o.seed), { len, panel } = face;
      if (hasShop && rng.chance(neon ? .78 : .48)) arcade(face, base + gH - 1.45, accent, rng.range(1.1, 1.7), rng.range(.35, 1.1));
      else panel(len/2, base+gH-.12, len-.5, .14, .31, .05, accent, 2.2);
      if (hasShop) {
        const ns = dname === 'neon' ? Math.max(1, Math.round(len / 9)) : (rng.chance(D.signs) ? Math.max(1, Math.round(len / 16)) : 0);
        for (let k = 0; k < ns; k++) shopSign(bs, bp, Aq, Bq, nx, nz, base, gH, rng, dname === 'neon' && rng.chance(0.35), (k + 0.5) / ns * len + rng.range(-1, 1));
        // Pantallas de pedido y puertas correderas vistas desde la acera.
        if (len > 16 && !civic) {
          const u = len/2;
          for (const side of [-1,1]) {
            panel(u+side*1.48, base+1.34, .16, 2.68, .065, .13, COL.dark);
            panel(u+side*.14, base+1.2, .046, .56, .075, .15, COL.steel);
            panel(u+side*(len/4+.8), base+.89, len/2-1.6, .06, .022, 0, accent, 1.2);
          }
          panel(u, base+2.6, 2.87, .17, .065, .13, COL.black);
          if (neon || o.seed < .28) face.poster(u+2.36, base+1.48, .88, .1, Math.floor(o.seed*8), accent);
        }
        W.addLight(Aq[0] + (Bq[0] - Aq[0]) * 0.5 + nx * 2.4, base + 2.7, Aq[1] + (Bq[1] - Aq[1]) * 0.5 + nz * 2.4, 13, accent, 0.85);
        if (len > 26) W.addLight(Aq[0] + (Bq[0] - Aq[0]) * 0.15 + nx * 2.4, base + 2.7, Aq[1] + (Bq[1] - Aq[1]) * 0.15 + nz * 2.4, 10, COL.shopWarm, 0.35);
      }
      // Traviesas y pantallas verticales de los hoteles con vistas al mar.
      const hotel = !civic && dname==='costa' && n>=7 && len>22 && o.seed<.66;
      if (hotel) {
        const edge = len-2.83, centre = base+gH+fh*(n-.18)/2;
        panel(edge,centre,2.75,(n-.2)*fh,.54,1.08,COL.dark);
        panel(edge-1.03,centre,.25,(n-.48)*fh,1.09,0,accent,2.6);
        panel(edge+1.03,centre,.16,(n-.48)*fh,1.09,0,accent,2.4);
        const sw = Math.min(1.76,n*fh/4);
        sign(bs,Aq[0]+nz*edge+nx*1.105,centre,Aq[1]-nx*edge+nz*1.105,sw,4*sw,Math.atan2(nx,nz),
          G.Tex.signsV[o.seed < .27 ? 0 : 22],0,o.seed,2.2);
      }
      if (rng.chance(neon ? .84 : .37)) {
        const l = len * rng.range(.35,.98), a = l/2 + rng.range(0,len-l);
        panel(a, top + ph - .06, l, neon ? .23 : .15, .32, .06, accent, 2.3);
      }
      if (len >= 15 && n >= 5 && (opt.fins || (neon && o.seed < .24) || (dname === 'centro' && o.seed > .65))) {
        fins(face, base + gH + .52, top + .6, accent);
      } else if (A.balcony && style === 4 && rng.chance(A.balcony + (dname === 'costa' ? 0.4 : 0))) {
        balconies(bf, bp, Aq, Bq, nx, nz, base, gH, fh, n, o.tint, dname === 'costa', rng.range(0.6, 2.5), rng.range(0.6, 2.5)+(hotel?4:0));
      } else if (!civic && len > 10 && rng.chance(neon ? .44 : .095)) {
        const w = Math.min(7, len * .35, (H - gH - 3) / 2);
        face.poster(rng.chance(.5) || hotel ? w*.5+1 : len-w*.5-1, base+gH+2+w, w, .52, rng.int(0,7), accent);
      } else if (!civic && rng.chance(neon ? .85 : .09)) {
        bladeSign(bs, bp, Aq, Bq, nx, nz, base + gH + rng.range(4.5, Math.max(4.6, (n-1)*fh*.55)), rng);
      } else if (A.fe && n >= 3 && n <= 9 && rng.chance(A.fe * .68)) {
        fireEscape(bp, Aq, Bq, nx, nz, base, gH, fh, n, rng);
      } else if (rng.chance(.5)) {
        // Canal de instalaciones al borde de la fachada, con dos testigos empotrados.
        const u = rng.chance(.5) || hotel ? 1 : len-1, h = top - base - gH - .28;
        panel(u, top-h/2, 1.38, h, .26, .54, COL.steel);
        panel(u-.28, top-h*.34, .16, h*.54, .55, 0, accent, 2.3);
        panel(u+.17, top-h*.22, .08, h*.3, .55, 0, ICE, 1.1);
      }
    }
    roofStuff(bf, bp, x0 + 0.4, z0 + 0.4, x1 - 0.4, z1 - 0.4, top, rng, 0.5);
    // valla en azotea
    if ((dname === 'neon' || dname === 'centro') && rng.chance(0.22) && x1 - x0 > 13) {
      const sd = SIDES.filter((s) => street & (1 << s[0]));
      if (sd.length) { const s = rng.pick(sd); billboard(bs, bp, cx + s[1] * ((x1 - x0) / 2 - 1.0), top + ph, cz + s[2] * ((z1 - z0) / 2 - 1.0), Math.atan2(s[1], s[2]), Math.min(12, (s[1] ? z1 - z0 : x1 - x0) - 2), rng.chance(0.4), rng); }
    }
    if (opt.cross) {                                     // cruz luminosa (hospital)
      const s = SIDES.find((q) => street & (1 << q[0])) || SIDES[0], px = cx + s[1] * ((x1 - x0) / 2 + 0.15), pz = cz + s[2] * ((z1 - z0) / 2 + 0.15), y = top - 3.2;
      pset(bp, [1, 0.08, 0.06], 0.4, 0, 5, 1);
      bp.boxF(px, y, pz, s[2] * 1.6, 0, s[1] * 1.6, 0, 0.5, 0, s[1] * 0.08, 0, s[2] * 0.08);
      bp.boxF(px, y, pz, s[2] * 0.5, 0, s[1] * 0.5, 0, 1.6, 0, s[1] * 0.08, 0, s[2] * 0.08);
      W.addLight(px + s[1] * 3, y, pz + s[2] * 3, 16, [1, 0.1, 0.08], 0.8);
    }
    if (opt.beacon) {                                    // comisaría: tiras azules
      pset(bp, [0.1, 0.3, 1], 0.4, 0, 4, 3);
      bp.box(x0 - 0.05, base + gH - 0.1, z0 - 0.05, x1 + 0.05, base + gH + 0.08, z1 + 0.05, 51);
      W.addLight(cx, base + gH, z1 + 3, 16, [0.15, 0.35, 1.0], 0.9);
    }
    W.addBox(x0, z0, x1, z1, 0, top + ph);
    return top + ph;
  }
  CB.midrise = midrise;

  // ------------------------------------------------------------------ rascacielos
  function roofPlant(bf, bp, x0, z0, x1, z1, y, accent) {
    // Los ventiladores se alojan en los extremos, fuera del helipuerto.
    const east = x1-x0 > z1-z0, length = east ? x1-x0 : z1-z0, width = east ? z1-z0 : x1-x0;
    if (length < 25) return;
    const count = Math.min(6, Math.floor((width-5)/3));
    for (const side of [-1,1]) {
      const cx = (x0+x1)/2 + (east ? side*(length/2-4.4) : 0), cz = (z0+z1)/2 + (east ? 0 : side*(length/2-4.4));
      const hx = east ? 1.86 : 1.5*count, hz = east ? 1.5*count : 1.86;
      plain(bf, 4, GRAPHITE[4], 4);
      pbox(bf, cx-hx, y, cz-hz, cx+hx, y+1.6, cz+hz);
      W.addBox(cx-hx, cz-hz, cx+hx, cz+hz, y, y+1.8);
      if (side > 0) {
        for (let i = 0; i < count; i++) {
          const delta = 3*(i-(count-1)/2), x = cx+(east ? 0 : delta), z = cz+(east ? delta : 0);
          pset(bp, COL.dark, .55, .72);
          bp.cyl(x, y+1.6, z, 1.27, 1.27, .16, 12, false, true);
          pset(bp, COL.steel, .39, .53);
          for (const a of [0, Math.PI/3, -Math.PI/3]) bp.obox(x, y+1.82, z, .98, .055, .1, a, 4);
        }
      } else {
        pset(bp, COL.black, .66, .4);
        for (let i = -count; i <= count; i++) {
          const delta = i*1.32;
          bp.obox(cx+(east ? 0 : delta), y+1.71, cz+(east ? delta : 0), east ? 1.36 : .38, .11, east ? .38 : 1.36, 0, 55);
        }
      }
      glow(bp, cx-hx,y+1.21,cz-hz,cx+(east ? -hx : hx),y+1.21,cz+(east ? hz : -hz),.085,accent,1.9,3);
    }
  }

  // Cada torre conserva el mismo sistema de fachada en todos sus retranqueos.
  // Los montantes y voladizos ocupan la zona libre que deja el podio.
  function towerSkin(bp, bs, rect, y, top, kind, accent, phase, last) {
    const h = top-y, middle = (y+top)/2;
    if (h < 3) return;
    for (const [s,nx,nz] of SIDES) {
      const face = frontage(bp, bs, ...sideAB(s,...rect), nx, nz, phase);
      const { panel, len } = face;
      if (kind === 'ribbon' || kind === 'punched') {
        // Terrazas técnicas y franjas de luz horizontales interrumpidas.
        const count = kind === 'ribbon' ? Math.max(1, Math.floor(h/22)) : 1;
        for (let j = 0; j < count; j++) {
          const cy = top - .7 - j*h/count, cut = ((s+j) % 2 ? .32 : .68) * len;
          panel(len/2, cy, len+1.6, 1.26, .42, .82, COL.dark);
          panel(cut/2, cy+.3, cut, .24, .855, .05, accent, 3.2);
          panel(cut+1, cy+.3, 1.1, .24, .855, .05, ICE, 1.8);
        }
      } else if (kind === 'strips') {
        const offset = s % 2 ? len-.13*len : .13*len;
        panel(offset, middle, 2.3, h, .5, 1, COL.dark);
        panel(offset-.47, middle, .38, h*.94, 1.03, .08, accent, 3.1);
        panel(offset+.4, top-h*.27, .2, h*.48, 1.03, .08, accent, 2.7);
      } else {
        // Costillas inclinadas hacia la corona. Alternan la orientación por cara.
        const step = Math.min(len*.15, h*.13), side = (s%2 ? 1 : -1);
        const u = side > 0 ? 1.2 + step/2 : len - 1.2 - step/2;
        panel(u, middle, 1.9, h, .49, 1, COL.steel, 0, side*step);
        panel(u, middle, .86, h, 1.02, .08, COL.black, 0, side*step);
        panel(u+side*step*.12, middle+h*.12, .33, h*.7, 1.08, .06, accent, 3.2, side*step*.7);
      }
      if (last || h > 35) {
        panel(len/2, top-.45, len+.04, .9, .32, .72, COL.dark);
        if (kind === 'strips' || kind === 'curtain')
          panel(len*.62, top-.5, len*.56, .21, .72, .08, accent, 2.8);
      }
    }
  }

  // Los hitos comparten el podio comercial de las demás torres. Encima de él
  // cada volumen tiene un colisionador con la misma orientación que su planta.
  // Modelo, índice de rótulo, módulos de altura y dos acentos. Cada módulo
  // es de una planta salvo en la hélice (dos) y los jardines (cuatro).
  const skyline = {
    '4,4': ['helix', 24, 24, AQUA, ICE],
    '5,5': ['bridge', 16, 46, ROSE, AQUA],
    '6,3': ['orbit', 12, 30, IRIS, MINT],
    '6,5': ['garden', 23, 11, MINT, AQUA],
    '2,5': ['orbit', 7, 15, ROSE, ICE],
    '0,4': ['helix', 2, 14, MINT, AQUA],
    '8,2': ['garden', 20, 5, AQUA, ROSE],
    '8,6': ['bridge', 24, 24, IRIS, ICE]
  };
  CB.skyscrapers = [];
  function signature(bf,bp,bs,x,z,y,lot,spec,rng) {
    const [type,logo,height,primary,secondary] = spec;
    const steel = M.hex(0x37465e), pearl = M.hex(0x9faec7);
    const width = lot.x1-lot.x0, depth = lot.z1-lot.z0;
    const radius = Math.min(width, depth)*.5;
    const fh = 3.8, phase = rng.next();
    const facade = { wall:4, style:2, bay:3, seed:phase, floorH:fh, glassMetal:.86, litBias:-.13,
      glassTint:rng.pick([0,4,6]), tint:GRAPHITE[0], roof:8 };
    const emit = (color, power = 2.65) => pset(bp,color,.22,.12,power,3+phase*.94);
    function block(cx,cz,w,d,bottom,top,yaw,style) {
      const m = G.Geo.mat(cx,0,cz,yaw);
      bf.setM(m);
      const seed = M.ihash(Math.round(cx*13),Math.round(cz*13),Math.round(bottom));
      mass(bf,-w,-d,w,d,bottom,top,{...facade,style,seed},15,0,bottom);
      bf.setM(null);
      // La cara inferior da sombra a los voladizos, pasarelas y balcones.
      pset(bp,steel,.35,.71);
      bp.obox(cx,bottom,cz,w,.025,d,yaw,8);
      W.addOBox(cx,cz,w,d,yaw,bottom,top);
    }
    function badge(cx,cz,top,w,d) {
      for (const side of [-1,1]) {
        const z0 = cz+side*(d+.35);
        pset(bp,COL.dark,.26,.58);
        bp.box(cx-w/2-.34,top-w/4-.6,z0-.35,cx+w/2+.34,top,z0+.35);
        sign(bs,cx,top-.3-w/8,z0+side*.37,w,w/4,side>0 ? 0 : Math.PI,G.Tex.signsH[logo],0,phase,1.85);
      }
    }
    function beacon(cx,cz,h) {
      pset(bp,steel,.24,.68);
      bp.cyl(cx,h,cz,.82,.09,9,8,true,true);
      W.addCircle(cx,cz,.48,h,h+9);
      pset(bp,ROSE,.2,0,4.5,2+phase*.98);
      bp.sphere(cx,h+9,cz,.39,.48,.39,8,4);
    }
    function pad(cx,cz,h,r,c) {
      pset(bp,steel,.34,.62);
      bp.cyl(cx,h,cz,r,r,.45,32,false,true);
      W.addCircle(cx,cz,r,h,h+.45);
      emit(c);
      bp.cyl(cx,h+.09,cz,r+.05,r+.05,.23,32,false,false);
      for (const delta of [-.2,.2])
        bp.box(cx+(delta-.04)*r,h+.46,cz-r*.34,cx+(delta+.04)*r,h+.505,cz+r*.34,4);
      bp.box(cx-.17*r,h+.46,cz-.042*r,cx+.17*r,h+.505,cz+.042*r,4);
      for (let i=0; i<24; i++) {
        const a = i*TAU/24;
        bp.obox(cx+r*.86*Math.sin(a),h+.47,cz+r*.86*Math.cos(a),r*.09,.03,.18,a,4);
      }
    }
    let roof = y;
    if (type === 'helix') {
      // Cada pareja de plantas rota unos grados. Las bandas recorren la
      // cornisa y las cuatro aristas siguen el giro hasta la plataforma.
      const angle = Math.PI*.57/height;
      for (let i=0; i<height; i++) {
        const t = i/(height-1), yaw = angle*i, h = y+(i+1)*2*fh;
        const r = radius*(.62 - .136*Math.sin(t*Math.PI)), d = r*.88;
        block(x,z,r,d,h-fh*2,h,yaw,2);
        const m = G.Geo.mat(x,0,z,yaw);
        bp.setM(m);
        pset(bp,pearl,.32,.72);
        bp.box(-r-.44,h-1.05,-d-.44,r+.44,h,d+.44);
        emit(i%4 ? primary : secondary,i%4 ? 2.14 : 3.5);
        bp.box(-r-.5,h-.83,-d-.5,r+.5,h-.51,d+.5,51);
        for (const side of [-1,1]) {
          pset(bp,steel,.31,.61);
          bp.box(side*(r-1.48)-.93,h-fh*2,-d-.13,side*(r-1.48)+.93,h,d+.13,51);
          emit(secondary);
          bp.box(side*(r-1.48)-.27,h-fh*2,-d-.18,side*(r-1.48)+.27,h-.98,d+.18,48);
        }
        bp.setM(null);
        W.addOBox(x,z,r+.46,d+.46,yaw,h-1.05,h);
        roof = h;
      }
      pad(x,z,roof,radius*.37,primary);
    } else if (type === 'bridge') {
      // Dos alas y una galería acristalada. El vacío central queda libre
      // para volar entre las torres o aterrizar sobre la galería.
      const dx = width*.265, w = width*.126, d = depth*.252;
      const floor = y+Math.floor(height*.67)*fh;
      for (const side of [-1,1]) {
        const cx = x+dx*side, h = y+height*fh+(side<0?4*fh:0), c = side>0 ? primary : secondary;
        block(cx,z,w,d,y,h,0,2);
        for (const wall of [-1,1]) {
          const x0 = cx+w*wall;
          pset(bp,steel,.23,.7);
          bp.box(x0-.75,y,z-d-.85,x0+.75,h+1,z+d+.85);
          emit(c);
          bp.box(x0-.28,y+.24,z-d-.89,x0+.28,h+.5,z+d+.89,48);
          // Celosía oblicua sobre la fachada lateral.
          const n = Math.round(height/8);
          for (let k=0;k<n;k++) {
            const gap = (h-y)/n, dz = (d-1.2)*(k%2 ? 1:-1);
            pset(bp,pearl,.33,.75);
            bp.boxF(x0+wall*.88,y+(k+.5)*gap,z,.24,0,0,0,gap*.5,dz,0,0,1.25);
            emit(c);
            bp.boxF(x0+wall*1.14,y+(k+.5)*gap,z,.04,0,0,0,gap*.5,dz,0,0,.33,3);
          }
        }
        for (const n of [-1,1]) {
          const face = frontage(bp,bs,[cx-w*n,z+n*d],[cx+w*n,z+n*d],0,n,phase);
          const {panel} = face;
          // Pilastras retraídas con luminosidad de borde opuesta en cada ala.
          const pos = w - n*side*w*.63;
          panel(pos,y+(h-y)*.4,2.5,(h-y)*.8,.31,.66,steel);
          panel(pos-.34,y+(h-y)*.4,.31,(h-y)*.75,.67,.09,c,2.85);
          panel(pos+.4,y+(h-y)*.25,.16,(h-y)*.49,.67,.08,c,2.15);
          for (let j=1; j<height/8; j++) {
            const level = y+j*8*fh;
            panel(w,level,2*w-1.2,1.05,.27,.62,steel);
            panel(w+n*side*w*.3,level,1.22*w,.26,.65,.05,c,2.15);
          }
          for (let j=0;j<3;j++)
            panel(pos+.4,y+(h-y)*.51+j*1.4,1.6,.63,.72,.03,ICE,1.9,.42);
        }
        block(cx,z,w*.82,d*.77,h,h+fh*2,0,6);
        badge(cx,z,h-.7,w*1.52,d);
        if (side>0) pad(cx,z,h+fh*2,w*.74,c);
        else beacon(cx,z,h+fh*2);
        roof = Math.max(roof,h+fh*2);
      }
      const reach = dx-w, half = 7.2;
      block(x,z,reach,half,floor,floor+3*fh,0,2);
      for (const k of [0,1]) {
        const edge = floor+k*3*fh;
        pset(bp,steel,.3,.64);
        bp.box(x-reach,edge-.55,z-half-.7,x+reach,edge+.55,z+half+.7);
        emit(k ? primary : secondary);
        bp.box(x-reach,edge-.18,z-half-.74,x+reach,edge+.18,z+half+.74,48);
      }
      W.addBox(x-reach,z-half-.7,x+reach,z+half+.7,floor-.55,floor+3*fh+.55);
      for (let i=0; i<=8; i++) {
        const xx = x-reach+reach*i*.25;
        pset(bp,steel,.28,.52);
        bp.boxF(xx,floor+1.5*fh,z,.27,0,0,(i%2 ? 1:-1)*reach/8,1.5*fh,0,0,0,half+.24,51);
      }
      badge(x,z,floor+2.45*fh,reach*1.36,half+.42);
    } else if (type === 'orbit') {
      // Observatorio. El vidrio avellanado lleva una banda ecuatorial y
      // dos anillos inclinados con balizas, tangentes a su superficie.
      const r = radius*.49, stem = radius*.315;
      roof = y+height*fh;
      cylMass(bf,x,z,stem,y,roof,facade,32,y);
      W.addCircle(x,z,stem,y,roof);
      for (let i=0;i<12;i++) {
        const a = i*TAU/12, dx = Math.sin(a), dz = Math.cos(a);
        pset(bp,steel,.32,.68);
        bp.obox(x+dx*stem, (y+roof)/2,z+dz*stem,.61,(roof-y)/2,.67,a);
        emit(i%2 ? primary : secondary);
        bp.obox(x+dx*(stem+.72),(y+roof)/2,z+dz*(stem+.72),.16,(roof-y)*.485,.05,a,16);
      }
      for (let k=0; k<3; k++) {
        const r0 = r*(k===2 ? .92 : 1.22-k*.24), h = k===2 ? roof-2*fh : y+(k*4+2)*fh;
        cylMass(bf,x,z,r0,h,h+fh*2,facade,36,h);
        W.addCircle(x,z,r0,h,h+fh*2);
        pset(bp,steel,.22,.51); bp.cyl(x,h-.3,z,r0+.3,r0+.3,.96,36,true,false);
        emit(secondary); bp.cyl(x,h+.2,z,r0+.4,r0+.4,.28,36,false,false);
      }
      const hub = roof+r*.82;
      pset(bp,M.hex(0x173a5f),.12,.74);
      bp.sphere(x,hub,z,r,r,r,48,24);
      for (let i=-12;i<12;i++) {
        const q = r*Math.sqrt(1-((i+.5)/12)**2), level = hub+i*r/12;
        W.addCircle(x,z,q,level,level+r/12);
        if (i%2===0 && i>-10) {
          const a = r*Math.sqrt(1-(i/12)**2);
          emit(i%4 ? primary : secondary,1.86);
          bp.cyl(x,level-.16,z,a+.17,a+.17,.32,48,false,false);
        }
      }
      for (const slope of [-1,1]) {
        const ring = r*(slope>0 ? 1.24:1.46);
        // Cuatro puntales unen cada anillo al observatorio.
        for (let i=0; i<4; i++) {
          const a = TAU*(i+.5)/4, dx = Math.sin(a), dz = Math.cos(a);
          const start = r*.86, dy = dx*slope*.48;
          pset(bp,pearl,.21,.64);
          bp.cylP(x+dx*start,hub+dy*start,z+dz*start,x+dx*ring,hub+dy*ring,z+dz*ring,.84,.4,8,false);
          W.addOBox(x+dx*(start+ring)/2,z+dz*(start+ring)/2,.55,(ring-start)/2,a,
            hub+Math.min(dy*start,dy*ring)-.57,hub+Math.max(dy*start,dy*ring)+.57);
        }
        for (let i=0; i<48; i++) {
          const a = (i+.5)*TAU/48, dx = Math.sin(a)*ring, dz = Math.cos(a)*ring;
          const h = hub + dx*slope*.48, hx = ring*Math.tan(Math.PI/48);
          const ax = Math.cos(a)*hx, az = -Math.sin(a)*hx;
          pset(bp,steel,.3,.63);
          bp.boxF(x+dx,h,z+dz,ax,ax*slope*.48,az,0,.55,0,.65*Math.sin(a),0,.65*Math.cos(a));
          emit(i%6 ? (slope>0 ? primary : secondary) : ICE,3.2);
          bp.boxF(x+dx,h,z+dz,ax,ax*slope*.48,az,0,.32,0,.69*Math.sin(a),0,.69*Math.cos(a),48);
          const dy = .55+Math.abs(ax)*.48;
          W.addOBox(x+dx,z+dz,hx,.66,a,h-dy,h+dy);
          if (i%3===0) {
            pset(bp,ICE,.32,0,2.6,4+i/144);
            bp.sphere(x+dx,h+.61,z+dz,.52,.42,.52,6,4);
          }
        }
      }
      roof = hub+r;
    } else {
      // Jardines elevados: cajas en voladizo con núcleos comunes y
      // jardineras en el lado que deja libre el siguiente nivel.
      const w = width*.29, d = depth*.24;
      for (let k=0; k<height; k++) {
        const side = k%2 ? 1 : -1, cx = x+side*width*.106;
        const h = y+(k+1)*fh*4, tone = k%3 ? primary : secondary;
        block(cx,z,w,d,h-fh*4,h,0,k%3 ? 2 : 6);
        pset(bp,steel,.22,.63);
        bp.box(cx-w-.26,h-1.3,z-d-.26,cx+w+.26,h,z+d+.26);
        emit(tone);
        bp.box(cx-w-.29,h-.72,z-d-.29,cx+w+.29,h-.42,z+d+.29,51);
        for (const n of [-1,1]) {
          const z0 = z+n*d, edge = cx+side*(w-3.5);
          pset(bp,pearl,.35,.63);
          bp.box(edge-1,h-4*fh,z0-.47,edge+1,h,z0+.47);
          emit(tone,2);
          for (const offset of [-.42,.42])
            bp.box(edge+offset-.11,h-4*fh+.75,z0-.52,edge+offset+.11,h-.63,z0+.52,48);
        }
        const px = cx+side*(w-4);
        pset(bp,pearl,.32,.68);
        bp.box(px-1.6,h,z-d+1,px+1.6,h+.9,z+d-1);
        W.addBox(px-1.6,z-d+1,px+1.6,z+d-1,h,h+.9);
        for (let j=0;j<7;j++) {
          const pz = z+(j-3)*(d-3)/3;
          Kit.tree(j%2 ? 'bush' : 'palm',px,h+.88,pz,j%2 ? 1.5 : .67,k*37+j+171);
        }
        roof = h;
      }
      pad(x,z,roof,9,primary);
    }
    CB.skyscrapers.push({type,x,z,base:y,roof});
  }

  function shoppingGallery(face, bs, ax,az, nx,nz, base,pgH,pH,opt,side) {
    const project = opt.project;
    const {len,panel} = face, yaw = Math.atan2(nx,nz);
    const width = len/2-13, top = base+pH;
    const text = (u,h,w,d,idx) => sign(bs,ax+nz*u+nx*d,h,az-nx*u+nz*d,w,w/4,yaw,G.Tex.signsH[idx],0,.37,2.1);
    for (const s of [-1,1]) {
      const mid = len/2+s*(width/2+11.5), c = project[s===1 ? 3 : 4];
      // Galerías comerciales con seis accesos y franjas de luz continua.
      const awningY = base+pgH-1.68;
      panel(mid,awningY,width,.54,.84,1.7,COL.dark);
      panel(mid,awningY-.06,width-.35,.11,1.72,0,c,2.5);
      const length = width/3;
      for (let i=-1;i<=1;i++) {
        const u = mid+i*length;
        panel(u,awningY+.79,5.56,1.39,.12,.24,COL.black);
        text(u,awningY+.79,5.19,.26,(project[1]+side*3+i+s*5+32)%32);
        panel(u,2.72,2.89,.15,.09,.18,c,1.34);
        for (const f of [-1,1]) {
          panel(u+1.37*f,1.41,.16,2.71,.08,.16,COL.steel);
          panel(u+.14*f,1.28,.06,.71,.12,.18,ICE,1.25);
          panel(u+(length/2-.12)*f,awningY/2,.16,awningY,.21,.42,COL.dark);
        }
      }
      const signH = Math.min(pH-pgH-1.9,12);
      if (opt.screens && s===1 && signH>3.5) {
        // Las dos manzanas de Pantallas conservan el carrusel de anuncios.
        const w = Math.min(2*signH, width-2), cy = top-signH*.5-1.26;
        panel(mid,cy,w+.74,w/2+.8,.35,.7,COL.black);
        panel(mid,cy-w/4-.2,w-.3,.13,.72,0,c,2.4);
        sign(bs,ax+nz*mid+nx*.74,cy,az-nx*mid+nz*.74,w,w/2,yaw,FULL,1,M.ihash(ax,az,side),2.25,Math.round(w*16));
        W.addLight(ax+nz*mid+nx*5,cy,az-nx*mid+nz*5,19,c,.83);
      } else if (signH > 3.5) {
        const h = top-signH*.5-1.26, end = mid + s*(width/2-signH*.25-1.4);
        face.poster(end,h,signH/2,.56,(side+project[1]+s+8)%8,c);
        for (let j=0;j<5;j++) {
          const at = mid-s*(width/2-2-j*1.29);
          panel(at,h,.69,signH,.49,.93,COL.dark,0,-s*1.37);
          panel(at,h,.17,signH,.98,.06,c,2.25,-s*1.37);
        }
      }
      W.addLight(ax+nz*mid+nx*2.43,base+2.9,az-nx*mid+nz*2.43,13,c,.88);
    }
    const w = Math.min(17, (pH-pgH-.65)*4);
    panel(len/2,base+pgH+w/8,w+.46,w/4+.3,.21,.42,COL.dark);
    text(len/2,base+pgH+w/8,w,.46,project[1]);
  }

  function tower(lot, street, rng, rank, opt) {
    opt = opt || {};
    const x0 = lot.x0, z0 = lot.z0, x1 = lot.x1, z1 = lot.z1, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    const bf = W.B('fac', cx, cz), bp = W.B('prop', cx, cz), bs = W.B('sign', cx, cz);
    const base = C.CURB, accent = opt.project ? opt.project[3] : rng.pick(DIST.centro.colors);
    // podio
    const pgH = rng.range(5.5, 8), pfh = rng.range(3.8, 4.4), pn = rng.int(1, 4), pH = pgH + pn * pfh;
    const stoneP = rng.chance(0.55);
    const po = {
      bay: rng.range(3.2, 4.6), floorH: pfh, wall: stoneP ? 7 : 4, seed: rng.next(), style: stoneP ? rng.pick([3, 6, 1]) : 2, gH: pgH, shopBay: rng.range(5.5, 8),
      glassMetal: 0.49, litBias: 0.12, glassTint: rng.pick([0, 1, 4, 6]), roof: 8, tint: stoneP ? GREYS[1] : rng.pick(GRAPHITE)
    };
    mass(bf, x0, z0, x1, z1, base, base + pH, po, 15, street, base);
    plain(bf, po.wall, [po.tint[0] * 0.85, po.tint[1] * 0.85, po.tint[2] * 0.85], 8);
    parapet(bf, x0, z0, x1, z1, base + pH, 1.0, 0.35);
    for (const sd of SIDES) {
      if (!(street & (1 << sd[0]))) continue;
      const ab = sideAB(sd[0], x0, z0, x1, z1), Aq = ab[0], Bq = ab[1];
      // Porche metálico con dintel retroiluminado y portal central.
      const mx = (Aq[0] + Bq[0]) / 2, mz = (Aq[1] + Bq[1]) / 2;
      const face = frontage(bp, bs, Aq, Bq, sd[1], sd[2], po.seed), { len: ln, panel } = face;
      const lintel = base + pgH - 1.55, mid = ln/2, porch = Math.min(17, ln*.74);
      arcade(face, lintel, accent, 3, mid-porch/2);
      W.addBox(mx-Math.abs(sd[2])*porch/2, mz-Math.abs(sd[1])*porch/2, mx+Math.abs(sd[2])*porch/2+sd[1]*3, mz+Math.abs(sd[1])*porch/2+sd[2]*3, lintel-.24, lintel+.19);
      for (const k of [-1,1]) {
        panel(mid + k*2.55, lintel/2, .32, lintel, .12, .24, COL.black);
        panel(mid + k*2.55, lintel/2, .1, lintel-.95, .25, 0, ICE, 1.8);
        panel(mid + k*(porch/2-1.36), lintel-.11, 1.65, .16, 3.06, .08, ICE, 1.8);
      }
      panel(mid, base+pH+.21, ln+.38, 1.25, .46, .95, COL.dark);
      panel(mid, base+pH-.13, ln+.4, .26, .97, .15, accent, 3.8);
      W.addLight(mx + sd[1] * 3, base + 3.2, mz + sd[2] * 3, 16, accent, 1.1);
      if (ln > 30) { W.addLight(Aq[0] + (Bq[0] - Aq[0]) * 0.18 + sd[1] * 3, base + 3.2, Aq[1] + (Bq[1] - Aq[1]) * 0.18 + sd[2] * 3, 12, COL.shopCool, 0.4); W.addLight(Aq[0] + (Bq[0] - Aq[0]) * 0.82 + sd[1] * 3, base + 3.2, Aq[1] + (Bq[1] - Aq[1]) * 0.82 + sd[2] * 3, 12, COL.shopCool, 0.4); }
      if (opt.project) {
        shoppingGallery(face,bs,Aq[0],Aq[1],sd[1],sd[2],base,pgH,pH,opt,sd[0]);
      } else if (opt.screens || rng.chance(.36)) {
        const sw = Math.min(ln * .62, 24), yaw = Math.atan2(sd[1], sd[2]), cy = base+pgH+sw/4+.68;
        panel(mid, cy, sw+.72, sw/2+.8, .56, 1.14, COL.black);
        panel(mid, cy-sw/4-.23, sw*.85, .16, 1.16, 0, accent, 2.6);
        sign(bs, mx + sd[1]*1.16, cy, mz + sd[2]*1.16, sw, sw/2, yaw, FULL, 1, rng.next(), 2.85, Math.round(sw * 16));
        W.addLight(mx + sd[1] * 7, cy, mz + sd[2] * 7, 24, accent, .95);
      } else {
        shopSign(bs, bp, Aq, Bq, sd[1], sd[2], base, pgH, rng, true, mid);
        const width = Math.min(6.8, (ln-porch)/2-1.2, (pH-4.4)/2);
        if (width > 2.8) face.poster(width/2+.68, base+width+2.5, width, .42, rng.int(0,7), accent);
      }
    }
    if (opt.project) {
      signature(bf,bp,bs,cx,cz,base+pH,lot,opt.project,rng);
      W.addBox(x0,z0,x1,z1,0,base+pH);
      for (const a of [x0,x1-.35]) W.addBox(a,z0,a+.35,z1,base+pH,base+pH+1);
      for (const b of [z0,z1-.35]) W.addBox(x0,b,x1,b+.35,base+pH,base+pH+1);
      return CB.skyscrapers.at(-1).roof;
    }
    // fuste
    const kind = opt.kind || rng.pick(['curtain', 'curtain', 'curtain', 'ribbon', 'strips', 'strips', 'punched', 'round']);
    const H = opt.height || M.lerp(55, 215, Math.pow(rank, 1.2)) * rng.range(0.78, 1.15);
    const fh = rng.range(3.5, 4.1);
    const so = {
      bay: rng.range(2.6, 3.8), floorH: fh, seed: rng.next(), gH: 0, roof: 8, litBias: rng.range(-0.45, .04), glassTint: rng.pick([0, 0, 1, 4, 4, 6]),
      wall: 4, style: 2, glassMetal: rng.range(.62, .86), tint: rng.pick(GRAPHITE)
    };
    if (kind === 'ribbon') { so.style = 1; so.wall = rng.pick([0, 4, 6]); so.glassMetal = rng.range(0.45, 0.7); }
    else if (kind === 'strips') { so.style = 6; so.wall = rng.pick([6, 0, 4]); so.bay = rng.range(2.2, 3.0); }
    else if (kind === 'punched') { so.style = rng.pick([3, 0, 7]); so.wall = rng.pick([6, 4, 7]); so.glassMetal = rng.range(0.43, 0.62); }
    const inset = rng.range(3, Math.min(8, Math.min(w, d) * 0.16));
    let tx0 = x0 + inset, tz0 = z0 + inset, tx1 = x1 - inset, tz1 = z1 - inset, y = base + pH, topY;
    const floorsTotal = Math.max(8, Math.round(H / fh));
    if (kind === 'round') {
      so.style = rng.pick([2, 1, 6]); so.glassMetal = rng.range(0.6, 1);
      const r = Math.min(tx1 - tx0, tz1 - tz0) / 2;
      topY = y + floorsTotal * fh;
      cylMass(bf, cx, cz, r, y, topY, so, 28, y);
      plain(bf, 4, [0.3, 0.32, 0.35], 8); cylMass(bf, cx, cz, r * 0.55, topY, topY + 4, { bay: 3, floorH: 3, wall: 4, seed: 0.3, style: 0, tint: [0.3, 0.32, 0.35], win: false }, 16, topY);
      for (const height of [topY-.6, y+Math.round(floorsTotal*.38)*fh]) {
        pset(bp, COL.steel, .42, .65);
        bp.cyl(cx, height-.81, cz, r+.75, r+.75, 1.25, 28, true, true);
        pset(bp, accent, .3, 0, 3.4, 3+so.seed*.9);
        bp.cyl(cx, height-.20, cz, r+.83, r+.83, .32, 28, false, false);
      }
      tx0 = cx - r * 0.5; tx1 = cx + r * 0.5; tz0 = cz - r * 0.5; tz1 = cz + r * 0.5;
      W.addCircle(cx, cz, r, base + pH, topY);
      W.addCircle(cx, cz, r*.55, topY, topY+4);
      topY += 4;
    } else {
      // 1-3 tramos con retranqueos
      const tiers = kind === 'punched' ? 3 : rng.int(1, 3);
      let left = floorsTotal;
      for (let t = 0; t < tiers; t++) {
        const nf = t === tiers - 1 ? left : M.clamp(Math.round(left * rng.range(0.45, 0.7)), 2, left - (tiers-t-1)*2);
        left -= nf;
        const y1 = y + nf * fh;
        mass(bf, tx0, tz0, tx1, tz1, y, y1, so, 15, 0, base + pH);
        towerSkin(bp, bs, [tx0, tz0, tx1, tz1], y, y1, kind, accent, so.seed, t === tiers-1);
        if (kind === 'strips' && rng.chance(0.6)) {      // aletas verticales
          plain(bf, so.wall, [so.tint[0] * 0.9, so.tint[1] * 0.9, so.tint[2] * 0.9], 8);
          for (const sd of SIDES) {
            const ab = sideAB(sd[0], tx0, tz0, tx1, tz1), ln = Math.hypot(ab[1][0] - ab[0][0], ab[1][1] - ab[0][1]), nb = Math.max(1, Math.round(ln / so.bay));
            const step = Math.max(1, Math.round(nb / 14));
            for (let q = 0; q <= nb; q += step) {
              const px = ab[0][0] + (ab[1][0] - ab[0][0]) * q / nb, pz = ab[0][1] + (ab[1][1] - ab[0][1]) * q / nb;
              pbox(bf, px - 0.14 + Math.min(0, sd[1] * 0.45), y, pz - 0.14 + Math.min(0, sd[2] * 0.45), px + 0.14 + Math.max(0, sd[1] * 0.45), y1, pz + 0.14 + Math.max(0, sd[2] * 0.45), y, false);
            }
          }
        }
        W.addBox(tx0, tz0, tx1, tz1, y, y1);
        if (t < tiers - 1) {
          plain(bf, so.wall, [so.tint[0] * 0.8, so.tint[1] * 0.8, so.tint[2] * 0.8], 8);
          parapet(bf, tx0, tz0, tx1, tz1, y1, 0.8, 0.3);
          const sx = rng.range(2, 5), sz = rng.range(2, 5), mode = rng.int(0, 2);
          if (mode !== 1) { tx0 += sx; tx1 -= sx; } if (mode !== 0) { tz0 += sz; tz1 -= sz; }
          if (tx1 - tx0 < 12) { const m = (tx0 + tx1) / 2; tx0 = m - 6; tx1 = m + 6; } if (tz1 - tz0 < 12) { const m = (tz0 + tz1) / 2; tz0 = m - 6; tz1 = m + 6; }
        }
        y = y1;
      }
      topY = y;
      // corona: planta técnica + peto
      plain(bf, 4, [0.26, 0.27, 0.30], 8);
      const ch = rng.range(3, 6);
      pbox(bf, tx0 + 1.2, topY, tz0 + 1.2, tx1 - 1.2, topY + ch, tz1 - 1.2, topY);
      W.addBox(tx0+1.2, tz0+1.2, tx1-1.2, tz1-1.2, topY, topY+ch);
      parapet(bf, tx0, tz0, tx1, tz1, topY, 1.1, 0.35);
      // perfilado LED de la corona y aristas
      const ph = rng.next(), lm = 3;
      if (rng.chance(0.65)) {
        const yy = topY + 1.15;
        glow(bp, tx0, yy, tz1, tx1, yy, tz1, 0.16, accent, 3.4, lm, ph); glow(bp, tx1, yy, tz1, tx1, yy, tz0, 0.16, accent, 3.4, lm, ph);
        glow(bp, tx1, yy, tz0, tx0, yy, tz0, 0.16, accent, 3.4, lm, ph); glow(bp, tx0, yy, tz0, tx0, yy, tz1, 0.16, accent, 3.4, lm, ph);
      }
      topY += ch;
    }
    // remate: aguja con balizas, o helipuerto, o rótulo
    const rr = rng.next();
    if (rr < 0.5) {
      const sh = rng.range(12, 38) * (0.6 + rank * 0.6);
      pset(bp, COL.steel, 0.5, 0.8);
      bp.cyl(cx, topY, cz, 0.45, 0.08, sh, 6, false, false);
      W.addCircle(cx, cz, .34, topY, topY+sh);
      pset(bp, [1, 0.06, 0.04], 0.4, 0, 9, 2 + rng.next() * 0.9);
      bp.sphere(cx, topY + sh, cz, 0.38, 0.38, 0.38, 6, 4); bp.sphere(cx, topY + sh * 0.5, cz, 0.3, 0.3, 0.3, 6, 4);
    } else if (rr < 0.68) {
      pset(bp, COL.conc, 0.8, 0); bp.cyl(cx, topY, cz, 5.2, 5.2, 0.35, 20, false, true);
      W.addCircle(cx, cz, 5.2, topY, topY+.35);
      pset(bp, ICE, .4, 0, 1.2, 3);
      for (const x of [-1.25,1.25]) bp.box(cx+x-.28, topY+.35, cz-2.5, cx+x+.28, topY+.38, cz+2.5);
      bp.box(cx-1.06, topY+.35, cz-.31, cx+1.06, topY+.38, cz+.31);
      pset(bp, [1, 0.9, 0.3], 0.5, 0, 2.5, 1);
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; bp.sphere(cx + Math.cos(a) * 5, topY + 0.4, cz + Math.sin(a) * 5, 0.14, 0.14, 0.14, 5, 3); }
    } else if (kind !== 'round') {
      // Remate asimétrico de radioenlace. Cada aleta puede detener al Aero.
      for (let k = 0; k < 3; k++) {
        const x = cx + (k-1)*2.55, h = (1 + rank) * [5, 9, 6.5][k];
        plain(bf, 4, GRAPHITE[1], 4);
        pbox(bf, x-.99, topY, cz-2.4, x+.99, topY+h, cz+2.4);
        W.addBox(x-.99, cz-2.4, x+.99, cz+2.4, topY, topY+h);
        for (const z of [cz-2.4,cz+2.4]) glow(bp, x, topY+.5, z, x, topY+h-.4, z, .23, accent, 3.2, 3, so.seed);
      }
    }
    // balizas en las esquinas
    pset(bp, [1, 0.06, 0.04], 0.4, 0, 8, 2 + rng.next() * 0.9);
    bp.sphere(tx0 + 0.4, topY + 0.3, tz0 + 0.4, 0.22, 0.22, 0.22, 5, 3); bp.sphere(tx1 - 0.4, topY + 0.3, tz1 - 0.4, 0.22, 0.22, 0.22, 5, 3);
    // gran rótulo luminoso en la corona
    if (rng.chance(0.55) && kind !== 'round') {
      const T = G.Tex, r = T.signsH[rng.pick([2, 12, 16, 20, 21, 24, 25])];
      const sd = rng.pick(SIDES), ln = sd[1] ? tz1 - tz0 : tx1 - tx0, sw = Math.min(ln * 0.58, 21);
      const px = (tx0 + tx1) / 2 + sd[1] * ((tx1 - tx0) / 2 + 1.25), pz = (tz0 + tz1) / 2 + sd[2] * ((tz1 - tz0) / 2 + 1.25);
      const cy = topY - 6.7 - sw/8;
      pset(bp, COL.dark, .35, .6);
      bp.obox(px-sd[1]*.66, cy, pz-sd[2]*.66, sw/2+.24, sw/8+.2, .64, Math.atan2(sd[1],sd[2]));
      sign(bs, px, cy, pz, sw, sw / 4, Math.atan2(sd[1], sd[2]), r, 0, .31, 3.0);
    }
    if (kind !== 'round') roofPlant(bf, bp, tx0, tz0, tx1, tz1, topY, accent);
    roofStuff(bf, bp, x0 + 1, z0 + 1, x1 - 1, z1 - 1, base + pH, rng, 0.2);
    W.addBox(x0, z0, x1, z1, 0, base + pH + 1);
    return topY;
  }
  CB.tower = tower;

  // ------------------------------------------------------------------ casas de Las Lomas
  // Las coordenadas de cada parcela se miden desde la acera, con u a lo largo
  // de la fachada y d hacia el fondo. El mismo rectángulo define malla y colisión.
  function house(lot, front, rng, style) {
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2, base = C.CURB;
    const [, nx, nz] = SIDES[front], yaw = Math.atan2(nx, nz);
    const width = nx ? lot.z1 - lot.z0 : lot.x1 - lot.x0, depth = nx ? lot.x1 - lot.x0 : lot.z1 - lot.z0;
    const bf = W.B('fac', cx, cz), bp = W.B('prop', cx, cz);
    const X = (u, d) => cx + nz * u + nx * (depth / 2 - d);
    const Z = (u, d) => cz - nx * u + nz * (depth / 2 - d);
    function rect(u, d, w, h) {
      const x = X(u, d), z = Z(u, d), ex = nx ? h : w, ez = nx ? w : h;
      return [x - ex, z - ez, x + ex, z + ez];
    }
    function box(u, d, w, h, bottom, top, col, solid) {
      const r = rect(u, d, w, h);
      pset(bp, col, col === COL.steel ? 0.45 : 0.78, col === COL.steel ? 0.55 : 0);
      bp.box(r[0], base + bottom, r[1], r[2], base + top, r[3], bottom > 0 ? 63 : 55);
      if (solid) W.addBox(...r, base + bottom, base + top);
    }
    function plant(kind, u, d, scale) {
      Kit.tree(kind, X(u, d), base, Z(u, d), scale, rng.int(0, 99999));
    }
    const flat = style >= 2, upper = style === 1 || style === 2;
    const side = rng.sign(), garage = width > 15.8 && rng.chance(0.67);
    const reserve = garage ? 4.8 : 0, room = width - reserve - 3;
    const hw = Math.min(room, rng.range(9, 13.8)) / 2, hd = rng.range(4.3, 5.9);
    const u = -side * reserve / 2 + rng.range(-0.32, 0.32) * (room - 2 * hw);
    const setb = rng.range(garage ? 6.3 : 4.8, 8.3), d = setb + hd, fh = flat ? 3.25 : 3.05;
    const trim = rng.pick(flat ? [COL.steel, COL.wood, COL.dark] : [COL.cream, COL.white, COL.wood]);
    const color = rng.pick([COL.teal, COL.wood, COL.red, COL.steel, COL.blue]);
    const wall = style === 1 ? rng.pick([1, 2, 6]) : (flat ? rng.pick([3, 0, 11]) : rng.pick([3, 3, 10, 11]));
    const tint = style === 1 || wall === 10 ? [1, 1, 1] : rng.pick(flat ? GREYS : PASTEL);
    const o = { floorH: fh, bay: hw * 2 / 3, wall, tint, seed: rng.next(), style: flat ? 3 : 0,
      glassMetal: 0.1, litBias: 0.46, glassTint: rng.pick([0, 1, 4]), roof: 8 };
    const r = rect(u, d, hw, hd);
    const H = style === 1 ? 2 * fh : fh;
    mass(bf, ...r, base, base + H, o, 15, 0, base, flat);
    W.addBox(...r, 0, base + H);
    if (!flat) {
      // Teja o pizarra y chimenea, con cumbrera en ambas orientaciones.
      const hx = X(u, d), hz = Z(u, d), ex = nx ? hd : hw, ez = nx ? hw : hd;
      const roofL = rng.pick([9, 9, 8]), rh = rng.range(1.45, 2.45), ov = 0.42, alongX = rng.chance(0.48);
      plain(bf, wall, tint, roofL);
      const y0 = base + H, y1 = y0 + rh;
      if (alongX) {
        bf.quadP(hx - ex - ov, y0, hz + ez + ov, hx + ex + ov, y0, hz + ez + ov, hx + ex + ov, y1, hz, hx - ex - ov, y1, hz);
        bf.quadP(hx + ex + ov, y0, hz - ez - ov, hx - ex - ov, y0, hz - ez - ov, hx - ex - ov, y1, hz, hx + ex + ov, y1, hz);
        for (const s of [-1, 1]) {
          const px = hx + s * ex, n = s;
          bf.set('uv', 0, H); const a = bf.v(px, y0, hz - ez, n, 0, 0); bf.set('uv', 2 * ez, H); const b = bf.v(px, y0, hz + ez, n, 0, 0); bf.set('uv', ez, H + rh); const c = bf.v(px, y1, hz, n, 0, 0);
          if (s > 0) bf.tri(a, c, b); else bf.tri(a, b, c);
        }
      } else {
        bf.quadP(hx + ex + ov, y0, hz + ez + ov, hx + ex + ov, y0, hz - ez - ov, hx, y1, hz - ez - ov, hx, y1, hz + ez + ov);
        bf.quadP(hx - ex - ov, y0, hz - ez - ov, hx - ex - ov, y0, hz + ez + ov, hx, y1, hz + ez + ov, hx, y1, hz - ez - ov);
        for (const s of [-1, 1]) {
          const pz = hz + s * ez, n = s;
          bf.set('uv', 0, H); const a = bf.v(hx - ex, y0, pz, 0, 0, n); bf.set('uv', 2 * ex, H); const b = bf.v(hx + ex, y0, pz, 0, 0, n); bf.set('uv', ex, H + rh); const c = bf.v(hx, y1, pz, 0, 0, n);
          if (s > 0) bf.tri(a, b, c); else bf.tri(a, c, b);
        }
      }
      // Franjas de apoyo estrechas para aproximar cada faldón.
      for (let i = -4; i <= 4; i++) {
        const sx = alongX ? ex + ov : (ex + ov) / 9, sz = alongX ? (ez + ov) / 9 : ez + ov;
        const x = hx + (alongX ? 0 : 2 * i * sx), z = hz + (alongX ? 2 * i * sz : 0);
        W.addBox(x - sx, z - sz, x + sx, z + sz, y0 - 0.07, y0 + rh * (1 - Math.abs(i) * 2 / 9));
      }
      if (style === 1 || rng.chance(0.4)) {
        const chimney = rect(u - hw * 0.42, d + 1.3, 0.42, 0.37);
        plain(bf, 1, [1, 1, 1], 0);
        pbox(bf, chimney[0], y0, chimney[1], chimney[2], y1 + 0.58, chimney[3]);
        W.addBox(...chimney, y0, y1 + 0.58);
        box(u - hw * 0.42, d + 1.3, 0.53, 0.48, H + rh + 0.56, H + rh + 0.69, COL.steel);
      }
    } else {
      // Volumen retranqueado, terraza y baranda, o azotea con pérgola.
      box(u, d, hw + 0.26, hd + 0.32, fh - 0.18, fh + 0.08, COL.cream, true);
      glow(bp, X(u-hw,setb-.32), base+fh-.11, Z(u-hw,setb-.32), X(u+hw,setb-.32), base+fh-.11, Z(u+hw,setb-.32), .045, style===2 ? ICE : MINT, 1.3, 3, o.seed);
      if (upper) {
        const top = rect(u - 0.52 * side, d + 0.96, hw - 0.68, hd - 1.02);
        mass(bf, ...top, base + fh, base + 2 * fh, { ...o, wall: rng.pick([3, 6, 10]), style: 4, tint: GREYS[0] }, 15, 0);
        W.addBox(...top, base + fh, base + 2 * fh);
        box(u - 0.52 * side, d + 0.96, hw - 0.25, hd - 0.52, 2 * fh - 0.11, 2 * fh + 0.13, trim, true);
        box(u, setb, hw, 0.065, fh, fh + 0.62, COL.white, true);
        box(u, setb, hw, 0.045, fh + 0.96, fh + 1.02, COL.steel);
        for (let i = -2; i <= 2; i++) box(u + i * hw / 2, setb, 0.035, 0.035, fh + 0.62, fh + 0.98, COL.steel);
      } else {
        plain(bf, 3, tint, 8); parapet(bf, ...r, base + fh + 0.08, 0.52, 0.17);
        for (const i of [-1, 1]) {
          W.addBox(...rect(u + i * (hw - 0.085), d, 0.085, hd), base + fh, base + fh + 0.6);
          W.addBox(...rect(u, d + i * (hd - 0.085), hw, 0.085), base + fh, base + fh + 0.6);
        }
        for (const i of [-1, 1]) for (const j of [-1, 1])
          box(u + i * 2.4, d + j * 1.7, 0.075, 0.075, fh, fh + 2.4, trim, true);
        for (const j of [-1, 1]) box(u, d + j * 1.7, 2.6, 0.09, fh + 2.35, fh + 2.48, trim);
        for (let i = -4; i <= 4; i++) box(u + i * 0.6, d, 0.12, 2.1, fh + 2.48, fh + 2.6, trim);
        W.addBox(...rect(u, d, 2.55, 2.1), base + fh + 2.35, base + fh + 2.6);
      }
    }

    // El portal tapa exactamente el hueco central de la planta baja.
    const canopy = style === 1 ? hw - 0.42 : 1.91;
    box(u, setb - 0.04, hw / 3 - 0.04, 0.06, 0, fh - 0.26, trim);
    box(u, setb - 0.11, 0.61, 0.055, 0.08, 2.42, color);
    box(u + 0.43, setb - 0.20, 0.035, 0.04, 0.93, 1.24, COL.steel);
    box(u, setb - 1.0, canopy, 1.03, 0, 0.14, COL.conc, true);
    box(u, setb - 1.0, canopy + 0.14, 1.11, 2.64, 2.80, trim, true);
    for (const i of [-1, 1]) {
      box(u + i * (canopy - 0.16), setb - 1.78, 0.095, 0.095, 0.14, 2.65, trim, true);
      if (!flat) {
        const win = u + i * hw * 2 / 3;
        box(win, setb - 0.12, hw * 0.24, 0.15, 0.68, 0.78, trim);
        for (const j of [-1, 1]) box(win + j * hw * 0.246, setb - 0.05, 0.13, 0.05, 0.80, 2.44, color);
      }
    }
    // En las villas nuevas el lector de acceso y la guía del garaje usan
    // el mismo color que los bordes de la cubierta.
    const diode = flat ? (style === 2 ? ICE : MINT) : (o.seed < .5 ? IRIS : AQUA);
    const portal = frontage(bp,null,[X(u-hw,setb),Z(u-hw,setb)],[X(u+hw,setb),Z(u+hw,setb)],nx,nz,o.seed);
    portal.panel(hw+.89,base+1.56,.24,.42,.15,.10,COL.black);
    portal.panel(hw+.89,base+1.61,.19,.17,.21,0,diode,1.42);
    if (flat) {
      portal.panel(hw,base+2.69,canopy*1.9,.07,2.12,0,diode,1.75);
      portal.panel(hw-.50,base+1.32,.048,1.86,.18,0,diode,1.48);
    }
    pset(bp, flat ? diode : COL.warm, 0.4, 0, 4.4, 1);
    bp.sphere(X(u, setb - 1), base + 2.58, Z(u, setb - 1), 0.16, 0.105, 0.16, 6, 3);
    W.addLight(X(u, setb - 1.6), base + 2.3, Z(u, setb - 1.6), 8, flat ? diode : COL.shopWarm, 0.40);
    const walkway = setb - 2;
    for (let k = 0; k < 5; k++) Kit.gq(...rect(u, (k + 0.5) * walkway / 5, 0.76, walkway / 10 - 0.026), base + 0.016, flat ? 3 : 8, 1.05);
    if (garage) {
      const gx = u + side * (hw + 2.4), entry = d - 3.3;
      const gr = rect(gx, d, 2.4, 3.3);
      mass(bf, ...gr, base, base + 2.71, o, 0, 0);
      W.addBox(...gr, base, base + 2.71);
      box(gx, d, 2.48, 3.52, 2.65, 2.83, trim);
      box(gx, entry - 0.05, 2.07, 0.06, 0, 2.31, COL.steel);
      for (let j = 0; j < 5; j++) box(gx, entry - 0.12, 2.02, 0.025, 0.03 + 0.45 * j, 0.44 + 0.45 * j, flat ? COL.wood : COL.grey);
      for (const i of [-1,1]) portal.panel(hw+gx-u+i*1.36,base+2.46,1.24,.09,setb-entry+.04,0,diode,1.84);
      Kit.gq(...rect(gx, entry / 2, 2.15, entry / 2), base + 0.014, 8, 1.05);
      lot.drive = { x: X(gx, entry - 3.45), z: Z(gx, entry - 3.45), yaw, lot: true, d: 'lomas' };
      C.parkSpots.push(lot.drive);
    }

    // Setos, muretes, senderos y jardines. Las entradas peatonal y de coche quedan libres.
    const gardenSide = -side, garden = u + gardenSide * Math.min(hw * 0.76, 3.55);
    const hedge = rng.chance(0.55), wallCol = hedge ? [0.044, 0.125, 0.038] : COL.cream;
    const h = rng.range(0.87, 1.36), thick = hedge ? 0.21 : 0.105;
    box(width / 2 - 0.24, depth / 2, thick, depth / 2 - 0.32, 0, h, wallCol, true);
    if (rng.chance(0.65)) {
      const end = gardenSide * (width / 2 - 0.48), door = u + gardenSide * 1.15;
      box((end + door) / 2, 0.39, Math.abs(end - door) / 2, thick, 0, h * 0.84, wallCol, true);
      box(door, 0.39, 0.18, 0.18, 0, h + 0.18, trim, true);
      box(door, 0.39, 0.23, 0.23, h + 0.18, h + 0.26, COL.conc);
    }
    plant(rng.pick(['cypress', 'cypress', 'palm', 'broad']), garden, 1.65, rng.range(0.62, 0.82));
    for (let k = 0; k < 2; k++) {
      const a = u + (k ? 1.33 : -1.33), b = Math.max(1.45, setb - 3.0);
      plant('bush', a, b, rng.range(0.63, 0.92));
      if (G.Q.veg > 0.5) for (let j = 0; j < 4; j++) {
        const q = rng.range(1.05, b), t = a + rng.range(-0.23, 0.23);
        Kit.grass(X(t, q), base, Z(t, q), rng.range(0.18, 0.32), rng.int(1, 99999));
      }
    }
    const patio = d + hd + 2.6;
    Kit.gq(...rect(u, patio, 3.65, 2.6), base + 0.015, rng.pick([3, 7, 8]), 0.96);
    if (rng.chance(0.68)) {
      box(u, patio, 1.22, 0.50, 0.7, 0.78, COL.wood, true);
      for (const i of [-1, 1]) {
        box(u + i * 0.94, patio, 0.07, 0.42, 0, 0.70, COL.steel, true);
        box(u, patio + i * 0.92, 1.16, 0.20, 0.02, 0.43, COL.wood, true);
      }
    }
    const back = depth - 3.7;
    plant(rng.pick(['broad', 'cypress', 'palm']), width * 0.27, back, rng.range(0.78, 1.06));
    if (rng.chance(0.68)) plant('broad', -width * 0.29, back - 1.6, 0.91);
    if (rng.chance(0.66)) box(-1.5, depth - 0.25, width / 2 - 1.85, thick, 0, h, wallCol, true);
  }

  // ------------------------------------------------------------------ nave industrial y contenedores
  const CONT = [M.hex(0xa33b2a), M.hex(0x2a5d8f), M.hex(0x2f7d4f), M.hex(0xd28a1f), M.hex(0xd9d6cc), M.hex(0x7a1f2a), M.hex(0x1f7a80), M.hex(0x4a4f57)];
  Kit.container = function (x, z, yaw, level, rng) {
    const bf = W.B('fac', x, z), L = 6.1, Wd = 1.22, Hc = 2.6, y = C.CURB + level * Hc, col = rng.pick(CONT);
    plain(bf, 5, [col[0] * 3.2, col[1] * 3.2, col[2] * 3.2], 5);
    if (!yaw) pbox(bf, x - L, y, z - Wd, x + L, y + Hc, z + Wd, y); else pbox(bf, x - Wd, y, z - L, x + Wd, y + Hc, z + L, y);
    if (level === 0) { if (!yaw) W.addBox(x - L, z - Wd, x + L, z + Wd, 0, y + Hc); else W.addBox(x - Wd, z - L, x + Wd, z + L, 0, y + Hc); }
    else { const c = !yaw ? W.addBox(x - L, z - Wd, x + L, z + Wd, y, y + Hc) : W.addBox(x - Wd, z - L, x + Wd, z + L, y, y + Hc); c.f = 0; }
  };
  function warehouse(lot, street, rng) {
    const x0 = lot.x0, z0 = lot.z0, x1 = lot.x1, z1 = lot.z1, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const bf = W.B('fac', cx, cz), bp = W.B('prop', cx, cz), bs = W.B('sign', cx, cz);
    const base = C.CURB, H = rng.range(8.5, 14), wallL = rng.pick([5, 5, 5, 11, 4, 0]);
    const tint = rng.pick(GRAPHITE);
    const o = { bay: rng.range(4.5, 6.5), floorH: H * 0.5, wall: wallL, seed: rng.next(), style: 5, gH: H * 0.42, glassMetal: 0.2, litBias: -0.3, glassTint: 4, roof: rng.pick([5, 8]), tint: tint };
    mass(bf, x0, z0, x1, z1, base, base + H, o, rng.chance(0.7) ? 15 : 0, 0, base);
    plain(bf, 4, [0.5, 0.52, 0.55], 5);
    parapet(bf, x0, z0, x1, z1, base + H, 0.5, 0.25);
    // lucernarios
    const alongX = x1 - x0 > z1 - z0, nsk = Math.floor((alongX ? x1 - x0 : z1 - z0) / 9);
    for (let k = 0; k < nsk; k++) {
      const t = (k + 0.5) / nsk;
      if (alongX) { const px = M.lerp(x0 + 3, x1 - 3, t); bf.set('uv', 0, 0); plain(bf, 4, [0.4, 0.5, 0.55], 4); pbox(bf, px - 1.1, base + H, z0 + 3, px + 1.1, base + H + 0.7, z1 - 3, base + H); }
      else { const pz = M.lerp(z0 + 3, z1 - 3, t); plain(bf, 4, [0.4, 0.5, 0.55], 4); pbox(bf, x0 + 3, base + H, pz - 1.1, x1 - 3, base + H + 0.7, pz + 1.1, base + H); }
    }
    for (const sd of SIDES) {
      if (!(street & (1 << sd[0]))) continue;
      const ab = sideAB(sd[0], x0, z0, x1, z1), Aq = ab[0], Bq = ab[1], ln = Math.hypot(Bq[0] - Aq[0], Bq[1] - Aq[1]), nd = Math.max(1, Math.floor(ln / 14));
      const { panel } = frontage(bp, bs, Aq, Bq, sd[1], sd[2], o.seed);
      panel(ln/2, base+H+.32, ln, .26, .15, .33, COL.dark);
      const beacon = o.seed < .4 ? AQUA : o.seed < .64 ? MINT : ROSE;
      for (let i=0; i<nd; i++) panel((i+.5)*ln/nd, base+H+.34, ln*.89/nd, .17, .34, 0, beacon, 2.4);
      for (let k = 0; k < nd; k++) {
        const t = (k + 0.5) / nd, px = M.lerp(Aq[0], Bq[0], t), pz = M.lerp(Aq[1], Bq[1], t), dw = 2.6, dh = Math.min(5, H * 0.5);
        plain(bf, 5, rng.pick([[0.35, 0.37, 0.4], [0.75, 0.3, 0.2], [0.25, 0.4, 0.6], [0.8, 0.8, 0.78]]), 5);
        pbox(bf, px - (sd[1] ? 0.06 : dw) + Math.min(0, sd[1]) * 0.0, base, pz - (sd[2] ? 0.06 : dw), px + (sd[1] ? 0.06 : dw), base + dh, pz + (sd[2] ? 0.06 : dw), base);
        // Muelle de carga con travesaño luminoso, guías y marcas de gálibo.
        const mid = t*ln, rail = k%3===0 ? ICE : beacon;
        panel(mid,base+dh+.28,2*dw+1.29,.57,.24,.49,COL.dark);
        panel(mid,base+dh+.19,2*dw-.42,.14,.50,0,rail,2.91);
        for (const side of [-1,1]) {
          const edge = mid+side*(dw+.29);
          panel(edge,base+dh/2,.63,dh,.14,.30,COL.steel);
          panel(edge,base+dh*.69,.12,dh*.51,.30,0,rail,2.4);
          for (let i=0; i<4; i++) panel(edge,base+.41+i*.39,.14,.27,.31,0,ICE,1.35,side*.34);
        }
        W.addLight(px + sd[1] * 2.5, base + dh + 0.6, pz + sd[2] * 2.5, 15, rail, 0.75);
      }
      if (rng.chance(0.5)) {
        const T = G.Tex, r = T.signsH[rng.pick([13, 14, 16, 20, 21, 24])], sw = Math.min(ln * 0.5, 10);
        sign(bs, (Aq[0] + Bq[0]) / 2 + sd[1] * 0.1, base + H - 1.6, (Aq[1] + Bq[1]) / 2 + sd[2] * 0.1, sw, sw / 4, Math.atan2(sd[1], sd[2]), r, 0, rng.next() * 0.79, 1.8);
      }
    }
    roofStuff(bf, bp, x0 + 1, z0 + 1, x1 - 1, z1 - 1, base + H, rng, 0);
    W.addBox(x0, z0, x1, z1, 0, base + H + 0.5);
  }
  CB.warehouse = warehouse;

  // ------------------------------------------------------------------ parcelación de manzanas
  function splitRow(rng, a0, a1, wMin, wMax) {
    const out = [];
    let x = a0;
    while (a1 - x > wMax) { let w = rng.range(wMin, wMax); if (a1 - (x + w) < wMin) w = (a1 - x) / 2; out.push([x, x + w]); x += w; }
    out.push([x, a1]);
    return out;
  }
  function denseBlock(blk, rng) {
    const D = DIST[blk.district] || DIST.ensanche;
    const x0 = blk.x0 + C.SW, x1 = blk.x1 - C.SW, z0 = blk.z0 + C.SW, z1 = blk.z1 - C.SW, zm = (z0 + z1) / 2;
    let special = blk.kind;
    for (let row = 0; row < 2; row++) {
      const cuts = splitRow(rng, x0, x1, D.w[0], D.w[1]);
      for (let k = 0; k < cuts.length; k++) {
        const a = cuts[k][0], b = cuts[k][1], first = k === 0, last = k === cuts.length - 1;
        const back = rng.range(D.back[0], D.back[1]);
        const lot = row === 0 ? { x0: a, x1: b, z0: z0, z1: zm - back } : { x0: a, x1: b, z0: zm + back, z1: z1 };
        let street = row === 0 ? 4 : 1; if (first) street |= 8; if (last) street |= 2;
        const rear = row === 0 ? 1 : 4;
        const opt = {};
        if (special === 'hospital' && row === 1 && first) { opt.cross = true; opt.arch = 'concrete'; opt.tint = [1, 1, 1]; opt.floors = 9; special = ''; }
        if (special === 'policia' && row === 1 && first) { opt.beacon = true; opt.arch = 'stone'; opt.floors = 4; opt.shop = false; special = ''; }
        midrise(lot, street, rear, blk.district, rng, opt);
      }
    }
    // callejón interior: contenedores de basura y luz tenue
    const bp = W.B('prop', blk.cx, blk.cz);
    for (let k = 0; k < 3; k++) {
      const px = rng.range(x0 + 6, x1 - 6);
      pset(bp, rng.pick([M.hex(0x1f5a3a), M.hex(0x2a3f6a), M.hex(0x4a4a4a)]), 0.7, 0.4);
      bp.box(px - 1.0, C.CURB, zm - 0.7, px + 1.0, C.CURB + 1.25, zm + 0.7); pset(bp, COL.dark, 0.6, 0.4); bp.box(px - 1.05, C.CURB + 1.25, zm - 0.75, px + 1.05, C.CURB + 1.33, zm + 0.75);
      W.addBox(px - 1.0, zm - 0.7, px + 1.0, zm + 0.7, 0, C.CURB + 1.3);
    }
    W.addLight(blk.cx, 5, zm, 14, blk.i%2 ? IRIS : MINT, 0.46);
  }
  function centroBlock(blk, rng) {
    if (G.Edificios?.mercado(blk, rng)) return;
    const x0 = blk.x0 + C.SW, x1 = blk.x1 - C.SW, z0 = blk.z0 + C.SW, z1 = blk.z1 - C.SW, xm = (x0 + x1) / 2 + rng.range(-6, 6), zm = (z0 + z1) / 2 + rng.range(-6, 6);
    const dcx = (blk.cx - C.xs[6]) / 260, dcz = (blk.cz - C.zs[5]) / 230;
    const rank0 = M.sat(1 - Math.sqrt(dcx * dcx + dcz * dcz));
    const g = 2.2, screens = blk.kind === 'pantallas';
    const layout = rng.int(0, 2);
    const lots = [];
    if (layout === 0) {   // cuatro torres
      lots.push([{ x0: x0, x1: xm - g, z0: z0, z1: zm - g }, 4 | 8], [{ x0: xm + g, x1: x1, z0: z0, z1: zm - g }, 4 | 2], [{ x0: x0, x1: xm - g, z0: zm + g, z1: z1 }, 1 | 8], [{ x0: xm + g, x1: x1, z0: zm + g, z1: z1 }, 1 | 2]);
    } else if (layout === 1) {   // dos grandes
      lots.push([{ x0: x0, x1: xm - g, z0: z0, z1: z1 }, 1 | 4 | 8], [{ x0: xm + g, x1: x1, z0: z0, z1: z1 }, 1 | 4 | 2]);
    } else {   // una grande + dos medianas
      lots.push([{ x0: x0, x1: x1, z0: z0, z1: zm - g }, 4 | 8 | 2], [{ x0: x0, x1: xm - g, z0: zm + g, z1: z1 }, 1 | 8], [{ x0: xm + g, x1: x1, z0: zm + g, z1: z1 }, 1 | 2]);
    }
    for (const L of lots) {
      const lot = L[0], small = Math.min(lot.x1 - lot.x0, lot.z1 - lot.z0) < 30;
      if (G.Edificios?.sucursal(blk, lot, L[1])) continue;
      if (small && rng.chance(0.5) && !screens) midrise(lot, L[1], 15 & ~L[1], 'centro', rng, {});
      else tower(lot, L[1], rng, M.sat(rank0 * rng.range(0.7, 1.15) + 0.08), { screens: screens });
    }
  }
  function lomasBlock(blk, rng) {
    const x0 = blk.x0 + C.SW, x1 = blk.x1 - C.SW, z0 = blk.z0 + C.SW, z1 = blk.z1 - C.SW;
    const across = rng.chance(0.40), half = across ? blk.cx : blk.cz, lane = rng.pick([1.25, 1.5, 2.45]);
    const a0 = across ? z0 : x0, a1 = across ? z1 : x1, layer = lane > 2 ? 1 : 3;
    // Pasajes interiores que comunican las dos aceras sin cerrar el centro de manzana.
    if (across) Kit.gq(half - lane, z0, half + lane, z1, C.CURB + 0.017, layer, 0.95);
    else Kit.gq(x0, half - lane, x1, half + lane, C.CURB + 0.017, layer, 0.95);
    blk.houses = [];
    const modern = rng.chance(0.44);
    for (let row = 0; row < 2; row++) {
      const count = Math.round((a1 - a0) / rng.range(18.2, 23.8)), pitch = (a1 - a0) / count;
      const lo = row ? half + lane : (across ? x0 : z0), hi = row ? (across ? x1 : z1) : half - lane;
      const face = across ? (row ? 1 : 3) : (row ? 0 : 2);
      let a = a0;
      for (let i = 0; i < count; i++) {
        const b = i + 1 === count ? a1 : a0 + pitch * (i + 1 + rng.range(-0.068, 0.068));
        const lot = across ? { x0: lo, x1: hi, z0: a, z1: b } : { x0: a, x1: b, z0: lo, z1: hi };
        const style = (rng.chance(modern ? 0.75 : 0.28) ? 2 : 0) + rng.int(0, 1);
        house(lot, face, rng, style);
        if (lot.drive) blk.houses.push(lot.drive);
        a = b;
      }
    }
  }
  function puertoBlock(blk, rng) {
    const x0 = blk.x0 + C.SW, x1 = blk.x1 - C.SW, z0 = blk.z0 + C.SW, z1 = blk.z1 - C.SW, xm = (x0 + x1) / 2 + rng.range(-8, 8), zm = (z0 + z1) / 2;
    const mode = rng.int(0, 3);
    if (mode === 0) { warehouse({ x0: x0, x1: x1, z0: z0, z1: zm - 5 }, 4 | 8 | 2, rng); warehouse({ x0: x0, x1: x1, z0: zm + 5, z1: z1 }, 1 | 8 | 2, rng); }
    else if (mode === 1) { warehouse({ x0: x0, x1: xm - 5, z0: z0, z1: z1 }, 1 | 4 | 8, rng); warehouse({ x0: xm + 5, x1: x1, z0: z0, z1: z1 }, 1 | 4 | 2, rng); }
    else {
      // patio de contenedores + una nave
      const wh = rng.chance(0.5);
      if (wh) warehouse({ x0: x0, x1: xm - 4, z0: z0, z1: z1 }, 1 | 4 | 8, rng);
      const cx0 = (wh ? xm + 4 : x0) + 4, cx1 = x1 - 4;
      for (let z = z0 + 5; z < z1 - 4; z += rng.pick([3.4, 3.4, 7.5])) {
        for (let x = cx0 + 6.2; x < cx1 - 6.2; x += 12.9) {
          if (rng.chance(0.22)) continue;
          const st = rng.int(1, 3);
          for (let l = 0; l < st; l++) Kit.container(x, z, 0, l, rng);
        }
      }
      W.addLight((cx0 + cx1) / 2, 12, zm, 24, ICE, 0.8);
    }
  }

  // ------------------------------------------------------------------ generación
  CB.run = async function (progress) {
    makeTrees();
    let loading = G.Edificios?.preload(G.Render?.scene);
    const blocks = C.blocks;
    for (let k = 0; k < blocks.length; k++) {
      const blk = blocks[k], rng = new M.RNG(blk.seed);
      if (blk.kind === 'normal' || blk.kind === 'hospital' || blk.kind === 'policia' || blk.kind === 'pantallas') {
        const project = skyline[blk.i + ',' + blk.j];
        if (project) {
          const lot = {x0:blk.x0+C.SW,z0:blk.z0+C.SW,x1:blk.x1-C.SW,z1:blk.z1-C.SW};
          tower(lot,15,rng,.75,{project,screens:blk.kind==='pantallas'});
        } else if (blk.district === 'centro') {
          // Las primeras manzanas se generan mientras se decodifican los GLB.
          if (loading) { await loading; loading = null; }
          centroBlock(blk, rng);
        }
        else if (blk.district === 'lomas') lomasBlock(blk, rng);
        else if (blk.district === 'puerto') puertoBlock(blk, rng);
        else denseBlock(blk, rng);
      }
      if (k % 6 === 5) { progress((k + 1) / blocks.length); await G.yield(); }
    }
    progress(1);
  };
})();
