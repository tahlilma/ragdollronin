// The game itself: chapters, ambushes, bosses, screens, and the frame loop that ties it together.
import * as THREE from 'three';
import { TAU, clamp, lerp, rand, pick, damp, smooth, angDiff, yawOf, Settings, Input } from './util.js';
import { Gfx, U } from './gfx.js';
import { World } from './world.js';
import { ACTS, STAGES, ENDING, PVP_MAPS, TAUNTS, THEMES } from './levels.js';
import { G } from './state.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { Music } from './music.js';
import { Menu } from './menu.js';
import { Player } from './player.js';
import { makeEnemy, warmTroops, updateCorpses, BARKS } from './enemies.js';
import { makeBoss, warmBoss } from './bosses.js';
import { warmShots } from './projectiles.js';
import { HUD } from './hud.js';
import { Net, playerStyle } from './net.js';
import { Field } from './field.js';
import { picture } from './ballot.js';
import { Cine } from './cine.js';

const BOSSES = ['ronin', 'oni', 'tengu', 'kitsune', 'shogun'], V3 = THREE.Vector3, $ = (id) => document.getElementById(id), NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'], STEP = 1 / 90, params = new URLSearchParams(location.search);
const a_ = new V3(), b_ = new V3(), look = { edge: new THREE.Vector4(), col: new THREE.Color(), a: 0 }, store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } }, recall = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };

// ---------- save ----------
const Save = {
  d: { unlocked: 1, deaths: STAGES.map(() => 0), cleared: STAGES.map(() => false), seen: STAGES.map(() => false), shrine: STAGES.map(() => false), field: { score: 0, wave: 0 } },
  load() { try { const s = JSON.parse(recall('ragdoll-ronin-v2')); if (s && Array.isArray(s.deaths)) { for (const k of ['deaths', 'cleared', 'seen', 'shrine']) STAGES.forEach((_, i) => { if (s[k] && s[k][i] !== undefined) this.d[k][i] = k === 'deaths' ? Math.max(0, s[k][i] | 0) : !!s[k][i]; }); this.d.unlocked = clamp(s.unlocked | 0, 1, STAGES.length); if (s.field) this.d.field = { score: +s.field.score || 0, wave: +s.field.wave || 0 }; } } catch (e) { /* a damaged save starts over */ } },
  boss(i) { return !!STAGES[i].boss && (this.d.shrine[i] || this.d.cleared[i]); }, // may he be fought without walking the road first?
  save() { store('ragdoll-ronin-v2', JSON.stringify(this.d)); },
};
const TUNES = ['road', 'ruins', 'foothills', 'pass', 'steps', 'peaks', 'woods', 'shrine', 'wall', 'castle'], musicOf = (i) => TUNES[i], cue = (i) => Music.want([musicOf(i), STAGES[i].boss, 'defeat'], ['victory']);

// ---------- services the other modules call ----------
Object.assign(G, {
  stuck: [], inputBlocked: false, bound: null, label: '', tokenT: 0, bossIntroT: 1, introSeen: {},
  targets() { if (this.mode === 'pvp') return [...Net.remotes.values()].filter((r) => !r.dead); return this.foes.filter((f) => !f.dead && !f.unseen); },
  maxAttackers() { return this.mode === 'field' ? (Field.wave < 4 ? 1 : Field.wave < 13 ? 2 : 3) : this.stage < 4 ? 1 : 2; },
  shake(a) { const P = this.player; if (P) P.trauma = Math.min(1, Math.max(P.trauma, a) + a * 0.2); },
  shakeAt(p, a) { const P = this.player; if (P) this.shake(a * clamp(1.25 - P.pos.distanceTo(p) / 26, 0, 1)); },
  flash(k, col = '#fff') { if (k >= Gfx.look.flash) { Gfx.look.flash = k; Gfx.look.flashCol.set(col); } },
  edge(col, a) { if (a > look.a) { look.a = a; look.col.set(col); } }, // tint the rim of the view this frame
  hurtFx(d) { Gfx.look.edge.set(0.5, 0.0, 0.01, Math.min(0.95, 0.6 + d * 0.15)); Gfx.look.chroma = Math.max(Gfx.look.chroma, 0.012 + d * 0.004); this.flash(0.1 + d * 0.04, '#a00808'); },
  onPlayerDeath(s) { this.wind = null; if (this.mode === 'pvp') { const P = this.player, by = s.id || P.owed(), k = Net.roster.has(by) ? by : 0; /* the abyss is no way out: a wounded samurai who falls is a kill for whoever wounded them, and if there is nobody to give it to, the wounds are still there afterwards */ this.carry = !k && P.left.hp > 0 ? P.left : null; Net.send({ t: 'died', killer: k, cause: s.cause || 'blade' }); return; } if (this.mode === 'field') Field.save(); else { Save.d.deaths[this.stage]++; Save.save(); } this.uiT = 0; Music.sting('defeat'); },
  onBossDefeated(b) { this.bossDeadT = 0; this.wind = null; for (const s of this.shots) s.kill(); for (const f of this.foes) if (f !== b && !f.dead) { if (f.poof) f.poof(); else { f.dead = f.remove = true; } } HUD.say('討 伐', b.name + ' HAS FALLEN', '#ffe9c0', 3.4); if (this.mode === 'story') Music.play('victory', { cut: 0.5, wait: 1.3 }); else Music.stop(0.5); Sound.gong(); },
  onKill(f, h) { if (this.mode === 'field') Field.onKill(f, h); },
  netParry(id, p, perfect) { Net.tell({ t: 'parry', to: id, x: 0, y: 0, pf: perfect ? 1 : 0 }); },
  onNetLost() { if (this.mode !== 'pvp') return; quit(); pvpMsg('Lost connection to the duel server.'); },
  newMatch(m) { startPvp(m); },
});

