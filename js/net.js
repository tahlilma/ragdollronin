// Online duels.
//  - Everyone simulates their own samurai and streams snapshots of it, 60 a second over a direct line and 30 over
//    the relay (js/link.js decides which). The relay's address is in js/config.js; ?relay=host:port overrides it.
//  - A rival is drawn as close to the present as the unevenness of their packets allows, and carried along their last
//    known path between packets. What was guessed wrong is eased away instead of snapping.
//  - The attacker judges reach (you hit what you see); the victim's own client decides whether it was guarded,
//    parried or dashed, at the moment the blow is seen to land on their screen.
import * as THREE from 'three';
import { clamp, lerp, pick, rand, damp, angDiff, yawOf, easeOut, Settings } from './util.js';
import { Link } from './link.js';
import { Gfx } from './gfx.js';
import { Figure, STYLES } from './figure.js';
import { FX, Trail } from './fx.js';
import { Sound } from './audio.js';
import { G } from './state.js';
import { PVP_MAPS } from './levels.js';
import { Ballot } from './ballot.js';

const RELAY_PORT = 8787, V3 = THREE.Vector3, PI = Math.PI, a_ = new V3(), b_ = new V3();
const TAUNTS_PVP = ['Is that all?', 'Bonk.', 'Get noodled.', 'Skill issue.', 'Honor? Never heard of it.', 'HIYAAA!', 'Come here!', 'GG', 'Nice try.', 'Again!'];
const F = { dead: 1, inv: 2, block: 4, stun: 8, broken: 16, frenzy: 32, ground: 64, ripo: 128 }, ACT = { slash: 1, charge: 2, iai: 3, kick: 4, rec: 5, thrust: 6 };
export const playerStyle = (col, fem) => { const s = fem ? STYLES.playerF : STYLES.player; return col ? Object.assign({}, s, { band: col, cord: col, sash: col }) : s; };
const r2 = (v) => Math.round(v * 100) / 100;

// How far a rival's clock is from ours along one route, and how unevenly their packets arrive on it.
class Timing {
  constructor() { this.offs = []; this.off = null; this.jitter = 10; this.last = 0; this.n = 0; }
  add(now, ts) {
    const o = now - ts; if (this.last && now - this.last > 3000) this.offs.length = 0; this.last = now; this.offs.push(o); if (this.offs.length > 100) this.offs.shift();
    const best = Math.min(...this.offs); this.off = this.off === null || Math.abs(best - this.off) > 250 ? best : this.off + (best - this.off) * (best < this.off ? 0.35 : 0.06);
    if (this.n++ % 6 === 0) { const s = this.offs.map((v) => v - best).sort((a, b) => a - b); this.jitter = s[Math.floor(s.length * 0.8)] || 0; }
  }
}

