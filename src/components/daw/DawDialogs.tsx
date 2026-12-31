"use client";

// 999 Studio — sheets and dialogs: add track, song settings, export /
// share / publish, keyboard shortcuts and the studio menu.
//
// 1.111.0: everything the Export sheet makes goes to this device or to
// Nexus Drive, whichever is picked at the top. FLAC and a picture of the
// song's waveform joined the list.

import { useEffect, useRef, useState } from "react";
import { AudioWaveform, Check, ChevronRight, Clapperboard, CloudUpload, Copy, Download, Drum, FileAudio, FileMusic, Gauge, Guitar, Keyboard, Layers, LockKeyhole, LogIn, LogOut, MicVocal, Music, Package, Palette, Piano, Send, Settings, Share2, ShieldCheck, ShieldPlus, Users, X } from "lucide-react";
import { type DawProject, MAX_BARS, MIN_BARS, MIN_BPM, MAX_BPM, NOTE_NAMES, SCALES, SCALE_IDS, type ScaleId, clampBpm, contentEndStep, encodeWav, keyLabel, stepsPerBar, stepsToSec } from "@/lib/daw";
import type { DriveSaved } from "@/lib/dawDrive";
import { type DriveWhat, fitsInDrive } from "@/lib/dawDriveRules";
import { LOUDNESS_TARGETS, type Loudness, type LoudnessTarget, loudnessTarget, loudnessText, measureLoudness, toLoudness } from "@/lib/dawLoudness";
import { type ExportFormat, type ExportRange, type FileKind, FORMAT_INFO, bitsOf, encodeAudio, exportRange, formatOf, kindOf, safeFileName, zipStore } from "@/lib/dawExport";
import { PICTURE_H, PICTURE_W, drawPicture, waveBars } from "@/lib/dawPicture";
import { PROJECT_FILE_EXT, formatBytes, writeProjectFile } from "@/lib/dawProjectFile";
import { NEXUS_RELEASE } from "@/lib/releaseNotes";
import { MASTER_PRESETS, getMasterPreset, getPatch, kitName, patchName } from "@/lib/dawSounds";
import { encodeMidi, midiTracks } from "@/lib/dawPro";
import { leftOutNote, publishToCutroom } from "@/lib/dawCloud";
import { isConfigured } from "@/lib/supabase";
import { DriveProgress, DriveResult, SignInNote, useDriveSave } from "./DawDrive";
import { DriveOpenSheet } from "./DawDriveSheets";
import { Seg, Stepper, Switch } from "./Knob";
import { type PendingFile, type Studio, deliverFile, isIosDevice, shareFile, studioLook } from "./dawUi";

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const scrim = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  /**
   * Closed by its X or by a tap beside it, a sheet leaves the way it came
   * (1.107.0): the stylesheet says for how long (--sheet-out × --mo, in
   * milliseconds; nothing when motion is off or the device asks for less of
   * it), and the owner is told once the sheet is out of sight.
   */
  const close = () => {
    if (closing) return;
    let ms = 0;
    if (scrim.current) {
      const cs = getComputedStyle(scrim.current);
      ms = (parseFloat(cs.getPropertyValue("--sheet-out")) || 0) * (parseFloat(cs.getPropertyValue("--mo")) || 1);
    }
    if (!(ms >= 1)) {
      onClose();
      return;
    }
    setClosing(true);
    timer.current = window.setTimeout(onClose, ms);
  };
  return (
    <div ref={scrim} className={`dw-scrim${closing ? " is-closing" : ""}`} onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className={`dw-sheet${wide ? " dw-sheet-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="dw-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="dw-ibtn" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="dw-sheet-body">{children}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Add track

const INSTRUMENT_PICKS: { id: string; label: string }[] = [
  { id: "studio-piano", label: "Piano" },
  { id: "dusty-ep", label: "Electric piano" },
  { id: "sub-808", label: "808 bass" },
  { id: "night-pluck", label: "Pluck" },
  { id: "satin-pad", label: "Pad" },
  { id: "razor-lead", label: "Lead" },
];

export function AddTrackDialog({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [fromDrive, setFromDrive] = useState(false);
  const done = (fn: () => void) => () => {
    fn();
    onClose();
  };
  if (fromDrive)
    return (
      <DriveOpenSheet
        userId={studio.userId}
        only="audio"
        onClose={onClose}
        onPick={(file) => {
          void studio.importAudio([file], null);
          onClose();
        }}
      />
    );
  return (
    <Sheet title="Add a track" onClose={onClose}>
      <div className="dw-add-list">
        <button type="button" className="dw-add" onClick={done(() => studio.addTrack("audio", { name: "Vocals", fxPreset: "vox-clean" }))}>
          <MicVocal size={22} />
          <span>
            <strong>Voice / mic</strong>
            <small>Record vocals or anything the microphone hears.</small>
          </span>
        </button>
        <button type="button" className="dw-add" onClick={done(() => studio.addTrack("drums", { name: kitName("trap-999"), instrument: "trap-999" }))}>
          <Drum size={22} />
          <span>
            <strong>Drum machine</strong>
            <small>Sixteen pads, six kits and a step sequencer.</small>
          </span>
        </button>
        <div className="dw-add dw-add-group">
          <Piano size={22} />
          <span>
            <strong>Instrument</strong>
            <small>Play it on the keys or write it in the piano roll.</small>
            <span className="dw-chips">
              {INSTRUMENT_PICKS.map((p) => (
                <button key={p.id} type="button" className="dw-chip" onClick={done(() => studio.addTrack("keys", { name: patchName(p.id), instrument: p.id }))}>
                  {p.label}
                </button>
              ))}
            </span>
          </span>
        </div>
        <button type="button" className="dw-add" onClick={done(() => studio.addTrack("audio", { name: "Guitar", fxPreset: "gtr-clean" }))}>
          <Guitar size={22} />
          <span>
            <strong>Guitar / line in</strong>
            <small>Record through an amp-style effects rack.</small>
          </span>
        </button>
        <button type="button" className="dw-add" onClick={() => fileRef.current?.click()}>
          <FileAudio size={22} />
          <span>
            <strong>Import audio</strong>
            <small>Bring in a beat, a stem or a voice memo (WAV, MP3, M4A…).</small>
          </span>
        </button>
        {!studio.guest && isConfigured ? (
          <button type="button" className="dw-add" onClick={() => setFromDrive(true)} data-add-from-drive>
            <CloudUpload size={22} />
            <span>
              <strong>Audio from Nexus Drive</strong>
              <small>A beat or stem you keep in your Drive.</small>
            </span>
          </button>
        ) : null}
        <button type="button" className="dw-add" onClick={done(() => studio.openTab("loops"))}>
          <Layers size={22} />
          <span>
            <strong>Browse loops</strong>
            <small>Drums, bass, chords and melodies that follow your key and tempo.</small>
          </span>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) {
            void studio.importAudio(files, null);
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Song settings

const REC_GRIDS = [
  { id: "off", label: "Off" },
  { id: "1/4", label: "1/4" },
  { id: "1/8", label: "1/8" },
  { id: "1/16", label: "1/16" },
  { id: "1/32", label: "1/32" },
];

export function SongDialog({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  const { project } = studio;
  const taps = useRef<number[]>([]);
  const [bpmText, setBpmText] = useState(String(project.bpm));
  const setBpm = (bpm: number) => {
    const v = clampBpm(bpm);
    setBpmText(String(v));
    studio.update((p) => ({ ...p, bpm: v }), "bpm");
  };
  const tap = () => {
    const now = performance.now();
    const list = [...taps.current.filter((t) => now - t < 2400), now];
    taps.current = list;
    if (list.length >= 3) {
      let sum = 0;
      for (let i = 1; i < list.length; i++) sum += list[i] - list[i - 1];
      setBpm(60000 / (sum / (list.length - 1)));
    }
  };
  const minBars = Math.max(MIN_BARS, Math.ceil(contentEndStep(project) / stepsPerBar(project)));

  return (
    <Sheet title="Song settings" onClose={onClose}>
      <div className="dw-form">
        <div className="dw-field">
          <span>Tempo</span>
          <div className="dw-tempo">
            <button type="button" className="dw-btn" onClick={() => setBpm(project.bpm - 1)} aria-label="Slower">
              −
            </button>
            <input
              className="dw-input dw-tempo-input"
              inputMode="numeric"
              value={bpmText}
              onChange={(e) => setBpmText(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
              onBlur={() => setBpm(Number(bpmText) || project.bpm)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              aria-label="Tempo in beats per minute"
            />
            <button type="button" className="dw-btn" onClick={() => setBpm(project.bpm + 1)} aria-label="Faster">
              +
            </button>
            <button type="button" className="dw-btn" onClick={tap}>
              Tap
            </button>
          </div>
          <small className="dw-dim">
            {MIN_BPM}–{MAX_BPM} bpm. Notes and loops follow the tempo. A recording keeps its own speed until you stretch it, in its editor.
          </small>
        </div>
        <div className="dw-form-row">
          <label className="dw-field">
            <span>Key</span>
            <select className="dw-input" value={project.root} onChange={(e) => studio.update((p) => ({ ...p, root: Number(e.target.value) }))}>
              {NOTE_NAMES.map((n, i) => (
                <option key={n} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="dw-field">
            <span>Scale</span>
            <select className="dw-input" value={project.scale} onChange={(e) => studio.update((p) => ({ ...p, scale: e.target.value as ScaleId }))}>
              {SCALE_IDS.map((id) => (
                <option key={id} value={id}>
                  {SCALES[id].label}
                </option>
              ))}
            </select>
          </label>
          <label className="dw-field">
            <span>Time</span>
            <select className="dw-input" value={project.beatsPerBar} onChange={(e) => studio.update((p) => ({ ...p, beatsPerBar: Number(e.target.value) }))}>
              {[2, 3, 4, 5, 6, 7].map((b) => (
                <option key={b} value={b}>
                  {b}/4
                </option>
              ))}
            </select>
          </label>
        </div>
        <small className="dw-dim">The key marks the keyboard and piano roll and tunes new loops. It doesn’t move notes you already wrote.</small>
        <div className="dw-field dw-field-inline">
          <span>Song length</span>
          <Stepper value={project.lengthBars} min={minBars} max={MAX_BARS} step={4} onChange={(v) => studio.update((p) => ({ ...p, lengthBars: v }), "len")} label="Song length in bars" format={(v) => `${v} bars`} />
        </div>
        <label className="dw-check">
          <Switch on={project.metronome} onChange={(on) => studio.update((p) => ({ ...p, metronome: on }))} label="Metronome" />
          <span>
            Metronome
            <small>A click on every beat while the song plays.</small>
          </span>
        </label>
        <label className="dw-check">
          <Switch on={project.countIn} onChange={(on) => studio.update((p) => ({ ...p, countIn: on }))} label="Count-in" />
          <span>
            Count-in before recording
            <small>One bar of clicks, then the take starts.</small>
          </span>
        </label>
        <div className="dw-field">
          <span>Tighten recorded notes to</span>
          <Seg value={studio.settings.recQuantize} onChange={(v) => studio.setSettings({ recQuantize: v })} label="Quantize recorded notes" options={REC_GRIDS} />
          <small className="dw-dim">Applies to notes you play in while recording. Off keeps your exact timing.</small>
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Export / share / publish

type Busy = null | "render" | "level" | "measure" | "encode" | "upload" | "stems" | "bundle" | "picture";
const BUSY_TEXT: Record<Exclude<Busy, null>, string> = {
  render: "Rendering the mix…",
  level: "Setting the loudness…",
  measure: "Listening to how loud it is…",
  encode: "Encoding…",
  upload: "Uploading to Cutroom…",
  stems: "Rendering stems…",
  bundle: "Packing the project…",
  picture: "Drawing the waveform…",
};

/** Where exports go: this device, or the person's Nexus Drive. Remembered on the device. */
type Dest = "device" | "drive";
const DEST_KEY = "daw999.exportTo";
const loadDest = (): Dest => {
  try {
    return localStorage.getItem(DEST_KEY) === "drive" ? "drive" : "device";
  } catch {
    return "device";
  }
};
/** The other two choices the sheet remembers on the device: how loud, and how many samples a second. */
const LOUD_KEY = "daw999.exportLoud";
const RATE_KEY = "daw999.exportRate";
const RATES = [44100, 48000] as const;
type Rate = (typeof RATES)[number];
const remembered = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* picked again next time */
  }
};
const channelsOf = (b: AudioBuffer): Float32Array[] => Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c));

/** what the renderer adds around the song: a breath before it and the tail of its reverb (DawEngine.render) */
const RENDER_PAD_SEC = 2.52;

/** The waveform picture in the colours of the theme the studio is wearing. */
async function songPicture(project: DawProject, buffer: AudioBuffer): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = PICTURE_W;
  canvas.height = PICTURE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can’t draw the picture.");
  const { colors, font } = studioLook();
  // the last seconds are only the reverb dying away: drawn, they are a row of dots
  const length = Math.max(1, Math.round((buffer.duration - RENDER_PAD_SEC + 0.25) * buffer.sampleRate));
  const channels = [buffer.getChannelData(0).subarray(0, length), buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0).subarray(0, length)];
  drawPicture(
    ctx,
    project,
    waveBars(channels, 140),
    Math.max(0, buffer.duration - RENDER_PAD_SEC),
    colors,
    font,
  );
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("The picture couldn’t be made. Try again.");
  return blob;
}

export function ExportDialog({ studio, userId, onClose }: { studio: Studio; userId: string; onClose: () => void }) {
  const { project, engine } = studio;
  const [format, setFormat] = useState<ExportFormat>("wav16");
  const [range, setRange] = useState<ExportRange>("song");
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const [copied, setCopied] = useState(false);
  const [stemNo, setStemNo] = useState(0);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [dest, setDestState] = useState<Dest>(loadDest);
  const [ratio, setRatio] = useState<number | null>(null);
  const [inDrive, setInDrive] = useState<DriveSaved | null>(null);
  const [needs, setNeeds] = useState<string | null>(null);
  const [loud, setLoudState] = useState<LoudnessTarget>(() => loudnessTarget(remembered(LOUD_KEY)));
  const [rate, setRateState] = useState<Rate>(() => (remembered(RATE_KEY) === "48000" ? 48000 : 44100));
  /** what the last mix measured, and what came of it */
  const [level, setLevel] = useState<{ project: DawProject; range: ExportRange; mix: Loudness; file: { target: string; is: Loudness; limited: number } | null } | null>(null);
  const setLoud = (id: string) => {
    const t = loudnessTarget(id);
    setLoudState(t);
    remember(LOUD_KEY, t.id);
  };
  const setRate = (r: Rate) => {
    setRateState(r);
    remember(RATE_KEY, String(r));
  };
  const drive = useDriveSave(userId);
  const toDrive = dest === "drive" && isConfigured;
  const setDest = (d: Dest) => {
    setDestState(d);
    setInDrive(null);
    setError(null);
    try {
      localStorage.setItem(DEST_KEY, d);
    } catch {
      /* picked again next time */
    }
  };
  const base = safeFileName(project.name);
  const empty = contentEndStep(project) <= 0;
  const ios = isIosDevice();
  // iPhone saves through the share sheet already, so a separate Share button would be the same thing twice
  const canShare = !ios && typeof navigator !== "undefined" && typeof navigator.share === "function";
  // A WAV's size is known before it is rendered: say so now, not after a minute of rendering.
  const span = exportRange(project, range);
  const seconds = stepsToSec(span.to - span.from, project.bpm) + RENDER_PAD_SEC;
  const fit = toDrive && !studio.guest ? fitsInDrive(format, seconds, undefined, rate) : null;
  /** nothing can be saved to a Drive that needs an account first */
  const blocked = toDrive && studio.guest;

  /** Give a finished file to the device, where on iPhone that can need one more tap (see deliverFile), or put it in Nexus Drive. */
  const hand = async (blob: Blob, name: string, done: string, what: DriveWhat, more: { seconds?: number; song?: { id: string; version: number } } = {}) => {
    if (toDrive) {
      setBusy(null);
      const saved = await drive.save({ blob, name, what, title: project.name, ...more });
      if (saved) setInDrive(saved);
      return;
    }
    const result = await deliverFile(blob, name);
    if (result === "saved") {
      setPending(null);
      studio.notify(done);
    } else {
      setPending({ blob, name });
    }
  };
  const info = FORMAT_INFO[format];
  const preset = getMasterPreset(project.master.preset);

  // The last mix is kept while the sheet is open: a WAV, an MP3 and the picture of one song are rendered once.
  const mix = useRef<{ project: DawProject; range: ExportRange; rate: Rate; buffer: AudioBuffer; loud: { target: string; buffer: AudioBuffer } | null } | null>(null);
  const rendered = async (): Promise<AudioBuffer> => {
    if (mix.current && mix.current.project === project && mix.current.range === range && mix.current.rate === rate) return mix.current.buffer;
    mix.current = null; // let go of the old one before the new one is made
    setBusy("render");
    const { from, to } = exportRange(project, range);
    const buffer = await engine.render(project, { fromStep: from, toStep: to, sampleRate: rate });
    mix.current = { project, range, rate, buffer, loud: null };
    return buffer;
  };

  /** The mix at the loudness that was asked for (dawLoudness.ts). */
  const levelled = async (): Promise<AudioBuffer> => {
    const buffer = await rendered();
    if (loud.lufs === null) return buffer;
    const kept = mix.current;
    if (kept?.loud?.target === loud.id) return kept.loud.buffer;
    if (kept) kept.loud = null;
    setBusy("level");
    setRatio(0);
    const made = await toLoudness(channelsOf(buffer), buffer.sampleRate, loud.lufs, { onProgress: setRatio });
    setRatio(null);
    if (!made) return buffer;
    setLevel({ project, range, mix: made.before, file: { target: loud.id, is: made.after, limited: made.limited } });
    const out = engine.makeBuffer(made.channels, buffer.sampleRate);
    if (kept) kept.loud = { target: loud.id, buffer: out };
    return out;
  };

  const measure = () =>
    run(async () => {
      const buffer = await rendered();
      setBusy("measure");
      const is = await measureLoudness(channelsOf(buffer), buffer.sampleRate, { onProgress: setRatio });
      if (is) setLevel({ project, range, mix: is, file: null });
    });

  const mixdown = async (fmt: ExportFormat): Promise<{ blob: Blob; seconds: number }> => {
    const buffer = await levelled();
    setBusy("encode");
    const tags = { TITLE: project.name, BPM: String(project.bpm), KEY: keyLabel(project.root, project.scale), ENCODER: "999 Studio" };
    const blob = await encodeAudio(buffer, fmt, { tags, onProgress: setRatio });
    return { blob, seconds: buffer.duration };
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy || drive.job) return;
    setError(null);
    setInDrive(null);
    setNeeds(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "The export didn't finish. Try again.");
    } finally {
      setBusy(null);
      setRatio(null);
    }
  };

  const download = () =>
    run(async () => {
      const { blob, seconds: length } = await mixdown(format);
      await hand(blob, `${base}.${info.ext}`, `Saved ${base}.${info.ext}`, "mix", { seconds: length });
    });

  /** The song's waveform as a picture, to post or to use as a cover sketch. */
  const picture = () =>
    run(async () => {
      const buffer = await rendered();
      setBusy("picture");
      await hand(await songPicture(project, buffer), `${base} waveform.png`, `Saved ${base} waveform.png`, "picture");
    });

  const share = () =>
    run(async () => {
      const { blob } = await mixdown(format);
      const ok = await shareFile(blob, `${base}.${info.ext}`, project.name);
      if (!ok) await hand(blob, `${base}.${info.ext}`, `Saved ${base}.${info.ext}`, "mix");
    });

  const publish = () =>
    run(async () => {
      // Cutroom plays the file in the browser: 24 bits and FLAC are for keeping, so those go up as a 16-bit WAV
      const fmt: ExportFormat = format === "mp3" ? "mp3" : "wav16";
      const { blob, seconds } = await mixdown(fmt);
      setBusy("upload");
      const res = await publishToCutroom(userId, project.name, new File([blob], `${base}.${FORMAT_INFO[fmt].ext}`, { type: FORMAT_INFO[fmt].mime }), FORMAT_INFO[fmt].ext, FORMAT_INFO[fmt].mime, seconds);
      setPublished(true);
      setLink(res.shareUrl);
    });

  const stems = () =>
    run(async () => {
      setBusy("stems");
      const { from, to } = exportRange(project, range);
      const files: { name: string; data: Uint8Array }[] = [];
      const tracks = project.tracks.filter((t) => t.regions.length > 0);
      for (let i = 0; i < tracks.length; i++) {
        setStemNo(i + 1);
        const buffer = await engine.render(project, { fromStep: from, toStep: to, soloTrackId: tracks[i].id, raw: true, sampleRate: rate });
        const wav = encodeWav([buffer.getChannelData(0), buffer.getChannelData(1)], buffer.sampleRate, 24);
        files.push({ name: `${String(i + 1).padStart(2, "0")} ${safeFileName(tracks[i].name, "Track")}.wav`, data: wav });
      }
      await hand(new Blob([zipStore(files).buffer as ArrayBuffer], { type: "application/zip" }), `${base} stems.zip`, `Saved ${files.length} stems`, "stems");
    });

  /** The whole song with every recording in it, as one .999studio file (1.109.0). */
  const projectFile = () =>
    run(async () => {
      setBusy("bundle");
      const written = await writeProjectFile(await studio.toPack(), { getClip: studio.getClip, appVersion: NEXUS_RELEASE.version });
      const gone = written.manifest.missing.length;
      await hand(written.blob, written.name, `Saved ${written.name} (${formatBytes(written.blob.size)})${gone ? `. ${leftOutNote(gone, "file")}` : ""}`, "project", gone ? {} : { song: { id: project.id, version: project.updatedAt } }); // without a recording it doesn't replace an earlier copy in Drive
      if (gone && toDrive) studio.notify(leftOutNote(gone, "file"), "error");
    });

  // A General MIDI program per instrument category, so the file opens with a fitting sound elsewhere.
  const GM_PROGRAM: Record<string, number> = { Keys: 4, Pluck: 24, Lead: 80, Pad: 89, Bass: 38, "Brass & Wind": 73 };
  const midiCount = midiTracks(project).length;
  const midi = () =>
    run(async () => {
      const bytes = encodeMidi(project, (t) => GM_PROGRAM[getPatch(t.instrument).category] ?? null);
      await hand(new Blob([bytes.buffer as ArrayBuffer], { type: "audio/midi" }), `${base}.mid`, `Saved the MIDI file (${midiCount} track${midiCount === 1 ? "" : "s"})`, "midi");
    });

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Copy didn't work here. Select the link and copy it by hand.");
    }
  };

  const working = !!busy || !!drive.job;
  const kind = kindOf(format);
  // a measurement belongs to the song as it was: after a change it is measured again
  const shown = level && level.project === project && level.range === range ? level : null;
  return (
    <Sheet title="Export" onClose={working ? () => undefined : onClose} wide>
      <div className="dw-form">
        {empty ? <p className="dw-error">This song is empty. Add a loop, play something in or record a take first.</p> : null}
        {isConfigured ? (
          <div className="dw-field">
            <span>Save to</span>
            <Seg<Dest>
              value={dest}
              onChange={setDest}
              label="Where exports go"
              options={[
                { id: "device", label: "This device" },
                { id: "drive", label: "Nexus Drive" },
              ]}
            />
          </div>
        ) : null}
        {blocked ? <SignInNote what="Saving to Nexus Drive needs a Nexus account." onSignIn={studio.signIn} /> : null}
        <div className="dw-field">
          <span>Format</span>
          <div className="dw-seg-row">
            <Seg<FileKind>
              value={kind}
              onChange={(k) => setFormat(formatOf(k, kind === "mp3" ? 16 : bitsOf(format)))}
              label="File format"
              options={[
                { id: "wav", label: "WAV" },
                { id: "flac", label: "FLAC" },
                { id: "mp3", label: "MP3" },
              ]}
            />
            {kind !== "mp3" ? (
              <Seg<"16" | "24">
                value={bitsOf(format) === 24 ? "24" : "16"}
                onChange={(b) => setFormat(formatOf(kind, b === "24" ? 24 : 16))}
                label="Bits per sample"
                options={[
                  { id: "16", label: "16-bit" },
                  { id: "24", label: "24-bit" },
                ]}
              />
            ) : null}
          </div>
          <small className="dw-dim">{info.blurb}</small>
        </div>
        {fit && !fit.fits ? (
          <div className="dw-privacy-row" data-too-large>
            <p>
              A {info.label} of this song is about {formatBytes(fit.about)}, and one file in Nexus Drive can be up to 50 MB.
              {fit.instead ? (kindOf(fit.instead) === "flac" ? " FLAC sounds exactly the same and takes less room." : "") : " Export a shorter range, or save it to this device."}
            </p>
            {fit.instead ? (
              <button type="button" className="dw-btn dw-btn-sm" onClick={() => setFormat(fit.instead as ExportFormat)}>
                Use {FORMAT_INFO[fit.instead].label}
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="dw-form-row">
          <div className="dw-field">
            <span>Range</span>
            <Seg<ExportRange>
              value={range}
              onChange={setRange}
              label="What to export"
              options={[
                { id: "song", label: "Whole song" },
                { id: "loop", label: "Loop range" },
              ]}
            />
          </div>
          <label className="dw-field">
            <span>Mastering</span>
            <select className="dw-input" value={preset.id} onChange={(e) => studio.update((p) => ({ ...p, master: { ...p.master, preset: e.target.value } }))}>
              {MASTER_PRESETS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <small className="dw-dim">{preset.blurb}</small>
        <div className="dw-form-row">
          <label className="dw-field">
            <span>Loudness, LUFS</span>
            <select className="dw-input" value={loud.id} onChange={(e) => setLoud(e.target.value)} data-export-loud>
              {LOUDNESS_TARGETS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <div className="dw-field">
            <span>Sample rate</span>
            <Seg<string>
              value={String(rate)}
              onChange={(r) => setRate(r === "48000" ? 48000 : 44100)}
              label="Samples a second"
              options={[
                { id: "44100", label: "44.1 kHz" },
                { id: "48000", label: "48 kHz" },
              ]}
            />
          </div>
        </div>
        <small className="dw-dim">
          {loud.blurb}
          {loud.lufs !== null ? " Peaks stay under −1 dB." : ""} {rate === 48000 ? "48 kHz is what video uses." : "44.1 kHz is what music releases use."}
        </small>
        {shown ? (
          <p className="dw-level" data-export-level>
            <Gauge size={16} />
            <span>
              This mix measures {loudnessText(shown.mix)}.
              {shown.file && shown.file.target === loud.id ? (
                <>
                  {" "}
                  The file: <b>{loudnessText(shown.file.is)}</b>
                  {loud.lufs !== null && loud.lufs - shown.file.is.lufs > 0.3 ? ". More would only flatten it: turn down what peaks the most, often the kick or the 808." : shown.file.limited > 5 ? `. Its loudest hits were held back by ${Math.round(shown.file.limited)} dB, so listen to it once.` : "."}
                </>
              ) : null}
            </span>
          </p>
        ) : (
          <button type="button" className="dw-btn dw-btn-sm dw-level-go" onClick={measure} disabled={working || empty} data-export-measure>
            <Gauge size={15} /> How loud is this mix?
          </button>
        )}

        {pending && !working ? (
          <SaveReady file={pending} onSaved={() => setPending(null)} onNotify={studio.notify} />
        ) : (
          <div className="dw-export-actions">
            {toDrive ? (
              <button type="button" className="dw-btn dw-btn-primary" onClick={download} disabled={working || empty || blocked || (fit !== null && !fit.fits)} data-export-drive>
                <CloudUpload size={16} /> Save to Nexus Drive
              </button>
            ) : (
              <button type="button" className="dw-btn dw-btn-primary" onClick={download} disabled={working || empty}>
                <Download size={16} /> {ios ? "Save file" : "Download"}
              </button>
            )}
            {canShare && !toDrive ? (
              <button type="button" className="dw-btn" onClick={share} disabled={working || empty}>
                <Share2 size={16} /> Share…
              </button>
            ) : null}
            <button type="button" className="dw-btn" onClick={studio.guest ? () => setNeeds("Publishing to Cutroom needs a Nexus account.") : publish} disabled={working || empty || published}>
              <Send size={16} /> {published ? "Published" : "Publish to Cutroom"}
            </button>
          </div>
        )}

        {busy ? (
          <p className="dw-busy" role="status">
            <span className="dw-spinner" />
            {busy === "stems" && stemNo ? `${BUSY_TEXT.stems} (${stemNo})` : (busy === "encode" || busy === "level" || busy === "measure") && ratio !== null ? `${BUSY_TEXT[busy]} ${Math.round(ratio * 100)}%` : BUSY_TEXT[busy]}
          </p>
        ) : null}
        {drive.job ? <DriveProgress job={drive.job} /> : null}
        {inDrive && !working ? <DriveResult key={inDrive.file.id} done={inDrive} onDismiss={() => setInDrive(null)} /> : null}
        {needs ? <SignInNote what={needs} onSignIn={studio.signIn} /> : null}
        {error ? <p className="dw-error">{error}</p> : null}
        {published ? (
          <div className="dw-published">
            <p>
              <Check size={16} /> “{project.name}” is in your Cutroom.
            </p>
            {link ? (
              <div className="dw-link">
                <input className="dw-input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Share link" />
                <button type="button" className="dw-btn" onClick={() => void copy()}>
                  <Copy size={15} /> {copied ? "Copied" : "Copy link"}
                </button>
              </div>
            ) : (
              <p className="dw-dim">Open Cutroom in Nexus to create a share link for it.</p>
            )}
          </div>
        ) : null}

        {isConfigured && studio.share.role === "owner" ? (
          <button type="button" className="dw-shield-row" onClick={() => studio.openDialog("shield")} disabled={working || empty} data-export-shield>
            <ShieldPlus size={22} />
            <span>
              <strong>Finished? Protect it in Shield 360</strong>
              <small>Registers the song to you with today’s date, and blocks anyone else from posting it on Nexus.</small>
            </span>
            <ChevronRight size={18} />
          </button>
        ) : null}

        <div className="dw-export-more">
          <button type="button" className="dw-add" onClick={() => studio.openDialog("video")} disabled={working || empty} data-daw-export="video">
            <Clapperboard size={20} />
            <span>
              <strong>Song video</strong>
              <small>A moving picture with your song, for TikTok, Reels, Shorts and YouTube.</small>
            </span>
          </button>
          <button type="button" className="dw-add" onClick={stems} disabled={working || empty || blocked}>
            <Music size={20} />
            <span>
              <strong>Stems</strong>
              <small>One 24-bit WAV per track in a zip, for mixing somewhere else.</small>
            </span>
          </button>
          <button type="button" className="dw-add" onClick={picture} disabled={working || empty || blocked} data-daw-export="picture">
            <AudioWaveform size={20} />
            <span>
              <strong>Waveform picture</strong>
              <small>Your song’s waveform with its name, tempo and key, as a PNG to post or use as a cover sketch.</small>
            </span>
          </button>
          <button type="button" className="dw-add" onClick={midi} disabled={working || midiCount === 0 || blocked} data-daw-export="midi">
            <FileMusic size={20} />
            <span>
              <strong>MIDI file</strong>
              <small>{midiCount === 0 ? "Needs an instrument or drum pattern: recordings are not MIDI." : "Notes and drums as a .mid for any other music app. Recordings and effects stay here."}</small>
            </span>
          </button>
          <button type="button" className="dw-add" onClick={projectFile} disabled={working || blocked} data-daw-export="project">
            <Package size={20} />
            <span>
              <strong>Project file (.{PROJECT_FILE_EXT})</strong>
              <small>The whole song with every recording in one file. Open it in 999 Studio on any device to keep working.</small>
            </span>
          </button>
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Shortcuts

/** A rendered file waiting for its tap: on iPhone the share sheet only opens straight from one. */
export function SaveReady({ file, onSaved, onNotify }: { file: PendingFile; onSaved: () => void; onNotify?: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if ((await deliverFile(file.blob, file.name)) === "saved") {
        onNotify?.(`Saved ${file.name}`);
        onSaved();
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="dw-ready" role="status">
      <p>
        <Check size={16} /> {file.name} is ready.
      </p>
      <div className="dw-ready-actions">
        <button type="button" className="dw-btn dw-btn-primary" onClick={() => void save()} disabled={busy}>
          <Download size={16} /> Save file
        </button>
        <button type="button" className="dw-btn" onClick={onSaved} disabled={busy}>
          Discard
        </button>
      </div>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ["Space", "Play / pause"],
  ["Enter", "Back to the start"],
  ["R", "Record on the selected track"],
  ["L", "Loop on / off"],
  ["K", "Metronome on / off"],
  ["H", "Hear myself on / off"],
  ["← →", "Move the playhead by one grid step"],
  ["S", "Split the selected region at the playhead"],
  ["Ctrl/⌘ D", "Duplicate the selection"],
  ["Ctrl/⌘ C, X, V", "Copy, cut, paste regions"],
  ["Delete", "Delete the selection"],
  ["M, Shift S", "Mute, solo the selected track"],
  ["Ctrl/⌘ Z, Shift Ctrl/⌘ Z", "Undo, redo"],
  ["+, −", "Zoom the timeline (or Ctrl/⌘ + scroll)"],
  ["1 – 6", "Switch panel tab"],
  ["Ctrl/⌘ E", "Export"],
  ["Ctrl/⌘ S", "Save now"],
  ["Alt + drag", "Move or trim without snapping"],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Keyboard shortcuts" onClose={onClose}>
      <dl className="dw-keys-list">
        {SHORTCUTS.map(([keys, what]) => (
          <div key={keys}>
            <dt>{keys}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      <p className="dw-hint">With “Computer keyboard” on in the Instrument tab, the letter keys play notes instead of running shortcuts.</p>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Studio menu

export function StudioMenu({ studio, userEmail, onClose, onExit, onSignOut, canUndo }: { studio: Studio; userEmail: string; onClose: () => void; onExit: () => void; onSignOut: () => void; canUndo: boolean }) {
  return (
    <Sheet title={studio.project.name} onClose={onClose}>
      <div className="dw-menu-list">
        <button type="button" onClick={() => studio.openDialog("song")}>
          <Settings size={17} /> Song settings
        </button>
        <button type="button" onClick={() => studio.openDialog("share")}>
          <Users size={17} /> {studio.share.role === "member" ? "Shared song: people, leave or copy" : "Work on this song together"}
        </button>
        <button type="button" onClick={() => studio.openDialog("export")}>
          <Share2 size={17} /> Export, share or publish
        </button>
        {!studio.guest && isConfigured ? (
          <button type="button" onClick={() => studio.openDialog("drive")} data-menu-drive>
            <CloudUpload size={17} /> Save to Nexus Drive
          </button>
        ) : null}
        {isConfigured && studio.share.role === "owner" ? (
          <button type="button" onClick={() => studio.openDialog("shield")} data-menu-shield>
            <ShieldPlus size={17} /> Protect in Shield 360
          </button>
        ) : null}
        {studio.openLock ? (
          <button type="button" onClick={studio.openLock} data-menu-lock>
            <LockKeyhole size={17} /> {studio.locked ? "Change or remove the lock" : "Lock this song"}
          </button>
        ) : null}
        <button type="button" onClick={() => studio.openDialog("look")}>
          <Palette size={17} /> Look and motion
        </button>
        <button type="button" onClick={() => studio.openDialog("privacy")} data-menu-privacy>
          <ShieldCheck size={17} /> Privacy and security
        </button>
        {!studio.isTouch ? (
          <button type="button" onClick={() => studio.openDialog("keys")}>
            <Keyboard size={17} /> Keyboard shortcuts
          </button>
        ) : null}
        <button type="button" onClick={onExit}>
          <Layers size={17} /> All projects
        </button>
        <button type="button" onClick={onSignOut}>
          {studio.guest ? <LogIn size={17} /> : <LogOut size={17} />} {studio.guest ? "Sign in" : "Sign out"}
        </button>
      </div>
      <p className="dw-dim dw-menu-foot">
        {studio.guest ? "Without an account: your songs stay on this device." : userEmail}
        <br />
        {canUndo ? "Every change is saved as you go." : "Projects save automatically."} Made with love by Nexus Project Team.
      </p>
    </Sheet>
  );
}
