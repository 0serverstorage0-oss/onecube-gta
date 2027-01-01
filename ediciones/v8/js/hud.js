// ONECUBE — interfaz: HUD (dinero, reloj, clima, alerta, minimapa, salud, OneCube, velocímetro, misión, avisos),
// menú de título, pausa con opciones y controles, selectores de hora y clima, mapa grande con destino y modo foto.
(function () {
  'use strict';
  const G = window.G, M = G.M, el = G.el;
  let C, I, Wx, R, root;
  const HUD = G.HUD = { waypoint: null, panel: false };
  const $ = {}, last = {};
  const ICON = {
    dia: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
    tarde: '<path d="M3.5 17h17M7 20.5h10"/><path d="M7.2 17a4.8 4.8 0 0 1 9.6 0"/><path d="M12 5.5v3M4.9 9.6l2 2M19.1 9.6l-2 2"/>',
    noche: '<path d="M19.5 14.2A8 8 0 1 1 9.8 4.5a6.4 6.4 0 0 0 9.7 9.7z"/><path d="M17 4.2v2.6M15.7 5.5h2.6"/>',
    despejado: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
    nublado: '<path d="M7 18.5a4.2 4.2 0 0 1-.4-8.4 5.6 5.6 0 0 1 10.9 1.2A3.7 3.7 0 0 1 17 18.5z"/>',
    lluvia: '<path d="M7 15a4 4 0 0 1-.4-8 5.4 5.4 0 0 1 10.5 1.1A3.5 3.5 0 0 1 17 15z"/><path d="M8.5 18l-1 2.6M12.5 18l-1 2.6M16.5 18l-1 2.6"/>',
    tormenta: '<path d="M7 14.5a4 4 0 0 1-.4-8 5.4 5.4 0 0 1 10.5 1.1A3.5 3.5 0 0 1 17 14.5z"/><path d="M12.8 12.5l-2.6 4.2h3.2l-2.2 4.3"/>',
    niebla: '<path d="M4 7.5h16M6.5 11.5h11M4 15.5h16M8 19.5h8"/>',
    viento: '<path d="M3 8h9a2.5 2.5 0 1 0-2.5-2.5M4 12h14a2.5 2.5 0 1 0-2.5-2.5M3 16h10a2.5 2.5 0 1 1-2.5 2.5"/>',
    nieve: '<path d="M12 2v20M3.4 7l17.2 10M3.4 17 20.6 7M9.5 4 12 6.5 14.5 4M9.5 20l2.5-2.5 2.5 2.5M4 10l3.2-.8L6.4 6M20 10l-3.2-.8.8-3.2M4 14l3.2.8-.8 3.2M20 14l-3.2.8.8 3.2"/>',
    ventisca: '<path d="M3 7h9a2.3 2.3 0 1 0-2.3-2.3M6 11h13a2.3 2.3 0 1 0-2.3-2.3M3 15h6M5 19h3M16 14v7M13 15.7l6 3.6M13 19.3l6-3.6"/>',
    heart: '<path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z"/>',
    helio: '<path d="M12 2.8l2.5 6.7 6.7 2.5-6.7 2.5-2.5 6.7-2.5-6.7L2.8 12l6.7-2.5z"/>',
    radio: '<path d="M4 9h16v10H4zM7 9l8-5"/><circle cx="9" cy="14" r="2.2"/><path d="M14.5 13h3M14.5 16h3"/>'
  };
  const ico = (n) => '<svg class="h-ico" viewBox="0 0 24 24">' + (ICON[n] || '') + '</svg>';
  const key = (k) => '<span class="h-k">' + k + '</span>';
  const snd = (n) => { if (G.Audio) G.Audio.play(n); };
  const money = (n) => Math.round(n).toLocaleString('es-ES');
  // Nombre corto de la tarjeta gráfica (el que da WebGL es larguísimo)
  function gpuShort() {
    const s = String(G.gpuName || 'desconocida');
    const m = s.match(/(NVIDIA GeForce [^(,)]+|GeForce [^(,)]+|AMD Radeon[^(,)]+|Radeon[^(,)]+|Intel[(]R[)][^(,)]+|Intel [^(,)]+|Apple [^(,)]+)/i);
    return (m ? m[1] : s).trim().slice(0, 48);
  }

  // ------------------------------------------------------------------ construcción
  HUD.init = function () {
    C = G.City; I = G.Input; Wx = G.Weather; R = G.Render;
    root = G.$('#hud'); root.innerHTML = ''; root.classList.add('off');
    const tr = el('div', 'h-tr', root);
    $.money = el('div', 'h-money h-shadow', tr);
    $.env = el('div', 'h-env h-glass', tr, '<span class="clock"></span><span class="sep"></span><span class="chip tm"></span>' + key('T') + '<span class="sep"></span><span class="chip wx"></span>' + key('Y'));
    $.env.addEventListener('click', () => {
      if (G.state.mode !== 'play') return;
      HUD.panel = !HUD.panel; $.envp.classList.toggle('on', HUD.panel); snd(HUD.panel ? 'ui_open' : 'ui_close');
      if (HUD.panel) I.unlock(); else I.lock();
    });
    $.clock = $.env.querySelector('.clock'); $.tm = $.env.querySelector('.tm'); $.wx = $.env.querySelector('.wx');
    $.alert = el('div', 'h-alert h-glass', tr, '<span>Alerta</span><span class="segs"><i class="seg"></i><i class="seg"></i><i class="seg"></i><i class="seg"></i></span>');
    $.segs = $.alert.querySelectorAll('.seg');
    const tl = el('div', 'h-tl', root);
    $.mission = el('div', 'h-mission h-glass', tl, '<div class="t"></div><div class="o"></div><div class="x"></div>');
    $.fps = el('div', 'h-fps h-shadow', tl);
    const bl = el('div', 'h-bl', root);
    const mp = el('div', 'h-map', bl);
    $.mini = el('canvas', '', mp); $.mini.width = $.mini.height = 300;
    mp.addEventListener('click', () => { if (G.state.mode === 'play') { snd('ui_open'); G.Main.setMode('map'); } });
    const side = el('div', 'h-side', bl);
    $.loc = el('div', 'h-loc h-shadow', side, '<div class="di"></div><div class="st"></div>');
    $.hp = el('div', 'h-bar hp', side, ico('heart') + '<div class="tr"><div class="fl"></div></div>');
    $.he = el('div', 'h-bar he', side, ico('helio') + '<div class="tr"><div class="fl"></div></div><span class="cnt h-shadow"></span>' + key('Q'));
    $.power = el('div', 'h-power h-shadow', side, '<span>OneCube</span><b></b>');
    const br = el('div', 'h-br', root);
    $.radio = el('div', 'h-radio h-glass', br, ico('radio') + '<div><b></b><span></span></div>');
    $.veh = el('div', 'h-veh h-shadow', br, '<div class="sp"><span>0</span><small>KM/H</small></div><div class="nm"></div>' +
      '<div class="condition"><div class="status"><span>Integridad</span><b></b></div><div class="dm"><i></i></div></div>');
    $.condition = $.veh.querySelector('.condition');
    $.turbo = el('div', 'condition turbo', $.veh, '<div class="status"><span>Turbo</span><b></b></div><div class="dm"><i></i></div>');
    $.lights = el('div', 'headlights', $.veh, key('L') + ' Faros <b></b>');
    $.flight = el('div', 'flight', $.veh, '<strong></strong><div>' + key('Q') + ' Subir · ' + key('E') + ' Bajar</div>');
    $.approach = el('div', 'approach', $.flight);
    const cb = el('div', 'h-cb', root);
    $.toasts = el('div', 'h-toasts', cb);
    $.prompt = el('div', 'h-prompt h-glass', cb);
    $.prompt.addEventListener('click', () => {
      if (G.state.mode !== 'play' || !I.touchMode) return;
      if (G.Player?.prompt) I.touchHit('enter');
      else if (G.Missions?.prompt) I.touchHit('use');
    });
    $.banner = el('div', 'h-banner', root, '<div class="big"></div><div class="sub"></div><div class="line"></div>');
    $.flash = el('div', 'h-flash', root);
    $.envp = el('div', 'envp h-glass', tr);
    envSelectors($.envp, true);
    buildMenus();
    buildTouchUI();
    buildMap();
    G.on('toast', (m, k) => HUD.toast(m, k));
    G.on('mode', onMode);
    G.on('lockLost', () => { if (G.state.mode === 'play' && !HUD.panel) G.Main.setMode('pause'); else if (G.state.mode === 'photo') exitPhoto(); });
    G.on('time', refreshEnv); G.on('weather', refreshEnv);
    G.on('hurt', (n) => { $.flash.className = 'h-flash'; $.flash.animate([{ opacity: Math.min(1, 0.35 + n / 60) }, { opacity: 0 }], { duration: 650, easing: 'ease-out' }); });
    G.on('playerDown', (kind) => HUD.banner(kind === 'busted' ? '<b>Detenido</b>' : 'Fuera de <b>combate</b>', kind === 'busted' ? 'La patrulla te lleva a comisaría' : 'Te recuperas en el hospital', 'bad'));
    G.on('enterVehicle', () => {
      if (!G.Audio) return;
      G.Audio.radio.setOn(true);
      const s = G.Audio.radio.current(); if (s && G.settings.radio !== false) showRadio(s);
    });
    G.on('exitVehicle', () => { if (G.Audio) G.Audio.radio.setOn(false); });
    G.on('playerDown', () => { if (G.Audio) G.Audio.radio.setOn(false); });
    refreshEnv();
    onMode(G.state.mode);
  };

  // Selectores de hora y clima compartidos por el panel rápido y la pausa.
  const envSets = [];
  function envSelectors(parent, quick) {
    el('h3', '', parent, 'Hora del día');
    const r1 = el('div', 'row t3', parent), bt = {}, bw = {};
    for (const t of Wx.TIMES) {
      const b = bt[t.id] = el('button', 'eb', r1, ico(t.id) + '<span>' + t.label + '</span>');
      b.onclick = () => { snd('ui_click'); Wx.setTime(t.id); };
    }
    el('h3', '', parent, 'Clima');
    const r2 = el('div', 'row t4', parent);
    for (const id of Wx.ORDER) {
      const b = bw[id] = el('button', 'eb', r2, ico(id) + '<span>' + Wx.KINDS[id].label + '</span>');
      b.onclick = () => { snd('ui_click'); Wx.setWeather(id); };
    }
    const ft = el('div', 'foot', parent);
    const sw = el('button', 'sw', ft, '<i></i><span>Ciclo día-noche automático</span>');
    sw.onclick = () => { snd('ui_click'); Wx.setFlow(!G.env.timeFlow); };
    if (quick) el('span', '', ft, key('Tab') + ' cerrar');
    envSets.push({ bt: bt, bw: bw, sw: sw });
  }
  function refreshEnv() {
    const tid = Wx.timeId(), wid = G.env.weatherTarget || G.env.weather;
    for (const s of envSets) {
      for (const k in s.bt) s.bt[k].classList.toggle('sel', k === tid);
      for (const k in s.bw) s.bw[k].classList.toggle('sel', k === wid);
      s.sw.classList.toggle('on', !!G.env.timeFlow);
    }
    const t = Wx.TIMES.find((q) => q.id === tid);
    $.tm.innerHTML = ico(tid) + (t ? t.label : '');
    $.wx.innerHTML = ico(wid) + (Wx.KINDS[wid] ? Wx.KINDS[wid].label : '');
  }

  // ------------------------------------------------------------------ menús
  const OPTS = [
    ['sel', 'quality', 'Calidad gráfica', 'Requiere reiniciar el juego', [['auto', 'Automática'], ['bajo', 'Baja'], ['medio', 'Media'], ['alto', 'Alta'], ['ultra', 'Ultra'], ['extremo', 'Extrema']]],
    ['fs', 'fullscreen', 'Pantalla completa', 'También con F11'],
    ['sw', 'drs', 'Resolución dinámica', 'Ajusta la resolución interna para sostener los FPS objetivo'],
    ['sel', 'fpsTarget', 'FPS objetivo', null, [[60, '60'], [75, '75'], [90, '90'], [120, '120'], [144, '144']]],
    ['sw', 'showFps', 'Mostrar FPS'],
    ['rg', 'bloom', 'Bloom', 'Resplandor de los neones y las luces', [0, 2, 0.05]],
    ['sw', 'motionBlur', 'Desenfoque de velocidad'],
    ['sw', 'camShake', 'Sacudida de cámara'],
    ['rg', 'volMaster', 'Volumen general', null, [0, 1, 0.01]],
    ['rg', 'volMusic', 'Música y radio', null, [0, 1, 0.01]],
    ['rg', 'volSfx', 'Efectos', null, [0, 1, 0.01]],
    ['sw', 'radio', 'Radio en los vehículos'],
    ['rg', 'mouseSens', 'Sensibilidad del ratón', null, [0.3, 2.5, 0.05]],
    ['sw', 'invertY', 'Invertir eje vertical']
  ];
  const KEYS = [
    ['A pie'], ['Moverse', 'W A S D'], ['Mirar', 'Ratón'], ['Correr', 'Mayús'], ['Esprintar (mantén la segunda)', 'Mayús Mayús'], ['Caminar', 'Ctrl'], ['Saltar', 'Espacio'], ['Salto solar (en el aire)', 'Espacio'], ['Subir a un vehículo', 'F'], ['Pulso OneCube', 'Q'],
    ['En vehículo'], ['Acelerar / frenar y marcha atrás', 'W S'], ['Dirección', 'A D'], ['Freno de mano', 'Espacio'], ['Turbo (suelta para recargar)', 'Mayús'], ['Bajar', 'F'], ['Claxon (sirena en patrulla)', 'H'], ['Radio', 'R'], ['Mirar atrás', 'B'],
    ['Encender o apagar faros', 'L'],
    ['Aero OneCube'], ['Despegar y ascender', 'Q'], ['Descender y aterrizar', 'E'], ['Freno aéreo', 'Espacio'],
    ['Turbo en vuelo', 'Mayús'], ['Pulso OneCube en el Aero', 'Z'], ['Aceptar encargo en tierra', 'G'],
    ['General'], ['Aceptar encargo / taxi', 'E'], ['Cambiar hora', 'T'], ['Cambiar clima', 'Y'], ['Panel de hora y clima', 'Tab'], ['Cámara', 'C'], ['Mapa y destino', 'M'], ['Modo foto', 'O'], ['Pausa', 'Esc P']
  ];
  let cardFromTitle = false;
  function buildMenus() {
    const body = document.body;
    for (const old of document.querySelectorAll('.menu, .shutter')) old.remove();
    // título
    $.title = el('div', 'menu m-title', body,
      '<div class="col"><svg class="sun" viewBox="0 0 208 140" aria-hidden="true"><use href="#sol"/></svg>' +
      '<h1>ONE<b>CUBE</b></h1><p class="tag">La ciudad que nunca se apaga</p><div class="m-btns"><button class="mb pri" data-a="play">Jugar</button><button class="mb" data-a="options">Opciones</button><button class="mb" data-a="controls">Controles</button></div></div>' +
      '<div class="foot"></div>');
    $.title.querySelector('.foot').innerHTML = '<b>' + String(G.qualityName || '').toUpperCase() + '</b> · ' + gpuShort() + '';
    // pausa / opciones
    $.pause = el('div', 'menu m-pause', body);
    const card = el('div', 'm-card h-glass', $.pause), nav = el('div', 'm-nav', card), bodyEl = el('div', 'm-body', card);
    el('div', 'logo', nav, 'ONE<b>CUBE</b>');
    const navBtn = (a, label, cls) => { const b = el('button', 'mb ' + (cls || ''), nav, label); b.dataset.a = a; return b; };
    $.nResume = navBtn('resume', 'Reanudar', 'pri');
    $.nCity = navBtn('tab:city', 'Hora y clima'); navBtn('tab:options', 'Opciones'); navBtn('tab:controls', 'Controles');
    $.nMap = navBtn('map', 'Mapa'); $.nPhoto = navBtn('photo', 'Modo foto');
    $.nAbandon = navBtn('abandon', 'Abandonar encargo');
    el('div', 'sp', nav);
    $.nRespawn = navBtn('respawn', 'Reaparecer'); $.nQuit = navBtn('title', 'Menú principal');
    const sec = (id, title) => { const s = el('div', 'm-sec', bodyEl); s.dataset.id = id; el('h2', '', s, title); return s; };
    const sCity = sec('city', 'La ciudad');
    $.stats = el('div', 'stats', sCity);
    envSelectors(sCity, false);
    el('p', 'note', sCity, 'También puedes cambiar la hora con ' + key('T') + ', el clima con ' + key('Y') + ' y abrir el panel rápido con ' + key('Tab') + ' sin pausar el juego.');
    const sOpt = sec('options', 'Opciones');
    for (const o of OPTS) {
      const row = el('div', 'opt', sOpt), id = o[1];
      el('label', '', row, o[2] + (o[3] ? '<small>' + o[3] + '</small>' : ''));
      const val = el('div', 'val', row);
      if (o[0] === 'sw') {
        const b = el('button', 'sw' + (G.settings[id] ? ' on' : ''), val, '<i></i>');
        b.onclick = () => { G.settings[id] = !G.settings[id]; b.classList.toggle('on', !!G.settings[id]); applySetting(id); };
      } else if (o[0] === 'fs') {
        const b = el('button', 'sw', val, '<i></i>');
        const sync = () => {
          const on = !!document.fullscreenElement;
          b.classList.toggle('on', on);
          // En pantalla completa, Esc abre la pausa en lugar de salir (se sale con este interruptor o manteniendo Esc)
          try {
            const kb = navigator.keyboard;
            if (kb && kb.lock) { if (on) { const p = kb.lock(['Escape']); if (p && p.catch) p.catch(() => {}); } else if (kb.unlock) kb.unlock(); }
          } catch (e) { /* sin API de bloqueo de teclado */ }
        };
        b.onclick = () => {
          try {
            if (document.fullscreenElement) document.exitFullscreen();
            else { const p = document.documentElement.requestFullscreen({ navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); }
          } catch (e) { /* sin API de pantalla completa */ }
        };
        document.addEventListener('fullscreenchange', sync); sync();
      } else if (o[0] === 'sel') {
        const s = el('select', 'sl', val);
        for (const [v, l] of o[4]) { const op = el('option', '', s, l + (id === 'quality' && v === 'auto' ? ' (' + G.detectPreset(G.gpuName) + ')' : '')); op.value = v; }
        s.value = String(G.settings[id]);
        s.onchange = () => { G.settings[id] = id === 'fpsTarget' ? +s.value : s.value; applySetting(id); };
      } else {
        const out = el('output', '', val), r = el('input', 'rg', val);
        r.setAttribute('aria-label', o[2]); r.type = 'range'; r.min = o[4][0]; r.max = o[4][1]; r.step = o[4][2]; r.value = G.settings[id];
        const show = () => { out.textContent = id === 'mouseSens' ? (+r.value).toFixed(2) + '×' : Math.round(r.value * 100) + '%'; };
        r.oninput = () => { G.settings[id] = +r.value; show(); applySetting(id, true); };
        r.onchange = () => applySetting(id);
        show(); val.insertBefore(r, out);
      }
    }
    $.reload = el('button', 'mb pri', sOpt, 'Aplicar calidad y reiniciar'); $.reload.style.cssText = 'margin-top:1.2em;display:none'; $.reload.onclick = () => location.reload();
    const rs = el('button', 'mb', sOpt, 'Borrar partida guardada'); rs.style.cssText = 'margin-top:1.2em;min-width:0;font-size:0.82em;display:block';
    rs.onclick = () => {
      if (rs.dataset.sure) { if (G.Save) G.Save.reset(); location.reload(); }
      else { rs.dataset.sure = '1'; rs.textContent = '¿Seguro? Pulsa otra vez para borrar'; }
    };
    el('p', 'note', sOpt, 'Calidad activa: <b>' + String(G.qualityName || '').toUpperCase() + '</b> · GPU detectada: ' + gpuShort() + '. Con la resolución dinámica activada el juego usa el margen libre de la GPU para subir la nitidez sin bajar de los FPS objetivo.');
    const sKeys = sec('controls', 'Controles');
    const kg = el('div', 'keys', sKeys);
    for (const k of KEYS) {
      if (k.length === 1) el('h4', '', kg, k[0]);
      else el('div', '', kg, '<span>' + k[0] + '</span><span>' + k[1].split(' ').map(key).join('') + '</span>');
    }
    el('p', 'note', sKeys, 'En celular o tablet, usa el joystick o los botones de dirección en pantalla y arrastra el dedo por la vista 3D para girar la cámara. Si conectas un teclado, la interfaz táctil se oculta automáticamente y vuelve al tocar la pantalla. Con mando, usa el stick izquierdo para moverte, el derecho para mirar y los gatillos para acelerar y frenar.');
    $.secs = bodyEl.querySelectorAll('.m-sec'); $.navs = nav.querySelectorAll('.mb');
    // mapa grande
    $.mapm = el('div', 'menu m-map', body);
    $.big = el('canvas', '', $.mapm);
    el('div', 'bar', $.mapm, '<span><i style="background:#ffb43a"></i>Tú</span><span><i style="background:#ff4fd8"></i>Destino · toca o haz clic para marcar</span><span><i style="background:#55e6ff"></i>Encargos</span><span><i style="background:#ffe08a"></i>Fragmentos</span><span>Rueda · zoom</span><span>' + key('M') + ' cerrar</span><button class="t-map-btn" data-map="clear">Quitar destino</button><button class="t-map-btn pri" data-map="close">Cerrar</button>');
    $.mapm.addEventListener('click', (e) => {
      const b = e.target.closest('[data-map]'); if (!b) return;
      snd('ui_click');
      if (b.dataset.map === 'clear') HUD.setWaypoint(null);
      else if (b.dataset.map === 'close') { G.Main.setMode('play'); I.lock(); }
    });
    $.big.addEventListener('wheel', e => {
      e.preventDefault();
      const r = $.big.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
      const zoom = M.clamp(BIG.zoom * Math.exp(-0.0015 * e.deltaY), 1, 5);
      const width = (MAP.x1 - MAP.x0) / zoom, height = (MAP.z1 - MAP.z0) / zoom;
      BIG.x0 = M.clamp(BIG.x0 + u * (BIG.x1 - BIG.x0 - width), MAP.x0, MAP.x1 - width);
      BIG.z0 = M.clamp(BIG.z0 + v * (BIG.z1 - BIG.z0 - height), MAP.z0, MAP.z1 - height);
      BIG.x1 = BIG.x0 + width; BIG.z1 = BIG.z0 + height; BIG.zoom = zoom;
      drawBig();
    }, { passive: false });
    $.big.addEventListener('mousedown', (e) => {
      if (I.touchMode) return;
      const r = $.big.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
      const x = BIG.x0 + u * (BIG.x1 - BIG.x0), z = BIG.z0 + v * (BIG.z1 - BIG.z0);
      if (e.button === 2) HUD.setWaypoint(null); else HUD.setWaypoint(x, z);
      snd('ui_click');
    });
    $.big.addEventListener('touchstart', (e) => {
      if (!e.touches.length) return;
      e.preventDefault();
      const t = e.touches[0], r = $.big.getBoundingClientRect();
      const u = (t.clientX - r.left) / r.width, v = (t.clientY - r.top) / r.height;
      const x = BIG.x0 + u * (BIG.x1 - BIG.x0), z = BIG.z0 + v * (BIG.z1 - BIG.z0);
      HUD.setWaypoint(x, z);
      snd('ui_click');
    }, { passive: false });
    $.big.addEventListener('contextmenu', (e) => e.preventDefault());
    // modo foto
    $.photo = el('div', 'menu m-photo', body,
      '<div class="bar h-glass"><span>' + key('W') + key('A') + key('S') + key('D') + ' mover</span><span>' + key('Q') + key('E') + ' bajar / subir</span><span>Rueda: zoom</span><span>' + key('T') + ' hora</span><span>' + key('Y') + ' clima</span><span>' + key('H') + ' ocultar</span><span>' + key('Enter') + ' guardar foto</span><span>' + key('O') + ' salir</span></div>' +
      '<div class="t-photo-ui"><div class="t-photo-pad"><button class="t-btn" data-ph="up">▲</button><div class="t-photo-mid"><button class="t-btn" data-ph="left">◀</button><button class="t-btn" data-ph="fwd">↑</button><button class="t-btn" data-ph="right">▶</button></div><div class="t-photo-mid"><button class="t-btn" data-ph="down">▼</button><button class="t-btn" data-ph="back">↓</button></div></div>' +
      '<div class="t-photo-acts"><button class="t-btn pri" data-ph="save">Guardar foto</button><button class="t-btn" data-ph="exit">Salir</button></div></div>');
    const photoHold = { fwd: 0, back: 0, left: 0, right: 0, up: 0, down: 0 };
    const syncPhotoHold = () => {
      I.touch.moveY = photoHold.fwd - photoHold.back;
      I.touch.moveX = photoHold.right - photoHold.left;
      I.touch.ascend = !!photoHold.up;
      I.touch.descend = !!photoHold.down;
    };
    $.photo.querySelectorAll('[data-ph]').forEach((b) => {
      const ph = b.dataset.ph;
      if (ph === 'save' || ph === 'exit') {
        b.addEventListener('click', (e) => { e.stopPropagation(); if (ph === 'save') savePhoto(); else exitPhoto(); });
        return;
      }
      const setHold = (on, e) => { e.preventDefault(); e.stopPropagation(); photoHold[ph] = on ? 1 : 0; b.classList.toggle('act', on); syncPhotoHold(); };
      b.addEventListener('touchstart', (e) => setHold(true, e), { passive: false });
      b.addEventListener('touchend', (e) => setHold(false, e), { passive: false });
      b.addEventListener('touchcancel', (e) => setHold(false, e), { passive: false });
    });
    $.shutter = el('div', 'shutter', body);
    // acciones
    const act = (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a; snd('ui_click');
      if (a === 'play') { $.title.classList.remove('on'); G.Main.startPlay(); I.lock(); welcome(); }
      else if (a === 'options' || a === 'controls') openCard(a, true);
      else if (a === 'resume') closeCard();
      else if (a.startsWith('tab:')) showTab(a.slice(4));
      else if (a === 'map') { G.Main.setMode('map'); }
      else if (a === 'photo') enterPhoto();
      else if (a === 'abandon') { if (G.Missions) G.Missions.abandon(); closeCard(); }
      else if (a === 'respawn') { const P = G.Player; if (P.vehicle) P.exit(true); P.teleport(C.spawn.x, C.spawn.z, C.spawn.yaw); G.Vehicles.placeAero(P.x, P.z, P.yaw); closeCard(); }
      else if (a === 'title') { cardFromTitle = false; $.pause.classList.remove('on'); G.Main.setMode('title'); }
    };
    $.title.addEventListener('click', act); $.pause.addEventListener('click', act);
  }
  function buildTouchUI() {
    const tui = $.touch = el('div', 'touch-ui', root);
    // Barra superior de accesos rápidos
    const top = el('div', 't-top', tui);
    const addTap = (parent, cls, label, action, holdFn) => {
      const b = el('button', 't-btn ' + cls, parent, label);
      b.type = 'button';
      if (holdFn) {
        let tid = null;
        b.addEventListener('touchstart', (e) => {
          e.preventDefault(); e.stopPropagation();
          if (tid === null && e.changedTouches.length) {
            tid = e.changedTouches[0].identifier;
            b.classList.add('act');
            holdFn(true);
            if (action) I.touchHit(action);
          }
        }, { passive: false });
        const end = (e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === tid) {
              e.preventDefault(); e.stopPropagation();
              tid = null; b.classList.remove('act'); holdFn(false); break;
            }
          }
        };
        b.addEventListener('touchend', end, { passive: false });
        b.addEventListener('touchcancel', end, { passive: false });
      } else {
        b.addEventListener('touchstart', (e) => {
          e.preventDefault(); e.stopPropagation();
          b.classList.add('act');
          I.touchHit(action);
        }, { passive: false });
        const up = (e) => { e.preventDefault(); e.stopPropagation(); b.classList.remove('act'); };
        b.addEventListener('touchend', up, { passive: false });
        b.addEventListener('touchcancel', up, { passive: false });
      }
      return b;
    };

    addTap(top, 't-mini', 'Pausa', 'pause');
    addTap(top, 't-mini', 'Mapa', 'map');
    addTap(top, 't-mini', 'Cám', 'cam');
    addTap(top, 't-mini', 'Clima', 'panel');
    addTap(top, 't-mini', 'Foto', 'photo');

    // Zona izquierda: joystick virtual (a pie) y flechas de dirección (vehículo)
    const left = el('div', 't-left', tui);
    const stick = el('div', 't-stick', left, '<div class="t-ring"></div><div class="t-knob"></div>');
    const knob = stick.querySelector('.t-knob');
    let stickId = null;
    const resetStick = () => {
      stickId = null;
      knob.style.transform = '';
      stick.classList.remove('act');
      I.touch.moveX = 0; I.touch.moveY = 0;
    };
    const updateStick = (t) => {
      const r = stick.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const maxR = r.width * 0.38;
      let dx = t.clientX - cx, dy = t.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) { dx = dx / dist * maxR; dy = dy / dist * maxR; }
      knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      const nx = dx / maxR, ny = -dy / maxR;
      const mag = Math.hypot(nx, ny);
      if (mag < 0.12) { I.touch.moveX = 0; I.touch.moveY = 0; }
      else { I.touch.moveX = nx; I.touch.moveY = ny; }
    };
    stick.addEventListener('touchstart', (e) => {
      if (stickId !== null || !e.changedTouches.length) return;
      e.preventDefault(); e.stopPropagation();
      const t = e.changedTouches[0];
      stickId = t.identifier;
      stick.classList.add('act');
      updateStick(t);
    }, { passive: false });
    stick.addEventListener('touchmove', (e) => {
      if (stickId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === stickId) {
          e.preventDefault(); e.stopPropagation();
          updateStick(e.changedTouches[i]); break;
        }
      }
    }, { passive: false });
    const endStick = (e) => {
      if (stickId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === stickId) {
          e.preventDefault(); e.stopPropagation();
          resetStick(); break;
        }
      }
    };
    stick.addEventListener('touchend', endStick, { passive: false });
    stick.addEventListener('touchcancel', endStick, { passive: false });

    const steerPad = el('div', 't-steer-pad', left);
    let steerL = false, steerR = false;
    const syncSteer = () => { I.touch.steer = (steerR ? 1 : 0) - (steerL ? 1 : 0); };
    addTap(steerPad, 't-steer', '◀', null, (on) => { steerL = on; syncSteer(); });
    addTap(steerPad, 't-steer', '▶', null, (on) => { steerR = on; syncSteer(); });

    // Zona derecha: acciones a pie y conducción/vuelo
    const right = el('div', 't-right', tui);
    const ctxRow = el('div', 't-ctx', right);
    $.tUse = addTap(ctxRow, 't-pill t-use', 'Encargo', 'use');
    $.tEnter = addTap(ctxRow, 't-pill t-enter', 'Subir / Bajar', 'enter');

    const footPad = el('div', 't-foot-pad', right);
    addTap(footPad, 't-act t-pulse', 'Pulso', 'pulse');
    addTap(footPad, 't-act t-run', 'Correr', 'sprint', (on) => { I.touch.run = on; });
    addTap(footPad, 't-act pri t-jump', 'Saltar', 'jump', (on) => { I.touch.jumpHeld = on; });

    const carPad = el('div', 't-car-pad', right);
    const carUtil = el('div', 't-car-util', carPad);
    addTap(carUtil, 't-sm', 'Radio', 'radio');
    addTap(carUtil, 't-sm', 'Luces', 'lights');
    addTap(carUtil, 't-sm', 'Claxon', null, (on) => { I.touch.horn = on; });
    addTap(carUtil, 't-sm', 'Pulso', 'pulse');
    const aeroRow = el('div', 't-aero-row', carPad);
    addTap(aeroRow, 't-sm t-aero', '▲ Subir', null, (on) => { I.touch.ascend = on; });
    addTap(aeroRow, 't-sm t-aero', '▼ Bajar', null, (on) => { I.touch.descend = on; });
    const pedals = el('div', 't-pedals', carPad);
    addTap(pedals, 't-act t-hb', 'Freno<br>mano', null, (on) => { I.touch.handbrake = on; });
    addTap(pedals, 't-act t-brake', 'Freno', null, (on) => { I.touch.brake = on ? 1 : 0; });
    addTap(pedals, 't-act t-turbo', 'Turbo', null, (on) => { I.touch.run = on; });
    addTap(pedals, 't-act pri t-gas', 'Acelerar', null, (on) => { I.touch.throttle = on ? 1 : 0; });

    const clearVisualTouch = () => {
      resetStick();
      steerL = steerR = false;
      tui.querySelectorAll('.act').forEach((b) => b.classList.remove('act'));
    };
    G.on('inputMode', (m) => { if (m !== 'touch') clearVisualTouch(); });
    G.on('mode', (m) => { if (m !== 'play') clearVisualTouch(); });
  }
  function applySetting(id, live) {
    if (!live) G.saveSettings();
    if (id.startsWith('vol') || id === 'radio') { if (G.Audio) G.Audio.setVolumes(); }
    if (id === 'quality') $.reload.style.display = (G.settings.quality === 'auto' ? G.detectPreset(G.gpuName) : G.settings.quality) !== G.qualityName ? '' : 'none';
    if (id === 'drs' && !G.settings.drs && R.setScale) R.setScale(G.Q.scale);
  }
  function showTab(id) {
    for (const s of $.secs) s.classList.toggle('on', s.dataset.id === id);
    for (const b of $.navs) b.classList.toggle('sel', b.dataset.a === 'tab:' + id);
    if (id === 'city') {
      const H = G.Helio, Ms = G.Missions;
      $.stats.innerHTML = '<div><b>$' + money(G.state.money) + '</b><span>Dinero</span></div><div><b>' + (H ? H.found + ' / ' + H.total : '—') + '</b><span>Fragmentos de Sol</span></div><div><b>' + (Ms ? Ms.done : 0) + '</b><span>Encargos completados</span></div>';
    }
  }
  function openCard(tab, fromTitle) {
    cardFromTitle = !!fromTitle;
    for (const b of [$.nMap, $.nPhoto, $.nRespawn, $.nQuit, $.nCity]) b.style.display = fromTitle ? 'none' : '';
    $.nAbandon.style.display = !fromTitle && G.Missions && G.Missions.active ? '' : 'none';
    $.nResume.textContent = fromTitle ? 'Volver' : 'Reanudar';
    $.title.classList.toggle('on', false);
    $.pause.classList.add('on');
    showTab(tab || 'city');
    snd('ui_open');
  }
  function closeCard() {
    snd('ui_close');
    $.pause.classList.remove('on');
    if (cardFromTitle) { cardFromTitle = false; $.title.classList.add('on'); }
    else { G.Main.setMode('play'); I.lock(); }
  }
  let modeT = 0;       // instante del último cambio de modo: evita que el mismo Esc que suelta el ratón cierre el menú
  function onMode(m) {
    modeT = performance.now();
    $.title.classList.toggle('on', m === 'title' && !cardFromTitle);
    if (m === 'pause') openCard('city', false); else if (!cardFromTitle) $.pause.classList.remove('on');
    $.mapm.classList.toggle('on', m === 'map');
    $.photo.classList.toggle('on', m === 'photo');
    root.classList.toggle('off', m !== 'play');
    if (m !== 'play') { HUD.panel = false; $.envp.classList.remove('on'); }
    if (m !== 'play' && m !== 'photo') I.unlock();
    if (m === 'map') { Object.assign(BIG, C.bounds, {zoom: 1}); drawBig(); }
  }
  let welcomed = false;
  function welcome() {
    if (welcomed) return; welcomed = true;
    HUD.banner('One<b>Cube</b>', 'La ciudad que nunca se apaga');
    if (I.touchMode) {
      setTimeout(() => HUD.toast('Usa el joystick izquierdo, arrastra para mirar y pulsa los botones táctiles'), 4200);
      setTimeout(() => HUD.toast('Si conectas un teclado, la interfaz móvil se ocultará automáticamente', 'helio'), 8600);
    } else {
      setTimeout(() => HUD.toast('Pulsa ' + key('Tab') + ' para elegir la hora del día y el clima'), 4200);
      setTimeout(() => HUD.toast('Recoge Fragmentos de Sol y libera el Pulso OneCube con ' + key(G.Player.vehicle?.def.canFly ? 'Z' : 'Q'), 'helio'), 8600);
      setTimeout(() => HUD.toast('Para esprintar, pulsa dos veces ' + key('Mayús') + ' y mantén la segunda pulsación'), 13000);
    }
  }
  HUD.showTitle = function () { G.state.mode = 'title'; G.emit('mode', 'title'); };

  // ------------------------------------------------------------------ modo foto
  function enterPhoto() {
    const f = G.Main.free, cam = R.camera, d = cam.getWorldDirection(new window.THREE.Vector3());
    f.x = cam.position.x; f.y = cam.position.y; f.z = cam.position.z; f.yaw = Math.atan2(d.x, d.z); f.pitch = Math.asin(M.clamp(d.y, -1, 1)); f.fov = cam.fov;
    cardFromTitle = false; $.pause.classList.remove('on'); $.photo.classList.remove('clean');
    G.Main.setMode('photo'); I.lock();
  }
  function exitPhoto() { G.Main.setMode('play'); I.lock(); }
  function savePhoto() {
    $.shutter.classList.remove('go'); void $.shutter.offsetWidth; $.shutter.classList.add('go'); snd('photo');
    R.screenshot((blob) => {
      if (!blob) return;
      const a = document.createElement('a'), d = new Date(), p = (n) => String(n).padStart(2, '0');
      a.href = URL.createObjectURL(blob);
      a.download = 'onecube-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '.png';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
  }

  // ------------------------------------------------------------------ avisos
  HUD.toast = function (msg, kind) {
    if (!$.toasts) return;
    const t = el('div', 'h-toast h-glass ' + (kind || ''), $.toasts, msg);
    setTimeout(() => t.remove(), 3700);
    while ($.toasts.children.length > 4) $.toasts.firstChild.remove();
  };
  let bannerT = 0;
  HUD.banner = function (big, sub, kind) {
    if (!$.banner) return;
    $.banner.className = 'h-banner ' + (kind || '');
    $.banner.querySelector('.big').innerHTML = big; $.banner.querySelector('.sub').innerHTML = sub || '';
    void $.banner.offsetWidth; $.banner.classList.add('on'); bannerT = 4.4;
  };
  HUD.pulseFlash = function () { $.flash.className = 'h-flash helio'; $.flash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' }); };
  let radioT = 0;
  function showRadio(s) {
    $.radio.querySelector('b').textContent = s ? s.name : 'Radio apagada'; $.radio.querySelector('span').textContent = s ? s.genre : '';
    $.radio.classList.add('on'); radioT = 3.2;
  }
  let wpMarker = null;
  HUD.setWaypoint = function (x, z) {
    if (x === null || x === undefined) { HUD.waypoint = null; if (wpMarker) { wpMarker.remove(); wpMarker = null; } return; }
    HUD.waypoint = { x: x, z: z };
    if (G.FX && G.FX.marker) { if (!wpMarker) wpMarker = G.FX.marker(x, z, 3.5, 0xff4fd8); else wpMarker.set(x, z); }
  };

  // ------------------------------------------------------------------ mapa
  const MAP = { cv: null }, BIG = { zoom: 1 };
  const BCOL = { normal: '#302f4f', plaza: '#285f75', torre: '#b12b94', parque: '#2f6d41', gasolinera: '#8a5a2c', parking: '#3d4049', obra: '#6f5f30', policia: '#35558c', hospital: '#8c3540', pantallas: '#4a4a66' };
  function buildMap() {
    Object.assign(MAP, C.bounds);
    Object.assign(BIG, C.bounds);
    const w = MAP.x1 - MAP.x0, h = MAP.z1 - MAP.z0, cv = MAP.cv = document.createElement('canvas');
    cv.width = w / 2; cv.height = h / 2;
    const c = cv.getContext('2d'), st = 6;
    c.scale(0.5, 0.5);
    c.fillStyle = '#0c2532'; c.fillRect(0, 0, w, h);
    for (let z = MAP.z0; z < MAP.z1; z += st) for (let x = MAP.x0; x < MAP.x1; x += st) {
      const gy = C.groundY(x + 3, z + 3);
      if (gy < C.SEA) continue;
      const d = C.districtAt(x + 3, z + 3);
      if (x > C.X1 || z < C.Z0 || z > C.QUAY_Z) {
        const hill = M.sat(gy / 170), shade = M.clamp((C.groundY(x + 9, z + 9) - gy) * 3, -18, 21);
        const lift = Math.round(42 * hill + shade);
        c.fillStyle = gy < C.SEA + 0.5 ? '#877a55' : 'rgb(' + (44 + lift) + ',' + (72 + lift) + ',' + (56 + lift) + ')';
      } else c.fillStyle = d === 'playa' ? '#b9a676' : d === 'muelle' ? '#5a4f44' : '#171932';
      c.fillRect(x - MAP.x0, z - MAP.z0, st + 0.6, st + 0.6);
    }
    for (const b of C.blocks) {
      c.fillStyle = b.district === 'lomas' && b.kind === 'normal' ? '#3f584a' : BCOL[b.kind] || BCOL.normal;
      c.fillRect(b.x0 - MAP.x0, b.z0 - MAP.z0, b.x1 - b.x0, b.z1 - b.z0);
    }
    for (const s of C.segs) {
      c.fillStyle = s.av ? '#4f9bb3' : '#596584';
      if (s.ns) c.fillRect(s.c - s.half - MAP.x0, s.a0 - MAP.z0, s.half * 2, s.a1 - s.a0); else c.fillRect(s.a0 - MAP.x0, s.c - s.half - MAP.z0, s.a1 - s.a0, s.half * 2);
    }
    c.fillStyle = '#626a78';
    for (const x of C.portExits || []) {
      c.fillRect(x - MAP.x0 - 5.5, C.Z1 - MAP.z0, 11, C.QUAY_Z - C.Z1 - 9);
    }
    for (const it of C.inters) c.fillRect(it.x - it.hw - MAP.x0, it.z - it.hd - MAP.z0, it.hw * 2, it.hd * 2);
    c.strokeStyle = 'rgba(255,214,120,0.55)'; c.lineWidth = 1.2; c.setLineDash([7, 9]);
    for (const s of C.segs) { if (!s.av) continue; c.beginPath(); if (s.ns) { c.moveTo(s.c - MAP.x0, s.a0 - MAP.z0); c.lineTo(s.c - MAP.x0, s.a1 - MAP.z0); } else { c.moveTo(s.a0 - MAP.x0, s.c - MAP.z0); c.lineTo(s.a1 - MAP.x0, s.c - MAP.z0); } c.stroke(); }
    c.setLineDash([]);
    c.lineJoin = c.lineCap = 'round';
    for (const road of G.Campo.roads) if (road.urban) {
      c.beginPath();
      for (const p of road.points) c.lineTo(p.x - MAP.x0, p.z - MAP.z0);
      c.lineWidth = road.width + 48; c.strokeStyle = '#394656'; c.stroke();
    }
    for (const lot of G.Periferia.lots) {
      c.save(); c.translate(lot.x - MAP.x0, lot.z - MAP.z0); c.rotate(-lot.yaw);
      c.fillStyle = '#737664'; c.fillRect(-lot.w * 0.5, -lot.h * 0.5, lot.w, lot.h);
      c.restore();
    }
    for (const road of G.Campo.roads.concat(G.Periferia.roads)) {
      c.beginPath();
      for (const p of road.points) c.lineTo(p.x - MAP.x0, p.z - MAP.z0);
      c.lineWidth = road.width + 5; c.strokeStyle = '#28342e'; c.stroke();
      c.lineWidth = road.width; c.strokeStyle = road.dirt ? '#b39b74' : road.width >= 18 ? '#d8b16d' : '#abb5ab'; c.stroke();
      if (road.width >= 18) { c.lineWidth = road.width * 0.5; c.strokeStyle = '#716550'; c.stroke(); }
    }
  }
  function blips(fn) {
    const Ms = G.Missions, H = G.Helio, Po = G.Police;
    if (H && H.blips) for (const b of H.blips) fn(b.x, b.z, '#ffe08a', 2.6, 0);
    if (Ms && Ms.blips) for (const b of Ms.blips) fn(b.x, b.z, b.color || '#55e6ff', b.big ? 6 : 4.2, b.big ? 2 : 1);
    if (Po && Po.units) for (const u of Po.units) if (!u.dead) fn(u.x, u.z, (G.state.time * 3 | 0) % 2 ? '#ff4a3d' : '#4d94ff', 4, 0);
    if (HUD.waypoint) fn(HUD.waypoint.x, HUD.waypoint.z, '#ff4fd8', 5.5, 2);
  }
  function heliport(c, x, y, r) {
    c.save(); c.translate(x, y);
    c.fillStyle = '#081525'; c.strokeStyle = '#57fbff'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(0, 0, r, 0, M.TAU); c.fill(); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#bcffff'; c.font = 'bold ' + Math.round(1.35 * r) + 'px sans-serif'; c.fillText('H', 0, 1);
    c.restore();
  }
  function drawMini() {
    const P = G.Player, cv = $.mini, c = cv.getContext('2d'), S = cv.width, h = S / 2;
    if (!P || !MAP.cv) return;
    const camYaw = P.cam.yaw, sp = P.state === 'car' ? Math.abs(P.speed) : 0;
    last.zoom = M.damp(last.zoom || 1.25, M.lerp(1.3, 0.62, M.sat(sp / 40)), 2.5, 0.016);
    const k = last.zoom, phi = camYaw + Math.PI, cph = Math.cos(phi), sph = Math.sin(phi);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0c2532'; c.fillRect(0, 0, S, S);
    c.translate(h, h); c.rotate(phi); c.scale(k, k);
    c.drawImage(MAP.cv, -(P.x - MAP.x0), -(P.z - MAP.z0), MAP.x1 - MAP.x0, MAP.z1 - MAP.z0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    blips((x, z, col, r, clampEdge) => {
      const dx = (x - P.x) * k, dz = (z - P.z) * k;
      let sx = dx * cph - dz * sph, sy = dx * sph + dz * cph;
      const d = Math.hypot(sx, sy), lim = h - 12;
      if (d > lim) { if (!clampEdge) return; sx *= lim / d; sy *= lim / d; }
      c.beginPath(); c.arc(h + sx, h + sy, r * (d > lim ? 0.8 : 1), 0, 7); c.fillStyle = col; c.fill();
      if (clampEdge === 2) { c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke(); }
    });
    const pad = G.Torre?.pad;
    if (pad && P.vehicle?.def.canFly) {
      const dx = (pad.x - P.x) * k, dz = (pad.z - P.z) * k;
      if (Math.hypot(dx, dz) < h - 13) heliport(c, h + dx * cph - dz * sph, h + dx * sph + dz * cph, 10);
    }
    // norte
    const nx = -sph * (h - 13) * -1, ny = -cph * (h - 13);
    c.font = '700 17px Bahnschrift, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(0,0,0,0.6)'; c.beginPath(); c.arc(h + nx, h + ny, 11, 0, 7); c.fill();
    c.fillStyle = '#ffb43a'; c.fillText('N', h + nx, h + ny + 1);
    // jugador
    c.translate(h, h); c.rotate(-(P.yaw - camYaw));
    c.beginPath(); c.moveTo(0, -11); c.lineTo(7.5, 8); c.lineTo(0, 4); c.lineTo(-7.5, 8); c.closePath();
    c.fillStyle = '#ffb43a'; c.strokeStyle = '#1a1206'; c.lineWidth = 2; c.fill(); c.stroke();
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  function drawBig() {
    const cv = $.big, P = G.Player; if (!MAP.cv) return;
    const bw = BIG.x1 - BIG.x0, bh = BIG.z1 - BIG.z0, sc = Math.min(window.innerWidth * 0.94 / bw, window.innerHeight * 0.82 / bh);
    const W2 = Math.round(bw * sc), H2 = Math.round(bh * sc);
    if (cv.width !== W2 || cv.height !== H2) { cv.width = W2; cv.height = H2; }
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingQuality = 'high';
    c.drawImage(MAP.cv, (BIG.x0 - MAP.x0) / 2, (BIG.z0 - MAP.z0) / 2, bw / 2, bh / 2, 0, 0, W2, H2);
    const mx = (x) => (x - BIG.x0) * sc, mz = (z) => (z - BIG.z0) * sc;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    // distritos
    const acc = {};
    for (const b of C.blocks) { const a = acc[b.district] || (acc[b.district] = { x: 0, z: 0, n: 0 }); a.x += b.cx; a.z += b.cz; a.n++; }
    c.font = '300 ' + Math.max(13, sc * 30) + 'px Bahnschrift, sans-serif';
    if (sc > 0.30) for (const id in acc) { const a = acc[id], d = C.DISTRICTS[id]; if (!d) continue; c.fillStyle = 'rgba(255,255,255,0.34)'; c.fillText(d.name.toUpperCase(), mx(a.x / a.n), mz(a.z / a.n)); }
    else { c.fillStyle = '#e4e9ed'; c.fillText('ONECUBE', mx(0), mz(C.Z1 + 160)); }
    c.font = '600 ' + M.clamp(sc * 34, 11, 15) + 'px Bahnschrift, sans-serif';
    for (const place of G.Campo.places) {
      const x = mx(place.x), z = mz(place.z);
      c.fillStyle = place.kind === 'lake' ? '#8be4ef' : '#ffe2a3';
      c.beginPath(); c.arc(x, z, 3, 0, 7); c.fill();
      c.strokeStyle = '#14252b'; c.lineWidth = 3; c.strokeText(place.name, x, z - 12); c.fillText(place.name, x, z - 12);
    }
    c.font = '600 ' + Math.max(10, sc * 13) + 'px Bahnschrift, sans-serif';
    if (sc > 0.30) C.landmarks.forEach((l, k) => {
      if (l.id === 'torre' && G.Torre?.ready || l.comercial && sc < 1) return;
      const lx = mx(l.x), ly = mz(l.z), oy = k % 2 ? 13 : -12;
      c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(lx, ly, 3, 0, 7); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.7)'; c.fillText(l.name, lx + 1, ly + oy + 1); c.fillStyle = '#ffe9bd'; c.fillText(l.name, lx, ly + oy);
    });
    for (const b of C.blocks) {
      const t = b.kind === 'hospital' ? 'H' : (b.kind === 'policia' ? 'P' : (b.kind === 'gasolinera' ? 'G' : ''));
      if (t) { c.fillStyle = '#fff'; c.font = '700 ' + Math.max(11, sc * 34) + 'px Bahnschrift, sans-serif'; c.fillText(t, mx(b.cx), mz(b.cz)); }
    }
    blips((x, z, col, r, ring) => { c.beginPath(); c.arc(mx(x), mz(z), r * (ring === 2 || sc > 0.3 ? 1.15 : 0.72), 0, 7); c.fillStyle = col; c.fill(); if (ring) { c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke(); } });
    const pad = G.Torre?.pad;
    if (pad) {
      const x = mx(pad.x), y = mz(pad.z);
      heliport(c, x, y, sc > 0.3 ? 8 : 5.5);
      if (sc > 0.3) {
        const label = 'Torre Capibara · ' + Math.round(pad.y) + ' m';
        c.font = 'bold 12px Bahnschrift, sans-serif';
        c.strokeStyle = '#0b0b23'; c.lineWidth = 3; c.strokeText(label, x, y - 19);
        c.fillStyle = '#adfbff'; c.fillText(label, x, y - 19);
      }
    }
    if (P) {
      c.translate(mx(P.x), mz(P.z)); c.rotate(Math.PI - P.yaw);
      c.beginPath(); c.moveTo(0, -13); c.lineTo(9, 9); c.lineTo(0, 4); c.lineTo(-9, 9); c.closePath();
      c.fillStyle = '#ffb43a'; c.strokeStyle = '#1a1206'; c.lineWidth = 2.5; c.fill(); c.stroke();
      c.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  // ------------------------------------------------------------------ actualización por fotograma
  const set = (k, v, fn) => { if (last[k] !== v) { last[k] = v; fn(v); } };
  let slow = 0, districtT = 0;
  HUD.update = function (dt) {
    if (!root) return;
    const st = G.state, mode = st.mode, P = G.Player;
    // teclas globales
    if (mode === 'play') {
      if (I.pause) G.Main.setMode('pause');
      else if (I.map) { snd('ui_open'); G.Main.setMode('map'); }
      else if (I.photo) enterPhoto();
      if (I.panel) { HUD.panel = !HUD.panel; $.envp.classList.toggle('on', HUD.panel); snd(HUD.panel ? 'ui_open' : 'ui_close'); if (HUD.panel) I.unlock(); else I.lock(); }
      if (I.timeNext) { Wx.nextTime(); snd('ui_click'); }
      if (I.weatherNext) { Wx.nextWeather(); snd('ui_click'); }
      if (I.radio && P && P.state === 'car' && G.Audio) showRadio(G.Audio.radio.next());
    } else if (mode === 'pause') { if (I.pause && performance.now() - modeT > 350) closeCard(); }
    else if (mode === 'title') { if (cardFromTitle && I.pause) closeCard(); }
    else if (mode === 'map') { if (I.map || I.pause) { snd('ui_close'); G.Main.setMode('play'); I.lock(); } else drawBig(); }
    else if (mode === 'photo') {
      if (I.photo || I.pause) exitPhoto();
      if (I.hit('Enter')) savePhoto();
      if (I.hit('KeyH')) $.photo.classList.toggle('clean');
      if (I.timeNext) Wx.nextTime(); if (I.weatherNext) Wx.nextWeather();
    }
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $.banner.classList.remove('on'); }
    if (radioT > 0) { radioT -= dt; if (radioT <= 0) $.radio.classList.remove('on'); }
    if (mode !== 'play' || !P) return;

    drawMini();
    set('money', Math.round(st.money), (v) => {
      const up = last.moneyPrev !== undefined && v > last.moneyPrev;
      $.money.innerHTML = '<small>$</small>' + money(v);
      if (last.moneyPrev !== undefined) { $.money.classList.remove('gain', 'loss'); void $.money.offsetWidth; $.money.classList.add(up ? 'gain' : 'loss'); }
      last.moneyPrev = v;
    });
    set('clock', Wx.clock(), (v) => { $.clock.textContent = v; });
    set('hp', Math.round(P.health), (v) => { $.hp.querySelector('.fl').style.transform = 'scaleX(' + M.sat(v / 100) + ')'; $.hp.classList.toggle('low', v < 30); });
    const H = G.Helio;
    if (H) {
      set('he', Math.round(H.energy), (v) => { $.he.querySelector('.fl').style.transform = 'scaleX(' + M.sat(v / H.max) + ')'; });
      set('heR', H.energy >= H.cost, (v) => $.he.classList.toggle('ready', v));
      set('heC', H.found, (v) => { $.he.querySelector('.cnt').textContent = v + '/' + H.total; });
      set('energy', Math.ceil(H.energy), v => { $.power.querySelector('b').textContent = v + ' / ' + H.max; });
      set('effort', P.running ? (P.sprint ? 'Esprint' : 'Carrera') : H.recovering ? 'Recargando' : 'OneCube',
        v => { $.power.querySelector('span').textContent = v; });
    }
    const Po = G.Police, lv = Po ? Po.level : 0;
    set('alert', lv, (v) => { $.alert.classList.toggle('on', v > 0); $.segs.forEach((s, i) => s.classList.toggle('on', i < v)); });
    if (Po) { set('alF', lv > 0 && Po.seen, (v) => $.alert.classList.toggle('flash', v)); set('alC', lv > 0 && !Po.seen, (v) => $.alert.classList.toggle('cool', v)); }
    const inCar = P.state === 'car' && P.vehicle;
    set('pulseKey', inCar && P.vehicle.def.canFly ? 'Z' : 'Q', k => { $.he.querySelector('.h-k').textContent = k; });
    set('inCarBody', !!inCar, (v) => document.body.classList.toggle('is-car', v));
    set('isAeroBody', !!(inCar && P.vehicle.def.canFly), (v) => document.body.classList.toggle('is-aero', v));
    set('tEnterNear', !!P.near, (v) => { if ($.tEnter) $.tEnter.classList.toggle('near', v); });
    set('tUseNear', !!(Ms && Ms.prompt), (v) => { if ($.tUse) $.tUse.classList.toggle('show', v); });
    set('veh', !!inCar, (v) => $.veh.classList.toggle('on', v));
    if (inCar) {
      set('sp', Math.round(Math.abs(P.vehicle.speed) * 3.6), (v) => { $.veh.querySelector('.sp span').textContent = v; });
      set('vn', P.vehicle.def.label, (v) => { $.veh.querySelector('.nm').textContent = v; });
      const v = P.vehicle;
      set('lights', v.lights && v.hp > 0, on => {
        $.lights.querySelector('b').textContent = on ? 'encendidos' : 'apagados';
        $.lights.classList.toggle('lit', on);
      });
      set('air', !!v.def.canFly, on => { $.flight.hidden = !on; });
      if (v.def.canFly) set('alt', v.flying ? Math.round(v.altitude) : -1, h => {
        $.flight.querySelector('strong').textContent = h < 0 ? 'En tierra' : 'Altura · ' + h + ' m';
      });
      const pad = G.Torre?.pad;
      if (v.def.canFly && pad) {
        const range = Math.hypot(v.x - pad.x, v.z - pad.z), height = pad.y - v.y;
        const near = v.flying && range < 180 && v.y > 30;
        const guide = height > 1 ? 'Sube ' + Math.ceil(height) + ' m' : range < 2 ? 'Aterriza con E' : 'A ' + Math.ceil(range) + ' m';
        set('approach', near ? 'Torre Capibara · ' + guide : '', text => { $.approach.textContent = text; });
      }
      if (H) {
        set('turbo', Math.round(100 * H.turbo), n => {
          $.turbo.querySelector('b').textContent = n + '%';
          $.turbo.querySelector('i').style.transform = 'scaleX(' + n / 100 + ')';
        });
        set('cool', H.turboLocked ? 'Recarga' : H.releaseTurbo ? 'Suelta Mayús' : 'Turbo', text => {
          $.turbo.querySelector('span').textContent = text;
          $.turbo.classList.toggle('cool', text !== 'Turbo');
        });
      }
      set('dm', Math.ceil(M.clamp(P.vehicle.hp, 0, 100)), (v) => {
        $.condition.querySelector('b').textContent = v + '%';
        $.condition.querySelector('.dm i').style.transform = 'scaleX(' + v / 100 + ')';
        $.condition.classList.toggle('warn', v < 65);
        $.condition.classList.toggle('low', v < 35);
      });
    }
    const Ms = G.Missions, mh = Ms && Ms.hud, mp = Ms && Ms.prompt;
    set('prompt', P.prompt ? (P.promptKey === '' ? '' : 'F') + '|' + P.prompt : (mp ? mp.key + '|' + mp.text : ''), (v) => {
      $.prompt.classList.toggle('on', !!v);
      if (v) { const k = v.indexOf('|'); $.prompt.innerHTML = (k > 0 ? key(v.slice(0, k)) : '') + '<span>' + v.slice(k + 1) + '</span>'; }
    });
    set('mis', mh ? mh.title + '|' + mh.objective + '|' + mh.extra : '', (v) => {
      $.mission.classList.toggle('on', !!v);
      if (mh) { $.mission.querySelector('.t').textContent = mh.title; $.mission.querySelector('.o').innerHTML = mh.objective; $.mission.querySelector('.x').innerHTML = mh.extra || ''; }
    });
    slow -= dt;
    if (slow <= 0) {
      slow = 0.25;
      const did = C.districtAt(P.x, P.z), d = C.DISTRICTS[did];
      set('street', C.streetAt(P.x, P.z) || (d ? d.sub : ''), (v) => { $.loc.querySelector('.st').textContent = v; });
      set('district', did, () => {
        $.loc.querySelector('.di').textContent = d ? d.name : '';
        if (d && districtT <= 0 && bannerT <= 0 && last.districtSeen) { HUD.banner(d.name, d.sub); districtT = 14; }
        last.districtSeen = true;
      });
      if (G.settings.showFps) {
        const s = R.stats;
        $.fps.textContent = Math.round(s.fps) + ' FPS · ' + s.ms.toFixed(1) + ' ms · ' + Math.round(R.scale * 100) + '% · ' + G.qualityName;
      } else if ($.fps.textContent) $.fps.textContent = '';
    }
    if (districtT > 0) districtT -= dt;
  };
})();
