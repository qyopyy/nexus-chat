/**
 * Push permission primer (nightly 2026-12-27).
 *
 * The iOS / browser notification prompt can only be asked once — if
 * it fires cold on first launch and gets denied, it's gone. So the
 * first ask is a primer sheet that explains what notifications are
 * for, with the real system prompt behind its "Turn on" button. The
 * small PushPrompt card stays as the quiet second chance afterwards.
 *
 * Pure decision logic — no imports — unit-testable.
 */

export type PushPrimerInput = {
  /** Notification permission state, or the push hook's state string. */
  permission: string;
  /** The primer sheet was already shown (and answered) on this device. */
  primerSeen: boolean;
  /** The app has an authenticated session (never prime on the auth screen). */
  signedIn: boolean;
  /** App-level "reduce interruptions" style opt-outs that should win. */
  notificationsMuted: boolean;
};

/**
 * Show the one-time primer only when the system prompt is still
 * available ("default"), the user is signed in, hasn't seen the
 * primer, and hasn't muted notifications.
 */
export function shouldShowPushPrimer(i: PushPrimerInput): boolean {
  if (!i.signedIn || i.primerSeen || i.notificationsMuted) return false;
  return i.permission === "default";
}

export const PUSH_PRIMER_KEY = "nexus.pushPrimer.v1";

export type PrimerChoice = "enabled" | "later" | "unavailable";

/** Parse the stored primer record; anything odd counts as "not seen". */
export function parsePrimerSeen(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const p = JSON.parse(raw) as { seen?: unknown };
    return p?.seen === true;
  } catch {
    return false;
  }
}

export function primerRecord(choice: PrimerChoice, now = Date.now()): string {
  return JSON.stringify({ seen: true, choice, at: now });
}
