// Scenery: trees, rocks and buildings, each built once as merged geometry and then instanced around the level.
import * as THREE from 'three';
import { TAU, lerp, clamp, mulberry32, fbm } from './util.js';
import { GB, roofGeo, quadGeo } from './geo.js';

// ---------- leaf cards ----------
class Cards {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  // a card centred at (x,y,z), shaded as if part of a sphere around (cx,cy,cz)
  add(R, x, y, z, s, cx, cy, cz, shade, flat = 0) {
    const n = new THREE.Vector3(x - cx, (y - cy) * 1.6 + 0.25, z - cz).normalize();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(flat ? -Math.PI / 2 + (R() - 0.5) * flat : (R() - 0.5) * 2.4, R() * TAU, R() * TAU, 'YXZ'));
    const o = this.p.length / 3, v = new THREE.Vector3();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(a * s * 0.5, b * s * 0.5, 0).applyQuaternion(q); this.p.push(x + v.x, y + v.y, z + v.z); this.n.push(n.x, n.y, n.z); this.u.push((a + 1) / 2, (b + 1) / 2); this.c.push(shade, shade, shade); }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
function limb(b, R, from, dir, len, r0, r1, n, wander, up = 0) { // a wandering branch; returns its points
  const pts = [from.slice()], d = dir.slice(); let p = from.slice();
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) d[k] += (R() - 0.5) * wander; d[1] += up; const l = Math.hypot(...d); const q = p.map((v, k) => v + (d[k] / l) * (len / n));
    b.rod(p, q, lerp(r0, r1, i / n), lerp(r0, r1, (i + 1) / n) * 1.02, i < 3 && r0 > 0.12 ? 9 : 6); p = q; pts.push(p);
  }
  return pts;
}
export function treeGeo(kind, seed) {
  const R = mulberry32(seed * 977 + 13), b = new GB(), L = new Cards();
  if (kind === 'pine') {
    const H = 6 + R() * 3.5; b.mat('#3b2a22', 0.95);
    const t = limb(b, R, [0, -0.5, 0], [(R() - 0.5) * 0.7, 1, (R() - 0.5) * 0.7], H, 0.34, 0.09, 9, 0.55, 0.16), pads = [];
    for (let i = 3; i < 9; i++) { const a = i * 2.4 + R(), l = lerp(2.7, 1.1, (i - 3) / 6) * (0.8 + R() * 0.4), q = limb(b, R, t[i], [Math.cos(a), 0.12, Math.sin(a)], l, 0.09, 0.03, 4, 0.35, 0.03); pads.push([...q[4], lerp(1.55, 0.95, (i - 3) / 6)], [...q[2], lerp(1.0, 0.7, (i - 3) / 6)]); }
    pads.push([t[9][0], t[9][1] + 0.2, t[9][2], 1.15]);
    for (const [x, y, z, r] of pads) { const n = Math.round(11 * r); for (let k = 0; k < n; k++) { const a = R() * TAU, d = Math.sqrt(R()) * r, h = (1 - (d / r) ** 2) * r * 0.38 * (R() * 1.2 - 0.2); L.add(R, x + Math.cos(a) * d, y + h + 0.1, z + Math.sin(a) * d, 1.0 + R() * 0.55, x, y - r * 0.5, z, clamp(0.55 + h * 0.8 + R() * 0.2, 0.35, 1.1), 1.1); } }
  } else if (kind === 'dead') {
    const grow = (p, d, l, r, lv) => { const q = limb(b, R, p, d, l, r, r * 0.55, 4, 0.5, 0.05); if (lv > 0) for (let i = 0; i < (lv > 1 ? 3 : 2); i++) { const e = q[2 + Math.floor(R() * 3)], a = R() * TAU; grow(e, [Math.cos(a) * 0.9 + d[0] * 0.4, 0.55 + R() * 0.4, Math.sin(a) * 0.9 + d[2] * 0.4], l * (0.5 + R() * 0.2), r * 0.45, lv - 1); } };
    b.mat('#2b2324', 0.96); grow([0, -0.4, 0], [(R() - 0.5) * 0.5, 1, (R() - 0.5) * 0.5], 4 + R() * 2.4, 0.27, 3);
  } else if (kind === 'bamboo') {
    const H = 9 + R() * 4.5, lx = (R() - 0.5) * 1.8, lz = (R() - 0.5) * 1.8, N = 9, at = (t) => [lx * t * t * t, H * t, lz * t * t * t];
    b.mat('#ffffff', 0.42); for (let i = 0; i < N; i++) { const p = at(i / N), q = at((i + 1) / N); b.rod(p, q, lerp(0.062, 0.018, i / N), lerp(0.06, 0.016, (i + 1) / N), 7); b.rod([q[0], q[1] - 0.025, q[2]], [q[0], q[1] + 0.02, q[2]], lerp(0.07, 0.02, (i + 1) / N), undefined, 7); }
    for (let i = 0; i < 17; i++) { const t = 0.42 + 0.58 * Math.pow(R(), 0.8), p = at(t), a = R() * TAU, d = 0.3 + R() * 0.75 * (1.25 - t * 0.6); L.add(R, p[0] + Math.cos(a) * d, p[1] - d * 0.2, p[2] + Math.sin(a) * d, 1.15 + R() * 0.7, p[0], p[1] - 0.8, p[2], 0.55 + 0.55 * t * R() + 0.1); }
  } else { // maple / sakura: spreading crown
    b.mat(kind === 'sakura' ? '#33222a' : '#33241d', 0.94);
    const t = limb(b, R, [0, -0.4, 0], [(R() - 0.5) * 0.6, 1, (R() - 0.5) * 0.6], 2.6 + R() * 0.8, 0.3, 0.19, 5, 0.5, 0.08), blobs = [], n = 6 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + R(), q = limb(b, R, t[3 + (i % 3)], [Math.cos(a), 0.62 + R() * 0.5, Math.sin(a)], 2.1 + R() * 1.3, 0.13, 0.03, 5, 0.5, 0.05); blobs.push([...q[5], 1.25 + R() * 0.5], [...q[3], 0.95]); }
    for (const [x, y, z, r] of blobs) for (let k = 0; k < 15; k++) { const a = R() * TAU, e = Math.acos(1 - R() * 1.7), d = r * (0.55 + 0.45 * R()), px = Math.sin(e) * Math.cos(a) * d, py = Math.cos(e) * d * 0.75, pz = Math.sin(e) * Math.sin(a) * d; L.add(R, x + px, y + py, z + pz, 1.0 + R() * 0.5, x * 0.6, y - r * 0.6, z * 0.6, clamp(0.62 + (py / r) * 0.42 + R() * 0.14, 0.3, 1.1)); }
  }
  return { wood: b.build(), leaves: L.i.length ? L.build() : null };
}
export function rockGeo(seed, flat = 1) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, R = mulberry32(seed * 31 + 7), planes = [];
  for (let i = 0; i < 9; i++) { const a = R() * TAU, e = (R() - 0.35) * 2; planes.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 0.62 + R() * 0.3]); }
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = 1 + (fbm(x * 1.7 + seed, z * 1.7 + y * 1.3, 3) - 0.5) * 0.4; x *= n; y *= n; z *= n; for (const [a, b, c, d] of planes) { const k = x * a + y * b + z * c; if (k > d) { x -= a * (k - d); y -= b * (k - d); z -= c * (k - d); } } p.setXYZ(i, x, y * flat, z); }
  g.computeVertexNormals(); // facets: icosahedron vertices are unshared, so normals come out crisp
  g.setAttribute('aMask', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3)); return g;
}

