/**
 * Live undo-send queue (1.106.0) — the runtime half of undoSend.ts.
 *
 * Held messages live here, not in the Composer, because the Composer
 * unmounts when you switch chats: a held message must still send on
 * time (or be undoable from the chat it belongs to when you come
 * back). One module-level timer flushes due entries; the snapshot
 * array only changes identity when the queue changes, so
 * useSyncExternalStore stays stable (the PR #450 rule).
 */

import { duePending, makePendingSend, takePending, type PendingSend } from "./undoSend.ts";

type Exec = () => void;

let list: PendingSend[] = [];
const execs = new Map<string, Exec>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

const SERVER_EMPTY: PendingSend[] = [];

function emit() {
  for (const l of listeners) l();
}

function flush() {
  const due = duePending(list);
  if (!due.length) {
    if (!list.length && timer) {
      clearInterval(timer);
      timer = null;
    }
    return;
  }
  for (const p of due) {
    const taken = takePending(list, p.id);
    list = taken.list;
    const ex = execs.get(p.id);
    execs.delete(p.id);
    ex?.();
  }
  emit();
}

/** Hold a send for its undo window; returns the entry, or null when the hold doesn't apply. */
export function queuePendingSend(conversationId: string, text: string, delaySec: number, exec: Exec): PendingSend | null {
  const p = makePendingSend(conversationId, text, delaySec);
  if (!p) return null;
  list = [...list, p];
  execs.set(p.id, exec);
  if (!timer) timer = setInterval(flush, 200);
  emit();
  return p;
}

/** Cancel a held send; returns the entry so the caller can restore the text. */
export function undoPendingSend(id: string): PendingSend | null {
  const { list: next, taken } = takePending(list, id);
  if (!taken) return null;
  list = next;
  execs.delete(id);
  emit();
  return taken;
}

export function subscribePendingSends(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function pendingSendsSnapshot(): PendingSend[] {
  return list;
}

export function pendingSendsServerSnapshot(): PendingSend[] {
  return SERVER_EMPTY;
}

/** The device-local undo-delay preference (seconds), sanitised. */
export const UNDO_DELAY_KEY = "nexus.undoSend.delay.v1";

export function readUndoDelay(): number {
  try {
    const raw = Number(localStorage.getItem(UNDO_DELAY_KEY));
    return Number.isFinite(raw) ? raw : NaN;
  } catch {
    return NaN;
  }
}
