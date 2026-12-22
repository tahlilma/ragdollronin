// Characters: procedurally built armoured figures. Each body part is a rigid mesh, posed every frame from
// joint positions (two-bone IK for arms and legs). Rigid parts make ragdolls and dismemberment exact.
import * as THREE from 'three';
import { TAU, clamp, lerp, damp, rand, angDiff, Settings } from './util.js';
import { GB, katana, spear, kanabo, bow, quadGeo } from './geo.js';
import { uber, Gfx, U, WOUNDS } from './gfx.js';
import { Ragdoll, Piece, looseLimb } from './ragdoll.js';

const V3 = THREE.Vector3, Qt = THREE.Quaternion, M4 = THREE.Matrix4;
export const STYLES = {
  samurai: { gi: '#3a1d24', hakama: '#1d1520', armor: '#7d1c26', trim: '#d9a843', cord: '#c9973a', hat: 'kabuto', helm: '#1c1518', crest: '#e8b84a', mask: '#2a0d11', eye: '#ffb53a', skin: '#b98d68', blade: '#cfd8db', hilt: '#3a1414', sode: true },
  heavy: { gi: '#15171d', hakama: '#101218', armor: '#262b35', trim: '#aeb8c4', cord: '#d8343c', hat: 'kabuto', helm: '#12151b', crest: '#d8343c', mask: '#8c1a20', eye: '#ff4a3a', skin: '#a87d5c', blade: '#cfd8db', hilt: '#101010', sode: true, bulk: 1.28, crestBig: true },
  spear: { gi: '#4a3c2a', hakama: '#2b2819', armor: '#5d4a2a', trim: '#221c12', cord: '#a3262e', hat: 'jingasa', kasa: '#241f1c', eye: null, skin: '#c0946e', hilt: '#6b2a1e', blade: '#e4ecef' },
  ninja: { gi: '#1c2032', hakama: '#141724', armor: null, trim: '#3a3f58', cord: '#8e1a2c', hat: 'hood', hood: '#151827', eye: '#e8f4ff', skin: '#c0946e', blade: '#aeb9c4', hilt: '#15151a', scarf: '#c01f30', slim: 0.92 },
  archer: { gi: '#41502f', hakama: '#262c1d', armor: '#3a2f22', trim: '#8a6a3a', cord: '#8a6a3a', hat: 'kasa', kasa: '#b08a50', eye: null, skin: '#c0946e', robe: true, quiver: true },
  ronin: { gi: '#2f2b48', hakama: '#12101a', armor: null, trim: '#8f2a2a', cord: '#8f2a2a', hat: 'kasa', kasa: '#8a6a3c', eye: '#bfe8ff', skin: '#c69a76', blade: '#eef6f8', hilt: '#1a1a1a', tsuba: '#b9b9c2', robe: true, scarf: '#5a1420', hair: true },
  shogun: { gi: '#17151c', hakama: '#241013', armor: '#17181f', trim: '#e0b040', cord: '#c2202c', hat: 'kabuto', helm: '#0e0e14', crest: '#f0c050', mask: '#a01620', eye: '#ff2a1a', skin: '#a87d5c', blade: '#f2f6ff', hilt: '#3a0d10', tsuba: '#d4a640', sode: true, bulk: 1.15, crestBig: true, horns: true, cape: '#7a0f18' },
  oni: { gi: '#9a2a1c', hakama: '#c98a24', oni: true, skin: '#a52d1e', trim: '#3a2a20', cord: '#e8dcc0', hat: 'oni', eye: '#ffd84a', bulk: 1.75 },
  tengu: { gi: '#d8d2c4', hakama: '#2c2e42', armor: null, trim: '#d4a62a', cord: '#c2402a', hat: 'tengu', eye: '#ffe060', skin: '#a81e1a', blade: '#e9eef6', hilt: '#251818', tsuba: '#d4a62a', robe: true, pom: true },
  kitsune: { gi: '#f1ece4', hakama: '#b01a30', armor: null, trim: '#7fd8ff', cord: '#c3243a', hat: 'fox', eye: '#ff3048', skin: '#f3e6da', robe: true, skirt: true, hairLong: '#f4f1ee', slim: 0.92 },
  player: { gi: '#d9d2c0', hakama: '#232d48', armor: '#2a2f3e', trim: '#d9a843', cord: '#c3262f', hat: 'band', hairCol: '#0e0b10', band: '#e5323d', eye: null, skin: '#c89c76', blade: '#e9f5f7', hilt: '#1c2438', tsuba: '#2a2622', robe: true },
};
export const PARTS = ['hips', 'chest', 'head', 'uaR', 'faR', 'uaL', 'faL', 'thR', 'shR', 'thL', 'shL', 'ftR', 'ftL'];
const UA = 0.28, FA = 0.27, TH = 0.44, SH = 0.43;

