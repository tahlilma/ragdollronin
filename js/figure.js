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
  spear: { pauld: [3, 3], gi: '#4a3c2a', hakama: '#2b2819', armor: '#5d4a2a', trim: '#c9a050', cord: '#a3262e', hat: 'jingasa', kasa: '#241f1c', eye: null, skin: '#c0946e', hilt: '#6b2a1e', blade: '#e4ecef' },
  ninja: { lac: '#252c46', pauld: [1, 1], gi: '#1c2032', hakama: '#141724', armor: null, trim: '#3a3f58', cord: '#8e1a2c', hat: 'hood', hood: '#151827', eye: '#e8f4ff', skin: '#c0946e', blade: '#aeb9c4', hilt: '#15151a', scarf: '#c01f30', slim: 0.92 },
  archer: { pauld: [0, 2], gi: '#41502f', hakama: '#262c1d', armor: '#3a2f22', trim: '#8a6a3a', cord: '#8a6a3a', hat: 'kasa', kasa: '#b08a50', eye: null, skin: '#c0946e', robe: true, quiver: true },
  ronin: { gi: '#2f2b48', hakama: '#12101a', armor: null, trim: '#8f2a2a', cord: '#8f2a2a', hat: 'kasa', kasa: '#8a6a3c', eye: '#bfe8ff', skin: '#c69a76', blade: '#eef6f8', hilt: '#1a1a1a', tsuba: '#b9b9c2', robe: true, scarf: '#5a1420', hair: true },
  shogun: { gi: '#17151c', hakama: '#241013', armor: '#17181f', trim: '#e0b040', cord: '#c2202c', hat: 'kabuto', helm: '#0e0e14', crest: '#f0c050', mask: '#a01620', eye: '#ff2a1a', skin: '#a87d5c', blade: '#f2f6ff', hilt: '#3a0d10', tsuba: '#d4a640', sode: true, bulk: 1.15, crestBig: true, horns: true, cape: '#7a0f18' },
  oni: { gi: '#9a2a1c', hakama: '#c98a24', oni: true, skin: '#a52d1e', trim: '#3a2a20', cord: '#e8dcc0', hat: 'oni', eye: '#ffd84a', bulk: 1.75 },
  tengu: { gi: '#d8d2c4', hakama: '#2c2e42', armor: null, trim: '#d4a62a', cord: '#c2402a', hat: 'tengu', eye: '#ffe060', skin: '#a81e1a', blade: '#e9eef6', hilt: '#251818', tsuba: '#d4a62a', robe: true, pom: true },
  kitsune: { gi: '#f1ece4', hakama: '#b01a30', armor: null, trim: '#7fd8ff', cord: '#c3243a', hat: 'fox', eye: '#ff3048', skin: '#f3e6da', robe: true, skirt: true, hairLong: '#f4f1ee', slim: 0.92 },
  // the women: their own build, faces and hair (FEM, below). tail: where long hair is tied, which way it leaves the head, how many pieces, how long and how wide
  // pauld: plates hanging from the right and the left shoulder (four or more make the big one). lac: colour of the few lacquered pieces of someone without armour. sash: long ends that blow about
  samuraiF: { fem: true, slim: 0.9, gi: '#3a1d24', hakama: '#5a1620', armor: '#7d1c26', trim: '#d9a843', cord: '#c9973a', hat: 'crest', crest: '#e8b84a', eye: '#8a5a20', skin: '#dcae8a', lips: '#a02c34', hairCol: '#120d10', blade: '#cfd8db', hilt: '#3a1414', sode: true, tail: { at: [0, 0.27, 0.075], dir: [0, 0.05, 1], n: 9, l: 0.07, w: 1.05 } },
  heavyF: { fem: true, gi: '#15171d', hakama: '#101218', armor: '#262b35', trim: '#aeb8c4', cord: '#d8343c', hat: 'kabuto', helm: '#12151b', crest: '#e8e2d4', mask: '#d8d0c0', eye: '#ff4a3a', skin: '#c99a78', blade: '#cfd8db', hilt: '#101010', sode: true, bulk: 1.17, crestBig: true, hairCol: '#141016', tail: { at: [0, 0.06, 0.14], dir: [0, -0.6, 1], n: 10, l: 0.075, w: 1.5 } },
  spearF: { fem: true, slim: 0.9, pauld: [3, 3], gi: '#4a3c2a', hakama: '#2b2819', armor: '#5d4a2a', trim: '#c9a050', cord: '#a3262e', hat: 'jingasa', kasa: '#241f1c', eye: '#3a4a2a', skin: '#d3a37c', lips: '#a8453e', hairCol: '#1c1210', hilt: '#6b2a1e', blade: '#e4ecef', tail: { at: [0, 0.12, 0.1], dir: [0, -0.8, 0.7], n: 7, l: 0.07, w: 1 } },
  ninjaF: { fem: true, slim: 0.88, tight: true, lac: '#252c46', pauld: [1, 1], gi: '#1c2032', hakama: '#141724', armor: null, trim: '#3a3f58', cord: '#8e1a2c', hat: 'veil', hood: '#151827', eye: '#7fb8e0', skin: '#e2b896', hairCol: '#0f0f18', blade: '#aeb9c4', hilt: '#15151a', scarf: '#c01f30', tail: { at: [0, 0.285, 0.065], dir: [0, 0.2, 1], n: 10, l: 0.07, w: 1 } },
  archerF: { fem: true, slim: 0.9, pauld: [0, 2], gi: '#7f5f94', hakama: '#3a2440', armor: '#3a2f22', trim: '#8a6a3a', cord: '#b8323e', hat: 'pins', eye: '#4a3020', skin: '#e4bc9a', lips: '#b03a44', hairCol: '#1a1214', robe: true, quiver: true, tail: { at: [0, 0.1, 0.1], dir: [0, -1, 0.5], n: 9, l: 0.07, w: 1.35 } },
  playerF: { fem: true, slim: 0.9, pauld: [4, 2], sash: '#c3262f', gi: '#d9d2c0', hakama: '#232d48', armor: '#2a2f3e', trim: '#d9a843', cord: '#c3262f', hat: 'band', hairCol: '#151016', band: '#e5323d', eye: '#5a3a22', skin: '#dcae8a', lips: '#b03640', blade: '#e9f5f7', hilt: '#1c2438', tsuba: '#2a2622', tail: { at: [0, 0.28, 0.07], dir: [0, 0.1, 1], n: 10, l: 0.072, w: 1.1 } },
  player: { pauld: [4, 2], sash: '#c3262f', gi: '#d9d2c0', hakama: '#232d48', armor: '#2a2f3e', trim: '#d9a843', cord: '#c3262f', hat: 'band', hairCol: '#0e0b10', band: '#e5323d', eye: null, skin: '#c89c76', blade: '#e9f5f7', hilt: '#1c2438', tsuba: '#2a2622', robe: true },
};
export const PARTS = ['hips', 'chest', 'head', 'uaR', 'faR', 'uaL', 'faL', 'thR', 'shR', 'thL', 'shL', 'ftR', 'ftL'];
const UA = 0.28, FA = 0.27, TH = 0.44, SH = 0.43;

