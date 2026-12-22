// Everything on the menus that is not the game: settings, keys, the music room.
import { Settings, Input, BINDS, keyName } from './util.js';
import { Gfx } from './gfx.js';
import { Sound } from './audio.js';
import { Music } from './music.js';

const $ = (id) => document.getElementById(id), pct = (v) => Math.round(v * 100) + '%', el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const SLIDERS = [['setSens', 'sens', (v) => v.toFixed(2)], ['setFov', 'fov', (v) => v + '°'], ['setShake', 'shake', pct], ['setInk', 'ink', pct, () => Gfx.setStyle()], ['setMusic', 'music', pct, () => Music.level()], ['setSfx', 'sfx', pct, () => Sound.level()]];
let hearing = null, tick = 0;

export const Menu = {
  init() {
    if (Settings.body !== 'f') Settings.body = 'm'; this.who();
    for (const [id, k, f, then] of SLIDERS) $(id).addEventListener('input', (e) => { Settings[k] = +e.target.value; $(id + 'V').textContent = f(Settings[k]); Settings.save(); if (then) then(); if (k === 'sfx' && performance.now() - tick > 160) { tick = performance.now(); Sound.init(); Sound.clang(0.6); } });
    // listening for a new key: before the game hears it, and nothing else may have it meanwhile
    addEventListener('keydown', (e) => { if (!hearing) return; e.preventDefault(); e.stopImmediatePropagation(); this.bind(e.code === 'Escape' ? null : e.code); }, true);
    addEventListener('mousedown', (e) => { if (!hearing || e.button === 0) return; e.preventDefault(); e.stopImmediatePropagation(); this.bind('Mouse' + e.button); }, true);
  },
  settings() {
    for (const [id, k, f] of SLIDERS) { $(id).value = Settings[k]; $(id + 'V').textContent = f(Settings[k]); } for (const b of document.querySelectorAll('[data-q]')) this.on(b, Settings.quality === b.dataset.q); for (const b of document.querySelectorAll('[data-line]')) this.on(b, Settings.direct === b.dataset.line);
    const sw = (id, v) => { const b = $(id); b.setAttribute('aria-checked', String(!!v)); b.classList.toggle('on', !!v); b.lastElementChild.textContent = v ? 'On' : 'Off'; }; sw('goreBtn', Settings.gore); sw('invBtn', Settings.invertY); sw('sndBtn', !Sound.muted); sw('fullBtn', !!document.fullscreenElement); $('fullBtn').hidden = !document.fullscreenEnabled; this.who(); this.keys();
  },
  who() { for (const b of document.querySelectorAll('[data-body]')) this.on(b, Settings.body === b.dataset.body); },
  on(b, v) { b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); },
  // ---------- keys ----------
  keys() {
    const box = $('binds'), at = document.activeElement && document.activeElement.dataset.bind; box.textContent = ''; for (const [id, name, def] of BINDS) { const b = el('button', 'bind' + (hearing === id ? ' hearing' : '')), code = Settings.keys[id] || def; b.dataset.act = 'bind'; b.dataset.bind = id; b.append(el('span', '', name), el('kbd', '', hearing === id ? 'press a key…' : keyName(code))); box.append(b); } if (at) box.querySelector(`[data-bind="${at}"]`).focus(); $('bindReset').disabled = !Object.keys(Settings.keys).length; this.words();
  },
  listen(id) { hearing = hearing === id ? null : id; this.keys(); },
  bind(code) { const id = hearing; hearing = null; if (code) { const cur = (q) => Settings.keys[q[0]] || q[2], me = BINDS.find((q) => q[0] === id), old = cur(me), other = BINDS.find((q) => q[0] !== id && cur(q) === code); Settings.keys[id] = code; if (other) Settings.keys[other[0]] = old; /* the two change places, so nothing is ever left without a key */ for (const q of BINDS) if (Settings.keys[q[0]] === q[2]) delete Settings.keys[q[0]]; Settings.save(); Input.remap(); } this.keys(); },
  resetKeys() { hearing = null; Settings.keys = {}; Settings.save(); Input.remap(); this.keys(); },
  get hearing() { return !!hearing; },
  hush() { hearing = null; },
  words() { for (const k of document.querySelectorAll('kbd[data-key]')) k.textContent = keyName(Input.keyFor(k.dataset.key)); },
  // ---------- the music room ----------
  music() {
    const l = $('trackList'), top = l.scrollTop, a = document.activeElement, at = a && a.dataset.track; l.textContent = ''; for (const t of Music.list()) { const on = Music.current === t.id, r = el('div', 'track' + (on ? ' playing' : '')), info = el('div', 'tinfo'); info.append(el('span', 'tname', t.name), el('span', 'tmeta', WHERE[t.id] || '')); r.append(info); if (on && (t.two || t.acts > 1)) { const b = el('button', 'small ghost', t.two ? (Music.hot ? 'Fight' : 'Calm') : Music.part === 'p2' ? 'Second half' : 'First half'); b.dataset.act = 'trackTurn'; b.title = t.two ? 'Switch between the quiet and the fighting version' : 'Go to the second half'; b.disabled = t.acts > 1 && Music.part === 'p2'; r.append(b); } const p = el('button', 'small' + (on ? '' : ' ghost'), on ? 'Stop' : 'Play'); p.dataset.act = 'trackPlay'; p.dataset.track = t.id; p.setAttribute('aria-label', `${on ? 'Stop' : 'Play'} ${t.name}`); r.append(p); l.append(r); } l.scrollTop = top; if (at) l.querySelector(`[data-track="${at}"]`).focus({ preventScroll: true });
  },
  turn(id) { const t = Music.list().find((q) => q.id === id); if (!t) return; if (t.two) Music.toggle(); else Music.phase(2); setTimeout(() => this.music(), t.two ? 0 : 1300); },
};
const WHERE = { title: 'Title', story: 'Between chapters', road: 'I. The Burned Road', ruins: 'II. Moonlit Ruins', foothills: 'III. Cinder Foothills', pass: 'IV. Ember Pass', steps: 'V. The Thousand Steps', peaks: 'VI. Crow Peaks', woods: 'VII. Lantern Woods', shrine: 'VIII. Fox Shrine', wall: 'IX. The Outer Wall', castle: 'X. Blood Moon Castle', ronin: 'Boss: the wandering ronin', oni: 'Boss: the red oni', tengu: 'Boss: the crow lord', kitsune: 'Boss: the nine-tailed fox', shogun: 'Boss: the shogun', field: 'The Field of a Hundred', duel: 'Online duels', victory: 'After a victory', defeat: 'After everything else', ending: 'The end' };
