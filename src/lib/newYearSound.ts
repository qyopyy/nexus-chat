"use client";

import { fireworkSound } from "./newYear";

/**
 * The sound of the New Year countdown button: one firework, made from
 * oscillators and noise — no audio file. It plays from the tap itself,
 * which is what lets a browser start sound at all, and follows the app's
 * own "UI sounds" setting and volume.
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

export function playFireworkSound(volume = 1, seed = Date.now()): void {
  const ac = audio();
  if (!ac) return;
  const plan = fireworkSound(seed);
  const t0 = ac.currentTime + 0.01;
  const master = ac.createGain();
  master.gain.value = 0.85 * Math.max(0, Math.min(1, volume));
  master.connect(ac.destination);

  // the whistle: one rising note, in at once so that the tap is answered
  const whistle = ac.createOscillator();
  const whistleGain = ac.createGain();
  whistle.type = "sine";
  whistle.frequency.setValueAtTime(plan.whistle.from, t0);
  whistle.frequency.exponentialRampToValueAtTime(plan.whistle.to, t0 + plan.whistle.dur);
  whistleGain.gain.setValueAtTime(0.0001, t0);
  whistleGain.gain.exponentialRampToValueAtTime(0.13, t0 + 0.02);
  whistleGain.gain.exponentialRampToValueAtTime(0.0001, t0 + plan.whistle.dur);
  whistle.connect(whistleGain).connect(master);
  whistle.start(t0);
  whistle.stop(t0 + plan.whistle.dur + 0.02);

  // the shell: a low thump
  const p0 = t0 + plan.pop.at;
  const thump = ac.createOscillator();
  const thumpGain = ac.createGain();
  thump.type = "sine";
  thump.frequency.setValueAtTime(plan.pop.from, p0);
  thump.frequency.exponentialRampToValueAtTime(plan.pop.to, p0 + plan.pop.dur);
  thumpGain.gain.setValueAtTime(0.0001, p0);
  thumpGain.gain.exponentialRampToValueAtTime(0.75, p0 + 0.008);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, p0 + plan.pop.dur);
  thump.connect(thumpGain).connect(master);
  thump.start(p0);
  thump.stop(p0 + plan.pop.dur + 0.03);

  // noise: the burst that goes with the thump, then the crackle
  const last = plan.crackles[plan.crackles.length - 1].at + 0.1;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * (last + 0.1)), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ac.createBufferSource();
  noise.buffer = buffer;
  const burstFilter = ac.createBiquadFilter();
  burstFilter.type = "bandpass";
  burstFilter.frequency.value = 1700;
  burstFilter.Q.value = 0.6;
  const burstGain = ac.createGain();
  burstGain.gain.setValueAtTime(0.0001, t0);
  burstGain.gain.setValueAtTime(0.32, p0);
  burstGain.gain.exponentialRampToValueAtTime(0.0001, p0 + 0.36);
  const crackleFilter = ac.createBiquadFilter();
  crackleFilter.type = "highpass";
  crackleFilter.frequency.value = 3600;
  const crackleGain = ac.createGain();
  crackleGain.gain.setValueAtTime(0, t0);
  for (const c of plan.crackles) {
    crackleGain.gain.setValueAtTime(c.gain, t0 + c.at);
    crackleGain.gain.exponentialRampToValueAtTime(0.0001, t0 + c.at + 0.02);
  }
  noise.connect(burstFilter).connect(burstGain).connect(master);
  noise.connect(crackleFilter).connect(crackleGain).connect(master);
  noise.start(t0);
  noise.stop(t0 + last + 0.1);
}
