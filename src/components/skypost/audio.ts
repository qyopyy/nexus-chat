// Skypost — the sound: a tune and its effects, all made in the browser from
// oscillators and noise (no files to load). The tune is the game's own: two
// four-bar phrases over D, B minor, G and A, with a bass, a plucked
// accompaniment and light percussion. At night it turns to the minor and
// softens. Sound starts on the first tap, as browsers require.

type Wave = OscillatorType;

/** Semitones from A4 to a frequency. */
const hz = (semi: number) => 440 * Math.pow(2, semi / 12);
// note names used below, as semitones from A4
const N: Record<string, number> = { D3: -19, E3: -17, "F#3": -15, G3: -14, A3: -12, B3: -10, "C#4": -8, D4: -7, E4: -5, "F#4": -3, G4: -2, A4: 0, B4: 2, "C#5": 4, D5: 5, E5: 7, "F#5": 9, G5: 10, A5: 12, B5: 14 };

/** One bar is eight steps. "-" holds or rests. */
const MELODY_DAY = [
  "F#4 A4 B4 A4 F#4 - D5 -", "B4 D5 B4 A4 F#4 - A4 -", "G4 B4 D5 B4 G4 - E5 -", "E5 C#5 A4 C#5 E5 - - -",
  "A4 D5 F#5 D5 A4 - F#5 -", "F#5 D5 B4 D5 F#5 - E5 -", "D5 B4 G4 B4 D5 - B4 -", "A4 C#5 E5 C#5 A4 - - -",
];
const MELODY_NIGHT = [
  "B4 - D5 - F#5 - D5 -", "G4 - B4 - D5 - B4 -", "A4 - D5 - F#5 - A5 -", "E5 - C#5 - A4 - - -",
  "F#5 - D5 - B4 - D5 -", "D5 - B4 - G4 - B4 -", "F#5 - A5 - F#5 - D5 -", "C#5 - E5 - A4 - - -",
];
/** The root of each bar, and the three notes plucked over it. */
const BARS_DAY: [string, string[]][] = [["D3", ["D4", "F#4", "A4"]], ["B3", ["B3", "D4", "F#4"]], ["G3", ["G3", "B3", "D4"]], ["A3", ["A3", "C#4", "E4"]]];
const BARS_NIGHT: [string, string[]][] = [["B3", ["B3", "D4", "F#4"]], ["G3", ["G3", "B3", "D4"]], ["D3", ["D4", "F#4", "A4"]], ["A3", ["A3", "C#4", "E4"]]];

/** How loud the tune and the effects go into the output (a compressor follows both). */
const MUSIC_GAIN = 0.8;
const SFX_GAIN = 0.8;

export class SkyAudio {
  private ctx: AudioContext | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private musicOn = true;
  private soundOn = true;
  private playing = false;
  private step = 0;
  private nextAt = 0;
  private timer = 0;
  /** 0..1: how far into the run's speed (the tune quickens), and how much night */
  private drive = 0;
  private night = 0;
  private combo = 0;
  private comboAt = 0;

  /** Call from a tap or a key: makes (or wakes) the sound. Safe to call again. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        this.ctx = ctx;
        const out = ctx.createDynamicsCompressor();
        out.threshold.value = -14;
        out.ratio.value = 4;
        out.connect(ctx.destination);
        this.music = ctx.createGain();
        this.music.gain.value = this.musicOn ? MUSIC_GAIN : 0;
        this.music.connect(out);
        this.sfx = ctx.createGain();
        this.sfx.gain.value = this.soundOn ? SFX_GAIN : 0;
        this.sfx.connect(out);
        const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        this.noise = buf;
      }
      if (this.ctx.state === "suspended") void this.ctx.resume();
    } catch {
      this.ctx = null; // a device without sound: the game plays on in silence
    }
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.music && this.ctx) this.music.gain.setTargetAtTime(on ? MUSIC_GAIN : 0, this.ctx.currentTime, 0.08);
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    if (this.sfx && this.ctx) this.sfx.gain.setTargetAtTime(on ? SFX_GAIN : 0, this.ctx.currentTime, 0.03);
  }

  setMood(drive: number, night: number): void {
    this.drive = Math.max(0, Math.min(1, drive));
    this.night = Math.max(0, Math.min(1, night));
  }

  start(): void {
    if (this.playing || !this.ctx) return;
    this.playing = true;
    this.step = 0;
    this.nextAt = this.ctx.currentTime + 0.08;
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  stop(): void {
    this.playing = false;
    window.clearInterval(this.timer);
  }

  /** Quiet when the game is paused or hidden; back when it returns. */
  suspend(on: boolean): void {
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  dispose(): void {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }

  private tone(to: GainNode, wave: Wave, freq: number, at: number, len: number, vol: number, slideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + len);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(gain);
    gain.connect(to);
    osc.start(at);
    osc.stop(at + len + 0.03);
  }

