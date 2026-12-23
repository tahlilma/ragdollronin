// Foes: shared body, damage, guarding and death; then the five kinds that walk the roads.
// Each mind is a generator that yields once per frame, so an attack reads top to bottom like a script.
import * as THREE from 'three';
import { TAU, clamp, lerp, rand, pick, smooth, damp, angDiff, easeOut, yawOf, Settings } from './util.js';
import { Gfx } from './gfx.js';
import { Figure, STYLES, warmLook } from './figure.js';
import { FX, Trail } from './fx.js';
import { Sound } from './audio.js';
import { G } from './state.js';
import { Shot, aimBallistic } from './projectiles.js';

const V3 = THREE.Vector3, PI = Math.PI, a_ = new V3(), b_ = new V3(), c_ = new V3(), m_ = new THREE.Matrix4();
export const BARKS = {
  aggro: ['Have at thee!', 'HYAAH!', 'For the clan!', 'Is that a noodle?', 'Prepare yourself!', 'You again?!', 'Halt!', 'Ronin scum!'],
  die: ['Ow.', 'Tell my mother...', 'Worth it.', 'Not the face!', 'Dishonor!', 'I slipped!', 'Ack!', 'Lag!', 'Unfair...'],
  archer: ['Hold still!', 'Arrows! Lots!', 'Pew.', 'Eat feathers!'], shatter: ['My blade!', 'No...', 'Mercy!'],
};
// rho: direction the blade travels, seen from behind the wielder (0 right, PI/2 up)
export const KINDS = {
  samurai: { name: 'a samurai', hp: 4, speed: 4.3, weapon: 'katana', wlen: 0.76, cracks: 3, guard: 0.34, hold: 3.3, atks: [
    { rho: PI + 0.7, wind: 0.5, act: 0.15, rec: 0.5, range: 1.95, start: 2.7, lunge: 7 }, { rho: 0.12, wind: 0.48, act: 0.15, rec: 0.5, range: 1.95, start: 2.6, lunge: 6, arc: 1 }, { rho: -PI / 2, wind: 0.62, act: 0.13, rec: 0.6, range: 2.1, start: 2.8, lunge: 7 }] },
  heavy: { name: 'a very large samurai', hp: 7, s: 1.18, speed: 3.1, weapon: 'katana', wlen: 0.96, cracks: 4, guard: 0.26, hold: 3.6, mass: 1.8, poise: true, atks: [
    { rho: -PI / 2, wind: 0.74, act: 0.15, rec: 0.75, range: 2.3, start: 3.1, lunge: 6.5, dmg: 2, heavy: true, slam: true }, { rho: PI - 0.12, wind: 0.62, act: 0.18, rec: 0.6, range: 2.3, start: 2.9, lunge: 5, dmg: 2, heavy: true, arc: 1.3 }, { rho: 0.2, wind: 0.6, act: 0.18, rec: 0.6, range: 2.3, start: 2.9, lunge: 5, dmg: 2, heavy: true, arc: 1.3 }, { ram: true, wind: 0.8, act: 0.55, rec: 0.9, range: 0.95, start: 5.5, lunge: 10.5, dmg: 1, unblock: true, heavy: true, arc: 1.2 }] },
  spear: { name: 'a spearman', hp: 4, speed: 3.7, weapon: 'spear', wlen: 1.75, cracks: 3, guard: 0.3, hold: 4.3, atks: [
    { thrust: true, wind: 0.62, act: 0.16, rec: 0.85, range: 3.3, start: 3.7, lunge: 4.5, arc: 0.34 }, { thrust: true, wind: 0.62, act: 0.16, rec: 0.25, range: 3.3, start: 3.7, lunge: 4.5, arc: 0.34, next: { thrust: true, wind: 0.42, act: 0.16, rec: 0.9, range: 3.5, start: 4, lunge: 6, arc: 0.34 } }, { rho: PI, wind: 0.72, act: 0.2, rec: 0.7, range: 2.7, start: 2.9, lunge: 2, arc: 1.3 }] },
  ninja: { name: 'a shinobi', hp: 2, speed: 6.4, weapon: 'katana', wlen: 0.52, cracks: 2, evade: 0.42, hold: 4.6, atks: [
    { rho: PI + 0.5, wind: 0.36, act: 0.11, rec: 0.16, range: 1.75, start: 3.6, lunge: 12, next: { rho: -0.2, wind: 0.24, act: 0.11, rec: 0.3, range: 1.75, start: 2.3, lunge: 7 } }, { rho: -PI / 2 - 0.4, wind: 0.36, act: 0.11, rec: 0.32, range: 1.8, start: 3.8, lunge: 12 }] },
  archer: { name: 'an archer', hp: 2, speed: 4.2, weapon: 'bow', wlen: 1, cracks: 9, hold: 13, atks: [{ shoveK: true, wind: 0.45, act: 0.14, rec: 0.5, range: 1.35, start: 1.7, lunge: 3 }] },
};

// Nearly half of every army are women. They fight exactly like the men: only the look, the voice and the name differ
const WOMEN = 0.45, NAMES = { spear: 'a spearwoman', ninja: 'a kunoichi' };
export function lookOf(key, fem) { const id = fem && key + 'F' in STYLES ? key + 'F' : key, own = G.world.t.troops && G.world.t.troops[key]; /* some chapters dress their soldiers to stand out from the ground */ return { style: own ? Object.assign({}, STYLES[id], own) : STYLES[id], gkey: own ? id + '@' + G.world.def.theme : id }; }
export function warmTroops() { for (const key in KINDS) for (const fem of [false, true]) { const L = lookOf(key, fem); warmLook(L.gkey, L.style); } for (const k of ['player', 'playerF']) warmLook(k, STYLES[k]); } // cut every costume before the fight, not during it
export class Foe {
  constructor(key, x, z, yaw, o = {}) {
    const T = o.T || KINDS[key]; this.T = T; this.kind = key; this.name = T.name; this.s = T.s || 1; this.hp = this.maxHp = o.hp || T.hp; this.r = 0.36 * this.s * (T.wide || 1); this.h = 1.8 * this.s; this.speed = T.speed; this.combo = o.combo || 1; this.volley = o.volley || 1; this.cracksMax = T.cracks; this.cracks = 0; this.broken = false; this.wlen = T.wlen; this.tempo = o.tempo || 1;
    const y = G.world.groundAt(x, z, Math.max(G.world.baseY(x, z), G.world.height(x, z)) + 2.2); this.body = { pos: new V3(x, y + (o.drop || 0), z), vel: new V3(), r: this.r, h: this.h, grounded: !o.drop, landV: 0 }; this.pos = this.body.pos; this.vel = this.body.vel; this.yaw = yaw; this.want = new V3(); this.home = this.pos.clone();
    this.fem = !!T.woman || (o.fem === undefined ? key + 'F' in STYLES && Math.random() < WOMEN : !!o.fem); if (this.fem && NAMES[key]) this.name = NAMES[key];
    this.fig = new Figure(key, { s: this.s, weapon: T.weapon, wlen: T.wlen, rim: T.rim, ...lookOf(key, this.fem) }).addTo(Gfx.scene); if (T.weapon && T.weapon !== 'bow') { this.trail = new Trail(T.trailCol || '#ffe0d0', 0.12, 30); Gfx.scene.add(this.trail.mesh); }
    this.dead = false; this.remove = false; this.state = 'idle'; this.st = 0; this.ps = { k: 'idle' }; this.o = {}; this.flash = 0; this.stag = 0; this.execT = 0; this.bleedT = 0; this.knock = 0; this.cool = rand(0.3, 1.1); this.pressure = 0; this.aware = !!o.aware; this.dir = Math.random() < 0.5 ? 1 : -1; this.t = 0; this.wr = 14; this.epoch = 0; this.shoveT = -9; this.tellK = 0; this.grav = 1; this.vRate = (T.voice || (this.fem ? { heavy: 0.88, ninja: 1.04 } : { heavy: 0.8, ninja: 1.07, spear: 0.97, archer: 1.04 })[key] || (this.fem ? 0.98 : 0.95)) * (T.title ? 1 : rand(0.93, 1.07)); this.maimed = false; this.fearT = 0; this.lurk = !!o.lurk; this.sleep = !!o.sleep; this.phantom = !!o.phantom; this.wallT = rand(0, 0.25); this.walled = false; if (this.phantom) { this.hp = this.maxHp = 1; this.noSever = true; }
    this.go(this.brain()); this.pose(0.016); this.fig.snapWeapon(); this.pose(0.016);
  }
  dispose() { G.attackers.delete(this); this.fig.dispose(); if (this.trail) this.trail.dispose(); }
  go(gen) { if (this.held) return; this.co = gen; this.epoch++; } // nobody on the end of a sword makes plans
  set(s) { this.state = s; this.st = 0; }

