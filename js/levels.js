// The campaign: five acts, two chapters each. A road chapter ends at a gate; the next one ends in that act's boss arena.
// build(b) lays the path down with the Builder in world.js. Offsets are metres along and across the latest stretch.
const STONE = { stone: '#6f757c', wood: '#3a2920', wood2: '#4a3529', rock: '#4a5058', torii: '#b0281c', roof: '#23282e', lamp: '#ffb060', plaster: '#b9b1a2' };
const c = (o) => Object.assign({}, STONE, o);

export const THEMES = {
  road: { // sunset over a burned village
    style: { ink: 0.6, inkCol: '#2c120a', bands: 6, bandK: 0.32, paper: 0.4, border: 0.25, b: '#f4dcb4' }, paper: '#ff9a4a',
    skyTop: '#2a1c4a', skyMid: '#9c4560', skyBot: '#ffb066', moon: '#ffdca0', moonK: 3, moonSize: 0.075, far: '#7d4460', near: '#2c1630', rim: '#ffb078', stars: 0.15, clouds: 0.62, sunDir: [-0.42, 0.24, -0.88], light: '#ffb273', lightK: 5.2,
    fog: '#a8586a', fogK: 0.62, fogSun: '#ff9a50', fogSunK: 1.1, fogD: 0.012, fogH: 0.10, amb: '#8a6a9a', ambG: '#4a2c28', ambK: 1.9, lamp: '#ff9a48', gradeS: '#eee2ff', gradeL: '#fff0dc', exposure: 1.15, sat: 1.12, shafts: 0.8, wind: [0.9, 0, 0.5],
    ground: '#6a5530', path: '#8a6a52', rock: '#7a5c56', scorch: 0.9, hill: 4.4, leaf: ['#c2662c', '#a84a22'], thru: 1.3, c: c({ stone: '#7d6c68', rock: '#6a5450' }), banner: '#6a1a1c',
    plants: [['dead', 0.10, 1.6, 16, 0.8, 1.3], ['maple', 0.07, 3, 24, 0.9, 1.4], ['rock', 0.16, 0.6, 16], ['fence', 0.05, 0.5, 1.2, 1, 1], ['grave', 0.035, 0.9, 4], ['brokenPost', 0.03, 0.4, 3]], grass: { kind: 'tuft', root: '#3a2c14', tip: '#c09a4a', d: 2.6 }, weather: { k: 'ember', n: 420, col: '#ff7a2a', size: 0.035, glow: 4 } },
  ruins: { // moonlit drowned temple
    style: { lift: 1.08, ink: 0.32, inkCol: '#03141a', paper: 0.12 }, paper: '#bfe8dc', beamK: 1.5, adapt: 0.7,
    skyTop: '#04161e', skyMid: '#0f4650', skyBot: '#4aa8a4', moon: '#f2fff8', moonK: 2.6, moonSize: 0.085, far: '#2b7f80', near: '#0b3a42', rim: '#a8f0de', stars: 0.9, clouds: 0.45, sunDir: [0.42, 0.42, -0.8], light: '#c2f0ea', lightK: 4.2,
    fog: '#2b7a78', fogK: 0.55, fogSun: '#b0fff0', fogSunK: 0.75, fogD: 0.013, fogH: 0.13, amb: '#4f98a4', ambG: '#1f3a30', ambK: 2.0, lamp: '#ffc070', gradeS: '#dff6ff', gradeL: '#f6fff0', exposure: 1.2, sat: 1.12, shafts: 0.8,
    ground: '#4a6a34', path: '#5f7a72', rock: '#547078', pave: 1, wet: 0.3, hill: 4.6, water: -7.5, drop: 26, waterCol: '#052024', leaf: ['#7aa840', '#4f8a48'], thru: 1.2, c: c({ stone: '#7c9490', rock: '#4c666a', roof: '#24403f' }), banner: '#1c4a52',
    plants: [['column', 0.05, 0.7, 7], ['pine', 0.08, 3, 22], ['maple', 0.06, 3, 18, 0.8, 1.2], ['rock', 0.14, 0.6, 16], ['stoneLantern', 0.02, 0.7, 1.6, 1, 1]], grass: { kind: 'tuft', root: '#16301a', tip: '#a8c860', d: 3 }, weather: { k: 'firefly', n: 260, col: '#c8ff80', size: 0.05, glow: 5 } },
  foothills: { // a gold-leaf screen: charred black hills and a road of pale ash under a sky of beaten gold. Only fire, blood and the soldiers are red
    style: { lift: 0.9, ink: 0.8, inkCol: '#0a0706', duo: 0.15, a: '#0c0a0a', m: '#a87a30', b: '#fff0b8', red: 1, keep: [0.2, 0.4], paper: 0.45, foil: 1.15 }, paper: '#ffd98a', caveAmb: 0.62, adapt: 0.8, caveMat: { ground: '#5a5048', path: '#8a7e72', rock: '#5a4e46' },
    skyTop: '#d67c12', skyMid: '#ffa832', skyBot: '#ffdc8c', moon: '#fff4d8', moonK: 3, moonSize: 0.09, far: '#e09838', near: '#241a12', rim: '#ffd490', stars: 0, clouds: 0.15, sunDir: [0.62, 0.34, -0.66], light: '#fff0d8', lightK: 5.4,
    fog: '#f09c38', fogK: 0.85, fogSun: '#ffb44a', fogSunK: 0.5, fogD: 0.0055, fogH: 0.09, amb: '#8c90a4', ambG: '#2a2628', ambK: 1.25, envK: 0.2, lamp: '#ff9a48', gradeS: '#eae8f2', gradeL: '#fff6e4', exposure: 1.45, sat: 1.08, shafts: 0.3, wind: [1.1, 0, -0.4],
    ground: '#1e1d20', path: '#a29c96', rock: '#1b1a1d', hill: 6.5, rough: 1.5, leaf: ['#3a2a1c', '#241a14'], c: c({ stone: '#6a6260', rock: '#2a2728' }), banner: '#b8241a',
    troops: { spear: { gi: '#241a1a', hakama: '#1c1618', armor: '#b52a1c', trim: '#e0ae4a', cord: '#e0ae4a', kasa: '#a8241a' }, archer: { gi: '#7a1c16', hakama: '#1c1618', armor: '#b52a1c', trim: '#e0ae4a', cord: '#e0ae4a' }, samurai: { gi: '#2a1618', armor: '#b8281e', helm: '#8e1c16' }, heavy: { gi: '#1c1416', armor: '#8e1c16', trim: '#e8b84a', helm: '#b88a30', cord: '#e8b84a' } },
    plants: [['dead', 0.12, 1.6, 20, 0.8, 1.4], ['rock', 0.34, 0.5, 18, 0.8, 2.2], ['stump', 0.03, 0.7, 5], ['banner', 0.02, 0.5, 1.4, 1, 1]], grass: { kind: 'tuft', root: '#0e0a08', tip: '#9a7434', d: 1.4 }, weather: { k: 'ash', n: 620, col: '#241c18', size: 0.028 } },
  ember: { // a pass over living fire
    style: { lift: 1.4, ink: 0.25, inkCol: '#0a0202', duo: 0.72, a: '#090203', m: '#b03810', b: '#ffd98a', red: 0.25, bands: 7, bandK: 0.35, paper: 0.2 }, lava: -6.5, caveAmb: 0.34, adapt: 0.4,
    skyTop: '#1a080c', skyMid: '#7a2a20', skyBot: '#f07a3e', moon: '#ffd9a0', moonK: 2.6, moonSize: 0.08, far: '#8a3326', near: '#2a0e10', rim: '#ffa060', stars: 0.1, clouds: 0.7, sunDir: [-0.52, 0.36, -0.78], light: '#ffae78', lightK: 4.4,
    fog: '#8a3220', fogK: 0.72, fogSun: '#ff7a34', fogSunK: 1.1, fogD: 0.016, fogH: 0.08, amb: '#96606a', ambG: '#7a2c18', ambK: 1.9, lamp: '#ff9a50', gradeS: '#f4e4ec', gradeL: '#fff0dc', exposure: 1.12, sat: 1.1, shafts: 0.7, wind: [0.5, 0, 0.9],
    ground: '#3c302c', path: '#5e4844', rock: '#54403e', ember: 1, scorch: 0.8, hill: 7, rough: 1.6, drop: 30, leaf: ['#d86a24', '#b84a1c'], c: c({ stone: '#6a5552', rock: '#4a3836' }), banner: '#7a1a12', lantern: 'fire',
    plants: [['dead', 0.07, 1.8, 18, 0.8, 1.2], ['rock', 0.36, 0.5, 16, 0.8, 2.4], ['torii', 0.006, 5, 8, 0.8, 1]], grass: { kind: 'tuft', root: '#2a1410', tip: '#a86a30', d: 0.8 }, weather: { k: 'ember', n: 900, col: '#ff6a1a', size: 0.04, glow: 5 } },
  steps: { // pink dusk on snow
    style: { lift: 1.75, ink: 1, inkCol: '#0e0e12', duo: 1, a: '#0f0f13', m: '#a2a3a6', b: '#fbf8f0', red: 1, keep: [0.2, 0.42], paper: 0.75, border: 1 }, paper: '#fff2dc', adapt: 0.7,
    skyTop: '#2c3a72', skyMid: '#b86a90', skyBot: '#ffd2a8', moon: '#fff0d0', moonK: 3, moonSize: 0.07, far: '#9a86b8', near: '#443e6c', rim: '#ffd0c0', stars: 0.2, clouds: 0.5, sunDir: [0.55, 0.28, -0.78], light: '#ffc8a4', lightK: 4.2,
    fog: '#a884a8', fogK: 0.72, fogSun: '#ffc09a', fogSunK: 0.95, fogD: 0.013, fogH: 0.06, amb: '#8492cc', ambG: '#6a6488', ambK: 1.7, lamp: '#ffb070', gradeS: '#e6e6ff', gradeL: '#fff4e6', exposure: 0.95, sat: 1.1, shafts: 0.7, wind: [1.2, 0, 0.3],
    ground: '#5c5c50', path: '#7a7478', rock: '#6a6a80', snow: 1, hill: 5.5, leaf: ['#3e5c4c', '#4a6652'], c: c({ stone: '#82829a', rock: '#606078' }), banner: '#5a2a5c',
    plants: [['pine', 0.2, 1.4, 24, 0.8, 1.5], ['rock', 0.18, 0.6, 16, 0.8, 1.8], ['stoneLantern', 0.03, 0.6, 1.4, 1, 1], ['torii', 0.004, 5, 8, 0.8, 1]], grass: { kind: 'tuft', root: '#6a6a78', tip: '#e8e4ee', d: 0.7 }, weather: { k: 'snow', n: 1100, col: '#ffffff', size: 0.032 } },
  peaks: { // high, cold, blue
    style: { ink: 0.75, inkCol: '#08183c', duo: 0.94, a: '#071636', m: '#3c70ae', b: '#f2f4ea', red: 1, bands: 6, bandK: 0.6, paper: 0.5, border: 0.35 }, caveAmb: 0.4, adapt: 0.5, caveMat: { ground: '#6a86a4', path: '#8aa8c4', rock: '#7d9cbc' },
    skyTop: '#10284c', skyMid: '#4274a8', skyBot: '#b0dcea', moon: '#ffffff', moonK: 2.4, moonSize: 0.09, far: '#7c9fc0', near: '#2f4a6c', rim: '#e8f6ff', stars: 0.5, clouds: 0.55, sunDir: [-0.5, 0.44, -0.74], light: '#dcecff', lightK: 4.4,
    fog: '#7aa4c4', fogK: 0.72, fogSun: '#e0f4ff', fogSunK: 0.66, fogD: 0.011, fogH: 0.05, amb: '#7a9cd0', ambG: '#5a6a88', ambK: 1.8, lamp: '#ffd090', gradeS: '#e0ecff', gradeL: '#fbfdff', exposure: 0.92, sat: 1.08, shafts: 0.7, wind: [2.2, 0, 0.7],
    ground: '#565c60', path: '#74767c', rock: '#66748c', snow: 1, hill: 7, rough: 1.5, drop: 40, leaf: ['#33544e', '#406058'], c: c({ stone: '#7c889e', rock: '#56647c' }), banner: '#24344e',
    plants: [['pine', 0.09, 1.6, 20, 0.7, 1.2], ['rock', 0.32, 0.5, 18, 0.8, 2.4], ['banner', 0.02, 0.4, 1.2, 1, 1]], grass: { kind: 'tuft', root: '#6a7480', tip: '#e4ecf6', d: 0.4 }, weather: { k: 'snow', n: 1500, col: '#ffffff', size: 0.032 } },
  woods: { // bamboo and lanterns nobody lit
    style: { ink: 0.45, inkCol: '#020c08', bands: 5, bandK: 0.42, paper: 0.15 }, paper: '#ffb858', lampK: 1.7, adapt: 0.4,
    skyTop: '#03120f', skyMid: '#0f4032', skyBot: '#3a8a60', moon: '#f2ffe0', moonK: 2.6, moonSize: 0.07, far: '#1f6a4a', near: '#0a2c22', rim: '#8fe0a0', stars: 0.6, clouds: 0.35, sunDir: [0.36, 0.56, -0.74], light: '#f0ffd8', lightK: 4.4,
    fog: '#1f5f58', fogK: 0.55, fogSun: '#d8ffc0', fogSunK: 0.7, fogD: 0.017, fogH: 0.11, amb: '#5a8a9c', ambG: '#2c3c30', ambK: 1.7, lamp: '#ffb050', gradeS: '#def6ea', gradeL: '#fafff0', exposure: 1.25, sat: 1.12, shafts: 1.1,
    ground: '#46602c', path: '#6a6248', rock: '#506a5c', hill: 3.6, culm: '#7a9a46', leaf: ['#78a63e', '#5f9238'], thru: 1.5, lantern: 'paperLantern', c: c({ stone: '#6c8276', rock: '#485e54' }), banner: '#7a2a1c',
    plants: [['bamboo', 1.5, 0.7, 15, 0.8, 1.3], ['bamboo', 0.7, 6, 30, 0.9, 1.4], ['rock', 0.1, 0.5, 10], ['foxStatue', 0.014, 0.7, 1.6, 1, 1], ['paperLantern', 0.035, 0.5, 4, 1, 1]], grass: { kind: 'tuft', root: '#1a3214', tip: '#8abe50', d: 3 }, weather: { k: 'firefly', n: 420, col: '#ffe070', size: 0.05, glow: 5 } },
  shrine: { // violet night, cherry blossom
    style: { ink: 0.6, inkCol: '#e2b45c', duo: 0.4, a: '#0b0618', m: '#6a3ca8', b: '#ffe6f4', red: 1, paper: 0.1 }, paper: '#f2b8ff', adapt: 0.5,
    skyTop: '#0f0a28', skyMid: '#442c80', skyBot: '#9a5cc4', moon: '#fff0ff', moonK: 2.8, moonSize: 0.1, far: '#6a42a0', near: '#241644', rim: '#f0b0ff', stars: 1, clouds: 0.42, sunDir: [-0.34, 0.46, -0.82], light: '#f2d8ff', lightK: 4.4,
    fog: '#5a3a90', fogK: 0.62, fogSun: '#ffb8f0', fogSunK: 0.55, fogD: 0.0105, fogH: 0.1, amb: '#8878c8', ambG: '#4a3458', ambK: 1.9, lamp: '#ffb868', gradeS: '#eee2ff', gradeL: '#fff2fa', exposure: 1.15, sat: 1.12, shafts: 0.8,
    ground: '#4a4860', path: '#7a6e84', rock: '#60587c', pave: 1, hill: 4, leaf: ['#ffb4d4', '#ff94c2'], thru: 0.7, c: c({ stone: '#8a84a0', rock: '#5a5474', torii: '#c42c1e' }), banner: '#6a1f5a',
    plants: [['sakura', 0.15, 2, 22, 0.9, 1.5], ['rock', 0.1, 0.6, 14], ['stoneLantern', 0.04, 0.6, 1.4, 1, 1], ['foxStatue', 0.012, 0.6, 1.4, 1, 1]], grass: { kind: 'tuft', root: '#2c2444', tip: '#c080b4', d: 2.4 }, weather: { k: 'petal', n: 520, col: '#ffb8d6', size: 0.07 } },
  wall: { // storm at the outer wall
    style: { lift: 1.3, ink: 0.7, inkCol: '#030508', duo: 0.92, a: '#04060b', m: '#566274', b: '#e6ecf2', red: 1, paper: 0.18 }, paper: '#ffc47a', adapt: 0.9,
    skyTop: '#0a0e18', skyMid: '#263246', skyBot: '#5c6c86', moon: '#dfe8f5', moonK: 1.4, moonSize: 0.06, far: '#3c4a66', near: '#182030', rim: '#9fb0c8', stars: 0, clouds: 0.95, sunDir: [-0.4, 0.6, -0.66], light: '#bccfec', lightK: 3.2,
    fog: '#3e4c64', fogK: 0.72, fogSun: '#8aa0c4', fogSunK: 0.7, fogD: 0.018, fogH: 0.06, amb: '#7088b0', ambG: '#384050', ambK: 2.2, lamp: '#ff9a48', gradeS: '#e0eaff', gradeL: '#fff8ee', exposure: 1.3, sat: 1.04, shafts: 0.35, wind: [2.6, 0, 1.2], storm: true,
    ground: '#434e44', path: '#585c64', rock: '#545c6c', wet: 1, pave: 1, hill: 5, leaf: ['#3e5444', '#4a5e4a'], lantern: 'fire', c: c({ stone: '#6a7282', rock: '#4c5464' }), banner: '#7a1418',
    plants: [['pine', 0.09, 3, 24, 0.8, 1.3], ['rock', 0.2, 0.6, 16, 0.8, 1.8], ['banner', 0.07, 0.4, 1.4, 1, 1], ['fence', 0.03, 0.5, 1, 1, 1], ['barrel', 0.03, 0.5, 2, 1, 1]], grass: { kind: 'tuft', root: '#1e2824', tip: '#6e8070', d: 1.8 }, weather: { k: 'rain', n: 1500, col: '#a8c0e0' } },
  castle: { // the blood moon
    style: { lift: 1.12, ink: 0.6, inkCol: '#060102', duo: 0.42, a: '#070102', m: '#8a1812', b: '#ffdf9c', red: 1, bands: 6, bandK: 0.25 }, paper: '#ffb45a', adapt: 0.85,
    skyTop: '#1a0408', skyMid: '#5e1216', skyBot: '#b8332a', moon: '#ff6a58', moonK: 3.4, moonSize: 0.15, far: '#6a1a1a', near: '#22080a', rim: '#ff7a5a', stars: 0.25, clouds: 0.6, sunDir: [0.24, 0.4, -0.88], light: '#ffb49c', lightK: 4.6,
    fog: '#5a2028', fogK: 0.6, fogSun: '#ff5a40', fogSunK: 0.4, fogD: 0.009, fogH: 0.08, amb: '#74687e', ambG: '#443034', ambK: 1.9, lamp: '#ffa050', gradeS: '#f2e2ea', gradeL: '#fff2e8', exposure: 1.2, sat: 1.08, shafts: 0.8, wind: [1.0, 0, 0.3],
    ground: '#4a3a34', path: '#665658', rock: '#5c4a4c', pave: 1, wet: 0.35, hill: 5, leaf: ['#b0221c', '#8a1816'], thru: 1, lantern: 'fire', c: c({ stone: '#7a686a', rock: '#54444a', roof: '#1e1a1e', plaster: '#a89a90' }), banner: '#8a0f12',
    plants: [['maple', 0.08, 3, 22, 0.8, 1.3], ['dead', 0.03, 2, 14], ['rock', 0.1, 0.6, 14], ['banner', 0.09, 0.4, 1.4, 1, 1], ['stoneLantern', 0.03, 0.5, 1.4, 1, 1]], grass: { kind: 'tuft', root: '#2a1614', tip: '#9a6a44', d: 1.4 }, weather: { k: 'ash', n: 520, col: '#ff9a80', size: 0.03 } },
};

