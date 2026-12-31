// ONECUBE — costa exterior, caminos, pasos de montaña y campiña.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, C = G.City, W = G.World, M = G.M, K = G.Kit;
  const F = G.Campo = { roads: [], shore: [], lake: [], places: [] };
  const XE = C.X1 + C.SW, ZN = C.Z0 - C.SW, step = F.step = 8;
  const { smooth, lerp, clamp, dist, hex } = M;
  const lakeX = 1575, lakeZ = -505;
  // Manzanas de transición al norte y al este de la retícula.
  function suburbDistance(x,z) {
    return Math.min(
      Math.max(-673-x,x+480,-700-z,z-ZN), Math.max(-289-x,x+133,-752-z,z-ZN),
      Math.max(XE-x,x-864,17-z,z-212), Math.max(XE-x,x-898,-205-z,z+33)
    );
  }

  // Se conserva la costa urbana entre la playa y el puerto. La costa exterior
  // encierra una isla, de modo que los extremos del mundo quedan en mar abierto.
  function curve(anchors, spacing) {
    const line = new THREE.CatmullRomCurve3(anchors.map(([x,z,y]) => new THREE.Vector3(x, y || 0, z)));
    const n = Math.ceil(line.getLength() / spacing);
    return line.getSpacedPoints(n);
  }
  F.shore = curve([
    [C.SHORE_X, ZN], [-805,-744], [-1064,-868], [-970,-1020], [-1160,-1230],
    [-1100,-1460], [-833,-1560], [-818,-1760], [-502,-1810], [-355,-1950],
    [-21,-1862], [293,-2050], [521,-1935], [699,-2000], [896,-2136],
    [1320,-1982], [1574,-2054], [1810,-1910], [1795,-1758], [2130,-1604],
    [2240,-1432], [2390,-1360], [2330,-1080], [2510,-938], [2400,-666],
    [2464,-454], [2316,-232], [2510,-24], [2420,330], [2320,447], [2240,712],
    [1856,763], [1594,1010], [1270,982], [1100,704], [934,735], [827,655], [XE,C.QUAY_Z]
  ], 23);
  // Dos cabos protegen la dársena. Entre ambos se conserva el canal del
  // carguero y las tres grúas, con un frente de atraque vertical.
  const quay = C.QUAY_Z;
  F.shore.push(...curve([
    [701,quay],[688,690],[628,754],[567,796],[481,783],[447,839],[379,871],
    [327,855],[320,788],[291,755],[224,742],[191,693],[163,quay]
  ],10), ...curve([
    [-286,quay],[-310,685],[-392,719],[-419,766],[-472,787],[-550,765],
    [-579,722],[-650,716],[-682,quay]
  ],10), {x:C.BEACH_X,z:quay}, {x:C.BEACH_X,z:C.Z1 + 18}, {x:C.SHORE_X,z:C.Z1 + 7});
  const coastRows = new Map();
  // Guardar en cada fila las aristas próximas y los cruces horizontales.
  for (let i = 0; i < F.shore.length; i++) {
    const a = F.shore[i], b = F.shore[(i + 1) % F.shore.length], dx = b.x - a.x, dz = b.z - a.z;
    const edge = { a, b, dx, dz, inv: 1 / (dx * dx + dz * dz) };
    for (let k = Math.floor((Math.min(a.z, b.z) - 140) / 32); k <= Math.floor((Math.max(a.z, b.z) + 140) / 32); k++) {
      if (!coastRows.has(k)) coastRows.set(k, []);
      coastRows.get(k).push(edge);
    }
  }
  function coastDistance(x, z) {
    let inside = false, d2 = 140 * 140;
    const near = coastRows.get(Math.floor(z / 32));
    if (!near) return -140;
    for (const {a,b,dx,dz,inv} of near) {
      if ((a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz) inside = !inside;
      if (Math.abs(x - a.x) > 140 + Math.abs(dx)) continue;
      const t = M.sat(((x - a.x) * dx + (z - a.z) * dz) * inv);
      d2 = Math.min(d2, M.dist2(x, z, a.x + dx * t, a.z + dz * t));
    }
    return Math.sqrt(d2) * (inside ? 1 : -1);
  }
  const lakeRadius = t => 1 + 0.09 * Math.sin(3 * t) + 0.06 * Math.cos(5 * t) + 0.05 * Math.sin(7 * t + 1);
  function lakeDistance(x, z) {
    const dx = (x - lakeX) / 278, dz = (z - lakeZ) / 206;
    return 220 * (Math.hypot(dx, dz) - lakeRadius(Math.atan2(dz, dx)));
  }
  for (let i = 0; i < 120; i++) {
    const t = i * M.TAU / 120, r = lakeRadius(t);
    F.lake.push({ x: lakeX + 278 * r * Math.cos(t), z: lakeZ + 206 * r * Math.sin(t) });
  }

  // Cada nudo compartido fija una rasante común en el cruce.
  const junctions = [];
  function junction(x, z, y) { const a = [x,z,y]; junctions.push(a); return a; }
  const cape = junction(-445,-900,9), pass = junction(520,-1430,49), farm = junction(-60,-1540,27);
  const east = junction(2030,-900,31), delta = junction(2090,-220,10), west = junction(1090,-300,8);
  const peak = junction(432,-1105,60), woods = junction(1195,-747,26);
  const roadCells = new Map();
  const key = (ix, iz) => ix * 1000 + iz;
  function road(name, width, controls, dirt = false) {
    const points = curve(controls, 6), r = { name, width, points, dirt };
    F.roads.push(r);
    let s = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], a = points[i - 1] || p, b = points[i + 1] || p;
      const len = dist(a.x, a.z, b.x, b.z);
      p.y = Math.max(0, p.y);
      p.rx = (b.z - a.z) / len; p.rz = (a.x - b.x) / len;
      p.s = s += dist(a.x, a.z, p.x, p.z);
      if (!i) continue;
      const dx = p.x - a.x, dz = p.z - a.z;
      const seg = { r, a, y0:a.y, y1:p.y, dx, dz, edge2:(width*.5+.4)**2, inv: 1 / (dx * dx + dz * dz) };
      const reach = 90;
      for (let ix = Math.floor((p.x - reach) / 48); ix <= Math.floor((p.x + reach) / 48); ix++) {
        for (let iz = Math.floor((p.z - reach) / 48); iz <= Math.floor((p.z + reach) / 48); iz++) {
          const k = key(ix, iz);
          if (!roadCells.has(k)) roadCells.set(k, []);
          roadCells.get(k).push(seg);
        }
      }
    }
    return r;
  }
  const highway = road('Autopista del Faro', 20, [
    [C.xs[3],ZN,0], [-357,-657,0], cape, [-506,-1220,18], [-355,-1435,23], farm,
    [245,-1490,35], pass, [838,-1530,53], [1160,-1660,59], [1430,-1655,57],
    [1620,-1560,50], [1850,-1400,44], [2010,-1150,39], east, [2000,-600,22],
    delta, [2100,140,13], [1960,430,10], [1640,565,6], [1340,490,4],
    [1045,345,2], [846,339,0], [XE,C.zs[8],0]
  ]);
  const lakeRoad = road('Autopista del Lago', 20, [
    [XE,C.zs[2],0], [838,-349,0], west, [1335,-193,7], [1610,-151,6], [1880,-198,8], delta
  ]);
  const mountain = road('Paso del Cóndor', 12, [
    [C.xs[9],ZN,0], [379,-654,0], [304,-832,21], [310,-967,42], peak, [551,-1214,64], pass
  ]);
  road('Cornisa de los Pinos', 11, [
    west, [1115,-486,13], woods, [1405,-902,31], [1750,-882,22], east
  ]);
  road('Ruta de los Valles', 11, [
    peak, [632,-1016,72], [842,-1096,62], [985,-970,44], woods
  ]);
  road('Ruta de Cabo Aguja', 11, [
    cape, [-640,-946,15], [-765,-1110,12], [-795,-1310,15], [-560,-1573,22], [-320,-1640,30], farm
  ]);

  // Las explanadas se tallan antes de triangular. La misma cota se usa en
  // cimientos, cultivos, entradas de grava y colisiones.
  const estates = [
    { name:'Rancho Las Brisas', x:-658, z:-1240, y:16, entry:[-800,-1238,14], yaw:-Math.PI/2 },
    { name:'Los Olivos', x:905, z:-1200, y:60, entry:[842,-1096,62], yaw:0, village:true },
    { name:'Finca El Trigal', x:1480, z:-1040, y:31, entry:[1405,-902,31], yaw:0 },
    { name:'San Marcos', x:1775, z:415, y:8, entry:[1640,565,6], yaw:0, village:true },
    { name:'Rancho del Valle', x:1310, z:292, y:6, entry:[1340,490,4], yaw:0 },
    { name:'Las Terrazas', x:1650, z:-14, y:5, entry:[1610,-151,6], yaw:Math.PI }
  ];
  for (const e of estates) {
    const sx = Math.sin(e.yaw), sz = Math.cos(e.yaw);
    road('Camino a ' + e.name, 7, [e.entry, [e.x + sx * 56,e.z + sz * 56,e.y], [e.x,e.z,e.y]], true);
    F.places.push({ name:e.name, kind:e.village ? 'village' : 'ranch', x:e.x, z:e.z });
  }
  const landing = {x:1575,z:-279,y:1};
  road('Bajada del Embarcadero', 8, [[1575,-152,6], [1566,-221,3.2], [landing.x,landing.z,landing.y]], true);
  const overlook = [144,-755,61];
  road('Camino del Mirador', 8, [[304,-832,21], [252,-888,33], [198,-883,43], [160,-825,53], overlook], true);
  F.places.push({ name:'Mirador del Sol', kind:'view', x:overlook[0], z:overlook[1] });
  F.places.push({ name:'Laguna Esmeralda', kind:'lake', x:landing.x, z:landing.z });

  // Las nuevas avenidas serpentean entre el relieve y el centro. Comparten
  // la rasante con la carretera de montaña, las autovías y sus bifurcaciones.
  // Los extremos en la ronda corresponden a las aperturas de CityStreet.
  C.portExits = [];
  function avenue(name, points, width = 11) {
    const r = road(name,width,points);
    r.urban = true;
    for (const [x,z] of [points[0],points.at(-1)]) {
      const side = x === XE ? 'east' : z === ZN ? 'north' : null;
      if (side) C.exits[side].push({center:side === 'east' ? z : x,half:width/2});
      if (z === quay) C.portExits.push(x);
    }
  }
  const palms = junction(-570,-760,4);
  avenue('Costanera de Aguja',[
    [C.xs[0],ZN,0],[-697,-609,0],[-706,-679,1.5],[-684,-746,4],
    [-639,-768,4],palms,[-526,-780,5],[-495,-842,8],cape
  ]);
  avenue('Avenida del Arrecife',[
    [C.xs[2],ZN,0],[-470,-610,0],[-452,-672,.5],[-498,-718,2],palms
  ]);
  avenue('Sendero del Alba',[
    [C.xs[5],ZN,0],[-115,-598,0],[-118,-651,.2],[-83,-699,2],
    [-33,-702,2.5],[24,-666,2],[107,-652,1.1],[191,-669,2],[278,-644,.4],[379,-654,0]
  ]);
  const sky = junction(586,-691,6), prom = junction(880,-583,9), deltaPark = junction(989,-30,7);
  avenue('Bulevar de la Sierra',[
    [C.xs[10],ZN,0],[493,-609,0],[515,-656,2.2],sky,[710,-660,7.5],
    [833,-642,10],prom,[900,-522,9],[964,-453,6],[981,-390,5],[954,-332,3.8]
  ],13);
  avenue('Camino de los Cipresales',[
    [C.xs[11],ZN,0],[609,-601,0],[608,-640,1.7],sky
  ]);
  avenue('Paseo de Altamar',[
    [XE,C.zs[1],0],[770,-463,0],[816,-480,2.2],[863,-535,6],prom,
    [957,-614,13],[1046,-610,15],[1139,-603,18.5]
  ]);
  avenue('Vía del Parque',[
    [XE,C.zs[3],0],[769,-239,0],[875,-260,2.5],[944,-233,5],
    [987,-132,7.5],deltaPark,[1024,66,8],[981,189,6.5],
    [931,233,3.5],[841,254,.5],[772,230,0],[XE,C.zs[7],0]
  ],13);
  avenue('Alameda del Río',[
    [XE,C.zs[5],0],[775,-5,0],[854,11,.5],[928,4,4],deltaPark
  ]);
  avenue('Camino del Bosque',[
    deltaPark,[1060,-48,9],[1134,-97,9],[1154,-195,8.5],west
  ]);
  const marina = junction(966,504,5);
  avenue('Paseo de las Dunas',[
    [XE,C.zs[9],0],[772,453,0],[865,424,2.8],[926,441,4],marina,
    [940,578,4],[847,601,2],[792,571,0],[XE,C.zs[10],0]
  ]);
  avenue('Vía de la Bahía',[marina,[1045,515,5],[1115,479,4],[1176,405,2.8]]);
  avenue('Punta Coral',[
    [357,quay,.15],[357,670,.15],[379,721,2.5],[418,742,3.5],[508,723,3.4],
    [575,732,2.4],[646,699,1],[669,665,.15],[669,quay,.15]
  ]);
  avenue('Punta Bruma',[
    [-657,quay,.15],[-657,663,.15],[-594,683,1],[-521,709,3],
    [-461,742,3],[-423,706,1.6],[-475,664,.15],[-475,quay,.15]
  ]);
  for (const exits of Object.values(C.exits)) exits.sort((a,b) => a.center-b.center);

  // La consulta reutiliza un único resultado. El coste de encontrar la calzada
  // depende de los tramos de la celda, no de la longitud de toda la red.
  const nearest = {};
  function roadAt(x, z) {
    const list = roadCells.get(key(Math.floor(x / 48), Math.floor(z / 48)));
    nearest.road = null; nearest.d = Infinity; nearest.paved = false;
    if (list) {
      let best = 84 * 84;
      for (const seg of list) {
        const {a,y0,y1,dx,dz,inv} = seg;
        const t = M.sat(((x - a.x) * dx + (z - a.z) * dz) * inv);
        const d2 = M.dist2(x, z, a.x + dx * t, a.z + dz * t);
        // En un cruce, la vía más cercana puede ser más estrecha que la que pisamos.
        if (d2 < seg.edge2) nearest.paved = true;
        if (d2 >= best) continue;
        best = d2;
        nearest.y = lerp(y0, y1, t); nearest.road = seg.r;
      }
      if (nearest.road) nearest.d = Math.sqrt(best) - nearest.road.width * 0.5;
    }
    return nearest;
  }
  F.onRoad = (x, z) => roadAt(x, z).paved || !!G.Periferia?.onRoad?.(x,z)
    || (z >= C.Z1 && z <= quay && C.portExits.some(u => Math.abs(u-x) <= 5.5));
  F.streetAt = (x, z) => {
    if (z > C.Z1 && z < quay && C.portExits.some(u => Math.abs(u-x) <= 5.5)) z = quay;
    const p = roadAt(x,z);
    return p.d < 6 ? p.road.name : (G.Periferia?.streetAt?.(x,z) || '');
  };
  F.districtAt = (x, z) => {
    if (suburbDistance(x,z) <= 0) return 'lomas';
    const r = roadAt(x,z);
    if (r.road?.urban && r.d < 46) return z >= quay ? 'puerto' : 'lomas';
    if (x < -530) return 'riscos';
    if (x > 1140 && x < 1960 && z < -135 && z > -850) return 'lago';
    return z < -600 && x > -300 && x < 1250 || z < -1640 || x > 2160 ? 'sierra' : 'valle';
  };

  const peaks = [
    [0,-980,215,290,115], [235,-1190,174,220,99], [782,-838,313,205,137],
    [1126,-1305,234,254,120], [515,-1764,362,160,143], [883,-1870,235,162,237],
    [1427,-1820,300,155,152], [1644,-1270,261,264,124], [2198,-1150,141,371,173],
    [2192,-504,116,207,93], [2257,206,150,261,144], [1520,725,260,184,70],
    [-178,-1795,250,127,75], [-782,-1442,143,145,75], [169,-746,94,103,20]
  ];
  function upland(x, z) {
    const n = M.fbm2(x / 190, z / 190, 4, 46), detail = M.fbm2(x / 75, z / 75, 3, 41);
    const u = x + 65 * (detail - 0.45), v = z + 70 * (n - 0.45);
    let summit = 0;
    for (const [cx,cz,rx,rz,h] of peaks) {
      const dx = (u - cx) / rx, dz = (v - cz) / rz, d2 = dx * dx + dz * dz;
      if (d2 < 2.56) summit += h * (1 - Math.sqrt(d2) / 1.6) ** 1.5;
    }
    const ridge = 1 - Math.abs(2 * detail - 1);
    return 3 + n * 22 + detail * 3 + summit * (0.67 + 0.43 * ridge);
  }
  F.height = function (x, z) {
    const suburb = suburbDistance(x,z);
    if (suburb <= 0) return C.CURB;
    const coast = coastDistance(x,z);
    if (coast < -30) return -6;
    const lake = lakeDistance(x,z), edge = Math.min(coast, lake);
    let h = -1 + Math.max(-5, edge * 0.085);
    if (edge > 0) {
      const cliff = smooth(-1680, -1950, z) + smooth(2100, 2350, x);
      h = lerp(h, upland(x,z), smooth(9, 128 - 92 * M.sat(cliff), edge));
    }
    const cape = z > quay && x < XE;
    const outside = cape ? z - quay : Math.max(x - XE, ZN - z);
    if (suburb < 75) h = lerp(C.CURB,h,smooth(0,75,suburb));
    if (outside < 150) {
      const base = cape ? C.CURB : C.naturalY(Math.min(x,XE), Math.max(z,ZN));
      h = lerp(h, base, (1 - smooth(0,150,outside)) * (cape ? smooth(0,26,edge) : 1));
    }
    if (edge < 0) return h;
    for (const e of estates) {
      const d = Math.max(Math.abs(x - e.x), Math.abs(z - e.z));
      if (d < 108) h = lerp(e.y, h, smooth(54,108,d));
    }
    const beach = Math.max(Math.abs(x - landing.x) * .72, Math.abs(z - landing.z));
    if (beach < 53) h = lerp(landing.y,h,smooth(23,53,beach));
    const outlook = dist(x,z,overlook[0],overlook[1]);
    if (outlook < 72) h = lerp(overlook[2], h, smooth(25,72,outlook));
    const r = roadAt(x,z);
    if (r.d < 74) {
      let y = r.y;
      for (const [cx,cz,cy] of junctions) {
        const d2 = M.dist2(x,z,cx,cz);
        if (d2 < 75 * 75) y = lerp(cy,y,smooth(24,75,Math.sqrt(d2)));
      }
      h = lerp(h, y, (1 - smooth(r.road.urban ? 25 : 13,74,r.d)) * (cape ? smooth(0,14,edge) : 1));
    }
    if (lake < 22) h = lerp(C.SEA + lake*.085,h,smooth(0,22,lake));
    return h;
  };
  // Tres retículas. Se renderizan por trozos para que la
  // costa opuesta no entre en el coste de cada vista ni de cada reflejo.
  const sand = hex(0xc5ad7b), grass = hex(0x597637), scrub = hex(0x98884d), rock = hex(0x716c64);
  const soil = hex(0x846c4a), shale = hex(0x4a4a48), snow = hex(0xe5e5df);
  const mix = (a,b,t) => [lerp(a[0],b[0],t), lerp(a[1],b[1],t), lerp(a[2],b[2],t)];
  function tint(x,z,h,slope) {
    if (h < -1.4) return soil;
    const n = M.fbm2(x / 106,z / 106,3,72), g = M.noise2(x / 21,z / 21,55);
    let c = mix(grass,scrub,smooth(.31,.59,n + g * .13 - .05));
    c = mix(c,mix(shale,rock,g),smooth(.04,.34,slope + .08 * g));
    const r = roadAt(x,z);
    if (r.road?.urban) c = mix(c,grass,(1-smooth(9,65,r.d))*(1-smooth(.05,.18,slope))*.65);
    c = mix(c,soil,1 - smooth(0,6,r.d));
    if (h < 1.6 && (x < -718 || lakeDistance(x,z) < 25 || coastDistance(x,z) < 25)) c = mix(sand,c,smooth(-.1,1.6,h));
    if (h > 158) c = mix(c,snow,smooth(168,218,h + g * 21) * (1 - smooth(.04,.39,slope)));
    return c;
  }
  // Entre dos caminos a cotas distintas el cambio de eje más cercano puede
  // producir un escalón. Suavizar solo el talud, fijando vías y explanadas.
  // Las mismas alturas alimentan la malla, sus normales y el contacto físico.
  function smoothSlopes(positions,stride) {
    const row = 3*stride, cells = [];
    for (let k = row+4; k < positions.length-row-3; k += 3) {
      const x = positions[k-1], z = positions[k+1];
      if (z < -944 || z > -589 || x < -335 || x > 1070 || suburbDistance(x,z) <= 5 ||
          dist(x,z,overlook[0],overlook[1]) < 24 || roadAt(x,z).d < 11) continue;
      cells.push(k);
    }
    const next = new Float32Array(cells.length);
    for (let pass = 0; pass < 23; pass++) {
      for (let i = 0; i < cells.length; i++) {
        const k = cells[i];
        next[i] = .2*(positions[k]+positions[k-row]+positions[k+row]+positions[k-3]+positions[k+3]);
      }
      for (let i = 0; i < cells.length; i++) positions[cells[i]] = next[i];
    }
  }
  function buildGrid(group,x0,z0,nx,nz) {
    const stride = nx + 1, positions = new Float32Array((nz + 1) * stride * 3);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * step, z = z0 + j * step, k = (j * stride + i) * 3;
        positions[k] = x;
        positions[k+1] = z === quay && coastDistance(x,z) <= 0 ? -3 : C.naturalY(x,z);
        positions[k+2] = z;
    }
    if (z0 < ZN) smoothSlopes(positions,stride);
    C.hillGrids.push({x0,z0,nx,nz,dx:step,dz:step,base:0,positions});
    const side = 60;
    for (let y0 = 0; y0 < nz; y0 += side) for (let u0 = 0; u0 < nx; u0 += side) {
      const b = new G.Geo.Builder({color:3}, (side+1)**2);
      const numX = Math.min(nx-u0,side), numZ = Math.min(nz-y0,side);
      let dry = false;
      for (let j = 0; j <= numZ; j++) for (let i = 0; i <= numX; i++) {
        const k = ((j+y0)*stride + i + u0)*3;
        const x = positions[k], h = positions[k+1], z = positions[k+2];
        const gx = (positions[k+1+(i+u0<nx?3:0)] - positions[k+1-(i+u0?3:0)]) / (2*step);
        const gz = (positions[k+1+(j+y0<nz?stride*3:0)] - positions[k+1-(j+y0?stride*3:0)]) / (2*step);
        const up = 1 / Math.hypot(gx,1,gz), color = tint(x,z,h,1-up);
        b.set('color',color[0],color[1],color[2]);
        const d = b.v(x,h,z,-gx*up,up,-gz*up);
        if (h > C.SEA - .6) dry = true;
        if (!i || !j) continue;
        const a = d-numX-2;
        b.tri(a,d-1,a+1); b.tri(a+1,d-1,d);
      }
      if (!dry) continue;
      const mesh = new THREE.Mesh(b.toGeometry(), G.Shaders.mats.terrain);
      mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
      mesh.name = 'sierra_' + x0 + '_' + u0 + '_' + y0;
      group.add(mesh);
    }
  }

  // Proyecta cada franja de carretera sobre los dos triángulos de cada celda.
  // Recortar también por la diagonal impide que el asfalto atraviese el suelo.
  function clip(poly, a, b, c) {
    const out = [];
    let p = poly[poly.length - 1], dp = a * p.x + b * p.z - c;
    for (const q of poly) {
      const dq = a * q.x + b * q.z - c;
      if ((dp < 0) !== (dq < 0)) {
        const t = dp / (dp-dq);
        out.push({x:lerp(p.x,q.x,t), z:lerp(p.z,q.z,t)});
      }
      if (dq >= 0) out.push(q);
      p = q; dp = dq;
    }
    return out;
  }
  function patch(b, poly, lift) {
    let left = Infinity, right = -Infinity, back = Infinity, front = -Infinity;
    for (const p of poly) {
      left = Math.min(p.x,left); right = Math.max(p.x,right);
      back = Math.min(p.z,back); front = Math.max(p.z,front);
    }
    const fan = points => {
      if (points.length < 3) return;
      const start = b.n;
      for (const p of points) b.v(p.x, C.groundY(p.x,p.z)+lift, p.z, 0,1,0);
      for (let i = start + 2; i < b.n; i++) b.tri(start,i-1,i);
    };
    for (let x = XE + step * Math.floor((left-XE)/step); x < right; x += step) {
      const l = clip(poly,1,0,x);
      if (l.length < 3) continue;
      const strip = clip(l,-1,0,-x-step);
      if (strip.length < 3) continue;
      const origin = back >= quay - 5 && right < XE ? quay : ZN;
      for (let z = origin + step * Math.floor((back-origin)/step); z < front; z += step) {
        const u = clip(strip,0,1,z);
        if (u.length < 3) continue;
        const cell = clip(u,0,-1,-z-step);
        if (cell.length < 3) continue;
        fan(clip(cell,-1,-1,-x-z-step));
        fan(clip(cell,1,1,x+z+step));
      }
    }
  }
  const at = (p,d) => ({ x:p.x + d*p.rx, z:p.z + d*p.rz });
  const band = (a,b,w0,w1) => [at(a,w0),at(b,w0),at(b,w1),at(a,w1)];
  const opening = (p,r,pad) => junctions.some(([x,z]) => M.dist2(p.x,p.z,x,z) < (r.width/2+pad)**2)
    || F.roads.some(q => q !== r && [q.points[0],q.points[q.points.length-1]].some(a => M.dist2(p.x,p.z,a.x,a.z) < (q.width/2+pad)**2));
  function pavement(r) {
    const ps = r.points, half = r.width/2, major = r.width > 15;
    const [wu,wv] = G.Tex.decalWhiteUV;
    for (let i = 1; i < ps.length; i++) {
      const a = ps[i-1], b = ps[i];
      const bg = W.B('gnd',a.x,a.z);
      if (r.urban) {
        bg.set('aSurf',2,.94,.91,.55);
        patch(bg,band(a,b,-half-2.35,half+2.35),.011);
      }
      bg.set('aSurf',r.dirt ? 6 : (major ? 0 : 1), major ? 1 : .95, r.dirt ? .5 : 1, .6);
      patch(bg,band(a,b,-half,half),r.dirt ? .008 : r.urban ? .016 : .018);
      if (r.dirt || opening(a,r,5)) continue;
      const bd = W.B('dec',a.x,a.z);
      bd.set('uv',wu,wv); bd.set('aDec',.25,.46);
      const line = (off,width) => patch(bd,band(a,b,off-width/2,off+width/2),.031);
      bd.set('color',.86,.59,.09,1);
      if (major) { line(.18,.14); line(-.18,.14); }
      else if (!r.urban || i%2) line(0,.15);
      bd.set('color',.88,.87,.81,1);
      for (const s of [-1,1]) {
        line(s*(half-(major ? 2.1 : r.urban ? .43 : 1.2)),.15);
        if (major && i%3 === 0) line(s*4.04,.14);
      }
      // Las bandas cortas marcan los giros de las rondas y los enlaces
      // rápidos. Se interrumpen donde cruza otra calle.
      if (r.urban || (major && i%3 === 1)) {
        const s = r.urban ? 1 : -1;
        const p = at(a,s*(half-.05)), q = at(b,s*(half-.05));
        const x = lerp(p.x,q.x,.78), z = lerp(p.z,q.z,.78);
        K.glow(W.B('prop',p.x,p.z),p.x,C.groundY(p.x,p.z),p.z,
          x,C.groundY(x,z),z,.05,r.urban ? cyan : amber,2.2,1);
      }
    }
  }
  const col = K.COL, paint = K.pset;
  const cyan = hex(0x1ef1ff), amber = hex(0xffac42);
  function barriers(r) {
    const ps = r.points, half = r.width/2;
    for (const s of [-1,1]) for (let i = 1; i < ps.length; i++) {
      const a = ps[i-1], b = ps[i];
      if (i < 4 || i > ps.length-4 || opening(a,r,13)) continue;
      const p = at(a,s*(half+.65)), q = at(b,s*(half+.65));
      const y = C.groundY(p.x,p.z), h = C.groundY(q.x,q.z);
      const far = at(a,s*(half+35));
      const guard = h > 23 && C.groundY(far.x,far.z) < y-3;
      if (!guard && i%8) continue;
      const bp = W.B('prop',p.x,p.z);
      if (guard) {
        const len = dist(p.x,p.z,q.x,q.z), yaw = Math.atan2(q.x-p.x,q.z-p.z);
        paint(bp,col.grey,.45,.7);
        bp.boxF((p.x+q.x)/2,(y+h)/2+.68,(p.z+q.z)/2,.055*Math.cos(yaw),0,-.055*Math.sin(yaw),0,.145,0,(q.x-p.x)/2,(h-y)/2,(q.z-p.z)/2);
        W.addOBox((p.x+q.x)/2,(p.z+q.z)/2,.08,len/2,yaw,Math.min(y,h)-.03,Math.max(y,h)+.8,2);
      }
      paint(bp,guard ? col.steel : col.white,.55,.2);
      bp.box(p.x-.065,y-.1,p.z-.065,p.x+.065,y+.93,p.z+.065,55);
      paint(bp,s > 0 ? amber : cyan,.5,0,2.5,1);
      bp.box(p.x-.075,y+.79,p.z-.075,p.x+.075,y+.9,p.z+.075,51);
    }
  }

  // Casas agrícolas con fachada en +Z local. También se giran los apoyos y
  // los colisionadores, de modo que el acceso siempre mire al patio.
  const tints = [0xf3ddb2,0xcfd8ca,0xe5af80,0xe9e2d2,0xb8cdcc,0xdfca91].map(hex);
  const tiles = [0xa44e37,0x5c7066,0x85412a,0x6a5861,0x42576a,0x9b4932].map(hex);
  const trim = hex(0xf2e7d1), plank = hex(0x704933), zinc = hex(0x9da5a2);
  function roof(b,x,y,z,w,d,rise,tile) {
    for (const s of [-1,1]) {
      paint(b,tile,.68,.08);
      b.boxF(x+s*w/2,y+rise/2,z,s*w/2,-rise/2,0,0,.11,0,0,0,d);
      paint(b,trim,.72);
      for (const f of [-1,1]) b.boxF(x+s*w/2,y+rise/2-.12,z+f*d,s*w/2,-rise/2,0,0,.105,0,0,0,.08);
      paint(b,tile.map(v=>v*.8),.6,.1);
      for (let i = z-d+.26; i < z+d; i += .85)
        b.boxF(x+s*w/2,y+rise/2+.11,i,s*w/2,-rise/2,0,0,.035,0,0,0,.04,55);
    }
    b.cylP(x,y+rise+.08,z-d,x,y+rise+.08,z+d,.13,.13,6,true);
  }
  function cottage(x,z,yaw,style,barn = false) {
    const y = C.groundY(x,z), b = W.B('prop',x,z), w = barn ? 6.7 : 5.1 + (style%3)*.6;
    const d = barn ? 8.8 : 4.55, h = barn ? 5.15 : 3.65, rise = barn ? 3.8 : 1.85;
    const wood = barn ? hex(style%2 ? 0x823229 : 0x9a4735) : tints[style];
    const tile = barn ? zinc : tiles[style];
    b.setM(G.Geo.mat(x,y,z,yaw));
    paint(b,col.grey,.92);
    b.box(-w-.16,-1,-d-.16,w+.16,.42,d+.16,55);
    paint(b,wood,.91);
    b.box(-w,.42,-d,w,h,d,51);
    b.triP(-w,h,d,w,h,d,0,h+rise,d);
    b.triP(w,h,-d,-w,h,-d,0,h+rise,-d);
    roof(b,0,h,0,w+.52,d+.54,rise+.16,tile);
    paint(b,trim,.76);
    for (const s of [-1,1]) {
      for (const f of [-1,1]) b.box(s*w-.11,.36,f*d-.12,s*w+.11,h,f*d+.12,51);
      b.box(s*w-.15,h-.14,-d-.44,s*w+.15,h+.08,d+.44,55);
    }
    const glass = hex(0x25353c);
    function windowAt(cx,cy,cz,side) {
      const normal = side ? Math.sign(cx) : Math.sign(cz);
      function frame(off,dy,u,v,dep) {
        const xx = cx + (side ? normal*dep : off), zz = cz + (side ? off : normal*dep);
        const wx = side ? .035 : u, wz = side ? u : .035;
        b.box(xx-wx,cy+dy-v,zz-wz,xx+wx,cy+dy+v,zz+wz);
      }
      paint(b,trim,.8); frame(0,0,.91,.85,.03); frame(0,-.84,1,.07,.1);
      paint(b,glass,.27,.18,.6+(style%3)*.55,1); frame(0,0,.81,.76,.09);
      paint(b,trim,.7); frame(0,0,.035,.78,.135); frame(0,.19,.83,.035,.135);
      if (!barn && !side) {
        paint(b,tile,.82);
        for (const sign of [-1,1]) frame(sign*1.15,0,.21,.82,.06);
      }
    }
    for (const s of [-1,1]) {
      windowAt(s*w,2.12,-d*.48,true); windowAt(s*w,2.12,d*.48,true);
      windowAt(s*w*.52,2.12,-d,false);
    }
    if (barn) {
      paint(b,wood.map(v=>v*.67),.86);
      for (let t = -.95*d; t < d; t += 1.4) for (const s of [-1,1]) b.box(s*w-.06,.42,t-.045,s*w+.06,h,t+.045,51);
      paint(b,plank,.84); b.box(-3,0,d,3,h-.24,d+.15,55);
      paint(b,trim,.7);
      for (const s of [-1,1]) {
        const cx = s*1.5;
        b.box(cx*2-.1,.1,d+.1,cx*2+.1,h-.2,d+.22);
        for (const u of [-1,1]) b.boxF(cx,h*.47,d+.22,1.43,u*2.18,0,0,.13,0,0,0,.05);
      }
      b.box(-.08,.08,d+.12,.08,h-.1,d+.24);
      b.box(-3.2,h-.31,d+.1,3.2,h-.12,d+.22);
      windowAt(0,h+1.14,d,false);
    } else {
      for (const s of [-1,1]) windowAt(s*w*.59,2.02,d,false);
      paint(b,plank,.74); b.box(-.81,.24,d,.81,2.83,d+.12);
      paint(b,glass,.25,.2,1.25,1); b.box(-.54,1.58,d+.12,.54,2.59,d+.14);
      paint(b,col.conc,.92);
      b.box(-w+.45,-.24,d,w-.45,.25,d+1.92,55);
      b.box(-1.27,-.21,d+1.92,1.27,.13,d+2.36,55);
      paint(b,trim,.76);
      for (const s of [-1,1]) {
        b.box(s*(w-.75)-.09,.22,d+1.52,s*(w-.75)+.09,3.24,d+1.7);
        const along = s*(w-.75), dz = d+1.61;
        W.addCircle(x+Math.cos(yaw)*along+Math.sin(yaw)*dz,z-Math.sin(yaw)*along+Math.cos(yaw)*dz,.115,y,y+3.2,2);
      }
      paint(b,tile,.81);
      b.boxF(0,3.31,d+.99,w-.15,0,0,0,.12,0,0,-.19,1.1);
      paint(b,hex(0x945f4b),.89); b.box(w*.48,h-1,-2.1,w*.48+.7,h+2.05,-1.25);
      paint(b,col.dark,.7); b.box(w*.48-.09,h+2,-2.19,w*.48+.79,h+2.2,-1.16);
      const step = (v,hw,hd,h) => W.addOBox(x+Math.sin(yaw)*v,z+Math.cos(yaw)*v,hw,hd,yaw,y-.1,y+h);
      step(d+.96,w-.45,.96,.25);
      step(d+2.14,1.27,.22,.13);
      W.addLight(x+Math.sin(yaw)*(d+1.5),y+2.65,z+Math.cos(yaw)*(d+1.5),9,col.warm,.7);
    }
    b.setM(null);
    W.addOBox(x,z,w+.08,d+.08,yaw,y-1,y+h+.1);
  }
  function silo(x,z) {
    const b = W.B('prop',x,z), y = C.groundY(x,z);
    paint(b,zinc,.48,.58);
    b.cyl(x,y-.45,z,3.15,3.15,11.1,16,false,false);
    paint(b,col.grey,.45,.78);
    for (let k = 1; k <= 10; k++) b.cyl(x,y+k,z,3.2,3.2,.08,16,false,false);
    paint(b,col.steel,.52,.65);
    b.cyl(x,y+10.6,z,3.54,.46,2.26,16,false,true);
    b.cyl(x,y+12.83,z,.32,.32,1,10,true,true);
    for (const t of [-.4,.4]) b.box(x+t-.045,y,z+3.2,x+t+.045,y+10.8,z+3.3);
    for (let k = .3; k < 10.8; k += .4) b.box(x-.44,y+k,z+3.22,x+.44,y+k+.05,z+3.27);
    W.addCircle(x,z,3.2,y-.45,y+11.6);
  }

  function fence(a,b) {
    const n = Math.ceil(dist(a.x,a.z,b.x,b.z)/3.8), yaw = Math.atan2(b.x-a.x,b.z-a.z);
    const dx = (b.x-a.x)/n, dz = (b.z-a.z)/n;
    for (let i = 0; i <= n; i++) {
      const x = a.x + dx*i, z = a.z + dz*i, y = C.groundY(x,z), bp = W.B('prop',x,z);
      paint(bp,plank,.88); bp.box(x-.086,y-.12,z-.086,x+.086,y+1.35,z+.086,55);
      if (i === n) continue;
      const h = C.groundY(x+dx,z+dz);
      paint(bp,hex(0xc4ab84),.76);
      for (const t of [.54,1.13]) bp.boxF(x+dx*.5,(y+h)*.5+t,z+dz*.5,
        .046*Math.cos(yaw),0,-.046*Math.sin(yaw),0,.073,0,dx*.5,(h-y)*.5,dz*.5);
      W.addOBox(x+dx*.5,z+dz*.5,.09,Math.hypot(dx,dz)*.5,yaw,Math.min(h,y),Math.max(h,y)+1.28,2);
    }
  }
  function park(p,yaw) {
    C.parkSpots.push({x:p.x,z:p.z,yaw,lot:true,d:F.districtAt(p.x,p.z)});
  }


  function buildEstate(e,index,rng) {
    const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
    const pt = (u,v) => ({x:e.x+c*u+s*v,z:e.z-s*u+c*v});
    function house(u,v,angle,style,barn) {
      const p = pt(u,v);
      cottage(p.x,p.z,e.yaw+angle,(style+index)%6,barn);
    }
    const field = (x0,z0,x1,z1,layer,color) => {
      const b = W.B('gnd',e.x,e.z);
      b.set('aSurf',layer,color,.6,.81);
      patch(b,[pt(x0,z0),pt(x0,z1),pt(x1,z1),pt(x1,z0)],.016);
    };
    field(-17,-8,17,9,6,.9);
    if (e.village) {
      field(-6,-29,6,38,6,1);
      for (const sign of [-1,1]) for (let k = -1; k <= 1; k++) {
        house(sign*27,k*25,-sign*Math.PI/2,k+2+(sign===1 ? 2 : 0));
        const tree = pt(sign*17,k*25+9), lamp = pt(sign*8,k*25-5);
        K.tree('broad',tree.x,C.groundY(tree.x,tree.z),tree.z,rng.range(.85,1.2),rng.int(0,1e5));
        K.place('lampDeco',lamp.x,C.groundY(lamp.x,lamp.z),lamp.z,0);
        field(sign === 1 ? 6 : -19,k*25-2,sign === 1 ? 19 : -6,k*25+2,6,.98);
      }
      house(0,-32,0,4);
      const tower = pt(6.9,-31), t = W.B('prop',tower.x,tower.z), ty = C.groundY(tower.x,tower.z);
      paint(t,trim,.87); t.box(tower.x-2,ty-.45,tower.z-2,tower.x+2,ty+10,tower.z+2);
      paint(t,tiles[2],.7); t.cyl(tower.x,ty+10,tower.z,3.34,.15,5,8,true,true);
      paint(t,col.dark,.81); t.box(tower.x-.8,ty+7,tower.z-2.04,tower.x+.8,ty+9.3,tower.z+2.04);
      W.addBox(tower.x-2,tower.z-2,tower.x+2,tower.z+2,ty-.4,ty+10);
    } else {
      house(-24,-19,0,0);
      house(21,-23,0,1,true);
      // Dos ramales de distinta anchura hasta el zaguán y las puertas del granero.
      const paths = W.B('gnd',e.x,e.z);
      paths.set('aSurf',6,1.07,.8,.67);
      patch(paths,[pt(-25.3,-12.7),pt(-16.9,-5),pt(-13.2,-5),pt(-22.7,-12.7)],.013);
      patch(paths,[pt(17.6,-14.1),pt(8.6,-6),pt(16.9,-6),pt(24.4,-14.1)],.013);
      for (const [u,v,kind,scale] of [[-40,-23,'broad',1.42],[-33,-8,'broad',.92],
        [-14,-26,'cypress',1.26],[-11,-26,'cypress',1.07],[-8,-26,'cypress',.94],
        [39,-14,'broad',1.18],[-30,-12,'bush',.85],[-28,-12,'bush',.78],[-19,-12,'bush',.89]]) {
        const a = pt(u,v);
        K.tree(kind,a.x,C.groundY(a.x,a.z),a.z,scale,G.SEED+index*543+u*157+v);
      }
      for (const [u,v,kind] of [[-30,-10,'bench'],[-17,-10,'lampDeco'],[9,46,'mailbox'],[-9,46,'lampDeco']]) {
        const a = pt(u,v);
        K.place(kind,a.x,C.groundY(a.x,a.z),a.z,e.yaw);
      }
      const tower = pt(34,-26);
      silo(tower.x,tower.z);
      const orchard = index === 0 || index === 5;
      for (const side of [-1,1]) {
        const start = side < 0 ? -45 : 16;
        field(start,9,start+29,42,6,.79);
        if (orchard && side < 0) {
          for (let u = 3; u <= 27; u += 6) for (let v = 12; v < 41; v += 6) {
            const q = pt(u+start,v);
            K.tree('broad',q.x,C.groundY(q.x,q.z)-.05,q.z,rng.range(.55,.78),rng.int(0,1e5));
          }
        } else {
          const b = W.B('prop',e.x,e.z);
          for (let u = 1; u < 29; u += 1.35) {
            const q = pt(start+u,25.5), y = C.groundY(q.x,q.z);
            const leaf = side > 0 && index !== 2 ? 0x718239 : 0xc5a34e;
            paint(b,hex(leaf).map(v=>v*rng.range(.85,1.1)),.92);
            b.obox(q.x,y+.17,q.z,.45,.23,15.8,e.yaw,55);
            for (let v = 11; v < 42; v += 3) {
              const p = pt(start+u,v);
              K.grass(p.x,C.groundY(p.x,p.z)+.29,p.z,.52,rng.int(0,1e5),[1,.91,.48]);
            }
          }
        }
      }
      const b = W.B('prop',e.x,e.z);
      for (const [u,v] of [[27,-9],[27,-5],[32,-7],[35,-4]]) {
        const a = pt(u,v), y = C.groundY(a.x,a.z);
        paint(b,hex(0xc9a455),.93); b.cyl(a.x,y-.09,a.z,1.48,1.45,1.77,13,false,true);
        paint(b,plank,.9); b.cyl(a.x,y+.74,a.z,1.51,1.51,.08,13,false,false);
        W.addCircle(a.x,a.z,1.44,y,y+1.65);
      }
    }
    for (const sign of [-1,1]) {
      fence(pt(sign*48,46),pt(sign*48,-44));
      fence(pt(sign*48,46),pt(sign*11,46));
      for (let i = 0; i < 3; i++) park(pt(sign*12,3.6*i-4),e.yaw+sign*Math.PI/2);
    }
    fence(pt(-48,-44),pt(48,-44));
  }


  const dock = F.dock = { x:1575, z0:-354, z1:-312, y:.63 };
  function attractions() {
    const {x,z0,z1,y} = dock;
    const bp = W.B('prop',x,z0);
    // Embarcadero en T con un cenador abierto y un lado libre para saltar.
    for (const [w,a,b] of [[2,z0+8,z1],[8,z0,z0+8]]) {
      K.gq(x-w,a,x+w,b,y,7,.97,.85,.5);
      paint(bp,plank,.75); bp.box(x-w,y-.35,a,x+w,y-.004,b,59);
      for (let z = a+.4; z <= b; z += 4.5) for (const side of [-1,1]) {
        bp.cyl(x+side*(w-.22),-5,z,.14,.14,6.15,7,false,true);
        W.addCircle(x+side*(w-.22),z,.15,-5,1.15,2);
      }
    }
    for (const s of [-1,1]) for (const v of [1.4,6.6]) {
      bp.box(x-4+s*2.4-.1,y,z0+v-.1,x-4+s*2.4+.1,y+3.2,z0+v+.1);
      W.addCircle(x-4+s*2.4,z0+v,.14,y,y+3.2);
    }
    roof(bp,x-4,y+3.16,z0+4,2.86,3,1.48,tiles[1]);
    K.place('bench',x-5,y,z0+4,Math.PI/2);
    K.place('lampDeco',x+6.2,y,z0+5.8,0);
    cottage(1596,-294,-Math.PI/2,0);
    const lot = W.B('gnd',x,-287);
    function path(x0,z0,x1,z1) {
      patch(lot,[{x:x0,z:z0},{x:x0,z:z1},{x:x1,z:z1},{x:x1,z:z0}],.013);
    }
    lot.set('aSurf',6,.98,.73,.77);
    path(1554,-296,1582,-273);
    path(1573,-312,1577,-296);
    path(1582,-295.4,1590,-292.6);
    for (const [u,v,type,size] of [[1551,-295,'palm',1.17],[1551,-285,'palm',1.04],
      [1551,-275,'palm',.91],[1589,-283,'broad',1.13],[1595,-303,'cypress',1.18],
      [1592,-303,'cypress',1.08],[1589,-303,'cypress',1.13]]) {
      K.tree(type,u,C.groundY(u,v),v,size,G.SEED+u*217+v);
    }
    fence({x:1554,z:-297},{x:1554,z:-272});
    K.place('bin',1579,C.groundY(1579,-297),-297,0);
    for (let i = 0; i < 5; i++) park({x:1559,z:-291+i*3.5},Math.PI/2);
    for (const q of [-1,1]) {
      const u = x+q*7;
      K.place('lampDeco',u,C.groundY(u,-311),-311,0);
      K.place('bench',u,C.groundY(u,-306),-306,Math.PI);
    }
    const [ox,oz] = overlook;
    const pad = W.B('gnd',ox,oz);
    pad.set('aSurf',6,1,.65,.6);
    patch(pad,[{x:ox-16,z:oz-9},{x:ox-16,z:oz+13},{x:ox+16,z:oz+13},{x:ox+16,z:oz-9}],.011);
    fence({x:ox-16,z:oz+13},{x:ox+16,z:oz+13});
    for (const s of [-1,1]) {
      K.place('bench',ox+s*7,C.groundY(ox+s*7,oz+10),oz+10,0);
      K.place('lampDeco',ox+s*14,C.groundY(ox+s*14,oz+10),oz+10,0);
      park({x:ox+s*10,z:oz-4},0);
    }
  }

  // Un atlas pequeño para todas las señales. Se renderiza con la misma
  // iluminación, niebla y sombras que el resto del mobiliario.
  function signs(group) {
    const entries = [
      [highway,11,1,'A1','Cabo Aguja','COSTA NORTE'],
      [highway,-11,-1,'A1','San Marcos','VALLE DORADO'],
      [lakeRoad,11,1,'A2','Laguna Esmeralda','LAS TERRAZAS'],
      [mountain,10,1,'S3','Paso del Cóndor','MIRADOR DEL SOL'],
      [highway,20,-1,'A1','OneCube','AV. DEL FARO'],
      [highway,-20,1,'A1','OneCube','AV. DEL PUERTO'],
      [lakeRoad,21,-1,'A2','OneCube','AV. LAS LOMAS'],
      [mountain,-13,-1,'S3','OneCube','AV. ORIENTE']
    ];
    let branch = 0;
    for (const r of F.roads) {
      if (r.dirt) entries.push([r,8,1,'R',r.name.replace(/^(Camino a |Bajada del |Camino del )/,''),'CAMINO RURAL']);
      if (r.urban && r.points.length > 45)
        entries.push([r,6,1,'U'+(++branch),r.name,r.points[0].z === quay ? 'COSTA SUR' : 'RUTA URBANA']);
    }
    const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
    if (canvas) { canvas.width = 2048; canvas.height = 256*Math.ceil(entries.length/4); }
    const ctx = canvas?.getContext('2d'), faces = new G.Geo.Builder({uv:2},128);
    entries.forEach(([r,index,dir,code,name,sub], i) => {
      const p = r.points[index < 0 ? r.points.length+index : index];
      const yaw = Math.atan2(dir*p.rz,-dir*p.rx), offset = r.width/2+1.9;
      const x = p.x, z = p.z, y = C.groundY(x,z);
      const b = W.B('prop',x,z), w = r.dirt ? 2.6 : 4.5, h = w*.48;
      const material = r.dirt ? plank : col.steel;
      const base = y + (r.dirt ? 4.35 : 5.8);
      paint(b,material,.5,r.dirt ? 0 : .6);
      for (const sign of [-1,1]) {
        const a = at(p,sign*offset), g = C.groundY(a.x,a.z);
        b.cyl(a.x,g-.22,a.z,.17,.145,base+h*.63-g+.22,7,false,true);
        W.addCircle(a.x,a.z,.18,g,base+h*.63);
      }
      b.obox(x,base+h*.5,z,offset+.15,.18,.14,yaw);
      paint(b,r.dirt ? plank : hex(0x192d46),.42,.48);
      b.obox(x,base+h*.5,z,w+.05,h*.5+.05,.16,yaw);
      if (!r.dirt) {
        paint(b,r.urban ? cyan : amber,.24,0,2.5);
        b.obox(x,base+h+.11,z,w+.11,.055,.22,yaw);
        b.obox(x,base-.1,z,w+.11,.055,.22,yaw);
        W.addOBox(x,z,w+.11,.22,yaw,base-.15,base+h+.17);
      }
      if (!ctx) return;
      const left = i%4*512, top = Math.floor(i/4)*256;
      ctx.save(); ctx.translate(left,top);
      ctx.fillStyle = r.dirt ? '#6c4026' : '#081731'; ctx.fillRect(0,0,512,256);
      const trim = r.dirt ? '#edf4e3' : r.urban ? '#46fdff' : '#ffb74b';
      ctx.strokeStyle = trim; ctx.lineWidth = 6; ctx.strokeRect(12,12,488,232);
      ctx.fillStyle = trim; ctx.fillRect(35,32,88,54);
      if (!r.dirt) {
        for (let k = 0; k < 4; k++) ctx.fillRect(36+k*23,213,16,7);
        ctx.fillRect(136,213,271,7);
      }
      ctx.fillStyle = '#152a30'; ctx.font = 'bold 41px Arial'; ctx.textAlign = 'center';
      ctx.fillText(code,79,74);
      ctx.fillStyle = '#f9faf0'; ctx.font = 'bold 28px Arial'; ctx.fillText(sub,296,70,317);
      ctx.font = 'bold 58px Arial'; ctx.fillText(name,235,176,386);
      ctx.beginPath(); ctx.moveTo(457,190); ctx.lineTo(457,119); ctx.moveTo(434,142);
      ctx.lineTo(457,119); ctx.lineTo(480,142); ctx.lineWidth = 11; ctx.stroke(); ctx.restore();
      const uv = {u0:(left+1)/2048,u1:(left+511)/2048,v0:1-(top+255)/canvas.height,v1:1-(top+1)/canvas.height};
      K.sign(faces,x+.18*Math.sin(yaw),base+h*.5,z+.18*Math.cos(yaw),w*2,h,yaw,uv,0,0,0);
      W.addLight(x,base+h+.65,z,8,r.urban ? cyan : col.warm,.52);
    });
    if (!ctx) return;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = G.Q.aniso;
    const mat = G.Shaders.patch(new THREE.MeshStandardMaterial({map,roughness:.68}),{key:'roadSigns'});
    const mesh = new THREE.Mesh(faces.toGeometry(),mat);
    mesh.name = 'señales'; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
    group.add(mesh);
  }


  F.patch = patch;
  F.cottage = cottage;

  function pineTrees() {
    // Plantillas de pino de montaña con ramas cruzadas y un núcleo opaco.
    const pine = K.treeT.pine = [];
    for (let j = 0; j < 3; j++) {
      const p = W.newBuilder('prop',128), g = W.newBuilder('veg',64);
      paint(p,col.bark,.84); p.cyl(0,-.09,0,.25,.13,4,6,false,false);
      for (let k = 0; k < 4; k++) {
        const y = 2.5+k*1.73, r = 2.5-k*.34-j*.18;
        paint(p,hex([0x254d36,0x375a37,0x39593e][j]),.96);
        p.cyl(0,y,0,r*.84,.04,3.7,7,true,false);
        for (let q = 0; q < 4; q++) {
          const a = q*Math.PI/2+k*1.8, dx = Math.sin(a), dz = Math.cos(a);
          K.leafCard(g,dx*r*.54,y+.67,dz*r*.54,dx,.33,dz,r*.68,a,'cluster',
            [.51,.72,.74],.4+.13*k,0,y,0);
        }
      }
      pine.push({p,g,h:10.5,crown:1.36,r:.265,strength:15});
    }
  }
  function forest(rng) {
    pineTrees();
    const cover = G.Q.veg;
    function free(x,z) {
      const near = roadAt(x,z);
      if (x < XE+3 && z > ZN-3 && z < quay+3 || suburbDistance(x,z) <= 0 ||
          near.d < (near.road?.urban ? 28 : 5)) return false;
      if (Math.abs(x-C.xs[6]) < 98 && z > ZN-282 && z < ZN-115) return false;
      if (Math.abs(x-landing.x) < 46 && z > -368 && z < -242) return false;
      if (Math.abs(x-overlook[0]) < 35 && z > overlook[1]-29 && z < overlook[1]+90) return false;
      for (const e of estates) if (Math.max(Math.abs(x-e.x),Math.abs(z-e.z)) < 56) return false;
      return true;
    }
    function plant(x,z,type,scale) {
      if (!free(x,z)) return;
      const h = C.groundY(x,z);
      if (h < -.25 || h > 165 || W.blocked(x,h+1,z,2.4,0)) return;
      const slope = Math.hypot(C.groundY(x+3,z)-C.groundY(x-3,z),C.groundY(x,z+3)-C.groundY(x,z-3))/6;
      if (type === 'rock' || slope > .72) {
        const b = W.B('prop',x,z), tall = scale*rng.range(.63,1.3);
        paint(b,rng.chance(.5) ? rock : shale,.92);
        b.sphere(x,h-.12,z,scale,tall,scale*.94,6,4);
        W.addCircle(x,z,scale*.88,h-tall,h+tall*.79);
      } else {
        const size = scale*rng.range(.8,1.18);
        K.tree(type,x,h-.08,z,size,rng.int(0,999999));
      }
    }
    // Arboledas en masas para que queden claros alrededor de los cultivos.
    for (let k = 0; k < 194; k++) {
      const x = rng.range(-1030,2350), z = rng.range(-1930,785);
      if (x < XE && z > ZN && z < quay || C.groundY(x,z) < .7) continue;
      const upland = C.groundY(x,z) > 28 || z < -1180;
      const kind = upland ? 'pine' : rng.pick(['broad','cypress','broad']);
      for (let j = 0; j < 31*cover; j++) {
        const t = rng.next()*M.TAU, r = rng.range(7,79);
        plant(x + Math.sin(t)*r,z + Math.cos(t)*r, rng.chance(.18) ? 'bush' : kind, rng.range(.85,1.72));
      }
    }
    // Carreteras y accesos urbanos. Las plantaciones se cortan en los cruces.
    for (const r of F.roads) if (!r.dirt) {
      for (let i = 0; i < r.points.length; i += 2) {
        const p = r.points[i], s = rng.sign();
        if (rng.chance(.81*cover)) {
          const a = at(p,s*(r.width*.5+rng.range(7,32)));
          plant(a.x,a.z,p.y > 22 ? 'pine' : rng.pick(['broad','cypress','bush']),rng.range(1,1.56));
        }
        if (!r.urban && rng.chance(.65*cover)) {
          const a = at(p,-s*(r.width*.5+rng.range(3,9)));
          if (suburbDistance(a.x,a.z) > 0 && !F.onRoad(a.x,a.z)) K.grass(a.x,C.groundY(a.x,a.z)-.05,a.z,.52,rng.int(0,1e5));
        }
      }
    }
    for (const north of [true,false]) {
      const end = north ? C.X1 : C.Z1;
      for (let t = north ? C.X0 : C.Z0; t < end; t += rng.range(5,10)) {
        const w = rng.range(5,14) + smooth(.2,.75,M.noise2(t/88,5,32))*18;
        plant(north ? t : XE+w,north ? ZN-w : t,rng.pick(['broad','cypress','bush']),1.05);
        if (rng.chance(cover)) plant(north ? t+7 : XE+w+11,north ? ZN-w-11 : t+7,'bush',1.57);
      }
    }
    // Playas y roca costera, juncos sumergidos en la orilla de la laguna.
    for (const p of F.lake) {
      const u = rng.range(1.09,1.29), x = lerp(lakeX,p.x,u), z = lerp(lakeZ,p.z,u);
      plant(x,z,rng.pick(['broad','broad','cypress','rock','pine']),rng.range(1,2));
      if (rng.chance(.4)) for (let i = 0; i < 13; i++) {
        const q = p.x+rng.range(-5,5), t = p.z+rng.range(-5,5), h = C.groundY(q,t);
        if (h < -.42 && h > -1.22 && Math.abs(q-dock.x)>7)
          K.grass(q,h,t,rng.range(.52,.83),rng.int(0,1e5),[.84,.92,.42]);
      }
    }
    for (const p of F.shore) {
      if (p.x < XE && p.z > ZN && p.z < quay) continue;
      const x = p.x+rng.range(-21,21), z = p.z+rng.range(-21,21);
      plant(x,z,p.z < -1670 || x > 2140 ? 'rock' : 'palm',rng.range(1.1,2.27));
    }
  }

  F.build = async function (scene, progress) {
    const group = new THREE.Group();
    C.hillGrids.length = 0;
    const bounds = C.bounds;
    const west = Math.ceil((XE - bounds.x0) / step), east = Math.ceil((bounds.x1 - XE) / step);
    const n = Math.ceil((ZN - bounds.z0) / step), s = Math.ceil((bounds.z1 - ZN) / step);
    const mt = G.Shaders.mats.terrain;
    if (mt) { mt.polygonOffset = true; mt.polygonOffsetFactor = 1; mt.polygonOffsetUnits = 2; }
    buildGrid(group, XE-west*step, ZN-n*step, west+east, n);
    progress(.28); await G.yield();
    buildGrid(group, XE, ZN, east, s);
    buildGrid(group, XE-180*step, quay, 180, 33);
    scene.add(group);
    progress(.45); await G.yield();
    for (const r of F.roads) {
      for (const p of r.points) p.y = C.groundY(p.x,p.z);
      pavement(r);
      if (!r.dirt && !r.urban) barriers(r);
    }
    progress(.75); await G.yield();
    const rng = new M.RNG(G.SEED+962);
    estates.forEach((e,i) => buildEstate(e,i,rng));
    attractions();
    signs(group);
    forest(rng);
    progress(1);
    return group;
  };
})();
