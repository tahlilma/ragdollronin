// Shared maths, settings and input. Units are metres and seconds; Y is up; yaw 0 looks down -Z.
export const TAU = Math.PI * 2;
export const GRAV = 21;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const sgn = (v) => (v < 0 ? -1 : 1);
export const approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - (1 - t) * (1 - t);
export const easeOut3 = (t) => 1 - Math.pow(1 - t, 3);
export const easeIn = (t) => t * t;
export const easeInOut = (t) => t * t * (3 - 2 * t);
// frame-rate independent smoothing: how far to move toward a target this frame
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return d;
}
// yaw of the direction (dx, dz); forward for a yaw is (-sin, -cos)
export const yawOf = (dx, dz) => Math.atan2(-dx, -dz);

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// value noise, optionally tiling every `per` cells
export function vnoise(x, y, per = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  let x0 = xi, x1 = xi + 1, y0 = yi, y1 = yi + 1;
  if (per) { x0 = ((x0 % per) + per) % per; x1 = ((x1 % per) + per) % per; y0 = ((y0 % per) + per) % per; y1 = ((y1 % per) + per) % per; }
  const a = hash2(x0, y0), b = hash2(x1, y0), c = hash2(x0, y1), d = hash2(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4, per = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y, per); n += a; a *= 0.5; x *= 2; y *= 2; per *= 2; }
  return s / n;
}

// a spring that settles without overshoot jitter at any frame rate (semi-implicit, sub-stepped)
export class Spring {
  constructor(k = 180, c = 18) { this.k = k; this.c = c; this.x = 0; this.v = 0; }
  kick(v) { this.v += v; }
  update(dt, target = 0) {
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (-(this.x - target) * this.k - this.v * this.c) * h; this.x += this.v * h; }
    return this.x;
  }
  reset() { this.x = this.v = 0; }
}

// ---------- persisted preferences ----------
const DEFAULTS = { gore: true, sens: 1, fov: 92, quality: 'auto', shake: 1, invertY: false, direct: 'friends', ink: 1, music: 0.75, sfx: 1, body: 'm', keys: {} }; // body: who you play, m or f. A look and a voice, nothing else
export const Settings = Object.assign({}, DEFAULTS, {
  save() { try { const o = {}; for (const k in DEFAULTS) o[k] = this[k]; localStorage.setItem('rr3-settings', JSON.stringify(o)); } catch (e) { /* storage blocked */ } },
});
try {
  const s = JSON.parse(localStorage.getItem('rr3-settings') || '{}');
  for (const k in DEFAULTS) if (typeof s[k] === typeof DEFAULTS[k] && s[k] !== null) Settings[k] = s[k];
  for (const k in Settings.keys) if (typeof Settings.keys[k] !== 'string') delete Settings.keys[k];
} catch (e) { /* storage blocked */ }

// ---------- keys ----------
// The game is written in terms of the standard keys; rebinding swaps codes at the door, so nothing else has to know.
export const BINDS = [['forward', 'Move forward', 'KeyW'], ['back', 'Move back', 'KeyS'], ['left', 'Move left', 'KeyA'], ['right', 'Move right', 'KeyD'], ['jump', 'Jump', 'Space'], ['dash', 'Dash', 'ShiftLeft'], ['cut', 'Cut, or hold for iai', 'Mouse0'], ['guard', 'Guard and parry', 'Mouse2'], ['thrust', 'Thrust', 'KeyV'], ['kick', 'Kick', 'KeyF'], ['plant', 'Plant the blade', 'KeyE'], ['frenzy', 'Frenzy', 'KeyQ'], ['taunt', 'Taunt', 'KeyT'], ['restart', 'Restart', 'KeyR'], ['mute', 'Mute', 'KeyM']];
const NAMES = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right shift', ControlLeft: 'Ctrl', ControlRight: 'Right ctrl', AltLeft: 'Alt', AltRight: 'Right alt', CapsLock: 'Caps', Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export const keyName = (c) => NAMES[c] || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

