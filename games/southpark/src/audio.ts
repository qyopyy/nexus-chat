export type TrackName = 'town' | 'canada_8bit' | 'mephesto_night' | 'combat_fantasy' | 'combat_hero' | 'none';

export class SoundEngine {
  ctx: AudioContext | null = null;
  muted = false;
  musicVolume = 0.7;
  sfxVolume = 0.85;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  currentTrack: TrackName = 'none';

  init() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx && AC) this.ctx = new AC();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private sfxGain(vol: number) {
    return vol * this.sfxVolume * (this.muted ? 0 : 1);
  }

  playTone(freq: number, type: OscillatorType = 'triangle', duration = 0.12, vol = 0.14, slideTo: number | null = null) {
    const v = this.sfxGain(vol);
    if (v <= 0.0001) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    gain.gain.setValueAtTime(v, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playNoise(duration = 0.16, vol = 0.18, filterFreq = 620, q = 2.8) {
    const v = this.sfxGain(vol);
    if (v <= 0.0001) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.65));
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(v, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
  }

  sfxStep(is8Bit = false) {
    if (is8Bit) this.playTone(180 + Math.random() * 40, 'square', 0.035, 0.05);
    else this.playNoise(0.04, 0.045, 920 + Math.random() * 280, 1.5);
  }

  sfxFart(mega = false) {
    const dur = mega ? 0.58 : 0.26;
    this.playTone(mega ? 92 : 128, 'sawtooth', dur, mega ? 0.28 : 0.18, mega ? 40 : 56);
    this.playNoise(dur, mega ? 0.25 : 0.14, 215, 4);
  }

  sfxHit(crit = false) {
    this.playNoise(crit ? 0.24 : 0.12, crit ? 0.28 : 0.18, crit ? 400 : 660, 2);
    this.playTone(crit ? 275 : 175, 'square', crit ? 0.18 : 0.1, crit ? 0.22 : 0.14, 52);
    if (crit) setTimeout(() => this.playTone(620, 'triangle', 0.16, 0.18, 920), 42);
  }

  sfxLaser() {
    this.playTone(820, 'sawtooth', 0.16, 0.14, 185);
  }

  sfxShift(toHero: boolean) {
    const notes = toHero ? [330, 440, 554, 660] : [523, 392, 330, 659];
    notes.forEach((n, idx) => setTimeout(() => this.playTone(n, toHero ? 'sawtooth' : 'triangle', 0.11, 0.13), idx * 44));
  }

  sfxCoin() {
    this.playTone(987, 'sine', 0.07, 0.13);
    setTimeout(() => this.playTone(1318, 'sine', 0.15, 0.13), 58);
  }

  sfxQuest() {
    [523, 659, 784, 1046].forEach((n, i) => setTimeout(() => this.playTone(n, 'triangle', 0.16, 0.16), i * 75));
  }

  sfxMapPing() {
    this.playTone(740, 'sine', 0.08, 0.11, 1120);
  }

  sfxTimeFart() {
    this.sfxFart(true);
    setTimeout(() => this.playTone(640, 'sine', 0.48, 0.19, 105), 85);
  }

  startMusic(track: TrackName = 'town') {
    if (this.currentTrack === track) return;
    this.stopMusic();
    this.currentTrack = track;
    this.musicStep = 0;
    const tracks: Record<string, { tempo: number; wave: OscillatorType; vol: number; notes: number[] }> = {
      town: { tempo: 255, wave: 'triangle', vol: 0.042, notes: [261, 329, 392, 329, 293, 349, 440, 392, 261, 329, 392, 523, 493, 392, 329, 293] },
      canada_8bit: { tempo: 185, wave: 'square', vol: 0.04, notes: [392, 392, 440, 392, 523, 493, 392, 330, 293, 330, 392, 440, 392, 330, 293, 261] },
      mephesto_night: { tempo: 230, wave: 'sawtooth', vol: 0.036, notes: [146, 174, 220, 207, 146, 174, 233, 220, 130, 164, 196, 185, 146, 164, 174, 130] },
      combat_fantasy: { tempo: 170, wave: 'sawtooth', vol: 0.048, notes: [220, 220, 261, 293, 329, 293, 261, 246, 220, 220, 329, 349, 392, 349, 329, 293] },
      combat_hero: { tempo: 150, wave: 'square', vol: 0.044, notes: [164, 164, 329, 246, 293, 261, 246, 196, 164, 164, 392, 369, 329, 293, 246, 196] }
    };
    const cfg = tracks[track] || tracks.town;
    this.musicTimer = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const note = cfg.notes[this.musicStep % cfg.notes.length];
      const vol = cfg.vol * this.musicVolume;
      this.playTone(note, cfg.wave, cfg.tempo / 1050, vol);
      if (this.musicStep % 4 === 0) this.playTone(note * 0.5, track === 'canada_8bit' ? 'square' : 'triangle', 0.14, vol * 0.85);
      this.musicStep++;
    }, cfg.tempo);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.currentTrack = 'none';
  }
}

export const sound = new SoundEngine();