// ---------- worlds ----------
const TIPS = ['Red 危 means it cannot be parried. Dash through it.', 'A perfect parry cracks their blade. Enough of them and it shatters.', 'Your cut after a perfect parry is always critical.', 'Every cut costs ki. Three good ones beat ten bad ones.', 'Holding your guard up is safe. It is also slow, and they know it.', 'A kick breaks a guard. Near a cliff it ends the conversation.', 'You can cut arrows out of the air. Or send them back.', 'Hold left click to charge an iai. Full charge, four damage, no second chances.', 'Paper walls stop nobody. Not you, not them.', 'Sleeping men wake when you run. Walk with your guard up.', 'Leave nobody alive, and the last shrine before a boss will remember you.', 'Wounded men are lighter: a kick sends them further.', 'Someone stuck on your blade will take the next blow for you.', 'Frenzy is a gamble. Do not take it when one hit from death.', 'Bosses only truly open up after a parry or a mistake. Wait for it.', 'You can plant your blade in a wall with E and climb it.'], tips = TIPS.map((t) => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map((q) => q[1]), bar = (k) => { $('bar').style.transform = `scaleX(${k})`; }; let tipN = 0;
let loaded = null, loading = null, loadId = 0, warm = false; const curtain = $('curtain'), wait = (ms) => new Promise((r) => setTimeout(r, ms)), nextFrame = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 120); });
function clearEntities() {
  for (const f of G.foes) f.dispose(); for (const s of G.shots) s.kill(); for (const c of G.corpses) c.fig.dispose(); for (const s of G.stuck) for (const m of s.s.meshes) Gfx.scene.remove(m); if (G.player) G.player.dispose();
  G.foes = []; G.shots = []; G.corpses = []; G.stuck = []; G.player = null; G.boss = null; Cine.on = false; G.bossIntro = 0; G.bossDeadT = -1; G.bound = null; G.wind = null; G.hitstop = G.slowT = 0; G.slowScale = 1; G.attackers.clear(); G.tokenT = G.bowT = 0; G.kills = 0; G.stageTime = 0; G.lastHitBy = ''; G.killedBy = null; G.inputBlocked = false; look.a = 0; Object.assign(Gfx.look, { chroma: 0, radial: 0, flash: 0, dark: 0, sat: 1 }); Gfx.look.edge.set(0, 0, 0, 0); if (FX.ready) FX.clear(); HUD.wipe(); if (G.world) G.world.setBarrier(null);
}
// One load at a time. `loaded` only ever names a finished world. Asking again for the one on its way waits for
// that same load; asking for a different one abandons it. Resolves to false if it was abandoned or failed.
function loadWorld(key, def) {
  if (loading && loading.key === key) return loading.done; const my = ++loadId; if (loaded === key) { loading = null; curtain.className = ''; return Promise.resolve(true); }
  const done = buildWorld(my, key, def).catch((e) => { console.error(e); if (my === loadId && G.state === 'loading') { G.state = 'title'; buildTitle(); show('title'); } return false; }).then((ok) => { if (my === loadId) { loading = null; curtain.className = ''; } return ok; }); loading = { key, done }; return done;
}
async function buildWorld(my, key, def) {
  curtain.className = 'on'; $('tip').textContent = Input.say(tips[tipN++ % tips.length]); bar(0.08); await wait(280); if (my !== loadId) return false;
  clearEntities(); if (G.world) G.world.dispose(); loaded = null; const T = THEMES[def.theme]; const w = G.world = new World(def, T); Gfx.scene.add(w.group); Gfx.setMood(T); FX.world = w; FX.setAmbient(a_.set(0, 0, 0) && new THREE.Color(T.amb).multiplyScalar(T.ambK * 0.9).add(new THREE.Color(T.light).multiplyScalar(T.lightK * 0.05))); FX.dustCol = T.snow ? '#dfe8f4' : T.path || FX.dustCol;
  bar(0.45); if (!warm) await HUD.fonts(); await nextFrame(); if (my !== loadId) return false;
  bar(0.7); await nextFrame(); if (my !== loadId) return false;
  warmTroops();
  // put one of everything in front of the camera so no shader is built in the middle of a fight
  const cam = Gfx.camera, s = w.start; cam.position.set(s.x, w.groundAt(s.x, s.z) + 1.7, s.z); cam.rotation.set(0, s.yaw, 0); cam.updateMatrixWorld(); const me = G.player = new Player(s.x, s.z, s.yaw); const undo = warmShots(Gfx.scene), tmp = ['samurai', 'archer', 'ninja'].map((k, i) => makeEnemy(k, s.x - Math.sin(s.yaw) * 4 + i, s.z - Math.cos(s.yaw) * 4, 0, { fem: k === 'ninja' })); /* hair and a scarf too */ if (def.boss) tmp.push(...warmBoss(def.boss, s.x - Math.sin(s.yaw) * 6, s.z - Math.cos(s.yaw) * 6)); FX.parryBurst(a_.set(s.x, cam.position.y, s.z), 1); FX.blood(a_, 12, null, 3); FX.streak(a_.clone(), b_.set(s.x + 1, cam.position.y, s.z).clone(), 0.1, '#fff', 0.5, 1); FX.gibs(a_, 2); FX.gout(a_, b_.set(0, 1, 0), 1); { const g = Settings.gore; Settings.gore = true; const f = tmp[0].fig, R = f.ragdoll(b_.set(0, 0, 0).clone(), 0); R.slice(R.p.hip.p.clone().lerp(R.p.neck.p, 0.4), new V3(0, 1, 0)); R.behead(); R.update(0.016, w); Settings.gore = g; } FX.update(0.016, w);
  Gfx.renderer.setRenderTarget(Gfx.rt); if (!warm) { try { await Promise.race([Gfx.renderer.compileAsync(Gfx.scene, cam), wait(9000)]); } catch (e) { /* falls back to compiling as it draws */ } warm = true; } if (my !== loadId) { undo(); for (const f of tmp) f.dispose(); return false; }
  bar(0.95); Gfx.followShadow(cam.position, me.fwd); w.update(0.016, cam, FX); Gfx.render(0.016); undo(); for (const f of tmp) f.dispose(); clearEntities(); loaded = key; await nextFrame(); return my === loadId;
}

