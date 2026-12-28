"use client";

// Snap (1.111.0): choose a song for a video. From Nexus Drive (what you made in 999 Studio first) or from the phone; pick
// where it starts on its waveform, hear it, decide whether your voice stays in, and it plays while you film.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Music2, Pause, Play, Search, Smartphone, X } from "lucide-react";
import { waveformPeaks } from "@/lib/daw";
import { listVault, vaultUrl, type VaultFile } from "@/lib/protect";
import { SONG_MAX_BYTES, clampStart, clock, hookStart, isSong, songList, songTitle } from "@/lib/snapSong";
import { type SnapSong, cutSong, playSong, readSong, songContext } from "@/lib/snapSongAudio";
import { cn } from "@/lib/utils";
import { Sheet } from "./SnapUi";

const BARS = 120;

/** The song that is on, above the picture; or the way to one. */
export function SongPill({ song, onOpen, onClear, recording }: { song: SnapSong | null; onOpen: () => void; onClear: () => void; recording: boolean }) {
  if (recording) {
    return song ? (
      <span className="pointer-events-none inline-flex max-w-full items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-bold backdrop-blur" data-song-on>
        <Music2 className="size-3.5 shrink-0 animate-pulse" /> <span className="truncate">{song.title}</span>
      </span>
    ) : null;
  }
  return (
    <span className={cn("inline-flex max-w-full items-center rounded-full text-xs font-bold backdrop-blur", song ? "bg-white text-black" : "bg-black/55 text-white")}>
      <button type="button" onClick={onOpen} className={cn("inline-flex min-w-0 items-center gap-1.5 py-2 pl-3", song ? "pr-1" : "pr-3")} data-song-open>
        <Music2 className="size-3.5 shrink-0" /> <span className="truncate">{song ? `${song.title}, from ${clock(song.start)}` : "Add a song"}</span>
      </button>
      {song && (
        <button type="button" onClick={onClear} aria-label={`Take ${song.title} off`} className="grid size-8 shrink-0 place-items-center">
          <X className="size-3.5" />
        </button>
      )}
    </span>
  );
}

