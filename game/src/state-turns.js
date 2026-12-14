// state-turns.js — the living battle: one state object, turn structure,
// movement reach, combat maths, abilities and the rising tide.
// Rendering and input only read this state and call these actions.

import {
  BOARD_W, BOARD_H, TERRAIN, HERO_CLASSES, ENEMY_KINDS, MISSIONS,
  TIDE_PERIOD, TIDE_DAMAGE, LANTERN_HEAL, FLANK_BONUS, SCORE,
} from './data-missions.js';

// A tiny seeded generator so screenshot scenes and replays are stable,
// while normal play still gets a little damage variance.
export function makeRng(seed) {
  let s = (seed >>> 0) || 123456789;
  return function nextRandom() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const S = {
  screen: 'title',          // title | briefing | battle | victory | defeat
  missionIndex: 0,
  mission: MISSIONS[0],
  grid: [],                 // terrain characters, grid[y][x]
  units: [],
  round: 1,
  phase: 'player',          // player | enemy | over
  selectedId: null,
  mode: 'move',             // move | ability (what a tile click means)
  cursor: { x: 1, y: 6 },
  hover: null,              // tile under the mouse
  banner: '',
  bannerUntil: 0,
  log: [],
  floaters: [],             // rising damage / heal numbers
  particles: [],            // splash, spark and lantern motes
  shake: 0,
  muted: false,
  helpOpen: false,
  rng: makeRng(20261214),
  frozenTime: null,         // screenshot scenes pin the clock
  campaignScore: 0,
  missionsWon: 0,
  totalRounds: 0,
  lastScoreBreakdown: null,
  enemyQueue: [],
  busyUntil: 0,
};

let nextUnitId = 1;

export function nowMs() {
  return S.frozenTime !== null ? S.frozenTime : performance.now();
}

function spawnUnit(side, specKey, x, y) {
  const spec = side === 'hero' ? HERO_CLASSES[specKey] : ENEMY_KINDS[specKey];
  return {
    id: nextUnitId++, side, key: specKey, spec,
    name: spec.name, title: spec.title || spec.name,
    x, y, drawX: x, drawY: y, lungeX: 0, lungeY: 0,
    hp: spec.maxHp, maxHp: spec.maxHp,
    ap: side === 'hero' ? 2 : 0,
    cooldown: 0, alive: true,
    faceX: side === 'hero' ? 1 : -1, faceY: 0,
    flashUntil: 0, acted: false,
  };
}

export function startMission(index, keepScore) {
  S.missionIndex = index;
  S.mission = MISSIONS[index];
  S.grid = S.mission.map.map((row) => row.split(''));
  S.units = [];
  for (const h of S.mission.heroes) S.units.push(spawnUnit('hero', h.cls, h.x, h.y));
  for (const e of S.mission.enemies) S.units.push(spawnUnit('enemy', e.kind, e.x, e.y));
  S.round = 1;
  S.phase = 'player';
  S.mode = 'move';
  S.floaters = [];
  S.particles = [];
  S.enemyQueue = [];
  S.log = [`${S.mission.name} — ${S.mission.objective}.`];
  if (!keepScore) { S.campaignScore = 0; S.missionsWon = 0; S.totalRounds = 0; }
  selectUnit(heroesAlive()[0]);
  S.cursor = { x: S.units[0].x, y: S.units[0].y };
  showBanner(S.mission.name, 2200);
}

export function showBanner(text, ms) {
  S.banner = text;
  S.bannerUntil = nowMs() + (ms || 1600);
}

export function pushLog(text) {
  S.log.unshift(text);
  S.log = S.log.slice(0, 5);
}

export function tileChar(x, y) {
  if (x < 0 || y < 0 || x >= BOARD_W || y >= BOARD_H) return 'r';
  return S.grid[y][x];
}

export function terrainAt(x, y) {
  return TERRAIN[tileChar(x, y)];
}

export function unitAt(x, y) {
  return S.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function heroesAlive() {
  return S.units.filter((u) => u.alive && u.side === 'hero');
}

export function enemiesAlive() {
  return S.units.filter((u) => u.alive && u.side === 'enemy');
}

export function selectedUnit() {
  return S.units.find((u) => u.id === S.selectedId && u.alive) || null;
}

export function selectUnit(unit) {
  S.selectedId = unit ? unit.id : null;
  S.mode = 'move';
  if (unit) S.cursor = { x: unit.x, y: unit.y };
}

export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

// --- The tide -----------------------------------------------------------
// Rounds 3, 6, 9... flood every low tidal flat at the start of the round.
// The forecast always names the wait, and the round before a flood the
// doomed tiles pulse with warning markers so positioning is a real choice.
export function tideRisesThisRound() {
  return S.round % TIDE_PERIOD === 0;
}

export function roundsUntilTide() {
  const r = S.round % TIDE_PERIOD;
  return r === 0 ? 0 : TIDE_PERIOD - r;
}

export function tileFloodedNow(x, y) {
  return tideRisesThisRound() && terrainAt(x, y).floods;
}

export function tileFloodsNextRound(x, y) {
  return roundsUntilTide() === 1 && terrainAt(x, y).floods;
}

// --- Movement -----------------------------------------------------------
// Breadth-first reach: blockers and enemy bodies stop a path, allies may
// be passed but not stood on. Returns a Map of "x,y" -> step cost.
export function reachableTiles(unit) {
  const reach = new Map();
  if (!unit || !unit.alive) return reach;
  const seen = new Map([[`${unit.x},${unit.y}`, 0]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    const cur = queue.shift();
    if (cur.cost >= unit.spec.move) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      const key = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= BOARD_W || ny >= BOARD_H) continue;
      if (seen.has(key)) continue;
      if (!terrainAt(nx, ny).walkable) continue;
      const body = unitAt(nx, ny);
      if (body && body.side !== unit.side) continue;
      seen.set(key, cur.cost + 1);
      queue.push({ x: nx, y: ny, cost: cur.cost + 1 });
      if (!body) reach.set(key, cur.cost + 1);
    }
  }
  return reach;
}

export function inRangeBand(unit, tx, ty) {
  const d = manhattan(unit.x, unit.y, tx, ty);
  return d >= unit.spec.minRange && d <= unit.spec.range;
}

export function attackTargets(unit) {
  if (!unit || unit.ap < 1) return [];
  return S.units.filter((u) =>
    u.alive && u.side !== unit.side && inRangeBand(unit, u.x, u.y));
}

// Flanking: striking from the side or behind the defender's facing.
export function isFlanking(attacker, defender) {
  const dx = Math.sign(attacker.x - defender.x);
  const dy = Math.sign(attacker.y - defender.y);
  return dx * defender.faceX + dy * defender.faceY <= 0;
}

export function previewDamage(attacker, defender) {
  let lo = attacker.spec.dmgMin;
  let hi = attacker.spec.dmgMax;
  let flank = false;
  if (attacker.key === 'runner' && isFlanking(attacker, defender)) {
    lo += FLANK_BONUS; hi += FLANK_BONUS; flank = true;
  }
  return { lo, hi, flank, lethal: lo >= defender.hp };
}

function rollDamage(attacker, defender) {
  const p = previewDamage(attacker, defender);
  return p.lo + Math.floor(S.rng() * (p.hi - p.lo + 1));
}

// --- Effects ------------------------------------------------------------
export function addFloater(x, y, text, color) {
  S.floaters.push({ x, y, text, color, born: nowMs() });
}

export function burstParticles(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = S.rng() * Math.PI * 2;
    const v = (0.25 + S.rng() * 0.75) * (speed || 1);
    S.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7,
      born: nowMs(), life: 550 + S.rng() * 650, color,
      size: 2 + S.rng() * 3.4,
    });
  }
}

