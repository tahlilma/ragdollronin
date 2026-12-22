// Things in a level that do something: paper screens, doors, fire, falling beams, bells, powder, geysers, wind, traps.
// Each one has reset() (chapter restarts), step(dt) (rules) and draw(dt) (looks). hit(kind, dir, p) is a blade, boot or arrow landing on it.
import * as THREE from 'three';
import { TAU, clamp, lerp, rand, damp, smooth, mulberry32 } from './util.js';
import { Gfx, paperMaterial, paintMaterial } from './gfx.js';
import { GB, quadGeo } from './geo.js';
import { Build } from './props.js';
import { KIT, onWall, paint } from './rooms.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { G } from './state.js';
import { Mark } from './projectiles.js';

const V3 = THREE.Vector3, a_ = new V3(), b_ = new V3(), UP = new V3(0, 1, 0);

class Rig {
  constructor(w, o) { Object.assign(this, o); this.world = w; this.t = 0; this.parts = []; this.sol = []; this.sn = Math.sin(this.h); this.cs = Math.cos(this.h); this.init(); this.reset(); }
  init() {} reset() {} step() {}
  off(a, l, y = 0) { return new V3(this.x - this.sn * a + this.cs * l, this.y + y, this.z - this.cs * a - this.sn * l); }
  // where p is in this thing's own frame: [ahead, right]
  local(p) { const dx = p.x - this.x, dz = p.z - this.z; return [-(dx * this.sn + dz * this.cs), dx * this.cs - dz * this.sn]; }
  mesh(geo, mat, x = 0, y = 0, z = 0, shadow = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; m.position.set(x, y, z); this.root.add(m); return m; }
  group() { const g = this.root = new THREE.Group(); g.position.set(this.x, this.y, this.z); g.rotation.y = this.h; this.world.group.add(g); return g; }
  geo(k, f) { return this.world.geo('rig' + k, () => { const b = new GB(); f(b, this.world.t.c); return b.build(); }); }
  get mat() { return this.world.propMat(this.x, this.z); }
  solid(o) { o.rig = this; this.sol.push(o); return o; }
  block(on) { for (const o of this.sol) o.off = !on; }
  near(p, d) { return (p.x - this.x) ** 2 + (p.z - this.z) ** 2 < d * d; }
  // nearest point of it to p, for blades
  close(p, out) { return out.set(this.x, clamp(p.y, this.y, this.y + 1), this.z); }
}
const hurtFoe = (f, d, label, dir, o = {}) => { if (f.dead || f.boss || f.ghost > 0) return; f.aware = true; f.hp -= d; f.flash = 0.13; if (label) FX.text(a_.set(f.pos.x, f.pos.y + f.h + 0.2, f.pos.z), label, o.col || '#ff8a4a', 22, { font: 'mincho' }); if (f.hp <= 0) f.die({ dmg: o.big ? 5 : 1, kind: o.big ? 'slash' : 'spikes', fin: !!o.big, dir: dir.clone(), p: f.pos.clone().setY(f.pos.y + 1), away: dir.clone().setY(0), rho: 0.4, from: G.player }); else f.takeKick(dir.clone().setY(0).normalize().multiplyScalar(o.k || 0.6)); };

// ---------- paper ----------
class Screen extends Rig {
  init() {
    const R = this.room, K = R ? R.K || KIT[R.kit] : { wood: '#2a1a14' }, mo = (R && R.motif) || this.motif || 'pine'; if (R) { const p = onWall(R, this.side, this.at, 0.11); this.x = p.x; this.z = p.z; this.h = p.h; this.y = R.y + (this.base || 0); } else this.h += this.ry || 0; this.sn = Math.sin(this.h); this.cs = Math.cos(this.h); this.group();
    const W = this.w, H = this.dh, fus = this.kind === 'fusuma', n = Math.max(1, Math.round(W / 0.95)), pw = W / n, id = `scr${W}${H}${fus}${R ? R.kit : ''}`, w = this.world;
    const frame = this.geo(id, (b) => { b.mat(K.wood, 0.45); for (let i = 0; i < n; i++) { const a = -W / 2 + i * pw, z = i % 2 ? 0.018 : -0.018; b.box(0.04, H, 0.036, a + 0.02, H / 2, z, 0, 0, 0, 0.004).box(0.04, H, 0.036, a + pw - 0.02, H / 2, z, 0, 0, 0, 0.004).box(pw, 0.045, 0.036, a + pw / 2, H - 0.022, z, 0, 0, 0, 0.004).box(pw, 0.05, 0.036, a + pw / 2, 0.025, z, 0, 0, 0, 0.004); } });
    const grid = this.geo(id + 'g', (b) => { b.mat(K.wood, 0.45); for (let i = 0; i < n; i++) { const a = -W / 2 + i * pw, z = i % 2 ? 0.018 : -0.018; if (fus) continue; for (let k = 1; k < 4; k++) b.box(0.011, H - 0.36, 0.024, a + (k * pw) / 4, H / 2 + 0.16, z, 0, 0, 0, 0.001); for (let k = 0; k < 8; k++) b.box(pw - 0.05, 0.011, 0.024, a + pw / 2, 0.36 + (k * (H - 0.38)) / 8, z, 0, 0, 0, 0.001); b.box(pw - 0.06, 0.3, 0.016, a + pw / 2, 0.19, z, 0, 0, 0, 0.002); } if (fus) b.mat('#17100c', 0.6).box(0.01, 0.01, 0.01, 0, 0.1, 0); });
    const y0 = fus ? 0.04 : 0.36, q = [], u = []; for (let i = 0; i < n; i++) { const a = -W / 2 + i * pw, z = i % 2 ? 0.018 : -0.018; q.push([[a, y0, z], [a + pw, y0, z], [a + pw, H - 0.04, z], [a, H - 0.04, z]]); u.push(fus ? [[i * 0.125, 0], [(i + 1) * 0.125, 0], [(i + 1) * 0.125, 1], [i * 0.125, 1]] : [[a, y0], [a + pw, y0], [a + pw, H], [a, H]]); }
    const rnd = mulberry32(Math.round(this.x * 7 + this.z)), tq = [], tu = []; for (let i = 0; i < n; i++) { const a = -W / 2 + i * pw, z = i % 2 ? 0.018 : -0.018; for (let k = 0; k < 7; k++) { const s = rnd(), x0 = a + (k / 7) * pw, x1 = x0 + pw / 7, m = (x0 + x1) / 2, top = rnd() * 0.5 + 0.08, bot = rnd() * 0.45 + 0.05; tq.push([[x0, H - 0.04, z], [m + (s - 0.5) * 0.1, H - 0.04 - top, z + 0.05 * s], [m + 0.01, H - 0.04 - top, z + 0.05 * s], [x1, H - 0.04, z]], [[x0, y0, z], [x1, y0, z], [m + 0.02, y0 + bot, z - 0.06 * s], [m, y0 + bot, z - 0.06 * s]]); const c = [[x0, H], [m, H - top], [m, H - top], [x1, H]], d = [[x0, y0], [x1, y0], [m, y0 + bot], [m, y0 + bot]]; tu.push(fus ? c.map(([p, v]) => [p / 8 + 0.5, v / H]) : c, fus ? d.map(([p, v]) => [p / 8 + 0.5, v / H]) : d); } }
    const k = R && R.paperK !== undefined ? R.paperK : 0.9, col = (R && R.paperCol) || w.t.paper || '#ffd9a4', mat = fus ? w.mat('paintD' + mo, () => { const m = paintMaterial(paint(mo), { gold: true, rough: 0.42 }); m.side = THREE.DoubleSide; return m; }) : w.mat('paper' + k, () => paperMaterial(col, k));
    this.mesh(frame, w.innerMat()); this.grid = this.mesh(grid, w.innerMat()); this.whole = this.mesh(w.own1(quadGeo(q, u)), mat); this.torn = this.mesh(w.own1(quadGeo(tq, tu)), mat, 0, 0, 0, false);
    this.solid(w.box(this.x, this.z, W / 2, 0.05, this.y - 0.2, this.y + H, this.h)); this.col = fus ? '#b08a3c' : col;
  }
  reset() { this.dead = false; this.push = 0; this.block(true); this.grid.visible = this.whole.visible = true; this.torn.visible = false; }
  close(p, out) { const [, l] = this.local(p), k = clamp(l, -this.w / 2, this.w / 2); return out.set(this.x + this.cs * k, clamp(p.y, this.y + 0.2, this.y + this.dh), this.z - this.sn * k); }
  hit(kind, dir, p) { return this.burst(dir, p); }
  burst(dir, p) {
    if (this.dead) return false; this.dead = true; this.block(false); this.grid.visible = this.whole.visible = false; this.torn.visible = true; const q = p || this.off(0, 0, 1.2); Sound.at(q, 'tear');
    for (let i = 0; i < 26; i++) { const l = rand(-0.5, 0.5) * this.w, e = FX.nor.add(); e.p.copy(this.off(rand(-0.1, 0.1), l, rand(0.3, this.dh))); e.v.copy(dir || UP).multiplyScalar(rand(0.6, 3.4)); e.v.x += rand(-0.8, 0.8); e.v.y += rand(-0.4, 1.4); e.v.z += rand(-0.8, 0.8); e.c.set(this.col).multiplyScalar(rand(0.35, 0.7)); e.k = 4; e.s0 = rand(0.06, 0.17); e.s1 = e.s0 * 0.8; e.life = rand(1, 2.4); e.drag = 1.8; e.g = 1.6; e.rot = rand(0, 6); e.vr = rand(-5, 5); e.turb = 2.5; }
    FX.chunks(q, 9, '#4a3222', dir ? dir.clone().multiplyScalar(2.4) : null, 0.09, 2.6); return true;
  }
  // somebody who has seen you does not bother with the door, and neither does somebody in a hurry
  step(dt) {
    if (this.dead) return; const P = G.player; if (!P.dead && Math.abs(P.pos.y - this.y) < 1.6 && this.near(P.pos, this.w / 2 + 1)) { const [a, l] = this.local(P.pos), i = P.input; if (Math.abs(a) < P.r + 0.22 && Math.abs(l) < this.w / 2 + 0.05) { if (P.dashT > 0 && P.dashDir.x * this.sn * a + P.dashDir.z * this.cs * a > 0.4 * Math.abs(a)) { this.burst(P.dashDir.clone(), P.pos.clone().setY(P.pos.y + 1.2)); return; } if (i && (i[0] || i[1]) && P.vel.x ** 2 + P.vel.z ** 2 < 2.2) { if ((this.push += dt) > 0.55 && !(G.hint > 1)) G.hint = 2; } else this.push = 0; } else this.push = 0; }
    for (const f of G.foes) if (f.aware && !f.dead && !f.lurk && Math.abs(f.pos.y - this.y) < 1.6 && (f.state === 'strike' || f.knock > 0 || f.boss || Math.hypot(f.want.x, f.want.z) > 1)) { const [a, l] = this.local(f.pos); if (Math.abs(a) < f.r + 0.34 && Math.abs(l) < this.w / 2 + 0.1) { this.burst(b_.set(f.want.x || f.vel.x, 0, f.want.z || f.vel.z).normalize().clone(), a_.set(f.pos.x, f.pos.y + 1.2, f.pos.z).clone()); return; } } }
}

