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
