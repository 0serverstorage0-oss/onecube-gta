// ONECUBE — proyecciones volumétricas de luz sobre los barrios.
(function () {
  'use strict';
  const G = window.G, T = window.THREE, M = G.M, C = G.City, W = G.World;
  const H = G.Hologramas = { sites: [] };
  const vertex = /* glsl */`
    attribute vec2 aInk;
    uniform float uTime;
    varying vec3 vLocal, vRay, vNormalW;
    varying vec2 vInk;
    varying float vScan;
    void main() {
      vec3 p = position;
      float t = uTime + dot(instanceMatrix[3].xz,vec2(0.015,0.045));
      #if SHAPE == 0
        float w = smoothstep(-0.48,0.86,-p.x);
        p.z += w*0.26*sin(4.2*p.x - 2.6*t);
        p.x += 0.16*sin(t*0.64);
        p.y += 0.04*cos(t*1.74+p.x*3.7);
      #elif SHAPE == 1
        float w = max(0.0,0.19-p.y);
        p.xz *= 1.0 + 0.085*sin(2.9*t-2.1*p.y);
        p.xz += w*0.15*vec2(sin(2.3*t+4.2*p.y+p.z*4.0),cos(1.7*t+3.6*p.y+p.x*3.7));
        p.y += 0.065*sin(2.9*t);
      #else
        float c = cos(t*0.52), s = sin(t*0.52);
        p.xz = mat2(c,-s,s,c)*p.xz;
      #endif
      p.y += 0.044*sin(t*1.3);
      vLocal = position;
      vInk = aInk;
      vec4 wp = instanceMatrix*vec4(p,1.0);
      vRay = cameraPosition-wp.xyz;
      vScan = wp.y*27.0 - uTime*4.7;
      vNormalW = mat3(instanceMatrix)*normal;
      gl_Position = projectionMatrix*viewMatrix*wp;
    }`;
  const fragment = /* glsl */`
    uniform float uTime, uNight;
    uniform vec4 uFogP;
    uniform vec3 uColor, uAlt;
    varying vec3 vLocal, vRay, vNormalW;
    varying vec2 vInk;
    varying float vScan;
    void main() {
      float d=length(vRay);
      float rim=pow(1.0-abs(dot(normalize(vRay),normalize(vNormalW))),2.0);
      float sweep=smoothstep(0.90,1.0,sin(8.0*vLocal.y-2.8*uTime));
      float line=sin(vScan)*(1.0-smoothstep(1.0,4.5,fwidth(vScan)));
      float ink=vInk.x;
      #if SHAPE == 0
        vec2 scale=vLocal.xy*vec2(9.0,14.0);
        scale.x+=floor(scale.y)*0.5;
        float pattern=1.0-smoothstep(0.012,0.072,abs(length(fract(scale)-0.5)-0.45));
        ink+=0.135*pattern;
      #endif
      float fade=(1.0-smoothstep(145.0,295.0,d))*exp(-uFogP.x*d);
      vec3 hue=mix(uColor,uAlt,vInk.y);
      hue=mix(hue,vec3(0.8,1.0,1.0),0.2*rim+0.11*sweep);
      float intensity=(0.41+rim+0.16*line+0.39*sweep)*ink*(2.5-uNight);
      gl_FragColor=vec4(hue*intensity,fade*0.69);
    }`;
  function ring(b,r,y,w,n=48) {
    for (let j=0;j<n;j++) {
      const a=M.TAU*j/n, d=a+M.TAU/n;
      b.cylP(r*Math.cos(a),y,r*Math.sin(a),r*Math.cos(d),y,r*Math.sin(d),w,w,4,false);
    }
  }
  function koi(b) {
    // Cuerpo ahusado, abanico caudal, radios de las aletas y barbillones.
    b.set('aInk',0.52,0.06);
    b.setM(G.Geo.mat(0,0,0,0,1,1,0.68,0,-Math.PI/2));
    b.lathe([[0,-0.79],[0.05,-0.73],[0.076,-0.58],[0.21,-0.23],[0.28,0.1],
      [0.235,0.38],[0.17,0.56],[0.077,0.7],[0,0.71]],0,0,0,26);
    b.setM(null);
    for (const s of [-1,1]) {
      b.set('aInk',2.4,1);
      b.sphere(0.505,0.089,0.126*s,0.051,0.051,0.024,12,8);
      b.set('aInk',1.3,0.4);
      b.tube([[0.68,-0.03,s*0.03],[0.76,-0.07,s*0.11],[0.72,-0.16,s*0.19],[0.61,-0.18,s*0.21]],0.007,5);
      for(let k=0;k<=12;k++) {
        const f=k/12;
        b.set('aInk',k%4===0?1.26:0.6,0.89);
        b.tube([[-0.63,0,0],[-0.78,s*(0.03+f*0.14),0],[-0.86-0.27*f,s*(0.015+f*0.35),0]],0.008,4);
        b.set('aInk',0.78,0.78);
        b.cylP(0.27,-0.055,0.14*s,0.11-0.25*f,-0.32+0.07*f,s*(0.33+0.09*f),0.014,0.003,4,false);
      }
    }
    for (let k=0;k<18;k++) {
      const x=0.21-0.033*k;
      b.set('aInk',0.66,0.96);
      b.cylP(x,0.165,0,x-0.16,0.27+0.15*Math.sin(k/17*Math.PI),0,0.014,0.004,4,false);
    }
  }
  function jelly(b) {
    b.set('aInk',0.48,0.13);
    b.sphere(0,0.16,0,0.59,0.50,0.59,38,18,0,0.55);
    b.set('aInk',0.88,0.85);
    b.sphere(0,0.23,0,0.31,0.21,0.31,20,10);
    b.set('aInk',1.35,0.57); ring(b,0.58,0.1,0.009);
    for (let k=0;k<18;k++) {
      const a=k*M.TAU/18, dx=Math.sin(a), dz=Math.cos(a);
      const pts=[],tentacle=[];
      for(let j=0;j<=10;j++) {
        const f=j/10, h=1.67*f, r=0.59*Math.sin(h);
        pts.push([r*dx,0.16+0.50*Math.cos(h),r*dz]);
        const width=0.44-0.27*f+0.05*Math.sin(f*8+k);
        tentacle.push([dx*width,0.14-f*(k%2?0.84:1.23),dz*width]);
      }
      b.set('aInk',0.84,k%3?0.31:1); b.tube(pts,0.005,3);
      b.set('aInk',1.12,k%2?0.86:0.25); b.tube(tentacle,k%2?0.011:0.007,4);
      b.sphere(...tentacle[10],0.017,0.017,0.017,5,4);
    }
  }
  function planet(b) {
    b.set('aInk',0.48,0.1); b.sphere(0,0,0,0.44,0.44,0.44,24,18);
    for(let j=-4;j<=4;j++) {
      b.set('aInk',0.66,0.32); ring(b,Math.sqrt(0.194-j*j*0.01),j*0.1,0.005,28);
    }
    b.setM(G.Geo.mat(0,0,0,0,1,1,1,-0.24,0.37));
    for (const r of [0.59,0.65,0.69,0.82]) { b.set('aInk',0.9,r>0.65?1:0);ring(b,r,0,0.009); }
    b.set('aInk',1.6,0.83); b.sphere(0.82,0,0,0.084,0.084,0.084,10,7);
    b.setM(null);
  }
  function bolt(b) {
    b.set('aInk',1.04,0.15);
    b.tube([[0.15,0.55,0],[-0.23,0.01,0],[0.23,0.01,0],[-0.15,-0.55,0]],0.062,7);
    b.setM(G.Geo.mat(0,0,0,0,1,1,1,Math.PI*0.5));
    b.set('aInk',0.95,1);ring(b,0.71,0,0.024);ring(b,0.77,0,0.009);
    b.setM(null);
  }
  H.init = scene => {
    const groups = [[],[],[],[]];
    const place=(type,x,y,z,scale,yaw=0)=>{
      const site={type,x,y,z,scale,yaw};groups[type].push(site);H.sites.push(site);
    };
    // Evitar el eje de la fuente y la zona de aterrizaje de la torre.
    place(0,-77,8.2,-73,8.4,0.11);place(1,-28,9.6,-69,5.9,-0.12);
    place(2,-75,13.7,-101,5.7);
    for (const b of C.blocks) {
      if(b.kind==='parque') place((b.i+b.j)%3,b.cx,19,b.cz,11.5);
      if(b.kind==='parking') place(2,b.cx,13.5,b.cz,7);
      if(b.kind==='gasolinera') place(3,b.cx,10.5,b.cz+(b.j===2?-6:6),4.2);
    }
    // Las luminarias se proyectan desde estaciones de la avenida, sobre la calzada.
    for (let i=1;i<C.NX;i+=2) for (let j=1;j<C.NZ;j+=3) {
      if(i===5 && j===4) continue;
      place((i+j)%4,C.xs[i],16.7,C.zs[j],5.4,(i+j)%3*1.17);
    }
    place(0,-735,28,34,22,Math.PI/2);
    place(1,-211,22,C.QUAY_Z-19,12.8);
    place(0,1550,15,-349,13);
    const colors=[[0x04eaff,0xff5487],[0xff19b9,0x3299ff],[0x456cff,0x25ffcb],[0x25ffab,0x21caff]];
    for (const site of H.sites) {
      const {type,x,y,z,scale}=site, color=M.hex(colors[type][0]);
      const b=W.B('prop',x,z);
      G.Kit.pset(b,color,0.2,0,2.3,3);
      // Sin columna física a través de cruces, solo anillos suspendidos.
      const by=y-scale*(type===1?1.37:0.95);
      for (let i=0;i<24;i++) {
        if (i%8===7) continue;
        const a=i*M.TAU/24,d=a+M.TAU/24,r=scale*0.31;
        b.cylP(x+r*Math.cos(a),by,z+r*Math.sin(a),x+r*Math.cos(d),by,z+r*Math.sin(d),0.026,0.026,4,false);
      }
      G.Kit.cone(W.B('cone',x,z),x,by,z,0.13*scale,0.54*scale,by-y,1.1,color);
      W.addLight(x,Math.min(6,by),z,13,color,0.82);
    }
    const shapes=[koi,jelly,planet,bolt];
    for(let type=0;type<groups.length;type++) {
      const b=new G.Geo.Builder({aInk:2},6400);
      shapes[type](b);
      const mat=new T.ShaderMaterial({
        side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,blending:T.AdditiveBlending,
        defines:{SHAPE:type},vertexShader:vertex,fragmentShader:fragment,
        uniforms:{uTime:G.uni.uTime,uNight:G.uni.uNight,uFogP:G.uni.uFogP,
          uColor:{value:new T.Color(colors[type][0])},uAlt:{value:new T.Color(colors[type][1])}}
      });
      const mesh=new T.InstancedMesh(b.toGeometry(),mat,groups[type].length);
      mesh.name='Holograma · '+['Koi','Medusa','Órbita','Carga'][type];
      mesh.layers.set(G.L.HIDEPROBE);
      groups[type].forEach((s,i)=>mesh.setMatrixAt(i,new T.Matrix4().fromArray(G.Geo.mat(s.x,s.y,s.z,s.yaw,s.scale))));
      mesh.computeBoundingSphere();mesh.boundingSphere.radius+=15;
      scene.add(mesh);
    }
  };
})();