export const ACTS = ['Ashes', 'Embers', 'The Climb', 'Foxfire', 'Blood Moon'];
export const STAGES = [
  {
    name: 'The Burned Road', kanji: '焼け道', theme: 'road',
    story: [
      'You were the worst student the Harukaze dojo ever had. Master Harukaze said so often, and fondly.',
      'The night the Shogun\'s men came, you were out buying noodles. You came home to embers, a broken gate, and your master\'s sword hand closed around nothing.',
      'They took the Moonless Scroll: the one technique he never taught anyone. You take the road after them, with a borrowed blade and no plan at all.',
    ],
    build(b) {
      b.go(26, { turn: 14 }).lantern(10).sign(7, 'WASD to move, SPACE to jump. Press SPACE again in mid-air to double jump.').sign(18, 'LEFT CLICK cuts. Flick the mouse as you click and the blade follows your hand.', 2.6).item('hut', 20, 11, { ry: 1.2 }).item('hut', 6, -14, { ry: -1.4 });
      b.go(20, { turn: -20, w: 5 }).foe('samurai', 13, 0, { hp: 3 }).lantern(5, -4).item('hut', 12, -13, { ry: -1.8 }).sign(3, 'He WILL glint before he strikes. RIGHT CLICK at that moment is a PERFECT PARRY: it cracks his blade. Holding it only blocks, and drains your ki.');
      b.go(6, { L: -1, R: -1, w: 3 }).sign(3, 'SHIFT dashes the way you are moving. Nothing can touch you while you dash.').gap(4).go(8, { L: 1, R: 1, w: 4, turn: -6 }).foe('samurai', 5, 1, { hp: 3 });
      // the fire is still at work
      b.go(16, { w: 3.4 }).sign(1, 'The fire breathes. Go when it is low, or dash straight through.', 2.6).rig('blaze', 6, 0, { w: 9, d: 1.5, period: 3.4, dur: 1.5 }).rig('blaze', 12, 0, { w: 9, d: 1.5, period: 3.4, dur: 1.5, phase: 1.7 }).item('bales', 9, -3.4).item('crate', 14, 3.2);
      b.go(5, { w: 3.6 }).sign(2, 'Barred from inside. F kicks. It will not hurt a man much, but it opens doors.', -2.4);
      b.room(8.4, 15, { kit: 'burnt', H: 3.2, door: 'barred', win: 'LR', winK: 'open', holes: [[5, 1.6, 1.3], [11, -1, 1.7]], roof: 'none' }).rig('blaze', 3.5, -2, { w: 3, d: 2.2, period: 1, dur: 1, y: b.y + 3.35 }).rig('blaze', 11.5, 2, { w: 3, d: 2.2, period: 1, dur: 1, y: b.y + 3.35 }).rig('blaze', 3, 3.3, { w: 1.6, d: 4, period: 1, dur: 1 }).rig('beam', 6, 0, { l: 7.6 }).rig('blaze', 9.4, -2.1, { w: 4, d: 1.3, period: 2.8, dur: 1.4 }).foe('samurai', 10, 1.6, { hp: 3 }).rig('beam', 12.2, 0, { l: 7.6 }).item('tansu', 7.6, 3.7, { ry: -1.57 }).item('bales', 13, -3.2).item('futon', 8, -3, { ry: 0.3 });
      b.go(18, { turn: 16, rise: 1.6, w: 4.5 }).foe('archer', 15, -2).foe('samurai', 11, 2).item('hut', 14, 12, { ry: 1.7 }).sign(4, 'Archers: a clean cut knocks the arrow down. A perfect parry sends it back.');
      b.go(13, { turn: 10, w: 4 }).spikes(8, -3.2, 2.4, 3).spikes(8, 3.2, 2.4, 3).foe('samurai', 8, 0, { hp: 3 }).sign(2, 'A kick shoves hard. Spikes, fires and cliffs do the rest.');
      b.go(5).ledge(1.3).go(4).ledge(1.3).sign(1, 'Too high? Jump at a wall and hold E to drive your blade into it. SPACE vaults you over.').go(8, { turn: -16, rise: 0.6 }).foe('archer', 7, 2);
      b.go(5, { L: -1, R: -1, w: 3.4 }).gap(8, [[4, 0.6, 1.4, -0.2]]).go(16, { L: 1, R: 1, w: 5, turn: -14 }).foe('samurai', 9, -1.5).foe('samurai', 12, 1.8).sign(2, 'HOLD left click to sheathe and charge an IAI. Release to cut straight through them. Costly, slow, lethal.');
      b.go(16, { turn: 12, w: 4.5 }).shrine(7).lantern(3, -3.6).lantern(12, -3.6).sign(3, 'Shrines heal you once. Dying restarts the WHOLE chapter, unless you killed everyone in it: then the last shrine before a boss remembers you.').sign(13, 'Kills and perfect parries fill BLOODLUST. When it is full, Q starts a FRENZY: you hit harder, and so does everything that hits you.');
      b.go(4).ambush(12, [[['samurai', { hp: 3 }], ['samurai', { hp: 3 }]], [['archer'], ['samurai'], ['samurai', { hp: 3 }]]]).ring('hut', 3, 17, { a: 0.6 });
      b.go(20, { turn: -10 }).lanterns(5).lanterns(12).gate(16).go(14);
    },
  },
  {
    name: 'Moonlit Ruins', kanji: '月の遺跡', theme: 'ruins', boss: 'ronin',
    story: [
      'The trail runs through the drowned temple where you both trained as children.',
      'Someone opened the dojo gate from the inside that night. Only one other student knew where the scroll was kept.',
      'Kaito always was better than you. He is waiting where the moon comes through the roof, and he is not sorry.',
    ],
    line: 'You were supposed to stay out for noodles.',
    build(b) {
      b.go(20, { turn: -12 }).lanterns(6).sign(13, 'Crack a blade enough times and it SHATTERS. Then walk up and cut: EXECUTION.').item('torii', 17, 0, { s: 1.25 });
      b.go(15, { turn: -10, w: 5 }).foe('samurai', 11, 0).item('column', 6, 4.6, { t: 5 }).item('column', 6, -4.6, { t: 3, broken: true }).item('column', 12, 4.6, { t: 4, broken: true }).item('column', 12, -4.6, { t: 5 });
      // down into the water
      b.go(14, { rise: -3.6, steps: true, w: 3.2 }).lanterns(2, 3).room(12, 24, { kit: 'crypt', H: 4.6, dw: 2.6, dh: 2.8, exit: 'L', exitAt: 20.5, water: 0.34, holes: [[6.5, -2, 1.7], [13.5, 2.4, 2.1], [20, -2.4, 1.5]], pillars: [[5, -3.4, 0.24], [5, 3.4, 0.24], [10, -3.4, 0.24], [10, 3.4, 0.24], [15, -3.4, 0.24], [15, 3.4, 0.24]] }).zone('wade', 12, 0, 12, 24).foe('samurai', 9, -1.5).foe('samurai', 15, 1.4).foe('archer', 21, 3.6).item('bones', 12, 4.6).item('bones', 3, -4.8).item('stoneLantern', 1.4, 4.6).item('stoneLantern', 22.4, 5);
      b.room(8, 14, { kit: 'crypt', H: 3.8, dw: 2.6, dh: 2.8, exit: 'R', exitAt: 11, water: 0.34, amb: 0.26 }).zone('wade', 7, 0, 8, 14).item('grave', 4, 2.8).item('grave', 6.5, 2.8).item('grave', 9, -2.8).item('candles', 13.4, -1.6).foe('spear', 9, 0);
      b.go(12, { rise: 4.4, steps: true, w: 3.2 }).go(4, { w: 5 });
      { const c = b.circle(9.5); void c; } b.rig('bell', 9.5, 0).ring('column', 8, 8.6, { t: 4 }, (i) => ({ broken: i % 2 === 1, t: i % 2 ? 2 : 4.6 })).foe('samurai', 12.5, -2.5).foe('samurai', 12.5, 2.5).foe('spear', 14.5, 0).foe('archer', 17.5, 2).sign(1, 'Strike the bell. It deafens everyone who was not expecting it. It also tells them all where you are.');
      // the cloister over the lake
      b.go(5, { L: -1, R: -1, w: 2.8 }).room(5, 17, { kit: 'temple', H: 3.1, noWall: 'LRBF', side: -1, dw: 4, ceil: 'gable', ridge: 1.4, pillars: [[1, -2.2, 0.15], [1, 2.2, 0.15], [6, -2.2, 0.15], [6, 2.2, 0.15], [11, -2.2, 0.15], [11, 2.2, 0.15], [16, -2.2, 0.15], [16, 2.2, 0.15]] }).foe('samurai', 9, 0, { hp: 5, combo: 2 }).foe('archer', 15.5, 0).item('chochin', 3.5, 0, { dy: 2.3 }).item('chochin', 13.5, 0, { dy: 2.3 });
      b.go(3, { w: 3 }).gap(9, [[3, -0.8, 1.2, 0.2], [6.4, 0.9, 1.2, 0.4]]).go(14, { L: 1, R: 1, w: 5, turn: -16 }).foe('samurai', 7, 1).foe('spear', 9, -1.6).sign(2, 'After a perfect parry your next cut is a RIPOSTE: a guaranteed critical.');
      b.go(16, { turn: 10, w: 4.5 }).shrine(6).lantern(3, -3.6).lantern(12, -3.6).sign(9, 'When he glows BLUE, do not cut him. KICK him (F) and he opens up.');
      b.bossRoom('ronin', 13, 27, 28, { kit: 'dojo', H: 4.6, door: 'shoji', dw: 2.8, dh: 2.5, win: 'LR', every: 4.4, winW: 2.2, holes: [[13, 0.5, 4.4], [22, -7, 1.9]], ridge: 4.6, pillars: [4, 9.5, 15, 20.5, 26].flatMap((a) => [[a, -10.6, 0.22], [a, 10.6, 0.22]]), scrolls: [{ side: 'F', at: -2.4, y: 2, t: '無月' }, { side: 'F', at: 2.4, y: 2, t: '春風' }] }).item('rack', 27.4, -7, { ry: 3.14 }).item('rack', 27.4, 7, { ry: 3.14 }).item('taiko', 26, 11.8).item('stand', 26.6, 0, { ry: 3.14 });
    },
  },
  {
    name: 'Cinder Foothills', kanji: '灰の麓', theme: 'foothills',
    story: [
      'Kaito talked, at the end. The scroll went north, to the castle, and the Shogun did not pay for it in gold.',
      'Kurogane has struck a bargain with three yokai. An oni holds the pass, a tengu the peaks, a fox the shrine. While they live, no blade can open his armour.',
      'So: three monsters, then one tyrant. The foothills are crawling with his spearmen. You have had worse weeks. Probably.',
    ],
    build(b) {
      b.go(20, { turn: 18 }).lantern(8).sign(11, 'Spears out-reach you. Parry the thrust, or slip beside the point and punish the long recovery.');
      b.go(16, { turn: 10, w: 4.5 }).foe('spear', 9).foe('archer', 14, 2);
      // the mine
      b.go(8, { w: 3 }).item('timber', 7, 0, { args: [5.4, 3.2] }).lanterns(5, 3.6).item('cart', 4, -3).cave(3.7).go(18, { turn: -28, w: 2.7 }).item('timber', 4, 0, { args: [5, 3] }).item('timber', 10, 0, { args: [5, 3] }).item('timber', 16, 0, { args: [5, 3] }).item('rails', 6, -1, {}).item('rails', 12, -1, {}).item('andon', 7, 2.4).item('andon', 15, -2.6).rig('keg', 11, 2.1).foe('spear', 13, 0.6).foe('spear', 14.6, -1).sign(2, 'Powder. Cut a keg and run, or KICK it at somebody you dislike.', 2.2);
      { const c = b.circle(5.5, { cave: 5.4, rim: 3.6 }); void c; } b.item('cart', 6, -3.4, { ry: 0.7 }).item('andon', 3, 3.4).sign(3.4, 'LEFT: the sick bay (and whoever is guarding it).    RIGHT: the works.', -2.4);
      b.branch((q) => { q.go(12, { turn: 62, w: 2.5 }).item('timber', 7, 0, { args: [4.6, 3] }).item('andon', 10, 1.9).foe('heavy', 10, 0); q.circle(4.6, { cave: 4.6, rim: 3.2 }); q.shrine(7, 0).item('futon', 5, -3).item('futon', 6.4, 3.2, { ry: 0.5 }).item('bones', 3, 3); });
      b.go(13, { turn: -52, w: 2.7 }).item('timber', 6, 0, { args: [5, 3] }).item('timber', 11, 0, { args: [5, 3] }).item('andon', 8, -2.3).rig('keg', 12, -2).rig('keg', 12.6, -1.4);
      b.ambush(11.5, [[['spear'], ['spear']], [['samurai'], ['samurai'], ['archer']], [['heavy'], ['spear']]], { cave: 9.5, rim: 4, hole: 3 }).rig('keg', 4, 6).rig('keg', 9, -7.5).rig('keg', 17, 6).item('ice', 0, 0, { s: 0.01 }).item('cart', 13, 8, { ry: 1 }).item('crate', 6, -8).item('crate', 7, -8.2, { ry: 0.4 }).item('andon', 3, -6).item('andon', 19, 5.6).item('andon', 11.5, 9.4);
      b.go(5, { w: 2.7 }).item('andon', 3.6, 2.2).gap(13).rig('crumble', 3, -0.3, { r: 1.2 }).rig('crumble', 6.5, 0.5, { r: 1.15 }).rig('crumble', 10, -0.3, { r: 1.2 }).go(6, { w: 3 }).item('andon', 1.2, 2.3).sign(0.5, 'Rotten stone. Do not stand and admire it.', 0.1).foe('archer', 4, 0);
      // the smelter
      b.room(17, 25, { kit: 'works', H: 6.4, dw: 2.6, dh: 2.9, exit: 'F', pits: [[8, 0, 2.3, 17, 'lava', 2.6], [17, 0, 2.6, 17, 'lava', 2.6]], pillars: [[4, -5, 0.3], [4, 5, 0.3], [12.5, -5, 0.3], [12.5, 5, 0.3], [21, -5, 0.3], [21, 5, 0.3]] }).item('furnace', 12.5, 7.2, { ry: 1.57, s: 0.75 }).item('furnace', 12.5, -7.2, { ry: -1.57, s: 0.75 }).item('anvil', 4.6, 2.6).item('crate', 2, 7).item('crate', 2, -7).foe('heavy', 12.5, 0).foe('spear', 12, 3.4).foe('spear', 21, -2).foe('archer', 22.6, 4, { volley: 2 }).foe('archer', 22.6, -4).rig('keg', 11, -4).rig('keg', 20, 4);
      b.cave(0).go(16, { turn: -14, w: 4.6 }).foe('samurai', 9, 0, { hp: 5, combo: 2 }).spikes(5, -3, 3, 3);
      b.go(16, { turn: 12, rise: 1.6, w: 5 }).foe('spear', 8, -1.6).foe('spear', 12, 1.6).foe('archer', 14, 0, { volley: 2 });
      b.go(20, { turn: 8 }).lanterns(5).lanterns(12).gate(16).go(14);
    },
  },
  {
    name: 'Ember Pass', kanji: '炎の峠', theme: 'ember', boss: 'oni',
    story: [
      'The pass burns all year. The villagers leave rice wine at the foot of it and do not look up.',
      'Gōki was a guardian once, they say, before the Shogun fed him a temple bell and a hundred soldiers.',
      'He is very large. You are holding a sword. One of these facts will have to give.',
    ],
    line: 'LITTLE. CRUNCHY.',
    build(b) {
      b.go(18, { turn: -16 }).lantern(9).item('torii', 14, 0, { s: 1.3 });
      b.go(14, { turn: -12, w: 5 }).foe('samurai', 9, 0).foe('samurai', 12, 2);
      // out over the lake
      b.go(6, { L: -1, R: -1, w: 3 }).sign(2, 'The mountain clears its throat before it spits. When the ground lights up, be elsewhere.', 2).go(16, { w: 2.7, turn: 14 }).rig('geyser', 5, 0, { r: 1.7, phase: 1 }).rig('geyser', 11, 0.4, { r: 1.7, phase: 3 }).foe('spear', 15, 0);
      b.gap(14).rig('crumble', 3.4, 0.3, { r: 1.25 }).rig('crumble', 7, -0.6, { r: 1.15 }).rig('crumble', 10.6, 0.4, { r: 1.2 }); b.go(7, { w: 3.6 }).foe('archer', 5, 1);
      b.cave(4).go(14, { L: 1, R: 1, w: 3, turn: -24 }).lantern(5, 2.6).foe('heavy', 10, 0).lantern(12, -2.6);
      // the foundry where they cast the bell he swallowed
      b.room(18, 26, { kit: 'works', H: 7.4, dw: 2.8, dh: 3, exit: 'L', exitAt: 22, pits: [[13, 5.4, 9, 5, 'lava', 2.2], [13, -5.4, 9, 5, 'lava', 2.2]], pillars: [[4, -6, 0.32], [4, 6, 0.32], [21.6, 6, 0.32]] }).item('furnace', 24, 6.4, { ry: 0, s: 0.8 }).rig('bell', 13, 0).item('anvil', 5, 3.6).item('anvil', 20, -3).item('crate', 1.6, -7.6).item('crate', 1.6, 7.6).foe('spear', 9, 1).foe('samurai', 17, -1.4).foe('heavy', 18, 1.8).foe('archer', 24, -2, { volley: 3 }).sign(2, 'Bells stun whoever hears them, for as long as it takes to regret it.', 2.4);
      b.go(10, { turn: 20, w: 2.8 }).lantern(5, 2.5).cave(0).go(5, { L: -1, R: -1, w: 3 }).bridge(13).foe('spear', 8, 0).go(6, { w: 3.6 }).foe('archer', 4, 1, { volley: 3 });
      b.go(18, { w: 3, turn: -20 }).rig('geyser', 4, -0.6, { r: 1.8, phase: 0.6 }).rig('geyser', 9, 0.8, { r: 1.8, phase: 2.2 }).rig('geyser', 14, -0.3, { r: 1.8, phase: 3.6 }).foe('heavy', 17, 0).gap(8).rig('crumble', 4, 0, { r: 1.35 }).go(12, { L: 1, R: 1, w: 5, turn: 12 }).foe('samurai', 7, -2).foe('samurai', 7, 2).foe('archer', 11, 0, { volley: 2 });
      b.go(18, { w: 4.5, turn: 8 }).shrine(8).lantern(4, -3.6).lantern(13, -3.6).sign(5, 'His club CANNOT be parried. Dash through it. Jump the shockwaves. Cut boulders out of the air.');
      b.boss('oni', 17).ring('fire', 6, 15.4, { a: 0.5 }).ring('rockbig', 9, 20, { s: 3, a: 0.2 });
    },
  },
  {
    name: 'The Thousand Steps', kanji: '千段', theme: 'steps',
    story: [
      'One seal broken. Somewhere far off, a suit of iron armour creaks, and a man who does not sleep opens his eyes.',
      'The pilgrim stair climbs into the snow: a thousand steps, by tradition. You count four hundred and lose interest.',
      'The Shogun has stopped sending soldiers. Now he sends the quiet ones.',
    ],
    build(b) {
      b.go(16, { turn: 10 }).lanterns(6).item('torii', 11, 0, { s: 1.3 }).sign(8, 'Shinobi are fast and fragile. They vanish after striking and throw shuriken. Cut them down, or parry them straight back.');
      b.go(24, { rise: 9, steps: true, w: 3.4 }).sign(1, 'Somebody up there has a great many logs. Jump them.', 2.6).rig('logs', 24, 0, { back: 24, every: 3.3, len: 6.4 }).go(9, { w: 5 }).foe('ninja', 5, 1.4).foe('ninja', 6.5, -1.6).lanterns(3);
      b.go(18, { rise: 6, steps: true, w: 4, turn: 16 }).foe('archer', 17, 0).go(8, { w: 5 }).item('torii', 1, 0, { s: 1.3 }).foe('samurai', 5, 0);
      // the monastery
      b.room(15, 26, { kit: 'temple', H: 5.4, door: 'shoji', dw: 2.8, dh: 2.5, win: 'LR', winK: 'paper', every: 5, exit: 'R', exitAt: 6, ridge: 3.6, motif: 'ink', pillars: [5, 10.5, 16, 21].flatMap((a) => [[a, -4.8, 0.26], [a, 4.8, 0.26]]), pillarCol: '#7a1c14', scrolls: [{ side: 'F', at: -5, y: 2.4, t: '不動' }, { side: 'F', at: 5, y: 2.4, t: '静寂' }] }).trap([[['ninja'], ['ninja']], [['ninja'], ['ninja'], ['spear']], [['heavy'], ['ninja'], ['ninja']]], { kanji: '静 寂', say: 'SOMETHING MOVES IN THE RAFTERS' }).item('buddha', 23, 0, { ry: 3.14 }).item('candles', 20, 3).item('candles', 20, -3).item('candles', 2, 6.4, { ry: 1.57 }).item('candles', 13, -6.6, { ry: 1.57 }).item('taiko', 23.6, 5.6).item('cushion', 12, -1).item('cushion', 12, 1).item('cushion', 14, -1).item('cushion', 14, 1).item('cushion', 16, 0);
      b.go(12, { w: 4.4 }).shrine(5).lantern(2, -3.4).lantern(9, -3.4);
      b.go(5, { L: -1, R: -1, w: 3 }).gap(12, [[3, 0.8, 1.2, 0.2], [6.2, -0.8, 1.1, 0.6], [9.2, 0.3, 1.2, 0.4]]).go(10, { w: 4 }).foe('ninja', 6, -1).foe('ninja', 8, 1.4);
      b.go(26, { rise: 10, steps: true, w: 3.6, turn: -18, L: 1, R: 1 }).rig('logs', 26, 0, { back: 26, every: 1.9, len: 3.4, lanes: 1.9, speed: 9 }).foe('spear', 14, 0).go(9, { w: 5 }).foe('heavy', 5, 0).foe('archer', 7, 2, { volley: 3 });
      { const c = b.circle(8.5); void c; } b.rig('bell', 8.5, 0).ring('stoneLantern', 6, 7.6, { a: 0.5 }).foe('ninja', 11, 3).foe('ninja', 11, -3).foe('spear', 14, 0).foe('archer', 16, 1, { volley: 2 });
      b.go(18, { rise: 6, steps: true, w: 4 }).item('torii', 2, 0, { s: 1.3 }).foe('samurai', 16, 0, { hp: 5, combo: 2 }).go(20, { w: 4.5 }).lanterns(5).lanterns(12).gate(16).go(14);
    },
  },
  {
    name: 'Crow Peaks', kanji: '烏の峰', theme: 'peaks', boss: 'tengu',
    story: [
      'Above the stair there is only wind, and the thing that owns it.',
      'Karasu taught swordsmanship to heroes, once. He finds the current crop disappointing and has said so, loudly, from the sky.',
      'Keep your feet. Failing that, keep your blade in something solid.',
    ],
    line: 'Another one who cannot even stand up straight.',
    build(b) {
      b.go(14, { turn: -14, L: 1, R: -1 }).lantern(7, -3.4).sign(9, 'When the wind howls, lean into it, or hold E to plant your blade and stand fast.', -2.6);
      b.go(18, { w: 3, L: -1, R: -1, turn: 16 }).rig('gust', 9, 0, { w: 16, d: 17, dir: 1 }).foe('ninja', 14, 0);
      b.gap(6, [[3, 0, 1.2, 0.1]]).go(12, { L: 1, R: -1, w: 4.4, turn: 12 }).foe('archer', 10, -1.5).foe('ninja', 7, 1);
      // riding the updrafts
      b.go(5, { L: 1, R: 1, w: 3.4 }).sign(1, 'Warm air. Step into it.', 2.4).rig('updraft', 3.4, 0, { top: 7.6 }).ledge(5.6).go(8, { w: 4 }).foe('samurai', 5, 0);
      b.go(3, { L: -1, R: -1, w: 3 }).gap(20, [[4, 0, 1.3, 0.2], [15.6, 0.6, 1.3, 2.2]]).rig('updraft', 9.5, 0.3, { r: 2, top: 6.4 }).go(3, { w: 3 }).go(10, { L: -1, R: 1, w: 4.6 }).foe('archer', 9, 2, { volley: 2 }).foe('samurai', 6, -1);
      // inside the glacier
      b.cave(4.4).go(16, { L: 1, R: 1, w: 3.4, turn: -34 }).zone('slick', 8, 0, 14, 19).item('icicles', 3, 0, { dy: 3.8, args: [6] }).item('icicles', 9, 0.5, { dy: 3.9, args: [6] }).item('ice', 6, 3.6).item('ice', 12, -3.8, { s: 1.2 }).foe('spear', 11, 0).sign(1, 'Ice. You go where you were going.', 2.8);
      { const c = b.circle(9, { cave: 8, rim: 4, hole: 2 }); void c; } b.zone('slick', 9, 0, 22, 22).item('ice', 4, 6, { s: 1.4 }).item('ice', 14, -6.4, { s: 1.6 }).item('ice', 9, 7.4).item('icicles', 6, -3, { dy: 6.4, args: [5] }).foe('heavy', 10, 0).foe('ninja', 13, 3).foe('ninja', 13, -3).rig('spears', 14, 0, { w: 0.01, d: 0.01, period: 99 });
      b.go(14, { w: 3, turn: 26 }).zone('slick', 7, 0, 12, 14).item('icicles', 7, 0, { dy: 3.8, args: [6] }).foe('spear', 9, 0).cave(0);
      b.go(3, { L: -1, R: -1, w: 3 }).bridge(20, 2.4).rig('gust', 10, 0, { w: 14, d: 21, dir: -1, calm: 2.2, blow: 1.5 }).foe('spear', 14).go(14, { w: 4.6, L: -1, R: 1, turn: -14 }).foe('ninja', 8, 0).foe('archer', 12, 2.4, { volley: 3 });
      b.go(18, { w: 4.5, L: 1, R: 1 }).shrine(8).lantern(4, -3.6).lantern(13, -3.6).sign(5, 'When the wind howls, hold E: plant your blade in the ground and hold on. Feathers go back if you parry them.');
      b.boss('tengu', 17, { side: -1 }).spikeRing(14, 15.6).ring('banner', 8, 13.6);
    },
  },
  {
    name: 'Lantern Woods', kanji: '灯の森', theme: 'woods',
    story: [
      'Two seals. The road drops out of the snow into bamboo, and the bamboo is full of lanterns nobody lit.',
      'You walk for an hour and pass the same stone fox three times. It is smiling a little more each time.',
      'Somebody in here is having a wonderful evening. It is not going to be you.',
    ],
    build(b) {
      b.go(20, { turn: 20 }).lantern(4).lantern(12, -3).sign(8, 'Foxes always look where they are going.').item('foxStatue', 16, 2.6, { ry: 3.14 });
      b.go(10, { turn: -10, w: 4 }).foe('ninja', 7, -1).lantern(4);
      const fork = (right, foes) => { const back = b.mark(); b.circle(5.4); b.lantern(3, 4).lantern(3, -4).item('foxStatue', 8.6, right * 1.5, { ry: 3.14 - right * 1.25, s: 1.25 }).item('foxStatue', 8.6, right * -1.5, { ry: 3.14 - right * 1.25, s: 1.25 }); b.branch((q) => { q.go(18, { turn: right * -74, w: 3 }).lantern(6, 2.4).lantern(12, -2.4).rig('loop', 15, 0, { to: back }); }); b.go(18, { turn: right * 64, w: 3.4 }).lantern(8, 2.6).lantern(15, -2.6); for (const f of foes) b.foe(...f); };
      fork(1, [['spear', 12, 0], ['archer', 16, 1.4]]);
      b.go(8, { turn: -20, w: 4 }); fork(-1, [['ninja', 10, 1], ['ninja', 13, -1], ['samurai', 16, 0]]);
      // the tea house: everybody is home
      b.go(8, { turn: 12, w: 4 }).lanterns(5, 3).sign(1.5, 'Paper hides nothing, if you look before you cut.', 2.4).room(13, 22, { kit: 'tea', H: 2.9, door: 'shoji', dw: 2.8, exit: 'F', out: 'shoji', motif: 'wave', roof: 'hip', paperK: 1, scrolls: [] }).screen(6, 0, 3.7).screen(6, -4.4, 3.6).screen(6, 4.4, 3.6).screen(13, 0, 3.7).screen(13, -4.4, 3.6).screen(13, 4.4, 3.6).foe('samurai', 7.6, 0.4, { lurk: true }).foe('ninja', 8, -4.4, { lurk: true }).foe('spear', 15.2, 0, { lurk: true }).foe('samurai', 14.8, 4.2, { lurk: true }).foe('ninja', 14.6, -4.6, { lurk: true }).item('low', 10, 1.6).item('cushion', 10, 0.6).item('cushion', 10, 2.7).item('low', 17.6, -3).item('andon', 11.6, -5.6).item('andon', 11.6, 5.6).item('andon', 19, 5.4).item('andon', 19, -5.4).item('andon', 4.4, 5.4).item('andon', 4.4, -5.4);
      b.go(5, { w: 3.6 }).go(3, { L: -1, R: -1, w: 3 }).bridge(11).foe('spear', 7, 0).go(12, { L: 1, R: 1, w: 4.5, turn: 14 }).shrine(6).lantern(3, -3.4).lantern(10, -3.4);
      fork(1, [['heavy', 12, 0], ['archer', 17, 1, { volley: 3 }]]);
      b.go(4).ambush(12.5, [[['ninja'], ['ninja'], ['archer']], [['heavy'], ['spear']], [['samurai', { hp: 5, combo: 2 }], ['samurai', { hp: 5, combo: 2 }], ['ninja']]]).ring('paperLantern', 8, 11);
      b.go(20, { turn: 14 }).lanterns(5).lanterns(12).gate(16).go(14);
    },
  },
  {
    name: 'Fox Shrine', kanji: '狐の社', theme: 'shrine', boss: 'kitsune',
    story: [
      'The shrine is beautiful. Everything in it is a lie, including, possibly, the floor.',
      'Kuzunoha has nine tails and a thousand years of practice at being somewhere else when the sword arrives.',
      'She does not serve the Shogun. She simply thinks this is funny.',
    ],
    line: 'Oh good, a new toy~',
    build(b) {
      b.go(30, { turn: -46 }).toriiRow(5, 11, 2.2).lanterns(2);
      b.go(14, { turn: 24, w: 5 }).foe('samurai', 8, -2, { phantom: true }).foe('samurai', 9, 0).foe('samurai', 8, 2, { phantom: true }).foe('archer', 13, 2).sign(2, 'Some of them are not there. Look for the shadow.');
      b.go(4, { L: -1, R: -1, w: 3 }).gap(16).rig('mirage', 3.2, 1.7).item('pillar', 3.2, -1.3, { r: 1.25, y: b.y }).rig('mirage', 7.2, -1.7).item('pillar', 7.2, 1.3, { r: 1.25, y: b.y + 0.2 }).item('pillar', 11.4, -0.6, { r: 1.3, y: b.y + 0.3 }).rig('mirage', 11.4, 2.3).sign(-3, 'Only what is real throws a shadow.', 1.8);
      b.go(16, { L: 1, R: 1, w: 5, turn: 18 }).foe('heavy', 9).foe('heavy', 10, 3, { phantom: true }).foe('ninja', 12, -2);
      b.go(18, { turn: -18, rise: 5, steps: true, w: 4 }).toriiRow(1, 8, 2.2).go(6, { w: 5 }).lanterns(3);
      // doors that would like you to come in
      b.room(6.4, 40, { roof: 'hip', kit: 'gold', motif: 'fox', H: 3, dw: 2.2, dh: 2.2, door: 'slide', doorO: { eerie: true }, out: 'slide', outO: { eerie: true }, amb: 0.4, c: { wood: '#1a0f1e', wood2: '#3a2140', plaster: '#5a3a68' } });
      for (const a of [8, 16, 24, 32]) b.rig('door', a, 0, { kind: 'slide', w: 2.2, dh: 2.2, eerie: true }).screen(a, -2.12, 2, { kind: 'fusuma', room0: 1 }).screen(a, 2.12, 2, { kind: 'fusuma' });
      b.item('andon', 4, 2.5).item('andon', 12, -2.5).item('andon', 20, 2.5).item('andon', 28, -2.5).item('andon', 36, 2.5).foe('samurai', 12, 0, { phantom: true }).foe('ninja', 19, 1.8, { lurk: true }).foe('samurai', 21, 0, { phantom: true }).foe('spear', 28.5, 0).foe('ninja', 30, -1.8, { phantom: true }).foe('ninja', 35, -1.6, { lurk: true }).foe('ninja', 35, 1.6, { lurk: true });
      b.go(14, { w: 5.4, turn: 10 }).foe('archer', 12, 2.4, { volley: 3 }).foe('archer', 12, -2.4, { phantom: true }).foe('spear', 9, 0).foe('heavy', 10, 2);
      b.go(5, { L: -1, R: -1, w: 3 }).gap(12).item('pillar', 3, -0.9, { r: 1.2, y: b.y + 0.1 }).rig('mirage', 3, 1.7, { r: 1.2 }).rig('mirage', 6.4, -1.9, { r: 1.2 }).item('pillar', 6.4, 0.9, { r: 1.2, y: b.y + 0.4 }).rig('mirage', 9.4, 1.6, { r: 1.2 }).item('pillar', 9.4, -1, { r: 1.2, y: b.y + 0.2 });
      b.go(18, { L: 1, R: 1, w: 4.5, turn: -12 }).shrine(8).lantern(4, -3.6).lantern(13, -3.6).sign(5, 'Only the real fox casts a shadow.').toriiRow(12, 3, 2.4);
      b.boss('kitsune', 17).ring('stoneLantern', 8, 14.8).ring('foxStatue', 4, 15.6, { a: 0.39 }).item('hall', 45, 0);
    },
  },
  {
    name: 'The Outer Wall', kanji: '外郭', theme: 'wall',
    story: [
      'Three seals broken. In the castle, rivets are working loose from a suit of armour that was never meant to come off.',
      'It rains the night you reach the wall. Every soldier the Shogun has left is standing on it.',
      'Master Harukaze used to say a sword is just a question you ask with your whole body. Time to be very, very inquisitive.',
    ],
    build(b) {
      b.go(18, { turn: 12 }).lantern(8).walls(4, 4, -6).foe('spear', 13, -1.4).foe('spear', 14.5, 1.4);
      b.go(5, { w: 3 }).ledge(1.4).go(4).ledge(1.4).go(5);
      // along the top of the wall
      b.go(5, { L: -1, R: -1, w: 3.4 }).room(8, 8, { kit: 'fort', H: 3.2, side: -1, dw: 2.4, dh: 2.6, win: 'LR', winK: 'open', roof: 'hip' }).item('crate', 6.8, 2.8).item('andon', 1.4, -3).sign(5, 'They cannot shoot what is under a roof. Between the towers, do not stop.', -2.6);
      b.go(22, { turn: -10 }).rig('volley', 11, 0, { w: 14, d: 22 }).item('banner', 5, 2.8).item('banner', 13, -2.8).item('crate', 9, -2).item('barrel', 15, 2).foe('samurai', 14, 0);
      b.room(8, 8, { kit: 'fort', H: 3.2, side: -1, dw: 2.4, dh: 2.6, win: 'LR', winK: 'open', roof: 'hip' }).item('rack', 7.4, -2.6, { ry: 3.14 }).item('andon', 1.4, 3).foe('heavy', 5, 0);
      b.go(24, { turn: 12 }).rig('volley', 12, 0, { w: 14, d: 24, every: 2.1, n: 4 }).item('banner', 6, -2.8).item('banner', 16, 2.8).item('barrel', 11, -2).rig('keg', 17, 1.8).foe('spear', 15, -1).foe('spear', 18, 1);
      b.room(8, 8, { kit: 'fort', H: 3.2, side: -1, dw: 2.4, dh: 2.6, win: 'LR', winK: 'open', roof: 'hip', exit: 'L', exitAt: 5.4 }).item('andon', 1.4, 3).item('crate', 6.8, -2.8);
      b.go(12, { rise: -4, steps: true, w: 3, L: 1, R: 1 });
      // the barracks
      b.room(11, 24, { kit: 'fort', H: 3.1, door: 'slide', out: 'slide', win: 'LR', roof: 'hip', pillars: [[6, -2.6], [6, 2.6], [12, -2.6], [12, 2.6], [18, -2.6], [18, 2.6]] }).sign(1.6, 'Asleep. Hold RIGHT CLICK: behind your guard you walk softly. Boards sing under a man who runs.', -2.6).rig('squeak', 12, 0, { w: 5, d: 21 });
      for (const [a, l, t] of [[5, -4, 'samurai'], [5, 4, 'spear'], [10, -4, 'samurai'], [10, 4, 'samurai'], [15, -4, 'heavy'], [15, 4, 'spear'], [20, -4, 'samurai'], [20, 4, 'ninja']]) b.item('futon', a, l, { ry: l > 0 ? 1.57 : -1.57 }).foe(t, a + 0.9, l * 0.86, { sleep: true }); b.item('andon', 12, 0).item('rack', 1, 4, {}).item('stand', 23, 4.4, { ry: 3.14 }).item('stand', 23, -4.4, { ry: 3.14 });
      b.go(14, { w: 4.5 }).shrine(6).lantern(3, -3.6).lantern(11, -3.6);
      b.go(4).ambush(13.5, [[['spear'], ['spear'], ['archer']], [['ninja'], ['ninja'], ['ninja']], [['heavy'], ['heavy']], [['samurai', { hp: 6, combo: 2 }], ['spear'], ['archer', { volley: 3 }]]]).ring('wall', 9, 17.5, { l: 7 }).ring('banner', 6, 12.4, { a: 0.3 }).rig('keg', 7, 8).rig('keg', 19, -7);
      // the gatehouse: the rope is on the wrong side of everybody
      b.go(8, { w: 4 }).room(13, 17, { roof: 'hip', kit: 'fort', H: 5, dw: 2.6, dh: 2.8, xw: 2.8, out: 'gate', outO: { id: 'gate1' }, pillars: [[5, -3.4], [5, 3.4], [11, -3.4], [11, 3.4]] }).sign(2, 'The gate hangs from a rope. Ropes and swords have never got on.', 2.6).rig('rope', 14.6, 5.2, { to: 'gate1', len: 4 }).foe('heavy', 9, 0).foe('spear', 12, 2.6).foe('samurai', 13, -2, { hp: 5, combo: 2 }).foe('archer', 15.4, 4, { volley: 3 }).rig('keg', 7, -5).item('crate', 15.6, -5.4).item('crate', 14.6, -5.4).item('andon', 1.4, 5.4).item('andon', 1.4, -5.4).item('taiko', 12, 5.4, { ry: 1.57 });
      b.go(22, { turn: 6 }).lanterns(5).lanterns(12).gate(18).go(14);
    },
  },
  {
    name: 'Blood Moon Castle', kanji: '血月城', theme: 'castle', boss: 'shogun',
    story: [
      'The moon has gone the colour of the inside of a wound. The keep doors are open. He wants you to come in.',
      'Kurogane read the Moonless Scroll weeks ago. It was one line long. It has been driving him mad ever since.',
      'You never learned the technique either. But you were there for every lesson that led up to it.',
    ],
    line: 'The scroll said: "There is no secret." Tell me what it MEANS.',
    build(b) {
      b.go(20, { turn: -8, w: 5 }).lanterns(8, 4).walls(3, 3, -6.6).walls(3, 3, 6.6).foe('spear', 14, -1.6).foe('spear', 14, 1.6);
      // he wants you to come in
      b.room(14, 17, { roof: 'hip', kit: 'keep', H: 5.2, door: 'slide', dw: 3, dh: 2.8, exit: 'F', out: 'slide', win: 'LR', motif: 'dragon', pillars: [[5, -4], [5, 4], [11, -4], [11, 4]], pillarCol: '#6a120e' }).item('andon', 2, 5.6).item('andon', 2, -5.6).item('andon', 15, 5.6).item('andon', 15, -5.6).item('stand', 9, 6.2, { ry: -1.57 }).item('stand', 9, -6.2, { ry: 1.57 }).foe('heavy', 11, 0).foe('archer', 15, 3, { volley: 3 }).foe('archer', 15, -3, { volley: 2 });
      // paper corridor
      b.room(9.6, 27, { kit: 'keep', H: 3, dw: 3, dh: 2.4, exit: 'R', exitAt: 24.6, amb: 0.34 }).screen(5, -1.75, 5.2, { ry: 1.57 }).screen(5, 1.75, 5.2, { ry: 1.57 }).screen(10.6, -1.75, 5.2, { ry: 1.57 }).screen(10.6, 1.75, 5.2, { ry: 1.57 }).screen(16.2, -1.75, 5.2, { ry: 1.57 }).screen(16.2, 1.75, 5.2, { ry: 1.57 }).item('andon', 5, 4.2).item('andon', 8, -4.2).item('andon', 12, 4.2).item('andon', 17, -4.2).item('andon', 22, 4).foe('samurai', 7, -3.2, { lurk: true, turn: 1 }).foe('ninja', 10, 3.2, { lurk: true }).foe('spear', 12.4, -3.2, { lurk: true }).foe('samurai', 16.6, 3.2, { lurk: true }).foe('ninja', 17, -3.2, { lurk: true }).foe('heavy', 22, 0);
      // the floor that sings
      b.room(9, 20, { kit: 'keep', H: 3.2, dw: 2.4, exit: 'F', out: 'slide', win: 'R', pillars: [[5, -2.8], [5, 2.8], [10, -2.8], [10, 2.8], [15, -2.8], [15, 2.8]] }).rig('squeak', 10, 0, { w: 9, d: 18 }).item('andon', 10, 0).item('tansu', 6, -3.9, { ry: 1.57 }).item('futon', 8, 3.4, { ry: 1.57 }).item('futon', 13, -3.4, { ry: 1.57 }).item('futon', 13, 3.4, { ry: 1.57 }).foe('samurai', 8, 2.7, { sleep: true, hp: 5, combo: 2 }).foe('samurai', 13, 2.7, { sleep: true, hp: 5, combo: 2 }).foe('heavy', 13, -2.6, { sleep: true }).foe('spear', 17.6, 2.6, { sleep: true });
      // the golden hall
      b.room(17, 21, { kit: 'gold', H: 4.6, dw: 2.8, dh: 2.5, exit: 'L', exitAt: 16, out: 'slide', motif: 'dragon', pillars: [[5.5, -5], [5.5, 5], [15.5, -5], [15.5, 5]], pillarCol: '#8a0f12' }).trap([[['samurai', { hp: 5, combo: 2 }], ['samurai', { hp: 5, combo: 2 }], ['ninja']], [['ninja'], ['ninja'], ['ninja'], ['spear']], [['heavy'], ['heavy'], ['archer', { volley: 3 }]]], { kanji: '御 前 試 合', say: 'HIS PERSONAL GUARD WOULD LIKE A WORD' }).item('dais', 18.4, 0, { args: [7, 3.4] }).item('andon', 2, 7.4).item('andon', 2, -7.4).item('andon', 19.6, 7.4).item('andon', 19.6, -7.4).item('candles', 10.5, -7.8, { ry: 1.57 });
      // something wrong with the floor
      b.room(4.6, 18, { kit: 'keep', H: 3, dw: 2, exit: 'F', c: { plaster: '#6a5a50' } }).sign(0.9, 'Click, then clack. Walk between them.', -1.5).rig('spears', 4, 0, { w: 4.2, d: 1.5, period: 2.4 }).rig('spears', 7, 0, { w: 4.2, d: 1.5, period: 2.4, phase: 1.6 }).rig('spears', 10, 0, { w: 4.2, d: 1.5, period: 2.4, phase: 0.8 }).rig('spears', 13, 0, { w: 4.2, d: 1.5, period: 2.4 }).item('andon', 8.5, 1.9).foe('archer', 16.6, 0, { volley: 2 });
      b.room(7, 18, { kit: 'keep', H: 3.4, dw: 2.4, exit: 'F', rise: 5.2, s0: 3, s1: 14.6 }).foe('heavy', 15.8, 0).item('andon', 1.4, 2.9).item('andon', 16.8, 2.9).item('andon', 16.8, -2.9);
      // under the moon
      b.go(6, { L: -1, R: -1, w: 3.4 }).bridge(13, 3).foe('samurai', 8, 0, { hp: 6, combo: 2 }).go(10, { w: 4.6 }).foe('ninja', 6, -2).foe('ninja', 6, 2).foe('heavy', 8, 0);
      b.go(15, { w: 5, L: 1, R: 1 }).shrine(6, 3.4).lantern(3, -4).lantern(11, -4).sign(4, 'The Shogun waits. Everything you have learned, all at once.', -3);
      b.bossRoom('shogun', 15.5, 33, 34, { roof: 'skirt', kit: 'gold', H: 7.6, door: 'slide', dw: 3.4, dh: 3, motif: 'dragon', holes: [[17, 0, 7.4], [28, 9, 2.2]], pillars: [5, 11.5, 22.5, 29].flatMap((a) => [[a, -13, 0.34], [a, 13, 0.34]]), pillarCol: '#8a0f12', scrolls: [{ side: 'F', at: -5, y: 3, t: '血月' }, { side: 'F', at: 5, y: 3, t: '無敵' }] }).item('dais', 31.4, 0, { args: [9, 3.4] }).ring('fire', 6, 13.6, { a: 0.52 });
    },
  },
];
export const ENDING = [
  'The armour falls open like a dropped lantern. There is not much of a man left inside it.',
  'You find the scroll on the floor. One line, in your master\'s terrible handwriting: "There is no secret. Go and buy the noodles."',
  'You laugh until the roof beams ring. Then you sheathe a sword that is no longer borrowed, and walk home to build a dojo.',
];

