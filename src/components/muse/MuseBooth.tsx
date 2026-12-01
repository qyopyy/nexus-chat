"use client";

import { useEffect, useRef, useState } from "react";
import { CLIP_SECONDS, clipCaption, ownSoundFile, type BoothSpeed } from "@/lib/museBooth";

type EffectId = "plain" | "warm" | "cool" | "grain" | "neon" | "noir";
const EFFECTS: { id: EffectId; label: string; filter: string }[] = [
  { id: "plain", label: "Plain", filter: "none" },
  { id: "warm", label: "Warm", filter: "sepia(0.35) saturate(1.2)" },
  { id: "cool", label: "Cool", filter: "saturate(0.8) hue-rotate(20deg)" },
  { id: "grain", label: "Grain", filter: "contrast(1.15) grayscale(0.15)" },
  { id: "neon", label: "Neon", filter: "saturate(1.8) hue-rotate(280deg) contrast(1.1)" },
  { id: "noir", label: "Noir", filter: "grayscale(1) contrast(1.2)" },
];
const SPEEDS: BoothSpeed[] = [0.5, 0.75, 1, 1.5, 2];

type Clip = { id: string; title: string; effect: EffectId; sound: string; duet: boolean; at: number; url: string; caption: string };

const DB = "nexus-booth";
const STORE = "clips";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function drawCaption(ctx: CanvasRenderingContext2D, text: string, w: number, h: number) {
  if (!text) return;
  ctx.save();
  ctx.filter = "none";
  ctx.font = "700 26px sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(0,0,0,0.85)";
  ctx.fillStyle = "#fff";
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > w - 36 && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 3);
  shown.forEach((row, i) => {
    const y = h - 96 + i * 32;
    ctx.strokeText(row, w / 2, y);
    ctx.fillText(row, w / 2, y);
  });
  ctx.restore();
}

