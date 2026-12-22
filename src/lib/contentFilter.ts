/**
 * Client-side mirror of the server word filter (public.enforce_site_rules on
 * messages, driven by site_settings.blocked_words). The server trigger is the
 * enforcement of record for message inserts; this module gives the same list
 * demonstrable coverage at the other places the store guidelines care about —
 * the message composer (instant feedback instead of a failed send), profile
 * display name / status / bio saves, and username changes — using the exact
 * same matching rule as the server: case-insensitive, whole-word (bounded by
 * a non-alphanumeric character or the string edge).
 *
 * Matching is intentionally identical, never weaker and never stricter, so
 * what the composer accepts is what the server accepts.
 */

export function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word, case-insensitive match — mirrors the SQL trigger's regex. */
export function findBlockedWord(text: string | null | undefined, words: readonly string[]): string | null {
  if (!text) return null;
  const low = text.toLowerCase();
  for (const raw of words) {
    const w = raw.trim().toLowerCase();
    if (w.length < 2) continue;
    const re = new RegExp(`(^|[^a-z0-9_])${escapeRegExp(w)}($|[^a-z0-9_])`);
    if (re.test(low)) return raw;
  }
  return null;
}

export type FieldCheck = { field: string; word: string };

/** Check several labelled fields (display name, bio, …); returns the first hit. */
export function findBlockedWordInFields(
  fields: readonly { field: string; text: string | null | undefined }[],
  words: readonly string[],
): FieldCheck | null {
  for (const f of fields) {
    const hit = findBlockedWord(f.text, words);
    if (hit) return { field: f.field, word: hit };
  }
  return null;
}

export const BLOCKED_WORD_MESSAGE = "That has a word that isn't allowed on Nexus — please change it and try again.";

// ---- blocked-words loading (site_settings is world-readable by design) ----

let cache: { words: string[]; at: number } | null = null;
const CACHE_MS = 5 * 60_000;

/** The staff-managed blocked-words list, cached for 5 minutes. Never throws. */
export async function loadBlockedWords(): Promise<string[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.words;
  try {
    const { supabase } = await import("./supabase");
    const { data } = await supabase.from("site_settings").select("blocked_words").eq("id", 1).maybeSingle();
    const words = Array.isArray(data?.blocked_words) ? (data.blocked_words as string[]) : [];
    cache = { words, at: Date.now() };
    return words;
  } catch {
    return cache?.words ?? [];
  }
}

/** Test hook / settings-save hook: forget the cached list. */
export function clearBlockedWordsCache() {
  cache = null;
}

// ---- Terms + Community Guidelines acceptance (Apple 1.2 / Google UGC) ----

/** Bump when the Terms or Community Guidelines materially change. */
export const TERMS_VERSION = "2026-12-22";

export type TermsAcceptance = { version: string; at: string };

/** Has this auth user recorded acceptance of the current terms version? */
export function termsAccepted(metadata: Record<string, unknown> | null | undefined): boolean {
  const t = metadata?.terms_acceptance as TermsAcceptance | undefined;
  return !!t && t.version === TERMS_VERSION && typeof t.at === "string";
}

/**
 * Record acceptance on the auth user (user_metadata — the same storage the
 * app already uses for per-account facts, so no schema change is needed).
 * Returns true when the record was written.
 */
export async function recordTermsAcceptance(): Promise<boolean> {
  const { supabase } = await import("./supabase");
  const acceptance: TermsAcceptance = { version: TERMS_VERSION, at: new Date().toISOString() };
  const { error } = await supabase.auth.updateUser({ data: { terms_acceptance: acceptance } });
  return !error;
}
