// ONECUBE — peatones: caminan por las aceras de cada manzana, cruzan por los pasos de cebra respetando los semáforos,
// se sientan en los bancos, charlan, esquivan coches, huyen de los sustos y flotan con el Pulso OneCube.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  let C, W, Ch, V, rng;
  const N = G.NPC = { list: [], max: 0, hits: 0 };
  let cast = null;
  const WALK = 0, WAIT = 1, CROSS = 2, STAND = 3, SIT = 4, FLEE = 5, AIR = 6, DOWN = 7, FLOAT = 8;
  // esquinas de una manzana: 0 NO, 1 NE, 2 SE, 3 SO
  const CX = [0, 1, 1, 0], CZ = [0, 0, 1, 1];
  const CI = (cx, cz) => (cz ? (cx ? 2 : 3) : (cx ? 1 : 0));
  const DENS = { centro: 1, neon: 1, costa: 0.85, ensanche: 0.7, lomas: 0.45, puerto: 0.4 };
  const gaitOf = sp => M.smooth(.01,.95,sp) + M.smooth(1.8,4.4,sp);

  N.init = function () {
    C = G.City; W = G.World; Ch = G.Chars; V = G.Vehicles; rng = new M.RNG(G.SEED + 9191);
    N.max = G.Q.npcs;
    cast = null;
    G.on('carjack', (v) => {                         // el conductor sale del coche y huye
      const P = G.Player, sx = Math.cos(v.yaw), sz = -Math.sin(v.yaw), side = v.def.w / 2 + 0.7;
      let x = v.x - sx * side, z = v.z - sz * side;
      if (W.blocked(x, v.y + 1, z, 0.3, 1)) { x = v.x + sx * side * 1.6; z = v.z + sz * side * 1.6; }
      const n = make(x, z);
      flee(n, P ? P.x : v.x, P ? P.z : v.z, 7);
    });
    G.on('crash', (v, imp, x, z) => { if (imp > 5) N.scare(x, z, 9 + imp * 0.6, 3 + rng.range(0, 3)); });
    G.on('propBroken', (br) => N.scare(br.x, br.z, 9, 3));
    G.on('horn', (x, z) => N.scare(x, z, 7, 1.2));
  };

  function make(x, z, look) {
    const jog = !look && rng.chance(0.06);
    const n = {
      x: x, z: z, y: C.groundY(x, z), yaw: rng.range(0, M.TAU), sp: 0, vsp: jog ? rng.range(2.9, 3.5) : rng.range(1.15, 1.65), phase: rng.range(0, 6),
      st: WALK, tx: x, tz: z, arr: 0, b: null, c: 0, from: -1, in: rng.range(2.0, 3.3), lat: rng.range(0, 0.6), side: rng.chance(0.5) ? 1 : -1,
      t: 0, t2: 0, road: false, look: look || Ch.makeLook(rng), vx: 0, vy: 0, vz: 0, fx: 0, fz: 0, fh: 0, spin: 0, ft: 1,
      bench: null, cr: { qx: 0, qz: 0, nb: null, nc: 0, it: null, ns: false, w: 13, o: 2 }, stuck: 0, dead: false, talk: null
    };
    if (cast?.length) {
      const actor = n.look.actor = cast.pop();
      n.look.s = actor.height / 1.77;
      n.look.w = 1;
    }
    N.list.push(n);
    return n;
  }

  // Reparto único. Al salir de la zona de simulación su modelo vuelve a
  // estar disponible para el próximo peatón generado fuera de cámara.
  function promenade() {
    cast = G.Habitantes.models.slice().reverse();
    const plaza = C.blocks.find(b => b.kind === 'plaza');
    if (!plaza || M.dist2(plaza.cx,plaza.cz,G.Player.x,G.Player.z) > 90*90) return;
    // Carriles entre las luminarias y los bancos. Cada grupo se incorpora
    // a la acera ordinaria tras recorrer parte de la plaza.
    const starts = [[.26,17.5], [.29,18.55], [.25,19.6], [2.25,17.5],
      [-1.5,17.6], [-.34,19.1], [-.42,17.8], [2.35,18.9]];
    for (const [angle,r] of starts) {
      if (!cast.length) break;
      const n = make(plaza.cx + Math.sin(angle)*r, plaza.cz + Math.cos(angle)*r);
      n.b = plaza; n.vsp = rng.range(1.1,1.48);
      n.walkway = { r, angle, sign: angle >= 0 ? 1 : -1, left: rng.int(9,17) };
      n.yaw = angle + Math.PI/2 * n.walkway.sign;
      followArc(n);
    }
  }
  function followArc(n) {
    const w = n.walkway;
    w.angle += .26*w.sign;
    w.left--;
    n.tx = n.b.cx + Math.sin(w.angle)*w.r;
    n.tz = n.b.cz + Math.cos(w.angle)*w.r;
  }

  // ------------------------------------------------------------------ rutas
  function sideLeg(n, o) {
    const b = n.b, c2 = o === 0 ? (n.c + 1) & 3 : (n.c + 3) & 3;
    const lane = o === 0 ? 2.85 + n.lat : 1.8 + n.lat;               // se circula por la derecha: horario → lado de las fachadas
    const alongX = CZ[n.c] === CZ[c2];
    const ex = CX[c2] ? b.x1 : b.x0, ez = CZ[c2] ? b.z1 : b.z0, sx = CX[c2] ? -1 : 1, sz = CZ[c2] ? -1 : 1;
    n.tx = ex + sx * (alongX ? n.in : lane); n.tz = ez + sz * (alongX ? lane : n.in);
    n.c = c2; n.from = o === 0 ? 1 : 0; n.st = WALK; n.arr = 0;
  }
  function crossLeg(n, o, nb) {
    const b = n.b, c = n.c, east = CX[c] === 1, south = CZ[c] === 1, cr = n.cr;
    const ex = east ? b.x1 : b.x0, ez = south ? b.z1 : b.z0, sx = east ? -1 : 1, sz = south ? -1 : 1;
    if (o === 2) {                                   // cruza la calle N–S caminando en X
      n.tx = ex + sx * 0.7; n.tz = ez + sz * M.clamp(Math.abs(n.z - ez), 1.3, 3.4);
      cr.qx = east ? nb.x0 + 0.7 : nb.x1 - 0.7; cr.qz = n.tz; cr.nc = CI(1 - CX[c], CZ[c]); cr.ns = true;
      cr.w = Math.abs((east ? nb.x0 : nb.x1) - ex);
    } else {                                         // cruza la calle E–O caminando en Z
      n.tx = ex + sx * M.clamp(Math.abs(n.x - ex), 1.3, 3.4); n.tz = ez + sz * 0.7;
      cr.qx = n.tx; cr.qz = south ? nb.z0 + 0.7 : nb.z1 - 0.7; cr.nc = CI(CX[c], 1 - CZ[c]); cr.ns = false;
      cr.w = Math.abs((south ? nb.z0 : nb.z1) - ez);
    }
    cr.nb = nb; cr.it = C.inter(b.i + CX[c], b.j + CZ[c]); cr.o = o;
    n.st = WALK; n.arr = 1;
  }
  function choose(n) {
    const b = n.b, c = n.c;
    const nbA = C.block(b.i + (CX[c] ? 1 : -1), b.j), nbB = C.block(b.i, b.j + (CZ[c] ? 1 : -1));
    const w = [n.from === 0 ? 0 : 3, n.from === 1 ? 0 : 3, nbA && n.from !== 2 ? 2.2 : 0, nbB && n.from !== 3 ? 2.2 : 0];
    let r = rng.next() * (w[0] + w[1] + w[2] + w[3]), o = 0;
    for (; o < 3; o++) { r -= w[o]; if (r <= 0) break; }
    if (o < 2) sideLeg(n, o); else crossLeg(n, o, o === 2 ? nbA : nbB);
  }
  function arrive(n) {
    if (n.walkway) {
      if (n.walkway.left > 0) followArc(n);
      else rejoin(n);
    } else if (n.arr === 0) choose(n);
    else if (n.arr === 1) { n.st = WAIT; n.t = rng.range(0.3, 2.2); }
    else { n.b = n.cr.nb; n.c = n.cr.nc; n.from = n.cr.o; n.road = false; choose(n); }
  }
  function canCross(n, time) {
    const cr = n.cr, it = cr.it;
    if (!it || !it.light) return true;
    let tt = ((time + it.phase) % 24 + 24) % 24;
    if (!cr.ns) tt = (tt + 12) % 24;
    return tt >= 11.8 && tt <= 23.2 - cr.w / (cr.w > 16 ? 3.0 : 1.9);
  }
  // Vuelve a la red de aceras desde cualquier punto (tras huir, caer, levantarse de un banco…)
  function rejoin(n) {
    n.walkway = null;
    let i = 0, j = 0;
    while (i < C.NX - 1 && n.x > C.xs[i + 1]) i++;
    while (j < C.NZ - 1 && n.z > C.zs[j + 1]) j++;
    const b = C.block(i, j);
    if (!b) { n.dead = true; return; }
    let best = 0, bd = 1e9;
    for (let c = 0; c < 4; c++) {
      const d = M.dist2(n.x, n.z, CX[c] ? b.x1 - 2.6 : b.x0 + 2.6, CZ[c] ? b.z1 - 2.6 : b.z0 + 2.6);
      if (d < bd) { bd = d; best = c; }
    }
    n.b = b; n.c = best; n.from = -1; n.st = WALK; n.arr = 0;
    n.tx = CX[best] ? b.x1 - n.in : b.x0 + n.in; n.tz = CZ[best] ? b.z1 - n.in : b.z0 + n.in;
  }
  function flee(n, x, z, dur, dirX, dirZ) {
    if (n.st === AIR || n.st === DOWN || n.st === FLOAT) return;
    n.walkway = null;
    if (n.bench) { n.bench.npc = null; n.bench = null; }
    if (n.talk) { n.talk.talk = null; n.talk = null; }
    let dx = dirX !== undefined ? dirX : n.x - x, dz = dirX !== undefined ? dirZ : n.z - z;
    const d = Math.hypot(dx, dz) || 1;
    n.fx = dx / d; n.fz = dz / d; n.st = FLEE; n.t = dur; n.road = false;
  }
  N.scare = function (x, z, r, dur) {
    for (const n of N.list) if (M.dist2(n.x, n.z, x, z) < r * r) flee(n, x, z, dur * rng.range(0.7, 1.2));
  };
  // Pulso OneCube: los peatones dentro del radio flotan unos segundos
  N.pulse = function (x, z, r, rMin) {
    let k = 0;
    for (const n of N.list) {
      const d = M.dist(n.x, n.z, x, z);
      if (d > r || (rMin > 0 && d <= rMin) || n.st === AIR || n.st === DOWN || n.st === FLOAT) continue;
      if (n.bench) { n.bench.npc = null; n.bench = null; }
      if (n.talk) { n.talk.talk = null; n.talk = null; }
      n.st = FLOAT; n.ft = n.t = rng.range(3.6, 5.2) + d * 0.02; n.fh = rng.range(1.3, 2.6) * (1 - 0.4 * d / r); n.spin = rng.range(-1.2, 1.2);
      n.fx = n.x - x; n.fz = n.z - z; n.road = false; k++;
    }
    return k;
  };
  function knock(n, v, sp) {
    n.doll = G.Ragdoll.launch(n, v, sp, n.st === SIT);
    if (n.bench) { n.bench.npc = null; n.bench = null; }
    if (n.talk) { n.talk.talk = null; n.talk = null; }
    n.st = AIR; n.t = 0; n.sp = 0; n.road = false;
    N.hits++;
    G.emit('npcHit', n, v, sp);
    if (G.Audio) G.Audio.play('crash_small', { x: n.x, z: n.z, vol: 0.55 });
  }

  // Barrer la caja orientada durante el último fotograma para detectar también
  // impactos laterales, marcha atrás y cruces a alta velocidad.
  function sweptHit(v, dx, dz, sy, cy, dt) {
    const x = dx * cy - dz * sy, z = dx * sy + dz * cy;
    const vx = v.vx * cy - v.vz * sy, vz = v.vx * sy + v.vz * cy;
    const hw = v.def.w * 0.5 + 0.26, hl = v.def.len * 0.5 + 0.26;
    let enter = 0, exit = dt;
    if (Math.abs(vx) < 1e-5) { if (Math.abs(x) > hw) return false; }
    else {
      const t = -x / vx, span = hw / Math.abs(vx);
      enter = Math.max(enter, t - span); exit = Math.min(exit, t + span);
    }
    if (Math.abs(vz) < 1e-5) { if (Math.abs(z) > hl) return false; }
    else {
      const t = -z / vz, span = hl / Math.abs(vz);
      enter = Math.max(enter, t - span); exit = Math.min(exit, t + span);
    }
    return enter <= exit;
  }

  // ------------------------------------------------------------------ aparición
  function trySpawn(px, pz, initial, fx, fz) {
    const x0 = px + rng.range(-120, 120), z0 = pz + rng.range(-120, 120);
    if (x0 < C.xs[0] || x0 > C.xs[C.NX] || z0 < C.zs[0] || z0 > C.zs[C.NZ]) return;
    let i = 0, j = 0;
    while (i < C.NX - 1 && x0 > C.xs[i + 1]) i++;
    while (j < C.NZ - 1 && z0 > C.zs[j + 1]) j++;
    const b = C.block(i, j);
    if (!b || !rng.chance(DENS[b.district] || 0.6)) return;
    const e = rng.int(0, 3), cw = rng.chance(0.5), t = rng.range(0.08, 0.92), c2 = (e + 1) & 3;
    const kind = rng.next();
    const lane = kind < 0.13 ? rng.range(3.7, 4.1) : (cw ? 2.85 : 1.8) + rng.range(0, 0.6);
    const ax = CX[e] ? b.x1 - lane : b.x0 + lane, az = CZ[e] ? b.z1 - lane : b.z0 + lane;
    const bx = CX[c2] ? b.x1 - lane : b.x0 + lane, bz = CZ[c2] ? b.z1 - lane : b.z0 + lane;
    const x = M.lerp(ax, bx, t), z = M.lerp(az, bz, t);
    const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
    if (d > 125 || d < (initial ? 9 : 34)) return;
    if (!initial && d < 85 && dx * fx + dz * fz > 0.3 * d) return;          // no aparecer a la vista
    if (W.blocked(x, C.CURB + 1.0, z, 0.32, 1)) return;
    // sentado en un banco cercano
    if (kind > 0.9 && C.benches.length) {
      for (let k = 0; k < 10; k++) {
        const be = C.benches[rng.int(0, C.benches.length - 1)];
        if (be.npc || (be.br && be.br.broken)) continue;
        const bd = M.dist(be.x, be.z, px, pz);
        if (bd > 120 || bd < (initial ? 6 : 34)) continue;
        const n = make(be.x + Math.sin(be.yaw) * 0.1, be.z + Math.cos(be.yaw) * 0.1);
        n.st = SIT; n.yaw = be.yaw; n.t = rng.range(18, 70); n.bench = be; be.npc = n;
        return;
      }
    }
    const n = make(x, z);
    n.b = b;
    if (kind < 0.13) {                              // parado junto a la fachada (solo o charlando en pareja)
      const alongX = CZ[e] === CZ[c2];
      const out = alongX ? (CZ[e] ? 0 : Math.PI) : (CX[e] ? Math.PI / 2 : -Math.PI / 2);
      n.st = STAND; n.t = rng.range(8, 36); n.yaw = out + rng.range(-0.5, 0.5);
      if (kind < 0.07) {
        const a = rng.range(0, M.TAU), m = make(x + Math.sin(a) * 0.85, z + Math.cos(a) * 0.85);
        m.b = b; m.st = STAND; m.t = n.t = rng.range(12, 40); n.yaw = a; m.yaw = a + Math.PI; n.talk = m; m.talk = n;
      }
      return;
    }
    n.c = cw ? e : c2;
    sideLeg(n, cw ? 0 : 1);
  }

  // ------------------------------------------------------------------ actualización
  const hot = [];
  let spawnT = 0, filled = false;
  N.update = function (dt) {
    if (dt <= 0) return;
    const P = G.Player, cam = G.Render.camera, play = G.state.mode === 'play' && P;
    const px = play ? P.x : cam.position.x, pz = play ? P.z : cam.position.z, time = G.state.time, L = N.list;
    const fx = -cam.matrixWorld.elements[8], fz = -cam.matrixWorld.elements[10];
    const target = Math.round(N.max * (0.55 + 0.45 * (1 - G.env.night)) * (1 - 0.4 * M.sat(G.env.rain)));
    if (play && !cast && N.max && G.Habitantes?.models.length) promenade();
    if (!filled) { filled = true; for (let k = 0; k < target * 6 && L.length < target * 0.9; k++) trySpawn(px, pz, true, fx, fz); }
    spawnT -= dt;
    if (spawnT <= 0) { spawnT = 0.12; if (L.length < target) trySpawn(px, pz, false, fx, fz); }

    // vehículos en movimiento: atropellos y esquivas
    hot.length = 0;
    for (const v of V.list) {
      if (v.dead || v.sleeping || (v.flying && v.altitude > 1.6) || Math.abs(v.x - px) > 150 || Math.abs(v.z - pz) > 150) continue;
      if (v.vx * v.vx + v.vz * v.vz > 2.6 * 2.6) hot.push(v);
    }
    for (const v of hot) {
      const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), sp = Math.hypot(v.vx, v.vz), sg = v.speed < 0 ? -1 : 1, R = v.def.bbR + 0.5 + sp * dt;
      const dodge = v.ctrl !== 'ai' && sp > 5, reach = 3 + sp * 0.85;
      for (let i = 0; i < L.length; i++) {
        const n = L[i], dx = n.x - v.x, dz = n.z - v.z;
        if (n.st >= AIR || Math.abs(dx) > 22 || Math.abs(dz) > 22) continue;
        const bottom = v.y + v.lift;
        if (n.y + (n.st === SIT ? 1.2 : 1.62) * n.look.s <= bottom || n.y > bottom + v.def.h) continue;
        if (dx * dx + dz * dz < R * R && sweptHit(v, dx, dz, sy, cy, dt)) { knock(n, v, sp); continue; }
        if (dodge && n.st !== FLEE) {
          const f = (dx * sy + dz * cy) * sg, l = dx * cy - dz * sy;
          if (f > 0 && f < reach && Math.abs(l) < v.def.w / 2 + 1.3) { const s = l >= 0 ? 1 : -1; flee(n, 0, 0, 0.9, cy * s, -sy * s); }
        }
      }
    }

    const pFoot = play && P.state === 'foot';
    for (let i = L.length - 1; i >= 0; i--) {
      const n = L[i];
      const pdx = n.x - px, pdz = n.z - pz, pd2 = pdx * pdx + pdz * pdz;
      if (n.dead || pd2 > 148 * 148) {
        if (n.look.actor) cast.push(n.look.actor);
        if (n.bench) n.bench.npc = null;
        if (n.talk) n.talk.talk = null;
        L[i] = L[L.length - 1]; L.pop();
        continue;
      }
      const st = n.st;
      let sp = 0, pose = 0, pitch = 0, dy = 0;
      if (st === WALK || st === CROSS || st === FLEE) {
        let dirx, dirz;
        if (st === FLEE) {
          n.t -= dt; dirx = n.fx; dirz = n.fz; sp = 5.0;
          if (n.t <= 0) rejoin(n);
        } else {
          const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz);
          if (d < 0.4) { arrive(n); dirx = Math.sin(n.yaw); dirz = Math.cos(n.yaw); }
          else { dirx = dx / d; dirz = dz / d; }
          sp = st === CROSS ? (n.cr.w > 16 ? 3.0 : 1.9) : n.vsp;
        }
        n.sp = M.damp(n.sp, sp, 6, dt);
        let nx = n.x + dirx * n.sp * dt, nz = n.z + dirz * n.sp * dt;
        if (pd2 < 80 * 80) {
          const h = W.resolve(nx, nz, 0.27, n.y + 0.45, n.y + 1.6, 1, 0);
          if (h.n > 0) {                             // rodea el obstáculo deslizándose por su tangente
            let tx = -h.nz, tz = h.nx; const dt2 = tx * dirx + tz * dirz;
            if (Math.abs(dt2) < 0.25) { tx *= n.side; tz *= n.side; } else if (dt2 < 0) { tx = -tx; tz = -tz; }
            nx = h.x + tx * n.sp * dt * 0.9; nz = h.z + tz * n.sp * dt * 0.9;
            n.stuck += dt;
            if (n.stuck > 3.5) {
              n.stuck = 0; n.side = -n.side;
              if (n.walkway) rejoin(n);
              else if (st === WALK && n.b) { n.from = -1; choose(n); }
              else if (st === FLEE) { n.fx = -n.fx; n.fz = -n.fz; }
            }
          } else n.stuck = Math.max(0, n.stuck - dt * 0.5);
          if (st === CROSS || n.road) { const r = V.pushOut(nx, nz, 0.3, n.y); nx = r.x; nz = r.z; }
        }
        n.x = nx; n.z = nz;
        n.yaw = M.dampAng(n.yaw, Math.atan2(dirx, dirz), 7, dt);
        const b = n.b;
        n.road = st === CROSS || !b || nx < b.x0 || nx > b.x1 || nz < b.z0 || nz > b.z1;
        const gy = C.groundY(nx, nz);
        if (gy < C.SEA - 0.2) { n.dead = true; continue; }
        n.y = M.damp(n.y, gy, 14, dt);
        const stride = n.look.actor ? G.Habitantes.stride(n.look.actor,n.sp) : Ch.stride(n.look,gaitOf(n.sp));
        n.phase += dt * n.sp * M.TAU / stride;
      } else if (st === WAIT) {
        n.t -= dt; n.sp = 0;
        n.yaw = M.dampAng(n.yaw, Math.atan2(n.cr.qx - n.x, n.cr.qz - n.z), 4, dt);
        if (n.t <= 0 && canCross(n, time)) { n.st = CROSS; n.tx = n.cr.qx; n.tz = n.cr.qz; n.arr = 2; n.road = true; }
      } else if (st === STAND) {
        n.t -= dt; n.sp = 0;
        if (n.t <= 0) { if (n.talk) { n.talk.talk = null; n.talk = null; } rejoin(n); }
      } else if (st === SIT) {
        n.t -= dt; pose = 1; n.sp = 0;
        if (n.t <= 0 || (n.bench && n.bench.br && n.bench.br.broken)) {
          const be = n.bench; if (be) { be.npc = null; n.x += Math.sin(be.yaw) * 0.55; n.z += Math.cos(be.yaw) * 0.55; }
          n.bench = null; rejoin(n);
        }
      } else if (st === AIR || st === DOWN) {
        if (G.Ragdoll.update(n, dt)) {
          n.doll = null; n.st = WALK; n.vx = n.vy = n.vz = 0;
          flee(n, px, pz, 4.5);
        } else if (n.doll.rest > 0.12) n.st = DOWN;
        continue;
      } else if (st === FLOAT) {
        n.t -= dt;
        const k = M.smooth(0, 0.7, n.ft - n.t) * M.smooth(0, 0.9, n.t), gy = C.groundY(n.x, n.z);
        n.y = gy + k * (n.fh + 0.12 * Math.sin(time * 2.1 + n.look.seed * 40));
        n.yaw += n.spin * dt * k; pose = 2; pitch = -0.35 * k * Math.sin(time * 0.9 + n.look.seed * 9);
        if (n.t <= 0) { n.y = gy; n.st = WALK; flee(n, n.x - n.fx, n.z - n.fz, 2.2); }
      }
      // el jugador a pie aparta suavemente a los peatones
      if (pFoot && pd2 < 0.36 && st < AIR && st !== SIT) { const d = Math.sqrt(pd2) || 0.01, k = (0.6 - d) / d; n.x += pdx * k; n.z += pdz * k; }
      if (n.look.actor) G.Habitantes.draw(n, pose, pitch);
      else Ch.draw(n.x, n.y + dy, n.z, n.yaw, n.look, n.phase, pose === 0 ? gaitOf(n.sp) : 0, pose, pitch);
    }
    // separación entre peatones
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (a.st > STAND) continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j], dx = b.x - a.x; if (dx > 0.56 || dx < -0.56) continue;
        const dz = b.z - a.z; if (dz > 0.56 || dz < -0.56 || b.st > STAND) continue;
        const d = Math.hypot(dx, dz); if (d >= 0.56) continue;
        const k = (0.56 - d) * 0.5 / (d || 0.01), ax = a.st === STAND ? 0 : 1, bx = b.st === STAND ? 0 : 1;
        a.x -= dx * k * ax; a.z -= dz * k * ax; b.x += dx * k * bx; b.z += dz * k * bx;
      }
    }
  };
})();
