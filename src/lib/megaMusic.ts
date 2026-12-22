/**
 * Mega music/studio helpers — EQ preset share codes, tuner session
 * history, batch stem renaming and small device-local history lists
 * (promo captions, lease contracts). Pure logic plus guarded
 * localStorage helpers.
 */

import { normalizeGains } from "./audioEq.ts";

/* ── EQ preset share / import codes ────────────────────────────────── */

export type EqPreset = { name: string; gains: number[] };

/** Encode a 10-band EQ preset as a short shareable text code. */
export function encodeEqCode(preset: EqPreset): string {
  const gains = normalizeGains(preset.gains);
  const payload = JSON.stringify({ n: preset.name.slice(0, 40), g: gains });
  const b64 = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(payload))) : Buffer.from(payload, "utf8").toString("base64");
  return `NXEQ1.${b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Decode a code from encodeEqCode. Returns null for anything malformed. */
export function decodeEqCode(code: string): EqPreset | null {
  const m = /^NXEQ1\.([A-Za-z0-9_-]+)$/.exec(code.trim());
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof atob === "function" ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, "base64").toString("utf8");
    const v = JSON.parse(json) as { n?: unknown; g?: unknown };
    if (!Array.isArray(v.g) || v.g.length !== 10 || v.g.some((x) => typeof x !== "number")) return null;
    return { name: typeof v.n === "string" && v.n.trim() ? v.n.slice(0, 40) : "Imported preset", gains: normalizeGains(v.g as number[]) };
  } catch {
    return null;
  }
}

/* ── tuner session history ─────────────────────────────────────────── */

export type TunerEntry = { note: string; cents: number; hz: number; at: number };

export function pushTunerEntry(list: readonly TunerEntry[], entry: TunerEntry, cap = 50): TunerEntry[] {
  return [entry, ...list].slice(0, cap);
}

export function tunerStats(list: readonly TunerEntry[]): { count: number; inTunePct: number; avgAbsCents: number } {
  if (!list.length) return { count: 0, inTunePct: 0, avgAbsCents: 0 };
  const inTune = list.filter((e) => Math.abs(e.cents) <= 5).length;
  const avg = list.reduce((n, e) => n + Math.abs(e.cents), 0) / list.length;
  return { count: list.length, inTunePct: Math.round((inTune / list.length) * 100), avgAbsCents: Math.round(avg * 10) / 10 };
}

const TUNER_KEY = "nexus:mega:tuner-history";

export function loadTunerHistory(): TunerEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(TUNER_KEY) ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x): x is TunerEntry =>
        !!x && typeof x === "object" && typeof (x as TunerEntry).note === "string" &&
        typeof (x as TunerEntry).cents === "number" && typeof (x as TunerEntry).at === "number",
    ).slice(0, 50);
  } catch {
    return [];
  }
}

export function saveTunerHistory(list: TunerEntry[]): void {
  try {
    localStorage.setItem(TUNER_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* ignore */
  }
}

/* ── batch stem rename ─────────────────────────────────────────────── */

export type StemMeta = { track: string; bpm?: string; key?: string };

/** The stem part of a file name: text after the last "_" or "-", else the base name. */
export function stemOf(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  const idx = Math.max(base.lastIndexOf("_"), base.lastIndexOf("-"));
  return (idx > 0 ? base.slice(idx + 1) : base).trim() || base;
}

export function extensionOf(fileName: string): string {
  const m = /\.([^.]+)$/.exec(fileName);
  return m ? `.${m[1]}` : "";
}

/**
 * Rename plan for a batch of stem files. Pattern tokens:
 * {track} {stem} {bpm} {key} {n} (1-based position). Collisions get " (2)", " (3)"…
 */
export function renameStems(files: readonly string[], pattern: string, meta: StemMeta): { from: string; to: string }[] {
  const used = new Set<string>();
  return files.map((file, i) => {
    let name = pattern
      .replaceAll("{track}", meta.track.trim() || "Track")
      .replaceAll("{stem}", stemOf(file))
      .replaceAll("{bpm}", meta.bpm?.trim() || "")
      .replaceAll("{key}", meta.key?.trim() || "")
      .replaceAll("{n}", String(i + 1).padStart(2, "0"))
      .replace(/\s+/g, " ")
      .trim();
    if (!name) name = file.replace(/\.[^.]+$/, "");
    const ext = extensionOf(file);
    let to = `${name}${ext}`;
    let k = 2;
    while (used.has(to.toLowerCase())) to = `${name} (${k++})${ext}`;
    used.add(to.toLowerCase());
    return { from: file, to };
  });
}

/* ── generic device-local history (captions, leases) ───────────────── */

export type HistoryEntry = { title: string; body: string; at: number };

export function pushHistoryEntry(list: readonly HistoryEntry[], entry: HistoryEntry, cap = 30): HistoryEntry[] {
  return [entry, ...list.filter((e) => e.body !== entry.body)].slice(0, cap);
}

export function parseHistoryEntries(raw: string | null, cap = 30): HistoryEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x): x is HistoryEntry =>
        !!x && typeof x === "object" && typeof (x as HistoryEntry).title === "string" &&
        typeof (x as HistoryEntry).body === "string" && typeof (x as HistoryEntry).at === "number",
    ).slice(0, cap);
  } catch {
    return [];
  }
}

export function loadHistory(key: string): HistoryEntry[] {
  try {
    return parseHistoryEntries(localStorage.getItem(key));
  } catch {
    return [];
  }
}

export function saveHistory(key: string, list: HistoryEntry[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(0, 30)));
  } catch {
    /* ignore */
  }
}

export const CAPTION_HISTORY_KEY = "nexus:mega:caption-history";
export const LEASE_HISTORY_KEY = "nexus:mega:lease-history";
