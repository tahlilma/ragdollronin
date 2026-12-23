// Everything that flies, rolls or erupts: arrows, blades, foxfire, boulders, shockwaves, tornadoes and marked ground.
import * as THREE from 'three';
import { TAU, clamp, lerp, rand, damp, yawOf, angDiff } from './util.js';
import { Gfx, U, uber } from './gfx.js';
import { GB } from './geo.js';
import { rockGeo } from './props.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { G } from './state.js';

const V3 = THREE.Vector3, Y = new V3(0, 1, 0), a_ = new V3(), b_ = new V3(), c_ = new V3(), q_ = new THREE.Quaternion();
let R = null;
function res() { // shared geometry and materials, built once
  if (R) return R; const mk = (f) => { const b = new GB(); f(b); return b.build(); };
  R = { mat: uber({ detail: 3, bump: 0.002, tone: 0.3, rim: 0.5 }), stone: uber({ detail: 1.2, bump: 0.03, tone: 0.8 }),
    arrow: mk((b) => { b.mat('#8a6a44', 0.8).cyl(0.009, 0.009, 0.84, 0, 0, 0, 0, 0, 0, 6).mat('#dfe6ea', 0.25, 1).cyl(0.02, 0.001, 0.1, 0, 0.47, 0, 0, 0, 0, 4).mat('#f0e8d8', 0.9); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; b.box(0.05, 0.16, 0.004, Math.cos(a) * 0.03, -0.34, Math.sin(a) * 0.03, 0, -a, 0, 0.001); } }),
    shuriken: mk((b) => { b.mat('#c4d0d8', 0.22, 1); for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; b.rod([Math.cos(a) * 0.02, 0, Math.sin(a) * 0.02], [Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15], 0.03, 0.001, 4); } b.mat('#8fe8ff', 0.4, 0, 2).sph(0.022, 0, 0, 0, 1, 0.6, 1); }),
    feather: mk((b) => { b.mat('#cfe2f2', 0.25, 0.85).box(0.1, 0.5, 0.012, 0, 0, 0, 0, 0, 0, 0.005).mat('#ffffff', 0.2, 1, 0.8).cyl(0.05, 0.001, 0.2, 0, 0.34, 0, 0, 0, 0, 4).mat('#c23a2a', 0.8).box(0.06, 0.1, 0.02, 0, -0.27, 0, 0, 0, 0, 0.004); }),
    orb: mk((b) => { b.mat('#4ab4ff', 0.5, 0, 4.5).sph(0.105, 0, 0, 0); }), orbH: mk((b) => { b.mat('#ff58b8', 0.5, 0, 4.5).sph(0.105, 0, 0, 0); }), wave: null, boulder: new GB().mat('#8a7a6c', 0.92).add(rockGeo(3)).build() };
  { // a crescent of light for sword waves
    const g = new THREE.BufferGeometry(), p = [], u = [], ix = [], n = 22; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, a = t * 1.45, w = 0.42 * (1 - t * t); for (const e of [0, 1]) { p.push(Math.sin(a) * (1.05 - e * w * 0.4), 0, -Math.cos(a) * 1.05 + e * w * 1.5 + 0.9); u.push((t + 1) / 2, e); } if (i) { const o = i * 2; ix.push(o - 2, o - 1, o, o - 1, o + 1, o); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); R.wave = g;
    R.waveM = (col) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(col).multiplyScalar(3) }, uTime: U.uTime, uA: { value: 1 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform vec3 uC; uniform float uTime, uA; void main() { float e = pow(1.0 - vUv.y, 1.6), t = vUv.x * (1.0 - vUv.x) * 4.0; gl_FragColor = vec4(uC * (0.5 + 1.6 * smoothstep(0.35, 0.0, vUv.y)), e * smoothstep(0.0, 0.3, t) * uA * (0.85 + 0.15 * sin(uTime * 40.0 + vUv.x * 30.0))); }' });
    R.wB = R.waveM('#8fd8ff'); R.wR = R.waveM('#ff4a3a');
  }
  R.ringM = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color() }, uA: { value: 1 }, uTime: U.uTime, uN: U.uNoise }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform vec3 uC; uniform float uA, uTime; uniform sampler2D uN; void main() { float n = texture2D(uN, vec2(vUv.x * 14.0, vUv.y * 0.5 - uTime * 1.6)).r, n2 = texture2D(uN, vec2(vUv.x * 31.0 + 0.4, vUv.y - uTime * 2.6)).r; float f = smoothstep(0.1, 0.75, n * 0.7 + n2 * 0.6 - vUv.y * 0.95); f += smoothstep(0.22, 0.0, vUv.y) * 0.7; gl_FragColor = vec4(uC * (0.7 + 1.6 * f), f * uA); }' });
  R.cyl = new THREE.CylinderGeometry(1, 1, 1, 72, 1, true).translate(0, 0.5, 0);
  R.disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); R.discM = (col) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(col) }, uK: { value: 0 }, uA: { value: 1 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform vec3 uC; uniform float uK, uA; void main() { float r = length(vUv); if (r > 1.0) discard; float e = smoothstep(0.93, 0.98, r), f = smoothstep(uK, uK - 0.12, r) * 0.32, a = atan(vUv.y, vUv.x); e *= 0.7 + 0.3 * step(0.0, sin(a * 12.0)); gl_FragColor = vec4(uC * 2.6, (e + f) * uA); }' });
  return R;
}
export const warmShots = (scene) => { // draw one of each off to the side so nothing compiles mid-fight
  const r = res(), l = []; for (const [g, m] of [[r.arrow, r.mat], [r.boulder, r.stone], [r.wave, r.wB], [r.cyl, r.ringM()], [r.disc, r.discM('#fff')]]) { const q = new THREE.Mesh(g, m); q.position.set(0, -300, 0); q.frustumCulled = false; scene.add(q); l.push(q); } return () => l.forEach((q) => scene.remove(q)); };

