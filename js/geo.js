// Geometry kit: builds merged meshes out of coloured primitives. Every vertex carries colour and
// aRM = (roughness, metalness, glow), so one material (gfx.js uber) can draw a whole armoured samurai.
import * as THREE from 'three';
import { TAU, clamp, lerp } from './util.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), N3 = new THREE.Matrix3(), v = new THREE.Vector3();
const cache = new Map();
const prim = (key, make) => { let g = cache.get(key); if (!g) { g = make(); cache.set(key, g); } return g; };

export class GB {
  constructor() { this.p = []; this.n = []; this.c = []; this.r = []; this.t = []; this.i = []; this.col = new THREE.Color(1, 1, 1); this.rm = [0.8, 0, 0]; this.base = null; }
  mat(color, rough = 0.8, metal = 0, glow = 0) { this.col.set(color); this.rm = [rough, metal, glow]; return this; }
  at(m) { this.base = m ? m.clone() : null; return this; } // extra transform applied to what follows
  add(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));
    if (this.base) M.premultiply(this.base);
    return this.addM(g, M);
  }
  addM(g, m) {
    N3.getNormalMatrix(m);
    const flip = m.determinant() < 0, o = this.p.length / 3, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color, { r, g: gg, b } = this.col;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(N3).normalize(); this.n.push(v.x, v.y, v.z);
      if (c) this.c.push(c.getX(i) * r, c.getY(i) * gg, c.getZ(i) * b); else this.c.push(r, gg, b);
      this.r.push(...this.rm); this.t.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    const ix = g.index, cnt = ix ? ix.count : p.count;
    for (let i = 0; i < cnt; i += 3) { const a = ix ? ix.getX(i) : i, b2 = ix ? ix.getX(i + 1) : i + 1, c2 = ix ? ix.getX(i + 2) : i + 2; if (flip) this.i.push(o + a, o + c2, o + b2); else this.i.push(o + a, o + b2, o + c2); }
    return this;
  }
  // box with chamfered edges, so it catches the light instead of looking like a cardboard cube
  box(w, h, d, x, y, z, rx, ry, rz, b) { b = b === undefined ? Math.min(w, h, d) * 0.16 : b; return this.add(chamfer(w, h, d, b), x, y, z, rx, ry, rz); }
  sph(r, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, seg = 14) { return this.add(prim('s' + seg, () => new THREE.SphereGeometry(1, seg, Math.ceil(seg * 0.7))), x, y, z, rx, ry, rz, r * sx, r * sy, r * sz); }
  dome(r, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) { return this.add(prim('dome', () => new THREE.SphereGeometry(1, 20, 9, 0, TAU, 0, Math.PI / 2)), x, y, z, rx, ry, rz, r * sx, r * sy, r * sz); }
  cyl(r0, r1, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 12, open = false) { const k = clamp(r1 / Math.max(r0, 1e-4), 0, 9).toFixed(3); return this.add(prim(`c${k},${seg},${open}`, () => new THREE.CylinderGeometry(+k, 1, 1, seg, 1, open)), x, y, z, rx, ry, rz, r0, h, r0); } // r0 bottom, r1 top
  cap(r, len, x, y, z, rx = 0, ry = 0, rz = 0) { const k = (len / r).toFixed(2); return this.add(prim('k' + k, () => new THREE.CapsuleGeometry(1, +k, 4, 10)), x, y, z, rx, ry, rz, r, r, r); }
  tor(R, r, arc, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, seg = 18) { return this.add(prim(`t${(r / R).toFixed(3)},${arc.toFixed(3)},${seg}`, () => new THREE.TorusGeometry(1, r / R, 7, seg, arc)), x, y, z, rx, ry, rz, R * sx, R * sy, R * sz); }
  lathe(pts, x = 0, y = 0, z = 0, sx = 1, sz = 1, rx = 0, ry = 0, rz = 0, seg = 20, a0 = 0, arc = TAU) { return this.add(new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(q[0], q[1])), seg, a0, arc), x, y, z, rx, ry, rz, sx, 1, sz); }
  // limb-like tube from a to b
  rod(a, b, r0, r1 = r0, seg = 10) {
    const d = v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    Q.setFromUnitVectors(S.set(0, 1, 0), d.divideScalar(l || 1));
    M.compose(P.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), Q, S.set(r0, l, r0));
    if (this.base) M.premultiply(this.base);
    const k = clamp(r1 / Math.max(r0, 1e-4), 0, 9).toFixed(3);
    return this.addM(prim(`c${k},${seg},false`, () => new THREE.CylinderGeometry(+k, 1, 1, seg, 1, false)), M.clone());
  }
  build() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aRM', f(this.r, 3)); g.setAttribute('uv', f(this.t, 2));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}

