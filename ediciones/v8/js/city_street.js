// ONECUBE — calles: calzadas, aceras, señalización horizontal, semáforos, farolas y mobiliario urbano.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M, W = G.World, C = G.City, Kit = G.Kit;
  const TAU = M.TAU, COL = Kit.COL, pset = Kit.pset;
  const CS = G.CityStreet = {};
  const NX = C.NX, NZ = C.NZ, xs = C.xs, xw = C.xw, zs = C.zs, zw = C.zw, bx0 = C.bx0, bx1 = C.bx1, bz0 = C.bz0, bz1 = C.bz1;
  const CURB = C.CURB, SW = C.SW;
  const graphite = M.hex(0x203044), frame = M.hex(0x506078), glass = M.hex(0x062034);
  const aqua = M.hex(0x0deaff), rose = M.hex(0xff2683), amber = M.hex(0xffb42b);
  const ice = M.hex(0x8adeff), violet = M.hex(0xb57aff);
  // Familias de LED con un núcleo casi blanco y una corona de color.
  // Se dejan intactos los colores reglamentarios de los semáforos.
  const hotPink = M.hex(0xff278e), neonBlue = M.hex(0x269cff);
  const fillPink = [1, .075, .42], fillBlue = [.055, .46, 1];
  function lampColour(x, z, hint) {
    if (hint === hotPink || hint === neonBlue) return hint;
    if (hint && hint[2] > hint[0]) return neonBlue;
    if (hint && hint[0] > hint[1]*2 && hint[2] > hint[1]) return hotPink;
    return (Math.floor(x/27)+Math.floor(z/27)) % 2 ? hotPink : neonBlue;
  }

  // ------------------------------------------------------------------ suelo y calcomanías
  // Cuadrilátero de suelo horizontal. aSurf = (capa, tinte, capacidad de mojado, mezcla)
  Kit.gq = function (x0, z0, x1, z1, y, layer, tint, wet, blend) {
    const b = W.B('gnd', (x0 + x1) / 2, (z0 + z1) / 2);
    b.set('aSurf', layer, tint === undefined ? 1 : tint, wet === undefined ? 1 : wet, blend === undefined ? 0.5 : blend);
    b.quadP(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0);
  };
  const gq = Kit.gq;
  const WHITE = [0.80, 0.80, 0.76, 1], YELLOW = [0.84, 0.56, 0.05, 1], FULL = [1, 1, 1, 1];
  // Calcomanía sobre el suelo. yaw = dirección "arriba" de la imagen; hw = semiancho transversal, hl = semilargo
  Kit.dq = function (x, z, hw, hl, yaw, uv, col, wear, rough, y) {
    const b = W.B('dec', x, z);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
    y = (y || 0) + 0.012;
    b.set('color', col[0], col[1], col[2], col[3]); b.set('aDec', wear || 0, rough === undefined ? 0.6 : rough);
    let u0, u1, v0, v1;
    if (uv) { u0 = uv.u0; u1 = uv.u1; v0 = uv.v0; v1 = uv.v1; } else { const w = G.Tex.decalWhiteUV; u0 = u1 = w[0]; v0 = v1 = w[1]; }
    b.set('uv', u0, v0); const a = b.v(x - rx * hw - fx * hl, y, z - rz * hw - fz * hl, 0, 1, 0);
    b.set('uv', u1, v0); const c = b.v(x + rx * hw - fx * hl, y, z + rz * hw - fz * hl, 0, 1, 0);
    b.set('uv', u1, v1); const d = b.v(x + rx * hw + fx * hl, y, z + rz * hw + fz * hl, 0, 1, 0);
    b.set('uv', u0, v1); const e = b.v(x - rx * hw + fx * hl, y, z - rz * hw + fz * hl, 0, 1, 0);
    b.quad(a, c, d, e);
  };
  const dq = Kit.dq;

  // Cono de luz volumétrica falsa (de arriba hacia abajo)
  Kit.cone = function (bc, x, y, z, r0, r1, h, strength, col) {
    const seg = 14, base = bc.n, sl = (r1 - r0) / h, il = 1 / Math.sqrt(1 + sl * sl);
    bc.set('color', col[0], col[1], col[2]);
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * TAU, c = Math.cos(a), s = Math.sin(a);
      bc.set('aCone', 0, strength); bc.v(x + c * r0, y, z + s * r0, c * il, sl * il, s * il);
      bc.set('aCone', 1, strength); bc.v(x + c * r1, y - h, z + s * r1, c * il, sl * il, s * il);
    }
    for (let i = 0; i < seg; i++) { const b0 = base + i * 2; bc.quad(b0, b0 + 2, b0 + 3, b0 + 1); }
  };

  // ------------------------------------------------------------------ mobiliario (coordenadas locales: origen en la base, +Z hacia la calzada)
  const P = Kit.P = {};
  P.lamp = function (bp, o, bc) {
    const h = o.h || 8.4, arm = o.arm === undefined ? 2.4 : o.arm, col = o.col || neonBlue;
    // Mástil facetado. La tira que marca la base queda en el mismo conjunto
    // rompible que el brazo y el cono de luz.
    pset(bp, frame, 0.31, 0.74);
    bp.cyl(0, 0, 0, 0.18, 0.14, 0.92, 6, false, false);
    pset(bp, col, 0.28, 0.12, o.dead ? 0 : 1.6);
    bp.cyl(0, 0.92, 0, 0.14, 0.102, 0.13, 6, false, false);
    pset(bp, graphite, 0.31, 0.65);
    bp.box(-0.092, 1.05, -0.09, 0.092, h - 0.55, 0.09, 55);
    pset(bp, o.banner || col, 0.23, 0.08, o.dead ? 0 : 1.7);
    bp.box(-0.099, h - 4.2, -0.043, 0.099, h - 0.94, 0.043, 3);
    bp.box(-0.035, 1.27, -0.097, 0.035, h - 1.28, 0.097, 48);
    for (const s of (o.double ? [1, -1] : [1])) {
      pset(bp, graphite, 0.31, 0.72);
      bp.boxF(0, h - 0.18, s * 0.51, 0.091, 0, 0, 0, 0.13, 0, 0, 0.51, s * 0.58);
      const root = 0.94*s, tip = (arm + 0.48)*s;
      bp.box(-0.11, h + 0.22, Math.min(root, tip), 0.11, h + 0.42, Math.max(root, tip));
      pset(bp, frame, 0.3, 0.68);
      bp.box(-0.19, h + 0.19, s * arm - 0.59, 0.19, h + 0.34, s * arm + 0.59);
      pset(bp, col, 0.2, 0, o.dead ? 0 : 2.6, 3);
      bp.box(-0.117, h + .28, Math.min(root, tip), .117, h + .37, Math.max(root, tip), 3);
      bp.box(-0.205, h + .21, s * arm - .61, .205, h + .28, s * arm + .61, 51);
      pset(bp, col, 0.2, 0, o.dead ? 0 : 12, 1);
      bp.box(-0.17, h + 0.135, s * arm - 0.54, 0.17, h + 0.19, s * arm + 0.54, 59);
      if (bc) Kit.cone(bc, 0, h + 0.12, s * arm, 0.22, 3.6, h + 0.12, 0.48, col);
    }
    if (o.banner) {
      pset(bp, graphite, 0.32, 0.64);
      bp.box(-0.067, 3.36, -0.54, 0.067, 5.62, 0.54);
      pset(bp, o.banner, 0.28, 0, o.dead ? 0 : 2.1);
      for (const s of [-1, 1]) {
        bp.box(-0.07, 3.38, 0.51*s - 0.025, 0.07, 5.57, 0.51*s + 0.025, 51);
        for (const h0 of [3.94, 4.48, 5.02])
          bp.boxF(0, h0, 0.155*s, 0.076, 0, 0, 0, 0.066, 0, 0, -0.14, 0.155*s, 3);
      }
    }
  };
  P.lampDeco = function (bp, o, bc) {                     // farola baja de parque / paseo
    const h = o.h || 4.3, col = o.col || hotPink;
    if (o.urban) {
      pset(bp, graphite, 0.35, 0.62);
      bp.lathe([[0.16, 0], [0.16, 0.16], [0.074, 0.55], [0.066, h - 0.36], [0.21, h - 0.18]], 0, 0, 0, 8);
      bp.lathe([[0.15, h - 0.18], [0.55, h + 0.03], [0.54, h + 0.13], [0, h + 0.25]], 0, 0, 0, 16);
      pset(bp, col, 0.28, 0, o.dead ? 0 : 2);
      bp.cyl(0, h - 1.16, 0, 0.081, 0.078, 0.72, 8, false, false);
      bp.cyl(0, h + 0.038, 0, 0.558, 0.556, 0.074, 16, false, false);
      pset(bp, col, 0.23, 0, o.dead ? 0 : 7, 1);
      bp.lathe([[0.17, h - 0.19], [0.48, h - 0.026]], 0, 0, 0, 16);
      if (bc) Kit.cone(bc, 0, h - 0.086, 0, 0.38, 2.6, h - 0.086, 0.31, col);
      return;
    }
    pset(bp, COL.dark, 0.5, 0.7);
    bp.lathe([[0.16, 0], [0.16, 0.12], [0.08, 0.3], [0.06, 0.9], [0.05, h - 0.25], [0.11, h - 0.2], [0.11, h - 0.14], [0.03, h - 0.1]], 0, 0, 0, 8);
    bp.cyl(0, h + 0.33, 0, 0.26, 0.02, 0.14, 8, false, false);
    if (!o.dead) pset(bp, col, 0.3, 0, 7, 1); else pset(bp, [0.5, 0.5, 0.5], 0.3, 0);
    bp.sphere(0, h + 0.1, 0, 0.21, 0.25, 0.21, 10, 6);
    if (bc) Kit.cone(bc, 0, h, 0, 0.2, 2.6, h, 0.32, col);
  };
  P.tlight = function (bp, o) {
    const L = o.L, m0 = o.mode, ph = o.ph * 0.999;
    pset(bp, graphite, 0.32, 0.68);
    bp.cyl(0, 0, 0, 0.2, 0.14, 1.1, 8, false, false);
    bp.cyl(0, 1.1, 0, 0.1, 0.085, 5.6, 8, false, true);
    bp.cylP(0, 6.25, 0, -L, 6.55, 0, 0.075, 0.05, 6, true);
    bp.cylP(0, 5.1, 0, -L * 0.36, 6.34, 0, 0.028, 0.028, 4, false);
    const head = (x, y, z, s) => {
      pset(bp, COL.black, 0.6, 0.3);
      bp.box(x - 0.19 * s, y - 0.58 * s, z - 0.13, x + 0.19 * s, y + 0.58 * s, z + 0.13);
      pset(bp, amber, 0.35, 0.33, 0.25);
      bp.box(x - 0.24 * s, y - 0.63 * s, z - 0.15, x + 0.24 * s, y + 0.63 * s, z - 0.13);
      const lamp = (dy, col, mode) => {
        pset(bp, col, 0.35, 0, 7.5, mode + ph);
        bp.box(x - 0.115 * s, y + (dy - 0.115) * s, z + 0.13, x + 0.115 * s, y + (dy + 0.115) * s, z + 0.145, 16);
        pset(bp, COL.black, 0.6, 0.3);
        bp.box(x - 0.14 * s, y + (dy + 0.115) * s, z + 0.13, x + 0.14 * s, y + (dy + 0.14) * s, z + 0.3, 31);
      };
      lamp(0.36, [1, 0.05, 0.03], m0); lamp(0, [1, 0.55, 0.02], m0 + 1); lamp(-0.36, [0.05, 1, 0.35], m0 + 2);
    };
    head(-L + 0.5, 5.95, 0.02, 1);
    if (L > 7) head(-L * 0.5, 5.95, 0.02, 1);
    head(0, 3.2, 0.23, 0.8);
  };
  P.bench = function (bp, o) {
    pset(bp, COL.dark, 0.5, 0.7);
    for (const s of [-0.75, 0.75]) {
      bp.box(s - 0.04, 0, -0.22, s + 0.04, 0.42, -0.16); bp.box(s - 0.04, 0, 0.2, s + 0.04, 0.42, 0.26);
      bp.box(s - 0.04, 0.38, -0.24, s + 0.04, 0.44, 0.28);
      bp.boxF(s, 0.68, -0.28, 0.035, 0, 0, 0, 0.27, -0.06, 0, 0.007, 0.03);
    }
    pset(bp, o.col || (o.urban ? frame : COL.wood), o.urban ? 0.3 : 0.7, o.urban ? 0.5 : 0);
    for (let k = 0; k < 4; k++) bp.box(-0.9, 0.44, -0.2 + k * 0.118, 0.9, 0.475, -0.2 + k * 0.118 + 0.095);
    for (let k = 0; k < 3; k++) bp.boxF(0, 0.60 + k * 0.125, -0.245 - k * 0.028, 0.9, 0, 0, 0, 0.05, -0.012, 0, 0.004, 0.016);
    if (o.urban) {
      pset(bp, aqua, 0.22, 0, o.dead ? 0 : 1.25);
      bp.box(-0.85, 0.402, 0.19, 0.85, 0.436, 0.25, 24);
      bp.box(-0.84, 0.907, -0.338, 0.84, 0.942, -0.29, 55);
    }
  };
  const BIN_COL = M.hex(0x254559);
  P.bin = function (bp, o) {
    pset(bp, o.col || BIN_COL, 0.6, 0.5);
    bp.cyl(0, 0.08, 0, 0.26, 0.3, 0.78, 10, true, false);
    pset(bp, COL.dark, 0.5, 0.6);
    bp.cyl(0, 0.86, 0, 0.32, 0.32, 0.05, 10, true, true);
    bp.cyl(0, 0.91, 0, 0.3, 0.12, 0.14, 10, false, true);
    bp.cyl(0, 0, 0, 0.06, 0.06, 0.1, 6, false, false);
    pset(bp, aqua, .3, .1, o.dead ? 0 : 1.5);
    bp.cyl(0, .77, 0, .31, .31, .042, 8, false, false);
  };
  P.hydrant = function (bp, o) {
    pset(bp, o.col || COL.red, 0.5, 0.4);
    bp.lathe([[0.16, 0], [0.16, 0.06], [0.11, 0.1], [0.11, 0.52], [0.14, 0.55], [0.14, 0.6], [0.1, 0.68], [0.04, 0.74], [0.001, 0.76]], 0, 0, 0, 10);
    bp.cylP(-0.2, 0.42, 0, 0.2, 0.42, 0, 0.055, 0.055, 6, true);
    bp.cylP(0, 0.42, 0, 0, 0.42, 0.2, 0.07, 0.07, 6, true);
  };
  P.meter = function (bp) {
    pset(bp, COL.steel, 0.5, 0.8); bp.cyl(0, 0, 0, 0.04, 0.035, 1.05, 6, false, false);
    pset(bp, COL.dark, 0.4, 0.6); bp.box(-0.09, 1.05, -0.07, 0.09, 1.36, 0.07);
    pset(bp, [0.1, 0.9, 0.5], 0.3, 0, 1.6, 0); bp.box(-0.055, 1.22, 0.07, 0.055, 1.3, 0.076, 16);
  };
  P.bollard = function (bp) {
    pset(bp, COL.steel, 0.4, 0.85); bp.cyl(0, 0, 0, 0.09, 0.08, 0.85, 8, false, false); bp.sphere(0, 0.85, 0, 0.082, 0.06, 0.082, 8, 3, 0, 0.5);
    pset(bp, aqua, 0.28, 0, 1.6); bp.cyl(0, 0.64, 0, 0.093, 0.091, 0.07, 8, false, false);
  };
  P.mupi = function (bp, o, bc, bs) {
    pset(bp, graphite, 0.26, 0.68);
    bp.box(-0.5, 0, -0.09, 0.5, 0.5, 0.09); bp.box(-0.58, 0.47, -0.12, 0.58, 2.62, 0.12);
    pset(bp, o.ad % 2 ? rose : aqua, 0.21, 0, 2.4);
    bp.box(-0.6, 0.52, -0.136, -0.55, 2.27, 0.136, 50);
    bp.box(0.55, 0.86, -0.136, 0.6, 2.62, 0.136, 49);
    bp.box(-0.51, 0.29, -0.1, 0.51, 0.34, 0.1, 51);
    if (bs) {
      const A = G.Tex.adsP, k = o.ad | 0;
      Kit.sign(bs, 0, 1.56, 0.126, 1.02, 2.0, 0, A[k % 8], 2, 0.3, 1.7);
      Kit.sign(bs, 0, 1.56, -0.126, 1.02, 2.0, Math.PI, A[(k + 3) % 8], 2, 0.6, 1.7);
    }
  };
  P.busstop = function (bp, o, bc, bs) {
    pset(bp, frame, 0.34, 0.65);
    for (const x of [-2.0, 0, 2.0]) bp.box(x - 0.04, 0, -0.64, x + 0.04, 2.5, -0.56);
    bp.box(-2.25, 2.5, -0.78, 2.25, 2.58, 0.95);
    const trim = o.ad % 2 ? rose : aqua;
    for (const s of [-1,1]) {
      // Marco lateral acodado y carril retroiluminado para cada sentido.
      pset(bp, graphite, .24, .62);
      bp.boxF(s*2, 2.27, .08, .108,0,0, 0,.26,.66, 0,.097,0);
      pset(bp, trim, .22, 0, 1.9, 3);
      bp.box(s*2-.065,.17,-.67,s*2+.065,2.02,-.515,51);
      bp.boxF(s*2, 2.27, .08, .12,0,0, 0,.26,.66, 0,.04,0,3);
    }
    // Pantalla de llegada con barras de progreso secuenciales.
    pset(bp, COL.black,.26,.6);
    bp.box(-2.19,2.17,.84,-.33,2.5,.93);
    for (let k = 0; k < 9; k++) {
      pset(bp, k < 6 ? trim : ice, .24, 0, 2.1, 4 + k*.034);
      bp.box(-2.13+k*.195,2.29,.93,-1.99+k*.195,2.39,.947,16);
    }
    pset(bp, glass, 0.08, 0.2);
    bp.box(-1.96, 0.25, -0.61, 1.96, 2.3, -0.585);
    pset(bp, graphite, 0.24, 0.48); bp.box(-1.5, 0.45, -0.5, 1.2, 0.5, -0.14);
    // Esquema de línea impreso por ambas caras del refugio.
    pset(bp, aqua, 0.23, 0, 1.7);
    bp.box(-1.86, 1.59, -0.62, 1.86, 1.624, -0.573, 48);
    for (let i = -1.65; i < 1.71; i += 0.55) {
      pset(bp, Math.abs(i) < 0.1 ? amber : ice, 0.23, 0, 1.8);
      bp.box(i - 0.055, 1.552, -0.655, i + 0.055, 1.662, -0.548, 48);
    }
    pset(bp, aqua, 0.26, 0, 2);
    bp.box(-2.25, 2.477, -0.8, 2.25, 2.55, 0.97, 51);
    bp.box(-1.5, 0.407, -0.21, 1.2, 0.45, -0.14, 24);
    pset(bp, COL.steel, 0.4, 0.8); bp.box(-1.4, 0, -0.4, -1.34, 0.45, -0.25); bp.box(1.04, 0, -0.4, 1.1, 0.45, -0.25);
    pset(bp, COL.dark, 0.4, 0.7); bp.box(2.02, 0.15, -0.62, 2.2, 2.45, 0.5);
    if (bs) {
      const A = G.Tex.adsP, k = o.ad | 0;
      Kit.sign(bs, 2.206, 1.3, -0.06, 1.02, 2.0, Math.PI / 2, A[k % 8], 2, 0.2, 1.6);
      Kit.sign(bs, 2.014, 1.3, -0.06, 1.02, 2.0, -Math.PI / 2, A[(k + 5) % 8], 2, 0.7, 1.6);
    }
    pset(bp, ice, 0.3, 0, 5, 1); bp.box(-1.9, 2.47, -0.12, 1.9, 2.5, 0.0, 59);
  };
  P.busSign = function (bp) {
    pset(bp, COL.steel, 0.4, 0.8); bp.cyl(0, 0, 0, 0.04, 0.04, 2.7, 6, false, false);
    pset(bp, graphite, 0.32, 0.4); bp.box(-0.25, 2.2, -0.06, 0.25, 2.7, 0.06);
    pset(bp, aqua, 0.22, 0, 1.6);
    bp.box(-0.143, 2.34, -0.068, 0.143, 2.62, 0.068, 48);
    for (let s of [-1, 1]) bp.box(s*0.095 - 0.032, 2.294, -0.068, s*0.095 + 0.032, 2.34, 0.068, 48);
    pset(bp, glass, 0.2, 0.15);
    bp.box(-0.108, 2.466, -0.073, 0.108, 2.56, 0.073, 48);
  };
  const NEWS = [M.hex(0xc0392b), M.hex(0x2255aa), M.hex(0xd9a400), M.hex(0x2f7a3a)];
  P.newsbox = function (bp, o) {
    pset(bp, COL.dark, 0.5, 0.6); bp.box(-0.2, 0, -0.16, 0.2, 0.12, 0.16);
    pset(bp, NEWS[(o.ad | 0) % 4], 0.5, 0.3); bp.box(-0.24, 0.12, -0.2, 0.24, 1.08, 0.2);
    pset(bp, [0.03, 0.04, 0.05], 0.1, 0.2); bp.box(-0.19, 0.55, 0.2, 0.19, 0.98, 0.207, 16);
  };
  P.mailbox = function (bp) {
    pset(bp, COL.dark, 0.5, 0.5); bp.cyl(0, 0, 0, 0.27, 0.27, 0.12, 10, false, true);
    pset(bp, M.hex(0xe0b000), 0.45, 0.3); bp.cyl(0, 0.12, 0, 0.24, 0.24, 0.92, 12, false, false); bp.sphere(0, 1.04, 0, 0.24, 0.14, 0.24, 12, 4, 0, 0.5);
    pset(bp, COL.black, 0.5, 0.3); bp.box(-0.12, 0.82, 0.235, 0.12, 0.87, 0.245, 16);
  };
  P.cabinet = function (bp) {
    pset(bp, M.hex(0x6f7478), 0.6, 0.5); bp.box(-0.45, 0.06, -0.2, 0.45, 1.3, 0.2);
    pset(bp, COL.dark, 0.6, 0.5); bp.box(-0.47, 0, -0.22, 0.47, 0.06, 0.22); bp.box(-0.47, 1.3, -0.22, 0.47, 1.34, 0.22);
    bp.box(-0.005, 0.1, 0.2, 0.005, 1.26, 0.206, 16);
  };
  P.cone = function (bp) {
    pset(bp, COL.black, 0.7, 0); bp.box(-0.19, 0, -0.19, 0.19, 0.035, 0.19);
    pset(bp, COL.orange, 0.55, 0); bp.cyl(0, 0.035, 0, 0.15, 0.1, 0.25, 8, false, false);
    pset(bp, COL.white, 0.4, 0, 0.25, 0); bp.cyl(0, 0.285, 0, 0.1, 0.075, 0.13, 8, false, false);
    pset(bp, COL.orange, 0.55, 0); bp.cyl(0, 0.415, 0, 0.075, 0.03, 0.26, 8, false, true);
  };
  P.barrier = function (bp, o) {
    pset(bp, COL.steel, 0.6, 0.6);
    for (const s of [-0.7, 0.7]) { bp.box(s - 0.03, 0, -0.03, s + 0.03, 1.0, 0.03); bp.box(s - 0.04, 0, -0.3, s + 0.04, 0.05, 0.3); }
    for (let k = 0; k < 6; k++) { pset(bp, k % 2 ? COL.white : COL.red, 0.5, 0, 0.15, 0); bp.box(-0.8 + k * 0.2667, 0.62, -0.04, -0.8 + (k + 1) * 0.2667, 0.92, 0.04); }
    if (!o.dead) { pset(bp, [1, 0.55, 0.05], 0.3, 0, 9, 12 + ((o.ad | 0) % 7) / 7); bp.sphere(0.7, 1.08, 0, 0.07, 0.07, 0.07, 6, 4); }
  };
  P.bags = function (bp, o) {
    const r = new M.RNG(1 + (o.ad | 0));
    for (let k = 0; k < 3; k++) {
      pset(bp, r.chance(0.7) ? [0.012, 0.012, 0.014] : [0.02, 0.07, 0.03], 0.35, 0);
      const s = r.range(0.28, 0.42); bp.sphere(r.range(-0.4, 0.4), s * 0.8, r.range(-0.3, 0.3), s, s * 0.85, s, 7, 5);
    }
  };
  // Maceta grande de hormigón (el arbusto lo añade place)
  P.planter = function (bp) {
    pset(bp, COL.conc, 0.85, 0);
    bp.lathe([[0.5, 0], [0.62, 0.55], [0.66, 0.6], [0.6, 0.6]], 0, 0, 0, 12);
    pset(bp, M.hex(0x2a1d12), 0.95, 0); bp.cyl(0, 0.5, 0, 0.6, 0.6, 0.06, 12, false, true);
  };

  // kind -> colisión y propiedades. br = rompible; mass controla cuánto frena al vehículo
  const DEF = Kit.PROP_DEF = {
    lamp: { r: 0.17, h: 9, br: 1, mass: 2.2, topple: 1 }, lampDeco: { r: 0.15, h: 4.6, br: 1, mass: 1.2, topple: 1 },
    tlight: { r: 0.2, h: 6.7, br: 1, mass: 3, topple: 1 }, bench: { hx: 0.95, hz: 0.3, h: 0.95, br: 1, mass: 1 }, bin: { r: 0.3, h: 1.05, br: 1, mass: 0.5 },
    hydrant: { r: 0.2, h: 0.8, br: 1, mass: 1 }, meter: { r: 0.09, h: 1.4, br: 1, mass: 0.3, topple: 1 }, bollard: { r: 0.11, h: 0.9, br: 1, mass: 0.8, topple: 1 },
    mupi: { hx: 0.6, hz: 0.15, h: 2.65, br: 1, mass: 1.6, topple: 1 }, busstop: { hx: 2.1, hz: 0.1, h: 2.6, oz: -0.6 },
    busSign: { r: 0.06, h: 2.7, br: 1, mass: 0.45, topple: 1 },
    newsbox: { hx: 0.26, hz: 0.22, h: 1.1, br: 1, mass: 0.6 }, mailbox: { r: 0.27, h: 1.2, br: 1, mass: 0.8 }, cabinet: { hx: 0.47, hz: 0.22, h: 1.35 },
    cone: { r: 0.17, h: 0.7, br: 1, mass: 0.1 }, barrier: { hx: 0.8, hz: 0.1, h: 1.05, br: 1, mass: 0.3 }, bags: { r: 0.45, h: 0.6, br: 1, mass: 0.2 },
    planter: { r: 0.64, h: 0.62 }
  };
  // Coloca un objeto de mobiliario en el mundo y registra colisión / rotura / luz
  Kit.place = function (kind, x, y, z, yaw, o) {
    o = o || {};
    if (kind === 'lamp' || kind === 'lampDeco') o = { ...o, col: lampColour(x,z,o.col) };
    if ((kind === 'lampDeco' || kind === 'bench') && x > C.X0 - 12 && x < C.X1 && z > C.Z0 && z < C.Z1)
      o = { ...o, urban: true };
    const def = DEF[kind], bp = W.B('prop', x, z), bc = W.B('cone', x, z), bs = W.B('sign', x, z);
    const m = G.Geo.mat(x, y, z, yaw || 0);
    const p0 = bp.n, c0 = bc.n, s0 = bs.n;
    bp.setM(m); bc.setM(m); bs.setM(m);
    P[kind](bp, o, bc, bs);
    bp.setM(null); bc.setM(null); bs.setM(null);
    const ranges = [{ b: bp, v0: p0, v1: bp.n }];
    if (bc.n > c0) ranges.push({ b: bc, v0: c0, v1: bc.n });
    if (bs.n > s0) ranges.push({ b: bs, v0: s0, v1: bs.n });
    const sy = Math.sin(yaw || 0), cy = Math.cos(yaw || 0);
    let light = null;
    if (kind === 'lamp') {
      const arm = o.arm === undefined ? 2.4 : o.arm, h = (o.h || 8.4) + 0.1, col = o.col === hotPink ? fillPink : fillBlue;
      if (o.double) { light = W.addLight(x, y + h, z, 30, col, 1.82); }
      else light = W.addLight(x + sy * arm, y + h, z + cy * arm, 26, col, 1.25);
    } else if (kind === 'lampDeco') light = W.addLight(x, y + (o.h || 4.3), z, 13, o.col === hotPink ? fillPink : fillBlue, 0.75);
    else if (kind === 'mupi') light = W.addLight(x, y + 1.6, z, 8, o.ad % 2 ? rose : aqua, 0.52);
    else if (kind === 'busstop') {
      W.addLight(x, y + 2.3, z, 10, ice, 0.62);
      W.addOBox(x + 2.11*cy - 0.06*sy, z - 2.11*sy - 0.06*cy, 0.09, 0.56, yaw, y + 0.15, y + 2.45);
      W.addOBox(x + 0.085*sy, z + 0.085*cy, 2.25, 0.87, yaw, y + 2.47, y + 2.58);
      Kit.place('busSign', x - 2.95 * cy + 0.45 * sy, y, z + 2.95 * sy + 0.45 * cy, yaw);
    }
    let col = null;
    const fl = def.flags || 0;
    if (def.r) col = W.addCircle(x, z, def.r, y, y + def.h, fl);
    else if (def.hx) { const oz = def.oz || 0; col = W.addOBox(x + sy * oz, z + cy * oz, def.hx, def.hz, yaw || 0, y, y + def.h, fl); }
    if (kind === 'planter') Kit.tree('bush', x, y + 0.5, z, 1.0, (x * 7 + z * 13) | 0, false);
    if (def.br) return W.addBreakable(kind, x, z, yaw || 0, col, ranges, light, { o, y, mass: def.mass || 1, topple: !!def.topple, h: o.h || def.h });
    return col;
  };
  // Malla suelta del objeto (para que salga despedido al romperse)
  const debrisGeo = {};
  Kit.debris = function (br) {
    const o = Object.assign({}, br.extra && br.extra.o, { dead: true });
    const key = br.kind + ':' + (o.double ? 'd' : '') + (o.urban ? 'u' : '') + (o.col ? o.col.join(',') : '') + ':' + (o.ad | 0);
    let g = debrisGeo[key];
    if (!g) { const b = W.newBuilder('prop', 512); P[br.kind](b, o, null, null); g = debrisGeo[key] = b.toGeometry(); }
    const mesh = new THREE.Mesh(g, G.Shaders.mats.props);
    mesh.castShadow = true; mesh.receiveShadow = false;
    return mesh;
  };

  // ------------------------------------------------------------------ red viaria
  const segs = C.segs = [];
  C.parkSpots = []; C.busStops = []; C.benches = [];
  function buildSegs() {
    for (let i = 0; i <= NX; i++) for (let j = 0; j < NZ; j++) segs.push({ id: segs.length, ns: true, i: i, j: j, c: xs[i], a0: bz0[j], a1: bz1[j], half: xw[i], av: xw[i] > 8 });
    for (let j = 0; j <= NZ; j++) for (let i = 0; i < NX; i++) segs.push({ id: segs.length, ns: false, i: i, j: j, c: zs[j], a0: bx0[i], a1: bx1[i], half: zw[j], av: zw[j] > 8 });
  }

  function roads() {
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NZ; j++) gq(xs[i] - xw[i], zs[j] - zw[j], xs[i] + xw[i], zs[j] + zw[j], 0, 0, 0.88 + 0.08 * M.ihash(i, j, 5), 1, 0.75);
    for (const s of segs) {
      const t = (s.av ? 0.98 : 0.90) + 0.14 * M.ihash(s.i, s.j, s.ns ? 11 : 12), layer = s.av ? 0 : (M.ihash(s.i, s.j, s.ns ? 3 : 4) < 0.55 ? 1 : 0);
      if (s.ns) gq(s.c - s.half, s.a0, s.c + s.half, s.a1, 0, layer, t, 1, 0.6);
      else gq(s.a0, s.c - s.half, s.a1, s.c + s.half, 0, layer, t, 1, 0.6);
    }
  }

  const SIDEWALK = { centro: [9, 0.46, 1.0], neon: [2, 0.53, 0.98], costa: [3, 0.91, 0.9], lomas: [2, 1.0, 0.85], puerto: [8, 0.71, 0.9], ensanche: [2, 0.75, 0.9] };
  const INNER = { centro: [3, 0.85, 0.9], neon: [8, 0.62, 0.9], costa: [3, 0.9, 0.9], lomas: [4, 1.0, 0.3], puerto: [8, 0.7, 0.9], ensanche: [8, 0.72, 0.9] };
  const SPECIAL_KINDS = { plaza: 1, torre: 1, parque: 1, gasolinera: 1, parking: 1, obra: 1 };
  function sidewalks() {
    const cb = 0.32;
    for (const b of C.blocks) {
      const sw = SIDEWALK[b.district] || SIDEWALK.ensanche, x0 = b.x0, x1 = b.x1, z0 = b.z0, z1 = b.z1;
      // bordillo (piedra clara) y acera
      gq(x0, z1 - cb, x1, z1, CURB, 8, 1.12, 0.9, 0.3); gq(x0, z0, x1, z0 + cb, CURB, 8, 1.12, 0.9, 0.3);
      gq(x0, z0 + cb, x0 + cb, z1 - cb, CURB, 8, 1.12, 0.9, 0.3); gq(x1 - cb, z0 + cb, x1, z1 - cb, CURB, 8, 1.12, 0.9, 0.3);
      gq(x0 + cb, z1 - SW, x1 - cb, z1 - cb, CURB, sw[0], sw[1], sw[2], 0.5); gq(x0 + cb, z0 + cb, x1 - cb, z0 + SW, CURB, sw[0], sw[1], sw[2], 0.5);
      gq(x0 + cb, z0 + SW, x0 + SW, z1 - SW, CURB, sw[0], sw[1], sw[2], 0.5); gq(x1 - SW, z0 + SW, x1 - cb, z1 - SW, CURB, sw[0], sw[1], sw[2], 0.5);
      const bp = W.B('prop', b.cx, b.cz);
      pset(bp, frame, 0.52, 0.26);
      bp.box(x0, 0, z0, x1, CURB, z1, 51);
      if (!SPECIAL_KINDS[b.kind]) {
        const inn = INNER[b.district] || INNER.ensanche;
        gq(x0 + SW, z0 + SW, x1 - SW, z1 - SW, CURB, inn[0], inn[1], inn[2], 0.6);
      }
    }
    // bandas exteriores: acera norte y este, paseo marítimo y explanada del puerto
    const X0 = C.X0, X1 = C.X1, Z0 = C.Z0, Z1 = C.Z1, BX = C.BEACH_X;
    const bp = W.B('prop', 0, Z0 - 1);
    pset(bp, [0.42, 0.41, 0.39], 0.9, 0);
    function border(north, exits, start, end) {
      const strip = (a, b, road) => {
        if (north) gq(a, Z0 - SW, b, Z0, road ? 0 : CURB, road ? 0 : 2, 1, 0.9);
        else gq(X1, a, X1 + SW, b, road ? 0 : CURB, road ? 0 : 2, 1, 0.9);
        if (road) return;
        if (north) bp.box(a, 0, Z0 - SW, b, CURB, Z0, 51);
        else bp.box(X1, 0, a, X1 + SW, CURB, b, 51);
      };
      let from = start;
      for (const e of exits) {
        strip(from, e.center - e.half, false);
        strip(e.center - e.half, e.center + e.half, true);
        from = e.center + e.half;
      }
      strip(from, end, false);
    }
    border(true, C.exits.north, X0, X1 + SW);
    border(false, C.exits.east, Z0, Z1);
    gq(BX, Z0 - SW, BX + 4.6, Z1, CURB, 7, 1.0, 0.85, 0.5);
    gq(BX + 4.6, Z0 - SW, X0, Z1, CURB, 3, 1.08, 0.9, 0.5);
    bp.quadP(X0, 0, Z1, X0, 0, Z0, X0, CURB, Z0, X0, CURB, Z1);
    // Accesos a los cabos entre las pilas de contenedores. Se recorta la
    // explanada en cada acceso para que la rampa tenga una sola superficie.
    function dockside(a,b) {
      const n = Math.ceil((b-a)/130);
      for (let k = 0; k < n; k++) {
        const u = M.lerp(a,b,k/n), v = M.lerp(a,b,(k+1)/n);
        gq(u,Z1,v,C.QUAY_Z,CURB,8,.78+.08*(k%2),.95,.8);
        bp.quadP(v,0,Z1,u,0,Z1,u,CURB,Z1,v,CURB,Z1);
      }
    }
    let prev = BX;
    for (const x of (C.portExits || []).slice().sort((a,b) => a-b)) {
      const l = x-5.5, r = x+5.5;
      dockside(prev,l);
      const g = W.B('gnd',x,Z1);
      g.set('aSurf',1,.92,1,.7);
      g.quadP(l,CURB,Z1+4,r,CURB,Z1+4,r,0,Z1,l,0,Z1);
      gq(l,Z1+4,r,C.QUAY_Z,CURB,1,.92,1,.7);
      for (let k = 0; k < 7; k++) {
        const z = Z1 + 9 + k*10;
        dq(x,z,.08,2.2,0,null,YELLOW,.21,.62,CURB);
        for (const s of [-1,1]) {
          const u = x + s*5.28;
          Kit.glow(W.B('prop',x,z),u,CURB,z-3.9,u,CURB,z+3.9,.049,amber,2.4,1);
        }
      }
      prev = r;
    }
    dockside(prev,X1+SW);
  }

  // ------------------------------------------------------------------ señalización horizontal
  function markings() {
    const T = G.Tex, rng = new M.RNG(G.SEED + 501);
    for (const sg of segs) {
      const ns = sg.ns, c = sg.c, a0 = sg.a0, a1 = sg.a1, hw = sg.half, av = sg.av;
      const PT = (a, o) => (ns ? [c + o, a] : [a, c + o]);
      const yawF = ns ? 0 : Math.PI / 2;
      const rect = (s, o, wAcross, wAlong, col, wear) => { const p = PT(s, o); dq(p[0], p[1], wAcross / 2, wAlong / 2, yawF, null, col, wear === undefined ? 0.5 : wear, 0.55); };
      const line = (s0, s1, o, w, col, wear) => rect((s0 + s1) / 2, o, w, s1 - s0, col, wear);
      const dashes = (s0, s1, o, w, len, gap, col) => { for (let s = s0; s + len <= s1; s += len + gap) line(s, s + len, o, w, col, 0.5); };
      const dir = ns ? -1 : 1;       // signo del lado por el que circula el tráfico en sentido +eje
      // pasos de cebra
      const nst = Math.floor(2 * hw - 0.5);
      for (const e of [a0 + 2.35, a1 - 2.35]) for (let k = 0; k < nst; k++) rect(e, k - (nst - 1) / 2, 0.5, 3.5, WHITE, 0.55);
      // líneas de detención
      const le = av ? 7.4 : 3.3, li = av ? 0.25 : 0.12;
      rect(a1 - 5.0, dir * (li + le) / 2, le - li, 0.45, WHITE, 0.5);
      rect(a0 + 5.0, -dir * (li + le) / 2, le - li, 0.45, WHITE, 0.5);
      if (av) {
        line(a0 + 5.2, a1 - 5.2, 0.92, 0.13, YELLOW, 0.4); line(a0 + 5.2, a1 - 5.2, -0.92, 0.13, YELLOW, 0.4);
        dashes(a0 + 7, a1 - 7, 4.1, 0.13, 3, 5.5, WHITE); dashes(a0 + 7, a1 - 7, -4.1, 0.13, 3, 5.5, WHITE);
        const arrow = (s, o, plus, cell) => { const p = PT(s, o); dq(p[0], p[1], 0.62, 1.85, plus ? yawF : yawF + Math.PI, T.decalUV(cell), WHITE, 0.5, 0.55); };
        arrow(a1 - 17, dir * 2.45, true, 1); arrow(a1 - 17, dir * 5.75, true, 3);
        arrow(a0 + 17, -dir * 2.45, false, 1); arrow(a0 + 17, -dir * 5.75, false, 3);
      } else {
        dashes(a0 + 6.5, a1 - 6.5, 0, 0.13, 3, 4.5, YELLOW);
      }
      // desgaste: tapas, sumideros, manchas, grietas y parches
      const L = a1 - a0;
      for (let k = rng.int(1, 2); k > 0; k--) { const p = PT(rng.range(a0 + 8, a1 - 8), rng.range(-hw * 0.6, hw * 0.6)); dq(p[0], p[1], 0.42, 0.42, rng.range(0, TAU), T.decalUV(4), FULL, 0, 0.5); }
      for (let s = a0 + rng.range(10, 20); s < a1 - 8; s += rng.range(28, 40)) for (const sd of [-1, 1]) { const p = PT(s, sd * (hw - 0.36)); dq(p[0], p[1], 0.46, 0.46, yawF + Math.PI / 2, T.decalUV(5), FULL, 0, 0.5); }
      for (let k = rng.int(1, 4); k > 0; k--) { const p = PT(rng.range(a0 + 6, a1 - 6), rng.sign() * rng.range(1, hw - 1)); const s = rng.range(0.7, 1.6); dq(p[0], p[1], s, s, rng.range(0, TAU), T.decalUV(9), [1, 1, 1, rng.range(0.5, 0.9)], 0, 0.25); }
      for (let k = rng.int(0, 3); k > 0; k--) { const p = PT(rng.range(a0 + 6, a1 - 6), rng.range(-hw + 1.5, hw - 1.5)); const s = rng.range(1.4, 3.2); dq(p[0], p[1], s, s, rng.range(0, TAU), T.decalUV(10), [1, 1, 1, 0.85], 0, 0.7); }
      if (rng.chance(0.55)) { const p = PT(rng.range(a0 + 10, a1 - 10), rng.sign() * rng.range(1.5, hw - 2)); dq(p[0], p[1], rng.range(1.1, 2.0), rng.range(1.2, 2.6), yawF + (rng.chance(0.5) ? 0 : Math.PI / 2), T.decalUV(11), [1, 1, 1, 0.9], 0, 0.5); }
      if (rng.chance(0.5)) { const p = PT(a1 - rng.range(8, 16), dir * rng.range(1.6, av ? 6 : 2.2)); dq(p[0], p[1], 1.1, 3.2, yawF, T.decalUV(14), [1, 1, 1, 0.75], 0, 0.5); }
      if (rng.chance(0.5)) { const p = PT(a0 + rng.range(8, 16), -dir * rng.range(1.6, av ? 6 : 2.2)); dq(p[0], p[1], 1.1, 3.2, yawF + Math.PI, T.decalUV(14), [1, 1, 1, 0.75], 0, 0.5); }
      if (L > 0 && av) median(sg, rng);
    }
    // cruces: tapa central, marcas de frenada y grietas
    for (const it of C.inters) {
      dq(it.x + rng.range(-2, 2), it.z + rng.range(-2, 2), 0.42, 0.42, rng.range(0, TAU), T.decalUV(4), FULL, 0, 0.5);
      for (let k = rng.int(1, 3); k > 0; k--) dq(it.x + rng.range(-it.hw, it.hw) * 0.8, it.z + rng.range(-it.hd, it.hd) * 0.8, 1.2, 3.0, rng.range(0, TAU), T.decalUV(14), [1, 1, 1, 0.6], 0, 0.5);
      if (rng.chance(0.6)) { const s = rng.range(1.5, 3); dq(it.x + rng.range(-3, 3), it.z + rng.range(-3, 3), s, s, rng.range(0, TAU), T.decalUV(10), [1, 1, 1, 0.8], 0, 0.7); }
    }
  }

  // Destinos vistos desde cada sentido. En una calle N-S se lee primero al
  // conducir hacia el norte, en una E-O al avanzar hacia el este.
  const northSouth = {
    0: { 2: ['LOMAS', 'MUELLE'], 7: ['MUELLE', 'PUERTO'] },
    3: { 0: ['FARO', 'NEÓN'], 6: ['NEÓN', 'PUERTO'] },
    6: { 2: ['LOMAS', 'CENTRO'], 5: ['PLAZA', 'PUERTO'], 7: ['CENTRO', 'PUERTO'] },
    9: { 0: ['SIERRA', 'ORIENTE'], 6: ['ORIENTE', 'PUERTO'] }
  };
  const eastWest = {
    2: { 2: ['LOMAS', 'COSTA'], 10: ['LAGUNA', 'LOMAS'] },
    5: { 1: ['NEÓN', 'COSTA'], 4: ['CENTRO', 'NEÓN'], 7: ['ORIENTE', 'CENTRO'], 10: ['RONDA', 'CENTRO'] },
    8: { 1: ['PUERTO', 'COSTA'], 10: ['VALLE', 'PUERTO'] }
  };
  // Alfabeto de tubos LED. Cada pareja xy recorre una cuadrícula de 4 × 6.
  // Se fusiona con la geometría estática, sin texturas ni draw calls extra.
  const letters = {
    A: ['000516364540','0343'], C: ['46361605011040'], D: ['00063645413000'],
    E: ['46060040','0333'], F: ['000646','0333'], G: ['45361605011030414323'],
    I: ['0646','2620','0040'], L: ['060040'], M: ['0006234640'],
    N: ['00064046'], O: ['103041453616050110'], 'Ó': ['103041453616050110','2738'],
    P: ['00063645443303'], R: ['00063645443303','1340'], S: ['463616050413334241301000'],
    T: ['0646','2620'], U: ['060110304146'], V: ['062046'], Z: ['06460040']
  };
  function portal(x, z, ns, pair) {
    const bp = W.B('prop', x, z), yaw = ns ? 0 : -Math.PI / 2;
    bp.setM(G.Geo.mat(x, 0, z, yaw));
    pset(bp, graphite, 0.29, 0.72);
    bp.box(-0.27, 0.2, -0.29, 0.27, 9.6, 0.29);
    bp.box(-7.79, 7.26, -0.18, 7.79, 9.2, 0.18);
    bp.box(-7.96, 7.1, -0.34, 7.96, 7.34, 0.34);
    bp.box(-7.91, 9.15, -0.32, 7.91, 9.36, 0.32);
    pset(bp, aqua, 0.23, 0, 1.8);
    bp.box(-0.28, 1.56, -0.082, 0.28, 5.9, 0.082, 3);
    bp.box(-0.18, 1.56, -0.31, 0.18, 5.9, 0.31, 48);
    W.addOBox(x, z, 0.27, 0.29, yaw, 0.2, 9.6);
    W.addOBox(x, z, 7.96, 0.34, yaw, 7.1, 9.36);
    for (const side of [1, -1]) {
      const facing = yaw + (side > 0 ? 0 : Math.PI), dest = pair[side > 0 ? 0 : 1];
      const signal = dest === 'NEÓN' ? rose : dest === 'PUERTO' || dest === 'FARO' ? amber : aqua;
      bp.setM(G.Geo.mat(x, 0, z, facing));
      pset(bp, frame, 0.3, 0.64);
      bp.boxF(1.2, 6.55, 0, 0.28, 0, 0, 1, 0.61, 0, 0, 0, 0.16);
      bp.box(0.76, 9.34, -0.21, 6.86, 9.52, 0.21);
      pset(bp, signal, 0.2, 0, 1.8);
      bp.box(0.59, 9.174, 0.32, 7.65, 9.28, 0.34, 16);
      bp.box(1.63, 7.05, -0.22, 6.85, 7.11, 0.22, 59);
      // Lomo de la señal contraria con tres marcas de dirección.
      for (let i = 0; i < 3; i++) bp.boxF(-7.2 + i * 0.55, 8.22, 0.2, 0.12, 0, 0, 0.26, 0.56, 0, 0, 0, 0.01, 16);
      bp.box(-5.47, 8.16, 0.19, -0.86, 8.28, 0.21, 16);
      // Flecha recta y texto sobre el sentido de marcha, ambos legibles de día.
      bp.box(1.052, 7.64, 0.19, 1.244, 8.77, 0.21, 16);
      for (const s of [-1, 1]) bp.boxF(1.15 + s * 0.24, 8.56, 0.20, 0.13, 0, 0, s * 0.24, -0.245, 0, 0, 0, 0.01, 16);
      pset(bp, [0.66, 0.91, 1], 0.24, 0, 1.45);
      const dx = Math.min(0.159, 5.6 / (dest.length * 6)), dy = 0.17;
      for (let k = 0; k < dest.length; k++) {
        const origin = 4.78 + (6*k - 3*dest.length + 1)*dx;
        for (const path of letters[dest[k]]) for (let j = 2; j < path.length; j += 2) {
          const x0 = origin + path[j-2]*dx, x1 = origin + path[j]*dx;
          const y0 = 7.71 + path[j-1]*dy, y1 = 7.71 + path[j+1]*dy;
          const w = 0.073 / Math.hypot(x1 - x0, y1 - y0);
          const u = w*(x1 - x0), v = w*(y1 - y0);
          bp.quadP(x0 - u + v, y0 - v - u, 0.22, x1 + u + v, y1 + v - u, 0.22,
            x1 + u - v, y1 + v + u, 0.22, x0 - u - v, y0 - v + u, 0.22);
        }
      }
      W.addLight(x + side*Math.cos(yaw)*4.2, 6.9, z - side*Math.sin(yaw)*4.2, 20, signal, 1.25);
    }
    bp.setM(null);
  }

  // Mediana ajardinada de las avenidas
  const MEDIAN_VEG = { ns: { 0: 'palm', 6: 'palm', 3: 'bush', 9: 'bush', 12: 'cypress' }, ew: { 5: 'palm', 2: 'bush', 8: 'bush', 10: 'none' } };
  function median(sg, rng) {
    const ns = sg.ns, c = sg.c, s0 = sg.a0 + 11, s1 = sg.a1 - 11, hm = 0.65, y = 0.2;
    if (s1 - s0 < 20) return;
    const cm = (s0 + s1) / 2;
    const bp = ns ? W.B('prop', c, cm) : W.B('prop', cm, c);
    pset(bp, graphite, 0.4, 0.52);
    if (ns) { bp.box(c - hm, 0, s0, c + hm, y, s1, 51); gq(c - hm, s0, c + hm, s1, y, 4, 0.95, 0.3, 0.6); W.addBox(c - hm, s0, c + hm, s1, 0, y, 0); }
    else { bp.box(s0, 0, c - hm, s1, y, c + hm, 51); gq(s0, c - hm, s1, c + hm, y, 4, 0.95, 0.3, 0.6); W.addBox(s0, c - hm, s1, c + hm, 0, y, 0); }
    const veg = (ns ? MEDIAN_VEG.ns[sg.i] : MEDIAN_VEG.ew[sg.j]) || 'bush';
    const n = Math.max(2, Math.round((s1 - s0 - 6) / 30)), pitch = (s1 - s0 - 6) / n;
    const main = (ns && sg.i === 6) || (!ns && sg.j === 5);
    const esplanade = ns && sg.i === 6 && sg.j === 4;
    const route = ns ? northSouth[sg.i]?.[sg.j] : eastWest[sg.j]?.[sg.i];
    const axis = ns ? 0 : Math.PI / 2;
    bp.setM(G.Geo.mat(ns ? c : cm, y, ns ? cm : c, axis));
    pset(bp, amber, 0.26, 0, 1.7);
    for (const end of [-1, 1]) {
      const edge = end * (s1 - s0) / 2;
      bp.box(-hm, -0.11, edge - 0.02, hm, -0.032, edge + 0.02, 48);
      for (const side of [-1, 1]) {
        const a = edge - end * 2.7;
        bp.box(side * hm - 0.024, -0.11, a - 2.7, side * hm + 0.024, 0.016, a + 2.7, 7);
      }
    }
    bp.setM(null);
    for (let k = 0; k <= n; k++) {
      const s = s0 + 3 + k * pitch, x = ns ? c : s, z = ns ? s : c;
      const banner = main ? rng.pick([aqua, rose, aqua]) : null;
      if (route && k === Math.floor(n/2)) portal(x, z, ns, route);
      else if (!esplanade || Math.abs(s - cm) > 16)
        Kit.place('lamp', x, y, z, ns ? Math.PI / 2 : 0, { double: true, arm: 3.2, h: 9.2, col: k % 2 ? hotPink : neonBlue, banner });
      if (k < n && veg !== 'none') {
        const m = veg === 'bush' ? 5 : 2;
        for (let q = 1; q <= m; q++) {
          const t = s + pitch * q / (m + 1), tx = ns ? c : t, tz = ns ? t : c;
          if (rng.chance(G.Q.veg) && (!esplanade || Math.abs(t - cm) > 16))
            Kit.tree(veg, tx, y, tz, veg === 'bush' ? rng.range(0.8, 1.15) : rng.range(0.85, 1.1), rng.int(0, 99999));
        }
      }
    }
  }

  // ------------------------------------------------------------------ mobiliario por lado de manzana
  const SIDE_N = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const SIDE_YAW = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  function sidePt(b, s, a, d) {
    if (s === 0) return [b.x0 + a, b.z1 - d];
    if (s === 1) return [b.x1 - d, b.z0 + a];
    if (s === 2) return [b.x0 + a, b.z0 + d];
    return [b.x0 + d, b.z0 + a];
  }
  Kit.sidePt = sidePt;
  // Fibra óptica empotrada en los bordillos de las avenidas. Se deja libre
  // el acceso de los pasos peatonales y los rebajes de los estacionamientos.
  function kerb(b, s, length, colour) {
    const bp = W.B('prop', b.cx, b.cz), pos = sidePt(b, s, length / 2, 0);
    bp.setM(G.Geo.mat(pos[0], CURB, pos[1], SIDE_YAW[s]));
    const n = Math.round((length - 11) / 12), pitch = (length - 11) / n;
    pset(bp, graphite, 0.35, 0.64);
    bp.box(-length/2 + 5.2, -0.13, -0.25, length/2 - 5.2, 0.01, 0.01, 20);
    pset(bp, colour, 0.23, 0, 1.55);
    for (let i = 0; i < n; i++) {
      const a = -length/2 + 5.5 + i*pitch;
      bp.box(a, -0.083, -0.132, a + pitch - 0.7, 0.022, 0.025, 20);
    }
    // Marcas cortas al lado del paso de peatones.
    pset(bp, amber, 0.25, 0, 1.5);
    for (const sign of [-1, 1]) for (let k = 0; k < 3; k++) {
      const a = sign * (length/2 - 4.38 - k * 0.28);
      bp.box(a - 0.066, -0.085, -0.28, a + 0.066, 0.025, 0.025, 20);
    }
    bp.setM(null);
  }
  const TREES = { costa: ['palm', 0.9], centro: ['broad', 0.55], neon: ['broad', 0.3], ensanche: ['broad', 0.8], lomas: ['broad', 0.85], puerto: [null, 0] };
  function furniture() {
    const T = G.Tex, rng = new M.RNG(G.SEED + 902), veg = G.Q.veg;
    for (const b of C.blocks) {
      const dist = b.district;
      for (let s = 0; s < 4; s++) {
        const L = (s % 2 === 0) ? b.x1 - b.x0 : b.z1 - b.z0, yaw = SIDE_YAW[s], n = SIDE_N[s];
        const half = s === 0 ? zw[b.j + 1] : (s === 2 ? zw[b.j] : (s === 1 ? xw[b.i + 1] : xw[b.i]));
        const av = half > 8;
        // Una acera rosa y la opuesta azul, con inversión por manzana.
        const lampCol = (s < 2) !== !!((s%2 ? b.j : b.i) % 2) ? hotPink : neonBlue;
        if (av) kerb(b, s, L, dist === 'neon' && s < 2 ? rose : dist === 'puerto' ? amber : aqua);
        // El eje peatonal entre la plaza y la escalinata de la torre queda
        // despejado en ambas aceras, incluido el espacio para aparcar.
        const market = b.i === 5 && b.j === 3 && s === 0 && !!G.Edificios;
        const entry = market || (b.kind === 'torre' && s === 3) || (b.kind === 'plaza' && s === 1);
        const used = entry ? [[L/2 - 16, L/2 + 16]] : [];
        const free = (a, r) => { for (const u of used) if (a + r > u[0] && a - r < u[1]) return false; return true; };
        const put = (kind, a, d, yw, o, r) => { const p = sidePt(b, s, a, d); used.push([a - r, a + r]); return Kit.place(kind, p[0], CURB, p[1], yw, o); };
        // parada de autobús (sólo en avenidas)
        let bus = null;
        if (av && L > 80 && rng.chance(0.34) && b.kind !== 'gasolinera') {
          const a = L / 2 + (entry ? 24 : rng.range(-8, 8));
          put('busstop', a, 1.6, yaw, { ad: rng.int(0, 7) }, 3.6);
          bus = [a - 9.5, a + 9.5];
          const p = sidePt(b, s, a, 1.0), pr = sidePt(b, s, a, -1.9);
          C.busStops.push({ x: p[0], z: p[1], yaw: yaw, rx: pr[0], rz: pr[1] });
          dq(pr[0], pr[1], 1.2, 1.5, Math.atan2(-n[1], n[0]), T.decalUV(7), YELLOW, 0.45, 0.55);
        }
        // farolas
        const nl = Math.max(2, Math.round((L - 18) / 29)), pitch = (L - 18) / nl;
        for (let k = 0; k <= nl; k++) {
          let a = 9 + k * pitch;
          if (entry && Math.abs(a - L/2) < 16) a = L/2 + (a < L/2 ? -18 : 18);
          if (!free(a, 0.6)) a += 4.2;
          if (!free(a, 0.6)) continue;
          put('lamp', a, 0.85, yaw, { col: lampCol, arm: av ? 2.9 : 2.3 }, 0.5);
        }
        // esquinas: buzón, prensa, armario, bolardos
        if (dist !== 'lomas' && dist !== 'puerto') {
          if (rng.chance(0.35)) put('newsbox', 7.3, 0.75, yaw, { ad: rng.int(0, 3) }, 0.5);
          if (rng.chance(0.22)) put('mailbox', L - 7.4, 0.8, yaw, null, 0.5);
          if (rng.chance(0.3)) put('cabinet', rng.chance(0.5) ? 11.5 : L - 11.5, 0.75, yaw + Math.PI, null, 0.7);
        }
        if (dist === 'centro' || b.kind === 'plaza') for (const a of [1.3, 2.9, L - 2.9, L - 1.3]) put('bollard', a, 0.55, yaw, null, 0.2);
        // paneles publicitarios iluminados
        if (dist !== 'lomas' && dist !== 'puerto' && rng.chance(dist === 'neon' || dist === 'centro' ? 0.75 : 0.4)) {
          const a = 9 + pitch * (rng.int(0, nl - 1) + 0.5);
          if (free(a, 1.2)) put('mupi', a, 1.15, yaw + Math.PI / 2, { ad: rng.int(0, 7) }, 1.0);
        }
        // boca de incendios
        { const a = rng.range(14, L - 14); if (free(a, 0.6)) put('hydrant', a, 0.6, yaw, { col: rng.chance(0.75) ? COL.red : COL.yellow }, 0.5); }
        // bancos y papeleras junto a las farolas
        for (let k = 0; k <= nl; k++) {
          const a = 9 + k * pitch;
          if (dist !== 'puerto' && rng.chance(dist === 'lomas' ? 0.18 : 0.42) && free(a + 2.4, 1.1)) {
            const br = put('bench', a + 2.4, 1.3, yaw + Math.PI, null, 1.1);
            const p = sidePt(b, s, a + 2.4, 1.3);
            C.benches.push({ x: p[0], z: p[1], yaw: yaw + Math.PI, br: br });
          }
          if (rng.chance(0.4) && free(a - 1.5, 0.4)) put('bin', a - 1.5, 0.8, yaw, null, 0.4);
        }
        // árboles en alcorques
        const tr = TREES[dist] || TREES.ensanche;
        if (tr[0]) {
          for (let k = 0; k < nl; k++) for (const f of [0.34, 0.68]) {
            const a = 9 + (k + f) * pitch + rng.range(-0.8, 0.8);
            if (!rng.chance(tr[1] * veg) || !free(a, 1.3)) continue;
            used.push([a - 1.3, a + 1.3]);
            const p = sidePt(b, s, a, 0.95);
            let type = tr[0];
            if (dist === 'lomas' && rng.chance(0.25)) type = 'cypress';
            if (dist === 'centro' && av) type = 'palm';
            Kit.tree(type, p[0], CURB, p[1], type === 'palm' ? rng.range(0.85, 1.05) : rng.range(0.72, 0.92), rng.int(0, 99999));
            dq(p[0], p[1], 0.62, 0.62, yaw, null, [0.05, 0.035, 0.022, 1], 0, 0.95, CURB);
          }
        }
        // aparcamiento en cordón: línea, plazas, parquímetros y huecos para coches
        if (b.kind !== 'gasolinera' || s % 2 === 1) {
          const dl = av ? 3.55 : 3.15, dc = half - C.parkOffset(half);
          const pyaw = Math.atan2(-n[1], n[0]);
          const ln = (aa, ab) => { const p = sidePt(b, s, (aa + ab) / 2, -dl); dq(p[0], p[1], 0.055, (ab - aa) / 2, pyaw, null, WHITE, 0.55, 0.55); };
          let a = 13.5;
          const pitchB = 6.2;
          let runStart = -1;
          for (; a + pitchB <= L - 13.5 + 1e-3; a += pitchB) {
            const inBus = bus && a + pitchB > bus[0] && a < bus[1];
            const inEntry = entry && a + pitchB > L/2 - 16 && a < L/2 + 16;
            if (inBus || inEntry) { if (runStart >= 0) { ln(runStart, a); runStart = -1; } continue; }
            if (runStart < 0) runStart = a;
            // marca transversal de plaza
            const p = sidePt(b, s, a, -dl / 2 - 0.2);
            dq(p[0], p[1], dl / 2 - 0.2, 0.05, pyaw, null, WHITE, 0.6, 0.55);
            const pc = sidePt(b, s, a + pitchB / 2, -dc);
            C.parkSpots.push({ x: pc[0], z: pc[1], yaw: pyaw, d: dist });
            if ((dist === 'centro' || dist === 'neon') && Math.round((a - 13.5) / pitchB) % 2 === 0 && free(a, 0.3)) put('meter', a, 0.5, yaw, null, 0.2);
          }
          if (runStart >= 0) { ln(runStart, a); const p = sidePt(b, s, a, -dl / 2 - 0.2); dq(p[0], p[1], dl / 2 - 0.2, 0.05, pyaw, null, WHITE, 0.6, 0.55); }
        }
        // basura y papeles en los barrios con más vida
        if (dist === 'neon' || dist === 'puerto' || dist === 'ensanche') {
          for (let k = rng.int(0, dist === 'ensanche' ? 1 : 3); k > 0; k--) { const p = sidePt(b, s, rng.range(4, L - 4), rng.range(1, 4)); const sz = rng.range(0.6, 1.3); dq(p[0], p[1], sz, sz, rng.range(0, TAU), T.decalUV(15), [1, 1, 1, 0.9], 0, 0.8, CURB); }
          if (dist === 'neon' && rng.chance(0.3)) { const a = rng.range(12, L - 12); if (free(a, 0.6)) put('bags', a, 4.0, yaw, { ad: rng.int(0, 99) }, 0.5); }
        }
        if (dist === 'centro' && rng.chance(0.5)) { const a = rng.range(16, L - 16); if (free(a, 0.9)) put('planter', a, 3.7, yaw, null, 0.8); }
      }
    }
  }

  // Farolas de los bordes exteriores (sin manzana adyacente)
  function edgeLamps() {
    for (let i = 0; i < NX; i++) {
      const L = bx1[i] - bx0[i], nl = Math.max(2, Math.round((L - 18) / 30)), pitch = (L - 18) / nl;
      for (let k = 0; k <= nl; k++) {
        const x = bx0[i] + 9 + k * pitch;
        Kit.place('lamp',x,CURB,C.Z0-.85,0,{col:hotPink,arm:2.3});
        if (!C.portExits?.some(u => Math.abs(u-x) < 6.7))
          Kit.place('lamp',x,CURB,C.Z1+.85,Math.PI,{col:neonBlue,arm:2.9});
      }
    }
    for (let j = 0; j < NZ; j++) {
      const L = bz1[j] - bz0[j], nl = Math.max(2, Math.round((L - 18) / 30)), pitch = (L - 18) / nl;
      for (let k = 0; k <= nl; k++) Kit.place('lamp', C.X1 + 0.85, CURB, bz0[j] + 9 + k * pitch, -Math.PI / 2, { col: aqua, arm: 2.3 });
    }
  }

  // ------------------------------------------------------------------ semáforos
  function trafficLights() {
    const arm = (h) => h - 0.7;
    const put = (x, z, yaw, L, mode, ph) => { Kit.place('tlight', x, CURB, z, yaw, { L: L, mode: mode, ph: ph }); };
    for (const it of C.inters) {
      if (!it.light) continue;
      const ph = it.phase / C.CYCLE;
      if (it.j < NZ) put(it.x + it.hw + 0.8, it.z + it.hd + 5.4, 0, arm(it.hw), 6, ph);                  // tráfico hacia el norte
      if (it.j > 0) put(it.x - it.hw - 0.8, it.z - it.hd - 5.4, Math.PI, arm(it.hw), 6, ph);             // hacia el sur
      if (it.i > 0) put(it.x - it.hw - 5.4, it.z + it.hd + 0.8, -Math.PI / 2, arm(it.hd), 9, ph);        // hacia el este
      if (it.i < NX) put(it.x + it.hw + 5.4, it.z - it.hd - 0.8, Math.PI / 2, arm(it.hd), 9, ph);        // hacia el oeste
    }
  }

  // ------------------------------------------------------------------ luminarias suspendidas del Barrio Neón
  function festoons() {
    const colours = [[rose,aqua], [aqua,violet], [violet,hotPink], [M.hex(0x33ffac),neonBlue], [ice,rose]];
    const palettes = { neon: [0,2,1], centro: [1,2,4], costa: [3,1], ensanche: [0,3,4], puerto: [4,1] };
    // Cada extremo se atornilla a una fachada, nunca a un árbol o farola rompible.
    function anchor(s, a, y, side) {
      for (let d = s.half + SW + .03; d < s.half + SW + 7; d += .5) {
        const c = s.c + side*d, x = s.ns ? c : a, z = s.ns ? a : c;
        if (W.blocked(x, y, z, 0, 256)) return [x,z];
      }
    }
    function strand(start, end, y, palette, pattern, phase) {
      const [ax,az] = start, [bx,bz] = end;
      const bp = W.B('prop', (ax+bx)/2, (az+bz)/2);
      const sag = 1.25 + .78*phase, n = y > 10 ? 19 : 15;
      let px = ax, py = y, pz = az;
      for (let k = 1; k <= n; k++) {
        const u = k/n, x = M.lerp(ax,bx,u), z = M.lerp(az,bz,u), h = y - 4*sag*u*(1-u);
        pset(bp, graphite, .42, .56);
        bp.cylP(px,py,pz,x,h,z,.023,.023,3,false);
        px = x; py = h; pz = z;
        if (k === n) break;
        const wave = .5 + .5*Math.cos(TAU*(u*2 + phase));
        const col = k%3 ? palette[0] : palette[1];
        const mode = 3 + ((phase*.14+u*.14)%1);
        pset(bp, col, .23, .06, 2.95, mode);
        if (pattern === 0) {
          // Prisma en punta.
          bp.cyl(x,h-.56,z,.036,.195,.33,4,false,false);
          bp.cyl(x,h-.23,z,.195,.045,.23,4,false,false);
        } else if (pattern === 1) {
          // Lámparas de papel, con casquillo oscuro.
          const r = k%2 ? .114 : .179;
          bp.cyl(x,h-2.8*r,z,r,r,2.5*r,6,true,false);
          pset(bp, graphite,.4,.68);
          bp.cyl(x,h-.3*r,z,r,r,.32*r,6,false,true);
        } else {
          // Tubos LED en dos ritmos que alternan entre vanos.
          const size = pattern === 2 ? .23 + .87*wave : (k%2 ? .38 : .68);
          bp.box(x-.061,h-size,z-.061,x+.061,h,z+.061,59);
          if (size > .5) {
            pset(bp, ice, .25, .05, 1.75, mode);
            bp.box(x-.064,h-size-.095,z-.064,x+.064,h-size,z+.064,59);
          }
        }
      }
    }
    for (const s of segs) {
      s.festoons = 0;
      const a = C.block(s.i - (s.ns ? 1 : 0), s.j - (s.ns ? 0 : 1)), b = C.block(s.i,s.j);
      if (!a || !b || !palettes[a.district] || !palettes[b.district]) continue;
      const district = a.district === 'neon' ? a.district : b.district;
      const core = district === 'neon' || district === 'centro';
      const rng = new M.RNG(G.SEED + 77 + s.id*7919);
      if (!rng.chance(core ? 1 : s.av ? .42 : .68)) continue;
      const palette = colours[rng.pick(palettes[district])], pattern = rng.int(0,3);
      const count = s.av ? 4 : core ? 7 : 5;
      for (let i=0; i<count; i++) {
        const along = M.lerp(s.a0+11, s.a1-11, i/(count-1));
        const y = (s.av ? 10.7 : 8.5) + .37*Math.cos(i*1.2);
        const left = anchor(s,along,y,-1), right = anchor(s,along + (i%2 ? -1:1)*rng.range(1,3),y,1);
        if (!left || !right) continue;
        strand(left,right,y,palette,pattern,i*.115);
        s.festoons++;
        if (i === 1 || i === count-2) {
          const x = s.ns ? s.c : along, z = s.ns ? along : s.c;
          W.addLight(x,y-1.9,z,16,palette[i===1 ? 0 : 1],.49);
        }
      }
    }
  }

  CS.run = async function (progress) {
    buildSegs();
    roads(); sidewalks(); progress(0.15); await G.yield();
    markings(); progress(0.45); await G.yield();
    furniture(); progress(0.8); await G.yield();
    edgeLamps(); trafficLights(); festoons(); progress(1);
  };
})();
