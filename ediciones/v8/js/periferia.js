// ONECUBE — prolongaciones residenciales de la ronda y de la costa.
(function () {
  'use strict';
  const G = window.G, M = G.M, C = G.City, F = G.Campo, W = G.World, K = G.Kit;
  const P = G.Periferia = { roads: [], lots: [] };
  const north = C.Z0 - C.SW, east = C.X1 + C.SW, entry = 7;
  const barrios = [
    { side:'north', center:C.xs[1], name:'Paseo de las Palmeras',
      access:[[0,0],[0,9],[-4,22],[-5,34]], garden:[4,57],
      ring:[[-5,34],[29,29],[58,42],[53,67],[21,86],[-13,81],[-42,68],[-44,44],[-29,33]] },
    { side:'east', center:C.zs[6], name:'Calle de los Cipreses',
      access:[[0,0],[0,10],[6,20],[10,33]], garden:[-1,58],
      ring:[[10,33],[36,32],[50,48],[42,79],[22,89],[-5,80],[-41,76],[-53,54],[-32,33],[-14,29]] },
    { side:'north', center:C.xs[4], name:'Camino de las Acacias',
      access:[[0,0],[0,12],[-10,38],[-6,61],[20,83],[32,105]],
      returns:[[32,119,14]] },
    { side:'east', center:C.zs[4], name:'Paseo del Jazmín',
      access:[[0,0],[0,11],[-4,34],[-24,62],[-31,94]],
      branch:[[-4,34],[19,43],[32,59],[35,78]],
      returns:[[-31,107,13],[35,90,12]] }
  ];
  // CityStreet construye los bordillos antes del relieve. Abrir el hueco aquí
  // permite a las ruedas entrar por la rampa que forma la malla del terreno.
  for (const b of barrios) {
    const exits = C.exits[b.side];
    exits.push({center:b.center, half:entry});
    exits.sort((a,c) => a.center-c.center);
    b.drives = [];
    b.point = b.side === 'north' ? (u,v) => ({x:b.center+u,z:north-v})
      : (u,v) => ({x:east+v,z:b.center+u});
  }

  function street(x,z,pad) {
    for (const r of P.roads) {
      if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i-1], b = r.points[i], dx = b.x-a.x, dz = b.z-a.z;
        const t = M.sat(((x-a.x)*dx + (z-a.z)*dz) / (dx*dx + dz*dz));
        const d = M.lerp(a.half,b.half,t) + pad;
        if (M.dist2(x,z,a.x+t*dx,a.z+t*dz) <= d*d) return r.name;
      }
    }
    return '';
  }
  P.onRoad = (x,z) => !!street(x,z,.4);
  P.streetAt = (x,z) => street(x,z,6);

  const offset = (p,d) => ({x:p.x+d*p.rx,z:p.z+d*p.rz});
  function road(b,controls,loop) {
    const access = controls === b.access, THREE = window.THREE;
    const curve = new THREE.CatmullRomCurve3(controls.map(([u,v]) => {
      const {x,z} = b.point(u,v);
      return new THREE.Vector3(x,0,z);
    }),loop);
    const n = Math.ceil(curve.getLength()/3), points = curve.getSpacedPoints(n);
    const width = loop ? 8 : 9, half = width/2;
    const r = {name:b.name,width,points,dirt:false,x0:Infinity,x1:-Infinity,z0:Infinity,z1:-Infinity};
    P.roads.push(r);
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const p = points[i], a = points[i-1] || (loop ? points[n-1] : p);
      const c = points[i+1] || (loop ? points[1] : p);
      const len = M.dist(a.x,a.z,c.x,c.z);
      p.rx = (c.z-a.z)/len; p.rz = (a.x-c.x)/len;
      if (!i && access) {
        p.rx = b.side === 'north' ? -1 : 0;
        p.rz = b.side === 'north' ? 0 : -1;
      }
      if (i) s += M.dist(a.x,a.z,p.x,p.z);
      p.s = s; p.y = C.groundY(p.x,p.z);
      p.half = access ? M.lerp(entry,half,M.smooth(0,13,s)) : half;
      r.x0 = Math.min(r.x0,p.x-13); r.x1 = Math.max(r.x1,p.x+13);
      r.z0 = Math.min(r.z0,p.z-13); r.z1 = Math.max(r.z1,p.z+13);
      if (!i) continue;
      const g = W.B('gnd',p.x,p.z);
      g.set('aSurf',2,1,.9,.5);
      for (const s of [-1,1]) {
        const walk = [offset(a,s*a.half),offset(p,s*p.half),offset(p,s*(p.half+1.65)),offset(a,s*(a.half+1.65))];
        F.patch(g,s>0 ? walk : walk.reverse(),.015);
      }
      g.set('aSurf',1,1,1,.7);
      F.patch(g,[offset(a,-a.half),offset(p,-p.half),offset(p,p.half),offset(a,a.half)],loop ? .022 : access ? .034 : .028);
      if (i === 1 && access) {
        // Solape en rampa con el asfalto de la ronda, al otro lado de la junta.
        for (let u = -entry; u < entry; u++) {
          const l = b.point(u,0), r = b.point(u+1,0), v = b.point(u+1,-2), w = b.point(u,-2);
          g.quadP(l.x,C.groundY(l.x,l.z)+.034,l.z,w.x,.002,w.z,v.x,.002,v.z,r.x,C.groundY(r.x,r.z)+.034,r.z);
        }
      }
    }
    return points;
  }

  function tree(p,type,s,rng) {
    K.tree(type,p.x,C.groundY(p.x,p.z),p.z,s,rng.int(1,99999));
  }
  // Las parcelas se orientan hacia su tramo, dejando una entrada peatonal
  // entre los muretes y aparcamiento lateral fuera de la calzada.
  function house(b,p,rng) {
    const depth = rng.range(15.6,17.6), {x,z} = offset(p,-depth);
    const yaw = Math.atan2(p.rx,p.rz), y = C.groundY(x,z);
    const pt = (u,v) => ({x:x+p.rz*u+p.rx*v,z:z-p.rx*u+p.rz*v});
    if (P.lots.some(q => M.dist2(x,z,q.x,q.z) < 26*26) || street(x,z,6)) return;
    const front = depth-7;
    for (const u of [-10,0,10]) for (const v of [-8,front]) {
      const q = pt(u,v);
      if (q.x <= east && q.z >= north || Math.abs(C.groundY(q.x,q.z)-y) > .1 || street(q.x,q.z,1.8)) return;
    }
    // No encerrar bajo el nuevo murete la salida de un coche vecino.
    for (const q of b.drives) {
      const dx = q.x-x, dz = q.z-z, v = dx*p.rx + dz*p.rz;
      if (v > -9.5 && v < front+1.8 && Math.abs(dx*p.rz-dz*p.rx) < 11.5) return;
    }
    // En una glorieta, dos entradas perpendiculares a las fachadas pueden converger
    // junto al bordillo. Usar el lado libre o dejar el lugar como jardín.
    const clear = sign => {
      for (let v = 0; v <= depth-2; v += .5) {
        const q = pt(sign*8.5,v);
        if (W.blocked(q.x,y+.7,q.z,1.4,0)) return false;
      }
      return true;
    };
    const style = rng.int(0,5), side = rng.sign(), dir = clear(side) ? side : -side;
    if (dir !== side && !clear(dir)) return;
    P.lots.push({x,z,y,yaw,w:10.2+(style%3)*1.2,h:9.1});
    F.cottage(x,z,yaw,style);
    const bg = W.B('gnd',x,z), bp = W.B('prop',x,z);
    const patch = (u0,v0,u1,v1,h) => F.patch(bg,[pt(u0,v0),pt(u0,v1),pt(u1,v1),pt(u1,v0)],h);
    bg.set('aSurf',4,rng.range(.85,1.05),.36,.6);
    patch(-10,-8,10,front,.005);
    bg.set('aSurf',style%2 ? 3 : 8,1,.95,.6);
    patch(-.82,6,.82,depth-4,.011);
    const drive = dir*8.5, slot = pt(drive,2.8);
    for (let v = 0; v <= depth-2; v++) b.drives.push(pt(drive,v));
    patch(drive-1.72,-2,drive+1.72,depth,.011);
    C.parkSpots.push({...slot,yaw,lot:true,d:'lomas'});
    const wall = (u,v,hw,hd,h) => {
      const q = pt(u,v);
      K.pset(bp,K.COL.cream,.87);
      bp.obox(q.x,y+h*.5-.06,q.z,hw,h*.5+.06,hd,yaw,55);
      K.pset(bp,K.COL.conc,.84);
      bp.obox(q.x,y+h+.03,q.z,hw+.03,.045,hd+.03,yaw,55);
      W.addOBox(q.x,q.z,hw,hd,yaw,y,y+h+.08,2);
    };
    const h = rng.range(.53,.86);
    wall(-dir*5.4,front,4.25,.14,h); wall(dir*3.8,front,2.65,.14,h);
    wall(-dir*9.5,front-3.2,.14,3.06,h);
    for (const sign of [-1,1]) wall(sign*1.24,front,.18,.18,h+.28);
    tree(pt(-dir*8.1,2),rng.pick(b.side === 'north' ? ['broad','palm'] : ['cypress','broad']),rng.range(.86,1.21),rng);
    for (let i = 0; i < 4; i++) tree(pt(-dir*(2.3+1.59*i),front-1),'bush',rng.range(.58,.9),rng);
    if (style%2) {
      const q = pt(dir*5.9,front+.65);
      K.place('mailbox',q.x,y,q.z,yaw);
    }
  }

  function garden(b,rng) {
    const [u,v] = b.garden, c = b.point(u,v), y = C.groundY(c.x,c.z);
    const pt = (i,j) => b.point(u+i,v+j);
    const g = W.B('gnd',c.x,c.z);
    g.set('aSurf',3,1,.86,.5);
    F.patch(g,[pt(-18,-2.9),pt(18,-2.9),pt(18,2.9),pt(-18,2.9)],.011);
    for (const sign of [-1,1]) {
      for (const side of [-1,1]) {
        const q = pt(sign*10,side*2.1), lamp = pt(sign*15,side*3.6);
        K.place('bench',q.x,y,q.z,b.side === 'north' ? (side === 1 ? 0 : Math.PI) : -side*Math.PI/2);
        K.place('lampDeco',lamp.x,y,lamp.z,0);
      }
      for (let i = -3; i <= 3; i++) {
        const q = pt(i*7+rng.range(-1,1),sign*rng.range(6,13));
        if (!street(q.x,q.z,4)) tree(q,rng.pick(['broad','cypress','broad']),rng.range(.86,1.35),rng);
      }
    }
  }
  // En las laderas se orienta la fachada a la tangente de la vía. La
  // cimentación llega hasta la esquina más baja, sin aplanar toda la colina.
  const graphite = M.hex(0x203047), alloy = M.hex(0x8cabc4);
  const accents = [0x1adeff,0xff348d,0x60ffe3,0xffad46,0x936cff].map(M.hex);
  function terrace(p,side,r,rng) {
    const fx = -side*p.rx, fz = -side*p.rz, yaw = Math.atan2(fx,fz);
    const depth = r.width*.5+rng.range(12.8,17.5);
    const {x,z} = offset(p,side*depth);
    const w = rng.range(6.6,9.2), d = rng.range(5.4,7.2), radius = Math.hypot(w,d)+1;
    const pt = (u,v) => ({x:x+u*fz+v*fx,z:z+v*fz-u*fx});
    if (P.lots.some(q => M.dist2(q.x,q.z,x,z) < (radius+(q.radius||14))**2)) return;
    let low = Infinity, high = -Infinity;
    for (const u of [-w-1,0,w+1]) for (const v of [-d-1,0,d+1]) {
      const a = pt(u,v), h = C.groundY(a.x,a.z);
      if (h < -.05 || a.x < east && a.z > north && a.z < C.QUAY_Z+2 ||
          F.onRoad(a.x,a.z) || W.blocked(a.x,h+1,a.z,1.4,0)) return;
      low = Math.min(low,h); high = Math.max(high,h);
    }
    if (high-low > 2.1 || W.blocked(x,high+1,z,Math.max(w,d)+.6,0)) return;

    const y = high+.1, base = low-y-.2;
    const bay = z > C.QUAY_Z, near = Math.max(x-east,north-z) < 135;
    const levels = rng.int(1,bay ? 3 : near ? 7 : 4), top = 4+levels*3.25;
    const round = rng.chance(.2), step = levels >= 3 && !round;
    const color = rng.pick(bay ? [accents[0],accents[3]] : accents);
    const style = {bay:2.9,floorH:3.25,wall:rng.pick([4,7,8]),seed:rng.next(),style:rng.pick([1,2,3,6]),
      glassMetal:.61,glassTint:rng.pick([0,1,4,6]),litBias:.1,roof:8,tint:rng.pick([[.55,.67,.79],[.78,.83,.91],[.41,.46,.56]])};
    const g = W.B('gnd',x,z), b = W.B('prop',x,z), f = W.B('fac',x,z), s = W.B('sign',x,z);
    const mat = G.Geo.mat(x,y,z,yaw);
    P.lots.push({x,z,y,yaw,w:w*2,h:d*2,radius,urban:true});
    g.set('aSurf',bay ? 7 : 3,.91,.91,.6);
    const front = depth-r.width/2-2;
    F.patch(g,[pt(-w,-d),pt(-w,front),pt(w,front),pt(w,-d)],.007);
    b.setM(mat); f.setM(mat); s.setM(mat);
    // Local comercial o vestíbulo, con marquesina y banda retroiluminada.
    K.pset(b,graphite,.35,.52);
    b.box(-w-.12,base,-d-.12,w+.12,.37,d+.12,55);
    K.mass(f,-w,-d,w,d,.37,4,{...style,gH:3.63},15,1);
    W.addOBox(x,z,w,d,yaw,y+base,y+4);
    K.pset(b,alloy,.32,.61); b.box(-w-.24,3.8,-d-.24,w+.24,4.14,d+1.18);
    K.pset(b,color,.21,0,2.5); b.box(-w-.24,3.85,d+1.18,w+.24,4.01,d+1.21,16);
    K.pset(b,graphite,.28,.5); b.box(-3.2,2.28,d,3.2,3.76,d+.16);
    K.sign(s,0,3.02,d+.17,6,1.4,0,rng.pick(G.Tex.signsH),0,rng.next(),2.25);
    // Puertas corredizas retranqueadas bajo el voladizo.
    K.pset(b,graphite,.34,.56); b.box(-1.54,base,d+.1,1.54,2.31,d+.21,51);
    K.pset(b,M.hex(0x22475e),.12,.7);
    for (const u of [-.73,.73]) b.box(u-.69,.06,d+.21,u+.69,2.18,d+.23,16);
    K.pset(b,color,.21,0,1.9);
    b.box(-1.43,1.07,d+.24,1.43,1.12,d+.26,16);
    b.box(-1.55,.08,d+.24,-1.47,2.28,d+.26,16);
    if (round) {
      const h = d-.3;
      K.cylMass(f,0,0,h,4.14,top,style,16);
      W.addCircle(x,z,h,y+4,y+top+.28);
      K.pset(b,color,.28,0,1.9);
      b.cyl(0,top-.22,0,h+.14,h+.14,.18,16,false,false);
      if (levels>2) b.cyl(0,top-3.37,0,h+.17,h+.17,.1,16,false,false);
    } else {
      const h = step ? top-3.25 : top;
      K.mass(f,-w,-d,w,d,4.14,h,style,15,0,4);
      W.addOBox(x,z,w,d,yaw,y+4,y+h+.14);
      if (step) {
        K.mass(f,-w+1,-d+.33,w-1,d-2,h,top,style,15,0);
        const a = pt(0,-.835);
        W.addOBox(a.x,a.z,w-1,d-1.165,yaw,y+h,y+top);
      }
      // Aletas en el frente y cantos de las terrazas. La cara trasera
      // también queda iluminada para quien llegue desde la montaña.
      K.pset(b,graphite,.29,.72);
      for (const u of [-w+.36,w-.36]) b.box(u-.19,4,d,u+.19,h+.26,d+.4);
      K.pset(b,color,.23,0,2.1);
      b.box(-w+.25,4.25,d+.4,-w+.47,h+.21,d+.43,16);
      b.box(-w-.13,h-.19,-d-.13,w+.13,h+.04,d+.13,51);
      if (step) b.box(-w-.13,h-3.38,d,w+.13,h-3.2,d+.24,16);
      if (levels >= 4 && style.seed < .52) {
        K.pset(b,graphite,.35,.54);
        b.box(w-4.68,4.54,d,w-1.02,11.58,d+.36);
        K.sign(s,w-2.85,8.06,d+.37,3.42,6.84,0,rng.pick(G.Tex.adsP),2,style.seed,1.72);
        K.pset(b,color,.23,0,1.67);
        b.box(w-4.7,4.61,d+.36,w-4.56,11.5,d+.38,16);
      }
    }
    K.pset(b,graphite,.4,.55);
    b.box(-2.28,top,-2.72,2.28,top+1.25,.36,55);
    K.pset(b,alloy,.41,.69);
    for (const u of [-1.1,1.1]) b.cyl(u,top+1.24,-1.14,.81,.81,.23,8,false,true);
    b.setM(null); f.setM(null); s.setM(null);
    const light = pt(0,d+1.4);
    W.addLight(light.x,y+3.3,light.z,11,color,.93);
    const q = pt(w-1,front-1.1);
    if (!F.onRoad(q.x,q.z) && !W.blocked(q.x,y+1,q.z,1.3,0))
      tree(q,bay ? 'palm' : rng.pick(['broad','cypress']),rng.range(.89,1.26),rng);
  }

  // Arboledas a ambos lados de las calles. Se plantan al final para
  // respetar las viviendas, sus accesos, los cruces y los puntos de aparcamiento.
  function groves() {
    const rng = new M.RNG(G.SEED+1927);
    for (const r of F.roads) if (r.urban) {
      for (let i = 2; i < r.points.length-2; i += 3) {
        const p = r.points[i], coast = p.z > C.QUAY_Z;
        const c = offset(p,rng.sign()*rng.range(26,63));
        if (M.noise2(c.x/54,c.z/54,983) < .34) continue;
        const species = coast ? 'palm' : rng.pick(['broad','broad','pine','cypress']);
        for (let k = 0; k < 9*G.Q.veg; k++) {
          const x = c.x+rng.range(-16,16), z = c.z+rng.range(-16,16), y = C.groundY(x,z);
          if (x < east+4 && z > north-4 && z < C.QUAY_Z+5 || y < -.24 || F.streetAt(x,z) ||
              P.lots.some(q=>M.dist2(q.x,q.z,x,z)<(q.radius||14)**2) || W.blocked(x,y+1,z,2.6,0)) continue;
          if (Math.abs(y-C.groundY(x+2,z+2)) > 1.4) continue;
          tree({x,z},rng.chance(.27) ? 'bush' : species,rng.range(.89,1.52),rng);
        }
      }
    }
  }

  function crescents() {
    const rng = new M.RNG(G.SEED+2452);
    for (const r of F.roads) if (r.urban) {
      const end = r.points.at(-1).s, bay = r.points[0].z === C.QUAY_Z;
      for (const side of [-1,1]) {
        let next = rng.range(13,36);
        for (const p of r.points) {
          if (p.s < next || p.s > end-13) continue;
          next = p.s+rng.range(23,31);
          const q = offset(p,side*20);
          // Dejar claros y macizos de vegetación entre grupos de edificios.
          const garden = M.noise2(q.x/82,q.z/82,897) < (bay ? .47 : .27);
          if (!garden) terrace(p,side,r,rng);
          else for (let k = 0; k < 6*G.Q.veg; k++) {
            const a = {x:q.x+rng.range(-9,9),z:q.z+rng.range(-9,9)}, y = C.groundY(a.x,a.z);
            if (y < 0 || F.streetAt(a.x,a.z) || W.blocked(a.x,y+1,a.z,2,0)) continue;
            tree(a,bay ? 'palm' : rng.pick(['pine','cypress','broad','bush']),rng.range(.91,1.41),rng);
          }
        }
      }
      for (let i = 4; i < r.points.length-3; i += 5) {
        const p = r.points[i], side = i%2 ? 1 : -1, q = offset(p,side*(r.width/2+1.22));
        const y = C.groundY(q.x,q.z);
        if (y < 0 || F.onRoad(q.x,q.z) || W.blocked(q.x,y+1,q.z,1,0)) continue;
        K.place('lamp',q.x,y,q.z,Math.atan2(-side*p.rx,-side*p.rz),
          {h:6.8,arm:2.23,col:accents[i%2]});
      }
      // Paradas en los tramos casi llanos de las vías colectoras.
      for (let i = 12; i < r.points.length-8; i += 17) {
        const p = r.points[i], side = i%2 ? -1 : 1, q = offset(p,side*(r.width/2+1.38));
        const y = C.groundY(q.x,q.z);
        const yaw = Math.atan2(-side*p.rx,-side*p.rz);
        if (F.onRoad(q.x,q.z) || W.blocked(q.x,y+1,q.z,2.6,0)) continue;
        const level = Math.abs(r.points[i+1].y-r.points[i-1].y) < .26;
        if (level) K.place('busstop',q.x,y,q.z,yaw,{ad:i%8});
        else K.place('mupi',q.x,y,q.z,yaw+Math.PI/2,{ad:(i+1)%8});
      }
    }
  }
  P.build = function () {
    const rng = new M.RNG(G.SEED + 1391);
    for (const b of barrios) {
      const streets = [road(b,b.access,false)], loops = [];
      if (b.branch) streets.push(road(b,b.branch,false));
      if (b.ring) loops.push(road(b,b.ring,true));
      else for (const [u,v,r] of b.returns) {
        const circle = [];
        for (let k = 0; k < 12; k++) {
          const a = k*M.TAU/12;
          circle.push([u+r*Math.sin(a),v-r*Math.cos(a)]);
        }
        loops.push(road(b,circle,true));
        tree(b.point(u,v),'broad',1.3,rng);
        for (let i = 0; i < 7; i++)
          tree(b.point(u+2*Math.cos(i*M.TAU/7),v+2*Math.sin(i*M.TAU/7)),'bush',.8,rng);
      }
      for (const ps of loops) {
        for (const p of ps) house(b,p,rng);
        for (let i = 1; i < ps.length; i += 9) {
          const q = offset(ps[i],5.2);
          K.place('lampDeco',q.x,C.groundY(q.x,q.z),q.z,0);
        }
      }
      if (b.garden) garden(b,rng);
      else for (const ps of streets) for (const p of ps) {
        if (p.s < 13) continue;
        house(b,p,rng);
        house(b,{x:p.x,z:p.z,rx:-p.rx,rz:-p.rz},rng);
      }
    }
    // Los cimientos escalonados necesitan la malla de Campo. El generador
    // de las cuatro urbanizaciones llanas también se usa por separado.
    if (C.hillGrids.length) {
      crescents();
      groves();
    }
  };
})();