export function quadGeo(quads, uvs) { // quads: [a,b,c,d] corner arrays, counter-clockwise, flat normals
  const p = [], n = [], ix = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = [];
  quads.forEach((q, k) => {
    const o = p.length / 3;
    a.set(...q[0]); b.set(...q[1]).sub(a); c.set(...(q[3] || q[2])).sub(a); if (b.lengthSq() < 1e-12) b.set(...q[2]).sub(a);
    b.cross(c).normalize();
    q.forEach((w, i) => { p.push(...w); n.push(b.x, b.y, b.z); t.push(...(uvs ? uvs[k][i] : [0, 0])); });
    ix.push(o, o + 1, o + 2); if (q.length === 4) ix.push(o, o + 2, o + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix);
  return g;
}
function chamfer(w, h, d, b) {
  return prim(`b${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${b.toFixed(4)}`, () => {
    const x = w / 2, y = h / 2, z = d / 2, X = x - b, Y = y - b, Z = z - b, q = [];
    for (const s of [1, -1]) {
      const o = (a) => (s > 0 ? a : a.slice().reverse());
      q.push(o([[s * x, -Y, Z], [s * x, -Y, -Z], [s * x, Y, -Z], [s * x, Y, Z]]), o([[-X, s * y, Z], [X, s * y, Z], [X, s * y, -Z], [-X, s * y, -Z]]), o([[-X, -Y, s * z], [X, -Y, s * z], [X, Y, s * z], [-X, Y, s * z]]));
      for (const t of [1, -1]) {
        const e = (a) => (s * t > 0 ? a : a.slice().reverse());
        q.push(e([[s * x, t * Y, Z], [s * x, t * Y, -Z], [s * X, t * y, -Z], [s * X, t * y, Z]]), e([[X, s * y, t * Z], [-X, s * y, t * Z], [-X, s * Y, t * z], [X, s * Y, t * z]].reverse()), e([[s * x, -Y, t * Z], [s * X, -Y, t * z], [s * X, Y, t * z], [s * x, Y, t * Z]].reverse()));
        for (const r of [1, -1]) q.push(s * t * r > 0 ? [[s * x, t * Y, r * Z], [s * X, t * y, r * Z], [s * X, t * Y, r * z]] : [[s * X, t * Y, r * z], [s * X, t * y, r * Z], [s * x, t * Y, r * Z]]);
      }
    }
    return quadGeo(q);
  });
}

// ---------- weapons: grip at the origin, blade along +Y, cutting edge toward -Z ----------
export function katana(b, L, st, fine = false) {
  const n = fine ? 48 : 18, sori = L * 0.055, steel = st.blade || '#dfe8ea', y0 = 0.028;
  const sec = (t) => {
    const y = y0 + t * L, z = sori * (t * t * 1.15 - t * 0.25), k = t > 0.95 ? (1 - t) / 0.05 : 1, w = lerp(0.0165, 0.0115, t), th = lerp(0.0042, 0.0028, t) * (t > 0.95 ? 0.35 + 0.65 * k : 1);
    const edge = z - w + (t > 0.95 ? (1 - k * k) * w * 1.75 : 0), back = z + w * 0.85, sh = lerp(back, z + w * 0.18, k), ham = lerp(edge, sh, 0.42 + 0.16 * Math.sin(t * L * 95) + 0.08 * Math.sin(t * L * 231));
    return { e: [0, y, edge], hr: [th * 0.55, y, ham], hl: [-th * 0.55, y, ham], sr: [th, y, sh], sl: [-th, y, sh], br: [th * 0.6, y, back], bl: [-th * 0.6, y, back] };
  };
  const edgeQ = [], flat = [], spine = [];
  for (let i = 0; i < n; i++) {
    const a = sec(i / n), c = sec((i + 1) / n);
    edgeQ.push([a.e, a.hr, c.hr, c.e].reverse(), [a.e, a.hl, c.hl, c.e]);
    flat.push([a.hr, a.sr, c.sr, c.hr].reverse(), [a.hl, a.sl, c.sl, c.hl]);
    spine.push([a.sr, a.br, c.br, c.sr].reverse(), [a.sl, a.bl, c.bl, c.sl], [a.br, a.bl, c.bl, c.br].reverse());
  }
  b.mat('#ffffff', 0.16, 0.92); b.add(quadGeo(edgeQ));
  b.mat(steel, 0.2, 1); b.add(quadGeo(flat)); b.mat('#8d979d', 0.3, 1); b.add(quadGeo(spine));
  b.mat('#d9a441', 0.28, 1).box(0.013, 0.026, 0.036, 0, 0.03, 0.001);
  handle(b, st, 0.012, -0.235);
  // tsuba
  b.mat(st.tsuba || '#2a2622', 0.4, 0.9).cyl(0.04, 0.04, 0.0055, 0, 0.0155, 0, 0, 0, 0, 24);
  b.mat('#d9a441', 0.3, 1).tor(0.0395, 0.0032, TAU, 0, 0.0155, 0, Math.PI / 2);
  if (fine) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.sph(0.0045, Math.cos(a) * 0.029, 0.019, Math.sin(a) * 0.029, 1, 0.5, 1, 0, 0, 0, 8); }
}
function handle(b, st, y1, y0) { // tsuka: ray skin under diamond-wrapped silk
  const n = 14, m = 10, g = new THREE.CylinderGeometry(0.0148, 0.0158, y1 - y0, m, n, true), p = g.attributes.position, col = new Float32Array(p.count * 3), silk = new THREE.Color(st.hilt || '#20242c'), skin = new THREE.Color('#d8cfb8');
  for (let i = 0; i < p.count; i++) { const ring = Math.floor(i / (m + 1)), s = i % (m + 1), k = (ring + s) % 4 === 0 && ring % 2 === 0 && ring > 0 && ring < n ? skin : silk; col.set([k.r, k.g, k.b], i * 3); const bump = k === silk ? 1.07 : 0.93; p.setXYZ(i, p.getX(i) * bump * 0.88, p.getY(i), p.getZ(i) * bump * 1.18); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  b.mat('#ffffff', 0.85, 0).add(g, 0, (y0 + y1) / 2, 0);
  b.mat('#2b2620', 0.35, 0.9).cyl(0.0165, 0.0175, 0.014, 0, y0 - 0.004, 0, 0, 0, 0, 12).mat('#d9a441', 0.3, 1).cyl(0.0178, 0.0178, 0.005, 0, y1 - 0.004, 0, 0, 0, 0, 12);
}
export function spear(b, L, st) {
  b.mat(st.hilt || '#5a2a1e', 0.55).cyl(0.016, 0.014, L + 0.55, 0, L / 2 - 0.275, 0, 0, 0, 0, 9);
  b.mat('#1b1a1c', 0.4, 0.8); for (let i = 0; i < 4; i++) b.cyl(0.019, 0.019, 0.02, 0, L - 0.08 - i * 0.07, 0);
  b.mat('#b3262e', 0.9).cyl(0.034, 0.016, 0.1, 0, L - 0.17, 0, 0, 0, 0, 9);
  const q = [], w = 0.021, t = 0.007, h = 0.34;
  for (const s of [1, -1]) for (const e of [1, -1]) { const f = [[0, L, 0], [s * t, L + 0.05, 0], [0, L + 0.08, e * w], [0, L + h, 0]]; q.push(s * e > 0 ? [f[1], f[3], f[2]] : [f[1], f[2], f[3]], s * e > 0 ? [f[0], f[1], f[2]] : [f[0], f[2], f[1]]); }
  b.mat(st.blade || '#e4ecef', 0.18, 1).add(quadGeo(q));
}
export function kanabo(b, L) {
  b.mat('#2c1a12', 0.8).cyl(0.018, 0.02, 0.34, 0, -0.1, 0, 0, 0, 0, 8).mat('#6b4a2a', 0.9); for (let i = 0; i < 7; i++) b.tor(0.02, 0.005, TAU, 0, -0.22 + i * 0.04, 0, Math.PI / 2);
  b.mat('#3a3230', 0.42, 0.85).cyl(0.028, 0.062, L - 0.08, 0, 0.08 + (L - 0.08) / 2, 0, 0, 0, 0, 8).cyl(0.062, 0.05, 0.03, 0, L + 0.015, 0, 0, 0, 0, 8);
  b.mat('#c9b48a', 0.35, 0.9);
  for (let i = 0; i < 7; i++) for (let k = 0; k < 8; k++) { const y = 0.2 + (i / 7) * (L - 0.18), r = lerp(0.034, 0.061, y / L), a = ((k + (i % 2) * 0.5) / 8) * TAU; const x = Math.cos(a), z = Math.sin(a); b.rod([x * r, y, z * r], [x * (r + 0.024), y, z * (r + 0.024)], 0.0095, 0.001, 5); }
  b.mat('#b08a3a', 0.4, 0.9); for (const y of [0.1, 0.45, 0.85]) b.tor(lerp(0.03, 0.062, y), 0.006, TAU, 0, 0.08 + y * (L - 0.1), 0, Math.PI / 2);
}
export function bow(b) { // yumi: the asymmetric longbow, limbs bending toward -Z
  const pts = []; for (let i = 0; i <= 22; i++) { const t = i / 22, y = lerp(-0.62, 1.12, t), k = (y + 0.62) / 1.74; pts.push([0, y, -0.02 + 0.30 * Math.pow(Math.abs(k * 2 - 0.86), 2.2) - (t > 0.93 || t < 0.07 ? 0.05 : 0)]); }
  b.mat('#3c1712', 0.4); for (let i = 0; i < 22; i++) b.rod(pts[i], pts[i + 1], 0.012, 0.012, 7);
  b.mat('#d9c9a0', 0.8); for (const i of [3, 7, 10, 11, 14, 18]) b.rod(pts[i], pts[i + 1], 0.0145, 0.0145, 7);
  return pts;
}

// ---------- a sweeping Japanese roof: concave slopes, lifted corners, rows of round tiles ----------
export function roofGeo(w, d, h, ridge = 0.45, lift = 0.35, pitchTiles = 0.22) {
  const nv = 9, p = [], c = [], ix = [], sideN = (l) => Math.max(8, Math.round(l / pitchTiles) * 3);
  const ring = [], nx = sideN(w), nz = sideN(d);
  for (let i = 0; i < nx; i++) ring.push([-1 + (2 * i) / nx, 1, i]); for (let i = 0; i < nz; i++) ring.push([1, 1 - (2 * i) / nz, i]);
  for (let i = 0; i < nx; i++) ring.push([1 - (2 * i) / nx, -1, i]); for (let i = 0; i < nz; i++) ring.push([-1, -1 + (2 * i) / nz, i]);
  const R = ring.length;
  for (let j = 0; j <= nv; j++) for (let i = 0; i < R; i++) {
    const t = j / nv, [u, q, k] = ring[i], hx = lerp((w / 2) * ridge, w / 2, t), hz = lerp(0.03, d / 2, t);
    const corner = Math.pow(Math.min(Math.abs(u), Math.abs(q)), 5), rib = k % 3 === 1 ? 0.045 : 0;
    p.push(u * hx, h * Math.pow(1 - t, 1.55) + lift * corner * t * t + rib, q * hz); const s = k % 3 === 1 ? 1.15 : 0.6; c.push(s, s, s);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < R; i++) { const a = j * R + i, b = j * R + ((i + 1) % R), e = a + R, f = b + R; ix.push(a, e, b, b, e, f); }
  // underside
  const o = p.length / 3; for (let i = 0; i < R; i++) { const s = (nv * R + i) * 3; p.push(p[s], p[s + 1] - 0.1, p[s + 2]); c.push(0.4, 0.4, 0.4); }
  for (let i = 0; i < R; i++) { const a = nv * R + i, b = nv * R + ((i + 1) % R), e = o + i, f = o + ((i + 1) % R); ix.push(a, e, b, b, e, f); }
  const m = p.length / 3; p.push(0, p[o * 3 + 1] - 0.02, 0); c.push(0.35, 0.35, 0.35); for (let i = 0; i < R; i++) ix.push(m, o + ((i + 1) % R), o + i);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}
