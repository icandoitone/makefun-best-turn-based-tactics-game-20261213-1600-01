// render-isometric.js — all drawing: the isometric harbour board, units,
// highlights, turn-order bar, HUD panels and every overlay screen.
// Pure presentation: it reads state and never changes the battle.

import {
  S, nowMs, terrainAt, tileFloodedNow, tileFloodsNextRound, roundsUntilTide,
  tideRisesThisRound, selectedUnit, reachableTiles, attackTargets,
  abilityTargets, previewDamage, turnOrder, heroesAlive, enemiesAlive, unitAt,
} from './state-turns.js';
import { BOARD_W, BOARD_H, MISSIONS } from './data-missions.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const TILE_W = 100;
const TILE_H = 50;
const ORIGIN_X = 478;
const ORIGIN_Y = 164;

const INK = '#eaf6f3';
const DIM = '#9db8b4';
const VOLT = '#ffd23e';
const TEAL = '#2ee6c8';
const DANGER = '#ff5d5d';
const PANEL = 'rgba(13, 24, 30, 0.88)';
const PANEL_EDGE = 'rgba(120, 220, 205, 0.35)';

export function tileToScreen(x, y) {
  const lift = terrainAt(Math.round(x), Math.round(y)).lift;
  return {
    x: ORIGIN_X + (x - y) * (TILE_W / 2),
    y: ORIGIN_Y + (x + y) * (TILE_H / 2) - lift,
  };
}

// Inverse picking: nearest tile centre wins, which feels right on diamonds.
export function screenToTile(px, py) {
  let best = null;
  let bestDist = Infinity;
  for (let y = 0; y < BOARD_H; y++) {
    for (let x = 0; x < BOARD_W; x++) {
      const c = tileToScreen(x, y);
      const d = Math.abs(px - c.x) / (TILE_W / 2) + Math.abs(py - c.y) / (TILE_H / 2);
      if (d < bestDist) { bestDist = d; best = { x, y }; }
    }
  }
  return bestDist <= 1.15 ? best : null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill || PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.fillStyle = color || INK;
  ctx.font = `${weight || 600} ${size}px "Segoe UI", system-ui, Arial, sans-serif`;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function wrapText(ctx, str, x, y, maxWidth, size, color, lineHeight) {
  ctx.font = `500 ${size}px "Segoe UI", system-ui, Arial, sans-serif`;
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, cy, size, color, 'left', 500);
      line = word;
      cy += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, x, cy, size, color, 'left', 500);
  return cy + lineHeight;
}

// Buttons are declared once here so drawing and input hit-testing agree.
export function currentButtons() {
  if (S.helpOpen) {
    return [{ id: 'closeHelp', x: 540, y: 596, w: 200, h: 48, label: 'Back to battle', enabled: true }];
  }
  if (S.screen === 'title') {
    return [
      { id: 'startCampaign', x: 470, y: 452, w: 340, h: 58, label: '▶  Start the campaign', enabled: true, primary: true },
      { id: 'openHelp', x: 520, y: 524, w: 240, h: 46, label: '?  How to play', enabled: true },
    ];
  }
  if (S.screen === 'briefing') {
    return [
      { id: 'beginMission', x: 470, y: 500, w: 340, h: 58, label: '⚔  Begin mission', enabled: true, primary: true },
      { id: 'toTitle', x: 545, y: 570, w: 190, h: 42, label: '← Title', enabled: true },
    ];
  }
  if (S.screen === 'victory') {
    const last = S.missionIndex >= MISSIONS.length - 1;
    return [
      { id: last ? 'restartCampaign' : 'nextMission', x: 470, y: 512, w: 340, h: 58, label: last ? '↻  Play again' : '▶  Next mission', enabled: true, primary: true },
      { id: 'toTitle', x: 545, y: 582, w: 190, h: 42, label: '← Title', enabled: true },
    ];
  }
  if (S.screen === 'defeat') {
    return [
      { id: 'retryMission', x: 470, y: 512, w: 340, h: 58, label: '↻  Retry mission', enabled: true, primary: true },
      { id: 'toTitle', x: 545, y: 582, w: 190, h: 42, label: '← Title', enabled: true },
    ];
  }
  const sel = selectedUnit();
  const canAbility = S.phase === 'player' && sel && sel.ap >= 1 && sel.cooldown === 0;
  return [
    { id: 'endTurn', x: 902, y: 552, w: 164, h: 54, label: 'End Turn ⏎', enabled: S.phase === 'player', primary: true },
    { id: 'ability', x: 1078, y: 552, w: 164, h: 54, label: sel ? `✦ ${sel.spec.ability.name}` : '✦ Ability', enabled: !!canAbility },
    { id: 'openHelp', x: 902, y: 618, w: 104, h: 42, label: '? Help', enabled: true },
    { id: 'toggleMute', x: 1016, y: 618, w: 104, h: 42, label: S.muted ? '🔇 Muted' : '🔊 Sound', enabled: true },
    { id: 'restartMission', x: 1130, y: 618, w: 112, h: 42, label: '↻ Restart', enabled: true },
  ];
}

function drawButtons(ctx) {
  const t = nowMs();
  for (const b of currentButtons()) {
    const hover = S.mouse && S.mouse.x >= b.x && S.mouse.x <= b.x + b.w && S.mouse.y >= b.y && S.mouse.y <= b.y + b.h;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    if (!b.enabled) ctx.fillStyle = 'rgba(40, 54, 60, 0.85)';
    else if (b.primary) ctx.fillStyle = hover ? '#ffe066' : VOLT;
    else ctx.fillStyle = hover ? 'rgba(38, 74, 82, 0.95)' : 'rgba(20, 42, 50, 0.95)';
    ctx.fill();
    ctx.strokeStyle = b.primary && b.enabled ? '#fff3b0' : PANEL_EDGE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const pulse = b.primary && b.enabled ? Math.sin(t / 320) * 0.5 + 0.5 : 0;
    if (pulse > 0.75) {
      roundRect(ctx, b.x - 3, b.y - 3, b.w + 6, b.h + 6, 14);
      ctx.strokeStyle = 'rgba(255, 210, 62, 0.35)';
      ctx.stroke();
    }
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.label.length > 15 ? 15 : b.h > 50 ? 20 : 16,
      !b.enabled ? '#6d8580' : b.primary ? '#231a02' : INK, 'center', 800);
  }
}

