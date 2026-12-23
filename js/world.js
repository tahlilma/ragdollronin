// A chapter's world: a path is laid down by the level script, terrain grows around it, scenery is scattered,
// and collision runs against the height field plus a few simple solids.
import * as THREE from 'three';
import { TAU, GRAV, clamp, lerp, smooth, fbm, vnoise, hash2, mulberry32, damp, yawOf } from './util.js';
import { Gfx, U, uber, terrainMaterial, foliageMaterial, grassMaterial, lavaMaterial, Tex, fogUniforms, skyUniforms, FOG_GLSL } from './gfx.js';
import { GB } from './geo.js';
import { Build, treeGeo, rockGeo, bannerCloth, grassGeo } from './props.js';
import { KIT, FOOT, TOP, yAt, onWall, buildRoom, buildCaves } from './rooms.js';
import { makeRig } from './rigs.js';

const V3 = THREE.Vector3;
const STEP_H = 0.5;

// ---------- level script: walk a cursor forward, dropping path, foes and scenery ----------
export class Builder {
  constructor(theme) { this.t = theme; this.s = []; this.x = 0; this.z = 0; this.h = 0; this.y = 0; this.w = 4.5; this.L = 1; this.R = 1; this.seg = 0; this.foes = []; this.items = []; this.circles = []; this.ambushes = []; this.arena = null; this.goal = null; this.signs = []; this.shrines = []; this.spawnPts = []; this.hazards = []; this.rooms = []; this.rigs = []; this.zones = []; this.groves = []; this.cv = 0; this.frame = null; this.inside = null; this.br = 0; this.push(0); }
  push(gap, kind) { const p = { x: this.x, z: this.z, y: this.y, w: this.w, L: this.L, R: this.R, gap, h: this.h, kind }; if (this.cv) p.cv = this.cv; if (this.br) p.br = this.br; if (this.cutNext) { p.cut = true; this.cutNext = false; } this.s.push(p); return p; }
  // len metres of path; turn in degrees over that length; rise in metres; sides: 1 hill .. -1 drop
  go(len, o = {}) {
    this.frame = this.inside = null; this.seg = this.s.length - 1; const w0 = this.w, L0 = this.L, R0 = this.R, h0 = this.h, y0 = this.y;
    for (let i = 1; i <= len; i++) {
      const k = i / len, e = Math.min(1, i / 5); this.h = h0 - ((o.turn || 0) * Math.PI / 180) * k; this.y = y0 + (o.rise || 0) * k; this.w = lerp(w0, o.w || w0, e); this.L = lerp(L0, o.L === undefined ? L0 : o.L, e); this.R = lerp(R0, o.R === undefined ? R0 : o.R, e);
      this.x -= Math.sin(this.h); this.z -= Math.cos(this.h); this.push(0, o.steps ? 'steps' : o.kind);
    }
    return this;
  }
  gap(len, plats = []) { // a chasm. plats: [along, lateral, radius, dy]
    this.frame = this.inside = null; this.seg = this.s.length - 1; for (let i = 1; i <= len; i++) { this.x -= Math.sin(this.h); this.z -= Math.cos(this.h); this.push(i < len ? 1 : 0); }
    for (const [a, l, r, dy = 0] of plats) this.items.push({ k: 'pillar', ...this.at(a, l), y: this.y + dy, r });
    return this;
  }
  bridge(len, w = 2.6) { const a = this.at.bind(this), y = this.y; this.gap(len); const m = a(len / 2, 0); this.items.push({ k: 'plank', x: m.x, z: m.z, y, l: len + 1.2, w, h: this.h }); return this; }
  ledge(h) { this.y += h; this.x -= Math.sin(this.h); this.z -= Math.cos(this.h); this.push(0, 'ledge'); return this; } // a step you have to jump
  at(a, l = 0) { const F = this.frame; if (F) { const d = a - F.hz; return { x: F.x - Math.sin(F.h) * d + Math.cos(F.h) * l, z: F.z - Math.cos(F.h) * d - Math.sin(F.h) * l, y: yAt(F, a), h: F.h }; } const i = clamp(Math.round(this.seg + a), 0, this.s.length - 1), p = this.s[i], over = this.seg + a - i; return { x: p.x - Math.sin(p.h) * over + Math.cos(p.h) * l, z: p.z - Math.cos(p.h) * over - Math.sin(p.h) * l, y: p.y, h: p.h }; }
  foe(type, a, l = 0, opts = {}) { const p = this.at(a, l); this.foes.push({ type, x: p.x, z: p.z, yaw: p.h + Math.PI, opts }); return this; }
  item(k, a, l = 0, o = {}) { const p = this.at(a, l); this.items.push({ k, x: p.x, z: p.z, h: p.h, y: null, ...o }); return this; }
  lantern(a, l = 3) { return this.item(this.t.lantern || 'stoneLantern', a, l); }
  lanterns(a, l = 3.4) { return this.lantern(a, l).lantern(a, -l); }
  sign(a, text, l = -2.6) { const p = this.at(a, l); this.items.push({ k: 'sign', x: p.x, z: p.z, h: p.h + Math.PI + (l > 0 ? -0.45 : 0.45), y: null }); this.signs.push({ x: p.x, z: p.z, text }); return this; }
  shrine(a, l = 2.8) { const p = this.at(a, l); this.items.push({ k: 'shrine', x: p.x, z: p.z, h: p.h + (l > 0 ? 2.0 : -2.0), y: null }); this.shrines.push({ x: p.x, z: p.z, used: false }); return this; }
  spikes(a, l, w = 2.6, d = 2) { const p = this.at(a, l); this.items.push({ k: 'spikes', x: p.x, z: p.z, h: p.h, y: null, w, d }); this.hazards.push({ x: p.x, z: p.z, h: p.h, w: w / 2, d: d / 2 }); return this; }
  circle(r, o = {}) { // a round clearing centred ahead of the cursor
    this.frame = this.inside = null; this.seg = this.s.length - 1; const L = this.L, R = this.R, w = this.w; const s = o.side === undefined ? 1 : o.side;
    for (let i = 1; i <= r; i++) { this.x -= Math.sin(this.h); this.z -= Math.cos(this.h); this.L = lerp(this.L, s, 0.3); this.R = lerp(this.R, s, 0.3); this.push(0); }
    const c = { x: this.x, z: this.z, y: this.y, r, side: s, h: this.h, i: this.s.length - 1, cave: o.cave, rim: o.rim, hole: o.hole }; this.circles.push(c);
    for (let i = 1; i <= r; i++) { this.x -= Math.sin(this.h); this.z -= Math.cos(this.h); this.push(0); }
    this.L = L; this.R = R; this.w = w; return c;
  }
  ambush(r, waves, o) { const c = this.circle(r, o); this.ambushes.push({ ...c, waves, state: 0, wave: -1, wait: 0, foes: [] }); return this; }
  boss(type, r = 17, o = {}) { this.go(5, { w: 4 }); const c = this.circle(r, o); this.arena = { ...c, boss: type, started: false, o }; return this; }
  gate(a) { const p = this.at(a, 0); this.goal = { x: p.x, z: p.z }; this.items.push({ k: 'gate', x: p.x, z: p.z, h: p.h, y: null }); return this; }
  // ---------- duel grounds ----------
  spawns(l) { for (const [a, q] of l) { const p = this.at(a, q); this.spawnPts.push({ x: p.x, z: p.z }); } return this; } // places to appear
  centre(c) { this.circles.unshift(this.circles.splice(this.circles.indexOf(c), 1)[0]); return this; } // the clearing everyone faces when they appear
  stones(l) { for (const [a, q, r, dy = 0] of l) this.item('pillar', a, q, { y: this.y + dy, r }); return this; } // rocks to jump across a chasm on
  indoors(r) { const F = this.inside; this.circles.unshift({ x: F.x, z: F.z, y: F.y, r, side: F.side, h: F.h, i: this.s.length - 1, room: F }); return this; }
  hall(W, L, o) { return this.room(W, L, { exit: 'none', noEntry: true, ...o }).indoors(Math.min(W, L) / 2 - 1); } // a fight with no way out
  guardhouse(W, L, o) { return this.room(W, L, o).indoors(3); }
  // n clumps of k trees each, rad from the middle of the latest clearing
  grove(kind, n, rad, k, o = {}) { const c = this.circles[this.circles.length - 1], R = mulberry32(n * 31 + k); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + (o.a || 0), x = c.x + Math.sin(a) * rad, z = c.z + Math.cos(a) * rad; for (let j = 0; j < k; j++) { const b = (j / k) * TAU + R(), d = 0.35 + R() * 0.95; this.groves.push({ kind, x: x + Math.sin(b) * d, z: z + Math.cos(b) * d, s: 0.8 + R() * 0.5 }); } } return this; }
  rink(a, l, r) { const p = this.at(a, l); this.zones.push({ k: 'slick', x: p.x, z: p.z, y: p.y, r }); return this; } // a round of ice you can see
  // n things in a ring around the latest clearing, facing its centre
  ring(k, n, rad, o = {}, f) { const c = this.circles[this.circles.length - 1]; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + (o.a || 0) + c.h, x = c.x + Math.sin(a) * rad, z = c.z + Math.cos(a) * rad; if (rad > c.r - 4 && k !== 'spikes' && (c.path || (c.path = [c.h, c.h + Math.PI])).some((q) => Math.abs(Math.sin((a - q) / 2)) < 3.4 / rad / 2)) continue; this.items.push({ k, x, z, h: yawOf(c.x - x, c.z - z), y: null, ...o, ...(f ? f(i) : null) }); } return this; }
  spikeRing(n, rad) { const c = this.circles[this.circles.length - 1]; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU + c.h, x = c.x + Math.sin(a) * rad, z = c.z + Math.cos(a) * rad, h = yawOf(c.x - x, c.z - z), w = 5.4, d = 1.5; if (Math.abs(Math.sin((a - c.h) / 2)) < 0.16) continue; this.items.push({ k: 'spikes', x, z, h, y: null, w, d }); this.hazards.push({ x, z, h, w: w / 2, d: d / 2 }); } return this; }
  spawnRing(n, rad) { const c = this.circles[0]; for (let i = 0; i < n; i++) { const a = ((i * 5) % n / n) * TAU; this.spawnPts.push({ x: c.x + Math.sin(a) * rad, z: c.z + Math.cos(a) * rad }); } return this; }
  toriiRow(a, n, step) { for (let i = 0; i < n; i++) this.item('torii', a + i * step, 0, { s: 1.15 }); return this; }
  rig(k, a = 0, l = 0, o = {}) { const p = this.at(a, l); this.rigs.push({ k, x: p.x, z: p.z, y: p.y, h: p.h, ...o }); return this; }
  zone(k, a, l, w, d) { const p = this.at(a, l); this.zones.push({ k, x: p.x, z: p.z, y: p.y, hx: w / 2, hz: d / 2, c: Math.cos(p.h), s: Math.sin(p.h) }); return this; }
  cave(h) { this.cv = h; return this; } // from here on there is rock overhead, h metres up; 0 to come out again
  // a side path: whatever f lays down starts here, and then the main road carries on from the same place
  branch(f) { const k = ['x', 'z', 'h', 'y', 'w', 'L', 'R', 'cv'], m = k.map((q) => this[q]), b0 = this.br; this.br = (this.brN = (this.brN || 0) + 1); this.cutNext = true; this.push(0); f(this); this.br = b0; k.forEach((q, i) => { this[q] = m[i]; }); this.frame = this.inside = null; this.cutNext = true; this.push(0); return this; }
  /* A room W wide and L deep, entered here through its near wall. exit: 'F' far wall, 'L' or 'R' a side wall, or 'none'.
   * door / out: what fills the two doorways ('open', 'shoji', 'barred', 'slide'); win: walls with windows, e.g. 'LR'. */
  room(W, L, o = {}) {
    const h = this.h, e = o.enterAt || 0, sn = Math.sin(h), cs = Math.cos(h), exit = o.exit || 'F', K = KIT[o.kit || 'keep'], s = o.side === undefined ? 1 : o.side, rise = o.rise || 0;
    const R = { ...o, kit: o.kit || 'keep', x: this.x - sn * (L / 2) - cs * e, z: this.z - cs * (L / 2) + sn * e, h, hx: W / 2, hz: L / 2, y: this.y, H: o.H || 3.3, rise, s0: o.s0 === undefined ? 1.4 : o.s0, s1: o.s1 === undefined ? L - 1.4 : o.s1, side: s, yard: o.yard || 0, open: [], holes: (o.holes || []).map(([a, l, r]) => ({ a, l, r })), pits: (o.pits || []).map(([a, l, d, w, k, depth]) => ({ a, l, d, w, k, depth })), pillars: o.pillars || [], id: this.rooms.length, amb: o.amb === undefined ? K.amb : o.amb, kitCeil: o.ceil };
    const dw = o.dw || 1.9, dh = o.dh || 2.3; if (!o.noEntry) R.open.push({ side: 'B', at: e, w: dw, h: dh, base: 0, kind: o.door || 'open', o: o.doorO }); const ea = o.exitAt === undefined ? (exit === 'F' ? e : L - 2) : o.exitAt, eb = exit === 'F' ? rise : exit === 'none' ? 0 : yAt(R, ea) - R.y; if (exit !== 'none') R.open.push({ side: exit, at: ea, w: o.xw || dw, h: dh, base: eb, kind: o.out || 'open', o: o.outO, exit: true });
    const every = o.every || 3.3, wk = o.winK || 'paper', wh = o.winH || 1.15, wy = o.winY === undefined ? 0.95 : o.winY, ww = o.winW || 1.5; for (const q of o.win || '') { const len = q === 'F' || q === 'B' ? W : L, n = Math.max(1, Math.floor((len - 1.6) / every)); for (let i = 0; i < n; i++) { const m = ((i + 0.5) / n) * len, at = q === 'F' || q === 'B' ? m - W / 2 : m; if (R.open.some((d) => d.side === q && !d.win && Math.abs(d.at - at) < (d.w + ww) / 2 + 0.35)) continue; R.open.push({ side: q, at, w: ww, h: wh, base: wy + (yAt(R, q === 'B' ? 0 : q === 'F' ? L : at) - R.y), win: wk }); } }
    for (const q of o.open || []) R.open.push({ base: 0, h: dh, kind: 'open', ...q }); this.rooms.push(R); this.frame = this.inside = R; this.w = Math.min(this.w, 5.5); const w0 = this.w, L0 = this.L, R0 = this.R; this.w = 0.8; this.L = this.R = s; const way = [[0, e], ...(o.way || (exit === 'F' ? (Math.abs(ea - e) < 0.3 ? [] : [[L / 2, e], [L / 2, ea]]) : exit === 'none' ? [[L - 2, e]] : [[ea, e]])), ...(exit === 'F' ? [[L, ea]] : exit === 'L' ? [[ea, -W / 2]] : exit === 'R' ? [[ea, W / 2]] : [])];
    for (let i = 0; i + 1 < way.length; i++) { const [a0, l0] = way[i], [a1, l1] = way[i + 1], n = Math.max(1, Math.round(Math.hypot(a1 - a0, l1 - l0))); this.h = h - Math.atan2(l1 - l0, a1 - a0); for (let k = 1; k <= n; k++) { const p = this.at(lerp(a0, a1, k / n), lerp(l0, l1, k / n)); this.x = p.x; this.z = p.z; this.y = p.y; this.push(0).rm = R.id; } }
    this.h = exit === 'L' ? h + Math.PI / 2 : exit === 'R' ? h - Math.PI / 2 : h; this.w = w0; this.L = L0; this.R = R0; if (exit !== 'F' && exit !== 'none') this.y = R.y + eb;
    for (const q of R.open) if (!q.win && q.kind !== 'open') this.rigs.push({ k: q.kind === 'shoji' || q.kind === 'fusuma' ? 'screen' : 'door', room: R, side: q.side, at: q.at, w: q.w, dh: q.h, base: q.base, kind: q.kind, ...q.o }); return this;
  }
  screen(a, l, w = 1.9, o = {}) { return this.rig('screen', a, l, { w, dh: 2.1, motif: this.frame ? this.frame.motif : undefined, ...o }); } // a free-standing paper wall; o.ry turns it
  // the doors slam, and stay shut until everyone who comes in after you is dead
  trap(waves, o = {}) { const F = this.inside; this.ambushes.push({ x: F.x, z: F.z, y: F.y, r: Math.min(F.hx, F.hz), room: F, waves, state: 0, wave: -1, wait: 0, foes: [], ...o }); this.bar(F); return this; }
  // a boss who receives guests at home
  bossRoom(type, r, W, L, o = {}) { this.room(W, L, { exit: 'none', ...o }); const F = this.inside, c = { x: F.x, z: F.z, y: this.y, r, side: 1, h: F.h, i: this.s.length - 1, room: F, path: [F.h + Math.PI] }; this.circles.push(c); this.arena = { ...c, boss: type, started: false, o }; this.bar(F); return this; }
  bar(F) { for (const q of F.open) if (!q.win) this.rigs.push({ k: 'door', kind: 'bars', room: F, side: q.side, at: q.at, w: q.w, dh: q.h, base: q.base }); }
  mark() { const p = this.s[this.s.length - 1]; return { x: p.x, z: p.z, y: p.y, h: this.h }; } // a place to come back to
  walls(a, n, l) { for (let i = 0; i < n; i++) this.item('wall', a + i * 6, l, { ry: Math.PI / 2, l: 6 }); return this; }
}

