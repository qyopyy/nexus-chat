/** A link the player is allowed to open. Only http(s), no embedded password. */

export function videoLink(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  return url.toString();
}

export function isDirectVideo(url: string): boolean {
  try {
    return /\.(mp4|webm|ogg|ogv|mov|m4v)$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

export const TV_CMDS = ["up", "down", "left", "right", "select", "menu", "play", "pause"] as const;
export type TvCmd = (typeof TV_CMDS)[number];

export function tvCmd(value: unknown): TvCmd | null {
  return TV_CMDS.includes(value as TvCmd) ? (value as TvCmd) : null;
}
