"use client";

/**
 * Scheduled messages (slate 2026-12-23) — compose a message now, send it
 * later. Backed by the `scheduled_messages` table:
 *
 *   id             uuid primary key
 *   user_id        uuid (owner)
 *   conversation_id text
 *   body           text
 *   send_at        timestamptz
 *   sent_at        timestamptz null
 *   created_at     timestamptz
 *
 * Until that table exists, the queue lives in localStorage on this device
 * with the same shape and the panel labels it "on this device only".
 * There is NO server-side sender: due messages are dispatched from this
 * panel (Send now) while you're signed in — nothing sends in the
 * background while Nexus is closed, and the UI says so.
 */
import { supabase } from "./supabase.ts";

export type ScheduleRepeat = "once" | "daily" | "weekly";

export type ScheduledMessage = {
  id: string;
  conversationId: string;
  body: string;
  /** epoch ms when the message should be sent */
  sendAt: number;
  /** epoch ms when it was actually sent, or null while pending */
  sentAt: number | null;
  createdAt: number;
  /** Recurrence (v1.66.0). Kept on-device: the server table has no repeat
   *  column, so the choice is stored in a local side-map keyed by id. */
  repeat: ScheduleRepeat;
};

const LS_KEY = "nexus.scheduledMessages.v1";
const MAX_PENDING = 100;

function shape(raw: unknown): ScheduledMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const conv = typeof r.conversation_id === "string" ? r.conversation_id : typeof r.conversationId === "string" ? r.conversationId : "";
  const body = typeof r.body === "string" ? r.body : "";
  if (typeof r.id !== "string" || !conv || !body) return null;
  const sendAtRaw = typeof r.send_at === "string" ? Date.parse(r.send_at) : typeof r.sendAt === "number" ? r.sendAt : NaN;
  if (!Number.isFinite(sendAtRaw)) return null;
  const sentRaw = typeof r.sent_at === "string" ? Date.parse(r.sent_at) : typeof r.sentAt === "number" ? r.sentAt : null;
  const createdRaw = typeof r.created_at === "string" ? Date.parse(r.created_at) : typeof r.createdAt === "number" ? r.createdAt : Date.now();
  return {
    id: r.id,
    conversationId: conv.slice(0, 120),
    body: body.slice(0, 4000),
    sendAt: sendAtRaw,
    sentAt: sentRaw !== null && Number.isFinite(sentRaw) ? sentRaw : null,
    createdAt: Number.isFinite(createdRaw) ? createdRaw : Date.now(),
    repeat: r.repeat === "daily" || r.repeat === "weekly" ? r.repeat : "once",
  };
}

/* ---------------- recurrence (v1.66.0) ---------------- */

const REPEAT_KEY = "nexus.scheduledRepeats.v1";
const DAY_MS = 86_400_000;

function loadRepeatMap(): Record<string, ScheduleRepeat> {
  try {
    const raw = JSON.parse(localStorage.getItem(REPEAT_KEY) ?? "{}") as Record<string, unknown>;
    const out: Record<string, ScheduleRepeat> = {};
    for (const [id, v] of Object.entries(raw)) if (v === "daily" || v === "weekly") out[id] = v;
    return out;
  } catch {
    return {};
  }
}

function saveRepeat(id: string, repeat: ScheduleRepeat): void {
  try {
    const map = loadRepeatMap();
    if (repeat === "once") delete map[id];
    else map[id] = repeat;
    localStorage.setItem(REPEAT_KEY, JSON.stringify(map));
  } catch {
    /* device storage unavailable */
  }
}

function withRepeat(m: ScheduledMessage): ScheduledMessage {
  if (m.repeat !== "once") return m;
  const stored = loadRepeatMap()[m.id];
  return stored ? { ...m, repeat: stored } : m;
}

/** Pure: the next send time strictly after `now` for a recurring message. */
export function nextOccurrence(sendAt: number, repeat: ScheduleRepeat, now: number): number {
  if (repeat === "once") return sendAt;
  const step = repeat === "daily" ? DAY_MS : 7 * DAY_MS;
  let next = sendAt;
  if (next <= now) next += Math.floor((now - next) / step + 1) * step;
  return next;
}

