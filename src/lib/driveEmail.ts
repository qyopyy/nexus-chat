/**
 * Nexus Drive "Email a copy" — pure logic shared by the API route, the mail
 * builder and the Drive UI (tested in driveEmail.test.mts).
 *
 * Delivery rule: files up to EMAIL_ATTACH_MAX_BYTES travel as a real email
 * attachment (Resend accepts attachments; base64 inflates the bytes by ~1/3,
 * so 10 MB of file stays far below the provider's message cap). Anything
 * bigger is emailed as a time-limited Nexus share link instead — the UI says
 * so up front, before anything is sent.
 */

export const EMAIL_ATTACH_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const EMAIL_LINK_EXPIRY_HOURS = 168; // 7 days

export type EmailDeliveryMode = "attachment" | "link";

export function deliveryModeFor(bytes: number): EmailDeliveryMode {
  return Number.isFinite(bytes) && bytes > EMAIL_ATTACH_MAX_BYTES ? "link" : "attachment";
}

/** Trim + lowercase; returns null for anything that can't be an address. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  if (!e || e.length > 254 || /\s/.test(e)) return null;
  return e;
}

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function isValidEmail(raw: unknown): boolean {
  const e = normalizeEmail(raw);
  if (!e) return false;
  const at = e.lastIndexOf("@");
  if (at < 1 || at > 64) return false; // local part ≤ 64 chars
  const tld = e.slice(e.lastIndexOf(".") + 1);
  return tld.length >= 2 && EMAIL_RE.test(e);
}

export function validateEmail(raw: unknown): { ok: true; email: string } | { ok: false; error: string } {
  const e = normalizeEmail(raw);
  if (!e) return { ok: false, error: "Enter an email address." };
  if (!isValidEmail(e)) return { ok: false, error: "That email address doesn't look right." };
  return { ok: true, email: e };
}

/** Same size label the Drive UI uses (kept local so server routes can use it too). */
export function formatFileSize(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0 KB";
  return n >= 1073741824 ? `${(n / 1073741824).toFixed(n >= 10737418240 ? 0 : 1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function emailCopySubject(senderName: string, fileName: string): string {
  const who = (senderName || "Someone").trim() || "Someone";
  const name = (fileName || "a file").trim() || "a file";
  return `${who} sent you “${name}” from Nexus Drive`;
}

// ------------------------------------------------------------------ history
// Per-file send history, kept on-device (same pattern as Drive stars):
// { [fileId]: [{ to, at, mode }] }, newest first.

export type EmailCopyEntry = { to: string; at: string; mode: EmailDeliveryMode };
export type EmailCopyLog = Record<string, EmailCopyEntry[]>;

export const EMAIL_LOG_PER_FILE = 20;
export const EMAIL_LOG_MAX_FILES = 100;

function cleanEntry(x: unknown): EmailCopyEntry | null {
  if (!x || typeof x !== "object") return null;
  const e = x as Record<string, unknown>;
  if (!isValidEmail(e.to) || typeof e.at !== "string" || !e.at) return null;
  return { to: normalizeEmail(e.to)!, at: e.at, mode: e.mode === "link" ? "link" : "attachment" };
}

export function parseEmailCopyLog(raw: unknown): EmailCopyLog {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: EmailCopyLog = {};
  for (const [fileId, entries] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(entries)) continue;
    const clean = entries.map(cleanEntry).filter((e): e is EmailCopyEntry => !!e).slice(0, EMAIL_LOG_PER_FILE);
    if (clean.length) out[fileId] = clean;
  }
  return out;
}

export function addEmailCopyEntry(log: EmailCopyLog, fileId: string, entry: EmailCopyEntry): EmailCopyLog {
  const next: EmailCopyLog = { ...log, [fileId]: [entry, ...(log[fileId] ?? [])].slice(0, EMAIL_LOG_PER_FILE) };
  const ids = Object.keys(next);
  if (ids.length > EMAIL_LOG_MAX_FILES) {
    // Drop the files whose most recent send is oldest.
    ids
      .sort((a, b) => (next[b]![0]?.at ?? "").localeCompare(next[a]![0]?.at ?? ""))
      .slice(EMAIL_LOG_MAX_FILES)
      .forEach((id) => delete next[id]);
  }
  return next;
}

export const emailEntriesFor = (log: EmailCopyLog, fileId: string): EmailCopyEntry[] => log[fileId] ?? [];

/** The API answers 503 { error: "setup-pending" } while RESEND_API_KEY is unset on the server. */
export function isDriveEmailSetupPending(status: number, error: unknown): boolean {
  return status === 503 && error === "setup-pending";
}
