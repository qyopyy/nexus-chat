/**
 * What's New launch card (nightly 2026-12-28).
 *
 * While the iOS app is in App Store review, the What's New sheet
 * carries one extra card under the highlights: the honest launch
 * state ("in review with Apple") plus the working way in today — the
 * TestFlight public beta. It belongs to the Nexus app only (the sheet
 * is shared with the satellite apps), it's dismissed independently of
 * the sheet itself, and when the launch state changes the copy is a
 * one-line edit here.
 *
 * Pure module — no imports — unit-testable.
 */

export type LaunchCard = {
  id: string;
  title: string;
  body: string;
  cta: string;
  href: string;
};

export const LAUNCH_CARD_KEY = "nexus.launchCard.seen.v1";

/** The public TestFlight invite — the same link the beta page shares. */
export const TESTFLIGHT_PUBLIC_URL = "https://testflight.apple.com/join/aTb5rcYg";

export function launchCardFor(release: { app: string; version: string }): LaunchCard | null {
  if (release.app !== "Nexus") return null;
  return {
    id: `ios-launch-${release.version}`,
    title: "Nexus is launching on iPhone 🚀",
    body: "The iOS app is in review with Apple right now, set to release automatically when it's approved. Can't wait? The TestFlight public beta is open today — same app, early seat.",
    cta: "Get the iPhone beta",
    href: TESTFLIGHT_PUBLIC_URL,
  };
}

/** Dismissal is per card id: a new launch moment earns a fresh card. */
export function launchCardDismissed(seenRaw: unknown, card: LaunchCard | null): boolean {
  if (!card) return true;
  return seenRaw === card.id;
}
