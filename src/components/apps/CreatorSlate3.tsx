"use client";

/**
 * Creator slate part 3 (2026-12-23) — BPM + Key Detector, Loudness
 * Checker, Cover-Art Safe-Zone Checker, Metadata / ISRC Sheet Generator
 * and the Collab Brief Board. All analysis runs on-device; anything the
 * machine guesses is labelled an estimate, and documents live in
 * localStorage.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, FileText, Image as ImageIcon, Music, Plus, Trash2, Users, Volume2 } from "lucide-react";
import AppFrame from "./AppFrame";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { saveBlob } from "@/lib/saveFile";
import { blendBpm, chromaFromSamples, chromaToKey, estimateBpmFromOnsets, foldBpm, onsetEnvelope, tapTempoBpm, type KeyEstimate } from "@/lib/bpmKey";
import { LOUDNESS_TARGETS, analyseLoudness, verdictFor, type LoudnessResult } from "@/lib/loudness";
import { CROP_SPECS, cropCuts, rectToPreview, safeZoneFor, type CropSpec } from "@/lib/coverSafeZone";
import {
  emptyTrack,
  formatIsrc,
  loadTracks,
  saveTracks,
  trackToText,
  tracksToCsv,
  validateIsrc,
  validateTrack,
  validateUpc,
  type TrackMetadata,
} from "@/lib/metadataSheet";
import {
  briefToText,
  daysUntil,
  emptyBrief,
  emptyOffer,
  loadBriefs,
  parseTags,
  saveBriefs,
  validateBrief,
  type CollabBrief,
} from "@/lib/collabBrief";

type P = { onBack: () => void; mobile?: boolean };
const box = "rounded-2xl bg-side p-4 sm:p-5";
const field = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60";
const smallField = "rounded-lg bg-black/25 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const btn = "rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const btnGhost = "rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80 disabled:opacity-40";

function download(text: string, name: string, type = "text/plain") {
  void saveBlob(new Blob([text], { type }), name);
}

function copyText(text: string, label: string) {
  void navigator.clipboard?.writeText(text);
  toast(label, "success");
}

async function decodeFile(file: File): Promise<AudioBuffer> {
  const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  try {
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

function monoSamples(buf: AudioBuffer, maxSeconds = 180): Float32Array {
  const len = Math.min(buf.length, Math.floor(buf.sampleRate * maxSeconds));
  const out = new Float32Array(len);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) out[i] += data[i] / buf.numberOfChannels;
  }
  return out;
}

/* ───────────────────── 1 · BPM + Key Detector ─────────────────────── */

