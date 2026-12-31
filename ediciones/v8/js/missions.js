// ONECUBE — encargos: Reparto exprés (tres entregas contrarreloj), Carrera urbana (puntos de control con medallas)
// y servicio de Taxi OneCube (recoger y llevar pasajeros con propina y racha). Se aceptan con E en las balizas azules o al volante de un taxi.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  let C, V, P, I, FX, rng, Save;
  const Ms = G.Missions = { done: 0, blips: [], hud: null, active: null, prompt: null, givers: [] };
  const CYAN = 0x55e6ff, GOLD = 0xffc23a, GREEN = 0x7dff9a, PINK = 0xff6fb1;
  let mk = null, mk2 = null, coolT = 0, visT = 0, taxiHint = false, bumpT = 0;
  const snd = (n, o) => { if (G.Audio) G.Audio.play(n, o); };
  const toast = (m, k) => G.emit('toast', m, k);
  const clock = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const cash = (n) => '$' + Math.round(n).toLocaleString('es-ES');
  const place = (x, z) => { const s = C.streetAt(x, z), d = C.DISTRICTS[C.districtAt(x, z)]; return s || (d ? d.name : 'la ciudad'); };

  // ------------------------------------------------------------------ puntos de la ciudad
  // Punto junto al bordillo de una manzana: calzada (x,z) y acera (sx,sz) mirando a la calle
  function curb(b, side, t) {
    if (side === 0) return { x: M.lerp(b.x0, b.x1, t), z: b.z1 + 3.2, sx: M.lerp(b.x0, b.x1, t), sz: b.z1 - 1.1, yaw: 0 };
    if (side === 1) return { x: M.lerp(b.x0, b.x1, t), z: b.z0 - 3.2, sx: M.lerp(b.x0, b.x1, t), sz: b.z0 + 1.1, yaw: Math.PI };
    if (side === 2) return { x: b.x0 - 3.2, z: M.lerp(b.z0, b.z1, t), sx: b.x0 + 1.1, sz: M.lerp(b.z0, b.z1, t), yaw: -Math.PI / 2 };
    return { x: b.x1 + 3.2, z: M.lerp(b.z0, b.z1, t), sx: b.x1 - 1.1, sz: M.lerp(b.z0, b.z1, t), yaw: Math.PI / 2 };
  }
  function randomCurb(fx, fz, minD, maxD) {
    let best = null;
    for (let k = 0; k < 80; k++) {
      const b = C.blocks[rng.int(0, C.blocks.length - 1)];
      const c = curb(b, rng.int(0, 3), rng.range(0.25, 0.75));
      c.d = Math.abs(c.x - fx) + Math.abs(c.z - fz);
      if (c.d >= minD && c.d <= maxD) return c;
      if (!best || Math.abs(c.d - (minD + maxD) / 2) < Math.abs(best.d - (minD + maxD) / 2)) best = c;
    }
    return best;
  }
  function giver(type, name, bi, bj, side, t) {
    const b = C.block(bi, bj); if (!b) return;
    const c = curb(b, side, t);
    Ms.givers.push({ id: Ms.givers.length, type: type, name: name, x: c.sx + (c.sx - c.x) * 0.2, z: c.sz + (c.sz - c.z) * 0.2, marker: null });
  }
  function nearestIdx(arr, x) { let b = 0, bd = 1e9; for (let k = 0; k < arr.length; k++) { const d = Math.abs(x - arr[k]); if (d < bd) { bd = d; b = k; } } return b; }
  // Recorrido fijo de una carrera: paseo por la retícula sin repetir cruces y con preferencia por seguir recto
  function route(g, len) {
    const r = new M.RNG(G.SEED + 500 + g.id * 31), pts = [], seen = {};
    let i = nearestIdx(C.xs, g.x), j = nearestIdx(C.zs, g.z), di = 0, dj = 0, total = 0, px = g.x, pz = g.z;
    seen[i + ',' + j] = 1;
    for (let k = 0; k < len; k++) {
      const cs = []; let tot = 0;
      for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + d[0], nj = j + d[1];
        if (ni < 0 || nj < 0 || ni > C.NX || nj > C.NZ || seen[ni + ',' + nj]) continue;
        const w = (d[0] === di && d[1] === dj) ? 2.6 : 1.3;
        cs.push([d[0], d[1], w]); tot += w;
      }
      if (!cs.length) break;
      let x = r.next() * tot, pick = cs[0];
      for (const c of cs) { x -= c[2]; if (x <= 0) { pick = c; break; } }
      di = pick[0]; dj = pick[1]; i += di; j += dj; seen[i + ',' + j] = 1;
      const p = { x: C.xs[i], z: C.zs[j], r: Math.max(C.xw[i], C.zw[j]) + 2 };
      total += Math.abs(p.x - px) + Math.abs(p.z - pz); px = p.x; pz = p.z;
      pts.push(p);
    }
    return { pts: pts, len: total };
  }

  // ------------------------------------------------------------------ balizas y HUD
  function target(x, z, r, color) {
    if (!FX) return;
    if (!mk) mk = FX.marker(x, z, r, color); else mk.set(x, z, r).color(color).show(true);
  }
  function target2(x, z, r, color) {
    if (!FX) return;
    if (!mk2) mk2 = FX.marker(x, z, r, color); else mk2.set(x, z, r).color(color).show(true);
  }
  function hideTargets() { if (mk) mk.show(false); if (mk2) mk2.show(false); }
  function begin(a, big, sub) {
    Ms.active = a; Ms.prompt = null;
    for (const g of Ms.givers) if (g.marker) g.marker.show(false);
    snd('mission_start');
    if (G.HUD) G.HUD.banner(big, sub);
  }
  function finish(ok, big, sub, reward) {
    Ms.active = null; Ms.hud = null; hideTargets(); coolT = 3;
    if (reward > 0) G.state.money += reward;
    if (ok) { Ms.done++; Save.data.done = Ms.done; snd('mission_ok'); if (reward > 0) setTimeout(() => snd('cash'), 500); }
    else snd('mission_fail');
    if (G.HUD) G.HUD.banner(big, sub, ok ? 'good' : 'bad');
    Save.data.money = Math.round(G.state.money); Save.commit();
  }
  Ms.abandon = function () {
    const a = Ms.active; if (!a) return;
    if (a.type === 'taxi') endTaxi('Servicio terminado'); else finish(false, 'Encargo <b>abandonado</b>', '', 0);
  };

  // ------------------------------------------------------------------ reparto exprés
  function nextDrop(a) {
    const fx = a.target ? a.target.x : P.x, fz = a.target ? a.target.z : P.z;
    const c = randomCurb(fx, fz, a.leg === 0 ? 320 : 260, a.leg === 0 ? 620 : 520);
    a.target = c; a.name = place(c.sx, c.sz);
    a.limit += a.leg === 0 ? c.d / 8 + 24 : c.d / 9 + 9;
    target(c.x, c.z, 4.5, GOLD);
  }
  function startDelivery() {
    const a = { type: 'reparto', leg: 0, legs: 3, time: 0, limit: 0, pay: 0, target: null, name: '' };
    nextDrop(a);
    begin(a, 'Reparto <b>exprés</b>', 'Tres entregas contrarreloj · usa cualquier vehículo');
  }
  function stepDelivery(a, dt) {
    a.time += dt;
    const left = a.limit - a.time, t = a.target, d = M.dist(P.x, P.z, t.x, t.z);
    if (left <= 0) return finish(false, 'Encargo <b>fallido</b>', 'Se acabó el tiempo', 0);
    if (d < 6.2 && P.speed < 11) {
      a.pay += 110 + Math.round(t.d * 0.14); a.leg++;
      if (FX) FX.burst('helio', t.x, P.y + 1, t.z, 50, 6);
      if (a.leg >= a.legs) {
        const bonus = Math.round(left * 1.5), total = a.pay + bonus;
        return finish(true, 'Reparto <b>completado</b>', cash(a.pay) + ' + ' + cash(bonus) + ' por rapidez', total);
      }
      snd('checkpoint'); toast('Entrega ' + a.leg + ' de ' + a.legs + ' hecha  ·  tiempo extra', 'good');
      nextDrop(a);
      return;
    }
    Ms.hud = {
      title: 'Reparto exprés', objective: 'Entrega ' + (a.leg + 1) + ' de ' + a.legs + ' · <b>' + a.name + '</b>',
      extra: '<span class="' + (left < 12 ? 'warn' : '') + '"><b>' + clock(left) + '</b></span><span>' + Math.round(d) + ' m</span><span>' + cash(a.pay) + '</span>'
    };
    Ms.blips.push({ x: t.x, z: t.z, color: '#ffc23a', big: true });
  }

  // ------------------------------------------------------------------ carrera urbana
  function startRace(g) {
    const r = g.route || (g.route = route(g, 14));
    if (r.pts.length < 4) return;
    const par = r.len / (15.5 * G.CarModels.speedScale);
    const a = { type: 'carrera', g: g, pts: r.pts, i: 0, time: 0, par: par, limit: par * 1.6 };
    target(r.pts[0].x, r.pts[0].z, r.pts[0].r, CYAN);
    if (r.pts[1]) target2(r.pts[1].x, r.pts[1].z, r.pts[1].r * 0.6, 0x2a7f96);
    begin(a, 'Carrera <b>urbana</b>', g.name + ' · ' + r.pts.length + ' puntos de control');
  }
  function stepRace(a, dt) {
    a.time += dt;
    const left = a.limit - a.time, p = a.pts[a.i], d = M.dist(P.x, P.z, p.x, p.z);
    if (left <= 0) return finish(false, 'Carrera <b>fallida</b>', 'Fuera de tiempo', 0);
    if (d < p.r) {
      a.i++;
      if (FX) FX.burst('cyan', p.x, P.y + 1, p.z, 40, 7);
      if (a.i >= a.pts.length) {
        const t = a.time, gold = t <= a.par, silver = t <= a.par * 1.2;
        const reward = gold ? 650 : (silver ? 380 : 180), medal = gold ? 'Oro' : (silver ? 'Plata' : 'Bronce');
        const key = 'carrera' + a.g.id, best = Save.data.best[key];
        const rec = !best || t < best;
        if (rec) Save.data.best[key] = Math.round(t * 10) / 10;
        return finish(true, 'Medalla de <b>' + medal + '</b>', clock(t) + (rec ? ' · ¡nuevo récord!' : ' · récord ' + clock(best)) + ' · ' + cash(reward), reward);
      }
      snd('checkpoint');
      const q = a.pts[a.i], q2 = a.pts[a.i + 1];
      target(q.x, q.z, q.r, a.i === a.pts.length - 1 ? GREEN : CYAN);
      if (q2) target2(q2.x, q2.z, q2.r * 0.6, 0x2a7f96); else if (mk2) mk2.show(false);
      return;
    }
    Ms.hud = {
      title: 'Carrera urbana', objective: 'Punto de control <b>' + (a.i + 1) + ' / ' + a.pts.length + '</b>',
      extra: '<span><b>' + clock(a.time) + '</b></span><span class="' + (left < 10 ? 'warn' : '') + '">límite ' + clock(left) + '</span><span>oro ' + clock(a.par) + '</span>'
    };
    Ms.blips.push({ x: p.x, z: p.z, color: '#55e6ff', big: true });
    const q = a.pts[a.i + 1]; if (q) Ms.blips.push({ x: q.x, z: q.z, color: '#2a7f96' });
  }

  // ------------------------------------------------------------------ taxi
  function newFare(a) {
    const c = randomCurb(P.x, P.z, 90, 300);
    a.phase = 'buscar'; a.pick = c; a.look = G.Chars.makeLook(rng); a.wait = 0; a.name = place(c.sx, c.sz);
    target(c.x, c.z, 4.5, PINK);
  }
  function startTaxi() {
    const a = { type: 'taxi', car: P.vehicle, phase: 'buscar', fares: 0, streak: 0, earned: 0, pick: null, drop: null, look: null, time: 0, par: 0, fare: 0, bumps: 0, wait: 0, name: '' };
    newFare(a);
    begin(a, 'Taxi <b>OneCube</b>', 'Recoge pasajeros y llévalos a su destino');
  }
  function endTaxi(why) {
    const a = Ms.active; if (!a) return;
    if (a.fares > 0) { Save.data.fares = (Save.data.fares || 0) + a.fares; finish(true, 'Fin del <b>servicio</b>', a.fares + (a.fares === 1 ? ' carrera' : ' carreras') + ' · ' + cash(a.earned) + ' ganados', 0); }
    else { Ms.active = null; Ms.hud = null; hideTargets(); coolT = 2; toast(why || 'Servicio terminado'); snd('ui_close'); }
  }
  function stepTaxi(a, dt) {
    const v = P.vehicle;
    if (P.state !== 'car' || v !== a.car) return endTaxi('Has dejado el taxi');
    if (I.use) return endTaxi('Servicio terminado');
    const stopped = Math.abs(v.speed) < 1.3;
    if (a.phase === 'buscar') {
      const c = a.pick, d = M.dist(P.x, P.z, c.x, c.z);
      G.Chars.draw(c.sx, C.groundY(c.sx, c.sz), c.sz, c.yaw + 0.5 * Math.sin(G.state.time * 0.7), a.look, 0, 0, 0, 0);
      if (d < 7.5 && stopped) {
        a.wait += dt;
        if (a.wait > 0.8) {
          snd('door');
          const t = randomCurb(c.x, c.z, 380, 900);
          a.phase = 'llevar'; a.drop = t; a.time = 0; a.par = t.d / 10 + 12; a.fare = 25 + t.d * 0.3; a.bumps = 0; a.name = place(t.sx, t.sz);
          target(t.x, t.z, 4.5, GREEN);
          toast('«A ' + a.name + ', por favor»');
        }
      } else a.wait = 0;
      Ms.hud = { title: 'Taxi OneCube', objective: 'Recoge al pasajero · <b>' + a.name + '</b>', extra: '<span>' + Math.round(d) + ' m</span><span>racha ×' + (1 + 0.1 * a.streak).toFixed(1) + '</span><span>' + cash(a.earned) + '</span>' };
      Ms.blips.push({ x: c.x, z: c.z, color: '#ff6fb1', big: true });
    } else {
      a.time += dt;
      const t = a.drop, d = M.dist(P.x, P.z, t.x, t.z);
      const tipK = M.sat(1.25 - a.time / a.par) * Math.max(0, 1 - a.bumps * 0.25);
      if (a.time > a.par * 2.6) { a.streak = 0; toast('El pasajero se ha bajado harto de esperar', 'bad'); snd('mission_fail'); return newFare(a); }
      if (d < 7.5 && stopped) {
        const tip = Math.round(a.fare * 0.5 * tipK), pay = Math.round(a.fare * (1 + 0.1 * a.streak)) + tip;
        G.state.money += pay; a.earned += pay; a.fares++; a.streak = Math.min(10, a.streak + 1);
        snd('cash'); snd('door');
        toast('Carrera cobrada: ' + cash(pay) + (tip > 0 ? '  (propina ' + cash(tip) + ')' : ''), 'good');
        if (FX) FX.burst('helio', t.sx, 1.2, t.sz, 30, 4);
        return newFare(a);
      }
      Ms.hud = {
        title: 'Taxi OneCube', objective: 'Destino · <b>' + a.name + '</b>',
        extra: '<span>' + Math.round(d) + ' m</span><span>tarifa ' + cash(a.fare * (1 + 0.1 * a.streak)) + '</span><span class="' + (tipK < 0.2 ? 'warn' : '') + '">propina ' + Math.round(tipK * 100) + '%</span>'
      };
      Ms.blips.push({ x: t.x, z: t.z, color: '#7dff9a', big: true });
    }
  }

  // ------------------------------------------------------------------ ciclo
  Ms.init = function () {
    C = G.City; V = G.Vehicles; P = G.Player; I = G.Input; FX = G.FX; Save = G.Save || { data: { best: {} }, commit() {} };
    rng = new M.RNG((G.SEED + 77) ^ (Date.now() & 0xffff));
    Ms.done = Save.data.done || 0;
    giver('reparto', 'Mensajería Sol', 5, 4, 0, 0.3);
    giver('reparto', 'Paquetería Neón', 2, 5, 3, 0.5);
    giver('reparto', 'Consignas del Puerto', 6, 8, 1, 0.5);
    giver('carrera', 'Circuito Avenida OneCube', 5, 3, 3, 0.5);
    giver('carrera', 'Circuito Paseo del Mar', 0, 5, 2, 0.5);
    giver('carrera', 'Circuito Las Lomas', 9, 1, 0, 0.5);
    G.on('playerDown', () => { const a = Ms.active; if (!a) return; if (a.type === 'taxi') endTaxi(); else finish(false, 'Encargo <b>fallido</b>', '', 0); });
    G.on('crash', (v, imp) => {
      const a = Ms.active;
      if (a && a.type === 'taxi' && a.phase === 'llevar' && v === a.car && imp > 6 && bumpT <= 0) { a.bumps++; bumpT = 1.5; toast('«¡Cuidado, que nos matamos!»', 'bad'); }
    });
    G.on('enterVehicle', (v) => { if (v.def.id === 'taxi' && !taxiHint && !Ms.active) { taxiHint = true; toast('Pulsa <span class="h-k">E</span> para trabajar de taxista'); } });
  };

  Ms.update = function (dt) {
    if (!P || G.state.mode !== 'play') return;
    Ms.blips.length = 0; Ms.prompt = null;
    if (coolT > 0) coolT -= dt;
    if (bumpT > 0) bumpT -= dt;
    const a = Ms.active;
    if (a) {
      if (a.type === 'reparto') stepDelivery(a, dt); else if (a.type === 'carrera') stepRace(a, dt); else stepTaxi(a, dt);
      return;
    }
    Ms.hud = null;
    // balizas de encargo: visibles cerca; con E se acepta
    visT -= dt;
    const refresh = visT <= 0; if (refresh) visT = 0.5;
    const inCar = P.state === 'car', reach = inCar ? 8.5 : 3.4;
    let near = null;
    for (const g of Ms.givers) {
      const d = M.dist(P.x, P.z, g.x, g.z);
      if (refresh && FX) {
        const on = d < 420;
        if (on && !g.marker) g.marker = FX.marker(g.x, g.z, 2.4, g.type === 'carrera' ? CYAN : GOLD);
        if (g.marker) g.marker.show(on);
      }
      Ms.blips.push({ x: g.x, z: g.z, color: g.type === 'carrera' ? '#55e6ff' : '#ffc23a' });
      if (d < reach && P.speed < 5 && coolT <= 0 && !P.vehicle?.flying) near = g;
    }
    if (near) {
      const aero = P.vehicle?.def.canFly;
      Ms.prompt = { key: aero ? 'G' : 'E', text: (near.type === 'carrera' ? 'Correr: ' : 'Aceptar encargo: ') + near.name };
      if (aero ? I.hit('KeyG') || I.pad?.h[1] : I.use) { if (near.type === 'carrera') startRace(near); else startDelivery(near); }
    } else if (inCar && P.vehicle.def.id === 'taxi' && coolT <= 0) {
      if (P.speed < 8) Ms.prompt = { key: 'E', text: 'Iniciar servicio de taxi' };
      if (I.use) startTaxi();
    }
  };
})();
