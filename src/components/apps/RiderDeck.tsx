"use client";

import { useEffect, useState } from "react";
import { Search, SkipForward } from "lucide-react";
import { connectSpotify, refreshLink, useSpotifyUser } from "@/lib/spotifyUser";
import { spLiked, spNext, spPlay, spPlaylistTracks, spPlaylists, spSearchTracks, spState, type SpPlaylist, type SpTrack } from "@/lib/spotifyPlayer";
import { createRiderDeck, type RiderDeck } from "@/lib/riderMusic";
import { useMyTier, gate, NEED } from "@/lib/premium";
import { toast } from "@/store/app";

/** Synthwave loops everyone can skip, plus Spotify likes, playlists, and search for Premium. */
export default function RiderDeck() {
  const tier = useMyTier();
  const premium = tier >= NEED.shield;
  const connected = useSpotifyUser((s) => s.connected);
  const [deck, setDeck] = useState<RiderDeck | null>(null);
  const [title, setTitle] = useState("Night Drive");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tracks, setTracks] = useState<SpTrack[]>([]);
  const [lists, setLists] = useState<SpPlaylist[]>([]);
  const [source, setSource] = useState("Synthwave");

  useEffect(() => {
    const next = createRiderDeck();
    setDeck(next);
    void next.start();
    void refreshLink();
    return () => next.stop();
  }, []);

  const skip = async () => {
    if (source === "Spotify") {
      try {
        await spNext();
        const state = await spState();
        setTitle(state?.track?.name ?? "Spotify");
      } catch (e) {
        toast((e as Error).message || "Spotify couldn't skip", "error");
      }
      return;
    }
    if (deck) setTitle(deck.next());
  };

  const openSpotify = async () => {
    if (!premium) {
      gate(NEED.shield, "Spotify in Rider");
      return;
    }
    if (!connected) {
      try {
        await connectSpotify();
      } catch (e) {
        toast((e as Error).message || "Spotify isn't connected", "error");
      }
      return;
    }
    setOpen(true);
    try {
      const [liked, playlists] = await Promise.all([spLiked(0), spPlaylists(null, 0)]);
      setTracks(liked.tracks);
      setLists(playlists.items);
      setSource("Spotify");
      const state = await spState();
      if (state?.track?.name) setTitle(state.track.name);
    } catch (e) {
      toast((e as Error).message || "Couldn't open Spotify", "error");
    }
  };

  const play = async (track: SpTrack) => {
    try {
      await spPlay({ uris: [track.uri] });
      setTitle(track.name);
      setSource("Spotify");
    } catch (e) {
      toast((e as Error).message || "Premium Spotify playback needs an open Spotify device", "error");
    }
  };

  const search = async () => {
    try {
      const found = await spSearchTracks(query, 0);
      setTracks(found.tracks);
    } catch (e) {
      toast((e as Error).message || "Search failed", "error");
    }
  };

  return (
    <div className="pointer-events-auto absolute inset-x-3 bottom-3">
      <div className="flex items-center gap-2 rounded-full bg-black/55 px-3 py-2 text-white">
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-bold" data-i18n-skip>{title}</div>
          <div className="text-[10px] uppercase tracking-widest text-white/50">{source}</div>
        </div>
        <button type="button" onClick={() => void skip()} className="grid size-8 place-items-center rounded-full bg-white text-black" aria-label="Next song">
          <SkipForward className="size-4" />
        </button>
        <button type="button" onClick={() => void openSpotify()} className="rounded-full bg-[#1DB954] px-3 py-1 text-[11px] font-black text-black">
          Spotify
        </button>
      </div>
      {open && (
        <div className="mt-2 max-h-64 overflow-y-auto rounded-2xl bg-[#0b1020] p-3 text-white">
          <div className="mb-2 flex gap-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs" className="min-w-0 flex-1 rounded-xl bg-white/10 px-2 py-1.5 text-sm outline-none" />
            <button type="button" onClick={() => void search()} className="grid size-8 place-items-center rounded-full bg-white text-black" aria-label="Search">
              <Search className="size-4" />
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-xs font-bold text-white/60">Close</button>
          </div>
          <div className="mb-2 flex gap-2 overflow-x-auto text-xs">
            <button type="button" onClick={() => void spLiked(0).then((r) => setTracks(r.tracks))} className="rounded-full bg-white/10 px-2 py-1 font-bold">Liked</button>
            {lists.slice(0, 8).map((pl) => (
              <button key={pl.id} type="button" data-i18n-skip onClick={() => void spPlaylistTracks(pl.id, 0).then((r) => setTracks(r.tracks))} className="shrink-0 rounded-full bg-white/10 px-2 py-1 font-bold">
                {pl.name}
              </button>
            ))}
          </div>
          <ul className="space-y-1">
            {tracks.slice(0, 20).map((track) => (
              <li key={track.id}>
                <button type="button" onClick={() => void play(track)} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-white/10">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold" data-i18n-skip>{track.name}</span>
                    <span className="block truncate text-[11px] text-white/50" data-i18n-skip>{track.artists}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