// --- Background: harbour night, moon, masts, water -----------------------
function drawBackdrop(ctx) {
  const t = nowMs();
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#0a141c');
  sky.addColorStop(0.55, '#10222b');
  sky.addColorStop(1, '#07141a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Stars (fixed pseudo-random field so screenshots are stable).
  ctx.fillStyle = 'rgba(220, 245, 240, 0.7)';
  for (let i = 0; i < 90; i++) {
    const sx = (i * 173 + 41) % VIEW_W;
    const sy = (i * 97 + 23) % 300;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t / 900 + i));
    ctx.globalAlpha = tw * 0.8;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Moon with halo, top-left clear of the turn bar.
  const moon = ctx.createRadialGradient(88, 118, 6, 88, 118, 90);
  moon.addColorStop(0, 'rgba(255, 243, 176, 0.55)');
  moon.addColorStop(1, 'rgba(255, 243, 176, 0)');
  ctx.fillStyle = moon;
  ctx.fillRect(0, 20, 200, 200);
  ctx.beginPath(); ctx.arc(88, 118, 27, 0, Math.PI * 2);
  ctx.fillStyle = '#f7ecc8'; ctx.fill();
  ctx.beginPath(); ctx.arc(78, 110, 5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(200, 180, 130, 0.5)'; ctx.fill();

  // Distant rooftops and ship masts silhouettes.
  ctx.fillStyle = 'rgba(6, 14, 19, 0.9)';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  const roofs = [[0, 500], [90, 470], [170, 512], [260, 462], [360, 520], [470, 478], [590, 528], [700, 486], [820, 534], [1280, 520], [1280, 720], [0, 720]];
  for (const [x, y] of roofs) ctx.lineTo(x, y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(6, 14, 19, 0.95)';
  ctx.lineWidth = 5;
  for (const mx of [150, 640, 790]) {
    ctx.beginPath(); ctx.moveTo(mx, 540); ctx.lineTo(mx, 330); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(mx - 42, 392); ctx.lineTo(mx + 42, 392); ctx.stroke();
    ctx.lineWidth = 5;
  }
  // Warm windows.
  ctx.fillStyle = 'rgba(255, 210, 62, 0.75)';
  for (let i = 0; i < 26; i++) {
    const wx = (i * 211 + 60) % 860;
    const wy = 520 + ((i * 53) % 90);
    ctx.fillRect(wx, wy, 5, 7);
  }
  // Water shimmer along the bottom.
  ctx.strokeStyle = 'rgba(46, 230, 200, 0.20)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const wy = 648 + (i % 5) * 14;
    const wx = ((i * 167 + Math.floor(t / 40)) % 900);
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + 34 + (i % 4) * 12, wy); ctx.stroke();
  }
}

// --- Board tiles ----------------------------------------------------------
const TILE_COLORS = {
  dock:  ['#6b4a2f', '#7d5738', '#54391f'],
  stone: ['#4d5f6b', '#5d7280', '#3a4a54'],
  low:   ['#14586b', '#1a6d82', '#0d4254'],
  rock:  ['#3d4a52', '#4c5c66', '#2c383f'],
  crate: ['#7a5a30', '#8d6a3a', '#5f4522'],
  lamp:  ['#6e5a26', '#85702f', '#52431b'],
};

function diamondPath(ctx, cx, cy, w, h) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy);
  ctx.lineTo(cx, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy);
  ctx.closePath();
}

