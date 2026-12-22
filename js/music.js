import { clamp, Settings } from './util.js';
import { Sound } from './audio.js';
import { SCORES } from './score.js';
// The soundtrack. Every piece is a recording that loops on the sample, so all this has to do is keep time:
//   chapter music comes as two recordings on one clock, `calm` and `fight`, and heat() slides between them
//   boss music has a second half, and phase(2) goes there on the next strong beat instead of cutting across it
//   a sting plays over whatever is on and gets out of the way
export const Music = (() => {
  const DIR = new URL('../music/', import.meta.url), LEVEL = 0.62, cache = new Map(), spot = new Map(); let cur = null, wanted = [], lid = null, hot = false, cool = 0, stung = null, shut = 'open', warned = false;
  const files = (id) => (SCORES[id].stems || ['']).map((s) => [s, id + (s ? '.' + s : '') + '.ogg']);
  // download early, decode late: a compressed track is one megabyte, a decoded one is fifty
  function fetchTrack(id) { let c = cache.get(id); if (!c) { cache.set(id, (c = { raw: Promise.all(files(id).map(([, f]) => fetch(new URL(f, DIR)).then((r) => { if (!r.ok) throw new Error(f + ': ' + r.status); return r.arrayBuffer(); }))), bufs: null })); c.raw.catch(() => cache.delete(id)); } return c; }
  function decode(id) { const c = fetchTrack(id), ac = Sound.ctx; return c.bufs || (c.bufs = c.raw.then((l) => Promise.all(l.map((b) => ac.decodeAudioData(b.slice(0)))))); }
  // drop what is neither playing nor expected
  function tidy() { for (const [id, c] of cache) if (c.bufs && !(cur && cur.id === id) && !wanted.includes(id)) { c.bufs = null; if (cache.size > 8) cache.delete(id); } }
  // what is coming up: `now` is made ready to play, `later` is only fetched
  function want(now, later = []) { const ok = (i) => SCORES[i]; wanted = now.filter(ok); tidy(); (async () => { for (const id of [...wanted, ...later.filter(ok)]) { try { await fetchTrack(id).raw; if (Sound.ctx && wanted.includes(id)) await decode(id); } catch (e) { /* asked for again when it is needed */ } } })(); }
  function out() { const ac = Sound.ctx; if (!lid) { lid = ac.createBiquadFilter(); lid.type = 'lowpass'; lid.Q.value = 0.4; lid.frequency.value = 20000; lid.connect(Sound.musBus); level(); } return lid; }
  function level() { if (Sound.musBus) Sound.musBus.gain.setTargetAtTime(LEVEL * clamp(Settings.music, 0, 1) ** 1.6 * 1.4, Sound.ctx.currentTime, 0.05); }
  function voice(id, bufs, part, at, from, fade) {
    const ac = Sound.ctx, S = SCORES[id], P = S.parts ? S.parts[part] : null, g = ac.createGain(), v = { id, part, g, src: [], stem: {}, loop: P ? P.loop : 0.25, end: P ? P.end : 0.25 + S.loop, from: from ?? (P ? P.from : 0), at, once: !!(P && P.once) }; g.gain.setValueAtTime(fade ? 0.0001 : 1, at); if (fade) g.gain.linearRampToValueAtTime(1, at + fade); g.connect(out());
    files(id).forEach(([s], i) => { const n = ac.createBufferSource(), k = ac.createGain(); n.buffer = bufs[i]; if (!v.once) { n.loop = true; n.loopStart = v.loop; n.loopEnd = v.end; } k.gain.value = s === '' ? 1 : (s === 'fight') === hot ? 1 : 0; n.connect(k); k.connect(g); n.start(at, v.from); v.src.push(n); v.stem[s] = k; }); return v;
  }
  const where = (v) => { const p = v.from + Math.max(0, Sound.ctx.currentTime - v.at), L = v.end - v.loop; return p < v.end || v.once ? p : v.loop + ((p - v.loop) % L); };
  function drop(v, fade, at = Sound.ctx.currentTime) { if (!v) return; if (SCORES[v.id].stems) spot.set(v.id, where(v)); const g = v.g.gain; g.cancelScheduledValues(at); g.setTargetAtTime(0, at, fade / 3); for (const n of v.src) n.stop(at + fade * 1.6 + 0.05); v.src[0].onended = () => v.g.disconnect(); }
  function play(id, { fade = 0.9, wait = 0, cut = 0, lead = 0 } = {}) {
    if (!SCORES[id]) return; if (cur && cur.id === id && !cur.ending) return; const old = cur, me = (cur = { id, v: null }); hot = false; cool = 0; if (!Sound.ctx) return; if (old && old.v && cut) { drop(old.v, cut); old.v = null; }
    decode(id).then((bufs) => { if (cur !== me) { tidy(); return; } const now = Sound.ctx.currentTime + 0.04; if (old && old.v) drop(old.v, fade); if (stung) { drop(stung, 0.5); stung = null; } const quiet = !!SCORES[id].stems; me.v = voice(id, bufs, 'p1', now + wait, quiet ? spot.get(id) : lead ? Math.max(0, SCORES[id].parts.p1.loop - lead) : undefined, quiet ? 1.6 : 0); tidy(); }).catch((e) => { if (old && old.v) drop(old.v, fade); if (cur === me) cur = null; if (!warned) { warned = true; console.warn('No music: ' + e.message); } });
  }
  function stop(fade = 0.7) { if (cur && cur.v) drop(cur.v, fade); cur = null; hot = false; }
  // the second half of a boss's music, on the next half bar
  function phase(n) {
    const v = cur && cur.v, S = cur && SCORES[cur.id], part = 'p' + n; if (!v || !S.parts || !S.parts[part] || v.part === part) return; const c = cache.get(cur.id), me = cur; if (!c || !c.bufs) return; c.bufs.then((bufs) => { if (cur !== me || me.v !== v) return; const h = S.bar / 2, p = where(v), at = Sound.ctx.currentTime + (Math.ceil((p + 0.05) / h) * h - p); drop(v, 0.06, at); me.v = voice(cur.id, bufs, part, at, undefined, 0); });
  }
  // the opening of a boss's music: how long until the band comes in (null once it has), and jumping to just before that
  const until = () => { const v = cur && cur.v; if (!v || v.part !== 'p1' || !SCORES[v.id].parts) return null; const t = v.loop - v.from - (Sound.ctx.currentTime - v.at); return t > 0 ? t : null; };
  function lead(s) { const v = cur && cur.v, u = until(); if (u === null || u <= s) return; const me = cur; decode(cur.id).then((bufs) => { if (cur !== me || me.v !== v) return; const at = Sound.ctx.currentTime + 0.03; drop(v, 0.12, at); me.v = voice(me.id, bufs, 'p1', at, Math.max(0, SCORES[me.id].parts.p1.loop - s + 0.03), 0); }); }
  // called every frame with whether anybody is trying to kill you
  function heat(on, dt) { if (on) cool = 3.2; else if ((cool -= dt) > 0) on = true; if (on === hot) return; hot = on; const v = cur && cur.v; if (!v || !v.stem.fight) return; const t = Sound.ctx.currentTime; v.stem.fight.gain.setTargetAtTime(on ? 1 : 0, t, on ? 0.09 : 1.1); v.stem.calm.gain.setTargetAtTime(on ? 0 : 1, t, on ? 0.16 : 0.9); }
  function sting(id, fade = 0.25) { stop(fade); if (!Sound.ctx || !SCORES[id]) return; decode(id).then((bufs) => { if (!cur) stung = voice(id, bufs, 'p1', Sound.ctx.currentTime + 0.03, undefined, 0); }).catch(() => {}); }
  // behind a door while the game is paused
  function muffle(how) { if (shut === how || !Sound.ctx) return; shut = how; const f = out().frequency, t = Sound.ctx.currentTime; f.cancelScheduledValues(t); f.setTargetAtTime(how === 'paused' ? 520 : 20000, t, how === 'paused' ? 0.08 : 0.18); }
  return { play, stop, phase, until, lead, heat, sting, muffle, want, level, forget() { spot.clear(); }, get current() { return cur ? cur.id : null; }, get hot() { return hot; }, get part() { return cur && cur.v ? cur.v.part : null; }, toggle() { hot = !hot; cool = hot ? 1e9 : 0; const h = hot; hot = !h; heat(h, 0); }, where: () => (cur && cur.v ? where(cur.v) : -1), list: () => Object.entries(SCORES).map(([id, s]) => ({ id, name: s.name, bpm: s.bpm, two: !!s.stems, acts: s.parts && s.parts.p2 ? 2 : 1, files: files(id).map(([k, f]) => [k, new URL(f, DIR).href]) })) };
})();
