"use client";

import { useEffect, useRef, useState } from "react";
import { Music2, Pause, Play } from "lucide-react";
import { useApp } from "@/store/app";
import { usePrefs } from "@/lib/prefs";
import { useAppearance } from "@/store/appearance";
import { connectionHints, effectiveDataSaver } from "@/lib/dataSaver";
import {
  activeLineIndex,
  effectiveGeniusStyle,
  geniusFromAppearance,
  geniusPulse,
  hasGeniusContent,
  type GeniusFrameId,
} from "@/lib/genius";
import { cn } from "@/lib/utils";

const FRAME_CLASS: Record<GeniusFrameId, string> = {
  none: "",
  neon: "genius-frame-neon",
  gold: "genius-frame-gold",
  blood: "genius-frame-blood",
  ice: "genius-frame-ice",
  lights: "genius-frame-lights",
};

/**
 * The Genius page on a profile (1.48.0): the owner's attached song with a
 * player and SYNCED lyrics — the current line highlights and auto-scrolls,
 * clicking a line seeks. Styles animate with the music (analyser level
 * when WebAudio is allowed, timed line-change pulses otherwise);
 * reduced motion / Data Saver collapse to the static Minimal style.
 */
export default function GeniusPanel({ userId }: { userId: string }) {
  const p = useApp((s) => s.profiles[userId]);
  const reduceMotion = usePrefs((s) => s.reduceMotion);
  const saver = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  const genius = geniusFromAppearance(p?.appearance);
  const style = effectiveGeniusStyle(genius.style, { reduceMotion, dataSaver: saver });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<{ ctx: AudioContext; node: AnalyserNode } | null>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [level, setLevel] = useState(0);
  const [lineChangedAt, setLineChangedAt] = useState(0);
  const active = activeLineIndex(genius.lines, time);
  const prevActive = useRef(-1);

  useEffect(() => {
    if (active !== prevActive.current) {
      prevActive.current = active;
      setLineChangedAt(performance.now());
      if (active >= 0) {
        lineRefs.current[active]?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
      }
    }
  }, [active, reduceMotion]);

  // Energy meter: analyser level when available, timed pulse otherwise.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const buf = new Uint8Array(256);
    const tick = () => {
      const an = analyserRef.current;
      let analyserLevel: number | null = null;
      if (an) {
        an.node.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += Math.abs(buf[i] - 128) / 128;
        analyserLevel = Math.min(1, (sum / buf.length) * 3);
      }
      setLevel(geniusPulse({ sinceLineChangeMs: performance.now() - lineChangedAt, analyserLevel }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, lineChangedAt]);

  if (!p || !hasGeniusContent(genius)) return null;

  const hookAnalyser = () => {
    const el = audioRef.current;
    if (!el || analyserRef.current) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const src = ctx.createMediaElementSource(el);
      const node = ctx.createAnalyser();
      node.fftSize = 512;
      src.connect(node);
      node.connect(ctx.destination);
      analyserRef.current = { ctx, node };
    } catch {
      /* WebAudio not available / CORS-tainted: timed pulses take over. */
    }
  };

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      hookAnalyser();
      void analyserRef.current?.ctx.resume().catch(() => {});
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const seek = (t: number | null) => {
    const el = audioRef.current;
    if (!el || t == null) return;
    el.currentTime = t;
    setTime(t);
    if (el.paused) void el.play().catch(() => {});
  };

  return (
    <div className="mb-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase">
        <Music2 className="size-3.5" /> Genius
        {genius.songTitle && (
          <span className="ml-auto max-w-[60%] truncate font-semibold normal-case">
            {genius.songTitle}
            {genius.songArtist ? ` — ${genius.songArtist}` : ""}
          </span>
        )}
      </div>
      <div className={cn("genius-stage", style.stageClass, FRAME_CLASS[genius.frame])}>
        {genius.songUrl && (
          <div className="mb-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause profile song" : "Play profile song"}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-black shadow transition hover:scale-105 active:scale-95"
            >
              {playing ? <Pause className="size-5 fill-current" /> : <Play className="ml-0.5 size-5 fill-current" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden>
                <div className="h-full rounded-full bg-white/85 transition-[width] duration-150" style={{ width: `${Math.round(level * 100)}%` }} />
              </div>
              <div className="mt-1 text-[11px] opacity-75">{style.name} · lyrics sync to the song</div>
            </div>
            <audio
              ref={audioRef}
              src={genius.songUrl}
              crossOrigin="anonymous"
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onEnded={() => setPlaying(false)}
            />
          </div>
        )}
        {genius.lines.length > 0 ? (
          <div className="max-h-64 overflow-y-auto overscroll-contain pr-1">
            {genius.lines.map((l, i) => (
              <div
                key={i}
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
                onClick={() => seek(l.t)}
                className={cn("genius-line text-[15px] leading-snug", i === active && style.activeClass, i !== active && "opacity-75")}
                title={l.t != null ? "Tap to play from here" : undefined}
              >
                {l.text}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm opacity-75">No lyrics yet.</p>
        )}
      </div>
    </div>
  );
}
