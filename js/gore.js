// What is inside: the raw faces left by a cut, the materials that hide everything on the wrong side of it, and guts.
import * as THREE from 'three';
import { TAU, clamp, lerp, rand } from './util.js';
import { U, uber, cutDepth, BUMP_GLSL } from './gfx.js';

const V3 = THREE.Vector3, V4 = THREE.Vector4, M4 = THREE.Matrix4, _a = new V3(), _b = new V3(), _c = new V3(), _n = new V3(), _u = new V3(), _m = new M4(), ZERO = new M4().makeScale(0, 0, 0);

// ---------- materials that stop at a plane ----------
// Every cut piece needs planes of its own, so these are pooled: they share one shader and are never thrown away.
const pool = [], OPEN = [0, 0, 0, 1];
export function cutMat(src) {
  let m = pool.pop(); if (!m) { m = uber({ cut: true, rim: 0.9, detail: 3.2, bump: 0.0016, tone: 0.42 }); m.depth = cutDepth(m.u); }
  const s = src.u; for (const k of ['uRimK', 'uBlood', 'uFade', 'uGlow']) m.u[k].value = s[k].value; for (const k of ['uDet', 'uTint']) m.u[k].value.copy(s[k].value); m.u.uFlash.value.set(1, 1, 1, 0); if (s.uWnd) for (let i = 0; i < s.uWnd.value.length; i++) { m.u.uWnd.value[i].copy(s.uWnd.value[i]); m.u.uWndD.value[i].copy(s.uWndD.value[i]); } for (const q of m.u.uCut.value) q.set(...OPEN); return m;
}
export const freeCut = (m) => { pool.push(m); };

// ---------- the raw face of a cut ----------
/* One quad per face, lying exactly in the plane of the cut. The shader is told where in the body each pixel is and
 * works out what a blade would have opened there: cloth, skin, fat, muscle, ribs, lungs, gut, spine, brain. */