// ---------- doors ----------
class Door extends Rig {
  init() {
    const R = this.room; if (R) { const p = onWall(R, this.side, this.at, 0.11); this.x = p.x; this.z = p.z; this.h = p.h; this.y = R.y + (this.base || 0); this.inDir = this.h + Math.PI; } this.sn = Math.sin(this.h); this.cs = Math.cos(this.h); this.group(); const W = this.w, H = this.dh, K = R ? R.K || KIT[R.kit] : KIT.fort, k = this.kind;
    if (k === 'bars' || k === 'gate') this.leaf = [this.mesh(this.geo('bars' + W + H, (b) => { b.mat('#33261c', 0.85); const n = Math.round(W / 0.3); for (let i = 0; i <= n; i++) b.box(0.09, H, 0.09, -W / 2 + (i * W) / n, H / 2, 0, 0, 0, 0, 0.012).mat('#4a4a50', 0.4, 0.85).cyl(0.05, 0.004, 0.16, -W / 2 + (i * W) / n, -0.07, 0, Math.PI, 0, 0, 6).mat('#33261c', 0.85); for (const y of [0.3, 1.05, 1.8]) if (y < H) b.box(W + 0.1, 0.1, 0.12, 0, y, 0, 0, 0, 0, 0.012); b.mat('#4a4a50', 0.4, 0.85); for (const y of [0.3, 1.05, 1.8]) for (let i = 0; i <= n; i += 2) b.sph(0.035, -W / 2 + (i * W) / n, y, 0.07); }), this.mat)];
    else { const g = this.geo('leaf' + k + W + H + (R ? R.kit : ''), (b) => { const w2 = W / 2, wood = k === 'barred' ? '#4a3626' : K.wood; for (let i = 0; i < 4; i++) b.mat(i % 2 ? wood : K.wood2, 0.75).box(w2 / 4 - 0.006, H - 0.04, 0.06, -w2 / 2 + (i + 0.5) * (w2 / 4), H / 2, 0, 0, 0, 0, 0.008); b.mat(K.wood, 0.6); for (const y of [0.3, H - 0.35]) b.box(w2 - 0.02, 0.13, 0.03, 0, y, 0.045, 0, 0, 0, 0.008).box(w2 - 0.02, 0.13, 0.03, 0, y, -0.045, 0, 0, 0, 0.008); b.mat('#2a2a2e', 0.4, 0.85).tor(0.07, 0.014, TAU, 0, H * 0.48, 0.07).tor(0.07, 0.014, TAU, 0, H * 0.48, -0.07); for (const y of [0.3, H - 0.35]) for (const e of [-0.3, 0, 0.3]) b.sph(0.022, e * w2, y, 0.065, 1, 1, 0.6, 0, 0, 0, 7).sph(0.022, e * w2, y, -0.065, 1, 1, 0.6, 0, 0, 0, 7); });
      this.leaf = [-1, 1].map((e) => this.mesh(g, this.mat, (e * W) / 4)); if (k === 'barred') this.bar = this.mesh(this.geo('bar' + W, (b) => b.mat('#5a4230', 0.8).box(W + 0.5, 0.17, 0.12, 0, 0, 0, 0, 0, 0.02, 0.02)), this.mat, 0, 1.05, this.room && this.barSide !== 'in' ? -0.12 : 0.12); }
    this.solid(this.world.box(this.x, this.z, W / 2 + 0.05, 0.07, this.y - 0.3, this.y + H, this.h));
  }
  reset() { this.dead = false; this.hp = this.need || 2; this.locked = this.kind === 'gate'; this.shutting = false; this.u = this.kind === 'bars' ? 1 : 0; this.want = this.u; this.rattle = 0; this.snd = 0; for (const l of this.leaf) { l.visible = true; l.rotation.set(0, 0, 0); } if (this.bar) this.bar.visible = true; this.place(); }
  place() { const H = this.dh, W = this.w, k = this.kind, r = this.rattle > 0 ? Math.sin(this.t * 70) * 0.02 * this.rattle : 0; if (k === 'bars' || k === 'gate') { this.leaf[0].position.set(r, this.u * (H + 0.25), 0); this.leaf[0].visible = this.u < 0.99 || k === 'gate'; } else this.leaf.forEach((l, i) => { const e = i ? 1 : -1; l.position.set(e * (W / 4 + this.u * W * 0.47), 0, (i ? 0.02 : -0.02) + r); }); this.block(!this.dead && this.u < 0.55); }
  close(p, out) { const [, l] = this.local(p), k = clamp(l, -this.w / 2, this.w / 2); return out.set(this.x + this.cs * k, clamp(p.y, this.y + 0.2, this.y + this.dh), this.z - this.sn * k); }
  shut() { if (this.dead || this.kind === 'barred') return; this.shutting = true; this.want = 0; this.snd = 1; }
  release() { this.shutting = false; if (this.kind === 'bars') { this.want = 1; Sound.at(this.off(0, 0, 1), 'gate'); } }
  lift() { this.locked = false; this.want = 1; Sound.at(this.off(0, 0, 1), 'gate'); FX.dust(this.off(0, 0, 0.2), 10, 1.2); }
  hit(kind, dir, p) {
    if (this.dead || this.u > 0.5) return false; if (this.kind !== 'barred') { this.rattle = 1; Sound.at(p || this.off(0, 0, 1), 'thunk'); if (this.kind === 'slide' && !this.shutting) this.want = 1; return true; }
    this.hp -= kind === 'kick' || kind === 'iai' || kind === 'blast' ? 2 : kind === 'fin' || kind === 'thrust' ? 1 : 0.5; this.rattle = 1; const q = p || this.off(0, 0, 1.1); FX.chunks(q, 5, '#6a4c34', dir ? dir.clone().multiplyScalar(-1) : null, 0.07, 3); FX.dust(q, 3, 0.7); Sound.at(q, 'thunk'); if (this.hp > 0) return true;
    this.dead = true; this.block(false); for (const l of this.leaf) l.visible = false; if (this.bar) this.bar.visible = false; for (let i = 0; i < 4; i++) FX.chunks(this.off(0, rand(-0.7, 0.7), rand(0.3, 1.9)), 8, i % 2 ? '#4a3626' : '#6a4c34', dir ? dir.clone().multiplyScalar(5) : null, 0.2, 3.4); FX.dust(this.off(0, 0, 0.8), 14, 1.6); Sound.at(q, 'doorbreak'); G.shake(0.45); G.stop(0.05);
    for (const f of G.foes) if (!f.dead && !f.boss) { const [a, l] = this.local(f.pos), k = dir ? -(dir.x * this.sn + dir.z * this.cs) : 1; if (a * k > 0 && a * k < 1.9 && Math.abs(l) < this.w / 2 + 0.3) hurtFoe(f, 1, 'KNOCK KNOCK', dir || UP, { k: 1 }); } return true;
  }
  step(dt) {
    this.t += dt; if (this.dead) return; if (this.rattle > 0) this.rattle = Math.max(0, this.rattle - dt * 4); const P = G.player;
    if (this.kind === 'slide' && !this.shutting) { const n = (p, d) => Math.abs(p.y - this.y) < 2 && this.near(p, d), eerie = this.eerie; let on = (!P.dead && n(P.pos, eerie ? 5.5 : 2.3)) || G.foes.some((f) => f.aware && !f.dead && !f.lurk && n(f.pos, 1.7)); if (eerie && this.passed && !n(P.pos, 1.3)) on = false; if (eerie && !P.dead) { const [a] = this.local(P.pos), i = Math.sign(a); if (n(P.pos, 1)) this.s0 = this.s0 || -i; if (this.s0 && a * this.s0 > 1 && !this.passed) { this.passed = true; } } if (on && this.want === 0) { this.want = 1; Sound.at(this.off(0, 0, 1), 'slide'); } else if (!on && this.want === 1 && (eerie || !P.dead) && !n(P.pos, 3.4) && !G.foes.some((f) => !f.dead && n(f.pos, 1.6))) { this.want = 0; Sound.at(this.off(0, 0, 1), eerie ? 'slam' : 'slide'); } }
    if (this.u !== this.want) { const down = this.want < this.u, sp = this.kind === 'gate' ? 0.8 : down && this.shutting ? 5.5 : this.kind === 'bars' ? 1.6 : 3.6; this.u = down ? Math.max(this.want, this.u - sp * dt) : Math.min(this.want, this.u + sp * dt); if (this.u === 0 && down && this.snd) { this.snd = 0; Sound.at(this.off(0, 0, 1), 'slam'); G.shakeAt(this.off(0, 0, 1), 0.35); FX.dust(this.off(0, 0, 0.1), 8, 1); } }
    this.place();
  }
}

