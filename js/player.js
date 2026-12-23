// You: movement, the sword in your hands, and everything it can do.
import * as THREE from 'three';
import { TAU, clamp, lerp, rand, smooth, damp, angDiff, easeOut, easeOut3, easeInOut, yawOf, Spring, Settings, Input } from './util.js';
import { Gfx, U, uber } from './gfx.js';
import { GB, katana } from './geo.js';
import { Figure, STYLES, basisQ, seg, ik, guard } from './figure.js';
import { FX, Trail } from './fx.js';
import { Sound } from './audio.js';
import { G } from './state.js';
import { kickRemains, hackRemains, mowRemains } from './enemies.js';

const V3 = THREE.Vector3, Qt = THREE.Quaternion, PI = Math.PI;
const SPEED = 6.6, JUMP = 7.4, EYE = 1.62;
export const FRENZY_T = 6, IAI_COST = 35, SLASH_COST = 9, THRUST_COST = 22, HOLD_T = 4.5;
/* What the boons of the hundred-man field may bend. Everywhere else these stay as they are.
 * cut, iai: extra damage; cutKi, iaiKi, dashKi: extra cost; draw: iai charge time; frail: extra damage taken; drink: a heart
 * back every so many kills; fury: frenzy length; burn: what it costs when it ends; parry: size of the window; guard: cost of
 * blocking; dash: its cooldown; speed; thrust, hold: ki of the skewer; regen: ki over time; feast: ki per kill; hp */
