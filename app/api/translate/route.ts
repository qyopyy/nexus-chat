import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";
import { cleanTranslation, parseJsonObject, type Dict } from "@/lib/i18n/core";
import { EN_KEYS } from "@/lib/i18n/dict";
import { BUILTIN, langByCode } from "@/lib/i18n/langs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ENID: Dict = Object.fromEntries(EN_KEYS.map((k) => [k, k]));
const memo = new Map<string, { at: number; dict: Dict }>();
const DAY = 24 * 3600_000;

/** GET /api/translate?lang=de → { dict } (English text → translated text). Needs ANTHROPIC_API_KEY. The language must be one of ours: nothing the caller types reaches the model. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("lang") ?? "";
  const lang = langByCode(code);
  if (!lang || BUILTIN.includes(code)) return wumpJson({ error: "Unknown language" }, 400);
  const hit = memo.get(code);
  if (hit && Date.now() - hit.at < DAY) return wumpJson({ dict: hit.dict }, 200, 86400);
  const limited = rateLimit(req, "translate", 6, 60_000);
  if (limited) return limited;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return wumpJson({ error: "AI translation isn't set up on this server yet (ANTHROPIC_API_KEY). Showing English." }, 503);

  const system = `You translate user-interface text of a friendly mobile app (a virtual pet, a map with public transport, camera tools) from English into ${lang.en}. You get one JSON object whose keys are the English texts and whose values are empty. Reply with ONLY a JSON object with the same keys; each value is the translation. Rules: keep every {placeholder} exactly as written; keep emoji; keep proper names (Nexus, Nexus Map, Nexus Pet, MÁV, HÉV, BKK, Volán, OpenStreetMap) untranslated; keep it short and natural, as a native speaker would write a button or a notification; no explanations.`;
  const body = Object.fromEntries(EN_KEYS.map((k) => [k, ""]));
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.TRANSLATE_MODEL || "claude-haiku-5-5", max_tokens: 16000, system, messages: [{ role: "user", content: JSON.stringify(body) }] }),
      signal: AbortSignal.timeout(55_000),
    });
    if (!r.ok) return wumpJson({ error: "The translation service is busy. Showing English." }, 502);
    const j = (await r.json()) as { content?: { type: string; text?: string }[] };
    const text = (j.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : "")).join("");
    const dict = cleanTranslation(ENID, parseJsonObject(text));
    if (Object.keys(dict).length < EN_KEYS.length * 0.5) return wumpJson({ error: "The translation came back incomplete. Showing English." }, 502);
    memo.set(code, { at: Date.now(), dict });
    return wumpJson({ dict }, 200, 86400);
  } catch {
    return wumpJson({ error: "Could not translate right now. Showing English." }, 502);
  }
}
