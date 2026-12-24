"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import {
  POLY_PRESETS, polyAlignments, polyCycle, polyHits,
  semitoneLabel, transposeSheet, formatDuration, parseDuration, planVinylSides, type VinylTrack,
} from "@/lib/nightly25Music";
import { cn } from "@/lib/utils";

const field = "w-full rounded-xl bg-side px-3 py-2.5 text-sm outline-none ring-accent focus:ring-2";
const chip = "rounded-full px-3 py-1.5 text-xs font-bold";

/* ── Polyrhythm Explorer ────────────────────────────────────────────── */

export function PolyrhythmTool() {
  const [a, setA] = useState(3);
  const [b, setB] = useState(4);
  const [bpm, setBpm] = useState(90);
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [sound, setSound] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const cycle = polyCycle(a, b);
  const hitsA = useMemo(() => new Set(polyHits(a, cycle)), [a, cycle]);
  const hitsB = useMemo(() => new Set(polyHits(b, cycle)), [b, cycle]);
  const aligned = useMemo(() => new Set(polyAlignments(a, b)), [a, b]);

  useEffect(() => {
    if (!playing) return;
    const msPerStep = 60000 / bpm / 2; // eighth-note grid feel
    const t = setInterval(() => setStep((s) => (s + 1) % cycle), msPerStep);
    return () => clearInterval(t);
  }, [playing, bpm, cycle]);

  useEffect(() => {
    if (!playing || !sound) return;
    const hitA = hitsA.has(step);
    const hitB = hitsB.has(step);
    if (!hitA && !hitB) return;
    try {
      ctxRef.current ??= new AudioContext();
      const ctx = ctxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hitA && hitB ? 880 : hitA ? 660 : 440;
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    } catch {
      /* no audio available — the visual pulse still runs */
    }
  }, [step, playing, sound, hitsA, hitsB]);

  const cell = (hit: boolean, isNow: boolean, color: string) => (
    <span className={cn("grid aspect-square w-full place-items-center rounded-lg text-[10px] font-black", hit ? color : "bg-black/25 text-sub", isNow && "ring-2 ring-white")} />
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-sub">Two rhythms at once, on one shared grid. Sound is off unless you switch it on — the pulse alone is enough to practise clapping the pattern.</p>
      <div className="flex flex-wrap items-center gap-2">
        {POLY_PRESETS.map((p) => (
          <button key={p.label} className={cn(chip, a === p.a && b === p.b ? "bg-accent text-white" : "bg-side")} onClick={() => { setA(p.a); setB(p.b); setStep(0); }}>
            {p.label}
          </button>
        ))}
        <label className="flex items-center gap-2 text-sm font-semibold">
          A <input type="number" min={1} max={9} value={a} onChange={(e) => setA(Math.min(9, Math.max(1, Number(e.target.value) || 1)))} className="w-16 rounded-lg bg-side px-2 py-1.5" />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          B <input type="number" min={1} max={9} value={b} onChange={(e) => setB(Math.min(9, Math.max(1, Number(e.target.value) || 1)))} className="w-16 rounded-lg bg-side px-2 py-1.5" />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          BPM <input type="number" min={30} max={240} value={bpm} onChange={(e) => setBpm(Math.min(240, Math.max(30, Number(e.target.value) || 90)))} className="w-20 rounded-lg bg-side px-2 py-1.5" />
        </label>
        <button className={cn(chip, "bg-accent text-white")} onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause className="mr-1 inline size-3.5" /> : <Play className="mr-1 inline size-3.5" />}{playing ? "Stop" : "Play"}
        </button>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Click sound
        </label>
      </div>
      <div className="space-y-2 rounded-2xl bg-rail p-3">
        <div className="flex items-center gap-2">
          <span className="w-6 text-xs font-black text-sky-300">A</span>
          <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${cycle}, minmax(0,1fr))` }}>
            {Array.from({ length: cycle }, (_, i) => <span key={i}>{cell(hitsA.has(i), playing && step === i, "bg-sky-500 text-white")}</span>)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-6 text-xs font-black text-fuchsia-300">B</span>
          <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${cycle}, minmax(0,1fr))` }}>
            {Array.from({ length: cycle }, (_, i) => <span key={i}>{cell(hitsB.has(i), playing && step === i, "bg-fuchsia-500 text-white")}</span>)}
          </div>
        </div>
        <p className="text-xs text-sub">
          One full cycle is {cycle} steps; the voices land together on step {[...aligned].join(", ") || "0"} only. {POLY_PRESETS.find((p) => p.a === a && p.b === b)?.note ?? ""}
        </p>
      </div>
    </div>
  );
}