// ---------- chapters ----------
// The last shrine before a boss lights up once nobody is left alive in the chapter, and stays lit: from then on you wake there.
function bossShrine() { const w = G.world, A = w.arena, s = A && w.shrines[w.shrines.length - 1]; if (!s) return null; if (!s.wake) { const p = w.path.reduce((b, q) => (Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(b.x - s.x, b.z - s.z) ? q : b)); s.wake = { x: p.x, z: p.z, yaw: yawOf(A.x - p.x, A.z - p.z), clean: true }; w.signs.push(s.sign = { x: s.x, z: s.z, text: '' }); } return s; }
function reset(at) { // back to the first step of the road (or to that shrine), without rebuilding it
  clearEntities(); const w = G.world, s = at || w.start; const clean = !!(at && at.clean); for (const A of w.ambushes) { A.state = clean ? 2 : 0; A.wave = 0; A.wait = 0; A.foes = []; } for (const q of w.shrines) q.used = false; for (const r of w.rigs) r.reset(); if (w.arena) { w.arena.boss0 = w.arena.boss0 || w.arena.boss; w.arena.started = false; }
  G.player = new Player(s.x, s.z, s.yaw); if (!clean) for (const f of w.foes) G.foes.push(makeEnemy(f.type, f.x, f.z, f.yaw, f.opts)); G.player.mouse(0.016);
}
function startStage(i, at) {
  Sound.init(); G.mode = 'story'; G.mods = null; G.stage = i; Input.lock(); Music.muffle('open'); cue(i); const go = () => { const s = bossShrine(), wake = at === 'shrine' && s && Save.boss(i); reset(wake ? s.wake : at === 'shrine' ? null : at); G.atShrine = !!wake; G.state = 'play'; G.menuOpen = false; show(null); Input.clear(); Input.releaseAll(); Input.ml = Input.mr = false; if (Music.current !== musicOf(i)) Music.play(musicOf(i)); G.label = `${NUM[i]}  ${STAGES[i].name.toUpperCase()}   死 ${Save.d.deaths[i]}`; }; if (loaded === 's' + i && !loading) go(); else { show(null); G.state = 'loading'; loadWorld('s' + i, STAGES[i]).then((ok) => { if (ok && G.state === 'loading' && G.stage === i) go(); }); }
}
// ---------- the field of a hundred ----------
let fieldMap = (+(recall('rr-field') || 0) || 0) % PVP_MAPS.length;
function startField(map) { // on the ground chosen, or the same one again
  Sound.init(); G.mode = 'field'; G.label = ''; G.mods = null; Input.lock(); Music.muffle('open'); Music.want(['field', 'defeat'], BOSSES); if (PVP_MAPS[map]) { fieldMap = map; store('rr-field', map); } const i = fieldMap, go = () => { clearEntities(); const A = G.world.grounds()[0], a = rand(0, TAU), x = A.x + Math.sin(a) * A.r * 0.45, z = A.z + Math.cos(a) * A.r * 0.45, s = G.world.roomy(x, z) ? { x, z } : G.world.spawnPts[0] || A; G.player = new Player(s.x, s.z, yawOf(A.x - s.x, A.z - s.z)); Field.begin(); G.state = 'play'; G.menuOpen = false; show(null); Input.clear(); Input.releaseAll(); if (Music.current !== 'field') Music.play('field'); HUD.say('百 人', 'THE FIELD OF A HUNDRED', '#ffe9c0', 1.6); };
  if (loaded === 'p' + i && !loading) go(); else { show(null); G.state = 'loading'; loadWorld('p' + i, PVP_MAPS[i]).then((ok) => { if (ok && G.state === 'loading' && G.mode === 'field') go(); }); }
}
function grounds() { // choose where to hold out
  backTo = screen; $('groundCards').innerHTML = PVP_MAPS.map((M, i) => `<button class="vote${i === fieldMap ? ' lead' : ''}" data-act="ground" data-i="${i}"><img src="${picture(i)}" alt="" width="480" height="270"><b>${M.name}</b><span class="what">${M.what}</span></button>`).join('') + '<button class="vote" data-act="ground" data-i="-1"><span class="any">百人</span><b>Surprise me</b><span class="what">Any ground but the last one</span></button>'; show('grounds');
}
function takeGround(i) { if (G.state === 'paused' && G.mode === 'field') Field.save(); if (!PVP_MAPS[i]) i = (fieldMap + 1 + Math.floor(Math.random() * (PVP_MAPS.length - 1))) % PVP_MAPS.length; startField(i); }
const again = () => (G.mode === 'field' ? startField() : startStage(G.stage, G.atShrine ? 'shrine' : null));
Field.ui = (id) => show(id); Field.best = Save.d.field; Field.onBest = () => { Save.d.field = Field.best; Save.save(); };
function begin(i) { // the story card, over a slow look at the road ahead
  G.mods = null; const S = STAGES[i]; if (!S.story || !S.story.length) { startStage(i); return; } G.state = 'story'; G.storyStage = i; G.uiT = 0; G.mode = 'story'; G.stage = i; Save.d.seen[i] = true; Save.save(); $('storyAct').textContent = `ACT ${['I', 'II', 'III', 'IV', 'V'][i >> 1]} · ${ACTS[i >> 1].toUpperCase()}`; $('storyKanji').textContent = S.kanji; $('storyTitle').textContent = S.name; $('storyText').innerHTML = S.story.map((t, k) => `<p style="animation-delay:${0.25 + k * 0.55}s">${t}</p>`).join(''); const straight = Save.boss(i); $('storyGo').textContent = straight ? `Straight to ${Field.names[S.boss]}` : S.boss ? 'Draw your blade' : 'Take the road'; $('storyRoad').style.display = straight ? '' : 'none'; show('story'); Input.unlock(); loadWorld('s' + i, S).then((ok) => { if (ok && G.state === 'story' && G.storyStage === i) clearEntities(); }); Music.play('story'); cue(i);
}
function cleared() {
  const i = G.stage; G.state = 'clear'; Save.d.cleared[i] = true; Save.d.unlocked = Math.max(Save.d.unlocked, Math.min(STAGES.length, i + 2)); Save.save(); Input.unlock(); if (i === STAGES.length - 1) { $('winText').innerHTML = ENDING.map((t, k) => `<p style="animation-delay:${0.4 + k * 1.2}s">${t}</p>`).join(''); $('winStats').textContent = `Deaths across the whole journey: ${Save.d.deaths.reduce((a, b) => a + b, 0)}. The blood moon sets. You may rest, ronin.`; show('win'); Music.play('ending', { fade: 2.5 }); return; }
  const t = G.stageTime; $('clearKanji').textContent = STAGES[i].boss ? '勝' : '進'; $('clearTitle').textContent = STAGES[i].boss ? 'SEAL BROKEN' : 'THE ROAD GOES ON'; $('clearStats').innerHTML = `<b>${STAGES[i].name}</b> ${G.atShrine ? 'finished from the shrine' : 'cleared'} in ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}<br>Foes cut down: ${G.kills} · Deaths here: ${Save.d.deaths[i]}`; show('clear'); Sound.gong(); if (Music.current !== 'victory') Music.play('victory', { cut: 0.4 });
}
function deathScreen() {
  if (G.mode === 'field') { G.state = 'dead'; G.uiT = 0; const n = Field.wave; $('deathHint').textContent = 'Click or press R to try again'; $('taunt').textContent = n >= 20 ? 'They will be telling this one for years.' : n >= 10 ? 'You took one of the five with you. That is something.' : n >= 5 ? 'The crows have had worse afternoons.' : 'A hundred, they said. You managed a handful.'; $('deathCause').textContent = G.player.cause === 'fall' ? 'The field has an edge. You found it.' : G.lastHitBy ? `Slain by ${G.lastHitBy}.` : ''; $('bossLeft').textContent = `${Field.score.toLocaleString('en-US')} points · wave ${n} · ${Field.kills} dead`; $('deathCount').textContent = Field.record ? 'Your best yet.' : `Best: ${Field.best.score.toLocaleString('en-US')} points, wave ${Field.best.wave}`; Input.clear(); show('dead'); return; }
  G.state = 'dead'; G.uiT = 0; const A = G.world.arena, key = A && A.started ? STAGES[G.stage].boss : G.world.ambushes.some((q) => q.state === 1) ? 'ambush' : 'stage', n = Save.d.deaths[G.stage]; $('taunt').textContent = pick(TAUNTS[key]); $('deathCause').textContent = G.player.cause === 'fall' ? 'The ground was further down than it looked.' : G.player.cause === 'lava' ? 'The mountain was hungry.' : G.lastHitBy ? `Slain by ${G.lastHitBy}.` : ''; $('deathCount').textContent = `Deaths on this chapter: ${n}` + (n >= 25 ? '. Legends speak of your persistence (and your keyboard).' : n >= 10 ? '. This is fine. Everything is fine.' : n >= 5 ? '. Have you considered not dying?' : ''); $('bossLeft').textContent = G.boss && !G.boss.dead ? `${G.boss.name}: ${Math.ceil((100 * G.boss.hp) / G.boss.maxHp)}% left` : ''; $('deathHint').textContent = G.atShrine ? 'Click or press R: you wake at the shrine' : 'Click or press R to try again'; Input.clear(); show('dead');
}

