"use client";

// 999 Studio — sample chop (1.106.0): import an audio file, slice it
// into 8 equal pads, tune each slice, and lay the slices on a new
// track as ordinary audio regions (one stored clip, eight windows
// into it). Previews play the decoded buffer directly; the project
// gets the real regions, so playback, mixing and export all use the
// normal engine path.

import { useRef, useState } from "react";
import { FolderOpen, Play, Plus, Square } from "lucide-react";
import { createAudioRegion, createTrack, fitLength, TRACK_COLORS, uid } from "@/lib/daw";
import { CHOP_PAD_COUNT, chopSlices, padLabel, setSliceTranspose, sliceSteps, type ChopSlice } from "@/lib/dawChop";
import { putClipBlob } from "@/lib/dawStore";
import type { Studio } from "./dawUi";

type Loaded = { name: string; file: File; buffer: AudioBuffer; slices: ChopSlice[] };

export default function ChopPanel({ studio }: { studio: Studio }) {
  const { engine, project, notify, update, select } = studio;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const previewRef = useRef<AudioBufferSourceNode | null>(null);

  const stopPreview = () => {
    try {
      previewRef.current?.stop();
    } catch {
      /* already stopped */
    }
    previewRef.current = null;
  };

  const pick = async (file: File) => {
    setBusy(true);
    try {
      engine.ensure();
      const buffer = await engine.decode(await file.arrayBuffer());
      const slices = chopSlices(buffer.duration, CHOP_PAD_COUNT);
      if (!slices.length) throw new Error("empty");
      setLoaded({ name: file.name.replace(/\.[^.]+$/, "").slice(0, 40) || "Sample", file, buffer, slices });
    } catch {
      notify(`${file.name} isn't an audio file this browser can read. Try WAV, MP3 or M4A.`, "error");
    } finally {
      setBusy(false);
    }
  };

  const preview = (slice: ChopSlice) => {
    if (!loaded) return;
    stopPreview();
    const ctx = engine.ensure();
    const src = ctx.createBufferSource();
    src.buffer = loaded.buffer;
    src.playbackRate.value = Math.pow(2, slice.transpose / 12);
    const g = ctx.createGain();
    g.gain.value = 0.7;
    src.connect(g);
    g.connect(ctx.destination);
    src.start(0, slice.offset, slice.dur / Math.pow(2, slice.transpose / 12));
    previewRef.current = src;
  };

  const addToProject = () => {
    if (!loaded) return;
    const clipId = uid("clp");
    engine.setClip(clipId, loaded.buffer);
    void putClipBlob(clipId, loaded.file).catch(() => undefined);
    let at = 0;
    const regions = loaded.slices.map((s) => {
      const steps = sliceSteps(s.dur, project.bpm);
      const region = {
        ...createAudioRegion(at, clipId, loaded.buffer.duration, `${loaded.name} ${s.index + 1}`),
        offset: s.offset,
        dur: s.dur,
        transpose: s.transpose,
      };
      at += steps;
      return region;
    });
    const track = createTrack("audio", project.tracks.length, `${loaded.name} chops`);
    const used = new Set(project.tracks.map((t) => t.color));
    track.color = TRACK_COLORS.find((c) => !used.has(c)) ?? track.color;
    track.regions = regions;
    update((prev) => fitLength({ ...prev, tracks: [...prev.tracks, track] }));
    select(track.id, [regions[0].id]);
    notify(`Chopped ${loaded.name} into ${regions.length} slices on a new track`);
  };

  return (
    <div className="dw-chop">
      <div className="dw-chop-head">
        <div>
          <p className="dw-empty-title">Sample chop</p>
          <p className="dw-dim">Drop in a loop or a song: it is sliced into {CHOP_PAD_COUNT} equal pads. Tune a pad, then add the chops to your project as a track you can move, trim and mix like any take.</p>
        </div>
        <button type="button" className="dw-btn dw-btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}>
          <FolderOpen size={16} /> {busy ? "Reading…" : loaded ? "Chop another file" : "Choose audio"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.wav,.mp3,.m4a,.aac,.ogg,.flac,.aif,.aiff"
          className="dw-vh"
          aria-label="Choose an audio file to chop"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void pick(f);
          }}
        />
      </div>

      {loaded ? (
        <>
          <div className="dw-chop-pads" role="group" aria-label={`Chop pads for ${loaded.name}`}>
            {loaded.slices.map((s) => (
              <div key={s.index} className="dw-chop-pad">
                <button type="button" className="dw-chop-play" onClick={() => preview(s)} aria-label={`Play slice ${s.index + 1}`}>
                  <Play size={14} /> {padLabel(s)}
                </button>
                <div className="dw-chop-tune">
                  <button
                    type="button"
                    className="dw-ibtn dw-ibtn-sm"
                    aria-label={`Slice ${s.index + 1} one semitone down`}
                    onClick={() => setLoaded({ ...loaded, slices: setSliceTranspose(loaded.slices, s.index, s.transpose - 1) })}
                  >
                    −
                  </button>
                  <span className="dw-chop-st">{s.transpose > 0 ? `+${s.transpose}` : s.transpose} st</span>
                  <button
                    type="button"
                    className="dw-ibtn dw-ibtn-sm"
                    aria-label={`Slice ${s.index + 1} one semitone up`}
                    onClick={() => setLoaded({ ...loaded, slices: setSliceTranspose(loaded.slices, s.index, s.transpose + 1) })}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="dw-chop-actions">
            <button type="button" className="dw-btn" onClick={stopPreview}>
              <Square size={14} /> Stop preview
            </button>
            <button type="button" className="dw-btn dw-btn-primary" onClick={addToProject}>
              <Plus size={16} /> Add chops to project
            </button>
          </div>
        </>
      ) : (
        <p className="dw-dim">Nothing chopped yet. A two-bar loop at your project tempo chops cleanest, but any audio works — the slices are laid out back-to-back at the project BPM.</p>
      )}
    </div>
  );
}
