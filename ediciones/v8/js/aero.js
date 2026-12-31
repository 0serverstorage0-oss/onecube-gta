// ONECUBE — piezas del Aero OneCube a partir del GLB de Tripo.
(function () {
  'use strict';
  const G = window.G, T = window.THREE;
  const A = G.AeroModel = { ready: false, tyres: [] };
  const length = 4.6, track = 0.1975, radius = 0.0855, front = 0.28375, rear = -0.320;

  // El archivo usa +Z como morro y una unidad de largo. Las cuatro ruedas
  // están en el mismo objeto que la carrocería, con las UV de un solo atlas.
  function split(source) {
    const geo = source.geometry, p = geo.getAttribute('position'), wheel = new Int8Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), dy = p.getY(i) - radius, dz = z - (z > 0 ? front : rear);
      // Cilindros en coordenadas del GLB, incluidos los tapacubos.
      if (Math.abs(x) > 0.165 && dy * dy + dz * dz < 0.089 ** 2) wheel[i] = (z > 0 ? 1 : 3) + (x < 0 ? 1 : 0);
    }
    return A.split(geo, wheel, length, (piece, part, right) => {
      piece.translate(right ? track : -track, -radius, part <= 2 ? -front : -rear);
    });
  }

  // Compartido con la flota. Un índice por vértice (0 = chapa, 1..4 = ruedas).
  // Conserva las costuras UV y el orden de los triángulos de cada pieza.
  A.split = function (geo, wheel, length, centerWheel) {
    const parts = [[], [], [], [], []], ids = geo.getIndex().array;
    for (let i = 0; i < ids.length; i += 3) {
      const a = ids[i], b = ids[i + 1], c = ids[i + 2], w = wheel[a];
      // Un triángulo que cruza el borde pertenece al guardabarros.
      parts[w === wheel[b] && w === wheel[c] ? w : 0].push(a, b, c);
    }
    if (parts.some(ids => ids.length < 300)) throw Error('Geometría incompatible con los cuatro ejes de rueda');
    return parts.map((indices, part) => {
      const piece = new T.BufferGeometry(), remap = new Map();
      const local = indices.map(i => {
        if (!remap.has(i)) remap.set(i, remap.size);
        return remap.get(i);
      });
      piece.setIndex(local);
      for (const name of ['position', 'normal', 'uv']) {
        const attr = geo.getAttribute(name);
        const data = new T.BufferAttribute(new Float32Array(remap.size * attr.itemSize), attr.itemSize);
        for (const [from, to] of remap) data.copyAt(to, attr, from);
        piece.setAttribute(name, data);
      }
      if (part) {
        const right = part % 2 === 0;
        centerWheel(piece, part, right);
        // En vehicles.js el eje derecho lleva una rotación de media vuelta.
        if (right) piece.rotateY(Math.PI);
      } else piece.setAttribute('aPart', new T.BufferAttribute(new Float32Array(remap.size), 1));
      piece.scale(length, length, length);
      piece.computeBoundingBox();
      return piece;
    });
  };

  A.load = async function () {
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const glb = await new GLTFLoader().loadAsync('recursos/futuristic car 3d model.glb');
      const source = glb.scene.getObjectByProperty('isMesh', true);
      const [body, ...tyres] = split(source);
      const map = source.material.map;
      await G.Shaders.prepareMap(map);
      A.body = body; A.tyres = tyres; A.map = map;
      source.geometry.dispose(); source.material.dispose();
      A.ready = true;
    } catch (e) {
      console.warn('Aero OneCube disponible con carrocería de respaldo', e);
    }
  };

  A.fit = function (d) {
    Object.assign(d, {
      geo: A.body, glb: true, len: length, w: 2.13, h: 1.306, clear: 0.115,
      axF: front * length, axR: rear * length, wheelR: radius * length, wheelW: 0.29,
      top: [[-2.30, 0.63], [-2.14, 1.16], [-1.77, 1.18], [-0.55, 1.30], [0, 1.29],
        [0.89, 0.93], [1.38, 0.9], [2.12, 0.65], [2.30, 0.45]]
    });
  };

  A.contactShadow = function (scene, count = 0) {
    // Oclusión corta bajo el chasis en pavimento pulido y en la plataforma.
    const geo = new T.PlaneGeometry(3.22, 5.8).rotateX(-Math.PI / 2);
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: `
        varying vec2 vUV;
        void main() {
          vUV = (uv - 0.5) * 2.0;
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }`,
      fragmentShader: `
        varying vec2 vUV;
        void main() {
          vec2 p = abs(vUV);
          float falloff = length(max(p - vec2(0.23, 0.51), 0.0) * vec2(1.4, 2.1));
          gl_FragColor = vec4(0.004, 0.002, 0.012, (1.0 - smoothstep(0.24, 0.98, falloff)) * 0.77);
        }`
    });
    const shadow = count ? new T.InstancedMesh(geo, mat, count) : new T.Mesh(geo, mat);
    if (count) {
      shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
      shadow.count = 0; shadow.frustumCulled = false;
    }
    shadow.name = count ? 'Sombras de la flota' : 'Sombra del Aero';
    shadow.visible = false; shadow.layers.set(G.L.FX); scene.add(shadow);
    return shadow;
  };

  A.wheelMaterial = function (map) {
    return G.Shaders.patch(new T.MeshStandardMaterial({ map, roughness: 0.52, metalness: 0.21 }), {
      key: 'aeroWheels', fragSurface: `
        vec3 ink = diffuseColor.rgb;
        float trim = smoothstep(0.042, 0.27, max(ink.r, ink.g) - min(ink.r, ink.g));
        totalEmissiveRadiance += ink * (0.47 + 0.56 * uNight + 1.85 * trim);
        roughnessFactor = mix(0.59, 0.34, smoothstep(0.012, 0.048, ink.b));
      `
    });
  };

  A.attach = function (scene) {
    A.shadow = A.contactShadow(scene);
    const material = A.wheelMaterial(A.map);
    A.wheels = A.tyres.map((geometry, i) => {
      const mesh = new T.Mesh(geometry, material);
      mesh.name = 'Aero OneCube · rueda ' + (i + 1);
      mesh.matrixAutoUpdate = false; mesh.visible = false;
      mesh.layers.set(G.L.HIDEPROBE); mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    });
  };
})();
