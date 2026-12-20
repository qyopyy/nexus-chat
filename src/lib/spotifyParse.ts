// Nexus Map's Spotify: pure parsing helpers (no imports, so they can be unit-tested on their own).

export type SpTrack = { id: string; uri: string; name: string; artists: string; album: string; image: string | null; ms: number; explicit: boolean; playable: boolean };
export type SpPlaylist = { id: string; uri: string; name: string; image: string | null; total: number | null; owner: string; mine: boolean; collaborative: boolean };
export type SpDevice = { id: string; name: string; type: string; active: boolean; volume: number | null; restricted: boolean };
export type SpRepeat = "off" | "context" | "track";
export type SpState = { playing: boolean; progressMs: number; track: SpTrack | null; device: SpDevice | null; shuffle: boolean; repeat: SpRepeat; contextUri: string | null };

export type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const pickImage = (imgs: unknown, want = 120): string | null => {
  if (!Array.isArray(imgs) || imgs.length === 0) return null;
  const list = (imgs as { url?: string; width?: number | null }[]).filter((i) => i && typeof i.url === "string");
  if (!list.length) return null;
  // smallest image that is still at least `want` wide; else the largest
  const sized = list.filter((i) => typeof i.width === "number").sort((a, b) => (a.width as number) - (b.width as number));
  const hit = sized.find((i) => (i.width as number) >= want) ?? sized[sized.length - 1] ?? list[0];
  return hit.url ?? null;
};

export function parseTrack(raw: unknown): SpTrack | null {
  const t = raw as Raw | null;
  if (!t || typeof t !== "object" || t.type === "episode" || typeof t.uri !== "string" || !t.name) return null;
  return {
    id: String(t.id ?? t.uri),
    uri: t.uri,
    name: String(t.name),
    artists: Array.isArray(t.artists) ? t.artists.map((a: Raw) => a?.name).filter(Boolean).join(", ") : "",
    album: String(t.album?.name ?? ""),
    image: pickImage(t.album?.images),
    ms: Number(t.duration_ms) || 0,
    explicit: !!t.explicit,
    playable: t.is_playable !== false && !t.is_local,
  };
}

/** Playlist entries changed shape in 2026 (`track` → `item`); accept both. */
export function parseTrackEntries(page: unknown): { tracks: SpTrack[]; total: number; next: boolean } {
  const p = (page ?? {}) as Raw;
  const items: Raw[] = Array.isArray(p.items) ? p.items : [];
  const tracks: SpTrack[] = [];
  for (const it of items) {
    const t = parseTrack(it?.item ?? it?.track ?? (it?.uri ? it : null));
    if (t) tracks.push(t);
  }
  return { tracks, total: Number(p.total) || tracks.length, next: !!p.next };
}

export function parsePlaylist(raw: unknown, myId: string | null): SpPlaylist | null {
  const p = raw as Raw | null;
  if (!p || typeof p.id !== "string" || !p.name) return null;
  const owner = String(p.owner?.id ?? "");
  const total = p.items?.total ?? p.tracks?.total;
  return {
    id: p.id,
    uri: String(p.uri ?? `spotify:playlist:${p.id}`),
    name: String(p.name),
    image: pickImage(p.images),
    total: typeof total === "number" ? total : null,
    owner: String(p.owner?.display_name ?? owner),
    mine: !!myId && owner === myId,
    collaborative: !!p.collaborative,
  };
}

export function parseState(raw: unknown): SpState | null {
  const s = raw as Raw | null;
  if (!s || typeof s !== "object" || !s.device) return null;
  return {
    playing: !!s.is_playing,
    progressMs: Number(s.progress_ms) || 0,
    track: parseTrack(s.item),
    device: parseDevice(s.device),
    shuffle: !!s.shuffle_state,
    repeat: s.repeat_state === "track" || s.repeat_state === "context" ? s.repeat_state : "off",
    contextUri: typeof s.context?.uri === "string" ? s.context.uri : null,
  };
}
export function parseDevice(raw: unknown): SpDevice | null {
  const d = raw as Raw | null;
  if (!d || typeof d.id !== "string") return null;
  return { id: d.id, name: String(d.name ?? "Device"), type: String(d.type ?? "Computer"), active: !!d.is_active, volume: typeof d.volume_percent === "number" ? d.volume_percent : null, restricted: !!d.is_restricted };
}

