// ONECUBE — cielo, sol/luna, nubes y modelo de iluminación según la hora y el clima.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M;
  const uni = G.uni;
  const Sky = G.Sky = {};

  const sunDir = new THREE.Vector3(0, 1, 0), moonDir = new THREE.Vector3(0, 1, 0), lightDir = new THREE.Vector3(0, 1, 0);
  Sky.sunDir = sunDir; Sky.moonDir = moonDir; Sky.lightDir = lightDir;
  Sky.state = { sunY: 1, day: 1, night: 0, dusk: 0, sunI: 5, moonI: 0, exposure: 0.56, lampOn: 0, usingMoon: false };

  const SUN_TILT = 0.42, MOON_TILT = 0.22;
  // Ángulo solar continuo: amanece a las 7:00 por el este, se pone a las 20:00 sobre el mar (oeste)
  function sunAngle(t) {
    t = ((t % 24) + 24) % 24;
    if (t >= 7 && t <= 20) return ((t - 7) / 13) * Math.PI;
    const tn = t < 7 ? t + 24 : t;
    return Math.PI + ((tn - 20) / 11) * Math.PI;
  }

  const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;
  const SKY_FRAG = /* glsl */`
varying vec3 vDir;
uniform vec3 uMoonDir;
uniform vec3 uSkyZen;
uniform vec3 uSkyHor;
uniform vec3 uSunCol;
uniform vec3 uSunGlow;
uniform vec3 uMoonCol;
uniform vec3 uCloudLit;
uniform vec3 uCloudDark;
uniform vec4 uCloud;      // cobertura, suavidad, opacidad, cirros
uniform vec2 uCloudOff;
uniform float uStars;
uniform float uTime;
uniform float uProbePass;
uniform float uLightning;
uniform float uHaze;
uniform sampler2D uNoise;
uniform sampler2D uRand;
uniform sampler2D uMoonTex;
uniform vec4 uMeteor;     // origen xyz, progreso
uniform vec3 uMeteorDir;
` + /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uFogCol;
uniform vec3 uFogSun;
uniform vec4 uFogP;
vec3 gFogColor(vec3 dir) {
  float s = max(dot(dir, uSunDir), 0.0);
  return uFogCol + uFogSun * pow(s, uFogP.w);
}
vec3 starField(vec3 d) {
  vec3 col = vec3(0.0);
  for (int l = 0; l < 2; l++) {
    float sc = l == 0 ? 82.0 : 170.0;
    vec3 p = d * sc;
    vec3 id = floor(p);
    vec3 f = fract(p) - 0.5;
    vec4 h = texelFetch(uRand, ivec2(mod(id.xy + id.z * vec2(37.0, 17.0) + float(l) * 91.0, 256.0)), 0);
    float star = step(l == 0 ? 0.962 : 0.93, h.x);
    vec3 off = (h.yzw - 0.5) * 0.6;
    float dist = length(f - off);
    float b = star * smoothstep(0.13, 0.0, dist) * (0.7 + 5.0 * h.w * h.w);
    b *= 0.72 + 0.28 * sin(uTime * (1.5 + h.y * 4.0) + h.z * 40.0);
    col += b * mix(vec3(1.0, 0.80, 0.60), vec3(0.70, 0.84, 1.0), h.z);
  }
  // Vía Láctea
  vec3 mwN = normalize(vec3(0.35, 0.55, -0.76));
  float band = exp(-pow(dot(d, mwN), 2.0) * 22.0);
  float mn = texture2D(uNoise, d.xz * 1.4 + d.y * 0.7).r * texture2D(uNoise, d.zy * 3.1 + 0.3).g;
  col += vec3(0.42, 0.50, 0.78) * band * (0.022 + 0.2 * mn * mn);
  return col;
}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uSkyHor, uSkyZen, 1.0 - exp(-h * 3.4));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunGlow * (pow(sd, 6.0) * 0.20 + pow(sd, 48.0) * 0.45 + pow(sd, 420.0) * 1.6);

  // estrellas, luna y meteoros
  float cloudA = 0.0;
  vec3 cloudC = vec3(0.0);
  if (d.y > 0.01) {
    vec2 p = d.xz / (d.y + 0.11);
    vec2 w = uCloudOff;
    float n = texture2D(uNoise, p * 0.055 + w * 0.30).r * 0.55 + texture2D(uNoise, p * 0.16 + w * 0.6).g * 0.28 + texture2D(uNoise, p * 0.43 + w).b * 0.17;
    n += (texture2D(uNoise, p * 1.25 + w * 1.7).a - 0.5) * 0.09;
    float th = mix(0.84, 0.16, uCloud.x);
    float dens = smoothstep(th, th + uCloud.y, n);
    vec2 sdir = normalize(uSunDir.xz + vec2(1e-4)) * 0.035;
    float n2 = texture2D(uNoise, (p + sdir * 8.0) * 0.055 + w * 0.30).r * 0.55 + texture2D(uNoise, (p + sdir * 3.0) * 0.16 + w * 0.6).g * 0.28 + texture2D(uNoise, (p + sdir) * 0.43 + w).b * 0.17;
    float lit = clamp(0.62 - dens * 0.42 + (n - n2) * 3.2, 0.0, 1.0);
    cloudC = mix(uCloudDark, uCloudLit, lit);
    cloudC += uSunGlow * pow(sd, 10.0) * (1.0 - dens * 0.7) * 0.7;
    cloudC += vec3(0.75, 0.82, 1.0) * uLightning * (0.6 + 2.2 * n);
    float cir = smoothstep(0.50, 0.92, texture2D(uNoise, p * vec2(0.018, 0.085) + w * 0.12).a) * uCloud.w;
    cloudA = clamp(dens * uCloud.z + cir * (1.0 - dens) * 0.30, 0.0, 1.0);
    cloudC = mix(uCloudLit * 0.9 + uSunGlow * pow(sd, 6.0) * 0.4, cloudC, clamp(dens * 3.0, 0.0, 1.0));
    cloudA *= smoothstep(0.01, 0.16, d.y);
  }
  if (uStars > 0.003 && uProbePass < 0.5 && d.y > -0.02) {
    col += starField(d) * uStars * smoothstep(-0.02, 0.22, d.y);
    if (uMeteor.w > 0.0) {
      vec3 mp = normalize(uMeteor.xyz + uMeteorDir * uMeteor.w * 0.5);
      vec3 rel = d - mp;
      float along = dot(rel, uMeteorDir);
      float perp = length(rel - uMeteorDir * along);
      float tail = smoothstep(-0.16, 0.0, along) * step(along, 0.0);
      col += vec3(1.0, 0.95, 0.85) * tail * smoothstep(0.0022, 0.0, perp) * 3.0 * sin(uMeteor.w * 3.14159) * uStars;
    }
  }
  // luna
  float md = dot(d, uMoonDir);
  if (md > 0.99) {
    vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 my = cross(uMoonDir, mx);
    vec2 muv = vec2(dot(d, mx), dot(d, my)) / 0.030;
    float r2 = dot(muv, muv);
    if (r2 < 1.0) {
      vec4 mt = texture2D(uMoonTex, muv * 0.5 + 0.5);
      float nz = sqrt(1.0 - r2);
      float ph = smoothstep(-0.10, 0.22, dot(vec3(muv, nz), normalize(vec3(0.55, 0.30, 0.78))));
      col = mix(col, mt.rgb * uMoonCol * (0.05 + 0.95 * ph), mt.a * (1.0 - uProbePass));
    }
  }
  col += uMoonCol * (pow(max(md, 0.0), 900.0) * 0.10 + pow(max(md, 0.0), 60.0) * 0.012);

  col = mix(col, cloudC, cloudA);
  // disco solar (oculto en la sonda de reflejos: su brillo especular lo aporta la luz direccional)
  float disc = smoothstep(0.99986, 0.99995, dot(d, uSunDir));
  col += uSunCol * disc * (1.0 - cloudA) * (1.0 - uProbePass);
  // bruma del horizonte: enlaza con la niebla de la geometría lejana
  float hz = exp(-max(d.y, 0.0) * uHaze);
  col = mix(col, gFogColor(d), clamp(hz * uFogP.z, 0.0, 1.0));
  col += vec3(0.55, 0.62, 0.85) * uLightning * 0.25;
  col = min(col, vec3(mix(4000.0, 5.0, uProbePass)));
  gl_FragColor = vec4(col, 1.0);
}`;

  const su = Sky.uniforms = {
    uMoonDir: uni.uMoonDir, uSkyZen: uni.uSkyZen, uSkyHor: uni.uSkyHor,
    uSunCol: { value: new THREE.Vector3() }, uSunGlow: { value: new THREE.Vector3() }, uMoonCol: { value: new THREE.Vector3(1, 1, 1) },
    uCloudLit: { value: new THREE.Vector3(1, 1, 1) }, uCloudDark: { value: new THREE.Vector3(0.4, 0.4, 0.5) },
    uCloud: { value: new THREE.Vector4(0.3, 0.25, 0.9, 0.6) }, uCloudOff: { value: new THREE.Vector2() },
    uStars: { value: 0 }, uTime: uni.uTime, uProbePass: uni.uProbePass, uLightning: uni.uLightning, uHaze: { value: 9 },
    uNoise: uni.uNoise, uRand: uni.uRand, uMoonTex: { value: null },
    uMeteor: { value: new THREE.Vector4(0, 1, 0, 0) }, uMeteorDir: { value: new THREE.Vector3(1, 0, 0) },
    uSunDir: uni.uSunDir, uFogCol: uni.uFogCol, uFogSun: uni.uFogSun, uFogP: uni.uFogP
  };

  Sky.init = function (scene) {
    su.uMoonTex.value = G.Tex.moon;
    const mat = new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: su, side: THREE.BackSide, depthWrite: false, depthTest: true });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1000;          // al final de los opacos: sólo sombrea los píxeles de cielo visibles
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    Sky.mesh = mesh;
    Sky.update(0);
  };

  // ---------------------------------------------------------------- utilidades de color
  const c3 = (r, g, b) => [r, g, b];
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const lum = (a) => a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
  const setV = (u, a) => u.value.set(a[0], a[1], a[2]);

  const ZEN_DAY = c3(0.070, 0.205, 0.66), HOR_DAY = c3(0.34, 0.57, 0.93);
  const ZEN_DUSK = c3(0.069, 0.069, 0.34), HOR_DUSK = c3(0.79, 0.24, 0.31);
  const ZEN_NIGHT = c3(0.006, 0.009, 0.043), HOR_NIGHT = c3(0.024, 0.035, 0.086);
  let meteorT = 0, meteorWait = 6;

  Sky.update = function (dt) {
    const env = G.env, st = Sky.state;
    const a = sunAngle(env.time);
    sunDir.set(Math.cos(a), Math.sin(a) * Math.cos(SUN_TILT), Math.sin(a) * Math.sin(SUN_TILT)).normalize();
    const am = a + Math.PI - 0.15;
    moonDir.set(Math.cos(am), Math.sin(am) * Math.cos(MOON_TILT), -Math.sin(am) * Math.sin(MOON_TILT) + 0.18).normalize();
    const sunY = sunDir.y;
    const cloud = env.cloud, fog = env.fog, rain = env.rain, storm = env.storm, snow = env.snow || 0;
    const over = M.sat(cloud * cloud * 1.15);              // cuánto tapan las nubes al sol

    const tDay = M.smooth(0.02, 0.32, sunY), tDusk = M.smooth(-0.22, 0.02, sunY);
    let zen = sunY > 0.02 ? mix3(ZEN_DUSK, ZEN_DAY, tDay) : mix3(ZEN_NIGHT, ZEN_DUSK, tDusk);
    let hor = sunY > 0.02 ? mix3(HOR_DUSK, HOR_DAY, tDay) : mix3(HOR_NIGHT, HOR_DUSK, tDusk);
    const day = M.smooth(-0.10, 0.22, sunY), night = M.smooth(0.02, -0.20, sunY);
    const dusk = M.sat(1 - Math.abs(sunY - 0.03) / 0.30);
    // cielo cubierto: gris azulado
    const gz = lum(zen), gh = lum(hor);
    zen = mix3(zen, mul3(c3(0.62, 0.68, 0.78), gz * 1.5 + gh * 0.35), over * 0.88);
    hor = mix3(hor, mul3(c3(0.72, 0.75, 0.80), gh * 0.85), over * 0.88);
    // resplandor urbano nocturno en el horizonte
    hor = add3(hor, mul3(c3(0.049, 0.009, 0.043), night * (1 + fog * 2.5 + cloud * 0.6)));
    // Luz difusa que devuelve la nieve al cielo, más fría hacia el horizonte.
    if (snow > 0) {
      hor = mix3(hor, mul3(c3(0.73, 0.86, 1.0), lum(hor) * 1.35), snow);
      zen = mix3(zen, hor, snow * 0.4);
    }

    // sol y luna
    const k = 1 / Math.max(sunY + 0.07, 0.035);
    const sunCol = c3(Math.exp(-0.022 * k), Math.exp(-0.062 * k), Math.exp(-0.160 * k));
    const sunI = 5.6 * M.smooth(-0.02, 0.14, sunY) * (1 - 0.93 * over) * (1 - 0.6 * fog);
    const moonCol = c3(0.52, 0.66, 1.0);
    const moonUp = M.smooth(-0.02, 0.12, moonDir.y);
    const moonI = 0.26 * M.smooth(-0.02, -0.16, sunY) * moonUp * (1 - 0.8 * over) * (1 - 0.5 * fog);
    const usingMoon = sunY <= -0.02;
    st.usingMoon = usingMoon;
    if (usingMoon) lightDir.copy(moonDir); else lightDir.copy(sunDir);
    if (lightDir.y < 0.06) { lightDir.y = 0.06; lightDir.normalize(); }
    const lightCol = usingMoon ? moonCol : sunCol;
    const lightI = usingMoon ? moonI : sunI;

    uni.uSunDir.value.copy(sunDir);
    uni.uMoonDir.value.copy(moonDir);
    uni.uLightDir.value.copy(lightDir);
    uni.uLightCol.value.set(lightCol[0] * lightI, lightCol[1] * lightI, lightCol[2] * lightI);
    setV(uni.uSkyZen, zen); setV(uni.uSkyHor, hor);
    uni.uNight.value = night;

    // niebla atmosférica
    const dens = M.lerp(M.lerp(0.00026, 0.00042, dusk), 0.00092, night) * (1 + cloud * 1.2) + rain * 0.0022 + storm * 0.0012 + fog * fog * 0.0125 + snow * snow * 0.007;
    let fogCol = mix3(hor, zen, 0.22);
    fogCol = mix3(fogCol, mul3(c3(0.80, 0.82, 0.86), lum(fogCol) * 1.05), M.sat(fog * 0.8 + rain * 0.5));
    fogCol = add3(fogCol, mul3(c3(0.051, 0.019, 0.075), night * M.sat(fog * 1.4 + rain * 0.5)));   // la niebla nocturna recoge la luz de la ciudad
    setV(uni.uFogCol, fogCol);
    const fs = usingMoon ? mul3(moonCol, 0.05 * moonUp * (1 - over)) : mul3(sunCol, (0.30 + 0.85 * dusk) * M.smooth(-0.06, 0.08, sunY) * (1 - over) * (1 - fog * 0.7));
    setV(uni.uFogSun, fs);
    uni.uFogP.value.set(dens, M.lerp(0.012, 0.0055, M.sat(fog + rain * 0.6)), M.lerp(0.965, 1.0, M.sat(fog + rain)), M.lerp(8, 3.5, M.sat(fog + cloud * 0.5)));
    su.uHaze.value = M.lerp(11, 3.2, M.sat(fog * 1.2 + rain * 0.7 + cloud * 0.25));

    // cielo
    setV(su.uSunCol, mul3(sunCol, 70 * M.smooth(-0.04, 0.02, sunY) * (1 - over)));
    setV(su.uSunGlow, mul3(sunCol, (0.55 + 1.1 * dusk) * M.smooth(-0.10, 0.06, sunY) * (1 - over * 0.85)));
    setV(su.uMoonCol, mul3(c3(0.95, 0.97, 1.0), 4.2 * M.smooth(0.10, -0.10, sunY) * (1 - over)));
    su.uStars.value = night * (1 - M.sat(cloud * 1.25)) * (1 - fog);
    const skyAmb = mix3(hor, zen, 0.5);
    setV(su.uCloudLit, add3(add3(mul3(sunCol, sunI * 0.20), mul3(skyAmb, 0.85)), mul3(moonCol, moonI * 0.5)));
    setV(su.uCloudDark, add3(add3(mul3(zen, 0.55), mul3(skyAmb, 0.20 * (1 - over))), mul3(c3(0.039, 0.023, 0.067), night)));
    su.uCloud.value.set(cloud, M.lerp(0.26, 0.16, over), M.lerp(0.90, 1.0, over), 0.75 * (1 - over));
    su.uCloudOff.value.x += dt * (0.0035 + env.wind * 0.012);
    su.uCloudOff.value.y += dt * (0.0016 + env.wind * 0.005);

    // estrellas fugaces
    if (dt > 0) {
      if (meteorT > 0) { meteorT += dt / 0.9; if (meteorT >= 1) { meteorT = 0; meteorWait = 5 + Math.random() * 16; } }
      else if (su.uStars.value > 0.4) {
        meteorWait -= dt;
        if (meteorWait <= 0) {
          const az = Math.random() * M.TAU, el = 0.35 + Math.random() * 0.8;
          su.uMeteor.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el), 0);
          const az2 = az + 1.2 + Math.random();
          su.uMeteorDir.value.set(Math.cos(az2), -0.35, Math.sin(az2)).normalize();
          meteorT = 0.001;
        }
      }
      su.uMeteor.value.w = meteorT;
    }

    // estado derivado para el resto del juego
    const late = (() => { const t = env.time > 12 ? env.time - 24 : env.time; return M.smooth(-0.5, 1.5, t) * M.smooth(6.5, 5.0, t); })();
    const dark = Math.max(storm * 0.85, fog * 0.6, over * rain * 0.6, snow * 0.72);
    const lampOn = Math.max(M.smooth(0.10, 0.0, sunY), dark);
    uni.uLampOn.value = lampOn;
    uni.uNeonOn.value = 0.57 + 0.43 * Math.max(M.smooth(0.17, 0.03, sunY), dark * 0.9);
    uni.uWinLit.value = (0.03 + 0.40 * Math.max(M.smooth(0.18, -0.10, sunY), dark * 0.6)) * (1 - 0.5 * late);
    const dl = add3(mul3(sunCol, sunI * 0.19), add3(mul3(skyAmb, 0.9), mul3(moonCol, moonI * 0.25 + 0.012)));
    setV(uni.uDayLight, dl);
    setV(uni.uAmbInt, mul3(mix3(hor, zen, 0.4), 1.3));
    uni.uLGParams.value.w = lampOn * 21;

    st.sunY = sunY; st.day = day; st.night = night; st.dusk = dusk; st.sunI = sunI; st.moonI = moonI; st.lampOn = lampOn;
    env.night = night; env.sunElev = sunY;
    const dayE = M.smooth(-0.14, 0.18, sunY);
    st.exposure = Math.exp(M.lerp(Math.log(1.12), Math.log(0.60), dayE)) * (1 + 0.45 * over * dayE) * (1 + 0.35 * fog * dayE);
    if (G.Render && G.Render.post) G.Render.post.aeMax = M.lerp(1.18, 2.3, dayE);      // de noche casi no se compensa: la noche debe seguir siendo noche

    // luces de three.js
    const csm = G.csm, R = G.Render;
    if (csm) {
      csm.lightDirection.copy(lightDir).negate();
      for (const l of csm.lights) { l.color.setRGB(lightCol[0], lightCol[1], lightCol[2]); l.intensity = lightI; }
    }
    if (R && R.hemi) {
      const flash = env.lightning * 2.6;
      // el cielo aporta irradiancia ~pi veces su radiancia media: de día el relleno de las sombras es generoso y azulado
      const la = lum(skyAmb), ambK = 0.9 * M.lerp(1.0, 2.1, day);
      const sc = mix3(skyAmb, c3(la, la, la), 0.35);
      // sin sonda de reflejos (calidades bajas) no hay luz ambiental de entorno: se compensa con el hemisferio
      const nb = R.probeOn ? 0 : 1, kb = 1 + 0.3 * nb, cg = nb * night * lampOn;
      R.hemi.color.setRGB(sc[0] * ambK * kb + 0.136 * night + 0.13 * cg + flash, sc[1] * ambK * kb + 0.161 * night + 0.12 * cg + flash * 1.05, sc[2] * ambK * kb + 0.241 * night + 0.115 * cg + flash * 1.2);
      const gl = (la * 0.55 + sunI * 0.05) * M.lerp(1.0, 1.5, day) * kb;
      R.hemi.groundColor.setRGB(gl * 1.0 + 0.026 * night + 0.085 * cg + flash * 0.4, gl * 0.92 + 0.024 * night + 0.075 * cg + flash * 0.4, gl * 0.82 + 0.026 * night + 0.065 * cg + flash * 0.45);
      R.hemi.intensity = 1.0;
    }
    uni.uLightning.value = env.lightning;
  };

  // Dirección del sol para una hora dada (para el HUD / pruebas)
  Sky.sunAt = function (t, out) { const a = sunAngle(t); return (out || new THREE.Vector3()).set(Math.cos(a), Math.sin(a) * Math.cos(SUN_TILT), Math.sin(a) * Math.sin(SUN_TILT)); };
})();
