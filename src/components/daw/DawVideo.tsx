"use client";

// 999 Studio (1.111.0) — "Song video": a moving picture with your song, made on the device, to post where a song needs a
// video. What a frame looks like is lib/dawVideo.ts, the filming lib/dawVideoRecord.ts.

import { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, CloudUpload, Download, ImagePlus, Pause, Play, RotateCcw, Share2, X } from "lucide-react";
import { contentEndStep, stepsToSec } from "@/lib/daw";
import { exportRange, safeFileName } from "@/lib/dawExport";
import { type WaveBar, clock, waveBars } from "@/lib/dawPicture";
import { CLIPS, type LookId, type ShapeId, VIDEO_LOOKS, VIDEO_SHAPES, type VideoLayers, type VideoMotion, type VideoScene, clipOf, drawVideoFrame, paintLayers, planVideo, readMotion, shapeOf } from "@/lib/dawVideo";
import { lyricLines } from "@/lib/dawLyrics";
import { VideoStopped, canFilm, filmVideo } from "@/lib/dawVideoRecord";
import { hookStart } from "@/lib/snapSong";
import { isConfigured } from "@/lib/supabase";
import { SaveReady, Sheet } from "./DawDialogs";
import { DriveProgress, DriveResult, useDriveSave } from "./DawDrive";
import type { DriveSaved } from "@/lib/dawDrive";
import { Seg, Switch } from "./Knob";
import { type PendingFile, type Studio, deliverFile, isIosDevice, shareFile, studioLook } from "./dawUi";

const BARS = 96;
/** the breath the renderer leaves before a song (DawEngine.render) */
const RENDER_LEAD_SEC = 0.02;
type Mix = { buffer: AudioBuffer; bars: WaveBar[]; hook: number };
type Art = { url: string; source: HTMLImageElement; w: number; h: number };

const offscreen = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { source: c, ctx: c.getContext("2d") as CanvasRenderingContext2D };
};

