/**
 * The single publish gate for Wump.
 *
 * Root cause this fixes: features used to read *different* sources for "am I
 * sharing?" — `bump_nearby` (server) raises 'publish your location first'
 * whenever the caller has NO row in `bump_presence`, and that row is deleted
 * by `bump_expire_stale` once its 20-minute `expires_at` passes, so publishing
 * once never persisted. Meanwhile BumpHub only ever filled myLat/myLng from
 * that server row (or a successful publish), never from a plain device
 * geolocation fix, so device-only features (directions, walk times) demanded
 * Live too, and `bumpNearby` toasted the raw server error on every refresh —
 * the "publish your location first" loop, including during quiet hours and
 * ghost mode, which deliberately delete the row.
 *
 * Every gating spot now derives ONE access value from the same inputs the
 * publish path writes: the server pin (bump_my_presence updated_at /
 * expires_at, mirrored into a persisted flag by bumpPublish) plus the device
 * fix and the privacy/quiet state.
 */

export type WumpPermission = "granted" | "denied" | "prompt" | "unknown";

export type WumpGateLevel = "full" | "device-only" | "needs-publish" | "blocked";

export type WumpGateReason =
  | "live"
  | "published"
  | "device-fix"
  | "not-published"
  | "pin-expired"
  | "no-fix"
  | "permission-denied"
  | "quiet-hours"
  | "sharing-off";

export type WumpGateInput = {
  /** A device geolocation fix exists on this device (no publish implied). */
  hasDeviceFix: boolean;
  permission: WumpPermission;
  /** When my pin was last published/heartbeated (ms epoch), from the server row or the persisted flag. */
  publishedPinAt: number | null;
  /** Server pin expiry (ms epoch). Defaults to publishedPinAt + WUMP_PIN_FRESH_MS. */
  pinExpiresAt?: number | null;
  liveOn: boolean;
  quietHours: boolean;
  /** Sharing is allowed to be visible to others: privacy share switch on and not ghost mode. */
  audienceOk: boolean;
  now?: number;
};

export type WumpAccess = { level: WumpGateLevel; reason: WumpGateReason };

/** bump_publish sets expires_at = now() + 20 minutes; a pin older than that is gone server-side. */
export const WUMP_PIN_FRESH_MS = 20 * 60_000;

export function wumpAccess(input: WumpGateInput): WumpAccess {
  const now = input.now ?? Date.now();
  if (input.permission === "denied") return { level: "blocked", reason: "permission-denied" };
  // Quiet hours deliberately hide the pin — never report that as "unpublished".
  if (input.quietHours) return { level: "blocked", reason: "quiet-hours" };

  const expiresAt =
    input.pinExpiresAt ?? (input.publishedPinAt != null ? input.publishedPinAt + WUMP_PIN_FRESH_MS : null);
  const publishedFresh = input.publishedPinAt != null && (expiresAt == null || expiresAt > now);
  const publishedStale = input.publishedPinAt != null && !publishedFresh;

  if (!input.audienceOk) {
    // Sharing switched off / ghost: my own device features still work, but
    // nothing may treat me as visible to others — even if a stale pin lingers.
    return input.hasDeviceFix
      ? { level: "device-only", reason: "sharing-off" }
      : { level: "blocked", reason: "sharing-off" };
  }
  if (publishedFresh) return { level: "full", reason: input.liveOn ? "live" : "published" };
  if (input.hasDeviceFix) {
    return { level: "device-only", reason: publishedStale ? "pin-expired" : "device-fix" };
  }
  if (publishedStale) return { level: "needs-publish", reason: "pin-expired" };
  return { level: "needs-publish", reason: input.permission === "granted" ? "not-published" : "no-fix" };
}

/** "device" features only need MY position; "social" features show me to others and need a live pin. */
export type WumpFeatureKind = "device" | "social";

export function wumpGateAllows(kind: WumpFeatureKind, access: WumpAccess): boolean {
  if (kind === "device") return access.level === "full" || access.level === "device-only";
  return access.level === "full";
}

/** The server error raised by bump_nearby when the caller has no presence row. */
export function isPublishGateError(message: string | null | undefined): boolean {
  return /publish your location first/i.test(message ?? "");
}

// ---- persisted published flag (written by bumpPublish, cleared by bumpClear) ----

const PUBLISHED_KEY = "wump.gate.published.v1";

export type PublishedPin = { at: number; expiresAt: number };

export function rememberPublishedPin(at: number = Date.now(), expiresAt?: number | null): void {
  try {
    const pin: PublishedPin = { at, expiresAt: expiresAt ?? at + WUMP_PIN_FRESH_MS };
    localStorage.setItem(PUBLISHED_KEY, JSON.stringify(pin));
  } catch {
    /* private mode */
  }
}

export function loadPublishedPin(): PublishedPin | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PUBLISHED_KEY) ?? "null") as Partial<PublishedPin> | null;
    if (!raw || !Number.isFinite(Number(raw.at))) return null;
    const at = Number(raw.at);
    return { at, expiresAt: Number.isFinite(Number(raw.expiresAt)) ? Number(raw.expiresAt) : at + WUMP_PIN_FRESH_MS };
  } catch {
    return null;
  }
}

export function forgetPublishedPin(): void {
  try {
    localStorage.removeItem(PUBLISHED_KEY);
  } catch {
    /* private mode */
  }
}

// ---- once-per-session gate prompts ----------------------------------------

const DISMISS_KEY = "wump.gate.dismissed.v1";
const memoryDismissed = new Set<string>();

function sessionDismissed(): Set<string> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(DISMISS_KEY) ?? "[]") as unknown;
    if (Array.isArray(raw)) return new Set(raw.filter((x): x is string => typeof x === "string"));
  } catch {
    /* fall through to the in-memory set */
  }
  return memoryDismissed;
}

/** True the first time per session a feature wants to show its publish prompt. */
export function shouldShowGatePrompt(feature: string): boolean {
  return !sessionDismissed().has(feature);
}

export function dismissGatePrompt(feature: string): void {
  memoryDismissed.add(feature);
  try {
    const set = sessionDismissed();
    set.add(feature);
    sessionStorage.setItem(DISMISS_KEY, JSON.stringify([...set]));
  } catch {
    /* in-memory set already updated */
  }
}

/** Test hook: forget every session dismissal. */
export function resetGatePrompts(): void {
  memoryDismissed.clear();
  try {
    sessionStorage.removeItem(DISMISS_KEY);
  } catch {
    /* ignore */
  }
}
