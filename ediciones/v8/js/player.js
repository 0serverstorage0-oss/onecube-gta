// ONECUBE — jugador: movimiento a pie, salto, nado, entrada/salida de vehículos y cámara en tercera persona.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  let W, C, R, I, camera;
  const WALK = 1.7, JOG = 4.3, RUN = 8.4, SPRINT = 11.6, GRAV = 24, JUMP = 7.4, RAD = 0.33;

  const P = G.Player = {
    x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, speed: 0, onGround: true, state: 'foot', vehicle: null,
    health: 100, hurtT: 99, phase: 0, gait: 0, look: null, prompt: '', near: null, airT: 0, jumpBoost: 1, honking: false,
    shake: 0, downT: 0, downKind: '', invuln: 0, flash: 0, floatT: 0, airJump: false, soft: false, ride: null,
    sprint: false, running: false, carry: 0, leap: false,
    cam: { yaw: Math.PI, pitch: 0.11, mode: 1, tx: 0, ty: 0, tz: 0, idle: 9, fov: 58, d: 4, fade: 0 }
  };
  let lastStep = 0;
  let shiftWindow = 0, tired = false;
  function stopRun() {
    shiftWindow = P.carry = 0;
    P.running = P.sprint = P.leap = false;
  }
  G.on('mode', () => { shiftWindow = 0; });

  P.init = function () {
    W = G.World; C = G.City; R = G.Render; I = G.Input; camera = R.camera;
    P.look = G.Chars.heroLook();
    const s = C.spawn || { x: 0, z: 0, yaw: 0 };
    P.teleport(s.x, s.z, s.yaw);
  };

  const groundAt = (x, z, feet, step) => Math.max(C.groundY(x, z), W.supportY(x, z, 0.12, feet, step),
    G.Fuente?.floor(x, z) ?? -Infinity);

  P.teleport = function (x, z, yaw) {
    P.x = x; P.z = z; P.y = groundAt(x, z, 1e3, 0); P.vx = P.vy = P.vz = 0; P.onGround = true;
    if (P.state !== 'car') P.state = 'foot';
    P.speed = P.airT = 0;
    stopRun(); tired = P.airJump = P.soft = false; P.ride = null; P.floatT = 0;
    G.Avatar?.reset();
    if (yaw !== undefined) { P.yaw = yaw; P.cam.yaw = yaw; }
    P.cam.tx = x; P.cam.ty = P.y + 1.5; P.cam.tz = z; P.cam.d = 3.5;
  };

  P.damage = function (n, cause) {
    if (P.invuln > 0 || P.state === 'down' || n <= 0) return;
    P.health -= n; P.hurtT = 0; P.flash = Math.min(1, P.flash + n / 40); P.shake = Math.min(1.2, P.shake + n / 50);
    G.emit('hurt', n, cause);
    if (P.health <= 0) { P.health = 0; P.goDown('ko'); }
  };
  // Deja al jugador fuera de combate ('ko' → hospital) o detenido ('busted' → comisaría)
  P.goDown = function (kind) {
    if (P.state === 'down') return;
    if (P.state === 'car') P.exit(true);
    stopRun();
    P.state = 'down'; P.downT = 0; P.downKind = kind; P.vx = P.vz = 0;
    G.emit('playerDown', kind);
  };
  function respawn() {
    const kind = P.downKind === 'busted' ? 'policia' : 'hospital';
    let b = null; for (const k of C.blocks) if (k.kind === kind) { b = k; break; }
    const x = b ? b.cx : C.spawn.x, z = b ? b.z1 - 2.0 : C.spawn.z;
    P.state = 'foot'; P.health = 100; P.invuln = 3; P.flash = 0;
    P.teleport(x, z, b ? Math.PI / 2 : C.spawn.yaw);          // a lo largo de la acera: la cámara no queda contra la fachada
    G.emit('respawn', P.downKind);
  }

  // ------------------------------------------------------------------ vehículos
  P.enter = function (v) {
    const V = G.Vehicles;
    if (!v || !V || P.state !== 'foot' || !V.take(v)) return false;
    P.state = 'car'; P.vehicle = v; G.state.inVehicle = true; P.prompt = '';
    stopRun(); P.ride = null;
    P.cam.idle = 9;
    if (G.Audio) { G.Audio.play('door'); G.Audio.engine.start(v.def.engine || 'car'); }
    G.emit('enterVehicle', v);
    return true;
  };
  P.exit = function (force) {
    const v = P.vehicle; if (!v) return false;
    if (!force && v.flying) { G.emit('toast', 'Mantén E para aterrizar antes de bajar'); return false; }
    if (!force && Math.abs(v.speed) > 9) { G.emit('toast', 'Frena para bajar'); return false; }
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), side = v.def.w / 2 + 0.75;
    const cand = [[cy * side, -sy * side], [-cy * side, sy * side], [-sy * (v.def.len / 2 + 0.9), -cy * (v.def.len / 2 + 0.9)], [0, 0]];
    let px = v.x, pz = v.z;
    for (const c of cand) {
      const x = v.x + c[0], z = v.z + c[1];
      if (!W.blocked(x, v.y + 1.0, z, 0.36, 1) && !(G.Vehicles.occupied && G.Vehicles.occupied(x, z, 0.4, v))) { px = x; pz = z; break; }
    }
    P.vehicle = null; P.state = 'foot'; G.state.inVehicle = false; P.honking = false;
    P.speed = 0;
    P.x = px; P.z = pz; P.y = Math.max(groundAt(px, pz, v.y + 1.2, 0), v.y - 0.3); P.yaw = v.yaw; P.vx = P.vz = P.vy = 0; P.onGround = true;
    G.Vehicles.release(v);
    if (G.Audio) { G.Audio.play('door'); G.Audio.engine.stop(); G.Audio.horn(false); }
    G.emit('exitVehicle', v);
    return true;
  };

  // ------------------------------------------------------------------ actualización
  P.update = function (dt) {
    if (dt <= 0) return;
    P.hurtT += dt; if (P.invuln > 0) P.invuln -= dt;
    P.flash = M.damp(P.flash, 0, 2.5, dt);
    if (P.health < 100 && P.hurtT > 7 && P.state !== 'down') P.health = Math.min(100, P.health + dt * 5);
    if (P.state === 'down') {
      P.downT += dt;
      if (P.downT > 3.0) respawn();
      else if (!G.Avatar?.ready) G.Chars.draw(P.x, P.y + 0.12, P.z, P.yaw, P.look, 0, 0, 2, -1.45);
      return;
    }
    if (P.state === 'car') updateCar(dt); else updateFoot(dt);
  };

  function updateCar() {
    const v = P.vehicle;
    v.in.throttle = I.throttle; v.in.brake = I.brake; v.in.steer = I.steer; v.in.handbrake = I.handbrake;
    if (v.def.canFly) {
      v.in.ascend = I.ascend;
      v.in.descend = I.descend;
    }
    if (P.honking !== I.horn) { P.honking = I.horn; if (G.Audio) G.Audio.horn(I.horn); if (I.horn) G.emit('horn', v.x, v.z); }
    P.x = v.x; P.y = v.y; P.z = v.z; P.yaw = v.yaw; P.speed = Math.abs(v.speed); P.vx = v.vx; P.vz = v.vz;
    P.prompt = '';
    if (I.enter) P.exit(false);
  }

  function updateFoot(dt) {
    const cam = P.cam;
    let mx = I.moveX, my = I.moveY;
    const ml = Math.min(1, Math.hypot(mx, my));
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    const dx = sy * my - cy * mx, dz = cy * my + sy * mx, want = Math.hypot(dx, dz);
    const gh = C.groundY(P.x, P.z), deep = gh < C.SEA - 1.3;
    let swim = P.state === 'swim';
    if (!swim && deep && P.y < C.SEA - 0.9) { swim = true; P.state = 'swim'; P.vy = 0; G.emit('splash', P.x, C.SEA, P.z, 1); }
    else if (swim && !deep) { swim = false; P.state = 'foot'; P.onGround = true; P.y = Math.max(P.y, gh); }
    const floating = P.floatT > 0, H = G.Helio;
    if (swim) { stopRun(); P.soft = P.airJump = false; }
    shiftWindow = Math.max(0, shiftWindow - (G.state.dtReal || dt));
    if (!I.run) P.sprint = false;
    if (!swim && (I.hit('ShiftLeft') || I.hit('ShiftRight') || I.pad?.h[10] || I.pad?.h[4])) {
      P.sprint = shiftWindow > 0;
      shiftWindow = P.sprint ? 0 : 0.34;
    }
    if (H && H.energy <= 0.01) tired = true;
    if (tired && (!H || H.energy >= 13)) tired = false;
    if (tired) P.sprint = false;
    P.running = !swim && I.run && !tired && want > 0.01;
    const pace = P.running ? (P.sprint ? SPRINT : RUN) : (I.down('AltLeft') || I.down('ControlLeft') ? WALK : JOG);
    const pool = G.Fuente?.depth(P.x, P.y, P.z) || 0;
    const top = (swim ? 2.4 : pace + P.carry) * (want > 0.01 ? ml : 0) * (floating && !P.onGround ? 0.85 : 1)
      / (1 + pool * 1.75);
    const tvx = want > 0.01 ? dx / want * top : 0, tvz = want > 0.01 ? dz / want * top : 0;
    const acc = (P.onGround || swim) ? (want > 0.01 ? 12 : 15) : (P.leap ? 1.45 : 3.2);
    P.vx = M.damp(P.vx, tvx, acc, dt); P.vz = M.damp(P.vz, tvz, acc, dt);
    if (want > 0.01) P.yaw = M.dampAng(P.yaw, Math.atan2(dx, dz), 13, dt);

    if (I.jump && P.onGround && !swim) {
      const speed = Math.hypot(P.vx, P.vz);
      P.leap = speed > JOG + 0.8 || P.jumpBoost > 1.2;
      P.carry = P.leap ? Math.min(2.6, speed * 0.20) : 0;
      if (speed > 0.01) { P.vx += P.vx / speed * P.carry; P.vz += P.vz / speed * P.carry; }
      P.vy = JUMP * P.jumpBoost; P.onGround = false; P.airT = 0; P.airJump = false;
      G.emit('jump', P.jumpBoost);
      if (G.Audio) G.Audio.play(P.jumpBoost > 1.2 ? 'whoosh' : 'jump');
      P.jumpBoost = 1;
    } else if (I.jump && !P.onGround && !swim && !P.airJump && P.airT > 0.06 && G.Helio && G.Helio.spend(G.Helio.jumpCost)) {
      // Salto solar: un segundo impulso en el aire a cambio de energía ONECUBE (y aterrizaje amortiguado)
      P.airJump = true; P.soft = true;
      P.vy = Math.max(P.vy, 0) * 0.35 + 13.6;
      P.leap = true;
      if (want > 0.01) {
        const kick = Math.min(5.2, 2.6 + Math.hypot(P.vx, P.vz) * 0.21);
        P.vx += dx / want * kick; P.vz += dz / want * kick;
        P.carry = Math.min(6, P.carry + kick * 0.8);
      }
      G.emit('solarJump');
      if (G.Audio) G.Audio.play('whoosh');
    }

    // desplazamiento horizontal con colisión (en pasos cortos)
    const dist = Math.hypot(P.vx, P.vz) * dt, steps = Math.max(1, Math.min(8, Math.ceil(dist / 0.2)));
    let nx = P.x, nz = P.z;
    if (P.ride && P.onGround && !P.ride.dead) { nx += P.ride.vx * dt; nz += P.ride.vz * dt; }      // el vehículo que pisa lo arrastra
    for (let s = 0; s < steps; s++) {
      nx += P.vx * dt / steps; nz += P.vz * dt / steps;
      const h = W.resolve(nx, nz, RAD, P.y + 0.5, P.y + 1.7, 1, 0);
      nx = h.x; nz = h.z;
      if (h.n > 0) { const vn = P.vx * h.nx + P.vz * h.nz; if (vn < 0) { P.vx -= vn * h.nx; P.vz -= vn * h.nz; } }
    }
    if (G.Vehicles && G.Vehicles.pushOut) { const r = G.Vehicles.pushOut(nx, nz, RAD, P.y); nx = r.x; nz = r.z; }
    const bounds = C.bounds;
    if (bounds) { nx = M.clamp(nx, bounds.x0, bounds.x1); nz = M.clamp(nz, bounds.z0, bounds.z1); }
    P.x = nx; P.z = nz;

    // vertical
    if (swim) {
      P.y = M.damp(P.y, C.SEA - 1.36 + 0.04 * Math.sin(G.state.time * 2.2), 6, dt); P.vy = 0; P.onGround = false;
    } else {
      let gy = groundAt(nx, nz, P.y, P.onGround ? 0.55 : 0.25);
      P.ride = null;
      if (G.Vehicles && G.Vehicles.supportY) {          // capós, techos y cajas de pickup son pisables
        const vy = G.Vehicles.supportY(nx, nz, P.y, P.onGround ? 0.45 : 0.25);
        if (vy > gy) { gy = vy; P.ride = G.Vehicles.supportV; }
      }
      if (P.onGround) {
        if (gy < P.y - 0.6) { P.onGround = false; P.airT = 0; }
        else { P.y = Math.abs(gy - P.y) < 0.02 ? gy : M.damp(P.y, gy, 26, dt); P.vy = 0; }
      }
      if (!P.onGround) {
        P.airT += dt;
        const g = floating ? 7 : GRAV;
        P.vy -= g * dt; if (floating) P.vy = Math.max(P.vy, -4.2);
        P.y += P.vy * dt;
        if (P.y <= gy && P.vy <= 0) {
          const imp = -P.vy;
          P.y = gy; P.vy = 0; P.onGround = true;
          const soft = P.soft;
          P.airJump = false; P.soft = false;
          if (imp > 4 && G.Audio) G.Audio.play('land', { vol: M.sat(imp / 14) * (soft ? 0.6 : 1) });
          if (imp > 17 && !soft) P.damage((imp - 17) * 6, 'caida');
          G.emit('land', imp, soft, P.leap || P.airT > 0.85);
          P.leap = false; P.carry = 0;
        }
      }
    }
    if (P.floatT > 0) P.floatT -= dt;

    // animación
    const sp = Math.hypot(P.vx, P.vz); P.speed = sp;
    const run = M.sat((sp - JOG) / (RUN - JOG));
    P.gait = swim ? 1 : (sp < 0.25 ? 0 : (sp < JOG ? M.remap(sp, 0.25, JOG * 0.8, 0.45, 1) : 1 + run));
    if (G.Avatar?.ready) P.phase += dt * G.Avatar.cadence(P);
    else P.phase += dt * sp * M.lerp(3.3, 2.05, run) + (swim ? dt * 3 : 0);
    const si = Math.floor(P.phase / Math.PI);
    if (si !== lastStep) {
      lastStep = si;
      if (!pool && P.onGround && sp > 0.6 && G.Audio) G.Audio.play(G.env.wet > 0.4 ? 'step_wet' : 'step', { vol: 0.35 + 0.4 * run });
    }
    if (!G.Avatar?.ready && swim) {
      G.Chars.draw(P.x - Math.sin(P.yaw) * 0.75, C.SEA - 0.34, P.z - Math.cos(P.yaw) * 0.75, P.yaw, P.look, P.phase, 1, 0, 1.25);
    } else if (!G.Avatar?.ready) {
      const pose = floating && !P.onGround ? 2 : (!P.onGround && P.airT > 0.1 ? 3 : 0);
      G.Chars.draw(P.x, P.y, P.z, P.yaw, P.look, P.phase, P.gait, pose, 0);
    }

    // vehículo cercano
    const V = G.Vehicles;
    const v = V && V.nearest ? V.nearest(P.x, P.z, 3.3, P.y) : null;
    P.near = v;
    const wreck = !!v && v.hp <= 0;                 // motor averiado: no se puede conducir
    P.prompt = v ? (wreck ? 'Destruido · ' : 'Subir · ') + v.def.label : '';
    P.promptKey = wreck ? '' : 'F';
    if (I.enter && v) { if (wreck) G.emit('toast', 'El vehículo quedó destruido', 'bad'); else P.enter(v); }
  }

  // ------------------------------------------------------------------ cámara
  const DIST_FOOT = [2.5, 3.7, 5.6], DIST_CAR = [2.6, 4.4, 7.5];
  P.updateCamera = function (dt) {
    const cam = P.cam, v = P.vehicle, inCar = P.state === 'car' && v;
    const play = G.state.mode === 'play';
    if (play) {
      if (I.cam) cam.mode = (cam.mode + 1) % 3;
      cam.yaw -= I.lookX; cam.pitch = M.clamp(cam.pitch + I.lookY, -Math.PI / 2, Math.PI / 2);
      cam.idle = (Math.abs(I.lookX) + Math.abs(I.lookY) > 0.0004) ? 0 : cam.idle + dt;
    }
    let tx, ty, tz, D;
    if (inCar) {
      tx = v.x; ty = v.y + v.lift + v.def.h * 0.82 + 0.35; tz = v.z; D = v.def.len * 0.85 + DIST_CAR[cam.mode];
      const turning = Math.abs(v.in.steer) > 0.1;
      if (cam.idle > (turning ? 0.55 : v.flying ? 0.8 : 2.2) && (Math.abs(v.speed) > 1.5 || v.flying) && play) {
        const lead = turning && v.hitT > 0.35 ? M.clamp(v.yawRate * 0.09, -0.16, 0.16) : 0;
        const heading = v.yaw + (v.speed < -2 ? Math.PI : 0);
        const drift = v.flying ? M.clamp(M.angDiff(heading, Math.atan2(v.vx, v.vz)), -0.55, 0.55) * M.smooth(3, 14, Math.abs(v.speed)) : 0;
        const want = heading + 0.46 * drift + lead;
        cam.yaw = M.dampAng(cam.yaw, want, turning ? 5.5 : v.flying ? 4.6 : 3.5 * M.sat(Math.abs(v.speed) / 7), dt);
        const pitch = v.flying ? 0.24 - M.clamp(v.vy * 0.014, -0.24, 0.16) : 0.2 + Math.sign(v.speed) * v.gp;
        cam.pitch = M.damp(cam.pitch, M.clamp(pitch, -0.35, 0.95), 2.2, dt);
      }
    } else {
      tx = P.x; ty = P.y + (P.state === 'swim' ? 1.75 : 1.52); tz = P.z; D = DIST_FOOT[cam.mode];
      if (P.state === 'down') D += 2;
    }
    // objetivo suavizado (oculta escalones y microtemblores de la física)
    cam.tx = M.damp(cam.tx, tx, 22, dt); cam.tz = M.damp(cam.tz, tz, 22, dt); cam.ty = M.damp(cam.ty, ty, 10, dt);
    if (Math.abs(cam.tx - tx) + Math.abs(cam.tz - tz) > 30) { cam.tx = tx; cam.ty = ty; cam.tz = tz; }
    const yaw = cam.yaw + (inCar && I.lookBack ? Math.PI : 0);
    // La órbita se detiene antes de entrar en el suelo. La mirada sí llega al cenit.
    const orbit = Math.max(cam.pitch, inCar ? -0.11 : -0.26);
    const cp = Math.cos(orbit), sp = Math.sin(orbit), sy = Math.sin(yaw), cy = Math.cos(yaw);
    const ox = -sy * cp, oy = sp, oz = -cy * cp;
    // colisión de cámara: acorta la distancia si hay algo sólido entre el objetivo y la cámara
    let f = W.sweep(cam.tx, cam.ty, cam.tz, cam.tx + ox * D, cam.ty + oy * D, cam.tz + oz * D, 0.24, 263, 20);
    if (G.Vehicles && G.Vehicles.sweep) f = Math.min(f, G.Vehicles.sweep(cam.tx, cam.ty, cam.tz, cam.tx + ox * D, cam.ty + oy * D, cam.tz + oz * D, 0.3, inCar ? v : null));
    const dd = Math.max(0.55, D * f - (f < 1 ? 0.18 : 0));
    cam.d = dd < cam.d ? M.damp(cam.d, dd, 40, dt) : M.damp(cam.d, dd, 5, dt);
    let cx = cam.tx + ox * cam.d, cyy = cam.ty + oy * cam.d, cz = cam.tz + oz * cam.d;
    // En una cresta también debe quedar libre el tramo intermedio de la vista.
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const floor = C.groundY(M.lerp(cam.tx, cx, t), M.lerp(cam.tz, cz, t)) + 0.28;
      cyy = Math.max(cyy, cam.ty + (floor - cam.ty) / t);
    }
    cyy = Math.max(cyy, C.SEA + 0.28, (G.Fuente?.floor(cx, cz) ?? -Infinity) + 0.21);
    if (G.Fuente?.depth(cx, cyy - 0.12, cz)) cyy = C.pool.y + 0.12;
    // sacudida
    P.shake = M.damp(P.shake, 0, 5, dt);
    const sh = G.settings.camShake ? P.shake : 0;
    if (sh > 0.002) { const t = performance.now() * 0.05; cx += Math.sin(t * 1.7) * sh * 0.09; cyy += Math.sin(t * 2.3 + 1) * sh * 0.09; cz += Math.cos(t * 1.9) * sh * 0.09; }
    camera.position.set(cx, cyy, cz);
    camera.up.set(0, 1, 0);
    const freeLook = M.smooth(0.05, 1.3, -cam.pitch);
    const follow = Math.atan2(cam.ty + (inCar ? 0.25 : 0.1) - cyy, cp * cam.d);
    const elevation = M.lerp(follow + orbit - cam.pitch, -cam.pitch, freeLook);
    const shoulder = inCar ? 0 : Math.atan2(0.28, cam.d) * Math.cos(cam.pitch);
    cam.bank = M.damp(cam.bank || 0, inCar && v.flying && G.settings.camShake ? v.roll * 0.06 : 0, 5, dt);
    camera.rotation.set(elevation, yaw + Math.PI - shoulder, cam.bank, 'YXZ');
    const fovT = inCar ? 58 + Math.min(22, Math.abs(v.speed) * 0.45 + (v.boostT > 0 ? 5 : 0)) : 58 + 6 * M.smooth(RUN, SPRINT, P.speed);
    cam.fov = M.damp(cam.fov, fovT, 4, dt);
    if (Math.abs(camera.fov - cam.fov) > 0.02) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
    // fundido (desmayo / detención / reaparición)
    const fadeT = P.state === 'down' ? M.smooth(1.5, 2.7, P.downT) : 0;
    cam.fade = fadeT > cam.fade ? fadeT : M.damp(cam.fade, fadeT, 2.2, dt);
    R.post.fade = cam.fade;
    R.post.speed = inCar ? M.sat((Math.abs(v.speed) - 22) / 30) : 0;
  };
})();