// Duel arenas. Falling off is instant death, and counts for whoever hit you last.
// The order is what the relay knows them by, so new ones go at the end. duel: broken ground, where foes in the endless Field must find their way (Field.spot, Foe.look).
// Nothing here may move or break on its own: every player runs their own copy of the world.
export const PVP_MAPS = [
  { name: 'Moonlit Courtyard', pic: 'courtyard', what: 'Columns to circle, walls all round', kanji: '月庭', theme: 'ruins', build(b) { b.go(4, { w: 5 }); b.circle(17); b.ring('column', 10, 14.5, { t: 5 }, (i) => ({ broken: i % 2 === 1, t: i % 2 ? 2 : 5 })).ring('column', 4, 6.5, { t: 5, a: 0.78 }).ring('stoneLantern', 4, 11.5, { a: 0.1 }).spawnRing(8, 10); } },
  { name: 'Ember Bridge', pic: 'ember', what: 'Lava below every edge', kanji: '炎橋', theme: 'ember', build(b) { b.go(4, { w: 5 }); b.circle(16, { side: -1 }); b.ring('fire', 5, 12.5).ring('rockbig', 4, 6.5, { s: 1.3, a: 0.4 }).spawnRing(8, 9.5); } },
  { name: 'Crow Summit', pic: 'summit', what: 'Small and high, with a long way down', kanji: '烏頂', theme: 'peaks', build(b) { b.go(4, { w: 5 }); b.circle(15, { side: -1 }); b.ring('banner', 6, 12.6).ring('rockbig', 3, 5.5, { s: 1.4 }).spawnRing(8, 8.5); } },
  { name: 'Fox Shrine Grounds', pic: 'shrine', what: 'Wide open, gates to dodge through', kanji: '狐境', theme: 'shrine', build(b) { b.go(4, { w: 5 }); b.circle(17); b.ring('torii', 4, 11, { s: 1.2 }).ring('stoneLantern', 8, 15).ring('foxStatue', 4, 6, { a: 0.78 }).spawnRing(8, 9); } },
  { name: 'Castle Rooftops', pic: 'rooftops', what: 'Fire bowls, and a fall on every side', kanji: '城屋', theme: 'castle', build(b) { b.go(4, { w: 5 }); b.circle(16, { side: -1 }); b.ring('banner', 8, 14).ring('fire', 4, 7, { a: 0.5 }).item('keep', 52, 0, { w: 15, d: 11, tiers: 4 }).spawnRing(8, 10); } },
  { name: 'Burned Village', kanji: '焼跡', pic: 'village', what: 'Houses to stalk and hide behind', theme: 'road', duel: true, build(b) { // street fighting: no edges, and hardly a clear line anywhere
    b.go(4, { w: 5 }); b.circle(20); b.item('hut', 11, -8.5, { ry: 0.35 }).item('hut', 12.5, 8.5, { ry: -0.5 }).item('hut', 28, -7.5, { ry: 2.7 }).item('hut', 29, 8, { ry: 3.6 }).item('cart', 20, 0.4, { ry: 0.7 }).item('cart', 21.2, -12, { ry: 2 }).item('cart', 19, 12.5, { ry: 0.3 });
    b.item('barrel', 21.4, 1.8).item('barrel', 18.6, -1.2).item('bales', 14, 0.6, { ry: 0.4 }).item('bales', 26.4, -0.4, { ry: 1.8 }).item('crate', 17, 6.6).item('crate', 23.4, -6.2, { ry: 0.6 }).item('brokenPost', 7, 2.6).item('brokenPost', 33, -2.4).item('fire', 20, -5).item('fire', 20, 5.6);
    b.spawns([[4.5, 0], [35.5, 0.5], [20, -16.5], [20, 16.5], [7.5, -14], [32.5, 13.8], [8, 13.5], [32, -13.5]]); } },
  { name: 'The Foundry', kanji: '鉄炎', pic: 'foundry', what: 'Indoors, cut in three by rivers of iron', theme: 'foothills', duel: true, build(b) { // narrow crossings that can be held, or leapt around
    b.go(4, { w: 5 }); b.hall(25, 32, { kit: 'works', H: 7.6, amb: 0.7, pits: [[10.5, -7.6, 3, 9.8, 'lava', 0.45], [10.5, 7.6, 3, 9.8, 'lava', 0.45], [21.5, -7.6, 3, 9.8, 'lava', 0.45], [21.5, 7.6, 3, 9.8, 'lava', 0.45]], pillars: [[5, -6, 0.32], [5, 6, 0.32], [16, -6, 0.32], [16, 6, 0.32], [27, -6, 0.32], [27, 6, 0.32]] });
    b.item('furnace', 16, 10.6, { ry: 1.57, s: 0.75 }).item('furnace', 16, -10.6, { ry: -1.57, s: 0.75 }).item('anvil', 16, 1.6).item('anvil', 16, -1.6, { ry: 1 }).item('crate', 1.4, -11).item('crate', 1.4, 11).item('crate', 30.6, -11).item('crate', 30.6, 11).item('andon', 1.6, 0).item('andon', 30.4, 0);
    b.spawns([[3, -9], [29, 9], [3, 9], [29, -9], [16, -7.8], [16, 7.8], [3.2, 2.6], [28.8, -2.6]]); } },
  { name: 'Twin Bridges', kanji: '二橋', pic: 'bridges', what: 'Three islands. Take the bridge, or jump', theme: 'steps', duel: true, build(b) { // whoever stands on a bridge can be kicked off it
    b.go(4, { w: 4, L: -1, R: -1 }); const o = { side: -1 }; b.circle(8.5, o); b.item('rockbig', 8.5, -4.2, { s: 1.2 }).lanterns(4, 5); b.spawns([[4, 0], [8.5, 5.4], [11.5, -5.4]]);
    b.go(1, { w: 2.4 }).bridge(11, 2.4).stones([[3, 5.2, 1.3], [6.6, 6.4, 1.2, 0.5], [9.8, 5, 1.3], [5.8, -5.6, 1.5]]); b.go(1); b.centre(b.circle(10, o)); b.item('torii', 10, 0, { s: 1.2 }).ring('stoneLantern', 4, 7.4, { a: 0.78 }); b.spawns([[10, 8], [10, -8]]);
    b.go(1, { w: 2.4 }).bridge(11, 2.4).stones([[3, -5.2, 1.3], [6.6, -6.4, 1.2, 0.5], [9.8, -5, 1.3], [5.8, 5.6, 1.5]]); b.go(1); b.circle(8.5, o); b.item('rockbig', 8.5, 4.2, { s: 1.2 }).lanterns(13, 5); b.spawns([[13, 0], [8.5, -5.4], [5.5, 5.4]]); } },
  { name: 'Lantern Grove', kanji: '灯森', pic: 'grove', what: 'Thick bamboo. You will hear them first', theme: 'woods', duel: true, build(b) { // clumps of bamboo hide a man, and leave lanes to charge down
    b.go(4, { w: 5 }); b.circle(19); b.grove('bamboo', 5, 7, 8, { a: 0.3 }).grove('bamboo', 9, 13, 8).ring('paperLantern', 6, 9.8, { a: 0.5 }).ring('foxStatue', 4, 3, { a: 0.78 }).ring('rockbig', 3, 15.4, { s: 1, a: 1.2 }).spawnRing(8, 10.4); } },
  { name: 'Storm Rampart', kanji: '風城', pic: 'rampart', what: 'One long wall. Nowhere to go but through', theme: 'wall', duel: true, build(b) { // forward or back, and a guardhouse in the middle to fight over
    b.go(4, { w: 3, L: -1, R: -1 }); const o = { side: -1 }; b.circle(10, o); b.ring('fire', 4, 7.6, { a: 0.78 }).item('crate', 10, -4.6, { ry: 0.4 }).item('barrel', 7.6, 4.4); b.spawns([[3.6, 0], [10, 6.6], [10, -7]]);
    b.go(12, { w: 2.7 }).spikes(6, -1.7, 1.9, 2.4).item('barrel', 9.4, 2); b.guardhouse(11, 12, { kit: 'fort', H: 3.4, side: -1, dw: 3.6, dh: 2.7, win: 'LR', winK: 'open', roof: 'hip', pillars: [[4, -2.6, 0.16], [4, 2.6, 0.16], [8, -2.6, 0.16], [8, 2.6, 0.16]] }).item('andon', 6, 0).item('rack', 10.9, -4, { ry: 3.14 }).item('rack', 1.1, 4); b.spawns([[6, -4.2], [6, 4.2]]);
    b.go(12, { w: 2.7 }).spikes(6, 1.7, 1.9, 2.4).item('barrel', 2.6, -2); b.circle(10, o); b.ring('fire', 4, 7.6, { a: 0.78 }).item('crate', 10, 4.6, { ry: 0.4 }).item('barrel', 12.4, -4.4); b.spawns([[16.4, 0], [10, -6.6], [10, 7]]); } },
  { name: 'Frozen Mirror', kanji: '無風', pic: 'mirror', what: 'Black ice in the middle, spikes at the rim', theme: 'peaks', duel: true, build(b) { // on the ice you keep the speed you came with
    b.go(4, { w: 5 }); b.circle(18); b.rink(18, 0, 10.5).item('ice', 18, 0, { s: 1.7 }).ring('ice', 5, 7.4, { s: 1.1, a: 0.3 }).ring('rockbig', 4, 13.4, { s: 1, a: 0.4 }).spikeRing(12, 16.4).spawnRing(8, 12.4); } },
];