// ---------- fire ----------
class Blaze extends Rig { // a strip of floor that burns on a beat
  init() { this.group(); this.w = this.w || 4; this.d = this.d || 1.6; this.period = this.period || 3.2; this.dur = this.dur === undefined ? 1.5 : this.dur; this.lamp = { x: this.x, y: this.y + 1.3, z: this.z, k: 0, fire: true }; this.world.lampPts.push(this.lamp); this.hot = 0;
    this.mesh(this.geo('coal' + this.w + this.d, (b) => { const R = mulberry32(3); for (let i = 0; i < this.w * this.d * 9; i++) { const g = R(); b.mat(g > 0.72 ? '#ff5a18' : '#1c1412', 0.95, 0, g > 0.72 ? 1.6 : 0).box(0.1 + R() * 0.24, 0.05 + R() * 0.06, 0.08 + R() * 0.16, (R() - 0.5) * this.w, 0.02, (R() - 0.5) * this.d, R() * 0.5, R() * 3, R() * 0.5, 0.012); } }), this.mat, 0, 0, 0, false); }
  reset() { this.t = this.phase || 0; this.cd = 0; }
  get on() { return this.dur >= this.period || this.t % this.period < this.dur; }
  burns(x, z) { const [a, l] = this.local({ x, z }); return (this.on || this.t % this.period > this.period - 0.5) && Math.abs(l) < this.w / 2 + 0.2 && Math.abs(a) < this.d / 2 + 0.2; }
  step(dt) { this.t += dt; const was = this.lit; this.lit = this.on; if (this.lit && !was) Sound.at(this.off(0, 0, 0.5), 'fire1'); if ((this.cd -= dt) > 0 || !this.lit) return; const P = G.player, [a, l] = this.local(P.pos); if (!P.dead && Math.abs(l) < this.w / 2 && Math.abs(a) < this.d / 2 && P.pos.y - this.y < 1.15 && P.pos.y > this.y - 0.5) { const q = this.off(a > 0 ? -2 : 2, l), r = P.receive({ x: q.x, z: q.z, dmg: 1, name: 'the fire', cause: 'fire', unblock: true, kb: 5.5, up: 3.5 }); if (r === 'hit') { this.cd = 0.5; Sound.at(P.pos, 'sizzle'); } }
    for (const f of G.foes) if (!f.dead && !f.boss && f.pos.y - this.y < 1 && (f.burnT || -9) < G.time - 0.7) { const [c, d] = this.local(f.pos); if (Math.abs(d) < this.w / 2 && Math.abs(c) < this.d / 2) { f.burnT = G.time; hurtFoe(f, 2, 'BURNED', b_.set(rand(-1, 1), 0, rand(-1, 1)).normalize(), { k: 0.4 }); } } }
  draw(dt) { const c = Gfx.camera.position, d = Math.hypot(c.x - this.x, c.z - this.z); const pre = !this.lit && this.t % this.period > this.period - 0.75; this.hot += ((this.lit ? 1 : pre ? 0.3 : 0.06) - this.hot) * damp(9, dt); this.lamp.k = 2.6 * this.hot; if (d > 40) return; let n = dt * 46 * this.w * this.d * this.hot * (d > 18 ? 0.5 : 1); while (n > 0 && (n > 1 || Math.random() < n)) { n--; const q = this.off(rand(-0.5, 0.5) * this.d, rand(-0.5, 0.5) * this.w, rand(0, 0.2)); FX.flame(q.x, q.y, q.z, this.lit ? rand(0.8, 1.5) : 0.5); } }
}
class Beam extends Rig { // a burning roof timber that has had enough
  init() { this.group(); this.l = this.l || 5; this.top = this.top || 3.1; this.log = this.mesh(this.geo('beam' + this.l, (b) => { const R = mulberry32(5), n = 7; for (let i = 0; i < n; i++) { const x = -this.l / 2 + (i + 0.5) * (this.l / n); b.mat(R() > 0.4 ? '#1c1310' : '#2a1c16', 0.95).box(this.l / n + 0.02, 0.36 + R() * 0.05, 0.36 + R() * 0.05, x, 0, 0, R() * 0.1, 0, 0, 0.03).mat('#ff5a18', 0.9, 0, 2.6).box(0.26 * R() + 0.1, 0.02, 0.38, x, 0.05 - R() * 0.2, 0, 0, 0, R() * 0.3, 0.004); } }), this.mat); const s = this.sol2 = this.solid(this.world.box(this.x, this.z, this.l / 2, 0.19, this.y - 0.5, this.y + 0.42, this.h)); s.soft = true; }
  reset() { this.s = 0; this.t = 0; this.v = 0; this.yy = this.top; this.block(false); this.log.position.y = this.yy; this.log.rotation.set(0, 0, 0); }
  step(dt) { const P = G.player; if (this.s === 0) { const [a, l] = this.local(P.pos); if (!P.dead && Math.abs(l) < this.l / 2 + 0.6 && a > -(this.lead || 2.9) && a < 1 && Math.abs(P.pos.y - this.y) < 1.5) { this.s = 1; this.t = 0; Sound.at(this.off(0, 0, this.top), 'creak'); } return; }
    if (this.s === 1) { this.t += dt; if (this.t > 0.62) { this.s = 2; this.v = 2; } return; } if (this.s !== 2) return; this.v += 24 * dt; this.yy -= this.v * dt;
    if (this.yy < 1.75 && !this.did) { this.did = true; const [a, l] = this.local(P.pos), over = (p, r) => { const [c, d] = this.local(p); return Math.abs(c) < 0.45 + r && Math.abs(d) < this.l / 2; }; void a; void l; if (!P.dead && over(P.pos, 0.2) && P.pos.y - this.y < 1.4) { const q = this.off(a > 0 ? -1 : 1, l); P.receive({ x: q.x, z: q.z, dmg: 1, heavy: true, unblock: true, name: 'the roof', cause: 'crush', kb: 6 }); } for (const f of G.foes) if (over(f.pos, f.r)) hurtFoe(f, 4, 'CRUSHED', b_.set(0, -0.4, 0.1), { big: true }); }
    if (this.yy <= 0.2) { this.yy = 0.2; this.s = 3; this.did = false; this.block(true); const q = this.off(0, 0, 0.3); Sound.at(q, 'boom', 0.7); G.shakeAt(q, 0.6); for (let i = -2; i < 3; i++) { const p = this.off(0, (i * this.l) / 5, 0.2); FX.dust(p, 4, 1.4); FX.spark(p, 9, UP, 1, 5, '#ff9a4a'); } } }
  draw(dt) { const r = this.s === 1 ? Math.sin(this.t * 60) * 0.03 * this.t : 0; this.log.position.set(0, this.yy, r); this.log.rotation.z = r * 0.6 + (this.s === 3 ? 0.03 : 0); if (this.s === 1 && Math.random() < dt * 40) { const q = this.off(0, rand(-0.5, 0.5) * this.l, this.top - 0.2); FX.dust(q, 1, 0.6); FX.spark(q, 1, null, 1, 2, '#ff9a4a'); } if (Math.random() < dt * 14) { const q = this.off(0, rand(-0.5, 0.5) * this.l, this.yy + 0.15); FX.flame(q.x, q.y, q.z, 0.55); } }
}
class Geyser extends Rig { // the mountain clears its throat
  init() { this.group(); this.r = this.r || 1.7; this.period = this.period || 4.2; this.mesh(this.geo('vent' + this.r, (b, c) => { const R = mulberry32(8); for (let i = 0; i < 15; i++) { const a = (i / 15) * TAU, s = 0.22 + R() * 0.22; b.mat(c.rock, 0.95).box(s, s * 0.8, s, Math.cos(a) * this.r * 0.62, 0.02, Math.sin(a) * this.r * 0.62, R() * 2, R() * 3, R() * 2, 0.05); } b.mat('#ff6a1c', 0.9, 0, 3.4).cyl(this.r * 0.5, this.r * 0.5, 0.02, 0, 0.035, 0, 0, 0, 0, 14); }), this.mat, 0, 0, 0, false); this.world.lampPts.push({ x: this.x, y: this.y + 0.9, z: this.z, k: 1.2, fire: true }); }
  reset() { this.t = this.phase || 0; }
  step(dt) { this.t += dt; const P = G.player; if (this.t < this.period) return; this.t = 0; if (P.dead || !this.near(P.pos, 24)) return; G.shots.push(new Mark(this.off(0, 0), { k: 'fire', r: this.r, wait: 0.95, name: 'the mountain', col: '#ff5a18' })); Sound.at(this.off(0, 0), 'rumble', 0.5); }
  draw(dt) { if (Math.random() < dt * 7 && this.near(Gfx.camera.position, 30)) { const q = this.off(rand(-0.4, 0.4), rand(-0.4, 0.4), 0.1); FX.smoke(q, 1, '#5a4038', 0.9, 1.4, 0.25); } }
}

