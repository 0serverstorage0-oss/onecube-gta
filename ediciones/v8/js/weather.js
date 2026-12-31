// ONECUBE — hora y clima: transiciones, precipitación en GPU, relámpagos, viento y etalonaje.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M, uni = G.uni, env = G.env;
  const Wx = G.Weather = {};

  Wx.TIMES = [
    { id: 'dia', label: 'Día', hour: 13.0 },
    { id: 'tarde', label: 'Tarde', hour: 19.7 },
    { id: 'noche', label: 'Noche', hour: 23.5 }
  ];
  Wx.KINDS = {
    despejado: { label: 'Despejado', cloud: 0.18, rain: 0, fog: 0, wind: 0.25, storm: 0 },
    nublado: { label: 'Nublado', cloud: 0.85, rain: 0, fog: 0.06, wind: 0.45, storm: 0 },
    lluvia: { label: 'Lluvia', cloud: 0.96, rain: 0.6, fog: 0.10, wind: 0.55, storm: 0 },
    tormenta: { label: 'Tormenta', cloud: 1.0, rain: 1.0, fog: 0.14, wind: 1.0, storm: 1 },
    niebla: { label: 'Niebla', cloud: 0.55, rain: 0, fog: 0.9, wind: 0.08, storm: 0 },
    viento: { label: 'Viento', cloud: 0.44, rain: 0, fog: 0.03, wind: 1, storm: 0 },
    nieve: { label: 'Nieve', cloud: 0.91, rain: 0, fog: 0.29, wind: 0.29, storm: 0, snow: 0.62 },
    ventisca: { label: 'Ventisca', cloud: 1, rain: 0, fog: 0.78, wind: 1, storm: 0, snow: 1 }
  };
  Wx.ORDER = Object.keys(Wx.KINDS);
  env.snow = env.snowCover = 0;

  let anim = null;                 // transición de hora en curso
  let rain = null, splash = null, snow = null, bolt = null, boltT = 0, boltGeo = null;
  let strikeWait = 4, flashQ = [], flashT = 0, thunderQ = [];
  const vel = new THREE.Vector3(0, -15, 0), off = new THREE.Vector3();
  const snowOff = new THREE.Vector3();
  let windAng = 0.6, snap = true;

  // ------------------------------------------------------------------ API
  Wx.timeId = function () {
    const t = anim ? anim.to : env.time;
    if (t >= 7.5 && t < 17.5) return 'dia';
    if (t >= 17.5 && t < 20.6) return 'tarde';
    return 'noche';
  };
  Wx.clock = function () {
    const t = ((env.time % 24) + 24) % 24, h = Math.floor(t), m = Math.floor((t - h) * 60);
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  };
  // hour: número (0..24) o id de Wx.TIMES. Avanza siempre hacia delante (time-lapse) salvo instant=true.
  Wx.setTime = function (hour, instant) {
    if (typeof hour === 'string') { const p = Wx.TIMES.find((q) => q.id === hour); if (!p) return; hour = p.hour; }
    hour = ((hour % 24) + 24) % 24;
    env.timeTarget = hour;
    if (instant) { env.time = hour; anim = null; snap = true; }
    else {
      let delta = hour - env.time; while (delta < 0) delta += 24;
      if (delta < 0.02) { anim = null; return; }
      anim = { from: env.time, delta: delta, to: hour, t: 0, dur: M.clamp(delta * 0.42, 1.6, 5.5) };
    }
    G.emit('time', Wx.timeId());
  };
  Wx.nextTime = function () {
    const id = Wx.timeId(), i = Wx.TIMES.findIndex((q) => q.id === id);
    Wx.setTime(Wx.TIMES[(i + 1) % Wx.TIMES.length].id);
  };
  function applyKind(k) {
    env.cloud = k.cloud; env.rain = k.rain; env.fog = k.fog; env.wind = k.wind; env.storm = k.storm;
    env.snow = k.snow || 0; env.snowCover = env.snow ? 1 : 0;
    env.wet = k.rain > 0.05 ? 1 : 0; env.puddle = k.rain > 0.05 ? M.sat(k.rain * 1.4) : 0;
  }
  Wx.setWeather = function (name, instant) {
    const k = Wx.KINDS[name];
    if (!k) return;
    env.weather = name;
    // En modo foto el tiempo de simulación está detenido.
    if (instant || G.state.mode === 'photo') {
      applyKind(k);
      boltT = env.lightning = 0; flashQ.length = thunderQ.length = 0;
      snap = true;
    }
    strikeWait = 1.2 + Math.random() * 2;
    G.emit('weather', name);
  };
  Wx.nextWeather = function () { Wx.setWeather(Wx.ORDER[(Wx.ORDER.indexOf(env.weather) + 1) % Wx.ORDER.length]); };
  Wx.setFlow = function (on) { env.timeFlow = !!on; G.emit('time', Wx.timeId()); };

  // ------------------------------------------------------------------ lluvia (franjas instanciadas alrededor de la cámara)
  const RAIN_VERT = /* glsl */`
attribute vec4 aSeed;
uniform vec3 uVel;
uniform vec3 uOff;     // desplazamiento acumulado (integral de la velocidad de caída)
uniform vec4 uRP;      // intensidad, longitud, anchura, lado de la caja
varying float vA;
varying vec2 vQ;
void main() {
  vec3 box = vec3(uRP.w, uRP.w * 0.7, uRP.w);
  vec3 p = aSeed.xyz * box + uOff * (0.8 + 0.4 * aSeed.w);
  p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
  float show = step(fract(aSeed.w * 7.31 + aSeed.x * 3.7), uRP.x);
  vec3 dir = normalize(uVel);
  vec3 side = normalize(cross(dir, normalize(-p) + vec3(1e-4)));
  float len = uRP.y * (0.6 + 0.8 * aSeed.w);
  vec3 wp = cameraPosition + p + side * (position.x * uRP.z) + dir * ((position.y - 0.5) * len);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  float d = length(p);
  vA = show * smoothstep(box.x * 0.5, box.x * 0.36, d) * smoothstep(0.5, 2.2, d) * (0.45 + 0.55 * aSeed.w);
  vQ = position.xy;
}`;
  const RAIN_FRAG = /* glsl */`
uniform vec3 uCol;
varying float vA;
varying vec2 vQ;
void main() {
  float a = (1.0 - abs(vQ.x) * 2.0) * smoothstep(0.0, 0.25, vQ.y) * smoothstep(1.0, 0.5, vQ.y) * vA;
  gl_FragColor = vec4(uCol, a);
}`;
  const SPLASH_VERT = /* glsl */`
attribute vec4 aSeed;
uniform float uTime;
uniform vec4 uRP;
varying float vA;
varying vec2 vQ;
void main() {
  float box = 34.0;
  float life = fract(uTime * (1.6 + aSeed.w) + aSeed.z * 9.0);
  float gen = floor(uTime * (1.6 + aSeed.w) + aSeed.z * 9.0);
  vec2 jit = fract(aSeed.xy * (gen * 0.37 + 1.0) * 5.13);
  vec2 q = mod(jit * box - cameraPosition.xz + box * 0.5, box) - box * 0.5;
  float show = step(fract(aSeed.w * 5.71 + aSeed.y * 2.3), uRP.x);
  float s = 0.03 + 0.16 * life;
  vec3 wp = vec3(cameraPosition.x + q.x + position.x * s, 0.035, cameraPosition.z + q.y + position.y * s);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  vA = show * (1.0 - life) * smoothstep(17.0, 11.0, length(q));
  vQ = position.xy * 2.0;
}`;
  const SPLASH_FRAG = /* glsl */`
uniform vec3 uCol;
varying float vA;
varying vec2 vQ;
void main() {
  float r = length(vQ);
  float ring = smoothstep(0.55, 0.8, r) * smoothstep(1.0, 0.85, r);
  gl_FragColor = vec4(uCol, ring * vA * 0.7);
}`;

  // Copos en coordenadas del mundo. La caja se recicla fuera del radio visible
  // para mantener el paralaje al conducir y al girar la cámara.
  const SNOW_VERT = /* glsl */`
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uSnowOff;
varying float vA;
varying vec2 vQ;
void main() {
  float phase = 31.0 * aSeed.x + uTime * (0.9 + 1.2 * aSeed.z);
  vec3 p = 32.0 * aSeed.xyz + uSnowOff * (0.64 + 0.72 * aSeed.w);
  p.xz += vec2(sin(phase), cos(phase * 0.73 + aSeed.y * 17.0)) * (0.13 + 0.26 * aSeed.z);
  p = mod(p - cameraPosition + 16.0, 32.0) - 16.0;
  float d = length(p);
  float size = (0.023 + 0.040 * aSeed.w) * (0.85 + 0.15 * sin(phase * 3.0));
  vec3 eye = mat3(viewMatrix) * p;
  eye.xy += position.xy * min(size, d * 0.018);
  gl_Position = projectionMatrix * vec4(eye, 1.0);
  vA = smoothstep(0.35, 1.3, d) * (1.0 - smoothstep(10.0, 16.0, d)) * (0.55 + 0.4 * aSeed.w);
  vQ = position.xy * 2.0;
}`;
  const SNOW_FRAG = /* glsl */`
uniform vec3 uDayLight;
uniform float uLightning;
varying float vA;
varying vec2 vQ;
void main() {
  float flake = 1.0 - smoothstep(0.08, 1.0, dot(vQ, vQ));
  vec3 color = vec3(0.25, 0.29, 0.36) + uDayLight * 1.65 + vec3(uLightning);
  gl_FragColor = vec4(color, flake * vA);
}`;

  function makeInstanced(count, quadY0) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, quadY0, 0, 0.5, quadY0, 0, 0.5, quadY0 + 1, 0, -0.5, quadY0 + 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count * 4; i++) seeds[i] = Math.random();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = count;
    return g;
  }

  Wx.init = function (scene) {
    const Q = G.Q;
    const rp = { value: new THREE.Vector4(0, 0.9, 0.014, 44) };
    const col = { value: new THREE.Vector3(0.6, 0.65, 0.7) };
    Wx.uRP = rp; Wx.uCol = col;
    const mk = (vs, fs) => new THREE.ShaderMaterial({
      vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      uniforms: { uTime: uni.uTime, uVel: { value: vel }, uOff: { value: off }, uRP: rp, uCol: col }
    });
    rain = new THREE.Mesh(makeInstanced(Q.rain, 0), mk(RAIN_VERT, RAIN_FRAG));
    rain.frustumCulled = false; rain.renderOrder = 30; rain.layers.set(G.L.FX); rain.visible = false; rain.matrixAutoUpdate = false;
    scene.add(rain);
    splash = new THREE.Mesh(makeInstanced(Math.round(Q.rain / 5), -0.5), mk(SPLASH_VERT, SPLASH_FRAG));
    splash.frustumCulled = false; splash.renderOrder = 29; splash.layers.set(G.L.FX); splash.visible = false; splash.matrixAutoUpdate = false;
    scene.add(splash);
    snow = new THREE.Mesh(makeInstanced(Math.min(Q.rain, 16000), -0.5), new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, transparent: true, depthWrite: false,
      uniforms: { uTime: uni.uTime, uSnowOff: { value: snowOff }, uDayLight: uni.uDayLight, uLightning: uni.uLightning }
    }));
    snow.frustumCulled = false; snow.renderOrder = 31; snow.layers.set(G.L.FX); snow.visible = false; snow.matrixAutoUpdate = false;
    scene.add(snow);

    // rayo: cinta de cuadriláteros regenerada en cada descarga
    boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 4 * 3), 3));
    const idx = [];
    for (let i = 0; i < 96; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    boltGeo.setIndex(idx);
    const bm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false });
    bm.color.setRGB(30, 34, 46);
    bolt = new THREE.Mesh(boltGeo, bm);
    bolt.frustumCulled = false; bolt.visible = false; bolt.layers.set(G.L.NOREFL); bolt.renderOrder = 28; bolt.matrixAutoUpdate = false;
    scene.add(bolt);

    applyKind(Wx.KINDS[env.weather] || Wx.KINDS.despejado);
  };

  function strike() {
    const cam = G.Render.camera, pa = boltGeo.attributes.position.array;
    const az = Math.random() * M.TAU, dist = 500 + Math.random() * 900;
    const bx = cam.position.x + Math.cos(az) * dist, bz = cam.position.z + Math.sin(az) * dist;
    // perpendicular horizontal a la línea de visión para dar grosor
    const sx = -Math.sin(az), sz = Math.cos(az);
    let n = 0;
    const seg = (x0, y0, z0, x1, y1, z1, w) => {
      if (n >= 96) return;
      const o = n * 12;
      pa[o] = x0 - sx * w; pa[o + 1] = y0; pa[o + 2] = z0 - sz * w; pa[o + 3] = x0 + sx * w; pa[o + 4] = y0; pa[o + 5] = z0 + sz * w;
      pa[o + 6] = x1 + sx * w; pa[o + 7] = y1; pa[o + 8] = z1 + sz * w; pa[o + 9] = x1 - sx * w; pa[o + 10] = y1; pa[o + 11] = z1 - sz * w;
      n++;
    };
    const walk = (x, y, z, yEnd, w, steps, depth) => {
      const dy = (y - yEnd) / steps;
      for (let i = 0; i < steps; i++) {
        const nx = x + (Math.random() - 0.5) * dy * 1.3 * (sx !== 0 ? Math.abs(sx) + 0.3 : 1), nz = z + (Math.random() - 0.5) * dy * 1.3 * (Math.abs(sz) + 0.3), ny = y - dy;
        seg(x, y, z, nx, ny, nz, w);
        if (depth < 2 && Math.random() < 0.22) walk(nx, ny, nz, ny - (ny - yEnd) * (0.3 + Math.random() * 0.4), w * 0.5, 5, depth + 1);
        x = nx; y = ny; z = nz;
      }
    };
    walk(bx, 520 + Math.random() * 120, bz, 10 + Math.random() * 40, dist * 0.0022, 22, 0);
    for (let i = n * 12; i < pa.length; i++) pa[i] = 0;
    boltGeo.attributes.position.needsUpdate = true;
    boltT = 0.28;
    // destellos encadenados + trueno diferido por la distancia
    flashQ = [0];
    const k = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < k; i++) flashQ.push(0.06 + Math.random() * 0.2 + i * 0.09);
    flashT = 0;
    thunderQ.push({ t: dist / 343, vol: M.clamp(1.25 - dist / 1500, 0.3, 1) });
    G.emit('lightning', bx, bz, dist);
  }

  // ------------------------------------------------------------------ actualización por fotograma
  Wx.update = function (dt) {
    const R = G.Render, post = R.post, k = Wx.KINDS[env.weather] || Wx.KINDS.despejado, t = G.state.time;
    // --- hora
    if (anim) {
      anim.t += dt / anim.dur;
      const e = anim.t >= 1 ? 1 : anim.t * anim.t * (3 - 2 * anim.t);
      env.time = (anim.from + anim.delta * e) % 24;
      if (anim.t >= 1) { env.time = anim.to; anim = null; }
    } else if (env.timeFlow) {
      env.time = (env.time + dt / 50) % 24;                // 1 h de juego cada 50 s (día completo en 20 min)
      env.timeTarget = env.time;
    }
    // --- parámetros del clima
    const rate = 1 - Math.exp(-dt * 0.55);
    env.cloud += (k.cloud - env.cloud) * rate;
    env.fog += (k.fog - env.fog) * rate;
    env.wind += (k.wind - env.wind) * rate;
    env.storm += (k.storm - env.storm) * rate;
    // La precipitación arranca al cubrirse el cielo. La capa en el suelo
    // se acumula con retraso y deja humedad al fundirse.
    const clouds = M.smooth(0.55, 0.8, env.cloud);
    const rainT = k.rain * clouds, snowT = (k.snow || 0) * clouds;
    env.rain = M.damp(env.rain, rainT, 0.7, dt);
    if (env.rain < 0.003 && rainT === 0) env.rain = 0;
    env.snow = M.damp(env.snow, snowT, 0.95, dt);
    if (env.snow < 0.003 && snowT === 0) env.snow = 0;
    if (env.snow > 0.06) {
      env.snowCover = Math.min(1, env.snowCover + dt * env.snow * 0.22);
    } else if (env.snowCover > 0) {
      const melt = Math.min(env.snowCover, dt * (0.045 + 0.05 * G.Sky.state.day + 0.12 * env.rain));
      env.snowCover -= melt;
      env.wet = Math.min(1, env.wet + melt * 0.65);
    }
    uni.uSnowCover.value = env.snowCover;
    if (env.rain > 0.04) {
      env.wet = Math.min(1, env.wet + dt * (0.05 + 0.16 * env.rain));
      if (env.wet > 0.45) env.puddle = Math.min(M.sat(0.35 + env.rain), env.puddle + dt * (0.02 + 0.07 * env.rain));
    } else {
      const dry = 0.008 + 0.012 * G.Sky.state.day * (1 - env.cloud);
      env.puddle = Math.max(0, env.puddle - dt * dry * 0.8);
      if (env.puddle < 0.3) env.wet = Math.max(0, env.wet - dt * dry);
    }
    uni.uWet.value = env.wet; uni.uRain.value = env.rain; uni.uPuddle.value = env.puddle;

    // --- viento
    windAng = 0.6 + 0.45 * Math.sin(t * 0.045) + 0.2 * Math.sin(t * 0.13);
    const gust = 0.75 + 0.25 * Math.sin(t * 0.7) + 0.2 * Math.sin(t * 1.9 + 1.3) * M.smooth(0.65, 1, env.wind);
    const wx = Math.cos(windAng), wz = Math.sin(windAng), ws = M.sat(env.wind * gust);
    uni.uWind.value.set(wx, wz, ws, 0);

    // --- relámpagos
    if (env.storm > 0.55) {
      strikeWait -= dt;
      if (strikeWait <= 0) { strike(); strikeWait = 3.5 + Math.random() * 9; }
    }
    if (flashQ.length) {
      flashT += dt;
      while (flashQ.length && flashT >= flashQ[0]) { env.lightning = 0.55 + Math.random() * 0.45; flashQ.shift(); }
    }
    env.lightning = env.lightning > 0.004 ? env.lightning * Math.exp(-dt * 9) : 0;
    if (boltT > 0) { boltT -= dt; bolt.visible = boltT > 0 && (boltT > 0.2 || Math.random() < 0.6); } else if (bolt) bolt.visible = false;
    for (let i = thunderQ.length - 1; i >= 0; i--) {
      thunderQ[i].t -= dt;
      if (thunderQ[i].t <= 0) { if (G.Audio && G.Audio.play) G.Audio.play('thunder', { vol: thunderQ[i].vol }); thunderQ.splice(i, 1); }
    }

    // --- cielo e iluminación
    G.Sky.update(dt);
    const st = G.Sky.state, over = M.sat(env.cloud * env.cloud * 1.15);

    // --- lluvia visible
    if (rain) {
      const on = env.rain > 0.012;
      rain.visible = on; splash.visible = on && env.rain > 0.08;
      if (on) {
        vel.set(wx * ws * 7.5, -(13 + 6 * env.rain), wz * ws * 7.5);
        off.addScaledVector(vel, dt);
        Wx.uRP.value.set(M.sat(env.rain * 1.05), 0.55 + 0.75 * env.rain, 0.011 + 0.006 * env.rain, 44);
        const dl = uni.uDayLight.value, n = st.night, fl = env.lightning * 3;
        Wx.uCol.value.set(dl.x * 0.55 + 0.17 * n + fl, dl.y * 0.57 + 0.15 * n + fl, dl.z * 0.62 + 0.14 * n + fl * 1.2);
      }
    }

    if (snow) {
      snow.visible = env.snow > 0.01;
      if (snow.visible) {
        snow.geometry.instanceCount = Math.round(snow.geometry.attributes.aSeed.count * env.snow);
        const drift = dt * (1.8 + 5.6 * ws) * ws;
        snowOff.x += wx * drift; snowOff.z += wz * drift;
        snowOff.y -= dt * (1.15 + 0.85 * ws);
      }
    }

    // --- exposición, rayos de luz y etalonaje
    const ex = st.exposure * (1 + env.lightning * 0.25);
    post.exposure = dt > 0 && !snap ? M.damp(post.exposure, ex, 2.2, dt) : ex;
    if (snap && G.Render) G.Render.aeReset = true;
    snap = false;
    const sunVis = M.smooth(-0.06, 0.04, st.sunY);
    post.rays = (st.usingMoon ? 0.10 * (st.moonI / 0.26) : (0.26 + 0.6 * st.dusk) * sunVis) * (1 - 0.85 * over) * (1 + env.fog * 0.8);
    const n = st.night, d = st.dusk * sunVis;
    post.tint.set(1 + 0.05 * d - 0.04 * n - 0.03 * over, 1 - 0.02 * d, 1 - 0.08 * d + 0.06 * n + 0.03 * over);
    post.lift.set(0.004 * d + 0.0018 * n, 0.0025 * n, 0.0065 * n + 0.003 * over);
    post.grain = 0.011 - n * 0.006;
    post.sat = 1.04 + 0.06 * d + 0.035 * n - 0.13 * over * (1 - n) - 0.1 * env.fog;
    post.contrast = 1.04 - 0.016 * n - 0.02 * over - 0.04 * env.fog;
    post.bloom = 0.16 + 0.04 * d + 0.075 * n + 0.07 * env.fog + 0.04 * env.rain;
    post.rainLens = env.rain * 0.85;
    post.vignette = 0.32 + 0.06 * n;
  };
})();
