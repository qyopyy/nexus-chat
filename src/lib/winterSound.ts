"use client";

import { WIND_PARAMS, bellNotes } from "./winter";

/**
 * Synthesized Christmas sound FX — sleigh bells, a soft chime arpeggio
 * and a gentle wind swell. No audio files. ON by default for the
 * season (explicit Settings off wins); browsers block audio before a
 * user gesture, so ambient playback starts on the first interaction
 * (see SoundBoot) and previews play from their tap.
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

export function playChristmasSound(volume = 1) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + 0.02;
  const master = ac.createGain();
  master.gain.value = 0.9 * Math.max(0, Math.min(1, volume));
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

let ambientTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Gentle ambient Christmas bed: a soft bell/chime swell every ~28s
 * while the Christmas theme + sound are on. Started after the first
 * user gesture (autoplay policy), paused in hidden tabs, and stopped
 * as soon as the theme/sound turns off. Volume follows App sounds.
 */
export function startChristmasAmbient(volume = 1) {
  stopChristmasAmbient();
  const play = () => {
    if (document.hidden || volume <= 0) return;
    playChristmasSound(Math.min(1, volume) * 0.55);
  };
  play();
  ambientTimer = setInterval(play, 28000);
}

export function stopChristmasAmbient() {
  if (ambientTimer) clearInterval(ambientTimer);
  ambientTimer = null;
}