function faceToward(unit, tx, ty) {
  const dx = Math.sign(tx - unit.x);
  const dy = Math.sign(ty - unit.y);
  if (dx !== 0 || dy !== 0) { unit.faceX = dx; unit.faceY = dy; }
}

function hurtUnit(unit, amount, sourceLabel) {
  unit.hp = Math.max(0, unit.hp - amount);
  unit.flashUntil = nowMs() + 260;
  addFloater(unit.x, unit.y, `-${amount}`, unit.side === 'hero' ? '#ff8a7a' : '#ffe45e');
  burstParticles(unit.x, unit.y, unit.side === 'hero' ? '#ff8a7a' : '#ffd23e', 10, 1.1);
  if (unit.hp <= 0 && unit.alive) {
    unit.alive = false;
    burstParticles(unit.x, unit.y, '#e8f4f2', 26, 1.6);
    pushLog(`${unit.name} is down${sourceLabel ? ` (${sourceLabel})` : ''}.`);
    if (S.selectedId === unit.id) {
      const next = heroesAlive().find((h) => h.ap > 0) || heroesAlive()[0];
      selectUnit(next || null);
    }
  }
}

function healUnit(unit, amount) {
  const real = Math.min(amount, unit.maxHp - unit.hp);
  if (real <= 0) return 0;
  unit.hp += real;
  addFloater(unit.x, unit.y, `+${real}`, '#7dffb0');
  burstParticles(unit.x, unit.y, '#ffe98a', 12, 0.7);
  return real;
}

