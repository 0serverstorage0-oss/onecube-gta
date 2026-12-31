// ONECUBE — pipeline de render: sombras en cascada, reflejo planar, sonda de entorno dinámica,
// HDR + MSAA, oclusión ambiental, bloom, rayos de sol, composición con tonemapping y FXAA, y resolución dinámica.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M;
  const uni = G.uni;
  const R = G.Render = {
    stats: { fps: 60, ms: 16.6, gpu: 0, cpu: 0, calls: 0, tris: 0, scale: 1, w: 0, h: 0, gpuValid: false },
    post: {
      exposure: 0.56, ae: true, aeMin: 0.85, aeMax: 2.2, bloom: 0.16, ao: 1.0, rays: 0.0, sat: 1.06, contrast: 1.05, vignette: 0.32, grain: 0.022,
      ca: 0.0, speed: 0.0, rainLens: 0.0, pulse: 0.0, flare: 0.05, fade: 0.0, tint: new THREE.Vector3(1, 1, 1), lift: new THREE.Vector3(0, 0, 0), dof: 0.0, focus: 12.0
    },
    scale: 1, nativeW: 1280, nativeH: 720, planarOn: false, probeOn: false
  };

  const FS_VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  function fsMat(frag, uniforms, defines) {
    return new THREE.ShaderMaterial({
      vertexShader: FS_VERT, fragmentShader: frag, uniforms: uniforms, defines: defines || {},
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false
    });
  }
  function makeRT(w, h, opt) {
    const t = new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), Object.assign({
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false
    }, opt || {}));
    return t;
  }

  // ------------------------------------------------------------------ shaders de postproceso
  const DEPTH_FN = /* glsl */`
uniform sampler2D tDepth;
uniform vec4 uProj;   // p0, p5, p10, p14
// El búfer de profundidad solo tiene nivel 0. Evita derivadas implícitas en el bucle de oclusión.
float viewZ(vec2 uv) { float d = textureLod(tDepth, uv, 0.0).x; return -uProj.w / (d * 2.0 - 1.0 + uProj.z); }
vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * vec2(1.0 / uProj.x, 1.0 / uProj.y) * -z, z); }
`;
  const AO_FRAG = /* glsl */`
varying vec2 vUv;
uniform vec2 uTexel;
uniform vec3 uAOP;     // radio, intensidad, distancia máxima
uniform float uFrame;
` + DEPTH_FN + /* glsl */`
void main() {
  float z = viewZ(vUv);
  if (-z > uAOP.z) { gl_FragColor = vec4(1.0); return; }
  vec3 P = viewPos(vUv, z);
  vec2 ox = vec2(uTexel.x, 0.0), oy = vec2(0.0, uTexel.y);
  vec3 Pr = viewPos(vUv + ox, viewZ(vUv + ox)), Pl = viewPos(vUv - ox, viewZ(vUv - ox));
  vec3 Pu = viewPos(vUv + oy, viewZ(vUv + oy)), Pd = viewPos(vUv - oy, viewZ(vUv - oy));
  vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
  vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
  vec3 N = normalize(cross(dx, dy));
  float rnd = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFrame * 5.588, vec2(0.06711056, 0.00583715))));
  float rad = uAOP.x * (1.0 + -z * 0.012);
  vec2 ruv = min(vec2(rad * uProj.x, rad * uProj.y) * 0.5 / -z, vec2(0.09));
  float bias = 0.015 + 0.002 * -z;
  float sum = 0.0;
  for (int i = 0; i < AO_SAMPLES; i++) {
    float fi = (float(i) + 0.5) / float(AO_SAMPLES);
    float ang = (fi * 5.3 + rnd) * 6.2831853;
    vec2 suv = vUv + vec2(cos(ang), sin(ang)) * ruv * (0.12 + 0.88 * fi);
    vec3 Q = viewPos(suv, viewZ(suv));
    vec3 v = Q - P;
    float vv = dot(v, v), vn = dot(v, N);
    float f = max(rad * rad - vv, 0.0) / (rad * rad);
    sum += f * f * f * max((vn - bias) / (vv + 0.012), 0.0);
  }
  float ao = max(0.0, 1.0 - sum * uAOP.y * 2.6 * rad / float(AO_SAMPLES));
  ao = mix(ao, 1.0, smoothstep(uAOP.z * 0.6, uAOP.z, -z));
  gl_FragColor = vec4(ao, ao, ao, 1.0);
}`;
  const AOBLUR_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tAO;
