/**
 * The New Year season (Nexus 1.107.0). Christmas is packed away. From Boxing
 * Day to the second of January Nexus counts down to midnight on New Year's
 * Eve in the user's own time zone, strikes it with fireworks, and says so for
 * two days. After that the season ends by itself: nothing here needs to be
 * switched off by hand.
 *
 * Pure: every function takes the time as an argument.
 */
export const NEWYEAR_SEASON = "newyear-2027";
export const NEWYEAR_THEME_ID = "newyear";

/** The pill counts seconds for the last minute, the big numerals show for the last ten, and the sky is lit for ten minutes after. */
export const FINAL_SECONDS = 60;
export const BIG_SECONDS = 10;
export const MIDNIGHT_SHOW_MS = 10 * 60 * 1000;

/** The season runs from 26 December to 2 January, both included, by the user's own calendar. */
export function newYearSeasonOn(now: Date = new Date()): boolean {
  const m = now.getMonth();
  const d = now.getDate();
  return (m === 11 && d >= 26) || (m === 0 && d <= 2);
}

export type NewYearPhase = "off" | "counting" | "final" | "midnight" | "newyear";

export interface NewYearState {
  phase: NewYearPhase;
  /** the year being rung in, or just rung in */
  year: number;
  /** milliseconds to midnight; 0 once it has struck */
  msLeft: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** what the countdown pill says */
  label: string;
}

const two = (n: number) => String(n).padStart(2, "0");

/** Where the countdown stands at `now`. */
export function newYearState(now: Date = new Date()): NewYearState {
  if (!newYearSeasonOn(now)) return { phase: "off", year: now.getFullYear() + 1, msLeft: 0, days: 0, hours: 0, minutes: 0, seconds: 0, label: "" };
  if (now.getMonth() === 0) {
    const year = now.getFullYear();
    const since = now.getTime() - new Date(year, 0, 1).getTime();
    return { phase: since < MIDNIGHT_SHOW_MS ? "midnight" : "newyear", year, msLeft: 0, days: 0, hours: 0, minutes: 0, seconds: 0, label: `Happy New Year ${year}! 🎆` };
  }
  const year = now.getFullYear() + 1;
  const msLeft = Math.max(0, new Date(year, 0, 1).getTime() - now.getTime());
  // whole seconds still to go, counted the way a clock on the wall counts down: 10 shows until 9 is due
  const total = Math.ceil(msLeft / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const final = total <= FINAL_SECONDS;
  const label = final
    ? `${total} s to ${year}! 🎆`
    : days >= 1
      ? `${days}d ${hours}h until ${year} 🎆`
      : hours >= 1
        ? `${hours}h ${two(minutes)}m until ${year} 🎆`
        : `${two(minutes)}:${two(seconds)} until ${year} 🎆`;
  return { phase: final ? "final" : "counting", year, msLeft, days, hours, minutes, seconds: final ? total : seconds, label };
}

/** How long the pill may sleep before its words change: a second inside the last hour, otherwise to the next minute. */
export function newYearTickMs(state: NewYearState, now: Date = new Date()): number {
  if (state.phase === "off" || state.phase === "newyear") return 60_000;
  if (state.phase === "final" || state.phase === "midnight" || state.msLeft < 3_600_000) return 1000 - (now.getTime() % 1000) || 1000;
  return 60_000 - (now.getTime() % 60_000) || 60_000;
}

// ---------------------------------------------------------------------------
// Fireworks: the numbers, apart from the drawing.

/** One shell: where along the sky it goes up (0..1), how high it bursts (0..1 from the top), its colour, how many sparks, when it is lit, and whether it bursts as a ring. */
export interface Shell {
  x: number;
  peak: number;
  hue: number;
  sparks: number;
  delay: number;
  ring: boolean;
}

/** Gold first: the New Year palette. */
export const FIREWORK_HUES = [45, 38, 48, 12, 200, 280, 330, 160] as const;

function seeded(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A volley of `count` shells: spread across the sky so that no two go up on
 * the same spot, lit one after another over `overMs`, bursting in the upper
 * half. The same seed gives the same volley.
 */
export function fireworkVolley(seed: number, count: number, overMs = 1800): Shell[] {
  const rnd = seeded(seed);
  const n = Math.max(0, Math.min(24, Math.floor(count)));
  const slots = Array.from({ length: n }, (_, i) => i).sort(() => rnd() - 0.5);
  return slots.map((slot, i) => ({
    x: 0.08 + ((slot + 0.2 + rnd() * 0.6) / Math.max(1, n)) * 0.84,
    peak: 0.12 + rnd() * 0.3,
    hue: FIREWORK_HUES[Math.floor(rnd() * FIREWORK_HUES.length)],
    sparks: 44 + Math.floor(rnd() * 40),
    delay: n <= 1 ? 0 : (i / (n - 1)) * overMs * (0.75 + rnd() * 0.25),
    ring: rnd() < 0.3,
  }));
}

/** How many shells a volley holds on a screen this wide, and how many when the device is asked to go easy. */
export function shellsFor(width: number, lite = false): number {
  const n = Math.round(Math.max(320, Math.min(1920, width)) / 190);
  return Math.max(3, Math.min(lite ? 4 : 10, n));
}

/** What a tap on the countdown sounds like: a rocket's whistle going up, the thump of the shell, then crackle dying away. Times are in seconds from the tap; pitches in hertz. */
export interface FireworkSound {
  whistle: { from: number; to: number; dur: number };
  pop: { at: number; from: number; to: number; dur: number };
  crackles: { at: number; gain: number }[];
}

/** One firework's sound, a little different for every seed: the same shape, never the same pitch twice running. */
export function fireworkSound(seed = 1): FireworkSound {
  let s = seed >>> 0 || 1;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const whistle = { from: 620 + rnd() * 160, to: 1750 + rnd() * 400, dur: 0.34 };
  const pop = { at: whistle.dur, from: 170, to: 48, dur: 0.22 };
  const crackles: { at: number; gain: number }[] = [];
  for (let i = 0; i < 14; i++) crackles.push({ at: pop.at + 0.05 + i * 0.045 + rnd() * 0.03, gain: (1 - i / 14) * (0.35 + rnd() * 0.25) });
  return { whistle, pop, crackles };
}
