import { readPref, writePref } from './storage';

/** Petits sons synthétisés (Web Audio), désactivés par défaut. Aucun fichier audio à charger. */
export type SoundName = 'miss' | 'hit' | 'sunk' | 'turn' | 'win' | 'lose';

let enabled = readPref('sound') === 'on';
let ctx: AudioContext | null = null;
const listeners = new Set<(on: boolean) => void>();

export const isSoundEnabled = () => enabled;

export function setSoundEnabled(on: boolean) {
  enabled = on;
  writePref('sound', on ? 'on' : 'off');
  listeners.forEach((l) => l(on));
  if (on) play('turn');
}

export function onSoundChange(fn: (on: boolean) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(
  ac: AudioContext,
  freq: number,
  endFreq: number,
  start: number,
  dur: number,
  type: OscillatorType,
  vol = 0.15,
) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime + start);
  osc.frequency.exponentialRampToValueAtTime(endFreq, ac.currentTime + start + dur);
  gain.gain.setValueAtTime(vol, ac.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + start + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(ac.currentTime + start);
  osc.stop(ac.currentTime + start + dur);
}

function noise(ac: AudioContext, dur: number, vol = 0.25) {
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ac.createBufferSource();
  const gain = ac.createGain();
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  gain.gain.value = vol;
  src.buffer = buffer;
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start();
}

export function play(name: SoundName) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  try {
    switch (name) {
      case 'miss':
        tone(ac, 520, 140, 0, 0.35, 'sine', 0.12);
        break;
      case 'hit':
        noise(ac, 0.35);
        tone(ac, 180, 60, 0, 0.3, 'square', 0.06);
        break;
      case 'sunk':
        noise(ac, 0.8, 0.3);
        tone(ac, 140, 40, 0.05, 0.9, 'sawtooth', 0.07);
        break;
      case 'turn':
        tone(ac, 880, 1320, 0, 0.12, 'sine', 0.08);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => tone(ac, f, f, i * 0.12, 0.25, 'triangle', 0.1));
        break;
      case 'lose':
        [392, 330, 262].forEach((f, i) => tone(ac, f, f * 0.98, i * 0.18, 0.35, 'triangle', 0.1));
        break;
    }
  } catch {
    /* audio bloqué par le navigateur : silencieux */
  }
}