  update(dt) {
    this.t += dt; this.st += dt; for (const k of ['flash', 'execT', 'knock', 'cool', 'tellK', 'throwT']) if (this[k] > 0) this[k] -= dt; this.pressure = Math.max(0, this.pressure - dt * 0.45);
    if (this.bleedT > 0 && Settings.gore) { this.bleedT -= dt; this.fig.woundAt(a_); b_.set(a_.x - this.pos.x, 0.05, a_.z - this.pos.z).normalize(); FX.jet(a_, b_, Math.min(0.3, 0.09 * this.bleedT) * (0.45 + 0.55 * Math.sin(this.t * 11)), dt, this.vel); }
    if (this.maimed) { this.hemorrhage(dt); if (this.dead) return; }
    this.o = {}; this.want.set(0, 0, 0); this.wr = 14; this.ps.live = false; const e = this.epoch, r = this.co.next(dt); if (r.done && this.epoch === e) this.go(this.brain());
    this.physics(dt); if (this.dead) return; this.pose(dt);
  }
  physics(dt) {
    const v = this.vel, b = this.body; if (this.held) { const P = this.held, D = 0.72 + this.r, x = P.pos.x + P.fwd.x * D - this.pos.x, z = P.pos.z + P.fwd.z * D - this.pos.z; v.x = clamp(x * 18, -14, 14); v.z = clamp(z * 18, -14, 14); } else if (this.knock > 0) { const k = Math.exp(-(b.grounded ? 3.2 : 0.3) * dt); v.x *= k; v.z *= k; } else { const k = damp(b.grounded || this.fly ? 11 : 1.5, dt); v.x += (this.want.x - v.x) * k; v.z += (this.want.z - v.z) * k; if (this.fly) v.y += (this.want.y - v.y) * k; }
    b.bound = this.bound === undefined ? G.bound : this.bound; b.hitWall = false; const air = !b.grounded; G.world.move(b, dt, this.fly ? { fly: true } : this.grav !== 1 ? { grav: 21 * this.grav } : undefined); if (air && b.grounded && b.landV < -4) { FX.dust(this.pos, 5, this.s); Sound.at(this.pos, 'land'); if (this.s > 1.5) G.shakeAt(this.pos, 0.5); } b.landV = 0; this.tilt = b.hitWall;
    if (this.boss && G.world.def.duel) this.stayUp();
    if (!this.boss && (this.pos.y < G.world.baseY(this.pos.x, this.pos.z) - 7 || (G.world.burny && this.pos.y < G.world.lavaY(this.pos) + 0.2))) { this.fell(); return; }
    if (!this.boss && this.knock > 0) for (const hz of G.world.hazards) { const dx = this.pos.x - hz.x, dz = this.pos.z - hz.z, c = Math.cos(hz.h), s = Math.sin(hz.h); if (Math.abs(dx * c - dz * s) < hz.w && Math.abs(dx * s + dz * c) < hz.d && this.pos.y < G.world.height(this.pos.x, this.pos.z) + 0.5) { FX.text(a_.set(this.pos.x, this.pos.y + 2, this.pos.z), 'SKEWERED', '#ff6a4a', 26, { font: 'mincho' }); this.hp = 0; this.die({ dmg: 3, dir: new V3(0, 1, 0), p: this.pos.clone().setY(this.pos.y + 0.8), away: new V3(), rho: 0, from: G.player, kind: 'spikes' }); return; } }
  }
  // a boss knows where the pits are, however he leaps
  stayUp() { const W = G.world, p = this.pos, s = this.sure || (this.sure = { x: this.A.x, z: this.A.z }); if (!W.floor(p.x, p.z)) { if (W.floor(p.x, s.z)) p.z = s.z; else if (W.floor(s.x, p.z)) p.x = s.x; else { p.x = s.x; p.z = s.z; } const y = W.baseY(p.x, p.z); if (p.y < y) { p.y = y; this.vel.y = Math.max(0, this.vel.y); } } s.x = p.x; s.z = p.z; }
  fell() { this.dead = this.remove = true; G.attackers.delete(this); if (G.world.burny && this.pos.y > G.world.baseY(this.pos.x, this.pos.z) - 13) { for (let i = 0; i < 22; i++) FX.flame(this.pos.x + rand(-0.7, 0.7), this.pos.y + rand(0, 1.8), this.pos.z + rand(-0.7, 0.7), rand(1, 1.8)); Sound.at(this.pos, 'sizzle', 1.2); } if (this.t - this.shoveT < 5 || this.t - (this.hitT || -9) < 5) { FX.text(null, 'RING OUT', '#ffd76a', 26, { font: 'mincho', y: 0.14 }); G.player.onKill(this); Sound.riposte(); } else G.kills++; this.voice('scream', { vol: 0.9, rev: 0.3 }); }
  voice(kind, o) { if (this.T.beast) kind = 'beast'; Sound.voice(this, kind, a_.set(this.pos.x, this.pos.y + this.h * 0.9, this.pos.z), o); }

  // ---------- senses and steps ----------
  get P() { return G.player; }
  flat() { return Math.hypot(this.P.pos.x - this.pos.x, this.P.pos.z - this.pos.z); }
  toP() { return yawOf(this.P.pos.x - this.pos.x, this.P.pos.z - this.pos.z); }
  face(dt, rate = 9) { const d = angDiff(this.yaw, this.toP()); this.yaw += clamp(d, -rate * dt, rate * dt); }
  // walk in a direction unless it ends in a fall
  walk(dx, dz, sp) { const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; if (this.body.grounded && !this.boss && (!G.world.safe(this.pos.x + dx * 0.9, this.pos.z + dz * 0.9, this.pos.y) || (G.world.rigs.length && G.world.hot(this.pos.x + dx * 0.9, this.pos.z + dz * 0.9) && !G.world.hot(this.pos.x, this.pos.z)))) { this.dir *= -1; return false; } if (!this.boss && G.world.edge(this.pos.x + dx, this.pos.z + dz) > 3 && G.world.edge(this.pos.x, this.pos.z) < G.world.edge(this.pos.x + dx, this.pos.z + dz)) { this.dir *= -1; return false; } this.want.set(dx * sp, 0, dz * sp); return true; }
  fwd(k = 1, out = c_) { return out.set(-Math.sin(this.yaw) * k, 0, -Math.cos(this.yaw) * k); }
  // walls between the two of you? (asked a few times a second, not every frame)
  look(dt) { const W = G.world, cut = !!W.def.duel; if (!W.maze && !cut) return; if ((this.wallT -= dt) > 0) return; this.wallT = 0.22; const P = this.P; this.cut = cut && !W.walkable(this.pos, P.pos); this.walled = (W.maze || this.kind === 'archer') && this.flat() > 1.2 && W.blocked(a_.set(this.pos.x, this.pos.y + 1.3, this.pos.z).clone(), P.centre(b_).clone()); }
  veiled() { return G.world.maze && !!G.world.hitSeg(a_.set(this.pos.x, this.pos.y + 1.5, this.pos.z).clone(), this.P.centre(b_).clone()); }
  // round the corner and through the door
  follow() { const t = G.world.toward(this.pos, this.P.pos), dx = t.x - this.pos.x, dz = t.z - this.pos.z; this.ps = { k: 'run' }; const y = yawOf(dx, dz); this.yaw += angDiff(this.yaw, y) * 0.12; this.walk(dx, dz, this.speed); }
  sees() { const P = this.P; if (P.dead) return false; const d = this.flat(); if (this.lurk) { if (d < 3.1 && Math.abs(P.pos.y - this.pos.y) < 2) { this.lurk = false; return true; } return false; } if (this.sleep) { if (d < 1.5) this.sleep = false; return !this.sleep; } if (d < 19 && this.veiled()) return false; return d < 19 && Math.abs(P.pos.y - this.pos.y) < 6 && (d < 9 || Math.abs(angDiff(this.yaw, this.toP())) < 1.6); }
  token() { if (G.attackers.has(this)) return true; if (G.attackers.size >= G.maxAttackers() || G.time < (G.tokenT || 0)) return false; G.attackers.add(this); return true; }
  free() { if (G.attackers.delete(this)) G.tokenT = G.time + 0.28; }
  say(list, k = 1) { if (Math.random() < k) FX.text(a_.set(this.pos.x, this.pos.y + this.h + 0.35, this.pos.z), Array.isArray(list) ? pick(list) : list, '#fff', 15, { bubble: true, life: 1.7, vy: 0.12 }); }
  bladeTip(out) { if (!this.fig.weapon) return this.fig.world('haR', out); this.fig.blade(b_, out); return out; }
  tell(red) { this.tellK = 0.4; this.tellRed = red; const p = this.bladeTip(new V3()); if (red) { FX.glint(p, '#ff3a20', 1.5 * this.s); FX.text(a_.set(this.pos.x, this.pos.y + this.h + 0.45, this.pos.z), '危', '#ff2a1a', 46, { font: 'mincho', life: 0.7, vy: 0.2 }); Sound.at(this.pos, 'danger'); } else { FX.glint(p, '#fff6d8', this.s); Sound.at(this.pos, 'tell'); } }

