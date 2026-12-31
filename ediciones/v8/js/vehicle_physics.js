// ONECUBE — dinámica de conducción, suspensión y contactos de carrocería.
(function () {
  'use strict';
  const G = window.G, W = G.World, C = G.City, M = G.M;
  const Ph = G.VehiclePhysics = {};
  const TURN_GAIN = 1.4;
  const GRADE_G = 6.5 * 1.5, AIR_G = 15;
  const RESISTANCE = 2;

  function fly(v, dt) {
    const input = v.in, d = v.def;
    const speed = Math.hypot(v.vx, v.vz);
    // El casco gira antes que la trayectoria. Los rotores se oponen a la
    // deriva con una fuerza perpendicular a la velocidad, limitada en curva.
    // Se conserva el impulso incluso tras chocar o al entrar en vuelo.
    const fast = M.smooth(0, d.vmax * 1.25, speed);
    const lock = Math.min(2.26 - 1.22 * fast, 44 / Math.max(1, speed));
    const steer = input.steer * (0.67 + 0.33 * Math.abs(input.steer));
    const wanted = -steer * lock;
    const response = v.hitT < 0.21 ? 2.7 : steer ? 6.4 : 9.8;
    v.yawRate = M.damp(v.yawRate, wanted, response, dt);
    v.yaw += v.yawRate * dt;
    const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    const forward = v.vx * sy + v.vz * cy;
    const lateral = v.vx * cy - v.vz * sy;
    const slip = Math.atan2(lateral, Math.abs(forward));
    const limit = v.hitT < 0.19 ? 8 : 46;
    const alignment = M.clamp(-slip * (4.3 - 1.4 * fast) * speed, -limit, limit);
    const angle = alignment * dt / Math.max(0.5, speed) * (forward < 0 ? -1 : 1);
    let vf = forward * Math.cos(angle) - lateral * Math.sin(angle);
    let vl = lateral * Math.cos(angle) + forward * Math.sin(angle);
    const boost = v.boostT > 0 && !input.handbrake && !input.brake;
    // Empuje gradual y resistencia aerodinámica. Al soltar W planea,
    // al pulsar Espacio frena el vector completo para maniobrar en azoteas.
    const thrust = input.handbrake ? 0 : boost ? 1 : input.throttle - input.brake;
    v.spool = M.damp(v.spool, thrust, thrust ? 8 : 13, dt);
    const reverse = v.spool < 0;
    const power = boost ? 25 : reverse ? 8 : 12.4;
    const vmax = d.vmax * (boost ? 1.4 : reverse ? 0.44 : 1);
    const opposed = thrust * vf < -0.3;
    const drag = (reverse && vf > 0 ? 12.4 / (d.vmax * d.vmax) : power / (vmax * vmax)) * speed;
    const coast = thrust ? 0 : 1.45 + 3.8 * (1 - M.smooth(2, 15, speed));
    const brake = input.handbrake ? 27 : opposed ? 10 : coast;
    const k = Math.max(0, 1 - dt * (drag + brake / Math.max(speed, 0.45)));
    const force = input.handbrake ? 0 : v.spool * power;
    v.accLon = (vf * (k - 1)) / dt + force;
    vf = vf * k + force * dt;
    vl *= k;
    if (!thrust && speed < 0.025 && Math.abs(v.spool) < 0.001) vf = vl = 0;
    v.accLat = alignment;
    v.vx = vf * sy + vl * cy; v.vz = vf * cy - vl * sy;
    v.x += v.vx * dt; v.z += v.vz * dt;
    v.steer = M.damp(v.steer, 0, 12, dt);
    v.speed = vf; v.braking = input.handbrake || opposed; v.skid = 0;
  }

  function drive(v, dt) {
    const d = v.def, input = v.in, dead = v.hp <= 0 || v.sunk;
    if (d.canFly) {
      if (dead || v.ctrl !== 'player' || v.stallT > 0) v.flying = false;
      else if (input.ascend && !input.descend && !v.flying) {
        v.flying = true;
        if (!v.airborne) v.vy = Math.max(0, v.vy);
        v.spool = v.pitchRate = v.rollRate = 0;
      }
      if (v.flying) { fly(v, dt); return; }
    }
    const air = v.lift > 0.2 || v.airborne;
    const gas = dead || air || v.stallT > 0 ? 0 : input.throttle;
    const brake = air ? 0 : input.brake, hand = !air && input.handbrake;
    const water = M.sat((C.SEA - v.y) / 0.55);
    const traction = 1 - Math.max(0.27 * G.env.wet, 0.4 * (G.env.snowCover || 0), water * 0.47);
    const tyre = d.grip * traction * (v.offroad ? (d.clear > 0.25 ? 0.92 : 0.79) : 1);
    let sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    let vf = v.vx * sy + v.vz * cy;
    const sp = Math.abs(vf);
    // Más recorrido de volante al maniobrar, especialmente con batalla larga.
    // El límite de guiñada se aplica al giro completo antes de modular con el mando.
    const lock = Math.min(0.87, d.steer * 1.17 + 0.055 * (d.wb - 2.5));
    // El radio depende de tan(ángulo). Escalamos también el límite lateral
    // para que el 40 % de giro adicional se conserve a velocidad de crucero.
    const curvature = TURN_GAIN * Math.tan(lock / (1 + 0.0018 * sp * sp)) / d.wb;
    const angle = Math.atan(curvature * d.wb);
    const rate = input.steer * v.steer >= 0 ? 21 : 15;
    v.steer = M.damp(v.steer, -input.steer * angle, rate, dt);
    const grip = TURN_GAIN * tyre * (1.48 + 0.34 * M.smooth(10, 32, sp));
    const maxYaw = Math.min(1.85 * TURN_GAIN, grip * (hand ? 1.42 : 0.96) / Math.max(4, sp));
    const curve = Math.min(sp * curvature, maxYaw);
    const target = Math.sign(vf) * curve * M.clamp(v.steer / angle, -1, 1);
    if (!air) v.yawRate = M.damp(v.yawRate, target, v.hitT < 0.32 ? 3.5 : 14, dt);
    else v.yawRate *= Math.exp(-dt * 1.6);
    v.yaw += v.yawRate * dt;
    sy = Math.sin(v.yaw); cy = Math.cos(v.yaw);
    vf = v.vx * sy + v.vz * cy;
    let vl = v.vx * cy - v.vz * sy;
    // El turbo es propulsión independiente: sigue empujando durante un salto,
    // sin recuperar el agarre de las ruedas ni anular la gravedad.
    const boost = v.boostT > 0 && !dead && v.stallT <= 0 && !input.handbrake && !input.brake;
    const vmax = d.vmax * (boost ? 1.4 : 1);
    const stopping = d.brake * (0.42 + 0.58 * traction);
    let acc = 0;
    if (gas) acc += gas * (vf < -0.6 ? stopping : d.accel * (1 - M.sat(vf / vmax) ** 2));
    if (boost && vf > -1) acc += 15 * (1 - M.sat(vf / vmax) ** 3);
    if (brake) acc -= brake * (vf > 0.6 ? stopping : (dead || v.stallT > 0 ? 0 : d.accel * 0.65 * (1 - M.sat(-vf / (vmax * 0.3)))));
    if (!air) {
      // Proyectamos la gravedad sobre el plano de apoyo en los dos ejes. En
      // tierra suelta ni el turbo ni la marcha atrás pueden superar la adherencia.
      const cp = Math.cos(v.gp), ny = cp * Math.cos(v.gr);
      const grade = M.smooth(0.09, 0.44, Math.sqrt(Math.max(0, 1 - ny * ny)));
      const mu = v.offroad ? (d.clear > 0.25 ? 0.83 : 0.61) : 0.96;
      const limit = GRADE_G * mu * traction * ny * ny;
      acc = M.lerp(acc, M.clamp(acc * cp, -limit, limit), grade);
      acc += GRADE_G * Math.tan(v.gp) * ny * ny;
      vl -= GRADE_G * Math.sin(v.gr) * ny * dt;
      const powered = gas > 0 || (brake > 0 && !dead && vf <= 0.6);
      const rolling = 0.35 + (v.offroad ? 0.75 : 0);
      const resist = (powered ? Math.min(rolling, d.accel * 0.25) : rolling + 0.45)
        + (hand ? d.brake * 0.62 : 0);
      const predicted = vf + acc * dt;
      acc -= M.clamp(predicted / dt, -resist, resist);
      acc -= vf * (0.012 / G.CarModels.speedScale + water * 1.9 + (v.sunk ? 2.4 : 0));
      const maxD = M.lerp(grip, limit, grade) * (hand ? 0.46 : 1) * dt;
      vl += M.clamp(-vl, -maxD, maxD);
    }
    vf += acc * dt;
    if (!gas && !brake && Math.abs(vf) < 0.075 && Math.abs(acc) < 0.8) vf = 0;
    v.accLon = acc; v.accLat = air ? 0 : vf * v.yawRate;
    v.braking = (brake && vf > 0.6) || (gas && vf < -0.6) || (hand && sp > 0.5);
    const slip = M.sat((Math.abs(vl) - 1.1) / 4);
    const burn = gas > 0.8 && sp < 6 && d.accel > 7 ? 0.5 : 0;
    v.skid = M.damp(v.skid, air ? 0 : Math.max(slip, hand && sp > 6 ? 0.8 : 0, burn), 14, dt);
    v.vx = vf * sy + vl * cy; v.vz = vf * cy - vl * sy;
    v.x += v.vx * dt; v.z += v.vz * dt;
    v.speed = vf;
    v.spin += vf * dt / d.wheelR;
  }

  // Contactos en el plano de apoyo de las cuatro ruedas. La segunda pasada proyecta
  // la batalla y el ancho sobre XZ según la orientación YXZ del modelo.
  function wheelHeight(x, z) {
    const h = C.groundY(x, z);
    return Math.max(h, W.supportY(x, z, 0.045, h, 0.30));
  }
  // También apoya sobre la pendiente los coches de las plazas del campo
  // que permanecerán dormidos hasta que el jugador los use.
  Ph.settle = v => suspension(v, 0);
  function suspension(v, dt) {
    const d = v.def, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), heights = v.travel;
    let p = v.gp, r = v.gr, base = 0;
    for (let pass = 0; pass < 2; pass++) {
      const cp = Math.cos(p), cr = Math.cos(r), cross = Math.sin(p) * Math.sin(r);
      for (let i = 0; i < 4; i++) {
        const x = i & 1 ? -d.wx : d.wx, z = i < 2 ? d.axF : d.axR;
        const side = x * cr, along = z * cp + x * cross;
        const h = wheelHeight(v.x + cy * side + sy * along, v.z - sy * side + cy * along);
        heights[i] = d.canFly ? Math.max(v.roofY, h) : h;
      }
      const front = (heights[0] + heights[1]) * 0.5, rear = (heights[2] + heights[3]) * 0.5;
      const slope = (front - rear) / (d.wb * cp);
      const bank = ((heights[0] - heights[1] + heights[2] - heights[3]) / (4 * d.wx) - slope * cross) / cr;
      base = rear - slope * d.axR * cp;
      p = M.clamp(-Math.atan(slope), -1.28, 1.28);
      r = M.clamp(Math.atan(bank * Math.cos(p)), -1.24, 1.24);
      if (Math.abs(p) + Math.abs(r) < 0.001 && cp * cr > 0.9999) break;
    }
    const center = C.groundY(v.x, v.z);
    v.offroad = (center > C.CURB + 0.4 || center < -0.3) && !G.Campo?.onRoad(v.x, v.z);
    if (!v.sunk && !v.flying && center < C.SEA - 0.55 && v.y + v.lift < C.SEA - 0.42) {
      v.sunk = true; v.hp = 0;
      G.emit('splash', v.x, C.SEA, v.z, 2.5); G.emit('sunk', v);
    }
    if (v.sunk) {
      v.y = M.damp(v.y, Math.max(center + 0.1, C.SEA - 1.7), 1.4, dt);
      v.gp = M.damp(v.gp, 0.12, 3, dt); v.gr = M.damp(v.gr, 0.05, 3, dt);
      v.airborne = false; v.vy = 0; heights.fill(0);
      return;
    }

    const pitch = Math.sin(p), roll = Math.sin(r) * Math.cos(p);
    const travel = d.wheelR * 0.45;
    let support = Math.max(base, center - d.clear * 0.72);
    for (let i = 0; i < 4; i++) {
      const offset = (i & 1 ? -d.wx : d.wx) * roll - (i < 2 ? d.axF : d.axR) * pitch;
      heights[i] -= offset;
      support = Math.max(support, heights[i] - travel);
    }
    if (v.flying) {
      // Mantiene la cota mientras no se dé una orden vertical. Solo el terreno
      // o un techo ancho permiten volver al modo de conducción.
      const obstacle = v.obstacleY > support + 0.2 ? v.obstacleY + 0.28 : -Infinity;
      const floor = Math.max(support, obstacle, center < C.SEA ? C.SEA + 0.45 : -Infinity);
      const ceiling = Math.max(floor, Math.min(v.ceilingY, Math.max(480, support + 100)));
      const down = v.in.descend && !v.in.ascend;
      const up = v.in.ascend && !v.in.descend;
      // La distancia de frenado determina la aproximación a techos y suelo.
      // Limitar la aceleración evita cambios instantáneos de velocidad al
      // invertir el mando o al activar el vuelo en mitad de un salto.
      const clearance = Math.max(0, v.y - floor);
      const climb = Math.min(16, Math.sqrt(60 * Math.max(0, ceiling - v.y)) + 0.5);
      const descent = Math.min(12, Math.sqrt(36 * clearance) + 0.46);
      let target = up ? climb : down ? -descent : 0;
      if (!down && !up && clearance < 9) {
        // Anticipa una ladera, pero conserva la altura al sobrevolar un valle.
        const ahead = Math.abs(v.speed) > 5 ? C.groundY(v.x + v.vx * 0.43, v.z + v.vz * 0.43) : floor;
        target = M.clamp((Math.max(floor, ahead) + 1.35 - v.y) * 3, 0, climb);
      }
      const old = v.vy;
      const accel = up || down ? 29 : 39;
      const response = down && clearance < 4 ? 15 : up || down ? 5 : 8;
      v.vy += M.clamp((target - old) * response, -accel, accel) * dt;
      v.y = M.clamp(v.y + (old + v.vy) * 0.5 * dt, floor, ceiling);
      if (v.y >= ceiling || v.y <= floor || Math.abs(v.vy) < 0.01) v.vy = 0;
      v.altitude = Math.max(0, v.y - Math.max(support, C.SEA));
      if (!down || v.altitude > 0.025 || floor > support) {
        const tilt = M.smooth(0.1, 1.8, Math.min(v.y - floor, ceiling - v.y));
        v.airborne = true;
        v.gp = p * (1 - tilt); v.gr = r * (1 - tilt);
        // Cabeceo y alabeo con inercia. El techo del coche se inclina hacia
        // el interior del giro. Los rotores nivelan la carrocería al posarse.
        const nose = M.clamp(0.008 * v.accLon - 0.0072 * v.vy, -0.19, 0.19);
        const bank = -0.52 * Math.atan(v.accLat / 16) - 0.031 * v.yawRate;
        v.pitchRate += ((nose * tilt - v.pitch) * 88 - 14 * v.pitchRate) * dt;
        v.rollRate += ((bank * tilt - v.roll) * 75 - 12 * v.rollRate) * dt;
        v.pitch = M.clamp(v.pitch + v.pitchRate * dt, -0.22 * tilt, 0.22 * tilt);
        v.roll = M.clamp(v.roll + v.rollRate * dt, -0.68 * tilt, 0.68 * tilt);
        v.compression = 0; heights.fill(0);
        return;
      }
      v.flying = false; v.airborne = false; v.y = support; v.vy = 0;
      v.altitude = 0; v.compression = 0.055;
      G.emit('carDrop', v);
    }
    // El chasis puede subir y bajar aunque los dos ejes estén a la misma
    // altura. Medimos el desplazamiento vertical del apoyo en cada subpaso,
    // además de la inclinación del coche. Un escalón aislado no da un impulso infinito.
    const slopeV = -Math.tan(p) * v.speed + Math.tan(r) / Math.cos(p) * (v.vx * cy - v.vz * sy);
    const moving = Math.hypot(v.vx, v.vz);
    const limitV = Math.max(1, Math.min(18, moving * 0.8));
    const supportV = dt > 0 ? M.clamp((support - v.y) / dt, -limitV, limitV) : 0;
    const falling = v.vy - AIR_G * dt, next = v.y + (v.vy + falling) * 0.5 * dt;
    const launch = (moving > 5 && falling - supportV > 0.24 && next > support + 0.0005)
      || next > support + 0.38;
    const flight = (v.airborne || launch) && next > support && v.age > dt && v.lift < 0.1;
    v.altitude = flight ? Math.max(0, next - Math.max(C.SEA, support)) : 0;
    const blend = flight ? M.smooth(0, Math.max(0.7, d.wb * 0.32), next - support) : 0;
    if (flight) {
      v.airborne = true; v.vy = falling; v.y = next;
      const angle = M.clamp(-Math.atan2(falling * Math.sign(v.speed), Math.max(5, Math.abs(v.speed))), -0.8, 0.8);
      v.gp = M.damp(v.gp, angle, 3, dt);
      v.gr = M.damp(v.gr, 0, 1.6, dt);
    } else {
      if (v.airborne) {
        const hit = slopeV - falling;
        v.compression = M.clamp(hit * 0.009, 0, d.clear * 0.55);
        if (hit > 10) impact(v, (hit - 8) * 0.78, v.x, v.z, null, true);
      }
      // La suspensión absorbe impactos breves. Tras aterrizar se anula la
      // velocidad relativa al suelo para evitar rebotes sucesivos.
      if (v.airborne || !dt) v.vy = M.clamp(slopeV, -limitV, limitV);
      else v.vy += M.clamp(supportV - v.vy, -(moving > 5 ? AIR_G : 95) * dt, 88 * dt);
      v.airborne = false; v.y = support;
      v.gp = p; v.gr = r;
    }
    const normalY = Math.cos(p) * Math.cos(r);
    for (let i = 0; i < 4; i++) {
      const loaded = M.clamp((heights[i] - support) * normalY, -travel, travel);
      heights[i] = M.lerp(loaded, -0.07, blend);
    }
    v.compression = M.damp(v.compression, 0, 9, dt);
    v.pitch = M.damp(v.pitch, -M.clamp(v.accLon, -14, 10) * 0.004, 8, dt);
    v.roll = M.damp(v.roll, M.clamp(v.accLat, -15, 15) * 0.005, 8, dt);
  }

  // Una abolladura por panel. La posición está en metros locales y no depende
  // del índice de instancia, que cambia cuando entra o sale tráfico de la escena.
  function impact(v, delta, x, z, other, landing) {
    if (delta < 1.2 || (v.hitT < 0.11 && delta < v.lastHit + 3)) return;
    v.hitT = 0;
    v.lastHit = delta;
    const damage = 0.56 * Math.max(0, delta - 2.1) * (1.05 + 0.024 * Math.min(32, delta));
    v.hp = Math.max(0, v.hp - damage / RESISTANCE);
    if (!landing && damage > 0) {
      const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), dx = x - v.x, dz = z - v.z;
      const side = dx * cy - dz * sy, along = dx * sy + dz * cy;
      const end = Math.abs(along) / v.def.len >= Math.abs(side) / v.def.w;
      const k = end ? (along > 0 ? 0 : 1) : (side > 0 ? 2 : 3);
      const old = v.dents[k], dent = Math.min(1, damage / 36);
      v.marks[k] = M.lerp(v.marks[k], end ? side : along, dent / (old + dent));
      v.dents[k] = Math.min(1, old + dent);
    }
    G.emit('crash', v, delta, x, z, other);
    if (v.hp <= 0 && !v.sunk) G.Vehicles.explode(v);
  }

  const carA = {}, carB = {}, hit = {};
  const nearby = [];
  function body(out, v) {
    out.x = v.x; out.z = v.z; out.c = Math.cos(v.yaw); out.s = Math.sin(v.yaw);
    out.w = v.def.w * 0.49 * Math.cos(v.gr); out.l = v.def.len * 0.495 * Math.cos(v.gp);
    return out;
  }
  function obstacle(out, c) {
    if (c.t === 0) {
      out.x = (c.x0 + c.x1) * 0.5; out.z = (c.z0 + c.z1) * 0.5;
      out.w = (c.x1 - c.x0) * 0.5; out.l = (c.z1 - c.z0) * 0.5;
      out.c = 1; out.s = 0;
    } else {
      out.x = c.cx; out.z = c.cz; out.w = c.hx; out.l = c.hz; out.c = c.co; out.s = c.si;
    }
    return out;
  }
  // SAT para dos cajas orientadas. La normal apunta de A a B. Recortamos la
  // cara de contacto por los límites del otro rectángulo para hallar el brazo.
  function boxes(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    let depth = Infinity, nx, nz, ref, inc, half, span;
    for (let i = 0; i < 4; i++) {
      const q = i < 2 ? a : b, u = i & 1 ? q.s : q.c, w = i & 1 ? q.c : -q.s;
      const other = i < 2 ? b : a, h = i & 1 ? q.l : q.w;
      const proj = dx * u + dz * w;
      const overlap = h + other.w * Math.abs(other.c * u - other.s * w)
        + other.l * Math.abs(other.s * u + other.c * w) - Math.abs(proj);
      if (overlap <= 0) return false;
      if (overlap < depth) {
        depth = overlap; ref = q; inc = other; half = h; span = i & 1 ? q.w : q.l;
        nx = proj >= 0 ? u : -u; nz = proj >= 0 ? w : -w;
      }
    }
    const dist = (ref === a ? 1 : -1) * (half - depth * 0.5);
    const x = ref.x + dist * nx, z = ref.z + dist * nz;
    let lo = -span, hi = span;
    for (let i = 0; i < 2; i++) {
      const u = i ? inc.s : inc.c, w = i ? inc.c : -inc.s, h = i ? inc.l : inc.w;
      const f = -nz * u + nx * w;
      if (Math.abs(f) < 1e-6) continue;
      const mid = ((inc.x - x) * u + (inc.z - z) * w) / f, radius = h / Math.abs(f);
      lo = Math.max(lo, mid - radius); hi = Math.min(hi, mid + radius);
    }
    const t = M.clamp((lo + hi) * 0.5, -span, span);
    hit.x = x - t * nz; hit.z = z + t * nx; hit.nx = nx; hit.nz = nz; hit.depth = depth;
    return true;
  }
  function pole(a, c) {
    const dx = c.cx - a.x, dz = c.cz - a.z;
    const u = dx * a.c - dz * a.s, w = dx * a.s + dz * a.c;
    let x = M.clamp(u, -a.w, a.w), z = M.clamp(w, -a.l, a.l);
    let nx = u - x, nz = w - z, radius = nx * nx + nz * nz;
    if (radius >= c.r * c.r) return false;
    if (radius < 1e-10) {
      if (a.w - Math.abs(u) < a.l - Math.abs(w)) { nx = M.sign(u); x = nx * a.w; radius = Math.abs(u) - a.w; }
      else { nz = M.sign(w); z = nz * a.l; radius = Math.abs(w) - a.l; }
    } else {
      radius = Math.sqrt(radius); nx /= radius; nz /= radius;
    }
    hit.x = a.x + a.c * x + a.s * z; hit.z = a.z - a.s * x + a.c * z;
    hit.nx = a.c * nx + a.s * nz; hit.nz = -a.s * nx + a.c * nz; hit.depth = c.r - radius;
    return true;
  }
  const atHeight = Ph.atHeight = function (v, x, z) {
    const dx = x - v.x, dz = z - v.z, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    return v.y + v.lift - (dx * sy + dz * cy) * Math.tan(v.gp)
      + (dx * cy - dz * sy) * Math.tan(v.gr) / Math.cos(v.gp);
  };
  function active(v) { return !v.sleeping && v.ctrl !== 'ai'; }

  // Se ejecuta después del solape en planta, antes de separar los laterales.
  // Así se detecta un descenso hacia una azotea o el ascenso bajo un puente.
  function verticalLimits(v, bottom, top, col) {
    if (top <= v.y + 0.015) {
      const roof = col && !col.br && (col.t === 0
        ? Math.min(col.x1 - col.x0, col.z1 - col.z0) >= v.def.w
        : col.t === 2 && Math.min(col.hx, col.hz) >= v.def.w * 0.5);
      if (roof) v.roofY = Math.max(v.roofY, top);
      else v.obstacleY = Math.max(v.obstacleY, top);
    } else if (bottom >= v.y + v.def.h - 0.015) {
      v.ceilingY = Math.min(v.ceilingY, bottom - v.def.h);
    }
  }
  function contact(a, b, col) {
    const { x, z, nx, nz, depth } = hit;
    const ha = atHeight(a, x, z), hb = b ? atHeight(b, x, z) : col.y0;
    if (a.def.canFly) verticalLimits(a, hb, b ? hb + b.def.h : col.y1, col);
    if (b?.def.canFly) verticalLimits(b, ha, ha + a.def.h, null);
    const step = a.flying ? 0.015 : 0.30;
    if (ha + a.def.h <= hb || (b ? hb + b.def.h <= ha : ha + step >= col.y1)) return;
    const ax = x - a.x, az = z - a.z, bx = b ? x - b.x : 0, bz = b ? z - b.z : 0;
    const dx = a.vx + az * a.yawRate - (b ? b.vx + bz * b.yawRate : 0);
    const dz = a.vz - ax * a.yawRate - (b ? b.vz - bx * b.yawRate : 0);
    const speed = dx * nx + dz * nz;
    if (speed > 1.25 || (speed > 0.1 && !active(a) && (!b || !active(b)))) {
      if (!active(a)) G.Vehicles.knock(a);
      if (b && !active(b)) G.Vehicles.knock(b);
    }
    const wa = active(a) ? 1 / a.def.mass : 0, wb = b && active(b) ? 1 / b.def.mass : 0;
    if (!wa && !wb) return;
    const ia = wa ? a.def.invInertia : 0, ib = wb ? b.def.invInertia : 0;
    const br = col && col.br;
    const broken = br && !br.broken && speed > 0 && W.hitProp(br, a.vx, a.vz, speed, a.def.mass);
    if (!broken) {
      const correction = (depth + 0.0001) / (wa + wb);
      a.x -= nx * correction * wa; a.z -= nz * correction * wa;
      if (b) { b.x += nx * correction * wb; b.z += nz * correction * wb; }
    } else if (a === G.Vehicles.player) G.emit('crime', 'prop', 1);
    if (speed <= 0) return;
    // Impulso normal con restitución baja, rozamiento tangencial limitado y
    // momento angular de ambos cuerpos en el punto real del golpe.
    const ra = az * nx - ax * nz, rb = bz * nx - bx * nz;
    const ta = -az * nz - ax * nx, tb = -bz * nz - bx * nx;
    const bounce = 0.14 * M.smooth(1, 6, speed);
    const loss = broken ? M.clamp(0.18 * (br.extra?.mass || 1) / a.def.mass, 0.045, 0.62) : 1 + bounce;
    const j = speed * loss / (wa + wb + ra * ra * ia + rb * rb * ib);
    const friction = (dz * nx - dx * nz - j * (ra * ta * ia + rb * tb * ib)) / (wa + wb + ta * ta * ia + tb * tb * ib);
    const t = M.clamp(friction, -j * 0.28, j * 0.28);
    const ix = j * nx - t * nz, iz = j * nz + t * nx;
    a.vx -= ix * wa; a.vz -= iz * wa;
    a.yawRate = M.clamp(a.yawRate - (j * ra + t * ta) * ia, -3.2, 3.2);
    impact(a, j * wa, x, z, b);
    if (b) {
      b.vx += ix * wb; b.vz += iz * wb;
      b.yawRate = M.clamp(b.yawRate + (j * rb + t * tb) * ib, -3.2, 3.2);
      impact(b, j * wb, x, z, a);
      const pv = G.Vehicles.player;
      if ((a === pv || b === pv) && speed > 3) G.emit('crime', (a.ctrl === 'cop' || b.ctrl === 'cop') ? 'cop' : 'crash', speed, a === pv ? b : a);
    }
  }
  function world(v) {
    const a = body(carA, v);
    const ex = Math.abs(a.c) * a.w + Math.abs(a.s) * a.l, ez = Math.abs(a.s) * a.w + Math.abs(a.c) * a.l;
    W.nearVehicle(v.x, v.z, ex, ez, nearby);
    for (const c of nearby) {
      if (c.dead) continue;
      if (c.t === 0 && (c.x1 < v.x - ex || c.x0 > v.x + ex || c.z1 < v.z - ez || c.z0 > v.z + ez)) continue;
      if (c.t === 1 ? pole(a, c) : boxes(a, obstacle(carB, c))) {
        contact(v, null, c);
        a.x = v.x; a.z = v.z;
      }
    }
  }

  // Prueba la planta completa del modelo antes de reservarle una plaza.
  Ph.spaceClear = function (d, x, y, z, yaw, ignore) {
    const a = carA;
    a.x = x; a.z = z; a.c = Math.cos(yaw); a.s = Math.sin(yaw);
    a.w = d.w * 0.5 + 0.28; a.l = d.len * 0.5 + 0.28;
    W.nearVehicle(x, z, d.bbR + 0.5, d.bbR + 0.5, nearby);
    for (const c of nearby) {
      if (c.dead || y + 0.22 >= c.y1 || y + d.h < c.y0) continue;
      if (c.t === 1 ? pole(a, c) : boxes(a, obstacle(carB, c))) return false;
    }
    for (const v of G.Vehicles.list) {
      if (v === ignore || v.dead || v.y > y + d.h || v.y + v.def.h < y) continue;
      if (boxes(a, body(carB, v))) return false;
    }
    return true;
  };

  function keepInsideMap(v, b) {
    const pad = v.def.bbR;
    const x = M.clamp(v.x, b.x0 + pad, b.x1 - pad), z = M.clamp(v.z, b.z0 + pad, b.z1 - pad);
    if ((v.x - x) * v.vx > 0) v.vx = 0;
    if ((v.z - z) * v.vz > 0) v.vz = 0;
    v.x = x; v.z = z;
  }

  // Un reloj común evita que dos coches rápidos se crucen entre fotogramas.
  // El tráfico en carril interpola su trayectoria hasta que un golpe lo libera.
  Ph.simulate = function (list, dt) {
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (const v of list) if (v.ctrl === 'ai' && v.prevX !== undefined) {
      v.endX = v.x; v.endZ = v.z; v.endYaw = v.yaw;
    }
    for (let s = 1; s <= n; s++) {
      for (const v of list) {
        if (v.dead || v.sleeping) continue;
        if (v.def.canFly) { v.roofY = v.obstacleY = -Infinity; v.ceilingY = Infinity; }
        if (v.ctrl === 'ai') {
          if (v.prevX !== undefined) {
            v.x = M.lerp(v.prevX, v.endX, s / n); v.z = M.lerp(v.prevZ, v.endZ, s / n);
            v.yaw = v.prevYaw + M.angDiff(v.prevYaw, v.endYaw) * s / n;
          }
        } else drive(v, h);
      }
      for (const a of list) {
        if (a.dead || a.sleeping) continue;
        for (const b of list) {
          if (b.dead || a === b || (!b.sleeping && b.id < a.id)) continue;
          const dx = a.x - b.x, dz = a.z - b.z, rr = a.def.bbR + b.def.bbR;
          if (dx * dx + dz * dz > rr * rr) continue;
          if (boxes(body(carA, a), body(carB, b))) contact(a, b, null);
        }
      }
      for (const v of list) if (!v.dead && !v.sleeping) {
        world(v);
        if (!active(v)) continue;
        if (C.bounds) keepInsideMap(v, C.bounds);
        v.speed = Math.sin(v.yaw) * v.vx + Math.cos(v.yaw) * v.vz;
        suspension(v, h);
      }
    }
  };
})();