// ---------- bronze and powder ----------
class Bell extends Rig {
  init() { this.group(); const w = this.world, y = 1.05; if (!this.bare) this.mesh(this.geo('bf', (b, c) => Build.bellframe(b, c)), this.mat); this.b = this.mesh(this.geo('bell', (b, c) => Build.bigbell(b, c)), this.mat, 0, y, 0); this.hang = 1.68; this.solid(w.cyl(this.x, this.z, 0.6, this.y + y, this.y + y + 1.55)); if (!this.bare) for (const e of [1, -1]) { const q = this.off(0, e * 1.15); w.cyl(q.x, q.z, 0.15, this.y - 1, this.y + 3); } }
  reset() { this.cd = 0; this.sw = 0; this.sv = 0; this.b.rotation.set(0, 0, 0); }
  close(p, out) { return out.set(this.x, clamp(p.y, this.y + 1.05, this.y + 2.6), this.z); }
  hit(kind, dir, p) {
    const q = p || this.off(0, 0, 1.8); if (dir) { this.sv = Math.min(this.sv + 1.3, 1.3); this.ax = [dir.z, -dir.x]; } if (this.cd > 0) { Sound.at(q, 'block', 0.5); FX.spark(q, 8, null, 1, 4); return true; } this.cd = 11; const c = this.off(0, 0, 1.8), P = G.player; FX.spark(q, 22, null, 1, 7); FX.ring(this.off(0, 0, 0.2), 0.6, 13, '#d8fff0', 0.9, { k: 1.1 }); FX.ring(c, 0.4, 7, '#d8fff0', 0.6, { bill: true, k: 0.7 }); Sound.at(c, 'temple'); G.shakeAt(c, 0.5); G.stop(0.05); Gfx.look.chroma = Math.max(Gfx.look.chroma, 0.01);
    let n = 0; for (const f of G.foes) { if (f.dead || f.held) continue; const d = Math.hypot(f.pos.x - this.x, f.pos.z - this.z); if (d < 34 && !f.boss) { f.aware = true; f.lurk = f.sleep = false; } if (d < 12.5 && !f.boss && Math.abs(f.pos.y - this.y) < 5) { n++; f.go(f.stagger(f.T.poise ? 1.5 : 2.4)); } } FX.text(a_.copy(c).setY(c.y + 1), '鐘', '#d8fff0', 56, { font: 'mincho', life: 1.1 }); if (n) FX.text(null, 'THE BELL STUNS THEM', '#d8fff0', 18, { y: 0.2, life: 1.3 });
    if (!P.dead && this.near(P.pos, 9)) P.ki = Math.max(8, P.ki - 18); return true;
  }
  step(dt) { if (this.cd > 0) this.cd -= dt; this.sv += (-this.sw * 26 - this.sv * 0.75) * dt; this.sw += this.sv * dt; }
  draw() { const k = this.sw * 0.12, [ax, az] = this.ax || [1, 0], c = this.cs * ax - this.sn * az, s = this.sn * ax + this.cs * az; this.b.rotation.x = k * c; this.b.rotation.z = k * s; this.b.position.set(Math.sin(this.b.rotation.z) * 1.65, 1.05 + (1 - Math.cos(k)) * 1.65, -Math.sin(this.b.rotation.x) * 1.65); const m = this.cd <= 0 ? 0.25 + 0.12 * Math.sin(this.t) : 0; void m; }
}
export function blast(w, p, r = 3.7, by = 'gunpowder') {
  for (let i = 0; i < 46; i++) { const a = rand(0, TAU), q = rand(0, r * 0.55); FX.flame(p.x + Math.cos(a) * q, p.y + rand(-0.2, 1.7), p.z + Math.sin(a) * q, rand(1.4, 2.6)); } FX.smoke(p, 22, '#2a2422', 2.2, 1.2, 0.6); FX.spark(p, 40, UP, 1.3, 13, '#ffb060'); FX.chunks(p, 16, '#3a2a20', null, 0.16, 8); FX.light(a_.copy(p).setY(p.y + 1.2), 60, '#ff9a40', 0.5); FX.ring(p, 0.5, r * 1.5, '#ffb070', 0.35, { k: 1.4 }); FX.decal(p.x, w.groundAt(p.x, p.z, p.y + 0.6), p.z, r * 0.95, 0, 1); Sound.at(p, 'blast'); G.shakeAt(p, 1.1); G.stop(0.06); G.flash(0.16 * clamp(1.4 - Gfx.camera.position.distanceTo(p) / 14, 0, 1), '#ffb060');
  const P = G.player, clear = (q) => !w.blocked(a_.set(p.x, p.y + 0.5, p.z).clone(), b_.set(q.x, q.y + 1, q.z).clone()); if (!P.dead) { const d = P.pos.distanceTo(p); if (d < r && clear(P.pos)) P.receive({ x: p.x, z: p.z, dmg: d < r * 0.5 ? 2 : 1, heavy: d < r * 0.6, unblock: true, name: by, cause: 'blast', kb: 9, up: 4.5 }); }
  for (const f of G.foes.slice()) { if (f.dead) continue; const d = f.pos.distanceTo(p); if (d > r + 0.6 + f.r || !clear(f.pos)) continue; const dir = new V3(f.pos.x - p.x, 0, f.pos.z - p.z).normalize().setY(0.5); if (f.boss) { if (!f.inv) f.takeCut({ dmg: 3, kind: 'shot', dir, p: f.pos.clone().setY(f.pos.y + 1), rho: 0, from: P, away: dir.clone().setY(0), shot: 'keg' }); } else hurtFoe(f, d < r * 0.6 ? 6 : 3, null, dir, { big: true, k: 1.25 }); }
  for (const g of w.rigs) if (g.hit && !g.dead && Math.hypot(g.x - p.x, g.z - p.z) < r + 0.4 && Math.abs(g.y - p.y) < 3) { if (g.k === 'keg') g.light(rand(0.08, 0.2)); else if (g.k !== 'rope') g.hit('blast', new V3(g.x - p.x, 0, g.z - p.z).normalize()); }
}
class Keg extends Rig {
  init() { this.group(); this.b = this.mesh(this.geo('keg', (b) => { b.mat('#5a2418', 0.75).lathe([[0.25, 0], [0.32, 0.16], [0.345, 0.36], [0.32, 0.56], [0.26, 0.74], [0, 0.74]], 0, 0, 0).mat('#1c1a1a', 0.45, 0.8).tor(0.325, 0.02, TAU, 0, 0.15, 0, Math.PI / 2).tor(0.325, 0.02, TAU, 0, 0.58, 0, Math.PI / 2).mat('#e8c890', 0.9).box(0.3, 0.26, 0.012, 0, 0.36, 0.342, 0, 0, 0, 0.004).box(0.3, 0.26, 0.012, 0, 0.36, -0.342, 0, 0, 0, 0.004).mat('#a81a12', 0.8); for (const e of [1, -1]) b.box(0.05, 0.19, 0.012, 0, 0.36, e * 0.352, 0, 0, 0, 0.002).box(0.2, 0.045, 0.012, 0, 0.36, e * 0.352, 0, 0, 0, 0.002).box(0.05, 0.12, 0.012, 0.06, 0.32, e * 0.353, 0, 0, -0.6, 0.002).box(0.05, 0.12, 0.012, -0.06, 0.32, e * 0.353, 0, 0, 0.6, 0.002); b.mat('#cbb890', 0.9).rod([0, 0.72, 0], [0.08, 0.9, 0.03], 0.014, 0.01, 6); }), this.mat); this.p0 = new V3(this.x, this.y, this.z); this.solid(this.world.cyl(this.x, this.z, 0.34, this.y - 0.5, this.y + 0.74)); }
  reset() { this.dead = false; this.fuse = 0; this.v = null; this.pos = this.p0.clone(); this.b.visible = true; this.b.rotation.set(0, 0, 0); this.root.position.copy(this.p0); this.block(true); }
  light(t = 0.95) { if (this.dead) return; if (!this.fuse) { this.fuse = t; Sound.at(this.pos, 'hiss'); } else this.fuse = Math.min(this.fuse, t); }
  hit(kind, dir) { if (this.dead) return false; if (kind === 'kick') { this.v = new V3(dir.x * 13, 3.2, dir.z * 13); this.block(false); this.light(1.5); FX.text(null, '', '#fff', 1); return true; } this.light(kind === 'shot' ? 0.25 : 0.95); return true; }
  step(dt) {
    if (this.dead) return; if (this.v) { const v = this.v, p = this.pos, o = a_.copy(p).setY(p.y + 0.4).clone(); v.y -= 17 * dt; p.addScaledVector(v, dt); this.b.rotation.x -= 11 * dt; const g = this.world.groundAt(p.x, p.z, p.y + 0.5); if (p.y < g) { p.y = g; v.y *= -0.3; v.x *= 0.985; v.z *= 0.985; } if (p.y < this.y - 12) { this.boom(); return; } const h = this.world.hitSeg(o, b_.copy(p).setY(p.y + 0.4)); if (h && this.world.height(p.x, p.z) < p.y + 0.3) this.fuse = Math.min(this.fuse, 0.01); for (const f of G.foes) if (!f.dead && Math.hypot(f.pos.x - p.x, f.pos.z - p.z) < f.r + 0.5 && Math.abs(f.pos.y - p.y) < 1.6) this.fuse = Math.min(this.fuse, 0.01); this.root.position.copy(p); }
    if (this.fuse > 0) { this.fuse -= dt; if (this.fuse <= 0) this.boom(); }
  }
  boom() { this.dead = true; this.b.visible = false; this.block(false); blast(this.world, this.pos.clone().setY(this.pos.y + 0.3), 3.8, 'your own gunpowder'); }
  draw(dt) { if (this.fuse > 0 && !this.dead) { const q = a_.set(this.pos.x + 0.06, this.pos.y + 0.85, this.pos.z).clone(); if (Math.random() < dt * 60) FX.spark(q, 2, UP, 1, 3, '#ffd070'); FX.glow(q, 0.16 + 0.08 * Math.random(), '#ffb050', 0.06, 3); } }
}

