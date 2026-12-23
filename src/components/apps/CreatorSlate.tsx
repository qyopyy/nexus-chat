"use client";

/**
 * Creator slate (2026-12-23) — five full music/creator builders that go
 * beyond the lightweight Pro tools: Split Sheet Pro (a real document with
 * legal/PRO fields + exports), Sample Pack Builder (zip-ready manifest),
 * Pre-save Page Builder (standalone HTML + countdown), Setlist Flow
 * (transition scoring) and the Beat Tag Placer (WebAudio watermark render).
 * Everything is on-device; documents live in localStorage.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Package, Plus, Trash2 } from "lucide-react";
import AppFrame from "./AppFrame";
import { toast } from "@/store/app";
import { cn } from "@/lib/utils";
import { saveBlob } from "@/lib/saveFile";
import {
  SPLIT_ROLES,
  emptyPerson,
  emptySheet,
  evenSplit,
  loadSheets,
  payouts,
  saveSheets,
  shareTotal,
  sheetToCsv,
  sheetToText,
  validateSheet,
  type SplitPerson,
  type SplitSheet,
} from "@/lib/splitSheetPro";
import {
  SAMPLE_KINDS,
  emptyPack,
  loadPacks,
  packFileName,
  packManifest,
  packReadme,
  packStats,
  savePacks,
  validatePack,
  type SampleEntry,
  type SamplePack,
} from "@/lib/samplePack";


type P = { onBack: () => void; mobile?: boolean };
const box = "rounded-2xl bg-side p-4 sm:p-5";
const field = "w-full rounded-xl bg-black/25 px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-accent/60";
const smallField = "rounded-lg bg-black/25 px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-accent/60";
const btn = "rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-white active:opacity-80 disabled:opacity-40";
const btnGhost = "rounded-xl bg-black/25 px-3.5 py-2 text-sm font-semibold text-sub hover:text-white active:opacity-80 disabled:opacity-40";

function download(text: string, name: string, type = "text/plain") {
  void saveBlob(new Blob([text], { type }), name);
}

function DocPicker<T extends { id: string; updatedAt: number }>({
  docs,
  current,
  label,
  nameOf,
  onPick,
  onNew,
  onDelete,
}: {
  docs: T[];
  current: string;
  label: string;
  nameOf: (d: T) => string;
  onPick: (id: string) => void;
  onNew: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={cn(box, "flex flex-wrap items-center gap-2")}>
      <span className="text-sm font-semibold text-sub">{label}</span>
      <select value={current} onChange={(e) => onPick(e.target.value)} className={cn(smallField, "min-w-0 flex-1")}>
        {docs.map((d) => (
          <option key={d.id} value={d.id}>
            {nameOf(d) || "Untitled"} · {new Date(d.updatedAt).toLocaleDateString()}
          </option>
        ))}
      </select>
      <button onClick={onNew} className={btnGhost}>
        <Plus className="mr-1 inline size-4" />
        New
      </button>
      <button onClick={onDelete} className={btnGhost} aria-label="Delete document">
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

/* ───────────────────────── 1 · Split Sheet Pro ───────────────────────── */

