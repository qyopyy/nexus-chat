/**
 * Seasonal 1.52.0 pieces — Christmas Eve gift-room countdown, New Year
 * fireworks/countdown, the 2026 Nexus Wrapped card model and the
 * resolutions board streak math. Pure and testable; apps own rendering.
 */
import { dayDiff, dayKey, recordDay, type StreakState } from "./activityStreak.ts";

// ─────────────────────────────── countdowns ─────────────────────────────────

/** Christmas Eve gift opening: Dec 24, 18:00 local (when the big doors open). */
export function giftOpeningTime(year: number): Date {
  return new Date(year, 11, 24, 18, 0, 0, 0);
}

/** The gift room unlocks on Dec 24 (all day) and stays open through Dec 26. */
export function giftRoomState(now: Date): { phase: "waiting" | "eve" | "open" | "after"; opensAt: Date } {
  const y = now.getFullYear();
  const opensAt = giftOpeningTime(y);
  const eveStart = new Date(y, 11, 24, 0, 0, 0, 0);
  const close = new Date(y, 11, 27, 0, 0, 0, 0);
  if (now < eveStart) return { phase: "waiting", opensAt };
  if (now < opensAt) return { phase: "eve", opensAt };
  if (now < close) return { phase: "open", opensAt };
  return { phase: "after", opensAt: giftOpeningTime(y + 1) };
}

export function newYearTime(year: number): Date {
  return new Date(year + 1, 0, 1, 0, 0, 0, 0);
}

export type CountdownParts = { days: number; hours: number; minutes: number; seconds: number; past: boolean };

export function countdownParts(target: Date, now: Date): CountdownParts {
  const ms = target.getTime() - now.getTime();
  if (ms <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, past: true };
  const s = Math.floor(ms / 1000);
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
    past: false,
  };
}

export function countdownText(p: CountdownParts): string {
  if (p.past) return "now";
  if (p.days > 0) return `${p.days}d ${p.hours}h ${p.minutes}m`;
  if (p.hours > 0) return `${p.hours}h ${p.minutes}m ${p.seconds}s`;
  return `${p.minutes}m ${p.seconds}s`;
}

// ─────────────────────────────── fireworks ──────────────────────────────────

export type FireworkShell = { hue: number; x: number; power: number; ring: boolean };

/** Deterministic shell plan for a burst index — the canvas app animates these. */
export function fireworkShell(i: number): FireworkShell {
  const hues = [348, 24, 48, 140, 190, 262, 318];
  return {
    hue: hues[i % hues.length],
    x: 0.12 + ((i * 37) % 76) / 100,
    power: 0.62 + ((i * 29) % 30) / 100,
    ring: i % 3 === 0,
  };
}

// ──────────────────────────────── Wrapped ───────────────────────────────────

export type WrappedStats = {
  username: string;
  accountDays: number;
  messagesSent: number | null;
  gamesPlayed: number;
  topGame: string | null;
  topScore: number | null;
  giftsClaimed: number;
  streakLongest: number;
  statusesPosted: number | null;
  creationsMade: number | null;
};

export type WrappedCard = { headline: string; lines: { label: string; value: string }[]; shareText: string };

const fmt = (n: number) => n.toLocaleString("en-US");

export function buildWrapped(s: WrappedStats, year = 2026): WrappedCard {
  const lines: { label: string; value: string }[] = [];
  lines.push({ label: "Days on Nexus", value: fmt(Math.max(0, s.accountDays)) });
  if (s.messagesSent !== null) lines.push({ label: "Messages sent", value: fmt(s.messagesSent) });
  if (s.topGame) lines.push({ label: "Top game", value: s.topScore !== null ? `${s.topGame} · ${fmt(s.topScore)}` : s.topGame });
  lines.push({ label: "Games played", value: fmt(s.gamesPlayed) });
  if (s.giftsClaimed > 0) lines.push({ label: "Christmas gifts opened", value: fmt(s.giftsClaimed) });
  if (s.streakLongest > 0) lines.push({ label: "Longest activity streak", value: `${fmt(s.streakLongest)} days` });
  if (s.statusesPosted !== null) lines.push({ label: "Stories posted", value: fmt(s.statusesPosted) });
  if (s.creationsMade !== null && s.creationsMade > 0) lines.push({ label: "Creations shared", value: fmt(s.creationsMade) });

  let headline = `${year} on Nexus`;
  if (s.streakLongest >= 14) headline = "Certified Nexus regular";
  else if (s.gamesPlayed >= 25) headline = "Arcade menace";
  else if (s.messagesSent !== null && s.messagesSent >= 1000) headline = "Professional yapper";
  else if (s.giftsClaimed >= 20) headline = "Gift calendar completionist";

  const shareText = [
    `🎁 My ${year} Nexus Wrapped — ${headline}`,
    ...lines.map((l) => `${l.label}: ${l.value}`),
    "nexusproject.cc",
  ].join("\n");
  return { headline, lines, shareText };
}

// ────────────────────────────── resolutions ─────────────────────────────────

export type Resolution = {
  id: string;
  text: string;
  createdAt: number;
  checkins: string[]; // day keys
  streak: StreakState;
};

export function newResolution(id: string, text: string, now: number): Resolution {
  return { id, text: text.trim().slice(0, 140), createdAt: now, checkins: [], streak: { lastDay: null, current: 0, longest: 0 } };
}

/** Check in for a day — idempotent per day, folds the shared streak math. */
export function checkIn(r: Resolution, day: string): Resolution {
  if (r.checkins.includes(day)) return r;
  return { ...r, checkins: [...r.checkins, day].sort(), streak: recordDay(r.streak, day) };
}

export function resolutionProgress(r: Resolution, today: Date): { daysActive: number; totalDays: number; pct: number; streakNow: number } {
  const startDay = dayKey(new Date(r.createdAt));
  const todayKey = dayKey(today);
  const totalDays = Math.max(1, dayDiff(startDay, todayKey) + 1);
  const daysActive = r.checkins.filter((d) => d <= todayKey).length;
  const gap = r.streak.lastDay ? dayDiff(r.streak.lastDay, todayKey) : 99;
  return {
    daysActive,
    totalDays,
    pct: Math.min(100, Math.round((daysActive / totalDays) * 100)),
    streakNow: gap <= 1 ? r.streak.current : 0,
  };
}

export function parseResolutions(raw: string | null): Resolution[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as Resolution[];
    if (!Array.isArray(v)) return [];
    return v
      .filter((r) => r && typeof r.id === "string" && typeof r.text === "string" && Array.isArray(r.checkins))
      .slice(0, 24)
      .map((r) => ({
        id: r.id,
        text: String(r.text).slice(0, 140),
        createdAt: typeof r.createdAt === "number" ? r.createdAt : Date.now(),
        checkins: r.checkins.filter((d) => typeof d === "string").slice(-400),
        streak: {
          lastDay: typeof r.streak?.lastDay === "string" ? r.streak.lastDay : null,
          current: typeof r.streak?.current === "number" ? r.streak.current : 0,
          longest: typeof r.streak?.longest === "number" ? r.streak.longest : 0,
        },
      }));
  } catch {
    return [];
  }
}