uniform vec2 uDir;
` + DEPTH_FN + /* glsl */`
void main() {
  float z0 = viewZ(vUv);
  float acc = texture2D(tAO, vUv).r * 0.2270, wsum = 0.2270;
  for (int i = 1; i <= 3; i++) {
    float w0 = i == 1 ? 0.1946 : (i == 2 ? 0.1216 : 0.0541);
    for (int s = -1; s <= 1; s += 2) {
      vec2 uv = vUv + uDir * float(i * s) * 1.25;
      float w = w0 * exp(-abs(viewZ(uv) - z0) * 6.0 / max(-z0 * 0.06, 0.05));
      acc += texture2D(tAO, uv).r * w; wsum += w;
    }
  }
  gl_FragColor = vec4(vec3(acc / wsum), 1.0);
}`;
  // Exposición automática: luminancia media geométrica del fotograma (ponderada al centro y al suelo), suavizada en el tiempo
  const LUM_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tPrev;
uniform vec4 uL;     // mezcla al aclarar, mezcla al oscurecer, tramado x, tramado y
void main() {
  float sum = 0.0, ws = 0.0;
  for (int j = 0; j < 12; j++) {
    for (int i = 0; i < 20; i++) {
      vec2 uv = (vec2(float(i), float(j)) + uL.zw) / vec2(20.0, 12.0);
      float l = dot(texture2D(tScene, uv).rgb, vec3(0.2126, 0.7152, 0.0722));
      vec2 d = uv - vec2(0.5, 0.42);
      float w = (1.0 - 1.4 * dot(d, d)) * (uv.y > 0.62 ? 0.4 : 1.0);
      sum += log(min(l, 6.0) + 0.003) * w; ws += w;
    }
  }
  float avg = exp(sum / ws);
  float prev = texture2D(tPrev, vec2(0.5)).r;
  gl_FragColor = vec4(mix(prev, avg, avg > prev ? uL.x : uL.y), 0.0, 0.0, 1.0);
}`;
  const AE_GLSL = /* glsl */`
uniform sampler2D tLum;
uniform vec4 uAE;     // clave, potencia, mínimo, máximo
float autoExposure(float expo) {
  float l = texture2D(tLum, vec2(0.5)).r * expo;
  return clamp(pow(uAE.x / max(l, 1e-4), uAE.y), uAE.z, uAE.w);
}`;
  const BRIGHT_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform vec3 uBP;    // exposición, umbral, rodilla
${AE_GLSL}
float gAE = 1.0;
vec3 pre(vec2 uv) {
  vec3 c = min(texture2D(tScene, uv).rgb * (uBP.x * gAE), vec3(60.0));
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uBP.y + uBP.z, 0.0, 2.0 * uBP.z);
  soft = soft * soft / (4.0 * uBP.z + 1e-4);
  return c * (max(soft, br - uBP.y) / max(br, 1e-4));
}
void main() {
  // 4 muestras con media de Karis para evitar destellos de un solo píxel
  gAE = autoExposure(uBP.x);
  vec3 a = pre(vUv + uTexel * vec2(-0.5, -0.5)), b = pre(vUv + uTexel * vec2(0.5, -0.5));
  vec3 c = pre(vUv + uTexel * vec2(-0.5, 0.5)), d = pre(vUv + uTexel * vec2(0.5, 0.5));
  float wa = 1.0 / (1.0 + dot(a, vec3(0.2126, 0.7152, 0.0722))), wb = 1.0 / (1.0 + dot(b, vec3(0.2126, 0.7152, 0.0722)));
  float wc = 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))), wd = 1.0 / (1.0 + dot(d, vec3(0.2126, 0.7152, 0.0722)));
  gl_FragColor = vec4((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), 1.0);
}`;
  const DOWN_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main() {
  vec2 t = uTexel;
  vec3 a = texture2D(tSrc, vUv + t * vec2(-2.0, 2.0)).rgb, b = texture2D(tSrc, vUv + t * vec2(0.0, 2.0)).rgb, c = texture2D(tSrc, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t * vec2(-2.0, 0.0)).rgb, e = texture2D(tSrc, vUv).rgb, f = texture2D(tSrc, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb, h = texture2D(tSrc, vUv + t * vec2(0.0, -2.0)).rgb, i = texture2D(tSrc, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb, k = texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb, m = texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  gl_FragColor = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}`;
  const UP_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc;     // nivel inferior (más pequeño)
uniform sampler2D tBase;    // nivel actual
uniform vec2 uTexel;
uniform float uMix;
void main() {
  vec2 t = uTexel;
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += (texture2D(tSrc, vUv + vec2(t.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(t.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, t.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  s += texture2D(tSrc, vUv + t).rgb + texture2D(tSrc, vUv - t).rgb + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv + vec2(-t.x, t.y)).rgb;
  gl_FragColor = vec4(mix(texture2D(tBase, vUv).rgb, s / 16.0, uMix), 1.0);
}`;
  const RAYMASK_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec3 uSun;     // uv del sol, aspecto
void main() {
  float sky = step(0.999985, texture2D(tDepth, vUv).x);
  vec3 c = min(texture2D(tScene, vUv).rgb, vec3(24.0));
  float g = 1.0 - clamp(length((vUv - uSun.xy) * vec2(uSun.z, 1.0)) / 0.95, 0.0, 1.0);
  gl_FragColor = vec4(c * sky * g * g, 1.0);
}`;
  const RAYBLUR_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec3 uSun;
uniform vec2 uRP;      // longitud, semilla
void main() {
  vec2 dir = (uSun.xy - vUv) * (uRP.x / float(RAY_SAMPLES));
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uRP.y, vec2(0.06711056, 0.00583715))));
  vec2 uv = vUv + dir * j;
  vec3 acc = vec3(0.0);
  float w = 1.0, ws = 0.0;
  for (int i = 0; i < RAY_SAMPLES; i++) { acc += texture2D(tSrc, uv).rgb * w; ws += w; w *= 0.965; uv += dir; }
  gl_FragColor = vec4(acc / ws, 1.0);
}`;
  const COMPOSITE_FRAG = /* glsl */`
