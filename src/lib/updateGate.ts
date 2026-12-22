/**
 * Gentle updates (1.42.0) — pure gating logic for applying new web builds.
 *
 * Rule: a new deploy is only ever *announced* ("Update available — refresh
 * when ready"). Nothing in Nexus reloads the page on its own any more:
 * not the version poll, not the realtime release announce, not native
 * shells, and never while the user is busy — in a voice/video call,
 * screen sharing, recording, uploading, or with unsent messages queued.
 * The update applies when the user taps Refresh on the notice (or reloads
 * the app/browser themselves).
 */

export type BusyReason = "call" | "screenshare" | "recording" | "upload" | "unsent";

/** Snapshot of everything that makes an automatic reload unacceptable. */
export type ActivitySnapshot = {
  /** call store status: idle | connecting | connected | disconnecting */
  callStatus: string;
  /** ringing counts as busy too — a reload would drop the incoming call UI */
  callRinging: boolean;
  screenSharing: boolean;
  recording: boolean;
  uploadsInFlight: number;
  unsentQueued: number;
};

export const IDLE_SNAPSHOT: ActivitySnapshot = {
  callStatus: "idle",
  callRinging: false,
  screenSharing: false,
  recording: false,
  uploadsInFlight: 0,
  unsentQueued: 0,
};

/** Which busy reasons apply to a snapshot, in display order. */
export function busyReasons(s: ActivitySnapshot): BusyReason[] {
  const out: BusyReason[] = [];
  if (s.callStatus !== "idle" || s.callRinging) out.push("call");
  if (s.screenSharing) out.push("screenshare");
  if (s.recording) out.push("recording");
  if (s.uploadsInFlight > 0) out.push("upload");
  if (s.unsentQueued > 0) out.push("unsent");
  return out;
}

export function isBusy(s: ActivitySnapshot): boolean {
  return busyReasons(s).length > 0;
}

const REASON_LABEL: Record<BusyReason, string> = {
  call: "you're in a call",
  screenshare: "you're sharing your screen",
  recording: "you're recording",
  upload: "a file is uploading",
  unsent: "you have unsent messages",
};

/** Human line for the notice, e.g. "Refresh after your call ends". */
export function busyNotice(reasons: BusyReason[]): string | null {
  if (!reasons.length) return null;
  const first = reasons[0]!;
  return `Update saved for later — ${REASON_LABEL[first]}. Refresh when ready.`;
}

export type UpdateDecision =
  | { action: "none" }
  | { action: "show-notice"; build: string }
  | { action: "defer"; build: string; reasons: BusyReason[] };

/**
 * Decide what to do when the version check learns the server build moved.
 * There is deliberately no "reload" outcome: detection only ever produces
 * a notice (idle) or a silent deferral (busy). Applying is a user action.
 */
export function decideUpdate(args: {
  currentBuild: string | null;
  serverBuild: string | null;
  activity: ActivitySnapshot;
}): UpdateDecision {
  const { currentBuild, serverBuild, activity } = args;
  if (!serverBuild || !currentBuild || serverBuild === currentBuild) return { action: "none" };
  const reasons = busyReasons(activity);
  if (reasons.length) return { action: "defer", build: serverBuild, reasons };
  return { action: "show-notice", build: serverBuild };
}

/** May a reload happen right now? Only a manual one, and only when idle. */
export function canApplyNow(activity: ActivitySnapshot): { ok: boolean; reasons: BusyReason[] } {
  const reasons = busyReasons(activity);
  return { ok: reasons.length === 0, reasons };
}

// ── live registry ────────────────────────────────────────────────────────
// Subsystems that can't be read from a store (uploads in flight, voice
// recorders outside calls) register their busy state here; liveUpdate
// merges the registry with the call store + outbox into one snapshot.

type BusyFlags = { screenSharing: boolean; recording: boolean; uploadsInFlight: number };
const flags: BusyFlags = { screenSharing: false, recording: false, uploadsInFlight: 0 };
const listeners = new Set<() => void>();

export function setUpdateBusyFlag(flag: "screenSharing" | "recording", on: boolean) {
  if (flags[flag] === on) return;
  flags[flag] = on;
  for (const fn of listeners) fn();
}

/** Returns an "end" callback; safe to call more than once. */
export function beginUploadBusy(): () => void {
  flags.uploadsInFlight += 1;
  for (const fn of listeners) fn();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    flags.uploadsInFlight = Math.max(0, flags.uploadsInFlight - 1);
    for (const fn of listeners) fn();
  };
}

export function registeredBusy(): BusyFlags {
  return { ...flags };
}

export function onUpdateBusyChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
