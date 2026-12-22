"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, Mic2, Play, Plus, SkipForward, ThumbsUp, Trash2 } from "lucide-react";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import AppFrame from "./AppFrame";
import { box, btn, btnGhost, field, label, uid, useStored } from "./pro/kit";
import { duetSinger, karaokeProgress, karaokeScore, parseKaraokeSong, type KaraokeSong } from "@/lib/partyRooms";
import { addToQueue, advanceQueue, parseWatchUrl, sortQueue, voteItem, type WatchItem } from "@/lib/partyRooms";
import { activeLineIndex } from "@/lib/genius";

type P = { onBack: () => void; mobile?: boolean };

const DEMO_LRC = `[00:01.00]Welcome to the karaoke room
[00:05.00]Paste your own LRC lyrics to play for real
[00:09.00]Tap the big button on every line start
[00:13.00]Perfect taps within a second score full points
[00:17.00]Grab a friend — duet mode splits the lines`;

export function KaraokeApp({ onBack, mobile }: P) {
  const [lrc, setLrc] = useState(DEMO_LRC);
  const [song, setSong] = useState<KaraokeSong>(() => parseKaraokeSong(DEMO_LRC, "Demo song", ""));
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [taps, setTaps] = useState<number[]>([]);
  const [duet, setDuet] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const startRef = useRef(0);
  const rafRef = useRef(0);

  const load = () => {
    setSong(parseKaraokeSong(lrc));
    setTaps([]);
    setAt(0);
    setPlaying(false);
  };
  const tick = () => {
    const a = audioRef.current;
    const t = a ? a.currentTime : (performance.now() - startRef.current) / 1000;
    setAt(t);
    if (playing) rafRef.current = requestAnimationFrame(tick);
  };
  useEffect(() => {
    if (playing) rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  const toggle = () => {
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    if (!audioRef.current) startRef.current = performance.now() - at * 1000;
    void audioRef.current?.play().catch(() => undefined);
    setPlaying(true);
  };
  const restart = () => {
    if (audioRef.current) audioRef.current.currentTime = 0;
    startRef.current = performance.now();
    setAt(0);
    setTaps([]);
  };
  const idx = activeLineIndex(song.lines, at);
  const prog = karaokeProgress(song.lines, at);
  const score = useMemo(() => karaokeScore(song.lines, taps), [song.lines, taps]);
  return (
    <AppFrame title="Karaoke room" Icon={Mic2} mobile={mobile} onBack={onBack}>
      <div className={box}>
        <span className={label}>Lyrics (LRC format — [mm:ss.xx] per line)</span>
        <textarea value={lrc} onChange={(e) => setLrc(e.target.value)} rows={5} className={cn(field, "font-mono text-xs")} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button onClick={load} className={btn}>Load lyrics</button>
          <label className={cn(btnGhost, "cursor-pointer")}>
            Add song file
            <input type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setAudioUrl(URL.createObjectURL(f)); }} />
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={duet} onChange={(e) => setDuet(e.target.checked)} className="size-4 accent-[#5865f2]" /> Duet mode (A/B lines)</label>
          <span className="text-xs text-sub">Tip: export LRC from your Genius page editor and paste it here.</span>
        </div>
        {audioUrl && <audio ref={audioRef} src={audioUrl} onEnded={() => setPlaying(false)} className="mt-2 w-full" controls={false} />}
      </div>
      <div className={cn(box, "text-center")}>
        <div className="min-h-40 space-y-1.5">
          {song.lines.map((l, i) => (
            <p key={i} className={cn("transition-all", i === idx ? "scale-105 text-xl font-black text-white" : i < idx ? "text-sm text-faint" : "text-base text-sub")}>
              {duet && <span className={cn("mr-2 rounded-full px-2 py-0.5 text-[10px] font-black", duetSinger(i) === "A" ? "bg-sky-500/30 text-sky-200" : "bg-pink-500/30 text-pink-200")}>{duetSinger(i)}</span>}
              {l.text}
            </p>
          ))}
          {song.lines.length === 0 && <p className="text-sub">Load some LRC lyrics to start.</p>}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button onClick={toggle} className={btn}>{playing ? "Pause" : "▶ Sing"}</button>
          <button onClick={restart} className={btnGhost}>Restart</button>
          <button onClick={() => setTaps((t) => [...t, at])} className={cn("rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-black active:scale-95")}>🎤 I sang it! ({taps.length})</button>
        </div>
        <p className="mt-2 text-xs text-sub">
          Line {Math.max(0, idx + 1)}/{prog.total} · Score <b className="text-txt">{score.score}</b> ({score.perfect} perfect · {score.good} good){prog.done ? " · Song done — restart to beat it!" : ""}
        </p>
        <p className="text-xs text-sub">Party tip: open a Nexus Party (bottom-right dock), share the code, and hit Sing on the count of three — everyone's lyrics run in sync.</p>
      </div>
    </AppFrame>
  );
}

