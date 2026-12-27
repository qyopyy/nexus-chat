"use client";

// Cutroom's player (rebuilt in 1.109.0). The queue travels with what is playing, so
// Next and Previous work from every screen. New here: a seek bar you can drag or drive
// from the keyboard, skip 10 seconds, volume, speed steps, repeat and shuffle, the queue,
// stop after this track, notes pinned to a moment, lock-screen controls, picking a track
// up where it was left, and a fresh link when the old one has run out.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Keyboard,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  StickyNote,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  closePlayer,
  cycleRepeat,
  loadPlayerPrefs,
  playFromQueue,
  playNeighbour,
  refreshPlayingUrl,
  registerPlayerToggle,
  setLoopA,
  setLoopB,
  setLoopOn,
  setMuted,
  setPlaybackRate,
  setPlayerExpanded,
  setShuffle,
  setStopAfter,
  setVolume,
  untitledGo,
  useUntitled,
} from "@/lib/untitled";
import {
  PLAYER_KEYS,
  REPEAT_LABEL,
  addCue,
  cuesText,
  digitSeek,
  fmtClock,
  fmtLength,
  playOrder,
  playerKey,
  plural,
  removeCue,
  resumeAt,
  seekBy,
  stepRate,
  trackNumber,
  type CueNote,
} from "@/lib/cutroomKit";
import { clearResume, readCues, readResume, writeCues, writeResume } from "@/lib/cutroomDevice";
import { Btn, CutSheet, IconBtn, Spinner, copyOut, focusRing, inputClass, keyIsTaken } from "./CutUi";

const tool = (on: boolean) =>
  cn(
    "inline-flex min-h-8 select-none items-center justify-center rounded-full px-2.5 text-[11px] font-semibold tabular-nums transition active:scale-[.97] disabled:opacity-35 max-md:min-h-11 max-md:min-w-11 max-md:text-xs motion-reduce:transition-none",
    on ? "bg-[#c4a574]/20 text-[#c4a574]" : "bg-white/[0.06] text-[#cfc8ba] hover:bg-white/[0.11]",
    focusRing,
  );