export const MOD = { cut: 0, iai: 0, cutKi: 0, iaiKi: 0, dashKi: 0, draw: 1, frail: 0, drink: 0, fury: FRENZY_T, burn: 0, parry: 1, guard: 1, dash: 1, speed: 1, thrust: 1, hold: 1, regen: 1, feast: 0, hp: 0 };
const PARRY = 0.19; // seconds before impact in which raising the guard is a perfect parry
const a_ = new V3(), b_ = new V3(), c_ = new V3(), d_ = new V3(), e_ = new V3(), q_ = new Qt(), q2 = new Qt(), m_ = new THREE.Matrix4(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
// the default three-hit string: down to the left, back across to the right, then straight down
const COMBO = [PI + 0.62, -0.3, -PI / 2 - 0.08];

// ---------- what you see of yourself ----------
const vmCache = {};
const vmGeo = (k, f) => vmCache[k] || (vmCache[k] = (() => { const b = new GB(); f(b); return b.build(); })());
function handGeo(e, fem) { // a gloved fist closed round the grip; the grip runs along Y
  return vmGeo((fem ? 'handF' : 'hand') + e, (b) => {
    const skin = fem ? '#dcae8a' : '#c9a07c', glove = '#2a3042', cord = '#b8323a'; if (fem) b.at(m_.makeScale(0.9, 0.96, 0.9));
    b.mat(glove, 0.72).box(0.032, 0.084, 0.07, e * 0.031, 0, 0.012, 0, e * 0.12, 0, 0.012).box(0.05, 0.08, 0.026, e * 0.012, 0, 0.036, 0, 0, 0, 0.011);
    for (let i = 0; i < 4; i++) { const y = 0.033 - i * 0.0218, r = 0.0268 - (i === 3 ? 0.002 : 0); for (let k = 0; k < 7; k++) { const a0 = 0.5 - k * 0.52, a1 = 0.5 - (k + 1) * 0.52, f = (a) => [e * Math.cos(a) * r, y - (k > 3 ? 0.001 : 0), Math.sin(a) * r - 0.002]; b.mat(k < 2 ? glove : skin, k < 2 ? 0.72 : 0.55).rod(f(a0), f(a1), 0.0112 - k * 0.0003, 0.0111 - k * 0.0003, 8); if (k > 0) b.sph(0.0114, ...f(a0), 1, 1, 1, 0, 0, 0, 8); } }
    b.mat(skin, 0.55).rod([e * 0.022, 0.03, 0.03], [e * -0.012, 0.047, 0.026], 0.0125, 0.0115, 8).rod([e * -0.012, 0.047, 0.026], [e * -0.03, 0.043, 0.004], 0.0115, 0.0095, 8).sph(0.0118, e * -0.012, 0.047, 0.026, 1, 1, 1, 0, 0, 0, 8).sph(0.0096, e * -0.03, 0.043, 0.004, 1, 1, 1, 0, 0, 0, 8);
    if (fem) b.mat(glove, 0.72).rod([e * 0.03, -0.004, 0.03], [e * 0.058, -0.022, 0.082], 0.024, 0.021, 14); else b.mat(glove, 0.72).rod([e * 0.03, -0.004, 0.03], [e * 0.052, -0.02, 0.07], 0.027, 0.03, 10).mat(cord, 0.8).tor(0.0305, 0.0045, TAU, e * 0.047, -0.016, 0.062, 0.5, e * 0.5, 0);
  });
}
function armGeo(e, fem) { // forearm, hanging down -Y from the elbow: armoured sleeve and cloth
  if (fem) return vmGeo('armF' + e, (b) => { // the sleeves are tied back: a bare arm and a bracer
    b.mat('#dcae8a', 0.52).lathe([[0.03, -0.33], [0.036, -0.27], [0.045, -0.16], [0.054, -0.07], [0.053, 0.0], [0.05, 0.05]], 0, 0, 0, 1, 1.08, 0, 0, 0, 24);
    b.mat('#2a3042', 0.8).lathe([[0.0, -0.349], [0.031, -0.348], [0.036, -0.342], [0.042, -0.27], [0.05, -0.155], [0.049, -0.15]], 0, 0, 0, 1, 1.08, 0, 0, 0, 24); guard(b, '#2a2f3e', '#d9a843', { y0: -0.165, y1: -0.336, r0: 0.0525, r1: 0.041, arc: 2, peak: 0.04, flare: 0.007, keel: 0.005, rim: 0.0026 }); // the same bracer that everybody else sees
    b.mat('#c3262f', 0.8).tor(0.0545, 0.004, TAU, 0, -0.205, 0, PI / 2, 0, 0, 1, 1.08).tor(0.0465, 0.004, TAU, 0, -0.298, 0, PI / 2, 0, 0, 1, 1.08).mat('#d9a843', 0.3, 1).sph(0.0065, 0, -0.205, -0.064, 1, 1, 1, 0, 0, 0, 8);
  });
  return vmGeo('arm' + e, (b) => {
    b.mat('#d6cfbd', 0.92).lathe([[0.034, -0.33], [0.045, -0.29], [0.052, -0.18], [0.06, -0.06], [0.07, 0.04]], 0, 0, 0).lathe([[0.084, -0.17], [0.079, -0.07], [0.074, 0.06]], 0, 0, 0.008, 0.9, 1.15).lathe([[0.068, 0.03], [0.074, -0.07], [0.08, -0.168]], 0, 0, 0.008, 0.9, 1.15);
    b.mat('#2a3042', 0.8).lathe([[0.0, -0.349], [0.036, -0.348], [0.0415, -0.341], [0.0475, -0.27], [0.054, -0.19], [0.05, -0.185]], 0, 0, 0, 1, 1.06, 0, 0, 0, 24); // the wrapped wrist that fills it
    guard(b, '#2a2f3e', '#d9a843', { y0: -0.185, y1: -0.336, r0: 0.0565, r1: 0.0435, arc: 2.4, fit: true, peak: 0.03, flare: 0.006, keel: 0.005, rim: 0.0028 });
    b.mat('#c3262f', 0.8).tor(0.0575, 0.0045, TAU, 0, -0.218, 0, PI / 2, 0, 0, 1, 1.06).tor(0.0495, 0.0045, TAU, 0, -0.3, 0, PI / 2, 0, 0, 1, 1.06).mat('#d9a843', 0.3, 1).sph(0.007, 0, -0.218, -0.067, 1, 1, 1, 0, 0, 0, 8);
  });
}
/* Seen from your own eyes a cut that turns about your eyes is just a dot, so the pivot sits beside the plane of
 * the swing and the blade leans in: the hand rides the edge of the view while the tip goes through the crosshair. */
const _n = new V3(), _d = new V3(), _g = new V3();
function fpCut(rho, phi, reach, outP, outQ, off = 0.24, tilt = 0.17) {
  const vx = Math.cos(rho), vy = Math.sin(rho); _n.set(-vy, vx, 0); if (_n.x * 0.62 - _n.y * 0.78 < 0) _n.negate(); off += 0.1 * vy * vy * clamp(0.6 - phi, 0, 1); const h = phi * 0.66 - 0.06, b = phi * 1.02, dir = (o, a) => o.set(vx * Math.sin(a), vy * Math.sin(a), -Math.cos(a));
  dir(_d, h); outP.set(_n.x * off + _d.x * reach, _n.y * off + _d.y * reach - 0.02, -0.13 + _d.z * reach); dir(_d, b); _d.multiplyScalar(Math.cos(tilt)).addScaledVector(_n, -Math.sin(tilt)); _g.set(vx * Math.cos(b), vy * Math.cos(b), Math.sin(b)); basisQ(outQ, _d, _g);
}
class ViewModel {
  constructor(style) {
    this.root = new THREE.Group(); Gfx.camera.add(this.root); this.mat = uber({ vm: true, rim: 0.55, detail: 7, bump: 0.0006, tone: 0.35 }); this.steel = uber({ vm: true, rim: 0.8, detail: 5, bump: 0.0001, tone: 0.1, env: 1.7 });
    const mk = (g, m) => { const q = new THREE.Mesh(g, m); q.matrixAutoUpdate = false; q.frustumCulled = false; q.receiveShadow = true; this.root.add(q); return q; };
    this.style = style; this.blade = mk(this.bladeGeo(0.76), this.steel); this.haR = mk(handGeo(1, style.fem), this.mat); this.haL = mk(handGeo(-1, style.fem), this.mat); this.arR = mk(armGeo(1, style.fem), this.mat); this.arL = mk(armGeo(-1, style.fem), this.mat); this.len = 0.76;
    this.legs = null; this.trail = new Trail('#d8f2ff', 0.1, 26, true); this.root.add(this.trail.mesh);
    this.p = new V3(0.2, -0.6, -0.4); this.q = new Qt(); this.tp = new V3(); this.tq = new Qt(); this.pos = new Spring(150, 17); this.sx = new Spring(140, 15); this.sy = new Spring(140, 15); this.rz = new Spring(170, 15); this.rx = new Spring(170, 15); this.lo = 0; this.kickK = 0;
  }
  bladeGeo(l) { return vmGeo('kat' + l + (this.style.hilt || ''), (b) => katana(b, l, this.style, true)); }
  setLen(l) { this.len = l; this.blade.geometry = this.bladeGeo(l); }
  addLeg(fig) { this.legs = ['thR', 'shR', 'ftR'].map((n) => { const q = new THREE.Mesh(fig.m[n].geometry, this.mat); q.matrixAutoUpdate = false; q.frustumCulled = false; q.visible = false; this.root.add(q); return q; }); }
  aim(p, d, e) { this.tp.set(...p); basisQ(this.tq, a_.set(...d).normalize(), b_.set(...e)); }
  cut(rho, phi, reach = 0.4) { fpCut(rho, phi, reach, this.tp, this.tq); }
  // rate: how briskly the hands follow the target this frame (Infinity = locked to it)
  update(dt, rate, o) {
    const k = rate === Infinity ? 1 : damp(rate, dt); this.p.lerp(this.tp, k); this.q.slerp(this.tq, k);
    const z = this.pos.update(dt), sx = this.sx.update(dt), sy = this.sy.update(dt), rz = this.rz.update(dt), rx = this.rx.update(dt); this.lo += ((o.lower || 0) - this.lo) * damp(12, dt);
    const P = a_.copy(this.p); P.x += o.bx * o.loose + sx * 0.09; P.y += o.by * o.loose + sy * 0.09 - this.lo; P.z += z * 0.1; q_.setFromEuler(eu.set(rx * 0.5 - sy * 0.35, -sx * 0.5, rz * 0.5 + o.bx * 1.2 * o.loose, 'YXZ')); const Q = q2.copy(q_).multiply(this.q);
    this.blade.matrix.compose(P, Q, c_.set(1, 1, 1)); this.wm = this.blade.matrix;
    const grip = (m, y, tilt) => m.matrix.copy(this.blade.matrix).multiply(m_.makeRotationY(tilt)).multiply(m_.makeTranslation(0, y, 0));
    grip(this.haR, -0.052, 0.25);
    const wr = b_.set(0.055, -0.022, 0.078).applyMatrix4(this.haR.matrix), el = d_; this.fore(this.arR, el.set(0.66, -0.6, 0.02), wr);
    if (o.left) { this.haL.matrix.compose(b_.set(...o.left.p), q_.setFromEuler(eu.set(...o.left.r, 'YXZ')), c_.set(1, 1, 1)); } else grip(this.haL, -0.172, -0.25);
    const wl = b_.set(-0.055, -0.022, 0.078).applyMatrix4(this.haL.matrix); this.fore(this.arL, el.set(-0.5, -0.66, 0.02), wl);
    this.haL.visible = this.arL.visible = !o.oneHand && (wl.y < 0.02 || !!o.left); // a raised left arm would only block the view
    this.trail.mesh.visible = !!this.arcOn; this.arcOn = false;
    if (this.legs) { const kk = o.kick || 0; for (const l of this.legs) l.visible = kk > 0.02; if (kk > 0.02) { const hp = b_.set(0.13, -0.78, 0.1).clone(), an = new V3(lerp(0.16, 0.03, kk), lerp(-0.95, -0.2, kk), lerp(-0.1, -0.86, kk)), pole = new V3(0.15, 0.7, -0.7).normalize(), kn = new V3(); ik(kn, hp, an, 0.44, 0.43, pole); seg(this.legs[0].matrix, hp, kn, pole, 1); seg(this.legs[1].matrix, kn, an, pole, 1); this.legs[2].matrix.compose(an, q_.setFromEuler(eu.set(1.35, 0, 0, 'YXZ')), c_.set(1, 1, 1)); } }
  }
  fore(m, el, wr) { const d = e_.subVectors(wr, el).normalize(); seg(m.matrix, a_.copy(wr).addScaledVector(d, -0.33).clone(), wr.clone(), new V3(0, 0.6, -1).normalize(), 1); m.matrix.multiply(m_.makeScale(0.8, 1, 0.8)); }
  // the ribbon behind a cut is computed from the arc itself, so it is smooth at any frame rate
  arc(rho, phi, span, reach, col, a) {
    a *= smooth(0.12, 0.5, span); this.arcOn = a > 0.02; const T = this.trail, n = T.n, A = new V3(), Q = new Qt(), X = new V3(); T.u.uCol.value.set(col); T.u.uA.value = a;
    for (let i = 0; i < n; i++) { const u = i / (n - 1); fpCut(rho, phi - span * u, reach, A, Q); X.set(0, this.len + 0.01, 0).applyQuaternion(Q).add(A); a_.set(0, this.len * 0.34, 0).applyQuaternion(Q).add(A); const o = i * 6; T.pos[o] = a_.x; T.pos[o + 1] = a_.y; T.pos[o + 2] = a_.z; T.pos[o + 3] = X.x; T.pos[o + 4] = X.y; T.pos[o + 5] = X.z; T.k[i * 4] = T.k[i * 4 + 2] = u; }
    T.flush(n);
  }
  // a point along the blade, in world space
  world(t, out) { return out.set(0, this.len * t, 0).applyMatrix4(this.wm).applyMatrix4(Gfx.camera.matrixWorld); }
  dispose() { Gfx.camera.remove(this.root); this.mat.dispose(); this.steel.dispose(); this.trail.dispose(); }
}

export class Player {
  constructor(x, z, yaw = 0, style = STYLES[Settings.body === 'f' ? 'playerF' : 'player'], gkey = style.fem ? 'playerF' : 'player') {
    const w = G.world; this.body = { pos: new V3(x, w.groundAt(x, z) + 0.02, z), vel: new V3(), r: 0.34, h: 1.72, grounded: true, wall: 0, wallN: new V3(), landV: 0 }; this.pos = this.body.pos; this.vel = this.body.vel;
    this.m = Object.assign({}, MOD, G.mods); this.skew = null; this.drunk = 0; this.yaw = yaw; this.pitch = 0; this.r = 0.34; this.h = 1.72; this.maxHp = this.hp = 5 + this.m.hp; this.ki = 100; this.kiT = 0; this.winded = 0; this.time = 0; this.dead = false; this.deadT = 0; this.invuln = 0; this.stun = 0; this.down = 0; this.coy = 0; this.air2 = true; this.airDash = true; this.dashT = 0; this.dashI = 0; this.dashCD = 0; this.dashDir = new V3();
    this.act = null; this.combo = 0; this.comboT = 0; this.buf = null; this.iaiCD = 0; this.kickCD = 0; this.blocking = false; this.blockAt = -9; this.lastTap = -9; this.window = PARRY; this.recoil = 0; this.riposte = 0; this.lust = 0; this.lustT = 0; this.frenzyT = 0; this.frenzyHeal = false; this.cracks = 0; this.broken = false; this.plant = null; this.combat = 0; this.stepD = 0; this.phase = 0; this.runK = 0; this.flick = [0, 0]; this.windV = new V3(); this.tauntT = 0; this.hurtDir = []; this.beat = 0; this.gore = 0; this.shoes = 0; this.foot = 0;
    this.cp = new Spring(170, 17); this.cy = new Spring(170, 17); this.cr = new Spring(150, 15); this.cd = new Spring(210, 20); this.fv = new Spring(200, 22); this.trauma = 0; this.eye = new V3(); this.look = new V3(0, 0, -1); this.fwd = new V3(0, 0, -1); this.leanA = 0; this.eyeH = EYE;
    this.style = style; this.fem = Sound.fem = !!style.fem; this.bledBy = 0; this.vm = new ViewModel(style);
    // your own body: seen only as a shadow, until you die
    this.fig = new Figure('player', { style, gkey, weapon: 'katana', wlen: 0.76 }).addTo(Gfx.scene); this.fig.mat.colorWrite = false; this.fig.mat.depthWrite = false; this.fig.showStrands(false); this.vm.addLeg(this.fig);
    this.vm.aim([0.2, -0.6, -0.4], [-0.2, 0.86, -0.46], [-0.1, -0.45, -0.89]); this.updateLook(); this.updateBody(0.016); this.updateCamera(0.016);
  }
  dispose() { this.vm.dispose(); this.fig.dispose(); }
  get attacking() { return this.act && this.act.k === 'slash'; }
  // how hard they are to read: used by foes deciding whether to guard
  get swinging() { return this.act && this.act.k === 'slash' && this.act.t < 0.2; }
  centre(out) { return out.set(this.pos.x, this.pos.y + 1.15, this.pos.z); }
  spend(n) { this.ki -= n; this.kiT = 0.55; if (this.ki <= 0) { this.ki = 0; this.winded = 1.25; Sound.at(null, 'poof'); FX.text(null, 'WINDED', '#9fb4c8', 20, { y: 0.16 }); } }

  // ---------- frame ----------
  update(dt) {
    this.time += dt; const w = G.world, b = this.body;
    for (const k of ['invuln', 'dashI', 'dashCD', 'iaiCD', 'kickCD', 'riposte', 'winded', 'recoil', 'combat', 'tauntT']) if (this[k] > 0) this[k] -= dt;
    if (this.dead) { this.deadT += dt; if (this.rag) { this.rag.update(dt, w); this.rag.bleed(dt); } return; }
    if (this.stun > 0) this.stun -= dt; if (this.down > 0) this.down -= dt;
    this.lustT += dt; if (this.frenzyT > 0) { this.frenzyT -= dt; this.lust = 5 * clamp(this.frenzyT / this.m.fury, 0, 1); if (this.frenzyT <= 0) this.endFrenzy(true); } else if (this.lustT > 5 && this.lust > 0) this.lust = Math.max(0, this.lust - dt * 0.45); // use it or lose it
    this.kiT -= dt; if (this.kiT <= 0) this.ki = Math.min(100, this.ki + dt * (this.blocking ? 11 : this.winded > 0 ? 44 : 33) * this.m.regen);
    if (this.gore > 0) { this.gore = Math.max(0, this.gore - dt * 0.012); if (Math.random() < dt * 5 * this.gore) FX.drop(this.vm.world(0.97, a_), rand(-0.1, 0.1), -0.2, rand(-0.1, 0.1), rand(0.005, 0.009)); }
    if (this.hp === 1 && (this.beat -= dt) <= 0) { this.beat = 0.95; Sound.heartbeat(); }
    const busy = G.inputBlocked, I = Input; this.updateLook(); if (this.skew) this.hold(dt);
    this.controls(dt, busy, I); this.move(dt, busy, I); this.actions(dt); this.updateBody(dt); this.pose(dt);
    if (w.burny && this.pos.y < w.lavaY(this.pos) + 0.25) { for (let i = 0; i < 30; i++) FX.flame(this.pos.x + rand(-0.8, 0.8), this.pos.y + rand(0, 1.6), this.pos.z + rand(-0.8, 0.8), rand(1, 2)); Sound.at(this.pos, 'sizzle', 1.4); this.die({ cause: 'lava', name: 'the mountain' }); } else if (this.pos.y < w.baseY(this.pos.x, this.pos.z) - 9.5) this.die({ cause: 'fall', name: 'gravity' });
    else for (const hz of w.hazards) { const dx = this.pos.x - hz.x, dz = this.pos.z - hz.z, c = Math.cos(hz.h), s = Math.sin(hz.h); if (Math.abs(dx * c - dz * s) < hz.w + 0.1 && Math.abs(dx * s + dz * c) < hz.d + 0.1 && this.pos.y < w.height(this.pos.x, this.pos.z) + 0.55 && this.invuln <= 0) { if (this.hurt(2, { name: 'bamboo spikes', cause: 'spikes', x: this.pos.x, z: this.pos.z, dir: 0 })) { this.vel.y = 6.5; const l = Math.hypot(dx, dz) || 1; this.vel.x = (dx / l) * 5; this.vel.z = (dz / l) * 5; b.grounded = false; } } }
  }
  updateLook() {
    this.fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); const c = Math.cos(this.pitch); this.look.set(this.fwd.x * c, Math.sin(this.pitch), this.fwd.z * c); this.eye.set(this.pos.x, this.pos.y + this.eyeH, this.pos.z);
  }
  // raw mouse -> view. Runs once per rendered frame, before the simulation, so aiming is never behind the picture
  mouse(dt) {
    const [dx, dy] = Input.look(); if (this.dead || G.inputBlocked) return; const s = 0.0022 * Settings.sens * (this.act && this.act.k === 'charge' ? 0.8 : 1); this.yaw -= dx * s; this.pitch = clamp(this.pitch - dy * s * (Settings.invertY ? -1 : 1), -1.5, 1.5);
    const k = Math.exp(-dt * 13); this.flick[0] = this.flick[0] * k + dx; this.flick[1] = this.flick[1] * k + dy; this.vm.sx.kick(clamp(-dx * 0.012, -1.4, 1.4)); this.vm.sy.kick(clamp(dy * 0.012, -1.4, 1.4)); this.leanA += (clamp(-dx * 0.0011, -0.03, 0.03) - this.leanA) * damp(9, dt);
  }
  controls(dt, busy, I) {
    if (busy) { this.blocking = false; return; }
    const can = this.stun <= 0 && this.down <= 0;
    // guard
    const tap = I.take('Mouse2'); if (tap && can) { if (this.skew) this.slideOff(true); this.window = PARRY * this.m.parry * (this.time - this.lastTap < 0.42 ? 0.42 : 1); this.lastTap = this.time; if (!this.act || this.act.k === 'charge' || (this.act.k === 'slash' && this.act.t > this.act.w + this.act.a) || this.act.k === 'rec' || this.act.k === 'flick') { this.act = null; this.blockAt = this.time; Sound.air(0.35); this.vm.pos.kick(-1.2); } else this.wantBlock = this.time; }
    if (this.wantBlock && (!this.act || this.act.k !== 'slash')) { if (this.time - this.wantBlock < 0.25) this.blockAt = this.time; this.wantBlock = 0; }
    this.blocking = can && !this.act && !this.plant && !this.skew && this.dashT <= 0 && this.winded <= 0 && (I.mr || this.time - this.blockAt < 0.16);
    // cut
    if (I.take('Mouse0')) { if (this.skew) { if (can) this.rip(); } else this.buf = { t: this.time, rho: this.flickDir() }; }
    if (I.take('KeyV', 'Mouse1')) this.thrust(); if (I.take('KeyF')) { if (this.skew) { if (can) this.kickOff(); } else this.kick(); } if (I.take('KeyQ') && this.lust >= 5 && this.frenzyT <= 0) this.startFrenzy();
    if (this.buf && this.time - this.buf.t > 0.32) this.buf = null;
    if (this.buf && can && this.dashT <= 0.05 && this.recoil <= 0 && !this.plant) { const A = this.act; if (!A || A.k === 'flick' || (A.k === 'slash' && A.t > A.next)) this.slash(this.buf.rho); }
    // keep holding after a cut and the blade goes back in its sheath
    if (can && I.ml && !this.buf && !this.skew && this.iaiCD <= 0 && this.ki >= IAI_COST + this.m.iaiKi && this.winded <= 0 && !this.plant && this.dashT <= 0) { const A = this.act; if ((A && A.k === 'slash' && A.t > 0.36) || (!A && this.holdT > 0.34)) { this.act = { k: 'charge', t: 0, c: 0 }; this.blocking = false; Sound.sheathe(); } }
    this.holdT = I.ml ? (this.holdT || 0) + dt : 0;
    const T = this.act; if (T && T.k === 'charge') { if (!I.ml) { if (T.t > 0.42) this.iai(T); else this.act = null; } }
    // plant the blade: into a wall to climb, into the ground to stand fast
    if (I.down('KeyE') && can && !this.skew && (!this.act || this.act.k === 'slash')) { if (!this.plant) this.tryPlant(); } else if (this.plant) { this.letGo = this.plant.k === 'wall' ? this.time : -9; this.plant = null; Sound.scrape(); }
  }
  flickDir() { const [x, y] = this.flick, l = Math.hypot(x, y); return l > 34 ? Math.atan2(-y, x) : null; }

  move(dt, busy, I) {
    const b = this.body, v = this.vel, P = this.pos, w = G.world; let mx = 0, mz = 0; if (!busy) { mx = (I.down('KeyD', 'ArrowRight') ? 1 : 0) - (I.down('KeyA', 'ArrowLeft') ? 1 : 0); mz = (I.down('KeyW', 'ArrowUp') ? 1 : 0) - (I.down('KeyS', 'ArrowDown') ? 1 : 0); }
    const l = Math.hypot(mx, mz) || 1, rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw); let wx = (this.fwd.x * mz + rx * mx) / l, wz = (this.fwd.z * mz + rz * mx) / l; const A = this.act; this.input = [mx, mz];
    if (b.grounded) { this.coy = 0.1; this.air2 = true; this.airDash = true; } else this.coy -= dt;
    // dash: a burst with a moment of untouchability
    if (!busy && I.take('ShiftLeft', 'ShiftRight') && this.dashCD <= 0 && this.stun <= 0 && this.down <= 0 && !(A && A.k === 'iai') && (b.grounded || this.airDash)) { if (!mx && !mz) { wx = -this.fwd.x; wz = -this.fwd.z; } this.dashDir.set(wx, 0, wz); if (this.skew) this.slideOff(false); if (this.m.dashKi) this.spend(this.m.dashKi); this.dashT = 0.17; this.dashI = 0.25; this.dashCD = 0.72 * this.m.dash; if (!b.grounded) this.airDash = false; if (A && A.k !== 'iai') this.act = null; this.plant = null; this.buf = null; Sound.dash(); this.fv.kick(1.5); this.cr.kick(-(wx * rx + wz * rz) * 1.5); FX.dust(P, 5, 0.8); this.vm.sx.kick(-(mx || 0) * 3); }
    if (!busy && I.take('Space')) this.jumpB = this.time;
    if (this.jumpB === this.time && !this.plant && this.time - (this.letGo || -9) < 0.16) this.plant = { k: 'wall', t: 0, at: P.clone(), p: this.eye.clone() }; // let go of E a hair before SPACE: still a vault
    if (this.plant) return this.hang(dt, wx, wz);
    if (this.mantle) return this.pullUp(dt);
    if (this.jumpB && this.time - this.jumpB < 0.13 && this.stun <= 0 && this.down <= 0 && !(A && A.k === 'iai')) {
      if (this.coy > 0) { v.y = JUMP; b.grounded = false; this.coy = 0; this.jumpB = 0; Sound.jump(); this.cd.kick(0.9); this.vm.sy.kick(-2); }
      else if (this.air2) { v.y = JUMP * 0.94; this.air2 = false; this.jumpB = 0; Sound.djump(); if (mx || mz) { const s = Math.hypot(v.x, v.z); v.x = lerp(v.x, wx * Math.max(s, SPEED * 0.8), 0.7); v.z = lerp(v.z, wz * Math.max(s, SPEED * 0.8), 0.7); } FX.ring(a_.set(P.x, P.y + 0.1, P.z), 0.2, 1.1, '#cfe8ff', 0.3, { k: 0.6 }); this.cd.kick(0.7); }
    }
    if (this.dashT > 0) { this.dashT -= dt; const s = 17.5; v.x = this.dashDir.x * s; v.z = this.dashDir.z * s; if (v.y < 0) v.y = 0; if (this.dashT <= 0) { v.x *= 0.44; v.z *= 0.44; } }
    else if (A && A.k === 'iai' && !A.over) { /* once it is over it must not push again, or you sail on at full speed */ v.x = A.d.x * A.v; v.z = A.d.z * A.v; v.y = clamp((A.top - P.y) / dt, 0, A.d.y * A.v); }
    else {
      let sp = SPEED * this.m.speed * (this.frenzyT > 0 ? 1.08 : 1) * (mz < 0 ? 0.82 : 1); if (this.blocking) sp *= 0.52; if (this.skew) sp *= 0.6; if (A && A.k === 'thrust') sp *= 0.45; if (A && A.k === 'charge') sp *= 0.36; else if (A && A.k === 'slash') sp *= 0.8; else if (A && A.k === 'rec') sp *= 0.35; if (this.stun > 0) sp *= 0.25; if (this.down > 0) sp = 0; if (this.winded > 0) sp *= 0.75; const Z = this.zone = w.zones.length ? w.zoneAt(P) : ''; if (Z === 'wade' && b.grounded) sp *= 0.7;
      const on = mx || mz ? 1 : 0, acc = b.grounded ? (this.knock > 0 ? 2.5 : on ? 13 : 15) : on ? 3.6 : 0.5; const k = damp(Z === 'slick' && b.grounded ? (on ? 1.9 : 0.7) : acc, dt); v.x += (wx * sp * on - v.x) * k; v.z += (wz * sp * on - v.z) * k;
    }
    if (this.knock > 0) this.knock -= dt;
    if (G.wind && !this.plant && this.dashT <= 0) { v.x += G.wind.x * dt; v.z += G.wind.z * dt; }
    if (G.bound) b.bound = G.bound; else b.bound = null;
    if (!b.grounded && b.wall > 0 && mz > 0 && v.y < 2.5 && v.y > -13 && this.dashT <= 0 && this.stun <= 0 && this.down <= 0 && this.knock <= 0 && !(A && A.k === 'iai') && this.tryMantle()) return;
    const vy0 = v.y; w.move(b, dt, A && A.k === 'iai' && !A.over ? { grav: 0 } : undefined);
    // keep to the road: the hills are scenery
    const ed = w.edge(P.x, P.z); if (ed > 5.5 && b.grounded) { const e = 0.8, gx = w.edge(P.x + e, P.z) - w.edge(P.x - e, P.z), gz = w.edge(P.x, P.z + e) - w.edge(P.x, P.z - e), g = Math.hypot(gx, gz) || 1; P.x -= (gx / g) * (ed - 5.5) * damp(8, dt); P.z -= (gz / g) * (ed - 5.5) * damp(8, dt); }
    if (b.landV) { const h = -b.landV; b.landV = 0; if (h > 3) { Sound.land(); Sound.step(this.floor()); this.cd.kick(-Math.min(3.4, h * 0.17)); this.vm.sy.kick(-Math.min(6, h * 0.5)); if (h > 9) FX.dust(P, 6); } } void vy0;
    // footsteps
    const sp = Math.hypot(v.x, v.z); if (b.grounded && this.dashT <= 0) { this.stepD += sp * dt; if (this.stepD > (sp > 5 ? 2.15 : 1.5)) { this.stepD = 0; this.tread(w); if (this.zone === 'wade') { FX.smoke(a_.set(P.x, P.y + 0.3, P.z), 2, '#9fc8c4', 0.3, 0.5, 0.3); FX.ring(a_.set(P.x, P.y + 0.36, P.z), 0.1, 0.9, '#a8e0d8', 0.5, { k: 0.35 }); } else if (w.t.wet > 0.6 && !w.roomAt(P.x, P.z)) FX.smoke(a_.set(P.x, P.y + 0.05, P.z), 1, '#a8b8cc', 0.22, 0.4, 0.2); } }
    this.runK += ((b.grounded ? clamp(sp / SPEED, 0, 1.1) : 0) - this.runK) * damp(9, dt); this.phase += sp * dt * 1.46;
  }
  // sandals pick blood up and carry it a dozen steps
  tread(w) { const P = this.pos, wet = FX.wetAt(P.x, P.z); this.foot ^= 1; if (wet > 0.15) this.shoes = Math.max(this.shoes, Math.min(1, wet * 2.2)); Sound.step(this.floor(), wet > 0.15 ? Math.min(1, wet) : this.shoes > 0.5 ? 0.2 : 0); if (this.shoes > 0.08) { const e = this.foot ? 0.11 : -0.11, x = P.x + Math.cos(this.yaw) * e, z = P.z - Math.sin(this.yaw) * e; FX.foot(x, w.groundAt(x, z, P.y + 0.4), z, this.yaw, !this.foot, Math.min(1, 1.25 * this.shoes)); this.shoes *= 0.87; } }
  // blood on the steel and on your hands
  bloody(k) { if (Settings.gore) this.gore = Math.min(1, this.gore + k); }
  tryPlant() {
    this.updateLook(); const L = 1.75; b_.copy(this.eye).addScaledVector(this.look, 0.1); c_.copy(this.eye).addScaledVector(this.fwd, L); c_.y -= 0.25; const h = G.world.hitSeg(b_, c_);
    if (h && (!this.body.grounded || h.t < 0.62)) { const p = b_.clone().lerp(c_, h.t); this.plant = { k: 'wall', p, at: this.pos.clone(), t: 0 }; this.vel.set(0, 0, 0); this.act = null; Sound.plant(); FX.spark(p, 16, this.fwd.clone().negate(), 0.8, 6); G.shake(0.25); this.air2 = true; this.airDash = true; }
    else if (this.body.grounded) { this.plant = { k: 'ground', t: 0, at: this.pos.clone() }; this.vel.set(0, 0, 0); this.act = null; Sound.plant(); FX.dust(a_.copy(this.pos).addScaledVector(this.fwd, 0.6), 4, 0.7); G.shake(0.2); }
  }
  // a hand's width short of the edge: grab it and pull yourself up
  tryMantle() {
    const w = G.world, P = this.pos; for (const r of [0.6, 0.85, 1.1]) { const x = P.x + this.fwd.x * r, z = P.z + this.fwd.z * r, g = w.groundAt(x, z, P.y + 1.3, 0.1); if (g < P.y + 0.12 || g > P.y + 1.2) continue; w.normalAt(x, z, c_); if (c_.y < 0.72 && g <= w.height(x, z) + 1e-3) continue; if (w.hitSeg(a_.set(P.x, g + 0.5, P.z), b_.set(x, g + 0.5, z))) return false; this.mantle = { t: 0, a: P.clone(), b: new V3(x, g + 0.01, z) }; this.act = this.act && this.act.k === 'charge' ? null : this.act; Sound.vault(); this.cp.kick(-0.9); this.cr.kick(0.8); this.vm.sy.kick(-3); this.air2 = true; return true; } return false;
  }
  pullUp(dt) { const M = this.mantle, P = this.pos; if (this.stun > 0 || this.down > 0) { this.mantle = null; return; } M.t += dt / clamp(0.12 + (M.b.y - M.a.y) * 0.12, 0.14, 0.26); const u = Math.min(1, M.t), k = smooth(0.35, 1, u); P.y = lerp(M.a.y, M.b.y, easeOut(Math.min(1, u * 1.45))); P.x = lerp(M.a.x, M.b.x, k); P.z = lerp(M.a.z, M.b.z, k); this.vel.set(0, 0, 0); this.body.grounded = false; if (u >= 1) { this.mantle = null; this.body.grounded = true; this.vel.set(this.fwd.x * SPEED * 0.7, 0, this.fwd.z * SPEED * 0.7); this.cd.kick(-0.8); Sound.step(this.floor()); } }
  floor() { return this.zone === 'wade' ? 5 : G.world.underfoot(this.pos); }
  hang(dt, wx, wz) {
    const T = this.plant; T.t += dt; this.vel.set(0, 0, 0); void wx; void wz; if (T.k === 'wall') { this.pos.y += Math.sin(T.t * 3) * 0.0006; this.body.grounded = false; }
    if (this.jumpB && this.time - this.jumpB < 0.13) { this.jumpB = 0; this.plant = null; Input.keys.KeyE = false; this.vel.set(this.fwd.x * 3.2, T.k === 'wall' ? 9.8 : JUMP, this.fwd.z * 3.2); this.body.grounded = false; this.vaultT = 0.35; Sound.vault(); this.fv.kick(1); this.cd.kick(1.2); }
  }

  // ---------- attacks ----------
  slash(rho) {
    if (this.winded > 0) { this.buf = null; return; } this.buf = null; if (this.time - this.comboT > 0.75) this.combo = 0; const n = this.combo, fin = n === 2; this.combo = (n + 1) % 3; this.comboT = this.time;
    if (rho === null) rho = COMBO[n] + rand(-0.07, 0.07); this.spend(SLASH_COST + this.m.cutKi + (fin ? 3 : 0)); this.blocking = false; this.combat = 4;
    this.act = { k: 'slash', t: 0, rho, fin, w: fin ? 0.095 : 0.066, a: fin ? 0.12 : 0.105, next: fin ? 0.5 : 0.29, end: fin ? 0.62 : 0.47, hit: new Set(), phi: -1.6, crit: this.riposte > 0 };
    // step into it if someone is just out of reach
    const t = this.target(4.3, 0.62); if (t) { const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, gap = d - t.r - 1.35; if (gap > 0 && this.body.grounded) { const s = Math.min(9.5, 2.5 + gap * 5.2); this.vel.x = (dx / d) * s; this.vel.z = (dz / d) * s; } if (G.mode !== 'pvp' && !t.isRemote) { this.act.aim = t; } }
    if (fin) { Sound.airBig(); Sound.effort(0.9); } Sound.air(fin ? 1.1 : 0.9);
  }
  // nearest living thing in front of you
  target(range, cone) { let best = null, bs = 1e9; for (const f of G.targets()) { const dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z, d = Math.hypot(dx, dz) - f.r; if (d > range || Math.abs(f.pos.y - this.pos.y) > 2.6) continue; const a = Math.abs(angDiff(this.yaw, yawOf(dx, dz))); if (a > cone) continue; const s = d + a * 3; if (s < bs) { bs = s; best = f; } } return best; }
  actions(dt) {
    const A = this.act; if (!A) return; A.t += dt;
    if (A.k === 'slash') {
      if (A.aim && A.t < A.w + 0.04 && !A.aim.dead) { const d = angDiff(this.yaw, yawOf(A.aim.pos.x - this.pos.x, A.aim.pos.z - this.pos.z)); this.yaw += clamp(d, -0.16, 0.16) * damp(16, dt); }
      const u = (A.t - A.w) / A.a; if (u >= 0 && A.phi < 1.2) { if (!A.live) { A.live = true; const cs = Math.cos(A.rho), sn = Math.sin(A.rho), k = A.fin ? 1.5 : 1; this.cy.kick(-cs * 0.55 * k); this.cp.kick(sn * 0.5 * k); this.cr.kick(-cs * 0.5 * k); } const p0 = A.phi; A.phi = lerp(-1.5, 1.3, easeOut(clamp(u, 0, 1))); this.sweep(A, p0, A.phi); if (A.wet && Settings.gore) { this.vm.world(0.95, a_); b_.set(Math.cos(this.yaw) * Math.cos(A.rho), Math.sin(A.rho), -Math.sin(this.yaw) * Math.cos(A.rho)); for (let i = 0; i < 3; i++) FX.drop(a_, b_.x * rand(3, 8) + this.look.x * rand(0, 3), b_.y * rand(3, 8) + rand(0, 1.5), b_.z * rand(3, 8) + this.look.z * rand(0, 3), rand(0.006, 0.017)); } }
      if (A.t > A.end) this.act = null;
    } else if (A.k === 'charge') {
      const was = A.c; A.c = clamp((A.t - 0.12) / (0.8 * this.m.draw), 0, 1); if (was < 1 && A.c >= 1) { Sound.charged(); this.vm.rz.kick(1.5); FX.glint(this.vm.world(-0.1, new V3()), '#ffe9a0', 0.5); } if (was < 0.6 && A.c >= 0.6) Sound.tink(); if (A.t > 4) this.iai(A);
    } else if (A.k === 'iai') { this.iaiStep(A, dt); } else if (A.k === 'kick') { if (!A.done && A.t > 0.11) { A.done = true; this.kickHit(); } if (A.t > 0.42) this.act = null; } else if (A.k === 'rec') { if (A.t > A.d) this.act = null; } else if (A.k === 'thrust') this.thrustStep(A, dt); else if (A.k === 'flick') this.flickStep(A);
  }

  // ---------- the thrust ----------
  /* Longer than a cut and no wider than the blade. Whoever is reeling, or too hurt to stand it, stays on the sword: he
   * walks where you walk and takes what was meant for you, for as long as your ki can hold him up. */
  thrust() {
    if (this.skew) { if (this.stun <= 0) this.slideOff(true); return; } const A = this.act; if (this.stun > 0 || this.down > 0 || this.plant || this.winded > 0 || this.recoil > 0 || this.dashT > 0.05 || (A && !(A.k === 'slash' && A.t > A.next) && A.k !== 'charge' && A.k !== 'flick')) return;
    this.spend(Math.round(THRUST_COST * this.m.thrust)); this.blocking = false; this.buf = null; this.combo = 0; this.combat = 4; this.act = { k: 'thrust', t: 0, w: 0.13, a: 0.1, end: 0.66, aim: G.mode === 'pvp' ? null : this.target(4.4, 0.34) }; this.vm.pos.kick(1.6); this.cp.kick(-0.3);
  }
  thrustStep(A, dt) {
    if (A.aim && !A.aim.dead && A.t < A.w + 0.05) { const d = angDiff(this.yaw, yawOf(A.aim.pos.x - this.pos.x, A.aim.pos.z - this.pos.z)); this.yaw += clamp(d, -0.2, 0.2) * damp(20, dt); this.updateLook(); }
    if (A.t >= A.w && !A.live) { A.live = true; Sound.air(1.1); Sound.effort(0.9); this.fv.kick(1.8); this.cp.kick(0.35); this.vm.pos.kick(-2.4); if (this.body.grounded) { const t = A.aim, gap = t && !t.dead ? Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.r - 1.2 : 0.4, s = clamp(2 + gap * 7, 2, 10.5); this.vel.x = this.fwd.x * s; this.vel.z = this.fwd.z * s; } }
    if (A.live && !A.hit && A.t < A.w + A.a + 0.03) { const f = this.pierced(); if (f) { A.hit = true; G.world.slit(this.eye, c_.set(f.pos.x, f.pos.y + 1.2, f.pos.z)); this.stab(f); } else if (A.t > A.w + A.a && !A.wall) { A.wall = true; const g = G.world.strike(this, 2.4, 'thrust', 0.8), h = !g && G.world.hitSeg(this.eye, c_.copy(this.eye).addScaledVector(this.look, 2)); if (h) { a_.copy(this.eye).addScaledVector(this.look, 2 * h.t); FX.spark(a_, 9, this.look.clone().negate(), 0.8, 5); Sound.scrape(); this.vm.pos.kick(3); } } }
    if (A.t > A.end && this.act === A) this.act = null;
  }
  // the nearest one standing on the line of the blade
  pierced() {
    const reach = this.broken ? 1.8 : 2.6; let best = null, bd = 1e9; for (const f of G.targets()) { const dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z, d = Math.hypot(dx, dz); if (d - f.r > reach || d > bd || (G.world.maze && G.world.blocked(this.eye, c_.set(f.pos.x, f.pos.y + 1.2, f.pos.z)))) continue; if (Math.abs(angDiff(this.yaw, yawOf(dx, dz))) > Math.atan2(f.r + 0.07, Math.max(d, 0.4))) continue; const y = this.eye.y - 0.2 + Math.tan(clamp(this.pitch, -1.2, 1.2)) * d; if (y < f.pos.y - 0.35 || y > f.pos.y + f.h + 0.15) continue; bd = d; best = f; } return best;
  }
  stab(f) {
    const dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, y = clamp(this.eye.y - 0.2 + Math.tan(clamp(this.pitch, -1.2, 1.2)) * d, f.pos.y + f.h * 0.42, f.pos.y + f.h * 0.76), p = new V3(f.pos.x - (dx / d) * f.r * 0.75, y, f.pos.z - (dz / d) * f.r * 0.75);
    let dmg = 2; const crit = this.riposte > 0; if (crit) { dmg += 2; this.riposte = 0; } if (this.frenzyT > 0) dmg += 1; if (this.broken) dmg -= 1;
    const r = f.takeCut({ dmg, kind: 'thrust', dir: new V3(dx / d, 0.05, dz / d), p, rho: PI / 2, crit, from: this, away: new V3(dx / d, 0, dz / d), skewer: !f.isRemote && !f.boss && !this.broken });
    if (r === 'guard') { this.act = { k: 'rec', t: 0, d: 0.32 }; this.recoil = 0.42; this.vm.pos.kick(6); this.vm.rz.kick(rand(-8, 8)); this.cr.kick(1.4); this.vel.x -= (dx / d) * 3.4; this.vel.z -= (dz / d) * 3.4; G.stop(0.05); G.shake(0.25); return; }
    if (r === 'miss') return; this.bloody(0.35); G.stop(r === 'skewer' ? 0.11 : 0.07); G.shake(r === 'skewer' ? 0.5 : 0.28); this.fv.kick(-1.4); this.vm.pos.kick(2.2); this.cp.kick(-0.5); Gfx.look.chroma = Math.max(Gfx.look.chroma, 0.01); if (!f.isRemote) Sound.at(f.pos, 'stab', 1);
    if (r === 'skewer') { this.act = null; this.vel.multiplyScalar(0.2); this.skew = { f, t: 0, sq: 0.35, x: 0 }; if (!this.broken) this.vm.setLen(0.4); G.slowmo(0.3, 0.32); FX.lensBlood(3); FX.text(null, '串', '#ff4a34', 58, { font: 'mincho', y: -0.3, life: 0.8 }); if ((G.told = (G.told || 0) + 1) < 4) FX.text(null, 'CLICK: rip the blade out     F: kick him off it', '#ffd9b0', 17, { y: 0.24, life: 2.4 }); }
  }
  hold(dt) {
    const S = this.skew, f = S.f; if (f.dead || f.remove || f.held !== this) { this.letGoOf(); return; } S.t += dt; this.combat = 4; this.ki -= 14 * this.m.hold * dt; this.kiT = 0.35; f.bleedT = Math.max(f.bleedT, 1.8); this.bloody(dt * 0.2);
    if ((S.sq -= dt * (0.7 + Math.hypot(this.vel.x, this.vel.z) * 0.22)) <= 0) { S.sq = rand(0.45, 0.8); S.x = 1; Sound.at(f.pos, 'squelch', 1.3); if (Math.random() < 0.4) f.voice(Math.random() < 0.6 ? 'choke' : 'gurgle', { vol: 0.75 }); FX.blood(f.woundPt(a_), 6, b_.copy(this.fwd).multiplyScalar(-0.6).setY(-0.2).clone(), 2.2); } S.x = Math.max(0, S.x - dt * 3);
    if (this.ki <= 0) { this.ki = 0; this.kiT = 0.7; this.slideOff(false); } else if (S.t > HOLD_T || Math.abs(f.pos.y - this.pos.y) > 1.35 || Math.hypot(f.pos.x - this.pos.x, f.pos.z - this.pos.z) > 2.3) this.slideOff(false);
  }
  letGoOf() { const S = this.skew; this.skew = null; if (!S) return null; if (S.f.held === this) S.f.held = null; this.vm.setLen(this.broken ? 0.4 : 0.76); return S.f; }
  // out sideways, through everything in the way
  rip() {
    const f = this.letGoOf(), fl = this.flickDir(), rho = fl === null ? (Math.random() < 0.5 ? 0.28 : PI - 0.28) : fl, cs = Math.cos(rho), dir = new V3(Math.cos(this.yaw) * cs, Math.sin(rho), -Math.sin(this.yaw) * cs), away = this.fwd.clone(); this.spend(6); this.combat = 4; this.combo = 0; this.comboT = this.time;
    this.act = { k: 'slash', t: 0, rho, fin: true, w: 0.02, a: 0.13, next: 0.4, end: 0.56, hit: new Set([f]), phi: -1.6, wet: true, wallChk: true }; Sound.at(f.pos, 'unstab'); Sound.air(1); Sound.effort(1.1); f.takeCut({ dmg: 12, kind: 'slash', dir, p: f.woundPt(new V3()), rho, crit: false, fin: true, rip: true, from: this, away });
    this.bloody(0.6); if (Settings.gore) this.shoes = 1; G.stop(0.12); G.slowmo(0.3, 0.3); G.shake(0.6); FX.lensBlood(7); this.cy.kick(-cs * 0.9); this.cr.kick(-cs * 1.6); this.cp.kick(Math.sin(rho) * 0.8);
  }
  // a boot in the chest: he leaves the blade the way he came and takes whoever is behind him along
  kickOff() { const f = this.letGoOf(); this.act = { k: 'kick', t: 0.06, done: true }; this.kickCD = 0.75; this.spend(6); this.combat = 4; Sound.kick(); Sound.at(f.pos, 'unstab'); FX.blood(f.woundPt(new V3()), 34, this.fwd.clone().negate().setY(0.2), 5); FX.lensBlood(3); G.stop(0.08); G.shake(0.4); this.fv.kick(-1.4); this.cp.kick(1.3); f.fling(this.fwd.clone()); }
  slideOff(push) { const f = this.letGoOf(); if (!f || f.dead) return; Sound.at(f.pos, 'unstab'); this.vm.pos.kick(push ? 3 : 1); this.act = { k: 'rec', t: 0, d: push ? 0.16 : 0.28 }; f.unhook(push ? 2 : 1, this.fwd); }
  // his body, your shield. Returns what the attacker is told
  shield(s, p, nx, nz) {
    const f = this.skew.f, big = s.heavy || s.unblock, w = f.woundPt(new V3()); void p; f.hp -= big ? 99 : Math.max(1, s.dmg); f.flash = 0.12; f.fig.hitP += 0.3; FX.blood(w, big ? 60 : 26, a_.set(-nx, 0.35, -nz).clone(), big ? 7 : 4.5); Sound.at(f.pos, 'flesh', big ? 4 : 2); FX.text(w, big ? 'TORN AWAY' : 'BODY SHIELD', '#ffd0a0', 20); this.vm.pos.kick(big ? 8 : 4); G.shake(big ? 0.6 : 0.28); G.stop(0.05); this.ki = Math.max(1, this.ki - 6); if (s.src && s.src.onBlocked) s.src.onBlocked();
    if (f.hp <= 0) { this.letGoOf(); f.die({ dmg: big ? 4 : 2, kind: 'slash', fin: big, dir: new V3(nz, 0.15, -nx), p: w, rho: 0, from: this, away: new V3(-nx * 0.4, 0, -nz * 0.4) }); if (big) { this.stun = Math.max(this.stun, 0.3); this.vel.x -= nx * 6; this.vel.z -= nz * 6; this.knock = 0.2; } } else f.voice('pain', { vol: 0.7 }); return 'block';
  }
  // chiburi: one hard flick and the blade is clean
  chiburi() { if (this.act || this.skew || this.plant || this.stun > 0 || this.gore < 0.12) return false; this.act = { k: 'flick', t: 0 }; return true; }
  flickStep(A) {
    if (A.t > 0.15 && !A.done) { A.done = true; Sound.swing(); const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), n = Math.round(10 + this.gore * 34), y = this.pos.y; Sound.at(a_.set(this.pos.x + rx, y, this.pos.z + rz), 'splat', 0.8); for (let i = 0; i < n; i++) { this.vm.world(rand(0.4, 1), a_); const s = rand(3, 8); FX.drop(a_, rx * s + this.fwd.x * rand(1, 4), rand(-2.4, -0.4), rz * s + this.fwd.z * rand(1, 4), rand(0.006, 0.02)); } if (Settings.gore) for (let i = 0; i < 2; i++) { const x = this.pos.x + rx * (1.3 + i * 0.9) + this.fwd.x * 1.1, z = this.pos.z + rz * (1.3 + i * 0.9) + this.fwd.z * 1.1; FX.decal(x, G.world.groundAt(x, z, y + 0.5), z, 1.1, 9 + i, 0, a_.set(rx, 0, rz)); } this.gore *= 0.22; this.vm.rz.kick(3); }
    if (A.t > 0.52) this.act = null;
  }
  sweep(A, p0, p1) {
    const reach = this.broken ? 1.9 : 2.5, cs = Math.cos(A.rho), sn = Math.sin(A.rho), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch); this.updateLook();
    for (const f of G.targets()) {
      if (A.hit.has(f)) continue; const dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z, d = Math.hypot(dx, dz); if (d - f.r > reach) continue;
      const y = clamp(this.eye.y + Math.tan(clamp(this.pitch, -1.2, 1.2)) * d, f.pos.y + 0.15, f.pos.y + f.h - 0.05), ey = y - this.eye.y; if (Math.abs(ey) > reach + 0.4) continue;
      const lx = dx * cy - dz * sy, fz = -(dx * sy + dz * cy), lz = fz * cp + ey * sp, ly = ey * cp - fz * sp; if (lz < 0.05 && d > f.r + 0.5) continue; // camera space, forward = lz
      const along = lx * cs + ly * sn, perp = Math.abs(ly * cs - lx * sn); if (perp > f.r + 0.55) continue; const ang = Math.atan2(along, Math.max(lz, 0.05)), tol = Math.atan2(f.r + 0.12, Math.max(d, 0.4)); if (Math.abs(ang) - tol > 1.15) continue;
      if (ang - tol <= p1) { A.hit.add(f); if (G.world.maze && d > 0.9 && G.world.blocked(this.eye, c_.set(f.pos.x, y, f.pos.z))) continue; G.world.slit(this.eye, c_.set(f.pos.x, y, f.pos.z)); this.strike(f, A, y); if (this.act !== A) return; }
    }
    if (p1 > 0 && !A.rig) { A.rig = G.world.strike(this, reach - 0.1, A.fin ? 'fin' : 'slash') || 1; if (A.rig !== 1) { A.wallChk = true; this.vm.pos.kick(1.6); G.stop(0.03); } }
    for (const s of G.shots) if (s.cuttable && !A.hit.has(s) && s.team !== 1) { a_.subVectors(s.pos, this.eye); const d = a_.length(); if (d < 2.9 && a_.dot(this.look) / (d || 1) > 0.5) { A.hit.add(s); s.onCut(this); } }
    if (!A.wallChk && p1 > 0 && !A.hit.size && hackRemains(this, A)) { A.wallChk = A.wet = true; this.bloody(0.12); G.stop(0.04); G.shake(0.15); this.vm.pos.kick(1); }
    if (!A.wallChk && p1 > 0) { A.wallChk = true; const h = G.world.hitSeg(this.eye, c_.copy(this.eye).addScaledVector(this.look, 1.65)); if (h && !A.hit.size) { a_.copy(this.eye).addScaledVector(this.look, 1.65 * h.t); FX.spark(a_, 12, this.look.clone().negate(), 0.9, 5); Sound.scrape(); this.vm.pos.kick(2.5); } }
  }
  // your blade has reached someone
  strike(f, A, y) {
    const cs = Math.cos(A.rho), sn = Math.sin(A.rho), dir = new V3(Math.cos(this.yaw) * cs, sn, -Math.sin(this.yaw) * cs), dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, p = new V3(f.pos.x - (dx / d) * f.r * 0.8, y, f.pos.z - (dz / d) * f.r * 0.8);
    let dmg = A.fin ? 2 : 1; const crit = this.riposte > 0; if (crit) { dmg += 2; this.riposte = 0; } if (this.frenzyT > 0) dmg += 1; dmg += this.m.cut; if (this.broken) dmg = Math.max(1, dmg - 1);
    const r = f.takeCut({ dmg, kind: 'slash', dir, p, rho: A.rho, crit, fin: A.fin, from: this, away: new V3(dx / d, 0, dz / d) });
    if (r === 'guard') { this.act = null; this.recoil = 0.3; this.combo = 0; this.vm.pos.kick(5); this.vm.rz.kick(cs * 6); this.cy.kick(cs * 0.9); this.cr.kick(cs * 1.2); this.vel.x -= (dx / d) * 3; this.vel.z -= (dz / d) * 3; G.stop(0.05); G.shake(0.25); return; }
    if (r === 'hit' || r === 'kill') { A.wet = true; this.bloody(r === 'kill' ? 0.3 : 0.12 + dmg * 0.03); const k = dmg >= 3 || r === 'kill' ? 1.7 : A.fin ? 1.3 : 1; G.stop(r === 'kill' ? 0.095 : dmg >= 3 ? 0.085 : A.fin ? 0.062 : 0.042); G.shake(0.12 * k); this.cy.kick(-cs * 0.35 * k); this.cr.kick(-cs * 0.7 * k); this.cp.kick(sn * 0.5 * k); this.fv.kick(-0.5 * k); Gfx.look.chroma = Math.max(Gfx.look.chroma, 0.006 * k); this.vm.pos.kick(0.8 * k); }
  }
  iai(A) {
    const c = A.c; this.spend(IAI_COST + this.m.iaiKi); this.iaiCD = 1.4; this.holdT = 0; this.combat = 4; this.updateLook(); const d = this.fwd.clone(); let dist = lerp(5.5, 9.5, c), top = this.pos.y; // it runs flat: aimed at the sky it was a free ride to where nobody could follow
    const t = this.target(dist + 1, 0.3); if (t) { d.set(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z); const l = Math.hypot(d.x, d.z) || 1; d.divideScalar(l); if (G.mode !== 'pvp') this.yaw += angDiff(this.yaw, yawOf(d.x, d.z)) * 0.8; dist = Math.min(dist, l + 2.1); top = Math.max(top, t.pos.y); d.y = clamp((top - this.pos.y) / l, 0, 0.42); } d.normalize(); // up only to a foe who stands higher, and no further than their feet
    this.act = { k: 'iai', t: 0, c, d, top, v: 62, dur: dist / 62, hit: new Set(), dmg: c >= 1 ? 4 : c >= 0.6 ? 3 : 2, from: this.eye.clone(), n: 0 }; this.dashI = Math.max(this.dashI, dist / 62 + 0.04); G.world.slit(this.eye, this.eye.clone().addScaledVector(d, dist + 0.6)); Sound.iai(0.6 + c * 0.6); Sound.effort(1.2); this.fv.kick(4.5); G.shake(0.3); Gfx.look.radial = 0.12; Gfx.look.chroma = 0.012; this.vm.pos.kick(-3);
  }
  iaiStep(A) {
    if (A.t < A.dur + 0.03 && !A.over) {
      for (const f of G.targets()) if (!A.hit.has(f)) { const dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z; if (Math.hypot(dx, dz) < f.r + 1.35 && !(G.world.maze && G.world.blocked(this.eye, c_.set(f.pos.x, f.pos.y + 1.2, f.pos.z))) && Math.abs(f.pos.y + f.h / 2 - this.pos.y - 0.9) < f.h / 2 + 1.1) { A.hit.add(f); const l = Math.hypot(dx, dz) || 1, y = clamp(this.eye.y - 0.12, f.pos.y + 0.3, f.pos.y + f.h - 0.1); let dmg = A.dmg + this.m.iai + (this.frenzyT > 0 ? 1 : 0); if (this.riposte > 0) { dmg += 1; this.riposte = 0; }
        const r = f.takeCut({ dmg, kind: 'iai', dir: new V3(Math.cos(this.yaw), 0.12, -Math.sin(this.yaw)), p: new V3(f.pos.x - (dx / l) * f.r * 0.6, y, f.pos.z - (dz / l) * f.r * 0.6), rho: 0.12, crit: dmg >= 3, from: this, away: A.d.clone() }); if (r === 'hit' || r === 'kill') { A.landed = true; this.bloody(0.3); G.stop(0.07); G.shake(0.35); } } }
      for (const s of G.shots) if (s.cuttable && s.team !== 1 && s.pos.distanceTo(this.eye) < 2.2) s.onCut(this);
    }
    if (!A.over && (A.t >= A.dur || this.body.hitWall)) { A.over = true; G.world.strike(this, 1.9, 'iai'); A.end = A.t; this.vel.multiplyScalar(0.08); const to = this.eye.clone(); if (mowRemains(A.from, to)) this.bloody(0.3); if (to.distanceTo(A.from) > 1) FX.streak(A.from.clone().add(a_.set(0, -0.25, 0)), to.add(a_.set(0, -0.25, 0)), 0.09, A.landed ? '#ffd9c0' : '#d8f0ff', 0.4, 7); if (A.landed && A.c >= 0.6) G.slowmo(0.3, 0.32); if (!A.landed) { FX.text(null, 'OPEN', '#ffb0a0', 16, { y: 0.14 }); } }
    if (A.over && A.t > A.end + 0.1) this.act = { k: 'rec', t: 0, d: A.landed ? 0.2 : 0.75 };
  }
  kick() { if (this.kickCD > 0 || this.stun > 0 || this.down > 0 || this.plant || (this.act && !(this.act.k === 'slash' && this.act.t > 0.2) && this.act.k !== 'charge')) return; this.act = { k: 'kick', t: 0 }; this.kickCD = 0.75; this.combat = 4; this.spend(6); Sound.swing(); const t = this.target(3.2, 0.6); if (t) { const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1; if (d - t.r > 1.1) { this.vel.x = (dx / d) * 7; this.vel.z = (dz / d) * 7; } } }
  kickHit() {
    let n = 0; for (const f of G.targets()) { const dx = f.pos.x - this.pos.x, dz = f.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1; if (d - f.r > 1.85 || Math.abs(f.pos.y - this.pos.y) > 1.7 || Math.abs(angDiff(this.yaw, yawOf(dx, dz))) > 0.85) continue; n++; if (G.world.maze && G.world.blocked(this.eye, c_.set(f.pos.x, f.pos.y + 1, f.pos.z))) { n--; continue; } f.takeKick(new V3(dx / d, 0, dz / d), this); FX.smoke(a_.set(this.pos.x + (dx / d) * (d - f.r), this.pos.y + 1, this.pos.z + (dz / d) * (d - f.r)), 4, '#cfc8bc', 0.4, 0.4, 0.4); }
    for (const s of G.shots) if (s.kickable && s.pos.distanceTo(this.eye) < 2.4) { s.onCut(this); n++; }
    if (!n && G.world.strike(this, 2.3, 'kick')) n++;
    const r = n ? 0 : kickRemains(this); if (r) { n++; if (Settings.gore) this.shoes = 1; }
    if (n) { Sound.kick(); G.stop(0.06); G.shake(0.3); this.fv.kick(-1.2); this.cp.kick(1.2); }
  }

  // ---------- bloodlust ----------
  addLust(n) { if (this.frenzyT > 0) return; const b = this.lust; this.lust = Math.min(5, this.lust + n); this.lustT = 0; if (b < 5 && this.lust >= 5) { FX.text(null, 'FRENZY READY  [Q]', '#ff3b3b', 24, { font: 'mincho', y: 0.24, life: 1.6 }); Sound.bloodlust(); } }
  startFrenzy() { this.frenzyT = this.m.fury; this.frenzyHeal = true; this.lust = 5; FX.text(null, '狂', '#ff2a2a', 120, { font: 'mincho', life: 0.9, y: -0.05 }); Sound.bloodlust(); Sound.roar(); G.flash(0.25, '#ff2010'); G.shake(0.5); this.fv.kick(3); }
  endFrenzy(spent) { const on = this.frenzyT > 0 || spent; this.frenzyT = 0; this.lust = 0; this.lustT = 0; if (spent && on) { this.ki = 0; this.winded = 1.6; this.kiT = 0.6; FX.text(null, 'the fury burns out', '#ff9090', 18, { y: 0.2 }); if (this.m.burn && this.hp > 1) { this.hp -= this.m.burn; Sound.hurt(1); G.hurtFx(1); } } }
  onKill(f, h) { G.kills++; if (G.onKill) G.onKill(f, h); if (this.m.feast) this.ki = Math.min(100, this.ki + this.m.feast); if (this.m.drink && ++this.drunk % this.m.drink === 0 && this.hp < this.maxHp) { this.hp++; FX.text(null, '+1 HP', '#7dffa0', 20, { y: 0.2 }); Sound.heal(); }
    if (this.frenzyT > 0) { this.frenzyT = Math.min(this.m.fury, this.frenzyT + 0.75); if (this.frenzyHeal && this.hp < this.maxHp) { this.frenzyHeal = false; this.hp++; FX.text(null, '+1 HP', '#7dffa0', 20, { y: 0.2 }); Sound.heal(); } } else this.addLust(1); }

  // ---------- defence ----------
  /* Something is about to land on you. s: { x, z, y, dmg, name, unblock, heavy, kb, p (contact point), src (foe), shot, remote }.
   * Returns 'miss' | 'dash' | 'perfect' | 'block' | 'clash' | 'hit' and tells the attacker what happened. */
  receive(s) {
    if (this.dead || G.state !== 'play') return 'miss'; if (this.dashI > 0) { if (!this.evadeT || this.time - this.evadeT > 0.4) { this.evadeT = this.time; this.ki = Math.min(100, this.ki + 8); Sound.whoosh(0); Sound.air(0.8); Gfx.look.chroma = 0.008; if (s.src) { G.slowmo(0.45, 0.16); FX.text(null, 'EVADED', '#bfe8ff', 17, { y: 0.17, life: 0.6 }); } } return 'dash'; }
    if (this.invuln > 0) return 'miss'; this.combat = 5;
    const dx = s.x - this.pos.x, dz = s.z - this.pos.z, front = Math.abs(angDiff(this.yaw, yawOf(dx, dz))) < 1.25, d = Math.hypot(dx, dz) || 1, p = s.p || new V3(this.pos.x + (dx / d) * 0.7, this.pos.y + 1.35, this.pos.z + (dz / d) * 0.7);
    if (this.skew && front) return this.shield(s, p, dx / d, dz / d);
    if (front && !s.unblock && this.stun <= 0 && this.down <= 0) {
      const since = this.time - this.blockAt;
      if (since < this.window && (!this.act || this.act.k !== 'iai')) { this.parried(s, p, dx / d, dz / d); return 'perfect'; }
      if (this.blocking) {
        const cost = (s.heavy ? 48 : 17 + s.dmg * 5) * (this.broken ? 1.5 : 1) * this.m.guard; FX.spark(p, 16, a_.set(-dx / d, 0.3, -dz / d), 0.9, 6); FX.light(p, 9, '#ffc890', 0.14); Sound.block(s.heavy ? 1.4 : 1); this.vm.pos.kick(s.heavy ? 7 : 4.2); this.vm.rx.kick(-3); this.cp.kick(1.1); this.vel.x -= (dx / d) * (s.heavy ? 7.5 : 3.6); this.vel.z -= (dz / d) * (s.heavy ? 7.5 : 3.6); this.knock = 0.16; G.shake(s.heavy ? 0.45 : 0.22); G.stop(0.045);
        if (this.ki < cost) { this.ki = 0; this.kiT = 0.8; this.stun = 0.75; this.blockAt = -9; Sound.crack(); FX.text(null, 'GUARD BROKEN', '#ff9a80', 24, { font: 'mincho', y: 0.18 }); this.cr.kick(5); this.vm.rz.kick(9); G.shake(0.6); if (s.heavy) this.hurt(1, s); } else { this.ki -= cost; this.kiT = 0.55; }
        if (s.src && s.src.onBlocked) s.src.onBlocked(); return 'block';
      }
      if (this.act && this.act.k === 'slash' && this.act.t < this.act.w + this.act.a && (s.src || s.remote) && !s.heavy && !s.shot) { // steel meets steel
        this.act = null; this.recoil = 0.22; this.combo = 0; this.spend(12); FX.parryBurst(p, 0.55, '#ffd0a0'); Sound.clang(1); this.vm.pos.kick(5); this.vm.rz.kick(rand(-7, 7)); this.vel.x -= (dx / d) * 4; this.vel.z -= (dz / d) * 4; this.knock = 0.14; G.stop(0.07); G.shake(0.35); FX.text(p, 'CLASH', '#ffe2b8', 18); if (s.remote) G.netParry(s.remote, p, false); else if (s.src.onClash) s.src.onClash(); return 'clash';
      }
    }
    return this.hurt(s.dmg, s) ? 'hit' : 'miss';
  }
  parried(s, p, nx, nz) {
    this.blockAt = -9; this.riposte = s.heavy ? 1.1 : 0.95; this.ki = Math.min(100, this.ki + 14); this.addLust(1); this.vm.world(0.55, p); p.lerp(a_.set(this.pos.x + nx * 0.9, this.pos.y + 1.4, this.pos.z + nz * 0.9), 0.35); FX.parryBurst(p, s.heavy ? 1.35 : 1.05); Sound.parry(); Sound.riposte(); G.stop(0.085); G.slowmo(0.22, 0.34); G.shake(0.5); G.flash(0.07, '#fff2d0'); Gfx.look.chroma = 0.012; Gfx.look.radial = 0.05;
    this.vm.pos.kick(6); this.vm.rz.kick(rand(0, 1) < 0.5 ? 8 : -8); this.vm.rx.kick(-5); this.cp.kick(0.9); this.cr.kick(rand(-1.4, 1.4)); this.fv.kick(-2.4); FX.text(p, 'PARRY', '#fff3c4', 30, { font: 'mincho', vy: 0.8, life: 0.8 });
    if (s.src && s.src.onParried) s.src.onParried(s, p); if (s.shot) s.shot.reflect(this); if (s.remote) G.netParry(s.remote, p, true);
  }
  // your own swing or guard was beaten by another player's perfect parry
  getParried(p, perfect) { this.act = null; this.stun = perfect ? 0.85 : 0.45; this.recoil = 0.4; this.combo = 0; this.vm.pos.kick(8); this.vm.rz.kick(10); this.cr.kick(4); G.shake(0.6); FX.parryBurst(p, 0.9); Sound.parry(); FX.text(null, 'PARRIED', '#ff9a80', 26, { font: 'mincho', y: 0.18 }); if (perfect) { this.cracks++; if (this.cracks >= 3 && !this.broken) { this.broken = true; this.vm.setLen(0.4); this.fig.setWeapon('katana', 0.4); Sound.shatter(); FX.chunks(p, 12, '#dfe8ea', null, 0.06, 5, true); FX.text(null, 'YOUR BLADE SHATTERS', '#ff7060', 22, { y: 0.26 }); } else Sound.crack(); } }
  hurt(dmg, s = {}) {
    if (this.dead || this.invuln > 0) return false; if (this.skew) this.slideOff(false); if (this.frenzyT > 0) dmg += 1; dmg += this.m.frail; this.hp -= dmg; this.invuln = 0.75; this.stun = Math.max(this.stun, s.heavy ? 0.4 : 0.2); this.act = null; this.plant = null; this.buf = null; this.combo = 0; this.blocking = false; G.lastHitBy = s.name || ''; if (s.id) this.lastFrom = this.bledBy = s.id;
    if (this.frenzyT > 0) FX.text(null, 'FRENZY BROKEN', '#ff9090', 18, { y: 0.24 }); else if (this.lust >= 2) FX.text(null, 'bloodlust lost', '#ff9090', 15, { y: 0.24 }); this.frenzyT = 0; this.lust = 0;
    const dx = s.x === undefined ? 0 : s.x - this.pos.x, dz = s.z === undefined ? 0 : s.z - this.pos.z, d = Math.hypot(dx, dz) || 1, kb = s.kb === undefined ? (s.heavy ? 9 : 5) : s.kb; this.vel.x -= (dx / d) * kb; this.vel.z -= (dz / d) * kb; if (s.up) { this.vel.y = s.up; this.body.grounded = false; } this.knock = 0.25;
    const side = angDiff(this.yaw, yawOf(dx, dz)); this.hurtDir.push({ a: side, t: 0 }); this.cr.kick(Math.sin(side) * -5 - (Math.abs(side) < 0.5 ? rand(-3, 3) : 0)); this.cp.kick(-2.6 * Math.cos(side)); this.fv.kick(2); this.vm.pos.kick(3); this.vm.sy.kick(-6); G.stop(dmg >= 2 ? 0.1 : 0.07); G.shake(0.5 + dmg * 0.16); G.hurtFx(dmg); Sound.flesh(dmg + 1); if (this.hp > 0) Sound.hurt(dmg); FX.lensBlood(5 + dmg * 4); this.bloody(0.1 * dmg); if (Settings.gore) FX.blood(a_.copy(this.eye).addScaledVector(this.look, 0.8).add(b_.set(0, -0.35, 0)), 14 + dmg * 12, c_.set(-dx / d, 0.4, -dz / d).clone(), 3.5);
    if (s.heavy && this.hp > 0) { this.down = 0.55; this.invuln = 1.15; }
    if (this.hp <= 0) this.die(s); return true;
  }
  // who a death with no blade in it belongs to: whoever kicked you just now, or else the last to draw blood from this life
  owed() { return (this.shoveT || -99) > this.time - 6 && this.lastFrom ? this.lastFrom : this.bledBy; }
  // back from a fall nobody caused: in the state you jumped in
  resume(c) { this.hp = clamp(c.hp, 1, this.maxHp); this.cracks = c.cracks; if (c.broken) { this.broken = true; this.vm.setLen(0.4); this.fig.setWeapon('katana', 0.4); } }
  shove(kx, ky, kz, s = {}) { if (this.dead || this.dashI > 0 || this.invuln > 0.4) return false; const m = 1 + (this.maxHp - this.hp) * 0.13; if (this.plant) { kx *= 0.2; ky *= 0.1; kz *= 0.2; } if (this.skew) this.slideOff(false); this.act = null; this.plant = null; this.vel.set(kx * m, ky, kz * m); this.body.grounded = false; this.knock = 0.4; this.stun = Math.max(this.stun, 0.28); this.lastFrom = s.id || this.lastFrom || 0; this.shoveT = this.time; if (s.name) G.lastHitBy = s.name; this.cp.kick(-2.4); this.vm.pos.kick(5); G.shake(0.5); Sound.kick(); return true; }
  die(s = {}) {
    if (this.dead) return; if (this.skew) this.slideOff(false); this.left = { hp: this.hp, cracks: this.cracks, broken: this.broken }; this.dead = true; this.deadT = 0; this.hp = 0; this.act = null; this.plant = null; this.frenzyT = 0; G.lastHitBy = s.name || G.lastHitBy; this.cause = s.cause || 'blade'; Sound.pdeath(); G.slowmo(0.28, 0.9); this.vm.root.visible = false;
    this.fig.mat.colorWrite = true; this.fig.mat.depthWrite = true; this.fig.showStrands(true); const v = this.vel.clone().multiplyScalar(0.7); if (s.x !== undefined && this.cause !== 'fall') { const dx = this.pos.x - s.x, dz = this.pos.z - s.z, d = Math.hypot(dx, dz) || 1; v.x += (dx / d) * 4.5; v.z += (dz / d) * 4.5; v.y = Math.max(v.y, 3.4); }
    this.updateBody(0.016); this.rag = this.fig.ragdoll(v, 1.4); if (this.cause === 'blade' && ((s.dmg || 1) >= 2 || Math.random() < 0.35) && Settings.gore) { this.severed = ['head', 'armR', 'armL', 'waist'][Math.floor(Math.random() * 4)]; this.rag.sever(this.severed, new V3(v.x * 0.5 + rand(-2, 2), rand(3, 5.5), v.z * 0.5 + rand(-2, 2))); this.rag.dismember(Math.floor(rand(1, 4)), v); a_.set(this.pos.x, this.pos.y + 1.3, this.pos.z); FX.blood(a_.clone(), 80, v.clone().normalize(), 7); FX.gibs(a_, 14, v.clone().multiplyScalar(0.4), 3, 0.04); Sound.sever(1); } else if (this.cause === 'blade') { const q = this.rag.by.chest; if (q) this.rag.wound(q, a_.set(0.04, 0.26, -0.1), b_.set(0, 0.5, -1), 1, 5); } this.rag.twitch = this.severed === 'head' ? 1.4 : 2.4;
    G.onPlayerDeath(s);
  }

  // ---------- presentation ----------
  pose(dt) {
    const V = this.vm, A = this.act; let rate = 11, o = { bx: 0, by: 0, loose: 1 }; const run = this.runK, ph = this.phase; o.bx = Math.sin(ph) * 0.013 * run + Math.sin(this.time * 1.1) * 0.0022; o.by = -Math.abs(Math.cos(ph)) * 0.017 * run + Math.sin(this.time * 1.7) * 0.0035;
    if (A && A.k === 'slash') {
      if (A.t < A.w) { V.cut(A.rho, -1.6, 0.36); rate = 46; } else { const u = (A.t - A.w) / A.a, live = u < 1.7, phi = u < 1 ? lerp(-1.5, 1.3, easeOut(u)) : lerp(1.3, 0.42, smooth(1, 2.3, u)); V.cut(A.rho, phi, lerp(0.42, 0.36, clamp(u - 1, 0, 1))); rate = A.t < A.next ? Infinity : 10; if (A.t >= A.next) this.idlePose(V); if (live) V.arc(A.rho, u < 1 ? phi : 1.3, 1.5 * clamp(u < 1 ? u * 2.4 : 2 - u, 0, 1), 0.42, this.frenzyT > 0 ? '#ff5040' : A.crit ? '#ffd870' : '#cdeaff', (A.fin ? 1.25 : 0.95) * clamp(1.7 - u, 0, 1)); } o.loose = 0.3; o.oneHand = Math.abs(Math.sin(A.rho)) > 0.82 && A.t < A.next;
    } else if (A && A.k === 'charge') { const c = A.c, sh = c >= 1 ? 0.0012 : 0.0006 * c; V.aim([-0.13 + rand(-sh, sh), -0.235 + rand(-sh, sh), -0.36], [-0.42, -0.3, 0.86], [0.2, 0.9, 0.35]); rate = 16; o.loose = 0.35; o.left = { p: [-0.23, -0.3, -0.24], r: [0.9, 0.5, 0.4] };
    } else if (A && (A.k === 'iai' || A.k === 'rec')) { const u = A.k === 'iai' ? clamp(A.t / 0.09, 0, 1) : 1, phi = lerp(-1.6, 1.3, easeOut(u)); if (A.k === 'iai' || A.d < 0.3 || A.t < A.d - 0.25) { V.cut(0.1, phi, 0.46); rate = A.k === 'iai' ? Infinity : 9; } else { this.idlePose(V); rate = 8; } if (A.k === 'iai') V.arc(0.1, phi, 2.6 * u, 0.46, '#ffffff', 1.6 * clamp(1.6 - A.t / 0.14, 0, 1)); o.loose = 0.2;
    } else if (A && A.k === 'thrust') { if (A.t < A.w) { V.aim([0.21, -0.2, -0.26], [-0.1, 0.1, -1], [-0.25, -0.95, 0]); rate = 30; } else if (A.t < A.w + 0.24) { const u = easeOut3(clamp((A.t - A.w) / A.a, 0, 1)); V.aim([lerp(0.21, 0.13, u), lerp(-0.2, -0.2, u), lerp(-0.26, -0.7, u)], [-0.17, 0.2, -1], [-0.3, -0.95, -0.14]); rate = Infinity; o.loose = 0.1; o.oneHand = true; } else { this.idlePose(V); rate = 7; }
    } else if (this.skew) { this.holdPose(V, o); rate = this.skew.t < 0.12 ? 60 : 26;
    } else if (A && A.k === 'flick') { if (A.t < 0.13) V.cut(-0.5, -1.0, 0.36); else if (A.t < 0.36) V.cut(-0.5, 1.15, 0.44); else this.idlePose(V); rate = A.t < 0.13 ? 18 : A.t < 0.36 ? 42 : 9; o.oneHand = A.t < 0.36;
    } else if (this.plant) { if (this.plant.k === 'wall') { V.aim([0.05, 0.02, -0.52], [0, -0.06, -1], [0, -1, 0]); o.loose = 0.2; } else V.aim([0.02, -0.16, -0.5], [0, -0.97, -0.22], [0, -0.2, 0.97]); rate = 24;
    } else if (this.blocking) { V.aim([0.2, -0.155, -0.45], [-0.9, 0.42, -0.1], [0.28, 0.62, -0.72]); rate = 34; o.loose = 0.45;
    } else if (this.stun > 0 || this.down > 0) { V.aim([0.24, -0.33, -0.4], [0.35, 0.72, -0.6], [-0.1, -0.5, -0.85]); rate = 9;
    } else if (this.tauntT > 0) { V.aim([0.12, -0.05, -0.5], [0.1, 0.98, -0.1], [-0.2, 0, -1]); rate = 9; } else this.idlePose(V);
    if (A && A.k === 'kick') { o.kick = Math.sin(clamp(A.t / 0.34, 0, 1) * PI) ** 0.7; o.lower = 0.05 * o.kick; }
    V.steel.u.uBlood.value = this.gore; V.mat.u.uBlood.value = this.gore * 0.62; const g = V.steel.u, hot = this.riposte > 0 || (A && A.k === 'charge' && A.c >= 1); g.uFlash.value.set(1, hot ? 0.8 : 0.12, hot ? 0.35 : 0.06, hot ? 0.3 + 0.12 * Math.sin(this.time * 24) : this.frenzyT > 0 ? 0.26 + 0.1 * Math.sin(this.time * 17) : 0); V.update(dt, rate, o);
  }
  // the hands go where the wound is: what shows of the blade ends exactly at his chest
  holdPose(V, o) {
    const S = this.skew, f = S.f, w = f.woundPt(a_).sub(this.eye), cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), x = w.x * cy - w.z * sy, fz = -(w.x * sy + w.z * cy), z = fz * cp + w.y * sp, y = w.y * cp - fz * sp, k = Math.tan(29 * PI / 180) / Math.tan(Gfx.camera.fov * PI / 360) * clamp(z, 0.72, 1.15) / Math.max(z, 0.3), end = b_.set(clamp(x * k, -0.5, 0.5), clamp(y * k, -0.6, 0.45), -clamp(z, 0.72, 1.15)), jx = Math.sin(this.time * 23) * 0.006 * (0.4 + S.x), grip = c_.set(0.13 + jx, -0.27 + S.x * 0.012, -0.3), d = d_.subVectors(end, grip).normalize(); grip.copy(end).addScaledVector(d, -0.43);
    V.tp.copy(grip); basisQ(V.tq, d, e_.set(-0.3, -0.95, 0)); o.loose = 0.15; o.oneHand = true;
  }
  idlePose(V) { const low = this.combat <= 0 && this.runK > 0.75 ? 1 : 0; if (low) V.aim([0.27, -0.3, -0.4], [0.3, 0.72, -0.62], [-0.2, -0.45, -0.87]); else V.aim([0.2, -0.215, -0.47], [-0.09, 0.5, -0.86], [-0.06, -0.86, -0.5]); }
  updateBody(dt) { // the body that casts your shadow
    const f = this.fig, A = this.act; f.pos.copy(this.pos); f.yaw = this.yaw; let o = { vx: this.vel.x, vz: this.vel.z, crouch: A && A.k === 'charge' ? 0.5 : 0.12, twist: -0.2, headPitch: this.pitch, wr: 30, air: !this.body.grounded };
    if (A && A.k === 'slash') { const u = (A.t - A.w) / A.a; f.aimCut(A.rho, u < 0 ? -1.8 : lerp(-1.5, 1.3, clamp(u, 0, 1)), 0.44); o.twist = Math.cos(A.rho) * -lerp(-0.5, 0.5, clamp(u, 0, 1)); o.lean = 0.2; } else if ((A && A.k === 'thrust') || this.skew) f.aimAt([0.06, -0.14, 0.46], [0, 0.03, 1], [0, -1, 0]); else if (A && A.k === 'iai') f.aimCut(0.1, 1.3, 0.5); else if (A && A.k === 'charge') f.aimAt([-0.16, -0.42, 0.16], [-0.3, -0.3, -0.9], [0, 0.9, -0.3]); else if (this.blocking) f.aimAt([0.16, -0.05, 0.42], [-0.9, 0.42, 0.1], [0.2, 0.6, 0.7]); else f.aimAt([0.08, -0.28, 0.3], [-0.12, 0.75, 0.55], [0.1, -0.5, 0.8]); if (A && A.k === 'kick') o.kick = Math.sin(clamp(A.t / 0.34, 0, 1) * PI); f.update(dt, o);
  }
  updateCamera(dt) {
    const cam = Gfx.camera, s = Settings.shake; if (this.dead) return; const cr = this.act && this.act.k === 'charge' ? 0.22 : this.down > 0 ? 0.75 : this.plant && this.plant.k === 'ground' ? 0.35 : 0; this.eyeH += (EYE - cr - this.eyeH) * damp(this.down > 0 ? 14 : 11, dt);
    const p = this.cp.update(dt) * 0.05, y = this.cy.update(dt) * 0.05, r = this.cr.update(dt) * 0.05, d = this.cd.update(dt) * 0.045, f = this.fv.update(dt); this.trauma = Math.max(0, this.trauma - dt * 1.9); const t = this.trauma * this.trauma * s, T = this.time * 34, n = (a) => Math.sin(T * (1 + a * 0.13) + a * 11) * 0.6 + Math.sin(T * 1.73 + a * 5) * 0.4, run = this.runK; const side = this.input ? this.input[0] : 0; this.tilt = (this.tilt || 0) + ((-side * 0.011 * (this.body.grounded ? 1 : 0.5)) - (this.tilt || 0)) * damp(7, dt);
    const Y = this.stepY === undefined || Math.abs(this.pos.y - this.stepY) > 1.2 || !this.body.grounded ? this.pos.y : lerp(this.stepY, this.pos.y, damp(18, dt)); this.stepY = Y; // glide over steps and bumps
    cam.position.set(this.pos.x, Y + this.eyeH + d - Math.abs(Math.cos(this.phase)) * 0.026 * run * s, this.pos.z); cam.rotation.order = 'YXZ'; cam.rotation.set(clamp(this.pitch + p * s + n(1) * t * 0.05, -1.56, 1.56), this.yaw + y * s + n(2) * t * 0.045, r * s + this.tilt * s + this.leanA * s + n(3) * t * 0.055 + (this.down > 0 ? 0.16 * smooth(0, 0.3, this.down) : 0));
    const h = Settings.fov * PI / 180, v = 2 * Math.atan(Math.tan(h / 2) * 9 / 16) * 180 / PI, z = this.act && this.act.k === 'charge' ? -7 * this.act.c : this.frenzyT > 0 ? 3 : 0; this.zoom = (this.zoom || 0) + (z - (this.zoom || 0)) * damp(8, dt); cam.fov = clamp(v + f * 1.6 + this.zoom, 30, 120); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
export { easeInOut };
