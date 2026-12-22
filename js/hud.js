// Everything drawn flat on the glass: health, ki, boss bars, floating words, warnings and blood on the lens.
import * as THREE from 'three';
import { TAU, clamp, lerp, damp, angDiff, yawOf, easeOut3, mulberry32, Input } from './util.js';
import { Gfx } from './gfx.js';
import { FX } from './fx.js';
import { G } from './state.js';
import { IAI_COST, HOLD_T } from './player.js';
import { Cine } from './cine.js';

const SANS = '"Zen Kaku Gothic New", system-ui, sans-serif', MIN = '"Shippori Mincho B1", serif', PI = Math.PI, v = new THREE.Vector3();
let c, W, H, S, spl = null;
const PAPER = { text: 'It is only paper. Cut it, or dash straight through.' };
const shown = { hp: 5, ki: 100, boss: 1, ghost: 1, lust: 0, box: 0, sign: 0, signText: '', dash: 1 };

function splats() { // three blots for blood on the lens
  const R = mulberry32(5); return [0, 1, 2].map(() => { const k = document.createElement('canvas'); k.width = k.height = 160; const x = k.getContext('2d', { willReadFrequently: true }); x.translate(80, 80); const g = x.createRadialGradient(0, 0, 4, 0, 0, 74); g.addColorStop(0, 'rgba(120,4,10,0.95)'); g.addColorStop(0.55, 'rgba(96,2,8,0.85)'); g.addColorStop(1, 'rgba(60,0,4,0)'); x.fillStyle = g; x.filter = 'blur(1.4px)';
    for (let i = 0; i < 9; i++) { const a = R() * TAU, d = R() * 17, r = 13 + R() * 15; x.beginPath(); x.ellipse(Math.cos(a) * d, Math.sin(a) * d, r, r * (0.7 + R() * 0.3), a, 0, TAU); x.fill(); } for (let i = 0; i < 7; i++) { const a = R() * TAU, d = 30 + R() * 14; x.beginPath(); x.ellipse(Math.cos(a) * d * 0.7, Math.sin(a) * d * 0.7, d * 0.55, 2 + R() * 3, a, 0, TAU); x.fill(); } for (let i = 0; i < 16; i++) { const a = R() * TAU, d = 38 + R() * 34, r = 1 + R() * 4; x.beginPath(); x.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 1.8, r, a, 0, TAU); x.fill(); } return k; });
}
function word(s, x, y, size, col, o = {}) {
  c.font = `${o.w || 800} ${size * S}px ${o.f || SANS}`; c.textAlign = o.al || 'center'; c.textBaseline = 'middle'; if (o.ls) c.letterSpacing = o.ls * S + 'px'; if (o.o !== 0) { c.lineWidth = (o.o || Math.max(2.5, size * 0.13)) * S; c.lineJoin = 'round'; c.strokeStyle = 'rgba(4,4,8,0.62)'; c.strokeText(s, x, y); } c.fillStyle = col; c.fillText(s, x, y); if (o.ls) c.letterSpacing = '0px';
}
// Gradients and blurred shadows are painted once, on the CPU, and stamped after that. Used directly they are slow, and the
// first one of each kind freezes the picture for a tenth of a second while the browser builds a shader for it.
const cel = (w, h, f) => { const k = document.createElement('canvas'); k.width = Math.max(1, Math.ceil(w)); k.height = Math.max(1, Math.ceil(h)); f(k.getContext('2d', { willReadFrequently: true }), k.width, k.height); return k; };
let art = {}, artS = 0;
const sprite = (id, w, h, f) => { if (artS !== S) { art = {}; artS = S; } return art[id] || (art[id] = cel(w, h, f)); };
const fade = () => sprite('fade', 256, 4, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(4,4,8,0)'); g.addColorStop(0.5, 'rgba(4,4,8,0.55)'); g.addColorStop(1, 'rgba(4,4,8,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
const bar = (a, b) => sprite('bar' + a + b, 256, 2, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, w, h); });
const glow = (col) => sprite('glow' + col, 64, 64, (x) => { const g = x.createRadialGradient(32, 32, 1, 32, 32, 31); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
const heart = (r, hot) => sprite('heart' + hot, r * 3.6, r * 3.6, (x, w) => { const k = c; c = x; x.translate(w / 2, w / 2); const g = x.createLinearGradient(0, -r, 0, r); g.addColorStop(0, hot ? '#ff7a6e' : '#ff6168'); g.addColorStop(1, hot ? '#e01828' : '#a80f22'); x.shadowColor = hot ? 'rgba(255,60,50,0.9)' : 'rgba(0,0,0,0.6)'; x.shadowBlur = (hot ? 11 : 7) * S; petal(0, 0, r, 0, g, 'rgba(255,214,208,0.55)'); c = k; });
const barb = (red) => sprite('barb' + red, 80 * S, 80 * S, (x, w) => { const s = 20 * S; x.translate(w / 2, w / 2); x.beginPath(); x.moveTo(0, -s); x.quadraticCurveTo(s * 0.9, -s * 0.1, s * 1.5, s * 0.55); x.quadraticCurveTo(0, -s * 0.2, -s * 1.5, s * 0.55); x.quadraticCurveTo(-s * 0.9, -s * 0.1, 0, -s); x.fillStyle = red ? '#ff2d1c' : '#ffd9a0'; x.shadowColor = red ? '#ff2d1c' : '#ffb050'; x.shadowBlur = 14 * S; x.fill(); });
export function project(p) { v.copy(p).applyMatrix4(Gfx.camera.matrixWorldInverse); if (v.z > -0.1) return null; const d = -v.z; v.applyMatrix4(Gfx.camera.projectionMatrix); return [(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H, d]; }
function petal(x, y, r, a, fill, line) { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, r); c.bezierCurveTo(-r * 1.15, r * 0.25, -r * 0.8, -r * 0.95, -r * 0.12, -r * 0.92); c.lineTo(0, -r * 0.7); c.lineTo(r * 0.12, -r * 0.92); c.bezierCurveTo(r * 0.8, -r * 0.95, r * 1.15, r * 0.25, 0, r); if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = 1.5 * S; c.stroke(); } c.restore(); }
// a brush stroke: thick where it lands, thin where it leaves
function brush(x, y, w, h, k, col, back) { const go = (q, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w * 0.1, y - h * 0.72, x + w * q, y - h * (0.5 - 0.34 * q)); c.lineTo(x + w * q, y + h * (0.5 - 0.34 * q)); c.quadraticCurveTo(x + w * 0.1, y + h * 0.62, x, y); c.fill(); }; if (back) go(1, back); if (k > 0.004) go(k, col); }
function ring(x, y, r, k, col, w) { c.strokeStyle = 'rgba(8,10,16,0.55)'; c.lineWidth = (w + 1.6) * S; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); if (k > 0) { c.strokeStyle = col; c.lineWidth = w * S; c.beginPath(); c.arc(x, y, r, -PI / 2, -PI / 2 + TAU * k); c.stroke(); } }

