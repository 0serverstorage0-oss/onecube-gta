// ONECUBE — efectos: partículas (humo, chispas, agua, polvo, helio), escombros del mobiliario roto, fuentes, bocas de riego,
// marcas de neumático, balizas de misión y las reacciones visuales/sonoras a los eventos del juego.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M;
  let C, W, V, R, scene;
  const FX = G.FX = {};

  // ------------------------------------------------------------------ partículas (dos nubes de puntos: mezcla alfa y aditiva)
  const VERT = /* glsl */`
attribute vec4 aCol;
attribute float aSize;
varying vec4 vCol;
uniform float uScale;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uScale / max(0.2, -mv.z), uScale * 0.085);
  vCol = aCol;
}`;
  const FRAG = /* glsl */`
varying vec4 vCol;
uniform vec3 uLit;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(1.0, 0.0, dot(d, d) * 4.0);
  gl_FragColor = vec4(vCol.rgb * uLit, vCol.a * a * a);
}`;
  function Cloud(cap, additive) {
    const o = {
      cap: cap, n: 0, pos: new Float32Array(cap * 3), col: new Float32Array(cap * 4), size: new Float32Array(cap),
      vel: new Float32Array(cap * 3), life: new Float32Array(cap), max: new Float32Array(cap), s0: new Float32Array(cap), s1: new Float32Array(cap),
      a0: new Float32Array(cap), grav: new Float32Array(cap), drag: new Float32Array(cap), floor: new Float32Array(cap)
    };
    const g = new THREE.BufferGeometry();
    const dyn = (arr, s) => { const a = new THREE.BufferAttribute(arr, s); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', o.aPos = dyn(o.pos, 3)); g.setAttribute('aCol', o.aCol = dyn(o.col, 4)); g.setAttribute('aSize', o.aSize = dyn(o.size, 1));
    o.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 800 }, uLit: { value: new THREE.Vector3(1, 1, 1) } },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    o.pts = new THREE.Points(g, o.mat);
    o.pts.frustumCulled = false; o.pts.layers.set(G.L.FX); o.pts.renderOrder = additive ? 12 : 11;
    g.setDrawRange(0, 0);
    return o;
  }
  let smoke, glow;
  // tipo: [nube (0 alfa, 1 aditiva), r, g, b, a, tamaño inicial, tamaño final, vida mín, vida máx, gravedad, rozamiento]
  const KIND = {
    smoke: [0, 0.80, 0.80, 0.84, 0.30, 0.45, 2.3, 0.8, 1.6, -0.5, 1.6],
    dark: [0, 0.07, 0.07, 0.08, 0.50, 0.40, 2.8, 1.4, 2.4, -1.5, 0.8],
    dust: [0, 0.55, 0.49, 0.40, 0.28, 0.40, 1.9, 0.6, 1.3, -0.2, 2.2],
    leaf: [0, 0.35, 0.53, 0.13, 0.95, 0.14, 0.06, 1.1, 2.1, 5, 0.75],
    water: [0, 0.82, 0.90, 1.00, 0.55, 0.14, 0.36, 0.7, 1.5, 12, 0.15],
    spray: [0, 0.81, 0.95, 1.00, 0.92, 0.078, 0.032, 0.28, 0.82, 9.81, 0.52],
    mist: [0, 0.80, 0.86, 0.94, 0.11, 0.60, 2.2, 0.5, 1.1, 0.5, 1.5],
    spark: [1, 3.4, 1.7, 0.5, 1.0, 0.13, 0.02, 0.25, 0.75, 11, 0.6],
    helio: [1, 4.2, 2.3, 0.5, 1.0, 0.19, 0.02, 0.6, 1.5, -1.2, 1.1],
    cyan: [1, 0.5, 2.6, 4.0, 1.0, 0.17, 0.02, 0.5, 1.2, -0.6, 1.2],
    sprint: [1, 0.14, 3.3, 5.6, 1.0, 0.145, 0.012, 0.15, 0.37, -0.65, 1.3],
    ion: [1, 5.1, 0.21, 2.1, 1.0, 0.104, 0.008, 0.14, 0.28, 0.3, 1.3],
    ember: [1, 4.0, 0.7, 0.3, 1.0, 0.22, 0.03, 0.5, 1.3, -0.8, 1.0],
    flame: [1, 5.2, 1.22, 0.16, 0.88, 1.55, 0.64, 0.24, 0.68, -4.2, 2.8],
    flash: [1, 8.0, 5.6, 1.9, 1.0, 1.3, 2.2, 0.12, 0.24, -0.7, 3.0]
  };
  // Emite n partículas en (x,y,z) con velocidad base (vx,vy,vz) y dispersión sp. floorY: altura a la que mueren (agua).
  FX.emit = function (kind, x, y, z, n, vx, vy, vz, sp, floorY, pr) {
    const k = KIND[kind]; if (!k) return;
    const c = k[0] ? glow : smoke; if (!c) return;
    pr = pr || 0;
    for (let q = 0; q < n; q++) {
      let i = c.n;
      if (i >= c.cap) i = (Math.random() * c.cap) | 0; else c.n++;
      const i3 = i * 3, i4 = i * 4;
      c.pos[i3] = x + (Math.random() - 0.5) * pr; c.pos[i3 + 1] = y + (Math.random() - 0.5) * pr * 0.5; c.pos[i3 + 2] = z + (Math.random() - 0.5) * pr;
      c.vel[i3] = (vx || 0) + (Math.random() - 0.5) * 2 * sp; c.vel[i3 + 1] = (vy || 0) + (Math.random() - 0.5) * 2 * sp; c.vel[i3 + 2] = (vz || 0) + (Math.random() - 0.5) * 2 * sp;
      const sh = 0.8 + Math.random() * 0.4;
      c.col[i4] = k[1] * sh; c.col[i4 + 1] = k[2] * sh; c.col[i4 + 2] = k[3] * sh; c.col[i4 + 3] = 0;
      c.a0[i] = k[4]; c.s0[i] = k[5] * (0.75 + Math.random() * 0.5); c.s1[i] = k[6] * (0.75 + Math.random() * 0.5);
      c.max[i] = c.life[i] = k[7] + Math.random() * (k[8] - k[7]); c.grav[i] = k[9]; c.drag[i] = k[10];
      c.floor[i] = floorY === undefined ? -1e9 : floorY;
    }
  };
  function stepCloud(c, dt) {
    let n = c.n;
    for (let i = 0; i < n; i++) {
      c.life[i] -= dt;
      const i3 = i * 3;
      if (c.life[i] <= 0 || c.pos[i3 + 1] < c.floor[i]) {           // muere: la última ocupa su hueco
        n--;
        if (i < n) {
          const j3 = n * 3, i4 = i * 4, j4 = n * 4;
          c.pos[i3] = c.pos[j3]; c.pos[i3 + 1] = c.pos[j3 + 1]; c.pos[i3 + 2] = c.pos[j3 + 2];
          c.vel[i3] = c.vel[j3]; c.vel[i3 + 1] = c.vel[j3 + 1]; c.vel[i3 + 2] = c.vel[j3 + 2];
          c.col[i4] = c.col[j4]; c.col[i4 + 1] = c.col[j4 + 1]; c.col[i4 + 2] = c.col[j4 + 2];
          c.life[i] = c.life[n]; c.max[i] = c.max[n]; c.s0[i] = c.s0[n]; c.s1[i] = c.s1[n]; c.a0[i] = c.a0[n]; c.grav[i] = c.grav[n]; c.drag[i] = c.drag[n]; c.floor[i] = c.floor[n];
          i--;
        }
        continue;
      }
      const dr = Math.exp(-c.drag[i] * dt);
      c.vel[i3] *= dr; c.vel[i3 + 2] *= dr; c.vel[i3 + 1] = c.vel[i3 + 1] * dr - c.grav[i] * dt;
      c.pos[i3] += c.vel[i3] * dt; c.pos[i3 + 1] += c.vel[i3 + 1] * dt; c.pos[i3 + 2] += c.vel[i3 + 2] * dt;
      const t = 1 - c.life[i] / c.max[i];
      c.size[i] = c.s0[i] + (c.s1[i] - c.s0[i]) * t;
      c.col[i * 4 + 3] = c.a0[i] * Math.min(1, t * 8) * (1 - t) * (1 - t * 0.3);
    }
    c.n = n;
    c.pts.geometry.setDrawRange(0, n);
    c.aPos.needsUpdate = c.aCol.needsUpdate = c.aSize.needsUpdate = true;
  }

  // ------------------------------------------------------------------ escombros del mobiliario roto
  const debris = [];
  const _q2 = new THREE.Quaternion(), _ax = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function addDebris(br, vx, vz, power) {
    const Kit = G.Kit;
    if (!Kit || !Kit.debris) return;
    let mesh;
    try { mesh = Kit.debris(br); } catch (e) { return; }
    const ex = br.extra || {}, y = ex.y !== undefined ? ex.y : C.groundY(br.x, br.z), h = ex.h || 1, mass = ex.mass || 1;
    const grp = new THREE.Group(), d = { grp, t: 0, h };
    mesh.position.y = -h / 2; mesh.rotation.y = br.yaw; grp.add(mesh);
    const k = Math.min(1, 0.75 / Math.sqrt(mass));
    d.px = br.x; d.py = y + h / 2; d.pz = br.z;
    grp.position.set(d.px, d.py, d.pz);
    d.vx = vx * k * (0.8 + Math.random() * 0.4) + (Math.random() - 0.5) * 2; d.vz = vz * k * (0.8 + Math.random() * 0.4) + (Math.random() - 0.5) * 2;
    d.vy = (2.5 + Math.min(7, power * 0.22)) * (0.7 + Math.random() * 0.6);
    d.wx = (Math.random() - 0.5) * 9; d.wy = (Math.random() - 0.5) * 5; d.wz = (Math.random() - 0.5) * 9; d.rest = false;
    scene.add(grp);
    debris.push(d);
    if (debris.length > 40) { const o = debris.shift(); scene.remove(o.grp); }
  }
  function stepDebris(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i]; d.t += dt;
      const life = 9;
      if (d.t > life) { scene.remove(d.grp); debris.splice(i, 1); continue; }
      if (!d.rest) {
        d.vy -= 20 * dt; d.px += d.vx * dt; d.py += d.vy * dt; d.pz += d.vz * dt;
        const gy = Math.max(C.groundY(d.px, d.pz), -3) + Math.min(0.3, d.h * 0.3);
        if (d.py < gy) {
          d.py = gy;
          if (d.vy < -2.5) { d.vy = -d.vy * 0.32; d.vx *= 0.6; d.vz *= 0.6; d.wx *= 0.5; d.wz *= 0.5; d.wy *= 0.5; }
          else { d.vy = 0; d.vx *= Math.exp(-6 * dt); d.vz *= Math.exp(-6 * dt); d.wx *= Math.exp(-7 * dt); d.wz *= Math.exp(-7 * dt); d.wy *= Math.exp(-7 * dt); if (Math.abs(d.vx) + Math.abs(d.vz) < 0.15) d.rest = true; }
        }
        _q2.setFromAxisAngle(_ax.set(1, 0, 0), d.wx * dt); d.grp.quaternion.premultiply(_q2);
        _q2.setFromAxisAngle(_up, d.wy * dt); d.grp.quaternion.premultiply(_q2);
        _q2.setFromAxisAngle(_ax.set(0, 0, 1), d.wz * dt); d.grp.quaternion.premultiply(_q2);
        d.grp.position.set(d.px, d.py, d.pz);
      }
      const s = M.sat((life - d.t) / 0.45);
      if (s < 1) d.grp.scale.setScalar(Math.max(0.001, s));
    }
  }

  // ------------------------------------------------------------------ marcas de neumático
  const SKN = 1400;
  let skMesh = null, skPos = null, skI = 0, skCount = 0;
  const skW = new Map();
  function skidQuad(ax, az, bx, bz, w, y) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w, nz = dx / l * w, o = skI * 18;
    const p = skPos;
    p[o] = ax + nx; p[o + 1] = y; p[o + 2] = az + nz; p[o + 3] = ax - nx; p[o + 4] = y; p[o + 5] = az - nz; p[o + 6] = bx - nx; p[o + 7] = y; p[o + 8] = bz - nz;
    p[o + 9] = ax + nx; p[o + 10] = y; p[o + 11] = az + nz; p[o + 12] = bx - nx; p[o + 13] = y; p[o + 14] = bz - nz; p[o + 15] = bx + nx; p[o + 16] = y; p[o + 17] = bz + nz;
    skI = (skI + 1) % SKN; skCount = Math.min(SKN, skCount + 1);
    skMesh.geometry.setDrawRange(0, skCount * 6);
    skMesh.geometry.attributes.position.needsUpdate = true;
  }
  function skids(v) {
    const d = v.def, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    let st = skW.get(v.id);
    const on = v.skid > 0.34 && !v.airborne && v.lift < 0.05 && !v.sunk && !v.offroad && v.y < 0.4;
    if (!on) { if (st) st.on = false; return; }
    if (!st) { st = { on: false, x: [0, 0], z: [0, 0] }; skW.set(v.id, st); if (skW.size > 24) skW.delete(skW.keys().next().value); }
    for (let k = 0; k < 2; k++) {
      const sx = k ? -d.wx : d.wx, x = v.x + sy * d.axR + cy * sx, z = v.z + cy * d.axR - sy * sx;
      if (st.on) { const dd = M.dist2(x, z, st.x[k], st.z[k]); if (dd < 0.09) continue; if (dd < 9) skidQuad(st.x[k], st.z[k], x, z, d.wheelW * 0.42, v.y + 0.013); }
      st.x[k] = x; st.z[k] = z;
    }
    st.on = true;
  }

  // ------------------------------------------------------------------ balizas (misiones, puntos de control)
  const BEAM_FRAG = /* glsl */`
varying vec2 vUv;
uniform vec3 uColor;
uniform float uTime;
uniform float uA;
void main() {
  float up = pow(1.0 - vUv.y, 2.2);
  float bands = 0.75 + 0.25 * sin(vUv.y * 90.0 - uTime * 5.0);
  gl_FragColor = vec4(uColor * (up * bands * 1.7 + 0.05), 1.0) * uA;
}`;
  const RING_FRAG = /* glsl */`
varying vec2 vUv;
uniform vec3 uColor;
uniform float uTime;
uniform float uA;
void main() {
  float a = atan(vUv.y - 0.5, vUv.x - 0.5);
  float dash = 0.55 + 0.45 * step(0.5, fract(a * 3.8197 + uTime * 0.6));
  gl_FragColor = vec4(uColor * (2.2 * dash), 1.0) * uA;
}`;
  const MK_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  let beamGeo = null, ringGeo = null;
  const markers = [];
  // Baliza luminosa: columna de luz + anillo en el suelo. Devuelve { set(x,z,r), color(hex), show(bool), remove() }
  FX.marker = function (x, z, r, color) {
    if (!beamGeo) { beamGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true); beamGeo.translate(0, 0.5, 0); ringGeo = new THREE.RingGeometry(0.86, 1, 56); ringGeo.rotateX(-Math.PI / 2); }
    const mk = (frag) => new THREE.ShaderMaterial({
      vertexShader: MK_VERT, fragmentShader: frag, uniforms: { uColor: { value: new THREE.Color(color || 0xffb43a) }, uTime: G.uni.uTime, uA: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    const beam = new THREE.Mesh(beamGeo, mk(BEAM_FRAG)), ring = new THREE.Mesh(ringGeo, mk(RING_FRAG)), grp = new THREE.Group();
    grp.add(beam); grp.add(ring);
    for (const m of [beam, ring]) { m.layers.set(G.L.FX); m.frustumCulled = false; m.renderOrder = 10; }
    scene.add(grp);
    const h = {
      grp: grp, x: x, z: z, r: r || 3, beam: beam,
      set(nx, nz, nr) {
        h.x = nx; h.z = nz; if (nr) h.r = nr;
        const y = Math.max(C.groundY(nx, nz), C.SEA) + 0.06;
        grp.position.set(nx, y, nz); beam.scale.set(h.r * 0.92, 46, h.r * 0.92); ring.scale.set(h.r, 1, h.r);
        return h;
      },
      color(c) { beam.material.uniforms.uColor.value.set(c); ring.material.uniforms.uColor.value.set(c); return h; },
      show(on) { grp.visible = !!on; return h; },
      remove() { scene.remove(grp); beam.material.dispose(); ring.material.dispose(); const i = markers.indexOf(h); if (i >= 0) markers.splice(i, 1); }
    };
    markers.push(h);
    return h.set(x, z, r);
  };

  // ------------------------------------------------------------------ emisores continuos
  const jets = [];            // bocas de riego rotas
  let acc = 0;
  function fountains(dt, cx, cz, scale) {
    for (const f of C.fountains) {
      const d2 = M.dist2(f.x, f.z, cx, cz);
      if (f.update) f.update(dt, d2, scale);
      else if (d2 < 130 * 130) {
        const rate = d2 > 60 * 60 ? 35 : 70;
        FX.emit('water', f.x, f.y + 0.1, f.z, Math.max(1, Math.round(rate * dt)), 0, Math.sqrt(24 * f.h), 0, 0.5, f.y - 0.2);
      }
    }
  }

  // Muestreo por distancia. Dos estelas estrechas y chispas dispersas que
  // se separan de cada talón. Las partículas viejas se apagan en su posición.
  let sprintLeft = 0;
  function sprintTrail(p, dt) {
    if (p.state !== 'foot' || !p.running || !p.sprint || p.speed < 5) { sprintLeft = 0; return; }
    const dx = p.vx / p.speed, dz = p.vz / p.speed;
    sprintLeft += Math.min(1.2, dt * p.speed);
    while (sprintLeft >= 0.072) {
      sprintLeft -= 0.072;
      const offset = 0.18 + sprintLeft;
      for (const side of [-1, 1]) {
        const spread = side * (0.21 + 0.05 * Math.sin(p.phase * 2));
        const x = p.x + dz * spread - dx * offset, z = p.z - dx * spread - dz * offset;
        const y = p.y + 0.16 + 0.18 * Math.max(0, side * Math.sin(p.phase));
        FX.emit('sprint', x, y, z, 1, dz * spread * 2, 0.57, -dx * spread * 2, 0.21);
        if (Math.random() < 0.43) FX.emit('ion', x, y + Math.random() * 0.67, z, 1,
          dz * side * 1.2, 0.83, -dx * side * 1.2, 0.91);
      }
    }
  }

  // Oleaje de contacto. Ventana de 20 m anclada al mundo mientras hay ondas.
  const WATER_DT = 1 / 30;
  let wake, waterClock = 0, lastStride = 0, inSea = false;
  const wetCars = [];
  function makeWake() {
    const N = 112, cell = 0.18, half = (N - 1) / 2, area = G.uni.uWakeArea.value;
    let h = new Float32Array(N * N), prev = new Float32Array(N * N), life = 0;
    const foam = new Float32Array(N * N), damping = new Float32Array(N * N);
    const data = new Uint8ClampedArray(N * N * 4);
    for (let j = 0; j < data.length; j += 4) data[j] = data[j + 1] = data[j + 3] = 128;
    const tex = G.uni.uWakeTex.value = new THREE.DataTexture(new Uint8Array(data.buffer), N, N);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    // La última fila de cada lado une la zona densa al horizonte sin otra capa de agua.
    const sea = G.CitySpecial.sea, flat = sea.geometry, origin = sea.position.clone();
    const span = (N + 1) * cell, grid = new THREE.PlaneGeometry(span, span, N + 1, N + 1);
    const pos = grid.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = i % (N + 2), z = Math.floor(i / (N + 2));
      if (x === 0 || x === N + 1) pos.setX(i, x ? 9000 : -9000);
      if (z === 0 || z === N + 1) pos.setY(i, z ? -9000 : 9000);
    }
    grid.rotateX(-Math.PI / 2);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const edge = Math.min(x, z, N - 1 - x, N - 1 - z);
      damping[z * N + x] = M.smooth(0, 9, edge);
    }
    function shift(a, dx, dz) {
      if (Math.abs(dx) >= N || Math.abs(dz) >= N) { a.fill(0); return; }
      // Copia por filas, en el orden que no pisa las que aún faltan.
      for (let i = 0; i < N; i++) {
        const z = dz < 0 ? N - i - 1 : i, dest = z * N, from = (z + dz) * N;
        if (z + dz < 0 || z + dz >= N) a.fill(0, dest, dest + N);
        else if (dx >= 0) a.copyWithin(dest, from + dx, from + N).fill(0, dest + N - dx, dest + N);
        else a.copyWithin(dest - dx, from, from + N + dx).fill(0, dest, dest - dx);
      }
      a.fill(0, 0, N).fill(0, N * (N - 1));
    }
    function center(p, medium) {
      const dx = Math.round((p.x - area.x) / cell), dz = Math.round((p.z - area.y) / cell);
      if (medium !== area.w) { h.fill(0); prev.fill(0); foam.fill(0); }
      else if (Math.max(Math.abs(dx), Math.abs(dz)) < 12) return;
      else { shift(h, dx, dz); shift(prev, dx, dz); shift(foam, dx, dz); }
      area.set(area.x + dx * cell, area.y + dz * cell, 1 / (N * cell), medium);
      sea.geometry = medium === 1 ? grid : flat;
      if (medium === 1) sea.position.set(area.x, C.SEA, area.y);
      else sea.position.copy(origin);
      sea.updateMatrix();
    }
    function push(x, z, radius, strength, bubbles, medium) {
      const p = G.Player.vehicle || G.Player;
      if (M.dist2(x, z, p.x, p.z) > 64) return;
      center(p, medium);
      life = medium > 0 ? 3.2 : 1.25;
      const cx = (x - area.x) / cell + half, cz = (z - area.y) / cell + half, r = radius / cell;
      for (let j = Math.max(1, Math.ceil(cz - r)); j <= Math.min(N - 2, cz + r); j++) {
        for (let i = Math.max(1, Math.ceil(cx - r)); i <= Math.min(N - 2, cx + r); i++) {
          const q = M.dist2(cx, cz, i, j) / (r * r);
          if (q >= 1) continue;
          // Depresión central y cresta exterior de igual volumen.
          const k = j * N + i, w = (1 - q) ** 2, delta = strength * (4 * q - 1) * w;
          h[k] += delta; prev[k] += 0.54 * delta;
          foam[k] = Math.min(1, foam[k] + w * bubbles);
        }
      }
    }
    function step() {
      if (life <= 0) return;
      life -= WATER_DT;
      if (life <= 0) {
        area.w = 0; sea.geometry = flat; sea.position.copy(origin); sea.updateMatrix();
        return;
      }
      // Ecuación de onda amortiguada con paso fijo. (c*dt/dx)^2 < 0.5 para estabilidad en 2D.
      const ocean = area.w > 0, speed2 = ocean ? 0.33 : 0.12, drag = ocean ? 0.955 : 0.84;
      for (let k = N; k < h.length - N; k++) {
        const lap = h[k - 1] + h[k + 1] + h[k - N] + h[k + N] - 4 * h[k];
        prev[k] = damping[k] * M.clamp(h[k] + (h[k] - prev[k]) * drag + speed2 * lap, -0.30, 0.30);
        foam[k] *= (ocean ? 0.945 : 0.85) * damping[k];
      }
      const tmp = h; h = prev; prev = tmp;
      const slope = 127 / (2 * cell);
      for (let k = N; k < h.length - N; k++) {
        const j = k * 4;
        data[j] = 128 + (h[k - 1] - h[k + 1]) * slope;
        data[j + 1] = 128 + (h[k - N] - h[k + N]) * slope;
        data[j + 2] = 255 * foam[k];
        data[j + 3] = 128 + h[k] * 400;
      }
      tex.needsUpdate = true;
    }
    return { push, step };
  }

  // Aproxima el mismo mapa de charcos que el material de la calzada, incluso en coordenadas negativas.
  function puddleAt(x, z) {
    const image = G.Tex.noise.image, n = image.width;
    const channel = (s, c) => {
      const col = Math.floor(x * n * s) & (n - 1), row = Math.floor(z * n * s) & (n - 1);
      return image.data[4 * (row * n + col) + c];
    };
    return G.env.puddle * M.smooth(0.56, 0.66, (channel(0.045, 2) * 0.62 + channel(0.011, 3) * 0.38) / 255);
  }

  function footWater(p) {
    const swim = p.state === 'swim', stride = Math.floor(p.phase / Math.PI);
    const depth = p.state === 'foot' && G.Fuente.depth(p.x, p.y, p.z);
    if (depth) {
      const power = M.sat(p.speed / 4.8), surface = C.pool.y;
      const splash = stride !== lastStride || !inSea;
      lastStride = stride; inSea = true;
      if (power < 0.02) return;
      wake.push(p.x,p.z,0.55,0.025*power,0.27*power,2);
      if (splash) {
        const side = stride & 1 ? 1 : -1, dx = side*Math.cos(p.yaw), dz = -side*Math.sin(p.yaw);
        const x = p.x + dx*0.17, z = p.z + dz*0.17;
        wake.push(x,z,0.61,0.115*power,1.35*power,2);
        FX.emit('spray',x,surface+0.03,z,Math.ceil(25*power),dx*1.1-p.vx*0.25,
          0.68+1.55*power,dz*1.1-p.vz*0.25,1.2*power,surface,0.28);
        G.Audio?.play('splash', { x, z, vol: 0.1 + 0.19*power });
      }
      return;
    }
    const sea = swim || (p.state === 'foot' && p.onGround && p.y < C.SEA && !p.ride);
    const step = stride !== lastStride || (sea && !inSea);
    inSea = sea; lastStride = stride;
    if (p.speed < 0.35 || (!sea && !(p.state === 'foot' && p.onGround && Math.abs(p.y) < 0.04 && G.env.puddle > 0.05))) return;
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    if (sea) {
      const swell = M.sat(p.speed / 3) * M.sat((C.SEA - p.y) * 4);
      wake.push(p.x, p.z, swim ? 0.72 : 0.56, swell * 0.018, swell * 0.19, 1);
    }
    if (!step) return;
    const side = stride & 1 ? 1 : -1, offset = side * (swim ? 0.45 : 0.17);
    const x = p.x + cy * offset, z = p.z - sy * offset;
    const amount = sea ? 1 : puddleAt(x, z);
    if (amount < 0.05) return;
    const y = sea ? C.SEA : p.y, power = amount * (0.36 + 0.64 * M.sat(p.speed / 6)) * (sea ? 1 : 0.52);
    wake.push(x, z, sea ? 0.55 : 0.4, 0.105 * power, 1.4 * power, sea ? 1 : -1);
    FX.emit('spray', x, y + 0.06, z, Math.ceil(17 * power), cy * side * power - p.vx * 0.12,
      0.95 + power * 1.95, -sy * side * power - p.vz * 0.12, 0.55 + power, y, 0.14);
    if (sea && G.Audio) G.Audio.play('splash', { x, z, vol: 0.10 + 0.13 * power });
  }

  function wheelWater(v, elapsed) {
    const d = v.def, y = v.y + v.lift, sea = y < C.SEA + 0.32;
    if (v.sleeping || v.sunkT > 1 || y < C.SEA - 1.1 ||
        (!sea && (G.env.puddle < 0.05 || Math.abs(y) > 0.10 || v.offroad || v.airborne))) return;
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const vx = v.ctrl === 'ai' ? sy * v.speed : v.vx, vz = v.ctrl === 'ai' ? cy * v.speed : v.vz;
    const speed = Math.hypot(vx, vz);
    if (speed < (sea ? 0.5 : 2)) return;
    const rate = M.sat(speed / (sea ? 13 : 22));
    for (let i = 0; i < 4; i++) {
      const side = i & 1 ? 1 : -1, ax = i < 2 ? d.axF : d.axR, sx = d.wx * side;
      const x = v.x + sy * ax + cy * sx - vx * elapsed, z = v.z + cy * ax - sy * sx - vz * elapsed;
      let depth;
      if (sea) {
        const wy = y - Math.sin(v.gp) * ax + Math.sin(v.gr) * sx;
        depth = M.sat((C.SEA - Math.max(C.groundY(x, z), wy - 0.06)) / 0.20);
      } else depth = puddleAt(x, z) * 0.45;
      if (depth < 0.035) continue;
      const power = depth * (0.22 + 0.78 * rate), outward = side * power * 4.5;
      const level = sea ? C.SEA : y, radius = sea ? 0.62 + 0.32 * power : 0.45;
      // Submuestras a alta velocidad para que la estela no se corte entre fotogramas.
      const count = Math.max(1, Math.ceil(speed * WATER_DT / radius));
      for (let j = 0; j < count; j++) {
        const dt = j * WATER_DT / count;
        wake.push(x - vx * dt, z - vz * dt, radius, 0.13 * power / count, 1.5 * power / count, sea ? 1 : -1);
      }
      FX.emit('spray', x, level + 0.07, z, Math.ceil(7 * power),
        cy * outward - vx * 0.09, 0.75 + 4.1 * power, -sy * outward - vz * 0.09,
        0.42 + 1.5 * power, level, d.wheelW);
      if (power > 0.55) FX.emit('mist', x, level + 0.22, z, 1, cy * outward * 0.5, 1, -sy * outward * 0.5, 0.6, level, 0.4);
    }
  }

  // Frente de aterrizaje sobre el relieve. Los vértices del anillo se reutilizan.
  let wave = null;
  function landWave(p, imp, solar) {
    if (!wave) {
      const geo = new THREE.RingGeometry(0.7, 1, 96, 1);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { strength: { value: 1 } },
        vertexShader: `
          varying vec2 disk;
          void main(){
            disk = uv * 2.0 - 1.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          varying vec2 disk;
          uniform float strength;
          void main(){
            float u = (length(disk) - 0.70) / 0.30;
            float rim = 1.0 - smoothstep(0.0, 0.095, abs(u - 0.91));
            float trace = pow(max(0.0, sin(u * 3.14159)), 2.0);
            vec3 light = vec3(4.7, 2.45, 0.62) * rim + vec3(1.3, 0.46, 0.10) * trace;
            gl_FragColor = vec4(light, strength);
          }`
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.name = 'Onda de aterrizaje'; ring.layers.set(G.L.FX); ring.renderOrder = 9;
      ring.frustumCulled = false;
      scene.add(ring);
      wave = { ring, pos: geo.attributes.position, base: geo.attributes.position.array.slice() };
    }
    wave.x = p.x; wave.z = p.z; wave.y = p.y; wave.t = 0; wave.ring.visible = true;
    wave.power = solar ? 1 : M.clamp(imp / 20, 0.43, 0.86);
    wave.raised = p.y > C.groundY(p.x, p.z) + 0.55;
    const wet = p.y < C.SEA;
    for (let i = 0; i < 42; i++) {
      const a = (i + Math.random()) * M.TAU / 42, dx = Math.sin(a), dz = Math.cos(a);
      const speed = (5 + 6 * Math.random()) * wave.power;
      FX.emit(wet ? 'spray' : i % 3 === 0 ? 'dust' : 'helio', p.x + dx * 0.25, Math.max(p.y, C.SEA) + 0.1, p.z + dz * 0.25,
        1, dx * speed, 0.25 + Math.random() * 1.25, dz * speed, 0.22);
    }
    if (wet) onSplash(p.x, C.SEA, p.z, 1.1);
    FX.shake(wave.power * 0.62);
    G.Audio?.play('impactWave', { vol: 0.72 * wave.power });
  }
  function stepWave(dt) {
    if (!wave?.ring.visible) return;
    const { x, y, z, power, ring, pos, base } = wave;
    wave.t += dt;
    const t = M.sat(wave.t / (0.4 + 0.26 * power));
    if (t >= 1) { ring.visible = false; return; }
    const r = 0.25 + (2 + 4.8 * power) * (1 - (1 - t) ** 2);
    for (let i = 0; i < pos.count; i++) {
      const px = x + base[i * 3] * r, pz = z + base[i * 3 + 1] * r;
      const ground = wave.raised ? y : C.groundY(px, pz);
      pos.setXYZ(i, px, Math.max(C.SEA, ground) + 0.095, pz);
    }
    pos.needsUpdate = true;
    ring.material.uniforms.strength.value = (1 - t * t) * power;
    W.dynLight(x, y + 0.52, z, r + 1.2, 12 * (1 - t), 5 * (1 - t), 0.6);
  }

  function onExplosion(v, mine) {
    const { x, z } = v, y = v.y + v.def.h * 0.58;
    const distance = R.camera.position.distanceTo(new THREE.Vector3(x, y, z));
    if (!mine && distance > 240) return;
    FX.emit('flash', x, y, z, 55, 0, 3, 0, 8, undefined, 2);
    FX.emit('flame', x, y, z, 145, 0, 3.9, 0, 7, undefined, 2.2);
    FX.emit('dark', x, y, z, 64, 0, 5.4, 0, 3.8, undefined, 2);
    FX.emit('spark', x, y, z, 86, 0, 6, 0, 12, v.y, 1.6);
    FX.shake(1.6 * M.sat(1 - distance / 30));
    G.Audio?.play('explosion', {x, z, vol: 1});
  }

  // ------------------------------------------------------------------ eventos
  function onCrash(v, imp, x, z) {
    const P = G.Player, mine = P && P.vehicle === v;
    const cam = R.camera.position, far = M.dist2(x, z, cam.x, cam.z) > 110 * 110;
    if (!far) {
      FX.emit('spark', x, v.y + 0.55, z, Math.min(46, 6 + imp * 2.6) | 0, v.vx * 0.25, 2.2, v.vz * 0.25, 3.2 + imp * 0.2, undefined, 0.5);
      if (imp > 4) FX.emit('dust', x, v.y + 0.4, z, Math.min(10, imp) | 0, 0, 0.8, 0, 1.6, undefined, 1.2);
      if (G.Audio) {
        G.Audio.play(imp > 8 ? 'crash' : 'crash_small', { x: x, z: z, vol: M.sat(0.35 + imp / 16) });
        if (imp > 11) G.Audio.play('glass', { x: x, z: z, vol: 0.7 });
      }
    }
    if (mine) { P.shake = Math.min(2.2, P.shake + imp * 0.11); R.post.ca = Math.min(0.02, 0.002 + imp * 0.0008); }
  }
  function onProp(br, vx, vz, power) {
    if (!br.extra?.topple) addDebris(br, vx, vz, power || Math.hypot(vx, vz));
    const y = (br.extra && br.extra.y !== undefined ? br.extra.y : C.groundY(br.x, br.z));
    const k = br.kind;
    if (br.extra?.crown) {
      FX.emit('dust', br.x, y + 0.3, br.z, 9, vx * 0.08, 1, vz * 0.08, 1.2, y, 0.6);
      FX.emit('leaf', br.x, y + br.extra.h, br.z, 18, vx * 0.12, 0, vz * 0.12, 1.8, y, 2.8);
    }
    if (br.light || k === 'tlight' || k === 'meter') FX.emit('spark', br.x, y + (k === 'mupi' ? 1.4 : 0.6), br.z, 22, vx * 0.2, 3, vz * 0.2, 3.5, undefined, 0.4);
    if (k === 'bags' || k === 'bin' || k === 'newsbox') FX.emit('dust', br.x, y + 0.5, br.z, 12, vx * 0.2, 1.5, vz * 0.2, 2.2, undefined, 0.8);
    if (k === 'hydrant') { jets.push({ x: br.x, y: y + 0.15, z: br.z, t: 26 }); if (G.Audio) G.Audio.play('hydrant', { x: br.x, z: br.z }); }
    if (G.Audio) G.Audio.play(k === 'mupi' ? 'glass' : 'prop_break', { x: br.x, z: br.z, vol: 0.85 });
    const P = G.Player;
    if (P && P.vehicle && M.dist2(br.x, br.z, P.x, P.z) < 36) P.shake = Math.min(1.6, P.shake + 0.35);
  }
  function onSplash(x, y, z, size = 1) {
    wake.push(x, z, 0.68 + size * 0.58, 0.115 + 0.058 * size, 2.2, 1);
    const outward = 1.15 + size, r = size * 0.32;
    for (let i = 0; i < 12; i++) {
      const angle = (i + Math.random()) * M.TAU / 12, dx = Math.cos(angle), dz = Math.sin(angle);
      FX.emit('water', x + r * dx, y + 0.08, z + r * dz, Math.ceil(2.5 * size),
        dx * outward, 2.95 + 1.5 * size, dz * outward, 1.25, y, 0.21);
    }
    FX.emit('mist', x, y + 0.4, z, 8, 0, 1.2, 0, 1.6, y, 1.5);
    if (G.Audio) G.Audio.play('splash', { x, z, vol: M.sat(0.5 + 0.25 * size) });
  }

  FX.init = function () {
    C = G.City; W = G.World; V = G.Vehicles; R = G.Render; scene = R.scene;
    wake = makeWake();
    for (const f of C.fountains) if (f.ring > 1) f.update = G.Fuente.init(scene, f);
    smoke = Cloud(3600, false); glow = Cloud(1800, true);
    scene.add(smoke.pts); scene.add(glow.pts);
    // marcas de neumático
    const g = new THREE.BufferGeometry();
    skPos = new Float32Array(SKN * 18);
    const a = new THREE.BufferAttribute(skPos, 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', a); g.setDrawRange(0, 0);
    skMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x030303, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    skMesh.frustumCulled = false; skMesh.layers.set(G.L.NOREFL); skMesh.renderOrder = 2;
    scene.add(skMesh);
    G.on('crash', onCrash);
    G.on('vehicleExplosion', onExplosion);
    G.on('propBroken', onProp);
    G.on('propLanded', (br, x, z) => {
      const y = C.groundY(x, z), tree = !!br.extra.crown;
      FX.emit('dust', x, y + 0.18, z, tree ? 13 : 6, 0, 0.6, 0, 1.2, y, tree ? 2.4 : 1.1);
      if (tree) FX.emit('leaf', x, y + 0.6, z, 14, 0, 1.7, 0, 2.2, y, 2.4);
      if (G.Audio) G.Audio.play('crash_small', { x, z, vol: Math.min(0.7, br.extra.mass * 0.26) });
    });
    G.on('splash', onSplash);
    G.on('land', (imp, soft, long) => {
      const p = G.Player;
      if (p && G.Fuente.depth(p.x,p.y,p.z)) {
        const power = M.clamp(imp/10,0.3,1.6), y = C.pool.y;
        wake.push(p.x,p.z,0.9,0.17*power,2,2);
        for (let i=0;i<14;i++) {
          const x = Math.cos(i*M.TAU/14), z = Math.sin(i*M.TAU/14);
          FX.emit('spray',p.x+0.23*x,y+0.04,p.z+0.23*z,6,2*x*power,2.65*power,2*z*power,1.4,y,0.22);
        }
        G.Audio?.play('splash',{x:p.x,z:p.z,vol:0.65*power});
        return;
      }
      if (p && (long || soft && imp > 3)) return landWave(p, imp, soft);
      if (imp <= 7 || !p) return;
      if (p.y < C.SEA) {
        if (p.y >= C.SEA - 1.3) onSplash(p.x, C.SEA, p.z, Math.min(1, imp / 13));
      } else if (Math.abs(p.y) < 0.04 && G.env.puddle > 0.05 && puddleAt(p.x, p.z) > 0.12) {
        wake.push(p.x, p.z, 0.52, 0.07, 0.6, -1);
        FX.emit('spray', p.x, p.y + 0.06, p.z, 13, 0, 1.6, 0, 1.3, p.y, 0.35);
      } else FX.emit('dust', p.x, p.y + 0.1, p.z, Math.min(12, imp) | 0, 0, 0.5, 0, 1.4, undefined, 0.6);
    });
    G.on('npcHit', (n) => FX.emit('dust', n.x, n.y + 0.6, n.z, 5, 0, 0.8, 0, 1.2, undefined, 0.5));
    G.on('repair', (v) => FX.emit('cyan', v.x, v.y + 1, v.z, 40, 0, 2, 0, 2.5, undefined, 2.5));
  };

  // Estallido de partículas brillantes (recogidas, pulso, puntos de control)
  FX.burst = function (kind, x, y, z, n, speed) { FX.emit(kind, x, y, z, n, 0, speed * 0.4, 0, speed, undefined, 0.3); };
  FX.shake = function (a) { const P = G.Player; if (P) P.shake = Math.min(2.5, P.shake + a); };

  FX.update = function (dt) {
    if (!smoke) return;
    const cam = R.camera, cp = cam.position, st = G.Sky ? G.Sky.state : null, env = G.env;
    // las partículas opacas reciben la luz ambiente del momento
    const day = st ? st.day : 1, lit = 0.10 + 0.95 * day * (1 - 0.45 * M.sat(env.cloud - 0.4)) + 0.10 * (st ? st.lampOn : 0);
    smoke.mat.uniforms.uLit.value.set(lit, lit * (0.98 + 0.02 * day), lit * (1.06 - 0.06 * day));
    const sc = R.stats.h / (2 * Math.tan(cam.fov * Math.PI / 360));
    smoke.mat.uniforms.uScale.value = sc; glow.mat.uniforms.uScale.value = sc;
    R.post.ca = M.damp(R.post.ca, 0, 4, dt);
    // las columnas de luz se apagan al acercarse la cámara (dentro de una no se vería nada)
    for (const m of markers) if (m.grp.visible) m.beam.material.uniforms.uA.value = M.smooth(m.r * 0.9, m.r * 2.4 + 4, M.dist(cp.x, cp.z, m.x, m.z));
    if (dt > 0) {
      stepWave(dt);
      fountains(dt, cp.x, cp.z, sc);
      sprintTrail(G.Player, dt);
      for (let i = jets.length - 1; i >= 0; i--) {
        const j = jets[i]; j.t -= dt;
        if (j.t <= 0) { jets.splice(i, 1); continue; }
        if (M.dist2(j.x, j.z, cp.x, cp.z) > 120 * 120) continue;
        const k = M.sat(j.t / 3);
        FX.emit('water', j.x, j.y, j.z, Math.max(1, Math.round(150 * dt)), 0, 11.5 * k + 1, 0, 0.9, j.y - 0.4);
        if (Math.random() < dt * 20) FX.emit('mist', j.x, j.y + 2.5, j.z, 1, 0, 1, 0, 1.5, undefined, 1.5);
      }
      // vehículos: humo de neumáticos, averías, rociado en mojado y marcas de derrape
      acc += dt;
      const tick = acc > 0.033; if (tick) acc = 0;
      waterClock += dt;
      wetCars.length = 0;
      for (const v of V.list) {
        if (v.dead || v.sleeping && v.hp > 40) continue;
        const d2 = M.dist2(v.x, v.z, cp.x, cp.z);
        if (d2 > 100 * 100) continue;
        const d = v.def, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
        if (v.exploded) {
          const t = v.explosionT;
          if (t < 4.5) {
            const strength = (1 - t / 4.5) * (1 + 0.2 * Math.sin(t * 31));
            W.dynLight(v.x, v.y + 1.4, v.z, 10, 24 * strength, 6 * strength, 0.8 * strength);
            if (tick) {
              FX.emit('flame', v.x, v.y + 0.95, v.z, Math.ceil(7 * strength), 0, 2.4, 0, 1.6, undefined, 1.6);
              FX.emit('dark', v.x, v.y + 1.5, v.z, 3, 0, 3, 0, 1.4, undefined, 1.2);
            }
          }
          continue;
        }
        if (v.flying) continue;
        if (waterClock >= WATER_DT && d2 < 40 * 40 && (v.y < C.SEA + 0.32 || env.puddle > 0.05)) wetCars.push(v);
        if (v.ctrl !== 'ai') {
          skids(v);
          if (tick && v.skid > 0.3 && !v.sunk && !v.airborne && v.y > C.SEA) {
            for (const s of [d.wx, -d.wx]) FX.emit(v.offroad ? 'dust' : 'smoke', v.x + sy * d.axR + cy * s, v.y + 0.15, v.z + cy * d.axR - sy * s, 1, v.vx * 0.25, 0.5, v.vz * 0.25, 0.5);
          }
        }
        if (tick && v.hp < 42 && !v.sunk) FX.emit(v.hp <= 8 ? 'dark' : 'smoke', v.x + sy * d.axF * 0.9, v.y + d.h * 0.52, v.z + cy * d.axF * 0.9, 1, v.vx * 0.5, 1.4, v.vz * 0.5, 0.35);
        if (tick && env.wet > 0.35 && Math.abs(v.speed) > 9 && d2 < 60 * 60 && !v.offroad) {
          FX.emit('mist', v.x + sy * (d.axR - 0.4), v.y + 0.25, v.z + cy * (d.axR - 0.4), 1, v.vx * 0.3, 0.9, v.vz * 0.3, 0.7, undefined, d.w * 0.8);
        }
      }
      while (waterClock >= WATER_DT) {
        waterClock -= WATER_DT;
        for (const v of wetCars) wheelWater(v, waterClock);
        if (G.state.mode === 'play' && G.Player) footWater(G.Player);
        wake.step();
      }
      stepDebris(dt);
    }
    stepCloud(smoke, dt); stepCloud(glow, dt);
  };
})();
