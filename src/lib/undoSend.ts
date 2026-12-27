/**
 * Undo send (nightly 2026-12-27) — replaces the slate's "message
 * scheduling" slot: scheduling already shipped in v1.62, so tonight's
 * chat-timing feature is the other half of send control. A text
 * message waits a few seconds in a pending queue before it is really
 * sent; tapping Undo in that window cancels it and hands the text
 * back to the composer. Attachments are never held — they send
 * immediately, and the UI says so.
 *
 * Pure queue logic — no imports — unit-testable. The component layer
 * owns the timer and the actual send call.
 */

export type PendingSend = {
  id: string;
  conversationId: string;
  text: string;
  /** epoch ms when the hold started */
  queuedAt: number;
  /** epoch ms when the message should really be sent */
  dueAt: number;
};

export const UNDO_SEND_DELAYS = [0, 3, 5, 10] as const;
export const DEFAULT_UNDO_DELAY_SEC = 5;

let seq = 0;

/** Sanitise a stored delay choice (seconds) to one of the offered values. */
export function sanitizeUndoDelay(raw: unknown): number {
  return (UNDO_SEND_DELAYS as readonly number[]).includes(raw as number) ? (raw as number) : DEFAULT_UNDO_DELAY_SEC;
}

export function makePendingSend(conversationId: string, text: string, delaySec: number, now = Date.now()): PendingSend | null {
  const clean = text.trim();
  if (!clean || !conversationId || delaySec <= 0) return null;
  seq += 1;
  return {
    id: `pending-${now.toString(36)}-${seq}`,
    conversationId,
    text: clean,
    queuedAt: now,
    dueAt: now + delaySec * 1000,
  };
}

/** Entries whose hold has expired at `now`. */
export function duePending(list: PendingSend[], now = Date.now()): PendingSend[] {
  return list.filter((p) => p.dueAt <= now);
}

/** Remove one entry (sent or undone); returns the entry if it existed. */
export function takePending(list: PendingSend[], id: string): { list: PendingSend[]; taken: PendingSend | null } {
  const taken = list.find((p) => p.id === id) ?? null;
  return { list: taken ? list.filter((p) => p.id !== id) : list, taken };
}

/** Seconds left on the hold, for the pill's countdown label (ceil, min 0). */
export function secondsLeft(p: PendingSend, now = Date.now()): number {
  return Math.max(0, Math.ceil((p.dueAt - now) / 1000));
}
