"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, History, Info, ListMusic, ListPlus, Loader2, MonitorSmartphone, Pause, Play, Repeat, Repeat1, Search, Shuffle, SkipBack, SkipForward, X } from "lucide-react";
import { connectSpotify, refreshLink, useSpotifyUser } from "@/lib/spotifyUser";
import {
  failText, fmtMs, pickPlaybackDevice, playbackBlocked, playedMs, playlistAddTarget, queueFrom, sdkSupported, shuffleUris, spAddToPlaylist, spCreatePlaylist, spDevices, spLiked, spMe, spNext, spPause, spPlay, spPlaylistTracks, spPlaylists, spPrev, spQueue, spRecent, spRepeat, spSearchTracks, spSeek, spShuffle, spTop, spTrackRelease, spTransfer, spVolume, startSdk, SpError,
  type SpDevice, type SpFail, type SpPlaylist, type SpRelease, type SpTrack,
} from "@/lib/spotifyPlayer";
import { cn } from "@/lib/utils";
import { act, useNow, useSpotifyNow } from "./spotifyNow";

type View = { kind: "home" } | { kind: "playlist"; pl: SpPlaylist } | { kind: "liked" } | { kind: "recent" } | { kind: "top" } | { kind: "search"; q: string };
const GREEN = "#1db954";

