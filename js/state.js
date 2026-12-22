// The running game, shared by every module. game.js fills in the behaviour.
export const G = {
  mode: 'story', state: 'boot', stage: 0, pvpMap: 0, world: null, player: null, foes: [], shots: [], corpses: [], boss: null,
  time: 0, stageTime: 0, kills: 0, hitstop: 0, slowT: 0, slowScale: 1, wind: null, mods: null, bossIntro: 0, bossDeadT: -1, lastHitBy: '', killedBy: null, mapCard: 0, uiT: 0, hint: 0,
  menuOpen: false, attackers: new Set(), arrows: [], // arrows: off-screen warnings for the HUD
  // freeze both fighters for a few frames on contact
  stop(t) { this.hitstop = Math.max(this.hitstop, t); },
  // slow motion is local, so it stays off in online duels (it would desync your own samurai)
  slowmo(scale, t) { if (this.mode === 'pvp') return; this.slowScale = scale; this.slowT = Math.max(this.slowT, t); },
};
