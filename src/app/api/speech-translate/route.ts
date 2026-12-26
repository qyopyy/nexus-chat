import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";
import { cleanTranslated, parseTranslateRequest, translateInstruction } from "@/lib/speechTranslate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST /api/speech-translate { text, from, to, kind? } → { text }
 * GET  /api/speech-translate → { ready }
 *
 * Translates written text for a device that cannot translate by itself:
 * with `kind: "text"` (1.101.0) a chat message someone asked to read, or a
 * draft, a piece at a time with its line breaks kept (see
 * lib/speechTranslate.ts). A request without `kind` is one dictated
 * sentence, as voice typing sent them in 1.100.0 and 1.101.0; voice typing
 * no longer translates (1.102.0), and this stays for a page loaded before
 * the update. Same Anthropic plumbing as /api/write and /api/translate —
 * ANTHROPIC_API_KEY, optional TRANSLATE_MODEL, no new secrets; without the
 * key it answers 503. `from` and `to` are checked against the language
 * catalogue, so the only caller text that reaches the model is the text
 * itself, as the user message. Nothing is stored or logged here.
 *
 * GET says only whether the key is there (1.102.0), so a device that cannot
 * translate by itself shows no Translate controls on a server that cannot
 * either.
 */

export async function GET() {
  return Response.json({ ready: !!process.env.ANTHROPIC_API_KEY }, { headers: { "Cache-Control": "no-store" } });
}

// TRANSLATE_MODEL when it is set, then the names the other Nexus AI routes use. The last one is
// only reached if both of those have been retired (a model the API no longer knows answers 404).
function models(): string[] {
  return [process.env.TRANSLATE_MODEL, "claude-haiku-4-5", "claude-3-5-haiku-latest", "claude-haiku-5-5"].filter(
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
        signal: AbortSignal.timeout(18_000),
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

export async function POST(req: NextRequest) {
  // Dictation produces a sentence every few seconds, and a long message is at
  // most ten requests; this is roomy for one person and tight for anything scripted.
  const limited = rateLimit(req, "speech-translate", 40, 60_000);
  if (limited) return limited;
  const parsed = parseTranslateRequest(await req.json().catch(() => null));
  if (!parsed.ok) return wumpJson({ error: parsed.error }, 400);
  const { text, from, to, kind } = parsed.req;

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return wumpJson({ error: "Translation isn't set up on this server yet (ANTHROPIC_API_KEY)." }, 503);

  const out = await callModel(key, translateInstruction(from, to, kind), text, Math.min(1200, Math.max(200, text.length * 3)));
  const clean = cleanTranslated(text, out);
  if (!clean) return wumpJson({ error: "The translation didn't come back." }, 502);
  return wumpJson({ text: clean });
}