// ---------- structures: each takes a palette (stone, wood, accent, roof, lamp) and returns geometry ----------
const RED = '#a8241c';
export const Build = {
  torii(b, c, w = 4.6, h = 4.6) {
    const col = c.torii || RED;
    for (const e of [1, -1]) { b.mat(col, 0.5).rod([e * w * 0.5, -0.3, 0], [e * w * 0.46, h, 0], 0.21, 0.17, 14).mat('#15110f', 0.6).cyl(0.27, 0.235, 0.7, e * w * 0.497, 0.1, 0, 0, 0, e * 0.02, 14).mat(col, 0.5).box(0.3, 0.12, 0.34, e * w * 0.46, h, 0); }
    b.box(w * 1.12, 0.26, 0.2, 0, h * 0.78, 0).box(0.26, h * 0.18, 0.16, 0, h * 0.89, 0);
    for (let i = 0; i < 14; i++) { const t0 = i / 14 * 2 - 1, t1 = (i + 1) / 14 * 2 - 1, y = (t) => h + 0.2 + Math.pow(Math.abs(t), 2.6) * 0.42, W = w * 0.76, a = Math.atan2(y(t1) - y(t0), (t1 - t0) * W); b.mat(col, 0.5).box((W * 2) / 14 * 1.06, 0.24, 0.32, ((t0 + t1) / 2) * W, (y(t0) + y(t1)) / 2, 0, 0, 0, a, 0.01).mat('#141012', 0.55).box((W * 2) / 14 * 1.08, 0.15, 0.5, ((t0 + t1) / 2) * W * 1.03, (y(t0) + y(t1)) / 2 + 0.19, 0, 0, 0, a, 0.02); }
    b.mat('#cdb98a', 0.95); for (let i = 0; i < 12; i++) { const f = (t) => [(t * 2 - 1) * w * 0.44, h * 0.72 - Math.sin(t * Math.PI) * 0.36, 0.13]; b.rod(f(i / 12), f((i + 1) / 12), 0.055, 0.055, 7); }
    b.mat('#f2ecdc', 0.9); for (let i = 0; i < 4; i++) { const t = (i + 1) / 5, x = (t * 2 - 1) * w * 0.44, y = h * 0.72 - Math.sin(t * Math.PI) * 0.36; for (let k = 0; k < 3; k++) b.box(0.15, 0.15, 0.008, x + (k % 2 ? 0.055 : -0.02), y - 0.13 - k * 0.12, 0.16, 0, 0, k % 2 ? 0.35 : -0.2, 0.001); }
  },
  stoneLantern(b, c) {
    b.mat(c.stone, 0.92).cyl(0.4, 0.34, 0.2, 0, 0.05, 0, 0, 0, 0, 6).cyl(0.28, 0.22, 0.12, 0, 0.21, 0, 0, 0, 0, 6).cyl(0.145, 0.125, 0.85, 0, 0.68, 0, 0, 0, 0, 10).cyl(0.165, 0.165, 0.07, 0, 0.68, 0).cyl(0.2, 0.34, 0.15, 0, 1.17, 0, 0, 0, 0, 6).cyl(0.34, 0.34, 0.06, 0, 1.27, 0, 0, 0, 0, 6);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + TAU / 12; b.box(0.075, 0.33, 0.075, Math.cos(a) * 0.23, 1.46, Math.sin(a) * 0.23, 0, -a, 0); }
    b.mat(c.lamp, 0.6, 0, 7).cyl(0.17, 0.17, 0.28, 0, 1.46, 0, 0, 0, 0, 6).mat(c.stone, 0.92).add(roofGeo(1.0, 1.0, 0.34, 0.1, 0.12, 5), 0, 1.62, 0).sph(0.085, 0, 1.99, 0, 1, 1.35, 1);
  },
  paperLantern(b, c) {
    b.mat('#241812', 0.85).rod([0, -0.3, 0], [0, 2.6, 0], 0.055, 0.045, 7).rod([-0.1, 2.5, 0], [0.62, 2.62, 0], 0.035, 0.028, 6).rod([0, 2.1, 0], [0.36, 2.56, 0], 0.024, 0.024, 6).cyl(0.075, 0.075, 0.05, 0.55, 2.36, 0).cyl(0.075, 0.075, 0.05, 0.55, 1.8, 0).rod([0.55, 2.36, 0], [0.55, 2.6, 0], 0.008, 0.008, 5);
    b.mat(c.lamp, 0.7, 0, 5).lathe([[0.07, 1.82], [0.15, 1.88], [0.19, 1.98], [0.2, 2.09], [0.19, 2.2], [0.15, 2.29], [0.07, 2.35]], 0.55, 0, 0); b.mat('#50180e', 0.8); for (let i = 0; i < 7; i++) { const y = 1.86 + i * 0.075, r = 0.202 * Math.sin(((y - 1.76) / 0.65) * Math.PI) + 0.003; b.tor(Math.max(r, 0.09), 0.004, TAU, 0.55, y, 0, Math.PI / 2); }
  },
  fence(b, c, l = 3) { b.mat(c.wood, 0.92); for (let i = 0; i <= 2; i++) b.box(0.13, 1.25, 0.13, (i / 2 - 0.5) * l, 0.45, 0, 0, 0, (i % 2 ? 1 : -1) * 0.04); for (const y of [0.42, 0.82]) b.box(l, 0.09, 0.05, 0, y, 0.08, 0, 0, y > 0.5 ? 0.03 : -0.02); },
  grave(b, c) { b.mat(c.stone, 0.95).box(0.62, 0.2, 0.62, 0, 0.05, 0).box(0.44, 0.18, 0.44, 0, 0.23, 0).box(0.27, 0.82, 0.24, 0, 0.72, 0, 0.02, 0, 0.03).mat(c.wood, 0.9); for (let i = 0; i < 3; i++) b.box(0.07, 1.5 - i * 0.2, 0.015, -0.16 + i * 0.15, 0.7, 0.36, -0.06, 0, (i - 1) * 0.09, 0.003); },
  barrel(b) { b.mat('#6b4a2a', 0.88).lathe([[0.26, 0], [0.32, 0.18], [0.335, 0.36], [0.32, 0.54], [0.27, 0.72], [0, 0.72]], 0, 0, 0).mat('#8a7040', 0.9).tor(0.322, 0.017, TAU, 0, 0.16, 0, Math.PI / 2).tor(0.322, 0.017, TAU, 0, 0.56, 0, Math.PI / 2).mat('#e8dcc0', 0.9).box(0.3, 0.3, 0.02, 0, 0.36, -0.33, 0, 0, 0, 0.004); },
  stump(b, c) { b.mat(c.wood, 0.95).cyl(0.42, 0.34, 0.55, 0, 0.18, 0, 0, 0, 0.05, 10).mat('#b08a5a', 0.9).cyl(0.3, 0.3, 0.02, 0.012, 0.462, 0, 0, 0, 0.05, 10); },
  sign(b, c) { b.mat(c.wood, 0.9).box(0.1, 1.7, 0.1, 0, 0.65, 0).box(0.95, 0.52, 0.055, 0, 1.18, -0.07).mat('#e6d7b2', 0.95).box(0.83, 0.4, 0.012, 0, 1.18, -0.104, 0, 0, 0, 0.002).mat('#241a14', 0.95); for (let i = 0; i < 4; i++) b.box(0.035, 0.24 - (i % 2) * 0.06, 0.006, -0.27 + i * 0.18, 1.18, -0.112, 0, 0, (i - 1.5) * 0.05, 0.001).box(0.1, 0.028, 0.006, -0.27 + i * 0.18, 1.2 + (i % 2) * 0.05, -0.112, 0, 0, 0.1, 0.001); b.mat(c.wood, 0.9).box(1.1, 0.06, 0.22, 0, 1.48, -0.04, 0.12); },
  spikes(b, c, w = 2.4, l = 2) { const R = mulberry32(5); for (let i = 0; i < w * l * 4.5; i++) { const x = (R() - 0.5) * w, z = (R() - 0.5) * l, h = 0.55 + R() * 0.45, tx = x + (R() - 0.5) * 0.3, tz = z + (R() - 0.5) * 0.3; b.mat('#9a8a4e', 0.6).rod([x, -0.1, z], [lerp(x, tx, 0.75), h * 0.75, lerp(z, tz, 0.75)], 0.035, 0.034, 6).mat('#d8c890', 0.6).rod([lerp(x, tx, 0.75), h * 0.75, lerp(z, tz, 0.75)], [tx, h, tz], 0.034, 0.002, 6); } },
  pillar(b, c, r = 1.1, h = 26) { b.mat(c.rock, 0.95); const n = 12, R = mulberry32(Math.round(r * 91)); let pr = r; for (let i = 0; i < n; i++) { const q = r * (1 + i * 0.05 + R() * 0.12); b.cyl(q, pr, h / n, (R() - 0.5) * 0.08, -(i + 0.5) * (h / n), (R() - 0.5) * 0.08, 0, R() * 3, 0, 9); pr = q; } b.mat(c.stone, 0.9).cyl(r * 1.04, r * 1.0, 0.14, 0, -0.07, 0, 0, 0, 0, 14); },
  plank(b, c, l, w) { const R = mulberry32(3), n = Math.round(l / 0.34); for (let i = 0; i < n; i++) b.mat(R() > 0.5 ? c.wood : c.wood2 || c.wood, 0.9).box(w * (0.96 + R() * 0.08), 0.09, 0.3, (R() - 0.5) * 0.06, -0.05 + R() * 0.02, (i + 0.5) * (l / n) - l / 2, 0, (R() - 0.5) * 0.05, 0, 0.012); b.mat(c.wood, 0.9); for (const e of [1, -1]) { b.box(0.16, 0.2, l + 0.6, e * w * 0.36, -0.2, 0); const m = Math.max(2, Math.round(l / 2.2)); for (let i = 0; i <= m; i++) { b.mat(c.torii || RED, 0.55).cyl(0.075, 0.075, 1.05, e * w * 0.49, 0.42, (i / m - 0.5) * l).mat('#c79a3a', 0.4, 0.9).sph(0.085, e * w * 0.49, 1.0, (i / m - 0.5) * l, 1, 1.3, 1, 0, 0, 0, 9); } b.mat(c.torii || RED, 0.55).box(0.075, 0.075, l, e * w * 0.49, 0.82, 0).box(0.06, 0.06, l, e * w * 0.49, 0.45, 0); } },
  brokenPost(b, c) { b.mat(c.wood, 0.95).rod([0, -0.5, 0], [0.12, 1.5, 0.05], 0.13, 0.11, 8).rod([0.12, 1.5, 0.05], [0.18, 1.85, 0.02], 0.1, 0.015, 6); },
  column(b, c, h = 4, broken) { b.mat(c.stone, 0.92).box(1.0, 0.3, 1.0, 0, 0.0, 0).cyl(0.4, 0.4, 0.14, 0, 0.2, 0, 0, 0, 0, 18); const n = Math.round(h / 0.8); for (let i = 0; i < n; i++) b.cyl(0.335, 0.33, 0.785, (i % 2) * 0.015, 0.66 + i * 0.8, 0, 0, i, 0, 18); if (!broken) b.cyl(0.36, 0.44, 0.16, 0, 0.3 + n * 0.8, 0, 0, 0, 0, 18).box(1.05, 0.26, 1.05, 0, 0.5 + n * 0.8, 0); },
  foxStatue(b, c) { b.mat(c.stone, 0.85).box(0.7, 0.75, 0.9, 0, 0.3, 0).mat('#cfc9bd', 0.8).sph(0.22, 0, 0.92, 0.12, 0.85, 1.15, 1).sph(0.17, 0, 1.12, -0.06, 0.85, 1.4, 0.8, 0.25).rod([0.08, 0.7, -0.2], [0.07, 1.1, -0.1], 0.05, 0.055, 8).rod([-0.08, 0.7, -0.2], [-0.07, 1.1, -0.1], 0.05, 0.055, 8).sph(0.12, 0, 1.42, -0.1).cyl(0.07, 0.02, 0.18, 0, 1.4, -0.25, -Math.PI / 2 - 0.1, 0, 0, 8); for (const e of [1, -1]) b.cyl(0.05, 0.004, 0.17, e * 0.065, 1.56, -0.07, 0, 0, -e * 0.15, 5); b.sph(0.14, 0, 1.12, 0.36, 0.7, 1.9, 0.8, 0.25).mat(RED, 0.85).box(0.22, 0.18, 0.02, 0, 1.2, -0.215, -0.2, 0, 0, 0.004).tor(0.115, 0.016, TAU, 0, 1.3, -0.08, Math.PI / 2 - 0.2); },
  hut(b, c, burnt = true) { // charred farmhouse frame
    const R = mulberry32(21), w = 6, d = 4.6, h = 2.7, col = burnt ? '#17110f' : c.wood; b.mat(col, 0.95);
    for (const x of [-1, -0.33, 0.33, 1]) for (const z of [-1, 1]) { const k = burnt ? 0.55 + R() * 0.5 : 1; b.box(0.2, h * k, 0.2, (x * w) / 2, (h * k) / 2 - 0.2, (z * d) / 2, 0, 0, (R() - 0.5) * 0.08); }
    b.box(w, 0.2, 0.2, 0, h - 0.15, d / 2, 0, 0, 0.05).box(0.2, 0.2, d, -w / 2, h - 0.2, 0, 0.07); for (let i = 0; i < 7; i++) { const x = (i / 6 - 0.5) * w; if (R() > 0.25) b.rod([x, h - 0.1, d / 2 + 0.4], [x + 0.1, h + 2.1 - R() * 0.6, 0], 0.09, 0.07, 6); if (R() > 0.45) b.rod([x, h - 0.1, -d / 2 - 0.4], [x + 0.1, h + 2.1 - R() * 0.6, 0], 0.09, 0.07, 6); }
    b.rod([-w / 2 - 0.4, h + 2.05, 0], [w / 2, h + 1.9, 0], 0.12, 0.1, 7).mat('#3a2f28', 0.98); for (let i = 0; i < 4; i++) b.box(1.3, 1.1 + R() * 1.1, 0.09, -w / 2 + 0.9 + i * 1.4, 0.55, d / 2 - 0.02, 0, 0, (R() - 0.5) * 0.05); b.mat('#120d0c', 0.98); for (let i = 0; i < 9; i++) b.rod([(R() - 0.5) * w, 0.05, (R() - 0.5) * d], [(R() - 0.5) * w * 1.3, 0.25 + R() * 0.6, (R() - 0.5) * d * 1.3], 0.08, 0.05, 6);
    b.mat('#ff6a1a', 0.9, 0, 3); for (let i = 0; i < 16; i++) b.box(0.12 + R() * 0.25, 0.05, 0.1 + R() * 0.2, (R() - 0.5) * w, 0.04, (R() - 0.5) * d, 0, R() * 3, 0, 0.01);
  },
  wall(b, c, l = 6, h = 3.4) { // plastered castle wall on battered stone, with a tiled coping
    b.mat(c.stone, 0.93); const R = mulberry32(9); for (let y = 0; y < 3; y++) for (let i = 0; i < 6; i++) b.box(l / 6 * 0.985, 0.48, 1.15 - y * 0.12, ((i + 0.5 + (y % 2) * 0.0) / 6 - 0.5) * l, 0.05 + y * 0.48, 0, (R() - 0.5) * 0.03, (R() - 0.5) * 0.03, 0, 0.05);
    b.mat(c.plaster || '#b9b1a2', 0.95).box(l, h - 1.4, 0.5, 0, 1.35 + (h - 1.4) / 2, 0, 0, 0, 0, 0.01).mat(c.wood, 0.9).box(l, 0.16, 0.6, 0, h - 0.08, 0).box(l, 0.1, 0.56, 0, 1.4, 0); for (const x of [-0.3, 0.3]) b.mat('#0c0a0a', 0.95).box(0.18, 0.32, 0.52, x * l, h * 0.68, 0, 0, 0, 0, 0.004);
    b.mat(c.roof, 0.6, 0.1); for (const e of [1, -1]) { b.box(l, 0.07, 0.72, 0, h + 0.2, e * 0.32, e * 0.42, 0, 0, 0.01); for (let i = 0; i < l / 0.3; i++) b.cyl(0.055, 0.055, 0.74, -l / 2 + 0.15 + i * 0.3, h + 0.24, e * 0.33, Math.PI / 2 + e * 0.42, 0, 0, 7); } b.cyl(0.12, 0.12, l, 0, h + 0.42, 0, 0, 0, Math.PI / 2, 8);
  },
  hall(b, c, w = 11, d = 7, tiers = 1) { // shrine hall, or a castle keep when stacked
    let y = 0; const stone = tiers > 1 ? 3.4 : 0.8, R = mulberry32(4);
    if (tiers > 1) for (let r = 0; r < 5; r++) for (const [L, D, ry] of [[w + 3.4 - r * 0.6, d + 3.4 - r * 0.6, 0], [d + 3.4 - r * 0.6, w + 3.4 - r * 0.6, Math.PI / 2]]) for (const e of [1, -1]) { const n = Math.round(L / 1.3); b.at(new THREE.Matrix4().makeRotationY(ry)); for (let i = 0; i < n; i++) b.mat(R() > 0.5 ? c.stone : c.rock, 0.94).box((L / n) * 0.98, stone / 5 * 0.98, 1, ((i + 0.5) / n - 0.5) * L, (r + 0.5) * (stone / 5) - 0.3, e * (D / 2 - 0.5), 0, 0, 0, 0.06); b.at(null); }
    else b.mat(c.stone, 0.93).box(w + 1.6, stone, d + 1.6, 0, stone / 2 - 0.2, 0, 0, 0, 0, 0.06); y = stone - 0.25;
    for (let t = 0; t < tiers; t++) {
      const k = 1 - t * 0.2, W = w * k, D = d * k, H = tiers > 1 ? 2.7 - t * 0.15 : 3.1; b.mat(c.plaster || '#c9c0ae', 0.93).box(W * 0.94, H, D * 0.94, 0, y + H / 2, 0, 0, 0, 0, 0.02);
      const n = Math.max(4, Math.round(W / 1.7)), m = Math.max(3, Math.round(D / 1.7)); b.mat(c.torii && tiers === 1 ? c.torii : c.wood, 0.7);
      for (let i = 0; i <= n; i++) for (const e of [1, -1]) b.box(0.22, H, 0.22, (i / n - 0.5) * W * 0.96, y + H / 2, e * D * 0.475); for (let i = 0; i <= m; i++) for (const e of [1, -1]) b.box(0.22, H, 0.22, e * W * 0.475, y + H / 2, (i / m - 0.5) * D * 0.96);
      for (const q of [0.06, 0.5, 0.96]) b.box(W * 0.98, 0.14, D * 0.98, 0, y + H * q, 0, 0, 0, 0, 0.01);
      b.mat(c.lamp, 0.8, 0, 2.2); for (let i = 0; i < n; i++) if ((i + t) % 2 === 0) for (const e of [1, -1]) b.box(W / n * 0.62, H * 0.32, 0.03, ((i + 0.5) / n - 0.5) * W * 0.96, y + H * 0.72, e * D * 0.476, 0, 0, 0, 0.002);
      if (tiers === 1) { b.mat('#0b0708', 0.95).box(2.4, 2.5, 0.06, 0, y + 1.25, -D * 0.475).mat(c.lamp, 0.8, 0, 1.6).box(1.9, 1.9, 0.02, 0, y + 1.15, -D * 0.475 - 0.03, 0, 0, 0, 0.002).mat('#1a0f0c', 0.9); for (let i = 0; i < 5; i++) b.box(0.05, 2, 0.03, -0.8 + i * 0.4, y + 1.15, -D * 0.475 - 0.05, 0, 0, 0, 0.004); for (let i = 0; i < 4; i++) b.mat(c.stone, 0.93).box(3.4, 0.2, 0.42, 0, stone - 0.35 - i * 0.2, -d / 2 - 1.0 - i * 0.4); }
      y += H; const last = t === tiers - 1; b.mat(c.roof, 0.55, 0.12).add(roofGeo(W + 3, D + 3, last ? 2.7 : 1.25, last ? 0.5 : 0.8, 0.55, 0.3), 0, y - 0.12, 0); if (last) { b.mat(c.roof, 0.5, 0.2).box((W + 3) * 0.5 + 0.4, 0.34, 0.32, 0, y + 2.6, 0).mat('#d9a843', 0.35, 0.95); for (const e of [1, -1]) b.box(0.28, 0.75, 0.24, e * (W + 3) * 0.26, y + 3, 0, 0, 0, e * -0.35, 0.05); } y += last ? 2.6 : 0.75;
    }
  },
  gate(b, c, w = 6.5) { // roofed gatehouse marking the end of a road chapter
    b.mat(c.wood, 0.85); for (const e of [1, -1]) { b.box(0.46, 4.7, 0.46, e * w / 2, 2.1, 0).box(0.32, 4.4, 0.32, e * w / 2, 2, 1.6).mat('#8a6a30', 0.4, 0.9).box(0.5, 0.12, 0.5, e * w / 2, 0.4, 0).box(0.5, 0.12, 0.5, e * w / 2, 3.2, 0).mat(c.wood, 0.85).box(1.15, 3.7, 0.16, e * (w / 2 - 0.4), 1.7, 0.95, 0, e * 1.2, 0); }
    b.box(w + 1.4, 0.42, 0.46, 0, 4.1, 0).box(w + 0.8, 0.26, 0.3, 0, 3.5, 0); b.mat(c.roof, 0.55, 0.12).add(roofGeo(w + 3.2, 4.4, 1.9, 0.62, 0.5, 0.28), 0, 4.55, 0.6).box((w + 3.2) * 0.62 + 0.3, 0.3, 0.3, 0, 6.42, 0.6).mat('#1c1310', 0.8).box(1.9, 0.75, 0.08, 0, 4.12, -0.3).mat('#d9a843', 0.35, 0.95); for (let i = 0; i < 3; i++) b.box(0.05, 0.42, 0.02, -0.5 + i * 0.5, 4.12, -0.36, 0, 0, 0.1 * (i - 1), 0.002).box(0.28, 0.05, 0.02, -0.5 + i * 0.5, 4.16 - (i % 2) * 0.1, -0.36, 0, 0, 0, 0.002);
  },
  shrine(b, c) { // wayside healing shrine
    b.mat(c.stone, 0.92).box(1.9, 0.4, 1.7, 0, 0.1, 0).box(1.5, 0.3, 1.3, 0, 0.42, 0).mat(c.torii || RED, 0.55); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(0.13, 1.35, 0.13, x * 0.52, 1.2, z * 0.42); b.mat('#2a1a14', 0.85).box(0.95, 1.1, 0.72, 0, 1.15, 0.05).mat('#ffd48a', 0.6, 0, 6).box(0.55, 0.7, 0.02, 0, 1.15, -0.325, 0, 0, 0, 0.002).mat('#2a1a14', 0.85).box(0.04, 0.72, 0.04, 0, 1.15, -0.34).box(0.58, 0.04, 0.04, 0, 1.2, -0.34);
    b.mat(c.roof, 0.55, 0.12).add(roofGeo(2.3, 2.1, 0.85, 0.5, 0.22, 0.18), 0, 1.92, 0).box(1.35, 0.13, 0.15, 0, 2.75, 0).mat('#cdb98a', 0.95); for (let i = 0; i < 8; i++) { const f = (t) => [(t * 2 - 1) * 0.6, 1.74 - Math.sin(t * Math.PI) * 0.12, -0.5]; b.rod(f(i / 8), f((i + 1) / 8), 0.04, 0.04, 6); }
  },
  banner(b, c) { b.mat('#1a120e', 0.8).rod([0, -0.4, 0], [0, 4.7, 0], 0.045, 0.035, 7).rod([-0.05, 4.5, 0], [0.85, 4.5, 0], 0.022, 0.022, 6); },
};
export function bannerCloth(col, mon = '#f2ead8') { // uv.y = distance from the pole: how freely it flaps
  const q = [], u = [], qm = [], um = []; const X = 6, Y = 14, f = (i, j) => [0.05 + (i / X) * 0.78, 4.46 - (j / Y) * 3.0, 0], w = (i, j) => [i / X, (i / X) * (0.35 + 0.65 * (j / Y))];
  for (let i = 0; i < X; i++) for (let j = 0; j < Y; j++) { const a = [f(i, j), f(i, j + 1), f(i + 1, j + 1), f(i + 1, j)], v = [w(i, j), w(i, j + 1), w(i + 1, j + 1), w(i + 1, j)]; const dx = i - 2.5, dy = (j - 3.5) * 0.9, emblem = Math.hypot(dx, dy) < 2.1 || j === 12; (emblem ? qm : q).push(a); (emblem ? um : u).push(v); }
  return new GB().mat(col, 0.9).add(quadGeo(q, u)).mat(mon, 0.9).add(quadGeo(qm, um)).build();
}
export function grassGeo(kind) { // a tuft: several curved, tapering blades
  const p = [], n = [], u = [], ix = [], R = mulberry32(kind === 'reed' ? 8 : 3), N = kind === 'reed' ? 5 : 13;
  for (let k = 0; k < N; k++) {
    const a = R() * TAU, r = Math.sqrt(R()) * 0.4, x = Math.cos(a) * r, z = Math.sin(a) * r, h = (kind === 'reed' ? 0.85 : 0.34) * (0.5 + R() * 0.8), w = kind === 'reed' ? 0.02 : 0.009 + R() * 0.007, b = R() * TAU, dx = Math.cos(b), dz = Math.sin(b), ln = 0.1 + R() * 0.22, o = p.length / 3;
    for (let s = 0; s <= 3; s++) { const t = s / 3, ww = w * (1 - t * t * 0.92), lx = Math.cos(a) * ln * t * t * h * 2, lz = Math.sin(a) * ln * t * t * h * 2; for (const e of [-1, 1]) { p.push(x + lx + dx * ww * e, h * t, z + lz + dz * ww * e); n.push(-dz + dx * e * 0.5, 0.5, dx + dz * e * 0.5); u.push((e + 1) / 2, t); } if (s) { const q = o + (s - 1) * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
}
