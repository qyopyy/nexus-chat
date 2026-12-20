/** "This week on Wump" — a small local recap built from stamped days, distance, and places. */

import { dayKey, isDayKey, streakStats } from "./wumpStreak.ts";

export type WeekRecap = {
  /** Human label like "Dec 15 – 21". */
  label: string;
  /** YYYY-MM-DD of the Monday that starts this week. */
  weekStart: string;
  activeDays: number;
  distanceM: number;
  places: number;
  longestStreak: number;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function mondayOf(d: Date): Date {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

function labelFor(start: Date, end: Date): string {
  const a = `${MONTHS[start.getMonth()]} ${start.getDate()}`;
  const b = `${MONTHS[end.getMonth()]} ${end.getDate()}`;
  return start.getMonth() === end.getMonth() ? `${MONTHS[start.getMonth()]} ${start.getDate()} – ${end.getDate()}` : `${a} – ${b}`;
}

/** Build the recap for the Monday-start week that contains `now`. */
export function buildWeekRecap(
  days: string[],
  opts: { distanceM?: number; places?: number; now?: Date } = {},
): WeekRecap {
  const now = opts.now ?? new Date();
  const start = mondayOf(now);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const weekStart = dayKey(start);
  const weekEnd = dayKey(end);
  const activeDays = days.filter((d) => isDayKey(d) && d >= weekStart && d <= weekEnd).length;
  return {
    label: labelFor(start, end),
    weekStart,
    activeDays,
    distanceM: Math.max(0, Number(opts.distanceM) || 0),
    places: Math.max(0, Math.round(Number(opts.places) || 0)),
    longestStreak: streakStats(days, dayKey(now)).longest,
  };
}

export function recapCopy(r: WeekRecap): string {
  const parts: string[] = [];
  parts.push(r.activeDays === 1 ? "1 active day" : `${r.activeDays} active days`);
  if (r.distanceM > 0) parts.push(r.distanceM >= 1000 ? `${(r.distanceM / 1000).toFixed(1)} km walked` : `${Math.round(r.distanceM)} m walked`);
  if (r.places > 0) parts.push(r.places === 1 ? "1 place" : `${r.places} places`);
  return parts.join(" · ");
}
