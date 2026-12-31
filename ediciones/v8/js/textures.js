// ONECUBE — texturas 100 % procedurales (canvas + arrays tipados). No se carga ninguna imagen externa.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M;
  const T = G.Tex = {};

  const BS = 1024, BM = BS - 1;       // tamaño de los campos de ruido base
  let nLow, nMid, nHigh, nWhite;      // Float32Array(BS*BS) en 0..1
  const at = (f, x, y) => f[((y & BM) << 10) | (x & BM)];
  const lerp = M.lerp, smooth = M.smooth;

  // Campo de ruido fbm repetible (retículo aleatorio + interpolación suave), rápido.
  function noiseField(size, freq, oct, seed, gain) {
    const out = new Float32Array(size * size);
    const rng = new M.RNG(seed);
    let amp = 1, norm = 0;
    for (let o = 0; o < oct; o++) {
      const f = freq << o;
      if (f > size) break;
      const lat = new Float32Array(f * f);
      for (let i = 0; i < lat.length; i++) lat[i] = rng.next();
      const cell = size / f;
      for (let y = 0; y < size; y++) {
        const gy = y / cell, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy), y1 = (y0 + 1) % f;
        const r0 = y0 * f, r1 = y1 * f, row = y * size;
        for (let x = 0; x < size; x++) {
          const gx = x / cell, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % f;
          const a = lat[r0 + x0], b = lat[r0 + x1], c = lat[r1 + x0], d = lat[r1 + x1];
          out[row + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
        }
      }
      norm += amp; amp *= gain;
    }
    for (let i = 0; i < out.length; i++) out[i] /= norm;
    return out;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  // ---------------------------------------------------------------- utilidades de textura
  function dataTex(data, w, h, opts) {
    opts = opts || {};
    const t = new THREE.DataTexture(data, w, h, opts.format || THREE.RGBAFormat, opts.type || THREE.UnsignedByteType);
    t.wrapS = t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.magFilter = opts.nearest ? THREE.NearestFilter : THREE.LinearFilter;
    t.minFilter = opts.nearest ? THREE.NearestFilter : (opts.noMips ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter);
    t.generateMipmaps = !opts.nearest && !opts.noMips;
    if (opts.srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = opts.aniso || 1;
    t.needsUpdate = true;
    return t;
  }
  function canvasTex(canvas, opts) {
    opts = opts || {};
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = opts.aniso || 4;
    t.needsUpdate = true;
    return t;
  }
  function arrayTex(data, size, depth, srgb, aniso) {
    const t = new THREE.DataArrayTexture(data, size, size, depth);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso || 1;
    t.needsUpdate = true;
    return t;
  }

  // Construye un array de capas: albedo (sRGB) + normal/rugosidad/altura.
  // defs: [{ fn(x,y,o), nrm }]  — fn escribe o.r,o.g,o.b (sRGB 0..1), o.h (altura 0..1), o.ro (rugosidad 0..1)
  function buildArray(defs, size) {
    const n = defs.length, px = size * size;
    const A = new Uint8Array(px * 4 * n), N = new Uint8Array(px * 4 * n);
    const hgt = new Float32Array(px), rgh = new Float32Array(px);
    const o = { r: 0, g: 0, b: 0, h: 0.5, ro: 0.8 };
    const step = BS / size, mask = size - 1;
    for (let li = 0; li < n; li++) {
      const off = li * px * 4, fn = defs[li].fn;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          o.h = 0.5; o.ro = 0.8;
          fn(x * step, y * step, o);
          const i = y * size + x, j = off + i * 4;
          A[j] = o.r <= 0 ? 0 : (o.r >= 1 ? 255 : o.r * 255);
          A[j + 1] = o.g <= 0 ? 0 : (o.g >= 1 ? 255 : o.g * 255);
          A[j + 2] = o.b <= 0 ? 0 : (o.b >= 1 ? 255 : o.b * 255);
          A[j + 3] = 255;
          hgt[i] = o.h; rgh[i] = o.ro;
        }
      }
      const k = (defs[li].nrm || 2.0) * (size / BS) * 4.0;
      for (let y = 0; y < size; y++) {
        const yu = ((y - 1) & mask) * size, yd = ((y + 1) & mask) * size, yr = y * size;
        for (let x = 0; x < size; x++) {
          const i = yr + x, j = off + i * 4;
          let nx = (hgt[yr + ((x - 1) & mask)] - hgt[yr + ((x + 1) & mask)]) * k;
          let ny = (hgt[yu + x] - hgt[yd + x]) * k;
          const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
          nx *= l; ny *= l;
          N[j] = Math.round((nx * 0.5 + 0.5) * 255);
          N[j + 1] = Math.round((ny * 0.5 + 0.5) * 255);
          N[j + 2] = Math.round(M.sat(rgh[i]) * 255);
          N[j + 3] = Math.round(M.sat(hgt[i]) * 255);
        }
      }
    }
    return { A, N };
  }

  // ---------------------------------------------------------------- capas de SUELO
  // Índices (deben coincidir con shaders.js): 0 asfalto, 1 asfalto gastado, 2 acera, 3 adoquín, 4 césped,
  // 5 arena, 6 tierra/grava, 7 madera, 8 hormigón, 9 losa pulida
  T.GROUND_TILE = [6, 8, 3, 2, 4, 5, 4, 2, 6, 2.4];

  function groundDefs() {
    const asphalt = (worn) => (x, y, o) => {
      const lo = at(nLow, x, y), mid = at(nMid, x + 311, y + 97), hi = at(nHigh, x, y), w = at(nWhite, x, y);
      let v = (worn ? 0.36 : 0.29) + (mid - 0.5) * 0.10 + (lo - 0.5) * (worn ? 0.12 : 0.07) + (hi - 0.5) * 0.09;
      let h = 0.5 + (hi - 0.5) * 0.55, ro = 0.9;
      if (w > 0.94) { const k = (w - 0.94) / 0.06; v += 0.06 + 0.15 * k; h += 0.22; ro = 0.72; }
      else if (w < 0.07) { v -= 0.06; h -= 0.2; }
      const c1 = Math.abs(at(nMid, x * 2 + 50, y * 2 + 900) - 0.5), m1 = at(nLow, x + 600, y + 200);
      if (m1 > (worn ? 0.44 : 0.54)) {
        const cr = 1 - smooth(0.0, 0.011, c1);
        if (cr > 0) { v -= 0.17 * cr; h -= 0.7 * cr; ro = lerp(ro, 0.55, cr); }
      }
      if (worn) {
        // parches rectangulares de asfalto nuevo y juntas de alquitrán
        const cx = Math.floor(x / 256), cy = Math.floor(y / 256), r = M.ihash(cx, cy, 77);
        if (r > 0.55) {
          const fx = (x % 256) / 256, fy = (y % 256) / 256;
          const x0 = 0.12 + M.ihash(cx, cy, 78) * 0.2, x1 = 0.6 + M.ihash(cx, cy, 79) * 0.3;
          const y0 = 0.15 + M.ihash(cx, cy, 80) * 0.2, y1 = 0.55 + M.ihash(cx, cy, 81) * 0.35;
          if (fx > x0 && fx < x1 && fy > y0 && fy < y1) {
            v = v * 0.78 - 0.02; ro = 0.82;
            const e = Math.min(fx - x0, x1 - fx, fy - y0, y1 - fy);
            if (e < 0.012) { v -= 0.1; ro = 0.35; h -= 0.1; }
          }
        }
      }
      o.r = v * 0.985; o.g = v; o.b = v * 1.035; o.h = h; o.ro = ro;
    };
    const sidewalk = (x, y, o) => {
      const lo = at(nLow, x + 77, y + 300), mid = at(nMid, x, y), hi = at(nHigh, x + 9, y + 5), w = at(nWhite, x, y);
      let v = 0.60 + (mid - 0.5) * 0.10 + (hi - 0.5) * 0.08 - smooth(0.55, 0.8, lo) * 0.10;
      let h = 0.6 + (hi - 0.5) * 0.25, ro = 0.92;
      const sx = x % 512, sy = y % 512;                 // losas de 1,5 m
      const e = Math.min(sx, 511 - sx, sy, 511 - sy);
      if (e < 5) { const k = 1 - e / 5; v -= 0.22 * k; h -= 0.55 * k; }
      else if (e < 26) v -= 0.03 * (1 - (e - 5) / 21);
      const slab = M.ihash(Math.floor(x / 512), Math.floor(y / 512), 5);
      v += (slab - 0.5) * 0.05;
      if (w > 0.9985) { v -= 0.2; }                     // chicles / manchas
      if (at(nWhite, x >> 2, y >> 2) > 0.9975) v -= 0.12;
      o.r = v * 1.02; o.g = v; o.b = v * 0.96; o.h = h; o.ro = ro;
    };
    const pavers = (x, y, o) => {
      const row = Math.floor(y / 64), xs = x + ((row & 1) ? 64 : 0), col = Math.floor(xs / 128);
      const fx = xs % 128, fy = y % 64;
      const e = Math.min(fx, 127 - fx, fy, 63 - fy);
      const r1 = M.ihash(col, row, 11), r2 = M.ihash(col, row, 12);
      const hi = at(nHigh, x, y), mid = at(nMid, x + 40, y + 900);
      let br = 0.42 + r1 * 0.16 + (hi - 0.5) * 0.10 + (mid - 0.5) * 0.06;
      let rr = br * (1.02 + r2 * 0.22), gg = br * (0.92 + r2 * 0.04), bb = br * 0.84;
      let h = 0.7 + (hi - 0.5) * 0.15 + r1 * 0.06, ro = 0.86;
      if (e < 4) { const k = 1 - e / 4; rr *= 1 - 0.55 * k; gg *= 1 - 0.55 * k; bb *= 1 - 0.55 * k; h -= 0.6 * k; }
      o.r = rr; o.g = gg; o.b = bb; o.h = h; o.ro = ro;
    };
    const grass = (x, y, o) => {
      const lo = at(nLow, x + 500, y + 100), mid = at(nMid, x * 2, y * 2), bl = at(nHigh, x * 3 + 7, y), b2 = at(nHigh, x, y * 3 + 33), w = at(nWhite, x, y);
      const blade = (bl + b2) * 0.5;
      const g = 0.30 + (mid - 0.5) * 0.14 + (blade - 0.5) * 0.22 + (w - 0.5) * 0.05;
      const dry = smooth(0.52, 0.72, lo);
      o.r = g * lerp(0.52, 0.95, dry); o.g = g * lerp(1.0, 0.98, dry); o.b = g * lerp(0.30, 0.42, dry);
      o.h = 0.4 + blade * 0.5; o.ro = 0.95;
    };
    const sand = (x, y, o) => {
      const lo = at(nLow, x, y + 700), mid = at(nMid, x + 3, y + 11), hi = at(nHigh, x, y), w = at(nWhite, x, y);
      const rip = Math.sin((y + mid * 90 + lo * 160) * (Math.PI * 2 / 64) * 1.0) * 0.5 + 0.5;
      const v = 0.74 + (lo - 0.5) * 0.10 + (hi - 0.5) * 0.05 + (rip - 0.5) * 0.05 + (w > 0.97 ? 0.06 : 0) - (w < 0.02 ? 0.1 : 0);
      o.r = v * 1.04; o.g = v * 0.95; o.b = v * 0.76; o.h = 0.4 + rip * 0.35 + (hi - 0.5) * 0.2; o.ro = 0.93;
    };
    const dirt = (x, y, o) => {
      const lo = at(nLow, x + 900, y), mid = at(nMid, x, y + 444), hi = at(nHigh, x * 2, y * 2), w = at(nWhite, x, y);
      let v = 0.36 + (lo - 0.5) * 0.14 + (mid - 0.5) * 0.14 + (hi - 0.5) * 0.10;
      let h = 0.5 + (hi - 0.5) * 0.5 + (mid - 0.5) * 0.3;
      if (w > 0.955) { v += 0.14; h += 0.3; }
      o.r = v * 1.10; o.g = v * 0.98; o.b = v * 0.82; o.h = h; o.ro = 0.95;
    };
    const wood = (x, y, o) => {
      const plank = Math.floor(y / 128), fy = y % 128;
      const off = Math.floor(M.ihash(plank, 0, 3) * 1024), xs = (x + off) & BM;
      const seg = Math.floor(xs / 512), fx = xs % 512;
      const r1 = M.ihash(plank, seg, 21);
      const grain = at(nHigh, (x >> 3) + plank * 37, y * 2) * 0.6 + at(nMid, (x >> 2), y * 4 + plank * 91) * 0.4;
      let v = 0.36 + r1 * 0.14 + (grain - 0.5) * 0.18;
      let h = 0.7 + (grain - 0.5) * 0.2;
      const e = Math.min(fy, 127 - fy), ex = Math.min(fx, 511 - fx);
      if (e < 4) { const k = 1 - e / 4; v *= 1 - 0.75 * k; h -= 0.65 * k; }
      if (ex < 3) { v *= 0.55; h -= 0.4; }
      if ((Math.abs(fx - 24) < 4 || Math.abs(fx - 488) < 4) && (Math.abs(fy - 30) < 4 || Math.abs(fy - 98) < 4)) { v *= 0.5; h -= 0.15; }
      o.r = v * 1.22; o.g = v * 0.92; o.b = v * 0.62; o.h = h; o.ro = 0.8;
    };
    const concrete = (x, y, o) => {
      const lo = at(nLow, x + 123, y + 456), mid = at(nMid, x + 9, y + 77), hi = at(nHigh, x, y), w = at(nWhite, x, y);
      let v = 0.50 + (lo - 0.5) * 0.14 + (mid - 0.5) * 0.08 + (hi - 0.5) * 0.07;
      let h = 0.55 + (hi - 0.5) * 0.3, ro = 0.9;
      const e = Math.min(x % 512, 511 - (x % 512), y % 512, 511 - (y % 512));
      if (e < 3) { v -= 0.16; h -= 0.5; }
      const c1 = Math.abs(at(nMid, x * 2 + 700, y * 2 + 10) - 0.5);
      if (at(nLow, x + 30, y + 800) > 0.58) { const cr = 1 - smooth(0, 0.01, c1); v -= 0.15 * cr; h -= 0.6 * cr; }
      if (w > 0.996) v -= 0.12;
      const oil = smooth(0.70, 0.85, at(nLow, x * 2 + 5, y * 2 + 5));
      v -= oil * 0.12; ro -= oil * 0.35;
      o.r = v; o.g = v * 0.99; o.b = v * 0.97; o.h = h; o.ro = ro;
    };
    const polished = (x, y, o) => {
      const cx = Math.floor(x / 512), cy = Math.floor(y / 512), fx = x % 512, fy = y % 512;
      const dark = ((cx + cy) & 1) ? 1 : 0, r1 = M.ihash(cx, cy, 31);
      const hi = at(nHigh, x * 2, y * 2), mid = at(nMid, x + cx * 131, y + cy * 57), w = at(nWhite, x, y);
      let v = (dark ? 0.47 : 0.55) + (r1 - 0.5) * 0.04 + (mid - 0.5) * 0.10 + (hi - 0.5) * 0.05 + (w > 0.9 ? 0.05 : 0) - (w < 0.1 ? 0.05 : 0);
      let h = 0.7, ro = 0.30 + (mid - 0.5) * 0.1;
      const e = Math.min(fx, 511 - fx, fy, 511 - fy);
      if (e < 2.5) { v -= 0.2; h -= 0.5; ro = 0.8; }
      o.r = v * 1.02; o.g = v; o.b = v * 0.97; o.h = h; o.ro = ro;
    };
    return [
      { fn: asphalt(false), nrm: 2.6 }, { fn: asphalt(true), nrm: 2.6 }, { fn: sidewalk, nrm: 2.0 }, { fn: pavers, nrm: 2.4 },
      { fn: grass, nrm: 2.2 }, { fn: sand, nrm: 1.6 }, { fn: dirt, nrm: 2.6 }, { fn: wood, nrm: 2.4 }, { fn: concrete, nrm: 1.8 }, { fn: polished, nrm: 1.2 }
    ];
  }

  // ---------------------------------------------------------------- capas de MURO / CUBIERTA (4 m por repetición)
  // 0 hormigón, 1 ladrillo rojo, 2 ladrillo ocre, 3 estuco, 4 panel metálico, 5 chapa ondulada, 6 sillería,
  // 7 granito oscuro, 8 cubierta asfáltica, 9 teja, 10 lamas de madera, 11 bloque pintado
  function wallDefs() {
    const concrete = (x, y, o) => {
      const lo = at(nLow, x + 17, y * 2 + 400), mid = at(nMid, x, y + 55), hi = at(nHigh, x + 5, y + 5), w = at(nWhite, x, y);
      const streak = at(nMid, x * 2 + 300, (y >> 3) + 200);
      let v = 0.60 + (lo - 0.5) * 0.10 + (mid - 0.5) * 0.07 + (hi - 0.5) * 0.06 - smooth(0.55, 0.85, streak) * 0.07;
      let h = 0.6 + (hi - 0.5) * 0.18;
      const fx = x % 512, fy = y % 256;
      const e = Math.min(fx, 511 - fx, fy, 255 - fy);
      if (e < 2.5) { v -= 0.13; h -= 0.45; }
      const hx = (fx + 64) % 128 - 64 + 0, hy = (fy + 64) % 128 - 64;
      if (hx * hx + hy * hy < 30) { v -= 0.14; h -= 0.35; }
      if (w < 0.012) { v -= 0.1; h -= 0.2; }
      o.r = v * 1.01; o.g = v; o.b = v * 0.98; o.h = h; o.ro = 0.88;
    };
    const brick = (pal) => (x, y, o) => {
      const row = Math.floor(y / 16), xs = x + ((row & 1) ? 32 : 0), col = Math.floor(xs / 64);
      const fx = xs % 64, fy = y % 16;
      const e = Math.min(fx, 63 - fx, fy * 1.6, (15 - fy) * 1.6);
      const r1 = M.ihash(col, row, 41), r2 = M.ihash(col, row, 42);
      const hi = at(nHigh, x * 2, y * 2), mid = at(nMid, x + 200, y + 600), lo = at(nLow, x, y + 250);
      let br = 0.78 + (r1 - 0.5) * 0.36 + (hi - 0.5) * 0.18 + (mid - 0.5) * 0.12;
      if (r2 > 0.9) br *= 0.68;
      let rr = pal[0] * br, gg = pal[1] * br, bb = pal[2] * br;
      let h = 0.72 + (hi - 0.5) * 0.16 + (r1 - 0.5) * 0.08, ro = 0.9;
      if (e < 2.6) {
        const k = 1 - smooth(1.0, 2.6, e), m = 0.56 + (mid - 0.5) * 0.12;
        rr = lerp(rr, m * 1.02, k); gg = lerp(gg, m, k); bb = lerp(bb, m * 0.95, k); h -= 0.42 * k; ro = 0.95;
      }
      const dirtk = 1 - smooth(0.55, 0.8, lo) * 0.18;
      o.r = rr * dirtk; o.g = gg * dirtk; o.b = bb * dirtk; o.h = h; o.ro = ro;
    };
    const stucco = (x, y, o) => {
      const lo = at(nLow, x + 800, y + 80), mid = at(nMid, x * 2, y * 2 + 9), hi = at(nHigh, x, y), w = at(nWhite, x, y);
      let v = 0.80 + (lo - 0.5) * 0.07 + (mid - 0.5) * 0.05 + (hi - 0.5) * 0.06;
      const h = 0.5 + (hi - 0.5) * 0.5 + (mid - 0.5) * 0.3 + (w - 0.5) * 0.12;
      const c1 = Math.abs(at(nMid, x + 640, y * 2 + 100) - 0.5);
      if (at(nLow, x * 2, y + 333) > 0.63) v -= (1 - smooth(0, 0.006, c1)) * 0.12;
      o.r = v; o.g = v; o.b = v; o.h = h; o.ro = 0.93;
    };
    const metalPanel = (x, y, o) => {
      const cx = Math.floor(x / 256), cy = Math.floor(y / 128), fx = x % 256, fy = y % 128;
      const r1 = M.ihash(cx, cy, 51);
      const br = at(nHigh, x >> 4, y * 2) * 0.5 + at(nMid, x >> 3, y * 4 + 77) * 0.5;
      let v = 0.66 + (r1 - 0.5) * 0.07 + (br - 0.5) * 0.06;
      let h = 0.7, ro = 0.34 + (br - 0.5) * 0.12;
      const e = Math.min(fx, 255 - fx, fy, 127 - fy);
      if (e < 2.5) { v -= 0.3; h -= 0.6; ro = 0.7; } else if (e < 6) { h -= 0.12 * (1 - (e - 2.5) / 3.5); }
      o.r = v * 0.98; o.g = v; o.b = v * 1.02; o.h = h; o.ro = ro;
    };
    const corrugated = (x, y, o) => {
      const ph = (x % 16) / 16, wave = Math.cos(ph * Math.PI * 2) * 0.5 + 0.5;
      const lo = at(nLow, x * 2, (y >> 2) + 600), mid = at(nMid, x, (y >> 3) + 20), w = at(nWhite, x, y);
      let v = 0.60 + (wave - 0.5) * 0.10 + (mid - 0.5) * 0.08;
      const rust = smooth(0.62, 0.8, lo) * smooth(0.4, 0.7, at(nMid, x + 77, y + 11));
      let rr = v, gg = v, bb = v * 1.02;
      rr = lerp(rr, 0.45, rust); gg = lerp(gg, 0.25, rust); bb = lerp(bb, 0.14, rust);
      if ((y % 512) < 3) { rr *= 0.6; gg *= 0.6; bb *= 0.6; }
      o.r = rr; o.g = gg; o.b = bb; o.h = wave; o.ro = lerp(0.48, 0.9, rust) + (w - 0.5) * 0.04;
    };
    const ashlar = (x, y, o) => {
      const row = Math.floor(y / 128), xs = x + ((row & 1) ? 128 : 0), col = Math.floor(xs / 256);
      const fx = xs % 256, fy = y % 128;
      const e = Math.min(fx, 255 - fx, fy, 127 - fy);
      const r1 = M.ihash(col, row, 61);
      const hi = at(nHigh, x, y), mid = at(nMid, x * 2 + 5, y * 2 + 700), lo = at(nLow, x * 2, y * 2);
      let v = 0.66 + (r1 - 0.5) * 0.12 + (hi - 0.5) * 0.08 + (mid - 0.5) * 0.10 + (lo - 0.5) * 0.06;
      let h = 0.7 + (mid - 0.5) * 0.25 + (hi - 0.5) * 0.1;
      if (e < 7) { const k = 1 - e / 7; v -= 0.24 * k * k; h -= 0.6 * k; }
      o.r = v * 1.05; o.g = v * 0.98; o.b = v * 0.85; o.h = h; o.ro = 0.86;
    };
    const granite = (x, y, o) => {
      const fx = x % 512, fy = y % 256;
      const hi = at(nHigh, x * 2, y * 2), mid = at(nMid, x * 2 + 9, y * 2 + 9), w = at(nWhite, x, y);
      let v = 0.105 + (hi - 0.5) * 0.06 + (mid - 0.5) * 0.05 + (w > 0.92 ? 0.10 : 0) + (w < 0.05 ? -0.03 : 0);
      let h = 0.7, ro = 0.16;
      const e = Math.min(fx, 511 - fx, fy, 255 - fy);
      if (e < 2) { v = 0.03; h = 0.3; ro = 0.7; }
      o.r = v; o.g = v; o.b = v * 1.06; o.h = h; o.ro = ro;
    };
    const roofTar = (x, y, o) => {
      const lo = at(nLow, x + 5, y + 5), mid = at(nMid, x + 432, y + 81), hi = at(nHigh, x * 2, y * 2), w = at(nWhite, x, y);
      let v = 0.19 + (lo - 0.5) * 0.10 + (mid - 0.5) * 0.07 + (hi - 0.5) * 0.06 + (w > 0.9 ? 0.09 : 0);
      let h = 0.5 + (hi - 0.5) * 0.45 + (w > 0.9 ? 0.25 : 0), ro = 0.92;
      if ((x % 256) < 4) { v *= 0.6; h -= 0.3; ro = 0.6; }
      const pud = smooth(0.66, 0.78, at(nLow, x * 2 + 300, y * 2 + 300));
      v = lerp(v, v * 0.6, pud); ro = lerp(ro, 0.5, pud);
      o.r = v; o.g = v; o.b = v * 1.04; o.h = h; o.ro = ro;
    };
    const roofTile = (x, y, o) => {
      const row = Math.floor(y / 64), col = Math.floor((x + ((row & 1) ? 32 : 0)) / 64);
      const fx = ((x + ((row & 1) ? 32 : 0)) % 64) / 64, fy = (y % 64) / 64;
      const r1 = M.ihash(col, row, 71);
      const prof = Math.sin(fx * Math.PI);
      const hi = at(nHigh, x, y), lo = at(nLow, x + 700, y + 700);
      let br = 0.72 + (r1 - 0.5) * 0.30 + (hi - 0.5) * 0.14 + prof * 0.16 - (1 - fy) * 0.0;
      if (fy > 0.86) br *= 0.55;                // sombra del solape
      br *= 1 - smooth(0.6, 0.85, lo) * 0.25;   // musgo/suciedad
      o.r = 0.80 * br; o.g = 0.36 * br; o.b = 0.22 * br;
      o.h = prof * 0.6 + fy * 0.35; o.ro = 0.86;
    };
    const siding = (x, y, o) => {
      const row = Math.floor(y / 64), fy = (y % 64) / 64;
      const grain = at(nHigh, (x >> 3) + row * 53, y * 2) * 0.5 + at(nMid, x >> 2, y * 4 + row * 17) * 0.5;
      const r1 = M.ihash(row, 3, 81);
      let v = 0.82 + (grain - 0.5) * 0.08 + (r1 - 0.5) * 0.04;
      if (fy < 0.10) v *= 0.62 + fy * 3.0;
      const seam = Math.abs(((x + Math.floor(r1 * 1024)) & BM) % 512 - 256) < 1.5 ? 0.75 : 1;
      v *= seam;
      o.r = v; o.g = v; o.b = v; o.h = 0.3 + fy * 0.6; o.ro = 0.78;
    };
    const block = (x, y, o) => {
      const row = Math.floor(y / 64), xs = x + ((row & 1) ? 64 : 0), col = Math.floor(xs / 128);
      const fx = xs % 128, fy = y % 64;
      const e = Math.min(fx, 127 - fx, fy, 63 - fy);
      const hi = at(nHigh, x, y), mid = at(nMid, x + 61, y + 5), lo = at(nLow, x * 2 + 9, y + 520);
      let v = 0.70 + (hi - 0.5) * 0.06 + (mid - 0.5) * 0.06 + (M.ihash(col, row, 91) - 0.5) * 0.04;
      let h = 0.65 + (hi - 0.5) * 0.2;
      if (e < 3) { v -= 0.12 * (1 - e / 3); h -= 0.4 * (1 - e / 3); }
      const peel = smooth(0.64, 0.7, lo);
      v = lerp(v, 0.46 + (hi - 0.5) * 0.12, peel); h -= peel * 0.1;
      o.r = v; o.g = v; o.b = v * 0.99; o.h = h; o.ro = 0.9;
    };
    return [
      { fn: concrete, nrm: 1.6 }, { fn: brick([0.62, 0.27, 0.20]), nrm: 2.6 }, { fn: brick([0.72, 0.56, 0.36]), nrm: 2.6 }, { fn: stucco, nrm: 1.5 },
      { fn: metalPanel, nrm: 1.3 }, { fn: corrugated, nrm: 2.2 }, { fn: ashlar, nrm: 2.2 }, { fn: granite, nrm: 0.8 },
      { fn: roofTar, nrm: 2.0 }, { fn: roofTile, nrm: 2.6 }, { fn: siding, nrm: 2.2 }, { fn: block, nrm: 1.8 }
    ];
  }

  // ---------------------------------------------------------------- letreros de neón / cajas de luz
  const NEON = {
    pink: '#ff2d95', cyan: '#21f0ff', blue: '#4d86ff', lime: '#9dff3a', amber: '#ffb224', red: '#ff3b30',
    purple: '#b45cff', warm: '#fff1d6', orange: '#ff7a1a', mint: '#2affb0', yellow: '#ffe93a', white: '#f2f6ff'
  };
  const F_BOLD = '"Arial Black", "Segoe UI Black", Impact, sans-serif';
  const F_IMPACT = 'Impact, "Arial Black", sans-serif';
  const F_SCRIPT = '"Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive';
  const F_COND = 'Bahnschrift, "Arial Narrow", "Segoe UI", sans-serif';
  const F_MONO = 'Consolas, "Courier New", monospace';
  const F_SERIF = 'Georgia, "Times New Roman", serif';

  // Índices compartidos con las gasolineras, el muelle y las cubiertas.
  const SIGNS_H = [
    ['BAR LUNAR', 'pink', F_SCRIPT, 'neon'], ['TACOS SOL', 'amber', F_IMPACT, 'neon'], ['AURORA', 'cyan', F_COND, 'mark'], ['CASINO 99', 'yellow', F_BOLD, 'bulbs'],
    ['KARAOKE', 'purple', F_BOLD, 'neon'], ['ABIERTO 24H', 'red', F_COND, 'led'], ['FARMACIA', 'mint', F_BOLD, 'box'], ['CINE LUNA', 'pink', F_IMPACT, 'bulbs'],
    ['ARCADE', 'cyan', F_MONO, 'led'], ['SUSHI KOI', 'red', F_COND, 'neon'], ['Café OneCube', 'amber', F_SCRIPT, 'neon'], ['TATTOO', 'pink', F_IMPACT, 'neon'],
    ['ECLIPSE', 'purple', F_COND, 'mark'], ['TALLER X', 'red', F_IMPACT, 'led'], ['ROBÓTICA', 'blue', F_COND, 'box'], ['MOTEL', 'pink', F_IMPACT, 'neon'],
    ['NEXO', 'pink', F_BOLD, 'mark'], ['CÁPSULAS', 'white', F_MONO, 'led'], ['IMPLANTES', 'cyan', F_MONO, 'neon'], ['HELADOS', 'pink', F_BOLD, 'box'],
    ['ONECUBE', 'cyan', F_BOLD, 'mark'], ['TITÁN', 'orange', F_IMPACT, 'mark'], ['MERCADO', 'mint', F_BOLD, 'box'], ['Jardín Azul', 'cyan', F_SCRIPT, 'neon'],
    ['VECTOR', 'blue', F_COND, 'mark'], ['PRISMA', 'mint', F_BOLD, 'mark'], ['CRÉDITOS', 'yellow', F_IMPACT, 'led'], ['BILLAR', 'mint', F_BOLD, 'neon'],
    ['RAMEN', 'orange', F_COND, 'neon'], ['BURGER', 'red', F_IMPACT, 'neon'], ['Flores', 'pink', F_SCRIPT, 'neon'], ['LICORES', 'purple', F_BOLD, 'neon']
  ];
  const SIGNS_V = [
    ['HOTEL', 'cyan'], ['BAR', 'pink'], ['CLUB', 'purple'], ['SUSHI', 'red'], ['CINE', 'white'], ['CAFÉ', 'amber'], ['TACOS', 'orange'], ['MOTEL', 'pink'],
    ['NEÓN', 'cyan'], ['JAZZ', 'blue'], ['PIZZA', 'red'], ['VIVO', 'pink'], ['24H', 'yellow'], ['RAMEN', 'orange'], ['TATTOO', 'mint'], ['JUEGOS', 'purple'],
    ['DISCO', 'pink'], ['BILLAR', 'mint'], ['DRONES', 'cyan'], ['TAXI', 'amber'], ['ONECUBE', 'cyan'], ['CHIP', 'mint'], ['SPA', 'cyan'], ['CASINO', 'yellow'],
    ['GYM', 'orange'], ['MODA', 'white'], ['RADIO', 'red'], ['KARAOKE', 'purple'], ['BANCO', 'blue'], ['FARMACIA', 'mint'], ['PARKING', 'blue'], ['ABIERTO', 'red']
  ];

  function hexRgb(h) { return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]; }
  function hot(h, k) { const c = hexRgb(h); return 'rgb(' + c.map((v) => Math.round(lerp(v, 1, k) * 255)).join(',') + ')'; }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function fitFont(ctx, text, font, maxW, size, weight) {
    ctx.font = (weight || '') + ' ' + size + 'px ' + font;
    const tw = ctx.measureText(text).width;
    if (tw > maxW) { size = Math.floor(size * maxW / tw); ctx.font = (weight || '') + ' ' + size + 'px ' + font; }
    return size;
  }

  function drawSignH(ctx, x, y, w, h, spec, rng) {
    const text = spec[0], col = NEON[spec[1]], font = spec[2], style = spec[3];
    const pad = 6;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const cx = x + w / 2, cy = y + h / 2 + 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (style === 'mark') {
      // Las marcas de las torres se leen sin marco a distancia de vuelo.
      ctx.fillStyle = '#060e1d'; ctx.fillRect(x, y, w, h);
      ctx.save(); ctx.translate(x + 50, cy); ctx.transform(1, 0, -.32, 1, 0, 0);
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 12;
      for (let i = 0; i < 3; i++) {
        const length = 52 + ((i + text.charCodeAt(0)) % 3)*16;
        ctx.fillRect(i*24, -length/2, 18, length);
      }
      ctx.restore();
      fitFont(ctx, text, font, w*.67, h*.67, 'bold');
      ctx.fillStyle = hot(col, .58); ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.fillText(text, cx + 61, cy + 1);
    } else if (style === 'box') {
      // caja de luz retroiluminada
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, hot(col, 0.55)); g.addColorStop(1, hot(col, 0.15));
      ctx.fillStyle = '#101014'; ctx.fillRect(x, y, w, h);
      rr(ctx, x + pad, y + pad, w - pad * 2, h - pad * 2, 8); ctx.fillStyle = g; ctx.fill();
      const size = fitFont(ctx, text, font, w * 0.8, h * 0.52, 'bold');
      ctx.fillStyle = 'rgba(8,10,20,0.92)'; ctx.fillText(text, cx, cy);
      if (text === 'FARMACIA') {
        ctx.fillStyle = '#ffffff';
        const s = h * 0.2, px = x + pad + 30;
        ctx.fillRect(px - s * 0.3, cy - s, s * 0.6, s * 2); ctx.fillRect(px - s, cy - s * 0.3, s * 2, s * 0.6);
        ctx.fillRect(x + w - pad - 30 - s * 0.3, cy - s, s * 0.6, s * 2); ctx.fillRect(x + w - pad - 30 - s, cy - s * 0.3, s * 2, s * 0.6);
      }
      void size;
    } else {
      ctx.fillStyle = '#08080c'; ctx.fillRect(x, y, w, h);
      // panel con leve textura
      ctx.fillStyle = 'rgba(255,255,255,0.025)';
      for (let i = 0; i < 6; i++) ctx.fillRect(x, y + rng.range(0, h), w, 1);
      const size = fitFont(ctx, text, font, w * (style === 'bulbs' ? 0.74 : 0.84), h * (font === F_SCRIPT ? 0.6 : 0.56), font === F_SCRIPT ? '' : 'bold');
      if (style === 'led') {
        ctx.shadowColor = col; ctx.shadowBlur = h * 0.3;
        ctx.fillStyle = hot(col, 0.25); ctx.fillText(text, cx, cy);
        ctx.shadowBlur = h * 0.1; ctx.fillStyle = hot(col, 0.6); ctx.fillText(text, cx, cy);
        ctx.shadowBlur = 0;
        // trama de puntos LED
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        for (let i = 0; i < w; i += 4) ctx.fillRect(x + i, y, 1, h);
        for (let j = 0; j < h; j += 4) ctx.fillRect(x, y + j, w, 1);
      } else {
        ctx.shadowColor = col; ctx.shadowBlur = h * 0.28;
        ctx.strokeStyle = col; ctx.lineWidth = Math.max(4, size * 0.085);
        ctx.strokeText(text, cx, cy); ctx.strokeText(text, cx, cy);
        ctx.shadowBlur = h * 0.08;
        ctx.strokeStyle = hot(col, 0.82); ctx.lineWidth = Math.max(1.6, size * 0.03);
        ctx.strokeText(text, cx, cy);
        ctx.shadowBlur = 0;
      }
      if (style === 'bulbs') {
        // marquesina de bombillas
        ctx.fillStyle = hot(col, 0.7); ctx.shadowColor = col; ctx.shadowBlur = 8;
        const nb = Math.floor(w / 22);
        for (let i = 0; i <= nb; i++) {
          const bx = x + pad + 6 + (w - pad * 2 - 12) * (i / nb);
          ctx.beginPath(); ctx.arc(bx, y + pad + 6, 3.4, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(bx, y + h - pad - 6, 3.4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.shadowBlur = 0;
      } else if (style === 'neon') {
        const c2 = rng.chance(.7) ? col : NEON[rng.pick(['pink', 'cyan', 'purple', 'mint'])];
        ctx.shadowColor = c2; ctx.shadowBlur = 14; ctx.strokeStyle = c2; ctx.lineWidth = 3.5;
        rr(ctx, x + pad + 3, y + pad + 3, w - pad * 2 - 6, h - pad * 2 - 6, 16); ctx.stroke();
        ctx.strokeStyle = hot(c2, 0.8); ctx.lineWidth = 1.2; ctx.shadowBlur = 4; ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }
    ctx.restore();
  }

  function drawSignV(ctx, x, y, w, h, spec, rng) {
    const text = spec[0], col = NEON[spec[1]];
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = '#08080c'; ctx.fillRect(x, y, w, h);
    const pad = 6, n = text.length;
    const c2 = rng.chance(.65) ? col : NEON[rng.pick(['pink', 'cyan', 'purple'])];
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.shadowColor = c2; ctx.shadowBlur = 12; ctx.strokeStyle = c2; ctx.lineWidth = 3.5;
    rr(ctx, x + pad + 2, y + pad + 2, w - pad * 2 - 4, h - pad * 2 - 4, 14); ctx.stroke();
    ctx.strokeStyle = hot(c2, 0.8); ctx.lineWidth = 1.2; ctx.shadowBlur = 3; ctx.stroke();
    const slot = (h - 44) / n, size = Math.min(w * 0.62, slot * 0.92);
    ctx.font = 'bold ' + Math.floor(size) + 'px ' + F_BOLD;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      const cy = y + 22 + slot * (i + 0.5);
      ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.strokeStyle = col; ctx.lineWidth = Math.max(3.5, size * 0.09);
      ctx.strokeText(text[i], x + w / 2, cy); ctx.strokeText(text[i], x + w / 2, cy);
      ctx.shadowBlur = 5; ctx.strokeStyle = hot(col, 0.82); ctx.lineWidth = Math.max(1.4, size * 0.03);
      ctx.strokeText(text[i], x + w / 2, cy);
    }
    ctx.restore();
  }

  function buildSigns() {
    const S = 2048, c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
    const rng = new M.RNG(G.SEED + 5);
    const H = [], V = [];
    const inset = 3;
    for (let i = 0; i < SIGNS_H.length; i++) {
      const cx = (i % 4) * 512, cy = Math.floor(i / 4) * 128;
      drawSignH(ctx, cx, cy, 512, 128, SIGNS_H[i], rng);
      H.push({ u0: (cx + inset) / S, u1: (cx + 512 - inset) / S, v1: 1 - (cy + inset) / S, v0: 1 - (cy + 128 - inset) / S, col: hexRgb(NEON[SIGNS_H[i][1]]), style: SIGNS_H[i][3], text: SIGNS_H[i][0] });
    }
    for (let i = 0; i < SIGNS_V.length; i++) {
      const cx = (i % 16) * 128, cy = 1024 + Math.floor(i / 16) * 512;
      drawSignV(ctx, cx, cy, 128, 512, SIGNS_V[i], rng);
      V.push({ u0: (cx + inset) / S, u1: (cx + 128 - inset) / S, v1: 1 - (cy + inset) / S, v0: 1 - (cy + 512 - inset) / S, col: hexRgb(NEON[SIGNS_V[i][1]]), text: SIGNS_V[i][0] });
    }
    T.signAtlas = canvasTex(c, { aniso: 8 });
    T.signsH = H; T.signsV = V;
  }

  // ---------------------------------------------------------------- anuncios (vallas, pantallas LED, marquesinas)
  // Ocho ilustraciones vectoriales en dos formatos. Cada anuncio se rasteriza
  // una vez y comparte el mismo atlas con marquesinas y vallas animadas.
  const ADS = [
    ['ONECUBE FM', '98.6  /  SESIÓN NOCTURNA', 'capi', '#ff2183', '#38fbff'],
    ['AERO', 'PRUEBA DE VUELO', 'auto', '#00e7ff', '#a691ff'],
    ['KOI', 'RAMEN  /  TODA LA NOCHE', 'ramen', '#ff4d32', '#ffd845'],
    ['ÓPTICA', 'RETINAS DE TITANIO', 'iris', '#29ffbd', '#51cfff'],
    ['ECLIPSE', 'CLUB  /  SALA ORBITAL', 'orbit', '#ad5aff', '#ff40ae'],
    ['TITÁN', 'DIVISIÓN ROBÓTICA', 'robot', '#ff6e2a', '#69faff'],
    ['COSTA', 'ÚLTIMO TREN  /  02.30', 'sol', '#ff3464', '#ffcd3d'],
    ['AURORA', 'VUELOS SUBORBITALES', 'ave', '#27bdff', '#55ffe9'],
    ['LUNA', 'CINE  /  ESTRENO', 'orbit', '#4f71ff', '#5df6ff'],
    ['CAPI', 'EN VIVO  /  VIERNES', 'capi', '#fa28a4', '#ffbb43'],
    ['VECTOR', 'SERIE 09', 'auto', '#974aff', '#00f6ff'],
    ['PRISMA', 'LENTES DE NEÓN', 'iris', '#ff28bd', '#ff8444'],
    ['KOI', 'MERCADO CENTRAL', 'ramen', '#fe3c65', '#6bffdd'],
    ['ONECUBE', 'PASEO DEL MAR', 'sol', '#ff7e2f', '#ffe535'],
    ['NEXO', 'IMPLANTES', 'robot', '#16bbff', '#c784ff'],
    ['ALAS', 'ENVÍOS  /  24 H', 'ave', '#fd2d76', '#efd2ff']
  ];
  function adArt(ctx, kind, ink, light) {
    const dark = '#08122c', black = '#06081b', white = '#ebfaff';
    const disk = (x,y,r,color) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
    };
    const poly = (color, ...p) => {
      ctx.fillStyle = color; ctx.beginPath();
      for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i],p[i+1]);
      ctx.closePath(); ctx.fill();
    };
    const line = (color, width, ...p) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
      for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i],p[i+1]);
      ctx.stroke();
    };
    ctx.save();
    const g = ctx.createLinearGradient(0,-88,0,88);
    g.addColorStop(0, light); g.addColorStop(.87, ink);
    disk(0,0,89,g);
    if (kind === 'capi') {
      // Perfil de la capibara con diadema, visor y auriculares.
      disk(-38,-51,21,black); disk(-38,-52,11,ink);
      disk(-8,-53,15,black);
      poly(dark, -72,62,-64,-18,-41,-53,12,-58,35,-46,65,-5,91,7,88,36,76,51,38,60,22,83,-32,83);
      poly(ink,-18,-44,12,-51,33,-38,59,1,76,9,28,16,-21,11);
      poly(light,-36,-31,55,-36,66,-24,46,1,-37,5);
      poly(black,-31,-27,53,-32,46,-5,-27,0);
      line(white,4, 2,-23,28,-24,12,-12);
      poly(black,46,12,90,6,93,30,78,45,66,41);
      line(white,4,58,20,76,16); line(light,3,18,36,39,40,57,35);
      disk(-44,4,32,black); disk(-44,4,23,light); disk(-44,4,18,dark);
      line(ink,5,-55,6,-49,-4,-44,11,-38,-4,-32,3);
      line(ink,7,-63,49,-33,64,12,63);
    } else if (kind === 'auto') {
      for (const y of [3,18,33]) line(white,3,-106,y,-36,y);
      poly(black,-101,39,-86,-2,-58,-8,-32,-35,29,-41,65,-15,96,2,106,31,64,48,-43,54);
      poly(light,-86,-2,-48,-9,29,-15,93,2,26,6,-15,15);
      poly(white,-50,-12,-29,-30,23,-34,50,-17);
      poly(black,-36,-13,-21,-27,24,-29,40,-18);
      poly(ink,3,15,98,6,100,23,18,33);
      poly(white,15,16,53,12,44,21,24,23); poly(white,77,10,94,9,92,15,75,18);
      for (const x of [-73,-8]) { disk(x,39,19,black); disk(x,39,13,light); disk(x,39,9,dark); }
      line(light,3,-90,68,53,59);
    } else if (kind === 'ramen') {
      line(dark,7,0,8,69,-85); line(dark,7,13,9,85,-71);
      for (const x of [-36,-12,12]) line(white,5,x,-14,x+7,-30,x,-46,x+7,-61);
      poly(black,-80,-1,80,-1,64,44,27,70,-27,70,-64,44);
      line(white,7,-71,13,71,13); line(ink,7,-63,27,63,27);
      disk(1,30,24,light); disk(1,30,17,white); disk(2,30,10,ink);
    } else if (kind === 'iris') {
      poly(black,-102,0,-55,-45,10,-63,67,-38,102,0,52,42,-6,57,-58,37);
      poly(white,-90,0,-38,-34,25,-43,90,-1,36,37,-30,34);
      disk(0,0,52,dark);disk(0,0,44,ink);disk(0,0,37,black);disk(0,0,29,light);disk(0,0,24,dark);disk(-11,-12,8,white);
      for (let i=0; i<12; i++) { line(white,3,43,0,51,0); ctx.rotate(Math.PI/6); }
    } else if (kind === 'orbit') {
      disk(-6,-10,76,dark); disk(6,-7,63,black);
      ctx.rotate(-.42);
      for (let i=0; i<4; i++) {
        ctx.beginPath(); ctx.ellipse(0,0,114-i*4,24-i*4,0,0,Math.PI*2);
        ctx.strokeStyle = i === 1 ? white : ink; ctx.lineWidth = 3; ctx.stroke();
      }
      disk(73,-45,13,white); disk(-58,34,9,light);
    } else if (kind === 'robot') {
      for (let i=0; i<2; i++) {
        poly(black,0,-65,43,-53,60,-23,79,-62,69,27,39,43,23,79,-1,85);
        poly(white,0,-53,24,-50,27,-29,1,-10);
        poly(light,8,14,51,-9,42,11,13,21);
        poly(ink,14,29,49,20,18,62);
        poly(white,41,-45,56,-23,45,-21,30,-27);
        ctx.scale(-1,1);
      }
      line(ink,5,0,32,0,56);
    } else if (kind === 'sol') {
      for (let y=0; y<=86; y+=12) line(dark,1+y*.095,-90,y,90,y);
      for (let i=0; i<13; i++) {
        const x = i*14-89, y = 16+Math.sin(i*8)*17+Math.cos(i*1.3)*17;
        poly(black,x,70,x,y,x+11,y,x+11,70);
      }
      poly(black,-84,70,-60,47,29,56,70,48,88,70);
      poly(white,-3,50,-24,86,-4,86,2,50);
    } else {
      poly(white,-101,-68,-18,-23,0,27);
      poly(dark,-101,-68,-25,5,-50,39,10,52);
      poly(white,-50,39,49,-80,33,-15);
      poly(ink,-50,39,33,-15,20,31);
      poly(black,20,31,56,-31,101,-19,60,-14,34,33,-5,64);
      line(white,3,-67,51,-10,70);
    }
    ctx.restore();
  }
  function drawAd(ctx, x, y, w, h, spec, portrait) {
    const [title, info, icon, ink, light] = spec;
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    const right = portrait || (title.charCodeAt(0) % 2);
    const cx = portrait ? 128 : right ? 385 : 127, cy = portrait ? 157 : 128;
    const tx = portrait ? 128 : w-cx, ty = portrait ? 336 : 121;
    const g = ctx.createRadialGradient(cx, cy, 16, cx, cy, 350);
    g.addColorStop(0, ink); g.addColorStop(.46, '#21133e'); g.addColorStop(1, '#040721');
    ctx.fillStyle = g; ctx.fillRect(0,0,w,h);
    ctx.fillStyle = ink;
    for (const v of [0,h-9]) ctx.fillRect(0,v,w,9);
    ctx.save(); ctx.translate(cx, cy);
    adArt(ctx, icon, ink, light);
    ctx.restore();
    ctx.save(); ctx.translate(tx,ty); ctx.transform(1,0,-.12,1,0,0);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    for (let i=0; i<3; i++) ctx.fillRect(-90+i*9,-59,5,9);
    ctx.fillRect(-60,-56,147,3);
    fitFont(ctx, title, F_IMPACT, 212, 86, 'bold');
    ctx.fillStyle = '#f1fdff'; ctx.fillText(title,0,-2);
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitFont(ctx, info, F_COND, 207, 19, 'bold');
    ctx.fillStyle = light; ctx.fillText(info, tx,ty+56);
    ctx.fillStyle = ink;
    for (let i=0; i<31; i++) ctx.fillRect(tx-50+i*3,ty+78,1+(i*7%3),portrait?16:6);
    ctx.restore();
  }
  function buildAds() {
    const W = 2048, H = 1024, c = makeCanvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const L = [], P = [];
    for (let i = 0; i < 8; i++) {           // apaisados 512x256
      const cx = (i % 4) * 512, cy = Math.floor(i / 4) * 256;
      drawAd(ctx, cx, cy, 512, 256, ADS[i], false);
      L.push({ u0: (cx + 2) / W, u1: (cx + 510) / W, v1: 1 - (cy + 2) / H, v0: 1 - (cy + 254) / H });
    }
    for (let i = 0; i < 8; i++) {           // verticales 256x512
      const cx = i * 256, cy = 512;
      drawAd(ctx, cx, cy, 256, 512, ADS[8 + i], true);
      P.push({ u0: (cx + 2) / W, u1: (cx + 254) / W, v1: 1 - (cy + 2) / H, v0: 1 - (cy + 510) / H });
    }
    T.adAtlas = canvasTex(c, { aniso: 8 });
    T.adsL = L; T.adsP = P;
  }

  // Proyección del Café Miau. Fondo transparente para que se vea la ciudad
  // entre los trazos. Comparte la silueta de las orejas y bigotes de la entrada.
  T.miau = function () {
    const c = makeCanvas(512, 512), ctx = c.getContext('2d');
    const pink = '#ff2a9e', cyan = '#18f6ff', white = '#d3ffff';
    ctx.lineJoin = ctx.lineCap = 'round';
    function tube(color, width, d) {
      ctx.strokeStyle = ctx.shadowColor = color;
      ctx.shadowBlur = width * 1.45;
      ctx.lineWidth = width;
      ctx.stroke(new Path2D(d));
    }
    ctx.save();
    ctx.translate(256, 191);
    const face = 'M-148 -41 L-142 -151 L-59 -90 Q0 -106 59 -90 L142 -151 L148 -41 C218 41 144 131 0 131 S-218 41 -148 -41Z';
    ctx.fillStyle = 'rgba(5,14,45,.58)';
    ctx.fill(new Path2D(face));
    tube(pink, 13, face);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      tube(cyan, 12, 'M37 14 Q68 -28 98 14 M0 55 Q22 84 33 54');
      tube(white, 8, 'M94 -79 L123 -103 L126 -71');
      tube(pink, 9, 'M107 49 L202 31 M104 64 L198 74 M98 78 L162 108');
      ctx.restore();
    }
    tube(cyan, 10, 'M-7 37 L7 37 L0 47 Z');
    tube(white, 6, 'M177 -103 L188 -74 L199 -103 L222 -113 L199 -121 L188 -149 L177 -121 L154 -113 Z');
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.shadowColor = cyan;
    ctx.font = '900 101px ' + F_BOLD;
    ctx.fillStyle = white;
    ctx.fillText('MIAU', 256, 424);
    ctx.font = 'bold 32px ' + F_MONO;
    ctx.fillStyle = cyan;
    ctx.fillText('C A F É   •   2 4 H', 256, 472);
    return canvasTex(c);
  };

  // ---------------------------------------------------------------- atlas de interiores (fondos de habitación para el "interior mapping")
  function buildInteriors() {
    const c = makeCanvas(1024, 512), ctx = c.getContext('2d');
    const rng = new M.RNG(G.SEED + 9);
    const tile = (i, fn) => { const x = (i % 4) * 256, y = Math.floor(i / 4) * 256; ctx.save(); ctx.beginPath(); ctx.rect(x, y, 256, 256); ctx.clip(); ctx.translate(x, y); fn(); ctx.restore(); };
    const wall = (c1, c2) => { const g = ctx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, c1); g.addColorStop(1, c2); ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256); };
    tile(0, () => { // salón
      wall('#cfc4ae', '#a89c86');
      ctx.fillStyle = '#5b4636'; ctx.fillRect(30, 50, 60, 44); ctx.fillStyle = '#d9d2c0'; ctx.fillRect(36, 56, 48, 32);
      ctx.fillStyle = '#42566b'; ctx.fillRect(150, 40, 70, 50); ctx.fillStyle = '#8fb3d1'; ctx.fillRect(156, 46, 58, 38);
      ctx.fillStyle = '#6b3f3a'; rr(ctx, 24, 160, 150, 70, 14); ctx.fill(); ctx.fillStyle = '#84504a'; rr(ctx, 34, 150, 130, 40, 12); ctx.fill();
      ctx.fillStyle = '#2d2a28'; ctx.fillRect(206, 110, 5, 130); ctx.fillStyle = '#ffe9b8'; ctx.beginPath(); ctx.moveTo(190, 110); ctx.lineTo(228, 110); ctx.lineTo(220, 82); ctx.lineTo(198, 82); ctx.fill();
    });
    tile(1, () => { // oficina
      wall('#d6dade', '#aab2ba');
      ctx.fillStyle = '#f4f8ff'; for (let i = 0; i < 3; i++) ctx.fillRect(20 + i * 80, 8, 56, 7);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = '#6d7480'; ctx.fillRect(14 + i * 82, 176, 66, 8); ctx.fillRect(20 + i * 82, 184, 5, 60); ctx.fillRect(68 + i * 82, 184, 5, 60);
        ctx.fillStyle = '#16181c'; ctx.fillRect(30 + i * 82, 140, 36, 26); ctx.fillStyle = i === 1 ? '#9fd0ff' : '#c9e3ff'; ctx.fillRect(33 + i * 82, 143, 30, 20);
      }
      ctx.fillStyle = '#7b8794'; ctx.fillRect(0, 70, 256, 3);
    });
    tile(2, () => { // dormitorio
      wall('#b9a7b8', '#8f7f92');
      ctx.fillStyle = '#4a3b33'; ctx.fillRect(150, 60, 90, 190); ctx.fillStyle = '#5d4b41'; ctx.fillRect(154, 64, 40, 182); ctx.fillRect(198, 64, 38, 182);
      ctx.fillStyle = '#e8e2d8'; rr(ctx, 12, 180, 130, 56, 8); ctx.fill(); ctx.fillStyle = '#7a8fb5'; rr(ctx, 12, 196, 130, 44, 6); ctx.fill();
      ctx.fillStyle = '#5a4a3a'; ctx.fillRect(12, 150, 130, 34); ctx.fillStyle = '#fff6da'; ctx.beginPath(); ctx.arc(30, 140, 10, 0, 7); ctx.fill();
    });
    tile(3, () => { // cocina
      wall('#dcd6c8', '#b8b2a4');
      ctx.fillStyle = '#7a5c43'; ctx.fillRect(0, 40, 256, 60); ctx.fillStyle = '#5e4633'; for (let i = 1; i < 5; i++) ctx.fillRect(i * 51, 40, 3, 60);
      ctx.fillStyle = '#7a5c43'; ctx.fillRect(0, 176, 190, 80); ctx.fillStyle = '#d7d7d2'; ctx.fillRect(0, 168, 190, 10);
      ctx.fillStyle = '#c9ced4'; ctx.fillRect(196, 90, 56, 166); ctx.fillStyle = '#9aa2ab'; ctx.fillRect(200, 150, 3, 40);
      ctx.fillStyle = '#2a2a2a'; ctx.fillRect(70, 120, 50, 30);
    });
    tile(4, () => { // biblioteca
      wall('#8a6f55', '#6b543f');
      const cols = ['#b33a3a', '#2f6fb0', '#d9b44a', '#3f8f5a', '#7a4fa3', '#d97a2b', '#e6e1d5', '#394150'];
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = '#4b3826'; ctx.fillRect(8, 30 + r * 56 + 46, 240, 7);
        let x = 12; while (x < 240) { const w = rng.range(7, 16), h = rng.range(32, 44); ctx.fillStyle = rng.pick(cols); ctx.fillRect(x, 30 + r * 56 + 46 - h, w, h); x += w + 1; }
      }
    });
    const rect = (color,x,y,w,h) => { ctx.fillStyle = color; ctx.fillRect(x,y,w,h); };
    tile(5, () => { // tienda
      wall('#404f6b', '#1b1b3a');
      const cols = ['#ff5a5f', '#ffd23f', '#3bceac', '#0ead69', '#9748b6', '#ee4266', '#3a86ff', '#fb8500'];
      for (const y of [56,112,168,224]) {
        const glow = ctx.createLinearGradient(0,y-49,0,y);
        glow.addColorStop(0,'#aafaff'); glow.addColorStop(.35,'#5185b1'); glow.addColorStop(1,'#192449');
        rect(glow,0,y-49,256,49);
        for (let i = 0; i < 6; i++) {
          const col = rng.pick(cols), h = rng.range(24,38);
          for (let j = 0; j < 3; j++) {
            const x = 5 + i*42 + j*12;
            ctx.fillStyle = col; rr(ctx,x,y-h,10,h,2); ctx.fill();
            rect('#f5feff',x+1,y-h+7,8,5);
            rect('#ffffff7f',x+1,y-h+1,2,h-2);
            rect('#0913346f',x+8,y-h+1,2,h-2);
          }
          rect('#ffdf7e',12+i*42,y+1,16,4);
        }
        rect('#faffff',0,y-50,256,3);
      }
      for (const x of [0,126,252]) {
        rect('#0e1125',x,0,4,256);
        rect('#6182a5',x,0,1,256);
      }
    });
    tile(6, () => { // bar / café
      wall('#1b102a', '#a35132');
      const cols = ['#ffb224', '#7ee081', '#ff6b6b', '#9ad1ff', '#f4f1de'];
      for (const y of [69,109]) {
        rect('#1b1210',0,y,256,7);
        rect('#fdb068',0,y+5,256,2);
        for (let x = 6; x < 248; x += 13) {
          const h = rng.range(12,23);
          ctx.fillStyle = rng.pick(cols);
          rr(ctx,x,y-h,8,h,2); ctx.fill(); ctx.fillRect(x+2,y-h-6,4,8);
          rect('#fff5c7',x+1,y-h+4,6,5);
        }
      }
      // Mostrador de listones, cafetera y lámparas de cobre.
      rect('#46252b',0,170,256,86);
      for (let x=3; x<256; x+=10) rect('#83412f',x,178,6,80);
      rect('#ffc87f',0,169,256,6);
      rect('#3a253a',0,162,256,7);
      ctx.fillStyle = '#cba185'; rr(ctx,75,116,91,46,6); ctx.fill();
      rect('#291923',81,132,79,25);
      for (const x of [94,120,146]) {
        ctx.fillStyle = '#4b3040'; ctx.beginPath(); ctx.arc(x,124,5,0,7); ctx.fill();
        rect('#fff9e6',x-7,146,14,11);
      }
      for (const x of [38,126,214]) {
        rect('#100818',x-1,0,2,26);
        ctx.fillStyle = '#da8564'; rr(ctx,x-17,22,34,16,8); ctx.fill();
        ctx.shadowColor = '#ffcb62'; ctx.shadowBlur = 16;
        rect('#ffedb7',x-16,32,32,6); ctx.shadowBlur = 0;
      }
    });
    tile(7, () => { // pasillo
      wall('#c8c4bc', '#9d9990');
      ctx.fillStyle = '#5c4a3c'; ctx.fillRect(96, 80, 64, 176); ctx.fillStyle = '#6e5a49'; ctx.fillRect(102, 86, 52, 164); ctx.fillStyle = '#d8b65a'; ctx.beginPath(); ctx.arc(146, 172, 4, 0, 7); ctx.fill();
      ctx.fillStyle = '#3f5d48'; ctx.beginPath(); ctx.ellipse(40, 190, 22, 34, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#8a5a3c'; ctx.fillRect(28, 220, 24, 30);
      ctx.fillStyle = '#394150'; ctx.fillRect(190, 96, 44, 56);
    });
    T.interiorAtlas = canvasTex(c, { aniso: 4 });
  }

  // ---------------------------------------------------------------- atlas de calcomanías viales (con alfa)
  function buildDecals() {
    const S = 1024, c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const cell = (i, fn) => { const x = (i % 4) * 256, y = Math.floor(i / 4) * 256; ctx.save(); ctx.beginPath(); ctx.rect(x, y, 256, 256); ctx.clip(); ctx.translate(x + 128, y + 128); fn(); ctx.restore(); };
    const paint = '#e9e7e0';
    const arrow = (bend) => {
      ctx.fillStyle = paint; ctx.strokeStyle = paint; ctx.lineWidth = 26; ctx.lineCap = 'butt';
      if (bend === 0) {
        ctx.fillRect(-13, -20, 26, 132); ctx.beginPath(); ctx.moveTo(0, -116); ctx.lineTo(48, -18); ctx.lineTo(-48, -18); ctx.fill();
      } else {
        ctx.beginPath(); ctx.moveTo(0, 112); ctx.lineTo(0, -30); ctx.quadraticCurveTo(0, -62, bend * 36, -62); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bend * 112, -62); ctx.lineTo(bend * 34, -108); ctx.lineTo(bend * 34, -16); ctx.fill();
      }
    };
    cell(0, () => arrow(0)); cell(1, () => arrow(-1)); cell(2, () => arrow(1));
    cell(3, () => { arrow(0); ctx.translate(0, 34); ctx.scale(0.8, 0.8); ctx.beginPath(); ctx.lineWidth = 26; ctx.moveTo(0, 20); ctx.quadraticCurveTo(0, -30, 40, -30); ctx.stroke(); ctx.beginPath(); ctx.moveTo(118, -30); ctx.lineTo(40, -76); ctx.lineTo(40, 16); ctx.fill(); });
    cell(4, () => { // tapa de alcantarilla
      ctx.fillStyle = '#2a2a2b'; ctx.beginPath(); ctx.arc(0, 0, 118, 0, 7); ctx.fill();
      ctx.fillStyle = '#4b4b4d'; ctx.beginPath(); ctx.arc(0, 0, 106, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2f2f31'; ctx.lineWidth = 7;
      for (let r = 26; r < 100; r += 24) { ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 26); ctx.lineTo(Math.cos(a) * 100, Math.sin(a) * 100); ctx.stroke(); }
      ctx.fillStyle = '#1c1c1d'; ctx.beginPath(); ctx.arc(-60, 0, 7, 0, 7); ctx.arc(60, 0, 7, 0, 7); ctx.fill();
    });
    cell(5, () => { // rejilla de desagüe
      ctx.fillStyle = '#232324'; ctx.fillRect(-112, -72, 224, 144);
      ctx.fillStyle = '#0a0a0a'; for (let i = 0; i < 8; i++) ctx.fillRect(-100 + i * 26, -60, 14, 120);
      ctx.strokeStyle = '#3b3b3d'; ctx.lineWidth = 6; ctx.strokeRect(-112, -72, 224, 144);
    });
    const word = (t) => { ctx.fillStyle = paint; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.save(); ctx.scale(1, 2.2); fitFont(ctx, t, F_COND, 236, 96, 'bold'); ctx.fillText(t, 0, 2); ctx.restore(); };
    cell(6, () => word('STOP')); cell(7, () => word('BUS'));
    cell(8, () => { // bici
      ctx.strokeStyle = paint; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.arc(-60, 40, 42, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(60, 40, 42, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-60, 40); ctx.lineTo(-18, -30); ctx.lineTo(40, -30); ctx.lineTo(60, 40); ctx.moveTo(-18, -30); ctx.lineTo(8, 40); ctx.lineTo(-60, 40); ctx.moveTo(40, -30); ctx.lineTo(30, -62); ctx.lineTo(52, -66); ctx.moveTo(-30, -36); ctx.lineTo(-4, -36); ctx.stroke();
    });
    cell(9, () => { // mancha de aceite
      const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 118); g.addColorStop(0, 'rgba(6,6,8,0.85)'); g.addColorStop(0.5, 'rgba(8,8,10,0.5)'); g.addColorStop(1, 'rgba(8,8,10,0)');
      ctx.fillStyle = g; ctx.save(); ctx.scale(1, 0.72); ctx.beginPath(); ctx.arc(0, 0, 118, 0, 7); ctx.fill(); ctx.restore();
      const g2 = ctx.createRadialGradient(40, 30, 2, 40, 30, 50); g2.addColorStop(0, 'rgba(5,5,6,0.8)'); g2.addColorStop(1, 'rgba(5,5,6,0)'); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(40, 30, 50, 0, 7); ctx.fill();
    });
    cell(10, () => { // grieta
      const rng = new M.RNG(99); ctx.strokeStyle = 'rgba(8,8,9,0.9)'; ctx.lineCap = 'round';
      const walk = (x, y, a, len, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); for (let i = 0; i < len; i++) { a += rng.range(-0.6, 0.6); x += Math.cos(a) * 9; y += Math.sin(a) * 9; ctx.lineTo(x, y); if (w > 2 && rng.chance(0.12)) { ctx.stroke(); walk(x, y, a + rng.range(-1.2, 1.2), len * 0.4, w * 0.6); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); } } ctx.stroke(); };
      walk(-110, -20, 0.1, 26, 5);
    });
    cell(11, () => { // parche de asfalto
      ctx.fillStyle = 'rgba(14,14,16,0.72)'; rr(ctx, -104, -84, 208, 168, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(4,4,5,0.9)'; ctx.lineWidth = 6; rr(ctx, -104, -84, 208, 168, 10); ctx.stroke();
    });
    cell(12, () => { ctx.fillStyle = paint; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 210px ' + F_BOLD; ctx.fillText('P', 0, 10); });
    cell(13, () => { // rombo carril
      ctx.strokeStyle = paint; ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(0, -112); ctx.lineTo(46, 0); ctx.lineTo(0, 112); ctx.lineTo(-46, 0); ctx.closePath(); ctx.stroke();
    });
    cell(14, () => { // marcas de neumático
      ctx.strokeStyle = 'rgba(6,6,7,0.55)'; ctx.lineWidth = 14; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-50, 120); ctx.bezierCurveTo(-50, 20, -30, -60, 30, -120); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(30, 120); ctx.bezierCurveTo(30, 20, 50, -60, 110, -120); ctx.stroke();
    });
    cell(15, () => { // papeles / hojas
      const rng = new M.RNG(123);
      for (let i = 0; i < 16; i++) { ctx.save(); ctx.translate(rng.range(-100, 100), rng.range(-100, 100)); ctx.rotate(rng.range(0, 6)); ctx.fillStyle = rng.pick(['rgba(220,214,200,0.85)', 'rgba(150,120,70,0.8)', 'rgba(190,60,50,0.7)', 'rgba(230,230,230,0.8)']); ctx.fillRect(-rng.range(5, 13), -rng.range(3, 9), rng.range(10, 26), rng.range(6, 18)); ctx.restore(); }
    });
    // cuadrado blanco opaco (esquina libre de la celda 13) para pintura lisa: líneas de carril, pasos de cebra...
    ctx.fillStyle = '#ffffff'; ctx.fillRect(768, 768, 24, 24);
    T.decalWhiteUV = [(768 + 12) / S, 1 - (768 + 12) / S];
    T.decalAtlas = canvasTex(c, { aniso: 8 });
  }
  // Rectángulo UV de una celda del atlas de calcomanías (i = 0..15), con margen
  T.decalUV = function (i, inset) {
    const m = (inset === undefined ? 4 : inset) / 1024, x = (i % 4) * 0.25, y = Math.floor(i / 4) * 0.25;
    return { u0: x + m, u1: x + 0.25 - m, v1: 1 - y - m, v0: 1 - y - 0.25 + m };
  };

  // ---------------------------------------------------------------- atlas de follaje (alfa); se guarda como DataTexture con color sangrado
  function buildLeaves() {
    const S = 1024, c = makeCanvas(S, S), ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const rng = new M.RNG(G.SEED + 21);
    const leafCol = () => { const g = rng.range(0.30, 0.62); return 'rgb(' + Math.round(g * rng.range(90, 150)) + ',' + Math.round(g * 255) + ',' + Math.round(g * rng.range(50, 95)) + ')'; };
    // 0: hoja de palmera (512x512; nervio horizontal en el centro)
    ctx.save(); ctx.translate(0, 256);
    for (let i = 0; i < 64; i++) {
      const t = i / 63, x = 14 + t * 484, len = (60 + 150 * Math.sin(Math.pow(t, 0.75) * Math.PI)) * rng.range(0.86, 1.05);
      for (const s of [-1, 1]) {
        ctx.strokeStyle = leafCol(); ctx.lineWidth = rng.range(7, 10); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + len * 0.25, s * len * 0.55, x + len * 0.42 + 8, s * len); ctx.stroke();
      }
    }
    ctx.strokeStyle = '#7d8a3a'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(500, 0); ctx.stroke();
    ctx.restore();
    // 1: racimo de hojas anchas
    const cluster = (ox, oy, n, rMin, rMax, spread) => {
      for (let i = 0; i < n; i++) {
        const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.next()) * spread;
        const x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d, r = rng.range(rMin, rMax);
        ctx.save(); ctx.translate(x, y); ctx.rotate(rng.range(0, Math.PI * 2));
        ctx.fillStyle = leafCol(); ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.52, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(20,50,10,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
        ctx.restore();
      }
    };
    cluster(768, 256, 150, 22, 40, 196);
    // 2: arbusto denso (hoja pequeña)
    cluster(256, 768, 420, 9, 17, 214);
    // 3: mata de hierba + flores
    ctx.save(); ctx.translate(768, 1010);
    for (let i = 0; i < 90; i++) {
      const x = rng.range(-210, 210), h = rng.range(150, 440), bend = rng.range(-70, 70);
      ctx.strokeStyle = leafCol(); ctx.lineWidth = rng.range(5, 10); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + bend * 0.3, -h * 0.6, x + bend, -h); ctx.stroke();
    }
    for (let i = 0; i < 22; i++) { ctx.fillStyle = rng.pick(['#ff5fa2', '#ffd23f', '#f4f1de', '#ff7a1a', '#c77dff']); ctx.beginPath(); ctx.arc(rng.range(-190, 190), -rng.range(200, 430), rng.range(9, 15), 0, 7); ctx.fill(); }
    ctx.restore();
    // sangrado de color en píxeles transparentes para evitar halos oscuros en los mipmaps
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 8) { d[i] = 52; d[i + 1] = 96; d[i + 2] = 34; d[i + 3] = 0; } }
    const t = dataTex(new Uint8Array(d.buffer.slice(0)), S, S, { srgb: true, clamp: true, aniso: 8 });
    T.leafAtlas = t;   // OJO: v=0 es la fila superior del lienzo (sin flipY)
  }

  // ---------------------------------------------------------------- varias
  function buildMisc() {
    // ruido suave RGBA repetible (4 canales independientes)
    const NS = 256, nd = new Uint8Array(NS * NS * 4);
    const fields = [noiseField(NS, 4, 6, 901, 0.55), noiseField(NS, 8, 5, 902, 0.55), noiseField(NS, 16, 4, 903, 0.6), noiseField(NS, 2, 7, 904, 0.5)];
    for (let i = 0; i < NS * NS; i++) for (let k = 0; k < 4; k++) nd[i * 4 + k] = Math.round(M.sat((fields[k][i] - 0.5) * 1.6 + 0.5) * 255);
    T.noise = dataTex(nd, NS, NS, {});
    // ruido blanco RGBA (hash por celda)
    const rd = new Uint8Array(NS * NS * 4), rng = new M.RNG(G.SEED + 3);
    for (let i = 0; i < rd.length; i++) rd[i] = Math.floor(rng.next() * 256);
    T.rand = dataTex(rd, NS, NS, { nearest: true });

    // normales de agua (repetible)
    const WS = 512, wd = new Uint8Array(WS * WS * 4);
    const wf = noiseField(WS, 8, 6, 777, 0.62), mask = WS - 1;
    for (let y = 0; y < WS; y++) for (let x = 0; x < WS; x++) {
      const hl = wf[y * WS + ((x - 1) & mask)], hr = wf[y * WS + ((x + 1) & mask)], hu = wf[((y - 1) & mask) * WS + x], hd = wf[((y + 1) & mask) * WS + x];
      let nx = (hl - hr) * 14, ny = (hu - hd) * 14; const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const j = (y * WS + x) * 4; wd[j] = Math.round((nx * l * 0.5 + 0.5) * 255); wd[j + 1] = Math.round((ny * l * 0.5 + 0.5) * 255); wd[j + 2] = Math.round(wf[y * WS + x] * 255); wd[j + 3] = 255;
    }
    T.waterNormal = dataTex(wd, WS, WS, { aniso: 8 });

    // luna
    const mc = makeCanvas(256, 256), mx = mc.getContext('2d'), mimg = mx.createImageData(256, 256), md = mimg.data;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const dx = (x - 127.5) / 124, dy = (y - 127.5) / 124, r2 = dx * dx + dy * dy, j = (y * 256 + x) * 4;
      if (r2 > 1) { md[j + 3] = 0; continue; }
      const maria = smooth(0.5, 0.68, at(nLow, x * 4, y * 4)), det = at(nMid, x * 4, y * 4), cr = at(nHigh, x * 2, y * 2);
      let v = 0.86 - maria * 0.34 + (det - 0.5) * 0.18 + (cr - 0.5) * 0.08;
      v *= 0.82 + 0.18 * Math.sqrt(1 - r2);
      md[j] = v * 250; md[j + 1] = v * 246; md[j + 2] = v * 236; md[j + 3] = 255 * smooth(1.0, 0.96, r2);
    }
    mx.putImageData(mimg, 0, 0);
    T.moon = canvasTex(mc, {});

    // suciedad de lente
    const lc = makeCanvas(512, 288), lx = lc.getContext('2d'); lx.fillStyle = '#000'; lx.fillRect(0, 0, 512, 288);
    const lr = new M.RNG(4242);
    lx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) {
      const x = lr.range(0, 512), y = lr.range(0, 288), r = lr.range(6, 46), a = lr.range(0.03, 0.14);
      const g = lx.createRadialGradient(x, y, r * 0.6, x, y, r); g.addColorStop(0, 'rgba(255,255,255,' + a + ')'); g.addColorStop(0.85, 'rgba(255,255,255,' + a * 1.5 + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
      lx.fillStyle = g; lx.beginPath(); lx.arc(x, y, r, 0, 7); lx.fill();
    }
    T.lensDirt = canvasTex(lc, { linear: true });

    // partícula suave y humo
    const pc = makeCanvas(128, 128), pxx = pc.getContext('2d'), pg = pxx.createRadialGradient(64, 64, 0, 64, 64, 64);
    pg.addColorStop(0, 'rgba(255,255,255,1)'); pg.addColorStop(0.35, 'rgba(255,255,255,0.55)'); pg.addColorStop(1, 'rgba(255,255,255,0)');
    pxx.fillStyle = pg; pxx.fillRect(0, 0, 128, 128);
    T.softDot = canvasTex(pc, { linear: true });
    const sc = makeCanvas(256, 256), sx = sc.getContext('2d'), simg = sx.createImageData(256, 256), sd = simg.data;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const dx = (x - 128) / 128, dy = (y - 128) / 128, r = Math.sqrt(dx * dx + dy * dy), j = (y * 256 + x) * 4;
      const n = at(nMid, x * 4, y * 4) * 0.6 + at(nLow, x * 4 + 99, y * 4) * 0.4;
      const a = M.sat((1 - r) * 1.6 - (1 - n) * 0.9);
      sd[j] = sd[j + 1] = sd[j + 2] = 255; sd[j + 3] = 255 * a * a;
    }
    sx.putImageData(simg, 0, 0);
    T.smoke = canvasTex(sc, { linear: true });
  }

  // ---------------------------------------------------------------- generación principal (asíncrona, con progreso)
  T.build = async function (progress) {
    const size = (G.qualityName === 'bajo' || G.qualityName === 'medio') ? 512 : 1024;
    const aniso = Math.min(G.Q.aniso, G.maxAniso || 16);
    nLow = noiseField(BS, 4, 6, 101, 0.5);
    nMid = noiseField(BS, 16, 5, 202, 0.55);
    nHigh = noiseField(BS, 128, 3, 303, 0.6);
    nWhite = new Float32Array(BS * BS);
    const rng = new M.RNG(404);
    for (let i = 0; i < nWhite.length; i++) nWhite[i] = rng.next();
    progress(0.15); await G.yield();

    const gd = buildArray(groundDefs(), size);
    T.groundA = arrayTex(gd.A, size, 10, true, aniso);
    T.groundN = arrayTex(gd.N, size, 10, false, aniso);
    progress(0.45); await G.yield();

    const wd = buildArray(wallDefs(), size);
    T.wallA = arrayTex(wd.A, size, 12, true, aniso);
    T.wallN = arrayTex(wd.N, size, 12, false, aniso);
    progress(0.75); await G.yield();

    buildMisc();
    buildSigns();
    buildAds();
    progress(0.9); await G.yield();
    buildInteriors();
    buildDecals();
    buildLeaves();
    progress(1.0); await G.yield();
    nLow = nMid = nHigh = nWhite = null;   // liberar memoria
  };

  T.makeCanvas = makeCanvas;
  T.canvasTex = canvasTex;
  T.dataTex = dataTex;
  T.NEON = NEON;
  T.hexRgb = hexRgb;
  T.fonts = { F_BOLD, F_IMPACT, F_SCRIPT, F_COND, F_MONO, F_SERIF };
})();
