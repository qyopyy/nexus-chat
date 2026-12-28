/**
 * Call quality coach (nightly 2026-12-28).
 *
 * Call stats (round-trip, jitter, packet loss per peer) have been
 * sampled and shown in the call UI since the Pro-calls batch — but a
 * struggling connection just sat there looking red while the user
 * wondered why the call sounded like a robot. The coach turns the
 * samples into one clear suggestion: when a peer's loss or jitter
 * stays bad across several samples and low-bandwidth mode is off,
 * offer the one tap that fixes most of it (audio priority). It fires
 * at most once per call per peer, and never nags when things recover.
 *
 * Pure module — no imports — unit-testable. PeerStat is mirrored here
 * structurally so this file stays dependency-free; call.ts's type is
 * the same shape.
 */

export type CoachStat = { rttMs: number | null; lossPct: number; jitterMs: number | null };

/** Samples considered "bad" at or above these lines. */
export const COACH_LOSS_PCT = 8;
export const COACH_JITTER_MS = 80;
/** Consecutive bad samples before the coach speaks (samples are ~2s apart). */
export const COACH_BAD_SAMPLES = 3;

export function statIsBad(stat: CoachStat | null | undefined): boolean {
  if (!stat) return false;
  return stat.lossPct >= COACH_LOSS_PCT || (stat.jitterMs != null && stat.jitterMs >= COACH_JITTER_MS);
}

export type CoachState = {
  /** peerId → consecutive bad samples. */
  streaks: Record<string, number>;
  /** peerIds the coach already spoke for this call. */
  spokenFor: string[];
};

export function emptyCoachState(): CoachState {
  return { streaks: {}, spokenFor: [] };
}

export type CoachAdvice = { peerId: string; message: string } | null;

/**
 * Feed the latest per-peer stats; returns advice when a peer crosses
 * the threshold (and the state to keep). Advice is suppressed while
 * low-bandwidth mode is already on — the suggestion would be moot.
 */
export function coachStep(
  state: CoachState,
  stats: Record<string, CoachStat | null | undefined>,
  opts: { lowBandwidth: boolean },
): { state: CoachState; advice: CoachAdvice } {
  const streaks: Record<string, number> = { ...state.streaks };
  let advice: CoachAdvice = null;
  for (const [peerId, stat] of Object.entries(stats)) {
    if (statIsBad(stat)) {
      streaks[peerId] = (streaks[peerId] ?? 0) + 1;
    } else {
      streaks[peerId] = 0;
    }
    if (!advice && !opts.lowBandwidth && streaks[peerId] >= COACH_BAD_SAMPLES && !state.spokenFor.includes(peerId)) {
      advice = {
        peerId,
        message: "This connection is struggling — packet loss is high. Low-bandwidth mode prioritises audio and usually clears it up.",
      };
    }
  }
  const spokenFor = advice ? [...state.spokenFor, advice.peerId] : state.spokenFor;
  return { state: { streaks, spokenFor }, advice };
}
