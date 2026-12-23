/* Ragdolls: verlet particles at the joints, with the rigid body parts hung between them. A blade can go through one
 * at any angle: slice() divides the skeleton along the plane of the cut, hides what lies beyond it on each side, and
 * closes both halves with raw faces that bleed. */
import * as THREE from 'three';
import { clamp, lerp, rand, Settings } from './util.js';
import { uber } from './gfx.js';
import { cutMat, freeCut, Meat, MEAT, Guts } from './gore.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';

const V3 = THREE.Vector3, Qt = THREE.Quaternion, M4 = THREE.Matrix4;
const _a = new V3(), _b = new V3(), _c = new V3(), _x = new V3(), _y = new V3(), _z = new V3(), _n = new V3(), _s = new V3(), _p = new V3(), _q = new Qt(), _q2 = new Qt(), _m = new M4(), _m2 = new M4();
export const CUT = { head: 1, armR: 2, armL: 4, waist: 8, legR: 16, legL: 32 };
const TRUNK = ['neck', 'hip', 'shR', 'shL', 'hpR', 'hpL'];
const BONES = [['neck', 'shR'], ['neck', 'shL'], ['shR', 'shL'], ['neck', 'hip'], ['shR', 'hpR'], ['shL', 'hpL'], ['shR', 'hpL'], ['shL', 'hpR'], ['hpR', 'hpL'], ['hip', 'hpR'], ['hip', 'hpL'], ['neck', 'head'], ['head', 'shR'], ['head', 'shL'], ['shR', 'elR'], ['elR', 'haR'], ['shL', 'elL'], ['elL', 'haL'], ['hpR', 'knR'], ['knR', 'anR'], ['hpL', 'knL'], ['knL', 'anL']];
// soft limits keep knees and elbows from folding through the body
const SOFT = [['hpR', 'anR', 0.42], ['hpL', 'anL', 0.42], ['shR', 'haR', 0.24], ['shL', 'haL', 0.24], ['knR', 'knL', 0.16], ['head', 'hip', 0.55], ['elR', 'hpR', 0.18], ['elL', 'hpL', 0.18], ['knR', 'neck', 0.45], ['knL', 'neck', 0.45]];
const HANG = { uaR: ['shR', 'elR', 'chest'], uaL: ['shL', 'elL', 'chest'], faR: ['elR', 'haR', 'uaR'], faL: ['elL', 'haL', 'uaL'], thR: ['hpR', 'knR', 'hips'], thL: ['hpL', 'knL', 'hips'], shR: ['knR', 'anR', 'thR'], shL: ['knL', 'anL', 'thL'], ftR: ['anR', 'knR', 'shR'], ftL: ['anL', 'knL', 'shL'] };
const ROOT = { elR: 'shR', haR: 'shR', elL: 'shL', haL: 'shL', knR: 'hpR', anR: 'hpR', knL: 'hpL', anL: 'hpL', head: 'neck' };
const SLIM = { [MEAT.chest]: 0.86, [MEAT.ua]: 0.84, [MEAT.fa]: 0.88 }; // where women are slighter than the raw faces allow for: with bare skin there, too wide a cut would stick out
const kindOf = (n) => (n.length === 3 ? n.slice(0, 2) : n);