export const HUD = {
  banner: null, wipe() { this.banner = null; shown.boss = shown.ghost = 1; shown.sign = 0; shown.box = 0; },
  init(canvas) { this.cv = canvas; c = canvas.getContext('2d'); spl = splats(); },
  fonts() { const K = '浪人待伏せ静寂御前試合矢危斬鬼天狗狐将軍鐘風裂一閃刀砕道開死勝', L = 'ABCabc012', F = [[600, 'Shippori Mincho B1'], [800, 'Shippori Mincho B1'], [500, 'Zen Kaku Gothic New'], [700, 'Zen Kaku Gothic New'], [900, 'Zen Kaku Gothic New']]; return document.fonts ? Promise.race([Promise.all(F.map(([w, f]) => document.fonts.load(`${w} 20px "${f}"`, K + L))), new Promise((r) => setTimeout(r, 4000))]).catch(() => {}) : Promise.resolve(); },
  say(big, small, col = '#fff', t = 2.2) { this.banner = { big, small, col, t, T: t }; },
  draw(dt, on) {
    const d = Math.min(devicePixelRatio || 1, 1.5), cw = Math.round(innerWidth * d), ch = Math.round(innerHeight * d); if (this.cv.width !== cw || this.cv.height !== ch) { this.cv.width = cw; this.cv.height = ch; } W = cw; H = ch; S = clamp(H / 900, 0.62, 1.7); c.clearRect(0, 0, W, H); if (!on || !G.player) return;
    const P = G.player; this.lens(); this.world(P, dt); if (!P.dead) { this.threats(P); this.hurt(P, dt); this.cross(P); this.vitals(P, dt); } this.floaters(); this.top(P, dt); if (this.extra) this.extra(c, W, H, S, word, dt);
  },
  lens() { for (const l of FX.lens) { const a = Math.min(1, (l.life - l.t) / 1.2) * Math.min(1, l.t * 14) * 0.62; if (a <= 0) continue; const s = l.s * H * 2.1; c.globalAlpha = a; c.save(); c.translate(l.x * W, l.y * H + l.t * 9 * S); c.rotate(l.rot); c.drawImage(spl[l.k], -s / 2, -s / 2, s, s); c.restore();
      if (l.run) { const u = clamp((l.t - 0.12) / 1.9, 0, 1), L = l.run * H * 2.2 * (1 - (1 - u) ** 2.2), w = l.w * 4.6 * S, x = l.x * W, y = l.y * H + l.t * 9 * S + s * 0.1, b = Math.sin(l.rot * 7) * 5 * S; if (L < 2) continue; c.globalAlpha = a * 0.95; c.fillStyle = 'rgba(104,2,8,0.9)'; c.beginPath(); c.moveTo(x - w * 1.1, y); c.quadraticCurveTo(x - w * 0.3 + b, y + L * 0.5, x - w * 0.52, y + L); c.arc(x, y + L, w * 0.72, PI, 0, true); c.quadraticCurveTo(x + w * 0.3 + b, y + L * 0.5, x + w * 1.1, y); c.fill(); c.fillStyle = 'rgba(255,190,180,0.35)'; c.beginPath(); c.ellipse(x - w * 0.22, y + L, w * 0.14, w * 0.34, 0, 0, TAU); c.fill(); } } c.globalAlpha = 1; },
  // marks above the living
  world(P, dt) {
    void dt; for (const f of G.targets()) {
      if (f.dead || f.hideHud) continue; v.set(f.pos.x, f.pos.y + f.h + 0.22, f.pos.z); const d = v.distanceTo(P.eye), q = project(v); if (!q) continue; const k = clamp(9 / Math.max(d, 3), 0.55, 1.35);
      if (f.isRemote) { if (d < 45) { word(f.name, q[0], q[1] - 12 * S * k, 14 * k, f.color); for (let i = 0; i < 5; i++) { c.fillStyle = i < f.hp ? '#e5323d' : 'rgba(255,255,255,0.22)'; c.fillRect(q[0] + (-19 + i * 8) * S * k, q[1], 6 * S * k, 3 * S * k); } if (f.cracks && !f.broken) word('ヒビ '.concat(f.cracks), q[0], q[1] + 12 * S * k, 10 * k, '#ffe9a8'); } continue; }
      if (f.execT > 0) { v.set(f.pos.x, f.pos.y + f.h * 0.62, f.pos.z); const m = project(v); if (m) { const r = 27 * S * k * (1 + 0.08 * Math.sin(G.time * 18)); c.globalAlpha = 0.95; ring(m[0], m[1], r, clamp(f.execT / 2.3, 0, 1), '#ff3526', 3); word('斬', m[0], m[1] + 1, 30 * k, '#ff3a28', { f: MIN }); c.globalAlpha = 1; } }
      if (f.badge) { v.set(f.pos.x, f.pos.y + f.h + 0.42, f.pos.z); const m = project(v); if (m) { const s = clamp(8 / m[2], 0.75, 1.5), p = 0.5 + 0.5 * Math.sin(G.time * 15), x = m[0], y = Math.max(m[1] - 26 * S * s, 175 * S); c.fillStyle = 'rgba(4,20,34,0.85)'; c.strokeStyle = f.badge.col; c.lineWidth = 3 * S; c.beginPath(); c.arc(x, y, (22 + 3 * p) * S * s, 0, TAU); c.fill(); c.stroke(); word(f.badge.s, x, y + S, 25 * s, '#e4f8ff', { f: MIN, o: 0 }); word(f.badge.sub, x, y - 38 * S * s, 14 * s, f.badge.col, { ls: 1.5 }); word('KICK HIM  [F]', x, y - 55 * S * s, 12 * s, '#fff'); } }
      if (f.boss || !f.aware || d > 13 || (f.hp >= f.maxHp && !f.cracks)) continue; const n = f.maxHp, w = Math.min(8, 52 / n), g = 1.6; const a = clamp((13 - d) / 3, 0, 1); c.globalAlpha = a; for (let i = 0; i < n; i++) { c.fillStyle = 'rgba(6,6,10,0.6)'; const x = q[0] + (i - n / 2) * (w + g) * S * k; c.fillRect(x - S, q[1] - S, w * S * k + 2 * S, 5 * S * k); c.fillStyle = i < f.hp ? '#e8404a' : 'rgba(255,255,255,0.16)'; c.fillRect(x, q[1], w * S * k, 3 * S * k); }
      if (f.cracks && !f.broken) for (let i = 0; i < f.cracksMax; i++) { const x = q[0] + (i - (f.cracksMax - 1) / 2) * 9 * S * k, y = q[1] - 9 * S * k; c.save(); c.translate(x, y); c.rotate(PI / 4); c.fillStyle = i < f.cracks ? '#ffe9a8' : 'rgba(255,255,255,0.2)'; c.fillRect(-2.6 * S * k, -2.6 * S * k, 5.2 * S * k, 5.2 * S * k); c.restore(); } c.globalAlpha = 1;
    }
  },
  // someone you cannot see is about to strike
  threats(P) {
    const one = (pos, red, k) => { const a = angDiff(P.yaw, yawOf(pos.x - P.pos.x, pos.z - P.pos.z)); if (Math.abs(a) < 0.72) return; const t = -PI / 2 - a, r = 0.27 * H; c.save(); c.translate(W / 2 + Math.cos(t) * r, H / 2 + Math.sin(t) * r); c.rotate(t + PI / 2); c.globalAlpha = k; const q = barb(!!red), s = q.width * (0.75 + 0.25 * k); c.drawImage(q, -s / 2, -s / 2, s, s); c.restore(); };
    for (const f of G.foes) if (!f.dead && f.state === 'wind' && f.pos.distanceTo(P.pos) < 24) one(f.pos, f.atk && f.atk.unblock, clamp(0.35 + (f.tellK > 0 ? 0.65 : 0), 0, 1)); for (const s of G.shots) if (s.team === 0 && s.vel && s.pos.distanceTo(P.eye) < 11 && !s.hold) one(s.pos, s.c && s.c.unblock, 0.55);
  },
  hurt(P, dt) { for (const h of P.hurtDir) { h.t += dt; const u = h.t / 1.1; if (u > 1) continue; const t = -PI / 2 - h.a, r = H * (0.3 + u * 0.03); c.globalAlpha = (1 - u) ** 1.4; c.lineCap = 'round'; c.strokeStyle = '#ff2b22'; c.lineWidth = 9 * S * (1 - u * 0.6); c.beginPath(); c.arc(W / 2, H / 2, r, t - 0.34, t + 0.34); c.stroke(); c.lineCap = 'butt'; } c.globalAlpha = 1; P.hurtDir = P.hurtDir.filter((h) => h.t < 1.1); },
  cross(P) {
    if (G.bossIntro > 0) return; const x = W / 2, y = H / 2, A = P.act, near = P.target(2.6, 0.35); c.fillStyle = P.riposte > 0 ? '#ffd76a' : near ? '#ff6a5a' : 'rgba(255,255,255,0.85)'; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1.2 * S; c.beginPath(); c.arc(x, y, (P.riposte > 0 ? 3.6 : 2.3) * S, 0, TAU); c.stroke(); c.fill();
    if (P.riposte > 0) { c.save(); c.translate(x, y); c.rotate(PI / 4); const r = (12 + 10 * P.riposte) * S; c.strokeStyle = '#ffd76a'; c.lineWidth = 2.2 * S; c.strokeRect(-r, -r, r * 2, r * 2); c.restore(); }
    if (A && A.k === 'charge') { const k = A.c; ring(x, y, 25 * S, k, k >= 1 ? '#ffe08a' : k >= 0.6 ? '#fff' : 'rgba(255,255,255,0.7)', k >= 1 ? 4 : 2.6); if (k >= 1) word('居合', x, y + 48 * S, 17, '#ffe08a', { f: MIN }); }
    else if (P.skew) { ring(x, y, 25 * S, clamp(1 - P.skew.t / HOLD_T, 0, 1) * clamp(P.ki / 30, 0, 1), '#ff5a40', 3.4); }
    else if (P.blocking) { c.strokeStyle = P.time - P.blockAt < P.window ? '#fff0b8' : 'rgba(190,215,240,0.6)'; c.lineWidth = 2.4 * S; for (const s of [0, PI]) { c.beginPath(); c.arc(x, y, 17 * S, s - 0.7, s + 0.7); c.stroke(); } }
    if (P.ki < 38 || P.winded > 0) { c.strokeStyle = P.winded > 0 ? (Math.sin(G.time * 20) > 0 ? '#ff7060' : '#a03028') : '#8fd0ff'; c.lineWidth = 2.6 * S; c.beginPath(); c.arc(x, y, 34 * S, PI / 2 - 0.6 * (P.ki / 38 > 1 ? 1 : P.ki / 38), PI / 2 + 0.6 * Math.min(1, P.ki / 38)); c.stroke(); }
  },
  vitals(P, dt) {
    const x = 40 * S, y = H - 62 * S; shown.ki += (P.ki - shown.ki) * damp(18, dt); if (P.hp < shown.hp) { this.lost = 0.5; } shown.hp = P.hp; if (this.lost > 0) this.lost -= dt; const jit = this.lost > 0 ? Math.sin(this.lost * 90) * 4 * S * this.lost * 2 : 0;
    const beat = P.hp === 1 ? 0.5 + 0.5 * Math.sin(G.time * 6.6) : 0; for (let i = 0; i < P.maxHp; i++) { const px = x + 14 * S + i * 31 * S + jit, r = 14.5 * S, a = (i - 2) * 0.13; if (i < P.hp) { const q = heart(r, 0); c.save(); c.translate(px, y - 14 * S); c.rotate(a); c.drawImage(q, -q.width / 2, -q.height / 2); if (beat) { const h = heart(r, 1), z = h.width * (1 + 0.1 * beat); c.globalAlpha = beat; c.drawImage(h, -z / 2, -z / 2, z, z); } c.restore(); } else petal(px, y - 14 * S, r, a, 'rgba(8,8,14,0.45)', 'rgba(255,255,255,0.24)'); }
    const kc = P.winded > 0 ? '#7a828c' : P.ki < IAI_COST ? '#9ab4cc' : '#cfe9ff'; brush(x, y + 22 * S, 236 * S, 13 * S, clamp(shown.ki / 100, 0, 1), kc, 'rgba(6,8,14,0.5)'); c.fillStyle = 'rgba(10,14,22,0.55)'; c.fillRect(x + 236 * S * IAI_COST / 100, y + 18 * S, 1.6 * S, 8 * S);
    // cooldowns
    const ic = (gx, ch, k, ok) => { c.fillStyle = 'rgba(12,10,18,0.5)'; c.beginPath(); c.arc(gx, y + 21 * S, 14 * S, 0, 6.3); c.fill(); ring(gx, y + 21 * S, 14 * S, k, ok ? '#e8d9a8' : 'rgba(255,255,255,0.4)', 2); word(ch, gx, y + 22 * S, 14, ok ? '#fff6de' : 'rgba(255,255,255,0.38)', { f: MIN, o: 0 }); }; ic(x + 264 * S, '疾', 1 - clamp(P.dashCD / (0.72 * P.m.dash), 0, 1), P.dashCD <= 0); ic(x + 300 * S, '居', 1 - clamp(P.iaiCD / 1.4, 0, 1), P.iaiCD <= 0 && P.ki >= IAI_COST); ic(x + 336 * S, '蹴', 1 - clamp(P.kickCD / 0.75, 0, 1), P.kickCD <= 0);
    // bloodlust: five cuts, filling red
    const L = P.lust, fr = P.frenzyT > 0, full = L >= 5; for (let i = 0; i < 5; i++) { const px = x + 186 * S + i * 17 * S, k = clamp(L - i, 0, 1), h = 14 * S; const draw = (u, col) => { c.fillStyle = col; c.beginPath(); const y0 = y - 14 * S + h, dx = 8 * S; c.moveTo(px - dx, y0); c.lineTo(px - dx + 2 * dx * u - 1.6 * S, y0 - 2 * h * u - 1 * S); c.lineTo(px - dx + 2 * dx * u + 1.8 * S, y0 - 2 * h * u + 2.4 * S); c.closePath(); c.fill(); }; draw(1, 'rgba(8,8,14,0.5)'); if (k > 0) { if (full || fr) { const z = (30 + 8 * Math.sin(G.time * 11)) * S; c.globalAlpha = 0.5 + 0.2 * Math.sin(G.time * 11); c.drawImage(glow('rgba(255,42,26,0.8)'), px - z / 2, y - 14 * S - z / 2, z, z); c.globalAlpha = 1; } draw(k, full || fr ? '#ff3a2a' : '#c0202c'); } }
    if (fr) { word('狂', x + 292 * S, y - 13 * S, 27, '#ff3a2a', { f: MIN }); brush(x + 312 * S, y - 13 * S, 90 * S, 7 * S, P.frenzyT / P.m.fury, '#ff4a34', 'rgba(8,8,14,0.5)'); } else if (full) word(Input.say('Q'), x + 288 * S, y - 13 * S, 19, Math.sin(G.time * 11) > 0 ? '#fff' : '#ff8070');
    if (P.cracks) word(P.broken ? 'BLADE BROKEN' : `BLADE CRACKED ${P.cracks}/3`, x, y - 46 * S, 12, '#ffb0a0', { al: 'left' });
  },
  floaters() {
    for (const t of FX.texts) {
      let x, y, k = 1; if (t.p) { const q = project(t.p); if (!q) continue; [x, y] = q; k = clamp(7.5 / Math.max(q[2], 2.4), 0.5, 1.45); x = clamp(x, 60 * S, W - 60 * S); y = clamp(y, 50 * S, H - 90 * S); } else { x = W / 2; y = H / 2 + t.y * H - t.t * 12 * S; } const u = t.t / t.life; c.globalAlpha = clamp((1 - u) * 3, 0, 1);
      if (t.bubble) { c.font = `700 ${t.size * S * Math.max(0.8, k)}px ${SANS}`; const w = c.measureText(t.s).width + 18 * S, h = t.size * 1.75 * S * Math.max(0.8, k); c.fillStyle = 'rgba(8,8,14,0.72)'; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h / 2); c.fill(); word(t.s, x, y + S, t.size * Math.max(0.8, k), t.col, { w: 700, o: 0 }); } else { const pop = t.t < 0.12 ? 1.5 - 0.5 * easeOut3(t.t / 0.12) : 1; word(t.s, x, y, t.size * k * pop, t.col, { f: t.font === 'mincho' ? MIN : SANS }); }
    } c.globalAlpha = 1;
  },
  top(P, dt) {
    const B = G.boss, bi = G.bossIntro; shown.box += ((bi > 0 ? 1 : 0) - shown.box) * damp(7, dt); if (shown.box > 0.01) { const h = H * 0.1 * shown.box; c.fillStyle = '#000'; c.fillRect(0, 0, W, h); c.fillRect(0, H - h, W, h); }
    if (B && bi > 0) { const u = clamp((G.bossIntroT - bi - (Cine.on ? Cine.list[1].t : 0)) / 0.5, 0, 1) * clamp((bi - (Cine.on ? 1.2 : 0)) / 0.3, 0, 1); const x = Cine.on ? W * 0.27 : W / 2, y = H * (Cine.on ? 0.48 : 0.7), k = Cine.on ? 1.5 : 1; c.globalAlpha = u; word(B.kanji, x, y, 92 * k, '#e5323d', { f: MIN }); word(B.name, x, y + 74 * S * k, 34 * k, '#fff', { f: MIN, ls: 9 }); word(B.title, x, y + 108 * S * k, 16 * k, '#e0cfa0', { ls: 3 }); if (Cine.on) { c.globalAlpha = clamp((G.bossIntroT - bi - 0.5) * 2, 0, 0.6) * clamp((bi - 0.7) * 4, 0, 1); word(Input.say('SPACE') + '  skip', W - 30 * S, H - H * 0.05, 13, '#fff', { al: 'right', w: 700, ls: 1 }); } c.globalAlpha = 1; }
    else if (B && (!B.dead || shown.ghost > 0.01) && B.started) {
      const w = Math.min(640 * S, W * 0.52), x = W / 2 - w / 2, y = 46 * S, k = clamp(B.hp / B.maxHp, 0, 1); shown.boss += (k - shown.boss) * damp(22, dt); shown.ghost += (k - shown.ghost) * damp(k < shown.ghost - 0.02 ? 1.8 : 6, dt); word(B.name, x, y - 17 * S, 17, '#fff', { f: MIN, al: 'left', ls: 3 }); word(B.title, x + w, y - 16 * S, 12.5, '#d8c79a', { al: 'right', w: 700 });
      c.fillStyle = 'rgba(6,6,10,0.66)'; c.fillRect(x - 2 * S, y - 2 * S, w + 4 * S, 11 * S); c.fillStyle = '#f0d8b0'; c.fillRect(x, y, w * shown.ghost, 7 * S); if (B.inv) { c.fillStyle = '#8a8a96'; c.fillRect(x, y, w * shown.boss, 7 * S); } else if (shown.boss > 0.002) c.drawImage(bar('#8c0f1c', B.p2 ? '#ff5a2a' : '#e5323d'), 0, 0, 256 * shown.boss, 2, x, y, w * shown.boss, 7 * S); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x + w / 2 - S, y - 2 * S, 2 * S, 11 * S);
      if (B.cracksMax < 50) for (let i = 0; i < B.cracksMax; i++) { c.save(); c.translate(x + 7 * S + i * 17 * S, y + 21 * S); c.rotate(PI / 4); c.fillStyle = B.broken ? 'rgba(255,90,70,0.8)' : i < B.cracks ? '#ffe9a8' : 'rgba(255,255,255,0.2)'; c.fillRect(-4 * S, -4 * S, 8 * S, 8 * S); c.restore(); } if (B.broken) word('BLADE SHATTERED', x + 14 * S + B.cracksMax * 17 * S, y + 22 * S, 11, '#ff9a80', { al: 'left' });
    }
    const b = this.banner; if (b) { b.t -= dt; const a = clamp(b.t * 2.5, 0, 1) * clamp((b.T - b.t) * 5, 0, 1); if (b.t <= 0) this.banner = null; c.globalAlpha = a; const y = H * 0.24; c.drawImage(fade(), W * 0.2, y - 42 * S, W * 0.6, 96 * S); word(b.big, W / 2, y - 4 * S, 42, b.col, { f: MIN, ls: 6 }); if (b.small) word(b.small, W / 2, y + 36 * S, 15, '#e8dcc0', { w: 700, ls: 2 }); c.globalAlpha = 1; }
    // carved signs beside the road
    let s = null, sd = 4.2; if (G.mode === 'story' && G.world && G.state === 'play') for (const q of G.world.signs) { const d = Math.hypot(q.x - P.pos.x, q.z - P.pos.z); if (d < sd) { sd = d; s = q; } } if (!s && G.hint > 0) s = PAPER; G.hint -= dt; if (s) shown.signText = Input.say(s.text); shown.sign += ((s ? 1 : 0) - shown.sign) * damp(9, dt);
    if (shown.sign > 0.02) { c.globalAlpha = shown.sign; c.font = `700 ${17 * S}px ${SANS}`; const lines = [], mw = Math.min(W * 0.62, 640 * S); let l = ''; for (const t of shown.signText.split(' ')) { if (c.measureText(l + t).width > mw) { lines.push(l); l = ''; } l += t + ' '; } lines.push(l); const lh = 25 * S, h = lines.length * lh + 26 * S, y = H * 0.76 - h / 2; let w = 0; for (const q of lines) w = Math.max(w, c.measureText(q).width); w += 46 * S; c.fillStyle = 'rgba(10,9,12,0.76)'; c.beginPath(); c.roundRect(W / 2 - w / 2, y, w, h, 6 * S); c.fill(); c.fillStyle = 'rgba(217,180,90,0.8)'; c.fillRect(W / 2 - w / 2, y, w, 2 * S); lines.forEach((q, i) => word(q.trim(), W / 2, y + 13 * S + lh * (i + 0.5), 17, '#f4ecd8', { w: 700, o: 0 })); c.globalAlpha = 1; }
    if (G.label && !Cine.on) word(G.label, W - 26 * S, 30 * S, 13, 'rgba(255,255,255,0.72)', { al: 'right', w: 700 });
  },
};
export { lerp };