export default function PlayerBar({ onHeight }: { onHeight?: (px: number) => void }) {
  const playing = useUntitled((s) => s.playing);
  const rate = useUntitled((s) => s.rate);
  const loopA = useUntitled((s) => s.loopA);
  const loopB = useUntitled((s) => s.loopB);
  const loopOn = useUntitled((s) => s.loopOn);
  const volume = useUntitled((s) => s.volume);
  const muted = useUntitled((s) => s.muted);
  const repeat = useUntitled((s) => s.repeat);
  const shuffle = useUntitled((s) => s.shuffle);
  const shuffleSeed = useUntitled((s) => s.shuffleSeed);
  const shuffleFrom = useUntitled((s) => s.shuffleFrom);
  const stopAfter = useUntitled((s) => s.stopAfter);
  const expanded = useUntitled((s) => s.expanded);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const paused = useUntitled((s) => s.paused);
  const setPaused = useCallback((p: boolean) => useUntitled.setState({ paused: p }), []);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [hover, setHover] = useState<{ x: number; at: number } | null>(null);
  const [resumed, setResumed] = useState<number | null>(null);
  const [showLeft, setShowLeft] = useState(false);
  const [status, setStatus] = useState("");
  const [sheet, setSheet] = useState<null | "queue" | "notes" | "keys">(null);
  const [cues, setCues] = useState<CueNote[]>([]);
  const [noteText, setNoteText] = useState("");
  const [noteAt, setNoteAt] = useState(0);
  const [noVolume, setNoVolume] = useState(false);

  // what the audio events need without re-binding them on every change
  const live = useRef({ nonce: 0, trackId: "", retried: 0, seekTo: null as number | null, savedAt: 0, wantPlay: true });
  const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((text: string) => {
    setStatus(text);
    if (statusTimer.current) clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatus(""), 2200);
  }, []);

  useEffect(() => {
    loadPlayerPrefs();
    // iPhones and iPads set the volume with their side buttons only: a slider there would do nothing
    const ua = navigator.userAgent;
    setNoVolume(/iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1));
    return () => {
      if (statusTimer.current) clearTimeout(statusTimer.current);
    };
  }, []);

  const trackId = playing?.trackId ?? "";
  const nonce = playing?.nonce ?? 0;
  const url = playing?.url ?? "";

  // A new track (or the same one started again), or a fresh link for the one that is playing.
  useEffect(() => {
    const a = audioRef.current;
    if (!a || !url) return;
    const fresh = live.current.nonce !== nonce;
    if (fresh) {
      live.current = { nonce, trackId, retried: 0, seekTo: null, savedAt: 0, wantPlay: true };
      setT(0);
      setDur(0);
      setBuffered(0);
      setResumed(null);
      setScrub(null);
      setCues(readCues(trackId));
    }
    setError(null);
    setLoading(true);
    a.src = url;
    a.playbackRate = useUntitled.getState().rate;
    if (live.current.wantPlay) {
      void a.play().catch(() => {
        // the browser wants a tap first (it happens after a reload): show Play, not an error
        setPaused(true);
        setLoading(false);
      });
    }
  }, [nonce, url]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const a = audioRef.current;
    if (a) a.playbackRate = rate;
  }, [rate]);

  // Closing the player stops the sound and remembers the spot.
  useEffect(() => {
    if (url) return;
    const a = audioRef.current;
    const id = live.current.trackId;
    if (!a || !id) return;
    if (a.currentTime > 0 && !a.ended) writeResume(id, a.currentTime);
    a.pause();
    a.removeAttribute("src");
    a.load();
    live.current = { nonce: 0, trackId: "", retried: 0, seekTo: null, savedAt: 0, wantPlay: true };
    setPaused(true);
    setError(null);
    setSheet(null);
  }, [url]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = muted;
    try {
      a.volume = volume;
    } catch {
      /* a device that will not take a volume */
    }
  }, [volume, muted, nonce]);

  // Remember where this track was left when the player goes away (closed, or the screen left).
  useEffect(() => {
    const a = audioRef.current;
    return () => {
      const { trackId: id } = live.current;
      if (a && id && a.currentTime > 0 && Number.isFinite(a.duration)) writeResume(id, a.currentTime);
    };
  }, []);

  // Tell the screen how tall the bar is, so the list above it can leave exactly that much room.
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el || !onHeight) {
      onHeight?.(0);
      return;
    }
    const report = () => onHeight(el.offsetHeight);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => {
      ro.disconnect();
      onHeight(0);
    };
  }, [onHeight, !!playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const seekTo = useCallback((seconds: number) => {
    const a = audioRef.current;
    if (!a || !Number.isFinite(a.duration)) return;
    const at = Math.min(a.duration, Math.max(0, seconds));
    a.currentTime = at;
    setT(at);
  }, []);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) {
      live.current.wantPlay = true;
      if (Number.isFinite(a.duration) && a.currentTime >= a.duration - 0.05) a.currentTime = 0;
      void a.play().catch(() => setPaused(true));
    } else {
      live.current.wantPlay = false;
      a.pause();
    }
  }, [setPaused]);

  useEffect(() => {
    registerPlayerToggle(toggle);
    return () => registerPlayerToggle(null);
  }, [toggle]);

  const previous = useCallback(() => {
    const a = audioRef.current;
    // like any player: a few seconds in, Previous goes back to the start of this track first
    if (a && a.currentTime > 3) return seekTo(0);
    void playNeighbour(-1).then((moved) => {
      if (!moved) seekTo(0);
    });
  }, [seekTo]);

  const next = useCallback(() => {
    void playNeighbour(1).then((moved) => {
      if (!moved) say("That was the last track");
    });
  }, [say]);

  const openNotes = useCallback(() => {
    setNoteAt(audioRef.current?.currentTime ?? 0);
    setNoteText("");
    setSheet("notes");
  }, []);

  // The keys. They stand down while something is being typed, a slider has the focus, or a sheet is open.
  useEffect(() => {
    if (!playing) return;
    const key = (e: KeyboardEvent) => {
      if (keyIsTaken(e)) return;
      const action = playerKey(e);
      if (!action) return;
      const a = audioRef.current;
      if (!a) return;
      e.preventDefault();
      const s = useUntitled.getState();
      const d = Number.isFinite(a.duration) ? a.duration : 0;
      if (typeof action === "object") return seekTo(digitSeek(action.seekDigit, d));
      switch (action) {
        case "toggle":
          return toggle();
        case "back5":
          return seekTo(seekBy(a.currentTime, -5, d));
        case "forward5":
          return seekTo(seekBy(a.currentTime, 5, d));
        case "back15":
          return seekTo(seekBy(a.currentTime, -15, d));
        case "forward15":
          return seekTo(seekBy(a.currentTime, 15, d));
        case "volumeUp":
          setVolume(s.volume + 0.05);
          return say(`Volume ${Math.round(useUntitled.getState().volume * 100)}%`);
        case "volumeDown":
          setVolume(s.volume - 0.05);
          return say(`Volume ${Math.round(useUntitled.getState().volume * 100)}%`);
        case "mute":
          setMuted(!s.muted);
          return say(s.muted ? "Sound on" : "Muted");
        case "next":
          return next();
        case "previous":
          return previous();
        case "loopA":
          setLoopA(a.currentTime);
          return say(`Loop starts at ${fmtClock(a.currentTime)}`);
        case "loopB":
          setLoopB(a.currentTime);
          return say(`Loop ends at ${fmtClock(a.currentTime)}`);
        case "loop":
          if (s.loopA == null || s.loopB == null) return say("Set a loop start and end first: [ and ]");
          setLoopOn(!s.loopOn);
          return say(s.loopOn ? "Loop off" : "Loop on");
        case "repeat":
          return say(REPEAT_LABEL[cycleRepeat()]);
        case "shuffle":
          setShuffle(!s.shuffle);
          return say(s.shuffle ? "Shuffle off" : "Shuffle on");
        case "slower":
          setPlaybackRate(stepRate(s.rate, -1));
          return say(`Speed ${useUntitled.getState().rate}×`);
        case "faster":
          setPlaybackRate(stepRate(s.rate, 1));
          return say(`Speed ${useUntitled.getState().rate}×`);
        case "cue":
          return openNotes();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [!!playing, next, previous, toggle, seekTo, say, openNotes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lock screen, headphones and media keys.
  const title = playing?.title ?? "";
  const projectTitle = playing?.projectTitle ?? "";
  useEffect(() => {
    if (!title || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({ title, artist: projectTitle || "Cutroom", album: "Cutroom" });
    } catch {
      /* no MediaMetadata here */
    }
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => void audioRef.current?.play().catch(() => {})],
      ["pause", () => audioRef.current?.pause()],
      ["previoustrack", previous],
      ["nexttrack", next],
      ["seekbackward", (d) => seekTo((audioRef.current?.currentTime ?? 0) - (d.seekOffset ?? 10))],
      ["seekforward", (d) => seekTo((audioRef.current?.currentTime ?? 0) + (d.seekOffset ?? 10))],
      ["seekto", (d) => d.seekTime != null && seekTo(d.seekTime)],
    ];
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* this action is not offered on this device */
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          /* same */
        }
      }
      try {
        ms.metadata = null;
      } catch {
        /* same */
      }
    };
  }, [title, projectTitle, next, previous, seekTo]);

  // One <audio> for the life of the player, whether or not a track is loaded.
  const audioEl = (
    <audio
      ref={audioRef}
      className="hidden"
      preload="auto"
      onLoadedMetadata={(e) => {
        const a = e.currentTarget;
        const d = Number.isFinite(a.duration) ? a.duration : 0;
        setDur(d);
        const again = live.current.seekTo;
        live.current.seekTo = null;
        if (again != null) {
          a.currentTime = Math.min(again, Math.max(0, d - 0.2));
          return;
        }
        const from = resumeAt(readResume(live.current.trackId), d);
        if (from > 0) {
          a.currentTime = from;
          setT(from);
          setResumed(from);
          setTimeout(() => setResumed((r) => (r === from ? null : r)), 8000);
        }
      }}
      onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
      onProgress={(e) => {
        const b = e.currentTarget.buffered;
        if (b.length) setBuffered(b.end(b.length - 1));
      }}
      onWaiting={() => setLoading(true)}
      onCanPlay={() => setLoading(false)}
      onPlaying={() => {
        setLoading(false);
        setError(null);
        live.current.retried = 0; // it plays: a later failure gets its own fresh link
      }}
      onTimeUpdate={(e) => {
        const a = e.currentTarget;
        const cur = a.currentTime;
        if (loopOn && loopA != null && loopB != null && loopB > loopA && cur >= loopB) {
          a.currentTime = loopA;
          setT(loopA);
          return;
        }
        setT(cur);
        if (Math.abs(cur - live.current.savedAt) >= 5) {
          live.current.savedAt = cur;
          if (live.current.trackId) writeResume(live.current.trackId, cur);
          try {
            if ("mediaSession" in navigator && Number.isFinite(a.duration)) navigator.mediaSession.setPositionState({ duration: a.duration, playbackRate: a.playbackRate, position: Math.min(cur, a.duration) });
          } catch {
            /* a position the device will not take */
          }
        }
      }}
      onPause={(e) => {
        setPaused(true);
        const a = e.currentTarget;
        if (live.current.trackId && a.currentTime > 0 && !a.ended) writeResume(live.current.trackId, a.currentTime);
      }}
      onPlay={() => setPaused(false)}
      onEnded={(e) => {
        const a = e.currentTarget;
        clearResume(live.current.trackId);
        const again = (from: number) => {
          a.currentTime = from;
          setT(from);
          void a.play().catch(() => setPaused(true));
        };
        if (loopOn && loopA != null && loopB != null && loopB > loopA) return again(loopA);
        if (stopAfter) {
          setStopAfter(false);
          setPaused(true);
          say("Stopped after this track, as asked");
          return;
        }
        // repeating one track restarts it here: no new link to fetch, and no extra listen counted
        if (repeat === "one") return again(0);
        setPaused(true);
        void playNeighbour(1, true);
      }}
      onError={(e) => {
        const a = e.currentTarget;
        if (!a.getAttribute("src") || !live.current.trackId) return;
        // the usual cause an hour in: the link has run out. Get a new one once, and carry on from the same spot.
        if (live.current.retried < 1) {
          live.current.retried += 1;
          live.current.seekTo = a.currentTime > 1 ? a.currentTime : null;
          void refreshPlayingUrl().then((fresh) => {
            if (!fresh) {
              setLoading(false);
              setPaused(true);
              setError("This track did not load.");
            }
          });
          return;
        }
        setLoading(false);
        setPaused(true);
        setError("This track will not play. The file may be damaged, or in a format this device cannot play.");
      }}
    />
  );

  if (!playing) return <>{audioEl}</>;

  const order = playOrder(playing.queue, shuffle, shuffleSeed, shuffleFrom ?? undefined);
  const at = order.indexOf(playing.trackId);
  const byId = new Map(playing.tracks.map((tr) => [tr.id, tr]));
  const loopReady = loopA != null && loopB != null && loopB > loopA;
  const shown = scrub ?? t;
  const pct = (v: number) => (dur > 0 ? `${Math.min(100, Math.max(0, (v / dur) * 100))}%` : "0%");
  const remaining = order.slice(at + 1).reduce((sum, id) => sum + (byId.get(id)?.duration ?? 0), Math.max(0, dur - t));

  const fromPointer = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width))) * dur;
  };

  const saveCues = (nextCues: CueNote[]) => {
    setCues(nextCues);
    if (!writeCues(playing.trackId, nextCues)) say("This device is not saving notes (storage is off or full)");
  };

  const seekBar = (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Position in the track"
      aria-valuemin={0}
      aria-valuemax={Math.round(dur)}
      aria-valuenow={Math.round(shown)}
      aria-valuetext={`${fmtClock(shown)} of ${fmtClock(dur || null)}`}
      data-cut-seek
      className={cn("group relative flex h-7 cursor-pointer touch-none items-center rounded-full max-md:h-9", focusRing)}
      onPointerDown={(e) => {
        if (!dur) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setScrub(fromPointer(e.clientX, e.currentTarget));
      }}
      onPointerMove={(e) => {
        if (!dur) return;
        const time = fromPointer(e.clientX, e.currentTarget);
        if (scrub != null) setScrub(time);
        if (e.pointerType === "mouse") setHover({ x: e.clientX - e.currentTarget.getBoundingClientRect().left, at: time });
      }}
      onPointerUp={() => {
        if (scrub != null) seekTo(scrub);
        setScrub(null);
      }}
      onPointerCancel={() => setScrub(null)}
      onPointerLeave={() => setHover(null)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 15 : 5;
        const jump: Record<string, number> = { ArrowLeft: t - step, ArrowDown: t - step, ArrowRight: t + step, ArrowUp: t + step, PageDown: t - 30, PageUp: t + 30, Home: 0, End: dur };
        if (!(e.key in jump)) return;
        e.preventDefault();
        seekTo(jump[e.key]);
      }}
    >
      <div className="relative h-1.5 w-full rounded-full bg-white/12 transition-[height] group-hover:h-2 motion-reduce:transition-none">
        <div className="absolute inset-y-0 left-0 rounded-full bg-white/15" style={{ width: pct(buffered) }} />
        {loopReady && <div className="absolute inset-y-0 bg-[#c4a574]/35" style={{ left: pct(loopA!), width: `calc(${pct(loopB!)} - ${pct(loopA!)})` }} data-loop-range />}
        <div className="absolute inset-y-0 left-0 rounded-full bg-[#c4a574]" style={{ width: pct(shown) }} data-cut-progress />
        {cues.map((c) => (
          <span key={c.id} className="absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f4f1ea]/70" style={{ left: pct(c.at) }} data-cue-mark />
        ))}
        {loopA != null && dur > 0 && <span className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#c4a574]" style={{ left: pct(loopA) }} />}
        {loopB != null && dur > 0 && <span className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e8d5b0]" style={{ left: pct(loopB) }} />}
        <span
          className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f4f1ea] shadow transition-transform motion-reduce:transition-none", scrub != null ? "scale-125" : "scale-0 group-hover:scale-100 group-focus-visible:scale-100 max-md:scale-100")}
          style={{ left: pct(shown) }}
        />
      </div>
      {hover && scrub == null && (
        <span className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded-md bg-black/85 px-1.5 py-0.5 text-[11px] tabular-nums text-[#f4f1ea]" style={{ left: hover.x }}>
          {fmtClock(hover.at)}
        </span>
      )}
    </div>
  );

  const playButton = (big: boolean) => (
    <button
      type="button"
      onClick={toggle}
      aria-label={paused ? "Play" : "Pause"}
      title={paused ? "Play (Space)" : "Pause (Space)"}
      data-cut-play
      data-state={paused ? "paused" : "playing"}
      className={cn("grid shrink-0 place-items-center rounded-full bg-[#c4a574] text-black transition hover:bg-[#d4b888] active:scale-95 motion-reduce:transition-none", big ? "size-14" : "size-11", focusRing)}
    >
      {loading && !paused ? <Spinner className={big ? "size-5" : "size-4"} /> : paused ? <Play className={cn("fill-current", big ? "size-5 translate-x-px" : "size-4 translate-x-px")} /> : <Pause className={cn("fill-current", big ? "size-5" : "size-4")} />}
    </button>
  );

  return (
    <>
    {audioEl}
    <div ref={barRef} className="absolute inset-x-0 bottom-0 z-20 border-t border-white/[0.08] bg-[#14110e] px-4 pt-2 pb-safe-3" data-cut-player data-expanded={expanded}>
      {resumed != null && (
        <button
          type="button"
          onClick={() => (seekTo(0), setResumed(null), clearResume(playing.trackId))}
          className={cn("absolute bottom-full left-1/2 mb-2 min-h-9 -translate-x-1/2 animate-fade rounded-full border border-[#c4a574]/40 bg-[#221c14] px-4 text-xs font-semibold whitespace-nowrap text-[#c4a574] shadow-lg hover:bg-[#2b2419] max-md:min-h-11 motion-reduce:animate-none", focusRing)}
          data-cut-startover
        >
          Picked up at {fmtClock(resumed)}. Start over
        </button>
      )}
      <div className="mx-auto max-w-2xl">
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>

        {expanded ? (
          <>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => untitledGo({ view: "project", id: playing.projectId })} className={cn("flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg text-left", focusRing)} title="Open this cut" data-cut-now>
                <span className="block truncate text-sm font-semibold text-[#f4f1ea]">{playing.title}</span>
                <span className="block truncate text-xs text-[#8a8478]">
                  {status || `${playing.projectTitle ? `${playing.projectTitle}, ` : ""}track ${Math.max(1, at + 1)} of ${order.length}`}
                </span>
              </button>
              <IconBtn label="Make the player smaller" size="sm" onClick={() => setPlayerExpanded(false)} data-cut-collapse>
                <ChevronDown className="size-4.5" />
              </IconBtn>
              <IconBtn label="Close the player" size="sm" onClick={closePlayer} data-cut-close>
                <X className="size-4.5" />
              </IconBtn>
            </div>

            {seekBar}
            <div className="-mt-1 flex items-center justify-between text-[11px] tabular-nums text-[#8a8478]">
              <span data-cut-time>{fmtClock(shown)}</span>
              {/* a tap target this small is for a mouse only: phones just show the length */}
              <button type="button" onClick={() => setShowLeft((v) => !v)} className={cn("rounded px-1 max-md:hidden", focusRing)} title={showLeft ? "Show the track's length" : "Show the time left"} data-cut-total>
                {showLeft ? `-${fmtClock(Math.max(0, dur - shown))}` : fmtClock(dur || null)}
              </button>
              <span className="md:hidden">{fmtClock(dur || null)}</span>
            </div>

            <div className="mt-0.5 flex items-center justify-between gap-1">
              <IconBtn label={`Queue (${plural(order.length, "track")})`} onClick={() => setSheet("queue")} data-cut-queue>
                <ListMusic className="size-5" />
              </IconBtn>
              <div className="flex items-center gap-1 md:gap-2">
                <IconBtn label="Back 10 seconds" onClick={() => seekTo(seekBy(t, -10, dur))} data-cut-back10>
                  <RotateCcw className="size-4.5" />
                </IconBtn>
                <IconBtn label="Previous track" onClick={previous} data-cut-prev>
                  <SkipBack className="size-5 fill-current" />
                </IconBtn>
                {playButton(true)}
                <IconBtn label="Next track" onClick={next} data-cut-next>
                  <SkipForward className="size-5 fill-current" />
                </IconBtn>
                <IconBtn label="Forward 10 seconds" onClick={() => seekTo(seekBy(t, 10, dur))} data-cut-fwd10>
                  <RotateCw className="size-4.5" />
                </IconBtn>
              </div>
              <IconBtn label={cues.length ? `Notes on this track (${cues.length})` : "Add a note at this moment"} pressed={cues.length > 0} onClick={openNotes} data-cut-notes>
                <StickyNote className="size-5" />
              </IconBtn>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5" data-cut-tools>
              <div className="flex items-center gap-1" role="group" aria-label="Loop a part">
                <button type="button" className={tool(loopA != null)} onClick={() => (loopA != null ? setLoopA(null) : setLoopA(t))} aria-label={loopA != null ? `Clear the loop start (${fmtClock(loopA)})` : "Start the loop here"} title="Loop start ([)" data-cut-loop-a>
                  A{loopA != null ? ` ${fmtClock(loopA)}` : ""}
                </button>
                <button type="button" className={tool(loopB != null)} onClick={() => (loopB != null ? setLoopB(null) : setLoopB(t))} aria-label={loopB != null ? `Clear the loop end (${fmtClock(loopB)})` : "End the loop here"} title="Loop end (])" data-cut-loop-b>
                  B{loopB != null ? ` ${fmtClock(loopB)}` : ""}
                </button>
                <button type="button" className={tool(loopOn)} disabled={!loopReady} aria-pressed={loopOn} onClick={() => setLoopOn(!loopOn)} title={loopReady ? "Loop between A and B (L)" : "Set A and B first"} data-cut-loop>
                  Loop
                </button>
              </div>

              <div className="flex items-center gap-1" role="group" aria-label="Speed">
                <button type="button" className={tool(false)} disabled={rate <= 0.5} onClick={() => setPlaybackRate(stepRate(rate, -1))} aria-label="Slower" title="Slower (,)" data-cut-slower>
                  −
                </button>
                <button type="button" className={tool(rate !== 1)} onClick={() => setPlaybackRate(1)} aria-label={`Speed ${rate}×. Back to normal speed`} title="Back to normal speed" data-cut-rate>
                  {rate}×
                </button>
                <button type="button" className={tool(false)} disabled={rate >= 2} onClick={() => setPlaybackRate(stepRate(rate, 1))} aria-label="Faster" title="Faster (.)" data-cut-faster>
                  +
                </button>
              </div>

              <div className="flex items-center">
                <IconBtn label={`${REPEAT_LABEL[repeat]}. Change`} size="sm" pressed={repeat !== "off"} onClick={() => say(REPEAT_LABEL[cycleRepeat()])} data-cut-repeat data-mode={repeat}>
                  {repeat === "one" ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
                </IconBtn>
                <IconBtn label={shuffle ? "Shuffle is on" : "Shuffle is off"} size="sm" pressed={shuffle} onClick={() => (setShuffle(!shuffle), say(shuffle ? "Shuffle off" : "Shuffle on"))} data-cut-shuffle>
                  <Shuffle className="size-4" />
                </IconBtn>
              </div>

              {!noVolume && (
                <div className="flex items-center gap-1" data-cut-volume>
                  <IconBtn label={muted ? "Turn the sound on" : "Mute"} size="sm" pressed={muted} onClick={() => setMuted(!muted)} data-cut-mute>
                    {muted || volume === 0 ? <VolumeX className="size-4" /> : volume < 0.5 ? <Volume1 className="size-4" /> : <Volume2 className="size-4" />}
                  </IconBtn>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={muted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="Volume"
                    aria-valuetext={`${Math.round((muted ? 0 : volume) * 100)}%`}
                    className="h-1.5 w-20 cursor-pointer accent-[#c4a574] md:w-24"
                  />
                </div>
              )}

              <IconBtn label="Keyboard shortcuts" size="sm" className="ml-auto max-md:hidden" onClick={() => setSheet("keys")} data-cut-keys>
                <Keyboard className="size-4" />
              </IconBtn>
            </div>
          </>
        ) : (
          <div data-cut-mini>
            <div className="-mt-1">{seekBar}</div>
            <div className="flex items-center gap-2">
              {playButton(false)}
              <button type="button" onClick={() => untitledGo({ view: "project", id: playing.projectId })} className={cn("flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg text-left", focusRing)} title="Open this cut" data-cut-now>
                <span className="block truncate text-sm font-semibold text-[#f4f1ea]">{playing.title}</span>
                <span className="block truncate text-xs tabular-nums text-[#8a8478]">{status || `${fmtClock(shown)} of ${fmtClock(dur || null)}`}</span>
              </button>
              <IconBtn label="Next track" onClick={next} data-cut-next>
                <SkipForward className="size-5 fill-current" />
              </IconBtn>
              <IconBtn label="Show all the player's controls" onClick={() => setPlayerExpanded(true)} data-cut-expand>
                <ChevronUp className="size-5" />
              </IconBtn>
              <IconBtn label="Close the player" onClick={closePlayer} data-cut-close>
                <X className="size-5" />
              </IconBtn>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-2 flex items-center gap-2 rounded-xl bg-[#d98a8a]/10 px-3 py-2 text-xs text-[#eaa9a9]" data-cut-error>
            <span className="min-w-0 flex-1">{error}</span>
            <Btn
              variant="outline"
              onClick={() => {
                live.current.retried = 0;
                live.current.seekTo = t > 1 ? t : null;
                setError(null);
                setLoading(true);
                void refreshPlayingUrl().then((fresh) => {
                  if (!fresh) {
                    setLoading(false);
                    setError("Still not loading. Check the connection, or upload the track again.");
                  }
                });
              }}
            >
              Try again
            </Btn>
          </div>
        )}
      </div>

      <CutSheet
        open={sheet === "queue"}
        title={playing.projectTitle ? `Queue: ${playing.projectTitle}` : "Queue"}
        onClose={() => setSheet(null)}
        testId="cut-queue-sheet"
        footer={
          <label className="mr-auto flex min-h-9 cursor-pointer items-center gap-2 text-xs text-[#cfc8ba]">
            <input type="checkbox" className="size-4 accent-[#c4a574]" checked={stopAfter} onChange={(e) => setStopAfter(e.target.checked)} data-cut-stopafter />
            Stop after this track
          </label>
        }
      >
        <p className="mb-2 text-xs text-[#8a8478]">
          {plural(order.length, "track")}
          {remaining > 0 ? `, about ${fmtLength(remaining)} left` : ""}
          {shuffle ? ", shuffled" : ""}
        </p>
        <ol className="-mx-2 space-y-0.5">
          {order.map((id, i) => {
            const tr = byId.get(id);
            if (!tr) return null;
            const current = id === playing.trackId;
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-current={current ? "true" : undefined}
                  onClick={() => (current ? toggle() : void playFromQueue(id))}
                  className={cn("flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-left text-sm", current ? "bg-[#c4a574]/14 text-[#c4a574]" : "text-[#f4f1ea] hover:bg-white/[0.06]", focusRing)}
                  data-queue-item={id}
                >
                  <span className="w-6 text-right text-xs tabular-nums text-[#8a8478]">{trackNumber(i + 1)}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{tr.title}</span>
                  <span className="text-xs tabular-nums text-[#8a8478]">{current && !paused ? "Playing" : fmtClock(tr.duration)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </CutSheet>

      <CutSheet
        open={sheet === "notes"}
        title={`Notes: ${playing.title}`}
        onClose={() => setSheet(null)}
        testId="cut-notes-sheet"
        footer={
          cues.length > 0 ? (
            <Btn variant="outline" onClick={() => void copyOut(cuesText(playing.title, cues), "Notes copied")} data-cue-copy>
              Copy all notes
            </Btn>
          ) : undefined
        }
      >
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!noteText.trim()) return;
            saveCues(addCue(cues, noteAt, noteText, crypto.randomUUID()));
            setNoteText("");
            setNoteAt(audioRef.current?.currentTime ?? noteAt);
          }}
        >
          <label className="min-w-0 flex-1 text-xs text-[#8a8478]">
            Note at {fmtClock(noteAt)}
            <input value={noteText} onChange={(e) => setNoteText(e.target.value.slice(0, 200))} placeholder="The hat comes in late" data-autofocus enterKeyHint="done" className={cn(inputClass, "mt-1.5")} data-cue-input />
          </label>
          <Btn variant="primary" submit disabled={!noteText.trim()} className="mb-0.5" data-cue-add>
            Add
          </Btn>
        </form>
        <p className="mt-2 text-[11px] text-[#8a8478]">Notes are kept on this device only. Copy them to send them on.</p>
        {cues.length === 0 ? (
          <p className="mt-5 text-sm text-[#8a8478]">No notes on this track yet.</p>
        ) : (
          <ul className="-mx-2 mt-3 space-y-0.5">
            {cues.map((c) => (
              <li key={c.id} className="flex items-center gap-1 rounded-xl pl-2 hover:bg-white/[0.04]" data-cue={c.id}>
                <button type="button" onClick={() => (seekTo(c.at), setSheet(null))} className={cn("flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left text-sm", focusRing)} title="Go to this moment">
                  <span className="w-11 shrink-0 font-semibold tabular-nums text-[#c4a574]">{fmtClock(c.at)}</span>
                  <span className="min-w-0 flex-1 break-words text-[#f4f1ea]">{c.text}</span>
                </button>
                <IconBtn label={`Delete the note at ${fmtClock(c.at)}`} size="sm" tone="danger" onClick={() => saveCues(removeCue(cues, c.id))}>
                  <Trash2 className="size-4" />
                </IconBtn>
              </li>
            ))}
          </ul>
        )}
      </CutSheet>

      <CutSheet open={sheet === "keys"} title="Keyboard shortcuts" onClose={() => setSheet(null)} testId="cut-keys-sheet">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {PLAYER_KEYS.map((row) => (
            <div key={row.keys} className="contents">
              <dt className="font-semibold whitespace-nowrap text-[#c4a574]">{row.keys}</dt>
              <dd className="text-[#cfc8ba]">{row.does}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-[#8a8478]">The keys rest while you are typing or a sheet like this one is open.</p>
      </CutSheet>
    </div>
    </>
  );
}
