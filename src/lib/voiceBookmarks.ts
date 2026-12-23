/**
 * Voice-note waveform bookmarks (slate 2026-12-23) — drop named bookmarks
 * at timestamps inside a voice note ("0:42 the hook", "1:15 fix this
 * take") and tap to seek/play from there. Bookmarks persist device-local,
 * keyed by a note name the user gives the recording (or its URL), because
 * audio files themselves aren't stored by Nexus.
 */

export type VoiceBookmark = {
  id: string;
  atSec: number;
  label: string;
  createdAt: number;
};

const LS_KEY = "nexus.voiceBookmarks.v1";
const MAX_BOOKMARKS = 200;

export function voiceBookmarkId(): string {
  return `vb${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** Downsample raw peak magnitudes (0..1) into `buckets` display peaks. */
export function downsamplePeaks(peaks: readonly number[], buckets: number): number[] {
  if (buckets <= 0) return [];
  if (peaks.length === 0) return new Array<number>(buckets).fill(0);
  const out: number[] = [];
  const per = peaks.length / buckets;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * per);
    const end = Math.max(start + 1, Math.floor((b + 1) * per));
    let max = 0;
    for (let i = start; i < end && i < peaks.length; i++) max = Math.max(max, Math.abs(peaks[i]) || 0);
    out.push(Math.min(1, max));
  }
  return out;
}

/** Peaks from decoded channel data: max |sample| per bucket window. */
export function peaksFromChannelData(data: Float32Array, buckets: number): number[] {
  if (buckets <= 0 || data.length === 0) return new Array<number>(Math.max(0, buckets)).fill(0);
  const raw: number[] = [];
  const per = Math.max(1, Math.floor(data.length / buckets));
  for (let i = 0; i < data.length; i += per) {
    let max = 0;
    const end = Math.min(data.length, i + per);
    for (let j = i; j < end; j++) max = Math.max(max, Math.abs(data[j]));
    raw.push(max);
  }
  return downsamplePeaks(raw, buckets);
}

/** Add a bookmark, keeping the list sorted by time. Dedupes same-second. */
export function addVoiceBookmark(list: readonly VoiceBookmark[], atSec: number, label: string, now = Date.now()): VoiceBookmark[] {
  const at = Math.max(0, Math.round(atSec * 10) / 10);
  const entry: VoiceBookmark = { id: voiceBookmarkId(), atSec: at, label: label.trim().slice(0, 80) || formatTimestamp(at), createdAt: now };
  const kept = list.filter((b) => Math.abs(b.atSec - at) > 0.05);
  return [...kept, entry].sort((a, b) => a.atSec - b.atSec).slice(0, MAX_BOOKMARKS);
}

export function removeVoiceBookmark(list: readonly VoiceBookmark[], id: string): VoiceBookmark[] {
  return list.filter((b) => b.id !== id);
}

/** The bookmark at or just before `sec` — "jump back to the last marker". */
export function nearestBookmarkBefore(list: readonly VoiceBookmark[], sec: number): VoiceBookmark | null {
  let best: VoiceBookmark | null = null;
  for (const b of list) if (b.atSec <= sec + 0.001 && (!best || b.atSec > best.atSec)) best = b;
  return best;
}

export function formatTimestamp(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

type Store = Record<string, VoiceBookmark[]>;

function loadStore(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object") return {};
    const out: Store = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!Array.isArray(v)) continue;
      out[k] = v
        .filter((b): b is VoiceBookmark => !!b && typeof b === "object" && typeof (b as VoiceBookmark).atSec === "number" && typeof (b as VoiceBookmark).id === "string")
        .map((b) => ({ ...b, label: String(b.label ?? "").slice(0, 80) }))
        .sort((a, b) => a.atSec - b.atSec)
        .slice(0, MAX_BOOKMARKS);
    }
    return out;
  } catch {
    return {};
  }
}

export function loadVoiceBookmarks(noteKey: string): VoiceBookmark[] {
  return loadStore()[noteKey] ?? [];
}

export function saveVoiceBookmarks(noteKey: string, list: VoiceBookmark[]): void {
  try {
    const store = loadStore();
    if (list.length) store[noteKey] = list.slice(0, MAX_BOOKMARKS);
    else delete store[noteKey];
    localStorage.setItem(LS_KEY, JSON.stringify(store));
  } catch {
    /* device storage unavailable */
  }
}