// ---------- one body part ----------
export class Piece {
  constructor(fig, n, mesh, W) { this.f = fig; this.n = n; this.m = mesh; this.W = W; this.k = MEAT[kindOf(n)] || 0; this.clips = []; this.caps = []; this.own = false; }
  // keep only the side of the plane that n (in this part's own space) points to
  clip(n, w, face = true) {
    if (this.clips.length > 2) return; const L = n.length(), p = new THREE.Vector4(n.x / L, n.y / L, n.z / L, w / L); if (!this.mat) { this.mat = cutMat(this.f.mat); this.m.material = this.mat; this.m.customDepthMaterial = this.mat.depth; }
    this.mat.u.uCut.value[this.clips.length].copy(p); this.clips.push(p); for (const c of this.caps) Meat.clip(c, p); if (face && this.k) this.face(p, this.k); return p;
  }
  // the raw surface on that plane, looking away from what is left
  face(p, kind, at) {
    const k = this.f.k || 1, z = new V3(-p.x, -p.y, -p.z), o = at ? at.clone() : new V3(0, this.k === 1 ? 0.18 : this.k === 8 ? 0.17 : 0, 0), limb = this.k > 2 && this.k < 7; if (!at) { if (limb) { o.set(0, 0, 0); const d = Math.abs(p.y) > 0.25 ? -p.w / p.y : 0; o.y = clamp(d, -0.5, 0.05); } o.addScaledVector(z, o.dot(_a.set(p.x, p.y, p.z)) + p.w); }
    const x = Math.abs(z.y) > 0.8 ? new V3(1, 0, 0) : new V3(0, 1, 0); x.addScaledVector(z, -x.dot(z)).normalize(); const y = z.clone().cross(x), S = (kind < 3 ? 0.62 : kind === 8 ? 0.36 : kind === 7 ? 0.15 : 0.32) * (kind < 7 ? Math.max(1, k) : k > 1.5 ? k : 1);
    const c = Meat.add(_m.makeBasis(x, y, z).scale(_s.set(S, S, S)).setPosition(o), kind, k * ((this.f.style.fem && SLIM[kind]) || 1)); for (const q of this.clips) if (Math.abs(q.w - p.w) > 0.004 || q.x * p.x + q.y * p.y + q.z * p.z < 0.999) Meat.clip(c, q); this.caps.push(c); return c;
  }
  put(W) { for (const c of this.caps) Meat.put(c, W); }
  twin() { const m = new THREE.Mesh(this.m.geometry, this.m.material); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.m.parent.add(m); const q = new Piece(this.f, this.n, m, m.matrix); q.own = true; m.matrix.copy(this.W); q.k = this.k; for (const c of this.clips) q.clip(_c.set(c.x, c.y, c.z).clone(), c.w); return q; }
  fade(f) { if (this.mat) this.mat.u.uFade.value = f; for (const c of this.caps) Meat.fade(c, f); }
  free() { for (const c of this.caps) Meat.free(c); this.caps = []; if (this.mat) freeCut(this.mat); this.mat = null; if (this.own && this.m.parent) this.m.parent.remove(this.m); }
}
// an arm or a leg on its own: enough of a figure for the ragdoll to work with
export function looseLimb(fig, parts) {
  const f = { key: fig.key, s: fig.s, k: fig.k, style: { fem: fig.style.fem }, m: {}, j: fig.j, root: new THREE.Group(), weapon: null, mat: uber({ flesh: true, rim: 0.9, detail: 3.2, bump: 0.0016, tone: 0.42 }), stumps: [], flash() {}, world: (n, o) => fig.world(n, o), dispose() { if (this.rag) this.rag.free(); if (this.root.parent) this.root.parent.remove(this.root); this.mat.dispose(); } };
  f.mat.u.uBlood.value = 0.35; f.root.matrixAutoUpdate = false; f.root.matrix.copy(fig.root.matrix); for (const n of parts) { const m = new THREE.Mesh(fig.m[n].geometry, f.mat); m.matrixAutoUpdate = false; m.matrix.copy(fig.m[n].matrix); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; f.m[n] = m; f.root.add(m); } if (fig.root.parent) fig.root.parent.add(f.root); return f;
}

export class Ragdoll {
  constructor(fig, vel, spin = 1) {
    this.f = fig; const s = this.s = fig.s; this.p = {}; this.L = []; this.still = 0; this.t = 0; this.cut = 0; this.wounds = []; this.pieces = []; this.guts = []; this.twitch = 0; this.nid = 0;
    const has = (n) => !!fig.m[n] && fig.m[n].visible, use = new Set(); for (const n in HANG) if (has(n)) { use.add(HANG[n][0]); use.add(HANG[n][1]); } if (has('chest')) for (const n of [...TRUNK, 'head', 'elR', 'elL', 'haR', 'haL']) use.add(n);
    const c = new V3(); fig.world(has('chest') ? 'hip' : [...use][0], c); const w = new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(2.4 * spin).add(new V3(vel.z, 0, -vel.x).multiplyScalar(0.55));
    for (const n of use) { const p = fig.world(n, new V3()); this.add(n, p, vel.clone().add(w.clone().cross(p.clone().sub(c))), (n === 'head' ? 0.11 : n.startsWith('hp') || n === 'neck' || n === 'hip' ? 0.12 : n.startsWith('sh') ? 0.1 : 0.06) * s); }
    const P = this.p; this.c = []; for (const [a, b] of BONES) if (P[a] && P[b]) this.tie(P[a], P[b]); for (const [a, b, l] of SOFT) if (P[a] && P[b]) this.c.push({ a: P[a], b: P[b], l: l * s, min: true, k: 0.5 });
    // parts, each remembering how it sat between its joints
    this.by = {}; for (const n in fig.m) { const m = fig.m[n]; if (!m.visible) continue; const st = fig.stumps.find((q) => q.n === n), W = new M4().multiplyMatrices(fig.root.matrix, m.matrix); m.matrix.copy(W); const q = st || new Piece(fig, n, m, m.matrix); q.W = m.matrix; this.by[n] = q; this.pieces.push(q); }
    const gun = fig.weapon && new M4().multiplyMatrices(fig.root.matrix, fig.weapon.matrix); fig.root.matrix.identity(); fig.root.matrixWorldNeedsUpdate = true; for (const q of this.pieces) this.seat(q); fig.stumps = [];
    this.wAng = rand(-2, 2); fig.flash(1, 1, 1, 0);
    if (gun) { this.w = { p: new V3(), q: new Qt(), v: vel.clone().multiplyScalar(0.6).add(new V3(rand(-1.5, 1.5), rand(2.5, 4.5), rand(-1.5, 1.5))), w: new V3(rand(-9, 9), rand(-4, 4), rand(-9, 9)), rest: false, rung: 0 }; gun.decompose(this.w.p, this.w.q, _s); }
  }
  add(n, p, v, r) { const q = { n, p, v, o: p.clone(), r }; if (this.p[n]) n = q.n = n + '~' + ++this.nid; this.p[n] = q; this.L.push(q); return q; }
  tie(a, b, k = 1) { const c = { a, b, l: Math.max(0.012, a.p.distanceTo(b.p)), k }; this.c.push(c); return c; }
  has(part) { return !!(this.cut & CUT[part]); }