// ---------- footing ----------
class Crumble extends Rig { // it was never much of a stone
  init() { this.group(); this.r = this.r || 1.25; this.b = this.mesh(this.world.solidGeo('pillar', Build.pillar, this.r, 9), this.mat); this.s = this.world.cyl(this.x, this.z, this.r * 1.02, this.y - 9, this.y); }
  reset() { this.st = 0; this.t = 0; this.dy = 0; this.place(); }
  place() { this.s.y1 = this.y + this.dy; this.s.off = this.dy < -6; this.b.position.set(this.st === 1 ? Math.sin(this.t * 55) * 0.025 : 0, this.dy, 0); this.b.visible = this.dy > -26; }
  step(dt) { const P = G.player; this.t += dt; if (this.st === 0) { if (!P.dead && P.body.grounded && this.near(P.pos, this.r + 0.25) && Math.abs(P.pos.y - this.y) < 0.2) { this.st = 1; this.t = 0; Sound.at(this.off(0, 0), 'rumble', 0.7); } return; } if (this.st === 1) { if (this.t > (this.hold || 0.95)) { this.st = 2; this.t = 0; Sound.at(this.off(0, 0), 'boom', 0.35); FX.dust(this.off(0, 0), 8, 1.4); } } else if (this.st === 2) { this.dy = -7.5 * this.t * this.t; if (this.t > 2.6) { this.st = 3; this.t = 0; } } else { this.dy = -20 * (1 - smooth(0, 1.4, this.t)); if (this.t > 1.4) { this.st = 0; this.dy = 0; } } this.place(); }
  draw(dt) { if (this.st === 1 && Math.random() < dt * 30) { const a = rand(0, TAU); FX.chunks(this.off(Math.cos(a) * this.r, Math.sin(a) * this.r, -0.1), 1, '#6a5a52', null, 0.09, 1); } }
}
class Mirage extends Rig { // a stepping stone that is not there: nothing throws a shadow, and petals fall through it
  init() { this.group(); this.r = this.r || 1.25; const m = this.m = this.world.mat('mirage', () => { const q = this.mat.clone(); q.onBeforeCompile = this.mat.onBeforeCompile; q.customProgramCacheKey = this.mat.customProgramCacheKey; q.u = this.mat.u; q.transparent = true; q.opacity = 0.86; return q; }); this.b = this.mesh(this.world.solidGeo('pillar', Build.pillar, this.r), m, 0, 0, 0, false); }
  reset() { this.gone = 0; this.b.visible = true; this.b.scale.setScalar(1); }
  step(dt) { const P = G.player; if (!this.gone && !P.dead && this.near(P.pos, this.r + 0.35) && P.pos.y < this.y + 0.35 && P.pos.y > this.y - 3) { this.gone = 0.01; Sound.at(this.off(0, 0), 'fox'); Sound.at(this.off(0, 0), 'poof'); FX.smoke(this.off(0, 0, 0.1), 18, '#c8a0e8', 1.6, 0.8, 0.6); FX.text(this.off(0, 0, 0.7), 'not there~', '#f0c8ff', 20, { life: 1.4 }); } if (this.gone) this.gone += dt; }
  draw(dt) { if (this.gone) this.b.visible = false; else if (Math.random() < dt * 5 && this.near(Gfx.camera.position, 26)) { const a = rand(0, TAU), q = this.off(Math.cos(a) * this.r, Math.sin(a) * this.r, rand(-0.6, 0)); FX.glow(q, 0.09, '#d890ff', rand(0.6, 1.3), 1.4); } }
}
class Logs extends Rig { // somebody at the top of the stairs is enjoying this
  init() { const P = this.world.path; let b = 1e9; P.forEach((p, i) => { const d = (p.x - this.x) ** 2 + (p.z - this.z) ** 2; if (d < b) { b = d; this.i0 = i; } }); this.back = this.back || 22; this.every = this.every || 3.4; this.len = this.len || 3; this.group(); this.root.position.set(0, 0, 0); this.root.rotation.y = 0; const g = this.geo('log' + this.len, (b) => { const R = mulberry32(6); b.mat('#5a4330', 0.95).cyl(0.36, 0.36, this.len, 0, 0, 0, 0, 0, Math.PI / 2, 14); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.mat(R() > 0.5 ? '#4a3626' : '#6a5038', 0.95).box(this.len * (0.9 + R() * 0.08), 0.07, 0.14, (R() - 0.5) * 0.1, Math.cos(a) * 0.35, Math.sin(a) * 0.35, a, 0, 0, 0.02); } b.mat('#b8925e', 0.9); for (const e of [1, -1]) b.cyl(0.33, 0.33, 0.015, e * (this.len / 2 + 0.004), 0, 0, 0, 0, Math.PI / 2, 14).mat('#8a6a42', 0.9).tor(0.2, 0.012, TAU, e * (this.len / 2 + 0.012), 0, 0, 0, Math.PI / 2).tor(0.1, 0.012, TAU, e * (this.len / 2 + 0.012), 0, 0, 0, Math.PI / 2).mat('#b8925e', 0.9); }); this.L = Array.from({ length: 4 }, () => { const m = this.mesh(g, this.mat); m.rotation.order = 'YXZ'; m.visible = false; return { m, on: false }; }); }
  reset() { this.t = this.every * 0.6; this.n = 0; for (const l of this.L) { l.on = l.m.visible = false; } }
  step(dt) {
    const P = G.player, W = this.world.path, a = W[this.i0], z = W[Math.max(0, this.i0 - this.back)], up = P.pos.y < a.y - 0.4 && P.pos.y > z.y - 1.4 && this.near(P.pos, this.back + 12) && !P.dead; this.t += dt; if (up && this.t > this.every) { const l = this.L.find((q) => !q.on); if (l) { this.t = 0; this.n++; l.on = true; l.i = this.i0; l.v = 2; l.lane = this.lanes ? (this.n % 2 ? 1 : -1) * this.lanes : 0; l.hit = false; l.r = 0; l.m.visible = true; Sound.at(a_.set(a.x, a.y + 0.5, a.z), 'rumble', 1); } }
    for (const l of this.L) if (l.on) { l.v = Math.min(this.speed || 8, l.v + 6 * dt); l.i -= l.v * dt; if (l.i <= this.i0 - this.back || l.i < 1) { l.on = l.m.visible = false; FX.chunks(l.m.position, 12, '#6a5038', null, 0.2, 4); FX.dust(l.m.position, 8, 1.3); Sound.at(l.m.position, 'doorbreak', 0.6); continue; } const i = Math.floor(l.i), k = l.i - i, p = W[i], q = W[i + 1], h = p.h, x = lerp(p.x, q.x, k) + Math.cos(h) * l.lane, zz = lerp(p.z, q.z, k) - Math.sin(h) * l.lane, y = lerp(p.y, q.y, k) + 0.4; l.r += (l.v * dt) / 0.36; l.m.position.set(x, y, zz); l.m.rotation.set(l.r, h, 0);
      const over = (o, r, hgt) => { const dx = o.x - x, dz = o.z - zz, f = Math.abs(dx * Math.sin(h) + dz * Math.cos(h)), s = Math.abs(dx * Math.cos(h) - dz * Math.sin(h)); return f < 0.42 + r && s < this.len / 2 + r * 0.6 && o.y - (y - 0.4) < hgt && o.y > y - 1.6; }; if (!l.hit && !P.dead && over(P.pos, 0.2, 0.6)) { const r = P.receive({ x: x - Math.sin(h) * 1.2, z: zz - Math.cos(h) * 1.2, dmg: 1, heavy: true, unblock: true, name: 'a rolling log', cause: 'crush', kb: 6, up: 2 }); if (r !== 'miss') l.hit = true; } for (const f of G.foes) if (!f.dead && !f.boss && (f.logT || -9) < G.time - 1 && over(f.pos, f.r, 0.8)) { f.logT = G.time; hurtFoe(f, 2, 'BOWLED OVER', b_.set(Math.sin(h), 0.3, Math.cos(h)).clone(), { k: 1, col: '#ffd76a' }); } }
  }
  draw(dt) { for (const l of this.L) if (l.on && Math.random() < dt * 20) FX.dust(a_.copy(l.m.position).setY(l.m.position.y - 0.3), 1, 1); }
}

