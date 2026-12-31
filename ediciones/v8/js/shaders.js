// ONECUBE — uniformes globales, trozos GLSL compartidos y materiales.
// Todos los materiales iluminados son MeshStandard/Physical de three.js "parcheados" con:
//   · rejilla de luces estáticas+dinámicas (farolas, neones, faros) evaluada por píxel
//   · niebla atmosférica con dispersión solar coherente con el cielo
//   · onda del "Pulso OneCube" y efectos de mojado
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE;
  const S = G.Shaders = {};

  const V2 = (x, y) => new THREE.Vector2(x, y);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const V4 = (x, y, z, w) => new THREE.Vector4(x, y, z, w);

  // ------------------------------------------------------------------ uniformes compartidos (un único objeto por uniforme)
  const uni = G.uni = {
    uTime: { value: 0 },
    uSunDir: { value: V3(0, 1, 0) },
    uMoonDir: { value: V3(0, 1, 0) },
    uLightDir: { value: V3(0, 1, 0) },
    uLightCol: { value: V3(1, 1, 1) },
    uDayLight: { value: V3(1, 1, 1) },     // luz ambiente+sol aproximada para materiales sin iluminar (carteles)
    uAmbInt: { value: V3(1, 1, 1) },       // luz que entra por las ventanas de día
    uSkyZen: { value: V3(0.2, 0.4, 0.8) },
    uSkyHor: { value: V3(0.6, 0.75, 0.9) },
    uFogCol: { value: V3(0.6, 0.7, 0.8) },
    uFogSun: { value: V3(0, 0, 0) },
    uFogP: { value: V4(0.0006, 0.012, 0.96, 8) },
    uNight: { value: 0 },
    uLampOn: { value: 0 },
    uNeonOn: { value: 0 },
    uWinLit: { value: 0.05 },
    uWet: { value: 0 },
    uRain: { value: 0 },
    uSnowCover: { value: 0 },
    uPuddle: { value: 0 },
    uWind: { value: V4(0.8, 0.6, 0.3, 0) },
    uReflTex: { value: null },
    uReflMat: { value: new THREE.Matrix4() },
    uReflOn: { value: 0 },
    uWakeTex: { value: null },
    uWakeArea: { value: V4(0, 0, 0, 0) },  // centro XZ, escala UV, medio (1 mar, -1 charcos, 0 reposo)
    uLGPos: { value: null }, uLGCol: { value: null }, uLGDPos: { value: null }, uLGDCol: { value: null },
    uLGParams: { value: V4(0, 0, 20, 0) },
    uLGDims: { value: V2(1, 1) },
    uDynCells: { value: V3(0, 0, 0) },
    uPulse: { value: V4(0, 0, 0, 0) },
    uPulseP: { value: V4(6, 0, 0, 0) },
    uPulseCol: { value: V3(1.0, 0.7, 0.2) },
    uNoise: { value: null },
    uRand: { value: null },
    uProbePass: { value: 0 },
    uLightning: { value: 0 },
    uBeat: { value: 0 }
  };

  // ------------------------------------------------------------------ GLSL compartido
  const GLSL_ATMO = /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uFogCol;
uniform vec3 uFogSun;
uniform vec4 uFogP;
vec3 gFogColor(vec3 dir) {
  float s = max(dot(dir, uSunDir), 0.0);
  return uFogCol + uFogSun * pow(s, uFogP.w);
}
float gFogAmount(vec3 cam, vec3 dir, float dist) {
  float k = uFogP.y;
  float t = clamp(k * dir.y * dist, -30.0, 30.0);
  float integ = abs(t) > 1e-3 ? (1.0 - exp(-t)) / t : 1.0 - 0.5 * t;
  float od = uFogP.x * exp(-k * max(cam.y, 0.0)) * dist * integ;
  return min(1.0 - exp(-od), uFogP.z);
}
vec3 gApplyFog(vec3 col, vec3 wpos) {
  vec3 v = wpos - cameraPosition;
  float d = length(v);
  vec3 dir = v / max(d, 1e-4);
  return mix(col, gFogColor(dir), gFogAmount(cameraPosition, dir, d));
}
`;

  const GLSL_COMMON_FRAG = /* glsl */`
precision highp sampler2DArray;
varying vec3 vWPos;
varying vec3 vWNrm;
uniform float uTime;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform float uNight;
uniform float uLampOn;
uniform float uWet;
uniform float uRain;
uniform float uSnowCover;
uniform float uPuddle;
uniform sampler2D uNoise;
uniform sampler2D uRand;
uniform sampler2D uLGPos;
uniform sampler2D uLGCol;
uniform sampler2D uLGDPos;
uniform sampler2D uLGDCol;
uniform vec4 uLGParams;
uniform vec2 uLGDims;
uniform vec3 uDynCells;
uniform vec4 uPulse;
uniform vec4 uPulseP;
uniform vec3 uPulseCol;
uniform float uProbePass;
` + GLSL_ATMO + /* glsl */`
vec3 gPulse(vec3 wpos) {
  if (uPulseP.y <= 0.0) return vec3(0.0);
  float d = distance(wpos, uPulse.xyz);
  float x = (d - uPulse.w) / uPulseP.x;
  float band = exp(-x * x);
  float trail = smoothstep(-7.0, 0.0, x) * step(x, 0.0) * 0.22;
  float lines = 0.55 + 0.45 * step(0.5, fract(wpos.y * 0.45 - uTime * 2.5));
  return uPulseCol * (band * lines + trail) * uPulseP.y;
}
vec4 gRand4(vec2 cell) { return texelFetch(uRand, ivec2(mod(cell, 256.0)), 0); }
// Nieve en superficies que miran hacia arriba. Reutiliza el ruido de cada
// material para variar el espesor sin lecturas extra de textura.
void gSnow(inout vec3 albedo, inout float rough, inout float metal, float up, float grain, float retention) {
  if (uSnowCover <= 0.0) return;
  float slope = smoothstep(0.35, 0.85, up);
  float patchiness = smoothstep(0.15, 0.95, uSnowCover + (grain - 0.5) * 1.6);
  float cover = retention * slope * mix(uSnowCover, patchiness, 0.65) * smoothstep(0.0, 0.2, uSnowCover);
  albedo = mix(albedo, vec3(0.77, 0.84, 0.93) * (0.83 + 0.24 * grain), cover);
  rough = mix(rough, 0.93, cover);
  metal *= 1.0 - cover;
}
`;

  // Rejilla de luces: se inserta justo después de <lights_fragment_begin>
  const GLSL_LGRID = /* glsl */`
