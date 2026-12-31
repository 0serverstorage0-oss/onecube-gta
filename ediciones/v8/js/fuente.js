// ONECUBE — agua de la Plaza del Sol. Tres llamadas para el vaso, los arcos y las gotas.
(function () {
  'use strict';
  const G = window.G, T = window.THREE, M = G.M;
  const waterVertex = G.Shaders.wakeGLSL + /* glsl */`
varying vec3 vPos, vWorld;
void main() {
  vPos = position;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  if (uWakeArea.w == 2.0) vWorld.y += gLocalWake(vWorld.xz).w * 0.85;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;
  const waterFragment = G.Shaders.wakeGLSL + /* glsl */`
varying vec3 vPos, vWorld;
uniform sampler2D uN, uReflTex, uLegs;
uniform vec2 uFrame;
uniform float uWading, uRain;
uniform vec3 uVisitor;
uniform mat4 uReflMat;
uniform vec3 uDayLight, uLightDir, uLightCol, uSkyZen, uSkyHor;
uniform float uTime, uNight, uReflOn, uCount, uImpact;
void main() {
  vec2 p = vPos.xz;
  float t = uTime, r = length(p);
  vec3 eye = normalize(cameraPosition - vWorld);
  vec2 uv = p + 0.06*sin(p.yx*2.4+t*0.9);
  vec3 a = texture2D(uN, uv * 0.44 + t * vec2(0.042, -0.058)).rgb;
  vec3 b = texture2D(uN, uv * 0.68 + t * vec2(-0.063, 0.035)).rgb;
  vec4 foot = uWakeArea.w == 2.0 ? gLocalWake(vWorld.xz) : vec4(0.0);
  vec2 slope = (a.rg + b.rg - 1.0) * (0.31 + 0.14*uRain) + foot.xy*1.7;
  slope += 0.015 * vec2(sin(3.7*p.y+1.8*t),cos(3.9*p.x-1.65*t));
  float froth = 0.0;
  // Los tres surtidores próximos contribuyen sus propias ondas radiales.
  float sector = 6.2831853 / uCount, k = floor(atan(p.x, p.y) / sector + 0.5);
  for (int i = -1; i <= 1; ++i) {
    float ang = (k + float(i)) * sector;
    vec2 delta = p - uImpact * vec2(sin(ang), cos(ang));
    float d = max(0.001, length(delta));
    float amp = exp(-0.78*d);
    float waves = sin(d * 14.0 - t * 11.0 + a.r * 1.4) + 0.45*sin(d*21.0 - t*14.0);
    slope += delta / d * waves * 0.21 * amp;
    froth += smoothstep(0.10, 0.72, (1.0 - smoothstep(0.05, 0.84, d + 0.35*(a.b-0.5))) * (a.b + b.r*0.6));
  }
  slope += p/r * 0.016 * sin(16.0*r + 7.0*t);
  vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
  vec3 R = reflect(-eye, N);
  float fres = 0.02 + 0.98*pow(1.0 - clamp(dot(eye, N), 0.0, 1.0), 5.0);
  vec3 reflected = mix(uSkyHor, uSkyZen, clamp(R.y, 0.0, 1.0));
  if (uReflOn > 0.5) {
    vec4 ref = uReflMat * vec4(vWorld.x, 0.0, vWorld.z, 1.0);
    vec2 st = ref.xy / max(0.001, ref.w);
    st += slope * 0.11;
    vec2 valid = smoothstep(vec2(0.0), vec2(0.034), min(st,1.0-st));
    reflected = mix(reflected, textureLod(uReflTex, clamp(st, 0.003, 0.997), 0.6 + length(slope)*3.0).rgb, valid.x*valid.y);
  }
  // Reflejo del sol de la escultura, visible también sin reflejos planos.
  vec2 sun = p + R.xz * (9.75 / max(0.1, R.y));
  float warm = 1.0 - smoothstep(1.6, 3.7, length(sun));
  reflected += vec3(1.4, 0.22, 0.11) * warm;
  float glint = pow(max(0.0, dot(uLightDir, R)), 220.0);
  // Refracción aire-agua (n = 1.333), teselas de cerámica y luz concentrada en el fondo.
  vec3 ray = refract(-eye,N,0.75);
  vec2 floorP = p + ray.xz*(0.53/max(0.2,-ray.y));
  vec2 tile = floorP*3.8;
  vec2 local = abs(fract(tile)-0.5);
  vec2 fw = max(vec2(0.002), fwidth(tile)*0.52);
  vec2 seams = smoothstep(vec2(0.468)-fw,vec2(0.479)+fw,local);
  float joint = max(seams.x,seams.y) * (1.0 - smoothstep(0.21,0.52,length(fw)));
  vec2 cell = floor(tile);
  float tint = fract(52.982 * fract(dot(cell, vec2(0.06711,0.00584))));
  vec2 cUV = floorP*0.34 + 0.04*sin(floorP.yx*3.2+t);
  vec2 ca = texture2D(uN, cUV + t*vec2(0.04,0.01)).rg;
  vec2 cb = texture2D(uN, cUV.yx - t*vec2(0.02,0.05)).rg;
  float caustic = pow(max(0.0,1.0 - abs(ca.r - cb.g)),22.0) * (0.4 + 0.6*ca.g);
  vec3 ceramic = mix(vec3(0.011,0.096,0.145),vec3(0.025,0.32,0.35),0.28+0.45*tint);
  vec3 base = ceramic * (0.78 + 0.94*caustic - joint*0.41) * (uDayLight + vec3(0.2,0.64,0.86));
  if (uWading > 0.0) {
    float shadow = 1.0 - smoothstep(0.13,0.75,length(floorP - uVisitor.xz));
    base *= 1.0-0.51*shadow;
    vec2 legUV = gl_FragCoord.xy / uFrame + slope * 0.024 + 0.009*eye.xy;
    vec4 legs = texture2D(uLegs, clamp(legUV,0.002,0.998));
    base = mix(base, legs.rgb * vec3(0.33,0.75,0.85) + vec3(0.008,0.026,0.04), legs.a*0.92);
  }
  float edge = exp(-max(0.0,9.28-r)*3.9) + exp(-max(0.0,r-3.30)*3.5);
  vec3 col = mix(base, reflected, 0.11 + fres*0.86);
  col += vec3(0.01, 0.47, 0.82) * edge * (0.28 + 0.72*uNight) + glint * uLightCol * 1.8;
  float foam = clamp(froth + 0.94*foot.b,0.0,1.0);
  float bubbles = texture2D(uN, p*2.6 + vec2(t*0.12,-0.07*t) + slope*0.22).b;
  col = mix(col, vec3(0.5,0.89,1.0)*(0.7 + uDayLight), foam*smoothstep(0.12,0.78,bubbles + foam*0.12));
  gl_FragColor = vec4(col, 1.0);
}`;
  const jetVertex = /* glsl */`
attribute vec4 aJet;
uniform float uTime, uScale, uImpact;
varying float vFade, vLight;
void main() {
  // position.xy indica el eje radial de la boquilla, z el tiempo de vuelo.
  float phase = fract(aJet.x + uTime / position.z);
  float t = phase * position.z;
  vec2 p = position.xy * mix(8.55, uImpact, phase);
  p += aJet.yz * phase * (0.2 + phase * 0.13);
  float y = 4.905 * t * (position.z - t) + 0.09*(1.0 - phase);
  vec4 view = modelViewMatrix * vec4(p.x, y, p.y, 1.0);
  gl_Position = projectionMatrix * view;
  float size = (0.017 + aJet.w * 0.06) * uScale / max(0.4, -view.z);
  gl_PointSize = clamp(size, 1.0, 48.0);
  vFade = min(1.0, size) * (0.34 + 0.36*aJet.w) * smoothstep(0.0, 0.38, phase);
  vLight = 0.5 + 0.5 * sin(t * 23.0 + aJet.x * 241.0);
}`;
  const jetFragment = /* glsl */`
uniform vec3 uDayLight;
varying float vFade, vLight;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float mask = 1.0 - smoothstep(0.14, 1.0, dot(q, q));
  vec3 c = mix(vec3(0.025, 0.37, 0.66), vec3(0.68, 1.04, 1.27), vLight);
  c *= vec3(0.5, 0.68, 0.85) + uDayLight * 0.73;
  gl_FragColor = vec4(c + pow(vLight, 20.0) * 0.55, mask * vFade);
}`;

  // Un mismo tubo paramétrico para cada caño. Al perder velocidad cerca del
  // ápice aumenta la sección del chorro y empieza a romperse en gotas.
  const flowVertex = /* glsl */`
attribute vec3 aNozzle;
uniform float uTime, uImpact;
varying float vTravel, vEdge;
void main() {
  float t = position.x, h = 4.905 * aNozzle.z * aNozzle.z;
  vec3 axis = vec3(aNozzle.x, 0.0, aNozzle.y);
  vec3 tangent = normalize(axis * (uImpact - 8.55) + vec3(0.0, h*(1.0-2.0*t)-0.09, 0.0));
  vec3 side = vec3(axis.z, 0.0, -axis.x);
  vec3 n = side * position.y + cross(tangent, side) * position.z;
  float ripple = sin(131.0*t + 6.0*axis.z - uTime*7.8) * 0.006;
  vec3 p = axis * mix(8.55, uImpact, t) + n*(0.034 + 0.017*sin(3.14159*t) + ripple);
  p.y += (h*t + 0.09)*(1.0-t);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vEdge = 1.0 - abs(dot(n, normalize(cameraPosition - wp.xyz)));
  vTravel = t;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
  const flowFragment = /* glsl */`
varying float vTravel, vEdge;
uniform float uTime;
uniform vec3 uDayLight;
void main() {
  float ripple = sin(vTravel*152.0-uTime*16.0) * 0.09;
  vec3 c = mix(vec3(0.035,0.33,0.55), vec3(0.73,1.22,1.54), vEdge + ripple);
  gl_FragColor = vec4(c + 0.4*uDayLight, (0.68 + 0.32*vEdge) * (1.0 - smoothstep(0.49, 0.97, vTravel)));
}`;

  G.Fuente = {
    floor(x, z) {
      const f = G.City.pool;
      if (!f || Math.abs(x-f.x)>11.55 || Math.abs(z-f.z)>11.55) return -Infinity;
      const r = Math.hypot(x-f.x,z-f.z);
      if (r > 11.55) return -Infinity;
      return f.base + (r > 10.96 ? 0.22 : r > 10.4 ? 0.46 : r > 9.3 ? 0.7 : r > 8.94 ? 0.47 : r > 8.75 ? 0.24 : 0);
    },
    depth(x, y, z) {
      const f = G.City.pool;
      if (!f || y >= f.y || Math.abs(x-f.x)>9.3) return 0;
      const d2 = M.dist2(x,z,f.x,f.z);
      return d2 > 3.22*3.22 && d2 < 9.3*9.3 ? f.y-y : 0;
    },
    init(scene, f) {
      const u = G.uni, rng = new M.RNG(238), impact = 4.65;
      const uniforms = { uN: { value: G.Tex.waterNormal }, uCount: { value: f.ring },
        uScale: { value: 720 }, uImpact: { value: impact }, uWading: {value: 0}, uLegs: {value:null},
        uFrame: {value:new T.Vector2()}, uVisitor: {value:new T.Vector3()} };
      for (const name of ['uTime', 'uDayLight', 'uNight', 'uLightCol', 'uLightDir', 'uSkyZen', 'uSkyHor',
        'uReflOn', 'uReflTex', 'uReflMat', 'uRain', 'uWakeArea', 'uWakeTex']) uniforms[name] = u[name];
      const pool = new T.Mesh(new T.RingGeometry(3.18, 9.32, G.Q.planar ? 224 : 136, G.Q.planar ? 45 : 28).rotateX(-Math.PI/2),
        new T.ShaderMaterial({ uniforms, vertexShader: waterVertex, fragmentShader: waterFragment }));
      pool.name = 'Plaza del Sol · agua';
      pool.position.set(f.x, f.y, f.z);
      pool.layers.set(G.L.NOMIRROR);
      scene.add(pool);

      // Dibujar solo la parte sumergida del personaje en una textura pequeña
      // evita una segunda pasada por la ciudad y permite deformar la silueta.
      const actor = scene.getObjectByName('Capibara');
      let target, legs;
      this.refract = (renderer, camera) => {
        const p = G.Player;
        uniforms.uWading.value = 0;
        if (!actor?.visible || !this.depth(p.x,p.y,p.z) || camera.position.distanceToSquared(pool.position)>55*55) return;
        if (!target) {
          target = new T.WebGLRenderTarget(640,384);
          uniforms.uLegs.value = target.texture;
          legs = new T.MeshBasicMaterial({map:actor.material.map});
          legs.onBeforeCompile = shader => {
            shader.vertexShader = 'varying float vHeight;\n' + shader.vertexShader.replace('#include <project_vertex>',
              '#include <project_vertex>\n vHeight=(modelMatrix*vec4(transformed,1.0)).y;');
            shader.fragmentShader = 'varying float vHeight;\n' + shader.fragmentShader.replace('#include <map_fragment>',
              'if (vHeight > '+f.y.toFixed(3)+') discard;\n#include <map_fragment>');
          };
        }
        uniforms.uWading.value = 1;
        uniforms.uVisitor.value.set(p.x-f.x,p.y,p.z-f.z);
        uniforms.uFrame.value.set(G.Render.stats.w, G.Render.stats.h);
        const old = actor.material, mask = camera.layers.mask, alpha = renderer.getClearAlpha();
        const layers = actor.layers.mask, previous = renderer.getRenderTarget();
        try {
          actor.layers.enable(29); camera.layers.set(29); actor.material = legs;
          renderer.setClearAlpha(0); renderer.setRenderTarget(target);
          renderer.render(scene, camera);
        } finally {
          actor.material = old; camera.layers.mask = mask; actor.layers.mask = layers;
          renderer.setClearAlpha(alpha); renderer.setRenderTarget(previous);
        }
      };

      const pos = [], jets = [], outlets = [], count = G.qualityName === 'bajo' ? 340 : 540;
      const tube = [], nozzle = [], index = [], segments = 44, sides = 7;
      for (let i = 0; i < f.ring; i++) {
        const a = M.TAU*i/f.ring, dx = Math.sin(a), dz = Math.cos(a);
        const travel = Math.sqrt(8*f.h*(i%2 ? 0.56 : 0.92)/9.81);
        outlets.push({ x: f.x + dx*impact, z: f.z + dz*impact });
        for (let j = 0; j <= segments; j++) for (let s = 0; s < sides; s++) {
          const angle = M.TAU*s/sides, k = tube.length/3, next = s === sides-1 ? k+1-sides : k+1;
          tube.push(j/segments, Math.cos(angle), Math.sin(angle));
          nozzle.push(dx, dz, travel);
          if (j < segments) index.push(k, next, k+sides, k+sides, next, next+sides);
        }
        for (let j = 0; j < count; j++) {
          const spread = 0.12 + rng.next() ** 3;
          pos.push(dx, dz, travel * (1 + rng.range(-0.036, 0.036)*spread));
          jets.push(j/count, rng.range(-spread, spread), rng.range(-spread, spread), rng.next());
        }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('aJet', new T.Float32BufferAttribute(jets, 4));
      geo.boundingSphere = new T.Sphere(new T.Vector3(0, 2, 0), 10);
      const arc = new T.Points(geo, new T.ShaderMaterial({ uniforms, vertexShader: jetVertex,
        fragmentShader: jetFragment, transparent: true, depthWrite: false }));
      arc.name = 'Plaza del Sol · surtidores';
      arc.position.copy(pool.position);
      arc.layers.set(G.L.FX); arc.renderOrder = 9;
      scene.add(arc);
      const core = new T.BufferGeometry();
      core.setAttribute('position', new T.Float32BufferAttribute(tube, 3));
      core.setAttribute('aNozzle', new T.Float32BufferAttribute(nozzle, 3));
      core.setIndex(index);
      core.boundingSphere = geo.boundingSphere;
      const flow = new T.Mesh(core, new T.ShaderMaterial({ uniforms, vertexShader: flowVertex,
        fragmentShader: flowFragment, transparent: true, depthWrite: false }));
      flow.name = 'Plaza del Sol · chorros';
      flow.position.copy(pool.position);
      flow.layers.set(G.L.FX); flow.renderOrder = 8;
      scene.add(flow);
      return (dt, distance2, scale) => {
        uniforms.uScale.value = scale;
        flow.visible = arc.visible = distance2 < 180 * 180;
        if (distance2 > 78 * 78) return;
        for (const p of outlets) {
          if (Math.random() < dt * 27) G.FX.emit('spray', p.x, f.y + 0.05, p.z, 3, 0, 1.65, 0, 1.3, f.y, 0.34);
          if (Math.random() < dt * 5) G.FX.emit('mist', p.x, f.y + 0.2, p.z, 1, 0, 0.7, 0, 0.5, f.y, 0.55);
        }
      };
    }
  };
})();
