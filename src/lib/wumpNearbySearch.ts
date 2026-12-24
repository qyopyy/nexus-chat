import { haversine, type LL } from "./navCore.ts";
import type { NearbyPlace } from "./wumpNearby.ts";

/**
 * Progressive-radius category search for the Wump chips.
 *
 * The old chip search asked once at a hard 1.2 km radius around the *map
 * centre* and reported "Nothing like that within 1.2 km" for three different
 * situations: genuinely nothing there, results just outside the radius, and
 * the POI sources failing outright. This driver walks a radius ladder
 * (1.2 → 5 → 15 km) around the user's actual position, merges what it finds,
 * and keeps "found", "genuinely empty at the widest radius" and "the search
 * couldn't be reached" as three distinct outcomes so the UI can be honest.
 */

export const NEARBY_LADDER: readonly number[] = [1200, 5000, 15000];

export type RankedPlace = NearbyPlace & { distanceM: number };

export type NearbySearchResult =
  | { status: "found"; places: RankedPlace[]; radius: number }
  | { status: "empty"; radius: number }
  | { status: "failed"; radius: number };

/** Dedupe by id, attach the real distance from `at`, drop anything the source
 *  placed outside the searched radius (with a small tolerance for source
 *  rounding), and sort nearest first. */
export function rankPlaces(at: LL, places: readonly NearbyPlace[], radius: number): RankedPlace[] {
  const seen = new Set<string>();
  const out: RankedPlace[] = [];
  for (const p of places) {
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    const distanceM = Math.round(haversine(at, [p.lat, p.lng]));
    if (distanceM > radius * 1.1) continue;
    out.push({ ...p, distanceM });
  }
  out.sort((a, b) => a.distanceM - b.distanceM);
  return out;
}

export type NearbyPageFetcher = (radius: number) => Promise<NearbyPlace[]>;

/**
 * Walk the ladder: stop at the first rung that returns at least one place.
 * A rung that throws is remembered, not fatal — a wider rung may still
 * answer. Only when *no* rung ever answered is the outcome "failed"; a
 * search whose sources answered but found nothing is "empty" at the widest
 * radius, never confused with a failure.
 */
export async function searchNearbyExpanding(at: LL, fetchPage: NearbyPageFetcher, ladder: readonly number[] = NEARBY_LADDER): Promise<NearbySearchResult> {
  const acc: NearbyPlace[] = [];
  let answered = false;
  let lastRadius = ladder[ladder.length - 1] ?? 1200;
  for (const radius of ladder) {
    lastRadius = radius;
    try {
      const page = await fetchPage(radius);
      answered = true;
      acc.push(...page);
      const ranked = rankPlaces(at, acc, radius);
      if (ranked.length > 0) return { status: "found", places: ranked, radius };
    } catch {
      // This rung failed; a wider rung may still answer. The failure only
      // becomes the outcome if nothing ever answers.
    }
  }
  if (!answered) return { status: "failed", radius: lastRadius };
  return { status: "empty", radius: lastRadius };
}