export function BpmKeyDetector({ onBack, mobile }: P) {
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [bpm, setBpm] = useState(0);
  const [key, setKey] = useState<KeyEstimate | null>(null);
  const [duration, setDuration] = useState(0);
  const [taps, setTaps] = useState<number[]>([]);
  const tapBpm = useMemo(() => tapTempoBpm(taps), [taps]);
  const finalBpm = blendBpm(bpm, tapBpm);

  const analyse = async (file: File) => {
    setBusy(true);
    setFileName(file.name);
    try {
      const buf = await decodeFile(file);
      setDuration(Math.round(buf.duration * 10) / 10);
      const mono = monoSamples(buf);
      const env = onsetEnvelope(mono, buf.sampleRate, 0.01);
      setBpm(foldBpm(estimateBpmFromOnsets(env, 0.01)));
      setKey(chromaToKey(chromaFromSamples(mono, buf.sampleRate)));
    } catch {
      toast("Could not decode that audio file", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppFrame title="BPM + Key Detector" Icon={Music} iconClass="text-[#ff8a5c]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "space-y-3")}>
        <label className={cn(btn, "inline-block cursor-pointer")}>
          {busy ? "Analysing…" : "Choose an audio file"}
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void analyse(f);
              e.target.value = "";
            }}
          />
        </label>
        {fileName && <span className="ml-2 text-sm text-sub">{fileName}{duration ? ` · ${duration}s` : ""}</span>}
        <p className="text-xs text-sub">
          Analysis happens on this device — nothing is uploaded. BPM and key are <strong>estimates</strong> from onset autocorrelation and chroma matching; trust your ears over the numbers.
        </p>
      </div>
      {(bpm > 0 || key) && (
        <div className={cn(box, "grid gap-4 sm:grid-cols-3")}>
          <div>
            <div className="text-sm font-semibold text-sub">Estimated BPM</div>
            <div className="text-4xl font-black tabular-nums">{bpm > 0 ? bpm : "—"}</div>
          </div>
          <div>
            <div className="text-sm font-semibold text-sub">Estimated key</div>
            <div className="text-4xl font-black">{key ? key.name : "—"}</div>
            {key && <div className="text-sm text-sub">match confidence {Math.round(key.confidence * 100)}%</div>}
          </div>
          <div>
            <div className="text-sm font-semibold text-sub">Final (with your taps)</div>
            <div className="text-4xl font-black tabular-nums text-accent">{finalBpm > 0 ? finalBpm : "—"}</div>
          </div>
        </div>
      )}
      <div className={cn(box, "space-y-3")}>
        <div className="font-bold">Tap tempo correction</div>
        <p className="text-sm text-sub">Play the track and tap on the beat — at least 4 taps. Your taps average with (and can override the octave of) the machine estimate.</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className={cn(btn, "px-8 py-4 text-lg")}
            onClick={() => setTaps((t) => [...t.slice(-11), Date.now()])}
          >
            TAP
          </button>
          <span className="text-sm tabular-nums text-sub">{taps.length} taps{tapBpm > 0 ? ` · ${tapBpm} BPM` : ""}</span>
          <button className={btnGhost} onClick={() => setTaps([])}>
            Reset taps
          </button>
        </div>
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 2 · Loudness Checker ───────────────────────── */

export function LoudnessChecker({ onBack, mobile }: P) {
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LoudnessResult | null>(null);

  const analyse = async (file: File) => {
    setBusy(true);
    setFileName(file.name);
    try {
      const buf = await decodeFile(file);
      const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
      setResult(analyseLoudness(channels, buf.sampleRate));
    } catch {
      toast("Could not decode that audio file", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppFrame title="Loudness Checker" Icon={Volume2} iconClass="text-[#4fc3f7]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "space-y-3")}>
        <label className={cn(btn, "inline-block cursor-pointer")}>
          {busy ? "Measuring…" : "Choose an audio file"}
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void analyse(f);
              e.target.value = "";
            }}
          />
        </label>
        {fileName && <span className="ml-2 text-sm text-sub">{fileName}</span>}
        <p className="text-xs text-sub">
          ⚠️ This is an on-device <strong>estimate</strong> using a K-weighting approximation — it is <strong>not</strong> a certified BS.1770 loudness meter. Use it for release-prep guidance, and confirm final masters with your distributor's meter if it matters.
        </p>
      </div>
      {result && (
        <>
          <div className={cn(box, "grid gap-4 sm:grid-cols-4")}>
            {[
              ["Integrated (est.)", `${result.integratedLufs.toFixed(1)} LUFS`],
              ["RMS", `${result.rmsDb.toFixed(1)} dBFS`],
              ["Sample peak", `${result.peakDb.toFixed(1)} dBFS`],
              ["True peak (est. ×4)", `${result.truePeakDbtp.toFixed(1)} dBTP`],
            ].map(([label, value]) => (
              <div key={label}>
                <div className="text-sm font-semibold text-sub">{label}</div>
                <div className="text-2xl font-black tabular-nums">{value}</div>
              </div>
            ))}
          </div>
          <div className={cn(box, "space-y-3")}>
            <div className="font-bold">Platform targets</div>
            {LOUDNESS_TARGETS.map((t) => {
              const v = verdictFor(result, t);
              return (
                <div key={t.id} className="rounded-xl bg-black/20 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{t.name}</span>
                    <span className="text-sm text-sub">target {t.lufs} LUFS · ceiling {t.maxTruePeak} dBTP</span>
                    <span
                      className={cn(
                        "ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold",
                        v.status === "pass" && "bg-emerald-500/20 text-emerald-300",
                        v.status === "loud" && "bg-amber-500/20 text-amber-300",
                        v.status === "quiet" && "bg-sky-500/20 text-sky-300",
                        v.status === "clipping-risk" && "bg-red-500/20 text-red-300",
                      )}
                    >
                      {v.status === "pass" ? "PASS" : v.status === "loud" ? `${v.gainDeltaDb} dB hot` : v.status === "quiet" ? `${v.gainDeltaDb} dB under` : "CLIPPING RISK"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-sub">{v.guidance}</p>
                </div>
              );
            })}
          </div>
        </>
      )}
    </AppFrame>
  );
}

/* ───────────────── 3 · Cover-Art Safe-Zone Checker ────────────────── */

export function CoverSafeZone({ onBack, mobile }: P) {
  const [img, setImg] = useState<{ url: string; w: number; h: number } | null>(null);
  const [specId, setSpecId] = useState(CROP_SPECS[0].id);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spec: CropSpec = CROP_SPECS.find((s) => s.id === specId) ?? CROP_SPECS[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = (canvas.width = 640);
    const H = (canvas.height = 640);
    ctx.clearRect(0, 0, W, H);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(W / img.w, H / img.h);
      const dw = img.w * scale;
      const dh = img.h * scale;
      ctx.drawImage(image, (W - dw) / 2, (H - dh) / 2, dw, dh);
      const { crop, safe } = safeZoneFor(img.w, img.h, spec);
      const cp = rectToPreview(crop, img.w, img.h, W, H);
      const sp = rectToPreview(safe, img.w, img.h, W, H);
      // dim everything outside the crop
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(0, 0, W, cp.y);
      ctx.fillRect(0, cp.y + cp.h, W, H - (cp.y + cp.h));
      ctx.fillRect(0, cp.y, cp.x, cp.h);
      ctx.fillRect(cp.x + cp.w, cp.y, W - (cp.x + cp.w), cp.h);
      ctx.strokeStyle = "#ff5252";
      ctx.lineWidth = 3;
      ctx.strokeRect(cp.x, cp.y, cp.w, cp.h);
      ctx.strokeStyle = "#69f0ae";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(sp.x, sp.y, sp.w, sp.h);
      ctx.setLineDash([]);
    };
    image.src = img.url;
  }, [img, spec]);

  return (
    <AppFrame title="Cover-Art Safe Zones" Icon={ImageIcon} iconClass="text-[#ffd54f]" mobile={mobile} onBack={onBack} wide>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cn(box, "space-y-3")}>
          <label className={cn(btn, "inline-block cursor-pointer")}>
            Choose cover art
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const url = URL.createObjectURL(f);
                const image = new Image();
                image.onload = () => setImg({ url, w: image.naturalWidth, h: image.naturalHeight });
                image.src = url;
                e.target.value = "";
              }}
            />
          </label>
          {img && (
            <p className="text-sm text-sub">
              {img.w}×{img.h}px{img.w < 3000 ? " — below the 3000×3000 most distributors want for a square cover." : ""}
            </p>
          )}
          <div className="space-y-2">
            {CROP_SPECS.map((s) => {
              const cuts = img ? cropCuts(img.w, img.h, s) : false;
              const cov = img ? Math.round(safeZoneFor(img.w, img.h, s).coverage * 100) : null;
              return (
                <button key={s.id} onClick={() => setSpecId(s.id)} className={cn("block w-full rounded-xl p-3 text-left", specId === s.id ? "bg-accent/20 ring-2 ring-accent/60" : "bg-black/20")}>
                  <span className="font-semibold">{s.platform} — {s.name}</span>
                  {img && (
                    <span className={cn("ml-2 text-sm", cuts ? "text-amber-300" : "text-emerald-300")}>
                      {cuts ? `crops to ${cov}% of the image` : "no crop — full image kept"}
                    </span>
                  )}
                  <span className="block text-sm text-sub">{s.note}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-sub">Red = the crop this platform shows. Green dashed = text-safe area inside it. Anything important outside the red box will be cut; anything outside the green box may be unreadably small or clipped on some surfaces.</p>
        </div>
        <div className={cn(box, "flex items-center justify-center")}>
          {img ? (
            <canvas ref={canvasRef} className="w-full max-w-[440px] rounded-2xl" style={{ aspectRatio: "1" }} aria-label={`Safe-zone preview for ${spec.platform} ${spec.name}`} />
          ) : (
            <p className="py-16 text-center text-sm text-sub">Upload your artwork to preview every platform crop.</p>
          )}
        </div>
      </div>
    </AppFrame>
  );
}

/* ──────────────── 4 · Metadata / ISRC Sheet Generator ─────────────── */

export function MetadataSheet({ onBack, mobile }: P) {
  const [tracks, setTracks] = useState<TrackMetadata[]>([]);
  const [curId, setCurId] = useState("");
  useEffect(() => {
    const loaded = loadTracks();
    const all = loaded.length ? loaded : [emptyTrack()];
    setTracks(all);
    setCurId(all[0].id);
  }, []);
  const track = tracks.find((t) => t.id === curId) ?? tracks[0];
  const update = (next: TrackMetadata) => {
    const all = tracks.map((t) => (t.id === next.id ? { ...next, updatedAt: Date.now() } : t));
    setTracks(all);
    saveTracks(all);
  };
  if (!track) return null;
  const isrc = validateIsrc(track.isrc);
  const upc = validateUpc(track.upc);
  const issues = validateTrack(track);
  const set = (patch: Partial<TrackMetadata>) => update({ ...track, ...patch });

  return (
    <AppFrame title="Metadata / ISRC Sheet" Icon={FileText} iconClass="text-[#b388ff]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "flex flex-wrap items-center gap-2")}>
        <span className="text-sm font-semibold text-sub">Tracks</span>
        <select value={track.id} onChange={(e) => setCurId(e.target.value)} className={cn(smallField, "min-w-0 flex-1")}>
          {tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title || "Untitled"} — {t.primaryArtist || "no artist"}
            </option>
          ))}
        </select>
        <button
          className={btnGhost}
          onClick={() => {
            const t = emptyTrack();
            const all = [t, ...tracks];
            setTracks(all);
            saveTracks(all);
            setCurId(t.id);
          }}
        >
          <Plus className="mr-1 inline size-4" /> New
        </button>
        <button
          className={btnGhost}
          aria-label="Delete track"
          onClick={() => {
            const all = tracks.filter((t) => t.id !== track.id);
            const next = all.length ? all : [emptyTrack()];
            setTracks(next);
            saveTracks(next);
            setCurId(next[0].id);
          }}
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className={cn(box, "grid gap-3 sm:grid-cols-2")}>
        <label className="text-sm font-semibold text-sub">Title<input value={track.title} onChange={(e) => set({ title: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">Version (optional)<input value={track.version} onChange={(e) => set({ version: e.target.value })} className={cn(field, "mt-1")} placeholder="Radio Edit, Remix…" /></label>
        <label className="text-sm font-semibold text-sub">Primary artist<input value={track.primaryArtist} onChange={(e) => set({ primaryArtist: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">Featured artists<input value={track.featuredArtists} onChange={(e) => set({ featuredArtists: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">
          ISRC
          <input value={track.isrc} onChange={(e) => set({ isrc: e.target.value })} className={cn(field, "mt-1")} placeholder="HU-A25-26-00001" />
          {track.isrc && <span className={cn("mt-1 block text-xs", isrc.ok ? "text-emerald-300" : "text-dnd")}>{isrc.ok ? `✓ ${formatIsrc(track.isrc)}` : isrc.message}</span>}
        </label>
        <label className="text-sm font-semibold text-sub">
          UPC / EAN (release level)
          <input value={track.upc} onChange={(e) => set({ upc: e.target.value })} className={cn(field, "mt-1")} placeholder="036000291452" />
          {track.upc && <span className={cn("mt-1 block text-xs", upc.ok ? "text-emerald-300" : "text-dnd")}>{upc.message}</span>}
        </label>
        <label className="text-sm font-semibold text-sub">Genre<input value={track.genre} onChange={(e) => set({ genre: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">Subgenre<input value={track.subGenre} onChange={(e) => set({ subGenre: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">Release date<input type="date" value={track.releaseDate} onChange={(e) => set({ releaseDate: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">Label<input value={track.label} onChange={(e) => set({ label: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">Writers / composers<input value={track.writers} onChange={(e) => set({ writers: e.target.value })} className={cn(field, "mt-1")} placeholder="Comma separated" /></label>
        <label className="text-sm font-semibold text-sub">Producers<input value={track.producers} onChange={(e) => set({ producers: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">Writer PRO<input value={track.pro} onChange={(e) => set({ pro: e.target.value })} className={cn(field, "mt-1")} placeholder="ARTISJUS, ASCAP, BMI…" /></label>
        <label className="text-sm font-semibold text-sub">Language<input value={track.language} onChange={(e) => set({ language: e.target.value })} className={cn(field, "mt-1")} placeholder="en, hu, instrumental…" /></label>
        <label className="text-sm font-semibold text-sub">℗ line<input value={track.copyrightP} onChange={(e) => set({ copyrightP: e.target.value })} className={cn(field, "mt-1")} placeholder="2026 Label Name" /></label>
        <label className="text-sm font-semibold text-sub">© line<input value={track.copyrightC} onChange={(e) => set({ copyrightC: e.target.value })} className={cn(field, "mt-1")} placeholder="2026 Writer Names" /></label>
        <label className="flex items-center gap-2 text-sm font-semibold text-sub">
          <input type="checkbox" checked={track.explicit} onChange={(e) => set({ explicit: e.target.checked })} className="size-4 accent-[#5865f2]" />
          Explicit lyrics
        </label>
      </div>
      <div className={cn(box, "space-y-3")}>
        {issues.length > 0 && (
          <ul className="space-y-1 text-sm text-amber-300">
            {issues.map((i, ix) => (
              <li key={ix}>• {i}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => download(tracksToCsv(tracks), "metadata.csv", "text/csv")}>
            Export all tracks (.csv)
          </button>
          <button className={btnGhost} onClick={() => download(trackToText(track), `${track.title || "track"}-metadata.txt`)}>
            Export this sheet (.txt)
          </button>
          <button className={btnGhost} onClick={() => copyText(trackToText(track), "Metadata sheet copied")}>
            Copy sheet
          </button>
        </div>
        <p className="text-xs text-sub">The CSV is one row per track with distributor-style columns. Sheets are stored on this device only.</p>
      </div>
    </AppFrame>
  );
}

/* ───────────────────── 5 · Collab Brief Board ─────────────────────── */

export function CollabBriefBoard({ onBack, mobile }: P) {
  const [briefs, setBriefs] = useState<CollabBrief[]>([]);
  const [curId, setCurId] = useState("");
  const [tagInput, setTagInput] = useState("");
  useEffect(() => {
    const loaded = loadBriefs();
    const all = loaded.length ? loaded : [emptyBrief()];
    setBriefs(all);
    setCurId(all[0].id);
    setTagInput(all[0].vibeTags.join(", "));
  }, []);
  const brief = briefs.find((b) => b.id === curId) ?? briefs[0];
  const update = (next: CollabBrief) => {
    const all = briefs.map((b) => (b.id === next.id ? { ...next, updatedAt: Date.now() } : b));
    setBriefs(all);
    saveBriefs(all);
  };
  if (!brief) return null;
  const issues = validateBrief(brief);
  const days = daysUntil(brief.deadline);
  const set = (patch: Partial<CollabBrief>) => update({ ...brief, ...patch });

  return (
    <AppFrame title="Collab Brief Board" Icon={Users} iconClass="text-[#81c784]" mobile={mobile} onBack={onBack} wide>
      <div className={cn(box, "flex flex-wrap items-center gap-2")}>
        <span className="text-sm font-semibold text-sub">Briefs</span>
        <select
          value={brief.id}
          onChange={(e) => {
            setCurId(e.target.value);
            const b = briefs.find((x) => x.id === e.target.value);
            if (b) setTagInput(b.vibeTags.join(", "));
          }}
          className={cn(smallField, "min-w-0 flex-1")}
        >
          {briefs.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title || "Untitled brief"} · {b.status} · {b.offers.length} offers
            </option>
          ))}
        </select>
        <button
          className={btnGhost}
          onClick={() => {
            const b = emptyBrief();
            const all = [b, ...briefs];
            setBriefs(all);
            saveBriefs(all);
            setCurId(b.id);
            setTagInput("");
          }}
        >
          <Plus className="mr-1 inline size-4" /> New
        </button>
        <button
          className={btnGhost}
          aria-label="Delete brief"
          onClick={() => {
            const all = briefs.filter((b) => b.id !== brief.id);
            const next = all.length ? all : [emptyBrief()];
            setBriefs(next);
            saveBriefs(next);
            setCurId(next[0].id);
            setTagInput(next[0].vibeTags.join(", "));
          }}
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className={cn(box, "grid gap-3 sm:grid-cols-2")}>
        <label className="text-sm font-semibold text-sub sm:col-span-2">Beat title<input value={brief.title} onChange={(e) => set({ title: e.target.value })} className={cn(field, "mt-1")} placeholder="Dark phonk beat — needs a hook" /></label>
        <label className="text-sm font-semibold text-sub">BPM<input value={brief.bpm || ""} onChange={(e) => set({ bpm: Number(e.target.value) || 0 })} inputMode="numeric" className={cn(field, "mt-1")} placeholder="140" /></label>
        <label className="text-sm font-semibold text-sub">Key<input value={brief.musicalKey} onChange={(e) => set({ musicalKey: e.target.value })} className={cn(field, "mt-1")} placeholder="F# minor" /></label>
        <label className="text-sm font-semibold text-sub sm:col-span-2">
          Vibe tags (comma separated)
          <input
            value={tagInput}
            onChange={(e) => {
              setTagInput(e.target.value);
              set({ vibeTags: parseTags(e.target.value) });
            }}
            className={cn(field, "mt-1")}
            placeholder="dark, memphis, aggressive"
          />
        </label>
        <label className="text-sm font-semibold text-sub sm:col-span-2">
          Reference tracks (one per line)
          <textarea value={brief.references} onChange={(e) => set({ references: e.target.value })} rows={3} className={cn(field, "mt-1")} placeholder={"Suicideboys — …\nKen Carson — …"} />
        </label>
        <label className="text-sm font-semibold text-sub">Deadline<input type="date" value={brief.deadline} onChange={(e) => set({ deadline: e.target.value })} className={cn(field, "mt-1")} /></label>
        <label className="text-sm font-semibold text-sub">
          Status
          <select value={brief.status} onChange={(e) => set({ status: e.target.value as CollabBrief["status"] })} className={cn(field, "mt-1")}>
            <option value="open">Open for offers</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        {days !== null && (
          <p className={cn("text-sm sm:col-span-2", days < 0 ? "text-dnd" : "text-sub")}>
            {days < 0 ? `Deadline passed ${Math.abs(days)} day${days === -1 ? "" : "s"} ago` : days === 0 ? "Deadline is today" : `${days} day${days === 1 ? "" : "s"} left`}
          </p>
        )}
        {issues.length > 0 && (
          <ul className="space-y-1 text-sm text-amber-300 sm:col-span-2">
            {issues.map((i, ix) => (
              <li key={ix}>• {i}</li>
            ))}
          </ul>
        )}
      </div>
      <div className={cn(box, "space-y-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">Verse offers & notes ({brief.offers.length})</span>
          <button className={cn(btnGhost, "ml-auto")} onClick={() => set({ offers: [...brief.offers, emptyOffer()] })}>
            <Plus className="mr-1 inline size-4" /> Add offer
          </button>
        </div>
        {brief.offers.map((o) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 p-3">
            <input value={o.name} onChange={(e) => set({ offers: brief.offers.map((x) => (x.id === o.id ? { ...x, name: e.target.value } : x)) })} placeholder="Name" className={cn(smallField, "min-w-28 flex-1")} />
            <input value={o.note} onChange={(e) => set({ offers: brief.offers.map((x) => (x.id === o.id ? { ...x, note: e.target.value } : x)) })} placeholder="Offer / note (16 bars, hook, …)" className={cn(smallField, "min-w-40 flex-[2]")} />
            <input value={o.link} onChange={(e) => set({ offers: brief.offers.map((x) => (x.id === o.id ? { ...x, link: e.target.value } : x)) })} placeholder="Demo link" className={cn(smallField, "min-w-32 flex-1")} />
            <button onClick={() => set({ offers: brief.offers.filter((x) => x.id !== o.id) })} className="grid size-8 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove offer">
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        {brief.offers.length === 0 && <p className="py-2 text-center text-sm text-sub">No offers yet — export the brief and send it to your people.</p>}
        <div className="flex flex-wrap gap-2">
          <button className={btn} onClick={() => copyText(briefToText(brief), "Brief copied — send it anywhere")}>
            Copy brief as share text
          </button>
          <button className={btnGhost} onClick={() => download(briefToText(brief), `${brief.title || "collab-brief"}.txt`)}>
            Download (.txt)
          </button>
        </div>
        <p className="text-xs text-sub">
          <Activity className="mr-1 inline size-3.5" />
          This board lives on this device only — offers you collect here aren't synced to anyone. The share text is how the brief travels.
        </p>
      </div>
    </AppFrame>
  );
}
