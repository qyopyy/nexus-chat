// Multi-select messages (1.50.0): pure helpers for the selection mode in a
// chat — toggling ids, deciding what can be selected, and building the
// plain-text block the Copy action puts on the clipboard.

import type { Message } from "./types";

/** Toggle one id in the selection (order preserved, no duplicates). */
export function toggleSelected(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

export function isSelected(ids: string[], id: string): boolean {
  return ids.includes(id);
}

/** Deleted tombstones and not-yet-sent optimistic messages can't be selected. */
export function selectable(m: Pick<Message, "deleted_at" | "pending">): boolean {
  return !m.deleted_at && !m.pending;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "HH:mm" in local time for a message timestamp. */
export function messageTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Clipboard text for a batch of messages:
 *   Name · HH:mm
 *   message text
 * blocks joined by a blank line. Attachments render as "[file name]"
 * (combined with the text when both exist).
 */
export function bulkCopyText(messages: Message[], nameOf: (authorId: string) => string): string {
  return messages
    .map((m) => {
      const parts: string[] = [];
      const text = (m.content ?? "").trim();
      if (text) parts.push(text);
      if (m.attachment_url || m.attachment_name) parts.push(`[${m.attachment_name ?? "attachment"}]`);
      return `${nameOf(m.author_id)} · ${messageTime(m.created_at)}\n${parts.join("\n")}`;
    })
    .join("\n\n");
}
