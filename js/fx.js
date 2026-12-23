// Sparks, blood, smoke, fire, debris, blade trails, shock rings and floating callouts. Everything is pooled:
// nothing here allocates GPU resources during a fight.
import * as THREE from 'three';
import { TAU, clamp, lerp, rand, randi, Settings } from './util.js';
import { Gfx, U, Tex, FOG_GLSL, BUMP_GLSL, fogUniforms, uber } from './gfx.js';
import { GB } from './geo.js';
import { Meat, Guts } from './gore.js';
import { Sound } from './audio.js';

const V3 = THREE.Vector3, _a = new V3(), _b = new V3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new V3(), UP = new V3(0, 1, 0), _c = new THREE.Color(), _q3 = new V3(), _r = new V3(), _f = new V3();
const SOFT = 0, SMOKE = 1, DROP = 2, STREAK = 3, LEAF = 4, GOUT = 5;

// one instanced draw call per blend mode
class Batch {
  constructor(max, additive) {
    this.max = max; this.l = []; this.free = []; const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.A = {}; for (const n of ['iP', 'iV', 'iC', 'iK']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); this.A[n] = a; }
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, defines: additive ? { ADD: 1 } : {}, uniforms: { ...fogUniforms(), uSmoke: { value: null }, uPetal: { value: null }, uGout: { value: null }, uSun: U.uSunCol, uAmb: { value: new THREE.Color(0.3, 0.3, 0.3) } },
      vertexShader: `attribute vec4 iP, iV, iC, iK; varying vec2 vUv; varying vec4 vC; varying float vK; varying vec2 vG; varying vec3 vRay;
        void main() { vUv = uv; vC = iC; vK = iK.x; vG = iK.zw; vec4 mv = viewMatrix * vec4(iP.xyz, 1.0); vec2 q = position.xy;
          float c = cos(iK.y), s = sin(iK.y); q = mat2(c, s, -s, c) * q;
          if (iK.x > 4.5) { vec3 v = normalize((viewMatrix * vec4(iV.xyz, 0.0)).xyz + 1e-4); vec2 d = normalize(v.xy + vec2(1e-4)); mv.xyz += v * (position.y + 0.46) * iP.w; mv.xy += vec2(-d.y, d.x) * q.x * iP.w * 0.95; } // thrown outward from where it left the body
          else if (iV.w > 0.0) { vec3 v = (viewMatrix * vec4(iV.xyz, 0.0)).xyz; float l = length(v); vec2 d = normalize(v.xy + vec2(1e-4)); mv.xyz += v / max(l, 1e-3) * position.y * (iP.w + iV.w * l); mv.xy += vec2(-d.y, d.x) * position.x * iP.w; }
          else mv.xy += q * iP.w;
          vC.a *= smoothstep(0.12, 0.7, -mv.z); vRay = iP.xyz - cameraPosition; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vC; varying float vK; varying vec2 vG; varying vec3 vRay; uniform sampler2D uSmoke, uPetal, uGout; uniform vec3 uSun, uAmb; ${FOG_GLSL}
        void main() { vec2 p = vUv * 2.0 - 1.0; float r = dot(p, p); vec4 fg = fogAt(vRay, cameraPosition.y);
          #ifdef ADD
            float a = vK < 0.5 ? exp(-r * 4.0) - 0.018 : vK < 1.5 ? texture2D(uSmoke, vUv).a : max(0.0, 1.0 - abs(p.x)) * max(0.0, 1.0 - abs(p.y));
            if (a <= 0.003) discard; gl_FragColor = vec4(vC.rgb * a, a * vC.a * (1.0 - fg.a));
          #else
            float a; vec3 c = vC.rgb;
            if (vK > 1.5 && vK < 2.5) { a = smoothstep(1.0, 0.72, r); vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r))); c = c * min(uAmb * 1.2 + uSun * (0.35 + 0.65 * max(0.0, n.y)), vec3(1.35)) + min(uSun, vec3(1.6)) * 0.45 * pow(max(0.0, dot(n, normalize(vec3(-0.35, 0.7, 0.6)))), 24.0); }
            else if (vK > 4.5) { float cx = mod(vG.x, 2.0), h = texture2D(uGout, (vUv + vec2(cx, floor(vG.x * 0.5))) * 0.5).a, th = mix(0.05, 0.9, pow(vG.y, 0.8)); a = smoothstep(th, th + 0.09, h); vec3 n = normalize(vec3(-dFdx(h), -dFdy(h), 0.09)); c = c * min(uAmb * 1.2 + uSun * (0.3 + 0.7 * max(0.0, n.y * 0.6 + 0.4)), vec3(1.25)) * mix(1.5, 0.45, smoothstep(th, th + 0.4, h)) + min(uSun, vec3(1.6)) * 0.4 * pow(max(0.0, dot(n, normalize(vec3(-0.35, 0.6, 0.7)))), 22.0); }
            else if (vK > 3.5) { a = texture2D(uPetal, vUv).a; c *= uAmb + uSun * 0.7; }
            else { vec4 t = texture2D(uSmoke, vUv); a = t.a; float bl = pow(max(dot(normalize(vRay), uSunDir), 0.0), 4.0); c *= min(uAmb + uSun * (0.35 + bl), vec3(vG.x > 0.5 ? 0.95 : 9.0)) * (0.7 + 0.5 * t.r); }
            if (a * vC.a < 0.004) discard; gl_FragColor = vec4(mix(c, fg.rgb, fg.a), a * vC.a);
          #endif
        }` });
    this.m = m; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 72 : 70; g.instanceCount = 0;
  }
  add() { if (this.l.length >= this.max) this.free.push(this.l.shift()); const p = this.free.pop() || { p: new V3(), v: new V3(), c: new THREE.Color() }; Object.assign(p, { t: 0, life: 1, s0: 0.1, s1: 0, k: SOFT, rot: 0, vr: 0, g: 0, drag: 0, a: 1, st: 0, dec: 0, fade: 1, hit: false, turb: 0, cell: 0, gx: 1e9, gz: 0, gy: 0, gib: 0 }); this.l.push(p); return p; }
  step(dt, world) {
    const L = this.l; let n = 0; const { iP, iV, iC, iK } = this.A;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.t += dt; if (p.t >= p.life) { this.free.push(p); continue; }
      p.v.y -= p.g * dt; if (p.drag) p.v.multiplyScalar(Math.exp(-p.drag * dt)); if (p.turb) { p.v.x += Math.sin(p.t * 7 + p.rot * 9) * p.turb * dt; p.v.z += Math.cos(p.t * 6 + p.rot * 7) * p.turb * dt; } p.p.addScaledVector(p.v, dt); p.rot += p.vr * dt;
      if (p.hit && world && p.v.y < 0) { if (Math.abs(p.p.x - p.gx) + Math.abs(p.p.z - p.gz) > 0.22) { p.gx = p.p.x; p.gz = p.p.z; p.gy = world.groundAt(p.p.x, p.p.z, p.p.y + 0.6); } const g = p.gy; if (p.p.y <= g) { if (p.dec) { FX.land(p, g); this.free.push(p); continue; } p.p.y = g + 0.01; p.v.y *= -0.42; p.v.x *= 0.6; p.v.z *= 0.6; } }
      L[n] = p; const u = p.t / p.life, o = n * 4, a = p.a * Math.pow(1 - u, p.fade) * (p.k === SMOKE ? Math.min(1, u * 9) : 1); n++;
      iP.array[o] = p.p.x; iP.array[o + 1] = p.p.y; iP.array[o + 2] = p.p.z; iP.array[o + 3] = lerp(p.s0, p.s1, p.k === SMOKE ? 1 - (1 - u) * (1 - u) : u);
      iV.array[o] = p.v.x; iV.array[o + 1] = p.v.y; iV.array[o + 2] = p.v.z; iV.array[o + 3] = p.st;
      iC.array[o] = p.c.r; iC.array[o + 1] = p.c.g; iC.array[o + 2] = p.c.b; iC.array[o + 3] = a; iK.array[o] = p.k; iK.array[o + 1] = p.rot; iK.array[o + 2] = p.cell; iK.array[o + 3] = u;
    }
    L.length = n; this.g.instanceCount = n; if (n) for (const k in this.A) { const at = this.A[k]; at.clearUpdateRanges(); at.addUpdateRange(0, n * 4); at.needsUpdate = true; }
  }
  clear() { this.free.push(...this.l); this.l.length = 0; this.g.instanceCount = 0; }
}