export const TAUNTS = {
  ronin: ['The Ronin barely broke a sweat.', 'Kaito sheathes his blade. Slowly. Smugly.', 'Watch for the glint. Or don\'t. He enjoys this.', 'Blue means do NOT hit him. You hit him.'],
  oni: ['The Oni would like a rematch. Mostly to laugh at you.', 'You were tenderized.', 'Pro tip: shockwaves are not trampolines.', 'Gōki is using you as a club now.'],
  tengu: ['Blown away. Literally.', 'The Tengu caws in a mocking tone.', 'E. Plant. Hold. Live.', 'Gravity remains undefeated.'],
  kitsune: ['You hit the wrong fox. Probably several times.', 'Kuzunoha giggles from three places at once.', 'Shadows. Look for the shadow.', 'Foxfire: warm, cozy, fatal.'],
  shogun: ['The Shogun did not even remove his helmet.', 'Kneel, it said. You did. Permanently.', 'So close. Or so far. Hard to tell from the floor.', 'The archers send their regards.'],
  ambush: ['They brought friends. You brought a sword. Uneven.', 'Surrounded, outnumbered, and now horizontal.', 'The gate opens again when they are ALL dead. Not you. Them.'],
  stage: ['You died in the warm-up.', 'The bosses are further ahead. Just saying.', 'An archer is writing a poem about you.', 'Your ancestors are watching. They are wincing.'],
};
