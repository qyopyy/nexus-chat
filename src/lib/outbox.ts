"use client";

/**
 * Offline outbox (1.31.0): text messages composed while offline stay
 * visible as queued bubbles, persist on this device, and send
 * themselves when the connection returns — with backoff retries,
 * manual retry and discard. Attachments still need a connection
 * (a File can't be persisted safely), so only text is queued.
 */

import { create } from "zustand";
import { useChat } from "@/store/chat";
import { toast, useApp } from "@/store/app";
import type { Message } from "./types";
import type { EffectKind } from "./effects";
import {
  dueEntries,
  enqueueEntry,
  makeOutboxEntry,
  markAttempt,
  parseOutbox,
  removeEntry,
  reviveEntry,
  type OutboxEntry,
} from "./netCore";

const KEY = "nexus.outbox.v1";

function load(): OutboxEntry[] {
  try {
    return parseOutbox(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

function persist(entries: OutboxEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    // Quota/private mode: drop the oldest entries and retry once.
    try {
      localStorage.setItem(KEY, JSON.stringify(entries.slice(-10)));
    } catch {
      /* storage unavailable — queue lives in memory for this session */
    }
  }
}

export const useOutbox = create<{ entries: OutboxEntry[] }>(() => ({ entries: load() }));

function setEntries(next: OutboxEntry[]) {
  persist(next);
  useOutbox.setState({ entries: next });
}

export function outboxEntries(): OutboxEntry[] {
  return useOutbox.getState().entries;
}

function bubbleFor(entry: OutboxEntry, failed: boolean): Message {
  return {
    id: entry.id,
    conversation_id: entry.convId,
    author_id: useApp.getState().userId ?? "",
    content: entry.content,
    reply_to_id: entry.replyToId,
    attachment_url: null,
    attachment_name: null,
    attachment_type: null,
    edited_at: null,
    deleted_at: null,
    created_at: new Date(entry.queuedAt).toISOString(),
    effect: entry.effect,
    hidden: entry.mode === "hidden",
    spoiler: entry.mode === "spoiler",
    pending: true,
    queued: true,
    sendFailed: failed,
  };
}

function patchBubble(entry: OutboxEntry) {
  useChat.setState((s) => {
    if (s.conversationId !== entry.convId) return s;
    if (s.messages.some((m) => m.id === entry.id)) {
      return { messages: s.messages.map((m) => (m.id === entry.id ? { ...m, queued: true, pending: true, sendFailed: entry.failed } : m)) };
    }
    return { messages: [...s.messages, bubbleFor(entry, entry.failed)] };
  });
}

function dropBubble(id: string) {
  useChat.setState((s) => ({ messages: s.messages.filter((m) => m.id !== id) }));
}

/**
 * Take over an optimistic bubble that sendMessage just created while
 * offline: persist it in the outbox and mark it queued.
 */
export function adoptQueuedBubble(p: { id: string; convId: string; content: string; replyToId: string | null; effect: string | null; mode: "hidden" | "spoiler" | null }) {
  const entry = makeOutboxEntry(p);
  setEntries(enqueueEntry(outboxEntries(), entry));
  useChat.setState((s) => ({
    messages: s.messages.map((m) => (m.id === p.id ? { ...m, queued: true } : m)),
  }));
}

export function discardQueued(id: string) {
  setEntries(removeEntry(outboxEntries(), id));
  dropBubble(id);
}

export function retryQueued(id: string) {
  const entry = outboxEntries().find((e) => e.id === id);
  if (!entry) return;
  const revived = reviveEntry(entry);
  setEntries(outboxEntries().map((e) => (e.id === id ? revived : e)));
  patchBubble(revived);
  void flushOutbox();
}

let flushing = false;

/** Try to send everything due. Safe to call often; re-entry is a no-op. */
export async function flushOutbox(): Promise<void> {
  if (flushing || typeof window === "undefined") return;
  if (!navigator.onLine) return;
  const due = dueEntries(outboxEntries());
  if (!due.length) return;
  flushing = true;
  let sent = 0;
  try {
    const { sendMessage } = await import("./data");
    const me = useApp.getState().userId;
    if (!me) return;
    for (const entry of due) {
      if (!navigator.onLine) break;
      // Take the entry out first: if sendMessage re-queues it (the link
      // dropped mid-send) it comes back as a fresh entry, not a dupe.
      setEntries(removeEntry(outboxEntries(), entry.id));
      dropBubble(entry.id);
      if (entry.replyToId) {
        useChat.setState({ replyTo: { id: entry.replyToId } as Message });
      }
      const startedAt = Date.now();
      const real = await sendMessage(entry.convId, entry.content, null, entry.effect as EffectKind | null, entry.mode);
      if (real) {
        sent++;
        continue;
      }
      const requeued = outboxEntries().find((e) => e.convId === entry.convId && e.content === entry.content && e.queuedAt >= startedAt - 5000);
      if (requeued) continue; // sendMessage already re-queued it offline
      const marked = markAttempt(entry);
      setEntries(enqueueEntry(outboxEntries(), marked));
      patchBubble(marked);
      if (marked.failed) toast("A queued message couldn't be sent — tap Retry or Discard on it.", "error");
    }
  } finally {
    flushing = false;
  }
  if (sent > 0) toast(sent === 1 ? "Queued message sent" : `${sent} queued messages sent`, "success");
}

let started = false;

/** Start the outbox: flush on reconnect/foreground, hydrate persisted bubbles. Idempotent. */
export function startOutbox(): () => void {
  if (started || typeof window === "undefined") return () => {};
  started = true;

  const kick = () => void flushOutbox();
  const onVisible = () => {
    if (!document.hidden) kick();
  };
  window.addEventListener("online", kick);
  window.addEventListener("nexus:reconnect", kick);
  document.addEventListener("visibilitychange", onVisible);
  const timer = setInterval(kick, 30_000);

  // Persisted queued bubbles reappear when their conversation opens.
  const unsub = useChat.subscribe((s) => {
    if (!s.conversationId || s.loading) return;
    const mine = outboxEntries().filter((e) => e.convId === s.conversationId);
    if (!mine.length) return;
    const missing = mine.filter((e) => !s.messages.some((m) => m.id === e.id));
    if (!missing.length) return;
    useChat.setState((cur) => ({
      messages: [...cur.messages, ...missing.filter((e) => !cur.messages.some((m) => m.id === e.id)).map((e) => bubbleFor(e, e.failed))],
    }));
  });

  kick();
  return () => {
    started = false;
    clearInterval(timer);
    unsub();
    window.removeEventListener("online", kick);
    window.removeEventListener("nexus:reconnect", kick);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
