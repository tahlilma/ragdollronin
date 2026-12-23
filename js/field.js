/* The Field of a Hundred: waves without end on the duelling grounds. You keep a score for as long as you live, and every
 * few waves you choose a boon. Each of them takes something in return. */
import * as THREE from 'three';
import { TAU, clamp, rand, pick, yawOf, Input } from './util.js';
import { G } from './state.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { Music } from './music.js';
import { HUD } from './hud.js';
import { MOD } from './player.js';
import { KINDS } from './enemies.js';
import { makeBoss, warmBoss } from './bosses.js';
import { Cine } from './cine.js';

const $ = (id) => document.getElementById(id), a_ = new THREE.Vector3(), BOSSES = ['ronin', 'oni', 'tengu', 'kitsune', 'shogun'], NAMES = { ronin: 'KAITO', oni: 'GŌKI', tengu: 'KARASU', kitsune: 'KUZUNOHA', shogun: 'KUROGANE' };
// n: how many times it may be taken
export const BOONS = [
  { id: 'heavy', k: '重', name: 'Heavy Blade', good: 'Every cut does 1 more damage', bad: 'Cuts cost 5 more ki', n: 2, f: (m) => { m.cut += 1; m.cutKi += 5; } },
  { id: 'glass', k: '硝', name: 'Glass Edge', good: 'The iai does 2 more damage and charges 40% faster', bad: 'Every blow you take hits 1 harder', n: 1, f: (m) => { m.iai += 2; m.draw *= 0.6; m.frail += 1; } },
  { id: 'blood', k: '血', name: 'Blood Price', good: 'Every fourth kill gives back a heart', bad: 'You carry one heart fewer', n: 1, f: (m) => { m.drink = 4; m.hp -= 1; } },
  { id: 'fury', k: '怒', name: 'Long Fury', good: 'Frenzy burns for 10 seconds', bad: 'It takes a heart with it when it goes out', n: 1, f: (m) => { m.fury = 10; m.burn = 1; } },
  { id: 'eyes', k: '眼', name: 'Wide Eyes', good: 'The parry window is 40% wider', bad: 'Blocking costs twice the ki', n: 1, f: (m) => { m.parry *= 1.4; m.guard *= 2; } },
  { id: 'feet', k: '足', name: 'Fleet Foot', good: 'You run 12% faster and dash again 40% sooner', bad: 'Every dash costs 12 ki', n: 1, f: (m) => { m.speed *= 1.12; m.dash *= 0.6; m.dashKi += 12; } },
  { id: 'iron', k: '鉄', name: 'Iron Skin', good: 'Two more hearts', bad: 'You move 14% slower', n: 2, heal: 2, f: (m) => { m.hp += 2; m.speed *= 0.86; } },
  { id: 'skewer', k: '串', name: 'Butcher', good: 'Thrusts cost half, and holding a man up costs nothing', bad: 'The iai costs 20 more ki', n: 1, f: (m) => { m.thrust *= 0.5; m.hold = 0; m.iaiKi += 20; } },
  { id: 'thirst', k: '渇', name: 'Thirst', good: 'Every kill gives back 30 ki', bad: 'Ki comes back 35% slower on its own', n: 1, f: (m) => { m.feast += 30; m.regen *= 0.65; } },
];
const REST = { id: 'rest', k: '休', name: 'Rest', good: 'Every heart restored', bad: 'Your flow falls back to ×1', n: 99, rest: true, f() {} };

