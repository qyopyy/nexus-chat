/**
 * Pure logic for the v1.87.0 chat batch (all device-local):
 *  5. Drafts Manager — every composer draft (`nexus.draft.<id>`) in one list.
 *  6. Chat search date picker — calendar dates → before:/after:/on: tokens,
 *     plus an `on:` day filter applied to search results.
 *  7. Pin History — a capped, device-local log of pins seen in a chat.
 *  8. Quick Phrases — reusable composer phrases, device-local.
 * Storage access lives in the components; everything here is testable pure code.
 */

/* ── 5. Drafts Manager ──────────────────────────────────────────────── */

export type DraftRow = { conversationId: string; text: string; chars: number };

export const DRAFT_KEY_PREFIX = "nexus.draft.";

/** Turn raw localStorage entries into clean draft rows (empty/junk dropped). */
export function collectDrafts(entries: Iterable<[string, string | null]>): DraftRow[] {
  const out: DraftRow[] = [];
  for (const [k, v] of entries) {
    if (!k.startsWith(DRAFT_KEY_PREFIX) || typeof v !== "string") continue;
    const text = v.trim();
    if (!text) continue;
    const conversationId = k.slice(DRAFT_KEY_PREFIX.length);
    if (!conversationId) continue;
    out.push({ conversationId, text, chars: text.length });
  }
  return out.sort((a, b) => b.chars - a.chars);
}

export function draftPreview(text: string, max = 90): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

/* ── 6. Search date filters ─────────────────────────────────────────── */

export type DateFilter = { before?: string; after?: string; on?: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateToken(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Parse before:/after:/on: tokens out of a search query. */
export function parseDateFilters(query: string): DateFilter {
  const out: DateFilter = {};
  for (const tok of query.split(/\s+/)) {
    const m = /^(before|after|on):(.+)$/i.exec(tok);
    if (!m) continue;
    const value = m[2]!;
    if (!isDateToken(value)) continue;
    if (m[1]!.toLowerCase() === "before") out.before = value;
    else if (m[1]!.toLowerCase() === "after") out.after = value;
    else out.on = value;
  }
  return out;
}

/** Replace (or add) one date token in a query string, keeping the rest. */
export function withDateToken(query: string, kind: "before" | "after" | "on", value: string | null): string {
  const kept = query
    .split(/\s+/)
    .filter((t) => t && !new RegExp(`^${kind}:`, "i").test(t));
  if (value && isDateToken(value)) kept.push(`${kind}:${value}`);
  return kept.join(" ");
}

/** Does a message timestamp fall inside the filter? `on:` wins as an exact UTC day. */
export function dateFilterMatch(iso: string, filter: DateFilter): boolean {
  const day = iso.slice(0, 10);
  if (!isDateToken(day)) return false;
  if (filter.on) return day === filter.on;
  if (filter.before && !(day < filter.before)) return false;
  if (filter.after && !(day > filter.after)) return false;
  return true;
}

/** Today / yesterday style quick chips for the picker, as YYYY-MM-DD (local). */
export function quickDay(offsetDays: number, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/* ── 7. Pin History ─────────────────────────────────────────────────── */

export type PinHistoryRow = {
  messageId: string;
  conversationId: string;
  author: string;
  preview: string;
  pinnedAt: string; // ISO, when this device first saw the pin
};

export const PIN_HISTORY_KEY = "nexus.pinHistory.v1";
export const PIN_HISTORY_CAP = 200;

export function parsePinHistory(raw: string | null): PinHistoryRow[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is PinHistoryRow =>
        !!r && typeof r === "object" &&
        typeof (r as PinHistoryRow).messageId === "string" &&
        typeof (r as PinHistoryRow).conversationId === "string" &&
        typeof (r as PinHistoryRow).pinnedAt === "string",
    );
  } catch {
    return [];
  }
}

/** Merge newly seen pins into history; existing rows keep their first-seen time. */
export function mergePinHistory(
  history: PinHistoryRow[],
  seen: { messageId: string; conversationId: string; author: string; preview: string }[],
  nowIso: string,
): PinHistoryRow[] {
  const known = new Set(history.map((h) => `${h.conversationId}:${h.messageId}`));
  const fresh = seen
    .filter((s) => !known.has(`${s.conversationId}:${s.messageId}`))
    .map((s) => ({ ...s, preview: draftPreview(s.preview, 120), pinnedAt: nowIso }));
  if (!fresh.length) return history;
  return [...fresh, ...history].slice(0, PIN_HISTORY_CAP);
}

export function pinHistoryFor(history: PinHistoryRow[], conversationId: string): PinHistoryRow[] {
  return history.filter((h) => h.conversationId === conversationId);
}

/* ── 8. Quick Phrases ───────────────────────────────────────────────── */

export type QuickPhrase = { id: string; label: string; text: string };

export const QUICK_PHRASES_KEY = "nexus.quickPhrases.v1";
export const QUICK_PHRASE_CAP = 24;

export const DEFAULT_QUICK_PHRASES: QuickPhrase[] = [
  { id: "brb", label: "BRB", text: "brb — back in a bit!" },
  { id: "omw", label: "On my way", text: "On my way 🚗" },
  { id: "call-later", label: "Call later", text: "Can't talk right now — I'll call you later." },
  { id: "thanks", label: "Thanks!", text: "Thank you so much! 🙏" },
];

export function parseQuickPhrases(raw: string | null): QuickPhrase[] {
  if (!raw) return [...DEFAULT_QUICK_PHRASES];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_QUICK_PHRASES];
    const rows = parsed.filter(
      (r): r is QuickPhrase =>
        !!r && typeof r === "object" &&
        typeof (r as QuickPhrase).id === "string" &&
        typeof (r as QuickPhrase).label === "string" &&
        typeof (r as QuickPhrase).text === "string" && (r as QuickPhrase).text.trim().length > 0,
    );
    return rows.length ? rows.slice(0, QUICK_PHRASE_CAP) : [...DEFAULT_QUICK_PHRASES];
  } catch {
    return [...DEFAULT_QUICK_PHRASES];
  }
}

export function addQuickPhrase(list: QuickPhrase[], label: string, text: string, id: string): QuickPhrase[] {
  const cleanLabel = label.trim().slice(0, 32);
  const cleanText = text.trim().slice(0, 500);
  if (!cleanLabel || !cleanText) return list;
  return [...list, { id, label: cleanLabel, text: cleanText }].slice(-QUICK_PHRASE_CAP);
}

export function removeQuickPhrase(list: QuickPhrase[], id: string): QuickPhrase[] {
  return list.filter((p) => p.id !== id);
}