#ifdef G_LGRID
{
  vec2 gLc = (vWPos.xz - uLGParams.xy) / uLGParams.z;
  if (gLc.x >= 0.0 && gLc.y >= 0.0 && gLc.x < uLGDims.x && gLc.y < uLGDims.y) {
    ivec2 gCi = ivec2(gLc);
    IncidentLight gIL;
    gIL.visible = true;
    if (uLGParams.w > 0.002) {
      for (int k = 0; k < G_LGK; k++) {
        vec4 pr = texelFetch(uLGPos, ivec2(gCi.x * G_LGK + k, gCi.y), 0);
        if (pr.w <= 0.0) break;
        vec3 Lw = pr.xyz - vWPos;
        float d2 = dot(Lw, Lw), r2 = pr.w * pr.w;
        if (d2 < r2) {
          vec3 lc = texelFetch(uLGCol, ivec2(gCi.x * G_LGK + k, gCi.y), 0).rgb;
          float w = 1.0 - d2 / r2;
          gIL.color = lc * (w * w / (1.0 + d2 * 0.12) * uLGParams.w);
          gIL.direction = normalize((viewMatrix * vec4(Lw, 0.0)).xyz);
          RE_Direct(gIL, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
        }
      }
    }
    gCi -= ivec2(uDynCells.xy);
    if (min(gCi.x, gCi.y) >= 0 && max(gCi.x, gCi.y) < int(uDynCells.z)) for (int k = 0; k < G_LGKD; k++) {
      vec4 pr = texelFetch(uLGDPos, ivec2(gCi.x * G_LGKD + k, gCi.y), 0);
      if (pr.w <= 0.0) break;
      vec3 Lw = pr.xyz - vWPos;
      float d2 = dot(Lw, Lw), r2 = pr.w * pr.w;
      if (d2 < r2) {
        vec3 lc = texelFetch(uLGDCol, ivec2(gCi.x * G_LGKD + k, gCi.y), 0).rgb;
        float w = 1.0 - d2 / r2;
        gIL.color = lc * (w * w / (1.0 + d2 * 0.12));
        gIL.direction = normalize((viewMatrix * vec4(Lw, 0.0)).xyz);
        RE_Direct(gIL, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
    }
  }
}
#endif
`;

  const GLSL_VERT_PARS = /* glsl */`
varying vec3 vWPos;
varying vec3 vWNrm;
`;
  const GLSL_VERT_END = /* glsl */`
{
  vec4 gWp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    gWp = instanceMatrix * gWp;
  #endif
  gWp = modelMatrix * gWp;
  vWPos = gWp.xyz;
  vec3 gWn = objectNormal;
  #ifdef USE_INSTANCING
    gWn = mat3(instanceMatrix) * gWn;
  #endif
  vWNrm = normalize(mat3(modelMatrix) * gWn);
}
`;
  const GLSL_FINAL = /* glsl */`
gl_FragColor.rgb += gPulse(vWPos);
gl_FragColor.rgb = gApplyFog(gl_FragColor.rgb, vWPos);
gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(mix(4000.0, 5.0, uProbePass)));
`;

  const COMMON_UNI = ['uTime', 'uSunDir', 'uLightDir', 'uLightCol', 'uFogCol', 'uFogSun', 'uFogP', 'uNight', 'uLampOn', 'uWet', 'uRain', 'uSnowCover', 'uPuddle',
    'uNoise', 'uRand', 'uLGPos', 'uLGCol', 'uLGDPos', 'uLGDCol', 'uLGParams', 'uLGDims', 'uDynCells', 'uPulse', 'uPulseP', 'uPulseCol', 'uProbePass'];

  // Evita reservar dos atlas 4K completos en las calidades de menor memoria.
  S.prepareMap = async function (map, limit = 4096) {
    const img = map.image;
    map.anisotropy = 4;
    if (G.qualityName === 'bajo' || G.qualityName === 'medio') limit *= 0.5;
    const scale = limit / Math.max(img.width, img.height);
    if (scale >= 1 || typeof createImageBitmap !== 'function') return;
    try {
      map.image = await createImageBitmap(img, {
        resizeWidth: Math.round(img.width * scale), resizeHeight: Math.round(img.height * scale),
        resizeQuality: 'high', colorSpaceConversion: 'none'
      });
      map.needsUpdate = true;
      img.close?.();
    } catch (e) { console.warn('Se mantiene la textura GLB original', e); }
  };

  // ------------------------------------------------------------------ parcheo de materiales estándar
  // opt: { key, vertPars, vertBegin, vertEnd, fragPars, fragSurface, fragMaterial, fragIBL, fragFinal, uniforms:[nombres], extra:{uniformes propios}, csm, defines }
  S.patch = function (mat, opt) {
    opt = opt || {};
    const useCsm = opt.csm !== false && !!G.csm;
    if (useCsm) G.csm.setupMaterial(mat);
    const csmHook = useCsm ? mat.onBeforeCompile : null;
    mat.defines = Object.assign(mat.defines || {}, { G_LGRID: 1, G_LGK: G.Q.lgK, G_LGKD: 6 }, opt.defines || {});
    mat.onBeforeCompile = function (shader) {
      if (csmHook) csmHook(shader);
      for (const n of COMMON_UNI) shader.uniforms[n] = uni[n];
      if (opt.uniforms) for (const n of opt.uniforms) shader.uniforms[n] = uni[n];
      if (opt.extra) Object.assign(shader.uniforms, opt.extra);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + GLSL_VERT_PARS + (opt.vertPars || ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (opt.vertBegin || ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + GLSL_VERT_END + (opt.vertEnd || ''));
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + GLSL_COMMON_FRAG + (opt.fragPars || ''))
        .replace('#include <lights_physical_fragment>', (opt.fragSurface || '') + '\n#include <lights_physical_fragment>\n' + (opt.fragMaterial || ''))
        .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + GLSL_LGRID)
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + (opt.fragIBL || ''))
        .replace('#include <fog_fragment>', GLSL_FINAL + (opt.fragFinal || ''));
    };
    const key = 'g:' + (opt.key || 'base') + ':' + JSON.stringify(mat.defines);
    mat.customProgramCacheKey = () => key;
    return mat;
  };

  // ------------------------------------------------------------------ FACHADAS (edificios)
  const FACADE_VERT_PARS = /* glsl */`
attribute vec4 aFac;
attribute vec4 aFac2;
attribute vec4 aFac3;
attribute vec3 aTint;
varying vec2 vFUv;
varying vec4 vFac;
varying vec4 vFac2;
varying vec4 vFac3;
varying vec3 vTint;
`;
  const FACADE_VERT_BEGIN = /* glsl */`
vFUv = uv; vFac = aFac; vFac2 = aFac2; vFac3 = aFac3; vTint = aTint;
`;
  const FACADE_FRAG_PARS = /* glsl */`
uniform sampler2DArray uWallA;
uniform sampler2DArray uWallN;
uniform sampler2D uInterior;
uniform float uWinLit;
uniform vec3 uAmbInt;
varying vec2 vFUv;
varying vec4 vFac;
varying vec4 vFac2;
varying vec4 vFac3;
varying vec3 vTint;
vec3 gGlassTint(float i) {
  if (i < 0.5) return vec3(0.11, 0.24, 0.47);
  if (i < 1.5) return vec3(0.045, 0.31, 0.38);
  if (i < 2.5) return vec3(0.60, 0.43, 0.26);
  if (i < 3.5) return vec3(0.62, 0.66, 0.70);
  if (i < 4.5) return vec3(0.057, 0.063, 0.123);
  if (i < 5.5) return vec3(0.74, 0.57, 0.24);
  if (i < 6.5) return vec3(0.056, 0.19, 0.24);
  return vec3(0.05, 0.06, 0.07);
}
`;
  const FACADE_FRAG_SURFACE = /* glsl */`
{
  vec3 Nw = normalize(vWNrm);
  float up = Nw.y;
  vec3 Vw = normalize(vWPos - cameraPosition);
  vec2 gFw = fwidth(vFUv);
  float roofish = step(0.5, up);
  float layer = floor(mix(vFac.z, vFac3.w, roofish) + 0.5);
  vec2 wuv = mix(vFUv, vWPos.xz, roofish) * 0.25;
  vec4 wA = texture(uWallA, vec3(wuv, layer));
  vec4 wN = texture(uWallN, vec3(wuv, layer));
  float macro = texture(uNoise, vWPos.xz * 0.011 + vWPos.y * 0.013).r;
  float grime = texture(uNoise, vec2(vFUv.x * 0.13 + vFac.w * 7.0, vFUv.y * 0.012)).g;
  vec3 alb = wA.rgb * vTint * (0.86 + 0.28 * macro);
  alb *= mix(1.0, 0.70, smoothstep(0.45, 0.8, grime) * (1.0 - roofish) * 0.8);
  alb *= mix(0.76, 1.0, max(smoothstep(0.0, 1.5, vFUv.y), roofish));
  float rough = wN.b;
  float metal = (layer > 3.5 && layer < 5.5) ? 0.5 : 0.0;
  vec3 Tw = roofish > 0.5 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(Nw.z, 0.0, -Nw.x) + vec3(1e-6, 0.0, 0.0));
  vec3 Bw = roofish > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec2 nxy = wN.rg * 2.0 - 1.0;
  vec3 nrmW = normalize(Nw + (Tw * nxy.x + Bw * nxy.y) * 0.9);
  float glass = 0.0;
  vec3 emis = vec3(0.0);
  if (vFac2.w > 0.5 && abs(up) < 0.3) {
    float gH = vFac2.y;
    float yy = vFUv.y - gH;
    bool shop = yy < 0.0;
    vec2 csz = shop ? vec2(max(vFac2.z, 0.5), max(gH, 0.5)) : vFac.xy;
    vec2 q = shop ? vFUv / csz : vec2(vFUv.x, yy) / csz;
    vec2 cell = floor(q);
    vec2 f = fract(q);
    if (shop) { cell.y = -1.0; f.y = clamp(q.y, 0.0, 1.0); }
    vec2 fw = gFw / csz;
    float fwm = max(gFw.x, gFw.y);
    float style = shop ? 8.0 : floor(vFac2.x + 0.5);
    vec4 R;
    if (style < 0.5) R = vec4(0.20, 0.80, 0.26, 0.80);
    else if (style < 1.5) R = vec4(-1.0, 2.0, 0.30, 0.78);
    else if (style < 2.5) R = vec4(-1.0, 2.0, -1.0, 2.0);
    else if (style < 3.5) R = vec4(0.12, 0.88, 0.16, 0.88);
    else if (style < 4.5) R = vec4(0.14, 0.86, 0.04, 0.80);
    else if (style < 5.5) R = vec4(0.25, 0.75, 0.56, 0.86);
    else if (style < 6.5) R = vec4(0.16, 0.84, -1.0, 2.0);
    else if (style < 7.5) R = vec4(0.30, 0.70, 0.30, 0.74);
    else R = vec4(0.04, 0.96, 0.09, 0.80);
    float win = smoothstep(R.x - fw.x, R.x + fw.x, f.x) * (1.0 - smoothstep(R.y - fw.x, R.y + fw.x, f.x))
              * smoothstep(R.z - fw.y, R.z + fw.y, f.y) * (1.0 - smoothstep(R.w - fw.y, R.w + fw.y, f.y));
    if (shop && vFac2.z < 0.5) win = 0.0;      // planta baja ciega (sin escaparate)
    if (style > 2.5 && style < 3.5) win *= smoothstep(0.06 - fw.x, 0.06 + fw.x, abs(f.x - 0.5));
    // marcos y montantes (en metros)
    vec2 dE = vec2(min(f.x - R.x, R.y - f.x) * csz.x, min(f.y - R.z, R.w - f.y) * csz.y);
    float fth = (style > 1.5 && style < 2.5) ? 0.05 : 0.07;
    float lodF = min(1.0, 2.0 * fth / max(fwm, 1e-4));
    float fr = (1.0 - smoothstep(fth - fwm, fth + fwm, min(dE.x, dE.y))) * lodF;
    float mull = 0.0;
    if (style > 0.5 && style < 2.5) mull = (1.0 - smoothstep(0.035 - fwm, 0.035 + fwm, min(f.x, 1.0 - f.x) * csz.x)) * lodF;
    if (style < 0.5 || style > 6.5) mull = max(mull, (1.0 - smoothstep(0.025 - fwm, 0.025 + fwm, abs(f.x - 0.5) * csz.x)) * lodF);
    if (style > 7.5) mull = max(mull, (1.0 - smoothstep(0.03 - fwm, 0.03 + fwm, abs(f.x - 0.5) * csz.x)) * lodF * step(f.y, 0.62));
    float spandrel = (style > 1.5 && style < 2.5) ? 1.0 - smoothstep(0.20 - fw.y, 0.20 + fw.y, f.y) : 0.0;
    if (style > 1.5 && style < 2.5) mull = max(mull, (1.0 - smoothstep(0.03 - fwm, 0.03 + fwm, abs(f.y - 0.20) * csz.y)) * lodF);
    float frame = win * max(fr, mull);
    glass = win * (1.0 - max(fr, mull));
    float gMetal = vFac3.x;
    vec3 gTint = gGlassTint(vFac3.z);
    if (glass > 0.002) {
      vec2 rid = cell + floor(vFac.w * 251.0) * vec2(1.0, 3.0);
      vec4 r1 = gRand4(rid);
      vec4 r2 = gRand4(rid + vec2(57.0, 131.0));
      float floorR = gRand4(vec2(cell.y * 7.0 + 3.0, vFac.w * 255.0)).r;
      float lr = mix(r1.x, floorR, shop ? 0.0 : 0.45);
      float litFrac = shop ? clamp(uWinLit * 2.4, 0.0, 0.96) : clamp(uWinLit * (1.0 + vFac3.y), 0.0, 1.0);
      float lodc = smoothstep(0.22, 0.9, max(fw.x, fw.y));
      float lit = mix(step(lr, litFrac), litFrac, lodc);
      vec3 lcol = mix(vec3(1.0, 0.70, 0.40), vec3(0.82, 0.90, 1.0), step(0.60, r1.y));
      if (gMetal > 0.4 && r1.y > 0.19) {
        // Los locales de una misma planta comparten luz, con variación por ventana.
        lcol = mix(vec3(0.14, 0.76, 1.0), vec3(0.65, 0.35, 1.0), smoothstep(0.34, 0.81, floorR));
        lcol = mix(lcol, vec3(0.72, 0.88, 1.0), 0.45 * r2.z);
      }
      if (r1.y > 0.94) lcol = mix(vec3(1.0, 0.22, 0.58), vec3(0.25, 0.55, 1.0), r1.z);
      float lint = shop ? mix(0.62, 0.95, r1.w) : mix(0.55, 1.45, r1.w);      // escaparates: luz uniforme y sin quemar el interior
      if (r2.x > 0.88 && !shop) { lcol = vec3(0.42, 0.58, 1.0); lint = 0.5 + 0.28 * sin(uTime * 9.0 + r2.y * 40.0) * sin(uTime * 3.7 + r2.z * 9.0); }
      vec3 room = vec3(0.5) * (0.7 + 0.5 * r2.w);
      #ifdef G_INTERIORS
      if (lodc < 0.97) {
        vec3 Vf = vec3(dot(Vw, Tw), Vw.y, -dot(Vw, Nw));
        vec3 dim = vec3(csz.x, csz.y, shop ? 7.0 : 4.5);
        vec3 dr = Vf / dim;
        dr.z = max(dr.z, 1e-4);
        dr.x = abs(dr.x) < 1e-5 ? 1e-5 : dr.x;
        dr.y = abs(dr.y) < 1e-5 ? 1e-5 : dr.y;
        vec3 p0 = vec3(f.x, f.y, 0.0);
        vec3 t3 = (step(vec3(0.0), dr) - p0) / dr;
        float t = min(t3.x, min(t3.y, t3.z));
        vec3 hp = p0 + dr * t;
        vec3 wcol = mix(vec3(0.74, 0.68, 0.58), vec3(0.80, 0.82, 0.86), r2.w);
        bool back = t3.z <= t + 1e-5;
        bool side = !back && t3.x <= t + 1e-5;
        if (back) {
          float tile = shop ? 5.0 + floor(r1.z * 1.999) : floor(r1.z * 4.999 + step(0.5, vFac3.y + 0.5) * 0.0);
          if (!shop && r2.z > 0.72) tile = 7.0;
          vec2 tuv = clamp(hp.xy, 0.012, 0.988);
          vec2 auv = vec2((mod(tile, 4.0) + tuv.x) * 0.25, 1.0 - (floor(tile / 4.0) + (1.0 - tuv.y)) * 0.5);
          float lod = clamp(log2(max(fw.x, fw.y) * 256.0), 0.0, 6.0);
          room = textureLod(uInterior, auv, lod).rgb;
        } else if (side) {
          room = wcol * (0.60 + 0.26 * hp.y);
          if (shop) {
            // Vitrinas vistas de perfil. Bastidores, huecos y tiras de luz por balda.
            vec2 bay = hp.zy * vec2(8.0, 4.0);
            vec2 loc = fract(bay);
            float shelf = smoothstep(0.06, 0.11, loc.y) * (1.0 - smoothstep(0.82, 0.87, loc.y));
            float frame = smoothstep(0.02, 0.08, min(loc.x, 1.0 - loc.x));
            vec3 panel = mix(vec3(0.13,0.16,0.24), vec3(0.65,0.78,0.92), gRand4(rid + floor(bay)).z);
            room = mix(room, vec3(0.055) + panel * (shelf * frame) + vec3(0.9) * step(0.96, loc.y), 0.83 * (1.0 - lodc));
          }
        } else {
          room = dr.y > 0.0 ? vec3(0.86) : mix(vec3(0.30, 0.24, 0.18), vec3(0.40, 0.40, 0.44), r2.w);
        }
        float ld = length((hp - vec3(0.5, 1.0, 0.45)) * dim);
        room *= 0.34 + 1.1 / (1.0 + ld * ld * 0.12);
        if (!back && !side && dr.y > 0.0) {
          vec2 lp = (hp.xz - vec2(0.5, 0.45)) * dim.xz;
          room += vec3(1.6) * exp(-dot(lp, lp) * 1.6);
        }
        room = mix(room, vec3(0.55), lodc);
      }
      #endif
      float wy = (f.y - R.z) / max(R.w - R.z, 1e-3);
      if (!shop && r2.y > 0.58) {
        float bl = step(1.0 - (0.25 + 0.6 * r2.z), wy) * (1.0 - lodc);
        room = mix(room, vec3(0.80, 0.76, 0.68) * (0.8 + 0.2 * step(0.5, fract(wy * 26.0))), bl);
      }
      float NdV = max(dot(-Vw, Nw), 0.0);
      float fres = 0.04 + 0.96 * pow(1.0 - NdV, 5.0);
      float trans = (1.0 - fres) * (1.0 - 0.72 * gMetal) * (1.0 - spandrel);
      emis = room * (lcol * (lint * lit * 1.5) + uAmbInt * 0.20) * trans * glass;
    }
    bool resi = style > 3.5 && style < 4.5;
    vec3 frameCol = resi ? vTint * 0.85 : vec3(0.055, 0.06, 0.066);
    alb = mix(alb, frameCol, frame);
    rough = mix(rough, 0.42, frame);
    metal = mix(metal, resi ? 0.0 : 0.6, frame);
    vec3 gDiff = mix(vec3(0.015), gTint, max(gMetal, spandrel * 0.6));
    alb = mix(alb, gDiff, glass);
    vec2 pd = gRand4(cell * 3.0 + 11.0).xy - 0.5;
    vec3 gN = normalize(Nw + (Tw * pd.x + Bw * pd.y) * 0.024 + Tw * (sin(vFUv.y * 0.9 + vFUv.x * 0.31) * 0.006));
    nrmW = normalize(mix(nrmW, gN, glass));
    rough = mix(rough, 0.06, glass);
    metal = mix(metal, max(gMetal, spandrel * 0.5), glass);
  }
  float wetK = uWet * (0.35 + 0.65 * roofish) * (1.0 - glass);
  diffuseColor.rgb = alb * mix(1.0, 0.78, wetK);
  roughnessFactor = mix(rough, rough * 0.5, wetK);
  metalnessFactor = metal;
  gSnow(diffuseColor.rgb, roughnessFactor, metalnessFactor, up, macro, 0.98);
  normal = normalize((viewMatrix * vec4(nrmW, 0.0)).xyz);
  totalEmissiveRadiance += emis;
}
`;

  // ------------------------------------------------------------------ SUELO (calzada, aceras, parques, playa)
  const GROUND_VERT_PARS = /* glsl */`
attribute vec4 aSurf;
uniform mat4 uReflMat;
varying vec4 vSurf;
varying vec4 vReflCoord;
`;
  // Mapa dinámico de contacto. RG = pendiente, B = espuma, A = desplazamiento en metros.
  const WAKE_GLSL = S.wakeGLSL = /* glsl */`
uniform sampler2D uWakeTex;
uniform vec4 uWakeArea;
vec4 gLocalWake(vec2 p) {
  vec2 offsetUV = (p - uWakeArea.xy) * uWakeArea.z;
  if (max(abs(offsetUV.x), abs(offsetUV.y)) >= 0.5) return vec4(0.0);
  vec4 w = textureLod(uWakeTex, offsetUV + 0.5, 0.0);
  return vec4((w.rg * 255.0 - 128.0) / 127.0, w.b, (w.a * 255.0 - 128.0) / 400.0);
}
`;
  const GROUND_FRAG_PARS = WAKE_GLSL + /* glsl */`
uniform sampler2DArray uGroundA;
uniform sampler2DArray uGroundN;
uniform sampler2D uReflTex;
uniform float uReflOn;
varying vec4 vSurf;
varying vec4 vReflCoord;
float gTileOf(float l) {
  if (l < 0.5) return 6.0; if (l < 1.5) return 8.0; if (l < 2.5) return 3.0; if (l < 3.5) return 2.0; if (l < 4.5) return 4.0;
  if (l < 5.5) return 5.0; if (l < 6.5) return 4.0; if (l < 7.5) return 2.0; if (l < 8.5) return 6.0; return 2.4;
}
vec2 gRipples(vec2 p) {
  vec2 acc = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 q = p * (i == 0 ? 2.2 : 3.7) + fi * 17.3;
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    vec4 h = gRand4(cell + fi * 91.0);
    float tt = fract(uTime * (0.9 + h.z * 0.6) + h.w);
    vec2 d = f - (h.xy - 0.5) * 0.5;
    float r = length(d), front = tt * 0.42;
    float ring = sin((r - front) * 55.0) * exp(-abs(r - front) * 22.0) * (1.0 - tt);
    acc += normalize(d + 1e-5) * ring;
  }
  return acc * 0.35;
}
`;
  const GROUND_FRAG_SURFACE = /* glsl */`
