// ONECUBE — habitantes con esqueleto procedural.
(function () {
  'use strict';
  const G = window.G, T = window.THREE, M = G.M;
  const H = G.Habitantes = { models: [] };
  // Posición de las articulaciones en las ocho mallas T, en fracción de su altura.
  // Nombre del archivo, nombre del NPC, altura en metros, centro del torso en Z,
  // hombro XY, codo X, cuello Y, cadera XY y rodilla Y.
  const profiles = [
    ['anthropomorphic badger', 'Tejón', 1.76, -.012, .124, .793, .281, .866, .062, .508, .277],
    ['anthropomorphic horse', 'Caballo', 1.96, -.022, .119, .781, .267, .846, .056, .515, .278],
    ['anthropomorphic rabbit', 'Coneja', 1.87, -.010, .094, .731, .224, .789, .052, .5, .305],
    ['cybernetic humanoid', 'Cíborg', 1.85, -.006, .124, .822, .298, .908, .071, .54, .304],
    ['cyberpunk robot', 'Autómata', 1.79, .028, .117, .796, .275, .884, .06, .516, .303],
    ['panda warrior', 'Panda', 1.88, -.009, .134, .799, .301, .872, .069, .515, .301],
    ['raccoon character', 'Mapache', 1.7, .041, .113, .783, .268, .851, .062, .493, .257],
    ['robot character', 'Androide', 1.78, .003, .115, .805, .274, .887, .063, .52, .31]
  ];

  // La malla original permanece continua. Hombros, caderas y articulaciones
  // se reparten entre dos o tres huesos, también en las costuras UV.
  function rig(source, [file, name, height, center, sx, sy, ex, neck, hx, hy, kneeY]) {
    const geo = source.geometry, pos = geo.attributes.position;
    geo.deleteAttribute('tangent');
    geo.computeBoundingBox();
    const scale = 1 / geo.boundingBox.max.y;
    geo.scale(scale, scale, scale);
    geo.translate(0, 0, -center);
    const tail = file === 'raccoon character', ankleY = 0.07;
    const ids = new Uint16Array(pos.count * 4), weights = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), ax = Math.abs(x), y = pos.getY(i), z = pos.getZ(i), k = i*4;
      const side = x > 0 ? 0 : 1;
      if (tail && y < .523 && z < -.077) {
        const w = M.smooth(.523, .43, y);
        ids[k] = 13; ids[k+1] = 10;
        weights[k] = w; weights[k+1] = 1-w;
      } else if (y < hy + .042) {
        const leg = 6 + 2 * side;
        const w = M.smooth(hy + .042, hy - .057, y) * M.smooth(hy - .033, hy - .09, y-ax);
        const shin = M.smooth(kneeY + .053, kneeY - .057, y);
        const foot = M.smooth(.116, .05, y);
        ids[k] = leg; ids[k+1] = leg+1; ids[k+2] = 11 + side; ids[k+3] = 10;
        weights[k] = w * (1-shin); weights[k+1] = w * shin * (1-foot);
        weights[k+2] = w * foot; weights[k+3] = 1-w;
      } else if (ax > sx - .05 && Math.abs(y - sy) < .098) {
        const arm = 2 + 2 * side, bend = M.smooth(ex - .034, ex + .034, ax);
        const armpit = Math.max(0, sy - y - .015);
        const w = M.smooth(sx - .043, sx + .036, ax - .42 * armpit);
        ids[k] = arm; ids[k+1] = arm+1;
        weights[k] = w * (1-bend); weights[k+1] = w * bend; weights[k+2] = 1-w;
      } else {
        const head = M.smooth(neck - .02, neck + .024, y);
        const waist = M.smooth(hy + .14, hy + .042, y);
        ids[k] = 1; ids[k+1] = 10;
        weights[k] = head; weights[k+1] = waist; weights[k+2] = 1-head-waist;
      }
    }
    geo.setAttribute('skinIndex', new T.BufferAttribute(ids,4));
    geo.setAttribute('skinWeight', new T.BufferAttribute(weights,4));
    geo.scale(height,height,height);
    const mesh = new T.SkinnedMesh(geo, source.material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.layers.set(G.L.HIDEPROBE);
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, .55, 0), 2.1);
    const bones = [];
    function bone(i, label, parent, x, y, z) {
      const b = bones[i] = new T.Bone();
      b.position.set(x*height,y*height,z*height);
      b.name = label;
      (parent < 0 ? mesh : bones[parent]).add(b);
    }
    bone(10, 'Pelvis', -1, 0, hy, 0);
    bone(0, 'Tórax', 10, 0, 0, 0);
    bone(1, 'Cabeza', 0, 0, neck-hy, 0);
    for (let s=0; s<2; s++) {
      const sign = s ? -1 : 1, a = 2+s*2, l = 6+s*2, side = s ? '.D' : '.I';
      bone(a, 'Hombro'+side, 0, sign*sx, sy-hy, 0);
      bone(a+1, 'Codo'+side, a, sign*(ex-sx), 0, 0);
      bone(l, 'Muslo'+side, 10, sign*hx, 0, 0);
      bone(l+1, 'Rodilla'+side, l, 0, kneeY-hy, 0);
      bone(11+s, 'Tobillo'+side, l+1, 0, ankleY-kneeY, 0);
    }
    if (tail) bone(13, 'Cola', 10, 0, -.02, -.098);
    mesh.bind(new T.Skeleton(bones));
    return { file, mesh, bones, height, hip: hy*height, upper: (hy-kneeY)*height, lower: (kneeY-ankleY)*height };
  }

  const surface = /* glsl */`
  {
    // Las cintas satinadas y los visores del atlas responden a la luz ambiental.
    vec3 c = diffuseColor.rgb;
    float cyan = smoothstep(0.09, 0.42, min(c.g, c.b)-c.r);
    float pink = smoothstep(0.09, 0.36, min(c.r, c.b)-c.g);
    vec3 glow = vec3(0.015, 0.76, 1.0)*cyan + vec3(1.0, 0.035, 0.49)*pink;
    totalEmissiveRadiance += glow * (1.9 - uNight * 0.81) + c * (0.035 + 0.09*uNight);
    roughnessFactor = clamp(roughnessFactor - 0.12*uWet, 0.28, 0.91);
  }`;

  H.load = async function (scene) {
    let GLTFLoader;
    try {
      ({ GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'));
    } catch (e) {
      console.warn('Se usarán peatones mecánicos', e);
      return;
    }
    // Dos descargas/decodificaciones simultáneas limitan el pico de memoria.
    const pool = new Array(profiles.length);
    async function worker(offset) {
      const loader = new GLTFLoader();
      for (let i = offset; i < profiles.length; i += 2) {
        const profile = profiles[i];
        try {
          const glb = await loader.loadAsync('recursos/ultimos modelos/' + profile[0] + ' 3d model.glb');
          const mesh = glb.scene.getObjectByProperty('isMesh', true);
          const mat = mesh.material;
          for (const map of new Set([mat.map, mat.normalMap, mat.metalnessMap, mat.roughnessMap])) {
            if (map) await G.Shaders.prepareMap(map, map === mat.map ? 1024 : 512);
          }
          G.Shaders.patch(mat, { key: 'habitantes', fragSurface: surface });
          const actor = rig(mesh, profile);
          scene.add(actor.mesh);
          pool[i] = actor;
        } catch (e) {
          console.warn('Se usará un robot en lugar de ' + profile[1], e);
        }
      }
    }
    await Promise.all([worker(0), worker(1)]);
    H.models = pool.filter(Boolean);
  };

  // Longitud de un ciclo completo (dos pasos). La cadencia la dicta el
  // desplazamiento real, incluida la aceleración al escapar de un coche.
  H.stride = function (body, speed) {
    return (body.upper + body.lower) * M.clamp(1.02 + speed*.33, 1.28, 2.25);
  };

  function animate(body, n, pose) {
    const b = body.bones, t = G.state.time, beat = t*1.7 + n.look.seed*24;
    const sit = pose === 1, floating = pose === 2;
    const speed = pose ? 0 : n.sp, walk = M.smooth(.01, .95, speed), run = M.smooth(1.8, 4.4, speed);
    const phase = n.phase, wave = Math.sin(phase), swing = wave * walk;
    const u = body.upper, l = body.lower;
    const step = walk * H.stride(body, speed) * .25;
    // Al cambiar de apoyo desciende la pelvis. El pie en apoyo avanza
    // hacia atrás en coordenadas locales a la misma velocidad que el cuerpo.
    const reach = Math.asin(wave) / (Math.PI * .5) * step;
    const bend = (u+l - Math.sqrt((u+l)**2 - step*step)) * (.56 + .44*wave*wave);
    b[10].position.y = sit ? .55 : body.hip - bend - .012*walk;
    b[10].rotation.set(0, 0, .024*walk*Math.cos(phase));
    b[0].position.y = .004 * Math.sin(beat);
    b[0].rotation.set(sit ? -.08 : (.045 + .18*run)*walk, (.09 + .12*run)*swing,
      .017*Math.sin(beat) - .036*walk*Math.cos(phase));
    b[1].rotation.set(.043*Math.sin(beat*1.2)-.15*run, .28*Math.sin(beat*.63)*(1-.62*walk)-.12*swing, .026*Math.cos(beat*.91));
    if (b[13]) b[13].rotation.set(sit ? .99 : .19 + .14*walk, 0, .22*Math.sin(beat*1.5) + .14*swing);
    for (let s=0; s<2; s++) {
      const sign = s ? -1 : 1, a = 2+s*2, k = a+4;
      const arm = sit ? -.36 : floating ? .55*Math.sin(beat+sign) : .115 + swing*sign*(.41+.47*run) + .045*Math.sin(beat+sign);
      const spread = floating ? .54 : 1.41 - .034*Math.cos(beat+sign) - .07*run;
      const elbow = sit ? .66 : .22 + .83*run + .17*walk;
      b[a].rotation.set(arm,0,-sign*spread);
      b[a+1].rotation.set(0, -elbow*sign, 0);
      let hip, knee, ankle;
      if (sit || floating) {
        hip = sit ? Math.acos(M.clamp((.55 - l - .07*body.height)/u,-1,1)) : .26+.33*Math.sin(beat+sign);
        knee = sit ? hip : .62 + .31*Math.sin(beat*1.4+sign);
        ankle = hip-knee;
      } else {
        // Cinemática inversa de dos segmentos. Se eleva únicamente la bota en vuelo.
        const lift = walk * Math.max(0, Math.cos(phase)*sign);
        const y = u+l - bend - .012*walk - (.105 + .18*run)*lift;
        const z = reach * sign - .14*run*lift;
        const d = M.clamp(Math.hypot(y,z), Math.abs(u-l)+.001, u+l);
        knee = Math.acos(M.clamp((d*d - u*u - l*l)/(2*u*l), -1, 1));
        hip = Math.atan2(z,y) + Math.atan2(l*Math.sin(knee), u+l*Math.cos(knee));
        ankle = hip - knee + lift*(.19 + .48*run);
      }
      b[k].rotation.set(-hip,0,0);
      b[k+1].rotation.set(knee,0,0);
      b[11+s].rotation.set(ankle,0,0);
    }
  }

  // Transferir las orientaciones mundiales de la física al esqueleto local.
  // Cada habitante conserva la longitud original de sus extremidades.
  const rot = new T.Matrix4(), world = Array.from({ length: 11 }, () => new T.Quaternion());
  const zAxis = new T.Vector3(0,0,1), bindArm = new T.Quaternion();
  H.fall = function (body, x, y, z, rows) {
    const b = body.bones, mesh = body.mesh;
    mesh.position.set(x,y,z); mesh.rotation.set(0,0,0); mesh.visible = true;
    for (let i = 0; i < 11; i++) {
      const o = i*12;
      rot.set(rows[o], rows[o+1], rows[o+2], 0, rows[o+4], rows[o+5], rows[o+6], 0,
        rows[o+8], rows[o+9], rows[o+10], 0, 0, 0, 0, 1);
      rot.extractRotation(rot);
      world[i].setFromRotationMatrix(rot).normalize();
      if (i >= 2 && i <= 5) world[i].multiply(bindArm.setFromAxisAngle(zAxis, i <= 3 ? -1.46 : 1.46));
    }
    b[10].position.y = 0;
    b[10].quaternion.copy(world[10]);
    b[0].position.y = 0; b[0].quaternion.identity();
    for (let i=1; i<=9; i++) {
      const parent = (i > 1 && i%2) ? i-1 : 10;
      b[i].quaternion.copy(world[parent]).invert().multiply(world[i]);
    }
    b[11].quaternion.identity(); b[12].quaternion.identity();
    if (b[13]) b[13].rotation.set(.18,0,0);
    // Evitar que un hocico, orejas o botas sobresalientes atraviesen el suelo.
    mesh.updateMatrixWorld(true);
    const low = G.City.groundY(x,z) - y;
    if (low > -1.4) {
      const pos = mesh.geometry.attributes.position;
      let minY = low;
      for (let i=0; i<pos.count; i+=13) {
        sample.fromBufferAttribute(pos, i);
        mesh.applyBoneTransform(i, sample);
        minY = Math.min(minY, sample.y);
      }
      mesh.position.y += low-minY;
    }
  };
  const sample = new T.Vector3();
  H.begin = function () { for (const actor of H.models) actor.mesh.visible = false; };
  H.draw = function (n, pose, pitch) {
    const body = n.look.actor, mesh = body.mesh;
    mesh.visible = true;
    mesh.position.set(n.x,n.y,n.z);
    mesh.rotation.set(pitch,n.yaw,0,'YXZ');
    animate(body, n, pose);
  };
})();
