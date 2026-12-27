"use client";

import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Clapperboard, Copy, ExternalLink, Heart, ImageDown, ListMusic, Maximize2, Music2, Pause, Play, Repeat, Share2 } from "lucide-react";
import { openModal, toast, useApp } from "@/store/app";
import EmptyState from "@/components/ui/EmptyState";
import { CLIP_H, CLIP_SECONDS, CLIP_W, clipProgress, clipSupport, clipWindow, syncedLines } from "@/lib/karaokeClip";
import { CARD_H, CARD_W, countdownCardModel } from "@/lib/countdownCard";

/** True when this browser can record a canvas clip at all. */
const canClip = () =>
  clipSupport(typeof MediaRecorder !== "undefined", typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype);
import { usePrefs } from "@/lib/prefs";
import { useAppearance } from "@/store/appearance";
import { connectionHints, effectiveDataSaver } from "@/lib/dataSaver";
import {
  activeLineIndex,
  activeWordIndex,
  splitDisplayWords,
  buildGeniusLineToken,
  countSyncedLines,
  effectiveGeniusStyle,
  formatLrcTime,
  geniusBarColorCss,
  geniusFromAppearance,
  geniusLineOpacity,
  geniusPulse,
  geniusVfxName,
  hasGeniusContent,
  releaseCountdownState,
  toLrc,
  type GeniusReleaseCountdown,
  type GeniusFrameId,
  type GeniusPayload,
  type LyricLine,
} from "@/lib/genius";
import { effectiveGeniusVfx } from "@/lib/geniusVfx";
import GeniusVfx from "@/components/ui/GeniusVfx";
import { bumpPlays, bumpViews, emptyStats, loadGeniusStats, saveGeniusStats, toggleHeart, type GeniusStatsMap } from "@/lib/geniusStats";
import { lyricsCardModel } from "@/lib/geniusTools";
import { cn } from "@/lib/utils";

const FRAME_CLASS: Record<GeniusFrameId, string> = {
  none: "",
  neon: "genius-frame-neon",
  gold: "genius-frame-gold",
  blood: "genius-frame-blood",
  ice: "genius-frame-ice",
  lights: "genius-frame-lights",
  genius: "genius-frame-genius",
};

const FONT_SIZES = [13, 15, 18];
const FONT_KEY = "genius.fontSize";

/**
 * The Genius page on a profile (1.48.0, karaoke + extras 1.50.0): the
 * owner's attached song with a player and SYNCED lyrics — the current line
 * highlights (word-by-word when word timings exist) and auto-scrolls,
 * clicking a line seeks. Auto-scroll pauses while the visitor scrolls and
 * resumes after ~4s idle. Styles animate with the music (analyser level
 * when WebAudio is allowed, timed line-change pulses otherwise);
 * reduced motion / Data Saver collapse to the static Minimal style.
 * Plays / views / hearts are device-local (geniusStats).
 *
 * 1.92.0 — Musixmatch-style showcase: a sleeker player card with a
 * seekable progress bar, larger lyric lines that fade with distance
 * from the active line (geniusLineOpacity), a word-by-word karaoke
 * sweep on word-timed lines, and the owner's custom highlight bar
 * (genius.highlightBar) behind the active line. Presentation only —
 * the saved payload's meaning is unchanged, so every existing page
 * renders in the new look with its lyrics, sync, style, frame and VFX
 * intact.
 */
/** Next-release countdown card (1.98.0): ticks once a minute, flips to
 *  "Out now" on release day, and hides itself a day later. 1.106.0
 *  adds a shareable countdown card image (story format). */
