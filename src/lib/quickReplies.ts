/** Short phrases kept on this device and inserted into the chat composer. */

export const QUICK_KEY = "nexus.quickReplies";
export const DEFAULT_QUICK = ["On my way", "Sounds good", "Can you send that again?"];

export function loadQuickReplies(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw || "null") as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_QUICK.slice();
    const items = parsed.map((item) => String(item).trim().slice(0, 120)).filter(Boolean).slice(0, 8);
    return items.length ? items : DEFAULT_QUICK.slice();
  } catch {
    return DEFAULT_QUICK.slice();
  }
}

export function nextQuickReplies(current: string[], phrase: string): string[] {
  const text = phrase.trim().slice(0, 120);
  if (!text) return current;
  return [text, ...current.filter((item) => item.toLowerCase() !== text.toLowerCase())].slice(0, 8);
}

export function insertPhrase(draft: string, phrase: string, max = 8000) {
  const text = phrase.trim();
  if (!text) return draft.slice(0, max);
  const next = draft.trim() ? `${draft.trimEnd()} ${text}` : text;
  return next.slice(0, max);
}
