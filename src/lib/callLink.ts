/** What the call status bar and the spoken voice are showing. */
export type CallLinkPhase = "connecting" | "waiting" | "connected" | "disconnecting" | "high-ping";

export type CallLinkInput = {
  status: "idle" | "connecting" | "connected" | "disconnecting";
  participants: Record<string, { connection: string }>;
  callPingMs: number | null;
};

/** Speak and paint the warning once the round trip stays above this. */
export const HIGH_PING_MS = 200;
/** Drop the warning only after the round trip falls back under this, so it does not flicker. */
export const HIGH_PING_CLEAR_MS = 150;

const LIVE = new Set(["connected"]);
const OPENING = new Set(["new", "connecting"]);
const DROPPING = new Set(["disconnected", "failed", "closed"]);

export const CALL_LINK_LABEL: Record<CallLinkPhase, string> = {
  connecting: "Connecting",
  waiting: "Waiting",
  connected: "Connected",
  disconnecting: "Disconnecting",
  "high-ping": "High ping",
};

/**
 * One status for the bar. Waiting means you are in the call and nobody else is linked yet.
 * High ping stays up until the round trip falls clearly, so a jittery 200 ms does not flicker.
 */
export function callLinkPhase(input: CallLinkInput, previous: CallLinkPhase | null = null): CallLinkPhase | null {
  if (input.status === "idle") return null;
  if (input.status === "disconnecting") return "disconnecting";
  if (input.status === "connecting") return "connecting";

  const peers = Object.values(input.participants);
  if (peers.length === 0) return "waiting";

  const anyLive = peers.some((p) => LIVE.has(p.connection));
  const anyOpening = peers.some((p) => OPENING.has(p.connection));
  const anyDropping = peers.some((p) => DROPPING.has(p.connection));

  if (!anyLive) return anyDropping && !anyOpening ? "disconnecting" : "connecting";

  const ping = input.callPingMs;
  const wasHigh = previous === "high-ping";
  if (ping != null && ping >= (wasHigh ? HIGH_PING_CLEAR_MS : HIGH_PING_MS)) return "high-ping";
  return "connected";
}

let held: CallLinkPhase | null = null;

/** Same phase the voice last settled on, so the bar and the voice do not disagree. */
export function readCallLink(input: CallLinkInput): CallLinkPhase | null {
  if (input.status === "idle") {
    held = null;
    return null;
  }
  held = callLinkPhase(input, held);
  return held;
}

/** Phase last settled by the call store. Safe to read while rendering. */
export function getCallLink(): CallLinkPhase | null {
  return held;
}
