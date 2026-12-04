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

export function subvitoUrl(raw: string): URL | null {
  const valid = videoLink(raw);
  if (!valid) return null;
  const url = new URL(valid);
  if (!["subvito.eu", "www.subvito.eu", "spdl.subvito.eu"].includes(url.hostname) || url.port) return null;
  url.protocol = "https:";
  url.hash = "";
  return url;
}

/** Find the first video file published by the episode's HTML player. */
export function episodeSource(html: string, page: URL): string | null {
  for (const tag of html.match(/<(?:source|video)\b[^>]*>/gi) ?? []) {
    const src = tag.match(/\ssrc\s*=\s*(["'])(.*?)\1/i)?.[2];
    if (!src) continue;
    try {
      const file = subvitoUrl(new URL(src.replace(/&amp;/gi, "&"), page).href);
      if (file && isDirectVideo(file.href)) return file.href;
    } catch { /* Skip malformed sources. */ }
  }
  return null;
}