// ---------- body part geometry ----------
const partCache = new Map();
function lamellar(b, s, w, y0, y1, r0, r1, rows, sz, arc = TAU, a0 = 0) { // stacked, laced armour plates
  const pts = []; for (let i = 0; i < rows; i++) { const t = i / rows, r = lerp(r0, r1, t), y = lerp(y0, y1, t), h = (y1 - y0) / rows; pts.push([r + 0.012, y], [r + 0.004, y + h * 0.86], [r - 0.006, y + h * 0.9]); }
  b.mat(s.armor, 0.36, 0.55).lathe(pts, 0, 0, 0, w, sz, 0, 0, 0, 26, a0, arc);
  b.mat(s.cord, 0.85); // lacing
  for (let i = 0; i < rows; i++) { const t = i / rows, r = lerp(r0, r1, t) + 0.013, y = lerp(y0, y1, t) + ((y1 - y0) / rows) * 0.45, n = Math.round((arc / TAU) * 18); for (let k = 0; k < n; k++) { const a = a0 + ((k + 0.5) / n) * arc; b.box(0.008, 0.02, 0.005, Math.sin(a) * r * w, y, Math.cos(a) * r * sz, 0, a, 0, 0.001); } }
}
function plates(b, s, w, n, h, x, y, z, rx, ry, rz) { // sode / tasset: a hanging column of plates
  const m = new M4().compose(new V3(x, y, z), new Qt().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(1, 1, 1));
  b.at(m);
  for (let i = 0; i < n; i++) {
    b.mat(s.armor, 0.34, 0.6).box(w * (1 + i * 0.03), h * 0.95, 0.014, 0, -h * (i + 0.5), -0.004 * i, 0.12, 0, 0, 0.004);
    b.mat(s.cord, 0.85).box(w * (1 + i * 0.03) * 0.96, 0.011, 0.016, 0, -h * (i + 0.86), -0.004 * i - 0.003, 0, 0, 0, 0.002);
  }
  b.mat(s.trim, 0.35, 0.9).box(w * 1.02, 0.016, 0.018, 0, 0, 0, 0, 0, 0, 0.003);
  b.at(null);
}
const PART = {
  hips(b, s, k) {
    b.mat(s.gi, 0.9).sph(0.15 * k, 0, 0.02, 0, 1.05, 0.85, 0.8);
    if (s.oni) {
      b.mat(s.hakama, 0.95).lathe([[0.2 * k, -0.27], [0.215 * k, -0.26], [0.19 * k, -0.02], [0.17 * k, 0.1]], 0, 0, 0, 1.05, 0.85).lathe([[0.18 * k, 0], [0.2 * k, -0.265]], 0, 0, 0, 1.05, 0.85);
      b.mat('#22140c', 0.95); for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, y = -0.02 - (i % 3) * 0.075; b.box(0.055, 0.02, 0.012, Math.sin(a) * 0.212 * k, y, Math.cos(a) * 0.172 * k, 0, a, 0.5 * (i % 2 ? 1 : -1), 0.003); }
      b.mat(s.cord, 0.9).tor(0.178 * k, 0.03, TAU, 0, 0.1, 0, Math.PI / 2, 0, 0, 1.05, 0.88); for (let i = 0; i < 4; i++) b.box(0.05, 0.13, 0.004, -0.15 + i * 0.1, 0.0, -0.165 * k, 0.1, 0, i % 2 ? 0.1 : -0.1, 0.001);
      return;
    }
    if (s.skirt) { // one long pleated skirt, down to the feet
      b.mat(s.hakama, 0.9); for (const L of [[[0.36, -0.82], [0.27, -0.6], [0.205, -0.3], [0.178, -0.08], [0.158, 0.05], [0.13, 0.13]], [[0.19, -0.3], [0.262, -0.6], [0.352, -0.82]]]) { const g = new THREE.LatheGeometry(L.map((q) => new THREE.Vector2(q[0] * k, q[1])), 48), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.floor(i / L.length), f = 1 + (a % 4 < 2 ? 0.045 : -0.045) * Math.min(1, (0.1 - y) * 1.4); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f * 0.92 + Math.max(0, -y - 0.2) * 0.12); } g.computeVertexNormals(); b.add(g, 0, 0, 0); }
    } else b.mat(s.hakama, 0.93).lathe([[0.2 * k, -0.2], [0.185 * k, -0.08], [0.16 * k, 0.05], [0.135 * k, 0.12]], 0, 0, 0, 1.02, 0.86);
    b.mat(s.cord, 0.8).lathe([[0.145 * k, 0.05], [0.152 * k, 0.1], [0.143 * k, 0.15]], 0, 0, 0, 1.05, 0.86).box(0.06, 0.045, 0.03, 0.02, 0.1, -0.135 * k).box(0.024, 0.16, 0.012, -0.01, -0.01, -0.165 * k, 0.12, 0, 0.1).box(0.024, 0.13, 0.012, 0.045, 0.0, -0.163 * k, 0.12, 0, -0.14);
    if (s.armor) { const n = s.bulk ? 7 : 6; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + TAU / n / 2; plates(b, s, 0.125 * k, 4, 0.062, Math.sin(a) * 0.165 * k, 0.06, Math.cos(a) * 0.145 * k, 0, a + Math.PI, 0); } }
    if (s.blade) { b.mat('#15100f', 0.3, 0.1).rod([-0.17 * k, 0.12, -0.12], [-0.23 * k, -0.08, 0.5], 0.017, 0.013, 8).mat(s.trim || '#d9a843', 0.3, 0.9).rod([-0.17 * k, 0.12, -0.12], [-0.173 * k, 0.11, -0.09], 0.019, 0.019, 8); }
  },
  chest(b, s, k) {
    if (s.oni) {
      b.mat(s.skin, 0.62).sph(0.2 * k, 0, 0.12, 0, 0.95, 0.95, 0.78).sph(0.23 * k, 0, 0.27, 0.01, 1.08, 0.72, 0.76).sph(0.12 * k, 0.085 * k, 0.27, -0.09 * k, 1.05, 0.8, 0.7).sph(0.12 * k, -0.085 * k, 0.27, -0.09 * k, 1.05, 0.8, 0.7).sph(0.15 * k, 0, 0.36, 0.05, 1.3, 0.7, 0.8);
      for (let i = 0; i < 6; i++) b.sph(0.052 * k, (i % 2 ? 1 : -1) * 0.045 * k, 0.17 - (i >> 1) * 0.075, -0.132 * k, 1, 0.75, 0.6);
      b.mat('#1b0f10', 0.95); for (let i = 0; i < 26; i++) { const a = rand(-1.4, 1.4), y = 0.3 + rand(0, 0.12); b.add(prongs, Math.sin(a) * 0.15 * k, y, 0.1 * k, 1.1 + rand(-0.3, 0.3), a * 0.6, 0, 0.04, rand(0.12, 0.24), 0.04); }
      b.mat('#e8dcc0', 0.5); for (let i = 0; i < 9; i++) { const a = -1.2 + (i / 8) * 2.4; b.sph(0.028, Math.sin(a) * 0.17 * k, 0.33 - Math.cos(a) * 0.12, -Math.cos(a) * 0.13 * k - 0.05, 1, 1.1, 1, 0, 0, 0, 8); }
      return;
    }
    b.mat(s.gi, 0.92).lathe([[0.125 * k, -0.04], [0.14 * k, 0.06], [0.165 * k, 0.2], [0.17 * k, 0.29], [0.125 * k, 0.345], [0.055, 0.375]], 0, 0, 0, 1.12, 0.78);
    b.mat(s.skin, 0.7).cyl(0.052, 0.05, 0.1, 0, 0.385, 0);
    b.mat(s.robe ? '#efe9dc' : s.trim, 0.85); for (const e of [1, -1]) b.box(0.03, 0.26, 0.012, e * 0.046, 0.27, -0.118 * k - (e > 0 ? 0.006 : 0), -0.24, 0, e * 0.42, 0.003); // crossed collar
    if (s.armor && !s.robe) {
      lamellar(b, s, 1.12 * k, -0.03, 0.27, 0.142, 0.168, 6, 0.86 * k);
      b.mat(s.armor, 0.32, 0.65).box(0.2 * k, 0.1, 0.02, 0, 0.29, -0.122 * k, -0.16).mat(s.trim, 0.3, 0.95).box(0.21 * k, 0.012, 0.024, 0, 0.345, -0.113 * k, -0.16).sph(0.02, 0, 0.29, -0.137 * k, 1, 1, 0.5);
      for (const e of [1, -1]) b.mat(s.armor, 0.35, 0.6).box(0.06, 0.02, 0.24, e * 0.1 * k, 0.345, 0, 0, 0, -e * 0.25).mat(s.cord, 0.8).cap(0.008, 0.05, e * 0.1 * k, 0.33, -0.125 * k, 0.5);
    } else if (s.armor) { b.mat(s.armor, 0.45, 0.4).lathe([[0.15, 0.0], [0.176, 0.15], [0.18, 0.24], [0.165, 0.25]], 0, 0, 0, 1.12, 0.84, 0, 0, 0, 20, Math.PI * 0.62, Math.PI * 0.76); b.mat(s.trim, 0.8).box(0.03, 0.42, 0.012, 0, 0.17, -0.135, -0.1, 0, 0.75); }
    if (s.pom) { b.mat('#d8502e', 0.95); for (let i = 0; i < 4; i++) b.sph(0.034, (i % 2 ? 1 : -1) * 0.08, 0.27 - (i >> 1) * 0.12, -0.145, 1, 1, 1, 0, 0, 0, 9); b.mat('#20222e', 0.8); for (const e of [1, -1]) b.box(0.022, 0.36, 0.01, e * 0.08, 0.2, -0.13, -0.1, 0, 0, 0.002); }
    if (s.quiver) { b.mat('#2a1a12', 0.7).cyl(0.045, 0.055, 0.42, 0.06, 0.2, 0.17, 0.12, 0, -0.35); b.mat('#d8c8a0', 0.8); for (let i = 0; i < 7; i++) { const x = 0.14 + rand(-0.03, 0.03), z = 0.2 + rand(-0.03, 0.03); b.cyl(0.004, 0.004, 0.2, x, 0.44, z, 0.12, 0, -0.35, 5).box(0.024, 0.07, 0.003, x + 0.03, 0.52, z, 0.12, i, -0.35, 0.0005); } }
    if (s.cape) { b.mat(s.cape, 0.9); const q = []; for (let i = 0; i < 10; i++) for (let j = 0; j < 9; j++) { const f = (u, w) => { const a = (u / 10 - 0.5) * 2; return [a * (0.24 + w * 0.032) * k, 0.34 - w * 0.115, 0.13 * k + w * 0.026 + Math.cos(u * 2.1) * 0.012 * w * 0.4 - Math.abs(a) * 0.06]; }; q.push([f(i, j), f(i, j + 1), f(i + 1, j + 1), f(i + 1, j)]); } b.add(quadGeo(q)); b.add(quadGeo(q.map((e) => e.slice().reverse())), 0, 0, -0.006); }
  },
  head(b, s) {
    const face = s.hat === 'tengu' || s.hat === 'oni' ? s.skin : s.skin;
    b.mat(face, 0.62).sph(0.098, 0, 0.165, -0.005, 0.86, 1.12, 0.98).sph(0.06, 0, 0.1, -0.035, 0.95, 0.75, 1).box(0.02, 0.045, 0.03, 0, 0.158, -0.098, -0.25, 0, 0, 0.007);
    const eyes = (y, z, w = 0.017, glow = 3) => { if (!s.eye) { b.mat('#0c0808', 0.3); glow = 0; } else b.mat(s.eye, 0.4, 0, glow); for (const e of [1, -1]) b.sph(w, e * 0.035, y, z, 1.25, 0.5, 0.6, 0, 0, e * -0.2, 8); };
    if (s.hat === 'kabuto') {
      b.mat(s.helm, 0.3, 0.75).dome(0.132, 0, 0.19, 0.008, 0.95, 0.95, 1.08);
      b.mat(s.trim, 0.35, 0.95); for (let i = 0; i < 9; i++) { const a = -1.2 + (i / 8) * 2.4; b.tor(0.1335, 0.0028, Math.PI, 0, 0.19, 0.008, 0, Math.PI / 2 + a * 0.75, 0, 0.98, 0.955, 1, 14); }
      b.sph(0.016, 0, 0.317, 0.008, 1, 0.8, 1);
      for (let i = 0; i < 4; i++) { const r = 0.128 + i * 0.021, y = 0.185 - i * 0.034; b.mat(s.armor, 0.35, 0.6).lathe([[r + 0.018, y - 0.034], [r + 0.002, y]], 0, 0, 0.012, 1, 1.08, 0, 0, 0, 24, -Math.PI * 0.72, Math.PI * 1.44); b.mat(s.cord, 0.85).lathe([[r + 0.0195, y - 0.034], [r + 0.0185, y - 0.026]], 0, 0, 0.012, 1, 1.08, 0, 0, 0, 24, -Math.PI * 0.72, Math.PI * 1.44); }
      b.mat(s.helm, 0.3, 0.7).box(0.19, 0.012, 0.07, 0, 0.196, -0.142, 0.22, 0, 0, 0.004).mat(s.trim, 0.3, 0.95).box(0.195, 0.008, 0.01, 0, 0.189, -0.176, 0.22, 0, 0, 0.002);
      for (const e of [1, -1]) b.mat(s.trim, 0.35, 0.9).box(0.05, 0.06, 0.008, e * 0.135, 0.19, -0.075, 0, e * 0.9, e * -0.2, 0.003);
      const cr = s.crestBig ? 1.35 : 1; b.mat(s.crest, 0.25, 1, 0.05).add(horn, 0, 0.225, -0.145, -0.18, 0, 0, cr, cr, 1).sph(0.022, 0, 0.225, -0.148, 1, 1, 0.5);
      if (s.horns) for (const e of [1, -1]) { b.mat('#d8cbb0', 0.4); let p = [e * 0.09, 0.25, -0.06]; for (let i = 0; i < 6; i++) { const q = [p[0] + e * (0.045 - i * 0.006), p[1] + 0.012 + i * 0.012, p[2] - 0.012]; b.rod(p, q, 0.021 - i * 0.0032, 0.018 - i * 0.0032, 8); p = q; } }
      // menpo: lacquered face mask with a snarl
      b.mat(s.mask, 0.28, 0.35).sph(0.086, 0, 0.118, -0.03, 0.98, 0.78, 0.98).box(0.026, 0.05, 0.034, 0, 0.142, -0.108, -0.3, 0, 0, 0.008);
      b.mat('#e8e0cc', 0.4); for (let i = 0; i < 6; i++) b.cyl(0.0055, 0.002, 0.016, -0.025 + i * 0.01, 0.094, -0.111, Math.PI, 0, 0, 5);
      b.mat('#b9b0a4', 0.95).box(0.075, 0.014, 0.012, 0, 0.112, -0.112, 0, 0, 0, 0.004);
      b.mat('#050304', 0.9).box(0.13, 0.03, 0.03, 0, 0.176, -0.088, 0, 0, 0, 0.006); eyes(0.174, -0.103, 0.0125, 6);
      b.mat(s.gi, 0.9).cyl(0.075, 0.066, 0.06, 0, 0.045, 0);
      return;
    }
    if (s.hat === 'hood') {
      b.mat(s.hood, 0.92).sph(0.112, 0, 0.175, 0.012, 0.95, 1.14, 1.02).sph(0.09, 0, 0.1, -0.022, 1, 0.8, 1).lathe([[0.1, 0.0], [0.075, 0.05], [0.07, 0.09]], 0, 0, 0).mat(s.skin, 0.7).box(0.13, 0.034, 0.03, 0, 0.172, -0.092, 0, 0, 0, 0.012); eyes(0.172, -0.108, 0.012, 2.5);
      b.mat('#59607a', 0.35, 0.9).box(0.11, 0.034, 0.014, 0, 0.212, -0.094, 0.25, 0, 0, 0.004).mat(s.cord, 0.8).tor(0.108, 0.009, TAU, 0, 0.21, 0.01, Math.PI / 2, 0, 0, 0.95, 1.02);
      return;
    }
    const hair = s.hairCol || '#120e12';
    if (s.hat === 'fox') {
      b.mat(s.hairLong, 0.55).sph(0.116, 0, 0.18, 0.02, 0.95, 1.08, 1).box(0.17, 0.62, 0.05, 0, -0.1, 0.095, 0.06, 0, 0, 0.022).box(0.045, 0.46, 0.045, 0.095, 0.0, -0.01, 0, 0, 0.06, 0.015).box(0.045, 0.46, 0.045, -0.095, 0.0, -0.01, 0, 0, -0.06, 0.015);
      b.mat('#faf6f0', 0.35).sph(0.093, 0, 0.158, -0.028, 0.96, 1.08, 0.92).cyl(0.05, 0.012, 0.09, 0, 0.13, -0.135, -Math.PI / 2 - 0.12, 0, 0, 10);
      for (const e of [1, -1]) { b.mat('#faf6f0', 0.6).cyl(0.042, 0.003, 0.13, e * 0.066, 0.305, 0, 0, 0, -e * 0.2, 4).mat('#c3243a', 0.7).cyl(0.024, 0.002, 0.095, e * 0.066, 0.295, -0.016, 0, 0, -e * 0.2, 4).box(0.05, 0.007, 0.01, e * 0.052, 0.128, -0.1, 0, e * 0.5, e * 0.35, 0.002).box(0.012, 0.03, 0.01, e * 0.018, 0.215, -0.108, -0.3, 0, e * -0.4, 0.002); b.mat(s.eye, 0.4, 0, 5).box(0.036, 0.009, 0.01, e * 0.038, 0.167, -0.109, 0, e * 0.3, e * 0.35, 0.002); }
      b.mat('#1a0c10', 0.4).sph(0.012, 0, 0.128, -0.182).mat('#ffd76a', 0.3, 0.9).sph(0.015, 0.1, 0.24, -0.05).sph(0.015, -0.1, 0.24, -0.05);
      return;
    }
    if (s.hat === 'oni') {
      b.mat(s.skin, 0.6).sph(0.118, 0, 0.16, -0.01, 1, 1.02, 1).box(0.13, 0.085, 0.1, 0, 0.09, -0.052, 0.1, 0, 0, 0.03).box(0.17, 0.036, 0.05, 0, 0.205, -0.1, 0.35, 0, 0, 0.014).sph(0.028, 0, 0.152, -0.122, 1.3, 0.9, 1);
      b.mat('#2a0808', 0.6).box(0.095, 0.03, 0.02, 0, 0.098, -0.105, 0, 0, 0, 0.005).mat('#efe3c4', 0.35); for (const e of [1, -1]) { b.cyl(0.013, 0.001, 0.07, e * 0.036, 0.128, -0.116, -0.2, 0, -e * 0.1, 6); let p = [e * 0.05, 0.25, -0.045]; for (let i = 0; i < 6; i++) { const q = [p[0] + e * (0.02 - i * 0.004), p[1] + 0.03 + i * 0.004, p[2] - 0.004 + i * 0.004]; b.rod(p, q, 0.026 - i * 0.0041, 0.022 - i * 0.0041, 8); p = q; } }
      for (let i = 0; i < 6; i++) b.cyl(0.0065, 0.001, 0.018, -0.03 + i * 0.012, 0.107, -0.114, Math.PI, 0, 0, 5);
      eyes(0.178, -0.112, 0.018, 6); b.mat('#1b0f10', 0.95); for (let i = 0; i < 46; i++) { const a = rand(-2.2, 2.2), e = rand(0.1, 1.2); b.add(prongs, Math.sin(a) * 0.105 * Math.cos(e), 0.18 + Math.sin(e) * 0.1, Math.cos(a) * 0.1 * Math.cos(e) + 0.01, 0.9 - e * 0.6, a, 0, 0.03, rand(0.1, 0.22), 0.03); }
      return;
    }
    // bare or hatted heads: topknot hair, then the hat
    b.mat(hair, 0.6).sph(0.106, 0, 0.187, 0.018, 0.93, 1.06, 1).sph(0.03, 0, 0.3, 0.03, 0.8, 0.8, 1.5);
    if (s.hair || s.hat === 'band') b.box(0.09, 0.22, 0.03, 0, 0.09, 0.105, 0.12, 0, 0, 0.012);
    eyes(0.165, -0.094, 0.012, s.hat === 'kasa' ? 4 : 3);
    if (s.hat === 'band') { b.mat(s.band, 0.75).tor(0.1, 0.012, TAU, 0, 0.21, 0.004, Math.PI / 2 - 0.1, 0, 0, 0.92, 1.04).box(0.028, 0.34, 0.006, 0.02, 0.05, 0.14, 0.25, 0, 0.14, 0.002).box(0.028, 0.28, 0.006, -0.02, 0.07, 0.14, 0.3, 0, -0.16, 0.002); }
    if (s.hat === 'kasa') { b.mat(s.kasa, 0.88).lathe([[0.305, 0.155], [0.2, 0.235], [0.1, 0.3], [0.0, 0.335]], 0, 0, 0).mat('#1c140d', 0.95).lathe([[0.0, 0.3], [0.1, 0.27], [0.2, 0.215], [0.304, 0.15]], 0, 0, 0); b.mat('#5c4022', 0.9); for (let i = 0; i < 5; i++) { const t = i / 5; b.tor(lerp(0.3, 0.06, t), 0.0032, TAU, 0, lerp(0.157, 0.317, Math.pow(t, 0.8)), 0, Math.PI / 2, 0, 0, 1, 1, 1, 24); } }
    if (s.hat === 'jingasa') { b.mat(s.kasa, 0.32, 0.6).lathe([[0.21, 0.185], [0.16, 0.235], [0.08, 0.29], [0.0, 0.315]], 0, 0, 0).lathe([[0.0, 0.28], [0.16, 0.22], [0.209, 0.18]], 0, 0, 0).mat('#d9a843', 0.35, 0.9).tor(0.21, 0.005, TAU, 0, 0.185, 0, Math.PI / 2).tor(0.024, 0.005, TAU, 0, 0.25, -0.137, 0.65); }
    if (s.hat === 'tengu') { b.mat(s.skin, 0.32).sph(0.1, 0, 0.158, -0.018, 0.95, 1.12, 0.98).box(0.15, 0.03, 0.04, 0, 0.198, -0.098, 0.3, 0, 0, 0.012).cyl(0.022, 0.012, 0.24, 0, 0.158, -0.215, -Math.PI / 2 + 0.14, 0, 0, 10).sph(0.014, 0, 0.175, -0.334); b.mat('#f2f0ea', 0.95); for (const e of [1, -1]) b.box(0.05, 0.018, 0.014, e * 0.04, 0.208, -0.118, 0, 0, e * 0.35, 0.004); b.box(0.06, 0.15, 0.03, 0, 0.055, -0.09, -0.1, 0, 0, 0.012).sph(0.115, 0, 0.18, 0.03, 0.98, 1.05, 0.95); eyes(0.176, -0.112, 0.014, 5); b.mat('#14141c', 0.5).box(0.055, 0.045, 0.05, 0, 0.285, -0.055, -0.3, 0, 0, 0.008); }
  },
  ua(b, s, k, e) {
    if (s.oni) { b.mat(s.skin, 0.62).sph(0.095 * k, e * 0.015, 0.0, 0, 1, 1, 0.95).cap(0.062 * k, 0.17, 0, -0.14, 0).sph(0.07 * k, 0, -0.13, -0.02, 0.95, 1.3, 1); return; }
    b.mat(s.gi, 0.92).cap(0.058 * k, 0.2, 0, -0.13, 0).sph(0.075 * k, 0, 0, 0);
    if (s.robe) b.lathe([[0.1, -0.27], [0.082, -0.12], [0.07, 0]], 0, 0, 0, 0.9, 1.05);
    if (s.sode) plates(b, s, 0.17 * k, 6, 0.047, e * 0.072 * k, 0.06, 0, 0, e * Math.PI / 2, 0); // hangs off the outside of the shoulder
  },
  fa(b, s, k, e) {
    if (s.oni) { b.mat(s.skin, 0.62).cap(0.055 * k, 0.16, 0, -0.11, 0).sph(0.062 * k, 0, -0.08, 0, 1, 1.4, 1).mat('#3a2a20', 0.6, 0.3).cyl(0.062 * k, 0.066 * k, 0.07, 0, -0.2, 0).mat('#b08a3a', 0.4, 0.9).tor(0.064 * k, 0.008, TAU, 0, -0.17, 0, Math.PI / 2).tor(0.064 * k, 0.008, TAU, 0, -0.235, 0, Math.PI / 2); b.mat(s.skin, 0.62); }
    else {
      b.mat(s.gi, 0.92).cap(0.045 * k, 0.18, 0, -0.1, 0);
      if (s.robe) b.lathe([[0.145, -0.2], [0.115, -0.1], [0.085, 0.02]], 0, 0, 0.03, 0.55, 1.1).lathe([[0.075, 0.0], [0.1, -0.1], [0.14, -0.198]], 0, 0, 0.03, 0.54, 1.08);
      if (s.armor) { b.mat(s.armor, 0.35, 0.6); for (let i = 0; i < 4; i++) b.box(0.022, 0.15, 0.012, Math.sin(-0.9 + i * 0.6) * 0.05 * k, -0.14, -Math.cos(-0.9 + i * 0.6) * 0.05 * k, 0, 0.9 - i * 0.6, 0, 0.004); b.mat(s.cord, 0.8).tor(0.049 * k, 0.006, TAU, 0, -0.08, 0, Math.PI / 2).tor(0.045 * k, 0.006, TAU, 0, -0.2, 0, Math.PI / 2); }
      else b.mat(s.trim, 0.85).cyl(0.042, 0.046, 0.11, 0, -0.18, 0);
      b.mat(s.skin, 0.65);
    }
    const h = s.oni ? 1.5 : 1; // fist
    b.box(0.055 * h, 0.075 * h, 0.068 * h, 0, -0.285, -0.006, 0, 0, 0, 0.018 * h); for (let i = 0; i < 4; i++) b.cap(0.0115 * h, 0.03, -e * 0.024 * h, -0.262 - i * 0.02 * h, -0.032 * h, 0, 0, Math.PI / 2);
  },
  th(b, s, k, e) {
    if (s.oni) { b.mat(s.skin, 0.62).cap(0.082 * k, 0.28, 0, -0.18, 0).sph(0.092 * k, 0, -0.13, -0.012, 1, 1.75, 1.02); return; }
    if (s.hat === 'hood') { b.mat(s.hakama, 0.92).cap(0.078, 0.3, 0, -0.2, 0).lathe([[0.095, -0.4], [0.105, -0.25], [0.085, 0]], 0, 0, 0); return; }
    if (s.skirt) { b.mat(s.skin, 0.7).cap(0.066, 0.32, 0, -0.2, 0); return; }
    b.mat(s.hakama, 0.93); // pleated, flaring trouser leg
    const n = 22, g = new THREE.LatheGeometry([new THREE.Vector2(0.142 * k, -0.47), new THREE.Vector2(0.125 * k, -0.25), new THREE.Vector2(0.1 * k, 0.02)], n), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = (Math.floor(i / 3) % 2 ? 0.9 : 1.05); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); }
    g.computeVertexNormals(); b.add(g, 0, 0, 0).sph(0.1 * k, 0, 0, 0);
  },
  sh(b, s, k) {
    if (s.oni) { b.mat(s.skin, 0.62).cap(0.066 * k, 0.26, 0, -0.18, 0).sph(0.075 * k, 0, -0.12, 0.025, 1, 1.7, 1).sph(0.064 * k, 0, 0, -0.015, 1, 1.15, 1).mat('#3a2a20', 0.6, 0.3).cyl(0.07 * k, 0.078 * k, 0.09, 0, -0.32, 0); return; }
    if (s.skirt) { b.mat(s.skin, 0.7).cap(0.046, 0.34, 0, -0.2, 0); return; }
    if (s.armor || s.hat === 'hood') {
      b.mat(s.hakama, 0.92).cap(0.056 * k, 0.28, 0, -0.18, 0).sph(0.08 * k, 0, 0, 0, 1, 0.9, 1);
      if (s.hat !== 'hood') { b.mat(s.armor, 0.33, 0.65); for (let i = 0; i < 5; i++) b.box(0.027 * k, 0.27, 0.012, Math.sin(-1 + i * 0.5) * 0.068 * k, -0.2, -Math.cos(-1 + i * 0.5) * 0.068 * k, 0, 1 - i * 0.5, 0, 0.004); b.box(0.09 * k, 0.09, 0.02, 0, -0.03, -0.078 * k, -0.2).mat(s.cord, 0.8).tor(0.066 * k, 0.007, TAU, 0, -0.11, 0, Math.PI / 2).tor(0.064 * k, 0.007, TAU, 0, -0.3, 0, Math.PI / 2); }
      else { b.mat(s.trim, 0.85); for (let i = 0; i < 6; i++) b.tor(0.054, 0.009, TAU, 0, -0.12 - i * 0.045, 0, Math.PI / 2 + 0.2); }
    } else b.mat(s.hakama, 0.93).lathe([[0.175, -0.35], [0.155, -0.15], [0.135, 0.03], [0.06, 0.08]], 0, 0, 0, 0.95, 1.05).lathe([[0.12, 0], [0.15, -0.15], [0.172, -0.345]], 0, 0, 0, 0.93, 1.03).mat(s.skin, 0.7).cap(0.044, 0.22, 0, -0.27, 0);
  },
  ft(b, s, k) {
    if (s.oni) { b.mat(s.skin, 0.62).box(0.13 * k * 0.8, 0.075, 0.24, 0, -0.03, -0.055, 0, 0, 0, 0.025).mat('#e8dcc0', 0.4); for (let i = 0; i < 3; i++) b.cyl(0.018, 0.002, 0.05, -0.045 + i * 0.045, -0.045, -0.185, -Math.PI / 2, 0, 0, 6); return; }
    b.mat(s.hat === 'hood' ? s.hood : '#d8d2c4', 0.9).box(0.075 * k, 0.06, 0.2, 0, -0.035, -0.045, 0, 0, 0, 0.022).cyl(0.046, 0.043, 0.08, 0, 0.01, 0.01).mat('#7a5c32', 0.95).box(0.092 * k, 0.018, 0.235, 0, -0.07, -0.045, 0, 0, 0, 0.006).mat(s.cord || '#8a2a2a', 0.85).box(0.08 * k, 0.012, 0.02, 0, -0.008, -0.05, 0.3, 0, 0, 0.003);
    if (s.hat === 'tengu') b.mat('#4a3018', 0.8).box(0.075, 0.11, 0.022, 0, -0.13, -0.03);
  },
};
const prongs = new THREE.ConeGeometry(0.5, 1, 4).translate(0, 0.5, 0);
const horn = (() => { // kuwagata crest: two upswept blades
  const q = []; for (const e of [1, -1]) { let a = [e * 0.012, 0, 0], w = 0.022; for (let i = 0; i < 8; i++) { const t = (i + 1) / 8, b = [e * (0.012 + 0.105 * Math.sin(t * 1.5)), 0.17 * t * t + 0.03 * t, -0.012 * t], w2 = 0.022 * (1 - t * 0.55) + (i === 6 ? 0.012 : 0); const f = [[a[0], a[1] - w, a[2]], [b[0], b[1] - w2 * (1 - t), b[2]], [b[0], b[1] + w2 * 0.6, b[2]], [a[0], a[1] + w * 0.6, a[2]]]; q.push(e > 0 ? f : f.slice().reverse(), (e > 0 ? f.slice().reverse() : f).map((p) => [p[0], p[1], p[2] + 0.006])); a = b; w = w2; } } return quadGeo(q);
})();
function partGeo(name, key, s) {
  const id = key + ':' + name; let g = partCache.get(id);
  if (!g) {
    const b = new GB(), k = s.bulk || s.slim || 1, e = name.endsWith('R') ? 1 : -1, f = name.length === 3 ? name.slice(0, 2) : name;
    PART[f](b, s, k, e); g = b.build(); g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(PARTS.indexOf(name) + 1), 1)); partCache.set(id, g);
  }
  return g;
}

