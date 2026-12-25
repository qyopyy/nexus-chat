/**
 * Nexus Radio — pure, dependency-free helpers (1.93.0): the upload
 * validation gate and the sleep-timer math. Kept apart from radio.ts
 * (which owns the Supabase client, the audio element and the store)
 * so the accept rules can be unit-tested directly — the same split
 * the other upload surfaces use.
 */

/** Bucket file-size ceiling for a radio track (matches storage.buckets). */
export const RADIO_MAX_BYTES = 1024 * 1024 * 1024;

const RADIO_EXT = /\.(mp3|wav|flac|m4a|aac|ogg|opus|webm|mp4|m4b|aiff?|caf)$/i;

/** Phones often send M4A/MP4 as video/mp4 and WAV without a useful type — accept those. */
export function isRadioAudioFile(f: { name: string; type?: string | null }): boolean {
  const t = (f.type || "").toLowerCase().trim();
  if (t.startsWith("audio/")) return true;
  if (t === "video/mp4" || t === "video/quicktime" || t === "application/mp4" || t === "audio/mp4") return true;
  if (t === "application/octet-stream" || t === "binary/octet-stream" || !t) return RADIO_EXT.test(f.name) || !f.name.includes(".");
  return RADIO_EXT.test(f.name);
}

export type RadioFileCheck = { ok: true } | { ok: false; reason: string };

/**
 * The one validation gate every Radio upload passes through. Pure over
 * a File-shaped value so the picker, drag-and-drop and tests all judge
 * a file the same way. Big files ride the resumable (TUS) transport,
 * so the platform's per-request object cap never rejects a track that
 * passes this gate.
 */
export function validateRadioFile(f: { name: string; type?: string | null; size: number }): RadioFileCheck {
  if (!isRadioAudioFile(f)) return { ok: false, reason: "Pick an audio file (mp3, wav, m4a, mp4…)" };
  if (!(f.size > 0)) return { ok: false, reason: "That file is empty" };
  if (f.size > RADIO_MAX_BYTES) return { ok: false, reason: "Tracks can be up to 1 GB" };
  return { ok: true };
}

/** Sleep-timer deadline for `minutes` from `nowMs`; null for a non-positive choice. */
export function radioSleepDeadline(nowMs: number, minutes: number): number | null {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return nowMs + minutes * 60_000;
}

/** Whole seconds left until the deadline (0 when unset or passed). */
export function radioSleepRemaining(endMs: number | null, nowMs: number): number {
  if (endMs == null) return 0;
  return Math.max(0, Math.ceil((endMs - nowMs) / 1000));
}
