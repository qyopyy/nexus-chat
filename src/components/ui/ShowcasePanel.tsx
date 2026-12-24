"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { geniusFromAppearance } from "@/lib/genius";
import { Disc3, ExternalLink, ListMusic, Pause, Play, Sparkles } from "lucide-react";

/**
 * Profile song showcase (1.76.0): the songs the profile owner pinned in
 * their Genius editor — cover, title, artist, inline playback where the
 * entry carries an audio URL, and a store link where one was set. Lives
 * directly above the Genius panel on the profile card and links to it.
 */
export default function ShowcasePanel({ userId }: { userId: string }) {
  const profile = useApp((s) => s.profiles[userId]);
  const genius = geniusFromAppearance(profile?.appearance as Record<string, unknown> | undefined);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => {
    audioRef.current?.pause();
    audioRef.current = null;
  }, []);

  if (!genius.showcase.length) return null;

  const toggle = (id: string, url: string) => {
    if (playingId === id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    const a = new Audio(url);
    audioRef.current = a;
    a.onended = () => setPlayingId((cur) => (cur === id ? null : cur));
    void a.play().catch(() => setPlayingId(null));
    setPlayingId(id);
  };

  return (
    <div id="profile-showcase" className="genius-panel mx-3 mb-3 scroll-mt-24 rounded-3xl border p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider opacity-80">
          <ListMusic size={13} /> Showcase
        </div>
        <a href="#profile-genius" className="flex items-center gap-1 text-[11px] font-semibold opacity-70 transition hover:opacity-100">
          <Sparkles size={12} /> Genius page
        </a>
      </div>
      <div className="grid gap-2">
        {genius.showcase.map((song) => (
          <div key={song.id} className="flex items-center gap-3 rounded-2xl bg-black/25 p-2">
            {song.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={song.coverUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" loading="lazy" />
            ) : (
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10">
                <Disc3 size={18} className="opacity-70" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{song.title}</div>
              <div className="truncate text-xs opacity-70">{song.artist || "—"}</div>
            </div>
            {song.audioUrl ? (
              <button
                type="button"
                onClick={() => toggle(song.id, song.audioUrl!)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-black transition hover:scale-105"
                aria-label={playingId === song.id ? `Pause ${song.title}` : `Play ${song.title}`}
              >
                {playingId === song.id ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
              </button>
            ) : null}
            {song.storeUrl ? (
              <a
                href={song.storeUrl}
                target="_blank"
                rel="noreferrer"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 transition hover:bg-white/20"
                aria-label={`Open ${song.title} in a store`}
              >
                <ExternalLink size={14} />
              </a>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
