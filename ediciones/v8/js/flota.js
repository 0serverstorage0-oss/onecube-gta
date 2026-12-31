// ONECUBE — vehículos de la flota eléctrica, un atlas por modelo.
(function () {
  'use strict';
  const G = window.G, T = window.THREE;
  const F = G.Flota = { models: [] };

  // Dimensiones de las mallas originales en unidades de largo (+Z al frente).
  // Cada perfil también sirve para caminar sobre el techo y para los impactos.
  const models = [
    {
      id: 'supercar', label: 'Vértice GT', file: 'futuristic supercar 3d model.glb',
      lod: 'sport', weight: 4, paint: 0x48435a, len: 4.62,
      front: 0.250, rear: -0.322, track: 0.188, radius: 0.083, width: 0.071, clear: 0.085,
      profile: [[-0.5, 0.18], [-0.33, 0.218], [-0.122, 0.251], [0.017, 0.259], [0.26, 0.182], [0.46, 0.111], [0.5, 0.08]],
      accel: 9.9, vmax: 71, brake: 15.2, grip: 13.1, steer: 0.58, mass: 1.24, engine: 'sport',
      pilot: `smoothstep(0.425, 0.45, -p.z) * smoothstep(0.10, 0.113, dx) * (1.0 - smoothstep(0.16, 0.175, dx))
              * (1.0 - smoothstep(0.002, 0.005, abs(p.y - 0.155 - 0.35 * (dx - 0.11))))`
    }, {
      id: 'neoSUV', label: 'Cumbre X', file: 'futuristic suv 3d model.glb',
      lod: 'suv', weight: 5, paint: 0x353b49, len: 4.87,
      front: 0.332, rear: -0.263, track: 0.19, radius: 0.097, width: 0.09, clear: 0.33,
      profile: [[-0.5, 0.27], [-0.45, 0.33], [-0.37, 0.397], [0.14, 0.395], [0.237, 0.293], [0.46, 0.278], [0.5, 0.19]],
      accel: 5.9, vmax: 46, brake: 11.2, grip: 9.1, steer: 0.60, mass: 1.9, engine: 'car',
      pilot: `smoothstep(0.394, 0.412, -p.z) * (1.0 - smoothstep(0.017, 0.021, abs(dx - 0.148)))
              * (1.0 - smoothstep(0.013, 0.018, abs(p.y - 0.23))) * step(0.22, fract(100.0 * p.y))`
    }, {
      id: 'neoTruck', label: 'Titán XR', file: 'futuristic truck 3d model.glb',
      lod: 'pickup', weight: 4, paint: 0x666471, len: 5.29, bed: [-2.43, -0.18], bedY: 0.97,
      front: 0.341, rear: -0.281, track: 0.178, radius: 0.092, width: 0.07, clear: 0.335,
      profile: [[-0.5, 0.28], [-0.47, 0.29], [-0.03, 0.28], [-0.01, 0.383], [0.145, 0.385], [0.28, 0.286], [0.436, 0.27], [0.5, 0.224]],
      accel: 5.5, vmax: 43, brake: 10.9, grip: 8.8, steer: 0.59, mass: 2.05, engine: 'truck',
      pilot: `smoothstep(0.45, 0.48, -p.z) * pink`
    }
  ];

  // Los GLB vienen con las cuatro ruedas unidas al chasis en la misma malla.
  // Agrupamos las islas por conectividad a ambos lados de las costuras UV.
  // Sólo se mueve una isla si cabe por completo dentro de una rueda. Así no
  // quedan trozos de guardabarros girando con la llanta o la rueda de repuesto.
  function wheelGroups(geo, d) {
    const p = geo.attributes.position, ids = geo.index.array;
    const roots = new Int32Array(p.count), unique = new Map();
    for (let i = 0; i < p.count; i++) {
      // 17 bits por coordenada. El redondeo no altera las posiciones originales.
      const key = Math.round(p.getX(i) * 1e5) * 2 ** 34 + Math.round(p.getY(i) * 1e5) * 2 ** 17 + Math.round(p.getZ(i) * 1e5);
      if (!unique.has(key)) unique.set(key, i);
      roots[i] = unique.get(key);
    }
    function root(i) {
      while (roots[i] !== i) { roots[i] = roots[roots[i]]; i = roots[i]; }
      return i;
    }
    for (let i = 0; i < ids.length; i += 3) {
      const a = root(ids[i]);
      roots[root(ids[i + 1])] = a;
      roots[root(ids[i + 2])] = a;
    }
    const group = new Int8Array(p.count).fill(-1), wheel = new Int8Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const k = root(i), x = p.getX(i), dy = p.getY(i) - d.radius, z = p.getZ(i);
      const dz = z - (z > 0 ? d.front : d.rear);
      const index = (z > 0 ? 1 : 3) + (x < 0 ? 1 : 0);
      if (Math.abs(x) < d.track - d.width * 0.63 || dy * dy + dz * dz > (d.radius + 0.01) ** 2) group[k] = 0;
      else if (group[k] < 0) group[k] = index;
      else if (group[k] !== index) group[k] = 0;
    }
    for (let i = 0; i < p.count; i++) wheel[i] = group[root(i)];
    return wheel;
  }

  function split(geo, d) {
    // El eje longitudinal de la camioneta y el del 4x4 no vienen nivelados.
    if (d.id === 'neoTruck') geo.rotateY(0.035).rotateZ(-0.008).rotateX(-0.005).translate(-0.003, -0.0025, 0);
    if (d.id === 'neoSUV') geo.translate(0.0022, -0.0025, 0).rotateX(-0.0075);
    return G.AeroModel.split(geo, wheelGroups(geo, d), d.len, piece => {
      piece.computeBoundingBox();
      const box = piece.boundingBox, center = box.getCenter(new T.Vector3());
      piece.translate(-center.x, -center.y, -center.z);
      const scale = 2 * d.radius / (box.max.y - box.min.y);
      piece.scale(1, scale, scale);
    });
  }

  F.load = async function () {
    let loader;
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      loader = new GLTFLoader();
    } catch (err) {
      console.warn('Se mantiene la flota de serie', err);
      return;
    }
    const ready = await Promise.all(models.map(async d => {
      let mesh;
      try {
        const glb = await loader.loadAsync('recursos/mas modelos/' + d.file);
        mesh = glb.scene.getObjectByProperty('isMesh', true);
        const [geo, ...tyres] = split(mesh.geometry, d);
        const map = mesh.material.map;
        await G.Shaders.prepareMap(map, 2048);
        const top = d.profile.map(([z, y]) => [z * d.len, y * d.len]);
        return {
          ...d, glb: true, geo, top, w: 2 * d.len * (d.track + d.width / 2), h: geo.boundingBox.max.y,
          wx: d.track * d.len, wheelR: d.radius * d.len, wheelW: d.width * d.len,
          axF: d.front * d.len, axR: d.rear * d.len, fleet: { map, tyres }
        };
      } catch (err) {
        console.warn('Se mantiene el modelo de serie de ' + d.lod, err);
        mesh?.material.map?.dispose();
      } finally {
        mesh?.geometry.dispose(); mesh?.material.dispose();
      }
    }));
    F.models = ready.filter(Boolean);
  };

  // Las líneas de posición, las luces de freno y los faros son independientes.
  // Mantener el acabado del atlas también en sombra y con las luces apagadas.
  F.paint = d => G.Shaders.aeroPaint(d.fleet.map, /* glsl */`
    vec3 p = vDamage.xyz / ${d.len.toFixed(3)};
    float dx = abs(p.x);
    vec3 ink = diffuseColor.rgb;
    float powered = step(-0.5, vLightsI.w);
    float pink = smoothstep(0.018, 0.24, min(ink.r, ink.b) - ink.g);
    float cyan = smoothstep(0.022, 0.32, min(ink.g, ink.b) - ink.r);
    float front = smoothstep(0.35, 0.4, p.z);
    float pilot = ${d.pilot};
    float head = front * cyan;
    ink *= 1.0 - 0.96 * (1.0 - step(0.01, vLightsI.x)) * smoothstep(0.0, 0.32, head);
    c = mix(vec3(0.026, 0.022, 0.03), ink * 1.24, powered);
    ro = mix(0.84, mix(0.09, 0.32, smoothstep(0.003, 0.05, ink.r)), powered);
    me = 0.42 * powered; gCarCC = 0.91 * powered; dirt *= 0.12;
    float edgeLight = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    vec3 rim = mix(vec3(0.015, 0.15, 0.31), vec3(0.22, 0.014, 0.15), normal.x * 0.5 + 0.5);
    vec3 trim = vec3(1.0, 0.006, 0.67) * pink + vec3(0.01, 0.9, 1.0) * cyan * (1.0 - front);
    em = powered * (trim * (2.3 + 2.8 * max(0.0, vLightsI.w))
        + vec3(0.12, 0.93, 1.0) * head * vLightsI.x * 7.0
        + vec3(1.0, 0.005, 0.055) * pilot * (0.81 + vLightsI.y * 7.0)
        + vec3(1.0, 0.32, 0.01) * (pilot + head) * vLightsI.z * 4.2
        + ink * vec3(0.88, 0.94, 1.27) * (0.46 + 0.64 * uNight)
        + edgeLight * rim * (0.35 + 0.65 * uNight));
  `, d.id);

  F.wheels = function (scene, d, cap) {
    const mat = G.AeroModel.wheelMaterial(d.fleet.map);
    return d.fleet.tyres.map((geo, i) => {
      const mesh = new T.InstancedMesh(geo, mat, cap);
      mesh.name = d.label + ' · rueda ' + (i + 1);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.count = 0; mesh.raycast = () => {};
      mesh.layers.set(G.L.HIDEPROBE); mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    });
  };
})();