// a glowing ribbon swept by a blade
export class Trail {
  constructor(col = '#cfefff', life = 0.13, n = 30, vm = false) {
    this.n = n; this.life = life; this.pts = []; const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 6); this.k = new Float32Array(n * 4); const ix = [], v = [];
    for (let i = 0; i < n; i++) { this.k[i * 4 + 1] = 0; this.k[i * 4 + 3] = 1; if (i) { const o = i * 2; ix.push(o - 2, o - 1, o, o - 1, o + 1, o); } } void v;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aK', new THREE.BufferAttribute(this.k, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(ix);
    this.u = { uCol: { value: new THREE.Color(col) }, uA: { value: 1 }, uVMProj: U.uVMProj };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.u, defines: vm ? { VM: 1 } : {},
      vertexShader: 'attribute vec2 aK; varying vec2 vK; uniform mat4 uVMProj; void main() { vK = aK; vec4 mv = modelViewMatrix * vec4(position, 1.0);\n#ifdef VM\ngl_Position = uVMProj * mv; gl_Position.z = gl_Position.z * 0.02 - 0.97 * gl_Position.w;\n#else\ngl_Position = projectionMatrix * mv;\n#endif\n}',
      fragmentShader: 'varying vec2 vK; uniform vec3 uCol; uniform float uA; void main() { float a = pow(clamp(1.0 - vK.x, 0.0, 1.0), 1.6), e = smoothstep(0.0, 0.75, vK.y) * smoothstep(1.0, 0.985, vK.y); float edge = smoothstep(0.86, 0.985, vK.y); gl_FragColor = vec4(uCol * (0.6 + 2.2 * edge * edge + 0.9 * a), a * e * uA * 0.75); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 75; this.mesh.visible = false;
  }
  push(a, b) {
    const P = this.pts, l = P[P.length - 1];
    if (l) { const d = l.b.distanceTo(b); if (d > 2.6) P.length = 0; else { const n = Math.min(6, Math.floor(d / 0.14)); for (let i = 1; i <= n; i++) { const u = i / (n + 1), pa = l.a.clone().lerp(a, u), len = lerp(l.b.distanceTo(l.a), b.distanceTo(a), u), dir = l.b.clone().sub(l.a).normalize().lerp(_a.subVectors(b, a).normalize(), u).normalize(); P.push({ a: pa, b: pa.clone().addScaledVector(dir, len), t: l.t * (1 - u) }); } } }
    P.push({ a: a.clone(), b: b.clone(), t: 0 }); while (P.length > this.n) P.shift();
  }
  update(dt) {
    const P = this.pts; for (const p of P) p.t += dt; while (P.length && P[0].t > this.life) P.shift(); this.mesh.visible = P.length > 1; if (P.length < 2) return;
    for (let i = 0; i < P.length; i++) { const p = P[P.length - 1 - i], o = i * 6; this.pos[o] = p.a.x; this.pos[o + 1] = p.a.y; this.pos[o + 2] = p.a.z; this.pos[o + 3] = p.b.x; this.pos[o + 4] = p.b.y; this.pos[o + 5] = p.b.z; this.k[i * 4] = this.k[i * 4 + 2] = clamp(p.t / this.life, 0, 1); }
    this.flush(P.length);
  }
  flush(n) { this.g.setDrawRange(0, (n - 1) * 6); this.g.attributes.position.needsUpdate = true; this.g.attributes.aK.needsUpdate = true; this.mesh.visible = true; }
  clear() { this.pts.length = 0; this.mesh.visible = false; }
  dispose() { if (this.mesh.parent) this.mesh.parent.remove(this.mesh); this.g.dispose(); this.mesh.material.dispose(); }
}