// --- Actions ------------------------------------------------------------
export function applyMove(unit, tx, ty) {
  if (!unit || unit.ap < 1) return false;
  if (!reachableTiles(unit).has(`${tx},${ty}`)) return false;
  faceToward(unit, tx, ty);
  unit.x = tx; unit.y = ty;
  unit.ap -= 1;
  S.cursor = { x: tx, y: ty };
  burstParticles(tx, ty, '#7fe8dc', 6, 0.55);
  if (terrainAt(tx, ty).kind === 'lamp' && unit.side === 'hero') {
    const healed = healUnit(unit, LANTERN_HEAL);
    if (healed > 0) pushLog(`${unit.name} rests in lantern light (+${healed} HP).`);
  }
  pushLog(`${unit.name} moves to ${'ABCDEFGH'[tx]}${ty + 1}.`);
  return true;
}

export function applyAttack(attacker, defender) {
  if (!attacker || !defender || attacker.ap < 1) return 0;
  if (!inRangeBand(attacker, defender.x, defender.y)) return 0;
  faceToward(attacker, defender.x, defender.y);
  attacker.ap -= 1;
  attacker.lungeX = Math.sign(defender.x - attacker.x) * 0.28;
  attacker.lungeY = Math.sign(defender.y - attacker.y) * 0.28;
  const dmg = rollDamage(attacker, defender);
  const flank = attacker.key === 'runner' && isFlanking(attacker, defender);
  hurtUnit(defender, dmg, flank ? 'flanking strike' : '');
  pushLog(`${attacker.name} hits ${defender.name} for ${dmg}${flank ? ' (flank +4)' : ''}.`);
  checkBattleEnd();
  return dmg;
}

// Ability targeting shapes differ per hero; this lists legal click targets
// as {x, y, unit?} so input and rendering share one truth.
export function abilityTargets(unit) {
  if (!unit || unit.side !== 'hero' || unit.ap < 1 || unit.cooldown > 0) return [];
  const ab = unit.spec.ability;
  if (unit.key === 'keeper') return [{ x: unit.x, y: unit.y, unit }];
  if (unit.key === 'marksman') {
    return enemiesAlive()
      .filter((e) => manhattan(unit.x, unit.y, e.x, e.y) <= ab.range)
      .map((e) => ({ x: e.x, y: e.y, unit: e }));
  }
  // Reef Runner dash: any free walkable tile within reach, blockers ignored.
  const out = [];
  for (let y = 0; y < BOARD_H; y++) {
    for (let x = 0; x < BOARD_W; x++) {
      if (manhattan(unit.x, unit.y, x, y) === 0) continue;
      if (manhattan(unit.x, unit.y, x, y) > ab.range) continue;
      if (!terrainAt(x, y).walkable || unitAt(x, y)) continue;
      out.push({ x, y });
    }
  }
  return out;
}

