// Nexus Map's Spotify: browse your playlists and songs, and control playback on your Spotify devices (Premium).
// The thin network layer on top of spotifyParse.ts, using the user's Nexus-linked Spotify login.
import { dropSpotifyToken, spotifyToken } from "./spotifyUser";
import { classifyError, failText, parsePlaylist, parseRelease, parseDevice, parseState, parseTrack, parseTrackEntries, playBody, SpError, type Raw, type SpDevice, type SpPlaylist, type SpRelease, type SpRepeat } from "./spotifyParse";

export * from "./spotifyParse";

// ---- network
async function call<T>(method: string, path: string, body?: unknown): Promise<T | null> {
  const tk = await spotifyToken();
  if (!tk) throw new SpError("auth", 401, failText.auth);
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${tk}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204 || res.status === 202) return null;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* empty or not json */
  }
  if (!res.ok) {
    if (res.status === 401) dropSpotifyToken();
    const kind = classifyError(res.status, json);
    throw new SpError(kind, res.status, failText[kind]);
  }
  return json as T;
}

export const spMe = () => call<{ id: string; product?: string; display_name?: string }>("GET", "/me");
export async function spPlaylists(myId: string | null, offset = 0) {
  const j = await call<Raw>("GET", `/me/playlists?limit=50&offset=${offset}`);
  const items = (Array.isArray(j?.items) ? j!.items : []).map((p: unknown) => parsePlaylist(p, myId)).filter((x: SpPlaylist | null): x is SpPlaylist => !!x);
  return { items, total: Number(j?.total) || items.length, next: !!j?.next };
}
export async function spLiked(offset = 0) {
  return parseTrackEntries(await call<Raw>("GET", `/me/tracks?limit=50&offset=${offset}`));
}
export async function spSearchTracks(q: string, offset = 0) {
  const query = q.trim().slice(0, 80);
  if (query.length < 2) return { tracks: [], total: 0, next: false };
  const j = await call<Raw>("GET", `/search?type=track&limit=20&offset=${offset}&q=${encodeURIComponent(query)}`);
  const page = j?.tracks as Raw | undefined;
  const tracks = (Array.isArray(page?.items) ? page.items : []).map(parseTrack).filter((t): t is NonNullable<ReturnType<typeof parseTrack>> => !!t);
  return { tracks, total: Number(page?.total) || tracks.length, next: !!page?.next };
}
export async function spRecent() {
  return parseTrackEntries(await call<Raw>("GET", "/me/player/recently-played?limit=20"));
}
export async function spTop(offset = 0) {
  const j = await call<Raw>("GET", `/me/top/tracks?limit=20&offset=${offset}&time_range=medium_term`);
  const tracks = (Array.isArray(j?.items) ? j.items : []).map(parseTrack).filter((t): t is NonNullable<ReturnType<typeof parseTrack>> => !!t);
  return { tracks, total: Number(j?.total) || tracks.length, next: !!j?.next };
}
export async function spPlaylistTracks(id: string, offset = 0) {
  const qs = `?limit=50&offset=${offset}&additional_types=track`;
  try {
    return parseTrackEntries(await call<Raw>("GET", `/playlists/${encodeURIComponent(id)}/items${qs}`));
  } catch (e) {
    // older API path, still served for some apps
    if (e instanceof SpError && (e.status === 404 || e.status === 400)) return parseTrackEntries(await call<Raw>("GET", `/playlists/${encodeURIComponent(id)}/tracks${qs}`));
    throw e;
  }
}
export async function spState() {
  return parseState(await call<Raw>("GET", "/me/player?additional_types=track"));
}
export async function spDevices(): Promise<SpDevice[]> {
  const j = await call<Raw>("GET", "/me/player/devices");
  return (Array.isArray(j?.devices) ? j!.devices : []).map(parseDevice).filter((d: SpDevice | null): d is SpDevice => !!d);
}
export const spPlay = (o: { context?: string; uris?: string[]; offsetUri?: string; deviceId?: string } = {}) =>
  call<null>("PUT", `/me/player/play${o.deviceId ? `?device_id=${encodeURIComponent(o.deviceId)}` : ""}`, o.context || o.uris ? playBody(o) : undefined);
export const spPause = () => call<null>("PUT", "/me/player/pause");
export const spNext = () => call<null>("POST", "/me/player/next");
export const spPrev = () => call<null>("POST", "/me/player/previous");
export const spSeek = (ms: number) => call<null>("PUT", `/me/player/seek?position_ms=${Math.max(0, Math.round(ms))}`);
export const spVolume = (pct: number) => call<null>("PUT", `/me/player/volume?volume_percent=${Math.max(0, Math.min(100, Math.round(pct)))}`);
export const spShuffle = (on: boolean, deviceId?: string) =>
  call<null>("PUT", `/me/player/shuffle?state=${on}${deviceId ? `&device_id=${encodeURIComponent(deviceId)}` : ""}`);
