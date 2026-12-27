/**
 * Release countdown share card (nightly 2026-12-27).
 *
 * The v1.98 countdown lives on the artist's Genius profile; this is
 * the story-ready PNG model for it: a 1080×1350 card with the
 * release title, artist, and either the ticking "12d 04h" or
 * "OUT NOW". The model is pure so the canvas component only draws.
 */

import { releaseCountdownState, type GeniusReleaseCountdown } from "./genius.ts";

export const CARD_W = 1080;
export const CARD_H = 1350;

export type CountdownCardModel = {
  title: string;
  artist: string;
  big: string;
  caption: string;
  dateLine: string;
  outNow: boolean;
} | null;

/** Build the card model, or null when the countdown has expired (same rule as the profile card). */
export function countdownCardModel(rc: GeniusReleaseCountdown | null, artist: string, now = Date.now()): CountdownCardModel {
  const state = releaseCountdownState(rc, now);
  if (!rc || !state) return null;
  const d = new Date(Date.parse(rc.date));
  const dateLine = d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  if (state.kind === "outnow") {
    return { title: rc.title, artist, big: "OUT NOW", caption: "Stream it everywhere", dateLine, outNow: true };
  }
  return {
    title: rc.title,
    artist,
    big: state.label,
    caption: state.days > 0 ? "days to go" : "almost here",
    dateLine,
    outNow: false,
  };
}
