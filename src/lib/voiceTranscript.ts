"use client";

/**
 * Voice-note transcripts (slate 2026-12-23) — voice notes become readable
 * and searchable:
 *  • while recording, a live transcript is captured with the browser's
 *    on-device speech recognition (Chrome/Edge) when available;
 *  • authors can also type/edit a transcript by hand — it is saved on the
 *    message (messages.transcript, migration 20261223235900_slate23) so it
 *    syncs to every device and shows for everyone in the chat;
 *  • transcripts for other people's notes (or pre-migration) are kept in a
 *    device-local cache;
 *  • in-chat search matches transcript text as well as message text.
 * Everything fails soft: no recognition support simply means manual entry.
 */
import { supabase } from "./supabase.ts";

type SR = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function srCtor(): (new () => SR) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionSupported(): boolean {
  return srCtor() !== null;
}

/** Live-capture helper for the recorder: start() while recording, stop()
 *  returns the stitched final transcript ("" when unsupported/empty). */
export function startLiveTranscript(lang: string): { stop: () => string } {
  const Ctor = srCtor();
  if (!Ctor) return { stop: () => "" };
  let finalText = "";
  let live: SR | null = null;
  try {
    live = new Ctor();
    live.lang = lang || "en-US";
    live.interimResults = false;
    live.continuous = true;
    live.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r?.isFinal) finalText = `${finalText} ${r[0]?.transcript ?? ""}`.trim();
      }
    };
    live.onerror = () => undefined;
    live.onend = () => undefined;
    live.start();
  } catch {
    live = null;
  }
  return {
    stop: () => {
      try {
        live?.stop();
      } catch {
        /* already stopped */
      }
      return finalText.slice(0, 4000);
    },
  };
}

// ── server transcripts (author-owned, synced) ───────────────────────────────

const serverCache = new Map<string, string | null>();

export async function fetchTranscripts(messageIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const missing = messageIds.filter((id) => !serverCache.has(id));
  if (missing.length) {
    try {
      const { data, error } = await supabase.from("messages").select("id,transcript").in("id", missing.slice(0, 200));
      if (!error && data) {
        for (const row of data as { id: string; transcript: string | null }[]) {
          serverCache.set(row.id, row.transcript);
          if (row.transcript) out.set(row.id, row.transcript);
        }
        for (const id of missing) if (!serverCache.has(id)) serverCache.set(id, null);
      }
    } catch {
      /* column missing pre-migration — local cache still works */
    }
  }
  for (const id of messageIds) {
    const t = serverCache.get(id);
    if (t) out.set(id, t);
  }
  return out;
}

export async function setServerTranscript(messageId: string, transcript: string): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("set_message_transcript", { p_message: messageId, p_transcript: transcript.slice(0, 4000) });
    if (error) return false;
    serverCache.set(messageId, transcript || null);
    return true;
  } catch {
    return false;
  }
}

// ── device-local transcripts (any note, this device) ────────────────────────

const LS_KEY = "nexus.voiceTranscripts.v1";

function localAll(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export function localTranscript(messageId: string): string | null {
  return localAll()[messageId] ?? null;
}

export function saveLocalTranscript(messageId: string, text: string): void {
  try {
    const all = localAll();
    if (text.trim()) all[messageId] = text.slice(0, 4000);
    else delete all[messageId];
    const keys = Object.keys(all);
    if (keys.length > 400) for (const k of keys.slice(0, keys.length - 400)) delete all[k];
    localStorage.setItem(LS_KEY, JSON.stringify(all));
  } catch {
    /* device-local only */
  }
}

export function localTranscriptMap(): Record<string, string> {
  return localAll();
}

/* ── pending hand-off: recorder → the message bubble that appears after send ── */

const PENDING_KEY = "nexus.voiceTranscripts.pending";

/** The composer stashes the transcript under the voice file's name; the
 *  bubble that renders after the send claims it by attachment name. */
export function stashPendingTranscript(fileName: string, text: string) {
  if (!fileName || !text.trim()) return;
  try {
    const all = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "{}") as Record<string, string>;
    all[fileName] = text.slice(0, 4000);
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(all));
  } catch {
    /* session storage unavailable */
  }
}

export function takePendingTranscript(fileName: string): string {
  if (!fileName) return "";
  try {
    const all = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "{}") as Record<string, string>;
    const text = all[fileName] ?? "";
    if (text) {
      delete all[fileName];
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(all));
    }
    return text;
  } catch {
    return "";
  }
}
