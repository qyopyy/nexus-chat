/**
 * 999 Studio — song sections (nightly 2026-12-27, "arrangement view").
 *
 * A project is one long timeline of bars; sections name the blocks
 * of that timeline (Intro, Verse, Hook…) so a song reads as a song
 * instead of an endless loop, and the timeline can loop one section
 * while you work on it. Sections are presentation + loop metadata:
 * playback and export already cover the full timeline, sections just
 * label and loop parts of it.
 *
 * Pure module — no imports — unit-testable.
 */

export type DawSection = {
  id: string;
  name: string;
  /** First bar of the section (0-based). */
  startBar: number;
  /** One past the last bar of the section. */
  endBar: number;
  color: string;
};

export const SECTION_PRESETS = ["Intro", "Verse", "Pre-Chorus", "Hook", "Chorus", "Bridge", "Drop", "Outro"] as const;

export const SECTION_COLORS = ["#7c5cff", "#22c55e", "#f97316", "#0ea5e9", "#ec4899", "#eab308", "#14b8a6", "#f43f5e"] as const;

export const MAX_SECTIONS = 16;

let seq = 0;

function clampBar(v: unknown, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(512, Math.max(0, n));
}

/** Sanitise a stored sections list against the project's bar count. */
export function sanitizeSections(raw: unknown, totalBars: number): DawSection[] {
  if (!Array.isArray(raw)) return [];
  const total = Math.max(1, Math.round(totalBars) || 1);
  const out: DawSection[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 24) : "";
    if (!name) continue;
    const startBar = clampBar(r.startBar, 0);
    const endBar = clampBar(r.endBar, startBar + 1);
    if (endBar <= startBar) continue;
    out.push({
      id: typeof r.id === "string" && r.id ? r.id.slice(0, 40) : `sec-${out.length}`,
      name,
      startBar: Math.min(startBar, total - 1),
      endBar: Math.min(Math.max(endBar, startBar + 1), total),
      color: typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : SECTION_COLORS[out.length % SECTION_COLORS.length],
    });
    if (out.length >= MAX_SECTIONS) break;
  }
  return out.sort((a, b) => a.startBar - b.startBar);
}

/** A fresh section starting where the last one ends (or at bar 0). */
export function nextSection(existing: DawSection[], totalBars: number): DawSection | null {
  if (existing.length >= MAX_SECTIONS) return null;
  const start = existing.reduce((m, s) => Math.max(m, s.endBar), 0);
  if (start >= totalBars) return null;
  seq += 1;
  const idx = existing.length;
  return {
    id: `sec-${Date.now().toString(36)}-${seq}`,
    name: SECTION_PRESETS[Math.min(idx, SECTION_PRESETS.length - 1)],
    startBar: start,
    endBar: Math.min(totalBars, start + 4),
    color: SECTION_COLORS[idx % SECTION_COLORS.length],
  };
}

/** The section covering a bar, if any. */
export function sectionAtBar(sections: DawSection[], bar: number): DawSection | null {
  return sections.find((s) => bar >= s.startBar && bar < s.endBar) ?? null;
}

/** Bars → steps for a section (for the engine's loop window). */
export function sectionStepRange(s: DawSection, stepsPerBar: number): { from: number; to: number } {
  return { from: s.startBar * stepsPerBar, to: s.endBar * stepsPerBar };
}
