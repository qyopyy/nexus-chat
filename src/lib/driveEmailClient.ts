"use client";

// Client side of Nexus Drive "Email a copy": session-auth fetch to
// /api/drive/email-copy plus the on-device per-file send history.

import { supabase } from "./supabase";
import {
  addEmailCopyEntry,
  emailEntriesFor,
  isDriveEmailSetupPending,
  parseEmailCopyLog,
  type EmailCopyEntry,
  type EmailCopyLog,
  type EmailDeliveryMode,
} from "./driveEmail";

const LOG_KEY = "nexus.drive.emailLog.v1";

async function authHeaders(): Promise<Record<string, string> | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : null;
}

export class DriveEmailSetupPending extends Error {
  constructor() {
    super("Email isn't switched on for Nexus yet — the server needs its email key (RESEND_API_KEY) before copies can be sent.");
    this.name = "DriveEmailSetupPending";
  }
}

export async function sendEmailCopy(fileId: string, email: string): Promise<{ mode: EmailDeliveryMode; to: string }> {
  const headers = await authHeaders();
  if (!headers) throw new Error("Sign in first.");
  const res = await fetch("/api/drive/email-copy", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ fileId, email }),
  });
  const j = (await res.json().catch(() => null)) as { ok?: boolean; mode?: EmailDeliveryMode; to?: string; error?: string } | null;
  if (isDriveEmailSetupPending(res.status, j?.error)) throw new DriveEmailSetupPending();
  if (!res.ok || !j?.ok || !j.mode || !j.to) throw new Error(j?.error ?? "Couldn't send that email. Try again.");
  return { mode: j.mode, to: j.to };
}

// ------------------------------------------------------------------ history
function loadLog(userId: string): EmailCopyLog {
  try {
    return parseEmailCopyLog(JSON.parse(localStorage.getItem(`${LOG_KEY}.${userId}`) ?? "null"));
  } catch {
    return {};
  }
}

export function emailHistoryFor(userId: string, fileId: string): EmailCopyEntry[] {
  return emailEntriesFor(loadLog(userId), fileId);
}

export function recordEmailCopy(userId: string, fileId: string, entry: EmailCopyEntry): EmailCopyEntry[] {
  const next = addEmailCopyEntry(loadLog(userId), fileId, entry);
  try {
    localStorage.setItem(`${LOG_KEY}.${userId}`, JSON.stringify(next));
  } catch {
    /* private mode: the send still worked, it just isn't remembered */
  }
  return emailEntriesFor(next, fileId);
}
