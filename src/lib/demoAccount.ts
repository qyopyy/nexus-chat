/**
 * Demo / reviewer account safety (nightly 2026-12-27).
 *
 * The App Store review demo account must never see founder or admin
 * surfaces: a reviewer poking at a Founder tab or a ping tester makes
 * the app look like it ships with moderation backdoors, and anyone who
 * gets the (deliberately shared) demo credentials could wander into
 * staff UI. The account is a normal member account, so this is purely
 * presentational: staff RPCs keep their own rank checks server-side.
 *
 * Pure module — no imports — so it is unit-testable and safe to use
 * from any layer.
 */

/** Accounts treated as demo/reviewer accounts, lower-cased. */
export const DEMO_EMAILS: readonly string[] = ["test2@example.com"];

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

/** True when the signed-in account is the shared demo/reviewer account. */
export function isDemoEmail(raw: unknown): boolean {
  const e = normalizeEmail(raw);
  return e !== "" && DEMO_EMAILS.includes(e);
}

/**
 * Staff-only surfaces (Admin panel, Founder tab, ping tester, staff
 * widgets) are hidden for the demo account even if a profile flag
 * would otherwise show them.
 */
export function staffSurfacesHidden(email: unknown): boolean {
  return isDemoEmail(email);
}