export function applyAbility(unit, tx, ty) {
  const legal = abilityTargets(unit).some((t) => t.x === tx && t.y === ty);
  if (!legal) return false;
  unit.ap -= 1;
  unit.cooldown = unit.spec.ability.cooldown;
  S.mode = 'move';
  if (unit.key === 'keeper') {
    showBanner('✦ Lantern Bloom', 1300);
    let healed = 0;
    for (const ally of heroesAlive()) {
      if (manhattan(unit.x, unit.y, ally.x, ally.y) <= 2) healed += healUnit(ally, 10);
    }
    burstParticles(unit.x, unit.y, '#ffe98a', 42, 1.9);
    pushLog(`Sela blooms the lantern: ${healed} HP restored.`);
  } else if (unit.key === 'marksman') {
    showBanner('➶ Piercing Surge', 1300);
    const victims = enemiesAlive().filter((e) => manhattan(tx, ty, e.x, e.y) <= 1);
    faceToward(unit, tx, ty);
    for (const v of victims) hurtUnit(v, 6, 'Piercing Surge');
    burstParticles(tx, ty, '#2ee6c8', 34, 1.7);
    pushLog(`Rin's surge strikes ${victims.length} raider(s) for 6.`);
  } else if (unit.key === 'runner') {
    showBanner('⚡ Shadow Dash', 1100);
    burstParticles(unit.x, unit.y, '#ff9f43', 18, 1.2);
    faceToward(unit, tx, ty);
    unit.x = tx; unit.y = ty;
    S.cursor = { x: tx, y: ty };
    burstParticles(tx, ty, '#ff9f43', 18, 1.2);
    pushLog(`Kito dashes to ${'ABCDEFGH'[tx]}${ty + 1}.`);
  }
  checkBattleEnd();
  return true;
}

// --- Round flow ---------------------------------------------------------
export function endPlayerTurn() {
  if (S.phase !== 'player' || S.screen !== 'battle') return false;
  S.phase = 'enemy';
  S.mode = 'move';
  S.enemyQueue = enemiesAlive().slice().sort((a, b) => b.spec.speed - a.spec.speed);
  showBanner('Enemy phase', 1100);
  pushLog('— Enemy phase —');
  return true;
}

export function beginPlayerRound() {
  S.round += 1;
  S.totalRounds += 1;
  S.phase = 'player';
  for (const hero of heroesAlive()) {
    hero.ap = 2;
    hero.cooldown = Math.max(0, hero.cooldown - 1);
  }
  if (tideRisesThisRound()) {
    showBanner('🌊 THE TIDE RISES', 2100);
    S.shake = 7;
    pushLog('The tide floods every low tile!');
    for (const unit of S.units) {
      if (!unit.alive || !tileFloodedNow(unit.x, unit.y)) continue;
      if (unit.side === 'hero') unit.ap = Math.max(0, unit.ap - 1);
      burstParticles(unit.x, unit.y, '#54d8ff', 22, 1.5);
      hurtUnit(unit, TIDE_DAMAGE, 'floodwater');
      pushLog(`${unit.name} is caught by the flood (-${TIDE_DAMAGE} HP${unit.side === 'hero' ? ', -1 AP' : ''}).`);
    }
  } else if (roundsUntilTide() === 1) {
    showBanner('⚠ Tide rises next round — clear the blue tiles!', 1900);
  } else {
    showBanner(`Round ${S.round} — your move`, 1200);
  }
  const first = heroesAlive().find((h) => h.ap > 0) || heroesAlive()[0];
  selectUnit(first || null);
  checkBattleEnd();
}

export function scoreBreakdown() {
  const heroes = heroesAlive();
  const hpLeft = heroes.reduce((sum, h) => sum + h.hp, 0);
  const parts = {
    missions: S.missionsWon * SCORE.mission,
    heroesAlive: heroes.length * SCORE.heroAlive,
    hp: hpLeft * SCORE.hpPoint,
    rounds: -S.totalRounds * SCORE.roundCost,
  };
  parts.total = Math.max(0, S.campaignScore + parts.missions + parts.heroesAlive + parts.hp + parts.rounds);
  return parts;
}

export function checkBattleEnd() {
  if (S.screen !== 'battle' || S.phase === 'over') return;
  if (enemiesAlive().length === 0) {
    S.phase = 'over';
    S.missionsWon += 1;
    S.lastScoreBreakdown = scoreBreakdown();
    S.screen = 'victory';
    showBanner('🏮 Harbour held!', 2600);
    pushLog('Every raider is driven off. The lanterns stay lit.');
  } else if (heroesAlive().length === 0) {
    S.phase = 'over';
    S.lastScoreBreakdown = scoreBreakdown();
    S.screen = 'defeat';
    showBanner('The lanterns go dark…', 2600);
  }
}

// Turn order for the top bar: fastest first, heroes win ties.
export function turnOrder() {
  return S.units.slice().sort((a, b) =>
    (b.spec.speed - a.spec.speed) || (a.side === b.side ? a.id - b.id : a.side === 'hero' ? -1 : 1));
}