// ---------- ambushes and arenas ----------
const shutIn = (R, on) => { for (const r of G.world.rigs) if (r.room === R && r.shut) { if (on) r.shut(); else r.release(); } };
function smokeIn(type, x, z, o) { const P = G.player, f = makeEnemy(type, x, z, yawOf(P.pos.x - x, P.pos.z - z), { ...o, aware: true }); f.cool = rand(0.6, 1.8); if (o && o.drop) { G.foes.push(f); f.voice('cry', { vol: 0.5 }); return f; } a_.set(x, f.pos.y + 0.9, z); FX.smoke(a_, 16, '#4a4a56', 1.3, 0.6, 0.6); FX.glow(a_, 1.6, '#ff5a30', 0.25, 1.4); Sound.at(f.pos, 'poof'); G.foes.push(f); return f; }
G.smokeIn = smokeIn;
function ambushes(dt) {
  const P = G.player, w = G.world; for (const A of w.ambushes) {
    if (A.state === 0) { if (!P.dead && within(A, P.pos, 2.2) && Math.abs(P.pos.y - A.y) < 3.5) { A.state = 1; A.wave = 0; A.wait = 0.7; A.foes = []; if (A.room) { shutIn(A.room, true); HUD.say(A.kanji || '袋 の 鼠', A.say || 'THE DOORS SLAM: kill everything in here', '#ff6a5a', 2.2); Sound.danger(); G.shake(0.4); continue; } for (const f of G.foes) if (Math.hypot(f.pos.x - A.x, f.pos.z - A.z) > A.r - 1) f.bound = null; G.bound = { x: A.x, z: A.z, r: A.r - 0.4 }; w.setBarrier(A, '#ff3a20'); HUD.say('待 伏 せ', 'AMBUSH: clear them all', '#ff6a5a', 2.2); Sound.danger(); G.shake(0.3); } }
    else if (A.state === 1) { if (A.wait > 0) { A.wait -= dt; if (A.wait <= 0) { const W = A.waves[A.wave]; W.forEach((t, k) => { const type = Array.isArray(t) ? t[0] : typeof t === 'object' ? t.type : t, o = Array.isArray(t) ? t[1] : typeof t === 'object' ? t.opts : {}; if (A.room) { const s = w.spot(A.room, P.pos, 3.6); A.foes.push(smokeIn(type, s.x, s.z, type === 'ninja' && A.room.H > 2.9 ? { drop: A.room.H - 0.6, ...o } : o)); return; } const base = yawOf(P.pos.x - A.x, P.pos.z - A.z) + Math.PI, a = base + (k - (W.length - 1) / 2) * 0.85, r = A.r * 0.68; A.foes.push(smokeIn(type, A.x - Math.sin(a) * r, A.z - Math.cos(a) * r, o)); }); if (A.waves.length > 1 && A.wave > 0) HUD.say(`WAVE ${A.wave + 1} / ${A.waves.length}`, '', '#ffd9b0', 1.4); } }
      else if (A.foes.every((f) => f.dead)) { A.wave++; A.foes = []; if (A.wave >= A.waves.length) { A.state = 2; if (A.room) shutIn(A.room, false); else { G.bound = null; w.setBarrier(null); } if (!P.dead && P.hp < P.maxHp) { P.hp++; Sound.heal(); } HUD.say('道 開 く', 'THE WAY IS OPEN  ·  +1 HP', '#ffe9c0', 2.4); Sound.gong(); } else A.wait = 1.1; } }
  }
}
const within = (A, p, m) => { const R = A.room; if (!R) return Math.hypot(p.x - A.x, p.z - A.z) < A.r - m; const dx = p.x - R.x, dz = p.z - R.z, c = Math.cos(R.h), s = Math.sin(R.h); return Math.abs(dx * c - dz * s) < R.hx - 0.6 && dx * s + dz * c < R.hz - m && dx * s + dz * c > 0.6 - R.hz; };
function arena(dt) {
  const P = G.player, w = G.world, A = w.arena; if (!A) return; if (!A.started) { if (!P.dead && within(A, P.pos, 3.4) && Math.abs(P.pos.y - A.y) < 3) { A.started = true; const a = yawOf(A.x - P.pos.x, A.z - P.pos.z), d = Math.min(A.r * 0.35, 6); const B = makeBoss(STAGES[G.stage].boss, A.x - Math.sin(a) * d, A.z - Math.cos(a) * d, yawOf(P.pos.x - A.x, P.pos.z - A.z), A); G.boss = B; G.foes.push(B); if (A.room) { G.bound = { x: A.x, z: A.z, r: 99 }; shutIn(A.room, true); } else { G.bound = { x: A.x, z: A.z, r: A.r - 0.5 }; w.setBarrier(A, w.t.lamp || '#ff5a30'); } for (const f of G.foes) if (f !== B) { f.dead = f.remove = true; } P.act = null; P.vel.x = P.vel.z = 0; Cine.begin(STAGES[G.stage].boss, !G.introSeen[G.stage]); G.introSeen[G.stage] = true; Sound.gong(); } return; }
  intro(dt); if (G.bossDeadT >= 0) { G.bossDeadT += dt; if (G.bossDeadT > 4.2 && !P.dead && G.state === 'play') cleared(); }
}
function intro(dt) {
  if (G.bossIntro > 0) { const P = G.player; G.bossIntro -= Cine.pace(dt); P.invuln = Math.max(P.invuln, 0.3); const B = G.boss; P.yaw += angDiff(P.yaw, yawOf(B.pos.x - P.pos.x, B.pos.z - P.pos.z)) * damp(5, dt); P.pitch = lerp(P.pitch, Math.atan2(B.pos.y + B.h * 0.62 - P.eye.y, Math.hypot(B.pos.x - P.pos.x, B.pos.z - P.pos.z)), damp(5, dt)); if (G.bossIntro <= 0) { Cine.end(); G.inputBlocked = false; Input.clear(); B.started = true; if (G.mode === 'story') B.say(STAGES[G.stage].line); } }
}
function vigil(dt) { // the shrine before the boss, and who is still alive on the road to it
  const P = G.player, w = G.world, s = G.mode === 'story' && bossShrine(); if (!s || w.arena.started) return; const lit = Save.boss(G.stage), d = Math.hypot(P.pos.x - s.x, P.pos.z - s.z); if (d > 30) return;
  if (lit) { if (Math.random() < dt * 16) { a_.set(s.x + rand(-0.8, 0.8), w.groundAt(s.x, s.z, s.y0 === undefined ? (s.y0 = w.baseY(s.x, s.z) + 0.5) : s.y0) + rand(0.2, 2.2), s.z + rand(-0.8, 0.8)); FX.glow(a_, 0.13, '#ffd98a', rand(0.6, 1.4), 2); } s.sign.text = 'The shrine remembers you. Fall to the one ahead, and you wake here.'; if (d < 7 && !P.dead) G.atShrine = true; return; }
  const l = G.foes.filter((f) => !f.dead && !f.phantom && !f.boss), t = w.ambushes.filter((A) => A.state !== 2); if (!l.length && !t.length) { if (d < 7 && !P.dead) { Save.d.shrine[G.stage] = true; Save.save(); G.atShrine = true; HUD.say('灯', 'THE SHRINE WILL REMEMBER YOU', '#ffe9b0', 2.6); Sound.gong(); Sound.heal(); G.flash(0.14, '#ffe8b0'); for (let i = 0; i < 40; i++) { a_.set(s.x + rand(-1.2, 1.2), P.pos.y + rand(0, 2.6), s.z + rand(-1.2, 1.2)); FX.glow(a_, 0.18, '#ffd98a', rand(0.5, 1.5), 2); } } return; }
  const near = Math.round(Math.min(...[...l.map((f) => f.pos), ...t].map((q) => Math.hypot(q.x - P.pos.x, q.z - P.pos.z)))); s.sign.text = `The shrine is dark. ${l.length ? `${l.length === 1 ? 'One foe is' : l.length + ' foes are'} still alive in this chapter` : 'Someone is still lying in wait for you'}, the nearest ${near} m away. Leave nobody alive, and you will wake here when you die.`;
}
function world1(dt) { // shrines, the goal, spent arrows
  vigil(dt);
  const P = G.player, w = G.world; for (const s of w.shrines) if (!s.used && !P.dead && Math.hypot(P.pos.x - s.x, P.pos.z - s.z) < 2.3 && P.hp < P.maxHp) { s.used = true; P.hp = P.maxHp; P.ki = 100; Sound.heal(); G.flash(0.14, '#ffe8b0'); FX.text(null, 'RESTORED', '#ffe9b0', 28, { font: 'mincho', y: 0.16, life: 1.5 }); for (let i = 0; i < 26; i++) { a_.set(s.x + rand(-1, 1), P.pos.y + rand(0, 2), s.z + rand(-1, 1)); FX.glow(a_, 0.16, '#ffd98a', rand(0.4, 1.1), 2); } }
  if (w.goal && !P.dead && G.state === 'play' && !G.bound && Math.hypot(P.pos.x - w.goal.x, P.pos.z - w.goal.z) < 2.6) cleared();
  for (const s of G.stuck) { s.t = (s.t || 0) + dt; if (s.t > s.life) { for (const m of s.s.meshes) Gfx.scene.remove(m); s.gone = true; } } if (G.stuck.some((s) => s.gone)) G.stuck = G.stuck.filter((s) => !s.gone);
}