export const spRepeat = (state: SpRepeat) => call<null>("PUT", `/me/player/repeat?state=${state}`);
export async function spTrackRelease(id: string): Promise<{ track: NonNullable<ReturnType<typeof parseTrack>>; release: SpRelease } | null> {
  const track = await call<Raw>("GET", `/tracks/${encodeURIComponent(id)}`);
  const parsed = parseTrack(track);
  if (!parsed) return null;
  const albumId = typeof track?.album?.id === "string" ? track.album.id : "";
  let album: Raw | null = null;
  if (albumId) {
    try {
      album = await call<Raw>("GET", `/albums/${encodeURIComponent(albumId)}`);
    } catch {
      album = null;
    }
  }
  return { track: parsed, release: parseRelease(track, album) };
}

export async function spCreatePlaylist(name: string) {
  const title = name.trim().slice(0, 100);
  if (!title) throw new SpError("other", 400, "Name the playlist first.");
  const me = await spMe();
  if (!me?.id) throw new SpError("auth", 401, failText.auth);
  const created = await call<Raw>("POST", `/users/${encodeURIComponent(me.id)}/playlists`, { name: title, public: false, description: "Made in Nexus Listen" });
  const playlist = parsePlaylist(created, me.id);
  if (!playlist) throw new SpError("other", 500, "Spotify didn't return the new playlist.");
  return playlist;
}

export async function spAddToPlaylist(id: string, uri: string) {
  try {
    await call<null>("POST", `/playlists/${encodeURIComponent(id)}/items`, { uris: [uri] });
  } catch (e) {
    if (e instanceof SpError && (e.status === 404 || e.status === 400)) {
      await call<null>("POST", `/playlists/${encodeURIComponent(id)}/tracks`, { uris: [uri] });
      return;
    }
    throw e;
  }
}

export const spQueue = (uri: string) => call<null>("POST", `/me/player/queue?uri=${encodeURIComponent(uri)}`);
export const spTransfer = (deviceId: string, play = true) => call<null>("PUT", "/me/player", { device_ids: [deviceId], play });

// ---- Web Playback SDK (browsers that support it: desktop Chrome / Edge / Safari). Phones control the Spotify app instead.
type SdkPlayer = { connect: () => Promise<boolean>; disconnect: () => void; addListener: (ev: string, fn: (a: any) => void) => void; activateElement?: () => Promise<void> }; // eslint-disable-line @typescript-eslint/no-explicit-any
let sdkP: Promise<string | null> | null = null;
let sdkPlayer: SdkPlayer | null = null;

export function sdkSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const mobile = /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  return !mobile && "requestMediaKeySystemAccess" in navigator;
}

/** Starts a Spotify device in this browser; resolves with its device id (or null if it can't). */
export function startSdk(name = "Nexus Map"): Promise<string | null> {
  if (sdkP) return sdkP;
  sdkP = new Promise<string | null>((resolve) => {
    if (!sdkSupported()) return resolve(null);
    const w = window as unknown as { Spotify?: { Player: new (o: Record<string, unknown>) => SdkPlayer }; onSpotifyWebPlaybackSDKReady?: () => void };
    const boot = () => {
      try {
        const player = new w.Spotify!.Player({ name, getOAuthToken: (cb: (t: string) => void) => void spotifyToken().then((t) => t && cb(t)), volume: 0.8 });
        sdkPlayer = player;
        player.addListener("ready", (e: { device_id: string }) => resolve(e.device_id));
        player.addListener("not_ready", () => undefined);
        for (const ev of ["initialization_error", "authentication_error", "account_error"]) player.addListener(ev, () => resolve(null));
        void player.connect().then((ok) => !ok && resolve(null));
        window.setTimeout(() => resolve(null), 12_000);
      } catch {
        resolve(null);
      }
    };
    if (w.Spotify) return boot();
    w.onSpotifyWebPlaybackSDKReady = boot;
    const s = document.createElement("script");
    s.src = "https://sdk.scdn.co/spotify-player.js";
    s.async = true;
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  }).then((id) => {
    if (!id) sdkP = null; // allow a retry later
    return id;
  });
  return sdkP;
}
export function stopSdk() {
  try {
    sdkPlayer?.disconnect();
  } catch {
    /* ignore */
  }
  sdkPlayer = null;
  sdkP = null;
}
