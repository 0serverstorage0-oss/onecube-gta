// ONECUBE — constructor de geometría sobre arrays tipados (rápido, sin objetos intermedios).
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE;

  class GeoBuilder {
    // attrs: { nombre: tamaño }  (además de position y normal, que siempre existen)
    constructor(attrs, vcap) {
      this.names = attrs ? Object.keys(attrs) : [];
      this.sizes = this.names.map((n) => attrs[n]);
      this.ix = {};
      this.names.forEach((n, i) => { this.ix[n] = i; });
      this.cap = vcap || 2048;
      this.n = 0;
      this.pos = new Float32Array(this.cap * 3);
      this.nrm = new Float32Array(this.cap * 3);
      this.arr = this.sizes.map((s) => new Float32Array(this.cap * s));
      this.cur = this.sizes.map((s) => new Float32Array(s));
      this.icap = 4096;
      this.ni = 0;
      this.idx = new Uint32Array(this.icap);
      this.mt = null;      // matriz (16 elementos, orden de columnas) aplicada a cada vértice
      this.flip = false;   // invierte el sentido de los triángulos
    }

    _growV(need) {
      let cap = this.cap;
      while (cap < need) cap *= 2;
      const np = new Float32Array(cap * 3); np.set(this.pos.subarray(0, this.n * 3)); this.pos = np;
      const nn = new Float32Array(cap * 3); nn.set(this.nrm.subarray(0, this.n * 3)); this.nrm = nn;
      for (let a = 0; a < this.arr.length; a++) {
        const na = new Float32Array(cap * this.sizes[a]); na.set(this.arr[a].subarray(0, this.n * this.sizes[a])); this.arr[a] = na;
      }
      this.cap = cap;
    }
    _growI(need) {
      let cap = this.icap;
      while (cap < need) cap *= 2;
      const ni = new Uint32Array(cap); ni.set(this.idx.subarray(0, this.ni)); this.idx = ni;
      this.icap = cap;
    }

    // Fija el valor "actual" de un atributo; se copia en cada vértice emitido a continuación.
    set(name, a, b, c, d) {
      const i = this.ix[name];
      if (i === undefined) return this;
      const cu = this.cur[i];
      cu[0] = a;
      if (cu.length > 1) cu[1] = b;
      if (cu.length > 2) cu[2] = c;
      if (cu.length > 3) cu[3] = d;
      return this;
    }
    setM(e) { this.mt = e || null; return this; }

    v(x, y, z, nx, ny, nz) {
      if (this.n >= this.cap) this._growV(this.n + 1);
      const e = this.mt;
      if (e) {
        const tx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const ty = e[1] * x + e[5] * y + e[9] * z + e[13];
        const tz = e[2] * x + e[6] * y + e[10] * z + e[14];
        let mx = e[0] * nx + e[4] * ny + e[8] * nz;
        let my = e[1] * nx + e[5] * ny + e[9] * nz;
        let mz = e[2] * nx + e[6] * ny + e[10] * nz;
        const l = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
        x = tx; y = ty; z = tz; nx = mx / l; ny = my / l; nz = mz / l;
      }
      const i3 = this.n * 3;
      this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
      this.nrm[i3] = nx; this.nrm[i3 + 1] = ny; this.nrm[i3 + 2] = nz;
      for (let a = 0; a < this.arr.length; a++) {
        const s = this.sizes[a], c = this.cur[a], t = this.arr[a], o = this.n * s;
        for (let k = 0; k < s; k++) t[o + k] = c[k];
      }
      return this.n++;
    }

    tri(a, b, c) {
      if (this.ni + 3 > this.icap) this._growI(this.ni + 3);
      if (this.flip) { const t = b; b = c; c = t; }
      this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
    }
    quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

    // Cuadrilátero plano con normal automática (a,b,c,d en sentido antihorario visto de frente)
    quadP(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = dx - ax, vy = dy - ay, vz = dz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const a = this.v(ax, ay, az, nx, ny, nz), b = this.v(bx, by, bz, nx, ny, nz);
      const c = this.v(cx, cy, cz, nx, ny, nz), d = this.v(dx, dy, dz, nx, ny, nz);
      this.quad(a, b, c, d);
      return a;
    }
    triP(ax, ay, az, bx, by, bz, cx, cy, cz) {
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const a = this.v(ax, ay, az, nx, ny, nz), b = this.v(bx, by, bz, nx, ny, nz), c = this.v(cx, cy, cz, nx, ny, nz);
      this.tri(a, b, c);
    }

    // Caja alineada a ejes. mask: 1:+X 2:-X 4:+Y 8:-Y 16:+Z 32:-Z
    box(x0, y0, z0, x1, y1, z1, mask) {
      if (mask === undefined) mask = 63;
      if (mask & 1) this.quadP(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1);
      if (mask & 2) this.quadP(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
      if (mask & 4) this.quadP(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
      if (mask & 8) this.quadP(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
      if (mask & 16) this.quadP(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
      if (mask & 32) this.quadP(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0);
    }
    // Caja centrada (medias dimensiones) con giro en Y
    obox(cx, cy, cz, hx, hy, hz, yaw, mask) {
      if (!yaw) { this.box(cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz, mask); return; }
      const c = Math.cos(yaw), s = Math.sin(yaw);
      this.boxF(cx, cy, cz, c * hx, 0, -s * hx, 0, hy, 0, s * hz, 0, c * hz, mask);
    }
    // Caja general: centro + tres semiejes (X, Y, Z locales)
    boxF(cx, cy, cz, xx, xy, xz, yx, yy, yz, zx, zy, zz, mask) {
      if (mask === undefined) mask = 63;
      // si la terna de semiejes es levógira se invierte Z para que las caras miren siempre hacia fuera
      if ((xy * yz - xz * yy) * zx + (xz * yx - xx * yz) * zy + (xx * yy - xy * yx) * zz < 0) {
        zx = -zx; zy = -zy; zz = -zz;
        mask = (mask & 15) | ((mask & 16) << 1) | ((mask & 32) >> 1);
      }
      const P = (sx, sy, sz) => [cx + sx * xx + sy * yx + sz * zx, cy + sx * xy + sy * yy + sz * zy, cz + sx * xz + sy * yz + sz * zz];
      const q = (a, b, c, d) => this.quadP(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      const p000 = P(-1, -1, -1), p100 = P(1, -1, -1), p010 = P(-1, 1, -1), p110 = P(1, 1, -1);
      const p001 = P(-1, -1, 1), p101 = P(1, -1, 1), p011 = P(-1, 1, 1), p111 = P(1, 1, 1);
      if (mask & 1) q(p101, p100, p110, p111);
      if (mask & 2) q(p000, p001, p011, p010);
      if (mask & 4) q(p011, p111, p110, p010);
      if (mask & 8) q(p000, p100, p101, p001);
      if (mask & 16) q(p001, p101, p111, p011);
      if (mask & 32) q(p100, p000, p010, p110);
    }

    // Cilindro/cono vertical. r0 abajo, r1 arriba.
    cyl(cx, y0, cz, r0, r1, h, seg, capBottom, capTop) {
      seg = seg || 8;
      const y1 = y0 + h, sl = (r0 - r1) / (h || 1);
      const base = this.n;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const il = 1 / Math.sqrt(1 + sl * sl);
        this.v(cx + c * r0, y0, cz + s * r0, c * il, sl * il, s * il);
        this.v(cx + c * r1, y1, cz + s * r1, c * il, sl * il, s * il);
      }
      for (let i = 0; i < seg; i++) {
        const b0 = base + i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
        this.quad(b1, b0, t0, t1);
      }
      if (capTop && r1 > 0) {
        const c0 = this.v(cx, y1, cz, 0, 1, 0), rb = this.n;
        for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.v(cx + Math.cos(a) * r1, y1, cz + Math.sin(a) * r1, 0, 1, 0); }
        for (let i = 0; i < seg; i++) this.tri(c0, rb + i + 1, rb + i);
      }
      if (capBottom && r0 > 0) {
        const c0 = this.v(cx, y0, cz, 0, -1, 0), rb = this.n;
        for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.v(cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0, 0, -1, 0); }
        for (let i = 0; i < seg; i++) this.tri(c0, rb + i, rb + i + 1);
      }
    }

    // Cilindro entre dos puntos cualesquiera
    cylP(ax, ay, az, bx, by, bz, r0, r1, seg, caps) {
      seg = seg || 6;
      let dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-6) return;
      dx /= len; dy /= len; dz /= len;
      // u perpendicular a d; v = u x d  (así u x v = -d, igual que en cyl)
      let hx = 0, hy = 1, hz = 0;
      if (Math.abs(dy) > 0.95) { hx = 1; hy = 0; }
      const hd = hx * dx + hy * dy + hz * dz;
      let ux = hx - hd * dx, uy = hy - hd * dy, uz = hz - hd * dz;
      const ul = Math.sqrt(ux * ux + uy * uy + uz * uz); ux /= ul; uy /= ul; uz /= ul;
      const vx = uy * dz - uz * dy, vy = uz * dx - ux * dz, vz = ux * dy - uy * dx;
      const sl = (r0 - r1) / len, il = 1 / Math.sqrt(1 + sl * sl);
      const base = this.n;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const rx = c * ux + s * vx, ry = c * uy + s * vy, rz = c * uz + s * vz;
        const nx = (rx + dx * sl) * il, ny = (ry + dy * sl) * il, nz = (rz + dz * sl) * il;
        this.v(ax + rx * r0, ay + ry * r0, az + rz * r0, nx, ny, nz);
        this.v(bx + rx * r1, by + ry * r1, bz + rz * r1, nx, ny, nz);
      }
      for (let i = 0; i < seg; i++) {
        const b0 = base + i * 2;
        this.quad(b0 + 2, b0, b0 + 1, b0 + 3);
      }
      if (caps) {
        if (r1 > 0) {
          const c0 = this.v(bx, by, bz, dx, dy, dz), rb = this.n;
          for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.v(bx + (c * ux + s * vx) * r1, by + (c * uy + s * vy) * r1, bz + (c * uz + s * vz) * r1, dx, dy, dz); }
          for (let i = 0; i < seg; i++) this.tri(c0, rb + i + 1, rb + i);
        }
        if (r0 > 0) {
          const c0 = this.v(ax, ay, az, -dx, -dy, -dz), rb = this.n;
          for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.v(ax + (c * ux + s * vx) * r0, ay + (c * uy + s * vy) * r0, az + (c * uz + s * vz) * r0, -dx, -dy, -dz); }
          for (let i = 0; i < seg; i++) this.tri(c0, rb + i, rb + i + 1);
        }
      }
    }

    // Elipsoide (o casquete entre phi0 y phi1, en fracción 0..1 desde el polo superior)
    sphere(cx, cy, cz, rx, ry, rz, su, sv, phi0, phi1) {
      su = su || 10; sv = sv || 6;
      phi0 = phi0 === undefined ? 0 : phi0; phi1 = phi1 === undefined ? 1 : phi1;
      const base = this.n;
      for (let iv = 0; iv <= sv; iv++) {
        const ph = Math.PI * (phi0 + (phi1 - phi0) * (iv / sv)), sp = Math.sin(ph), cp = Math.cos(ph);
        for (let iu = 0; iu <= su; iu++) {
          const th = (iu / su) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
          const x = sp * ct, y = cp, z = sp * st;
          let nx = x / rx, ny = y / ry, nz = z / rz;
          const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          this.v(cx + x * rx, cy + y * ry, cz + z * rz, nx / l, ny / l, nz / l);
        }
      }
      const w = su + 1;
      for (let iv = 0; iv < sv; iv++) {
        for (let iu = 0; iu < su; iu++) {
          const a = base + iv * w + iu, b = a + 1, d = a + w, c = d + 1;
          this.quad(a, b, c, d);
        }
      }
    }

    // Superficie de revolución alrededor de Y. profile: [[r,y],...] ascendente.
    lathe(profile, cx, cy, cz, seg) {
      seg = seg || 10;
      const np = profile.length;
      // normales 2D suavizadas
      const n2 = [];
      for (let i = 0; i < np; i++) {
        let nr = 0, ny = 0;
        if (i > 0) { const dr = profile[i][0] - profile[i - 1][0], dy = profile[i][1] - profile[i - 1][1]; const l = Math.hypot(dr, dy) || 1; nr += dy / l; ny += -dr / l; }
        if (i < np - 1) { const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1]; const l = Math.hypot(dr, dy) || 1; nr += dy / l; ny += -dr / l; }
        const l = Math.hypot(nr, ny) || 1; n2.push([nr / l, ny / l]);
      }
      const base = this.n;
      for (let i = 0; i < np; i++) {
        for (let s = 0; s <= seg; s++) {
          const a = (s / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
          this.v(cx + c * profile[i][0], cy + profile[i][1], cz + sn * profile[i][0], c * n2[i][0], n2[i][1], sn * n2[i][0]);
        }
      }
      const w = seg + 1;
      for (let i = 0; i < np - 1; i++) {
        for (let s = 0; s < seg; s++) {
          const b0 = base + i * w + s, b1 = b0 + 1, t0 = b0 + w, t1 = t0 + 1;
          this.quad(b1, b0, t0, t1);
        }
      }
    }

    // Tubo a lo largo de una polilínea [[x,y,z],...]
    tube(pts, r, seg) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        this.cylP(a[0], a[1], a[2], b[0], b[1], b[2], r, r, seg || 5, false);
      }
    }

    // Prisma: polígono en planta [[x,z],...] antihorario visto desde arriba (X derecha, Z hacia abajo => horario en pantalla); cierra con tapa superior convexa.
    prism(pts, y0, y1, capTop, capBottom) {
      const n = pts.length;
      let sx = 0, sz = 0;
      for (let i = 0; i < n; i++) { sx += pts[i][0]; sz += pts[i][1]; }
      sx /= n; sz /= n;
      // orientación: área con signo
      let area = 0;
      for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
      const ccw = area < 0; // en planta XZ con Y arriba, area<0 => normales hacia fuera con el orden dado
      for (let i = 0; i < n; i++) {
        const p = ccw ? pts[i] : pts[(n - i) % n];
        const q = ccw ? pts[(i + 1) % n] : pts[(n - i - 1 + n) % n];
        this.quadP(p[0], y0, p[1], q[0], y0, q[1], q[0], y1, q[1], p[0], y1, p[1]);
      }
      if (capTop) {
        const c0 = this.v(sx, y1, sz, 0, 1, 0), rb = this.n;
        for (let i = 0; i < n; i++) this.v(pts[i][0], y1, pts[i][1], 0, 1, 0);
        for (let i = 0; i < n; i++) { const a = rb + i, b = rb + (i + 1) % n; if (ccw) this.tri(c0, a, b); else this.tri(c0, b, a); }
      }
      if (capBottom) {
        const c0 = this.v(sx, y0, sz, 0, -1, 0), rb = this.n;
        for (let i = 0; i < n; i++) this.v(pts[i][0], y0, pts[i][1], 0, -1, 0);
        for (let i = 0; i < n; i++) { const a = rb + i, b = rb + (i + 1) % n; if (ccw) this.tri(c0, b, a); else this.tri(c0, a, b); }
      }
    }

    // Añade otro constructor (plantilla) transformado por la matriz e (o null)
    add(o, e) {
      const need = this.n + o.n;
      if (need > this.cap) this._growV(need);
      if (this.ni + o.ni > this.icap) this._growI(this.ni + o.ni);
      const base = this.n;
      const sp = o.pos, sn = o.nrm, dp = this.pos, dn = this.nrm;
      if (e) {
        for (let i = 0; i < o.n; i++) {
          const s3 = i * 3, d3 = (base + i) * 3;
          const x = sp[s3], y = sp[s3 + 1], z = sp[s3 + 2];
          dp[d3] = e[0] * x + e[4] * y + e[8] * z + e[12];
          dp[d3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          dp[d3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          const nx = sn[s3], ny = sn[s3 + 1], nz = sn[s3 + 2];
          const mx = e[0] * nx + e[4] * ny + e[8] * nz, my = e[1] * nx + e[5] * ny + e[9] * nz, mz = e[2] * nx + e[6] * ny + e[10] * nz;
          const l = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
          dn[d3] = mx / l; dn[d3 + 1] = my / l; dn[d3 + 2] = mz / l;
        }
      } else {
        dp.set(sp.subarray(0, o.n * 3), base * 3);
        dn.set(sn.subarray(0, o.n * 3), base * 3);
      }
      for (let a = 0; a < this.arr.length; a++) {
        const s = this.sizes[a], oi = o.ix[this.names[a]], dst = this.arr[a];
        if (oi !== undefined && o.sizes[oi] === s) {
          dst.set(o.arr[oi].subarray(0, o.n * s), base * s);
        } else {
          const c = this.cur[a];
          for (let i = 0; i < o.n; i++) { const d = (base + i) * s; for (let k = 0; k < s; k++) dst[d + k] = c[k]; }
        }
      }
      const si = o.idx, di = this.idx;
      for (let i = 0; i < o.ni; i++) di[this.ni + i] = si[i] + base;
      this.n += o.n; this.ni += o.ni;
      return base;
    }

    // Sobrescribe un atributo para un rango de vértices (útil tras add())
    fill(name, from, to, a, b, c, d) {
      const i = this.ix[name];
      if (i === undefined) return;
      const s = this.sizes[i], t = this.arr[i], val = [a, b, c, d];
      for (let k = from; k < to; k++) for (let j = 0; j < s; j++) t[k * s + j] = val[j];
    }

    get empty() { return this.n === 0 || this.ni === 0; }

    toGeometry() {
      if (this.empty) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.n * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, this.n * 3), 3));
      for (let a = 0; a < this.arr.length; a++) {
        g.setAttribute(this.names[a], new THREE.BufferAttribute(this.arr[a].slice(0, this.n * this.sizes[a]), this.sizes[a]));
      }
      g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? this.idx.slice(0, this.ni) : new Uint16Array(this.idx.subarray(0, this.ni)), 1));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    }
  }

  // ------------------------------------------------------------------ matrices auxiliares
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  // Devuelve una copia de los 16 elementos de una matriz TRS (giro yaw/pitch/roll en orden YXZ)
  function mat(px, py, pz, yaw, sx, sy, sz, pitch, roll) {
    _e.set(pitch || 0, yaw || 0, roll || 0, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(px, py, pz);
    _s.set(sx === undefined ? 1 : sx, sy === undefined ? (sx === undefined ? 1 : sx) : sy, sz === undefined ? (sx === undefined ? 1 : sx) : sz);
    _m.compose(_p, _q, _s);
    return _m.elements.slice();
  }

  G.Geo = { Builder: GeoBuilder, mat };
})();