vec3 gGN = vec3(0.0, 1.0, 0.0);
float gGWet = 0.0;
{
  float layer = floor(vSurf.x + 0.5);
  vec2 guv = vWPos.xz / gTileOf(layer);
  vec4 gA = texture(uGroundA, vec3(guv, layer));
  vec4 gN = texture(uGroundN, vec3(guv, layer));
  vec3 gA2 = texture(uGroundA, vec3(guv.yx * 0.37 + 0.31, layer)).rgb;
  float macro = texture(uNoise, vWPos.xz * 0.004).r;
  float macro2 = texture(uNoise, vWPos.xz * 0.031).g;
  vec3 alb = mix(gA.rgb, gA2, 0.35 * vSurf.w) * (0.80 + 0.34 * macro) * (0.92 + 0.16 * macro2) * vSurf.y;
  vec2 nxy = gN.rg * 2.0 - 1.0;
  float rough = gN.b;
  float wetCap = vSurf.z;
  float wet = uWet * wetCap;
  // El pavimento pulido de avenidas y plazas conserva reflejos en seco.
  if (layer < 1.5 || layer == 3.0 || layer == 7.0 || layer == 9.0) {
    float polish = (0.42 + 0.29 * uNight) * (1.0 - uSnowCover);
    rough = mix(rough, 0.19 + 0.12 * macro2, polish);
    alb *= mix(vec3(1.0), vec3(0.62, 0.74, 0.92), polish);
    nxy *= 1.0 - 0.25 * polish;
  }
  float pudN = texture(uNoise, vWPos.xz * 0.045).b * 0.62 + texture(uNoise, vWPos.xz * 0.011).a * 0.38;
  float puddle = smoothstep(0.56, 0.66, pudN + (0.5 - gN.a) * 0.14) * uPuddle * step(0.75, wetCap);
  alb *= mix(1.0, 0.50, wet * 0.9);
  rough = mix(rough, 0.36, wet * 0.8);
  rough = mix(rough, 0.03, puddle);
  nxy *= (1.0 - puddle) * mix(1.0, 0.45, wet);
  if (uRain > 0.01 && (puddle + wet) > 0.05) nxy += gRipples(vWPos.xz) * (puddle * 0.9 + wet * 0.12) * uRain;
  if (uWakeArea.w < 0.0 && puddle > 0.01) {
    vec4 wake = gLocalWake(vWPos.xz);
    nxy += wake.xy * (2.8 * puddle);
    rough += wake.b * puddle * 0.14;
  }
  gGN = normalize(vec3(nxy.x, 1.0, nxy.y));
  gGWet = max(wet * 0.7, puddle);
  diffuseColor.rgb = alb;
  roughnessFactor = rough;
  metalnessFactor = 0.0;
  // Las calzadas con tráfico conservan menos nieve que las aceras.
  float retention = layer < 1.5 ? mix(0.19, 0.72, smoothstep(0.29, 0.74, pudN)) : 0.93;
  gSnow(diffuseColor.rgb, roughnessFactor, metalnessFactor, 1.0, mix(macro2, gN.a, 0.35), retention);
  normal = normalize((viewMatrix * vec4(gGN, 0.0)).xyz);
}
`;
  const GROUND_FRAG_MATERIAL = /* glsl */`
