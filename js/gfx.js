// Renderer, shared materials, sky and the HDR post pipeline. Every texture is generated here at boot.
import * as THREE from 'three';
import { clamp, fbm, hash2, Settings, TAU } from './util.js';

const V3 = THREE.Vector3, C = THREE.Color, PI2 = Math.PI / 2;

// uniforms shared by every material (by reference: set once per frame, seen everywhere)
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new V3(0.3, 0.5, -0.8).normalize() }, // toward the moon / sun
  uSunCol: { value: new C(1, 1, 1) },
  uFogCol: { value: new C(0.1, 0.1, 0.1) }, uFogSun: { value: new C(0.5, 0.5, 0.5) },
  uFogP: { value: new THREE.Vector4(0.02, 0.09, 0, 0.96) }, // density, height falloff, base height, max
  uWind: { value: new V3(0.6, 0, 0.3) }, uGust: { value: 0 },
  uPlayer: { value: new V3() },
  uVMProj: { value: new THREE.Matrix4() },
  uRimCol: { value: new C(1, 1, 1) },
  uNoise: { value: null },
  uSkyMap: { value: null }, uSkyP: { value: new THREE.Vector4(0, 0, 1, 1) }, // how much open sky each square metre of the level can see, and how high its roof is
  uFoes: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 0, 0)) }, // who might be standing behind a paper screen (w: 0 nobody, 1 at ease, up to 2 about to strike)
};

// ---------- atmospheric fog for every built-in material: exponential height fog that glows toward the light ----------
export const FOG_GLSL = /* glsl */`
uniform vec3 uFogCol, uFogSun, uSunDir; uniform vec4 uFogP;
vec4 fogAt(vec3 ray, float camY) {
  float dist = length(ray); vec3 dir = ray / max(dist, 1e-4);
  float k = ray.y * uFogP.y;
  float f = abs(k) > 1e-3 ? (1.0 - exp(-clamp(k, -30.0, 30.0))) / k : 1.0;
  float od = uFogP.x * exp(-clamp((camY - uFogP.z) * uFogP.y, -4.0, 20.0)) * f * dist;
  float amt = min(1.0 - exp(-od), uFogP.w);
  float s = max(dot(dir, uSunDir), 0.0);
  return vec4(mix(uFogCol, uFogSun, 0.35 * pow(s, 3.0) + 0.65 * pow(s, 18.0)), amt);
}`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogRay;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogRay = ((vec4(mvPosition.xyz, 1.0) - viewMatrix[3]) * viewMatrix).xyz - cameraPosition;\n#endif';
// indoors: ambient light is only what finds its way in through the doors, the windows and the holes in the roof
export const SKY_GLSL = /* glsl */`
uniform sampler2D uSkyMap; uniform vec4 uSkyP;
float skyVis(vec3 w) { vec2 s = texture2D(uSkyMap, (w.xz - uSkyP.xy) * uSkyP.zw).rg; return mix(s.r, 1.0, smoothstep(-0.15, 0.25, w.y - s.g)); }`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogRay;\n${FOG_GLSL}\n${SKY_GLSL}\n#endif`;
THREE.ShaderChunk.lights_fragment_end += '\n#ifdef USE_FOG\n{ float sv = skyVis(vFogRay + cameraPosition); reflectedLight.indirectDiffuse *= sv; reflectedLight.indirectSpecular *= sv; }\n#endif';
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n{ vec4 fg = fogAt(vFogRay, cameraPosition.y); gl_FragColor.rgb = mix(gl_FragColor.rgb, fg.rgb, fg.a); }\n#endif';

const shareFog = (sh) => { for (const k of ['uFogCol', 'uFogSun', 'uSunDir', 'uFogP', 'uSkyMap', 'uSkyP']) sh.uniforms[k] = U[k]; };
export const fogUniforms = () => ({ uFogCol: U.uFogCol, uFogSun: U.uFogSun, uSunDir: U.uSunDir, uFogP: U.uFogP });
export const skyUniforms = () => ({ uSkyMap: U.uSkyMap, uSkyP: U.uSkyP });

export const BUMP_GLSL = /* glsl */`
vec3 bumpN(vec3 pos, vec3 N, float h) {
  vec3 dx = dFdx(pos), dy = dFdy(pos); float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
  return normalize(abs(det) * N - sign(det) * (hx * r1 + hy * r2));
}
vec4 tri(sampler2D t, vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z + 1e-4;
  return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
}`;

// ---------- procedural textures ----------
function dataTex(n, fn, aniso = 8) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const v = fn(x, y);
    d[i] = clamp(v[0] * 255, 0, 255); d[i + 1] = clamp(v[1] * 255, 0, 255); d[i + 2] = clamp(v[2] * 255, 0, 255); d[i + 3] = clamp(v[3] * 255, 0, 255);
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
// height field -> rg = normal, b = height, a = variation
function heightTex(n, strength, heightFn, varFn) {
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = heightFn(x / n, y / n);
  const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  return dataTex(n, (x, y) => {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.sqrt(dx * dx + dy * dy + 1);
    return [0.5 - (dx / l) * 0.5, 0.5 - (dy / l) * 0.5, at(x, y), varFn ? varFn(x / n, y / n) : 0.5];
  });
}
// tiling cell noise: returns [distance to nearest, distance to the cell border, cell id]
function cells(u, v, per, jitter = 0.85) {
  const x = u * per, y = v * per, xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 81, d2 = 81, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % per) + per) % per, wy = ((cy % per) + per) % per;
    const px = cx + 0.5 + (hash2(wx, wy) - 0.5) * jitter, py = cy + 0.5 + (hash2(wx + 57, wy + 113) - 0.5) * jitter;
    const d = (px - x) * (px - x) + (py - y) * (py - y);
    if (d < d1) { d2 = d1; d1 = d; id = hash2(wx + 11, wy + 7); } else if (d < d2) d2 = d;
  }
  d1 = Math.sqrt(d1); return [d1, Math.sqrt(d2) - d1, id];
}
export const Tex = {};
export function buildTextures() {
  Tex.noise = dataTex(256, (x, y) => {
    const u = x / 256, v = y / 256;
    return [fbm(u * 16, v * 16, 4, 16), fbm(u * 4 + 9, v * 4, 4, 4), fbm(u * 64, v * 3, 3, 0) * (0.5 + 0.5 * fbm(u * 8, v * 8, 2, 8)), cells(u, v, 16)[0]];
  });
  U.uNoise.value = Tex.noise;
  Tex.dirt = heightTex(512, 5, (u, v) => { // packed earth with pebbles pressed into it
    const c = cells(u, v, 26, 0.95), c2 = cells(u + 0.37, v + 0.21, 58, 0.9);
    const peb = c[2] > 0.8 ? Math.max(0, 0.42 - c[0]) * 1.5 : 0, grit = c2[2] > 0.5 ? Math.max(0, 0.36 - c2[0]) * 0.55 : 0;
    return 0.62 * fbm(u * 8, v * 8, 6, 8) + 0.6 * peb * (0.4 + 0.6 * fbm(u * 6, v * 6, 2, 6)) + grit * 0.5;
  }, (u, v) => fbm(u * 5 + 3, v * 5, 4, 5));
  Tex.rock = heightTex(512, 9, (u, v) => { // cracked, layered stone
    const w = fbm(u * 5, v * 5, 3, 5) * 0.12, c = cells(u + w, v + w * 0.6, 7, 1);
    const r = 1 - Math.abs(fbm(u * 6, v * 6, 5, 6) * 2 - 1);
    return 0.55 * r + 0.25 * Math.min(1, c[1] * 5) + 0.2 * fbm(u * 32, v * 32, 3, 32);
  }, (u, v) => fbm(u * 3, v * 3 + 5, 4, 3));
  Tex.flag = heightTex(512, 7, (u, v) => { // flagstones
    const w = (fbm(u * 6, v * 6, 2, 6) - 0.5) * 0.02, c = cells(u + w, v - w, 7, 0.62);
    return Math.min(1, c[1] * 7) * (0.62 + 0.12 * c[2]) + 0.14 * fbm(u * 24, v * 24, 4, 24);
  }, (u, v) => cells(u, v, 7, 0.62)[2] * 0.7 + 0.3 * fbm(u * 6, v * 6, 3, 6));
  Tex.leaf = {};
  for (const k of ['pine', 'maple', 'sakura', 'bamboo']) Tex.leaf[k] = leafTex(k);
  Tex.soft = softTex(); Tex.smoke = smokeTex(); Tex.blood = bloodTex(); Tex.gout = goutTex(); Tex.petal = petalTex();
}
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// leaf clusters painted on a card; colour comes from the material so one card serves every palette
function leafTex(kind) {
  return canvasTex(256, 256, (g, w) => {
    const R = (() => { let s = 7 + kind.length * 31; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    g.translate(w / 2, w / 2);
    if (kind === 'pine') {
      for (let k = 0; k < 11; k++) {
        const a = R() * TAU, r = R() * 58, cx = Math.cos(a) * r, cy = Math.sin(a) * r;
        for (let i = 0; i < 46; i++) {
          const b = R() * TAU, l = 26 + R() * 34, v = 120 + R() * 135;
          g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.8 + R() * 1.4; g.lineCap = 'round';
          g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(b) * l, cy + Math.sin(b) * l); g.stroke();
        }
      }
    } else {
      const n = kind === 'bamboo' ? 30 : kind === 'sakura' ? 95 : 70;
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, r = Math.sqrt(R()) * 100, v = 135 + R() * 120;
        g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(kind === 'bamboo' ? Math.PI / 2 + (R() - 0.5) * 1.5 : R() * TAU);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath();
        if (kind === 'bamboo') { const l = 30 + R() * 22; g.moveTo(-l, 0); g.quadraticCurveTo(0, -7, l, 0); g.quadraticCurveTo(0, 7, -l, 0); }
        else if (kind === 'maple') {
          for (let k = 0; k < 10; k++) { const b = (k / 10) * TAU, l = k % 2 ? 5 : 17; g.lineTo(Math.cos(b) * l, Math.sin(b) * l); }
        } else for (let k = 0; k < 5; k++) { const b = (k / 5) * TAU; g.moveTo(0, 0); g.ellipse(Math.cos(b) * 6, Math.sin(b) * 6, 6.5, 4.6, b, 0, TAU); }
        g.closePath(); g.fill();
        g.restore();
      }
    }
  }, false);
}
const softTex = () => canvasTex(64, 64, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.65)'); r.addColorStop(0.6, 'rgba(255,255,255,0.14)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, w);
}, false);
const smokeTex = () => canvasTex(128, 128, (g, w) => {
  const im = g.createImageData(w, w);
  for (let y = 0, i = 0; y < w; y++) for (let x = 0; x < w; x++, i += 4) {
    const dx = (x / w) * 2 - 1, dy = (y / w) * 2 - 1, d = Math.hypot(dx, dy);
    const n = fbm((x / w) * 5 + 3, (y / w) * 5, 5), a = clamp((1 - d) * 1.5, 0, 1) * clamp((n - 0.28) * 2.2, 0, 1);
    const v = 170 + n * 85;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = a * 255;
  }
  g.putImageData(im, 0, 0);
}, false);
/* Blood atlas, four by four: 0-2 pools, 3-6 bursts, 7-8 runs (for walls), 9-10 cast off a blade, 11 a smear,
 * 12-13 left and right sandal, 14 a hand, 15 fine mist */
