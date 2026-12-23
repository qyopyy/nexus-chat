"use client";

/**
 * Recent directions (v1.67.0): the last few routes planned in Wump, kept on
 * this device only. One tap re-plans from wherever you are now. Nothing is
 * uploaded — it's a convenience list, like recent searches.
 */

import type { RouteMode } from "./wumpRoutePlan";

export type RecentRouteEntry = {
  fromName: string;
  toName: string;
  from: [number, number];
  to: [number, number];
  mode: RouteMode;
  at: number;
};

const KEY = "nexus.wump.recentroutes.v1";
export const MAX_RECENT_ROUTES = 5;

function pair(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [a, b] = v.map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) return null;
  return [a, b];
}

function modeOf(v: unknown): RouteMode {
  return v === "walk" || v === "bike" || v === "drive" ? v : "drive";
}

/** Validate + normalise whatever was in storage. Pure — safe to test. */
export function cleanRecentRoutes(raw: unknown): RecentRouteEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentRouteEntry[] = [];
  for (const row of raw) {
    const r = (row ?? {}) as Partial<RecentRouteEntry>;
    const from = pair(r.from);
    const to = pair(r.to);
    if (!from || !to) continue;
    out.push({
      fromName: typeof r.fromName === "string" && r.fromName ? r.fromName.slice(0, 60) : "Current location",
      toName: typeof r.toName === "string" && r.toName ? r.toName.slice(0, 80) : "Dropped pin",
      from,
      to,
      mode: modeOf(r.mode),
      at: typeof r.at === "number" && Number.isFinite(r.at) ? r.at : 0,
    });
    if (out.length >= MAX_RECENT_ROUTES) break;
  }
  return out;
}

/** Newest first, de-duplicated by destination + mode. Pure — safe to test. */
export function pushRecentRoute(list: RecentRouteEntry[], entry: RecentRouteEntry): RecentRouteEntry[] {
  const same = (e: RecentRouteEntry) => e.mode === entry.mode && Math.abs(e.to[0] - entry.to[0]) < 1e-4 && Math.abs(e.to[1] - entry.to[1]) < 1e-4;
  return [entry, ...list.filter((e) => !same(e))].slice(0, MAX_RECENT_ROUTES);
}

export function loadRecentRoutes(): RecentRouteEntry[] {
  try {
    return cleanRecentRoutes(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    return [];
  }
}

export function rememberRecentRoute(entry: RecentRouteEntry): RecentRouteEntry[] {
  const next = pushRecentRoute(loadRecentRoutes(), entry);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full/blocked — the list just won't persist */
  }
  return next;
}