material.specularColor = mix(material.specularColor, vec3(0.06), gGWet);
`;
  const GROUND_FRAG_IBL = /* glsl */`
#if defined( RE_IndirectSpecular )
if (uReflOn > 0.5) {
  vec2 ruv = vReflCoord.xy / max(vReflCoord.w, 1e-4);
  ruv += gGN.xz * (0.022 + 0.045 * material.roughness);
  vec2 edge = smoothstep(vec2(0.0), vec2(0.052), min(ruv, 1.0 - ruv));
  float lod = 0.3 + material.roughness * 7.5;
  vec3 reflected = textureLod(uReflTex, clamp(ruv, 0.002, 0.998), lod).rgb;
  radiance = mix(radiance, reflected * (1.0 + 0.23 * uNight), edge.x * edge.y);
}
#endif
`;

  // ------------------------------------------------------------------ MOBILIARIO / PROPS (color por vértice + parámetros de material)
  const PROPS_VERT_PARS = /* glsl */`
attribute vec4 aMat;
varying vec4 vMat;
`;
  const PROPS_FRAG_PARS = /* glsl */`
varying vec4 vMat;
uniform float uNeonOn;
`;
  const PROPS_FRAG_SURFACE = /* glsl */`
{
  float det = texture(uNoise, vWPos.xz * 0.9 + vWPos.y * 0.7).r;
  diffuseColor.rgb *= 0.86 + 0.28 * det;
  roughnessFactor = mix(vMat.x, vMat.x * 0.5, uWet * 0.8);
  metalnessFactor = vMat.y;
  gSnow(diffuseColor.rgb, roughnessFactor, metalnessFactor, vWNrm.y, det, 0.88);
  if (vMat.z > 0.0) {
    float mode = floor(vMat.w);
    float ph = fract(vMat.w);
    float k = 1.0;
    if (mode < 0.5) k = 1.0;
    else if (mode < 1.5) k = uLampOn;
    else if (mode < 2.5) k = uLampOn * step(0.62, fract(uTime * 0.7 + ph * 7.0));
    else if (mode < 3.5) k = uNeonOn * (0.94 + 0.06 * sin(uTime * 1.6 + ph * 40.0));
    else if (mode < 4.5) k = (0.25 + 0.75 * uLampOn) * (0.25 + 0.75 * step(0.5, fract(uTime * 1.3 - ph * 3.0)));
    else if (mode < 5.5) k = 1.0 - uLampOn;
    else if (mode < 11.5) {
      // semáforos: 6,7,8 = rojo/ámbar/verde para el tráfico N-S; 9,10,11 = para el tráfico E-O. ph*24 = desfase del cruce
      float ew = step(8.5, mode);
      float tt = mod(uTime + ph * 24.0 + ew * 12.0, 24.0);
      float lampId = mode - 6.0 - ew * 3.0;
      float gOn = step(tt, 9.0), yOn = step(9.0, tt) * step(tt, 11.5);
      k = lampId < 0.5 ? 1.0 - gOn - yOn : (lampId < 1.5 ? yOn : gOn);
      k = 0.03 + k;
    }
    else k = uLampOn * step(0.5, fract(uTime * 0.9 + ph * 5.0));
    vec3 ec = vColor.rgb;
    if (mode > 3.5 && mode < 4.5) {
      float hue = fract(uTime * 0.05 + ph);
      ec = clamp(abs(fract(hue + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    }
    totalEmissiveRadiance += ec * (vMat.z * k);
    diffuseColor.rgb *= 1.0 - 0.6 * min(k, 1.0);
  }
}
`;

  // ------------------------------------------------------------------ VEGETACIÓN (viento + alfa recortado + translucidez)
  const VEG_VERT_PARS = /* glsl */`
attribute vec3 aWind;
uniform float uTime;
uniform vec4 uWind;
varying float vLeaf;
`;
  const VEG_VERT_BEGIN = /* glsl */`
{
  // Las ráfagas modifican la amplitud, conservando una fase continua incluso
  // tras jugar mucho tiempo. Toda la copa comparte la onda de mayor longitud.
  float gw = uWind.z;
  float ph = aWind.y + dot(position.xz, vec2(0.081, 0.053));
  float swell = sin(uTime * 1.12 - ph) * 0.58 + sin(uTime * 0.63 - ph * 0.47) * 0.32;
  float flex = aWind.x * (0.014 + 0.27 * gw);
  float ripple = aWind.z * gw * sin(uTime * 2.8 - ph * 3.1 + position.y * 0.67);
  transformed.xz += uWind.xy * ((0.52 + swell) * flex + 0.018 * ripple);
  transformed.xz += vec2(-uWind.y, uWind.x) * (0.19 * flex * sin(uTime * 1.45 - ph));
  transformed.y += 0.016 * ripple - flex * 0.085 * (swell + 0.55);
  vLeaf = step(0.001, aWind.z);
}
`;
  const VEG_FRAG_SURFACE = /* glsl */`
{
  vec3 Nw = normalize(vWNrm);
  normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);
  float back = pow(max(dot(normalize(vWPos - cameraPosition), uLightDir), 0.0), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * uLightCol * (back * 0.22 * vLeaf);
  roughnessFactor = mix(0.9, 0.62, vLeaf) * mix(1.0, 0.6, uWet);
  metalnessFactor = 0.0;
  gSnow(diffuseColor.rgb, roughnessFactor, metalnessFactor, Nw.y, Nw.y * 0.65, 0.75);
}
`;

  // ------------------------------------------------------------------ VEHÍCULOS (pintura con barniz, cristal, luces por instancia)
  const CAR_VERT_PARS = /* glsl */`
attribute float aPart;
attribute vec3 aTintI;
attribute vec3 aTint2I;
attribute vec4 aLightsI;
attribute vec4 aDentI;
attribute vec4 aMarkI;
attribute vec2 aBodyI;
varying vec4 vDamage;
varying float vPart;
varying vec3 vTintI;
varying vec3 vTint2I;
varying vec4 vLightsI;
varying float vLocalY;
`;
  const CAR_VERT_BEGIN = /* glsl */`
vPart = aPart; vTintI = aTintI; vTint2I = aTint2I; vLightsI = aLightsI; vLocalY = position.y;
vDamage = vec4(position, 0.0);
if (dot(aDentI, aDentI) > 0.0) {
  // Distancia al borde de cada panel y a la zona concreta del golpe, en metros.
  vec4 edge = aBodyI.yyxx - vec4(position.z, -position.z, position.x, -position.x);
  vec4 offset = position.xxzz - aMarkI;
  vec4 local = 1.0 - smoothstep(vec4(0.0), vec4(1.6, 1.6, 1.35, 1.35), abs(offset));
  vec4 dents = aDentI * local * (1.0 - smoothstep(vec4(0.0), vec4(1.25, 1.18, 0.6, 0.6), edge));
  dents *= 1.0 - smoothstep(0.95, 1.9, position.y);
  float crush = min(1.0, dot(dents, vec4(1.0)));
  float fold = abs(sin(position.z * 9.0 + position.x * 7.0 + position.y * 5.0)) - 0.5;
  transformed.z -= (dents.x - dents.y) * (0.45 + 0.095 * fold);
  transformed.x -= (dents.z - dents.w) * (0.24 + 0.055 * fold);
  transformed.y += crush * (0.09 * fold + 0.075 * sin(position.y * 8.0));
  vDamage.w = crush;
}
`;
  const CAR_FRAG_PARS = /* glsl */`
varying vec4 vDamage;
varying float vPart;
varying vec3 vTintI;
varying vec3 vTint2I;
varying vec4 vLightsI;
varying float vLocalY;
`;
  const AERO_SURFACE = /* glsl */`
  // Aísla la tinta magenta y turquesa del atlas sin iluminar la chapa negra.
  vec3 ink = diffuseColor.rgb;
  float pink = smoothstep(0.036, 0.34, min(ink.r, ink.b) - ink.g);
  float cyan = smoothstep(0.035, 0.32, min(ink.g, ink.b) - ink.r);
  float powered = step(-0.5, vLightsI.w);
  float front = smoothstep(1.73, 2.08, vDamage.z);
  float lamp = 1.0 - front * (1.0 - vLightsI.x);
  float back = smoothstep(1.97, 2.08, -vDamage.z);
  float dx = abs(vDamage.x);
  float strip = abs(vLocalY - 0.758 + max(0.0, dx - 0.69) * 0.16);
  float pilot = back * (1.0 - smoothstep(0.021, 0.039, strip));
  pilot *= smoothstep(0.39, 0.43, dx) * (1.0 - smoothstep(0.89, 0.94, dx));
  pilot *= 0.24 + 0.76 * smoothstep(0.08, 0.22, fract((dx - 0.39) * 6.0));
  c = mix(vec3(0.019, 0.016, 0.023), ink * 1.38, powered);
  ro = mix(0.81, 0.30, powered);
  me = 0.36 * powered; gCarCC = 0.87 * powered; dirt *= 0.09;
  vec3 trim = vec3(1.0, 0.007, 0.59) * pink + vec3(0.008, 0.84, 1.0) * cyan;
  float edgeLight = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  vec3 rim = mix(vec3(0.032, 0.14, 0.31), vec3(0.21, 0.031, 0.17), normal.x * 0.5 + 0.5);
  em = powered * (trim * lamp * (2.5 + 2.7 * max(0.0, vLightsI.w) + front * vLightsI.x * 3.2)
       + vec3(1.0, 0.008, 0.072) * pilot * (0.75 + vLightsI.y * 5.0)
       + ink * lamp * vec3(0.92, 1.05, 1.35) * (0.38 + 0.62 * uNight)
       + edgeLight * rim * (0.32 + 0.68 * uNight));
`;
  const CAR_FRAG_SURFACE = /* glsl */`
float gCarCC = 0.0;
{
  float part = floor(vPart + 0.5);
  vec3 c = vec3(0.5);
  float ro = 0.5, me = 0.0;
  vec3 em = vec3(0.0);
  float dirt = smoothstep(0.62, 0.12, vLocalY) * 0.4;
  #ifdef HELIO_AERO
  ${AERO_SURFACE}
  #else
  if (part < 0.5) { c = vTintI; ro = 0.30; me = 0.55; gCarCC = 1.0; }
  else if (part < 1.5) { c = vec3(0.010, 0.012, 0.016); ro = 0.05; gCarCC = 1.0; dirt = 0.0; }
  else if (part < 2.5) { c = vec3(0.028); ro = 0.62; }
  else if (part < 3.5) { c = vec3(0.78); ro = 0.12; me = 1.0; dirt *= 0.3; }
  else if (part < 4.5) { float hl = step(0.3, fract(vLocalY * 24.0)); c = vec3(0.62) * (0.55 + 0.45 * hl); ro = 0.08; me = 0.8; gCarCC = 1.0; em = vec3(1.0, 0.94, 0.82) * (vLightsI.x * 12.0); dirt = 0.0; }
  else if (part < 5.5) { c = vec3(0.30, 0.008, 0.008); ro = 0.18; gCarCC = 1.0; em = vec3(1.0, 0.035, 0.02) * (vLightsI.x * 1.3 + vLightsI.y * 9.0); dirt = 0.0; }
  else if (part < 6.5) { c = vec3(0.02); ro = 0.9; dirt = 0.0; }
  else if (part < 7.5) { c = vec3(0.020); ro = 0.86; dirt *= 0.5; }
  else if (part < 8.5) { c = vec3(0.60); ro = 0.24; me = 0.9; dirt *= 0.6; }
  else if (part < 9.5) { c = vTint2I; ro = 0.30; me = 0.55; gCarCC = 1.0; }
  else if (part < 10.5) { c = vec3(0.85, 0.42, 0.04); ro = 0.2; gCarCC = 1.0; em = vec3(1.0, 0.42, 0.02) * (vLightsI.z * 7.0); dirt = 0.0; }
  else if (part < 11.5) { c = vec3(0.35, 0.02, 0.02); ro = 0.15; em = vec3(1.0, 0.03, 0.02) * (step(0.5, vLightsI.w) * step(vLightsI.w, 1.5) * 16.0); dirt = 0.0; }
  else if (part < 12.5) { c = vec3(0.02, 0.05, 0.35); ro = 0.15; em = vec3(0.04, 0.16, 1.0) * (step(1.5, vLightsI.w) * 16.0); dirt = 0.0; }
  else if (part < 13.5) { c = vec3(0.86, 0.86, 0.82); ro = 0.5; dirt *= 0.5; }
  else if (part < 14.5) { c = vec3(0.95, 0.75, 0.15); ro = 0.3; em = vec3(1.0, 0.78, 0.2) * (uLampOn * 3.0 + 0.2); dirt = 0.0; }
  else if (part > 15.5) {
    vec3 led = part < 16.5 ? vec3(0.013,0.78,1.0) : part < 17.5 ? vec3(1.0,0.015,0.36) : vec3(1.0,0.34,0.024);
    c = led * 0.45; ro = 0.18; me = 0.2; em = led * (1.35 + 0.5*uNight) * step(-0.5, vLightsI.w); dirt = 0.0;
  }
  else { float sl = step(0.45, fract(vLocalY * 30.0)); c = mix(vec3(0.42), vec3(0.012), sl); me = 1.0 - sl; ro = mix(0.16, 0.6, sl); dirt *= 0.4; }
  #endif
  c = mix(c, vec3(0.13, 0.11, 0.09), dirt);
  ro = mix(ro, 0.7, dirt);
  ro = mix(ro, ro * 0.6, uWet * 0.7);
  if (vDamage.w > 0.02) {
    vec2 uv = vec2(vDamage.x + vDamage.z, vDamage.y + vDamage.x * 0.04 + vDamage.z * 0.17);
    float scrape = texture(uNoise, uv * vec2(1.3, 8.2)).g;
    float worn = smoothstep(0.09, 0.62, vDamage.w + (scrape - 0.5) * 0.47);
    // La pintura raspada pierde brillo. Los faros rotos dejan de emitir luz.
    vec3 metal = mix(vec3(0.035), vec3(0.36, 0.35, 0.31), smoothstep(0.65, 0.83, scrape));
    c = mix(c, metal, worn * (0.28 + 0.66 * smoothstep(0.52, 0.66, scrape)));
    ro = mix(ro, 0.85, worn);
    gCarCC *= 1.0 - worn;
    em *= 1.0 - smoothstep(0.16, 0.44, vDamage.w);
    vec3 face = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
    normal = normalize(mix(normal, face, 0.72 * worn));
  }
  if (uSnowCover > 0.0 && (part == 0.0 || part == 9.0)) {
    float grain = texture(uNoise, vDamage.xz * 0.67).r;
    gSnow(c, ro, me, vWNrm.y, grain, 0.62);
    gCarCC *= 1.0 - smoothstep(0.5, 0.94, vWNrm.y) * uSnowCover;
  }
  diffuseColor.rgb = c;
  roughnessFactor = ro;
  metalnessFactor = me;
  totalEmissiveRadiance += em;
}
`;
  const CAR_FRAG_MATERIAL = /* glsl */`
#ifdef USE_CLEARCOAT
material.clearcoat *= gCarCC;
#endif
`;

  S.aeroPaint = (map, shader, id = 'aero') => S.patch(new THREE.MeshPhysicalMaterial({
    map, clearcoat: 1.0, clearcoatRoughness: 0.105
  }), {
    key: id, defines: { HELIO_AERO: 1 },
    vertPars: CAR_VERT_PARS, vertBegin: CAR_VERT_BEGIN, fragPars: CAR_FRAG_PARS,
    fragSurface: shader ? CAR_FRAG_SURFACE.replace(AERO_SURFACE, shader) : CAR_FRAG_SURFACE,
    fragMaterial: CAR_FRAG_MATERIAL
  });

  // ------------------------------------------------------------------ creación de materiales
  S.init = function () {
    const T = G.Tex, Q = G.Q;
    uni.uNoise.value = T.noise;
    uni.uRand.value = T.rand;
    const M = S.mats = {};

    // --- fachadas
    M.facade = S.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 }), {
      key: 'facade', vertPars: FACADE_VERT_PARS, vertBegin: FACADE_VERT_BEGIN, fragPars: FACADE_FRAG_PARS, fragSurface: FACADE_FRAG_SURFACE,
      uniforms: ['uWinLit', 'uAmbInt'],
      extra: { uWallA: { value: T.wallA }, uWallN: { value: T.wallN }, uInterior: { value: T.interiorAtlas } },
      defines: Q.interiors ? { G_INTERIORS: 1 } : {}
    });

    // --- suelo
    M.ground = S.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 }), {
      key: 'ground', vertPars: GROUND_VERT_PARS, vertBegin: 'vSurf = aSurf;\n', vertEnd: 'vReflCoord = uReflMat * vec4(vWPos, 1.0);\n',
      fragPars: GROUND_FRAG_PARS, fragSurface: GROUND_FRAG_SURFACE, fragMaterial: GROUND_FRAG_MATERIAL, fragIBL: GROUND_FRAG_IBL,
      uniforms: ['uReflTex', 'uReflOn', 'uReflMat', 'uWakeTex', 'uWakeArea'],
      extra: { uGroundA: { value: T.groundA }, uGroundN: { value: T.groundN } }
    });

    // --- calcomanías viales (pintura, tapas, manchas)
    M.decal = S.patch(new THREE.MeshStandardMaterial({
      map: T.decalAtlas, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.62, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3
    }), {
      key: 'decal',
      vertPars: 'attribute vec2 aDec;\nvarying vec2 vDec;\n', vertBegin: 'vDec = aDec;\n',
      fragPars: 'varying vec2 vDec;\n',
      fragSurface: /* glsl */`
{
  float wn = texture(uNoise, vWPos.xz * 0.55).r * 0.6 + texture(uNoise, vWPos.xz * 2.3).g * 0.4;
  diffuseColor.a *= mix(1.0, smoothstep(0.22, 0.62, wn), vDec.x);
  diffuseColor.a *= 1.0 - uSnowCover * 0.48;
  diffuseColor.rgb *= 0.74 + 0.3 * wn;
  diffuseColor.rgb *= mix(1.0, 0.62, uWet);
  roughnessFactor = mix(vDec.y, 0.18, uWet * 0.85);
}
`
    });

    // --- props
    M.props = S.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0 }), {
      key: 'props', vertPars: PROPS_VERT_PARS, vertBegin: 'vMat = aMat;\n', fragPars: PROPS_FRAG_PARS, fragSurface: PROPS_FRAG_SURFACE, uniforms: ['uNeonOn']
    });

    // --- terreno (colinas)
    M.terrain = S.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, metalness: 0 }), {
      key: 'terrain',
      // En Laguna Esmeralda el relieve de la playa sube solo 8 cm por metro.
      // Recortar el fondo por su altura real evita decidir la orilla por dos
      // profundidades casi iguales. El pequeño margen solo afecta a la arena.
      vertPars: 'varying float vLake;\n',
      vertEnd: /* glsl */`
        vLake = 1.0 - smoothstep(365.0, 400.0, distance(vWPos.xz, vec2(1575.0, -505.0)));
        gl_Position.z -= 0.0000014 * gl_Position.w * vLake * (1.0 - smoothstep(-0.9, 0.0, vWPos.y));
      `,
      fragPars: 'varying float vLake;\n',
      fragSurface: /* glsl */`
{
  if (vLake > 0.5 && vWPos.y < ${G.City.SEA.toFixed(3)}) discard;
  float d1 = texture(uNoise, vWPos.xz * 0.02).r, d2 = texture(uNoise, vWPos.xz * 0.11).g, d3 = texture(uNoise, vWPos.xz * 0.6).b;
  float bank = vLake * (1.0 - smoothstep(-1.0, -0.73 + 0.09 * d2, vWPos.y));
  diffuseColor.rgb *= 1.0 - 0.46 * bank;
  roughnessFactor = mix(roughnessFactor, 0.4, bank);
  diffuseColor.rgb *= (0.70 + 0.4 * d1) * (0.82 + 0.36 * d2) * (0.88 + 0.24 * d3);
  gSnow(diffuseColor.rgb, roughnessFactor, metalnessFactor, vWNrm.y, mix(d1, d2, 0.65), smoothstep(-0.88, -0.32, vWPos.y));
}
`
    });

    // --- vegetación
    const vegOpts = {
      map: T.leafAtlas, vertexColors: true, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.8, metalness: 0
    };
    M.veg = S.patch(new THREE.MeshStandardMaterial(vegOpts), {
      key: 'veg', vertPars: VEG_VERT_PARS, vertBegin: VEG_VERT_BEGIN, fragPars: 'varying float vLeaf;\n', fragSurface: VEG_FRAG_SURFACE,
      extra: { uWind: uni.uWind }
    });
    M.veg.alphaToCoverage = Q.msaa > 0;
    M.vegDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: T.leafAtlas, alphaTest: 0.38, side: THREE.DoubleSide });
    M.vegDepth.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uni.uTime; shader.uniforms.uWind = uni.uWind;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VEG_VERT_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VEG_VERT_BEGIN);
    };
    M.vegDepth.customProgramCacheKey = () => 'g:vegdepth';

    // --- pintura de coche
    M.car = S.patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.5, clearcoat: 1.0, clearcoatRoughness: 0.05 }), {
      key: 'car', vertPars: CAR_VERT_PARS, vertBegin: CAR_VERT_BEGIN, fragPars: CAR_FRAG_PARS, fragSurface: CAR_FRAG_SURFACE, fragMaterial: CAR_FRAG_MATERIAL
    });
    M.carDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    M.carDepth.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + CAR_VERT_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + CAR_VERT_BEGIN);
    };
    M.carDepth.customProgramCacheKey = () => 'g:cardepth';

    // --- personajes (color por instancia)
    M.chr = S.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0 }), {
      key: 'chr',
      fragSurface: '{ float det = texture(uNoise, vWPos.xy * 3.1 + vWPos.z * 2.7).r; diffuseColor.rgb *= 0.9 + 0.2 * det; roughnessFactor = mix(roughnessFactor, 0.45, uWet * 0.6); }\n'
    });

    // --- genérico (objetos sueltos con color plano)
    S.makeLit = (params, key) => S.patch(new THREE.MeshStandardMaterial(params), { key: key || 'lit' });

    // --- carteles / neón / pantallas (sin iluminar, emisivos)
    M.sign = new THREE.ShaderMaterial({
      uniforms: {
        uSignTex: { value: T.signAtlas }, uAdTex: { value: T.adAtlas }, uTime: uni.uTime, uNeonOn: uni.uNeonOn, uLampOn: uni.uLampOn, uNight: uni.uNight,
        uDayLight: uni.uDayLight, uSunDir: uni.uSunDir, uFogCol: uni.uFogCol, uFogSun: uni.uFogSun, uFogP: uni.uFogP, uProbePass: uni.uProbePass,
        uPulse: uni.uPulse, uPulseP: uni.uPulseP, uPulseCol: uni.uPulseCol, uBeat: uni.uBeat
      },
      vertexShader: /* glsl */`
attribute vec4 aSign;
varying vec2 vUv;
varying vec4 vSign;
varying vec3 vWPos;
void main() {
  vUv = uv; vSign = aSign;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
      fragmentShader: /* glsl */`
uniform sampler2D uSignTex;
uniform sampler2D uAdTex;
uniform float uTime;
uniform float uNeonOn;
uniform float uLampOn;
uniform float uNight;
uniform vec3 uDayLight;
uniform float uProbePass;
uniform vec4 uPulse;
uniform vec4 uPulseP;
uniform vec3 uPulseCol;
uniform float uBeat;
varying vec2 vUv;
varying vec4 vSign;
varying vec3 vWPos;
` + GLSL_ATMO + /* glsl */`
void main() {
  float type = floor(vSign.x + 0.5);
  float seed = vSign.y;
  vec3 col;
  if (type < 0.5) {
    // tubo de neón con parpadeo ocasional
    vec3 t = texture2D(uSignTex, vUv).rgb;
    float n = fract(sin(floor(uTime * 13.0) * 12.9898 + seed * 78.233) * 43758.5453);
    float bad = step(0.80, fract(seed * 7.13)) * step(0.55, fract(uTime * 0.09 + seed * 3.7));
    float fl = mix(1.0, step(0.3, n) * (0.55 + 0.45 * n), bad);
    float on = uNeonOn * fl * (1.0 + 0.25 * uBeat);
    col = t * (vSign.z * on) + (t * 0.55 + 0.012) * uDayLight;
  } else if (type < 1.5) {
    // pantalla LED que rota anuncios
    float tt = uTime / 7.0 + seed * 8.0;
    float idx = mod(floor(tt), 8.0), ph = fract(tt);
    float slide = smoothstep(0.93, 1.0, ph);
    vec2 q = vec2(vUv.x + slide, vUv.y);
    float ii = mod(idx + step(1.0, q.x), 8.0);
    q.x = fract(q.x);
    q = clamp(q, 0.006, 0.994);
    vec2 auv = vec2((mod(ii, 4.0) + q.x) * 0.25, 1.0 - (floor(ii / 4.0) + (1.0 - q.y)) * 0.25);
    vec3 t = texture2D(uAdTex, auv).rgb;
    vec2 px = vUv * vec2(vSign.w, vSign.w * 0.5);
    vec2 fwp = fwidth(px);
    float gk = 1.0 - smoothstep(0.25, 0.7, max(fwp.x, fwp.y));
    vec2 g = abs(fract(px) - 0.5);
    float dotm = 1.0 - smoothstep(0.30, 0.48, max(g.x, g.y));
    t *= mix(1.0, dotm * 1.7, gk);
    col = t * vSign.z * mix(1.0, 0.5, uNight) + t * 0.08 * uDayLight;
  } else {
    // póster / marquesina retroiluminada
    vec3 t = texture2D(uAdTex, vUv).rgb;
    col = t * (uDayLight * 0.72 + vec3(vSign.z * uLampOn));
  }
  if (uPulseP.y > 0.0) {
    float x = (distance(vWPos, uPulse.xyz) - uPulse.w) / uPulseP.x;
    col += uPulseCol * exp(-x * x) * uPulseP.y;
  }
  vec3 v = vWPos - cameraPosition;
  float d = length(v);
  vec3 dir = v / max(d, 1e-4);
  col = mix(col, gFogColor(dir), gFogAmount(cameraPosition, dir, d));
  col = min(col, vec3(mix(4000.0, 5.0, uProbePass)));
  gl_FragColor = vec4(col, 1.0);
}`
    });

    // --- conos de luz volumétrica falsa (farolas, faro, focos)
    M.cone = new THREE.ShaderMaterial({
      uniforms: { uLampOn: uni.uLampOn, uFogP: uni.uFogP, uRain: uni.uRain, uTime: uni.uTime },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
attribute vec3 color;
attribute vec2 aCone;
varying vec3 vCol;
varying vec2 vCone;
varying vec3 vN;
varying vec3 vV;
void main() {
  vCol = color; vCone = aCone;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
      fragmentShader: /* glsl */`
uniform float uLampOn;
uniform vec4 uFogP;
uniform float uRain;
varying vec3 vCol;
varying vec2 vCone;
varying vec3 vN;
varying vec3 vV;
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
  float fall = pow(1.0 - clamp(vCone.x, 0.0, 1.0), 1.7);
  float haze = clamp(uFogP.x * 300.0, 0.0, 1.0) * 0.22 + uRain * 0.10 + 0.03;
  float a = edge * fall * haze * uLampOn * vCone.y;
  gl_FragColor = vec4(vCol * a, 1.0);
}`
    });

    // --- océano
    M.water = new THREE.ShaderMaterial({
      uniforms: {
        uWakeTex: uni.uWakeTex, uWakeArea: uni.uWakeArea,
        uWaterN: { value: T.waterNormal }, uTime: uni.uTime, uLightDir: uni.uLightDir, uLightCol: uni.uLightCol, uSkyZen: uni.uSkyZen, uSkyHor: uni.uSkyHor,
        uReflTex: uni.uReflTex, uReflMat: uni.uReflMat, uReflOn: uni.uReflOn, uSunDir: uni.uSunDir, uFogCol: uni.uFogCol, uFogSun: uni.uFogSun, uFogP: uni.uFogP,
        uWind: uni.uWind, uShore: { value: V4(-1e5, 0, 0, 0) }, uProbePass: uni.uProbePass, uNight: uni.uNight, uDayLight: uni.uDayLight
      },
      vertexShader: WAKE_GLSL + /* glsl */`
uniform mat4 uReflMat;
varying vec3 vWPos;
varying vec4 vReflCoord;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  if (uWakeArea.w > 0.0) wp.y += gLocalWake(wp.xz).w;
  vWPos = wp.xyz;
  vReflCoord = uReflMat * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
      fragmentShader: WAKE_GLSL + /* glsl */`
uniform sampler2D uWaterN;
uniform sampler2D uReflTex;
uniform float uTime;
uniform float uReflOn;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uSkyZen;
uniform vec3 uSkyHor;
uniform vec3 uDayLight;
uniform vec4 uWind;
uniform vec4 uShore;
uniform float uProbePass;
uniform float uNight;
varying vec3 vWPos;
varying vec4 vReflCoord;
` + GLSL_ATMO + /* glsl */`
void main() {
  float dist = length(vWPos - cameraPosition);
  float chop = 0.6 + uWind.z * 1.2;
  vec2 p = vWPos.xz;
  vec3 a = texture2D(uWaterN, p * 0.047 + uTime * vec2(0.013, 0.009)).rgb;
  vec3 b = texture2D(uWaterN, p * 0.113 + uTime * vec2(-0.017, 0.012)).rgb;
  vec3 c = texture2D(uWaterN, p * 0.011 + uTime * vec2(0.004, -0.003)).rgb;
  vec2 nxy = ((a.rg - 0.5) * 1.0 + (b.rg - 0.5) * 0.6 + (c.rg - 0.5) * 1.4) * chop;
  nxy *= mix(1.0, 0.22, smoothstep(120.0, 1800.0, dist));
  vec4 wake = vec4(0.0);
  if (uWakeArea.w > 0.0) {
    wake = gLocalWake(p);
    nxy += wake.xy * 1.65;
  }
  vec3 N = normalize(vec3(nxy.x, 1.0, nxy.y));
  vec3 V = normalize(cameraPosition - vWPos);
  float NdV = max(dot(N, V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, N);
  vec3 sky = mix(uSkyHor, uSkyZen, pow(max(R.y, 0.0), 0.5));
  vec3 refl = sky;
  if (uReflOn > 0.5) {
    vec2 ruv = vReflCoord.xy / max(vReflCoord.w, 1e-4) + N.xz * 0.07;
    refl = textureLod(uReflTex, clamp(ruv, 0.002, 0.998), 1.0 + 3.0 * smoothstep(0.0, 0.3, length(nxy))).rgb;
  }
  vec3 deep = vec3(0.012, 0.085, 0.11) * (uDayLight * 0.9 + 0.02);
  vec3 shallow = vec3(0.06, 0.32, 0.32) * (uDayLight * 0.9 + 0.02);
  // Mantener la línea de espuma sobre la cota del agua de City.beachOffset.
  float z = vWPos.z;
  float fade = smoothstep(82.0, 151.0, abs(z)) * (1.0 - smoothstep(450.0, 520.0, abs(z)));
  float sand = fade * (19.0 + 18.0 * sin(z * 0.018) + 9.0 * sin(z * 0.034 + 0.9) + 3.0 * sin(z * 0.079));
  float shoreD = (uShore.x - sand - vWPos.x) * uShore.y;
  float playa = smoothstep(-650.0, -561.0, vWPos.z) * (1.0 - smoothstep(uShore.w - 40.0, uShore.w, vWPos.z));
  float sh = (1.0 - smoothstep(0.0, 60.0, shoreD)) * playa;
  vec2 lake = (p - vec2(1575.0, -505.0)) / vec2(278.0, 206.0);
  // La misma curva de Campo.lakeDistance da una franja de agua clara y
  // espuma. El recorte exacto sigue los triángulos del terreno.
  if (dot(lake, lake) < 1.69) {
    float t = atan(lake.y, lake.x);
    shoreD = 220.0 * (1.0 + 0.09*sin(3.0*t) + 0.06*cos(5.0*t) + 0.05*sin(7.0*t+1.0) - length(lake));
    playa = 1.0;
    sh = 0.34 + 0.66 * (1.0 - smoothstep(0.0, 48.0, shoreD));
    shallow = vec3(0.058, 0.46, 0.41) * (uDayLight * 0.9 + 0.035);
  }
  vec3 body = mix(deep, shallow, sh * 0.85 + (c.b - 0.5) * 0.25);
  vec3 col = mix(body, refl, fres);
  vec3 H = normalize(V + uLightDir);
  float spec = pow(max(dot(N, H), 0.0), 420.0);
  col += uLightCol * spec * 2.2 * (1.0 - uProbePass);
  // espuma en la orilla
  float wave = sin(shoreD * 0.55 - uTime * 1.1 + c.r * 6.0) * 0.5 + 0.5;
  float foam = smoothstep(0.55, 1.0, wave * (1.0 - smoothstep(0.0, 14.0, shoreD)) + (1.0 - smoothstep(0.0, 2.5, shoreD)) * 0.8) * step(0.0, shoreD);
  foam *= (0.6 + 0.4 * b.b) * playa;
  col = mix(col, (uDayLight * 0.85 + 0.03), foam * 0.8 * step(0.5, uShore.z));
  // La espuma persiste en la estela y se rompe con la textura de las olas.
  vec2 foamUV = p * 0.67 + nxy * 0.06 + uTime * vec2(0.025, -0.013);
  float bubbles = texture2D(uWaterN, foamUV).b;
  float froth = wake.b * (0.15 + 0.65 * smoothstep(0.35, 0.73, bubbles + 0.3 * length(wake.xy)));
  col = mix(col, vec3(0.84, 0.96, 1.0) * (uDayLight + 0.045), froth);
  vec3 v = vWPos - cameraPosition;
  vec3 dir = v / max(dist, 1e-4);
  col = mix(col, gFogColor(dir), gFogAmount(cameraPosition, dir, dist));
  gl_FragColor = vec4(min(col, vec3(mix(4000.0, 5.0, uProbePass))), 1.0);
}`
    });
  };
})();
