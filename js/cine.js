import * as THREE from 'three';
import { clamp, lerp, smooth, yawOf, Input } from './util.js';
import { Gfx } from './gfx.js';
import { G } from './state.js';
import { Music } from './music.js';
import { Sound } from './audio.js';
import { SCORES } from './score.js';
// The first time you meet a boss, you get to look at them properly.
// The scene is as long as the opening of that boss's music, it cuts on the bar line, and control comes back on the beat
// the band comes in on. Every later attempt gets the last bar only: nobody wants to watch a speech eleven times.
const V3 = THREE.Vector3, p0 = new V3(), l0 = new V3(), Z = new V3(0, 0, 1), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m0 = new THREE.Matrix4(), UP = new V3(0, 1, 0);
// a: angle round the boss (0 = where you are standing), d: distance and y, at: heights, all in boss heights. Each from -> to
const SHOTS = {
  feet: { a: [0.5, 0.22], d: [1.15, 1.35], y: [0.12, 0.16], at: [0.3, 0.86], fov: [48, 44], roll: [0.05, 0.02] },
  side: { a: [-0.95, -0.42], d: [1.05, 0.92], y: [0.72, 0.76], at: [0.88, 0.87], fov: [36, 32], roll: [-0.03, 0], off: [0.2, 0.2] },
  back: { a: [2.7, 3.35], d: [1.5, 1.7], y: [0.5, 1.15], at: [0.72, 0.72], fov: [46, 46], roll: [0.02, -0.02], off: [0.22, 0.22] },
  crane: { a: [0.34, 0], d: [1.25, 1.9], y: [1.4, 0.95], at: [0.74, 0.66], fov: [46, 52], roll: [0.03, 0], off: [0.24, 0.1], home: 1 },
};
export const Cine = {
  on: false, T: 0, i: 0, list: [], sgn: 1,
  // how long the scene should be, and whether there is one at all
  begin(k, first, lead) {
    const S = SCORES[k], P = S.parts.p1, full = P.loop - P.from; this.on = first; this.i = -1; this.T = first ? full : lead || Math.min(S.bar, 1.75);
    if (first) { const bar = S.bar, n = Math.round(full / bar), cuts = n >= 6 ? [['feet', 2], ['side', 1], ['back', 1], ['crane', 2]] : [['feet', 1.5], ['side', 1], ['crane', 1.5]]; let t = 0; this.list = cuts.map(([k, l]) => { const s = { k, t, l: l * bar }; t += l * bar; return s; }); this.list[this.list.length - 1].l = full - this.list[this.list.length - 1].t; this.sgn = Math.random() < 0.5 ? 1 : -1; Input.clear(); }
    G.bossIntro = G.bossIntroT = this.T; G.inputBlocked = true; Music.play(k, { lead: this.T });
  },
  end() { if (this.on && G.player && G.player.vm) G.player.vm.root.visible = !G.player.dead; this.on = false; },
  get t() { return this.T - G.bossIntro; },
  // seconds this frame is worth: the picture follows the band, gently, so that neither ever jumps
  pace(dt) { const u = Music.until(); if (u === null || !(G.bossIntro > 0)) return dt; return dt + clamp(G.bossIntro - u, -dt * 0.85, dt * 0.85); },
  skip() { if (!this.on || this.t < 0.5 || G.bossIntro < 0.7) return false; G.bossIntro = 0.55; Music.lead(0.55); this.end(); Gfx.look.flash = 0.2; Gfx.look.flashCol.set(0, 0, 0); return true; },
  camera() {
    const B = G.boss, P = G.player, cam = Gfx.camera; if (!this.on || !B || !P) return; if (!(G.bossIntro > 0)) { this.end(); return; } const t = this.t; let i = 0; while (i < this.list.length - 1 && t >= this.list[i + 1].t) i++;
    const s = this.list[i], D = SHOTS[s.k]; if (i !== this.i) { this.i = i; if (i) { Gfx.look.chroma = Math.max(Gfx.look.chroma, 0.006); Sound.air(0.6); } }
    const u = clamp((t - s.t) / s.l, 0, 1), e = u * u * (3 - 2 * u) * 0.5 + u * 0.5, h = B.h, mix = (k) => lerp(D[k][0], D[k][1], e), you = yawOf(P.pos.x - B.pos.x, P.pos.z - B.pos.z), a = you + mix('a') * this.sgn, d = mix('d') * h + 0.5, y = B.pos.y, fly = y - G.world.groundAt(B.pos.x, B.pos.z, y + 1);
    l0.set(B.pos.x, y + mix('at') * h, B.pos.z); p0.set(B.pos.x - Math.sin(a) * d, y + mix('y') * h - (s.k === 'feet' ? clamp(fly, 0, h * 0.9) : 0), B.pos.z - Math.cos(a) * d);
    if (D.off) { const o = mix('off') * d, x = Math.cos(a) * o, z = -Math.sin(a) * o; p0.x += x; p0.z += z; l0.x += x; l0.z += z; } // room for the name on the left
    // stay out of the walls, and out of the ground
    const hit = G.world.hitSeg(l0, p0, true); if (hit) p0.lerpVectors(l0, p0, Math.max(0.22, hit.t - 0.12)); const g = G.world.height(p0.x, p0.z); if (p0.y < g + 0.16) p0.y = g + 0.16;
    const home = D.home ? smooth(0.5, 1, u) : 0; m0.lookAt(p0, l0, UP); q0.setFromRotationMatrix(m0); q0.multiply(q1.setFromAxisAngle(Z, mix('roll') * this.sgn));
    if (home > 0) { p0.lerp(cam.position, home); q0.slerp(cam.quaternion, home); } const v = lerp(mix('fov'), cam.fov, home); cam.position.copy(p0); cam.quaternion.copy(q0); cam.fov = v; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); P.vm.root.visible = home > 0.93;
  },
};
