// 999 Studio (1.111.0) — what is remembered on the device about songs in
// Shield 360, and what each plan allows. Pure, so it is unit tested.

export interface ShieldEntry {
  /** the song's project id */
  song: string;
  /** shield_works.id */
  work: string;
  /** the song's updatedAt when it was protected: later changes are not in it */
  version: number;
  at: number;
  /** the server put its date on it */
  sealed: boolean;
}

export function readEntries(raw: unknown): ShieldEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is ShieldEntry => !!e && typeof e === "object" && typeof (e as ShieldEntry).song === "string" && typeof (e as ShieldEntry).work === "string" && Number.isFinite((e as ShieldEntry).version))
    .map((e) => ({ song: e.song, work: e.work, version: e.version, at: Number.isFinite(e.at) ? e.at : 0, sealed: e.sealed === true }));
}

/** newest first, and no more than a few hundred */
export const withEntry = (all: ShieldEntry[], entry: ShieldEntry): ShieldEntry[] => [entry, ...all.filter((e) => e.work !== entry.work)].slice(0, 400);

export type ShieldState = "none" | "current" | "changed";
export const shieldState = (entries: readonly ShieldEntry[], version: number): ShieldState => (entries.length === 0 ? "none" : entries.some((e) => e.version >= version) ? "current" : "changed");

/**
 * Null when another song fits the plan, otherwise what to say. The database decides (shield_quota); this says it before a
 * song is rendered for nothing. In the iPhone app nothing is said about buying a plan: Apple doesn't allow that there.
 */
export function planLine(tier: number, works: number, inApp: boolean): string | null {
  if (tier < 2) return inApp ? "Your Nexus account doesn’t include Shield 360." : "Shield 360 comes with Nexus Premium. You can get it in Nexus Chat, under Premium.";
  const max = tier === 2 ? 10 : tier === 3 ? 25 : Infinity;
  if (works >= max) return inApp ? `Your account protects up to ${max} songs, and all of them are in use. Remove one in Shield 360 first.` : `Your plan protects up to ${max} songs, and all of them are in use. Remove one in Shield 360, or take a bigger plan.`;
  return null;
}