// ---------- one slice of simulated time ----------
function step(dt) {
  G.time += dt; G.stageTime += dt; const P = G.player; P.update(dt);
  for (const f of G.foes) { if (f.dead) continue; const far = f.pos.distanceToSquared(P.pos); if (far > 4200 && !f.aware && !f.boss) { f.fig.visible = false; continue; } f.fig.visible = !f.unseen; f.update(dt); }
  if (G.foes.some((f) => f.remove)) { for (const f of G.foes) if (f.remove && !G.corpses.some((c) => c.fig === f.fig)) f.dispose(); G.foes = G.foes.filter((f) => !f.remove); }
  // bodies do not overlap
  const L = G.foes; for (let i = 0; i < L.length; i++) { const f = L[i]; if (f.ghost > 0) continue; for (let j = i + 1; j < L.length; j++) { const g = L[j]; if (g.ghost > 0) continue; const dx = f.pos.x - g.pos.x, dz = f.pos.z - g.pos.z, m = f.r + g.r + 0.12, d2 = dx * dx + dz * dz; if (d2 < m * m && d2 > 1e-6 && Math.abs(f.pos.y - g.pos.y) < 1.6) { const d = Math.sqrt(d2), k = ((m - d) / d) * 0.5; if (!f.boss) { f.pos.x += dx * k; f.pos.z += dz * k; } if (!g.boss) { g.pos.x -= dx * k; g.pos.z -= dz * k; } } } }
  if (!P.dead && !(P.act && P.act.k === 'iai') && P.dashI <= 0) for (const f of G.mode === 'pvp' ? G.targets() : L) { if (f.dead || f.ghost > 0) continue; const dx = P.pos.x - f.pos.x, dz = P.pos.z - f.pos.z, m = f.r + P.r + 0.22, d2 = dx * dx + dz * dz; if (d2 < m * m && d2 > 1e-6 && P.pos.y < f.pos.y + f.h && P.pos.y + P.h > f.pos.y) { const d = Math.sqrt(d2), k = (m - d) / d, q = f.boss || f.isRemote ? 1 : 0.5; P.pos.x += dx * k * q; P.pos.z += dz * k * q; if (q < 1) { f.pos.x -= dx * k * 0.5; f.pos.z -= dz * k * 0.5; } } }
  for (const r of G.world.rigs) r.step(dt);
  for (const s of G.shots.slice()) s.update(dt); if (G.shots.some((s) => s.dead)) G.shots = G.shots.filter((s) => !s.dead); updateCorpses(dt); if (G.mode === 'story') { ambushes(dt); arena(dt); } else if (G.mode === 'field') { intro(dt); Field.update(dt); } world1(dt);
}

// ---------- cameras ----------
const dc = new V3(), dl = new V3();
function deathCam(dt) { // drift back from your own body
  const P = G.player, cam = Gfx.camera, p = P.rag ? P.rag.p.hip.p : P.pos, u = smooth(0, 1.6, P.deadT), a = P.yaw + 0.5 * smooth(0.4, 7, P.deadT), r = lerp(0.6, 3.6, u); if (P.deadT < 0.03) { dc.copy(cam.position); dl.copy(cam.position).add(P.look); } if (P.cause === 'fall') { cam.lookAt(p); cam.updateMatrixWorld(); return; }
  a_.set(p.x + Math.sin(a) * r, p.y + lerp(1.1, 2.1, u), p.z + Math.cos(a) * r); b_.set(p.x, p.y + 0.35, p.z); const h = G.world.hitSeg(b_, a_); if (h) a_.lerp(b_, 1 - Math.max(0.2, h.t - 0.12)); a_.y = Math.max(a_.y, G.world.height(a_.x, a_.z) + 0.35); dc.lerp(a_, damp(4.5, dt)); dl.lerp(b_, damp(6, dt)); cam.position.copy(dc); cam.lookAt(dl); cam.fov += (62 - cam.fov) * damp(3, dt); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}