const bloodTex = () => canvasTex(1024, 1024, (g) => {
  let s = 99; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.fillStyle = '#fff'; const el = (x, y, a, b, rot = 0) => { g.beginPath(); g.ellipse(x, y, a, b, rot, 0, TAU); g.fill(); };
  const blob = (x, y, r, k = 0.3) => { g.beginPath(); const n = 22, o = R() * 9; for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, q = r * (1 - k * 0.5 + k * (0.5 + 0.5 * Math.sin(a * 3 + o)) * (0.6 + 0.4 * Math.sin(a * 7 + o * 2))); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
  // a droplet that struck at a slant: a body with a tail pointing the way it flew
  const tear = (x, y, a, r, l) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(-r * 0.4, -r, r * 0.5, -r * 0.7); g.quadraticCurveTo(l * 0.5, -r * 0.18, l, 0); g.quadraticCurveTo(l * 0.5, r * 0.18, r * 0.5, r * 0.7); g.quadraticCurveTo(-r * 0.4, r, -r, 0); g.fill(); g.restore(); };
  for (let q = 0; q < 16; q++) {
    const X = (q % 4) * 256, Y = (q >> 2) * 256, ox = X + 128, oy = Y + 128; g.save(); g.beginPath(); g.rect(X + 3, Y + 3, 250, 250); g.clip();
    if (q < 3) { for (let i = 0; i < 22; i++) { const a = R() * TAU, r = R() * 58; blob(ox + Math.cos(a) * r, oy + Math.sin(a) * r, 24 + R() * 26, 0.22); } for (let i = 0; i < 18; i++) { const a = R() * TAU, r = 88 + R() * 32; tear(ox + Math.cos(a) * r, oy + Math.sin(a) * r, a, 2 + R() * 6, 5 + R() * 12); } }
    else if (q < 7) { const n = q === 3 ? 150 : 110, dir = q > 4; for (let i = 0; i < 9; i++) blob(ox + (R() - 0.5) * 30, oy + (R() - 0.5) * 30, 12 + R() * 16, 0.5); for (let i = 0; i < n; i++) { const a = dir ? (R() - 0.5) * 1.9 + (R() < 0.2 ? R() * 6 : 0) : R() * TAU, r = 14 + Math.pow(R(), 0.65) * 106, z = (1 - r / 135) * 13 * R() + 1.3; tear(ox - (dir ? 45 : 0) + Math.cos(a) * r * (dir ? 1.25 : 1), oy + Math.sin(a) * r, a, z, z * (1.5 + R() * 5)); } }
    else if (q < 9) { for (let i = 0; i < 9; i++) blob(ox + (R() - 0.5) * 120, Y + 30 + R() * 38, 9 + R() * 17, 0.5); for (let i = 0; i < 15; i++) { const x = ox + (R() - 0.5) * 170, y = Y + 22 + R() * 50, l = 30 + Math.pow(R(), 1.6) * 150, w = 1.6 + R() * 4.5; g.beginPath(); g.moveTo(x - w * 0.8, y); g.quadraticCurveTo(x - w * 0.45, y + l * 0.6, x - w * 0.7, y + l); g.lineTo(x + w * 0.7, y + l); g.quadraticCurveTo(x + w * 0.45, y + l * 0.6, x + w * 0.8, y); g.fill(); el(x, y + l, w * 1.05, w * 1.7); } }
    else if (q < 11) { for (let i = 0; i < 80; i++) { const t = R(), x = X + 10 + t * 232, y = oy + Math.sin(t * 2.4 + q) * 16 + (R() - 0.5) * (8 + 30 * t), z = (1.1 - t) * 7 * R() + 1.4; tear(x, y, (R() - 0.5) * 0.5, z, z * (2 + R() * 4)); } }
    else if (q === 11) { g.globalAlpha = 0.5; for (let i = 0; i < 70; i++) { const y = oy + (R() - 0.5) * 120, x = X + 12 + R() * 60, l = 60 + R() * 170; g.fillRect(x, y, l, 0.8 + R() * 3.4); } g.globalAlpha = 1; for (let i = 0; i < 6; i++) blob(X + 50 + R() * 50, oy + (R() - 0.5) * 80, 10 + R() * 18, 0.5); }
    else if (q < 14) { const e = q === 12 ? -1 : 1; g.globalAlpha = 0.9; el(ox + e * 4, Y + 92, 40, 66); el(ox - e * 3, Y + 192, 31, 40); g.fillRect(ox - 27, Y + 118, 52, 62); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 15; i++) { g.globalAlpha = 0.45; g.fillRect(X + 60, Y + 26 + i * 14, 140, 4); } for (let i = 0; i < 60; i++) { g.globalAlpha = 0.6; blob(ox + (R() - 0.5) * 110, Y + 20 + R() * 220, 2 + R() * 9, 0.6); } }
    else if (q === 14) { blob(ox, Y + 172, 42, 0.2); for (let i = 0; i < 4; i++) { const a = -PI2 + (i - 1.5) * 0.27; g.save(); g.translate(ox + (i - 1.5) * 21, Y + 134); g.rotate(a + PI2); el(0, -34, 10, 40); g.restore(); } g.save(); g.translate(ox - 50, Y + 168); g.rotate(-0.9); el(0, -14, 10, 30); g.restore(); for (let i = 0; i < 5; i++) { const x = ox - 40 + R() * 80; g.fillRect(x, Y + 190, 2 + R() * 3, 20 + R() * 36); } g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 26; i++) { g.globalAlpha = 0.5; blob(ox + (R() - 0.5) * 110, Y + 60 + R() * 160, 2 + R() * 7, 0.6); } }
    else for (let i = 0; i < 190; i++) { const a = R() * TAU, r = Math.sqrt(R()) * 116; el(ox + Math.cos(a) * r, oy + Math.sin(a) * r, 0.8 + R() * R() * 5, 0.8 + R() * R() * 5); }
    g.restore();
  }
}, false);
// gouts of blood caught in the air: two by two, thrown upwards from the bottom of each cell; eaten away as they age
const goutTex = () => canvasTex(512, 512, (g, w) => {
  let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, im = g.createImageData(w, w), D = im.data, H = new Float32Array(w * w), add = (x, y, r, v) => { for (let j = Math.max(0, Math.floor(y - r)); j < Math.min(w, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i < Math.min(w, x + r); i++) { const d = ((i - x) ** 2 + (j - y) ** 2) / (r * r); if (d < 1) H[j * w + i] += v * (1 - d) * (1 - d); } };
  for (let q = 0; q < 4; q++) { const X = (q % 2) * 256, Y = (q >> 1) * 256, cl = (x, y, r, v) => { if (x - r > X + 2 && x + r < X + 254 && y - r > Y + 2 && y + r < Y + 254) add(x, y, r, v); };
    for (let k = 0; k < 15; k++) { const a = -PI2 + (R() - 0.5) * (q % 2 ? 1.0 : 1.7), l = 110 + R() * 120, b = (R() - 0.5) * 0.9, r0 = 9 + R() * 13; for (let i = 0; i < 46; i++) { const t = i / 45, an = a + b * t * t, ww = r0 * (1 - t * 0.8) * (0.65 + 0.5 * Math.abs(Math.sin(t * 13 + k))) + 2; cl(X + 128 + Math.cos(an) * l * t, Y + 244 + Math.sin(an) * l * t * 0.98 - 6, ww, 0.55 * (1 - t * 0.45)); } }
    for (let k = 0; k < 90; k++) { const a = -PI2 + (R() - 0.5) * 1.9, l = 60 + R() * 175; cl(X + 128 + Math.cos(a) * l, Y + 244 + Math.sin(a) * l, 2 + R() * R() * 9, 0.8); } }
  for (let y = 0, i = 0; y < w; y++) for (let x = 0; x < w; x++, i += 4) { const h = clamp(H[y * w + x] * 0.62, 0, 1) * (0.62 + 0.38 * fbm(x / 13, y / 21, 3)); D[i] = D[i + 1] = D[i + 2] = 255 * h; D[i + 3] = 255 * h; } g.putImageData(im, 0, 0);
}, false);
const petalTex = () => canvasTex(64, 64, (g) => {
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(32, 60); g.bezierCurveTo(4, 40, 8, 8, 27, 6); g.lineTo(32, 13); g.lineTo(37, 6); g.bezierCurveTo(56, 8, 60, 40, 32, 60); g.fill();
}, false);

// ---------- materials ----------
// The one material nearly everything solid uses. Geometry carries colour plus aRM = (roughness, metalness, glow).
// o: vm (first-person view model), detail (noise scale), bump, rim, wind
export const WOUNDS = 7;
/* Blood on a surface: x = how soaked, y = how deep inside an open gash. Bodies carry a short list of wounds in the
 * space of the part they were cut into, so a slash stays where the blade went and runs down from there. */
const GORE_GLSL = /* glsl */`
#ifdef BLOODY
uniform float uBlood;
#ifdef CUT
uniform vec4 uCut[3];
#endif
#ifdef FLESH
varying float vPart; uniform vec4 uWnd[${WOUNDS}], uWndD[${WOUNDS}];
#endif
vec2 gore(vec3 lp, vec4 nz) {
  float wet = 0.0, gash = 0.0, near = 0.0;
  #ifdef FLESH
    for (int i = 0; i < ${WOUNDS}; i++) {
      vec4 w = uWnd[i]; if (abs(w.w - vPart) > 0.4) continue;
      vec4 d = uWndD[i]; vec3 q = lp - w.xyz, nr = normalize(vec3(w.x, 0.0, w.z) + 1e-5); q -= nr * clamp(dot(q, nr), -0.07, 0.07); float al = dot(q, d.xyz), r = length(q - d.xyz * al), t = clamp(abs(al) / d.w, 0.0, 1.0), open = d.w * 0.15 * sqrt(1.0 - t * t);
      if (d.w > 0.02) gash = max(gash, smoothstep(open, open * 0.15, r + (nz.r - 0.5) * 0.014) * step(t, 0.995));
      vec3 s = q - d.xyz * clamp(al, -d.w, d.w); near = max(near, 1.0 - smoothstep(0.03, 0.24, length(s))); float run = texture2D(uNoise, vec2((lp.x + lp.z) * 2.6 + w.y * 3.0, w.x * 5.0 + 0.37)).r; s.y += clamp(-s.y, 0.0, 0.34) * 0.96 * smoothstep(0.47, 0.6, run); // it runs down, in separate trickles
      wet = max(wet, 1.0 - smoothstep(0.012, 0.045, length(s) - (nz.g - 0.5) * 0.09 - d.w * 0.08));
    }
    float th = nz.r * 0.62 + nz.g * 0.38; float sk = uBlood * mix(0.22, 0.8, near) * 0.62; /* it soaks in around the wounds; the rest of the body only gets flecks */ wet = max(wet, smoothstep(0.8 - sk, 0.86 - sk, 1.0 - th) * step(0.01, uBlood));
  #else
    float th = nz.r * 0.55 + nz.g * 0.3 + 0.15 * sin(lp.y * 60.0 + nz.g * 20.0); wet = smoothstep(0.02, 0.12, uBlood * 0.95 - th * 0.72) * step(0.01, uBlood);
  #endif
  return vec2(wet, gash);
}
#endif`;
export function uber(o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: o.side || THREE.FrontSide, envMapIntensity: o.env === undefined ? 1 : o.env });
  m.u = { uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uRimK: { value: o.rim || 0 }, uGlow: { value: 1 }, uFade: { value: 0 }, uDet: { value: new THREE.Vector3(o.detail || 0.9, o.bump === undefined ? 0.004 : o.bump, o.tone === undefined ? 0.5 : o.tone) }, uTint: { value: new C(1, 1, 1) }, uSnow: { value: o.snow || 0 }, uBlood: { value: 0 }, uGrain: { value: o.grain || 0 } };
  if (o.flesh || o.cut) { m.u.uWnd = { value: Array.from({ length: WOUNDS }, () => new THREE.Vector4(0, 0, 0, -9)) }; m.u.uWndD = { value: Array.from({ length: WOUNDS }, () => new THREE.Vector4(1, 0, 0, 0.1)) }; }
  if (o.cut) m.u.uCut = { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 1)) };
  m.defines = { STANDARD: '' };
  if (o.vm) m.defines.VIEWMODEL = '';
  if (o.wind) m.defines.CLOTH = '';
  if (o.flesh || o.cut) m.defines.FLESH = '';
  if (o.cut) { m.defines.CUT = ''; m.side = THREE.DoubleSide; }
  if (o.vm || o.flesh || o.cut) m.defines.BLOODY = '';
  m.onBeforeCompile = (sh) => {
    shareFog(sh);
    Object.assign(sh.uniforms, m.u, { uNoise: U.uNoise, uRimCol: U.uRimCol, uVMProj: U.uVMProj, uTime: U.uTime, uWind: U.uWind });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRM; varying vec3 vRM; varying vec3 vOP; varying vec3 vON; varying vec3 vWN; uniform vec3 uDet; uniform mat4 uVMProj; uniform float uTime; uniform vec3 uWind;\n#ifdef FLESH\nattribute float aPart; varying float vPart;\n#endif')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef FLESH
          vPart = aPart;
        #endif
        vRM = aRM; vOP = position * uDet.x; vON = normal;
        #ifdef CLOTH
          { vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz; float k = uv.y;
            transformed.z += sin(uTime * 3.1 + position.y * 2.6 + wp0.x) * 0.16 * k + sin(uTime * 7.3 + position.y * 5.0) * 0.05 * k;
            transformed.x += sin(uTime * 2.3 + position.y * 1.7) * 0.05 * k; }
        #endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef VIEWMODEL
          gl_Position = uVMProj * mvPosition; gl_Position.z = gl_Position.z * 0.02 - 0.97 * gl_Position.w;
        #endif`)
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvWN = (vec4(transformedNormal, 0.0) * viewMatrix).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRM; varying vec3 vOP; varying vec3 vON; varying vec3 vWN; uniform sampler2D uNoise; uniform vec4 uFlash; uniform float uRimK, uGlow, uFade, uSnow, uTime, uGrain; uniform vec3 uDet, uRimCol, uTint;\n${BUMP_GLSL}${GORE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 nz = tri(uNoise, vOP, vON);
        if (uFade > 0.0 && nz.r * 0.75 + nz.g * 0.25 < uFade) discard;
        diffuseColor.rgb *= uTint * mix(1.0, 0.45 + nz.r * 0.75 + nz.g * 0.35, uDet.z);
        if (uGrain > 0.0) { vec4 gr = tri(uNoise, vOP * 0.55, vON); diffuseColor.rgb *= mix(1.0, 0.45 + 1.15 * smoothstep(0.12, 0.6, gr.b), uGrain * (1.0 - vRM.y) * step(0.0, vRM.x)); } /* a negative roughness means: not wood */
        float snowK = uSnow * smoothstep(0.45, 0.8, vWN.y + (nz.g - 0.5) * 0.6);
        #ifdef USE_FOG
        if (uSnow > 0.0) snowK *= smoothstep(0.6, 0.95, skyVis(vFogRay + cameraPosition));
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.84, 0.95), snowK);
        #ifdef BLOODY
          vec2 bl = gore(vOP / uDet.x, nz); float cutK = 0.0;
          #ifdef CUT
            float cd = 1e3; for (int i = 0; i < 3; i++) cd = min(cd, dot(uCut[i].xyz, vOP / uDet.x) + uCut[i].w);
            if (cd + (nz.r - 0.5) * 0.007 < 0.0) discard;
            bl.x = max(bl.x, smoothstep(0.1, 0.0, cd - (nz.r - 0.42) * 0.14)); if (!gl_FrontFacing) { bl.x = 1.0; diffuseColor.rgb = vec3(0.03, 0.002, 0.002); }
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * vec3(0.35, 0.04, 0.05), vec3(0.17, 0.002, 0.006), 0.72) * (0.75 + 0.5 * nz.g), bl.x * 0.95);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.42, 0.022, 0.02), vec3(0.05, 0.0, 0.002), smoothstep(0.35, 0.95, bl.y)), step(0.02, bl.y));
        #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(abs(vRM.x) + (nz.r - 0.5) * 0.35 * (1.0 - 0.6 * vRM.y) + snowK * 0.3, 0.06, 1.0);\n#ifdef BLOODY\nroughnessFactor = mix(roughnessFactor, 0.16 + nz.r * 0.16, max(bl.x, step(0.02, bl.y)));\n#endif')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y * (1.0 - snowK);\n#ifdef BLOODY\nmetalnessFactor *= 1.0 - max(bl.x, step(0.02, bl.y));\n#endif')
      .replace('#include <normal_fragment_maps>', 'normal = bumpN(-vViewPosition, normal, (nz.r * 0.7 + nz.a * 0.3) * uDet.y\n#ifdef BLOODY\n - smoothstep(0.0, 0.8, bl.y) * 0.009\n#endif\n);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vRM.z * uGlow;\n#ifdef CUT\nif (!gl_FrontFacing) totalEmissiveRadiance = vec3(0.0);\n#endif')
      .replace('#include <opaque_fragment>', `
        { float nv = saturate(dot(normal, normalize(vViewPosition)));
          float fr = pow(1.0 - nv, 3.0) * (0.55 + 0.45 * vWN.y);

#ifdef CUT
if (!gl_FrontFacing) fr = 0.0;
#endif
outgoingLight += uRimCol * fr * uRimK * (0.35 + diffuseColor.rgb);
          if (uFlash.a < 0.0) outgoingLight += uFlash.rgb * -uFlash.a * 2.2 * pow(1.0 - nv, 2.5); /* below zero: only the outline glows */ else outgoingLight = mix(outgoingLight, uFlash.rgb * (0.7 + 1.6 * (1.0 - nv)), uFlash.a);
          if (uFade > 0.0) outgoingLight += uFlash.rgb * 5.0 * smoothstep(0.08, 0.0, nz.r * 0.75 + nz.g * 0.25 - uFade); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'uber' + (o.vm ? 'v' : '') + (o.wind ? 'w' : '') + (o.cut ? 'c' : o.flesh ? 'f' : '');
  return m;
}

export function cutDepth(u) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.onBeforeCompile = (sh) => { sh.uniforms.uCut = u.uCut; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP; uniform vec4 uCut[3];').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfor (int i = 0; i < 3; i++) if (dot(uCut[i].xyz, vLP) + uCut[i].w < 0.0) discard;'); }; m.customProgramCacheKey = () => 'cutdepth'; return m;
}

// terrain: grass / path / rock / snow blended by slope and a painted mask (color attribute r = path, g = scorch, b = shade)
export function terrainMaterial(t) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.6 });
  const col = (h) => ({ value: new C(h) });
  const u = { uGrassC: col(t.ground), uDirtC: col(t.path), uRockC: col(t.rock), uSnowK: { value: t.snow || 0 }, uWet: { value: t.wet || 0 }, tDirt: { value: t.pave ? Tex.flag : Tex.dirt }, tRock: { value: Tex.rock }, uPave: { value: t.pave ? 1 : 0 }, uEmber: { value: t.ember || 0 } };
  m.onBeforeCompile = (sh) => {
    shareFog(sh);
    Object.assign(sh.uniforms, u, { uNoise: U.uNoise, uTime: U.uTime });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aMask; varying vec3 vMask; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = aMask; vWP = position; vWN = normal;\n#ifdef USE_INSTANCING\nvWP = (instanceMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(instanceMatrix) * normal);\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMask; varying vec3 vWP; varying vec3 vWN; uniform sampler2D uNoise, tDirt, tRock; uniform vec3 uGrassC, uDirtC, uRockC; uniform float uSnowK, uWet, uPave, uEmber, uTime;\n${BUMP_GLSL}`)
      .replace('#include <color_fragment>', `
        vec3 gn = normalize(vWN);
        vec4 n0 = texture2D(uNoise, vWP.xz * 0.045), n1 = texture2D(uNoise, vWP.xz * 0.21), n2 = texture2D(uNoise, vWP.zx * 0.9);
        float pathK = smoothstep(0.32, 0.62, vMask.r + (n1.r - 0.5) * 0.55 + (n2.r - 0.5) * 0.25);
        vec4 dt = texture2D(tDirt, vWP.xz * (uPave > 0.5 ? 0.16 : 0.3));
        vec4 rk = tri(tRock, vWP * 0.13, gn), rk2 = tri(tRock, vWP * 0.41, gn);
        float rockK = smoothstep(0.80, 0.62, gn.y + (n1.g - 0.5) * 0.25);
        vec3 grassA = uGrassC * (0.42 + 0.75 * n1.r + 0.5 * n0.g);
        vec3 dirtA = uDirtC * (0.35 + 0.95 * dt.b) * (0.72 + 0.56 * dt.a);
        vec3 rockA = uRockC * (0.25 + 1.0 * rk.b * (0.55 + 0.7 * rk2.b)) * (0.7 + 0.6 * rk.a);
        vec3 alb = mix(mix(grassA, dirtA, pathK), rockA, rockK);
        float snowK = uSnowK * smoothstep(0.62, 0.85, gn.y + (n1.r - 0.5) * 0.3) * (1.0 - 0.5 * pathK * smoothstep(0.35, 0.65, dt.b + (n1.g - 0.5) * 0.8)); if (uSnowK > 0.0) snowK *= smoothstep(0.55, 0.9, skyVis(vWP));
        alb = mix(alb, vec3(0.74, 0.81, 0.93) * (0.85 + 0.2 * n2.r), snowK);
        alb *= mix(1.0, 0.16, vMask.g * smoothstep(0.25, 0.7, n1.g + 0.25)) * (1.0 - 0.45 * vMask.b);
        float puddle = uWet * smoothstep(0.52, 0.40, n0.r + (n1.g - 0.5) * 0.35) * (1.0 - rockK) * smoothstep(0.96, 0.995, gn.y);
        alb *= 1.0 - 0.45 * uWet - 0.35 * puddle;
        diffuseColor.rgb = alb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.95, 0.42, uWet * 0.75), 0.05, puddle) - snowK * 0.25;')
      .replace('#include <normal_fragment_maps>', `
        { vec2 dn = (dt.rg * 2.0 - 1.0) * (uPave > 0.5 ? 0.9 : 1.1) * pathK + (n2.rg - 0.5) * 0.5 * (1.0 - pathK);
          vec3 wn = normalize(gn + vec3(dn.x, 0.0, dn.y) * (1.0 - rockK) * (1.0 - puddle) * (1.0 - snowK * 0.7));
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
          normal = bumpN(-vViewPosition, normal, (rk.b * 0.42 + rk2.b * 0.12) * rockK * (1.0 - snowK * 0.6));
          // ground that faces away from the light must not catch it through a bump
          vec3 sv = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz); float bl = max(dot(normal, sv), 0.0); normal = normalize(normal - sv * bl * (1.0 - smoothstep(-0.02, 0.22, dot(gn, uSunDir)))); }`)
      .replace('#include <emissivemap_fragment>', `
        if (uEmber > 0.0) { float cr = smoothstep(0.52, 0.30, rk.b) * smoothstep(0.42, 0.62, n0.g) + vMask.g * smoothstep(0.62, 0.8, n2.r) * 0.6;
          totalEmissiveRadiance += vec3(3.4, 0.62, 0.08) * cr * uEmber * (0.6 + 0.4 * sin(uTime * 1.4 + n1.r * 20.0)); }`);
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}

// leaves on cards: soft spherical normals, wind sway and light glowing through them
export function foliageMaterial(kind, color, o = {}) {
  const map = Tex.leaf[kind];
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, color });
  m.onBeforeCompile = (sh) => {
    shareFog(sh);
    Object.assign(sh.uniforms, { uTime: U.uTime, uWind: U.uWind, uGust: U.uGust, uSunCol: U.uSunCol, uThru: { value: o.thru === undefined ? 0.5 : o.thru }, uSnow: { value: o.snow || 0 } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uGust; uniform vec3 uWind; varying float vShade; varying vec3 vWN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; float k = clamp(position.y * 0.09, 0.0, 1.0);
          float s = sin(uTime * 1.3 + wp.x * 0.35 + wp.z * 0.28) * 0.5 + sin(uTime * 2.9 + wp.x * 1.1 + wp.y) * 0.18;
          transformed.xz += (uWind.xz * (0.25 + s * 0.35) * (1.0 + uGust * 2.5)) * k * 0.55;
          transformed.y += sin(uTime * 4.0 + wp.x * 3.0 + wp.z * 2.0) * 0.025; }
        vShade = color.r;`)
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvWN = (vec4(transformedNormal, 0.0) * viewMatrix).xyz;')
      .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\n#ifndef USE_COLOR\nattribute vec3 color;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShade; varying vec3 vWN; uniform vec3 uSunCol; uniform float uThru, uSnow;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <opaque_fragment>', `
        outgoingLight *= vShade;
        outgoingLight = mix(outgoingLight, outgoingLight * 0.3 + vec3(0.32, 0.38, 0.5) * (0.35 + uSunCol * 0.2) * vShade, uSnow * smoothstep(0.3, 0.8, vWN.y));
        outgoingLight += diffuseColor.rgb * uSunCol * uThru * vShade * pow(max(dot(normalize(vFogRay), uSunDir), 0.0), 3.0);
        #include <opaque_fragment>`)
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.a = 1.0;').replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.a = 0.4;');
  };
  m.customProgramCacheKey = () => 'foliage';
  return m;
}

