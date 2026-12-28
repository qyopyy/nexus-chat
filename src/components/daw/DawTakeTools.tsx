"use client";

// 999 Studio (1.110.0) — two tools for a recording, in its editor: listen
// for the tempo and key of a beat and set the song to them, and sing
// harmonies or doubles from a take (dawBeat.ts, dawTune.harmonize).

import { useEffect, useRef, useState } from "react";
import { AudioLines, Layers, MicVocal, Wind } from "lucide-react";
import { type AudioRegion, type DawProject, type DawTrack, SCALES, clampBpm, fitLength, keyLabel, pickTake } from "@/lib/daw";
import { type BeatInfo, readBeat } from "@/lib/dawBeat";
import { cleanTake } from "@/lib/dawClean";
import { chordScale } from "@/lib/dawPro";
import { fitRatio, stretch } from "@/lib/dawStretch";
import { type HarmonyVoice, harmonize } from "@/lib/dawTune";
import type { Studio } from "./dawUi";

/** The part of a recording that a region plays. */
function heard(buffer: AudioBuffer, region: AudioRegion): Float32Array[] {
  const from = Math.max(0, Math.floor((region.reverse ? region.srcDur - region.offset - region.dur : region.offset) * buffer.sampleRate));
  const to = Math.min(buffer.length, from + Math.ceil(region.dur * buffer.sampleRate));
  return Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c).subarray(from, to));
}

/** What a song takes over from a beat that was just brought in: only what was heard clearly. `line` says it. */
export async function beatSettings(buffer: AudioBuffer): Promise<{ set: Partial<Pick<DawProject, "bpm" | "root" | "scale">>; line: string; sure: boolean } | null> {
  if (buffer.duration < 8) return null;
  const info = await readBeat(Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c)), buffer.sampleRate).catch(() => null);
  const tempo = info?.tempo && info.tempo.sure >= 0.4 ? clampBpm(info.tempo.bpm) : null;
  const key = info?.key && info.key.sure >= 0.3 ? info.key : null;
  if (!tempo && !key) return null;
  return {
    set: { ...(tempo ? { bpm: tempo } : {}), ...(key ? { root: key.root, scale: key.scale } : {}) },
    line: [tempo ? `${tempo} bpm` : null, key ? keyLabel(key.root, key.scale) : null].filter(Boolean).join(", "),
    sure: !!tempo,
  };
}

/** The goes of a recording made round a loop: tap one to hear it in the song. */
export function TakePicker({ studio, track, region }: { studio: Studio; track: DawTrack; region: AudioRegion }) {
  const takes = region.takes;
  if (!takes) return null;
  const pick = (i: number) => {
    studio.updateRegion(track.id, region.id, (r) => (r.type === "audio" ? pickTake(r, i) : r));
    // heard at once: what is playing goes on with the new one, and a stopped song starts at the take
    window.setTimeout(() => {
      if (studio.recording) return;
      if (studio.engine.playing) studio.seek(studio.engine.positionSteps());
      else {
        studio.seek(region.start);
        studio.togglePlay();
      }
    }, 60);
  };
  return (
    <section className="dw-take-tool dw-takes" data-take-picker>
      <h4>
        <Layers size={15} /> {takes.at.length} takes
      </h4>
      <div className="dw-chips" role="radiogroup" aria-label="Which take plays">
        {takes.at.map((_, i) => (
          <button key={i} type="button" role="radio" aria-checked={i === takes.on} className={`dw-chip${i === takes.on ? " is-on" : ""}`} onClick={() => pick(i)} data-take={i + 1}>
            Take {i + 1}
          </button>
        ))}
      </div>
      <p className="dw-dim">Tap one to hear it in the song. Split this at the playhead, and each part can play another take.</p>
      <button type="button" className="dw-btn dw-btn-sm" onClick={() => studio.updateRegion(track.id, region.id, (r) => (r.type === "audio" ? { ...r, takes: undefined } : r))}>
        Keep only take {takes.on + 1}
      </button>
    </section>
  );
}