/** Pure: after a recurring message is sent, its next pending incarnation. */
export function advanceRecurring(msg: ScheduledMessage, now: number): ScheduledMessage {
  return { ...msg, sendAt: nextOccurrence(msg.sendAt, msg.repeat, now), sentAt: null };
}

export function loadLocal(): ScheduledMessage[] {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_KEY) ?? "[]") as unknown[];
    return (Array.isArray(arr) ? arr : []).map(shape).filter((m): m is ScheduledMessage => !!m);
  } catch {
    return [];
  }
}

function saveLocal(list: ScheduledMessage[]): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(list.slice(0, MAX_PENDING)));
  } catch {
    /* device storage unavailable */
  }
}

export function scheduledId(): string {
  return `sm${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Pure: which pending messages are due at `now`, oldest first. */
export function dueMessages(list: readonly ScheduledMessage[], now: number): ScheduledMessage[] {
  return list.filter((m) => m.sentAt === null && m.sendAt <= now).sort((a, b) => a.sendAt - b.sendAt);
}

/** Pure: pending messages in send order. */
export function pendingMessages(list: readonly ScheduledMessage[]): ScheduledMessage[] {
  return list.filter((m) => m.sentAt === null).sort((a, b) => a.sendAt - b.sendAt);
}

/** Pure validation for the composer. Returns a problem string or null. */
export function validateScheduled(input: { conversationId: string; body: string; sendAt: number }, now: number): string | null {
  if (!input.conversationId.trim()) return "Pick a conversation id first.";
  if (!input.body.trim()) return "Write the message first.";
  if (!Number.isFinite(input.sendAt)) return "Pick a send time.";
  if (input.sendAt <= now) return "The send time must be in the future.";
  return null;
}

/** Load the queue: server first, device-local fallback (pre-migration path). */
export async function loadScheduledMessages(userId: string | null): Promise<{ items: ScheduledMessage[]; server: boolean }> {
  if (userId) {
    try {
      const { data, error } = await supabase
        .from("scheduled_messages")
        .select("id,conversation_id,body,send_at,sent_at,created_at")
        .eq("user_id", userId)
        .order("send_at", { ascending: true });
      if (!error && data) {
        const items = data.map(shape).filter((m): m is ScheduledMessage => !!m).map(withRepeat);
        saveLocal(items);
        return { items, server: true };
      }
    } catch {
      /* table missing — local queue below */
    }
  }
  return { items: loadLocal(), server: false };
}

export async function upsertScheduledMessage(userId: string | null, msg: ScheduledMessage, server: boolean): Promise<ScheduledMessage> {
  saveRepeat(msg.id, msg.repeat);
  let out = msg;
  if (server && userId) {
    try {
      const row = {
        user_id: userId,
        conversation_id: msg.conversationId.slice(0, 120),
        body: msg.body.slice(0, 4000),
        send_at: new Date(msg.sendAt).toISOString(),
        sent_at: msg.sentAt ? new Date(msg.sentAt).toISOString() : null,
      };
      if (isUuid(msg.id)) {
        await supabase.from("scheduled_messages").upsert({ id: msg.id, ...row });
      } else {
        const { data } = await supabase.from("scheduled_messages").insert(row).select("id").single();
        if (data?.id) out = { ...msg, id: data.id as string };
      }
    } catch {
      /* local copy below still saves */
    }
  }
  if (out.id !== msg.id) saveRepeat(out.id, msg.repeat);
  const next = [...loadLocal().filter((m) => m.id !== msg.id && m.id !== out.id), out];
  saveLocal(next);
  return out;
}

export async function deleteScheduledMessage(userId: string | null, msg: ScheduledMessage, server: boolean): Promise<void> {
  saveRepeat(msg.id, "once");
  saveLocal(loadLocal().filter((m) => m.id !== msg.id));
  if (server && userId) {
    try {
      await supabase.from("scheduled_messages").delete().eq("id", msg.id).eq("user_id", userId);
    } catch {
      /* local copy already updated */
    }
  }
}
