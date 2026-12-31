// ONECUBE — Torre Capibara, en la manzana al este de Plaza del Sol.
(function () {
  'use strict';
  const G = window.G, W = G.World, C = G.City, K = G.Kit;
  const T = G.Torre = { ready: false, mesh: null, pad: null };
  const HEIGHT = 180, BASE = C.CURB - 0.72;
  const CYAN = [0.015, 0.8, 1.0], PINK = [1.0, 0.016, 0.45], AMBER = [1, 0.49, 0.045];
  let loading;

  // El modelo incluye un único atlas de color. Separamos las luces pintadas de
  // la piedra y del oro para que únicamente los tubos produzcan brillo intenso.
  async function load() {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const glb = await new GLTFLoader().loadAsync('recursos/cyberpunk skyscraper 3d model.glb');
    const mesh = glb.scene.getObjectByProperty('isMesh', true);
    await G.Shaders.prepareMap?.(mesh.material.map);
    mesh.material = G.Shaders.patch(mesh.material, {
      key: 'torre-capibara',
      fragSurface: /* glsl */`
      {
        vec3 albedo = diffuseColor.rgb;
        float cyan = smoothstep(0.07, 0.38, min(albedo.g, albedo.b) - albedo.r);
        float pink = smoothstep(0.06, 0.32, min(albedo.r, albedo.b) - albedo.g);
        float gold = smoothstep(0.07, 0.32, albedo.r - albedo.b) * smoothstep(0.03, 0.14, albedo.g);
        float grain = texture(uNoise, vWPos.xz * 0.84 + vWPos.y * 0.6).r;
        float pulse = 0.5 + 0.5 * sin(vWPos.y * 0.19 - uTime * 1.9);
        metalnessFactor = mix(0.33, 0.76, gold);
        roughnessFactor = mix(0.42, 0.24, gold) * (1.0 - 0.42 * uWet) + 0.07 * (grain - 0.5);
        vec3 tubes = cyan * vec3(0.006, 0.52, 0.75) + pink * vec3(1.0, 0.01, 0.48);
        totalEmissiveRadiance += tubes * (2.85 + 0.85 * pulse - 1.88 * uNight);
        totalEmissiveRadiance += albedo * (0.12 + 0.18 * uNight + gold * (0.45 - 0.16 * uNight));
        // Rebote de los tubos sobre los cantos metálicos y las terrazas.
        float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        vec3 tint = mix(vec3(0.015, 0.13, 0.20), vec3(0.16, 0.012, 0.10), 0.5 + 0.5 * vWNrm.z);
        totalEmissiveRadiance += uNight * (1.0 - gold) * tint * (edge + 0.53 * sqrt(albedo.b));
        gSnow(diffuseColor.rgb, roughnessFactor, metalnessFactor, vWNrm.y, grain, 0.55);
      }`
    });
    mesh.name = 'Torre Capibara';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.rotation.y = -Math.PI / 2;
    mesh.scale.setScalar(HEIGHT);
    return mesh;
  }

  T.preload = function () {
    if (!loading) loading = load().catch(err => {
      console.warn('No se pudo cargar la Torre Capibara. Se usará la Torre OneCube.', err);
      return null;
    });
    return loading;
  };

  // Secciones medidas sobre la malla a escala. X apunta hacia el fondo del
  // edificio, Z atraviesa la fachada. Dejamos libres la entrada y las terrazas.
  function collisions(cx, cz) {
    function box(x0, x1, z0, z1, bottom, top) {
      W.addBox(cx + x0, cz + z0, cx + x1, cz + z1, Math.max(0, BASE + bottom), BASE + top);
    }
    function wings(x0, x1, z0, z1, bottom, top) {
      box(x0, x1, z0, z1, bottom, top);
      box(x0, x1, -z1, -z0, bottom, top);
    }
    box(-22, 41, -7, 7, 0, 23);
    wings(-28.9, 41.6, 7, 11.8, 0, 23);
    box(-30.7, 43.5, -12, 12, 23, 36.9);
    wings(-32.35, 44.8, 11.8, 22.8, 0, 27);
    wings(-29, 41.8, 12, 20, 27, 33);
    wings(-27, 39.9, 22.8, 37, 0, 24);
    wings(-30.2, 42.7, 36.5, 42.6, 0, 6.6);
    wings(-28.4, 40.9, 37, 41.9, 6.6, 24);
    wings(-24.5, 37, 20, 36.5, 24, 35);
    box(-23.5, 36.4, -17, 17, 33, 126);
    wings(-23, 36, 17, 37.6, 35, 51.7);
    wings(-21.8, 34.3, 17, 34.4, 51.7, 87.4);
    wings(-16.5, 29.5, 17, 23, 87.4, 105);
    wings(-5.2, 18, 23, 33, 87.4, 110);
    wings(-8, 20.8, 17, 24.8, 105, 126);
    box(-27.2, 40, -24.7, 24.7, 126, 130.5);
    box(-21, 33.8, -18.5, 18.5, 130.5, 141.7);
    // Apoyos, cuerpo, cabeza y hocico de la estatua. El mirador bajo el
    // hocico queda libre para aterrizar o acercarse a pie.
    wings(-11.5, -3, 2, 7, 141.7, 149);
    box(-6.7, 26, -10.7, 10.7, 141.7, 163);
    box(4, 24, -15.8, 15.8, 141.7, 156);
    box(26, 29.1, -6.5, 6.5, 144, 156);
    box(-8.5, 17, -8.8, 8.8, 163, 169);
    box(-11.5, 7, -7.8, 7.8, 169, HEIGHT);
    box(-19.5, -8.5, -4, 4, 167, 175);
  }

  // Los peldaños esculpidos en el GLB miden unos 60 cm. Añadimos huellas
  // intermedias de tamaño transitable, con apoyos y luz empotrada.
  function entrance(bp, x, z) {
    const count = 36, depth = 0.5, rise = 0.16, top = C.CURB + count * rise;
    for (let i = 0; i < count; i++) {
      const a = x - 46.5 + i * depth, y = C.CURB + (i + 1) * rise;
      K.pset(bp, [0.065, 0.081, 0.115], 0.48, 0.25, 0.24, 1);
      bp.box(a, C.CURB, z - 11.65, a + depth, y, z + 11.65, 54);
      W.addBox(a, z - 11.65, a + depth, z + 11.65, C.CURB, y);
      for (const s of [-1, 1]) {
        const t = z + 9.9 * s;
        K.pset(bp, CYAN, 0.3, 0, 3.8, 3 + i / count);
        bp.box(a - 0.02, y - 0.1, t - 1.1, a + 0.1, y + 0.005, t + 1.1, 6);
      }
    }
    K.pset(bp, [0.065, 0.081, 0.115], 0.48, 0.25, 0.24, 1);
    bp.box(x - 28.5, C.CURB, z - 7.3, x - 21, top, z + 7.3, 54);
    W.addBox(x - 28.5, z - 7.3, x - 21, z + 7.3, C.CURB, top);
    for (const s of [-1, 1]) {
      const rail = z + 13.25 * s;
      for (let i = 0; i < 9; i++) {
        const a = x - 44.9 + i * 1.4;
        W.addBox(a, rail - 1.6, a + 1.4, rail + 1.6, C.CURB, C.CURB + 0.78 + i * 0.54);
      }
      W.addLight(x - 37, 4.95, z + 5.2 * s, 12, CYAN, 0.8);
      W.addLight(x - 26, top + 2, z + 3.9 * s, 15, CYAN, 2.4);
      W.addLight(x - 36, 5.5, z + 17 * s, 18, PINK, 2.7);
      W.addLight(x - 30, 4, z + 30 * s, 16, CYAN, 2.1);
      W.addLight(x + 43, 4.2, z + 31 * s, 17, PINK, 2);
      W.addLight(x + 7, 4, z + 44 * s, 15, CYAN, 1.5);
    }
  }

  function pad(bp, cx, cz) {
    const x = cx - 15.4, z = cz, y = BASE + 141.7;
    T.pad = { x, y, z };
    K.pset(bp, [0.035, 0.041, 0.08], 0.45, 0.55, 0.32, 1);
    bp.cyl(x, y - 0.25, z, 4.35, 4.35, 0.27, 48, false, true);
    for (let i = 0; i < 32; i++) {
      const a = i * G.M.TAU / 32, b = (i + 0.86) * G.M.TAU / 32;
      K.glow(bp, x + 4 * Math.cos(a), y + 0.047, z + 4 * Math.sin(a),
        x + 4 * Math.cos(b), y + 0.047, z + 4 * Math.sin(b), 0.075, i % 8 ? CYAN : AMBER, 2.5, 0);
    }
    for (const s of [-1, 1]) K.glow(bp, x - 1.7, y + 0.05, z + 1.4*s, x + 1.7, y + 0.05, z + 1.4*s, 0.16, CYAN, 1.2, 0);
    K.glow(bp, x, y + 0.05, z - 1.4, x, y + 0.05, z + 1.4, 0.16, CYAN, 1.2, 0);
  }

  // Destellos de guiado de la plataforma al aproximarse desde el aire.
  T.update = function (t) {
    if (!T.pad || G.uni.uLampOn.value <= 0.01) return;
    const { x, y, z } = T.pad;
    const eye = G.Render.camera.position;
    if (eye.y < y - 20 || G.M.dist2(x, z, eye.x, eye.z) > 140 * 140) return;
    const k = (0.92 + 0.08 * Math.sin(t * 2)) * G.uni.uLampOn.value;
    W.dynLight(x - 3.7, y + 1.4, z - 1.4, 8, 0.6 * k, 5 * k, 6 * k);
    W.dynLight(x + 1.6, y + 1.1, z + 3.5, 8, 4.5 * k, 0.6 * k, 2.4 * k);
  };

  T.build = async function (scene, block) {
    const mesh = await T.preload();
    if (!mesh) return false;
    const { cx, cz } = block, bp = W.B('prop', cx, cz);
    K.gq(block.x0 + C.SW, block.z0 + C.SW, block.x1 - C.SW, block.z1 - C.SW, C.CURB, 9, 0.65, 1, 0.45);
    mesh.position.set(cx, BASE, cz);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    collisions(cx, cz);
    entrance(bp, cx, cz);
    pad(bp, cx, cz);
    C.landmarks.push({ id: 'torre', name: mesh.name, x: cx, z: cz, h: BASE + HEIGHT });
    G.CitySpecial.torreTop = T.pad.y;
    T.mesh = mesh;
    T.ready = true;
    return true;
  };
})();
