"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Download, FileAudio, ImageIcon, Music4, PenLine, Tags, X } from "lucide-react";
import { CopyBtn, field, label, useStored, uid } from "@/components/apps/pro/kit";
import { saveBlob } from "@/lib/saveFile";
import {
  LUFS_TARGETS, PROG_PRESETS, TAG_STYLES, beatTagFilename, beatTagText, checkCoverArt, chordsFor,
  integratedLufs, lineSyllables, loadChordProg, loadLyricSections, lyricStats, midiBase64, progressionToMidiBytes,
  rhymeScheme, saveChordProg, saveLyricSections, truePeakDb, lufsVerdict,
  type ChordProg, type LyricSection,
} from "@/lib/nightlyMusic";

const card = "rounded-2xl bg-side p-4 sm:p-5 space-y-3";
const btn = "rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const ghost = "rounded-xl bg-black/25 px-3 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80";
const KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// ── Chord progression builder + MIDI export ────────────────────────────────
export function ChordBuilderTool() {
  const [prog, setProg] = useState<ChordProg>(() => loadChordProg() ?? { key: "C", mode: "major", numerals: ["I", "V", "vi", "IV"] });
  const [sevenths, setSevenths] = useState(false);
  const [bpm, setBpm] = useState(120);
  const chords = useMemo(() => chordsFor(prog.key, prog.mode, prog.numerals, sevenths), [prog, sevenths]);
  const update = (p: ChordProg) => { setProg(p); saveChordProg(p); };
  const downloadMidi = () => {
    const bytes = progressionToMidiBytes({ bpm, beatsPerChord: 4, chords: chords.map((c) => ({ midiNotes: c.midiNotes })) });
    const bin = atob(midiBase64(bytes));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    void saveBlob(new Blob([arr], { type: "audio/midi" }), `progression-${prog.key}-${prog.mode}.mid`);
  };
  return (
    <div className={card}>
      <p className="text-sm text-sub">Pick a preset or tap numerals to build your own loop, hear the harmony in your head with note names, then export a real MIDI file for your DAW.</p>
      <div className="flex flex-wrap gap-2">
        {PROG_PRESETS.map((p) => (
          <button key={p.id} className={ghost} onClick={() => update({ ...prog, numerals: p.numerals, mode: p.id.includes("minor") || p.id.includes("phonk") || p.id.includes("sad") ? "minor" : prog.mode })}>{p.name}</button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="block"><span className={label}>Key</span>
          <select className={field} value={prog.key} onChange={(e) => update({ ...prog, key: e.target.value })}>{KEYS.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label className="block"><span className={label}>Mode</span>
          <select className={field} value={prog.mode} onChange={(e) => update({ ...prog, mode: e.target.value as ChordProg["mode"] })}><option value="major">Major</option><option value="minor">Minor</option></select></label>
        <label className="block"><span className={label}>BPM</span>
          <input type="number" className={field} value={bpm} min={40} max={240} onChange={(e) => setBpm(Number(e.target.value) || 120)} /></label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(prog.mode === "major" ? ["I", "ii", "iii", "IV", "V", "vi", "vii°"] : ["i", "ii°", "III", "iv", "v", "VI", "VII"]).map((n) => (
          <button key={n} className="rounded-lg bg-black/25 px-2.5 py-1.5 text-sm font-bold hover:bg-hover" onClick={() => update({ ...prog, numerals: [...prog.numerals, n].slice(-8) })}>+ {n}</button>
        ))}
        <button className="rounded-lg bg-black/25 px-2.5 py-1.5 text-sm font-semibold text-sub" onClick={() => update({ ...prog, numerals: prog.numerals.slice(0, -1) })}>Undo</button>
        <button className="rounded-lg bg-black/25 px-2.5 py-1.5 text-sm font-semibold text-sub" onClick={() => update({ ...prog, numerals: [] })}>Clear</button>
        <label className="ml-auto flex items-center gap-2 text-sm text-sub"><input type="checkbox" checked={sevenths} onChange={(e) => setSevenths(e.target.checked)} /> 7th chords</label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {chords.map((c, i) => (
          <div key={i} className="rounded-xl bg-black/25 px-3 py-2.5 text-center">
            <div className="text-xs font-bold text-sub">{c.numeral}</div>
            <div className="text-lg font-black">{c.name}</div>
            <div className="text-xs text-sub">{c.notes.join(" · ")}</div>
          </div>
        ))}
        {chords.length === 0 && <p className="text-sm text-sub">Add numerals to build the progression.</p>}
      </div>
      <button className={btn} disabled={chords.length === 0} onClick={downloadMidi}><Download className="mr-1 inline size-4" /> Download MIDI</button>
    </div>
  );
}

// ── Lyric desk ──────────────────────────────────────────────────────────────
const SECTION_KINDS: LyricSection["kind"][] = ["intro", "verse", "hook", "bridge", "outro"];
export function LyricDeskTool() {
  const [sections, setSections] = useState<LyricSection[]>(() => loadLyricSections());
  const stats = useMemo(() => lyricStats(sections), [sections]);
  const update = (s: LyricSection[]) => { setSections(s); saveLyricSections(s); };
  const addSection = (kind: LyricSection["kind"]) => update([...sections, { id: uid(), kind, title: `${kind[0].toUpperCase()}${kind.slice(1)} ${sections.filter((x) => x.kind === kind).length + 1}`, lines: [""] }]);
  return (
    <div className={card}>
      <p className="text-sm text-sub">Write verses and hooks with live syllable counts per line and the rhyme scheme worked out for you (ABAB…). Saved on this device.</p>
      <div className="flex flex-wrap gap-2">{SECTION_KINDS.map((k) => <button key={k} className={ghost} onClick={() => addSection(k)}>+ {k}</button>)}</div>
      {sections.map((s) => {
        const st = stats.sections.find((x) => x.id === s.id);
        return (
          <div key={s.id} className="rounded-xl bg-black/25 p-3">
            <div className="mb-2 flex items-center gap-2">
              <input className="min-w-0 flex-1 bg-transparent font-bold outline-none" value={s.title} onChange={(e) => update(sections.map((x) => x.id === s.id ? { ...x, title: e.target.value } : x))} />
              <span className="text-xs font-semibold text-sub">scheme {st?.scheme || "—"} · {st?.words ?? 0} words</span>
              <button aria-label="Delete section" onClick={() => update(sections.filter((x) => x.id !== s.id))}><X className="size-4 text-sub" /></button>
            </div>
            <textarea className={field} rows={Math.max(2, s.lines.length)} value={s.lines.join("\n")} placeholder="One line per row…"
              onChange={(e) => update(sections.map((x) => x.id === s.id ? { ...x, lines: e.target.value.split("\n") } : x))} />
            <div className="mt-1 flex flex-wrap gap-1">{s.lines.filter((l) => l.trim()).map((l, i) => <span key={i} className="rounded bg-side px-1.5 py-0.5 text-[11px] text-sub">L{i + 1}: {lineSyllables(l)} syl</span>)}</div>
          </div>
        );
      })}
      {sections.length > 0 && <p className="text-sm text-sub">Total: {stats.lines} lines · {stats.words} words · avg {stats.avgSyllables} syllables/line · schemes {sections.map((s) => rhymeScheme(s.lines)).join(" / ") || "—"}</p>}
      {sections.length === 0 && <p className="flex items-center gap-2 text-sm text-sub"><PenLine className="size-4" /> Add a section to start writing.</p>}
    </div>
  );
}

// ── Beat tag writer ─────────────────────────────────────────────────────────
export function BeatTagTool() {
  const [producer, setProducer] = useStored("music.tag.producer", "qyopy");
  const [shout, setShout] = useStored("music.tag.shout", "");
  const [style, setStyle] = useStored("music.tag.style", TAG_STYLES[0]);
  const [bpm, setBpm] = useState(140);
  const [key, setKey] = useState("C");
  const text = beatTagText({ producer, shout: shout || undefined, style });
  return (
    <div className={card}>
      <p className="text-sm text-sub">Write the exact tag line for your voice-tag session — pick a style, copy the script, and name the recorded file the way your DAW expects.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={label}>Producer name</span><input className={field} value={producer} onChange={(e) => setProducer(e.target.value)} /></label>
        <label className="block"><span className={label}>Extra shout (optional)</span><input className={field} value={shout} onChange={(e) => setShout(e.target.value)} placeholder="e.g. Audia Music" /></label>
        <label className="block"><span className={label}>Style</span><select className={field} value={style} onChange={(e) => setStyle(e.target.value)}>{TAG_STYLES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block"><span className={label}>BPM</span><input type="number" className={field} value={bpm} onChange={(e) => setBpm(Number(e.target.value) || 0)} /></label>
          <label className="block"><span className={label}>Key</span><input className={field} value={key} onChange={(e) => setKey(e.target.value)} /></label>
        </div>
      </div>
      <div className="rounded-xl bg-black/25 p-3">
        <div className="mb-1 flex items-center justify-between"><span className={label}>Say this</span><CopyBtn text={text}>Copy script</CopyBtn></div>
        <p className="text-lg font-bold">“{text}”</p>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-sub"><Tags className="size-4" /> Save the take as <code className="rounded bg-side px-1.5 py-0.5">{beatTagFilename(producer || "producer", bpm, key)}</code></p>
      </div>
    </div>
  );
}

// ── LUFS checker ────────────────────────────────────────────────────────────
export function LufsTool() {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ name: string; lufs: number | null; peak: number } | null>(null);
  const [targetId, setTargetId] = useState(LUFS_TARGETS[0].id);
  const target = LUFS_TARGETS.find((t) => t.id === targetId) ?? LUFS_TARGETS[0];
  const onFile = async (f: File) => {
    setBusy(true);
    try {
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(await f.arrayBuffer());
      const ch = buf.getChannelData(0);
      setResult({ name: f.name, lufs: integratedLufs(ch, buf.sampleRate), peak: truePeakDb(ch) });
      void ctx.close();
    } catch { setResult(null); }
    setBusy(false);
  };
  const verdict = result?.lufs != null ? lufsVerdict(result.lufs, target.lufs) : null;
  return (
    <div className={card}>
      <p className="text-sm text-sub">Drop a WAV/MP3 and get an integrated-loudness estimate (simplified K-weighting, measured on your device — nothing uploads) plus true peak, checked against platform targets.</p>
      <input ref={ref} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
      <button className={btn} disabled={busy} onClick={() => ref.current?.click()}><FileAudio className="mr-1 inline size-4" /> {busy ? "Measuring…" : "Choose audio file"}</button>
      <label className="block max-w-xs"><span className={label}>Target</span>
        <select className={field} value={targetId} onChange={(e) => setTargetId(e.target.value)}>{LUFS_TARGETS.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.lufs} LUFS)</option>)}</select></label>
      {result && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-black/25 px-3 py-2.5"><div className={label}>Integrated</div><div className="text-lg font-bold">{result.lufs != null ? `${result.lufs.toFixed(1)} LUFS` : "—"}</div></div>
          <div className="rounded-xl bg-black/25 px-3 py-2.5"><div className={label}>True peak</div><div className="text-lg font-bold">{result.peak.toFixed(1)} dBTP</div></div>
          <div className="rounded-xl bg-black/25 px-3 py-2.5"><div className={label}>Verdict</div><div className="text-lg font-bold">{verdict ? `${verdict.label} (${verdict.delta > 0 ? "+" : ""}${verdict.delta.toFixed(1)})` : "Silent file"}</div></div>
          <p className="col-span-full truncate text-xs text-sub">{result.name}{result.peak > -1 ? " · ⚠️ true peak above −1 dBTP — leave headroom for encoding" : ""}</p>
        </div>
      )}
    </div>
  );
}

