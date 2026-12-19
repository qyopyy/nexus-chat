"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "@/store/app";
import { buildArtTrack } from "@/lib/artTrack";
import { SOUNDCLOUD_PROXY_MAX } from "@/lib/originalsCore";
import { connectSoundCloud, soundCloudStatus, uploadSoundCloudTrack } from "@/lib/soundcloudClient";
import { fmtMs, type SpPlaylist, type SpRelease, type SpTrack } from "@/lib/spotifyParse";
import { spAddToPlaylist, spCreatePlaylist, spPlay, spPlaylists, spPlaylistTracks, spSearchTracks, spTrackRelease, startSdk } from "@/lib/spotifyPlayer";
import { connectSpotify, startSpotifySync, useSpotifyUser } from "@/lib/spotifyUser";
import { clearYouTubeSession, readYouTubeSession, uploadArtTrackToYouTube, youtubeUploadAuthUrl, type YtUploadSession } from "@/lib/youtubeUpload";
import { cn } from "@/lib/utils";

type Tab = "youtube" | "soundcloud" | "listen";

function tabFromUrl(): Tab {
  if (typeof window === "undefined") return "youtube";
  const q = new URLSearchParams(window.location.search);
  const tab = q.get("tab");
  if (tab === "listen" || tab === "soundcloud" || tab === "youtube") return tab;
  if (q.get("spotify") === "connected" || q.get("spotify") === "denied") return "listen";
  if (q.get("sc") || q.get("yt") === "linked") return q.get("sc") ? "soundcloud" : "youtube";
  return "youtube";
}

export default function OriginalsStudio() {
  const [tab, setTab] = useState<Tab>("youtube");
  useEffect(() => {
    setTab(tabFromUrl());
  }, []);
  const pick = (id: Tab) => {
    setTab(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url.pathname + url.search);
  };
  return (
    <div className="min-h-dvh bg-[#0c0e12] text-white">
      <header className="border-b border-white/10 px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div>
            <Link href="/" className="text-xs font-bold tracking-wide text-white/50 uppercase">Nexus</Link>
            <h1 className="text-2xl font-extrabold tracking-tight">Originals</h1>
          </div>
          <p className="hidden max-w-sm text-right text-xs text-white/70 sm:block">Upload your own audio and cover to YouTube or SoundCloud, or listen with a Spotify Premium login.</p>
        </div>
        <div className="mx-auto mt-4 flex max-w-5xl gap-2 overflow-x-auto pb-1">
          {([
            ["youtube", "YouTube"],
            ["soundcloud", "SoundCloud"],
            ["listen", "Nexus Listen"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => pick(id)} className={cn("min-h-10 shrink-0 rounded-full px-4 py-1.5 text-sm font-bold transition active:scale-95", tab === id ? "bg-white text-black" : "bg-white/10 text-white/80")}>{label}</button>
          ))}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8">
        {tab === "youtube" && <YouTubePane />}
        {tab === "soundcloud" && <SoundCloudPane />}
        {tab === "listen" && <ListenPane />}
      </main>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-bold tracking-wide text-white/50 uppercase">{label}</span>
      {children}
    </label>
  );
}

const input = "w-full rounded-xl bg-white/5 px-3 py-2.5 text-sm outline-none ring-1 ring-white/10 focus:ring-white/40";

