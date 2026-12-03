/** Short synthwave loops made in the browser. Nothing is downloaded. */

export const RIDER_TRACKS = [
  { id: "night", name: "Night Drive", bass: [36, 36, 43, 41], lead: [60, 63, 67, 63] },
  { id: "magenta", name: "Magenta Wire", bass: [33, 33, 40, 38], lead: [57, 64, 69, 64] },
  { id: "grid", name: "Grid Rain", bass: [31, 34, 38, 34], lead: [62, 65, 69, 74] },
] as const;

export type RiderDeck = {
  start: () => Promise<void>;
  stop: () => void;
  next: () => string;
  current: () => string;
};

export function createRiderDeck(): RiderDeck {
  let ctx: AudioContext | null = null;
  let timer = 0;
  let index = 0;
  let step = 0;
  let alive = false;

  const tone = (freq: number, when: number, dur: number, type: OscillatorType, gain: number) => {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  };

  const tick = () => {
    if (!alive || !ctx) return;
    const track = RIDER_TRACKS[index];
    const now = ctx.currentTime;
    const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
    tone(midi(track.bass[step % track.bass.length] - 12), now, 0.28, "sawtooth", 0.05);
    tone(midi(track.lead[step % track.lead.length]), now, 0.18, "square", 0.03);
    step += 1;
    timer = window.setTimeout(tick, 220);
  };

  return {
    async start() {
      if (alive) return;
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      if (ctx.state === "suspended") await ctx.resume();
      alive = true;
      tick();
    },
    stop() {
      alive = false;
      window.clearTimeout(timer);
      void ctx?.close();
      ctx = null;
    },
    next() {
      index = (index + 1) % RIDER_TRACKS.length;
      step = 0;
      return RIDER_TRACKS[index].name;
    },
    current() {
      return RIDER_TRACKS[index].name;
    },
  };
}