export function SplitSheetPro({ onBack, mobile }: P) {
  const [sheets, setSheets] = useState<SplitSheet[]>([]);
  const [curId, setCurId] = useState<string>("");
  const [amount, setAmount] = useState("1000");
  useEffect(() => {
    const loaded = loadSheets();
    const all = loaded.length ? loaded : [emptySheet()];
    setSheets(all);
    setCurId(all[0].id);
  }, []);
  const sheet = sheets.find((s) => s.id === curId) ?? sheets[0];
  const update = (next: SplitSheet) => {
    const all = sheets.map((s) => (s.id === next.id ? { ...next, updatedAt: Date.now() } : s));
    setSheets(all);
    saveSheets(all);
  };
  const issues = useMemo(() => (sheet ? validateSheet(sheet) : []), [sheet]);
  const total = sheet ? shareTotal(sheet.people) : 0;
  const money = payouts(sheet ?? emptySheet(), Number(amount) || 0);
  if (!sheet) return null;
  const setPerson = (id: string, patch: Partial<SplitPerson>) =>
    update({ ...sheet, people: sheet.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  return (
    <AppFrame title="Split Sheet Pro" Icon={FileText} iconClass="text-[#ffd400]" mobile={mobile} onBack={onBack} wide>
      <DocPicker
        docs={sheets}
        current={sheet.id}
        label="Sheets"
        nameOf={(s) => s.title}
        onPick={setCurId}
        onNew={() => {
          const s = emptySheet();
          const all = [s, ...sheets];
          setSheets(all);
          saveSheets(all);
          setCurId(s.id);
        }}
        onDelete={() => {
          const all = sheets.filter((s) => s.id !== sheet.id);
          const next = all.length ? all : [emptySheet()];
          setSheets(next);
          saveSheets(next);
          setCurId(next[0].id);
        }}
      />
      <div className={cn(box, "grid gap-3 sm:grid-cols-2")}>
        <label className="text-sm font-semibold text-sub">
          Song title
          <input value={sheet.title} onChange={(e) => update({ ...sheet, title: e.target.value })} className={cn(field, "mt-1")} placeholder="Midnight Drive" />
        </label>
        <label className="text-sm font-semibold text-sub">
          Main artist
          <input value={sheet.artist} onChange={(e) => update({ ...sheet, artist: e.target.value })} className={cn(field, "mt-1")} />
        </label>
        <label className="text-sm font-semibold text-sub">
          ISRC (optional)
          <input value={sheet.isrc} onChange={(e) => update({ ...sheet, isrc: e.target.value })} className={cn(field, "mt-1")} placeholder="HUA252600001" />
        </label>
        <label className="text-sm font-semibold text-sub">
          Date
          <input type="date" value={sheet.date} onChange={(e) => update({ ...sheet, date: e.target.value })} className={cn(field, "mt-1")} />
        </label>
      </div>
      <div className={box}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="font-bold">Collaborators</span>
          <span className={cn("ml-auto text-sm font-bold", total === 100 ? "text-ok" : "text-dnd")}>Total {total}% {total === 100 ? "✓" : "— must be 100%"}</span>
          <button className={btnGhost} onClick={() => update({ ...sheet, people: evenSplit(sheet.people) })}>
            Split evenly
          </button>
          <button className={btnGhost} onClick={() => update({ ...sheet, people: [...sheet.people, emptyPerson("Songwriter")] })}>
            <Plus className="mr-1 inline size-4" /> Person
          </button>
        </div>
        <div className="space-y-3">
          {sheet.people.map((p) => (
            <div key={p.id} className="rounded-xl bg-black/20 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input value={p.name} onChange={(e) => setPerson(p.id, { name: e.target.value })} placeholder="Stage name" className={cn(smallField, "min-w-32 flex-1")} />
                <select value={p.role} onChange={(e) => setPerson(p.id, { role: e.target.value as SplitPerson["role"] })} className={smallField}>
                  {SPLIT_ROLES.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
                <span className="flex items-center gap-1">
                  <input
                    value={p.share || ""}
                    onChange={(e) => setPerson(p.id, { share: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                    inputMode="decimal"
                    placeholder="0"
                    className={cn(smallField, "w-20 text-right")}
                    aria-label="Share percent"
                  />
                  <span className="text-sm text-sub">%</span>
                </span>
                <button onClick={() => update({ ...sheet, people: sheet.people.filter((x) => x.id !== p.id) })} className="grid size-8 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove person">
                  <Trash2 className="size-4" />
                </button>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <input value={p.legalName} onChange={(e) => setPerson(p.id, { legalName: e.target.value })} placeholder="Legal name" className={smallField} />
                <input value={p.pro} onChange={(e) => setPerson(p.id, { pro: e.target.value })} placeholder="PRO (ASCAP, ARTISJUS…)" className={smallField} />
                <input value={p.ipi} onChange={(e) => setPerson(p.id, { ipi: e.target.value })} placeholder="IPI / CAE" className={smallField} />
                <input value={p.email} onChange={(e) => setPerson(p.id, { email: e.target.value })} placeholder="Email" className={smallField} />
              </div>
            </div>
          ))}
        </div>
        <label className="mt-3 block text-sm font-semibold text-sub">
          Notes (publishing, master side, recoupment…)
          <textarea value={sheet.notes} onChange={(e) => update({ ...sheet, notes: e.target.value })} rows={2} className={cn(field, "mt-1")} />
        </label>
      </div>
      <div className={cn(box, "space-y-3")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">Payout preview</span>
          <span className="text-sm text-sub">for</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className={cn(smallField, "w-28 text-right")} aria-label="Royalty amount" />
          <span className="text-sm text-sub">in royalties</span>
        </div>
        {money.map(({ person, amount: a }) => (
          <div key={person.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{person.name || "—"} <span className="text-sub">· {person.role}</span></span>
            <span className="font-semibold tabular-nums">{a.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        ))}
        {issues.length > 0 && (
          <ul className="space-y-1 text-sm text-dnd">
            {issues.map((i, ix) => (
              <li key={ix}>• {i.message}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <button className={btn} onClick={() => download(sheetToText(sheet), `${sheet.title || "split-sheet"}.txt`)}>
            Export sheet (.txt)
          </button>
          <button className={btnGhost} onClick={() => download(sheetToCsv(sheet), `${sheet.title || "split-sheet"}.csv`, "text/csv")}>
            Export CSV
          </button>
          <button
            className={btnGhost}
            onClick={() => {
              void navigator.clipboard?.writeText(sheetToText(sheet));
              toast("Split sheet copied", "success");
            }}
          >
            Copy
          </button>
        </div>
        <p className="text-xs text-sub">A split sheet documents intent — for a binding agreement, have a lawyer review it. Sheets are stored on this device.</p>
      </div>
    </AppFrame>
  );
}

/* ───────────────────────── 2 · Sample Pack Builder ───────────────────────── */

export function SamplePackBuilder({ onBack, mobile }: P) {
  const [packs, setPacks] = useState<SamplePack[]>([]);
  const [curId, setCurId] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const loaded = loadPacks();
    const all = loaded.length ? loaded : [emptyPack()];
    setPacks(all);
    setCurId(all[0].id);
  }, []);
  const pack = packs.find((p) => p.id === curId) ?? packs[0];
  const update = (next: SamplePack) => {
    const all = packs.map((p) => (p.id === next.id ? { ...next, updatedAt: Date.now() } : p));
    setPacks(all);
    savePacks(all);
  };
  if (!pack) return null;
  const stats = packStats(pack);
  const issues = validatePack(pack);
  const setEntry = (id: string, patch: Partial<SampleEntry>) =>
    update({ ...pack, entries: pack.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const entries: SampleEntry[] = [];
    for (const f of Array.from(files)) {
      let durationSec = 0;
      try {
        const url = URL.createObjectURL(f);
        durationSec = await new Promise<number>((resolve) => {
          const a = new Audio();
          a.preload = "metadata";
          a.onloadedmetadata = () => resolve(Number.isFinite(a.duration) ? a.duration : 0);
          a.onerror = () => resolve(0);
          a.src = url;
        });
        URL.revokeObjectURL(url);
      } catch {
        durationSec = 0;
      }
      entries.push({
        id: `pk${Date.now().toString(36)}${entries.length}`,
        name: f.name,
        kind: "Loop",
        key: "",
        bpm: 0,
        sizeBytes: f.size,
        durationSec,
      });
    }
    update({ ...pack, entries: [...pack.entries, ...entries] });
    toast(`${entries.length} sample${entries.length === 1 ? "" : "s"} added`, "success");
  };
  return (
    <AppFrame title="Sample Pack Builder" Icon={Package} iconClass="text-[#00c2ff]" mobile={mobile} onBack={onBack} wide>
      <DocPicker
        docs={packs}
        current={pack.id}
        label="Packs"
        nameOf={(p) => p.title}
        onPick={setCurId}
        onNew={() => {
          const p = emptyPack();
          const all = [p, ...packs];
          setPacks(all);
          savePacks(all);
          setCurId(p.id);
        }}
        onDelete={() => {
          const all = packs.filter((p) => p.id !== pack.id);
          const next = all.length ? all : [emptyPack()];
          setPacks(next);
          savePacks(next);
          setCurId(next[0].id);
        }}
      />
      <div className={cn(box, "grid gap-3 sm:grid-cols-4")}>
        <label className="text-sm font-semibold text-sub sm:col-span-2">
          Pack title
          <input value={pack.title} onChange={(e) => update({ ...pack, title: e.target.value })} className={cn(field, "mt-1")} placeholder="Midnight Drums Vol. 1" />
        </label>
        <label className="text-sm font-semibold text-sub">
          Producer
          <input value={pack.producer} onChange={(e) => update({ ...pack, producer: e.target.value })} className={cn(field, "mt-1")} />
        </label>
        <label className="text-sm font-semibold text-sub">
          Pack BPM / key
          <span className="mt-1 flex gap-2">
            <input value={pack.bpm || ""} onChange={(e) => update({ ...pack, bpm: Number(e.target.value) || 0 })} inputMode="numeric" placeholder="140" className={field} />
            <input value={pack.key} onChange={(e) => update({ ...pack, key: e.target.value })} placeholder="F# min" className={field} />
          </span>
        </label>
      </div>
      <div className={box}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="font-bold">Samples</span>
          <span className="text-sm text-sub">
            {stats.files} files · {(stats.bytes / 1_000_000).toFixed(1)} MB
          </span>
          <button className={cn(btn, "ml-auto")} onClick={() => fileRef.current?.click()}>
            <Plus className="mr-1 inline size-4" /> Add audio files
          </button>
          <input ref={fileRef} type="file" accept="audio/*" multiple className="hidden" onChange={(e) => void addFiles(e.target.files)} />
        </div>
        <div className="space-y-2">
          {pack.entries.map((e, i) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-3 py-2">
              <span className="w-full min-w-0 truncate text-xs text-sub">{packFileName(pack, e, i)}</span>
              <input value={e.name} onChange={(ev) => setEntry(e.id, { name: ev.target.value })} className={cn(smallField, "min-w-32 flex-1")} aria-label="Sample name" />
              <select value={e.kind} onChange={(ev) => setEntry(e.id, { kind: ev.target.value as SampleEntry["kind"] })} className={smallField}>
                {SAMPLE_KINDS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <input value={e.key} onChange={(ev) => setEntry(e.id, { key: ev.target.value })} placeholder="Key" className={cn(smallField, "w-20")} />
              <input value={e.bpm || ""} onChange={(ev) => setEntry(e.id, { bpm: Number(ev.target.value) || 0 })} placeholder="BPM" inputMode="numeric" className={cn(smallField, "w-20")} />
              <button onClick={() => update({ ...pack, entries: pack.entries.filter((x) => x.id !== e.id) })} className="grid size-8 place-items-center rounded-full text-sub hover:bg-black/25" aria-label="Remove sample">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          {pack.entries.length === 0 && <p className="py-4 text-center text-sm text-sub">No samples yet — add audio files and tag them with key + BPM.</p>}
        </div>
        {issues.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-dnd">
            {issues.map((i, ix) => (
              <li key={ix}>• {i}</li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={btn} disabled={pack.entries.length === 0} onClick={() => download(JSON.stringify(packManifest(pack), null, 2), `${pack.title || "sample-pack"}-manifest.json`, "application/json")}>
            Export manifest (.json)
          </button>
          <button className={btnGhost} disabled={pack.entries.length === 0} onClick={() => download(packReadme(pack), "README.txt")}>
            Export tracklist (.txt)
          </button>
        </div>
        <p className="mt-2 text-xs text-sub">Rename your files to the manifest names, drop them in a folder with the README, and zip — the pack is store-ready.</p>
      </div>
    </AppFrame>
  );
}
