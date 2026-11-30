/** A local pause for location publishing. It does not change the account's sharing switch. */

export const SHARE_PAUSE_MS = 60 * 60 * 1000;

export function pauseUntilFrom(now: number, ms = SHARE_PAUSE_MS): number {
  return now + ms;
}

export function pauseActive(until: number | null, now: number): boolean {
  return until != null && Number.isFinite(until) && until > now;
}

export function pauseMinutesLeft(until: number | null, now: number): number | null {
  if (!pauseActive(until, now) || until == null) return null;
  return Math.max(1, Math.ceil((until - now) / 60_000));
}