class Thing { // shared lifetime handling
  constructor(p) { this.pos = p.clone(); this.t = 0; this.team = 0; this.dead = false; this.meshes = []; }
  mesh(g, m, s = 1) { const q = new THREE.Mesh(g, m); q.scale.setScalar(s); q.position.copy(this.pos); q.frustumCulled = false; Gfx.scene.add(q); this.meshes.push(q); return q; }
  kill() { if (this.dead) return; this.dead = true; for (const m of this.meshes) { Gfx.scene.remove(m); if (m.userData.own) m.material.dispose(); } }
}
const CFG = {
  arrow: { r: 0.1, dmg: 1, g: 6, name: 'an arrow', col: '#ffe8c0', geo: 'arrow', cut: true, kb: 3 },
  shuriken: { r: 0.12, dmg: 1, g: 1.5, name: 'a shuriken', col: '#a8e8ff', geo: 'shuriken', cut: true, kb: 3 },
  feather: { r: 0.14, dmg: 1, g: 0, name: 'an iron feather', col: '#bfe4ff', geo: 'feather', cut: true, kb: 3.5 },
  orb: { r: 0.24, dmg: 1, g: 0, name: 'foxfire', col: '#6ac8ff', geo: 'orb', cut: true, homing: 1.5, kb: 4 },
  boulder: { r: 0.8, dmg: 2, g: 12, name: 'a boulder', col: '#c08a60', geo: 'boulder', cut: true, heavy: true, unblock: true, kick: true, kb: 9 },
  wave: { r: 0.5, dmg: 1, g: 0, name: 'a cutting wind', col: '#8fd8ff', geo: 'wave', kb: 6 },
};
export class Shot extends Thing {
  constructor(kind, p, v, o = {}) {
    super(p); const r = res(), c = CFG[kind]; this.kind = kind; this.c = c; this.vel = v.clone(); this.src = o.src || null; this.dmg = o.dmg || c.dmg; this.r = o.r || c.r; this.life = o.life || 6; this.g = o.g === undefined ? c.g : o.g; this.homing = o.homing === undefined ? c.homing : o.homing; this.cuttable = c.cut; this.kickable = c.kick; this.name = o.name || c.name; this.roll = o.roll || 0; this.prev = p.clone(); this.max = v.length(); this.delay = o.delay || 0; this.hold = o.hold || null; this.w = o.w || 1; this.cue = o.cue || 0;
    this.m = this.mesh(kind === 'orb' && o.pink ? r.orbH : r[c.geo], kind === 'boulder' ? r.stone : kind === 'wave' ? (o.red ? r.wR : r.wB) : r.mat, kind === 'boulder' ? 0.85 * (o.size || 1) : kind === 'wave' ? 1.15 * this.w : 1); this.m.castShadow = kind !== 'wave' && kind !== 'orb'; this.pink = o.pink; this.orient();
  }
  orient() {
    const m = this.m; m.position.copy(this.pos); if (this.kind === 'boulder') { m.rotation.x += 0.09; m.rotation.z += 0.05; return; } if (this.kind === 'shuriken') { m.rotation.set(0.25, this.t * 34, 0.15); return; } if (this.kind === 'orb') return;
    if (this.kind === 'wave') { m.rotation.order = 'YXZ'; m.rotation.set(0, yawOf(this.vel.x, this.vel.z), this.roll); return; } m.quaternion.setFromUnitVectors(Y, a_.copy(this.vel).normalize()); if (this.kind === 'feather') m.quaternion.multiply(q_.setFromAxisAngle(Y, this.t * 14));
  }
  update(dt) {
    this.t += dt; if (this.t > this.life) { if (this.kind === 'orb') FX.glow(this.pos, 0.8, this.c.col, 0.2, 2); return this.kill(); }
    if (this.hold) { if (this.hold(this, dt)) { this.orient(); this.ember(dt); return; } this.hold = null; this.prev.copy(this.pos); }
    const P = G.player; if (this.homing && this.team === 0 && P && !P.dead && this.t < 4.5) { P.centre(a_).sub(this.pos); const s = this.vel.length(); a_.normalize(); b_.copy(this.vel).divideScalar(s || 1).lerp(a_, damp(this.homing, dt)).normalize(); this.vel.copy(b_).multiplyScalar(s); }
    this.vel.y -= this.g * dt; this.prev.copy(this.pos); this.pos.addScaledVector(this.vel, dt); if (this.kind === 'wave') { const h = G.world.level(this.pos.x, this.pos.z) + 0.95; this.pos.y += (h - this.pos.y) * damp(12, dt); }
    this.orient(); this.ember(dt); if (this.cue && this.team === 0 && P && !P.dead && (this.pos.distanceTo(P.centre(a_)) - 0.4) / this.vel.length() < this.cue) { this.cue = 0; FX.glint(this.pos, '#fff6d8', 0.8); Sound.at(this.pos, 'tell'); } // now
    if (this.team === 0) this.vsPlayer(); else this.vsFoes(); if (this.dead) return;
    const h = this.t > 0.05 && this.kind !== 'wave' && G.world.hitSeg(this.prev, this.pos); if (h || (this.kind === 'wave' && this.t > 0.2 && G.world.edge(this.pos.x, this.pos.z) > 1.5)) this.land(h);
    if (G.mode !== 'pvp' && this.pos.y < G.world.baseY(this.pos.x, this.pos.z) - 14) this.kill();
  }
  ember(dt) {
    const c = this.pink ? '#ff80c8' : this.c.col; if (this.kind === 'orb') { if (Math.random() < dt * 55) { const q = FX.add.add(); q.p.copy(this.pos).add(a_.set(rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.1, 0.1))); q.v.set(rand(-0.3, 0.3), rand(0.4, 1.3), rand(-0.3, 0.3)); q.c.set(c).multiplyScalar(1.3); q.k = 1; q.s0 = 0.55; q.s1 = 0.1; q.life = 0.4; q.rot = rand(0, 6); } if (Math.random() < dt * 25) FX.glow(this.pos, 0.42, c, 0.12, 1.6); }
    else if (this.kind !== 'boulder' && this.kind !== 'wave') { const q = FX.add.add(); q.p.copy(this.pos); q.v.copy(this.vel).multiplyScalar(0.02); q.c.set(this.team ? '#ffe08a' : c).multiplyScalar(this.team ? 2.4 : 0.9); q.s0 = 0.075; q.s1 = 0.01; q.life = this.team ? 0.28 : 0.16; } else if (this.kind === 'boulder' && Math.random() < dt * 20) FX.dust(this.pos, 1, 0.8);
  }
  // nearest approach of this frame's path to an upright body
  near(x, y0, y1, z, r) { a_.subVectors(this.pos, this.prev); const L2 = a_.x * a_.x + a_.z * a_.z || 1e-6, t = clamp(((x - this.prev.x) * a_.x + (z - this.prev.z) * a_.z) / L2, 0, 1); c_.copy(this.prev).addScaledVector(a_, t); return c_.y > y0 - this.r && c_.y < y1 + this.r && Math.hypot(c_.x - x, c_.z - z) < r + this.r; }
  vsPlayer() {
    const P = G.player; if (!P || P.dead || this.spent) return; let hit; if (this.kind === 'wave') { const s = this.vel.length() || 1, dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z, f = (dx * this.vel.x + dz * this.vel.z) / s, l = Math.abs(dx * this.vel.z - dz * this.vel.x) / s; hit = Math.abs(f) < 0.75 && l < (Math.abs(Math.sin(this.roll)) > 0.7 ? 0.55 : 1.25) * this.w && P.pos.y - G.world.level(this.pos.x, this.pos.z) < 1.35; } else hit = this.near(P.pos.x, P.pos.y, P.pos.y + 1.75, P.pos.z, 0.3); if (!hit) { if (!this.heard && this.kind !== 'orb' && this.kind !== 'wave' && this.kind !== 'boulder' && this.vel.lengthSq() > 120 && c_.distanceToSquared(P.eye) < 2.6 && a_.dot(b_.subVectors(P.eye, this.pos)) < 0) { this.heard = true; Sound.at(this.pos, 'flyby'); } return; }
    const back = b_.copy(this.vel).normalize(), r = P.receive({ x: P.pos.x - back.x * 2, z: P.pos.z - back.z * 2, dmg: this.dmg, name: this.name, unblock: this.c.unblock, heavy: this.c.heavy, kb: this.c.kb, shot: this, p: null });
    if (r === 'block') { FX.chunks(this.pos, 3, '#8a7050', null, 0.05, 2.5); this.kill(); } else if (r === 'hit') { if (this.kind === 'wave') this.spent = true; else { if (this.kind === 'boulder') this.burst(); this.kill(); } } else if (r === 'dash') this.spent = true;
  }
  vsFoes() { for (const f of G.targets()) { if (f === this.skip || f.dead) continue; if (this.near(f.pos.x, f.pos.y, f.pos.y + f.h, f.pos.z, f.r + (this.kind === 'wave' ? 0.9 : 0.25))) { const d = b_.copy(this.vel).normalize().clone(); f.takeCut({ dmg: this.dmg + 1 + (this.boost || 0), kind: 'shot', dir: d, p: this.pos.clone(), rho: 0, from: G.player, away: new V3(d.x, 0, d.z), shot: this.kind }); FX.parryBurst(this.pos, 0.5, this.c.col); this.kill(); return; } } }
  // sent back where it came from
  reflect(p) { this.team = 1; this.t = 0; this.life = 4; this.homing = 0; this.g = Math.min(this.g, 1); this.spent = false; const s = Math.max(24, this.max * 1.5), t = this.src && !this.src.dead ? this.src : p.target(30, 0.5); const d = t ? a_.set(t.pos.x, t.pos.y + t.h * 0.6, t.pos.z).sub(this.pos).normalize() : a_.copy(p.look); this.vel.copy(d).multiplyScalar(s); this.prev.copy(this.pos); FX.text(this.pos, 'RETURNED', '#bff0ff', 18); }
  onCut(p) { // knocked out of the air by a swing
    if (this.dead) return; if (this.kind === 'boulder') { this.burst(); Sound.at(this.pos, 'boom', 0.7); G.stop(0.07); G.shake(0.4); p.vm.pos.kick(4); FX.text(this.pos, 'SPLIT', '#ffd9a0', 22, { font: 'mincho' }); p.ki = Math.min(100, p.ki + 10); this.kill(); return; }
    FX.spark(this.pos, 14, p.look, 1.1, 6, this.kind === 'orb' ? this.c.col : '#ffd9a0'); if (this.kind === 'orb') { FX.glow(this.pos, 1.4, this.c.col, 0.18, 3); Sound.at(this.pos, 'poof'); } else { FX.chunks(this.pos, 3, this.kind === 'arrow' ? '#8a6a44' : '#c4d0d8', null, 0.07, 3, this.kind !== 'arrow'); Sound.tink(); } G.stop(0.025); p.ki = Math.min(100, p.ki + 4); this.kill();
  }
  burst() { FX.chunks(this.pos, 16, '#8a7466', b_.copy(this.vel).multiplyScalar(0.2).clone(), 0.24, 5); FX.smoke(this.pos, 8, '#8a7a6c', 1.3); }
  land(h) { const g = h && h.solid && h.solid.rig; if (g && g.hit) { const p = this.pos.clone(); if (h) p.lerpVectors(this.prev, this.pos, h.t); g.hit('shot', b_.copy(this.vel).normalize().clone(), p); if (g.k === 'screen') { this.vel.multiplyScalar(0.85); return; } } if (this.kind === 'boulder') { this.burst(); Sound.at(this.pos, 'boom', 0.8); G.shakeAt(this.pos, 0.5); FX.decal(this.pos.x, G.world.level(this.pos.x, this.pos.z), this.pos.z, 1.8, 1, 1); this.kill(); return; } if (this.kind === 'wave' || this.kind === 'orb') { FX.spark(this.pos, 10, null, 1, 4, this.c.col); this.kill(); return; } Sound.at(this.pos, 'thunk'); if (h) this.pos.lerpVectors(this.prev, this.pos, h.t); FX.spark(this.pos, 4, null, 1, 3); this.m.position.copy(this.pos); if (!this.stuck) { this.stuck = true; G.stuck.push({ t: 0, life: 6, s: this }); this.dead = true; } }
}
// a ring that races outward along the ground: jump it
export class Shock extends Thing {
  constructor(p, o = {}) { super(p); this.pos.y = G.world.level(p.x, p.z); this.speed = o.speed || 11; this.R = o.r0 || 0.8; this.max = o.max || 17; this.dmg = o.dmg || 1; this.name = o.name || 'a shockwave'; this.high = o.h || 0.75; this.done = false; this.pos.y = G.world.groundAt(p.x, p.z, p.y + 1.2); this.kb = 6; const m = res().ringM(); m.uniforms.uC.value.set(o.col || '#ff8a40').multiplyScalar(1.6); this.m = this.mesh(R.cyl, m); this.m.userData.own = true; this.m.renderOrder = 66; this.skipR = 0; }
  update(dt) { this.t += dt; const r0 = this.R; this.R += this.speed * dt; const k = 1 - this.R / this.max; if (k <= 0) return this.kill(); this.m.scale.set(this.R, this.high * (0.75 + 0.6 * k) * Math.min(1, this.t * 7), this.R); this.m.position.set(this.pos.x, this.pos.y - 0.12, this.pos.z); this.m.material.uniforms.uA.value = Math.min(1, k * 2.4); if (Math.random() < dt * 40) { const a = rand(0, TAU); FX.dust(a_.set(this.pos.x + Math.cos(a) * this.R, this.pos.y + 0.1, this.pos.z + Math.sin(a) * this.R), 1, 0.9); }
    const P = G.player; if (P.dead || this.done) return; const d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z); if (d > r0 - 0.35 && d < this.R + 0.35) { if (P.pos.y - this.pos.y > 0.5) return; const r = P.receive({ x: this.pos.x, z: this.pos.z, dmg: this.dmg, name: this.name, unblock: true, kb: this.kb, up: 4.5 }); if (r === 'hit' || r === 'dash') this.done = true; } }
}
// marked ground: a circle fills, then something comes up (or down) in it
export class Mark extends Thing {
  constructor(p, o = {}) { super(p); this.pos.y = G.world.groundAt(p.x, p.z, p.y + 2); this.r = o.r || 1.3; this.wait = o.wait || 0.9; this.k = o.k || 'arrow'; this.dmg = o.dmg || 1; this.name = o.name || 'the rain of arrows'; const m = res().discM(o.col || '#ff3020'); this.m = this.mesh(R.disc, m); this.m.userData.own = true; this.m.position.y = this.pos.y + 0.04; this.m.scale.set(this.r, 1, this.r); this.m.renderOrder = 12; G.world.normalAt(p.x, p.z, a_); this.m.quaternion.setFromUnitVectors(Y, a_); }
  update(dt) { this.t += dt; const u = this.t / this.wait, k = this.m.material.uniforms; k.uK.value = Math.min(1.12, u * 1.12); k.uA.value = u < 1 ? 0.4 + 0.5 * u : Math.max(0, 1 - (this.t - this.wait) * 3); if (this.k === 'arrow' && !this.fall && u > 0.72) { this.fall = []; for (let i = 0; i < 5; i++) { const q = this.mesh(R.arrow, R.mat), a = rand(0, TAU), r = Math.sqrt(Math.random()) * this.r * 0.8; q.position.set(this.pos.x + Math.cos(a) * r, this.pos.y + 11 + rand(0, 2), this.pos.z + Math.sin(a) * r); q.rotation.set(Math.PI + rand(-0.12, 0.12), 0, rand(-0.12, 0.12)); this.fall.push(q); } } if (this.fall) for (const q of this.fall) q.position.y = Math.max(this.pos.y + 0.28, q.position.y - 42 * dt);
    if (u >= 1 && !this.hit) { this.hit = true; const P = G.player, on = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z) < this.r + 0.15 && P.pos.y - this.pos.y < (this.k === 'fire' ? 2.6 : 1.8) && P.pos.y - this.pos.y > -1; if (this.k === 'fire') { for (let i = 0; i < 26; i++) { const a = rand(0, TAU), r = rand(0, this.r); FX.flame(this.pos.x + Math.cos(a) * r, this.pos.y + rand(0, 1.6), this.pos.z + Math.sin(a) * r, 1.7); } FX.light(a_.copy(this.pos).setY(this.pos.y + 1.4), 24, '#ff7a30', 0.4); Sound.at(this.pos, 'fire1'); Sound.at(this.pos, 'boom', 0.5); FX.decal(this.pos.x, this.pos.y, this.pos.z, this.r * 1.6, 0, 1); } else if (this.k === 'arrow') { Sound.at(this.pos, 'thunk'); FX.dust(this.pos, 3, 0.8); } if (on) P.receive({ x: this.pos.x, z: this.pos.z, dmg: this.dmg, name: this.name, unblock: true, kb: 3, up: this.k === 'fire' ? 5 : 0 }); }
    if (this.t > this.wait + (this.k === 'arrow' ? 2.4 : 0.5)) this.kill(); }
}
export class Tornado extends Thing {
  constructor(p, o = {}) { super(p); this.src = o.src; this.life = o.life || 7; this.sp = o.speed || 3.4; this.cd = 0.5; this.vx = 0; this.vz = 0; this.phase = rand(0, 6); }
  update(dt) { this.t += dt; this.cd -= dt; if (this.t > this.life || (this.src && this.src.dead)) return this.kill(); const P = G.player, dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, k = damp(1.1, dt); this.vx += ((dx / d) * this.sp - this.vx) * k; this.vz += ((dz / d) * this.sp - this.vz) * k; this.pos.x += (this.vx + Math.cos(this.t * 2 + this.phase) * 1.1) * dt; this.pos.z += (this.vz + Math.sin(this.t * 2 + this.phase) * 1.1) * dt; this.pos.y = G.world.level(this.pos.x, this.pos.z);
    const n = Math.random() < dt * 130 ? 2 : 1; for (let i = 0; i < n; i++) { const y = rand(0, 5), r = 0.35 + y * 0.26, a = this.t * 9 + rand(0, TAU), q = FX.nor.add(); q.p.set(this.pos.x + Math.cos(a) * r, this.pos.y + y, this.pos.z + Math.sin(a) * r); q.v.set(-Math.sin(a) * 6, 1.4, Math.cos(a) * 6); q.c.set('#c8dcec'); q.k = 1; q.s0 = 0.5 + y * 0.12; q.s1 = 1 + y * 0.22; q.life = 0.34; q.a = 0.4; q.rot = rand(0, 6); q.vr = 6; }
    if (d < 4 && !P.dead && !P.plant) { P.vel.x -= (dx / d) * 9 * dt * (1 - d / 4); P.vel.z -= (dz / d) * 9 * dt * (1 - d / 4); } if (d < 1.15 && this.cd <= 0 && P.pos.y - this.pos.y < 3) { const r = P.receive({ x: this.pos.x, z: this.pos.z, dmg: 1, name: 'a tornado', unblock: true, kb: 5, up: 8.5 }); if (r === 'hit') { this.cd = 1.6; Sound.wind(); } } }
}
export const aimBallistic = (from, to, speed, g, lead) => { const P = G.player, d0 = from.distanceTo(to), t = d0 / speed; const x = to.x + (lead ? P.vel.x * t * lead : 0), z = to.z + (lead ? P.vel.z * t * lead : 0); return new V3((x - from.x) / t, (to.y - from.y) / t + 0.5 * g * t, (z - from.z) / t); };
export { angDiff, lerp };