// ---------- body part geometry ----------
const partCache = new Map();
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
const quiver = (b) => { b.mat('#2a1a12', 0.7).cyl(0.045, 0.055, 0.42, 0.06, 0.2, 0.17, 0.12, 0, -0.35); b.mat('#d8c8a0', 0.8); for (let i = 0; i < 7; i++) { const x = 0.14 + rand(-0.03, 0.03), z = 0.2 + rand(-0.03, 0.03); b.cyl(0.004, 0.004, 0.2, x, 0.44, z, 0.12, 0, -0.35, 5).box(0.024, 0.07, 0.003, x + 0.03, 0.52, z, 0.12, i, -0.35, 0.0005); } };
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
    b.mat(s.cord, 0.8).lathe([[0.145 * k, 0.05], [0.152 * k, 0.1], [0.143 * k, 0.15]], 0, 0, 0, 1.05, 0.86);
    if (s.armor || s.lac) belt(b, s, k); else b.box(0.06, 0.045, 0.03, 0.02, 0.1, -0.135 * k).box(0.024, 0.16, 0.012, -0.01, -0.01, -0.165 * k, 0.12, 0, 0.1).box(0.024, 0.13, 0.012, 0.045, 0.0, -0.163 * k, 0.12, 0, -0.14);
    if (s.armor) for (const a of [-0.4, 0.4, Math.PI - 0.4, Math.PI + 0.4]) apron(b, s, k, a, 3); // before and behind; the sides hang from the thighs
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
    b.mat(s.robe ? '#efe9dc' : s.trim, 0.85); for (const e of [1, -1]) b.add(wisp([e * 0.055, 0.378, 0.012], [e * 0.075, 0.36, -0.13 * k], [e * -0.036, 0.2, -0.142 * k - (e > 0 ? 0.004 : 0)], 0.021, 0.007, new V3(e * 0.25, 0.35, -1).normalize())); // crossed collar
    if (s.armor) { // a full breastplate down to the waist; an archer's covers the front only, to leave the arms free
      cuirass(b, s, k, s.quiver ? { man: true, n: 3, arc: 1.15 } : { man: true, n: 4 }); if (!s.quiver) collar(b, s, k * 0.95);
      for (const e of [1, -1]) b.mat(s.armor, 0.35, 0.6).box(0.056, 0.018, 0.25 * k, e * 0.1 * k, 0.342, 0, 0, 0, -e * 0.3).mat(s.cord, 0.8).cap(0.008, 0.05, e * 0.1 * k, 0.322, -0.132 * k, 0.5);
    }
    shoulders(b, s, k);
    if (s.pom) { b.mat('#d8502e', 0.95); for (let i = 0; i < 4; i++) b.sph(0.034, (i % 2 ? 1 : -1) * 0.08, 0.27 - (i >> 1) * 0.12, -0.145, 1, 1, 1, 0, 0, 0, 9); b.mat('#20222e', 0.8); for (const e of [1, -1]) b.box(0.022, 0.36, 0.01, e * 0.08, 0.2, -0.13, -0.1, 0, 0, 0.002); }
    if (s.quiver) quiver(b);
    if (s.cape) { b.mat(s.cape, 0.9); const q = []; for (let i = 0; i < 10; i++) for (let j = 0; j < 9; j++) { const f = (u, w) => { const a = (u / 10 - 0.5) * 2; return [a * (0.24 + w * 0.032) * k, 0.34 - w * 0.115, 0.13 * k + w * 0.026 + Math.cos(u * 2.1) * 0.012 * w * 0.4 - Math.abs(a) * 0.06]; }; q.push([f(i, j), f(i, j + 1), f(i + 1, j + 1), f(i + 1, j)]); } b.add(quadGeo(q)); b.add(quadGeo(q.map((e) => e.slice().reverse())), 0, 0, -0.006); }
  },
  head(b, s) {
    const man = s.hat === 'band' || s.hat === 'jingasa' || s.hat === 'kasa'; if (man) features(b, s, true); else b.mat(s.skin, 0.62).sph(0.098, 0, 0.165, -0.005, 0.86, 1.12, 0.98).sph(0.06, 0, 0.1, -0.035, 0.95, 0.75, 1).box(0.02, 0.045, 0.03, 0, 0.158, -0.098, -0.25, 0, 0, 0.007);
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
    b.mat(hair, 0.5); if (man) { b.add(scalp([0, 0.29, 0.06])); if (s.hat === 'band') b.sph(0.024, 0, 0.297, 0.04, 0.9, 0.9, 1.2).add(wisp([0, 0.302, 0.075], [0, 0.345, 0.045], [0, 0.318, -0.005], 0.017, 0.013)).mat(s.cord, 0.7).tor(0.019, 0.006, TAU, 0, 0.303, 0.058, 0.5, 0, 0).mat(hair, 0.5); for (const e of [1, -1]) b.add(wisp([e * 0.08, 0.225, -0.036], [e * 0.094, 0.18, -0.045], [e * 0.081, 0.125, -0.036], 0.0105, 0.006)); } else b.sph(0.106, 0, 0.187, 0.018, 0.93, 1.06, 1).sph(0.03, 0, 0.3, 0.03, 0.8, 0.8, 1.5);
    if (s.hair || s.hat === 'band') b.box(0.09, 0.22, 0.03, 0, 0.09, 0.105, 0.12, 0, 0, 0.012);
    if (!man) eyes(0.165, -0.094, 0.012, 3);
    if (s.hat === 'band') { b.mat(s.band, 0.75).tor(0.1, 0.0115, TAU, 0, 0.225, 0.004, Math.PI / 2 - 0.12, 0, 0, 0.95, 1.05, 1, 26).box(0.028, 0.34, 0.006, 0.02, 0.05, 0.14, 0.25, 0, 0.14, 0.002).box(0.028, 0.28, 0.006, -0.02, 0.07, 0.14, 0.3, 0, -0.16, 0.002); }
    if (s.hat === 'kasa') { b.mat(s.kasa, 0.88).lathe([[0.305, 0.155], [0.2, 0.235], [0.1, 0.3], [0.0, 0.335]], 0, 0, 0).mat('#1c140d', 0.95).lathe([[0.0, 0.3], [0.1, 0.27], [0.2, 0.215], [0.304, 0.15]], 0, 0, 0); b.mat('#5c4022', 0.9); for (let i = 0; i < 5; i++) { const t = i / 5; b.tor(lerp(0.3, 0.06, t), 0.0032, TAU, 0, lerp(0.157, 0.317, Math.pow(t, 0.8)), 0, Math.PI / 2, 0, 0, 1, 1, 1, 24); } }
    if (s.hat === 'jingasa') { b.mat(s.kasa, 0.32, 0.6).lathe([[0.21, 0.185], [0.16, 0.235], [0.08, 0.29], [0.0, 0.315]], 0, 0, 0).lathe([[0.0, 0.28], [0.16, 0.22], [0.209, 0.18]], 0, 0, 0).mat('#d9a843', 0.35, 0.9).tor(0.21, 0.005, TAU, 0, 0.185, 0, Math.PI / 2).tor(0.024, 0.005, TAU, 0, 0.25, -0.137, 0.65); }
    if (s.hat === 'tengu') { b.mat(s.skin, 0.32).sph(0.1, 0, 0.158, -0.018, 0.95, 1.12, 0.98).box(0.15, 0.03, 0.04, 0, 0.198, -0.098, 0.3, 0, 0, 0.012).cyl(0.022, 0.012, 0.24, 0, 0.158, -0.215, -Math.PI / 2 + 0.14, 0, 0, 10).sph(0.014, 0, 0.175, -0.334); b.mat('#f2f0ea', 0.95); for (const e of [1, -1]) b.box(0.05, 0.018, 0.014, e * 0.04, 0.208, -0.118, 0, 0, e * 0.35, 0.004); b.box(0.06, 0.15, 0.03, 0, 0.055, -0.09, -0.1, 0, 0, 0.012).sph(0.115, 0, 0.18, 0.03, 0.98, 1.05, 0.95); eyes(0.176, -0.112, 0.014, 5); b.mat('#14141c', 0.5).box(0.055, 0.045, 0.05, 0, 0.285, -0.055, -0.3, 0, 0, 0.008); }
  },
  ua(b, s, k, e) {
    if (s.oni) { b.mat(s.skin, 0.62).sph(0.095 * k, e * 0.015, 0.0, 0, 1, 1, 0.95).cap(0.062 * k, 0.17, 0, -0.14, 0).sph(0.07 * k, 0, -0.13, -0.02, 0.95, 1.3, 1); return; }
    b.mat(s.gi, 0.92).cap(0.058 * k, 0.2, 0, -0.13, 0).sph(0.075 * k, 0, 0, 0);
    if (s.robe) b.lathe([[0.1, -0.27], [0.082, -0.12], [0.07, 0]], 0, 0, 0, 0.9, 1.05);
    const n = hung(s, e); if (s.sode) plates(b, s, 0.17 * k, 6, 0.047, e * 0.096 * k, 0.03, 0, 0, e * Math.PI / 2, 0); else if (n) sleeve(b, s, k, e, n, n > 3); // hangs off the outside of the shoulder
  },
  fa(b, s, k, e) {
    if (s.oni) { b.mat(s.skin, 0.62).cap(0.055 * k, 0.16, 0, -0.11, 0).sph(0.062 * k, 0, -0.08, 0, 1, 1.4, 1).mat('#3a2a20', 0.6, 0.3).cyl(0.062 * k, 0.066 * k, 0.07, 0, -0.2, 0).mat('#b08a3a', 0.4, 0.9).tor(0.064 * k, 0.008, TAU, 0, -0.17, 0, Math.PI / 2).tor(0.064 * k, 0.008, TAU, 0, -0.235, 0, Math.PI / 2); b.mat(s.skin, 0.62); }
    else {
      b.mat(s.gi, 0.92).cap(0.045 * k, 0.18, 0, -0.1, 0);
      if (s.robe) b.lathe([[0.145, -0.2], [0.115, -0.1], [0.085, 0.02]], 0, 0, 0.03, 0.55, 1.1).lathe([[0.075, 0.0], [0.1, -0.1], [0.14, -0.198]], 0, 0, 0.03, 0.54, 1.08);
      if (s.armor || s.lac) { guard(b, s.armor || s.lac, s.trim, { y0: -0.07, y1: -0.238, r0: 0.0545 * k, r1: 0.0465 * k, arc: 1.95, peak: 0.034, flare: 0.007, keel: 0.005, rim: 0.003, fit: true }); b.mat(s.cord, 0.8).tor(0.057 * k, 0.0045, TAU, 0, -0.12, 0, Math.PI / 2).tor(0.0515 * k, 0.0045, TAU, 0, -0.205, 0, Math.PI / 2); gauntlet(b, s, e, 1.14); }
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
    g.computeVertexNormals(); b.add(g, 0, 0, 0).sph(0.1 * k, 0, 0, 0); if (s.armor) tasset(b, s, k * 1.13, e, 4);
  },
  sh(b, s, k) {
    if (s.oni) { b.mat(s.skin, 0.62).cap(0.066 * k, 0.26, 0, -0.18, 0).sph(0.075 * k, 0, -0.12, 0.025, 1, 1.7, 1).sph(0.064 * k, 0, 0, -0.015, 1, 1.15, 1).mat('#3a2a20', 0.6, 0.3).cyl(0.07 * k, 0.078 * k, 0.09, 0, -0.32, 0); return; }
    if (s.skirt) { b.mat(s.skin, 0.7).cap(0.046, 0.34, 0, -0.2, 0); return; }
    if (s.armor || s.hat === 'hood') {
      b.mat(s.hakama, 0.92).cap(0.056 * k, 0.28, 0, -0.18, 0).sph(0.08 * k, 0, 0, 0, 1, 0.9, 1);
      guard(b, s.armor || s.lac, s.trim, { y0: 0.03, y1: -0.066, r0: 0.0835 * k, r1: 0.075 * k, arc: 1.3, peak: 0.036, low: 0.02, bulge: 0.012, keel: 0.008, rim: 0.0036, fit: true });
      if (s.hat !== 'hood') { guard(b, s.armor, s.trim, { y0: -0.098, y1: -0.375, r0: 0.0705 * k, r1: 0.0615 * k, arc: 1.6, peak: 0.03, bulge: 0.004, keel: 0.0075, flare: 0.005, low: -0.02, rim: 0.0036, fit: true }); b.mat(s.cord, 0.8).tor(0.0735 * k, 0.0055, TAU, 0, -0.16, 0, Math.PI / 2, 0, 0, 1, 1.06).tor(0.066 * k, 0.0055, TAU, 0, -0.32, 0, Math.PI / 2, 0, 0, 1, 1.06); }
      else { b.mat(s.trim, 0.85); for (let i = 0; i < 6; i++) b.tor(0.054, 0.009, TAU, 0, -0.12 - i * 0.045, 0, Math.PI / 2 + 0.2); }
    } else b.mat(s.hakama, 0.93).lathe([[0.175, -0.35], [0.155, -0.15], [0.135, 0.03], [0.06, 0.08]], 0, 0, 0, 0.95, 1.05).lathe([[0.12, 0], [0.15, -0.15], [0.172, -0.345]], 0, 0, 0, 0.93, 1.03).mat(s.skin, 0.7).cap(0.044, 0.22, 0, -0.27, 0);
  },
  ft(b, s, k) {
    if (s.oni) { b.mat(s.skin, 0.62).box(0.13 * k * 0.8, 0.075, 0.24, 0, -0.03, -0.055, 0, 0, 0, 0.025).mat('#e8dcc0', 0.4); for (let i = 0; i < 3; i++) b.cyl(0.018, 0.002, 0.05, -0.045 + i * 0.045, -0.045, -0.185, -Math.PI / 2, 0, 0, 6); return; }
    b.mat(s.hat === 'hood' ? s.hood : '#d8d2c4', 0.9).box(0.075 * k, 0.06, 0.2, 0, -0.035, -0.045, 0, 0, 0, 0.022).cyl(0.046, 0.043, 0.08, 0, 0.01, 0.01).mat('#7a5c32', 0.95).box(0.092 * k, 0.018, 0.235, 0, -0.07, -0.045, 0, 0, 0, 0.006).mat(s.cord || '#8a2a2a', 0.85).box(0.08 * k, 0.012, 0.02, 0, -0.008, -0.05, 0.3, 0, 0, 0.003);
    if (s.hat === 'tengu') b.mat('#4a3018', 0.8).box(0.075, 0.11, 0.022, 0, -0.13, -0.03);
  },
};
/* Women's build: narrower at the waist and shoulder, wider at the hip, a softer face that is never just two dots, and
 * hair in locks. Their armour is lighter than the men's and shows more skin (midriff, upper arms, and thighs between shorts
 * and greaves), and every kind of fighter has a set of her own: see `pauld`, `lac` and `sash` in STYLES. What is missing here
 * is shared with everybody else. */