// ---------- weapons ----------
const weaponCache = new Map();
export function weaponGeo(kind, len, s) {
  const id = kind + len + (s.hilt || '') + (s.blade || ''); let g = weaponCache.get(id);
  if (!g) { const b = new GB(); if (kind === 'spear') spear(b, len, s); else if (kind === 'club') kanabo(b, len); else if (kind === 'bow') bow(b); else katana(b, len, s); g = b.build(); weaponCache.set(id, g); }
  return g;
}

// ---------- maths scratch ----------
const _a = new V3(), _b = new V3(), _c = new V3(), _x = new V3(), _y = new V3(), _z = new V3(), _m = new M4(), _q = new Qt(), _q2 = new Qt(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new V3(), _p = new V3();
// middle joint of a two-bone chain, bent toward `pole`
function ik(out, a, b, l1, l2, pole) {
  _a.subVectors(b, a); let d = _a.length(); const mx = (l1 + l2) * 0.999;
  if (d > mx) { b.copy(a).addScaledVector(_a, mx / d); _a.subVectors(b, a); d = mx; }
  if (d < 1e-4) return out.copy(a).addScaledVector(pole, l1);
  _a.divideScalar(d);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _b.copy(pole).addScaledVector(_a, -pole.dot(_a)); if (_b.lengthSq() < 1e-6) _b.set(0, 0, -1); _b.normalize();
  return out.copy(a).addScaledVector(_a, x).addScaledVector(_b, h);
}
// matrix for a part whose -Y runs from a to b and whose front (-Z) leans toward `front`
function seg(m, a, b, front, s) {
  _y.subVectors(a, b).normalize(); _z.copy(front).negate(); _z.addScaledVector(_y, -_z.dot(_y)); if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1).addScaledVector(_y, -_y.z); _z.normalize();
  _x.crossVectors(_y, _z);
  m.makeBasis(_x, _y, _z).setPosition(a); if (s !== 1) m.scale(_s.set(s, s, s));
  return m;
}
export function basisQ(out, d, e) { // blade direction d, edge direction e -> weapon orientation
  _y.copy(d).normalize(); _z.copy(e).negate(); _z.addScaledVector(_y, -_z.dot(_y)); if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1); _z.normalize(); _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