function YouTubePane() {
  const [session, setSession] = useState<YtUploadSession | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [privacy, setPrivacy] = useState("private");
  const [audio, setAudio] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [url, setUrl] = useState("");
  const oauth = youtubeUploadAuthUrl();
  useEffect(() => setSession(readYouTubeSession()), []);

  const send = async () => {
    if (!audio || !cover) return toast("Choose an audio file and a cover photo.", "error");
    setBusy("Building the art track…");
    setUrl("");
    try {
      const video = await buildArtTrack(audio, cover, (label) => setBusy(label));
      setBusy("Uploading to YouTube…");
      const done = await uploadArtTrackToYouTube(video, { title, description, privacy }, (ratio) => setBusy(`Uploading to YouTube… ${Math.round(ratio * 100)}%`));
      setUrl(done.url);
      toast("Uploaded to your YouTube channel", "success");
    } catch (error) {
      toast((error as Error).message, "error");
    }
    setBusy("");
  };

  return (
    <section className="grid gap-4 rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
      <p className="text-sm text-white/70">Google login publishes an art track: your audio with the cover held on screen. It goes to the YouTube channel you sign into. New uploads start as private.</p>
      {session ? (
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-semibold">{session.channel.title}</div>
          <button type="button" className="text-xs text-white/50" onClick={() => { clearYouTubeSession(); setSession(null); }}>Sign out of YouTube</button>
        </div>
      ) : oauth ? (
        <a href={oauth} className="inline-flex w-fit rounded-full bg-[#ff0033] px-4 py-2 text-sm font-bold">Sign in with Google</a>
      ) : (
        <p className="text-sm text-amber-200">YouTube upload needs NEXT_PUBLIC_GOOGLE_CLIENT_ID on this server.</p>
      )}
      <Field label="Title"><input className={input} value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Description and copyright line"><textarea className={cn(input, "min-h-24")} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="℗ 2026 Your name" /></Field>
      <Field label="Privacy">
        <select className={input} value={privacy} onChange={(e) => setPrivacy(e.target.value)}>
          <option value="private">Private</option>
          <option value="unlisted">Unlisted</option>
          <option value="public">Public</option>
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Audio"><input className={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.flac" onChange={(e) => setAudio(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Cover photo"><input className={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setCover(e.target.files?.[0] ?? null)} /></Field>
      </div>
      <button type="button" disabled={!!busy || !session} onClick={() => void send()} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black disabled:opacity-40">{busy || "Upload to YouTube"}</button>
      {url && <a className="text-sm text-[#9cf]" href={url}>{url}</a>}
    </section>
  );
}

function SoundCloudPane() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sharing, setSharing] = useState<"private" | "public">("private");
  const [audio, setAudio] = useState<File | null>(null);
  const [artwork, setArtwork] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [url, setUrl] = useState("");
  useEffect(() => {
    void soundCloudStatus().then((status) => {
      setConnected(!!status.connected);
      setName(status.username || "");
    }).catch(() => setConnected(false));
  }, []);

  const send = async () => {
    if (!audio) return toast("Choose an audio file.", "error");
    setBusy("Preparing…");
    setUrl("");
    try {
      let file = audio;
      if (file.size > SOUNDCLOUD_PROXY_MAX) {
        setBusy("Converting to 128 kbps MP3…");
        const { convertOwnedAudio } = await import("@/lib/acetateConvert");
        file = await convertOwnedAudio(file, file.name, { format: "mp3", kbps: 128 });
        if (file.size > SOUNDCLOUD_PROXY_MAX) throw new Error("That track is still over 4 MB at 128 kbps. Shorten it, then try again.");
      }
      setBusy("Uploading to SoundCloud…");
      const done = await uploadSoundCloudTrack({ title, description, sharing, audio: file, artwork });
      setUrl(done.url || "");
      toast("Uploaded to SoundCloud", "success");
    } catch (error) {
      toast((error as Error).message, "error");
    }
    setBusy("");
  };

  return (
    <section className="grid gap-4 rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
      <p className="text-sm text-white/70">Uploads the track to the SoundCloud account you connect. Files over 4 MB are converted to 128 kbps MP3 when that fits. New tracks start private.</p>
      {connected ? (
        <div className="text-sm font-semibold">{name || "SoundCloud connected"}</div>
      ) : (
        <button type="button" className="w-fit rounded-full bg-[#ff5500] px-4 py-2 text-sm font-bold text-black" onClick={() => void connectSoundCloud("/originals").catch((error) => toast((error as Error).message, "error"))}>Sign in with SoundCloud</button>
      )}
      <Field label="Title"><input className={input} value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Description and copyright line"><textarea className={cn(input, "min-h-24")} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="℗ 2026 Your name" /></Field>
      <Field label="Who can hear it">
        <select className={input} value={sharing} onChange={(e) => setSharing(e.target.value === "public" ? "public" : "private")}>
          <option value="private">Private</option>
          <option value="public">Public</option>
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Audio"><input className={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={(e) => setAudio(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Cover photo"><input className={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setArtwork(e.target.files?.[0] ?? null)} /></Field>
      </div>
      <button type="button" disabled={!!busy || !connected} onClick={() => void send()} className="w-fit rounded-full bg-white px-4 py-2 text-sm font-bold text-black disabled:opacity-40">{busy || "Upload to SoundCloud"}</button>
      {url && <a className="text-sm text-[#ffb088]" href={url}>{url}</a>}
    </section>
  );
}

