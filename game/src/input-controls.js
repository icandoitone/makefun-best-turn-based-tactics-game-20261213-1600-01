// input-controls.js — mouse and keyboard. A click (or Enter on the cursor
// tile) means: select a hero, move to a teal tile, attack a red enemy, or
// confirm an ability target, depending on context. Buttons and overlay
// screens are routed to handlers supplied by the main loop.

import {
  S, selectedUnit, selectUnit, unitAt, reachableTiles, attackTargets,
  applyMove, applyAttack, applyAbility, abilityTargets, heroesAlive,
  endPlayerTurn, pushLog,
} from './state-turns.js';
import { screenToTile, currentButtons, VIEW_W, VIEW_H } from './render-isometric.js';
import { sfx, unlockAudio } from './audio-synth.js';

function canvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW_W / rect.width),
    y: (event.clientY - rect.top) * (VIEW_H / rect.height),
  };
}

function buttonAt(px, py) {
  return currentButtons().find((b) =>
    b.enabled && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null;
}

// The one verb behind both mouse clicks and the Enter key.
export function confirmTile(x, y, handlers) {
  if (S.screen !== 'battle' || S.phase !== 'player' || S.helpOpen) return;
  S.cursor = { x, y };
  const sel = selectedUnit();
  const clicked = unitAt(x, y);

  if (S.mode === 'ability' && sel) {
    if (applyAbility(sel, x, y)) {
      if (sel.key === 'keeper') sfx.heal();
      else if (sel.key === 'runner') sfx.dash();
      else sfx.shot();
      afterHeroAction(handlers);
    } else {
      sfx.click();
    }
    return;
  }

  if (clicked && clicked.side === 'hero') {
    selectUnit(clicked);
    sfx.select();
    return;
  }
  if (!sel) return;
  if (clicked && clicked.side === 'enemy' && attackTargets(sel).includes(clicked)) {
    if (sel.spec.range > 1) sfx.shot(); else sfx.swing();
    applyAttack(sel, clicked);
    sfx.hurt();
    afterHeroAction(handlers);
    return;
  }
  if (sel.ap >= 1 && reachableTiles(sel).has(`${x},${y}`)) {
    applyMove(sel, x, y);
    sfx.step();
    afterHeroAction(handlers);
    return;
  }
  sfx.click();
}

// After spending AP, hop to the next hero who can still act; when nobody
// can, nudge the player toward End Turn instead of ending for them.
function afterHeroAction(handlers) {
  if (S.screen !== 'battle') { handlers.onBattleEnd(); return; }
  const sel = selectedUnit();
  if (sel && sel.ap <= 0) {
    const next = heroesAlive().find((h) => h.ap > 0);
    if (next) selectUnit(next);
    else pushLog('All heroes spent — press Space or End Turn.');
  }
}

export function cycleHero() {
  const heroes = heroesAlive();
  if (!heroes.length) return;
  const sel = selectedUnit();
  const idx = sel ? heroes.findIndex((h) => h.id === sel.id) : -1;
  for (let step = 1; step <= heroes.length; step++) {
    const candidate = heroes[(idx + step) % heroes.length];
    if (candidate.ap > 0 || step === heroes.length) {
      selectUnit(candidate);
      sfx.select();
      return;
    }
  }
}

export function armAbility() {
  const sel = selectedUnit();
  if (!sel || S.phase !== 'player') return;
  if (sel.cooldown > 0) { pushLog(`${sel.spec.ability.name} recharges in ${sel.cooldown} round(s).`); sfx.click(); return; }
  if (sel.ap < 1) { pushLog(`${sel.name} has no AP left.`); sfx.click(); return; }
  if (sel.key === 'keeper') {
    // Lantern Bloom needs no target: it blooms where Sela stands.
    if (applyAbility(sel, sel.x, sel.y)) sfx.heal();
    return;
  }
  S.mode = S.mode === 'ability' ? 'move' : 'ability';
  if (S.mode === 'ability') pushLog(`Choose a target for ${sel.spec.ability.name}.`);
  sfx.select();
}

export function attachInput(canvas, handlers) {
  canvas.addEventListener('pointermove', (event) => {
    const p = canvasPoint(canvas, event);
    S.mouse = p;
    S.hover = screenToTile(p.x, p.y);
    if (S.hover && S.screen === 'battle') S.cursor = { ...S.hover };
  });
  canvas.addEventListener('pointerleave', () => { S.hover = null; S.mouse = null; });

  canvas.addEventListener('pointerdown', (event) => {
    unlockAudio();
    const p = canvasPoint(canvas, event);
    const button = buttonAt(p.x, p.y);
    if (button) {
      sfx.click();
      handlers.onButton(button.id);
      return;
    }
    if (S.helpOpen) return;
    const tile = screenToTile(p.x, p.y);
    if (tile) confirmTile(tile.x, tile.y, handlers);
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(key)) {
      event.preventDefault();
    }
    unlockAudio();
    if (key === 'h' || key === '?') { handlers.onButton(S.helpOpen ? 'closeHelp' : 'openHelp'); return; }
    if (key === 'm') { handlers.onButton('toggleMute'); return; }
    if (S.helpOpen) {
      if (key === 'escape' || key === 'enter') handlers.onButton('closeHelp');
      return;
    }
    if (S.screen === 'title' && (key === 'enter' || key === ' ')) { handlers.onButton('startCampaign'); return; }
    if (S.screen === 'briefing' && (key === 'enter' || key === ' ')) { handlers.onButton('beginMission'); return; }
    if ((S.screen === 'victory' || S.screen === 'defeat') && key === 'enter') {
      const primary = currentButtons().find((b) => b.primary);
      if (primary) handlers.onButton(primary.id);
      return;
    }
    if (S.screen !== 'battle') return;

    const moves = {
      arrowleft: [-1, 0], a: [-1, 0],
      arrowright: [1, 0], d: [1, 0],
      arrowup: [0, -1], w: [0, -1],
      arrowdown: [0, 1], s: [0, 1],
    };
    if (moves[key]) {
      const [dx, dy] = moves[key];
      S.cursor = {
        x: Math.max(0, Math.min(7, S.cursor.x + dx)),
        y: Math.max(0, Math.min(7, S.cursor.y + dy)),
      };
      S.hover = { ...S.cursor };
      sfx.click();
      return;
    }
    if (key === 'enter') confirmTile(S.cursor.x, S.cursor.y, handlers);
    else if (key === 'tab') cycleHero();
    else if (key === 'q') armAbility();
    else if (key === ' ' || key === 'e') {
      if (endPlayerTurn()) { sfx.endTurn(); handlers.onEnemyPhase(); }
    } else if (key === 'escape') {
      S.mode = 'move';
      sfx.click();
    } else if (['1', '2', '3'].includes(key)) {
      const hero = heroesAlive()[Number(key) - 1];
      if (hero) { selectUnit(hero); sfx.select(); }
    } else if (key === 'r') handlers.onButton('restartMission');
  });
}