/* ── Lyric Sheet Transposer ─────────────────────────────────────────── */

export function LyricTransposerTool() {
  const [text, setText] = useState("C       G/B     Am\nAmazing grace, how sweet the sound\nF       C       G       C\nThat saved a wretch like me");
  const [shift, setShift] = useState(0);
  const [flats, setFlats] = useState(false);
  const out = useMemo(() => transposeSheet(text, shift, flats), [text, shift, flats]);
  return (
    <div className="space-y-3">
      <p className="text-sm text-sub">Paste a lyric sheet with chords above the words, pick the new key, and every chord moves — the lyrics stay word-for-word. Lines that are mostly words are never touched.</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Transpose</span>
        <button className={cn(chip, "bg-side")} onClick={() => setShift((s) => s - 1)}>− semitone</button>
        <span className="min-w-24 text-center text-sm font-bold">{shift === 0 ? "Original key" : `${shift > 0 ? "+" : ""}${shift} → ${semitoneLabel("C", shift) || "?"}`}</span>
        <button className={cn(chip, "bg-side")} onClick={() => setShift((s) => s + 1)}>+ semitone</button>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={flats} onChange={(e) => setFlats(e.target.checked)} /> Prefer flats (Db, Eb…)
        </label>
        <button className={cn(chip, "bg-accent text-white")} disabled={shift === 0} onClick={() => { setText(out); setShift(0); }}>Apply to sheet</button>
        <button className={cn(chip, "bg-side")} onClick={() => void navigator.clipboard?.writeText(out)}>Copy result</button>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} className={`${field} font-mono`} aria-label="Original lyric sheet" />
        <textarea value={out} readOnly rows={12} className={`${field} font-mono`} aria-label="Transposed lyric sheet" />
      </div>
      <p className="text-xs text-sub">Keys shown from C — the shift is what matters: +2 takes any song up a whole tone (C→D, Am→Bm…).</p>
    </div>
  );
}

/* ── Vinyl Side Planner ─────────────────────────────────────────────── */

export function VinylPlannerTool() {
  const [rows, setRows] = useState<{ title: string; len: string }[]>([
    { title: "Intro", len: "1:12" },
    { title: "Lost in the Dark", len: "3:05" },
  ]);
  const tracks: VinylTrack[] = rows.flatMap((r) => {
    const seconds = parseDuration(r.len);
    return seconds !== null && r.title.trim() ? [{ title: r.title.trim(), seconds }] : [];
  });
  const plan = planVinylSides(tracks);
  return (
    <div className="space-y-3">
      <p className="text-sm text-sub">Plan an LP the way the cutting engineer will: sides over ~22 minutes lose level and fidelity, so the planner breaks your running order into sides that fit — order never changes.</p>
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input value={r.title} onChange={(e) => setRows((prev) => prev.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder={`Track ${i + 1}`} className={field} />
            <input value={r.len} onChange={(e) => setRows((prev) => prev.map((x, j) => (j === i ? { ...x, len: e.target.value } : x)))} placeholder="3:45" className="w-24 rounded-xl bg-side px-3 py-2.5 text-sm" aria-label={`Length of track ${i + 1}`} />
            <button className="rounded-xl bg-side px-3 text-red-300" onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))} aria-label="Remove track">×</button>
          </div>
        ))}
      </div>
      <button className={cn(chip, "bg-side")} onClick={() => setRows((prev) => [...prev, { title: "", len: "" }])}>+ Add track</button>
      {plan.sides.map((side, i) => (
        <div key={i} className="rounded-2xl bg-rail p-3">
          <div className="mb-1 flex items-baseline justify-between">
            <span className="font-bold">Side {String.fromCharCode(65 + i)}</span>
            <span className={cn("text-sm font-bold", side.total > 22 * 60 ? "text-red-300" : "text-emerald-300")}>{formatDuration(side.total)} / 22:00</span>
          </div>
          {side.tracks.map((t) => (
            <div key={t.title} className="flex justify-between text-sm text-sub"><span>{t.title}</span><span>{formatDuration(t.seconds)}</span></div>
          ))}
        </div>
      ))}
      {plan.overlong.length > 0 && <p className="text-sm font-semibold text-red-300">Too long for one side alone: {plan.overlong.join(", ")} — it needs its own side or a shorter edit.</p>}
      <p className="text-sm text-sub">Total runtime {formatDuration(plan.totalSeconds)} across {plan.sides.length} side{plan.sides.length === 1 ? "" : "s"}.</p>
    </div>
  );
}