/* A sword cut lies in a plane through the body. rho rolls that plane (0 = cuts toward the right, PI/2 = up,
 * PI = left, -PI/2 = straight down); phi sweeps the blade through it, 0 pointing dead ahead. The edge always leads. */
const F = new V3(0, 0, -1);
export function cutPose(rho, phi, reach, c, outP, outQ) {
  const vx = Math.cos(rho), vy = Math.sin(rho), cs = Math.cos(phi), sn = Math.sin(phi);
  _p.set(vx * sn, vy * sn, -cs); _c.set(vx * cs, vy * cs, sn);
  outP.set(c[0] + _p.x * reach, c[1] + _p.y * reach, -c[2] + _p.z * reach);
  basisQ(outQ, _p, _c);
}

// ---------- the figure ----------
export class Figure {
  constructor(key, o = {}) {
    const s = this.style = o.style || STYLES[key]; this.key = key; this.s = o.s || 1; this.k = s.bulk || s.slim || 1;
    this.mat = uber({ flesh: true, rim: o.rim === undefined ? 0.9 : o.rim, detail: 3.2, bump: 0.0016, tone: 0.42 });
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false;
    this.m = {};
    for (const n of PARTS) { const g = new THREE.Mesh(partGeo(n, o.gkey || key, s), this.mat); g.matrixAutoUpdate = false; g.castShadow = g.receiveShadow = true; g.frustumCulled = false; this.m[n] = g; this.root.add(g); }
    this.weapon = null; this.stumps = []; this.wn = 0;
    if (o.weapon) this.setWeapon(o.weapon, o.wlen);
    this.j = {}; for (const n of ['hip', 'neck', 'head', 'shR', 'shL', 'elR', 'elL', 'haR', 'haL', 'hpR', 'hpL', 'knR', 'knL', 'anR', 'anL']) this.j[n] = new V3();
    this.wp = new V3(0.1, 0, -0.35); this.wq = new Qt(); this.tp = new V3(); this.tq = new Qt(); this.anchor = new V3(0, 1.4, 0);
    this.phase = Math.random() * TAU; this.crouch = 0; this.lean = 0; this.twist = 0; this.roll = 0; this.headYaw = 0; this.headPitch = 0; this.spd = 0; this.mvx = 0; this.mvz = -1;
    this.pos = new V3(); this.yaw = 0; this.air = 0; this.oneHand = false; this.offHand = null; this.legLift = 0; this.cut = 0; this.t = Math.random() * 10; this.hitP = 0; this.hitR = 0; this.spin = 0; this.flip = 0;
    if (s.scarf) this.addScarf(s.scarf);
  }
  setWeapon(kind, len) {
    if (this.weapon) this.root.remove(this.weapon);
    this.wkind = kind; this.wlen = len;
    this.weapon = new THREE.Mesh(weaponGeo(kind, len, this.style), this.mat); this.weapon.matrixAutoUpdate = false; this.weapon.castShadow = true; this.weapon.frustumCulled = false;
    this.root.add(this.weapon);
  }
  addScarf(col) {
    this.scarf = []; this.scarfMesh = new THREE.InstancedMesh(scarfGeo, scarfMat(col), 9); this.scarfMesh.frustumCulled = false; this.scarfMesh.castShadow = true;
    for (let i = 0; i < 10; i++) this.scarf.push({ p: new V3(), o: new V3(), init: false });
  }
  addTo(scene) { this.scene = scene; scene.add(this.root); if (this.scarfMesh) scene.add(this.scarfMesh); return this; }
  dispose() { if (this.rag) this.rag.free(); for (const q of this.stumps) q.free(); this.stumps = []; if (this.root.parent) this.root.parent.remove(this.root); if (this.scarfMesh && this.scarfMesh.parent) this.scarfMesh.parent.remove(this.scarfMesh); this.mat.dispose(); }
  set visible(v) { this.root.visible = v; if (this.scarfMesh) this.scarfMesh.visible = v; }
  get visible() { return this.root.visible; }
  flash(r, g, b, a) { this.mat.u.uFlash.value.set(r, g, b, a); }
  // weapon targets, in the figure's own space around its shoulders
  aimCut(rho, phi, reach, c = [0, -0.12, 0.05]) { cutPose(rho, phi, reach, c, this.tp, this.tq); }
  aimAt(p, d, e) { this.tp.set(p[0], p[1], -p[2]); basisQ(this.tq, _a.set(d[0], d[1], -d[2]).normalize(), _b.set(e[0], e[1], -e[2])); }
  snapWeapon() { this.wp.copy(this.tp); this.wq.copy(this.tq); }
  /* Pose for this frame. vx/vz: ground velocity in world space; wr: how briskly the weapon follows its target */
  update(dt, o) {
    const { j, s } = this; this.t += dt;
    const vx = o.vx || 0, vz = o.vz || 0, sp = Math.hypot(vx, vz) / s, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    this.spd += (sp - this.spd) * damp(12, dt);
    if (sp > 0.25) { const lx = (vx * cy - vz * sy) / (sp * s), lz = (vx * sy + vz * cy) / (sp * s); this.mvx += (lx - this.mvx) * damp(12, dt); this.mvz += (lz - this.mvz) * damp(12, dt); }
    const run = clamp(this.spd / 1.1, 0, 1), stride = clamp(0.42 + this.spd * 0.17, 0.4, 1.35);
    this.phase = (this.phase + (this.spd * dt) / (2 * stride)) % 1;
    const rt = damp(o.rate || 12, dt);
    this.crouch += ((o.crouch || 0) - this.crouch) * rt; this.lean += ((o.lean || 0) + run * 0.13 * -this.mvz * clamp(this.spd / 4, 0, 1.4) - this.lean) * rt; this.twist += ((o.twist || 0) - this.twist) * rt; this.roll += ((o.roll || 0) - this.roll) * rt;
    this.headYaw += (clamp(o.headYaw || 0, -1.1, 1.1) - this.headYaw) * damp(10, dt); this.headPitch += (clamp(o.headPitch || 0, -0.7, 0.7) - this.headPitch) * damp(10, dt);
    this.air += ((o.air ? 1 : 0) - this.air) * damp(14, dt); this.hitP *= Math.exp(-9 * dt); this.hitR *= Math.exp(-9 * dt);
    const breathe = Math.sin(this.t * 1.9) * 0.006, bob = Math.abs(Math.sin(this.phase * TAU)) * 0.045 * run * clamp(this.spd / 4, 0.3, 1.2);
    const hy = 0.93 - this.crouch * 0.42 - 0.035 * run + bob + breathe;
    // torso chain
    const lean = this.lean + this.hitP, mh = this.m.hips.matrix, mc = this.m.chest.matrix, md = this.m.head.matrix;
    mh.compose(_p.set(0, hy, this.crouch * 0.08 + lean * 0.1), _q.setFromEuler(_e.set(-lean * 0.45, this.twist * 0.35 + (o.hipYaw || 0), this.roll * 0.4 + this.hitR * 0.5)), _s.set(1, 1, 1)); if (this.flip) { _q2.setFromAxisAngle(_a.set(1, 0, 0), this.flip); _q.premultiply(_q2); mh.compose(_p, _q, _s); }
    mc.copy(mh).multiply(_m.compose(_p.set(0, 0.13, 0), _q.setFromEuler(_e.set(-lean * 0.6 - this.crouch * 0.35, this.twist * 0.65, this.roll * 0.6 + this.hitR * 0.6)), _s.set(1, 1, 1)));
    const nk = this.k > 1.5 ? 0.4 : 0.36;
    md.copy(mc).multiply(_m.compose(_p.set(0, nk, this.k > 1.5 ? -0.12 : 0), _q.setFromEuler(_e.set(this.headPitch + (lean + this.crouch * 0.35) * 0.85 + this.hitP * 0.5, this.headYaw - this.twist * 0.8, -this.roll * 0.6)), _s.set(this.k > 1.5 ? 1.35 : 1, this.k > 1.5 ? 1.35 : 1, this.k > 1.5 ? 1.35 : 1)));
    const sw = 0.185 * (this.k > 1.3 ? this.k * 1.02 : this.k);
    j.shR.set(sw, 0.3, 0).applyMatrix4(mc); j.shL.set(-sw, 0.3, 0).applyMatrix4(mc); j.neck.set(0, nk, 0).applyMatrix4(mc); j.head.set(0, 0.17, 0).applyMatrix4(md); j.hip.setFromMatrixPosition(mh);
    j.hpR.set(0.095 * this.k, -0.03, 0).applyMatrix4(mh); j.hpL.set(-0.095 * this.k, -0.03, 0).applyMatrix4(mh);
    // weapon and arms
    const wr = o.wr === undefined ? 1 : damp(o.wr, dt);
    this.wp.lerp(this.tp, wr); this.wq.slerp(this.tq, wr);
    this.anchor.addVectors(j.shR, j.shL).multiplyScalar(0.5);
    const reach = (UA + FA) * (this.k > 1.5 ? 1.25 : 1), la = this.k > 1.5 ? 1.25 : 1;
    j.haR.copy(this.anchor).add(this.wp);
    _a.subVectors(j.haR, j.shR); if (_a.length() > reach * 0.985) j.haR.copy(j.shR).addScaledVector(_a.normalize(), reach * 0.985);
    if (this.weapon) this.weapon.matrix.compose(j.haR, this.wq, _s.set(1, 1, 1));
    if (this.offHand) j.haL.copy(this.anchor).add(_p.set(this.offHand[0], this.offHand[1], -this.offHand[2]));
    else if (this.oneHand) j.haL.copy(this.anchor).add(_p.set(-0.26, -0.42 + bob, 0.06 - Math.sin(this.phase * TAU) * 0.18 * run));
    else { _y.set(0, 1, 0).applyQuaternion(this.wq); j.haL.copy(j.haR).addScaledVector(_y, this.wkind === 'spear' ? -0.42 : this.wkind === 'club' ? -0.2 : -0.13); }
    _z.set(0.55, -0.85, 0.35); ik(j.elR, j.shR, j.haR, UA * la, FA * la, _z.clone()); _z.set(-0.55, -0.85, 0.35); ik(j.elL, j.shL, j.haL, UA * la, FA * la, _z.clone());
    F.set(0, 0, -1);
    seg(this.m.uaR.matrix, j.shR, j.elR, F, la); seg(this.m.uaL.matrix, j.shL, j.elL, F, la); seg(this.m.faR.matrix, j.elR, j.haR, F, la); seg(this.m.faL.matrix, j.elL, j.haL, F, la);
    // legs: a stepping cycle matched to ground speed, so feet plant instead of skating
    const st = o.stance === undefined ? 0.17 : o.stance;
    for (const [side, e, ph] of [['R', 1, 0], ['L', -1, 0.5]]) {
      const an = j['an' + side], kn = j['kn' + side], hp = j['hp' + side];
      const c = (this.phase + ph) % 1; let f, lift = 0;
      if (c < 0.5) f = 0.5 - c * 2; else { const u = (c - 0.5) * 2, w = u * u * (3 - 2 * u); f = -0.5 + w; lift = Math.sin(u * Math.PI) * (0.07 + 0.045 * this.spd); }
      const ix = e * (0.12 + this.crouch * 0.12) * this.k, iz = -e * -st * (1 + this.crouch), rx = e * 0.085 * this.k + this.mvx * f * stride, rz = this.mvz * f * stride;
      an.set(lerp(ix, rx, run), 0.085 + lift * run, lerp(iz, rz, run) + 0.02);
      if (this.air > 0.02) { const sk = this.style.skirt; an.y = lerp(an.y, sk ? 0.07 + (e > 0 ? 0.05 : 0) : 0.3 + (e > 0 ? 0.16 : 0), this.air); an.z = lerp(an.z, sk ? 0.12 : e > 0 ? -0.16 : 0.3, this.air); if (sk) an.x = lerp(an.x, e * 0.06, this.air); }
      if (o.kick && e > 0) { an.lerp(_a.set(0.05, 0.95, -0.85), o.kick); }
      if (o.ground) { _a.copy(an).multiplyScalar(s); const wx = this.pos.x + _a.x * cy + _a.z * sy, wz = this.pos.z - _a.x * sy + _a.z * cy; an.y += clamp((o.ground(wx, wz) - this.pos.y) / s, -0.3, 0.3) * (1 - this.air); }
      if (this.flip) { an.sub(_p.set(0, hy, 0)).applyAxisAngle(_a.set(1, 0, 0), this.flip).add(_p); }
      _z.set(e * 0.16, 0, -1).normalize(); const pole = _z.clone(); if (this.flip) pole.applyAxisAngle(_a.set(1, 0, 0), this.flip);
      ik(kn, hp, an, TH, SH, pole);
      seg(this.m['th' + side].matrix, hp, kn, pole, 1); seg(this.m['sh' + side].matrix, kn, an, pole, 1);
      const tip = o.kick && e > 0 ? o.kick * 1.2 : lift * run * 2.2 + this.air * 0.6;
      this.m['ft' + side].matrix.compose(an, _q.setFromEuler(_e.set(-tip * (c > 0.5 || this.air > 0.3 ? 1 : 0), e * -0.12 * (1 - run), 0)), _s.set(1, 1, 1));
    }
    if (this.style.skirt) this.m.thR.visible = this.m.thL.visible = this.m.shR.visible = this.m.shL.visible = false; // the skirt covers them
    this.place(); for (const q of this.stumps) q.put(_m.multiplyMatrices(this.root.matrix, q.m.matrix));
    if (this.scarf) this.updateScarf(dt);
  }
  place() { _q.setFromAxisAngle(_a.set(0, 1, 0), this.yaw + this.spin); this.root.matrix.compose(this.pos, _q, _s.set(this.s, this.s, this.s)); this.root.matrixWorldNeedsUpdate = true; }
  world(name, out) { return out.copy(this.j[name]).applyMatrix4(this.root.matrix); }
  // blade root and tip in world space
  blade(outA, outB) { const l = this.wlen; outA.set(0, l * 0.1, 0).applyMatrix4(this.weapon.matrix).applyMatrix4(this.root.matrix); outB.set(0, l + (this.wkind === 'spear' ? 0.34 : 0), 0).applyMatrix4(this.weapon.matrix).applyMatrix4(this.root.matrix); }
  updateScarf(dt) {
    const S = this.scarf, n = Math.min(3, Math.ceil(dt / 0.012)), h = dt / n || 0.001; if (this.rag) _p.copy(this.rag.p.neck.p); else this.world('neck', _p); _p.y += 0.02 * this.s; const back = _c.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(0.09 * this.s); _p.add(back);
    if (!S[0].init || S[0].p.distanceToSquared(_p) > 4) for (const q of S) { q.p.copy(_p); q.o.copy(_p); q.init = true; }
    const w = U.uWind.value;
    for (let k = 0; k < n; k++) {
      S[0].p.copy(_p);
      for (let i = 1; i < S.length; i++) { const q = S[i]; _a.subVectors(q.p, q.o).multiplyScalar(0.94); q.o.copy(q.p); q.p.add(_a); q.p.y -= 5.5 * h * h; q.p.x += (w.x * 4 + Math.sin(this.t * 5 + i) * 1.6) * h * h * 1.5; q.p.z += (w.z * 4 + Math.cos(this.t * 4.3 + i * 0.8) * 1.6) * h * h * 1.5; }
      for (let i = 1; i < S.length; i++) { _a.subVectors(S[i].p, S[i - 1].p); const d = _a.length() || 1e-3; S[i].p.copy(S[i - 1].p).addScaledVector(_a, (0.095 * this.s) / d); }
    }
    for (let i = 0; i < 9; i++) { seg(_m, S[i].p, S[i + 1].p, _z.set(0.3, 0, 1).clone(), 1); this.scarfMesh.setMatrixAt(i, _m); } this.scarfMesh.instanceMatrix.needsUpdate = true;
  }
  /* Open a wound where a blade struck: p and dir in world space, len half its length. It is stored in the space of the
   * nearest part, a little proud of the surface, so it moves with the body and bleeds down from there. */
  wound(p, dir, len = 0.15, soak = 0.09) {
    if (!Settings.gore) return; let best = null, bd = 1e9; for (const n of PARTS) { const m = this.m[n]; if (!m.visible || n.startsWith('ft')) continue; const S = SHAPE[n.length === 3 ? n.slice(0, 2) : n], k = this.k > 1.5 && n === 'head' ? 1 : this.k; _m.multiplyMatrices(this.root.matrix, m.matrix).invert(); _p.copy(p).applyMatrix4(_m); const y = clamp(_p.y, S[1], S[2]), d = Math.abs(Math.hypot(_p.x, _p.z) - S[0] * k) + Math.abs(_p.y - y) * 1.6 + S[3]; if (d < bd) { bd = d; best = { n, x: _p.x, y, z: _p.z, r: S[0] * k }; } }
    const l = Math.hypot(best.x, best.z) || 1, nx = best.x / l, nz = best.z / l; _m.multiplyMatrices(this.root.matrix, this.m[best.n].matrix); const e = _m.elements, s2 = this.s; _a.set((dir.x * e[0] + dir.y * e[1] + dir.z * e[2]) / s2, (dir.x * e[4] + dir.y * e[5] + dir.z * e[6]) / s2, (dir.x * e[8] + dir.y * e[9] + dir.z * e[10]) / s2); const k = _a.x * nx + _a.z * nz; _a.x -= nx * k; _a.z -= nz * k; if (_a.lengthSq() < 0.02) _a.set(-nz, 0.3, nx); _a.normalize();
    const i = this.wn++ % WOUNDS, u = this.mat.u; u.uWnd.value[i].set(nx * best.r, best.y, nz * best.r, PARTS.indexOf(best.n) + 1); u.uWndD.value[i].set(_a.x, _a.y, _a.z, len); u.uBlood.value = Math.min(0.85, u.uBlood.value + soak); this.lastWound = { n: best.n, x: nx * best.r, y: best.y, z: nz * best.r };
  }
  // where the freshest wound is now
  woundAt(out) { const w = this.lastWound; if (!w) return this.world('neck', out); return out.set(w.x, w.y, w.z).applyMatrix4(this.m[w.n].matrix).applyMatrix4(this.root.matrix); }
  // the left arm comes off while the owner is still using it. Returns the arm, already a ragdoll
  maim(vel, u = 0.45) {
    const ua = this.m.uaL, fa = this.m.faL; if (!Settings.gore || !fa.visible || this.stumps.length) return null; const f = looseLimb(this, ['uaL', 'faL']), rag = f.rag = new Ragdoll(f, vel, 1.6), q = rag.by.uaL, P = rag.p, y = -UA * u;
    q.clip(new V3(0.15, -1, 0.1), y); P.shL.p.lerp(P.elL.p, u - 0.06); for (const c of rag.c) if ((c.a === P.shL && c.b === P.elL) || (c.b === P.shL && c.a === P.elL)) c.l = P.shL.p.distanceTo(P.elL.p); rag.hang(q, P.shL, P.elL, null); rag.hang(rag.by.faL, P.elL, P.haL, q); rag.wound(q, new V3(0, y, 0), new V3(0, 1, 0), 0.45, 2.5);
    fa.visible = false; const st = new Piece(this, 'uaL', ua, new M4()); st.clip(new V3(-0.15, 1, -0.1), -y); this.stumps.push(st); this.stumpY = y; return { fig: f, rag };
  }
  stumpAt(out, dir) { const m = _m.multiplyMatrices(this.root.matrix, this.m.uaL.matrix); if (dir) dir.set(0, -1, 0).transformDirection(m); return out.set(0, this.stumpY, 0).applyMatrix4(m); }
  // hand the body over to physics
  ragdoll(vel, spin = 1) { if (this.style.skirt) this.m.thR.visible = this.m.thL.visible = this.m.shR.visible = this.m.shL.visible = true; this.rag = new Ragdoll(this, vel, spin); return this.rag; }
}
const SHAPE = { hips: [0.165, -0.16, 0.1, 0.03], chest: [0.175, 0, 0.33, 0], head: [0.105, 0.06, 0.28, 0], ua: [0.06, -0.26, 0, 0.02], fa: [0.05, -0.24, 0, 0.03], th: [0.105, -0.42, -0.02, 0.01], sh: [0.07, -0.38, -0.02, 0.01] }; // radius, bottom, top, reluctance
const scarfGeo = (() => { const b = new GB(); b.mat('#ffffff', 0.9).box(0.075, 0.115, 0.008, 0, -0.05, 0, 0, 0, 0, 0.003); return b.build(); })();
const scarfMats = new Map();
function scarfMat(c) { let m = scarfMats.get(c); if (!m) { m = uber({ rim: 0.5 }); m.u.uTint.value.set(c); scarfMats.set(c, m); } return m; }

export { seg, ik, angDiff, Gfx };
