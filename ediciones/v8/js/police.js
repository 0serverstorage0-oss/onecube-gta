// ONECUBE — policía: nivel de ALERTA (0–4), patrullas con física que persiguen por la retícula de calles,
// agentes que bajan a detener a pie, pérdida de la alerta al salir de su vista y multas.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  let C, W, V, T, CM, P, R, I, rng, copLook;
  const Po = G.Police = { level: 0, heat: 0, seen: false, units: [], sirenVol: 0, sirenPan: 0, arrest: 0, busts: 0 };
  const WANT = [0, 1, 2, 3, 5], TOP = [0, 27, 31, 35, 40];
  const tmp = { x: 0, z: 0 };
  let minor = 0, unseenT = 0, spawnT = 0, grace = 0, pendingMsg = '', warnT = 0, ramT = 0;
  const snd = (n, o) => { if (G.Audio) G.Audio.play(n, o); };
  const levelOf = (h) => (h <= 0 ? 0 : (h < 26 ? 1 : (h < 52 ? 2 : (h < 78 ? 3 : 4))));

  // ------------------------------------------------------------------ delitos
  function addHeat(n, cap) {
    if (!P || P.state === 'down' || G.state.mode !== 'play') return;
    const before = Po.heat;
    Po.heat = Po.heat < cap ? Math.min(cap, Po.heat + n) : Math.min(100, Po.heat + n * 0.2);
    if (before <= 0 && Po.heat > 0) { grace = 8; unseenT = 0; } else unseenT = Math.min(unseenT, 2.5);
  }
  // Las faltas leves (romper mobiliario, golpes) sólo llaman la atención si se acumulan
  function minorCrime(n, heat, cap) {
    minor += n;
    if (Po.heat > 0 || minor >= 6) { addHeat(heat, cap); minor = 0; }
  }

  Po.init = function () {
    C = G.City; W = G.World; V = G.Vehicles; T = G.Traffic; CM = G.CarModels; P = G.Player; R = G.Render; I = G.Input;
    rng = new M.RNG(G.SEED + 1337);
    copLook = G.Chars.copLook();
    G.on('crime', (kind, amt, other) => {
      if (kind === 'prop') minorCrime(2.2, 7, 24);
      else if (kind === 'crash') minorCrime(2 + (amt || 0) * 0.35, 8 + (amt || 0) * 0.4, 45);
      else if (kind === 'cop') {
        // sólo cuenta si es el jugador quien embiste (no cuando la patrulla le alcanza por detrás)
        const mine = P.vehicle ? Math.abs(P.vehicle.speed) : 0, theirs = other ? Math.hypot(other.vx, other.vz) : 0;
        if (ramT <= 0 && mine > theirs + 1.5) { ramT = 2.5; addHeat(10 + (amt || 0) * 0.4, 100); }
      }
    });
    G.on('carjack', () => addHeat(16, 48));
    G.on('npcHit', (n, v) => { if (v && v === P.vehicle) addHeat(22, 100); });
    G.on('pulse', (x, z, r) => { for (const u of Po.units) if (u.off && M.dist(u.off.x, u.off.z, x, z) < r) u.off.stun = 4.5; });
    G.on('playerDown', (kind) => {
      if (kind === 'ko') { const fee = Math.min(Math.round(G.state.money), 90); G.state.money -= fee; pendingMsg = fee > 0 ? 'Factura del hospital: −$' + fee : ''; }
      clear();
    });
    G.on('respawn', () => {
      for (const u of Po.units) { u.v.siren = 0; V.remove(u.v); }
      Po.units.length = 0;
      if (pendingMsg) { G.emit('toast', pendingMsg, 'bad'); pendingMsg = ''; }
    });
    G.on('exitVehicle', (v) => { if (v && v.def.id === 'police') v.siren = 0; });
  };
  function clear() {
    Po.heat = 0; minor = 0; Po.arrest = 0; grace = 0;
    for (const u of Po.units) { u.leave = true; u.off = null; }
  }
  // El jugador se lleva una patrulla que le perseguía
  Po.eject = function (v) {
    for (let i = Po.units.length - 1; i >= 0; i--) if (Po.units[i].v === v) Po.units.splice(i, 1);
    v.siren = 0;
    addHeat(30, 100);
  };

  function bust() {
    if (P.state === 'down') return;
    const fine = Math.min(Math.round(G.state.money), 80 + 70 * Po.level);
    G.state.money -= fine; Po.busts++;
    pendingMsg = fine > 0 ? 'Multa: −$' + fine : '';
    P.goDown('busted');
  }

  // ------------------------------------------------------------------ unidades
  function adopt(v) {
    v.ctrl = 'cop'; v.siren = 1; v.blink = 0; v.sleeping = false; v.in.handbrake = false; v.exAI = false;
    const u = { v: v, x: v.x, z: v.z, tx: v.x, tz: v.z, think: 0, stuck: 0, rev: 0, los: false, leave: false, leaveT: 0, off: null, d: 999, dn: 99, turn: false, direct: false, stun: false, at: null, prev: null, dead: false, age: 0 };
    Po.units.push(u);
    return u;
  }
  function spawnUnit() {
    for (const v of V.list) {            // una patrulla del tráfico cercano se suma a la persecución
      if (!v.dead && v.ctrl === 'ai' && v.def.id === 'police' && M.dist2(v.x, v.z, P.x, P.z) < 175 * 175) { T.eject(v, false); return adopt(v); }
    }
    const cam = R.camera, fx = -cam.matrixWorld.elements[8], fz = -cam.matrixWorld.elements[10];
    for (let k = 0; k < 24; k++) {
      const seg = C.segs[rng.int(0, C.segs.length - 1)];
      const mid = (seg.a0 + seg.a1) / 2, mx = seg.ns ? seg.c : mid, mz = seg.ns ? mid : seg.c;
      if (Math.abs(mx - P.x) > 240 || Math.abs(mz - P.z) > 240) continue;
      const s = rng.range(seg.a0 + 10, seg.a1 - 10);
      const dir = (seg.ns ? P.z - s : P.x - s) >= 0 ? 1 : -1, lanes = C.lanes(seg.half);
      T.lanePos(seg, dir, rng.int(0, lanes.length - 1), s, tmp);
      const dx = tmp.x - P.x, dz = tmp.z - P.z, d = Math.hypot(dx, dz);
      if (d < 95 || d > 215) continue;
      if (d < 175 && (dx * fx + dz * fz) > 0.3 * d) continue;           // no aparecer a la vista
      if (V.occupied(tmp.x, tmp.z, 7, null)) continue;
      const yaw = seg.ns ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      const v = V.spawn(CM.byId.police, tmp.x, tmp.z, yaw, { ctrl: 'cop', y: 0 });
      v.vx = Math.sin(yaw) * 14; v.vz = Math.cos(yaw) * 14; v.speed = 14;
      return adopt(v);
    }
    return null;
  }

  // ------------------------------------------------------------------ navegación por la retícula (voraz hacia el objetivo)
  function nearestIdx(arr, x) { let b = 0, bd = 1e9; for (let k = 0; k < arr.length; k++) { const d = Math.abs(x - arr[k]); if (d < bd) { bd = d; b = k; } } return b; }
  function nextFrom(n, from, gx, gz) {
    let best = null, bs = 1e9;
    for (let q = 0; q < 4; q++) {
      const i = n[0] + (q === 0 ? -1 : (q === 1 ? 1 : 0)), j = n[1] + (q === 2 ? -1 : (q === 3 ? 1 : 0));
      if (i < 0 || j < 0 || i > C.NX || j > C.NZ || (from && i === from[0] && j === from[1])) continue;
      const c = Math.abs(C.xs[i] - gx) + Math.abs(C.zs[j] - gz);
      if (c < bs) { bs = c; best = [i, j]; }
    }
    return best;
  }
  function plan(u, gx, gz) {
    const v = u.v, xs = C.xs, zs = C.zs;
    const i0 = nearestIdx(xs, v.x), j0 = nearestIdx(zs, v.z);
    const onNS = Math.abs(v.x - xs[i0]) <= C.xw[i0] + 4, onEW = Math.abs(v.z - zs[j0]) <= C.zw[j0] + 4;
    u.direct = false;
    if (!onNS && !onEW) {                 // fuera de la calzada: vuelve a la calle más cercana
      if (Math.abs(v.x - xs[i0]) < Math.abs(v.z - zs[j0])) { u.tx = xs[i0]; u.tz = v.z; } else { u.tx = v.x; u.tz = zs[j0]; }
      u.turn = true; u.dn = 20; return;
    }
    const cand = [];
    let ns = onNS;
    if (onNS && onEW) {
      if (!u.at || u.at[0] !== i0 || u.at[1] !== j0) { u.prev = u.at; u.at = [i0, j0]; }
      for (let q = 0; q < 4; q++) {
        const i = i0 + (q === 0 ? -1 : (q === 1 ? 1 : 0)), j = j0 + (q === 2 ? -1 : (q === 3 ? 1 : 0));
        if (i >= 0 && j >= 0 && i <= C.NX && j <= C.NZ) cand.push([i, j]);
      }
    } else if (onNS) {
      const j = v.z < zs[j0] ? j0 - 1 : j0;
      if (j >= 0) cand.push([i0, j]); if (j + 1 <= C.NZ) cand.push([i0, j + 1]);
    } else {
      const i = v.x < xs[i0] ? i0 - 1 : i0;
      if (i >= 0) cand.push([i, j0]); if (i + 1 <= C.NX) cand.push([i + 1, j0]);
    }
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    let best = null, bs = 1e9;
    for (const n of cand) {
      const dx = xs[n[0]] - v.x, dz = zs[n[1]] - v.z, dn = Math.hypot(dx, dz);
      let cost = dn + Math.abs(xs[n[0]] - gx) + Math.abs(zs[n[1]] - gz);
      if (dn > 1 && (dx * sy + dz * cy) / dn < -0.3) cost += 34;                       // exigiría media vuelta
      if (u.prev && n[0] === u.prev[0] && n[1] === u.prev[1]) cost += 30;              // no volver por donde vino
      if (cost < bs) { bs = cost; best = n; }
    }
    if (!best) { u.tx = gx; u.tz = gz; u.dn = 30; return; }
    const nx = xs[best[0]], nz = zs[best[1]];
    if (onNS && onEW) ns = best[0] === i0;                                           // sale por una calle N-S o E-O
    // punto de entrada al siguiente cruce, por el carril derecho
    if (ns) {
      const dir = nz >= v.z ? 1 : -1, off = C.lanes(C.xw[best[0]])[0];
      u.tx = nx - dir * off; u.tz = nz - dir * (C.zw[best[1]] + 3);
    } else {
      const dir = nx >= v.x ? 1 : -1, off = C.lanes(C.zw[best[1]])[0];
      u.tx = nx - dir * (C.xw[best[0]] + 3); u.tz = nz + dir * off;
    }
    u.dn = Math.hypot(u.tx - v.x, u.tz - v.z);
    const nxt = nextFrom(best, onNS && onEW ? [i0, j0] : null, gx, gz);
    u.turn = !nxt || (ns ? nxt[0] !== best[0] : nxt[1] !== best[1]);
  }

  function think(u) {
    const v = u.v, d = u.d;
    if (u.leave) { plan(u, v.x + (v.x - P.x) * 6, v.z + (v.z - P.z) * 6); u.los = false; return; }
    u.los = d < 80 && W.sweep(v.x, v.y + 1.4, v.z, P.x, P.y + 1.4, P.z, 0.35, 263, Math.max(4, Math.ceil(d / 2.4))) >= 1;
    if (u.los) {
      const lead = P.state === 'car' ? Math.min(0.8, d / 40) : 0;
      u.tx = P.x + P.vx * lead; u.tz = P.z + P.vz * lead; u.direct = true; u.turn = false; u.dn = d;
    } else plan(u, P.x, P.z);
  }

  function drive(u, dt) {
    const v = u.v, inp = v.in;
    u.think -= dt;
    if (u.think <= 0) { u.think = 0.18 + rng.next() * 0.1; think(u); }
    if (u.stun || u.off) { inp.throttle = 0; inp.brake = u.off ? 1 : 0; inp.steer = 0; inp.handbrake = !!u.off && Math.abs(v.speed) < 2; return; }
    const dx = u.tx - v.x, dz = u.tz - v.z, dist = Math.hypot(dx, dz);
    const err = dist > 0.5 ? M.angDiff(v.yaw, Math.atan2(dx, dz)) : 0;     // > 0: el objetivo queda a la izquierda
    inp.handbrake = false;
    if (u.rev > 0) {                      // maniobra de desatasco marcha atrás
      u.rev -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = M.clamp(err * 3, -1, 1);
      return;
    }
    let top = (u.leave ? 13 : TOP[Math.max(1, Po.level)] * (1 - 0.1 * (G.env.wet || 0))) * G.CarModels.speedScale;
    if (u.direct) {
      if (P.state !== 'car') top = Math.min(top, Math.max(0, (u.d - 7.5) * 1.3));
      else {                             // alcanza, se pega y bloquea; sólo embiste si el jugador va lanzado
        const ps = Math.abs(P.vehicle.speed), d = u.d;
        if (d < 9) top = ps < 4 ? 0 : Math.min(top, ps + 1 + Po.level * 0.8);
        else if (d < 30) top = Math.min(top, ps + 3 + (d - 6) * 1.1);
      }
    } else if (u.turn) top = Math.min(top, 8.5 + dist * 0.42);
    top = M.lerp(top, Math.min(top, 8.5), M.sat((Math.abs(err) - 0.2) / 0.8));
    // esquiva: el vehículo más cercano por delante (al del jugador sí se le embiste)
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), reach = 6 + Math.max(0, v.speed) * 0.85;
    let avoid = 0, bf = 1e9;
    const L = V.list;
    for (let i = 0; i < L.length; i++) {
      const w = L[i];
      if (w === v || w.dead || w === P.vehicle || w.y > v.y + v.def.h || w.y + w.def.h < v.y) continue;
      const ax = w.x - v.x, az = w.z - v.z;
      if (ax > 40 || ax < -40 || az > 40 || az < -40) continue;
      const f = ax * sy + az * cy;
      if (f < 1.5 || f > reach || f > bf) continue;
      const dot = Math.sin(w.yaw) * sy + Math.cos(w.yaw) * cy, lat = ax * cy - az * sy;           // lat > 0: a la izquierda
      if (Math.abs(lat) > v.def.w / 2 + M.lerp(w.def.len / 2, w.def.w / 2, Math.abs(dot)) + 0.35) continue;
      bf = f; avoid = lat > 0 ? 1 : -1;
      const ws = w.ctrl === 'ai' ? w.speed * dot : w.vx * sy + w.vz * cy;
      top = Math.min(top, Math.max(3.5, ws + (f - v.def.len / 2 - 2) * 1.1));
    }
    let st = -M.clamp(err * 2.4, -1, 1);
    if (avoid) st = M.clamp(st + avoid * 0.75, -1, 1);
    inp.steer = st;
    inp.throttle = v.speed < top - 0.4 ? 1 : 0;
    inp.brake = top <= 0.05 ? 1 : (v.speed > top + 2.5 ? Math.min(1, (v.speed - top) / 6) : 0);
    if (top <= 0.05 && Math.abs(v.speed) < 1) inp.handbrake = true;
    if (top > 2.5 && Math.abs(v.speed) < 0.8) { u.stuck += dt; if (u.stuck > 1.0) { u.stuck = 0; u.rev = 1.0 + rng.next() * 0.6; } }
    else u.stuck = Math.max(0, u.stuck - dt * 2);
  }

  // ------------------------------------------------------------------ agentes a pie
  function officer(u, dt) {
    const o = u.off, v = u.v;
    if (P.state !== 'foot' || u.d > 50 || Po.level === 0 || u.leave) o.back = true;
    if (o.stun > 0) {                    // alcanzado por el Pulso OneCube: flota un rato
      o.stun -= dt; o.lift = M.damp(o.lift || 0, o.stun > 0.6 ? 1.5 : 0, 3, dt); o.yaw += dt * 1.4;
      G.Chars.draw(o.x, o.y + o.lift, o.z, o.yaw, copLook, o.ph, 0, 2, 0);
      return;
    }
    const side = v.def.w / 2 + 0.65;
    const tx = o.back ? v.x + Math.cos(v.yaw) * side : P.x, tz = o.back ? v.z - Math.sin(v.yaw) * side : P.z;
    const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    if (o.back && d < 1.3) { u.off = null; snd('door', { x: v.x, z: v.z, vol: 0.6 }); return; }
    o.sp = M.damp(o.sp, d > 0.7 ? (o.back ? 5 : 6.6) : 0, 7, dt);
    // rodea los obstáculos: si choca, se desvía un momento hacia el lado libre
    if (o.av > 0) o.av -= dt;
    if (d > 0.05) o.yaw = M.dampAng(o.yaw, Math.atan2(dx, dz) + (o.av > 0 ? o.side * 1.25 : 0), 10, dt);
    let nx = o.x + Math.sin(o.yaw) * o.sp * dt, nz = o.z + Math.cos(o.yaw) * o.sp * dt;
    const h = W.resolve(nx, nz, 0.33, o.y + 0.5, o.y + 1.7, 1, 0);
    if (h.n > 0 && !(o.av > 0)) { o.av = 0.7; o.side = (h.nx * dz - h.nz * dx) > 0 ? 1 : -1; }
    nx = h.x; nz = h.z;
    const r = V.pushOut(nx, nz, 0.33, o.y);
    if (r.hit && !(o.av > 0)) { o.av = 0.6; o.side = ((r.x - nx) * dz - (r.z - nz) * dx) > 0 ? 1 : -1; }
    nx = r.x; nz = r.z;
    const gy = C.groundY(nx, nz);
    if (gy > C.SEA + 0.15) { o.x = nx; o.z = nz; o.y = M.damp(o.y, gy, 16, dt); } else o.sp = 0;       // no se mete en el agua
    const run = M.sat((o.sp - 4.3) / 3.5);
    o.ph += dt * o.sp * M.lerp(3.3, 2.05, run);
    G.Chars.draw(o.x, o.y, o.z, o.yaw, copLook, o.ph, o.sp < 0.25 ? 0 : 1 + run, 0, 0);
    if (!o.back && d < 1.3 && Math.abs(P.y - o.y) < 1.6 && P.invuln <= 0) bust();
  }

  // ------------------------------------------------------------------ actualización
  Po.update = function (dt) {
    if (dt <= 0 || !P) return;
    const play = G.state.mode === 'play';
    if (!play) { Po.sirenVol = 0; return; }
    minor = Math.max(0, minor - dt * 0.8);
    if (grace > 0) grace -= dt;
    if (warnT > 0) warnT -= dt;
    if (ramT > 0) ramT -= dt;
    const cam = R.camera, ce = cam.matrixWorld.elements, cp = cam.position, fx = -ce[8], fz = -ce[10];
    let seen = false, arresting = false, near = 1e9, nearU = null, active = 0, far = null;

    for (let i = Po.units.length - 1; i >= 0; i--) {
      const u = Po.units[i], v = u.v;
      if (v.dead || v.ctrl !== 'cop') { u.dead = true; Po.units.splice(i, 1); continue; }
      u.x = v.x; u.z = v.z; u.age += dt;
      const d = u.d = M.dist(v.x, v.z, P.x, P.z);
      if (v.hp <= 0 || v.sunk) {         // patrulla destrozada: queda abandonada
        v.ctrl = 'none'; v.siren = 0; v.in.throttle = 0; v.in.brake = 0; v.in.handbrake = true; u.dead = true; Po.units.splice(i, 1); continue;
      }
      u.stun = v.stallT > 0 || v.lift > 0.15;
      if (Po.level === 0) u.leave = true;
      if (u.leave) {
        u.leaveT += dt; v.siren = 0;
        const inView = (v.x - cp.x) * fx + (v.z - cp.z) * fz > 0.3 * M.dist(v.x, v.z, cp.x, cp.z);
        if (!u.off && ((d > 150 && !inView) || d > 250 || u.leaveT > 50)) { V.remove(v); u.dead = true; Po.units.splice(i, 1); continue; }
      } else {
        active++;
        if (d > 340) { V.remove(v); u.dead = true; Po.units.splice(i, 1); continue; }
        if (!far || d > far.d) far = u;
        if (!u.stun && u.los && d < 80) seen = true;
        if (u.off && !u.off.back && !(u.off.stun > 0) && d < 45) seen = true;
        // detención: patrulla pegada al coche parado del jugador
        if (P.state === 'car' && !u.stun && d < 8.5 && Math.abs(P.vehicle.y - v.y) < 1.8 && Math.abs(P.vehicle.speed) < 2.4 && Math.abs(v.speed) < 4.5) arresting = true;
        // el agente baja a por el jugador a pie
        if (!u.off && !u.stun && P.state === 'foot' && d < 20 && Math.abs(v.speed) < 1.6 && u.age > 1) {
          const side = v.def.w / 2 + 0.65;
          u.off = { x: v.x + Math.cos(v.yaw) * side, z: v.z - Math.sin(v.yaw) * side, y: v.y, yaw: v.yaw, ph: 0, sp: 0, back: false, stun: 0, lift: 0 };
          snd('door', { x: v.x, z: v.z, vol: 0.7 });
        }
        if (v.siren && d < near) { near = d; nearU = u; }
      }
      drive(u, dt);
      if (u.off) officer(u, dt);
    }

    // detención en vehículo
    if (arresting && P.state === 'car') {
      Po.arrest += dt;
      if (Po.arrest > 0.35 && warnT <= 0) { warnT = 6; G.emit('toast', '¡Arranca o te detienen!', 'bad'); }
      if (Po.arrest > 1.9) { Po.arrest = 0; bust(); }
    } else Po.arrest = Math.max(0, Po.arrest - dt * 2);

    // calor: se mantiene mientras te ven y se enfría cuando te pierden
    Po.seen = seen || grace > 0;
    if (Po.heat > 0) {
      if (Po.seen) { unseenT = 0; if (seen && P.speed > 6) Po.heat = Math.min(100, Po.heat + dt * 0.45); }
      else { unseenT += dt; if (unseenT > 5) Po.heat = Math.max(0, Po.heat - dt * (5 + unseenT * 0.5)); }
    }
    const lv = levelOf(Po.heat);
    if (lv !== Po.level) {
      const prev = Po.level; Po.level = lv;
      if (lv > prev) { snd('alert_up'); if (prev === 0) G.emit('toast', 'Alerta policial: te buscan', 'bad'); }
      else if (lv === 0) { snd('alert_clear'); if (P.state !== 'down') G.emit('toast', 'Has despistado a la policía', 'good'); }
      G.emit('alert', lv, prev);
    }

    // refuerzos
    spawnT -= dt;
    const want = WANT[Po.level];
    if (active < want && spawnT <= 0 && P.state !== 'down') spawnT = spawnUnit() ? 2.4 : 0.5;
    else if (active > want && far && Po.level > 0) far.leave = true;

    // sirena (volumen y panorama para el audio) y sirena propia al volante de una patrulla
    const pv = P.vehicle;
    if (pv && pv.def.id === 'police' && I.hit('KeyH')) pv.siren = pv.siren ? 0 : 1;
    let vol = 0, pan = 0;
    if (nearU) {
      const dx = nearU.x - cp.x, dz = nearU.z - cp.z, dd = Math.hypot(dx, dz) || 1;
      vol = Math.pow(M.sat(1 - dd / 190), 1.5); pan = (dx * ce[0] + dz * ce[2]) / dd;
    }
    if (pv && pv.siren) vol = Math.max(vol, 0.7);
    Po.sirenVol = M.damp(Po.sirenVol, vol, 5, dt); Po.sirenPan = M.damp(Po.sirenPan, pan, 5, dt);
  };
})();