const memo = {}, LOW = 0.156;
// one smooth sculpted face: brow, eye sockets, nose, cheekbones, a narrow jaw. The grid is finest at the front
function face(id) {
  if (memo[id]) return memo[id]; const veil = id === 'veil', m = id === 'man' ? 1 : 0; const C = 52, R = 42, p = [], ix = [], row = []; const G2 = (x, y, a, b, u, v) => Math.exp(-(((x - a) / u) ** 2) - ((y - b) / v) ** 2);
  for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) {
    const q = (i / C) * 2 - 1, th = Math.PI * q * (0.4 + 0.6 * q * q), ph = (j / R) * Math.PI, y = Math.cos(ph), sx = Math.sin(ph) * Math.sin(th), sz = -Math.sin(ph) * Math.cos(th), t = Math.max(0, -y);
    const X = sx * (0.0785 + m * 0.004) * (1 - (0.33 - m * 0.17) * t ** 1.5), Y = y * 0.106; let Z = sz * 0.09 * (sz < 0 ? 1 + 0.36 * t ** 1.4 : 1 - 0.45 * t);
    if (sz < 0) { const ax = Math.abs(X), low = clamp((-0.0165 - Y) / 0.006, 0, 1); Z += 0.0085 * G2(ax, Y, 0.0325, 0.0095, 0.0175, 0.0105) - (0.0022 + m * 0.0035) * G2(ax, Y, 0.03, 0.029, 0.02, 0.008) - 0.003 * G2(ax, Y, 0.047, -0.016, 0.017, 0.015) + 0.003 * G2(ax, Y, 0.045, -0.047, 0.014, 0.018) - (0.0035 + m * 0.004) * G2(X, Y, 0, -0.082, 0.016 + m * 0.01, 0.013) + 0.0022 * G2(X, Y, 0, -0.062, 0.018, 0.006);
      Z -= Math.exp(-((X / (0.0078 + m * 0.0016)) ** 2)) * lerp(0.003 + m * 0.002, 0.0135 + m * 0.0025, clamp((0.016 - Y) / 0.031, 0, 1)) * (1 - low * low * (3 - 2 * low)) * clamp((0.026 - Y) / 0.012, 0, 1) + 0.0042 * G2(ax, Y, 0.0085, -0.0165, 0.0055, 0.0055); }
    p.push(X, Y + 0.166, Z - 0.002); row[j] = Y + 0.166;
  }
  for (let j = 0; j < R; j++) { if (veil && row[j] > LOW) continue; for (let i = 0; i < C; i++) { const a = j * (C + 1) + i, b = a + C + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return (memo[id] = g);
}
function features(b, s, man) { // the face and what is on it
  const hair = s.hairCol || '#120e12', eye = s.eye || '#3a2416', q = man ? 0.86 : 1; b.mat(s.skin, 0.52).add(face(man ? 'man' : 'face')); for (const e of [1, -1]) b.sph(0.017, e * (man ? 0.081 : 0.077), 0.163, 0.004, 0.5, 1.25, 0.8, 0, 0, 0, 8);
  for (const e of [1, -1]) {
    b.mat('#f1ebe2', 0.25).sph(0.0146, e * 0.0325, 0.1755, -0.0685, 1.2, 0.78, 1, 0, 0, 0, 14).mat(eye, 0.15, 0, man && s.eye ? 4 : 0.22).sph(0.0078 * q, e * 0.0318, 0.1756, -0.0802, 1, 1.04, 0.42, 0, 0, 0, 12).mat('#070508', 0.1).sph(0.0038 * q, e * 0.0318, 0.1758, -0.0829, 1, 1.05, 0.35, 0, 0, 0, 8).mat('#ffffff', 0.1, 0, 0.6).sph(0.0013, e * 0.0318 - 0.0026, 0.1785, -0.0837, 1, 1, 0.5, 0, 0, 0, 6);
    b.mat(s.skin, 0.52).sph(0.0155, e * 0.0325, man ? 0.1828 : 0.1841, -0.0683, 1.2, 0.6, 1.02, 0, 0, e * (man ? -0.08 : 0.06), 14); if (man) b.sph(0.0152, e * 0.0325, 0.1672, -0.0683, 1.2, 0.5, 1.02, 0, 0, 0, 14);
    b.mat('#0b0709', 0.6).add(wisp([e * 0.0165, 0.1755, -0.0815], [e * 0.031, 0.1868 - (man ? 0.0022 : 0), -0.0905], [e * 0.0538, man ? 0.1795 : 0.1832, man ? -0.072 : -0.0735], man ? 0.0015 : 0.0022, 0.0026)); // a lid, and the line of the lashes along its edge
    b.mat(hair, 0.7).add(man ? wisp([e * 0.011, 0.19, -0.095], [e * 0.033, 0.2045, -0.103], [e * 0.0585, 0.193, -0.077], 0.0046, 0.0035) : wisp([e * 0.0125, 0.1925, -0.0905], [e * 0.031, 0.2035, -0.096], [e * 0.0555, 0.196, -0.0755], 0.0027, 0.0022));
    if (man) b.add(wisp([e * 0.001, 0.1335, -0.097], [e * 0.018, 0.1345, -0.1], [e * 0.031, 0.1155, -0.086], 0.0034, 0.0028)); // a thin moustache
  }
  if (man) b.add(wisp([0, 0.1, -0.092], [0, 0.085, -0.103], [0, 0.058, -0.088], 0.0085, 0.006)).mat('#8a5644', 0.5).sph(0.0118, 0, 0.1235, -0.0905, 1.4, 0.24, 0.5, 0, 0, 0, 12).sph(0.0112, 0, 0.1178, -0.0895, 1.2, 0.34, 0.52, 0, 0, 0, 12);
}
// a tube with a flat section run through a row of points: a lock of hair, a ribbon of cloth
const _t = new V3(), _sd = new V3(), _up = new V3();
function tube(P, N, pts, R, wide, deep, ref, twist = 0) {
  const n = pts.length; for (let i = 0; i < n; i++) {
    const u = i / (n - 1), w = Math.max(1e-4, wide(u)), d = Math.max(1e-4, deep(u)), c = pts[i]; _t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize(); _sd.crossVectors(_t, ref); if (_sd.lengthSq() < 1e-6) _sd.set(1, 0, 0); _sd.normalize(); _up.crossVectors(_sd, _t);
    for (let j = 0; j < R; j++) { const a = (j / R) * TAU + twist * u, x = Math.cos(a), y = Math.sin(a), o = (i * R + j) * 3, l = Math.hypot(x * d, y * w) || 1; for (let k = 0; k < 3; k++) { const s = _sd.getComponent(k), q = _up.getComponent(k); P[o + k] = c.getComponent(k) + s * x * w + q * y * d; N[o + k] = (s * x * d + q * y * w) / l; } }
  }
}
function tubeGeo(n, R, streak = 0) {
  const g = new THREE.BufferGeometry(), c = [], ix = []; for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) { const k = j % 2 ? 1 - streak : 1 + streak * 0.5; c.push(k, k, k); } for (let i = 0; i < n - 1; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + ((j + 1) % R); ix.push(a, a + R, b, b, a + R, b + R); }
  for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * R * 3), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g;
}
function wisp(a, m, z, w, d, ref) {
  const n = 9, R = 8, g = tubeGeo(n, R, 0.35), pts = Array.from({ length: n }, (_, i) => { const u = i / (n - 1), v = 1 - u; return new V3(...[0, 1, 2].map((k) => v * v * a[k] + 2 * v * u * m[k] + u * u * z[k])); }), f = (u) => Math.min(1, 0.45 + u * 2.2) * (1 - u ** 2.6);
  tube(g.attributes.position.array, g.attributes.normal.array, pts, R, (u) => w * f(u), (u) => d * f(u), ref || new V3(m[0], m[1] - 0.17, m[2]).normalize()); return g;
}
// the hair on the skull, combed towards the knot, in strands of slightly different shades
function scalp(at) {
  const C = 80, R = 16, p = [], c = [], ix = [], o = new V3(0, 0.192, 0.014), q = new Qt().setFromUnitVectors(new V3(0, 1, 0), new V3(at[0], at[1] - o.y, at[2] - o.z).normalize()), v = new V3();
  for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) { const m = i % C, a = (m / C) * TAU, ph = (j / R) * Math.PI, h = Math.abs(Math.sin(m * 78.233) * 43758.5) % 1, r = 1 + (h - 0.5) * 0.035 * Math.sin(ph); v.set(Math.sin(ph) * Math.cos(a), Math.cos(ph), Math.sin(ph) * Math.sin(a)).applyQuaternion(q); const y = v.y * 0.108 * r + o.y; let z = v.z * 0.1055 * r + o.z; if (z < -0.018) z = lerp(-0.018, z, clamp((y - 0.2) / 0.03, 0, 1)); /* the face stays clear */ p.push(v.x * 0.0985 * r + o.x, y, z); const k = 0.6 + h * 0.75; c.push(k, k, k); }
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const a = j * (C + 1) + i, b = a + C + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// The bare waist, the same shape in the space of the chest (off 0) and of the hips (off 0.13). It bends at y = 0: past that
// each half draws in, so that it turns inside the other one instead of sticking out of it
function midriff(k, off, y0, y1, end) {
  const C = 60, R = 18, p = [], c = [], ix = [], P = [[-0.1, 0.16], [-0.06, 0.149], [-0.02, 0.132], [0.03, 0.1235], [0.08, 0.131], [0.14, 0.149]], G = (x, u) => Math.exp(-((x / u) ** 2));
  for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) {
    const y = lerp(y0, y1, j / R), q = (i / C) * 2 - 1, a = Math.PI * q * (0.45 + 0.55 * q * q); let n = 0; while (n < P.length - 2 && y > P[n + 1][0]) n++; const t = clamp((y - P[n][0]) / (P[n + 1][0] - P[n][0]), 0, 1), r = lerp(P[n][1], P[n + 1][1], t * t * (3 - 2 * t)) * k * (1 - 0.3 * clamp((y * end) / 0.05, 0, 1) ** 2), x = Math.sin(a) * r * 1.06, ax = Math.abs(x) / k, front = Math.cos(a) > 0;
    const line = front ? G(ax, 0.008) * clamp((y + 0.03) * 30, 0, 1) : G(ax, 0.014), side = front ? G(ax - 0.062, 0.012) : 0, navel = front ? G(ax, 0.0055) * G(y + 0.004, 0.0075) : 0; let z = -Math.cos(a) * r * 0.8; z += (front ? 1 : -1) * (line * (front ? 0.0022 : 0.006) + side * 0.002 + navel * 0.006);
    p.push(x, y + off, z); const m = 1 - line * 0.09 - side * 0.05 - navel * 0.55; c.push(m, m * (1 - navel * 0.2), m * (1 - navel * 0.2));
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const a = j * (C + 1) + i, b = a + C + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// pleated cloth hanging round part of a circle, with an inside as well as an outside, and piping down both of its edges
function pleats(b, col, trim, pts, a0, arc, sx, sz, n = 34) {
  for (const L of [pts, pts.map((q) => [q[0] - 0.004, q[1]]).reverse()]) { const g = new THREE.LatheGeometry(L.map((q) => new THREE.Vector2(q[0], q[1])), n, a0, arc), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + (Math.floor(i / L.length / 2) % 2 ? 0.035 : -0.035) * clamp((0.06 - p.getY(i)) * 6, 0, 1); p.setX(i, p.getX(i) * f * sx); p.setZ(i, p.getZ(i) * f * sz); } g.computeVertexNormals(); b.mat(col, 0.93).add(g); }
  b.mat(trim, 0.7, 0.2); for (const a of [a0, a0 + arc]) for (let i = 0; i < pts.length - 1; i++) { const at = (q) => [Math.sin(a) * q[0] * sx, q[1], Math.cos(a) * q[0] * sz]; b.rod(at(pts[i]), at(pts[i + 1]), 0.0042, 0.0042, 6); }
}
/* ---------- sculpted armour, for everybody ----------
 * sculpt() makes a shaped sheet of metal with a rolled edge. fn(u, v) is the point at u (across, 0 to 1) and v (down, 0 to 1).
 * o.ring: it closes round the body. o.fit: it lies on what is under it, so nobody sees the inside. o.low: only the lower edge is
 * rolled. o.rim: how thick that edge is. o.core: where the middle of the limb is, sideways. */