  // ---------- minds ----------
  *wait(t, f) { while (t > 0) { const dt = yield; t -= dt; if (f) f(dt); } }
  *brain() {
    this.free();
    while (!this.aware) { this.set('idle'); this.ps = { k: this.lurk ? 'wind' : 'low', rho: -1.57, u: 1 }; if (this.sleep) { this.o.crouch = 0.9; this.o.lean = 0.5; this.o.headPitch = 0.5; } const dt = yield; if (this.sees()) { this.alert(); } else if (this.P.dead) yield; void dt; }
    while (true) {
      const dt = yield; const P = this.P; if (P.dead) { this.ps = { k: 'low' }; this.free(); continue; }
      if (this.state !== 'near') this.set('near'); this.ps = { k: 'idle' }; this.face(dt, 7); const d = this.flat(), dy = P.pos.y - this.pos.y; if (d > 30 && !G.bound) { this.aware = false; return; } this.look(dt); if (this.kind === 'ninja' && this.cut && !this.walled && !(this.throwT > 0) && d < 15) { yield* this.throwStar(); continue; } if (this.walled || this.cut) { this.free(); this.follow(); continue; }
      // hears an iai being drawn, and usually has the sense to raise his guard
      const A = P.act; if (A && A.k === 'charge' && A !== this.readIai && d < 9 && this.T.guard) { this.readIai = A; if (!this.maimed && Math.random() < (this.T.poise ? 0.8 : 0.5)) { this.free(); yield* this.guard(1.3, true); continue; } }
      if (this.kind === 'ninja' && this.cool <= 0.4 && !(this.throwT > 0) && d > 4.4 && d < 15) { yield* this.throwStar(); continue; }
      if (this.cool <= 0 && d < 9 && Math.abs(dy) < 2.2 && this.token()) { const a = pick(this.T.atks.filter((q) => !(this.broken && q.ram))); yield* this.engage(a); this.free(); this.cool = rand(0.7, 1.6) * (this.maimed ? 0.5 : 1); continue; }
      this.circle(d);
    }
  }
  alert() { this.aware = true; this.say(this.kind === 'archer' ? BARKS.archer : BARKS.aggro, 0.4); this.voice('cry', { vol: 0.75 }); for (const f of G.foes) if (!f.aware && !f.boss && !f.lurk && !f.sleep && f.pos.distanceTo(this.pos) < 9) { f.aware = true; f.cool += rand(0.2, 0.9); } }
  // drift around you at arm's length, keeping apart from the others
  circle(d) {
    const P = this.P, dx = (P.pos.x - this.pos.x) / (d || 1), dz = (P.pos.z - this.pos.z) / (d || 1), hold = this.T.hold + (G.attackers.size && !G.attackers.has(this) ? 1.2 : 0); let x = -dz * this.dir * 0.55, z = dx * this.dir * 0.55; const gap = d - hold; const k = clamp(gap * 0.8, -1, 1); x += dx * k; z += dz * k; if (Math.random() < 0.004) this.dir *= -1;
    for (const f of G.foes) if (f !== this && !f.dead) { const ex = this.pos.x - f.pos.x, ez = this.pos.z - f.pos.z, l = Math.hypot(ex, ez); if (l < 2.3 && l > 0.01) { x += (ex / l) * (2.3 - l) * 0.8; z += (ez / l) * (2.3 - l) * 0.8; } }
    const l = Math.hypot(x, z); if (l > 0.15) this.walk(x, z, gap > 2.5 ? this.speed : Math.min(1, l) * (this.kind === 'ninja' ? 3.6 : 1.7));
  }
  *engage(a) { // close the distance, then strike
    let t = 0; while (true) { const d = this.flat() - this.P.r; if (d <= a.start) break; const dt = yield; t += dt; if (t > 2.6 || this.P.dead) return; this.set('near'); this.ps = { k: 'run' }; this.face(dt, 9); if (!this.walk(this.P.pos.x - this.pos.x, this.P.pos.z - this.pos.z, this.speed * 1.15)) return; }
    let n = 0, q = a; while (q && n < 5) { const r = yield* this.attack(q); n++; if (r === 'stop') return; q = q.next || (n < this.combo ? { ...pick(this.T.atks.filter((z) => !z.ram)), wind: 0.34 } : null); if (q && this.flat() > q.start + 1.6) return; }
  }
  *attack(a) {
    const P = this.P, sp = this.tempo * (a.tempo || 1), act = a.act, hitAt = act * 0.36, W = Math.max(a.wind / sp, 0.4 - hitAt), /* however fast the combo, the glint always comes 0.36 s before the blade */ warn = Math.max(0.05, W + hitAt - (a.unblock ? 0.62 : 0.36)); let t = 0, told = false; this.atk = a; this.set('wind'); this.ps = { k: a.thrust ? 'cock' : a.ram ? 'ram' : a.shoveK ? 'guard' : 'wind', rho: a.rho, u: 0 };
    while (t < W) { const dt = yield; t += dt; this.ps.u = t / W; this.o.crouch = 0.26; this.o.lean = -0.05; const lock = W - t < 0.09; if (!lock) this.face(dt, a.turn || 8); if (!told && t >= warn) { told = true; this.tell(a.unblock); } const d = this.flat() - P.r - this.r; if (d > a.range * 0.8 && !lock) this.walk(P.pos.x - this.pos.x, P.pos.z - this.pos.z, 1.5); }
    if (!told) this.tell(a.unblock);
    this.set('strike'); Sound.at(this.pos, this.s > 1.1 || a.heavy ? 'airBig' : 'air', 1); if (Math.random() < (a.heavy || a.ram ? 0.95 : 0.6)) this.voice('shout', { vol: a.heavy ? 0.8 : 0.6 }); t = 0; let hit = false; this.ps = { k: a.thrust ? 'thrust' : a.ram ? 'ram' : a.shoveK ? 'shove' : 'cut', rho: a.rho, u: 0, live: !a.ram && !a.shoveK };
    const d0 = this.flat() - P.r - this.r, go = a.ram ? a.lunge : clamp((d0 - 0.75) / act, 0, a.lunge);
    while (t < act) {
      const dt = yield; t += dt; this.ps.u = Math.min(1, t / act); this.ps.live = !a.ram && !a.shoveK; this.o.crouch = 0.3; this.o.lean = 0.22; const f = this.fwd(); if (a.ram ? this.flat() > 0.9 : this.flat() - P.r - this.r > 0.55) { if (this.boss || G.world.safe(this.pos.x + f.x * 0.8, this.pos.z + f.z * 0.8, this.pos.y)) { this.want.set(f.x * go, 0, f.z * go); this.vel.x = this.want.x; this.vel.z = this.want.z; } } else { this.vel.x *= 0.7; this.vel.z *= 0.7; }
      if (!hit && (a.ram || t >= hitAt)) { const r = this.land(a); if (r !== 'whiff' || !a.ram) hit = true; if (r === 'perfect' || r === 'clash') return 'stop'; if (r === 'block') this.blocked = true; if (a.slam) { const p = a_.set(this.pos.x + f.x * 1.5, 0, this.pos.z + f.z * 1.5); p.y = G.world.height(p.x, p.z) + 0.1; FX.dust(p, 7, 1.2); FX.spark(p, 10, null, 1, 5); G.shakeAt(p, 0.35); Sound.at(p, 'boom', 0.45); } }
    }
    this.set('rec'); t = 0; const R = (a.next || (this.combo > 1 && !a.last)) ? Math.min(a.rec, 0.3) : a.rec / Math.sqrt(sp); if (this.trail) this.trailOut = 0.1; while (t < R) { const dt = yield; t += dt; this.ps = { k: a.thrust ? 'thrust' : a.shoveK ? 'guard' : a.ram ? 'down' : 'follow', /* a charge has no angle to follow through */ rho: a.rho, u: 1 - smooth(0.35, 1, t / R) * (a.thrust ? 0.7 : 1) }; this.o.lean = 0.12; this.o.crouch = 0.2; if (t > R * 0.6) this.face(dt, 5); }
    return 'ok';
  }
  // does the blow reach you?
  land(a) {
    const P = this.P, dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z, d = Math.hypot(dx, dz) - P.r - this.r * 0.6, reach = a.range * (this.broken && !a.ram ? 0.66 : 1); if (d > reach || Math.abs(P.pos.y - this.pos.y) > (a.tall || 1.5) * Math.max(1, this.s) || Math.abs(angDiff(this.yaw, yawOf(dx, dz))) > (a.arc || 0.8)) return 'whiff'; if (a.low && P.pos.y - this.pos.y > 0.55) return 'whiff'; if (G.world.maze) { a_.set(this.pos.x, this.pos.y + 1.2, this.pos.z); P.centre(b_); if (G.world.blocked(a_, b_)) return 'whiff'; G.world.slit(a_.clone(), b_.clone()); }
    const dmg = Math.max(1, (a.dmg || 1) - (this.broken ? 1 : 0)); return P.receive({ src: this, x: this.pos.x, z: this.pos.z, dmg, name: this.name, unblock: a.unblock, heavy: a.heavy, kb: a.kb || (a.ram ? 12 : undefined), up: a.up, atk: a });
  }
  *guard(T, iai) { this.set('guard'); let t = 0; while (t < T) { const dt = yield; t += dt; this.ps = { k: 'guard' }; this.wr = 26; this.face(dt, 11); this.o.crouch = 0.22; if (iai && !(this.P.act && ['charge', 'iai'].includes(this.P.act.k))) break; const d = this.flat(); if (d > this.T.hold + 1.5) this.walk(this.P.pos.x - this.pos.x, this.P.pos.z - this.pos.z, 1.4); } }
  *counter() { yield* this.guard(0.12); if (this.flat() < 3.4 && (G.attackers.has(this) || this.token())) { const a = this.T.atks.filter((q) => !q.ram)[0]; yield* this.attack({ ...a, wind: Math.min(a.wind, 0.42) }); this.free(); this.cool = rand(0.8, 1.6); } }
  *stagger(T, down) { this.free(); this.set('stagger'); this.stagT = T; let t = 0; while (t < T || !this.body.grounded) { const dt = yield; t += dt; this.ps = { k: 'down' }; this.wr = 9; this.o.crouch = down ? 0.85 : 0.4; this.o.lean = down ? 0.5 : 0.18 + Math.sin(t * 9) * 0.05; this.o.roll = Math.sin(t * 7) * 0.12; this.o.headPitch = 0.4; if (t > 6) break; } this.cool = Math.max(this.cool, 0.35); }
  *flinch() { this.set('flinch'); let t = 0; while (t < 0.26) { t += yield; this.ps = { k: 'down' }; this.o.crouch = 0.25; } this.cool = Math.max(this.cool, 0.15); }
  // he has just watched somebody come apart
  *cower() { this.free(); this.set('flinch'); this.voice('cry', { vol: 0.8, rate: 1.12 }); let t = 0; while (t < 0.95) { const dt = yield; t += dt; this.ps = { k: 'down' }; this.o.crouch = 0.3; this.o.lean = -0.16; this.o.headPitch = -0.1; this.face(dt, 9); if (t < 0.6) this.walk(this.pos.x - this.P.pos.x, this.pos.z - this.P.pos.z, 3); } this.cool = Math.max(this.cool, 0.5); }
  *evade() { // backflip out of reach, leaving smoke behind
    this.free(); this.set('evade'); FX.smoke(a_.copy(this.pos).setY(this.pos.y + 0.7), 8, '#5a5a66', 0.8, 0.5, 0.55); Sound.at(this.pos, 'poof'); const f = this.fwd(-1).clone(); let k = 8.5; if (!G.world.safe(this.pos.x + f.x * 4, this.pos.z + f.z * 4, this.pos.y)) { f.set(f.z, 0, -f.x).multiplyScalar(this.dir); if (!G.world.safe(this.pos.x + f.x * 3, this.pos.z + f.z * 3, this.pos.y)) k = 0; } this.vel.set(f.x * k, 6.2, f.z * k); this.body.grounded = false; this.knock = 0.5; let t = 0; while (t < 0.62) { t += yield; this.fig.flip = -smooth(0.02, 0.5, t) * TAU; this.o.air = true; this.ps = { k: 'idle' }; if (t > 0.1 && this.body.grounded) break; } this.fig.flip = 0; this.knock = 0; this.cool = rand(0.3, 0.8); this.throwT = Math.min(this.throwT || 0, 0.2); }
  *throwStar() { this.set('throw'); let t = 0, done = false; this.ps = { k: 'wind', rho: PI, u: 1 }; while (t < 0.62) { const dt = yield; t += dt; this.face(dt, 12); if (t < 0.42) this.ps = { k: 'wind', rho: PI, u: 1 }; else this.ps = { k: 'cut', rho: PI, u: clamp((t - 0.42) / 0.12, 0, 1) }; if (t - dt < 0.08 && t >= 0.08) { FX.glint(this.bladeTip(new V3()), '#a8e8ff', 0.8); Sound.at(this.pos, 'tell'); } if (!done && t > 0.45) { done = true; const p = a_.set(this.pos.x, this.pos.y + 1.4, this.pos.z).add(this.fwd(0.5)).clone(), q = this.P.centre(b_).clone(); G.shots.push(new Shot('shuriken', p, aimBallistic(p, q, 19, 1.5, 0.35), { src: this })); Sound.at(this.pos, 'swing'); } } this.throwT = rand(2.4, 4); this.cool = Math.max(this.cool, 0.3); }

