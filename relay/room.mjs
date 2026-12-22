// Duel room logic shared by the local Node relay (server.js) and the Cloudflare Durable Object (worker.mjs).
// A connection only needs { send(string), close() }.
export const MAX_PLAYERS = 8;
export const KILLS_TO_WIN = 10;
const COLORS = ['#e5323d', '#3d8bff', '#3ddc84', '#ffb02e', '#c44dff', '#ff6ac1', '#2ee6d6', '#f2f2f2'];
const MAX_SIZE = 16 * 1024; // the longest honest message is a WebRTC introduction, a few KB
const SILENT = 20000;       // ms without a word (clients ping every second) before a connection is given up
const GRACE = 6000;         // ms a dropped player's place is kept for them
// messages a second each player may send, and how many may come at once
const RATES = { all: [130, 260], hit: [14, 20], kick: [6, 10], parry: [10, 14], ouch: [8, 12], say: [1.4, 3], died: [0.7, 3], sig: [25, 160] };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const within = (v, a, b) => Math.max(a, Math.min(b, num(v)));

export class DuelRoom {
  constructor(name = 'public', log = () => {}, now = Date.now) {
    this.name = name; this.log = log; this.now = now;
    this.players = new Map();
    this.nextId = 1; this.mapIdx = Math.floor(Math.random() * 5); this.matchOver = false; this.swept = 0;
  }
  get size() { return this.players.size; }
  roster() { return [...this.players.values()].map(({ id, name, color, kills, deaths }) => ({ id, name, color, kills, deaths })); }
  sendTo(p, obj) { if (p.conn) try { p.conn.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); } catch (e) { /* socket gone */ } }
  broadcast(obj, exceptId = 0) {
    const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
    for (const p of this.players.values()) if (p.id !== exceptId) this.sendTo(p, s);
  }

  connect(conn) { return { id: 0, conn, name: '', color: '', kills: 0, deaths: 0, key: '', gone: false, buckets: {}, heard: this.now(), leaving: null }; }

  // a leaky bucket per kind of message: a flood is dropped, never passed on
  allowed(p, kind) {
    const r = RATES[kind]; if (!r) return true;
    const t = this.now(), b = p.buckets[kind] || (p.buckets[kind] = { n: r[1], t });
    b.n = Math.min(r[1], b.n + ((t - b.t) / 1000) * r[0]); b.t = t;
    if (b.n < 1) return false;
    b.n--; return true;
  }
  // connections that died without saying so
  sweep() {
    const t = this.now(); if (t - this.swept < 5000) return; this.swept = t;
    for (const p of [...this.players.values()]) if (p.conn && t - p.heard > SILENT) { const c = p.conn; this.leave(p, true); try { c.close(); } catch (e) { /* closed */ } }
  }

  message(p, raw) {
    if (p.gone || typeof raw !== 'string' || raw.length > MAX_SIZE) return;
    p.heard = this.now();
    if (!this.allowed(p, 'all')) return;
    this.sweep();
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    if (m.t === 'ping') { this.sendTo(p, { t: 'pong', c: num(m.c) }); return; }
    if (!p.id) { if (m.t === 'hello') this.hello(p, m); return; }
    if (!this.allowed(p, m.t)) return;
    const e = num(m.e) || undefined, ts = num(m.ts) || undefined; // e: the sender's own number for this event; ts: when, on their clock
    switch (m.t) {
      case 's': { // movement snapshot -> everyone else. The id goes last, so it wins over any the sender put in
        if (raw.length > 6000) return;
        const s = raw.trim(); this.broadcast(`${s.slice(0, -1)},"id":${p.id}}`, p.id); break;
      }
      case 'sig': { // an introduction for a direct line, for one player only
        const q = this.players.get(m.to | 0); if (q && q !== p && m.d && typeof m.d === 'object') this.sendTo(q, { t: 'sig', from: p.id, d: m.d }); break;
      }
      case 'hit': { // the attacker says it cut someone; only the victim's client decides if it lands
        const q = this.players.get(m.to | 0); if (q && q !== p) this.sendTo(q, { t: 'hit', from: p.id, dmg: within(m.dmg | 0, 1, 4), kx: num(m.kx), ky: num(m.ky), x: num(m.x), y: num(m.y), e, ts }); break;
      }
      case 'kick': { // a shove (no damage); the victim's client applies it
        const q = this.players.get(m.to | 0); if (q && q !== p) this.sendTo(q, { t: 'kick', from: p.id, kx: within(m.kx, -800, 800), ky: within(m.ky, -600, 0), e, ts }); break;
      }
      case 'ouch': this.broadcast({ t: 'ouch', id: p.id, by: m.by | 0, dmg: within(m.dmg | 0, 0, 9), x: num(m.x), y: num(m.y), e }, p.id); break;
      case 'parry': this.broadcast({ t: 'parry', from: p.id, to: m.to | 0, x: num(m.x), y: num(m.y), pf: m.pf ? 1 : 0, e }, p.id); break;
      case 'say': this.broadcast({ t: 'say', id: p.id, i: m.i | 0, e }, p.id); break;
      case 'died': this.died(p, m); break;
      case 'bye': this.leave(p, true); break;
    }
  }

  hello(p, m) {
    const key = typeof m.key === 'string' && /^[a-f0-9]{16,64}$/.test(m.key) ? m.key : '';
    const old = key && [...this.players.values()].find((q) => q.key === key);
    if (old) { // the same player, back after a dropped connection: same id, same score, and nobody else need notice
      clearTimeout(old.leaving); old.leaving = null; const was = old.conn;
      Object.assign(p, { id: old.id, name: old.name, color: old.color, kills: old.kills, deaths: old.deaths, key }); old.gone = true; old.conn = null; this.players.set(p.id, p);
      if (was) try { was.close(); } catch (e) { /* closed */ }
      this.welcome(p); this.log(`[${this.name}] ${p.name} is back`); return;
    }
    if (this.players.size >= MAX_PLAYERS) { this.sendTo(p, { t: 'full' }); p.gone = true; try { p.conn.close(); } catch (e) { /* closed */ } return; }
    p.id = this.nextId++; p.key = key;
    p.name = String(m.name || '').replace(/[^\p{L}\p{N} _\-.!?']/gu, '').trim().slice(0, 16) || 'Ronin ' + p.id;
    const used = new Set([...this.players.values()].map((q) => q.color));
    p.color = COLORS.find((c) => !used.has(c)) || COLORS[p.id % COLORS.length];
    this.players.set(p.id, p);
    this.welcome(p);
    this.broadcast({ t: 'join', id: p.id, roster: this.roster() }, p.id);
    this.log(`[${this.name}] ${p.name} joined (${this.players.size} in the duel)`);
  }
  welcome(p) { this.sendTo(p, { t: 'welcome', v: 4, sig: 1, id: p.id, color: p.color, map: this.mapIdx, roster: this.roster(), target: KILLS_TO_WIN, over: this.matchOver, room: this.name }); }

  // the socket closed. Without a goodbye it may only be a hiccup, so the place is kept for a moment
  leave(p, now = false) {
    if (p.gone) return;
    if (!p.id || this.players.get(p.id) !== p) { p.gone = true; return; }
    if (!now && p.key) { p.conn = null; if (!p.leaving) p.leaving = setTimeout(() => this.leave(p, true), GRACE); return; }
    clearTimeout(p.leaving); p.gone = true;
    this.players.delete(p.id);
    this.broadcast({ t: 'leave', id: p.id, roster: this.roster() });
    this.log(`[${this.name}] ${p.name} left (${this.players.size} in the duel)`);
    if (!this.players.size && this.onEmpty) this.onEmpty();
  }

  died(p, m) {
    p.deaths++;
    const k = this.players.get(m.killer | 0);
    const killer = k && k !== p ? k : null;
    if (killer && !this.matchOver) killer.kills++;
    this.broadcast({ t: 'kill', victim: p.id, killer: killer ? killer.id : 0, cause: String(m.cause || '').slice(0, 40), roster: this.roster() });
    if (killer && !this.matchOver && killer.kills >= KILLS_TO_WIN) {
      this.matchOver = true;
      this.broadcast({ t: 'over', winner: killer.id, roster: this.roster() });
      this.log(`[${this.name}] ${killer.name} wins the duel`);
      setTimeout(() => this.newMatch(), 8000);
    }
  }
  newMatch() {
    this.matchOver = false; this.mapIdx++;
    for (const q of this.players.values()) { q.kills = 0; q.deaths = 0; }
    this.broadcast({ t: 'match', map: this.mapIdx, roster: this.roster() });
  }
}

export const roomName = (s) => (String(s || 'public').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24)) || 'public';
