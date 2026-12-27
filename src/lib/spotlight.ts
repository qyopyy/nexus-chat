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
