/**
 * Release spotlight (nightly 2026-12-27).
 *
 * One curated card that features the newest release from the Nexus
 * circle on Home and in the Genius section of search: play it on
 * Spotify, or jump to its synced lyrics in Genius search. The card is
 * time-boxed to the release window and dismissible per release, so it
 * never turns into permanent furniture.
 *
 * Pure module — no imports — unit-testable.
 */

export type SpotlightRelease = {
  id: string;
  title: string;
  artists: string;
  album: string;
  /** ISO date (YYYY-MM-DD) the release dropped. */
  releasedOn: string;
  spotifyUrl: string;
  /** Query the "Synced lyrics" button runs in Genius search. */
  geniusQuery: string;
  explicit: boolean;
};

export const SPOTLIGHT_RELEASE: SpotlightRelease = {
  id: "grinch-2026-12-25",
  title: "GRINCH",
  artists: "kicsiden, Martin & mxteen",
  album: "psychoman",
  releasedOn: "2026-12-25",
  spotifyUrl: "https://open.spotify.com/track/52BYD6vBY8G8TbY5ndzmFE",
  geniusQuery: "GRINCH",
  explicit: true,
};

/** How long after release day the spotlight stays up (days, inclusive). */
export const SPOTLIGHT_WINDOW_DAYS = 14;

const DISMISS_KEY = "nexus.spotlight.dismissed.v1";

export function spotlightDismissKey(): string {
  return DISMISS_KEY;
}

/** Whole days from the release date to `now` (UTC calendar days). */
export function daysSinceRelease(release: SpotlightRelease, now = Date.now()): number {
  const start = Date.parse(`${release.releasedOn}T00:00:00Z`);
  if (!Number.isFinite(start)) return Number.POSITIVE_INFINITY;
  const day = 86_400_000;
  return Math.floor((now - start) / day);
}

/**
 * Show the card only inside the release window and only when this
 * release hasn't been dismissed on the device.
 */
export function spotlightVisible(release: SpotlightRelease, dismissedId: string | null | undefined, now = Date.now()): boolean {
  if (dismissedId === release.id) return false;
  const d = daysSinceRelease(release, now);
  return d >= 0 && d <= SPOTLIGHT_WINDOW_DAYS;
}

/** The one-line credit shown under the title. */
export function spotlightCredit(release: SpotlightRelease): string {
  return `${release.artists} · from “${release.album}”`;
}

/* ── Week-2 rotation (nightly 2026-12-28) ─────────────────────────────
 * A 14-day spotlight with one frozen message goes stale by day 8.
 * The copy now rotates: week 1 is the launch push, week 2 leans on
 * the karaoke clip and asks for a share instead of a first listen.
 * Art treatment follows the same split (the card tints its accent).
 */

export type SpotlightVariant = {
  week: 1 | 2;
  kicker: string;
  line: string;
  /** Accent the card tints with this week (hex). */
  accent: string;
  /** Show the "make a karaoke clip" prompt after playing (week 2). */
  clipPrompt: boolean;
};

export function spotlightVariant(release: SpotlightRelease, now = Date.now()): SpotlightVariant {
  const d = daysSinceRelease(release, now);
  if (d >= 7) {
    return {
      week: 2,
      kicker: "Spotlight · Week 2",
      line: "Still spinning — clip your favourite 15 seconds with the karaoke share clip and send it on.",
      accent: "#f472b6",
      clipPrompt: true,
    };
  }
  return {
    week: 1,
    kicker: "New release · Spotlight",
    line: "Fresh on Nexus — send it to someone who needs to hear it.",
    accent: "#4ade80",
    clipPrompt: false,
  };
}