const bell = (x, w) => Math.exp(-((x / w) ** 2)), WIRE = new V3(0.31, 0.23, 0.92);
function wire(b, pts, r, thin = false) { const g = tubeGeo(pts.length, 6), w = thin ? (u) => r * Math.min(1, Math.sin(u * Math.PI) * 2.5 + 0.1) : () => r; tube(g.attributes.position.array, g.attributes.normal.array, pts, 6, w, w, WIRE); b.add(g); }
function sculpt(b, fn, nu, nv, col, trim, o = {}) {
  const W = nu + 1, p = [], ix = [], g = new THREE.BufferGeometry(), mid = ((nv >> 1) * W + (nu >> 1)) * 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...fn(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const turn = () => { for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; }, at = (i, j) => new V3().fromArray(p, (j * W + i) * 3);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix.slice()); g.computeVertexNormals(); let N = g.attributes.normal.array; if ((p[mid] - (o.core || 0)) * N[mid] + p[mid + 2] * N[mid + 2] < 0) { turn(); g.setIndex(ix.slice()); g.computeVertexNormals(); N = g.attributes.normal.array; } // the outside faces away from the bone
  if (o.ring) for (let j = 0; j <= nv; j++) for (let c = 0; c < 3; c++) { const a = j * W * 3 + c, z = a + nu * 3; N[a] = N[z] = (N[a] + N[z]) / 2; }
  b.mat(col, o.rough || 0.3, 0.68).add(g);
  if (!o.fit) { const q = new THREE.BufferGeometry(); turn(); q.setAttribute('position', new THREE.Float32BufferAttribute(p.map((x, i) => x - N[i] * 0.004), 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from(N, (x) => -x), 3)); q.setIndex(ix); b.mat('#4a151b', 0.85).add(q); }
  const r = o.rim === undefined ? 0.0036 : o.rim, up = [], down = [], L = [], R = []; if (!r) return; for (let i = 0; i <= nu; i++) { up.push(at(i, 0)); down.push(at(i, nv)); } for (let j = 1; j < nv; j++) { L.push(at(0, j)); R.push(at(nu, j)); }
  b.mat(trim, 0.3, 0.95); if (o.low) wire(b, down, r); else if (o.ring) { wire(b, up, r); wire(b, down, r); } else wire(b, [...up, ...R, ...down.reverse(), ...L.reverse(), up[0].clone()], r);
}
/* A guard round the front of a limb, with a ridge down the middle: bracer, thigh plate, knee, greave. y0, y1: top and bottom;
 * r0, r1: radius there; arc: how far round it reaches; peak, low: points at the two ends; flare: how far the top stands off */
