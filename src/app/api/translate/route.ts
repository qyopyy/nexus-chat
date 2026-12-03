import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/apiGuard";
import { wumpJson } from "@/lib/wumpApi";
import { cleanTranslation, parseJsonObject, uiPhrase, type Dict } from "@/lib/i18n/core";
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

  const models = [process.env.TRANSLATE_MODEL, "claude-haiku-4-5", "claude-3-5-haiku-latest"].filter((m, i, all): m is string => !!m && all.indexOf(m) === i);
  const system = `You translate short user-interface text of the Nexus app from English into ${lang.en}. You get one JSON object whose keys are the English texts and whose values are empty. Reply with ONLY a JSON object with the same keys; each value is the translation. Rules: keep every {placeholder} exactly as written; keep emoji; keep proper names (Nexus, Nexus Map, Nexus Pet, MÁV, HÉV, BKK, Volán, OpenStreetMap) untranslated; keep it short and natural; no explanations.`;
  const chunks: string[][] = [];
  for (let i = 0; i < EN_KEYS.length; i += 40) chunks.push(EN_KEYS.slice(i, i + 40));
  const merged: Dict = {};
  try {
    for (const keys of chunks) {
      const piece = await translateChunk(keys, system, key, models);
      Object.assign(merged, cleanTranslation(ENID, piece));
    }
    if (Object.keys(merged).length < 8) return wumpJson({ error: "The translation came back incomplete. Showing English." }, 502);
    memo.set(code, { at: Date.now(), dict: merged });
    return wumpJson({ dict: merged }, 200, 86400);
  } catch {
    return wumpJson({ error: "Could not translate right now. Showing English." }, 502);
  }
}

/** POST { lang, texts } translates extra interface lines the built-in list does not have yet. Hungarian is allowed here. */
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, "translate-extra", 20, 60_000);
  if (limited) return limited;
  let body: { lang?: string; texts?: unknown } = {};
  try {
    body = (await req.json()) as { lang?: string; texts?: unknown };
  } catch {
    return wumpJson({ error: "Bad request" }, 400);
  }
  const lang = langByCode(body.lang ?? "");
  if (!lang || lang.code === "en") return wumpJson({ error: "Unknown language" }, 400);
  const texts = Array.isArray(body.texts) ? [...new Set(body.texts.filter((s): s is string => typeof s === "string" && uiPhrase(s)))].slice(0, 30) : [];
  if (!texts.length) return wumpJson({ dict: {} }, 200, 7200);
  const cacheKey = `${lang.code}:${texts.slice().sort().join("\n")}`;
  const hit = memo.get(cacheKey);
  if (hit && Date.now() - hit.at < 2 * 3600_000) return wumpJson({ dict: hit.dict }, 200, 7200);
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return wumpJson({ error: "AI translation isn't set up on this server yet.", dict: {} }, 503);
  const models = [process.env.TRANSLATE_MODEL, "claude-haiku-4-5", "claude-3-5-haiku-latest"].filter((m, i, all): m is string => !!m && all.indexOf(m) === i);
  const system = `You translate short user-interface text of the Nexus app from English into ${lang.en}. You get one JSON object whose keys are the English texts and whose values are empty. Reply with ONLY a JSON object with the same keys; each value is the translation. Rules: keep every {placeholder} exactly as written; keep emoji; keep proper names (Nexus, Spotify, MÁV, HÉV, BKK, Volán) untranslated; keep it short and natural; no explanations.`;
  const en: Dict = Object.fromEntries(texts.map((k) => [k, k]));
  try {
    const piece = await translateChunk(texts, system, key, models);
    const dict = cleanTranslation(en, piece);
    memo.set(cacheKey, { at: Date.now(), dict });
    return wumpJson({ dict }, 200, 7200);
  } catch {
    return wumpJson({ error: "Could not translate right now.", dict: {} }, 502);
  }
}

async function translateChunk(keys: string[], system: string, key: string, models: string[]) {
  const body = Object.fromEntries(keys.map((k) => [k, ""]));
  let last = 0;
  for (const model of models) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 4000, system, messages: [{ role: "user", content: JSON.stringify(body) }] }),
      signal: AbortSignal.timeout(25_000),
    });
    last = r.status;
    if (!r.ok) {
      if (r.status === 404 || r.status === 400) continue;
      break;
    }
    const j = (await r.json()) as { content?: { type: string; text?: string }[] };
    const text = (j.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : "")).join("");
    const parsed = parseJsonObject(text);
    if (parsed) return parsed;
  }
  if (last) throw new Error(String(last));
  return null;
}
