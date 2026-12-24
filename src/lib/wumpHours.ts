/**
 * OpenStreetMap `opening_hours` → a human open/closed status (v1.73.0).
 *
 * Covers the shapes real POI data actually uses: "24/7", day ranges and
 * lists ("Mo-Fr", "Mo,We,Fr"), multiple ranges per day, overnight ranges
 * ("18:00-02:00") and "off" days. Anything fancier (month/season rules,
 * week numbers, sunrise/sunset offsets) returns null and the UI falls back
 * to showing the raw string — never a guessed status.
 */

export type OpenStatus = { open: boolean; label: string };

const DAY_IDX: Record<string, number> = { su: 0, mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6 };
const DAY_NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Rule = { days: Set<number> | null; ranges: [number, number][]; off: boolean };

function parseDays(spec: string): Set<number> | null | "bail" {
  const days = new Set<number>();
  for (const part of spec.split(",")) {
    const p = part.trim().toLowerCase();
    if (!p) continue;
    const range = p.match(/^([a-z]{2})-([a-z]{2})$/);
    if (range) {
      const a = DAY_IDX[range[1]];
      const b = DAY_IDX[range[2]];
      if (a == null || b == null) return "bail";
      let d = a;
      for (let i = 0; i < 7; i++) {
        days.add(d);
        if (d === b) break;
        d = (d + 1) % 7;
      }
      continue;
    }
    const single = DAY_IDX[p];
    if (single == null) return "bail";
    days.add(single);
  }
  return days.size ? days : null;
}

function parseRule(raw: string): Rule | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(s) || /\bweek\b|\/|sunrise|sunset/i.test(s)) return null;
  const offMatch = s.match(/^([a-z,\-\s]*?)\s*(off|closed)$/i);
  if (offMatch) {
    const days = offMatch[1].trim() ? parseDays(offMatch[1]) : null;
    if (days === "bail") return null;
    return { days, ranges: [], off: true };
  }
  // Split a leading day selector from the time ranges.
  let daySpec = "";
  let timeSpec = s;
  const lead = s.match(/^((?:[a-z]{2}(?:-[a-z]{2})?)(?:\s*,\s*[a-z]{2}(?:-[a-z]{2})?)*)\s+(.+)$/i);
  if (lead && !/^\d/.test(lead[1])) {
    daySpec = lead[1];
    timeSpec = lead[2];
  }
  const days = daySpec ? parseDays(daySpec) : null;
  if (days === "bail") return null;
  const ranges: [number, number][] = [];
  for (const part of timeSpec.split(",")) {
    const m = part.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const start = Number(m[1]) * 60 + Number(m[2]);
    let end = Number(m[3]) * 60 + Number(m[4]);
    if (Number(m[1]) > 24 || Number(m[3]) > 24 || start > 24 * 60 || end > 24 * 60) return null;
    if (end <= start) end += 24 * 60; // overnight: 18:00-02:00
    ranges.push([start, end]);
  }
  if (!ranges.length) return null;
  return { days, ranges, off: false };
}

const fmt = (mins: number) => {
  const m = ((mins % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Status for an OSM opening_hours string at `now`, or null when unparseable. */
export function openStatus(raw: string | null | undefined, now = new Date()): OpenStatus | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  if (/^24\/7$/.test(s)) return { open: true, label: "Open 24/7" };
  const rules: Rule[] = [];
  for (const part of s.split(";")) {
    const rule = parseRule(part);
    if (!rule) return null;
    rules.push(rule);
  }
  if (!rules.length) return null;

  const intervalsFor = (dayIdx: number): [number, number][] => {
    if (rules.some((r) => r.off && (r.days === null || r.days.has(dayIdx)))) return [];
    const out: [number, number][] = [];
    for (const r of rules) {
      if (r.off) continue;
      if (r.days === null || r.days.has(dayIdx)) out.push(...r.ranges);
    }
    return out;
  };

  const today = now.getDay();
  const mins = now.getHours() * 60 + now.getMinutes();
  // Today, plus yesterday's overnight spill.
  for (const [start, end] of intervalsFor(today)) {
    if (mins >= start && mins < end) {
      if (start === 0 && end >= 1440) return { open: true, label: "Open 24 hours" };
      return { open: true, label: `Open now · closes ${fmt(end)}` };
    }
  }
  for (const [start, end] of intervalsFor((today + 6) % 7)) {
    if (end > 1440 && mins < end - 1440) return { open: true, label: `Open now · closes ${fmt(end)}` };
  }
  // Next opening: later today, then the coming week.
  for (let ahead = 0; ahead < 7; ahead++) {
    const dayIdx = (today + ahead) % 7;
    const starts = intervalsFor(dayIdx)
      .map(([start]) => start)
      .filter((start) => ahead > 0 || start > mins)
      .sort((a, b) => a - b);
    if (!starts.length) continue;
    const at = fmt(starts[0]);
    if (ahead === 0) return { open: false, label: `Closed · opens ${at}` };
    if (ahead === 1) return { open: false, label: `Closed · opens ${at} tomorrow` };
    return { open: false, label: `Closed · opens ${DAY_NAME[dayIdx]} ${at}` };
  }
  return { open: false, label: "Closed" };
}
