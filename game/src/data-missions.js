// data-missions.js — every static fact of Lantern Grid: terrain, unit
// classes, hero roster, enemy kinds and the three campaign missions.
// No logic lives here; state-turns.js turns this data into a live battle.

export const BOARD_W = 8;
export const BOARD_H = 8;
export const TIDE_PERIOD = 3;      // the tide rises every third round
export const TIDE_DAMAGE = 4;      // flood damage for standing in low water
export const LANTERN_HEAL = 6;     // ending a move on a lantern tile heals

// Terrain legend used by the mission maps below.
//   dock  wooden pier planks, normal ground
//   stone raised harbour stone, always above the flood line
//   low   low tidal flat: floods when the tide rises
//   rock  reef rock, blocks movement and shots feel solid behind it
//   crate stacked fish crates, blocks movement
//   lamp  a lit harbour lantern: heals a hero who ends a move on it
export const TERRAIN = {
  '.': { kind: 'dock',  name: 'Pier planks',   walkable: true,  floods: false, lift: 0 },
  's': { kind: 'stone', name: 'Harbour stone', walkable: true,  floods: false, lift: 10 },
  'w': { kind: 'low',   name: 'Tidal flat',    walkable: true,  floods: true,  lift: -4 },
  'r': { kind: 'rock',  name: 'Reef rock',     walkable: false, floods: false, lift: 26 },
  'c': { kind: 'crate', name: 'Fish crates',   walkable: false, floods: false, lift: 18 },
  'L': { kind: 'lamp',  name: 'Lantern tile',  walkable: true,  floods: false, lift: 6 },
};

// The three heroes. Each has hit points, movement, attack range, a damage
// band shown in the preview, and one signature ability with a cooldown.
export const HERO_CLASSES = {
  keeper: {
    key: 'keeper', name: 'Sela', title: 'Lantern Keeper', glyph: '✦',
    maxHp: 36, move: 3, range: 1, minRange: 1, dmgMin: 7, dmgMax: 10, speed: 6,
    color: '#ffd23e', cloak: '#8a6a12', trim: '#fff3b0',
    ability: {
      name: 'Lantern Bloom', cooldown: 3, range: 0,
      text: 'Heal every ally within 2 tiles for 10 HP.',
    },
    blurb: 'Tank of the pier. Her lantern mends friends and holds the line.',
  },
  marksman: {
    key: 'marksman', name: 'Rin', title: 'Tide Marksman', glyph: '➶',
    maxHp: 24, move: 3, range: 4, minRange: 2, dmgMin: 6, dmgMax: 11, speed: 8,
    color: '#2ee6c8', cloak: '#0d5c52', trim: '#c8fff4',
    ability: {
      name: 'Piercing Surge', cooldown: 3, range: 4,
      text: 'A tide-charged shot: 6 damage to the target and its neighbours.',
    },
    blurb: 'Long range, fragile up close. Keep two tiles of water between her and trouble.',
  },
  runner: {
    key: 'runner', name: 'Kito', title: 'Reef Runner', glyph: '⚡',
    maxHp: 28, move: 5, range: 1, minRange: 1, dmgMin: 8, dmgMax: 13, speed: 10,
    color: '#ff9f43', cloak: '#7a3c10', trim: '#ffe3c2',
    ability: {
      name: 'Shadow Dash', cooldown: 2, range: 3,
      text: 'Dash to any tile within 3, ignoring blockers. Flanking hits deal +4.',
    },
    blurb: 'Fastest feet on the reef. Strikes from the side or behind hit harder.',
  },
};

