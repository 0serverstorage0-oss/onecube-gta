// ONECUBE — modelos de vehículos: carrocerías generadas por secciones transversales (loft) y rueda instanciable.
// Partes (aPart) según el material de coche: 0 pintura, 1 cristal, 2 plástico, 3 cromo, 4 faro, 5 piloto, 6 bajos, 7 neumático,
// 8 llanta, 9 pintura secundaria, 10 intermitente, 11 sirena roja, 12 sirena azul, 13 matrícula, 14 luz de taxi,
// 15 rejilla, 16 guía cian, 17 guía magenta, 18 guía ámbar.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  const CM = G.CarModels = { list: [], byId: {}, wheelGeo: null, PAINTS: [], speedScale: 0.70 };

  const pw = (pts, z) => {
    if (z <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) { const a = pts[i - 1], c = pts[i]; return a[1] + (c[1] - a[1]) * (z - a[0]) / ((c[0] - a[0]) || 1); }
    return pts[pts.length - 1][1];
  };
  const inR = (r, z) => !!r && z > r[0] && z < r[1];

  function body(d) {
    const b = new G.Geo.Builder({ aPart: 1 }, 6000);
    const L = d.len, HL = L / 2, hw = d.w / 2, NP = 13;
    const N = Math.max(26, Math.round(L / 0.115));
    const corner = d.corner || 0.55, taper = d.taper === undefined ? 0.2 : d.taper, tumble = d.tumble || 0.15, crown = d.crown === undefined ? 0.025 : d.crown;
    const top = (z) => 0.25 * pw(d.top, z - 0.06) + 0.5 * pw(d.top, z) + 0.25 * pw(d.top, z + 0.06);
    const arch = d.wheelR + 0.075, lip = d.clad ? 0.17 : 0.07;
    const X = [], Y = [], Z = [];
    for (let s = 0; s <= N; s++) {
      const z = -HL + L * s / N;
      const u = M.sat((HL - Math.abs(z)) / corner);
      const w = hw * (1 - taper * Math.pow(1 - u, 2.2));
      let sill = d.clear + 0.10 * (1 - u) * (1 - u);
      for (const za of [d.axF, d.axR]) { const dz = Math.abs(z - za); if (dz < arch) sill = Math.max(sill, d.wheelR + Math.sqrt(arch * arch - dz * dz)); }
      const yt = (s === 0 || s === N) ? pw(d.top, z) : top(z);
      const belt = Math.min(M.lerp(d.beltR, d.beltF, s / N), yt - 0.02);
      const g = M.sat((yt - belt) / 0.28);
      const bed = inR(d.bed, z);
      const waist = Math.min(belt - 0.04, d.clear + 0.55 * (belt - d.clear));
      const y1 = Math.max(sill + 0.02, Math.min(sill + lip, waist));
      const y2 = Math.max(waist, y1 + 0.02), y3 = Math.max(belt, y2 + 0.02), y4 = Math.max(yt - M.lerp(0.015, 0.04, g), y3 + 0.005);
      const x4 = w - 0.03 - M.lerp(0.035, tumble, g), yT = Math.max(yt, y4);
      const xs = [w - 0.035, w, w, w - 0.03, x4, x4 - 0.09, 0];
      const ys = [sill, y1, y2, y3, y4, bed ? d.bedY : yT, bed ? d.bedY : yT + crown];
      const rx = [], ry = [];
      for (let k = 0; k <= 6; k++) { rx.push(xs[k]); ry.push(ys[k]); }
      for (let k = 5; k >= 0; k--) { rx.push(-xs[k]); ry.push(ys[k]); }
      X.push(rx); Y.push(ry); Z.push(z);
    }
    // normales suaves por acumulación de caras
    const nrm = new Float32Array((N + 1) * NP * 3);
    const acc = (s, j, x, y, z) => { const o = (s * NP + j) * 3; nrm[o] += x; nrm[o + 1] += y; nrm[o + 2] += z; };
    for (let s = 0; s < N; s++) for (let j = 0; j < NP - 1; j++) {
      const e1x = X[s + 1][j + 1] - X[s][j], e1y = Y[s + 1][j + 1] - Y[s][j], ez = Z[s + 1] - Z[s];
      const e2x = X[s + 1][j] - X[s][j + 1], e2y = Y[s + 1][j] - Y[s][j + 1];
      const nx = e1y * ez - ez * e2y, ny = ez * e2x - e1x * ez, nz = e1x * e2y - e1y * e2x;
      acc(s, j, nx, ny, nz); acc(s, j + 1, nx, ny, nz); acc(s + 1, j + 1, nx, ny, nz); acc(s + 1, j, nx, ny, nz);
    }
    for (let i = 0; i < nrm.length; i += 3) { const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; }
    const partOf = (s, j) => {
      const st = j < 6 ? j : 11 - j, zc = (Z[s] + Z[s + 1]) / 2, tone = inR(d.tone, zc);
      if (st === 0) return d.clad ? 2 : (tone && d.toneLow ? 9 : 0);
      if (st === 1) return tone ? 9 : 0;
      if (st === 2) { if (Math.abs(zc) > HL - 0.26) return 1; return tone && !d.toneLow ? 9 : 0; }
      if (st === 3) { if (!inR(d.side, zc)) return 0; for (const p of d.pillars || []) if (Math.abs(zc - p) < 0.065) return 0; return 1; }
      if (st === 4) return 0;
      if (inR(d.ws, zc) || inR(d.rw, zc)) return 1;
      if (inR(d.bed, zc)) return 2;
      return 0;
    };
    const vtx = (s, j) => { const o = (s * NP + j) * 3; return b.v(X[s][j], Y[s][j], Z[s], nrm[o], nrm[o + 1], nrm[o + 2]); };
    for (let s = 0; s < N; s++) for (let j = 0; j < NP - 1; j++) {
      b.set('aPart', partOf(s, j));
      b.quad(vtx(s, j), vtx(s, j + 1), vtx(s + 1, j + 1), vtx(s + 1, j));
    }
    // frontal y trasera: bandas horizontales troceadas (faros, rejilla, matrícula, pilotos)
    const F = [-1, -0.6, -0.52, -0.17, 0.17, 0.52, 0.6, 1];
    const cap = (s, front) => {
      const z = Z[s], nz = front ? 1 : -1;
      const tbl = [[2, 2, 15, 15, 15, 2, 2], [0, 2, 0, 13, 0, 2, 0],
                   [1, 1, 15, 15, 15, 1, 1]];
      for (let k = 0; k < 6; k++) {
        const x0 = X[s][k], y0 = Y[s][k], x1 = X[s][k + 1], y1 = Y[s][k + 1];
        for (let q = 0; q < 7; q++) {
          b.set('aPart', k < 3 ? tbl[k][q] : 0);
          const a = b.v(F[q] * x0, y0, z, 0, 0, nz), c = b.v(F[q + 1] * x0, y0, z, 0, 0, nz), e = b.v(F[q + 1] * x1, y1, z, 0, 0, nz), f = b.v(F[q] * x1, y1, z, 0, 0, nz);
          if (front) b.quad(a, c, e, f); else b.quad(c, a, f, e);
        }
      }
    };
    cap(N, true); cap(0, false);
    // juntas de puertas (tiras oscuras a ras de chapa) y manillas
    const ringAt = (z, k) => { const f = M.clamp((z + HL) / L * N, 0, N - 1e-4), s = Math.floor(f), t = f - s; return [M.lerp(X[s][k], X[s + 1][k], t), M.lerp(Y[s][k], Y[s + 1][k], t)]; };
    b.set('aPart', 6);
    for (const zs of d.seams || []) for (let k = 0; k < 3; k++) {
      const p0 = ringAt(zs, k), p1 = ringAt(zs, k + 1), e = 0.004, z0 = zs - 0.007, z1 = zs + 0.007;
      b.quadP(p0[0] + e, p0[1], z1, p0[0] + e, p0[1], z0, p1[0] + e, p1[1], z0, p1[0] + e, p1[1], z1);
      b.quadP(-p0[0] - e, p0[1], z0, -p0[0] - e, p0[1], z1, -p1[0] - e, p1[1], z1, -p1[0] - e, p1[1], z0);
    }
    b.set('aPart', d.clad ? 2 : 3);
    for (const zh of d.handles || []) {
      const p = ringAt(zh, 3), hy = p[1] - 0.1;
      for (const sg of [1, -1]) b.box(Math.min(sg * (p[0] - 0.012), sg * (p[0] + 0.02)), hy, zh - 0.075, Math.max(sg * (p[0] - 0.012), sg * (p[0] + 0.02)), hy + 0.032, zh + 0.075);
    }
    trim(b, d, X, Y, Z);
    // bajos (tapa los pasos de rueda) y retrovisores
    b.set('aPart', 6);
    b.box(-(hw - 0.26), d.clear + 0.01, -HL + 0.22, hw - 0.26, Math.min(d.beltR, d.beltF, d.bed ? d.bedY + 0.1 : 9) - 0.14, HL - 0.22);
    b.set('aPart', 2);
    const mz = (d.ws ? d.ws[1] : HL - 1) - 0.1, my = M.lerp(d.beltR, d.beltF, (mz + HL) / L) + 0.03;
    b.box(hw - 0.04, my, mz - 0.04, hw + 0.15, my + 0.11, mz + 0.05); b.box(-hw - 0.15, my, mz - 0.04, -hw + 0.04, my + 0.11, mz + 0.05);
    // extras
    const roofY = Math.max.apply(null, d.top.map((p) => p[1])) + crown;
    const rc = d.side ? (d.side[0] + d.side[1]) / 2 : 0;
    if (d.extra === 'taxi') {
      b.set('aPart', 6); b.box(-0.38, roofY - 0.01, rc - 0.081, 0.38, roofY + 0.204, rc + 0.081);
      b.set('aPart', 18); b.box(-0.39, roofY + 0.197, rc - 0.084, 0.39, roofY + 0.215, rc + 0.084);
      for (const s of [-1,1]) display(b, 'TAXI', s, roofY+0.1, rc+s*0.083, 0.028, 14);
    }
    if (d.extra === 'police') {
      b.set('aPart', 11); b.box(0.07, roofY - 0.01, rc - 0.09, 0.52, roofY + 0.1, rc + 0.09);
      b.set('aPart', 12); b.box(-0.52, roofY - 0.01, rc - 0.09, -0.07, roofY + 0.1, rc + 0.09);
      b.set('aPart', 3); b.box(-0.07, roofY - 0.01, rc - 0.07, 0.07, roofY + 0.08, rc + 0.07);
      b.set('aPart', 2); b.box(-0.55, 0.36, HL - 0.02, 0.55, 0.44, HL + 0.09); b.box(-0.55, 0.6, HL - 0.02, 0.55, 0.66, HL + 0.09);
      b.box(-0.5, 0.36, HL - 0.02, -0.42, 0.72, HL + 0.09); b.box(0.42, 0.36, HL - 0.02, 0.5, 0.72, HL + 0.09);
    }
    if (d.rails) { b.set('aPart', 3); for (const sg of [1, -1]) b.box(sg * (hw - 0.3) - 0.02, roofY - 0.01, d.side[0] + 0.5, sg * (hw - 0.3) + 0.02, roofY + 0.05, d.side[1] - 0.7); }
    if (d.extra === 'bus') {
      for (const s of [-1,1]) {
        b.set('aPart', 6);
        b.boxF(0,roofY-0.43,s*(HL-0.071), 0.89,0,0, 0,0.19,0, 0,0,0.117);
        display(b, '07 NEON', s, roofY-0.43, s*(HL+0.048), 0.056, 16);
      }
    }
    if (d.canFly) {
      // Dos turbinas embutidas en la zaga, derivas y tomas laterales.
      for (const side of [-1, 1]) {
        const x = side * 0.56;
        b.set('aPart', 9);
        b.boxF(side * 0.79, 1.02, -1.76, 0.035, 0, 0, side * 0.09, 0.27, -0.24, 0, 0, 0.32);
        b.cylP(x, 0.68, -HL + 0.44, x, 0.68, -HL - 0.06, 0.3, 0.23, 16, true);
        b.boxF(side * hw, 0.45, -0.06, 0.05, 0, 0, 0, 0.11, -0.1, 0, 0, 0.74);
        b.set('aPart', 3);
        b.cylP(x, 0.68, -HL - 0.06, x, 0.68, -HL - 0.1, 0.23, 0.24, 16, true);
        b.set('aPart', 6);
        b.cylP(x, 0.68, -HL - 0.1, x, 0.68, -HL - 0.11, 0.2, 0.2, 16, true);
        for (let i = 0; i < 4; i++) {
          b.boxF(side * (hw + 0.05), 0.45, -0.48 + i * 0.22, 0.012, 0, 0, 0, 0.09, -0.065, 0, 0, 0.034);
        }
      }
      b.set('aPart', 9);
      b.box(-0.93, 1.1, -2.03, 0.93, 1.15, -1.8);
    }
    return b.toGeometry();
  }

  // Letreros matriciales integrados en la propia malla.
  function display(b, text, side, y, z, pixel, id) {
    const chars = {
      T: [7,2,2,2,2], A: [2,5,7,5,5], X: [5,5,2,5,5], I: [7,2,2,2,7],
      '0': [7,5,5,5,7], '7': [7,1,1,2,2], N: [5,7,7,7,5], E: [7,4,6,4,7], O: [2,5,5,5,2]
    };
    b.set('aPart', id);
    for (let i=0; i<text.length; i++) {
      const rows = chars[text[i]];
      if (!rows) continue;
      for (let j=0; j<5; j++) for (let k=0; k<3; k++) if (rows[j] & (4 >> k)) {
        const x = side * (i*4 + k - text.length*2 + 1)*pixel;
        b.boxF(x, y+(2-j)*pixel, z, pixel*0.44,0,0, 0,pixel*0.44,0, 0,0,0.002, side>0?16:32);
      }
    }
  }

  // Los conductos, pilotos y paneles siguen las cotas de cada modelo. Se
  // hornean en su geometría para conservar el instanciado y las abolladuras.
  function trim(b, d, X, Y, Z) {
    const hw = d.w / 2, hl = d.len / 2, end = X.length - 1;
    const sport = d.id === 'sport', pickup = d.id === 'pickup';
    const bus = d.id === 'bus', van = d.id === 'van';
    const led = d.extra === 'taxi' || pickup ? 18 : sport || van || d.id === 'compact' ? 17 : 16;
    const part = n => b.set('aPart', n);
    // Máscara negra con ópticas de matriz, perfil envolvente y luz de freno.
    for (const front of [true, false]) {
      const k = front ? end : 0, s = front ? 1 : -1;
      const xw = X[k][3], hi = Y[k][3], lo = Y[k][2];
      const lampY = M.lerp(lo, hi, 0.63), z = s * (hl + 0.008);
      const lamp = front ? 4 : 5;
      const face = (mat,x,y,w,h,dz=0) => {
        part(mat);
        b.boxF(x,y,z+s*dz, w/2,0,0, 0,h/2,0, 0,0,0.006, front ? 16 : 32);
      };
      face(front ? led : 17, 0, lampY, xw * 0.99, bus ? 0.041 : 0.021);
      face(6, 0, lampY, 0.21, 0.093, 0.004);
      for (const side of [-1,1]) {
        part(front ? led : 17);
        b.boxF(side * 0.027, lampY, z + s*0.019, 0.015,0,0, side*0.02,0.037,0, 0,0,0.004);
        const sections = bus ? 7 : sport || d.clad ? 4 : 3;
        const step = xw * 0.5 / sections;
        for (let i=0; i<sections; i++) {
          const x = xw * 0.497 + (i+0.5)*step;
          face(lamp, side*x, lampY, step*0.90, front ? 0.046 : 0.053);
          face(lamp, side*x, lampY - 0.061, step*0.72, 0.015);
        }
        face(10, side*xw*0.94, lampY + 0.044, xw*0.09, 0.024);
        // Un perfil con la misma curvatura que la chapa, desde la óptica a la aleta.
        for (let j=0; j<3; j++) {
          const at = k - j*s, to = at-s;
          const x0 = (X[at][3]+0.022)*side, x1 = (X[to][3]+0.022)*side;
          const y0 = M.lerp(Y[at][2], Y[at][3], 0.63);
          const y1 = M.lerp(Y[to][2], Y[to][3], 0.63);
          part(j === 2 ? 10 : lamp);
          b.boxF((x0+x1)/2,(y0+y1)/2,(Z[at]+Z[to])/2, 0.012,0,0, 0,0.017,0,
            (x1-x0)/2,(y1-y0)/2,(Z[to]-Z[at])/2);
        }
      }
      if (!front && d.rearBar) face(5, 0, lampY-0.061, xw, 0.018);
      // Labio inferior y difusor de flujo con dos toberas de impulso.
      const splitterY = d.clear + 0.08;
      part(6);
      b.boxF(0,splitterY,s*(hl-0.065), xw+0.06,0,0, 0,0.037,0, 0,0,0.13);
      for (const side of [-1,1]) {
        if (front) {
          face(led, side*xw*0.67, splitterY, xw*0.55, 0.026, 0.059);
        } else {
          const x = side * d.w * 0.29;
          part(2);
          b.boxF(x,splitterY+0.069,-hl+0.013, 0.154,0,0, 0,0.084,0, 0,0,0.105);
          face(led, x, splitterY+0.069, 0.26, 0.074, 0.083);
          face(6, x, splitterY+0.069, 0.22, 0.041, 0.087);
          part(2);
          for (let j=0;j<3;j++) b.boxF(side*(0.11+0.072*j),splitterY-0.02,-hl+0.045, 0.014,0,0, 0,0.073,0.018, 0,0,0.105);
        }
      }
    }

    const rear = d.axR + d.wheelR + 0.135, front = d.axF - d.wheelR - 0.135;
    const centre = (rear + front) / 2, length = (front - rear)/2;
    for (const side of [-1, 1]) {
      const x = hw * side, outer = side > 0 ? 1 : 2;
      part(6);
      b.boxF(x, d.clear + 0.09, centre, 0.039,0,0, 0,0.118,-0.04, 0,0,length);
      part(led);
      b.boxF(x+0.044*side,d.clear+0.061,centre+0.065, 0.007,0,0, 0,0.017,-0.005, 0,0,length-0.066,outer);
      // Aletas de refrigeración escalonadas y una línea de luz inferior.
      for (let k=0; k<4; k++) {
        part(k ? 2 : led);
        b.boxF(x+0.036*side, d.clear+0.185, rear+0.135+k*0.093,
          0.016,0,0, 0,0.12,0.07, 0,0,0.027);
      }
      // Perfil de las aletas alrededor de los dos pasos de rueda.
      for (const axle of [d.axF, d.axR]) {
        const r = d.wheelR + 0.11;
        for (let j=0; j<8; j++) {
          const a = Math.PI*(j+0.5)/8;
          part(6);
          b.boxF(x, d.wheelR+r*Math.sin(a), axle+r*Math.cos(a),
            0.022,0,0, 0,0.026*Math.sin(a),0.026*Math.cos(a),
            0,r*0.202*Math.cos(a),-r*0.202*Math.sin(a), outer | 4 | 8);
          if (j === 0 || j === 7 || (d.clad && j % 3)) {
            part(led);
            b.boxF(x+side*0.026, d.wheelR+r*Math.sin(a), axle+r*Math.cos(a),
              0.002,0,0, 0,0.012*Math.sin(a),0.012*Math.cos(a),
              0,r*0.165*Math.cos(a),-r*0.165*Math.sin(a), outer);
          }
        }
      }
      if (bus || van) {
        const y = d.beltR - 0.14, deck = bus ? 2.88 : 2.08;
        part(led);
        b.boxF(x, y, 0, 0.008,0,0, 0,0.031,0, 0,0,hl-0.5,outer);
        b.boxF(x-side*0.092, deck, 0, 0.02,0,0, 0,0.033,0, 0,0,hl-0.47);
        for (let k=0;k<5;k++) {
          part(k%2 ? 17 : led);
          b.boxF(x, y-0.25, -hl+0.58+k*0.175, 0.009,0,0, 0,0.135,0.085, 0,0,0.056,outer);
        }
        // Luz de gálibo en los dos extremos del transporte colectivo.
        if (bus) for (const sign of [-1,1]) {
          part(led);
          b.boxF(side*1.065, 2.08, sign*(hl-0.088), 0.025,0,0, -side*0.04,0.73,-sign*0.05, 0,0,0.04);
        }
      }
      if (pickup) {
        part(6);
        b.boxF(side*(hw-0.14),1.16,-1.47, 0.075,0,0, 0,0.069,0, 0,0,0.98);
        part(18);
        b.boxF(side*(hw-0.068),1.16,-1.47, 0.01,0,0, 0,0.022,0, 0,0,0.97, outer);
      }
      if (d.extra === 'taxi' || d.extra === 'police') {
        const police = d.extra === 'police';
        const y = police ? 0.71 : 0.68;
        part(6);
        b.boxF(x, y, centre, 0.008,0,0, 0,0.084,-0.069, 0,0,length);
        for (let j=0; j<12; j++) {
          part(police ? j<6 ? 11 : 12 : 18);
          b.boxF(x+side*0.014, y+(police ? 0 : j%2 ? 0.036 : -0.036), rear+0.068+j*length/6, 0.001,0,0,
            0,police?0.052:0.028,police?-0.043:0, 0,0,0.055,outer);
        }
      }
      if (van || bus) {
        const y = van ? 1.58 : 1.84, h = van ? 0.385 : 0.66;
        const w = hw*(van ? 0.63 : 0.72);
        part(2);
        b.boxF(side*(w*0.5+0.016), y,-hl+0.027, w*0.5,0,0, 0,h,0.016, 0,0,0.055);
        part(1);
        b.boxF(side*(w*0.5+0.016), y,-hl-0.035, w*0.469,0,0, 0,h-0.036,0.016, 0,0,0.012,32);
        part(17);
        for (let j=0; j<5; j++) b.boxF(side*(w-0.06), y+h*0.54-j*0.121,-hl-0.073,
          0.017,0,0, 0,0.049,0, 0,0,0.003,32);
      }
    }
    if (sport || d.extra === 'police') {
      const y = sport ? 1.1 : 1.14;
      part(6);
      b.boxF(0, y, -hl+0.27, hw-0.046,0,0, 0,0.025,0, 0,-0.023,0.117);
      for (const side of [-1,1]) {
        b.boxF(0.59*side, y-0.12, -hl+0.31, 0.021,0,0, 0,0.12,-0.056, 0,0,0.054);
      }
      part(17);
      b.boxF(0,y+0.022,-hl+0.15,hw-0.068,0,0, 0,0.012,0, 0,0,0.008);
    }
  }

  // Rueda unitaria: eje X, radio 1, semiancho 1 (se escala por instancia). Cara exterior hacia +X.
  function wheel() {
    const b = new G.Geo.Builder({ aPart: 1 }, 1200);
    b.setM([0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    b.set('aPart', 7); b.lathe([[0, -1], [0.9, -1], [1, -0.78], [1, 0.78], [0.9, 1], [0.62, 1]], 0, 0, 0, 20);
    b.set('aPart', 8); b.lathe([[0.62, 1], [0.6, 0.7], [0.2, 0.58], [0, 0.66]], 0, 0, 0, 20);
    b.set('aPart', 6);
    for (let k = 0; k < 5; k++) { const a = k * M.TAU / 5; b.boxF(Math.cos(a) * 0.4, 0.62, Math.sin(a) * 0.4, Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13, 0, 0.07, 0, -Math.sin(a) * 0.07, 0, Math.cos(a) * 0.07); }
    b.set('aPart', 3); b.cyl(0, 0.6, 0, 0.1, 0.08, 0.12, 8, false, true);
    b.set('aPart', 16);
    b.lathe([[0.70,1.012],[0.672,1.012]], 0, 0, 0, 20);
    b.cyl(0, 0.73, 0, 0.068, 0.068, 0.012, 8, false, true);
    b.setM(null);
    return b.toGeometry();
  }

  const SEDAN = {
    len: 4.65, w: 1.82, h: 1.44, wheelR: 0.33, wheelW: 0.22, axF: 1.42, axR: -1.38, clear: 0.2,
    top: [[-2.325, 0.74], [-2.27, 0.96], [-1.5, 1.0], [-0.92, 1.42], [0.12, 1.44], [0.98, 1.0], [2.05, 0.87], [2.27, 0.8], [2.325, 0.66]],
    beltR: 0.97, beltF: 0.9, side: [-1.42, 0.93], pillars: [-0.28], ws: [0.2, 0.95], rw: [-1.45, -0.98], seams: [0.96, -0.28, -1.16], handles: [-0.08, -0.96]
  };
  const DEFS = [
    Object.assign({}, SEDAN, { id: 'sedan', label: 'Costa (sedán)', accel: 5.8, vmax: 46, brake: 12, grip: 9.6, steer: 0.6, mass: 1.25, engine: 'car', weight: 26 }),
    { id: 'compact', label: 'Chispa (compacto)', len: 3.95, w: 1.72, h: 1.48, wheelR: 0.31, wheelW: 0.21, axF: 1.25, axR: -1.22, clear: 0.2,
      top: [[-1.975, 0.76], [-1.93, 1.04], [-1.76, 1.4], [-1.3, 1.48], [0.05, 1.48], [0.82, 1.0], [1.7, 0.88], [1.92, 0.8], [1.975, 0.64]],
      beltR: 1.0, beltF: 0.9, side: [-1.66, 0.78], pillars: [-0.25, -1.08], ws: [0.1, 0.8], rw: [-1.94, -1.74], seams: [0.8, -0.25, -1.02], handles: [-0.06, -0.84],
      accel: 5.2, vmax: 40, brake: 11.5, grip: 9.6, steer: 0.64, mass: 1.0, engine: 'car', weight: 22 },
    { id: 'sport', label: 'Relámpago (deportivo)', len: 4.45, w: 1.92, h: 1.24, wheelR: 0.34, wheelW: 0.28, axF: 1.4, axR: -1.3, clear: 0.14, tumble: 0.2, rearBar: true,
      top: [[-2.225, 0.7], [-2.17, 0.9], [-1.55, 0.98], [-0.75, 1.22], [-0.05, 1.24], [0.75, 0.9], [1.95, 0.74], [2.17, 0.66], [2.225, 0.52]],
      beltR: 0.9, beltF: 0.76, side: [-0.95, 0.7], pillars: [], ws: [0.0, 0.72], rw: [-1.5, -0.8], seams: [0.74, -0.5], handles: [-0.3],
      accel: 9.2, vmax: 68, brake: 15, grip: 12.8, steer: 0.56, mass: 1.2, engine: 'sport', weight: 6 },
    { id: 'suv', label: 'Sierra (todoterreno)', len: 4.72, w: 1.94, h: 1.72, wheelR: 0.38, wheelW: 0.26, axF: 1.45, axR: -1.4, clear: 0.27, clad: true, rails: true,
      top: [[-2.36, 0.9], [-2.3, 1.25], [-2.15, 1.66], [-1.6, 1.72], [0.1, 1.72], [0.95, 1.22], [2.05, 1.08], [2.3, 1.0], [2.36, 0.8]],
      beltR: 1.16, beltF: 1.08, side: [-2.05, 0.9], pillars: [-0.25, -1.25], ws: [0.18, 0.92], rw: [-2.31, -2.12], seams: [0.93, -0.25, -1.22], handles: [-0.05, -1.03],
      accel: 5.4, vmax: 44, brake: 11, grip: 8.8, steer: 0.58, mass: 1.7, engine: 'car', weight: 16 },
    { id: 'pickup', label: 'Mulero (pickup)', len: 5.35, w: 1.96, h: 1.8, wheelR: 0.4, wheelW: 0.27, axF: 1.75, axR: -1.6, clear: 0.3, clad: true,
      top: [[-2.675, 0.95], [-2.63, 1.15], [-0.42, 1.15], [-0.3, 1.78], [0.75, 1.8], [1.55, 1.28], [2.4, 1.14], [2.62, 1.05], [2.675, 0.85]],
      bed: [-2.55, -0.42], bedY: 0.82, beltR: 1.15, beltF: 1.12, side: [-0.2, 1.5], pillars: [0.62], ws: [0.8, 1.52], rw: [-0.42, -0.3], seams: [1.53, 0.62, -0.24, -0.43], handles: [0.82, -0.04],
      accel: 5.0, vmax: 41, brake: 10.5, grip: 8.4, steer: 0.56, mass: 1.9, engine: 'truck', weight: 8 },
    { id: 'van', label: 'Reparto (furgoneta)', len: 5.15, w: 2.0, h: 2.25, wheelR: 0.36, wheelW: 0.25, axF: 1.75, axR: -1.55, clear: 0.24, tumble: 0.08,
      top: [[-2.575, 0.9], [-2.54, 2.1], [-2.3, 2.22], [1.2, 2.22], [1.75, 1.75], [2.2, 1.25], [2.5, 1.1], [2.575, 0.82]],
      beltR: 1.2, beltF: 1.12, side: [0.55, 1.72], pillars: [], ws: [1.25, 2.15], tone: [-2.4, 0.45], seams: [1.75, 0.5, -0.85], handles: [0.7, -0.65],
      accel: 4.2, vmax: 36, brake: 10, grip: 7.8, steer: 0.55, mass: 2.2, engine: 'truck', weight: 8 },
    { id: 'bus', label: 'Línea 7 (autobús)', len: 10.6, w: 2.5, h: 3.05, wheelR: 0.48, wheelW: 0.32, axF: 3.4, axR: -3.0, clear: 0.32, tumble: 0.05, taper: 0.1, corner: 0.5, extra: 'bus',
      top: [[-5.3, 1.0], [-5.27, 2.9], [-5.0, 3.05], [4.6, 3.05], [5.05, 2.9], [5.27, 1.9], [5.3, 1.0]],
      beltR: 1.35, beltF: 1.3, side: [-4.9, 4.7], pillars: [-3.6, -2.15, -0.7, 0.75, 2.2, 3.65], ws: [5.0, 5.29], tone: [-5.3, 5.3], toneLow: true, seams: [4.72, 3.7, 1.25, 0.1], exhaust: false,
      accel: 2.7, vmax: 27, brake: 8, grip: 6.5, steer: 0.62, mass: 6, engine: 'bus', weight: 3, paint: 0x0f7f86, paint2: 0xf2efe6 },
    Object.assign({}, SEDAN, { id: 'taxi', label: 'Taxi OneCube', extra: 'taxi', accel: 6.0, vmax: 47, brake: 12, grip: 9.8, steer: 0.6, mass: 1.25, engine: 'car', weight: 9, paint: 0xe6b012 }),
    Object.assign({}, SEDAN, { id: 'police', label: 'Patrulla', extra: 'police', tone: [-0.98, 0.98], accel: 8.0, vmax: 58, brake: 14, grip: 11.5, steer: 0.6, mass: 1.4, engine: 'sport', weight: 2, paint: 0x10182a, paint2: 0xf0f0ee }),
    { id: 'aero', label: 'Aero OneCube', canFly: true, len: 4.6, w: 2.02, h: 1.32, wheelR: 0.34, wheelW: 0.26, axF: 1.45, axR: -1.36, clear: 0.2,
      top: [[-2.3, 0.88], [-2.23, 1.0], [-1.65, 1.01], [-0.65, 1.29], [-0.15, 1.29], [1.08, 0.85], [2.15, 0.69], [2.3, 0.51]],
      beltR: 0.95, beltF: 0.74, side: [-1.36, 1.0], ws: [-0.1, 1.07], rw: [-1.56, -0.68], seams: [-0.86, 0.88], tone: [-2.3, -1.72], tumble: 0.24, rearBar: true, exhaust: false,
      accel: 8.4, vmax: 63, brake: 14, grip: 12.1, steer: 0.59, mass: 1.35, engine: 'sport', weight: 0, paint: 0x07dbed, paint2: 0x172045 }
  ];

  CM.init = function () {
    CM.PAINTS = [0xe9f4f8, 0xaab6d3, 0x344573, 0x67729d, 0x29223c, 0x0c1021, 0xc93153, 0x641749, 0x316cd4, 0x192753, 0x067b89, 0x3f207a, 0xde4f1b, 0xae378b, 0x65c8e8, 0xe4a206].map(M.hex);
    CM.wheelGeo = wheel();
    let total = 0;
    for (const preset of DEFS.concat(G.Flota?.models || [])) {
      const d = { ...preset, vmax: preset.vmax * CM.speedScale };
      if (d.canFly && G.AeroModel?.ready) G.AeroModel.fit(d);
      else if (!d.fleet) d.geo = body(d);
      d.wb = d.axF - d.axR; d.wx ??= d.w / 2 - d.wheelW / 2 - 0.015;
      d.invInertia = 12 / (d.mass * (d.len * d.len + d.w * d.w));
      d.bbR = Math.hypot(d.len / 2, d.w / 2);
      d.topAt = (z) => (inR(d.bed, z) ? d.bedY : pw(d.top, z));
      d.paintL = d.paint !== undefined ? M.hex(d.paint) : null;
      d.paint2L = M.hex(d.paint2 !== undefined ? d.paint2 : 0x293752);
      total += d.weight; d.idx = CM.list.length;
      CM.list.push(d); CM.byId[d.id] = d;
    }
    CM.totalWeight = total;
  };
  // Modelo al azar según pesos (exclude: ids que no deben salir)
  CM.pick = function (rng, exclude) {
    for (let tries = 0; tries < 8; tries++) {
      let r = rng.next() * CM.totalWeight;
      for (const d of CM.list) { if (!d.weight) continue; r -= d.weight; if (r <= 0) { if (!exclude || exclude.indexOf(d.id) < 0) return d; break; } }
    }
    return CM.byId.sedan;
  };
})();
