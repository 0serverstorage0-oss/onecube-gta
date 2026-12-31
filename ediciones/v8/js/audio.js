// ONECUBE — audio: efectos, ambiente, motor, sirena y radio procedural, todo sintetizado con Web Audio.
(function () {
  'use strict';

  const G = window.G;
  const M = G.M;
  const AC = window.AudioContext || window.webkitAudioContext || null;
  const NONE = {};
  const noop = function () {};

  // ------------------------------------------------------------------ Estado interno
  let ctx = null;          // AudioContext (se crea en unlock)
  let built = false;       // grafo construido
  let broken = false;      // la construcción falló: no reintentar
  let inited = false;
  let warned = false;
  let radioOn = false;     // el jugador va en un vehículo
  let skidAmt = 0;
  let hornOn = false;
  let voices = 0;          // efectos puntuales activos
  let tunes = 0;           // nº de sintonizaciones (varía la semilla de la radio)
  let fed = false;         // update() ya se llamó en este frame
  let lastS = null;        // último estado recibido por update()
  const N = {};            // nodos permanentes
  const P = {};            // parámetros automatizados: { p: AudioParam, v: último objetivo }
  const NB = {};           // AudioBuffers de ruido compartidos (white, pink, brown)
  const raw = {};          // ruido precalculado en init() (Float32Array)
  const L = { x: 0, y: 0, z: 0, sin: 0, cos: 1 };                 // oyente
  const S = { pitch: 1, inVeh: 0, lat: 0, latT: -9 };             // estado suavizado
  const E = { on: false, kind: 'car', rpm: 0, thr: 0, spd: 0, flight: false, vy: 0, boost: false };
  const lastPlay = {};

  // Tipos de motor: fundamental (Hz) en ralentí/corte, mezcla de osciladores, saturación, filtro, resonancia de escape, aspereza, ruido, volumen y bocina.
  const ENG = {
    car:   { f0: 38, f1: 190, saw: 0.55, sq: 0.25, sub: 0.25, h2: 0.00, drive: 1.5, lp0: 380, lp1: 3200, res: 330, rough: 0.12, nz: 0.50, vol: 1.00, horn: 392 },
    sport: { f0: 46, f1: 250, saw: 0.60, sq: 0.20, sub: 0.18, h2: 0.32, drive: 2.3, lp0: 480, lp1: 5000, res: 470, rough: 0.08, nz: 0.60, vol: 0.95, horn: 440 },
    truck: { f0: 27, f1: 112, saw: 0.50, sq: 0.40, sub: 0.35, h2: 0.00, drive: 3.0, lp0: 300, lp1: 1900, res: 200, rough: 0.30, nz: 0.80, vol: 0.72, horn: 233 },
    bus:   { f0: 24, f1: 98,  saw: 0.45, sq: 0.45, sub: 0.38, h2: 0.00, drive: 2.6, lp0: 280, lp1: 1700, res: 170, rough: 0.26, nz: 0.90, vol: 0.70, horn: 196 }
  };

  // ------------------------------------------------------------------ Utilidades
  function fail(e) {
    A.lastError = e;
    if (!warned) { warned = true; try { console.warn('[audio]', e); } catch (x) { /* nada */ } }
  }
  const num = (v, d) => (typeof v === 'number' && v === v ? v : d);
  const rnd = (a, b) => a + (b - a) * Math.random();
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function gain(v, to) { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  function biq(type, f, q, to) {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
    if (to) b.connect(to);
    return b;
  }
  function osc(type, f, to) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    if (to) o.connect(to);
    o.start();
    return o;
  }
  function loop(buf, rate, to) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    if (to) s.connect(to);
    s.start(0, Math.random() * 1.5);
    return s;
  }
  function panner(v, to) {
    if (!ctx.createStereoPanner) return null;
    const p = ctx.createStereoPanner(); p.pan.value = v;
    if (to) p.connect(to);
    return p;
  }
  // Etapa de modulación de amplitud: ganancia base + LFO senoidal
  function am(to, base, rate, depth) { const g = gain(base, to); osc('sine', rate, gain(depth, g.gain)); return g; }
  function slot(p) { return { p: p, v: NaN }; }
  // Lleva un parámetro hacia su objetivo solo si ha cambiado (evita llenar la línea de automatización)
  function aim(s, v, tc) {
    if (v !== v || Math.abs(v - s.v) <= 0.002 * (Math.abs(v) + 0.01)) return;
    s.v = v;
    s.p.setTargetAtTime(v, ctx.currentTime, tc);
  }

  // Ruido en bucle sin costura: se generan K muestras de más y se funden con el principio.
  function makeNoise(kind, secs) {
    const n = Math.floor(secs * 48000), K = 4096, tmp = new Float32Array(n + K), out = new Float32Array(n);
    const R = new M.RNG(0xA0D10 + kind * 977);
    let b0 = 0, b1 = 0, b2 = 0, last = 0, peak = 0;
    for (let i = 0; i < n + K; i++) {
      const w = R.next() * 2 - 1;
      let v = w;
      if (kind === 1) {            // rosa (aproximación de Paul Kellet)
        b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
        v = b0 + b1 + b2 + w * 0.1848;
      } else if (kind === 2) {     // marrón (integrador con fuga)
        last = (last + 0.02 * w) / 1.02; v = last;
      }
      tmp[i] = v;
    }
    for (let i = 0; i < n; i++) {
      let v = tmp[i];
      if (i < K) { const a = i / K; v = v * Math.sqrt(a) + tmp[n + i] * Math.sqrt(1 - a); }
      out[i] = v;
      const av = v < 0 ? -v : v; if (av > peak) peak = av;
    }
    const g = 0.95 / (peak || 1);
    for (let i = 0; i < n; i++) out[i] *= g;
    return out;
  }

  // Respuesta al impulso estéreo: ruido que decae y se oscurece hacia la cola.
  function makeIR(secs, decay) {
    const sr = ctx.sampleRate, n = Math.floor(secs * sr), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const x = i / n;
        lp += ((Math.random() * 2 - 1) - lp) * (1 - 0.86 * x);
        d[i] = lp * Math.pow(1 - x, decay) * (i < 300 ? i / 300 : 1);
      }
    }
    return b;
  }

  // ------------------------------------------------------------------ Construcción del grafo
  function build() {
    const sr = ctx.sampleRate;
    for (const k in raw) { const b = ctx.createBuffer(1, raw[k].length, sr); b.getChannelData(0).set(raw[k]); NB[k] = b; }
    const tanh = new Float32Array(1024), cube = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; tanh[i] = Math.tanh(1.6 * x); cube[i] = x * x * x; }
    N.top = Math.min(20000, sr * 0.45);

    // Maestro: buses -> paso bajo de cámara lenta -> ganancia maestra -> limitador suave -> salida
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.2;
    comp.connect(ctx.destination);
    const master = gain(0, comp), pre = biq('lowpass', N.top, 0.1, master);
    P.master = slot(master.gain); P.preLP = slot(pre.frequency);
    N.sfx = gain(0, pre); N.amb = gain(0, pre); N.mus = gain(0, pre);
    N.ui = gain(0, master);                                   // la interfaz no pasa por el filtro ni se atenúa en menús
    P.sfx = slot(N.sfx.gain); P.amb = slot(N.amb.gain); P.ui = slot(N.ui.gain); P.mus = slot(N.mus.gain);

    // Música: entrada -> coloración de "equipo de coche" -> atenuación en menús -> bus
    const duck = gain(1, N.mus); P.musDuck = slot(duck.gain);
    const eq = biq('peaking', 105, 0.9, duck); eq.gain.value = 2;
    N.musIn = biq('highpass', 34, 0.1, biq('lowpass', 10000, 0.1, eq));
    // Envíos: eco con realimentación filtrada y reverb por convolución (impulso generado)
    N.dly = ctx.createDelay(1.5); N.dlyFb = gain(0.35, N.dly);
    const dlp = biq('lowpass', 2800, 0.1, N.musIn); N.dly.connect(dlp); dlp.connect(N.dlyFb);
    N.dlyIn = gain(1, N.dly);
    const rev = ctx.createConvolver(); rev.buffer = makeIR(2.6, 2.2); rev.connect(gain(0.8, N.musIn)); N.revIn = gain(1, rev);
    const srev = ctx.createConvolver(); srev.buffer = makeIR(1.5, 3); srev.connect(gain(0.7, N.sfx)); N.sRevIn = gain(1, srev);

    buildAmbience(cube);
    buildVehicle(tanh);
    vols();
    setInterval(tick, 50);       // respaldo: la música mantiene el tempo aunque los frames vayan lentos
  }

  // Capas continuas de ambiente: suenan siempre en bucle y update() solo mueve sus niveles.
  function buildAmbience(cube) {
    // Ciudad: retumbar marrón + zumbido medio con oleaje lento
    let g = gain(0, N.amb), f = biq('lowpass', 420, 0.1, g);
    P.city = slot(g.gain); P.cityF = slot(f.frequency);
    loop(NB.brown, 1, f);
    g = gain(0, N.amb); P.hum = slot(g.gain);
    loop(NB.pink, 0.8, biq('bandpass', 520, 0.45, am(g, 0.75, 0.13, 0.25)));

    // Océano: dos oleajes lentos desfasados + espuma que sisea con la ola principal
    g = gain(0, N.amb); P.sea = slot(g.gain);
    let a = am(g, 0.55, 0.097, 0.27);
    osc('sine', 0.061, gain(0.15, a.gain));
    loop(NB.pink, 0.9, biq('highpass', 110, 0.1, biq('lowpass', 1500, 0.1, a)));
    loop(NB.white, 0.7, biq('highpass', 2600, 0.1, biq('lowpass', 7000, 0.1, am(g, 0.3, 0.097, 0.26))));

    // Viento
    g = gain(0, N.amb); f = biq('bandpass', 400, 0.8, g);
    P.wind = slot(g.gain); P.windF = slot(f.frequency);
    loop(NB.pink, 1.1, f);

    // Grillos (dos, uno a cada lado) + enjambre lejano
    g = gain(0, N.amb); P.crk = slot(g.gain);
    for (let i = 0; i < 2; i++) {
      const chirp = am(panner(i ? 0.6 : -0.55, g) || g, 0.5, 1.9 + i * 0.57, 0.5);   // grupos de chirridos
      osc('sine', 4350 + i * 520, am(chirp, 0.5, 31 + i * 6, 0.5));                  // pulsos rápidos
    }
    loop(NB.white, 1, biq('bandpass', 6800, 9, am(g, 0.12, 9, 0.08)));

    // Lluvia: siseo general + repiqueteo sobre el techo (ruido modulado por ruido lento elevado al cubo)
    g = gain(0, N.amb); f = biq('lowpass', 9000, 0.1, g);
    P.rain = slot(g.gain); P.rainF = slot(f.frequency);
    loop(NB.white, 1, biq('highpass', 450, 0.1, f));
    g = gain(0, N.amb); P.pat = slot(g.gain);
    a = gain(0, g);
    loop(NB.white, 0.8, biq('bandpass', 2300, 1.1, a));
    const sh = ctx.createWaveShaper(); sh.curve = cube; sh.connect(gain(1.3, a.gain));
    loop(NB.white, 1.3, biq('lowpass', 30, 0.1, gain(28, sh)));

    // Sirena policial: dos osciladores barridos por un LFO triangular (aullido lento / ladrido rápido)
    g = gain(0, N.sfx); P.siren = slot(g.gain);
    g.connect(gain(0.3, N.sRevIn));
    const sp = panner(0, g);
    if (sp) P.sirPan = slot(sp.pan);
    f = biq('bandpass', 1150, 0.7, sp || g);
    const sa = osc('sawtooth', 900, gain(0.5, f)), sb = osc('square', 904.5, gain(0.22, f));
    const lfo = osc('triangle', 0.33), dep = gain(330);
    lfo.connect(dep); dep.connect(sa.frequency); dep.connect(sb.frequency);
    P.sirRate = slot(lfo.frequency); P.sirA = slot(sa.frequency); P.sirB = slot(sb.frequency);
  }

  // Motor del jugador, rodadura, derrape y bocina.
  function buildVehicle(tanh) {
    // mezcla -> saturación -> paso bajo (gas) -> resonancia de escape -> paso alto (fuera infrasonidos) -> nivel
    const out = gain(0, N.sfx), body = biq('peaking', 330, 1, biq('highpass', 32, 0.1, out)), lp = biq('lowpass', 400, 1.5, body);
    const ws = ctx.createWaveShaper(); ws.curve = tanh; ws.connect(lp);
    const mix = gain(1, ws);
    body.gain.value = 9;
    P.eng = slot(out.gain); P.engF = slot(lp.frequency); P.engDrv = slot(mix.gain); P.engRes = slot(body.frequency);
    // sierra (f), cuadrada desafinada (f), seno subgrave (f/2) y sierra al doble (deportivos)
    const types = ['sawtooth', 'square', 'sine', 'sawtooth'];
    const wob = osc('sine', 6.3), wd = gain(0), jit = gain(22);   // temblor de ralentí + irregularidad del giro (en cents)
    wob.connect(wd); P.engWob = slot(wd.gain);
    loop(NB.brown, 0.35, jit);
    for (let i = 0; i < 4; i++) {
      const g = gain(0, mix), o = osc(types[i], 40, g);
      wd.connect(o.detune); jit.connect(o.detune);
      P['eg' + i] = slot(g.gain); P['ef' + i] = slot(o.frequency);
    }
    const amd = gain(0, mix.gain), amo = osc('sine', 20, amd);  // aspereza: AM a media frecuencia
    P.engAm = slot(amd.gain); P.engAmF = slot(amo.frequency);
    let g = gain(0, out), f = biq('bandpass', 300, 0.7, g);     // admisión / escape
    P.engNz = slot(g.gain); P.engNzF = slot(f.frequency);
    loop(NB.pink, 1, f);
    g = gain(0, N.sfx); P.road = slot(g.gain);                  // rodadura según la velocidad
    loop(NB.brown, 1.4, biq('lowpass', 600, 0.1, g));

    // Sustentación del Aero. Dos rotores ligeramente desfasados, un armónico
    // de turbina y aire filtrado. Comparten la envolvente de despegue y aterrizaje.
    const lift = gain(0, N.sfx), rotor = am(lift, 1, 5.6, 0.09);
    P.lift = slot(lift.gain);
    P.rotorL = slot(osc('sine', 74, gain(0.54, panner(-0.38, rotor) || rotor)).frequency);
    P.rotorR = slot(osc('sine', 76, gain(0.54, panner(0.38, rotor) || rotor)).frequency);
    P.turbine = slot(osc('triangle', 294, gain(0.15, rotor)).frequency);
    const air = gain(0, lift), band = biq('bandpass', 640, 0.95, air);
    loop(NB.pink, 1.45, band);
    P.air = slot(air.gain); P.windBand = slot(band.frequency);

    // Derrape: ruido en dos bandas resonantes con vibración de tono
    g = gain(0, N.sfx); P.skid = slot(g.gain);
    f = biq('bandpass', 1300, 5, g);
    const f2 = biq('bandpass', 2900, 7, gain(0.4, g)), sn = loop(NB.white, 1, f);
    sn.connect(f2);
    P.skidF = slot(f.frequency); P.skidF2 = slot(f2.frequency);

    // Bocina: dos tonos a intervalo de tercera, filtrados
    g = gain(0, N.sfx); P.horn = slot(g.gain);
    f = biq('lowpass', 2300, 1, g);
    P.hornA = slot(osc('sawtooth', 392, gain(0.5, f)).frequency);
    P.hornB = slot(osc('square', 494, gain(0.3, f)).frequency);
  }

  // Volúmenes de los buses según ajustes y modo de juego (pausa/mapa atenúan el mundo, no la interfaz).
  function vols() {
    const set = G.settings || NONE, mode = (G.state && G.state.mode) || 'play';
    const menu = mode === 'pause' || mode === 'map';
    const world = menu ? 0.15 : (mode === 'title' ? 0.3 : (mode === 'loading' ? 0 : 1));
    const vs = M.sat(num(set.volSfx, 0.85));
    aim(P.master, M.sat(num(set.volMaster, 0.8)) * 0.8, 0.05);
    aim(P.sfx, vs * world, 0.12);
    aim(P.amb, vs * world * 0.9, 0.25);
    aim(P.ui, vs, 0.05);
    aim(P.mus, M.sat(num(set.volMusic, 0.55)), 0.05);
    aim(P.musDuck, menu ? 0.45 : 1, 0.2);
  }

  function setHorn() {
    const h = ENG[E.kind].horn * S.pitch;
    aim(P.hornA, h, 0.02); aim(P.hornB, h * 1.26, 0.02);
    aim(P.horn, hornOn ? 0.5 : 0, hornOn ? 0.012 : 0.035);
  }

  // ------------------------------------------------------------------ Actualización por frame
  function upd(dt, s) {
    if (!built) { setBeat(0); return; }
    s = s || NONE;
    dt = M.clamp(num(dt, 0.016), 0, 0.25);
    const env = G.env || NONE, st = G.state || NONE, t = ctx.currentTime;

    // Oyente y estado general
    L.x = num(s.x, L.x); L.y = num(s.y, L.y); L.z = num(s.z, L.z);
    if (typeof s.yaw === 'number' && s.yaw === s.yaw) { L.sin = Math.sin(s.yaw); L.cos = Math.cos(s.yaw); }
    S.inVeh = M.damp(S.inVeh, s.inVehicle ? 1 : 0, 6, dt);
    const slow = M.sat(num(s.slowmo, (1 - num(st.timeScale, 1)) / 0.75));
    const pit = S.pitch = 1 - 0.22 * slow, out = 1 - S.inVeh;
    vols();
    aim(P.preLP, 900 * Math.pow(N.top / 900, 1 - slow), 0.08);   // cámara lenta: se cierra el filtro maestro

    // Ambiente
    const rain = M.sat(num(env.rain, 0)), wind = M.sat(num(env.wind, 0.2)), storm = M.sat(num(env.storm, 0));
    const night = M.sat(num(env.night, 0)), traffic = M.sat(num(s.traffic, 0.3));
    const coast = M.sat(num(s.coast, 0)), park = M.sat(num(s.park, 0));
    aim(P.city, (0.045 + 0.19 * traffic) * (1 - 0.3 * night) * (0.45 + 0.55 * out), 0.4);
    aim(P.cityF, (170 + 300 * out) * pit, 0.3);
    aim(P.hum, traffic * 0.42 * (0.3 + 0.7 * out), 0.5);
    aim(P.sea, coast * 0.44 * (0.4 + 0.6 * out), 0.6);
    const gust = 0.62 + 0.24 * Math.sin(t * 0.37) + 0.14 * Math.sin(t * 0.83 + 1.3);
    aim(P.wind, ((0.03 + Math.pow(wind, 1.5)) * gust + 0.3 * storm) * (0.4 + 0.6 * out), 0.4);
    aim(P.windF, (240 + 620 * wind * gust + 260 * storm) * pit, 0.5);
    aim(P.crk, night > 0.5 && park > 0 && rain < 0.08 ? (night - 0.5) * 2 * park * 0.1 * (0.25 + 0.75 * out) : 0, 0.8);
    aim(P.rain, Math.pow(rain, 0.8) * (0.22 - 0.04 * S.inVeh), 0.3);
    aim(P.rainF, 7500 - 6100 * S.inVeh, 0.15);                  // dentro del coche: más apagada
    aim(P.pat, rain * S.inVeh * 0.55, 0.25);

    // Sirena: 5 s de aullido lento y 2,4 s de ladrido rápido
    const sir = M.sat(num(s.siren, 0));
    aim(P.siren, sir * 0.55, 0.12);
    if (sir > 0.001) {
      if (P.sirPan) aim(P.sirPan, M.clamp(num(s.sirenPan, 0), -1, 1) * 0.9, 0.08);
      aim(P.sirRate, (t % 7.4) > 5 ? 3.4 : 0.33, 0.1);
      aim(P.sirA, 900 * pit, 0.1); aim(P.sirB, 904.5 * pit, 0.1);
    }

    // Motor
    const k = ENG[E.kind], rpm = E.rpm, thr = E.thr;
    const flight = E.on && E.flight, road = E.on && !flight;
    aim(P.eng, road ? (0.085 + 0.045 * rpm + 0.06 * thr) * k.vol : 0, road ? 0.08 : 0.15);
    aim(P.road, road ? Math.pow(M.sat(E.spd / 42), 1.5) * 0.3 : 0, 0.14);
    const speed = M.sat(E.spd / 52), climb = M.clamp(E.vy / 15, -1, 1);
    const thrust = M.sat(0.23 * thr + 0.42 * speed + 0.55 * Math.max(0, climb) + (E.boost ? 0.4 : 0));
    aim(P.lift, flight ? 0.10 + thrust * 0.076 : 0, 0.12);
    if (flight) {
      const base = (78 + 49 * thrust + 16 * climb) * pit;
      aim(P.rotorL, base, 0.14); aim(P.rotorR, base * 1.016, 0.18);
      aim(P.turbine, base * (3.99 + 0.16 * speed), 0.22);
      aim(P.air, 0.7 + speed * 2.5 + Math.abs(climb), 0.12);
      aim(P.windBand, (490 + speed * 1360 + thrust * 430) * pit, 0.18);
    }
    if (road) {
      const ef = k.f0 * Math.pow(k.f1 / k.f0, rpm) * pit;
      aim(P.ef0, ef, 0.05); aim(P.ef1, ef * 1.003, 0.05); aim(P.ef2, ef * 0.5, 0.05); aim(P.ef3, ef * 2, 0.05);
      aim(P.eg0, k.saw, 0.1); aim(P.eg1, k.sq, 0.1); aim(P.eg2, k.sub, 0.1); aim(P.eg3, k.h2 * (0.3 + 0.7 * rpm), 0.1);
      aim(P.engAmF, ef * 0.5, 0.05);
      aim(P.engAm, k.rough * k.drive * (1 - 0.5 * rpm), 0.1);
      aim(P.engDrv, k.drive * (0.4 + 0.6 * thr), 0.06);
      aim(P.engRes, k.res * (0.8 + 0.4 * rpm) * pit, 0.2);
      aim(P.engF, (k.lp0 + (k.lp1 - k.lp0) * (0.25 * rpm + 0.75 * thr * (0.3 + 0.7 * rpm))) * pit, 0.07);
      aim(P.engWob, 18 * (1 - rpm) * (1 - rpm), 0.2);
      aim(P.engNzF, ef * 5 + 200, 0.08);
      aim(P.engNz, k.nz * (0.05 + 0.25 * thr) * (0.4 + 0.6 * rpm), 0.08);
    }

    // Derrape y bocina
    const sk = skidAmt;
    aim(P.skid, sk > 0.01 ? Math.pow(sk, 1.3) * 1.3 : 0, 0.05);
    if (sk > 0.01) {
      const j = Math.sin(t * 23.1) * 60 + Math.sin(t * 61.7) * 35;
      aim(P.skidF, (950 + 750 * sk + j) * pit, 0.03);
      aim(P.skidF2, (2300 + 1500 * sk + j * 2.1) * pit, 0.03);
    }
    setHorn();

    // Radio y envolvente del bombo (compensada con la latencia de salida)
    pumpMusic();
    if (t - S.latT > 1) { S.latT = t; S.lat = Math.min(0.3, num(ctx.outputLatency, 0) + num(ctx.baseLatency, 0)); }
    const tv = t - S.lat;
    while (kTail !== kHead && kicks[kTail] <= tv) { kLast = kicks[kTail]; kTail = (kTail + 1) & 31; }
    const age = tv - kLast, set = G.settings || NONE;
    setBeat(seq.style && age >= 0 && age < 0.6 && num(set.volMusic, 1) > 0.001 && num(set.volMaster, 1) > 0.001 ? Math.exp(-12 * age) : 0);
  }

  function setBeat(b) {
    A.beat = b;
    const u = G.uni;
    if (u && u.uBeat) u.uBeat.value = b;
  }

  // ------------------------------------------------------------------ Efectos puntuales
  const MAXV = 24;         // tope de efectos simultáneos (los prioritarios tienen algo de margen)
  const GAP = { step: 0.06, step_wet: 0.06, ui_hover: 0.04, pickup: 0.035, honk: 0.12, crash: 0.09, crash_small: 0.07, glass: 0.08, prop_break: 0.07, splash: 0.1, hydrant: 0.3, thunder: 1.2 };
  const BUS = { ui_click: 'ui', ui_hover: 'ui', ui_open: 'ui', ui_close: 'ui', photo: 'ui', _static: 'musIn' };
  const PRIO = { pulse: 1, mission_start: 1, mission_ok: 1, mission_fail: 1, ui_click: 1, ui_open: 1, ui_close: 1, _static: 1 };

  // Envolvente percusiva: ataque lineal, retención opcional y caída exponencial hasta t+dur.
  function env(p, t, peak, atk, dur, hold) {
    p.setValueAtTime(0.0001, t);
    p.linearRampToValueAtTime(peak, t + atk);
    if (hold > atk) p.setValueAtTime(peak, t + hold);
    p.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  // Oscilador con barrido exponencial f0 -> f1 (f1 = 0: tono fijo).
  function tone(v, type, f0, f1, at, dur, peak, atk, hold) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = v.t + at;
    o.type = type;
    o.frequency.setValueAtTime(f0 * v.r, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1 * v.r, t + dur);
    env(g.gain, t, peak, atk || 0.004, dur, hold || 0);
    o.connect(g); g.connect(v.out);
    o.start(t); o.stop(t + dur + 0.02);
    o.onended = v.done; v.n++; v.nodes.push(o, g);
  }
  // Ráfaga de ruido (white | pink | brown) con filtro opcional y barrido de corte.
  function nz(v, kind, at, dur, peak, ftype, f0, f1, q, atk, hold) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), t = v.t + at, buf = NB[kind];
    s.buffer = buf; s.loop = true;
    env(g.gain, t, peak, atk || 0.003, dur, hold || 0);
    if (ftype) {
      const f = ctx.createBiquadFilter();
      f.type = ftype; f.Q.value = q || 0.7;
      f.frequency.setValueAtTime(f0 * v.r, t);
      if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1 * v.r, t + dur);
      s.connect(f); f.connect(g); v.nodes.push(f);
    } else s.connect(g);
    g.connect(v.out);
    s.start(t, Math.random() * (buf.duration - 0.1)); s.stop(t + dur + 0.02);
    s.onended = v.done; v.n++; v.nodes.push(s, g);
  }
  // Campana FM: portadora senoidal + moduladora (ratio) cuyo índice decae.
  function bell(v, f, ratio, idx, at, dur, peak) {
    const c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), t = v.t + at;
    f *= v.r;
    c.frequency.setValueAtTime(f, t); m.frequency.setValueAtTime(f * ratio, t);
    mg.gain.setValueAtTime(f * idx, t); mg.gain.exponentialRampToValueAtTime(f * idx * 0.05 + 0.01, t + dur * 0.7);
    env(g.gain, t, peak, 0.003, dur, 0);
    m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(v.out);
    c.start(t); m.start(t); c.stop(t + dur + 0.02); m.stop(t + dur + 0.02);
    c.onended = v.done; v.n++; v.nodes.push(c, m, mg, g);
  }

  // Cada receta recibe la voz v = { t: inicio, r: tono, out: salida, rev: envío a reverb, lp: paso bajo de la voz }.
  const SFX = {
    ui_click(v) { tone(v, 'sine', 1900, 1250, 0, 0.045, 0.22); tone(v, 'triangle', 950, 900, 0, 0.03, 0.10); },
    ui_hover(v) { tone(v, 'sine', 2300, 2050, 0, 0.03, 0.07); },
    ui_open(v) {
      tone(v, 'sine', 420, 860, 0, 0.16, 0.16, 0.01); tone(v, 'sine', 840, 1280, 0.05, 0.16, 0.09, 0.01);
      nz(v, 'white', 0, 0.14, 0.04, 'bandpass', 1500, 4200, 1.2, 0.04);
    },
    ui_close(v) { tone(v, 'sine', 860, 400, 0, 0.16, 0.16, 0.01); tone(v, 'sine', 1280, 760, 0, 0.12, 0.07, 0.01); },
    step(v) {                                                     // tacón grave + roce, con variación en cada pisada
      const k = rnd(0.88, 1.14);
      tone(v, 'sine', 98 * k, 52, 0, 0.07, 0.20);
      nz(v, 'pink', 0, 0.06, rnd(0.20, 0.30), 'bandpass', 1250 * k, 700, 0.9);
      nz(v, 'white', 0.012, 0.03, 0.03, 'highpass', 3800, 0, 0.7);
    },
    step_wet(v) {
      const k = rnd(0.9, 1.12);
      tone(v, 'sine', 92 * k, 50, 0, 0.07, 0.17);
      nz(v, 'white', 0, 0.13, 0.13, 'bandpass', 2500 * k, 1100, 0.8, 0.006);
      nz(v, 'white', 0.02, 0.07, 0.05, 'highpass', 5200, 0, 0.7, 0.01);
    },
    jump(v) { nz(v, 'pink', 0, 0.2, 0.35, 'bandpass', 420, 1500, 1.1, 0.05); tone(v, 'triangle', 170, 330, 0, 0.13, 0.16, 0.02); },
    impactWave(v) {
      tone(v, 'sine', 154, 36, 0, 0.38, 0.74, 0.003);
      nz(v, 'pink', 0.015, 0.43, 0.39, 'bandpass', 1480, 245, 0.86, 0.025);
    },
    explosion(v) {
      v.rev = 0.35;
      tone(v, 'sine', 165, 32, 0, 0.68, 0.9, 0.002);
      nz(v, 'brown', 0, 1.5, 1.0, 'lowpass', 1400, 75, 0.6);
      nz(v, 'pink', 0.02, 0.9, 0.58, 'bandpass', 2300, 320, 0.7);
      nz(v, 'brown', 0.18, 1.6, 0.45, 'lowpass', 560, 100, 0.8);
    },
    land(v) {
      tone(v, 'sine', 125, 44, 0, 0.16, 0.5);
      nz(v, 'brown', 0, 0.12, 0.5, 'lowpass', 700, 200, 0.6); nz(v, 'pink', 0.01, 0.09, 0.2, 'bandpass', 1400, 600, 0.8);
    },
    door(v) {                                                     // golpe sordo + resonancia de chapa + pestillo
      tone(v, 'sine', 150, 58, 0, 0.11, 0.55); tone(v, 'triangle', 250, 170, 0, 0.07, 0.16);
      nz(v, 'white', 0, 0.02, 0.22, 'highpass', 2600, 0, 0.7); nz(v, 'white', 0.05, 0.016, 0.10, 'bandpass', 3400, 0, 2);
      nz(v, 'brown', 0, 0.1, 0.4, 'lowpass', 500, 150, 0.6);
    },
    pickup(v) {                                                   // campanilla FM ascendente con brillo
      v.rev = 0.3;
      bell(v, 1318.5, 2, 2.2, 0, 0.45, 0.3); bell(v, 1975.5, 2, 1.8, 0.075, 0.7, 0.28);
      tone(v, 'sine', 3951, 0, 0.075, 0.4, 0.06);
    },
    pulse(v) {                                                    // el poder: bombo subgrave + barrido que cae + subida brillante
      v.rev = 0.5;
      tone(v, 'sine', 92, 27, 0, 1.9, 0.75, 0.006);
      nz(v, 'brown', 0, 0.7, 0.6, 'lowpass', 420, 60, 0.7);
      nz(v, 'pink', 0, 1.1, 0.25, 'lowpass', 2400, 90, 12);
      tone(v, 'sawtooth', 330, 30, 0, 1.0, 0.14, 0.01);
      for (let i = 0; i < 6; i++) {                               // racimo de glissandos con batido
        const f = 420 * Math.pow(1.335, i), at = 0.06 + i * 0.06;
        tone(v, 'sine', f, f * 5.5, at, 1.65, 0.09, 0.7);
        tone(v, 'triangle', f * 1.012, f * 5.56, at, 1.65, 0.055, 0.8);
      }
      nz(v, 'white', 0.1, 1.7, 0.24, 'bandpass', 700, 9500, 2.2, 1.1);
      bell(v, 2637, 2, 1.6, 1.62, 0.6, 0.11); bell(v, 3520, 2, 1.4, 1.72, 0.7, 0.1);
    },
    pulse_ready(v) { v.rev = 0.3; bell(v, 659.3, 2, 1.1, 0, 0.5, 0.19); bell(v, 987.8, 2, 1.1, 0.14, 0.8, 0.19); },
    pulse_empty(v) {
      tone(v, 'triangle', 155, 110, 0, 0.09, 0.22); tone(v, 'square', 155, 110, 0, 0.09, 0.05);
      tone(v, 'triangle', 125, 92, 0.11, 0.12, 0.22); nz(v, 'pink', 0, 0.05, 0.08, 'lowpass', 500, 0, 0.7);
    },
    crash(v) {                                                    // golpe grave + crujido de chapa + parciales metálicos + restos
      v.rev = 0.25;
      tone(v, 'sine', 115, 36, 0, 0.4, 0.7, 0.003);
      nz(v, 'white', 0, 0.32, 0.6, 'bandpass', 2000, 420, 0.7);
      nz(v, 'brown', 0, 0.3, 0.6, 'lowpass', 900, 120, 0.6);
      nz(v, 'pink', 0.03, 1.0, 0.3, 'bandpass', 950, 320, 0.8, 0.02);
      nz(v, 'white', 0.07, 0.2, 0.45, 'bandpass', 1300, 500, 1.2);
      for (let i = 0; i < 4; i++) { const f = (310 + i * i * 118) * rnd(0.85, 1.15); tone(v, 'square', f, f * 0.97, rnd(0, 0.05), rnd(0.12, 0.3), 0.08); }
      nz(v, 'white', 0.06, 1.0, 0.2, 'highpass', 5200, 0, 0.7, 0.02);
    },
    crash_small(v) {
      const f = rnd(650, 1150);
      tone(v, 'sine', 135, 58, 0, 0.16, 0.5); tone(v, 'square', f, f * 0.96, 0.005, 0.11, 0.04);
      nz(v, 'white', 0, 0.15, 0.32, 'bandpass', 2300, 800, 0.8); nz(v, 'brown', 0, 0.12, 0.4, 'lowpass', 600, 0, 0.6);
    },
    glass(v) {                                                    // chasquido + lluvia de esquirlas
      v.rev = 0.2;
      nz(v, 'white', 0, 0.07, 0.7, 'highpass', 3400, 0, 0.7);
      for (let i = 0; i < 9; i++) { const f = rnd(2400, 7800); tone(v, 'sine', f, f * 0.985, rnd(0.01, 0.38), rnd(0.05, 0.2), rnd(0.06, 0.13), 0.002); }
      nz(v, 'white', 0.03, 0.55, 0.18, 'bandpass', 6200, 4800, 3, 0.01);
    },
    prop_break(v) {                                               // varios rebotes de metal/madera
      let at = 0;
      for (let i = 0; i < 4; i++) {
        const a = 0.5 * Math.pow(0.62, i), f = rnd(170, 520);
        nz(v, 'white', at, 0.06, a, 'bandpass', rnd(700, 2500), 0, 3);
        tone(v, 'triangle', f, f * 0.8, at, 0.08, a * 0.5);
        at += rnd(0.06, 0.13);
      }
      tone(v, 'sine', 120, 55, 0, 0.12, 0.4);
    },
    hydrant(v) {
      tone(v, 'sine', 210, 65, 0, 0.1, 0.5);
      nz(v, 'white', 0, 1.9, 0.30, 'highpass', 1100, 0, 0.6, 0.03, 0.8);
      nz(v, 'white', 0, 1.6, 0.20, 'bandpass', 3200, 1500, 0.9, 0.05, 0.5);
      nz(v, 'brown', 0, 1.3, 0.5, 'lowpass', 380, 0, 0.6, 0.02, 0.4);
    },
    splash(v) {
      tone(v, 'sine', 105, 48, 0, 0.17, 0.4);
      nz(v, 'pink', 0, 0.55, 0.6, 'lowpass', 1500, 280, 0.6, 0.008);
      nz(v, 'white', 0.02, 0.75, 0.24, 'bandpass', 3600, 1700, 0.8, 0.04);
      for (let i = 0; i < 5; i++) { const f = rnd(500, 1100); tone(v, 'sine', f, f * 1.9, rnd(0.18, 0.75), 0.05, 0.05, 0.004); }
    },
    thunder(v) {                                                  // retumbar largo con varios "rodillos" aleatorios
      v.rev = 0.4;
      const D = rnd(3, 5), rolls = 3 + Math.floor(Math.random() * 3);
      if (Math.random() < 0.6) nz(v, 'white', 0, 0.22, 0.4, 'bandpass', 1400, 300, 0.6);
      nz(v, 'brown', 0, D, 0.95, 'lowpass', rnd(280, 380), 60, 0.5, 0.07);
      tone(v, 'sine', 50, 30, 0, Math.min(2.4, D), 0.3, 0.05);
      for (let i = 0; i < rolls; i++) nz(v, 'brown', rnd(0.3, D * 0.62), rnd(0.8, 1.6), rnd(0.3, 0.6), 'lowpass', rnd(150, 260), 70, 0.5, rnd(0.1, 0.25));
    },
    mission_start(v) {
      v.rev = 0.3;
      for (let i = 0; i < 3; i++) {
        const f = i === 0 ? 293.66 : (i === 1 ? 440 : 587.33), d = i === 2 ? 0.6 : 0.16;
        tone(v, 'triangle', f, 0, i * 0.11, d, 0.2, 0.006); tone(v, 'square', f * 2, 0, i * 0.11, d * 0.7, 0.035, 0.006);
      }
      tone(v, 'sine', 73.4, 55, 0, 0.5, 0.35, 0.01);
      nz(v, 'white', 0.1, 0.3, 0.04, 'bandpass', 2000, 6000, 1.5, 0.2);
    },
    mission_ok(v) {                                               // arpegio de Do mayor + acorde final con campanas
      v.rev = 0.4;
      const ns = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < 4; i++) {
        tone(v, 'triangle', ns[i], 0, i * 0.085, 0.22, 0.17, 0.005); tone(v, 'square', ns[i], 0, i * 0.085, 0.14, 0.03, 0.005);
        tone(v, 'triangle', ns[i], 0, 0.36, 1.0, 0.11, 0.01, 0.25); bell(v, ns[i] * 2, 2, 1.2, 0.36 + i * 0.012, 0.9, 0.035);
      }
      tone(v, 'sine', 130.8, 0, 0.36, 0.9, 0.3, 0.01, 0.2); tone(v, 'sawtooth', 261.6, 0, 0.36, 0.8, 0.04, 0.02, 0.2);
    },
    mission_fail(v) {                                             // tres notas cromáticas que caen; la última se hunde
      v.rev = 0.3;
      for (let i = 0; i < 3; i++) {
        const f = 329.63 * Math.pow(2, -i / 12), last = i === 2;
        tone(v, 'triangle', f, last ? f * 0.9 : 0, i * 0.2, last ? 0.8 : 0.22, 0.2, 0.01, last ? 0.25 : 0);
        tone(v, 'sawtooth', f * 0.5, last ? f * 0.45 : 0, i * 0.2, last ? 0.7 : 0.2, 0.05, 0.01);
      }
      tone(v, 'sine', 82, 40, 0.4, 0.7, 0.3, 0.01);
    },
    checkpoint(v) { tone(v, 'square', 880, 0, 0, 0.05, 0.06); bell(v, 1174.7, 2, 1.0, 0, 0.3, 0.24); bell(v, 1760, 2, 1.0, 0.065, 0.45, 0.24); },
    cash(v) {
      bell(v, 2093, 3.53, 1.4, 0, 0.22, 0.18); bell(v, 2637, 3.53, 1.4, 0.085, 0.55, 0.21);
      nz(v, 'white', 0, 0.05, 0.11, 'highpass', 6500, 0, 0.7); nz(v, 'white', 0.085, 0.09, 0.11, 'highpass', 6500, 0, 0.7);
    },
    alert_up(v) {                                                 // dos tonos a distancia de tritono + nota grave tensa
      v.rev = 0.2;
      for (let i = 0; i < 4; i++) {
        const f = i & 1 ? 440 : 622.25;
        tone(v, 'square', f, 0, i * 0.12, 0.13, 0.07, 0.005, 0.09); tone(v, 'triangle', f, 0, i * 0.12, 0.13, 0.12, 0.005, 0.09);
      }
      tone(v, 'sawtooth', 82.4, 78, 0, 0.6, 0.10, 0.01, 0.3);
    },
    alert_clear(v) { v.rev = 0.3; bell(v, 783.99, 1, 0.8, 0, 0.5, 0.2); bell(v, 523.25, 1, 0.8, 0.16, 0.8, 0.21); },
    honk(v) {                                                     // bocina ajena: cada coche con su tono y duración
      const k = rnd(0.9, 1.12), d = rnd(0.22, 0.4);
      v.lp = 2400;
      tone(v, 'sawtooth', 405 * k, 0, 0, d, 0.26, 0.012, d - 0.06); tone(v, 'square', 508 * k, 0, 0, d, 0.16, 0.012, d - 0.06);
    },
    whoosh(v) { nz(v, 'pink', 0, 0.26, 0.8, 'bandpass', 350, 2200, 1.4, 0.14); nz(v, 'pink', 0.14, 0.34, 0.7, 'bandpass', 2200, 450, 1.4, 0.08); },
    photo(v) {                                                    // espejo, motor y cortinilla
      nz(v, 'white', 0, 0.016, 0.3, 'highpass', 2200, 0, 0.7); tone(v, 'triangle', 1150, 420, 0, 0.02, 0.12);
      nz(v, 'white', 0.016, 0.06, 0.04, 'bandpass', 1500, 1900, 6, 0.01);
      nz(v, 'white', 0.075, 0.024, 0.28, 'bandpass', 3300, 0, 1.5); tone(v, 'sine', 230, 140, 0.075, 0.04, 0.18);
    },
    _static(v) {                                                  // interno: sintonización de la radio
      nz(v, 'white', 0, 0.3, 0.16, 'bandpass', rnd(900, 1600), rnd(2500, 4200), 1.6, 0.02, 0.2);
      tone(v, 'sine', rnd(700, 1100), rnd(2200, 3200), 0.02, 0.2, 0.03, 0.03);
      nz(v, 'white', 0.05, 0.05, 0.12, 'highpass', 4000, 0, 0.7);
    },
    _ignite(v) {                                                  // interno: motor de arranque
      v.lp = 1800;
      for (let i = 0; i < 4; i++) { nz(v, 'pink', i * 0.085, 0.07, 0.4, 'bandpass', 700 + i * 60, 0, 3); tone(v, 'sawtooth', 58 + i * 4, 0, i * 0.085, 0.07, 0.2); }
    }
  };

  function free(v) {
    voices--;
    try { for (let i = 0; i < v.nodes.length; i++) v.nodes[i].disconnect(); } catch (e) { /* nada */ }
  }

  function play(name, o) {
    if (!built || ctx.state !== 'running' || !Object.prototype.hasOwnProperty.call(SFX, name)) return;
    const t = ctx.currentTime, bus = BUS[name] || 'sfx';
    if (t - (lastPlay[name] || -9) < (GAP[name] || 0.025)) return;          // límite por nombre
    if (voices >= MAXV + (PRIO[name] ? 8 : 0)) return;
    let vol = o && typeof o.vol === 'number' ? M.sat(o.vol) : 1, pan = 0, pos = false;
    if (o && typeof o.x === 'number' && typeof o.z === 'number') {          // posicional: atenuación y paneo
      const dx = o.x - L.x, dz = o.z - L.z, d = Math.sqrt(dx * dx + dz * dz);
      if (!(d <= 140)) return;
      vol /= 1 + (d / 12) * (d / 12);
      if (d > 0.001) pan = M.clamp((dz * L.sin - dx * L.cos) / d, -1, 1) * 0.9 * M.sat(d / 2.5);
      pos = true;
    }
    if (!(vol > 0.0005)) return;
    lastPlay[name] = t;
    const v = { t: t + 0.004, r: M.clamp(num(o && o.rate, 1), 0.25, 4) * (bus === 'ui' ? 1 : S.pitch), out: ctx.createGain(), n: 0, nodes: [], rev: 0, lp: 0, done: null };
    v.done = function () { if (--v.n <= 0) free(v); };
    v.out.gain.value = vol;
    v.nodes.push(v.out);
    voices++;
    try { SFX[name](v); } catch (e) { fail(e); }
    let tail = v.out;
    if (v.lp) { const f = biq('lowpass', v.lp, 0.1, null); tail.connect(f); v.nodes.push(f); tail = f; }
    if (pos) { const p = panner(pan, null); if (p) { tail.connect(p); v.nodes.push(p); tail = p; } }
    tail.connect(N[bus]);
    if (v.rev > 0) { const rg = gain(v.rev, N.sRevIn); tail.connect(rg); v.nodes.push(rg); }
    if (v.n === 0) free(v);
  }

  // ------------------------------------------------------------------ Radio: instrumentos
  const kicks = new Float64Array(32);      // tiempos de bombo programados (cola circular)
  let kHead = 0, kTail = 0, kLast = -10;

  function freeOn(s, a, b, c) {
    s.onended = function () {
      try { s.disconnect(); if (a) a.disconnect(); if (b) b.disconnect(); if (c) c.disconnect(); } catch (e) { /* nada */ }
    };
  }
  // Percusión de ruido filtrado (hats, shaker, aro, cola de caja...)
  function mNoise(d, t, vel, dur, ftype, freq, q, atk, hold) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = NB.white; s.loop = true;
    f.type = ftype; f.frequency.value = freq; f.Q.value = q;
    env(g.gain, t, vel, atk || 0.002, dur, hold || 0);
    s.connect(f); f.connect(g); g.connect(d);
    s.start(t, Math.random() * 1.8); s.stop(t + dur + 0.02);
    freeOn(s, f, g);
  }
  // Bombo: seno con caída de tono + clic; anota su tiempo (G.Audio.beat) y bombea los canales marcados.
  function mKick(q, t, vel, f0, f1, dec) {
    const o = ctx.createOscillator(), g = ctx.createGain(), d = q.ch.drums, pc = q.bus.pump, amt = q.style.pump;
    o.frequency.setValueAtTime(f0 * S.pitch, t); o.frequency.exponentialRampToValueAtTime(f1 * S.pitch, t + 0.12);
    g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + dec);
    o.connect(g); g.connect(d);
    o.start(t); o.stop(t + dec + 0.02);
    freeOn(o, g);
    mNoise(d, t, vel * 0.3, 0.014, 'highpass', 2500, 0.1);
    kicks[kHead] = t; kHead = (kHead + 1) & 31;
    if (kHead === kTail) kTail = (kTail + 1) & 31;
    for (let i = 0; i < pc.length; i++) { pc[i].g.setTargetAtTime(pc[i].lvl * (1 - amt), t, 0.004); pc[i].g.setTargetAtTime(pc[i].lvl, t + 0.03, 0.09); }
  }
  // Caja: tono + ruido; "gated" añade una cola sostenida que se corta en seco (reverb con puerta).
  function mSnare(d, t, vel, gated) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(215 * S.pitch, t); o.frequency.exponentialRampToValueAtTime(150 * S.pitch, t + 0.08);
    g.gain.setValueAtTime(vel * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g); g.connect(d);
    o.start(t); o.stop(t + 0.14);
    freeOn(o, g);
    mNoise(d, t, vel * 0.55, 0.16, 'highpass', 1700, 0.1);
    if (gated) mNoise(d, t, vel * 0.3, 0.26, 'bandpass', 2600, 0.5, 0.004, 0.19);
  }
  // Voz sustractiva: 1-2 osciladores -> paso bajo con envolvente -> VCA. o = timbre (tabla T).
  function mSynth(d, t, midi, dur, vel, o, cutMul, slideTo) {
    const f = mtof(midi) * S.pitch, a = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    const atk = Math.min(o.atk, dur * 0.5), end = t + dur + o.rel * 2.4, cut = Math.min(o.cut * cutMul, 15000);
    let b = null;
    a.type = o.type; a.frequency.setValueAtTime(f, t); a.connect(fl);
    if (o.r2) { b = ctx.createOscillator(); b.type = o.type2 || o.type; b.frequency.setValueAtTime(f * o.r2, t); b.connect(fl); }
    if (slideTo) {                                            // ligado: desliza hasta la nota siguiente
      const f2 = mtof(slideTo) * S.pitch;
      a.frequency.setValueAtTime(f, t + dur * 0.5); a.frequency.exponentialRampToValueAtTime(f2, t + dur);
      if (b) { b.frequency.setValueAtTime(f * o.r2, t + dur * 0.5); b.frequency.exponentialRampToValueAtTime(f2 * o.r2, t + dur); }
    }
    fl.type = 'lowpass'; fl.Q.value = o.q;
    if (o.envAmt) { fl.frequency.setValueAtTime(Math.min(cut * (1 + o.envAmt), 17000), t); fl.frequency.setTargetAtTime(cut, t, o.envDec); }
    else fl.frequency.value = cut;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + atk);
    if (o.sus < 1) g.gain.setTargetAtTime(vel * o.sus, t + atk, o.dcy);
    g.gain.setTargetAtTime(0, t + dur, o.rel * 0.4);
    fl.connect(g); g.connect(d);
    a.start(t); a.stop(end);
    if (b) { b.start(t); b.stop(end); }
    freeOn(a, b, fl, g);
  }
  // Voz FM de dos operadores: piano eléctrico (ratio 1), vibráfono (4) o campana (3.5).
  function mFM(d, t, midi, dur, vel, ratio, idx, dec) {
    const f = mtof(midi) * S.pitch, c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    const end = t + dur + 0.4;
    c.frequency.setValueAtTime(f, t); m.frequency.setValueAtTime(f * ratio, t);
    mg.gain.setValueAtTime(f * idx, t); mg.gain.setTargetAtTime(f * idx * 0.12, t, dec * 0.35);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.004);
    g.gain.setTargetAtTime(vel * 0.25, t + 0.004, dec); g.gain.setTargetAtTime(0, t + dur, 0.06);
    m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(d);
    c.start(t); m.start(t); c.stop(end); m.stop(end);
    freeOn(c, m, mg, g);
  }

  // Timbres de mSynth (q en dB al ser paso bajo; sus/dcy: nivel y constante de caída tras el ataque)
  const T = {
    hPad:  { type: 'sawtooth', type2: 'sawtooth', r2: 1.007, q: 0.5, cut: 1300, envAmt: 0, envDec: 0.3, atk: 0.3, rel: 0.5, sus: 1, dcy: 1 },
    hBass: { type: 'sawtooth', type2: 'square', r2: 1.004, q: 6, cut: 480, envAmt: 2.5, envDec: 0.05, atk: 0.004, rel: 0.04, sus: 0.6, dcy: 0.08 },
    hLead: { type: 'square', type2: 'sawtooth', r2: 1.005, q: 4, cut: 2600, envAmt: 0.8, envDec: 0.12, atk: 0.012, rel: 0.09, sus: 0.7, dcy: 0.15 },
    cBass: { type: 'triangle', type2: 'sine', r2: 1, q: 0.5, cut: 420, envAmt: 1, envDec: 0.08, atk: 0.012, rel: 0.08, sus: 0.7, dcy: 0.25 },
    nAcid: { type: 'sawtooth', type2: 'sawtooth', r2: 0, q: 17, cut: 300, envAmt: 3.5, envDec: 0.07, atk: 0.003, rel: 0.03, sus: 0.8, dcy: 0.1 },
    nStab: { type: 'sawtooth', type2: 'sawtooth', r2: 1.01, q: 8, cut: 900, envAmt: 4, envDec: 0.06, atk: 0.003, rel: 0.08, sus: 0.05, dcy: 0.09 },
    nPad:  { type: 'sawtooth', type2: 'triangle', r2: 0.502, q: 2, cut: 620, envAmt: 0, envDec: 0.3, atk: 2.6, rel: 2.4, sus: 1, dcy: 1 },
    tPad:  { type: 'sawtooth', type2: 'triangle', r2: 1.004, q: 0.5, cut: 900, envAmt: 0, envDec: 0.3, atk: 3, rel: 3, sus: 1, dcy: 1 },
    tSub:  { type: 'sine', type2: 'sine', r2: 0, q: 0.1, cut: 400, envAmt: 0, envDec: 0.3, atk: 2, rel: 2, sus: 1, dcy: 1 }
  };

  // ------------------------------------------------------------------ Radio: armonía y melodía
  // Acordes como [semitonos desde la tónica, tipo]; las novenas van sin fundamental (la pone el bajo).
  const CH = { m: [0, 3, 7], M: [0, 4, 7], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], sus: [0, 5, 7, 10], m9: [3, 7, 10, 14], M9: [4, 7, 11, 14], d9: [4, 7, 10, 14] };
  const PENTA = [0, 3, 5, 7, 10];          // pentatónica menor
  const STEPS = [-2, -1, -1, 0, 1, 1, 2];
  const GAPS = [2, 2, 3, 4, 4, 6];
  const RES = [0, 3, 5];
  const STABS = [3, 6, 10, 11, 14];
  const vn = [0, 0, 0, 0, 0];
  const scaleNote = (lo, i) => lo + 12 * Math.floor(i / 5) + PENTA[i % 5];
  // Coloca las notas del acorde en [base, base+12) (conducción de voces suave); deja el resultado en vn.
  function voice(tonic, ch, base) {
    const iv = CH[ch[1]];
    for (let i = 0; i < iv.length; i++) vn[i] = base + (((tonic + ch[0] + iv[i] - base) % 12) + 12) % 12;
    return iv.length;
  }
  // Nota del acorde más cercana a un objetivo dentro de [lo, hi]
  function chordTone(root, iv, target, lo, hi) {
    let best = root, bd = 1e9;
    for (let k = 0; k < iv.length; k++) {
      let n = root + iv[k];
      n += 12 * Math.round((target - n) / 12);
      while (n < lo) n += 12;
      while (n > hi) n -= 12;
      const d = Math.abs(n - target);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
  // Motivo de 2 compases en corcheas sobre la pentatónica (nota << 8 | duración); el 2º compás repite y resuelve.
  function makeMotif(out, R) {
    let idx = R.int(2, 6);
    out.fill(0);
    for (let i = 0; i < 16; i += 2) {
      if (!R.chance((i & 7) === 0 ? 0.9 : 0.5)) continue;
      idx = M.clamp(idx + R.pick(STEPS), 0, 8);
      out[i] = (scaleNote(69, idx) << 8) | (R.chance(0.3) ? 4 : 2);
    }
    for (let i = 0; i < 10; i++) out[16 + i] = out[i];
    out[26] = (scaleNote(69, R.pick(RES)) << 8) | 6;
  }
  function nextProg(m, st, R) {
    let pi = R.int(0, st.progs.length - 1);
    if (pi === m.pi) pi = (pi + 1) % st.progs.length;
    m.pi = pi; m.prog = st.progs[pi];
  }

  // ------------------------------------------------------------------ Radio: emisoras
  // Cada estilo: tempo, swing, eco (en negras) y canales [nivel, envío a eco, envío a reverb, bombeo con el bombo].
  // step(q, i, t, sd) programa la semicorchea i (0..15) del compás q.bar en el instante t (sd = su duración).
  const HELIO = {
    name: 'ONECUBE FM', genre: 'Synthwave', bpm: 104, swing: 0, dly: 0.75, fb: 0.38, pump: 0.45,
    ch: { drums: [0.9, 0, 0.06, 0], bass: [0.55, 0, 0, 1], pad: [0.5, 0, 0.5, 1], lead: [0.42, 0.5, 0.35, 0] },
    progs: [
      [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']],             // Am F C G
      [[0, 'm'], [7, 'm'], [8, 'M'], [10, 'M']],             // Am Em F G
      [[8, 'M'], [10, 'M'], [0, 'm'], [3, 'M']],             // F G Am C
      [[5, 'm'], [8, 'M'], [0, 'm'], [10, 'M']]              // Dm F Am G
    ],
    form: [2, 3, 3, 7, 7, 15, 15, 6, 7, 15, 15, 3],          // por bloques de 4 compases; bits: 1 batería, 2 bajo, 4 solista, 8 energía
    bass: [
      [0, 0, 12, 0, 0, 12, 0, 0, 12, 0, 0, 12, 0, 0, 12, 7],
      [0, 12, 0, 12, 0, 12, 0, 12, 0, 12, 0, 12, 0, 12, 7, 12],
      [0, 0, 0, 12, 0, 0, 7, 0, 0, 0, 12, 0, 0, 7, 12, 0]
    ],
    start(q) { q.m = { pi: -1, prog: null, ch: null, form: 2, bp: 0, motif: new Array(32).fill(0) }; },
    step(q, i, t, sd) {
      const m = q.m, R = q.rng, bar = q.bar, D = q.ch.drums;
      if (i === 0) {
        if (bar % 8 === 0) { nextProg(m, this, R); m.bp = R.int(0, 2); makeMotif(m.motif, R); }
        if (bar % 4 === 0) m.form = this.form[(bar >> 2) % this.form.length];
        m.ch = m.prog[bar % 4];
        const n = voice(45, m.ch, 57);                       // colchón de sierras desafinadas
        for (let k = 0; k < n; k++) mSynth(q.ch.pad, t, vn[k], sd * 15.5, 0.18, T.hPad, 1, 0);
      }
      const f = m.form, off = m.ch[0], root = 33 + (off > 7 ? off - 12 : off);
      if (f & 1) {
        if ((i & 3) === 0) mKick(q, t, 0.7, 150, 46, 0.3);
        if (i === 4 || i === 12) mSnare(D, t, 0.65, true);
        if ((i & 3) === 2) mNoise(D, t, 0.4, 0.09, 'highpass', 6500, 0.1);
        else if ((f & 8) && (i & 1)) mNoise(D, t, 0.14, 0.05, 'highpass', 7500, 0.1);
        if ((f & 8) && bar % 4 === 3 && i > 12) mSnare(D, t, 0.3 + (i - 12) * 0.16, false);     // redoble de cierre
      }
      if (f & 2) mSynth(q.ch.bass, t, root + this.bass[m.bp][i], sd * 0.8, i & 3 ? 0.17 : 0.2, T.hBass, 1, 0);
      if (f & 4) {
        const n = m.motif[(bar & 1) * 16 + i];
        if (n) mSynth(q.ch.lead, t, n >> 8, (n & 255) * sd * 0.92, 0.25, T.hLead, 1, 0);
      }
    }
  };

  const COSTA = {
    name: 'RADIO COSTA', genre: 'Bossa lo-fi', bpm: 84, swing: 0.2, dly: 0.75, fb: 0.25, pump: 0,
    ch: { drums: [0.85, 0, 0.1, 0], bass: [0.6, 0, 0, 0], keys: [0.5, 0.12, 0.4, 0], mel: [0.45, 0.4, 0.5, 0] },
    progs: [
      [[0, 'M9'], [9, 'm9'], [2, 'm9'], [7, 'd9']],          // Dmaj9 Bm9 Em9 A9
      [[5, 'M7'], [4, 'm7'], [2, 'm9'], [7, 'd9']],          // Gmaj7 F#m7 Em9 A9
      [[0, 'M9'], [4, 'm7'], [5, 'M9'], [5, 'm7']],          // Dmaj9 F#m7 Gmaj9 Gm7
      [[9, 'm9'], [2, 'd9'], [5, 'M7'], [7, 'd9']]           // Bm9 E9 Gmaj7 A9
    ],
    form: [8, 9, 11, 15, 15, 11, 15, 15, 3, 15],             // bits: 1 batería, 2 bajo, 4 melodía, 8 shaker
    comps: [[0, 5, 10, 3], [0, 4, 6, 3, 11, 2], [0, 3, 3, 2, 8, 4, 14, 2]],   // pares paso/duración del piano
    start(q) {
      q.m = { pi: -1, prog: null, ch: null, form: 8, bossa: false, comp: this.comps[0], melOn: false, last: 74, mel: new Array(16).fill(0), walk: [38, 45, 50, 37] };
    },
    step(q, i, t, sd) {
      const m = q.m, R = q.rng, bar = q.bar, D = q.ch.drums;
      if (i === 0) {
        if (bar % 8 === 0) { nextProg(m, this, R); m.bossa = R.chance(0.5); }
        if (bar % 4 === 0) m.form = this.form[(bar >> 2) % this.form.length];
        if (bar % 2 === 0) { m.comp = R.pick(this.comps); m.melOn = (m.form & 4) !== 0 && R.chance(0.65); }
        const ch = m.ch = m.prog[bar % 4], iv = CH[ch[1]], r = 38 + ch[0], nr = 38 + m.prog[(bar + 1) % 4][0];
        // bajo caminante: fundamental, quinta/tercera, octava/quinta y aproximación cromática al acorde siguiente
        m.walk[0] = r; m.walk[1] = r + (R.chance(0.6) ? 7 : (iv[0] === 0 ? iv[1] : iv[0]));
        m.walk[2] = r + (R.chance(0.5) ? 12 : 7); m.walk[3] = nr + (R.chance(0.6) ? -1 : 1);
        m.mel.fill(0);                                       // melodía ocasional: paseo por las notas del acorde
        if (m.melOn) {
          let n = m.last;
          for (let p = R.int(0, 2) * 2; p < 15; p += R.pick(GAPS)) { n = chordTone(50 + ch[0], iv, n + R.pick(STEPS) * 2, 67, 86); m.mel[p] = n; }
          m.last = n;
        }
      }
      const f = m.form;
      if (f & 1) {
        if (m.bossa) {
          if (i === 0 || i === 8) mKick(q, t, 0.75, 110, 48, 0.22); else if (i === 6 || i === 14) mKick(q, t, 0.45, 110, 48, 0.2);
          if ((9289 >> i) & 1) mNoise(D, t, 0.6, 0.03, 'bandpass', 1800, 4);                      // clave de bossa en el aro
        } else {
          if (i === 0 || i === 10 || (i === 7 && (bar & 1))) mKick(q, t, 0.78, 110, 48, 0.22);
          if (i === 4 || i === 12) { mNoise(D, t, 0.7, 0.03, 'bandpass', 1800, 4); mNoise(D, t, 0.3, 0.1, 'bandpass', 2100, 0.8, 0.004); }
        }
      }
      if (f & 8) mNoise(D, t, (i & 3) === 2 ? 0.5 : (i & 1 ? 0.18 : 0.3), 0.09, 'bandpass', 6000, 1.2, 0.01);
      if (f & 2) {
        if (!m.bossa) { if ((i & 3) === 0) mSynth(q.ch.bass, t, m.walk[i >> 2], sd * 3.4, 0.15, T.cBass, 1, 0); }
        else if (i === 0 || i === 8) mSynth(q.ch.bass, t, m.walk[0], sd * 4.6, 0.15, T.cBass, 1, 0);
        else if (i === 6 || i === 14) mSynth(q.ch.bass, t, m.walk[0] + 7, sd * 1.7, 0.12, T.cBass, 1, 0);
      }
      const cp = m.comp;                                     // piano eléctrico FM, ligeramente rasgueado
      for (let k = 0; k < cp.length; k += 2) {
        if (cp[k] !== i) continue;
        const n = voice(50, m.ch, 57), vel = (i === 0 ? 0.3 : 0.22) * R.range(0.85, 1.1);
        for (let j = 0; j < n; j++) mFM(q.ch.keys, t + j * 0.012, vn[j], cp[k + 1] * sd, vel, 1, 2.0, 0.5);
      }
      if (m.mel[i]) mFM(q.ch.mel, t, m.mel[i], sd * 3, 0.42, 4, 0.5, 0.5);
    }
  };

  const NOCT = {
    name: 'LA NOCTURNA', genre: 'Techno oscuro', bpm: 122, swing: 0, dly: 0.75, fb: 0.46, pump: 0.5,
    ch: { drums: [0.9, 0, 0.05, 0], bass: [0.5, 0.1, 0, 1], stab: [0.4, 0.6, 0.4, 0], pad: [0.5, 0, 0.6, 1] },
    progs: [[[0, 'm9'], [8, 'M7'], [10, 'sus'], [7, 'm7']]],  // Fm9 Dbmaj7 Ebsus Cm7 (un acorde cada 4 compases)
    form: [2, 6, 7, 7, 15, 31, 31, 14, 31, 31, 23, 7],       // bits: 1 bombo, 2 hats, 4 ácido, 8 stabs, 16 palmas
    pool: [0, 0, 0, 0, 12, 12, 3, 7, 10, 1, 5, -2],
    start(q) { q.m = { ch: null, form: 2, s1: 6, s2: 11, pat: new Array(16).fill(0) }; },
    step(q, i, t, sd) {
      const m = q.m, R = q.rng, bar = q.bar, D = q.ch.drums;
      if (i === 0) {
        if (bar % 8 === 0) {                                 // patrón ácido nuevo: nota | acento << 8 | ligado << 9 (0 = silencio)
          for (let k = 0; k < 16; k++) {
            m.pat[k] = k > 0 && R.chance(0.24) ? 0 : (41 + (k ? R.pick(this.pool) : 0)) | (R.chance(0.3) ? 256 : 0) | (R.chance(0.18) ? 512 : 0);
          }
          m.s1 = R.pick(STABS); m.s2 = R.pick(STABS);
        }
        if (bar % 4 === 0) {                                 // colchón largo que evoluciona
          m.form = this.form[(bar >> 2) % this.form.length];
          m.ch = this.progs[0][(bar >> 2) % 4];
          const n = voice(41, m.ch, 53);
          for (let k = 0; k < n; k++) mSynth(q.ch.pad, t, vn[k], sd * 62, 0.1, T.nPad, 1 + 0.5 * Math.sin(bar * 0.4), 0);
        }
      }
      const f = m.form;
      if ((f & 1) && (i & 3) === 0) mKick(q, t, 0.7, 125, 41, 0.4);
      if (f & 2) {
        if ((i & 3) === 2) mNoise(D, t, 0.5, 0.1, 'highpass', 6500, 0.1);
        else if (R.chance(0.22)) mNoise(D, t, 0.14, 0.05, 'highpass', 8000, 0.1);
      }
      if ((f & 16) && (i === 4 || i === 12)) {
        for (let k = 0; k < 3; k++) mNoise(D, t + k * 0.011, 0.5, 0.03, 'bandpass', 1300, 1.2);
        mNoise(D, t + 0.03, 0.55, 0.16, 'bandpass', 1500, 0.9);
      }
      const p = m.pat[i];
      if ((f & 4) && p) {                                    // bajo ácido: el filtro se abre y cierra a lo largo de muchos compases
        const acc = p & 256, nx = m.pat[(i + 1) & 15], sl = (p & 512) && nx ? nx & 255 : 0;
        const sweep = 0.5 - 0.5 * Math.cos(bar * 0.27 + i * 0.017);
        mSynth(q.ch.bass, t, p & 255, sd * (sl ? 1.05 : 0.6), acc ? 0.5 : 0.4, T.nAcid, (0.8 + 2.6 * sweep) * (acc ? 1.35 : 1), sl);
      }
      if ((f & 8) && (bar & 1) && (i === m.s1 || i === m.s2)) {
        const n = voice(41, m.ch, 60);
        for (let k = 0; k < n; k++) mSynth(q.ch.stab, t, vn[k], sd * 1.2, 0.24, T.nStab, 1, 0);
      }
    }
  };

  // Música del título: colchones lentos (un acorde cada 8 s) con campanas dispersas. Sin bombo -> beat = 0.
  const TITLE = {
    name: '', genre: '', bpm: 60, swing: 0, dly: 0.5, fb: 0.5, pump: 0,
    ch: { pad: [0.7, 0, 0.6, 0], bell: [0.5, 0.5, 0.7, 0], sub: [0.6, 0, 0, 0] },
    progs: [[[0, 'm9'], [8, 'M7'], [3, 'M9'], [7, 'm7']]],   // Am9 Fmaj7 Cmaj9 Em7
    start(q) { q.m = null; },
    step(q, i, t, sd) {
      const R = q.rng, bar = q.bar;
      if (i === 0 && (bar & 1) === 0) {
        const ch = this.progs[0][(bar >> 1) % 4], n = voice(45, ch, 55);
        for (let k = 0; k < n; k++) mSynth(q.ch.pad, t, vn[k], sd * 30, 0.15, T.tPad, 1 + 0.3 * Math.sin(bar * 0.7), 0);
        mSynth(q.ch.sub, t, 33 + (ch[0] > 7 ? ch[0] - 12 : ch[0]), sd * 30, 0.13, T.tSub, 1, 0);
      }
      if ((i & 1) === 0 && R.chance(0.13)) mFM(q.ch.bell, t, scaleNote(69, R.int(0, 9)), 1.6, R.range(0.14, 0.3), 3.5, 0.8, 0.7);
    }
  };

  const STYLES = [HELIO, COSTA, NOCT];
  const SALT = (Date.now() & 0xffff) * 31;

  // ------------------------------------------------------------------ Radio: secuenciador con anticipación
  const seq = { style: null, bus: null, ch: null, rng: null, m: null, step: 0, bar: 0, nextT: 0, sd: 0.125 };

  // Cada sintonización tiene su propio bus: al cambiar de emisora se desvanece el anterior con sus colas.
  function makeBus(st, t, fadeIn) {
    const b = { out: gain(0, N.musIn), dly: gain(1, N.dlyIn), rev: gain(1, N.revIn), nodes: [], pump: [], ch: {} };
    b.out.gain.setTargetAtTime(1, t, fadeIn / 3);
    for (const k in st.ch) {
      const c = st.ch[k], g = gain(c[0], b.out);
      b.nodes.push(g);
      if (c[1]) { const s = gain(c[1], b.dly); g.connect(s); b.nodes.push(s); }
      if (c[2]) { const s = gain(c[2], b.rev); g.connect(s); b.nodes.push(s); }
      if (c[3]) b.pump.push({ g: g.gain, lvl: c[0] });
      b.ch[k] = g;
    }
    return b;
  }
  function killBus(b, fade) {
    const t = ctx.currentTime;
    b.out.gain.setTargetAtTime(0, t, fade / 4); b.dly.gain.setTargetAtTime(0, t, fade / 4); b.rev.gain.setTargetAtTime(0, t, fade / 4);
    setTimeout(function () {
      try { b.out.disconnect(); b.dly.disconnect(); b.rev.disconnect(); for (let i = 0; i < b.nodes.length; i++) b.nodes[i].disconnect(); } catch (e) { /* nada */ }
    }, fade * 1000 + 500);
  }
  // Qué debe sonar ahora: música de título, la emisora elegida (si va en vehículo y la radio está activada) o nada.
  function wantStyle() {
    const mode = (G.state && G.state.mode) || 'play', i = A.radio.index | 0;
    if (mode === 'title') return TITLE;
    if (mode === 'loading' || !radioOn || i < 0 || i >= STYLES.length || (G.settings && G.settings.radio === false)) return null;
    return STYLES[i];
  }
  function setStyle(st) {
    if (st === seq.style) return;
    const t = ctx.currentTime, title = st === TITLE;
    if (seq.bus) killBus(seq.bus, st ? 0.15 : 0.6);          // apagado: se desvanece en ~0,6 s
    seq.style = st; seq.bus = null; seq.ch = null;
    kTail = kHead; kLast = -10;
    if (!st) return;
    seq.bus = makeBus(st, t, title ? 2 : 0.25); seq.ch = seq.bus.ch;
    seq.rng = new M.RNG(((G.SEED | 0) + STYLES.indexOf(st) * 7919 + (tunes++) * 104729 + SALT) >>> 0);
    seq.step = 0; seq.bar = 0; seq.sd = 60 / st.bpm / 4; seq.nextT = t + (title ? 0.1 : 0.32);
    N.dly.delayTime.setValueAtTime(st.dly * 60 / st.bpm, t);
    N.dlyFb.gain.setTargetAtTime(st.fb, t, 0.05);
    st.start(seq);
  }
  // Programa las semicorcheas que caen en los próximos 0,2 s (lo llaman update() y el temporizador de 50 ms).
  function pumpMusic() {
    if (!built || ctx.state !== 'running') return;
    setStyle(wantStyle());
    const st = seq.style;
    if (!st) return;
    const t = ctx.currentTime;
    if (seq.nextT < t - 0.25) seq.nextT = t + 0.05;          // tras una pausa larga resincroniza en vez de ponerse al día
    for (let n = 0; seq.nextT < t + 0.2 && n < 16; n++) {
      const i = seq.step & 15;
      st.step(seq, i, seq.nextT + (i & 1 ? st.swing * seq.sd : 0), seq.sd);
      seq.nextT += seq.sd;
      if ((++seq.step & 15) === 0) seq.bar++;
    }
  }
  function tick() {
    if (!built) return;
    try { pumpMusic(); vols(); } catch (e) { fail(e); }
  }

  // ------------------------------------------------------------------ Contexto: estado y visibilidad
  function onState() { A.ready = !!ctx && ctx.state === 'running'; }
  function onVisibility() {                                  // pestaña oculta: suspende; visible: reanuda
    if (!ctx) return;
    try {
      const p = document.hidden ? ctx.suspend() : ctx.resume();
      if (p && p.then) p.then(onState, noop);
    } catch (e) { /* nada */ }
  }
  function onGesture() {                                     // red de seguridad: cualquier gesto desbloquea el audio
    A.unlock();
    if (A.ready || broken || !AC) {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    }
  }
  // Cicla emisoras incluyendo "apagada" (-1) y suena un breve chasquido de sintonización.
  function cycle(dir) {
    const n = STYLES.length + 1, R = A.radio;
    R.index = (((R.index | 0) + 1 + dir) % n + n) % n - 1;
    if (!(G.settings && G.settings.radio === false)) A.play('_static');
    return R.current();
  }

  // ------------------------------------------------------------------ API pública (ninguna función lanza excepciones)
  const A = G.Audio = {
    ready: false,            // true cuando el AudioContext está en marcha
    beat: 0,                 // envolvente 0..1 del bombo de la radio
    lastError: null,         // último error interno capturado (diagnóstico)

    // Solo prepara datos; no crea el contexto (los navegadores exigen un gesto del usuario).
    init() {
      if (inited) return;
      inited = true;
      try {
        raw.white = makeNoise(0, 2); raw.pink = makeNoise(1, 4); raw.brown = makeNoise(2, 5);
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('pointerdown', onGesture, true);
        window.addEventListener('keydown', onGesture, true);
      } catch (e) { fail(e); }
    },

    // Desde un clic/tecla: crea o reanuda el contexto y construye el grafo. Idempotente.
    unlock() {
      try {
        if (!inited) A.init();
        if (!AC || broken) return;
        if (!ctx) { ctx = new AC({ latencyHint: 'interactive' }); ctx.onstatechange = onState; }
        if (ctx.state === 'suspended' && !document.hidden) { const p = ctx.resume(); if (p && p.then) p.then(onState, noop); }
        if (!built) {
          try { build(); built = true; } catch (e) { broken = true; fail(e); }
        }
        onState();
      } catch (e) { fail(e); }
    },

    update(dt, s) {
      fed = true; if (s) lastS = s;
      try { upd(dt, s); } catch (e) { fail(e); }
    },
    // Gancho del bucle principal (main.js): si nadie llamó a update() desde el frame anterior, la ejecuta con el último estado.
    frame(dt) {
      if (fed) { fed = false; return; }
      try { upd(dt, lastS); } catch (e) { fail(e); }
    },

    setVolumes() { if (built) { try { vols(); } catch (e) { fail(e); } } },

    play(name, opts) { try { play(name, opts); } catch (e) { fail(e); } },

    engine: {
      start(kind) {
        E.kind = Object.prototype.hasOwnProperty.call(ENG, kind) ? kind : 'car';
        if (!E.on) { E.rpm = 0.05; E.thr = 0; E.spd = 0; A.play('_ignite', { vol: E.kind === 'car' || E.kind === 'sport' ? 0.7 : 1, rate: ENG[E.kind].f0 / 38 }); }
        E.on = true;
      },
      stop() { E.on = E.flight = false; },
      set(rpm01, throttle01, speed, flying, vy, boost) {
        E.flight = !!flying; E.vy = num(vy, 0); E.boost = !!boost;
        E.rpm = M.sat(num(rpm01, 0)); E.thr = M.sat(num(throttle01, 0)); E.spd = Math.abs(num(speed, 0));
      }
    },

    skid(amount01) { skidAmt = M.sat(num(amount01, 0)); },

    horn(on) {
      hornOn = !!on;
      if (built) { try { setHorn(); } catch (e) { fail(e); } }
    },

    radio: {
      stations: STYLES.map(function (s) { return { name: s.name, genre: s.genre }; }),
      index: 0,              // emisora actual; -1 = apagada
      setOn(on) { radioOn = !!on; },
      next() { return cycle(1); },
      prev() { return cycle(-1); },
      current() { const R = A.radio, i = R.index | 0; return i >= 0 && i < R.stations.length ? R.stations[i] : null; }
    }
  };
})();
