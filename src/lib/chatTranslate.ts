"use client";

/**
 * Per-chat message translation (slate 2026-12-23) — uses the browser's
 * built-in on-device Translator / LanguageDetector APIs (Chrome) when they
 * exist: nothing is sent to a server. Where the APIs are missing, the toggle
 * explains that plainly instead of pretending. Per-chat on/off is a device
 * preference; translations are cached per message+language.
 */

type Detector = { detect: (text: string) => Promise<{ detectedLanguage: string; confidence: number }[]> };
type TranslatorInstance = { translate: (text: string) => Promise<string> };
type TranslatorApi = {
  availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<string>;
  create: (o: { sourceLanguage: string; targetLanguage: string; monitor?: (m: EventTarget) => void }) => Promise<TranslatorInstance>;
};

function translatorApi(): TranslatorApi | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { Translator?: TranslatorApi };
  return w.Translator ?? null;
}

function detectorApi(): { create: () => Promise<Detector> } | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { LanguageDetector?: { create: () => Promise<Detector> } };
  return w.LanguageDetector ?? null;
}

export function translateSupported(): boolean {
  return translatorApi() !== null;
}

/**
 * True when the on-device translator can translate this pair right now,
 * with nothing to download first. Voice typing asks this before using it:
 * a first-time language pack download can take minutes, and a dictated
 * sentence must not wait behind one.
 */
export async function translateReady(source: string, target: string): Promise<boolean> {
  const api = translatorApi();
  if (!api) return false;
  try {
    return (await api.availability({ sourceLanguage: source, targetLanguage: target })) === "available";
  } catch {
    return false;
  }
}

let detector: Detector | null = null;
const translators = new Map<string, Promise<TranslatorInstance>>();
const cache = new Map<string, string>();

export async function detectLanguage(text: string): Promise<string | null> {
  const api = detectorApi();
  if (!api || !text.trim()) return null;
  try {
    detector ??= await api.create();
    const [top] = await detector.detect(text.slice(0, 1000));
    return top && top.confidence >= 0.4 ? top.detectedLanguage : null;
  } catch {
    return null;
  }
}

/** Translate `text` into `target` (BCP-47). Returns null when unsupported,
 *  unavailable, or the text already reads as the target language. */
export async function translateText(text: string, target: string, sourceHint?: string | null): Promise<string | null> {
  const api = translatorApi();
  const clean = text.trim();
  if (!api || !clean) return null;
  const source = sourceHint ?? (await detectLanguage(clean));
  if (!source || source === target || source.startsWith(target)) return null;
  const key = `${source}>${target}:${clean.slice(0, 200)}:${clean.length}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const avail = await api.availability({ sourceLanguage: source, targetLanguage: target });
    if (avail === "unavailable") return null;
    const pairKey = `${source}>${target}`;
    if (!translators.has(pairKey)) translators.set(pairKey, api.create({ sourceLanguage: source, targetLanguage: target }));
    const tr = await translators.get(pairKey)!;
    const out = await tr.translate(clean.slice(0, 4000));
    if (out && out !== clean) {
      if (cache.size > 300) cache.clear();
      cache.set(key, out);
      return out;
    }
    return null;
  } catch {
    return null;
  }
}

// ── per-chat toggle (device-local) ──────────────────────────────────────────

const LS_KEY = "nexus.translateChats.v1";

export function translateEnabledFor(conversationId: string): boolean {
  try {
    const all = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}") as Record<string, boolean>;
    return all[conversationId] === true;
  } catch {
    return false;
  }
}

export const TRANSLATE_CHANGED_EVENT = "nexus:translate-changed";

export function setTranslateEnabledFor(conversationId: string, on: boolean): void {
  try {
    const all = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}") as Record<string, boolean>;
    if (on) all[conversationId] = true;
    else delete all[conversationId];
    localStorage.setItem(LS_KEY, JSON.stringify(all));
  } catch {
    /* device-local only */
  }
  try {
    window.dispatchEvent(new CustomEvent(TRANSLATE_CHANGED_EVENT, { detail: { conversationId, on } }));
  } catch {
    /* not in a browser */
  }
}

/** Target language: the app language when known, else the browser's. */
export function myLanguage(appLang?: string | null): string {
  const raw = (appLang || (typeof navigator !== "undefined" ? navigator.language : "en") || "en").replace("_", "-");
  return raw.split("-")[0] === raw ? raw : raw;
}