function ReleaseCountdownCard({ rc, artist }: { rc: GeniusReleaseCountdown | null; artist: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!rc) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [rc]);
  const st = releaseCountdownState(rc, now);
  if (!rc || !st) return null;

  const shareCard = async () => {
    try {
      const m = countdownCardModel(rc, artist, Date.now());
      if (!m) return;
      const canvas = document.createElement("canvas");
      canvas.width = CARD_W;
      canvas.height = CARD_H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      const grad = ctx.createLinearGradient(0, 0, 0, CARD_H);
      grad.addColorStop(0, "#1a0505");
      grad.addColorStop(1, "#0b0f1a");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CARD_W, CARD_H);
      ctx.fillStyle = "#e10600";
      ctx.fillRect(0, 0, CARD_W, 18);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#fca5a5";
      ctx.font = "800 44px system-ui, sans-serif";
      ctx.fillText(m.outNow ? "THE NEW SINGLE" : "NEW MUSIC COMING", CARD_W / 2, 150);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 92px system-ui, sans-serif";
      const title = m.title.length > 24 ? `${m.title.slice(0, 23)}…` : m.title;
      ctx.fillText(title, CARD_W / 2, 260);
      ctx.fillStyle = "#e5e7eb";
      ctx.font = "600 44px system-ui, sans-serif";
      ctx.fillText(m.artist, CARD_W / 2, 380);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 170px system-ui, sans-serif";
      ctx.fillText(m.big, CARD_W / 2, 560);
      ctx.fillStyle = "#fca5a5";
      ctx.font = "700 52px system-ui, sans-serif";
      ctx.fillText(m.caption, CARD_W / 2, 780);
      ctx.fillStyle = "#9ca3af";
      ctx.font = "600 40px system-ui, sans-serif";
      ctx.fillText(m.dateLine, CARD_W / 2, 880);
      ctx.fillStyle = "#e10600";
      ctx.font = "800 38px system-ui, sans-serif";
      ctx.fillText("Nexus Genius", CARD_W / 2, CARD_H - 130);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error("no blob");
      const name = `countdown-${(m.title || "release").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
      try {
        const file = new File([blob], name, { type: "image/png" });
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: m.title });
          return;
        }
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
        /* fall through to download */
      }
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = name;
      a.click();
      toast("Countdown card downloaded", "success");
    } catch {
      toast("Couldn't build the countdown card", "error");
    }
  };

  return (
    <div className="mb-3 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#e10600]/25 via-[#7a0c1e]/20 to-transparent px-4 py-3 ring-1 ring-[#e10600]/30">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e10600]/20 text-lg" aria-hidden="true">⏳</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-extrabold">{rc.title}</div>
        <div className="text-xs text-sub">{st.kind === "outnow" ? "The wait is over — go listen." : `Drops ${new Date(rc.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`}</div>
      </div>
      <div className="shrink-0 font-mono text-lg font-black tabular-nums" aria-live="off">
        {st.kind === "outnow" ? "OUT NOW" : st.label}
      </div>
      <button
        type="button"
        onClick={() => void shareCard()}
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#e10600] px-3 py-1.5 text-xs font-bold text-white transition hover:brightness-110"
        aria-label="Share a countdown card image"
      >
        <Share2 className="size-3.5" /> Share card
      </button>
    </div>
  );
}

export default function GeniusPanel({ userId, previewGenius }: { userId: string; previewGenius?: GeniusPayload }) {
  const p = useApp((s) => s.profiles[userId]);
  const myId = useApp((s) => s.userId);
  const reduceMotion = usePrefs((s) => s.reduceMotion);
  const saver = useAppearance((s) => effectiveDataSaver(s.dataSaverChoice, connectionHints()));
  // Preview mode (Settings → Genius editor): render an UNSAVED draft
  // payload instead of the saved profile one. Strictly read-only against
  // saved data — no view/play stats are recorded and the heart toggle is
  // hidden, so previewing can never touch the device-local stats either.
  const preview = previewGenius != null;
  const genius = previewGenius ?? geniusFromAppearance(p?.appearance);
  const style = effectiveGeniusStyle(genius.style, { reduceMotion, dataSaver: saver });
  // Song VFX (1.90.0): reduced motion / Data Saver force effects off,
  // exactly like the lyric styles; older pages carry no vfx key → off.
  const vfxId = effectiveGeniusVfx(genius.vfx, { reduceMotion, dataSaver: saver });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<{ ctx: AudioContext; node: AnalyserNode } | null>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const manualScrollAt = useRef(0);
  const autoScrollAt = useRef(0);
  const viewedFor = useRef<string | null>(null);
  const playedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [level, setLevel] = useState(0);
  const [lineChangedAt, setLineChangedAt] = useState(0);
  const [loopIdx, setLoopIdx] = useState<number | null>(null);
  const [fsFallback, setFsFallback] = useState(false);
  const [stats, setStats] = useState<GeniusStatsMap>(() => loadGeniusStats());
  const [fontIdx, setFontIdx] = useState(() => {
    try {
      const v = Number(localStorage.getItem(FONT_KEY));
      return FONT_SIZES.includes(v) ? FONT_SIZES.indexOf(v) : 1;
    } catch {
      return 1;
    }
  });
  const active = activeLineIndex(genius.lines, time);
  const prevActive = useRef(-1);
  const isOwner = !!myId && myId === userId;
  const myStats = stats[userId] ?? emptyStats();

  const updateStats = (fn: (m: GeniusStatsMap) => GeniusStatsMap) =>
    setStats((prev) => {
      const next = fn(prev);
      saveGeniusStats(next);
      return next;
    });

  // One lyric view per mount (per profile), once content is actually shown.
  const hasContent = hasGeniusContent(genius);
  useEffect(() => {
    if (preview || !hasContent || viewedFor.current === userId) return;
    viewedFor.current = userId;
    updateStats((m) => bumpViews(m, userId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, hasContent]);

  useEffect(() => {
    try {
      localStorage.setItem(FONT_KEY, String(FONT_SIZES[fontIdx]));
    } catch { /* best-effort */ }
  }, [fontIdx]);

  useEffect(() => {
    if (active !== prevActive.current) {
      prevActive.current = active;
      setLineChangedAt(performance.now());
      if (active >= 0 && Date.now() - manualScrollAt.current > 4000) {
        autoScrollAt.current = Date.now();
        // Scroll ONLY the lyrics box: scrollIntoView also scrolls every
        // scrollable ancestor, which yanked the whole profile page/modal
        // around on phones while a song played. Centre the active line
        // inside the container directly.
        const scroller = scrollRef.current;
        const el = lineRefs.current[active];
        if (scroller && el) {
          const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - scroller.clientHeight / 2 + el.clientHeight / 2;
          scroller.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? "auto" : "smooth" });
        }
      }
    }
  }, [active, reduceMotion]);

  // Loop-current-line: when playback crosses into the next line, jump back.
  useEffect(() => {
    if (loopIdx == null) return;
    const loopLine = genius.lines[loopIdx];
    if (!loopLine || loopLine.t == null) return;
    const next = genius.lines.slice(loopIdx + 1).find((l) => l.t != null);
    if (next && next.t != null && time >= next.t) {
      const el = audioRef.current;
      if (el) el.currentTime = loopLine.t;
      setTime(loopLine.t);
    }
  }, [time, loopIdx, genius.lines]);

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

  if (!p) return null;
  // Designed no-page state (1.106.0): a profile without a Genius page
  // gets a real empty state instead of a silent gap — the owner gets
  // the way in, visitors get a plain note.
  if (!preview && !hasGeniusContent(genius)) {
    return isOwner ? (
      <EmptyState
        icon="🎤"
        title="Your Genius page is empty"
        body="Put your song on your profile with synced, karaoke-style lyrics — it takes a minute, and it's the page your releases link to."
        action={
          <button type="button" onClick={() => openModal("settings", "account")} className="rounded-full bg-accent px-4 py-2 text-sm font-bold text-white transition hover:brightness-110">
            Create your Genius page
          </button>
        }
      />
    ) : (
      <EmptyState icon="🎤" title="No Genius page yet" body="This artist hasn't put a song and synced lyrics on their profile." />
    );
  }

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
    if (el.paused) {
      // Starting playback from a line tap hooks the analyser too, so the
      // energy meter and the VFX get the live signal whoever pressed play.
      hookAnalyser();
      void analyserRef.current?.ctx.resume().catch(() => {});
      void el.play().catch(() => {});
    }
  };

  const onPlay = () => {
    setPlaying(true);
    if (preview) return;
    if (!playedRef.current) {
      playedRef.current = true;
      updateStats((m) => bumpPlays(m, userId));
    }
  };

  /** Lyrics share card (1.76.0): draw the opening lines onto a canvas in
   *  the page's style colours and download the PNG. */
  const downloadCard = () => {
    try {
      const card = lyricsCardModel(genius);
      const W = 1200;
      const H = 630;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.fillStyle = card.theme.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = card.theme.accent;
      ctx.fillRect(0, 0, 14, H);
      ctx.fillStyle = card.theme.fg;
      ctx.textBaseline = "top";
      let y = 64;
      ctx.font = "800 54px system-ui, sans-serif";
      const title = card.title.length > 42 ? `${card.title.slice(0, 41)}…` : card.title;
      ctx.fillText(title, 72, y);
      y += 72;
      if (card.artist) {
        ctx.font = "500 30px system-ui, sans-serif";
        ctx.fillStyle = card.theme.sub;
        ctx.fillText(card.artist, 72, y);
        y += 58;
      }
      ctx.fillStyle = card.theme.fg;
      ctx.font = "600 36px Georgia, serif";
      for (const line of card.lines) {
        const text = line.length > 52 ? `${line.slice(0, 51)}…` : line;
        ctx.fillText(text, 72, y);
        y += 54;
        if (y > H - 110) break;
      }
      ctx.font = "700 24px system-ui, sans-serif";
      ctx.fillStyle = card.theme.accent;
      ctx.fillText(card.credit, 72, H - 64);
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `genius-${(card.title || "lyrics").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
      a.click();
      toast("Lyrics card downloaded", "success");
    } catch {
      toast("Couldn't build the lyrics card", "error");
    }
  };

  // Karaoke share clip (1.106.0): record 15 seconds of the song with
  // the synced line big on a story-size canvas, straight from the
  // playing element — no uploads, no server. Where the browser can't
  // capture a canvas stream the button simply doesn't render, and
  // where a song's host blocks audio capture the clip is video-only
  // and the toast says so.
  const [clipLeft, setClipLeft] = useState<number | null>(null);
  const clipStopRef = useRef<(() => void) | null>(null);

  const startClip = () => {
    const el = audioRef.current;
    if (!el || clipStopRef.current) return;
    const lines = syncedLines(genius.lines);
    if (!lines.length) return;
    if (!canClip()) return toast("This browser can't record clips", "error");
    hookAnalyser();
    const startAt = el.paused || el.currentTime < lines[0].t || el.currentTime > lines[lines.length - 1].t ? lines[0].t : el.currentTime;
    if (el.paused || Math.abs(el.currentTime - startAt) > 0.05) {
      el.currentTime = startAt;
      void el.play().catch(() => {});
    }
    const canvas = document.createElement("canvas");
    canvas.width = CLIP_W;
    canvas.height = CLIP_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return toast("Couldn't start the clip", "error");
    const videoStream = canvas.captureStream(30);
    let audioTrack: MediaStreamTrack | null = null;
    let dest: MediaStreamAudioDestinationNode | null = null;
    const an = analyserRef.current;
    if (an) {
      try {
        dest = an.ctx.createMediaStreamDestination();
        an.node.connect(dest);
        audioTrack = dest.stream.getAudioTracks()[0] ?? null;
      } catch {
        dest = null;
      }
    }
    const stream = new MediaStream([...videoStream.getVideoTracks(), ...(audioTrack ? [audioTrack] : [])]);
    const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("video/mp4") ? "video/mp4" : "video/webm" });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const startedAt = performance.now();
    let raf = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      clipStopRef.current = null;
      setClipLeft(null);
      try {
        if (dest && an) an.node.disconnect(dest);
      } catch {
        /* already disconnected */
      }
      if (rec.state !== "inactive") rec.stop();
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: rec.mimeType });
      const ext = rec.mimeType.includes("mp4") ? "mp4" : "webm";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `genius-clip-${(genius.songTitle || "song").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      toast(audioTrack ? "Clip saved — 15 seconds, ready to post" : "Clip saved (video only — this song's host blocks audio capture)", audioTrack ? "success" : "info");
    };
    const draw = () => {
      if (done) return;
      const t = el.currentTime;
      const elapsed = (performance.now() - startedAt) / 1000;
      setClipLeft(Math.max(0, Math.ceil(CLIP_SECONDS - elapsed)));
      ctx.fillStyle = "#0b0f1a";
      ctx.fillRect(0, 0, CLIP_W, CLIP_H);
      ctx.fillStyle = "#e10600";
      ctx.fillRect(0, 0, CLIP_W, 10);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 40px system-ui, sans-serif";
      ctx.fillText((genius.songTitle || "Untitled").slice(0, 30), CLIP_W / 2, 70);
      ctx.fillStyle = "#9ca3af";
      ctx.font = "600 30px system-ui, sans-serif";
      ctx.fillText((genius.songArtist || "").slice(0, 34), CLIP_W / 2, 128);
      const win = clipWindow(lines, t);
      let y = 420;
      win.lines.forEach((l, i) => {
        const isActive = i === win.active;
        ctx.font = isActive ? "800 54px system-ui, sans-serif" : "600 40px system-ui, sans-serif";
        ctx.fillStyle = isActive ? "#ffffff" : "rgba(255,255,255,0.45)";
        const text = l.text.length > 26 ? `${l.text.slice(0, 25)}…` : l.text;
        ctx.fillText(text, CLIP_W / 2, y);
        y += isActive ? 84 : 66;
      });
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(60, CLIP_H - 90, CLIP_W - 120, 10);
      ctx.fillStyle = "#e10600";
      ctx.fillRect(60, CLIP_H - 90, (CLIP_W - 120) * clipProgress(startedAt, performance.now()), 10);
      ctx.fillStyle = "#9ca3af";
      ctx.font = "700 26px system-ui, sans-serif";
      ctx.fillText("Nexus Genius", CLIP_W / 2, CLIP_H - 60);
      if (elapsed >= CLIP_SECONDS || el.ended) finish();
      else raf = requestAnimationFrame(draw);
    };
    clipStopRef.current = finish;
    rec.start(250);
    raf = requestAnimationFrame(draw);
    toast(`Recording a ${CLIP_SECONDS}-second clip…`, "info");
  };

  const copyLrc = async () => {
    try {
      // Headers included ([ti:]/[ar:]/[length:]) so the copy is a complete
      // LRC file that re-imports in the editor with metadata + sync intact.
      await navigator.clipboard.writeText(toLrc(genius.lines, { title: genius.songTitle, artist: genius.songArtist }));
      toast("Lyrics copied as LRC", "success");
    } catch {
      toast("Couldn't copy the lyrics", "error");
    }
  };

  const shareLine = async (l: LyricLine) => {
    const token = buildGeniusLineToken({ text: l.text, alt: l.alt, songTitle: genius.songTitle, songArtist: genius.songArtist, style: genius.style });
    try {
      window.dispatchEvent(new CustomEvent("nexus:genius-line", { detail: { token } }));
    } catch { /* older engines: clipboard fallback below still runs */ }
    try {
      await navigator.clipboard.writeText(token);
      toast("Lyric line copied — paste it in any chat", "success");
    } catch {
      toast("Lyric line shared", "success");
    }
  };

  const toggleFullscreen = async () => {
    if (fsFallback) return setFsFallback(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    const el = stageRef.current;
    if (!el) return;
    try {
      await el.requestFullscreen();
    } catch {
      setFsFallback(true);
    }
  };

  const renderLineBody = (l: LyricLine, isActive: boolean) => {
    // Wave / Pop (1.93.0): these styles animate per word, so the active
    // line renders as word spans even without word timings — Wave rides
    // a staggered crest across the words, Pop springs each word as the
    // karaoke sweep reaches it (or in sequence when untimed).
    if (isActive && (style.id === "wave" || style.id === "pop")) {
      const words = l.words && l.words.length ? l.words.map((w) => w.w) : splitDisplayWords(l.text);
      const aw = l.words && l.words.length ? activeWordIndex(l, time) : -1;
      return (
        <>
          {words.map((w, wi) => (
            <span
              key={wi}
              className={cn(
                "genius-word",
                style.id === "wave" && "genius-word-wave",
                style.id === "pop" && "genius-word-pop",
                style.id === "pop" && aw >= 0 && wi < aw && "genius-word-sung",
                style.id === "pop" && aw >= 0 && wi === aw && "genius-word-now",
                style.id === "pop" && aw >= 0 && wi > aw && "genius-word-upcoming",
                style.id === "pop" && aw < 0 && "genius-word-pop-in",
              )}
              style={style.id === "wave" || (style.id === "pop" && aw < 0) ? { animationDelay: `${wi * 90}ms` } : undefined}
            >
              {w}
              {wi < words.length - 1 ? " " : ""}
            </span>
          ))}
        </>
      );
    }
    if (isActive && l.words && l.words.length) {
      const aw = activeWordIndex(l, time);
      return (
        <>
          {l.words.map((w, wi) => (
            <span
              key={wi}
              className={cn(
                "genius-word",
                aw >= 0 && wi < aw && "genius-word-sung",
                aw >= 0 && wi === aw && "genius-word-now",
                aw >= 0 && wi > aw && "genius-word-upcoming",
              )}
            >
              {w.w}
              {wi < (l.words?.length ?? 0) - 1 ? " " : ""}
            </span>
          ))}
        </>
      );
    }
    return l.text;
  };

  // Musixmatch-style showcase (1.92.0): the highlight bar behind the
  // active line wears the owner's chosen colour — the frame accent when
  // set to "match frame", else the palette colour they picked.
  const barCss = geniusBarColorCss(genius.highlightBar, genius.frame);
  const barStyle = genius.highlightBar.style;

  const seekBar = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    if (!el || !(duration > 0)) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    el.currentTime = ratio * duration;
    setTime(el.currentTime);
  };

  // Keyboard seeking for the slider (1.94.0): a role="slider" element
  // must be focusable and arrow-key operable — before this it was
  // mouse/tap only and unreachable by keyboard.
  const seekBarKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    if (!el || !(duration > 0)) return;
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(duration, el.currentTime + 5);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(0, el.currentTime - 5);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = duration;
    if (next == null) return;
    e.preventDefault();
    el.currentTime = next;
    setTime(next);
  };

  return (
    <div className="mb-3">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-sub uppercase">
        <Music2 className="size-3.5" /> Genius
        {genius.claim && (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold normal-case text-emerald-400" title={`Claimed on Nexus — backed by the release on this account (${genius.claim.claimedAt.slice(0, 10)})`}>
            <BadgeCheck className="size-3" /> Claimed artist · {genius.claim.artistName}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1">
          {!preview && (
          <button
            type="button"
            onClick={() => updateStats((m) => toggleHeart(m, userId))}
            aria-pressed={myStats.hearted}
            aria-label={myStats.hearted ? "Remove your heart" : "Heart this Genius page"}
            className={cn("flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold normal-case", myStats.hearted ? "text-red-400" : "text-sub hover:text-txt")}
          >
            <Heart className={cn("size-3.5", myStats.hearted && "fill-current")} /> {myStats.hearts}
          </button>
          )}
          {genius.lines.length > 0 && (
            <button type="button" onClick={() => void copyLrc()} aria-label="Copy lyrics as LRC" title="Copy LRC" className="grid size-9 touch-manipulation place-items-center rounded-full text-sub hover:text-txt">
              <Copy className="size-4" />
            </button>
          )}
          {genius.lines.length > 0 && (
            <button type="button" onClick={downloadCard} aria-label="Download a lyrics share card" title="Lyrics share card (PNG)" className="grid size-9 touch-manipulation place-items-center rounded-full text-sub hover:text-txt">
              <ImageDown className="size-4" />
            </button>
          )}
        </span>
      </div>
      <ReleaseCountdownCard rc={genius.releaseCountdown} artist={genius.songArtist ?? ""} />
      <div
        ref={stageRef}
        className={cn("genius-stage genius-showcase", style.stageClass, FRAME_CLASS[genius.frame], fsFallback && "genius-stage-fs-fallback")}
        style={{ "--genius-bar": barCss } as React.CSSProperties}
      >
        {vfxId !== "off" && genius.songUrl && (
          <GeniusVfx
            vfx={vfxId}
            playing={playing}
            getAnalyser={() => analyserRef.current?.node ?? null}
            getTime={() => audioRef.current?.currentTime ?? 0}
            lines={genius.lines}
          />
        )}
        {(genius.songTitle || genius.songArtist) && (
          <div className="mb-3 px-0.5">
            {genius.songTitle && (
              <div className="truncate text-xl leading-tight font-extrabold tracking-tight" style={genius.frame === "genius" ? { color: "#ffff64" } : undefined}>
                {genius.songTitle}
              </div>
            )}
            {genius.songArtist && <div className="truncate text-sm opacity-75">{genius.songArtist}</div>}
          </div>
        )}
        {genius.songUrl && (
          <div className="mb-3 flex items-center gap-3">
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause profile song" : "Play profile song"}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-black shadow-lg transition hover:scale-105 active:scale-95"
            >
              {playing ? <Pause className="size-6 fill-current" /> : <Play className="ml-0.5 size-6 fill-current" />}
            </button>
            <div className="min-w-0 flex-1">
              <div
                className="group/bar flex h-7 cursor-pointer items-center outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-full"
                role="slider"
                tabIndex={0}
                aria-label="Seek in the song"
                aria-valuemin={0}
                aria-valuemax={Math.round(duration)}
                aria-valuenow={Math.round(time)}
                aria-valuetext={`${formatLrcTime(time).slice(1, -1)} of ${formatLrcTime(duration).slice(1, -1)}`}
                onClick={seekBar}
                onKeyDown={seekBarKeys}
              >
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15 transition group-hover/bar:h-2">
                  <div className="h-full rounded-full bg-white/90 transition-[width] duration-150" style={{ width: `${duration > 0 ? Math.round((time / duration) * 100) : Math.round(level * 100)}%` }} />
                </div>
              </div>
              <div className="mt-1 text-[11px] opacity-75">
                <span className="font-mono tabular-nums">{formatLrcTime(time).slice(1, -1)}{duration > 0 ? ` / ${formatLrcTime(duration).slice(1, -1)}` : ""}</span>
                {" · "}{style.name}
                {vfxId !== "off" ? ` · ${geniusVfxName(vfxId)} VFX — reacts to the beat & energy` : ""}
                {countSyncedLines(genius.lines) > 0 ? " · lyrics sync to the song — tap a line to play from there" : genius.lines.length > 0 ? " · lyrics aren't synced to the song yet" : ""}
              </div>
            </div>
            {countSyncedLines(genius.lines) > 0 && canClip() && (
              <button
                type="button"
                onClick={() => (clipStopRef.current ? clipStopRef.current() : startClip())}
                aria-label={clipLeft != null ? `Stop the clip (${clipLeft} seconds left)` : `Record a ${CLIP_SECONDS}-second karaoke clip`}
                title={clipLeft != null ? "Stop clip" : "Make a share clip"}
                className={cn("grid size-10 shrink-0 touch-manipulation place-items-center rounded-full", clipLeft != null ? "bg-[#e10600] text-white" : "opacity-70 hover:opacity-100")}
              >
                {clipLeft != null ? <span className="text-xs font-black tabular-nums">{clipLeft}</span> : <Clapperboard className="size-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setLoopIdx((cur) => (cur != null ? null : active >= 0 ? active : null))}
              aria-pressed={loopIdx != null}
              aria-label="Loop the current line"
              title="Loop the current line"
              className={cn("grid size-10 shrink-0 touch-manipulation place-items-center rounded-full", loopIdx != null ? "bg-white text-black" : "opacity-70 hover:opacity-100")}
            >
              <Repeat className="size-4" />
            </button>
            <button type="button" onClick={() => void toggleFullscreen()} aria-label="Fullscreen stage" title="Fullscreen" className="grid size-10 shrink-0 touch-manipulation place-items-center rounded-full opacity-70 hover:opacity-100">
              <Maximize2 className="size-4" />
            </button>
            <audio
              ref={audioRef}
              src={genius.songUrl}
              crossOrigin="anonymous"
              preload="metadata"
              onPlay={onPlay}
              onPause={() => setPlaying(false)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onEnded={() => {
                if (loopIdx != null && genius.lines[loopIdx]?.t != null) seek(genius.lines[loopIdx].t);
                else setPlaying(false);
              }}
            />
          </div>
        )}
        {genius.lines.length > 0 && (
          <div className="mb-1 flex items-center gap-1 px-0.5" aria-label="Lyric text size">
            <span className="text-[10px] font-bold tracking-wider uppercase opacity-60">Text</span>
            {FONT_SIZES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setFontIdx(i)}
                aria-pressed={fontIdx === i}
                aria-label={`Lyric text size ${i + 1} of ${FONT_SIZES.length}`}
                className={cn("grid size-8 touch-manipulation place-items-center rounded", fontIdx === i ? "bg-white text-black" : "opacity-60 hover:opacity-100")}
                style={{ fontSize: 10 + i * 3 }}
              >
                A
              </button>
            ))}
          </div>
        )}
        {genius.lines.length > 0 ? (
          <div
            ref={scrollRef}
            onScroll={() => {
              if (Date.now() - autoScrollAt.current > 250) manualScrollAt.current = Date.now();
            }}
            className="genius-lyrics max-h-72 overflow-y-auto overscroll-contain pr-1"
            style={{ fontSize: FONT_SIZES[fontIdx] + 2 }}
          >
            {genius.lines.map((l, i) => (
              <div
                key={i}
                ref={(el) => {
                  lineRefs.current[i] = el;
                }}
                onClick={() => seek(l.t)}
                className={cn("genius-line py-1 leading-snug", i === active && "genius-line-active", i === active && style.activeClass)}
                style={{ opacity: geniusLineOpacity(active >= 0 ? Math.abs(i - active) : null) }}
                title={l.t != null ? "Tap to play from here" : undefined}
              >
                {i === active && barStyle !== "none" && <span aria-hidden className={cn("genius-bar", `genius-bar-${barStyle}`)} />}
                <span className="genius-line-content flex items-start gap-1">
                  <span className="min-w-0 flex-1">{renderLineBody(l, i === active)}</span>
                  <button
                    type="button"
                    aria-label={`Share line ${i + 1}`}
                    title="Share this line"
                    onClick={(e) => {
                      e.stopPropagation();
                      void shareLine(l);
                    }}
                    className="shrink-0 touch-manipulation rounded-md p-2 opacity-50 hover:opacity-100"
                  >
                    <Share2 className="size-4" />
                  </button>
                </span>
                {l.alt && <div className="text-[0.82em] italic opacity-70">{l.alt}</div>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm opacity-75">No lyrics yet.</p>
        )}
        {isOwner && !preview && (
          <div className="mt-2 px-0.5 text-[11px] opacity-70">
            ▶ {myStats.plays} plays · 👁 {myStats.views} lyric views · ❤ {myStats.hearts} — on this device
          </div>
        )}
      </div>
      {(genius.aboutSong || genius.credits.length > 0) && (
        <div className="genius-panel mt-2 rounded-3xl border p-3">
          {genius.aboutSong && (
            <>
              <div className="mb-1 text-[11px] font-bold tracking-wider uppercase opacity-80">About this song</div>
              <p className="text-sm whitespace-pre-wrap opacity-90">{genius.aboutSong}</p>
            </>
          )}
          {genius.credits.length > 0 && (
            <div className={genius.aboutSong ? "mt-3" : undefined}>
              <div className="mb-1 text-[11px] font-bold tracking-wider uppercase opacity-80">Credits</div>
              <ul className="grid gap-0.5 text-sm">
                {genius.credits.map((c, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">{c.name}</span>
                    <span className="shrink-0 text-xs opacity-70">{c.role}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {genius.releases.length > 0 && (
        <div className="genius-panel mt-2 rounded-3xl border p-3">
          <div className="mb-2 text-[11px] font-bold tracking-wider uppercase opacity-80">
            Releases{genius.claim ? ` · ${genius.claim.artistName}` : ""}
          </div>
          <div className="grid gap-2">
            {genius.releases.map((r) => (
              <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-black/25 p-2">
                {r.artworkUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.artworkUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" loading="lazy" />
                ) : (
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10">
                    <Music2 className="size-4 opacity-70" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{r.title}</div>
                  <div className="truncate text-xs opacity-70">
                    {r.type} · {r.date ? r.date.slice(0, 10) : "—"} · {r.status}
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-1">
                  {Object.entries(r.storeLinks).slice(0, 3).map(([store, url]) => (
                    <a
                      key={store}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-bold capitalize transition hover:bg-white/20"
                    >
                      {store} <ExternalLink className="inline size-3" />
                    </a>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {genius.showcase.length > 0 && (
        <a href="#profile-showcase" className="mt-2 flex items-center gap-1.5 px-1 text-xs font-semibold text-sub transition hover:text-txt">
          <ListMusic className="size-3.5" /> Hear the showcase songs above
        </a>
      )}
    </div>
  );
}
