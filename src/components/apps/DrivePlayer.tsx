"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, Gauge, Headphones, ListMusic, Maximize2, Pause, Play, Printer, Repeat, Repeat1, Share2, Shuffle, SlidersHorizontal, Timer, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { fmtBytes, type VaultFile } from "@/lib/protect";
import { isHls, isLossless, playableKind } from "@/lib/driveFolders";
import { nextTrackPos, prevTrackPos, shuffledOrder, type RepeatMode } from "@/lib/driveRound2";
import { downsamplePeaks } from "@/lib/driveMega";
import { toast } from "@/store/app";
import { offlineUrl } from "@/lib/driveOffline";
import { parseTrackIdentity } from "@/lib/driveLyrics";
import { DriveLyrics } from "@/components/drive/DriveLyrics";
import { cleanRate, loadDriveTrioSettings, saveDriveTrioSettings } from "@/lib/driveTrio";
import { DriveThumb } from "@/components/drive/DrivePieces";

import DrivePhotoPresets from "./DrivePhotoPresets";

export type PlayItem = { kind: "file"; f: VaultFile } | { kind: "url"; url: string; name: string; media: "video" | "audio" };

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const POS = "nexus.drive.pos.v1";
const readPos = (id: string) => {
  try {
    return Number(JSON.parse(localStorage.getItem(POS) ?? "{}")[id]) || 0;
  } catch {
    return 0;
  }
};
const writePos = (id: string, t: number | null) => {
  try {
    const m = JSON.parse(localStorage.getItem(POS) ?? "{}");
    if (t == null) delete m[id];
    else m[id] = Math.floor(t);
    const keys = Object.keys(m);
    if (keys.length > 300) delete m[keys[0]!];
    localStorage.setItem(POS, JSON.stringify(m));
  } catch {
    /* ignore */
  }
};
const clock = (s: number) => {
  if (!Number.isFinite(s)) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = Math.floor(s % 60);
  return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(x).padStart(2, "0")}`;
};

// ------------------------------------------------------------------ playlists (1.69.0)
// The player remounts for every track (DriveApp keys it by file id), so
// shuffle / repeat / play-order live in module state, with the two prefs
// also persisted. The order is rebuilt whenever the queue signature
// changes; toggling shuffle re-rolls around the current track.
type PlayPrefs = { shuffle: boolean; repeat: RepeatMode; order: number[]; sig: string; crossfade: boolean; eq: string };
const PREFS_KEY = "nexus.drive.playprefs.v1";
const playPrefs: PlayPrefs = (() => {
  let shuffle = false;
  let repeat: RepeatMode = "off";
  let crossfade = false;
  let eq = "flat";
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as { shuffle?: unknown; repeat?: unknown; crossfade?: unknown; eq?: unknown };
    shuffle = raw.shuffle === true;
    if (raw.repeat === "all" || raw.repeat === "one") repeat = raw.repeat;
    crossfade = raw.crossfade === true;
    if (typeof raw.eq === "string" && ["flat", "bass", "vocal", "treble"].includes(raw.eq)) eq = raw.eq;
  } catch {
    /* ignore */
  }
  return { shuffle, repeat, order: [], sig: "", crossfade, eq };
})();
function persistPrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ shuffle: playPrefs.shuffle, repeat: playPrefs.repeat, crossfade: playPrefs.crossfade, eq: playPrefs.eq }));
  } catch {
    /* ignore */
  }
}

// EQ presets (v1.72.0): three WebAudio biquads — low shelf / mid peak /
// high shelf — engaged only when the user picks a non-Flat preset.
const EQ_PRESETS: { id: string; label: string; low: number; mid: number; high: number }[] = [
  { id: "flat", label: "Flat", low: 0, mid: 0, high: 0 },
  { id: "bass", label: "Bass", low: 8, mid: 0, high: -2 },
  { id: "vocal", label: "Vocal", low: -2, mid: 5, high: 1 },
  { id: "treble", label: "Treble", low: -2, mid: 0, high: 8 },
];
const SLEEP_OPTIONS = [0, 15, 30, 45, 60];
/** The effective play order for `list`, (re)built when the queue or shuffle changes. */
function ensureOrder(list: VaultFile[], currentIdx: number): number[] {
  const sig = list.map((f) => f.id).join(",");
  if (playPrefs.sig !== sig || playPrefs.order.length !== list.length) {
    playPrefs.sig = sig;
    if (playPrefs.shuffle && list.length > 1 && currentIdx >= 0) {
      const rest = shuffledOrder(list.length).filter((i) => i !== currentIdx);
      playPrefs.order = [currentIdx, ...rest];
    } else {
      playPrefs.order = list.map((_, i) => i);
    }
  }
  return playPrefs.order;
}

/**
 * Streams straight from storage: the browser asks for byte ranges, so playback starts at once and
 * seeking works without downloading the whole file. If the file is kept offline, that copy is played instead.
 */
/** Print an image or PDF with a clean layout (v1.72.0): a hidden iframe holds
 *  just the file — no app chrome — and the browser's print flow takes it. */
function printMedia(src: string, isPdf: boolean, title: string) {
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.setAttribute("aria-hidden", "true");
  document.body.appendChild(frame);
  const cleanup = () => setTimeout(() => frame.remove(), 60_000);
  if (isPdf) {
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        /* the PDF viewer may block programmatic print; the tab fallback below still helps */
        window.open(src, "_blank");
      }
      cleanup();
    };
    frame.src = src;
  } else {
    const doc = frame.contentDocument;
    if (!doc) {
      frame.remove();
      return;
    }
    doc.open();
    doc.write(`<!doctype html><title>${title.replace(/</g, "")}</title><style>@page{margin:12mm}body{margin:0;display:grid;place-items:center}img{max-width:100%;max-height:100vh;object-fit:contain}</style><img src="${src}" onload="setTimeout(()=>{window.focus();window.print()},50)">`);
    doc.close();
    cleanup();
  }
}

/** PDF preview (v1.72.0): pdf.js renders the current page, a thumbnails rail
 *  jumps between pages, and a page box jumps directly. Falls back to the
 *  browser's built-in viewer (plain iframe) when pdf.js can't parse it. */
function PdfPreview({ src, name }: { src: string; name: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<import("pdfjs-dist").PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [jump, setJump] = useState("");

  useEffect(() => {
    let dead = false;
    let task: import("pdfjs-dist").PDFDocumentLoadingTask | null = null;
    void (async () => {
      try {
        const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
        const { loadPdfjs } = await import("@/lib/pdfjs");
        const pdfjs = await loadPdfjs();
        task = pdfjs.getDocument({ data: bytes.slice() });
        const loaded = await task.promise;
        if (dead) return;
        setDoc(loaded);
        setPages(loaded.numPages);
        // thumbnails, capped so a huge document can't stall the tab
        const urls: string[] = [];
        const cap = Math.min(loaded.numPages, 60);
        for (let i = 1; i <= cap; i++) {
          if (dead) return;
          const p = await loaded.getPage(i);
          const vp = p.getViewport({ scale: 0.18 });
          const c = document.createElement("canvas");
          c.width = Math.ceil(vp.width);
          c.height = Math.ceil(vp.height);
          await p.render({ canvas: c, viewport: vp }).promise;
          urls.push(c.toDataURL("image/jpeg", 0.6));
          if (i % 6 === 0) setThumbs([...urls]);
        }
        if (!dead) setThumbs(urls);
      } catch {
        if (!dead) setFailed(true);
      }
    })();
    return () => {
      dead = true;
      void task?.destroy().catch(() => {});
    };
  }, [src]);

  useEffect(() => {
    if (!doc || !canvasRef.current) return;
    let dead = false;
    void (async () => {
      const p = await doc.getPage(page);
      if (dead || !canvasRef.current) return;
      const base = p.getViewport({ scale: 1 });
      const scale = Math.min(2, 900 / base.width);
      const vp = p.getViewport({ scale });
      const c = canvasRef.current;
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      await p.render({ canvas: c, viewport: vp }).promise;
    })();
    return () => {
      dead = true;
    };
  }, [doc, page]);

  if (failed) return <iframe src={src} title={name} className="h-[78dvh] w-full rounded-2xl bg-white" />;
  return (
    <div>
      <div className="grid max-h-[70dvh] place-items-center overflow-auto rounded-2xl bg-white/95 p-2">
        {doc ? (
          <canvas ref={canvasRef} className="max-w-full shadow" aria-label={`Page ${page} of ${pages}`} />
        ) : (
          <p className="p-10 text-sm text-zinc-500">Rendering the PDF…</p>
        )}
      </div>
      {doc && pages > 0 && (
        <>
          <div className="mt-2 flex items-center justify-center gap-2 text-xs">
            <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="rounded-full bg-white/10 px-3 py-1.5 font-bold disabled:opacity-30">
              ← Prev
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const n = Number(jump);
                if (Number.isFinite(n)) setPage(Math.min(pages, Math.max(1, Math.floor(n))));
                setJump("");
              }}
              className="inline-flex items-center gap-1"
            >
              <input value={jump} onChange={(e) => setJump(e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder={String(page)} inputMode="numeric" aria-label="Jump to page" className="w-14 rounded-lg bg-white/10 px-2 py-1.5 text-center font-bold outline-none" />
              <span className="text-white/60">/ {pages}</span>
              <button type="submit" className="rounded-full bg-white/10 px-3 py-1.5 font-bold">
                Go
              </button>
            </form>
            <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} className="rounded-full bg-white/10 px-3 py-1.5 font-bold disabled:opacity-30">
              Next →
            </button>
          </div>
          {thumbs.length > 1 && (
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Page thumbnails">
              {thumbs.map((t, i) => (
                <button key={i} onClick={() => setPage(i + 1)} aria-label={`Page ${i + 1}`} aria-current={page === i + 1 || undefined} className={cn("shrink-0 overflow-hidden rounded-md ring-2", page === i + 1 ? "ring-[#7c5cff]" : "opacity-60 ring-transparent hover:opacity-100")}>
                  <img src={t} alt="" className="h-16 w-auto" />
                </button>
              ))}
              {pages > thumbs.length && <span className="self-center px-2 text-[11px] text-white/50">Thumbnails stop at page {thumbs.length} of {pages} — use the page box to jump further.</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function DrivePlayer({ item, list, onPick, onClose, onShare, onSavedCopy, coverUrl, allFiles }: { item: PlayItem; list: VaultFile[]; onPick: (f: VaultFile) => void; onClose: () => void; onShare?: (f: VaultFile) => void; onSavedCopy: (f: VaultFile) => void; /** cover art for audio files (Drive cover sidecar, 1.57.0) */ coverUrl?: string | null; /** every Drive file (lyrics sidecar lookup); defaults to the play queue */ allFiles?: VaultFile[] }) {
  const f = item.kind === "file" ? item.f : null;
  const name = item.kind === "file" ? item.f.title?.trim() || item.f.name : item.name;
  const media = item.kind === "file" ? playableKind(item.f.name, item.f.mime) : item.media;
  const id = f?.id ?? null;
  const [src, setSrc] = useState<string | null>(item.kind === "url" ? item.url : null);
  const [mode, setMode] = useState<"stream" | "offline">("stream");
  const [err, setErr] = useState("");
  // Trio (1.84.0): playback speed now persists on this device (trio settings).
  const [speed, setSpeedState] = useState(() => loadDriveTrioSettings().rate);
  const setSpeed = (v: number) => {
    const rate = cleanRate(v);
    setSpeedState(rate);
    saveDriveTrioSettings({ ...loadDriveTrioSettings(), rate });
  };
  const [, setPrefsTick] = useState(0);
  const [showList, setShowList] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState({ cur: 0, dur: 0, buf: 0 });
  const el = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const lastSave = useRef(0);
  const blob = useRef<string | null>(null);
  // v1.72.0: waveform peaks, sleep timer, EQ graph, crossfade
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [sleepMin, setSleepMin] = useState(0);
  const sleepTimer = useRef<number | null>(null);
  const eqGraph = useRef<{ ctx: AudioContext; source: MediaElementAudioSourceNode; low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode; forEl: HTMLMediaElement } | null>(null);
  const fadeInNext = useRef(false);

  // find the source: offline copy first, otherwise a long-lived signed link (6 h) so a long film survives seeking
  useEffect(() => {
    setErr("");
    if (item.kind === "url") {
      setSrc(item.url);
      setMode("stream");
      return;
    }
    let dead = false;
    setSrc(null);
    (async () => {
      const off = await offlineUrl(item.f.id);
      if (dead) return off && URL.revokeObjectURL(off);
      if (off) {
        blob.current = off;
        setMode("offline");
        return setSrc(off);
      }
      const { data } = await supabase.storage.from("user-vault").createSignedUrl(item.f.path, 6 * 3600);
      if (dead) return;
      if (!data?.signedUrl) return setErr("Could not open this file.");
      setMode("stream");
      setSrc(data.signedUrl);
    })();
    return () => {
      dead = true;
      if (blob.current) URL.revokeObjectURL(blob.current);
      blob.current = null;
    };
  }, [item]);

  const unsupported = item.kind === "url" && isHls(item.url) && typeof document !== "undefined" && !document.createElement("video").canPlayType("application/vnd.apple.mpegurl");

  useEffect(() => {
    const m = el.current;
    if (!m) return;
    m.playbackRate = speed;
  }, [speed, src]);

  // Waveform peaks (v1.72.0): decode the audio once (≤ 60 MB), cache the
  // 96-bucket peaks on this device. Any failure leaves the plain bar.
  useEffect(() => {
    setPeaks(null);
    if (!f || media !== "audio" || !src || f.bytes > 60 * 1024 * 1024) return;
    let dead = false;
    const cacheKey = `nexus.drive.peaks.v1.${f.id}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) ?? "null") as number[] | null;
      if (cached?.length) {
        setPeaks(cached);
        return;
      }
    } catch {
      /* ignore */
    }
    void (async () => {
      try {
        const buf = await (await fetch(src)).arrayBuffer();
        const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AC();
        const audio = await ctx.decodeAudioData(buf);
        const p = downsamplePeaks(audio.getChannelData(0), 96);
        void ctx.close().catch(() => {});
        if (dead) return;
        setPeaks(p);
        try {
          localStorage.setItem(cacheKey, JSON.stringify(p));
        } catch {
          /* ignore */
        }
      } catch {
        /* plain progress bar stays */
      }
    })();
    return () => {
      dead = true;
    };
  }, [f, media, src]);

  // EQ (v1.72.0): build the graph lazily for the current element; a stream
  // that isn't CORS-clean would go silent through WebAudio, so failures
  // fall back to a plain note and the preset resets to Flat.
  const applyEq = useCallback(
    (presetId: string) => {
      playPrefs.eq = presetId;
      persistPrefs();
      setPrefsTick((n) => n + 1);
      const preset = EQ_PRESETS.find((p) => p.id === presetId) ?? EQ_PRESETS[0]!;
      const m = el.current;
      if (!m) return;
      try {
        let g = eqGraph.current;
        if (!g || g.forEl !== m) {
          const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = g?.ctx ?? new AC();
          const source = ctx.createMediaElementSource(m);
          const low = ctx.createBiquadFilter();
          low.type = "lowshelf";
          low.frequency.value = 200;
          const mid = ctx.createBiquadFilter();
          mid.type = "peaking";
          mid.frequency.value = 1000;
          mid.Q.value = 0.9;
          const high = ctx.createBiquadFilter();
          high.type = "highshelf";
          high.frequency.value = 4000;
          source.connect(low).connect(mid).connect(high).connect(ctx.destination);
          g = { ctx, source, low, mid, high, forEl: m };
          eqGraph.current = g;
        }
        void g.ctx.resume().catch(() => {});
        g.low.gain.value = preset.low;
        g.mid.gain.value = preset.mid;
        g.high.gain.value = preset.high;
      } catch {
        playPrefs.eq = "flat";
        persistPrefs();
        setPrefsTick((n) => n + 1);
        toast("EQ isn't available for this stream — left on Flat", "info");
      }
    },
    [],
  );

  // Re-apply a saved non-Flat EQ when a new track's element mounts.
  useEffect(() => {
    if (src && playPrefs.eq !== "flat" && media === "audio") applyEq(playPrefs.eq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  // Sleep timer (v1.72.0)
  useEffect(() => {
    if (sleepTimer.current) window.clearTimeout(sleepTimer.current);
    if (!sleepMin) return;
    sleepTimer.current = window.setTimeout(() => {
      el.current?.pause();
      setSleepMin(0);
      toast("Sleep timer — playback paused", "info");
    }, sleepMin * 60_000);
    return () => {
      if (sleepTimer.current) window.clearTimeout(sleepTimer.current);
    };
  }, [sleepMin]);

  /** Crossfade (v1.72.0): fade the current track out, then run `next`. */
  const advance = useCallback(
    (next: () => void) => {
      const m = el.current;
      if (!playPrefs.crossfade || !m || media !== "audio") {
        next();
        return;
      }
      fadeInNext.current = true;
      const from = m.volume;
      const started = performance.now();
      const tick = () => {
        const k = Math.min(1, (performance.now() - started) / 1200);
        m.volume = from * (1 - k);
        if (k < 1 && !m.paused) requestAnimationFrame(tick);
        else {
          m.volume = from;
          next();
        }
      };
      requestAnimationFrame(tick);
    },
    [media],
  );

  const onLoaded = () => {
    const m = el.current;
    if (!m || !id) return;
    const p = readPos(id);
    if (p > 5 && p < m.duration - 10) m.currentTime = p; // pick up where you left off
  };
  const onTime = () => {
    const m = el.current;
    if (!m) return;
    const b = m.buffered.length ? m.buffered.end(m.buffered.length - 1) : 0;
    setT({ cur: m.currentTime, dur: m.duration || 0, buf: b });
    if (id && Date.now() - lastSave.current > 5000) {
      lastSave.current = Date.now();
      writePos(id, m.currentTime);
    }
  };
  const idx = f ? list.findIndex((x) => x.id === f.id) : -1;
  const order = idx >= 0 ? ensureOrder(list, idx) : [];
  const pos = idx >= 0 ? order.indexOf(idx) : -1;
  const step = useCallback(
    (d: number) => {
      if (idx < 0 || pos < 0) return;
      const np = d > 0 ? nextTrackPos(order, pos, playPrefs.repeat, false) : prevTrackPos(order, pos);
      if (np >= 0 && order[np] !== undefined) advance(() => onPick(list[order[np]!]!));
    },
    [idx, pos, order, list, onPick, advance],
  );
  const onEnded = () => {
    if (id) writePos(id, null);
    if (playPrefs.repeat === "one" || idx < 0 || pos < 0) return; // native loop handles repeat-one
    const np = nextTrackPos(order, pos, playPrefs.repeat, true);
    if (np >= 0 && order[np] !== undefined) advance(() => onPick(list[order[np]!]!));
  };
  const cycleRepeat = () => {
    playPrefs.repeat = playPrefs.repeat === "off" ? "all" : playPrefs.repeat === "all" ? "one" : "off";
    persistPrefs();
    setPrefsTick((n) => n + 1);
  };
  const toggleShuffle = () => {
    playPrefs.shuffle = !playPrefs.shuffle;
    playPrefs.sig = ""; // force an order rebuild around the current track
    persistPrefs();
    setPrefsTick((n) => n + 1);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const m = el.current;
      if (!m || (e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === " ") (e.preventDefault(), m.paused ? void m.play() : m.pause());
      else if (e.key === "ArrowRight") m.currentTime = Math.min(m.duration || 0, m.currentTime + 5);
      else if (e.key === "ArrowLeft") m.currentTime = Math.max(0, m.currentTime - 5);
      else if (e.key === "m") m.muted = !m.muted;
      else if (e.key === "f" && media === "video") void m.requestFullscreen?.();
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [media, onClose]);

  const download = async () => {
    if (!f) return;
    const { downloadVaultFile } = await import("@/lib/protect");
    await downloadVaultFile(f);
  };

  // Image gallery (1.69.0): every image in the same queue/folder, with a filmstrip.
  const gallery = f && media === "image" ? list.filter((x) => playableKind(x.name, x.mime) === "image") : [];
  const gIdx = f ? gallery.findIndex((x) => x.id === f.id) : -1;
  const galleryStep = (d: number) => {
    const n = gallery[gIdx + d];
    if (n) onPick(n);
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/85 p-2 sm:p-6" onClick={onClose} role="dialog" aria-label={`Playing ${name}`}>
      <div className="flex max-h-full w-full max-w-4xl flex-col gap-2 overflow-y-auto text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold" data-testid="player-title">{name}</div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/70">
              <span data-testid="player-mode" className={cn("rounded-full px-2 py-0.5 font-semibold", mode === "offline" ? "bg-emerald-500/25 text-emerald-300" : "bg-white/10")}>
                {mode === "offline" ? "Offline copy" : item.kind === "url" ? "Streaming from the internet" : "Streaming from your Drive"}
              </span>
              {f && isLossless(f.name, f.mime) && <span className="rounded-full bg-amber-400/20 px-2 py-0.5 font-semibold text-amber-200">Lossless</span>}
              {f && <span>{fmtBytes(f.bytes)}</span>}
            </div>
          </div>
          {f && onShare && (
            <button onClick={() => onShare(f)} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-sm font-semibold" aria-label="Share link">
              <Share2 className="size-4" /> Share
            </button>
          )}
          {f && src && (media === "image" || media === "pdf") && (
            <button onClick={() => printMedia(src, media === "pdf", name)} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Print" title="Print with a clean layout">
              <Printer className="size-4" />
            </button>
          )}
          {f && (
            <button onClick={() => void download()} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Download">
              <Download className="size-4" />
            </button>
          )}
          <button onClick={onClose} className="grid size-9 place-items-center rounded-full bg-white/10" aria-label="Close player">
            <X className="size-5" />
          </button>
        </div>

        {err || unsupported ? (
          <div className="rounded-2xl bg-white/10 p-6 text-sm" role="alert">
            {unsupported ? "This browser can't play .m3u8 live streams directly. Safari can; for other browsers use a direct .mp4/.webm/.mp3 link." : err}
          </div>
        ) : media === "video" || media === "audio" ? (
          <>
            {src ? (
              media === "video" ? (
                <video
                  key={src}
                  ref={el}
                  src={src}
                  poster={coverUrl ?? undefined}
                  controls
                  autoPlay
                  playsInline
                  loop={playPrefs.repeat === "one"}
                  preload="metadata"
                  className="max-h-[68dvh] w-full rounded-2xl bg-black"
                  onLoadedMetadata={onLoaded}
                  onTimeUpdate={onTime}
                  onProgress={onTime}
                  onEnded={onEnded}
                  onError={() => setErr(`Your browser can't play this file as is${f ? " (" + (f.mime || f.name.split(".").pop()) + ")" : ""}. Download it to open in another player.`)}
                />
              ) : (
                <div className="rounded-3xl bg-white/5 p-4 sm:p-5">
                  {/* Vibely now-playing (1.68.0): huge cover, thin progress, big
                      white play circle — the <audio> element stays mounted
                      (hidden) and every control drives it directly. */}
                  <audio
                    key={src}
                    ref={el}
                    src={src}
                    autoPlay
                    loop={playPrefs.repeat === "one"}
                    preload="metadata"
                    className="hidden"
                    onLoadedMetadata={onLoaded}
                    onTimeUpdate={onTime}
                    onProgress={onTime}
                    onEnded={() => {
                      setPlaying(false);
                      onEnded();
                    }}
                    onPlay={() => {
                      setPlaying(true);
                      // crossfade-in (v1.72.0)
                      const m = el.current;
                      if (m && fadeInNext.current) {
                        fadeInNext.current = false;
                        const target = m.volume || 1;
                        m.volume = 0;
                        const started = performance.now();
                        const tick = () => {
                          const k = Math.min(1, (performance.now() - started) / 1200);
                          m.volume = target * k;
                          if (k < 1) requestAnimationFrame(tick);
                        };
                        requestAnimationFrame(tick);
                      }
                    }}
                    onPause={() => setPlaying(false)}
                    onError={() => setErr(`Your browser can't play this file as is${f ? " (" + (f.mime || f.name.split(".").pop()) + ")" : ""}. Download it to open in another player.`)}
                  />
                  {coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={coverUrl} alt={`Cover art for ${name}`} className="mx-auto aspect-square w-full max-w-[300px] rounded-3xl object-cover shadow-2xl" />
                  ) : (
                    <div className="mx-auto grid aspect-square w-full max-w-[300px] place-items-center rounded-3xl bg-gradient-to-br from-[#7c5cff]/70 via-[#3a2a7a]/60 to-black shadow-2xl"><Headphones className="size-24 text-white/85" /></div>
                  )}
                  <div className="mx-auto mt-5 w-full max-w-[430px]">
                    <div className="truncate text-lg font-bold" data-testid="player-track-title">
                      {f ? parseTrackIdentity(f).title || name : name}
                    </div>
                    <div className="truncate text-sm text-white/55">{f ? parseTrackIdentity(f).artist || "Nexus Drive" : "Streaming link"}</div>
                    <div
                      className={cn("group relative mt-4 cursor-pointer", peaks ? "h-8" : "h-4")}
                      role="slider"
                      aria-label="Seek"
                      aria-valuemin={0}
                      aria-valuemax={Math.round(t.dur)}
                      aria-valuenow={Math.round(t.cur)}
                      onClick={(e) => {
                        const m = el.current;
                        if (!m || !t.dur) return;
                        const r = e.currentTarget.getBoundingClientRect();
                        m.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * t.dur;
                      }}
                    >
                      {peaks ? (
                        <div className="absolute inset-x-0 top-1/2 flex h-7 -translate-y-1/2 items-center gap-[1.5px]" aria-hidden>
                          {peaks.map((p, i) => {
                            const played = t.dur > 0 && i / peaks.length <= t.cur / t.dur;
                            return <span key={i} className={cn("min-w-px flex-1 rounded-full", played ? "bg-[#7c5cff]" : "bg-white/25")} style={{ height: `${Math.max(12, p * 100)}%` }} />;
                          })}
                        </div>
                      ) : (
                        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/15">
                          <div className="absolute inset-y-0 left-0 rounded-full bg-white/25" style={{ width: `${t.dur ? Math.min(100, (t.buf / t.dur) * 100) : 0}%` }} />
                          <div className="absolute inset-y-0 left-0 rounded-full bg-[#7c5cff]" style={{ width: `${t.dur ? Math.min(100, (t.cur / t.dur) * 100) : 0}%` }} />
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between text-[11px] tabular-nums text-white/50">
                      <span data-testid="player-time">{clock(t.cur)}</span>
                      <span>{clock(t.dur)}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-center gap-5">
                      <button
                        onClick={() => step(-1)}
                        disabled={pos <= 0}
                        className="grid size-11 place-items-center rounded-full bg-white/10 disabled:opacity-30"
                        aria-label="Previous"
                      >
                        <ChevronLeft className="size-5" />
                      </button>
                      <button
                        onClick={() => {
                          const m = el.current;
                          if (!m) return;
                          if (m.paused) void m.play().catch(() => undefined);
                          else m.pause();
                        }}
                        className="grid size-16 place-items-center rounded-full bg-white text-black shadow-xl transition-transform hover:scale-105"
                        aria-label={playing ? "Pause" : "Play"}
                      >
                        {playing ? <Pause className="size-7 fill-current" /> : <Play className="ml-1 size-7 fill-current" />}
                      </button>
                      <button
                        onClick={() => step(1)}
                        disabled={pos < 0 || nextTrackPos(order, pos, playPrefs.repeat, false) < 0}
                        className="grid size-11 place-items-center rounded-full bg-white/10 disabled:opacity-30"
                        aria-label="Next"
                      >
                        <ChevronRight className="size-5" />
                      </button>
                    </div>
                    <div className="mt-3 flex items-center justify-center gap-2 text-xs">
                      <label className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5">
                        <Gauge className="size-3.5" />
                        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="bg-transparent text-xs font-semibold outline-none" aria-label="Speed">
                          {SPEEDS.map((s) => (
                            <option key={s} value={s} className="text-black">
                              {s}×
                            </option>
                          ))}
                        </select>
                      </label>
                      <button onClick={toggleShuffle} aria-pressed={playPrefs.shuffle} aria-label="Shuffle" title="Shuffle" className={cn("grid size-8 place-items-center rounded-full", playPrefs.shuffle ? "bg-[#7c5cff]" : "bg-white/10")}>
                        <Shuffle className="size-4" />
                      </button>
                      <button onClick={cycleRepeat} aria-pressed={playPrefs.repeat !== "off"} aria-label={`Repeat: ${playPrefs.repeat}`} title={`Repeat: ${playPrefs.repeat}`} className={cn("grid size-8 place-items-center rounded-full", playPrefs.repeat !== "off" ? "bg-[#7c5cff]" : "bg-white/10")}>
                        {playPrefs.repeat === "one" ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
                      </button>
                      <button onClick={() => setShowList((v) => !v)} aria-pressed={showList} aria-label="Playlist" title="Playlist" className={cn("grid size-8 place-items-center rounded-full", showList ? "bg-[#7c5cff]" : "bg-white/10")}>
                        <ListMusic className="size-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                      <label className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5">
                        <Timer className="size-3.5" />
                        <select value={sleepMin} onChange={(e) => setSleepMin(Number(e.target.value))} className="bg-transparent text-xs font-semibold outline-none" aria-label="Sleep timer">
                          {SLEEP_OPTIONS.map((m) => (
                            <option key={m} value={m} className="text-black">
                              {m === 0 ? "Sleep off" : `Sleep ${m}m`}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5">
                        <SlidersHorizontal className="size-3.5" />
                        <select value={playPrefs.eq} onChange={(e) => applyEq(e.target.value)} className="bg-transparent text-xs font-semibold outline-none" aria-label="EQ preset">
                          {EQ_PRESETS.map((p) => (
                            <option key={p.id} value={p.id} className="text-black">
                              EQ {p.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        onClick={() => {
                          playPrefs.crossfade = !playPrefs.crossfade;
                          persistPrefs();
                          setPrefsTick((n) => n + 1);
                        }}
                        aria-pressed={playPrefs.crossfade}
                        title="Crossfade between tracks (1.2 s volume fade)"
                        className={cn("rounded-full px-2.5 py-1.5 text-xs font-semibold", playPrefs.crossfade ? "bg-[#7c5cff]" : "bg-white/10")}
                      >
                        Crossfade
                      </button>
                    </div>
                  </div>
                  {showList && list.length > 1 && (
                    <div className="mx-auto mt-4 w-full max-w-[430px]" data-testid="playlist-panel">
                      <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold tracking-wide text-white/50 uppercase">
                        <ListMusic className="size-3.5" /> Playlist · {list.length} tracks
                        {playPrefs.shuffle && <span className="rounded-full bg-[#7c5cff]/30 px-2 py-0.5 text-[10px] text-violet-200 normal-case">shuffle on</span>}
                        {playPrefs.repeat !== "off" && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] normal-case">repeat {playPrefs.repeat}</span>}
                      </div>
                      <ul className="max-h-56 space-y-0.5 overflow-y-auto">
                        {order.map((li, p) => {
                          const track = list[li]!;
                          const current = li === idx;
                          return (
                            <li key={track.id}>
                              <button
                                onClick={() => onPick(track)}
                                className={cn("flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm", current ? "bg-[#7c5cff]/25 font-bold" : "hover:bg-white/5")}
                                aria-current={current || undefined}
                              >
                                <span className="w-5 shrink-0 text-right text-[11px] tabular-nums text-white/45">{p + 1}</span>
                                <span className="min-w-0 flex-1 truncate">{track.title?.trim() || track.name}</span>
                                {track.duration_ms ? <span className="text-[11px] tabular-nums text-white/45">{clock(track.duration_ms / 1000)}</span> : null}
                                {current && <span className="size-1.5 shrink-0 rounded-full bg-[#7c5cff]" aria-hidden />}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {f && (
                    <DriveLyrics
                      f={f}
                      allFiles={allFiles ?? list}
                      currentTime={t.cur}
                      onSeek={(sec) => {
                        const m = el.current;
                        if (m) m.currentTime = sec;
                      }}
                    />
                  )}
                </div>
              )
            ) : (
              <div className="grid h-40 place-items-center rounded-2xl bg-white/5 text-sm text-white/70">Opening…</div>
            )}
            {media === "video" && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="tabular-nums text-white/70" data-testid="player-time">
                {clock(t.cur)} / {clock(t.dur)}
              </span>
              <span className="text-white/50">buffered {t.dur ? Math.round((t.buf / t.dur) * 100) : 0}%</span>
              <span className="ml-auto" />
              {idx >= 0 && (
                <>
                  <button onClick={() => step(-1)} disabled={pos <= 0} className="grid size-8 place-items-center rounded-full bg-white/10 disabled:opacity-30" aria-label="Previous">
                    <ChevronLeft className="size-4" />
                  </button>
                  <button onClick={() => step(1)} disabled={pos < 0 || nextTrackPos(order, pos, playPrefs.repeat, false) < 0} className="grid size-8 place-items-center rounded-full bg-white/10 disabled:opacity-30" aria-label="Next">
                    <ChevronRight className="size-4" />
                  </button>
                </>
              )}
              <label className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5">
                <Gauge className="size-3.5" />
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="bg-transparent text-xs font-semibold outline-none" aria-label="Speed">
                  {SPEEDS.map((s) => (
                    <option key={s} value={s} className="text-black">
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
              <button onClick={toggleShuffle} aria-pressed={playPrefs.shuffle} aria-label="Shuffle" title="Shuffle" className={cn("grid size-8 place-items-center rounded-full", playPrefs.shuffle ? "bg-accent" : "bg-white/10")}>
                <Shuffle className="size-4" />
              </button>
              <button onClick={cycleRepeat} aria-pressed={playPrefs.repeat !== "off"} aria-label={`Repeat: ${playPrefs.repeat}`} title={`Repeat: ${playPrefs.repeat}`} className={cn("grid size-8 place-items-center rounded-full", playPrefs.repeat !== "off" ? "bg-accent" : "bg-white/10")}>
                {playPrefs.repeat === "one" ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
              </button>
              {media === "video" && (
                <button onClick={() => void el.current?.requestFullscreen?.()} className="grid size-8 place-items-center rounded-full bg-white/10" aria-label="Full screen">
                  <Maximize2 className="size-4" />
                </button>
              )}
            </div>
            )}
            {media === "video" && <p className="hidden text-[11px] text-white/40 sm:block">Space play/pause · ← → seek 5 s · M mute · F full screen</p>}
          </>
        ) : media === "image" && src && f ? (
          <>
            {/\.gif$/i.test(f.name) || f.mime === "image/gif" ? (
              <div className="grid place-items-center">
                <img src={src} alt={name} className="max-h-[74dvh] w-auto max-w-full rounded-2xl" />
              </div>
            ) : (
              <div className="flex h-[min(74dvh,800px)] min-h-0 flex-col">
                <DrivePhotoPresets key={f.id} file={f} src={src} onSaved={onSavedCopy} />
              </div>
            )}
            {gallery.length > 1 && gIdx >= 0 && (
              <div data-testid="image-gallery">
                <div className="flex items-center gap-2">
                  <button onClick={() => galleryStep(-1)} disabled={gIdx <= 0} className="grid size-9 place-items-center rounded-full bg-white/10 disabled:opacity-30" aria-label="Previous image">
                    <ChevronLeft className="size-4" />
                  </button>
                  <span className="min-w-0 flex-1 truncate text-center text-xs text-white/60">
                    {gIdx + 1} / {gallery.length} · {f.folder || "Drive"}
                  </span>
                  <button onClick={() => galleryStep(1)} disabled={gIdx >= gallery.length - 1} className="grid size-9 place-items-center rounded-full bg-white/10 disabled:opacity-30" aria-label="Next image">
                    <ChevronRight className="size-4" />
                  </button>
                </div>
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                  {gallery.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => onPick(g)}
                      className={cn("shrink-0 overflow-hidden rounded-lg ring-2", g.id === f.id ? "ring-[#7c5cff]" : "ring-transparent opacity-70 hover:opacity-100")}
                      aria-label={`Show ${g.title || g.name}`}
                      aria-current={g.id === f.id || undefined}
                    >
                      <DriveThumb f={g} className="size-14 rounded-lg" fallback={<span className="text-lg">🖼️</span>} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : media === "pdf" && src ? (
          <PdfPreview src={src} name={name} />
        ) : (
          <div className="grid place-items-center gap-3 rounded-2xl bg-white/10 p-10 text-center text-sm">
            <FileText className="size-10 text-white/60" />
            <span>No preview for this type of file.</span>
            {f && (
              <button onClick={() => void download()} className="rounded-full bg-accent px-4 py-2 font-semibold">
                Download
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
