// ONECUBE — personajes: robots instanciados con animación procedural de extremidades en el shader de vértices.
// Uso por fotograma:  Chars.begin();  Chars.draw(x, y, z, yaw, look, fase, marcha, pose, cabeceo);  ...  Chars.end();
//   marcha: 0 quieto · 1 andando · 2 corriendo      pose: 0 normal · 1 sentado · 2 flotando/derribado · 3 en el aire
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M;
  const Ch = G.Chars = { MAX: 200, count: 0, mesh: null };

  const VERT_PARS = /* glsl */`
attribute vec4 aBody;
attribute vec4 aAnim;
attribute vec3 aC0;
attribute vec3 aC1;
attribute vec3 aC2;
attribute vec3 aC3;
attribute vec3 aSel;
attribute vec4 aStep;
uniform float uTime;
uniform highp sampler2D uJoints;
vec3 gRX(vec3 d, float a) { float c = cos(a), s = sin(a); return vec3(d.x, d.y * c + d.z * s, -d.y * s + d.z * c); }
vec3 gRY(vec3 d, float a) { float c = cos(a), s = sin(a); return vec3(d.x * c + d.z * s, d.y, -d.x * s + d.z * c); }
vec3 gRZ(vec3 d, float a) { float c = cos(a), s = sin(a); return vec3(d.x * c - d.y * s, d.x * s + d.y * c, d.z); }
void gChrAnim(inout vec3 p, inout vec3 n) {
  float part = floor(aBody.x + 0.5), var = floor(aBody.z + 0.5);
  if (var > 0.5 && abs(var - aSel.x) > 0.5 && abs(var - aSel.y) > 0.5) { p = vec3(0.0, 1.0, 0.0); return; }
  float ph = aAnim.x, gait = aAnim.y, pose = aAnim.z, seed = aAnim.w;
  // Solo los peatones en caída usan las once transformaciones calculadas por la física.
  // Cada parte ocupa tres texels, con la traslación en la cuarta componente.
  if (pose > 3.5) {
    ivec2 at = ivec2(int(part) * 3, int(ph));
    vec4 a = texelFetch(uJoints, at, 0);
    vec4 b = texelFetch(uJoints, at + ivec2(1, 0), 0);
    vec4 c = texelFetch(uJoints, at + ivec2(2, 0), 0);
    p = vec3(dot(a.xyz, p) + a.w, dot(b.xyz, p) + b.w, dot(c.xyz, p) + c.w);
    n = vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
    return;
  }
  float walk = clamp(gait, 0.0, 1.0), run = clamp(gait - 1.0, 0.0, 1.0), idle = 1.0 - walk;
  float s = sin(ph);
  float sgn = (part < 3.5 || (part > 5.5 && part < 7.5)) ? 1.0 : -1.0;
  float tI = uTime * 1.4 + seed * 40.0;
  if (part > .5 && part < 1.5) {
    float turn = (.29 - walk*.16) * sin(tI*.61);
    vec3 neck = vec3(0.0,1.51,0.0);
    p = neck + gRY(p-neck,turn); n = gRY(n,turn);
  }
  vec2 leg = sgn > 0.0 ? aStep.xy : aStep.zw;
  float hip = leg.x, knee = leg.y;
  float arm = -walk * mix(0.5, 1.0, run) * s * sgn + idle * 0.04 * sin(tI + sgn);
  float elbow = 0.12 + walk * mix(0.22, 1.35, run) + walk * 0.25 * max(0.0, -s * sgn);
  float abd = 0.05 + idle * 0.02 * sin(tI * 0.7);
  float lean = walk * mix(0.035, 0.24, run);
  float twist = walk * mix(0.10, 0.2, run) * s;
  float drop = aSel.z;
  if (pose > 0.5 && pose < 1.5) {
    hip = 1.45; knee = 1.45; arm = 0.42; elbow = 0.55; lean = -0.07; twist = 0.0; drop = 0.378; abd = 0.06;
  } else if (pose > 1.5 && pose < 2.5) {
    float w = uTime * 2.6 + seed * 30.0;
    hip = 0.25 * sin(w + sgn * 1.3) + 0.15 * sgn; knee = 0.5 + 0.3 * sin(w * 1.3 + sgn); arm = 0.5 * sin(w * 0.9 + sgn * 2.0);
    elbow = 0.6 + 0.3 * sin(w * 1.1); abd = 1.05 + 0.2 * sin(w * 0.7 + sgn); lean = 0.0; twist = 0.0;
  } else if (pose > 2.5) {
    hip = sgn > 0.0 ? 0.75 : -0.2; knee = sgn > 0.0 ? 1.15 : 0.55; arm = sgn > 0.0 ? -0.5 : 0.7; elbow = 0.7; abd = 0.4; lean = 0.1; twist = 0.0;
  }
  if (part > 5.5 && part < 9.5) {
    vec3 hipP = vec3(0.092 * sgn, 0.93, 0.0), kneeP = vec3(0.092 * sgn, 0.50, 0.0);
    if (aBody.w > 0.5 && pose < 0.5) {
      // Suela plana en apoyo. Puntera hacia abajo al despegar.
      vec3 ankle = vec3(0.092 * sgn,0.08,0.0);
      float angle = knee - hip - walk*(.18+.42*run)*max(0.0,cos(ph)*sgn);
      p = ankle + gRX(p-ankle,angle); n = gRX(n,angle);
    }
    if ((part > 6.5 && part < 7.5) || part > 8.5) { p = kneeP + gRX(p - kneeP, -knee); n = gRX(n, -knee); }
    p = hipP + gRX(p - hipP, hip); n = gRX(n, hip);
  } else if (part > 1.5 && part < 5.5) {
    vec3 shP = vec3(0.205 * sgn, 1.41, 0.0), elP = vec3(0.215 * sgn, 1.14, 0.0);
    if ((part > 2.5 && part < 3.5) || part > 4.5) { p = elP + gRX(p - elP, elbow); n = gRX(n, elbow); }
    p = shP + gRX(p - shP, arm); n = gRX(n, arm);
    p = shP + gRZ(p - shP, abd * sgn); n = gRZ(n, abd * sgn);
  }
  if (part < 5.5) {
    vec3 o = vec3(0.0, 0.96, 0.0);
    p = o + gRY(p - o, twist); n = gRY(n, twist);
    p = o + gRX(p - o, -lean); n = gRX(n, -lean);
  }
  p.y -= drop;
}
`;
  const VERT_COLOR = /* glsl */`
varying vec3 vChrCol;
varying float vChrRo, vChrLed;
vec3 gChrP;
void gChrColor() {
  float reg = aBody.y, seed = aAnim.w;
  vec3 col = vec3(.019, .028, .045);
  float ro = .37, lit = 0.0;
  if (reg > .5 && reg < 1.5) { col = aC0; ro = .26; }
  else if (reg > 1.5 && reg < 2.5) { col = aC1; ro = .32; }
  else if (reg > 2.5 && reg < 3.5) { col = aC2; ro = .18; lit = 1.8; }
  else if (reg > 3.5 && reg < 4.5) { col = aC3; ro = .24; }
  else if (reg > 4.5 && reg < 5.5) { col = vec3(.005,.009,.019); ro = .09; }
  else if (reg > 5.5) {
    // Los sensores se cierran una fracción de segundo con desfase individual.
    float blink = smoothstep(.002, .016, abs(fract(uTime*(.16 + seed*.13)+seed)-.5));
    col = mix(vec3(.01), aC2, blink); ro = .12; lit = blink * 3.7;
  }
  vChrCol = col; vChrRo = ro; vChrLed = lit;
}
`;

  // Un único lote para toda la multitud. Cada robot selecciona una de seis
  // cabezas (1..6), un módulo de trabajo (7..12), lacado, metal y luces.
  function buildGeo() {
    const b = new G.Geo.Builder({ aBody: 4 }, 4600);
    const P = (part, region, variant = 0, shoe = 0) => b.set('aBody', part, region, variant, shoe);
    const box = (x,y,z,w,h,d) => b.box(x-w/2,y-h/2,z-d/2,x+w/2,y+h/2,z+d/2);
    const disc = (x,y,z,r,d) => b.cylP(x,y,z,x,y,z+d,r,r,12,true);

    // Pelvis, pistón lumbar, costillas y carcasa pectoral.
    P(10,0); box(0,.89,0,.278,.151,.175);
    P(10,2); box(0,.93,0,.303,.083,.202);
    P(10,4); box(0,.926,.103,.104,.072,.025);
    P(10,3); box(0,.93,.118,.056,.017,.005);
    P(0,0); b.cyl(0,.95,0,.085,.108,.277,8);
    for (const side of [-1,1]) {
      P(0,4); b.cylP(side*.077,.963,0,side*.137,1.235,0,.022,.032,7);
      P(0,3); b.cylP(side*.08,1,.012,side*.137,1.217,.012,.014,.014,6);
    }
    P(0,2); for (let i=0; i<3; i++) box(0,1.021+.066*i,.023,.168+.022*i,.046,.155);
    P(0,1); b.cyl(0,1.156,0,.102,.185,.245,8,true,true);
    P(0,1); b.cyl(0,1.401,0,.185,.137,.067,8,false,true);
    P(0,5); box(0,1.343,.139,.165,.083,.057);
    P(0,3); box(0,1.348,.168,.086,.013,.009);
    for (const side of [-1,1]) {
      P(0,4); b.cylP(0,1.232,.131,side*.127,1.32,.111,.018,.018,5);
      P(0,3); b.cylP(0,1.249,.137,side*.112,1.325,.122,.009,.009,5);
    }
    P(0,4); b.cyl(0,1.452,0,.062,.043,.146,8);
    P(0,3); b.cyl(0,1.493,0,.059,.059,.022,8);

    // Visor panorámico, auriculares y ceja proyectada.
    P(1,1,1); b.sphere(0,1.648,0,.151,.136,.141,10,6);
    P(1,5,1); b.sphere(0,1.645,.062,.153,.091,.119,10,6);
    P(1,2,1); box(0,1.72,.12,.246,.022,.121);
    P(1,6,1); box(0,1.645,.18,.131,.015,.014);
    for (const s of [-1,1]) {
      P(1,4,1); b.cylP(.121*s,1.632,0,.175*s,1.632,0,.077,.067,10,true);
      P(1,3,1); b.cylP(.175*s,1.632,0,.181*s,1.632,0,.037,.037,8,true);
    }

    // Óptica única y doble anillo de enfoque.
    P(1,1,2); b.sphere(0,1.662,0,.15,.149,.143,10,7);
    P(1,0,2); disc(0,1.66,.087,.124,.057);
    P(1,3,2); disc(0,1.66,.144,.106,.008);
    P(1,5,2); disc(0,1.66,.152,.094,.026);
    P(1,6,2); b.sphere(0,1.66,.183,.05,.05,.023,9,5);

    // Robot felino con orejas triangulares de chapa.
    P(1,1,3); b.sphere(0,1.651,0,.163,.131,.127,10,7);
    P(1,5,3); b.sphere(0,1.64,.073,.142,.097,.075,10,6);
    for (const s of [-1,1]) {
      P(1,1,3); b.cylP(.079*s,1.73,0,.146*s,1.852,0,.079,.014,4,true);
      P(1,3,3); b.cylP(.081*s,1.741,.049,.131*s,1.821,.031,.028,.006,4,true);
      P(1,6,3); b.sphere(s*.055,1.655,.145,.017,.033,.009,6,4);
      P(1,3,3); box(s*.112,1.614,.121,.039,.006,.014);
    }

    // Casco de patrulla con banda opaca y respirador.
    P(1,2,4); b.cyl(0,1.529,.01,.094,.145,.19,8,true,true);
    P(1,1,4); b.sphere(0,1.709,-.013,.158,.105,.145,10,5);
    P(1,5,4); box(0,1.665,.11,.263,.071,.103);
    for (const s of [-1,1]) {
      P(1,6,4); b.cylP(0,1.647,.166,.108*s,1.676,.166,.008,.014,5);
      P(1,4,4); disc(.069*s,1.583,.088,.032,.04);
    }
    P(1,1,4); box(0,1.711,.082,.292,.031,.193);

    // Terminal de mensajería con antena y altavoz.
    P(1,1,5); box(0,1.648,0,.285,.223,.228);
    P(1,5,5); box(0,1.663,.112,.256,.133,.036);
    P(1,4,5); b.cylP(.083,1.75,0,.13,1.875,0,.009,.007,6);
    P(1,3,5); b.sphere(.13,1.875,0,.023,.023,.023,7,4);
    P(1,0,5); for (let k=-3;k<=3;k++) box(k*.02,1.568,.114,.009,.031,.013);
    P(1,6,5); for (const s of [-1,1]) box(.055*s,1.666,.131,.041,.061,.009);

    // Sensor de obra con dos lentes y franjas de diagnóstico.
    P(1,0,6); b.cyl(0,1.534,0,.099,.119,.175,8,true,false);
    P(1,1,6); b.cyl(0,1.693,0,.17,.123,.08,8,true,true);
    for (const s of [-1,1]) {
      P(1,4,6); disc(.063*s,1.654,.081,.064,.081);
      P(1,5,6); disc(.063*s,1.654,.16,.055,.013);
      P(1,6,6); disc(.063*s,1.654,.173,.031,.006);
      P(1,2,6); box(.118*s,1.616,-.037,.038,.129,.107);
      P(1,3,6); box(.131*s,1.616,.019,.011,.07,.008);
    }

    // Módulos dorsales y frontales independientes del tipo de visor.
    P(0,2,7); box(0,1.3,-.203,.282,.35,.161);
    P(0,3,7); for (let k=0;k<3;k++) box(0,1.348+k*.038,-.287,.185,.019,.01);
    for (const s of [1,-1]) {
      P(0,1,8); b.cyl(.081*s,1.071,-.183,.071,.071,.404,8,true,true);
      P(0,3,8); b.cyl(.081*s,1.352,-.183,.073,.073,.046,8);
      P(0,4,9); b.cylP(0,1.293,-.103,s*.17,1.514,-.211,.031,.016,6);
      P(0,3,9); b.cylP(s*.17,1.514,-.211,s*.21,1.58,-.242,.021,.004,6);
      P(0,1,10); box(.154*s,1.439,0,.153,.102,.244);
      P(0,3,10); box(.166*s,1.443,.124,.103,.03,.016);
      P(10,1,11); box(.128*s,.948,.097,.084,.137,.087);
      P(10,3,11); box(.128*s,.964,.142,.064,.012,.007);
      P(0,2,12); b.cylP(.156*s,1.41,0,.265*s,1.471,0,.102,.066,8,true);
      P(0,3,12); b.cylP(.233*s,1.455,0,.249*s,1.462,0,.083,.08,8);

      // Brazos con rótulas cromadas, pinza y guardabrazos.
      const a = s>0 ? 2 : 4, k = a+4, x = .215*s, f = .092*s;
      P(a,0); b.sphere(.205*s,1.411,0,.076,.076,.076,8,5);
      P(a,4); b.cylP(.205*s,1.41,0,x,1.14,0,.04,.029,7);
      P(a,1); b.cyl(x,1.23,0,.048,.066,.137,8,true,true);
      P(a,3); b.cyl(x,1.227,0,.05,.053,.024,8);
      P(a+1,0); b.sphere(x,1.14,0,.055,.055,.055,7,4);
      P(a+1,4); b.cyl(x,.879,0,.034,.038,.262,7);
      P(a+1,2); b.cyl(x,.956,0,.051,.059,.138,7,true,true);
      P(a+1,3); box(x,1.032,.054,.019,.089,.007);
      P(a+1,0); box(x,.86,0,.069,.075,.083);
      for (const end of [-1,1]) b.cylP(x,.844,.035*end,x,.772,.022*end,.022,.016,5,true);

      // Piernas neumáticas y zapatillas con suela luminosa.
      P(k,0); b.cyl(f,.51,0,.042,.065,.41,8);
      P(k,1); b.cyl(f,.607,0,.066,.081,.213,8,true,true);
      P(k,3); box(f,.7,.07,.014,.165,.009);
      P(k+1,4); b.cyl(f,.072,0,.045,.051,.432,8);
      P(k+1,0); b.sphere(f,.5,0,.069,.069,.069,7,4);
      P(k+1,2); box(f,.501,.058,.092,.1,.049);
      P(k+1,1); b.cyl(f,.174,0,.062,.072,.228,8,true,true);
      P(k+1,3); b.cyl(f,.321,0,.07,.07,.022,8);
      P(k+1,0,0,1); box(f,.045,.041,.138,.09,.252);
      P(k+1,2,0,1); box(f,.094,.038,.128,.072,.218);
      P(k+1,3,0,1); box(f,.03,.042,.14,.014,.255);
    }
    return b.toGeometry();
  }

  let aAnim, aC0, aC1, aC2, aC3, aSel, aStep, im, n = 0, jointRow = 0;
  const joints = { value: null };
  Ch.init = function (scene) {
    const S = G.Shaders, MAX = Ch.MAX;
    const geo = buildGeo();
    joints.value = new THREE.DataTexture(new Float32Array(33 * MAX * 4), 33, MAX, THREE.RGBAFormat, THREE.FloatType);
    joints.value.needsUpdate = true;
    const ia = (name, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
    aAnim = ia('aAnim', 4); aC0 = ia('aC0', 3); aC1 = ia('aC1', 3); aC2 = ia('aC2', 3); aC3 = ia('aC3', 3);
    aSel = ia('aSel', 3); aStep = ia('aStep', 4);
    const mat = S.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0 }), {
      key: 'chars', extra: { uJoints: joints }, vertPars: VERT_PARS + VERT_COLOR, vertBegin: 'transformed = gChrP;\n',
      fragPars: 'varying vec3 vChrCol;\nvarying float vChrRo, vChrLed;\n',
      fragSurface: /* glsl */`{
        float det = texture(uNoise, vWPos.xy * 3.1 + vWPos.z * 2.7).r;
        diffuseColor.rgb = vChrCol * (0.92 + 0.16 * det);
        roughnessFactor = mix(vChrRo, 0.18, uWet * 0.54);
        metalnessFactor = 0.48;
        totalEmissiveRadiance += vChrCol * (vChrLed + 0.084 * uNight);
      }`
    });
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = function (shader, renderer) {
      base.call(this, shader, renderer);
      shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ngChrP = position; gChrAnim(gChrP, objectNormal); gChrColor();\n');
    };
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = G.uni.uTime;
      shader.uniforms.uJoints = joints;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 gN = vec3(0.0, 1.0, 0.0); gChrAnim(transformed, gN); }\n');
    };
    depth.customProgramCacheKey = () => 'g:chardepth';
    const mesh = Ch.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    mesh.name = 'Robots de OneCube';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.layers.set(G.L.HIDEPROBE);
    mesh.raycast = () => {};
    mesh.count = 0;
    im = mesh.instanceMatrix.array;
    scene.add(mesh);
  };

  Ch.begin = function () { n = jointRow = 0; G.Habitantes?.begin(); };
  Ch.end = function () {
    const mesh = Ch.mesh; if (!mesh) return;
    mesh.count = n; Ch.count = n;
    if (G.Habitantes) for (const actor of G.Habitantes.models) if (actor.mesh.visible) Ch.count++;
    if (jointRow) joints.value.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    aAnim.needsUpdate = aC0.needsUpdate = aC1.needsUpdate = aC2.needsUpdate = aC3.needsUpdate = aSel.needsUpdate = aStep.needsUpdate = true;
  };
  Ch.drawRagdoll = function (x, y, z, look, rows) {
    if (look.actor) return G.Habitantes.fall(look.actor, x, y, z, rows);
    if (!im || n >= Ch.MAX) return;
    // La punta de un zapato o una mochila pueden sobresalir de las esferas de
    // contacto. Corregir la altura visible sin añadir energía a la simulación.
    const attrs = Ch.mesh.geometry.attributes, p = attrs.position.array, parts = attrs.aBody.array;
    let low = 0;
    for (let i = 0, j = 0; i < p.length; i += 3, j += 4) {
      const accessory = parts[j + 2];
      if (accessory && accessory !== look.helmet && accessory !== look.module) continue;
      const k = parts[j] * 12 + 4;
      low = Math.min(low, rows[k] * p[i] + rows[k + 1] * p[i + 1] + rows[k + 2] * p[i + 2] + rows[k + 3]);
    }
    y = Math.max(y, G.City.groundY(x, z) - low);
    joints.value.image.data.set(rows, jointRow * 33 * 4);
    Ch.draw(x, y, z, 0, look, jointRow++, 0, 4);
  };
  Ch.draw = function (x, y, z, yaw, look, phase, gait, pose, pitch) {
    if (n >= Ch.MAX || !im) return;
    const i = n++, o = i * 16, s = pose === 4 ? 1 : (look.s || 1), sw = pose === 4 ? 1 : s * (look.w || 1);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ca = pitch ? Math.cos(pitch) : 1, sa = pitch ? Math.sin(pitch) : 0;
    im[o] = cy * sw; im[o + 1] = 0; im[o + 2] = -sy * sw; im[o + 3] = 0;
    im[o + 4] = sa * sy * s; im[o + 5] = ca * s; im[o + 6] = sa * cy * s; im[o + 7] = 0;
    im[o + 8] = ca * sy * sw; im[o + 9] = -sa * sw; im[o + 10] = ca * cy * sw; im[o + 11] = 0;
    im[o + 12] = x; im[o + 13] = y; im[o + 14] = z; im[o + 15] = 1;
    const a = aAnim.array, a4 = i * 4, i3 = i * 3;
    a[a4] = phase; a[a4 + 1] = gait; a[a4 + 2] = pose || 0; a[a4 + 3] = look.seed || 0;
    aC0.array.set(look.c0, i3); aC1.array.set(look.c1, i3); aC2.array.set(look.c2, i3); aC3.array.set(look.c3, i3);
    aSel.array[i3] = look.helmet; aSel.array[i3 + 1] = look.module;
    aSel.array[i3 + 2] = stepAngles(i, phase, pose ? 0 : gait);
  };

  // Resolver una vez por robot, en vez de calcular la cinemática inversa
  // para cada vértice de la malla y repetirla al proyectar sombras.
  const stride = gait => 1.28 * M.sat(gait) + .56 * M.sat(gait-1);
  Ch.stride = (look, gait) => Math.max(.9, look.s * stride(gait));
  function stepAngles(i, phase, gait) {
    if (!gait) { aStep.setXYZW(i,0,0,0,0); return 0; }
    const walk = M.sat(gait), run = M.sat(gait-1), step = stride(gait)*.25;
    const s = Math.sin(phase), c = Math.cos(phase);
    const reach = Math.asin(s) * (2/Math.PI) * step;
    const drop = (.85-Math.sqrt(.85*.85-step*step))*(.56+.44*s*s) + .012*walk;
    for (let side=0; side<2; side++) {
      const sign = side ? -1 : 1, lift = Math.max(0, c*sign)*walk;
      const y = .85 - drop - (.1+.17*run)*lift, z = sign*reach - .13*run*lift;
      const knee = Math.acos(M.clamp((y*y+z*z-.43*.43-.42*.42)/(2*.43*.42),-1,1));
      const k = i*4+side*2;
      aStep.array[k] = Math.atan2(z,y) + Math.atan2(.42*Math.sin(knee),.43+.42*Math.cos(knee));
      aStep.array[k+1] = knee;
    }
    return drop;
  }

  // ------------------------------------------------------------------ aspectos
  const hx = (h) => M.hex(h);
  const SHELL = [0xefefe7, 0x1e2945, 0xe94178, 0x3b89ff, 0x26af99, 0xff9822, 0x9956d5, 0xcfd8ec, 0xe0dd48, 0x2774b8, 0xe9aba2, 0xc02847, 0x04b1d2].map(hx);
  const INLAY = [0x162535, 0x40506b, 0x5d86a1, 0x312944, 0x39314f, 0xb67342, 0x8a466e, 0x232a3a, 0x9cb7c7].map(hx);
  const LED = [0x00eaff, 0xff298e, 0x85ff87, 0xff9b21, 0xad73ff, 0xecffff].map(hx);
  const METAL = [0xa6c1d6, 0x8991a9, 0xcf9770, 0xbaa3dd, 0x85a8bc].map(hx);
  let serial = 0;
  Ch.makeLook = function (rng) {
    const id = serial++ % 36;
    return {
      c0: rng.pick(SHELL), c1: rng.pick(INLAY), c2: rng.pick(LED), c3: rng.pick(METAL),
      helmet: 1 + id % 6, module: 7 + (5*id+Math.floor(id/6)) % 6,
      s: rng.range(.84,1.08), w: rng.range(.85,1.18), seed: rng.next()
    };
  };
  // Cuerpo de emergencia del protagonista si no se cargó su avatar y unidades policiales.
  Ch.heroLook = () => ({ c0: hx(0xffa726), c1: hx(0x1a2233), c2: hx(0x00f2ff), c3: hx(0x90aabc), helmet: 1, module: 7, s: 1.02, w: 1, seed: 0.117 });
  Ch.copLook = () => ({ c0: hx(0x294b80), c1: hx(0x10151f), c2: hx(0x3aabff), c3: hx(0xa4b7cb), helmet: 4, module: 12, s: 1.04, w: 1.06, seed: 0.39 });
})();
