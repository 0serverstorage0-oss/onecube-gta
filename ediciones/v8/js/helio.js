// ONECUBE — el elemento original: la energía ONECUBE.
// · Fragmentos de Sol: 40 cristales repartidos por la ciudad (algunos flotan altos: hace falta el Salto solar o subirse a un techo).
// · La energía se recupera al dejar de correr. El sol y los fragmentos aceleran la recarga.
// · Pulso OneCube (Q): una onda de luz que hace flotar coches y peatones, cala las patrullas, sobrecarga los neones y ralentiza el tiempo.
// · Salto solar (saltar otra vez en el aire) e Impulso solar (Mayús al volante).
// También guarda la partida (dinero, fragmentos, encargos) en el navegador.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M, uni = G.uni;
  let C, W, R, V, P, I, FX, rng;
  const SAVE_KEY = 'onecube.v8.partida.v1';

  // ------------------------------------------------------------------ partida guardada
  const Save = G.Save = {
    data: { seed: 0, money: 250, frags: [], done: 0, best: {}, fares: 0 },
    load() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (raw) { const d = JSON.parse(raw); if (d && d.seed === G.SEED) Object.assign(Save.data, d); }
      } catch (e) { /* sin almacenamiento */ }
      Save.data.seed = G.SEED;
      if (!Array.isArray(Save.data.frags)) Save.data.frags = [];
      if (!Save.data.best) Save.data.best = {};
    },
    commit() { if (Save.wiped) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(Save.data)); } catch (e) { /* nada */ } },
    reset() { Save.wiped = true; try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* nada */ } }
  };

  const H = G.Helio = {
    energy: 70, max: 100, cost: 40, jumpCost: 12, found: 0, total: 0, level: 1, radius: 40, sun: 1, complete: false,
    blips: [], frags: [], boosting: false, turbo: 1, turboLocked: false, recovering: false
  };
  const frags = H.frags;
  let crystal = null, beam = null, wave = null, cool = 0, slowT = 0, wasReady = true, emptyT = 0, sparkT = 0, saveT = 0, lastMoney = -1, boostSnd = 0;

  // ------------------------------------------------------------------ fragmentos: colocación
  function place(x, z, high) {
    for (let k = 0; k < 30; k++) {
      const a = k * 2.399963, r = k === 0 ? 0 : 1.6 + k * 1.25;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, gy = C.groundY(px, pz);
      if (gy < C.SEA + 0.45 || gy > 60 || W.blocked(px, gy + 1.0, pz, 0.8, 0)) continue;
      if (high && W.blocked(px, gy + 5.4, pz, 0.9, 0)) high = false;
      for (const f of frags) if (M.dist2(f.x, f.z, px, pz) < 30 * 30) return false;
      frags.push({ id: frags.length, x: px, z: pz, gy: gy, y: gy + (high ? 5.5 : 1.25), high: !!high, got: false, ph: rng.next() * 6.283 });
      return true;
    }
    return false;
  }
  function scatter() {
    const TOTAL = 40;
    for (const l of C.landmarks || []) if (!l.comercial) place(l.x, l.z, false);
    for (const p of C.parks || []) place(p.cx + 9, p.cz - 7, true);
    const Pi = C.PIER;
    place(Pi.head.x0 + 16, 0, true); place(C.BEACH_X - 30, -310, false); place(C.BEACH_X - 24, 255, false);
    place(C.xs[3], C.QUAY_Z - 12, false); place(C.xs[9] + 30, C.QUAY_Z - 16, true);
    const order = C.blocks.map((b, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = rng.int(0, i), t = order[i]; order[i] = order[j]; order[j] = t; }
    for (const bi of order) {
      if (frags.length >= TOTAL) break;
      const b = C.blocks[bi], open = b.kind === 'plaza' || b.kind === 'parque' || b.kind === 'parking' || b.kind === 'pantallas';
      const x = b.cx + rng.range(-0.42, 0.42) * (b.x1 - b.x0), z = b.cz + rng.range(-0.42, 0.42) * (b.z1 - b.z0);
      if (open) place(x, z, rng.chance(0.4));
      else { const s = C.safeSpot(x, z); place(s.x, s.z, rng.chance(0.3)); }
    }
    H.total = frags.length;
  }
  function refresh() {
    let n = 0; H.blips.length = 0;
    for (const f of frags) { if (f.got) n++; else H.blips.push(f); }
    H.found = n;
    H.level = 1 + Math.min(4, Math.floor(n / 8));
    H.max = 100 + 25 * (H.level - 1);
    H.radius = 34 + 6 * H.level;
    H.complete = H.total > 0 && n >= H.total;
  }

  // ------------------------------------------------------------------ fragmentos: dibujo
  const CR_VERT = /* glsl */`
varying vec3 vN;
void main() {
  mat4 m = modelViewMatrix * instanceMatrix;
  vN = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * m * vec4(position, 1.0);
}`;
  const CR_FRAG = /* glsl */`
varying vec3 vN;
uniform float uTime;
void main() {
  float f = pow(1.0 - abs(vN.z), 1.6);
  vec3 col = mix(vec3(7.5, 3.6, 0.55), vec3(11.0, 8.6, 4.2), f) * (0.82 + 0.18 * sin(uTime * 5.0));
  gl_FragColor = vec4(col, 1.0);
}`;
  const BM_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
  const BM_FRAG = /* glsl */`
varying vec2 vUv;
uniform float uTime;
void main() {
  float a = pow(1.0 - vUv.y, 2.4) * (0.75 + 0.25 * sin(vUv.y * 60.0 - uTime * 4.0));
  gl_FragColor = vec4(vec3(2.6, 1.55, 0.42) * a, 1.0);
}`;
  function buildMeshes(scene) {
    const n = Math.max(1, frags.length);
    crystal = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.ShaderMaterial({ vertexShader: CR_VERT, fragmentShader: CR_FRAG, uniforms: { uTime: uni.uTime } }), n);
    const bg = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); bg.translate(0, 0.5, 0);
    beam = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({
      vertexShader: BM_VERT, fragmentShader: BM_FRAG, uniforms: { uTime: uni.uTime },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    }), n);
    for (const m of [crystal, beam]) {
      m.frustumCulled = false; m.layers.set(G.L.FX); m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.raycast = () => {};
      scene.add(m);
    }
    beam.renderOrder = 9;
  }
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler(), _qi = new THREE.Quaternion();
  function draw(t, cx, cz) {
    let n = 0, lit = 0;
    for (const f of frags) {
      if (f.got) continue;
      const d2 = M.dist2(f.x, f.z, cx, cz);
      if (d2 > 520 * 520) continue;
      const y = f.y + Math.sin(t * 1.6 + f.ph) * 0.14, k = f.pop ? 1 + f.pop * 2 : 1;
      _e.set(0.35 * Math.sin(t * 0.9 + f.ph), t * 1.5 + f.ph, 0); _q.setFromEuler(_e);
      _p.set(f.x, y, f.z); _s.set(0.27 * k, 0.44 * k, 0.27 * k); _m.compose(_p, _q, _s); _m.toArray(crystal.instanceMatrix.array, n * 16);
      const bw = 0.16 + Math.min(0.5, Math.sqrt(d2) * 0.0022);
      _p.set(f.x, f.gy + 0.05, f.z); _s.set(bw, f.high ? 36 : 28, bw); _m.compose(_p, _qi, _s); _m.toArray(beam.instanceMatrix.array, n * 16);
      n++;
      if (d2 < 42 * 42 && lit < 3) { W.dynLight(f.x, y, f.z, 8.5, 3.0, 1.8, 0.5); lit++; }
    }
    crystal.count = beam.count = n;
    crystal.instanceMatrix.needsUpdate = beam.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------ energía
  const snd = (n, o) => { if (G.Audio) G.Audio.play(n, o); };
  const BURST = 3, RECHARGE = 6;
  let recoveryDelay = 0, turboDelay = 0, pulseBoost = 0, releaseNeeded = false;
  H.spend = function (n) {
    if (H.energy >= n) { H.energy -= n; recoveryDelay = 0.85; return true; }
    if (emptyT <= 0) { emptyT = 1.4; snd('pulse_empty'); G.emit('toast', 'Energía OneCube insuficiente', 'bad'); }
    return false;
  };
  H.add = function (n) { H.energy = Math.min(H.max, H.energy + n); };

  function stamina(dt, sun) {
    H.recovering = false;
    if (P.running && P.onGround && P.speed > 0.6) {
      H.energy = Math.max(0, H.energy - (P.sprint ? 21 : 8) * dt);
      recoveryDelay = 0.8;
    } else if (recoveryDelay > 0) recoveryDelay -= dt;
    else if (H.energy < H.max) {
      H.recovering = true;
      H.add((8 + 5 * sun) * (H.complete ? 1.6 : 1) * dt);
    }
  }

  // El pulso y Mayús utilizan la misma reserva. Al agotarla se requiere una
  // recarga completa y soltar el botón para que no arranque en bucle.
  function turbo(v, dt) {
    if (!I.run) releaseNeeded = false;
    if (!v) pulseBoost = 0;
    const active = !!(v && (I.run || pulseBoost > 0) && !releaseNeeded && !H.turboLocked &&
      v.hp > 0 && !v.sunk && v.speed > -1 && v.stallT <= 0 && !v.in.handbrake && !v.in.brake);
    pulseBoost = Math.max(0, pulseBoost - dt);
    if (active) {
      H.turbo = Math.max(0, H.turbo - dt / BURST);
      v.boostT = 0.12;
      turboDelay = 0.8;
      if (H.turbo < 0.0001) {
        H.turbo = pulseBoost = 0;
        H.turboLocked = true; releaseNeeded = I.run;
      }
      if (!H.boosting && boostSnd <= 0) { snd('whoosh', { vol: 0.8 }); boostSnd = 1.2; }
    } else if (turboDelay > 0) turboDelay -= dt;
    else {
      H.turbo = Math.min(1, H.turbo + dt / RECHARGE);
      if (H.turbo >= 1) H.turboLocked = false;
    }
    if (v && !active) v.boostT = 0;
    H.releaseTurbo = releaseNeeded && !H.turboLocked;
    H.boosting = active;
    boostSnd = Math.max(0, boostSnd - dt);
  }

  function collect(f) {
    f.got = true;
    if (Save.data.frags.indexOf(f.id) < 0) Save.data.frags.push(f.id);
    const lv = H.level;
    refresh();
    H.add(45);
    G.state.money += 60;
    snd('pickup');
    if (FX) { FX.burst('helio', f.x, f.y, f.z, 70, 7); FX.emit('helio', f.x, f.y, f.z, 30, 0, 6, 0, 1.2, undefined, 0.4); }
    G.emit('toast', 'Fragmento de Sol ' + H.found + ' / ' + H.total + '  ·  +$60', 'helio');
    if (H.complete) {
      G.state.money += 5000; H.energy = H.max;
      if (G.HUD) G.HUD.banner('Sol <b>completo</b>', 'Energía OneCube casi inagotable · +$5.000', 'good');
      snd('mission_ok');
    } else if (H.level > lv && G.HUD) {
      G.HUD.banner('Pulso OneCube <b>nivel ' + H.level + '</b>', 'Más alcance y más energía');
      snd('pulse_ready');
    }
    G.emit('fragment', f);
    Save.data.money = Math.round(G.state.money); Save.commit();
  }

  // ------------------------------------------------------------------ Pulso OneCube
  function fire() {
    if (cool > 0 || wave) return;
    if (!H.spend(H.cost)) return;
    const car = P.state === 'car' ? P.vehicle : null;
    wave = { x: P.x, y: P.y + 1.0, z: P.z, t: 0, r: 0, R: H.radius, dur: 1.15, car: car, cars: 0, npcs: 0 };
    cool = 2.2; slowT = 2.6;
    if (car) pulseBoost = H.turboLocked ? 0 : 2.4;
    else {
      P.floatT = 6; P.soft = true;
      if (P.onGround && P.state === 'foot') { P.vy = 5.2; P.onGround = false; P.airT = 0; }
    }
    snd('pulse');
    if (FX) { FX.shake(1.3); FX.emit('helio', P.x, P.y + 1, P.z, 60, 0, 3, 0, 11, undefined, 1.2); }
    R.post.ca = 0.02;
    if (G.HUD && G.HUD.pulseFlash) G.HUD.pulseFlash();
    G.emit('pulse', wave.x, wave.z, wave.R);
  }
  function stepWave(dr) {
    const w = wave;
    w.t += dr;
    const u = M.sat(w.t / w.dur), r0 = w.r;
    w.r = w.R * (1 - Math.pow(1 - u, 2.3));
    w.cars += V.pulse(w.x, w.z, w.r, w.car, r0);
    if (G.NPC) w.npcs += G.NPC.pulse(w.x, w.z, w.r, r0);
    uni.uPulse.value.set(w.x, w.y, w.z, w.r);
    uni.uPulseP.value.set(2.2 + w.r * 0.09, 2.1 * Math.pow(1 - u, 0.9) + 0.2, 0, 0);
    R.post.pulse = Math.max(0, 1 - w.t / 0.75);
    if (FX) {                                           // frente de la onda: chispas a ras de suelo
      const n = 22;
      for (let k = 0; k < n; k++) {
        const a = Math.random() * M.TAU, sx = Math.sin(a), sz = Math.cos(a), x = w.x + sx * w.r, z = w.z + sz * w.r;
        FX.emit('helio', x, Math.max(C.groundY(x, z), C.SEA) + 0.25, z, 1, sx * 5, 1.6, sz * 5, 0.8);
      }
    }
    if (u >= 1) {
      wave = null; uni.uPulseP.value.y = 0; R.post.pulse = 0;
      const n = w.cars + w.npcs;
      if (n > 0) G.emit('toast', 'Pulso OneCube: ' + (w.cars ? w.cars + (w.cars === 1 ? ' vehículo' : ' vehículos') : '') + (w.cars && w.npcs ? ' y ' : '') + (w.npcs ? w.npcs + (w.npcs === 1 ? ' peatón' : ' peatones') : '') + ' en el aire', 'helio');
    }
  }

  // ------------------------------------------------------------------ ciclo
  H.init = function (scene) {
    C = G.City; W = G.World; R = G.Render; V = G.Vehicles; P = G.Player; I = G.Input; FX = G.FX;
    rng = new M.RNG(G.SEED + 9091);
    Save.load();
    G.state.money = Save.data.money;
    scatter();
    for (const id of Save.data.frags) if (frags[id]) frags[id].got = true;
    refresh();
    H.energy = Math.min(H.max, 70);
    buildMeshes(scene || R.scene);
    G.on('solarJump', () => { if (FX) { FX.burst('helio', P.x, P.y + 0.2, P.z, 36, 4); FX.emit('helio', P.x, P.y, P.z, 16, 0, -4, 0, 1.4, undefined, 0.5); } });
    G.on('exitVehicle', () => { pulseBoost = 0; });
    G.on('respawn', () => { H.energy = Math.max(H.energy, 40); });
    window.addEventListener('beforeunload', () => { Save.data.money = Math.round(G.state.money); Save.commit(); });
  };

  H.update = function (dt) {
    if (!crystal) return;
    const st = G.state, dr = st.dtReal || dt, play = st.mode === 'play', cam = R.camera.position, env = G.env;
    // onda y cámara lenta (en tiempo real: la simulación va ralentizada)
    if (wave) stepWave(dr);
    if (slowT > 0) {
      slowT -= dr;
      st.timeScale = slowT <= 0 ? 1 : M.lerp(1, 0.3, M.smooth(0, 1.5, slowT));
    }
    if (cool > 0) cool -= dr;
    if (emptyT > 0) emptyT -= dr;
    for (const f of frags) if (f.pop > 0) f.pop = Math.max(0, f.pop - dr * 4);

    // recarga solar
    const sun = M.sat(env.sunElev * 4) * (1 - 0.8 * M.sat((env.cloud - 0.3) / 0.6)) * (1 - 0.6 * (env.fog || 0));
    H.sun = sun;
    if (play) {
      stamina(dt, sun);
      const ready = H.energy >= H.cost;
      if (ready && !wasReady) snd('pulse_ready', { vol: 0.6 });
      wasReady = ready;

      // acciones
      if (I.pulse && P.state !== 'down') fire();
      const v = P.state === 'car' ? P.vehicle : null;
      turbo(v, dt);

      // recogida
      const py = P.y + 1.0, reach = v ? 2.7 : 1.75;
      for (const f of frags) {
        if (f.got || Math.abs(f.x - P.x) > 6 || Math.abs(f.z - P.z) > 6) continue;
        const dx = f.x - P.x, dz = f.z - P.z, dy = f.y - py;
        if (dx * dx + dz * dz + dy * dy < reach * reach) collect(f);
      }
      // guardado periódico del dinero
      saveT -= dr;
      if (saveT <= 0) { saveT = 5; const m = Math.round(st.money); if (m !== lastMoney) { lastMoney = m; Save.data.money = m; Save.commit(); } }
    }

    // destellos de los fragmentos cercanos
    sparkT -= dt;
    if (sparkT <= 0 && FX) {
      sparkT = 0.09;
      for (const f of frags) {
        if (f.got || M.dist2(f.x, f.z, cam.x, cam.z) > 70 * 70) continue;
        FX.emit('helio', f.x, f.y, f.z, 1, 0, 0.9, 0, 0.55, undefined, 0.6);
      }
    }
    draw(st.time, cam.x, cam.z);
  };
})();