// ---------- weather with intentions ----------
class Gust extends Rig {
  init() { this.w = this.w || 12; this.d = this.d || 14; this.dir = this.dir || 1; this.calm = this.calm || 2.6; this.blow = this.blow || 1.7; this.k = 'gust'; }
  reset() { this.t = 0; this.p = 0; this.on = false; }
  step(dt) { const P = G.player, [a, l] = this.local(P.pos), inn = !P.dead && Math.abs(a) < this.d / 2 && Math.abs(l) < this.w / 2 && Math.abs(P.pos.y - this.y) < 7; this.inn = inn; this.t += dt; const T = this.calm + 0.9 + this.blow, u = this.t % T, p = u < this.calm ? 0 : u < this.calm + 0.9 ? 1 : 2; if (p !== this.p) { this.p = p; if (p === 1 && inn) { Sound.wind(); FX.text(null, '風', '#dff0ff', 40, { font: 'mincho', y: -0.2, life: 0.9 }); } } if (p !== 2 || !inn || P.plant || P.dashT > 0 || (P.act && P.act.k === 'iai')) return; const f = P.body.grounded ? 46 : 13, s = this.dir * smooth(0, 0.3, u - this.calm - 0.9); P.vel.x += this.cs * f * s * dt; P.vel.z -= this.sn * f * s * dt; G.shake(0.05); }
  draw(dt) { if (!this.p || !this.near(Gfx.camera.position, this.d)) return; let n = dt * (this.p === 2 ? 90 : 26); while (n > 0 && (n > 1 || Math.random() < n)) { n--; const c = Gfx.camera.position, q = FX.nor.add(); q.p.set(c.x - this.cs * this.dir * rand(2, 9) + rand(-6, 6), this.y + rand(0.1, 3.4), c.z + this.sn * this.dir * rand(2, 9) + rand(-6, 6)); const s = this.p === 2 ? rand(15, 24) : 6; q.v.set(this.cs * this.dir * s, rand(-0.4, 0.4), -this.sn * this.dir * s); q.c.set('#eaf4ff'); q.k = 1; q.s0 = 0.25; q.s1 = 0.7; q.life = 0.5; q.a = 0.33; q.rot = rand(0, 6); } }
}
class Updraft extends Rig {
  init() { this.r = this.r || 1.7; this.top = this.top || 7; }
  step(dt) { const P = G.player; if (P.dead || !this.near(P.pos, this.r) || P.pos.y > this.y + this.top || P.pos.y < this.y - 8) return; const v = P.vel; v.y += (9.5 - v.y) * damp(5.5, dt) + 21 * dt; P.air2 = true; P.airDash = true; P.body.grounded = false; }
  draw(dt) { if (!this.near(Gfx.camera.position, 34)) return; let n = dt * 46; while (n > 0 && (n > 1 || Math.random() < n)) { n--; const a = rand(0, TAU), r = Math.sqrt(Math.random()) * this.r, q = FX.nor.add(); q.p.copy(this.off(Math.cos(a) * r, Math.sin(a) * r, rand(-3, this.top * 0.6))); q.v.set(-Math.sin(a) * 1.6, rand(7, 12), Math.cos(a) * 1.6); q.c.set('#eef7ff'); q.k = 1; q.s0 = 0.2; q.s1 = 0.65; q.life = 0.7; q.a = 0.34; q.rot = rand(0, 6); q.vr = 3; } }
}
class Volley extends Rig { // archers somewhere above, who only need to see you
  init() { this.w = this.w || 14; this.d = this.d || 20; this.every = this.every || 2.5; this.n = this.n || 3; this.k = 'volley'; }
  reset() { this.t = 0; this.seen = 0; }
  step(dt) { const P = G.player, [a, l] = this.local(P.pos), inn = !P.dead && Math.abs(a) < this.d / 2 && Math.abs(l) < this.w / 2 && P.pos.y > this.y - 4, open = inn && this.world.ceil(P.pos.x, P.pos.z) > 1e5; if (!open) { this.t = Math.min(this.t, 0.6); this.seen = Math.max(0, this.seen - dt * 0.3); return; } if (this.seen <= 0) { this.seen = 1; this.t = -0.2; Sound.danger(); FX.text(null, '矢', '#ff6a4a', 60, { font: 'mincho', y: -0.16, life: 1 }); FX.text(null, 'ARCHERS ON THE WALL: get under cover', '#ffb8a0', 17, { y: 0.2, life: 1.8 }); } this.seen = 1; this.t += dt; if (this.t < this.every) return; this.t = 0; Sound.loose(); for (let i = 0; i < this.n; i++) { const q = P.pos.clone().addScaledVector(P.vel, i ? 0.25 : 0.7); if (i) { const z = rand(0, TAU); q.x += Math.cos(z) * rand(1.6, 3); q.z += Math.sin(z) * rand(1.6, 3); } if (this.world.ceil(q.x, q.z) > 1e5 && this.world.edge(q.x, q.z) < 3) G.shots.push(new Mark(q, { k: 'arrow', r: 1.45, wait: 1.05 + i * 0.12 })); } }
}