export type SpFail = "scope" | "premium" | "nodevice" | "dev" | "auth" | "limit" | "other";
export class SpError extends Error {
  kind: SpFail;
  status: number;
  constructor(kind: SpFail, status: number, message: string) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}
/** What went wrong, in terms the panel can act on. */
export function classifyError(status: number, body: unknown): SpFail {
  const e = ((body as Raw | null)?.error ?? {}) as Raw;
  const msg = String(e.message ?? "").toLowerCase();
  const reason = String(e.reason ?? "").toUpperCase();
  if (status === 401) return "auth";
  if (status === 429) return "limit";
  if (reason === "PREMIUM_REQUIRED" || /premium/.test(msg)) return "premium";
  if (reason === "NO_ACTIVE_DEVICE" || (status === 404 && /device/.test(msg))) return "nodevice";
  if (/scope/.test(msg)) return "scope";
  if (status === 403 && /(user may not be registered|not registered|developer dashboard|allowlist|quota)/.test(msg)) return "dev";
  if (status === 403) return "scope";
  return "other";
}
export const failText: Record<SpFail, string> = {
  scope: "Reconnect Spotify to allow playback controls.",
  premium: "Spotify Premium is needed to control playback.",
  nodevice: "No active Spotify device. Open Spotify on a phone or computer, then pick it below.",
  dev: "This Spotify app is in development mode: add your account in the Spotify developer dashboard (User Management).",
  auth: "Spotify login expired. Reconnect Spotify.",
  limit: "Spotify is busy, try again in a moment.",
  other: "Spotify couldn't do that. Try again.",
};

export type SpRelease = { album: string; label: string; releaseDate: string; copyright: string };

function copyrightRows(raw: unknown): { type: "P" | "C"; text: string }[] {
  if (!Array.isArray(raw)) return [];
  const rows: { type: "P" | "C"; text: string }[] = [];
  for (const row of raw as Raw[]) {
    const type = row?.type === "P" || row?.type === "C" ? row.type : null;
    const text = typeof row?.text === "string" ? row.text.trim() : "";
    if (type && text) rows.push({ type, text });
  }
  return rows;
}

/** Album label, date, and the ℗ / © lines Spotify returns on the album. */
export function parseRelease(track: unknown, album?: unknown): SpRelease {
  const t = (track ?? {}) as Raw;
  const a = (album ?? t.album ?? {}) as Raw;
  const mark = (kind: "P" | "C", text: string) => (text.startsWith("℗") || text.startsWith("©") ? text : `${kind === "P" ? "℗" : "©"} ${text}`);
  const rows = copyrightRows(a.copyrights);
  const parts = (["P", "C"] as const)
    .map((kind) => rows.find((row) => row.type === kind))
    .filter((row): row is { type: "P" | "C"; text: string } => !!row)
    .map((row) => mark(row.type, row.text));
  return {
    album: String(a.name ?? ""),
    label: typeof a.label === "string" ? a.label : "",
    releaseDate: typeof a.release_date === "string" ? a.release_date : "",
    copyright: parts.join(" · "),
  };
}

export function fmtMs(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Progress between player polls. `readAt` is when `progress` was sampled. */
export function playedMs(progress: number, playing: boolean, readAt: number, now = Date.now()): number {
  const base = Math.max(0, Number.isFinite(progress) ? progress : 0);
  if (!playing) return base;
  const at = readAt > 0 ? readAt : now;
  return base + Math.max(0, now - at);
}

/** Playable tracks from the chosen song through the next 99. Spotify accepts at most 100 uris. */
export function queueFrom(tracks: { uri: string; playable: boolean }[], uri: string): string[] {
  const playable = tracks.filter((t) => t.playable && !!t.uri);
  const at = playable.findIndex((t) => t.uri === uri);
  const from = at >= 0 ? playable.slice(at) : playable;
  return from.slice(0, 100).map((t) => t.uri);
}

/** Shuffle a uri list in place-safe fashion. Custom uri playback ignores Spotify's shuffle flag. */
export function shuffleUris(uris: string[], random: () => number = Math.random): string[] {
  const next = uris.filter(Boolean).slice(0, 100);
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const swap = next[i];
    next[i] = next[j];
    next[j] = swap;
  }
  return next;
}