export const MEAT = { hips: 2, chest: 1, head: 8, ua: 3, fa: 4, th: 5, sh: 6, neck: 7 };
const FLESH_GLSL = /* glsl */`
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
vec3 cells(vec2 p) { vec2 n = floor(p), f = fract(p), id = n; float a = 8.0, b = 8.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), o = h2(n + g); float d = length(g + o * 0.9 - f); if (d < a) { b = a; a = d; id = n + g; } else if (d < b) b = d; } return vec3(a, b - a, h2(id + 3.1).x); }
float seg1(float y, float a, float b, float ra, float rb) { return mix(ra, rb, clamp((y - a) / (b - a), 0.0, 1.0)); }
float chestR(float y) { return y < 0.06 ? seg1(y, -0.04, 0.06, 0.125, 0.14) : y < 0.2 ? seg1(y, 0.06, 0.2, 0.14, 0.165) : y < 0.29 ? seg1(y, 0.2, 0.29, 0.165, 0.17) : y < 0.345 ? seg1(y, 0.29, 0.345, 0.17, 0.12) : y < 0.375 ? seg1(y, 0.345, 0.375, 0.12, 0.056) : 0.052; }
vec3 fC; float fH, fR;
void bone(float d, float r) { if (d > r) return; float k = d / r; fC = mix(vec3(0.24, 0.02, 0.015), vec3(0.74, 0.62, 0.45), smoothstep(0.4, 0.58, k)); fC *= mix(1.0, 0.55, smoothstep(0.86, 1.0, k)); fH = 0.75 + 0.3 * smoothstep(0.42, 0.6, k); fR = 0.34; }
void vessel(float d, float r) { if (d > r) return; float k = d / r; fC = k > 0.55 ? vec3(0.62, 0.2, 0.16) : vec3(0.05, 0.0, 0.002); fH = k > 0.55 ? 0.7 : -0.4; fR = 0.16; }
void guts(vec2 c, float s, vec4 nz) { vec3 g = cells(c * s + nz.rg * 0.8); float t = sqrt(max(0.0, 1.0 - g.x * g.x * 1.6)); float vn = smoothstep(0.1, 0.0, abs(nz.b - 0.5)); fC = mix(vec3(0.1, 0.004, 0.005), mix(mix(vec3(0.44, 0.1, 0.075), vec3(0.52, 0.2, 0.11), g.z), vec3(0.24, 0.03, 0.05), vn * 0.6), smoothstep(0.02, 0.26, g.y)) * (0.3 + 0.75 * t); fH = t * 2.0; fR = 0.14; }
void flesh(vec3 p, vec2 c, float ty, float k, vec4 nz, vec4 n2) {
  vec2 e; int T = int(ty + 0.5); float q;
  if (T == 1) e = p.xz / (chestR(p.y) * k * vec2(1.12, 0.78)); else if (T == 2) e = p.xz / (k * vec2(0.15, 0.118) * sqrt(max(0.02, 1.0 - pow(max(0.0, -p.y - 0.02) / 0.17, 2.0)))); else if (T == 3) e = p.xz / (0.053 * k); else if (T == 4) e = p.xz / (mix(0.043, 0.03, clamp(-p.y / 0.26, 0.0, 1.0)) * k); else if (T == 5) e = p.xz / (mix(0.086, 0.066, clamp(-p.y / 0.44, 0.0, 1.0)) * k); else if (T == 6) e = p.xz / (mix(0.055, 0.04, clamp(-p.y / 0.42, 0.0, 1.0)) * k); else e = p.xz / (0.051 * k);
  if (T == 8) q = length((p - vec3(0.0, 0.17, 0.0)) / vec3(0.094, 0.116, 0.104)); else q = length(e);
  float qe = q + (nz.r - 0.5) * 0.09; if (qe > 1.0) discard;
  vec3 cl = cells(c * (T == 1 || T == 2 ? 44.0 : 72.0) + nz.gr * 0.7); // bundles of muscle in pale sheaths
  fC = mix(vec3(0.24, 0.006, 0.01), vec3(0.5, 0.03, 0.028), cl.z) * (0.65 + 0.7 * n2.r); fC = mix(fC, vec3(0.58, 0.2, 0.15), smoothstep(0.1, 0.02, cl.y) * 0.55); fH = min(cl.y * 1.6, 0.6); fR = 0.26;
  float fat = smoothstep(0.8, 0.87, qe) * (T == 8 ? 0.0 : 1.0); fC = mix(fC, vec3(0.7, 0.42, 0.18) * (0.6 + 0.6 * n2.g), fat * 0.8); fH = mix(fH, 0.5 + n2.r * 0.4, fat);
  float sg = p.x < 0.0 ? -1.0 : 1.0;
  if (T == 1) {
    float a = atan(e.x, e.y), rib = sin((p.y + 0.035 * cos(a)) * 98.0 + 0.6); if (q > 0.73 && q < 0.86 && p.y > 0.06) { if (rib > 0.0) bone(abs(q - 0.795) * 0.35, 0.026); }
    if (q < 0.735) { if (p.y > 0.12) { fC = vec3(0.11, 0.002, 0.005); fH = -0.6; fR = 0.12; vec2 l = (p.xz - vec2(sg * 0.068, 0.004) * k) / (vec2(0.05, 0.07) * k); float ll = length(l) + (nz.g - 0.5) * 0.25; if (ll < 1.0) { vec3 s = cells(c * 120.0); fC = mix(vec3(0.34, 0.06, 0.06), vec3(0.6, 0.22, 0.2), s.x) * (1.15 - 0.6 * ll * ll); fH = 0.5 + 0.9 * sqrt(1.0 - ll * ll) + s.x * 0.2; fR = 0.3; }
        vec3 h = (p - vec3(-0.018 * k, 0.21, -0.036 * k)) / (0.05 * k); float hl = length(h) + (nz.r - 0.5) * 0.3; if (hl < 1.0) { float v1 = length((h - vec3(-0.3, 0.0, 0.12)) * vec3(1.0, 0.7, 1.7)) + (nz.g - 0.5) * 0.25, v2 = length((h - vec3(0.36, 0.0, -0.1)) * vec3(1.5, 0.8, 1.0)) + (nz.b - 0.5) * 0.25, v = min(v1, v2 + 0.08), w = smoothstep(0.36, 0.5, v); fC = mix(vec3(0.045, 0.0, 0.001), mix(vec3(0.3, 0.012, 0.014), vec3(0.46, 0.22, 0.09), smoothstep(0.82, 0.96, hl)), w); fH = 0.2 + w * (1.4 - 0.5 * hl); fR = 0.13; } }
      else { guts(c, 30.0, nz); if (p.x > 0.0 && p.y > 0.03) { fC = vec3(0.19, 0.016, 0.012) * (0.8 + 0.5 * n2.g); fH = 0.9 + n2.g * 0.15; fR = 0.12; } } }
    bone(length(p.xz - vec2(0.0, 0.074 * k)), 0.025 * k); if (length(p.xz - vec2(0.0, 0.082 * k)) < 0.007 * k) { fC = vec3(0.75, 0.6, 0.35); fH = 0.6; } vessel(length(p.xz - vec2(0.014, 0.04) * k), 0.0125 * k); vessel(length(p.xz - vec2(-0.02, 0.044) * k), 0.009 * k);
  } else if (T == 2) { if (q < 0.77) guts(c, 26.0, nz); bone(length((p.xz - vec2(sg * 0.084, 0.032) * k) * vec2(1.0, 1.5)), 0.026 * k); bone(length(p.xz - vec2(0.0, 0.07 * k)), 0.026 * k); vessel(length(p.xz - vec2(0.012, 0.036) * k), 0.011 * k); }
  else if (T == 3) { bone(length(p.xz), 0.0155 * k); vessel(length(p.xz - vec2(-sg * 0.026, 0.006) * k), 0.0055 * k); }
  else if (T == 4) { bone(length(p.xz - vec2(0.0125, 0.0) * k), 0.0095 * k); bone(length(p.xz + vec2(0.0125, 0.003) * k), 0.0085 * k); vessel(length(p.xz - vec2(0.0, -0.018) * k), 0.0045 * k); }
  else if (T == 5) { bone(length(p.xz), 0.0205 * k); vessel(length(p.xz - vec2(-sg * 0.036, -0.012) * k), 0.008 * k); vessel(length(p.xz - vec2(-sg * 0.027, -0.026) * k), 0.006 * k); }
  else if (T == 6) { bone(length(p.xz - vec2(0.006, -0.008) * k), 0.0165 * k); bone(length(p.xz - vec2(-0.02, 0.012) * k), 0.008 * k); vessel(length(p.xz - vec2(0.01, 0.024) * k), 0.005 * k); }
  else if (T == 7) { bone(length(p.xz - vec2(0.0, 0.017) * k), 0.0165 * k); vessel(length(p.xz - vec2(0.0, -0.021) * k), 0.0125 * k); vessel(length(p.xz - vec2(0.028, -0.006) * k), 0.0066 * k); vessel(length(p.xz - vec2(-0.028, -0.006) * k), 0.0066 * k); }
  else { if (q > 0.8 && q < 0.93) { fC = vec3(0.74, 0.62, 0.45) * (0.7 + 0.5 * n2.r); fH = 0.9; fR = 0.34; } else if (q <= 0.8) { float w = sin(c.x * 150.0 + nz.r * 26.0) * sin(c.y * 130.0 + nz.g * 24.0), f = smoothstep(0.0, 0.5, abs(w)); fC = mix(vec3(0.24, 0.03, 0.03), vec3(0.72, 0.42, 0.36), f) * (0.75 + 0.35 * n2.g); fH = 0.3 + f * 0.9; fR = 0.15; if (abs(p.x) < 0.0035) { fC = vec3(0.12, 0.0, 0.004); fH = 0.0; } if (q > 0.75) fC *= 0.4; } }
  float skin = smoothstep(0.93, 0.965, qe); fC = mix(fC, vec3(0.36, 0.13, 0.08), skin); // the edge of the skin
  float bf = smoothstep(0.36, 0.56, nz.g * 0.6 + n2.g * 0.4), sm = smoothstep(0.35, 0.7, nz.b * 0.7 + n2.b * 0.3); fC = mix(fC * vec3(0.86, 0.62, 0.6), vec3(0.15, 0.001, 0.003), clamp(bf * 0.72 + sm * 0.3, 0.0, 0.86)); fR = mix(fR, 0.08, bf); fH = mix(fH, 0.75, bf * 0.5); // and blood over all of it
}`;
const CAPS = 320, NAMES = ['aL0', 'aLu', 'aLv', 'aC1', 'aC2'];
export const Meat = {
  init(scene) {
    const g = new THREE.PlaneGeometry(1, 1); this.A = {}; for (const n of NAMES) { const a = this.A[n] = new THREE.InstancedBufferAttribute(new Float32Array(CAPS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
    const m = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.8 }); m.onBeforeCompile = (sh) => {
      for (const k of ['uFogCol', 'uFogSun', 'uSunDir', 'uFogP', 'uNoise', 'uSkyMap', 'uSkyP']) sh.uniforms[k] = U[k];
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aL0, aLu, aLv, aC1, aC2; varying vec3 vL, vI; varying vec2 vC; varying vec4 vC1, vC2;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = aL0.xyz + aLu.xyz * position.x + aLv.xyz * position.y; { float ty = floor(aL0.w + 0.001); vI = vec3(ty, aLu.w, (aL0.w - ty) / 0.9); } vC = position.xy * length(aLu.xyz) + aLv.w; vC1 = aC1; vC2 = aC2;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL, vI; varying vec2 vC; varying vec4 vC1, vC2; uniform sampler2D uNoise;\n${BUMP_GLSL}${FLESH_GLSL}`)
        .replace('#include <map_fragment>', 'vec4 nz = texture2D(uNoise, vC * 2.3), n2 = texture2D(uNoise, vC * 9.0); if (dot(vC1.xyz, vL) + vC1.w < 0.0 || dot(vC2.xyz, vL) + vC2.w < 0.0) discard; if (vI.z > 0.002 && nz.r * 0.75 + nz.g * 0.25 < vI.z) discard; flesh(vL, vC, vI.x, vI.y, nz, n2); diffuseColor.rgb = fC;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fR;').replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, fH * 0.0065);'); }; m.customProgramCacheKey = () => 'meat';
    this.mesh = new THREE.InstancedMesh(g, m, CAPS); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; for (let i = 0; i < CAPS; i++) this.mesh.setMatrixAt(i, ZERO); this.mesh.count = 0; this.used = new Array(CAPS).fill(null); this.next = 0; scene.add(this.mesh);
  },
  // l: unit quad -> space of the body part; type and k say what that part is made of
  add(l, type, k) {
    let i = this.used.indexOf(null); if (i < 0) { i = this.next = (this.next + 1) % CAPS; this.used[i].i = -1; } const e = l.elements, c = { i, l: l.clone() }, o = i * 4, { aL0, aLu, aLv, aC1, aC2 } = this.A; this.used[i] = c;
    aL0.array.set([e[12], e[13], e[14], type], o); aLu.array.set([e[0], e[1], e[2], k], o); aLv.array.set([e[4], e[5], e[6], rand(0, 40)], o); aC1.array.set(OPEN, o); aC2.array.set(OPEN, o); this.dirty(); this.mesh.count = Math.max(this.mesh.count, i + 1); return c;
  },
  clip(c, p) { if (c.i < 0) return; c.n = (c.n || 0) + 1; this.A[c.n % 2 ? 'aC1' : 'aC2'].array.set([p.x, p.y, p.z, p.w], c.i * 4); this.dirty(); },
  fade(c, f) { if (c.i >= 0) { const a = this.A.aL0, o = c.i * 4 + 3; a.array[o] = Math.floor(a.array[o] + 0.001) + clamp(f, 0, 1) * 0.9; a.needsUpdate = true; } },
  put(c, w) { if (c.i < 0) return; this.mesh.setMatrixAt(c.i, _m.multiplyMatrices(w, c.l)); this.mesh.instanceMatrix.needsUpdate = true; },
  free(c) { if (c.i < 0) return; this.used[c.i] = null; this.mesh.setMatrixAt(c.i, ZERO); this.mesh.instanceMatrix.needsUpdate = true; c.i = -1; let n = CAPS; while (n > 0 && !this.used[n - 1]) n--; this.mesh.count = n; },
  dirty() { for (const n of NAMES) this.A[n].needsUpdate = true; },
};

// ---------- guts: a rope of loops that spills out and trails between the halves ----------
const RN = 16, RR = 46, RS = 7;
class Rope {
  constructor(scene) {
    const n = RR * RS, g = this.g = new THREE.BufferGeometry(), at = (k, v) => { const a = new THREE.BufferAttribute(new Float32Array(n * 3), 3); if (v) for (let i = 0; i < n; i++) a.setXYZ(i, ...v(Math.floor(i / RS), i % RS)); else a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.P = at('position'); this.N = at('normal');
    at('color', (r) => { const k = 0.5 + 0.5 * Math.sin(r * 1.7), d = 0.5 + 0.5 * Math.sin(r * 0.43 + 1); return [lerp(0.2, 0.46, k), lerp(0.012, 0.13, k * d), lerp(0.012, 0.085, k * d)]; }); at('aRM', () => [0.16, 0, 0]); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); const ix = []; for (let r = 0; r < RR - 1; r++) for (let s = 0; s < RS; s++) { const a = r * RS + s, b = r * RS + ((s + 1) % RS); ix.push(a, b, a + RS, b, b + RS, a + RS); } g.setIndex(ix);
    this.m = new THREE.Mesh(g, ropeM()); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; this.m.visible = false; scene.add(this.m); this.q = Array.from({ length: RN }, () => ({ p: new V3(), o: new V3() })); this.on = false;
  }
  start(a, b, v, len, r) { this.on = true; this.m.visible = true; this.r = r; this.L = len / (RN - 1); this.age = 0; this.still = 0; this.a = a; this.b = b; this.q.forEach((q, i) => { const t = i / (RN - 1); q.p.copy(a.p).lerp(b ? b.p : a.p, t).add(_a.set(rand(-1, 1), rand(-0.3, 0.6), rand(-1, 1)).multiplyScalar(0.07)); q.o.copy(q.p).addScaledVector(v, -0.012 * rand(0.5, 1.3)); }); this.seed = rand(0, 9); }
  stop() { this.on = false; this.m.visible = false; this.a = this.b = null; }
  // a and b: { p } points that follow whatever the ends are still attached to
  step(dt, world) {
    if (!this.on) return; this.age += dt; if (this.still > 0.8) return; const Q = this.q, n = Math.min(3, Math.ceil(dt / 0.011)), h = dt / n; let mv = 0;
    for (let k = 0; k < n; k++) {
      for (const q of Q) { _a.subVectors(q.p, q.o).multiplyScalar(0.985); q.o.copy(q.p); q.p.add(_a); q.p.y -= 17 * h * h; }
      for (let it = 0; it < 7; it++) { if (this.a) Q[0].p.copy(this.a.p); if (this.b) Q[RN - 1].p.copy(this.b.p); for (let i = 1; i < RN; i++) { const a = Q[i - 1].p, b = Q[i].p; _a.subVectors(b, a); const d = _a.length() || 1e-4; if (d < this.L * 0.55 || d > this.L) { _a.multiplyScalar(((d - (d > this.L ? this.L : this.L * 0.55)) / d) * 0.5); a.add(_a); b.sub(_a); } } }
      for (const q of Q) { const g = world.groundAt(q.p.x, q.p.z, q.p.y + 0.4) + this.r * 0.8; if (q.p.y < g) { q.p.y = g; q.o.lerp(q.p, 0.55); q.o.y = q.p.y; } mv = Math.max(mv, q.p.distanceToSquared(q.o)); }
    }
    this.still = mv < 6e-6 ? this.still + dt : 0; this.skin();
  }
  skin() {
    const Q = this.q, P = this.P.array, N = this.N.array; _n.set(0, 1, 0.1);
    for (let r = 0; r < RR; r++) { const u = (r / (RR - 1)) * (RN - 1), i = Math.min(RN - 2, Math.floor(u)), t = u - i, p0 = Q[Math.max(0, i - 1)].p, p1 = Q[i].p, p2 = Q[i + 1].p, p3 = Q[Math.min(RN - 1, i + 2)].p, t2 = t * t, t3 = t2 * t;
      for (const c of ['x', 'y', 'z']) { _a[c] = 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3); _b[c] = 0.5 * (p2[c] - p0[c] + 2 * (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t + 3 * (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t2); }
      _b.normalize(); _n.addScaledVector(_b, -_n.dot(_b)); if (_n.lengthSq() < 1e-5) _n.set(_b.y, -_b.x, 0.01); _n.normalize(); _u.crossVectors(_b, _n); const w = this.r * (r === 0 || r === RR - 1 ? 0.35 : 0.6 + 0.42 * Math.abs(Math.sin(r * 0.95 + this.seed)) + 0.12 * Math.sin(r * 2.9)); for (let s = 0; s < RS; s++) { const a = (s / RS) * TAU, o = (r * RS + s) * 3; _c.copy(_n).multiplyScalar(Math.cos(a)).addScaledVector(_u, Math.sin(a)); N[o] = _c.x; N[o + 1] = _c.y; N[o + 2] = _c.z; P[o] = _a.x + _c.x * w; P[o + 1] = _a.y + _c.y * w; P[o + 2] = _a.z + _c.z * w; } }
    this.P.needsUpdate = this.N.needsUpdate = true;
  }
}
let rm = null; const ropeM = () => rm || (rm = uber({ detail: 11, bump: 0.0022, tone: 0.95, rim: 0.5, env: 0.8 }));
export const Guts = {
  init(scene) { this.l = Array.from({ length: 12 }, () => new Rope(scene)); },
  spill(a, b, v, len = 1.1, r = 0.02) { let o = this.l.find((q) => !q.on); if (!o) { o = this.l.reduce((x, y) => (y.age > x.age ? y : x)); o.stop(); } o.start(a, b, v, len, r); return o; },
  update(dt, world) { for (const r of this.l) r.step(dt, world); },
  clear() { for (const r of this.l) r.stop(); },
};
export { clamp, V4 };
