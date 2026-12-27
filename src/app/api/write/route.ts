import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";
import { isRewriteMode, type RewriteModeId } from "@/lib/writeCheck";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST /api/write { mode, text }
 *
 * Nexus Write's AI side: tone rewrites and a deep review, on the app's
 * existing Anthropic plumbing (same ANTHROPIC_API_KEY + model fallbacks as
 * /api/translate and /api/assistant — no new secrets). When the key is not
 * configured this returns 503 and the client falls back to the on-device
 * checker, saying so in the UI. The mode is an allowlist; the caller's text
 * is content only and never reaches the system prompt.
 */

const MODE_INSTRUCTIONS: Record<Exclude<RewriteModeId, "fix">, string> = {
  professional: "Rewrite the text so it sounds professional and polished: clear, courteous and business-ready. Keep every fact, name, number and link exactly as written.",
  formal: "Rewrite the text in a formal register: full forms instead of contractions, structured sentences, no slang or emoji. Keep every fact, name, number and link exactly as written.",
  friendly: "Rewrite the text so it sounds warm and friendly while staying natural — like a thoughtful message from a helpful colleague. Keep every fact, name, number and link exactly as written.",
  casual: "Rewrite the text in a relaxed, casual tone, like a message to a friend: contractions and simple words are fine. Keep every fact, name, number and link exactly as written.",
  concise: "Rewrite the text to be as concise as possible without losing any meaning, fact, name, number or link. Cut filler and repetition; aim for noticeably fewer words.",
  confident: "Rewrite the text so it sounds confident and direct: remove hedging (just, maybe, I think, sorry to bother), use active voice and clear asks. Keep every fact, name, number and link exactly as written.",
  simplify: "Rewrite the text in plain, simple language that anyone can follow: short sentences, common words, no jargon. Keep every fact, name, number and link exactly as written.",
};

const MAX_TEXT = 6000;

function models(): string[] {
  return [process.env.TRANSLATE_MODEL, "claude-haiku-4-5", "claude-3-5-haiku-latest"].filter(
    (m, i, all): m is string => !!m && all.indexOf(m) === i,
  );
}

async function callModel(key: string, system: string, user: string, maxTokens: number): Promise<string | null> {
  for (const model of models()) {
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!r.ok) {
        if (r.status === 404 || r.status === 400) continue; // try the next known model name
        return null;
      }
      const j = (await r.json()) as { content?: { type: string; text?: string }[] };
      const text = (j.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : "")).join("").trim();
      if (text) return text;
    } catch {
      return null;
    }
  }
  return null;
}

/** Pull the first JSON object out of a model reply (fences tolerated). */
function extractJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * GET /api/write → { ready } (nightly 2026-12-28): says only whether the
 * AI key is configured, mirroring /api/speech-translate's probe, so
 * Nexus Write can label its AI modes honestly up front instead of
 * letting each button discover the 503 on click.
 */
export async function GET() {
  return Response.json({ ready: !!process.env.ANTHROPIC_API_KEY }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "write", 15, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { mode?: unknown; text?: unknown } | null;
  const mode = body?.mode;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return wumpJson({ error: "Missing text" }, 400);
  if (text.length > MAX_TEXT) return wumpJson({ error: `Text is too long (max ${MAX_TEXT} characters).` }, 400);
  if (mode !== "review" && !isRewriteMode(mode)) return wumpJson({ error: "Unknown mode" }, 400);
  if (mode === "fix") return wumpJson({ error: "Grammar fixing runs on-device; no AI needed." }, 400);

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return wumpJson({ error: "AI writing help isn't set up on this server yet (ANTHROPIC_API_KEY). On-device checks still work.", fallback: true }, 503);
  }

  if (mode === "review") {
    const system = `You are a meticulous English writing coach. Review the user's text for grammar, spelling, punctuation, word choice and clarity problems that a basic checker would miss. Reply with ONLY a JSON object: {"issues":[{"quote":"<exact short substring of the text>","suggestion":"<the corrected replacement for that exact substring>","explanation":"<one short sentence>","kind":"grammar|spelling|punctuation|clarity|style"}]}. Rules: quote must be copied character-for-character from the text; at most 10 issues; only real problems, no style nitpicks presented as errors; if the text is clean, return {"issues":[]}.`;
    const out = await callModel(key, system, text, 1600);
    if (!out) return wumpJson({ error: "The review didn't come back. Please try again." }, 502);
    const parsed = extractJson(out);
    if (!parsed || !Array.isArray(parsed.issues)) return wumpJson({ error: "The review came back in an unexpected shape." }, 502);
    const kinds = new Set(["spelling", "grammar", "punctuation", "capitalization", "clarity", "style"]);
    const issues = (parsed.issues as unknown[])
      .filter((i): i is { quote: string; suggestion: string; explanation: string; kind: string } =>
        !!i && typeof i === "object" &&
        typeof (i as { quote?: unknown }).quote === "string" &&
        typeof (i as { suggestion?: unknown }).suggestion === "string" &&
        typeof (i as { explanation?: unknown }).explanation === "string")
      // Only keep issues whose quote really is in the text — an invented
      // quote can never be applied, so it never reaches the UI as a fix.
      .filter((i) => i.quote.length > 0 && text.includes(i.quote))
      .slice(0, 10)
      .map((i) => ({ quote: i.quote, suggestion: i.suggestion, explanation: i.explanation.slice(0, 240), kind: kinds.has(i.kind) ? i.kind : "grammar" }));
    return wumpJson({ issues });
  }

  const instruction = MODE_INSTRUCTIONS[mode as Exclude<RewriteModeId, "fix">];
  const system = `You are the writing assistant inside Nexus Write. ${instruction} Reply with ONLY the rewritten text — no preamble, no quotes around it, no explanations, no markdown fences. Preserve line breaks and [bracketed] placeholders exactly.`;
  const out = await callModel(key, system, text, Math.min(4000, Math.max(400, Math.ceil(text.length * 1.6))));
  if (!out) return wumpJson({ error: "The rewrite didn't come back. Please try again." }, 502);
  if (out.length > text.length * 3 + 400) return wumpJson({ error: "The rewrite came back much longer than the original, so it was discarded." }, 502);
  return wumpJson({ text: out });
}
