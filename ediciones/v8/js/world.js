// ONECUBE — contenedor del mundo estático: trozos (chunks) de geometría fusionada, colisiones,
// rejilla de luces (estáticas y dinámicas) y objetos rompibles.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M;
  const W = G.World = {};

  // ------------------------------------------------------------------ trozos de geometría
  const CH = 240, CX0 = -1200, CZ0 = -1080;
  W.ATTR = {
    fac: { uv: 2, aFac: 4, aFac2: 4, aFac3: 4, aTint: 3 },
    gnd: { aSurf: 4 },
    prop: { color: 3, aMat: 4 },
    sign: { uv: 2, aSign: 4 },
    dec: { uv: 2, color: 4, aDec: 2 },
    veg: { uv: 2, color: 3, aWind: 3 },
    cone: { color: 3, aCone: 2 }
  };
  const chunks = W.chunks = new Map();
  W.meshes = [];
  function chunkAt(x, z) {
    const cx = Math.floor((x - CX0) / CH), cz = Math.floor((z - CZ0) / CH), key = cx * 1000 + cz;
    let c = chunks.get(key);
    if (!c) { c = { key: key, cx: cx, cz: cz, b: {}, mesh: {} }; chunks.set(key, c); }
    return c;
  }
  // Constructor de geometría del tipo dado para el trozo que contiene (x,z)
  W.B = function (kind, x, z) {
    const c = chunkAt(x, z);
    let b = c.b[kind];
    if (!b) { b = c.b[kind] = new G.Geo.Builder(W.ATTR[kind], 4096); b.chunk = c; b.kind = kind; }
    return b;
  };
  W.newBuilder = (kind, cap) => new G.Geo.Builder(W.ATTR[kind], cap || 1024);

  // ------------------------------------------------------------------ colisiones (rejilla espacial)
  const CS = 16, GX0 = -1488, GZ0 = -2400, GNX = 268, GNZ = 236;
  const grid = new Array(GNX * GNZ);
  const cols = W.colliders = [];
  function gridInsert(c, x0, z0, x1, z1) {
    const ix0 = M.clamp(Math.floor((x0 - GX0) / CS), 0, GNX - 1), ix1 = M.clamp(Math.floor((x1 - GX0) / CS), 0, GNX - 1);
    const iz0 = M.clamp(Math.floor((z0 - GZ0) / CS), 0, GNZ - 1), iz1 = M.clamp(Math.floor((z1 - GZ0) / CS), 0, GNZ - 1);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const k = iz * GNX + ix; (grid[k] || (grid[k] = [])).push(c);
    }
  }
  // Caja alineada a ejes. flags: 1 = sólo bloquea vehículos, 2 = no bloquea la cámara, 4 = sólo peatones
  W.addBox = function (x0, z0, x1, z1, y0, y1, flags) {
    if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
    if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
    const c = { t: 0, x0: x0, z0: z0, x1: x1, z1: z1, y0: y0 || 0, y1: y1 === undefined ? 100 : y1, f: flags || 0, dead: false, br: null, id: cols.length };
    cols.push(c); gridInsert(c, x0, z0, x1, z1);
    return c;
  };
  W.addOBox = function (cx, cz, hx, hz, yaw, y0, y1, flags) {
    if (!yaw) return W.addBox(cx - hx, cz - hz, cx + hx, cz + hz, y0, y1, flags);
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const ex = Math.abs(co * hx) + Math.abs(si * hz), ez = Math.abs(si * hx) + Math.abs(co * hz);
    const c = { t: 2, cx: cx, cz: cz, hx: hx, hz: hz, co: co, si: si, y0: y0 || 0, y1: y1 === undefined ? 100 : y1, f: flags || 0, dead: false, br: null, id: cols.length };
    cols.push(c); gridInsert(c, cx - ex, cz - ez, cx + ex, cz + ez);
    return c;
  };
  W.addCircle = function (cx, cz, r, y0, y1, flags) {
    const c = { t: 1, cx: cx, cz: cz, r: r, y0: y0 || 0, y1: y1 === undefined ? 100 : y1, f: flags || 0, dead: false, br: null, id: cols.length };
    cols.push(c); gridInsert(c, cx - r, cz - r, cx + r, cz + r);
    return c;
  };

  let stamp = 0;
  // Candidatos únicos para el rectángulo de un vehículo, incluidos objetos delgados.
  W.nearVehicle = function (x, z, rx, rz, out) {
    const ix0 = Math.max(0, Math.floor((x - rx - GX0) / CS)), ix1 = Math.min(GNX - 1, Math.floor((x + rx - GX0) / CS));
    const iz0 = Math.max(0, Math.floor((z - rz - GZ0) / CS)), iz1 = Math.min(GNZ - 1, Math.floor((z + rz - GZ0) / CS));
    stamp++;
    out.length = 0;
    for (let j = iz0; j <= iz1; j++) for (let i = ix0; i <= ix1; i++) {
      const cell = grid[j * GNX + i];
      if (!cell) continue;
      for (const c of cell) {
        if (c.dead || (c.f & 4) || c.st === stamp) continue;
        c.st = stamp;
        out.push(c);
      }
    }
  };
  const hit = W.hit = { n: 0, x: 0, z: 0, nx: 0, nz: 0, col: null, depth: 0 };
  // Resuelve un círculo contra el mundo. mask: bits de flags que se IGNORAN. Devuelve W.hit (n = nº de contactos)
  W.resolve = function (x, z, r, fy0, fy1, mask, stepTol) {
    hit.n = 0; hit.col = null; hit.nx = 0; hit.nz = 0; hit.depth = 0;
    stamp++;
    stepTol = stepTol || 0;
    const ix0 = M.clamp(Math.floor((x - r - GX0) / CS), 0, GNX - 1), ix1 = M.clamp(Math.floor((x + r - GX0) / CS), 0, GNX - 1);
    const iz0 = M.clamp(Math.floor((z - r - GZ0) / CS), 0, GNZ - 1), iz1 = M.clamp(Math.floor((z + r - GZ0) / CS), 0, GNZ - 1);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const cell = grid[iz * GNX + ix];
      if (!cell) continue;
      for (let i = 0; i < cell.length; i++) {
        const c = cell[i];
        if (c.dead || c.st === stamp) continue;
        c.st = stamp;
        if (c.f & mask) continue;
        if (fy0 >= c.y1 - stepTol || fy1 <= c.y0) continue;
        let px, pz, d2, nx, nz, pen;
        if (c.t === 0) {
          px = x < c.x0 ? c.x0 : (x > c.x1 ? c.x1 : x); pz = z < c.z0 ? c.z0 : (z > c.z1 ? c.z1 : z);
          const dx = x - px, dz = z - pz; d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; pen = r - d; }
          else {
            const a = x - c.x0, b = c.x1 - x, e = z - c.z0, f = c.z1 - z, m = Math.min(a, b, e, f);
            if (m === a) { nx = -1; nz = 0; pen = a + r; } else if (m === b) { nx = 1; nz = 0; pen = b + r; } else if (m === e) { nx = 0; nz = -1; pen = e + r; } else { nx = 0; nz = 1; pen = f + r; }
          }
        } else if (c.t === 1) {
          const dx = x - c.cx, dz = z - c.cz; d2 = dx * dx + dz * dz; const rr = r + c.r;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 1e-4; nx = dx / d; nz = dz / d; pen = rr - d;
        } else {
          const rx = x - c.cx, rz = z - c.cz;
          const lx = rx * c.co - rz * c.si, lz = rx * c.si + rz * c.co;
          const qx = lx < -c.hx ? -c.hx : (lx > c.hx ? c.hx : lx), qz = lz < -c.hz ? -c.hz : (lz > c.hz ? c.hz : lz);
          const dx = lx - qx, dz = lz - qz; d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          let lnx, lnz;
          if (d2 > 1e-8) { const d = Math.sqrt(d2); lnx = dx / d; lnz = dz / d; pen = r - d; }
          else {
            const a = lx + c.hx, b = c.hx - lx, e = lz + c.hz, f = c.hz - lz, m = Math.min(a, b, e, f);
            if (m === a) { lnx = -1; lnz = 0; pen = a + r; } else if (m === b) { lnx = 1; lnz = 0; pen = b + r; } else if (m === e) { lnx = 0; lnz = -1; pen = e + r; } else { lnx = 0; lnz = 1; pen = f + r; }
          }
          nx = lnx * c.co + lnz * c.si; nz = -lnx * c.si + lnz * c.co;
        }
        x += nx * pen; z += nz * pen;
        hit.n++; hit.nx = nx; hit.nz = nz; hit.col = c; if (pen > hit.depth) hit.depth = pen;
      }
    }
    hit.x = x; hit.z = z;
    return hit;
  };
  function inside(c, x, z, pad) {
    if (c.t === 0) return x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad;
    if (c.t === 1) { const dx = x - c.cx, dz = z - c.cz, rr = c.r + pad; return dx * dx + dz * dz < rr * rr; }
    const rx = x - c.cx, rz = z - c.cz, lx = rx * c.co - rz * c.si, lz = rx * c.si + rz * c.co;
    return Math.abs(lx) < c.hx + pad && Math.abs(lz) < c.hz + pad;
  }
  // Altura de apoyo más alta (techo de colisionador) bajo el punto, sin superar feetY + maxStep
  W.supportY = function (x, z, pad, feetY, maxStep) {
    const ix = Math.floor((x - GX0) / CS), iz = Math.floor((z - GZ0) / CS);
    let best = -1e9;
    if (ix < 0 || iz < 0 || ix >= GNX || iz >= GNZ) return best;
    const cell = grid[iz * GNX + ix];
    if (!cell) return best;
    for (let i = 0; i < cell.length; i++) {
      const c = cell[i];
      if (c.dead || (c.f & 1) || c.y1 > feetY + maxStep || c.y1 <= best) continue;
      if (inside(c, x, z, pad)) best = c.y1;
    }
    return best;
  };
  // ¿Hay algo sólido en el punto? (cámara, apariciones, línea de visión)
  W.blocked = function (x, y, z, pad, mask) {
    const ix = Math.floor((x - GX0) / CS), iz = Math.floor((z - GZ0) / CS);
    if (ix < 0 || iz < 0 || ix >= GNX || iz >= GNZ) return false;
    const cell = grid[iz * GNX + ix];
    if (!cell) return false;
    for (let i = 0; i < cell.length; i++) {
      const c = cell[i];
      if (c.dead || (c.f & mask) || y < c.y0 - pad || y > c.y1 + pad) continue;
      if ((mask & 256) && (c.br || (c.t === 1 && c.r < 0.9))) continue;      // cámara: ignora postes, troncos y mobiliario rompible
      if (inside(c, x, z, pad)) return true;
    }
    return false;
  };
  // Distancia libre a lo largo de un segmento (muestreo); devuelve la fracción 0..1 hasta el primer obstáculo
  W.sweep = function (ax, ay, az, bx, by, bz, pad, mask, steps) {
    steps = steps || 14;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (W.blocked(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, pad, mask)) return (i - 1) / steps;
    }
    return 1;
  };
  W.heightAt = function (x, z) { return G.City ? G.City.groundY(x, z) : 0; };

  // ------------------------------------------------------------------ rejilla de luces
  const LG = W.LG = { x0: -1500, z0: -2400, cell: 20, nx: 214, nz: 188, K: 12, KD: 6 };
  // Solo las luces dinámicas próximas a la cámara se transfieren en cada fotograma.
  const DYN = 40;
  let dx0 = 0, dz0 = 0;
  const lights = W.lights = [];
  // Luz estática: posición, radio, color lineal [r,g,b] (ya multiplicado por su intensidad relativa)
  W.addLight = function (x, y, z, r, col, k) {
    k = k === undefined ? 1 : k;
    const l = { x: x, y: y, z: z, r: r, c: [col[0] * k, col[1] * k, col[2] * k], dead: false, id: lights.length };
    lights.push(l);
    return l;
  };
  let lgPos, lgCol, lgCells, dPos, dCol, dCount, dTouched, dN = 0;
  function writeCell(ci) {
    const K = LG.K, list = lgCells[ci], cx = ci % LG.nx, cz = Math.floor(ci / LG.nx), row = cz * LG.nx * K * 4 + cx * K * 4;
    let n = 0;
    if (list) for (let i = 0; i < list.length && n < K; i++) {
      const l = list[i].l; if (l.dead) continue;
      const o = row + n * 4;
      lgPos[o] = l.x; lgPos[o + 1] = l.y; lgPos[o + 2] = l.z; lgPos[o + 3] = l.r;
      lgCol[o] = l.c[0]; lgCol[o + 1] = l.c[1]; lgCol[o + 2] = l.c[2]; lgCol[o + 3] = 1;
      n++;
    }
    for (; n < K; n++) { const o = row + n * 4; lgPos[o + 3] = 0; }
  }
  function buildLightGrid() {
    const K = LG.K = G.Q.lgK, n = LG.nx * LG.nz;
    lgPos = new Float32Array(n * K * 4); lgCol = new Float32Array(n * K * 4); lgCells = new Array(n);
    for (const l of lights) {
      const ix0 = M.clamp(Math.floor((l.x - l.r - LG.x0) / LG.cell), 0, LG.nx - 1), ix1 = M.clamp(Math.floor((l.x + l.r - LG.x0) / LG.cell), 0, LG.nx - 1);
      const iz0 = M.clamp(Math.floor((l.z - l.r - LG.z0) / LG.cell), 0, LG.nz - 1), iz1 = M.clamp(Math.floor((l.z + l.r - LG.z0) / LG.cell), 0, LG.nz - 1);
      const lum = l.c[0] + l.c[1] + l.c[2];
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
        const ccx = LG.x0 + (ix + 0.5) * LG.cell, ccz = LG.z0 + (iz + 0.5) * LG.cell;
        // distancia del centro de la celda a la luz (recortada a la celda)
        const dx = Math.max(Math.abs(l.x - ccx) - LG.cell * 0.5, 0), dz = Math.max(Math.abs(l.z - ccz) - LG.cell * 0.5, 0);
        const d2 = dx * dx + dz * dz;
        if (d2 >= l.r * l.r) continue;
        const cd2 = (l.x - ccx) * (l.x - ccx) + (l.z - ccz) * (l.z - ccz) + l.y * l.y * 0.3;
        const wgt = lum * (1 - d2 / (l.r * l.r)) / (1 + cd2 * 0.05);
        const ci = iz * LG.nx + ix; (lgCells[ci] || (lgCells[ci] = [])).push({ l: l, w: wgt });
      }
    }
    let over = 0;
    for (let ci = 0; ci < n; ci++) {
      const list = lgCells[ci];
      if (list) { list.sort((a, b) => b.w - a.w); if (list.length > K) over++; }
      writeCell(ci);
    }
    const mk = (arr, w, h = LG.nz) => {
      const t = new THREE.DataTexture(arr, w, h, THREE.RGBAFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
      return t;
    };
    W.lgPosTex = mk(lgPos, LG.nx * K); W.lgColTex = mk(lgCol, LG.nx * K);
    const KD = LG.KD, dn = DYN * DYN;
    dPos = new Float32Array(dn * KD * 4); dCol = new Float32Array(dn * KD * 4); dCount = new Uint8Array(dn); dTouched = new Int32Array(dn);
    W.dPosTex = mk(dPos, DYN * KD, DYN); W.dColTex = mk(dCol, DYN * KD, DYN);
    const u = G.uni;
    u.uLGPos.value = W.lgPosTex; u.uLGCol.value = W.lgColTex; u.uLGDPos.value = W.dPosTex; u.uLGDCol.value = W.dColTex;
    u.uLGParams.value.set(LG.x0, LG.z0, LG.cell, 0);
    u.uLGDims.value.set(LG.nx, LG.nz);
    W.lightOverflow = over;
  }
  W.killLight = function (l) {
    if (!l || l.dead) return;
    l.dead = true;
    const ix0 = M.clamp(Math.floor((l.x - l.r - LG.x0) / LG.cell), 0, LG.nx - 1), ix1 = M.clamp(Math.floor((l.x + l.r - LG.x0) / LG.cell), 0, LG.nx - 1);
    const iz0 = M.clamp(Math.floor((l.z - l.r - LG.z0) / LG.cell), 0, LG.nz - 1), iz1 = M.clamp(Math.floor((l.z + l.r - LG.z0) / LG.cell), 0, LG.nz - 1);
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) writeCell(iz * LG.nx + ix);
    W.lgPosTex.needsUpdate = true; W.lgColTex.needsUpdate = true;
  };
  // Luces dinámicas: se reconstruyen cada fotograma (faros, sirenas, pulso...)
  let dDirty = false;
  W.dynBegin = function () {
    const eye = G.Render.camera.position;
    dx0 = Math.floor((eye.x - LG.x0) / LG.cell) - DYN / 2;
    dz0 = Math.floor((eye.z - LG.z0) / LG.cell) - DYN / 2;
    G.uni.uDynCells.value.set(dx0, dz0, DYN);
    for (let i = 0; i < dN; i++) { const ci = dTouched[i]; dCount[ci] = 0; dPos[ci * LG.KD * 4 + 3] = 0; }
    if (dN > 0) dDirty = true;
    dN = 0;
  };
  W.dynLight = function (x, y, z, r, cr, cg, cb) {
    const KD = LG.KD;
    const ix0 = Math.floor((x - r - LG.x0) / LG.cell), ix1 = Math.floor((x + r - LG.x0) / LG.cell);
    const iz0 = Math.floor((z - r - LG.z0) / LG.cell), iz1 = Math.floor((z + r - LG.z0) / LG.cell);
    if (ix1 < dx0 || iz1 < dz0 || ix0 >= dx0 + DYN || iz0 >= dz0 + DYN) return;
    for (let iz = Math.max(iz0, dz0); iz <= Math.min(iz1, dz0 + DYN - 1); iz++) for (let ix = Math.max(ix0, dx0); ix <= Math.min(ix1, dx0 + DYN - 1); ix++) {
      const ci = (iz - dz0) * DYN + ix - dx0, n = dCount[ci];
      if (n >= KD) continue;
      if (n === 0) dTouched[dN++] = ci;
      const o = (ci * KD + n) * 4;
      dPos[o] = x; dPos[o + 1] = y; dPos[o + 2] = z; dPos[o + 3] = r;
      dCol[o] = cr; dCol[o + 1] = cg; dCol[o + 2] = cb; dCol[o + 3] = 1;
      dCount[ci] = n + 1;
      if (n + 1 < KD) dPos[o + 7] = 0;
    }
  };
  W.dynEnd = function () {
    if (dN > 0 || dDirty) { W.dPosTex.needsUpdate = true; W.dColTex.needsUpdate = true; dDirty = false; }
  };

  // ------------------------------------------------------------------ objetos rompibles
  // Un rompible agrupa: su colisionador, los rangos de vértices que lo dibujan y (opcional) su luz.
  const breakables = W.breakables = [];
  W.addBreakable = function (kind, x, z, yaw, col, ranges, light, extra) {
    const br = { kind: kind, x: x, z: z, yaw: yaw || 0, col: col, ranges: ranges, light: light || null, broken: false, extra: extra || null };
    if (col) col.br = br;
    breakables.push(br);
    return br;
  };
  // Solo los objetos en movimiento necesitan una copia temporal de sus vértices.
  // Una vez en reposo quedan en la malla fusionada, sin otra llamada de dibujo.
  const moving = new Set();
  function changed(attr, v0, v1) {
    attr.addUpdateRange(v0 * attr.itemSize, (v1 - v0) * attr.itemSize);
    attr.needsUpdate = true;
  }
  function motion(br, vx, vz) {
    if (!br.motion) {
      const parts = [];
      for (const { b, v0, v1 } of br.ranges) {
        const mesh = b.chunk.mesh[b.kind];
        if (!mesh) continue;
        const a = mesh.geometry.attributes;
        parts.push({ a, v0, v1, pos: a.position.array.slice(v0 * 3, v1 * 3), nrm: a.normal.array.slice(v0 * 3, v1 * 3) });
      }
      br.motion = { parts, angle: 0, w: 0, age: 0 };
      moving.add(br);
    }
    const d = br.motion, speed = Math.hypot(vx, vz);
    d.dx = speed ? vx / speed : 0;
    d.dz = speed ? vz / speed : 1;
    d.age = 0;
    return d;
  }

  const axis = new THREE.Vector3(), tilt = new THREE.Matrix4(), turn = new THREE.Matrix4();
  function pose(br, d) {
    const ex = br.extra;
    tilt.makeRotationAxis(axis.set(d.dz, 0, -d.dx), d.angle);
    // Los brazos de las farolas y los semáforos se apoyan de costado.
    if (d.twist) tilt.multiply(turn.makeRotationY(d.twist * M.smooth(0, d.stop, d.angle)));
    const m = tilt.elements, y = ex.y + (br.broken ? d.lift * Math.sin(d.angle) : 0);
    for (const { a, pos, nrm, v0, v1 } of d.parts) {
      if (br.broken && a.aCone) continue;
      const p = a.position.array, n = a.normal.array;
      for (let j = 0, k = v0 * 3; j < pos.length; j += 3, k += 3) {
        const x = pos[j] - br.x, h = pos[j + 1] - ex.y, z = pos[j + 2] - br.z;
        p[k] = br.x + m[0] * x + m[4] * h + m[8] * z;
        p[k + 1] = y + m[1] * x + m[5] * h + m[9] * z;
        p[k + 2] = br.z + m[2] * x + m[6] * h + m[10] * z;
        const nx = nrm[j], ny = nrm[j + 1], nz = nrm[j + 2];
        n[k] = m[0] * nx + m[4] * ny + m[8] * nz;
        n[k + 1] = m[1] * nx + m[5] * ny + m[9] * nz;
        n[k + 2] = m[2] * nx + m[6] * ny + m[10] * nz;
      }
      changed(a.position, v0, v1);
      changed(a.normal, v0, v1);
    }
  }

  // Las palmeras tienen un tronco curvado, tanto en la malla como en el apoyo.
  const contact = new THREE.Vector3();
  function shaftPoint(br, d, u, sin, cos) {
    const ex = br.extra, x = (ex.leanX || 0) * u * u, z = (ex.leanZ || 0) * u * u;
    const f = x * d.dx + z * d.dz, dist = ex.h * u * sin + f * (cos - 1);
    const y = ex.y + (d.lift - f) * sin + ex.h * u * cos;
    return contact.set(br.x + x + d.dx * dist, y, br.z + z + d.dz * dist);
  }

  // Busca el primer apoyo del tronco o la copa sobre un edificio o el relieve.
  // El giro se mide desde la vertical. Puede superar los 90° al caer cuesta abajo.
  function restAngle(br, d) {
    const ex = br.extra;
    function touches(angle) {
      const sin = Math.sin(angle), cos = Math.cos(angle);
      for (let i = 6; i > 0; --i) {
        const { x, y, z } = shaftPoint(br, d, i / 6, sin, cos);
        const crown = br.kind === 'cypress' ? i === 4 : i === 6;
        const r = crown && ex.crown ? ex.crown : d.radius;
        if (y - r <= W.heightAt(x, z) || W.blocked(x, y, z, d.radius, 256 | 2)) return true;
      }
      return false;
    }
    let a = 0.08, b = 2.6;
    for (let i = 0; i < 10; i++) {
      const mid = (a + b) / 2;
      if (touches(mid)) b = mid; else a = mid;
    }
    return (a + b) / 2;
  }

  // Sustituye el obstáculo vertical por tramos cortos a la altura real del poste.
  function fallenCollider(br, d) {
    const ex = br.extra, sin = Math.sin(d.angle), cos = Math.cos(d.angle);
    const length = ex.h * sin, yaw = Math.atan2(d.dx, d.dz);
    const steps = Math.max(1, Math.ceil(length / 1.5));
    for (let i = 0; i < steps; i++) {
      const { x, y, z } = shaftPoint(br, d, (i + 0.5) / steps, sin, cos), gy = W.heightAt(x, z);
      const r = d.radius, span = Math.abs(ex.h * cos) / (2 * steps);
      const bottom = y - r - span;
      let top = y + r + span;
      if (bottom > gy + 3 || top < gy) continue;
      // Los postes tendidos se pueden franquear incluso de la acera a la calzada.
      if (!ex.crown && y < gy + 0.32) top = Math.min(top, gy + 0.25);
      const c = W.addOBox(x, z, r, length / (2 * steps), yaw, bottom, top, 2);
      c.fallen = true;
    }
  }

  // La energía que deforma el anclaje depende de la velocidad normal al contacto.
  W.hitProp = function (br, vx, vz, closingSpeed, vehicleMass = 1.25) {
    if (!br || br.broken || closingSpeed < 0.45) return false;
    const ex = br.extra || { mass: 1 }, load = closingSpeed * Math.sqrt(vehicleMass / 1.25);
    const strength = ex.strength || (1.1 + 2.5 * ex.mass);
    if (load >= strength) return W.breakProp(br, vx, vz, closingSpeed);
    if (ex.topple && (!br.motion || br.motion.age > 0.16)) {
      const d = motion(br, vx, vz);
      d.w = (ex.crown ? 1.3 : 0.95) * load / strength;
    }
    return false;
  };

  W.breakProp = function (br, vx, vz, power) {
    if (!br || br.broken) return false;
    br.broken = true;
    if (br.col) br.col.dead = true;
    if (br.extra && br.extra.topple) {
      const d = motion(br, vx, vz), ex = br.extra;
      d.w = Math.min(4.8, 0.6 + (power || 1) * (ex.crown ? 0.065 : 0.12));
      d.radius = ex.crown ? br.col.r * 0.8 : Math.min(0.105, br.col.r || 0.1);
      d.lift = d.radius + Math.max(0, W.heightAt(br.x, br.z) - ex.y);
      d.stop = restAngle(br, d);
      if (!ex.crown) {
        const arm = br.yaw + (br.kind === 'lamp' ? Math.PI / 2 : 0);
        d.twist = M.angDiff(arm, Math.atan2(d.dx, d.dz));
        if (Math.abs(d.twist) > Math.PI / 2) d.twist -= Math.sign(d.twist) * Math.PI;
      }
      for (const { a, v0, v1 } of d.parts) {
        const attr = a.aCone || a.aMat || a.aSign;
        if (!attr) continue;
        for (let i = v0; i < v1; i++) attr.array[i * attr.itemSize + (a.aCone ? 1 : 2)] = 0;
        changed(attr, v0, v1);
      }
    } else {
      // Los objetos sueltos pasan al simulador de escombros de FX.
      for (const { b, v0, v1 } of br.ranges) {
        const mesh = b.chunk.mesh[b.kind];
        if (!mesh) continue;
        const pa = mesh.geometry.attributes.position;
        pa.array.fill(0, v0 * 3, v1 * 3);
        changed(pa, v0, v1);
      }
    }
    if (br.light) W.killLight(br.light);
    G.emit('propBroken', br, vx || 0, vz || 0, power || 1);
    return true;
  };

  W.updateProps = function (dt) {
    if (dt <= 0 || !moving.size) return;
    for (const br of moving) {
      const d = br.motion, ex = br.extra;
      d.age += dt;
      let rest = false;
      const n = Math.ceil(dt * 90), h = dt / n;
      for (let i = 0; i < n && !rest; i++) {
        if (br.broken) {
          // Péndulo de una barra anclada por la base.
          d.w += 14.715 / ex.h * Math.sin(d.angle) * h;
          d.angle += d.w * h;
          if (d.angle >= d.stop) {
            d.angle = d.stop;
            if (!d.landed) {
              const tip = shaftPoint(br, d, 1, Math.sin(d.angle), Math.cos(d.angle));
              G.emit('propLanded', br, tip.x, tip.z);
              d.landed = true;
            }
            // Limita el rebote incluso si una fachada detuvo la caída cerca de la vertical.
            const bounce = Math.min(d.stop * 0.4, 0.075);
            const limit = Math.sqrt(29.43 / ex.h * (Math.cos(d.stop - bounce) - Math.cos(d.stop)));
            d.w = -Math.min(limit, d.w * (ex.crown ? 0.1 : 0.2));
            rest = Math.abs(d.w) < 0.13;
          }
        } else {
          const freq = ex.crown ? 7 : 13;
          d.w -= (freq * freq * d.angle + 5.5 * d.w) * h;
          d.angle += d.w * h;
          rest = Math.abs(d.angle) < 0.001 && Math.abs(d.w) < 0.008;
          if (rest) d.angle = 0;
        }
      }
      pose(br, d);
      if (rest) {
        if (br.broken) fallenCollider(br, d);
        moving.delete(br);
        br.motion = null;
      }
    }
  };

  // ------------------------------------------------------------------ finalización: crea las mallas
  W.finalize = function (scene) {
    const S = G.Shaders.mats, L = G.L;
    const cfg = {
      fac: { mat: S.facade, cast: true, recv: true, layer: L.WORLD },
      gnd: { mat: S.ground, cast: false, recv: true, layer: L.NOMIRROR },
      prop: { mat: S.props, cast: true, recv: true, layer: L.WORLD },
      sign: { mat: S.sign, cast: false, recv: false, layer: L.WORLD },
      dec: { mat: S.decal, cast: false, recv: true, layer: L.NOREFL, order: 2 },
      veg: { mat: S.veg, cast: true, recv: true, layer: L.WORLD, depth: S.vegDepth },
      cone: { mat: S.cone, cast: false, recv: false, layer: L.NOREFL, order: 6 }
    };
    let verts = 0, tris = 0, count = 0;
    chunks.forEach((c) => {
      for (const kind in c.b) {
        const b = c.b[kind];
        const geo = b.toGeometry();
        if (!geo) continue;
        const k = cfg[kind];
        const m = new THREE.Mesh(geo, k.mat);
        m.matrixAutoUpdate = false;
        m.castShadow = k.cast; m.receiveShadow = k.recv;
        m.layers.set(k.layer);
        if (k.order) m.renderOrder = k.order;
        if (k.depth) m.customDepthMaterial = k.depth;
        m.name = kind + ':' + c.key;
        scene.add(m);
        c.mesh[kind] = m;
        W.meshes.push(m);
        verts += b.n; tris += b.ni / 3; count++;
        // libera los arrays de construcción (la geometría ya tiene su copia)
        b.pos = b.nrm = b.idx = null; b.arr = null;
      }
    });
    buildLightGrid();
    W.stats = { verts: verts, tris: tris, meshes: count, colliders: cols.length, lights: lights.length };
    return W.stats;
  };
})();
