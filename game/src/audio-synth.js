// audio-synth.js — every sound is synthesized with WebAudio oscillators
// and filtered noise. No audio files, no network. The context is created
// on the first user gesture, as browsers require.

import { S } from './state-turns.js';

let ctx = null;
let master = null;

export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

function tone(freqFrom, freqTo, seconds, type, volume, delay) {
  if (!ctx || S.muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freqFrom, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), t0 + seconds);
  gain.gain.setValueAtTime(volume || 0.18, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.02);
}

function noiseBurst(seconds, filterFreq, volume, delay) {
  if (!ctx || S.muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const frames = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  click() { tone(880, 660, 0.07, 'triangle', 0.12); },
  select() { tone(620, 940, 0.09, 'sine', 0.14); },
  step() { noiseBurst(0.09, 700, 0.10); tone(180, 120, 0.08, 'sine', 0.06); },
  swing() { noiseBurst(0.16, 2400, 0.16); tone(420, 140, 0.16, 'sawtooth', 0.05); },
  shot() { tone(1250, 300, 0.22, 'square', 0.07); noiseBurst(0.12, 3200, 0.10); },
  hurt() { tone(220, 90, 0.2, 'sawtooth', 0.14); },
  heal() { tone(523, 784, 0.28, 'sine', 0.14); tone(784, 1046, 0.34, 'sine', 0.10, 0.1); },
  dash() { noiseBurst(0.24, 1600, 0.14); tone(300, 900, 0.22, 'triangle', 0.10); },
  tide() {
    noiseBurst(1.1, 520, 0.30);
    tone(98, 65, 1.0, 'sine', 0.22);
    tone(196, 147, 0.9, 'triangle', 0.10, 0.15);
  },
  warn() { tone(740, 740, 0.12, 'triangle', 0.12); tone(740, 740, 0.12, 'triangle', 0.12, 0.18); },
  victory() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.42, 'triangle', 0.16, i * 0.14));
  },
  defeat() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.94, 0.5, 'sine', 0.16, i * 0.18));
  },
  endTurn() { tone(440, 587, 0.14, 'triangle', 0.12); },
};