function Art({ src, size = 48, round }: { src: string | null; size?: number; round?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" width={size} height={size} className={cn("shrink-0 object-cover", round ? "rounded-full" : "rounded-lg")} style={{ width: size, height: size }} loading="lazy" /> : <span className={cn("grid shrink-0 place-items-center bg-[var(--m-card)]", round ? "rounded-full" : "rounded-lg")} style={{ width: size, height: size }}><ListMusic className="size-5 opacity-60" /></span>;
}

/** Spotify inside Nexus Map, and the same player on Nexus Listen. */
export default function SpotifyPanel({ signedIn, onNeedSignIn, onClose, suggestSdk = true, embedded = false, closable = true, mode = "player", returnTo = "/map", deviceName = "Nexus Map" }: { signedIn: boolean; onNeedSignIn: () => void; onClose: () => void; suggestSdk?: boolean; embedded?: boolean; closable?: boolean; mode?: "player" | "listen"; returnTo?: string; deviceName?: string }) {
  const connected = useSpotifyUser((s) => s.connected);
  const loaded = useSpotifyUser((s) => s.loaded);
  const meInfo = useSpotifyUser((s) => s.me);
  const { state, err, errText } = useSpotifyNow(true, connected);
  const readAt = useNow((s) => s.at);
  const [view, setView] = useState<View>({ kind: "home" });
  const [myId, setMyId] = useState<string | null>(null);
  const [product, setProduct] = useState<string | null>(meInfo?.product ?? null);
  const [lists, setLists] = useState<{ items: SpPlaylist[]; total: number; more: boolean } | null>(null);
  const [tracks, setTracks] = useState<{ items: SpTrack[]; total: number; more: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<SpFail | null>(null);
  const [devices, setDevices] = useState<SpDevice[] | null>(null);
  const [webId, setWebId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [query, setQuery] = useState("");
  const [volume, setVolume] = useState(80);
  const [detail, setDetail] = useState<{ id: string; track: SpTrack; release: SpRelease } | null>(null);
  const [pin, setPin] = useState<string | null>(null);
  const [addTo, setAddTo] = useState<string | null>(null);
  const [playlistName, setPlaylistName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);
  const listen = mode === "listen";

  useEffect(() => {
    if (signedIn) void refreshLink();
  }, [signedIn]);

  const fail = (e: unknown) => setFailed(e instanceof SpError ? e.kind : "other");

  // who am I (needed to tell which playlists are mine) + first page of playlists
  useEffect(() => {
    if (!connected) return;
    let dead = false;
    void (async () => {
      try {
        const m = await spMe();
        if (dead) return;
        setMyId(m?.id ?? null);
        setProduct(m?.product ?? null);
        const p = await spPlaylists(m?.id ?? null, 0);
        if (!dead) setLists({ items: p.items, total: p.total, more: p.next });
      } catch (e) {
        if (!dead) fail(e);
      }
    })();
    return () => {
      dead = true;
    };
  }, [connected]);

  // the browser player (desktop only): "Nexus Map" appears as a Spotify device
  useEffect(() => {
    if (!connected || !suggestSdk || !sdkSupported()) return;
    let dead = false;
    void startSdk(deviceName).then((id) => !dead && setWebId(id));
    return () => {
      dead = true;
    };
  }, [connected, suggestSdk, deviceName]);

  useEffect(() => {
    if (!listen || !lists) return;
    setAddTo((cur) => playlistAddTarget(lists.items, cur)?.id ?? null);
  }, [listen, lists]);

  const detailId = listen ? pin ?? state?.track?.id ?? null : null;
  useEffect(() => {
    if (!detailId) return;
    let dead = false;
    void spTrackRelease(detailId)
      .then((row) => {
        if (!dead && row) setDetail({ id: detailId, track: row.track, release: row.release });
      })
      .catch((e) => {
        if (!dead) fail(e);
      });
    return () => {
      dead = true;
    };
  }, [detailId]);

  // smooth progress bar between polls
  useEffect(() => {
    if (!state?.playing) return;
    const t = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [state?.playing]);
  const progress = state?.track ? Math.min(state.track.ms, playedMs(state.progressMs, state.playing, readAt)) : 0;
  useEffect(() => {
    if (typeof state?.device?.volume === "number") setVolume(state.device.volume);
  }, [state?.device?.volume]);
  void tick;

  const openView = useCallback(
    async (v: View) => {
      setView(v);
      setTracks(null);
      setFailed(null);
      scroller.current?.scrollTo({ top: 0 });
      if (v.kind === "home") return;
      setLoading(true);
      try {
        const r = v.kind === "liked" ? await spLiked(0) : v.kind === "recent" ? await spRecent() : v.kind === "top" ? await spTop(0) : v.kind === "search" ? await spSearchTracks(v.q, 0) : await spPlaylistTracks(v.pl.id, 0);
        setTracks({ items: r.tracks, total: r.total, more: r.next });
      } catch (e) {
        if (e instanceof SpError && e.status === 403 && v.kind === "playlist") setTracks({ items: [], total: v.pl.total ?? 0, more: false }), setFailed("other");
        else fail(e);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const more = useCallback(async () => {
    if (loadingRef.current) return;
    if (view.kind === "home") {
      if (!lists?.more) return;
      loadingRef.current = true;
      try {
        const p = await spPlaylists(myId, lists.items.length);
        setLists({ items: [...lists.items, ...p.items], total: p.total, more: p.next });
      } catch (e) {
        fail(e);
      } finally {
        loadingRef.current = false;
      }
      return;
    }
    if (!tracks?.more) return;
    loadingRef.current = true;
    try {
      const r = view.kind === "liked" ? await spLiked(tracks.items.length) : view.kind === "top" ? await spTop(tracks.items.length) : view.kind === "search" ? await spSearchTracks(view.q, tracks.items.length) : view.kind === "playlist" ? await spPlaylistTracks(view.pl.id, tracks.items.length) : { tracks: [], total: tracks.total, next: false };
      setTracks({ items: [...tracks.items, ...r.tracks], total: r.total, more: r.next });
    } catch (e) {
      fail(e);
    } finally {
      loadingRef.current = false;
    }
  }, [view, lists, tracks, myId]);

  const onScroll = () => {
    const s = scroller.current;
    if (s && s.scrollTop + s.clientHeight > s.scrollHeight - 400) void more();
  };

  const resolveDevice = async () => {
    if (state?.device) return undefined;
    let sdk = webId;
    if (!sdk && suggestSdk && sdkSupported()) {
      sdk = await startSdk(deviceName);
      if (sdk) setWebId(sdk);
    }
    if (sdk) return sdk;
    const list = await spDevices();
    const found = pickPlaybackDevice(list, null);
    if (!found) {
      setDevices(list);
      throw new SpError("nodevice", 404, failText.nodevice);
    }
    return found;
  };
  const play = (o: Parameters<typeof spPlay>[0] = {}) => {
    if (!o.context && o.uris && o.uris.length === 0) return;
    return act(async () => {
      const deviceId = o.deviceId !== undefined ? o.deviceId : await resolveDevice();
      await spPlay({ ...o, deviceId });
    });
  };
  const playTrack = (t: SpTrack) => {
    if (!t.playable) return;
    if (listen) setPin(null);
    if (view.kind === "playlist") void play({ context: view.pl.uri, offsetUri: t.uri });
    else void play({ uris: queueFrom(tracks?.items ?? [], t.uri), offsetUri: t.uri });
  };
  const addTrack = (t: SpTrack) => {
    const target = playlistAddTarget(lists?.items ?? [], addTo);
    if (!target) {
      setNote("Create a private playlist first.");
      return;
    }
    void spAddToPlaylist(target.id, t.uri)
      .then(() => setNote(`Added to ${target.name}`))
      .catch(fail);
  };

  const showErr = failed ?? err;
  const reconnect = showErr === "scope" || showErr === "auth";

  return (
    <div
      className={embedded ? "relative flex h-full min-h-0 flex-col overflow-hidden rounded-3xl bg-[#0c1220] text-white ring-1 ring-white/10" : "absolute inset-0 z-[780] flex flex-col justify-end bg-black/55 backdrop-blur-[2px]"}
      style={embedded ? { ["--m-sheet" as string]: "#0c1220", ["--m-txt" as string]: "#fff", ["--m-card" as string]: "rgba(255,255,255,.08)", ["--m-faint" as string]: "rgba(255,255,255,.55)", ["--m-accent" as string]: "#1db954", ["--m-on-accent" as string]: "#000" } : undefined}
      onClick={embedded ? undefined : onClose}
    >
      <div className={embedded ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--m-sheet)] text-[var(--m-txt)]" : "flex h-[88%] flex-col overflow-hidden rounded-t-[28px] bg-[var(--m-sheet)] text-[var(--m-txt)] shadow-2xl ring-1 ring-white/10 backdrop-blur-2xl"} onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center gap-3 px-5 pt-4 pb-3">
          {view.kind !== "home" ? (
            <button type="button" aria-label="Back" onClick={() => void openView({ kind: "home" })} className="grid size-9 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
              <ChevronLeft className="size-5" />
            </button>
          ) : (
            <span className="grid size-9 place-items-center rounded-full" style={{ background: GREEN }}>
              <svg viewBox="0 0 24 24" className="size-5" fill="#000"><path d="M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22Zm5 15.9a.7.7 0 0 1-1 .25c-2.6-1.6-5.9-1.9-9.7-1a.7.7 0 1 1-.3-1.35c4.2-.95 7.8-.55 10.7 1.2.35.2.45.65.3.9Zm1.35-3a.9.9 0 0 1-1.25.3c-3-1.85-7.5-2.4-11-1.3a.9.9 0 1 1-.5-1.7c4-1.2 9-.6 12.4 1.5.4.25.5.8.35 1.2Zm.1-3.1C15 7.75 9.2 7.55 5.9 8.55a1.1 1.1 0 0 1-.65-2.1c3.8-1.15 10.2-.9 14.2 1.5a1.1 1.1 0 1 1-1.1 1.9Z" /></svg>
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg leading-tight font-bold">{view.kind === "playlist" ? view.pl.name : view.kind === "liked" ? "Liked Songs" : view.kind === "recent" ? "Recently played" : view.kind === "top" ? "Top tracks" : view.kind === "search" ? "Search" : listen ? "Nexus Listen" : "Spotify"}</h2>
            <p className="truncate text-xs text-[var(--m-faint)]">
              {view.kind === "home"
                ? connected
                  ? `${meInfo?.name ?? "Connected"}${product ? ` · ${product === "premium" ? "Premium" : playbackBlocked(product) ? "Premium needed to play" : product}` : ""}`
                  : listen
                    ? "Search, playlists, and copyright lines"
                    : "Music while you drive"
                : tracks
                  ? `${tracks.total} songs`
                  : ""}
            </p>
          </div>
          {closable && (
            <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-[var(--m-card)] active:scale-95">
              <X className="size-4" />
            </button>
          )}
        </div>

        {!signedIn ? (
          <Center title="Sign in to Nexus first" body="Spotify is linked to your Nexus account, so your playlists follow you to every Nexus app." action="Sign in" onAction={onNeedSignIn} />
        ) : !loaded ? (
          <div className="grid flex-1 place-items-center"><Loader2 className="size-6 animate-spin opacity-60" /></div>
        ) : !connected ? (
          <Center title="Connect Spotify" body="Log in with your Spotify account. Liked songs and playlists open here. Premium can play in this browser; otherwise Nexus controls the Spotify app you already have open." action="Log in with Spotify" accent={GREEN} onAction={() => void connectSpotify(returnTo).catch(() => setFailed("other"))} />
        ) : (
          <>
            {showErr && (
              <div className="mx-4 mb-2 flex items-center gap-3 rounded-2xl bg-[var(--m-card)] px-4 py-3 text-sm">
                <span className="flex-1">{(failed ? failText[failed] : errText) || failText[showErr]}</span>
                {reconnect && (
                  <button type="button" onClick={() => void connectSpotify(returnTo)} className="rounded-full px-3 py-1.5 text-xs font-bold text-black" style={{ background: GREEN }}>
                    Reconnect
                  </button>
                )}
                {showErr === "nodevice" && (
                  <button type="button" onClick={() => void spDevices().then(setDevices).catch(fail)} className="rounded-full bg-[var(--m-accent)] px-3 py-1.5 text-xs font-bold text-[var(--m-on-accent)]">
                    Pick device
                  </button>
                )}
              </div>
            )}
            <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
              {view.kind === "home" ? (
                <>
                  {listen && (
                    <div className="mb-3 grid gap-2">
                      <label className="block text-xs font-semibold text-[var(--m-faint)]">
                        Add songs to
                        <select value={addTo ?? ""} onChange={(e) => setAddTo(e.target.value || null)} className="mt-1 w-full rounded-xl bg-[var(--m-card)] px-3 py-2 text-sm text-[var(--m-txt)]">
                          <option value="">A playlist you own</option>
                          {lists?.items.filter((p) => p.mine).map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </label>
                      <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const name = playlistName.trim();
                          if (!name) return;
                          void spCreatePlaylist(name)
                            .then((pl) => {
                              const owned = { ...pl, mine: true };
                              setLists((cur) => (cur ? { items: [owned, ...cur.items.filter((item) => item.id !== owned.id)], total: cur.total + 1, more: cur.more } : { items: [owned], total: 1, more: false }));
                              setAddTo(owned.id);
                              setPlaylistName("");
                              setNote(`Playlist “${pl.name}” created`);
                            })
                            .catch(fail);
                        }}
                      >
                        <input value={playlistName} onChange={(e) => setPlaylistName(e.target.value)} placeholder="New private playlist" maxLength={100} className="min-w-0 flex-1 rounded-full bg-[var(--m-card)] px-3 py-2 text-sm outline-none" />
                        <button type="submit" className="rounded-full px-3 text-xs font-bold text-black" style={{ background: GREEN }}>Create</button>
                      </form>
                      {note && <p className="text-xs text-[var(--m-faint)]">{note}</p>}
                    </div>
                  )}
                  <form className="mb-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); const q = query.trim(); if (q.length < 2) return; void openView({ kind: "search", q }); }}>
                    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-[var(--m-card)] px-3">
                      <Search className="size-4 shrink-0 opacity-60" />
                      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tracks" className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none" />
                    </label>
                    <button type="submit" className="rounded-full px-3 text-xs font-bold text-black" style={{ background: GREEN }}>Search</button>
                  </form>
                  <button type="button" onClick={() => void openView({ kind: "liked" })} className="mb-1 flex w-full items-center gap-3 rounded-2xl p-2 text-left active:bg-[var(--m-card)]">
                    <span className="grid size-12 place-items-center rounded-lg text-xl" style={{ background: "linear-gradient(135deg,#4500ff,#9f8cff)" }}>♥</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">Liked Songs</span><span className="block text-xs text-[var(--m-faint)]">Your saved songs</span></span>
                  </button>
                  <button type="button" onClick={() => void openView({ kind: "recent" })} className="mb-1 flex w-full items-center gap-3 rounded-2xl p-2 text-left active:bg-[var(--m-card)]">
                    <span className="grid size-12 place-items-center rounded-lg bg-[var(--m-card)]"><History className="size-5" /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">Recently played</span><span className="block text-xs text-[var(--m-faint)]">The last songs on this account</span></span>
                  </button>
                  <button type="button" onClick={() => void openView({ kind: "top" })} className="mb-1 flex w-full items-center gap-3 rounded-2xl p-2 text-left active:bg-[var(--m-card)]">
                    <span className="grid size-12 place-items-center rounded-lg text-xl" style={{ background: "linear-gradient(135deg,#1db954,#0b3d22)" }}>★</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">Top tracks</span><span className="block text-xs text-[var(--m-faint)]">What you play most</span></span>
                  </button>
                  {!lists ? (
                    <div className="grid place-items-center py-10"><Loader2 className="size-5 animate-spin opacity-60" /></div>
                  ) : lists.items.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[var(--m-faint)]">No playlists found on this Spotify account.</p>
                  ) : (
                    lists.items.map((p) => (
                      <button key={p.id} type="button" onClick={() => void openView({ kind: "playlist", pl: p })} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left active:bg-[var(--m-card)]">
                        <Art src={p.image} size={48} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{p.name}</span>
                          <span className="block truncate text-xs text-[var(--m-faint)]">{p.total != null ? `${p.total} songs · ` : ""}{p.mine ? "by you" : p.owner}</span>
                        </span>
                      </button>
                    ))
                  )}
                  {lists?.more && <p className="py-4 text-center text-xs text-[var(--m-faint)]">Loading more…</p>}
                </>
              ) : (
                <>
                  <div className="mb-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (view.kind === "playlist") {
                          void play({ context: view.pl.uri });
                          return;
                        }
                        const first = (tracks?.items ?? []).find((t) => t.playable);
                        if (!first) return;
                        void play({ uris: queueFrom(tracks?.items ?? [], first.uri), offsetUri: first.uri });
                      }}
                      className="flex flex-1 items-center justify-center gap-2 rounded-full py-2.5 text-sm font-bold text-black active:scale-[.98]"
                      style={{ background: GREEN }}
                    >
                      <Play className="size-4" fill="currentColor" /> Play
                    </button>
                    <button
                      type="button"
                      aria-label="Shuffle"
                      onClick={() =>
                        void act(async () => {
                          const deviceId = await resolveDevice();
                          if (view.kind === "playlist") {
                            await spShuffle(true, deviceId);
                            await spPlay({ context: view.pl.uri, deviceId });
                            return;
                          }
                          const uris = shuffleUris((tracks?.items ?? []).filter((t) => t.playable).map((t) => t.uri));
                          if (uris.length) await spPlay({ uris, deviceId });
                        })
                      }
                      className="grid size-11 place-items-center rounded-full bg-[var(--m-card)] active:scale-95"
                    >
                      <Shuffle className="size-4" />
                    </button>
                  </div>
                  {loading && !tracks ? (
                    <div className="grid place-items-center py-10"><Loader2 className="size-5 animate-spin opacity-60" /></div>
                  ) : tracks && tracks.items.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[var(--m-faint)]">
                      {view.kind === "playlist" && !view.pl.mine && !view.pl.collaborative ? "Spotify only lets Nexus list the songs of playlists you own or share with others. You can still press Play." : "Nothing to show here."}
                    </p>
                  ) : (
                    tracks?.items.map((t, i) => {
                      const now = state?.track?.uri === t.uri;
                      return (
                        <div key={`${t.id}-${i}`} className={cn("flex w-full items-center gap-2 rounded-2xl p-2", !t.playable && "opacity-40")}>
                          <button type="button" disabled={!t.playable} onClick={() => playTrack(t)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                            <Art src={t.image} size={44} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold" style={now ? { color: GREEN } : undefined}>{t.name}</span>
                              <span className="block truncate text-xs text-[var(--m-faint)]">{t.explicit && <b className="mr-1 rounded bg-[var(--m-card)] px-1 text-[10px]">E</b>}{t.artists}</span>
                            </span>
                            <span className="text-xs text-[var(--m-faint)] tabular-nums">{fmtMs(t.ms)}</span>
                          </button>
                          {listen && (
                            <>
                              <button type="button" aria-label={`Copyright for ${t.name}`} onClick={() => setPin(t.id)} className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--m-card)]"><Info className="size-4" /></button>
                              <button type="button" onClick={() => addTrack(t)} className="shrink-0 rounded-full bg-[var(--m-card)] px-2 py-1 text-[11px] font-bold">Add</button>
                            </>
                          )}
                          <button type="button" aria-label={`Queue ${t.name}`} onClick={() => void act(() => spQueue(t.uri))} className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--m-card)]"><ListPlus className="size-4" /></button>
                        </div>
                      );
                    })
                  )}
                  {tracks?.more && <p className="py-4 text-center text-xs text-[var(--m-faint)]">Loading more…</p>}
                </>
              )}
              <div className="h-4" />
            </div>

            {devices && (
              <div className="mx-4 mb-2 rounded-2xl bg-[var(--m-card)] p-2">
                <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold text-[var(--m-faint)]">
                  <span>Play on</span>
                  <button type="button" onClick={() => setDevices(null)} className="px-1">Close</button>
                </div>
                {webId && <DeviceRow d={{ id: webId, name: `This browser (${deviceName})`, type: "Computer", active: false, volume: null, restricted: false }} onPick={(id) => void act(() => spTransfer(id)).then(() => setDevices(null))} />}
                {devices.filter((d) => d.id !== webId).map((d) => <DeviceRow key={d.id} d={d} onPick={(id) => void act(() => spTransfer(id)).then(() => setDevices(null))} />)}
                {devices.length === 0 && !webId && <p className="px-2 py-2 text-xs text-[var(--m-faint)]">No devices found. Open the Spotify app, play anything for a second, then try again.</p>}
                <a href="spotify:" className="mt-1 block rounded-xl px-2 py-2 text-center text-xs font-semibold text-[var(--m-accent)]">Open the Spotify app</a>
              </div>
            )}

            {listen && note && view.kind !== "home" && <p className="mx-4 mb-2 text-xs text-[var(--m-faint)]">{note}</p>}
            {listen && detail && (
              <div className="mx-4 mb-2 rounded-2xl bg-[var(--m-card)] px-3 py-3">
                <div className="flex items-start gap-3">
                  <Art src={detail.track.image} size={56} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold">{detail.track.name}</div>
                    <div className="truncate text-xs text-[var(--m-faint)]">{detail.track.artists}{detail.release.album ? ` · ${detail.release.album}` : ""}</div>
                    <div className="mt-1 text-xs text-[var(--m-faint)]">
                      {fmtMs(detail.track.ms)}
                      {detail.track.explicit ? " · Explicit" : ""}
                      {detail.release.label ? ` · ${detail.release.label}` : ""}
                      {detail.release.releaseDate ? ` · ${detail.release.releaseDate}` : ""}
                    </div>
                    <div className="mt-1 text-sm font-semibold">{detail.release.copyright || "Spotify didn't return a copyright line for this recording."}</div>
                  </div>
                  {pin && (
                    <button type="button" onClick={() => setPin(null)} className="shrink-0 text-xs font-bold text-[var(--m-accent)]">Follow playback</button>
                  )}
                </div>
              </div>
            )}

            <div className="shrink-0 border-t border-white/10 bg-[var(--m-sheet)] px-4 pt-3" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
              {state?.track ? (
                <>
                  <div className="flex items-center gap-3">
                    <Art src={state.track.image} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{state.track.name}</div>
                      <div className="truncate text-xs text-[var(--m-faint)]">{state.track.artists}</div>
                    </div>
                    <button type="button" aria-label="Previous" onClick={() => void act(spPrev)} className="grid size-10 place-items-center rounded-full active:scale-90"><SkipBack className="size-5" fill="currentColor" /></button>
                    <button type="button" aria-label={state.playing ? "Pause" : "Play"} onClick={() => void (state.playing ? act(spPause) : play({}))} className="grid size-11 place-items-center rounded-full text-black active:scale-90" style={{ background: GREEN }}>
                      {state.playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="size-5" fill="currentColor" />}
                    </button>
                    <button type="button" aria-label="Next" onClick={() => void act(spNext)} className="grid size-10 place-items-center rounded-full active:scale-90"><SkipForward className="size-5" fill="currentColor" /></button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <button type="button" aria-label={state.shuffle ? "Shuffle on" : "Shuffle off"} onClick={() => void act(() => spShuffle(!state.shuffle))} className="grid size-8 place-items-center rounded-full bg-[var(--m-card)]" style={state.shuffle ? { color: GREEN } : undefined}><Shuffle className="size-4" /></button>
                    <button type="button" aria-label={`Repeat ${state.repeat}`} onClick={() => void act(() => spRepeat(state.repeat === "off" ? "context" : state.repeat === "context" ? "track" : "off"))} className="grid size-8 place-items-center rounded-full bg-[var(--m-card)]" style={state.repeat !== "off" ? { color: GREEN } : undefined}>
                      {state.repeat === "track" ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
                    </button>
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-[10px] text-[var(--m-faint)]">
                      Vol
                      <input type="range" min={0} max={100} value={volume} aria-label="Volume" className="min-w-0 flex-1" onChange={(e) => setVolume(Number(e.target.value))} onPointerUp={(e) => void act(() => spVolume(Number((e.target as HTMLInputElement).value)))} />
                    </label>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--m-faint)] tabular-nums">
                    <span>{fmtMs(progress)}</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--m-card)]" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); void act(() => spSeek(((e.clientX - r.left) / r.width) * (state.track?.ms ?? 0))); }}>
                      <div className="h-full rounded-full" style={{ width: `${state.track.ms ? (progress / state.track.ms) * 100 : 0}%`, background: GREEN }} />
                    </div>
                    <span>{fmtMs(state.track.ms)}</span>
                    <button type="button" onClick={() => void spDevices().then(setDevices).catch(fail)} className="flex items-center gap-1 rounded-full bg-[var(--m-card)] px-2 py-1 text-[10px] font-semibold text-[var(--m-txt)]">
                      <MonitorSmartphone className="size-3" /> {state.device?.name ?? "Device"}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between text-sm text-[var(--m-faint)]">
                  <span>Nothing playing. Pick a song, or choose where to play.</span>
                  <button type="button" onClick={() => void spDevices().then(setDevices).catch(fail)} className="flex items-center gap-1 rounded-full bg-[var(--m-card)] px-3 py-1.5 text-xs font-semibold text-[var(--m-txt)]">
                    <MonitorSmartphone className="size-3.5" /> Devices
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function DeviceRow({ d, onPick }: { d: SpDevice; onPick: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onPick(d.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-black/20">
      <MonitorSmartphone className="size-4" style={d.active ? { color: GREEN } : undefined} />
      <span className="flex-1 truncate text-sm font-medium" style={d.active ? { color: GREEN } : undefined}>{d.name}</span>
      <span className="text-[10px] text-[var(--m-faint)]">{d.type}</span>
    </button>
  );
}

function Center({ title, body, action, onAction, accent }: { title: string; body: string; action: string; onAction: () => void; accent?: string }) {
  return (
    <div className="grid flex-1 place-items-center px-8 text-center">
      <div>
        <h3 className="text-xl font-bold">{title}</h3>
        <p className="mx-auto mt-2 max-w-xs text-sm text-[var(--m-faint)]">{body}</p>
        <button type="button" onClick={onAction} className={cn("mt-5 rounded-full px-6 py-3 text-sm font-bold active:scale-95", accent ? "text-black" : "bg-[var(--m-accent)] text-[var(--m-on-accent)]")} style={accent ? { background: accent } : undefined}>
          {action}
        </button>
      </div>
    </div>
  );
}
