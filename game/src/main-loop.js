// main-loop.js — boot, screen flow, enemy-phase pacing, animation updates
// and the deterministic screenshot scenes (?shot=cover|title|tide|victory).
// Everything visual is delegated to render-isometric.js.

import {
  S, startMission, selectUnit, beginPlayerRound, scoreBreakdown, endPlayerTurn,
  addFloater, burstParticles, showBanner, makeRng, heroesAlive,
} from './state-turns.js';
import { drawScene } from './render-isometric.js';
import { attachInput, armAbility } from './input-controls.js';
import { runNextEnemy } from './enemy-ai.js';
import { sfx, unlockAudio } from './audio-synth.js';
import { MISSIONS } from './data-missions.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
document.getElementById('fallback').style.display = 'none';

let enemyTimer = 0;
let lastFrame = performance.now();
let announcedEnd = '';

function goToBriefing(index, keepScore) {
  startMission(index, keepScore);
  S.screen = 'briefing';
}

function beginBattle() {
  S.screen = 'battle';
  showBanner(`${S.mission.name}`, 2000);
  sfx.select();
}

const handlers = {
  onButton(id) {
    unlockAudio();
    if (id === 'startCampaign') goToBriefing(0, false);
    else if (id === 'beginMission') beginBattle();
    else if (id === 'nextMission') goToBriefing(Math.min(S.missionIndex + 1, MISSIONS.length - 1), true);
    else if (id === 'restartCampaign') goToBriefing(0, false);
    else if (id === 'retryMission' || id === 'restartMission') {
      startMission(S.missionIndex, true);
      beginBattle();
    } else if (id === 'toTitle') {
      startMission(0, false);
      stageTitleScene();
      S.screen = 'title';
    } else if (id === 'endTurn') {
      if (endPlayerTurn()) { sfx.endTurn(); handlers.onEnemyPhase(); }
    } else if (id === 'ability') armAbility();
    else if (id === 'openHelp') S.helpOpen = true;
    else if (id === 'closeHelp') S.helpOpen = false;
    else if (id === 'toggleMute') {
      S.muted = !S.muted;
      if (!S.muted) sfx.click();
    }
  },
  onEnemyPhase() {
    enemyTimer = performance.now() + 650;
  },
  onBattleEnd() {
    announceEndOnce();
  },
};

function announceEndOnce() {
  if (S.screen === 'victory' && announcedEnd !== 'victory') {
    announcedEnd = 'victory';
    sfx.victory();
  } else if (S.screen === 'defeat' && announcedEnd !== 'defeat') {
    announcedEnd = 'defeat';
    sfx.defeat();
  } else if (S.screen === 'battle') {
    announcedEnd = '';
  }
}

// Enemy phase pacing: one raider acts every ~0.8s so moves stay readable.
function stepEnemyPhase(now) {
  if (S.screen !== 'battle' || S.phase !== 'enemy' || now < enemyTimer) return;
  const next = S.enemyQueue.find((u) => u.alive);
  S.activeEnemyId = next ? next.id : null;
  const verb = runNextEnemy();
  if (verb === 'attack') { sfx.swing(); sfx.hurt(); }
  else if (verb === 'move') sfx.step();
  enemyTimer = now + 820;
  if (S.screen !== 'battle') { announceEndOnce(); return; }
  if (!S.enemyQueue.some((u) => u.alive)) {
    S.activeEnemyId = null;
    const before = S.round;
    beginPlayerRound();
    if (S.round !== before && S.round % 3 === 0) sfx.tide();
    else if (S.round % 3 === 2) sfx.warn();
    announceEndOnce();
  }
}

function updateAnimations(now, dt) {
  const ease = Math.min(1, dt / 150);
  for (const unit of S.units) {
    unit.drawX += (unit.x - unit.drawX) * ease;
    unit.drawY += (unit.y - unit.drawY) * ease;
    unit.lungeX *= Math.pow(0.0018, dt / 1000);
    unit.lungeY *= Math.pow(0.0018, dt / 1000);
    if (Math.abs(unit.lungeX) < 0.002) unit.lungeX = 0;
    if (Math.abs(unit.lungeY) < 0.002) unit.lungeY = 0;
  }
  if (S.frozenTime === null) {
    S.particles = S.particles.filter((p) => now - p.born < p.life);
    S.floaters = S.floaters.filter((f) => now - f.born < 1250);
    S.shake = Math.max(0, S.shake - dt * 0.02);
  }
}

function frame(now) {
  const dt = Math.min(80, now - lastFrame);
  lastFrame = now;
  stepEnemyPhase(now);
  updateAnimations(now, dt);
  drawScene(ctx);
  if (!window.__lanternReady) window.__lanternReady = true;
  requestAnimationFrame(frame);
}

// --- Screenshot scenes ------------------------------------------------------
// Deterministic staged states rendered by the real game code, so the store
// screenshots show exactly what a player sees: cover battle, title, the
// tide rising with an ability armed, and the final score screen.
function place(unit, x, y, hp, ap) {
  unit.x = x; unit.y = y; unit.drawX = x; unit.drawY = y;
  if (hp !== undefined) unit.hp = hp;
  if (ap !== undefined) unit.ap = ap;
}