let flyT = 0;
function flyCam(dt) { // behind the menus: a slow walk along the road, or round the arena
  flyT += dt; const w = G.world, cam = Gfx.camera, A = w.arena; cam.rotation.order = 'YXZ'; let x, z, yaw, y; if (A) { const a = 2.2 + flyT * 0.035, r = A.r * 0.78; x = A.x - Math.sin(a) * r; z = A.z - Math.cos(a) * r; yaw = yawOf(A.x - x, A.z - z) + 0.35; y = A.y + 2.1; } else { const n = w.path.length - 1, u = Math.min(n * 0.7, 3 + ((flyT * 0.55) % (n * 0.7))), i = Math.floor(u), k = u - i, p = w.path[i], q = w.path[i + 1], f = w.path[Math.min(n, i + 7)]; x = lerp(p.x, q.x, k); z = lerp(p.z, q.z, k); const t = yawOf(f.x - x, f.z - z); flyCam.y = flyCam.y === undefined || flyCam.w !== w ? t : flyCam.y + angDiff(flyCam.y, t) * damp(0.8, dt); yaw = flyCam.y; y = lerp(p.y, q.y, k) + 1.9; y = Math.min(y, w.ceil(x, z) - 0.5); }
  flyCam.w = w; cam.position.set(x, Math.max(y, w.height(x, z) + 1.2), z); cam.rotation.set(0.05, yaw, 0); if (cam.fov !== 56) { cam.fov = 56; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
}

// ---------- under a roof ----------
// Eyes adjust, the haze thins, the weather goes quiet. Also tells the paper screens who is standing behind them.
let roof = 0; const near5 = [];
function indoors(dt, w, cam) {
  const p = cam.position, i = w.idx(p.x, p.z), in_ = w.vis && p.y < w.C[i] ? 1 - w.vis[i] : 0; roof += (in_ - roof) * damp(2.6, dt); if (Math.abs(roof - in_) < 0.002) roof = in_; Gfx.setRoof(roof); G.roof = roof;
  if (!w.rooms.length) return; near5.length = 0; for (const f of G.foes) if (!f.dead && f.fig.visible) { const d = f.pos.distanceToSquared(p); if (d < 700) near5.push([d, f]); } near5.sort((a, b) => a[0] - b[0]); U.uFoes.value.forEach((v, k) => { const q = near5[k]; if (!q) { v.w = 0; return; } const f = q[1]; v.set(f.pos.x, f.pos.y, f.pos.z, f.lurk || f.state === 'wind' || f.state === 'strike' ? 2 : 1); });
}

// ---------- the frame ----------
let last = 0, stormT = 6, ambT = 0; const fwd = new V3();
function tick(rdt) {
  keys(); G.uiT += rdt; const P = G.player, sim = P && (G.state === 'play' || G.state === 'dead' || (G.state === 'clear')); let dt = 0, fdt = rdt;
  if (sim) {
    if (G.state !== 'clear') P.mouse(rdt); let k = 1; if (G.slowT > 0) { G.slowT -= rdt; k = G.slowScale; if (G.slowT < 0.12) k = lerp(1, k, clamp(G.slowT / 0.12, 0, 1)); } if (G.hitstop > 0) { G.hitstop -= rdt; dt = 0; fdt = rdt * 0.3; } else { dt = rdt * k; fdt = dt; }
    if (G.state === 'clear') { G.inputBlocked = true; } if (dt > 0) { const n = Math.max(1, Math.ceil(dt / STEP - 1e-6)); for (let i = 0; i < n && G.player === P; i++) step(dt / n); } if (G.player !== P) return; if (P.dead) { deathCam(rdt); if (G.mode === 'pvp') { if (P.deadT > 2.6 && !Net.over) respawn(); } else if (G.state === 'play' && G.uiT > 1.25) deathScreen(); } else { P.updateCamera(rdt); Cine.camera(); }
    if (G.mode === 'pvp') { Net.update(rdt); Net.tick(G.player); }
  } else if (G.state === 'paused') { fdt = 0; } else if (G.state === 'boon') { fdt = 0; Field.choose(rdt); } else if (G.world) flyCam(rdt);
  if (sim) Music.heat(G.state === 'play' && !P.dead && (G.mode === 'field' ? Field.st === 'fight' : G.foes.some((f) => f.aware && !f.dead)), rdt);
  if (!G.world || !loaded) return; const cam = Gfx.camera, w = G.world; if (fdt > 0) { U.uTime.value += fdt; FX.update(fdt, w); w.update(fdt, cam, FX); }
  if (P) U.uPlayer.value.copy(P.pos); // grass bends away from your feet
  indoors(rdt, w, cam);
  cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); Gfx.followShadow(P && !P.dead ? P.pos : cam.position, fwd); Sound.listen(cam.position, Math.atan2(-fwd.x, -fwd.z));
  // the look of the picture settles back after every blow
  const L = Gfx.look, d = (r) => Math.exp(-r * rdt); L.chroma *= d(7); L.radial *= d(9); L.flash *= d(9); if (L.flash < 0.002) L.flash = 0; if (L.chroma < 0.0004) L.chroma = 0; const live = P && !P.dead && G.state === 'play'; if (live && P.hp === 1) G.edge('#5a0006', 0.42 + 0.14 * Math.sin(G.time * 6.6)); if (live && P.frenzyT > 0) G.edge('#7a0a02', 0.5); L.edge.x += (look.col.r - L.edge.x) * (look.a > 0 ? damp(7, rdt) : 0); L.edge.y += (look.col.g - L.edge.y) * (look.a > 0 ? damp(7, rdt) : 0); L.edge.z += (look.col.b - L.edge.z) * (look.a > 0 ? damp(7, rdt) : 0); L.edge.w += (look.a - L.edge.w) * damp(5, rdt); look.a = 0; L.sat += ((P && P.dead ? 0.35 : live && P.hp === 1 ? 0.8 : 1) - L.sat) * damp(3, rdt); L.dark += ((G.state === 'dead' ? 0.55 : 0) - L.dark) * damp(2.5, rdt);
  if ((ambT -= rdt) <= 0) { ambT = 0.4; const t = w.t, fr = w.fires.reduce((m, f) => Math.max(m, clamp(1 - Math.hypot(f.x - cam.position.x, f.z - cam.position.z) / 14, 0, 1) * (f.s || 1)), 0); Sound.ambience({ wind: (t.weather && t.weather.k === 'snow' ? 1 : t.weather && t.weather.k === 'rain' ? 0.7 : 0.35) * (1 - 0.7 * roof), rain: t.weather && t.weather.k === 'rain' ? 1 : 0, roof, fire: Math.min(1, fr) }); }
  if (w.t.storm && (stormT -= rdt) <= 0) { stormT = rand(7, 16); G.flash(0.16, '#cfe0ff'); setTimeout(() => Sound.thunder(), rand(500, 1700)); }
  if (document.hidden) return; Gfx.render(rdt); HUD.draw(rdt, sim && G.state !== 'clear' && G.state !== 'dead');
}
G.sim = (t) => { for (let i = 0; i < t * 60; i++) tick2(1 / 60); }; // tests: run ahead without drawing
function tick2(dt) { const P = G.player; if (!P) return; P.mouse(dt); let k = 1; if (G.slowT > 0) { G.slowT -= dt; k = G.slowScale; } if (G.hitstop > 0) { G.hitstop -= dt; return; } step((dt * k) / 2); if (G.player === P) step((dt * k) / 2); if (G.player === P && !P.dead) P.updateCamera(dt); FX.update(dt, G.world); }
function frame(now) { requestAnimationFrame(frame); const rdt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; if (G.manual) return; tick(rdt); }
// A hidden tab gets no animation frames. In a duel your samurai still stands there and can be cut down, so a worker's
// clock (which browsers do not slow down) keeps your side of the fight going until you are back.
let beat = null;
function unseen() {
  const on = document.hidden && G.mode === 'pvp' && G.state === 'play'; if (on && !beat) try { const u = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' })); beat = new Worker(u); URL.revokeObjectURL(u); let t = performance.now(); beat.onmessage = () => { const n = performance.now(), dt = Math.min(0.05, (n - t) / 1000); t = n; if (!document.hidden || G.mode !== 'pvp') { unseen(); return; } if (!G.manual) tick(dt); }; } catch (e) { beat = null; } else if (!on && beat) { beat.terminate(); beat = null; }
}
document.addEventListener('visibilitychange', () => { unseen(); if (G.mode !== 'pvp') Sound.sleep(document.hidden); }); addEventListener('pagehide', () => { if (G.mode === 'pvp') Net.disconnect(); });

// ---------- screens ----------
let screen = null;
let byKeys = false; addEventListener('keydown', (e) => { if (/^(Tab|Enter|Arrow)/.test(e.key)) byKeys = true; }, true); addEventListener('pointerdown', () => { byKeys = false; }, true);
function show(id) { // a key pressed on one screen must not answer the next; and whoever steers the menus by keyboard keeps their place
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); screen = id; document.body.classList.toggle('in-game', !id || id === 'dead'); Input.clear(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); if (id && id !== 'dead' && byKeys) { const b = document.querySelector(`#${id} button:not([disabled])`); if (b) b.focus(); }
}
function buildTitle() {
  const el = $('stages'); el.innerHTML = ''; for (let a = 0; a < 5; a++) { const box = document.createElement('div'); box.className = 'act'; box.innerHTML = `<div class="act-n">ACT ${['I', 'II', 'III', 'IV', 'V'][a]}</div><div class="act-t">${ACTS[a]}</div>`; for (const i of [a * 2, a * 2 + 1]) { const S = STAGES[i], lock = i >= Save.d.unlocked, b = document.createElement('button'); b.className = 'stage' + (lock ? ' locked' : '') + (Save.d.cleared[i] ? ' cleared' : '') + (S.boss ? ' boss' : ''); b.disabled = lock; b.dataset.act = 'stage'; b.dataset.i = i; b.innerHTML = `<span class="num">${NUM[i]}</span><span class="nm">${lock ? '???' : S.name}</span><span class="kj">${lock ? '' : S.kanji + (Save.boss(i) ? ' <i>boss open</i>' : '')}</span><span class="dc">${Save.d.deaths[i] ? '死 ×' + Save.d.deaths[i] : ''}</span>`; box.appendChild(b); } el.appendChild(box); }
  const cur = Math.min(STAGES.length - 1, Save.d.unlocked - 1), done = Save.d.cleared[STAGES.length - 1]; $('continueBtn').textContent = done ? 'The tale is told · walk it again' : Save.d.unlocked > 1 || Save.d.deaths[0] ? `Continue · ${NUM[cur]}  ${STAGES[cur].name}` : 'Begin the tale'; const fb = Save.d.field; $('fieldBest').textContent = fb.score ? `Best: ${fb.score.toLocaleString('en-US')} points, wave ${fb.wave}` : 'How long can you hold it?'; const nm = $('pvpName'), rm = $('pvpRoom'); if (!nm.value) nm.value = recall('rr-name') || ''; if (!rm.value) rm.value = params.get('room') || recall('rr-room') || ''; duelHint();
}
function duelHint() { const h = $('pvpHint'); h.textContent = Net.isOnline() ? 'Same room code, same duel. Without one you fight whoever is around.' : 'Local duels: everyone opens this address on the same network.'; fetch(`${Net.relayHttp()}/status?room=${encodeURIComponent(Net.code(pvpRoom()))}`).then((r) => r.json()).then((d) => { if (d && d.players > 0) h.textContent = `${d.players} samurai in this room right now.`; }).catch(() => {}); if (!Net.isOnline()) fetch(`${Net.relayHttp()}/lan`).then((r) => r.json()).then((d) => { if (d && Array.isArray(d.addresses) && d.addresses.length) h.textContent = 'Friends on your network open: ' + d.addresses.map((a) => `http://${a}:${location.port || 80}`).join('  or  '); }).catch(() => {}); }
let backTo = 'title';
function pause() { if (G.state !== 'play') return; if (G.mode === 'pvp') { G.menuOpen = true; G.inputBlocked = true; } else { if (G.player.dead) return; G.state = 'paused'; Music.muffle('paused'); } Input.releaseAll(); $('btnRestart').style.display = G.mode === 'pvp' ? 'none' : ''; $('btnGround').style.display = G.mode === 'field' ? '' : 'none'; $('btnRestart').textContent = G.mode === 'field' ? 'Start over' : G.atShrine ? 'Back to the shrine' : 'Restart chapter'; $('btnBoss').style.display = G.mode === 'story' && Save.boss(G.stage) ? '' : 'none'; $('btnBoss').textContent = G.atShrine ? 'Restart the whole chapter' : 'Straight to the boss'; $('pauseTitle').textContent = G.mode === 'pvp' ? 'DUEL MENU' : 'PAUSED'; $('btnResume').textContent = 'Resume'; show('pause'); Input.unlock(); }
async function resume() { // browsers refuse to recapture the mouse for about a second after Esc, so keep asking
  if (resume.busy) return; resume.busy = true; $('btnResume').textContent = '…'; let ok = false; for (let i = 0; i < 9 && !ok; i++) { ok = await Input.lock(); if (!ok) await wait(190); } resume.busy = false; if (!ok) { $('btnResume').textContent = 'Click again to resume'; return; } if (G.mode === 'pvp') { G.menuOpen = false; G.inputBlocked = false; } else if (G.state === 'paused') G.state = 'play'; Music.muffle('open'); Input.clear(); show(null); }