export class Remote {
  constructor(id) {
    Object.assign(this, { id, isRemote: true, snaps: [], ready: false, pos: new V3(), vel: new V3(), raw: new V3(), yaw: 0, yawV: 0, pitch: 0, r: 0.36, h: 1.75, hp: 5, fl: 0, cracks: 0, fem: false, act: 0, at: 0, rho: 0, flash: 0, rt: 0, delay: 30, away: false, ping: 0 });
    this.routes = { direct: new Timing(), relay: new Timing() }; this.route = 'relay'; this.trail = new Trail('#ffe8d8', 0.1, 26); Gfx.scene.add(this.trail.mesh);
  }
  get info() { return Net.roster.get(this.id); } get name() { const i = this.info; return i ? i.name : '???'; } get color() { const i = this.info; return i ? i.color : '#fff'; }
  get dead() { return !this.ready || !!(this.fl & F.dead); } get broken() { return !!(this.fl & F.broken); }
  dispose() { if (this.fig) this.fig.dispose(); this.fig = null; this.trail.dispose(); }
  body() { if (this.fig) return; this.fig = new Figure('player', { style: playerStyle(this.color, this.fem), gkey: (this.fem ? 'playerF' : 'player') + this.color, weapon: 'katana', wlen: this.broken ? 0.4 : 0.76 }).addTo(Gfx.scene); this.wasBroken = this.broken; }
  push(s, route) {
    const now = performance.now(), T = this.routes[route]; T.add(now, s.ts); if (s.pg) this.ping = s.pg;
    if (route === 'direct') this.route = 'direct'; else if (this.route === 'direct') { if (now - this.routes.direct.last < 400) return; this.route = 'relay'; } // the relay only counts once the direct line has gone quiet
    const S = this.snaps, l = S[S.length - 1]; if (l) { if (l.ts - s.ts > 4000) S.length = 0; else if (s.ts <= l.ts) return; } S.push(s); if (S.length > 40) S.shift();
  }
  // where, facing which way, at the moment `rt` on the rival's own clock
  sample(rt) {
    const S = this.snaps; while (S.length > 2 && S[1].ts <= rt) S.shift(); const a = S[0], b = S[1] || a, l = S[S.length - 1];
    if (b !== a && rt < b.ts) {
      const k = clamp((rt - a.ts) / (b.ts - a.ts), 0, 1); if (Math.abs(a.p[0] - b.p[0]) + Math.abs(a.p[2] - b.p[2]) > 7) { this.raw.fromArray(b.p); this.vel.fromArray(b.v); this.rawYaw = b.yw; this.yawV = 0; return b; }
      this.raw.set(lerp(a.p[0], b.p[0], k), lerp(a.p[1], b.p[1], k), lerp(a.p[2], b.p[2], k)); this.vel.set(lerp(a.v[0], b.v[0], k), lerp(a.v[1], b.v[1], k), lerp(a.v[2], b.v[2], k)); this.rawYaw = a.yw + angDiff(a.yw, b.yw) * k; this.yawV = clamp(angDiff(a.yw, b.yw) / Math.max(0.008, (b.ts - a.ts) / 1000), -14, 14); this.rawPitch = lerp(a.pt, b.pt, k); return a.n === b.n || k > 0.5 ? b : a;
    }
    const late = clamp(rt - l.ts, 0, 140) / 1000, live = !(l.fl & F.dead), q = S.length > 1 ? S[S.length - 2] : null; // nothing newer yet: carry on along the last known path
    this.vel.fromArray(l.v); this.raw.set(l.p[0] + (live ? l.v[0] * late : 0), l.p[1] + (live && !(l.fl & F.ground) ? l.v[1] * late - 10.5 * late * late : 0), l.p[2] + (live ? l.v[2] * late : 0));
    this.yawV = q && l.ts - q.ts < 120 ? clamp(angDiff(q.yw, l.yw) / Math.max(0.008, (l.ts - q.ts) / 1000), -14, 14) : 0; this.rawYaw = l.yw + this.yawV * Math.min(late, 0.04); this.rawPitch = l.pt; return l;
  }
  update(now, dt) {
    const S = this.snaps; if (!S.length || !G.world) return; if (this.flash > 0) this.flash -= dt; const T = this.routes[this.route]; if (T.off === null) return;
    const want = clamp(T.jitter + 3, 5, 60); this.delay += (want - this.delay) * damp(want > this.delay ? 12 : 1.5, dt); const rt = this.rt = now - T.off - this.delay, c = this.sample(rt); this.away = now - T.last > 2500;
    if (!this.ready || this.pos.distanceToSquared(this.raw) > 9) { this.pos.copy(this.raw); this.yaw = this.rawYaw; } else { const k = damp(26, dt); this.pos.addScaledVector(this.vel, dt).lerp(this.raw, k); this.yaw += this.yawV * dt; this.yaw += angDiff(this.yaw, this.rawYaw) * damp(34, dt); } this.pitch = this.rawPitch || 0;
    const was = this.fl; if (!!c.bd !== this.fem) { this.fem = !!c.bd; if (this.fig) this.fig.dispose(); this.fig = null; } this.hp = c.hp; this.fl = c.fl; this.cracks = c.bk || 0; this.fin = c.fi; const n = c.n | 0; if (n !== this.n) { this.n = n; if (c.ak === 1 || c.ak === 6) Sound.at(this.pos, 'air', 0.9); else if (c.ak === 3) Sound.at(this.pos, 'iai', 0.8); else if (c.ak === 2) Sound.at(this.pos, 'sheathe'); } this.act = c.ak | 0; this.at = (c.at || 0) + clamp(rt - c.ts, -60, 140) / 1000; this.rho = c.ar || 0; const ic = c.ic || 0; if (ic >= 1 && this.ic < 1) { Sound.at(this.pos, 'charged'); FX.glint(a_.set(this.pos.x, this.pos.y + 1, this.pos.z), '#ffe08a', 1.2); } this.ic = ic; this.ready = true;
    if (this.fl & F.dead) { if (!(was & F.dead) || this.fig) this.fall(c); return; } this.body(); if (this.broken !== this.wasBroken) { this.wasBroken = this.broken; this.fig.setWeapon('katana', this.broken ? 0.4 : 0.76); } this.pose(dt);
  }
  fall(c) { if (!this.fig) return; const v = this.vel.clone().multiplyScalar(0.6); v.y = Math.max(v.y, 2.5); const rag = this.fig.ragdoll(v, 1.2), p = a_.set(this.pos.x, this.pos.y + 1.2, this.pos.z).clone(), cut = c.cm && rag.sever(c.cm, new V3(rand(-2, 2), rand(3, 5), rand(-2, 2))); if (cut) rag.dismember(Math.floor(rand(1, 4)), v); FX.blood(p, cut ? 74 : 44, new V3(rand(-1, 1), 0.6, rand(-1, 1)), 6.5); if (cut) FX.gibs(p, c.cm === 'waist' ? 22 : 10, null, 3.2, 0.04, c.cm === 'waist' ? 'torso' : ''); else if (rag.by.chest) rag.wound(rag.by.chest, new V3(0.03, 0.24, -0.1), new V3(0, 0.5, -1), 0.9, 4.5); rag.twitch = 2; G.corpses.push({ fig: this.fig, rag, t: 0, s: 1 }); this.fig = null; Sound.at(p, cut ? (c.cm === 'waist' ? 'bisect' : 'sever') : 'flesh', cut ? 1 : 3); if (c.cm === 'head' && cut) Sound.at(p, 'gurgle', 0.8); else Sound.voice(this, cut ? 'agony' : 'dying', p, { vol: 0.95, rev: 0.12 }); }
  pose(dt) {
    const f = this.fig, t = this.at; f.pos.copy(this.pos); f.yaw = this.yaw; f.offHand = null; const o = { vx: this.vel.x, vz: this.vel.z, crouch: 0.12, twist: -0.2, headPitch: this.pitch, wr: 24, air: !(this.fl & F.ground) }; let live = false;
    if (this.act === ACT.slash) { const w = this.fin ? 0.095 : 0.066, act = this.fin ? 0.12 : 0.105, u = (t - w) / act; if (u < 0) { f.aimCut(this.rho, -1.85, 0.38); o.wr = 40; } else { f.aimCut(this.rho, lerp(-1.5, 1.3, easeOut(clamp(u, 0, 1))), 0.46); if (u < 1.2) { f.snapWeapon(); live = true; } } o.twist = Math.cos(this.rho) * -lerp(-0.5, 0.5, clamp(u, 0, 1)); o.lean = 0.2; }
    else if (this.act === ACT.thrust) { const u = clamp((t - 0.13) / 0.1, 0, 1); if (t < 0.13) { f.aimAt([0.2, -0.16, -0.12], [-0.1, 0.02, 1], [0, -1, 0]); o.wr = 40; } else { f.aimAt([0.06, -0.12, lerp(-0.05, 0.52, easeOut(u))], [0, 0.02, 1], [0, -1, 0]); o.wr = 90; live = u < 1; } o.twist = lerp(-0.6, 0.35, u); o.lean = 0.2 * u; }
    else if (this.act === ACT.iai) { f.aimCut(0.1, lerp(-1.6, 1.35, clamp(t / 0.09, 0, 1)), 0.5); f.snapWeapon(); live = true; o.lean = 0.45; o.crouch = 0.4; } else if (this.act === ACT.rec) { f.aimCut(0.1, 1.35, 0.5); o.crouch = 0.35; } else if (this.act === ACT.charge) { f.aimAt([-0.16, -0.42, 0.16], [-0.3, -0.3, -0.9], [0, 0.9, -0.3]); o.crouch = 0.5; }
    else if (this.fl & F.stun) { f.aimAt([0.28, -0.42, 0.2], [0.35, -0.62, 0.65], [0, -0.7, -0.6]); o.crouch = 0.4; o.lean = 0.2; } else if (this.fl & F.block) f.aimAt([0.16, -0.05, 0.42], [-0.9, 0.42, 0.1], [0.2, 0.6, 0.7]); else f.aimAt([0.08, -0.28, 0.3], [-0.12, 0.75, 0.55], [0.1, -0.5, 0.8]); if (this.act === ACT.kick) o.kick = Math.sin(clamp(t / 0.34, 0, 1) * PI);
    f.update(dt, o); if (this.flash > 0) f.flash(1, 0.9, 0.85, 0.5); else if (this.fl & F.inv) f.flash(0.7, 0.9, 1, 0.25); else if (this.ic >= 1) f.flash(1, 0.8, 0.35, 0.3); else if (this.fl & F.frenzy) f.flash(1, 0.1, 0.05, 0.25); else f.flash(1, 1, 1, 0); if (live) { f.blade(a_, b_); a_.lerp(b_, 0.25); this.trail.push(a_, b_); } this.trail.update(dt);
  }
  frontal(from) { return Math.abs(angDiff(this.yaw, yawOf(from.x - this.pos.x, from.z - this.pos.z))) < 1.25; }
  takeCut(h) {
    if (this.dead || this.away || this.fl & F.inv) return 'miss'; const g = (this.fl & F.block) && this.frontal(h.from.pos); Net.tell({ t: 'hit', to: this.id, dmg: clamp(h.dmg, 1, 4), kx: Math.round(h.rho * 200), ky: h.kind === 'iai' ? 1 : h.crit ? 2 : 0, x: r2(h.p.x), y: r2(h.p.y) });
    if (g) { FX.spark(h.p, 16, a_.copy(h.away).negate(), 0.9, 6); FX.light(h.p, 8, '#ffc890', 0.13); Sound.at(this.pos, 'block', 1); return 'guard'; } this.flash = 0.12; if (this.fig) this.fig.wound(h.p, h.dir, 0.1 + h.dmg * 0.03, 0.05 + h.dmg * 0.03); Sound.voice(this, 'pain', h.p, { vol: 0.75 }); FX.blood(h.p, 18 + h.dmg * 13, a_.copy(h.dir).addScaledVector(h.away, 0.4).clone(), 4 + h.dmg); FX.spark(h.p, 5, h.dir, 0.7, 6, '#ffd9b0'); Sound.at(this.pos, 'flesh', h.dmg); return 'hit';
  }
  takeKick(d) { if (this.dead || this.away || this.fl & F.inv) return; Net.tell({ t: 'kick', to: this.id, kx: Math.round((yawOf(d.x, d.z) / PI) * 800), ky: -360 }); }
}