export function VideoSheet({ studio, name, onClose }: { studio: Studio; /** the artist name to start with */ name: string; onClose: () => void }) {
  const { project, engine, userId } = studio;
  const [mix, setMix] = useState<Mix | null>(null);
  const [shape, setShape] = useState<ShapeId>("tall");
  const [look, setLook] = useState<LookId>("ring");
  const [want, setWant] = useState<number | null>(15);
  const [start, setStart] = useState(0);
  const [title, setTitle] = useState(project.name);
  const [artist, setArtist] = useState(name);
  const [art, setArt] = useState<Art | null>(null);
  /** the lines that have a time, in seconds of the mix */
  const lyrics = useMemo(() => {
    const words = lyricLines(project.lyrics).filter((l) => l.sung !== null);
    return words.flatMap((l) => {
      const at = project.lyricTimes?.[l.sung as number];
      return at == null ? [] : [{ at: RENDER_LEAD_SEC + stepsToSec(at, project.bpm), text: l.text }];
    });
  }, [project.lyrics, project.lyricTimes, project.bpm]);
  const [words, setWords] = useState(lyrics.length > 0);
  const [scene, setScene] = useState<{ scene: VideoScene; layers: VideoLayers } | null>(null);
  const [motion, setMotion] = useState<{ key: string; motion: VideoMotion } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [filming, setFilming] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ blob: Blob; name: string; url: string } | null>(null);
  const [ready, setReady] = useState<PendingFile | null>(null);
  const [inDrive, setInDrive] = useState<DriveSaved | null>(null);
  const drive = useDriveSave(userId);
  const view = useRef<HTMLCanvasElement>(null);
  const film = useRef<HTMLCanvasElement>(null);
  const stop = useRef<AbortController | null>(null);
  const player = useRef<AudioBufferSourceNode | null>(null);
  const empty = contentEndStep(project) <= 0;
  const able = useMemo(() => canFilm(), []);

  // The mix, once. The song can't change while the sheet is open.
  const song = useRef(project);
  useEffect(() => {
    if (empty || !able) return;
    let dead = false;
    void (async () => {
      try {
        engine.stop();
        const { from, to } = exportRange(song.current, "song");
        const buffer = await engine.render(song.current, { fromStep: from, toStep: to, sampleRate: 48000, tailSec: 1 });
        if (dead) return;
        const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
        const bars = waveBars(channels, BARS);
        const pairs = new Float32Array(BARS * 2);
        bars.forEach((b, i) => {
          pairs[i * 2] = -b.body;
          pairs[i * 2 + 1] = b.body;
        });
        const hook = hookStart(pairs, buffer.duration, 15);
        setMix({ buffer, bars, hook });
        setStart(hook);
      } catch {
        if (!dead) setError("The song couldn’t be rendered. Close this and try again.");
      }
    })();
    return () => {
      dead = true;
      stop.current?.abort();
    };
  }, [able, empty, engine]);

  const length = mix?.buffer.duration ?? 0;
  const clip = clipOf(length, start, want);
  const clipKey = `${clip.from.toFixed(2)}:${clip.seconds.toFixed(2)}`;

  // How the clip moves: read again when another part of the song is chosen.
  useEffect(() => {
    if (!mix) return;
    let dead = false;
    const timer = window.setTimeout(() => {
      const { buffer } = mix;
      void readMotion([buffer.getChannelData(0), buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0)], buffer.sampleRate, clip.from, clip.seconds).then((m) => !dead && setMotion({ key: clipKey, motion: m }));
    }, 160);
    return () => {
      dead = true;
      window.clearTimeout(timer);
    };
    // the clip's two numbers are in its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mix, clipKey]);

  // The picture without its movement: painted again when a word, the shape, the look or the colours change.
  useEffect(() => {
    if (!mix || !motion || motion.key !== clipKey) return;
    let dead = false;
    void document.fonts?.ready.then(() => {
      if (dead) return;
      const { colors, font } = studioLook();
      const s: VideoScene = {
        plan: planVideo(shape, look, !!art, words && lyrics.length > 0),
        look,
        colors,
        font,
        title: title.trim() || "Untitled",
        artist: artist.trim(),
        picture: art ? { source: art.source, w: art.w, h: art.h } : null,
        motion: motion.motion,
        sound: { data: mix.buffer.getChannelData(0), rate: mix.buffer.sampleRate, from: clip.from },
        seconds: clip.seconds,
        lyrics: words ? lyrics : undefined,
      };
      setScene({ scene: s, layers: paintLayers(s, offscreen) });
    });
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mix, motion, clipKey, shape, look, art, title, artist, words, lyrics]);

  const quiet = () => {
    try {
      player.current?.stop();
    } catch {
      /* over already */
    }
    player.current = null;
    setPlaying(false);
  };
  useEffect(() => () => void player.current?.stop(), []);

  // The preview: the same drawing, smaller. Still until it is played.
  const began = useRef(0);
  useEffect(() => {
    const cv = view.current;
    if (!cv || !scene || made) return;
    const { plan } = scene.scene;
    const k = Math.min(1, 540 / Math.max(plan.w, plan.h) + 0.12);
    cv.width = Math.round(plan.w * k);
    cv.height = Math.round(plan.h * k);
    const g = cv.getContext("2d");
    if (!g) return;
    const draw = (t: number) => {
      g.setTransform(k, 0, 0, k, 0, 0);
      drawVideoFrame(g, scene.scene, scene.layers, t);
    };
    if (!playing || filming !== null) {
      draw(Math.min(scene.scene.seconds * 0.3, 4));
      return;
    }
    let raf = 0;
    const loop = () => {
      const t = (engine.context?.currentTime ?? 0) - began.current;
      if (t < scene.scene.seconds) {
        draw(Math.max(0, t));
        raf = requestAnimationFrame(loop);
      } else quiet();
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [scene, playing, filming, made, engine]);

  const play = async () => {
    if (!mix) return;
    quiet();
    const c = engine.ensure();
    await c.resume();
    const src = c.createBufferSource();
    src.buffer = mix.buffer;
    src.connect(c.destination);
    began.current = c.currentTime + 0.04;
    src.start(began.current, clip.from, clip.seconds);
    player.current = src;
    setPlaying(true);
  };

  const pickArt = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      setArt((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { url, source: im, w: im.naturalWidth, h: im.naturalHeight };
      });
      setError(null);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      setError("That picture can’t be opened here. Use a JPEG or PNG.");
    };
    im.src = url;
  };

  const make = async () => {
    if (!mix || !scene || !film.current || filming !== null) return;
    quiet();
    setError(null);
    setInDrive(null);
    setFilming(0);
    const ctl = new AbortController();
    stop.current = ctl;
    try {
      const { blob, ext } = await filmVideo(film.current, { context: engine.ensure(), buffer: mix.buffer, scene: scene.scene, layers: scene.layers, from: clip.from, signal: ctl.signal, onProgress: (s) => setFilming(s), aloud: false });
      setMade({ blob, name: `${safeFileName(title.trim() || project.name)} video.${ext}`, url: URL.createObjectURL(blob) });
    } catch (e) {
      if (!(e instanceof VideoStopped && !e.message)) setError(e instanceof Error && e.message ? e.message : "The video couldn’t be made. Try again.");
    } finally {
      stop.current = null;
      setFilming(null);
    }
  };
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  const save = async () => {
    if (!made) return;
    if ((await deliverFile(made.blob, made.name)) === "ready") setReady({ blob: made.blob, name: made.name });
    else studio.notify(`Saved ${made.name}`);
  };
  const toDrive = async () => {
    if (!made) return;
    const saved = await drive.save({ blob: made.blob, name: made.name, what: "video", title: project.name, seconds: clip.seconds });
    if (saved) setInDrive(saved);
  };
  const ios = isIosDevice();
  const canShare = !ios && typeof navigator !== "undefined" && typeof navigator.share === "function";
  const busy = filming !== null || !!drive.job;
  const s = shapeOf(shape);

  return (
    <Sheet title="Song video" onClose={busy ? () => undefined : onClose} wide>
      <div className="dw-form dw-video" data-video-sheet>
        {!able ? (
          <p className="dw-notice">This browser can’t make videos. Update it, or save the waveform picture from Export instead.</p>
        ) : empty ? (
          <p className="dw-error">This song is empty. Add a loop, play something in or record a take first.</p>
        ) : made ? (
          <>
            <video className={`dw-video-done is-${shape}`} src={made.url} controls playsInline data-video-done />
            <p className="dw-dim">
              {made.name}, {clock(clip.seconds)}, {(made.blob.size / 1048576).toFixed(1)} MB
            </p>
            {ready ? (
              <SaveReady file={ready} onSaved={() => setReady(null)} onNotify={studio.notify} />
            ) : (
              <div className="dw-export-actions">
                <button type="button" className="dw-btn dw-btn-primary" onClick={() => void save()} disabled={busy} data-video-save>
                  {ios ? <Share2 size={16} /> : <Download size={16} />} {ios ? "Save or share" : "Download"}
                </button>
                {canShare ? (
                  <button type="button" className="dw-btn" onClick={() => void shareFile(made.blob, made.name, project.name)} disabled={busy}>
                    <Share2 size={16} /> Share…
                  </button>
                ) : null}
                {isConfigured && !studio.guest ? (
                  <button type="button" className="dw-btn" onClick={() => void toDrive()} disabled={busy || !!inDrive} data-video-drive>
                    <CloudUpload size={16} /> {inDrive ? "In Nexus Drive" : "Save to Nexus Drive"}
                  </button>
                ) : null}
                <button type="button" className="dw-btn" onClick={() => setMade(null)} disabled={busy}>
                  <RotateCcw size={16} /> Change it
                </button>
              </div>
            )}
            {drive.job ? <DriveProgress job={drive.job} /> : null}
            {inDrive ? <DriveResult done={inDrive} onDismiss={() => setInDrive(null)} /> : null}
          </>
        ) : (
          <>
            <div className={`dw-video-view is-${shape}`}>
              <canvas ref={view} aria-label={`How the ${s.label.toLowerCase()} video looks`} data-video-view />
              {!scene ? (
                <p className="dw-busy" role="status">
                  <span className="dw-spinner" /> {mix ? "Drawing…" : "Rendering the mix…"}
                </p>
              ) : filming === null ? (
                <button type="button" className="dw-video-play" onClick={() => (playing ? quiet() : void play())} aria-label={playing ? "Pause" : "Play the preview"} data-video-play>
                  {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
                </button>
              ) : null}
            </div>
            <canvas ref={film} hidden />
            <div className="dw-seg-row">
              <Seg<ShapeId> value={shape} onChange={setShape} label="Shape" options={VIDEO_SHAPES.map(({ id, label }) => ({ id, label }))} />
              <Seg<LookId> value={look} onChange={setLook} label="Look" options={VIDEO_LOOKS} />
            </div>
            <small className="dw-dim">{s.blurb} The colours are those of your theme.</small>
            <div className="dw-form-row">
              <label className="dw-field">
                <span>Title</span>
                <input className="dw-input" value={title} maxLength={90} onChange={(e) => setTitle(e.target.value)} disabled={filming !== null} data-video-title />
              </label>
              <label className="dw-field">
                <span>Artist</span>
                <input className="dw-input" value={artist} maxLength={60} onChange={(e) => setArtist(e.target.value)} disabled={filming !== null} placeholder="The name you release under" data-video-artist />
              </label>
            </div>
            <div className="dw-field">
              <span>Length</span>
              <Seg<string> value={want === null ? "all" : String(want)} onChange={(v) => setWant(v === "all" ? null : Number(v))} label="Length of the video" options={[...CLIPS.map((c) => ({ id: String(c), label: `${c} s` })), { id: "all", label: "Whole song" }]} />
            </div>
            {mix && want !== null && want < length ? <ClipWave bars={mix.bars} length={length} from={clip.from} seconds={clip.seconds} hook={mix.hook} onChange={(v) => { quiet(); setStart(v); }} /> : null}
            <div className="dw-video-art">
              <label className="dw-btn">
                <ImagePlus size={16} /> {art ? "Another picture" : "Add a picture"}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => { pickArt(e.target.files?.[0]); e.target.value = ""; }} data-video-art />
              </label>
              {art ? (
                <button type="button" className="dw-btn" onClick={() => setArt((old) => { if (old) URL.revokeObjectURL(old.url); return null; })}>
                  <X size={16} /> Take it out
                </button>
              ) : (
                <small className="dw-dim">Your cover, for example. It moves with the bass.</small>
              )}
            </div>
            {lyrics.length ? (
              <label className="dw-check">
                <Switch on={words} onChange={(on) => filming === null && setWords(on)} label="Show the lyrics" />
                <span>
                  Show the lyrics
                  <small>Each line when it is sung, as you timed it in the prompter.</small>
                </span>
              </label>
            ) : project.lyrics.trim() ? (
              <p className="dw-dim">Want the lyrics in the video? Time them once in Lyrics, Prompter.</p>
            ) : null}
            {filming !== null ? (
              <div className="dw-drive-job" role="status" data-video-job>
                <Clapperboard size={17} />
                <span>
                  Filming, {clock(Math.max(0, clip.seconds - filming))} to go. Keep this open until it is done.
                  <progress max={clip.seconds} value={filming} />
                </span>
                <button type="button" className="dw-btn dw-btn-sm" onClick={() => stop.current?.abort()}>
                  Stop
                </button>
              </div>
            ) : (
              <button type="button" className="dw-btn dw-btn-primary" onClick={() => void make()} disabled={!scene} data-video-make>
                <Clapperboard size={16} /> Make the video
              </button>
            )}
          </>
        )}
        {error ? <p className="dw-error" role="alert">{error}</p> : null}
      </div>
    </Sheet>
  );
}

