// Nexus Snap upload queue: pure rules (no DOM, no network) so they can be tested.
// A recording uploads straight to the cloud; if the connection drops it waits in memory (never on disk) and goes up by itself.

export type QueueState = "waiting" | "uploading" | "failed";

export type QueueMeta = {
  id: string;
  name: string;
  mime: string;
  bytes: number;
  kind: "video" | "artwork";
  durationMs: number | null;
  note: string | null;
  expiryHours: number | null;
  maxDownloads: number | null;
  download: boolean;
  createdAt: number;
  tries: number;
  state: QueueState;
  error: string | null;
};

/** Errors retrying can't fix (full storage, signed out, bad request). Everything else is treated as "no connection yet". */
export function isPermanentError(message: string | null | undefined): boolean {
  const m = (message ?? "").toLowerCase();
  if (!m) return false;
  if (/network|failed to fetch|^load failed|timeout|timed out|offline|abort|connection|502|503|504|429|5\d\d\)?$/.test(m) && !/storage is full|vault is full/.test(m)) return false;
  return /storage is full|vault is full|sign in|not signed|jwt|permission|not allowed|bad vault path|too large|payload|413|401|403|row-level security/.test(m);
}

/** Wait before the next automatic try: 3s, 6s, 12s … capped at 2 minutes. */
export function backoffMs(tries: number): number {
  return Math.min(120_000, 3_000 * 2 ** Math.max(0, Math.min(tries, 10)));
}

export function queueSummary(items: Pick<QueueMeta, "state" | "bytes">[], online: boolean): { count: number; failed: number; bytes: number; label: string } {
  const waiting = items.filter((i) => i.state !== "failed");
  const failed = items.filter((i) => i.state === "failed").length;
  const bytes = waiting.reduce((n, i) => n + i.bytes, 0);
  let label = "";
  if (waiting.length) {
    const n = waiting.length;
    label = !online
      ? `${n} video${n > 1 ? "s" : ""} waiting for internet (nothing is saved on this device). Keep this page open.`
      : `Uploading ${n} video${n > 1 ? "s" : ""}…`;
  } else if (failed) {
    label = `${failed} upload${failed > 1 ? "s" : ""} need attention.`;
  }
  return { count: waiting.length, failed, bytes, label };
}

/** The next item to try: oldest first, skipping failed ones and ones still cooling down. */
export function nextDue<T extends Pick<QueueMeta, "state" | "tries" | "createdAt"> & { lastTry?: number }>(items: T[], now: number): T | null {
  const ready = items
    .filter((i) => i.state === "waiting" && (!i.lastTry || now - i.lastTry >= backoffMs(i.tries - 1)))
    .sort((a, b) => a.createdAt - b.createdAt);
  return ready[0] ?? null;
}

/** Plain-language version of an upload error, with what to do next. */
export function friendlyUploadError(message: string | null | undefined): { title: string; hint: string } {
  const m = (message ?? "").toLowerCase();
  if (/storage is full|vault is full/.test(m)) return { title: "Your storage is full", hint: "Ask an admin for more space, or delete some files from Nexus Drive." };
  if (/sign in|not signed|jwt|401/.test(m)) return { title: "You're signed out", hint: "Sign in again, then tap Try again." };
  if (/413|too large|payload/.test(m)) return { title: "This video is too large", hint: "Record a shorter clip or pick a lower quality in the camera settings." };
  if (/403|permission|not allowed|row-level security/.test(m)) return { title: "Upload isn't allowed", hint: "Your account can't upload right now. Contact support if this keeps happening." };
  return { title: "Couldn't upload", hint: message ? message.slice(0, 140) : "Check your connection and try again." };
}

/**
 * A finished live recording whose size could not be written down: is that the server's last word (no room, or the file is
 * not there), or something to try again? Only "refused" may lead to the recording being removed.
 */
export function finalizeProblem(message: string | null | undefined): "refused" | "retry" {
  return /storage is full|file not found|not finished yet/i.test(message ?? "") ? "refused" : "retry";
}