function quit() { Net.disconnect(); if (G.mode === 'field' && G.player && !G.player.dead) Field.save(); G.mode = 'story'; G.mods = null; G.menuOpen = false; G.label = ''; G.state = 'title'; Input.unlock(); Music.muffle('open'); Music.want([]); clearEntities(); buildTitle(); show('title'); loadWorld('s' + Math.min(STAGES.length - 1, Save.d.unlocked - 1), STAGES[Math.min(STAGES.length - 1, Save.d.unlocked - 1)]); Music.play('title'); }
Input.onUnlock = () => { if (G.state === 'play' && !(G.mode === 'pvp' && G.menuOpen)) pause(); };

// ---------- duels ----------
const pvpMsg = (t) => { $('pvpMsg').textContent = t; };
function pvpRoom() { return (($('pvpRoom').value || params.get('room') || 'public').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 21)) || 'public'; }
function joinPvp() { Sound.init(); if (!Net.available()) { pvpMsg('Online duels need a server: run "npm start" in the game folder, then open http://localhost:3000.'); return; } Input.lock(); const name = ($('pvpName').value || '').trim().slice(0, 16) || 'Ronin', room = pvpRoom(); store('rr-name', name); store('rr-room', room === 'public' ? '' : room); pvpMsg('Connecting…'); Net.connect(name, room, (w) => { pvpMsg(''); startPvp(w.map); }, (e) => { Input.unlock(); pvpMsg(e); }); }
function spawnPoint() { // far from everyone; and as long as nobody knows where anybody is, each to their own corner
  const P = G.world.spawnPts.length ? G.world.spawnPts : [G.world.start]; let b = P[0], bd = -1; for (const s of P) { let d = P.indexOf(s) === Net.id % P.length ? 64 : 60; for (const r of Net.remotes.values()) if (!r.dead) d = Math.min(d, Math.hypot(r.pos.x - s.x, r.pos.z - s.z)); d += Math.random() * 3; if (d > bd) { bd = d; b = s; } } return b;
}
function respawn() { const s = spawnPoint(), A = G.world.circles[0]; if (G.player) G.player.dispose(); FX.clear(); const yaw = s.yaw === undefined ? yawOf(A.x - s.x, A.z - s.z) : s.yaw; const fem = Settings.body === 'f'; G.player = new Player(s.x, s.z, yaw, playerStyle(Net.color, fem), (fem ? 'playerF' : 'player') + Net.color); G.player.invuln = 1.6; if (G.carry) { const c = G.carry; G.carry = null; G.player.resume(c); if (c.hp < G.player.maxHp || c.cracks) FX.text(null, 'THE ABYSS HEALS NOTHING', '#9fb4c8', 22, { font: 'mincho', y: 0.2, life: 2 }); } G.killedBy = null; G.inputBlocked = G.menuOpen; Input.clear(); }
function startPvp(map) { G.carry = null; const n = PVP_MAPS.length, i = ((map % n) + n) % n; G.mode = 'pvp'; G.mods = null; G.pvpMap = i; G.label = ''; G.state = 'loading'; for (const r of Net.remotes.values()) { r.ready = false; r.snaps.length = 0; } show(null); loadWorld('p' + i, PVP_MAPS[i]).then((ok) => { if (!ok || G.mode !== 'pvp') return; clearEntities(); respawn(); G.state = 'play'; G.menuOpen = false; G.inputBlocked = false; if (!Input.locked && !Input.free) pause(); HUD.say(PVP_MAPS[i].kanji, PVP_MAPS[i].name.toUpperCase(), '#ffe9c0', 2.6); if (Music.current !== 'duel') Music.play('duel'); }); }