export function BeatTool({ studio, region, buffer }: { studio: Studio; region: AudioRegion; buffer: AudioBuffer | undefined }) {
  const [info, setInfo] = useState<BeatInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef({ aborted: false });
  useEffect(() => {
    setInfo(null);
    const mine = stop.current;
    return () => {
      mine.aborted = true;
      stop.current = { aborted: false };
    };
  }, [region.clipId]);
  const listen = async () => {
    if (!buffer || busy) return;
    const signal = stop.current;
    setBusy(true);
    try {
      const got = await readBeat(heard(buffer, region), buffer.sampleRate, { signal });
      if (!signal.aborted) setInfo(got);
    } finally {
      setBusy(false);
    }
  };
  // The pitch knob plays the recording faster or slower: the tempo and key in the song are those of what is heard.
  const shift = region.transpose;
  const bpm = info?.tempo && info.tempo.sure >= 0.25 ? info.tempo.bpm * 2 ** (shift / 12) : null;
  const key = info?.key && info.key.sure >= 0.2 ? { root: (((info.key.root + shift) % 12) + 12) % 12, scale: info.key.scale } : null;
  const set = (times: number) => {
    studio.update((p) => fitLength({ ...p, ...(bpm ? { bpm: clampBpm(bpm * times) } : {}), ...(key ? key : {}) }));
    const parts = [bpm ? `${clampBpm(bpm * times)} bpm` : null, key ? keyLabel(key.root, key.scale) : null].filter(Boolean);
    studio.notify(`The song is at ${parts.join(", ")} now.`);
  };
  // The song counts in whole beats per minute: half of 93 would be 46.5, which it can't keep.
  const even = (x: number | null) => (x !== null && x >= 40 && x <= 240 && Math.abs(x - Math.round(x)) < 0.16 ? Math.round(x) : null);
  const half = even(bpm ? bpm / 2 : null);
  const twice = even(bpm ? bpm * 2 : null);
  const { project } = studio;
  // The other way round: the recording is played to the song's tempo, at its own pitch.
  const fit = bpm ? fitRatio(bpm, project.bpm) : null;
  const canStretch = !!fit && Math.abs(fit.ratio - 1) > 0.002 && !!buffer;
  const [stretching, setStretching] = useState<number | null>(null);
  const toSong = async () => {
    if (!fit || !buffer || stretching !== null) return;
    const signal = stop.current;
    setStretching(0);
    try {
      const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
      const out = await stretch(channels, buffer.sampleRate, fit.ratio, { signal, onProgress: (f) => !signal.aborted && setStretching(f) });
      if (!out || signal.aborted) return;
      studio.swapSound(region.clipId, out, buffer.sampleRate, fit.ratio);
      studio.notify(`It runs at ${project.bpm} bpm with the song now, at its own pitch. Undo puts it back.`);
    } catch {
      studio.notify("That didn’t work with this recording. Try a shorter one.", "error");
    } finally {
      if (!signal.aborted) setStretching(null);
    }
  };
  const fits = (!bpm || project.bpm === clampBpm(bpm)) && (!key || (project.root === key.root && project.scale === key.scale));
  return (
    <section className="dw-take-tool" data-beat-tool>
      <h4>
        <AudioLines size={15} /> Tempo and key
      </h4>
      {info ? (
        bpm || key ? (
          <>
            <p data-beat-line>
              Sounds like <b>{[bpm ? `${Math.round(bpm * 10) / 10} bpm` : null, key ? keyLabel(key.root, key.scale) : null].filter(Boolean).join(", ")}</b>
              {!bpm ? ", without a steady tempo" : !key ? ", with no clear key" : ""}.{fits ? " The song is set to that." : ""}
            </p>
            <div className="dw-take-actions">
              {!fits ? (
                <button type="button" className="dw-btn dw-btn-sm dw-btn-primary" onClick={() => set(1)} disabled={stretching !== null} data-beat-use>
                  Set the song to it
                </button>
              ) : null}
              {canStretch ? (
                <button type="button" className="dw-btn dw-btn-sm" onClick={() => void toSong()} disabled={stretching !== null} title="Faster or slower, at the same pitch" data-beat-stretch>
                  {stretching !== null ? `Stretching… ${Math.round(stretching * 100)}%` : `Stretch it to ${project.bpm} bpm`}
                </button>
              ) : null}
              {half ? (
                <button type="button" className="dw-btn dw-btn-sm" onClick={() => set(0.5)}>
                  Count it at {half}
                </button>
              ) : null}
              {twice ? (
                <button type="button" className="dw-btn dw-btn-sm" onClick={() => set(2)}>
                  Count it at {twice}
                </button>
              ) : null}
            </div>
            {bpm && Math.abs(bpm - Math.round(bpm)) > 0.15 ? <p className="dw-dim">The song’s tempo is a whole number, so a long recording at {Math.round(bpm * 10) / 10} drifts off the grid over time.</p> : null}
          </>
        ) : (
          <p className="dw-dim">No steady beat and no clear key in this one.</p>
        )
      ) : (
        <>
          <p className="dw-dim">For a beat you brought in: hear its tempo and key, and set the song to them, so the grid, the click, AutoPitch and the loops fit it. Or stretch it to the song.</p>
          <button type="button" className="dw-btn dw-btn-sm" onClick={() => void listen()} disabled={!buffer || busy} data-beat-listen>
            {busy ? "Listening…" : "Listen for them"}
          </button>
        </>
      )}
    </section>
  );
}