/**
 * Where a play command should go.
 * An active device is kept when `keepActive` is set. Otherwise the in-browser SDK wins,
 * then the active Spotify device, then the only open device. Several idle devices need a choice.
 */
export function pickPlaybackDevice(
  devices: { id: string; active?: boolean; restricted?: boolean }[],
  sdkId: string | null,
  keepActive = false,
): string | null {
  const open = devices.filter((d) => !!d.id && !d.restricted);
  const active = open.find((d) => d.active);
  if (keepActive && active) return active.id;
  if (sdkId) return sdkId;
  if (active) return active.id;
  if (open.length === 1) return open[0].id;
  return null;
}

/** Keep a player error on screen while nothing is playing. A live player state clears it. */
export function keepPlayerError<T extends string | null>(prev: { err: T; errText: string | null }, state: unknown): { err: T | null; errText: string | null } {
  if (state || !prev.err) return { err: null, errText: null };
  return { err: prev.err, errText: prev.errText };
}

/** A known free product cannot start playback. A missing product is left for the API to decide. */
export function playbackBlocked(product: string | null | undefined): boolean {
  const value = product?.trim().toLowerCase();
  return value === "free" || value === "open";
}

/** Playlist an "Add" button should write to: the chosen one when the user owns it, else the first they own. */
export function playlistAddTarget<T extends { id: string; mine: boolean }>(playlists: T[], selectedId: string | null): T | null {
  const owned = playlists.filter((p) => p.mine);
  if (selectedId) {
    const chosen = owned.find((p) => p.id === selectedId);
    if (chosen) return chosen;
  }
  return owned[0] ?? null;
}

export type SpLibraryTrack = {
  id: string;
  name: string;
  duration_ms: number;
  external_urls: { spotify: string };
  artists: { id: string; name: string }[];
  album: { name: string; images: { url: string }[] };
};

/** Saved and recent rows. Skips removed tracks and episodes, and accepts the 2026 `item` field. */
export function libraryTracks(page: unknown): SpLibraryTrack[] {
  const rawItems = Array.isArray(page)
    ? page
    : Array.isArray((page as Raw | null)?.items)
      ? ((page as Raw).items as unknown[])
      : [];
  const out: SpLibraryTrack[] = [];
  for (const row of rawItems) {
    const rec = row as Raw | null;
    const raw = rec && typeof rec === "object" && ("track" in rec || "item" in rec) ? (rec.track ?? rec.item) : row;
    const t = raw as Raw | null;
    if (!t || typeof t !== "object" || t.type === "episode" || typeof t.id !== "string" || !t.name) continue;
    const url = typeof t.external_urls?.spotify === "string" ? t.external_urls.spotify : `https://open.spotify.com/track/${t.id}`;
    const images = Array.isArray(t.album?.images)
      ? (t.album.images as Raw[]).filter((img) => typeof img?.url === "string").map((img) => ({ url: String(img.url) }))
      : [];
    out.push({
      id: t.id,
      name: String(t.name),
      duration_ms: Number(t.duration_ms) || 0,
      external_urls: { spotify: url },
      artists: Array.isArray(t.artists)
        ? (t.artists as Raw[]).filter((a) => a?.name).map((a) => ({ id: String(a.id ?? ""), name: String(a.name) }))
        : [],
      album: { name: String(t.album?.name ?? ""), images },
    });
  }
  return out;
}

/** Body for PUT /me/player/play: a context (playlist/album) from a track, or a list of track uris. */
export function playBody(o: { context?: string; uris?: string[]; offsetUri?: string }): Record<string, unknown> {
  if (o.context) return { context_uri: o.context, ...(o.offsetUri ? { offset: { uri: o.offsetUri } } : {}) };
  const uris = (o.uris ?? []).slice(0, 100);
  const body: Record<string, unknown> = { uris };
  if (o.offsetUri && uris.includes(o.offsetUri)) body.offset = { uri: o.offsetUri };
  return body;
}