function ListenPane() {
  const connected = useSpotifyUser((s) => s.connected);
  const me = useSpotifyUser((s) => s.me);
  const premium = me?.product === "premium";
  const [query, setQuery] = useState("");
  const [tracks, setTracks] = useState<SpTrack[]>([]);
  const [playlists, setPlaylists] = useState<SpPlaylist[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<SpTrack[]>([]);
  const [picked, setPicked] = useState<SpTrack | null>(null);
  const [release, setRelease] = useState<SpRelease | null>(null);
  const [playlistName, setPlaylistName] = useState("");
  const [busy, setBusy] = useState(false);
  const [playlistsBusy, setPlaylistsBusy] = useState(false);
  useEffect(() => startSpotifySync(), []);
  useEffect(() => {
    if (!connected) return;
    setPlaylistsBusy(true);
    void spPlaylists(null)
      .then((page) => setPlaylists(page.items))
      .catch((error) => toast((error as Error).message, "error"))
      .finally(() => setPlaylistsBusy(false));
  }, [connected]);

  const search = async () => {
    setBusy(true);
    try {
      const page = await spSearchTracks(query);
      setTracks(page.tracks);
      setOpenId(null);
    } catch (error) {
      toast((error as Error).message, "error");
    }
    setBusy(false);
  };

  const openPlaylist = async (id: string) => {
    setBusy(true);
    setOpenId(id);
    try {
      const page = await spPlaylistTracks(id);
      setPlaylistTracks(page.tracks);
    } catch (error) {
      toast((error as Error).message, "error");
    }
    setBusy(false);
  };

  const choose = async (track: SpTrack) => {
    setPicked(track);
    setRelease(null);
    try {
      const detail = await spTrackRelease(track.id);
      if (detail) setRelease(detail.release);
    } catch (error) {
      toast((error as Error).message, "error");
    }
  };

  const play = async (track: SpTrack, context?: string) => {
    if (!premium) return toast("Spotify Premium is required to play. Sign in with the Premium account.", "error");
    try {
      const device = await startSdk("Nexus Listen");
      await spPlay({ uris: context ? undefined : [track.uri], context, offsetUri: track.uri, deviceId: device || undefined });
    } catch (error) {
      toast((error as Error).message, "error");
    }
  };

  const rows = openId ? playlistTracks : tracks;

  return (
    <section className="grid gap-4 lg:grid-cols-[240px_1fr]">
      <aside className="rounded-3xl bg-white/5 p-4 ring-1 ring-white/10">
        <div className="text-xs font-bold tracking-wide text-[#1DB954] uppercase">Nexus Listen</div>
        <p className="mt-2 text-xs text-white/55">Catalog, metadata, and copyright lines come from the Spotify API. Playback uses your Premium login.</p>
        {!connected ? (
          <button type="button" className="mt-4 min-h-11 w-full rounded-full bg-[#1DB954] py-2 text-sm font-bold text-black active:scale-[.98]" onClick={() => void connectSpotify("/originals?tab=listen").catch((error) => toast((error as Error).message, "error"))}>Sign in with Spotify</button>
        ) : (
          <div className="mt-3 text-sm">
            <div className="font-semibold">{me?.name}</div>
            <div className={premium ? "text-[#1DB954]" : "text-amber-200"}>{premium ? "Premium" : "Not Premium — playback stays off"}</div>
          </div>
        )}
        <div className="mt-4 text-xs font-bold tracking-wide text-white/40 uppercase">Playlists</div>
        {playlistsBusy ? (
          <div className="mt-2 space-y-2">
            {[0, 1, 2].map((i) => <div key={i} className="h-8 animate-pulse rounded-lg bg-white/10" />)}
          </div>
        ) : (
          <ul className="mt-2 space-y-1">
            {playlists.map((playlist) => (
              <li key={playlist.id}>
                <button type="button" className={cn("min-h-10 w-full truncate rounded-lg px-2 py-2 text-left text-sm", openId === playlist.id ? "bg-white/15" : "hover:bg-white/10")} onClick={() => void openPlaylist(playlist.id)}>{playlist.name}</button>
              </li>
            ))}
            {connected && playlists.length === 0 && <li className="px-2 py-2 text-xs text-white/45">No playlists yet.</li>}
          </ul>
        )}
        {connected && (
          <form className="mt-3 grid gap-2" onSubmit={(e) => {
            e.preventDefault();
            void spCreatePlaylist(playlistName).then((playlist) => {
              setPlaylists((list) => [playlist, ...list]);
              setPlaylistName("");
              toast(`Playlist “${playlist.name}” created`, "success");
            }).catch((error) => toast((error as Error).message, "error"));
          }}>
            <input className={input} value={playlistName} placeholder="New playlist" onChange={(e) => setPlaylistName(e.target.value)} />
            <button className="min-h-10 rounded-full bg-white/10 py-1.5 text-xs font-bold" type="submit">Create private playlist</button>
          </form>
        )}
      </aside>
      <div className="grid gap-4">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <input className={input} value={query} placeholder="Search Spotify" onChange={(e) => setQuery(e.target.value)} />
          <button className="min-h-11 shrink-0 rounded-full bg-white px-4 text-sm font-bold text-black disabled:opacity-50" type="submit" disabled={busy}>{busy ? "…" : "Search"}</button>
        </form>
        {picked && (
          <article className="flex gap-4 rounded-3xl bg-[#12151c] p-4 ring-1 ring-white/10">
            {picked.image ? <img src={picked.image} alt="" width={88} height={88} loading="lazy" decoding="async" className="size-[88px] shrink-0 rounded-2xl object-cover" /> : null}
            <div className="min-w-0">
              <div className="text-lg font-bold">{picked.name}</div>
              <div className="text-sm text-white/70">{picked.artists}{release?.album ? ` · ${release.album}` : picked.album ? ` · ${picked.album}` : ""}</div>
              <dl className="mt-3 grid gap-1 text-sm text-white/80">
                <div>Length {fmtMs(picked.ms)}{picked.explicit ? " · Explicit" : ""}</div>
                {release?.label && <div>Label {release.label}</div>}
                {release?.releaseDate && <div>Released {release.releaseDate}</div>}
                <div className="font-semibold text-white">{release?.copyright || "Spotify didn't return a copyright line for this recording."}</div>
              </dl>
            </div>
          </article>
        )}
        {busy && rows.length === 0 ? (
          <div className="space-y-2 rounded-3xl bg-white/5 p-3 ring-1 ring-white/10">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-white/10" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-3xl bg-white/5 px-5 py-10 text-center ring-1 ring-white/10">
            <div className="text-sm font-semibold">{openId ? "This playlist is empty" : "Search Spotify or open a playlist"}</div>
            <p className="mt-1 text-xs text-white/50">Tracks, artwork, and copyright lines show up here after you pick something.</p>
          </div>
        ) : (
          <ul className="divide-y divide-white/10 overflow-hidden rounded-3xl bg-white/5 ring-1 ring-white/10">
            {rows.map((track) => (
              <li key={track.uri} className="flex items-center gap-3 px-3 py-2.5">
                {track.image ? <img src={track.image} alt="" width={40} height={40} loading="lazy" decoding="async" className="size-10 shrink-0 rounded-lg object-cover" /> : <div className="size-10 shrink-0 rounded-lg bg-white/10" />}
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void choose(track)}>
                  <div className="truncate text-sm font-semibold">{track.name}</div>
                  <div className="truncate text-xs text-white/50">{track.artists}</div>
                </button>
                <button type="button" className="min-h-9 rounded-full px-2 text-xs font-bold text-[#1DB954]" onClick={() => void play(track, openId ? `spotify:playlist:${openId}` : undefined)}>Play</button>
                {openId == null && playlists[0] && (
                  <button type="button" className="min-h-9 rounded-full px-2 text-xs text-white/60" onClick={() => void spAddToPlaylist(playlists[0].id, track.uri).then(() => toast("Added to playlist", "success")).catch((error) => toast((error as Error).message, "error"))}>Add</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