#include <common>
#include <tonemapping_pars_fragment>
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tFlare;
uniform sampler2D tAO;
uniform sampler2D tRays;
uniform sampler2D tDirt;
uniform sampler2D uRand;
uniform vec4 uP;        // exposición, bloom, ao, rayos
uniform vec4 uGr;       // saturación, contraste, viñeta, grano
uniform vec4 uFx;       // aberración, velocidad, lluvia en lente, pulso
uniform vec4 uFx2;      // destello de lente, fundido, tiempo, aspecto
uniform vec3 uTint;
uniform vec3 uLift;
uniform vec3 uRayCol;
${AE_GLSL}
vec2 dropLayer(vec2 uv, float sc, float t, float dens) {
  vec2 q = uv * vec2(sc * uFx2.w, sc);
  vec2 id = floor(q);
  vec4 h = texelFetch(uRand, ivec2(mod(id, 256.0)), 0);
  float life = fract(t * (0.07 + h.z * 0.13) + h.w);
  vec2 c = vec2(0.5) + (h.xy - 0.5) * 0.55;
  c.y -= life * life * 0.35 * step(0.5, h.z);
  float r = 0.10 + 0.22 * h.w;
  vec2 dlt = fract(q) - c;
  float d = length(dlt) / r;
  float m = smoothstep(1.0, 0.55, d) * smoothstep(1.0, 0.7, life) * smoothstep(0.0, 0.05, life) * step(h.x, dens);
  return dlt / r * m;
}
void main() {
  vec2 uv = vUv;
  vec2 cc = uv - 0.5;
  float rr = dot(cc, cc);
  if (uFx.z > 0.01) {
    vec2 dr = dropLayer(uv, 15.0, uFx2.z, uFx.z * 0.22) * 0.018 + dropLayer(uv + 3.7, 29.0, uFx2.z * 1.3, uFx.z * 0.36) * 0.010;
    uv -= dr;
  }
  uv += cc * uFx.w * 0.05 * sin(rr * 40.0 - uFx2.z * 14.0);
  vec3 col;
  float ca = uFx.x + uFx.w * 0.006;
  if (uFx.y > 0.01) {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float k = 1.0 - (float(i) / 8.0) * uFx.y * 0.11 * smoothstep(0.02, 0.30, rr);
      acc += texture2D(tScene, 0.5 + (uv - 0.5) * k).rgb;
    }
    col = acc / 8.0;
  } else if (ca > 0.0004) {
    vec2 o = cc * ca * (0.4 + rr * 3.0);
    col = vec3(texture2D(tScene, uv + o).r, texture2D(tScene, uv).g, texture2D(tScene, uv - o).b);
  } else {
    col = texture2D(tScene, uv).rgb;
  }
  float expo = uP.x * autoExposure(uP.x);
  float lumRaw = dot(col, vec3(0.2126, 0.7152, 0.0722)) * expo;
  float ao = texture2D(tAO, uv).r;
  col *= mix(1.0, ao, uP.z * (1.0 - clamp(lumRaw * 0.55, 0.0, 0.85)));
  col += texture2D(tRays, uv).rgb * uRayCol * uP.w;
  col *= expo;
  vec3 bloom = texture2D(tBloom, uv).rgb;
  vec3 dirt = texture2D(tDirt, vUv).rgb;
  col += bloom * uP.y * (1.0 + dirt * 2.5);
  if (uFx2.x > 0.001) {
    vec2 fuv = 1.0 - vUv;
    vec2 fv = (0.5 - fuv) * 0.42;
    vec3 fl = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      vec2 suv = fuv + fv * float(i);
      float wgt = pow(max(1.0 - length(0.5 - suv) / 0.75, 0.0), 6.0);
      fl += max(texture2D(tFlare, suv).rgb - 0.9, 0.0) * wgt * (i == 0 ? vec3(1.0, 0.7, 0.5) : (i == 1 ? vec3(0.6, 1.0, 0.8) : vec3(0.6, 0.7, 1.0)));
    }
    vec2 hv = normalize(0.5 - fuv) * 0.42;
    fl += max(texture2D(tFlare, fuv + hv).rgb - 0.9, 0.0) * pow(max(1.0 - abs(length(0.5 - fuv - hv) - 0.0) / 0.75, 0.0), 8.0) * vec3(1.0, 0.8, 0.9) * 0.6;
    col += fl * uFx2.x * (1.0 + dirt * 3.0);
  }
  col = ACESFilmicToneMapping(max(col, vec3(0.0)));
  // etalonaje
  col = pow(col, vec3(1.0)) * uTint + uLift * (1.0 - col);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uGr.x);
  // Mantener detalle en negros aunque haya pantallas HDR en el encuadre.
  col += (col - 0.5) * (uGr.y - 1.0) * smoothstep(0.0, 0.21, l);
  col = mix(col, vec3(l) * vec3(1.06, 0.92, 0.72), uFx.w * 0.30);
  col *= 1.0 - uGr.z * smoothstep(0.10, 0.75, rr) * 1.35;
  col += vec3(1.0, 0.74, 0.32) * uFx.w * 0.16 * smoothstep(0.05, 0.6, rr);
  float gn = texelFetch(uRand, ivec2(mod(gl_FragCoord.xy + vec2(uFx2.z * 733.0, uFx2.z * 421.0), 256.0)), 0).r - 0.5;
  col += gn * uGr.w * (1.0 - l * 0.6);
  col *= 1.0 - uFx2.y;
  col = clamp(col, 0.0, 1.0);
  col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), col));
  gl_FragColor = vec4(col, 1.0);
}`;
  const FINAL_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSrc;
uniform sampler2D uRand;
uniform vec2 uTexel;
uniform vec2 uFP;     // nitidez, fxaa
void main() {
  vec2 px = uTexel;
  vec3 rgbM = texture2D(tSrc, vUv).rgb;
  vec3 rgbNW = texture2D(tSrc, vUv + vec2(-1.0, -1.0) * px).rgb, rgbNE = texture2D(tSrc, vUv + vec2(1.0, -1.0) * px).rgb;
  vec3 rgbSW = texture2D(tSrc, vUv + vec2(-1.0, 1.0) * px).rgb, rgbSE = texture2D(tSrc, vUv + vec2(1.0, 1.0) * px).rgb;
  vec3 col = rgbM;
  const vec3 LW = vec3(0.299, 0.587, 0.114);
  float lM = dot(rgbM, LW), lNW = dot(rgbNW, LW), lNE = dot(rgbNE, LW), lSW = dot(rgbSW, LW), lSE = dot(rgbSE, LW);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (uFP.y > 0.5 && lMax - lMin > max(0.035, lMax * 0.11)) {
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
    float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
    dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * px;
    vec3 rgbA = 0.5 * (texture2D(tSrc, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tSrc, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tSrc, vUv + dir * -0.5).rgb + texture2D(tSrc, vUv + dir * 0.5).rgb);
    float lB = dot(rgbB, LW);
    col = (lB < lMin || lB > lMax) ? rgbA : rgbB;
  } else {
    vec3 blur = 0.25 * (rgbNW + rgbNE + rgbSW + rgbSE);
    vec3 sh = rgbM + (rgbM - blur) * uFP.x;
    col = clamp(sh, min(rgbM, blur) - 0.02, max(rgbM, blur) + 0.02);
  }
  float dn = texelFetch(uRand, ivec2(mod(gl_FragCoord.xy, 256.0)), 0).g + texelFetch(uRand, ivec2(mod(gl_FragCoord.xy + 97.0, 256.0)), 0).b - 1.0;
  gl_FragColor = vec4(col + dn / 255.0, 1.0);
}`;

  // ------------------------------------------------------------------ inicialización
  let renderer, gl, scene, camera, csmCam, mirrorCam, cubeCam, cubeRT, pmrem, pmremRT;
  let fsScene, fsCam, fsMesh;
  const T = {};          // render targets
  let lumRT = null, lumI = 0;
  const P = {};          // materiales de postproceso
  let dummyTex;
  let timerExt = null, tq = null, tqActive = false, tqPending = false;
  let probeFace = 0, probeCycle = 0, frameNo = 0;
  const probePos = new THREE.Vector3();

  R.init = function (canvas) {
    renderer = R.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    gl = R.gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || 'desconocida';
    G.maxAniso = renderer.capabilities.getMaxAnisotropy();
    G.selectQuality(String(gpu));
    const Q = G.Q;
    timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');

    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.info.autoReset = false;
    renderer.setClearColor(0x000000, 1);

    scene = R.scene = new THREE.Scene();
    scene.matrixWorldAutoUpdate = false;
    camera = R.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, Q.far);
    camera.layers.enable(G.L.NOREFL); camera.layers.enable(G.L.FX); camera.layers.enable(G.L.HIDEPROBE); camera.layers.enable(G.L.NOMIRROR);
    camera.position.set(0, 30, 80);

    // cámara fija para las cascadas (FOV máximo) para que las sombras no "naden" al cambiar el FOV
    csmCam = new THREE.PerspectiveCamera(80, 16 / 9, camera.near, Q.far);
    csmCam.matrixAutoUpdate = false; csmCam.matrixWorldAutoUpdate = false;
    const splits = { 2: [0.25, 1], 3: [0.10, 0.36, 1], 4: [0.062, 0.185, 0.46, 1] }[Q.cascades] || [1];
    const csm = G.csm = new window.THREE_CSM.CSM({
      camera: csmCam, parent: scene, cascades: Q.cascades, maxFar: Q.shadowFar, mode: 'custom',
      customSplitsCallback: (n, near, far, breaks) => { for (let i = 0; i < n; i++) breaks.push(splits[i]); },
      shadowMapSize: Q.shadowSize, shadowBias: -0.00003, lightDirection: new THREE.Vector3(-0.5, -1, -0.4).normalize(),
      lightIntensity: 3, lightNear: 1, lightFar: 1700, lightMargin: 800
    });
    csm.fade = true;
    csm.lights.forEach((l, i) => {
      const k = [0.6, 1.2, 2.4, 5.0][i] || 2;
      l.shadow.normalBias = 0.035 * k * (2048 / Q.shadowSize);
      l.shadow.bias = -0.000018 * k;
    });

    R.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(R.hemi);
    // faros del vehículo del jugador (siempre en escena para no recompilar shaders al encenderlos)
    const spot = R.spot = new THREE.SpotLight(0xfff1d6, 0, 110, 0.45, 1.0, 1.2);
    spot.castShadow = !!Q.headShadow;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.camera.near = 0.6; spot.shadow.camera.far = 110;
    spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.03;
    spot.shadow.autoUpdate = false;
    spot.position.set(0, -50, 0); spot.target.position.set(0, -50, 10);
    scene.add(spot); scene.add(spot.target);

    // reflejo planar
    R.planarOn = Q.planar > 0;
    mirrorCam = new THREE.PerspectiveCamera();
    mirrorCam.matrixAutoUpdate = true;
    mirrorCam.layers.set(G.L.WORLD); mirrorCam.layers.enable(G.L.HIDEPROBE);
    // sonda de entorno
    R.probeOn = Q.probe > 0;
    if (R.probeOn) {
      cubeRT = new THREE.WebGLCubeRenderTarget(Q.probe, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      cubeCam = new THREE.CubeCamera(0.5, 1400, cubeRT);
      cubeCam.layers.set(G.L.WORLD);
      for (const c of cubeCam.children) { c.layers.set(G.L.WORLD); c.layers.enable(G.L.NOMIRROR); }
      pmrem = new THREE.PMREMGenerator(renderer);
    }
    const dd = new Uint8Array([0, 0, 0, 255]);
    dummyTex = new THREE.DataTexture(dd, 1, 1); dummyTex.needsUpdate = true;
    uni.uReflTex.value = dummyTex;

    // postproceso
    fsScene = new THREE.Scene(); fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    fg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    fsMesh = new THREE.Mesh(fg, null); fsMesh.frustumCulled = false; fsScene.add(fsMesh);

    const V2 = () => new THREE.Vector2(), V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4();
    P.ao = fsMat(AO_FRAG, { tDepth: { value: null }, uProj: { value: V4() }, uTexel: { value: V2() }, uAOP: { value: new THREE.Vector3(1.15, 1.0, 130) }, uFrame: { value: 0 } }, { AO_SAMPLES: Q.aoSamples });
    P.aoBlur = fsMat(AOBLUR_FRAG, { tAO: { value: null }, tDepth: { value: null }, uProj: { value: V4() }, uDir: { value: V2() } });
    const uAE = { value: new THREE.Vector4(0.17, 0.7, 0.85, 2.2) };
    P.lum = fsMat(LUM_FRAG, { tScene: { value: null }, tPrev: { value: null }, uL: { value: V4() } });
    lumRT = [makeRT(2, 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), makeRT(2, 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })];
    P.bright = fsMat(BRIGHT_FRAG, { tScene: { value: null }, uTexel: { value: V2() }, uBP: { value: new THREE.Vector3(1, 0.88, 0.46) }, tLum: { value: null }, uAE: uAE });
    P.down = fsMat(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: V2() } });
    P.up = fsMat(UP_FRAG, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: V2() }, uMix: { value: 0.62 } });
    P.rayMask = fsMat(RAYMASK_FRAG, { tScene: { value: null }, tDepth: { value: null }, uSun: { value: V3() } });
    P.rayBlur = fsMat(RAYBLUR_FRAG, { tSrc: { value: null }, uSun: { value: V3() }, uRP: { value: V2() } }, { RAY_SAMPLES: 26 });
    P.comp = fsMat(COMPOSITE_FRAG, {
      toneMappingExposure: { value: 1 }, tScene: { value: null }, tBloom: { value: null }, tFlare: { value: null }, tAO: { value: null }, tRays: { value: null },
      tDirt: { value: null }, uRand: uni.uRand, uP: { value: V4() }, uGr: { value: V4() }, uFx: { value: V4() }, uFx2: { value: V4() },
      uTint: { value: V3() }, uLift: { value: V3() }, uRayCol: { value: new THREE.Vector3(1, 1, 1) }, tLum: { value: null }, uAE: uAE
    });
    P.final = fsMat(FINAL_FRAG, { tSrc: { value: null }, uRand: uni.uRand, uTexel: { value: V2() }, uFP: { value: new THREE.Vector2(0.28, 1) } });
    R.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); R.white.needsUpdate = true;
    R.black = dummyTex;

    R.scale = M.clamp(parseFloat(G.urlParams.get('scale')) || Q.scale, 0.3, 2);
    R.resize();
    window.addEventListener('resize', () => R.resize());
    return renderer;
  };

  function disposeTargets() {
    for (const k in T) {
      const t = T[k];
      if (Array.isArray(t)) t.forEach((x) => x.dispose()); else if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); }
      delete T[k];
    }
  }
  function alloc() {
    const Q = G.Q;
    disposeTargets();
    const w = Math.max(64, Math.round(R.nativeW * R.scale)), h = Math.max(64, Math.round(R.nativeH * R.scale));
    R.stats.w = w; R.stats.h = h; R.stats.scale = R.scale;
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    T.scene = makeRT(w, h, { samples: Q.msaa, depthBuffer: true, depthTexture: depth });
    if (R.planarOn) {
      T.mirror = makeRT(Math.round(w * Q.planar), Math.round(h * Q.planar), { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    }
    const hw = Math.round(w / 2), hh = Math.round(h / 2);
    if (Q.ao > 0) {
      const aw = Q.ao > 1 ? w : hw, ah = Q.ao > 1 ? h : hh;
      T.aoA = makeRT(aw, ah, { type: THREE.UnsignedByteType }); T.aoB = makeRT(aw, ah, { type: THREE.UnsignedByteType });
    }
    T.down = []; T.up = [];
    let bw = hw, bh = hh;
    for (let i = 0; i < 6; i++) {
      T.down.push(makeRT(bw, bh)); if (i < 5) T.up.push(makeRT(bw, bh));
      bw = Math.max(2, Math.round(bw / 2)); bh = Math.max(2, Math.round(bh / 2));
    }
    if (Q.rays) { T.rayA = makeRT(Math.round(w / 4), Math.round(h / 4)); T.rayB = makeRT(Math.round(w / 4), Math.round(h / 4)); }
    T.ldr = makeRT(w, h, { type: THREE.UnsignedByteType });
  }
  R.targets = T;

  R.resize = function () {
    const cv = renderer.domElement;
    const forced = (G.urlParams.get('res') || '').split('x').map(Number);
    let w, h;
    if (forced.length === 2 && forced[0] > 0 && forced[1] > 0) { w = forced[0]; h = forced[1]; }
    else {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(320, Math.round((cv.clientWidth || window.innerWidth) * dpr));
      h = Math.max(200, Math.round((cv.clientHeight || window.innerHeight) * dpr));
    }
    R.nativeW = w; R.nativeH = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    csmCam.aspect = w / h; csmCam.near = camera.near; csmCam.far = camera.far; csmCam.updateProjectionMatrix();
    G.csm.updateFrustums();
    alloc();
  };
  R.setScale = function (s) {
    const Q = G.Q;
    s = M.clamp(Math.round(s * 20) / 20, Q.scaleMin, Q.scaleMax);
    if (Math.abs(s - R.scale) < 0.001) return;
    R.scale = s; alloc();
  };

  // ------------------------------------------------------------------ utilidades de pase
  function blit(mat, target) {
    fsMesh.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, fsCam);
  }
  const _pl = new THREE.Plane(), _n = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _rot = new THREE.Matrix4(),
    _clip = new THREE.Vector4(), _q = new THREE.Vector4(), _p0 = new THREE.Vector3(0, 0, 0), _sun = new THREE.Vector3();
  function setupMirror() {
    const planeY = 0.0;
    _p0.set(0, planeY, 0);
    _v.copy(_p0).sub(camera.position);
    _v.reflect(_n).negate().add(_p0);
    _rot.extractRotation(camera.matrixWorld);
    _t.set(0, 0, -1).applyMatrix4(_rot).add(camera.position);
    _t.subVectors(_p0, _t).reflect(_n).negate().add(_p0);
    mirrorCam.position.copy(_v);
    mirrorCam.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_n);
    mirrorCam.lookAt(_t);
    mirrorCam.near = camera.near; mirrorCam.far = camera.far;
    mirrorCam.updateMatrixWorld();
    mirrorCam.matrixWorldInverse.copy(mirrorCam.matrixWorld).invert();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    uni.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    uni.uReflMat.value.multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    // plano de recorte oblicuo (Lengyel): descarta todo lo que queda bajo el suelo
    _pl.setFromNormalAndCoplanarPoint(_n, _p0).applyMatrix4(mirrorCam.matrixWorldInverse);
    _clip.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const pm = mirrorCam.projectionMatrix, e = pm.elements;
    _q.x = (Math.sign(_clip.x) + e[8]) / e[0];
    _q.y = (Math.sign(_clip.y) + e[9]) / e[5];
    _q.z = -1.0;
    _q.w = (1.0 + e[10]) / e[14];
    _clip.multiplyScalar(2.0 / _clip.dot(_q));
    e[2] = _clip.x; e[6] = _clip.y; e[10] = _clip.z + 1.0 - 0.003; e[14] = _clip.w;
    mirrorCam.projectionMatrixInverse.copy(pm).invert();
  }

  function gpuBegin() {
    if (!timerExt || tqPending || tqActive) return;
    tq = gl.createQuery(); gl.beginQuery(timerExt.TIME_ELAPSED_EXT, tq); tqActive = true;
  }
  function gpuEnd() { if (tqActive) { gl.endQuery(timerExt.TIME_ELAPSED_EXT); tqActive = false; tqPending = true; } }
  function gpuPoll() {
    if (!tqPending) return;
    const avail = gl.getQueryParameter(tq, gl.QUERY_RESULT_AVAILABLE);
    const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT);
    if (avail || disjoint) {
      if (avail && !disjoint) {
        const ms = gl.getQueryParameter(tq, gl.QUERY_RESULT) / 1e6;
        R.stats.gpu = R.stats.gpuValid ? M.lerp(R.stats.gpu, ms, 0.15) : ms;
        R.stats.gpuValid = true;
      }
      gl.deleteQuery(tq); tq = null; tqPending = false;
    }
  }

  // ------------------------------------------------------------------ resolución dinámica
  let drsT = 0, drsCool = 0, drsBad = 0, drsHold = 3, drsCeil = 9, drsCeilT = 0;
  // Pausa los ajustes unos segundos (arranque, tirones aislados, pestaña en segundo plano): esas medidas no son rendimiento real.
  R.drsHold = function (s) { drsHold = Math.max(drsHold, s); };
  // FPS que de verdad se pueden sostener: con vsync sólo existen los divisores de la frecuencia del monitor.
  // Se elige el divisor más bajo que no quede por debajo del objetivo elegido (143 Hz y objetivo 60 ó 75 -> 71,5 FPS).
  R.targetFps = function () {
    const want = Math.max(30, G.settings.fpsTarget || 60), hz = G.refreshHz || 0;
    if (!(hz > 0)) return want;
    return hz / Math.max(1, Math.floor(hz / (want * 0.95)));
  };
  function drs(dt) {
    const Q = G.Q, st = R.stats;
    if (!G.settings.drs || G.urlParams.get('scale')) return;
    if (drsHold > 0) { drsHold -= dt; drsT = 0; drsBad = 0; return; }
    drsT += dt; if (drsCool > 0) drsCool -= dt;
    if (drsT < 0.6) return;
    drsT = 0; if (drsCeilT > 0) drsCeilT -= 0.6;
    // Si no se pudo medir el monitor al arrancar (pestaña en segundo plano) y ni la GPU ni la CPU limitan,
    // el ritmo de fotogramas lo está marcando el propio monitor: se deduce de ahí su frecuencia.
    if (!(G.refreshHz > 0) && st.gpuValid && st.ms > 3 && st.ms < 40 && st.gpu < st.ms * 0.5 && st.cpu < st.ms * 0.5) {
      const hz = 1000 / st.ms;
      for (const c of [60, 72, 75, 90, 100, 120, 144, 165, 240]) if (Math.abs(hz - c) / c < 0.05) { G.refreshHz = c; break; }
    }
    const budget = 1000 / R.targetFps();
    const slow = st.ms > budget * 1.07;
    if (st.gpuValid) {
      // Sólo se baja resolución cuando el ritmo real de fotogramas no llega al objetivo y la GPU es la causa
      // (o cuando ya no queda margen); se sube mientras la GPU vaya holgada.
      const load = st.gpu / budget;
      if (slow && load > 0.7) R.setScale(R.scale * Math.max(0.85, Math.sqrt(0.78 / load)));
      else if (!slow && load > 0.95) R.setScale(R.scale - 0.03);
      else if (!slow && load < 0.66 && drsCool <= 0) { R.setScale(R.scale + 0.05); drsCool = 1.5; }
    } else {
      // Sin temporizador de GPU: se tantea hacia arriba y se recuerda durante un rato la escala que no se pudo sostener.
      if (st.ms > budget * 1.14) {
        drsBad++;
        if (drsBad >= 2) { drsCeil = R.scale - 0.05; drsCeilT = 60; R.setScale(R.scale - 0.05); drsCool = 6; drsBad = 0; }
      } else {
        drsBad = 0;
        if (drsCool <= 0 && !slow && (drsCeilT <= 0 || R.scale + 0.05 <= drsCeil + 0.001)) { R.setScale(R.scale + 0.05); drsCool = 4; }
      }
    }
  }

  // ------------------------------------------------------------------ fotograma
  let lastT = 0;
  R.render = function (dt) {
    const Q = G.Q, st = R.stats, post = R.post;
    const t0 = performance.now();
    if (lastT) {
      const fd = t0 - lastT;
      if (fd > Math.max(80, st.ms * 3)) drsHold = Math.max(drsHold, 2.5);      // tirón aislado o pestaña sin prioridad
      if (fd < 500) st.ms = M.lerp(st.ms, fd, 0.08);
      st.fps = 1000 / st.ms;
    }
    lastT = t0;
    frameNo++;
    gpuPoll();
    renderer.info.reset();

    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    csmCam.matrixWorld.copy(camera.matrixWorld);
    csmCam.matrixWorldInverse.copy(camera.matrixWorld).invert();
    G.csm.update();
    renderer.shadowMap.needsUpdate = true;
    if (R.spot.castShadow) R.spot.shadow.needsUpdate = R.spot.intensity > 0.01;

    gpuBegin();
    // 1) reflejo planar
    if (R.planarOn) {
      setupMirror();
      uni.uReflTex.value = dummyTex; uni.uReflOn.value = 0;
      renderer.setRenderTarget(T.mirror);
      renderer.render(scene, mirrorCam);
      uni.uReflTex.value = T.mirror.texture; uni.uReflOn.value = 1;
    }
    // 2) escena principal (HDR + MSAA)
    G.Fuente?.refract?.(renderer, camera);
    renderer.setRenderTarget(T.scene);
    renderer.render(scene, camera);

    // 3) sonda de entorno (caras escalonadas)
    if (R.probeOn) {
      if (probeFace === 0) { probePos.copy(camera.position); if (probePos.y < 2.2) probePos.y = 2.2; }
      cubeCam.position.copy(probePos);
      cubeCam.updateMatrixWorld();
      if (cubeCam.coordinateSystem !== renderer.coordinateSystem) { cubeCam.coordinateSystem = renderer.coordinateSystem; cubeCam.updateCoordinateSystem(); cubeCam.updateMatrixWorld(true); }
      uni.uProbePass.value = 1;
      const faces = probeCycle === 0 ? 6 : Q.probeFaces;
      for (let i = 0; i < faces; i++) {
        renderer.setRenderTarget(cubeRT, probeFace, 0);
        renderer.render(scene, cubeCam.children[probeFace]);
        probeFace++;
        if (probeFace >= 6) {
          probeFace = 0; probeCycle++;
          pmremRT = pmrem.fromCubemap(cubeRT.texture, pmremRT || null);
          if (scene.environment !== pmremRT.texture) scene.environment = pmremRT.texture;
          break;
        }
      }
      uni.uProbePass.value = 0;
    }

    // 4) postproceso
    const pe = camera.projectionMatrix.elements;
    const depthTex = T.scene.depthTexture, sceneTex = T.scene.texture;
    if (Q.ao > 0) {
      P.ao.uniforms.tDepth.value = depthTex; P.ao.uniforms.uProj.value.set(pe[0], pe[5], pe[10], pe[14]);
      P.ao.uniforms.uTexel.value.set(1 / st.w, 1 / st.h); P.ao.uniforms.uFrame.value = frameNo % 8;
      blit(P.ao, T.aoA);
      P.aoBlur.uniforms.tDepth.value = depthTex; P.aoBlur.uniforms.uProj.value.set(pe[0], pe[5], pe[10], pe[14]);
      P.aoBlur.uniforms.tAO.value = T.aoA.texture; P.aoBlur.uniforms.uDir.value.set(1 / T.aoA.width, 0); blit(P.aoBlur, T.aoB);
      P.aoBlur.uniforms.tAO.value = T.aoB.texture; P.aoBlur.uniforms.uDir.value.set(0, 1 / T.aoA.height); blit(P.aoBlur, T.aoA);
    }
    // exposición automática (medición en un único píxel, 240 muestras tramadas)
    {
      const prev = lumRT[lumI]; lumI ^= 1; const cur = lumRT[lumI], lu = P.lum.uniforms, snapAE = R.aeReset || frameNo < 3;
      lu.tScene.value = sceneTex; lu.tPrev.value = prev.texture;
      const holdAE = !snapAE && G.uni.uPulseP.value.y > 0;          // el destello del Pulso OneCube no debe cerrar el "iris"
      lu.uL.value.set(snapAE ? 1 : (holdAE ? 0 : 1 - Math.exp(-dt * 3.0)), snapAE ? 1 : (holdAE ? 0 : 1 - Math.exp(-dt * 2.4)), Math.random(), Math.random());
      R.aeReset = false;
      blit(P.lum, cur);
      P.bright.uniforms.tLum.value = cur.texture; P.comp.uniforms.tLum.value = cur.texture;
      P.comp.uniforms.uAE.value.set(0.17, 0.7, post.aeMin, post.ae ? post.aeMax : post.aeMin);
      if (!post.ae) P.comp.uniforms.uAE.value.set(0.17, 0.0, 1, 1);
    }
    // bloom
    P.bright.uniforms.tScene.value = sceneTex; P.bright.uniforms.uTexel.value.set(1 / st.w, 1 / st.h); P.bright.uniforms.uBP.value.x = post.exposure;
    blit(P.bright, T.down[0]);
    for (let i = 1; i < T.down.length; i++) {
      P.down.uniforms.tSrc.value = T.down[i - 1].texture; P.down.uniforms.uTexel.value.set(1 / T.down[i - 1].width, 1 / T.down[i - 1].height);
      blit(P.down, T.down[i]);
    }
    let src = T.down[T.down.length - 1];
    for (let i = T.up.length - 1; i >= 0; i--) {
      P.up.uniforms.tSrc.value = src.texture; P.up.uniforms.tBase.value = T.down[i].texture; P.up.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      blit(P.up, T.up[i]); src = T.up[i];
    }
    // rayos de sol
    let rays = 0;
    if (Q.rays && post.rays > 0.004) {
      _sun.copy(G.Sky.state.usingMoon ? uni.uMoonDir.value : uni.uSunDir.value).multiplyScalar(1000).add(camera.position).project(camera);
      const fwd = _v.set(0, 0, -1).transformDirection(camera.matrixWorld).dot(G.Sky.state.usingMoon ? uni.uMoonDir.value : uni.uSunDir.value);
      if (fwd > 0.12) {
        const su = _sun.x * 0.5 + 0.5, sv = _sun.y * 0.5 + 0.5;
        const edge = M.smooth(1.7, 0.9, Math.max(Math.abs(_sun.x), Math.abs(_sun.y)));
        rays = post.rays * edge * M.smooth(0.12, 0.4, fwd);
        if (rays > 0.004) {
          P.rayMask.uniforms.tScene.value = sceneTex; P.rayMask.uniforms.tDepth.value = depthTex; P.rayMask.uniforms.uSun.value.set(su, sv, camera.aspect);
          blit(P.rayMask, T.rayA);
          P.rayBlur.uniforms.uSun.value.set(su, sv, camera.aspect);
          P.rayBlur.uniforms.tSrc.value = T.rayA.texture; P.rayBlur.uniforms.uRP.value.set(0.55, frameNo % 16); blit(P.rayBlur, T.rayB);
          P.rayBlur.uniforms.tSrc.value = T.rayB.texture; P.rayBlur.uniforms.uRP.value.set(0.22, (frameNo + 7) % 16); blit(P.rayBlur, T.rayA);
        }
      }
    }
    // composición
    const cu = P.comp.uniforms;
    cu.tScene.value = sceneTex; cu.tBloom.value = T.up[0].texture; cu.tFlare.value = T.down[3].texture;
    cu.tAO.value = Q.ao > 0 ? T.aoA.texture : R.white; cu.tRays.value = rays > 0.004 ? T.rayA.texture : dummyTex;
    cu.tDirt.value = Q.lensFx ? G.Tex.lensDirt : dummyTex;
    cu.uP.value.set(post.exposure, post.bloom * M.clamp(G.settings.bloom, 0, 2), Q.ao > 0 ? post.ao : 0, rays);
    cu.uGr.value.set(post.sat, post.contrast, post.vignette, post.grain);
    cu.uFx.value.set(post.ca, G.settings.motionBlur ? post.speed : 0, Q.lensFx ? post.rainLens : 0, post.pulse);
    cu.uFx2.value.set(Q.lensFx ? post.flare : 0, post.fade, uni.uTime.value % 1000, camera.aspect);
    cu.uTint.value.copy(post.tint); cu.uLift.value.copy(post.lift);
    blit(P.comp, T.ldr);
    // salida: FXAA + nitidez + tramado
    P.final.uniforms.tSrc.value = T.ldr.texture; P.final.uniforms.uTexel.value.set(1 / st.w, 1 / st.h);
    P.final.uniforms.uFP.value.set(R.scale < 0.99 ? 0.45 : 0.26, Q.fxaa ? 1 : 0);
    blit(P.final, null);
    gpuEnd();

    st.calls = renderer.info.render.calls; st.tris = renderer.info.render.triangles;
    st.cpu = M.lerp(st.cpu, performance.now() - t0, 0.1);
    drs(dt);
  };

  // Captura el fotograma actual como PNG (modo foto)
  R.screenshot = function (cb) {
    R.render(0);
    renderer.domElement.toBlob((b) => cb(b), 'image/png');
  };
  // Precompila los shaders para evitar tirones en el primer fotograma
  R.warmup = function () {
    try { renderer.compile(scene, camera); } catch (e) { /* no crítico */ }
  };
})();
