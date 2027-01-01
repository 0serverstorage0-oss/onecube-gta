// ONECUBE — entrada: teclado, ratón (con bloqueo de puntero), mando y pantalla táctil. Expone acciones unificadas.
(function () {
  'use strict';
  const G = window.G, M = G.M;
  const keys = Object.create(null), hits = Object.create(null);
  let canvas = null, accDX = 0, accDY = 0, accTouchDX = 0, accTouchDY = 0, accWheel = 0, dragBtn = -1;
  let lastTouchAt = -10000;
  const lookTouches = Object.create(null);
  const padPrev = [];

  const hasCoarse = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const hasFine = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(any-pointer: fine)').matches;

  const touchState = {
    moveX: 0, moveY: 0, run: false,
    throttle: 0, brake: 0, steer: 0, handbrake: false,
    ascend: false, descend: false, horn: false, lookBack: false, jumpHeld: false,
    hits: Object.create(null)
  };

  const I = G.Input = {
    mouseDX: 0, mouseDY: 0, touchDX: 0, touchDY: 0, wheel: 0,
    locked: false, wantLock: false, usingPad: false,
    touchMode: !!(hasCoarse && !hasFine),
    touch: touchState,
    // acciones unificadas (se recalculan en update)
    moveX: 0, moveY: 0, lookX: 0, lookY: 0, run: false, jump: false, jumpHeld: false,
    throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false,
    enter: false, pulse: false, cam: false, radio: false, pause: false, map: false, photo: false,
    timeNext: false, weatherNext: false, panel: false, lookBack: false, confirm: false
  };

  I.down = (code) => keys[code] === true;
  I.hit = (code) => hits[code] === true;
  I.anyDown = function () { for (let i = 0; i < arguments.length; i++) if (keys[arguments[i]] === true) return true; return false; };
  // Simula una tecla (pruebas automáticas)
  I.sim = (code, on) => { if (on && !keys[code]) hits[code] = true; keys[code] = !!on; };
  I.touchHit = (name) => { touchState.hits[name] = true; };

  function resetTouchContinuous() {
    touchState.moveX = 0; touchState.moveY = 0; touchState.run = false;
    touchState.throttle = 0; touchState.brake = 0; touchState.steer = 0;
    touchState.handbrake = false; touchState.ascend = false; touchState.descend = false;
    touchState.horn = false; touchState.lookBack = false; touchState.jumpHeld = false;
    for (const k in lookTouches) delete lookTouches[k];
  }

  I.clear = () => {
    for (const k in keys) keys[k] = false;
    for (const k in hits) delete hits[k];
    for (const k in touchState.hits) delete touchState.hits[k];
    resetTouchContinuous();
  };

  function syncBodyClass() {
    if (document.body) document.body.classList.toggle('is-touch', I.touchMode);
  }

  function setTouchMode(on) {
    on = !!on;
    if (I.touchMode === on) { syncBodyClass(); return; }
    I.touchMode = on;
    if (on) {
      I.usingPad = false;
      I.unlock();
    } else {
      resetTouchContinuous();
      for (const k in touchState.hits) delete touchState.hits[k];
    }
    syncBodyClass();
    G.emit('inputMode', on ? 'touch' : 'keyboard');
  }

  const typing = (e) => { const t = e.target && e.target.tagName; return t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA'; };
  const GAME_KEY = /^(Tab|Space|Arrow|F1$|Slash|Quote)/;
  const IGNORE_KB_SWITCH = /^(AudioVolume|Volume|Media|WakeUp|Power|Sleep|Brightness|Unidentified)/;

  I.lock = function () {
    if (I.touchMode) { I.wantLock = false; return; }
    I.wantLock = true;
    if (canvas && canvas.requestPointerLock && document.pointerLockElement !== canvas) {
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* sin bloqueo: se usa arrastre */ }
    }
  };
  I.unlock = function () {
    I.wantLock = false;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  };

  I.init = function (cv) {
    canvas = cv;
    syncBodyClass();

    window.addEventListener('touchstart', () => {
      lastTouchAt = performance.now();
      setTouchMode(true);
    }, { passive: true, capture: true });

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        lastTouchAt = performance.now();
        setTouchMode(true);
      }
    }, { passive: true, capture: true });

    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (!IGNORE_KB_SWITCH.test(e.code || '') && !IGNORE_KB_SWITCH.test(e.key || '')) {
        setTouchMode(false);
      }
      if (GAME_KEY.test(e.code) && G.state.mode !== 'loading') e.preventDefault();
      if (e.repeat) return;
      keys[e.code] = true; hits[e.code] = true;
      I.usingPad = false;
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; dragBtn = -1; resetTouchContinuous(); });

    canvas.addEventListener('mousedown', (e) => {
      if (I.touchMode || performance.now() - lastTouchAt < 750) return;
      if (G.state.mode === 'play' && !I.locked) { I.lock(); dragBtn = e.button; }
      else if (G.state.mode === 'photo') dragBtn = e.button;
      hits['Mouse' + e.button] = true; keys['Mouse' + e.button] = true;
    });
    window.addEventListener('mouseup', (e) => { if (e.button === dragBtn) dragBtn = -1; keys['Mouse' + e.button] = false; });
    window.addEventListener('mousemove', (e) => {
      if (I.touchMode || performance.now() - lastTouchAt < 750) return;
      if (I.locked || dragBtn >= 0) { accDX += e.movementX || 0; accDY += e.movementY || 0; }
    });
    canvas.addEventListener('wheel', (e) => { accWheel += e.deltaY; e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Mirar arrastrando en pantalla táctil sobre el lienzo del juego
    canvas.addEventListener('touchstart', (e) => {
      if (G.state.mode !== 'play' && G.state.mode !== 'photo') return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        lookTouches[t.identifier] = { x: t.clientX, y: t.clientY };
      }
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      if (G.state.mode !== 'play' && G.state.mode !== 'photo') return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i], prev = lookTouches[t.identifier];
        if (!prev) continue;
        accTouchDX += t.clientX - prev.x;
        accTouchDY += t.clientY - prev.y;
        prev.x = t.clientX;
        prev.y = t.clientY;
      }
    }, { passive: false });
    const endLookTouch = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) delete lookTouches[e.changedTouches[i].identifier];
    };
    canvas.addEventListener('touchend', endLookTouch, { passive: true });
    canvas.addEventListener('touchcancel', endLookTouch, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      const was = I.locked;
      I.locked = document.pointerLockElement === canvas;
      if (was && !I.locked && I.wantLock) { I.wantLock = false; G.emit('lockLost'); }
    });

    G.on('mode', (m) => { if (m !== 'play') resetTouchContinuous(); });
  };

  const dz = (v, d) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));
  function pollPad() {
    let gp = null;
    try { const l = navigator.getGamepads ? navigator.getGamepads() : []; for (let i = 0; i < l.length; i++) if (l[i] && l[i].connected && l[i].mapping === 'standard') { gp = l[i]; break; } } catch (e) { gp = null; }
    if (!gp) { I.pad = null; return null; }
    const b = gp.buttons, p = { lx: dz(gp.axes[0] || 0, 0.16), ly: dz(gp.axes[1] || 0, 0.16), rx: dz(gp.axes[2] || 0, 0.14), ry: dz(gp.axes[3] || 0, 0.14), lt: b[6] ? b[6].value : 0, rt: b[7] ? b[7].value : 0, b: [], h: [] };
    for (let i = 0; i < b.length; i++) { const d = b[i].pressed || b[i].value > 0.5; p.b[i] = d; p.h[i] = d && !padPrev[i]; padPrev[i] = d; }
    if (p.lx || p.ly || p.rx || p.ry || p.rt > 0.1 || p.b.some(Boolean)) I.usingPad = true;
    I.pad = p;
    return p;
  }

  I.update = function (dt) {
    I.mouseDX = accDX; I.mouseDY = accDY; I.touchDX = accTouchDX; I.touchDY = accTouchDY; I.wheel = accWheel;
    accDX = accDY = accTouchDX = accTouchDY = accWheel = 0;
    const p = pollPad(), st = G.settings;
    const kx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const ky = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const sens = 0.0023 * (st.mouseSens || 1), touchSens = 0.0046 * (st.mouseSens || 1), inv = st.invertY ? -1 : 1;
    I.lookX = I.mouseDX * sens + I.touchDX * touchSens;
    I.lookY = (I.mouseDY * sens + I.touchDY * touchSens) * inv;
    I.moveX = kx; I.moveY = ky;
    I.run = !!(keys.ShiftLeft || keys.ShiftRight);
    const car = G.Player?.vehicle, aero = car?.def.canFly;
    I.ascend = !!(aero && keys.KeyQ); I.descend = !!(aero && keys.KeyE);
    I.lights = !!hits.KeyL;
    I.jump = !!hits.Space; I.jumpHeld = !!keys.Space;
    I.throttle = keys.KeyW || keys.ArrowUp ? 1 : 0; I.brake = keys.KeyS || keys.ArrowDown ? 1 : 0; I.steer = kx;
    I.handbrake = !!keys.Space; I.horn = !!keys.KeyH;
    I.enter = !!(hits.KeyF || hits.Enter); I.pulse = !!(aero ? hits.KeyZ : hits.KeyQ); I.cam = !!hits.KeyC; I.radio = !!hits.KeyR;
    I.pause = !!(hits.Escape || hits.KeyP); I.map = !!hits.KeyM; I.photo = !!hits.KeyO;
    I.timeNext = !!hits.KeyT; I.weatherNext = !!hits.KeyY; I.panel = !!hits.Tab; I.lookBack = !!keys.KeyB;
    I.confirm = !!(hits.Enter || hits.Space); I.use = !aero && !!hits.KeyE;

    if (I.touchMode) {
      const t = touchState, th = t.hits;
      if (th.sprint) hits.ShiftLeft = true;
      if (Math.abs(t.moveX) > 0.005 || Math.abs(t.moveY) > 0.005) {
        I.moveX = t.moveX; I.moveY = t.moveY;
        if (!t.steer) I.steer = t.moveX;
      }
      if (Math.abs(t.steer) > 0.005) I.steer = t.steer;
      if (t.throttle > 0) I.throttle = Math.max(I.throttle, t.throttle);
      if (t.brake > 0) I.brake = Math.max(I.brake, t.brake);
      I.run = I.run || t.run;
      I.jump = I.jump || !!th.jump;
      I.jumpHeld = I.jumpHeld || t.jumpHeld;
      I.handbrake = I.handbrake || t.handbrake;
      I.horn = I.horn || t.horn;
      I.lookBack = I.lookBack || t.lookBack;
      if (aero) { I.ascend = I.ascend || t.ascend; I.descend = I.descend || t.descend; }
      I.enter = I.enter || !!th.enter;
      I.pulse = I.pulse || !!th.pulse;
      I.cam = I.cam || !!th.cam;
      I.radio = I.radio || !!th.radio;
      I.lights = I.lights || !!th.lights;
      I.pause = I.pause || !!th.pause;
      I.map = I.map || !!th.map;
      I.photo = I.photo || !!th.photo;
      I.panel = I.panel || !!th.panel;
      if (th.use) { I.use = !aero; hits.KeyG = true; }
      I.confirm = I.confirm || !!th.jump;
    }

    if (p) {
      if (p.lx || p.ly) { I.moveX = p.lx; I.moveY = -p.ly; I.steer = p.lx; }
      I.lookX += p.rx * 2.6 * dt; I.lookY += p.ry * 1.9 * dt * inv;
      if (p.rt > 0.05) I.throttle = p.rt; if (p.lt > 0.05) I.brake = p.lt;
      I.run = I.run || (!car && p.b[10]) || p.b[4]; I.jump = I.jump || p.h[0]; I.jumpHeld = I.jumpHeld || p.b[0];
      I.handbrake = I.handbrake || p.b[0] || (!aero && p.b[1]); I.horn = I.horn || p.b[10];
      if (aero) { I.ascend ||= p.b[5]; I.descend ||= p.b[1]; }
      I.enter = I.enter || p.h[3]; I.pulse = I.pulse || p.h[2]; I.cam = I.cam || p.h[11]; I.radio = I.radio || p.h[15];
      I.pause = I.pause || p.h[9]; I.map = I.map || p.h[8]; I.timeNext = I.timeNext || p.h[12]; I.weatherNext = I.weatherNext || p.h[13];
      I.panel = I.panel || p.h[14]; I.lookBack = I.lookBack || (!aero && p.b[5]); I.confirm = I.confirm || p.h[0]; I.use = I.use || p.h[1];
    }
  };

  I.endFrame = function () {
    for (const k in hits) delete hits[k];
    for (const k in touchState.hits) delete touchState.hits[k];
    I.mouseDX = I.mouseDY = I.touchDX = I.touchDY = I.wheel = 0;
  };
})();
