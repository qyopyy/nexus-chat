/**
 * Sample Pack Builder (slate 2026-12-23) — organise sounds into a pack with
 * musical metadata (key, BPM, type), then export a zip-ready manifest: a
 * machine-readable JSON plus a human tracklist/README, with clean file names
 * a DAW can sort. Pure; the component handles file picking and downloads.
 */

export type SampleKind = "Loop" | "One-shot" | "Drum" | "Bass" | "Melody" | "Vocal" | "FX" | "Other";
export const SAMPLE_KINDS: SampleKind[] = ["Loop", "One-shot", "Drum", "Bass", "Melody", "Vocal", "FX", "Other"];

export type SampleEntry = {
  id: string;
  name: string; // display name / intended file stem
  kind: SampleKind;
  key: string; // e.g. "F# min", "C maj", "" for atonal
  bpm: number; // 0 = not tempo-based
  sizeBytes: number;
  durationSec: number;
};

export type SamplePack = {
  id: string;
  title: string;
  producer: string;
  bpm: number; // pack default BPM (0 = mixed)
  key: string; // pack default key
  entries: SampleEntry[];
  updatedAt: number;
};

let seq = 0;
export function sampleId(): string {
  seq += 1;
  return `pk${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

export function emptyPack(): SamplePack {
  return { id: sampleId(), title: "", producer: "", bpm: 0, key: "", entries: [], updatedAt: Date.now() };
}

/** "My Cool Sample!.wav" → "My_Cool_Sample" — safe, sortable file stem. */
export function cleanStem(name: string): string {
  const noExt = name.replace(/\.[a-z0-9]{2,5}$/i, "");
  const cleaned = noExt
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return cleaned || "sample";
}

/** Canonical pack file name: 01_Producer_Title_Kind_Key_140BPM.wav-style stem. */
export function packFileName(pack: SamplePack, entry: SampleEntry, index: number, ext = "wav"): string {
  const parts = [
    String(index + 1).padStart(2, "0"),
    cleanStem(pack.producer || "Nexus"),
    cleanStem(entry.name),
    entry.kind.replace(/[^a-zA-Z]/g, ""),
  ];
  const key = (entry.key || pack.key || "").replace(/\s+/g, "");
  if (key) parts.push(key);
  const bpm = entry.bpm || pack.bpm;
  if (bpm > 0) parts.push(`${Math.round(bpm)}BPM`);
  return `${parts.filter(Boolean).join("_")}.${ext}`;
}

export function packStats(pack: SamplePack): { files: number; bytes: number; seconds: number; kinds: Record<string, number> } {
  const kinds: Record<string, number> = {};
  let bytes = 0;
  let seconds = 0;
  for (const e of pack.entries) {
    kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    bytes += e.sizeBytes || 0;
    seconds += e.durationSec || 0;
  }
  return { files: pack.entries.length, bytes, seconds, kinds };
}

export function validatePack(pack: SamplePack): string[] {
  const issues: string[] = [];
  if (!pack.title.trim()) issues.push("Give the pack a title");
  if (pack.entries.length === 0) issues.push("Add at least one sample");
  const seen = new Map<string, number>();
  pack.entries.forEach((e, i) => {
    const fn = packFileName(pack, e, i).toLowerCase();
    seen.set(fn, (seen.get(fn) ?? 0) + 1);
    if ((e.kind === "Loop" || e.kind === "Melody" || e.kind === "Bass") && !(e.bpm > 0) && !(pack.bpm > 0))
      issues.push(`"${e.name}" is a ${e.kind.toLowerCase()} with no BPM — set one on the sample or the pack`);
  });
  for (const [fn, n] of seen) if (n > 1) issues.push(`Duplicate file name in the manifest: ${fn}`);
  return issues;
}

export function packManifest(pack: SamplePack): object {
  const stats = packStats(pack);
  return {
    format: "nexus-sample-pack/1",
    title: pack.title,
    producer: pack.producer,
    bpm: pack.bpm || null,
    key: pack.key || null,
    files: pack.entries.map((e, i) => ({
      file: packFileName(pack, e, i, extOf(e.name)),
      name: e.name,
      kind: e.kind,
      key: e.key || pack.key || null,
      bpm: e.bpm || pack.bpm || null,
      sizeBytes: e.sizeBytes || null,
      durationSec: e.durationSec ? Math.round(e.durationSec * 10) / 10 : null,
    })),
    totals: { files: stats.files, bytes: stats.bytes, seconds: Math.round(stats.seconds) },
    exportedAt: new Date().toISOString(),
  };
}

function extOf(name: string): string {
  const m = /\.([a-z0-9]{2,5})$/i.exec(name);
  return m ? m[1].toLowerCase() : "wav";
}

export function packReadme(pack: SamplePack): string {
  const stats = packStats(pack);
  const lines = [
    `${pack.title || "Untitled pack"}${pack.producer ? ` — by ${pack.producer}` : ""}`,
    `${stats.files} files · ${stats.bytes ? `${(stats.bytes / 1_000_000).toFixed(1)} MB · ` : ""}${Math.floor(stats.seconds / 60)}:${String(Math.round(stats.seconds % 60)).padStart(2, "0")} total`,
    pack.bpm || pack.key ? `Pack defaults: ${pack.bpm ? `${pack.bpm} BPM` : ""}${pack.bpm && pack.key ? " · " : ""}${pack.key || ""}` : "",
    "",
    "Tracklist:",
    ...pack.entries.map((e, i) => `  ${packFileName(pack, e, i, extOf(e.name))}`),
    "",
    "Made with Nexus — Sample Pack Builder.",
  ];
  return lines.filter((l) => l !== "").join("\n");
}

const KEY = "nexus.samplePacks.v1";

export function loadPacks(): SamplePack[] {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) ?? "[]") as SamplePack[];
    return Array.isArray(arr) ? arr.filter((p) => p && typeof p.id === "string" && Array.isArray(p.entries)) : [];
  } catch {
    return [];
  }
}

export function savePacks(packs: SamplePack[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(packs.slice(0, 30)));
  } catch {
    /* in-memory only */
  }
}
