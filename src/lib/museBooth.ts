/** A sound for Nexus Booth has to be a file you already have. Links to streaming sites are refused. */

const BLOCKED = /youtube|youtu\.be|spotify|soundcloud|tiktok|musical\.ly/i;

export const CLIP_SECONDS = 15;
export const BOOTH_SPEEDS = [0.5, 0.75, 1, 1.5, 2] as const;
export type BoothSpeed = (typeof BOOTH_SPEEDS)[number];

export function ownSoundFile(name: string, type: string): { ok: true } | { ok: false; error: string } {
  const label = `${name} ${type}`;
  if (BLOCKED.test(label)) return { ok: false, error: "Use a sound file you own. Nexus does not pull audio from YouTube, Spotify, or TikTok." };
  if (type && !type.startsWith("audio/") && !/\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(name)) {
    return { ok: false, error: "Pick an audio file." };
  }
  if (!name.trim()) return { ok: false, error: "That file has no name." };
  return { ok: true };
}

export function clipCaption(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 80);
}

export const COUNTDOWN_SECONDS = 3;
export const TEXT_STYLES = ["classic", "slim", "poster"] as const;
export type TextStyle = (typeof TEXT_STYLES)[number];

/** Where playback starts inside a sound file you already have. */
export function soundOffset(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.min(90, Math.max(0, Math.floor(seconds)));
}

/** Up to three hashtags written in the caption. */
export function boothTags(caption: string): string[] {
  const found = caption.match(/#[a-z0-9_]{1,20}/gi) ?? [];
  const unique: string[] = [];
  for (const tag of found) {
    const clean = tag.toLowerCase();
    if (!unique.includes(clean)) unique.push(clean);
    if (unique.length === 3) break;
  }
  return unique;
}

export function nextHeart(current: number): number {
  if (!Number.isFinite(current) || current < 0) return 1;
  return Math.min(999, Math.floor(current) + 1);
}
