// ONECUBE — trazado de la ciudad: retícula de calles, manzanas, distritos, cruces y relieve exterior.
// Convenio: metros, Y arriba, +X este, +Z sur. La costa (océano) queda al oeste y el puerto al sur.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  const C = G.City = {};

  const AV = 11, ST = 6.5;                 // semianchos de calzada: avenida / calle
  C.SW = 4.5; C.CURB = 0.15; C.SEA = -1.0;
  C.bounds = { x0: -1450, x1: 2720, z0: -2360, z1: 1300 };
  const blockW = [92, 104, 96, 112, 100, 108, 108, 100, 112, 96, 104, 92];
  const blockD = [88, 96, 92, 104, 100, 100, 104, 92, 96, 88];
  const NS_AV = { 0: 1, 3: 1, 6: 1, 9: 1, 12: 1 }, EW_AV = { 2: 1, 5: 1, 8: 1, 10: 1 };
  const NX = C.NX = blockW.length, NZ = C.NZ = blockD.length;
  C.X0 = -708; C.Z0 = -570;

  const xs = C.xs = [], xw = C.xw = [], bx0 = C.bx0 = [], bx1 = C.bx1 = [];
  const zs = C.zs = [], zw = C.zw = [], bz0 = C.bz0 = [], bz1 = C.bz1 = [];
  (function () {
    let x = C.X0;
    for (let k = 0; k <= NX; k++) { const hw = NS_AV[k] ? AV : ST; xs.push(x + hw); xw.push(hw); x += 2 * hw; if (k < NX) { bx0.push(x); x += blockW[k]; bx1.push(x); } }
    C.X1 = x;
    let z = C.Z0;
    for (let k = 0; k <= NZ; k++) { const hw = EW_AV[k] ? AV : ST; zs.push(z + hw); zw.push(hw); z += 2 * hw; if (k < NZ) { bz0.push(z); z += blockD[k]; bz1.push(z); } }
    C.Z1 = z;
  })();

  C.NS_NAMES = ['Paseo del Mar', 'Calle Coral', 'Calle Brisa', 'Avenida del Faro', 'Calle Ámbar', 'Calle Luna', 'Avenida OneCube', 'Calle Cobre', 'Calle Jacaranda', 'Avenida Oriente', 'Calle Olivo', 'Calle Sierra', 'Ronda Este'];
  C.EW_NAMES = ['Ronda Norte', 'Calle Mirador', 'Avenida Las Lomas', 'Calle Tranvía', 'Calle Neón', 'Gran Vía', 'Calle Mercado', 'Calle Ancla', 'Avenida del Puerto', 'Calle Astillero', 'Avenida del Muelle'];
  C.DISTRICTS = {
    centro: { name: 'Centro', sub: 'Distrito financiero' }, neon: { name: 'Barrio Neón', sub: 'Ocio y vida nocturna' },
    costa: { name: 'La Costa', sub: 'Paseo marítimo' }, lomas: { name: 'Las Lomas', sub: 'Zona residencial' },
    puerto: { name: 'El Puerto', sub: 'Muelles e industria' }, ensanche: { name: 'El Ensanche', sub: 'Comercio y vivienda' },
    playa: { name: 'Playa Dorada', sub: 'Arena y mar' }, sierra: { name: 'Sierra del Sol', sub: 'Colinas' }, muelle: { name: 'Muelle del Sol', sub: 'Feria y noria' },
    lago: { name: 'Laguna Esmeralda', sub: 'Reserva natural' },
    valle: { name: 'Valle Dorado', sub: 'Campos y ranchos' },
    riscos: { name: 'Cabo Aguja', sub: 'Costa norte' }
  };
  function districtOf(i, j) {
    if (j >= 8) return 'puerto';
    if (i === 0) return 'costa';
    if (j <= 1) return 'lomas';
    if (i >= 4 && i <= 7 && j >= 3 && j <= 6) return 'centro';
    if (i >= 1 && i <= 3 && j >= 3 && j <= 6) return 'neon';
    return 'ensanche';
  }
  const SPECIAL = {
    '5,4': 'plaza', '6,4': 'torre', '8,4': 'parque', '8,5': 'parque', '3,1': 'parque', '9,2': 'gasolinera', '2,7': 'gasolinera',
    '7,7': 'parking', '1,2': 'parking', '10,6': 'parking', '4,2': 'obra', '9,6': 'policia', '10,3': 'hospital', '6,5': 'pantallas', '5,5': 'pantallas'
  };

  const blocks = C.blocks = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    blocks.push({
      i: i, j: j, x0: bx0[i], x1: bx1[i], z0: bz0[j], z1: bz1[j], cx: (bx0[i] + bx1[i]) / 2, cz: (bz0[j] + bz1[j]) / 2,
      district: districtOf(i, j), kind: SPECIAL[i + ',' + j] || 'normal', seed: G.SEED + i * 131 + j * 977, groundY: C.CURB
    });
  }
  C.block = (i, j) => (i < 0 || j < 0 || i >= NX || j >= NZ ? null : blocks[j * NX + i]);

  function idxOf(lo, hi, v) { for (let k = 0; k < lo.length; k++) { if (v < lo[k]) return -1; if (v <= hi[k]) return k; } return -1; }
  C.blockAt = function (x, z) {
    const i = idxOf(bx0, bx1, x); if (i < 0) return null;
    const j = idxOf(bz0, bz1, z); if (j < 0) return null;
    return blocks[j * NX + i];
  };
  function nearestIdx(lo, hi, v) {
    let best = 0, bd = 1e9;
    for (let k = 0; k < lo.length; k++) { const d = v < lo[k] ? lo[k] - v : (v > hi[k] ? v - hi[k] : 0); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  C.districtAt = function (x, z) {
    if (G.Campo && (z < C.Z0 - C.SW || x > C.X1 + C.SW)) return G.Campo.districtAt(x, z);
    if (x < C.X0 - 8) return (z > -60 && z < 60 && x < -716) ? 'muelle' : 'playa';
    if (z < C.Z0 - 12 || x > C.X1 + 12) return 'sierra';
    if (z > C.Z1) return 'puerto';
    return blocks[nearestIdx(bz0, bz1, z) * NX + nearestIdx(bx0, bx1, x)].district;
  };
  // Nombre de la calle más cercana (para el HUD)
  C.streetAt = function (x, z) {
    if (G.Campo && (z < C.Z0 || x > C.X1 || z > C.QUAY_Z ||
        (z > C.Z1 && G.Campo.onRoad(x,z)))) return G.Campo.streetAt(x, z);
    let bi = 0, bd = 1e9, ns = true;
    for (let k = 0; k < xs.length; k++) { const d = Math.abs(x - xs[k]) - xw[k]; if (d < bd) { bd = d; bi = k; ns = true; } }
    for (let k = 0; k < zs.length; k++) { const d = Math.abs(z - zs[k]) - zw[k]; if (d < bd) { bd = d; bi = k; ns = false; } }
    return bd < 8 ? (ns ? C.NS_NAMES[bi] : C.EW_NAMES[bi]) : '';
  };

  // ------------------------------------------------------------------ cruces y semáforos
  const CYCLE = C.CYCLE = 24;
  const inters = C.inters = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const corner = (i === 0 || i === NX) && (j === 0 || j === NZ);
    inters.push({ i: i, j: j, x: xs[i], z: zs[j], hw: xw[i], hd: zw[j], light: !corner, phase: ((i * 5 + j * 9) % CYCLE) });
  }
  C.inter = (i, j) => (i < 0 || j < 0 || i > NX || j > NZ ? null : inters[j * (NX + 1) + i]);
  // Estado del semáforo para el tráfico que circula en sentido N-S (ns=true) o E-O. 0 verde, 1 ámbar, 2 rojo
  C.lightState = function (it, ns, time) {
    if (!it.light) return 0;
    let t = (time + it.phase) % CYCLE; if (t < 0) t += CYCLE;
    if (!ns) t = (t + 12) % CYCLE;
    return t < 9 ? 0 : (t < 11.5 ? 1 : 2);
  };

  // Carriles: desplazamientos desde el eje (m). Avenida: 2 por sentido; calle: 1 por sentido.
  C.lanes = (half) => (half > 8 ? [2.45, 5.75] : [1.65]);
  C.parkOffset = (half) => (half > 8 ? 9.55 : 5.3);

  // ------------------------------------------------------------------ relieve fuera de la retícula
  const BEACH_X = C.BEACH_X = C.X0 - 8;      // borde interior de la playa (fin del paseo marítimo)
  C.SHORE_X = BEACH_X - 56.5;
  C.QUAY_Z = C.Z1 + 74;                      // borde del muelle del puerto
  C.PIER = { x0: -905, x1: BEACH_X, z0: -9, z1: 9, y: 0.15, head: { x0: -940, x1: -880, z0: -34, z1: 34 } };
  // Los accesos prolongan la calzada, sin bordillo transversal.
  C.exits = {
    north: [{ center: xs[3], half: 10 }, { center: xs[9], half: 6 }],
    east: [{ center: zs[2], half: 10 }, { center: zs[8], half: 10 }]
  };
  C.outerCurb = (exits, v) => exits.some(e => Math.abs(v - e.center) <= e.half) ? 0 : C.CURB;
  // La playa se ensancha en pequeñas puntas de arena sin desplazar el
  // paseo, el muelle ni las uniones con el puerto y la costa norte.
  C.beachOffset = function (z) {
    const a = Math.abs(z);
    const fade = M.smooth(82, 151, a) * (1 - M.smooth(450, 520, a));
    return fade * (19 + 18 * Math.sin(z * 0.018) + 9 * Math.sin(z * 0.034 + 0.9) + 3 * Math.sin(z * 0.079));
  };
  function beachH(x, z) {
    const d = (BEACH_X - x) * 56.5 / (56.5 + C.beachOffset(z));
    if (d <= 0) return C.CURB;
    if (d <= 54) return C.CURB - 1.0 * (d / 54) - 0.1 * Math.sin(d * 0.35) * (d / 54);
    return -0.85 - (d - 54) * 0.06;
  }
  C.MOLE = { x0: -812, x1: BEACH_X, z0: C.QUAY_Z - 14, z1: C.QUAY_Z };      // espigón del faro
  // Relieve natural (sin muelle ni espigón): playa, colinas, explanada del puerto y fondo marino
  function naturalY(x, z) {
    if (G.Campo && z > C.QUAY_Z && x > C.BEACH_X && x < C.X1 + C.SW) return G.Campo.height(x,z);
    if (z < C.Z0 - C.SW || x > C.X1 + C.SW) return G.Campo ? G.Campo.height(x, z) : C.CURB;
    if (x < C.X0) {
      if (x >= BEACH_X && z <= C.QUAY_Z) return C.CURB;
      const h = beachH(x, z);
      return z < C.Z1 + 6 ? h : Math.min(h, M.lerp(h, -3, M.smooth(C.Z1 + 6, C.Z1 + 40, z)));
    }
    if (z > C.Z1) return z <= C.QUAY_Z ? C.CURB : -3;
    if (z < C.Z0) return C.outerCurb(C.exits.north, x);
    if (x > C.X1) return C.outerCurb(C.exits.east, z);
    return C.CURB;
  }
  C.naturalY = naturalY;
  // Lee los mismos triángulos a-c-b y b-c-d que se dibujan en las colinas.
  // Entre vértices el ruido analítico se desvía varios metros de la superficie.
  const hills = C.hillGrids = [];
  function terrainY(x, z) {
    for (const g of hills) {
      const u = (x - g.x0) / g.dx, v = (z - g.z0) / g.dz;
      if (u < 0 || u > g.nx || v < 0 || v > g.nz) continue;
      const i = Math.min(Math.floor(u), g.nx - 1), j = Math.min(Math.floor(v), g.nz - 1);
      const a = (g.base + j * (g.nx + 1) + i) * 3 + 1, c = a + (g.nx + 1) * 3;
      const s = u - i, t = v - j, p = g.positions;
      return s + t <= 1 ? p[a] * (1 - s - t) + p[a + 3] * s + p[c] * t
        : p[c + 3] * (s + t - 1) + p[c] * (1 - s) + p[a + 3] * (1 - t);
    }
    return naturalY(x, z);
  }
  C.outerY = function (x, z) {
    const P = C.PIER, Mo = C.MOLE;
    if (z === C.QUAY_Z && x > C.BEACH_X && x < C.X1+C.SW) return C.CURB;
    if (z > C.Z1 && z < C.Z1 + 4 && C.portExits?.some(u => Math.abs(u - x) <= 5.5))
      return C.CURB * (z - C.Z1) / 4;
    // muelle de madera (sobre la playa y el mar) y espigón
    if (x < P.x1 + 0.5 && ((x > P.x0 && z > P.z0 && z < P.z1) || (x > P.head.x0 && x < P.head.x1 && z > P.head.z0 && z < P.head.z1))) return P.y;
    if (x > Mo.x0 && x < Mo.x1 + 0.5 && z > Mo.z0 && z < Mo.z1) return C.CURB;
    const deck = G.Campo?.dock;
    if (deck && z >= deck.z0 && z <= deck.z1 && Math.abs(x-deck.x) <= (z <= deck.z0+8 ? 8 : 2)) return deck.y;
    return terrainY(x, z);
  };
  C.groundY = function (x, z) {
    if (x >= C.X0 && x <= C.X1 && z >= C.Z0 && z <= C.Z1) {
      const b = C.blockAt(x, z);
      return b ? b.groundY : 0;
    }
    return C.outerY(x, z);
  };
  // ¿Está el punto sobre el agua (fuera de tierra firme)?
  C.inWater = function (x, z) { return C.groundY(x, z) < C.SEA + 0.25; };
  // Punto de acera más cercano dentro de la retícula (para reaparecer)
  C.safeSpot = function (x, z) {
    const i = nearestIdx(bx0, bx1, x), j = nearestIdx(bz0, bz1, z), b = blocks[j * NX + i];
    const px = M.clamp(x, b.x0 + 2.2, b.x1 - 2.2), pz = M.clamp(z, b.z0 + 2.2, b.z1 - 2.2);
    // empuja al anillo de acera
    const dl = px - b.x0, dr = b.x1 - px, dt = pz - b.z0, db = b.z1 - pz, m = Math.min(dl, dr, dt, db);
    if (m === dl) return { x: b.x0 + 2.2, z: pz }; if (m === dr) return { x: b.x1 - 2.2, z: pz };
    if (m === dt) return { x: px, z: b.z0 + 2.2 }; return { x: px, z: b.z1 - 2.2 };
  };
})();
