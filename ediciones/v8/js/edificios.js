// ONECUBE — comercios al norte de Plaza del Sol, calle Neón.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, C = G.City, W = G.World, K = G.Kit;
  const E = G.Edificios = { meshes: [] };
  const cyan = G.M.hex(0x11edff), pink = G.M.hex(0xff1996), steel = G.M.hex(0x32435d);
  const buildings = {
    gato:   { file: 'cat shaped building', name: 'Café Miau' },
    tienda: { file: 'futuristic shop', name: 'Mercado 24' },
    prisma: { file: 'futuristic skyscraper', name: 'Torre Prisma' }
  };
  let loading, scene;

  // El atlas original no separa la emisión del albedo. Extraemos únicamente
  // la tinta saturada de los tubos y conservamos normales, metal y rugosidad.
  const facade = /* glsl */`
  {
    vec3 a = diffuseColor.rgb;
    float aqua = smoothstep(0.035, 0.32, min(a.g, a.b) - a.r);
    float rose = smoothstep(0.035, 0.28, min(a.r, a.b) - a.g);
    float led = max(aqua, rose);
    float pulse = 0.5 + 0.5 * cos(vWPos.y * 0.65 - uTime * 1.6);
    vec3 neon = aqua * vec3(0.006, 0.73, 0.92) + rose * vec3(0.95, 0.012, 0.54);
    totalEmissiveRadiance += neon * (2.5 - 1.4 * uNight + 0.45 * pulse);
    totalEmissiveRadiance += a * (0.16 + 0.18 * uNight);
    float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    vec3 bounce = mix(vec3(0.022,0.18,0.24), vec3(0.22,0.02,0.12), vWNrm.x * 0.5 + 0.5);
    totalEmissiveRadiance += bounce * (0.17 + 0.83 * uNight) * (0.075 + rim);
    roughnessFactor = clamp(roughnessFactor * 0.94, 0.33, 0.79) * (1.0 - 0.28 * uWet);
    metalnessFactor = mix(0.14, 0.75, metalnessFactor) * (1.0 - led);
    float grain = texture(uNoise, vWPos.xz * 0.66).r;
    gSnow(diffuseColor.rgb, roughnessFactor, metalnessFactor, vWNrm.y, grain, 0.6);
  }`;

  // Interiores a través de las lunas de los dos locales. El desplazamiento
  // del fondo respecto al marco sigue la posición del observador.
  const panes = /* glsl */`
  {
    vec3 p = vLocal;
    vec3 eye = normalize(cameraPosition - vWPos);
    float light = diffuseColor.g;
    vec2 q;
    float glass;
    float tile;
    #ifdef CAFE
      bool side = abs(p.x) > 0.25 && abs(p.z) < 0.16;
      float across = side ? -p.z * sign(p.x) : p.x - 0.20 * sign(p.x);
      q = vec2(across / (side ? 0.30 : 0.14), (p.y - 0.155) / 0.16);
      q -= 0.19 * vec2(side ? -eye.z * sign(p.x) : eye.x, eye.y);
      glass = (side || p.z > 0.34 ? 1.0 : 0.0) * (1.0 - smoothstep(0.009,0.023,light));
      glass *= step(0.067,p.y) * step(p.y,0.234) * step(0.127,abs(p.x));
      tile = 2.0;
    #else
      q = vec2((p.x+0.275) / 0.31, (p.y-0.175) / 0.20) - 0.17 * eye.xy;
      glass = step(0.30,p.z) * step(-0.425,p.x) * step(p.x,-0.125) * step(0.078,p.y) * step(p.y,0.265);
      glass *= smoothstep(0.026,0.065,light) * (1.0-smoothstep(0.11,0.20,light));
      tile = 1.0;
    #endif
    vec2 uv = (clamp(q+0.5,0.015,0.985) + vec2(tile,0.0)) * vec2(0.25,0.5);
    vec3 room = texture(uInterior, uv).rgb;
    totalEmissiveRadiance += room * glass * (0.4 + 0.19*uNight) * vec3(1.0,0.81,0.58);
  }`;

  async function load() {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    // Los atlas originales son 4K. Procesar un GLB cada vez limita el pico
    // de memoria mientras se cargan también los vehículos y la Torre Capibara.
    for (const spec of Object.values(buildings)) {
      try {
        const glb = await loader.loadAsync('recursos/mas modelos/' + spec.file + ' 3d model.glb');
        const mesh = glb.scene.getObjectByProperty('isMesh', true);
        // Estos GLB tienen TANGENT de tres componentes con ceros y NaN.
        // Sin ese atributo, Three calcula la base tangente con las UV.
        mesh.geometry.deleteAttribute('tangent');
        const mat = mesh.material;
        const maps = new Set([mat.map, mat.normalMap, mat.metalnessMap, mat.roughnessMap]);
        for (const map of maps) if (map) await G.Shaders.prepareMap(map, map === mat.map ? 2048 : 1024);
        const storefront = G.Q.interiors && spec !== buildings.prisma;
        G.Shaders.patch(mat, {
          key: 'comercios', fragSurface: facade + (storefront ? panes : ''),
          defines: storefront ? (spec === buildings.gato ? { CAFE: 1 } : { TIENDA: 1 }) : {},
          vertPars: storefront ? 'varying vec3 vLocal;' : '',
          vertBegin: storefront ? 'vLocal = position;' : '',
          fragPars: storefront ? 'varying vec3 vLocal; uniform sampler2D uInterior;' : '',
          extra: storefront ? { uInterior: { value: G.Tex.interiorAtlas } } : {}
        });
        mesh.name = spec.name;
        mesh.castShadow = mesh.receiveShadow = true;
        spec.model = mesh;
      } catch (err) {
        console.warn('Se usará una fachada local para ' + spec.name, err);
      }
    }
  }

  E.preload = function (target) {
    if (target) scene = target;
    if (!loading) loading = load().catch(err => console.warn('Se usará el centro generado', err));
    return loading;
  };

  // Secciones de los GLB en centésimas de la escala del modelo. Todas sus
  // entradas dan al sur. Las cubiertas son transitables incluso desde el Aero.
  function collisions(id, x, y, z, size) {
    const u = size / 100;
    const box = (x0, x1, z0, z1, bottom, top) => W.addBox(
      x+x0*u, z+z0*u, x+x1*u, z+z1*u, bottom ? y+bottom*u : 0, y+top*u);
    if (id === 'gato') {
      box(-27.5, 27.5, -49, 39, 0, 33.5);
      box(-25, 25, 39, 43, 0, 33.5);
      box(-21, 21, 43, 46, 0, 33.5);
      box(-24, 24, -49, 43, 33.5, 37.8);
      box(-19, 19, -49, 46, 33.5, 40.6);
      box(-8, 8, 42, 49, 22, 44);
      box(5, 17, -35, -19, 40.6, 45.5);
    } else if (id === 'tienda') {
      box(-48, 48, -40, 35, 0, 28);
      box(-50, 50, -40.5, 40, 28, 40.5);
      box(-19, 19, 33, 40, 40.5, 54);
      box(-34, -18, -35, -14, 40.5, 51.5);
      box(7, 29, -35, -14, 40.5, 51.5);
      box(-41, -33, -11, 7, 40.5, 47);
    } else {
      box(-24, 24, -17, 11, 0, 12);
      box(-23, 20, 11, 16.5, 0, 12);
      box(-18, 11, 16.5, 18.6, 0, 12);
      box(-23, 22, -17, 12, 12, 80);
      box(-21, 11, 12, 17.4, 12, 80);
      box(-15.5, 12, -16, 17, 80, 92.5);
      box(12, 20.5, -16, 10, 80, 91.5);
      box(-13, 18, -10, 7, 92, 97.6);
      box(-3.5, 6.5, -12.5, 5, 92, 100);
    }
  }

  function place(id, x, z, size, main) {
    const model = buildings[id].model, mesh = model.clone();
    const y = C.CURB - size * 0.004;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    E.meshes.push(mesh);
    collisions(id, x, y, z, size);
    if (main) {
      const h = y + size * mesh.geometry.boundingBox.max.y;
      C.landmarks.push({ id, x, z, h, name: model.name, comercial: true });
    }
    const width = size * (id === 'gato' ? 0.27 : id === 'tienda' ? 0.47 : 0.22);
    const front = z + size * (id === 'gato' ? 0.47 : id === 'tienda' ? 0.36 : 0.19);
    for (const side of [-1, 1]) {
      const color = side > 0 ? pink : cyan;
      W.addLight(x+side*width*.6, 2.9, front+1.8, 12, color, 1.3);
      if (id === 'prisma') W.addLight(x+side*width, 6.1, z+4, 17, color, 1.3);
    }
  }

  function projector(x, z) {
    const bp = W.B('prop', x, z);
    K.pset(bp, steel, 0.25, 0.68);
    bp.cyl(x, 7.6, z, 1.93, 1.81, .55, 24, false, true);
    K.pset(bp, cyan, 0.26, 0.12, 3.8, 3);
    bp.cyl(x, 8.1, z, 1.65, 1.65, .12, 24, false, true);
    W.addCircle(x, z, 1.8, 7.6, 8.22);
    // El haz parte de la azotea. La proyección es luz y se atraviesa en vuelo.
    K.cone(W.B('cone', x, z), x, 8.22, z, 1.55, 7, -12, 1.85, cyan);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      uniforms: { atlas: { value: G.Tex.miau() }, uTime: G.uni.uTime, uNight: G.uni.uNight, uFogP: G.uni.uFogP },
      vertexShader: /* glsl */`
        uniform float uTime;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.y += 0.34 * sin(uTime * 1.55);
          p.z += p.x * 0.18 * sin(uTime * 0.46);
          vec4 world = modelMatrix * vec4(p,1.0);
          vDist = distance(world.xyz, cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D atlas;
        uniform float uTime;
        uniform float uNight;
        uniform vec4 uFogP;
        varying vec2 vUv;
        varying float vDist;
        void main() {
          vec2 uv = gl_FrontFacing ? vUv : vec2(1.0-vUv.x,vUv.y);
          vec4 ink = texture2D(atlas, uv);
          float lines = sin(uv.y * 610.0 - uTime * 3.0) * (1.0-smoothstep(0.001,0.005,fwidth(uv.y)));
          float sweep = smoothstep(0.91, 1.0, cos(uv.y * 4.8 - uTime * 2.0));
          float fade = (1.0-smoothstep(160.0, 340.0, vDist)) * exp(-uFogP.x*vDist);
          gl_FragColor = vec4(ink.rgb * (2.65 - 1.22*uNight + 0.33*lines + 0.86*sweep), ink.a * fade);
        }`
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), mat);
    sign.position.set(x, 16.8, z);
    sign.name = 'Proyección del Café Miau';
    scene.add(sign);
  }

  function gallery(x, z) {
    // Pasarela entre las dos alas del mercado. Un único juego de materiales
    // y geometría con el resto de la manzana, incluido el acristalamiento.
    const bp = W.B('prop', x, z), bf = W.B('fac', x, z), bs = W.B('sign', x, z);
    K.mass(bf, x-26.1, z-2.4, x+26.1, z+2.4, 10, 14.2, {
      bay: 3.25, floorH: 4.2, wall: 4, seed: .49, style: 2, glassMetal: .62,
      litBias: .35, glassTint: 4, tint: [.43,.48,.62]
    }, 5, 0);
    for (const y of [10, 14.2]) {
      K.pset(bp, steel, .35, .66);
      bp.box(x-26, y-.34, z-2.7, x+26, y+.32, z+2.7);
      for (const side of [-1,1]) {
        const d = z+side*2.78;
        K.glow(bp, x-26,y,d, x+26,y,d, .10, y===10 ? cyan : pink, 2.4, 3);
        if (y !== 10) continue;
        for (let i = -4; i < 4; i++) {
          const a = x+i*6.5;
          K.glow(bp, a,10.24,d, a+3.25,13.96,d, .12, steel, 0, 0);
          K.glow(bp, a+3.25,13.96,d, a+6.5,10.24,d, .12, steel, 0, 0);
        }
      }
    }
    W.addBox(x-26,z-2.7, x+26,z+2.7, 9.66,14.52);
    K.pset(bp, K.COL.black, .31, .47);
    bp.box(x-6.8,10.15,z+2.8, x+6.8,14.05,z+3.04);
    K.sign(bs, x,12.1,z+3.06, 12.8,3.2,0,G.Tex.signsH.find(r => r.text === 'PRISMA'),0,.28,2.2);
    for (const s of [-1, 1]) {
      const color = s > 0 ? cyan : pink, x1 = x+s*3.1;
      for (let k = 0; k < 8; k++) {
        const d = z-4+k*4;
        K.glow(bp, x1,.167,d, x1,.167,d+3.4, .036, color, 1.55, 3, k/8);
      }
      K.place('bench', x+s*4.5,C.CURB,z+8, -s*Math.PI/2);
      K.place('planter', x+s*4.5,C.CURB,z+10.1,0);
      K.place('lampDeco', x+s*4.5,C.CURB,z+5.7,0,{ col: color });
      K.place('mupi', x+s*21.2,C.CURB,z+24, -s*.34,{ ad: s > 0 ? 3 : 1 });
      W.addLight(x+s*7, 8.5, z, 17, color, 2);
    }
  }

  E.mercado = function (b, rng) {
    if (b.i !== 5 || b.j !== 3 || b.kind !== 'normal' || !Object.values(buildings).some(v => v.model)) return false;
    const x = b.cx, z = b.cz, cb = G.CityBuild;
    const lot = (x0, x1, z0, z1) => ({ x0: x+x0, x1: x+x1, z0: z+z0, z1: z+z1 });
    cb.midrise(lot(-49.5,-26, 0,47.5), 11, 4, 'neon', rng, { floors: 7, shop: true, fins: true });
    cb.midrise(lot(26,49.5, 0,47.5), 11, 4, 'neon', rng, { floors: 11, shop: true, fins: true });
    cb.tower(lot(-49.5,-26,-47.5,-4.5), 12, rng, .42, { kind: 'strips', height: 73 });
    cb.tower(lot(26,49.5,-47.5,-4.5), 6, rng, .47, { kind: 'round', height: 104 });
    cb.midrise(lot(-22,22,-47.5,-25), 4, 11, 'centro', rng, { floors: 6 });
    if (buildings.prisma.model) place('prisma', x,z-4,84,true);
    else cb.midrise(lot(-19,19,-19,10), 1, 14, 'centro', rng, { floors: 14 });
    if (buildings.gato.model) {
      place('gato', x-11,z+32,19,true);
      projector(x-11,z+35);
    } else cb.midrise(lot(-17,-6,23,41), 1, 14, 'neon', rng, { floors: 1 });
    if (buildings.tienda.model) place('tienda', x+12,z+36,15,true);
    else cb.midrise(lot(6,19,30,41), 1, 14, 'neon', rng, { floors: 1 });
    gallery(x,z+18);
    return true;
  };

  // Dos sucursales reutilizan geometría, materiales y mapas. Si otra semilla
  // deja un solar demasiado estrecho o profundo, se conserva la torre habitual.
  E.sucursal = function (b, lot, sides) {
    const west = b.i === 4 && b.j === 6 && sides === 9;
    const east = b.i === 7 && b.j === 4 && sides === 3;
    if (!(west || east) || !buildings.prisma.model || !buildings.tienda.model) return false;
    const w = lot.x1-lot.x0, d = lot.z1-lot.z0;
    if (w < 35 || d < 39 || d > 55) return false;
    const x = (lot.x0+lot.x1)/2, sign = west ? -1 : 1;
    const size = Math.min(w*1.8, (d-18)*2.47);
    place('prisma', x,lot.z0+size*.2,size,false);
    place('tienda', x+sign*(w/2-9),lot.z1-7,13,false);
    K.place('lampDeco', x-sign*6,C.CURB,lot.z1-7,0,{ col: cyan });
    K.place('bench', x-sign*8,C.CURB,lot.z1-7,0);
    return true;
  };
})();
