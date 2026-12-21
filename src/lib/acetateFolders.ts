/**
 * Acetate track folders — pure helpers. A track's folder is a plain
 * string; "Vocals/Live" is a folder inside "Vocals" (same convention as
 * Nexus Drive). Folders exist because tracks (or the on-device folder
 * registry) say so — there is no folders table.
 */

export const ACETATE_FOLDER_MAX = 60;

export function cleanAcetateFolder(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/\\/g, "/")
    .split("/")
    .map((p) => p.trim())
    .filter((p) => p && p !== "." && p !== "..")
    .join("/")
    .slice(0, ACETATE_FOLDER_MAX)
    .replace(/\/+$/, "");
}

export type FolderNode = {
  /** full path of this folder, e.g. "Vocals/Live" */
  path: string;
  /** last segment, e.g. "Live" */
  name: string;
  depth: number;
  /** tracks directly in this folder */
  direct: number;
  /** tracks in this folder and everything under it */
  total: number;
};

/** Every folder implied by the tracks + registry, parents first, with counts. */
export function folderTree(tracks: readonly { folder?: string | null }[], extra: readonly string[] = []): FolderNode[] {
  const direct = new Map<string, number>();
  const add = (folder: string, n: number) => {
    const f = cleanAcetateFolder(folder);
    if (!f) return;
    const parts = f.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const path = parts.slice(0, i).join("/");
      if (!direct.has(path)) direct.set(path, 0);
    }
    direct.set(f, (direct.get(f) ?? 0) + n);
  };
  for (const t of tracks) if (t.folder) add(t.folder, 1);
  for (const e of extra) add(e, 0);
  const total = (path: string) => {
    let sum = 0;
    for (const [p, n] of direct) if (p === path || p.startsWith(path + "/")) sum += n;
    return sum;
  };
  return [...direct.entries()]
    .map(([path, n]) => ({
      path,
      name: path.split("/").pop() ?? path,
      depth: path.split("/").length - 1,
      direct: n,
      total: total(path),
    }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
}

/** New folder value for a track when its folder (or a parent of it) is renamed. Null = untouched; "" = unfiled. */
export function renamedFolder(folder: string | null | undefined, from: string, to: string): string | null {
  const f = cleanAcetateFolder(folder);
  const a = cleanAcetateFolder(from);
  const b = cleanAcetateFolder(to);
  if (!f || !a) return null;
  if (f === a) return b;
  if (f.startsWith(a + "/")) return b ? cleanAcetateFolder(b + f.slice(a.length)) : f.slice(a.length + 1);
  return null;
}

/** Tracks that need a new folder value for a rename; returns [trackId, newFolder] pairs (folder null = unfiled). */
export function planFolderRename<T extends { id: string; folder?: string | null }>(tracks: readonly T[], from: string, to: string): { id: string; folder: string | null }[] {
  const out: { id: string; folder: string | null }[] = [];
  for (const t of tracks) {
    const next = renamedFolder(t.folder, from, to);
    if (next === null) continue;
    const value = next === "" ? null : next;
    if (value !== (cleanAcetateFolder(t.folder) || null)) out.push({ id: t.id, folder: value });
  }
  return out;
}

/** Merge the on-device folder registry with folders implied by tracks (cleaned, de-duplicated, sorted). */
export function mergeFolderRegistry(registry: readonly string[], tracks: readonly { folder?: string | null }[]): string[] {
  const set = new Set<string>();
  for (const r of registry) {
    const f = cleanAcetateFolder(r);
    if (f) set.add(f);
  }
  for (const t of tracks) {
    const f = cleanAcetateFolder(t.folder);
    if (f) set.add(f);
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
