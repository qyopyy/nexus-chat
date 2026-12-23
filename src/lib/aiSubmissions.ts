/**
 * Nexus AI submissions (1.58.0) — "Send an update" and "Report an issue".
 *
 * Both flows deliver into the EXISTING support-ticket queue
 * (POST /api/support/ticket → submit_support_ticket RPC): bug reports use
 * the real `bug` category, update/feature suggestions use `general` with a
 * `[Nexus AI · Update]` subject tag, so staff see them in the same queue
 * with the source obvious. Nothing new server-side.
 *
 * The user's own list ("My submissions") is device-local: the ticket
 * number returned by the API is kept with each entry, and the status is
 * honestly labelled — Nexus has no per-user ticket-status read API, so a
 * submission shows "Sent to the team · ticket #N" (or "Saved on this
 * device" when it couldn't be sent), never an invented staff status.
 */

import { cleanText } from "./creations.ts";

export type SubmissionKind = "update" | "bug";
export type SubmissionStatus = "sent" | "device";

export type Submission = {
  id: string;
  kind: SubmissionKind;
  title: string;
  body: string;
  /** bug reports: which surface the user was on */
  surface?: string;
  /** bug reports: what they expected to happen */
  expected?: string;
  createdAt: number;
  status: SubmissionStatus;
  ticketNo?: number;
};

export const SUBMISSION_SURFACES = ["Chat", "Calls", "Nexus Drive", "Studio", "Games", "NexusGram", "Wump / Maps", "Profile & Settings", "Sign-in", "Other"] as const;

export const SUBMISSION_LIMITS = { titleMax: 120, bodyMax: 2000, expectedMax: 500 } as const;

/** Build the exact POST body for /api/support/ticket. Pure — unit-tested. */
export function buildTicketPayload(
  sub: { kind: SubmissionKind; title: string; body: string; surface?: string; expected?: string },
  who: { name: string; email: string },
): { name: string; email: string; category: string; subject: string; message: string; website: string } {
  const title = cleanText(sub.title, SUBMISSION_LIMITS.titleMax);
  if (sub.kind === "bug") {
    // Clean FIRST, then decide: a whitespace/markup-only "expected" used to
    // survive the truthiness check and ship an empty "Expected:" section.
    const expected = cleanText(sub.expected, SUBMISSION_LIMITS.expectedMax);
    const surface = cleanText(sub.surface, 40);
    const parts = [
      `What happened:\n${cleanText(sub.body, SUBMISSION_LIMITS.bodyMax)}`,
      expected ? `Expected:\n${expected}` : null,
      surface ? `Surface: ${surface}` : null,
      "Sent from Nexus AI (on-device assistant).",
    ].filter(Boolean);
    return { name: who.name, email: who.email, category: "bug", subject: `[Nexus AI · Bug] ${title}`.slice(0, 120), message: parts.join("\n\n"), website: "" };
  }
  return {
    name: who.name,
    email: who.email,
    category: "general",
    subject: `[Nexus AI · Update] ${title}`.slice(0, 120),
    message: `${cleanText(sub.body, SUBMISSION_LIMITS.bodyMax)}\n\nSent from Nexus AI (on-device assistant).`,
    website: "",
  };
}

export function validateSubmission(sub: { kind: SubmissionKind; title: string; body: string }): string | null {
  if (cleanText(sub.title, SUBMISSION_LIMITS.titleMax).length < 3) return "Give it a title (at least 3 characters)";
  if (cleanText(sub.body, SUBMISSION_LIMITS.bodyMax).length < 10) return sub.kind === "bug" ? "Tell us what happened (at least 10 characters)" : "Add a few details (at least 10 characters)";
  return null;
}

/* ── device-local storage ───────────────────────────────────────────── */

const STORE_KEY = "nexus.ai.submissions";

export function loadSubmissions(): Submission[] {
  try {
    const arr = JSON.parse(localStorage.getItem(STORE_KEY) ?? "[]") as Submission[];
    if (!Array.isArray(arr)) return [];
    const seen = new Set<string>();
    return arr
      .filter((s) => s && (s.kind === "update" || s.kind === "bug") && typeof s.title === "string")
      .map((s, i) => {
        // Harden every field the UI trusts: an entry with a missing or
        // DUPLICATE id breaks React list keys (and can make two entries
        // render/edit as one), a bogus status silently labelled itself
        // "saved on device", and a non-numeric ticketNo/createdAt rendered
        // as "ticket #…" garbage / "Invalid Date".
        let id = typeof s.id === "string" && s.id ? s.id : `sub-restored-${i}`;
        while (seen.has(id)) id = `${id}x`;
        seen.add(id);
        return {
          ...s,
          id,
          title: cleanText(s.title, SUBMISSION_LIMITS.titleMax),
          body: cleanText(s.body, SUBMISSION_LIMITS.bodyMax),
          surface: typeof s.surface === "string" ? cleanText(s.surface, 40) || undefined : undefined,
          expected: typeof s.expected === "string" ? cleanText(s.expected, SUBMISSION_LIMITS.expectedMax) || undefined : undefined,
          status: s.status === "sent" ? ("sent" as const) : ("device" as const),
          ticketNo: typeof s.ticketNo === "number" && Number.isFinite(s.ticketNo) ? s.ticketNo : undefined,
          createdAt: typeof s.createdAt === "number" && Number.isFinite(s.createdAt) && s.createdAt > 0 ? s.createdAt : 0,
        };
      })
      .slice(0, 100);
  } catch {
    return [];
  }
}

export function saveSubmissions(list: Submission[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    /* storage unavailable */
  }
}

export function makeSubmission(input: Omit<Submission, "id" | "createdAt" | "status">, status: SubmissionStatus, ticketNo?: number, now = Date.now()): Submission {
  return { ...input, id: `sub-${Math.random().toString(36).slice(2, 10)}`, createdAt: now, status, ticketNo };
}

/** One-line status label shown in "Check issues" / "My submissions". */
export function submissionStatusLabel(s: Submission): string {
  return s.status === "sent" ? `Sent to the team${s.ticketNo ? ` · ticket #${s.ticketNo}` : ""}` : "Saved on this device (not sent — needs a signed-in email)";
}
