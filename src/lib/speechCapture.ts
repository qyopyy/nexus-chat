/**
 * Speech capture (1.102.0) — the pure half of the server recognizer.
 *
 * Where the device's own recognizer does not have a language, dictation
 * records the microphone itself and sends what was said to the Nexus server
 * a phrase at a time (see lib/speechServer.ts). This file turns a stream of
 * microphone blocks into those phrases, with no browser API in it:
 *
 *   Downsampler     any sample rate → 16 kHz mono, block by block.
 *   PhraseDetector  finds where someone starts and stops talking, so that
 *                   silence is never sent and a phrase goes out as soon as
 *                   it has ended.
 *   encodeWav       a phrase as a 16-bit WAV file.
 */

export const CAPTURE_RATE = 16000;

/**
 * Mono audio at any rate brought down to 16 kHz. Each output sample is the
 * average of the input it covers, which keeps what is above the new rate's
 * range from folding back into the speech. Call push with each block as it
 * arrives; the position between blocks is kept.
 */
export class Downsampler {
  private readonly step: number;
  /** Where the next output sample starts, in input samples, relative to the start of `carry`. */
  private pos = 0;
  private carry = new Float32Array(0);

  constructor(fromRate: number, toRate = CAPTURE_RATE) {
    const from = Number.isFinite(fromRate) && fromRate > 0 ? fromRate : toRate;
    this.step = Math.max(1, from / toRate);
  }

  push(block: Float32Array): Float32Array {
    if (this.step === 1) return block;
    const input = new Float32Array(this.carry.length + block.length);
    input.set(this.carry, 0);
    input.set(block, this.carry.length);
    const count = Math.max(0, Math.floor((input.length - this.pos) / this.step));
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const from = this.pos + i * this.step;
      const to = from + this.step;
      let sum = 0;
      for (let j = Math.floor(from); j < Math.ceil(to); j++) {
        // The first and last input samples are only partly inside this output sample.
        const weight = Math.min(j + 1, to) - Math.max(j, from);
        if (weight > 0) sum += input[j] * weight;
      }
      out[i] = sum / this.step;
    }
    const used = this.pos + count * this.step;
    const keepFrom = Math.min(input.length, Math.floor(used));
    this.carry = input.slice(keepFrom);
    this.pos = used - keepFrom;
    return out;
  }
}

export type PhraseOptions = {
  /** Sample rate of what is pushed. */
  rate?: number;
  /** A phrase is cut at this length even when the talking goes on. */
  maxSeconds?: number;
  /** This much quiet ends a phrase. */
  silenceMs?: number;
  /** A sound shorter than this is not a phrase (a click, a cough). */
  minSpeechMs?: number;
  /** Kept from before the talking was noticed, so the first sound is not clipped. */
  prerollMs?: number;
};

const FRAME_MS = 20;

/**
 * Splits microphone audio into phrases. Loudness is measured in 20 ms
 * frames against a floor that follows the room's own noise; three loud
 * frames in a row start a phrase and enough quiet ends it. Nothing is ever
 * returned for silence, a click, or a room that is merely noisy.
 */
export class PhraseDetector {
  private readonly frame: number;
  private readonly maxFrames: number;
  private readonly silenceFrames: number;
  private readonly minSpeechFrames: number;
  private readonly prerollFrames: number;
  private rest = new Float32Array(0);
  private floor = 0.004;
  private ring: Float32Array[] = [];
  private phrase: Float32Array[] | null = null;
  private loudRun = 0;
  private quietRun = 0;
  private speechFrames = 0;

  constructor(opts: PhraseOptions = {}) {
    const rate = opts.rate ?? CAPTURE_RATE;
    this.frame = Math.max(1, Math.round((rate * FRAME_MS) / 1000));
    this.maxFrames = Math.round(((opts.maxSeconds ?? 14) * 1000) / FRAME_MS);
    this.silenceFrames = Math.round((opts.silenceMs ?? 700) / FRAME_MS);
    this.minSpeechFrames = Math.round((opts.minSpeechMs ?? 240) / FRAME_MS);
    this.prerollFrames = Math.round((opts.prerollMs ?? 300) / FRAME_MS);
  }

  /** True while someone is talking. */
  get speaking(): boolean {
    return this.phrase !== null;
  }

  private join(frames: Float32Array[]): Float32Array {
    const out = new Float32Array(frames.length * this.frame);
    frames.forEach((f, i) => out.set(f, i * this.frame));
    return out;
  }

  private close(trim: boolean): Float32Array | null {
    const frames = this.phrase;
    const spoken = this.speechFrames;
    this.phrase = null;
    this.speechFrames = 0;
    this.quietRun = 0;
    this.loudRun = 0;
    if (!frames || spoken < this.minSpeechFrames) return null;
    // Leave a little of the quiet at the end; the rest of it is not worth sending.
    const tail = trim ? Math.max(0, this.silenceFrames - 10) : 0;
    return this.join(frames.slice(0, Math.max(1, frames.length - tail)));
  }

  /** Add audio; returns the phrases that ended inside it. */
  push(samples: Float32Array): Float32Array[] {
    const done: Float32Array[] = [];
    const all = new Float32Array(this.rest.length + samples.length);
    all.set(this.rest, 0);
    all.set(samples, this.rest.length);
    let at = 0;
    for (; at + this.frame <= all.length; at += this.frame) {
      const frame = all.slice(at, at + this.frame);
      let sum = 0;
      for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
      const level = Math.sqrt(sum / frame.length);
      const loud = level > Math.max(0.012, this.floor * 3.2);
      if (!loud) this.floor = Math.min(0.05, Math.max(0.0015, this.floor * 0.95 + level * 0.05));

      if (this.phrase === null) {
        this.ring.push(frame);
        if (this.ring.length > this.prerollFrames + 3) this.ring.shift();
        this.loudRun = loud ? this.loudRun + 1 : 0;
        if (this.loudRun >= 3) {
          this.phrase = this.ring;
          this.ring = [];
          this.speechFrames = this.loudRun;
          this.quietRun = 0;
        }
        continue;
      }
      this.phrase.push(frame);
      if (loud) {
        this.speechFrames++;
        this.quietRun = 0;
      } else {
        this.quietRun++;
      }
      if (this.quietRun >= this.silenceFrames) {
        const phrase = this.close(true);
        if (phrase) done.push(phrase);
      } else if (this.phrase.length >= this.maxFrames) {
        // Still talking: send this much and carry straight on.
        const phrase = this.close(false);
        if (phrase) done.push(phrase);
        this.phrase = [];
      }
    }
    this.rest = all.slice(at);
    return done;
  }

  /** What is being said right now, as a phrase, when it holds enough speech. Ends the phrase. */
  flush(): Float32Array | null {
    const phrase = this.close(false);
    this.ring = [];
    this.rest = new Float32Array(0);
    return phrase;
  }
}

/** Mono samples (−1…1) as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, rate = CAPTURE_RATE): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(v < 0 ? v * 0x8000 : v * 0x7fff), true);
  }
  return out;
}

/** True when the bytes are a PCM WAV file this module could have written: the header only, the audio is not read. */
export function looksLikeWav(bytes: Uint8Array): boolean {
  if (bytes.length < 44) return false;
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  return tag(0) === "RIFF" && tag(8) === "WAVE" && tag(12) === "fmt " && bytes[20] === 1 && bytes[21] === 0;
}

/** Length of a 16-bit mono WAV in seconds, from its size. */
export function wavSeconds(bytes: number, rate = CAPTURE_RATE): number {
  return Math.max(0, bytes - 44) / (rate * 2);
}
