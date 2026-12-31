// ONECUBE — vehículos: entidades, física arcade, colisiones, coches aparcados (por proximidad) y dibujo instanciado.
// ctrl: 'player' (lo conduce el jugador) · 'ai' (tráfico sobre carriles, lo mueve traffic.js) · 'cop' (policía, física con IA)
//       'none' (abandonado, con física) · sleeping=true (aparcado, estático hasta que lo golpean o lo cogen)
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M;
  let W, C, CM, R;
  const V = G.Vehicles = { list: [], player: null, aero: null, slots: [], parked: 0 };
  const meshes = [], fleetMeshes = [];
  let wheels = null, contact = null;
  const cockpit = new THREE.Matrix4();
  const CAP = { bus: 14, police: 20, sport: 28, taxi: 28, aero: 1 }, CAP_DEF = 80, WCAP = 1500, MAX_PARKED = 150;
  const charred = M.hex(0x211c1c);

  V.init = function (scene) {
    W = G.World; C = G.City; CM = G.CarModels; R = G.Render;
    const mat = G.Shaders.mats.car;
    const mk = (geo, cap, def) => {
      const ia = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); return a; };
      const k = { tint: ia('aTintI', 3), tint2: ia('aTint2I', 3), lights: ia('aLightsI', 4), n: 0, cap: cap };
      k.dents = ia('aDentI', 4); k.marks = ia('aMarkI', 4);
      const size = ia('aBodyI', 2);
      if (def) for (let i = 0; i < cap; i++) size.setXY(i, def.w * 0.5, def.len * 0.5);
      const paint = def?.fleet ? G.Flota.paint(def) : def?.glb ? G.Shaders.aeroPaint(G.AeroModel.map) : mat;
      const mesh = k.mesh = new THREE.InstancedMesh(geo, paint, cap);
      if (def?.glb) mesh.name = def.label + ' · carrocería';
      if (def?.fleet) {
        k.wheels = G.Flota.wheels(scene, def, cap);
        k.near = [];
        fleetMeshes.push(k);
      }
      if (def) mesh.customDepthMaterial = G.Shaders.mats.carDepth;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      mesh.layers.set(G.L.HIDEPROBE); mesh.raycast = () => {};
      scene.add(mesh);
      return k;
    };
    const detailCap = G.qualityName === 'bajo' ? 3 : 6;
    for (const d of CM.list) meshes[d.idx] = mk(d.geo, d.fleet ? detailCap : CAP[d.id] || CAP_DEF, d);
    if (fleetMeshes.length) contact = G.AeroModel.contactShadow(scene, fleetMeshes.length * detailCap);
    wheels = mk(CM.wheelGeo, WCAP);
    buildSlots();
    if (CM.byId.aero.glb) G.AeroModel.attach(scene);
    initThrusters(scene);
    G.Propulsion?.init(scene);
    if (C.spawn) V.placeAero(C.spawn.x, C.spawn.z, C.spawn.yaw);
    G.on('respawn', () => V.placeAero(G.Player.x, G.Player.z, G.Player.yaw));
  };

  // ------------------------------------------------------------------ entidades
  let nextId = 1;
  V.spawn = function (def, x, z, yaw, o) {
    o = o || {};
    const y = o.y !== undefined ? o.y : C.groundY(x, z);
    const v = {
      id: nextId++, def: def, x: x, y: y, z: z, yaw: yaw, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, yawRate: 0, steer: 0, spin: 0,
      in: { throttle: 0, brake: 0, steer: 0, handbrake: false, ascend: false, descend: false }, ctrl: o.ctrl || 'none', sleeping: !!o.sleeping,
      col: o.col || def.paintL || CM.PAINTS[(Math.random() * CM.PAINTS.length) | 0], col2: o.col2 || def.paint2L,
      braking: false, blink: 0, siren: 0, hp: 100, ai: null, slot: null, skid: 0, hitT: 9, age: 0, idleT: 0, sunk: false, sunkT: 0, dead: false,
      vy: 0, gp: 0, gr: 0, airborne: false, compression: 0, travel: new Float32Array(4),
      dents: new Float32Array(4), marks: new Float32Array(4),
      exploded: false, explosionT: 0, flying: false, altitude: 0, fold: 0,
      spool: 0, pitchRate: 0, rollRate: 0,
      roofY: -Infinity, obstacleY: -Infinity, ceilingY: Infinity,
      accLat: 0, accLon: 0, lights: true, exAI: false, knockT: 0, stallT: 0, floatT: 0, lift: 0, boostT: 0, seed: Math.random() * 9
    };
    if (v.sleeping && o.y === undefined) G.VehiclePhysics.settle(v);
    V.list.push(v);
    return v;
  };
  V.remove = function (v) {
    if (!v || v.dead) return;
    v.dead = true;
    if (v.slot) { v.slot.v = null; V.parked--; }
    if (V.player === v) V.player = null;
    if (V.aero === v) V.aero = null;
  };

  // Solo existe un Aero. La primera posición lo deja al alcance de F en
  // el encuadre de inicio. Busca hueco a ambos lados al salir del hospital.
  V.placeAero = function (x, z, yaw = 0) {
    const d = CM.byId.aero, old = V.aero, sy = Math.sin(yaw), cy = Math.cos(yaw);
    if (old && old === V.player) return old;
    for (const radius of [2.35, 3.6, 5.5, 8, 12, 16]) {
      for (const sign of [-1, 1]) for (const shift of [1.65, 0, -1.65, 3.5, -3.5, 6, -6]) {
        const px = x + sign * radius * cy + shift * sy, pz = z - sign * radius * sy + shift * cy;
        const y = C.groundY(px, pz);
        if (y < C.SEA || !G.VehiclePhysics.spaceClear(d, px, y, pz, yaw, old)) continue;
        if (old) V.remove(old);
        const v = V.aero = V.spawn(d, px, pz, yaw, { sleeping: true });
        v.in.handbrake = true;
        return v;
      }
    }
    return old;
  };
  // El jugador se hace con el vehículo
  V.take = function (v) {
    if (!v || v.dead || v.sunk || v.hp <= 0) return false;
    if (v.ctrl === 'ai' && G.Traffic) G.Traffic.eject(v, true);
    if (v.ctrl === 'cop' && G.Police) G.Police.eject(v);
    if (v.slot) { v.slot.gone = true; v.slot.v = null; v.slot = null; V.parked--; }
    v.ctrl = 'player'; v.sleeping = false; v.blink = 0; v.in.handbrake = false; v.idleT = 0;
    V.player = v;
    return true;
  };
  V.release = function (v) {
    v.ctrl = 'none'; v.in.throttle = 0; v.in.brake = 0; v.in.steer = 0; v.in.handbrake = true; v.braking = false;
    v.in.ascend = v.in.descend = v.flying = false;
    v.boostT = v.spool = v.pitchRate = v.rollRate = 0;
    if (V.player === v) V.player = null;
  };
  // Saca un coche de su carril o de su plaza y lo deja con física libre
  V.knock = function (v) {
    if (v.ctrl === 'ai' && G.Traffic) { G.Traffic.eject(v, false); v.ctrl = 'none'; v.blink = 1; v.in.handbrake = false; v.exAI = true; v.knockT = 0; }
    if (v.sleeping) { v.sleeping = false; v.idleT = 0; if (v.slot) { v.slot.gone = true; v.slot.v = null; v.slot = null; V.parked--; } }
  };

  // Conserva la carrocería como obstáculo. Un único evento alimenta el fuego,
  // los fragmentos y el sonido, incluso si se golpean varios paneles a la vez.
  V.explode = function (v) {
    if (v.dead || v.sunk || v.exploded) return;
    const P = G.Player, wasPlayer = V.player === v;
    v.exploded = true; v.explosionT = 0; v.hp = 0;
    v.siren = v.blink = v.boostT = v.floatT = 0;
    if (wasPlayer && P?.vehicle === v) {
      P.exit(true);
      P.damage(45, 'explosión');
      P.invuln = Math.max(P.invuln, 1.1);
      G.emit('toast', '¡El vehículo ha explotado!', 'bad');
    }
    V.knock(v); V.release(v);
    v.blink = 0; v.col = v.col2 = charred;
    v.dents[0] = Math.max(0.85, v.dents[0]);
    v.dents[1] = Math.max(0.55, v.dents[1]);
    v.airborne = true; v.vy = Math.max(v.vy, 3.8 / Math.sqrt(v.def.mass));
    G.emit('vehicleExplosion', v, wasPlayer);
    for (const other of V.list) {
      if (other === v || other.dead || other.sunk) continue;
      const dx = other.x - v.x, dz = other.z - v.z, dist = Math.hypot(dx, other.y - v.y, dz);
      if (dist >= 8 || dist < 0.1) continue;
      V.knock(other);
      const kick = 5 * (1 - dist / 8) / (dist * other.def.mass);
      other.vx += dx * kick; other.vz += dz * kick;
    }
  };

  // Pulso OneCube: los vehículos dentro del radio flotan y se calan unos segundos
  V.pulse = function (x, z, r, except, rMin) {
    let n = 0;
    for (const v of V.list) {
      if (v.dead || v === except || v.sunk || v.exploded) continue;
      const d = M.dist(v.x, v.z, x, z);
      if (d > r || (rMin > 0 && d <= rMin)) continue;
      v.floatT = 2.4 + Math.random() * 1.6 + (v.ctrl === 'cop' ? 1.6 : 0); v.stallT = v.floatT + (v.ctrl === 'cop' ? 3.5 : 1.2);
      if (v.ctrl !== 'ai' && !v.sleeping) { const k = 3.5 * (1 - d / r) / (d || 1); v.vx += (v.x - x) * k; v.vz += (v.z - z) * k; v.yawRate += (Math.random() - 0.5) * 1.6; }
      n++;
    }
    return n;
  };

  // ------------------------------------------------------------------ consultas
  const _po = { x: 0, z: 0, hit: null };
  V.pushOut = function (x, z, r, y, exclude) {
    _po.hit = null;
    const L = V.list;
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      if (v.dead || v === exclude) continue;
      const dx = x - v.x, dz = z - v.z, rr = v.def.bbR + r;
      if (dx * dx + dz * dz > rr * rr) continue;
      const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
      let lz = dx * sy + dz * cy, lx = dx * cy - dz * sy;
      const base = G.VehiclePhysics.atHeight(v, x, z);
      if (y + 1.7 <= base || y > base + v.def.topAt(M.clamp(lz, -v.def.len / 2, v.def.len / 2)) - 0.3) continue;
      const hx = v.def.w / 2, hz = v.def.len / 2;
      const qx = lx < -hx ? -hx : (lx > hx ? hx : lx), qz = lz < -hz ? -hz : (lz > hz ? hz : lz);
      const ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
      if (d2 >= r * r) continue;
      let nx, nz, pen;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; pen = r - d; }
      else { const a = hx - Math.abs(lx), b = hz - Math.abs(lz); if (a < b) { nx = lx >= 0 ? 1 : -1; nz = 0; pen = a + r; } else { nx = 0; nz = lz >= 0 ? 1 : -1; pen = b + r; } }
      lx += nx * pen; lz += nz * pen;
      x = v.x + lx * cy + lz * sy; z = v.z - lx * sy + lz * cy;
      _po.hit = v;
    }
    _po.x = x; _po.z = z;
    return _po;
  };
  // Altura pisable de un vehículo bajo el punto (capó, techo, caja de la pickup); -1e9 si no hay ninguno
  V.supportY = function (x, z, feetY, maxStep) {
    let best = -1e9; V.supportV = null;
    const L = V.list;
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      if (v.dead || Math.abs(x - v.x) > 6 || Math.abs(z - v.z) > 6) continue;
      const dx = x - v.x, dz = z - v.z, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
      const lz = dx * sy + dz * cy, lx = dx * cy - dz * sy;
      if (Math.abs(lx) > v.def.w / 2 - 0.08 || Math.abs(lz) > v.def.len / 2 - 0.05) continue;
      const top = G.VehiclePhysics.atHeight(v, x, z) + v.def.topAt(lz);
      if (top <= feetY + maxStep && top > best) { best = top; V.supportV = v; }
    }
    return best;
  };
  // Fracción libre del segmento A→B frente a las cajas de los vehículos (colisión de cámara)
  V.sweep = function (ax, ay, az, bx, by, bz, pad, exclude) {
    let best = 1;
    const L = V.list, x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    for (let i = 0; i < L.length; i++) {
      const v = L[i];
      if (v.dead || v === exclude) continue;
      const R = v.def.bbR + pad;
      if (v.x < x0 - R || v.x > x1 + R || v.z < z0 - R || v.z > z1 + R) continue;
      const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
      const a = [(ax - v.x) * cy - (az - v.z) * sy, ay - v.y, (ax - v.x) * sy + (az - v.z) * cy];
      const d = [(bx - ax) * cy - (bz - az) * sy, by - ay, (bx - ax) * sy + (bz - az) * cy];
      const lo = [-v.def.w / 2 - pad, -1, -v.def.len / 2 - pad], hi = [v.def.w / 2 + pad, v.def.h + pad, v.def.len / 2 + pad];
      let t0 = 0, t1 = best, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        if (Math.abs(d[k]) < 1e-6) { if (a[k] < lo[k] || a[k] > hi[k]) ok = false; continue; }
        let u0 = (lo[k] - a[k]) / d[k], u1 = (hi[k] - a[k]) / d[k];
        if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
        if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1;
        if (t0 > t1) ok = false;
      }
      if (ok && t0 > 1e-4 && t0 < best) best = t0;       // si el origen ya está dentro de la caja, se ignora
    }
    return best;
  };
  function rectDist(v, x, z) {
    const dx = x - v.x, dz = z - v.z, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const lz = Math.abs(dx * sy + dz * cy) - v.def.len / 2, lx = Math.abs(dx * cy - dz * sy) - v.def.w / 2;
    return Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
  }
  V.rectDist = rectDist;
  V.occupied = function (x, z, r, exclude) {
    for (const v of V.list) if (!v.dead && v !== exclude && Math.abs(x - v.x) < 8 && Math.abs(z - v.z) < 8 && rectDist(v, x, z) < r) return true;
    return false;
  };
  V.nearest = function (x, z, maxD, y) {
    let best = null, bd = 1.9;
    for (const v of V.list) {
      if (v.dead || v.sunk || Math.abs(v.speed) > 7 || Math.abs(x - v.x) > 9 || Math.abs(z - v.z) > 9) continue;
      if (y !== undefined && Math.abs(y - v.y - v.lift) > 2.2) continue;
      const d = rectDist(v, x, z);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  };

  // ------------------------------------------------------------------ coches aparcados (se activan cerca de la cámara)
  const GC = 96; let gx0 = 0, gz0 = 0, gnx = 0, gnz = 0, sgrid = null;
  function buildSlots() {
    const rng = new M.RNG(G.SEED + 808), Q = G.Q;
    // Exposición al oeste del Aero. Son plazas normales: al llevarse un
    // vehículo queda su hueco libre, incluso al salir y volver al distrito.
    if (C.spawn) for (const [i, model] of (G.Flota?.models || []).entries()) {
      const def = CM.byId[model.id], x = C.spawn.x - 5 - i * 4.15, z = C.spawn.z - 5.4;
      const yaw = 0.48;
      if (G.VehiclePhysics.spaceClear(def, x, C.groundY(x, z), z, yaw)) {
        const slot = { x, z, yaw, def, col: def.paintL, v: null, gone: false };
        V.slots.push(slot); park(slot);
      }
    }
    for (const sp of C.parkSpots) {
      if (!rng.chance((sp.lot ? 0.5 : 0.34) * Q.parked)) continue;
      const def = CM.pick(rng, sp.lot ? ['bus', 'police', 'taxi', 'van'] : ['bus', 'police']);
      V.slots.push({
        x: sp.x + rng.range(-0.1, 0.1), z: sp.z + rng.range(-0.1, 0.1), yaw: sp.yaw + (sp.lot && rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.03, 0.03),
        def: def, col: def.paintL || rng.pick(CM.PAINTS), v: null, gone: false
      });
    }
    const bounds = C.bounds || { x0: C.X0, z0: C.Z0, x1: C.X1, z1: C.QUAY_Z };
    gx0 = bounds.x0 - GC; gz0 = bounds.z0 - GC;
    gnx = Math.ceil((bounds.x1 - gx0 + GC) / GC); gnz = Math.ceil((bounds.z1 - gz0 + GC) / GC);
    sgrid = new Array(gnx * gnz);
    for (const s of V.slots) {
      const ix = M.clamp(Math.floor((s.x - gx0) / GC), 0, gnx - 1), iz = M.clamp(Math.floor((s.z - gz0) / GC), 0, gnz - 1), k = iz * gnx + ix;
      (sgrid[k] || (sgrid[k] = [])).push(s);
    }
  }
  let streamT = 0;
  function park(s) {
    const v = V.spawn(s.def, s.x, s.z, s.yaw, { ctrl: 'none', sleeping: true, col: s.col });
    v.slot = s; s.v = v; V.parked++;
  }
  function stream() {
    const cam = R.camera.position, P = G.Player, play = G.state.mode === 'play' && P;
    const px = play ? P.x : cam.x, pz = play ? P.z : cam.z;
    const RIN = 185, ROUT = 220;
    for (const v of V.list) {
      if (v.dead) continue;
      const d2 = M.dist2(v.x, v.z, px, pz);
      if (v === V.aero) continue;
      if (v.slot && v.sleeping) { if (d2 > ROUT * ROUT) V.remove(v); }
      else if (v.ctrl === 'none' && (d2 > 250 * 250 || (v.exAI && v.knockT > 22 && d2 > 85 * 85))) V.remove(v);
    }
    const ix0 = Math.max(0, Math.floor((px - RIN - gx0) / GC)), ix1 = Math.min(gnx - 1, Math.floor((px + RIN - gx0) / GC));
    const iz0 = Math.max(0, Math.floor((pz - RIN - gz0) / GC)), iz1 = Math.min(gnz - 1, Math.floor((pz + RIN - gz0) / GC));
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const cell = sgrid[iz * gnx + ix]; if (!cell) continue;
      for (const s of cell) {
        if (s.v || s.gone || V.parked >= MAX_PARKED || M.dist2(s.x, s.z, px, pz) > RIN * RIN) continue;
        if (play && M.dist2(s.x, s.z, px, pz) < (s.def.bbR + 0.5) ** 2) continue;
        if (V.occupied(s.x, s.z, 1.2, null)) continue;
        park(s);
      }
    }
  }

  // ------------------------------------------------------------------ actualización
  let repairT = 0;
  V.update = function (dt) {
    const P = G.Player;
    if (dt > 0) {
      streamT -= dt; if (streamT <= 0) { streamT = 0.3; stream(); }
      const L = V.list;
      for (let i = 0; i < L.length; i++) {
        const v = L[i];
        if (v.dead) continue;
        v.age += dt; v.hitT += dt; v.knockT += dt;
        if (v.hp <= 0 && !v.sunk && !v.exploded) V.explode(v);
        if (v.exploded) v.explosionT += dt;
        if (v.stallT > 0) v.stallT -= dt;
        if (v.boostT > 0) v.boostT -= dt;
        if (v.floatT > 0) { v.floatT -= dt; v.lift = M.damp(v.lift, 1.25 + 0.22 * Math.sin(v.age * 2.3 + v.seed), 2.4, dt); }
        else if (v.lift > 0) { v.lift = Math.max(0, v.lift - (2.2 + v.lift * 4) * dt); if (v.lift === 0) G.emit('carDrop', v); }
        if (v.ctrl === 'ai') v.spin += v.speed * dt / v.def.wheelR;
      }
      G.VehiclePhysics.simulate(L, dt);
      for (const v of L) {
        if (v.def.canFly) v.fold = M.damp(v.fold, v.flying ? M.smooth(0.2, 1.8, v.altitude) : 0, 9, dt);
        if (v.dead || v.sleeping || v.ctrl === 'ai') continue;
        if (v.ctrl === 'none') {                       // abandonado y quieto: se duerme para no gastar física
          if (!v.airborne && Math.abs(v.vx) + Math.abs(v.vz) + Math.abs(v.yawRate) < 0.05) { v.idleT += dt; if (v.idleT > 1.5 && !v.sunk) { v.sleeping = true; v.vx = v.vz = v.yawRate = 0; v.speed = 0; v.skid = 0; } }
          else v.idleT = 0;
        }
        if (v.sunk) v.sunkT += dt;
      }

      // atropellos al jugador a pie
      if (P && P.state === 'foot' && P.invuln <= 0) {
        for (const v of L) {
          if (v.dead || v.sleeping) continue;
          const sp = Math.hypot(v.vx, v.vz) || Math.abs(v.speed);
          if (sp < 3 || Math.abs(v.x - P.x) > 8 || Math.abs(v.z - P.z) > 8 || P.ride === v) continue;
          const base = G.VehiclePhysics.atHeight(v, P.x, P.z);
          if (P.y > base + 0.75 || P.y + 1.7 <= base) continue;
          if (rectDist(v, P.x, P.z) < 0.42) {
            const fx = v.ctrl === 'ai' ? Math.sin(v.yaw) * v.speed : v.vx, fz = v.ctrl === 'ai' ? Math.cos(v.yaw) * v.speed : v.vz;
            P.damage(Math.min(70, sp * 3.2), 'atropello');
            P.vx = fx * 0.7; P.vz = fz * 0.7; P.vy = 3.2 + sp * 0.12; P.onGround = false; P.airT = 0; P.invuln = Math.max(P.invuln, 0.9);
            if (G.Audio) G.Audio.play('crash_small', { x: P.x, z: P.z, vol: 0.7 });
            break;
          }
        }
      }

      // coche del jugador: sonido, taller y agua
      const pv = V.player;
      if (pv) {
        if (G.Input?.lights && !pv.sunk && pv.hp > 0) {
          pv.lights = !pv.lights;
          G.emit('toast', pv.lights ? 'Faros encendidos' : 'Faros apagados');
        }
        const sp = Math.abs(pv.speed), gsp = pv.def.vmax / 5, gear = Math.min(4, Math.floor(sp / gsp));
        if (G.Audio) {
          G.Audio.engine.set(pv.hp <= 0 ? 0 : M.sat(0.1 + 0.8 * (sp - gear * gsp * 0.82) / gsp + 0.12 * pv.in.throttle),
            pv.flying ? Math.abs(pv.spool) : pv.in.throttle,
            pv.flying ? Math.hypot(pv.vx, pv.vz) : sp, pv.flying, pv.vy, pv.boostT > 0);
          G.Audio.skid(pv.skid);
        }
        repairT -= dt;
        if (!pv.sunk && !pv.flying && !pv.airborne && pv.hp > 0 && pv.hp < 100 && Math.hypot(pv.vx, pv.vz) < 1 && repairT <= 0 && C.gasStations) {
          for (const gs of C.gasStations) if (M.dist2(pv.x, pv.z, gs.x, gs.z) < gs.r * gs.r) {
            repairT = 4;
            if (G.state.money >= 40) {
              G.state.money -= 40; pv.hp = 100; pv.dents.fill(0); pv.marks.fill(0);
              pv.dmgSaid = false;
              G.emit('repair', pv); G.emit('toast', 'Vehículo reparado  −$40');
            }
            else G.emit('toast', 'Reparar cuesta $40');
          }
        }
        if (pv.sunk && pv.sunkT > 1.1 && P && P.vehicle === pv) { P.exit(true); G.emit('toast', '¡El vehículo se hunde!'); }
        if (pv.hp > 0 && pv.hp < 40 && !pv.dmgSaid && P && P.vehicle === pv) {
          pv.dmgSaid = true;
          G.emit('toast', 'Vehículo muy dañado: párate en una gasolinera para repararlo ($40)');
        }
      } else if (G.Audio) G.Audio.skid(0);

      // compacta la lista
      let w = 0;
      for (let i = 0; i < L.length; i++) if (!L[i].dead) L[w++] = L[i];
      L.length = w;
    }
    draw(dt);
  };

  // ------------------------------------------------------------------ dibujo
  let thrusters, jets;
  // Los dos aros traseros son visibles en tierra. Los cuatro chorros se
  // despliegan debajo de las ruedas al girar estas hacia el suelo.
  function initThrusters(scene) {
    const d = CM.byId.aero, b = new G.Geo.Builder({ color: 3 }), exhaust = new G.Geo.Builder({ color: 4 });
    const z = -d.len * 0.5 - 0.125;
    b.set('color', 0.15, 3.8, 5.5);
    for (const side of [-1, 1]) {
      const x = side * 0.56;
      const ring = [];
      for (let i = 0; i <= 20; i++) {
        const t = i * M.TAU / 20;
        ring.push([x + 0.162 * Math.cos(t), 0.68 + 0.162 * Math.sin(t), z]);
      }
      b.tube(ring, 0.027, 6);
      b.cylP(x, 0.68, z - 0.01, x, 0.68, z + 0.01, 0.062, 0.062, 12, true);
      for (const axle of [d.axF, d.axR]) {
        const cx = side * (d.wx - 0.13);
        for (let i = 0; i <= 16; i++) {
          const a = i * M.TAU / 16, u = Math.cos(a), w = Math.sin(a);
          exhaust.set('color', 0.08, 1.95, 3.8, 0.25);
          const top = exhaust.v(cx + 0.23 * u, 0.11, axle + 0.23 * w, u, 0, w);
          exhaust.set('color', 0.01, 0.26, 1, 0);
          const bottom = exhaust.v(cx + 0.12 * u, -0.86, axle + 0.12 * w, u, 0, w);
          if (i) exhaust.quad(top - 2, top, bottom, bottom - 2);
        }
      }
    }
    b.box(-0.82, 1.115, -2.04, 0.82, 1.138, -2.03);
    // El alerón y los pilotos del GLB ya incorporan los perfiles iluminados.
    thrusters = d.glb ? new THREE.Group() : new THREE.Mesh(b.toGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    jets = new THREE.Mesh(exhaust.toGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    thrusters.layers.set(G.L.HIDEPROBE); jets.layers.set(G.L.FX);
    thrusters.add(jets); thrusters.matrixAutoUpdate = false; thrusters.visible = false;
    scene.add(thrusters);
  }
  const wheelSpin = new THREE.Quaternion(), axleX = new THREE.Vector3(1, 0, 0);
  const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _t = new THREE.Vector3();
  // A distancia se reutiliza el lote ligero del mismo tipo de coche.
  // El modelo físico permanece invariable. Hay histéresis en la frontera
  // del nivel de detalle y el conductor tiene prioridad sobre el tráfico.
  function selectDetail(cam) {
    const range = G.qualityName === 'bajo' ? 52 : 82;
    for (const k of fleetMeshes) k.near.length = 0;
    for (const v of V.list) {
      if (!v.def.fleet || v.dead) continue;
      const limit = range + (v.detail ? 10 : 0);
      v.detail = false;
      v.distance2 = v === V.player ? -1 : M.dist2(v.x, v.z, cam.x, cam.z) + (v.y - cam.y) ** 2;
      if (v.distance2 < limit * limit) meshes[v.def.idx].near.push(v);
    }
    for (const k of fleetMeshes) {
      if (k.near.length > k.cap) k.near.sort((a, b) => a.distance2 - b.distance2);
      for (let i = 0; i < Math.min(k.near.length, k.cap); i++) k.near[i].detail = true;
    }
    contact.count = 0;
  }
  function draw(dt) {
    for (const k of meshes) if (k) k.n = 0;
    wheels.n = 0;
    thrusters.visible = false;
    const aeroWheels = G.AeroModel?.wheels;
    if (aeroWheels) G.AeroModel.shadow.visible = false;
    if (aeroWheels) for (const mesh of aeroWheels) mesh.visible = false;
    const env = G.env, lamp = (G.uni.uLampOn.value > 0.3 || env.rain > 0.3 || env.snow > 0.25 || env.fog > 0.5) ? 1 : 0;
    const t = G.state.time, blinkOn = (t * 1.6) % 1 < 0.5 ? 1 : 0, sirenPh = (t * 3.6) % 1 < 0.5 ? 1 : 2;
    const cam = R.camera.position, wm = wheels.mesh.instanceMatrix.array;
    if (contact) selectDetail(cam);
    let dyn = 0;
    const pv = V.player;
    for (let pass = 0; pass < 2; pass++) for (const v of V.list) {
      if (v.dead || (pass === 0) !== (v === pv)) continue;       // el coche del jugador primero (prioridad en luces)
      const d = v.def.fleet && !v.detail ? CM.byId[v.def.lod] : v.def, k = meshes[d.idx];
      if (k.n >= k.cap) continue;
      const i = k.n++;
      const wob = v.lift > 0.02 ? Math.min(1, v.lift) : 0, vy = v.y + v.lift;
      _e.set(v.gp + v.pitch + wob * 0.09 * Math.sin(v.age * 1.7 + v.seed), v.yaw, v.gr + v.roll + wob * 0.12 * Math.sin(v.age * 1.3 + v.seed * 2));
      const hover = v.flying ? v.fold * (1 - M.smooth(1, 12, Math.abs(v.speed))) *
        M.smooth(0.25, 1.4, v.ceilingY - v.y) * 0.043 * Math.sin(t * 2.14 + v.seed) : 0;
      _m.makeRotationFromEuler(_e); _m.setPosition(v.x, vy + hover - v.compression, v.z);
      if (v === pv) cockpit.copy(_m);
      _m.toArray(k.mesh.instanceMatrix.array, i * 16);
      k.tint.array.set(v.col, i * 3); k.tint2.array.set(v.col2, i * 3);
      k.dents.array.set(v.dents, i * 4); k.marks.array.set(v.marks, i * 4);
      const on = v.lights && !v.sleeping && !v.sunk && v.ctrl !== 'none' && v.hp > 0, la = k.lights.array, o = i * 4;
      la[o] = on ? (lamp ? 1 : 0.35) : 0; la[o + 1] = !v.exploded && v.braking ? 1 : 0; la[o + 2] = v.blink ? blinkOn : 0; la[o + 3] = v.siren ? sirenPh : 0;
      if (v.exploded || v.sunk) la[o + 3] = -1;
      else if (d.glb) la[o + 3] = v.boostT > 0 ? 1 : 0;
      const near = M.dist2(v.x, v.z, cam.x, cam.z);
      if (d.glb && !v.airborne && !v.sunk && !wob && near < 85 * 85) {
        if (d.fleet) {
          _e.set(v.gp, v.yaw, v.gr); _w.makeRotationFromEuler(_e);
          _w.scale(_s.set(d.w / 2.13, 1, d.len / 4.6));
          _w.setPosition(v.x, v.y + 0.042, v.z); contact.setMatrixAt(contact.count++, _w);
        } else {
          const shade = G.AeroModel.shadow;
          shade.position.set(v.x, v.y + 0.042, v.z);
          shade.rotation.set(v.gp, v.yaw, v.gr, 'YXZ'); shade.visible = true;
        }
      }
      if (d.canFly && !v.exploded && !v.sunk) {
        thrusters.visible = true;
        thrusters.matrix.copy(_m); thrusters.matrixWorldNeedsUpdate = true;
        jets.visible = v.fold > 0.04;
        jets.scale.y = v.fold * (0.95 + 0.09 * Math.sin(t * 30) + 0.42 * M.sat(v.vy / 12));
        if (near < 75 * 75) {
          W.dynLight(v.x, vy + 0.32, v.z, 3.3, 0.03, 1.25 + v.fold, 2.2 + v.fold);
          if (d.glb) W.dynLight(v.x - 1.65 * Math.sin(v.yaw), vy + 0.44, v.z - 1.65 * Math.cos(v.yaw), 3.25, 2.35, 0.01, 1.43);
        }
      }
      if (near < 150 * 150 || d.glb) {
        if (!wob && !v.flying) { _e.set(v.gp, v.yaw, v.gr); _m.makeRotationFromEuler(_e); _m.setPosition(v.x, vy, v.z); }
        for (let wi = 0; wi < 4 && (d.glb || wheels.n < WCAP); wi++) {
          const front = wi < 2, left = (wi & 1) === 0;
          _p.set((left ? 1 : -1) * (d.wx - 0.13 * v.fold), d.wheelR + v.travel[wi] - 0.14 * v.fold, front ? d.axF : d.axR);
          _e.set(0, (front ? v.steer : 0) + (left ? 0 : Math.PI), -Math.PI * 0.5 * v.fold);
          _q.setFromEuler(_e).multiply(wheelSpin.setFromAxisAngle(axleX, left ? v.spin : -v.spin));
          if (d.glb) _s.setScalar(1);
          else _s.set(d.wheelW / 2, d.wheelR, d.wheelR);
          _w.compose(_p, _q, _s); _w.premultiply(_m);
          if (d.fleet) k.wheels[wi].setMatrixAt(i, _w);
          else if (d.glb) {
            const mesh = aeroWheels[wi];
            mesh.matrix.copy(_w); mesh.matrixWorldNeedsUpdate = true; mesh.visible = true;
          } else {
            _w.toArray(wm, wheels.n * 16);
            wheels.lights.array[wheels.n * 4 + 3] = v.exploded || v.sunk ? -1 : 0;
            wheels.n++;
          }
        }
      }
      // luces dinámicas (faros, frenos, sirenas) para los más cercanos
      if (near < 75 * 75 && dyn < 18) {
        const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), hl = d.len / 2;
        if (on && lamp) { W.dynLight(v.x + sy * (hl + 3.4), v.y + 0.85, v.z + cy * (hl + 3.4), 10, 3.6, 3.35, 2.9); dyn++; }
        if (v.braking && (lamp || v === pv)) { W.dynLight(v.x - sy * (hl + 0.9), v.y + 0.7, v.z - cy * (hl + 0.9), 4.5, 5.0, 0.2, 0.12); dyn++; }
        if (v.siren) { const sk = 0.3 + 0.7 * G.uni.uLampOn.value; W.dynLight(v.x, v.y + d.h + 0.9, v.z, 22, (sirenPh === 1 ? 16 : 0.4) * sk, 0.5 * sk, (sirenPh === 2 ? 18 : 0.4) * sk); dyn++; }
      }
    }
    G.Propulsion?.update(pv, cockpit, dt);
    for (const k of meshes) {
      if (!k) continue;
      k.mesh.count = k.n; k.mesh.instanceMatrix.needsUpdate = true; k.tint.needsUpdate = k.tint2.needsUpdate = k.lights.needsUpdate = true;
      k.dents.needsUpdate = k.marks.needsUpdate = true;
      if (k.wheels) for (const mesh of k.wheels) {
        mesh.count = k.n; mesh.visible = k.n > 0; mesh.instanceMatrix.needsUpdate = k.n > 0;
      }
    }
    if (contact) { contact.visible = contact.count > 0; contact.instanceMatrix.needsUpdate = contact.visible; }
    wheels.mesh.count = wheels.n; wheels.lights.needsUpdate = wheels.mesh.instanceMatrix.needsUpdate = true;
    // faros proyectados (con sombra) del coche del jugador
    const spot = R.spot;
    if (pv && pv.lights && lamp && !pv.sunk && pv.hp > 0) {
      const hl = pv.def.len / 2;
      // El haz sigue el morro en los peraltes y apunta al suelo al descender.
      spot.position.set(0, 1.03, hl+0.05).applyMatrix4(cockpit);
      _t.set(0, pv.flying ? -2 - 0.42 * Math.max(0, -pv.vy) : -0.38, hl+40).applyMatrix4(cockpit);
      spot.target.position.copy(_t);
      spot.intensity = M.damp(spot.intensity, 1250 * (1 - pv.dents[0] * 0.65), 6, dt);
    } else if (pv && (!pv.lights || pv.sunk || pv.hp <= 0)) spot.intensity = 0;
    else if (spot.intensity > 0) spot.intensity = spot.intensity < 1 ? 0 : spot.intensity * 0.8;
  }
})();