// The raiders who want the harbour lanterns dark.
export const ENEMY_KINDS = {
  raider: {
    key: 'raider', name: 'Dock Raider', glyph: '†',
    maxHp: 18, move: 4, range: 1, minRange: 1, dmgMin: 4, dmgMax: 7, speed: 7,
    color: '#ff5d5d', cloak: '#5e1a22', trim: '#ffd2d2',
    blurb: 'Charges the weakest hero it can reach.',
  },
  archer: {
    key: 'archer', name: 'Gull Archer', glyph: '➹',
    maxHp: 14, move: 3, range: 3, minRange: 2, dmgMin: 3, dmgMax: 6, speed: 9,
    color: '#ff7ab6', cloak: '#5c1d3d', trim: '#ffe0ef',
    blurb: 'Picks at heroes from three tiles away.',
  },
  brute: {
    key: 'brute', name: 'Breakwater Brute', glyph: '⬢',
    maxHp: 42, move: 2, range: 1, minRange: 1, dmgMin: 8, dmgMax: 12, speed: 3,
    color: '#c86bff', cloak: '#3c1d5c', trim: '#eed9ff',
    blurb: 'Slow, enormous, and very hard to move. Kite it through the flood.',
  },
};

// Three missions: a hand-drawn 8x8 map each (rows are y, characters are x),
// hero start tiles and the enemy force. Later missions flood more of the
// board, so tide planning matters more every night.
export const MISSIONS = [
  {
    name: 'Mission 1 — First Lanterns',
    brief: 'Raiders are snuffing the pier lanterns. Drive them off the dock before the third tide, and keep Sela standing.',
    objective: 'Defeat every raider',
    map: [
      '..c...r.',
      '.ww..s..',
      '.w.L....',
      '....cc..',
      '..s..ww.',
      '....wL..',
      '.r..ww..',
      '.....c..',
    ],
    heroes: [ { cls: 'keeper', x: 1, y: 6 }, { cls: 'marksman', x: 0, y: 7 }, { cls: 'runner', x: 2, y: 7 } ],
    enemies: [
      { kind: 'raider', x: 6, y: 1 }, { kind: 'raider', x: 5, y: 2 },
      { kind: 'archer', x: 7, y: 0 }, { kind: 'raider', x: 6, y: 4 },
    ],
  },
  {
    name: 'Mission 2 — The Sunken Market',
    brief: 'The market flats flood hard tonight. Archers hold the stone stalls — use the lantern tiles, and never end a round standing in the blue.',
    objective: 'Defeat every raider',
    map: [
      '.s..wwr.',
      '..ww..s.',
      'c.wLww..',
      '..ww..c.',
      '.s.wwL..',
      '..w..ww.',
      '.rww.s..',
      '...ww..c',
    ],
    heroes: [ { cls: 'keeper', x: 1, y: 7 }, { cls: 'marksman', x: 0, y: 6 }, { cls: 'runner', x: 2, y: 6 } ],
    enemies: [
      { kind: 'raider', x: 6, y: 1 }, { kind: 'archer', x: 7, y: 2 },
      { kind: 'raider', x: 5, y: 4 }, { kind: 'archer', x: 6, y: 6 },
      { kind: 'raider', x: 7, y: 5 },
    ],
  },
  {
    name: 'Mission 3 — Breakwater',
    brief: 'A Breakwater Brute leads the last assault. Lure it onto the tidal flats, let the sea soften it, then finish it together.',
    objective: 'Defeat the Brute and its raiders',
    map: [
      'r..ww..s',
      '..cww...',
      '.ww.Lw..',
      's.ww..c.',
      '..wwLww.',
      '.c..ww.s',
      '..ww..r.',
      '.s..ww..',
    ],
    heroes: [ { cls: 'keeper', x: 1, y: 7 }, { cls: 'marksman', x: 0, y: 7 }, { cls: 'runner', x: 2, y: 7 } ],
    enemies: [
      { kind: 'brute', x: 6, y: 2 }, { kind: 'raider', x: 5, y: 1 },
      { kind: 'archer', x: 7, y: 0 }, { kind: 'raider', x: 6, y: 5 },
      { kind: 'archer', x: 7, y: 6 },
    ],
  },
];

export const FLANK_BONUS = 4;
export const SCORE = { mission: 1000, heroAlive: 150, hpPoint: 5, roundCost: 25 };