function stageTitleScene() {
  const [keeper, marksman, runner, ...foes] = S.units;
  place(keeper, 2, 5); place(marksman, 1, 6); place(runner, 3, 6);
  place(foes[0], 6, 2); place(foes[1], 5, 3); place(foes[2], 7, 1); place(foes[3], 6, 4);
  selectUnit(keeper);
}

function stageCoverScene() {
  startMission(1, false);
  S.screen = 'battle';
  S.round = 2; // tide warning round: blue tiles pulse with 💧
  S.totalRounds = 5;
  const [keeper, marksman, runner, raiderA, archerA, raiderB, archerB, raiderC] = S.units;
  place(keeper, 2, 5, 27, 1);
  place(marksman, 4, 5, 22, 2);
  place(runner, 2, 7, 19, 2);
  place(raiderA, 6, 3, 12);
  place(archerA, 7, 1, 14);
  place(raiderB, 3, 1, 18);
  place(archerB, 6, 6, 9);
  place(raiderC, 5, 5, 15);
  keeper.cooldown = 0; marksman.cooldown = 0; runner.cooldown = 1;
  selectUnit(marksman);
  S.cursor = { x: 6, y: 6 };
  S.hover = { x: 6, y: 6 }; // damage preview on the archer
  S.log = [
    'Rin lines up the Gull Archer — 6–11 damage.',
    '⚠ Tide rises next round: clear the 💧 tiles!',
    'Sela rests in lantern light (+6 HP).',
  ];
  showBanner('⚠ TIDE RISES NEXT ROUND', 60000);
  addFloater(6, 3, '-9', '#ffe45e');
  addFloater(2, 5, '+6', '#7dffb0');
  burstParticles(2, 5, '#ffe98a', 26, 1.1);
  burstParticles(3, 1, '#54d8ff', 20, 1.2);
  burstParticles(6, 3, '#ffd23e', 16, 1.3);
}

function stageTideScene() {
  startMission(2, false);
  S.screen = 'battle';
  S.round = 3; // flood round
  S.totalRounds = 9;
  S.missionsWon = 2;
  const [keeper, marksman, runner, brute, raiderA, archerA, raiderB, archerB] = S.units;
  place(keeper, 2, 4, 24, 1);
  place(marksman, 4, 5, 17, 2);
  place(runner, 5, 6, 21, 2);
  place(brute, 6, 2, 31);
  place(raiderA, 4, 1, 18);
  place(archerA, 7, 0, 14);
  place(raiderB, 6, 5, 11);
  place(archerB, 7, 6, 14);
  selectUnit(marksman);
  S.mode = 'ability'; // Piercing Surge targets glow volt
  S.cursor = { x: 6, y: 5 };
  S.hover = { x: 6, y: 5 };
  S.log = [
    '🌊 The tide floods every low tile!',
    'Sela is caught by the flood (-4 HP, -1 AP).',
    'Rin charges a Piercing Surge…',
  ];
  showBanner('🌊 THE TIDE RISES', 60000);
  addFloater(2, 4, '-4', '#8fe8ff');
  addFloater(4, 5, '-4', '#8fe8ff');
  burstParticles(2, 4, '#54d8ff', 34, 1.7);
  burstParticles(4, 5, '#54d8ff', 30, 1.6);
  burstParticles(3, 4, '#2ee6c8', 22, 1.3);
  burstParticles(6, 5, '#ffd23e', 18, 1.2);
}

function stageVictoryScene() {
  startMission(2, false);
  S.missionsWon = 3;
  S.totalRounds = 14;
  S.round = 6;
  const [keeper, marksman, runner, brute, raiderA, archerA, raiderB, archerB] = S.units;
  place(keeper, 3, 4, 26, 0);
  place(marksman, 2, 5, 15, 0);
  place(runner, 5, 4, 20, 0);
  for (const foe of [brute, raiderA, archerA, raiderB, archerB]) {
    foe.alive = false; foe.hp = 0;
  }
  S.phase = 'over';
  S.screen = 'victory';
  S.lastScoreBreakdown = scoreBreakdown();
  S.banner = '';
  burstParticles(3, 4, '#ffe98a', 30, 1.4);
  burstParticles(5, 4, '#2ee6c8', 24, 1.3);
}

function boot() {
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed')) || 20261214;
  S.rng = makeRng(seed);
  const shot = params.get('shot');
  if (shot) {
    S.frozenTime = 100000;
    if (shot === 'cover') stageCoverScene();
    else if (shot === 'tide') stageTideScene();
    else if (shot === 'victory') stageVictoryScene();
    else {
      startMission(0, false);
      stageTitleScene();
      S.screen = 'title';
    }
    // Age effects into mid-flight for the still frame.
    for (const p of S.particles) p.born = S.frozenTime - 260;
    for (const f of S.floaters) f.born = S.frozenTime - 320;
    S.shake = 0;
  } else {
    startMission(0, false);
    stageTitleScene();
    S.screen = 'title';
  }
  attachInput(canvas, handlers);
  window.__lanternState = S;
  requestAnimationFrame(frame);
}

boot();
