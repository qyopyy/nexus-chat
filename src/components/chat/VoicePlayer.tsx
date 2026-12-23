"use client";

import { useEffect, useRef, useState } from "react";
import { Captions, Copy, Pause, Play, Share2 } from "lucide-react";
import { toast } from "@/store/app";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { isFlat, parseVoiceName } from "@/lib/voiceWave";
import { fetchTranscripts, localTranscript, saveLocalTranscript, setServerTranscript, takePendingTranscript } from "@/lib/voiceTranscript";

const BARS = 36;
const cache = new Map<string, { peaks: number[]; duration: number }>();
let current: HTMLAudioElement | null = null;

function seeded(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return Array.from({ length: BARS }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177) + i;
    return 0.25 + ((h >>> 0) % 1000) / 1400;
  });
}

async function analyse(url: string) {
  const hit = cache.get(url);
  if (hit) return hit;
  const buf = await (await fetch(url)).arrayBuffer();
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const audio = await ctx.decodeAudioData(buf);
    const data = audio.getChannelData(0);
    const step = Math.floor(data.length / BARS) || 1;
    const peaks: number[] = [];
    for (let b = 0; b < BARS; b++) {
      let sum = 0;
      for (let i = b * step; i < (b + 1) * step && i < data.length; i += 16) sum += Math.abs(data[i]);
      peaks.push(sum / (step / 16));
    }
    const max = Math.max(...peaks, 0.0001);
    const res = { peaks: peaks.map((p) => Math.max(0.12, p / max)), duration: audio.duration };
    // a silent or broken decode must not be shown or remembered as the waveform
    if (isFlat(res.peaks) || !isFinite(res.duration) || res.duration <= 0) throw new Error("flat waveform");
    cache.set(url, res);
    return res;
  } finally {
    void ctx.close();
  }
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function VoicePlayer({ url, mine, seed, name }: { url: string; mine: boolean; seed: string; name?: string | null }) {
  const baked = parseVoiceName(name);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [peaks, setPeaks] = useState<number[]>(() => baked?.peaks ?? cache.get(url)?.peaks ?? seeded(seed));
  const [duration, setDuration] = useState(baked?.duration ?? cache.get(url)?.duration ?? 0);
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const bar = useRef<HTMLDivElement>(null);
  // Voice-note transcript (slate 2026-12-23): captured live on the sender's
  // device at record time, stored on the message, readable + searchable.
  const [tx, setTx] = useState<string | null>(() => localTranscript(seed));
  const [txOpen, setTxOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    // my own just-sent note: claim the transcript the recorder stashed
    if (mine && name) {
      const pending = takePendingTranscript(name);
      if (pending) {
        saveLocalTranscript(seed, pending);
        setTx(pending);
        void setServerTranscript(seed, pending);
        return;
      }
    }
    if (localTranscript(seed)) return;
    void fetchTranscripts([seed]).then((map) => {
      const found = map.get(seed);
      if (alive && found) {
        saveLocalTranscript(seed, found);
        setTx(found);
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  useEffect(() => {
    // new voice messages already carry their waveform, so there is nothing to wait for
    if (baked) return;
    let alive = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () =>
      analyse(url)
        .then((r) => {
          if (!alive) return;
          setPeaks(r.peaks);
          if (isFinite(r.duration)) setDuration(r.duration);
        })
        .catch(() => {
          // right after upload the file may not be readable yet: try again a few times
          if (alive && ++tries < 4) timer = setTimeout(run, 1200 * tries);
        });
    void run();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, !!baked]);

  useEffect(() => () => audio.current?.pause(), []);

  function el() {
    if (!audio.current) {
      const a = new Audio(url);
      a.preload = "auto";
      a.ontimeupdate = () => setPos(a.currentTime);
      a.onloadedmetadata = () => isFinite(a.duration) && setDuration(a.duration);
      a.onended = () => {
        setPlaying(false);
        setPos(0);
      };
      a.onpause = () => setPlaying(false);
      a.onplay = () => setPlaying(true);
      audio.current = a;
    }
    return audio.current;
  }

  function toggle() {
    const a = el();
    haptic.light();
    if (a.paused) {
      if (current && current !== a) current.pause();
      current = a;
      a.playbackRate = rate;
      void a.play();
    } else a.pause();
  }

  function seek(clientX: number) {
    const r = bar.current?.getBoundingClientRect();
    if (!r || !duration) return;
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const a = el();
    a.currentTime = f * duration;
    setPos(a.currentTime);
  }

  const progress = duration ? pos / duration : 0;
  const on = mine ? "bg-white" : "bg-accent";
  const off = mine ? "bg-white/35" : "bg-sub/45";

  return (
    <div className="w-[min(260px,78vw)] max-w-full min-[400px]:w-[min(260px,62vw)]">
    <div className="flex w-full items-center gap-2 py-0.5 min-[400px]:gap-2.5">
      <button
        onClick={toggle}
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full transition active:scale-90 min-[400px]:size-10",
          mine ? "bg-white text-bubble-me" : "bg-accent text-white",
        )}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
      >
        {playing ? <Pause className="size-4 fill-current min-[400px]:size-[18px]" /> : <Play className="ml-0.5 size-4 fill-current min-[400px]:size-[18px]" />}
      </button>
      <div className="min-w-0 flex-1">
        <div
          ref={bar}
          className="flex h-6 cursor-pointer touch-none items-center gap-[2px] min-[400px]:h-7"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            seek(e.clientX);
          }}
          onPointerMove={(e) => e.buttons && seek(e.clientX)}
        >
          {peaks.map((p, i) => (
            <span key={i} className={cn("flex-1 rounded-full transition-colors", i / BARS < progress ? on : off)} style={{ height: `${Math.round(p * 100)}%`, minHeight: 3 }} />
          ))}
        </div>
        <div className={cn("mt-0.5 flex items-center justify-between text-[10px] tabular-nums min-[400px]:text-[11px]", mine ? "text-white/70" : "text-sub")}>
          <span>{fmt(playing || pos ? pos : duration)}</span>
          <button
            onClick={() => {
              const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
              setRate(next);
              if (audio.current) audio.current.playbackRate = next;
              haptic.select();
            }}
            className={cn("rounded-full px-1.5 text-[10px] leading-4 font-bold", mine ? "bg-white/20" : "bg-white/10")}
          >
            {rate}×
          </button>
        </div>
      </div>
    </div>
    {tx && (
      <div className="mt-1">
        <button
          onClick={() => setTxOpen((o) => !o)}
          className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold", mine ? "bg-white/20 text-white" : "bg-white/10 text-sub hover:text-txt")}
          aria-expanded={txOpen}
        >
          <Captions className="size-3" /> Transcript {txOpen ? "▴" : "▾"}
        </button>
        {txOpen && (
          <>
            <p className={cn("mt-1 text-xs leading-relaxed", mine ? "text-white/85" : "text-txt/85")}>{tx}</p>
            <span className="mt-1 flex gap-1.5">
              <button
                type="button"
                className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold", mine ? "bg-white/20 text-white" : "bg-white/10 text-sub hover:text-txt")}
                onClick={() => {
                  void navigator.clipboard?.writeText(tx).then(
                    () => toast("Transcript copied", "success"),
                    () => toast("Could not copy the transcript", "error"),
                  );
                }}
              >
                <Copy className="size-3" /> Copy
              </button>
              <button
                type="button"
                className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold", mine ? "bg-white/20 text-white" : "bg-white/10 text-sub hover:text-txt")}
                onClick={() => {
                  const share = navigator.share?.({ text: tx }).catch(() => undefined);
                  if (!share) {
                    void navigator.clipboard?.writeText(tx).then(
                      () => toast("Transcript copied — sharing is not available here", "success"),
                      () => toast("Could not share the transcript", "error"),
                    );
                  }
                }}
              >
                <Share2 className="size-3" /> Share
              </button>
            </span>
          </>
        )}
      </div>
    )}
    </div>
  );
}