export function grassMaterial(root, tip) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    shareFog(sh);
    Object.assign(sh.uniforms, { uTime: U.uTime, uWind: U.uWind, uGust: U.uGust, uPlayer: U.uPlayer, uSunCol: U.uSunCol, uNoise: U.uNoise, uRoot: { value: new C(root) }, uTip: { value: new C(tip) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uGust; uniform vec3 uWind, uPlayer; uniform sampler2D uNoise; varying float vH; varying float vTint;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(normal.x * 0.35, 1.0, normal.z * 0.35));')
      .replace('#include <begin_vertex>', `
        vec3 transformed = position; vH = uv.y;
        { vec3 ip = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
          vTint = texture2D(uNoise, ip.xz * 0.05).r;
          float d = distance(ip.xz, cameraPosition.xz), keep = 1.0 - smoothstep(30.0, 44.0, d);
          transformed *= keep;
          float g = texture2D(uNoise, ip.xz * 0.018 - uWind.xz * uTime * 0.035).g;
          float bend = (0.18 + g * 0.75 + uGust * 0.8 + sin(uTime * 3.0 + ip.x * 2.0 + ip.z) * 0.07) * uv.y * uv.y;
          vec3 dir = inverse(mat3(instanceMatrix)) * vec3(uWind.x, 0.0, uWind.z);
          transformed.xz += normalize(dir.xz + 1e-4) * bend * 0.5; transformed.y -= bend * 0.16;
          vec2 pp = ip.xz - uPlayer.xz; float pd = length(pp);
          vec3 push = inverse(mat3(instanceMatrix)) * vec3(pp.x, 0.0, pp.y);
          transformed.xz += normalize(push.xz + 1e-4) * smoothstep(1.1, 0.1, pd) * 0.45 * uv.y; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH; varying float vTint; uniform vec3 uRoot, uTip, uSunCol;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(uRoot, uTip, vH) * (0.6 + 0.9 * vTint);')
      .replace('#include <opaque_fragment>', `
        outgoingLight *= 0.62 + 0.38 * vH;
        outgoingLight += diffuseColor.rgb * uSunCol * vH * 0.55 * pow(max(dot(normalize(vFogRay), uSunDir), 0.0), 4.0);
        #include <opaque_fragment>\ngl_FragColor.a = 0.15;`);
  };
  m.customProgramCacheKey = () => 'grass';
  return m;
}

// ---------- sky: gradient, moon, stars, drifting cloud and layered mountain ridges ----------
export function makeSky() {
  const u = {
    uNoise: U.uNoise, uTime: U.uTime, uSunDir: U.uSunDir, uFogCol: U.uFogCol, uFogSun: U.uFogSun,
    uFoil: { value: 0 }, uTop: { value: new C() }, uMid: { value: new C() }, uBot: { value: new C() }, uMoon: { value: new C() }, uFar: { value: new C() }, uNear: { value: new C() }, uRim: { value: new C() },
    uP: { value: new THREE.Vector4(0.8, 0.5, 0.05, 1) }, // stars, cloud cover, moon size, mountain height
    uFlashK: { value: 0 }, uEnv: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: u,
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`
      varying vec3 vD; uniform sampler2D uNoise; uniform float uTime, uFlashK, uEnv; uniform vec3 uSunDir, uFogCol, uFogSun, uTop, uMid, uBot, uMoon, uFar, uNear, uRim; uniform vec4 uP; uniform float uFoil;
      vec4 nzs(vec2 u) { u = u * 256.0 + 0.5; vec2 i = floor(u), f = fract(u); f = f * f * (3.0 - 2.0 * f); return texture2D(uNoise, (i + f - 0.5) / 256.0); }
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main() {
        vec3 d = normalize(vD); float y = d.y;
        vec3 col = mix(uBot, uMid, smoothstep(-0.02, 0.24, y)); col = mix(col, uTop, smoothstep(0.16, 0.72, y));
        float s = dot(d, uSunDir), r = acos(clamp(s, -1.0, 1.0));
        // stars
        if (y > 0.02 && uP.x > 0.0) {
          vec3 a = abs(d); vec2 q = a.y > max(a.x, a.z) ? d.xz / a.y : a.x > a.z ? d.zy / a.x : d.xy / a.z;
          for (int i = 0; i < 2; i++) { vec2 g = q * (i == 0 ? 90.0 : 170.0), id = floor(g); float h = h21(id + float(i) * 17.0);
            vec2 o = fract(g) - 0.5 - (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.7;
            float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h * 4.0) + h * 40.0);
            col += vec3(0.85, 0.92, 1.0) * step(0.90, h) * smoothstep(0.10, 0.0, length(o)) * tw * uP.x * smoothstep(0.02, 0.35, y) * (i == 0 ? 1.6 : 0.8); }
        }
        // moon with maria, plus wide glow
        float disc = smoothstep(uP.z, uP.z * 0.965, r);
        vec3 up = abs(uSunDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), sx = normalize(cross(up, uSunDir)), sy = cross(uSunDir, sx);
        vec2 mq = vec2(dot(d, sx), dot(d, sy)) / uP.z;
        float maria = texture2D(uNoise, mq * 0.16 + 0.3).g * 0.75 + texture2D(uNoise, mq * 0.35).r * 0.35;
        float limb = sqrt(max(0.0, 1.0 - dot(mq, mq) * 0.8));
        vec3 moon = uMoon * (1.05 + 2.1 * smoothstep(0.32, 0.72, maria)) * (0.55 + 0.45 * limb);
        col += uFogSun * (0.5 * exp(-r * 5.5) + 0.55 * exp(-r * 20.0));
        // clouds in two decks, silver-lined toward the light
        float cy = max(y, 0.0) + 0.09; vec2 cp = d.xz / cy;
        float c1 = texture2D(uNoise, cp * 0.028 + uTime * 0.0011).g, c2 = texture2D(uNoise, cp * 0.085 - uTime * 0.0016).r, c3 = texture2D(uNoise, cp * 0.23 + uTime * 0.002).r;
        float c = c1 * 0.6 + c2 * 0.3 + c3 * 0.14, cov = 1.0 - uP.y;
        float cl = smoothstep(cov * 0.62 + 0.18, cov * 0.62 + 0.46, c) * smoothstep(0.0, 0.10, y);
        vec3 cc = mix(uMid * 0.45 + uTop * 0.35, uBot * 0.9, smoothstep(0.55, 0.0, y)) + uFogSun * (0.12 + 1.1 * exp(-r * 4.5)) * (1.0 - cl * 0.62);
        col = mix(col, moon * mix(1.0, 0.35, cl), disc);
        col = mix(col, cc, cl * (0.86 - 0.4 * disc));
        col += uFlashK * vec3(0.8, 0.9, 1.2) * (0.25 + cl);
        // a painted screen: the sky laid in squares of gold leaf, each a little off its neighbour, darker where two overlap
        if (uFoil > 0.0) { vec2 g = vec2(atan(d.x, d.z) * 8.0, asin(clamp(y, -1.0, 1.0)) * 8.6); g.x += h21(vec2(floor(g.y), 3.0)) * 0.5; vec2 id = floor(g), e = min(fract(g), 1.0 - fract(g)); float w = 0.016 + 0.03 * texture2D(uNoise, g * 0.35).r;
          col *= 1.0 + uFoil * ((h21(id + 11.0) - 0.5) * 0.26 + (texture2D(uNoise, g * 0.21 + h21(id)).r - 0.5) * 0.22 - 0.10 * smoothstep(w, w * 0.2, min(e.x, e.y))) * (1.0 - disc); }
        // mountain ridges
        float az = atan(d.x, d.z) / 6.2831853;
        for (int i = 0; i < 4; i++) { float fi = float(i);
          float n = nzs(vec2(az * (2.0 + fi) + fi * 0.37, 0.13 + fi * 0.21)).g, n2 = nzs(vec2(az * (6.0 + fi * 3.0), 0.4 + fi * 0.1)).g, n3 = nzs(vec2(az * (9.0 + fi * 4.0), 0.8 - fi * 0.07)).r;
          float h = ((n - 0.32) * 0.42 + (1.0 - abs(n2 * 2.0 - 1.0)) * 0.10 + (n3 - 0.5) * 0.06) * (0.62 - fi * 0.12) * uP.w - fi * 0.008;
          float k = smoothstep(h + 0.0016, h - 0.0016, y);
          vec3 mc = mix(uFar, uNear, fi / 3.0); mc = mix(mc, uFogCol, (1.0 - fi * 0.2) * 0.30 + 0.70 * smoothstep(h, h - 0.12, y));
          mc += uRim * smoothstep(h - 0.006, h, y) * 0.16 * (0.25 + pow(max(s, 0.0), 2.0)) * (1.0 - fi * 0.2);
          col = mix(col, mc, k); }
        col = mix(col, uFogCol + uFogSun * 0.35 * pow(max(s, 0.0), 6.0), smoothstep(0.05, -0.05, y));
        gl_FragColor = vec4(min(col, vec3(mix(24.0, 4.0, uEnv))), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 50; // after everything opaque: only the visible sky is shaded
  mesh.u = u;
  return mesh;
}

// ---------- post processing ----------
const FS_VERT = 'out vec2 vUv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
const fsGeo = new THREE.BufferGeometry(); fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); fsGeo.setDrawRange(0, 3);
class Pass {
  constructor(frag, uniforms, blending) {
    this.u = uniforms;
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\n' + FS_VERT, fragmentShader: 'precision highp float;\nin vec2 vUv; out vec4 o;\n' + frag, uniforms, depthTest: false, depthWrite: false, blending: blending || THREE.NoBlending, transparent: !!blending });
    this.scene = new THREE.Scene(); this.mesh = new THREE.Mesh(fsGeo, this.mat); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  render(r, target) { r.setRenderTarget(target); r.render(this.scene, Pass.cam); }
}
Pass.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const TIERS = {
  high: { msaa: 4, ao: true, shafts: true, shadow: 3072, grass: 1, dpr: 1.5 },
  medium: { msaa: 2, ao: true, shafts: true, shadow: 2048, grass: 0.65, dpr: 1 },
  low: { msaa: 0, ao: false, shafts: false, shadow: 1024, grass: 0.3, dpr: 0.85 },
};

const _grey = new C();
export const Gfx = {
  renderer: null, scene: null, camera: null, W: 1, H: 1, scale: 1, tier: 'high', T: TIERS.high,
  // per-frame look controls, driven by the game
  look: { chroma: 0, radial: 0, flash: 0, flashCol: new C(1, 1, 1), edge: new THREE.Vector4(0, 0, 0, 0), sat: 1, dark: 0, focus: 0 },
  init(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    this.openSky();
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0x000000, 0.01);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.06, 900);
    this.scene.add(this.camera);
    this.sky = makeSky(); this.scene.add(this.sky);
    this.envScene = new THREE.Scene(); this.envSky = new THREE.Mesh(this.sky.geometry, this.sky.material); this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(r);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    // a fixed set of point lights: changing how many exist would recompile every shader mid-fight
    this.lamps = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffaa66, 0, 15, 1.6); this.lamps.push(l); this.scene.add(l); }
    this.sparkLight = new THREE.PointLight(0xffe0a0, 0, 14, 1.5); this.scene.add(this.sparkLight);
    this.buildPasses();
    for (const p of Object.values(this)) if (p instanceof Pass) r.compile(p.scene, Pass.cam); // the driver builds these on its own threads while the textures are drawn
    buildTextures();
    this.applyQuality();
    let late = 0; addEventListener('resize', () => { clearTimeout(late); late = setTimeout(() => this.resize(), 80); }); // not once per pixel while a window is dragged
  },
  openSky() { if (!this.noRoof) { const t = this.noRoof = new THREE.DataTexture(new Uint16Array([0x3c00, 0x6000]), 1, 1, THREE.RGFormat, THREE.HalfFloatType); t.needsUpdate = true; } U.uSkyMap.value = this.noRoof; U.uSkyP.value.set(0, 0, 1, 1); },
  applyQuality() {
    const q = Settings.quality;
    this.tier = q === 'auto' ? (this.autoTier || 'high') : q;
    this.T = TIERS[this.tier] || TIERS.high; this.scale = 1;
    const s = this.sun.shadow;
    if (s.mapSize.x !== this.T.shadow) { s.mapSize.set(this.T.shadow, this.T.shadow); if (s.map) { s.map.dispose(); s.map = null; } }
    s.bias = -0.00022; s.normalBias = 0.05; s.radius = 1.6;
    const E = 30; Object.assign(s.camera, { left: -E, right: E, top: E, bottom: -E, near: 1, far: 170 }); s.camera.updateProjectionMatrix();
    this.shadowExtent = E;
    this.resize();
  },
  resize() {
    this.W = innerWidth; this.H = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, this.T.dpr) * this.scale;
    this.renderer.setPixelRatio(1); this.renderer.setSize(Math.round(this.W * Math.min(devicePixelRatio || 1, 1.5)), Math.round(this.H * Math.min(devicePixelRatio || 1, 1.5)), false);
    const w = Math.max(2, Math.round(this.W * dpr)), h = Math.max(2, Math.round(this.H * dpr));
    this.camera.aspect = this.W / this.H;
    this.makeTargets(w, h);
  },
  makeTargets(w, h) {
    if (this.rt) { this.rt.depthTexture.dispose(); this.rt.dispose(); for (const t of [this.aoRT, this.aoRT2, this.shaftRT, this.shaftRT2, ...this.mips]) t.dispose(); }
    const HF = THREE.HalfFloatType, lin = { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: HF, samples: this.T.msaa, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.aoRT = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false }); this.aoRT2 = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false });
    this.shaftRT = new THREE.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), lin); this.shaftRT2 = this.shaftRT.clone();
    this.mips = []; let mw = hw, mh = hh;
    for (let i = 0; i < 6 && mw > 4 && mh > 4; i++) { this.mips.push(new THREE.WebGLRenderTarget(mw, mh, lin)); mw = Math.ceil(mw / 2); mh = Math.ceil(mh / 2); }
  },
  buildPasses() {
    const t = () => ({ value: null }), v2 = () => ({ value: new THREE.Vector2() });
    this.ao = new Pass(/* glsl */`
      uniform sampler2D tDepth; uniform mat4 uInvP, uP; uniform vec2 uRes;
      vec3 vp(vec2 uv) { vec2 fs = vec2(textureSize(tDepth, 0)); uv = (floor(uv * fs) + 0.5) / fs; float z = texture(tDepth, uv).r; vec4 p = uInvP * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main() {
        float z = texture(tDepth, vUv).r;
        if (z < 0.03 || z > 0.99995) { o = vec4(1.0); return; }
        vec3 p = vp(vUv); vec2 e = 1.0 / uRes;
        vec3 r1 = vp(vUv + vec2(e.x, 0.0)) - p, r2 = p - vp(vUv - vec2(e.x, 0.0)), u1 = vp(vUv + vec2(0.0, e.y)) - p, u2 = p - vp(vUv - vec2(0.0, e.y));
        vec3 n = normalize(cross(abs(r1.z) < abs(r2.z) ? r1 : r2, abs(u1.z) < abs(u2.z) ? u1 : u2));
        vec2 bq = floor(gl_FragCoord.xy), bh = floor(bq * 0.5); float ign = (fract(bh.x * 0.5 + bh.y * bh.y * 0.75) * 0.25 + fract(bq.x * 0.5 + bq.y * bq.y * 0.75)) * 6.2831853; /* a 4x4 tile, which the 4x4 blur cancels exactly */
        float rad = 0.75, occ = 0.0; float pr = rad * uP[1][1] * 0.5 / max(-p.z, 0.1); pr = min(pr, 0.22);
        for (int i = 0; i < 12; i++) { float fi = (float(i) + 0.5) / 12.0, a = ign + float(i) * 2.399963, q = sqrt(fi);
          vec2 uv = vUv + vec2(cos(a) * uP[0][0] / uP[1][1], sin(a)) * q * pr;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || texture(tDepth, uv).r < 0.03) continue;
          vec3 d = vp(uv) - p; float l2 = dot(d, d);
          occ += max(0.0, dot(d, n) - 0.012 * -p.z * 0.2 - 0.01) / (l2 + 0.02) * smoothstep(rad * rad * 1.8, 0.0, l2); }
        o = vec4(clamp(1.0 - occ * 0.24, 0.0, 1.0));
      }`, { tDepth: t(), uInvP: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uRes: v2() });
    this.aoBlur = new Pass(/* glsl */`
      uniform sampler2D tAO, tDepth; uniform vec2 uRes; uniform vec2 uNF;
      float lz(vec2 uv) { float z = texture(tDepth, uv).r * 2.0 - 1.0; return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); }
      float iz(vec2 uv) { return 1.0 / lz(uv); }
      void main() { /* 1/z is linear across a plane, so a slope is not mistaken for an edge */
        vec2 e = 1.0 / uRes; float c = iz(vUv), s = 0.0, w = 0.0; float a = iz(vUv + vec2(e.x, 0.0)) - c, b = c - iz(vUv - vec2(e.x, 0.0)), d = iz(vUv + vec2(0.0, e.y)) - c, f = c - iz(vUv - vec2(0.0, e.y)); vec2 g = vec2(abs(a) < abs(b) ? a : b, abs(d) < abs(f) ? d : f);
        for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) { vec2 t = vec2(x, y) + 0.5, uv = vUv + t * e; float k = max(0.001, 1.0 - abs(iz(uv) - c - dot(g, t)) / (0.05 * c)); s += texture(tAO, uv).r * k; w += k; }
        o = vec4(s / w); }`, { tAO: t(), tDepth: t(), uRes: v2(), uNF: v2() });
    this.shaft = new Pass(/* glsl */`
      // two passes of nine taps reach like eighty-one, so no jitter is needed: each long step in the second spans exactly what the first one smeared
      uniform sampler2D tCol, tDepth; uniform vec2 uSun; uniform float uK, uSecond;
      void main() { vec3 s = vec3(0.0); float w = 1.0, tw = 0.0, q = 1.0;
        for (int i = 0; i < 9; i++) { vec2 uv = uSun + (vUv - uSun) * q; q *= uSecond > 0.5 ? 0.76 : 0.97; vec3 c = texture(tCol, uv).rgb;
          if (uSecond < 0.5) { c = min(c, vec3(3.0)); c *= texture(tDepth, uv).r > 0.99995 ? smoothstep(0.35, 1.6, max(c.r, max(c.g, c.b))) : 0.0; }
          s += c * w; tw += w; if (uSecond > 0.5) w *= 0.86; }
        o = vec4(s / tw * (uSecond > 0.5 ? uK : 1.0), 1.0); }`, { tCol: t(), tDepth: t(), uSun: v2(), uK: { value: 1 }, uSecond: { value: 0 } });
    this.down = new Pass(/* glsl */`
      uniform sampler2D tCol; uniform vec2 uPx; uniform float uFirst;
      vec3 s(vec2 q) { vec3 c = texture(tCol, vUv + q * uPx).rgb; return min(c, vec3(30.0)); }
      float k(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
      void main() {
        vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), l = s(vec2(1, 1)), m = s(vec2(-1, -1)), n = s(vec2(1, -1));
        vec3 q0 = (j + l + m + n) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
        vec3 r;
        if (uFirst > 0.5) { float w0 = k(q0) * 0.5, w1 = k(q1) * 0.125, w2 = k(q2) * 0.125, w3 = k(q3) * 0.125, w4 = k(q4) * 0.125; r = (q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4);
          float br = max(r.r, max(r.g, r.b)); r *= smoothstep(0.55, 1.7, br); }
        else r = q0 * 0.5 + (q1 + q2 + q3 + q4) * 0.125;
        o = vec4(max(r, vec3(0.0)), 1.0); }`, { tCol: t(), uPx: v2(), uFirst: { value: 0 } });
    this.up = new Pass(/* glsl */`
      uniform sampler2D tCol; uniform vec2 uPx; uniform float uK;
      void main() { vec3 c = texture(tCol, vUv).rgb * 4.0; for (int i = 0; i < 4; i++) { float a = float(i) * 1.5707963; c += texture(tCol, vUv + vec2(cos(a), sin(a)) * uPx).rgb * 2.0; c += texture(tCol, vUv + vec2(cos(a + 0.785398), sin(a + 0.785398)) * 1.4142 * uPx).rgb; } o = vec4(c / 16.0 * uK, 1.0); }`, { tCol: t(), uPx: v2(), uK: { value: 1 } }, THREE.AdditiveBlending);
    this.final = new Pass(/* glsl */`
      uniform sampler2D tCol, tAO, tBloom, tShaft, tDepth; uniform vec2 uRes; uniform vec4 uL; uniform vec4 uEdge; uniform vec3 uFlashC, uShadowTint, uLightTint; uniform vec4 uG; uniform float uTime, uAO, uExposure; uniform vec2 uNF; uniform vec4 uS1, uS2; uniform vec3 uInk, uDuoA, uDuoB, uDuoM; uniform sampler2D uNoise; uniform float uLift; uniform vec2 uKeep;
      vec3 aces(vec3 v) { v = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v; vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * (a / b), 0.0, 1.0); }
      vec3 scene(vec2 uv) { vec4 c4 = texture(tCol, uv); vec3 c = c4.rgb; if (uAO > 0.5) { /* alpha is how much occlusion a surface takes: thin grass opts out */ float z = texture(tDepth, uv).r * 2.0 - 1.0, d = 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x)); c *= mix(1.0, texture(tAO, uv).r, exp(-d * 0.028) * clamp(c4.a, 0.0, 1.0)); } return c; }
      void main() {
        vec2 q = vUv - 0.5; float r2 = dot(q, q);
        vec3 c;
        if (uL.y > 0.002) { c = vec3(0.0); float ig = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(uTime) * 97.0, vec2(0.06711056, 0.00583715)))); for (int i = 0; i < 8; i++) { float k = (float(i) + ig) / 8.0; c += scene(vUv - q * k * uL.y * smoothstep(0.0, 0.35, r2 * 2.0)); } c /= 8.0; }
        else c = scene(vUv);
        if (uL.x > 0.0005) { vec2 o2 = q * uL.x * (0.4 + r2 * 3.0); c.r = mix(c.r, scene(vUv + o2).r, 0.9); c.b = mix(c.b, scene(vUv - o2).b, 0.9); }
        c += texture(tBloom, vUv).rgb * 0.16 + texture(tShaft, vUv).rgb * 0.5;
        c *= uExposure * (1.0 - uL.w * 0.75);
        c = aces(c);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, uG.x);
        c *= mix(uShadowTint, uLightTint, smoothstep(0.0, 0.6, l));
        c = mix(c, c * c * (3.0 - 2.0 * c), uG.y);
        c *= 1.0 - smoothstep(0.12, 0.62, r2) * uG.z;
        c = mix(c, uEdge.rgb, uEdge.a * smoothstep(0.06, 0.5, r2));
        c = mix(c, uFlashC, uL.z);
        c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
        /* the hand of the printmaker. uS1: ink, bands, how much of them, line width; uS2: two-tone, keep red, paper, border */
        if (uLift != 1.0) { float ll = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(c * pow(max(ll, 1e-3), uLift - 1.0), pow(c, vec3(uLift)), 0.35); }
        if (uS1.y > 0.5) { float lb = dot(c, vec3(0.299, 0.587, 0.114)), b = lb * uS1.y, f = fract(b); c *= mix(1.0, (floor(b) + smoothstep(0.28, 0.72, f)) / uS1.y / max(lb, 1e-3), uS1.z); }
        if (uS2.x > 0.0) { float ld = dot(c, vec3(0.299, 0.587, 0.114)), red = smoothstep(uKeep.x, uKeep.y, c.r - max(c.g * 0.92, c.b)) * uS2.y; vec3 duo = ld < 0.5 ? mix(uDuoA, uDuoM, smoothstep(0.0, 0.5, ld)) : mix(uDuoM, uDuoB, smoothstep(0.5, 1.0, ld)); c = mix(c, duo, uS2.x * (1.0 - red)); }
        if (uS2.z > 0.0) { vec2 pq = gl_FragCoord.xy / vec2(700.0, 640.0); vec2 pr = mat2(0.80, 0.60, -0.60, 0.80) * pq; float pn = texture(uNoise, pq * 0.55).r * 0.55 + texture(uNoise, pr * 3.1).r * 0.45, fi = smoothstep(0.80, 0.92, texture(uNoise, mat2(0.94, 0.34, -0.34, 0.94) * pq * 2.0).b) + smoothstep(0.82, 0.93, texture(uNoise, mat2(-0.42, 0.91, -0.91, -0.42) * pq * 1.7).b); c *= 1.0 + ((pn - 0.5) * 0.34 + (min(fi, 1.0) - 0.12) * 0.045) * uS2.z; }
        if (uS1.x > 0.0) { /* one over depth is straight across any flat surface, so whatever bends it is an outline */
          vec2 e = vec2(uS1.w) / uRes; float A = uNF.y / (uNF.y - uNF.x), B = uNF.x * uNF.y / (uNF.y - uNF.x), z0 = texture(tDepth, vUv).r;
          if (z0 > 0.03) { float w0 = (A - z0) / B, l1 = (A - texture(tDepth, vUv - vec2(e.x, 0.0)).r) / B, r1 = (A - texture(tDepth, vUv + vec2(e.x, 0.0)).r) / B, d1 = (A - texture(tDepth, vUv - vec2(0.0, e.y)).r) / B, u1 = (A - texture(tDepth, vUv + vec2(0.0, e.y)).r) / B;
            float bend = max(abs(l1 + r1 - 2.0 * w0), abs(d1 + u1 - 2.0 * w0)) / max(max(w0, 0.004), max(max(l1, r1), max(d1, u1))), dist = 1.0 / max(max(w0, 1e-3), max(max(l1, r1), max(d1, u1)));
            float thin = min(texture(tCol, vUv).a, min(min(texture(tCol, vUv - vec2(e.x, 0.0)).a, texture(tCol, vUv + vec2(e.x, 0.0)).a), min(texture(tCol, vUv - vec2(0.0, e.y)).a, texture(tCol, vUv + vec2(0.0, e.y)).a)));
            float ln = max(smoothstep(0.012, 0.05, bend), 0.55 * smoothstep(0.0016, 0.006, bend) * smoothstep(16.0, 5.0, dist)) * smoothstep(75.0, 18.0, dist) * smoothstep(0.1, 0.9, thin);
            ln *= 0.62 + 0.55 * texture(uNoise, gl_FragCoord.xy / 210.0).r; /* a brush, not a pen */
            float hot = smoothstep(0.75, 0.98, max(c.r, max(c.g, c.b))); c = mix(c, uInk, clamp(ln * uS1.x * (1.0 - 0.7 * hot), 0.0, 1.0)); } }
        if (uS2.w > 0.0) { float bn = texture(uNoise, vUv * vec2(1.7, 1.0) * 0.6).g; c = mix(c, uDuoB, uS2.w * smoothstep(0.36, 0.52, r2 + (bn - 0.5) * 0.22)); }
        float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
        c += (n - 0.5) * (0.012 + uG.w * (1.0 - l));
        o = vec4(c, 1.0);
      }`, { tCol: t(), tAO: t(), tBloom: t(), tShaft: t(), tDepth: t(), uRes: v2(), uL: { value: new THREE.Vector4() }, uEdge: { value: new THREE.Vector4() }, uFlashC: { value: new C(1, 1, 1) }, uShadowTint: { value: new C(1, 1, 1) }, uLightTint: { value: new C(1, 1, 1) }, uG: { value: new THREE.Vector4(1.05, 0.2, 0.55, 0.022) }, uTime: U.uTime, uAO: { value: 1 }, uExposure: { value: 1 }, uNF: v2(), uS1: { value: new THREE.Vector4(0, 0, 0, 1) }, uS2: { value: new THREE.Vector4(0, 0, 0, 0) }, uInk: { value: new THREE.Vector3() }, uDuoA: { value: new THREE.Vector3() }, uDuoM: { value: new THREE.Vector3() }, uDuoB: { value: new THREE.Vector3(1, 1, 1) }, uNoise: U.uNoise, uLift: { value: 1 }, uKeep: { value: new THREE.Vector2(0.09, 0.3) } });
  },
  // apply a chapter's palette: sky, light, fog and grade
  setMood(m) {
    this.mood = m; this._roof = 0; const u = this.sky.u, set = (k, h, s = 1) => u[k].value.set(h).multiplyScalar(s);
    set('uTop', m.skyTop); set('uMid', m.skyMid); set('uBot', m.skyBot); set('uMoon', m.moon, (m.moonK || 1.6) * 0.42); set('uFar', m.far); set('uNear', m.near); set('uRim', m.rim);
    u.uFoil.value = (m.style && m.style.foil) || 0; u.uP.value.set(m.stars, m.clouds, m.moonSize || 0.06, m.peaks === undefined ? 1 : m.peaks);
    U.uSunDir.value.set(...m.sunDir).normalize();
    U.uSunCol.value.set(m.light).multiplyScalar(m.lightK * 0.32);
    U.uFogCol.value.set(m.fog).multiplyScalar(m.fogK || 1); U.uFogSun.value.set(m.fogSun).multiplyScalar(m.fogSunK || 1);
    U.uFogP.value.set(m.fogD, m.fogH, m.fogY || 0, 0.985);
    U.uRimCol.value.set(m.rim);
    U.uWind.value.set(...(m.wind || [0.6, 0, 0.3]));
    this.sun.color.set(m.light); this.sun.intensity = m.lightK;
    const soft = (c, h) => { c.set(h); const g = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.lerp(_grey.setRGB(g, g, g), 0.3); }; // fill light a little greyer than the sky, so colours still read in shade
    soft(this.hemi.color, m.amb); soft(this.hemi.groundColor, m.ambG); this.hemi.intensity = m.ambK * 3.4;
    this.lampCol = new C(m.lamp || '#ffb070');
    const f = this.final.u;
    f.uShadowTint.value.set(m.gradeS || '#ffffff').convertLinearToSRGB(); f.uLightTint.value.set(m.gradeL || '#ffffff').convertLinearToSRGB();
    f.uExposure.value = (m.exposure || 1) * 1.15; this.baseSat = m.sat || 1.08;
    this.shaftK = m.shafts === undefined ? 0.5 : m.shafts; this.style = m.style || {}; this.setStyle();
    u.uEnv.value = 1;
    const old = this.env;
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 100); u.uEnv.value = 0;
    this.scene.environment = this.env.texture; this.scene.environmentIntensity = m.envK === undefined ? 0.55 : m.envK;
    if (old) old.dispose();
  },
  // how far the picture leans toward print and ink: the chapter decides, the player can turn it down or off
  setStyle() {
    const m = this.style || {}, k = Settings.ink === undefined ? 1 : Settings.ink, f = this.final.u, hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    f.uS1.value.set((m.ink || 0) * Math.min(1, k), m.bands && k > 0 ? m.bands : 0, (m.bandK || 0) * k, 1); f.uS2.value.set((m.duo || 0) * k, m.red === undefined ? 1 : m.red, (m.paper || 0) * k, (m.border || 0) * k);
    f.uLift.value = 1 / (1 + ((m.lift || 1) - 1) * Math.min(1, k)); f.uKeep.value.set(...(m.keep || [0.09, 0.3])); f.uInk.value.set(...hex(m.inkCol || '#0c0a0c')); f.uDuoA.value.set(...hex(m.a || '#000000')); f.uDuoM.value.set(...hex(m.m || '#808080')); f.uDuoB.value.set(...hex(m.b || '#ffffff'));
  },
  // k: how far under a roof you are. The eye opens up and the haze thins
  setRoof(k) { if (k === this._roof || !this.mood) return; this._roof = k; const m = this.mood; U.uFogP.value.x = m.fogD * (1 - 0.5 * k); U.uFogCol.value.set(m.fog).multiplyScalar((m.fogK || 1) * (1 - 0.45 * k)); U.uFogSun.value.set(m.fogSun).multiplyScalar((m.fogSunK || 1) * (1 - 0.6 * k)); this.final.u.uExposure.value = (m.exposure || 1) * 1.15 * (1 + (m.adapt === undefined ? 0.5 : m.adapt) * k); },
  // the shadow map follows the action, snapped to whole texels so edges never crawl
  followShadow(p, fwd) {
    const s = this.sun, E = this.shadowExtent, tx = (2 * E) / this.T.shadow, d = U.uSunDir.value;
    const L = this._L || (this._L = { r: new V3(), u: new V3(), c: new V3() });
    L.r.set(0, 1, 0).cross(d).normalize(); L.u.copy(d).cross(L.r);
    L.c.set(p.x + fwd.x * E * 0.55, p.y, p.z + fwd.z * E * 0.55);
    const a = Math.round(L.c.dot(L.r) / tx) * tx, b = Math.round(L.c.dot(L.u) / tx) * tx, e = L.c.dot(d);
    s.target.position.set(0, 0, 0).addScaledVector(L.r, a).addScaledVector(L.u, b).addScaledVector(d, e);
    s.position.copy(s.target.position).addScaledVector(d, 85);
    s.target.updateMatrixWorld();
  },
  render(dt) {
    const r = this.renderer, cam = this.camera, k = this.look, f = this.final.u;
    r.info.reset();
    this.sky.position.copy(cam.position);
    // view-model projection: fixed field of view so the blade looks the same at any FOV setting
    const t = Math.tan((58 * Math.PI) / 360), n = 0.01, fa = 6, pm = U.uVMProj.value.elements;
    pm.fill(0); pm[0] = 1 / (t * Math.max(cam.aspect, 1.2)); pm[5] = pm[0] * cam.aspect; pm[10] = -(fa + n) / (fa - n); pm[11] = -1; pm[14] = (-2 * fa * n) / (fa - n);
    r.setRenderTarget(this.rt); r.render(this.scene, cam);
    const D = this.rt.depthTexture, w = this.rt.width, h = this.rt.height;
    if (this.T.ao) {
      const a = this.ao.u; a.tDepth.value = D; a.uP.value.copy(cam.projectionMatrix); a.uInvP.value.copy(cam.projectionMatrixInverse); a.uRes.value.set(this.aoRT.width, this.aoRT.height); this.ao.render(r, this.aoRT);
      const b = this.aoBlur.u; b.tAO.value = this.aoRT.texture; b.tDepth.value = D; b.uRes.value.set(this.aoRT.width, this.aoRT.height); b.uNF.value.set(cam.near, cam.far); this.aoBlur.render(r, this.aoRT2);
    }
    // light shafts, only while the moon is roughly in view
    const sp = this._sp || (this._sp = new V3()); sp.copy(U.uSunDir.value).transformDirection(cam.matrixWorldInverse);
    let sk = 0;
    if (this.T.shafts && sp.z < -0.1) { const fw = -sp.z; sp.multiplyScalar(10).applyMatrix4(cam.projectionMatrix); sk = this.shaftK * clamp((fw - 0.35) * 2.4, 0, 1); }
    const s = this.shaft.u; s.tCol.value = this.rt.texture; s.tDepth.value = D; s.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); s.uK.value = sk;
    if (sk > 0 || this._sk !== 0) { s.uSecond.value = 0; this.shaft.render(r, this.shaftRT2); s.uSecond.value = 1; s.tCol.value = this.shaftRT2.texture; this.shaft.render(r, this.shaftRT); } this._sk = sk;
    for (let i = 0; i < this.mips.length; i++) { const src = i ? this.mips[i - 1] : this.rt, d = this.down.u; d.tCol.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; this.down.render(r, this.mips[i]); }
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { const u = this.up.u; u.tCol.value = this.mips[i].texture; u.uPx.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); u.uK.value = 1; this.up.render(r, this.mips[i - 1]); }
    r.autoClear = true;
    f.tCol.value = this.rt.texture; f.tAO.value = this.aoRT2.texture; f.uAO.value = this.T.ao ? 1 : 0; f.tBloom.value = this.mips[0].texture; f.tShaft.value = this.shaftRT.texture; f.tDepth.value = D;
    f.uRes.value.set(w, h); f.uNF.value.set(cam.near, cam.far);
    f.uL.value.set(k.chroma, k.radial, clamp(k.flash, 0, 1), k.dark); f.uFlashC.value.copy(k.flashCol); f.uEdge.value.copy(k.edge);
    f.uG.value.x = (this.baseSat || 1.08) * k.sat; f.uS1.value.w = Math.max(1, h / 1000);
    this.final.render(r, null);
    this.adapt(dt);
  },
  // hold the frame rate: shave resolution first, then drop a quality tier
  adapt(dt) {
    const p = this._perf || (this._perf = { t: 0, n: 0, calm: 0 });
    if (Settings.quality !== 'auto' || document.hidden || dt > 0.2) return;
    p.t += dt; p.n++;
    if (p.t < 2.5) return;
    const avg = p.t / p.n; p.t = p.n = 0;
    if (p.calm-- > 0) return;
    if (avg > 1 / 52) {
      if (this.scale > 0.72) { this.scale -= 0.14; this.resize(); p.calm = 1; }
      else if (this.tier !== 'low') { this.autoTier = this.tier === 'high' ? 'medium' : 'low'; this.applyQuality(); if (this.onTier) this.onTier(); p.calm = 2; }
    }
  },
};

// ---------- paper, paint, water, fire and light ----------
/* A shoji panel: paper lit from behind, and the shadow of whoever is standing on the other side of it.
 * Geometry: uv in metres across and up the panel; normal is the panel's own. */
export function paperMaterial(col = '#ffdcae', k = 1.1) {
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...fogUniforms(), uNoise: U.uNoise, uTime: U.uTime, uFoes: U.uFoes, uCol: { value: new C(col) }, uK: { value: k } },
    vertexShader: 'varying vec3 vW, vN; varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vP = uv; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW, vN; varying vec2 vP; uniform sampler2D uNoise; uniform float uTime, uK; uniform vec3 uCol; uniform vec4 uFoes[5]; ${FOG_GLSL}
      float cap(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
      void main() { vec3 ray = vW - cameraPosition, n = normalize(vN); vec2 t = normalize(vec2(n.z, -n.x)); float camS = dot(cameraPosition - vW, n), sh = 0.0;
        for (int i = 0; i < 5; i++) { vec4 f = uFoes[i]; if (f.w < 0.5) continue; vec3 d = f.xyz - vW; float side = dot(d, n); if (side * camS > 0.0) continue; float far = abs(side); if (far > 5.0) continue;
          vec2 p = vec2(-dot(d.xz, t), -d.y); float s = 1.0 + far * 0.10; p.x /= s; p.y = p.y / s; float sw = sin(uTime * 1.7 + float(i) * 2.0) * 0.02, arm = clamp(f.w - 1.0, 0.0, 1.0); p.x += sw * p.y;
          float b = min(min(cap(p, vec2(0.0, 0.75), vec2(0.0, 1.28), 0.25), length(p - vec2(0.0, 1.62)) - 0.125), min(cap(p, vec2(-0.14, 0.0), vec2(-0.1, 0.8), 0.12), cap(p, vec2(0.16, 0.0), vec2(0.1, 0.8), 0.12)));
          b = min(b, cap(p, vec2(-0.24, 1.72), vec2(0.24, 1.72), 0.035)); vec2 h = mix(vec2(0.32, 1.0), vec2(0.18, 1.95), arm), tip = mix(vec2(0.62, 0.25), vec2(-0.5, 2.5), arm); b = min(b, min(cap(p, vec2(0.2, 1.3), h, 0.07), cap(p, h, tip, 0.022)));
          sh = max(sh, smoothstep(0.03 + far * 0.045, -0.02, b) * smoothstep(5.0, 0.6, far)); }
        float fb = texture2D(uNoise, vP * vec2(0.23, 0.31)).b * 0.7 + texture2D(uNoise, vP.yx * 0.27).b * 0.4 + texture2D(uNoise, vP * 1.3).r * 0.25; float fall = 0.72 + 0.28 * smoothstep(2.6, 0.4, vP.y);
        vec3 c = uCol * (0.62 + 0.55 * fb) * fall * uK * (1.0 - 0.93 * sh) + uCol * uCol * 0.02; vec4 fg = fogAt(ray, cameraPosition.y); gl_FragColor = vec4(mix(c, fg.rgb, fg.a), 1.0); }` });
  return m;
}
// a painted screen or scroll: a canvas under real light
export function paintMaterial(tex, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: o.rough === undefined ? 0.55 : o.rough, metalness: 0, envMapIntensity: 0.8 }); if (o.glow) { m.emissive = new C(1, 1, 1); m.emissiveMap = tex; m.emissiveIntensity = o.glow; }
  m.onBeforeCompile = (sh) => { shareFog(sh); if (o.gold) { sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', 'float gk = smoothstep(0.12, 0.45, diffuseColor.r - diffuseColor.b) * smoothstep(0.25, 0.6, diffuseColor.r); float metalnessFactor = 0.75 * gk;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;'); } };
  m.customProgramCacheKey = () => 'paint' + (o.gold ? 'g' : ''); return m;
}
// light falling through a hole: a prism of lit dust. uv.x runs across, uv.y from the opening (0) to the floor (1)
export function beamMaterial(col, k = 0.35) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uNoise: U.uNoise, uTime: U.uTime, uCol: { value: new C(col) }, uK: { value: k } },
    vertexShader: 'varying vec3 vW; varying vec2 vUv; varying float vF; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec3 n = normalize(mat3(modelMatrix) * normal), v = normalize(w.xyz - cameraPosition); vF = abs(dot(n, v)); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying vec3 vW; varying vec2 vUv; varying float vF; uniform sampler2D uNoise; uniform float uTime, uK; uniform vec3 uCol; void main() { float d = texture2D(uNoise, vW.xy * 0.07 + vec2(uTime * 0.004, uTime * -0.011)).r * 0.6 + texture2D(uNoise, vW.zy * 0.17 + uTime * 0.008).g * 0.6; float a = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x) * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.1, 0.65, vF) * (0.35 + d) * uK * smoothstep(0.4, 2.5, distance(vW, cameraPosition)); gl_FragColor = vec4(uCol * a, 1.0); }' });
}
// molten rock: slow plates of crust with the light coming up between them
export function lavaMaterial() {
  return new THREE.ShaderMaterial({ uniforms: { ...fogUniforms(), uNoise: U.uNoise, uTime: U.uTime }, vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform sampler2D uNoise; uniform float uTime; ${FOG_GLSL}
      void main() { vec2 p = vW.xz; vec2 fl = texture2D(uNoise, p * 0.012 + uTime * 0.0025).rg - 0.48; vec2 q = p * 0.045 + fl * 0.55; float n = texture2D(uNoise, q + uTime * 0.003).r, n2 = texture2D(uNoise, q * 3.1 - uTime * 0.007).r, c = texture2D(uNoise, q * 0.9 + 0.3).a;
        float crust = smoothstep(0.40, 0.62, n * 0.65 + n2 * 0.25 + (0.5 - c) * 0.35), hot = pow(1.0 - crust, 1.6); float pulse = 0.85 + 0.15 * sin(uTime * 1.1 + n * 18.0);
        vec3 col = mix(vec3(0.035, 0.012, 0.010), vec3(0.24, 0.03, 0.008), smoothstep(1.0, 0.4, crust)) + vec3(5.2, 1.05, 0.10) * hot * pulse + vec3(3.0, 1.9, 0.5) * pow(hot, 6.0); vec4 fg = fogAt(vW - cameraPosition, cameraPosition.y); gl_FragColor = vec4(mix(col, fg.rgb + vec3(0.5, 0.09, 0.01) * hot, fg.a * 0.8), 1.0); }` });
}
// shallow standing water that mirrors the sky above it, or the lamps if there is a roof
export function poolMaterial(t) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...fogUniforms(), ...skyUniforms(), uTime: U.uTime, uNoise: U.uNoise, uPlayer: U.uPlayer, uDeep: { value: new C(t.waterCol || '#06181c') }, uSky: { value: new C(t.skyMid) }, uMoon: { value: new C(t.moon) }, uLamp: { value: new C(t.lamp || '#ffb070') } }, vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uDeep, uSky, uMoon, uLamp, uPlayer; ${FOG_GLSL}${SKY_GLSL}
      void main() { vec3 ray = vW - cameraPosition, v = normalize(ray); vec2 p = vW.xz; float pd = distance(p, uPlayer.xz), rip = sin(pd * 9.0 - uTime * 8.0) * exp(-pd * 0.9) * 0.6;
        vec2 g = texture2D(uNoise, p * 0.09 + uTime * 0.016).rg + texture2D(uNoise, p * 0.27 - uTime * 0.03).gr - 0.93; vec3 n = normalize(vec3(g.x * 0.3 + rip * (p.x - uPlayer.x) / max(pd, 0.3), 1.0, g.y * 0.3 + rip * (p.y - uPlayer.z) / max(pd, 0.3)));
        vec3 r = reflect(v, n); float f = 0.05 + 0.95 * pow(1.0 - max(dot(-v, n), 0.0), 4.0), sv = skyVis(vW + vec3(0.0, 0.3, 0.0)); vec3 up = mix(uLamp * 0.10, mix(uSky * 1.4, uFogCol * 1.4, smoothstep(0.5, 0.0, r.y)), sv);
        vec3 c = mix(uDeep, up, f) + uMoon * pow(max(dot(r, uSunDir), 0.0), 160.0) * 9.0 * smoothstep(0.2, 0.5, sv); vec4 fg = fogAt(ray, cameraPosition.y); gl_FragColor = vec4(mix(c, fg.rgb, fg.a), mix(0.62, 0.96, f)); }` });
}
