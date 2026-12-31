// ONECUBE — capibara jugable. Los dos GLB originales se enlazan una vez al cargar.
(function () {
  'use strict';
  const G = window.G, T = window.THREE, M = G.M;
  const A = G.Avatar = { ready: false };
  const SIZE = 1.87, SIDES = ['Left', 'Right'];
  const clips = ['idle', 'walk', 'run', 'jump', 'jumpLand', 'standingJump', 'standingJumpLand'];
  const actions = {}, target = {};
  const soles = [], vertex = new T.Vector3();
  const legs = [];
  let mesh, mixer, flight, landing, elapsed, launchSpeed;

  // La malla viene en T sin pesos. Ajustar los pivotes en el espacio original del
  // modelo conserva los ejes locales de rotación y la escala del armature en cm.
  function fitSkeleton(rig) {
    const bones = [], index = {};
    rig.traverse(b => {
      if (b.isBone) { index[b.name] = bones.length; bones.push(b); }
    });
    function pivot(name, x, y, z) {
      const b = bones[index[name]];
      b.position.copy(b.parent.worldToLocal(new T.Vector3(x, y, z).multiplyScalar(SIZE)));
    }
    for (const side of SIDES) {
      const s = side === 'Left' ? 1 : -1;
      pivot(side + 'UpLeg', s * 0.064, 0.475, -0.004);
      pivot(side + 'Leg', s * 0.074, 0.284, 0.001);
      pivot(side + 'Foot', s * 0.086, 0.080, -0.026);
      pivot(side + 'ToeBase', s * 0.094, 0.022, 0.037);
      pivot(side + 'Arm', s * 0.104, 0.749, -0.035);
      pivot(side + 'ForeArm', s * 0.235, 0.747, -0.035);
      pivot(side + 'Hand', s * 0.389, 0.747, -0.033);
    }
    pivot('neck', 0, 0.771, -0.031);
    pivot('Head', 0, 0.813, -0.033);
    rig.updateMatrixWorld(true);
    return { bones, index };
  }

  function skinGeometry(geo, index) {
    const pos = geo.attributes.position, smooth = M.smooth;
    const joints = new Uint8Array(pos.count * 4), weights = new Float32Array(pos.count * 4);
    const support = new Float32Array(36).fill(Infinity);
    // Hasta cuatro influencias por posición. Las costuras UV comparten pesos.
    let k;
    function add(name, w) {
      if (w <= 0) return;
      joints[k] = index[name]; weights[k++] = w;
    }
    for (let i = 0; i < pos.count; i++) {
      k = i * 4;
      const x = Math.abs(pos.getX(i)), y = pos.getY(i), z = pos.getZ(i);
      const side = pos.getX(i) > 0 ? 'Left' : 'Right';
      if (y < 0.53) {
        // Puntos de apoyo de cada bota al inclinarla sobre el talón y la punta.
        if (y < 0.038) {
          let slot = side === 'Left' ? 0 : 18;
          for (const slope of [-4, -1, -0.2, 0, 0.3, 1.5]) {
            for (const tilt of [-0.35, 0, 0.35]) {
              const h = y + z * slope + x * tilt;
              if (h < support[slot]) { support[slot] = h; soles[slot] = i; }
              slot++;
            }
          }
        }
        const leg = (1 - smooth(0.40, 0.517, y)) * (1 - smooth(0.375, 0.426, y) * (1 - smooth(0, 0.028, x)));
        const shin = 1 - smooth(0.235, 0.335, y);
        const foot = 1 - smooth(0.055, 0.113, y);
        const toe = smooth(0.019, 0.065, z) * (1 - smooth(0.04, 0.073, y));
        add('Hips', 1 - leg);
        add(side + 'UpLeg', leg - shin);
        add(side + 'Leg', shin - foot);
        add(side + 'Foot', foot * (1 - toe));
        add(side + 'ToeBase', foot * toe);
      } else {
        const arm = smooth(0.677, 0.735, y) * smooth(0.073, 0.120, x) * (1 - smooth(0.788, 0.802, y));
        const upper = smooth(0.081, 0.121, x);
        const elbow = side === 'Right' ? smooth(0.216, 0.251, x) : smooth(0.198, 0.273, x);
        const wrist = smooth(0.366, 0.409, x);
        add(side + 'Shoulder', arm * (1 - upper));
        add(side + 'Arm', arm * (upper - elbow));
        add(side + 'ForeArm', arm * (elbow - wrist));
        add(side + 'Hand', arm * wrist);
        const back = smooth(0.53, 0.595, y), mid = smooth(0.595, 0.66, y);
        const chest = smooth(0.66, 0.725, y), neck = smooth(0.753, 0.789, y), head = smooth(0.789, 0.814, y);
        add('Hips', (1 - arm) * (1 - back));
        add('Spine02', (1 - arm) * (back - mid));
        add('Spine01', (1 - arm) * (mid - chest));
        add('Spine', (1 - arm) * (chest - neck));
        add('neck', (1 - arm) * (neck - head));
        add('Head', (1 - arm) * head);
      }
    }
    geo.setAttribute('skinIndex', new T.BufferAttribute(joints, 4));
    geo.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
    geo.scale(SIZE, SIZE, SIZE);
  }

  // Resolver las rodillas por separado. Desplazar el cuerpo entero con cada
  // cambio de talón transmitía los pequeños golpes de las botas a la cabeza.
  const thigh = new T.Vector3(), shin = new T.Vector3(), goal = new T.Vector3(), bend = new T.Vector3();
  const basis = new T.Quaternion(), calf = new T.Quaternion(), dq = new T.Quaternion(), inverse = new T.Quaternion();
  function restoreLegs() {
    for (const leg of legs) if (leg.adjusted) {
      leg.hip.quaternion.copy(leg.h); leg.knee.quaternion.copy(leg.k); leg.foot.quaternion.copy(leg.f);
      leg.adjusted = false;
    }
  }
  function plantFeet() {
    mesh.updateMatrixWorld(true);
    for (const leg of legs) {
      let low = Infinity;
      for (const i of leg.samples) low = Math.min(low, mesh.getVertexPosition(i, vertex).y);
      const dy = M.clamp(-low * (1 - M.smooth(0.025, 0.115, low)), -0.035, 0.15);
      if (Math.abs(dy) < 0.0003) continue;
      const { hip, knee, foot, h, k, f } = leg;
      h.copy(hip.quaternion); k.copy(knee.quaternion); f.copy(foot.quaternion);
      calf.multiplyQuaternions(h, k);
      thigh.copy(knee.position).applyQuaternion(h);
      shin.copy(foot.position).applyQuaternion(calf);
      // Resolver en el espacio de la pelvis, en centímetros, conservando
      // la dirección de flexión y la orientación original de la suela.
      hip.parent.getWorldQuaternion(basis).invert().multiply(mesh.quaternion);
      goal.set(0, dy * 100, 0).applyQuaternion(basis).add(thigh).add(shin);
      const a = thigh.length(), b = shin.length();
      const d = M.clamp(goal.length(), Math.abs(a - b) + 0.01, a + b - 0.01);
      const along = (a * a - b * b + d * d) / (2 * d);
      goal.normalize();
      bend.copy(thigh).addScaledVector(goal, -thigh.dot(goal));
      bend.setLength(Math.sqrt(Math.max(0, a * a - along * along))).addScaledVector(goal, along);
      goal.multiplyScalar(d).sub(bend);
      hip.quaternion.premultiply(dq.setFromUnitVectors(thigh.normalize(), bend.normalize()));
      dq.setFromUnitVectors(shin.normalize(), goal.normalize());
      foot.quaternion.premultiply(basis.copy(calf).invert().multiply(inverse.copy(dq).invert()).multiply(calf));
      knee.quaternion.copy(hip.quaternion).invert().multiply(dq).multiply(calf);
      leg.adjusted = true;
    }
  }

  function prepareClip(clip) {
    // Las traslaciones constantes de cada extremidad desharían el ajuste de pivotes.
    const tracks = clip.tracks.filter(t => t.name.endsWith('.quaternion') || t.name === 'Hips.position');
    const hips = tracks.find(t => t.name === 'Hips.position');
    const jump = clip.name === 'jump', standing = clip.name === 'standingJump';
    for (let i = 0; i < hips.times.length; i++) {
      const j = 3 * i;
      hips.values[j] = hips.values[j + 2] = 0;
      if (clip.name === 'walk' || clip.name === 'run') {
        const running = clip.name === 'run';
        const phase = M.TAU * 2 * (hips.times[i] / clip.duration - 0.14);
        hips.values[j + 1] = (running ? 89.5 : 93.7) + (running ? 1.65 : 1.1) * Math.cos(phase);
      }
      // Player ya integra gravedad e impulso. Dejar solo la postura en el aire.
      if (jump || standing) hips.values[j + 1] = M.lerp(standing ? 100 : 97, hips.values[hips.values.length - 2], hips.times[i] / clip.duration);
    }
    return new T.AnimationClip(clip.name, clip.duration, tracks);
  }

  // No hay clip acuático en el archivo. Brazadas y patadas en los ejes de la pose
  // de reposo, manteniendo la cara levantada al inclinar el cuerpo sobre el agua.
  function swimClip(rig) {
    const tracks = [];
    function rotate(name, sample) {
      const bone = rig.getObjectByName(name), basis = bone.parent.getWorldQuaternion(new T.Quaternion());
      const times = [], values = [];
      for (let i = 0; i <= 24; i++) {
        const q = new T.Quaternion().setFromEuler(sample(i * M.TAU / 24));
        q.premultiply(basis.clone().invert()).multiply(basis).multiply(bone.quaternion);
        times.push(i / 24); values.push(...q.toArray());
      }
      tracks.push(new T.QuaternionKeyframeTrack(name + '.quaternion', times, values));
    }
    rotate('neck', t => new T.Euler(-0.48 + 0.05 * Math.cos(t), 0, 0));
    rotate('Head', () => new T.Euler(-0.39, 0, 0));
    for (const side of SIDES) {
      const s = side === 'Left' ? 1 : -1;
      rotate(side + 'Arm', t => new T.Euler(0, -0.42 * Math.sin(t), 1.14 * Math.cos(t) - 0.1 * s, 'YXZ'));
      rotate(side + 'ForeArm', t => new T.Euler(0, -0.57 * s, 0.26 * s + 0.28 * Math.cos(t)));
      rotate(side + 'UpLeg', t => new T.Euler(s * 0.23 * Math.sin(2 * t), 0, 0));
      rotate(side + 'Leg', t => new T.Euler(0.23 + s * 0.22 * Math.cos(2 * t), 0, 0));
    }
    return new T.AnimationClip('swim', 1, tracks);
  }

  A.init = async function (scene) {
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const loader = new GLTFLoader();
      const [model, rig] = await Promise.all(['capibara v3', 'animaciones'].map(name => loader.loadAsync('recursos/' + name + '.glb')));
      const source = model.scene.getObjectByProperty('isMesh', true);
      // V3 incluye tangentes no válidas. Three.js las deriva de las UV para el mapa de normales.
      source.geometry.deleteAttribute('tangent');
      const { bones, index } = fitSkeleton(rig.scene);
      skinGeometry(source.geometry, index);
      const material = G.Shaders.patch(source.material, {
        key: 'capibara',
        // Relleno suave de cielo para mantener detalle en el pelaje a contraluz.
        fragSurface: `
          diffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.83));
          float skyFill = 0.78 + 0.22 * vWNrm.y;
          float trim = smoothstep(0.12, 0.35, diffuseColor.g - diffuseColor.r) * smoothstep(0.28, 0.65, diffuseColor.b);
          totalEmissiveRadiance += diffuseColor.rgb * (skyFill * mix(0.45, 0.23, uNight) + trim * 0.7);
          float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
          totalEmissiveRadiance += uNight * rim * mix(vec3(0.02,0.15,0.22), vec3(0.17,0.018,0.10), 0.5 + normal.x * 0.5);
          roughnessFactor = mix(roughnessFactor, 0.40, uWet * 0.48);
        `
      });
      mesh = new T.SkinnedMesh(source.geometry, material);
      mesh.name = 'Capibara';
      mesh.add(rig.scene);
      mesh.bind(new T.Skeleton(bones));
      SIDES.forEach((side, i) => legs.push({
        hip: bones[index[side + 'UpLeg']], knee: bones[index[side + 'Leg']], foot: bones[index[side + 'Foot']],
        h: new T.Quaternion(), k: new T.Quaternion(), f: new T.Quaternion(),
        samples: new Set(soles.slice(i * 18, (i + 1) * 18))
      }));
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.layers.set(G.L.HIDEPROBE);
      mixer = new T.AnimationMixer(rig.scene);
      const animations = clips.map(name => prepareClip(T.AnimationClip.findByName(rig.animations, name)));
      animations.push(swimClip(rig.scene));
      for (const clip of animations) {
        const a = actions[clip.name] = mixer.clipAction(clip);
        a.paused = clip.name !== 'idle';
        a.weight = 0;
        a.play();
      }
      mesh.visible = false;
      scene.add(mesh);
      A.ready = true;
      A.reset();
    } catch (e) {
      console.warn('No se pudo cargar la capibara. Se usará el personaje básico.', e);
    }
  };

  A.reset = function () {
    if (!A.ready) return;
    restoreLegs();
    flight = landing = null;
    for (const name in actions) {
      actions[name].enabled = name === 'idle';
      actions[name].weight = name === 'idle' ? 1 : 0;
    }
    mixer.update(0);
  };

  // Metros por ciclo de cada clip. La fase también gobierna el sonido y el agua.
  const runBlend = speed => M.smooth(1.85, 3.95, speed);
  A.cadence = function (p) {
    if (p.state === 'swim') return 2.7 + p.speed * 1.6;
    if (!p.onGround) return 0;
    return M.TAU * Math.min(2.74, p.speed / M.lerp(1.53, 3.35, runBlend(p.speed)));
  };

  function onFoot(p, dt) {
    if (!p.onGround) {
      if (!flight) {
        flight = p.speed > 0.65 ? 'jump' : 'standingJump';
        launchSpeed = Math.max(p.vy, 7);
        landing = null;
      }
      const a = actions[flight], start = flight === 'jump' ? 0.06 : 0.14;
      const apex = 0.383;
      a.time = p.vy > 0 ? M.lerp(apex, start, M.sat(p.vy / launchSpeed))
        : M.lerp(apex, a.getClip().duration, M.sat(-p.vy / launchSpeed));
      target[flight] = 1;
      return;
    }
    if (flight) {
      landing = flight + 'Land'; elapsed = 0; flight = null;
    }
    let landWeight = 0;
    if (landing) {
      const a = actions[landing], duration = a.getClip().duration;
      a.time = Math.min(elapsed, duration);
      const end = p.speed > 0.5 ? Math.min(0.25, duration) : duration;
      landWeight = 1 - M.smooth(end * 0.37, end, elapsed);
      target[landing] = landWeight;
      elapsed += dt;
      if (!landWeight) landing = null;
    }
    const moving = M.smooth(0.08, 0.98, p.speed), run = runBlend(p.speed);
    const phase = (p.phase / M.TAU + 0.80) % 1;
    actions.walk.time = phase * actions.walk.getClip().duration;
    actions.run.time = phase * actions.run.getClip().duration;
    target.idle = (1 - moving) * (1 - landWeight);
    target.walk = moving * (1 - run) * (1 - landWeight);
    target.run = moving * run * (1 - landWeight);
  }

  A.update = function (dt, p) {
    if (!A.ready) return;
    if (G.state.mode !== 'play' || p.state === 'car') {
      if (mesh.visible) A.reset();
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    for (const name in actions) target[name] = 0;
    let pitch = 0, y = p.y, back = 0;
    if (p.state === 'foot') onFoot(p, dt);
    else {
      flight = landing = null;
      if (p.state === 'swim') {
        actions.swim.time = (p.phase / M.TAU) % 1;
        target.swim = 1;
        pitch = 1.22; back = 0.92;
        y = G.City.SEA - 0.43 + 0.035 * Math.sin(p.phase);
      } else {
        target.idle = 1;
        pitch = -1.55 * M.smooth(0, 0.43, p.downT);
        back = Math.sin(pitch) * 0.8; y += 0.21 * -Math.sin(pitch);
      }
    }
    const blend = 1 - Math.exp(-(flight || landing ? 34 : 20) * dt);
    for (const name in actions) {
      const a = actions[name];
      a.weight = M.lerp(a.weight, target[name], blend);
      if (a.weight < 0.0001) a.weight = 0;
      a.enabled = a.weight > 0;
    }
    restoreLegs();
    mixer.update(dt);
    if (p.state === 'foot' && p.onGround) plantFeet();
    mesh.position.set(p.x - Math.sin(p.yaw) * back, y, p.z - Math.cos(p.yaw) * back);
    mesh.rotation.set(pitch, p.yaw, 0, 'YXZ');
  };
})();
