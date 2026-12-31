// ONECUBE — cuerpo articulado de los peatones. Un punto por articulación,
// longitudes y límites de flexión, contactos con el suelo, el mobiliario y los coches.
(function () {
  'use strict';
  const G = window.G, T = window.THREE, M = G.M, W = G.World, C = G.City;
  const R = G.Ragdoll = {};
  // Coordenadas de reposo de chars.js, radio de contacto y masa relativa.
  const rest = [[0, 0.93, 0, 0.15, 12], [0, 1.41, 0, 0.145, 13], [0, 1.635, 0, 0.12, 5]];
  for (const s of [1, -1]) rest.push([s * 0.092, 0.93, 0, 0.094, 5], [s * 0.092, 0.50, 0, 0.075, 4], [s * 0.092, 0.08, 0, 0.08, 2]);
  for (const s of [1, -1]) rest.push([s * 0.205, 1.41, 0, 0.072, 4], [s * 0.215, 1.14, 0, 0.055, 2], [s * 0.215, 0.85, 0.008, 0.052, 1]);
  const limbs = [3, 6, 9, 12], vec = () => new T.Vector3();
  const axis = vec(), up = vec(), forward = vec(), delta = vec(), mid = vec();
  const vertical = new T.Vector3(0, 1, 0), across = new T.Vector3(1, 0, 0);

  R.launch = function (n, car, speed, sitting) {
    const s = n.look.s, w = s * n.look.w, cy = Math.cos(n.yaw), sy = Math.sin(n.yaw);
    const vx = car.vx / speed, vz = car.vz / speed, side = (n.x - car.x) * vz - (n.z - car.z) * vx;
    const kick = Math.min(23, speed * 0.76), lift = Math.min(6.5, 0.75 + speed * 0.18);
    const spin = M.clamp(side / car.def.w, -0.6, 0.6) + 0.16 * (n.look.seed - 0.5);
    const p = rest.map(([x, y, z, r, mass]) => {
      const at = new T.Vector3(n.x + (cy * x + sy * z) * w, n.y + y * s, n.z + (cy * z - sy * x) * w);
      // El primer impulso llega a piernas y pelvis. La cabeza y las manos conservan inercia.
      const carry = kick * M.clamp(1.28 - 0.56 * y + spin * x, 0.27, 1.2);
      const lateral = kick * spin * (0.4 + 0.28 * y);
      const v = new T.Vector3(vx * carry + vz * lateral + n.sp * sy * 0.35, lift * (0.74 + 0.34 * y), vz * carry - vx * lateral + n.sp * cy * 0.35);
      return { at, old: vec(), v, r: r * s, inv: 1 / mass };
    });
    const links = [];
    function link(a, b, lo, hi = lo) {
      const len = p[a].at.distanceTo(p[b].at);
      links.push({ a: p[a], b: p[b], min: lo === undefined ? len : lo * s, max: hi === undefined ? len : hi * s });
    }
    // Mantener el volumen de la caja torácica, con algo de libertad en el cuello.
    link(0, 1); link(3, 6); link(9, 12);
    link(3, 9); link(6, 12); link(3, 12); link(6, 9);
    link(1, 2); link(0, 2, 0.654, 0.705); link(9, 2, 0.238, 0.365); link(12, 2, 0.238, 0.365);
    for (const i of limbs) {
      link(i, i < 9 ? 0 : 1);
      link(i, i + 1); link(i + 1, i + 2);
      link(i, i + 2, i < 9 ? 0.345 : 0.21, i < 9 ? 0.85 : 0.562);
      if (i < 9) link(i + 1, 1, 0.50, 0.95);
      else { link(i + 1, 0, 0.235, 0.77); link(i + 2, 1, 0.21, 0.79); }
    }
    link(4, 7, 0.15, 0.81); link(5, 8, 0.16, 1.38);
    // Partir de la zancada actual o de la altura del banco.
    if (sitting) for (const j of p) j.at.y -= 0.47 * s;
    for (const i of limbs) {
      const leg = i < 9, sign = i === 3 || i === 9 ? 1 : -1;
      const swing = M.sat(n.sp / 4.3) * Math.sin(n.phase) * sign;
      const angle = sitting ? (leg ? 1.45 : 0.42) : swing * (leg ? 0.76 : -0.6);
      const bend = sitting ? (leg ? -1.45 : 0.55) : (leg ? -0.66 * Math.max(0, sign * Math.cos(n.phase)) : 0.33) * M.sat(n.sp / 3);
      axis.set(cy, 0, -sy);
      const a = p[i].at, b = p[i + 1].at, end = p[i + 2].at;
      end.sub(b).applyAxisAngle(axis, -(angle + bend));
      b.sub(a).applyAxisAngle(axis, -angle).add(a);
      end.add(b);
    }
    return { p, links, s, w, rows: new Float32Array(11 * 12), age: 0, rest: 0, rise: 0, cars: [], hold: 1.35 + Math.min(1.6, speed * 0.06) };
  };

  function frame(p) {
    axis.subVectors(p[9].at, p[12].at).normalize();
    up.subVectors(p[1].at, p[0].at).normalize();
    forward.crossVectors(axis, up).normalize();
    axis.crossVectors(up, forward).normalize();
  }
  function constrain(d) {
    const p = d.p;
    frame(p);
    for (const i of limbs) {
      // Las rodillas flexionan hacia delante, los codos hacia atrás.
      const a = p[i].at, b = p[i + 1].at, c = p[i + 2].at;
      mid.lerpVectors(a, c, 0.5);
      const bend = delta.subVectors(b, mid).dot(forward), sign = i < 9 ? 1 : -1;
      if (bend * sign < -0.025) {
        const k = (bend + sign * 0.025) * 0.48;
        b.addScaledVector(forward, -k); a.addScaledVector(forward, k * 0.15); c.addScaledVector(forward, k * 0.85);
      }
    }
    for (const l of d.links) {
      const a = l.a, b = l.b, len = delta.subVectors(b.at, a.at).length();
      if (len < 1e-6 || (len >= l.min && len <= l.max)) continue;
      const k = (len - M.clamp(len, l.min, l.max)) / ((a.inv + b.inv) * len);
      a.at.addScaledVector(delta, k * a.inv); b.at.addScaledVector(delta, -k * b.inv);
    }
  }

  function contact(j, cars, remaining) {
    const a = j.at, r = j.r;
    let floor = Math.max(C.groundY(a.x, a.z), W.supportY(a.x, a.z, r * 0.4, j.old.y - r, 0.055));
    for (const v of cars) {
      const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
      const dx = a.x - v.x + v.vx * remaining, dz = a.z - v.z + v.vz * remaining;
      const x = dx * cy - dz * sy, z = dx * sy + dz * cy, hw = v.def.w / 2, hl = v.def.len / 2;
      const ox = hw + r - Math.abs(x), oz = hl + r - Math.abs(z);
      if (ox <= 0 || oz <= 0) continue;
      const base = G.VehiclePhysics.atHeight(v, v.x + dx, v.z + dz);
      const top = base + v.def.topAt(M.clamp(z, -hl, hl));
      if (a.y + r < base + 0.06 || a.y - r > top) continue;
      if (top + r - a.y <= Math.min(ox, oz) + 0.09) floor = Math.max(floor, top);
      else {
        // Proyectar en la cara más próxima, incluso si otro coche toca al peatón caído.
        const sx = ox < oz ? Math.sign(x || 1) * Math.min(ox, 0.16) : 0;
        const sz = ox < oz ? 0 : Math.sign(z || 1) * Math.min(oz, 0.16);
        a.x += sx * cy + sz * sy; a.z += sz * cy - sx * sy;
      }
    }
    const grounded = a.y <= floor + r;
    if (grounded) a.y = floor + r;
    const h = W.resolve(a.x, a.z, r, a.y - r + 0.001, a.y + r, 1, 0);
    if (h.n) { a.x = h.x; a.z = h.z; }
    return grounded;
  }

  function integrate(d, dt, remaining) {
    for (const j of d.p) {
      j.old.copy(j.at);
      j.v.y -= 12 * dt;
      j.at.addScaledVector(j.v, dt);
    }
    let contacts = 0, energy = 0;
    for (let pass = 0; pass < 5; pass++) {
      constrain(d);
      if (pass !== 1 && pass !== 4) continue;
      for (const j of d.p) {
        const grounded = contact(j, d.cars, remaining);
        if (pass !== 4) continue;
        const incoming = j.v.y;
        j.v.subVectors(j.at, j.old).multiplyScalar(1 / dt - 0.75).clampLength(0, 34);
        if (grounded) {
          contacts++;
          const grip = Math.exp(-(G.env.wet > 0.4 ? 5.2 : 8.5) * dt);
          j.v.x *= grip; j.v.z *= grip;
          j.v.y = incoming < -1.6 ? -0.21 * incoming : 0;
        }
        energy += j.v.lengthSq();
      }
    }
    d.rest = contacts >= 3 && energy < 7 ? d.rest + dt : 0;
  }

  // Las piezas se dibujan como segmentos rígidos sobre la malla y la ropa originales.
  const basis = new T.Matrix4(), torso = new T.Quaternion(), target = new T.Quaternion();
  const body = new T.Quaternion(), stand = new T.Quaternion(), flex = new T.Quaternion();
  const rot = new T.Quaternion(), offset = vec(), origin = vec(), start = vec(), joint = vec();
  function write(d, part, pivot, pos, q) {
    const e = basis.makeRotationFromQuaternion(q).elements, xyz = rest[pivot];
    offset.set(xyz[0] * d.w, xyz[1] * d.s, xyz[2] * d.w).applyQuaternion(q);
    const a = d.rows;
    for (let k = 0; k < 3; k++) {
      const j = part * 12 + k * 4;
      a[j] = e[k] * d.w; a[j + 1] = e[k + 4] * d.s; a[j + 2] = e[k + 8] * d.w;
      a[j + 3] = pos.getComponent(k) - offset.getComponent(k);
    }
  }
  function pose(n, d) {
    const p = d.p, rise = M.smooth(0, 0.85, d.rise), crouch = Math.sin(rise * Math.PI);
    frame(p);
    torso.setFromRotationMatrix(basis.makeBasis(axis, up, forward)).normalize();
    target.setFromAxisAngle(vertical, n.yaw);
    origin.copy(p[0].at);
    if (rise) {
      origin.x = M.lerp(origin.x, n.x, rise); origin.z = M.lerp(origin.z, n.z, rise);
      origin.y = M.lerp(origin.y, n.y + d.s * 0.93, rise) - 0.11 * crouch;
    }
    body.copy(torso).slerp(stand.copy(target).multiply(flex.setFromAxisAngle(across, 0.45 * crouch)), rise);
    mid.set(0, 0, 0);
    write(d, 0, 0, mid, body); write(d, 10, 0, mid, body);
    delta.subVectors(p[2].at, p[1].at).normalize();
    rot.setFromUnitVectors(up, delta).multiply(torso).slerp(body, rise);
    start.set(0, 0.48 * d.s, 0).applyQuaternion(body);
    write(d, 1, 1, start, rot);
    for (const i of limbs) {
      const leg = i < 9, part = leg ? (i === 3 ? 6 : 8) : (i === 9 ? 2 : 4);
      start.set(rest[i][0] * d.w, (rest[i][1] - 0.93) * d.s, 0).applyQuaternion(body);
      for (let k = 0; k < 2; k++) {
        const a = rest[i + k], b = rest[i + k + 1];
        joint.set((b[0] - a[0]) * d.w, (b[1] - a[1]) * d.s, (b[2] - a[2]) * d.w);
        axis.copy(joint).normalize().applyQuaternion(torso);
        delta.subVectors(p[i + k + 1].at, p[i + k].at).normalize();
        rot.setFromUnitVectors(axis, delta).multiply(torso);
        if (rise > 0) {
          const bend = leg ? (k ? 0.56 : -0.64) : (k ? -0.75 : -0.25);
          rot.slerp(stand.copy(target).multiply(flex.setFromAxisAngle(across, bend * crouch)), rise);
        }
        write(d, part + k, i + k, start, rot);
        start.add(joint.applyQuaternion(rot));
      }
    }
    G.Chars.drawRagdoll(origin.x, origin.y, origin.z, n.look, d.rows);
  }

  // Si el cuerpo reposa sobre un capó, salir por un costado libre al incorporarse.
  function getUp(n, d) {
    for (let i = 0; i <= 24; i++) {
      const radius = Math.ceil(i / 8) * 0.64, angle = i * Math.PI * 0.25;
      const x = n.x + radius * Math.cos(angle), z = n.z + radius * Math.sin(angle), y = C.groundY(x, z);
      if (y < C.SEA || d.cars.some(v => v.y+v.lift < y+1.7*d.s && G.Vehicles.rectDist(v,x,z) < .32) ||
          W.blocked(x, y + 0.96, z, 0.27, 1) ||
          W.blocked(x, y + 0.38, z, 0.26, 1)) continue;
      if (i && W.sweep(n.x, y + 1.1, n.z, x, y + 1.1, z, 0.16, 1, 5) < 1) continue;
      n.x = x; n.y = y; n.z = z;
      n.yaw = Math.atan2(x - G.Player.x, z - G.Player.z);
      return true;
    }
    return false;
  }

  R.update = function (n, dt) {
    const d = n.doll, center = d.p[0];
    d.age += dt;
    d.cars.length = 0;
    for (const v of G.Vehicles.list) {
      if (v.dead || (v.flying && v.altitude > 1.6)) continue;
      const reach = v.def.bbR + 2.6 + Math.abs(v.speed) * dt;
      if (M.dist2(n.x, n.z, v.x, v.z) < reach * reach) d.cars.push(v);
    }
    if (!d.rise) {
      if (d.rest < 0.35 || d.cars.some(v => Math.abs(v.speed) > 0.45)) {
        const count = Math.min(12, Math.ceil(dt * 100)), h = dt / count;
        for (let k = 0; k < count; k++) integrate(d, h, (count - k - 1) * h);
      } else d.rest += dt;
      n.x = center.at.x; n.z = center.at.z;
      n.vx = center.v.x; n.vy = center.v.y; n.vz = center.v.z;
      const floor = C.groundY(n.x, n.z);
      n.y = Math.max(floor, center.at.y - 0.93 * d.s);
      if (floor < C.SEA - 0.2 && center.at.y <= C.SEA) {
        G.emit('splash', n.x, C.SEA, n.z, 1); n.dead = true; return false;
      }
      if (((d.rest > 0.32 && d.age >= d.hold) || (d.age > 6 && center.at.y < floor + 0.8)) && getUp(n, d)) d.rise = dt;
    } else d.rise += dt;
    pose(n, d);
    return d.rise >= 0.85;
  };
})();
