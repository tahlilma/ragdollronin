// How duel messages travel.
//  - Relay: every player keeps one WebSocket to the room's relay. It introduces players, keeps names, scores and
//    the map, and carries everything else whenever a direct line is missing.
//  - Direct: one WebRTC connection per rival. Packets go straight from browser to browser over UDP, so nothing
//    makes a detour and a lost packet never holds up the ones behind it.
// Direct lines show each player's IP address to the other, so who gets one is up to Settings.direct.

const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const FRESH = 450;      // ms without a packet before a direct line counts as down
const OPEN_TIME = 9000; // ms a line may take to open
const CUTS = ['', 'head', 'armR', 'armL', 'waist', 'legR', 'legL', 'chest'];

const finite = (...v) => v.every(Number.isFinite);
const wrap = (a) => { const t = Math.PI * 2; a %= t; return a > Math.PI ? a - t : a < -Math.PI ? a + t : a; };
const i16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
const median = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];

// ---------- snapshots: 49 bytes instead of about 190 ----------
const SIZE = 49;
export function encode(s) {
  const b = new ArrayBuffer(SIZE), d = new DataView(b);
  d.setUint8(0, 1); d.setUint32(1, Math.round(s.ts * 10) >>> 0);
  for (let i = 0; i < 3; i++) { d.setFloat32(5 + i * 4, s.p[i]); d.setInt16(17 + i * 2, i16(s.v[i] * 100)); }
  d.setInt16(23, i16(wrap(s.yw) * 10000)); d.setInt16(25, i16(s.pt * 10000));
  d.setInt8(27, s.hp); d.setUint16(28, s.fl); d.setUint8(30, s.ak); d.setUint16(31, s.n & 65535);
  d.setInt16(33, i16((s.at || 0) * 1000)); d.setInt16(35, i16(wrap(s.ar || 0) * 10000));
  d.setUint8(37, Math.round(Math.max(0, Math.min(1, s.ic || 0)) * 200)); d.setUint8(38, s.fi ? 1 : 0); d.setUint8(39, s.bk || 0);
  d.setUint8(40, Math.max(0, CUTS.indexOf(s.cm || ''))); d.setUint16(41, Math.min(65535, s.pg || 0)); d.setUint8(43, s.bd ? 1 : 0); // 44 to 48: room to grow
  return b;
}
export function decode(b) {
  if (b.byteLength !== SIZE) return null; const d = new DataView(b);
  const s = { ts: d.getUint32(1) / 10, p: [], v: [], yw: d.getInt16(23) / 10000, pt: d.getInt16(25) / 10000, hp: d.getInt8(27), fl: d.getUint16(28), ak: d.getUint8(30), n: d.getUint16(31), at: d.getInt16(33) / 1000, ar: d.getInt16(35) / 10000, ic: d.getUint8(37) / 200, fi: d.getUint8(38), bk: d.getUint8(39), cm: CUTS[d.getUint8(40)] || '', pg: d.getUint16(41), bd: d.getUint8(43) };
  for (let i = 0; i < 3; i++) { s.p.push(d.getFloat32(5 + i * 4)); s.v.push(d.getInt16(17 + i * 2) / 100); }
  return check(s);
}
// nothing another player sends is taken on trust
export function check(s) {
  if (!s || !Array.isArray(s.p) || !Array.isArray(s.v) || s.p.length !== 3 || s.v.length !== 3 || !finite(s.ts, s.yw, ...s.p, ...s.v)) return null;
  for (let i = 0; i < 3; i++) { if (Math.abs(s.p[i]) > 2000) return null; s.v[i] = Math.max(-60, Math.min(60, s.v[i])); }
  s.hp = Math.max(0, Math.min(9, s.hp | 0)); s.fl |= 0; s.ak |= 0; s.n = (s.n | 0) & 65535; s.pt = +s.pt || 0; s.at = +s.at || 0; s.ar = +s.ar || 0; s.ic = +s.ic || 0; s.bk |= 0; s.pg = +s.pg || 0; s.bd = s.bd === 1 ? 1 : 0;
  if (!CUTS.includes(s.cm)) s.cm = '';
  return s;
}

