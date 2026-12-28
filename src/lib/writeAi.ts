/**
 * Nexus Write (1.88.0) — client for the /api/write AI route.
 *
 * The route rides the app's existing Anthropic plumbing (the same key and
 * model fallbacks as /api/translate and /api/assistant). When the server
 * has no AI key configured the route answers 503 and every caller here
 * reports `available: false` — the UI then leans on the on-device engine
 * (writeCheck.ts) and says so. Nothing here fakes an AI result.
 */

import type { RewriteModeId, WriteIssueKind } from "./writeCheck.ts";

export type AiRewriteResult =
  | { ok: true; text: string }
  | { ok: false; reason: "unavailable" | "error"; message: string };

export type AiReviewIssue = {
  quote: string;
  suggestion: string;
  explanation: string;
  kind: WriteIssueKind;
};

export type AiReviewResult =
  | { ok: true; issues: AiReviewIssue[] }
  | { ok: false; reason: "unavailable" | "error"; message: string };

async function postWrite(body: Record<string, unknown>): Promise<{ status: number; json: Record<string, unknown> | null }> {
  try {
    const r = await fetch("/api/write", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: r.status, json };
  } catch {
    return { status: 0, json: null };
  }
}

const UNAVAILABLE_MSG = "AI writing help isn't set up on this server yet — the on-device checker still works fully.";

/**
 * Readiness probe (1.110.0): GET /api/write answers { ready } so the UI
 * can say up front that the AI modes aren't set up, instead of letting
 * every tone button discover the 503 on click. Cached for the session
 * (a server key change needs a redeploy anyway, which reloads the
 * app). Mirrors speechTranslate's serverTranslateReady.
 */
let readyCache: { at: number; ready: boolean } | null = null;
export async function writeAiReady(now = Date.now()): Promise<boolean> {
  if (readyCache && now - readyCache.at < 10 * 60_000) return readyCache.ready;
  let ready = false;
  try {
    const r = await fetch("/api/write", { headers: { accept: "application/json" } });
    const j = (await r.json().catch(() => null)) as { ready?: unknown } | null;
    ready = !!r.ok && j?.ready === true;
  } catch {
    ready = false;
  }
  readyCache = { at: now, ready };
  return ready;
}

/** Ask the server AI to rewrite `text` in the given tone mode. */
export async function rewriteWithAi(text: string, mode: Exclude<RewriteModeId, "fix">): Promise<AiRewriteResult> {
  const { status, json } = await postWrite({ mode, text });
  if (status === 503) return { ok: false, reason: "unavailable", message: UNAVAILABLE_MSG };
  if (status !== 200 || !json || typeof json.text !== "string" || !json.text.trim()) {
    return { ok: false, reason: "error", message: typeof json?.error === "string" ? json.error : "The rewrite didn't come back. Please try again." };
  }
  return { ok: true, text: json.text };
}

/** Ask the server AI for a deeper grammar/style review (quote-based issues). */
export async function reviewWithAi(text: string): Promise<AiReviewResult> {
  const { status, json } = await postWrite({ mode: "review", text });
  if (status === 503) return { ok: false, reason: "unavailable", message: UNAVAILABLE_MSG };
  if (status !== 200 || !json || !Array.isArray(json.issues)) {
    return { ok: false, reason: "error", message: typeof json?.error === "string" ? json.error : "The review didn't come back. Please try again." };
  }
  const issues = (json.issues as unknown[]).filter(
    (i): i is AiReviewIssue =>
      !!i && typeof i === "object" && typeof (i as AiReviewIssue).quote === "string" && typeof (i as AiReviewIssue).suggestion === "string" && typeof (i as AiReviewIssue).explanation === "string",
  );
  return { ok: true, issues };
}