export const Field = {
  best: { score: 0, wave: 0 }, wave: 0, score: 0, flow: 0, onBest: null,
  get mult() { return Math.min(5, 1 + Math.floor(this.flow / 4)); },
  begin() {
    this.ground(); Object.assign(this, { wave: 0, score: 0, shown: 0, flow: 0, kills: 0, queue: [], st: 'calm', t: 1.6, taken: [], tally: [], order: BOSSES.slice().sort(() => Math.random() - 0.5), hurt: false, far: 0, record: false, pop: 0, spawnT: 0 }); this.lastHp = G.player.hp; G.mods = null; G.boss = null;
  },
  // the widest clearing, or the nearer of two: where a boss makes his stand
  ground() { const W = G.world, P = G.player.pos, C = W.grounds().sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0]; return this.A = { x: C.x, z: C.z, r: C.r, y: W.groundAt(C.x, C.z, W.baseY(C.x, C.z) + 0.75) }; },
  bossOf(n) { return this.order[(n / 10 - 1) % this.order.length]; },
  // who walks out for wave n
  roster(n) {
    let b = 3 + n * 1.45; const l = [], C = { samurai: 2, spear: 2, archer: 2, ninja: 2.3, heavy: 4.4 }, cap = { archer: 1 + Math.floor(n / 4), heavy: Math.floor(n / 5), ninja: n < 4 ? 0 : 1 + Math.floor(n / 3), samurai: 99, spear: n < 2 ? 0 : 99 }; if (n % 10 === 0) return Array.from({ length: Math.min(4, n / 10 - 1) }, () => pick(['samurai', 'spear']));
    while (b >= 2 && l.length < 16) { const o = Object.keys(C).filter((k) => C[k] <= b && l.filter((q) => q === k).length < cap[k] && !(k === 'archer' && n < 3)); if (!o.length) break; const k = pick(o); l.push(k); b -= C[k]; } return l;
  },
  opts(k, n) { const T = KINDS[k]; return { hp: T.hp + Math.floor((n - 1) / 6), tempo: 1 + Math.min(0.28, n * 0.014), combo: n >= 13 ? 3 : n >= 6 ? 2 : 1, volley: n >= 9 ? 2 : 1 }; },
  // the far side of the field, where there is ground to stand on. On the broken grounds: anywhere near him, best where a man can walk to him
  spot() { const P = G.player, A = this.A, W = G.world, duel = W.def.duel; let b = null, bs = -1e9; for (let i = 0; i < (duel ? 30 : 14); i++) { const q = duel ? W.spawnPts[i] : 0, a = rand(0, TAU), r = duel ? rand(6, 15) : A.r * rand(0.35, 0.78), o = duel ? P.pos : A, x = q ? q.x : o.x + Math.sin(a) * r, z = q ? q.z : o.z + Math.cos(a) * r; if (duel ? !W.roomy(x, z) : !W.safe(x, z, A.y)) continue; const go = !duel || W.walkable(P.pos, { x, z }), d = Math.hypot(x - P.pos.x, z - P.pos.z), s = (d < 6 ? d * 4 : 24 + Math.min(d, 14)) - (d > 17 ? d - 17 : 0) + (go ? 9 : 0) + rand(0, 5) - G.foes.reduce((m, f) => m + (Math.hypot(f.pos.x - x, f.pos.z - z) < 2.5 ? 12 : 0), 0); if (s > bs) { bs = s; b = { x, z, go }; } } return b || { x: A.x, z: A.z, go: false }; },
  next() {
    const n = ++this.wave; this.queue = this.roster(n); this.st = 'fight'; this.spawnT = 0.4; this.hurt = false; this.total = this.queue.length;
    if (n % 10 === 0) { const k = this.bossOf(n), P = G.player, A = this.ground(), a = yawOf(A.x - P.pos.x, A.z - P.pos.z), B = makeBoss(k, A.x - Math.sin(a) * 2.5, A.z - Math.cos(a) * 2.5, yawOf(P.pos.x - A.x, P.pos.z - A.z), A); B.hp = B.maxHp = Math.round(B.maxHp * Math.min(1, 0.42 + n * 0.008)); G.boss = B; G.foes.push(B); P.act = null; P.vel.x = P.vel.z = 0; Cine.begin(k, false, 2); Sound.gong(); this.spawnT = 6; } else { HUD.say(`WAVE ${n}`, n === 1 ? 'Hold the field' : n % 10 === 9 ? 'Someone is watching' : '', '#ffe9c0', 1.5); Sound.danger(); }
  },
  update(dt) {
    const P = G.player; this.pop = Math.max(0, this.pop - dt * 3); this.shown += (this.score - this.shown) * Math.min(1, dt * 9); for (const q of this.tally) q.t -= dt; this.tally = this.tally.filter((q) => q.t > 0); if (P.dead) return; if (P.hp < this.lastHp) { this.flow = 0; this.hurt = true; } this.lastHp = P.hp; const live = G.foes.filter((f) => !f.dead);
    if (this.st === 'calm') { if ((this.t -= dt) <= 0) { if (this.owed) { this.owed = false; this.offer(); } else this.next(); } return; } if (G.bossIntro > 0) return;
    const n = this.wave, cap = Math.min(6, 3 + Math.floor(n / 4)) - (G.boss && !G.boss.dead ? 2 : 0); if (this.queue.length && live.length < cap && (this.spawnT -= dt) <= 0) { this.spawnT = 0.55; const k = this.queue.shift(), s = this.spot(); G.smokeIn(k, s.x, s.z, this.opts(k, n)); }
    for (const f of live) { f.aware = true; // nobody may sulk out of reach
      const d = f.pos.distanceTo(P.pos), m = f.mark || (f.mark = { x: f.pos.x, z: f.pos.z, t: 0 }); if ((m.t += dt) > 1) { f.still = Math.hypot(f.pos.x - m.x, f.pos.z - m.z) < 0.7; m.x = f.pos.x; m.z = f.pos.z; m.t = 0; }
      const shut = d > 5 && (f.walled || f.cut || (d > 7 && f.still && f.kind !== 'archer' && G.world.def.duel)); // behind a wall, over a chasm, or run into something
      if (!f.boss && !f.held && f.body.grounded && (shut || d > (f.kind === 'archer' ? 26 : 13))) { f.lost = (f.lost || 0) + dt; if (f.lost > (shut ? 5 : 7)) { f.lost = 0; const s = this.spot(); if (!s.go) continue; f.walled = f.cut = false; FX.smoke(a_.copy(f.pos).setY(f.pos.y + 0.8), 12, '#4a4a56', 1.2, 0.6, 0.6); f.pos.set(s.x, G.world.groundAt(s.x, s.z), s.z); FX.smoke(a_.copy(f.pos).setY(f.pos.y + 0.8), 12, '#4a4a56', 1.2, 0.6, 0.6); Sound.at(f.pos, 'poof'); } } else f.lost = Math.max(0, (f.lost || 0) - dt); }
    if (!this.queue.length && !live.length) this.cleared();
  },
  cleared() {
    const P = G.player, n = this.wave, clean = !this.hurt; this.st = 'calm'; this.t = n % 10 === 0 ? 3.4 : 1.7; this.owed = n % 3 === 2; this.gain(100 + n * 25, n % 10 === 0 ? 'LEGEND SLAIN' : 'WAVE CLEARED'); if (clean) this.gain(150, 'UNTOUCHED'); if (clean && P.hp < P.maxHp) { P.hp++; this.lastHp = P.hp; Sound.heal(); FX.text(null, 'UNTOUCHED  +1 HP', '#7dffa0', 22, { y: 0.2 }); } P.ki = Math.max(P.ki, 60); Sound.gong(); G.bossDeadT = -1; if (n % 10 === 0) { G.boss = null; Music.play('field'); } this.save();
  },
  gain(v, why) { const g = Math.round(v * this.mult); this.score += g; this.pop = 1; this.tally.unshift({ s: `${why}  +${g}`, t: 1.8 }); if (this.tally.length > 5) this.tally.pop(); },
  // how he died is worth more than that he died
  onKill(f, h) {
    if (!f) return; this.kills++; let v = f.boss ? 1500 : f.kind === 'heavy' ? 180 : 100, w = f.boss ? f.name : 'KILL'; const k = h || {}; if (!h) { v += 120; w = 'RING OUT'; } else if (k.rip) { v += 110; w = 'TORN OPEN'; } else if (k.exec) { v += 150; w = 'EXECUTED'; } else if (k.thrown) { v += 130; w = 'THROWN'; } else if (k.kind === 'spikes') { v += 120; w = 'SPIKED'; } else if (k.kind === 'shot') { v += 100; w = 'RETURNED'; } else if (k.kind === 'iai') { v += 60; w = 'IAI'; } else if (k.crit) { v += 50; w = 'RIPOSTE'; } else if (k.kind === 'bled') w = 'BLED OUT'; else if (k.off === 'halves') { v += 60; w = 'SPLIT'; } else if (k.off === 'torso') { v += 50; w = 'CUT IN TWO'; } else if (k.off === 'head' || k.off === 'skull') { v += 50; w = 'BEHEADED'; }
    this.gain(v, w); const m = this.mult; this.flow++; if (this.mult > m) { FX.text(null, `FLOW ×${this.mult}`, '#ffd76a', 24, { font: 'mincho', y: -0.2, life: 0.9 }); Sound.riposte(); }
  },

  // ---------- boons ----------
  offer() {
    const P = G.player, c = BOONS.filter((b) => this.taken.filter((t) => t === b.id).length < b.n && !(b.id === 'blood' && P.maxHp < 4)).sort(() => Math.random() - 0.5).slice(0, 3); if (P.hp <= P.maxHp - 2 || c.length < 3) { if (c.length > 2) c.pop(); c.push(REST); } this.cards = c; this.sel = -1; this.vx = 0; this.at = 0; G.state = 'boon'; Input.clear(); Input.releaseAll(); $('boonCards').innerHTML = c.map((b, i) => `<button class="boon" data-act="boon" data-i="${i}"><span class="bk">${b.k}</span><b>${b.name}</b><span class="good">${b.good}</span><span class="bad">${b.bad}</span><kbd>${i + 1}</kbd></button>`).join(''); $('boonTitle').textContent = `WAVE ${this.wave} HELD`; this.ui('boon'); this.mark();
    const b = Math.ceil((this.wave + 1) / 10) * 10; if (b - this.wave <= 3) try { for (const f of warmBoss(this.bossOf(b), this.A.x, this.A.z)) f.dispose(); } catch (e) { /* it will be built when he arrives */ }
  },
  mark() { document.querySelectorAll('#boonCards .boon').forEach((e, i) => e.classList.toggle('on', i === this.sel)); },
  // while the mouse is captured, sideways movement slides between the cards
  choose(dt) {
    this.at += dt; const [dx] = Input.look(), n = this.cards.length; if (Input.locked || Input.free) { this.vx = clamp(this.vx + dx / 210, -0.5, n - 0.5); if (Math.abs(dx) > 1 || this.sel >= 0) { const s = clamp(Math.round(this.vx + (this.sel < 0 ? n >> 1 : 0)), 0, n - 1); if (this.sel < 0 && Math.abs(dx) > 1) this.vx = s; if (s !== this.sel) { this.sel = s; this.mark(); Sound.click(); } } }
    for (let i = 0; i < n; i++) if (Input.take('Digit' + (i + 1), 'Numpad' + (i + 1))) return this.pick(i); const go = Input.take('Mouse0', 'Enter', 'Space'); if (go && this.at > 0.7 && this.sel >= 0) this.pick(this.sel);
  },
  pick(i) {
    const b = this.cards && this.cards[i]; if (!b || G.state !== 'boon') return; const P = G.player, m = G.mods || (G.mods = { ...MOD }); this.cards = null; b.f(m); if (b.rest) { P.hp = P.maxHp; this.flow = 0; Sound.heal(); } else this.taken.push(b.id); P.m = Object.assign({}, m); const mx = Math.max(1, 5 + m.hp); P.maxHp = mx; P.hp = clamp(P.hp + (b.heal || 0), 1, mx); this.lastHp = P.hp; G.state = 'play'; Input.clear(); Input.releaseAll(); Input.lock(); this.ui(null); HUD.say(b.k, b.name.toUpperCase(), '#ffd76a', 1.6); Sound.bloodlust(); this.t = 1.8;
  },
  save() { if (this.score > this.best.score) { this.best.score = this.score; this.record = true; } this.best.wave = Math.max(this.best.wave, this.wave); if (this.onBest) this.onBest(); },

  // ---------- on the glass ----------
  hud(c, W, H, S, word) {
    const x = W - 26 * S, f = '"Shippori Mincho B1", serif'; word(Math.round(this.shown).toLocaleString('en-US'), x, 40 * S, 30 * (1 + 0.16 * this.pop), '#fff3da', { al: 'right', f }); word(`WAVE ${Math.max(1, this.wave)}   ·   BEST ${Math.max(this.best.score, Math.round(this.shown)).toLocaleString('en-US')}`, x, 66 * S, 12, 'rgba(255,255,255,0.75)', { al: 'right', w: 700 });
    const m = this.mult, y = 92 * S; word(`×${m}`, x, y, 21, m > 1 ? '#ffd76a' : 'rgba(255,255,255,0.6)', { al: 'right', f }); for (let i = 0; i < 4; i++) { c.fillStyle = m >= 5 || i < this.flow % 4 ? '#ffd76a' : 'rgba(255,255,255,0.2)'; c.fillRect(x - (92 - i * 12) * S, y - 2 * S, 9 * S, 4 * S); } this.tally.forEach((q, i) => { c.globalAlpha = clamp(q.t * 2, 0, 1) * (1 - i * 0.16); word(q.s, x, y + (26 + i * 19) * S, 13, '#ffe9c0', { al: 'right', w: 700 }); }); c.globalAlpha = 1;
    if (this.taken.length) this.taken.forEach((id, i) => word(BOONS.find((b) => b.id === id).k, 54 * S + i * 27 * S, H - 128 * S, 19, '#ffd76a', { f })); if (this.st === 'fight' && !(G.boss && !G.boss.dead)) { const l = G.foes.filter((q) => !q.dead).length + this.queue.length; word(l === 1 ? '1 left' : `${l} left`, W / 2, 26 * S, 13, 'rgba(255,255,255,0.72)', { w: 700 }); }
  },
  names: NAMES,
};
