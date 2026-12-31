// ONECUBE — líneas aéreas de pasajeros, carga ligera y dirigibles.
(function () {
  'use strict';
  const G = window.G, T = window.THREE, C = G.City, W = G.World, M = G.M, paint = G.Kit.pset;
  const A = G.Aerovia = { lines: [], liners: [] };
  const ink = M.hex(0x1c223a), steel = M.hex(0x647995), glass = M.hex(0x0b1830);
  const blue = M.hex(0x04cfff), pink = M.hex(0xff147e), white = M.hex(0xcbf7ff);
  const taxi = M.hex(0xff8741), mint = M.hex(0x0dffb3);
  const temp = new T.Object3D(), point = new T.Vector3(), tangent = new T.Vector3();
  const vehicles = [];
  // Las carrocerías se comparten entre todos los pasajeros de un corredor.
  function shuttle(express) {
    const b = W.newBuilder('prop', 2400);
    const hue = express ? blue : pink, tail = express ? pink : mint;
    const len = express ? 2.75 : 3.43, width = express ? 1.08 : 1.28;
    paint(b,ink,0.19,0.71);
    b.sphere(0,0,0,width,0.48,len,14,8);
    paint(b,glass,0.085,0.66);
    b.sphere(0,0.33,-0.21,width*0.87,express?0.59:0.82,len*0.73,14,7,0,0.55);
    paint(b,express ? steel : taxi,0.22,0.74);
    b.sphere(0,0.38,-0.42,width*0.82,express?0.59:0.86,len*0.58,14,5,0,0.31);
    for (const side of [-1,1]) {
      paint(b,ink,0.26,0.51);
      b.boxF(side*width*0.94,0,-0.05,0.21,0,0,0,0.17,0,0,0.10,len*0.69);
      for (const end of [-1,1]) {
        const x = side*(width+0.09), z = len*0.49*end;
        paint(b,steel,0.21,0.56);
        b.cyl(x,-0.28,z,0.39,0.43,0.35,10,true,true);
        paint(b,hue,0.19,0,4.8);
        b.cyl(x,-0.33,z,0.34,0.36,0.08,10,true,false);
        b.cyl(x,0.045,z,0.45,0.42,0.082,10,false,false);
      }
      paint(b,hue,0.19,0,3.8);
      b.cylP(side*(width+0.22),0.04,-len*0.72,side*(width+0.22),0.16,len*0.63,0.036,0.069,5,false);
      b.cylP(side*0.75,-0.30,1.3,side*0.66,-0.34,-1.4,0.048,0.048,5,false);
      paint(b,white,0.16,0,7.8);
      b.cylP(side*0.08,-0.024,len,side*0.85,0.02,len*0.69,0.052,0.095,5,false);
      paint(b,ink,0.18,0.68);
      b.cylP(side*0.66,0.1,-len*0.68,side*0.66,0.15,-len*0.95,0.32,0.26,8,true);
      paint(b,tail,0.13,0,7.6);
      b.cylP(side*0.66,0.15,-len*0.95,side*0.66,0.15,-len*0.99,0.21,0.18,8,true);
      b.cylP(0,0,-len,side*0.95,0.21,-len*0.69,0.055,0.055,5,false);
      if (!express) {
        paint(b,taxi,0.3,0,2.6);
        for(let j=0;j<5;j++) b.box(side*1.14-0.036,0.34,j*0.53-1.52,side*1.14+0.036,0.51,j*0.53-1.2);
      }
    }
    return b.toGeometry();
  }
  // Curvas continuas de retorno en extremos de avenidas, muestreadas por longitud.
  function corridors(scene) {
    for (const ns of [false,true]) {
      const streets = ns ? C.xs : C.zs, widths = ns ? C.xw : C.zw;
      for (let i=0;i<streets.length;i++) {
        if (widths[i]<10 && i%3!==1) continue;
        const lo = (ns ? C.Z0 : C.X0)+42, hi = (ns ? C.Z1 : C.X1)-42;
        const r = widths[i]>8 ? 5.15 : 2.65, path = [];
        const off = streets[i], h = (ns ? 54 : 40) + (i%3)*3.3;
        for (const dir of [1,-1]) for (let k=0;k<=12;k++) {
          const phase = Math.PI*k/12, bend = Math.sin(phase);
          const along = dir>0 ? hi+25*bend : lo-25*bend;
          const across = off + dir*r*Math.cos(phase);
          path.push(new T.Vector3(ns?across:along,h+dir*1.45*Math.cos(phase),ns?along:across));
        }
        const curve = new T.CatmullRomCurve3(path,true);
        curve.arcLengthDivisions = 900;
        const length = curve.getLength(), n = G.qualityName==='bajo'?5:8;
        for (let k=0;k<n;k++) A.lines.push({ curve, length, speed: 17 + i*0.72,
          start:(k+(i*0.371+(ns?0.33:0))%1)/n, type:(k+i)%3===1?1:0, avoid:0 });
      }
    }
    for (let i=0;i<2;i++) {
      const fleet = new T.InstancedMesh(shuttle(!i),G.Shaders.mats.props,A.lines.length);
      fleet.name = i ? 'Aerotaxis' : 'Coches de la vía aérea';
      fleet.instanceMatrix.setUsage(T.DynamicDrawUsage);
      fleet.frustumCulled=false; fleet.count=0;
      fleet.layers.set(G.L.HIDEPROBE);
      vehicles.push(fleet); scene.add(fleet);
    }
  }

  function blimpHull() {
    const b = W.newBuilder('prop', 7400);
    const profile = [[0,-35],[3,-33],[6.8,-27],[9.7,-16],[10.6,-5],[10.55,7],[9.7,17],[7.9,24],[4.3,29],[0,30]];
    b.setM(G.Geo.mat(0,0,0,0,1,1,1,Math.PI/2));
    for (let i=1;i<profile.length;i++) {
      paint(b,i===3||i===7 ? steel : ink,0.24,0.48);
      b.lathe(profile.slice(i-1,i+1),0,0,0,32);
      const [r,z] = profile[i];
      if (r>4) {
        paint(b,i%2?blue:pink,0.23,0,2.3);
        b.cyl(0,z-0.1,0,r+0.11,r+0.11,0.23,32,false,false);
      }
    }
    b.setM(null);
    // Largueros y balizas a ambos lados de la envolvente.
    for (const s of [-1,1]) {
      for (const a of [-0.60,0.56,1.18]) {
        paint(b,a<0?blue:pink,0.21,0,2.0);
        for (let i=1;i<profile.length-1;i++) {
          const [u,z]=profile[i-1],[v,q]=profile[i];
          b.cylP(s*u*Math.cos(a),u*Math.sin(a),z,s*v*Math.cos(a),v*Math.sin(a),q,0.102,0.10,6,false);
        }
      }
      paint(b,steel,0.3,0.63);
      b.boxF(s*7.6,0,-27,5.7,0,-3.4*s,0,0.25,0,0,0,3.7);
      b.boxF(0,s*7.3,-27,0.3,0,0,0,6,-3.6*s,0,0,3.8);
      paint(b,pink,0.3,0,2.9);
      b.cylP(0,s*3,-28,0,s*13.3,-34.5,0.19,0.19,6,false);
      paint(b,ink,0.21,0.71);
      b.cylP(9*s,-5.2,-4,9*s,-5.2,-15,2.05,1.75,16,true);
      paint(b,blue,0.18,0,4.3);
      for(let j=0;j<4;j++) b.cylP(9*s,-5.2,-14+j,9*s,-5.2,-14.3+j,2,2,16,false);
      b.cylP(9*s,-5.2,-15,9*s,-5.2,-15.4,1.47,1.28,16,true);
    }
    paint(b,ink,0.3,0.62);
    b.sphere(0,-10,3,3.2,2.8,12,18,9);
    paint(b,white,0.18,0,2.8);
    for(let i=-5;i<=5;i++) b.box(-2.98,-11.48,i*1.19+3,2.98,-10.86,i*1.19+3.84);
    paint(b,pink,0.14,0,4.7,2);
    b.sphere(0,10.72,0,0.45,0.45,0.45,8,4);
    return b.toGeometry();
  }
  function display(name,sub,hue) {
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#050820';ctx.fillRect(0,0,1024,256);
    ctx.fillStyle=hue;ctx.fillRect(0,0,1024,9);ctx.fillRect(0,248,1024,8);
    for (let j=0;j<6;j++) {
      ctx.fillStyle=j<3?'#ff31af':hue;
      ctx.fillRect(36+j*6,49+j*24,134-j*12,14);
    }
    ctx.fillStyle='#e1fbff';ctx.font='italic 900 116px Arial';ctx.fillText(name,198,148,797);
    ctx.fillStyle=hue;ctx.font='bold 39px Arial';ctx.fillText(sub,203,213,785);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    return new T.MeshBasicMaterial({map:tex,color:new T.Color().setScalar(2.25)});
  }
  function liners(scene) {
    const geo=blimpHull(), screen=new T.PlaneGeometry(29,7.25);
    const options=[
      ['ONECUBE','L Í N E A   0 1     /     B A H Í A','#10ebff',880,720,124,0.9],
      ['MIAU','C A F É     /     2 4   H','#ff50a8',810,630,165,4.22],
      ['PRISMA','V U E L O S   N O C T U R N O S','#25ffca',530,450,226,1.75],
      ['AURORA','O N E C U B E','#ff63ac',315,325,245,3.53]
    ];
    for (const [name,line,hue,rx,rz,y,a] of options) {
      const ship=new T.Mesh(geo,G.Shaders.mats.props), label=display(name,line,hue);
      ship.name='Dirigible '+name; ship.layers.set(G.L.HIDEPROBE);
      for (const s of [-1,1]) {
        const panel=new T.Mesh(screen,label); panel.rotation.y=s*Math.PI/2;
        panel.position.set(10.86*s,0,-0.4); panel.layers.set(G.L.HIDEPROBE); ship.add(panel);
      }
      A.liners.push({ship,rx,rz,y,a}); scene.add(ship);
    }
  }
  A.init = scene => { corridors(scene); liners(scene); };
  A.update = function(dt,t) {
    const eye=G.Render.camera.position, player=G.Player;
    for (const fleet of vehicles) fleet.count=0;
    for (const r of A.lines) {
      const u=(t*r.speed/r.length+r.start)%1;
      r.curve.getPointAt(u,point);
      if (eye.distanceToSquared(point)>510*510) continue;
      r.curve.getTangentAt(u,tangent);
      const distance=M.dist2(player.x,player.z,point.x,point.z);
      if (distance>64*64) r.avoid=0;
      else if (!r.avoid) r.avoid=player.y>point.y?-1:1;
      point.y+=0.55*Math.sin(t*1.08+32*r.start)+r.avoid*7*M.smooth(64,12,Math.sqrt(distance));
      temp.position.copy(point);
      temp.rotation.set(-Math.asin(tangent.y),Math.atan2(tangent.x,tangent.z),
        0.035*Math.sin(1.8*t+r.start*25),'YXZ');
      temp.updateMatrix();
      const mesh=vehicles[r.type];
      mesh.setMatrixAt(mesh.count++,temp.matrix);
    }
    for(const fleet of vehicles) fleet.instanceMatrix.needsUpdate=true;
    for(const r of A.liners) {
      const a=r.a+t*8/r.rx;
      r.ship.position.set(r.rx*Math.cos(a),r.y+3*Math.sin(2*a+t*0.16),r.rz*Math.sin(a));
      r.ship.rotation.set(0.01*Math.sin(t*0.45),Math.atan2(-r.rx*Math.sin(a),r.rz*Math.cos(a)),0.035*Math.cos(a),'YXZ');
    }
  };
})();
