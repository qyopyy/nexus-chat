"use client";

/**
 * Renders a resolved VocalChainSpec (vocalPresets.ts) into real Web Audio
 * nodes. Used by the call engine (call.ts inserts the tail between the
 * mic chain and inputGain → gate → micDest, so peers and the call
 * recorder both hear it) and by the Settings mic-test preview.
 *
 * Wiring follows describeVocalGraph() exactly:
 *   source → highpass → lowpass → preset EQ (10-band) → model bands →
 *   gate → dynamics (+ makeup) → de-ess → pitch worklet → echo/reverb
 *   sends → destination
 * Echo and reverb are parallel wet sends off the serial chain; the dry
 * path always passes, so a model can never mute you by accident.
 */

import { EQ_FREQS } from "./audioEq.ts";
import type { VocalChainSpec } from "./vocalPresets.ts";

export type BuiltVocalTail = {
  /** connect the mic chain's tail here */
  input: AudioNode;
  /** connect this to the chain's next stage (inputGain in calls) */
  output: AudioNode;
  dispose: () => void;
};

/** Deterministic-decay stereo impulse for the reverb convolver. */
export function reverbImpulse(ctx: BaseAudioContext, durationSec: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * durationSec));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
    }
  }
  return buf;
}

export function buildVocalTail(
  ctx: BaseAudioContext,
  spec: VocalChainSpec,
  /** pre-built pitch/robot worklet node (call.ts loads the module first); omitted = no pitch stage */
  pitchNode?: AudioNode | null,
): BuiltVocalTail {
  const nodes: AudioNode[] = [];
  const keep = <T extends AudioNode>(n: T): T => {
    nodes.push(n);
    return n;
  };

  const input = keep(ctx.createGain());
  let head: AudioNode = input;

  if (spec.highpass !== undefined) {
    const hp = keep(ctx.createBiquadFilter());
    hp.type = "highpass";
    hp.frequency.value = spec.highpass;
    hp.Q.value = 0.7;
    head.connect(hp);
    head = hp;
  }
  if (spec.lowpass !== undefined) {
    const lp = keep(ctx.createBiquadFilter());
    lp.type = "lowpass";
    lp.frequency.value = spec.lowpass;
    lp.Q.value = 0.7;
    head.connect(lp);
    head = lp;
  }

  // preset 10-band EQ — first band low shelf, last high shelf, rest peaking
  spec.eqGains.forEach((gain, i) => {
    if (gain === 0) return;
    const f = keep(ctx.createBiquadFilter());
    f.type = i === 0 ? "lowshelf" : i === spec.eqGains.length - 1 ? "highshelf" : "peaking";
    f.frequency.value = EQ_FREQS[i] ?? 1000;
    f.Q.value = 0.9;
    f.gain.value = gain;
    head.connect(f);
    head = f;
  });

  for (const b of spec.bands) {
    if (b.gain === 0) continue;
    const f = keep(ctx.createBiquadFilter());
    f.type = b.type;
    f.frequency.value = b.freq;
    f.Q.value = b.q;
    f.gain.value = b.gain;
    head.connect(f);
    head = f;
  }

  if (spec.gateDb !== null) {
    // gate-style downward expansion: a fast, hard compressor under the threshold
    const gate = keep(ctx.createDynamicsCompressor());
    gate.threshold.value = spec.gateDb;
    gate.knee.value = 0;
    gate.ratio.value = 20;
    gate.attack.value = 0.002;
    gate.release.value = 0.12;
    head.connect(gate);
    head = gate;
  }

  if (spec.dynamics) {
    const comp = keep(ctx.createDynamicsCompressor());
    comp.threshold.value = spec.dynamics.threshold;
    comp.knee.value = spec.dynamics.knee;
    comp.ratio.value = spec.dynamics.ratio;
    comp.attack.value = spec.dynamics.attack;
    comp.release.value = spec.dynamics.release;
    head.connect(comp);
    head = comp;
    if (spec.dynamics.makeupDb !== 0) {
      const makeup = keep(ctx.createGain());
      makeup.gain.value = Math.pow(10, spec.dynamics.makeupDb / 20);
      head.connect(makeup);
      head = makeup;
    }
  }

  if (spec.deessDb !== 0) {
    const ess = keep(ctx.createBiquadFilter());
    ess.type = "highshelf";
    ess.frequency.value = 9000;
    ess.gain.value = spec.deessDb;
    head.connect(ess);
    head = ess;
  }

  if (pitchNode) {
    head.connect(pitchNode);
    head = pitchNode;
  }

  const output = keep(ctx.createGain());
  head.connect(output); // dry path always passes

  if (spec.echo) {
    const delay = keep(ctx.createDelay(1));
    delay.delayTime.value = spec.echo.delaySec;
    const fb = keep(ctx.createGain());
    fb.gain.value = Math.max(0, Math.min(0.85, spec.echo.feedback));
    const wet = keep(ctx.createGain());
    wet.gain.value = spec.echo.wet;
    head.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(output);
  }

  if (spec.reverb) {
    const conv = keep(ctx.createConvolver());
    conv.buffer = reverbImpulse(ctx, spec.reverb.durationSec, spec.reverb.decay);
    const wet = keep(ctx.createGain());
    wet.gain.value = spec.reverb.wet;
    head.connect(conv);
    conv.connect(wet);
    wet.connect(output);
  }

  return {
    input,
    output,
    dispose: () => {
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          /* already gone */
        }
      }
    },
  };
}