// ---------- input that is not fighting ----------
function back() { Menu.hush(); if (backTo === 'title') { buildTitle(); Music.want([]); if (Music.current !== 'title') Music.play('title'); } if (G.state === 'paused') Music.muffle('paused'); show(backTo); }
const actions = {
  resume, restart: again, field: grounds, ground: (e) => takeGround(+e.dataset.i), boon: (e) => Field.pick(+e.dataset.i), quit, next: () => begin(Math.min(STAGES.length - 1, G.stage + 1)), continue: () => begin(Math.min(STAGES.length - 1, Save.d.unlocked - 1)), stage: (e) => begin(+e.dataset.i), storyGo: () => { if (G.state === 'story') startStage(G.storyStage, 'shrine'); }, storyRoad: () => { if (G.state === 'story') startStage(G.storyStage); }, toBoss: () => startStage(G.stage, G.atShrine ? null : 'shrine'), sound: () => { Sound.toggleMute(); Menu.settings(); }, body: (e) => { Settings.body = e.dataset.body === 'f' ? 'f' : 'm'; Settings.save(); Menu.who(); }, gore: () => { Settings.gore = !Settings.gore; Settings.save(); Menu.settings(); }, invert: () => { Settings.invertY = !Settings.invertY; Settings.save(); Menu.settings(); }, full: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { if (navigator.keyboard && navigator.keyboard.lock) return navigator.keyboard.lock(['Escape']); }).catch(() => {}); }, quality: (e) => { Settings.quality = e.dataset.q; Settings.save(); Gfx.autoTier = null; Gfx.applyQuality(); Menu.settings(); }, line: (e) => { Settings.direct = e.dataset.line; Settings.save(); Menu.settings(); }, bind: (e) => Menu.listen(e.dataset.bind), bindReset: () => Menu.resetKeys(),
  pvp: joinPvp, vote: (e) => Net.vote(+e.dataset.i), help: () => { backTo = screen; Menu.words(); show('help'); }, settings: () => { backTo = screen; Menu.settings(); show('settings'); if (G.state === 'paused') Music.muffle('open'); }, credits: () => { backTo = screen; show('credits'); }, musicRoom: () => { backTo = screen; Menu.music(); show('music'); }, back, trackPlay: (e) => { if (Music.current === e.dataset.track) Music.stop(0.4); else Music.play(e.dataset.track, { fade: 0.4 }); Menu.music(); }, trackTurn: () => Menu.turn(Music.current), retry: () => { if (G.uiT > 0.4) again(); },
};
document.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (!a) return; Sound.init(); Sound.click(); if (!byKeys && a.blur) a.blur(); actions[a.dataset.act](a); });
$('game').addEventListener('click', () => { if (G.state === 'play' && !Input.locked && !G.menuOpen) Input.lock(); }); for (const id of ['pvpName', 'pvpRoom']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); joinPvp(); } });
document.addEventListener('fullscreenchange', () => { if (screen === 'settings') Menu.settings(); });
addEventListener('blur', () => { if (G.mode !== 'pvp' && !Input.free) pause(); });
function keys() {
  if (Cine.on && G.state === 'play' && Input.take('Space', 'Enter', 'Mouse0', 'KeyE')) Cine.skip();
  if (Input.take('KeyM')) { Sound.init(); Sound.toggleMute(); if (screen === 'settings') Menu.settings(); } const esc = Input.take('Escape', 'KeyP');
  if (G.state === 'play') { if (esc) { if (G.menuOpen) resume(); else pause(); } else if (G.mode === 'pvp') { Input.take('KeyR'); if (Input.take('KeyT') && !G.menuOpen) Net.taunt(); } else if (Input.take('KeyR')) again(); else if (Input.take('KeyT') && G.player && !G.player.dead) { if (G.player.chiburi()) return; G.player.tauntT = 0.9; Sound.whoosh(0); FX.text(null, pick(BARKS.aggro), '#fff', 15, { bubble: true, y: 0.2, life: 1.2 }); } }
  else if (G.state === 'paused') { if (esc && screen !== 'pause') back(); else if (esc) resume(); else if (Input.take('KeyR')) again(); } else if (G.state === 'dead') { if (G.uiT > 0.35 && Input.take('KeyR', 'Space', 'Enter', 'Mouse0')) again(); else if (esc) quit(); } else if (G.state === 'clear') { if (G.uiT > 0.6 && screen === 'clear' && Input.take('Enter', 'Space')) begin(G.stage + 1); } else if (G.state === 'story') { if (G.uiT > 0.4 && Input.take('Enter', 'Space')) startStage(G.storyStage, 'shrine'); else if (esc) quit(); } else if (G.state === 'title' && esc && screen !== 'title') back();
}

// ---------- start ----------
function stopped(why) { // nothing more to be done from in here
  curtain.className = 'on stop'; curtain.textContent = ''; const p = document.createElement('p'), b = document.createElement('button'); p.textContent = why; b.textContent = 'Reload'; b.onclick = () => location.reload(); curtain.append(p, b);
}
function boot() {
  Save.load(); if (params.has('test')) { Input.free = true; window.RR = { PVP_MAPS, startPvp, respawn, G, Gfx, U, FX, Input, Settings, Save, Net, HUD, Sound, Music, THREE, startStage, begin, tick, step, reset, loadWorld, makeEnemy, makeBoss, STAGES, Field, startField }; } if (params.has('q')) Settings.quality = params.get('q');
  try { Gfx.init($('game')); } catch (e) { stopped('This game needs WebGL 2. Turn on hardware acceleration in your browser, then reload.'); throw e; }
  $('game').addEventListener('webglcontextlost', () => { if (G.mode === 'pvp') Net.disconnect(); G.manual = true; Sound.sleep(true); Input.unlock(); show(null); document.body.classList.remove('in-game'); stopped('The graphics driver restarted, and took the game with it. Your progress is saved.'); }); FX.init(Gfx.scene); HUD.init($('hud')); Menu.init(); HUD.extra = (...a) => (G.mode === 'field' ? Field.hud(...a) : Net.hud(...a)); Input.init($('game')); requestAnimationFrame(frame);
  document.body.classList.remove('booting');
  const first = () => { Sound.init(); if (G.state === 'title' && !Music.current) Music.play('title'); removeEventListener('pointerdown', first); removeEventListener('keydown', first); }; addEventListener('pointerdown', first); addEventListener('keydown', first);
  // developer shortcuts: ?stage=3   ?stage=2&boss   ?room=code   ?relay=host:port
  const n = parseInt(params.get('stage'), 10); if (n >= 1 && n <= STAGES.length) { const i = n - 1; G.stage = i; G.state = 'loading'; show(null); loadWorld('s' + i, STAGES[i]).then((ok) => { if (!ok) return; let at = null; const A = G.world.arena; if (params.has('boss') && A) { const p = G.world.path.filter((q) => Math.hypot(q.x - A.x, q.z - A.z) > A.r + 0.5).pop(); at = { x: p.x, z: p.z, yaw: yawOf(A.x - p.x, A.z - p.z) }; } startStage(i, at); if (!Input.free) pause(); }); return; }
  const c = Math.min(STAGES.length - 1, Save.d.unlocked - 1); G.state = 'title'; buildTitle(); show('title'); loadWorld('s' + c, STAGES[c]); if (!$('game').requestPointerLock || (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) $('needMouse').hidden = false;
}
boot();
void TAU;