// ---------- input ----------
export const Input = {
  map: null,
  remap() { const K = Settings.keys, m = {}; let any = false; for (const [id, , def] of BINDS) if (typeof K[id] === 'string' && K[id] !== def) { any = true; if (!m[def]) m[def] = ''; } if (any) for (const [id, , def] of BINDS) m[typeof K[id] === 'string' ? K[id] : def] = def; this.map = any ? m : null; this.releaseAll(); },
  code(c) { const m = this.map; return m && m[c] !== undefined ? m[c] : c; },
  keyFor(def) { const b = BINDS.find((q) => q[2] === def); return (b && Settings.keys[b[0]]) || def; },
  // instructions written with the standard keys, said with yours
  say(t) { if (!this.map) return t; return t.replace(/\b(LEFT CLICK|left click|RIGHT CLICK|SHIFT|SPACE|WASD|F|E|Q)\b/g, (w) => { const d = { 'LEFT CLICK': 'Mouse0', 'left click': 'Mouse0', 'RIGHT CLICK': 'Mouse2', SHIFT: 'ShiftLeft', SPACE: 'Space', F: 'KeyF', E: 'KeyE', Q: 'KeyQ' }[w]; return d ? keyName(this.keyFor(d)).toUpperCase() : ['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((k) => keyName(this.keyFor(k)).toUpperCase()).join(' '); }); },
  press(c) { if (c === 'Mouse0') this.ml = true; else if (c === 'Mouse2') this.mr = true; if (!this.keys[c]) this.pressed[c] = true; this.keys[c] = true; },
  release(c) { if (c === 'Mouse0') this.ml = false; else if (c === 'Mouse2') this.mr = false; this.keys[c] = false; },
  keys: Object.create(null), pressed: Object.create(null),
  dx: 0, dy: 0, ml: false, mr: false, locked: false, canvas: null, onUnlock: null, free: false,
  down(...codes) { for (const c of codes) if (this.keys[c]) return true; return false; },
  take(...codes) {
    let r = false;
    for (const c of codes) if (this.pressed[c]) { this.pressed[c] = false; r = true; }
    return r;
  },
  look() { const r = [this.dx, this.dy]; this.dx = this.dy = 0; return r; },
  clear() { this.pressed = Object.create(null); this.dx = this.dy = 0; },
  releaseAll() { this.keys = Object.create(null); this.ml = this.mr = false; },
  // raw mouse input where the browser offers it (no OS acceleration)
  async lock() {
    if (this.free || this.locked) return true;
    try {
      try { await this.canvas.requestPointerLock({ unadjustedMovement: true }); }
      catch (e) { if (e && e.name === 'NotSupportedError') await this.canvas.requestPointerLock(); else throw e; }
      return true;
    } catch (e) { return false; } // Chrome refuses for about a second after Esc: the caller offers a click
  },
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
  init(canvas) {
    this.canvas = canvas;
    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') && e.target.type !== 'range') return;
      if (!e.repeat) this.press(this.code(e.code));
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) && document.body.classList.contains('in-game')) e.preventDefault(); // menus stay usable from the keyboard
      if (this.locked && e.ctrlKey && e.code !== 'F5') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.release(this.code(e.code)));
    addEventListener('blur', () => this.releaseAll());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.dx = this.dy = 0;
      if (!this.locked) { this.releaseAll(); if (this.onUnlock) this.onUnlock(); }
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked && !this.free) return;
      // browsers occasionally report one absurd jump under pointer lock: drop it
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    addEventListener('mousedown', (e) => {
      if (!this.locked && !this.free) return;
      this.press(this.code('Mouse' + e.button)); if (e.button) e.preventDefault();
    });
    addEventListener('mouseup', (e) => { if (e.button > 2) e.preventDefault(); this.release(this.code('Mouse' + e.button)); });
    this.remap();
    addEventListener('contextmenu', (e) => e.preventDefault());
  },
};
