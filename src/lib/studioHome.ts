/**
 * Studio home extras (1.56.0) — pure models behind the Studio dashboard
 * additions: a merged recent-activity feed (videos / releases / Drive
 * files), a storage-by-kind breakdown that reuses the Drive auto-sort
 * classifier, Acetate project pinning and session notes (both on-device),
 * and the studio-data export payload. Data fetching lives in
 * StudioHomeExtras.tsx; everything here is unit-tested.
 */
import { classifyUpload } from "./driveAutoSort.ts";

export type ActivityItem = { at: number; source: "video" | "release" | "drive"; icon: string; text: string };

type VideoLike = { title?: string | null; created_at?: string | null };
type ReleaseLike = { title?: string | null; created_at?: string | null; release_date?: string | null; status?: string | null };
type FileLike = { name: string; title?: string | null; created_at: string };

const ts = (v: string | null | undefined) => {
  const t = v ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** Newest-first merge of the three real activity sources (cap 8). */
export function recentActivity(input: { videos: VideoLike[]; releases: ReleaseLike[]; files: FileLike[] }, cap = 8): ActivityItem[] {
  const items: ActivityItem[] = [
    ...input.videos.map((v) => ({ at: ts(v.created_at), source: "video" as const, icon: "🎬", text: `Video — ${v.title?.trim() || "Untitled video"}` })),
    ...input.releases.map((r) => ({
      at: ts(r.created_at ?? r.release_date),
      source: "release" as const,
      icon: "💿",
      text: `Release — ${r.title?.trim() || "Untitled release"}${r.status ? ` (${r.status})` : ""}`,
    })),
    ...input.files.map((f) => ({ at: ts(f.created_at), source: "drive" as const, icon: "🗄️", text: `Drive — ${f.title?.trim() || f.name}` })),
  ];
  return items.sort((a, b) => b.at - a.at).slice(0, cap);
}

// ─────────────────────────── storage by kind ────────────────────────────────

export type StorageKindRow = { id: string; label: string; bytes: number; count: number; pct: number };

const KIND_LABEL: Record<string, string> = { Music: "Music", Stems: "Stems", Photos: "Photos", Media: "Media", Docs: "Docs" };

/** Group Drive files by the auto-sort folder they'd land in; unclassifiable
 *  files (project files, unknown types) group as "Other". */
export function storageByKind(files: { name: string; mime?: string | null; bytes: number; kind?: string | null }[]): StorageKindRow[] {
  const map = new Map<string, { bytes: number; count: number }>();
  for (const f of files) {
    const folder = classifyUpload({ name: f.name, mime: f.mime, kind: f.kind });
    const id = folder ?? "Other";
    const cur = map.get(id) ?? { bytes: 0, count: 0 };
    cur.bytes += Math.max(0, f.bytes || 0);
    cur.count += 1;
    map.set(id, cur);
  }
  const total = [...map.values()].reduce((a, b) => a + b.bytes, 0);
  return [...map.entries()]
    .map(([id, v]) => ({ id, label: KIND_LABEL[id] ?? id, bytes: v.bytes, count: v.count, pct: total > 0 ? Math.round((v.bytes / total) * 100) : 0 }))
    .sort((a, b) => b.bytes - a.bytes);
}

// ─────────────────────────── pins & session notes (on-device) ───────────────

export const PINS_KEY = "nexus.studio.pins.v1";
export const NOTES_KEY = "nexus.studio.notes.v1";

export function parsePins(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function togglePin(pins: string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((p) => p !== id) : [id, ...pins].slice(0, 50);
}

/** Pinned projects first (pin order), then the rest in their given order. */
export function orderPinned<T extends { id: string }>(items: T[], pins: string[]): T[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const pinned = pins.map((id) => byId.get(id)).filter((x): x is T => !!x);
  const rest = items.filter((i) => !pins.includes(i.id));
  return [...pinned, ...rest];
}

export type SessionNote = { text: string; at: number };

export function parseSessionNote(raw: string | null | undefined): SessionNote {
  if (!raw) return { text: "", at: 0 };
  try {
    const v = JSON.parse(raw) as Partial<SessionNote>;
    return { text: typeof v.text === "string" ? v.text.slice(0, 4000) : "", at: typeof v.at === "number" ? v.at : 0 };
  } catch {
    return { text: "", at: 0 };
  }
}

// ─────────────────────────── studio data export ─────────────────────────────

export function buildStudioExport(input: {
  exportedAt: string;
  pins: string[];
  note: SessionNote;
  eq: { preset: string; on: boolean; gains: number[] };
  headphoneProfile: string;
  activity: ActivityItem[];
  storage: StorageKindRow[];
}): Record<string, unknown> {
  return {
    export: "nexus-studio-data",
    version: 1,
    exported_at: input.exportedAt,
    pinned_acetate_projects: input.pins,
    session_note: input.note,
    eq: input.eq,
    headphone_profile: input.headphoneProfile,
    recent_activity: input.activity,
    storage_by_kind: input.storage,
  };
}
