// ONECUBE — chorros de plasma y partículas desprendidas en espacio mundo.
(function () {
  'use strict';
  const G = window.G, T = window.THREE, M = G.M;
  const jets = G.Propulsion = {};

  // Los extremos se proyectan por separado. Así cada partícula se alarga a lo
  // largo de su trayectoria incluso si la cámara está muy cerca de la tobera.
  const vertexShader = /* glsl */`
    attribute vec3 aHead, aTail;
    attribute vec4 aStyle;
    varying vec2 vUv;
    varying vec3 vStyle;
    void main() {
      vec4 a = viewMatrix * vec4(aHead, 1.0);
      vec4 b = viewMatrix * vec4(aTail, 1.0);
      vec2 axis = b.xy * a.z - a.xy * b.z;
      axis = dot(axis,axis) > 0.000001 ? normalize(axis) : vec2(0.0,1.0);
      vec4 p = mix(a, b, position.x);
      float width = aStyle.x;
      p.xy += (vec2(-axis.y,axis.x) * position.y + axis * (0.5-position.x) * 1.5) * width;
      vUv = position.xy;
      vStyle = aStyle.yzw;
      gl_Position = projectionMatrix * p;
    }`;
  const fragmentShader = /* glsl */`
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vStyle;
    void main() {
      float t = vUv.x;
      float edge = abs(vUv.y);
      float hot = vStyle.z;
      float flare = 1.0 - smoothstep(0.02, 0.99, edge);
      vec3 plasma = mix(vec3(0.018, 1.82, 3.6), vec3(3.4, 0.022, 1.46), vStyle.y);
      if (hot > 0.5) {
        float ripple = 0.5 + 0.5 * sin(27.0 * t - uTime * 19.0 + vStyle.y * 4.0);
        float core = exp(-32.0 * edge * edge / (1.1 - t)) * (0.44 + 0.5 * ripple);
        plasma = mix(plasma, vec3(0.53, 0.02, 3.0), smoothstep(0.14, 0.84, t));
        plasma = plasma * 0.74 + vec3(1.75, 3.1, 3.8) * core;
        flare *= smoothstep(0.0, 0.12, t) * (1.0 - t*t) * (0.72 + ripple * 0.28);
      } else {
        flare *= smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.16,1.0,t));
      }
      gl_FragColor = vec4(plasma, flare * flare * vStyle.x);
    }`;

  const capacity = 320;
  const points = [], outlets = [];
  const axis = new T.Vector3(), tail = new T.Vector3(), head = new T.Vector3();
  let mesh, geom, count, owner, budget = 0, verticalBudget = 0, wasActive = false, wasFlying = false;
  function attribute(name, width) {
    const a = new T.InstancedBufferAttribute(new Float32Array((capacity + 12) * width), width);
    a.setUsage(T.DynamicDrawUsage);
    geom.setAttribute(name, a);
  }
  jets.init = scene => {
    geom = new T.InstancedBufferGeometry();
    geom.setAttribute('position', new T.Float32BufferAttribute([0,-1,0, 1,-1,0, 0,1,0, 1,1,0], 3));
    geom.setIndex([0,1,2, 2,1,3]);
    attribute('aHead', 3); attribute('aTail', 3); attribute('aStyle', 4);
    mesh = new T.Mesh(geom, new T.ShaderMaterial({
      uniforms: { uTime: G.uni.uTime }, vertexShader, fragmentShader,
      transparent: true, side: T.DoubleSide, forceSinglePass: true,
      depthWrite: false, blending: T.AdditiveBlending
    }));
    mesh.name = 'Turbo · plasma';
    mesh.layers.set(G.L.FX); mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = 12;
    scene.add(mesh);
    for (let i = 0; i < 6; i++) outlets.push(new T.Vector3());
    for (let i = 0; i < capacity; i++) points.push({
      p: new T.Vector3(), v: new T.Vector3(), age: 0, life: 0, width: 0, pink: 0
    });
  };

  function streak(a, b, width, bright, pink, core) {
    geom.attributes.aHead.setXYZ(count, a.x, a.y, a.z);
    geom.attributes.aTail.setXYZ(count, b.x, b.y, b.z);
    geom.attributes.aStyle.setXYZW(count, width, bright, pink, core);
    count++;
  }

  let next = 0;
  function emit(v, index, n, vertical) {
    const last = outlets[index];
    if (!(vertical ? wasFlying : wasActive) || last.distanceToSquared(head) > 49) last.copy(head);
    for (let i = 0; i < n; i++) {
      const q = points[next];
      next = (next + 1) % capacity;
      q.age = 0;
      q.life = vertical ? 0.075 + Math.random()*0.12 : 0.11 + Math.random()*0.26;
      q.width = 0.012 + Math.random() * 0.026;
      q.pink = Math.random() < (vertical ? 0.08 : 0.38) ? 1 : Math.random()*0.12;
      q.p.lerpVectors(last, head, (i + Math.random()) / n);
      const spread = vertical ? 1.25 : 2.3;
      q.v.set((Math.random()-0.5)*spread, (Math.random()-0.32)*spread, (Math.random()-0.5)*spread);
      q.v.addScaledVector(axis, (vertical ? 4 : 11) * (0.6 + Math.random()));
      const carry = vertical ? 0.91 : 0.24;
      q.v.x += v.vx * carry; q.v.y += v.vy * carry; q.v.z += v.vz * carry;
    }
    last.copy(head);
  }

  jets.update = (v, matrix, dt) => {
    if (!mesh) return;
    count = 0;
    const live = v && !v.dead && !v.sunk && v.hp > 0;
    const active = live && v.boostT > 0;
    const flying = live && v.flying && v.fold > 0.08;
    if (owner !== v) {
      owner = v; wasActive = wasFlying = false;
      for (const q of points) q.life = 0;
    }
    if (!active && !flying && !mesh.visible) return;
    if (active) {
      const d = v.def, time = G.uni.uTime.value, speed = M.sat(Math.abs(v.speed) / d.vmax);
      const z = -d.len * 0.5 + 0.38 * v.dents[1];
      const y = d.canFly ? (d.glb ? 0.53 : 0.68) : d.fleet ? 0.26 + d.clear : d.clear + 0.14;
      budget += dt * (116 + speed * 94);
      const n = Math.floor(budget); budget -= n;
      axis.set(0,0,-1).transformDirection(matrix);
      for (let i = 0; i < 2; i++) {
        const x = (i ? 1 : -1) * d.w * 0.29;
        head.set(x, y, z + 0.04).applyMatrix4(matrix);
        const length = 1.12 + speed * 1.27 + 0.12 * Math.sin(time * 43 + i * 2);
        tail.copy(head).addScaledVector(axis, length);
        streak(head, tail, 0.245, 0.94, 0.03, 1);
        streak(head, tail, 0.45, 0.31, 0.96, 1);
        emit(v, i, n, false);
      }
      head.set(0, y + 0.25, z - 0.92).applyMatrix4(matrix);
      G.World.dynLight(head.x, head.y, head.z, 5.3, 1.6, 3.2 + speed, 12.0);
    }
    if (flying) {
      verticalBudget += dt * (48 + Math.max(0, v.vy));
      const n = Math.floor(verticalBudget); verticalBudget -= n;
      axis.set(0,-1,0).transformDirection(matrix);
      for (let i = 0; i < 4; i++) {
        const x = (i & 1 ? -1 : 1) * (v.def.wx - v.fold * 0.13);
        head.set(x, 0.13, i < 2 ? v.def.axF : v.def.axR).applyMatrix4(matrix);
        tail.copy(head).addScaledVector(axis, (0.94 + 0.025 * v.vy) * v.fold);
        streak(head, tail, 0.185, 0.52 * v.fold, 0.05, 1);
        emit(v, 2+i, n, true);
      }
      head.set(0, -0.15, 0).applyMatrix4(matrix);
      G.World.dynLight(head.x, head.y, head.z, 4.8, 0.2, 3.3, 6.0);
    }
    wasActive = active;
    wasFlying = flying;
    for (const q of points) {
      if (q.age >= q.life) continue;
      q.age += dt;
      if (q.age >= q.life) continue;
      const fade = 1 - q.age / q.life;
      q.p.addScaledVector(q.v, dt);
      q.v.multiplyScalar(Math.exp(-dt * 1.9));
      tail.copy(q.p).addScaledVector(q.v, -(0.024 + 0.028 * fade));
      streak(q.p, tail, q.width * (0.33 + 0.67*fade), 1.35 * fade * fade, q.pink, 0);
    }
    mesh.visible = count > 0;
    geom.instanceCount = count;
    if (count) {
      geom.attributes.aHead.needsUpdate = true;
      geom.attributes.aTail.needsUpdate = true;
      geom.attributes.aStyle.needsUpdate = true;
    }
  };
})();