function drawTile(ctx, x, y) {
  const t = nowMs();
  const terrain = terrainAt(x, y);
  const c = tileToScreen(x, y);
  const colors = TILE_COLORS[terrain.kind];
  const checker = (x + y) % 2 === 0;
  const depth = terrain.kind === 'rock' ? 30 : terrain.kind === 'crate' ? 22 : 13;

  // Extruded sides give the board its chunky miniature feel.
  ctx.beginPath();
  ctx.moveTo(c.x - TILE_W / 2, c.y);
  ctx.lineTo(c.x, c.y + TILE_H / 2);
  ctx.lineTo(c.x, c.y + TILE_H / 2 + depth);
  ctx.lineTo(c.x - TILE_W / 2, c.y + depth);
  ctx.closePath();
  ctx.fillStyle = colors[2]; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(c.x + TILE_W / 2, c.y);
  ctx.lineTo(c.x, c.y + TILE_H / 2);
  ctx.lineTo(c.x, c.y + TILE_H / 2 + depth);
  ctx.lineTo(c.x + TILE_W / 2, c.y + depth);
  ctx.closePath();
  ctx.fillStyle = shade(colors[2], -18); ctx.fill();

  diamondPath(ctx, c.x, c.y, TILE_W, TILE_H);
  ctx.fillStyle = checker ? colors[0] : colors[1];
  ctx.fill();
  ctx.strokeStyle = 'rgba(8, 16, 20, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Surface detail per terrain kind.
  ctx.save();
  diamondPath(ctx, c.x, c.y, TILE_W - 4, TILE_H - 4);
  ctx.clip();
  if (terrain.kind === 'dock' || terrain.kind === 'crate') {
    ctx.strokeStyle = 'rgba(30, 18, 8, 0.45)';
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(c.x - TILE_W / 2, c.y + i * 9);
      ctx.lineTo(c.x + TILE_W / 2, c.y + i * 9 - 6);
      ctx.stroke();
    }
    if (terrain.kind === 'crate') {
      ctx.strokeStyle = 'rgba(46, 30, 12, 0.8)';
      ctx.lineWidth = 3;
      ctx.strokeRect(c.x - 20, c.y - 13, 40, 26);
      ctx.beginPath();
      ctx.moveTo(c.x - 20, c.y - 13); ctx.lineTo(c.x + 20, c.y + 13);
      ctx.moveTo(c.x + 20, c.y - 13); ctx.lineTo(c.x - 20, c.y + 13);
      ctx.stroke();
    }
  } else if (terrain.kind === 'stone') {
    ctx.strokeStyle = 'rgba(16, 26, 32, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(c.x - 30, c.y + 4); ctx.lineTo(c.x + 6, c.y - 8); ctx.lineTo(c.x + 32, c.y + 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.ellipse(c.x - 12, c.y - 6, 16, 5, -0.4, 0, Math.PI * 2); ctx.fill();
  } else if (terrain.kind === 'low') {
    const flooded = tileFloodedNow(x, y);
    ctx.strokeStyle = flooded ? 'rgba(140, 235, 255, 0.95)' : 'rgba(110, 220, 235, 0.55)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const wy = c.y - 10 + i * 10;
      const wob = Math.sin(t / 420 + x * 1.3 + y + i * 2) * 4;
      ctx.beginPath();
      ctx.moveTo(c.x - 30 + wob, wy);
      ctx.quadraticCurveTo(c.x - 10 + wob, wy - 5, c.x + 8 + wob, wy);
      ctx.quadraticCurveTo(c.x + 22 + wob, wy + 4, c.x + 32 + wob, wy - 1);
      ctx.stroke();
    }
    if (flooded) {
      diamondPath(ctx, c.x, c.y, TILE_W, TILE_H);
      ctx.fillStyle = 'rgba(46, 160, 230, 0.38)';
      ctx.fill();
    }
  } else if (terrain.kind === 'rock') {
    ctx.fillStyle = '#55666f';
    ctx.beginPath();
    ctx.moveTo(c.x - 26, c.y + 8); ctx.lineTo(c.x - 8, c.y - 30);
    ctx.lineTo(c.x + 10, c.y - 38); ctx.lineTo(c.x + 28, c.y + 6);
    ctx.lineTo(c.x + 8, c.y + 13); ctx.lineTo(c.x - 12, c.y + 13);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(c.x - 8, c.y - 30); ctx.lineTo(c.x + 10, c.y - 38);
    ctx.lineTo(c.x + 16, c.y - 8); ctx.lineTo(c.x - 2, c.y - 4);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(46, 230, 200, 0.5)';
    ctx.beginPath(); ctx.ellipse(c.x + 18, c.y + 8, 9, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  } else if (terrain.kind === 'lamp') {
    const glow = ctx.createRadialGradient(c.x, c.y - 26, 2, c.x, c.y - 26, 62);
    glow.addColorStop(0, 'rgba(255, 226, 110, 0.75)');
    glow.addColorStop(1, 'rgba(255, 226, 110, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(c.x - 62, c.y - 88, 124, 124);
  }
  ctx.restore();

  if (terrain.kind === 'lamp') drawLanternPost(ctx, c.x, c.y, t);
  if (tileFloodsNextRound(x, y) && S.screen === 'battle') {
    const pulse = 0.55 + 0.45 * Math.sin(t / 190);
    diamondPath(ctx, c.x, c.y, TILE_W - 6, TILE_H - 6);
    ctx.strokeStyle = `rgba(84, 216, 255, ${pulse})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, '💧', c.x, c.y - 2, 17, '#bdf1ff', 'center', 700);
  }
}

function drawLanternPost(ctx, cx, cy, t) {
  ctx.strokeStyle = '#2c2113';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(cx + 24, cy + 6); ctx.lineTo(cx + 24, cy - 38); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx + 24, cy - 38); ctx.lineTo(cx + 12, cy - 38); ctx.stroke();
  const flicker = 0.85 + 0.15 * Math.sin(t / 130 + cx);
  ctx.save();
  ctx.shadowColor = 'rgba(255, 210, 62, 0.95)';
  ctx.shadowBlur = 22 * flicker;
  roundRect(ctx, cx + 4, cy - 38, 16, 20, 4);
  ctx.fillStyle = '#ffe98a';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#4a3510';
  ctx.lineWidth = 2;
  roundRect(ctx, cx + 4, cy - 38, 16, 20, 4);
  ctx.stroke();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

// --- Highlights -----------------------------------------------------------
function drawHighlights(ctx) {
  if (S.screen !== 'battle' || S.phase !== 'player') return;
  const sel = selectedUnit();
  const t = nowMs();
  if (sel && sel.ap >= 1) {
    if (S.mode === 'ability') {
      for (const target of abilityTargets(sel)) {
        const c = tileToScreen(target.x, target.y);
        diamondPath(ctx, c.x, c.y, TILE_W - 8, TILE_H - 8);
        ctx.fillStyle = 'rgba(255, 210, 62, 0.42)';
        ctx.fill();
        ctx.strokeStyle = VOLT; ctx.lineWidth = 2.6; ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 5, 36, 15, 0, 0, Math.PI * 2);
        ctx.strokeStyle = VOLT; ctx.lineWidth = 3.4; ctx.stroke();
        text(ctx, '✦', c.x, c.y - 58, 20, VOLT, 'center', 900);
      }
    } else {
      for (const key of reachableTiles(sel).keys()) {
        const [x, y] = key.split(',').map(Number);
        const c = tileToScreen(x, y);
        diamondPath(ctx, c.x, c.y, TILE_W - 8, TILE_H - 8);
        ctx.fillStyle = 'rgba(46, 230, 200, 0.34)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(46, 230, 200, 0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath(); ctx.arc(c.x, c.y, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#d9fff7'; ctx.fill();
      }
      for (const enemy of attackTargets(sel)) {
        const c = tileToScreen(enemy.x, enemy.y);
        const pulse = 0.6 + 0.4 * Math.sin(t / 160);
        diamondPath(ctx, c.x, c.y, TILE_W - 4, TILE_H - 4);
        ctx.fillStyle = `rgba(255, 60, 60, ${0.30 * pulse + 0.14})`;
        ctx.fill();
        ctx.strokeStyle = DANGER; ctx.lineWidth = 3; ctx.stroke();
        // Crosshair corners.
        ctx.strokeStyle = '#ffd2d2'; ctx.lineWidth = 2.6;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ctx.beginPath();
          ctx.moveTo(c.x + sx * 26, c.y - 34 + sy * 10);
          ctx.lineTo(c.x + sx * 36, c.y - 34 + sy * 10);
          ctx.lineTo(c.x + sx * 36, c.y - 34 + sy * 20);
          ctx.stroke();
        }
      }
    }
  }
  // Keyboard cursor: volt corner brackets.
  const cur = tileToScreen(S.cursor.x, S.cursor.y);
  ctx.strokeStyle = VOLT;
  ctx.lineWidth = 3.4;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(cur.x + sx * (TILE_W / 2 - 2), cur.y + sy * 4);
    ctx.lineTo(cur.x + sx * (TILE_W / 2 - 14), cur.y + sy * 4 + (sy < 0 ? -3 : 3));
    ctx.stroke();
  }
  if (S.hover) {
    const h = tileToScreen(S.hover.x, S.hover.y);
    diamondPath(ctx, h.x, h.y, TILE_W - 2, TILE_H - 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// --- Units ----------------------------------------------------------------
function drawUnit(ctx, unit) {
  const t = nowMs();
  const bob = Math.sin(t / 380 + unit.id * 1.7) * 2.2;
  const pos = tileToScreen(unit.drawX + unit.lungeX, unit.drawY + unit.lungeY);
  const scale = unit.key === 'brute' ? 1.32 : 1;
  const flash = t < unit.flashUntil;
  const sel = selectedUnit();
  const isSelected = sel && sel.id === unit.id && S.screen === 'battle';

  // Ground ring + shadow.
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 6, 30 * scale, 12 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 5, 30 * scale, 12.5 * scale, 0, 0, Math.PI * 2);
  ctx.strokeStyle = unit.side === 'hero' ? TEAL : DANGER;
  ctx.lineWidth = isSelected ? 4 : 2.4;
  ctx.stroke();
  if (isSelected) {
    const pulse = 1 + Math.sin(t / 200) * 0.08;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 5, 38 * pulse, 16 * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = VOLT; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, '▼', pos.x, pos.y - 96 + Math.sin(t / 220) * 4, 20, VOLT, 'center', 900);
  }

  const baseY = pos.y + 4 + bob * 0.4;
  const flip = (unit.faceX - unit.faceY) >= 0 ? 1 : -1;
  ctx.save();
  ctx.translate(pos.x, baseY);
  ctx.scale(flip * scale, scale);

  // Cloak body.
  const cloakGrad = ctx.createLinearGradient(0, -62, 0, 0);
  cloakGrad.addColorStop(0, flash ? '#ffffff' : unit.spec.color);
  cloakGrad.addColorStop(0.45, flash ? '#ffd9d9' : unit.spec.cloak);
  cloakGrad.addColorStop(1, shade(unit.spec.cloak.startsWith('#') ? unit.spec.cloak : '#333333', -22));
  ctx.beginPath();
  ctx.moveTo(-20, 2);
  ctx.quadraticCurveTo(-23, -34, -13, -52);
  ctx.quadraticCurveTo(0, -61, 13, -52);
  ctx.quadraticCurveTo(23, -34, 20, 2);
  ctx.quadraticCurveTo(0, 7, -20, 2);
  ctx.closePath();
  ctx.fillStyle = cloakGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(5,10,13,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Trim sash.
  ctx.beginPath();
  ctx.moveTo(-13, -30); ctx.lineTo(13, -20); ctx.lineTo(13, -13); ctx.lineTo(-13, -23);
  ctx.closePath();
  ctx.fillStyle = unit.spec.trim;
  ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1;

  // Head + hood / hat.
  ctx.beginPath(); ctx.arc(0, -63, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = flash ? '#fff' : '#f2c79b'; ctx.fill();
  ctx.strokeStyle = 'rgba(5,10,13,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -66, 14, Math.PI * 0.95, Math.PI * 2.05);
  ctx.quadraticCurveTo(0, -58, -14, -66);
  ctx.closePath();
  ctx.fillStyle = unit.spec.cloak; ctx.fill();
  if (unit.key === 'keeper') {
    ctx.beginPath(); ctx.arc(0, -78, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = VOLT; ctx.fill();
  }
  if (unit.key === 'brute') {
    ctx.strokeStyle = '#e8dcc8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-11, -70); ctx.quadraticCurveTo(-22, -78, -20, -62); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(11, -70); ctx.quadraticCurveTo(22, -78, 20, -62); ctx.stroke();
  }
  // Eyes.
  ctx.fillStyle = '#14202a';
  ctx.beginPath(); ctx.arc(4, -62, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(9.5, -62, 1.8, 0, Math.PI * 2); ctx.fill();

  drawWeapon(ctx, unit, t);
  ctx.restore();

  drawUnitBadge(ctx, unit, pos, scale);
}

function drawWeapon(ctx, unit, t) {
  ctx.lineCap = 'round';
  if (unit.key === 'keeper') {
    // Lantern staff: the harbour light itself.
    ctx.strokeStyle = '#3a2a12'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(15, -6); ctx.lineTo(21, -66); ctx.stroke();
    ctx.save();
    ctx.shadowColor = 'rgba(255,210,62,1)';
    ctx.shadowBlur = 26 + Math.sin(t / 150) * 6;
    roundRect(ctx, 13, -82, 17, 21, 4);
    ctx.fillStyle = '#ffe98a'; ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#4a3510'; ctx.lineWidth = 2;
    roundRect(ctx, 13, -82, 17, 21, 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(21.5, -82); ctx.lineTo(21.5, -88); ctx.stroke();
  } else if (unit.key === 'marksman' || unit.key === 'archer') {
    ctx.strokeStyle = '#2c2113'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.arc(18, -38, 21, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,250,248,0.85)'; ctx.lineWidth = 1.4;
    const topX = 18 + Math.cos(-1.25) * 21, topY = -38 + Math.sin(-1.25) * 21;
    const botX = 18 + Math.cos(1.25) * 21, botY = -38 + Math.sin(1.25) * 21;
    ctx.beginPath(); ctx.moveTo(topX, topY); ctx.lineTo(botX, botY); ctx.stroke();
    ctx.strokeStyle = '#d9e8e4'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(8, -38); ctx.lineTo(34, -38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(34, -38); ctx.lineTo(28, -42); ctx.lineTo(28, -34); ctx.closePath();
    ctx.fillStyle = unit.spec.color; ctx.fill();
  } else if (unit.key === 'runner') {
    ctx.strokeStyle = '#e8f4f2'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(14, -30); ctx.lineTo(30, -44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-14, -26); ctx.lineTo(-28, -38); ctx.stroke();
    ctx.fillStyle = unit.spec.color;
    ctx.beginPath(); ctx.arc(14, -30, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-14, -26, 3.6, 0, Math.PI * 2); ctx.fill();
  } else if (unit.key === 'raider') {
    ctx.strokeStyle = '#3a2a12'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(14, -18); ctx.lineTo(26, -52); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(26, -58); ctx.quadraticCurveTo(42, -52, 38, -36);
    ctx.quadraticCurveTo(30, -42, 24, -42);
    ctx.closePath();
    ctx.fillStyle = '#c7d6dc'; ctx.fill();
    ctx.strokeStyle = 'rgba(5,10,13,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  } else if (unit.key === 'brute') {
    ctx.strokeStyle = '#2c2113'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(16, -14); ctx.lineTo(30, -54); ctx.stroke();
    roundRect(ctx, 20, -74, 24, 24, 5);
    ctx.fillStyle = '#6b7c86'; ctx.fill();
    ctx.strokeStyle = 'rgba(5,10,13,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#93a7b2';
    ctx.fillRect(25, -70, 5, 5); ctx.fillRect(35, -62, 5, 5);
  }
}

function drawUnitBadge(ctx, unit, pos, scale) {
  const barW = 54 * scale;
  const barX = pos.x - barW / 2;
  const barY = pos.y - 92 * scale;
  // Class glyph chip.
  ctx.beginPath(); ctx.arc(barX - 2, barY + 5, 11, 0, Math.PI * 2);
  ctx.fillStyle = unit.side === 'hero' ? '#0d3f39' : '#4a1420';
  ctx.fill();
  ctx.strokeStyle = unit.spec.color; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, unit.spec.glyph, barX - 2, barY + 6, 14, unit.spec.color, 'center', 900);
  // HP bar.
  roundRect(ctx, barX + 12, barY, barW - 10, 10, 5);
  ctx.fillStyle = 'rgba(4,10,13,0.85)'; ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  if (frac > 0) {
    roundRect(ctx, barX + 13, barY + 1, (barW - 12) * frac, 8, 4);
    ctx.fillStyle = frac > 0.5 ? '#51e07a' : frac > 0.25 ? VOLT : DANGER;
    ctx.fill();
  }
  text(ctx, `${unit.hp}`, barX + barW + 8, barY + 5, 14, INK, 'left', 900);
  // AP pips for heroes.
  if (unit.side === 'hero' && S.screen === 'battle') {
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.arc(pos.x - 9 + i * 18, pos.y + 22, 6, 0, Math.PI * 2);
      ctx.fillStyle = i < unit.ap ? VOLT : 'rgba(90,110,108,0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(5,10,13,0.7)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    if (unit.cooldown > 0) {
      text(ctx, `✦${unit.cooldown}`, pos.x + 30, pos.y + 22, 13, DIM, 'left', 800);
    }
  }
}

function drawParticlesAndFloaters(ctx) {
  const t = nowMs();
  for (const p of S.particles) {
    const age = (t - p.born) / p.life;
    if (age < 0 || age > 1) continue;
    const c = tileToScreen(p.x, p.y);
    const px = c.x + p.vx * age * 64;
    const py = c.y - 34 + p.vy * age * 64 + age * age * 46;
    ctx.globalAlpha = 1 - age;
    ctx.beginPath(); ctx.arc(px, py, p.size * (1 - age * 0.5), 0, Math.PI * 2);
    ctx.fillStyle = p.color; ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of S.floaters) {
    const age = (t - f.born) / 1250;
    if (age < 0 || age > 1) continue;
    const c = tileToScreen(f.x, f.y);
    ctx.globalAlpha = age < 0.75 ? 1 : 1 - (age - 0.75) / 0.25;
    ctx.font = '900 27px "Segoe UI", system-ui, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(4,10,13,0.9)';
    const fy = c.y - 104 - age * 44;
    ctx.strokeText(f.text, c.x, fy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, c.x, fy);
  }
  ctx.globalAlpha = 1;
}

// Damage preview tag floating over the hovered / cursored enemy.
function drawPreviewTag(ctx) {
  if (S.screen !== 'battle' || S.phase !== 'player' || S.mode !== 'move') return;
  const sel = selectedUnit();
  if (!sel || sel.ap < 1) return;
  const focus = S.hover || S.cursor;
  const enemy = unitAt(focus.x, focus.y);
  if (!enemy || enemy.side !== 'enemy') return;
  if (!attackTargets(sel).includes(enemy)) return;
  const p = previewDamage(sel, enemy);
  const c = tileToScreen(enemy.x, enemy.y);
  const label = `${p.lo}–${p.hi} dmg${p.flank ? '  FLANK +4' : ''}${p.lethal ? '  ☠ LETHAL' : ''}`;
  ctx.font = '800 16px "Segoe UI", system-ui, Arial, sans-serif';
  const w = ctx.measureText(label).width + 26;
  panel(ctx, c.x - w / 2, c.y - 152, w, 34, 'rgba(60, 12, 18, 0.92)');
  text(ctx, label, c.x, c.y - 134, 16, '#ffd9d9', 'center', 800);
  ctx.strokeStyle = 'rgba(255,210,62,0.8)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  const from = tileToScreen(sel.x, sel.y);
  ctx.beginPath(); ctx.moveTo(from.x, from.y - 46); ctx.lineTo(c.x, c.y - 46); ctx.stroke();
  ctx.setLineDash([]);
}

// --- Turn order bar -------------------------------------------------------
const SHORT_NAMES = { raider: 'Raider', archer: 'Archer', brute: 'Brute' };

function drawTurnOrder(ctx) {
  panel(ctx, 18, 12, 1244, 66);
  text(ctx, 'TURN', 36, 32, 15, DIM, 'left', 900);
  text(ctx, 'ORDER', 36, 52, 15, DIM, 'left', 900);
  const order = turnOrder();
  const sel = selectedUnit();
  const chipW = Math.min(124, Math.floor((1244 - 92) / order.length) - 14);
  let x = 104;
  order.forEach((unit, i) => {
    const active = S.phase === 'player' && sel && unit.id === sel.id;
    const enemyActive = S.phase === 'enemy' && S.activeEnemyId === unit.id;
    const w = chipW;
    roundRect(ctx, x, 20, w, 50, 10);
    ctx.fillStyle = !unit.alive ? 'rgba(30,40,44,0.7)'
      : active || enemyActive ? 'rgba(255,210,62,0.22)'
      : unit.side === 'hero' ? 'rgba(16,64,58,0.85)' : 'rgba(74,20,32,0.85)';
    ctx.fill();
    ctx.strokeStyle = active || enemyActive ? VOLT : unit.spec.color;
    ctx.lineWidth = active || enemyActive ? 3 : 1.6;
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 24, 45, 15, 0, Math.PI * 2);
    ctx.fillStyle = unit.alive ? unit.spec.cloak : '#39464c';
    ctx.fill();
    text(ctx, unit.alive ? unit.spec.glyph : '✕', x + 24, 46, 17, unit.spec.color, 'center', 900);
    text(ctx, SHORT_NAMES[unit.key] || unit.name, x + 46, 36, 15, unit.alive ? INK : DIM, 'left', 800);
    text(ctx, unit.alive ? `${unit.hp}/${unit.maxHp} HP` : 'down', x + 46, 55, 13, DIM, 'left', 600);
    if (i < order.length - 1) text(ctx, '›', x + w + 7, 45, 20, DIM, 'center', 900);
    x += w + 14;
  });
}

// --- Right HUD ------------------------------------------------------------
function drawHud(ctx) {
  panel(ctx, 884, 90, 378, 598);
  text(ctx, S.mission.name, 902, 114, 20, INK, 'left', 900);
  text(ctx, `🎯 ${S.mission.objective}  ·  Round ${S.round}`, 902, 140, 15, DIM, 'left', 600);
  text(ctx, `Heroes ${heroesAlive().length}/3   Raiders left ${enemiesAlive().length}`, 902, 162, 15, TEAL, 'left', 700);

  // Tide forecast: the signature mechanic gets the loudest box.
  const until = roundsUntilTide();
  const flooded = tideRisesThisRound();
  roundRect(ctx, 902, 178, 342, 74, 12);
  ctx.fillStyle = flooded ? 'rgba(18, 92, 140, 0.9)' : until === 1 ? 'rgba(120, 74, 10, 0.9)' : 'rgba(14, 58, 74, 0.9)';
  ctx.fill();
  ctx.strokeStyle = flooded ? '#54d8ff' : until === 1 ? VOLT : TEAL;
  ctx.lineWidth = 2.4; ctx.stroke();
  const tideTitle = flooded ? '🌊 TIDE IS IN — low tiles flooded!'
    : until === 1 ? '⚠ TIDE RISES NEXT ROUND!'
    : `🌊 Tide rises in ${until} rounds`;
  text(ctx, tideTitle, 1073, 202, 19, '#ffffff', 'center', 900);
  text(ctx, 'Standing on blue 💧: −4 HP, −1 AP.',
    1073, 230, 14, '#d7f4ff', 'center', 600);
  // Tide pips.
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(1033 + i * 40, 244, 6, 0, Math.PI * 2);
    ctx.fillStyle = i < (3 - until) || flooded ? '#54d8ff' : 'rgba(160,200,210,0.35)';
    ctx.fill();
  }

  drawSelectedCard(ctx);
  drawButtons(ctx);
}

function drawSelectedCard(ctx) {
  const sel = selectedUnit();
  const focus = S.hover || S.cursor;
  const hovered = unitAt(focus.x, focus.y);
  const shown = (S.phase === 'player' && sel) ? sel : (hovered || sel);
  roundRect(ctx, 902, 266, 342, 272, 12);
  ctx.fillStyle = 'rgba(9, 20, 26, 0.85)';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.4; ctx.stroke();
  if (!shown) {
    text(ctx, 'Select a hero', 1073, 380, 20, DIM, 'center', 800);
    return;
  }
  ctx.beginPath(); ctx.arc(946, 306, 24, 0, Math.PI * 2);
  ctx.fillStyle = shown.spec.cloak; ctx.fill();
  ctx.strokeStyle = shown.spec.color; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, shown.spec.glyph, 946, 307, 25, shown.spec.color, 'center', 900);
  text(ctx, `${shown.name} — ${shown.title}`, 982, 294, 20, INK, 'left', 900);
  text(ctx, shown.side === 'hero' ? `HP ${shown.hp}/${shown.maxHp} · AP ${shown.ap}/2` : `HP ${shown.hp}/${shown.maxHp} · enemy`,
    982, 320, 15, DIM, 'left', 700);
  // HP bar.
  roundRect(ctx, 920, 338, 306, 13, 6);
  ctx.fillStyle = 'rgba(4,10,13,0.9)'; ctx.fill();
  const frac = Math.max(0, shown.hp / shown.maxHp);
  roundRect(ctx, 921, 339, 304 * frac, 11, 5);
  ctx.fillStyle = frac > 0.5 ? '#51e07a' : frac > 0.25 ? VOLT : DANGER;
  ctx.fill();

  const stats = [
    ['Move', `${shown.spec.move} tiles`],
    ['Range', shown.spec.minRange > 1 ? `${shown.spec.minRange}–${shown.spec.range}` : `${shown.spec.range}`],
    ['Damage', `${shown.spec.dmgMin}–${shown.spec.dmgMax}`],
  ];
  stats.forEach(([label, value], i) => {
    const sx = 920 + i * 106;
    roundRect(ctx, sx, 362, 98, 52, 9);
    ctx.fillStyle = 'rgba(22, 44, 52, 0.9)'; ctx.fill();
    text(ctx, label.toUpperCase(), sx + 49, 377, 12, DIM, 'center', 900);
    text(ctx, value, sx + 49, 398, 18, INK, 'center', 900);
  });

  let cy = 436;
  if (shown.side === 'hero') {
    const ab = shown.spec.ability;
    const ready = shown.cooldown === 0;
    text(ctx, `✦ ${ab.name}${ready ? ' — READY (Q)' : ` — cooldown ${shown.cooldown}`}`,
      920, cy, 16, ready ? VOLT : DIM, 'left', 900);
    cy = wrapText(ctx, ab.text, 920, cy + 22, 306, 14, DIM, 19);
  } else {
    cy = wrapText(ctx, shown.spec.blurb, 920, cy, 306, 14, DIM, 19);
  }
  // Live damage preview when an enemy is focused.
  if (S.mode === 'ability' && sel) {
    roundRect(ctx, 920, 492, 306, 36, 9);
    ctx.fillStyle = 'rgba(96, 74, 8, 0.92)'; ctx.fill();
    text(ctx, '✦ Choose a target — Esc cancels',
      1073, 510, 15, '#fff3b0', 'center', 800);
  } else if (sel && hovered && hovered.side === 'enemy' && attackTargets(sel).includes(hovered)) {
    const p = previewDamage(sel, hovered);
    roundRect(ctx, 920, 492, 306, 36, 9);
    ctx.fillStyle = 'rgba(90, 18, 26, 0.92)'; ctx.fill();
    text(ctx, `⚔ ${sel.name} → ${hovered.name}: ${p.lo}–${p.hi} dmg${p.flank ? ' · FLANK' : ''}${p.lethal ? ' · ☠' : ''}`,
      1073, 510, 15.5, '#ffe1e1', 'center', 900);
  } else {
    const terrain = terrainAt(focus.x, focus.y);
    text(ctx, `Tile ${'ABCDEFGH'[focus.x]}${focus.y + 1}: ${terrain.name}${terrain.floods ? ' · floods at high tide' : ''}`,
      920, 510, 14, DIM, 'left', 600);
  }
}

function drawLogAndHints(ctx) {
  panel(ctx, 18, 554, 848, 134);
  text(ctx, 'BATTLE LOG', 38, 570, 13, DIM, 'left', 900);
  S.log.slice(0, 3).forEach((line, i) => {
    text(ctx, `• ${line}`, 38, 594 + i * 22, 15, i === 0 ? INK : DIM, 'left', 600);
  });
  ctx.strokeStyle = 'rgba(120,220,205,0.25)';
  ctx.beginPath(); ctx.moveTo(38, 656); ctx.lineTo(846, 656); ctx.stroke();
  text(ctx, '🖱 teal = move · red = attack    ⌨ WASD cursor · Enter · Tab hero · Q ability · Space end turn · H help',
    442, 674, 14.5, '#cfe8e2', 'center', 700);
}

function drawBanner(ctx) {
  const t = nowMs();
  if (!S.banner || t > S.bannerUntil || S.screen === 'title') return;
  const remain = S.bannerUntil - t;
  const alpha = Math.min(1, remain / 350);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '900 34px "Segoe UI", system-ui, Arial, sans-serif';
  const w = ctx.measureText(S.banner).width + 64;
  panel(ctx, 442 - w / 2, 92, w, 56, 'rgba(8, 18, 24, 0.9)');
  text(ctx, S.banner, 442, 121, 34, VOLT, 'center', 900);
  ctx.restore();
}

// --- Overlay screens --------------------------------------------------------
function dimBoard(ctx, alpha) {
  ctx.fillStyle = `rgba(4, 9, 13, ${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(ctx) {
  dimBoard(ctx, 0.42);
  panel(ctx, 290, 118, 700, 472, 'rgba(8, 18, 24, 0.92)');
  text(ctx, '🏮', 640, 176, 44, VOLT, 'center', 900);
  text(ctx, 'LANTERN GRID', 640, 232, 62, VOLT, 'center', 900);
  text(ctx, 'T I D E B O U N D   T A C T I C S', 640, 272, 21, TEAL, 'center', 900);
  wrapText(ctx,
    'Three lantern-keepers hold a flooding harbour against the raiders. ' +
    'Move on teal, strike the red, and never end a round standing where the sea is about to be.',
    390, 312, 500, 17, INK, 24);
  const heroes = ['✦ Sela · Lantern Keeper — tank & healer', '➶ Rin · Tide Marksman — range 4', '⚡ Kito · Reef Runner — dash & flank'];
  heroes.forEach((line, i) => text(ctx, line, 640, 382 + i * 24, 16, DIM, 'center', 700));
  drawButtons(ctx);
  text(ctx, '3 missions · rising tide every 3 rounds · keyboard + mouse', 640, 612, 14, DIM, 'center', 600);
}

function drawBriefing(ctx) {
  dimBoard(ctx, 0.5);
  panel(ctx, 290, 118, 700, 500, 'rgba(8, 18, 24, 0.94)');
  text(ctx, S.mission.name, 640, 172, 36, VOLT, 'center', 900);
  wrapText(ctx, S.mission.brief, 370, 222, 540, 18, INK, 26);
  const lines = [
    `🎯 Objective: ${S.mission.objective}`,
    `⚔ Enemy force: ${S.mission.enemies.length} raiders`,
    '🌊 Tide floods low blue tiles on rounds 3, 6, 9… (−4 HP, −1 AP)',
    '🏮 Ending a move on a lantern tile heals 6 HP',
    '✦ Each hero: 2 AP — move, attack or ability, in any order',
  ];
  lines.forEach((line, i) => text(ctx, line, 640, 330 + i * 30, 17, i === 0 ? TEAL : DIM, 'center', 700));
  drawButtons(ctx);
}

function drawEndScreen(ctx) {
  dimBoard(ctx, 0.55);
  const won = S.screen === 'victory';
  const last = S.missionIndex >= MISSIONS.length - 1;
  panel(ctx, 290, 108, 700, 532, 'rgba(8, 18, 24, 0.94)');
  text(ctx, won ? '🏮 HARBOUR HELD!' : '🌑 THE LANTERNS GO DARK', 640, 168, 40, won ? VOLT : DANGER, 'center', 900);
  text(ctx, won
    ? (last ? 'Every lantern on the breakwater still burns. The tide retreats, and so do the raiders.'
            : `${S.mission.name} complete — the lanterns stay lit tonight.`)
    : 'The raiders snuff the last lantern. Regroup, watch the tide, and try again.',
    640, 208, 16.5, INK, 'center', 600);
  const b = S.lastScoreBreakdown || { missions: 0, heroesAlive: 0, hp: 0, rounds: 0, total: 0 };
  const rows = [
    ['Missions won', `${S.missionsWon} × 1000`, b.missions],
    ['Heroes standing', `${heroesAlive().length} × 150`, b.heroesAlive],
    ['Hit points left', `${heroesAlive().reduce((s, h) => s + h.hp, 0)} × 5`, b.hp],
    ['Rounds taken', `${S.totalRounds} × −25`, b.rounds],
  ];
  rows.forEach(([label, detail, value], i) => {
    const y = 262 + i * 44;
    text(ctx, label, 420, y, 18, DIM, 'left', 700);
    text(ctx, detail, 640, y, 16, DIM, 'center', 600);
    text(ctx, `${value > 0 ? '+' : ''}${value}`, 860, y, 19, INK, 'right', 900);
  });
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(420, 448); ctx.lineTo(860, 448); ctx.stroke();
  text(ctx, 'SCORE', 420, 478, 22, TEAL, 'left', 900);
  text(ctx, `${b.total}`, 860, 478, 34, VOLT, 'right', 900);
  drawButtons(ctx);
}

function drawHelp(ctx) {
  dimBoard(ctx, 0.62);
  panel(ctx, 240, 92, 800, 560, 'rgba(8, 18, 24, 0.96)');
  text(ctx, 'How to play', 640, 132, 34, VOLT, 'center', 900);
  const rows = [
    ['Goal', 'Defeat every raider in 3 missions. If all heroes fall, the harbour goes dark.'],
    ['Your turn', 'Each hero has 2 AP. Move (teal tiles), attack (red targets) or use an ability — 1 AP each, any order.'],
    ['Abilities (Q)', '✦ Lantern Bloom heals allies · ➶ Piercing Surge splashes · ⚡ Shadow Dash repositions Kito.'],
    ['Flanking', 'Kito deals +4 striking from the side or behind. Watch which way raiders face.'],
    ['🌊 The tide', 'Every 3rd round low blue tiles flood: −4 HP and −1 AP. 💧 marks next round’s flood — move!'],
    ['🏮 Lanterns', 'Ending a move on a lantern tile heals 6 HP. Stone and pier tiles never flood.'],
    ['Mouse', 'Click a hero, then a teal tile or red enemy. Hover shows exact damage before you commit.'],
    ['Keyboard', 'WASD / arrows move the cursor · Enter confirm · Tab next hero · 1-3 select · Q ability · Space/E end turn · Esc cancel · M mute.'],
  ];
  rows.forEach(([label, body], i) => {
    const y = 176 + i * 52;
    text(ctx, label, 292, y, 16, TEAL, 'left', 900);
    wrapText(ctx, body, 452, y - 8, 540, 15, INK, 20);
  });
  drawButtons(ctx);
}

// --- Master draw ------------------------------------------------------------
export function drawScene(ctx) {
  ctx.save();
  if (S.shake > 0.2) {
    const t = nowMs();
    ctx.translate(Math.sin(t / 31) * S.shake, Math.cos(t / 27) * S.shake * 0.6);
  }
  drawBackdrop(ctx);
  // Board shadow slab.
  ctx.beginPath();
  ctx.ellipse(478, 552, 432, 42, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  for (let sum = 0; sum <= (BOARD_W - 1) + (BOARD_H - 1); sum++) {
    for (let x = 0; x < BOARD_W; x++) {
      const y = sum - x;
      if (y >= 0 && y < BOARD_H) drawTile(ctx, x, y);
    }
  }
  drawHighlights(ctx);
  const sorted = S.units.filter((u) => u.alive)
    .slice().sort((a, b) => (a.drawX + a.drawY) - (b.drawX + b.drawY));
  for (const unit of sorted) drawUnit(ctx, unit);
  drawParticlesAndFloaters(ctx);
  drawPreviewTag(ctx);
  ctx.restore();

  if (S.screen === 'battle') {
    drawTurnOrder(ctx);
    drawHud(ctx);
    drawLogAndHints(ctx);
    drawBanner(ctx);
  } else if (S.screen === 'victory' || S.screen === 'defeat') {
    drawTurnOrder(ctx);
  }
  if (S.screen === 'title') drawTitle(ctx);
  else if (S.screen === 'briefing') { drawTurnOrder(ctx); drawBriefing(ctx); }
  else if (S.screen === 'victory' || S.screen === 'defeat') drawEndScreen(ctx);
  if (S.helpOpen) drawHelp(ctx);
}
