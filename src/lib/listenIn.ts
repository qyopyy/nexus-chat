/**
 * Founder listen-in (1.43.0) — pure gating logic.
 *
 * Rule: while a FOUNDER (site rank 5 — the top seat; owner is 4 and does
 * NOT qualify) is in a voice call, participants who mute themselves keep
 * sending their mic audio, flagged muted as usual. Every non-founder
 * client renders that audio silent — exactly like a normal mute. Only
 * the founder's client renders it, at the founder's normal per-user
 * volume. The founder's own mute only gates his *outgoing* audio; it
 * never switches off listen-in.
 *
 * It is never covert: the call UI shows "Founder listen-in active" to
 * everyone whenever a founder is in the call (see CallStatusChips).
 *
 * Honest transport note: calls are a WebRTC mesh, so "send while muted"
 * is a client behaviour — a muted client whose build predates 1.43.0
 * still hard-stops its track, and listen-in simply hears silence from it.
 */

/** Site rank of the founder seat (theme.ts ROLE_INFO: founder = 5). */
export const FOUNDER_RANK = 5;

export function isFounderRank(rank: number | null | undefined): boolean {
  return (rank ?? 0) >= FOUNDER_RANK;
}

/** Any founder among these ranks (remote participants, or self included by the caller). */
export function founderPresentInCall(ranks: readonly (number | null | undefined)[]): boolean {
  return ranks.some((r) => isFounderRank(r));
}

/**
 * Sender side: should this client keep its mic audio flowing while it is
 * flagged muted? Only when a founder is in the call to hear it, the user
 * is muted (that's the whole point), and they are not deafened — deafen
 * is a full step-away and always stops the mic.
 */
export function shouldKeepMutedAudioFlowing(opts: { founderPresent: boolean; selfMuted: boolean; selfDeafened: boolean }): boolean {
  return opts.founderPresent && opts.selfMuted && !opts.selfDeafened;
}

/**
 * Receiver side: the gain a viewer actually hears for one participant.
 * A muted participant is silent for everyone except a founder viewer;
 * a local (per-user) mute always wins, even for the founder.
 */
export function audibleVolume(opts: {
  viewerRank: number | null | undefined;
  participantMuted: boolean;
  localMuted: boolean;
  userVolume: number;
}): number {
  if (opts.localMuted) return 0;
  if (opts.participantMuted && !isFounderRank(opts.viewerRank)) return 0;
  return opts.userVolume;
}

/**
 * Speaking ring: a muted participant's analyser still lights up when
 * their audio flows for listen-in. Only a founder viewer should see it —
 * for everyone else a muted tile must look (and be) silent.
 */
export function remoteSpeakingVisible(opts: {
  viewerRank: number | null | undefined;
  participantMuted: boolean;
  rawSpeaking: boolean;
  viewerDeafened: boolean;
}): boolean {
  if (!opts.rawSpeaking || opts.viewerDeafened) return false;
  if (opts.participantMuted && !isFounderRank(opts.viewerRank)) return false;
  return true;
}