const PUBLIC = /^public(?:-(\d+))?$/; // no code given: strangers. When one of these rooms is full, the next is opened
const RETRY = [250, 900, 2000, 3500]; // after the relay drops out of a duel
export const Net = {
  link: null, id: 0, connected: false, remotes: new Map(), roster: new Map(), map: 0, target: 10, over: null, feed: [], sendT: 0, name: '', color: '', room: 'public', last: null, onWelcome: null, onFail: null, due: [], tries: 0, again: 0, key: '',
  get ping() { return this.link ? this.link.ping : 0; },
  onlineRelay() { return new URLSearchParams(location.search).get('relay') || (window.RR_CONFIG && window.RR_CONFIG.relay) || ''; }, isOnline() { return !!this.onlineRelay(); }, available() { return this.isOnline() || /^https?:/.test(location.protocol); },
  relayBase() { let r = this.onlineRelay() || `ws://${location.hostname || 'localhost'}:${RELAY_PORT}`; if (!/^wss?:\/\//.test(r)) r = r.replace(/^https?:\/\//, ''); if (!/^wss?:\/\//.test(r)) r = (location.protocol === 'https:' ? 'wss://' : 'ws://') + r; return r.replace(/\/+$/, ''); },
  relayHttp() { return this.relayBase().replace(/^ws/, 'http'); },
  // the 3D game keeps its rooms apart from the old side-scroller's, whose messages mean something else
  code(room) { return ('3d-' + room).slice(0, 24); },
  connect(name, room, onWelcome, onFail) {
    this.disconnect(); Object.assign(this, { name, room: room || 'public', onWelcome, onFail, tries: 0, key: Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('') }); this.dial();
  },
  // a direct line gives your IP address to the other player, so by default only rooms you share a code for get one
  wantsDirect() { return Settings.direct === 'always' || (Settings.direct === 'friends' && !PUBLIC.test(this.room)); },
  dial() {
    const L = this.link = new Link({
      url: `${this.relayBase()}/ws?room=${encodeURIComponent(this.code(this.room))}`, direct: this.wantsDirect(), hello: () => ({ name: this.name, key: this.key, maps: PVP_MAPS.length }),
      onOpen: (m) => { if (this.link === L) this.welcome(m); }, onMsg: (m, direct) => { if (this.link === L) this.onMsg(m, direct); },
      onSnap: (id, s, route) => { if (this.link !== L || id === this.id || !this.roster.has(id)) return; let r = this.remotes.get(id); if (!r) { r = new Remote(id); this.remotes.set(id, r); } r.push(s, route); },
      onDown: (was) => { if (this.link !== L) return; if (was || this.tries) this.lost(); else { this.disconnect(); if (this.onFail) this.onFail(this.isOnline() ? 'Could not reach the online duel server. Try again in a moment.' : 'Could not reach the duel relay. Start it with "npm start".'); } },
    });
  },
  // the relay went away in the middle of a duel: keep trying for a few seconds before giving up. Direct lines stay up meanwhile
  lost() { this.connected = false; if (this.tries >= RETRY.length) { this.disconnect(); G.onNetLost(); return; } clearTimeout(this.again); this.again = setTimeout(() => { if (this.link) this.link.dial(); }, RETRY[this.tries++]); },
  welcome(m) {
    const back = this.tries > 0; if (back && m.id !== this.id) for (const id of [...this.remotes.keys()]) this.drop(id); this.tries = 0; this.id = m.id; this.color = m.color; this.target = m.target || 10; this.setRoster(m.roster); this.connected = true; Ballot.close(); this.over = m.over ? this.ended(m) : null; const moved = (m.map | 0) !== this.map; this.map = m.map | 0;
    if (!back) { if (this.onWelcome) this.onWelcome(m); } else { this.say('Back in the duel', '#9fe8ff'); if (moved) G.newMatch(this.map); }
  },
  // the round is won: how long until the next one, and the maps to choose from (a relay from before voting names none)
  ended(m) { const v = m.vote, o = { winner: m.winner | 0, t: v ? v.ms / 1000 : 8 }; if (v && Array.isArray(v.opts)) { o.opts = v.opts.filter((i) => PVP_MAPS[i]); o.by = new Map(v.by); if (o.opts.length === v.opts.length) Ballot.open(o); } return o; },
  vote(i) { const o = this.over; if (!o || !o.opts || o.opts[i] === undefined || o.by.get(this.id) === i) return; o.by.set(this.id, i); this.send({ t: 'vote', i }); Sound.click(); Ballot.draw(o); },
  disconnect() { clearTimeout(this.again); const l = this.link; this.link = null; this.reset(); if (l) l.close(); },
  reset() { this.connected = false; this.id = 0; this.tries = 0; for (const r of this.remotes.values()) r.dispose(); this.remotes.clear(); this.roster.clear(); this.over = null; Ballot.close(); this.feed = []; this.last = null; this.due = []; },
  send(o) { if (this.link) this.link.send(o); },
  // news that must arrive: a blow, a kick, a parry. ts lets the other side time it to the swing it belongs to
  tell(m) { if (this.link) this.link.tell({ ...m, ts: Math.round(performance.now() * 10) / 10 }, this.rivals()); },
  rivals() { const l = []; for (const id of this.roster.keys()) if (id !== this.id) l.push(id); return l; },
  isDirect(id) { return !!(this.link && this.link.line(id)); },
  // what a swing takes to get there and back
  pingTo(id) { const l = this.link && this.link.line(id), r = this.remotes.get(id); return l && l.rtt ? Math.round(l.rtt) : r && r.ping ? this.ping + r.ping : 0; },
  drop(id) { const r = this.remotes.get(id); if (r) r.dispose(); this.remotes.delete(id); },
  setRoster(l) { this.roster.clear(); for (const r of l || []) this.roster.set(r.id, r); for (const id of [...this.remotes.keys()]) if (!this.roster.has(id)) this.drop(id); },
  nameOf(id) { const r = this.roster.get(id); return r ? r.name : id === this.id ? this.name : '???'; },
  say(text, col) { this.feed.push({ text, col, t: 6 }); if (this.feed.length > 5) this.feed.shift(); },
  onMsg(m, direct) {
    void direct; switch (m.t) {
      case 'full': { const n = PUBLIC.exec(this.room), k = n ? +n[1] || 1 : 99; if (k < 25) { const l = this.link; this.link = null; if (l) l.close(); this.room = `public-${k + 1}`; this.dial(); break; } if (this.tries) { this.disconnect(); G.onNetLost(); break; } /* the place was given away while the line was down */ const f = this.onFail; this.disconnect(); if (f) f('That duel room is full (8 samurai at most). Try another room code.'); break; }
      case 'join': this.setRoster(m.roster); this.say(`${this.nameOf(m.id)} entered the duel`, '#9fe8ff'); Sound.shing(); break;
      case 'leave': this.say(`${this.nameOf(m.id)} left`, '#aaaaaa'); this.drop(m.id); this.setRoster(m.roster); break;
      case 'hit': case 'kick': { // land it when the swing is seen to land
        const r = this.remotes.get(m.from), now = performance.now(); if (G.mode !== 'pvp' || !r || !(m.dmg === undefined || Number.isFinite(m.dmg))) break; r.hits = (r.hits || []).filter((t) => now - t < 1000); if (r.hits.length >= 14) break; r.hits.push(now);
        this.due.push({ at: now + r.delay * 0.9, by: now + 120, ts: Number.isFinite(m.ts) ? m.ts : 0, r, m }); break; }
      case 'ouch': { const r = this.remotes.get(m.id); if (r && r.ready && m.by !== this.id) { FX.blood(a_.set(r.pos.x, r.pos.y + 1.2, r.pos.z), 16 + (m.dmg | 0) * 8, new V3(rand(-1, 1), 0.5, rand(-1, 1)), 4); Sound.at(r.pos, 'flesh', m.dmg | 0); } else if (r && r.ready && m.dmg >= 3) FX.text(a_.set(r.pos.x, r.pos.y + 1.9, r.pos.z), 'CRITICAL', '#ffe14a', 22); break; }
      case 'parry': { const r = this.remotes.get(m.from); if (G.mode !== 'pvp' || !G.player || !r) break; const p = new V3((G.player.pos.x + r.pos.x) / 2, r.pos.y + 1.35, (G.player.pos.z + r.pos.z) / 2); if (m.to === this.id) G.player.getParried(p, !!m.pf); else { p.set(r.pos.x, r.pos.y + 1.3, r.pos.z); FX.parryBurst(p, 0.6); Sound.at(p, 'clang', 0.8); } break; }
      case 'kill': this.setRoster(m.roster); this.onKill(m); break;
      case 'over': this.setRoster(m.roster); this.over = this.ended(m); Sound.gong(); break;
      case 'votes': if (this.over && this.over.by && m.vote) { this.over.by = new Map(m.vote.by); this.over.t = m.vote.ms / 1000; Ballot.draw(this.over); } break;
      case 'match': this.setRoster(m.roster); this.over = null; Ballot.close(); this.map = m.map | 0; if (G.mode === 'pvp') G.newMatch(this.map); break;
      case 'say': { const r = this.remotes.get(m.id); if (r && r.ready && !r.dead) FX.text(a_.set(r.pos.x, r.pos.y + 2.2, r.pos.z), TAUNTS_PVP[(m.i | 0) % TAUNTS_PVP.length], '#fff', 15, { bubble: true, life: 1.8, vy: 0.1 }); break; }
    }
  },
  onKill(m) {
    const v = this.nameOf(m.victim), k = m.killer ? this.nameOf(m.killer) : null, col = m.killer === this.id ? '#ffe14a' : m.victim === this.id ? '#ff8080' : '#fff'; if (k) this.say(m.cause === 'fall' || m.cause === 'lava' ? `${k}  drove  ${v}  over the edge` : `${k}  ⚔  ${v}`, col); else this.say(`${v} ${m.cause === 'spikes' ? 'found the spikes' : 'fell into the abyss'}`, col);
    if (m.killer === this.id && G.player && !G.player.dead) { G.player.onKill(); FX.text(null, m.cause === 'fall' || m.cause === 'lava' ? 'RING OUT' : pick(['KILL', 'SLAIN', 'IPPON']), '#ffe14a', 34, { font: 'mincho', y: 0.16 }); Sound.shing(); } if (m.victim === this.id) { G.killedBy = k; G.killedHow = m.cause; }
  },
  land(m) { // a rival's blow arrives
    const P = G.player, r = this.remotes.get(m.from); if (!P || P.dead || !r) return; if (m.t === 'kick') { const y = clamp(+m.kx || 0, -800, 800) / 800 * PI, p = a_.set(P.pos.x, P.pos.y + 1, P.pos.z).clone(); if (P.shove(-Math.sin(y) * 10, 3.4, -Math.cos(y) * 10, { name: r.name, id: r.id })) FX.smoke(p, 4, '#cfc8bc', 0.4, 0.4, 0.4); return; }
    const iai = m.ky === 1, dmg = clamp(m.dmg | 0, 1, 4), res = P.receive({ remote: r.id, id: r.id, x: r.pos.x, z: r.pos.z, dmg, name: r.name, heavy: iai, kb: 4 + dmg }); if (res === 'hit') this.tell({ t: 'ouch', by: r.id, dmg, x: r2(P.pos.x), y: r2(P.pos.y) });
  },
  update(dt) { const now = performance.now(); for (const r of this.remotes.values()) r.update(now, dt); if (this.due.length) { const d = this.due; this.due = []; for (const q of d) if (now >= q.by || (q.ts ? q.r.rt >= q.ts - 4 : now >= q.at)) this.land(q.m); else this.due.push(q); } for (const f of this.feed) f.t -= dt; this.feed = this.feed.filter((f) => f.t > 0); if (this.over && this.over.t > 0) { this.over.t -= dt; Ballot.tick(this.over); } },
  tick(p) {
    if (!this.link || !this.id && !this.tries || !p) return; const now = performance.now(), A = p.act, ak = A ? ACT[A.k] || 0 : 0; if (A !== this.lastA) { this.lastA = A; if (A) this.seq = ((this.seq || 0) + 1) & 65535; }
    const fl = (p.dead ? F.dead : 0) | (p.invuln > 0 || p.dashI > 0 ? F.inv : 0) | (p.blocking ? F.block : 0) | (p.stun > 0 || p.down > 0 ? F.stun : 0) | (p.broken ? F.broken : 0) | (p.frenzyT > 0 ? F.frenzy : 0) | (p.body.grounded ? F.ground : 0) | (p.riposte > 0 ? F.ripo : 0), L = this.last, still = L && !A && Math.abs(p.pos.x - L.p[0]) + Math.abs(p.pos.y - L.p[1]) + Math.abs(p.pos.z - L.p[2]) < 0.03 && Math.abs(p.yaw - L.yw) < 0.01 && fl === L.fl && p.hp === L.hp, urgent = L && (L.fl !== fl || L.n !== (this.seq || 0) || L.hp !== p.hp);
    const ids = this.rivals(); if (!ids.length) return; const since = now - this.sendT, gap = still ? 100 : urgent ? 4 : clamp(ids.length * 5.5, 14, 33); if (since < gap) return; this.sendT = now;
    const s = { ts: Math.round(now * 10) / 10, p: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)], v: [r2(p.vel.x), r2(p.vel.y), r2(p.vel.z)], yw: Math.round(p.yaw * 1000) / 1000, pt: r2(p.pitch), hp: Math.max(0, p.hp), fl, ak, n: this.seq || 0, pg: this.ping }; if (A) { s.at = Math.round(A.t * 1000) / 1000; if (A.k === 'slash') { s.ar = r2(A.rho); if (A.fin) s.fi = 1; } if (A.k === 'charge') s.ic = r2(A.c); } if (p.fem) s.bd = 1; if (p.cracks) s.bk = p.cracks; if (p.dead && p.severed) s.cm = p.severed; this.last = s;
    const due = urgent || now - (this.relayT || 0) >= (still ? 120 : 31); if (this.link.snap(s, ids, due) && due) this.relayT = now;
  },
  taunt() { const now = performance.now(); if (!this.connected || !G.player || G.player.dead || now - (this.tauntAt || -9999) < 900) return; this.tauntAt = now; const i = Math.floor(Math.random() * TAUNTS_PVP.length); this.tell({ t: 'say', i }); G.player.tauntT = 0.9; FX.text(null, TAUNTS_PVP[i], '#fff', 16, { bubble: true, life: 1.4, y: 0.2 }); },
  // scores, feed and countdowns, drawn by the HUD
  hud(c, W, H, S, word, dt) {
    void dt; if (G.mode !== 'pvp') return; const L = [...this.roster.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths), x = W - 24 * S, tint = (ms) => (ms < 60 ? '#7dffa0' : ms < 130 ? '#ffe14a' : '#ff7a7a'); let y = 26 * S;
    word(`${this.isOnline() ? 'ONLINE' : 'LAN'} DUEL · ${this.room.toUpperCase()} · FIRST TO ${this.target}`, x, y, 12, 'rgba(255,255,255,0.75)', { al: 'right', w: 700 }); y += 22 * S;
    for (const r of L) {
      const me = r.id === this.id, ms = me ? 0 : this.pingTo(r.id), line = !me && this.isDirect(r.id), q = this.remotes.get(r.id); c.fillStyle = me ? 'rgba(255,255,255,0.18)' : 'rgba(6,8,14,0.5)'; c.fillRect(W - 276 * S, y - 11 * S, 256 * S, 22 * S); c.fillStyle = r.color; c.fillRect(W - 276 * S, y - 11 * S, 4 * S, 22 * S); word(r.name, W - 264 * S, y + S, 13.5, '#fff', { al: 'left', w: me ? 800 : 600, o: 0 });
      if (q && q.away) word('away', x - 58 * S, y + S, 11, 'rgba(255,255,255,0.6)', { al: 'right', w: 700, o: 0 }); else if (ms) word(`${line ? '⇄ ' : ''}${ms} ms`, x - 58 * S, y + S, 11, tint(ms), { al: 'right', w: 700, o: 0 }); word(`${r.kills} / ${r.deaths}`, x - 6 * S, y + S, 13.5, '#fff', { al: 'right', w: 700, o: 0 }); y += 25 * S;
    }
    if (this.tries) { word('Connection lost. Reconnecting…', x, y + 6 * S, 13, '#ff9a80', { al: 'right', w: 700 }); y += 22 * S; } y += 8 * S; for (const f of this.feed) { c.globalAlpha = Math.min(1, f.t); word(f.text, x, y, 13.5, f.col, { al: 'right', w: 700 }); y += 20 * S; } c.globalAlpha = 1;
    const P = G.player; if (P.dead && !(this.over && this.over.opts)) { word(!G.killedBy ? 'DEFEATED' : G.killedHow === 'fall' || G.killedHow === 'lava' ? `${G.killedBy.toUpperCase()} TAKES THE KILL` : `SLAIN BY ${G.killedBy.toUpperCase()}`, W / 2, H * 0.42, 40, '#ff6a5a', { f: '"Shippori Mincho B1", serif', ls: 4 }); word(`Back in ${Math.max(1, Math.ceil(2.6 - P.deadT))}`, W / 2, H * 0.42 + 44 * S, 16, '#fff'); }
    if (this.over) { const w = this.roster.get(this.over.winner); word(w ? `${w.name.toUpperCase()} WINS THE DUEL` : 'DUEL OVER', W / 2, H * 0.24, 46, w ? w.color : '#fff', { f: '"Shippori Mincho B1", serif', ls: 4 }); if (!this.over.opts) word(`Next duel in ${Math.max(1, Math.ceil(this.over.t))}`, W / 2, H * 0.24 + 46 * S, 16, '#fff'); } else if (L.length < 2) word('Waiting for a rival. Share the room code.', W / 2, H * 0.34, 16, 'rgba(255,255,255,0.8)');
  },
};
