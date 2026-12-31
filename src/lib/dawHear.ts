// 999 Studio — hearing yourself through the effects while you sing (1.112.0): the small decisions around it.
// Pure: no DOM and no Web Audio, so all of it is unit tested. The sound is made in dawEngine.ts (hearOn) and
// public/daw/tuner-worklet.js, the switch and its bar are DawHear.tsx.

import { FX_PRESETS } from "./dawSounds.ts";
import { STUDIO_LIBRARY, type UserPreset, rackModules, userPresetRef } from "./dawPresets.ts";
import type { DawFx, DawTrack } from "./daw.ts";

const LOW_HZ = 150;
const HIGH_HZ = 9000;
/** Levels of an analyser's bands add up to about this much less than the level of the sound itself (its window takes the rest). */
const BANDS_DB = 8;

const power = (db: number) => (db > -200 ? Math.pow(10, db / 10) : 0);
const toDb = (p: number) => (p > 1e-20 ? 10 * Math.log10(p) : -200);

/**
 * Listens for feedback: the microphone hearing itself through a speaker. It squeals on one note, and either that note
 * has nothing above it (no voice is that plain) or, once it is as loud as it can get, it stands perfectly still (no
 * voice is that steady). Both have to last for a while, so a whistle or a held note doesn't set it off.
 */
export class FeedbackGuard {
  private band = -1;
  private since = 0;
  private startDb = 0;
  private plainSince = 0;
  private lo = 0;
  private hi = 0;

  /**
   * @param db level per band, @param bandHz how wide a band is, @param ms the time now
   * @returns true when it squeals
   */
  feed(db: ArrayLike<number>, bandHz: number, ms: number): boolean {
    const from = Math.max(3, Math.floor(LOW_HZ / bandHz));
    const to = Math.min(db.length - 1, Math.ceil(HIGH_HZ / bandHz));
    let top = from;
    let total = 0;
    for (let k = from; k <= to; k++) {
      total += power(db[k]);
      if (db[k] > db[top]) top = k;
    }
    const loud = toDb(total) + BANDS_DB;
    if (db[top] < -48) {
      this.band = -1;
      return false;
    }
    let near = 0;
    for (let k = Math.max(from, top - 4); k <= Math.min(to, top + 4); k++) near += power(db[k]);
    const around = (hz: number) => {
      const c = Math.round(hz / bandHz);
      let m = -200;
      for (let k = c - 2; k <= c + 2; k++) if (k >= 0 && k < db.length && db[k] > m) m = db[k];
      return m;
    };
    const f = top * bandHz;
    const share = near / total;
    const plain = share > 0.985 && around(2 * f) < db[top] - 28 && around(3 * f) < db[top] - 28;

    if (this.band < 0 || Math.abs(top - this.band) > 1) {
      this.band = top;
      this.since = ms;
      this.startDb = db[top];
      this.plainSince = plain ? ms : 0;
      this.lo = this.hi = loud;
      return false;
    }
    if (!plain) this.plainSince = 0;
    else if (!this.plainSince) this.plainSince = ms;
    if (loud < this.lo) this.lo = loud;
    if (loud > this.hi) this.hi = loud;
    if (this.plainSince && ms - this.plainSince >= 700 && db[top] >= this.startDb - 3) return true;
    if (this.hi - this.lo > 1.5 || share < 0.7) {
      // it moves, or it is made of more than that one note, so it is alive: start counting again from here
      this.since = ms;
      this.lo = this.hi = loud;
    }
    return ms - this.since >= 1200 && loud > -20;
  }
}

/** Keeps an eye on how loud the voice comes in, and says by how much to raise the microphone when it is too quiet to work with. */
export class LevelWatch {
  private blocks: { at: number; db: number }[] = [];
  private peak = 0;
  private start = -1;

  /** @param peak the loudest sample since the last look, 0..1 */
  feed(peak: number, ms: number): void {
    if (this.start < 0) this.start = ms;
    this.peak = Math.max(this.peak, peak);
    if (ms - this.start < 100) return;
    this.blocks.push({ at: ms, db: 20 * Math.log10(Math.max(1e-6, this.peak)) });
    this.peak = 0;
    this.start = ms;
    while (this.blocks.length && this.blocks[0].at < ms - 8000) this.blocks.shift();
  }

  /** Forget what was heard: the level was just changed. */
  reset(): void {
    this.blocks = [];
    this.peak = 0;
    this.start = -1;
  }

  /** Whole decibels to add so the loud words reach -10 dB, or 0 when the voice is loud enough or there is too little of it to tell. */
  get raise(): number {
    if (this.blocks.length < 25) return 0;
    const all = this.blocks.map((b) => b.db).sort((a, b) => a - b);
    const floor = all[Math.floor(all.length * 0.1)]; // the room
    const voice = all.filter((db) => db > Math.max(-56, floor + 12));
    if (voice.length < 12) return 0;
    const loud = voice[Math.floor(voice.length * 0.95)];
    return loud < -25 ? Math.round(-10 - loud) : 0;
  }
}

export const MIC_DB = { min: -12, max: 30 } as const;

/** A microphone or an output that belongs to something worn on the head, going by its name. */
export function isHeadset(label: string): boolean {
  return /head(set|phone)|ear(pod|phone|bud)|air ?pod|\bbuds|beats|bose|jabra|jbl|wh-|wf-|hands-?free/i.test(label);
}

/** One that is known to go through the air, which plays everything late. */
export function isWireless(label: string): boolean {
  return /air ?pod|\bbuds|bluetooth|hands-?free|\bbt\b|wh-|wf-/i.test(label);
}

/** A track you sing on: empty, or with something on it that was recorded here. A beat or a sample that was brought in isn't one. */
export function singsHere(track: Pick<DawTrack, "kind" | "regions">): boolean {
  return track.kind === "audio" && (track.regions.length === 0 || track.regions.some((r) => r.type === "audio" && /^Take\b/.test(r.name)));
}

/** The track you are heard through: the one that was picked, as long as it is there, or else the first one you sing on. Null when the song has none. */
export function hearTrackOf(tracks: readonly Pick<DawTrack, "id" | "kind" | "regions">[], picked: string | null): string | null {
  const voices = tracks.filter((t) => t.kind === "audio");
  return (voices.find((t) => t.id === picked) ?? voices.find(singsHere) ?? voices[0])?.id ?? null;
}

/** The name of what is on a track, for "live through …". Null when it is nothing. */
export function rackName(fx: DawFx, mine: readonly Pick<UserPreset, "id" | "name">[]): string | null {
  const modules = rackModules(fx);
  if (!modules.length) return null;
  if (fx.preset) {
    const own = FX_PRESETS.find((p) => p.id === fx.preset) ?? mine.find((p) => userPresetRef(p.id) === fx.preset) ?? STUDIO_LIBRARY.find((p) => userPresetRef(p.id) === fx.preset);
    if (own) return own.name;
  }
  return modules.length === 1 ? modules[0] : `${modules.length} effects`;
}

/** What to tell someone whose microphone didn't open. `again` is what to do once it is allowed. */
export function micProblem(err: unknown, again: string): string {
  const name = (err as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") return `Microphone access is blocked. Allow the microphone for Nexus in your browser or iPhone settings, then ${again}.`;
  if (name === "NotFoundError" || name === "OverconstrainedError") return `No microphone was found. Plug one in (or connect headphones with a mic), then ${again}.`;
  return "The microphone couldn't be opened. Close other apps using it and try again.";
}