  // ---------- getting hurt ----------
  frontal(h) { return Math.abs(angDiff(this.yaw, yawOf(-h.away.x, -h.away.z))) < 1.25; }
  // may turn a cut aside: returns 'guard', 'miss' or null
  defend(h) {
    const S = this.state, T = this.T, busy = S === 'hung' || S === 'wind' || S === 'strike' || S === 'rec' || S === 'stagger' || S === 'flinch' || S === 'throw' || S === 'evade' || !this.body.grounded; if (h.kind === 'shot' || !this.frontal(h)) return null; if (S === 'guard') return 'guard'; if (busy || h.kind === 'iai' || !this.aware) return null;
    if (T.evade && Math.random() < T.evade) { this.go(this.evade()); return 'miss'; } if (T.guard && !this.broken && !this.maimed && Math.random() < T.guard + this.pressure * 0.2 - (h.crit ? 0.3 : 0)) return 'guard'; return null;
  }
  takeCut(h) {
    if (this.dead || this.ghost > 0) return 'miss'; this.hitT = this.t; const was = this.state; if (!this.aware) { this.aware = true; h.dmg += 1; h.sneak = true; if (this.sleep && !this.boss && h.kind !== 'shot') { this.execT = 1; h.slept = true; } this.sleep = this.lurk = false; }
    let exec = false; if (this.execT > 0 && h.kind !== 'shot') { exec = true; this.execT = 0; h.dmg = this.boss ? Math.max(h.dmg, 8) : Math.max(h.dmg, this.hp); h.exec = true; }
    const D = exec ? null : this.defend(h);
    if (D === 'miss') return 'miss';
    if (D === 'guard') { const p = this.bladeTip(new V3()).lerp(h.p, 0.65); FX.spark(p, 18, a_.copy(h.away).negate(), 0.9, 6); FX.light(p, 9, '#ffc890', 0.14); Sound.at(this.pos, 'block', 1.1); this.fig.hitP -= 0.12; this.vel.addScaledVector(h.away, 2.4); this.pressure = 0; if (h.kind === 'iai') FX.text(p, 'GUARDED', '#cfe0ff', 18); if (Math.random() < 0.62 && this.T.guard) this.go(this.counter()); else this.go(this.guard(0.4)); return 'guard'; }
    if (this.state === 'stagger' && !exec && h.kind !== 'shot') h.dmg += 1;
    this.hp -= h.dmg; this.flash = h.kind === 'thrust' || h.rip ? 0.03 : 0.13; this.woundY = clamp(h.p.y - this.pos.y, 0.3, this.h); this.bleedT = Math.max(this.bleedT, 2.5 + h.dmg * 1.3); this.pressure += 1; const big = h.dmg >= 3; this.fig.wound(h.p, h.dir, (h.kind === 'thrust' ? 0.05 : 0.1 + Math.min(4, h.dmg) * 0.03), 0.03 + 0.035 * h.dmg); FX.blood(h.p, 18 + h.dmg * 13, a_.copy(h.dir).addScaledVector(h.away, h.kind === 'thrust' ? -0.5 : 0.45).clone(), 4 + h.dmg * 0.9); if (big && !this.boss) FX.gibs(h.p, 2, h.dir, 2.5, 0.03); FX.spark(h.p, 5, h.dir, 0.7, 6, '#ffd9b0'); this.cutMark(h); if (this.T.poise || this.boss) Sound.at(this.pos, 'armor'); Sound.at(this.pos, 'flesh', h.dmg);
    this.fig.hitP += 0.32 * (this.boss ? 0.4 : 1) * (big ? 1.5 : 1); this.fig.hitR += Math.cos(h.rho) * 0.34 * (this.boss ? 0.4 : 1);
    if (exec) { FX.text(a_.set(this.pos.x, this.pos.y + this.h + 0.2, this.pos.z), h.slept ? 'NEVER WOKE UP' : 'EXECUTED', '#ff3a2a', 38, { font: 'mincho', life: 1.3 }); Sound.execute(); G.slowmo(0.16, 0.6); G.flash(0.3, '#ff2010'); G.shake(0.7); G.stop(0.12); FX.blood(h.p, 70, h.dir, 8); FX.lensBlood(5); } else if (h.crit) { FX.text(h.p, h.kind === 'iai' ? '一閃' : 'RIPOSTE', '#ffe14a', h.kind === 'iai' ? 40 : 26, { font: 'mincho' }); G.shake(0.3); } else if (h.sneak) FX.text(h.p, 'UNSEEN', '#cfe0ff', 20); else if (h.rip) FX.text(h.p, '裂', '#ff4a34', 54, { font: 'mincho' }); else if (big && h.kind !== 'thrust') FX.text(h.p, 'CRITICAL', '#ffe14a', 22);
    if (h.skewer && !exec && (this.hp <= 0 || was === 'stagger' || this.maimed || this.hp <= this.maxHp * 0.4) && (!this.T.poise || was === 'stagger')) { this.impale(h.from, h.p); return 'skewer'; }
    if (this.hp <= 0) { this.die(h); return 'kill'; } if (h.kind !== 'thrust') this.voice(this.boss ? 'effort' : 'pain', { vol: this.boss ? 0.5 : 0.75, rate: big ? 1.05 : 1 });
    if (!this.boss) { const m = 1 / (this.T.mass || 1); this.vel.addScaledVector(h.away, 3.4 * h.dmg * m); this.knock = 0.13; if (h.dmg >= 2 && h.kind !== 'shot' && h.kind !== 'thrust' && !this.maimed && this.T.weapon !== 'bow' && Math.random() < (big ? 0.65 : 0.4) && this.lose(h)) return 'hit'; }
    this.onHurt(h, exec); return 'hit';
  }
  // run through and still standing
  impale(P, p) { this.hp = Math.max(1, this.hp); this.free(); this.execT = 0; this.knock = 0; this.fig.flip = 0; this.hangY = clamp(p.y - this.pos.y, this.h * 0.5, this.h * 0.74); this.voice('choke', { vol: 0.95 }); this.go(this.hung()); this.held = P; terrify(this, 5); }
  *hung() { this.set('hung'); let t = 0; while (this.held) { const dt = yield; t += dt; const P = this.held; this.yaw += angDiff(this.yaw, P.yaw + PI) * damp(12, dt); this.ps = { k: 'hung' }; this.wr = 8; this.o.crouch = 0.24 + 0.05 * Math.sin(t * 6); this.o.lean = 0.2 + 0.07 * Math.sin(t * 11); this.o.roll = Math.sin(t * 5.3) * 0.09; this.o.headPitch = 0.35 + 0.3 * Math.sin(t * 3.1); this.o.headYaw = Math.sin(t * 4.2) * 0.35; } }
  woundPt(out) { return out.set(this.pos.x - Math.sin(this.yaw) * 0.17 * this.s, this.pos.y + (this.hangY || this.h * 0.62), this.pos.z - Math.cos(this.yaw) * 0.17 * this.s); }
  // off the blade again, on his own two feet if he has the blood left
  unhook(dmg, d) { this.hp -= dmg; FX.blood(this.woundPt(a_).clone(), 26, b_.copy(d).negate().setY(0.2).clone(), 4); this.vel.set(d.x * 3.5, 1, d.z * 3.5); this.knock = 0.2; if (this.hp <= 0) this.die({ dmg: 1, kind: 'thrust', dir: d.clone(), p: this.woundPt(new V3()), away: d.clone().multiplyScalar(0.4), rho: 0, from: G.player }); else { this.voice('pain', { vol: 0.8 }); this.go(this.stagger(1.1)); } }
  fling(d) { const m = 1 / Math.sqrt(this.T.mass || 1); this.hp -= 2; this.vel.set(d.x * 14.5 * m, 3.6, d.z * 14.5 * m); this.body.grounded = false; this.knock = 0.7; this.shoveT = this.t; this.fig.hitP += 0.7; this.voice('scream', { vol: 0.9 }); this.go(this.flung(d)); }
  *flung(d) {
    this.set('stagger'); this.stagT = 9; const hit = new Set(); let t = 0; while (t < 0.18 || (!this.body.grounded && t < 3)) { const dt = yield; t += dt; this.ps = { k: 'down' }; this.wr = 9; this.o.crouch = 0.5; this.o.lean = -0.5; this.o.air = true; for (const f of G.foes) if (f !== this && !f.dead && !hit.has(f) && !(f.ghost > 0) && Math.hypot(f.pos.x - this.pos.x, f.pos.z - this.pos.z) < this.r + f.r + 0.4 && Math.abs(f.pos.y - this.pos.y) < 1.5) { hit.add(f); f.bowled(d); this.vel.multiplyScalar(0.72); }
      if (this.tilt && t > 0.03) { this.hp -= 2; const p = this.woundPt(new V3()); FX.blood(p, 40, d.clone(), 6); Sound.at(this.pos, 'bodyfall', 1, true); Sound.at(this.pos, 'flesh', 3); G.shakeAt(this.pos, 0.4); this.vel.x *= -0.2; this.vel.z *= -0.2; break; } }
    if (this.hp <= 0) this.die({ dmg: 2, kind: 'thrust', dir: d.clone(), p: this.woundPt(new V3()), away: d.clone().multiplyScalar(0.6), rho: 0, from: G.player, thrown: true }); else yield* this.stagger(1.2, true);
  }
  bowled(d) { FX.text(a_.set(this.pos.x, this.pos.y + this.h + 0.2, this.pos.z), 'BOWLED OVER', '#ffd76a', 22, { font: 'mincho' }); Sound.at(this.pos, 'kick'); G.stop(0.05); this.aware = true; if (this.boss) { if (!this.inv) { this.hp = Math.max(1, this.hp - 2); this.flash = 0.13; this.fig.hitP += 0.3; } return; } this.takeKick(d.clone()); this.hp -= 1; this.flash = 0.13; FX.blood(this.woundPt(new V3()), 18, d.clone(), 4); if (this.hp <= 0) this.die({ dmg: 1, kind: 'thrust', dir: d.clone(), p: this.woundPt(new V3()), away: d.clone(), rho: 0, from: G.player, thrown: true }); }
  /* The left arm goes. He cannot guard any more and is bleeding out, so he has nothing left to be careful about. */
  lose(h) {
    const o = this.fig.maim(a_.copy(h.dir).multiplyScalar(2.6).addScaledVector(h.away, 1.4).add(b_.set(0, 3.2, 0)).clone(), rand(0.3, 0.7)); if (!o) return false; this.maimed = true; this.bledT = 0; this.gushT = 3.2; this.fig.oneHand = true; G.corpses.push({ ...o, t: 0, s: this.s, limb: true }); this.fig.stumpAt(a_, b_); FX.blood(a_.clone(), 38, b_.clone().addScaledVector(h.dir, 0.8), 6); FX.gibs(a_, 3, h.dir, 2.4, 0.034); Sound.at(this.pos, 'sever', 0.95); this.voice('scream', { vol: 0.95 }); FX.text(a_.set(this.pos.x, this.pos.y + this.h + 0.2, this.pos.z), 'DISARMED', '#ff6a4a', 24, { font: 'mincho' }); G.shake(0.3); terrify(this, 5); this.go(this.stagger(0.85)); return true;
  }
  hemorrhage(dt) { this.gushT = Math.max(0.55, this.gushT - dt); this.fig.stumpAt(a_, b_); const k = Math.min(1, this.gushT / 2.2) * (0.35 + 0.65 * Math.max(0, Math.sin(this.t * 6.2))); FX.jet(a_, b_, k * 0.8, dt, this.vel); if (!this.tap || !this.tap.on) this.tap = this.tapped ? null : Sound.gush(this.pos, 0.7); this.tapped = true; if (this.tap) { this.tap.set(this.pos, k * 0.8); if (this.gushT <= 0.56) { this.tap.stop(0.5); this.tap = null; } }
    this.bledT += dt; if (this.bledT > 5) { this.bledT = 0; this.hp--; this.flash = 0.08; if (this.hp <= 0) { this.die({ dmg: 1, dir: new V3(0, -1, 0), p: this.pos.clone().setY(this.pos.y + 1), away: new V3(), rho: 0, from: G.player, kind: 'bled' }); FX.text(a_.set(this.pos.x, this.pos.y + 1.6, this.pos.z), 'BLED OUT', '#ff6a4a', 22, { font: 'mincho' }); } } }
  // a hairline of light along the wound
  cutMark(h) { if (h.kind === 'thrust' || h.rip) return; const l = 0.55 + Math.min(5, h.dmg) * 0.16, d = a_.copy(h.dir).normalize(); FX.streak(h.p.clone().addScaledVector(d, -l), h.p.clone().addScaledVector(d, l), 0.03, h.dmg >= 3 ? '#ffd0a0' : '#ffffff', 0.15, 4); }
  onHurt(h, exec) { const S = this.state; if (exec || S === 'stagger') return; if (h.kind === 'iai' || h.dmg >= 3) { this.go(this.stagger(this.T.poise ? 0.45 : 0.75)); return; } if (this.T.poise && S !== 'near' && S !== 'guard') return; if (S === 'wind' && h.dmg < 2 && this.st > 0.22) return; if (S !== 'strike') this.go(this.flinch()); }
  takeKick(d, from) {
    if (this.dead || this.ghost > 0 || this.held) return; this.aware = true; const m = (1 + (1 - this.hp / this.maxHp) * 0.55) / (this.T.mass || 1); this.vel.set(d.x * 10.5 * m, 3.2 * Math.min(1, m), d.z * 10.5 * m); this.body.grounded = false; this.knock = 0.42; this.shoveT = this.t; this.fig.hitP += 0.5; this.voice('pain', { vol: 0.6 }); if (this.state === 'guard') FX.text(a_.set(this.pos.x, this.pos.y + this.h, this.pos.z), 'GUARD BROKEN', '#ffd0a0', 18); this.go(this.stagger(this.state === 'guard' ? 1.0 : this.T.poise ? 0.5 : 0.75)); void from;
  }
  onParried(s, p) { this.vel.addScaledVector(this.fwd(-1), 3.5); this.knock = 0.15; this.fig.hitP -= 0.3; this.go(this.stagger(this.kind === 'spear' ? 1.4 : this.T.poise ? 1.05 : 1.2)); this.crack(p); }
  onBlocked() { this.vel.addScaledVector(this.fwd(-1), 2); }
  onClash() { this.vel.addScaledVector(this.fwd(-1), 3); this.go(this.stagger(0.4)); }
  // perfect parries crack the blade; enough of them and it shatters
  crack(p) {
    if (this.broken || !this.fig.weapon || this.T.weapon === 'bow') return; this.cracks++; const tip = p || this.bladeTip(new V3()); if (this.cracks < this.cracksMax) { Sound.crack(); FX.chunks(tip, 3, '#dfe8ea', null, 0.04, 3, true); FX.text(a_.copy(tip).setY(tip.y + 0.35), `CRACK ${this.cracks}/${this.cracksMax}`, '#ffe9a8', 17); return; }
    this.broken = true; this.wlen *= 0.45; this.fig.setWeapon(this.T.weapon, this.wlen); this.execT = 2.3; Sound.shatter(); FX.chunks(tip, 16, '#dfe8ea', null, 0.075, 6, true); FX.parryBurst(tip, 1.1, '#e8f4ff'); G.stop(0.1); G.slowmo(0.25, 0.55); G.shake(0.5); FX.text(a_.set(this.pos.x, this.pos.y + this.h + 0.3, this.pos.z), 'SHATTERED', '#ffffff', 34, { font: 'mincho', life: 1.2 }); if (!this.boss) this.say(BARKS.shatter, 0.7); this.go(this.stagger(2.3, true));
  }
  die(h) {
    if (this.dead) return; if (this.phantom) { this.vanish(); return; } this.dead = this.remove = true; this.held = null; this.free(); if (this.tap) { this.tap.stop(0.1); this.tap = null; } const v = a_.copy(h.away || c_.set(0, 0, 0)).multiplyScalar(2.2 + Math.min(4, h.dmg) * 0.9).clone(); v.y = 1.6 + Math.max(0, h.dir.y) * 2.2; v.addScaledVector(h.dir, 1.4); v.add(b_.copy(this.vel).multiplyScalar(0.35)); if (h.kind === 'bled') v.multiplyScalar(0.3); this.fig.flip = 0; this.fig.flash(1, 1, 1, 0); const rag = this.fig.ragdoll(v, h.dmg >= 3 ? 1.5 : 0.9), soft = h.kind === 'spikes' || h.kind === 'bled' || (h.kind === 'thrust' && !h.exec) || h.kind === 'shot';
    const chop = Settings.gore && !soft && !this.noSever, off = chop ? rag.hew(h, h.exec || h.dmg >= 3 || h.kind === 'iai' || h.fin, h.kind) : null, whole = off === 'torso' || off === 'halves', mute = off === 'head' || off === 'skull'; h.off = off; const P = rag.p;
    if (chop) { // and then the rest of him: how much goes depends on how hard it was
      const wild = h.exec || h.rip, crawls = !mute && !wild && !this.boss && off !== 'halves' && P.neck && Math.random() < (off === 'torso' ? 0.5 : off === 'leg' ? 0.85 : 0.3), n = wild ? 4 + Math.floor(rand(0, 4)) : (h.dmg >= 3 || h.kind === 'iai' ? 1 + Math.floor(rand(0, 3)) : h.fin ? 1 + Math.floor(rand(0, 2)) : Math.random() < 0.55 ? 1 : 0) + (G.player.frenzyT > 0 ? 2 : 0);
      const went = rag.dismember(crawls ? Math.max(1, n) : n, c_.copy(h.away).multiplyScalar(1.6).addScaledVector(h.dir, 2).clone(), crawls ? /^(head|ua|fa)/ : null); if (went.length) { this.hewn = went; FX.gibs(h.p, 3 * went.length, h.dir, 3.2, 0.034); if (went.includes('head')) FX.gibs(P.head.p, 5, null, 2.4, 0.03); if (went.length > 1) setTimeout(() => Sound.at(this.pos, 'sever', 0.7), 90); }
      if (crawls && (off === 'torso' || went.some((k) => /^(th|sh)/.test(k)))) { rag.crawlT = rand(3.5, 7); rag.crawlD = new V3(h.away.x, 0, h.away.z); if (rag.crawlD.lengthSq() < 0.01) rag.crawlD.set(0, 0, -1); rag.crawlD.applyAxisAngle(b_.set(0, 1, 0), rand(-0.7, 0.7)).normalize(); }
    } else if (Settings.gore && h.kind === 'thrust' && rag.by.chest) rag.gut(rag.by.chest, null, h.p, b_.copy(h.away).setY(0.1).clone(), v, 0.8); // run through: some of it follows the blade out
    if (Settings.gore) { const d = h.dir.clone().addScaledVector(h.away, 0.3); FX.blood(h.p, off ? (whole ? 74 : 56) : 34, d, off ? 7.2 : 5.5); FX.gout(h.p, d, whole ? 1.7 : 1.25, 0.5); if (off) FX.gibs(h.p, whole ? 22 : mute ? 12 : 7, d.multiplyScalar(2.4), 3, whole ? 0.05 : 0.036, whole ? 'torso' : off === 'skull' ? 'head' : ''); if (!off) { const q = rag.by.chest; if (q) rag.wound(q, a_.copy(h.p).applyMatrix4(m_.copy(q.W).invert()).multiplyScalar(0.8), h.kind === 'shot' ? c_.set(0, 0.2, -1) : c_.set(0, 0.5, -1), 0.6, 3.5); } if (this.flat() < 2.8) FX.lensBlood(whole ? 7 : off ? 5 : 2); }
    rag.twitch = whole ? 3 : mute ? 1.5 : 2.2; Sound.at(this.pos, whole ? 'bisect' : off ? 'sever' : 'flesh', off ? 1 : 3); if (mute || (off === 'halves')) { Sound.hush(this); Sound.at(this.pos, 'gurgle', 0.75); } else this.voice(off ? (Math.random() < 0.6 ? 'agony' : 'scream') : h.kind === 'bled' ? 'gurgle' : Math.random() < 0.55 ? 'dying' : 'scream', { vol: off ? 1 : 0.85, delay: 0.04, rev: 0.12 }); if (this.T.barks !== false && !this.boss && !off) this.say(BARKS.die, 0.35);
    if (off && h.kind !== 'bled' && (whole || mute || h.exec)) terrify(this, h.exec ? 8.5 : 6.5);
    if (this.trail) { this.trail.dispose(); this.trail = null; } G.corpses.push({ fig: this.fig, rag, t: 0, s: this.s, who: this }); G.player.onKill(this, h);
  }

