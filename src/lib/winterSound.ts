"use client";

import { WIND_PARAMS, bellNotes } from "./winter";

/**
 * Synthesized Christmas sound FX — sleigh bells, a soft chime arpeggio
 * and a gentle wind swell. No audio files. Only ever called from a user
 * gesture (Settings preview / enabling the toggle / countdown pill),
 * and the setting is off by default.
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function playChristmasSound() {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + 0.02;
  const master = ac.createGain();
  master.gain.value = 0.9;
  master.connect(ac.destination);

  for (const note of bellNotes()) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = note.freq > 3000 ? "triangle" : "sine";
    osc.frequency.value = note.freq;
    const start = t0 + note.at;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(note.gain, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + note.dur + 0.05);
  }

  // Gentle wind: filtered noise swell under the bells.
  const len = Math.floor(ac.sampleRate * WIND_PARAMS.dur);
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ac.createBufferSource();
  noise.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 0.7;
  filter.frequency.setValueAtTime(WIND_PARAMS.filterFrom, t0);
  filter.frequency.linearRampToValueAtTime(WIND_PARAMS.filterTo, t0 + WIND_PARAMS.dur * 0.55);
  filter.frequency.linearRampToValueAtTime(WIND_PARAMS.filterFrom, t0 + WIND_PARAMS.dur);
  const windGain = ac.createGain();
  windGain.gain.setValueAtTime(0, t0);
  windGain.gain.linearRampToValueAtTime(WIND_PARAMS.gain, t0 + WIND_PARAMS.dur * 0.4);
  windGain.gain.linearRampToValueAtTime(0, t0 + WIND_PARAMS.dur);
  noise.connect(filter).connect(windGain).connect(master);
  noise.start(t0);
  noise.stop(t0 + WIND_PARAMS.dur + 0.05);
}