// ── Cover art checker ───────────────────────────────────────────────────────
export function CoverArtTool() {
  const ref = useRef<HTMLInputElement>(null);
  const [info, setInfo] = useState<{ url: string; name: string; res: ReturnType<typeof checkCoverArt> } | null>(null);
  const onFile = (f: File) => {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => setInfo({ url, name: f.name, res: checkCoverArt({ width: img.naturalWidth, height: img.naturalHeight, bytes: f.size, format: f.type.replace("image/", "") || "unknown" }) });
    img.src = url;
  };
  return (
    <div className={card}>
      <p className="text-sm text-sub">Check cover art against distributor rules before you upload: square, resolution, format and file size.</p>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
      <button className={btn} onClick={() => ref.current?.click()}><ImageIcon className="mr-1 inline size-4" /> Choose cover art</button>
      {info && (
        <div className="flex gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={info.url} alt="Cover art preview" className="size-24 shrink-0 rounded-xl object-cover" />
          <ul className="min-w-0 flex-1 space-y-1.5">
            {info.res.checks.map((c) => (
              <li key={c.id} className="flex items-start gap-2 text-sm">
                {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : <X className="mt-0.5 size-4 shrink-0 text-red-400" />}
                <span><b>{c.label}:</b> <span className="text-sub">{c.detail}</span></span>
              </li>
            ))}
            <li className="pt-1 text-sm font-bold">{info.res.ok ? "✅ Ready for distribution" : "⚠️ Fix the items above first"}</li>
          </ul>
        </div>
      )}
      <p className="flex items-center gap-1.5 text-xs text-sub"><Music4 className="size-3.5" /> Tip: export at 3000×3000 JPG from your design tool for the cleanest pass.</p>
    </div>
  );
}
