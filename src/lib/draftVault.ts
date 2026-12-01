/** Drafts you choose to keep. Separate from the single unsent line in the composer. */

export type KeptDraft = {
  id: string;
  chatId: string;
  chatTitle: string;
  text: string;
  pinned: boolean;
  at: number;
};

const MAX = 80;

export function keepDraft(list: KeptDraft[], draft: { chatId: string; chatTitle: string; text: string }, now: number): KeptDraft[] {
  const text = draft.text.trim().slice(0, 4000);
  const chatId = draft.chatId.trim();
  if (!text || !chatId) return list;
  const title = draft.chatTitle.trim().slice(0, 80) || "Chat";
  const next: KeptDraft = { id: `draft-${now}`, chatId, chatTitle: title, text, pinned: false, at: now };
  return [next, ...list.filter((row) => !(row.chatId === chatId && row.text === text))].slice(0, MAX);
}

export function searchDrafts(list: KeptDraft[], query: string) {
  const needle = query.trim().toLowerCase();
  const rows = needle
    ? list.filter((row) => `${row.chatTitle} ${row.text}`.toLowerCase().includes(needle))
    : list;
  return [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
}

export function togglePinned(list: KeptDraft[], id: string) {
  return list.map((row) => (row.id === id ? { ...row, pinned: !row.pinned } : row));
}

export function removeDraft(list: KeptDraft[], id: string) {
  return list.filter((row) => row.id !== id);
}