export default function SongSheet({ maxVideoSec, first, onUse, onClose }: { maxVideoSec: number; /** a file in Drive to open at once (999 Studio's "Film to it in Snap") */ first?: string | null; onUse: (s: SnapSong) => void; onClose: () => void }) {
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [song, setSong] = useState<{ title: string; buffer: AudioBuffer; peaks: Float32Array } | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    let live = true;
    void listVault().then(
      (l) => live && setFiles(l),
      () => live && setFiles([]),
    );
    return () => {
      live = false;
      seq.current++;
    };
  }, []);
  const shown = useMemo(() => songList(files ?? [], query), [files, query]);

  const open = async (title: string, id: string, read: () => Promise<ArrayBuffer>) => {
    songContext(); // woken by this tap
    const mine = ++seq.current;
    setBusy(id);
    setError("");
    try {
      const buffer = await readSong(await read());
      if (mine !== seq.current) return;
      setSong({ title, buffer, peaks: waveformPeaks(buffer.getChannelData(0), BARS) });
    } catch (e) {
      if (mine === seq.current) setError(e instanceof Error ? e.message : "That song couldn’t be opened.");
    } finally {
      if (mine === seq.current) setBusy(null);
    }
  };
  const fromDrive = (f: VaultFile) =>
    open(songTitle(f), f.id, async () => {
      const url = await vaultUrl(f);
      const r = url ? await fetch(url).catch(() => null) : null;
      if (!r?.ok) throw new Error("The song didn’t load. Check your connection and try again.");
      return r.arrayBuffer();
    });
  const asked = useRef(first ?? null);
  useEffect(() => {
    if (!asked.current || !files) return;
    const f = files.find((x) => x.id === asked.current);
    asked.current = null;
    if (f && isSong(f)) void fromDrive(f);
    else setError("That song isn’t in your Drive any more. Pick another one.");
    // once, when the list is there
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files]);
  const fromPhone = (f: File | undefined) => {
    if (!f) return;
    if (!isSong({ mime: f.type || null, name: f.name })) return setError("That isn’t a song. Pick an MP3, M4A, WAV or FLAC.");
    if (f.size > SONG_MAX_BYTES) return setError("That file is over 120 MB. An MP3 of the song works best.");
    void open(songTitle({ name: f.name, title: null }), "phone", () => f.arrayBuffer());
  };

  return (
    <Sheet title={song ? "Where should it start?" : "Add a song"} onClose={onClose} z="z-50">
      {song ? (
        <Pick key={song.title} song={song} maxVideoSec={maxVideoSec} onBack={() => setSong(null)} onUse={onUse} />
      ) : (
        <div className="space-y-2 px-4 pb-4">
          <div className="flex gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-white/10 px-3.5 py-2.5">
              <Search className="size-4 shrink-0 text-white/50" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your songs" aria-label="Search your songs" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40" />
            </label>
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2.5 text-xs font-bold">
              <Smartphone className="size-4" /> {busy === "phone" ? "Opening…" : "From this device"}
              <input type="file" accept="audio/*,.mp3,.m4a,.wav,.flac,.aac,.ogg" className="sr-only" onChange={(e) => { fromPhone(e.target.files?.[0]); e.target.value = ""; }} data-song-file />
            </label>
          </div>
          {error && <p role="alert" className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">{error}</p>}
          {files === null && <p className="p-4 text-center text-sm text-white/50">Looking in your Drive…</p>}
          {files && !shown.length && <p className="px-2 py-5 text-center text-sm text-white/60">{query.trim() ? "No song matches that." : "No songs in Nexus Drive yet. Export one from 999 Studio to Nexus Drive, or pick one from this device."}</p>}
          <ul className="space-y-1" data-song-list>
            {shown.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => void fromDrive(f)} disabled={busy !== null} className="flex w-full items-center gap-3 rounded-2xl bg-white/5 px-3 py-2.5 text-left hover:bg-white/10 disabled:opacity-50">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10">
                    <Music2 className={cn("size-4", busy === f.id && "animate-spin")} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-sm">{songTitle(f)}</b>
                    <span className="block truncate text-xs text-white/50">{busy === f.id ? "Opening…" : [f.artist, f.folder || "Nexus Drive"].filter(Boolean).join(", ")}</span>
                  </span>
                  {f.duration_ms ? <span className="text-xs tabular-nums text-white/50">{clock(f.duration_ms / 1000)}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  );
}

function Pick({ song, maxVideoSec, onBack, onUse }: { song: { title: string; buffer: AudioBuffer; peaks: Float32Array }; maxVideoSec: number; onBack: () => void; onUse: (s: SnapSong) => void }) {
  const length = song.buffer.duration;
  const [start, setStart] = useState(() => Math.round(hookStart(song.peaks, length, maxVideoSec) * 10) / 10);
  const [level, setLevel] = useState(0.9);
  const [voice, setVoice] = useState(false);
  const [playing, setPlaying] = useState(false);
  const player = useRef<ReturnType<typeof playSong>>(null);
  const head = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const top = useMemo(() => Math.max(0.05, ...Array.from({ length: BARS }, (_, i) => song.peaks[i * 2 + 1] - song.peaks[i * 2])), [song.peaks]);

  const stop = useCallback(() => {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => stop, [stop]);
  const play = (from = start) => {
    stop();
    player.current = playSong(song.buffer, from, level, () => setPlaying(false));
    setPlaying(!!player.current);
  };
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const draw = () => {
      if (head.current && player.current) head.current.style.left = `${Math.min(100, (player.current.at() / length) * 100)}%`;
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [playing, length]);

  const move = (to: number, listen: boolean) => {
    const s = Math.round(clampStart(to, length) * 10) / 10;
    setStart(s);
    if (listen) play(s);
  };
  const seek = (e: React.PointerEvent, done: boolean) => {
    const b = bar.current?.getBoundingClientRect();
    if (b) move(((e.clientX - b.left) / b.width) * length, done && playing);
  };
  const clipEnd = Math.min(length, start + maxVideoSec);

  return (
    <div className="space-y-4 px-4 pb-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-bold text-white/70">
        <ChevronLeft className="size-4" /> Another song
      </button>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => (playing ? stop() : play())} aria-label={playing ? "Pause" : `Play from ${clock(start)}`} className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-black" data-song-play>
          {playing ? <Pause className="size-5 fill-black" /> : <Play className="size-5 fill-black" />}
        </button>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-sm">{song.title}</b>
          <span className="text-xs tabular-nums text-white/60" data-song-start>
            Starts at {clock(start)} of {clock(length)}
          </span>
        </span>
      </div>
      <div
        ref={bar}
        className="relative flex h-20 touch-none items-center gap-px rounded-2xl bg-white/5 px-0"
        role="slider"
        tabIndex={0}
        aria-label="Where the song starts"
        aria-valuemin={0}
        aria-valuemax={Math.floor(length)}
        aria-valuenow={Math.floor(start)}
        aria-valuetext={clock(start)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seek(e, false);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && seek(e, false)}
        onPointerUp={(e) => seek(e, true)}
        onKeyDown={(e) => {
          const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : e.key === "PageDown" ? -10 : e.key === "PageUp" ? 10 : 0;
          if (!by) return;
          e.preventDefault();
          move(start + by, playing);
        }}
        data-song-wave
      >
        {Array.from({ length: BARS }, (_, i) => {
          const t = (i / BARS) * length;
          return <span key={i} className={cn("flex-1 rounded-full", t >= start - length / BARS && t < clipEnd ? "bg-white" : "bg-white/25")} style={{ height: `${Math.max(4, ((song.peaks[i * 2 + 1] - song.peaks[i * 2]) / top) * 86)}%` }} />;
        })}
        <span className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-amber-300" style={{ left: `${(start / length) * 100}%` }} />
        {playing && <span ref={head} className="pointer-events-none absolute inset-y-2 w-px bg-rose-400" style={{ left: `${(start / length) * 100}%` }} />}
      </div>
      <label className="flex items-center gap-3 text-sm">
        <span className="w-24 shrink-0 text-white/70">Song volume</span>
        <input
          type="range"
          min={0.1}
          max={1}
          step={0.05}
          value={level}
          onChange={(e) => {
            const v = Number(e.target.value);
            setLevel(v);
            player.current?.level(v);
          }}
          className="flex-1 accent-white"
        />
      </label>
      <button type="button" role="switch" aria-checked={voice} onClick={() => setVoice(!voice)} className="flex w-full items-center gap-3 rounded-2xl bg-white/5 px-4 py-3 text-left" data-song-voice>
        <span className="min-w-0 flex-1">
          <b className="block text-sm">Record my voice too</b>
          <span className="block text-xs leading-snug text-white/60">{voice ? "Wear headphones, or the microphone hears the song a second time." : "Off: only the song is in the video, as clean as the file."}</span>
        </span>
        <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${voice ? "bg-emerald-500" : "bg-white/20"}`}>
          <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white transition-transform ${voice ? "translate-x-4" : ""}`} />
        </span>
      </button>
      <button
        type="button"
        onClick={() => {
          stop();
          onUse({ title: song.title, part: cutSong(song.buffer, start, maxVideoSec), start, level, voice });
        }}
        className="w-full rounded-full bg-white py-3 text-sm font-bold text-black"
        data-song-use
      >
        Use this song
      </button>
    </div>
  );
}