export default function MuseBooth({ onBack }: { onBack?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const [effect, setEffect] = useState<EffectId>("warm");
  const [soundName, setSoundName] = useState("");
  const [soundUrl, setSoundUrl] = useState<string | null>(null);
  const [soundError, setSoundError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [left, setLeft] = useState(CLIP_SECONDS);
  const [clips, setClips] = useState<Clip[]>([]);
  const [duet, setDuet] = useState(false);
  const [speed, setSpeed] = useState<BoothSpeed>(1);
  const [caption, setCaption] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const filter = EFFECTS.find((item) => item.id === effect)?.filter ?? "none";

  useEffect(() => {
    let live = true;
    void idb()
      .then(async (db) => {
        const rows = await new Promise<{ id: string; title: string; effect: EffectId; sound: string; duet: boolean; at: number; blob: Blob; caption?: string }[]>((resolve, reject) => {
          const tx = db.transaction(STORE, "readonly");
          const req = tx.objectStore(STORE).getAll();
          req.onsuccess = () => resolve(req.result ?? []);
          req.onerror = () => reject(req.error);
        });
        if (!live) return;
        setClips(rows.sort((a, b) => b.at - a.at).map((row) => ({ ...row, caption: row.caption ?? "", url: URL.createObjectURL(row.blob) })));
      })
      .catch(() => setNote("Clips stay in this browser. Storage could not be opened."));
    return () => {
      live = false;
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const openCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: true });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setNote(null);
    } catch {
      setNote("Camera permission is needed to record a clip.");
    }
  };

  const pickSound = (file: File) => {
    const check = ownSoundFile(file.name, file.type);
    if (!check.ok) {
      setSoundError(check.error);
      return;
    }
    if (soundUrl) URL.revokeObjectURL(soundUrl);
    setSoundError(null);
    setSoundName(file.name);
    setSoundUrl(URL.createObjectURL(file));
  };

  const record = async () => {
    if (recording) return;
    if (!streamRef.current) await openCamera();
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = 360;
    canvas.height = 640;
    const line = clipCaption(caption);
    const duetClip = duet ? clips[0] : null;
    const duetVideo = duetClip ? document.createElement("video") : null;
    if (duetVideo && duetClip) {
      duetVideo.src = duetClip.url;
      duetVideo.muted = true;
      duetVideo.loop = true;
      await duetVideo.play().catch(() => undefined);
    }
    let raf = 0;
    const draw = () => {
      ctx.filter = filter;
      if (duetVideo && duetVideo.readyState >= 2) {
        ctx.drawImage(duetVideo, 0, 0, canvas.width / 2, canvas.height);
        ctx.drawImage(video, canvas.width / 2, 0, canvas.width / 2, canvas.height);
      } else {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
      drawCaption(ctx, line, canvas.width, canvas.height);
      raf = requestAnimationFrame(draw);
    };
    draw();

    const audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    const mic = streamRef.current.getAudioTracks()[0];
    if (mic) audioCtx.createMediaStreamSource(new MediaStream([mic])).connect(dest);
    let sound: HTMLAudioElement | null = null;
    if (soundUrl) {
      sound = new Audio(soundUrl);
      sound.loop = true;
      sound.playbackRate = speed;
      const src = audioCtx.createMediaElementSource(sound);
      src.connect(dest);
      src.connect(audioCtx.destination);
      await sound.play().catch(() => setNote("The sound could not play. The clip will still record."));
    }
    const canvasStream = canvas.captureStream(30);
    const mixed = new MediaStream([...canvasStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
      ? "video/webm;codecs=vp9,opus"
      : MediaRecorder.isTypeSupported("video/webm")
        ? "video/webm"
        : "";
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(mixed, mime ? { mimeType: mime } : undefined);
    const stop = () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      cancelAnimationFrame(raf);
      duetVideo?.pause();
      sound?.pause();
      if (rec.state !== "inactive") rec.stop();
      void audioCtx.close();
    };
    rec.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: rec.mimeType || "video/webm" });
      const row = {
        id: `clip-${Date.now()}`,
        title: soundName || line || "Untitled clip",
        effect,
        sound: soundName,
        duet: !!duetClip,
        at: Date.now(),
        blob,
        caption: line,
      };
      void idb().then((db) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(row);
      });
      setClips((list) => [{ ...row, url: URL.createObjectURL(blob) }, ...list]);
      setRecording(false);
      setLeft(CLIP_SECONDS);
    };
    rec.start();
    setRecording(true);
    setLeft(CLIP_SECONDS);
    const started = Date.now();
    timerRef.current = window.setInterval(() => {
      const remain = Math.max(0, CLIP_SECONDS - Math.floor((Date.now() - started) / 1000));
      setLeft(remain);
      if (remain <= 0) stop();
    }, 200);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-black text-white">
      <header className="flex items-center gap-3 px-4 py-3">
        {onBack && <button type="button" onClick={onBack} className="text-sm text-white/70">Back</button>}
        <div>
          <h1 className="text-lg font-black">Nexus Booth</h1>
          <p className="text-xs text-white/50">Fifteen-second vertical clips, a sound you already own, effects, a caption, and a side-by-side duet. Nexus does not pull songs from YouTube or Spotify.</p>
        </div>
      </header>
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-4 pb-6 lg:grid-cols-[380px_1fr]">
        <section>
          <div className="relative mx-auto aspect-[9/16] w-full max-w-[360px] overflow-hidden rounded-3xl bg-zinc-900">
            <video ref={videoRef} muted playsInline className={recording ? "absolute inset-0 size-full object-cover opacity-0" : "size-full object-cover"} style={{ filter }} />
            <canvas ref={canvasRef} className={recording ? "absolute inset-0 size-full object-cover" : "hidden"} />
            {!recording && caption.trim() && <p className="pointer-events-none absolute inset-x-4 bottom-8 text-center text-lg font-bold [text-shadow:0_2px_0_#000]">{clipCaption(caption)}</p>}
            {recording && <div className="absolute top-3 left-3 rounded-full bg-red-500 px-2 py-1 text-xs font-bold">{left}s</div>}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {EFFECTS.map((item) => (
              <button key={item.id} type="button" aria-pressed={effect === item.id} onClick={() => setEffect(item.id)} className={`rounded-full px-3 py-1 text-xs font-semibold ${effect === item.id ? "bg-white text-black" : "bg-white/10"}`}>{item.label}</button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {SPEEDS.map((item) => (
              <button key={item} type="button" aria-pressed={speed === item} onClick={() => setSpeed(item)} className={`rounded-full px-3 py-1 text-xs font-semibold ${speed === item ? "bg-rose-500" : "bg-white/10"}`}>{item}×</button>
            ))}
          </div>
          <label className="mt-3 block text-xs text-white/60">Caption
            <input value={caption} maxLength={80} onChange={(event) => setCaption(event.target.value)} placeholder="Say it on the clip" className="mt-1 w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white outline-none" />
          </label>
          <label className="mt-3 block text-xs text-white/60">Your sound
            <input type="file" accept="audio/*" className="mt-1 block w-full text-sm" onChange={(event) => { const file = event.target.files?.[0]; if (file) pickSound(file); }} />
          </label>
          {soundName && <p className="mt-1 text-xs text-white/60">{soundName}</p>}
          {soundError && <p className="mt-1 text-xs text-red-300">{soundError}</p>}
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={duet} onChange={(event) => setDuet(event.target.checked)} disabled={!clips.length} /> Duet beside your latest clip</label>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void openCamera()} className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold">Camera</button>
            <button type="button" disabled={recording} onClick={() => void record()} className="rounded-full bg-rose-500 px-4 py-2 text-sm font-bold disabled:opacity-40">{recording ? "Recording" : `Record ${CLIP_SECONDS}s`}</button>
          </div>
          {note && <p className="mt-2 text-xs text-white/50">{note}</p>}
        </section>
        <section className="mx-auto flex w-full max-w-[380px] snap-y snap-mandatory flex-col gap-6">
          {clips.length === 0 && <p className="text-sm text-white/50">Your clips show up here, newest first, and stay on this device.</p>}
          {clips.map((clip) => (
            <article key={clip.id} className="snap-start">
              <video src={clip.url} controls playsInline className="aspect-[9/16] w-full rounded-3xl bg-zinc-900 object-cover" />
              <p className="mt-2 text-sm font-semibold">{clip.caption || clip.title}</p>
              <p className="text-xs text-white/50">{clip.effect}{clip.duet ? " · duet" : ""}{clip.sound ? ` · ${clip.sound}` : ""}</p>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