  // nobody was ever there
  vanish() { this.dead = this.remove = true; this.free(); const p = a_.set(this.pos.x, this.pos.y + 1, this.pos.z).clone(); FX.smoke(p, 16, '#b088e0', 1.4, 0.7, 0.6); FX.glow(p, 1.8, '#d890ff', 0.3, 1.6); for (let i = 0; i < 16; i++) FX.glow(p.clone().add(b_.set(rand(-0.6, 0.6), rand(-0.9, 0.9), rand(-0.6, 0.6))), 0.12, '#e8b0ff', rand(0.4, 1), 2); Sound.at(this.pos, 'fox'); Sound.at(this.pos, 'poof'); FX.text(p, 'no one', '#f0c8ff', 18, { life: 1.1 }); }
  // ---------- looks ----------
  pose(dt) {
    const f = this.fig, q = this.ps, o = this.o, spear = this.T.weapon === 'spear', bow = this.T.weapon === 'bow'; f.pos.copy(this.pos); f.yaw = this.yaw; f.offHand = null; let wr = this.wr;
    switch (q.k) {
      case 'wind': { const u = easeOut(clamp((q.u || 0) * 1.6, 0, 1)); f.aimCut(q.rho, lerp(-0.7, -2.05, u), 0.34); o.twist = o.twist === undefined ? Math.cos(q.rho) * 0.65 * u : o.twist; wr = 13; break; }
      case 'cut': case 'follow': { const u = q.k === 'cut' ? easeOut(q.u) : 1; f.aimCut(q.rho, q.k === 'cut' ? lerp(-1.95, 1.35, u) : lerp(0.4, 1.35, q.u), 0.46); o.twist = -Math.cos(q.rho) * 0.65 * (q.k === 'cut' ? u * 2 - 1 : q.u); wr = q.k === 'cut' ? Infinity : 12; break; }
      case 'cock': f.aimAt([0.2, -0.16, -0.02 - 0.12 * smooth(0, 0.6, q.u)], [-0.1, 0.02, 1], [0, -1, 0]); o.twist = -0.75; wr = 12; break;
      case 'thrust': f.aimAt([0.06, -0.12, lerp(0, 0.52, easeOut(q.u))], [0, 0.02, 1], [0, -1, 0]); o.twist = lerp(-0.6, 0.35, q.u); wr = 60; break;
      case 'guard': f.aimAt([0.16, -0.02, 0.4], [-0.9, 0.4, 0.12], [0.2, 0.55, 0.75]); break;
      case 'shove': f.aimAt([0.05, -0.1, 0.55], [0, 1, 0], [0, 0, 1]); wr = 40; break;
      case 'ram': f.aimAt([0.2, -0.5, -0.1], [0.2, 0.35, -0.9], [0, -1, -0.3]); o.lean = 0.62; o.crouch = 0.4; o.twist = 0.7; break;
      case 'hung': f.aimAt([0.34, -0.4, 0.1], [0.5, -0.75, 0.3], [0, -0.7, -0.6]); f.offHand = this.maimed ? null : [-0.03 + Math.sin(this.t * 13) * 0.015, -0.1, 0.3]; break;
      case 'down': f.aimAt([0.28, -0.42, 0.2], [0.35, -0.62, 0.65], [0, -0.7, -0.6]); break;
      case 'low': if (spear) f.aimAt([0.2, -0.32, 0.12], [0.05, 0.98, 0.1], [0, 0, 1]); else if (bow) f.aimAt([0.24, -0.4, 0.16], [0, 1, 0.1], [0, 0, 1]); else f.aimAt([0.24, -0.46, 0.12], [0.1, -0.5, 0.85], [0, -0.8, -0.5]); break;
      case 'run': if (spear) f.aimAt([0.16, -0.24, 0.16], [-0.1, 0.25, 0.95], [0, -1, 0.2]); else f.aimAt([0.24, -0.26, 0.04], [0.3, 0.55, -0.75], [0, 0.6, 0.6]); o.lean = 0.2; break;
      case 'draw': f.aimAt([-0.12, 0.02, 0.5], [0.12, 0.99, 0], [0, 0, 1]); f.offHand = [lerp(-0.08, 0.16, q.u), 0.03, lerp(0.42, 0.02, q.u)]; o.twist = -0.55 * q.u; break;
      case 'custom': q.f(f, o); wr = q.wr || wr; break;
      default: if (spear) f.aimAt([0.13, -0.24, 0.14], [-0.12, 0.12, 0.98], [0, -1, 0.1]); else if (bow) f.aimAt([0.12, -0.24, 0.32], [0.3, 0.95, 0], [0, 0, 1]); else f.aimAt([0.08, -0.26, 0.3], [-0.12, 0.72, 0.6], [0.1, -0.5, 0.8]); if (o.twist === undefined) o.twist = -0.22; if (o.crouch === undefined) o.crouch = 0.13;
    }
    if (wr === Infinity) f.snapWeapon(); const w = this.wantFig || this.vel; const P = this.P; if (this.aware && P && !o.headYaw && !o.headPitch) { o.headYaw = angDiff(this.yaw, this.toP()); o.headPitch = clamp(Math.atan2(P.pos.y + 1.5 - this.pos.y - this.h * 0.9, Math.max(1, this.flat())), -0.6, 0.6); }
    f.update(dt, { vx: w.x, vz: w.z, wr: wr === Infinity ? 200 : wr, air: !this.body.grounded && !this.fly, ground: this.body.grounded && this.near ? this.groundFn : undefined, ...o });
    const fl = this.flash > 0 ? 0.75 * Math.min(1, this.flash * 12) : 0, tk = this.tellK > 0 && this.state === 'wind' ? this.tellK : 0; if (fl) f.flash(1, 0.92, 0.85, fl); else if (this.execT > 0) f.flash(1, 0.12, 0.08, -0.7 - 0.3 * Math.sin(this.t * 16)); else if (tk && this.tellRed) f.flash(1, 0.1, 0.04, tk * 0.9); else if (this.glowF) this.glowF(f); else f.flash(1, 1, 1, 0);
    if (this.trail) { if (q.live) { f.blade(b_, c_); if (spear) b_.lerp(c_, 0.6); else b_.lerp(c_, 0.25); this.trail.push(b_, c_); } this.trail.update(dt); }
  }
  get near() { return this.flat() < 16; }
  groundFn = (x, z) => G.world.groundAt(x, z, this.pos.y + 0.5);
}

