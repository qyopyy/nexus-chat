// When to nudge you about your pet. Pure: works out the times; scheduling lives in petNotify.ts.
import { HOUR, type PetState } from "./petCore";

export type Reminder = { id: number; at: number; title: string; body: string };

const RATE = { hunger: 4.5, happy: 3 }; // keep in step with petCore.RATE (awake)
const LEVEL = 30; // nudge when a need falls to this

/** True when `ms` falls inside the quiet window (which may wrap midnight, e.g. 22 → 8). */
export function inQuiet(ms: number, from: number, to: number): boolean {
  const h = new Date(ms).getHours();
  if (from === to) return false;
  return from < to ? h >= from && h < to : h >= from || h < to;
}
/** Pushes a time out of quiet hours to the moment they end. */
export function afterQuiet(ms: number, from: number, to: number): number {
  let t = ms;
  for (let i = 0; i < 48 && inQuiet(t, from, to); i++) {
    const d = new Date(t);
    d.setMinutes(0, 0, 0);
    t = d.getTime() + HOUR;
  }
  return t;
}

/** The reminders to schedule from now. At most one per kind, always in the future, never in quiet hours. */
export function nextReminders(s: PetState, now: number): Reminder[] {
  const r = s.remind;
  if (!r.on) return [];
  const out: Reminder[] = [];
  const base = Math.max(now, s.last);
  const hoursTo = (value: number, rate: number) => Math.max(0, (value - LEVEL) / rate);
  const add = (id: number, hours: number, title: string, body: string) => {
    let at = base + Math.max(hours, 0.1) * HOUR;
    at = afterQuiet(Math.max(at, now + 60_000), r.quiet.from, r.quiet.to);
    out.push({ id, at, title, body });
  };
  if (r.feed) add(9101, hoursTo(s.needs.hunger, RATE.hunger), `${s.name} is hungry 🍖`, `${s.name}'s tummy is rumbling. Time for a meal?`);
  if (r.pet) add(9102, hoursTo(s.needs.happy, RATE.happy), `${s.name} misses you 💛`, `A little cuddle and a game would make ${s.name}'s day.`);
  // a gentle "come back tomorrow" for the streak, only if they looked after the pet today
  if (r.on && s.streak.count >= 2) {
    const d = new Date(now);
    d.setHours(19, 0, 0, 0);
    let at = d.getTime();
    if (at <= now) at += 24 * HOUR;
    if (inQuiet(at, r.quiet.from, r.quiet.to)) at = afterQuiet(at, r.quiet.from, r.quiet.to);
    out.push({ id: 9103, at, title: `Keep your ${s.streak.count}-day streak 🔥`, body: `Say hi to ${s.name} today to keep the streak going.` });
  }
  return out.sort((a, b) => a.at - b.at);
}