const DEC = 2400, BIG = 800, CH = 110, GIBS = 280, RINGS = 14; // decals: the first BIG slots are for pools and splashes, so specks never wipe them away
const ORGANS = [['#5a0a0c', 0.05, 0.045, 0.06], ['#3a0a08', 0.1, 0.04, 0.085], ['#a04a48', 0.06, 0.05, 0.11], ['#6a1814', 0.032, 0.026, 0.05], ['#8a5a34', 0.07, 0.045, 0.075]]; // heart, liver, lung, kidney, stomach: colour and size
export const FX = {
  texts: [], lens: [], ready: false,
  init(scene) {
    this.scene = scene; this.add = new Batch(1500, true); this.nor = new Batch(4200, false); Meat.init(scene); Guts.init(scene); scene.add(this.add.mesh, this.nor.mesh);
    for (const vm of [false, true]) scene.add(new Trail('#ffffff', 0.1, 3, vm).mesh); // never shown: they keep the trail shaders alive between restarts, so the first cut doesn't pay for them
    for (const b of [this.add, this.nor]) { b.m.uniforms.uSmoke.value = Tex.smoke; b.m.uniforms.uPetal.value = Tex.petal; b.m.uniforms.uGout.value = Tex.gout; }
    // blood and scorch marks: wet, lit quads lying on the ground
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.dA = new THREE.InstancedBufferAttribute(new Float32Array(DEC * 4), 4); this.dA.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aD', this.dA);
    const m = new THREE.MeshStandardMaterial({ map: Tex.blood, transparent: true, depthWrite: false, roughness: 0.12, metalness: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, envMapIntensity: 0.75 });
    m.onBeforeCompile = (sh) => { for (const k of ['uFogCol', 'uFogSun', 'uSunDir', 'uFogP', 'uSkyMap', 'uSkyP']) sh.uniforms[k] = U[k];
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aD; varying vec4 vD;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvD = aD; vMapUv = (uv + vec2(mod(aD.x, 4.0), 3.0 - floor(aD.x * 0.25))) * 0.25;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vD;\n${BUMP_GLSL}`).replace('#include <normal_fragment_maps>', 'if (vD.z < 0.5) normal = bumpN(-vViewPosition, normal, smoothstep(0.05, 0.9, texture2D(map, vMapUv, 1.2).a) * 0.006);').replace('#include <map_fragment>', 'vec4 bt = texture2D(map, vMapUv); float dk = smoothstep(0.25, 0.95, texture2D(map, vMapUv, 1.6).a); diffuseColor = vec4(mix(vec3(0.34, 0.008, 0.004), vec3(0.115, 0.002, 0.001), dk), bt.a * vD.y); if (vD.z > 0.5) diffuseColor.rgb = vec3(0.012);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vD.z > 0.5 ? 1.0 : mix(0.4, 0.1, dk);')
        .replace('#include <opaque_fragment>', 'if (vD.z < 0.5) { float hi = max(0.0, min(outgoingLight.r, min(outgoingLight.g, outgoingLight.b)) - 0.3); float rr = outgoingLight.r * 1.25 + outgoingLight.b * 0.3; outgoingLight.r = rr / (1.0 + 2.2 * max(0.0, rr - 0.12)); outgoingLight.gb = min(outgoingLight.gb, vec2(outgoingLight.r * 0.13)) + hi; }\n#include <opaque_fragment>'); };
    m.customProgramCacheKey = () => 'decal';
    this.dec = new THREE.InstancedMesh(g, m, DEC); this.dec.frustumCulled = false; this.dec.count = 0; this.dec.receiveShadow = true; this.dec.renderOrder = 10; this.dI = 0; this.dB = 0; this.grow = []; this.wet = new Map(); this.late = []; for (let i = 0; i < DEC; i++) this.dec.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.lo = 1e9; this.hi = -1; scene.add(this.dec);
    { // lumps of flesh and splinters of bone
      const s = new THREE.IcosahedronGeometry(1, 2), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.62 + 0.3 * Math.sin(x * 4.1 + 1) * Math.sin(y * 3.7) + 0.22 * Math.sin(z * 6.3 + x * 3); p.setXYZ(i, x * k, y * k * 0.72, z * k * 1.35); } s.computeVertexNormals(); const b = new GB(); b.mat('#ffffff', 0.16, 0).add(s, 0, 0, 0); this.gb = new THREE.InstancedMesh(b.build(), uber({ detail: 5, tone: 0.8, bump: 0.005, rim: 0.4, env: 0.9 }), GIBS); this.gb.frustumCulled = false; this.gb.castShadow = true; for (let i = 0; i < GIBS; i++) { this.gb.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.gb.setColorAt(i, _c.set('#fff')); } this.gL = []; this.gI = 0; scene.add(this.gb); }
    // tumbling debris: blade shards, stone, splinters
    this.chM = uber({ detail: 2, tone: 0.4 }); const b = new GB(); b.mat('#ffffff', 0.5, 0.2).box(1, 1, 1, 0, 0, 0, 0, 0, 0, 0.12); this.ch = new THREE.InstancedMesh(b.build(), this.chM, CH); this.ch.frustumCulled = false; this.ch.castShadow = true; for (let i = 0; i < CH; i++) { this.ch.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.ch.setColorAt(i, _c.set('#fff')); } this.chL = []; this.chI = 0; scene.add(this.ch);
    // flat and upright shock rings
    this.rings = []; const rg = new THREE.PlaneGeometry(2, 2); for (let i = 0; i < RINGS; i++) { const u = { uC: { value: new THREE.Color() }, uA: { value: 0 }, uW: { value: 0.1 }, uN: { value: Tex.noise } }; const q = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform vec3 uC; uniform float uA, uW; uniform sampler2D uN; void main() { float r = length(vUv), n = texture2D(uN, vec2(atan(vUv.y, vUv.x) * 0.95, r * 0.5)).r; float a = smoothstep(1.0, 0.97, r) * smoothstep(1.0 - uW * (0.7 + n), 1.0, r); gl_FragColor = vec4(uC, a * uA); }' })); q.visible = false; q.renderOrder = 71; q.frustumCulled = false; scene.add(q); this.rings.push({ q, u, t: 1, life: 0 }); } this.rI = 0;
    // long streaks for draw-cuts
    this.streaks = []; for (let i = 0; i < 6; i++) { const u = { uC: { value: new THREE.Color() }, uA: { value: 0 } }; const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform vec3 uC; uniform float uA; void main() { float y = abs(vUv.y * 2.0 - 1.0), x = vUv.x * (1.0 - vUv.x) * 4.0; float a = exp(-y * y * 26.0 / max(x, 0.05)) + exp(-y * y * 3.0) * 0.12; gl_FragColor = vec4(uC * (1.0 + a), a * uA * smoothstep(0.0, 0.25, x)); }' })); q.visible = false; q.frustumCulled = false; q.renderOrder = 74; scene.add(q); this.streaks.push({ q, u, t: 1, life: 0 }); } this.sI = 0;
    this.lt = { k: 0, dur: 1 }; this.ready = true;
  },
  clear() { this.add.clear(); this.nor.clear(); this.texts = []; this.lens = []; this.dec.count = 0; this.dI = this.dB = 0; this.grow.length = 0; this.late.length = 0; this.wet.clear(); this.gL.length = 0; for (let i = 0; i < DEC; i++) this.dec.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.lo = 0; this.hi = DEC - 1; for (let i = 0; i < GIBS; i++) this.gb.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.gb.instanceMatrix.needsUpdate = true; Guts.clear(); this.chL.length = 0; for (let i = 0; i < CH; i++) this.ch.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.ch.instanceMatrix.needsUpdate = true; for (const r of [...this.rings, ...this.streaks]) { r.life = 0; r.q.visible = false; } Gfx.sparkLight.intensity = 0; this.lt.k = 0; },
  setAmbient(c) { for (const b of [this.add, this.nor]) b.m.uniforms.uAmb.value.copy(c); },

  // ---------- emitters ----------
  spark(p, n = 10, dir = null, spread = 1, speed = 7, col = '#ffc46a') {
    for (let i = 0; i < n; i++) { const q = this.add.add(); q.p.copy(p); q.v.set(rand(-1, 1), rand(-0.6, 1.2), rand(-1, 1)).normalize().multiplyScalar(spread); if (dir) q.v.add(_a.copy(dir)); q.v.normalize().multiplyScalar(speed * rand(0.25, 1.25)); q.c.set(col).multiplyScalar(rand(3, 9)); q.k = STREAK; q.s0 = rand(0.007, 0.016); q.s1 = 0.003; q.st = 0.024; q.g = 13; q.drag = 1.4; q.life = rand(0.18, 0.62); q.fade = 0.8; q.hit = true; }
  },
  glow(p, size, col, life = 0.12, k = 4) { const q = this.add.add(); q.p.copy(p); q.v.set(0, 0, 0); q.c.set(col).multiplyScalar(k); q.s0 = size; q.s1 = size * 1.6; q.life = life; q.fade = 1.5; },
  parryBurst(p, k = 1, col = '#ffd9a0') {
    this.glow(p, 0.5 * k, col, 0.09, 5); this.glow(p, 1.5 * k, col, 0.13, 0.3); this.spark(p, Math.round(46 * k), null, 1, 11, col); this.spark(p, Math.round(16 * k), null, 1, 5, '#ffffff'); this.ring(p, 0.08, 1.05 * k, col, 0.2, { bill: true, w: 0.09, k: 1.5 }); this.light(p, 13 * k, col, 0.24);
    for (let i = 0; i < 4; i++) { const a = rand(0, TAU); this.streakAt(p, a, 1.25 * k, 0.022, col, 0.1); }
  },
  // a four-pointed star of light on a blade: the warning before every strike
  glint(p, col = '#fff6d8', k = 1) { this.glow(p, 0.42 * k, col, 0.26, 6); this.streakAt(p, 0.35, 1.3 * k, 0.03, col, 0.26); this.streakAt(p, 0.35 + Math.PI / 2, 0.75 * k, 0.03, col, 0.22); },
  streakAt(p, ang, len, w, col, life) { _a.setFromMatrixColumn(Gfx.camera.matrixWorld, 0); _b.setFromMatrixColumn(Gfx.camera.matrixWorld, 1); const d = _a.multiplyScalar(Math.cos(ang)).addScaledVector(_b, Math.sin(ang)); this.streak(p.clone().addScaledVector(d, -len / 2), p.clone().addScaledVector(d, len / 2), w, col, life, 5); },
  streak(a, b, w, col, life = 0.25, k = 6) { const s = this.streaks[this.sI = (this.sI + 1) % this.streaks.length]; s.a = a.clone(); s.b = b.clone(); s.w = w; s.t = 0; s.life = life; s.u.uC.value.set(col).multiplyScalar(k); s.q.visible = true; },
  // one drop, thrown from p. big: how heavy; it leaves a mark where it lands
  drop(p, vx, vy, vz, big, col = '#74060a') { const q = this.nor.add(); q.p.copy(p); q.v.set(vx, vy, vz); q.c.set(col).multiplyScalar(rand(0.62, 1.15)); q.k = DROP; q.s0 = big; q.s1 = big * 0.8; q.st = 0.017 + big * 0.25; q.g = 15; q.drag = 0.6; q.life = rand(1.1, 2.2); q.fade = 0.12; q.hit = true; q.dec = big > 0.02 ? rand(0.3, 0.72) : Math.random() < 0.11 ? rand(0.2, 0.4) : 0; return q; },
  // a sheet of it, hanging in the air for an instant
  gout(p, dir, size, life = 0.42, col = '#6a0408') { const q = this.nor.add(); q.p.copy(p); q.v.copy(dir).normalize().multiplyScalar(1.4); q.c.set(col).multiplyScalar(rand(0.8, 1.1)); q.k = GOUT; q.s0 = size * 0.55; q.s1 = size * 1.35; q.cell = randi(0, 3); q.life = life * rand(0.8, 1.2); q.fade = 0.25; q.g = 5; q.drag = 2; return q; },
  mist(p, dir, k = 1) { const q = this.nor.add(); q.p.copy(p); q.v.set(rand(-1, 1), rand(-0.4, 0.8), rand(-1, 1)).multiplyScalar(0.8); if (dir) q.v.addScaledVector(dir, 1.6 * k); q.c.set('#5c0508').multiplyScalar(0.7); q.k = SMOKE; q.cell = 1; q.s0 = 0.12 * k; q.s1 = rand(0.45, 0.95) * k; q.drag = 3.4; q.life = rand(0.25, 0.6); q.a = 0.3; q.rot = rand(0, TAU); },
  blood(p, n = 16, dir = null, power = 5, col = '#74060a') {
    if (!Settings.gore) { this.spark(p, Math.ceil(n / 3), dir, 0.8, power, '#ffe6c0'); return; }
    const N = Math.round(n * 2.4); for (let i = 0; i < N; i++) { _a.set(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).multiplyScalar(0.5); if (dir) _a.add(dir); _a.normalize().multiplyScalar(power * (0.15 + 1.15 * Math.pow(Math.random(), 1.3))); _b.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.06).add(p); this.drop(_b, _a.x, _a.y + rand(0, power * 0.25), _a.z, Math.pow(Math.random(), 2.6) * 0.036 + 0.006, col); }
    for (let i = 0; i < Math.min(9, n / 5); i++) this.mist(p, dir, 0.7 + Math.min(0.6, n / 90));
    if (n >= 14 && dir) { const g = Math.min(4, 1 + Math.floor(n / 28)); for (let i = 0; i < g; i++) this.gout(p, _a.copy(dir).add(_b.set(rand(-0.6, 0.6), rand(-0.15, 0.55), rand(-0.6, 0.6))), rand(0.55, 0.95) * Math.min(1.7, 0.65 + n / 60)); this.wallBlood(p, dir, power, Math.min(5, 1 + Math.floor(n / 16))); }
  },
  /* Blood under pressure: a tight stream that arcs and breaks up. k follows the heartbeat (0..1+); call it every frame. */
  jet(p, dir, k, dt, vel = null) {
    if (!Settings.gore || k <= 0.02) return; let n = dt * (80 + 300 * k) * clamp(1.5 - this.nor.l.length / 2400, 0.3, 1); /* a massacre shares the blood out */ n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); const sp = 1.1 + 4.3 * k; for (let i = 0; i < n; i++) { const s = sp * rand(0.72, 1.08), j = 0.1 + 0.05 / (k + 0.2); this.drop(_a.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.012).add(p), dir.x * s + rand(-j, j) * sp + (vel ? vel.x * 0.7 : 0), dir.y * s + rand(-j, j) * sp + (vel ? vel.y * 0.5 : 0) + 0.25, dir.z * s + rand(-j, j) * sp + (vel ? vel.z * 0.7 : 0), rand(0.007, 0.013) + 0.012 * k * Math.random()); } if (Math.random() < dt * 9 * k) this.mist(p, dir, 0.45 * k + 0.2); if (Math.random() < dt * 5 * k) this.gout(p, dir, 0.45 + 0.5 * k, 0.3);
  },
  // a drop meets the ground
  land(p, g) { const w = this.wetAt(p.p.x, p.p.z); if (w < 1.6 || Math.random() < 0.12) this.decal(p.p.x, g, p.p.z, p.dec * (1 + 0.25 * w), p.dec > 0.42 ? randi(3, 6) : Math.random() < 0.5 ? randi(3, 6) : 15, 0, p.v); if (p.dec > 0.3 && Math.random() < 0.3 || p.gib) { if (Math.random() < 0.6) Sound.at(p.p, 'splat', 0.5); } else if (p.dec > 0.12 && Math.random() < 0.12) Sound.at(p.p, 'drip', 0.9); },
  // whatever stands in the way gets it too
  wallBlood(p, dir, power, n) {
    const w = this.world; if (!w) return; for (let i = 0; i < n; i++) { const d = _q3.copy(dir).add(_a.set(rand(-0.5, 0.5), rand(-0.3, 0.5), rand(-0.5, 0.5))).normalize(), L = Math.min(4, power * 0.6), h = w.hitSeg(p, _b.copy(p).addScaledVector(d, L)); if (!h || !h.solid) continue; const s = h.solid, x = p.x + d.x * L * h.t, y = p.y + d.y * L * h.t, z = p.z + d.z * L * h.t; let nx, nz, px, pz; const f = typeof s.face === 'function' ? s.face(y) : s.face; if (!f) continue;
      if (s.r) { const a = Math.atan2(p.x - s.x, p.z - s.z) + rand(-0.6, 0.6); nx = Math.sin(a); nz = Math.cos(a); px = s.x + nx * f; pz = s.z + nz * f; } else { const lx = (x - s.x) * s.c - (z - s.z) * s.s, qx = (p.x - s.x) * s.s + (p.z - s.z) * s.c, e = Math.sign(qx) || 1; if (Math.abs(lx) > s.hx - 0.2) continue; nx = s.s * e; nz = s.c * e; px = s.x + lx * s.c + s.s * e * f; pz = s.z - lx * s.s + s.c * e * f; }
      const size = rand(0.35, 0.95), t = Math.random(); this.late.push({ t: (L * h.t) / Math.max(3, power), f: () => this.stick(px, y, pz, nx, 0, nz, size, t < 0.45 ? randi(7, 8) : t < 0.55 ? 14 : randi(3, 4)) }); }
  },
  // lumps that fly, slap down and stay
  // kind: 'head' for skull, brain, teeth and eyes, 'torso' for organs; otherwise meat and splinters of bone
  gibs(p, n, vel = null, speed = 3.5, size = 0.04, kind = '') {
    if (!Settings.gore) return; for (let i = 0; i < n; i++) { const k = this.gI = (this.gI + 1) % GIBS, o = this.gL[k] || (this.gL[k] = { p: new V3(), v: new V3(), q: new THREE.Quaternion(), w: new V3(), s: new V3() }), u = Math.random(), z = size * rand(0.5, 1.5); o.p.copy(p).add(_a.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.08)); o.v.set(rand(-1, 1), rand(0.1, 1.3), rand(-1, 1)).multiplyScalar(speed); if (vel) o.v.add(vel); o.q.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); o.w.set(rand(-12, 12), rand(-12, 12), rand(-12, 12)); o.t = 0; o.life = rand(11, 18); o.rest = false; o.hit = 0; if (u < 0.16) o.s.set(z * 0.3, z * 0.3, z * 1.5); else o.s.set(z * rand(0.7, 1.2), z * rand(0.6, 1), z * rand(0.7, 1.3)); let c = u < 0.16 ? '#c9b58c' : u < 0.42 ? '#4a0608' : u < 0.62 ? '#9a4a34' : '#7a0c10';
      if (kind === 'head') { if (i < 2) { o.s.setScalar(0.0165); c = '#e8ded0'; } else if (u < 0.4) { o.s.set(z * 1.1, z * 0.25, z * 0.9); c = '#cdbb98'; } else if (u < 0.55) { o.s.setScalar(0.007); c = '#e6dcc0'; } else if (u < 0.85) c = '#b06a62'; }
      else if (kind === 'torso' && i < 5) { const O = ORGANS[i]; o.s.set(O[1], O[2], O[3]).multiplyScalar(rand(0.85, 1.1)); c = O[0]; }
      this.gb.setColorAt(k, _c.set(c).multiplyScalar(rand(0.7, 1.1))); } this.gb.instanceColor.needsUpdate = true;
  },
  // a pool that keeps spreading for as long as it is fed
  pool(x, y, z, size, rate = 0.3) { if (!Settings.gore) return; const i = this.decal(x, y, z, 0.12, randi(0, 2)); if (i === undefined) return; this.grow.push({ i, s: 0.12, to: size, r: rate, m: new THREE.Matrix4().copy(this.dI2) }); if (this.grow.length > 40) this.grow.shift(); this.soak(x, z, 1); this.soak(x + size * 0.3, z, 0.8); this.soak(x - size * 0.3, z, 0.8); this.soak(x, z + size * 0.3, 0.8); this.soak(x, z - size * 0.3, 0.8); },
  // ground wet enough to track blood out of
  soak(x, z, k) { const c = Math.floor(x * 1.7) * 8192 + Math.floor(z * 1.7); this.wet.set(c, Math.min(3, (this.wet.get(c) || 0) + k)); if (this.wet.size > 900) this.wet.delete(this.wet.keys().next().value); }, wetAt(x, z) { return this.wet.get(Math.floor(x * 1.7) * 8192 + Math.floor(z * 1.7)) || 0; },
  smoke(p, n = 6, col = '#8a8a90', size = 1, up = 0.6, a = 0.42) { for (let i = 0; i < n; i++) { const q = this.nor.add(); q.p.copy(p).add(_a.set(rand(-1, 1), rand(-0.4, 0.6), rand(-1, 1)).multiplyScalar(0.3 * size)); q.v.set(rand(-1, 1), rand(0.1, 1) * up, rand(-1, 1)).multiplyScalar(1.5 * size); q.c.set(col); q.k = SMOKE; q.s0 = 0.4 * size; q.s1 = rand(1.2, 2.1) * size; q.drag = 2.4; q.life = rand(0.5, 1.2); q.a = a; q.rot = rand(0, TAU); q.vr = rand(-1, 1); } },
  dust(p, n = 6, k = 1) { this.smoke(p, n, this.dustCol || '#8a7a68', 0.55 * k, 0.35, 0.3); },
  flame(x, y, z, s = 1, col) { const q = this.add.add(); q.p.set(x, y, z); q.v.set(rand(-0.15, 0.15), rand(1.1, 2.1), rand(-0.15, 0.15)).multiplyScalar(0.6 + 0.4 * s); q.c.set(col || (Math.random() < 0.3 ? '#ffb040' : '#ff5a14')).multiplyScalar(rand(0.7, 1.5)); q.k = SMOKE; q.s0 = 0.62 * s; q.s1 = 0.1 * s; q.life = rand(0.4, 0.8); q.rot = rand(0, TAU); q.vr = rand(-2, 2); q.turb = 4; q.fade = 0.8;
    if (Math.random() < 0.14) { const e = this.add.add(); e.p.set(x, y + 0.3, z); e.v.set(rand(-0.6, 0.6), rand(1.5, 3), rand(-0.6, 0.6)); e.c.set(col || '#ff8a2a').multiplyScalar(5); e.s0 = 0.035; e.s1 = 0.01; e.life = rand(0.8, 2); e.turb = 9; } },
  aura(p, col, r = 0.5, n = 1) { for (let i = 0; i < n; i++) { const q = this.add.add(), a = rand(0, TAU); q.p.set(p.x + Math.cos(a) * r, p.y + rand(0, 1.5), p.z + Math.sin(a) * r); q.v.set(0, rand(0.8, 2), 0); q.c.set(col).multiplyScalar(1.4); q.k = Math.random() < 0.6 ? SMOKE : SOFT; q.s0 = q.k === SMOKE ? 0.4 : 0.07; q.s1 = 0.05; q.life = rand(0.3, 0.7); q.rot = rand(0, TAU); q.turb = 5; } },
  leaves(p, n, col) { for (let i = 0; i < n; i++) { const q = this.nor.add(); q.p.copy(p).add(_a.set(rand(-1, 1), rand(-0.5, 0.8), rand(-1, 1)).multiplyScalar(0.5)); q.v.set(rand(-3, 3), rand(0.5, 3.5), rand(-3, 3)); q.c.set(col); q.k = LEAF; q.s0 = q.s1 = rand(0.07, 0.13); q.g = 2.5; q.drag = 2; q.turb = 8; q.life = rand(1, 2.4); q.rot = rand(0, TAU); q.vr = rand(-7, 7); q.fade = 0.4; } },
  chunks(p, n, col, vel = null, size = 0.1, speed = 4, metal = false) { for (let i = 0; i < n; i++) { const k = this.chI = (this.chI + 1) % CH, o = this.chL[k] || (this.chL[k] = { p: new V3(), v: new V3(), q: new THREE.Quaternion(), w: new V3(), s: new V3() }); o.p.copy(p); o.v.set(rand(-1, 1), rand(0.2, 1.3), rand(-1, 1)).multiplyScalar(speed); if (vel) o.v.add(vel); o.q.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); o.w.set(rand(-14, 14), rand(-14, 14), rand(-14, 14)); const z = size * rand(0.5, 1.4); o.s.set(z * rand(0.5, 1), metal ? z * 0.12 : z * rand(0.5, 1), z * rand(0.6, 1.8)); o.t = 0; o.life = rand(3, 5); this.ch.setColorAt(k, _c.set(col).multiplyScalar(rand(0.75, 1.15))); } this.ch.instanceColor.needsUpdate = true; },
  decal(x, y, z, size, type = 0, scorch = 0, along = null, a = 0) { // along: which way it was travelling
    if (!Settings.gore && !scorch) return; const w = this.world; if (!w) return;
    if (y > w.height(x, z) + 0.05) _a.set(0, 1, 0); else w.normalAt(x, z, _a); if (_a.y < 0.5) return; if (along && type >= 5) _q2.setFromAxisAngle(UP, Math.atan2(-along.z, along.x)); else _q2.setFromAxisAngle(UP, rand(0, TAU)); _q.setFromUnitVectors(UP, _a).multiply(_q2); if (!scorch && size > 0.22 && type < 12) this.soak(x, z, size * 0.55); const lift = 0.01 + Math.random() * 0.004; return this.paint(_m.compose(_b.set(x + _a.x * lift, y + lift, z + _a.z * lift), _q, _s.set(size, 1, size)), size, type, a || (scorch ? 0.75 : rand(0.86, 1)), scorch);
  },
  // on anything upright: n is the way the surface faces, and runs point down
  stick(x, y, z, nx, ny, nz, size, type) { if (!Settings.gore) return; _a.set(nx, ny, nz).normalize(); _f.set(0, 1, 0).addScaledVector(_a, -_a.y); if (_f.lengthSq() < 0.01) _f.set(1, 0, 0); _f.normalize(); if (type < 7 || type > 14) { _q2.setFromAxisAngle(_a, rand(0, TAU)); _f.applyQuaternion(_q2); } _r.crossVectors(_f, _a).normalize(); _m.makeBasis(_r, _a, _f.negate()).scale(_s.set(size, 1, size)).setPosition(x + nx * 0.012, y, z + nz * 0.012); return this.paint(_m, size, type, 1, 0); },
  foot(x, y, z, yaw, left, a) { if (!Settings.gore) return; _q2.setFromAxisAngle(UP, yaw); _m.compose(_b.set(x, y + 0.013, z), _q2, _s.set(0.36, 1, 0.36)); this.paint(_m, 0.3, left ? 12 : 13, a, 0); },
  paint(m, size, type, a, scorch) {
    let i; if (size > 0.45) { i = this.dB; this.dB = (i + 1) % BIG; } else { i = BIG + this.dI; this.dI = (this.dI + 1) % (DEC - BIG); } this.dec.count = Math.max(this.dec.count, i + 1); this.dec.setMatrixAt(i, m); this.dI2 = m; this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i); if (this.grow.length) this.grow = this.grow.filter((g) => g.i !== i);
    const o = i * 4; this.dA.array[o] = type; this.dA.array[o + 1] = a; this.dA.array[o + 2] = scorch; return i;
  },
  ring(p, r0, r1, col, life = 0.4, o = {}) { const r = this.rings[this.rI = (this.rI + 1) % RINGS]; r.q.position.copy(p); r.r0 = r0; r.r1 = r1; r.t = 0; r.life = life; r.bill = o.bill; if (!o.bill) r.q.rotation.set(-Math.PI / 2, 0, 0); r.u.uC.value.set(col).multiplyScalar(o.k || 2); r.u.uW.value = o.w || 0.16; r.a = o.a || 1; r.q.visible = true; },
  light(p, k, col, dur = 0.2) { if (k < this.lt.k * 0.6) return; Gfx.sparkLight.position.copy(p); Gfx.sparkLight.color.set(col); this.lt.k = k; this.lt.t = 0; this.lt.dur = dur; },
  // floating words, drawn by the HUD
  text(p, s, col = '#fff', size = 22, o = {}) { this.texts.push({ p: p ? new V3(p.x, p.y, p.z) : null, s, col, size, t: 0, life: o.life || 1, vy: o.vy === undefined ? 0.5 : o.vy, font: o.font, bubble: o.bubble, y: o.y || 0 }); if (this.texts.length > 14) this.texts.shift(); },
  lensBlood(n = 5) { if (!Settings.gore) return; for (let i = 0; i < n; i++) { const a = rand(0, TAU), r = rand(0.3, 0.62); this.lens.push({ x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r, s: rand(0.05, 0.16), rot: rand(0, TAU), k: randi(0, 2), t: 0, life: rand(2.6, 5.5), run: Math.random() < 0.55 ? rand(0.03, 0.13) : 0, w: rand(0.6, 1.5) }); } if (this.lens.length > 34) this.lens.splice(0, this.lens.length - 34); },

  update(dt, world) {
    this.world = world; this.add.step(dt, world); this.nor.step(dt, world); Guts.update(dt, world);
    if (this.late.length) { const l = this.late; this.late = []; for (const q of l) if ((q.t -= dt) <= 0) q.f(); else this.late.push(q); }
    for (const g of this.grow) if (g.s < g.to) { g.s = Math.min(g.to, g.s + g.r * dt * (1.15 - g.s / g.to)); const e = _m.copy(g.m).elements, k = g.s / 0.12; for (const c of [0, 1, 2, 8, 9, 10]) e[c] *= k; this.dec.setMatrixAt(g.i, _m); this.lo = Math.min(this.lo, g.i); this.hi = Math.max(this.hi, g.i); } if (this.grow.length && this.grow[0].s >= this.grow[0].to - 1e-3) this.grow.shift();
    if (this.hi >= this.lo) { const M = this.dec.instanceMatrix, n = this.hi - this.lo + 1; M.clearUpdateRanges(); M.addUpdateRange(this.lo * 16, n * 16); M.needsUpdate = true; this.dA.clearUpdateRanges(); this.dA.addUpdateRange(this.lo * 4, n * 4); this.dA.needsUpdate = true; this.lo = 1e9; this.hi = -1; }
    let gy = false; for (let i = 0; i < this.gL.length; i++) { const o = this.gL[i]; if (!o || o.t >= o.life) continue; o.t += dt; const f = clamp((o.life - o.t) * 1.5, 0, 1); if (o.rest && f >= 1) continue; gy = true; if (!o.rest) { o.v.y -= 17 * dt; o.p.addScaledVector(o.v, dt); const a = o.w.length(); if (a > 0.05) o.q.premultiply(_q.setFromAxisAngle(_a.copy(o.w).divideScalar(a), a * dt)); const g = world ? world.groundAt(o.p.x, o.p.z, o.p.y + 0.4) + o.s.y * 0.55 : -99; if (o.p.y < g) { o.p.y = g; if (!o.hit && world) { o.hit = 1; this.decal(o.p.x, g, o.p.z, rand(0.16, 0.42), randi(3, 6), 0, o.v); if (o.v.y < -2) Sound.at(o.p, 'splat', 0.8); } o.v.y *= -0.12; o.v.x *= 0.42; o.v.z *= 0.42; o.w.multiplyScalar(0.3); if (o.v.lengthSq() < 0.15) o.rest = true; } else if (Math.random() < dt * 14) this.drop(o.p, o.v.x * 0.4, o.v.y * 0.4, o.v.z * 0.4, 0.008); } this.gb.setMatrixAt(i, _m.compose(o.p, o.q, _s.copy(o.s).multiplyScalar(f))); } if (gy) this.gb.instanceMatrix.needsUpdate = true;
    for (const t of this.texts) { t.t += dt; if (t.p) t.p.y += t.vy * dt; } this.texts = this.texts.filter((t) => t.t < t.life); for (const l of this.lens) l.t += dt; this.lens = this.lens.filter((l) => l.t < l.life);
    for (const r of this.rings) if (r.q.visible) { r.t += dt; const u = r.t / r.life; if (u >= 1) { r.q.visible = false; continue; } const e = 1 - (1 - u) ** 2.4, s = lerp(r.r0, r.r1, e); r.q.scale.set(s, s, s); r.u.uA.value = (1 - u) * r.a; if (r.bill) r.q.quaternion.copy(Gfx.camera.quaternion); }
    for (const s of this.streaks) if (s.q.visible) { s.t += dt; const u = s.t / s.life; if (u >= 1) { s.q.visible = false; continue; } s.q.position.addVectors(s.a, s.b).multiplyScalar(0.5); const x = _a.subVectors(s.b, s.a), L = x.length(); x.divideScalar(L || 1); const z = _b.subVectors(Gfx.camera.position, s.q.position); const y = z.clone().cross(x).normalize(); z.crossVectors(x, y); s.q.quaternion.setFromRotationMatrix(_m.makeBasis(x, y, z)); s.q.scale.set(L, s.w * 6 * (1 - u * 0.7), 1); s.u.uA.value = (1 - u) ** 1.5; }
    if (this.lt.k > 0) { this.lt.t += dt; const u = this.lt.t / this.lt.dur; Gfx.sparkLight.intensity = u >= 1 ? 0 : this.lt.k * (1 - u) ** 2; if (u >= 1) this.lt.k = 0; }
    let any = false; for (let i = 0; i < this.chL.length; i++) { const o = this.chL[i]; if (!o || o.t >= o.life) continue; any = true; o.t += dt; o.v.y -= 17 * dt; o.p.addScaledVector(o.v, dt); const a = o.w.length(); if (a > 0.05) o.q.premultiply(_q.setFromAxisAngle(_a.copy(o.w).divideScalar(a), a * dt)); const g = world ? world.groundAt(o.p.x, o.p.z, o.p.y + 0.4) + o.s.y * 0.5 : -99; if (o.p.y < g) { o.p.y = g; o.v.y *= -0.35; o.v.x *= 0.6; o.v.z *= 0.6; o.w.multiplyScalar(0.55); } const k = o.t > o.life ? 0 : clamp((o.life - o.t) * 2, 0, 1); this.ch.setMatrixAt(i, _m.compose(o.p, o.q, _s.copy(o.s).multiplyScalar(k))); } if (any) this.ch.instanceMatrix.needsUpdate = true;
  },
};
