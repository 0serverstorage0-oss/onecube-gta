// ONECUBE — arranque, bucle principal, cámara de presentación y utilidades de prueba.
(function () {
  'use strict';
  const G = window.G, THREE = window.THREE, M = G.M, uni = G.uni;
  const Main = G.Main = { ready: false, errors: 0 };
  let R, scene, camera;
  const has = (mod, fn) => G[mod] && typeof G[mod][fn] === 'function';
  const call = (mod, fn, a, b, c) => (has(mod, fn) ? G[mod][fn](a, b, c) : undefined);

  // Estima la frecuencia del monitor con unos pocos fotogramas vacíos, para no perseguir más FPS de los que puede mostrar.
  function measureRefresh() {
    return new Promise((res) => {
      const ts = []; let done = false;
      const fin = () => {
        if (done) return; done = true;
        if (ts.length < 8) { res(0); return; }
        const d = []; for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
        d.sort((a, b) => a - b);
        const med = d[d.length >> 1];
        let hz = med > 0 ? 1000 / med : 0;
        for (const c of [60, 72, 75, 90, 100, 120, 144, 165, 180, 240, 360]) if (Math.abs(hz - c) / c < 0.045) hz = c;
        res(hz > 20 && hz < 400 ? hz : 0);
      };
      const tick = (t) => { if (done) return; ts.push(t); if (ts.length >= 28) fin(); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      setTimeout(fin, 700);
    });
  }

  // ------------------------------------------------------------------ arranque
  Main.boot = async function () {
    R = G.Render;
    const L = G.Loader, canvas = G.$('#game');
    const step = async (frac, label) => { L.set(frac, label); await G.yield(); };
    G.refreshHz = await measureRefresh();
    document.addEventListener('visibilitychange', () => { if (R.drsHold) R.drsHold(3); });
    await step(0.02, 'Iniciando el motor gráfico…');
    R.init(canvas); scene = R.scene; camera = R.camera;
    await step(0.05, 'Pintando texturas…');
    await G.Tex.build((p) => L.set(0.05 + 0.25 * p));
    G.Shaders.init();
    const avatar = call('Avatar', 'init', scene);
    const aero = call('AeroModel', 'load');
    const flota = call('Flota', 'load');
    const habitantes = call('Habitantes', 'load', scene);
    call('Torre', 'preload');
    call('Edificios', 'preload', scene);
    G.Sky.init(scene);
    await step(0.31, 'Levantando edificios…');
    await G.CityBuild.run((p) => L.set(0.31 + 0.2 * p));
    await step(0.51, 'Trazando calles y mobiliario…');
    await G.CityStreet.run((p) => L.set(0.51 + 0.12 * p));
    await step(0.63, 'Costa, puerto y colinas…');
    await G.CitySpecial.run(scene, (p) => L.set(0.63 + 0.09 * p));
    G.Periferia.build();
    call('Aerovia', 'init', scene);
    call('Hologramas', 'init', scene);
    await step(0.73, 'Encendiendo la ciudad…');
    Main.worldStats = G.World.finalize(scene);

    await step(0.78, 'Poblando las calles…');
    call('Weather', 'init', scene);
    call('Input', 'init', canvas);
    call('Chars', 'init', scene);
    await Promise.all([aero, flota, habitantes]);
    call('CarModels', 'init');
    call('Vehicles', 'init', scene);
    await step(0.82, 'Preparando a la capibara…');
    await avatar;
    call('Player', 'init', scene);
    await step(0.84, 'Arrancando motores…');
    call('Traffic', 'init', scene);
    call('NPC', 'init', scene);
    call('FX', 'init', scene);
    call('Police', 'init', scene);
    call('Helio', 'init', scene);
    call('Missions', 'init', scene);
    call('Audio', 'init');
    call('HUD', 'init');

    // parámetros de prueba por URL
    const up = G.urlParams;
    if (up.get('time')) call('Weather', 'setTime', isNaN(parseFloat(up.get('time'))) ? up.get('time') : parseFloat(up.get('time')), true);
    if (up.get('weather')) call('Weather', 'setWeather', up.get('weather'), true);

    await step(0.9, 'Compilando sombreadores…');
    G.state.mode = 'title';
    Main.frame(1 / 60);
    R.warmup();
    for (let i = 0; i < 4; i++) { Main.frame(1 / 60); await G.yield(); }
    await step(1.0, 'Listo');
    Main.ready = true;
    const ld = G.$('#loading');
    if (ld) { ld.classList.add('hide'); setTimeout(() => { ld.style.display = 'none'; }, 1400); }
    if (has('HUD', 'showTitle') && !up.get('play')) G.HUD.showTitle();
    else Main.startPlay();
    let last = performance.now();
    const loop = (now) => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0.0005, (now - last) / 1000)); last = now;
      if (Main.manual) return;
      try { Main.frame(dt); Main.errors = 0; }
      catch (e) { if (Main.errors++ < 3) console.error(e); if (Main.errors === 3) call('HUD', 'toast', 'Error interno: ' + (e && e.message)); }
    };
    requestAnimationFrame(loop);
  };

  Main.startPlay = function () {
    G.state.mode = 'play';
    call('Audio', 'unlock');
    G.emit('mode', 'play');
  };
  Main.setMode = function (m) {
    if (G.state.mode === m) return;
    G.state.mode = m;
    G.emit('mode', m);
  };

  // ------------------------------------------------------------------ cámara de presentación (título) y cámara libre (foto / pruebas)
  const dir = { shots: null, i: 0, t: 0 };
  function makeShots() {
    const C = G.City, s = [];
    const lm = {}; for (const l of C.landmarks) lm[l.id] = l;
    const add = (cx, cy, cz, rad, h, a0, sweep, dur, fov) => s.push({ cx, cy, cz, rad, h, a0, sweep, dur, fov: fov || 50 });
    if (lm.torre) add(lm.torre.x, 91, lm.torre.z, 171, 108, -1.85, 0.55, 16, 69);
    if (lm.plaza) add(lm.plaza.x, 18, lm.plaza.z, 78, 9, 0.6, 0.5, 15, 46);
    if (lm.muelle) add(lm.muelle.x, 20, lm.muelle.z, 92, 7, 1.2, -0.45, 14, 50);
    add(C.xs[2], 9, C.zs[4], 46, 5.5, 2.4, 0.5, 13, 58);
    if (lm.puerto) add(lm.puerto.x, 26, lm.puerto.z, 130, 16, 2.8, 0.4, 13, 50);
    if (lm.rotulo) add(C.xs[6], 40, C.Z0 - 60, 260, 96, Math.PI, 0.3, 14, 40);
    return s;
  }
  Main.titleCam = function (dt) {
    if (!dir.shots) dir.shots = makeShots();
    const sh = dir.shots[dir.i % dir.shots.length];
    dir.t += dt;
    const u = dir.t / sh.dur, a = sh.a0 + sh.sweep * u;
    camera.position.set(sh.cx + Math.sin(a) * sh.rad, sh.h + 3 * Math.sin(u * 2.2), sh.cz + Math.cos(a) * sh.rad);
    camera.lookAt(sh.cx, sh.cy, sh.cz);
    // La primera órbita deja sitio para el título a la izquierda.
    if (dir.i === 0 && G.Torre?.ready) camera.rotateY(Math.min(0.32, camera.aspect * 0.17));
    if (camera.fov !== sh.fov) { camera.fov = sh.fov; camera.updateProjectionMatrix(); }
    R.post.fade = Math.max(M.smooth(0.9, 0, dir.t), M.smooth(sh.dur - 0.9, sh.dur, dir.t));
    if (dir.t >= sh.dur) { dir.t = 0; dir.i++; }
  };

  const free = Main.free = { x: 0, y: 30, z: 80, yaw: Math.PI, pitch: -0.2, fov: 58, on: false };
  Main.applyFree = function () {
    camera.position.set(free.x, free.y, free.z);
    camera.rotation.set(free.pitch, free.yaw + Math.PI, 0, 'YXZ');
    if (camera.fov !== free.fov) { camera.fov = free.fov; camera.updateProjectionMatrix(); }
  };
  // Cámara libre controlada por teclado/ratón (modo foto). Devuelve true si se movió.
  Main.updateFree = function (dt) {
    const I = G.Input;
    if (I) {
      const sp = (I.down('ShiftLeft') ? 60 : 14) * (I.down('ControlLeft') ? 0.25 : 1);
      const fw = (I.down('KeyW') ? 1 : 0) - (I.down('KeyS') ? 1 : 0) + (I.touchMode ? I.touch.moveY : 0);
      const rt = (I.down('KeyD') ? 1 : 0) - (I.down('KeyA') ? 1 : 0) + (I.touchMode ? I.touch.moveX : 0);
      const up = (I.down('KeyE') ? 1 : 0) - (I.down('KeyQ') ? 1 : 0) + (I.touchMode ? ((I.touch.ascend ? 1 : 0) - (I.touch.descend ? 1 : 0)) : 0);
      free.yaw -= I.mouseDX * 0.0022 + I.touchDX * 0.0045;
      free.pitch = M.clamp(free.pitch - I.mouseDY * 0.0022 - I.touchDY * 0.0045, -Math.PI / 2, Math.PI / 2);
      const cp = Math.cos(free.pitch);
      free.x += (Math.sin(free.yaw) * cp * fw - Math.cos(free.yaw) * rt) * sp * dt;
      free.z += (Math.cos(free.yaw) * cp * fw + Math.sin(free.yaw) * rt) * sp * dt;
      free.y = Math.max(0.4, free.y + (Math.sin(free.pitch) * fw + up) * sp * dt);
      free.fov = M.clamp(free.fov - I.wheel * 0.02, 18, 95);
    }
    Main.applyFree();
  };

  // Estado del oyente para el audio (posición de cámara, entorno y sirenas)
  const aud = { x: 0, y: 0, z: 0, yaw: 0, inVehicle: false, speed: 0, coast: 0, park: 0, traffic: 0.3, siren: 0, sirenPan: 0 };
  const _d = new THREE.Vector3();
  Main.audioState = function () {
    const P = G.Player, C = G.City, cp = camera.position;
    camera.getWorldDirection(_d);
    aud.x = cp.x; aud.y = cp.y; aud.z = cp.z; aud.yaw = Math.atan2(_d.x, _d.z);
    aud.inVehicle = !!G.state.inVehicle; aud.speed = P && G.state.mode === 'play' ? P.speed : 0;
    aud.coast = Math.max(M.smooth(-560, -730, cp.x), M.smooth(C.Z1 + 10, C.QUAY_Z, cp.z) * 0.7);
    const b = C.blockAt(cp.x, cp.z);
    aud.park = b && b.kind === 'parque' ? 1 : 0;
    aud.traffic = G.Traffic && G.Traffic.near !== undefined ? M.sat(G.Traffic.near / 10) : 0.25;
    aud.siren = G.Police && G.Police.sirenVol && G.state.mode === 'play' ? G.Police.sirenVol : 0;
    aud.sirenPan = G.Police && G.Police.sirenPan ? G.Police.sirenPan : 0;
    return aud;
  };

  // ------------------------------------------------------------------ fotograma
  Main.frame = function (dtReal) {
    const st = G.state, mode = st.mode, post = R.post;
    const simOn = mode === 'play' || mode === 'title';
    const dt = simOn ? dtReal * st.timeScale : 0;
    st.dt = dt; st.dtReal = dtReal; st.frame++;
    st.time += dt; uni.uTime.value = st.time;

    call('Input', 'update', dtReal);
    if (has('Weather', 'update')) G.Weather.update(dt);
    else { G.Sky.update(dt); post.exposure = G.Sky.state.exposure; }

    if (simOn) {
      G.World.dynBegin();
      call('Chars', 'begin');
      if (mode === 'play') call('Player', 'update', dt);
      call('Traffic', 'update', dt);
      call('Police', 'update', dt);
      call('Vehicles', 'update', dt);
      G.World.updateProps(dt);
      call('NPC', 'update', dt);
      call('Helio', 'update', dt);
      call('Missions', 'update', dt);
      call('Avatar', 'update', dt, G.Player);
      call('Chars', 'end');
      call('FX', 'update', dt);
      G.CitySpecial.update(dt, st.time);
      call('Aerovia', 'update', dt, st.time);
      G.World.dynEnd();
    }

    // cámara
    if (free.on) { Main.updateFree(dtReal); post.fade = 0; }
    else if (mode === 'title' || !has('Player', 'updateCamera')) Main.titleCam(dtReal);
    else if (mode === 'photo') Main.updateFree(dtReal);
    else { G.Player.updateCamera(dtReal); }

    if (has('Audio', 'update')) G.Audio.update(dtReal, Main.audioState());
    call('HUD', 'update', dtReal);
    R.render(dtReal);
    call('Input', 'endFrame');
  };

  // ------------------------------------------------------------------ utilidades de prueba (consola)
  // Coloca la cámara libre mirando de (x,y,z) hacia (tx,ty,tz). Main.shot() sin argumentos la desactiva.
  Main.shot = function (x, y, z, tx, ty, tz, fov) {
    if (x === undefined || x === null) { free.on = false; return; }
    free.on = true; free.x = x; free.y = y; free.z = z;
    const dx = tx - x, dy = ty - y, dz = tz - z;
    free.yaw = Math.atan2(dx, dz); free.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    free.fov = fov || 58;
    Main.applyFree();
  };
  // Fija cámara, hora y clima y avanza n fotogramas (para capturas de prueba con el bucle en manual).
  Main.view = function (x, y, z, tx, ty, tz, fov, time, weather, n) {
    Main.manual = true;
    const ld = G.$('#loading'); if (ld) ld.style.display = 'none';
    Main.shot(x, y, z, tx, ty, tz, fov);
    if (time !== undefined && time !== null) G.Weather.setTime(time, true);
    if (weather) G.Weather.setWeather(weather, true);
    for (let i = 0; i < (n || 12); i++) { if (i < 3) R.aeReset = true; Main.frame(1 / 60); }
    return R.stats.calls + ' llamadas, ' + R.stats.tris + ' tris';
  };
  // Mide el coste medio por fotograma (ms) forzando la finalización de la GPU.
  Main.bench = function (n, dt) {
    const gl = R.gl; n = n || 60;
    const px = new Uint8Array(4);
    const sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    for (let i = 0; i < 5; i++) Main.frame(dt || 1 / 60);
    sync();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { Main.frame(dt || 1 / 60); sync(); }
    const ms = (performance.now() - t0) / n;
    return { ms: +ms.toFixed(2), fps: +(1000 / ms).toFixed(1), calls: R.stats.calls, tris: R.stats.tris, w: R.stats.w, h: R.stats.h, scale: R.scale };
  };
})();