// ---------- instancing: one draw call per kind of thing per stretch of road ----------
const CELL = 38;
class Scatter {
  constructor() { this.m = new Map(); }
  add(key, geo, mat, x, y, z, ry = 0, s = 1, o = {}) {
    const id = `${key}|${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; let e = this.m.get(id);
    if (!e) this.m.set(id, e = { geo, mat, l: [], shadow: o.shadow !== false, c: [] });
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, ry, o.rz || 0, 'YXZ'));
    e.l.push(new THREE.Matrix4().compose(new V3(x, y, z), q, new V3(s * (o.sx || 1), s * (o.sy || 1), s * (o.sz || 1)))); e.c.push(o.col || null);
  }
  build(group) {
    for (const e of this.m.values()) {
      const m = new THREE.InstancedMesh(e.geo, e.mat, e.l.length); e.l.forEach((q, i) => { m.setMatrixAt(i, q); if (e.c[i]) m.setColorAt(i, e.c[i]); else if (e.c.some(Boolean)) m.setColorAt(i, new THREE.Color(1, 1, 1)); });
      m.castShadow = e.shadow; m.receiveShadow = true; m.computeBoundingSphere(); m.matrixAutoUpdate = false; group.add(m);
    }
  }
}

export class World {
  constructor(def, theme) {
    this.def = def; this.t = theme; this.group = new THREE.Group(); this.lampPts = []; this.fires = []; this.solids = []; this.hash = new Map(); this.time = 0; this.own = []; this.lavaAt = []; this.gust = null;
    const b = this.b = new Builder(theme), t0 = theme; def.build(b);
    Object.assign(this, { foes: b.foes, signs: b.signs, shrines: b.shrines, ambushes: b.ambushes, arena: b.arena, goal: b.goal, spawnPts: b.spawnPts, hazards: b.hazards, path: b.s.filter((p) => !p.br), all: b.s, circles: b.circles, rooms: b.rooms, zones: b.zones });
    const s0 = b.s[0], s2 = b.s[Math.min(3, b.s.length - 1)]; this.start = { x: s2.x, z: s2.z, yaw: s0.h };
    this.heightfield(); this.skyMap(); this.terrain(); for (const r of this.rooms) buildRoom(this, r); buildCaves(this); this.items(); this.rigs = b.rigs.map((o) => makeRig(this, o)).filter(Boolean); this.scenery(); this.grass(); this.weather();
    if (theme.water !== undefined) this.water(); if (theme.lava !== undefined) this.lava();
    if (this.arena || this.ambushes.length) this.barrierMesh(); this.maze = this.rooms.length > 0 || this.all.some((p) => p.cv); this.burny = t0.lava !== undefined || this.lavaAt.length > 0;
  }
  // ---------- terrain ----------
  heightfield() {
    const P = this.all, m = 58; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of P) { x0 = Math.min(x0, p.x - p.w); x1 = Math.max(x1, p.x + p.w); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } for (const c of this.circles) { x0 = Math.min(x0, c.x - c.r); x1 = Math.max(x1, c.x + c.r); z0 = Math.min(z0, c.z - c.r); z1 = Math.max(z1, c.z + c.r); } for (const c of this.rooms) { const r = Math.hypot(c.hx, c.hz); x0 = Math.min(x0, c.x - r); x1 = Math.max(x1, c.x + r); z0 = Math.min(z0, c.z - r); z1 = Math.max(z1, c.z + r); }
    this.ox = Math.floor(x0 - m); this.oz = Math.floor(z0 - m); const nx = this.nx = Math.ceil(x1 + m) - this.ox + 1, nz = this.nz = Math.ceil(z1 + m) - this.oz + 1;
    const H = this.H = new Float32Array(nx * nz), B = this.B = new Float32Array(nx * nz), D = this.D = new Float32Array(nx * nz), C = this.C = new Float32Array(nx * nz).fill(1e6), I = this.I = new Int16Array(nx * nz), rooms = this.rooms.map((r) => ({ r, c: Math.cos(r.h), s: Math.sin(r.h), low: r.pits.length ? -14 : 0 })), t = this.t, rough = t.rough === undefined ? 1 : t.rough;
    const buckets = new Map(), BK = 16; P.forEach((p, i) => { const k = Math.floor(p.x / BK) + ',' + Math.floor(p.z / BK); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(i); });
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = this.ox + i, z = this.oz + j, bx = Math.floor(x / BK), bz = Math.floor(z / BK); let best = 1e9, bi = 0;
      for (let ring = 0; ring < 8; ring++) { for (let a = -ring; a <= ring; a++) for (let c = -ring; c <= ring; c++) { if (Math.max(Math.abs(a), Math.abs(c)) !== ring) continue; const l = buckets.get((bx + a) + ',' + (bz + c)); if (l) for (const k of l) { const d = (P[k].x - x) ** 2 + (P[k].z - z) ** 2; if (d < best) { best = d; bi = k; } } } if (best < (ring * BK) ** 2) break; }
      // refine against the neighbouring segments
      let bd = 1e9, S = P[bi], lat = 0;
      for (const k of [bi - 1, bi]) { if (k < 0 || k + 1 >= P.length || P[k + 1].cut) continue; const a = P[k], c = P[k + 1], dx = c.x - a.x, dz = c.z - a.z, l2 = dx * dx + dz * dz || 1, u = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1), qx = a.x + dx * u, qz = a.z + dz * u, d = Math.hypot(x - qx, z - qz); if (d < bd) { bd = d; lat = dx * (z - qz) - dz * (x - qx); S = { y: lerp(a.y, c.y, u), w: lerp(a.w, c.w, u), L: lerp(a.L, c.L, u), R: lerp(a.R, c.R, u), gap: u < 0.5 ? a.gap : c.gap, cv: a.cv && c.cv ? lerp(a.cv, c.cv, u) : 0, rm: c.rm }; } } if (bd > 1e8) { S = P[bi]; bd = Math.sqrt(best); }
      let y = S.y, d = bd - S.w, side = lat > 0 ? S.R : S.L, sd = side, cave = S.cv && d < 3.2 ? y + S.cv * (1 - 0.62 * (bd / (S.w + 5.2)) ** 2) : 0, dome = S.cv || 0; const q0 = j * nx + i;
      for (const c of this.circles) { const q = Math.hypot(x - c.x, z - c.z) - c.r; if (q < d) { d = q; y = c.y; side = c.side; if (c.cave) { dome = c.cave; if (q < 3.5) cave = c.y + lerp(c.cave, c.rim || 4, ((q + c.r) / (c.r + 5.5)) ** 2); } } }
      let inn = null; for (const o of rooms) { const dx = x - o.r.x, dz = z - o.r.z, lx = Math.abs(dx * o.c - dz * o.s) - o.r.hx, lz0 = dx * o.s + dz * o.c, lz = Math.abs(lz0) - o.r.hz, q = Math.max(lx, lz) - 0.7 - o.r.yard, a = o.r.hz - lz0; if (q < d) { d = q; y = yAt(o.r, clamp(a, 0, o.r.hz * 2)); side = sd = o.r.side; dome = 0; cave = 0; } if (lx < 0 && lz < 0) { inn = o; I[q0] = o.r.id + 1; if (!o.r.holes.some((h) => Math.hypot(h.a - a, h.l - (dx * o.c - dz * o.s)) < h.r)) C[q0] = o.r.y + (o.r.rise || 0) + o.r.H + (KIT[o.r.kit].ceil === 'gable' && !o.r.kitCeil ? Math.min(4, o.r.hx * 0.5) : 0); } } if (!inn && cave) { C[q0] = cave; I[q0] = -1; }
      const n1 = fbm(x * 0.06 + 40, z * 0.06, 4), n2 = vnoise(x * 0.33, z * 0.33), base = inn ? y + inn.low : y + ((n2 - 0.5) * 0.16 + (n1 - 0.5) * 0.25) * (this.rooms.length && d < 0.4 && rooms.some((o) => Math.hypot(x - o.r.x, z - o.r.z) < Math.hypot(o.r.hx, o.r.hz) + 2.5) ? 0.15 : 1);
      const o = d + (n2 - 0.5) * 1.3 + (n1 - 0.5) * 2.2 * rough; let h = base;
      if (d > 0) {
        const k = smooth(0, 1.6, d), e = Math.max(0, lerp(d, o, k)), up = (t.hill || 5) * (0.75 + n1 * 0.9), rise = up * smooth(0.2, 4.6, e) + Math.max(0, e - 4) * 0.32 * (0.6 + n1 * 0.9) + Math.max(0, fbm(x * 0.035 + 9, z * 0.035, 3) - 0.42) * smooth(8, 40, e) * 38;
        const drop = -(t.drop || 34) * Math.pow(smooth(0.1, 13, e), 0.72) + (n1 - 0.5) * 7 * smooth(3, 14, e), s = clamp((side === sd ? sd : side) * 0.5 + 0.5, 0, 1); h = base + lerp(drop, dome ? Math.max(rise, (dome + 2.5) * smooth(0.2, 4.2, e)) : rise, s * s * (3 - 2 * s));
      }
      if (S.gap && !this.circles.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 1)) h = Math.min(h, y - 32 + n1 * 5);
      const q = q0; H[q] = h; B[q] = y; D[q] = d;
    }
  }
  // how much sky each spot can see. Under a roof that is a little everywhere and a lot by the doors, windows and holes
  skyMap() {
    const { nx, nz, C, I } = this, n = nx * nz; if (!I.some((v) => v)) { Gfx.openSky(); return; } const V = new Float32Array(n).fill(1), top = new Float32Array(n).fill(1e3), P = this.all, mouth = new Float32Array(P.length).fill(1e3); let far = 1e3; const ends = (i) => { const p = P[i]; return p && !p.cv && p.rm === undefined; };
    for (let i = 0; i < P.length; i++) { far = ends(i) ? 0 : far + (P[i].cut ? 1e3 : 1); mouth[i] = far; } far = 1e3; for (let i = P.length - 1; i >= 0; i--) { far = ends(i) ? 0 : far + 1; mouth[i] = Math.min(mouth[i], far); if (P[i].cut) far = 1e3; }
    for (const r of this.rooms) for (const o of r.open) { const p = onWall(r, o.side, o.at, -1.2), q = Math.round(p.z - this.oz) * nx + Math.round(p.x - this.ox); o.out = !(I[q] > 0 || I[q] === -1); o.p = onWall(r, o.side, o.at); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!I[q]) continue; const x = this.ox + i, z = this.oz + j; top[q] = C[q] > 1e5 ? 1e3 : C[q]; let v;
      if (I[q] > 0) { const r = this.rooms[I[q] - 1], c = Math.cos(r.h), s = Math.sin(r.h), dx = x - r.x, dz = z - r.z, l = dx * c - dz * s, a = r.hz - dx * s - dz * c; v = r.amb * 0.62; for (const o of r.open) if (o.out || o.win) v += (o.win ? 0.24 : 0.8) * Math.exp(-Math.hypot(o.p.x - x, o.p.z - z) / (o.win ? 2 : 3.2)); for (const o of r.holes) v += 0.75 * Math.exp(-Math.max(0, Math.hypot(o.a - a, o.l - l) - o.r * 0.6) / 3); if (C[q] > 1e5) top[q] = r.y + r.H + (r.rise || 0) + 1; }
      else { let b = 1e9, k = 0; for (let m = 0; m < P.length; m++) { const d = (P[m].x - x) ** 2 + (P[m].z - z) ** 2; if (d < b) { b = d; k = m; } } v = (this.t.caveAmb || 0.2) + 0.85 * Math.exp(-mouth[k] / 4); for (const c of this.circles) if (c.hole) { const d = Math.hypot(c.x - x, c.z - z); v += 0.8 * Math.exp(-Math.max(0, d - (c.r + 5.5) * c.hole / 9 * 0.7) / 4); } }
      V[q] = Math.min(1, v); }
    // the roof's height is needed a step or two outside its edge as well, where the light blends
    const t2 = top.slice(); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const q = j * nx + i; if (I[q]) continue; let m = 1e3; for (const d of [-1, 1, -nx, nx, -nx - 1, -nx + 1, nx - 1, nx + 1]) if (I[q + d]) m = Math.min(m, top[q + d]); t2[q] = m; }
    const f = THREE.DataUtils.toHalfFloat, D = new Uint16Array(n * 2); for (let q = 0; q < n; q++) { D[q * 2] = f(V[q]); D[q * 2 + 1] = f(clamp(t2[q], -900, 1e3)); } const t = this.own1(new THREE.DataTexture(D, nx, nz, THREE.RGFormat, THREE.HalfFloatType)); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.vis = V; this.skyT = t; U.uSkyMap.value = t; U.uSkyP.value.set(this.ox - 0.5, this.oz - 0.5, 1 / nx, 1 / nz);
  }
  idx(x, z) { return clamp(Math.round(z - this.oz), 0, this.nz - 1) * this.nx + clamp(Math.round(x - this.ox), 0, this.nx - 1); }
  ceil(x, z) { return this.C[this.idx(x, z)]; }
  roomAt(x, z) { const i = this.I[this.idx(x, z)]; return i > 0 ? this.rooms[i - 1] : i < 0 ? CAVE : null; } // the room (or CAVE) over this spot, if any
  zoneAt(p) { for (const o of this.zones) { const dx = p.x - o.x, dz = p.z - o.z; if (o.r) { if (dx * dx + dz * dz < o.r * o.r && Math.abs(p.y - o.y) < 1.6) return o.k; continue; } if (Math.abs(dx * o.c - dz * o.s) < o.hx && Math.abs(dx * o.s + dz * o.c) < o.hz && Math.abs(p.y - o.y) < 1.6) return o.k; } return ''; }
  lavaY(p) { let y = this.t.lava === undefined ? -1e9 : this.t.lava; for (const o of this.lavaAt) { const dx = p.x - o.x, dz = p.z - o.z; if (Math.abs(dx * o.c - dz * o.s) < o.hx && Math.abs(dx * o.s + dz * o.c) < o.hz) y = Math.max(y, o.y); } return y; }
  underfoot(p) { const r = this.roomAt(p.x, p.z); if (r && r !== CAVE) return KIT[r.kit].step; return this.t.snow && !r ? 2 : this.t.pave ? 1 : 0; } // 0 dirt, 1 stone, 2 snow, 3 boards, 4 straw
  cell(x, z) { const fx = clamp(x - this.ox, 0, this.nx - 1.001), fz = clamp(z - this.oz, 0, this.nz - 1.001), i = fx | 0, j = fz | 0; return [j * this.nx + i, fx - i, fz - j]; }
  sample(A, x, z) { const [q, u, v] = this.cell(x, z), n = this.nx, a = A[q], b = A[q + 1], c = A[q + n], d = A[q + n + 1]; return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); } // same triangles the mesh draws
  height(x, z) { return this.sample(this.H, x, z); }
  level(x, z) { const h = this.height(x, z), b = this.def.duel ? this.baseY(x, z) : h; return h < b - 5 ? b : h; } // what a boss takes for the ground: a floor over a pit, not the bottom of it
  baseY(x, z) { return this.sample(this.B, x, z); }
  edge(x, z) { return this.sample(this.D, x, z); }
  normalAt(x, z, out) { const e = 0.45; return out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize(); }
  terrain() {
    const { nx, nz, H, D } = this, S = 40, mat = this.own1(terrainMaterial(this.t)), N = new V3(), t = this.t;
    for (let cz = 0; cz < nz - 1; cz += S) for (let cx = 0; cx < nx - 1; cx += S) {
      const w = Math.min(S, nx - 1 - cx), h = Math.min(S, nz - 1 - cz), p = [], n = [], mk = [], ix = []; let near = 1e9;
      for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
        const gi = cx + i, gj = cz + j, q = gj * nx + gi, x = this.ox + gi, z = this.oz + gj; near = Math.min(near, D[q]); p.push(x, H[q] - (this.I[q] > 0 ? 0.14 : 0), z);
        const l = H[q - (gi > 0 ? 1 : 0)], r = H[q + (gi < nx - 1 ? 1 : 0)], u = H[q - (gj > 0 ? nx : 0)], d = H[q + (gj < nz - 1 ? nx : 0)]; N.set(l - r, 2, u - d).normalize(); n.push(N.x, N.y, N.z);
        const pw = t.pathW || 0.62, inner = smooth(0.4, -2.2 - (1 - pw) * 2, D[q]); mk.push(inner, t.scorch ? smooth(0.55, 0.8, fbm(x * 0.09, z * 0.09 + 30, 3)) * t.scorch : 0, smooth(-0.6, 1.2, D[q]) * smooth(5, 1.5, D[q]) * 0.6);
      }
      if (near > 60) continue;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = j * (w + 1) + i, b = a + 1, c = a + w + 1, d = c + 1; ix.push(a, c, b, b, c, d); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aMask', new THREE.Float32BufferAttribute(mk, 3)); g.setIndex(ix); g.computeBoundingSphere();
      const m = new THREE.Mesh(this.own1(g), mat); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false; this.group.add(m);
    }
  }
  own1(x) { this.own.push(x); return x; }
  // ---------- solids ----------
  blocked(a, b) { const h = this.hitSeg(a, b, true); return !!h && h.t < 0.97; }
  solid(o) { o.id = this.solids.length; const r = o.r || Math.hypot(o.hx, o.hz); this.solids.push(o); for (let i = Math.floor((o.x - r - 1) / 4); i <= Math.floor((o.x + r + 1) / 4); i++) for (let j = Math.floor((o.z - r - 1) / 4); j <= Math.floor((o.z + r + 1) / 4); j++) { const k = i * 4096 + j; if (!this.hash.has(k)) this.hash.set(k, []); this.hash.get(k).push(o); } return o; }
  box(x, z, hx, hz, y0, y1, h = 0) { return this.solid({ x, z, hx, hz, y0, y1, c: Math.cos(h), s: Math.sin(h) }); }
  cyl(x, z, r, y0, y1) { return this.solid({ x, z, r, y0, y1 }); }
  near(x, z) { return this.hash.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) || NONE; }
  // highest thing to stand on that is not above yMax
  groundAt(x, z, yMax = 1e9, pad = 0) {
    let g = this.height(x, z);
    for (const o of this.near(x, z)) { if (o.off || o.y1 > yMax || o.y1 <= g) continue; if (o.r) { if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + pad) ** 2) g = o.y1; } else { const dx = x - o.x, dz = z - o.z; if (Math.abs(dx * o.c - dz * o.s) < o.hx + pad && Math.abs(dx * o.s + dz * o.c) < o.hz + pad) g = o.y1; } }
    return g;
  }
  // push a vertical capsule out of solid sides; returns true on contact
  pushSides(p, r, feet, head, out) {
    let hit = false;
    for (const o of this.near(p.x, p.z)) {
      if (o.off || o.y1 <= feet || o.y0 >= head) continue; const dx = p.x - o.x, dz = p.z - o.z;
      if (o.r) { const d = Math.hypot(dx, dz), m = o.r + r; if (d < m) { const k = d > 1e-4 ? (m - d) / d : 0; p.x += dx * k; p.z += dz * k; hit = true; if (out) out.set(dx / (d || 1), 0, dz / (d || 1)); } }
      else { const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c, cx = clamp(lx, -o.hx, o.hx), cz = clamp(lz, -o.hz, o.hz); let ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez), m = r; if (d >= r) continue;
        if (d < 1e-4) { const px = o.hx - Math.abs(lx), pz = o.hz - Math.abs(lz); if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; m = px + r; } else { ex = 0; ez = Math.sign(lz) || 1; m = pz + r; } d = 1; } else { ex /= d; ez /= d; m = r - d; }
        p.x += (ex * o.c + ez * o.s) * m; p.z += (-ex * o.s + ez * o.c) * m; hit = true; if (out) out.set(ex * o.c + ez * o.s, 0, -ex * o.s + ez * o.c); }
    }
    return hit;
  }
  pushOut(p, r) { return this.pushSides(p, r, p.y - r * 0.5, p.y + r); }
  /* Move an upright body: b = { pos, vel, r, h, grounded }. Small substeps, slide along walls and steep ground,
   * stick to gentle slopes, step up kerbs. */
  move(b, dt, o = {}) {
    const p = b.pos, v = b.vel, n = Math.max(1, Math.ceil(Math.max(Math.hypot(v.x, v.z) * dt / 0.22, Math.abs(v.y) * dt / 0.4))), h = dt / n; b.hitWall = false;
    for (let k = 0; k < n; k++) {
      const was = b.grounded; p.x += v.x * h; p.z += v.z * h;
      if (this.pushSides(p, b.r, p.y + STEP_H, p.y + b.h, _w)) { const d = v.x * _w.x + v.z * _w.z; if (d < 0) { if (d < -5) b.hitWall = true; v.x -= _w.x * d; v.z -= _w.z * d; b.wall = 0.12; b.wallN = b.wallN || new V3(); b.wallN.copy(_w); } }
      // ground too steep to walk up pushes back like a wall
      for (let i = 0; i < 3; i++) { const hy = this.height(p.x, p.z); if (hy <= p.y + 0.04) break; this.normalAt(p.x, p.z, _w); if (_w.y > 0.6 && hy < p.y + STEP_H + 0.35) break; const l = Math.hypot(_w.x, _w.z) || 1, nx = _w.x / l, nz = _w.z / l, push = clamp((hy - p.y) * (_w.y / l), 0.01, 0.3); p.x += nx * push; p.z += nz * push; const d = v.x * nx + v.z * nz; if (d < 0) { if (d < -5) b.hitWall = true; v.x -= nx * d; v.z -= nz * d; } b.wall = 0.12; b.wallN = b.wallN || new V3(); b.wallN.set(nx, 0, nz); }
      if (!o.fly) v.y = Math.max(v.y - (o.grav === undefined ? GRAV : o.grav) * h, -42);
      p.y += v.y * h; if (v.y > 0) { const c = this.ceil(p.x, p.z); if (p.y < c && p.y + b.h > c) { p.y = c - b.h; v.y = Math.min(v.y, 0.5); } } const g = this.groundAt(p.x, p.z, p.y + STEP_H + Math.max(0, -v.y * h), b.r * 0.55); this.normalAt(p.x, p.z, _w); const steep = _w.y < 0.6 && g <= this.height(p.x, p.z) + 1e-4;
      if (p.y <= g && v.y <= 0.01) { if (steep) { const l = Math.hypot(_w.x, _w.z) || 1; p.y = g; v.x += (_w.x / l) * 26 * h; v.z += (_w.z / l) * 26 * h; v.y = Math.max(v.y, -9); b.grounded = false; } else { if (!b.grounded) b.landV = v.y; p.y = g; v.y = 0; b.grounded = true; } }
      else if (was && v.y <= 0.01 && p.y - g < 0.34 && !steep && !o.fly) { p.y = g; v.y = 0; b.grounded = true; }
      else b.grounded = false;
      if (b.wall > 0) b.wall -= h;
      if (b.bound) { const c = b.bound, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r - b.r - 0.15; if (d > m) { p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m; const q = (v.x * dx + v.z * dz) / d; if (q > 0) { if (q > 5) b.hitWall = true; v.x -= (dx / d) * q; v.z -= (dz / d) * q; } } }
    }
  }
  // a free spot indoors, away from p
  spot(R, p, far = 4) { let best = null, bs = -1; for (let i = 0; i < 26; i++) { const l = (Math.random() * 2 - 1) * (R.hx - 1.1), a = 1.2 + Math.random() * (R.hz * 2 - 2.4), d = a - R.hz, x = R.x - Math.sin(R.h) * d + Math.cos(R.h) * l, z = R.z - Math.cos(R.h) * d - Math.sin(R.h) * l, y = yAt(R, a), g = this.groundAt(x, z, y + 0.6); if (Math.abs(g - y) > 0.2 || this.near(x, z).some((o) => !o.off && o.y1 > y + 0.3 && o.y0 < y + 1.6 && (o.r ? Math.hypot(x - o.x, z - o.z) < o.r + 0.5 : Math.abs((x - o.x) * o.c - (z - o.z) * o.s) < o.hx + 0.5 && Math.abs((x - o.x) * o.s + (z - o.z) * o.c) < o.hz + 0.5))) continue; const q = Math.hypot(x - p.x, z - p.z), s = q < far ? q * 0.2 : 10 + Math.random() * 6 - q * 0.2; if (s > bs) { bs = s; best = { x, z, y }; } } return best || { x: R.x, z: R.z, y: R.y }; }
  // is there solid ground just ahead in this direction?
  // is there a floor here at all? And one to walk on all the way from a to b? And room to stand, away from walls and spikes?
  floor(x, z) { const b = this.baseY(x, z); return this.groundAt(x, z, b + 0.75) > b - 1.4; }
  walkable(a, b) { const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / 0.7); for (let i = 1; i < n; i++) if (!this.floor(a.x + (dx * i) / n, a.z + (dz * i) / n)) return false; return true; }
  roomy(x, z, r = 0.6) {
    if (this.edge(x, z) > -1.4 || !this.floor(x, z)) return false; const y = this.groundAt(x, z, this.baseY(x, z) + 0.75);
    for (const o of this.near(x, z)) { if (o.off || o.y1 <= y + 0.4 || o.y0 >= y + 1.8) continue; const dx = x - o.x, dz = z - o.z; if (o.r ? Math.hypot(dx, dz) < o.r + r : Math.abs(dx * o.c - dz * o.s) < o.hx + r && Math.abs(dx * o.s + dz * o.c) < o.hz + r) return false; }
    return !this.hazards.some((h) => { const dx = x - h.x, dz = z - h.z, c = Math.cos(h.h), s = Math.sin(h.h); return Math.abs(dx * c - dz * s) < h.w + r && Math.abs(dx * s + dz * c) < h.d + r; });
  }
  grounds() { const m = Math.max(...this.circles.map((c) => c.r)); return this.circles.filter((c) => c.r === m); } // the widest clearings
  safe(x, z, y) { return this.groundAt(x, z, y + 1) > y - 1.5; }
  // everything a blade or a boot could reach that answers back (a raised gate does not: it hangs where the paper door in front of it is). Returns the first one that did
  strike(P, reach, kind, arc = 0.6) {
    let best = null, bd = 1e9; for (const r of this.rigs) { if (!r.hit || r.dead || (r.k === 'door' && r.u > 0.5) || (r.x - P.pos.x) ** 2 + (r.z - P.pos.z) ** 2 > 49) continue; r.close(P.eye, _d); _d.sub(P.eye); const d = _d.length(); if (d > reach || d > bd) continue; const f = Math.hypot(_d.x, _d.z) || 1; if (d > 0.5 && (_d.x * P.fwd.x + _d.z * P.fwd.z) / f < arc) continue; r.close(P.eye, _e); const h = this.hitSeg(P.eye, _e, true); if (h && h.t < 0.9) continue; bd = d; best = r; } if (!best) return null; best.close(P.eye, _e); return best.hit(kind, P.fwd.clone(), _e.clone()) ? best : null;
  }
  // paper between two points gives way
  slit(a, b) { const d = b.clone().sub(a), l = d.length() || 1; d.divideScalar(l); let n = 0; for (const r of this.rigs) if (r.k === 'screen' && !r.dead) { const [a0, l0] = r.local(a), [a1, l1] = r.local(b); if (a0 * a1 > 0 || Math.abs(a.y - r.y) > 3) continue; const u = a0 / (a0 - a1 || 1), x = lerp(l0, l1, u); if (Math.abs(x) < r.w / 2) { r.burst(d.clone(), a.clone().lerp(b, u)); n++; } } return n; }
  // somewhere no sane person would walk just now
  hot(x, z) { for (const r of this.rigs) if (r.burns && Math.abs(r.x - x) < 6 && Math.abs(r.z - z) < 6 && r.burns(x, z)) return true; return false; }
  /* Which way to walk to get from one place to another when there are walls in between: along the road. */
  toward(a, b) { const P = this.path; let i = 0, j = 0, da = 1e9, db = 1e9; for (let k = 0; k < P.length; k++) { const p = P[k], y = (p.y - a.y) ** 2, q = (p.x - a.x) ** 2 + (p.z - a.z) ** 2 + y * 2, r = (p.x - b.x) ** 2 + (p.z - b.z) ** 2 + (p.y - b.y) ** 2 * 2; if (q < da) { da = q; i = k; } if (r < db) { db = r; j = k; } } if (Math.abs(i - j) < 2) return b; return P[da > 3 ? i : i + Math.sign(j - i) * Math.min(3, Math.abs(j - i))]; }
  // first solid along a segment: { t, n } or null
  // free: look past anything that breaks
  hitSeg(a, b, free) {
    const d = _d.subVectors(b, a), L = d.length(), n = Math.max(1, Math.ceil(L / 0.3)); let pt = 0;
    for (let i = 1; i <= n; i++) { const t = i / n; _w.copy(a).addScaledVector(d, t); let inside = _w.y < this.height(_w.x, _w.z), o = null; if (!inside) { const c = this.ceil(_w.x, _w.z); if (_w.y > c && _w.y < c + 0.7) inside = true; } if (!inside) for (const s of this.near(_w.x, _w.z)) { if (s.off || (free && s.rig) || _w.y > s.y1 || _w.y < s.y0) continue; const dx = _w.x - s.x, dz = _w.z - s.z; if (s.r ? dx * dx + dz * dz < s.r * s.r : Math.abs(dx * s.c - dz * s.s) < s.hx && Math.abs(dx * s.s + dz * s.c) < s.hz) { inside = true; o = s; break; } } if (inside) return { t: (pt + t) / 2, solid: o }; pt = t; }
    return null;
  }
  // ---------- scenery ----------
  mat(k, make) { this.mats = this.mats || {}; return this.mats[k] || (this.mats[k] = this.own1(make())); }
  geo(k, make) { this.geos = this.geos || {}; return this.geos[k] || (this.geos[k] = this.own1(make())); }
  solidGeo(k, fn, ...a) { return this.geo('b' + k + a.join(), () => { const b = new GB(); fn(b, this.t.c, ...a); return b.build(); }); }
  innerMat() { return this.mat('inner', () => uber({ detail: 0.8, bump: 0.008, tone: 0.55, rim: 0.05, grain: 0.75 })); }
  propMat(x, z) { return this.roomAt(x, z) ? this.innerMat() : this.mat('prop', () => uber({ detail: 0.7, bump: 0.012, tone: 0.65, rim: 0.12, snow: this.t.snow ? 0.9 : 0 })); }
  place(sc, k, x, z, ry, s = 1, y = null) {
    const m = this.propMat(x, z), gy = y === null ? this.groundAt(x, z, this.baseY(x, z) + 0.6) : y; sc.add(k + (m === this.mats.inner ? 'i' : ''), this.solidGeo(k, Build[k]), m, x, gy, z, ry, s); return gy;
  }
  items() {
    const sc = this.sc = new Scatter(), c = this.t.c; this.mat('prop', () => uber({ detail: 0.7, bump: 0.012, tone: 0.65, rim: 0.12, snow: this.t.snow ? 0.9 : 0 }));
    for (const it of this.b.items) {
      const m = this.propMat(it.x, it.z), inn = m === this.mats.inner ? 'i' : ''; let y = (it.y === null ? this.groundAt(it.x, it.z, this.baseY(it.x, it.z) + 0.6) : it.y) + (it.dy || 0);
      const h = it.h || 0, sn = Math.sin(h), cs = Math.cos(h), off = (a, l) => [it.x - sn * a + cs * l, it.z - cs * a - sn * l];
      switch (it.k) {
        case 'pillar': sc.add('pillar' + it.r, this.solidGeo('pillar', Build.pillar, it.r), m, it.x, y, it.z, hash2(it.x, it.z) * 6); this.cyl(it.x, it.z, it.r * 1.02, y - 30, y); break;
        case 'plank': sc.add('plank' + it.l, this.solidGeo('plank', Build.plank, it.l, it.w), m, it.x, y, it.z, h); this.box(it.x, it.z, it.w / 2, it.l / 2, y - 0.3, y, h); for (const e of [1, -1]) { const [x, z] = off(0, e * it.w * 0.49); this.box(x, z, 0.06, it.l / 2 - 0.3, y - 0.3, y + 0.95, h); } break;
        case 'spikes': sc.add('spikes' + it.w + it.d, this.solidGeo('spikes', Build.spikes, it.w, it.d), m, it.x, y, it.z, h); break;
        case 'gate': sc.add('gate', this.solidGeo('gate', Build.gate), m, it.x, y, it.z, h + Math.PI); for (const e of [1, -1]) { const [x, z] = off(0, e * 3.25); this.box(x, z, 0.4, 0.4, y - 1, y + 5, h); } for (const e of [1, -1]) { const [x, z] = off(-1.4, e * 4.3); this.lamp(x, z, 2, h, sc); } break;
        case 'torii': { const s = it.s || 1; sc.add('torii' + inn, this.solidGeo('torii', Build.torii), m, it.x, y, it.z, h, s); for (const e of [1, -1]) { const [x, z] = off(0, e * 2.28 * s); this.cyl(x, z, 0.27 * s, y - 1, y + 5 * s).face = 0.2 * s; } break; }
        case 'shrine': sc.add('shrine', this.solidGeo('shrine', Build.shrine), m, it.x, y, it.z, h); this.box(it.x, it.z, 0.95, 0.85, y - 1, y + 3, h); this.lampPts.push({ x: it.x + sn * 0.0 - Math.sin(h) * 1.1, y: y + 1.6, z: it.z - Math.cos(h) * 1.1, k: 1.1 }); break;
        case 'andon': case 'chochin': case 'candles': { const hung = it.k === 'chochin'; sc.add(it.k + inn, this.solidGeo(it.k, Build[it.k]), m, it.x, y, it.z, h + (it.ry || 0), it.s || 1, { shadow: !hung }); this.lampPts.push({ x: it.x, y: y + (hung ? 0 : it.k === 'andon' ? 0.75 : 1.15), z: it.z, k: it.lk || (hung ? 1.2 : 1), col: hung ? '#ff8a50' : null }); if (it.k === 'andon') this.cyl(it.x, it.z, 0.2, y - 1, y + 0.95); if (it.k === 'candles') this.box(it.x, it.z, 0.66, 0.16, y - 1, y + 0.9, h + (it.ry || 0)); break; }
        case 'timber': case 'dais': case 'rails': case 'icicles': case 'shimenawa': { const a = it.args || []; sc.add(it.k + a.join() + inn, this.solidGeo(it.k, Build[it.k], ...a), m, it.x, y, it.z, h + (it.ry || 0)); if (it.k === 'dais') { this.box(it.x, it.z, (a[0] || 7) / 2, (a[1] || 4) / 2, y - 1, y + 0.3, h); this.box(it.x - sn * -(a[1] || 4) * 0.08, it.z - cs * -(a[1] || 4) * 0.08, (a[0] || 7) * 0.35, (a[1] || 4) * 0.35, y - 1, y + 0.54, h); } if (it.k === 'timber') for (const e of [1, -1]) { const [x, z] = off(0, (e * (a[0] || 5)) / 2); this.cyl(x, z, 0.16, y - 1, y + 3); } break; }
        case 'stoneLantern': case 'paperLantern': this.lamp(it.x, it.z, it.k === 'stoneLantern' ? 1 : 2, h, sc); break;
        case 'hall': case 'keep': { const keep = it.k === 'keep', w = it.w || (keep ? 13 : 11), d = it.d || (keep ? 10 : 7); for (const [e, f] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]]) { const [x, z] = off((e * d) / 2, (f * w) / 2); y = Math.min(y, this.height(x, z)); } const g = this.solidGeo('hall', Build.hall, w, d, keep ? it.tiers || 4 : 1); sc.add(it.k, g, m, it.x, y, it.z, h + Math.PI, 1); this.box(it.x, it.z, w / 2 + (keep ? 1.7 : 0.8), d / 2 + (keep ? 1.7 : 0.8), y - 2, y + 12, h); for (const e of [1, -1]) { const [x, z] = off(-d / 2 - 1.5, e * 2.4); this.lampPts.push({ x, y: y + 2.4, z, k: 1.3 }); } break; }
        case 'wall': { const l = it.l || 6, g = this.solidGeo('wall', Build.wall, l, it.t || 3.4); sc.add('wall' + l + it.t, g, m, it.x, y, it.z, h + (it.ry || 0)); this.box(it.x, it.z, l / 2, 0.55, y - 2, y + 4, h + (it.ry || 0)).face = (h2) => (h2 - y > 1.38 ? 0.257 : 0.58 - 0.06 * clamp(Math.floor((h2 - y + 0.19) / 0.48), 0, 2)); break; }
        case 'column': { const g = this.solidGeo('column', Build.column, it.t || 4, it.broken); sc.add('column' + it.t + it.broken + inn, g, m, it.x, y, it.z, h, 1); this.cyl(it.x, it.z, 0.46, y - 1, y + (it.t || 4) + 0.6).face = 0.336; break; }
        case 'hut': sc.add('hut', this.solidGeo('hut', Build.hut, true), m, it.x, y, it.z, h + (it.ry || 0)); this.box(it.x, it.z, 3.1, 2.4, y - 1, y + 2.6, h + (it.ry || 0)); if (it.fire !== false) { this.fires.push({ x: it.x, y: y + 0.4, z: it.z, s: 1.6 }, { x: it.x + 1.6, y: y + 1.5, z: it.z - 0.8, s: 1 }); this.lampPts.push({ x: it.x, y: y + 2.2, z: it.z, k: 2.6, fire: true }); } break;
        case 'banner': this.banner(sc, m, it.x, y, it.z, h + (it.ry || 0)); break;
        case 'fire': sc.add('fire' + inn, this.solidGeo('fireBowl', (b) => { b.mat('#1c1716', 0.6, 0.6).cyl(0.2, 0.36, 0.3, 0, 0.95, 0, 0, 0, 0, 10).mat('#ff7a2a', 0.8, 0, 5).cyl(0.3, 0.3, 0.02, 0, 1.08, 0); for (let i = 0; i < 3; i++) { const a = i * 2.094; b.mat('#1c1716', 0.6, 0.6).rod([Math.cos(a) * 0.4, -0.1, Math.sin(a) * 0.4], [Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18], 0.03, 0.03, 6); } }), m, it.x, y, it.z, 0); this.cyl(it.x, it.z, 0.35, y - 1, y + 1.2); this.fires.push({ x: it.x, y: y + 1.1, z: it.z, s: 0.75 }); this.lampPts.push({ x: it.x, y: y + 1.7, z: it.z, k: 1.6, fire: true }); break;
        case 'rockbig': { const s = it.s || 2, g = this.geo('rock' + (it.v || 0), () => rockGeo(it.v || 0)); sc.add('rk' + (it.v || 0), g, this.rockMat(), it.x, y + s * 0.2, it.z, h + (it.ry || 0), s); this.cyl(it.x, it.z, s * 0.85, y - 2, y + s * 1.05); break; }
        default: { sc.add(it.k + inn, this.solidGeo(it.k, Build[it.k]), m, it.x, y, it.z, h + (it.ry || 0), it.s || 1); const F = FOOT[it.k], S = it.s || 1; if (Array.isArray(F)) { this.box(it.x, it.z, F[0] * S, F[1] * S, y - 1, y + (TOP[it.k] || 2.2) * S, h + (it.ry || 0)).face = F[1]; break; } if (F) { this.cyl(it.x, it.z, F * S, y - 1, y + (TOP[it.k] || 2) * S); if (it.k === 'furnace') this.lampPts.push({ x: it.x - sn * -1.6, y: y + 1.3, z: it.z - cs * -1.6, k: 2.4, fire: true }); break; } const r = { fence: 0, sign: 0.2, grave: 0.36, barrel: 0.36, stump: 0.42, foxStatue: 0.5, brokenPost: 0.2 }[it.k]; if (r) this.cyl(it.x, it.z, r, y - 1, y + 1.4); }
      }
    }
    for (const c2 of this.circles) c2.done = true; void c;
  }
  rockMat() { return this.mat('rock', () => terrainMaterial(this.t)); } // same shader as the ground, so boulders belong to it: moss, snow and lava included
  lamp(x, z, kind, h, sc) { const k = kind === 1 ? 'stoneLantern' : 'paperLantern', y = this.place(sc || this.sc, k, x, z, h); this.cyl(x, z, kind === 1 ? 0.3 : 0.12, y - 1, y + (kind === 1 ? 2 : 2.6)); this.lampPts.push({ x: x + (kind === 1 ? 0 : 0.55 * Math.cos(h)), y: y + (kind === 1 ? 1.5 : 2.1), z: z - (kind === 1 ? 0 : 0.55 * Math.sin(h)), k: kind === 1 ? 0.8 : 1 }); }
  banner(sc, m, x, y, z, h) { sc.add('banner', this.solidGeo('banner', Build.banner), m, x, y, z, h); sc.add('cloth', this.geo('cloth', () => bannerCloth(this.t.banner || '#8a1a20', this.t.mon)), this.mat('cloth', () => uber({ wind: true, side: THREE.DoubleSide, rim: 0.1 })), x, y, z, h); }
  scenery() {
    const t = this.t, sc = this.sc, R = mulberry32(77), P = this.all, N = new V3(), leaf = {}, m = this.mat('prop');
    const bark = this.mat('bark', () => uber({ detail: 1.6, bump: 0.03, tone: 0.8, rim: 0.12, snow: t.snow ? 0.8 : 0 }));
    const tree = (kind, x, z, s) => { const v = Math.floor(R() * 3), T = this.geo('tree' + kind + v, () => { const q = treeGeo(kind, v + 1); q.dispose = () => { q.wood.dispose(); if (q.leaves) q.leaves.dispose(); }; return q; }), y = this.height(x, z) - 0.15, ry = R() * TAU; sc.add('w' + kind + v, T.wood, kind === 'bamboo' ? this.mat('culm', () => { const c = uber({ detail: 2, bump: 0.002, tone: 0.5, rim: 0.3 }); c.u.uTint.value.set(t.culm || '#5d7d3a'); return c; }) : bark, x, y, z, ry, s); if (T.leaves) { const lk = kind + Math.floor(R() * 2); sc.add('l' + lk + v, T.leaves, this.mat('leaf' + lk, () => foliageMaterial(kind, t.leaf[lk.endsWith('0') ? 0 : 1], { snow: t.snow && kind === 'pine' ? 1 : 0, thru: t.thru })), x, y, z, ry, s); } leaf[kind] = 1; if (this.edge(x, z) < 6) this.cyl(x, z, (kind === 'bamboo' ? 0.1 : 0.32) * s, y - 1, y + 5); };
    for (const q of this.b.groves) tree(q.kind, q.x, q.z, q.s); for (const o of this.zones) if (o.r) this.ice(o);
    // everything grows along the road: sample positions beside the path
    for (let i = 0; i < P.length; i++) {
      const p = P[i], cs = Math.cos(p.h), sn = Math.sin(p.h); if (p.rm !== undefined || (p.cv && !t.caveGrow)) continue;
      for (const e of [1, -1]) for (const [kind, dens, d0, d1, s0 = 0.8, s1 = 1.3] of t.plants) {
        if (R() > dens) continue; const d = p.w + lerp(d0, d1, Math.pow(R(), 1.5)), a = R() - 0.5, x = p.x + cs * d * e - sn * a, z = p.z - sn * d * e - cs * a, ed = this.edge(x, z); if (ed < d0 * 0.8 || this.I[this.idx(x, z)] || (this.near(x, z).length && this.near(x, z).some((o) => o.wall)) || x < this.ox + 2 || z < this.oz + 2 || x > this.ox + this.nx - 3 || z > this.oz + this.nz - 3) continue;
        this.normalAt(x, z, N); const y = this.height(x, z), s = lerp(s0, s1, R()); if (y < this.baseY(x, z) - 14 || (t.water !== undefined && y < t.water + 0.3)) continue;
        if (kind === 'rock') { const v = Math.floor(R() * 4), g = this.geo('rock' + v, () => rockGeo(v)), q = s * (0.5 + R() * 0.9); sc.add('rk' + v, g, this.rockMat(), x, y + q * 0.1, z, R() * 6, q, { rx: (R() - 0.5) * 0.5, sy: 0.6 + R() * 0.6 }); if (ed < 5 && q > 0.5) this.cyl(x, z, q * 0.8, y - 1, y + q * 0.7); }
        else if (treeKinds.has(kind)) { if (N.y > 0.5) tree(kind, x, z, s); }
        else if (N.y > 0.72) { if (kind === 'banner') this.banner(sc, m, x, y, z, p.h + (e > 0 ? Math.PI : 0)); else if (kind === 'stoneLantern' || kind === 'paperLantern') this.lamp(x, z, kind === 'stoneLantern' ? 1 : 2, p.h + (e > 0 ? Math.PI : 0)); else { this.place(sc, kind, x, z, kind === 'fence' ? p.h + Math.PI / 2 : R() * 6, s); if (kind !== 'fence') this.cyl(x, z, 0.35 * s, y - 1, y + 1); } }
      }
    }
    // stone steps where the road climbs
    const st = this.geo('step', () => { const b = new GB(); const Q = mulberry32(2); for (let i = 0; i < 5; i++) b.mat(this.t.c.stone, 0.92).box(0.195, 0.3, 0.52, (i - 2) * 0.2, -0.15 + (Q() - 0.5) * 0.02, 0, (Q() - 0.5) * 0.03, 0, (Q() - 0.5) * 0.03, 0.025); return b.build(); });
    for (let i = 1; i < P.length; i++) if (P[i].kind === 'steps' && !P[i].cut) for (const k of [0.25, 0.75]) { const a = P[i - 1], b = P[i]; sc.add('step', st, m, lerp(a.x, b.x, k), lerp(a.y, b.y, k) + 0.1, lerp(a.z, b.z, k), b.h, 1, { sx: Math.min(b.w * 1.25, 5.2) }); }
    sc.build(this.group);
  }
  ice(o) { // follows the ground a finger's breadth above it
    const n = 26, g = this.own1(new THREE.RingGeometry(0.01, o.r, 72, n).rotateX(-Math.PI / 2)), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z), w = d > o.r - 0.6 ? 1 + (vnoise(x * 0.9 + 7, z * 0.9) - 0.5) * 0.14 : 1; p.setXYZ(i, x * w, this.height(o.x + x * w, o.z + z * w) - o.y + (d > o.r - 0.1 ? -0.03 : 0.035), z * w); } g.computeVertexNormals();
    const b = new GB(); b.mat('#5f8fb0', 0.06, 0.1).add(g, 0, 0, 0); const m = new THREE.Mesh(this.own1(b.build()), this.mat('rink', () => uber({ detail: 0.5, bump: 0.002, tone: 0.55, rim: 0.5, env: 1.6 }))); m.position.set(o.x, o.y, o.z); m.receiveShadow = true; this.group.add(m);
  }
  grass() {
    const t = this.t; this.grassG = new THREE.Group(); this.group.add(this.grassG); if (!t.grass) return;
    const g = this.geo('grass', () => grassGeo(t.grass.kind)), mat = this.mat('grass', () => grassMaterial(new THREE.Color(t.grass.root).lerp(new THREE.Color(t.ground), 0.6), t.grass.tip)), R = mulberry32(5), S = 13, cells = new Map(), N = new V3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    const n = Math.round(this.nx * this.nz * (t.grass.d || 2.4) * Gfx.T.grass);
    for (let i = 0; i < n; i++) {
      const x = this.ox + 1 + R() * (this.nx - 3), z = this.oz + 1 + R() * (this.nz - 3), d = this.edge(x, z); if (d > 26 || d < -9) continue;
      if (R() > smooth(-3.6, 0.2, d + (vnoise(x * 0.4, z * 0.4) - 0.5) * 5) || R() < smooth(8, 26, d)) continue; this.normalAt(x, z, N); if (N.y < 0.74) continue; const y = this.height(x, z); if (y < this.baseY(x, z) - 6 || (t.water !== undefined && y < t.water)) continue;
      if (this.I[this.idx(x, z)] || (this.near(x, z).length && this.groundAt(x, z) > y + 0.05) || this.zones.some((o) => o.r && Math.hypot(o.x - x, o.z - z) < o.r)) continue;
      const k = Math.floor(x / S) + ',' + Math.floor(z / S); if (!cells.has(k)) cells.set(k, []); const s = 0.7 + R() * 0.75; cells.get(k).push(M.clone().compose(new V3(x, y - 0.03, z), Q.setFromEuler(E.set(-N.z * -0.6, R() * TAU, -N.x * 0.6)).clone(), new V3(s, s * (0.8 + vnoise(x * 0.12, z * 0.12) * 0.7), s)));
    }
    for (const l of cells.values()) { const m = new THREE.InstancedMesh(g, mat, l.length); l.forEach((q, i) => m.setMatrixAt(i, q)); m.computeBoundingSphere(); m.receiveShadow = true; m.matrixAutoUpdate = false; this.grassG.add(m); }
  }
  water() {
    const g = this.own1(new THREE.PlaneGeometry(this.nx + 300, this.nz + 300, 1, 1).rotateX(-Math.PI / 2)), t = this.t;
    const m = this.own1(new THREE.ShaderMaterial({ uniforms: { ...fogUniforms(), uTime: U.uTime, uNoise: U.uNoise, uDeep: { value: new THREE.Color(t.waterCol || '#06181c') }, uSky: { value: new THREE.Color(t.skyMid) }, uMoon: { value: new THREE.Color(t.moon) } }, vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uDeep, uSky, uMoon; ${FOG_GLSL}
      void main() { vec3 ray = vW - cameraPosition, v = normalize(ray); float d = length(ray); vec2 p = vW.xz; vec2 g = texture2D(uNoise, p * 0.05 + uTime * 0.012).rg + texture2D(uNoise, p * 0.13 - uTime * 0.02).gr - 0.93; vec2 g2 = texture2D(uNoise, p * 0.4 + uTime * 0.05).rg - 0.47;
        vec3 n = normalize(vec3((g.x + g2.x * 0.4) * 0.22, 1.0, (g.y + g2.y * 0.4) * 0.22)); vec3 r = reflect(v, n); float f = 0.04 + 0.96 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
        vec3 c = mix(uDeep, mix(uSky * 1.3, uFogCol * 1.4, smoothstep(0.5, 0.0, r.y)), f); c += uMoon * pow(max(dot(r, uSunDir), 0.0), 220.0) * 14.0 + uFogSun * pow(max(dot(r, uSunDir), 0.0), 12.0) * 0.5; vec4 fg = fogAt(ray, cameraPosition.y); gl_FragColor = vec4(mix(c, fg.rgb, fg.a), 1.0); }` }));
    const w = new THREE.Mesh(g, m); w.position.set(this.ox + this.nx / 2, t.water, this.oz + this.nz / 2); w.updateMatrix(); w.matrixAutoUpdate = false; this.group.add(w);
  }
  lava() {
    const m = new THREE.Mesh(this.own1(new THREE.PlaneGeometry(this.nx + 240, this.nz + 240, 1, 1).rotateX(-Math.PI / 2)), this.mat('lava', lavaMaterial)); m.position.set(this.ox + this.nx / 2, this.t.lava, this.oz + this.nz / 2); m.updateMatrix(); m.matrixAutoUpdate = false; this.group.add(m);
    for (let i = 4; i < this.path.length; i += 7) { const p = this.path[i]; if (p.L > 0 && p.R > 0 && !p.gap) continue; const e = p.R <= 0 ? 1 : -1, q = p.w + 4; this.lampPts.push({ x: p.x + Math.cos(p.h) * q * e, y: Math.max(this.t.lava + 1.5, p.y - 3), z: p.z - Math.sin(p.h) * q * e, k: 2.2, fire: true, dim: true }); }
  }
  // ---------- weather: a box of particles that wraps around the camera, animated entirely on the GPU ----------
  weather() {
    const w = this.t.weather; if (!w) return; const n = Math.round(w.n * (0.4 + 0.6 * Gfx.T.grass)), g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    const K = { ember: 0, ash: 1, firefly: 2, snow: 3, petal: 4, rain: 5, leaf: 6 }[w.k];
    const m = this.own1(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: K === 0 || K === 2 ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide, defines: { K },
      uniforms: { ...fogUniforms(), ...skyUniforms(), uTime: U.uTime, uWind: U.uWind, uGust: U.uGust, uCol: { value: new THREE.Color(w.col).multiplyScalar(w.glow || 1) }, uMap: { value: K === 4 || K === 6 ? Tex.petal : Tex.soft }, uSize: { value: w.size || 0.04 }, uSun: U.uSunCol },
      vertexShader: `attribute vec4 aS; uniform float uTime, uSize, uGust; uniform vec3 uWind; uniform sampler2D uSkyMap; uniform vec4 uSkyP; varying vec2 vUv; varying float vA; varying vec3 vRay;
        void main() { vUv = uv; vec3 box = vec3(34.0, 17.0, 34.0); float sp = 0.6 + aS.w * 0.8; vec3 vel;
          #if K == 0
            vel = vec3(uWind.x * 1.2, 0.9 * sp, uWind.z * 1.2);
          #elif K == 1 || K == 3
            vel = vec3(uWind.x * (1.3 + uGust * 9.0), -0.9 * sp, uWind.z * (1.3 + uGust * 9.0));
          #elif K == 2
            vel = vec3(0.12, 0.05, 0.1) * (sp - 1.0);
          #elif K == 5
            vel = vec3(uWind.x * 3.0, -19.0 * sp, uWind.z * 3.0);
          #else
            vel = vec3(uWind.x * 1.5, -0.75 * sp, uWind.z * 1.5);
          #endif
          vec3 p = aS.xyz * box + vel * uTime; float ph = aS.w * 40.0;
          #if K != 5
            p += vec3(sin(uTime * 0.9 * sp + ph), sin(uTime * 0.7 + ph * 2.0) * 0.4, cos(uTime * 0.8 * sp + ph * 1.3)) * (K == 2 ? 1.3 : 0.5);
          #endif
          vec3 rel = mod(p - cameraPosition, box) - box * 0.5; vec3 c = cameraPosition + rel; vec4 mv = viewMatrix * vec4(c, 1.0); float d = -mv.z; float s = uSize * (0.6 + aS.x * 0.8);
          #if K == 5
            vec3 dv = (viewMatrix * vec4(normalize(vel), 0.0)).xyz; vec2 dir = normalize(dv.xy + 1e-4); vec2 sd = vec2(-dir.y, dir.x); mv.xyz += vec3(sd * position.x * 0.007 * (1.0 + d * 0.12), 0.0) + dv * position.y * 0.62;
          #elif K == 4 || K == 6
            float a = uTime * (1.5 + aS.y * 2.0) + ph, b2 = uTime * 1.1 + ph * 1.7; vec2 q = position.xy; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.y *= 0.35 + 0.65 * abs(sin(b2)); mv.xy += q * s;
          #else
            mv.xy += position.xy * s;
          #endif
          vA = smoothstep(0.35, 1.2, d) * smoothstep(17.0, 11.0, length(rel.xz)); vec2 sk = texture2D(uSkyMap, (c.xz - uSkyP.xy) * uSkyP.zw).rg; if (sk.r < 0.985 && c.y < sk.g + 0.3) vA = 0.0; // not under a roof
          #if K == 2
            vA *= pow(0.5 + 0.5 * sin(uTime * (0.8 + aS.y) + ph), 3.0);
          #elif K == 0
            vA *= 0.6 + 0.4 * sin(uTime * 9.0 + ph);
          #endif
          vRay = c - cameraPosition; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; varying float vA; varying vec3 vRay; uniform vec3 uCol, uSun; uniform sampler2D uMap; ${FOG_GLSL}
        void main() { vec4 t = texture2D(uMap, vUv); vec4 fg = fogAt(vRay, cameraPosition.y); float a;
          #if K == 5
            a = smoothstep(0.5, 0.0, abs(vUv.x - 0.5)) * smoothstep(0.0, 0.3, vUv.y) * 0.30 * vA; gl_FragColor = vec4(uCol, a * (1.0 - fg.a));
          #elif K == 0 || K == 2
            a = t.a * t.a * vA; gl_FragColor = vec4(uCol * (0.4 + 1.6 * t.a), a * (1.0 - fg.a));
          #else
            a = t.a * vA; if (a < 0.02) discard; float bl = pow(max(dot(normalize(vRay), uSunDir), 0.0), 3.0); gl_FragColor = vec4(mix(uCol * (0.45 + uSun * 0.5 + bl * uSun), fg.rgb, fg.a), a * 0.9);
          #endif
        }` }));
    const q2 = new THREE.Mesh(g, m); q2.frustumCulled = false; q2.renderOrder = 60; this.group.add(q2);
  }
  // ---------- the spirit barrier that closes a fight in ----------
  barrierMesh() {
    const g = this.own1(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true)); this.barU = { uK: { value: 0 }, uTime: U.uTime, uNoise: U.uNoise, uCol: { value: new THREE.Color(1, 0.15, 0.1) }, uPlayer: U.uPlayer, uR: { value: 10 } };
    const m = this.own1(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.barU, vertexShader: 'varying vec3 vW; varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; varying vec2 vUv; uniform float uK, uTime, uR; uniform vec3 uCol, uPlayer; uniform sampler2D uNoise;
        void main() { float a = vUv.x * uR * 0.55, y = vUv.y; float n = texture2D(uNoise, vec2(a * 0.28, y * 0.6 - uTime * 0.22)).r, n2 = texture2D(uNoise, vec2(a * 0.7 + 0.3, y * 1.4 - uTime * 0.5)).r;
          float f = smoothstep(0.35, 0.95, n * 0.6 + n2 * 0.55 + (0.36 - y * 1.05)); float d = distance(vW, uPlayer), near = smoothstep(9.0, 1.5, d); float g = pow(1.0 - y, 5.0) * 1.1 + f * (0.20 + near * 0.8);
          float ln = smoothstep(0.93, 1.0, abs(fract(a * 0.5) * 2.0 - 1.0)) * near * 0.35 * (1.0 - y); gl_FragColor = vec4(uCol * (g + ln) * mix(1.25, 2.2, smoothstep(1.0, 12.0, d)), clamp((g + ln) * uK, 0.0, 1.0)); }` }));
    this.bar = new THREE.Mesh(g, m); this.bar.visible = false; this.bar.renderOrder = 55; this.group.add(this.bar);
  }
  setBarrier(c, col) { this.barC = c; if (c) { this.bar.position.set(c.x, c.y + 1.9, c.z); this.bar.scale.set(c.r, 5, c.r); this.barU.uR.value = c.r * TAU; if (col) { const q = this.barU.uCol.value.set(col), l = q.r * 0.3 + q.g * 0.6 + q.b * 0.1; q.multiplyScalar(Math.min(1, 0.3 / l)); } this.bar.visible = true; } }
  update(dt, cam, fx) {
    this.time += dt; if (this.bar) { const k = this.barU.uK; k.value += ((this.barC ? 1 : 0) - k.value) * damp(4, dt); if (!this.barC && k.value < 0.01) this.bar.visible = false; }
    this.lights(dt, cam.position); for (const r of this.rigs) if (r.draw) r.draw(dt, cam, fx);
    if (fx) for (const f of this.fires) { const d = Math.hypot(f.x - cam.position.x, f.z - cam.position.z); if (d < 42 && Math.random() < dt * 34 * f.s) fx.flame(f.x + (Math.random() - 0.5) * 0.5 * f.s, f.y, f.z + (Math.random() - 0.5) * 0.5 * f.s, f.s); }
  }
  lights(dt, p) { // the nearest lamps get the real point lights, cross-fading as you walk
    const L = Gfx.lamps; for (const l of this.lampPts) l.d = (l.x - p.x) ** 2 + (l.z - p.z) ** 2 + (l.y - p.y) ** 2;
    const best = this.lampPts.slice().sort((a, b) => a.d - b.d).slice(0, L.length); for (const l of L) if (l.src && !best.includes(l.src)) { l.intensity -= dt * 40; if (l.intensity <= 0) { l.intensity = 0; l.src = null; } }
    for (const b of best) if (!L.some((l) => l.src === b)) { const f = L.find((l) => !l.src); if (f) { f.src = b; f.position.set(b.x, b.y, b.z); f.color.set(b.col || (b.fire ? '#ff8a3a' : Gfx.lampCol)); f.intensity = 0; } }
    L.forEach((l, i) => { if (l.src && best.includes(l.src)) { const fl = 0.86 + 0.14 * Math.sin(this.time * (l.src.fire ? 11 : 5) + i * 2) * Math.sin(this.time * 7.3 + i), t = 17 * l.src.k * fl * (this.t.lampK || 1); l.intensity += (t - l.intensity) * damp(5, dt); } });
  }
  dispose() { if (U.uSkyMap.value === this.skyT) Gfx.openSky(); for (const r of this.rigs) if (r.dispose) r.dispose(); for (const l of Gfx.lamps) { l.src = null; l.intensity = 0; } if (this.group.parent) this.group.parent.remove(this.group); this.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); for (const o of this.own) if (o.dispose) o.dispose(); }
}
export const CAVE = { cave: true, y: 0 };
const NONE = [], _w = new V3(), _d = new V3(), _e = new V3(), treeKinds = new Set(['pine', 'dead', 'bamboo', 'maple', 'sakura']);
export { yawOf };
