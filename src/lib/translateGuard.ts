/**
 * Translate failure guard (nightly 2026-12-28) — a circuit breaker for the
 * AI translation endpoints (/api/translate, used by the UI dictionary and
 * the extra-phrase flusher).
 *
 * Why: while ANTHROPIC_API_KEY is unset on the server, every translate
 * request answers 503 — and the UI used to re-ask constantly. Untranslated
 * strings are re-noted on every render, and picking a language re-fetched
 * the whole dictionary, so one missing key turned into hundreds of 503s
 * and a pile of 429s (Dec 27: 145× 503, zero successful translate calls).
 *
 * The guard remembers failures on this device: after
 * TRANSLATE_FAIL_THRESHOLD consecutive failures, all translate fetches
 * pause for a cooldown that grows with each failed round (5 min, then
 * 15, then 30, capped). Any success clears the slate. A manual retry
 * (the "Retry" button in the language picker) clears it too — the user
 * asking is always allowed to spend one request finding out.
 *
 * Pure state machine + a tiny localStorage adapter; unit-testable.
 */

export type TranslateGuardState = {
  /** Consecutive failed rounds since the last success / manual retry. */
  failures: number;
  /** Epoch ms until which fetches are paused (0 = not paused). */
  downUntil: number;
};

/** Failures in a row before the breaker opens. */
export const TRANSLATE_FAIL_THRESHOLD = 2;

/** Cooldown ladder (ms): grows per failed round, capped at the last step. */
export const TRANSLATE_COOLDOWNS_MS: readonly number[] = [5 * 60_000, 15 * 60_000, 30 * 60_000];

export const TRANSLATE_GUARD_KEY = "nexus.translateGuard.v1";

export function emptyGuardState(): TranslateGuardState {
  return { failures: 0, downUntil: 0 };
}

/** Parse a stored state; anything malformed is a fresh state. */
export function parseGuardState(raw: unknown): TranslateGuardState {
  if (!raw || typeof raw !== "object") return emptyGuardState();
  const o = raw as { failures?: unknown; downUntil?: unknown };
  const failures = typeof o.failures === "number" && Number.isFinite(o.failures) && o.failures > 0 ? Math.floor(o.failures) : 0;
  const downUntil = typeof o.downUntil === "number" && Number.isFinite(o.downUntil) && o.downUntil > 0 ? o.downUntil : 0;
  return { failures, downUntil };
}

/** True while the breaker is open: callers must not fetch translations. */
export function translateDown(state: TranslateGuardState, now = Date.now()): boolean {
  return state.downUntil > now;
}

/** Cooldown for the round that just failed (failures is the new count). */
export function cooldownFor(failures: number): number {
  const idx = Math.min(Math.max(failures - TRANSLATE_FAIL_THRESHOLD, 0), TRANSLATE_COOLDOWNS_MS.length - 1);
  return TRANSLATE_COOLDOWNS_MS[idx];
}

/** Record a failed round: bumps the counter and, at the threshold, opens the breaker. */
export function guardFailure(state: TranslateGuardState, now = Date.now()): TranslateGuardState {
  const failures = state.failures + 1;
  if (failures >= TRANSLATE_FAIL_THRESHOLD) {
    return { failures, downUntil: now + cooldownFor(failures) };
  }
  return { failures, downUntil: 0 };
}

/** Record a success: the upstream answered, so the slate is clean. */
export function guardSuccess(_state: TranslateGuardState): TranslateGuardState {
  return emptyGuardState();
}

/** Manual retry: forget the failures and let exactly the retry happen. */
export function guardRetry(_state: TranslateGuardState): TranslateGuardState {
  return emptyGuardState();
}

/** Human line for the language picker while the breaker is open. */
export function translateDownMessage(state: TranslateGuardState, now = Date.now()): string | null {
  if (!translateDown(state, now)) return null;
  const mins = Math.max(1, Math.ceil((state.downUntil - now) / 60_000));
  return `Translation is unavailable right now — showing English. It will retry by itself in about ${mins} min, or tap Retry to try now.`;
}

/* ── Device storage adapter (browser only; no-ops elsewhere) ────────── */

export function loadGuardState(): TranslateGuardState {
  try {
    const raw = localStorage.getItem(TRANSLATE_GUARD_KEY);
    return parseGuardState(raw ? (JSON.parse(raw) as unknown) : null);
  } catch {
    return emptyGuardState();
  }
}

export function saveGuardState(state: TranslateGuardState): void {
  try {
    localStorage.setItem(TRANSLATE_GUARD_KEY, JSON.stringify(state));
  } catch {
    /* private mode: the in-memory callers still benefit this session */
  }
}

/** Convenience: record a failure against the stored state. */
export function noteTranslateFailure(now = Date.now()): TranslateGuardState {
  const next = guardFailure(loadGuardState(), now);
  saveGuardState(next);
  return next;
}

/** Convenience: record a success against the stored state. */
export function noteTranslateSuccess(): void {
  saveGuardState(emptyGuardState());
}
