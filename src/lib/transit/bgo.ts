// Budapest GO style helpers for Nexus Map. Live delays come from the MÁV / menetrendek feed.
// Passes and favourite stops stay on this phone. They are not the official BKK account.

import type { Journey } from "./menetrend";

export type GoPass = { id: string; name: string; until: string; used: boolean };
export type GoStop = { id: string; name: string };

export type LiveRef = { ref: string; delay: number | null; live: boolean; mode: string; headsign: string | null; from: string | null; to: string | null };

const dayRe = /^\d{4}-\d{2}-\d{2}$/;

export function hourMin(minutes: number): { h: number; m: number } {
  const n = Math.max(0, Math.round(minutes));
  return { h: Math.floor(n / 60), m: n % 60 };
}

/** Walk minutes plus the ride chips, in the order Budapest GO shows them. */
export function journeyChips(j: Journey): { walk: boolean; label: string; minutes: number }[] {
  return j.legs.map((l) => ({
    walk: l.walk,
    label: l.walk ? "" : l.line || l.company || "?",
    minutes: l.minutes,
  }));
}

export function chipColor(label: string, walk: boolean): string {
  if (walk) return "#8b93a7";
  const line = label.trim().toUpperCase();
  if (/^M[1-4]$/.test(line)) return "#e53935";
  if (/^H\d/.test(line)) return "#8e24aa";
  if (/^(S|IC|IR|G)\d/.test(line) || line.startsWith("IC") || line.startsWith("IR")) return "#1565c0";
  if (/^\d/.test(line) && Number(line) >= 900) return "#1e3a5f";
  return "#f5a524";
}

/** Worst live delay, in minutes, for a line number. On time and missing vehicles are skipped. */
export function delaysByLine(vehicles: LiveRef[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of vehicles) {
    if (!v.live || v.delay == null || v.delay < 1) continue;
    const key = v.ref.trim().toUpperCase();
    if (!key || key === "?") continue;
    out[key] = Math.max(out[key] ?? 0, v.delay);
  }
  return out;
}

export function mavAlerts(vehicles: LiveRef[], limit = 8): LiveRef[] {
  return vehicles
    .filter((v) => v.live && v.delay != null && v.delay >= 3 && (v.mode === "train" || v.mode === "suburban" || v.mode === "hev"))
    .sort((a, b) => (b.delay ?? 0) - (a.delay ?? 0))
    .slice(0, limit);
}

export function coversBudapest(j: Journey): boolean {
  return j.legs.some((l) => /bkk|budapest/i.test(`${l.company} ${l.from} ${l.to}`));
}

export function passState(until: string, today: string, used: boolean): "valid" | "soon" | "expired" {
  if (used || !dayRe.test(until) || until < today) return used && until >= today ? "expired" : until < today ? "expired" : "expired";
  const a = Date.parse(`${until}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (Number.isFinite(a) && Number.isFinite(b) && a - b <= 86_400_000) return "soon";
  return "valid";
}

export function cleanPass(raw: unknown): GoPass | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<GoPass>;
  const name = typeof r.name === "string" ? r.name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60) : "";
  const until = typeof r.until === "string" && dayRe.test(r.until) ? r.until : "";
  if (!name || !until) return null;
  const id = typeof r.id === "string" && r.id.length > 0 && r.id.length < 40 ? r.id : `p-${until}-${name.slice(0, 8)}`;
  return { id, name, until, used: r.used === true };
}

export function cleanPasses(raw: unknown): GoPass[] {
  if (!Array.isArray(raw)) return [];
  const out: GoPass[] = [];
  for (const row of raw.slice(0, 20)) {
    const p = cleanPass(row);
    if (p && !out.some((o) => o.id === p.id)) out.push(p);
  }
  return out;
}

export function cleanStops(raw: unknown): GoStop[] {
  if (!Array.isArray(raw)) return [];
  const out: GoStop[] = [];
  for (const row of raw.slice(0, 30)) {
    if (!row || typeof row !== "object") continue;
    const r = row as Partial<GoStop>;
    const name = typeof r.name === "string" ? r.name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 80) : "";
    if (!name) continue;
    const id = name.toLowerCase();
    if (!out.some((o) => o.id === id)) out.push({ id, name });
  }
  return out;
}

const PASS_KEY = "nx.bgo.passes";
const STOP_KEY = "nx.bgo.stops";

export function loadPasses(): GoPass[] {
  try {
    return cleanPasses(JSON.parse(localStorage.getItem(PASS_KEY) ?? "[]"));
  } catch {
    return [];
  }
}
export function savePasses(rows: GoPass[]) {
  try {
    localStorage.setItem(PASS_KEY, JSON.stringify(rows));
  } catch {
    /* private mode */
  }
}
export function loadGoStops(): GoStop[] {
  try {
    return cleanStops(JSON.parse(localStorage.getItem(STOP_KEY) ?? "[]"));
  } catch {
    return [];
  }
}
export function saveGoStops(rows: GoStop[]) {
  try {
    localStorage.setItem(STOP_KEY, JSON.stringify(rows));
  } catch {
    /* private mode */
  }
}
