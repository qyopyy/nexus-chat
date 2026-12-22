// Raised-hand queue (1.50.0): hands keep the order they were raised in, so a
// call can show "1. Ana · 2. Bo" instead of just "someone raised a hand".
// Pure tracker + a module-level singleton the call UI shares.

export type HandQueueState = {
  /** userId -> sequence number assigned when the hand first went up */
  seq: Record<string, number>;
  next: number;
};

export const EMPTY_HAND_QUEUE: HandQueueState = { seq: {}, next: 1 };

/**
 * Reconcile the tracker with who currently has a hand up.
 * `raisedIdsInStableOrder` must be in a deterministic order (e.g. sorted by
 * participant key) so simultaneous first-seen hands get a stable order.
 * New hands get the next sequence numbers; lowered/gone hands are dropped;
 * the returned queue is sorted by sequence (raise order).
 */
export function syncQueue(state: HandQueueState, raisedIdsInStableOrder: string[]): { state: HandQueueState; queue: string[] } {
  const raised = new Set(raisedIdsInStableOrder);
  const seq: Record<string, number> = {};
  let next = state.next;
  // keep existing assignments for hands still up
  for (const id of raisedIdsInStableOrder) {
    if (typeof state.seq[id] === "number") seq[id] = state.seq[id];
  }
  // assign new hands in the caller's stable order
  for (const id of raisedIdsInStableOrder) {
    if (!(id in seq)) seq[id] = next++;
  }
  void raised;
  const queue = Object.keys(seq).sort((a, b) => seq[a] - seq[b]);
  return { state: { seq, next }, queue };
}

/** Who speaks next: the head of the queue. */
export function nextUp(queue: string[]): string | null {
  return queue[0] ?? null;
}

/** 1-based queue position for a user, or null when their hand is down. */
export function queuePosition(state: HandQueueState, queue: string[], userId: string): number | null {
  void state;
  const i = queue.indexOf(userId);
  return i >= 0 ? i + 1 : null;
}

// ---- shared singleton (call UI) ----

let shared: HandQueueState = { seq: {}, next: 1 };

/** Sync the shared tracker and return the current queue. */
export function syncSharedQueue(raisedIdsInStableOrder: string[]): string[] {
  const out = syncQueue(shared, raisedIdsInStableOrder);
  shared = out.state;
  return out.queue;
}

/** Current shared queue without syncing (last synced order). */
export function sharedQueue(): string[] {
  return Object.keys(shared.seq).sort((a, b) => shared.seq[a] - shared.seq[b]);
}

export function sharedQueuePosition(userId: string): number | null {
  return queuePosition(shared, sharedQueue(), userId);
}

export function resetHandQueue(): void {
  shared = { seq: {}, next: 1 };
}