  private hiss(to: GainNode, at: number, len: number, vol: number, from: number, toHz: number, q = 0.9): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(toHz, at + len);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(to);
    src.start(at, Math.random() * 0.5);
    src.stop(at + len + 0.03);
  }

  /** Queue the steps that fall in the next quarter of a second. */
  private schedule(): void {
    const ctx = this.ctx;
    const out = this.music;
    if (!ctx || !out || !this.playing) return;
    if (ctx.state !== "running") {
      this.nextAt = ctx.currentTime + 0.1;
      return;
    }
    const bpm = 108 + this.drive * 30;
    const stepLen = 60 / bpm / 2; // eight steps to the bar
    while (this.nextAt < ctx.currentTime + 0.25) {
      const at = this.nextAt;
      const s = this.step;
      const bar = Math.floor(s / 8) % 8;
      const beat = s % 8;
      const dark = this.night > 0.6;
      const [root, chord] = (dark ? BARS_NIGHT : BARS_DAY)[bar % 4];
      const note = (dark ? MELODY_NIGHT : MELODY_DAY)[bar].split(" ")[beat];
      // lead
      if (note !== "-") {
        this.tone(out, dark ? "sine" : "triangle", hz(N[note]), at, stepLen * (dark ? 2.6 : 1.7), dark ? 0.2 : 0.17);
        if (!dark) this.tone(out, "sine", hz(N[note] + 12), at, stepLen * 0.9, 0.035);
      }
      // bass: the root on the beat, its octave between
      if (beat % 2 === 0) this.tone(out, "triangle", hz(N[root] - (beat % 4 === 0 ? 12 : 0)), at, stepLen * 1.6, 0.2);
      // plucks: the chord, one note a step
      this.tone(out, "square", hz(N[chord[beat % 3]] + (beat >= 4 ? 12 : 0)), at, stepLen * 0.7, dark ? 0.018 : 0.03);
      // percussion: a soft kick on one and five, a tick on the off-steps, a brush on three and seven
      if (beat === 0 || beat === 4) this.tone(out, "sine", 130, at, 0.16, 0.34, 46);
      if (beat % 2 === 1) this.hiss(out, at, 0.04, dark ? 0.03 : 0.06, 7000, 9000, 1.4);
      if (beat === 2 || beat === 6) this.hiss(out, at, 0.12, 0.07, 2400, 1500, 0.8);
      this.nextAt += stepLen;
      this.step++;
    }
  }

  /** One of the game's effects. */
  play(name: "star" | "jump" | "land" | "slide" | "hit" | "fell" | "gate" | "power" | "shield" | "tap" | "lane" | "best" | "board" | "crack" | "buy" | "wind"): void {
    const ctx = this.ctx;
    const out = this.sfx;
    if (!ctx || !out || !this.soundOn || ctx.state !== "running") return;
    const at = ctx.currentTime + 0.005;
    switch (name) {
      case "star": {
        // stars taken in a row climb a scale; a pause starts it again
        if (at - this.comboAt > 0.7) this.combo = 0;
        this.comboAt = at;
        const up = [0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, this.combo)];
        this.combo++;
        this.tone(out, "sine", hz(5 + up), at, 0.16, 0.22);
        this.tone(out, "sine", hz(17 + up), at + 0.02, 0.1, 0.07);
        break;
      }
      case "jump":
        this.tone(out, "sine", 290, at, 0.17, 0.2, 640);
        break;
      case "land":
        this.tone(out, "sine", 150, at, 0.11, 0.26, 60);
        this.hiss(out, at, 0.07, 0.08, 900, 300);
        break;
      case "slide":
        this.hiss(out, at, 0.42, 0.16, 2600, 600, 0.7);
        break;
      case "lane":
        this.hiss(out, at, 0.08, 0.06, 1800, 3200, 1.2);
        break;
      case "hit":
        this.hiss(out, at, 0.3, 0.42, 1400, 180, 0.5);
        this.tone(out, "sawtooth", 190, at, 0.34, 0.22, 46);
        break;
      case "fell":
        this.tone(out, "sine", 720, at, 0.6, 0.2, 110);
        break;
      case "gate":
        [5, 9, 12, 17].forEach((n, i) => this.tone(out, "triangle", hz(n), at + i * 0.07, 0.34, 0.2));
        break;
      case "power":
        [0, 4, 7, 12, 16].forEach((n, i) => this.tone(out, "square", hz(n), at + i * 0.045, 0.14, 0.07));
        break;
      case "shield":
        this.hiss(out, at, 0.25, 0.22, 5200, 1600, 2.2);
        this.tone(out, "sine", 1180, at, 0.2, 0.1, 420);
        break;
      case "board":
        // onto the board: a rush of air and two notes up
        this.hiss(out, at, 0.5, 0.2, 500, 5200, 0.9);
        this.tone(out, "triangle", hz(7), at + 0.05, 0.22, 0.16);
        this.tone(out, "triangle", hz(14), at + 0.16, 0.34, 0.16);
        break;
      case "crack":
        // the board breaks: a dry snap over a thump
        this.hiss(out, at, 0.09, 0.4, 3600, 900, 1.6);
        this.hiss(out, at + 0.06, 0.16, 0.22, 1500, 300, 0.8);
        this.tone(out, "sine", 170, at, 0.2, 0.3, 58);
        break;
      case "buy":
        this.tone(out, "sine", hz(12), at, 0.09, 0.18);
        this.tone(out, "sine", hz(19), at + 0.07, 0.3, 0.2);
        this.tone(out, "sine", hz(31), at + 0.07, 0.2, 0.05);
        break;
      case "wind":
        // a second wind: breath in, and back up
        this.hiss(out, at, 0.4, 0.14, 700, 3800, 0.8);
        [0, 5, 9, 12].forEach((n, i) => this.tone(out, "triangle", hz(n), at + 0.1 + i * 0.06, 0.26, 0.15));
        break;
      case "best":
        [5, 9, 12, 17, 21].forEach((n, i) => this.tone(out, "triangle", hz(n), at + i * 0.09, 0.4, 0.18));
        break;
      default:
        this.tone(out, "sine", 620, at, 0.05, 0.1);
    }
  }
}