/** The song's waveform with the part that is filmed: drag it, or step with the arrow keys. */
function ClipWave({ bars, length, from, seconds, hook, onChange }: { bars: readonly WaveBar[]; length: number; from: number; seconds: number; hook: number; onChange: (from: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const grab = useRef<number | null>(null);
  const at = (x: number) => {
    const b = box.current?.getBoundingClientRect();
    return b ? ((x - b.left) / b.width) * length : 0;
  };
  const go = (v: number) => onChange(Math.round(Math.min(Math.max(0, v), length - seconds) * 10) / 10);
  return (
    <div className="dw-field">
      <span>
        From {clock(from)} to {clock(from + seconds)}
        {Math.abs(from - hook) > 0.6 ? (
          <button type="button" className="dw-link-btn" onClick={() => go(hook)}>
            Back to the loudest part
          </button>
        ) : null}
      </span>
      <div
        ref={box}
        className="dw-clipwave"
        role="slider"
        tabIndex={0}
        aria-label="Part of the song in the video"
        aria-valuemin={0}
        aria-valuemax={Math.round(length - seconds)}
        aria-valuenow={Math.round(from)}
        aria-valuetext={`From ${clock(from)}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const x = at(e.clientX);
          grab.current = x >= from && x <= from + seconds ? x - from : seconds / 2;
          go(x - grab.current);
        }}
        onPointerMove={(e) => {
          if (grab.current !== null) go(at(e.clientX) - grab.current);
        }}
        onPointerUp={() => (grab.current = null)}
        onPointerCancel={() => (grab.current = null)}
        onKeyDown={(e) => {
          const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!by) return;
          e.preventDefault();
          e.stopPropagation();
          go(from + by * (e.shiftKey ? 5 : 1));
        }}
        data-video-wave
      >
        {bars.map((b, i) => {
          const t = ((i + 0.5) / bars.length) * length;
          return <i key={i} className={t >= from && t <= from + seconds ? "is-in" : undefined} style={{ height: `${Math.max(6, b.peak * 92)}%` }} />;
        })}
      </div>
    </div>
  );
}