export function guard(b, col, trim, o) {
  sculpt(b, (u, v) => { const a = (u * 2 - 1) * o.arc, y = lerp(o.y0 + (o.peak || 0) * bell(a, 0.55), o.y1 - (o.low || 0) * bell(a, 0.55), v), r = lerp(o.r0, o.r1, v) + (o.flare || 0) * (1 - v) ** 3 + (o.bulge || 0) * Math.sin(v * Math.PI) + (o.keel || 0) * bell(a, 0.2); return [Math.sin(a) * r, y, -Math.cos(a) * r * 1.06]; }, 20, 6, col, trim, o);
}
// a breastplate with a keel and a pointed waist, cropped for the women and down to the belt for the men (o.man). o.n: laced lames under it; o.arc: how far round it goes (all the way, if nothing is said)
const TORSO = [[0.02, 0.131], [0.07, 0.141], [0.1, 0.151], [0.15, 0.168], [0.205, 0.182], [0.25, 0.178], [0.3, 0.162], [0.34, 0.135]], TORSO_M = [[-0.08, 0.158], [0, 0.156], [0.08, 0.165], [0.17, 0.179], [0.25, 0.182], [0.3, 0.17], [0.34, 0.145]];
function cuirass(b, s, k, o) {
  const A = s.armor, T = o.man ? TORSO_M : TORSO, [sx, sz] = o.man ? [1.12, 0.86] : [1.08, 0.92], y0 = o.man ? -0.012 : 0.098, arc = o.arc || Math.PI, ring = !o.arc, n = o.n, ang = (u) => { const q = u * 2 - 1; return arc * q * (0.45 + 0.55 * q * q); };
  const top = (a) => 0.304 - 0.066 * bell(Math.abs(a) - 1.5, 0.42) + 0.008 * bell(a, 0.5), low = (a) => y0 - 0.05 * bell(a, 0.42) - 0.018 * bell(Math.PI - Math.abs(a), 0.5), cut = (a) => lerp(low(a), top(a), n ? (o.man ? 0.46 : 0.36) : 0);
  const at = (a, y, out = 0) => { let i = 0; while (i < T.length - 2 && y > T[i + 1][0]) i++; const [p, q] = [T[i], T[i + 1]], t = clamp((y - p[0]) / (q[0] - p[0]), 0, 1), r = lerp(p[1], q[1], t) + out + (o.out || 0) + 0.011 * bell(a, 0.13) * clamp((0.305 - y) * 12, 0, 1); return [Math.sin(a) * r * sx * k, y, -Math.cos(a) * r * sz * k]; };
  for (let i = n - 1; i >= 0; i--) { const Y = (a, t) => lerp(cut(a), low(a), t); sculpt(b, (u, v) => { const a = ang(u); return at(a, Y(a, (i + v) / n) + (1 - v) * 0.008, -0.002 + v * 0.006); }, 36, 1, A, s.trim, { ring, low: true, fit: true, rim: 0.0022, rough: 0.36 }); b.mat(s.cord, 0.8); for (let c = 0; c < 14; c++) { const a = (c / 13 - 0.5) * 2 * Math.min(arc - 0.1, 2.9); b.rod(at(a, Y(a, (i + 0.25) / n), 0.0035), at(a, Y(a, (i + 0.8) / n), 0.0055), 0.0032, 0.0032, 5); } }
  sculpt(b, (u, v) => { const a = ang(u); return at(a, lerp(top(a), cut(a), v), 0.004); }, 44, 10, A, s.trim, { ring, rim: 0.0042 });
  b.mat(s.trim, 0.32, 0.95); for (const e of [1, -1]) for (const C of o.arc ? [[0.15, 0.8, 0.19, 0.062], [0.15, 0.56, 0.216, 0.056]] : [[0.15, 1.02, 0.176, 0.062], [0.15, 0.8, 0.2, 0.062], [0.15, 0.56, 0.224, 0.056]]) wire(b, Array.from({ length: 14 }, (_, i) => { const t = i / 13, a = e * (C[0] + (C[1] - C[0]) * t); return new V3(...at(a, C[2] + C[3] * t ** 0.75, 0.0045)); }), 0.0021, true); // engraved: a pair of wings
  const c = at(0, 0.262, 0.004); b.tor(0.0145, 0.0034, TAU, 0, 0.262, c[2], 0.12).mat(s.cord, 0.18, 0.3, 0.25).sph(0.0115, 0, 0.262, c[2], 1, 1, 0.55);
}
// a standing collar, open at the throat
const collar = (b, s, k, h = 1) => sculpt(b, (u, v) => { const a = lerp(0.62, TAU - 0.62, u), q = (1 - Math.cos(a)) / 2, r = lerp(0.092, 0.075, v) * (k / 0.9); return [Math.sin(a) * r * 1.16, lerp(0.366 + 0.05 * q * h, 0.322 + 0.016 * q, v), -Math.cos(a) * r * 0.98 + 0.006]; }, 26, 4, s.armor, s.trim, { rim: 0.0034 });
// a wide belt of plate over the sash, pointed before and behind
function belt(b, s, k) {
  const A = s.armor || s.lac; sculpt(b, (u, v) => { const a = (u * 2 - 1) * Math.PI, p = bell(a, 0.42) + 0.6 * bell(Math.PI - Math.abs(a), 0.4), r = lerp(0.171, 0.181, v) + 0.006 * bell(a, 0.16); return [Math.sin(a) * r * 1.045 * k, lerp(0.078 + 0.024 * p, 0.03 - 0.036 * p, v), -Math.cos(a) * r * 0.885 * k]; }, 44, 4, A, s.trim, { ring: true, fit: true, rim: 0.0034 });
  b.mat(s.trim, 0.3, 0.95).tor(0.019, 0.0042, TAU, 0, 0.05, -0.166 * k, 0.1).mat(s.cord, 0.2, 0.3, 0.25).sph(0.014, 0, 0.05, -0.164 * k, 1, 1, 0.6);
}
// A shoulder in two parts: a cap that arches over the joint, with a raised lip towards the neck, and n plates that hang from it.
// The cap belongs to the torso, so it stays on top when both arms reach forward for the sword; the plates go with the arm
const capR = (k, big) => (big ? 0.091 : 0.079) * (k / 0.9);
function cap(b, s, k, e, big) {
  const R = capR(k, big), at = (x, el, out = 0) => { const r = R * Math.sqrt(1 - 0.78 * x * x) + 0.007 * bell(x, 0.16) + out; return [e * (0.183 * k + Math.cos(el) * r), 0.302 + Math.sin(el) * r * 0.94, x * R * 1.12]; };
  sculpt(b, (u, v) => { const x = u * 2 - 1, lip = clamp(1 - v / 0.26, 0, 1); return at(x, lerp(1.98, -0.12, v) - 0.2 * v * bell(x, 0.4), lip * lip * (big ? 0.03 : 0.012) + 0.007 * v); }, 18, 12, s.armor || s.lac, s.trim, { rim: big ? 0.0042 : 0.0036, core: 0.183 * k * e });
  if (big) { b.mat(s.trim, 0.32, 0.95); for (const d of [1, -1]) for (const [w, h] of [[0.5, 0.75], [0.34, 0.5]]) wire(b, Array.from({ length: 10 }, (_, i) => { const q = i / 9; return new V3(...at(d * (0.13 + w * q), 0.2 + (h + 0.2) * q ** 0.8, 0.0045)); }), 0.0021, true); }
}
const hung = (s, e) => (s.pauld ? s.pauld[e > 0 ? 0 : 1] : 0);
function shoulders(b, s, k) { for (const e of [1, -1]) { const n = s.sode ? 1 : hung(s, e); if (n) cap(b, s, k, e, n > 3); } }
function sleeve(b, s, k, e, n, big) {
  const A = s.armor || s.lac, R = capR(k, big) * 0.94, D = big ? 0.0055 : 0.003, at = (a, r, y) => [e * Math.cos(a) * r * 0.97, y, Math.sin(a) * r * 1.06];
  for (let i = n - 1; i >= 0; i--) {
    sculpt(b, (u, v) => { const a = (u * 2 - 1) * 1.2; return at(a, R + i * D + v * 0.009 + 0.005 * bell(a, 0.2), -0.006 - (i + v * 1.28) * 0.041 - 0.02 * v * bell(a, 0.6)); }, 16, 2, A, s.trim, { low: i < n - 1, rim: 0.0028 });
    b.mat(s.cord, 0.8); for (let c = 0; c < 5; c++) { const a = (c - 2) * 0.42, r = R + i * D + 0.006, y = -0.022 - i * 0.041; b.rod(at(a, r, y), at(a, r + 0.004, y - 0.022), 0.0034, 0.0034, 5); }
  }
}
// plates over the hip. They hang from the thigh, so they swing with every step, dodge and fall
function tasset(b, s, k, e, n) {
  const A = s.armor || s.lac, R = 0.106 * k; for (let i = n - 1; i >= 0; i--) sculpt(b, (u, v) => { const a = (u * 2 - 1) * (0.98 - i * 0.05), r = R + i * 0.0065 + v * 0.011 + 0.005 * bell(a, 0.18); return [e * Math.cos(a) * r, 0.052 - (i + v * 1.25) * 0.058 - (i === n - 1 ? 0.045 : 0.012) * v * bell(a, 0.45), Math.sin(a) * r * 1.08]; }, 16, 3, A, s.trim, { rim: 0.003 });
}
// plates that hang from the belt, c: which way they face (0 is ahead)
function apron(b, s, k, c, n) {
  const out = Math.cos(c) > 0 ? 0.021 : 0; // in front they flare, clear of the leading leg
  for (let i = n - 1; i >= 0; i--) sculpt(b, (u, v) => { const x = u * 2 - 1, a = c + x * 0.36, r = 0.181 + i * 0.009 + v * 0.012 + (i + v) * out; return [Math.sin(a) * r * 1.04 * k, 0.03 - (i + v * 1.2) * 0.062 - (i === n - 1 ? 0.03 : 0.008) * v * bell(x, 0.6), -Math.cos(a) * r * 0.9 * k]; }, 8, 2, s.armor, s.trim, { rim: 0.003 });
}
// a plated hand, clawed at the fingertips
function gauntlet(b, s, e, r) {
  b.mat(s.armor || s.lac, 0.32, 0.68).box(0.007, 0.056 * r, 0.05 * r, e * 0.0265 * r, -0.28, -0.006, 0, 0, 0, 0.003).mat(s.trim, 0.3, 0.95);
  for (let i = 0; i < 4; i++) { const y = -0.262 - i * 0.0175 * r; b.rod([-e * 0.034 * r, y, -0.034 * r], [-e * 0.05 * r, y - 0.003, -0.012 * r], 0.0072 * r, 0.0008, 6); }
}
const FEM = {
  hips(b, s, k) {
    const split = s.robe || s.hat === 'band'; b.mat(s.skin, 0.55).add(midriff(k, 0.13, -0.1, 0.05, 1)).mat(split || s.tight ? s.hakama : s.gi, 0.9).lathe([[0.0, -0.168], [0.06, -0.163], [0.112, -0.146], [0.158, -0.1], [0.176, -0.03], [0.166, 0.03], [0.156, 0.07]], 0, 0, 0, 1.04 * k, 0.86 * k, 0, 0, 0, 28); // shorts, under whatever hangs over them
    if (split) { const L = [[0.226 * k, -0.215], [0.204 * k, -0.09], [0.164 * k, 0.035], [0.15 * k, 0.06]]; pleats(b, s.hakama, s.trim, L, -1.2, 2.4, 1.03, 0.87); pleats(b, s.hakama, s.trim, L, Math.PI - 0.5, 1, 1.03, 0.87, 16); } // hakama, slit at the sides
    else { // a cloth before and behind, and plates over the hips
      const w = s.tight ? 0.15 : 0.125; for (const e of [1, -1]) { b.mat(s.tight ? s.gi : s.hakama, 0.92); for (let i = 0; i < 3; i++) b.box((w - i * 0.008) * k, 0.112, 0.007, 0, -0.02 - i * 0.1, e * (0.158 + i * 0.012) * k, e * -0.1, 0, 0, 0.002); b.mat(s.tight ? s.cord : s.trim, 0.7, s.tight ? 0 : 0.4).box((w - 0.01) * k, 0.012, 0.01, 0, -0.271, e * 0.187 * k, e * -0.1, 0, 0, 0.002); }
    }
    b.mat(s.cord, 0.78).lathe([[0.171 * k, 0.022], [0.172 * k, 0.05], [0.161 * k, 0.082], [0.148 * k, 0.09]], 0, 0, 0, 1.04, 0.87, 0, 0, 0, 28).mat(s.trim, 0.5, 0.5).tor(0.1725 * k, 0.005, TAU, 0, 0.052, 0, Math.PI / 2, 0, 0, 1.04, 0.87, 1, 30); // slung low, on the hips
    belt(b, s, k); b.mat(s.cord, 0.8).box(0.1, 0.05, 0.035, 0, 0.055, 0.172 * k, 0, 0, 0.1).box(0.045, 0.06, 0.045, 0, 0.055, 0.18 * k); if (!s.sash) b.box(0.034, 0.27, 0.008, -0.026, -0.09, 0.205 * k, -0.16, 0, -0.1).box(0.034, 0.22, 0.008, 0.03, -0.07, 0.203 * k, -0.16, 0, 0.13); // the sash is tied behind; a long one hangs as a strand
    if (s.blade) b.mat('#15100f', 0.3, 0.1).rod([-0.19 * k, 0.06, -0.12], [-0.27 * k, -0.12, 0.5], 0.016, 0.012, 8).mat(s.trim, 0.3, 0.9).rod([-0.19 * k, 0.06, -0.12], [-0.194 * k, 0.05, -0.09], 0.018, 0.018, 8);
  },
  chest(b, s, k) {
    b.mat(s.skin, 0.55).add(midriff(k, 0, -0.05, 0.14, -1)).lathe([[0.146, 0.13], [0.163, 0.22], [0.16, 0.285], [0.12, 0.335], [0.062, 0.36], [0.04, 0.376]], 0, 0, 0, 1.08 * k, 0.78 * k, 0, 0, 0, 28).cyl(0.043, 0.039, 0.11, 0, 0.385, 0.002); for (const e of [1, -1]) b.add(wisp([e * 0.016, 0.337, -0.083 * k], [e * 0.07 * k, 0.333, -0.093 * k], [e * 0.145 * k, 0.335, -0.02], 0.0075, 0.006)).sph(0.06, e * 0.15 * k, 0.292, 0.001, 1.08 * k / 0.9, 0.86, k / 0.9, 0, 0, e * -0.35, 18); // collarbones, and the root of the shoulder
    b.mat(s.cord, 0.75).tor(0.0425, 0.0055, TAU, 0, 0.388, 0.002, Math.PI / 2, 0, 0, 1, 1, 1, 20).mat(s.trim, 0.3, 0.95).sph(0.0085, 0, 0.386, -0.045, 1, 1, 0.7);
    if (s.armor) collar(b, s, k, s.robe ? 0.4 : 1);
    if (s.armor && !s.robe) { // a cropped cuirass, closed up to the collarbones, and the shirt under it
      cuirass(b, s, k, { n: s.hat === 'band' ? 2 : 3 }); b.mat(s.gi, 0.9).lathe([[0.16, 0.27], [0.1535, 0.318], [0.148, 0.318]], 0, 0, 0, 1.08 * k, 0.86 * k, 0, 0, 0, 28);
      for (const e of [1, -1]) b.mat(s.armor, 0.35, 0.6).box(0.046, 0.016, 0.24 * k, e * 0.102 * k, 0.336, 0, 0, 0, -e * 0.42).mat(s.cord, 0.8).cap(0.008, 0.045, e * 0.1 * k, 0.312, -0.13 * k, 0.5).cap(0.008, 0.045, e * 0.1 * k, 0.312, 0.13 * k, -0.5);
    } else { // a cropped top
      const top = s.robe ? '#e9e2d2' : s.gi; b.mat(top, 0.9).lathe([[0.142, 0.1], [0.15, 0.1], [0.166, 0.165], [0.171, 0.225], [0.167, 0.28], [0.156, 0.303], [0.146, 0.303]], 0, 0, 0, 1.08 * k, 0.8 * k, 0, 0, 0, 28); for (const e of [1, -1]) b.sph(0.074 * k, e * 0.056 * k, 0.21, -0.066 * k, 1.05, 0.98, 0.8, 0, 0, 0, 16);
      b.mat(s.robe || s.tight ? s.cord : s.hakama, 0.85).tor(0.1535, 0.0065, TAU, 0, 0.104, 0, Math.PI / 2, 0, 0, 1.08 * k, 0.8 * k, 1, 28); if (!s.robe) for (const e of [1, -1]) b.add(wisp([e * 0.047, 0.375, 0.012], [e * 0.066, 0.352, -0.118 * k], [e * -0.03, 0.262, -0.141 * k - (e > 0 ? 0.004 : 0)], 0.018, 0.006, new V3(e * 0.25, 0.35, -1).normalize())); // collar
      if (s.robe) { b.mat('#cfc6b2', 0.92); for (let i = 0; i < 5; i++) b.tor(lerp(0.155, 0.1725, i / 4), 0.003, TAU, 0, 0.128 + i * 0.03, 0, Math.PI / 2 + (i % 2 ? 0.05 : -0.05), 0, 0, 1.08 * k, 0.8 * k, 1, 28); // bandages, and a kimono worn off the shoulder that draws the bow
        const K = [[0.166, -0.09], [0.144, -0.02], [0.137, 0.03], [0.146, 0.09], [0.172, 0.17], [0.18, 0.235], [0.174, 0.292], [0.13, 0.345], [0.058, 0.378]]; pleats(b, s.gi, s.cord, K, 0.1, Math.PI - 0.2, 1.08 * k, 0.82 * k, 20); }
      if (s.armor) cuirass(b, s, k, { n: 2, arc: 1.08, out: 0.004 }); // an archer's breastplate, over the front only
      b.mat(s.tight ? s.trim : s.cord, 0.85); for (const e of [1, -1]) b.box(0.016, 0.24, 0.008, 0, 0.215, 0.142 * k, 0.06, 0, e * 0.86, 0.002); // straps crossed over the back
    }
    shoulders(b, s, k);
    if (s.quiver) quiver(b);
  },
  head(b, s) {
    if (s.hat === 'kabuto') { PART.head(b, s); return; }
    const hair = s.hairCol; features(b, s, false);
    if (s.hat === 'veil') { // a lacquered half-mask over a cloth at the throat
      const g = face('veil'), P = g.attributes.position, C = 53, up = []; let j = 0; while (P.getY(j * C) > LOW) j++; for (let i = 9; i <= C - 10; i++) up.push(new V3(P.getX(j * C + i) * 1.055, P.getY(j * C + i), P.getZ(j * C + i) * 1.05)); b.mat(s.hood, 0.9).lathe([[0.07, 0.0], [0.056, 0.05], [0.064, 0.1]], 0, 0, 0).mat(s.lac, 0.26, 0.6).add(g, 0, 0, 0, 0, 0, 0, 1.055, 1, 1.05).mat('#9aa6c8', 0.3, 0.95); wire(b, up, 0.0028);
      for (const e of [1, -1]) { for (let i = 0; i < 3; i++) b.add(wisp([e * (0.014 + i * 0.009), 0.126 - i * 0.004, -0.103 + i * 0.004], [e * (0.024 + i * 0.01), 0.112 - i * 0.004, -0.101 + i * 0.006], [e * (0.03 + i * 0.011), 0.095 - i * 0.002, -0.09 + i * 0.008], 0.0022, 0.0022)); }
    }
    else b.mat(s.lips, 0.34).sph(0.0118, 0, 0.1243, -0.0903, 1.35, 0.3, 0.5, 0, 0, 0, 12).sph(0.0112, 0, 0.1183, -0.0893, 1.12, 0.42, 0.52, 0, 0, 0, 12);
    const T = s.tail ? s.tail.at : [0, 0.1, 0.1]; b.mat(hair, 0.4).add(scalp(T)); // combed back to where it is tied, a fringe swept from the parting, and a long lock before each ear
    for (const e of [1, -1]) {
      for (let i = 0; i < 4; i++) { const u = i / 3; b.add(wisp([0.012 + e * (0.002 + i * 0.006), 0.297 - i * 0.003, -0.02 - i * 0.014], [e * (0.05 + i * 0.012) + 0.004, 0.268 - i * 0.006, -0.112 + i * 0.014], [e * (0.066 + i * 0.008), 0.196 - u * 0.03, -0.077 + i * 0.012], 0.0135, 0.006)); }
      const y = s.hat === 'pins' ? 0.0 : 0.052; b.add(wisp([e * 0.076, 0.24, -0.045], [e * 0.103, 0.14, -0.062], [e * 0.066, y, -0.07], 0.0115, 0.006)).add(wisp([e * 0.084, 0.225, -0.022], [e * 0.103, 0.13, -0.03], [e * 0.082, y + 0.035, -0.036], 0.012, 0.0065));
    }
    b.add(wisp([0.012, 0.293, -0.045], [-0.004, 0.258, -0.116], [-0.03, 0.207, -0.103], 0.006, 0.004)).add(wisp([0.014, 0.293, -0.045], [0.022, 0.256, -0.117], [0.016, 0.213, -0.107], 0.0052, 0.004));
    if (s.tail && T[1] > 0.2) b.sph(0.031, T[0], T[1] + 0.002, T[2] + 0.008, 1, 0.9, 1.1).mat(s.cord, 0.7).tor(0.023, 0.007, TAU, T[0], T[1] + 0.006, T[2] + 0.02, 0.5, 0, 0).mat(hair, 0.42); else if (s.tail) b.sph(0.045, 0, 0.13, 0.078, 1.2, 1.3, 0.75).mat(s.cord, 0.7).tor(0.03, 0.007, TAU, 0, 0.104, 0.1, 1.2, 0, 0, 1.1, 0.8);
    if (s.hat === 'band') { b.mat(s.band, 0.75).tor(0.101, 0.0105, TAU, 0, 0.226, 0.006, Math.PI / 2 - 0.14, 0, 0, 0.96, 1.05, 1, 26).box(0.026, 0.3, 0.006, 0.02, 0.07, 0.13, 0.2, 0, 0.16, 0.002).box(0.026, 0.25, 0.006, -0.02, 0.09, 0.13, 0.25, 0, -0.18, 0.002); }
    if (s.hat === 'veil') b.mat(s.cord, 0.8).tor(0.102, 0.01, TAU, 0, 0.222, 0.006, Math.PI / 2 - 0.12, 0, 0, 0.96, 1.05, 1, 26).mat('#6a728c', 0.3, 0.9).box(0.09, 0.03, 0.012, 0, 0.215, -0.101, 0.2, 0, 0, 0.004);
    if (s.hat === 'crest') { b.mat(s.trim, 0.3, 0.95).tor(0.1025, 0.0085, TAU, 0, 0.228, 0.006, Math.PI / 2 - 0.16, 0, 0, 0.96, 1.05, 1, 26).box(0.07, 0.03, 0.01, 0, 0.226, -0.103, 0.15, 0, 0, 0.003).mat(s.crest, 0.25, 1, 0.05).add(horn, 0, 0.24, -0.108, -0.2, 0, 0, 0.72, 0.72, 1).mat(s.cord, 0.4).sph(0.009, 0, 0.227, -0.11); }
    if (s.hat === 'pins') { b.mat(s.trim, 0.3, 0.95).rod([-0.1, 0.24, 0.07], [0.12, 0.27, 0.06], 0.0035, 0.0035, 6).rod([-0.12, 0.27, 0.075], [0.1, 0.235, 0.065], 0.0035, 0.0035, 6); b.mat(hair, 0.42).sph(0.05, 0, 0.265, 0.07, 1.15, 0.85, 0.95); b.mat('#d8485c', 0.6); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; b.sph(0.013, 0.083 + Math.cos(a) * 0.014, 0.235 + Math.sin(a) * 0.014, -0.022, 0.6, 1, 1, 0, 0, 0, 7); } b.mat('#f2c860', 0.5).sph(0.008, 0.092, 0.235, -0.022, 1, 1, 1, 0, 0, 0, 7); }
    if (s.hat === 'jingasa') b.mat(s.kasa, 0.32, 0.6).lathe([[0.21, 0.205], [0.16, 0.252], [0.08, 0.305], [0.0, 0.33]], 0, 0, 0).lathe([[0.0, 0.295], [0.16, 0.236], [0.209, 0.2]], 0, 0, 0).mat('#d9a843', 0.35, 0.9).tor(0.21, 0.005, TAU, 0, 0.205, 0, Math.PI / 2).tor(0.024, 0.005, TAU, 0, 0.267, -0.137, 0.65).mat(s.cord, 0.8).rod([0.08, 0.2, -0.03], [0.02, 0.068, -0.07], 0.004, 0.004, 6).rod([-0.08, 0.2, -0.03], [-0.02, 0.068, -0.07], 0.004, 0.004, 6);
  },
  ua(b, s, k, e) {
    const r = k / 0.9; if (s.robe && e > 0) { b.mat(s.gi, 0.92).cap(0.05, 0.2, 0, -0.13, 0).sph(0.062, 0, 0, 0).lathe([[0.086, -0.27], [0.072, -0.12], [0.062, 0]], 0, 0, 0, 0.9, 1.05); return; }
    b.mat(s.skin, 0.55).lathe([[0.0, -0.305], [0.031, -0.295], [0.036, -0.25], [0.037, -0.19], [0.0415, -0.12], [0.043, -0.06], [0.049, -0.015], [0.045, 0.008], [0.029, 0.023], [0.0, 0.029]], 0, 0, 0, r, 1.08 * r, 0, 0, 0, 20).mat(s.cord, 0.8).tor(0.0405, 0.0045, TAU, 0, -0.17, 0, Math.PI / 2 + 0.15, 0, 0, r, 1.06 * r);
    const n = hung(s, e); if (s.sode) plates(b, s, 0.15 * k, 5, 0.045, e * 0.082 * r, 0.03, 0, 0, e * Math.PI / 2, 0); else if (n) sleeve(b, s, k, e, n, n > 3);
  },
  fa(b, s, k, e) {
    const r = k / 0.9; if (s.robe && e > 0) b.mat(s.gi, 0.92).cap(0.038, 0.18, 0, -0.1, 0).lathe([[0.105, -0.17], [0.09, -0.08], [0.072, 0.02]], 0, 0, 0.018, 0.6, 1.1).lathe([[0.065, 0.0], [0.082, -0.08], [0.1, -0.168]], 0, 0, 0.018, 0.58, 1.08).mat(s.armor || s.trim, 0.6).cyl(0.036, 0.04, 0.09, 0, -0.205, 0);
    else {
      b.mat(s.skin, 0.55).lathe([[0.02, -0.28], [0.0235, -0.25], [0.029, -0.18], [0.0355, -0.08], [0.0345, -0.02], [0.028, 0.02], [0.0, 0.034]], 0, 0, 0, r, 1.06 * r, 0, 0, 0, 18).mat(s.trim === '#d9a843' ? '#2a2430' : s.trim, 0.8).cyl(0.0285 * r, 0.0375 * r, 0.15, 0, -0.165, 0);
      guard(b, s.armor || s.lac, s.trim, { y0: -0.075, y1: -0.238, r0: 0.0405 * r, r1: 0.0325 * r, arc: 1.95, peak: 0.034, flare: 0.007, keel: 0.005, rim: 0.0027, fit: true }); b.mat(s.cord, 0.8).tor(0.0425 * r, 0.004, TAU, 0, -0.125, 0, Math.PI / 2).tor(0.037 * r, 0.004, TAU, 0, -0.205, 0, Math.PI / 2);
      gauntlet(b, s, e, r);
    }
    b.mat(s.skin, 0.55).box(0.042 * r, 0.062 * r, 0.054 * r, 0, -0.282, -0.006, 0, 0, 0, 0.016); for (let i = 0; i < 4; i++) b.cap(0.01 * r, 0.026 * r, -e * 0.021 * r, -0.262 - i * 0.0175 * r, -0.028 * r, 0, 0, Math.PI / 2);
  },
  th(b, s, k, e) {
    const r = k / 0.9, split = s.robe || s.hat === 'band'; b.mat(s.skin, 0.55).lathe([[0.05, -0.475], [0.0605, -0.44], [0.063, -0.38], [0.0715, -0.27], [0.08, -0.15], [0.083, -0.06], [0.08, 0.0], [0.05, 0.05]], 0, 0, 0, r, 1.05 * r, 0, 0, 0, 22);
    b.mat(split || s.tight ? s.hakama : s.gi, 0.9).lathe([[0.082, -0.108], [0.0875, -0.106], [0.089, -0.05], [0.087, 0.0], [0.05, 0.06]], 0, 0, 0, r, 1.05 * r, 0, 0, 0, 22); // shorts
    if (split) { pleats(b, s.hakama, s.trim, [[0.139 * k, -0.47], [0.123 * k, -0.25], [0.103 * k, 0.02]], e > 0 ? 2.72 : -2.72 - 4.62, 4.62, 1, 1, 30); b.mat(s.cord, 0.8).tor(0.076, 0.0055, TAU, 0, -0.255, 0, Math.PI / 2 + 0.08, 0, 0, 1, 1.05); } // the slit is on the outside
    if (s.armor) tasset(b, s, k, e, split ? 3 : 4);
    b.mat(s.hakama, 0.86).lathe([[0.05, -0.48], [0.0635, -0.45], [0.066, -0.38], [0.0735, -0.285], [0.07, -0.28]], 0, 0, 0, r, 1.06 * r, 0, 0, 0, 22).mat(s.cord, 0.8).tor(0.0735 * r, 0.006, TAU, 0, -0.288, 0, Math.PI / 2, 0, 0, 1, 1.06); // long stockings
    if (s.tight) b.mat(s.cord, 0.8).tor(0.079, 0.0055, TAU, 0, -0.2, 0, Math.PI / 2 + 0.1).mat(s.trim, 0.6, 0.3).box(0.03, 0.09, 0.014, e * 0.083, -0.21, 0, 0, e * Math.PI / 2, 0); // a pouch of needles
    else if (!split) guard(b, s.armor, s.trim, { y0: -0.315, y1: -0.425, r0: 0.0765 * r, r1: 0.07 * r, arc: 1.2, peak: 0.03, keel: 0.006, flare: 0.004, rim: 0.003, fit: true }); // the greave goes on above the knee
  },
  sh(b, s, k) {
    const r = k / 0.9, A = s.armor || s.lac; guard(b, A, s.trim, { y0: 0.03, y1: -0.062, r0: 0.0715 * r, r1: 0.066 * r, arc: 1.3, peak: s.tight ? 0.018 : 0.04, low: 0.02, bulge: 0.012, keel: 0.008, rim: 0.0034, fit: true }); // a knee that comes to a point
    if (!s.tight) { b.mat(s.hakama, 0.86).sph(0.057 * r, 0, 0, 0, 1, 1.1, 1.02).lathe([[0.037, -0.41], [0.043, -0.3], [0.057, -0.13], [0.051, 0.02]], 0, 0, 0.006, r, 1.12 * r, 0, 0, 0, 16); guard(b, A, s.trim, { y0: -0.095, y1: -0.375, r0: 0.063 * r, r1: 0.0475 * r, arc: 1.55, peak: 0.03, bulge: 0.004, keel: 0.0075, flare: 0.005, low: -0.02, rim: 0.0034, fit: true }); b.mat(s.cord, 0.8).tor(0.0655 * r, 0.005, TAU, 0, -0.15, 0.003, Math.PI / 2, 0, 0, 1, 1.08).tor(0.0525 * r, 0.005, TAU, 0, -0.33, 0.003, Math.PI / 2, 0, 0, 1, 1.08); return; }
    b.mat(s.hakama, 0.86).sph(0.054, 0, 0.0, 0, 1, 1.1, 1.02).lathe([[0.036, -0.4], [0.042, -0.3], [0.056, -0.13], [0.05, 0.02]], 0, 0, 0.006, 1, 1.12, 0, 0, 0, 16).mat(s.trim, 0.8); for (let i = 0; i < 7; i++) { const t = i / 6; b.tor(lerp(0.057, 0.042, t), 0.0075, TAU, 0, -0.13 - i * 0.04, 0.006, Math.PI / 2 + 0.16, 0, 0, 1, 1.1); }
    b.mat('#6a728c', 0.35, 0.85).box(0.05, 0.16, 0.012, 0, -0.19, -0.056, 0.05, 0, 0, 0.005);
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
    ((s.fem && FEM[f]) || PART[f])(b, s, k, e); g = b.build(); g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(PARTS.indexOf(name) + 1), 1)); partCache.set(id, g);
  }
  return g;
}