// ---------- a direct line to one rival ----------
class Line {
  constructor(id, first, signal, onSnap, onEvent) {
    Object.assign(this, { id, first, signal, onSnap, onEvent, pc: null, fast: null, safe: null, lastRx: -1e9, rtts: [], rtt: 0, tries: 0, gen: 0, openAt: 0, dead: false, pending: [], timer: 0 });
  }
  get open() { return !!this.fast && this.fast.readyState === 'open'; }
  live(now) { return this.open && now - this.lastRx < FRESH; }
  build(gen) {
    this.drop(); this.gen = gen; const pc = this.pc = new RTCPeerConnection({ iceServers: STUN }); this.pending = [];
    // both ends open the same two channels: one that never repeats itself for movement, one that never loses a word
    this.fast = pc.createDataChannel('fast', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
    this.safe = pc.createDataChannel('safe', { negotiated: true, id: 1, ordered: false });
    this.fast.binaryType = this.safe.binaryType = 'arraybuffer';
    this.fast.onmessage = this.safe.onmessage = (e) => { if (this.pc === pc) this.receive(e.data); };
    this.fast.onopen = () => { if (this.pc !== pc) return; clearTimeout(this.timer); this.openAt = performance.now(); this.ping(); };
    pc.onicecandidate = (e) => { if (e.candidate && this.pc === pc) this.signal({ k: 'c', g: this.gen, c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (this.pc !== pc) return; if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.retry(1500); };
    clearTimeout(this.timer); this.timer = setTimeout(() => { if (this.pc === pc && !this.open) this.retry(4000); }, OPEN_TIME); return pc;
  }
  async call() { // the player who was here first makes the call
    if (this.dead) return; const pc = this.build((this.gen % 1e6) + 1);
    try { await pc.setLocalDescription(await pc.createOffer()); if (this.pc === pc) this.signal({ k: 'o', g: this.gen, sdp: pc.localDescription.sdp }); } catch (e) { if (this.pc === pc) this.retry(3000); }
  }
  async heard(m) {
    try {
      if (m.k === 'o' && !this.first && typeof m.sdp === 'string') {
        const pc = this.build(m.g | 0); await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await this.flush(pc);
        await pc.setLocalDescription(await pc.createAnswer()); if (this.pc === pc) this.signal({ k: 'a', g: this.gen, sdp: pc.localDescription.sdp });
      } else if (m.k === 'a' && this.first && this.pc && (m.g | 0) === this.gen && this.pc.signalingState === 'have-local-offer' && typeof m.sdp === 'string') {
        const pc = this.pc; await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); await this.flush(pc);
      } else if (m.k === 'c' && this.pc && (m.g | 0) === this.gen && m.c && typeof m.c === 'object') {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(m.c); else if (this.pending.length < 40) this.pending.push(m.c);
      }
    } catch (e) { /* a garbled call: the timer tries again, and the relay carries on meanwhile */ }
  }
  async flush(pc) { const l = this.pending; this.pending = []; for (const c of l) if (this.pc === pc) await pc.addIceCandidate(c).catch(() => {}); }
  retry(ms) { this.drop(); if (this.dead || !this.first || ++this.tries > 4) return; this.timer = setTimeout(() => this.call(), ms * this.tries); }
  receive(data) {
    const now = performance.now();
    if (typeof data === 'string') { if (data.length > 2000) return; let m; try { m = JSON.parse(data); } catch (e) { return; } if (m && typeof m === 'object') { this.lastRx = now; this.onEvent(this.id, m); } return; }
    if (!(data instanceof ArrayBuffer) || data.byteLength < 9) return; this.lastRx = now; const d = new DataView(data), k = d.getUint8(0);
    if (k === 1) { const s = decode(data); if (s) this.onSnap(this.id, s, 'direct'); }
    else if (k === 2) { d.setUint8(0, 3); this.put(data); }
    else if (k === 3) { const t = now - d.getFloat64(1); if (t >= 0 && t < 5000) { this.rtts.push(t); if (this.rtts.length > 7) this.rtts.shift(); this.rtt = median(this.rtts); this.tries = 0; } }
  }
  put(b) { if (this.open && this.fast.bufferedAmount < 6000) try { this.fast.send(b); } catch (e) { /* closing */ } }
  ping() { const b = new ArrayBuffer(9), d = new DataView(b); d.setUint8(0, 2); d.setFloat64(1, performance.now()); this.put(b); }
  // a blow must arrive, and at once: it goes out on the quick channel three times over and once on the safe one
  tell(m) { const s = JSON.stringify(m); this.put(s); setTimeout(() => this.put(s), 18); setTimeout(() => this.put(s), 45); if (this.safe && this.safe.readyState === 'open') try { this.safe.send(s); } catch (e) { /* closing */ } }
  drop() { clearTimeout(this.timer); const pc = this.pc; this.pc = this.fast = this.safe = null; this.lastRx = -1e9; this.rtts = []; this.rtt = 0; if (pc) { pc.onicecandidate = pc.onconnectionstatechange = null; try { pc.close(); } catch (e) { /* closed */ } } }
  close() { this.dead = true; this.drop(); }
}

// ---------- the relay socket and all the lines together ----------
export class Link {
  constructor({ url, hello, direct, onMsg, onSnap, onOpen, onDown }) {
    Object.assign(this, { url, hello, direct, onMsg, onSnap, onOpen, onDown, ws: null, id: 0, me: 0, lines: new Map(), ping: 0, pings: [], timer: 0, wait: 0, addressed: false, closed: false, seen: new Map(), out: 0, lastRx: 0 });
    this.canDirect = direct && typeof RTCPeerConnection === 'function'; this.dial();
  }
  get up() { return !!this.ws && this.ws.readyState === 1 && this.id > 0; }
  dial() { // also dials again after a drop: the direct lines stay up meanwhile
    if (this.closed) return; let ws; try { ws = new WebSocket(this.url); } catch (e) { setTimeout(() => this.fell(null), 0); return; } this.ws = ws;
    this.wait = setTimeout(() => { if (this.ws === ws && !this.id) { try { ws.close(); } catch (e) { /* never opened */ } this.fell(ws); } }, 8000);
    ws.onopen = () => { if (this.ws !== ws) return; this.lastRx = performance.now(); ws.send(JSON.stringify({ t: 'hello', v: 4, ...this.hello() })); clearInterval(this.timer); this.beat(ws); this.timer = setInterval(() => this.beat(ws), 1000); };
    ws.onmessage = (ev) => { if (this.ws !== ws) return; this.lastRx = performance.now(); let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m && typeof m === 'object' && m.t) this.got(m); };
    ws.onclose = () => this.fell(ws); ws.onerror = () => {};
  }
  beat(ws) { if (this.ws !== ws) return; if (performance.now() - this.lastRx > 12000) { try { ws.close(); } catch (e) { /* gone */ } this.fell(ws); return; } this.send({ t: 'ping', c: performance.now() }); for (const l of this.lines.values()) if (l.open) { l.ping(); if (l.first && performance.now() - Math.max(l.lastRx, l.openAt) > 6000) l.retry(500); } }
  fell(ws) { if (this.closed || (ws && this.ws !== ws)) return; clearTimeout(this.wait); clearInterval(this.timer); this.ws = null; const was = this.id; this.id = 0; this.onDown(was > 0); }
  close() { this.closed = true; clearTimeout(this.wait); clearInterval(this.timer); for (const l of this.lines.values()) l.close(); this.lines.clear(); const ws = this.ws; this.ws = null; if (ws) try { if (ws.readyState === 1) ws.send('{"t":"bye"}'); ws.close(); } catch (e) { /* closed */ } }
  got(m) {
    switch (m.t) {
      case 'pong': { const t = performance.now() - m.c; if (t >= 0 && t < 20000) { this.pings.push(t); if (this.pings.length > 7) this.pings.shift(); this.ping = Math.round(median(this.pings)); } return; }
      case 'welcome': clearTimeout(this.wait); this.id = m.id; this.addressed = !!m.sig; if (this.me !== m.id) { for (const l of this.lines.values()) l.close(); this.lines.clear(); } this.me = m.id; this.onOpen(m); for (const r of m.roster || []) if (r.id !== m.id) this.signal(r.id, { k: 'hi' }); return;
      case 'sig': if (m.from && m.d) this.signalled(m.from, m.d); return;
      case 's': if (m.g) { if (m.g.to === this.id && m.g.d) this.signalled(m.id, m.g.d); return; } { const s = check(m); if (s) this.onSnap(m.id, s, 'relay'); } return;
      case 'leave': this.hang(m.id); break;
      // the same news may also have come directly: numbered copies are matched up, and an old relay's unnumbered ones are only believed without a direct line
      case 'hit': case 'kick': case 'parry': case 'ouch': case 'say': { const from = m.from || m.id; if (typeof m.e === 'number') this.event(from, m, false); else if (m.t === 'hit' || m.t === 'kick' || !this.line(from)) this.onMsg(m, false); return; }
    }
    this.onMsg(m, false);
  }
  // Introductions go through the relay. Relays from before direct lines existed drop message types they do not
  // know but pass movement on untouched, so with those the note travels inside a movement message.
  signal(to, d) { if (this.canDirect) this.send(this.addressed ? { t: 'sig', to, d } : { t: 's', g: { to, d } }); }
  signalled(from, d) {
    if (!this.canDirect || !this.id || from === this.id || typeof d.k !== 'string') return; let l = this.lines.get(from); const first = this.id < from;
    if (!l) { if (this.lines.size > 12) return; l = new Line(from, first, (x) => this.signal(from, x), this.onSnap, (id, m) => this.event(id, m)); this.lines.set(from, l); }
    if (d.k === 'hi') { if (first) { if (!l.pc) { l.tries = 0; l.call(); } } else if (!d.re) this.signal(from, { k: 'hi', re: 1 }); } else l.heard(d);
  }
  hang(id) { const l = this.lines.get(id); if (l) l.close(); this.lines.delete(id); this.seen.delete(id); }
  // several copies of every event may arrive, by two routes: only the first counts
  event(id, m, direct = true) {
    if (typeof m.e === 'number') { let s = this.seen.get(id); if (!s) this.seen.set(id, (s = [])); if (s.includes(m.e)) return; s.push(m.e); if (s.length > 80) s.shift(); }
    if (['hit', 'kick'].includes(m.t)) m.from = id; else if (m.t === 'parry') m.from = id; else if (['ouch', 'say'].includes(m.t)) m.id = id; else return; this.onMsg(m, direct);
  }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  line(id) { const l = this.lines.get(id); return l && l.live(performance.now()) ? l : null; }
  // to one rival (to) or to all of them (ids)
  tell(m, ids) {
    m.e = ++this.out; let relay = false; for (const id of m.to && m.t !== 'parry' ? [m.to] : ids) { const l = this.line(id); if (l) l.tell(m); else relay = true; } if (relay) this.send(m);
  }
  snap(s, ids, due) { // due: whether it is time for a relay packet as well
    let relay = false, b = null; const now = performance.now(); for (const id of ids) { const l = this.lines.get(id); if (l && l.open) l.put(b || (b = encode(s))); if (!l || !l.live(now)) relay = true; }
    if (relay && due && this.ws && this.ws.bufferedAmount < 9000) this.send({ t: 's', ...s }); return relay;
  }
}