// ---------- the archer keeps his distance ----------
const ARROW = 27, CUE = 0.36;
export class Archer extends Foe {
  constructor(x, z, yaw, o) { super('archer', x, z, yaw, o); this.cool = rand(0.8, 1.8); }
  *brain() {
    this.free(); while (!this.aware) { this.set('idle'); this.ps = { k: 'low' }; yield; const P = this.P, d = this.flat(); if (!P.dead && d < 24 && Math.abs(P.pos.y - this.pos.y) < 9 && (d < 12 || Math.abs(angDiff(this.yaw, this.toP())) < 1.4) && !this.veiled()) this.alert(); }
    while (true) {
      const dt = yield, P = this.P; this.set('near'); this.ps = { k: 'idle' }; if (P.dead) { this.ps = { k: 'low' }; continue; } this.face(dt, 7); const d = this.flat(); if (d > 36) { this.aware = false; return; } this.look(dt); if (this.walled) { if (d < 26) this.follow(); continue; }
      if (d < 2 && this.cool < 1.2 && this.token()) { yield* this.attack(this.T.atks[0]); this.free(); this.cool = rand(0.5, 1); continue; }
      if (d < 7) { if (!this.walk(this.pos.x - P.pos.x, this.pos.z - P.pos.z, this.speed * 0.85)) this.walk(-(P.pos.z - this.pos.z) * this.dir, (P.pos.x - this.pos.x) * this.dir, 2.4); if (d < 4.5) continue; } if (this.cool <= 0 && d < 27 && G.time >= (G.bowT || 0)) { yield* this.shoot(); this.cool = rand(1.3, 2.3); }
    }
  }
  // Every arrow keeps the promise the blades make: the glint comes 0.36 s before it lands. From close by that is on the bow, from afar on the arrow itself.
  // Bows take turns, and nobody looses into the moment a blade is falling.
  *shoot() {
    for (let i = 0; i < this.volley; i++) {
      const T = i ? 0.55 : 0.95, atk = this.atk = { unblock: false, ranged: true }; this.set('wind'); Sound.at(this.pos, 'bow'); let t = 0, told = false, held = 0, close = false; G.bowT = G.time + T + 0.35;
      while (t < T) {
        const dt = yield; t += dt; this.face(dt, 10); this.ps = { k: 'draw', u: clamp(t / (T * 0.7), 0, 1) }; if (told) continue; const early = CUE - (this.pos.distanceTo(this.P.pos) - 1) / ARROW; if (t < T - Math.max(0.02, early)) continue;
        if (held < 0.9 && G.foes.some((f) => f !== this && !f.dead && f.atk !== atk && (f.state === 'strike' || f.state === 'wind') && f.atk && !f.atk.ranged && f.flat() < 5)) { held += dt; t -= dt; G.bowT += dt; continue; }
        told = true; if (early > 0) { close = true; this.tell(false); }
      }
      const p = this.fig.world('haR', new V3()).add(this.fwd(0.35)), q = this.P.centre(new V3()); q.y += 0.1; G.shots.push(new Shot('arrow', p, aimBallistic(p, q, ARROW, 6, i ? 0.7 : 0.15), { src: this, cue: close ? 0 : CUE })); Sound.at(this.pos, 'loose'); this.set('strike'); this.ps = { k: 'draw', u: 0 }; yield* this.wait(0.06);
    }
    this.set('rec'); yield* this.wait(0.45);
  }
}
export function makeEnemy(type, x, z, yaw, o = {}) { return type === 'archer' ? new Archer(x, z, yaw, o) : new Foe(type, x, z, yaw, o); }