// ───────────────────────────── watch party ──────────────────────────────────

export function WatchPartyApp({ onBack, mobile }: P) {
  const [items, setItems] = useStored<WatchItem[]>("watchparty.queue", []);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const sorted = useMemo(() => sortQueue(items), [items]);
  const now = sorted[0] ?? null;
  const embed = now ? parseWatchUrl(now.url) : null;

  const add = () => {
    const parsed = parseWatchUrl(url);
    if (!parsed) {
      toast("That doesn't look like a video URL", "error");
      return;
    }
    const item: WatchItem = { id: uid(), url: url.trim(), title: title.trim() || url.trim(), addedBy: "You", votes: 1, addedAt: Date.now() };
    const next = addToQueue(items, item);
    if (next === items) toast("Already in the queue", "info");
    else {
      setItems(next);
      setUrl("");
      setTitle("");
    }
  };
  return (
    <AppFrame title="Watch-party queue" Icon={Clapperboard} mobile={mobile} onBack={onBack}>
      <div className={box}>
        {now && embed?.embedUrl ? (
          embed.kind === "file" ? (
            <video src={embed.embedUrl} controls className="aspect-video w-full rounded-xl bg-black" />
          ) : (
            <iframe src={embed.embedUrl} className="aspect-video w-full rounded-xl bg-black" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen title={now.title} />
          )
        ) : (
          <div className="grid aspect-video w-full place-items-center rounded-xl bg-black/40 text-center text-sm text-sub">
            {now ? <>“{now.title}” can't be embedded — <a href={now.url} target="_blank" rel="noreferrer" className="ml-1 font-bold text-accent underline">open it together</a></> : "Queue something below and it plays here."}
          </div>
        )}
        {now && (
          <div className="mt-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-sm"><b>Now:</b> {now.title}</p>
            <button onClick={() => { const adv = advanceQueue(items); setItems(adv.queue); }} className={btnGhost}><SkipForward className="mr-1 inline size-4" />Next</button>
          </div>
        )}
        <p className="mt-2 text-xs text-sub">Party sync: open a Nexus Party (bottom-right dock) and share the code — the host presses Next, everyone else follows the queue order here.</p>
      </div>
      <div className={box}>
        <span className={label}>Add a video (YouTube, Vimeo or a direct video file)</span>
        <div className="flex flex-col gap-2">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/watch?v=…" className={field} />
          <div className="flex gap-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" className={field} />
            <button onClick={add} className={btn}><Plus className="mr-1 inline size-4" />Queue it</button>
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {sorted.slice(1).map((i) => (
          <div key={i.id} className={cn(box, "flex items-center gap-2 !py-3")}>
            <p className="min-w-0 flex-1 truncate text-sm">{i.title} <span className="text-xs text-sub">· {i.votes} vote{i.votes === 1 ? "" : "s"}</span></p>
            <button onClick={() => setItems(voteItem(items, i.id, 1))} className={btnGhost} aria-label="Upvote"><ThumbsUp className="size-4" /></button>
            <button onClick={() => setItems(items.filter((x) => x.id !== i.id))} className={btnGhost} aria-label="Remove"><Trash2 className="size-4" /></button>
          </div>
        ))}
        {sorted.length <= 1 && <p className="px-1 text-sm text-sub">Nothing up next yet.</p>}
      </div>
    </AppFrame>
  );
}
