// enemy-ai.js — readable raider behaviour. Each enemy picks the hero it
// can hurt most (weakest first, distance as a tiebreak), walks to the best
// firing tile, avoids ground that floods next round when it has a choice,
// and attacks if a hero ends up inside its range band.

import {
  S, heroesAlive, reachableTiles, manhattan, inRangeBand,
  tileFloodsNextRound, tileFloodedNow, applyAttack, pushLog, burstParticles,
} from './state-turns.js';

// Score a hero as a target: low health is tempting, far away is not, and a
// hero the enemy can already hit is the most tempting of all.
export function chooseTarget(enemy) {
  let best = null;
  let bestScore = Infinity;
  for (const hero of heroesAlive()) {
    const dist = manhattan(enemy.x, enemy.y, hero.x, hero.y);
    let score = hero.hp * 2 + dist * 3;
    if (inRangeBand(enemy, hero.x, hero.y)) score -= 40;
    if (hero.key === 'marksman') score -= 6; // raiders hate being shot
    if (score < bestScore) { bestScore = score; best = hero; }
  }
  return best;
}

// Pick the destination tile: prefer a tile that puts the target inside the
// range band, then closeness, then dry feet. Flood-warning and flooded
// tiles carry a heavy penalty, so raiders step out of the blue if they can.
export function chooseDestination(enemy, target) {
  const reach = reachableTiles(enemy);
  let best = { x: enemy.x, y: enemy.y };
  let bestScore = destinationScore(enemy, target, enemy.x, enemy.y);
  for (const key of reach.keys()) {
    const [x, y] = key.split(',').map(Number);
    const score = destinationScore(enemy, target, x, y);
    if (score < bestScore) { bestScore = score; best = { x, y }; }
  }
  return best;
}

function destinationScore(enemy, target, x, y) {
  const dist = manhattan(x, y, target.x, target.y);
  const inBand = dist >= enemy.spec.minRange && dist <= enemy.spec.range;
  let score = dist * 4;
  if (inBand) score -= 60;
  if (dist < enemy.spec.minRange) score += 30; // archers back away
  if (tileFloodsNextRound(x, y)) score += 45;
  if (tileFloodedNow(x, y)) score += 45;
  return score;
}

// One enemy activation. Returns a short verb so the main loop can play the
// right sound and pace the animation between raiders.
export function takeEnemyTurn(enemy) {
  if (!enemy.alive || heroesAlive().length === 0) return 'idle';
  enemy.ap = 2;
  const target = chooseTarget(enemy);
  if (!target) return 'idle';

  // Already in range: strike first, then shuffle to safer ground.
  if (inRangeBand(enemy, target.x, target.y)) {
    applyAttack(enemy, target);
    const safe = chooseDestination(enemy, target);
    if ((safe.x !== enemy.x || safe.y !== enemy.y) && enemy.ap > 0) {
      stepEnemyTo(enemy, safe.x, safe.y);
    }
    return 'attack';
  }

  const dest = chooseDestination(enemy, target);
  let moved = false;
  if (dest.x !== enemy.x || dest.y !== enemy.y) {
    moved = stepEnemyTo(enemy, dest.x, dest.y);
  }
  const freshTarget = chooseTarget(enemy);
  if (freshTarget && enemy.ap > 0 && inRangeBand(enemy, freshTarget.x, freshTarget.y)) {
    applyAttack(enemy, freshTarget);
    return 'attack';
  }
  if (moved) pushLog(`${enemy.name} advances on ${target.name}.`);
  return moved ? 'move' : 'idle';
}

function stepEnemyTo(enemy, tx, ty) {
  if (enemy.ap < 1) return false;
  if (!reachableTiles(enemy).has(`${tx},${ty}`)) return false;
  enemy.faceX = Math.sign(tx - enemy.x) || enemy.faceX;
  enemy.faceY = Math.sign(ty - enemy.y);
  enemy.x = tx;
  enemy.y = ty;
  enemy.ap -= 1;
  burstParticles(tx, ty, '#9fb7c9', 5, 0.45);
  return true;
}

// The main loop calls this on a timer during the enemy phase; one raider
// acts per call so the player can follow every move.
export function runNextEnemy() {
  while (S.enemyQueue.length) {
    const enemy = S.enemyQueue.shift();
    if (enemy.alive) return takeEnemyTurn(enemy);
  }
  return null;
}