export function warmLook(key, s) { for (const n of PARTS) partGeo(n, key, s); }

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

// where the left hand may take hold, in metres up the weapon from the right one, best first
const GRIP = { katana: [-0.13, -0.1], club: [-0.2, -0.12, 0.16, 0.24, 0.3], spear: [0.42, 0.34, 0.26, 0.18, -0.2, -0.32, -0.42], bow: [-0.13] };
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
    this.pos = new V3(); this.yaw = 0; this.air = 0; this.oneHand = false; this.offHand = null; this.hold = 1; this.gripAt = (GRIP[o.weapon] || GRIP.katana)[0]; this.legLift = 0; this.cut = 0; this.t = Math.random() * 10; this.hitP = 0; this.hitR = 0; this.spin = 0; this.flip = 0;
    this.strands = []; if (s.scarf) this.strands.push(new Strand('chest', { at: [0, 0.38, 0.09], n: 9, l: 0.095, g: 5.5 }, s.scarf)); if (s.sash) for (const [x, n] of [[-0.05, 6], [0.045, 5]]) this.strands.push(new Strand('hips', { at: [x, 0.04, 0.185], n, l: 0.085, g: 11, w: 0.62, r: 0.2, low: 1.75 }, s.sash)); if (s.tail) this.strands.push(new Strand('head', { g: 8.5, ...s.tail }, s.hairCol));
  }
  /* The left hand on the weapon, wherever along the grip it can get to without passing through its owner: ahead of the right on a
   * spear, below it on a sword. If the grip is out of reach, or behind him, it lets go and is held ready at his side. */
  grasp(j, mc, la, dt) {
    const L = GRIP[this.wkind] || GRIP.katana, k = this.k, R = (UA + FA) * la * 0.97; _y.set(0, 1, 0).applyQuaternion(this.wq); _m.copy(mc).invert(); let best = null, bs = 1e9;
    for (let i = 0; i < L.length; i++) { _p.copy(j.haR).addScaledVector(_y, L[i]); if (_p.distanceTo(j.shL) > R) continue; _a.copy(_p).applyMatrix4(_m); if (_a.z > -0.115 * k && _a.x > -0.24 * k && _a.y < 0.36) continue; if (k > 1.5 && _a.x > -0.02 && _a.y < 0.24) continue; /* his forearm would go through the belly */ if (i < bs) { bs = i; best = L[i]; } }
    const on = best !== null; if (on) this.gripAt += (best - this.gripAt) * damp(16, dt); this.hold = clamp(this.hold + (on ? dt : -dt) * 7, 0, 1);
    _b.set(-0.25 * k, -0.2, -0.2 * k).applyMatrix4(mc); const h = this.hold * this.hold * (3 - 2 * this.hold); j.haL.copy(j.haR).addScaledVector(_y, this.gripAt).lerp(_b, 1 - h);
    if (h > 0 && h < 1) { _a.copy(j.haL).applyMatrix4(_m); if (_a.x > -0.24 * k && _a.z > -0.13 * k) { _a.z = -0.13 * k; j.haL.copy(_a).applyMatrix4(mc); } } // round the belly, not through it
  }
  setWeapon(kind, len) {
    if (this.weapon) this.root.remove(this.weapon);
    this.wkind = kind; this.wlen = len;
    this.weapon = new THREE.Mesh(weaponGeo(kind, len, this.style), this.mat); this.weapon.matrixAutoUpdate = false; this.weapon.castShadow = true; this.weapon.frustumCulled = false;
    this.root.add(this.weapon);
  }
  addTo(scene) { this.scene = scene; scene.add(this.root); for (const q of this.strands) scene.add(q.mesh); return this; }
  dispose() { if (this.rag) this.rag.free(); for (const q of this.stumps) q.free(); this.stumps = []; if (this.root.parent) this.root.parent.remove(this.root); for (const q of this.strands) q.free(); this.mat.dispose(); }
  set visible(v) { this.root.visible = v; this.showStrands(v); }
  showStrands(v) { for (const q of this.strands) q.mesh.visible = v; }
  // hair and cloth, for the living and the dead. fade: 0 whole, 1 gone
  sway(dt, world = null, fade = 0) { for (const q of this.strands) q.update(dt, this, world, fade); }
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
    else this.grasp(j, mc, la, dt);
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
    this.sway(dt);
  }
  place() { _q.setFromAxisAngle(_a.set(0, 1, 0), this.yaw + this.spin); this.root.matrix.compose(this.pos, _q, _s.set(this.s, this.s, this.s)); this.root.matrixWorldNeedsUpdate = true; }
  world(name, out) { return out.copy(this.j[name]).applyMatrix4(this.root.matrix); }
  // blade root and tip in world space
  blade(outA, outB) { const l = this.wlen; outA.set(0, l * 0.1, 0).applyMatrix4(this.weapon.matrix).applyMatrix4(this.root.matrix); outB.set(0, l + (this.wkind === 'spear' ? 0.34 : 0), 0).applyMatrix4(this.weapon.matrix).applyMatrix4(this.root.matrix); }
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
    fa.visible = false; const st = new Piece(this, 'uaL', ua, new M4()); st.lopped = true; st.clip(new V3(-0.15, 1, -0.1), -y); this.stumps.push(st); this.stumpY = y; return { fig: f, rag };
  }
  stumpAt(out, dir) { const m = _m.multiplyMatrices(this.root.matrix, this.m.uaL.matrix); if (dir) dir.set(0, -1, 0).transformDirection(m); return out.set(0, this.stumpY, 0).applyMatrix4(m); }
  // hand the body over to physics
  ragdoll(vel, spin = 1) { if (this.style.skirt) this.m.thR.visible = this.m.thL.visible = this.m.shR.visible = this.m.shL.visible = true; this.rag = new Ragdoll(this, vel, spin); return this.rag; }
}
const SHAPE = { hips: [0.165, -0.16, 0.1, 0.03], chest: [0.175, 0, 0.33, 0], head: [0.105, 0.06, 0.28, 0], ua: [0.06, -0.26, 0, 0.02], fa: [0.05, -0.24, 0, 0.03], th: [0.105, -0.42, -0.02, 0.01], sh: [0.07, -0.38, -0.02, 0.01] }; // radius, bottom, top, reluctance
// ---------- hair and cloth: a chain of points pinned to one part of the body, with a tube of hair or a band of cloth run through it ----------
const strandMats = new Map();
function strandMat(c, hair) { const id = c + hair; let m = strandMats.get(id); if (!m) { m = uber({ rim: hair ? 0.7 : 0.5, side: hair ? THREE.FrontSide : THREE.DoubleSide }); m.u.uTint.value.set(c); strandMats.set(id, m); } return m; }
class Strand {
  constructor(part, o, col) {
    this.part = part; this.at = new V3(...o.at); this.dir = o.dir ? new V3(...o.dir).normalize().multiplyScalar(o.l * 0.8) : null; this.l = o.l; this.g = o.g; this.w = o.w || 1; this.r = o.r || 0.135; this.low = o.low || 1; /* how wide the body is that it lies on, and how far down that goes: 1 is the hip */ this.n = o.n; this.t = Math.random() * 10; this.live = false;
    const hair = !!o.dir, R = (this.R = hair ? 14 : 6), M = o.n * 2 + 1, g = tubeGeo(M, R, hair ? 0.6 : 0), a = []; for (let i = 0; i < M * R; i++) a.push(hair ? 0.38 : 0.9, 0, 0); g.setAttribute('aRM', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(M * R * 2), 2)); for (const k of ['position', 'normal']) g.attributes[k].setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(g, strandMat(col, hair)); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.q = Array.from({ length: o.n + 1 }, () => ({ p: new V3(), o: new V3() })); this.pts = Array.from({ length: M }, () => new V3());
  }
  update(dt, f, world, fade) {
    const S = this.q, s = f.s, n = Math.min(3, Math.ceil(dt / 0.012)), h = dt / n || 0.001, l = this.l * s, w = U.uWind.value, air = this.dir ? 0.6 : 1.5; this.t += dt; _m.multiplyMatrices(f.root.matrix, f.m[this.part].matrix); const pin = _p.copy(this.at).applyMatrix4(_m), out = this.dir ? _c.copy(this.dir).applyMatrix4(_m).sub(_x.setFromMatrixPosition(_m)).add(pin) : null;
    if (!this.live || S[0].p.distanceToSquared(pin) > 4) { S.forEach((q, i) => { q.p.copy(pin); if (out) q.p.addScaledVector(_a.subVectors(out, pin), Math.min(i, 2)); q.p.y -= Math.max(0, i - (out ? 1 : 0)) * l * 0.95; q.o.copy(q.p); }); this.live = true; }
    const R = f.rag, top = R ? R.p.neck && _y.copy(R.p.neck.p) : f.world('neck', _y), low = R ? R.p.hip && _z.copy(R.p.hip.p) : f.world('hip', _z), r = this.r * s * f.k; if (top && low) _z.sub(_y); const ll = top && low ? _z.lengthSq() || 1 : 0;
    for (let k = 0; k < n; k++) {
      S[0].p.copy(pin);
      for (let i = 1; i < S.length; i++) { const q = S[i]; _a.subVectors(q.p, q.o).multiplyScalar(0.94); q.o.copy(q.p); q.p.add(_a); q.p.y -= this.g * h * h; q.p.x += (w.x * 4 + Math.sin(this.t * 5 + i) * 1.6) * h * h * air; q.p.z += (w.z * 4 + Math.cos(this.t * 4.3 + i * 0.8) * 1.6) * h * h * air; }
      if (out) S[1].p.lerp(out, 0.6);
      for (let i = 1; i < S.length; i++) {
        const q = S[i].p; if (ll) { const u = clamp(_a.subVectors(q, _y).dot(_z) / ll, 0, this.low); _b.copy(_y).addScaledVector(_z, u); _a.subVectors(q, _b); const d = _a.length(); if (d < r && d > 1e-4) { q.addScaledVector(_a, (r - d) / d); S[i].o.addScaledVector(_a, (r - d) / d); } } // never through the back it lies on
        if (world) { const g = world.groundAt(q.x, q.z, q.y + 0.5) + 0.02; if (q.y < g) { q.y = g; S[i].o.lerp(q, 0.5); } }
        _a.subVectors(q, S[i - 1].p); const d = _a.length() || 1e-3; q.copy(S[i - 1].p).addScaledVector(_a, l / d);
      }
    }
    this.pts.forEach((p, i) => { const j = i >> 1; if (i & 1) p.lerpVectors(S[j].p, S[j + 1].p, 0.5); else { p.copy(S[j].p); if (j && j < S.length - 1) p.multiplyScalar(0.5).addScaledVector(S[j - 1].p, 0.25).addScaledVector(S[j + 1].p, 0.25); } }); // rounds the corners off
    const g = this.mesh.geometry.attributes, k = s * this.w * (1 - fade), hair = !!this.dir, W = hair ? (u) => (0.017 + 0.021 * Math.sin(Math.min(1, u * 2.4) * 1.57)) * (1 - u ** 2.4) * k : () => 0.04 * k; tube(g.position.array, g.normal.array, this.pts, this.R, W, hair ? (u) => W(u) * 0.78 : () => 0.004 * k, F2, hair ? 1.1 : 0); g.position.needsUpdate = g.normal.needsUpdate = true;
  }
  free() { if (this.mesh.parent) this.mesh.parent.remove(this.mesh); this.mesh.geometry.dispose(); }
}
const F2 = new V3(0.3, 0, 1).normalize();

export { seg, ik, angDiff, Gfx };
