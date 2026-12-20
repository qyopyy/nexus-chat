/** Shared checks for YouTube, SoundCloud, and the branded Spotify listen view. */

export const SOUNDCLOUD_PROXY_MAX = 3_800_000;
export const ART_TRACK_MAX_BYTES = 48 * 1024 * 1024;
export const ART_TRACK_MAX_SECONDS = 8 * 60;

export type YtPrivacy = "private" | "unlisted" | "public";

export type OriginalsTab = "youtube" | "soundcloud" | "listen";

/** Which Originals tab a return URL should open. Explicit `tab` wins, then the provider that just connected. */
export function originalsTab(search: string): OriginalsTab {
  const q = new URLSearchParams(search.replace(/^\?/, ""));
  const tab = q.get("tab");
  if (tab === "youtube" || tab === "soundcloud" || tab === "listen") return tab;
  if (q.get("spotify") === "connected" || q.get("spotify") === "denied") return "listen";
  if (q.has("sc")) return "soundcloud";
  if (q.get("yt") === "linked") return "youtube";
  return "youtube";
}

/** Same-site return path only. Anything else stays on the fallback. */
export function safeNext(path: unknown, fallback: string) {
  if (typeof path !== "string") return fallback;
  if (!/^\/(?!\/)[A-Za-z0-9/_-]{0,80}$/.test(path)) return fallback;
  return path;
}

export function clipField(value: string, max: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

export function ytPrivacy(value: string): YtPrivacy {
  if (value === "public" || value === "unlisted") return value;
  return "private";
}

export type CopyrightRow = { type: "P" | "C"; text: string };

/** ℗ sound recording and © composition, in that order. */
export function copyrightLine(rows: CopyrightRow[]) {
  const parts: string[] = [];
  for (const kind of ["P", "C"] as const) {
    const row = rows.find((item) => item.type === kind);
    const text = row?.text.replace(/\s+/g, " ").trim() ?? "";
    if (!text) continue;
    parts.push(text.startsWith("℗") || text.startsWith("©") ? text : `${kind === "P" ? "℗" : "©"} ${text}`);
  }
  return parts.join(" · ");
}