  // ---------- how parts follow joints ----------
  seat(q) { // default seat for a whole part
    const P = this.p, h = HANG[q.n]; if (h) this.hang(q, P[h[0]], P[h[1]], this.by[h[2]] || null); else if (q.n === 'head') this.rest(q, [P.head, P.neck, P.shR, P.shL]); else this.rest(q, TRUNK.map((n) => P[n])); }
  // rigid part on a trunk: carried by the widest triangle of particles it has
  rest(q, l) {
    let best = -1; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const d = l[i].p.distanceToSquared(l[j].p); if (d > best) { best = d; q.a = l[i]; q.b = l[j]; } } best = -1; for (const c of l) if (c !== q.a && c !== q.b) { const d = _a.subVectors(q.b.p, q.a.p).cross(_b.subVectors(c.p, q.a.p)).lengthSq(); if (d > best) { best = d; q.c = c; } } q.par = null; q.lump = null; this.set0(q);
  }
  hang(q, a, b, par) { q.a = a; q.b = b; q.c = null; q.par = par; q.lump = null; q.x = (q.x || new V3()).setFromMatrixColumn(q.W, 0).normalize(); this.set0(q); }
  // a part tumbling freely about one particle
  loose(q, a) { q.a = a; q.b = q.c = q.par = null; q.lump = { q: new Qt(), w: new V3(rand(-9, 9), rand(-6, 6), rand(-9, 9)) }; q.O = _m.makeTranslation(-a.p.x, -a.p.y, -a.p.z).multiply(q.W).clone(); }
  set0(q) { q.O = this.frame(q, new M4()).invert().multiply(q.W); }
  frame(q, out) {
    _y.subVectors(q.a.p, q.b.p); if (_y.lengthSq() < 1e-10) _y.set(0, 1, 0); _y.normalize(); if (q.c) _x.subVectors(q.c.p, q.a.p); else { if (q.par) q.x.addScaledVector(_a.setFromMatrixColumn(q.par.W, 0).normalize().addScaledVector(_y, -_a.dot(_y)), 0.12); _x.copy(q.x); }
    _x.addScaledVector(_y, -_x.dot(_y)); if (_x.lengthSq() < 1e-8) _x.set(_y.y, -_y.x, 0.001).addScaledVector(_y, 0); _x.normalize(); if (!q.c) q.x.copy(_x); _z.crossVectors(_x, _y); return out.makeBasis(_x, _y, _z).setPosition(q.a.p);
  }

  // ---------- cutting ----------
  // particles still joined to q
  island(q) { const S = new Set([q]), st = [q]; while (st.length) { const a = st.pop(); for (const c of this.c) if (!c.min) { const b = c.a === a ? c.b : c.b === a ? c.a : null; if (b && !S.has(b)) { S.add(b); st.push(b); } } } return S; }
  push(q, v) { for (const a of this.island(q)) a.v.add(v); this.still = 0; }
  dropSoft() { const id = new Map(); let n = 0; for (const q of this.L) if (!id.has(q)) { n++; for (const a of this.island(q)) id.set(a, n); } this.c = this.c.filter((c) => !c.min || id.get(c.a) === id.get(c.b)); this.still = 0; }
  wound(q, lp, ld, k = 1, T = 4) { this.wounds.push({ q, p: lp.clone(), d: ld.clone().normalize(), k: k * 1.2, T: T * rand(1.15, 1.7), t: 0, ph: rand(0, 1) }); }
  // world plane -> a part's own space: the side n points to is positive
  toPart(q, p, n, out) { const e = q.W.elements; out.set(n.x * e[0] + n.y * e[1] + n.z * e[2], n.x * e[4] + n.y * e[5] + n.z * e[6], n.x * e[8] + n.y * e[9] + n.z * e[10]); return n.x * (e[12] - p.x) + n.y * (e[13] - p.y) + n.z * (e[14] - p.z); }

  /* Through the trunk. Both halves keep a full set of trunk particles, the missing ones laid flat against the cut and
   * braced to the rest, so each half is as solid as the whole was. `head` lets the plane carry on through the skull. */
  slice(p, n, head = false) {
    if (this.halved || !Settings.gore || !this.by.chest) return null; const P = this.p, s = this.s, d = (q) => n.dot(_a.subVectors(q.p, p)), core = TRUNK.map((k) => P[k]), hq = this.by.head, on = hq && !hq.lump; if (on && head) core.push(P.head);
    const set = new Set(core), up = {}, dn = {}; let nu = 0, nd = 0; for (const q of core) d(q) >= 0 ? nu++ : nd++; if (!nu || !nd) return null; this.halved = true; this.cut |= CUT.waist;
    const old = this.c; this.c = []; for (const q of core) { const k = d(q), own = k >= 0; const t = this.add(q.n + "'", q.p.clone().addScaledVector(n, -k + (own ? -0.02 : 0.02) * s), q.v.clone(), 0.065 * s); t.o.copy(t.p); (own ? up : dn)[q.n] = q; (own ? dn : up)[q.n] = t; }
    const side = (q) => { const r = P[ROOT[q.n]]; return r ? d(r === P.neck && !set.has(P.head) ? P.head || r : r) >= 0 : d(q) >= 0; };
    for (const c of old) { const ia = set.has(c.a), ib = set.has(c.b); if (ia && ib) continue; if (!ia && !ib) { this.c.push(c); continue; } const o = ia ? c.b : c.a, r = ia ? c.a : c.b; if (c.min) { if (side(o) === d(r) >= 0) this.c.push(c); continue; } const m = side(o) ? up : dn; if (ROOT[o.n] === r.n) { this.c.push(c); if (o === P.head && m[r.n] !== r) { c[ia ? 'a' : 'b'] = m[r.n]; c.l = m[r.n].p.distanceTo(o.p); } } else if (o === P.head) this.tie(o, m[r.n]); else if (d(r) >= 0 === side(o)) this.c.push(c); }
    for (const m of [up, dn]) { const l = Object.values(m); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) this.tie(l[i], l[j]); }
    const U = Object.values(up), D = Object.values(dn), to = { up: {}, dn: {} };
    for (const nm of ['chest', 'hips', ...(on && head ? ['head'] : [])]) { // which half does each part belong to, or both?
      const q = this.by[nm]; if (!q) continue; const N = new V3(), w = this.toPart(q, p, n, N), k = this.f.k, B = nm === 'chest' ? [0.2 * k, -0.05, 0.4, 0.15 * k] : nm === 'hips' ? [0.17 * k, -0.17, 0.14, 0.14 * k] : [0.11, 0.05, 0.29, 0.11]; let lo = 1e9, hi = -1e9; for (const x of [-B[0], B[0]]) for (const y of [B[1], B[2]]) for (const z of [-B[3], B[3]]) { const v = N.x * x + N.y * y + N.z * z + w; lo = Math.min(lo, v); hi = Math.max(hi, v); } const L = N.length(); lo /= L; hi /= L;
      if (lo > -0.02) { if (lo < 0.1) q.clip(N, w, false); this.rest(q, U); to.up[nm] = to.dn[nm] = q; } else if (hi < 0.02) { if (hi > -0.1) q.clip(N.clone().negate(), -w, false); this.rest(q, D); to.up[nm] = to.dn[nm] = q; }
      else { const t = q.twin(); this.pieces.push(t); const c = q.clip(N, w), c2 = t.clip(N.clone().negate(), -w); this.rest(q, U); this.rest(t, D); to.up[nm] = q; to.dn[nm] = t; for (const x of this.wounds) if (x.q === q && N.dot(x.p) + w < 0) x.q = t; const o = new V3(0, nm === 'chest' ? 0.18 : 0, 0); if (c) for (const [pc, pl] of [[q, c], [t, c2]]) { const f = o.clone().addScaledVector(_c.set(pl.x, pl.y, pl.z), -(_c.dot(o) + pl.w)); for (let i = 0; i < 2; i++) this.wound(pc, f.clone().add(_a.set(rand(-0.07, 0.07), rand(-0.02, 0.02), rand(-0.05, 0.05))), _c.set(-pl.x, -pl.y, -pl.z), i ? 0.5 : 0.95, i ? 5 : 3.4); } }
    }
    if (on && !head) this.rest(hq, side(P.head) ? [P.head, up.neck, up.shR, up.shL] : [P.head, dn.neck, dn.shR, dn.shL]);
    for (const q of this.pieces) if (q.par && (q.par.n === 'chest' || q.par.n === 'hips') && q.a) q.par = (d(q.a) >= 0 ? to.up : to.dn)[q.par.n]; this.dropSoft();
    // whatever was packed in there comes out
    const ch = to.up.chest, hp = to.dn.hips || to.dn.chest, y = ch ? _p.copy(p).applyMatrix4(_m2.copy(ch.W).invert()).y : 0; if (y < 0.26 && Math.abs(n.y) > 0.35) { const v = up.hip.v.clone().lerp(dn.neck.v, 0.5); this.gut(ch, hp, p, n, v, 1.5); this.gut(hp, null, p, n, v, 0.95); this.gut(ch, null, p, n, v, 1.1); } else if (y < 0.3) this.gut(hp, null, p, n, dn.hip.v, 1.1);
    return { up: up.neck, dn: dn.hip };
  }
  gut(a, b, p, n, v, len) { if (!a) return; const end = (q, k) => { if (!q) return null; const l = p.clone().addScaledVector(n, k).add(_a.set(rand(-0.05, 0.05), 0, rand(-0.05, 0.05)).multiplyScalar(this.s)).applyMatrix4(_m2.copy(q.W).invert()); return { q, l, p: new V3().copy(l).applyMatrix4(q.W) }; }; const A = end(a, 0.03), B = Math.random() < 0.6 ? end(b, -0.03) : null, r = Guts.spill(A, B, v, len * 1.25 * this.s, rand(0.0125, 0.0175) * this.s); this.guts.push({ r, A, B }); }
  // Through the neck. The head keeps rolling.
  behead(tilt = null) {
    const q = this.by.head, c = this.by.chest; if (!q || q.lump || !Settings.gore) return null; const P = this.p; this.cut |= CUT.head; this.c = this.c.filter((k) => k.a !== P.head && k.b !== P.head); const big = this.f.k > 1.5, nk = big ? 0.4 : 0.36, at = new V3(0, nk + (big ? 0.05 : 0.035), big ? -0.12 : 0), N = new V3(0, -1, 0); if (tilt && c) { this.toPart(c, _a.set(0, 0, 0), tilt, _b); _b.normalize(); if (_b.y > 0) _b.negate(); N.lerp(_b, 0.5).normalize(); }
    if (c) { if (!big) c.clip(N, -N.dot(at), false); c.face(new THREE.Vector4(N.x, N.y, N.z, -N.dot(at)), MEAT.neck, at); this.wound(c, at, _a.copy(N).negate(), 1.35, 5.5); } this.loose(q, P.head); q.face(new THREE.Vector4(0, 1, 0, -0.045), MEAT.neck, new V3(0, 0.045, 0.004)); this.wound(q, new V3(0, 0.04, 0), new V3(0, -1, 0), 0.4, 2.4); this.dropSoft(); return P.head;
  }
  // Through the skull: the top comes away
  scalp(p, n) {
    const q = this.by.head; if (!q || q.lump || !Settings.gore || this.scalped) return null; this.scalped = true; const N = new V3(), w = this.toPart(q, p, n, N), t = q.twin(); this.pieces.push(t); q.clip(N, w); t.clip(N.clone().negate(), -w); const a = this.add('scalp', this.p.head.p.clone().addScaledVector(n, -0.05 * this.s), this.p.head.v.clone(), 0.07 * this.s); this.loose(t, a); const f = q.clips[q.clips.length - 1], o = new V3(0, 0.17, 0); o.addScaledVector(_c.set(f.x, f.y, f.z), -(_c.dot(o) + f.w)); this.wound(q, o, _c.set(-f.x, -f.y, -f.z), 0.9, 3.5); return a;
  }
  // Through an arm or a leg, u of the way down that bone
  lop(name, u = 0.5, tilt = null) {
    const q = this.by[name]; if (!q || !q.a || q.lopped || q.lump || !Settings.gore) return null; const a = q.a, b = q.b, L = a.p.distanceTo(b.p); u = clamp(u, 0.14, 0.86); q.lopped = true; const x = a.p.clone().lerp(b.p, u), y = _y.subVectors(a.p, b.p).normalize().clone(), N = y.clone(); if (tilt) { _b.copy(tilt).normalize(); if (_b.dot(y) < 0) _b.negate(); if (_b.dot(y) > 0.3) N.lerp(_b, 0.75).normalize(); else N.addScaledVector(_b, 0.5).normalize(); }
    this.c = this.c.filter((c) => c.min || !((c.a === a && c.b === b) || (c.a === b && c.b === a))); const v = a.v.clone().lerp(b.v, u), e1 = this.add('end', x.clone().addScaledVector(y, 0.01), v.clone(), 0.05 * this.s), e2 = this.add('top', x.clone().addScaledVector(y, -0.01), v.clone(), 0.05 * this.s); this.c.push({ a, b: e1, l: u * L, k: 1 }, { a: e2, b, l: (1 - u) * L, k: 1 });
    const NN = new V3(), w = this.toPart(q, x, N, NN), t = q.twin(); this.pieces.push(t); q.clip(NN, w); t.clip(NN.clone().negate(), -w); const par = q.par; this.hang(q, a, e1, par); this.hang(t, e2, b, null); t.lopped = true; for (const o of this.pieces) if (o.par === q && o !== t && o.a !== a) { if (o.a === b && o.b === a) this.hang(o, b, e2, t); else o.par = t; } // a foot goes with its half of the shin
    const f = q.clips[q.clips.length - 1], g = t.clips[t.clips.length - 1], big = name.startsWith('th') || name.startsWith('ua'); if (f) { const o = new V3(0, Math.abs(f.y) > 0.2 ? -f.w / f.y : -0.2, 0); this.wound(q, o, _c.set(-f.x, -f.y, -f.z), big ? 1 : 0.75, big ? 4.6 : 3.6); } if (g) this.wound(t, new V3(0, Math.abs(g.y) > 0.2 ? -g.w / g.y : -0.2, 0), _c.set(-g.x, -g.y, -g.z), 0.35, 2.2);
    this.dropSoft(); return e2;
  }
  // is this part still whole, and still where it belongs?
  whole(n) { const q = this.by[n]; return !!q && (n === 'head' ? !q.lump : !!q.a && !!q.b && !q.lopped && !q.lump && !q.gone); }
  /* Take up to n more pieces off, anywhere a joint or a bone will give: hands and feet as well as whole limbs.
   * v: which way they fly; not: a pattern for what must stay on. Returns the names of what went. */
  dismember(n, v, not = null) {
    if (!Settings.gore) return []; const out = [], l = ['head', 'uaR', 'uaL', 'faR', 'faL', 'thR', 'thL', 'shR', 'shL'].filter((k) => this.whole(k) && !(not && not.test(k))); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    for (const k of l) { if (out.length >= n) break; if (!this.whole(k)) continue; _d.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); const end = (k[0] === 'f' || k[0] === 's') && Math.random() < 0.45, r = k === 'head' ? this.behead(_d) : this.lop(k, end ? 0.85 : rand(0.22, 0.75), _d); if (!r) continue; this.push(r, _d.set(rand(-1.8, 1.8), rand(1.6, 4.4), rand(-1.8, 1.8)).addScaledVector(v, rand(0.4, 1)).clone()); out.push(k); }
    return out;
  }
  // a piece that has already been cut off and is hit again: nothing left of it but lumps
  burst(q) {
    const p = q.a.p.clone(); if (q.b && !q.c) p.lerp(q.b.p, 0.5); FX.gibs(p, q.n === 'head' ? 16 : 11, null, 3.4, 0.036, q.n === 'head' ? 'head' : ''); FX.blood(p, 46, new V3(0, 1, 0), 5); FX.pool(p.x, FX.world ? FX.world.groundAt(p.x, p.z, p.y + 0.5) : p.y, p.z, rand(0.8, 1.3) * this.s, 0.8);
    q.gone = true; q.m.visible = false; q.free(); this.pieces = this.pieces.filter((o) => o !== q); this.wounds = this.wounds.filter((w) => w.q !== q); if (this.fly && this.fly.q === q.a) this.fly = null; this.still = 0;
  }
  // No legs left to stand on, and not dead yet: hand over hand, away from you, for as long as the blood lasts
  crawl(dt) {
    const P = this.p, N = P.neck; this.crawlT -= dt; if (!N || !this.whole('head') || (!this.whole('uaR') && !this.whole('uaL'))) { this.crawlT = 0; return; } this.still = 0; if (!N.on && !P.shR.on && !P.shL.on) return;
    this.crawlP = (this.crawlP || 0) + dt * 3.6; const D = this.crawlD, w = Math.sin(this.crawlP), k = Math.min(1, this.crawlT / 1.5), pull = Math.abs(Math.cos(this.crawlP)) * 0.4 * k * this.s; for (const q of [N, P.shR, P.shL, P.head]) q.p.addScaledVector(D, pull * dt); P.head.v.y += 24 * dt * k;
    for (const [n, e] of [['R', 1], ['L', -1]]) if (this.whole('ua' + n) && this.whole('fa' + n) && w * e > 0) { const h = P['ha' + n]; h.v.set(D.x * 2.2 * k, 1.1 * w * e, D.z * 2.2 * k); } // the free hand reaches, the other one drags
    if ((this.smearT = (this.smearT || 0) - dt) <= 0) { this.smearT = 0.11; const h = P["hip'"] && this.halved ? N : P.hip, g = FX.world ? FX.world.groundAt(h.p.x, h.p.z, h.p.y + 0.4) : h.p.y; if (h.p.y - g < 0.45) { FX.decal(h.p.x + rand(-0.06, 0.06), g, h.p.z + rand(-0.06, 0.06), rand(0.5, 0.85) * this.s, 3 + Math.floor(Math.random() * 4), 0, D); FX.soak(h.p.x, h.p.z, 0.25); } }
    if (this.crawlT <= 0) this.twitch = 1.6;
  }
  // the old names, still what the duel protocol sends
  sever(part, vel) {
    if (this.has(part) || !Settings.gore) return false; let q = null; const v = vel || new V3(); if (part === 'head') q = this.behead(); else if (part === 'waist') { const P = this.p, c = P.hip.p.clone().lerp(P.neck.p, 0.34), n = P.neck.p.clone().sub(P.hip.p).normalize().add(_a.set(rand(-0.3, 0.3), 0, rand(-0.3, 0.3))).normalize(), r = this.slice(c, n); q = r && r.up; } else q = this.lop((part.startsWith('arm') ? 'ua' : 'th') + part[3], rand(0.3, 0.8)); if (!q) return false; this.cut |= CUT[part]; this.push(q, v); return true;
  }
  /* A blow that killed. The plane is the one the blade really swept: along its travel and along your line of sight.
   * Returns what came off. */
  hew(h, big, kind) {
    const P = this.p; if (!Settings.gore || !P.hip) return null; const away = _z.copy(h.away).setY(0); if (away.lengthSq() < 0.01) away.set(0, 0, -1); away.normalize(); const dir = h.dir.clone().normalize(), n = dir.clone().cross(away).normalize(); if (n.lengthSq() < 0.5) n.set(0, 1, 0); const up = P.neck.p.clone().sub(P.hip.p), H = up.length(); up.normalize();
    const c = P.hip.p.clone().lerp(P.neck.p, 0.5), p = h.p.clone().addScaledVector(away, c.clone().sub(h.p).dot(away)); let u = p.clone().sub(P.hip.p).dot(up) / H; const steep = Math.abs(n.dot(up)) < 0.5, side = Math.random() < 0.5 ? 'R' : 'L', a = a2.copy(h.away).multiplyScalar(1.5).addScaledVector(dir, 2.3).clone(), go = (q, y, k = 1) => { if (q) this.push(q, a.clone().multiplyScalar(k).add(_a.set(0, y, 0))); };
    const mid = (k) => P.hip.p.clone().lerp(P.neck.p, k), arm = (s2) => (this.by['ua' + s2] && !this.by['ua' + s2].lopped ? (Math.random() < 0.55 ? 'ua' : 'fa') : 'fa') + s2; let r;
    if (steep) { // straight down
      if (big && Math.random() < 0.55) { const o = mid(0.5).addScaledVector(n, rand(-0.035, 0.035) * this.s); r = this.slice(o, n, true); if (r) { go(r.up, 1.2, 0.5); this.push(r.up, n.clone().multiplyScalar(rand(1.6, 2.6))); this.push(r.dn, n.clone().multiplyScalar(-rand(1.6, 2.6))); return 'halves'; } }
      if (big) { const t = n.clone().multiplyScalar(Math.sign(n.dot(_b.subVectors(P.shR.p, P.shL.p))) || 1).addScaledVector(up, rand(0.55, 0.85)).normalize(); r = this.slice(mid(0.62), t); if (r) { go(r.up, 1.8, 0.9); return 'torso'; } }
      r = this.lop(arm(side), rand(0.25, 0.7), n); go(r, 2.2); return r ? 'arm' : null;
    }
    if (kind === 'iai' && Math.random() < 0.6) u = rand(0.3, 0.7); if (u > 0.86) { if (u > 1.22 && Math.random() < 0.5) { r = this.scalp(p, n.dot(up) > 0 ? n.clone().negate() : n); if (r) { this.push(r, a.clone().multiplyScalar(0.9).add(_a.set(0, 3.6, 0))); return 'skull'; } } if (big || Math.random() < 0.62) { r = this.behead(n); if (r) { this.push(r, a.clone().multiplyScalar(0.8).add(_a.set(0, rand(3, 5), 0))); return 'head'; } } r = this.lop(arm(side), rand(0.25, 0.7), n); go(r, 2); return r ? 'arm' : null; }
    if (u > 0.08) { if (big || Math.random() < 0.3) { r = this.slice(mid(clamp(u, 0.14, 0.8)), n.clone().multiplyScalar(n.dot(up) < 0 ? -1 : 1)); if (r) { go(r.up, rand(1.4, 2.6)); if (Math.random() < 0.4) go(this.lop('fa' + side, rand(0.3, 0.7), n), 1.5, 0.7); return 'torso'; } } r = this.lop(arm(side), rand(0.25, 0.75), n); go(r, 2.2); return r ? 'arm' : null; }
    const k = clamp((P.hip.p.y - p.y) / (0.86 * this.s), 0.12, 0.8), nm = k < 0.5 ? 'th' : 'sh', t = k < 0.5 ? k * 2 : k * 2 - 1; r = this.lop(nm + side, t, n); go(r, 1.2, 0.8); if (big) go(this.lop(nm + (side === 'R' ? 'L' : 'R'), clamp(t + rand(-0.1, 0.1), 0.15, 0.85), n), 1.2, 0.7); return r ? 'leg' : null;
  }
  impulse(v) { for (const q of this.L) q.v.add(v); this.still = 0; }
  // the body part nearest a point: { q: piece, d }
  nearest(p) { let b = null, bd = 1e9; for (const q of this.pieces) { if (!q.a) continue; _b.copy(q.a.p); if (q.b && !q.c) { _c.subVectors(q.b.p, q.a.p); const t = clamp(_a.subVectors(p, q.a.p).dot(_c) / (_c.lengthSq() || 1), 0, 1); _b.addScaledVector(_c, t); } else if (!q.lump) _b.setFromMatrixPosition(q.W); const d = _b.distanceTo(p); if (d < bd) { bd = d; b = q; } } return { q: b, d: bd }; }

  // ---------- time ----------
  update(dt, world) {
    this.t += dt; if (this.crawlT > 0) this.crawl(dt); else if (this.twitch > 0) this.spasm(dt); if (this.still > 0.7) return; const n = Math.max(1, Math.min(4, Math.ceil(dt / 0.009))), h = dt / n, L = this.L, C = this.c; let mv = 0;
    for (let k = 0; k < n; k++) {
      for (const q of L) { q.v.y -= 19 * h; q.v.multiplyScalar(1 - 0.35 * h); q.o.copy(q.p); q.p.addScaledVector(q.v, h); }
      for (let it = 0; it < 6; it++) for (const c of C) { const a = c.a.p, b = c.b.p; _a.subVectors(b, a); const d = _a.length() || 1e-4; if (c.min && d >= c.l) continue; _a.multiplyScalar(((d - c.l) / d) * 0.5 * c.k); a.add(_a); b.sub(_a); }
      for (const q of L) {
        const g = world.groundAt(q.p.x, q.p.z, q.p.y + 0.5) + q.r; q.on = q.p.y < g;
        if (q.on) { const dep = g - q.p.y, v0 = -q.v.y; if (v0 > 3.2 && !this.hit && this.p.hip) { this.hit = true; Sound.at(q.p, 'bodyfall', clamp(v0 / 7, 0.5, 1), !!this.f.style.armor); } q.p.y = g; const N = world.normalAt(q.p.x, q.p.z, _n); q.p.x += N.x * dep * 0.6; q.p.z += N.z * dep * 0.6; const f = q.n === 'head' || q.n === 'scalp' ? 0.05 : 0.22; q.p.x = lerp(q.p.x, q.o.x, f); q.p.z = lerp(q.p.z, q.o.z, f); }
        world.pushOut(q.p, q.r); q.v.subVectors(q.p, q.o).divideScalar(h); const s2 = q.v.length(); if (s2 > 26) q.v.multiplyScalar(26 / s2); mv = Math.max(mv, s2);
      }
    }
    this.still = mv < 0.55 ? this.still + dt : 0; if (this.w && !this.w.rest) this.dropWeapon(dt, world); this.pose(dt); if (this.f.sway) this.f.sway(dt, world);
  }
  // nerves firing: a hand closes, a leg kicks, the back arches
  spasm(dt) { this.twitch -= dt; if (Math.random() < dt * 9) { const k = clamp(this.twitch, 0.25, 1), P = this.p, l = [P.elR, P.elL, P.haR, P.haL, P.knR, P.knL, P.anR, P.anL, P.head].filter((q) => q && q.on); if (l.length) { const q = l[Math.floor(Math.random() * l.length)]; q.v.add(_a.set(rand(-1, 1), rand(0.6, 2), rand(-1, 1)).multiplyScalar(1.9 * k)); this.still = 0; } if (Math.random() < 0.25 && P.neck) { P.neck.v.y += 1.5 * k; this.still = 0; } } }
  dropWeapon(dt, world) {
    const w = this.w; w.v.y -= 19 * dt; w.p.addScaledVector(w.v, dt); const a = w.w.length(); if (a > 0.01) w.q.premultiply(_q.setFromAxisAngle(_a.copy(w.w).divideScalar(a), a * dt));
    const L = (this.f.wlen || 0.7) * this.s; _y.set(0, 1, 0).applyQuaternion(w.q);
    for (const t of [0, 1]) { _p.copy(w.p).addScaledVector(_y, t * L); const g = world.groundAt(_p.x, _p.z, _p.y + 0.5) + 0.02; if (_p.y < g) { if (!w.rung && w.v.y < -2) { w.rung = 1; Sound.at(w.p, this.f.wkind === 'katana' ? 'drop' : 'wood'); } w.p.y += (g - _p.y) * (t ? 0.5 : 1); w.v.multiplyScalar(0.5); if (w.v.y < 0) w.v.y *= -0.25; w.w.multiplyScalar(0.55); // lie flat
      _x.set(_y.x, 0, _y.z).normalize(); _q2.setFromUnitVectors(_y, _x); _q2.slerp(_q.identity(), 0.55); w.q.premultiply(_q2); if (w.v.length() < 0.5 && Math.abs(_y.y) < 0.12) { w.rest = true; w.p.y = world.groundAt(w.p.x, w.p.z, w.p.y + 0.5) + 0.025; } } }
  }
  pose(dt) {
    const f = this.f; for (const q of this.pieces) { // trunk first, then what hangs from it: the order they were made in
      if (q.lump) { const r = q.lump, v = q.a.v; if (q.a.on) { const R = q.a.r; r.w.lerp(_a.set(v.z / R, r.w.y * 0.9, -v.x / R), 0.35); } const a = r.w.length(); if (a > 0.02) r.q.premultiply(_q.setFromAxisAngle(_a.copy(r.w).divideScalar(a), a * dt)); q.W.compose(q.a.p, r.q, _s.set(1, 1, 1)).multiply(q.O); } else this.frame(q, q.W).multiply(q.O); q.put(q.W); }
    for (const g of this.guts) for (const e of [g.A, g.B]) if (e) e.p.copy(e.l).applyMatrix4(e.q.W); if (f.weapon && this.w) f.weapon.matrix.compose(this.w.p, this.w.q, _s.set(this.s, this.s, this.s));
  }
  // open wounds: pressure falls with every beat, and the sound of it follows
  bleed(dt) {
    if (!Settings.gore) return; let top = null, tk = 0; for (const w of this.wounds) { w.t += dt; const u = w.t / w.T; if (u >= 1) continue; const beat = 0.38 + 0.62 * Math.pow(Math.max(0, Math.sin((w.t * 1.65 + w.ph) * Math.PI)), 1.6), k = w.k * (1 - u) * (1 - u * 0.4) * (w.t < 0.35 ? 1.25 : beat); _p.copy(w.p).applyMatrix4(w.q.W); w.at = w.at || new V3(); w.at.copy(_p); _c.copy(w.d).transformDirection(w.q.W); FX.jet(_p, _c, k, dt, w.q.a ? w.q.a.v : null); if (k > tk) { tk = k; top = w; } if (w.t > 0.45 && !w.pool && w.k > 0.3) { const g = FX.world ? FX.world.groundAt(_p.x, _p.z, _p.y + 0.4) : _p.y, v = w.q.a ? w.q.a.v : _a.set(0, 0, 0); if (_p.y - g < 0.42 && v.lengthSq() < 1.6) { w.pool = true; FX.pool(_p.x, g, _p.z, rand(1.05, 1.6) * Math.min(1.5, 0.7 + w.k * 0.7) * this.s, 0.5); } } }
    if (top && tk > 0.05) { if (!this.tap || !this.tap.on) this.tap = this.t < 1 || Math.random() < 0.1 ? Sound.gush(top.at, tk) : null; if (this.tap) this.tap.set(top.at, Math.min(1, tk)); } else if (this.tap) { this.tap.stop(0.4); this.tap = null; }
  }
  fade(f) { for (const q of this.pieces) q.fade(f); }
  free() { if (this.tap) this.tap.stop(0.05); this.tap = null; for (const q of this.pieces) q.free(); this.crawlT = 0; for (const g of this.guts) if (g.r.a === g.A) g.r.stop(); this.guts = []; }
}
const a2 = new V3(), _d = new V3();