const STRENGTHS = [
  { id: "light", label: "A little", amount: 0.15 },
  { id: "medium", label: "Medium", amount: 0.55 },
  { id: "strong", label: "A lot", amount: 1 },
] as const;

/** Take the room, the fan and the hiss out of a take (dawClean.ts). */
export function CleanTool({ studio, region, buffer }: { studio: Studio; region: AudioRegion; buffer: AudioBuffer | undefined }) {
  const [how, setHow] = useState<(typeof STRENGTHS)[number]["id"]>("medium");
  const [busy, setBusy] = useState<number | null>(null);
  const stop = useRef({ aborted: false });
  useEffect(() => {
    const mine = stop.current;
    return () => {
      mine.aborted = true;
      stop.current = { aborted: false };
    };
  }, [region.clipId]);
  const clean = async () => {
    if (!buffer || busy !== null) return;
    const signal = stop.current;
    setBusy(0);
    try {
      const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
      const got = await cleanTake(channels, buffer.sampleRate, { amount: STRENGTHS.find((s) => s.id === how)?.amount ?? 0.55, signal, onProgress: (f) => !signal.aborted && setBusy(f) });
      if (signal.aborted) return;
      if (!got.result) {
        if (got.why === "none") studio.notify("There is no steady background noise between the words here, so nothing was changed.");
        return;
      }
      studio.swapSound(region.clipId, got.result.channels, buffer.sampleRate);
      studio.notify(`The background is ${Math.round(got.result.less)} dB lower. Undo brings the take back as it was.`);
    } catch {
      studio.notify("That didn’t work with this take. Try a shorter one.", "error");
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  };
  return (
    <section className="dw-take-tool" data-clean-tool>
      <h4>
        <Wind size={15} /> Background noise
      </h4>
      <p className="dw-dim">For a voice take: turns down the room, a fan or the phone’s hiss. It learns the noise from the pauses between your words.</p>
      <div className="dw-chips" role="radiogroup" aria-label="How much">
        {STRENGTHS.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={how === s.id} className={`dw-chip${how === s.id ? " is-on" : ""}`} disabled={busy !== null} onClick={() => setHow(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <button type="button" className="dw-btn dw-btn-sm" onClick={() => void clean()} disabled={!buffer || busy !== null} data-clean-go>
        {busy !== null ? `Cleaning… ${Math.round(busy * 100)}%` : "Clean it up"}
      </button>
    </section>
  );
}

interface Part {
  id: string;
  label: string;
  /** what the new track is called */
  name: string;
  voices: (HarmonyVoice & { pan: number; level: number; name?: string })[];
}
const PARTS: Part[] = [
  {
    id: "double",
    label: "Double, left and right",
    name: "Double",
    voices: [
      { steps: 0, cents: -7, lateSec: 0.017, drift: 7, seed: 1, pan: -0.75, level: 0.5, name: "Double left" },
      { steps: 0, cents: 8, lateSec: 0.026, drift: 7, seed: 2, pan: 0.75, level: 0.5, name: "Double right" },
    ],
  },
  { id: "third", label: "Third above", name: "Third above", voices: [{ steps: 2, cents: 3, lateSec: 0.012, drift: 5, seed: 3, pan: -0.4, level: 0.46 }] },
  { id: "fifth", label: "Fifth above", name: "Fifth above", voices: [{ steps: 4, cents: -3, lateSec: 0.018, drift: 5, seed: 4, pan: 0.4, level: 0.42 }] },
  { id: "below", label: "Third below", name: "Third below", voices: [{ steps: -2, cents: -4, lateSec: 0.015, drift: 5, seed: 5, pan: 0.3, level: 0.46 }] },
  { id: "high", label: "Octave above", name: "Octave above", voices: [{ steps: 7, cents: 4, lateSec: 0.014, drift: 6, seed: 6, pan: -0.25, level: 0.34 }] },
  { id: "low", label: "Octave below", name: "Octave below", voices: [{ steps: -7, cents: 0, lateSec: 0.01, drift: 4, seed: 7, pan: 0, level: 0.46 }] },
];

export function HarmonyTool({ studio, track, region, buffer }: { studio: Studio; track: DawTrack; region: AudioRegion; buffer: AudioBuffer | undefined }) {
  const [picked, setPicked] = useState<string[]>(["double"]);
  const [busy, setBusy] = useState<number | null>(null);
  const stop = useRef({ aborted: false });
  useEffect(() => {
    const mine = stop.current;
    return () => {
      mine.aborted = true;
      stop.current = { aborted: false };
    };
  }, [region.id]);
  const { project } = studio;
  const make = async () => {
    if (!buffer || busy !== null || !picked.length) return;
    const signal = stop.current;
    setBusy(0);
    try {
      const parts = PARTS.filter((p) => picked.includes(p.id)).flatMap((p) => p.voices.map((v) => ({ ...v, name: v.name ?? p.name })));
      // The take may be re-pitched by its own knob, which the new ones follow too: the key it is sung in is the song's, less that.
      const root = (((project.root - region.transpose) % 12) + 12) % 12;
      const out = await harmonize(heard(buffer, region), buffer.sampleRate, root, SCALES[chordScale(project.scale)].intervals, parts, { signal, onProgress: (f) => !signal.aborted && setBusy(f), tick: () => new Promise((r) => setTimeout(r, 0)) });
      if (!out || signal.aborted) return;
      if (!out.length) {
        studio.notify("There is no clear pitch in this take to sing along with.", "error");
        return;
      }
      studio.addTakes(
        out.map((samples, i) => ({ track: parts[i].name, name: `${region.name}, ${parts[i].name.toLowerCase()}`.slice(0, 60), samples, sampleRate: buffer.sampleRate, like: track.id, region, pan: parts[i].pan, level: parts[i].level })),
      );
studio.notify(out.length === 1 ? `${parts[0].name} is on a track of its own, below the take.` : `${out.length} new tracks are below the take.`);
    } catch {
      studio.notify("That didn’t work with this take. Try a shorter one.", "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="dw-take-tool" data-harmony-tool>
      <h4>
        <MicVocal size={15} /> Doubles and harmonies
      </h4>
      <p className="dw-dim">For a sung or rapped take: more voices from this one, in {keyLabel(project.root, project.scale)}, each on a track of its own with the same effects.</p>
      <div className="dw-chips">
        {PARTS.map((p) => (
          <button key={p.id} type="button" className={`dw-chip${picked.includes(p.id) ? " is-on" : ""}`} aria-pressed={picked.includes(p.id)} disabled={busy !== null} onClick={() => setPicked((l) => (l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id]))} data-harmony={p.id}>
            {p.label}
          </button>
        ))}
      </div>
      <button type="button" className="dw-btn dw-btn-sm" onClick={() => void make()} disabled={!buffer || busy !== null || !picked.length} data-harmony-make>
        {busy !== null ? `Singing… ${Math.round(busy * 100)}%` : "Add them"}
      </button>
    </section>
  );
}
