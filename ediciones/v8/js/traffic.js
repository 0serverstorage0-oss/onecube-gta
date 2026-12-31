// ONECUBE — tráfico: coches con IA sobre la red de carriles (semáforos, cruces, distancia de seguridad) alrededor del jugador.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  let C, V, CM, rng, nsSeg, ewSeg;
  const T = G.Traffic = { cars: [], near: 0 };
  const tmp = { x: 0, z: 0 }, gap = { d: 99, v: 0, who: 0 };
  const ruralSlots = [], look = {};

  T.init = function () {
    C = G.City; V = G.Vehicles; CM = G.CarModels; rng = new M.RNG(G.SEED + 4242);
    nsSeg = []; ewSeg = [];
    for (const s of C.segs) { if (s.ns) (nsSeg[s.i] || (nsSeg[s.i] = []))[s.j] = s; else (ewSeg[s.j] || (ewSeg[s.j] = []))[s.i] = s; }
    for (const it of C.inters) { it.cNS = 0; it.cEW = 0; it.lock = null; }
    buildRoutes();
  };

  // Cada sentido tiene su propia distancia creciente. En las bifurcaciones
  // los ramales ceden el paso al eje principal y enlazan por una curva.
  function buildRoutes() {
    ruralSlots.length = 0;
    const routes = [];
    for (const r of G.Campo?.roads || []) if (!r.dirt) {
      const len = r.points[r.points.length - 1].s;
      for (const sign of [1, -1]) routes.push({ rural: r, sign, len, a1: len, half: r.width / 2, av: r.width > 14 });
    }
    for (const seg of routes) {
      const line = seg.rural.points, p = line[seg.sign > 0 ? line.length - 1 : 0];
      const i = C.xs.findIndex(x => Math.abs(x - p.x) < 0.1), j = C.zs.findIndex(z => Math.abs(z - p.z) < 0.1);
      const city = Math.abs(p.z - C.Z0 + C.SW) < 0.1 ? nsSeg[i]?.[0] :
        Math.abs(p.x - C.X1 - C.SW) < 0.1 ? ewSeg[j]?.[C.NX - 1] : null;
      if (city) {
        seg.ns = city.ns;
        const dir = city.ns ? 1 : -1;
        seg.out = { seg: city, dir, kind: 'straight', it: endInter(city, -dir) };
      } else {
        let best = 16;
        for (const main of routes) {
          if (main.rural === seg.rural) continue;
          for (const q of main.rural.points) {
            const d = M.dist2(p.x, p.z, q.x, q.z);
            if (d > best) continue;
            // Priorizar el giro a la derecha, salvo en las uniones muy oblicuas.
            const angle = M.angDiff(Math.atan2(-p.rz * seg.sign, p.rx * seg.sign), Math.atan2(-q.rz * main.sign, q.rx * main.sign));
            if (angle > Math.PI / 4 || angle < -Math.PI * 0.75) continue;
            const s = q.s + (p.z - q.z) * q.rx - (p.x - q.x) * q.rz;
            seg.a1 = seg.len - 11;
            seg.out = { seg: main, dir: 1, kind: angle < 0 ? 'right' : 'left', merge: p, start: (main.sign > 0 ? s : main.len - s) + 11 };
            best = d;
          }
        }
      }
      if (!seg.out) continue;
      for (let s = 45; s < seg.a1 - 48; s += 32) ruralSlots.push(routePos(seg, s, { seg, s }));
    }
    new M.RNG(G.SEED + 1289).shuffle(ruralSlots);
  }

  function routePos(seg, s, out) {
    const points = seg.rural.points, pos = seg.sign === 1 ? s : seg.len - s;
    let lo = 0, hi = points.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (points[m].s < pos) lo = m; else hi = m;
    }
    const a = points[lo], b = points[hi], t = M.sat((pos - a.s) / (b.s - a.s));
    const rx = M.lerp(a.rx, b.rx, t) * seg.sign, rz = M.lerp(a.rz, b.rz, t) * seg.sign;
    out.x = M.lerp(a.x, b.x, t) - 2.1 * rx;
    out.z = M.lerp(a.z, b.z, t) - 2.1 * rz;
    out.yaw = Math.atan2(-rz, rx);
    return out;
  }

  function occupiedMerge(v, p) {
    for (const w of V.list) {
      if (w === v || w.dead || w.ai?.seg === v.ai.seg || w.altitude > 2) continue;
      if (M.dist2(w.x, w.z, p.x, p.z) < (9 + Math.min(26, Math.abs(w.speed) * 1.8)) ** 2) return true;
    }
    return G.Player && G.Player.state !== 'car' && M.dist2(G.Player.x, G.Player.z, p.x, p.z) < 81;
  }

  function lanePos(seg, dir, lane, s, out) {
    if (seg.rural) return routePos(seg, s, out);
    const off = C.lanes(seg.half)[lane] * (seg.ns ? -dir : dir);
    if (seg.ns) { out.x = seg.c + off; out.z = s; } else { out.x = s; out.z = seg.c + off; }
    return out;
  }
  T.lanePos = lanePos;
  const yawOf = (seg, dir) => (seg.ns ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2));
  const endInter = (seg, dir) => (seg.ns ? C.inter(seg.i, dir > 0 ? seg.j + 1 : seg.j) : C.inter(dir > 0 ? seg.i + 1 : seg.i, seg.j));

  function choose(it, seg, dir, lane) {
    const i = it.i, j = it.j, res = [];
    const N = nsSeg[i] && nsSeg[i][j - 1], S = nsSeg[i] && nsSeg[i][j], Wt = ewSeg[j] && ewSeg[j][i - 1], E = ewSeg[j] && ewSeg[j][i];
    const add = (s, d, kind, w) => { if (s) res.push({ seg: s, dir: d, kind: kind, w: w }); };
    if (seg.ns) {
      if (dir > 0) { add(S, 1, 'straight', 5); add(Wt, -1, 'right', 2.4); add(E, 1, 'left', 1.8); }
      else { add(N, -1, 'straight', 5); add(E, 1, 'right', 2.4); add(Wt, -1, 'left', 1.8); }
    } else if (dir > 0) { add(E, 1, 'straight', 5); add(S, 1, 'right', 2.4); add(N, -1, 'left', 1.8); }
    else { add(Wt, -1, 'straight', 5); add(N, -1, 'right', 2.4); add(S, 1, 'left', 1.8); }
    if (!res.length) return { seg: seg, dir: -dir, kind: 'left', w: 1 };          // sin salida: cambio de sentido
    // En avenidas se gira desde el carril correspondiente, evitando cortar
    // el paso al vecino que sigue recto por el otro carril del mismo sentido.
    if (seg.av && res.length > 1) {
      const invalid = res.findIndex(r => r.kind === (lane === 0 ? 'right' : 'left'));
      if (invalid >= 0) res.splice(invalid, 1);
    }
    let tot = 0; for (const r of res) tot += r.w;
    let x = rng.next() * tot;
    for (const r of res) { x -= r.w; if (x <= 0) return r; }
    return res[0];
  }

  function release(v) {
    const a = v.ai;
    if (a && a.claimed && a.it) {
      if (a.claimNS) a.it.cNS = Math.max(0, a.it.cNS - 1); else a.it.cEW = Math.max(0, a.it.cEW - 1);
      if (a.it.lock === v) a.it.lock = null;
      a.claimed = false;
    }
  }
  // Saca un coche del tráfico (lo roba el jugador, lo golpean o se retira)
  T.eject = function (v, byPlayer) {
    if (!v.ai) return;
    release(v);
    v.ai = null; v.braking = false;
    if (byPlayer) G.emit('carjack', v);
  };

  // Hueco libre por delante (otros vehículos, jugador a pie y peatones en la calzada)
  function ahead(v) {
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), hl = v.def.len / 2, hw = v.def.w / 2;
    const a = v.ai, route = a.mode === 0 && a.seg.rural;
    gap.d = 99; gap.v = 0; gap.who = 0;
    const L = V.list;
    for (let i = 0; i < L.length; i++) {
      const w = L[i];
      if (w === v || w.dead || (w.sleeping && w.slot)) continue;
      const dx = w.x - v.x, dz = w.z - v.z;
      if (dx > 46 || dx < -46 || dz > 46 || dz < -46) continue;
      if (a.seg.rural) {
        if (w.altitude + w.lift > v.def.h || (route && w.ai?.seg.rural === route && w.ai.seg !== a.seg)) continue;
      } else if (w.y + w.lift > v.y + v.def.h || w.y + w.def.h < v.y) continue;
      const f = dx * sy + dz * cy;
      if (f <= 0) continue;
      const dot = Math.abs(Math.sin(w.yaw) * sy + Math.cos(w.yaw) * cy);          // 1 = paralelos, 0 = perpendiculares
      const wl = w.def.len / 2, ww = w.def.w / 2;
      let offset = dx * cy - dz * sy;
      if (route && a.s + f <= a.seg.a1) {
        routePos(a.seg, a.s + f, look);
        offset = (w.x - look.x) * cy - (w.z - look.z) * sy;
      }
      const lat = Math.abs(offset) - (hw + M.lerp(wl, ww, dot)) * 0.92;
      if (lat > 0.25) continue;
      const d = f - hl - M.lerp(ww, wl, dot);
      if (d < gap.d) {
        gap.d = d; gap.who = w.ctrl === 'player' ? 2 : 1;
        gap.v = w.ctrl === 'ai' ? w.speed * (Math.sin(w.yaw) * sy + Math.cos(w.yaw) * cy) : w.vx * sy + w.vz * cy;
      }
    }
    const P = G.Player;
    if (P && P.state !== 'car' && G.state.mode === 'play') {
      const dx = P.x - v.x, dz = P.z - v.z, f = dx * sy + dz * cy;
      if (f > 0 && f < 32) {
        const p = route && a.s + f <= a.seg.a1 ? routePos(a.seg, a.s + f, look) : v;
        if (Math.abs((P.x - p.x) * cy - (P.z - p.z) * sy) < hw + 0.55 && P.y < C.groundY(P.x, P.z) + 1.2) {
          const d = f - hl - 0.4; if (d < gap.d) { gap.d = d; gap.v = 0; gap.who = 2; }
        }
      }
    }
    const N = G.NPC && G.NPC.list;
    if (N) for (let i = 0; i < N.length; i++) {
      const n = N[i];
      if (!n.road) continue;
      const dx = n.x - v.x, dz = n.z - v.z, f = dx * sy + dz * cy;
      if (f > 0 && f < 20 && Math.abs(dx * cy - dz * sy) < hw + 0.8) { const d = f - hl - 0.4; if (d < gap.d) { gap.d = d; gap.v = 0; gap.who = 1; } }
    }
    return gap;
  }

  function beginTurn(v, a) {
    const nx = a.next, seg = a.seg;
    const lanes = C.lanes(nx.seg.half);
    const lane = nx.kind === 'right' ? lanes.length - 1 : (nx.kind === 'left' ? 0 : Math.min(a.lane, lanes.length - 1));
    const start = nx.merge ? nx.start : nx.dir > 0 ? nx.seg.a0 : nx.seg.a1;
    const p0x = v.x, p0z = v.z;
    lanePos(nx.seg, nx.dir, lane, start, tmp);
    let p1x, p1z, len;
    if (nx.merge) {
      // Intersección de las tangentes de ambos carriles.
      const dx = tmp.x - p0x, dz = tmp.z - p0z, cross = Math.sin(v.yaw - tmp.yaw);
      const k = Math.abs(cross) < 0.1 ? 10 : M.clamp((dx * Math.cos(tmp.yaw) - dz * Math.sin(tmp.yaw)) / cross, 3, 17);
      p1x = p0x + Math.sin(v.yaw) * k; p1z = p0z + Math.cos(v.yaw) * k;
      len = (Math.hypot(dx, dz) + k + Math.hypot(tmp.x - p1x, tmp.z - p1z)) * 0.5;
    } else if (nx.kind === 'straight' || nx.seg.ns === seg.ns) { p1x = (p0x + tmp.x) / 2; p1z = (p0z + tmp.z) / 2; len = Math.hypot(tmp.x - p0x, tmp.z - p0z); }
    else {
      if (seg.ns) { p1x = p0x; p1z = tmp.z; } else { p1x = tmp.x; p1z = p0z; }
      len = (Math.hypot(p1x - p0x, p1z - p0z) + Math.hypot(tmp.x - p1x, tmp.z - p1z)) * 0.82;
    }
    a.bz = { x0: p0x, z0: p0z, x1: p1x, z1: p1z, x2: tmp.x, z2: tmp.z, len: Math.max(len, 1), t: 0, lane: lane, start: start };
    a.mode = 1;
    if (!a.claimed && !nx.merge) { a.claimed = true; a.claimNS = seg.ns; if (seg.ns) a.it.cNS++; else a.it.cEW++; }
    v.blink = nx.kind === 'straight' ? 0 : 1;
  }

  function drive(v, dt, time) {
    const a = v.ai, hl = v.def.len / 2;
    let vt = a.cruise * (a.seg.av ? 1 : 0.74) * (v.def.id === 'bus' ? 0.8 : 1);
    if (a.seg.rural) vt *= 1.4;
    if (G.env.rain > 0.4 || G.env.fog > 0.5) vt *= 0.85;
    if (G.env.snowCover > 0.2) vt *= 1 - 0.25 * G.env.snowCover;
    if (v.stallT > 0) { vt = 0; v.blink = 1; a.wait = 0; a.stalled = true; } else if (a.stalled) { a.stalled = false; v.blink = 0; }
    if (a.mode === 0) {
      const seg = a.seg, end = a.dir > 0 ? seg.a1 : seg.a0;
      const dEnd = (end - a.s) * a.dir, dStop = dEnd - 5.4 - hl;
      if (!a.next) {
        a.it = seg.rural ? seg.out.it : endInter(seg, a.dir);
        a.next = seg.out || choose(a.it, seg, a.dir, a.lane);
      }
      const it = a.it;
      if (a.next.merge) {
        if (dEnd < 45 && dEnd > 1 && occupiedMerge(v, a.next.merge))
          vt = Math.min(vt, Math.sqrt(Math.max(0, 7 * (dEnd - hl - 2))));
      } else if (!a.claimed) {
        let stop = false;
        if (dStop > -2.2) {
          const ls = C.lightState(it, seg.ns, time);
          if (ls === 2 || (ls === 1 && dStop > v.speed * v.speed / 8.4 + 1)) stop = true;
          else if ((seg.ns ? it.cEW : it.cNS) > 0 || (it.lock && it.lock !== v)) stop = true;
          else if (a.next.kind === 'left' && (it.cNS + it.cEW) > 0) stop = true;
          if (!it.light) vt = Math.min(vt, 5.5 * CM.speedScale);
        }
        if (stop) vt = Math.min(vt, Math.sqrt(Math.max(0, 2 * 3.4 * (dStop - 0.5))));
        else if (dStop < 1.2) {
          a.claimed = true; a.claimNS = seg.ns;
          if (seg.ns) it.cNS++; else it.cEW++;
          if (a.next.kind === 'left') it.lock = v;
        }
      }
      if (dEnd < 18 && a.next.kind !== 'straight') { vt = Math.min(vt, 6.0 * CM.speedScale); v.blink = 1; }
    } else vt = Math.min(vt, a.next.kind === 'straight' ? a.cruise * 0.85 : 5.6 * CM.speedScale);

    const g = ahead(v);
    if (g.d < 45) {
      const free = g.d - 2.3;
      vt = Math.min(vt, free <= 0 ? 0 : Math.min(Math.max(0, g.v) + free * 0.85, Math.sqrt(2 * 4.5 * free) + Math.max(0, g.v) * 0.6));
      if (free < 0.3 && v.speed > 0) v.speed = Math.max(0, v.speed - 16 * dt);
    }
    const dv = vt - v.speed;
    v.speed = Math.max(0, v.speed + M.clamp(dv, -8.5 * dt, 2.5 * dt));
    v.braking = dv < -0.6 || v.speed < 0.2;
    // paciencia: bocina si el jugador estorba; cuenta de espera para retirar coches atascados
    if (v.speed < 0.3) {
      a.wait += dt;
      if (g.who === 2 && g.d < 6) { a.honk -= dt; if (a.honk <= 0) { a.honk = rng.range(2.5, 5); if (G.Audio) G.Audio.play('honk', { x: v.x, z: v.z, vol: 0.8, rate: v.def.mass > 1.8 ? 0.7 : 1 }); } }
    } else a.wait = 0;

    if (a.mode === 0) {
      a.s += a.dir * v.speed * dt;
      lanePos(a.seg, a.dir, a.lane, a.s, v);
      if (!a.seg.rural) v.yaw = M.dampAng(v.yaw, yawOf(a.seg, a.dir), 7, dt);
      const steer = a.seg.rural ? M.clamp(M.angDiff(v.prevYaw, v.yaw) * v.def.wb / Math.max(0.01, v.speed * dt), -0.5, 0.5) : 0;
      v.steer = M.damp(v.steer, steer, 8, dt);
      const end = a.dir > 0 ? a.seg.a1 : a.seg.a0;
      if ((end - a.s) * a.dir <= 0) beginTurn(v, a);
    } else {
      const b = a.bz;
      b.t += v.speed * dt / b.len;
      if (b.t >= 1) {
        release(v);
        a.seg = a.next.seg; a.dir = a.next.dir; a.lane = b.lane; a.s = b.start + a.dir * (b.t - 1) * b.len; a.mode = 0; a.next = null; a.bz = null;
        lanePos(a.seg, a.dir, a.lane, a.s, v); v.blink = 0;
      } else {
        const t = b.t, u = 1 - t;
        v.x = u * u * b.x0 + 2 * u * t * b.x1 + t * t * b.x2; v.z = u * u * b.z0 + 2 * u * t * b.z1 + t * t * b.z2;
        const tx = 2 * u * (b.x1 - b.x0) + 2 * t * (b.x2 - b.x1), tz = 2 * u * (b.z1 - b.z0) + 2 * t * (b.z2 - b.z1);
        const yaw = Math.atan2(tx, tz), dy = M.angDiff(v.yaw, yaw);
        v.steer = M.damp(v.steer, M.clamp(dy * 6, -0.5, 0.5), 8, dt);
        v.yaw = yaw;
      }
    }
    v.vx = Math.sin(v.yaw) * v.speed; v.vz = Math.cos(v.yaw) * v.speed;
    if (a.seg.rural) {
      v.y = C.groundY(v.x, v.z);
      G.VehiclePhysics.settle(v);
    }
  }

  function spawnOne(px, pz, initial) {
    if (!C.segs.length || px > C.X1 + 280 || pz < C.Z0 - 280) return null;
    const cam = G.Render.camera, fx = -cam.matrixWorld.elements[8], fz = -cam.matrixWorld.elements[10];
    for (let tries = 0; tries < 14; tries++) {
      const seg = C.segs[rng.int(0, C.segs.length - 1)];
      const mid = (seg.a0 + seg.a1) / 2, mx = seg.ns ? seg.c : mid, mz = seg.ns ? mid : seg.c;
      if (Math.abs(mx - px) > 330 || Math.abs(mz - pz) > 330) continue;
      const s = rng.range(seg.a0 + 9, seg.a1 - 9), dir = rng.chance(0.5) ? 1 : -1, lanes = C.lanes(seg.half), lane = rng.int(0, lanes.length - 1);
      lanePos(seg, dir, lane, s, tmp);
      const dx = tmp.x - px, dz = tmp.z - pz, d = Math.hypot(dx, dz);
      if (d > 280 || d < (initial ? 26 : 85)) continue;
      if (!initial && d < 200 && (dx * fx + dz * fz) > 0.25 * d) continue;       // no aparecer a la vista
      if (V.occupied(tmp.x, tmp.z, 8, null)) continue;
      const def = CM.pick(rng, seg.av ? null : ['bus']);
      const v = V.spawn(def, tmp.x, tmp.z, yawOf(seg, dir), { ctrl: 'ai', y: 0 });
      v.ai = { seg: seg, dir: dir, lane: lane, s: s, mode: 0, cruise: rng.range(11.5, 15.5) * CM.speedScale, next: null, it: null, claimed: false, claimNS: false, bz: null, wait: 0, honk: rng.range(1.5, 4) };
      v.speed = v.ai.cruise * 0.5;
      T.cars.push(v);
      return v;
    }
    return null;
  }

  function spawnRural(px, pz) {
    if (!ruralSlots.length || (px < C.X1 - 280 && pz > C.Z0 + 280)) return;
    const m = G.Render.camera.matrixWorld.elements;
    const start = rng.int(0, ruralSlots.length - 1);
    const incoming = rng.chance(0.75);
    for (let i = 0; i < ruralSlots.length; i++) {
      const p = ruralSlots[(start + i) % ruralSlots.length];
      const dx = p.x - px, dz = p.z - pz, d2 = dx * dx + dz * dz;
      if (d2 > 278 ** 2 || d2 < 110 ** 2 || (d2 < 200 ** 2 && dx * m[8] + dz * m[10] < 0)) continue;
      if (incoming && dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) >= 0) continue;
      if (V.list.some(w => !w.dead && M.dist2(w.x, w.z, p.x, p.z) < 26 ** 2)) continue;
      const def = CM.pick(rng, ['bus', 'police']);
      if (!G.VehiclePhysics.spaceClear(def, p.x, C.groundY(p.x, p.z), p.z, p.yaw)) continue;
      const v = V.spawn(def, p.x, p.z, p.yaw, { ctrl: 'ai' });
      v.ai = { seg: p.seg, dir: 1, lane: 0, s: p.s, mode: 0, cruise: rng.range(12, 15.5) * CM.speedScale, wait: 0, honk: rng.range(1.5, 4) };
      v.speed = v.ai.cruise;
      v.vx = Math.sin(v.yaw) * v.speed; v.vz = Math.cos(v.yaw) * v.speed;
      G.VehiclePhysics.settle(v);
      T.cars.push(v);
      return;
    }
  }

  let spawnT = 0, ruralT = 0, filled = false;
  T.update = function (dt) {
    if (dt <= 0) return;
    const P = G.Player, cam = G.Render.camera.position, play = G.state.mode === 'play' && P;
    const px = play ? P.x : cam.x, pz = play ? P.z : cam.z, time = G.state.time;
    if (!filled) { filled = true; for (let i = 0; i < G.Q.traffic * 0.85; i++) spawnOne(px, pz, true); }
    let near = 0, rural = 0;
    for (let i = T.cars.length - 1; i >= 0; i--) {
      const v = T.cars[i];
      if (v.dead || v.ctrl !== 'ai' || !v.ai) { T.cars.splice(i, 1); continue; }
      const d2 = M.dist2(v.x, v.z, px, pz);
      if (d2 > 310 * 310 || (v.ai.wait > 26 && d2 > 75 * 75)) { T.eject(v, false); V.remove(v); T.cars.splice(i, 1); continue; }
      if (d2 < 65 * 65) near++;
      if (v.ai.seg.rural) rural++;
      v.prevX = v.x; v.prevZ = v.z; v.prevYaw = v.yaw;
      drive(v, dt, time);
    }
    T.near = near;
    ruralT -= dt;
    if (ruralT <= 0 && rural < Math.min(9, Math.ceil(G.Q.traffic / 5)) && T.cars.length < G.Q.traffic) {
      ruralT = 0.45; spawnRural(px, pz);
    }
    spawnT -= dt;
    if (T.cars.length < G.Q.traffic && spawnT <= 0) { spawnT = 0.15; spawnOne(px, pz, false); }
  };
})();