// ---------- traps ----------
class Spears extends Rig {
  init() { this.group(); this.w = this.w || 3; this.d = this.d || 1.1; this.period = this.period || 2.6; const n = Math.round(this.w / 0.34), m = Math.max(2, Math.round(this.d / 0.36)), pt = (i, j) => [-this.w / 2 + ((i + 0.5) * this.w) / n + (j % 2 ? 0.08 : -0.08), -this.d / 2 + ((j + 0.5) * this.d) / m]; this.mesh(this.geo('plate' + this.w + this.d, (b) => { b.mat('#1c1614', 0.7).box(this.w, 0.02, this.d, 0, 0.012, 0, 0, 0, 0, 0.004).mat('#4a3f3a', 0.4, 0.7); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const [x, z] = pt(i, j); b.tor(0.05, 0.012, TAU, x, 0.026, z, Math.PI / 2); } }), this.mat, 0, 0, 0, false); this.b = this.mesh(this.geo('prong' + this.w + this.d, (b) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const [x, z] = pt(i, j); b.mat('#3a2a20', 0.7).cyl(0.018, 0.018, 1.1, x, -0.62, z, 0, 0, 0, 6).mat('#c8d0d6', 0.2, 1).cyl(0.034, 0.002, 0.3, x, 0.05, z, 0, 0, 0, 4); } }), this.mat); }
  reset() { this.t = this.phase || 0; this.hit1 = false; this.up = -0.25; }
  get st() { const u = this.t % this.period; return u < 0.55 ? 1 : u < 1.05 ? 2 : 0; }
  burns(x, z) { const [a, l] = this.local({ x, z }); return this.st > 0 && Math.abs(l) < this.w / 2 + 0.2 && Math.abs(a) < this.d / 2 + 0.2; }
  step(dt) { const s0 = this.st; this.t += dt; const s = this.st, P = G.player; if (s !== s0) { this.hit1 = false; if (this.near(P.pos, 16)) { if (s === 1) Sound.at(this.off(0, 0), 'tick'); if (s === 2) Sound.at(this.off(0, 0), 'spears'); } } if (s !== 2) return; const inn = (p, r) => { const [a, l] = this.local(p); return Math.abs(l) < this.w / 2 + r && Math.abs(a) < this.d / 2 + r && p.y - this.y < 0.95 && p.y > this.y - 0.5; }; if (!this.hit1 && !P.dead && inn(P.pos, 0.05)) { const [a, l] = this.local(P.pos), q = this.off(a > 0 ? -2 : 2, l); if (P.receive({ x: q.x, z: q.z, dmg: 1, unblock: true, name: 'the floor', cause: 'spikes', kb: 4, up: 5 }) !== 'miss') this.hit1 = true; } for (const f of G.foes) if (!f.dead && !f.boss && (f.spT || -9) < G.time - 1 && inn(f.pos, 0.1)) { f.spT = G.time; hurtFoe(f, 4, 'SKEWERED', b_.set(0, 1, 0.05).clone(), {}); } }
  draw(dt) { const s = this.st, y = s === 2 ? 0.95 : s === 1 ? 0.02 : -0.22; this.up += (y - this.up) * damp(s === 2 ? 48 : 10, dt); this.b.position.y = this.up; }
}
class Rope extends Rig { // holds something up. Cut it
  init() { this.group(); this.len = this.len || 2.6; this.b = this.mesh(this.geo('rope' + this.len, (b) => { b.mat('#b89a62', 0.95).cyl(0.04, 0.04, this.len, 0, this.len / 2 + 0.3, 0, 0, 0, 0, 8); for (let i = 0; i < 16; i++) b.tor(0.042, 0.012, TAU, 0, 0.4 + (i * this.len) / 16, 0, Math.PI / 2 + 0.4); b.mat('#4a3626', 0.8).box(0.7, 0.14, 0.14, 0, 0.42, 0).box(0.14, 0.9, 0.14, -0.3, 0.1, 0).box(0.14, 0.9, 0.14, 0.3, 0.1, 0).mat('#a81a12', 0.8).box(0.09, 0.4, 0.09, 0, 1.25, 0, 0, 0, 0, 0.03); }), this.mat); }
  reset() { this.dead = false; this.b.visible = true; this.b.scale.y = 1; }
  close(p, out) { return out.set(this.x, clamp(p.y, this.y + 0.4, this.y + this.len), this.z); }
  hit(kind, dir) { if (this.dead || kind === 'kick') return false; this.dead = true; this.b.scale.y = 0.24; Sound.at(this.off(0, 0, 1), 'rope'); FX.chunks(this.off(0, 0, 1.3), 6, '#b89a62', dir || null, 0.07, 3); for (const r of this.world.rigs) if (r.id === this.to && r.lift) r.lift(); FX.text(this.off(0, 0, 2), 'CUT', '#ffe9b0', 24, { font: 'mincho' }); return true; }
  draw(dt) { this.t += dt; if (!this.dead && this.near(Gfx.camera.position, 14) && Math.random() < dt * 2) FX.glow(this.off(0, 0, 1.25), 0.2, '#ffb070', 0.5, 0.8); }
}
class Squeak extends Rig { // nightingale floor: it only sings for people in a hurry
  init() { this.w = this.w || 4; this.d = this.d || 8; }
  reset() { this.cd = 0; this.sd = 0; }
  step(dt) { this.cd -= dt; const P = G.player, [a, l] = this.local(P.pos); if (P.dead || !P.body.grounded || Math.abs(a) > this.d / 2 || Math.abs(l) > this.w / 2 || Math.abs(P.pos.y - this.y) > 1) return; const v = Math.hypot(P.vel.x, P.vel.z); if (v < 0.5) return; this.sd += v * dt; if (this.sd < 1.1) return; this.sd = 0; const loud = v > 4.3; Sound.at(P.pos, 'chirp', loud ? 1 : 0.22); if (!loud) return; let n = 0; for (const f of G.foes) if (!f.dead && (f.sleep || f.lurk) && Math.hypot(f.pos.x - P.pos.x, f.pos.z - P.pos.z) < 10) { f.sleep = f.lurk = false; f.alert(); f.cool = Math.min(f.cool, 0.5); n++; } if (n) { FX.text(null, 'THE FLOOR SINGS', '#ffd0a0', 20, { font: 'mincho', y: 0.18, life: 1.3 }); Sound.danger(); } }
}
class Loop extends Rig { // the wrong way round the wood
  init() { this.r = this.r || 2.6; } reset() { this.n = 0; }
  step() { const P = G.player, T = this.to; if (P.dead || !this.near(P.pos, this.r) || Math.abs(P.pos.y - this.y) > 3) return; this.n++; const [a, l] = this.local(P.pos), c = Math.cos(T.h), s = Math.sin(T.h), w = this.world; void a; P.pos.set(T.x + c * clamp(l, -2, 2), 0, T.z - s * clamp(l, -2, 2)); P.pos.y = w.groundAt(P.pos.x, P.pos.z, w.baseY(P.pos.x, P.pos.z) + 1); const d = T.h - this.h, vx = P.vel.x, vz = P.vel.z; P.yaw += d; P.vel.x = vx * Math.cos(d) + vz * Math.sin(d); P.vel.z = -vx * Math.sin(d) + vz * Math.cos(d); P.updateLook(); G.flash(0.75, w.t.fogSun || '#d8ffc0'); Gfx.look.chroma = 0.02; Sound.fox(); Sound.poof(); FX.text(null, ['the same stone fox?', 'round and round~', 'it is definitely smiling now', 'follow where they LOOK, silly'][Math.min(3, this.n - 1)], '#ffe9b0', 20, { y: 0.2, life: 2.6 }); if (this.n < 4 && G.smokeIn) { const p = b_.copy(P.pos).addScaledVector(P.fwd, 6); if (w.safe(p.x, p.z, P.pos.y)) G.smokeIn('ninja', p.x, p.z, {}); } }
}
const KINDS = { screen: Screen, door: Door, blaze: Blaze, beam: Beam, geyser: Geyser, bell: Bell, keg: Keg, crumble: Crumble, mirage: Mirage, logs: Logs, gust: Gust, updraft: Updraft, volley: Volley, spears: Spears, rope: Rope, squeak: Squeak, loop: Loop };
export const makeRig = (w, o) => (KINDS[o.k] ? new KINDS[o.k](w, o) : null);
