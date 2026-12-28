"use client";

// 999 Studio (1.110.0) — filming the song video: the picture is drawn while the song plays, and the browser's own recorder
// keeps both. It takes as long as the clip is. No server, no upload: the file is made on the device.

import { pickVideoMime } from "@/lib/snap";
import { type VideoLayers, type VideoScene, drawVideoFrame, videoBits } from "@/lib/dawVideo";

export class VideoStopped extends Error {}

export const canFilm = (): boolean => typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function" && !!pickVideoMime((m) => MediaRecorder.isTypeSupported(m));

export interface FilmOptions {
  context: AudioContext;
  buffer: AudioBuffer;
  scene: VideoScene;
  layers: VideoLayers;
  /** where the clip begins in the song */
  from: number;
  signal: AbortSignal;
  onProgress: (seconds: number) => void;
  /** hear it while it is being made */
  aloud: boolean;
}

/** Draws and records the clip. Throws VideoStopped when it was called off or the app went to the background. */
export async function filmVideo(canvas: HTMLCanvasElement, o: FilmOptions): Promise<{ blob: Blob; ext: string }> {
  const kind = pickVideoMime((m) => MediaRecorder.isTypeSupported(m));
  const g = canvas.getContext("2d", { alpha: false });
  if (!kind || !g) throw new Error("This browser can’t make videos. Update it, or use the waveform picture.");
  const { context: c, scene, layers } = o;
  canvas.width = scene.plan.w;
  canvas.height = scene.plan.h;
  drawVideoFrame(g, scene, layers, 0);
  await c.resume();

  const out = c.createMediaStreamDestination();
  const gain = c.createGain();
  gain.connect(out);
  if (o.aloud) gain.connect(c.destination);
  const src = c.createBufferSource();
  src.buffer = o.buffer;
  src.connect(gain);
  const picture = canvas.captureStream(scene.motion.fps);
  const stream = new MediaStream([...picture.getVideoTracks(), ...out.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { mimeType: kind.mime, videoBitsPerSecond: videoBits(scene.seconds), audioBitsPerSecond: 256_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  // the screen stays on: asleep, the phone would stop drawing
  const awake = await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").catch(() => null);

  let raf = 0;
  let started = 0;
  const seconds = scene.seconds;
  try {
    await new Promise<void>((done, fail) => {
      const stopped = (why: string) => fail(new VideoStopped(why));
      const hidden = () => document.visibilityState === "hidden" && stopped("The video stopped because the app went to the background. Keep it open until it is done.");
      if (o.signal.aborted) return stopped("");
      o.signal.addEventListener("abort", () => stopped(""), { once: true });
      document.addEventListener("visibilitychange", hidden);
      const clean = () => document.removeEventListener("visibilitychange", hidden);
      rec.onerror = () => fail(new Error("The browser stopped recording the video. Try a shorter clip."));
      rec.onstop = () => done();
      o.signal.addEventListener("abort", clean, { once: true });
      let last = -1;
      let said = 0;
      const frame = () => {
        const t = c.currentTime - started;
        if (t >= seconds) {
          clean();
          if (rec.state !== "inactive") rec.stop();
          return;
        }
        const n = Math.floor(Math.max(0, t) * scene.motion.fps);
        if (n !== last) {
          last = n;
          drawVideoFrame(g, scene, layers, Math.max(0, t));
        }
        if (t - said > 0.2) {
          said = t;
          o.onProgress(t);
        }
        raf = requestAnimationFrame(frame);
      };
      rec.onstart = () => {
        started = c.currentTime + 0.03;
        const whole = seconds >= o.buffer.duration - 0.05;
        gain.gain.setValueAtTime(whole ? 1 : 0, started);
        if (!whole) {
          // a clip cut out of a song comes and goes softly
          gain.gain.linearRampToValueAtTime(1, started + 0.03);
          gain.gain.setValueAtTime(1, started + seconds - Math.min(0.6, seconds / 4));
          gain.gain.linearRampToValueAtTime(0, started + seconds - 0.02);
        }
        src.start(started, o.from);
        raf = requestAnimationFrame(frame);
      };
      rec.start(500);
    });
  } finally {
    cancelAnimationFrame(raf);
    rec.onstop = null;
    if (rec.state !== "inactive") rec.stop();
    try {
      src.stop();
    } catch {
      /* it never began */
    }
    src.disconnect();
    gain.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void awake?.release().catch(() => undefined);
  }
  const blob = new Blob(chunks, { type: kind.mime.split(";")[0] });
  if (blob.size < 2000) throw new Error("The video came out empty. Try again, or pick a shorter clip.");
  return { blob, ext: kind.ext };
}
