/**
 * Genius stats (1.50.0) — DEVICE-LOCAL counters for Genius pages, kept in
 * localStorage under "genius.stats.v1". These are not server truth: plays,
 * lyric views and hearts only count what happened on this device, and the
 * panel labels them as such. Pure helpers do the math so they can be
 * unit-tested; the load/save wrappers are the only localStorage touch.
 */

export type GeniusProfileStats = {
  plays: number;
  views: number;
  hearts: number;
  /** Whether THIS device has hearted the profile. */
  hearted: boolean;
};

export type GeniusStatsMap = Record<string, GeniusProfileStats>;

export const GENIUS_STATS_KEY = "genius.stats.v1";
const MAX_PROFILES = 500;

export function emptyStats(): GeniusProfileStats {
  return { plays: 0, views: 0, hearts: 0, hearted: false };
}

function cleanCount(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** Validate + clamp an untrusted stats map (storage / import). */
export function sanitizeGeniusStats(raw: unknown): GeniusStatsMap {
  if (!raw || typeof raw !== "object") return {};
  const out: GeniusStatsMap = {};
  for (const [id, item] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_PROFILES) break;
    if (!id || id.length > 128 || !item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const hearted = s.hearted === true;
    const hearts = Math.max(cleanCount(s.hearts), hearted ? 1 : 0);
    out[id] = { plays: cleanCount(s.plays), views: cleanCount(s.views), hearts, hearted };
  }
  return out;
}

function withStats(map: GeniusStatsMap, profileId: string, patch: Partial<GeniusProfileStats>): GeniusStatsMap {
  if (!profileId) return map;
  const cur = map[profileId] ?? emptyStats();
  return { ...map, [profileId]: { ...cur, ...patch } };
}

export function bumpPlays(map: GeniusStatsMap, profileId: string): GeniusStatsMap {
  const cur = map[profileId] ?? emptyStats();
  return withStats(map, profileId, { plays: cur.plays + 1 });
}

export function bumpViews(map: GeniusStatsMap, profileId: string): GeniusStatsMap {
  const cur = map[profileId] ?? emptyStats();
  return withStats(map, profileId, { views: cur.views + 1 });
}

/** Toggle this device's heart for a profile; the count moves with it. */
export function toggleHeart(map: GeniusStatsMap, profileId: string): GeniusStatsMap {
  const cur = map[profileId] ?? emptyStats();
  const hearted = !cur.hearted;
  return withStats(map, profileId, { hearted, hearts: Math.max(0, cur.hearts + (hearted ? 1 : -1)) });
}

export function loadGeniusStats(): GeniusStatsMap {
  try {
    const raw = localStorage.getItem(GENIUS_STATS_KEY);
    return raw ? sanitizeGeniusStats(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function saveGeniusStats(map: GeniusStatsMap): void {
  try {
    localStorage.setItem(GENIUS_STATS_KEY, JSON.stringify(sanitizeGeniusStats(map)));
  } catch {
    /* storage full / private mode — stats are best-effort */
  }
}
