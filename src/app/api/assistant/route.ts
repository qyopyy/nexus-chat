import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";
import { isLang, langByCode } from "@/lib/i18n/langs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST /api/assistant { lang, question, answer }
 * Rewrites the offline Nexus Guide answer into the chosen language.
 * The model only restates that answer. It does not browse or change the account.
 */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "assistant", 20, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { lang?: unknown; question?: unknown; answer?: unknown } | null;
  const code = typeof body?.lang === "string" ? body.lang : "";
  if (!isLang(code)) return wumpJson({ error: "Unknown language" }, 400);
  const lang = langByCode(code);
  const answer = typeof body?.answer === "string" ? body.answer.trim().slice(0, 1200) : "";
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 300) : "";
  if (!lang || !answer) return wumpJson({ error: "Missing answer" }, 400);
  if (code === "en") return wumpJson({ text: answer });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return wumpJson({ text: answer, fallback: true });
  const system = `You are Nexus Guide, the assistant inside the Nexus app. Reply in ${lang.en} only. Restate the English note for the person's question. Do not add features, links, or steps that are not in the note. Keep proper names (Nexus, Nexus Guide, Phone Link, Wump) as written. Two or three short sentences. No preamble.`;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: process.env.TRANSLATE_MODEL || "claude-haiku-5-5",
        max_tokens: 400,
        system,
        messages: [{ role: "user", content: `Question: ${question || "(none)"}\nEnglish note:\n${answer}` }],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!r.ok) return wumpJson({ text: answer, fallback: true });
    const j = (await r.json()) as { content?: { type: string; text?: string }[] };
    const text = (j.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : "")).join("").trim();
    if (!text || text.length > 800) return wumpJson({ text: answer, fallback: true });
    return wumpJson({ text });
  } catch {
    return wumpJson({ text: answer, fallback: true });
  }
}