// ---------- fear ----------
// The nearest one or two who see it lose their nerve for a second. Big men and shinobi have seen worse.
export function terrify(v, r) { const l = G.foes.filter((f) => f !== v && !f.dead && !f.boss && f.aware && !f.held && !f.T.poise && f.kind !== 'ninja' && f.fearT < G.time && f.body.grounded && !['strike', 'stagger', 'evade'].includes(f.state) && f.pos.distanceTo(v.pos) < r).sort((a, b) => a.pos.distanceToSquared(v.pos) - b.pos.distanceToSquared(v.pos)).slice(0, 2); for (const f of l) { f.fearT = G.time + 9; f.go(f.cower()); } return l.length; }

// ---------- the dead ----------
/* Your boot finds whatever is lying in front of it. A head goes where you are looking, or at whoever is nearest to
 * that, and it hurts about as much as you would think. */
export function kickRemains(P) {
  let n = 0; for (const c of G.corpses) { const R = c.rag; for (const q of R.pieces) { if (!q.a) continue; const free = q.lump || c.limb; _k.subVectors(q.a.p, P.pos); const y = _k.y; _k.y = 0; const d = _k.length(); if (d > 1.75 || y > 1.5 || y < -0.6 || _k.dot(P.fwd) < d * 0.45) continue; n++;
      if (!free) { q.a.v.addScaledVector(P.fwd, 1.6).y += 0.7; R.still = 0; continue; } const t = P.target(16, 0.35), v = t ? _v.set(t.pos.x, t.pos.y + t.h * 0.72, t.pos.z).sub(q.a.p) : _v.copy(P.look).multiplyScalar(9).setY(2.6), L = Math.hypot(v.x, v.z) || 1, T = L / 16; v.set((v.x / L) * 16, t ? v.y / T + 9.5 * T : 5, (v.z / L) * 16); for (const o of R.island(q.a)) o.v.copy(v); R.still = 0; if (q.lump) { q.lump.w.set(rand(-20, 20), rand(-20, 20), rand(-20, 20)); q.k2 = 1; } R.fly = { q: q.a, t: 1.4, head: !!q.lump }; Sound.at(q.a.p, 'kick'); FX.blood(q.a.p, 10, P.fwd, 4); return 2; } } return n;
}
// Cutting at a body that is already down takes pieces off it.
export function hackRemains(P, A) {
  let best = null, bd = 0.62; for (const c of G.corpses) { if (c.out) continue; for (const L of [1.1, 1.7, 2.2]) { _k.copy(P.eye).addScaledVector(P.look, L); const o = c.rag.nearest(_k); if (o.q && o.d < bd) { bd = o.d; best = { c, q: o.q }; } } } if (!best || !Settings.gore) return false; const { c, q } = best, R = c.rag, p = q.a.p.clone(), cs = Math.cos(A.rho), dir = new V3(Math.cos(P.yaw) * cs, Math.sin(A.rho), -Math.sin(P.yaw) * cs), n = dir.clone().cross(P.look).normalize(); let r = null;
  const small = q.n !== 'chest' && q.n !== 'hips'; R.crawlT = 0; if (small && (q.lump || q.lopped)) { R.burst(q); Sound.at(p, 'sever', 0.8); Sound.at(p, 'splat', 1); return true; }
  if (q.n === 'head' && !q.lump) r = R.behead(n); else if (q.a && q.b && !q.c && !q.lopped) r = R.lop(q.n.startsWith('ft') ? 'sh' + q.n[2] : q.n, rand(0.3, 0.7), n); else if (!R.halved && (q.n === 'chest' || q.n === 'hips')) { const o = R.p.hip.p.clone().lerp(R.p.neck.p, rand(0.3, 0.7)), y = R.p.neck.p.clone().sub(R.p.hip.p).normalize(), s = R.slice(o, y.lerp(n, 0.25).normalize()); r = s && s.up; }
  if (r) { R.push(r, dir.multiplyScalar(2).add(_v.set(0, 2.4, 0))); Sound.at(p, 'sever', 0.9); FX.gibs(p, 7, null, 2.8, 0.036, R.halved && !small ? 'torso' : ''); } else if (!small && R.dismember(1, dir).length) { Sound.at(p, 'sever', 0.9); FX.gibs(p, 6, null, 2.8, 0.036); } else { q.a.v.y += 1.2; R.still = 0; Sound.at(p, 'flesh', 2); } FX.blood(p, r ? 40 : 20, _v.set(0, 1, 0).addScaledVector(P.look, -0.5).clone(), 4.2); return true;
}
const _k = new V3(), _v = new V3();
// The iai goes through the dead as well as the living
export function mowRemains(a, b) {
  if (!Settings.gore) return 0; let n = 0; const d = _v.subVectors(b, a).clone().setY(0), L = d.length() || 1; d.divideScalar(L); for (const c of G.corpses) { if (c.t < 0.35 || c.out || c.limb) continue; const h = c.rag.p.hip || c.rag.p.neck; if (!h) continue; _k.subVectors(h.p, a); const u = _k.x * d.x + _k.z * d.z; if (u < -0.3 || u > L + 0.5 || Math.abs(_k.x * d.z - _k.z * d.x) > 1 || Math.abs(_k.y) > 2.2) continue; c.rag.crawlT = 0; if (c.rag.dismember(3, d.clone().multiplyScalar(3)).length) { n++; Sound.at(h.p, 'sever', 0.8); FX.blood(h.p, 44, d.clone().setY(0.6), 6); FX.gibs(h.p, 8, d, 3, 0.036); } } return n;
}
export function updateCorpses(dt) {
  const P = G.player; for (const c of G.corpses) {
    const R = c.rag; c.t += dt; R.update(dt, G.world); R.bleed(dt);
    if (!c.pool && R.still > 0.3 && R.p.neck && !c.limb) { c.pool = true; for (const k of ['neck', 'hip']) { const p = R.p[k].p; FX.pool(p.x, G.world.groundAt(p.x, p.z, p.y + 0.5), p.z, rand(0.9, 1.5) * c.s, 0.22); } }
    if (R.fly) { const F = R.fly; F.t -= dt; for (const f of G.foes) if (!f.dead && !f.boss && Math.hypot(f.pos.x - F.q.p.x, f.pos.z - F.q.p.z) < f.r + 0.3 && F.q.p.y > f.pos.y && F.q.p.y < f.pos.y + f.h + 0.2) { f.aware = true; Sound.at(f.pos, 'kick'); FX.blood(F.q.p, 22, F.q.v.clone().normalize(), 4); FX.text(F.q.p, F.head ? 'HEADSHOT' : 'SLAP', '#ffd76a', 24, { font: 'mincho' }); f.fig.hitP -= 0.5; f.go(f.stagger(f.T.poise ? 0.45 : 0.95)); F.q.v.multiplyScalar(-0.25); F.t = 0; break; } if (F.t <= 0) R.fly = null; }
    // walking through what is left of someone moves it
    if (P && !P.dead && c.t > 0.6 && (P.vel.x || P.vel.z)) for (const q of R.pieces) if (q.a && (q.lump || c.limb)) { const dx = q.a.p.x - P.pos.x, dz = q.a.p.z - P.pos.z; if (dx * dx + dz * dz < 0.13 && Math.abs(q.a.p.y - P.pos.y) < 0.6) { q.a.v.x += P.vel.x * 0.35; q.a.v.z += P.vel.z * 0.35; q.a.v.y += 0.4; R.still = 0; } }
    if (c.t > 32 || c.out) { c.fade = (c.fade || 0) + dt * 0.7; c.fig.mat.u.uFade.value = c.fade; R.fade(c.fade); if (c.fig.sway) c.fig.sway(dt, G.world, Math.min(1, c.fade)); if (c.fade >= 1) { c.gone = true; c.fig.dispose(); } }
  }
  for (const [lim, sel] of [[11, (c) => !c.limb], [9, (c) => c.limb]]) { const l = G.corpses.filter((c) => !c.out && !c.keep && sel(c)); for (let i = 0; i < l.length - lim; i++) l[i].out = true; } if (G.corpses.some((c) => c.gone)) G.corpses = G.corpses.filter((c) => !c.gone);
}
