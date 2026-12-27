// Cutroom — what this device remembers (1.109.0): pins, the last cut opened, how the
// list is shown, the player's settings, where each track was left, cue notes and
// recent plays. All of it stays in the browser's own storage; nothing here is sent
// anywhere. The rules for reading it back are in cutroomKit.ts, where they are tested.

import {
  parseCues,
  parseHomePrefs,
  parsePlayerPrefs,
  parseRecent,
  pushRecent,
  putCapped,
  type CueNote,
  type HomePrefs,
  type PlayerPrefs,
  type RecentPlay,
} from "./cutroomKit.ts";

const KEY = {
  pins: "untitled.pins",
  last: "untitled.last",
  home: "cutroom.home",
  player: "cutroom.player",
  resume: "cutroom.resume",
  cues: "cutroom.cues",
  recent: "cutroom.recent",
} as const;

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null; // private mode, storage switched off, or something else wrote there
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // full or switched off: the app carries on without remembering
  }
}

const record = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

export function readPins(): string[] {
  const raw = read(KEY.pins);
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
}
export const writePins = (pins: string[]) => write(KEY.pins, pins.slice(0, 200));

export function readLast(): string | null {
  try {
    return localStorage.getItem(KEY.last);
  } catch {
    return null;
  }
}
export function writeLast(id: string) {
  try {
    localStorage.setItem(KEY.last, id);
  } catch {
    /* not remembered */
  }
}

export const readHomePrefs = (): HomePrefs => parseHomePrefs(read(KEY.home));
export const writeHomePrefs = (prefs: HomePrefs) => write(KEY.home, prefs);

export const readPlayerPrefs = (): PlayerPrefs => parsePlayerPrefs(read(KEY.player));
/** False on a device that has never changed a player setting. */
export const hasPlayerPrefs = (): boolean => read(KEY.player) != null;
export const writePlayerPrefs = (prefs: PlayerPrefs) => write(KEY.player, prefs);

/** Seconds into a track where listening stopped, or null. */
export function readResume(trackId: string): number | null {
  const at = record(read(KEY.resume))[trackId];
  return typeof at === "number" && Number.isFinite(at) ? at : null;
}
export function writeResume(trackId: string, seconds: number) {
  const map = record(read(KEY.resume)) as Record<string, number>;
  write(KEY.resume, putCapped(map, trackId, Math.round(seconds), 200));
}
export function clearResume(trackId: string) {
  const map = record(read(KEY.resume));
  if (!(trackId in map)) return;
  delete map[trackId];
  write(KEY.resume, map);
}

export const readCues = (trackId: string): CueNote[] => parseCues(record(read(KEY.cues))[trackId]);
export function writeCues(trackId: string, cues: CueNote[]): boolean {
  const map = record(read(KEY.cues)) as Record<string, CueNote[]>;
  if (!cues.length) {
    delete map[trackId];
    return write(KEY.cues, map);
  }
  return write(KEY.cues, putCapped(map, trackId, cues, 300));
}
/** How many notes each track has, for the little counts in a track list. */
export function cueCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, list] of Object.entries(record(read(KEY.cues)))) if (Array.isArray(list) && list.length) out[id] = list.length;
  return out;
}

export const readRecent = (): RecentPlay[] => parseRecent(read(KEY.recent));
export const noteRecent = (play: RecentPlay) => write(KEY.recent, pushRecent(readRecent(), play));
export function forgetRecent(trackId?: string) {
  write(KEY.recent, trackId ? readRecent().filter((r) => r.trackId !== trackId) : []);
}
