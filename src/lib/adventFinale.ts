/**
 * Advent Finale (slate 2026-12-23) — the Christmas Eve / Christmas Day
 * crescendo of the advent calendar: on Dec 24–25 (local time) the finale
 * unlocks — the two big doors get their golden treatment, a finale keepsake
 * card summarises the season, and from Dec 23 a teaser counts down to it.
 * Pure date maths over the existing christmasGifts season model.
 */
import { GIFT_SEASON_YEAR } from "./christmasGifts.ts";

export const FINALE_DAYS = [24, 25] as const;

/** Local start of Dec 24 in the season year. */
export function finaleStart(year: number = GIFT_SEASON_YEAR): Date {
  return new Date(year, 11, 24, 0, 0, 0, 0);
}

/** Local end of Dec 25 (start of Dec 26). */
export function finaleEnd(year: number = GIFT_SEASON_YEAR): Date {
  return new Date(year, 11, 26, 0, 0, 0, 0);
}

export type FinaleState = "before" | "live" | "after";

export function finaleState(now: Date = new Date(), year: number = GIFT_SEASON_YEAR): FinaleState {
  if (now.getFullYear() !== year || now.getMonth() !== 11) return now > finaleEnd(year) ? "after" : "before";
  if (now < finaleStart(year)) return "before";
  if (now < finaleEnd(year)) return "live";
  return "after";
}

/** Whole hours until the finale opens (0 when live/past). */
export function hoursToFinale(now: Date = new Date(), year: number = GIFT_SEASON_YEAR): number {
  const ms = finaleStart(year).getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / 3_600_000);
}

/** The finale is teased from Dec 23 (the day this batch lands). */
export function finaleTeased(now: Date = new Date(), year: number = GIFT_SEASON_YEAR): boolean {
  return now.getFullYear() === year && now.getMonth() === 11 && now.getDate() >= 23 && finaleState(now, year) === "before";
}

export type SeasonSummary = {
  doorsOpened: number;
  premiumDays: number;
  tokens: number;
  finaleDoorsOpened: number;
  complete: boolean;
};

/** Season wrap-up shown on the finale keepsake card. */
export function seasonSummary(claims: readonly { day: number; premiumDays: number }[], tokenCount: number): SeasonSummary {
  const days = new Set(claims.map((c) => c.day));
  return {
    doorsOpened: days.size,
    premiumDays: claims.reduce((a, c) => a + (c.premiumDays || 0), 0),
    tokens: tokenCount,
    finaleDoorsOpened: FINALE_DAYS.filter((d) => days.has(d)).length,
    complete: days.size >= 31,
  };
}

export function finaleCardText(summary: SeasonSummary, name: string): string {
  return [
    `🎄 ${name ? `${name}'s ` : ""}Nexus Advent ${GIFT_SEASON_YEAR} — Finale`,
    `🚪 ${summary.doorsOpened}/31 doors opened · 💎 ${summary.premiumDays} Premium days · 🎁 ${summary.tokens} tokens collected`,
    summary.finaleDoorsOpened === 2
      ? "🌟 Both finale doors (Dec 24 + 25) opened — full finale!"
      : summary.finaleDoorsOpened === 1
        ? "🌟 One finale door opened — one more to go!"
        : "🌟 The finale doors (Dec 24 + 25) are the big ones — don't miss them!",
    summary.complete ? "👑 Every single door opened. Legendary December." : "",
  ]
    .filter(Boolean)
    .join("\n");
}
