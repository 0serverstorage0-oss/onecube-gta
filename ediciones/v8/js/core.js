// ONECUBE — núcleo: espacio de nombres, utilidades matemáticas, ajustes y presets de calidad.
(function () {
  'use strict';

  const G = window.G = { VERSION: '1.0.0', NAME: 'ONECUBE' };

  // ------------------------------------------------------------------ Matemáticas
  const M = G.M = {};
  M.TAU = Math.PI * 2;
  M.clamp = (x, a, b) => (x < a ? a : (x > b ? b : x));
  M.sat = (x) => (x < 0 ? 0 : (x > 1 ? 1 : x));
  M.lerp = (a, b, t) => a + (b - a) * t;
  M.smooth = (a, b, x) => { const t = M.sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  M.remap = (x, a, b, c, d) => c + (d - c) * M.sat((x - a) / (b - a));
  M.damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  M.angDiff = (a, b) => { let d = (b - a) % M.TAU; if (d > Math.PI) d -= M.TAU; if (d < -Math.PI) d += M.TAU; return d; };
  M.dampAng = (cur, target, lambda, dt) => cur + M.angDiff(cur, target) * (1 - Math.exp(-lambda * dt));
  M.sign = (x) => (x < 0 ? -1 : 1);
  M.dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
  M.dist = (ax, az, bx, bz) => Math.sqrt(M.dist2(ax, az, bx, bz));

  // Hash entero determinista -> [0,1)
  M.ihash = (x, y, s) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul((s | 0) + 1, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  // Generador pseudoaleatorio con semilla (mulberry32)
  class RNG {
    constructor(seed) { this.s = (seed >>> 0) || 1; }
    next() {
      let t = (this.s += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return Math.floor(a + (b - a + 1) * this.next()); }
    chance(p) { return this.next() < p; }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    sign() { return this.next() < 0.5 ? -1 : 1; }
    fork() { return new RNG(Math.floor(this.next() * 4294967296)); }
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
      return arr;
    }
  }
  M.RNG = RNG;

  // Ruido de valor 2D (suave) y fbm; versión periódica para texturas repetibles.
  M.noise2 = (x, y, seed) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = M.ihash(xi, yi, seed), b = M.ihash(xi + 1, yi, seed);
    const c = M.ihash(xi, yi + 1, seed), d = M.ihash(xi + 1, yi + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  M.fbm2 = (x, y, oct, seed, lac, gain) => {
    lac = lac || 2; gain = gain || 0.5;
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) { sum += amp * M.noise2(x * f, y * f, (seed | 0) + i * 17); norm += amp; amp *= gain; f *= lac; }
    return sum / norm;
  };
  // Periódico: el retículo se repite cada (px, py)
  M.pnoise2 = (x, y, px, py, seed) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
    const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const a = M.ihash(x0, y0, seed), b = M.ihash(x1, y0, seed);
    const c = M.ihash(x0, y1, seed), d = M.ihash(x1, y1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  M.pfbm2 = (x, y, period, oct, seed, gain) => {
    gain = gain || 0.5;
    let amp = 0.5, f = 1, sum = 0, norm = 0, p = period;
    for (let i = 0; i < oct; i++) { sum += amp * M.pnoise2(x * f, y * f, p, p, (seed | 0) + i * 31); norm += amp; amp *= gain; f *= 2; p *= 2; }
    return sum / norm;
  };

  // Color: hex -> [r,g,b] lineal (0..1)
  M.srgb2lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  M.lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  M.hex = (h) => [M.srgb2lin(((h >> 16) & 255) / 255), M.srgb2lin(((h >> 8) & 255) / 255), M.srgb2lin((h & 255) / 255)];
  M.hsv = (h, s, v) => { // -> rgb 0..1 (espacio en el que se interprete)
    const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    switch (((i % 6) + 6) % 6) {
      case 0: return [v, t, p]; case 1: return [q, v, p]; case 2: return [p, v, t];
      case 3: return [p, q, v]; case 4: return [t, p, v]; default: return [v, p, q];
    }
  };

  // ------------------------------------------------------------------ Eventos
  const listeners = {};
  G.on = (evt, fn) => { (listeners[evt] = listeners[evt] || []).push(fn); };
  G.emit = (evt, ...args) => { const l = listeners[evt]; if (l) for (let i = 0; i < l.length; i++) l[i](...args); };

  // ------------------------------------------------------------------ DOM
  G.el = (tag, cls, parent, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined && html !== null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  };
  G.$ = (sel) => document.querySelector(sel);
  // Cede el control al navegador sin depender de requestAnimationFrame (que se pausa en pestañas ocultas)
  G.yield = () => new Promise((r) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => r();
    ch.port2.postMessage(0);
  });
  G.sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------------------------ Capas de render
  // WORLD: todas las cámaras · NOREFL/FX: sólo la principal · HIDEPROBE: principal + espejo · NOMIRROR: principal + sonda
  G.L = { WORLD: 0, NOREFL: 1, FX: 2, HIDEPROBE: 3, NOMIRROR: 4 };

  // ------------------------------------------------------------------ Presets de calidad
  // Pensados para 1440p. "ultra" está ajustado a una RTX 5070 Ti; "extremo" añade supermuestreo.
  G.PRESETS = {
    bajo: {
      label: 'Bajo', scale: 0.7, scaleMin: 0.5, scaleMax: 0.8, msaa: 0, fxaa: true,
      cascades: 2, shadowSize: 1024, shadowFar: 90, ao: 0, aoSamples: 6, bloom: true,
      planar: 0, probe: 0, probeFaces: 0, rays: false, lensFx: false, interiors: false, headShadow: false,
      traffic: 14, parked: 0.35, npcs: 18, rain: 4000, veg: 0.5, far: 1600, aniso: 4, lgK: 8
    },
    medio: {
      label: 'Medio', scale: 0.85, scaleMin: 0.6, scaleMax: 1.0, msaa: 2, fxaa: true,
      cascades: 3, shadowSize: 1024, shadowFar: 160, ao: 1, aoSamples: 8, bloom: true,
      planar: 0.4, probe: 128, probeFaces: 1, rays: false, lensFx: true, interiors: true, headShadow: false,
      traffic: 22, parked: 0.6, npcs: 34, rain: 8000, veg: 0.75, far: 2400, aniso: 8, lgK: 10
    },
    alto: {
      label: 'Alto', scale: 1.0, scaleMin: 0.7, scaleMax: 1.0, msaa: 4, fxaa: true,
      cascades: 3, shadowSize: 2048, shadowFar: 230, ao: 1, aoSamples: 10, bloom: true,
      planar: 0.5, probe: 256, probeFaces: 1, rays: true, lensFx: true, interiors: true, headShadow: false,
      traffic: 30, parked: 0.8, npcs: 50, rain: 12000, veg: 1.0, far: 3200, aniso: 16, lgK: 12
    },
    ultra: {
      label: 'Ultra', scale: 1.0, scaleMin: 0.75, scaleMax: 1.2, msaa: 4, fxaa: true,
      cascades: 4, shadowSize: 2048, shadowFar: 330, ao: 1, aoSamples: 14, bloom: true,
      planar: 0.75, probe: 256, probeFaces: 2, rays: true, lensFx: true, interiors: true, headShadow: true,
      traffic: 42, parked: 1.0, npcs: 72, rain: 18000, veg: 1.0, far: 4200, aniso: 16, lgK: 14
    },
    extremo: {
      label: 'Extremo', scale: 1.25, scaleMin: 0.8, scaleMax: 1.5, msaa: 8, fxaa: true,
      cascades: 4, shadowSize: 4096, shadowFar: 420, ao: 2, aoSamples: 18, bloom: true,
      planar: 1.0, probe: 512, probeFaces: 3, rays: true, lensFx: true, interiors: true, headShadow: true,
      traffic: 62, parked: 1.0, npcs: 128, rain: 26000, veg: 1.0, far: 5000, aniso: 16, lgK: 16
    }
  };
  G.PRESET_ORDER = ['bajo', 'medio', 'alto', 'ultra', 'extremo'];

  // Elige preset según la cadena del renderizador WebGL (GPU detectada).
  G.detectPreset = (gpu) => {
    const s = (gpu || '').toLowerCase();
    if (/rtx\s*(5090|5080|5070 ti|4090|4080)/.test(s)) return 'extremo';
    if (/rtx\s*(5070|4070 ti|3090|3080 ti)|rx\s*(7900|9070|9080)/.test(s)) return 'ultra';
    if (/rtx\s*(5060|4070|4060 ti|3080|3070|2080 ti)|rx\s*(7800|7700|6950|6900|6800|9060)|arc\(tm\)\s*(b5|a7)/.test(s)) return 'alto';
    if (/rtx|gtx\s*(1080|1070|1660|1650 s)|rx\s*(6700|6650|6600|5700|7600)|apple m[1-9]/.test(s)) return 'medio';
    return 'bajo';
  };

  // ------------------------------------------------------------------ Ajustes persistentes
  const SETTINGS_KEY = 'onecube.v8.settings.v1';
  const DEFAULTS = {
    quality: 'auto', volMaster: 0.8, volMusic: 0.55, volSfx: 0.85, mouseSens: 1.0, invertY: false,
    drs: true, fpsTarget: 75, showFps: true, camShake: true, motionBlur: true, radio: true, bloom: 0.75
  };
  G.settings = Object.assign({}, DEFAULTS);
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) Object.assign(G.settings, JSON.parse(raw));
  } catch (e) { /* sin almacenamiento */ }
  G.saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(G.settings)); } catch (e) { /* nada */ } };

  // Parámetros por URL para pruebas: ?q=ultra&seed=7&time=23&weather=lluvia
  const url = new URLSearchParams(location.search);
  G.urlParams = url;
  G.SEED = parseInt(url.get('seed') || '20261213', 10);

  G.Q = null;            // preset activo (objeto)
  G.qualityName = null;  // nombre del preset activo
  G.gpuName = 'desconocida';
  G.selectQuality = (gpuString) => {
    G.gpuName = gpuString || G.gpuName;
    let name = url.get('q') || G.settings.quality;
    if (!G.PRESETS[name]) name = G.detectPreset(G.gpuName);
    G.qualityName = name;
    G.Q = Object.assign({}, G.PRESETS[name]);
    return name;
  };

  // ------------------------------------------------------------------ Estado global del entorno y del juego
  G.env = {
    time: 21.0,          // hora actual (0..24)
    timeTarget: 21.0,    // hora hacia la que se interpola
    timeFlow: false,     // ¿el tiempo avanza solo?
    weather: 'despejado',
    // parámetros suavizados (los actualiza weather.js)
    cloud: 0.25, rain: 0, fog: 0, wind: 0.3, storm: 0, wet: 0, puddle: 0,
    night: 0, sunElev: 1, lightning: 0
  };
  G.state = {
    mode: 'loading',     // loading | title | play | pause | photo | map
    money: 250, time: 0, frame: 0, dt: 0.016, timeScale: 1,
    inVehicle: null
  };

  // Registro de pasos de carga (lo pinta la pantalla de carga)
  G.Loader = {
    set(frac, label) {
      const bar = document.getElementById('ld-bar-fill');
      const st = document.getElementById('ld-status');
      if (bar) bar.style.width = Math.round(M.sat(frac) * 100) + '%';
      if (st && label) st.textContent = label;
    },
    fail(msg) {
      const st = document.getElementById('ld-status');
      if (st) { st.textContent = msg; st.classList.add('ld-error'); }
    }
  };
})();
