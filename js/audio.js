import { clamp, rand, Settings } from './util.js';
/* Sound. Real recordings (sfx/pack.bin, credits in sfx/CREDITS.md) layered per event, with synthesised weight
 * underneath: a cut is a blade, meat, bone and spray, never one file. Until the pack has loaded, or if it cannot
 * be, simpler synthesised versions stand in. The koto soundtrack lives in music.js. */
export const Sound = (() => {
  let ac = null, master = null, sfx = null, bus = null, mus = null, duckG = null, muf = null, rev = null, nbuf = null, wh = null, live = 0;
  let muted = false;
  try { muted = localStorage.getItem('rr-muted') === '1'; } catch (e) { /* storage blocked */ }
  const last = Object.create(null), VOL = 0.86;

  // ---------- the pack: [u32 length][json index][mp3 clips]. Decoded off the main thread while the title is up ----------
  const bank = Object.create(null); let packed = null;
  function loadPack() {
    if (packed) return packed; const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OC) return (packed = Promise.resolve(false));
    return (packed = (async () => {
      const r = await fetch(new URL('../sfx/pack.bin', import.meta.url)); if (!r.ok) throw new Error('sound pack: ' + r.status); const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), idx = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, dec = new OC(1, 1, 44100), jobs = [];
      for (const k in idx) idx[k].forEach((e, i) => jobs.push([k, i, e])); let q = 0;
      await Promise.all(Array.from({ length: 6 }, async () => { while (q < jobs.length) { const [k, i, [o, len, l0, lp]] = jobs[q++]; try { const b = await dec.decodeAudioData(buf.slice(base + o, base + o + len)), d = b.getChannelData(0); let s = 0; if (!lp) while (s < d.length - 1 && s < 4000 && Math.abs(d[s]) < 0.012) s++; /* encoders pad the front: skip it, so hits land on the frame */ (bank[k] = bank[k] || [])[i] = { b, s: s / b.sampleRate, l0, lp }; } catch (e) { /* one bad clip is no reason for silence */ } } }));
      for (const k in bank) bank[k] = bank[k].filter(Boolean); return true;
    })().catch((e) => { console.warn(e.message); return false; }));
  }
  loadPack();

  // Stereo impulse response: noise with an exponential decay that darkens over time.
  function makeIR(ctx, seconds = 2.6, decay = 2.8) {
    const sr = ctx.sampleRate, len = Math.floor(sr * seconds);
    const ir = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp += (Math.random() * 2 - 1 - lp) * (0.85 - 0.8 * t);
        d[i] = lp * Math.pow(1 - t, decay);
      }
    }
    return ir;
  }

  const sleep = (on) => { if (ac) (on ? ac.suspend() : ac.resume()).catch(() => {}); };
  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ac = new AC({ latencyHint: 'interactive' }); } catch (e) { ac = null; return; }
    // a rounded ceiling instead of a second compressor: no added delay, and big hits get dense rather than clip
    const top = ac.createWaveShaper(), cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 1.6, a = Math.abs(x); cv[i] = a < 0.62 ? x : Math.sign(x) * (0.62 + 0.37 * Math.tanh((a - 0.62) / 0.37)); } top.curve = cv; top.connect(ac.destination);
    master = ac.createGain(); master.gain.value = muted ? 0 : VOL; const pre = ac.createGain(); pre.gain.value = 1 / 1.6; master.connect(pre); pre.connect(top);
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -15; comp.ratio.value = 3.6; comp.attack.value = 0.004; comp.release.value = 0.17; comp.connect(master);
    muf = ac.createBiquadFilter(); muf.type = 'lowpass'; muf.frequency.value = 20000; muf.Q.value = 0.3; muf.connect(comp);
    bus = sfx = ac.createGain(); sfx.gain.value = 0.9 * Settings.sfx ** 1.6; sfx.connect(muf);
    duckG = ac.createGain(); duckG.connect(master); /* past the compressor: the score is mastered already, and must not be pumped by every sword */ mus = ac.createGain(); mus.gain.value = 0.52; mus.connect(duckG);
    rev = ac.createConvolver(); rev.buffer = makeIR(ac, 2.4, 3);
    const revOut = ac.createGain(); revOut.gain.value = 0.55;
    rev.connect(revOut); revOut.connect(muf);
    nbuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = nbuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // continuous sword whoosh driven by blade speed
    const src = ac.createBufferSource(); src.buffer = nbuf; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.9;
    const g = ac.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(g); g.connect(sfx); src.start();
    wh = { bp, g };
  }
  const ok = (k, ms) => {
    const n = performance.now();
    if (last[k] && n - last[k] < ms) return false;
    last[k] = n; return true;
  };
  function env(g, t, a, v, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + 0.01));
  }
  function send(g, amt) { if (amt) { const s = ac.createGain(); s.gain.value = amt; g.connect(s); s.connect(rev); } }
  function tone(f, dur, o = {}) {
    if (!ac) return;
    const t = ac.currentTime + (o.delay || 0);
    const osc = ac.createOscillator(); osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + (o.slide || dur));
    const g = ac.createGain(); env(g, t, o.a || 0.004, o.vol || 0.2, dur);
    let n = osc;
    if (o.lp) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.lp; n.connect(fl); n = fl; }
    n.connect(g); g.connect(sfx); send(g, o.rev);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  function noise(dur, o = {}) {
    if (!ac) return;
    const t = ac.currentTime + (o.delay || 0);
    const src = ac.createBufferSource(); src.buffer = nbuf; src.loop = true;
    const fl = ac.createBiquadFilter(); fl.type = o.ft || 'bandpass';
    fl.frequency.setValueAtTime(o.f || 1000, t); fl.Q.value = o.q || 1;
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    const g = ac.createGain(); env(g, t, o.a || 0.004, o.vol || 0.2, dur);
    src.connect(fl); fl.connect(g); g.connect(sfx); send(g, o.rev);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  // one recording from a group, never the same one twice running. Returns null if there is none (yet)
  const prev = Object.create(null);
  function play(name, vol = 0.7, o = {}) {
    const L = bank[name]; if (!ac || !L || !L.length) return null; if (live > 60 && vol < 0.5) return {}; let i = Math.floor(Math.random() * L.length); if (i === prev[name]) i = (i + 1) % L.length; prev[name] = i;
    const q = L[i], t = ac.currentTime + (o.delay || 0), s = ac.createBufferSource(), g = ac.createGain(), v = o.vary === undefined ? 0.07 : o.vary; s.buffer = q.b; s.playbackRate.value = (o.rate || 1) * rand(1 - v, 1 + v); g.gain.value = vol * rand(0.88, 1.08); let n = s;
    if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; } if (o.hp) { const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = o.hp; n.connect(f); n = f; }
    n.connect(g); g.connect(o.to || sfx); send(g, o.rev); if (o.dur) { g.gain.setValueAtTime(g.gain.value, t + o.dur * 0.6); g.gain.linearRampToValueAtTime(0, t + o.dur); s.start(t, q.s, o.dur * 2); } else s.start(t, q.s); live++; s.onended = () => { live--; }; return { s, g };
  }
  const thump = (v = 1, f = 118, d = 0.2) => tone(f, d, { f2: f * 0.36, vol: 0.5 * v });
  // the score steps back for a moment when something terrible happens
  function duck(k, t = 0.35) { if (!duckG) return; const g = duckG.gain, n = ac.currentTime; g.cancelScheduledValues(n); g.setTargetAtTime(k, n, 0.012); g.setTargetAtTime(1, n + t, 0.28); }

  // ---------- space: pan and distance for anything that happens in the world ----------
  const ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
  const near = (p) => { const dx = p.x - ear.x, dy = p.y - ear.y, dz = p.z - ear.z, d = Math.hypot(dx, dy, dz); if (!(d < 1e4)) return { d: 1e4, g: 0, pan: 0, lp: 1400 }; return { d, g: 1 / (1 + Math.max(0, d - 2.2) * 0.13), pan: clamp((dx * ear.rx + dz * ear.rz) / Math.max(d, 1.6), -1, 1) * 0.8, lp: clamp(19000 / (1 + d * 0.09), 1400, 19000) }; };
  function spot(p) { const q = near(p), g = ac.createGain(), pan = ac.createStereoPanner(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = q.lp; g.gain.value = q.g; pan.pan.value = q.pan; g.connect(lp); lp.connect(pan); pan.connect(bus); return { g, pan, lp }; }
  function at(p, name, ...a) {
    if (!ac || !p) { if (ac) api[name](...a); return; } if (near(p).d > 55) return;
    const n = spot(p), old = sfx; sfx = n.g; try { api[name](...a); } finally { sfx = old; }
    setTimeout(() => { try { n.pan.disconnect(); } catch (e) { /* already gone */ } }, 5200);
  }
  // ---------- voices: one mouth each. A new cry replaces the last; losing the head ends it mid-scream ----------
  function voice(who, kind, p, o = {}) {
    if (who.fem && bank['f_' + kind]) kind = 'f_' + kind; if (!ac || !bank[kind]) return; hush(who, 0.03); if (near(p).d > 45) return; const n = spot(p), h = play(kind, o.vol || 0.8, { rate: (who.vRate || 1) * (o.rate || 1), vary: 0.04, delay: o.delay, to: n.g, rev: o.rev === undefined ? 0.07 : o.rev }); if (h && h.s) { who.vo = h; h.kind = kind; h.s.addEventListener('ended', () => { if (who.vo === h) who.vo = null; n.pan.disconnect(); }); }
  }
  function hush(who, t = 0.015) { const h = who.vo; if (!h || !ac) return; who.vo = null; try { h.g.gain.setTargetAtTime(0, ac.currentTime, t); h.s.stop(ac.currentTime + t * 6 + 0.01); } catch (e) { /* had already finished */ } }
  // ---------- open wounds: a loop that follows the wound for as long as it runs ----------
  const GUSH = 1.7, taps = []; // at most six at once: the faintest gives way
  function gush(p, k = 1, name = 'gush') {
    const L = bank[name]; if (!ac || !L || !L.length) return null; if (taps.length >= 6) { let w = null; for (const t of taps) if (!w || t.v < w.v) w = t; if (w.v > k * near(p).g) return null; w.stop(0.05); }
    const q = L[0], n = spot(p), s = ac.createBufferSource(), v = ac.createGain(); s.buffer = q.b; s.loop = true; s.loopStart = q.l0; s.loopEnd = q.l0 + q.lp; s.playbackRate.value = rand(0.92, 1.1); v.gain.value = 0; s.connect(v); v.connect(n.g); s.start(0, q.l0 + Math.random() * q.lp * 0.3); v.gain.setTargetAtTime(k * GUSH, ac.currentTime, 0.02);
    const T = { v: k * near(p).g, on: true, set(pp, kk) { if (!T.on) return; const m = near(pp), t = ac.currentTime; T.v = kk * m.g; v.gain.setTargetAtTime(kk * GUSH, t, 0.04); n.g.gain.setTargetAtTime(m.g, t, 0.05); n.pan.pan.setTargetAtTime(m.pan, t, 0.05); n.lp.frequency.setTargetAtTime(m.lp, t, 0.05); }, stop(r = 0.12) { if (!T.on) return; T.on = false; const i = taps.indexOf(T); if (i >= 0) taps.splice(i, 1); v.gain.setTargetAtTime(0, ac.currentTime, r); s.stop(ac.currentTime + r * 6); s.onended = () => n.pan.disconnect(); } }; taps.push(T); return T;
  }
  // ---------- ambience: quiet looping beds, one of each, faded in and out ----------
  const beds = {};
  function bed(k, ft, f, q, lfo) { if (beds[k]) return beds[k]; const s = ac.createBufferSource(); s.buffer = nbuf; s.loop = true; s.playbackRate.value = k === 'fire' ? 0.35 : 1; const fl = ac.createBiquadFilter(); fl.type = ft; fl.frequency.value = f; fl.Q.value = q; const g = ac.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(bus); s.start(); if (lfo) { const o = ac.createOscillator(), og = ac.createGain(); o.frequency.value = lfo; og.gain.value = f * 0.45; o.connect(og); og.connect(fl.frequency); o.start(); } return (beds[k] = { g, fl }); }
  function ambience(o) { // { wind, rain, fire, night } 0..1
    if (!ac) return; const set = (k, v, ...a) => { if (v || beds[k]) bed(k, ...a).g.gain.setTargetAtTime(v || 0, ac.currentTime, 0.5); };
    set('wind', (o.wind || 0) * 0.1, 'bandpass', 380, 0.7, 0.11); const m = 1 - 0.8 * (o.roof || 0); set('rain', (o.rain || 0) * 0.07 * m, 'highpass', 2600, 0.4); set('rain2', (o.rain || 0) * (0.09 + 0.05 * (o.roof || 0)), 'lowpass', 700, 0.4); set('fire', (o.fire || 0) * 0.16, 'lowpass', 460, 0.6, 0.9);
  }
  const mine = (k) => (api.fem && bank['f_' + k] ? 'f_' + k : k); // your own voice
  const api = {
    fem: false,
    init, makeIR, at, ambience, voice, hush, gush, play, loadPack, duck,
    get ready() { return !!bank.gush; },
    listen(p, yaw) { ear.x = p.x; ear.y = p.y; ear.z = p.z; ear.rx = Math.cos(yaw); ear.rz = -Math.sin(yaw); },
    // the world goes dull and far away for a moment: a blow to the head
    daze(k = 1) { if (!muf) return; const n = ac.currentTime, f = muf.frequency; f.cancelScheduledValues(n); f.setValueAtTime(20000, n + 0.16); f.exponentialRampToValueAtTime(2200, n + 0.24); f.setValueAtTime(2200, n + 0.24 + 0.15 * k); f.exponentialRampToValueAtTime(20000, n + 0.45 + 0.8 * k); },

    // ---------- meat ----------
    // a cut landing: the edge going in, wet tissue, bone if it goes deep, and the spray behind it
    flesh(d = 1) {
      if (!ok('flesh', 25)) return; const v = 0.75 + Math.min(d, 4) * 0.12;
      if (!play('flesh', 0.72 * v)) { const r = rand(0.9, 1.12); noise(0.028, { ft: 'highpass', f: 2600, vol: 0.5 * v }); noise(0.13 + d * 0.02, { f: 1500 * r, f2: 260, q: 0.9, vol: 0.55 * v, delay: 0.006 }); noise(0.2, { ft: 'lowpass', f: 620 * r, f2: 120, vol: 0.5 * v, delay: 0.012 }); }
      play('stab', 0.6 * v); thump(0.8 * v, rand(112, 132), 0.17); play('spray', 0.2 + 0.12 * Math.min(d, 4), { delay: 0.035, rate: 1.06 });
      if (d >= 2) { play('gore', 0.35 + 0.15 * Math.min(d, 4), { delay: 0.012 }); play('bone', 0.12 + 0.07 * Math.min(d, 4), { delay: 0.012, lp: 4200, rate: 0.9 }); } if (d >= 3) { play('squelch', 0.5, { delay: 0.05, rate: 0.9 }); thump(1.1, 74, 0.4); } play('drip', 0.22, { delay: rand(0.35, 0.6) }); play('drip', 0.16, { delay: rand(0.6, 1) });
    },
    // a limb or a head coming off
    sever(k = 1) { if (!ok('sever', 30)) return; play('flesh', 0.7 * k, { rate: 0.94 }); play('gore', 1.1 * k, { delay: 0.006 }); play('bone', 0.4 * k, { delay: 0.012, lp: 3600, rate: 0.85 }); play('crunch', 0.18 * k, { delay: 0.03, rate: 0.84, lp: 3200 }); play('spray', 0.95 * k, { delay: 0.05, rev: 0.05 }); play('squelch', 0.7 * k, { delay: 0.11 }); thump(1.2 * k, 82, 0.42); if (!bank.gore) noise(0.42, { f: 900, f2: 180, q: 0.6, vol: 0.5, delay: 0.02 }); },
    // a body opened from one side to the other
    bisect() { api.sever(1); play('rip', 0.8, { delay: 0.12, rate: 0.9 }); play('squelch', 1, { delay: 0.3, rate: 0.72 }); play('guts', 1, { delay: 0.4, lp: 5000 }); play('splat', 0.7, { delay: 0.8 }); duck(0.35, 0.6); },
    guts() { play('guts', 0.8) || noise(0.5, { ft: 'lowpass', f: 700, f2: 150, vol: 0.4 }); },
    spray(k = 1) { if (ok('spray', 70)) play('spray', 0.55 * k); },
    // cold steel pushed into someone, held there, and pulled back out
    stab(k = 1) { play('stab', 0.9 * k); play('flesh', 0.6 * k, { rate: 0.92 }); play('bone', 0.5 * k, { delay: 0.03 }); play('squelch', 0.6 * k, { delay: 0.09, rate: 0.85 }); thump(k, 104, 0.24); if (!bank.stab) noise(0.16, { f: 1300, f2: 240, vol: 0.5 }); },
    twist(k = 1) { play('squelch', 0.55 * k, { rate: 0.82 }); play('crunch', 0.3 * k, { delay: 0.05 }); },
    unstab() { play('squelch', 0.9, { rate: 0.8 }); play('rip', 0.6, { delay: 0.02 }); play('spray', 0.85, { delay: 0.05 }); play('sing', 0.12, { delay: 0.04 }); },
    splat(v = 1) { if (!ok('splat', 35)) return; play('splat', 1.15 * v, { vary: 0.16 }) || noise(0.09, { ft: 'lowpass', f: 900, f2: 200, vol: 0.2 * v }); },
    drip(v = 1) { if (ok('drip', 45)) play('drip', 0.2 * v, { vary: 0.2 }); },
    squelch(v = 1) { if (ok('squelch', 90)) play('squelch', 0.4 * v, { vary: 0.12 }); },
    // a corpse hitting the ground, with whatever it was wearing
    bodyfall(v = 1, mail = false) { if (!ok('bodyfall', 60)) return; play('body', 0.85 * v, { rate: 0.94 }) || noise(0.12, { ft: 'lowpass', f: 380, vol: 0.4 * v }); play('cloth', 0.22 * v, { delay: 0.02, dur: 0.4 }); thump(0.8 * v, 74, 0.22); if (mail) play('armor', 0.32 * v, { delay: 0.03, lp: 5200 }); },
    drop() { if (ok('drop', 80)) play('metaldrop', 0.5, { hp: 260 }); }, // a dropped blade
    gurgle(v = 1) { play('gurgle', 0.8 * v, { rate: 0.92 }); },

    armor() { if (!ok('armor', 40)) return; if (!play('armor', 0.95)) { const b = rand(520, 700); [1, 1.58, 2.7, 4.1].forEach((r, i) => tone(b * r, 0.16 / (i * 0.5 + 1), { vol: 0.12 / (i + 1), type: 'triangle' })); noise(0.06, { ft: 'highpass', f: 2400, vol: 0.3 }); } tone(110, 0.14, { f2: 50, vol: 0.34 }); },
    // steel stopping steel: dull and close, nothing like the ring of a parry
    block(v = 1) { if (!ok('block', 40)) return; if (!play('block', 1.6 * v, { rate: 0.94, rev: 0.05 })) { const b = rand(820, 980); [1, 1.93, 3.1, 5.2].forEach((r, i) => tone(b * r, 0.2 / (i * 0.6 + 1), { vol: 0.13 * v / (i + 1), type: i ? 'sine' : 'triangle', rev: 0.1 })); noise(0.05, { ft: 'highpass', f: 2800, vol: 0.38 * v }); } tone(140, 0.15, { f2: 56, vol: 0.42 * v }); if (v > 1.2) play('crunch', 0.25, { rate: 0.8 }); },
    air(v = 1) { if (!ok('air', 60)) return; if (!play('whoosh', 0.6 * v, { vary: 0.12 })) { const r = rand(0.88, 1.14); noise(0.17, { f: 620 * r, f2: 2700 * r, q: 1.1, vol: 0.26 * v, a: 0.03 }); } noise(0.13, { f: 3600, f2: 6500, q: 2.4, vol: 0.035 * v, a: 0.04, delay: 0.02 }); },
    airBig() { play('heavywhoosh', 0.62, { rate: 0.86 }) || noise(0.3, { f: 300, f2: 1400, q: 0.9, vol: 0.42, a: 0.06 }); tone(70, 0.3, { f2: 46, vol: 0.2, a: 0.05 }); },
    // k: 0 dirt, 1 stone, 2 snow; wet: how much blood is underfoot
    step(k = 0, wet = 0) { if (k === 5) { play('squelch', 0.14, { rate: 1.5 }); play('wet', 0.5) || noise(0.16, { f: 900, f2: 400, q: 0.7, vol: 0.16 }); noise(0.22, { ft: 'lowpass', f: 1100, f2: 300, vol: 0.12, a: 0.03 }); return; } if (k === 4) { play('cloth', 0.16, { dur: 0.16, rate: 0.9 }); play('step', 0.2, { lp: 900, rate: 0.9 }); if (wet > 0) play('squelch', 0.16 + 0.16 * wet, { rate: 1.1 }); return; } if (k === 3) { play('wood', 0.17, { rate: 0.62, lp: 1500, vary: 0.12 }); if (Math.random() < 0.12) api.creak(0.18); }
      const g = k === 1 ? play('stone', 0.42, { lp: 6000 }) : k === 2 ? play('snow', 0.2) : k === 3 ? play('step', 0.26, { lp: 1500 }) : play('dirt', 0.17); play('step', k === 1 ? 0.13 : 0.1, { lp: 1800 }); if (wet > 0) { play('squelch', 0.16 + 0.16 * wet, { rate: 1.1 }); play('wet', 0.25 * wet); } if (!g) { const r = rand(0.85, 1.2); if (k === 1) { noise(0.045, { ft: 'bandpass', f: 1500 * r, q: 0.9, vol: 0.075 }); tone(170 * r, 0.05, { f2: 90, vol: 0.07 }); } else noise(0.075, { ft: 'lowpass', f: 560 * r, vol: 0.12 }); } },
    // warnings: a bright one for strikes you can parry, a low dissonant one for those you cannot
    tell() { if (!ok('tell', 70)) return; tone(2637, 0.3, { vol: 0.32, rev: 0.35 }); tone(3951, 0.2, { vol: 0.17, delay: 0.012, rev: 0.3 }); noise(0.03, { ft: 'highpass', f: 6000, vol: 0.4 }); },
    danger() { if (!ok('danger', 120)) return; tone(233, 0.5, { type: 'sawtooth', lp: 1500, vol: 0.3, rev: 0.3 }); tone(247, 0.5, { type: 'sawtooth', lp: 1500, vol: 0.27, rev: 0.3 }); tone(1480, 0.35, { vol: 0.1, rev: 0.4 }); },
    bow() { play('bow', 0.5, { rate: 0.95 }) || noise(0.6, { f: 260, f2: 520, q: 7, vol: 0.16, a: 0.3 }); },
    loose() { if (!ok('loose', 30)) return; play('loose', 1.35) || noise(0.13, { f: 1700, f2: 5200, q: 1.4, vol: 0.16 }); tone(230, 0.14, { f2: 90, type: 'triangle', vol: 0.18 }); },
    flyby() { if (ok('flyby', 90)) play('flyby', 0.6, { vary: 0.12 }); },
    sheathe() { play('sheathe', 0.6, { rev: 0.05 }) || noise(0.26, { f: 2200, f2: 5200, q: 3, vol: 0.09, a: 0.05 }); },
    charged() { tone(1976, 0.8, { vol: 0.07, rev: 0.6 }); tone(2960, 0.7, { vol: 0.045, delay: 0.03, rev: 0.6 }); tone(98, 0.5, { vol: 0.2, a: 0.05 }); },
    iai(k = 1) { play('draw', 0.75, { rate: 1.12, rev: 0.25 }); play('heavywhoosh', 0.6, { rate: 1.1 }); noise(0.36, { f: 900, f2: 7000, q: 0.8, vol: 0.34 }); tone(3520, 0.9, { vol: 0.04 + 0.03 * k, rev: 0.8 }); tone(82, 0.5, { f2: 32, vol: 0.55 * k }); },
    execute() { play('stab', 0.9, { rate: 0.9 }); play('gore', 1.1, { delay: 0.01 }); play('crunch', 0.22, { rate: 0.8, lp: 3600 }); play('rip', 0.7, { delay: 0.12 }); play('spray', 0.9, { delay: 0.07 }); play('squelch', 1, { delay: 0.28, rate: 0.75 }); thump(0.5, 92, 0.2); [196, 207.6, 293.7].forEach((f) => tone(f, 1.8, { type: 'triangle', vol: 0.022, a: 0.25, delay: 0.3, rev: 0.7 })); duck(0.2, 0.75); },
    heartbeat() { tone(58, 0.14, { f2: 38, vol: 0.5 }); tone(52, 0.16, { f2: 34, vol: 0.38, delay: 0.17 }); },
    thunder() { play('thunder', 0.75, { rate: 0.9 }); noise(2.6, { ft: 'lowpass', f: 420, f2: 60, vol: 0.3, a: 0.04 }); tone(44, 2.2, { f2: 26, vol: 0.35, a: 0.05 }); },
    fire1() { if (!ok('fire1', 40)) return; noise(0.35, { ft: 'lowpass', f: 1500, f2: 300, vol: 0.2, a: 0.04 }); tone(420, 0.3, { f2: 180, type: 'triangle', vol: 0.06 }); },
    get ctx() { return ac; },
    get musBus() { return mus; },
    get muted() { return muted; },
    level() { if (sfx) sfx.gain.setTargetAtTime(0.9 * Settings.sfx ** 1.6, ac.currentTime, 0.03); },
    sleep,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.setTargetAtTime(muted ? 0 : VOL, ac.currentTime, 0.015);
      try { localStorage.setItem('rr-muted', muted ? '1' : '0'); } catch (e) { /* ignore */ }
      return muted;
    },
    whoosh(speed) {
      if (!wh) return;
      const v = clamp((speed - 500) / 2600, 0, 1);
      wh.g.gain.setTargetAtTime(v * 0.26, ac.currentTime, 0.03);
      wh.bp.frequency.setTargetAtTime(500 + Math.min(speed, 4000) * 0.6, ac.currentTime, 0.03);
    },
    clang(v = 1) {
      if (!ok('clang', 60)) return;
      if (!play('clash', 1.6 * v, { rev: 0.14 })) { const b = rand(1300, 1700); [1, 2.32, 4.25, 6.63].forEach((r, i) => tone(b * r, 0.25 + (0.35 * v) / (i + 1), { vol: (0.09 * v) / (i * 0.6 + 1), rev: 0.15 })); noise(0.06, { ft: 'highpass', f: 3500, vol: 0.25 * v }); }
      thump(0.7 * v, 120, 0.16);
    },
    // the big one: two blades meeting, the ring of it, and a weight underneath
    parry() {
      if (!ok('parry', 80)) return;
      const real = play('clash', 1.5, { rev: 0.28 }); play('ring', 0.95, { rev: 0.35, rate: 1.05 }); if (!real) noise(0.05, { ft: 'highpass', f: 4200, vol: 0.55, rev: 0.3 });
      const b = 1180, k = real ? 0.55 : 1;
      [1, 2.76, 5.4, 8.93].forEach((r, i) => {
        tone(b * r, 1.7 / (i * 0.4 + 1), { vol: (0.13 * k) / (i + 1), rev: 0.7 });
        tone(b * r * 1.007, 1.4 / (i * 0.4 + 1), { vol: (0.07 * k) / (i + 1), rev: 0.7 });
      });
      tone(150, 0.4, { f2: 42, vol: 0.55 }); noise(0.28, { ft: 'lowpass', f: 700, f2: 90, vol: 0.32 }); duck(0.5, 0.25);
    },
    kick() { if (!ok('kick', 60)) return; play('punch', 0.95) || noise(0.1, { ft: 'lowpass', f: 900, f2: 200, vol: 0.4 }); play('crunch', 0.35, { delay: 0.015 }); play('cloth', 0.25, { dur: 0.25 }); tone(130, 0.18, { f2: 50, vol: 0.5 }); },
    riposte() { tone(880, 0.6, { vol: 0.07, rev: 0.6 }); tone(1320, 0.7, { vol: 0.06, delay: 0.06, rev: 0.6 }); tone(1760, 0.9, { vol: 0.05, delay: 0.12, rev: 0.7 }); play('sing', 0.16, { delay: 0.05, rev: 0.2 }); },
    crack() { play('block', 0.5, { rate: 1.3 }); tone(2400, 0.12, { f2: 1200, vol: 0.09 }); noise(0.08, { ft: 'highpass', f: 3500, vol: 0.3 }); tone(5200, 0.25, { vol: 0.03, rev: 0.4 }); },
    shatter() {
      play('clash', 1, { rate: 1.12, rev: 0.3 }); play('ring', 0.7, { rate: 1.25, rev: 0.3 }); for (let i = 0; i < 4; i++) play('metaldrop', 0.42, { delay: 0.16 + i * 0.13 + rand(0, 0.07), rate: rand(1.3, 1.8), hp: 900 });
      noise(0.5, { ft: 'highpass', f: 2500, f2: 6000, vol: 0.28, rev: 0.4 }); [2900, 3700, 4600, 5900].forEach((f, i) => tone(f, 0.5 + i * 0.1, { vol: 0.035, delay: i * 0.025, rev: 0.6 }));
      tone(160, 0.35, { f2: 46, vol: 0.45 }); duck(0.4, 0.4);
    },
    bloodlust() { tone(110, 0.8, { f2: 220, type: 'sawtooth', vol: 0.12, lp: 900, rev: 0.4 }); play('beast', 0.4, { rate: 0.7, lp: 900 }); noise(0.5, { ft: 'lowpass', f: 600, vol: 0.25 }); },
    scrape() { if (!ok('scrape', 80)) return; play('scrape', 0.42, { dur: 0.32 }) || noise(0.13, { f: 2800, f2: 900, q: 2, vol: 0.16 }); },
    tink() { if (!ok('tink', 40)) return; play('metaldrop', 0.3, { rate: 1.5, hp: 1200 }); tone(3200, 0.18, { vol: 0.06, rev: 0.2 }); },
    slash(d = 1) { api.flesh(d); },
    // you, being cut open
    hurt(d = 1) { play(mine(d >= 2 || (!api.fem && Math.random() < 0.6) ? 'agony' : 'hurt'), 0.95, { rate: 0.96, vary: 0.05, delay: 0.03 }) || tone(320, 0.32, { f2: 80, type: 'sawtooth', vol: 0.18, lp: 1400 }); play('drip', 0.3, { delay: 0.4 }); play('drip', 0.3, { delay: 0.75 }); api.daze(0.5 + 0.3 * d); duck(0.45, 0.4); },
    effort(v = 1) { if (ok('effort', 500)) play(mine('effort'), 0.3 * v, { rate: 0.95, vary: 0.05 }); },
    jump() { if (!ok('jump', 40)) return; play('cloth', 0.3, { dur: 0.24, rate: 1.2 }); play('step', 0.22); },
    djump() { play('cloth', 0.3, { dur: 0.2, rate: 1.3 }); play('whoosh', 0.22, { rate: 1.2 }) || noise(0.12, { f: 1500, f2: 3500, vol: 0.08 }); },
    dash() { if (!ok('dash', 50)) return; play('heavywhoosh', 0.42, { rate: 1.2 }) || noise(0.2, { f: 500, f2: 2600, q: 1.2, vol: 0.3 }); play('cloth', 0.28, { dur: 0.25 }); play('dirt', 0.22, { rate: 1.2 }); },
    land() { if (!ok('land', 90)) return; play('body', 0.3, { rate: 1.1, lp: 900 }) || noise(0.07, { ft: 'lowpass', f: 380, vol: 0.2 }); play('step', 0.3); },
    plant() { if (!ok('plant', 80)) return; play('thunk', 0.6, { rate: 0.8 }); play('sing', 0.2, { rate: 0.9 }); tone(700, 0.25, { vol: 0.05 }); noise(0.1, { ft: 'lowpass', f: 1200, vol: 0.25 }); },
    vault() { play('cloth', 0.35, { dur: 0.3, rate: 1.1 }); play('whoosh', 0.3); tone(200, 0.2, { f2: 900, type: 'triangle', vol: 0.06 }); },
    swing() { if (!ok('swing', 50)) return; play('whoosh', 0.36) || noise(0.16, { f: 700, f2: 2400, q: 1.5, vol: 0.16 }); },
    shoot() { if (!ok('shoot', 40)) return; play('loose', 0.5, { rate: 1.2 }); tone(700, 0.1, { f2: 160, type: 'triangle', vol: 0.07 }); },
    thunk() { if (!ok('thunk', 50)) return; play('thunk', 0.6) || noise(0.06, { ft: 'lowpass', f: 700, vol: 0.18 }); },
    wood() { if (ok('wood', 60)) play('wood', 0.7); },
    shing() { if (!ok('shing', 120)) return; play('draw', 0.35, { rate: 1.1, rev: 0.2 }); tone(3300, 0.55, { vol: 0.035, rev: 0.3 }); },
    // Ronin enters his counter stance: a two-note temple bell call over a low hum
    stance() {
      if (!ok('stance', 300)) return;
      tone(1568, 1.3, { vol: 0.1, rev: 0.7 }); tone(1568 * 2.76, 0.6, { vol: 0.03, rev: 0.7 });
      tone(2093, 1.5, { vol: 0.1, delay: 0.14, rev: 0.7 }); tone(2093 * 2.76, 0.7, { vol: 0.03, delay: 0.14, rev: 0.7 });
      tone(196, 1.4, { vol: 0.12, type: 'triangle', a: 0.25 });
      noise(0.9, { f: 3000, f2: 6500, q: 3, vol: 0.05, a: 0.25, rev: 0.6 });
    },
    counterCut() {
      play('draw', 0.6, { rate: 1.15, rev: 0.3 }); play('heavywhoosh', 0.7); tone(3300, 0.45, { vol: 0.05, rev: 0.5 });
      noise(0.25, { f: 600, f2: 4200, q: 1.2, vol: 0.28 });
      tone(110, 0.3, { f2: 48, vol: 0.4 });
    },
    boom(v = 1) { tone(95, 0.8 * v, { f2: 30, vol: 0.58 * v }); noise(0.6 * v, { ft: 'lowpass', f: 420, f2: 80, vol: 0.42 * v }); play('rock', 0.55 * v, { rate: 0.8 }); play('body', 0.6 * v, { rate: 0.7 }); },
    roar(r = 1) {
      play('beast', 0.95, { rate: 0.62 * r, vary: 0.05, rev: 0.25 }); play('beast', 0.7, { rate: 0.48 * r, delay: 0.05, rev: 0.25 });
      tone(78 * r, 1.4, { f2: 55 * r, type: 'sawtooth', vol: 0.15, lp: 520, a: 0.08 }); tone(82 * r, 1.3, { f2: 58 * r, type: 'sawtooth', vol: 0.12, lp: 480, a: 0.1 }); duck(0.6, 0.6);
    },
    caw() { tone(980, 0.22, { f2: 520, type: 'square', vol: 0.06, lp: 2200 }); tone(940, 0.26, { f2: 480, type: 'square', vol: 0.06, lp: 2200, delay: 0.24 }); },
    fox() { if (!ok('fox', 70)) return; tone(520, 0.3, { f2: 1300, vol: 0.06 }); tone(780, 0.3, { f2: 1950, vol: 0.03, type: 'triangle' }); },
    poof() { if (!ok('poof', 60)) return; noise(0.35, { ft: 'lowpass', f: 2400, f2: 200, vol: 0.25 }); play('cloth', 0.2, { dur: 0.3 }); },
    wind() { noise(2.2, { f: 280, f2: 700, q: 0.7, vol: 0.35, a: 0.35 }); },
    pdeath() { play(mine('dying'), 1.35, { rate: 0.92, rev: 0.2, delay: 0.06 }); play('gurgle', 1, { delay: 0.9, rate: 0.88 }); play('spray', 0.5, { delay: 0.03 }); play('body', 0.6, { delay: 0.7 }); [110, 165, 220.5].forEach((f, i) => tone(f, 2.8, { vol: 0.14 / (i + 1), a: 0.01, rev: 0.4 })); duck(0.15, 1.6); },
    heal() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, { vol: 0.07, delay: i * 0.07, type: 'triangle', rev: 0.4 })); },
    gate() { play('wood', 0.6, { rate: 0.6 }); tone(70, 0.6, { f2: 40, vol: 0.4 }); noise(0.4, { ft: 'lowpass', f: 300, vol: 0.4 }); },
    // ---------- what buildings say ----------
    tear() { if (!ok('tear', 40)) return; play('rip', 0.55, { rate: 1.35, hp: 700 }) || noise(0.3, { ft: 'highpass', f: 2200, f2: 5200, vol: 0.3 }); noise(0.16, { ft: 'highpass', f: 3200, f2: 6400, vol: 0.2, delay: 0.02 }); play('wood', 0.35, { rate: 1.5, delay: 0.01 }); play('cloth', 0.3, { dur: 0.3 }); },
    slide() { if (!ok('slide', 90)) return; noise(0.34, { f: 340, f2: 620, q: 1.6, vol: 0.26, a: 0.05 }); play('wood', 0.3, { rate: 0.9, delay: 0.3 }); },
    slam() { play('wood', 0.9, { rate: 0.55 }); play('thunk', 0.6, { rate: 0.6 }); tone(74, 0.4, { f2: 34, vol: 0.55 }); noise(0.2, { ft: 'lowpass', f: 420, f2: 90, vol: 0.4, rev: 0.25 }); },
    doorbreak(v = 1) { play('wood', 1 * v, { rate: 0.7 }); play('crunch', 0.6 * v, { rate: 0.7 }); play('wood', 0.6 * v, { rate: 1.2, delay: 0.09 }); play('thunk', 0.5 * v, { delay: 0.2, rate: 0.8 }); tone(90, 0.3, { f2: 40, vol: 0.5 * v }); noise(0.25, { ft: 'lowpass', f: 1600, f2: 200, vol: 0.4 * v }); },
    creak(v = 1) { if (!ok('creak', 200)) return; const f = rand(150, 230); tone(f, 0.34, { f2: f * rand(1.2, 1.7), type: 'sawtooth', lp: 900, vol: 0.07 * v, a: 0.05 }); tone(f * 1.51, 0.3, { f2: f * 2.1, type: 'sawtooth', lp: 1300, vol: 0.04 * v, a: 0.06, delay: 0.03 }); if (v > 0.6) play('crunch', 0.3 * v, { rate: 0.55, delay: 0.1 }); },
    // a nightingale floor: nails rubbing on their clamps
    chirp(v = 1) { const f = rand(2100, 2900); for (let i = 0; i < (v > 0.5 ? 3 : 1); i++) tone(f * (1 + i * 0.11), 0.09, { f2: f * 1.32, vol: 0.09 * v, delay: i * 0.075, rev: 0.25 }); play('wood', 0.2 * v, { rate: 0.8, lp: 1400 }); },
    // half a ton of bronze: the partials beat against each other for a long time
    temple(v = 1) { [[78, 6, 0.4], [156.7, 5.2, 0.3], [186.9, 4.4, 0.22], [235, 3.4, 0.17], [314, 2.8, 0.13], [392.6, 2.2, 0.09], [553, 1.5, 0.07], [741, 0.9, 0.06]].forEach(([f, d, a]) => { tone(f, d, { vol: a * 0.62 * v, rev: 0.5 }); tone(f * 1.0065, d * 0.9, { vol: a * 0.42 * v, rev: 0.4 }); }); play('clash', 0.4 * v, { rate: 0.5, lp: 2400 }); noise(0.05, { ft: 'lowpass', f: 1400, vol: 0.5 * v }); duck(0.45, 1.4); },
    blast(v = 1) { tone(64, 1.3, { f2: 22, vol: 0.95 * v }); noise(1.4, { ft: 'lowpass', f: 2600, f2: 70, vol: 0.9 * v, rev: 0.4 }); noise(0.08, { ft: 'highpass', f: 1800, vol: 0.6 * v }); play('thunder', 0.8 * v, { rate: 1.5, dur: 1.6 }); play('rock', 0.8 * v, { rate: 0.7, delay: 0.05 }); play('wood', 0.7 * v, { rate: 0.7, delay: 0.06 }); duck(0.25, 0.7); api.daze(0.5 * v); },
    hiss() { noise(0.95, { ft: 'highpass', f: 4200, f2: 6500, vol: 0.16, a: 0.03 }); },
    sizzle(v = 1) { noise(0.7, { ft: 'highpass', f: 2600, f2: 5200, vol: 0.26 * v, a: 0.01 }); noise(0.4, { ft: 'lowpass', f: 900, f2: 200, vol: 0.3 * v }); },
    rumble(v = 1) { noise(1.1, { ft: 'lowpass', f: 210, f2: 90, vol: 0.55 * v, a: 0.12 }); play('rock', 0.4 * v, { rate: 0.6 }); tone(46, 0.9, { f2: 34, vol: 0.3 * v, a: 0.1 }); },
    tick() { if (ok('tick', 60)) { play('metaldrop', 0.2, { rate: 1.9, hp: 1500 }); tone(1700, 0.04, { vol: 0.09, type: 'square', lp: 3000 }); } },
    spears() { if (!ok('spears', 60)) return; play('sing', 0.32, { rate: 1.1 }); play('heavywhoosh', 0.4, { rate: 1.4 }); play('metaldrop', 0.3, { rate: 0.9 }); },
    rope() { play('loose', 0.9, { rate: 0.6 }); play('cloth', 0.4, { dur: 0.3 }); },
    gong() { [98, 196.5, 263, 392.7].forEach((f, i) => tone(f, 3.5, { vol: 0.16 / (i + 1), rev: 0.5 })); },
    click() { tone(900, 0.05, { vol: 0.05 }); },
  };
  return api;
})();
