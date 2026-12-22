"use client";

import { useMemo, useState } from "react";
import { ClipboardCopy, Download, FileAudio, Import, SlidersHorizontal } from "lucide-react";
import { toast } from "@/store/app";
import { EQ_FREQS, normalizeGains } from "@/lib/audioEq";
import { decodeEqCode, encodeEqCode, renameStems } from "@/lib/megaMusic";
import { cn } from "@/lib/utils";

/* ── EQ preset share / import (text codes) ─────────────────────────── */

export function EqCodeTool() {
  const [name, setName] = useState("My preset");
  const [gains, setGains] = useState<number[]>(() => normalizeGains([4, 3, 2, 1, 0, 0, 1, 2, 3, 4]));
  const [importText, setImportText] = useState("");
  const code = useMemo(() => encodeEqCode({ name, gains }), [name, gains]);

  const doImport = () => {
    const p = decodeEqCode(importText);
    if (!p) return toast("That doesn't look like a Nexus EQ code (NXEQ1.…)", "error");
    setName(p.name);
    setGains(p.gains);
    setImportText("");
    toast(`Preset “${p.name}” loaded`, "success");
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-side p-4">
        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold tracking-wide text-sub uppercase">Preset name</span>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} className="w-full rounded-lg bg-rail px-3 py-2 text-sm outline-none" />
        </label>
        <div className="flex items-end justify-between gap-1">
          {EQ_FREQS.map((f, i) => (
            <label key={f} className="flex flex-col items-center gap-1">
              <span className={cn("text-[11px] font-bold tabular-nums", gains[i] > 0 ? "text-ok" : gains[i] < 0 ? "text-dnd" : "text-sub")}>
                {gains[i] > 0 ? `+${gains[i]}` : gains[i]}
              </span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={gains[i]}
                onChange={(e) => setGains((g) => g.map((v, j) => (j === i ? Number(e.target.value) : v)))}
                className="h-28 w-5 accent-[var(--accent)]"
                style={{ writingMode: "vertical-lr", direction: "rtl" }}
                aria-label={`${f} Hz gain`}
              />
              <span className="text-[10px] text-sub">{f >= 1000 ? `${f / 1000}k` : f}</span>
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => setGains(normalizeGains([]))} className="rounded-full bg-hover px-3 py-1.5 text-xs font-bold">Flat</button>
          <button onClick={() => setGains(normalizeGains([6, 5, 4, 2, 0, 0, 1, 2, 3, 4]))} className="rounded-full bg-hover px-3 py-1.5 text-xs font-bold">Bass boost</button>
          <button onClick={() => setGains(normalizeGains([-2, -1, 0, 2, 4, 4, 3, 2, 1, 0]))} className="rounded-full bg-hover px-3 py-1.5 text-xs font-bold">Vocal</button>
        </div>
      </div>
      <div className="space-y-2 rounded-2xl bg-side p-4">
        <div className="flex items-center gap-2 text-sm font-bold"><SlidersHorizontal className="size-4" /> Share this preset</div>
        <code className="block max-h-20 overflow-y-auto rounded-lg bg-rail px-3 py-2 font-mono text-[11px] break-all">{code}</code>
        <button onClick={() => void navigator.clipboard?.writeText(code).then(() => toast("EQ code copied — send it to anyone", "success"), () => toast("Couldn't copy", "error"))} className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
          <ClipboardCopy className="size-4" /> Copy EQ code
        </button>
        <div className="border-t border-white/10 pt-3">
          <div className="mb-1.5 flex items-center gap-2 text-sm font-bold"><Import className="size-4" /> Import a code</div>
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="NXEQ1.…" className="min-h-14 w-full rounded-lg bg-rail px-3 py-2 font-mono text-[11px] outline-none" />
          <button onClick={doImport} disabled={!importText.trim()} className="mt-1 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Load preset</button>
        </div>
      </div>
    </div>
  );
}

/* ── batch stem rename ─────────────────────────────────────────────── */

export function StemRenameTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [pattern, setPattern] = useState("{track} - {stem} {bpm}bpm {key}");
  const [track, setTrack] = useState("");
  const [bpm, setBpm] = useState("");
  const [musicalKey, setMusicalKey] = useState("");
  const plan = useMemo(
    () => renameStems(files.map((f) => f.name), pattern, { track, bpm, key: musicalKey }),
    [files, pattern, track, bpm, musicalKey],
  );

  const downloadAll = () => {
    plan.forEach((p, i) => {
      const file = files[i];
      if (!file) return;
      setTimeout(() => {
        const url = URL.createObjectURL(file);
        const a = document.createElement("a");
        a.href = url;
        a.download = p.to;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }, i * 350);
    });
    toast(`Downloading ${plan.length} renamed file${plan.length === 1 ? "" : "s"}`, "success");
  };

  const field = "w-full rounded-lg bg-rail px-3 py-2 text-sm outline-none";
  return (
    <div className="space-y-4">
      <p className="text-sm text-sub">
        Pick a batch of stem files, set a naming pattern, and download renamed copies — the originals on your disk are never touched. Tokens: {"{track}"} {"{stem}"} {"{bpm}"} {"{key}"} {"{n}"}.
      </p>
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-white/15 bg-side px-4 py-6 text-sm font-semibold hover:bg-hover">
        <FileAudio className="size-5 text-accent" />
        {files.length ? `${files.length} file${files.length === 1 ? "" : "s"} picked — tap to pick again` : "Pick stem files (wav, mp3, flac…)"}
        <input
          type="file"
          multiple
          accept="audio/*,.wav,.flac,.aif,.aiff"
          className="hidden"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label><span className="mb-1 block text-xs font-bold text-sub">Track name</span><input value={track} onChange={(e) => setTrack(e.target.value)} placeholder="Midnight Run" className={field} /></label>
        <label><span className="mb-1 block text-xs font-bold text-sub">Pattern</span><input value={pattern} onChange={(e) => setPattern(e.target.value)} className={cn(field, "font-mono text-xs")} /></label>
        <label><span className="mb-1 block text-xs font-bold text-sub">BPM</span><input value={bpm} onChange={(e) => setBpm(e.target.value)} placeholder="140" className={field} /></label>
        <label><span className="mb-1 block text-xs font-bold text-sub">Key</span><input value={musicalKey} onChange={(e) => setMusicalKey(e.target.value)} placeholder="F# min" className={field} /></label>
      </div>
      {plan.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-side p-4">
          <div className="text-sm font-bold">Rename plan</div>
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {plan.map((p) => (
              <div key={p.from} className="flex items-center gap-2 rounded-lg bg-rail/60 px-2.5 py-1.5 font-mono text-[11px]">
                <span className="min-w-0 flex-1 truncate text-sub">{p.from}</span>
                <span>→</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{p.to}</span>
              </div>
            ))}
          </div>
          <button onClick={downloadAll} className="flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white">
            <Download className="size-4" /> Download renamed copies
          </button>
        </div>
      )}
    </div>
  );
}
